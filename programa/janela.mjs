// O programa (.exe): janela própria, com o servidor da estante rodando por dentro.
import { app, BrowserWindow, Menu, nativeTheme, session, shell, dialog } from 'electron';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TESTE = process.env.ESTANTE_PERFIL;
app.setPath('userData', TESTE || path.join(app.getPath('appData'), 'SDA'));
app.setAppUserModelId('sda.estante');
nativeTheme.themeSource = 'dark'; Menu.setApplicationMenu(null);

let janela = null, url = '', servidor = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (!url) return; if (!janela) return abrir(); if (janela.isMinimized()) janela.restore(); janela.show(); janela.focus(); });
  app.on('window-all-closed', encerrar);
  app.whenReady().then(iniciar).catch(e => { dialog.showErrorBox('S.D.A.', `Não foi possível abrir a estante.\n\n${e.message}`); app.exit(1); });
}

function pastaDosLivros() { // ao lado do programa; se não houver, a última que ele usou; na primeira vez, Documentos\SDA
  if (process.env.ESTANTE_DADOS) return process.env.ESTANTE_DADOS;
  const aqui = app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), guarda = path.join(app.getPath('userData'), 'pasta.json');
  let usada; try { usada = JSON.parse(fs.readFileSync(guarda, 'utf8')).pasta; } catch { /* primeira vez */ }
  const pasta = [path.join(aqui, 'biblioteca'), path.join(path.dirname(aqui), 'biblioteca'), usada].find(p => p && fs.existsSync(p)) || path.join(app.getPath('documents'), 'SDA');
  try { fs.writeFileSync(guarda, JSON.stringify({ pasta })); } catch { /* só não lembra */ }
  return pasta;
}
const livre = porta => new Promise(ok => { const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true))).listen(porta, '127.0.0.1'); });

async function iniciar() {
  let porta = Number(process.env.ESTANTE_PORTA) || 4760; while (!await livre(porta)) porta++; // porta fixa: as preferências ficam presas a ela
  process.env.ESTANTE_PORTA = porta; process.env.ESTANTE_DADOS = pastaDosLivros();
  session.defaultSession.setPermissionRequestHandler((_, tipo, ok) => ok(['fullscreen', 'clipboard-sanitized-write', 'fileSystem'].includes(tipo)));
  servidor = await import('../servidor/servidor.mjs');
  servidor.ganchos.pdf = gerarPdf;
  await new Promise(ok => { servidor.ganchos.pronto = ok; fetch(`http://127.0.0.1:${porta}/`).then(ok, () => {}); });
  url = `http://localhost:${porta}/`; abrir();
}

function abrir() {
  const guarda = path.join(app.getPath('userData'), 'janela.json'); let m = {}; try { m = JSON.parse(fs.readFileSync(guarda, 'utf8')); } catch { /* primeira vez */ }
  const j = janela = new BrowserWindow({ width: m.width || 1360, height: m.height || 860, minWidth: 420, minHeight: 520, title: 'S.D.A.', backgroundColor: '#1d2021', show: false, icon: path.join(import.meta.dirname, 'estante.ico'), webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  if (m.maximizada) j.maximize();
  j.once('ready-to-show', () => j.show());
  const w = j.webContents;
  w.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  w.on('will-navigate', (e, u) => { if (!u.startsWith(url)) e.preventDefault(); });
  w.on('will-prevent-unload', e => e.preventDefault()); // já gravamos antes de fechar
  w.on('before-input-event', (e, k) => { if (k.type !== 'keyDown') return; if (k.key === 'F11') { j.setFullScreen(!j.isFullScreen()); e.preventDefault(); } if (k.key === 'F5') { w.reload(); e.preventDefault(); } });
  let fechando = false;
  j.on('close', async e => {
    if (fechando) return; e.preventDefault(); fechando = true;
    const maximizada = j.isMaximized(), { width, height } = j.getNormalBounds(); try { fs.writeFileSync(guarda, JSON.stringify({ width, height, maximizada })); } catch { /* sem isso, abre no tamanho padrão */ }
    j.hide(); await Promise.race([w.executeJavaScript("import('/js/api.js').then(m => m.descarregar()).then(() => true)").catch(() => {}), new Promise(ok => setTimeout(ok, 8000))]);
    j.destroy();
  });
  j.on('closed', () => { if (janela === j) janela = null; });
  j.loadURL(url);
}

async function encerrar() { // com o automático ligado, manda a leitura do dia para a nuvem antes de sair
  try { await servidor?.despedida(); } catch (e) { console.error(e.message); }
  if (!BrowserWindow.getAllWindows().length) app.exit(0);
}

async function gerarPdf(html) { // EPUB e TXT viram páginas numa janela invisível
  const j = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, partition: 'conversao' } });
  try { await j.loadURL(pathToFileURL(html).href); return await j.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false }); }
  finally { j.destroy(); }
}
