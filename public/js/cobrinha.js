// Calendário de leitura (páginas terminadas por dia, como as contribuições do GitHub) com uma cobrinha que come os dias lidos.
import { h, semMovimento } from './dom.js';
import { SEMANAS, DIAS, CORES, nivel, paginas as pags, montarDias, resumo, rotulos, livre as cabe, procurar as achar } from './trilha.js';

const COBRA = '#b58fc6', CAB = '#d3b3e0', LADO = 11, VAO = 3, P = LADO + VAO, ESQ = 34, TOPO = 20, W = SEMANAS, H = DIAS;
const DIRS = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };

export function calendario(leituras, vazio) {
  const dias = montarDias(leituras), em = (x, y) => x * H + y, total = dias.reduce((s, c) => s + Math.max(0, c.n), 0);
  const larg = ESQ + W * P, alt = TOPO + H * P, dpr = Math.min(3, (devicePixelRatio || 1) * 1.3);
  const tela = h('canvas', { class: 'cal', width: larg * dpr, height: alt * dpr, tabIndex: -1, role: 'img', 'aria-label': `Calendário de leitura: ${pags(total)} no último ano` }), x = tela.getContext('2d');
  const placar = h('span', { role: 'status' }), botao = h('button', { type: 'button', class: 'bt linha', disabled: !total, onclick: () => jogar() }, 'Jogar');
  let comida, corpo, antes, dir = [1, 0], fila = [], cresce = 0, jogando = false, parado = false, pontos = 0, aviso = '', ultimo = 0, quadro = 0, espera = 0;
  const texto = () => jogando ? parado ? 'Pausado. Clique no calendário para continuar' : `${pags(pontos)} de ${total.toLocaleString('pt-BR')}. Setas, WASD ou clique` : aviso || (total ? resumo(dias) : vazio);
  const dizer = () => { const v = texto(); if (placar.textContent !== v) placar.textContent = v; };

  function recomecar() { // só existem os dias lidos de verdade; ela entra um pouco antes do primeiro
    comida = dias.map(c => Math.max(0, c.n)); const a = Math.max(3, Math.min(W - 6, Math.floor(comida.findIndex(Boolean) / H) - 12)); corpo = [0, 1, 2, 3].map(i => [a - i, 3]); antes = corpo.map(c => [...c]); dir = [1, 0]; fila = []; cresce = 0; comer();
  }
  const livre = (a, b) => cabe(corpo, a, b);
  function comer() { const k = em(...corpo[0]); if (!comida[k]) return; pontos += comida[k]; comida[k] = 0; cresce += 2; }
  function andar() {
    antes = corpo.map(c => [...c]);
    if (jogando) { const n = fila.shift(); if (n && (n[0] !== -dir[0] || n[1] !== -dir[1])) dir = n; } else { const n = achar(corpo, dir, k => comida[k]); if (!n) return recomecar(); dir = n; }
    const c = [(corpo[0][0] + dir[0] + W) % W, (corpo[0][1] + dir[1] + H) % H]; // no jogo, sai de um lado e volta do outro
    if (!livre(...c)) return acabar(`Ela se mordeu: ${pags(pontos)} de ${total.toLocaleString('pt-BR')}`);
    corpo.unshift(c); comer();
    if (cresce && corpo.length <= (jogando ? 120 : 14)) cresce--; else { corpo.pop(); cresce = 0; }
    if (!comida.some(Boolean)) jogando ? acabar(`Comeu tudo: ${pags(total)}!`) : espera = performance.now() + 1500; // os dias voltam e ela começa de novo
    dizer();
  }
  function jogar() { jogando = true; parado = false; pontos = 0; aviso = ''; espera = 0; recomecar(); botao.textContent = 'Recomeçar'; dizer(); tela.focus({ focusVisible: false }); ultimo = performance.now(); ligar(); }
  function acabar(recado) { aviso = recado; jogando = false; botao.textContent = 'Jogar'; dizer(); espera = performance.now() + 4000; }
  const quadrado = (a, b, cor, lado = LADO, r = 2.5) => { x.fillStyle = cor; x.beginPath(); x.roundRect(ESQ + a * P + (LADO - lado) / 2, TOPO + b * P + (LADO - lado) / 2, lado, lado, r); x.fill(); };
  function desenhar(t) {
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, larg, alt); x.fillStyle = '#bdae93'; x.font = '10.5px "Figtree Variable",sans-serif'; x.textBaseline = 'middle';
    for (const [s, m] of rotulos(dias)) x.fillText(m, ESQ + s * P, 8);
    for (const [i, n] of [[1, 'seg'], [3, 'qua'], [5, 'sex']]) x.fillText(n, 0, TOPO + i * P + LADO / 2 + .5);
    for (let i = 0; i < W * H; i++) if (dias[i].n >= 0 || jogando) quadrado(i / H | 0, i % H, CORES[nivel(comida[i])]);
    if (!total || semMovimento.matches && !jogando) return;
    for (let i = corpo.length - 1; i >= 0; i--) { // desliza de um quadrado ao outro
      const c = corpo[i], a = antes[i] || antes.at(-1), pula = Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]) > 1.5;
      quadrado(pula ? c[0] : a[0] + (c[0] - a[0]) * t, pula ? c[1] : a[1] + (c[1] - a[1]) * t, i ? COBRA : CAB, i ? Math.max(7, LADO + 1.5 - i * .25) : LADO + 3, 4);
    }
  }
  function passo(agora) {
    quadro = 0; if (!tela.isConnected) { return; }
    const ritmo = jogando ? 120 : 95;
    if (parado) ultimo = agora;
    else if (espera) { if (agora > espera) { espera = 0; aviso = ''; recomecar(); dizer(); ultimo = agora; } }
    else if (agora - ultimo >= ritmo) { ultimo = agora - ultimo > ritmo * 3 ? agora : ultimo + ritmo; andar(); }
    desenhar(espera ? 1 : Math.min(1, (agora - ultimo) / ritmo));
    if (!parado && total && (jogando || espera || !semMovimento.matches)) ligar();
  }
  const ligar = () => { quadro ||= requestAnimationFrame(passo); };
  tela.addEventListener('keydown', e => { const v = DIRS[e.key.toLowerCase()]; if (!v || !jogando) return; e.preventDefault(); e.stopPropagation(); if (fila.length < 2) fila.push(v); });
  tela.addEventListener('blur', () => { if (jogando) { parado = true; dizer(); } });
  tela.addEventListener('focus', () => { if (jogando && parado) { parado = false; dizer(); ligar(); } });
  tela.addEventListener('pointerdown', e => { // clicar vira a cobrinha para aquele lado
    if (!jogando) return; const r = tela.getBoundingClientRect(), a = ((e.clientX - r.left) / r.width * larg - ESQ) / P - .5 - corpo[0][0], b = ((e.clientY - r.top) / r.height * alt - TOPO) / P - .5 - corpo[0][1];
    fila = [dir[0] ? Math.abs(b) > .6 ? [0, Math.sign(b)] : [Math.sign(a), 0] : Math.abs(a) > .6 ? [Math.sign(a), 0] : [0, Math.sign(b)]];
  });
  tela.addEventListener('pointermove', e => { const r = tela.getBoundingClientRect(), a = Math.floor(((e.clientX - r.left) / r.width * larg - ESQ) / P), b = Math.floor(((e.clientY - r.top) / r.height * alt - TOPO) / P), c = a >= 0 && b >= 0 && a < W && b < H && dias[em(a, b)]; const t = c && c.n >= 0 ? `${c.n ? pags(c.n) : 'Nenhuma página'} em ${c.d.getDate()} de ${c.d.toLocaleDateString('pt-BR', { month: 'long' })}` : ''; if (tela.title !== t) tela.title = t; });
  recomecar(); dizer(); desenhar(1); requestAnimationFrame(t => { ultimo = t; ligar(); });
  return h('section', { class: 'leituras', 'aria-label': 'Calendário de leitura' }, tela, h('div', { class: 'pe' }, placar, h('span', { class: 'escala', 'aria-hidden': 'true' }, 'Menos', ...CORES.map(c => h('i', { style: { background: c } })), 'Mais'), botao));
}
