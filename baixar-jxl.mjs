// Baixa o codificador oficial JPEG XL (libjxl, licença BSD) usado para compactar os livros sem perda. Roda no npm install.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const URL_JXL = 'https://github.com/libjxl/libjxl/releases/download/v0.13.0/jxl-x64-windows-static.7z', SHA = 'd97b753ffcd0f992db2ab3ef7e896a6ba425cafe8332e5e6df6376f70e2b9ada';
const destino = path.join(import.meta.dirname, 'ferramentas', 'jxl');
if (process.platform !== 'win32') console.log('JPEG XL: só preparado para Windows; os livros vão compactados apenas com Brotli.');
else if (!await fs.stat(path.join(destino, 'djxl.exe')).catch(() => null)) {
  const p = await fs.mkdtemp(path.join(os.tmpdir(), 'jxl-'));
  try {
    const pacote = Buffer.from(await (await fetch(URL_JXL)).arrayBuffer());
    if (createHash('sha256').update(pacote).digest('hex') !== SHA) throw new Error('o arquivo baixado não confere com o oficial');
    await fs.writeFile(path.join(p, 'jxl.7z'), pacote);
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'jxl.7z'], { cwd: p });
    const base = path.join(p, 'x64-windows-static'); await fs.mkdir(destino, { recursive: true });
    for (const f of ['bin/cjxl.exe', 'bin/djxl.exe']) await fs.copyFile(path.join(base, f), path.join(destino, path.basename(f)));
    await fs.cp(path.join(base, 'licenses'), path.join(destino, 'licencas'), { recursive: true });
    console.log('JPEG XL pronto em', destino);
  } catch (e) { console.warn('JPEG XL não instalado:', e.message, '\nRode "npm run jxl" para tentar de novo.'); }
  finally { await fs.rm(p, { recursive: true, force: true }); }
}
