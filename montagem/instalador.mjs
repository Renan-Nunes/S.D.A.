// Gera pronto\SDA-Instalador.exe, um arquivo só para compartilhar, e pronto\SDA-portatil.zip, o mesmo programa sem instalar (npm run instalador).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { baixar } from './baixar.mjs';

const aqui = path.join(import.meta.dirname, '..'), pronto = path.join(aqui, 'pronto'), { version } = JSON.parse(await fs.readFile(path.join(aqui, 'package.json'), 'utf8'));
const roda = (exe, args, cwd) => new Promise((ok, no) => spawn(exe, args, { cwd, stdio: 'inherit' }).on('error', no).on('close', c => c ? no(new Error(`${path.basename(exe)} terminou com código ${c}`)) : ok()));
const nsis = await baixar('nsis'), tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sda-inst-')), pasta = path.join(tmp, 'SDA');
try {
  await roda(process.execPath, [path.join(import.meta.dirname, 'montar.mjs'), pasta], aqui);
  await fs.mkdir(pronto, { recursive: true });
  await Promise.all([
    roda(path.join(nsis, 'makensis.exe'), ['-V2', '-INPUTCHARSET', 'UTF8', ...(process.argv.includes('--teste') ? ['-DTESTE'] : []), `-DVERSAO=${version}`, `-DPASTA=${pasta}`, `-DSAIDA=${path.join(pronto, process.argv.includes('--teste') ? 'SDA-teste.exe' : 'SDA-Instalador.exe')}`, path.join(import.meta.dirname, 'instalador.nsi')], aqui),
    !process.argv.includes('--teste') && fs.rm(path.join(pronto, 'SDA-portatil.zip'), { force: true }).then(() => roda(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', path.join(pronto, 'SDA-portatil.zip'), 'SDA'], tmp)),
  ]);
  for (const f of await fs.readdir(pronto)) console.log(f, ((await fs.stat(path.join(pronto, f))).size / 1e6).toFixed(0) + ' MB');
} finally { await fs.rm(tmp, { recursive: true, force: true }); }
