import { exigirLogin, sair } from '../../api.js';
import { $, $$, toast } from '../../utils.js';
import * as painel from './painel.js';
import * as produtos from './produtos.js';
import * as categorias from './categorias.js';
import * as mesas from './mesas.js';
import * as equipe from './equipe.js';
import * as pedidos from './pedidos.js';
import * as estoque from './estoque.js';
import { ligarEfeitos } from './efeitos.js';

const SECOES = { painel, pedidos, produtos, estoque, categorias, mesas, equipe };

iniciar();

async function iniciar() {
  const user = await exigirLogin('admin');
  if (!user) return;
  $('#usuario-nome').textContent = user.nome;
  $('#btn-sair').addEventListener('click', sair);
  ligarEfeitos($('#conteudo'));
  window.addEventListener('hashchange', navegar);
  navegar();
  estoque.atualizarAlerta();
}

async function navegar() {
  const nome = location.hash.slice(1);
  const secao = SECOES[nome] ? nome : 'painel';
  $$('[data-secao]').forEach(a => a.classList.toggle('ativo', a.dataset.secao === secao));

  const alvo = $('#conteudo');
  alvo.innerHTML = '<div class="carregando"></div>';
  try {
    await SECOES[secao].render(alvo);
  } catch (e) {
    if (e.status === 401) return (location.href = '/login.html?volta=/admin.html');
    alvo.innerHTML = '<div class="vazio"><strong>Não foi possível carregar</strong>Tente novamente em instantes.</div>';
    toast(e.message, 'erro');
  }
}
