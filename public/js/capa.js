// Desenho da capa e da lombada em canvas; o resultado vira textura do livro 3D.
export const FONTES = {
  moderna: ['Moderna', '700', '"Figtree Variable",sans-serif', 1.08],
  hq: ['HQ', '400', 'Bangers,Impact,sans-serif', 1],
  cartaz: ['Cartaz', '400', 'Anton,Impact,sans-serif', 1.12],
  classica: ['Clássica', '700', 'Lora,Georgia,serif', 1.12],
  mao: ['À mão', '400', 'Kalam,cursive', 1.15],
};
export const ESTAMPAS = { liso: 'Lisa', moldura: 'Moldura', listras: 'Listras', bolinhas: 'Bolinhas', raios: 'Raios', faixa: 'Duas cores' };
export const EFEITOS = { nenhum: 'Nenhum', sombra: 'Sombra', contorno: 'Contorno', tarja: 'Tarja atrás' };
export const CORES_CAPA = ['#cc241d', '#d65d0e', '#d79921', '#98971a', '#689d6a', '#458588', '#b16286', '#d3869b', '#282828', '#ebdbb2'];

export const capaPadrao = (extra = {}) => ({
  base: 'pagina', cor: '#ef5b4c', cor2: '#ffd83d', estampa: 'liso', mostrarTexto: false, tarja: false, fonte: 'moderna', corTexto: '#ffffff',
  posicao: 'topo', tamanho: 100, zoom: 100, x: 50, y: 50, lombada: '#13213b', riscos: [], ...extra,
});

export const LOMBADAS = { classica: 'Clássica', moderna: 'Moderna', brochura: 'Brochura', hq: 'HQ', manga: 'Mangá', caderno: 'Caderno' };
export const tipoDe = l => l.capa.modelo && l.capa.modelo !== 'auto' ? l.capa.modelo : l.detectado || (l.paginas > 80 ? 'classica' : 'brochura');
export const ehDura = tipo => tipo === 'classica' || tipo === 'moderna';

// Completa livros guardados por versões anteriores
const ALTURAS = [14, 32, 50, 68, 86, 23, 41, 59, 77];
export const alturaLivre = n => ALTURAS[n % ALTURAS.length];
export function completar(l) {
  if (!l.capa.modelo) { // antes só havia capa dura ou brochura: respeita o que foi trocado à mão
    const t = l.capa.tipo, padrao = l.paginas > 80 ? 'dura' : 'brochura';
    l.capa.modelo = t && t !== padrao ? (t === 'dura' ? 'classica' : 'brochura') : 'auto'; delete l.capa.tipo;
  }
  const c = l.capa; // posição livre do título, do autor e do logo
  c.t ??= { x: .5, al: 'centro', ...{ topo: { y: .12, anc: 'topo' }, meio: { y: .5, anc: 'meio' }, base: { y: .88, anc: 'base' } }[c.posicao || 'topo'] };
  c.a ??= { x: null, y: null }; // sem posição própria, o autor acompanha o título
  c.mostrarAutor ??= c.mostrarTexto; c.autorLombada ??= true; c.autorTam ??= 100; c.autorCor ??= null;
  c.efeito ??= c.tarja ? 'tarja' : 'nenhum'; c.escurecer ??= 0; c.desfoque ??= 0; c.logo ??= { ver: false, x: .5, y: .3, w: .6 };
  l.marcadores.forEach((m, i) => { m.pos ??= alturaLivre(i); m.lado ??= 'lateral'; });
  return l;
}

export const claro = cor => {
  const n = parseInt(cor.slice(1), 16);
  return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 > 150;
};

function quebrar(ctx, texto, larg) {
  const linhas = [];
  let l = '';
  for (let p of texto.split(/\s+/)) {
    while (ctx.measureText(p).width > larg && p.length > 1) { // palavra maior que a capa
      let n = p.length; while (n > 1 && ctx.measureText(p.slice(0, n)).width > larg) n--;
      if (l) { linhas.push(l); l = ''; }
      linhas.push(p.slice(0, n)); p = p.slice(n);
    }
    const t = l ? l + ' ' + p : p;
    if (ctx.measureText(t).width > larg && l) { linhas.push(l); l = p; } else l = t;
  }
  if (l) linhas.push(l);
  return linhas;
}

function estampar(ctx, c, W, H) {
  ctx.fillStyle = c.cor; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ctx.strokeStyle = c.cor2;
  if (c.estampa === 'moldura') { ctx.lineWidth = W * .018; const m = W * .06; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m); ctx.lineWidth = W * .005; const k = W * .085; ctx.strokeRect(k, k, W - 2 * k, H - 2 * k); }
  if (c.estampa === 'listras') for (let y = H * .5; y < H; y += W * .11) ctx.fillRect(0, y, W, W * .05);
  if (c.estampa === 'bolinhas') for (let j = 0, p = W / 9; j * p < H + p; j++) for (let i = 0; i < 11; i++) { ctx.beginPath(); ctx.arc(i * p + (j % 2) * p / 2, j * p, p * .17, 0, 7); ctx.fill(); }
  if (c.estampa === 'raios') for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9, r = W + H, x = W / 2, y = H * .62; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); ctx.lineTo(x + r * Math.cos(a + .17), y + r * Math.sin(a + .17)); ctx.fill(); }
  if (c.estampa === 'faixa') { ctx.beginPath(); ctx.moveTo(0, H * .62); ctx.bezierCurveTo(W * .35, H * .48, W * .6, H * .78, W, H * .6); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill(); }
}

// Calcula onde cai cada camada (logo, título, autor); serve para desenhar e para clicar
function calcular(ctx, livro, W, H, logo, pecas) {
  const c = livro.capa, saida = [], [, peso, familia, alt] = FONTES[c.fonte] || FONTES.moderna, comTitulo = c.mostrarTexto && livro.titulo, comAutor = c.mostrarAutor && livro.autor;
  if (pecas && c.base === 'arte') for (const [i, p] of (c.pecas || []).entries()) if (p.ver) { const w = p.w * W, a = w * p.r[3] / p.r[2]; saida.push({ k: 'p' + i, x: p.x * W - w / 2, y: p.y * H - a / 2, w, h: a, r: p.r }); }
  if (logo && c.logo.ver) { const w = c.logo.w * W, a = w * logo.height / logo.width; saida.push({ k: 'logo', x: c.logo.x * W - w / 2, y: c.logo.y * H - a / 2, w, h: a }); }
  let t = 0, linhas = [], lt = 0, ht = 0, ta = 0, la = 0;
  if (comTitulo) {
    const util = W * Math.min(c.t.al === 'centro' ? .94 : .86, .78 * Math.max(1, c.tamanho / 100)); t = W * .13 * c.tamanho / 100;
    ctx.font = `${peso} 100px ${familia}`; t = Math.min(t, 100 * util / Math.max(...livro.titulo.split(/\s+/).map(p => ctx.measureText(p).width), 1)); // palavra nunca é cortada
    for (;;) { ctx.font = `${peso} ${t}px ${familia}`; linhas = quebrar(ctx, livro.titulo, util + 1); if (linhas.length * t * alt <= H * .85 || t < W * .02) break; t *= .93; }
    lt = Math.max(...linhas.map(l => ctx.measureText(l).width)); ht = linhas.length * t * alt;
  }
  if (comAutor) { ta = (comTitulo ? Math.max(W * .045, Math.min(t * .36, W * .07)) : W * .055) * c.autorTam / 100; ctx.font = `500 100px "Figtree Variable",sans-serif`; const m = ctx.measureText(livro.autor).width / 100; ta = Math.min(ta, W * .9 / m); la = m * ta; }
  const junto = comAutor && c.a.y == null, vao = junto && comTitulo ? ta * .55 : 0, total = ht + (junto ? vao + ta * 1.15 : 0);
  const topo = (q, a) => q.y * H - (q.anc === 'topo' ? 0 : q.anc === 'meio' ? a / 2 : a), esq = (q, w) => q.x * W - (q.al === 'esq' ? 0 : q.al === 'dir' ? w : w / 2), y0 = topo(c.t, total);
  if (comTitulo) saida.push({ k: 'titulo', x: esq(c.t, lt), y: y0, w: lt, h: ht, ax: c.t.x * W, al: c.t.al, t, passo: t * alt, linhas, fonte: `${peso} ${t}px ${familia}`, cor: c.corTexto, fim: y0 + total });
  if (comAutor) { const q = junto ? c.t : c.a; saida.push({ k: 'autor', x: esq(q, la), y: junto ? y0 + ht + vao : topo(q, ta * 1.15), w: la, h: ta * 1.15, ax: q.x * W, al: q.al, t: ta, passo: ta * 1.15, linhas: [livro.autor], fonte: `500 ${ta}px "Figtree Variable",sans-serif`, cor: c.autorCor || c.corTexto, junto }); }
  return saida;
}
const regua = document.createElement('canvas').getContext('2d');
export const medirCamadas = (livro, logo, pecas) => calcular(regua, livro, 1000, 1000 / livro.proporcao, logo, pecas);

export function desenharCapa(canvas, livro, img, larg, { logo = null, pecas = null, edicao = null } = {}) {
  const c = livro.capa, W = canvas.width = larg, H = canvas.height = Math.round(larg / livro.proporcao), ctx = canvas.getContext('2d');
  if (c.base !== 'cor' && img) {
    ctx.fillStyle = c.cor; ctx.fillRect(0, 0, W, H);
    const e = Math.max(W / img.width, H / img.height) * c.zoom / 100, w = img.width * e, a = img.height * e, x = (W - w) * c.x / 100, y = (H - a) * c.y / 100, d = c.desfoque / 100 * W * .035;
    ctx.imageSmoothingQuality = 'high';
    if (d > .3) { ctx.filter = `blur(${d}px)`; ctx.drawImage(img, x - d * 2, y - d * 2, w + d * 4, a + d * 4); ctx.filter = 'none'; } else ctx.drawImage(img, x, y, w, a);
  } else estampar(ctx, c, W, H);
  if (c.escurecer) { // mais forte do lado do título, para a letra aparecer
    const f = c.escurecer / 100, g = ctx.createLinearGradient(0, 0, 0, H), baixo = c.t.y > .6, cima = c.t.y < .4;
    g.addColorStop(0, `rgba(0,0,0,${cima ? f : baixo ? f * .15 : f})`); g.addColorStop(.5, `rgba(0,0,0,${cima || baixo ? f * .4 : f})`); g.addColorStop(1, `rgba(0,0,0,${baixo ? Math.min(1, f * 1.4) : cima ? f * .15 : f})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const camadas = calcular(ctx, livro, W, H, logo, pecas), titulo = camadas.find(k => k.k === 'titulo');
  if (titulo && c.efeito === 'tarja') { ctx.fillStyle = c.cor; ctx.fillRect(0, titulo.y - W * .05, W, titulo.fim - titulo.y + W * .1); }
  for (const k of camadas) {
    if (k.r) { ctx.drawImage(pecas, ...k.r, k.x, k.y, k.w, k.h); continue; }
    if (k.k === 'logo') { ctx.drawImage(logo, k.x, k.y, k.w, k.h); continue; }
    ctx.save(); ctx.font = k.fonte; ctx.textBaseline = 'top'; ctx.textAlign = { esq: 'left', dir: 'right' }[k.al] || 'center'; ctx.lineJoin = 'round';
    if (c.efeito === 'sombra') { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = W * .025; ctx.shadowOffsetY = W * .006; }
    k.linhas.forEach((l, i) => {
      const y = k.y + i * k.passo + k.t * .04;
      if (c.efeito === 'contorno') { ctx.strokeStyle = claro(k.cor) ? '#17120f' : '#ffffff'; ctx.lineWidth = k.t * .16; ctx.strokeText(l, k.ax, y); }
      ctx.fillStyle = k.cor; ctx.fillText(l, k.ax, y);
    });
    ctx.restore();
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const r of c.riscos) { ctx.strokeStyle = r.c; ctx.lineWidth = r.l * W / 1000; tracar(ctx, r.p, W / 1000); }
  const vinco = ehDura(tipoDe(livro)) ? [[.018, 0], [.036, .5], [.05, .22], [.062, -.22], [.085, 0]] : [[0, .18], [.02, 0], [.045, 0], [.052, .22], [.06, 0]];
  const g = ctx.createLinearGradient(0, 0, W * .1, 0); // vinco onde a capa dobra
  for (const [p, a] of vinco) g.addColorStop(p * 10, a < 0 ? `rgba(255,255,255,${-a})` : `rgba(0,0,0,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W * .1, H);
  if (edicao) contornar(ctx, camadas, edicao, W, H);
}
function contornar(ctx, camadas, { sel, sobre, guias = [] }, W, H) { // só aparece durante a edição
  const e = W / 1000, m = 14 * e;
  ctx.lineWidth = 3 * e; ctx.strokeStyle = '#b58fc6';
  for (const [d, v] of guias) { ctx.beginPath(); d === 'v' ? (ctx.moveTo(v * e, 0), ctx.lineTo(v * e, H)) : (ctx.moveTo(0, v * e), ctx.lineTo(W, v * e)); ctx.stroke(); }
  for (const k of camadas) {
    if (k.k !== sel && k.k !== sobre) continue;
    const x = k.x - m, y = k.y - m, w = k.w + 2 * m, h = k.h + 2 * m;
    ctx.setLineDash(k.k === sel ? [] : [14 * e, 10 * e]); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 7 * e; ctx.strokeRect(x, y, w, h); ctx.strokeStyle = '#b58fc6'; ctx.lineWidth = 3.500 * e; ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (k.k === sel) for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.arc(a, b, 15 * e, 0, 7); ctx.fillStyle = '#b58fc6'; ctx.fill(); ctx.strokeStyle = '#1b1411'; ctx.lineWidth = 3 * e; ctx.stroke(); }
  }
}

export function tracar(ctx, p, e) {
  ctx.beginPath(); ctx.moveTo(p[0] * e, p[1] * e);
  if (p.length === 2) ctx.lineTo(p[0] * e + .01, p[1] * e);
  for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i] * e, p[i + 1] * e, (p[i] + p[i + 2]) / 2 * e, (p[i + 1] + p[i + 3]) / 2 * e);
  if (p.length > 2) ctx.lineTo(p.at(-2) * e, p.at(-1) * e);
  ctx.stroke();
}

// Cor viva da capa, desde que apareça sobre a cor da lombada
export function corDetalhe(l) {
  const n = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), dist = (a, b) => Math.hypot(...n(a).map((v, i) => v - n(b)[i]));
  return [l.acento || '#e23b2e', '#ffd23f', '#17120f'].find(c => dist(c, l.capa.lombada) > 130) || '#ffd23f';
}

// Separa o número do volume: "Akira Vol. 3" vira ["Akira", "3"]
export function separarVolume(titulo) {
  const m = /[\s,\-–(]*(?:\b(?:volume|vol|v|edi[cç][aã]o|ed|n[uú]mero|n|tomo|cap[ií]tulo|cap)\b[.ºo°]?\s*|#\s*)(\d{1,4})\)?/i.exec(titulo) || /[\s\-–]+(\d{1,3})\s*$/.exec(titulo);
  if (!m) return [titulo, ''];
  const resto = (titulo.slice(0, m.index) + titulo.slice(m.index + m[0].length)).trim();
  return resto ? [resto, String(Number(m[1]))] : [titulo, ''];
}

// Todas seguem a mesma linguagem: cor chapada, título e autor. O tipo muda só a disposição.
export function desenharLombada(canvas, livro, espessura, altura, tipo = tipoDe(livro), H = 1400) {
  const W = canvas.width = Math.max(16, Math.round(H * espessura / altura)), ctx = canvas.getContext('2d'), c = livro.capa; canvas.height = H;
  const base = c.lombada, contraste = cor => claro(cor) ? '#1b1411' : '#ffffff', viva = c.destaque || corDetalhe(livro), tinta = contraste(base);
  const [, peso, familia] = FONTES[c.fonte] || FONTES.moderna, ui = '"Figtree Variable",sans-serif', ouro = c.destaque || (claro(base) ? '#8a6420' : '#e0b765');
  const ret = (cor, y, a) => { ctx.fillStyle = cor; ctx.fillRect(0, H * y, W, H * a); };
  const caber = (linhas, fonte, t, vao) => { ctx.font = `${fonte[0]} 100px ${fonte[1]}`; return Math.min(t, 100 * vao / Math.max(...linhas.map(l => ctx.measureText(l).width))); };
  const escrever = (linhas, y, t, cor, fonte, alinhar) => { // deitado, lido de cima para baixo
    ctx.save(); ctx.translate(W / 2, H * y); ctx.rotate(Math.PI / 2); ctx.textAlign = alinhar; ctx.textBaseline = 'middle'; ctx.font = `${fonte[0]} ${t}px ${fonte[1]}`; ctx.fillStyle = cor;
    linhas.forEach((l, i) => ctx.fillText(l, 0, t * .04 + (i - (linhas.length - 1) / 2) * t * 1.08)); ctx.restore();
  };
  // Título ocupa de uma a três linhas, o que ficar maior; o autor nunca passa do tamanho do título
  function textos(titulo, y0, y1, autorAntes = false) {
    const autor = c.autorLombada === false ? '' : livro.autor;
    const ft = [peso, familia], fa = ['500', ui], parte = autor ? .27 : 0, vao = H * (y1 - y0), vt = vao * (1 - parte) - (parte ? H * .025 : 0), p = titulo.split(/\s+/);
    let linhas = [titulo], t = caber(linhas, ft, Math.min(W * .56, H * .075), vt);
    const testar = (l, max) => { const x = caber(l, ft, Math.min(W * max, H * .06), vt); if (x > t * 1.08) { t = x; linhas = l; } };
    for (let k = 1; k < p.length; k++) {
      testar([p.slice(0, k).join(' '), p.slice(k).join(' ')], .32);
      if (titulo.length > 24) for (let m = k + 1; m < p.length; m++) testar([p.slice(0, k).join(' '), p.slice(k, m).join(' '), p.slice(m).join(' ')], .2);
    }
    const ta = parte ? Math.min(caber([autor], fa, W * .36, vao * parte), t * .92) : 0;
    if (!parte) escrever(linhas, (y0 + y1) / 2, t, tinta, ft, 'center');
    else if (autorAntes) { escrever([autor], y0, ta, tinta, fa, 'left'); escrever(linhas, y1, t, tinta, ft, 'right'); }
    else { escrever(linhas, y0, t, tinta, ft, 'left'); escrever([autor], y1, ta, tinta, fa, 'right'); }
  }
  const numero = (txt, y, t, cor) => { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 100px ${ui}`; t = Math.min(t, 100 * W * .7 / ctx.measureText(txt).width); ctx.font = `700 ${t}px ${ui}`; ctx.fillStyle = cor; ctx.fillText(txt, W / 2, H * y + t * .04); };
  const [nome, vol] = tipo === 'hq' || tipo === 'manga' ? separarVolume(livro.titulo) : [livro.titulo, ''];

  ret(base, 0, 1);
  if (tipo === 'classica') { for (const y of [.1, .16, .84, .9]) ret(ouro, y - .0045, .009); textos(nome, .205, .795); }
  else if (tipo === 'moderna') { ret(viva, .9, .1); ret(tinta, .045, .003); textos(nome, .075, .865, true); }
  else if (tipo === 'hq') { const a = vol ? Math.max(.06, Math.min(.1, W / H)) : .035; ret(viva, 0, a); if (vol) numero(vol, a / 2, W * .56, contraste(viva)); textos(nome, a + .045, .95); }
  else if (tipo === 'manga') { if (vol) { numero(vol, .06, W * .5, tinta); ret(tinta, .105, .0025); } textos(nome, vol ? .135 : .06, .94); }
  else if (tipo === 'caderno') textos(nome, .3, .7);
  else textos(nome, .06, .94);
}
