// Lê o arquivo .env se existir (Node 20.12+)
try { process.loadEnvFile(); } catch { /* sem .env, usa padrões */ }

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');

require('./db');
const { router: rotasPublicas, mesaPorToken } = require('./routes/publico');
const rotasAuth = require('./routes/auth');
const rotasEquipe = require('./routes/equipe');
const rotasAdmin = require('./routes/admin');
const { UPLOAD_DIR } = require('./services/uploads');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.set('io', io);
app.set('trust proxy', 1); // necessário atrás de proxy (Render, Railway…) para cookie seguro e req.ip

if (!process.env.SESSION_SECRET) {
  console.warn('[aviso] SESSION_SECRET não definido — usando um segredo aleatório (sessões caem ao reiniciar).');
}

const sessao = session({
  name: 'comanda.sid',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000, // um turno de 12h
  },
});

app.use(express.json({ limit: '50kb' }));
app.use(sessao);
app.use(express.static(path.join(__dirname, '..', 'public')));
// Fotos dos produtos: nome aleatório e único, então podem ficar em cache por muito tempo
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, fallthrough: false }));

app.use('/api', rotasPublicas);
app.use('/api/auth', rotasAuth);
app.use('/api/equipe', rotasEquipe);
app.use('/api/admin', rotasAdmin);

app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Tratamento central de erros: erros "esperados" têm .status; o resto vira 500 sem vazar detalhes
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ erro: 'Arquivo grande demais.' });
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ erro: status === 500 ? 'Erro interno no servidor.' : err.message });
});

/* ---------------- Tempo real ---------------- */
io.engine.use(sessao); // o socket enxerga a mesma sessão do login

io.on('connection', socket => {
  socket.on('entrar:cozinha', (cb) => {
    const user = socket.request.session?.usuario;
    if (!user) return typeof cb === 'function' && cb({ ok: false });
    socket.join('cozinha');
    typeof cb === 'function' && cb({ ok: true });
  });

  socket.on('entrar:mesa', (token, cb) => {
    const mesa = mesaPorToken(token);
    if (!mesa) return typeof cb === 'function' && cb({ ok: false });
    socket.join(`mesa:${mesa.id}`);
    typeof cb === 'function' && cb({ ok: true });
  });
});

server.listen(PORT, () => {
  console.log(`\n🍔 Comanda rodando em http://localhost:${PORT}\n`);
});
