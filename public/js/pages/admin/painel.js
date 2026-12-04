import { api } from '../../api.js';
import { $, esc, dinheiro, hora, STATUS } from '../../utils.js';

export async function render(alvo, data) {
  const qs = data ? `?data=${data}` : '';
  const r = await api(`/api/admin/relatorio${qs}`);
  const maxVend = Math.max(1, ...r.mais_vendidos.map(p => p.quantidade));

  // Garante as horas de 11h a 23h mesmo sem pedidos, para o gráfico não "pular"
  const porHora = new Map(r.por_hora.map(h => [h.hora, h.pedidos]));
  const horas = [];
  const ini = Math.min(11, ...r.por_hora.map(h => h.hora));
  const fim = Math.max(23, ...r.por_hora.map(h => h.hora));
  for (let h = ini; h <= fim; h++) horas.push({ hora: h, pedidos: porHora.get(h) || 0 });
  const maxHora = Math.max(1, ...horas.map(h => h.pedidos));

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Visão geral</h1>
        <p>Resumo do movimento do dia</p>
      </div>
      <div class="cab-pagina__acoes">
        <label class="sr-only" for="data-relatorio">Data</label>
        <input class="input" type="date" id="data-relatorio" value="${r.data}">
      </div>
    </header>

    <section class="indicadores">
      <div class="cartao indicador"><div class="indicador__rotulo">Faturamento</div><div class="indicador__valor">${dinheiro(r.faturamento_centavos)}</div></div>
      <div class="cartao indicador"><div class="indicador__rotulo">Pedidos</div><div class="indicador__valor">${r.pedidos}</div></div>
      <div class="cartao indicador"><div class="indicador__rotulo">Ticket médio</div><div class="indicador__valor">${dinheiro(r.ticket_medio_centavos)}</div></div>
      <div class="cartao indicador"><div class="indicador__rotulo">Cancelados</div><div class="indicador__valor">${r.cancelados}</div></div>
    </section>

    ${r.estoque.esgotados + r.estoque.baixos ? `
      <a class="aviso-estoque" href="#estoque">
        <span aria-hidden="true">📦</span>
        <span><strong>Atenção ao estoque:</strong>
          ${[r.estoque.esgotados && `${r.estoque.esgotados} item(ns) esgotado(s)`, r.estoque.baixos && `${r.estoque.baixos} com estoque baixo`].filter(Boolean).join(' e ')}</span>
        <span class="aviso-estoque__ir">Ver estoque →</span>
      </a>` : ''}

    <div class="grade-2">
      <section class="cartao">
        <div class="cartao__cab"><h2>Mais vendidos</h2></div>
        <div class="cartao__corpo">
          ${r.mais_vendidos.length ? `
            <ol class="ranking">
              ${r.mais_vendidos.map((p, i) => `
                <li style="--i:${i}">
                  <span>${esc(p.nome)}</span>
                  <span><strong>${p.quantidade}</strong> <small>· ${dinheiro(p.total_centavos)}</small></span>
                  <span class="ranking__barra"><i style="width:${(p.quantidade / maxVend) * 100}%"></i></span>
                </li>`).join('')}
            </ol>` : '<p class="vazio">Sem vendas nesse dia.</p>'}
        </div>
      </section>

      <section class="cartao">
        <div class="cartao__cab"><h2>Pedidos por hora</h2></div>
        <div class="cartao__corpo">
          <div class="grafico-horas" role="img" aria-label="Gráfico de pedidos por hora">
            ${horas.map(h => `
              <div class="grafico-horas__col" data-dica="${h.hora}h–${(h.hora + 1) % 24}h · ${h.pedidos} pedido${h.pedidos === 1 ? '' : 's'}" style="--i:${h.hora - ini}">
                <div class="grafico-horas__barra" style="height:${(h.pedidos / maxHora) * 85}%">${h.pedidos ? `<span>${h.pedidos}</span>` : ''}</div>
                <small>${h.hora}h</small>
              </div>`).join('')}
          </div>
        </div>
      </section>
    </div>

    <section class="cartao">
      <div class="cartao__cab"><h2>Últimos pedidos</h2><a class="link" href="#pedidos">Ver todos →</a></div>
      ${r.ultimos.length ? `
        <div class="tabela-wrap">
          <table class="tabela">
            <thead><tr><th>#</th><th>Hora</th><th>Mesa</th><th>Cliente</th><th>Status</th><th class="num">Total</th></tr></thead>
            <tbody>
              ${r.ultimos.map(p => `
                <tr>
                  <td>${p.id}</td>
                  <td>${hora(p.criado_em)}</td>
                  <td>Mesa ${p.mesa_numero}</td>
                  <td>${esc(p.cliente_nome) || '<span style="color:var(--muted)">—</span>'}</td>
                  <td><span class="selo selo--${STATUS[p.status].cor}">${STATUS[p.status].rotulo}</span></td>
                  <td class="num">${dinheiro(p.total_centavos)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : '<p class="vazio">Nenhum pedido nesse dia.</p>'}
    </section>`;

  $('#data-relatorio').addEventListener('change', e => render(alvo, e.target.value));
}
