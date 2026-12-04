import { api } from '../../api.js';
import { $, esc, toast } from '../../utils.js';
import { abrirModal } from './modal.js';

let mesas = [];
let alvoAtual;

export async function render(alvo) {
  alvoAtual = alvo;
  mesas = await api('/api/admin/mesas');

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Mesas e QR Codes</h1>
        <p>Cada mesa tem um QR único. Imprima e cole na mesa.</p>
      </div>
      <div class="cab-pagina__acoes">
        <button class="btn" id="btn-imprimir">🖨️ Imprimir QR Codes</button>
        <button class="btn btn--primario" id="btn-nova">+ Nova mesa</button>
      </div>
    </header>

    <div class="mesas">
      ${mesas.map(m => `
        <article class="cartao mesa-card ${m.ativa ? '' : 'mesa-card--inativa'}">
          <h3>Mesa ${m.numero}</h3>
          <img src="${m.qrcode}" alt="QR Code da mesa ${m.numero}">
          ${m.ativa ? '<span class="selo selo--verde">Ativa</span>' : '<span class="selo selo--cinza">Desativada</span>'}
          <div class="mesa-card__acoes">
            <a class="btn btn--pequeno" href="${esc(m.url)}" target="_blank" rel="noopener">Abrir ↗</a>
            <button class="btn btn--pequeno" data-ativa="${m.id}" data-valor="${m.ativa ? 0 : 1}">${m.ativa ? 'Desativar' : 'Ativar'}</button>
            <button class="btn btn--pequeno" data-token="${m.id}" title="Gera um QR novo e invalida o antigo">Novo QR</button>
          </div>
        </article>`).join('')}
    </div>`;

  montarImpressao();

  $('#btn-imprimir').addEventListener('click', () => window.print());
  $('#btn-nova').addEventListener('click', novaMesa);
  alvo.querySelector('.mesas').addEventListener('click', async e => {
    const ativa = e.target.closest('[data-ativa]');
    const tok = e.target.closest('[data-token]');
    try {
      if (ativa) {
        await api(`/api/admin/mesas/${ativa.dataset.ativa}/ativa`, { method: 'PATCH', body: { ativa: ativa.dataset.valor === '1' } });
        render(alvoAtual);
      }
      if (tok) {
        const m = mesas.find(x => x.id === Number(tok.dataset.token));
        abrirModal({
          titulo: `Gerar novo QR — Mesa ${m.numero}`,
          html: '<p>O QR Code atual vai <strong>parar de funcionar</strong>. Use isso se alguém fotografou o código e está fazendo pedidos de fora. Depois, imprima o novo.</p>',
          rotuloSalvar: 'Gerar novo QR',
          aoSalvar: async () => {
            await api(`/api/admin/mesas/${m.id}/novo-token`, { method: 'POST' });
            toast(`Novo QR gerado para a mesa ${m.numero}`);
            render(alvoAtual);
          },
        });
      }
    } catch (err) { toast(err.message, 'erro'); }
  });
}

// Bloco escondido que só aparece na impressão (ver @media print no admin.css)
function montarImpressao() {
  document.querySelector('.impressao')?.remove();
  const div = document.createElement('div');
  div.className = 'impressao';
  div.innerHTML = mesas.filter(m => m.ativa).map(m => `
    <div class="impressao__card">
      <h2>Mesa ${m.numero}</h2>
      <img src="${m.qrcode}" alt="">
      <p>Aponte a câmera do celular<br>para ver o cardápio e pedir</p>
    </div>`).join('');
  document.body.appendChild(div);
}

function novaMesa() {
  const proxima = Math.max(0, ...mesas.map(m => m.numero)) + 1;
  abrirModal({
    titulo: 'Nova mesa',
    html: `<label class="campo"><span>Número da mesa</span>
             <input class="input" name="numero" type="number" min="1" max="999" required value="${proxima}"></label>`,
    aoSalvar: async form => {
      await api('/api/admin/mesas', { method: 'POST', body: { numero: Number(form.elements.numero.value) } });
      toast('Mesa criada');
      render(alvoAtual);
    },
  });
}
