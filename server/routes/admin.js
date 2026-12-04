const express = require('express');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const { db, novoToken } = require('../db');
const { exigirLogin } = require('../middleware/auth');
const pedidos = require('../services/pedidos');
const estoque = require('../services/estoque');
const uploads = require('../services/uploads');

const { erro } = pedidos;

const router = express.Router();
router.use(exigirLogin('admin'));

const txt = (v, max = 120) => String(v ?? '').trim().slice(0, max);

function precoEmCentavos(valor) {
  const n = Math.round(Number(String(valor).replace(',', '.')) * 100);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_00) throw erro(400, 'Preço inválido.');
  return n;
}

/* ---------------- Dashboard ---------------- */
router.get('/relatorio', (req, res) => {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data
             : new Date().toLocaleDateString('sv-SE');

  const resumo = db.prepare(`
    SELECT COUNT(*) AS pedidos,
           COALESCE(SUM(total_centavos), 0) AS faturamento_centavos
    FROM pedidos WHERE date(criado_em) = ? AND status != 'cancelado'`).get(data);

  const cancelados = db.prepare(`SELECT COUNT(*) AS n FROM pedidos
    WHERE date(criado_em) = ? AND status = 'cancelado'`).get(data).n;

  const maisVendidos = db.prepare(`
    SELECT i.nome_produto AS nome, SUM(i.quantidade) AS quantidade,
           SUM(i.quantidade * i.preco_unit_centavos) AS total_centavos
    FROM itens_pedido i JOIN pedidos p ON p.id = i.pedido_id
    WHERE date(p.criado_em) = ? AND p.status != 'cancelado'
    GROUP BY i.nome_produto ORDER BY quantidade DESC LIMIT 5`).all(data);

  const porHora = db.prepare(`
    SELECT CAST(strftime('%H', criado_em) AS INTEGER) AS hora, COUNT(*) AS pedidos
    FROM pedidos WHERE date(criado_em) = ? AND status != 'cancelado'
    GROUP BY hora ORDER BY hora`).all(data);

  const ultimos = db.prepare(`
    SELECT p.id, m.numero AS mesa_numero, p.cliente_nome, p.status, p.total_centavos, p.criado_em
    FROM pedidos p JOIN mesas m ON m.id = p.mesa_id
    WHERE date(p.criado_em) = ? ORDER BY p.id DESC LIMIT 15`).all(data);

  res.json({
    data,
    pedidos: resumo.pedidos,
    faturamento_centavos: resumo.faturamento_centavos,
    ticket_medio_centavos: resumo.pedidos ? Math.round(resumo.faturamento_centavos / resumo.pedidos) : 0,
    cancelados,
    mais_vendidos: maisVendidos,
    por_hora: porHora,
    ultimos,
    estoque: alertasEstoque(),
  });
});

/* ---------------- Categorias ---------------- */
router.get('/categorias', (req, res) => {
  res.json(db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM produtos p WHERE p.categoria_id = c.id) AS qtd_produtos
                       FROM categorias c ORDER BY ordem, nome`).all());
});

router.post('/categorias', (req, res) => {
  const nome = txt(req.body.nome, 40);
  if (!nome) throw erro(400, 'Informe o nome da categoria.');
  const r = db.prepare('INSERT INTO categorias (nome, icone, ordem) VALUES (?, ?, ?)')
    .run(nome, txt(req.body.icone, 8) || '🍽️', Number(req.body.ordem) || 0);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/categorias/:id', (req, res) => {
  const nome = txt(req.body.nome, 40);
  if (!nome) throw erro(400, 'Informe o nome da categoria.');
  db.prepare('UPDATE categorias SET nome = ?, icone = ?, ordem = ? WHERE id = ?')
    .run(nome, txt(req.body.icone, 8) || '🍽️', Number(req.body.ordem) || 0, req.params.id);
  res.json({ ok: true });
});

router.delete('/categorias/:id', (req, res) => {
  const qtd = db.prepare('SELECT COUNT(*) AS n FROM produtos WHERE categoria_id = ?').get(req.params.id).n;
  if (qtd) throw erro(409, 'Essa categoria ainda tem produtos. Mova ou exclua os produtos antes.');
  db.prepare('DELETE FROM categorias WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ---------------- Produtos ---------------- */
router.get('/produtos', (req, res) => {
  res.json(db.prepare(`SELECT p.*, c.nome AS categoria_nome FROM produtos p
                       JOIN categorias c ON c.id = p.categoria_id ORDER BY c.ordem, p.nome`).all());
});

function dadosProduto(body) {
  const nome = txt(body.nome, 60);
  if (!nome) throw erro(400, 'Informe o nome do produto.');
  const categoria = db.prepare('SELECT id FROM categorias WHERE id = ?').get(Number(body.categoria_id));
  if (!categoria) throw erro(400, 'Escolha uma categoria válida.');
  const imagem = txt(body.imagem_url, 500);
  // Foto enviada por upload (/uploads/...) ou, em produtos antigos, uma URL http(s)
  if (imagem && !uploads.ehLocal(imagem) && !/^https?:\/\//i.test(imagem)) throw erro(400, 'Imagem inválida.');
  return {
    categoria_id: categoria.id,
    nome,
    descricao: txt(body.descricao, 200),
    preco_centavos: precoEmCentavos(body.preco),
    imagem_url: imagem,
    ativo: body.ativo ? 1 : 0,
    destaque: body.destaque ? 1 : 0,
  };
}

router.post('/produtos', (req, res) => {
  const d = dadosProduto(req.body);
  const r = db.prepare(`INSERT INTO produtos (categoria_id, nome, descricao, preco_centavos, imagem_url, ativo, destaque)
    VALUES (@categoria_id, @nome, @descricao, @preco_centavos, @imagem_url, @ativo, @destaque)`).run(d);
  res.status(201).json({ id: r.lastInsertRowid });
});

// Upload da foto: o navegador já manda a imagem reduzida; aqui só valida e grava
router.post('/upload', express.raw({ type: uploads.TIPOS, limit: uploads.MAX_BYTES }), (req, res) => {
  res.status(201).json({ url: uploads.salvar(req.body) });
});

const imagemAtual = id => db.prepare('SELECT imagem_url FROM produtos WHERE id = ?').get(id)?.imagem_url;

router.put('/produtos/:id', (req, res) => {
  const d = dadosProduto(req.body);
  const antiga = imagemAtual(Number(req.params.id));
  db.prepare(`UPDATE produtos SET categoria_id=@categoria_id, nome=@nome, descricao=@descricao,
    preco_centavos=@preco_centavos, imagem_url=@imagem_url, ativo=@ativo, destaque=@destaque WHERE id=@id`)
    .run({ ...d, id: Number(req.params.id) });
  if (antiga !== d.imagem_url) uploads.remover(antiga); // trocou ou tirou a foto: apaga o arquivo antigo
  res.json({ ok: true });
});

router.patch('/produtos/:id/ativo', (req, res) => {
  db.prepare('UPDATE produtos SET ativo = ? WHERE id = ?').run(req.body.ativo ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

router.delete('/produtos/:id', (req, res) => {
  // itens_pedido guarda nome e preço, então o histórico continua íntegro
  const antiga = imagemAtual(Number(req.params.id));
  db.prepare('DELETE FROM produtos WHERE id = ?').run(req.params.id);
  uploads.remover(antiga);
  res.json({ ok: true });
});

/* ---------------- Pedidos (histórico e controle) ---------------- */
const ehData = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

router.get('/pedidos', (req, res) => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const de = ehData(req.query.de) ? req.query.de : hoje;
  const ate = ehData(req.query.ate) ? req.query.ate : de;
  if (ate < de) throw erro(400, 'A data final precisa ser depois da inicial.');
  const status = Object.keys(pedidos.TRANSICOES).includes(req.query.status) ? req.query.status : '';
  const mesa = Number(req.query.mesa) || 0;
  res.json({ de, ate, ...pedidos.buscarPedidosAdmin({ de, ate, status, mesa, busca: txt(req.query.busca, 40) }) });
});

router.get('/pedidos/:id', (req, res) => {
  const pedido = pedidos.buscarPedido(Number(req.params.id));
  if (!pedido) throw erro(404, 'Pedido não encontrado.');
  pedido.historico = pedidos.historico(pedido.id);
  pedido.proximos = pedidos.TRANSICOES[pedido.status];
  res.json(pedido);
});

/* ---------------- Estoque ---------------- */
function alertasEstoque() {
  const a = estoque.alertas();
  return { esgotados: a.esgotados || 0, baixos: a.baixos || 0 };
}

// Avisa os celulares quando um item esgota ou volta, para o cardápio se atualizar sozinho
function avisarCardapio(req, r) {
  if (r?.mudouDisponibilidade) req.app.get('io').emit('cardapio:atualizado');
}

router.get('/estoque', (req, res) => {
  res.json({ produtos: estoque.listar(), alertas: alertasEstoque() });
});

router.get('/estoque/alertas', (req, res) => res.json(alertasEstoque()));

router.put('/estoque/:id', (req, res) => {
  const r = estoque.configurar(Number(req.params.id), req.body, req.session.usuario.nome);
  avisarCardapio(req, r);
  res.json({ ok: true });
});

router.post('/estoque/:id/movimentos', (req, res) => {
  const r = estoque.lancar(Number(req.params.id), {
    tipo: req.body.tipo, quantidade: req.body.quantidade, motivo: txt(req.body.motivo, 120),
  }, req.session.usuario.nome);
  avisarCardapio(req, r);
  res.status(201).json({ saldo: r.saldo });
});

router.get('/estoque/:id/movimentos', (req, res) => {
  res.json(estoque.movimentacoes(Number(req.params.id)));
});

/* ---------------- Mesas e QR Codes ---------------- */
function urlBase(req) {
  return (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

router.get('/mesas', async (req, res) => {
  const mesas = db.prepare('SELECT * FROM mesas ORDER BY numero').all();
  const base = urlBase(req);
  for (const m of mesas) {
    m.url = `${base}/mesa.html?t=${m.token}`;
    m.qrcode = await QRCode.toDataURL(m.url, { margin: 1, width: 360 });
  }
  res.json(mesas);
});

router.post('/mesas', (req, res) => {
  const numero = Number(req.body.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > 999) throw erro(400, 'Número de mesa inválido.');
  if (db.prepare('SELECT 1 FROM mesas WHERE numero = ?').get(numero)) throw erro(409, 'Essa mesa já existe.');
  db.prepare('INSERT INTO mesas (numero, token) VALUES (?, ?)').run(numero, novoToken());
  res.status(201).json({ ok: true });
});

// Gera um novo token: o QR Code antigo para de funcionar (útil se alguém fotografou e está fazendo pedidos falsos)
router.post('/mesas/:id/novo-token', (req, res) => {
  db.prepare('UPDATE mesas SET token = ? WHERE id = ?').run(novoToken(), req.params.id);
  res.json({ ok: true });
});

router.patch('/mesas/:id/ativa', (req, res) => {
  db.prepare('UPDATE mesas SET ativa = ? WHERE id = ?').run(req.body.ativa ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

/* ---------------- Usuários da equipe ---------------- */
router.get('/usuarios', (req, res) => {
  res.json(db.prepare('SELECT id, nome, email, papel, criado_em FROM usuarios ORDER BY nome').all());
});

router.post('/usuarios', (req, res) => {
  const nome = txt(req.body.nome, 60);
  const email = txt(req.body.email, 120).toLowerCase();
  const senha = String(req.body.senha || '');
  const papel = req.body.papel === 'admin' ? 'admin' : 'cozinha';
  if (!nome || !/^\S+@\S+\.\S+$/.test(email)) throw erro(400, 'Preencha nome e um e-mail válido.');
  if (senha.length < 6) throw erro(400, 'A senha precisa ter pelo menos 6 caracteres.');
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) throw erro(409, 'Já existe um usuário com esse e-mail.');
  db.prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)')
    .run(nome, email, bcrypt.hashSync(senha, 10), papel);
  res.status(201).json({ ok: true });
});

router.delete('/usuarios/:id', (req, res) => {
  if (Number(req.params.id) === req.session.usuario.id) throw erro(400, 'Você não pode excluir o próprio usuário.');
  db.prepare('DELETE FROM usuarios WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
