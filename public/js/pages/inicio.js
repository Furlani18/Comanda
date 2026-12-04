import { $, $$, esc, dinheiro, fotoProduto } from '../utils.js';

$('#ano').textContent = new Date().getFullYear();

// Cabeçalho fica sólido ao rolar
const cab = $('#cab');
const marcarRolagem = () => cab.classList.toggle('cab--solido', window.scrollY > 40);
window.addEventListener('scroll', marcarRolagem, { passive: true });
marcarRolagem();

// Horário de hoje (a partir da tabela de horários)
(function horarioDeHoje() {
  const dia = String(new Date().getDay());
  const linha = $$('#horarios [data-dias]').find(l => l.dataset.dias.split(',').includes(dia));
  if (!linha) return;
  linha.classList.add('hoje');
  const texto = linha.querySelector('dd').textContent;
  const fechado = texto === 'Fechado';
  $('#horario-hoje').textContent = fechado ? 'Fechado hoje, voltamos amanhã' : texto.replace(' – ', ' às ');
  if (fechado) $('#horario-hoje').previousElementSibling.textContent = 'Hoje';
})();

// Atalho de demonstração: abre a Mesa 1 sem escanear QR (o servidor decide se está ligado)
fetch('/api/demo/mesa').then(r => (r.ok ? r.json() : null)).then(d => {
  if (!d) return;
  $('#link-mesa').href = d.url;
  $('#demo').hidden = false;
  $$('[data-pedir]').forEach(a => { a.href = d.url; });
}).catch(() => {});

// Cardápio vindo do banco (o que o admin edita aparece aqui)
carregarCardapio();

async function carregarCardapio() {
  const menu = $('#menu');
  let categorias;
  try {
    const r = await fetch('/api/cardapio');
    if (!r.ok) throw new Error();
    categorias = await r.json();
  } catch {
    menu.innerHTML = '<div class="vazio"><strong>Não foi possível carregar o cardápio</strong>Tente novamente em instantes.</div>';
    return;
  }
  if (!categorias.length) {
    menu.innerHTML = '<div class="vazio"><strong>Cardápio em atualização</strong>Volte daqui a pouco.</div>';
    return;
  }

  mostrarDestaque(categorias);

  const abas = $('#abas');
  abas.innerHTML = categorias.map((c, i) => `
    <button type="button" role="tab" class="aba" id="aba-${c.id}" aria-controls="menu"
      aria-selected="${i === 0}" data-cat="${c.id}">
      <span aria-hidden="true">${esc(c.icone)}</span> ${esc(c.nome)}
    </button>`).join('');

  const selecionar = id => {
    $$('.aba', abas).forEach(b => b.setAttribute('aria-selected', String(b.dataset.cat === String(id))));
    const cat = categorias.find(c => String(c.id) === String(id));
    menu.setAttribute('aria-labelledby', `aba-${cat.id}`);
    menu.innerHTML = `<ul class="menu__lista">${cat.produtos.map(p => itemHTML(p, cat.icone)).join('')}</ul>`;
  };

  abas.addEventListener('click', e => {
    const b = e.target.closest('.aba');
    if (b) selecionar(b.dataset.cat);
  });
  selecionar(categorias[0].id);
}

function itemHTML(p, icone) {
  return `
    <li class="item${p.esgotado ? ' item--esgotado' : ''}">
      ${fotoProduto(p.imagem_url, icone, 'foto-prod--g')}
      <div class="item__texto">
      <div class="item__linha">
        <h3>${esc(p.nome)}${p.esgotado ? ' <span class="selo-casa selo-casa--esgotado">esgotado</span>' : p.destaque ? ' <span class="selo-casa">da casa</span>' : ''}</h3>
        <span class="item__pontos" aria-hidden="true"></span>
        <strong>${dinheiro(p.preco_centavos)}</strong>
      </div>
      ${p.descricao ? `<p>${esc(p.descricao)}</p>` : ''}
      </div>
    </li>`;
}

function mostrarDestaque(categorias) {
  const todos = categorias.flatMap(c => c.produtos.map(p => ({ ...p, icone: c.icone })));
  const p = todos.find(x => x.destaque && !x.esgotado) || todos.find(x => !x.esgotado);
  if (!p) return;
  $('#destaque-nome').textContent = p.nome;
  $('#destaque-desc').textContent = p.descricao || '';
  $('#destaque-preco').textContent = dinheiro(p.preco_centavos);
  const arte = $('.destaque__arte');
  arte.textContent = p.icone || '🍔';
  if (p.imagem_url) {
    const img = new Image();
    img.alt = '';
    img.onload = () => { arte.textContent = ''; arte.appendChild(img); arte.classList.add('destaque__arte--foto'); };
    img.src = p.imagem_url; // se a foto falhar, fica o emoji
  }
  $('#destaque').hidden = false;
}
