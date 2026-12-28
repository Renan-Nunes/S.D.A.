// Editor de capa: mexe direto no livro 3D (arrastar, puxar pelos cantos, roda do mouse) e no painel ao lado.
import { h, bi, avisar, trocar, limitar } from './dom.js';
import { gravar, lerImagem } from './api.js';
import { paraJpeg } from './pdf.js';
import { retratos } from './cena.js';
import { desenharCapa, medirCamadas, corDetalhe, tipoDe, claro, capaPadrao, completar, FONTES, ESTAMPAS, CORES_CAPA, LOMBADAS, EFEITOS } from './capa.js';

const PAPEIS = { titulo: 'Título original', autor: 'Autor original', texto: 'Outro texto' };
const NOMES = { titulo: 'Título', autor: 'Autor', logo: 'Logo' };
// Cada modelo pronto troca só a composição; título, imagem e lombada continuam os do livro
const MODELOS = [
  ['Só a arte', { mostrarTexto: false, mostrarAutor: false, escurecer: 0, desfoque: 0 }],
  ['Pôster', { mostrarTexto: true, mostrarAutor: true, fonte: 'cartaz', tamanho: 150, autorTam: 110, corTexto: '#ffffff', autorCor: null, efeito: 'nenhum', escurecer: 55, desfoque: 0, t: { x: .08, y: .92, anc: 'base', al: 'esq' }, a: { x: null, y: null } }],
  ['Editora', { mostrarTexto: true, mostrarAutor: true, fonte: 'classica', tamanho: 85, autorTam: 90, corTexto: '#1b1411', autorCor: null, efeito: 'tarja', cor: '#f4f1ea', escurecer: 0, desfoque: 0, t: { x: .5, y: .68, anc: 'topo', al: 'centro' }, a: { x: null, y: null } }],
  ['Neblina', { mostrarTexto: true, mostrarAutor: true, fonte: 'moderna', tamanho: 115, autorTam: 100, corTexto: '#ffffff', autorCor: null, efeito: 'sombra', escurecer: 35, desfoque: 45, t: { x: .5, y: .5, anc: 'meio', al: 'centro' }, a: { x: null, y: null } }],
  ['Quadrinho', { mostrarTexto: true, mostrarAutor: true, fonte: 'hq', tamanho: 165, autorTam: 90, corTexto: '#ffe14d', autorCor: '#ffffff', efeito: 'contorno', escurecer: 0, desfoque: 0, t: { x: .5, y: .05, anc: 'topo', al: 'centro' }, a: { x: .5, y: .95, anc: 'base', al: 'centro' } }],
  ['Discreto', { mostrarTexto: true, mostrarAutor: true, fonte: 'moderna', tamanho: 62, autorTam: 80, corTexto: '#ffffff', autorCor: null, efeito: 'sombra', escurecer: 25, desfoque: 0, t: { x: .08, y: .07, anc: 'topo', al: 'esq' }, a: { x: .08, y: .94, anc: 'base', al: 'esq' } }],
];

export function criarEditor({ ficha, cena, salvar, imagens, carregarCapa, corDaBorda, concluir }) {
  let l = null, aba = 'fundo', sel = null, acao = null, sobre = null, guias = [], passado = [], futuro = [], ultimo = '', espera, esperaSalvar;
  const pincel = { cor: '#ffffff', tam: 12 };
  const imgs = () => imagens.get(l.id) || {}, fundo = () => imgs()[l.capa.base] || null, logo = () => imgs().logo || null, pecas = () => imgs().pecas || null, alt = () => 1000 / l.proporcao;
  const camadas = () => medirCamadas(l, logo(), pecas());
  const foto = () => JSON.stringify({ titulo: l.titulo, autor: l.autor, capa: l.capa });

  function pintar(completo) { cena.edicao(l.id, { sel, sobre, guias }); completo ? cena.atualizar(l.id) : cena.atualizarCapa(l.id); }
  function mudou(completo = true) { // completo: refaz também a lombada
    pintar(completo);
    clearTimeout(esperaSalvar); esperaSalvar = setTimeout(guardar, 350);
  }
  function guardar() { // um passo de desfazer por ajuste, não por pixel arrastado
    clearTimeout(esperaSalvar); if (!l) return;
    const f = foto(); if (f === ultimo) return;
    passado.push(ultimo); futuro = []; if (passado.length > 100) passado.shift(); ultimo = f; salvar(l); botoes(); miniaturas();
  }
  async function voltarPara(de, para) {
    guardar(); const f = de.pop(); if (!f) return;
    para.push(ultimo); ultimo = f; Object.assign(l, JSON.parse(f)); salvar(l); await carregarCapa(l); pintar(true); desenhar();
  }
  const botoes = () => { const d = ficha.querySelector('#desf-capa'), r = ficha.querySelector('#ref-capa'); if (d) { d.disabled = !passado.length; r.disabled = !futuro.length; } };
  const refazer = () => { mudou(); desenhar(); };
  function selecionar(k) { sel = k; if (k) aba = k === 'logo' ? 'logo' : solta(k) ? 'camadas' : 'textos'; pintar(false); desenhar(); }

  // ---------- Mexer direto na capa (pontos em 0..1000 da largura) ----------
  const dentro = (b, p, f = 14) => p[0] > b.x - f && p[0] < b.x + b.w + f && p[1] > b.y - f && p[1] < b.y + b.h + f;
  const cantos = b => [[b.x - 14, b.y - 14], [b.x + b.w + 14, b.y - 14], [b.x - 14, b.y + b.h + 14], [b.x + b.w + 14, b.y + b.h + 14]];
  function alvo(p) {
    const cs = camadas(), s = cs.find(c => c.k === sel);
    if (s && cantos(s).some(c => Math.hypot(c[0] - p[0], c[1] - p[1]) < 34)) return { tipo: 'escala', k: sel };
    const c = [...cs].reverse().find(b => dentro(b, p)); if (c) return { tipo: 'mover', k: c.k };
    return l.capa.base !== 'cor' && fundo() ? { tipo: 'fundo' } : null;
  }
  const solta = k => k === 'logo' ? l.capa.logo : /^p\d+$/.test(k || '') ? l.capa.pecas?.[+k.slice(1)] : null; // camadas em imagem
  const temPeca = papel => l.capa.base === 'arte' ? (l.capa.pecas || []).filter(p => p.papel === papel) : [];
  const caixa = k => camadas().find(c => c.k === k);
  const pos = k => {
    const c = l.capa; if (k === 'titulo') return c.t; if (solta(k)) return solta(k);
    if (c.a.y == null) { const b = caixa('autor'); c.a = { x: b.ax / 1000, y: b.y / alt(), anc: 'topo', al: b.al }; } // solta o autor de baixo do título
    return c.a;
  };
  const andar = (k, dx, dy) => { const q = pos(k); q.x += dx / 1000; q.y += dy / alt(); };
  const lerTam = k => solta(k) ? solta(k).w * 100 : k === 'titulo' ? l.capa.tamanho : l.capa.autorTam;
  function porTam(k, v) { // cresce a partir do centro
    const a = caixa(k); if (!a) return;
    if (solta(k)) solta(k).w = limitar(v / 100, .03, 1.6); else l.capa[k === 'titulo' ? 'tamanho' : 'autorTam'] = Math.round(limitar(v, 30, 320));
    if (solta(k) || k === 'autor' && l.capa.a.y == null) return;
    const b = caixa(k); andar(k, a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
  }
  function pegar(p) {
    if (pincel.ativo) { l.capa.riscos.push({ c: pincel.cor, l: pincel.tam, p: [...p] }); pintar(false); acao = { tipo: 'risco' }; return true; }
    const a = alvo(p);
    if (!a) { if (sel) selecionar(null); return false; } // sem nada embaixo: arrastar gira o livro
    if (a.k && a.k !== sel) selecionar(a.k); else if (!a.k && sel) selecionar(null);
    acao = { ...a, p, andou: false };
    if (a.tipo === 'escala') { const b = caixa(a.k); acao.c = [b.x + b.w / 2, b.y + b.h / 2]; acao.d = Math.max(20, Math.hypot(p[0] - acao.c[0], p[1] - acao.c[1])); acao.tam = lerTam(a.k); }
    if (a.tipo === 'mover') { const b = caixa(a.k); acao.c = [b.x + b.w / 2, b.y + b.h / 2]; }
    return true;
  }
  function mover(p) {
    if (!acao) return;
    if (acao.tipo === 'risco') { const r = l.capa.riscos.at(-1); if (Math.hypot(p[0] - r.p.at(-2), p[1] - r.p.at(-1)) > 3) { r.p.push(...p); pintar(false); } return; }
    const dx = p[0] - acao.p[0], dy = p[1] - acao.p[1]; if (!acao.andou && Math.hypot(dx, dy) < 6) return; acao.andou = true;
    if (acao.tipo === 'fundo') {
      const img = fundo(), e = Math.max(1000 / img.width, alt() / img.height) * l.capa.zoom / 100, fx = 1000 - img.width * e, fy = alt() - img.height * e;
      if (fx < -1) l.capa.x = limitar(l.capa.x + dx / fx * 100, 0, 100); if (fy < -1) l.capa.y = limitar(l.capa.y + dy / fy * 100, 0, 100); acao.p = p;
    } else if (acao.tipo === 'escala') porTam(acao.k, acao.tam * Math.hypot(p[0] - acao.c[0], p[1] - acao.c[1]) / acao.d);
    else { // gruda no centro e nas margens, mostrando a guia
      let x = limitar(acao.c[0] + dx, 0, 1000), y = limitar(acao.c[1] + dy, 0, alt()); const b = caixa(acao.k); guias = [];
      if (Math.abs(x - 500) < 16) { x = 500; guias.push(['v', 500]); } else if (Math.abs(x - b.w / 2 - 80) < 14) { x = 80 + b.w / 2; guias.push(['v', 80]); } else if (Math.abs(x + b.w / 2 - 920) < 14) { x = 920 - b.w / 2; guias.push(['v', 920]); }
      if (Math.abs(y - alt() / 2) < 16) { y = alt() / 2; guias.push(['h', y]); }
      andar(acao.k, x - b.x - b.w / 2, y - b.y - b.h / 2);
    }
    pintar(false);
  }
  function largar() { const a = acao; acao = null; guias = []; if (!a) return; if (a.tipo !== 'risco' && !a.andou) return pintar(false); mudou(false); guardar(); desenhar(); }
  function roda(p, delta) {
    if (pincel.ativo) return;
    const f = Math.exp(-delta * .0012), a = alvo(p), k = sel && caixa(sel) && (dentro(caixa(sel), p, 40) ? sel : null) || a?.k;
    if (k) porTam(k, lerTam(k) * f); else if (a) l.capa.zoom = Math.round(limitar(l.capa.zoom * f, 100, 400)); else return;
    mudou(false); clearTimeout(espera); espera = setTimeout(desenhar, 250);
  }
  function passar(p) { // cursor e contorno ao passar o mouse
    if (pincel.ativo) return 'crosshair';
    const a = p && alvo(p), k = a?.k || null; if (k !== sobre) { sobre = k; pintar(false); }
    if (!a) return 'var(--clica)'; if (a.tipo !== 'escala') return 'move';
    const c = caixa(a.k); return (p[0] < c.x + c.w / 2) === (p[1] < c.y + c.h / 2) ? 'nwse-resize' : 'nesw-resize';
  }

  // ---------- Imagens ----------
  async function enviarImagem(f, tipo) {
    try {
      const bmp = await createImageBitmap(f), max = tipo === 'logo' ? 900 : 1600, e = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
      cv.width = Math.max(1, bmp.width * e | 0); cv.height = Math.max(1, bmp.height * e | 0); const x = cv.getContext('2d');
      if (tipo !== 'logo') { x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); } x.drawImage(bmp, 0, 0, cv.width, cv.height);
      const g = imagens.get(l.id) || {}; imagens.set(l.id, g);
      if (tipo === 'logo') {
        await gravar(l.id, 'capa-logo.png', await new Promise(r => cv.toBlob(r, 'image/png')));
        g.logo = await createImageBitmap(cv); if (!l.temLogo) l.capa.logo = { ...l.capa.logo, ...lugarDoTitulo() }; mostrarPapel('titulo', false); l.temLogo = true; l.capa.logo.ver = true; sel = 'logo'; aba = 'logo';
      } else {
        await gravar(l.id, 'capa-imagem.jpg', await paraJpeg(cv, .9)); g.imagem = await createImageBitmap(cv); l.temImagem = true; g.arte = g.pecas = null; l.separado = null;
        Object.assign(l.capa, { base: 'imagem', zoom: 100, x: 50, y: 50, lombada: corDaBorda(cv) });
      }
      salvar(l); await carregarCapa(l); refazer(); if (tipo !== 'logo') separarAgora();
    } catch (e) { console.error(e); avisar(tipo === 'logo' && /Não encontrado/.test(e.message) ? 'Para usar logo, feche a Estante, espere um minuto e abra de novo.' : 'Não foi possível usar essa imagem. Tente um arquivo JPG ou PNG.', true); }
  }
  function lugarDoTitulo() { // o primeiro logotipo entra onde o título estava
    const b = camadas().filter(k => k.k === 'titulo' || solta(k.k)?.papel === 'titulo').sort((a, b) => b.w * b.h - a.w * a.h)[0];
    return b ? { x: (b.x + b.w / 2) / 1000, y: (b.y + b.h / 2) / alt(), w: limitar(b.w / 1000, .4, .9) } : {};
  }
  const escolherArquivo = tipo => { const i = h('input', { type: 'file', accept: 'image/*', onchange: () => i.files[0] && enviarImagem(i.files[0], tipo) }); i.click(); };

  // ---------- Separar arte, título e autor ----------
  let separando = null;
  async function separarAgora(pedido = false) {
    const livro = l, origem = l.capa.base === 'imagem' || l.capa.base === 'arte' && l.separado?.base === 'imagem' ? 'imagem' : 'pagina'; if (separando) return;
    const passo = t => { separando = t; if (l === livro) { const e = ficha.querySelector('#separando'); e ? e.textContent = t : desenhar(); } };
    try {
      passo('Preparando o identificador…');
      const { separar } = await import('./separar.js'), g = imagens.get(livro.id), img = g[origem] ??= await lerImagem(livro.id, origem === 'imagem' ? 'capa-imagem.jpg' : 'capa-original.jpg');
      const r = await separar(img, livro, passo); if (l !== livro) return; // fechou o editor no meio
      if (!r) { livro.separado = { base: origem, vazio: true }; salvar(livro); if (pedido) avisar('Não achei texto nesta capa para separar.'); return; }
      const larg = Math.max(...r.pecas.map(p => p.tela.width)), folha = document.createElement('canvas'); folha.width = larg; folha.height = r.pecas.reduce((s, p) => s + p.tela.height + 2, 0);
      const c = livro.capa, A = alt(), e = Math.max(1000 / img.width, A / img.height) * c.zoom / 100, iw = img.width * e, ih = img.height * e, ox = (1000 - iw) * c.x / 100, oy = (A - ih) * c.y / 100; let y = 0;
      const novas = r.pecas.map(p => { // da posição na imagem para a posição na capa, que pode estar cortada
        folha.getContext('2d').drawImage(p.tela, 0, y); const q = { papel: p.papel, texto: p.texto, ver: true, x: (ox + p.x * iw) / 1000, y: (oy + p.y * ih) / A, w: p.w * iw / 1000, r: [0, y, p.tela.width, p.tela.height] }; y += p.tela.height + 2; return q;
      });
      await gravar(livro.id, 'capa-arte.jpg', await paraJpeg(r.arte, .95)); await gravar(livro.id, 'capa-pecas.png', await new Promise(k => folha.toBlob(k, 'image/png')));
      g.arte = await createImageBitmap(r.arte); g.pecas = await createImageBitmap(folha);
      guardar(); if (livro.separado !== undefined) passado = [], futuro = []; // os passos antigos apontam para as peças de antes
      livro.separado = { base: origem, pecas: structuredClone(novas) }; Object.assign(livro.capa, { base: 'arte', pecas: novas });
      const a = r.pecas.find(p => p.papel === 'autor'); if (!livro.autor && a?.conf > .8) livro.autor = a.texto.toLowerCase().replace(/(^|[\s.])\p{L}/gu, m => m.toUpperCase());
      salvar(livro); await carregarCapa(livro); if (l === livro) { mudou(); if (pedido) aba = 'camadas'; }
    } catch (e) { console.error(e); if (l === livro) avisar(/Não encontrado/.test(e.message) ? 'Para separar a capa em camadas, feche a Estante, espere um minuto e abra de novo.' : 'Não foi possível separar esta capa.', true); }
    finally { separando = null; if (l === livro) desenhar(); }
  }
  function mostrarPapel(papel, v) { // título e autor podem vir da capa original ou ser texto escrito
    const ps = temPeca(papel), k = papel === 'titulo' ? 'mostrarTexto' : 'mostrarAutor';
    if (!v) { ps.forEach(p => { p.ver = false; }); l.capa[k] = false; sel = null; }
    else if (ps.length) { ps.forEach(p => { p.ver = true; }); sel = null; } else { l.capa[k] = true; sel = papel; }
  }
  const papelVisivel = papel => l.capa[papel === 'titulo' ? 'mostrarTexto' : 'mostrarAutor'] || temPeca(papel).some(p => p.ver);
  function escreverPor(papel, v) { temPeca(papel).forEach(p => { p.ver = !v; }); l.capa[papel === 'titulo' ? 'mostrarTexto' : 'mostrarAutor'] = v; sel = v ? papel : null; }
  function modelo(c, m) { // o modelo escreve título e autor de novo, então esconde os originais
    return { ...c, ...structuredClone(m), pecas: c.pecas?.map(p => p.papel === 'texto' ? p : { ...p, ver: false }) };
  }

  // ---------- Painel ----------
  const seg = (nome, ops, valor, f) => h('div', { class: 'seg', role: 'group', 'aria-label': nome }, ops.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === valor), onclick: () => f(v) }, t)));
  const cor = (nome, ler, por, completo = true) => h('label', { class: 'campo' }, nome, h('input', { type: 'color', value: ler, oninput: e => { por(e.target.value); mudou(completo); } }));
  const faixa = (nome, valor, min, max, por) => h('label', { class: 'campo' }, nome, h('input', { type: 'range', min, max, value: valor, oninput: e => { por(+e.target.value); mudou(false); } }));
  const marca = (nome, id, valor, por) => h('label', { class: 'caixa' }, h('input', { type: 'checkbox', id, checked: valor, onchange: e => { por(e.target.checked); refazer(); } }), nome);
  const lista = (nome, valor, ops, por) => h('label', { class: 'campo' }, nome, h('select', { onchange: e => { por(e.target.value); mudou(); } }, ops.map(([v, t]) => h('option', { value: v, selected: v === valor }, t))));
  function posicoes(k) { // nove posições prontas
    const q = solta(k) ? null : k === 'titulo' ? l.capa.t : l.capa.a;
    return h('div', { class: 'campo' }, 'Posição', h('div', { class: 'nove', role: 'group', 'aria-label': 'Posição' }, ['topo', 'meio', 'base'].flatMap((anc, i) => ['esq', 'centro', 'dir'].map((al, j) => {
      const x = [.08, .5, .92][j], y = [.07, .5, .93][i], ativo = q && q.y != null && Math.abs(q.x - x) < .01 && Math.abs(q.y - y) < .01;
      return h('button', { type: 'button', 'aria-label': `${['Em cima', 'No meio', 'Embaixo'][i]}, ${['à esquerda', 'ao centro', 'à direita'][j]}`, 'aria-pressed': String(!!ativo), onclick: () => {
        if (solta(k)) { const b = caixa(k), s = solta(k); if (!b) return; s.x = [.07 + b.w / 2000, .5, .93 - b.w / 2000][j]; s.y = [.06 + b.h / 2 / alt(), .5, .94 - b.h / 2 / alt()][i]; }
        else l.capa[k === 'titulo' ? 't' : 'a'] = { x, y, anc, al };
        refazer();
      } });
    }))));
  }

  const ABAS = {
    fundo: ['Fundo', c => [
      seg('Fundo da capa', [['pagina', 'Página 1'], ['imagem', 'Imagem'], ...(l.separado && !l.separado.vazio ? [['arte', 'Arte']] : []), ['cor', 'Cor']], c.base, async v => {
        if (v === 'imagem' && !l.temImagem) return escolherArquivo('fundo');
        c.base = v; if (v === 'arte') c.pecas ||= structuredClone(l.separado.pecas); if (v === 'cor') { c.mostrarTexto = true; c.lombada = c.cor; } await carregarCapa(l); refazer();
      }),
      ...(c.base === 'cor' ? [
        h('div', { class: 'cores' }, CORES_CAPA.map(v => h('button', { class: 'cor', style: { '--c': v }, 'aria-label': 'Cor ' + v, 'aria-pressed': String(v === c.cor), onclick: () => { c.cor = c.lombada = v; if (claro(v) === claro(c.corTexto)) c.corTexto = c.cor2 = claro(v) ? '#13213b' : '#ffffff'; refazer(); } }))),
        lista('Estampa', c.estampa, Object.entries(ESTAMPAS), v => { c.estampa = v; }),
        h('div', { class: 'dupla' }, cor('Cor principal', c.cor, v => { c.cor = v; }), cor('Cor da estampa', c.cor2, v => { c.cor2 = v; }))]
        : [h('p', { class: 'sub' }, 'Arraste a imagem no livro para enquadrar. A roda do mouse aproxima.'),
          c.base === 'imagem' && h('button', { class: 'bt linha', onclick: () => escolherArquivo('fundo') }, 'Trocar imagem'),
          faixa('Aproximar', c.zoom, 100, 400, v => { c.zoom = v; }), faixa('Desfocar', c.desfoque, 0, 100, v => { c.desfoque = v; })]),
      faixa('Escurecer', c.escurecer, 0, 90, v => { c.escurecer = v; })]],
    textos: ['Textos', c => {
      const k = sel === 'autor' ? 'autor' : 'titulo', ver = k === 'titulo' ? c.mostrarTexto : c.mostrarAutor;
      return [
        h('label', { class: 'campo' }, 'Título', h('input', { id: 'capa-titulo', value: l.titulo, maxLength: 160, oninput: e => { l.titulo = e.target.value; mudou(); }, onchange: e => { l.titulo = e.target.value.trim() || 'Sem título'; mudou(); } })),
        h('label', { class: 'campo' }, 'Autor', h('input', { id: 'capa-autor', value: l.autor, maxLength: 120, oninput: e => { l.autor = e.target.value; mudou(); } })),
        h('div', {}, marca('Mostrar título na capa', 'ver-titulo', papelVisivel('titulo'), v => mostrarPapel('titulo', v)),
          marca('Mostrar autor na capa', 'ver-autor', papelVisivel('autor'), v => mostrarPapel('autor', v)),
          marca('Mostrar autor na lombada', 'ver-autor-lombada', c.autorLombada, v => { c.autorLombada = v; cena.lombada(); })),
        h('hr'), seg('Texto em edição', [['titulo', 'Título'], ['autor', 'Autor']], k, v => selecionar(v)),
        temPeca(k).length > 0 && marca(k === 'titulo' ? 'Escrever o título com outra letra' : 'Escrever o autor com outra letra', 'reescrever', ver, v => escreverPor(k, v)),
        ...(ver ? [
          k === 'autor' && !l.autor && h('p', { class: 'sub' }, 'Escreva o nome do autor acima para ele aparecer.'),
          h('p', { class: 'sub' }, 'Arraste no livro para mover e puxe os cantos para mudar o tamanho.'),
          posicoes(k),
          k === 'autor' && c.a.y != null && c.mostrarTexto && h('button', { class: 'bt linha', onclick: () => { c.a = { x: null, y: null }; refazer(); } }, 'Voltar para baixo do título'),
          h('div', { class: 'dupla' }, k === 'titulo' && lista('Letra', c.fonte, Object.entries(FONTES).map(([f, v]) => [f, v[0]]), v => { c.fonte = v; }), k === 'titulo' ? cor('Cor', c.corTexto, v => { c.corTexto = v; }) : cor('Cor', c.autorCor || c.corTexto, v => { c.autorCor = v; }, false)),
          faixa('Tamanho', lerTam(k), 30, 320, v => porTam(k, v)),
          k === 'titulo' && lista('Efeito', c.efeito, Object.entries(EFEITOS), v => { c.efeito = v; setTimeout(desenhar); }),
          k === 'titulo' && c.efeito === 'tarja' && c.base !== 'cor' && cor('Cor da tarja', c.cor, v => { c.cor = v; }, false)] : [h('p', { class: 'sub' }, temPeca(k).some(p => p.ver) ? 'Está com a letra original da capa. Arraste no livro para mover.' : `${NOMES[k]} escondido na capa.`)])];
    }],
    camadas: ['Camadas', c => {
      const arte = c.base === 'arte', ps = arte ? c.pecas || [] : [], s = solta(sel), unica = p => temPeca(p.papel).length === 1, nome = p => ((p.papel === 'titulo' && unica(p) && l.titulo) || (p.papel === 'autor' && unica(p) && l.autor) || p.texto || PAPEIS[p.papel]).slice(0, 60);
      return [
        separando ? h('p', { class: 'aguarde', id: 'separando', role: 'status' }, separando) : c.base !== 'cor' && h('button', { class: 'bt linha', id: 'separar', onclick: () => separarAgora(true) }, arte ? 'Identificar de novo' : 'Separar arte, título e autor'),
        ps.length > 0 && h('ul', { class: 'camadas' }, ps.map((p, i) => h('li', { class: sel === 'p' + i ? 'atual' : '' },
          h('input', { type: 'checkbox', checked: p.ver, 'aria-label': `Mostrar ${nome(p)}`, onchange: e => { p.ver = e.target.checked; sel = p.ver ? 'p' + i : null; refazer(); } }),
          h('button', { type: 'button', onclick: () => { p.ver = true; selecionar('p' + i); mudou(); } }, h('b', {}, PAPEIS[p.papel]), h('small', {}, nome(p))))), h('li', {}, h('span', {}, h('b', {}, 'Arte'), h('small', {}, 'Fundo sem os textos'))))
        || !separando && h('p', { class: 'sub' }, 'O app encontra o título e o autor na imagem e transforma cada um em uma peça que dá para mover ou esconder.'),
        s && s !== c.logo && posicoes(sel), s && s !== c.logo && faixa('Tamanho', lerTam(sel), 3, 160, v => porTam(sel, v))];
    }],
    logo: ['Logo', c => [
      h('p', { class: 'sub' }, 'Suba o logotipo em um arquivo separado. PNG com fundo transparente fica melhor.'),
      h('button', { class: 'bt ' + (l.temLogo ? 'linha' : 'forte'), id: 'por-logo', onclick: () => escolherArquivo('logo') }, l.temLogo ? 'Trocar logotipo' : 'Subir logotipo'),
      l.temLogo && h('div', {}, marca('Mostrar logotipo', 'ver-logo', c.logo.ver, v => { c.logo.ver = v; sel = v ? 'logo' : null; }),
        marca('Mostrar título na capa', 'ver-titulo-logo', papelVisivel('titulo'), v => mostrarPapel('titulo', v))),
      ...(l.temLogo && c.logo.ver ? [h('p', { class: 'sub' }, 'Arraste no livro para mover e puxe os cantos para mudar o tamanho.'), posicoes('logo'), faixa('Tamanho', lerTam('logo'), 8, 140, v => porTam('logo', v))] : [])]],
    livro: ['Livro', c => [
      h('button', { type: 'button', class: 'auto', id: 'lombada-auto', 'aria-pressed': String(c.modelo === 'auto'), onclick: () => tipo('auto') }, 'Automático', h('small', {}, l.detectado ? `Identificado: ${LOMBADAS[l.detectado]}` : 'Identificando…')),
      h('div', { class: 'lombadas' }, Object.entries(LOMBADAS).map(([k, nome]) => h('button', { type: 'button', 'data-lombada': k, 'aria-pressed': String(c.modelo === k), class: tipoDe(l) === k ? 'emuso' : '', onclick: () => tipo(k) }, h('canvas', { width: 208, height: 260 }), nome))),
      h('div', { class: 'dupla' }, cor('Cor da lombada', c.lombada, v => { c.lombada = v; }), cor('Cor dos detalhes', c.destaque || (tipoDe(l) === 'classica' ? '#e0b765' : corDetalhe(l)), v => { c.destaque = v; }))]],
    desenho: ['Desenho', c => [
      h('p', { class: 'sub' }, 'Risque direto no livro. Fora da capa, arraste para girar.'),
      h('div', { class: 'dupla' }, h('label', { class: 'campo' }, 'Cor do traço', h('input', { type: 'color', value: pincel.cor, oninput: e => { pincel.cor = e.target.value; } })),
        h('label', { class: 'campo' }, 'Traço', h('input', { type: 'range', min: 3, max: 70, value: pincel.tam, oninput: e => { pincel.tam = +e.target.value; } }))),
      h('button', { class: 'bt linha', disabled: !c.riscos.length, onclick: () => { c.riscos = []; refazer(); } }, 'Limpar desenho')]],
  };
  function tipo(v) { l.capa.modelo = v; refazer(); cena.lombada(); }
  function irPara(k) {
    aba = k; if (k !== 'textos') sel = null; else sel = l.capa.mostrarTexto ? 'titulo' : null; if (k === 'logo' && l.capa.logo.ver && logo()) sel = 'logo';
    k === 'livro' ? cena.lombada() : cena.frente(); pintar(false); desenhar(); ficha.scrollTop = 0;
  }

  function desenhar() {
    if (!l) return;
    const topo = ficha.scrollTop, rol = ficha.querySelector('.prontos')?.scrollLeft || 0, foco = ficha.contains(document.activeElement) && document.activeElement.id, c = l.capa; pincel.ativo = aba === 'desenho';
    trocar(ficha,
      h('div', { class: 'linha-t' }, h('h2', {}, 'Editar capa'), bi('desfazer', 'Desfazer (Ctrl+Z)', () => voltarPara(passado, futuro), { id: 'desf-capa' }), bi('refazer', 'Refazer (Ctrl+Y)', () => voltarPara(futuro, passado), { id: 'ref-capa' }), bi('fechar', 'Concluir edição', () => concluir(l))),
      h('div', { class: 'prontos', role: 'group', 'aria-label': 'Modelos prontos' }, MODELOS.map(([nome, m], i) => h('button', { type: 'button', 'data-modelo': i, onclick: () => { l.capa = modelo(c, m); sel = null; cena.frente(); refazer(); } }, h('canvas', { width: 10, height: 10 }), nome))),
      separando && aba !== 'camadas' && h('p', { class: 'aguarde', id: 'separando', role: 'status' }, separando),
      h('div', { class: 'abas-ed', role: 'group', 'aria-label': 'O que editar' }, Object.entries(ABAS).map(([k, [nome]]) => h('button', { type: 'button', id: 'aba-' + k, 'aria-pressed': String(k === aba), onclick: () => irPara(k) }, nome))),
      h('div', { class: 'secao' }, ABAS[aba][1](c).filter(Boolean)),
      h('div', { class: 'fim' }, h('button', { class: 'bt perigo', id: 'capa-original', onclick: async () => { const { modelo, lombada } = c; l.capa = capaPadrao({ modelo, lombada, base: l.detectado === 'caderno' && c.base === 'cor' ? 'cor' : 'pagina' }); completar(l); sel = null; await carregarCapa(l); refazer(); } }, 'Voltar à capa original'),
        h('button', { class: 'bt forte', id: 'capa-pronta', onclick: () => concluir(l) }, 'Pronto')));
    ficha.scrollTop = topo; ficha.querySelector('.prontos').scrollLeft = rol; if (foco) document.getElementById(foco)?.focus({ preventScroll: true });
    botoes(); miniaturas();
  }
  let vezMini = 0;
  function miniaturas() { // depois de mostrar o painel, para ele não travar
    const vez = ++vezMini;
    requestAnimationFrame(() => {
      if (vez !== vezMini || !l || !ficha.querySelector('.prontos')) return;
      for (const b of ficha.querySelectorAll('[data-modelo]')) desenharCapa(b.querySelector('canvas'), { ...l, capa: modelo(l.capa, MODELOS[b.dataset.modelo][1]) }, fundo(), 150, { logo: logo(), pecas: pecas() });
      const bs = [...ficha.querySelectorAll('.lombadas button')];
      if (bs.length) retratos(l, fundo(), bs.map(b => b.dataset.lombada), logo(), pecas()).forEach((cv, i) => bs[i].querySelector('canvas').replaceWith(cv));
    });
  }

  return {
    abrir(livro) { l = livro; aba = 'fundo'; sel = null; passado = []; futuro = []; ultimo = foto(); cena.modoDesenho(true); desenhar(); pintar(true); if (!l.separado && l.capa.base !== 'cor' && l.capa.base !== 'arte') separarAgora(); },
    fechar() { if (!l) return; guardar(); const id = l.id; l = null; pincel.ativo = false; cena.modoDesenho(false); cena.edicao(id, null); cena.atualizar(id); },
    get aberto() { return !!l; },
    tecla(e) { // devolve true quando tratou a tecla
      if (!l) return false; const digitando = e.target.matches('input:not([type=range],[type=checkbox],[type=color]),select'), k = e.key.toLowerCase();
      if (e.ctrlKey && (k === 'z' || k === 'y') && !digitando) { e.preventDefault(); k === 'y' || e.shiftKey ? voltarPara(futuro, passado) : voltarPara(passado, futuro); return true; }
      if (digitando || !sel || e.target.type === 'range') return false;
      const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k], n = e.shiftKey ? 25 : 5;
      if (d) { e.preventDefault(); andar(sel, d[0] * n, d[1] * n); mudou(false); return true; }
      if (k === 'delete') { const q = sel; sel = null; solta(q) ? solta(q).ver = false : l.capa[q === 'titulo' ? 'mostrarTexto' : 'mostrarAutor'] = false; refazer(); return true; }
      if (k === 'escape') { selecionar(null); return true; }
      return false;
    },
    pegar, mover, largar, roda, passar,
  };
}
