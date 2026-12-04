import { api, exigirLogin, sair } from '../api.js';
import { $, $$, esc, hora, minutosDesde, toast, armazenamento, fotoProduto } from '../utils.js';

const PROXIMO = {
  recebido:   { status: 'preparando', rotulo: 'Começar preparo' },
  preparando: { status: 'pronto',     rotulo: 'Marcar como pronto' },
  pronto:     { status: 'entregue',   rotulo: 'Entregue na mesa' },
};
const MIN_ATENCAO = 10;
const MIN_ATRASO = 20;

const pedidos = new Map(); // id -> pedido
let somAtivo = armazenamento.ler('comanda:som', false);
let audioCtx = null;

iniciar();

async function iniciar() {
  const user = await exigirLogin('admin', 'cozinha');
  if (!user) return;
  $('#link-admin').hidden = user.papel !== 'admin';

  await carregar();
  conectar();
  ligarEventos();
  atualizarBotaoSom();
  setInterval(tique, 15_000);
  tique();
}

async function carregar() {
  try {
    const lista = await api('/api/equipe/pedidos');
    pedidos.clear();
    lista.forEach(p => pedidos.set(p.id, p));
    renderTudo();
  } catch (e) {
    toast(e.message, 'erro');
  }
}

/* ---------------- Render ---------------- */
function renderTudo(novoId) {
  ['recebido', 'preparando', 'pronto'].forEach(status => {
    const lista = [...pedidos.values()].filter(p => p.status === status);
    $(`[data-qtd="${status}"]`).textContent = lista.length;
    $(`[data-lista="${status}"]`).innerHTML = lista.length
      ? lista.map(p => ticket(p, p.id === novoId)).join('')
      : '<p class="coluna__vazia">Nada por aqui</p>';
  });
  tique();
}

function ticket(p, novo) {
  const prox = PROXIMO[p.status];
  const podeCancelar = p.status === 'recebido' || p.status === 'preparando';
  return `
    <article class="ticket ${novo ? 'ticket--novo' : ''}" data-status="${p.status}" data-id="${p.id}">
      <div class="ticket__cab">
        <div>
          <div class="ticket__mesa">Mesa ${p.mesa_numero}</div>
          <div class="ticket__meta">#${p.id} · ${hora(p.criado_em)}${p.cliente_nome ? ` · ${esc(p.cliente_nome)}` : ''}</div>
        </div>
        <span class="ticket__tempo" data-desde="${esc(p.criado_em)}"></span>
      </div>
      <ul class="ticket__itens">
        ${p.itens.map(i => `
          <li><b>${i.quantidade}×</b>${fotoProduto(i.imagem_url, i.icone)}<span>${esc(i.nome_produto)}</span>${i.observacao ? `<em>⚠ ${esc(i.observacao)}</em>` : ''}</li>`).join('')}
      </ul>
      ${p.observacao ? `<p class="ticket__obs">📝 ${esc(p.observacao)}</p>` : ''}
      <div class="ticket__acoes">
        ${podeCancelar ? `<button class="btn btn--pequeno btn--perigo" data-cancelar="${p.id}">Cancelar</button>` : ''}
        <button class="btn btn--primario" data-avancar="${p.id}" data-para="${prox.status}">${prox.rotulo}</button>
      </div>
    </article>`;
}

// Atualiza relógio e cronômetro de cada ticket sem redesenhar tudo
function tique() {
  $('#relogio').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $$('[data-desde]').forEach(el => {
    const min = minutosDesde(el.dataset.desde);
    el.textContent = min < 1 ? 'agora' : `${min} min`;
    const status = el.closest('.ticket').dataset.status;
    el.classList.toggle('atencao', status !== 'pronto' && min >= MIN_ATENCAO && min < MIN_ATRASO);
    el.classList.toggle('atrasado', status !== 'pronto' && min >= MIN_ATRASO);
  });
}

/* ---------------- Ações ---------------- */
async function mudarStatus(id, status, botao) {
  botao.disabled = true;
  try {
    const pedido = await api(`/api/equipe/pedidos/${id}/status`, { method: 'PATCH', body: { status } });
    aplicar(pedido);
  } catch (e) {
    toast(e.message, 'erro');
    botao.disabled = false;
    carregar(); // outro dispositivo pode ter mudado o pedido antes
  }
}

function aplicar(pedido, novo = false) {
  if (['entregue', 'cancelado'].includes(pedido.status)) pedidos.delete(pedido.id);
  else pedidos.set(pedido.id, pedido);
  renderTudo(novo ? pedido.id : undefined);
}

/* ---------------- Tempo real ---------------- */
function conectar() {
  const socket = io();
  const ind = $('#conexao');
  const marcar = (on, txt) => { ind.className = `conexao ${on ? 'on' : 'off'}`; ind.querySelector('span').textContent = txt; };

  socket.on('connect', () => {
    socket.emit('entrar:cozinha', res => {
      if (!res?.ok) return (location.href = '/login.html?volta=/cozinha.html');
      marcar(true, 'Ao vivo');
      carregar(); // ressincroniza o que pode ter chegado enquanto estava offline
    });
  });
  socket.on('disconnect', () => marcar(false, 'Reconectando…'));

  socket.on('pedido:novo', pedido => {
    aplicar(pedido, true);
    tocarAlerta();
    toast(`Novo pedido — Mesa ${pedido.mesa_numero}`);
  });
  socket.on('pedido:atualizado', pedido => aplicar(pedido));
}

/* ---------------- Som (navegador só libera após um clique) ---------------- */
function tocarAlerta() {
  if (!somAtivo) return;
  try {
    audioCtx ||= new AudioContext();
    [0, 0.18].forEach((atraso, i) => {
      const osc = audioCtx.createOscillator();
      const ganho = audioCtx.createGain();
      osc.frequency.value = i ? 1046 : 784;
      ganho.gain.setValueAtTime(0.0001, audioCtx.currentTime + atraso);
      ganho.gain.exponentialRampToValueAtTime(0.35, audioCtx.currentTime + atraso + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + atraso + 0.25);
      osc.connect(ganho).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + atraso);
      osc.stop(audioCtx.currentTime + atraso + 0.3);
    });
  } catch { /* sem áudio, segue o jogo */ }
}

function atualizarBotaoSom() {
  const b = $('#btn-som');
  b.setAttribute('aria-pressed', somAtivo);
  b.textContent = somAtivo ? '🔔 Som ligado' : '🔇 Ativar som';
}

function ligarEventos() {
  $('#btn-sair').addEventListener('click', sair);
  $('#btn-som').addEventListener('click', () => {
    somAtivo = !somAtivo;
    armazenamento.salvar('comanda:som', somAtivo);
    atualizarBotaoSom();
    tocarAlerta();
  });

  $('.quadro').addEventListener('click', e => {
    const avancar = e.target.closest('[data-avancar]');
    const cancelar = e.target.closest('[data-cancelar]');
    if (avancar) mudarStatus(avancar.dataset.avancar, avancar.dataset.para, avancar);
    if (cancelar) {
      // Confirmação em dois toques, sem alert() bloqueando a tela da cozinha
      if (cancelar.dataset.confirmar) return mudarStatus(cancelar.dataset.cancelar, 'cancelado', cancelar);
      cancelar.dataset.confirmar = '1';
      cancelar.textContent = 'Confirmar?';
      setTimeout(() => {
        if (!cancelar.isConnected) return;
        delete cancelar.dataset.confirmar;
        cancelar.textContent = 'Cancelar';
      }, 3000);
    }
  });
}
