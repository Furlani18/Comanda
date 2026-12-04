const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const dinheiro = centavos => fmt.format((centavos || 0) / 100);

// Escapa texto vindo do usuário/banco antes de usar em innerHTML (evita XSS)
export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/**
 * Miniatura padrão de produto, usada em todo o site: a foto enviada no admin
 * ou, sem foto, o emoji da categoria. `classe` ajusta o tamanho (ex.: 'foto-prod--g').
 */
export function fotoProduto(url, reserva = '🍽️', classe = '') {
  return `<span class="foto-prod ${classe}"><span aria-hidden="true">${esc(reserva || '🍽️')}</span>${
    url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ''}</span>`;
}

// Foto que não carrega (arquivo apagado, link quebrado) some e deixa o emoji aparecer
document.addEventListener('error', e => {
  if (e.target instanceof HTMLImageElement && e.target.parentElement?.classList.contains('foto-prod')) e.target.remove();
}, true);

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

// "2026-12-04 09:35:23" (horário local do servidor) -> Date
export const parseData = s => new Date(String(s).replace(' ', 'T'));

export function hora(s) {
  return parseData(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function minutosDesde(s) {
  return Math.max(0, Math.floor((Date.now() - parseData(s).getTime()) / 60000));
}

export const STATUS = {
  recebido:   { rotulo: 'Recebido',     cor: 'azul' },
  preparando: { rotulo: 'Em preparo',   cor: 'laranja' },
  pronto:     { rotulo: 'Pronto',       cor: 'verde' },
  entregue:   { rotulo: 'Entregue',     cor: 'cinza' },
  cancelado:  { rotulo: 'Cancelado',    cor: 'vermelho' },
};

let toastTimer;
export function toast(msg, tipo = 'ok') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = `toast toast--${tipo} toast--visivel`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('toast--visivel'), 3200);
}

// localStorage pode falhar (aba anônima, cota cheia) — nunca deixa quebrar a página
export const armazenamento = {
  ler(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; }
  },
  salvar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* ignora */ }
  },
};
