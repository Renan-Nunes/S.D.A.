// Transforma CBZ, CBR, CB7, CBT, EPUB, TXT e imagens em PDF, para o resto do app tratar tudo igual.
import { Archive } from '/lib/libarchive.js/dist/libarchive.js';

Archive.init({ workerUrl: '/lib/libarchive.js/dist/worker-bundle.js' });

export const ACEITA = '.pdf,.cbz,.cbr,.cb7,.cbt,.epub,.txt,.zip,.rar,.7z,.jpg,.jpeg,.png,.webp';
const IMAGEM = /\.(jpe?g|png|webp|gif|avif|bmp)$/i, PACOTE = /\.(cb[zr7t]|zip|rar|7z|tar)$/i;
export const ehImagem = a => IMAGEM.test(a.name);
export const ehAceito = a => ehImagem(a) || PACOTE.test(a.name) || /\.(pdf|epub|txt)$/i.test(a.name) || a.type === 'application/pdf';
const semExtensao = n => n.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || 'Sem título';
const ordem = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' }); // página 2 antes da 10

export class ErroImportacao extends Error {} // a mensagem pode ser mostrada para a pessoa

// ---------- Imagens para PDF ----------
async function comoJpeg(blob) {
  const b = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0); b.close();
  const j = await new Promise(r => c.toBlob(r, 'image/jpeg', .93)); if (!j) throw new Error('imagem inválida');
  return new Uint8Array(await j.arrayBuffer());
}
async function imagensParaPdf(arquivos, progresso) {
  const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.create(); let puladas = 0;
  for (const [i, a] of arquivos.entries()) {
    progresso(`página ${i + 1} de ${arquivos.length}`);
    try {
      const d = new Uint8Array(await a.arrayBuffer()); let img;
      if (d[0] === 0xff && d[1] === 0xd8) img = await doc.embedJpg(d).catch(() => null); // JPG entra como está, sem perder qualidade
      img ||= await doc.embedJpg(await comoJpeg(a));
      const w = 500, h = w * img.height / img.width; doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    } catch (e) { puladas++; console.warn('Imagem ignorada', a.name, e); }
  }
  if (!doc.getPageCount()) throw new ErroImportacao('não tem páginas em imagem que dê para abrir');
  return { blob: new Blob([await doc.save()], { type: 'application/pdf' }), puladas };
}

// ---------- Pacotes ----------
async function abrirPacote(arquivo) {
  let pac;
  try {
    pac = await Archive.open(arquivo);
    if (await pac.hasEncryptedData()) throw new ErroImportacao('tem senha ou está danificado. Se tiver senha, monte uma cópia sem ela');
    await pac.extractFiles();
    const lista = await pac.getFilesArray();
    return new Map(lista.filter(f => f.file instanceof Blob).map(f => [(f.path || '') + f.file.name, f.file]));
  } catch (e) {
    if (e instanceof ErroImportacao) throw e;
    console.error(e); throw new ErroImportacao('está danificado ou usa um formato que não consigo ler');
  } finally { await pac?.close?.().catch?.(() => {}); }
}
const xml = async b => new DOMParser().parseFromString(await b.text(), 'application/xml');
const campo = (d, nome) => [...d.getElementsByTagNameNS('*', nome)][0]?.textContent.trim() || '';

async function quadrinho(itens, nome, progresso) {
  const paginas = [...itens].filter(([c]) => IMAGEM.test(c) && !/(^|\/)(__MACOSX|\.)/.test(c)).sort((a, b) => ordem.compare(a[0], b[0])).map(x => x[1]);
  if (!paginas.length) throw new ErroImportacao('não tem páginas em imagem dentro');
  const r = { ...await imagensParaPdf(paginas, progresso), titulo: semExtensao(nome), autor: '', quadrinho: true };
  const info = [...itens].find(([c]) => /(^|\/)ComicInfo\.xml$/i.test(c)); // ficha que alguns CBZ/CBR trazem
  if (info) try {
    const d = await xml(info[1]), serie = campo(d, 'Series'), num = campo(d, 'Number') || campo(d, 'Volume');
    if (serie) r.titulo = num ? `${serie} #${num}` : serie; else if (campo(d, 'Title')) r.titulo = campo(d, 'Title');
    r.autor = campo(d, 'Writer') || campo(d, 'Penciller');
    if (/^yes/i.test(campo(d, 'Manga'))) r.tipo = 'manga';
  } catch (e) { console.warn('ComicInfo ilegível', e); }
  return r;
}

// ---------- EPUB e TXT ----------
const ESTILO = `@page{size:148mm 210mm;margin:17mm 16mm 18mm;@bottom-center{content:counter(page);font:9pt Georgia,serif;color:#555}}
@page capa{margin:0;@bottom-center{content:""}}
html,body{margin:0!important;padding:0!important;background:#fff!important;color:#111!important}
body{font:11pt/1.5 Georgia,"Times New Roman",serif;hyphens:auto}
.capa{page:capa;break-after:page;height:209.5mm;overflow:hidden}.capa img{width:100%!important;height:100%!important;max-height:none!important;object-fit:cover;display:block}
.cap{break-before:page}.cap:first-child{break-before:auto}p{margin:0 0 .5em;orphans:2;widows:2}
h1,h2,h3{line-height:1.2;break-after:avoid}img,svg{max-width:100%!important;max-height:170mm!important;height:auto;object-fit:contain}
pre,table{white-space:pre-wrap;max-width:100%}.txt p{white-space:pre-wrap;overflow-wrap:anywhere}`;

async function imprimir(corpo, css, idioma) { // o servidor local usa o navegador instalado para paginar
  const seguro = s => s.replace(/<\/style/gi, '');
  const html = `<!doctype html><html lang="${idioma.replace(/[^\w-]/g, '') || 'pt'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline'"><style>${seguro(css)}</style><style>${ESTILO}</style></head><body>${corpo}</body></html>`;
  const r = await fetch('/api/converter', { method: 'POST', body: html });
  if (r.status === 404 || r.status === 405) throw new ErroImportacao('precisa da versão nova do programa. Feche a Estante, espere um minuto e abra de novo');
  if (!r.ok) { console.error(await r.text()); throw new ErroImportacao('não pôde ser convertido'); }
  return r.blob();
}
const dataUrl = (b, tipo) => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => no(l.error); l.readAsDataURL(new Blob([b], { type: tipo })); });
const resolver = (base, ref) => { try { return decodeURIComponent(new URL(ref, 'http://x/' + base.split('/').map(encodeURIComponent).join('/')).pathname.slice(1)); } catch { return ''; } };

async function epub(itens, nome, progresso) {
  if (itens.has('META-INF/encryption.xml') && /content\.opf|\.x?html/i.test(await itens.get('META-INF/encryption.xml').text())) throw new ErroImportacao('tem proteção contra cópia (DRM) e só abre no programa da loja');
  const caminho = [...(await xml(itens.get('META-INF/container.xml'))).getElementsByTagNameNS('*', 'rootfile')][0]?.getAttribute('full-path'), opfArq = itens.get(caminho);
  if (!opfArq) throw new ErroImportacao('está incompleto');
  const opf = await xml(opfArq), todos = t => [...opf.getElementsByTagNameNS('*', t)];
  const manifesto = new Map(todos('item').map(i => [i.getAttribute('id'), { c: resolver(caminho, i.getAttribute('href') || ''), tipo: i.getAttribute('media-type') || '', p: i.getAttribute('properties') || '' }]));
  const tipos = new Map([...manifesto.values()].map(m => [m.c, m.tipo])), cache = new Map();
  const imagem = async c => { if (!itens.has(c)) return null; if (!cache.has(c)) cache.set(c, await dataUrl(itens.get(c), tipos.get(c) || 'image/jpeg')); return cache.get(c); };
  const idCapa = todos('meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const capa = [...manifesto.values()].find(m => /cover-image/.test(m.p)) || manifesto.get(idCapa), urlCapa = capa?.tipo.startsWith('image/') ? await imagem(capa.c) : null;
  let css = '';
  for (const m of manifesto.values()) if (m.tipo === 'text/css' && itens.has(m.c)) css += (await itens.get(m.c).text()).replace(/@import[^;]+;|@font-face\s*{[^}]*}|@page[^{]*{[^}]*}|@charset[^;]+;/gi, '').replace(/url\([^)]*\)/gi, 'none') + '\n';
  const partes = [], espinha = todos('itemref').map(r => manifesto.get(r.getAttribute('idref'))).filter(m => m && itens.has(m.c));
  for (const [i, m] of espinha.entries()) {
    progresso(`parte ${i + 1} de ${espinha.length}`);
    const txt = await itens.get(m.c).text(); let d = new DOMParser().parseFromString(txt, 'application/xhtml+xml');
    if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(txt, 'text/html');
    const corpo = d.getElementsByTagName('body')[0]; if (!corpo) continue;
    if (urlCapa && i === 0 && corpo.textContent.trim().length < 30 && corpo.querySelector('img,svg,image')) continue; // página de capa repetida
    corpo.querySelectorAll('script,iframe,object,embed,link,meta,base,form,style,audio,video,foreignObject').forEach(e => e.remove());
    for (const e of corpo.querySelectorAll('*')) {
      const ref = e.localName === 'img' ? e.getAttribute('src') : e.localName === 'image' ? e.getAttribute('href') || e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') : null;
      for (const a of [...e.attributes]) if (/^on/i.test(a.name) || ['id', 'src', 'srcset', 'href', 'xlink:href', 'action'].includes(a.name)) e.removeAttributeNode(a);
      if (ref) { const u = await imagem(resolver(m.c, ref)); if (u) e.setAttribute(e.localName === 'img' ? 'src' : 'href', u); else e.remove(); }
    }
    const s = document.implementation.createHTMLDocument('').createElement('section'); s.className = 'cap ' + (corpo.getAttribute('class') || '');
    for (const f of [...corpo.childNodes]) s.append(s.ownerDocument.importNode(f, true));
    partes.push(s.outerHTML);
  }
  if (!partes.length && !urlCapa) throw new ErroImportacao('não tem texto para mostrar');
  progresso('montando as páginas');
  const blob = await imprimir((urlCapa ? `<div class="capa"><img src="${urlCapa}"></div>` : '') + partes.join('\n'), css, campo(opf, 'language'));
  return { blob, titulo: campo(opf, 'title') || semExtensao(nome), autor: todos('creator').map(c => c.textContent.trim()).filter(Boolean).slice(0, 2).join(', ') };
}

async function texto(arquivo, progresso) {
  const d = await arquivo.arrayBuffer(); let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(d); } catch { t = new TextDecoder('windows-1252').decode(d); }
  if (!t.trim()) throw new ErroImportacao('está vazio');
  progresso('montando as páginas');
  const s = document.createElement('section'); s.className = 'cap txt';
  for (const p of t.replace(/\r\n?/g, '\n').split(/\n{2,}/)) { const e = document.createElement('p'); e.textContent = p; s.append(e); }
  return { blob: await imprimir(s.outerHTML, '', 'pt'), titulo: semExtensao(arquivo.name), autor: '' };
}

// Devolve {blob, titulo, autor, quadrinho?, tipo?, puladas?}. O formato vem do conteúdo, não só do nome.
export async function converter(arquivo, progresso) {
  const b = new Uint8Array(await arquivo.slice(0, 1024).arrayBuffer()), ini = String.fromCharCode(...b);
  if (ini.includes('%PDF-')) return { blob: arquivo, titulo: semExtensao(arquivo.name), autor: '' };
  if (/^(PK|Rar!|7z\xbc\xaf)/.test(ini) || PACOTE.test(arquivo.name)) {
    progresso('abrindo o arquivo');
    const itens = await abrirPacote(arquivo);
    return itens.has('META-INF/container.xml') ? epub(itens, arquivo.name, progresso) : quadrinho(itens, arquivo.name, progresso);
  }
  if (/\.txt$/i.test(arquivo.name)) return texto(arquivo, progresso);
  throw new ErroImportacao('está danificado ou não é do tipo que o nome diz');
}
export async function juntarImagens(arquivos, progresso) { // imagens soltas viram um livro só
  const l = [...arquivos].sort((a, b) => ordem.compare(a.name, b.name));
  return { ...await imagensParaPdf(l, progresso), titulo: semExtensao(l[0].name).replace(/[\s\-–(]*\d+\)?$/, '') || 'Minhas imagens', autor: '', quadrinho: l.length > 1 };
}
