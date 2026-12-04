import { $ } from '../../utils.js';

let aoSalvarAtual = null;

/**
 * Abre o modal genérico com um formulário.
 * aoSalvar(form) pode lançar Error — a mensagem aparece dentro do modal e ele continua aberto.
 */
export function abrirModal({ titulo, html, rotuloSalvar = 'Salvar', aoSalvar, largo = false }) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-corpo').innerHTML = html;
  $('#modal-salvar').textContent = rotuloSalvar;
  // Sem aoSalvar = modal só de leitura (ex.: detalhe do pedido)
  $('#modal-salvar').hidden = !aoSalvar;
  $('#modal-cancelar').textContent = aoSalvar ? 'Cancelar' : 'Fechar';
  $('#modal').classList.toggle('modal--largo', largo);
  aoSalvarAtual = aoSalvar;
  $('#modal').showModal();
  if (aoSalvar) $('#modal-corpo').querySelector('input, select, textarea')?.focus();
}

export function fecharModal() {
  $('#modal').close();
  aoSalvarAtual = null;
}

$('#modal-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!aoSalvarAtual) return;
  const btn = $('#modal-salvar');
  $('#modal-corpo .erro-form')?.remove();
  btn.disabled = true;
  try {
    await aoSalvarAtual(e.target);
    fecharModal();
  } catch (err) {
    const p = document.createElement('p');
    p.className = 'erro-form';
    p.setAttribute('role', 'alert');
    p.textContent = err.message;
    $('#modal-corpo').prepend(p);
  } finally {
    btn.disabled = false;
  }
});

$('#modal-fechar').addEventListener('click', fecharModal);
$('#modal-cancelar').addEventListener('click', fecharModal);
