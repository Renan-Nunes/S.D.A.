// Servidor local da Estante: entrega a tela (public) e guarda os livros em ./biblioteca (um diretório por livro).
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { criarNuvem } from './nuvem.mjs';

export const ganchos = {}; // o programa (.exe) troca o Chrome pela própria janela para gerar PDF
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DADOS = path.resolve(process.env.ESTANTE_DADOS || path.join(RAIZ, 'biblioteca'));
const LIXEIRA = path.join(DADOS, '_lixeira');
const PORTA = Number(process.env.ESTANTE_PORTA || 4747);
const ABRIR = process.argv.includes('--abrir');
const URL_APP = `http://localhost:${PORTA}/`;

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf',
  '.md': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm',
};
const ARQUIVOS = new Set(['livro.json', 'livro.pdf', 'anotacoes.json', 'capa-original.jpg', 'capa-imagem.jpg', 'capa-logo.png', 'capa-arte.jpg', 'capa-pecas.png', 'resumo.md']);
const ID = /^[a-z0-9-]{8,40}$/;
const HOSTS = new Set([`localhost:${PORTA}`, `127.0.0.1:${PORTA}`]);

await fsp.mkdir(DADOS, { recursive: true });

function responder(res, codigo, corpo = '', tipo = 'text/plain; charset=utf-8') {
  res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
  res.end(corpo);
}

async function enviar(req, res, arquivo) {
  let info;
  try { info = await fsp.stat(arquivo); } catch { return responder(res, 404, 'Não encontrado'); }
  if (!info.isFile()) return responder(res, 404, 'Não encontrado');
  const cab = {
    'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream',
    'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
  };
  let ini = 0, fim = info.size - 1, codigo = 200;
  // Leitura por partes: livros grandes abrem sem baixar o arquivo inteiro.
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (faixa && (faixa[1] || faixa[2])) {
    if (faixa[1]) { ini = Number(faixa[1]); if (faixa[2]) fim = Math.min(fim, Number(faixa[2])); }
    else ini = Math.max(0, info.size - Number(faixa[2]));
    if (ini > fim) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }); return res.end(); }
    codigo = 206;
    cab['Content-Range'] = `bytes ${ini}-${fim}/${info.size}`;
  }
  cab['Content-Length'] = Math.max(0, fim - ini + 1);
  res.writeHead(codigo, cab);
  if (req.method === 'HEAD' || !info.size) return res.end();
  await pipeline(fs.createReadStream(arquivo, { start: ini, end: fim }), res).catch(() => {});
}

function dentro(base, relativo) {
  const alvo = path.resolve(base, '.' + path.sep + relativo);
  return alvo.startsWith(base + path.sep) ? alvo : null;
}

async function listar() {
  const livros = [];
  for (const d of await fsp.readdir(DADOS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID.test(d.name)) continue;
    try { livros.push(JSON.parse(await fsp.readFile(path.join(DADOS, d.name, 'livro.json'), 'utf8'))); }
    catch (e) { if (e.code !== 'ENOENT') console.error(`Livro ${d.name} ilegível:`, e.message); }
  }
  return livros.sort((a, b) => (a.ordem ?? a.criado) - (b.ordem ?? b.criado));
}

const nuvem = criarNuvem(DADOS, listar);
let contador = 0;
async function gravar(req, destino) {
  await fsp.mkdir(path.dirname(destino), { recursive: true });
  const tmp = `${destino}.${process.pid}-${++contador}.tmp`; // grava ao lado e troca: nunca deixa arquivo pela metade
  try {
    await pipeline(req, fs.createWriteStream(tmp));
    await fsp.rename(tmp, destino);
  } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
}

export async function despedida() { if ((await nuvem.estado()).auto) await nuvem.sincronizar(); }

const abertos = new Set();
let desligar;
function agendarSaida() {
  if (!ABRIR) return;
  clearTimeout(desligar);
  desligar = setTimeout(async () => { // janela fechada: com o automático ligado, manda a leitura do dia para a nuvem; depois desliga
    if (abertos.size) return;
    try { await despedida(); } catch (e) { console.error(e.message); }
    if (!abertos.size) process.exit(0);
  }, 60_000);
}

const servidor = http.createServer(async (req, res) => {
  try {
    // Só atende a própria página: outros sites não conseguem ler nem alterar a biblioteca.
    if (!HOSTS.has(req.headers.host)) return responder(res, 403, 'Host não permitido');
    const origem = req.headers.origin;
    if (origem && !HOSTS.has(origem.replace(/^http:\/\//, ''))) return responder(res, 403, 'Origem não permitida');

    const rota = decodeURIComponent(new URL(req.url, URL_APP).pathname);
    if (rota === '/api/vivo') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': ok\n\n');
      abertos.add(res); clearTimeout(desligar);
      req.on('close', () => { abertos.delete(res); if (!abertos.size) agendarSaida(); });
      return;
    }
    if (rota === '/api/livros' && req.method === 'GET')
      return responder(res, 200, JSON.stringify(await listar()), TIPOS['.json']);

    if (rota === '/api/resumos' && req.method === 'GET') { // só o começo de cada nota, para mostrar na estante
      const r = {}; for (const d of await fsp.readdir(DADOS)) if (ID.test(d)) { const x = await fsp.readFile(path.join(DADOS, d, 'resumo.md'), 'utf8').catch(() => ''); if (x.trim()) r[d] = x.slice(0, 700); }
      return responder(res, 200, JSON.stringify(r), TIPOS['.json']);
    }
    if (rota === '/api/nuvem' && req.method === 'GET') return responder(res, 200, JSON.stringify(await nuvem.estado()), TIPOS['.json']);
    if (rota === '/api/nuvem/foto' && req.method === 'GET') { const f = await fsp.readFile(nuvem.foto).catch(() => null); return f ? responder(res, 200, f, f[0] === 0x89 ? 'image/png' : 'image/jpeg') : responder(res, 404, 'Sem foto'); }
    if (rota.startsWith('/api/nuvem/') && req.method === 'POST') {
      let corpo = ''; for await (const p of req) if ((corpo += p).length > 2e7) return responder(res, 413, 'Pedido grande demais');
      try { return responder(res, 200, JSON.stringify(await nuvem.pedir(rota.slice(11), JSON.parse(corpo || '{}'))), TIPOS['.json']); }
      catch (e) { return responder(res, e.codigo || 500, JSON.stringify({ erro: e.message, ...e.extra }), TIPOS['.json']); }
    }

    if (rota === '/api/converter' && req.method === 'POST') return await converterHtml(req, res);

    if (rota.startsWith('/api/')) {
      const [, , grupo, id, nome] = rota.split('/');
      if (grupo !== 'livros' || !ID.test(id || '')) return responder(res, 404, 'Não encontrado');
      if (!nome && req.method === 'DELETE') {
        await fsp.mkdir(LIXEIRA, { recursive: true });
        await fsp.rename(path.join(DADOS, id), path.join(LIXEIRA, `${id}-${Date.now()}`));
        return responder(res, 204);
      }
      if (!ARQUIVOS.has(nome)) return responder(res, 404, 'Não encontrado');
      const alvo = path.join(DADOS, id, nome);
      if (nome === 'resumo.md' && req.method === 'PUT' && req.headers['content-length'] === '0') { // nota apagada: vai para a lixeira
        await fsp.mkdir(LIXEIRA, { recursive: true }); await fsp.rename(alvo, path.join(LIXEIRA, `resumo-${id}-${Date.now()}.md`)).catch(e => { if (e.code !== 'ENOENT') throw e; });
        return responder(res, 204);
      }
      if (req.method === 'PUT') { await gravar(req, alvo); return responder(res, 204); }
      if (req.method === 'GET' || req.method === 'HEAD') return enviar(req, res, alvo);
      return responder(res, 405, 'Método não permitido');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return responder(res, 405, 'Método não permitido');
    const alvo = rota.startsWith('/lib/')
      ? dentro(path.join(RAIZ, 'node_modules'), rota.slice(5))
      : dentro(path.join(RAIZ, 'public'), rota === '/' ? 'index.html' : rota.slice(1));
    return alvo ? enviar(req, res, alvo) : responder(res, 404, 'Não encontrado');
  } catch (e) {
    console.error(req.method, req.url, e);
    if (!res.headersSent) responder(res, 500, e.message); else res.destroy();
  }
});

function acharNavegador() {
  const pastas = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  return ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
    .flatMap(n => pastas.map(p => path.join(p, n))).find(p => fs.existsSync(p));
}

// EPUB e TXT chegam como HTML já limpo; o Chrome ou Edge instalado pagina e devolve um PDF.
const LIMITE_HTML = 400 * 1024 * 1024;
async function converterHtml(req, res) {
  const nav = !ganchos.pdf && acharNavegador();
  if (!nav && !ganchos.pdf) return responder(res, 501, 'Chrome ou Edge não encontrado');
  const pasta = await fsp.mkdtemp(path.join(os.tmpdir(), 'estante-'));
  try {
    const html = path.join(pasta, 'livro.html'), pdf = path.join(pasta, 'livro.pdf'); let total = 0;
    await pipeline(req, async function* (partes) { for await (const p of partes) { if ((total += p.length) > LIMITE_HTML) throw new Error('Arquivo grande demais'); yield p; } }, fs.createWriteStream(html));
    if (ganchos.pdf) await fsp.writeFile(pdf, await ganchos.pdf(html)); else await new Promise((ok, no) => {
      const f = spawn(nav, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-networking', '--no-pdf-header-footer',
        `--user-data-dir=${path.join(pasta, 'perfil')}`, `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: 'ignore', windowsHide: true });
      const t = setTimeout(() => { f.kill(); no(new Error('A conversão demorou demais')); }, 180_000);
      f.on('error', e => { clearTimeout(t); no(e); });
      f.on('exit', c => { clearTimeout(t); fs.existsSync(pdf) ? ok() : no(new Error(`Navegador terminou com código ${c}`)); });
    });
    await enviar(req, res, pdf);
  } finally { await fsp.rm(pasta, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(e => console.error('Pasta temporária não removida:', e.message)); }
}

function abrirJanela() {
  const nav = acharNavegador();
  const filho = nav ? spawn(nav, [`--app=${URL_APP}`], { detached: true, stdio: 'ignore' })
    : spawn('cmd', ['/c', 'start', '', URL_APP], { detached: true, stdio: 'ignore' });
  filho.unref();
}

servidor.on('error', e => {
  if (e.code === 'EADDRINUSE' && ABRIR) { abrirJanela(); setTimeout(() => process.exit(0), 500); return; }
  console.error(e.message); process.exit(1);
});
servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Estante aberta em ${URL_APP}\nLivros guardados em ${DADOS}`);
  ganchos.pronto?.();
  if (ABRIR) { abrirJanela(); agendarSaida(); }
});
