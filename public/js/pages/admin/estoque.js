import { api } from '../../api.js';
import { $, $$, esc, parseData, toast, fotoProduto } from '../../utils.js';
import { abrirModal } from './modal.js';
import { destacarDepois } from './efeitos.js';

const TIPO = {
  entrada: { rotulo: 'Entrada',  cor: 'verde' },
  saida:   { rotulo: 'Saída',    cor: 'vermelho' },
  ajuste:  { rotulo: 'Ajuste',   cor: 'azul' },
  venda:   { rotulo: 'Venda',    cor: 'laranja' },
  estorno: { rotulo: 'Estorno',  cor: 'cinza' },
};

let produtos = [];
let alvoAtual;
let filtro = 'todos';

function situacao(p) {
  if (p.estoque === null) return { chave: 'sem', rotulo: 'Sem controle', cor: 'cinza' };
  if (p.estoque <= 0) return { chave: 'esgotado', rotulo: 'Esgotado', cor: 'vermelho' };
  if (p.estoque <= p.estoque_minimo) return { chave: 'baixo', rotulo: 'Estoque baixo', cor: 'laranja' };
  return { chave: 'ok', rotulo: 'Ok', cor: 'verde' };
}

/** Bolinha com o nº de alertas no menu lateral. */
export async function atualizarAlerta() {
  try {
    const a = await api('/api/admin/estoque/alertas');
    const n = a.esgotados + a.baixos;
    const el = $('#alerta-estoque');
    el.hidden = n === 0;
    el.textContent = n;
    el.title = `${a.esgotados} esgotado(s), ${a.baixos} com estoque baixo`;
  } catch { /* não é crítico */ }
}

export async function render(alvo) {
  alvoAtual = alvo;
  const r = await api('/api/admin/estoque');
  produtos = r.produtos;
  const controlados = produtos.filter(p => p.estoque !== null);

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Estoque</h1>
        <p>Cada pedido dá baixa automática; cancelamentos devolvem ao estoque. Produto que zera aparece como esgotado no cardápio.</p>
      </div>
    </header>

    <section class="indicadores">
      <div class="cartao indicador"><div class="indicador__rotulo">Itens controlados</div><div class="indicador__valor">${controlados.length}</div></div>
      <div class="cartao indicador ${r.alertas.baixos ? 'indicador--alerta' : ''}"><div class="indicador__rotulo">Estoque baixo</div><div class="indicador__valor">${r.alertas.baixos}</div></div>
      <div class="cartao indicador ${r.alertas.esgotados ? 'indicador--perigo' : ''}"><div class="indicador__rotulo">Esgotados</div><div class="indicador__valor">${r.alertas.esgotados}</div></div>
      <div class="cartao indicador"><div class="indicador__rotulo">Unidades vendidas hoje</div><div class="indicador__valor">${controlados.reduce((s, p) => s + p.vendidos_hoje, 0)}</div></div>
    </section>

    <div class="filtros">
      <div class="segmentos" role="group" aria-label="Filtrar">
        ${[['todos', 'Todos'], ['alerta', 'Precisa de atenção'], ['controlados', 'Controlados'], ['sem', 'Sem controle']]
          .map(([v, rot]) => `<button type="button" data-filtro="${v}" aria-pressed="${filtro === v}">${rot}</button>`).join('')}
      </div>
      <input class="input" type="search" id="busca-estoque" placeholder="Buscar produto…" aria-label="Buscar produto">
    </div>

    <section class="cartao">
      <div class="tabela-wrap">
        <table class="tabela">
          <thead><tr><th>Produto</th><th>Situação</th><th class="num">Em estoque</th><th class="num">Mínimo</th><th class="num">Vendidos hoje</th><th></th></tr></thead>
          <tbody id="tbody-estoque"></tbody>
        </table>
      </div>
    </section>`;

  renderLinhas();
  $$('[data-filtro]').forEach(b => b.addEventListener('click', () => {
    filtro = b.dataset.filtro;
    $$('[data-filtro]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderLinhas();
  }));
  $('#busca-estoque').addEventListener('input', renderLinhas);
  $('#tbody-estoque').addEventListener('click', aoClicar);
  atualizarAlerta();
}

function renderLinhas() {
  const busca = $('#busca-estoque').value.trim().toLowerCase();
  const lista = produtos.filter(p => {
    const s = situacao(p).chave;
    if (busca && !p.nome.toLowerCase().includes(busca)) return false;
    if (filtro === 'alerta') return s === 'baixo' || s === 'esgotado';
    if (filtro === 'controlados') return s !== 'sem';
    if (filtro === 'sem') return s === 'sem';
    return true;
  });

  $('#tbody-estoque').innerHTML = lista.length ? lista.map(p => {
    const s = situacao(p);
    const controlado = p.estoque !== null;
    const pct = controlado && p.estoque_minimo ? Math.min(100, (p.estoque / (p.estoque_minimo * 3)) * 100) : 100;
    return `
      <tr class="${p.ativo ? '' : 'inativo'}" data-linha="${p.id}">
        <td>
          <div class="produto-cel">
            ${fotoProduto(p.imagem_url, p.categoria_icone)}
            <div>${esc(p.nome)}<small>${esc(p.categoria_nome)}${p.ativo ? '' : ' · fora do cardápio'}</small></div>
          </div>
        </td>
        <td><span class="selo selo--${s.cor}">${s.rotulo}</span></td>
        <td class="num">
          ${controlado ? `<strong class="estoque-qtd">${p.estoque}</strong>
            <span class="estoque-barra estoque-barra--${s.cor}" aria-hidden="true"><i style="width:${pct}%"></i></span>` : '<span class="mudo">—</span>'}
        </td>
        <td class="num">${controlado ? p.estoque_minimo : '<span class="mudo">—</span>'}</td>
        <td class="num">${controlado ? p.vendidos_hoje : '<span class="mudo">—</span>'}</td>
        <td class="acoes">
          ${controlado ? `
            <button class="btn btn--pequeno btn--primario" data-lancar="${p.id}">Movimentar</button>
            <button class="btn btn--pequeno" data-historico="${p.id}">Histórico</button>
            <button class="btn btn--pequeno btn--fantasma" data-config="${p.id}" title="Configurar">⚙</button>`
          : `<button class="btn btn--pequeno" data-config="${p.id}">Controlar estoque</button>`}
        </td>
      </tr>`;
  }).join('')
    : '<tr><td colspan="6" class="vazio">Nenhum produto nessa lista.</td></tr>';
}

function aoClicar(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const id = Number(b.dataset.lancar || b.dataset.historico || b.dataset.config);
  const p = produtos.find(x => x.id === id);
  if (!p) return;
  if (b.dataset.lancar) formMovimento(p);
  if (b.dataset.historico) verHistorico(p);
  if (b.dataset.config) formConfig(p);
}

const recarregar = () => render(alvoAtual);

function formMovimento(p) {
  abrirModal({
    titulo: `Movimentar estoque · ${p.nome}`,
    rotuloSalvar: 'Registrar',
    html: `
      <p class="mudo">Em estoque agora: <strong style="color:var(--ink)">${p.estoque}</strong> unidade(s)</p>
      <div class="segmentos segmentos--bloco" role="radiogroup" aria-label="Tipo">
        <label><input type="radio" name="tipo" value="entrada" checked><span>➕ Entrada<small>Compra / reposição</small></span></label>
        <label><input type="radio" name="tipo" value="saida"><span>➖ Saída<small>Perda, quebra, consumo</small></span></label>
        <label><input type="radio" name="tipo" value="ajuste"><span>🔢 Ajuste<small>Contagem física</small></span></label>
      </div>
      <div class="form-grade">
        <label class="campo"><span id="rotulo-qtd">Quantidade a adicionar</span>
          <input class="input" name="quantidade" type="number" min="0" step="1" required inputmode="numeric"></label>
        <label class="campo"><span>Motivo (opcional)</span>
          <input class="input" name="motivo" maxlength="120" placeholder="Ex.: NF 1234, pote quebrado…"></label>
      </div>
      <p class="mudo" id="previa"></p>`,
    aoSalvar: async form => {
      const f = form.elements;
      if (f.quantidade.value === '') throw new Error('Informe a quantidade.');
      const r = await api(`/api/admin/estoque/${p.id}/movimentos`, {
        method: 'POST',
        body: { tipo: f.tipo.value, quantidade: Number(f.quantidade.value), motivo: f.motivo.value },
      });
      toast(`${p.nome}: estoque agora é ${r.saldo}`);
      destacarDepois(p.id);
      recarregar();
    },
  });

  const form = $('#modal-form');
  const atualizarPrevia = () => {
    const tipo = form.elements.tipo.value;
    const q = Number(form.elements.quantidade.value || 0);
    $('#rotulo-qtd').textContent = { entrada: 'Quantidade a adicionar', saida: 'Quantidade a retirar', ajuste: 'Quantidade contada' }[tipo];
    const novo = tipo === 'entrada' ? p.estoque + q : tipo === 'saida' ? p.estoque - q : q;
    $('#previa').textContent = form.elements.quantidade.value === '' ? '' : `Estoque passa de ${p.estoque} para ${novo}.`;
  };
  // Ouvintes nos campos recém-criados (o <form> do modal é reaproveitado entre aberturas)
  $$('#modal-corpo input').forEach(i => i.addEventListener('input', atualizarPrevia));
}

function formConfig(p) {
  const controlado = p.estoque !== null;
  abrirModal({
    titulo: `Estoque · ${p.nome}`,
    html: `
      <label class="checkbox"><input type="checkbox" name="controlar" ${controlado ? 'checked' : ''}> Controlar estoque deste produto</label>
      <p class="mudo">Use para itens prontos ou contáveis (bebidas, sobremesas). Pratos montados na hora podem ficar sem controle.</p>
      <div class="form-grade" id="campos-estoque">
        ${controlado ? '' : `
          <label class="campo"><span>Quantidade atual</span>
            <input class="input" name="quantidade" type="number" min="0" step="1" inputmode="numeric" value="0"></label>`}
        <label class="campo"><span>Alertar quando chegar a</span>
          <input class="input" name="estoque_minimo" type="number" min="0" step="1" inputmode="numeric" value="${p.estoque_minimo}"></label>
      </div>
      ${controlado ? '<p class="mudo">Desligar o controle apaga o saldo atual (o histórico continua guardado).</p>' : ''}`,
    aoSalvar: async form => {
      const f = form.elements;
      await api(`/api/admin/estoque/${p.id}`, {
        method: 'PUT',
        body: {
          controlar: f.controlar.checked,
          quantidade: f.quantidade ? Number(f.quantidade.value) : undefined,
          estoque_minimo: Number(f.estoque_minimo.value || 0),
        },
      });
      toast(f.controlar.checked ? 'Controle de estoque salvo' : 'Controle de estoque desligado');
      destacarDepois(p.id);
      recarregar();
    },
  });
  const form = $('#modal-form');
  const alternar = () => { $('#campos-estoque').hidden = !form.elements.controlar.checked; };
  form.elements.controlar.addEventListener('change', alternar);
  alternar();
}

async function verHistorico(p) {
  let movs;
  try {
    movs = await api(`/api/admin/estoque/${p.id}/movimentos`);
  } catch (e) {
    return toast(e.message, 'erro');
  }
  const quando = s => parseData(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  abrirModal({
    titulo: `Histórico · ${p.nome}`,
    largo: true,
    html: movs.length ? `
      <div class="tabela-wrap">
        <table class="tabela tabela--compacta">
          <thead><tr><th>Quando</th><th>Tipo</th><th class="num">Qtd</th><th class="num">Saldo</th><th>Detalhe</th></tr></thead>
          <tbody>
            ${movs.map(m => `
              <tr>
                <td>${quando(m.criado_em)}</td>
                <td><span class="selo selo--${TIPO[m.tipo].cor}">${TIPO[m.tipo].rotulo}</span></td>
                <td class="num ${m.quantidade > 0 ? 'positivo' : 'negativo'}">${m.quantidade > 0 ? '+' : ''}${m.quantidade}</td>
                <td class="num"><strong>${m.saldo}</strong></td>
                <td>${m.pedido_id ? `Pedido #${m.pedido_id}` : ''}${m.motivo && !m.pedido_id ? esc(m.motivo) : ''}${m.usuario_nome ? ` <span class="mudo">· ${esc(m.usuario_nome)}</span>` : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="mudo">Últimas ${movs.length} movimentações.</p>`
      : '<p class="vazio">Nenhuma movimentação ainda.</p>',
  });
}
