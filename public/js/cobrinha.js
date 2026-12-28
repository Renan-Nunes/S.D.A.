// Calendário de leitura (páginas terminadas por dia, como as contribuições do GitHub) com uma cobrinha que come os dias lidos.
import { h, semMovimento } from './dom.js';

const CORES = ['#32302f', '#3d5240', '#557a58', '#6fa56d', '#8ec07c'], COBRA = '#b58fc6', CAB = '#d3b3e0', LADO = 11, VAO = 3, P = LADO + VAO, ESQ = 34, TOPO = 20, SEMANAS = 53;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], DIRS = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
export const diaDe = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nivel = n => !n ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4, pags = n => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'página' : 'páginas'}`;

export function somarLeituras(livros) {
  const desde = new Date(); desde.setDate(desde.getDate() - 371); const corte = diaDe(desde), r = {};
  for (const l of livros) for (const [d, n] of Object.entries(l.leituras || {})) if (d >= corte) r[d] = (r[d] || 0) + n;
  return r;
}

export function calendario(leituras, vazio) {
  const hoje = new Date(), inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - hoje.getDay() - (SEMANAS - 1) * 7), W = SEMANAS, H = 7, fim = diaDe(hoje);
  const dias = Array.from({ length: W * H }, (_, i) => { const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i), k = diaDe(d); return { d, n: k > fim ? -1 : leituras[k] || 0 }; }); // coluna = semana
  const em = (x, y) => x * H + y, total = dias.reduce((s, c) => s + Math.max(0, c.n), 0);
  let seguidos = 0; for (let i = dias.findLastIndex(c => c.n >= 0), hj = true; i >= 0; i--, hj = false) { if (dias[i].n > 0) seguidos++; else if (!hj) break; }
  const larg = ESQ + W * P, alt = TOPO + H * P, dpr = Math.min(3, (devicePixelRatio || 1) * 1.3);
  const tela = h('canvas', { class: 'cal', width: larg * dpr, height: alt * dpr, tabIndex: -1, role: 'img', 'aria-label': `Calendário de leitura: ${pags(total)} no último ano` }), x = tela.getContext('2d');
  const placar = h('span', { role: 'status' }), botao = h('button', { type: 'button', class: 'bt linha', onclick: () => jogar() }, 'Jogar');
  const texto = () => jogando ? `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}. Setas ou WASD` : fimDeJogo || (total ? `${pags(total)} no último ano${seguidos > 1 ? `, ${seguidos} dias seguidos` : ''}` : vazio);
  let comida, corpo, dir = [1, 0], fila = [], cresce = 0, jogando = false, pontos = 0, fimDeJogo = '', ultimo = 0, quadro = 0, espera = 0, antes, extra = -1;

  function recomecar() { comida = dias.map(c => Math.max(0, c.n)); extra = -1; corpo = [[3, 3], [2, 3], [1, 3], [0, 3]]; antes = corpo.map(c => [...c]); dir = [1, 0]; fila = []; cresce = 0; }
  const livre = (a, b) => a >= 0 && b >= 0 && a < W && b < H && !corpo.some((c, i) => i < corpo.length - 1 && c[0] === a && c[1] === b);
  function soltarFruta() { const v = []; for (let i = 0; i < W * H; i++) if (livre(i / H | 0, i % H)) v.push(i); extra = v[Math.random() * v.length | 0] ?? -1; }
  function procurar() { // caminho mais curto até o próximo dia lido
    const de = new Map([[em(...corpo[0]), -1]]), f = [corpo[0]];
    for (let i = 0; i < f.length; i++) {
      const [a, b] = f[i], k = em(a, b);
      if (i && (comida[k] || k === extra)) { let c = k; while (de.get(c) !== em(...corpo[0])) c = de.get(c); return [(c / H | 0) - corpo[0][0], c % H - corpo[0][1]]; }
      for (const [u, v] of [dir, [1, 0], [0, 1], [-1, 0], [0, -1]]) { const p = a + u, q = b + v, z = em(p, q); if (livre(p, q) && !de.has(z)) { de.set(z, k); f.push([p, q]); } }
    }
    return [dir, [0, 1], [1, 0], [0, -1], [-1, 0]].find(([u, v]) => livre(corpo[0][0] + u, corpo[0][1] + v));
  }
  function andar() {
    antes = corpo.map(c => [...c]);
    if (jogando) { const n = fila.shift(); if (n && (n[0] !== -dir[0] || n[1] !== -dir[1])) dir = n; } else { const n = procurar(); if (!n) return recomecar(); dir = n; }
    const c = [(corpo[0][0] + dir[0] + W) % W, (corpo[0][1] + dir[1] + H) % H]; // no jogo, sai de um lado e volta do outro
    if (!livre(...c)) return perder();
    corpo.unshift(c); const k = em(...c);
    if (comida[k] || k === extra) { comida[k] = 0; if (k === extra) extra = -1; cresce++; pontos++; }
    if (cresce && corpo.length <= (jogando ? 200 : 14)) cresce--; else { corpo.pop(); cresce = 0; }
    if (!comida.some(Boolean) && extra < 0) { if (jogando || !total) soltarFruta(); else espera = performance.now() + 1500; } // acabou: os dias voltam e ela começa de novo
    placar.textContent = texto();
  }
  function jogar() { recomecar(); jogando = true; pontos = 0; fimDeJogo = ''; espera = 0; botao.textContent = 'Recomeçar'; placar.textContent = texto(); if (!comida.some(Boolean)) soltarFruta(); tela.focus({ focusVisible: false }); ultimo = performance.now(); ligar(); }
  function perder() {
    const recorde = Math.max(pontos, +localStorage.getItem('estante-cobrinha') || 0); localStorage.setItem('estante-cobrinha', recorde);
    fimDeJogo = `Fim: ${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}. Recorde: ${recorde}`; jogando = false; botao.textContent = 'Jogar'; placar.textContent = texto(); espera = performance.now() + 1800;
  }
  const quadrado = (a, b, cor, lado = LADO, r = 2.5) => { x.fillStyle = cor; x.beginPath(); x.roundRect(ESQ + a * P + (LADO - lado) / 2, TOPO + b * P + (LADO - lado) / 2, lado, lado, r); x.fill(); };
  function desenhar(t) {
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, larg, alt); x.fillStyle = '#bdae93'; x.font = '10.5px "Figtree Variable",sans-serif'; x.textBaseline = 'middle';
    let mes = -1, ultimoX = -9; for (let s = 0; s < W; s++) { const m = dias[s * H].d.getMonth(); if (m !== mes) { mes = m; const logo = !s && [1, 2].some(k => dias[k * H].d.getMonth() !== m); if (!logo && s - ultimoX > 2 && s < W - 1) { x.fillText(MESES[m], ESQ + s * P, 8); ultimoX = s; } } }
    for (const [i, n] of [[1, 'seg'], [3, 'qua'], [5, 'sex']]) x.fillText(n, 0, TOPO + i * P + LADO / 2 + .5);
    for (let i = 0; i < W * H; i++) if (dias[i].n >= 0 || jogando) quadrado(i / H | 0, i % H, i === extra ? '#fb4934' : CORES[nivel(comida[i])]);
    if (semMovimento.matches && !jogando) return;
    for (let i = corpo.length - 1; i >= 0; i--) { // desliza de um quadrado ao outro
      const c = corpo[i], a = antes[i] || antes.at(-1), pula = Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]) > 1.5;
      quadrado(pula ? c[0] : a[0] + (c[0] - a[0]) * t, pula ? c[1] : a[1] + (c[1] - a[1]) * t, i ? COBRA : CAB, i ? Math.max(7, LADO + 1.5 - i * .25) : LADO + 3, 4);
    }
  }
  function passo(agora) {
    quadro = 0; if (!tela.isConnected) { return; }
    const ritmo = jogando ? Math.max(75, 125 - pontos) : 95;
    if (espera) { if (agora > espera) { espera = 0; fimDeJogo = ''; recomecar(); if (!comida.some(Boolean)) soltarFruta(); placar.textContent = texto(); ultimo = agora; } }
    else if (agora - ultimo >= ritmo) { ultimo = agora - ultimo > ritmo * 3 ? agora : ultimo + ritmo; andar(); }
    desenhar(espera ? 1 : Math.min(1, (agora - ultimo) / ritmo));
    if (jogando || !semMovimento.matches) ligar();
  }
  const ligar = () => { quadro ||= requestAnimationFrame(passo); };
  tela.addEventListener('keydown', e => { const v = DIRS[e.key.toLowerCase()]; if (!v || !jogando) return; e.preventDefault(); e.stopPropagation(); if (fila.length < 2) fila.push(v); });
  tela.addEventListener('blur', () => { if (jogando) perder(); });
  tela.addEventListener('pointermove', e => { const r = tela.getBoundingClientRect(), a = Math.floor(((e.clientX - r.left) / r.width * larg - ESQ) / P), b = Math.floor(((e.clientY - r.top) / r.height * alt - TOPO) / P), c = a >= 0 && b >= 0 && a < W && b < H && dias[em(a, b)]; const t = c && c.n >= 0 ? `${c.n ? pags(c.n) : 'Nenhuma página'} em ${c.d.getDate()} de ${c.d.toLocaleDateString('pt-BR', { month: 'long' })}` : ''; if (tela.title !== t) tela.title = t; });
  recomecar(); if (!total) soltarFruta(); placar.textContent = texto(); desenhar(1); requestAnimationFrame(t => { ultimo = t; ligar(); });
  return h('section', { class: 'leituras', 'aria-label': 'Calendário de leitura' }, tela, h('div', { class: 'pe' }, placar, h('span', { class: 'escala', 'aria-hidden': 'true' }, 'Menos', ...CORES.map(c => h('i', { style: { background: c } })), 'Mais'), botao));
}
