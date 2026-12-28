// Abertura e criação de PDFs.
import * as pdfjs from 'pdfjs';

const LIB = new URL('/lib/pdfjs-dist/', location.href).href;
pdfjs.GlobalWorkerOptions.workerSrc = LIB + 'build/pdf.worker.mjs';

export const abrirPdf = url => pdfjs.getDocument({
  url, cMapUrl: LIB + 'cmaps/', cMapPacked: true, standardFontDataUrl: LIB + 'standard_fonts/', wasmUrl: LIB + 'wasm/', iccUrl: LIB + 'iccs/',
});

export async function pintarPagina(pagina, larguraPx, maxPixels = 14e6) {
  const base = pagina.getViewport({ scale: 1 });
  let e = larguraPx / base.width;
  e = Math.min(e, Math.sqrt(maxPixels / (base.width * base.height)));
  const viewport = pagina.getViewport({ scale: e }), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width)); canvas.height = Math.max(1, Math.round(viewport.height));
  await pagina.render({ canvas, viewport }).promise;
  return canvas;
}

export const paraJpeg = (canvas, q = .88) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Falha ao gerar a imagem')), 'image/jpeg', q));

// Caderno em branco: um PDF comum, que depois recebe texto, post-its e riscos como qualquer livro.
export async function criarCaderno(folhas, pauta) {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(), W = 420, H = 595, cor = rgb(.72, .8, .92);
  for (let i = 0; i < folhas; i++) {
    const p = doc.addPage([W, H]);
    const linha = (x1, y1, x2, y2, c = cor) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: .6, color: c });
    if (pauta === 'pautado') { for (let y = H - 64; y > 30; y -= 20) linha(0, y, W, y); linha(46, 0, 46, H, rgb(.93, .6, .58)); }
    if (pauta === 'quadriculado') { for (let y = H - 14; y > 0; y -= 14) linha(0, y, W, y); for (let x = 14; x < W; x += 14) linha(x, 0, x, H); }
    if (pauta === 'liso') p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

// Gera uma cópia do PDF com riscos, textos e post-its impressos nas páginas.
export async function exportarAnotado(urlPdf, anotacoes, desenharPagina) {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const doc = await PDFDocument.load(await (await fetch(urlPdf)).arrayBuffer());
  for (const [n, dados] of Object.entries(anotacoes.paginas)) {
    if (!(dados.r?.length || dados.n?.length || dados.t?.length)) continue;
    const p = doc.getPage(Number(n) - 1), { x, y, width, height } = p.getCropBox(), g = ((p.getRotation().angle % 360) + 360) % 360;
    const deitada = g % 180 !== 0, w = deitada ? height : width, h = deitada ? width : height;
    const png = await doc.embedPng(await (await desenharPagina(dados, h / w)).arrayBuffer());
    const [ax, ay] = { 0: [x, y], 90: [x + width, y], 180: [x + width, y + height], 270: [x, y + height] }[g];
    p.drawImage(png, { x: ax, y: ay, width: w, height: h, rotate: degrees(g) });
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
