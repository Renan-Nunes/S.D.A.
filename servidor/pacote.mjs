// Pacote .sda: guarda um PDF menor SEM perda. As imagens JPEG viram JPEG XL (reversível) e o resto vai em Brotli.
// Ao abrir, o arquivo volta idêntico, byte por byte, conferido por SHA-256.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const brotli = promisify(zlib.brotliCompress), abrirBrotli = promisify(zlib.brotliDecompress);
const PARTE = Number(process.env.ESTANTE_PARTE) || 90 * 1024 * 1024; // o GitHub recusa arquivos acima de 100 MB
const MARCA = Buffer.from('SDA1'), INI = Buffer.from([0xff, 0xd8, 0xff]), FIM = Buffer.from([0xff, 0xd9]);
const JUNTOS = Math.max(2, Math.min(4, os.cpus().length >> 1)); // deixa o computador livre para o resto
const pastaJxl = path.join(import.meta.dirname, '..', 'ferramentas', 'jxl').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
export const temJxl = () => fs.existsSync(path.join(pastaJxl, 'cjxl.exe'));
const digital = b => createHash('sha256').update(b).digest('hex');

function rodar(nome, args) {
  return new Promise((ok, no) => {
    const f = execFile(path.join(pastaJxl, nome), args, { windowsHide: true, timeout: 120_000 }, e => e ? no(e) : ok());
    try { os.setPriority(f.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* já terminou */ }
  });
}
async function emGrupo(n, f) { let i = 0; await Promise.all(Array.from({ length: JUNTOS }, async () => { while (i < n) await f(i++); })); }
async function comPasta(f) { const p = await fsp.mkdtemp(path.join(os.tmpdir(), 'sda-')); try { return await f(p); } finally { await fsp.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); } }

function acharImagens(b) { // [início, fim] de cada JPEG guardado inteiro dentro do PDF
  const r = [];
  for (let i = 0; (i = b.indexOf(INI, i)) >= 0;) {
    const f = b.indexOf('endstream', i); if (f < 0) break;
    const e = b.lastIndexOf(FIM, f) + 2; if (e > i + 2000) r.push([i, e]);
    i = f;
  }
  return r;
}

export async function empacotar(origem, base, progresso = () => {}) { // devolve o tamanho final
  const b = await fsp.readFile(origem), partes = [], imagens = temJxl() ? acharImagens(b) : []; let pos = 0;
  for (const [i, e] of imagens) { if (i > pos) partes.push({ t: 'b', i: pos, e: i }); partes.push({ t: 'j', i, e }); pos = e; }
  if (pos < b.length) partes.push({ t: 'b', i: pos, e: b.length });
  let feitas = 0;
  await comPasta(p => emGrupo(partes.length, async k => {
    const x = partes[k], cru = b.subarray(x.i, x.e);
    if (x.t === 'j') {
      const a = path.join(p, `${k}.jpg`), j = path.join(p, `${k}.jxl`), v = path.join(p, `${k}v.jpg`);
      try {
        await fsp.writeFile(a, cru); await rodar('cjxl.exe', [a, j, '--lossless_jpeg=1', '-e', '7', '--brotli_effort', '9', '--num_threads', '1', '--quiet']);
        await rodar('djxl.exe', [j, v, '--num_threads', '1', '--quiet']); // só vale se voltar igual
        const menor = await fsp.readFile(j); if (menor.length < cru.length && (await fsp.readFile(v)).equals(cru)) x.d = menor;
      } catch { /* imagem fora do padrão: vai como está */ }
      if (!x.d) x.t = 'c';
      await Promise.all([a, j, v].map(f => fsp.rm(f, { force: true })));
    } else x.d = await brotli(cru, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: cru.length } });
    if (!x.d || x.d.length >= cru.length) { x.t = 'c'; x.d = cru; }
    progresso(++feitas / partes.length);
  }));
  const cab = Buffer.from(JSON.stringify({ tamanho: b.length, sha256: digital(b), partes: partes.map(x => [x.t, x.d.length]) })), n = Buffer.alloc(4); n.writeUInt32LE(cab.length);
  const tudo = [MARCA, n, cab, ...partes.map(x => x.d)], total = tudo.reduce((s, x) => s + x.length, 0), nomes = [];
  const quantos = Math.ceil(total / PARTE); let resto = tudo;
  for (let q = 0; q < quantos; q++) { // vários arquivos só quando não cabe em um
    let falta = PARTE; const leva = []; while (falta && resto.length) { const [c, ...r] = resto; if (c.length <= falta) { leva.push(c); falta -= c.length; resto = r; } else { leva.push(c.subarray(0, falta)); resto = [c.subarray(falta), ...r]; falta = 0; } }
    const nome = quantos > 1 ? `${base}.${String(q + 1).padStart(2, '0')}` : base; await fsp.writeFile(nome + '.tmp', leva); nomes.push([nome, quantos]);
  }
  for (const [nome] of nomes) await fsp.rename(nome + '.tmp', nome); // aparecem todos de uma vez
  return total;
}

export async function desempacotar(arquivos, destino, progresso = () => {}) {
  const b = Buffer.concat(await Promise.all(arquivos.map(f => fsp.readFile(f))));
  if (!b.subarray(0, 4).equals(MARCA)) throw new Error('Pacote desconhecido.');
  const n = b.readUInt32LE(4), cab = JSON.parse(b.subarray(8, 8 + n)), saida = []; let pos = 8 + n, feitas = 0;
  if (cab.partes.some(x => x[0] === 'j') && !temJxl()) throw new Error('Faltam as ferramentas JPEG XL deste programa.');
  const partes = cab.partes.map(([t, z]) => { const d = b.subarray(pos, pos += z); return { t, d }; });
  if (pos > b.length) throw new Error('O pacote está incompleto.');
  await comPasta(p => emGrupo(partes.length, async k => {
    const { t, d } = partes[k];
    if (t === 'j') { const j = path.join(p, `${k}.jxl`), v = path.join(p, `${k}.jpg`); await fsp.writeFile(j, d); await rodar('djxl.exe', [j, v, '--num_threads', '1', '--quiet']); saida[k] = await fsp.readFile(v); await Promise.all([fsp.rm(j), fsp.rm(v)]); }
    else saida[k] = t === 'b' ? await abrirBrotli(d) : d;
    progresso(++feitas / partes.length);
  }));
  const pdf = Buffer.concat(saida); if (pdf.length !== cab.tamanho || digital(pdf) !== cab.sha256) throw new Error('O livro reconstruído não bateu com o original.');
  await fsp.writeFile(destino + '.tmp', pdf); await fsp.rename(destino + '.tmp', destino);
}
