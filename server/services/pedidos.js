const { db } = require('../db');
const estoque = require('./estoque');

const STATUS_ATIVOS = ['recebido', 'preparando', 'pronto'];

// Transições permitidas: impede, por exemplo, voltar um pedido entregue para "preparando"
const TRANSICOES = {
  recebido:   ['preparando', 'cancelado'],
  preparando: ['pronto', 'cancelado'],
  pronto:     ['entregue'],
  entregue:   [],
  cancelado:  [],
};

// Itens já com a foto atual do produto e o emoji da categoria (para a miniatura padrão do site)
const SELECT_ITENS = `
  SELECT i.*, COALESCE(pr.imagem_url, '') AS imagem_url, COALESCE(c.icone, '🍽️') AS icone
  FROM itens_pedido i
  LEFT JOIN produtos pr ON pr.id = i.produto_id
  LEFT JOIN categorias c ON c.id = pr.categoria_id`;

function buscarPedido(id) {
  const pedido = db.prepare(`
    SELECT p.*, m.numero AS mesa_numero
    FROM pedidos p JOIN mesas m ON m.id = p.mesa_id
    WHERE p.id = ?`).get(id);
  if (!pedido) return null;
  pedido.itens = db.prepare(`${SELECT_ITENS} WHERE i.pedido_id = ? ORDER BY i.id`).all(id);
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
  const itens = db.prepare(`${SELECT_ITENS} WHERE i.pedido_id IN (${ids.map(() => '?').join(',')}) ORDER BY i.id`).all(...ids);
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

  const buscarProduto = db.prepare('SELECT id, nome, preco_centavos, estoque FROM produtos WHERE id = ? AND ativo = 1');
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

  // Quantidade total por produto (o mesmo produto pode vir em linhas com observações diferentes)
  const porProduto = new Map();
  linhas.forEach(l => porProduto.set(l.produto_id, (porProduto.get(l.produto_id) || 0) + l.quantidade));

  let mudouCardapio = false;
  const id = db.transaction(() => {
    const pedidoId = db.prepare(`INSERT INTO pedidos (mesa_id, cliente_nome, observacao, total_centavos)
                                 VALUES (?, ?, ?, ?)`)
      .run(mesaId, limpar(clienteNome, 40), limpar(observacao, 280), total).lastInsertRowid;
    const insItem = db.prepare(`INSERT INTO itens_pedido
      (pedido_id, produto_id, nome_produto, preco_unit_centavos, quantidade, observacao)
      VALUES (@pedido_id, @produto_id, @nome_produto, @preco_unit_centavos, @quantidade, @observacao)`);
    linhas.forEach(l => insItem.run({ ...l, pedido_id: pedidoId }));

    // Baixa no estoque; se faltar algum item, a transação inteira é desfeita e o pedido não é criado
    for (const [produtoId, qtd] of porProduto) {
      const r = estoque.movimentar({ produtoId, delta: -qtd, tipo: 'venda', pedidoId, usuario: 'Cliente' });
      mudouCardapio ||= r.mudouDisponibilidade;
    }
    registrarHistorico(pedidoId, 'recebido', 'Cliente');
    return pedidoId;
  })();

  return { pedido: buscarPedido(id), mudouCardapio };
}

function registrarHistorico(pedidoId, status, usuario = '', observacao = '') {
  db.prepare('INSERT INTO historico_pedido (pedido_id, status, usuario_nome, observacao) VALUES (?, ?, ?, ?)')
    .run(pedidoId, status, usuario, observacao);
}

function historico(pedidoId) {
  return db.prepare('SELECT status, usuario_nome, observacao, criado_em FROM historico_pedido WHERE pedido_id = ? ORDER BY id')
    .all(pedidoId);
}

function atualizarStatus(id, novoStatus, { usuario = '', motivo = '' } = {}) {
  let mudouCardapio = false;
  db.transaction(() => {
    const pedido = db.prepare('SELECT id, status FROM pedidos WHERE id = ?').get(id);
    if (!pedido) throw erro(404, 'Pedido não encontrado.');
    const permitidos = TRANSICOES[pedido.status] || [];
    if (!permitidos.includes(novoStatus)) {
      throw erro(409, `Não é possível mudar de "${pedido.status}" para "${novoStatus}".`);
    }
    motivo = limpar(motivo, 200);
    db.prepare(`UPDATE pedidos SET status = ?, motivo_cancelamento = ?, atualizado_em = datetime('now','localtime') WHERE id = ?`)
      .run(novoStatus, novoStatus === 'cancelado' ? motivo : '', id);
    registrarHistorico(id, novoStatus, usuario, novoStatus === 'cancelado' ? motivo : '');

    // Cancelou: devolve ao estoque o que tinha sido baixado
    if (novoStatus === 'cancelado') {
      const itens = db.prepare(`SELECT produto_id, SUM(quantidade) AS qtd FROM itens_pedido
                                 WHERE pedido_id = ? AND produto_id IS NOT NULL GROUP BY produto_id`).all(id);
      for (const i of itens) {
        const r = estoque.movimentar({ produtoId: i.produto_id, delta: i.qtd, tipo: 'estorno',
          motivo: `Pedido #${id} cancelado`, pedidoId: id, usuario });
        mudouCardapio ||= r.mudouDisponibilidade;
      }
    }
  })();
  return { pedido: buscarPedido(id), mudouCardapio };
}

/** Busca para o admin: período, status, mesa e texto (nº do pedido ou nome do cliente). */
function buscarPedidosAdmin({ de, ate, status, mesa, busca, limite = 300 }) {
  const where = ['date(p.criado_em) BETWEEN ? AND ?'];
  const params = [de, ate];
  if (status) { where.push('p.status = ?'); params.push(status); }
  if (mesa) { where.push('m.numero = ?'); params.push(mesa); }
  if (busca) {
    const num = Number(String(busca).replace('#', ''));
    if (Number.isInteger(num) && num > 0) { where.push('(p.id = ? OR p.cliente_nome LIKE ?)'); params.push(num, `%${busca}%`); }
    else { where.push('p.cliente_nome LIKE ?'); params.push(`%${busca}%`); }
  }
  const filtro = 'FROM pedidos p JOIN mesas m ON m.id = p.mesa_id WHERE ' + where.join(' AND ');

  const pedidos = db.prepare(`SELECT p.*, m.numero AS mesa_numero,
      (SELECT SUM(quantidade) FROM itens_pedido i WHERE i.pedido_id = p.id) AS qtd_itens
    ${filtro} ORDER BY p.id DESC LIMIT ?`).all(...params, limite);

  const resumo = db.prepare(`SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN p.status != 'cancelado' THEN p.total_centavos END), 0) AS faturamento_centavos,
      COALESCE(SUM(p.status = 'cancelado'), 0) AS cancelados,
      COALESCE(SUM(p.status IN ('recebido','preparando','pronto')), 0) AS em_andamento
    ${filtro}`).get(...params);

  return { pedidos, resumo, limite };
}

function limpar(txt, max) {
  return String(txt ?? '').trim().slice(0, max);
}

function erro(status, mensagem) {
  const e = new Error(mensagem);
  e.status = status;
  return e;
}

module.exports = { STATUS_ATIVOS, TRANSICOES, buscarPedido, listarPedidos, criarPedido, atualizarStatus, historico, buscarPedidosAdmin, erro };
