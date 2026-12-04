import { api } from '../api.js';
import { $, $$, esc, dinheiro, hora, toast, armazenamento, STATUS, fotoProduto } from '../utils.js';

const token = new URLSearchParams(location.search).get('t');
const CHAVE_CARRINHO = `comanda:carrinho:${token}`;

const estado = {
  mesa: null,
  categorias: [],
  produtos: new Map(),        // id -> produto
  carrinho: armazenamento.ler(CHAVE_CARRINHO, []), // [{ produto_id, quantidade, observacao }]
  pedidos: [],
  produtoAberto: null,
  qtdAberta: 1,
};

/* =================== Inicialização =================== */
iniciar();

async function iniciar() {
  if (!token) return mostrarErroMesa();
  try {
    const [mesa, categorias] = await Promise.all([
      api(`/api/mesa/${encodeURIComponent(token)}`),
      api('/api/cardapio'),
    ]);
    estado.mesa = mesa;
    estado.categorias = categorias;
    categorias.forEach(c => c.produtos.forEach(p => estado.produtos.set(p.id, { ...p, icone: c.icone })));
  } catch (e) {
    return mostrarErroMesa(e.status === 404 ? e.message : 'Não foi possível carregar o cardápio. Verifique sua conexão.');
  }

  $('#mesa-rotulo').textContent = `Mesa ${estado.mesa.numero}`;
  document.title = `Mesa ${estado.mesa.numero} — Brasa Burger`;

  // Remove do carrinho produtos que saíram do cardápio (ou esgotaram) desde a última visita
  estado.carrinho = estado.carrinho.filter(disponivel);

  renderCardapio();
  renderCarrinho();
  ligarEventos();
  conectarTempoReal();
  carregarMeusPedidos();
}

function mostrarErroMesa(msg) {
  $('#cardapio').hidden = true;
  $('#nav-categorias').hidden = true;
  $('#mesa-rotulo').textContent = '';
  if (msg) $('#erro-mesa-msg').textContent = msg;
  $('#erro-mesa').hidden = false;
}

/* =================== Cardápio =================== */
const disponivel = item => estado.produtos.has(item.produto_id) && !estado.produtos.get(item.produto_id).esgotado;

function imagemProduto(p) {
  return `${esc(p.icone)}${p.imagem_url ? `<img src="${esc(p.imagem_url)}" alt="" loading="lazy">` : ''}`;
}

function renderCardapio() {
  $('#nav-categorias').innerHTML = estado.categorias
    .map((c, i) => `<a href="#cat-${c.id}" class="${i === 0 ? 'ativa' : ''}">${esc(c.icone)} ${esc(c.nome)}</a>`)
    .join('');

  $('#cardapio').innerHTML = estado.categorias.map(c => `
    <section class="secao" id="cat-${c.id}">
      <h2><span aria-hidden="true">${esc(c.icone)}</span> ${esc(c.nome)}</h2>
      <div class="produtos">
        ${c.produtos.map(p => `
          <button class="produto ${p.esgotado ? 'produto--esgotado' : ''}" data-produto="${p.id}" ${p.esgotado ? 'disabled aria-disabled="true"' : ''}>
            <div class="produto__info">
              ${p.esgotado ? '<span class="produto__selo produto__selo--esgotado">Esgotado</span>'
                : p.destaque ? '<span class="produto__selo">★ Mais pedido</span>' : ''}
              <span class="produto__nome">${esc(p.nome)}</span>
              <span class="produto__desc">${esc(p.descricao)}</span>
              <span class="produto__preco">${dinheiro(p.preco_centavos)}</span>
            </div>
            <div class="produto__img">
              ${imagemProduto(estado.produtos.get(p.id))}
              <span class="produto__no-carrinho" data-badge="${p.id}" hidden></span>
              <span class="produto__mais" aria-hidden="true">+</span>
            </div>
          </button>`).join('')}
      </div>
    </section>`).join('');

  // Imagem quebrada: some e fica o emoji da categoria
  $$('#cardapio img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
  observarCategorias();
}

function observarCategorias() {
  const links = $$('#nav-categorias a');
  const obs = new IntersectionObserver(entradas => {
    entradas.forEach(en => {
      if (!en.isIntersecting) return;
      links.forEach(a => {
        const ativa = a.getAttribute('href') === `#${en.target.id}`;
        a.classList.toggle('ativa', ativa);
        if (ativa) a.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('.secao').forEach(s => obs.observe(s));
}

/* =================== Detalhe do produto =================== */
function abrirProduto(id) {
  const p = estado.produtos.get(id);
  if (!p || p.esgotado) return;
  estado.produtoAberto = p;
  estado.qtdAberta = 1;
  $('#prod-img').innerHTML = imagemProduto(p);
  $('#prod-img img')?.addEventListener('error', e => e.target.remove(), { once: true });
  $('#prod-nome').textContent = p.nome;
  $('#prod-desc').textContent = p.descricao;
  $('#prod-obs').value = '';
  atualizarQtdProduto();
  $('#dlg-produto').showModal();
}

function atualizarQtdProduto() {
  $('#prod-qtd').textContent = estado.qtdAberta;
  $('#prod-subtotal').textContent = '· ' + dinheiro(estado.produtoAberto.preco_centavos * estado.qtdAberta);
}

/* =================== Carrinho =================== */
function adicionarAoCarrinho(produtoId, quantidade, observacao) {
  observacao = observacao.trim();
  const existente = estado.carrinho.find(i => i.produto_id === produtoId && i.observacao === observacao);
  if (existente) existente.quantidade = Math.min(99, existente.quantidade + quantidade);
  else estado.carrinho.push({ produto_id: produtoId, quantidade, observacao });
  salvarCarrinho();
}

function salvarCarrinho() {
  armazenamento.salvar(CHAVE_CARRINHO, estado.carrinho);
  renderCarrinho();
}

const totalCarrinho = () =>
  estado.carrinho.reduce((s, i) => s + estado.produtos.get(i.produto_id).preco_centavos * i.quantidade, 0);

function renderCarrinho() {
  const qtd = estado.carrinho.reduce((s, i) => s + i.quantidade, 0);
  const total = dinheiro(totalCarrinho());

  $('#barra-carrinho').hidden = qtd === 0;
  $('#barra-qtd').textContent = qtd;
  $('#barra-total').textContent = total;
  $('#carrinho-total').textContent = total;

  // Badge de quantidade em cada produto do cardápio
  const porProduto = {};
  estado.carrinho.forEach(i => { porProduto[i.produto_id] = (porProduto[i.produto_id] || 0) + i.quantidade; });
  $$('[data-badge]').forEach(b => {
    const n = porProduto[b.dataset.badge];
    b.hidden = !n;
    b.textContent = n || '';
  });

  $('#carrinho-lista').innerHTML = estado.carrinho.length
    ? estado.carrinho.map((i, idx) => {
        const p = estado.produtos.get(i.produto_id);
        return `
          <li class="carrinho-item">
            ${fotoProduto(p.imagem_url, p.icone)}
            <span class="carrinho-item__nome">${esc(p.nome)}</span>
            <span class="carrinho-item__preco">${dinheiro(p.preco_centavos * i.quantidade)}</span>
            ${i.observacao ? `<span class="carrinho-item__obs">“${esc(i.observacao)}”</span>` : ''}
            <div class="carrinho-item__acoes">
              <div class="qtd qtd--pequena">
                <button type="button" class="qtd__btn" data-item="${idx}" data-delta="-1" aria-label="Diminuir">−</button>
                <output>${i.quantidade}</output>
                <button type="button" class="qtd__btn" data-item="${idx}" data-delta="1" aria-label="Aumentar">+</button>
              </div>
              <button type="button" class="btn btn--fantasma btn--pequeno btn--perigo" data-remover="${idx}">Remover</button>
            </div>
          </li>`;
      }).join('')
    : '<li class="vazio"><strong>Seu pedido está vazio</strong>Escolha algo gostoso no cardápio.</li>';

  $('#btn-enviar').disabled = estado.carrinho.length === 0;
}

async function enviarPedido() {
  const btn = $('#btn-enviar');
  btn.disabled = true;
  btn.textContent = 'Enviando…';
  try {
    const pedido = await api('/api/pedidos', {
      method: 'POST',
      body: {
        token,
        cliente_nome: $('#cliente-nome').value,
        observacao: $('#pedido-obs').value,
        itens: estado.carrinho,
      },
    });
    armazenamento.salvar('comanda:nome', $('#cliente-nome').value.trim());
    estado.carrinho = [];
    $('#pedido-obs').value = '';
    salvarCarrinho();
    estado.pedidos.unshift(pedido);
    renderMeusPedidos(pedido.id);
    $('#dlg-carrinho').close();
    $('#dlg-pedidos').showModal();
  } catch (e) {
    toast(e.message, 'erro');
    // Produto pode ter sido desativado ou esgotado enquanto o cliente montava o pedido
    if (e.status === 400 || e.status === 409) recarregarCardapio();
  } finally {
    btn.textContent = 'Enviar pedido para a cozinha';
    btn.disabled = estado.carrinho.length === 0;
  }
}

async function recarregarCardapio() {
  try {
    estado.categorias = await api('/api/cardapio');
    estado.produtos.clear();
    estado.categorias.forEach(c => c.produtos.forEach(p => estado.produtos.set(p.id, { ...p, icone: c.icone })));
    const antes = estado.carrinho.length;
    estado.carrinho = estado.carrinho.filter(disponivel);
    if (estado.carrinho.length < antes) toast('Um item esgotou e saiu do seu pedido.', 'erro');
    renderCardapio();
    salvarCarrinho();
  } catch { /* mantém o que já tem */ }
}

/* =================== Acompanhamento =================== */
async function carregarMeusPedidos() {
  try {
    estado.pedidos = await api(`/api/mesa/${encodeURIComponent(token)}/pedidos`);
    renderMeusPedidos();
  } catch { /* não é crítico */ }
}

const PASSOS = ['recebido', 'preparando', 'pronto', 'entregue'];

function renderMeusPedidos(destacarId) {
  const ativos = estado.pedidos.filter(p => !['entregue', 'cancelado'].includes(p.status)).length;
  $('#btn-meus-pedidos').hidden = estado.pedidos.length === 0;
  $('#contador-pedidos').textContent = ativos;
  $('#contador-pedidos').hidden = ativos === 0;

  const cabecalho = destacarId ? `
    <div class="pedido-enviado">
      <div class="pedido-enviado__icone" aria-hidden="true">✅</div>
      <h3>Pedido enviado!</h3>
      <p>A cozinha já recebeu. Acompanhe o preparo por aqui.</p>
    </div>` : '';

  $('#lista-meus-pedidos').innerHTML = cabecalho + (estado.pedidos.length
    ? estado.pedidos.map(p => {
        const idxAtual = PASSOS.indexOf(p.status);
        const st = STATUS[p.status];
        return `
          <article class="meu-pedido ${p.status === 'cancelado' ? 'meu-pedido--cancelado' : ''}">
            <div class="meu-pedido__cab">
              <strong>Pedido #${p.id} <small>· ${hora(p.criado_em)}</small></strong>
              <span class="selo selo--${st.cor}">${st.rotulo}</span>
            </div>
            ${p.status !== 'cancelado' ? `
              <div class="progresso">
                ${PASSOS.map((s, i) => `<span class="progresso__passo ${i < idxAtual || p.status === 'entregue' ? 'feito' : i === idxAtual ? 'atual' : ''}">${STATUS[s].rotulo}</span>`).join('')}
              </div>` : ''}
            <ul class="meu-pedido__itens">
              ${p.itens.map(i => `<li>${fotoProduto(i.imagem_url, i.icone, 'foto-prod--p')}<span>${i.quantidade}× ${esc(i.nome_produto)}${i.observacao ? ` <em>(${esc(i.observacao)})</em>` : ''}</span></li>`).join('')}
            </ul>
            <div class="meu-pedido__total"><span>Total</span><span>${dinheiro(p.total_centavos)}</span></div>
          </article>`;
      }).join('')
    : '<p class="vazio">Nenhum pedido ainda.</p>');
}

/* =================== Tempo real =================== */
function conectarTempoReal() {
  if (typeof io === 'undefined') return;
  const socket = io();
  // Reentra na sala a cada (re)conexão — cobre queda de Wi-Fi no celular
  socket.on('connect', () => socket.emit('entrar:mesa', token));
  // Algum item esgotou ou voltou: atualiza o cardápio sem o cliente precisar recarregar
  socket.on('cardapio:atualizado', recarregarCardapio);
  socket.on('pedido:atualizado', pedido => {
    const idx = estado.pedidos.findIndex(p => p.id === pedido.id);
    if (idx >= 0) estado.pedidos[idx] = pedido; else estado.pedidos.unshift(pedido);
    renderMeusPedidos();
    if (pedido.status === 'pronto') {
      toast(`🎉 Pedido #${pedido.id} está pronto!`);
      navigator.vibrate?.([200, 100, 200]);
    } else if (pedido.status === 'preparando') {
      toast(`👨‍🍳 Pedido #${pedido.id} entrou em preparo`);
    } else if (pedido.status === 'cancelado') {
      toast(`Pedido #${pedido.id} foi cancelado. Fale com o garçom.`, 'erro');
    }
  });
}

/* =================== Eventos =================== */
function ligarEventos() {
  $('#cliente-nome').value = armazenamento.ler('comanda:nome', '');

  $('#cardapio').addEventListener('click', e => {
    const card = e.target.closest('[data-produto]');
    if (card) abrirProduto(Number(card.dataset.produto));
  });

  $('#form-produto').addEventListener('click', e => {
    const b = e.target.closest('[data-qtd]');
    if (!b) return;
    estado.qtdAberta = Math.min(99, Math.max(1, estado.qtdAberta + Number(b.dataset.qtd)));
    atualizarQtdProduto();
  });

  $('#form-produto').addEventListener('submit', () => {
    adicionarAoCarrinho(estado.produtoAberto.id, estado.qtdAberta, $('#prod-obs').value);
    toast(`${estado.qtdAberta}× ${estado.produtoAberto.nome} adicionado`);
  });

  $('#carrinho-lista').addEventListener('click', e => {
    const delta = e.target.closest('[data-delta]');
    const remover = e.target.closest('[data-remover]');
    if (delta) {
      const item = estado.carrinho[delta.dataset.item];
      item.quantidade += Number(delta.dataset.delta);
      if (item.quantidade < 1) estado.carrinho.splice(delta.dataset.item, 1);
      else item.quantidade = Math.min(99, item.quantidade);
      salvarCarrinho();
    } else if (remover) {
      estado.carrinho.splice(remover.dataset.remover, 1);
      salvarCarrinho();
    }
  });

  $('#barra-carrinho').addEventListener('click', () => $('#dlg-carrinho').showModal());
  $('#btn-meus-pedidos').addEventListener('click', () => { renderMeusPedidos(); $('#dlg-pedidos').showModal(); });
  $('#btn-enviar').addEventListener('click', enviarPedido);
  $('#btn-limpar').addEventListener('click', () => {
    if (!estado.carrinho.length) return;
    estado.carrinho = [];
    salvarCarrinho();
  });

  // Fechar folhas: botão ✕ ou toque fora
  $$('dialog.folha').forEach(dlg => {
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('[data-fechar]')) dlg.close();
    });
  });
}
