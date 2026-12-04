// Wrapper de fetch: sempre JSON, sempre lança Error com a mensagem do servidor
export async function api(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let dados = null;
  try { dados = await res.json(); } catch { /* resposta sem corpo */ }
  if (!res.ok) {
    const e = new Error(dados?.erro || `Erro ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return dados;
}

// Garante usuário logado (e com o papel certo); senão manda para o login
export async function exigirLogin(...papeis) {
  try {
    const user = await api('/api/auth/me');
    if (papeis.length && !papeis.includes(user.papel)) {
      location.href = user.papel === 'cozinha' ? '/cozinha.html' : '/login.html';
      return null;
    }
    return user;
  } catch {
    const volta = encodeURIComponent(location.pathname);
    location.href = `/login.html?volta=${volta}`;
    return null;
  }
}

export async function sair() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.href = '/login.html';
}
