// Separa uma capa pronta em arte, título, autor e outros textos. Roda inteiro neste computador.
import * as ort from '/lib/onnxruntime-web/dist/ort.wasm.min.mjs';

const LIB = new URL('/lib/', location.href).href, MODELOS = LIB + '@gutenye/ocr-models/assets/';
ort.env.wasm.wasmPaths = LIB + 'onnxruntime-web/dist/'; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
let motores;
const carregar = () => motores ||= Promise.all([
  ort.InferenceSession.create(MODELOS + 'ch_PP-OCRv4_det_infer.onnx'), ort.InferenceSession.create(MODELOS + 'ch_PP-OCRv4_rec_infer.onnx'),
  fetch(MODELOS + 'ppocr_keys_v1.txt').then(r => r.text()).then(t => ['', ...t.split(/\r?\n/).filter((l, i, a) => l || i < a.length - 1), ' ']),
]).catch(e => { motores = null; throw e; });
const tela = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return [c, c.getContext('2d', { willReadFrequently: true })]; };

function tensor(fonte, [sx, sy, sw, sh], w, h, media, desvio) {
  const [, x] = tela(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(fonte, sx, sy, sw, sh, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, n = w * h, f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) f[c * n + i] = (d[i * 4 + 2 - c] / 255 - media[c]) / desvio[c]; // o modelo espera BGR
  return new ort.Tensor('float32', f, [1, 3, h, w]);
}

// ---------- Onde há texto ----------
async function acharLinhas(img, det) {
  const e = 960 / Math.max(img.width, img.height), W = Math.max(32, Math.round(img.width * e / 32) * 32), H = Math.max(32, Math.round(img.height * e / 32) * 32);
  const saida = (await det.run({ [det.inputNames[0]]: tensor(img, [0, 0, img.width, img.height], W, H, [.485, .456, .406], [.229, .224, .225]) }))[det.outputNames[0]].data;
  const visto = new Uint8Array(W * H), linhas = [], pilha = [];
  for (let s = 0; s < W * H; s++) {
    if (visto[s] || saida[s] < .3) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0, soma = 0; pilha.push(s); visto[s] = 1;
    while (pilha.length) {
      const p = pilha.pop(), x = p % W, y = p / W | 0; n++; soma += saida[p]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < W - 1], [p - W, y > 0], [p + W, y < H - 1]]) if (ok && !visto[q] && saida[q] >= .3) { visto[q] = 1; pilha.push(q); }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (n < 24 || h < 5 || soma / n < .55) continue;
    const d = w * h * 1.6 / (2 * (w + h)), fx = img.width / W, fy = img.height / H, bx = Math.max(0, (x0 - d) * fx), by = Math.max(0, (y0 - d) * fy); // o detector marca só o miolo das letras
    linhas.push({ x: bx, y: by, w: Math.min(img.width, (x1 + 1 + d) * fx) - bx, h: Math.min(img.height, (y1 + 1 + d) * fy) - by });
  }
  return linhas;
}
async function ler(img, l, rec, letras) {
  if (l.h > l.w * 2) { // texto em pé: tenta virado para cada lado
    const v = [];
    for (const g of [1, -1]) { const [c, x] = tela(Math.round(l.h), Math.round(l.w)); x.translate(c.width / 2, c.height / 2); x.rotate(-g * Math.PI / 2); x.drawImage(img, l.x, l.y, l.w, l.h, -l.w / 2, -l.h / 2, l.w, l.h); v.push(await ler(c, { x: 0, y: 0, w: c.width, h: c.height }, rec, letras)); }
    return { ...v.sort((a, b) => b.conf - a.conf)[0], vertical: true };
  }
  const w = Math.min(1600, Math.max(48, Math.round(48 * l.w / l.h / 8) * 8)), t = tensor(img, [l.x, l.y, l.w, l.h], w, 48, [.5, .5, .5], [.5, .5, .5]);
  const o = (await rec.run({ [rec.inputNames[0]]: t }))[rec.outputNames[0]], [, T, C] = o.dims; let txt = '', antes = 0, conf = 0, n = 0;
  for (let i = 0; i < T; i++) { let m = 0, v = -1; for (let c = 0; c < C; c++) if (o.data[i * C + c] > v) { v = o.data[i * C + c]; m = c; } if (m && m !== antes) { txt += letras[m] ?? ''; conf += v; n++; } antes = m; }
  return { texto: txt.trim(), conf: n ? conf / n : 0 };
}

// ---------- Quem é título, quem é autor ----------
const limpo = s => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function parecido(trecho, alvo) { // quanto do trecho lido aparece no alvo, tolerando letra trocada
  const a = limpo(trecho), b = limpo(alvo); if (a.length < 2 || b.length < 2) return 0;
  if ((alvo || '').split(/\s+/).some(p => limpo(p) === a)) return .9; if (b.includes(a)) return a.length > 2 ? 1 : .5;
  const pares = s => { const r = new Map(); for (let i = 0; i < s.length - 1; i++) r.set(s.slice(i, i + 2), (r.get(s.slice(i, i + 2)) || 0) + 1); return r; }, pb = pares(b); let c = 0;
  for (const [k, n] of pares(a)) c += Math.min(n, pb.get(k) || 0); return c / (a.length - 1);
}
function agrupar(linhas, livro) {
  for (const l of linhas) { const t = parecido(l.texto, livro.titulo), a = parecido(l.texto, livro.autor); l.papel = Math.max(t, a) >= .6 ? (a > t ? 'autor' : 'titulo') : 'texto'; }
  const grupos = [];
  for (const l of [...linhas].sort((a, b) => a.y - b.y)) { // junta linhas vizinhas do mesmo papel e tamanho próximo
    const g = grupos.find(g => g.papel === l.papel && g.linhas.some(m => {
      const vao = Math.max(l.y, m.y) - Math.min(l.y + l.h, m.y + m.h), lado = Math.max(l.x, m.x) - Math.min(l.x + l.w, m.x + m.w), r = Math.max(l.h, m.h) / Math.min(l.h, m.h), menor = Math.min(l.h, m.h);
      if (l.vertical || m.vertical) return !!l.vertical && !!m.vertical && lado < 0 && vao < Math.max(l.w, m.w) * 2.5 && Math.max(l.w, m.w) < Math.min(l.w, m.w) * 1.8;
      return (l.papel === 'titulo' || r < 1.8) && (vao < menor * .7 && lado < 0 || vao < -menor * .4 && lado < menor * 1.5);
    }));
    g ? g.linhas.push(l) : grupos.push({ papel: l.papel, linhas: [l] });
  }
  const area = g => g.linhas.reduce((s, l) => s + l.w * l.h, 0), alt = g => Math.max(...g.linhas.map(l => Math.min(l.w, l.h)));
  if (!grupos.some(g => g.papel === 'titulo')) { const g = grupos.filter(g => g.papel === 'texto').sort((a, b) => area(b) - area(a))[0]; if (g) g.papel = 'titulo'; } // sem nome conhecido: o maior texto é o título
  if (!grupos.some(g => g.papel === 'autor')) { // parece nome de gente: duas a quatro palavras, sem número
    const g = grupos.filter(g => g.papel === 'texto' && g.linhas.length < 3 && /^[^\d]{4,40}$/.test(g.linhas.map(l => l.texto).join(' ')) && g.linhas.map(l => l.texto).join(' ').split(/[\s.]+/).filter(p => p.length > 1).length >= 2).sort((a, b) => alt(b) - alt(a))[0]; if (g) g.papel = 'autor';
  }
  return grupos;
}

// ---------- Arte sem o texto ----------
function preencher(d, W, H, mascara) { // reconstrói o que está sob a máscara a partir da vizinhança, do grosso para o fino
  const niveis = [{ W, H, c: new Float32Array(W * H * 3), p: new Float32Array(W * H) }];
  for (let i = 0; i < W * H; i++) if (!mascara[i]) { niveis[0].p[i] = 1; for (let k = 0; k < 3; k++) niveis[0].c[i * 3 + k] = d[i * 4 + k]; }
  while (Math.min(niveis.at(-1).W, niveis.at(-1).H) > 2) {
    const a = niveis.at(-1), w = Math.ceil(a.W / 2), h = Math.ceil(a.H / 2), b = { W: w, H: h, c: new Float32Array(w * h * 3), p: new Float32Array(w * h) };
    for (let y = 0; y < a.H; y++) for (let x = 0; x < a.W; x++) { const i = y * a.W + x, j = (y >> 1) * w + (x >> 1), p = a.p[i]; if (!p) continue; b.p[j] += p; for (let k = 0; k < 3; k++) b.c[j * 3 + k] += a.c[i * 3 + k] * p; }
    for (let j = 0; j < w * h; j++) if (b.p[j]) { for (let k = 0; k < 3; k++) b.c[j * 3 + k] /= b.p[j]; b.p[j] = 1; }
    niveis.push(b);
  }
  for (let n = niveis.length - 2; n >= 0; n--) {
    const a = niveis[n], b = niveis[n + 1], falta = [];
    for (let y = 0; y < a.H; y++) for (let x = 0; x < a.W; x++) {
      const i = y * a.W + x; if (a.p[i]) continue; falta.push(i);
      const fx = Math.min(b.W - 1, Math.max(0, x / 2 - .25)), fy = Math.min(b.H - 1, Math.max(0, y / 2 - .25)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(b.W - 1, x0 + 1), y1 = Math.min(b.H - 1, y0 + 1), u = fx - x0, v = fy - y0;
      for (let k = 0; k < 3; k++) a.c[i * 3 + k] = (b.c[(y0 * b.W + x0) * 3 + k] * (1 - u) + b.c[(y0 * b.W + x1) * 3 + k] * u) * (1 - v) + (b.c[(y1 * b.W + x0) * 3 + k] * (1 - u) + b.c[(y1 * b.W + x1) * 3 + k] * u) * v;
    }
    for (let it = 0; it < 24; it++) for (const i of falta) { const x = i % a.W, y = i / a.W | 0, l = x ? i - 1 : i, r = x < a.W - 1 ? i + 1 : i, t = y ? i - a.W : i, q = y < a.H - 1 ? i + a.W : i; for (let k = 0; k < 3; k++) a.c[i * 3 + k] = (a.c[l * 3 + k] + a.c[r * 3 + k] + a.c[t * 3 + k] + a.c[q * 3 + k]) / 4; }
  }
  return niveis[0].c;
}
const dist = (d, i, c, j) => Math.hypot(d[i * 4] - c[j * 3], d[i * 4 + 1] - c[j * 3 + 1], d[i * 4 + 2] - c[j * 3 + 2]);
function limiar(v) { // Otsu: separa letra de fundo
  const h = new Float64Array(64), max = Math.max(...v.filter((_, i) => i % 7 === 0), 1); for (const x of v) h[Math.min(63, x / max * 63 | 0)]++;
  let tot = v.length, soma = 0, sb = 0, nb = 0, melhor = 0, t = 0; h.forEach((n, i) => { soma += i * n; });
  for (let i = 0; i < 64; i++) { nb += h[i]; if (!nb || nb === tot) continue; sb += i * h[i]; const q = nb * (tot - nb) * (sb / nb - (soma - sb) / (tot - nb)) ** 2; if (q > melhor) { melhor = q; t = i; } }
  return (t + .5) / 63 * max;
}
function engrossar(m, W, H, r) { // dilatação separável
  const a = new Uint8Array(W * H), b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0, f = -1; x < W; x++) { if (m[y * W + x]) for (let k = Math.max(f + 1, x - r); k <= Math.min(W - 1, x + r); k++) { a[y * W + k] = 1; f = k; } }
  for (let x = 0; x < W; x++) for (let y = 0, f = -1; y < H; y++) { if (a[y * W + x]) for (let k = Math.max(f + 1, y - r); k <= Math.min(H - 1, y + r); k++) { b[k * W + x] = 1; f = k; } }
  return b;
}

export async function separar(fonte, livro, progresso = () => {}) {
  progresso('Preparando o identificador…');
  const [det, rec, letras] = await carregar();
  const e = Math.min(1, 1400 / Math.max(fonte.width, fonte.height)), [img, ctx] = tela(Math.round(fonte.width * e), Math.round(fonte.height * e)), { width: W, height: H } = img;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(fonte, 0, 0, W, H);
  progresso('Procurando título e autor…'); await new Promise(r => setTimeout(r));
  const linhas = [];
  for (const l of await acharLinhas(img, det)) { const r = await ler(img, l, rec, letras); if (r.texto && r.conf > .45) linhas.push({ ...l, ...r }); }
  const grupos = agrupar(linhas, livro); if (!grupos.length) return null;
  progresso('Separando a arte…'); await new Promise(r => setTimeout(r));
  const dados = ctx.getImageData(0, 0, W, H), d = dados.data, caixas = new Uint8Array(W * H);
  // Folga maior nas pontas da linha: o detector às vezes corta a primeira letra
  const lim = l => { const m = Math.min(l.w, l.h), f = Math.max(3, m * .06), p = m * .35, px = l.vertical ? f : p, py = l.vertical ? p : f; return [Math.max(0, l.x - px | 0), Math.max(0, l.y - py | 0), Math.min(W, l.x + l.w + px | 0), Math.min(H, l.y + l.h + py | 0)]; };
  for (const l of linhas) { const [x0, y0, x1, y1] = lim(l); for (let y = y0; y < y1; y++) caixas.fill(1, y * W + x0, y * W + x1); }
  // Cor mais comum na borda da caixa: é o fundo (no miolo, letra grossa pode ocupar mais que o fundo)
  const corComum = (x0, y0, x1, y1) => {
    const m = new Map(); let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (y > y0 + 1 && y < y1 - 2 && x > x0 + 1 && x < x1 - 2) continue; n++; const i = (y * W + x) * 4, k = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5), q = m.get(k) || [0, 0, 0, 0]; q[0] += d[i]; q[1] += d[i + 1]; q[2] += d[i + 2]; q[3]++; m.set(k, q); }
    const q = [...m.values()].sort((a, b) => b[3] - a[3])[0]; return q[3] > n * .4 ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : null;
  };
  // 1ª passada: fundo aproximado, para descobrir quais pontos são letra; 2ª: reconstrói só embaixo das letras
  const bruto = preencher(d, W, H, caixas), letra = new Uint8Array(W * H);
  for (const l of linhas) {
    const [x0, y0, x1, y1] = lim(l), v = [], cc = corComum(x0, y0, x1, y1);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; v.push(Math.min(dist(d, i, bruto, i), cc ? dist(d, i, cc, 0) : 1e9)); }
    const t = Math.max(20, limiar(v) * .55), m = new Uint8Array((x1 - x0) * (y1 - y0)); v.forEach((q, i) => { if (q > t) m[i] = 1; });
    // Na folga das pontas só conta o que tem a cor da letra; o resto é desenho (moldura, por exemplo)
    const lw = x1 - x0, fora = i => { const x = x0 + i % lw, y = y0 + (i / lw | 0); return x < l.x - 2 || x > l.x + l.w + 2 || y < l.y - 2 || y > l.y + l.h + 2; }, forte = v.map((q, i) => m[i] && !fora(i) ? q : 0).reduce((x, y) => Math.max(x, y), 0) * .7, cl = [0, 0, 0]; let nl = 0;
    m.forEach((on, i) => { if (on && !fora(i) && v[i] > forte) { const j = ((y0 + (i / lw | 0)) * W + x0 + i % lw) * 4; for (let k = 0; k < 3; k++) cl[k] += d[j + k]; nl++; } });
    if (nl) { for (let k = 0; k < 3; k++) cl[k] /= nl; m.forEach((on, i) => { if (on && fora(i) && dist(d, (y0 + (i / lw | 0)) * W + x0 + i % lw, cl, 0) > 55) m[i] = 0; }); }
    const g = engrossar(m, x1 - x0, y1 - y0, Math.max(3, Math.round(Math.min(l.w, l.h) * .07))); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (g[(y - y0) * (x1 - x0) + x - x0]) letra[y * W + x] = 1;
  }
  const limpoC = preencher(d, W, H, letra), [arte, ax] = tela(W, H), sa = ax.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) sa.data[i * 4 + k] = letra[i] ? limpoC[i * 3 + k] : d[i * 4 + k]; sa.data[i * 4 + 3] = 255; }
  ax.putImageData(sa, 0, 0);
  // Cada peça guarda só a diferença para o fundo: no lugar original, a soma é idêntica à capa
  const pecas = grupos.map(g => {
    const cs = g.linhas.map(lim), x0 = Math.min(...cs.map(c => c[0])), y0 = Math.min(...cs.map(c => c[1])), x1 = Math.max(...cs.map(c => c[2])), y1 = Math.max(...cs.map(c => c[3])), w = x1 - x0, h = y1 - y0, [c, x] = tela(w, h), s = x.createImageData(w, h);
    for (const [a, b, p, q] of cs) {
      const v = []; for (let y = b; y < q; y++) for (let X = a; X < p; X++) { const i = y * W + X; if (letra[i]) v.push(dist(d, i, limpoC, i)); } v.sort((m, n) => m - n); const cheio = Math.max(30, v[v.length * .8 | 0] * .75 || 30);
      for (let y = b; y < q; y++) for (let X = a; X < p; X++) {
        const i = y * W + X, j = ((y - y0) * w + X - x0) * 4; if (!letra[i]) continue;
        const al = Math.min(1, Math.max(0, (dist(d, i, limpoC, i) - 6) / (cheio - 6))); if (!al) continue;
        for (let k = 0; k < 3; k++) s.data[j + k] = Math.min(255, Math.max(0, (d[i * 4 + k] - (1 - al) * limpoC[i * 3 + k]) / al)); s.data[j + 3] = al * 255;
      }
    }
    x.putImageData(s, 0, 0);
    return { papel: g.papel, conf: Math.min(...g.linhas.map(l => l.conf)), tela: c, x: (x0 + w / 2) / W, y: (y0 + h / 2) / H, w: w / W, texto: g.linhas.sort((a, b) => a.y - b.y).map(l => l.texto).join(' ') };
  });
  return { arte, pecas };
}
