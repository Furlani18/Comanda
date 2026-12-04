import { api } from '../../api.js';
import { $, $$, esc, dinheiro, hora, parseData, toast, STATUS, fotoProduto } from '../../utils.js';
import { abrirModal, fecharModal } from './modal.js';
import { destacarDepois } from './efeitos.js';

const ACAO = {
  preparando: 'Começar preparo',
  pronto: 'Marcar como pronto',
  entregue: 'Marcar como entregue',
};

const hojeISO = () => new Date().toLocaleDateString('sv-SE');
const diasAtras = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
const PERIODOS = {
  hoje: () => [hojeISO(), hojeISO()],
  ontem: () => [diasAtras(1), diasAtras(1)],
  '7d': () => [diasAtras(6), hojeISO()],
  '30d': () => [diasAtras(29), hojeISO()],
};

// Filtros ficam guardados enquanto o admin navega entre as seções
const filtros = { periodo: 'hoje', de: hojeISO(), ate: hojeISO(), status: '', mesa: '', busca: '' };
let dados = null;
let alvoAtual;

const dataHora = s => parseData(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export async function render(alvo) {
  alvoAtual = alvo;
  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Pedidos</h1>
        <p>Histórico completo, com filtros, detalhes e linha do tempo de cada pedido</p>
      </div>
      <div class="cab-pagina__acoes">
        <button class="btn" id="btn-csv">Exportar CSV</button>
        <button class="btn" id="btn-atualizar">↻ Atualizar</button>
      </div>
    </header>

    <div class="filtros">
      <div class="segmentos" role="group" aria-label="Período">
        ${[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['30d', '30 dias'], ['custom', 'Período']]
          .map(([v, r]) => `<button type="button" data-periodo="${v}" aria-pressed="${filtros.periodo === v}">${r}</button>`).join('')}
      </div>
      <span class="filtros__datas" id="datas" ${filtros.periodo === 'custom' ? '' : 'hidden'}>
        <input class="input" type="date" id="f-de" value="${filtros.de}" aria-label="De">
        <input class="input" type="date" id="f-ate" value="${filtros.ate}" aria-label="Até">
      </span>
      <select class="select" id="f-status" aria-label="Status">
        <option value="">Todos os status</option>
        ${Object.entries(STATUS).map(([v, s]) => `<option value="${v}" ${filtros.status === v ? 'selected' : ''}>${s.rotulo}</option>`).join('')}
      </select>
      <input class="input input--curto" type="number" min="1" id="f-mesa" placeholder="Mesa" value="${esc(filtros.mesa)}" aria-label="Número da mesa">
      <input class="input" type="search" id="f-busca" placeholder="Nº do pedido ou cliente…" value="${esc(filtros.busca)}" aria-label="Buscar">
    </div>

    <section class="indicadores" id="resumo"></section>

    <section class="cartao">
      <div class="tabela-wrap">
        <table class="tabela tabela--clicavel">
          <thead><tr><th>#</th><th>Quando</th><th>Mesa</th><th>Cliente</th><th class="num">Itens</th><th>Status</th><th class="num">Total</th></tr></thead>
          <tbody id="tbody-pedidos"><tr><td colspan="7"><div class="carregando"></div></td></tr></tbody>
        </table>
      </div>
    </section>
    <p class="nota" id="nota-limite" hidden></p>`;

  ligarFiltros();
  await carregar();
}

function ligarFiltros() {
  $$('[data-periodo]').forEach(b => b.addEventListener('click', () => {
    filtros.periodo = b.dataset.periodo;
    $$('[data-periodo]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('#datas').hidden = filtros.periodo !== 'custom';
    if (PERIODOS[filtros.periodo]) [filtros.de, filtros.ate] = PERIODOS[filtros.periodo]();
    $('#f-de').value = filtros.de;
    $('#f-ate').value = filtros.ate;
    carregar();
  }));
  $('#f-de').addEventListener('change', e => { filtros.de = e.target.value; carregar(); });
  $('#f-ate').addEventListener('change', e => { filtros.ate = e.target.value; carregar(); });
  $('#f-status').addEventListener('change', e => { filtros.status = e.target.value; carregar(); });

  let espera;
  const comAtraso = (campo, valor) => { filtros[campo] = valor; clearTimeout(espera); espera = setTimeout(carregar, 300); };
  $('#f-mesa').addEventListener('input', e => comAtraso('mesa', e.target.value));
  $('#f-busca').addEventListener('input', e => comAtraso('busca', e.target.value.trim()));

  $('#btn-atualizar').addEventListener('click', carregar);
  $('#btn-csv').addEventListener('click', exportarCSV);
  $('#tbody-pedidos').addEventListener('click', e => {
    const tr = e.target.closest('[data-pedido]');
    if (tr) abrirPedido(Number(tr.dataset.pedido));
  });
  $('#tbody-pedidos').addEventListener('keydown', e => {
    const tr = e.target.closest('[data-pedido]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirPedido(Number(tr.dataset.pedido)); }
  });
}

async function carregar() {
  const qs = new URLSearchParams({ de: filtros.de, ate: filtros.ate, status: filtros.status, mesa: filtros.mesa, busca: filtros.busca });
  try {
    dados = await api(`/api/admin/pedidos?${qs}`);
  } catch (e) {
    toast(e.message, 'erro');
    return;
  }
  if (!alvoAtual.isConnected || !$('#tbody-pedidos')) return; // saiu da seção enquanto carregava

  const r = dados.resumo;
  $('#resumo').innerHTML = `
    <div class="cartao indicador"><div class="indicador__rotulo">Pedidos</div><div class="indicador__valor">${r.total}</div></div>
    <div class="cartao indicador"><div class="indicador__rotulo">Faturamento</div><div class="indicador__valor">${dinheiro(r.faturamento_centavos)}</div></div>
    <div class="cartao indicador"><div class="indicador__rotulo">Em andamento</div><div class="indicador__valor">${r.em_andamento}</div></div>
    <div class="cartao indicador"><div class="indicador__rotulo">Cancelados</div><div class="indicador__valor">${r.cancelados}</div></div>`;

  const umDia = dados.de === dados.ate;
  $('#tbody-pedidos').innerHTML = dados.pedidos.length ? dados.pedidos.map(p => `
    <tr data-pedido="${p.id}" data-linha="${p.id}" tabindex="0" class="${p.status === 'cancelado' ? 'inativo' : ''}">
      <td><strong>${p.id}</strong></td>
      <td>${umDia ? hora(p.criado_em) : dataHora(p.criado_em)}</td>
      <td>Mesa ${p.mesa_numero}</td>
      <td>${esc(p.cliente_nome) || '<span class="mudo">—</span>'}</td>
      <td class="num">${p.qtd_itens}</td>
      <td><span class="selo selo--${STATUS[p.status].cor}">${STATUS[p.status].rotulo}</span></td>
      <td class="num">${dinheiro(p.total_centavos)}</td>
    </tr>`).join('')
    : '<tr><td colspan="7" class="vazio"><strong>Nenhum pedido encontrado</strong>Ajuste os filtros acima.</td></tr>';

  const nota = $('#nota-limite');
  nota.hidden = r.total <= dados.pedidos.length;
  nota.textContent = `Mostrando os ${dados.pedidos.length} pedidos mais recentes de ${r.total}. Use os filtros para refinar.`;
}

/* ---------------- Detalhe do pedido ---------------- */
async function abrirPedido(id) {
  let p;
  try {
    p = await api(`/api/admin/pedidos/${id}`);
  } catch (e) {
    return toast(e.message, 'erro');
  }

  const historico = p.historico.length ? p.historico
    : [{ status: 'recebido', usuario_nome: '', observacao: '', criado_em: p.criado_em }]; // pedidos de antes do histórico

  const avancar = p.proximos.find(s => s !== 'cancelado');
  const podeCancelar = p.proximos.includes('cancelado');

  abrirModal({
    titulo: `Pedido #${p.id}`,
    largo: true,
    html: `
      <div class="pedido-det__topo">
        <span class="selo selo--${STATUS[p.status].cor}">${STATUS[p.status].rotulo}</span>
        <span><strong>Mesa ${p.mesa_numero}</strong>${p.cliente_nome ? ` · ${esc(p.cliente_nome)}` : ''}</span>
        <span class="mudo">${dataHora(p.criado_em)}</span>
      </div>

      <table class="tabela tabela--compacta">
        <thead><tr><th>Item</th><th class="num">Qtd</th><th class="num">Unit.</th><th class="num">Subtotal</th></tr></thead>
        <tbody>
          ${p.itens.map(i => `
            <tr>
              <td><div class="produto-cel">${fotoProduto(i.imagem_url, i.icone, 'foto-prod--p')}<div>${esc(i.nome_produto)}${i.observacao ? `<small class="obs">⚠ ${esc(i.observacao)}</small>` : ''}</div></div></td>
              <td class="num">${i.quantidade}</td>
              <td class="num">${dinheiro(i.preco_unit_centavos)}</td>
              <td class="num">${dinheiro(i.preco_unit_centavos * i.quantidade)}</td>
            </tr>`).join('')}
        </tbody>
        <tfoot><tr><td colspan="3">Total</td><td class="num">${dinheiro(p.total_centavos)}</td></tr></tfoot>
      </table>

      ${p.observacao ? `<p class="pedido-det__obs">📝 ${esc(p.observacao)}</p>` : ''}
      ${p.status === 'cancelado' ? `<p class="pedido-det__cancel"><strong>Motivo do cancelamento:</strong> ${esc(p.motivo_cancelamento) || 'não informado'}</p>` : ''}

      <div>
        <h3 class="pedido-det__sub">Linha do tempo</h3>
        <ol class="linha-tempo">
          ${historico.map(h => `
            <li class="linha-tempo__item linha-tempo__item--${STATUS[h.status]?.cor || 'cinza'}">
              <strong>${STATUS[h.status]?.rotulo || esc(h.status)}</strong>
              <span>${dataHora(h.criado_em)}${h.usuario_nome ? ` · ${esc(h.usuario_nome)}` : ''}</span>
              ${h.observacao ? `<em>${esc(h.observacao)}</em>` : ''}
            </li>`).join('')}
        </ol>
      </div>

      ${avancar || podeCancelar ? `
        <div class="pedido-det__acoes">
          ${podeCancelar ? `
            <div class="pedido-det__cancelar">
              <input class="input" id="motivo" maxlength="200" placeholder="Motivo do cancelamento (ex.: cliente desistiu)">
              <button type="button" class="btn btn--perigo" id="btn-cancelar-pedido">Cancelar pedido</button>
            </div>` : ''}
          ${avancar ? `<button type="button" class="btn btn--primario" id="btn-avancar" data-para="${avancar}">${ACAO[avancar]}</button>` : ''}
        </div>` : ''}`,
  });

  $('#btn-avancar')?.addEventListener('click', e => mudarStatus(p.id, e.target.dataset.para, e.target));
  $('#btn-cancelar-pedido')?.addEventListener('click', e => {
    const motivo = $('#motivo').value.trim();
    if (!motivo) { $('#motivo').focus(); return toast('Informe o motivo do cancelamento.', 'erro'); }
    mudarStatus(p.id, 'cancelado', e.target, motivo);
  });
}

async function mudarStatus(id, status, botao, motivo = '') {
  botao.disabled = true;
  try {
    await api(`/api/equipe/pedidos/${id}/status`, { method: 'PATCH', body: { status, motivo } });
    toast(status === 'cancelado' ? `Pedido #${id} cancelado; itens devolvidos ao estoque` : `Pedido #${id}: ${STATUS[status].rotulo}`);
    fecharModal();
    destacarDepois(id);
    await carregar();
    abrirPedido(id);
  } catch (e) {
    toast(e.message, 'erro');
    botao.disabled = false;
  }
}

/* ---------------- Exportação ---------------- */
function exportarCSV() {
  if (!dados?.pedidos.length) return toast('Nada para exportar com esses filtros.', 'erro');
  const campo = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Pedido', 'Data', 'Mesa', 'Cliente', 'Itens', 'Status', 'Total', 'Motivo cancelamento']]
    .concat(dados.pedidos.map(p => [
      p.id, p.criado_em, p.mesa_numero, p.cliente_nome, p.qtd_itens, STATUS[p.status].rotulo,
      (p.total_centavos / 100).toFixed(2).replace('.', ','), p.motivo_cancelamento,
    ]));
  // BOM + ponto e vírgula: abre certinho no Excel em português
  const csv = '﻿' + linhas.map(l => l.map(campo).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `pedidos_${dados.de}_a_${dados.ate}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
