// Baixa as ferramentas oficiais que vão dentro do programa, conferindo cada arquivo por SHA-256. Roda no npm install.
//   jxl: JPEG XL (libjxl, licença BSD), compacta os livros sem perda
//   git: MinGit (Git for Windows, GPLv2), para a nuvem funcionar em computador sem o Git instalado
//   nsis: gera o instalador (NSIS, licença zlib); não vai dentro do programa
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const FERRAMENTAS = path.join(import.meta.dirname, '..', 'ferramentas');
const PACOTES = {
  jxl: { url: 'https://github.com/libjxl/libjxl/releases/download/v0.13.0/jxl-x64-windows-static.7z', sha: 'd97b753ffcd0f992db2ab3ef7e896a6ba425cafe8332e5e6df6376f70e2b9ada', prova: 'djxl.exe',
    async guardar(de, para) { const b = path.join(de, 'x64-windows-static'); for (const f of ['cjxl.exe', 'djxl.exe']) await fs.copyFile(path.join(b, 'bin', f), path.join(para, f)); await fs.cp(path.join(b, 'licenses'), path.join(para, 'licencas'), { recursive: true }); } },
  git: { url: 'https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/MinGit-2.56.1.2-64-bit.zip', sha: 'e9a9cad9be796c049d2bf709aadb728d85615011675b8e0c67548bda66f30d28', prova: 'cmd/git.exe',
    async guardar(de, para) { await fs.cp(de, para, { recursive: true }); await fs.writeFile(path.join(para, 'LEIA.txt'), 'Git for Windows (MinGit 2.56.1.2), sem alterações, licença GPLv2 (LICENSE.txt).\r\nCódigo-fonte: https://github.com/git-for-windows/git/tree/v2.56.1.windows.2\r\n'); } },
  nsis: { url: 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z', sha: '9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa', prova: 'makensis.exe',
    guardar: (de, para) => fs.cp(de, para, { recursive: true }) },
};

export async function baixar(nome) {
  const { url, sha, prova, guardar } = PACOTES[nome], destino = path.join(FERRAMENTAS, nome);
  if (await fs.stat(path.join(destino, prova)).catch(() => null)) return destino;
  const p = await fs.mkdtemp(path.join(os.tmpdir(), 'sda-'));
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(`o site respondeu ${r.status}`);
    const pacote = Buffer.from(await r.arrayBuffer());
    if (createHash('sha256').update(pacote).digest('hex') !== sha) throw new Error('o arquivo baixado não confere com o oficial');
    const dentro = path.join(p, 'dentro'); await fs.mkdir(dentro); await fs.writeFile(path.join(p, 'pacote'), pacote);
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', path.join(p, 'pacote'), '-C', dentro]);
    await fs.mkdir(destino, { recursive: true }); await guardar(dentro, destino); return destino;
  } finally { await fs.rm(p, { recursive: true, force: true }); }
}

if (path.resolve(process.argv[1] || '') === import.meta.filename) {
  if (process.platform !== 'win32') console.log('Ferramentas: só preparadas para Windows.');
  else for (const nome of ['jxl', 'git']) try { console.log(`${nome}: pronto em`, await baixar(nome)); } catch (e) { console.warn(`${nome}: não instalado, ${e.message}. Rode "npm run ferramentas" para tentar de novo.`); }
}
