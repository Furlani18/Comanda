const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DATA_DIR } = require('../db');

// Fotos ficam junto com o banco (pasta data/, fora do git)
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 3 * 1024 * 1024;
const URL_LOCAL = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;

// Confere o conteúdo real do arquivo (não confia na extensão nem no Content-Type)
function detectarTipo(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function salvar(buf) {
  const e = new Error('Envie uma imagem JPG, PNG ou WebP.');
  e.status = 400;
  if (!Buffer.isBuffer(buf) || !buf.length) throw e;
  const ext = detectarTipo(buf);
  if (!ext) throw e;
  const nome = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, nome), buf);
  return `/uploads/${nome}`;
}

/** Apaga a foto se ela foi enviada por upload (URLs externas antigas são ignoradas). */
function remover(url) {
  if (!URL_LOCAL.test(url || '')) return;
  fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
}

const ehLocal = url => URL_LOCAL.test(url || '');

module.exports = { UPLOAD_DIR, TIPOS, MAX_BYTES, salvar, remover, ehLocal };
