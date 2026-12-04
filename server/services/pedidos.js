const { db } = require('../db');

const STATUS_ATIVOS = ['recebido', 'preparando', 'pronto'];

// Transições permitidas: impede, por exemplo, voltar um pedido entregue para "preparando"
const TRANSICOES = {
  recebido:   ['preparando', 'cancelado'],
  preparando: ['pronto', 'cancelado'],
  pronto:     ['entregue'],
  entregue:   [],
  cancelado:  [],
};

function buscarPedido(id) {
  const pedido = db.prepare(`
    SELECT p.*, m.numero AS mesa_numero
    FROM pedidos p JOIN mesas m ON m.id = p.mesa_id
    WHERE p.id = ?`).get(id);
  if (!pedido) return null;
  pedido.itens = db.prepare('SELECT * FROM itens_pedido WHERE pedido_id = ? ORDER BY id').all(id);
  return pedido;
}

function listarPedidos({ status, mesaId, desde } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push(`p.status IN (${status.map(() => '?').join(',')})`);
    params.push(...status);
  }
  if (mesaId) { where.push('p.mesa_id = ?'); params.push(mesaId); }
  if (desde)  { where.push('p.criado_em >= ?'); params.push(desde); }

  const pedidos = db.prepare(`
    SELECT p.*, m.numero AS mesa_numero
    FROM pedidos p JOIN mesas m ON m.id = p.mesa_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.criado_em ASC, p.id ASC`).all(...params);

  if (!pedidos.length) return [];
  const ids = pedidos.map(p => p.id);
  const itens = db.prepare(`SELECT * FROM itens_pedido WHERE pedido_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids);
  const porPedido = {};
  itens.forEach(i => (porPedido[i.pedido_id] ||= []).push(i));
  pedidos.forEach(p => { p.itens = porPedido[p.id] || []; });
  return pedidos;
}

/**
 * Cria um pedido. O preço vem SEMPRE do banco — o cliente só manda id e quantidade,
 * então ninguém consegue alterar o valor pelo DevTools.
 */
function criarPedido({ mesaId, clienteNome = '', observacao = '', itens }) {
  if (!Array.isArray(itens) || itens.length === 0) throw erro(400, 'O pedido está vazio.');
  if (itens.length > 50) throw erro(400, 'Itens demais em um único pedido.');

  const buscarProduto = db.prepare('SELECT id, nome, preco_centavos FROM produtos WHERE id = ? AND ativo = 1');
  const linhas = itens.map(item => {
    const qtd = Number(item.quantidade);
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 99) throw erro(400, 'Quantidade inválida.');
    const prod = buscarProduto.get(Number(item.produto_id));
    if (!prod) throw erro(400, 'Um dos produtos não está mais disponível. Atualize o cardápio.');
    return {
      produto_id: prod.id,
      nome_produto: prod.nome,
      preco_unit_centavos: prod.preco_centavos,
      quantidade: qtd,
      observacao: limpar(item.observacao, 140),
    };
  });

  const total = linhas.reduce((s, l) => s + l.preco_unit_centavos * l.quantidade, 0);

  const id = db.transaction(() => {
    const pedidoId = db.prepare(`INSERT INTO pedidos (mesa_id, cliente_nome, observacao, total_centavos)
                                 VALUES (?, ?, ?, ?)`)
      .run(mesaId, limpar(clienteNome, 40), limpar(observacao, 280), total).lastInsertRowid;
    const insItem = db.prepare(`INSERT INTO itens_pedido
      (pedido_id, produto_id, nome_produto, preco_unit_centavos, quantidade, observacao)
      VALUES (@pedido_id, @produto_id, @nome_produto, @preco_unit_centavos, @quantidade, @observacao)`);
    linhas.forEach(l => insItem.run({ ...l, pedido_id: pedidoId }));
    return pedidoId;
  })();

  return buscarPedido(id);
}

function atualizarStatus(id, novoStatus) {
  const pedido = db.prepare('SELECT id, status FROM pedidos WHERE id = ?').get(id);
  if (!pedido) throw erro(404, 'Pedido não encontrado.');
  const permitidos = TRANSICOES[pedido.status] || [];
  if (!permitidos.includes(novoStatus)) {
    throw erro(409, `Não é possível mudar de "${pedido.status}" para "${novoStatus}".`);
  }
  db.prepare(`UPDATE pedidos SET status = ?, atualizado_em = datetime('now','localtime') WHERE id = ?`)
    .run(novoStatus, id);
  return buscarPedido(id);
}

function limpar(txt, max) {
  return String(txt ?? '').trim().slice(0, max);
}

function erro(status, mensagem) {
  const e = new Error(mensagem);
  e.status = status;
  return e;
}

module.exports = { STATUS_ATIVOS, buscarPedido, listarPedidos, criarPedido, atualizarStatus, erro };
