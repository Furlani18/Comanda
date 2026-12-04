// Efeitos visuais do admin: números que "contam" e destaque da linha que acabou de ser salva.
import { $$, contarAte } from '../../utils.js';

let pendente = null; // id da linha a destacar no próximo desenho da tabela

/** Pede para destacar a linha `[data-linha="id"]` quando a tabela for redesenhada. */
export function destacarDepois(id) {
  pendente = { id: String(id), ate: Date.now() + 5000 };
}

function aplicarDestaque(raiz) {
  if (!pendente || Date.now() > pendente.ate) return (pendente = null);
  const linha = raiz.matches?.(`[data-linha="${pendente.id}"]`) ? raiz : raiz.querySelector?.(`[data-linha="${pendente.id}"]`);
  if (!linha) return;
  pendente = null;
  linha.classList.add('linha--destaque');
  linha.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  setTimeout(() => linha.classList.remove('linha--destaque'), 2600);
}

function contarNumeros(raiz) {
  $$('.indicador__valor', raiz).forEach(el => {
    if (el.dataset.contado) return;
    el.dataset.contado = '1';
    contarAte(el);
  });
}

/** Observa a área de conteúdo: tudo que for desenhado ali ganha os efeitos. */
export function ligarEfeitos(area) {
  new MutationObserver(mudancas => {
    mudancas.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1) return;
      contarNumeros(n.parentElement || n);
      aplicarDestaque(n);
    }));
  }).observe(area, { childList: true, subtree: true });
}
