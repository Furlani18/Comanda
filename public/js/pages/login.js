import { api } from '../api.js';
import { $, $$ } from '../utils.js';

const params = new URLSearchParams(location.search);

// Só aceita caminhos internos no ?volta= (evita redirecionar para site externo)
function destino(papel) {
  const volta = params.get('volta');
  if (volta && /^\/[a-z0-9-]+\.html$/i.test(volta)) {
    if (papel === 'cozinha' && volta.includes('admin')) return '/cozinha.html';
    return volta;
  }
  return papel === 'admin' ? '/admin.html' : '/cozinha.html';
}

// Já logado? Vai direto
api('/api/auth/me').then(u => { location.href = destino(u.papel); }).catch(() => {});

$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = $('#erro');
  const btn = $('#btn-entrar');
  erro.hidden = true;

  const email = $('#email').value.trim();
  const senha = $('#senha').value;
  if (!email || !senha) {
    erro.textContent = 'Preencha e-mail e senha.';
    erro.hidden = false;
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Entrando…';
  try {
    const user = await api('/api/auth/login', { method: 'POST', body: { email, senha } });
    location.href = destino(user.papel);
  } catch (err) {
    erro.textContent = err.message;
    erro.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Entrar';
  }
});

$$('[data-demo]').forEach(b => b.addEventListener('click', () => {
  const [email, senha] = b.dataset.demo.split('|');
  $('#email').value = email;
  $('#senha').value = senha;
  $('#form-login').requestSubmit();
}));
