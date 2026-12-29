// Gera SDA\SDA.exe (npm run exe). O executável é o original do Electron, sem nenhuma alteração:
// mudar ícone ou nome dentro dele cria um arquivo que o Controle Inteligente de Aplicativos do Windows não reconhece e bloqueia.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createPackageWithOptions } from '@electron/asar';

const aqui = path.join(import.meta.dirname, '..'), saida = await fs.mkdtemp(path.join(os.tmpdir(), 'sda-')), destino = path.resolve(process.argv[2] || path.join(aqui, 'SDA'));
const LIBS = ['three/build/three.module.js', 'three/build/three.core.js', 'three/examples/jsm/environments/RoomEnvironment.js', ...['build/pdf.mjs', 'build/pdf.worker.mjs', 'cmaps', 'standard_fonts', 'wasm', 'iccs'].map(p => 'pdfjs-dist/' + p), 'pdf-lib/dist/pdf-lib.esm.min.js', 'libarchive.js/dist', '@gutenye/ocr-models', '@fontsource', '@fontsource-variable', 'onnxruntime-web/dist/ort.wasm.min.mjs', 'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'].map(l => '/node_modules/' + l);
const RAIZ = ['/public', '/servidor', '/programa', '/ferramentas/jxl', '/ferramentas/git', '/package.json', '/node_modules'];
const dentro = (p, l) => p === l || p.startsWith(l + '/');
try {
  const usa = p => { // só o que o app usa: a biblioteca nunca entra
    if (/\.map$/.test(p)) return false;
    if (p.startsWith('/node_modules/')) return LIBS.some(l => dentro(p, l) || dentro(l, p));
    return RAIZ.some(r => dentro(p, r));
  };
  const app = path.join(saida, 'app'), pasta = path.join(saida, 'SDA'), electron = path.join(aqui, 'node_modules', 'electron', 'dist');
  await fs.mkdir(app);
  for (const r of RAIZ) await fs.cp(path.join(aqui, r), path.join(app, r), { recursive: true, filter: f => usa('/' + path.relative(aqui, f).replaceAll('\\', '/')) });
  await fs.cp(electron, pasta, { recursive: true });
  await fs.rename(path.join(pasta, 'electron.exe'), path.join(pasta, 'SDA.exe')); await fs.rm(path.join(pasta, 'resources', 'default_app.asar'), { force: true });
  for (const f of await fs.readdir(path.join(pasta, 'locales'))) if (!/^(pt-BR|en-US)\.pak$/.test(f)) await fs.rm(path.join(pasta, 'locales', f));
  await fs.copyFile(path.join(aqui, 'programa', 'estante.ico'), path.join(pasta, 'SDA.ico')); // para os atalhos
  await createPackageWithOptions(app, path.join(pasta, 'resources', 'app.asar'), { unpackDir: 'ferramentas' });
  const digital = async f => createHash('sha256').update(await fs.readFile(f)).digest('hex');
  if (await digital(path.join(pasta, 'SDA.exe')) !== await digital(path.join(electron, 'electron.exe'))) throw new Error('O executável saiu diferente do original.');
  if (await fs.stat(path.join(destino, 'biblioteca')).catch(() => null)) throw new Error('Há uma pasta biblioteca dentro de SDA. Tire-a de lá antes, para não perder os livros.');
  await fs.rm(destino, { recursive: true, force: true }).catch(() => { throw new Error('Feche a S.D.A. antes de gerar de novo.'); });
  await fs.cp(pasta, destino, { recursive: true });
  console.log('Pronto:', path.join(destino, 'SDA.exe'));
} finally { await fs.rm(saida, { recursive: true, force: true }); }
