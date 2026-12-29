// Calendário de leitura: contas e caminho da cobrinha. Usado na tela e no servidor, que desenha o README do repositório.
export const SEMANAS = 53, DIAS = 7, CORES = ['#32302f', '#3d5240', '#557a58', '#6fa56d', '#8ec07c'];
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const diaDe = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const nivel = n => !(n > 0) ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4;
export const paginas = n => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'página' : 'páginas'}`;

export function montarDias(leituras, hoje = new Date()) { // uma coluna por semana; -1 é dia que ainda não chegou
  const fim = diaDe(hoje);
  return Array.from({ length: SEMANAS * DIAS }, (_, i) => { const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - hoje.getDay() - (SEMANAS - 1) * 7 + i), k = diaDe(d); return { d, n: k > fim ? -1 : leituras[k] || 0 }; });
}
export function resumo(dias) {
  const total = dias.reduce((s, c) => s + Math.max(0, c.n), 0); let seguidos = 0;
  for (let i = dias.findLastIndex(c => c.n >= 0), hoje = true; i >= 0; i--, hoje = false) { if (dias[i].n > 0) seguidos++; else if (!hoje) break; }
  return `${paginas(total)} no último ano${seguidos > 1 ? `, ${seguidos} dias seguidos` : ''}`;
}
export const rotulos = dias => { const r = []; let mes = -1; for (let s = 0; s < SEMANAS; s++) { const m = dias[s * DIAS].d.getMonth(); if (m === mes) continue; mes = m; const curto = !s && [1, 2].some(k => dias[k * DIAS].d.getMonth() !== m); if (!curto && s < SEMANAS - 1) r.push([s, MESES[m]]); } return r; };

const em = (x, y) => x * DIAS + y;
export const livre = (corpo, a, b) => a >= 0 && b >= 0 && a < SEMANAS && b < DIAS && !corpo.some((c, i) => i < corpo.length - 1 && c[0] === a && c[1] === b);
export function procurar(corpo, dir, alvo) { // direção do caminho mais curto até um quadrado que sirva
  const casa = em(...corpo[0]), de = new Map([[casa, -1]]), f = [corpo[0]];
  for (let i = 0; i < f.length; i++) {
    const [a, b] = f[i], k = em(a, b);
    if (i && alvo(k)) { let c = k; while (de.get(c) !== casa) c = de.get(c); return [Math.floor(c / DIAS) - corpo[0][0], c % DIAS - corpo[0][1]]; }
    for (const [u, v] of [dir, [1, 0], [0, 1], [-1, 0], [0, -1]]) { const p = a + u, q = b + v, z = em(p, q); if (!de.has(z) && livre(corpo, p, q)) { de.set(z, k); f.push([p, q]); } }
  }
  return [dir, [0, 1], [1, 0], [0, -1], [-1, 0]].find(([u, v]) => livre(corpo, corpo[0][0] + u, corpo[0][1] + v));
}

// Desenho animado para o README: o GitHub mostra SVG com animação em CSS
export function desenharSvg(leituras, hoje = new Date()) {
  const dias = montarDias(leituras, hoje), L = 11, P = 14, X = 48, Y = 36, W = X + SEMANAS * P + 14, H = Y + DIAS * P + 40, TAM = 6, PASSO = .1;
  const falta = new Set(dias.flatMap((c, i) => c.n > 0 ? [i] : [])), comeu = new Map(), rota = [[0, 0]]; let corpo = Array.from({ length: TAM }, () => [0, 0]), dir = [1, 0];
  const anda = alvo => { const n = procurar(corpo, dir, alvo); if (!n) return false; dir = n; const c = [corpo[0][0] + n[0], corpo[0][1] + n[1]]; corpo = [c, ...corpo.slice(0, TAM - 1)]; rota.push(c); return true; };
  const come = () => { const k = em(...corpo[0]); if (falta.delete(k)) comeu.set(k, rota.length - 1); }; come();
  while (falta.size && rota.length < 3000 && anda(k => falta.has(k))) come();
  while (em(...corpo[0]) && rota.length < 3400 && anda(k => k === 0)); // volta para o começo, e a animação emenda
  const N = rota.length - 1, T = (N * PASSO).toFixed(1), pc = i => +(i / N * 100).toFixed(3); let css = '', q = '';
  dias.forEach((c, i) => { if (c.n < 0) return; const k = comeu.get(i), x = X + Math.floor(i / DIAS) * P, y = Y + i % DIAS * P, cor = CORES[nivel(c.n)];
    q += `<rect x="${x}" y="${y}" width="${L}" height="${L}" rx="2.5" fill="${cor}"${k !== undefined && N ? ` class="d" style="animation-name:d${i}"` : ''}/>`;
    if (k !== undefined && N) css += `@keyframes d${i}{0%,${pc(k)}%{fill:${cor}}${Math.min(98.5, pc(k) + .01)}%,98.6%{fill:${CORES[0]}}100%{fill:${cor}}}`; });
  if (N > 0 && comeu.size) {
    css += `.d,.c{animation:${T}s linear infinite}@keyframes c{${rota.map((c, i) => { const a = rota[i - 1], b = rota[i + 1]; return a && b && b[0] - c[0] === c[0] - a[0] && b[1] - c[1] === c[1] - a[1] ? '' : `${pc(i)}%{transform:translate(${c[0] * P}px,${c[1] * P}px)}`; }).join('')}}@media(prefers-reduced-motion:reduce){.d,.c{animation:none}.c{display:none}}`;
    for (let i = TAM - 1; i >= 0; i--) { const l = i ? L + 1 - i * .7 : L + 3; q += `<rect class="c" x="${(X + (L - l) / 2).toFixed(2)}" y="${(Y + (L - l) / 2).toFixed(2)}" width="${l}" height="${l}" rx="4" fill="${i ? '#b58fc6' : '#d3b3e0'}" style="animation-name:c;animation-delay:${(i * PASSO - N * PASSO).toFixed(2)}s"/>`; }
  }
  const t = (x, y, s, e = '') => `<text x="${x}" y="${y}"${e}>${s}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Calendário de leitura: ${resumo(dias)}"><style>text{font:11px -apple-system,"Segoe UI",sans-serif;fill:#bdae93}${css}</style><rect width="${W}" height="${H}" rx="12" fill="#1d2021"/>${rotulos(dias).map(([s, m]) => t(X + s * P, 25, m)).join('')}${[[1, 'seg'], [3, 'qua'], [5, 'sex']].map(([i, n]) => t(14, Y + i * P + 9, n)).join('')}${q}${t(14, H - 15, resumo(dias))}${t(W - 152, H - 15, 'Menos')}${CORES.map((c, i) => `<rect x="${W - 112 + i * 14}" y="${H - 25}" width="11" height="11" rx="2.5" fill="${c}"/>`).join('')}${t(W - 38, H - 15, 'Mais')}</svg>\n`;
}
