const express = require('express');
const { db } = require('../db');
const pedidos = require('../services/pedidos');

const router = express.Router();

function mesaPorToken(token) {
  return db.prepare('SELECT id, numero FROM mesas WHERE token = ? AND ativa = 1').get(String(token || ''));
}

// Dados da mesa a partir do token do QR Code
router.get('/mesa/:token', (req, res) => {
  const mesa = mesaPorToken(req.params.token);
  if (!mesa) return res.status(404).json({ erro: 'Mesa não encontrada. Escaneie o QR Code novamente.' });
  res.json({ numero: mesa.numero });
});

// Cardápio agrupado por categoria (só produtos ativos)
router.get('/cardapio', (req, res) => {
  const categorias = db.prepare('SELECT id, nome, icone FROM categorias ORDER BY ordem, nome').all();
  const produtos = db.prepare(`
    SELECT id, categoria_id, nome, descricao, preco_centavos, imagem_url, destaque,
           (estoque IS NOT NULL AND estoque <= 0) AS esgotado
    FROM produtos WHERE ativo = 1 ORDER BY esgotado, destaque DESC, nome`).all();
  const resultado = categorias
    .map(c => ({ ...c, produtos: produtos.filter(p => p.categoria_id === c.id) }))
    .filter(c => c.produtos.length);
  res.json(resultado);
});

// Cliente envia pedido
router.post('/pedidos', (req, res) => {
  const mesa = mesaPorToken(req.body.token);
  if (!mesa) return res.status(404).json({ erro: 'Mesa inválida.' });

  const { pedido, mudouCardapio } = pedidos.criarPedido({
    mesaId: mesa.id,
    clienteNome: req.body.cliente_nome,
    observacao: req.body.observacao,
    itens: req.body.itens,
  });

  const io = req.app.get('io');
  io.to('cozinha').emit('pedido:novo', pedido);
  if (mudouCardapio) io.emit('cardapio:atualizado'); // algum item esgotou: celulares recarregam o cardápio
  res.status(201).json(pedido);
});

// Pedidos de hoje da mesa (para o cliente acompanhar mesmo depois de recarregar a página)
router.get('/mesa/:token/pedidos', (req, res) => {
  const mesa = mesaPorToken(req.params.token);
  if (!mesa) return res.status(404).json({ erro: 'Mesa inválida.' });
  const hoje = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD
  res.json(pedidos.listarPedidos({ mesaId: mesa.id, desde: hoje }).reverse());
});

// Atalho da página inicial para abrir a mesa 1 sem escanear QR (em produção, só com DEMO=true)
router.get('/demo/mesa', (req, res) => {
  const demoLigado = process.env.NODE_ENV !== 'production' || process.env.DEMO === 'true';
  if (!demoLigado) return res.status(404).json({ erro: 'Indisponível.' });
  const mesa = db.prepare('SELECT token FROM mesas WHERE ativa = 1 ORDER BY numero LIMIT 1').get();
  if (!mesa) return res.status(404).json({ erro: 'Nenhuma mesa ativa.' });
  res.json({ url: `/mesa.html?t=${mesa.token}` });
});

module.exports = { router, mesaPorToken };
