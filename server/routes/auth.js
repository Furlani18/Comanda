const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');

const router = express.Router();

// Limite simples de tentativas por IP para dificultar força bruta
const tentativas = new Map();
const MAX_TENTATIVAS = 5;
const JANELA_MS = 10 * 60 * 1000;

function bloqueado(ip) {
  const t = tentativas.get(ip);
  if (!t) return false;
  if (Date.now() - t.inicio > JANELA_MS) { tentativas.delete(ip); return false; }
  return t.qtd >= MAX_TENTATIVAS;
}

function registrarFalha(ip) {
  const t = tentativas.get(ip);
  if (!t || Date.now() - t.inicio > JANELA_MS) tentativas.set(ip, { qtd: 1, inicio: Date.now() });
  else t.qtd++;
}

router.post('/login', (req, res) => {
  if (bloqueado(req.ip)) {
    return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
  }
  const { email, senha } = req.body;
  const user = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(String(email || '').toLowerCase().trim());
  if (!user || !bcrypt.compareSync(String(senha || ''), user.senha_hash)) {
    registrarFalha(req.ip);
    return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  }
  tentativas.delete(req.ip);
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ erro: 'Erro ao iniciar sessão.' });
    req.session.usuario = { id: user.id, nome: user.nome, papel: user.papel };
    res.json(req.session.usuario);
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  if (!req.session.usuario) return res.status(401).json({ erro: 'Não autenticado.' });
  res.json(req.session.usuario);
});

module.exports = router;
