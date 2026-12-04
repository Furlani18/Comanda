const { db } = require('../db');

const TIPOS_MANUAIS = ['entrada', 'saida', 'ajuste'];

function erro(status, mensagem) {
  const e = new Error(mensagem);
  e.status = status;
  return e;
}

/**
 * Aplica uma variação no estoque de um produto e registra a movimentação.
 * Deve rodar dentro de uma transação de quem chama quando faz parte de algo maior (ex.: pedido).
 * Retorna { saldo, mudouDisponibilidade } — o segundo indica se o produto passou a esgotado ou voltou.
 */
function movimentar({ produtoId, delta, tipo, motivo = '', pedidoId = null, usuario = '' }) {
  const prod = db.prepare('SELECT id, nome, estoque FROM produtos WHERE id = ?').get(produtoId);
  if (!prod) throw erro(404, 'Produto não encontrado.');
  if (prod.estoque === null) return { saldo: null, mudouDisponibilidade: false };

  const saldo = prod.estoque + delta;
  if (saldo < 0) {
    throw erro(409, prod.estoque <= 0
      ? `${prod.nome} esgotou. Remova do pedido para continuar.`
      : `Só restam ${prod.estoque} unidade(s) de ${prod.nome}.`);
  }

  db.prepare('UPDATE produtos SET estoque = ? WHERE id = ?').run(saldo, produtoId);
  db.prepare(`INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, saldo, motivo, pedido_id, usuario_nome)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(produtoId, tipo, delta, saldo, String(motivo).slice(0, 120), pedidoId, usuario);

  return { saldo, mudouDisponibilidade: (prod.estoque > 0) !== (saldo > 0) };
}

/** Lançamento manual feito no admin: entrada (compra), saída (perda/consumo) ou ajuste (contagem). */
function lancar(produtoId, { tipo, quantidade, motivo }, usuario) {
  if (!TIPOS_MANUAIS.includes(tipo)) throw erro(400, 'Tipo de movimentação inválido.');
  const qtd = Number(quantidade);
  if (!Number.isInteger(qtd) || qtd < 0 || qtd > 100000) throw erro(400, 'Informe uma quantidade inteira válida.');
  if (tipo !== 'ajuste' && qtd === 0) throw erro(400, 'A quantidade precisa ser maior que zero.');

  return db.transaction(() => {
    const prod = db.prepare('SELECT estoque FROM produtos WHERE id = ?').get(produtoId);
    if (!prod) throw erro(404, 'Produto não encontrado.');
    if (prod.estoque === null) throw erro(409, 'Ative o controle de estoque deste produto primeiro.');
    const delta = tipo === 'entrada' ? qtd : tipo === 'saida' ? -qtd : qtd - prod.estoque;
    if (tipo === 'saida' && qtd > prod.estoque) throw erro(409, `Só há ${prod.estoque} em estoque.`);
    if (delta === 0) return { saldo: prod.estoque, mudouDisponibilidade: false };
    return movimentar({ produtoId, delta, tipo, motivo, usuario });
  })();
}

/** Liga/desliga o controle de estoque de um produto e define o mínimo para alerta. */
function configurar(produtoId, { controlar, quantidade, estoque_minimo }, usuario) {
  const minimo = Number(estoque_minimo) || 0;
  if (!Number.isInteger(minimo) || minimo < 0 || minimo > 100000) throw erro(400, 'Estoque mínimo inválido.');

  return db.transaction(() => {
    const prod = db.prepare('SELECT estoque FROM produtos WHERE id = ?').get(produtoId);
    if (!prod) throw erro(404, 'Produto não encontrado.');

    if (!controlar) {
      db.prepare('UPDATE produtos SET estoque = NULL, estoque_minimo = ? WHERE id = ?').run(minimo, produtoId);
      return { mudouDisponibilidade: prod.estoque !== null && prod.estoque <= 0 };
    }

    db.prepare('UPDATE produtos SET estoque_minimo = ? WHERE id = ?').run(minimo, produtoId);
    if (prod.estoque !== null) return { mudouDisponibilidade: false };

    const qtd = Number(quantidade);
    if (!Number.isInteger(qtd) || qtd < 0 || qtd > 100000) throw erro(400, 'Informe a quantidade atual em estoque.');
    db.prepare('UPDATE produtos SET estoque = ? WHERE id = ?').run(qtd, produtoId);
    db.prepare(`INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, saldo, motivo, usuario_nome)
                VALUES (?, 'ajuste', ?, ?, 'Início do controle de estoque', ?)`).run(produtoId, qtd, qtd, usuario);
    return { mudouDisponibilidade: qtd <= 0 };
  })();
}

function listar() {
  const hoje = new Date().toLocaleDateString('sv-SE');
  return db.prepare(`
    SELECT p.id, p.nome, p.imagem_url, p.ativo, p.estoque, p.estoque_minimo, p.categoria_id,
           c.nome AS categoria_nome, c.icone AS categoria_icone,
           COALESCE((SELECT -SUM(m.quantidade) FROM movimentacoes_estoque m
                     WHERE m.produto_id = p.id AND m.tipo IN ('venda','estorno') AND date(m.criado_em) = ?), 0) AS vendidos_hoje
    FROM produtos p JOIN categorias c ON c.id = p.categoria_id
    ORDER BY c.ordem, p.nome`).all(hoje);
}

function movimentacoes(produtoId, limite = 60) {
  return db.prepare(`SELECT * FROM movimentacoes_estoque WHERE produto_id = ? ORDER BY id DESC LIMIT ?`)
    .all(produtoId, limite);
}

function alertas() {
  return db.prepare(`
    SELECT SUM(estoque <= 0) AS esgotados,
           SUM(estoque > 0 AND estoque <= estoque_minimo) AS baixos
    FROM produtos WHERE estoque IS NOT NULL AND ativo = 1`).get();
}

module.exports = { movimentar, lancar, configurar, listar, movimentacoes, alertas };
