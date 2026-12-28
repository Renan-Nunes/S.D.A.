// Leitor: páginas do PDF com riscos, textos, post-its e marcadores.
import { h, bi, icone, avisar, limitar, novoId, semMovimento, $ } from './dom.js';
import { abrirPdf, pintarPagina, exportarAnotado } from './pdf.js';
import { url, lerAnotacoes, agendar, descarregar, aoMudarEstado } from './api.js';
import { tracar, alturaLivre } from './capa.js';
import { diaDe } from './cobrinha.js';

const CORES = {
  caneta: ['#13213b', '#d8362a', '#2f6fde', '#2f8f57', '#7a4fc2', '#ffffff'],
  marca: ['#ffe600', '#7df08a', '#6fdcff', '#ff9ad5', '#ffb04d'],
  postit: ['#ffe45c', '#ffb3c7', '#a9e5ff', '#bdf0a8', '#ffc98a', '#d9c6ff'],
};
CORES.texto = CORES.caneta;
export const CORES_FITA = ['#fb4934', '#fe8019', '#fabd2f', '#b8bb26', '#8ec07c', '#83a598', '#b16286', '#d3869b'];
const FERRAMENTAS = [['ler', 'Ler e mover', 'V'], ['lupa', 'Lupa', 'Z'], ['caneta', 'Caneta', 'C'], ['marca', 'Marca-texto', 'M'], ['borracha', 'Borracha', 'B'], ['postit', 'Post-it', 'P'], ['texto', 'Escrever texto', 'T']];
const NS = 'http://www.w3.org/2000/svg';

const pref = (() => { try { return JSON.parse(localStorage.getItem('estante-ferramentas')) || {}; } catch { return {}; } })();
const cor = { caneta: '#d8362a', marca: '#ffe600', postit: '#ffe45c', texto: '#13213b', ...pref.cor };
const tam = { caneta: 4, marca: 24, borracha: 18, texto: 30, lupa: 25, ...pref.tam };
const FAIXA = { caneta: [1, 16], marca: [10, 50], borracha: [8, 50], texto: [14, 80], lupa: [15, 60] }; // lupa em décimos: 25 = 2,5 vezes
const guardarPref = () => localStorage.setItem('estante-ferramentas', JSON.stringify({ cor, tam }));

// Cursores das ferramentas: o desenho da ferramenta com a ponta no lugar exato, na cor escolhida
const cursor = (w, a, x, y, corpo, reserva) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${a}" fill="none" stroke-linecap="round" stroke-linejoin="round">${corpo}</svg>`)}") ${x} ${y},${reserva}`;
const SETA = 'M9 20h20M20 10l10 10-10 10', seta = `<path d="${SETA}" stroke="#1d2021" stroke-width="9"/><path d="${SETA}" stroke="#fff" stroke-width="4.500"/>`;
const CURSOR_IR = cursor(26, 26, 13, 13, `<g transform="scale(.65)">${seta}</g>`, 'e-resize'), CURSOR_VOLTAR = cursor(26, 26, 13, 13, `<g transform="matrix(-.65 0 0 .65 26 0)">${seta}</g>`, 'w-resize');
function cursorDe(f, c, d) { // d: grossura do traço na tela
  if (f === 'borracha') { const r = limitar(d, 5, 60), m = Math.ceil(r + 3); return cursor(m * 2, m * 2, m, m, `<circle cx="${m}" cy="${m}" r="${r}" fill="#fff" fill-opacity=".35" stroke="#1d2021" stroke-width="3.500"/><circle cx="${m}" cy="${m}" r="${r}" stroke="#fff" stroke-width="1.500"/>`, 'crosshair'); }
  if (f === 'postit') return cursor(30, 30, 4, 4, `<g transform="scale(.7)"><path d="M6 6h32v21L27 38H6z" fill="${c}" stroke="#1d2021" stroke-width="2.500"/><path d="M27 38V27h11" fill="#000" fill-opacity=".18" stroke="#1d2021" stroke-width="2"/><path d="M22 13v12M16 19h12" stroke="#1d2021" stroke-width="2.500"/></g>`, 'copy');
  if (f === 'texto') return cursor(22, 30, 8, 15, `<g transform="scale(.74)"><path d="M5 6c4 0 6 1 6 4v20c0 3-2 4-6 4M17 6c-4 0-6 1-6 4M17 34c-4 0-6-1-6-4" stroke="#fff" stroke-width="6"/><path d="M5 6c4 0 6 1 6 4v20c0 3-2 4-6 4M17 6c-4 0-6 1-6 4M17 34c-4 0-6-1-6-4" stroke="#1d2021" stroke-width="2.500"/><circle cx="23" cy="32" r="4.500" fill="${c}" stroke="#1d2021" stroke-width="1.500"/></g>`, 'text');
  const r = limitar(d / 2, 1.5, 30), m = Math.ceil(r + 3), alt = m + 25, marca = f === 'marca'; // ponto do tamanho do traço e a caneta saindo dele
  const caneta = marca ? `<path d="M0 0l3-9 7 7-6 3z" fill="${c}"/><path d="M3-9l5-5 7 7-5 5z" fill="#ebdbb2"/><path d="M8-14l13-13 7 7-13 13z" fill="#504945"/>` : `<path d="M0 0l2.500-9 6.500 6.500z" fill="${c}"/><path d="M2.500-9l17-17 6.500 6.500-17 17z" fill="#ebdbb2"/><path d="M19.500-26l3-3 6.500 6.500-3 3z" fill="#b58fc6"/>`;
  return cursor(Math.max(m + 25, m * 2), alt + m, m, alt, `<circle cx="${m}" cy="${alt}" r="${r}" fill="${c}" fill-opacity="${marca ? .45 : 1}" stroke="#fff" stroke-width="1"/><g transform="translate(${m} ${alt}) scale(.7)" stroke="#1d2021" stroke-width="2">${caneta}</g>`, 'crosshair');
}

let atualTeclas = null;
addEventListener('keydown', e => atualTeclas?.(e));

const caminho = p => {
  let d = `M${p[0]} ${p[1]}`;
  if (p.length === 2) return d + 'l.01 0';
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return d + `L${p.at(-2)} ${p.at(-1)}`;
};
const distSeg = (x, y, a, b, c, d) => {
  const vx = c - a, vy = d - b, q = vx * vx + vy * vy, t = q ? limitar(((x - a) * vx + (y - b) * vy) / q, 0, 1) : 0;
  return Math.hypot(x - a - t * vx, y - b - t * vy);
};

export async function abrirLeitor(livro, paginaInicial, { sair, mudou }) {
  const raiz = $('#leitor');
  const tarefa = abrirPdf(url(livro.id, 'livro.pdf'));
  const [pdf, anot] = await Promise.all([tarefa.promise, lerAnotacoes(livro.id)]).catch(e => { tarefa.destroy(); throw e; });
  const total = pdf.numPages;
  let atual = 0, zoom = 1, ferramenta = 'ler', seq = 0, virando = null, fechado = false, folhas = [];
  let mira = null, emEdicao = null, duas = livro.duasPaginas ?? livro.proporcao < 1.1;
  const passado = [], futuro = [], prontas = new Map(), infos = new Map();
  const dados = n => anot.paginas[n] ||= { r: [], n: [], t: [] };
  const estreito = () => palco.clientWidth < 820;
  const emDupla = () => duas && !estreito();
  const salvarAnot = () => agendar(livro.id, 'anotacoes.json', () => anot);
  const salvarLivro = () => { agendar(livro.id, 'livro.json', () => livro); mudou(livro); };

  // ---------- Interface ----------
  const estado = h('span', { class: 'estado', role: 'status' });
  aoMudarEstado(s => { estado.textContent = { salvando: 'Salvando…', salvo: 'Salvo', erro: 'Não foi possível salvar. Tentando de novo…' }[s]; estado.classList.toggle('erro', s === 'erro'); });
  const bMarca = bi('marcador', 'Marcar esta página (K)', () => marcarPagina());
  const bDuas = bi('duas', 'Ver duas páginas', () => { duas = !duas; livro.duasPaginas = duas; salvarLivro(); redesenhar(); }, { class: 'ic so-largo' });
  const bPainel = bi('painel', 'Marcadores e anotações', () => { lateral.hidden = !lateral.hidden; bPainel.setAttribute('aria-pressed', !lateral.hidden); listar(); });
  const bDesf = bi('desfazer', 'Desfazer (Ctrl+Z)', () => voltarNoTempo(passado, futuro, 'antes'));
  const bRef = bi('refazer', 'Refazer (Ctrl+Y)', () => voltarNoTempo(futuro, passado, 'depois'));
  const mostraZoom = h('span', { class: 'zoom so-largo' }, '100%');
  const barra = h('div', { class: 'barra' },
    h('button', { class: 'ic voltar', id: 'voltar-estante', onclick: fechar }, icone('voltar'), 'Estante'),
    h('span', { class: 'nome' }, livro.titulo), estado, bDesf, bRef, h('span', { class: 'sep' }),
    bi('menos', 'Diminuir zoom', () => mudarZoom(zoom / 1.2)), mostraZoom, bi('mais', 'Aumentar zoom', () => mudarZoom(zoom * 1.2)), bi('ajustar', 'Ajustar à tela (0)', () => mudarZoom(1), { class: 'ic so-largo' }), bDuas,
    h('span', { class: 'sep' }), bi('baixar', 'Baixar PDF com anotações', exportar), bMarca, bPainel);
  const bts = Object.fromEntries(FERRAMENTAS.map(([f, nome, t]) => [f, bi(f, `${nome} (${t})`, () => usar(f), { id: 'f-' + f })]));
  const opcoes = h('div', { style: { display: 'contents' } });
  const ferramentas = h('div', { class: 'ferramentas', role: 'toolbar', 'aria-label': 'Ferramentas' }, Object.values(bts), opcoes);
  const livroEl = h('div', { class: 'livro' }), abasE = h('div', { class: 'abas esq' }), abasD = h('div', { class: 'abas dir' }), abasT = h('div', { class: 'abas cima' });
  const cartao = h('div', { class: 'cartao painel', role: 'dialog', 'aria-label': 'Marca-página', hidden: true });
  const caixa = h('div', { style: { position: 'relative' } }, abasE, abasD, abasT, livroEl);
  const lente = h('canvas', { class: 'lente', hidden: true, 'aria-hidden': 'true' });
  const palco = h('div', { class: 'palco', tabIndex: -1 }, h('div', { class: 'folhas' }, caixa));
  const bAnt = bi('ant', 'Página anterior', () => passar(-1), { class: 'vira ant' }), bProx = bi('prox', 'Próxima página', () => passar(1), { class: 'vira prox' });
  const lateral = h('aside', { class: 'lateral painel', hidden: true });
  const regua = h('input', { type: 'range', id: 'regua', min: 1, max: total, value: 1, 'aria-label': 'Página', oninput: () => { campo.value = regua.value; }, onchange: () => ir(+regua.value) });
  const campo = h('input', { id: 'ir-pagina', inputMode: 'numeric', 'aria-label': 'Ir para a página', onfocus: () => campo.select() });
  const rodape = h('div', { class: 'rodape' }, regua, h('form', { onsubmit: e => { e.preventDefault(); const n = parseInt(campo.value); if (n) ir(n); campo.blur(); } }, campo, `de ${total}`));
  raiz.replaceChildren(barra, ferramentas, h('div', { class: 'centro' }, palco, bAnt, bProx, cartao, lente), lateral, rodape);
  for (const s of raiz.querySelectorAll('.vira svg')) s.style.cssText = 'width:24px;fill:none;stroke:currentColor;stroke-width:2.5';
  raiz.classList.remove('ampliado'); raiz.hidden = false;

  // ---------- Páginas ----------
  const paginasDe = n => !emDupla() ? [n] : n === 1 ? [0, 1] : [n - n % 2, n - n % 2 + 1 <= total ? n - n % 2 + 1 : 0];
  async function info(n) {
    if (!infos.has(n)) { const p = await pdf.getPage(n), v = p.getViewport({ scale: 1 }); infos.set(n, { p, prop: v.width / v.height }); }
    return infos.get(n);
  }
  async function medir(ns) {
    const props = await Promise.all(ns.map(n => n ? info(n).then(i => i.prop) : null));
    const cheias = props.map((p, i) => p ?? props[1 - i]), margem = estreito() ? [68, 24] : [128, 44];
    const soma = cheias.reduce((a, b) => a + b, 0);
    const alt = Math.max(120, Math.min(palco.clientHeight - margem[1], (palco.clientWidth - margem[0]) / soma)) * zoom;
    return cheias.map(p => [Math.floor(alt * p), Math.floor(alt)]);
  }
  function pintura(n, larg) { // guarda as últimas páginas prontas para virar sem espera
    const px = Math.round(larg * Math.min(devicePixelRatio || 1, 2.5)), k = `${n}@${px}`;
    let c = prontas.get(k);
    if (!c) { c = info(n).then(i => pintarPagina(i.p, px)); c.catch(() => prontas.delete(k)); }
    prontas.delete(k); prontas.set(k, c);
    while (prontas.size > 8) prontas.delete(prontas.keys().next().value);
    return c;
  }
  async function montar(n, [w, alt], lado) {
    const el = h('div', { class: `pagina ${lado}${n ? '' : ' nada'}`, style: { width: w + 'px', height: alt + 'px' } });
    if (!n) return el;
    el.dataset.n = n; el.razao = 1000 * alt / w;
    try { el.append(await pintura(n, w)); }
    catch (e) { console.error(e); el.append(h('div', { class: 'falha' }, `Não foi possível mostrar a página ${n}.`)); }
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 1000 ${el.razao}`); svg.setAttribute('preserveAspectRatio', 'none');
    el.append(svg); el.svg = svg;
    vestir(el);
    el.addEventListener('pointerdown', e => tocarPagina(e, el));
    return el;
  }

  async function ir(n, { animar = true, forcar = false } = {}) {
    n = limitar(Math.round(n), 1, total);
    const ns = paginasDe(n), antes = atual ? paginasDe(atual) : null;
    if (!forcar && antes && ns.join() === antes.join()) { atual = n; marcarPosicao(); return; }
    soltarFoco();
    atual = n; marcarPosicao();
    if (emEdicao && !ns.includes(emEdicao.pagina)) editarMarcador(null);
    const vez = ++seq, tam2 = await medir(ns), novas = await Promise.all(ns.map((p, i) => montar(p, tam2[i], ns.length === 1 ? 'u' : i ? 'd' : 'e')));
    if (vez !== seq || fechado) return;
    virando?.finish(); virando = null;
    livroEl.className = 'livro' + (ns.length === 2 ? ' duas' : '');
    const velhas = folhas; folhas = novas;
    const frente = antes && n > Math.max(...antes);
    if (animar && !forcar && velhas.length === 2 && novas.length === 2 && !semMovimento.matches) {
      const [E, D] = velhas, [E2, D2] = novas;
      const frenteEl = frente ? D : E, versoEl = frente ? E2 : D2;
      const folha = h('div', { class: 'folha', style: { width: frenteEl.style.width, height: frenteEl.style.height, transformOrigin: frente ? '0 50%' : '100% 50%', [frente ? 'right' : 'left']: 0 } });
      livroEl.replaceChildren(...(frente ? [E, D2] : [E2, D]), folha);
      folha.append(frenteEl, versoEl); versoEl.classList.add('verso');
      const a = virando = folha.animate([{ transform: 'rotateY(0)' }, { transform: `rotateY(${frente ? -180 : 180}deg)` }], { duration: 420, easing: 'cubic-bezier(.45,.05,.35,1)' });
      const fim = () => { versoEl.classList.remove('verso'); if (folhas === novas) livroEl.replaceChildren(...novas); if (virando === a) virando = null; };
      a.onfinish = fim;
    } else livroEl.replaceChildren(...novas);
    if (!forcar) { palco.scrollTop = 0; chegou = performance.now(); }
    cursores();
    if (!forcar) { livro.ultimaPagina = n; livro.aberto = Date.now(); salvarLivro(); } // zoom e janela só redesenham: não há o que salvar
    moverLupa();
    history.replaceState(null, '', `#/livro/${livro.id}/pagina/${n}`);
    const seguinte = Math.max(...ns) + 1; // adianta as próximas
    if (seguinte <= total) { const p = paginasDe(seguinte); medir(p).then(t => { if (vez === seq && !fechado) p.forEach((x, i) => x && pintura(x, t[i][0]).catch(() => {})); }).catch(() => {}); }
  }
  const visiveis = () => paginasDe(atual).filter(Boolean);
  // Página terminada: ficou aberta um instante e a leitura seguiu. Cada página conta uma vez, no dia em que foi lida
  let chegou = 0;
  function terminar() {
    if (performance.now() - chegou < 1200) return;
    const lidas = livro.lidas ||= [], novas = visiveis().filter(n => !lidas.some(([a, b]) => n >= a && n <= b)); if (!novas.length) return;
    for (const n of novas) lidas.push([n, n]);
    lidas.sort((a, b) => a[0] - b[0]); for (let i = lidas.length - 1; i > 0; i--) if (lidas[i][0] <= lidas[i - 1][1] + 1) { lidas[i - 1][1] = Math.max(lidas[i - 1][1], lidas[i][1]); lidas.splice(i, 1); }
    const dia = diaDe(); (livro.leituras ||= {})[dia] = (livro.leituras[dia] || 0) + novas.length; salvarLivro();
  }
  const passar = d => { if (d > 0) terminar(); const v = visiveis(); const n = d > 0 ? Math.max(...v) + 1 : Math.min(...v) - 1; if (n >= 1 && n <= total) ir(n); };
  const redesenhar = () => { bDuas.setAttribute('aria-pressed', emDupla()); return ir(atual, { forcar: true }); };
  let esperaZoom;
  function mudarZoom(z) {
    zoom = limitar(z, .5, 5); raiz.classList.toggle('ampliado', zoom > 1); mostraZoom.textContent = Math.round(zoom * 100) + '%';
    clearTimeout(esperaZoom); esperaZoom = setTimeout(async () => {
      const px = (palco.scrollLeft + palco.clientWidth / 2) / palco.scrollWidth, py = (palco.scrollTop + palco.clientHeight / 2) / palco.scrollHeight;
      await redesenhar();
      palco.scrollLeft = px * palco.scrollWidth - palco.clientWidth / 2; palco.scrollTop = py * palco.scrollHeight - palco.clientHeight / 2;
    }, 90);
  }
  function marcarPosicao() {
    regua.value = atual; campo.value = visiveis().join('–');
    const v = visiveis(); bAnt.hidden = v[0] === 1; bProx.hidden = v.at(-1) === total;
    bMarca.setAttribute('aria-pressed', livro.marcadores.some(m => v.includes(m.pagina)));
    desenharAbas();
  }

  // ---------- Edição com desfazer ----------
  const foto = n => JSON.stringify(dados(n));
  function registrar(n, antes) {
    const depois = foto(n);
    if (antes === depois) return;
    passado.push({ n, antes, depois }); futuro.length = 0; if (passado.length > 200) passado.shift();
    atualizarBotoes(); salvarAnot(); listar();
  }
  const mudar = (n, f) => { const a = foto(n); f(dados(n)); registrar(n, a); };
  async function voltarNoTempo(de, para, campo) {
    soltarFoco();
    const m = de.pop(); if (!m) return;
    para.push(m); anot.paginas[m.n] = JSON.parse(m[campo]);
    atualizarBotoes(); salvarAnot(); listar();
    if (visiveis().includes(m.n)) { const el = folhas.find(f => +f.dataset.n === m.n); if (el) vestir(el); } else await ir(m.n);
  }
  const atualizarBotoes = () => { bDesf.disabled = !passado.length; bRef.disabled = !futuro.length; };
  function soltarFoco() { if (livroEl.contains(document.activeElement)) document.activeElement.blur(); }

  // ---------- Desenho das anotações ----------
  const traco = r => {
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', caminho(r.p)); p.setAttribute('stroke', r.c); p.setAttribute('stroke-width', r.l);
    if (r.m) p.setAttribute('class', 'm'); return p;
  };
  function vestir(el) {
    const d = dados(+el.dataset.n);
    el.svg.replaceChildren(...d.r.map(traco));
    el.querySelectorAll('.nota,.texto').forEach(x => x.remove());
    el.append(...d.t.map(t => criarTexto(el, t)), ...d.n.map(n => criarNota(el, n)));
  }
  const ponto = (e, el) => { const r = el.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 10000) / 10, Math.round((e.clientY - r.top) / r.height * el.razao * 10) / 10]; };

  function arrastar(e, alvo, mover, fim) {
    e.preventDefault(); e.stopPropagation(); alvo.setPointerCapture(e.pointerId);
    const x = e.clientX, y = e.clientY; let andou = false;
    const m = ev => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 3) andou = true; if (andou) mover(ev.clientX - x, ev.clientY - y); };
    raiz.classList.add('levando');
    const f = () => { raiz.classList.remove('levando'); alvo.removeEventListener('pointermove', m); alvo.removeEventListener('pointerup', f); alvo.removeEventListener('pointercancel', f); fim(andou); };
    alvo.addEventListener('pointermove', m); alvo.addEventListener('pointerup', f); alvo.addEventListener('pointercancel', f);
  }
  // Movimento comum a post-its e textos, em unidades da página (largura = 1000).
  // Dá para pegar por qualquer parte; clicar sem arrastar começa a escrever.
  function mover(e, pega, el, item, pos, escrever) {
    if (e.button || e.target.closest('button') || e.target.closest('textarea,.corpo') && e.target === document.activeElement) return;
    if (!pega.contains(document.activeElement)) soltarFoco();
    const n = +el.dataset.n, a = foto(n), x = item.x, y = item.y, u = 1000 / el.clientWidth;
    arrastar(e, pega, (dx, dy) => { item.x = limitar(x + dx * u, -20, 960); item.y = limitar(y + dy * u, 0, el.razao - 30); pos(); }, andou => { registrar(n, a); if (!andou) escrever?.(); });
  }

  function criarNota(el, n) {
    const np = +el.dataset.n; let antes;
    const area = h('textarea', { value: n.texto, placeholder: 'Escreva aqui', 'aria-label': 'Post-it', spellcheck: true, onfocus: () => { antes = foto(np); opcoesDe('postit', nota); }, oninput: () => { n.texto = area.value; salvarAnot(); }, onblur: () => { registrar(np, antes); mostrarOpcoes(); } });
    const pos = () => Object.assign(nota.style, { left: n.x / 10 + '%', top: n.y / el.razao * 100 + '%', width: n.w / 10 + '%', height: n.h / el.razao * 100 + '%' });
    const pega = h('div', { class: 'pega' },
      h('button', { class: 'tinta', title: 'Trocar a cor', 'aria-label': 'Trocar a cor do post-it', onclick: () => { const c = CORES.postit; mudar(np, () => nota.colorir(c[(c.indexOf(n.cor) + 1) % c.length])); } }, h('i')),
      h('button', { title: 'Dobrar ou abrir', 'aria-label': 'Dobrar ou abrir post-it', onclick: () => { mudar(np, () => { n.dobrada = !n.dobrada; }); nota.classList.toggle('dobrada', n.dobrada); } }, '▾'),
      h('button', { class: 'apagar', title: 'Apagar post-it', 'aria-label': 'Apagar post-it', onclick: () => { mudar(np, d => { d.n = d.n.filter(x => x.id !== n.id); }); nota.remove(); } }, '×'));
    const nota = h('div', { class: 'nota' + (n.dobrada ? ' dobrada' : ''), style: { '--c': n.cor, '--g': (parseInt(n.id.slice(0, 2), 16) % 5 - 2) * .7 + 'deg' }, onpointerdown: e => { if (ferramenta !== 'ler' && ferramenta !== 'postit') return; e.stopPropagation(); mover(e, nota, el, n, pos, () => { if (n.dobrada) return; area.focus(); area.setSelectionRange(area.value.length, area.value.length); }); } },
      pega, area, h('div', { class: 'puxa', onpointerdown: e => { const a = foto(np), w = n.w, al = n.h, u = 1000 / el.clientWidth; arrastar(e, e.currentTarget, (dx, dy) => { n.w = limitar(w + dx * u, 110, 900); n.h = limitar(al + dy * u, 90, 1200); pos(); }, () => registrar(np, a)); } }));
    nota.colorir = c => { n.cor = c; nota.style.setProperty('--c', c); salvarAnot(); };
    nota.item = n; pos();
    return nota;
  }
  function criarTexto(el, t) {
    const np = +el.dataset.n; let antes;
    const apagar = () => { mudar(np, d => { d.t = d.t.filter(x => x.id !== t.id); }); caixaT.remove(); };
    const corpo = h('div', { class: 'corpo', contentEditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texto na página', spellcheck: true,
      onfocus: () => { antes = foto(np); opcoesDe('texto', caixaT); }, oninput: () => { t.texto = corpo.innerText.replace(/\n$/, ''); salvarAnot(); },
      onblur: () => { if (!t.texto.trim()) { dados(np).t = dados(np).t.filter(x => x.id !== t.id); caixaT.remove(); } registrar(np, antes); mostrarOpcoes(); } });
    corpo.textContent = t.texto;
    const pos = () => { Object.assign(caixaT.style, { left: t.x / 10 + '%', top: t.y / el.razao * 100 + '%', maxWidth: (1000 - t.x) / 10 + '%', color: t.cor, fontSize: t.tam / 10 + 'cqw' }); };
    const pega = h('div', { class: 'pega' }, 'Mover', h('button', { 'aria-label': 'Apagar texto', title: 'Apagar texto', onclick: apagar }, '×'));
    const caixaT = h('div', { class: 'texto', onpointerdown: e => { if (ferramenta !== 'ler' && ferramenta !== 'texto') return; e.stopPropagation(); const { clientX: x, clientY: y } = e; mover(e, caixaT, el, t, pos, () => { corpo.focus(); const c = document.caretPositionFromPoint?.(x, y); if (c && corpo.contains(c.offsetNode)) getSelection().collapse(c.offsetNode, c.offset); }); } }, pega, corpo);
    caixaT.colorir = c => { t.cor = c; pos(); salvarAnot(); };
    caixaT.dimensionar = v => { t.tam = v; pos(); salvarAnot(); };
    caixaT.item = t; pos();
    return caixaT;
  }

  // ---------- Toque na página ----------
  function tocarPagina(e, el) {
    if (e.button || virando && ferramenta !== 'ler') return;
    const n = +el.dataset.n, p = ponto(e, el);
    if (ferramenta === 'lupa') return;
    if (ferramenta === 'ler') return folhear(e);
    e.preventDefault(); soltarFoco();
    if (ferramenta === 'postit') {
      const nota = { id: novoId(), x: limitar(p[0] - 20, 0, 720), y: limitar(p[1] - 15, 0, Math.max(0, el.razao - 240)), w: 270, h: 230, cor: cor.postit, texto: '' };
      mudar(n, d => d.n.push(nota)); vestir(el); usar('ler');
      [...el.querySelectorAll('.nota')].at(-1).querySelector('textarea').focus(); return;
    }
    if (ferramenta === 'texto') {
      const t = { id: novoId(), x: limitar(p[0], 0, 940), y: Math.max(0, p[1] - tam.texto * .6), tam: tam.texto, cor: cor.texto, texto: '' };
      dados(n).t.push(t); const c = criarTexto(el, t); el.append(c); usar('ler'); c.querySelector('.corpo').focus(); return;
    }
    el.setPointerCapture(e.pointerId);
    const a = foto(n);
    if (ferramenta === 'borracha') {
      const apaga = ev => {
        const [x, y] = ponto(ev, el), d = dados(n), raio = tam.borracha;
        const fica = d.r.filter(r => { for (let i = 0; i < r.p.length; i += 2) if (distSeg(x, y, r.p[i], r.p[i + 1], r.p[i + 2] ?? r.p[i], r.p[i + 3] ?? r.p[i + 1]) < raio + r.l / 2) return false; return true; });
        if (fica.length !== d.r.length) { d.r = fica; el.svg.replaceChildren(...fica.map(traco)); }
      };
      apaga(e); seguir(el, e.pointerId, apaga, () => registrar(n, a)); return;
    }
    const marca = ferramenta === 'marca', r = { c: cor[ferramenta], l: tam[ferramenta], p: [...p] }; if (marca) r.m = 1;
    const pt = traco(r); el.svg.append(pt);
    seguir(el, e.pointerId, ev => {
      if (ev.shiftKey) { // Shift: linha reta, presa na horizontal ou vertical quando quase alinhada
        let [x, y] = ponto(ev, el); if (Math.abs(y - p[1]) < Math.abs(x - p[0]) * .12) y = p[1]; else if (Math.abs(x - p[0]) < Math.abs(y - p[1]) * .12) x = p[0];
        r.p = [...p, x, y];
      } else for (const c of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) {
        const [x, y] = ponto(c, el); if (Math.hypot(x - r.p.at(-2), y - r.p.at(-1)) > 1.5) r.p.push(x, y);
      }
      pt.setAttribute('d', caminho(r.p));
    }, () => { dados(n).r.push(r); registrar(n, a); });
  }
  function seguir(el, id, mexe, fim) {
    const m = e => { if (e.pointerId === id) mexe(e); }, f = e => { if (e.pointerId !== id) return; for (const t of ['pointerup', 'pointercancel']) el.removeEventListener(t, f); el.removeEventListener('pointermove', m); fim(); };
    el.addEventListener('pointermove', m); el.addEventListener('pointerup', f); el.addEventListener('pointercancel', f);
  }
  // Clicar na folha passa para a próxima; na beirada esquerda, volta. Com zoom, arrastar move a página
  const paraTras = x => { const r = livroEl.getBoundingClientRect(); return visiveis()[0] > 1 && x < r.left + r.width * .2; };
  const podePassar = x => paraTras(x) || visiveis().at(-1) < total;
  function folhear(e) {
    if (!cartao.hidden) return editarMarcador(null);
    if (livroEl.contains(document.activeElement) && document.activeElement !== document.body) { e.preventDefault(); return soltarFoco(); } // só termina de escrever
    if (e.pointerType === 'touch' && zoom <= 1) return deslizar(e);
    const x = e.clientX, y = e.clientY, id = e.pointerId, sx = palco.scrollLeft, sy = palco.scrollTop, toque = e.pointerType === 'touch'; let andou = false; if (!toque) e.preventDefault();
    const m = ev => { if (ev.pointerId !== id) return; if (Math.hypot(ev.clientX - x, ev.clientY - y) > 5) { if (!andou && !toque) raiz.classList.add('levando'); andou = true; } if (andou && !toque) { palco.scrollLeft = sx - ev.clientX + x; palco.scrollTop = sy - ev.clientY + y; } };
    const f = ev => { if (ev.pointerId !== id) return; raiz.classList.remove('levando'); removeEventListener('pointermove', m); removeEventListener('pointerup', f); removeEventListener('pointercancel', f); if (!andou && ev.type === 'pointerup' && !fechado) passar(paraTras(x) ? -1 : 1); };
    addEventListener('pointermove', m); addEventListener('pointerup', f); addEventListener('pointercancel', f);
  }
  livroEl.addEventListener('pointermove', e => { if (ferramenta === 'ler') { const c = !podePassar(e.clientX) ? '' : paraTras(e.clientX) ? CURSOR_VOLTAR : CURSOR_IR; if (livroEl.dataset.c !== c) { livroEl.dataset.c = c; raiz.style.setProperty('--folhear', c || 'var(--ponta)'); } } });
  function deslizar(e) {
    const x = e.clientX, y = e.clientY, id = e.pointerId;
    const f = ev => { if (ev.pointerId !== id) return; removeEventListener('pointerup', f); removeEventListener('pointercancel', f); const dx = ev.clientX - x; if (ev.type === 'pointerup' && Math.hypot(dx, ev.clientY - y) < 8) passar(paraTras(x) ? -1 : 1); else if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(ev.clientY - y) * 1.5) passar(dx < 0 ? 1 : -1); };
    addEventListener('pointerup', f); addEventListener('pointercancel', f);
  }

  // ---------- Ferramentas ----------
  function usar(f) { ferramenta = f; if (f !== 'lupa') { lente.hidden = true; mira = null; } raiz.dataset.f = f; for (const [k, b] of Object.entries(bts)) b.setAttribute('aria-pressed', k === f); mostrarOpcoes(); cursores(); }
  function cursores() { // a grossura acompanha o zoom
    const w = folhas.find(f => f.dataset.n)?.clientWidth || 600;
    if (ferramenta !== 'ler' && ferramenta !== 'lupa') raiz.style.setProperty('--ferramenta', cursorDe(ferramenta, cor[ferramenta], (tam[ferramenta] || 0) * w / 1000));
  }
  for (const t of ['input', 'click']) opcoes.addEventListener(t, cursores);
  const vezes = () => (tam.lupa / 10).toLocaleString('pt-BR') + '×';
  const mostrarOpcoes = () => opcoesDe(ferramenta);
  function opcoesDe(f, alvo) { // alvo: post-it ou texto em edição, que recebe a cor na hora
    const manter = e => e.preventDefault(), filhos = []; // não tira o cursor do texto ao trocar a cor
    const c = alvo?.item.cor ?? cor[f];
    if (CORES[f]) {
      const escolher = v => { cor[f] = v; guardarPref(); alvo?.colorir(v); opcoesDe(f, alvo); };
      filhos.push(h('div', { class: 'cores' }, CORES[f].map(v => h('button', { class: 'cor', style: { '--c': v }, title: 'Cor ' + v, 'aria-label': 'Cor ' + v, 'aria-pressed': String(v === c), onpointerdown: manter, onmousedown: manter, onclick: () => escolher(v) })),
        !alvo && h('input', { type: 'color', class: 'outra', value: c, title: 'Outra cor', 'aria-label': 'Outra cor', oninput: e => { cor[f] = e.target.value; guardarPref(); } })));
    }
    if (FAIXA[f]) {
      const v = alvo?.item.tam ?? tam[f];
      const passo = d => { const x = limitar((alvo?.item.tam ?? tam[f]) + d, ...FAIXA[f]); tam[f] = x; guardarPref(); alvo?.dimensionar(x); opcoesDe(f, alvo); };
      filhos.push(alvo ? h('div', { class: 'esp' }, 'Letra', ...[['mais', 4, 'Aumentar letra'], ['menos', -4, 'Diminuir letra']].map(([i, d, r]) => bi(i, r, () => passo(d), { onpointerdown: manter, onmousedown: manter })))
        : h('label', { class: 'esp' }, { texto: 'Letra', lupa: 'Aumento' }[f] || 'Traço', h('input', { type: 'range', min: FAIXA[f][0], max: FAIXA[f][1], value: v, oninput: e => { tam[f] = +e.target.value; guardarPref(); const x = opcoes.querySelector('.vezes'); if (x) x.textContent = vezes(); } }), f === 'lupa' && h('span', { class: 'vezes' }, vezes())));
    }
    opcoes.replaceChildren(...filhos);
  }

  // ---------- Marcadores ----------
  function marcarPagina() { // cria o adesivo na página aberta ou abre o que já existe
    const v = visiveis(), tem = livro.marcadores.filter(m => v.includes(m.pagina));
    if (emEdicao) return editarMarcador(null);
    tem.length ? editarMarcador(tem.at(-1)) : novoMarcador(v.includes(atual) ? atual : v[0]);
  }
  const guardarLado = (m, v) => { m.lado = v; localStorage.setItem('estante-marca-lado', v); };
  function novoMarcador(pagina) {
    const n = livro.marcadores.length, m = { pagina, nome: `Página ${pagina}`, cor: CORES_FITA[n % CORES_FITA.length], lado: localStorage.getItem('estante-marca-lado') || 'lateral', pos: alturaLivre(n) }; // novo adesivo vai para o último lado usado
    livro.marcadores.push(m); mudouMarcador(); editarMarcador(m);
  }
  function editarMarcador(m) {
    emEdicao = m; cartao.hidden = !m; if (!m) return;
    const muda = () => { mudouMarcador(); editarMarcador(m); };
    const lado = (v, t) => h('button', { type: 'button', 'aria-pressed': String(m.lado === v), onclick: () => { guardarLado(m, v); muda(); } }, t);
    cartao.replaceChildren(
      h('div', { class: 'linha-t' }, h('h3', {}, `Marca-página, p. ${m.pagina}`), bi('fechar', 'Fechar', () => editarMarcador(null))),
      h('input', { id: 'nome-marca', value: m.nome, maxLength: 80, 'aria-label': 'Nome do marca-página', onchange: e => { m.nome = e.target.value.trim() || `Página ${m.pagina}`; mudouMarcador(); } }),
      h('div', { class: 'cores' }, CORES_FITA.map(c => h('button', { class: 'cor', style: { '--c': c }, 'aria-label': 'Cor ' + c, 'aria-pressed': String(c === m.cor), onclick: () => { m.cor = c; muda(); } })),
        h('input', { type: 'color', class: 'outra', value: m.cor, title: 'Outra cor', 'aria-label': 'Outra cor', oninput: e => { m.cor = e.target.value; mudouMarcador(); } })),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Onde colar' }, lado('lateral', 'Na lateral'), lado('topo', 'No topo')),
      h('label', { class: 'campo' }, m.lado === 'topo' ? 'Da esquerda para a direita' : 'De cima para baixo', h('input', { type: 'range', min: 3, max: 97, value: m.pos, oninput: e => { m.pos = +e.target.value; mudouMarcador(); } })),
      h('div', { class: 'dupla' }, h('button', { class: 'bt linha', onclick: () => novoMarcador(m.pagina) }, 'Colar mais um'),
        h('button', { class: 'bt linha perigo', onclick: () => { livro.marcadores = livro.marcadores.filter(x => x !== m); editarMarcador(null); mudouMarcador(); } }, 'Retirar')));
  }
  const mudouMarcador = () => {
    if (emEdicao && !livro.marcadores.includes(emEdicao)) editarMarcador(null);
    livro.marcadores.sort((a, b) => a.pagina - b.pagina); salvarLivro(); marcarPosicao(); listar();
  };
  function desenharAbas() { // clicar abre a página; arrastar muda o adesivo de lugar
    const v = visiveis(), esq = [], dir = [], cima = [];
    for (const m of livro.marcadores) {
      const topo = m.lado === 'topo', aqui = v.includes(m.pagina), fixar = () => { b.style[topo ? 'left' : 'top'] = m.pos + '%'; };
      let arrastou = false;
      const b = h('button', { class: 'aba' + (aqui ? ' aqui' : ''), style: { '--c': m.cor }, title: `${m.nome} (página ${m.pagina}). Arraste para mudar de lugar, na lateral ou no topo.`, 'aria-label': `Ir para ${m.nome}, página ${m.pagina}`,
        onpointerdown: e => {
          if (e.button) return;
          const r = caixa.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0; arrastou = false;
          arrastar(e, b, (dx, dy) => { arrastou = true; x = x0 + dx; y = y0 + dy; b.classList.add('solta'); b.style.transform = `translate(${dx}px,${dy}px)`; }, andou => { // solta no topo ou na lateral, o que estiver mais perto
            if (!andou) return;
            const noTopo = Math.abs(y - r.top) < Math.min(Math.abs(x - r.left), Math.abs(x - r.right));
            guardarLado(m, noTopo ? 'topo' : 'lateral'); m.pos = Math.round(limitar((noTopo ? (x - r.left) / r.width : (y - r.top) / r.height) * 100, 3, 97)); mudouMarcador(); if (emEdicao === m) editarMarcador(m);
          });
        },
        onclick: () => { if (arrastou) { arrastou = false; return; } aqui ? editarMarcador(m) : ir(m.pagina); } }, String(m.pagina));
      fixar(); (topo ? cima : m.pagina < v[0] || aqui && v.length === 2 && m.pagina === v[0] ? esq : dir).push(b);
    }
    abasE.replaceChildren(...esq); abasD.replaceChildren(...dir); abasT.replaceChildren(...cima);
  }

  function listar() {
    if (lateral.hidden || lateral.contains(document.activeElement) && document.activeElement.matches('input')) return;
    const itens = Object.entries(anot.paginas).flatMap(([n, d]) => [
      ...d.n.map(x => ({ n: +n, c: x.cor, t: x.texto || 'Post-it vazio' })), ...d.t.map(x => ({ n: +n, c: x.cor, t: x.texto })),
      ...(d.r.length ? [{ n: +n, c: d.r[0].c, t: d.r.length === 1 ? '1 risco' : `${d.r.length} riscos` }] : [])]).sort((a, b) => a.n - b.n);
    lateral.replaceChildren(
      h('h3', {}, 'Marcadores'),
      livro.marcadores.length ? h('ul', { class: 'marcas' }, livro.marcadores.map(m => h('li', {},
        h('button', { class: 'ir', title: 'Cor e posição', 'aria-label': `Cor e posição de ${m.nome}`, onclick: () => editarMarcador(m) }, h('i', { class: 'fita', style: { background: m.cor } })),
        h('input', { value: m.nome, 'aria-label': 'Nome do marcador', onchange: e => { m.nome = e.target.value.trim() || `Página ${m.pagina}`; salvarLivro(); desenharAbas(); } }),
        h('button', { class: 'ir', 'aria-label': `Abrir página ${m.pagina}`, onclick: () => ir(m.pagina) }, h('b', {}, `p. ${m.pagina}`)),
        bi('lixo', 'Retirar marcador', () => { livro.marcadores = livro.marcadores.filter(x => x !== m); mudouMarcador(); }))))
        : h('p', { class: 'sub' }, 'Aperte K para marcar a página aberta. O adesivo aparece no livro, na estante.'),
      h('hr'), h('h3', {}, 'Anotações'),
      itens.length ? h('ul', { class: 'marcas anot' }, itens.map(i => h('li', {}, h('button', { class: 'ir', onclick: () => ir(i.n) }, h('i', { class: 'ponto', style: { '--c': i.c } }), h('span', {}, i.t.length > 90 ? i.t.slice(0, 90) + '…' : i.t), h('b', {}, `p. ${i.n}`)))))
        : h('p', { class: 'sub' }, 'Post-its, textos e riscos deste livro aparecem aqui.'));
  }

  // ---------- Exportação ----------
  async function exportar() {
    soltarFoco();
    const a = avisar('Gerando o PDF…');
    try {
      await document.fonts.load('20px Kalam');
      const blob = await exportarAnotado(url(livro.id, 'livro.pdf'), anot, desenharPagina);
      const l = h('a', { href: URL.createObjectURL(blob), download: `${livro.titulo.replace(/[\\/:*?"<>|]/g, '-')} - anotado.pdf` }); l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 60000);
    } catch (e) { console.error(e); avisar('Não foi possível gerar este PDF. Arquivos com proteção contra edição não podem ser copiados com anotações.', true); }
    a.remove();
  }
  function pintarAnotacoes(d, razao) {
    const e = 1.8, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1000 * e; c.height = Math.round(1000 * razao * e); x.scale(e, e); x.lineCap = x.lineJoin = 'round';
    for (const r of d.r) { x.globalAlpha = r.m ? .42 : 1; x.strokeStyle = r.c; x.lineWidth = r.l; tracar(x, r.p, 1); }
    x.globalAlpha = 1; x.textBaseline = 'top';
    const linhas = (txt, larg) => txt.split('\n').flatMap(par => { const s = []; let l = ''; for (const p of par.split(/(?<=\s)/)) { if (l && x.measureText(l + p.trimEnd()).width > larg) { s.push(l); l = ''; } l += p; while (x.measureText(l.trimEnd()).width > larg && l.length > 1) { let k = l.length - 1; while (k > 1 && x.measureText(l.slice(0, k)).width > larg) k--; s.push(l.slice(0, k)); l = l.slice(k); } } s.push(l); return s; });
    for (const t of d.t) { x.font = `${t.tam}px "Figtree Variable",sans-serif`; x.fillStyle = t.cor; linhas(t.texto, 1000 - t.x - t.tam * .4).forEach((l, i) => x.fillText(l, t.x + t.tam * .2, t.y + i * t.tam * 1.25 + t.tam * .12)); }
    for (const n of d.n) {
      x.font = '27px Kalam,cursive'; const ls = linhas(n.texto, n.w - 28), alt = Math.max(n.h, ls.length * 35 + 60), topo = Math.max(0, Math.min(n.y, 1000 * razao - alt));
      x.shadowColor = 'rgba(15,25,50,.35)'; x.shadowBlur = 14; x.shadowOffsetY = 6; x.fillStyle = n.cor; x.fillRect(n.x, topo, n.w, alt); x.shadowColor = 'transparent';
      x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(n.x, topo, n.w, 36); x.fillStyle = '#13213b'; ls.forEach((l, i) => x.fillText(l, n.x + 14, topo + 46 + i * 35));
    }
    return c;
  }
  function desenharPagina(d, razao) {
    const c = pintarAnotacoes(d, razao);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('PNG vazio')), 'image/png'));
  }

  // ---------- Lupa ----------
  let quadroLupa = 0;
  const nitidas = new Map(), camadas = new Map(); // página em alta resolução e suas anotações
  function nitida(n, larg) {
    const px = Math.round(Math.min(4200, larg * tam.lupa / 10 * Math.min(devicePixelRatio || 1, 2)) / 600 + .5) * 600, k = `${n}@${px}`;
    if (!nitidas.has(k)) {
      const item = { tela: null }; nitidas.set(k, item);
      while (nitidas.size > 4) nitidas.delete(nitidas.keys().next().value);
      info(n).then(i => pintarPagina(i.p, px, 20e6)).then(c => { item.tela = c; moverLupa(); }).catch(e => { nitidas.delete(k); console.error(e); });
    }
    return nitidas.get(k).tela;
  }
  function anotada(n, razao) {
    const d = dados(n); if (!d.r.length && !d.n.length && !d.t.length) return null;
    const k = foto(n); if (camadas.get(n)?.k !== k) camadas.set(n, { k, tela: pintarAnotacoes(d, razao) });
    return camadas.get(n).tela;
  }
  function moverLupa() { if (mira && !quadroLupa) quadroLupa = requestAnimationFrame(() => { quadroLupa = 0; desenharLupa(); }); }
  function desenharLupa() {
    if (fechado || !mira || ferramenta !== 'lupa') return;
    const D = Math.min(300, palco.clientWidth * .6), dpr = Math.min(devicePixelRatio || 1, 2), z = tam.lupa / 10, c = lente.parentElement.getBoundingClientRect(), sobe = mira.toque ? D * .62 : 0;
    lente.hidden = false; lente.width = lente.height = Math.round(D * dpr); lente.style.width = lente.style.height = D + 'px';
    lente.style.transform = `translate(${mira.x - c.left - D / 2}px,${mira.y - c.top - D / 2 - sobe}px)`; // no toque, sobe para o dedo não tampar
    const x = lente.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#17100c'; x.fillRect(0, 0, D, D); x.imageSmoothingQuality = 'high';
    for (const el of folhas) {
      if (!el.dataset.n) continue;
      const r = el.getBoundingClientRect(), n = +el.dataset.n, px = (r.left - mira.x) * z + D / 2, py = (r.top - mira.y) * z + D / 2, w = r.width * z, a = r.height * z;
      if (px > D || py > D || px + w < 0 || py + a < 0) continue;
      const base = nitida(n, r.width) || el.querySelector('canvas'); if (base) x.drawImage(base, px, py, w, a);
      const an = anotada(n, el.razao / 1000); if (an) x.drawImage(an, px, py, w, a);
    }
  }
  const apontar = e => { if (ferramenta !== 'lupa') return; mira = { x: e.clientX, y: e.clientY, toque: e.pointerType === 'touch' }; moverLupa(); };
  palco.addEventListener('pointerdown', apontar); palco.addEventListener('pointermove', apontar);
  palco.addEventListener('pointerleave', () => { mira = null; lente.hidden = true; });

  // ---------- Teclado, zoom e saída ----------
  atualTeclas = e => {
    if ($('#dialogo').open) return;
    const digitando = e.target.matches?.('textarea,[contenteditable],input:not([type=range])');
    if (e.key === 'Escape') { if (digitando) e.target.blur(); else if (!cartao.hidden) editarMarcador(null); else if (ferramenta !== 'ler') usar('ler'); else fechar(); return; }
    if (digitando) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); (e.shiftKey ? bRef : bDesf).click(); } else if (k === 'y') { e.preventDefault(); bRef.click(); }
      else if (k === '=' || k === '+') { e.preventDefault(); mudarZoom(zoom * 1.2); } else if (k === '-') { e.preventDefault(); mudarZoom(zoom / 1.2); } return;
    }
    if (e.altKey) return;
    const f = FERRAMENTAS.find(x => x[2].toLowerCase() === k); if (f) { e.preventDefault(); return usar(f[0]); }
    const acao = { k: marcarPagina, 0: () => mudarZoom(1), pagedown: () => passar(1), pageup: () => passar(-1), home: () => ir(1), end: () => ir(total) }[k];
    if (acao) { e.preventDefault(); return acao(); }
    if (e.target.type === 'range') return;
    if (k === ' ') { if (e.target.closest?.('button')) return; e.preventDefault(); return passar(e.shiftKey ? -1 : 1); }
    if (k === 'arrowright') passar(1); if (k === 'arrowleft') passar(-1);
  };
  palco.addEventListener('wheel', e => { if (ferramenta === 'lupa' && !e.ctrlKey) { e.preventDefault(); tam.lupa = limitar(tam.lupa + (e.deltaY < 0 ? 2 : -2), ...FAIXA.lupa); guardarPref(); mostrarOpcoes(); moverLupa(); } else if (e.ctrlKey) { e.preventDefault(); mudarZoom(zoom * Math.exp(-e.deltaY * .002)); } }, { passive: false });
  let larguraAntes = 0, alturaAntes = 0, esperaTam;
  const ro = new ResizeObserver(() => {
    if (!atual || palco.offsetWidth === larguraAntes && palco.offsetHeight === alturaAntes) return;
    larguraAntes = palco.offsetWidth; alturaAntes = palco.offsetHeight; clearTimeout(esperaTam); esperaTam = setTimeout(() => { if (!fechado && !livroEl.contains(document.activeElement)) redesenhar(); }, 120);
  });
  async function fechar() {
    if (fechado) return;
    soltarFoco(); if (visiveis().at(-1) === total) terminar(); fechado = true; atualTeclas = null; ro.disconnect(); clearTimeout(esperaZoom); clearTimeout(esperaTam);
    await descarregar(); aoMudarEstado(() => {});
    raiz.hidden = true; raiz.replaceChildren(); history.replaceState(null, '', location.pathname + location.search);
    tarefa.destroy(); sair();
  }

  usar('ler'); atualizarBotoes(); bDuas.setAttribute('aria-pressed', emDupla());
  larguraAntes = palco.offsetWidth; alturaAntes = palco.offsetHeight; ro.observe(palco);
  await ir(paginaInicial, { animar: false });
  palco.focus({ preventScroll: true });
}
