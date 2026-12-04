const express = require('express');
const { exigirLogin } = require('../middleware/auth');
const pedidos = require('../services/pedidos');

const router = express.Router();
router.use(exigirLogin('admin', 'cozinha'));

// Pedidos em andamento (painel da cozinha)
router.get('/pedidos', (req, res) => {
  res.json(pedidos.listarPedidos({ status: pedidos.STATUS_ATIVOS }));
});

// Avançar / cancelar pedido
router.patch('/pedidos/:id/status', (req, res) => {
  const { pedido, mudouCardapio } = pedidos.atualizarStatus(Number(req.params.id), String(req.body.status), {
    usuario: req.session.usuario.nome,
    motivo: req.body.motivo,
  });
  const io = req.app.get('io');
  if (mudouCardapio) io.emit('cardapio:atualizado');
  io.to('cozinha').emit('pedido:atualizado', pedido);
  io.to(`mesa:${pedido.mesa_id}`).emit('pedido:atualizado', pedido);
  res.json(pedido);
});

module.exports = router;
