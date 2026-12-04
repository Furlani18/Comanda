import { api } from '../../api.js';
import { $, esc, toast } from '../../utils.js';
import { abrirModal } from './modal.js';

let categorias = [];
let alvoAtual;

export async function render(alvo) {
  alvoAtual = alvo;
  categorias = await api('/api/admin/categorias');

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Categorias</h1>
        <p>A ordem define a sequência das seções no cardápio</p>
      </div>
      <div class="cab-pagina__acoes"><button class="btn btn--primario" id="btn-nova">+ Nova categoria</button></div>
    </header>
    <section class="cartao">
      <div class="tabela-wrap">
        <table class="tabela">
          <thead><tr><th>Ordem</th><th>Categoria</th><th class="num">Produtos</th><th></th></tr></thead>
          <tbody>
            ${categorias.length ? categorias.map(c => `
              <tr>
                <td>${c.ordem}</td>
                <td><span aria-hidden="true">${esc(c.icone)}</span> ${esc(c.nome)}</td>
                <td class="num">${c.qtd_produtos}</td>
                <td class="acoes">
                  <button class="btn btn--pequeno" data-editar="${c.id}">Editar</button>
                  <button class="btn btn--pequeno btn--perigo" data-excluir="${c.id}">Excluir</button>
                </td>
              </tr>`).join('') : '<tr><td colspan="4" class="vazio">Nenhuma categoria ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>`;

  $('#btn-nova').addEventListener('click', () => formCategoria());
  alvo.querySelector('tbody').addEventListener('click', async e => {
    const ed = e.target.closest('[data-editar]');
    const ex = e.target.closest('[data-excluir]');
    if (ed) formCategoria(categorias.find(c => c.id === Number(ed.dataset.editar)));
    if (ex) {
      const c = categorias.find(x => x.id === Number(ex.dataset.excluir));
      abrirModal({
        titulo: 'Excluir categoria',
        html: `<p>Excluir a categoria <strong>${esc(c.nome)}</strong>?</p>`,
        rotuloSalvar: 'Excluir',
        aoSalvar: async () => {
          await api(`/api/admin/categorias/${c.id}`, { method: 'DELETE' });
          toast('Categoria excluída');
          render(alvoAtual);
        },
      });
    }
  });
}

function formCategoria(c) {
  const proximaOrdem = Math.max(0, ...categorias.map(x => x.ordem)) + 1;
  abrirModal({
    titulo: c ? 'Editar categoria' : 'Nova categoria',
    html: `
      <div class="form-grade">
        <label class="campo inteira"><span>Nome</span>
          <input class="input" name="nome" maxlength="40" required value="${esc(c?.nome)}"></label>
        <label class="campo"><span>Ícone (emoji)</span>
          <input class="input" name="icone" maxlength="8" value="${esc(c?.icone || '🍽️')}"></label>
        <label class="campo"><span>Ordem</span>
          <input class="input" name="ordem" type="number" min="0" value="${c?.ordem ?? proximaOrdem}"></label>
      </div>`,
    aoSalvar: async form => {
      const f = form.elements;
      const body = { nome: f.nome.value, icone: f.icone.value, ordem: f.ordem.value };
      await api(c ? `/api/admin/categorias/${c.id}` : '/api/admin/categorias', { method: c ? 'PUT' : 'POST', body });
      toast(c ? 'Categoria atualizada' : 'Categoria criada');
      render(alvoAtual);
    },
  });
}
