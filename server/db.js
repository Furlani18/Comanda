const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const db = new Database(process.env.DB_FILE || path.join(DATA_DIR, 'comanda.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    senha_hash  TEXT NOT NULL,
    papel       TEXT NOT NULL CHECK (papel IN ('admin', 'cozinha')),
    criado_em   TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS categorias (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    nome   TEXT NOT NULL,
    icone  TEXT NOT NULL DEFAULT '🍽️',
    ordem  INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS produtos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    categoria_id    INTEGER NOT NULL REFERENCES categorias(id) ON DELETE RESTRICT,
    nome            TEXT NOT NULL,
    descricao       TEXT NOT NULL DEFAULT '',
    preco_centavos  INTEGER NOT NULL CHECK (preco_centavos >= 0),
    imagem_url      TEXT NOT NULL DEFAULT '',
    ativo           INTEGER NOT NULL DEFAULT 1,
    destaque        INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS mesas (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    numero  INTEGER NOT NULL UNIQUE,
    token   TEXT NOT NULL UNIQUE,
    ativa   INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS pedidos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    mesa_id         INTEGER NOT NULL REFERENCES mesas(id),
    cliente_nome    TEXT NOT NULL DEFAULT '',
    observacao      TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'recebido'
                    CHECK (status IN ('recebido','preparando','pronto','entregue','cancelado')),
    total_centavos  INTEGER NOT NULL,
    criado_em       TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    atualizado_em   TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS itens_pedido (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id             INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    produto_id            INTEGER REFERENCES produtos(id) ON DELETE SET NULL,
    nome_produto          TEXT NOT NULL,
    preco_unit_centavos   INTEGER NOT NULL,
    quantidade            INTEGER NOT NULL CHECK (quantidade > 0),
    observacao            TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_pedidos_status ON pedidos(status);
  CREATE INDEX IF NOT EXISTS idx_pedidos_data   ON pedidos(criado_em);
  CREATE INDEX IF NOT EXISTS idx_itens_pedido   ON itens_pedido(pedido_id);
`);

/* ---------- Migrações: colunas novas em bancos que já existiam ---------- */
function colunaExiste(tabela, coluna) {
  return db.prepare(`PRAGMA table_info(${tabela})`).all().some(c => c.name === coluna);
}
// estoque NULL = produto sem controle de estoque (ex.: preparado na hora)
if (!colunaExiste('produtos', 'estoque')) db.exec('ALTER TABLE produtos ADD COLUMN estoque INTEGER');
if (!colunaExiste('produtos', 'estoque_minimo')) db.exec('ALTER TABLE produtos ADD COLUMN estoque_minimo INTEGER NOT NULL DEFAULT 0');
if (!colunaExiste('pedidos', 'motivo_cancelamento')) db.exec("ALTER TABLE pedidos ADD COLUMN motivo_cancelamento TEXT NOT NULL DEFAULT ''");

db.exec(`
  -- Linha do tempo de cada pedido: quem mudou o status e quando
  CREATE TABLE IF NOT EXISTS historico_pedido (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id     INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    status        TEXT NOT NULL,
    usuario_nome  TEXT NOT NULL DEFAULT '',
    observacao    TEXT NOT NULL DEFAULT '',
    criado_em     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  -- Toda entrada e saída de estoque fica registrada (quantidade com sinal: +entrada / -saída)
  CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    produto_id    INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    tipo          TEXT NOT NULL CHECK (tipo IN ('entrada','saida','ajuste','venda','estorno')),
    quantidade    INTEGER NOT NULL,
    saldo         INTEGER NOT NULL,
    motivo        TEXT NOT NULL DEFAULT '',
    pedido_id     INTEGER,
    usuario_nome  TEXT NOT NULL DEFAULT '',
    criado_em     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_historico_pedido ON historico_pedido(pedido_id);
  CREATE INDEX IF NOT EXISTS idx_mov_produto      ON movimentacoes_estoque(produto_id, id);
`);

function novoToken() {
  return crypto.randomBytes(9).toString('base64url');
}

function seed() {
  const temUsuario = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n > 0;
  if (temUsuario) return;

  const insUser = db.prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)');
  insUser.run('Administrador', 'admin@comanda.local', bcrypt.hashSync('admin123', 10), 'admin');
  insUser.run('Cozinha', 'cozinha@comanda.local', bcrypt.hashSync('cozinha123', 10), 'cozinha');

  const insCat = db.prepare('INSERT INTO categorias (nome, icone, ordem) VALUES (?, ?, ?)');
  const insProd = db.prepare(`INSERT INTO produtos (categoria_id, nome, descricao, preco_centavos, destaque)
                              VALUES (?, ?, ?, ?, ?)`);

  const cardapio = [
    ['Lanches', '🍔', [
      ['X-Burger da Casa', 'Pão brioche, blend 180g, queijo prato, alface, tomate e molho especial', 3290, 1],
      ['X-Bacon', 'Blend 180g, cheddar, bacon crocante e cebola caramelizada', 3690, 0],
      ['Frango Crispy', 'Sobrecoxa empanada, maionese de alho e salada de repolho', 2990, 0],
      ['Veggie', 'Hambúrguer de grão-de-bico, queijo, rúcula e tomate seco', 2890, 0],
    ]],
    ['Porções', '🍟', [
      ['Batata Frita', 'Porção de 400g com sal e alecrim', 2490, 0],
      ['Batata com Cheddar e Bacon', 'Porção de 400g gratinada', 3290, 1],
      ['Isca de Frango', 'Porção de 500g com molho barbecue', 3890, 0],
      ['Anéis de Cebola', 'Porção de 300g empanada', 2290, 0],
    ]],
    ['Bebidas', '🥤', [
      ['Refrigerante Lata', 'Coca-Cola, Guaraná ou Sprite — 350ml', 690, 0],
      ['Suco Natural', 'Laranja, limão ou maracujá — 500ml', 1190, 0],
      ['Água Mineral', 'Com ou sem gás — 500ml', 490, 0],
      ['Chopp Pilsen', 'Caneca de 400ml', 1290, 0],
    ]],
    ['Sobremesas', '🍨', [
      ['Brownie com Sorvete', 'Brownie quente, sorvete de creme e calda de chocolate', 2190, 1],
      ['Petit Gâteau', 'Com sorvete de baunilha', 2390, 0],
      ['Pudim', 'Fatia generosa de pudim de leite', 1290, 0],
    ]],
  ];

  const tx = db.transaction(() => {
    cardapio.forEach(([nome, icone, itens], i) => {
      const catId = insCat.run(nome, icone, i + 1).lastInsertRowid;
      itens.forEach(([n, d, p, dest]) => insProd.run(catId, n, d, p, dest));
    });
    const insMesa = db.prepare('INSERT INTO mesas (numero, token) VALUES (?, ?)');
    for (let n = 1; n <= 10; n++) insMesa.run(n, novoToken());

    // Estoque de exemplo para itens prontos (bebidas e sobremesas); lanches ficam sem controle
    const estoqueInicial = [
      ['Refrigerante Lata', 48, 12], ['Suco Natural', 20, 6], ['Água Mineral', 36, 12],
      ['Brownie com Sorvete', 10, 4], ['Petit Gâteau', 3, 4], ['Pudim', 8, 3],
    ];
    const setEstoque = db.prepare('UPDATE produtos SET estoque = ?, estoque_minimo = ? WHERE nome = ?');
    const insMov = db.prepare(`INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, saldo, motivo, usuario_nome)
                               SELECT id, 'entrada', ?, ?, 'Estoque inicial', 'Sistema' FROM produtos WHERE nome = ?`);
    estoqueInicial.forEach(([nome, qtd, min]) => { setEstoque.run(qtd, min, nome); insMov.run(qtd, qtd, nome); });
  });
  tx();

  console.log('[db] Banco criado com dados de exemplo.');
}

seed();

module.exports = { db, novoToken, DATA_DIR };
