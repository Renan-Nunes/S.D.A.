// Mãozinha que balança. Quem move o cursor é o próprio Windows (nunca engasga, mesmo com o app ocupado);
// aqui só se troca a pose: um desenho pronto por inclinação, colocado no elemento que está sob o mouse.
// Cada área diz qual cursor quer em --cur; sem este arquivo, o CSS mostra a mesma mão parada.
import { semMovimento } from './dom.js';

const DEDOS = 'M13 2.500c-2 0-3.400 1.500-3.400 3.400v14.300l-1.700-2c-1.400-1.600-3.600-1.800-4.900-.5-1.200 1.200-1.200 3-.1 4.500l6.200 8.600c1.400 2 2.900 3.200 5.300 3.200h8.200c4.600 0 7.600-3 7.600-7.600v-6.600c0-1.900-1.300-3.200-3-3.200-.8 0-1.500.3-2 .8-.3-1.500-1.500-2.600-3.100-2.600-1 0-1.800.4-2.400 1.100-.5-1.200-1.600-1.900-2.900-1.900-.2 0-.3 0-.4.1V5.900c0-1.900-1.400-3.400-3.400-3.400z';
const PUNHO = 'M7 19c0-2.200 1.400-3.600 3.300-3.600.7 0 1.400.2 1.900.6.4-1.700 1.700-2.800 3.300-2.800 1.400 0 2.500.7 3.100 1.900.6-.7 1.400-1 2.300-1 1.600 0 2.900 1.100 3.200 2.600.5-.4 1.200-.6 1.900-.6 1.900 0 3.200 1.400 3.200 3.500v6.700c0 4.500-3 7.500-7.500 7.500h-7.200C10 33.800 7 31 7 26.600z';
const MANGA = 'M12 35.500h13.500a2 2 0 012 2v2.200a2 2 0 01-2 2H12a2 2 0 01-2-2v-2.200a2 2 0 012-2z';
const MAOS = {
  mao: { d: DEDOS, riscos: 'M16.400 14v6M22 16v4.500M27.500 18v3.500', x: 13, y: 3, linha: '#1d2021', manga: '#b58fc6', reserva: 'default' },
  clica: { d: DEDOS, riscos: 'M16.400 14v6M22 16v4.500M27.500 18v3.500', x: 13, y: 3, linha: '#8a5fa0', manga: '#8ec07c', reserva: 'pointer' },
  pega: { d: PUNHO, riscos: 'M12.200 16v5M18.500 15v5.500M24 16.500v4.500', x: 20, y: 16, linha: '#1d2021', manga: '#b58fc6', reserva: 'grabbing' },
};
const PASSO = 3, MAX = 27, prontos = new Map(), cortados = new Map();
function pose(qual, ang, aperta, pequena) {
  const k = `${qual}${ang}${aperta ? 'a' : ''}${pequena ? 'p' : ''}`; if (prontos.has(k)) return prontos.get(k);
  const m = MAOS[qual], sx = aperta ? 1.1 : 1, sy = aperta ? .8 : 1, r = ang * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
  const xs = [], ys = []; for (const [a, b] of [[0, 1], [35, 11], [35, 30], [9, 44], [29, 44], [0, 24]]) { const u = (a - m.x) * sx, v = (b - m.y) * sy; xs.push(u * cs - v * sn - (b > 40 ? sn * 5 : 0)); ys.push(u * sn + v * cs); }
  const e0 = Math.min(...xs, -4) - 1, d0 = Math.max(...xs, 4) + 1, c0 = Math.min(...ys, -2) - 1, b0 = Math.max(...ys) + 1, maior = Math.max(d0 - e0, b0 - c0);
  const s = pequena ? Math.min(.66, 31.5 / maior) : 1.06, w = Math.ceil((d0 - e0) * s), a = Math.ceil((b0 - c0) * s), hx = Math.round(-e0 * s), hy = Math.round(-c0 * s);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${a}"><g transform="translate(${hx} ${hy}) scale(${s.toFixed(3)}) rotate(${ang}) scale(${sx} ${sy}) translate(${-m.x} ${-m.y})" stroke-linejoin="round" stroke-linecap="round"><path d="${MANGA}" transform="rotate(${ang * .6} 19 33)" fill="${m.manga}" stroke="${m.linha}" stroke-width="2.200"/><path d="${m.d}" fill="#fff" stroke="${m.linha}" stroke-width="2.600"/><path d="${m.riscos}" fill="none" stroke="#a89984" stroke-width="1.500"/></g></svg>`;
  const url = 'data:image/svg+xml,' + encodeURIComponent(svg), imagem = new Image(); imagem.src = url; // já deixa carregado
  const p = { css: `url("${url}") ${hx} ${hy},${m.reserva}`, imagem }; prontos.set(k, p); return p;
}

let alvo = null, qual = null, x = 0, y = 0, dx = 0, dy = 0, antesX = 0, ang = 0, va = 0, aperta = false, quadro = 0, tempo = 0, posta = '', pedido = '', visto = 0, confere;
function vestir(el) { // qual mão esta área pede
  visto = performance.now();
  if (el !== alvo) { if (qual) alvo?.style.removeProperty('cursor'); alvo = el; posta = ''; }
  pedido = el ? getComputedStyle(el).getPropertyValue('--cur').trim() : '';
  const q = pedido.match(/^url\("?cursor-(mao|clica|pega)/)?.[1] || (pedido.startsWith('url("data:') ? 'outro' : null);
  if (qual && q !== qual && (!q || q === 'outro')) { el?.style.removeProperty('cursor'); posta = ''; }
  qual = q; pintar();
}
// O Windows recusa o desenho que passa da borda da janela e põe a seta comum: ali, corta o que sobraria
function cortar(css) {
  const m = css.match(/^url\("data:image\/svg\+xml,(.*?)"\)\s*(\d+)\s+(\d+)(.*)$/s); if (!m) return css;
  const hx = +m[2], hy = +m[3], raiz = decodeURIComponent(m[1]).match(/^(<svg [^>]*?)width="(\d+)" height="(\d+)"(.*)$/s); if (!raiz) return css;
  const w = +raiz[2], a = +raiz[3], sobra = (v, ha) => Math.max(0, Math.min(ha, Math.floor(v / 4) * 4)), px = x + dx * 1.5, py = y + dy * 1.5; // já conta com o próximo passo do mouse
  const e = hx - sobra(Math.min(x, px), hx), c = hy - sobra(Math.min(y, py), hy), d = Math.max(1, sobra(innerWidth - Math.max(x, px) - 1, w - hx)), b = Math.max(1, sobra(innerHeight - Math.max(y, py) - 1, a - hy));
  if (!e && !c && d === w - hx && b === a - hy) return css;
  const k = `${css.length}|${css.slice(-900)}|${e},${c},${d},${b}`; if (cortados.has(k)) return cortados.get(k).css;
  const url = 'data:image/svg+xml,' + encodeURIComponent(`${raiz[1]}width="${hx - e + d}" height="${hy - c + b}" viewBox="${e} ${c} ${hx - e + d} ${hy - c + b}"${raiz[4]}`), imagem = new Image(); imagem.src = url;
  const r = { css: `url("${url}") ${hx - e} ${hy - c}${m[4]}`, imagem }; if (cortados.size > 300) cortados.clear(); cortados.set(k, r); return r.css;
}
function pintar() {
  if (!qual || !alvo) return;
  if (qual === 'outro') { const c = cortar(pedido); if (c === pedido) { if (posta) alvo.style.removeProperty('cursor'); posta = ''; } else if (c !== posta) alvo.style.setProperty('cursor', posta = c, 'important'); return; }
  const a = Math.max(-MAX, Math.min(MAX, Math.round(ang / PASSO) * PASSO)); const c = cortar(pose(qual, a, aperta, !!alvo.closest('#leitor')).css);
  if (c !== posta) alvo.style.setProperty('cursor', posta = c, 'important');
}
const acordar = () => { if (!quadro && qual && qual !== 'outro' && !semMovimento.matches) { tempo = performance.now() - 16; quadro = requestAnimationFrame(passo); } };
function passo(agora) {
  const dt = Math.min(.033, Math.max(.004, (agora - tempo) / 1000)), vx = (x - antesX) / dt, forte = qual === 'pega'; tempo = agora; antesX = x;
  const quer = Math.max(-MAX, Math.min(MAX, vx * (forte ? .028 : .018)));
  va += ((quer - ang) * (forte ? 110 : 190) - va * (forte ? 5 : 9)) * dt; ang += va * dt; pintar();
  quadro = qual && qual !== 'outro' && (Math.abs(vx) > 1 || Math.abs(va) > 4 || Math.abs(ang) > 1) ? requestAnimationFrame(passo) : 0;
  if (!quadro) { ang = va = 0; pintar(); }
}
const conferir = () => { clearTimeout(confere); confere = setTimeout(() => { dx = dy = 0; vestir(document.elementFromPoint(x, y)); }, 50); }; // a tela mudou embaixo do mouse
export function criarCursor() {
  if (!matchMedia('(any-pointer:fine)').matches) return;
  const o = { capture: true, passive: true };
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    if (!quadro) antesX = visto ? x : e.clientX;
    dx = visto ? e.clientX - x : 0; dy = visto ? e.clientY - y : 0; x = e.clientX; y = e.clientY; const el = e.target instanceof Element ? e.target : null;
    if (el !== alvo || performance.now() - visto > 80) vestir(el); acordar(); conferir();
  }, o);
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; aperta = true; pintar(); conferir(); }, o);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (aperta) { aperta = false; va += ang >= 0 ? 90 : -90; pintar(); acordar(); } conferir(); }, o); // solta e dá uma sacudida
  for (const t of ['keyup', 'scroll', 'wheel', 'click']) addEventListener(t, conferir, o);
  const fila = []; for (const p of [false, true]) for (const q of ['mao', 'clica', 'pega']) for (let a = 0; a <= MAX; a += PASSO) for (const s of a ? [a, -a] : [0]) fila.push([q, s, false, p], [q, s, true, p]);
  const preparar = prazo => { while (fila.length && prazo.timeRemaining() > 2) pose(...fila.shift()); if (fila.length) requestIdleCallback(preparar); }; requestIdleCallback(preparar);
}
