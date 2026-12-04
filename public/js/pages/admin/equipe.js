import { api } from '../../api.js';
import { $, esc, toast } from '../../utils.js';
import { abrirModal } from './modal.js';

let alvoAtual;

export async function render(alvo) {
  alvoAtual = alvo;
  const [usuarios, eu] = await Promise.all([api('/api/admin/usuarios'), api('/api/auth/me')]);

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Equipe</h1>
        <p>Usuários com acesso à cozinha e ao painel</p>
      </div>
      <div class="cab-pagina__acoes"><button class="btn btn--primario" id="btn-novo">+ Novo usuário</button></div>
    </header>
    <section class="cartao">
      <div class="tabela-wrap">
        <table class="tabela">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th></th></tr></thead>
          <tbody>
            ${usuarios.map(u => `
              <tr>
                <td>${esc(u.nome)}${u.id === eu.id ? ' <small style="color:var(--muted)">(você)</small>' : ''}</td>
                <td>${esc(u.email)}</td>
                <td><span class="selo ${u.papel === 'admin' ? 'selo--laranja' : 'selo--azul'}">${u.papel === 'admin' ? 'Administrador' : 'Cozinha'}</span></td>
                <td class="acoes">${u.id === eu.id ? '' : `<button class="btn btn--pequeno btn--perigo" data-excluir="${u.id}" data-nome="${esc(u.nome)}">Remover</button>`}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>`;

  $('#btn-novo').addEventListener('click', novoUsuario);
  alvo.querySelector('tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-excluir]');
    if (!b) return;
    abrirModal({
      titulo: 'Remover usuário',
      html: `<p>Remover o acesso de <strong>${esc(b.dataset.nome)}</strong>?</p>`,
      rotuloSalvar: 'Remover',
      aoSalvar: async () => {
        await api(`/api/admin/usuarios/${b.dataset.excluir}`, { method: 'DELETE' });
        toast('Usuário removido');
        render(alvoAtual);
      },
    });
  });
}

function novoUsuario() {
  abrirModal({
    titulo: 'Novo usuário',
    html: `
      <div class="form-grade">
        <label class="campo inteira"><span>Nome</span><input class="input" name="nome" maxlength="60" required></label>
        <label class="campo inteira"><span>E-mail</span><input class="input" name="email" type="email" required></label>
        <label class="campo"><span>Senha</span><input class="input" name="senha" type="password" minlength="6" required autocomplete="new-password"></label>
        <label class="campo"><span>Perfil</span>
          <select class="select" name="papel">
            <option value="cozinha">Cozinha</option>
            <option value="admin">Administrador</option>
          </select></label>
      </div>`,
    aoSalvar: async form => {
      const f = form.elements;
      await api('/api/admin/usuarios', {
        method: 'POST',
        body: { nome: f.nome.value, email: f.email.value, senha: f.senha.value, papel: f.papel.value },
      });
      toast('Usuário criado');
      render(alvoAtual);
    },
  });
}
