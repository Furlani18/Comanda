import { api, exigirLogin, sair } from '../api.js';
import { $, $$, esc, hora, minutosDesde, toast, armazenamento, fotoProduto, semMovimento } from '../utils.js';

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
  // Guarda onde cada ticket estava, para animar a mudança de coluna depois (técnica FLIP)
  const antes = new Map($$('.ticket').map(t => [t.dataset.id, { el: t, r: t.getBoundingClientRect() }]));

  ['recebido', 'preparando', 'pronto'].forEach(status => {
    const lista = [...pedidos.values()].filter(p => p.status === status);
    $(`[data-qtd="${status}"]`).textContent = lista.length;
    $(`[data-lista="${status}"]`).innerHTML = lista.length
      ? lista.map(p => ticket(p, p.id === novoId)).join('')
      : '<p class="coluna__vazia">Nada por aqui</p>';
  });
  tique();
  animarMudancas(antes);
}

function animarMudancas(antes) {
  if (semMovimento() || !antes.size) return;
  $$('.ticket').forEach(t => {
    const velho = antes.get(t.dataset.id);
    if (!velho) return;
    antes.delete(t.dataset.id);
    const r = t.getBoundingClientRect();
    const dx = velho.r.left - r.left, dy = velho.r.top - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const mudouColuna = Math.abs(dx) > 40;
    if (mudouColuna) { // a rolagem das colunas cortaria o ticket no meio do caminho
      const quadro = $('.quadro');
      quadro.classList.add('quadro--animando');
      clearTimeout(quadro._fim);
      quadro._fim = setTimeout(() => quadro.classList.remove('quadro--animando'), 560);
    }
    t.animate([
      { transform: `translate(${dx}px, ${dy}px)${mudouColuna ? ' scale(1.03)' : ''}`, zIndex: 5 },
      { transform: 'translate(0, 0)', zIndex: 5 },
    ], { duration: mudouColuna ? 520 : 300, easing: 'cubic-bezier(.3, .8, .3, 1)' });
  });
  // Os que saíram do quadro (entregues/cancelados) somem suavemente no lugar onde estavam
  antes.forEach(({ el, r }) => {
    Object.assign(el.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, margin: 0, zIndex: 5, pointerEvents: 'none' });
    document.body.appendChild(el);
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-12px) scale(.94)' }],
      { duration: 380, easing: 'ease-in' }).onfinish = () => el.remove();
  });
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
      <div class="ticket__relogio" aria-hidden="true"><i></i></div>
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
    const ticket = el.closest('.ticket');
    const status = ticket.dataset.status;
    el.classList.toggle('atencao', status !== 'pronto' && min >= MIN_ATENCAO && min < MIN_ATRASO);
    el.classList.toggle('atrasado', status !== 'pronto' && min >= MIN_ATRASO);
    // O ticket inteiro muda de cor: verde → amarelo → vermelho, com a barra do tempo enchendo até o limite
    ticket.dataset.urgencia = status === 'pronto' ? 'pronto' : min >= MIN_ATRASO ? 'atrasado' : min >= MIN_ATENCAO ? 'atencao' : 'ok';
    const barra = $('.ticket__relogio i', ticket);
    if (barra) barra.style.width = `${Math.min(100, (min / MIN_ATRASO) * 100)}%`;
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
