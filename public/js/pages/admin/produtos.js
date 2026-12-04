import { api } from '../../api.js';
import { $, $$, esc, dinheiro, toast, fotoProduto } from '../../utils.js';
import { abrirModal } from './modal.js';
import { destacarDepois } from './efeitos.js';

let produtos = [];
let categorias = [];
let alvoAtual;

export async function render(alvo) {
  alvoAtual = alvo;
  [produtos, categorias] = await Promise.all([api('/api/admin/produtos'), api('/api/admin/categorias')]);

  alvo.innerHTML = `
    <header class="cab-pagina">
      <div>
        <h1>Produtos</h1>
        <p>${produtos.length} produtos · ${produtos.filter(p => p.ativo).length} visíveis no cardápio</p>
      </div>
      <div class="cab-pagina__acoes">
        <button class="btn btn--primario" id="btn-novo">+ Novo produto</button>
      </div>
    </header>

    <div class="filtros">
      <input class="input" type="search" id="busca" placeholder="Buscar produto…" aria-label="Buscar produto">
      <select class="select" id="filtro-cat" aria-label="Filtrar por categoria">
        <option value="">Todas as categorias</option>
        ${categorias.map(c => `<option value="${c.id}">${esc(c.icone)} ${esc(c.nome)}</option>`).join('')}
      </select>
    </div>

    <section class="cartao">
      <div class="tabela-wrap">
        <table class="tabela">
          <thead><tr><th>Produto</th><th>Categoria</th><th class="num">Preço</th><th>No cardápio</th><th></th></tr></thead>
          <tbody id="tbody-produtos"></tbody>
        </table>
      </div>
    </section>`;

  renderLinhas();
  $('#btn-novo').addEventListener('click', () => formProduto());
  $('#busca').addEventListener('input', renderLinhas);
  $('#filtro-cat').addEventListener('change', renderLinhas);
  $('#tbody-produtos').addEventListener('click', aoClicar);
  $('#tbody-produtos').addEventListener('change', aoAlternar);
}

function renderLinhas() {
  const busca = $('#busca').value.trim().toLowerCase();
  const cat = $('#filtro-cat').value;
  const lista = produtos.filter(p =>
    (!cat || String(p.categoria_id) === cat) && (!busca || p.nome.toLowerCase().includes(busca)));

  const iconeCat = id => categorias.find(c => c.id === id)?.icone || '🍽️';

  $('#tbody-produtos').innerHTML = lista.length ? lista.map(p => `
    <tr class="${p.ativo ? '' : 'inativo'}" data-linha="${p.id}">
      <td>
        <div class="produto-cel">
          ${fotoProduto(p.imagem_url, iconeCat(p.categoria_id))}
          <div>${esc(p.nome)} ${p.destaque ? '<span class="selo selo--laranja">Destaque</span>' : ''}<small>${esc(p.descricao)}</small></div>
        </div>
      </td>
      <td>${esc(p.categoria_nome)}</td>
      <td class="num">${dinheiro(p.preco_centavos)}</td>
      <td>
        <label class="switch" title="${p.ativo ? 'Visível' : 'Oculto'}">
          <input type="checkbox" data-ativo="${p.id}" ${p.ativo ? 'checked' : ''} aria-label="Mostrar ${esc(p.nome)} no cardápio">
          <span></span>
        </label>
      </td>
      <td class="acoes">
        <button class="btn btn--pequeno" data-editar="${p.id}">Editar</button>
        <button class="btn btn--pequeno btn--perigo" data-excluir="${p.id}">Excluir</button>
      </td>
    </tr>`).join('')
    : '<tr><td colspan="5" class="vazio">Nenhum produto encontrado.</td></tr>';
}

async function aoAlternar(e) {
  const chk = e.target.closest('[data-ativo]');
  if (!chk) return;
  const id = Number(chk.dataset.ativo);
  try {
    await api(`/api/admin/produtos/${id}/ativo`, { method: 'PATCH', body: { ativo: chk.checked } });
    produtos.find(p => p.id === id).ativo = chk.checked ? 1 : 0;
    chk.closest('tr').classList.toggle('inativo', !chk.checked);
    toast(chk.checked ? 'Produto voltou ao cardápio' : 'Produto ocultado do cardápio');
  } catch (err) {
    chk.checked = !chk.checked;
    toast(err.message, 'erro');
  }
}

async function aoClicar(e) {
  const editar = e.target.closest('[data-editar]');
  const excluir = e.target.closest('[data-excluir]');
  if (editar) formProduto(produtos.find(p => p.id === Number(editar.dataset.editar)));
  if (excluir) {
    const p = produtos.find(x => x.id === Number(excluir.dataset.excluir));
    abrirModal({
      titulo: 'Excluir produto',
      html: `<p>Excluir <strong>${esc(p.nome)}</strong> definitivamente? Pedidos antigos continuam no histórico.</p>
             <p style="color:var(--muted)">Dica: se for só temporário, desligue “No cardápio” em vez de excluir.</p>`,
      rotuloSalvar: 'Excluir',
      aoSalvar: async () => {
        await api(`/api/admin/produtos/${p.id}`, { method: 'DELETE' });
        toast('Produto excluído');
        render(alvoAtual);
      },
    });
  }
}

function formProduto(p) {
  if (!categorias.length) return toast('Crie uma categoria antes de cadastrar produtos.', 'erro');
  const preco = p ? (p.preco_centavos / 100).toFixed(2).replace('.', ',') : '';
  abrirModal({
    titulo: p ? 'Editar produto' : 'Novo produto',
    html: `
      <div class="form-grade">
        <label class="campo inteira"><span>Nome</span>
          <input class="input" name="nome" maxlength="60" required value="${esc(p?.nome)}"></label>
        <label class="campo inteira"><span>Descrição</span>
          <textarea class="textarea" name="descricao" maxlength="200">${esc(p?.descricao)}</textarea></label>
        <label class="campo"><span>Categoria</span>
          <select class="select" name="categoria_id">
            ${categorias.map(c => `<option value="${c.id}" ${p?.categoria_id === c.id ? 'selected' : ''}>${esc(c.icone)} ${esc(c.nome)}</option>`).join('')}
          </select></label>
        <label class="campo"><span>Preço (R$)</span>
          <input class="input" name="preco" inputmode="decimal" placeholder="0,00" required value="${preco}"></label>
        <div class="campo inteira"><span>Foto (opcional)</span>
          <div class="foto-campo">
            <div class="foto-campo__previa" id="foto-previa"></div>
            <div class="foto-campo__acoes">
              <label class="btn btn--pequeno">
                <input type="file" id="foto-arquivo" accept="image/jpeg,image/png,image/webp" hidden>
                <span id="foto-rotulo">Escolher foto</span>
              </label>
              <button type="button" class="btn btn--pequeno btn--fantasma btn--perigo" id="foto-remover">Remover</button>
              <small>JPG, PNG ou WebP. A imagem é reduzida automaticamente.</small>
            </div>
          </div>
        </div>
        <label class="checkbox"><input type="checkbox" name="ativo" ${!p || p.ativo ? 'checked' : ''}> Visível no cardápio</label>
        <label class="checkbox"><input type="checkbox" name="destaque" ${p?.destaque ? 'checked' : ''}> Marcar como destaque</label>
      </div>`,
    aoSalvar: async form => {
      const f = form.elements;
      // A foto só sobe na hora de salvar (cancelar o formulário não deixa arquivo órfão no servidor)
      let imagem_url = foto.atual;
      if (foto.nova) imagem_url = await enviarFoto(foto.nova);
      else if (foto.remover) imagem_url = '';
      const body = {
        nome: f.nome.value,
        descricao: f.descricao.value,
        categoria_id: f.categoria_id.value,
        preco: f.preco.value.replace(/\./g, '').replace(',', '.') || f.preco.value,
        imagem_url,
        ativo: f.ativo.checked,
        destaque: f.destaque.checked,
      };
      // Aceita "32,90" e "32.90"
      if (/^\d+\.\d{1,2}$/.test(f.preco.value.trim())) body.preco = f.preco.value.trim();
      const salvo = await api(p ? `/api/admin/produtos/${p.id}` : '/api/admin/produtos', { method: p ? 'PUT' : 'POST', body });
      destacarDepois(p ? p.id : salvo?.id);
      toast(p ? 'Produto atualizado' : 'Produto criado');
      render(alvoAtual);
    },
  });

  const foto = { atual: p?.imagem_url || '', nova: null, remover: false };
  const previa = () => {
    const src = foto.nova ? URL.createObjectURL(foto.nova) : foto.remover ? '' : foto.atual;
    const icone = categorias.find(c => c.id === p?.categoria_id)?.icone || '📷';
    $('#foto-previa').innerHTML = src ? `<img src="${esc(src)}" alt="Prévia da foto">` : `<span>${esc(icone)}</span>`;
    $('#foto-rotulo').textContent = src ? 'Trocar foto' : 'Escolher foto';
    $('#foto-remover').hidden = !src;
  };
  $('#foto-arquivo').addEventListener('change', async e => {
    const arquivo = e.target.files[0];
    e.target.value = '';
    if (!arquivo) return;
    try {
      foto.nova = await reduzirImagem(arquivo);
      foto.remover = false;
      previa();
    } catch (err) {
      toast(err.message, 'erro');
    }
  });
  $('#foto-remover').addEventListener('click', () => { foto.nova = null; foto.remover = true; previa(); });
  previa();
}

/* ---------------- Foto: reduz no navegador e envia ---------------- */
const LADO_MAX = 1000;

async function reduzirImagem(arquivo) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.');
  if (arquivo.size > 25 * 1024 * 1024) throw new Error('Imagem muito grande (máx. 25 MB).');
  let bmp;
  try {
    bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Não foi possível ler essa imagem.');
  }
  const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const gerar = tipo => new Promise(r => canvas.toBlob(r, tipo, 0.85));
  let blob = await gerar('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await gerar('image/jpeg'); // navegador sem WebP
  if (!blob) throw new Error('Não foi possível processar a imagem.');
  return blob;
}

async function enviarFoto(blob) {
  const res = await fetch('/api/admin/upload', {
    method: 'POST', headers: { 'Content-Type': blob.type }, body: blob, credentials: 'same-origin',
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || 'Falha ao enviar a foto.');
  return dados.url;
}
