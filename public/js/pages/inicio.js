import { $, $$, esc, dinheiro, fotoProduto } from '../utils.js';

// Com JS ativo, as seções podem começar escondidas para "aparecer" ao rolar
document.documentElement.classList.add('js');
$('#ano').textContent = new Date().getFullYear();

// Cabeçalho fica sólido ao rolar
const cab = $('#cab');
const marcarRolagem = () => cab.classList.toggle('cab--solido', window.scrollY > 40);
window.addEventListener('scroll', marcarRolagem, { passive: true });
marcarRolagem();

/* ---------------- Aberto agora? (a partir da tabela de horários) ---------------- */
const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const linhaDoDia = d => $$('#horarios [data-dias]').find(l => l.dataset.dias.split(',').includes(String(d)));

// "18h – 0h30" -> { ini: 1080, fim: 1470 } em minutos (fim passa de 1440 quando vira a madrugada)
function intervalo(dia) {
  const m = linhaDoDia(dia)?.querySelector('dd').textContent.match(/(\d+)h(\d*)\s*–\s*(\d+)h(\d*)/);
  if (!m) return null;
  const ini = +m[1] * 60 + (+m[2] || 0);
  let fim = +m[3] * 60 + (+m[4] || 0);
  if (fim <= ini) fim += 1440;
  return { ini, fim };
}
const fmtHora = min => { min %= 1440; const h = Math.floor(min / 60), m = min % 60; return `${h}h${m ? String(m).padStart(2, '0') : ''}`; };

function situacaoAgora(agora = new Date()) {
  const min = agora.getHours() * 60 + agora.getMinutes();
  const dia = agora.getDay();
  const ontem = intervalo((dia + 6) % 7);
  if (ontem && min + 1440 < ontem.fim) return { aberto: true, texto: `Fecha às ${fmtHora(ontem.fim)}` };
  const hoje = intervalo(dia);
  if (hoje && min >= hoje.ini && min < hoje.fim) return { aberto: true, texto: `Fecha às ${fmtHora(hoje.fim)}` };
  if (hoje && min < hoje.ini) return { aberto: false, texto: `Abre hoje às ${fmtHora(hoje.ini)}` };
  for (let k = 1; k <= 7; k++) {
    const iv = intervalo((dia + k) % 7);
    if (iv) return { aberto: false, texto: `Abre ${k === 1 ? 'amanhã' : NOMES_DIA[(dia + k) % 7]} às ${fmtHora(iv.ini)}` };
  }
  return { aberto: false, texto: '' };
}

function atualizarHorario() {
  const s = situacaoAgora();
  $('#status-casa').classList.toggle('status-casa--fechado', !s.aberto);
  $('#status-texto').textContent = s.aberto ? 'Aberto agora' : 'Fechado agora';
  $('#horario-hoje').textContent = s.texto;
  const hoje = linhaDoDia(new Date().getDay());
  $$('#horarios .hoje').forEach(l => l.classList.remove('hoje'));
  hoje?.classList.add('hoje');
}
atualizarHorario();
setInterval(atualizarHorario, 60_000);

/* ---------------- Seções aparecem ao rolar ---------------- */
const revelar = new IntersectionObserver(entradas => {
  entradas.forEach(en => {
    if (!en.isIntersecting) return;
    en.target.classList.add('visivel');
    revelar.unobserve(en.target);
  });
}, { rootMargin: '0px 0px -10% 0px', threshold: .12 });

function observarRevelar() {
  $$('.secao__cab, .menu, .passos li, .demo, .visite__grade > *').forEach((el, i, todos) => {
    if (el.classList.contains('revelar')) return;
    el.classList.add('revelar');
    // Itens irmãos (passos, colunas) entram um depois do outro
    const irmaos = todos.filter(o => o.parentElement === el.parentElement);
    el.style.setProperty('--atraso', `${irmaos.indexOf(el) * 110}ms`);
    revelar.observe(el);
  });
}
observarRevelar();

/* ---------------- Atalho de demonstração ---------------- */
fetch('/api/demo/mesa').then(r => (r.ok ? r.json() : null)).then(d => {
  if (!d) return;
  $('#link-mesa').href = d.url;
  $('#demo').hidden = false;
  $$('[data-pedir]').forEach(a => { a.href = d.url; });
}).catch(() => {});

/* ---------------- Cardápio vindo do banco ---------------- */
const produtosPorId = new Map();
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
  categorias.forEach(c => c.produtos.forEach(p => produtosPorId.set(p.id, p)));

  mostrarDestaque(categorias);

  const abas = $('#abas');
  abas.innerHTML = categorias.map((c, i) => `
    <button type="button" role="tab" class="aba" id="aba-${c.id}" aria-controls="menu"
      aria-selected="${i === 0}" data-cat="${c.id}">
      <span aria-hidden="true">${esc(c.icone)}</span> ${esc(c.nome)}
    </button>`).join('') + '<span class="abas__indicador" aria-hidden="true"></span>';

  // Indicador desliza até a aba escolhida
  const moverIndicador = () => {
    const sel = $('.aba[aria-selected="true"]', abas);
    if (!sel) return;
    const ind = $('.abas__indicador', abas);
    ind.style.width = `${sel.offsetWidth}px`;
    ind.style.transform = `translateX(${sel.offsetLeft}px)`;
  };

  const selecionar = id => {
    $$('.aba', abas).forEach(b => b.setAttribute('aria-selected', String(b.dataset.cat === String(id))));
    const cat = categorias.find(c => String(c.id) === String(id));
    menu.setAttribute('aria-labelledby', `aba-${cat.id}`);
    menu.innerHTML = `<ul class="menu__lista">${cat.produtos.map((p, i) => itemHTML(p, cat.icone, i)).join('')}</ul>`;
    moverIndicador();
  };

  abas.addEventListener('click', e => {
    const b = e.target.closest('.aba');
    if (b) selecionar(b.dataset.cat);
  });
  window.addEventListener('resize', moverIndicador);
  document.fonts?.ready.then(moverIndicador); // a largura das abas muda quando a fonte carrega
  selecionar(categorias[0].id);
  requestAnimationFrame(() => abas.classList.add('abas--pronto')); // liga a transição só depois da 1ª posição
}

function itemHTML(p, icone, i) {
  const foto = fotoProduto(p.imagem_url, icone, 'foto-prod--g');
  return `
    <li class="item${p.esgotado ? ' item--esgotado' : ''}" style="--i:${i}">
      ${p.imagem_url
        ? `<button type="button" class="item__foto" data-foto="${p.id}" aria-label="Ver foto de ${esc(p.nome)}">${foto}</button>`
        : foto}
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

/* ---------------- Foto ampliada ---------------- */
const lightbox = $('#lightbox');
$('#menu').addEventListener('click', e => {
  const b = e.target.closest('[data-foto]');
  const p = b && produtosPorId.get(Number(b.dataset.foto));
  if (!p) return;
  $('#lightbox-img').src = p.imagem_url;
  $('#lightbox-img').alt = p.nome;
  $('#lightbox-nome').textContent = p.nome;
  $('#lightbox-desc').textContent = p.descricao || '';
  $('#lightbox-preco').textContent = dinheiro(p.preco_centavos);
  lightbox.showModal();
});
lightbox.addEventListener('click', e => {
  if (e.target === lightbox || e.target.closest('#lightbox-fechar')) lightbox.close();
});
