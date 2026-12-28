// Gera SDA\SDA.exe (npm run exe).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { packager } from '@electron/packager';

const aqui = import.meta.dirname, saida = await fs.mkdtemp(path.join(os.tmpdir(), 'sda-')), destino = path.resolve(process.argv[2] || path.join(aqui, 'SDA'));
const LIBS = ['three/build', 'three/examples/jsm', 'pdfjs-dist', 'pdf-lib/dist/pdf-lib.esm.min.js', 'libarchive.js/dist', '@gutenye/ocr-models', '@fontsource', '@fontsource-variable', 'onnxruntime-web/dist/ort.wasm.min.mjs', 'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'].map(l => '/node_modules/' + l);
const RAIZ = ['/public', '/server.mjs', '/nuvem.mjs', '/pacote.mjs', '/ferramentas', '/programa.mjs', '/package.json', '/estante.ico', '/node_modules'];
const dentro = (p, l) => p === l || p.startsWith(l + '/');
try {
  const [pasta] = await packager({
    dir: aqui, out: saida, name: 'SDA', platform: 'win32', arch: 'x64', icon: path.join(aqui, 'estante.ico'), asar: { unpackDir: 'ferramentas' }, prune: false, quiet: true,
    win32metadata: { ProductName: 'S.D.A.', FileDescription: 'S.D.A.', CompanyName: 'S.D.A.' },
    ignore: p => { // só o que o app usa: a biblioteca nunca entra
      if (!p) return false; if (/\.map$/.test(p)) return true;
      if (p.startsWith('/node_modules/')) return !LIBS.some(l => dentro(p, l) || dentro(l, p));
      return !RAIZ.some(r => dentro(p, r));
    },
  });
  if (await fs.stat(path.join(destino, 'biblioteca')).catch(() => null)) throw new Error('Há uma pasta biblioteca dentro de SDA. Tire-a de lá antes, para não perder os livros.');
  await fs.rm(destino, { recursive: true, force: true }).catch(() => { throw new Error('Feche a S.D.A. antes de gerar de novo.'); });
  await fs.cp(pasta, destino, { recursive: true });
  console.log('Pronto:', path.join(destino, 'SDA.exe'));
} finally { await fs.rm(saida, { recursive: true, force: true }); }
