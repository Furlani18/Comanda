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

/** true quando o sistema pede "reduzir movimento": animações feitas em JS são puladas. */
export const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Chuva rápida de confete saindo de um ponto da tela (comemoração de pedido pronto). */
export function confete(x = innerWidth / 2, y = innerHeight / 3) {
  if (semMovimento()) return;
  // Dentro de um <dialog> aberto, o confete precisa estar nele para aparecer por cima
  const host = document.querySelector('dialog[open]') || document.body;
  const cores = ['#ea580c', '#f59e0b', '#16a34a', '#2563eb', '#db2777', '#facc15'];
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    p.className = 'confete';
    p.style.cssText = `left:${x}px;top:${y}px;background:${cores[i % cores.length]};` +
      `width:${6 + Math.random() * 6}px;height:${4 + Math.random() * 4}px`;
    host.appendChild(p);
    const ang = Math.random() * Math.PI * 2;
    const forca = 90 + Math.random() * 170;
    const dx = Math.cos(ang) * forca;
    const dy = Math.sin(ang) * forca - 120;
    p.animate([
      { transform: 'translate(-50%, -50%) rotate(0)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: .55 },
      { transform: `translate(${dx * 1.15}px, ${dy + 260}px) rotate(${Math.random() * 900}deg)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 600, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => p.remove();
  }
}

/**
 * Faz o número do elemento "contar" de 0 até o valor (ex.: "R$ 1.234,56" ou "42").
 * Textos que não são número ficam como estão.
 */
export function contarAte(el, duracao = 800) {
  const final = el.textContent.trim();
  const m = final.match(/^(R\$\s*)?(-?[\d.]+(?:,\d+)?)$/);
  if (!m || semMovimento()) return;
  const moeda = !!m[1];
  const alvo = parseFloat(m[2].replace(/\./g, '').replace(',', '.'));
  if (!alvo) return;
  const formatar = v => (moeda ? dinheiro(Math.round(v * 100)) : Math.round(v).toLocaleString('pt-BR'));
  const t0 = performance.now();
  el.textContent = formatar(0); // evita piscar o valor final antes do 1º quadro
  const passo = t => {
    const k = Math.min(1, Math.max(0, (t - t0) / duracao)); // o 1º quadro pode vir com horário anterior a t0
    el.textContent = k < 1 ? formatar(alvo * (1 - Math.pow(1 - k, 3))) : final;
    if (k < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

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
