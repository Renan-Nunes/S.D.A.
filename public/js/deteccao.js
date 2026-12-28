// Descobre que tipo de publicação é o PDF olhando o nome, o texto e a aparência de algumas páginas.
import { pintarPagina } from './pdf.js';

export const VERSAO = 1;
const NOME_MANGA = /\b(manga|mangas|manhwa|manhua|shonen|shoujo|seinen|tankobon)\b/, NOME_HQ = /\b(hq|hqs|gibi|gibis|comic|comics|quadrinhos|graphic novel|marvel|dc comics)\b/;
const semAcento = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\-.]+/g, ' ');

// Mede a página em relação à cor do papel, para folha amarelada não parecer colorida.
export function medirPagina(canvas) {
  const { width: W, height: H } = canvas, d = canvas.getContext('2d').getImageData(0, 0, W, H).data, hist = [0, 1, 2].map(() => new Uint32Array(256));
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) hist[c][d[i + c]]++;
  const papel = hist.map(h => { let s = 0, v = 255; const alvo = W * H * .15; while (v > 0 && (s += h[v]) < alvo) v--; return Math.max(v, 90); });
  let cor = 0, tinta = 0, trocas = 0, antes = null, escurosTotal = 0, longos = 0;
  const altura = new Uint16Array(W), limite = Math.max(8, H * .035); // traços verticais longos: letra é baixinha, desenho não
  const x0 = W * .08 | 0, x1 = W * .92 | 0;
  for (let y = 0; y < H; y++) {
    let escuros = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r = Math.min(1, d[i] / papel[0]), g = Math.min(1, d[i + 1] / papel[1]), b = Math.min(1, d[i + 2] / papel[2]);
      if (Math.max(r, g, b) - Math.min(r, g, b) > .2) cor++;
      const lum = r * .3 + g * .59 + b * .11; tinta += 1 - lum;
      if (lum < .72) { escurosTotal++; altura[x]++; } else { if (altura[x] > limite) longos += altura[x]; altura[x] = 0; }
      if (x >= x0 && x < x1 && lum < .72) escuros++;
    }
    const cheia = escuros > (x1 - x0) * .06; // texto alterna linhas cheias e vazias; desenho quase não alterna
    if (antes !== null && cheia !== antes) trocas++;
    antes = cheia;
  }
  for (const a of altura) if (a > limite) longos += a;
  return { longos: escurosTotal ? longos / escurosTotal : 0, cor: cor / (W * H), tinta: tinta / (W * H), trocas };
}
export function classificar({ cor, tinta, trocas, longos }, letras) {
  if (letras > 700) return 'texto';
  if (tinta < .012 && letras < 20) return null; // folha em branco
  if (cor > .15) return 'cor';
  if (trocas >= 16 && longos < .25 || letras > 250 && tinta < .15) return 'texto';
  return tinta > .06 ? 'desenho' : null;
}

export async function detectar(pdf, titulo) {
  const N = pdf.numPages, nome = semAcento(titulo), votos = { texto: 0, cor: 0, desenho: 0 };
  if (NOME_MANGA.test(nome)) return 'manga';
  if (NOME_HQ.test(nome)) return 'hq';
  const paginas = [...new Set(Array.from({ length: 8 }, (_, i) => Math.min(N, Math.max(1, Math.round(1 + (N - 1) * (.1 + i * .11))))))];
  for (const n of paginas) {
    try {
      const p = await pdf.getPage(n), t = await p.getTextContent(), letras = t.items.reduce((s, i) => s + (i.str?.trim().length || 0), 0);
      const c = classificar(medirPagina(await pintarPagina(p, 360)), letras); if (c) votos[c]++;
      p.cleanup();
    } catch (e) { console.warn('Página ignorada na identificação', n, e); }
  }
  const total = votos.texto + votos.cor + votos.desenho;
  if (!total) return N > 8 ? 'caderno' : 'brochura';
  if (votos.texto >= total / 2) return N >= 250 ? 'classica' : N > 120 ? 'moderna' : 'brochura';
  const pref = await pdf.getViewerPreferences().catch(() => null);
  if (pref?.Direction === 'R2L') return 'manga';
  return votos.cor >= votos.desenho ? 'hq' : 'manga';
}

// Cor mais viva da capa, usada nos detalhes da lombada
export function corViva(canvas) {
  const c = document.createElement('canvas'); c.width = 40; c.height = 56; const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, 40, 56);
  const d = x.getImageData(0, 0, 40, 56).data, caixas = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]], max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max ? (max - min) / max : 0; if (sat < .35 || max < 90) continue;
    const k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5), q = caixas.get(k) || [0, 0, 0, 0, 0]; const peso = sat * sat; q[0] += r * peso; q[1] += g * peso; q[2] += b * peso; q[3] += peso; caixas.set(k, q);
  }
  const m = [...caixas.values()].sort((a, b) => b[3] - a[3])[0];
  return m ? '#' + [0, 1, 2].map(i => Math.round(m[i] / m[3]).toString(16).padStart(2, '0')).join('') : '#e23b2e';
}
