// Estante 3D: parede, prateleiras e um objeto por livro.
import * as T from 'three';
import { desenharCapa, desenharLombada, tipoDe } from './capa.js';
import { limitar, semMovimento } from './dom.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { criarMoveis, tabua, materiaisLivro, montarLivro, sombraDeContato, marcaPagina, ajustarSombra, selos, mostrarSelos } from './modelos.js';

const PASSO_Y = 3.05, CELULA = 2.4, ALTURA_OLHO = 2, FOCO_Z = 4, FOV = 30, GIRO = .5, FUNDO_Z = -1.3, FRENTE_Z = 1.05;

const ALTURA = { hq: 2.4, manga: 1.95, caderno: 2.15 }; // mangá é livro de bolso; HQ é maior e mais fina
export function medidas(livro) {
  const tipo = tipoDe(livro); let h = ALTURA[tipo] || 2.3, w = h * livro.proporcao;
  if (w > 2.05) { w = 2.05; h = w / livro.proporcao; }
  return { w, h, t: limitar(.17 + livro.paginas * (tipo === 'hq' ? .0008 : .0011), .2, .7) };
}

// Miniaturas do editor: o próprio modelo 3D do livro em cada tipo
let estudio;
export function retratos(livro, img, tipos, logo = null, pecas = null) {
  if (!estudio) {
    const r = new T.WebGLRenderer({ antialias: true, alpha: true }), c = new T.Scene(), cam = new T.PerspectiveCamera(19.5, .8, .1, 50);
    r.setPixelRatio(1); r.setSize(208, 260, false); r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.05;
    const g = new T.PMREMGenerator(r); c.environment = g.fromScene(new RoomEnvironment(), .04).texture; c.environmentIntensity = .5; g.dispose();
    const l = new T.DirectionalLight('#fff3e0', 2.4); l.position.set(-1.5, 3, 6); c.add(l, new T.HemisphereLight('#ffffff', '#4a3a30', .9)); cam.position.set(0, 1.3, 7.8); cam.lookAt(0, 0, 0);
    estudio = { r, c, cam };
  }
  const { r, c, cam } = estudio;
  return tipos.map(modelo => {
    const l = { ...livro, capa: { ...livro.capa, modelo } }, o = { livro: l, corpo: new T.Group(), dobra: new T.Group(), ...materiaisLivro(), ...medidas(l) }, g = new T.Group(); g.add(o.corpo, o.dobra); montarLivro(o);
    const tex = f => { const cv = document.createElement('canvas'); f(cv); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
    o.frente.map = tex(cv => desenharCapa(cv, l, img, 260, { logo, pecas })); o.dorso.map = tex(cv => desenharLombada(cv, l, o.t, o.h, modelo, 700)); o.cor.color.set(l.capa.lombada);
    g.rotation.y = .95; c.add(g); r.render(c, cam); c.remove(g);
    const saida = document.createElement('canvas'); saida.width = 208; saida.height = 260; saida.getContext('2d').drawImage(r.domElement, 0, 0);
    g.traverse(m => m.geometry?.dispose()); for (const m of [o.frente, o.dorso, o.cor]) { m.map?.dispose(); m.dispose(); }
    return saida;
  });
}

export function criarCena(canvas, acoes) {
  const render = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  render.shadowMap.autoUpdate = false; // a sombra só é refeita quando algo se move de verdade
  render.shadowMap.enabled = true; render.shadowMap.type = T.VSMShadowMap;
  render.setClearColor('#1d2021'); render.toneMapping = T.NeutralToneMapping; render.toneMappingExposure = 1.02;
  const cena = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 1, .1, 100);

  const pmrem = new T.PMREMGenerator(render); cena.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; cena.environmentIntensity = .5; pmrem.dispose();
  // Luz principal quente e difusa pela esquerda; um contraluz fraco e frio separa os livros do fundo
  const sol = new T.DirectionalLight('#ffe6c6', 2.1); sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024); sol.shadow.bias = -.0004; sol.shadow.normalBias = .03; sol.shadow.radius = 8; sol.shadow.blurSamples = 12; sol.shadow.intensity = .5;
  const contra = new T.DirectionalLight('#cfdcff', .45); contra.position.set(8, 3, 6);
  cena.add(sol, sol.target, contra, new T.HemisphereLight('#fff0dc', '#4a2e1f', .85));

  const { matMovel, matFundo, matAlto, matPenumbra } = criarMoveis(), movel = new T.Group(); cena.add(movel);
  const semSombra = new T.MeshDepthMaterial({ depthWrite: false, colorWrite: false }); // o móvel recebe sombra mas não faz: a dele já está pintada, sem linha dura
  let assinatura = '', sombraSuja = true, conta = 0;
  function montarMovel(meia, nichos, divisoes) { // prateleiras de ponta a ponta e fundo iluminado
    const nova = [meia.toFixed(2), nichos, ...divisoes.map(d => d.toFixed(2))].join('/'); if (nova === assinatura) return; assinatura = nova; sombraSuja = true;
    movel.traverse(m => m.geometry?.dispose()); movel.clear();
    const prof = FRENTE_Z - FUNDO_Z, zc = (FRENTE_Z + FUNDO_Z) / 2, E = .075;
    const por = (m, x, y, z) => { m.position.set(x, y, z); m.customDepthMaterial = semSombra; movel.add(m); return m; };
    const fundo = (y, a, mat, v0 = 0, v1 = 1, sombra = true) => { const f = por(new T.Mesh(new T.PlaneGeometry(meia * 2, a), mat), 0, y, FUNDO_Z + .01), uv = f.geometry.attributes.uv; f.receiveShadow = sombra; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * meia * 2 / 3, v0 + (v1 - v0) * uv.getY(k)); };
    fundo(6, 12, matAlto); // a parede sobe inteira por trás do cabeçalho
    for (let i = 1; i <= nichos; i++) por(tabua(meia * 2, E, prof, matMovel), 0, PASSO_Y - i * PASSO_Y - E / 2, zc).castShadow = false;
    for (let i = 0; i < nichos; i++) {
      if (i) { // o alto do nicho não recebe sombra: seria a dos livros de cima vazando pela prateleira
        const S = .55, corte = 1 - S / PASSO_Y;
        fundo((1 - i) * PASSO_Y - S / 2, S, matFundo, corte, 1, false); fundo(-i * PASSO_Y + (PASSO_Y - S) / 2, PASSO_Y - S, matFundo, 0, corte);
      }
      const s = por(new T.Mesh(new T.PlaneGeometry(meia * 2, 1.5), matPenumbra), 0, -i * PASSO_Y + .003, FUNDO_Z + .76); s.rotation.x = -Math.PI / 2;
      for (const x of divisoes) por(tabua(PASSO_Y - E, .06, prof - .04, matMovel, false), x, (.5 - i) * PASSO_Y - E / 2, zc - .03).castShadow = false;
    }
  }
  // Destaque do bloco: escurece em volta e acende um contorno
  const matBloco = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { r: { value: new T.Vector4() }, f: { value: 0 } },
    vertexShader: 'varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position, 1.); p = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec2 p; uniform vec4 r; uniform float f; void main(){ vec2 q = abs(p - r.xy) - r.zw + .12; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .12; float fora = smoothstep(0., .7, d) * .62, fio = exp(-abs(d) * 26.) * .75 + exp(-abs(d) * 5.) * .16; float a = f * max(fora, fio); gl_FragColor = vec4(mix(vec3(.02, .01, .006), vec3(.71, .56, .776), fio / (fio + fora + .001)), a); }' });
  const moldura = new T.Mesh(new T.PlaneGeometry(200, 200), matBloco); moldura.position.z = FRENTE_Z; moldura.renderOrder = 5; moldura.visible = false; cena.add(moldura);
  const veu = new T.Mesh(new T.PlaneGeometry(80, 80), new T.MeshBasicMaterial({ color: '#060403', transparent: true, opacity: 0, depthWrite: false }));
  veu.position.z = 1.9; veu.visible = false; cena.add(veu);

  const livros = new Map(); // id -> objeto da estante
  let ordem = [], foco = null, sobre = null, aberto = false, desenhando = false, desloc = { x: 0, y: 0 }, escalaFoco = 1.5;
  let larg = 1, alt = 1, visH = 7.6, dist = 14, colunas = 1, linhas = 1, camY = 0, jaAbriu = false, alvoY = 0, topoY = 0, fundoY = 0, rodando = false, antes = 0, ativa = true, olhoX = 0, alvoOlhoX = 0, soLombadas = false, modo = 'capas', carr = 0, faixas = [], faixaAlvo = null, cabPx = 76, ligados = {}, qualidade = 1, lentos = 0, tamanho = '', pendente = null;
  const nitidos = []; // últimos livros com a capa em alta: voltar a eles não repinta nada
  // Muitos livros: a estante afasta e se divide em blocos; o bloco sob o mouse aproxima
  let muitos = false, afasta = 1, blocos = [], bloco = null, camX = 0, d = 14, cab = 0, esperaBloco, candidato = null, trocou = 0;

  function criarLivro(livro) {
    const g = new T.Group(), corpo = new T.Group(), dobra = new T.Group(), fitas = new T.Group(); g.add(corpo, dobra, fitas); cena.add(g);
    const o = { livro, g, corpo, dobra, fitas, ...materiaisLivro(), ...medidas(livro), tipo: tipoDe(livro), res: 0, img: null, casa: new T.Vector3(),
      ry: GIRO, rx: 0, rz: 0, giro: GIRO, tomba: 0, esc: 1, chao: 0, alvoRy: GIRO, alvoRx: 0, abre: 0, alvoAbre: 0, visivel: true, novo: true };
    montarLivro(o); selos(o); o.sombra = sombraDeContato(o); cena.add(o.sombra);
    livros.set(livro.id, o);
    pintar(o, 400); marcar(o);
    return o;
  }

  // Depois de ir para a placa de vídeo, a cópia do desenho é solta: com muitos livros eram centenas de MB parados
  const telaLeve = () => { const t = new T.CanvasTexture(document.createElement('canvas')); t.colorSpace = T.SRGBColorSpace; t.onUpdate = () => { t.image.width = t.image.height = 0; }; return t; };
  function pintarCapa(o) { o.sujo = false; desenharCapa(o.frente.map.image, o.livro, o.img, o.res, { logo: o.logo, pecas: o.pecas, edicao: o.edicao }); o.frente.map.needsUpdate = true; }
  function nitidez(o, res) { // só troca a definição da capa; a lombada fica como está
    if (o.res >= res) return;
    pintar(o, res, false); nitidos.push(o); if (nitidos.length > 3) { const v = nitidos.shift(); if (v !== foco && livros.has(v.livro.id) && !nitidos.includes(v)) pintar(v, 400, false); }
  }
  function pintar(o, res, tudo = true) {
    if (o.leve) { o.quer = res; return acoes.recarregar(o.livro.id); } // as imagens foram soltas: busca, pinta e solta de novo
    sombraSuja = true;
    if (o.tipo !== tipoDe(o.livro)) { // trocar o tipo muda também o tamanho do livro
      o.tipo = tipoDe(o.livro); Object.assign(o, medidas(o.livro)); montarLivro(o); selos(o); ajustarSombra(o); marcar(o);
      o.dorso.map?.dispose(); // a imagem da lombada muda de tamanho: a placa de vídeo precisa recriá-la
      organizar();
    }
    if (o.res !== res) { // tamanho novo exige textura nova na placa de vídeo
      o.frente.map?.dispose();
      o.frente.map = telaLeve(); o.frente.map.anisotropy = render.capabilities.getMaxAnisotropy();
      o.frente.needsUpdate = true; o.res = res;
    }
    pintarCapa(o); if (!tudo) return acordar();
    if (!o.dorso.map) { o.dorso.map = telaLeve(); o.dorso.map.anisotropy = 8; }
    desenharLombada(o.dorso.map.image, o.livro, o.t, o.h, tipoDe(o.livro), 960);
    o.dorso.map.needsUpdate = true;
    o.cor.color.set(o.livro.capa.lombada);
    acordar();
  }

  function marcar(o) { // adesivos coloridos na altura da página marcada
    for (const f of o.fitas.children) { f.geometry.dispose(); f.material.dispose(); }
    o.fitas.clear();
    for (const m of o.livro.marcadores) o.fitas.add(marcaPagina(o, m));
    acordar();
  }

  function medir(k) { afasta = k; visH = Math.max(7.4, 5.6 / (larg / alt)) * k; dist = visH / 2 / Math.tan(FOV * Math.PI / 360); const topo = document.querySelector('#topo').offsetHeight; if (topo) cabPx = topo - 8; cab = cabPx / alt * visH; } // cabeçalho escondido: vale a última medida
  function repartir(util) { // blocos lado a lado, cada um com algumas prateleiras; enche um bloco antes de passar ao próximo
    const nb = larg > alt ? 3 : 2, filas = Math.max(2, Math.floor((visH - cab) / afasta / PASSO_Y)), W = util / nb, folga = .3, livre = W - folga * 2;
    let b = -1, f = filas, x = Infinity, lugar = 0; blocos = [];
    const vagas = Math.max(2, Math.floor(livre / 2.1));
    for (const o of ordem) {
      if (soLombadas ? x + o.t > livre : lugar >= vagas || b < 0) {
        x = 0; lugar = 0;
        if (++f >= filas) { f = 0; b++; const faixa = Math.floor(b / nb); blocos.push({ x: -util / 2 + (b % nb + .5) * W, y: PASSO_Y * (1 - faixa * filas) - .075 - filas * PASSO_Y / 2, w: W, h: filas * PASSO_Y, faixa }); }
      }
      const B = blocos[b], y = -(B.faixa * filas + f) * PASSO_Y + o.h / 2, x0 = B.x - livre / 2;
      if (soLombadas) { o.casa.set(x0 + x + o.t / 2, y, .9 - o.w / 2); x += o.t + .05; } else o.casa.set(x0 + (lugar + .5) * livre / vagas, y, .2);
      lugar++; o.bloco = B;
    }
    linhas = (blocos.at(-1).faixa + 1) * filas;
    return Array.from({ length: nb - 1 }, (_, i) => -util / 2 + (i + 1) * W);
  }
  function vista() { // para onde a câmera deve ir
    if (!bloco) return { x: 0, y: alvoY, d: dist };
    // o bloco cresce sem sair de baixo do mouse: quem está no canto continua no canto
    const W = visH * camera.aspect, H = visH - cab, z = Math.min(afasta * .72, W / bloco.w, H / bloco.h), lim = v => limitar(v, 0, 1);
    const rx = lim((bloco.x - bloco.w / 2 + W / 2) / Math.max(.01, W - bloco.w)), ry = lim((alvoY + visH / 2 - cab - bloco.y - bloco.h / 2) / Math.max(.01, H - bloco.h));
    const vw = W / z, vh = visH / z, c = cab / z;
    return { x: bloco.x - bloco.w / 2 - rx * (vw - bloco.w) + vw / 2, y: bloco.y + bloco.h / 2 + c + ry * (vh - c - bloco.h) - vh / 2, d: dist / z };
  }
  function irBloco(b) { clearTimeout(esperaBloco); candidato = b; if (b === bloco) return; bloco = b; trocou = performance.now(); if (b) alvoY = limitar(alvoY, Math.max(fundoY, b.y + b.h / 2 - visH / 2), Math.min(topoY, b.y - b.h / 2 + visH / 2)); acordar(); }
  function sentirBloco() { // usa o último ponto do mouse
    if (!muitos || foco) return;
    const b = blocoEm(); if (b === candidato) return;
    candidato = b; clearTimeout(esperaBloco); esperaBloco = setTimeout(() => irBloco(blocoEm()), Math.max(b ? 130 : 350, 420 - (performance.now() - trocou)));
  }
  function blocoEm() { const r = raio.ray, t = (.9 - r.origin.z) / r.direction.z, x = r.origin.x + r.direction.x * t, y = r.origin.y + r.direction.y * t; return blocos.find(b => Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2) || null; }

  // Quantos livros couberem na tela decide o tamanho deles: a estante afasta aos poucos até caber tudo
  const ZOOMS = [1, 1.12, 1.25, 1.4, 1.55, 1.75], larguraUtil = () => { const w = visH * camera.aspect; return w * (dist - FRENTE_Z) / dist - Math.min(.9, w * .06); };
  function caber(filas) { for (const k of ZOOMS) { medir(k); if (filas(larguraUtil()) * PASSO_Y <= visH - cab + .45) return; } }
  // Pilhas: livros deitados com a lombada para a frente, os maiores embaixo. Primeiro uma ao lado da outra, depois mais altas
  const PILHA = 2.85; let teto = 2.25;
  function contarPilhas(max) { let n = 0, alto = Infinity; for (const o of ordem) { if (alto + o.t > max) { n++; alto = 0; } alto += o.t; } return n; }
  function escolherPilhas() {
    for (const k of ZOOMS) { medir(k); const vagas = Math.max(1, Math.floor(larguraUtil() / PILHA)) * Math.max(1, Math.floor((visH - cab + .45) / PASSO_Y)); for (teto of [.95, 1.3, 1.65, 2, 2.25]) if (contarPilhas(teto) <= vagas) return; }
  }
  function empilhar(util) {
    const passo = PILHA, cabem = Math.max(1, Math.floor(util / passo)), pilhas = []; let alto = Infinity;
    for (const o of ordem) { if (alto + o.t > teto) { pilhas.push([]); alto = 0; } pilhas.at(-1).push(o); alto += o.t; }
    pilhas.forEach((p, i) => {
      const l = Math.floor(i / cabem), n = Math.min(cabem, pilhas.length - l * cabem), x = (i % cabem - (n - 1) / 2) * Math.min(util / cabem, passo * 1.15); let y = -l * PASSO_Y;
      p.sort((a, b) => b.h * b.w - a.h * a.w).forEach((o, k) => { const torto = Math.sin(o.livro.criado % 97 * 7.3 + k) * .07; o.casa.set(x + torto, y + o.t / 2, .92 - o.w / 2 - Math.abs(torto)); o.altoPilha = y + o.t / 2 + l * PASSO_Y; o.base = !k; y += o.t + .004; o.giro = Math.PI / 2; o.tomba = Math.PI / 2; });
    });
    linhas = Math.max(1, Math.ceil(pilhas.length / cabem));
  }
  // Leitura: uma prateleira (ou mais) para cada estágio
  const filasLeitura = util => { const cabem = Math.max(2, Math.floor(util / Math.min(2.05, util / 2))), n = {}; for (const o of ordem) { const e = o.provisorio || acoes.estagioDe(o.livro); n[e] = (n[e] || 0) + 1; } return acoes.estagios.reduce((s, [id]) => s + Math.max(1, Math.ceil((n[id] || 0) / cabem)), 0); };
  function separarEstagios(util) {
    const passo = Math.min(2.05, util / 2), cabem = Math.max(2, Math.floor(util / passo)); let l = 0;
    for (const [id, nome] of acoes.estagios) {
      const seus = ordem.filter(o => (o.provisorio || acoes.estagioDe(o.livro)) === id), n = Math.max(1, Math.ceil(seus.length / cabem));
      seus.forEach((o, i) => o.casa.set(-util / 2 + (i % cabem + .5) * passo, -(l + Math.floor(i / cabem)) * PASSO_Y + o.h / 2, .25));
      faixas.push({ id, nome, conta: seus.length, x: -util / 2, y: PASSO_Y * (1 - l) - .04 - n * PASSO_Y / 2, w: util + .3, h: n * PASSO_Y, topo: PASSO_Y * (1 - l) }); l += n;
    }
    linhas = l;
  }
  const placas = new T.Group(); cena.add(placas);
  function montarPlacas() { // nome do estágio, pendurado no alto da prateleira
    for (const p of placas.children) { p.geometry.dispose(); p.material.map.dispose(); p.material.dispose(); } placas.clear();
    for (const f of faixas) {
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1024; c.height = 96; x.textBaseline = 'middle';
      x.font = '700 58px "Figtree Variable",sans-serif'; x.fillStyle = '#ebdbb2'; x.fillText(f.nome, 4, 50); const w = x.measureText(f.nome).width;
      x.font = '500 46px "Figtree Variable",sans-serif'; x.fillStyle = '#a89984'; x.fillText(f.conta || 'arraste um livro para cá', w + 28, 52);
      const m = new T.Mesh(new T.PlaneGeometry(3.84, .36), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); m.material.map.colorSpace = T.SRGBColorSpace; m.material.map.anisotropy = 8;
      m.position.set(f.x + 1.92 + .1, f.topo - .29, FRENTE_Z - .05); placas.add(m); // na frente, logo abaixo da prateleira de cima: atrás ela esconderia
    }
  }
  // Carrossel: um livro de frente, os outros de lado como discos numa estante
  const noCentro = () => ordem[limitar(Math.round(carr), 0, ordem.length - 1)];
  function girarCarrossel() {
    carr = limitar(carr, 0, Math.max(0, ordem.length - 1)); linhas = 1;
    ordem.forEach((o, i) => {
      const k = i - carr, a = Math.abs(k), s = Math.sign(k), p = Math.min(1, a);
      o.esc = 1.18 - .22 * p; o.casa.set(s * (p * 1.75 + Math.max(0, a - 1) * .74), o.h / 2 * o.esc, .75 - p * .75 - Math.max(0, a - 1) * .03);
      o.giro = .16 * (1 - p) - s * p * .95; o.chao = 0; o.longe = a > 9.5;
    });
    acordar();
  }

  function organizar() {
    larg = canvas.clientWidth; alt = canvas.clientHeight;
    if (!larg || !alt) return;
    const pr = Math.min(devicePixelRatio, 2, Math.sqrt(4.2e6 / (larg * alt))) * qualidade, t = [larg, alt, pr].join(); if (t !== tamanho) { tamanho = t; render.setPixelRatio(pr); render.setSize(larg, alt, false); }
    const asp = larg / alt; camera.aspect = asp; camera.updateProjectionMatrix();
    medir(1);
    const porLinha = soLombadas ? visH * asp * .9 / (ordem.reduce((s, o) => s + o.t + .05, 0) / Math.max(1, ordem.length)) : Math.max(2, Math.floor((visH * asp - .9) / CELULA));
    if (modo === 'carrossel') medir(.78); else if (modo === 'pilhas') escolherPilhas(); else if (modo === 'leitura') caber(filasLeitura); else if (modo === 'capas') caber(u => Math.ceil(ordem.length / Math.max(2, Math.floor(u / CELULA))));
    muitos = (modo === 'capas' || soLombadas) && ordem.length >= 30 && ordem.length / porLinha > 5; if (muitos) medir(asp > 1 ? 2.7 : 2.2);
    const visW = visH * asp;
    const util = visW * (dist - FRENTE_Z) / dist - Math.min(.9, visW * .06); // largura visível na frente da prateleira
    colunas = Math.max(2, Math.floor(util / CELULA));
    linhas = Math.max(1, Math.ceil(ordem.length / colunas));
    for (const o of ordem) { o.giro = soLombadas ? Math.PI / 2 : GIRO; o.tomba = 0; o.esc = 1; o.longe = false; o.base = true; }
    faixas = []; faixaAlvo = null;
    let divisoes = []; const antigo = bloco && blocos.indexOf(bloco);
    if (muitos) divisoes = repartir(util); else blocos = [];
    bloco = muitos && antigo != null && blocos[antigo] || null; candidato = bloco;
    if (soLombadas && !muitos) { // livros lado a lado, com a lombada virada para a frente
      const fileiras = [[]], vao = .05; let soma = 0;
      for (const o of ordem) {
        if (soma && soma + o.t > util) { fileiras.push([]); soma = 0; }
        fileiras.at(-1).push(o); soma += o.t + vao;
      }
      fileiras.forEach((f, l) => { // começam no início da prateleira, à esquerda
        let x = -util / 2;
        for (const o of f) { o.casa.set(x + o.t / 2, -l * PASSO_Y + o.h / 2, .9 - o.w / 2); x += o.t + vao; }
      });
      linhas = fileiras.length;
    }
    ordem.forEach((o, i) => {
      const l = Math.floor(i / colunas), c = i % colunas;
      if (modo === 'capas' && !muitos) { // cada fileira fica centralizada no móvel
        const n = Math.min(colunas, ordem.length - l * colunas), passo = Math.min(CELULA * 1.2, util / Math.min(colunas, Math.max(n, 2)));
        o.casa.set((c - (n - 1) / 2) * passo, -l * PASSO_Y + o.h / 2, .2);
      }
      if (o.novo) { o.g.position.copy(o.casa); o.g.position.y += semMovimento.matches ? 0 : 1.6; o.novo = false; o.recem = true; }
    });
    if (modo === 'pilhas') empilhar(util); else if (modo === 'leitura') separarEstagios(util); else if (modo === 'carrossel') girarCarrossel();
    for (const o of ordem) o.chao = o.casa.y - (o.tomba ? o.altoPilha : o.h / 2);
    if (['pilhas', 'leitura', 'carrossel'].includes(modo)) for (const o of ordem) if (o.recem) { o.g.position.copy(o.casa); o.recem = false; }
    montarPlacas();
    const noTopo = alvoY === topoY;
    topoY = PASSO_Y - .1 + cab - visH / 2;
    fundoY = Math.min(topoY, -(linhas - 1) * PASSO_Y - .55 + visH / 2);
    if (modo === 'carrossel') { topoY = fundoY = visH * .2; }
    const nichos = Math.max(linhas, Math.ceil(visH / PASSO_Y));
    montarMovel(visW * .75, nichos, divisoes);
    alvoY = noTopo ? topoY : limitar(alvoY, fundoY, topoY); if (!jaAbriu) { camY = alvoY; d = dist; jaAbriu = ordem.length > 0; } // a primeira vista já abre no lugar
    acordar();
  }

  function quadro(agora) {
    rodando = false;
    if (!ativa) return;
    const passou = agora - antes, dt = Math.min(.05, passou / 1000 || .016); antes = agora;
    if (passou > 24 && passou < 120) { if (++lentos > 25 && qualidade > .7) { qualidade -= .15; lentos = 0; organizar(); rodando = false; } } else if (lentos) lentos -= .5; // placa fraca: baixa um pouco a definição em vez de travar
    if (pendente) { const e = pendente; pendente = null; if (!toque) passar(e); }
    let mexeu = false;
    const ir = (v, a, k = 9) => { if (semMovimento.matches || Math.abs(a - v) < .0008) return a; mexeu = true; return v + (a - v) * (1 - Math.exp(-k * dt)); };
    const v = vista(), kv = muitos ? 6 : 9, base = dist / afasta;
    camX = ir(camX, v.x, kv); camY = ir(camY, v.y, kv); d = ir(d, v.d, kv); olhoX = ir(olhoX, foco ? 0 : alvoOlhoX, 4);
    camera.position.set(camX + olhoX, camY + ALTURA_OLHO * d / base, d); camera.lookAt(camX, camY, 0);
    sol.position.set(camX - 5.5, camY + 3.6, 13); sol.target.position.set(camX, camY, 0);
    const vh = visH * d / dist, vw = vh * camera.aspect, sc = sol.shadow.camera; // a sombra acompanha só o que aparece
    if (Math.abs(sc.top - vh * .75) > .01 || Math.abs(sc.right - vw * .7) > .01) { sc.left = -vw * .7; sc.right = vw * .7; sc.top = vh * .75; sc.bottom = -vh * .75; sc.near = 1; sc.far = 40; sc.updateProjectionMatrix(); }
    const quadroDe = bloco || faixaAlvo && { x: 0, y: faixaAlvo.y, w: faixaAlvo.w, h: faixaAlvo.h };
    if (quadroDe) { const r = matBloco.uniforms.r.value, novo = matBloco.uniforms.f.value < .01, k = (a, b) => novo ? b : ir(a, b, 10); r.set(k(r.x, quadroDe.x), k(r.y, quadroDe.y), k(r.z, quadroDe.w / 2), k(r.w, quadroDe.h / 2)); }
    matBloco.uniforms.f.value = ir(matBloco.uniforms.f.value, quadroDe && !foco ? 1 : 0, 8); moldura.visible = matBloco.uniforms.f.value > .005; moldura.position.set(camX, camY, FRENTE_Z);
    veu.position.x = camX; veu.position.y = camY; veu.material.opacity = ir(veu.material.opacity, foco ? .72 : 0, 7); veu.visible = veu.material.opacity > .002;
    const levando = toque?.leva && toque.moveu ? toque.leva : null; if (levando) { mexeu = true; rolarAoLevar(dt); }
    let soma = camX * 3.1 + camY * 7.3 + d * 1.7, k = 1;
    for (const o of livros.values()) {
      const f = o === foco, p = o.g.position;
      if (o.sujo) { if (o.leve) { o.sujo = false; pintar(o, o.res); } else pintarCapa(o); }
      o.g.visible = o.sombra.visible = o.visivel && (!o.longe || o === foco);
      if (!o.g.visible) continue;
      const naMao = o === levando;
      mostrarSelos(o, acoes.estagioDe(o.livro), { naLombada: soLombadas || modo === 'pilhas', sobre: o === sobre && !levando, ligados, clica: !foco && !naMao });
      const realce = o === sobre && !foco && !o.tomba && modo !== 'carrossel';
      const px = f ? v.x + desloc.x : o.casa.x, py = f ? v.y + ALTURA_OLHO * FOCO_Z / base + desloc.y : o.casa.y + (realce ? .07 : 0), pz = f ? FOCO_Z : o.casa.z + (o === sobre && !foco && modo !== 'carrossel' ? .3 : 0);
      if (naMao) balancar(o, dt, agora); else p.set(ir(p.x, px, 7), ir(p.y, py, 7), ir(p.z, pz, 7));
      if (!f && !naMao) { o.alvoRy = realce && !soLombadas ? .22 : o.giro; o.alvoRx = 0; }
      o.ry = ir(o.ry, o.alvoRy, 8); o.rx = ir(o.rx, o.alvoRx, 8); if (!naMao) o.rz = ir(o.rz, f ? 0 : o.tomba, 8); o.g.rotation.set(o.rx, o.ry, o.rz, 'ZXY');
      o.e = ir(o.e ?? 1, f ? escalaFoco * 2.3 / Math.max(o.h, 1.7) : naMao ? 1.06 : o.esc, 7);
      if (o.cai && Math.abs(p.y - o.casa.y) < .06 && Math.abs(p.x - o.casa.x) < .25) { o.cai = false; o.fv = -3; } // plof
      if (o.fofo || o.fv) { o.fv += (-240 * (o.fofo || 0) - 13 * o.fv) * dt; o.fofo = (o.fofo || 0) + o.fv * dt; if (Math.abs(o.fofo) + Math.abs(o.fv) < .004) o.fofo = o.fv = 0; else mexeu = true; }
      const fofo = limitar(o.fofo || 0, -.3, .3); o.g.scale.set(o.e * (1 - fofo * .55), o.e * (1 + fofo), o.e);
      soma += (p.x + p.y * 2.3 + p.z * 5.1 + o.ry * 3.7 + o.rx + o.rz * 1.9 + o.e * 2.9 + fofo + o.abre * 1.3) * (1 + k++ * .173);
      o.abre = ir(o.abre, o.alvoAbre, 6); o.dobra.rotation.y = -o.abre;
      o.sombra.visible = !f && p.z < 1.2 && o.base; o.sombra.position.set(p.x, o.chao + .006, p.z); o.sombra.rotation.y = o.tomba ? 0 : o.ry; o.tomba ? o.sombra.scale.set(o.h * 1.2, 1, o.w * 1.35) : ajustarSombra(o);
    }
    if (sombraSuja || soma !== conta) { conta = soma; sombraSuja = false; render.shadowMap.needsUpdate = true; }
    render.render(cena, camera);
    posicionarRotulo(); posicionarNotas();
    if (mexeu) acordar(); else antes = agora;
  }
  function acordar() { if (!rodando && ativa) { rodando = true; requestAnimationFrame(quadro); } }

  // Livro na mão: pendurado pelo alto, balança de um lado para o outro e atrasa quando a mão corre
  function balancar(o, dt, agora) {
    const b = o.balanco ||= { a: 0, v: 0, x: toque.lx, y: toque.ly, vx: 0 }, p = o.g.position, x0 = b.x;
    const k = 1 - Math.exp(-16 * dt); b.x += (toque.lx - b.x) * k; b.y += (toque.ly - b.y) * k; b.vx += ((b.x - x0) / dt - b.vx) * (1 - Math.exp(-12 * dt));
    const calmo = semMovimento.matches, alvo = calmo ? 0 : limitar(-b.vx * .085, -.75, .75) + Math.sin(agora / 1000 * 3.7) * .13;
    b.v += (60 * (alvo - b.a) - 5.5 * b.v) * dt; b.a = calmo ? 0 : b.a + b.v * dt;
    o.rz += (b.a - o.rz) * (1 - Math.exp(-22 * dt)); o.alvoRy = .18; o.alvoRx = 0;
    const r = o.h / 2 * .88 * (o.e || 1), j = 1 - Math.exp(-20 * dt); p.x += (b.x + Math.sin(o.rz) * r - p.x) * j; p.y += (b.y - Math.cos(o.rz) * r - p.y) * j; p.z += (2 - p.z) * (1 - Math.exp(-12 * dt));
  }
  function pontoDaMao(e, z) { mirar(e); const r = raio.ray, t = (z - r.origin.z) / r.direction.z; return [r.origin.x + r.direction.x * t, r.origin.y + r.direction.y * t]; }
  function rolarAoLevar(dt) { // perto da borda, a estante rola sozinha
    const by = toque.uy - canvas.getBoundingClientRect().top, vel = by < 130 ? 1 : by > alt - 70 ? -1 : 0; if (!vel) return;
    const novo = limitar(alvoY + vel * dt * 5, fundoY, topoY); if (novo !== alvoY) { alvoY = novo; [toque.lx, toque.ly] = pontoDaMao(toque.e, 2); abrirEspaco(); }
  }
  function abrirEspaco() { // os outros livros se afastam para mostrar onde ele vai cair
    const o = toque.leva, [x, y] = pontoDaMao(toque.e, .5); let estagio = null, outros = ordem.filter(q => q !== o);
    if (modo === 'leitura') { faixaAlvo = faixas.find(f => Math.abs(y - f.y) <= f.h / 2) || faixaAlvo; estagio = faixaAlvo?.id; outros = outros.filter(q => acoes.estagioDe(q.livro) === estagio); }
    const linha = q => Math.round((q.casa.y - (q.tomba ? q.altoPilha : q.h / 2)) / PASSO_Y), minha = Math.round((y - 1.2) / PASSO_Y);
    let perto = null, menor = Infinity; for (const q of outros) { const c = Math.abs(linha(q) - minha) * 100 + Math.abs(q.casa.x - x) + (q.tomba ? Math.abs(q.casa.y - y) * .2 : 0); if (c < menor) { menor = c; perto = q; } }
    const nova = ordem.filter(q => q !== o); nova.splice(perto ? nova.indexOf(perto) + (x > perto.casa.x ? 1 : 0) : Math.min(ordem.indexOf(o), nova.length), 0, o);
    if (o.provisorio === (estagio || undefined) && nova.every((q, i) => q === ordem[i])) return;
    ordem = nova; o.provisorio = estagio || undefined; organizar(); if (estagio) faixaAlvo = faixas.find(f => f.id === estagio);
  }
  function soltarLivro(o, vale) {
    const estagio = o.provisorio, i = ordem.indexOf(o); faixaAlvo = null; o.provisorio = undefined; o.balanco = null; o.cai = true; canvas.style.removeProperty('--cur'); acordar();
    if (vale) acoes.reordenar(o.livro.id, ordem[i - 1]?.livro.id, ordem[i + 1]?.livro.id, estagio); else acoes.reordenar();
  }

  const canto = new T.Vector3();
  function posicionarNotas() { // canto de cima, à direita, de cada livro de frente
    const lugares = [];
    if (!foco && !aberto && ['capas', 'leitura', 'carrossel'].includes(modo) && !(toque?.leva && toque.moveu)) for (const o of ordem) {
      if (!o.g.visible || muitos && o.bloco !== bloco || modo === 'carrossel' && o !== noCentro()) continue;
      const p = o.g.position, e = o.e || 1; canto.set(p.x + (o.w / 2 * Math.cos(o.ry) + o.t / 2 * Math.sin(o.ry)) * e, p.y + o.h / 2 * e, p.z).project(camera);
      const x = (canto.x + 1) / 2 * larg, y = (1 - canto.y) / 2 * alt; if (x < 0 || x > larg - 12 || y < cabPx - 4 || y > alt) continue;
      lugares.push({ livro: o.livro, x, y, escala: alt / 2 / Math.tan(FOV * Math.PI / 360) / (d - p.z) / 92 });
    }
    acoes.notas(lugares);
  }
  function posicionarRotulo() {
    const o = sobre || modo === 'carrossel' && noCentro();
    if (!o || foco || toque?.leva && toque.moveu) return acoes.rotulo(null);
    const v = new T.Vector3(o.casa.x, o.chao - .2, .9).project(camera);
    acoes.rotulo(o.livro, (v.x + 1) / 2 * larg, (1 - v.y) / 2 * alt, larg, alt);
  }

  // Interação
  const raio = new T.Raycaster(), mira = new T.Vector2();
  function mirar(e) {
    const r = canvas.getBoundingClientRect();
    mira.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    raio.setFromCamera(mira, camera);
  }
  function acertar(e) {
    mirar(e);
    const alvos = foco ? [foco.g] : ordem.filter(o => o.visivel).map(o => o.g);
    return raio.intersectObjects(alvos, true)[0];
  }
  let toque = null, roda = 0;
  const pontoCapa = a => a && foco && a.object === foco.capaFrente && a.face.materialIndex === 0 && a.face.normal.z > .5
    ? [Math.round(a.uv.x * 1000), Math.round((1 - a.uv.y) * 1000 / foco.livro.proporcao)] : null;

  canvas.addEventListener('pointerdown', e => {
    if (e.button || aberto) return;
    canvas.setPointerCapture(e.pointerId);
    toque = { x: e.clientX, y: e.clientY, ux: e.clientX, uy: e.clientY, moveu: false, risco: false };
    if (modo !== 'carrossel' && !foco && e.pointerType !== 'touch') { const a = acertar(e); if (a && !a.object.userData.selo) toque.leva = livros.get(a.object.userData.id); }
    if (desenhando) { const p = pontoCapa(acertar(e)); if (p && acoes.riscoInicio(p)) toque.risco = true; }
  });
  function passar(e) { // mouse por cima: uma vez por quadro, por mais rápido que o mouse mande eventos
      const r = canvas.getBoundingClientRect(); alvoOlhoX = semMovimento.matches ? 0 : ((e.clientX - r.left) / r.width - .5) * .9; acordar();
      const a = acertar(e); sentirBloco(); const o = a && livros.get(a.object.userData.id);
      const cur = (desenhando ? acoes.sobreCapa(pontoCapa(a)) : o ? 'var(--clica)' : '') || 'var(--ponta)'; if (canvas.style.getPropertyValue('--cur') !== cur) canvas.style.setProperty('--cur', cur);
      canvas.title = a?.object.userData.selo === 'estagio' ? { lendo: 'Lendo. Clique para pausar', pausado: 'Pausado. Clique para voltar a ler', ler: 'Para ler. Clique para começar' }[acoes.estagioDe(o.livro)] : a?.object.userData.selo ? 'Concluído. Clique para desmarcar' : a?.object.userData.pagina ? `Abrir na página ${a.object.userData.pagina}: ${a.object.userData.nome}` : '';
      if (!foco && (o || null) !== sobre) { sobre = o || null; acordar(); }
  }
  canvas.addEventListener('pointermove', e => {
    if (!toque) { if (e.pointerType !== 'touch' && !aberto) { pendente = e; acordar(); } return; }
    const dx = e.clientX - toque.ux, dy = e.clientY - toque.uy; toque.ux = e.clientX; toque.uy = e.clientY;
    if (toque.risco) { const p = pontoCapa(acertar(e)); if (p) acoes.riscoMove(p); return; }
    if (!toque.moveu && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 6) { toque.moveu = true; if (toque.leva) { toque.leva.fv = 2.6; sobre = null; canvas.title = ''; } }
    if (!toque.moveu) return;
    if (toque.leva) { // pega o livro: dá para mudar de lugar e de estágio
      toque.e = e; [toque.lx, toque.ly] = pontoDaMao(e, 2); canvas.style.setProperty('--cur', 'var(--pega)'); abrirEspaco();
    } else if (modo === 'carrossel' && !foco) { carr = limitar(carr - dx / alt * visH / 1.1, -.4, ordem.length - .6); girarCarrossel(); }
    else if (foco) { foco.alvoRy += dx * .01; foco.alvoRx = limitar(foco.alvoRx + dy * .008, -1, 1); }
    else alvoY = limitar(alvoY + dy / alt * visH, fundoY, topoY);
    acordar();
  });
  canvas.addEventListener('pointerup', e => {
    const t = toque; toque = null;
    if (!t) return;
    if (t.risco) return acoes.riscoFim();
    if (t.moveu && t.leva) return soltarLivro(t.leva, true);
    if (t.moveu) { if (modo === 'carrossel' && !foco) { carr = Math.round(carr); girarCarrossel(); } return; }
    const alvo = acertar(e);
    if (muitos && !foco && e.pointerType === 'touch') { const b = blocoEm(); if (b !== bloco) return irBloco(b); } // no toque: primeiro o bloco, depois o livro
    const a = alvo, id = a?.object.userData.id, pagina = a?.object.userData.pagina;
    if (a?.object.userData.selo === 'estagio') acoes.alternar(id);
    else if (a?.object.userData.selo) acoes.concluir(id);
    else if (pagina && !desenhando) acoes.abrir(id, pagina);
    else if (!foco && modo === 'carrossel' && id && livros.get(id) !== noCentro()) { carr = ordem.indexOf(livros.get(id)); girarCarrossel(); }
    else if (!foco) { if (id) acoes.escolher(id); }
    else if (!desenhando) id ? acoes.abrir(id) : acoes.voltar();
  });
  canvas.addEventListener('pointercancel', () => { const t = toque; toque = null; if (t?.risco) acoes.riscoFim(); if (t?.leva && t.moveu) soltarLivro(t.leva, false); faixaAlvo = null; acordar(); });
  canvas.addEventListener('pointerleave', () => { if (toque) return; if (sobre) { sobre = null; acordar(); } if (muitos && !foco) { candidato = null; clearTimeout(esperaBloco); esperaBloco = setTimeout(() => irBloco(null), 350); } });
  canvas.addEventListener('wheel', e => {
    if (foco) { const p = desenhando && pontoCapa(acertar(e)); if (p) { e.preventDefault(); acoes.rodaCapa(p, e.deltaY * (e.deltaMode ? 30 : 1)); } return; }
    e.preventDefault();
    if (modo === 'carrossel') { roda += (e.deltaY || e.deltaX) * (e.deltaMode ? 30 : 1); if (Math.abs(roda) >= 60) { carr = Math.round(carr) + Math.sign(roda); roda = 0; girarCarrossel(); } return; }
    alvoY = limitar(alvoY - e.deltaY * (e.deltaMode ? 30 : 1) / alt * visH, fundoY, topoY); if (bloco) { irBloco(null); } acordar();
    if (muitos) { clearTimeout(esperaBloco); esperaBloco = setTimeout(() => { acertar(e); candidato = null; irBloco(blocoEm()); }, 500); } // rolou: volta à visão geral e escolhe de novo ao parar
  }, { passive: false });
  canvas.addEventListener('webglcontextrestored', () => { for (const o of livros.values()) pintar(o, o.res); sombraSuja = true; });
  new ResizeObserver(organizar).observe(canvas);

  const pausa = ms => new Promise(r => setTimeout(r, semMovimento.matches ? 0 : ms));
  const api = {
    definir(lista) { // recebe os livros já filtrados e na ordem da estante
      for (const o of livros.values()) o.visivel = false;
      ordem = lista.map(l => { const o = livros.get(l.id) || criarLivro(l); o.visivel = true; return o; });
      sobre = null; organizar();
    },
    remover(id) {
      const o = livros.get(id); if (!o) return;
      cena.remove(o.g, o.sombra); o.sombra.geometry.dispose(); o.sombra.material.dispose(); o.g.traverse(m => m.geometry?.dispose());
      for (const m of [o.frente, o.dorso, o.cor]) { m.map?.dispose(); m.dispose(); }
      livros.delete(id); if (foco === o) foco = null;
    },
    imagem(id, img) { const o = livros.get(id); if (o) { o.leve = false; o.img = img; const r = o.quer || o.res; o.quer = 0; pintar(o, r); } },
    aliviar(id) { const o = livros.get(id); if (o && (o.img || o.logo || o.pecas)) { if (o.sujo) pintarCapa(o); o.leve = true; o.img = o.logo = o.pecas = null; } },
    camadas(id, logo, pecas) { const o = livros.get(id); if (o) { o.logo = logo; o.pecas = pecas; } },
    edicao(id, e) { const o = livros.get(id); if (o) o.edicao = e; },
    atualizarCapa(id) { const o = livros.get(id); if (o) { o.sujo = true; acordar(); } }, // no máximo uma pintura por quadro
    atualizar(id) { const o = livros.get(id); if (o) pintar(o, o.res); },
    redesenhar: acordar,
    mostrarSelos(v) { ligados = v; acordar(); },
    marcadores(id) { const o = livros.get(id); if (o) marcar(o); },
    focar(id, espaco) { // espaco: pixels ocupados pelo painel, à direita ou embaixo
      const o = livros.get(id); if (!o) return;
      if (foco && foco !== o) foco.alvoAbre = 0;
      if (foco !== o) { o.alvoRy = .42; o.alvoRx = .04; setTimeout(() => { if (foco === o) nitidez(o, 960); }, semMovimento.matches ? 0 : 650); } // a capa em alta entra quando o livro já chegou: pintar no meio do voo travava
      foco = o; sobre = null;
      if (muitos) irBloco(o.bloco);
      const D = vista().d, v = visH * (D - FOCO_Z) / dist;
      desloc = { x: -espaco.direita / 2 / alt * v, y: espaco.baixo / 2 / alt * v };
      const livreH = v * (1 - espaco.baixo / alt), livreW = v * (larg - espaco.direita) / alt;
      escalaFoco = Math.min(livreH * .68, livreW * .74 / Math.max(.75, o.w / o.h)) / 2.3;
      acordar();
    },
    frente() { if (foco) { foco.alvoRy = .16; foco.alvoRx = 0; acordar(); } },
    lombada() { if (foco) { foco.alvoRy = Math.PI / 2 + Math.atan(-desloc.x / (vista().d - FOCO_Z)); foco.alvoRx = 0; acordar(); } },
    soltar() { if (foco) { foco.alvoAbre = 0; foco.alvoRy = GIRO; foco = null; acordar(); } },
    modo(v) { const antes = noCentro(); modo = v; soLombadas = v === 'lombadas'; sobre = null; if (v === 'carrossel' && !antes) carr = 0; organizar(); alvoY = topoY; acordar(); },
    girar(n) { if (modo !== 'carrossel' || foco) return false; carr = Math.round(carr) + n; girarCarrossel(); return true; },
    escolherCentro() { const o = modo === 'carrossel' && !foco && noCentro(); if (o) acoes.escolher(o.livro.id); return !!o; },
    modoDesenho(v) { desenhando = v; },
    async abrir() {
      if (!foco) return;
      aberto = true; foco.alvoAbre = 2.75; foco.alvoRy = 0; foco.alvoRx = 0; desloc = { x: foco.w * escalaFoco / 2, y: 0 }; escalaFoco *= 1.15; acordar();
      await pausa(620);
    },
    fechar() { aberto = false; if (foco) { foco.alvoAbre = 0; foco.alvoRy = .42; } acordar(); },
    ativar(v) { ativa = v; if (v) { antes = performance.now(); rodando = false; organizar(); } },
    sobrevoar(id) {
      sobre = livros.get(id) || null;
      if (modo === 'carrossel') { if (sobre) { carr = ordem.indexOf(sobre); sobre = null; girarCarrossel(); } return; }
      if (muitos && sobre) { alvoY = limitar(sobre.bloco.y, fundoY, topoY); irBloco(sobre.bloco); }
      else if (sobre) alvoY = limitar(alvoY, sobre.casa.y - visH / 2 + 1.6, sobre.casa.y + visH / 2 - 2.2), alvoY = limitar(alvoY, fundoY, topoY);
      acordar();
    },
    get blocos() { return { muitos, total: blocos.length, atual: blocos.indexOf(bloco) }; },
    posicaoNaTela(id) { // centro do livro em pixels (usado nos testes)
      const v = livros.get(id).g.position.clone().project(camera); return [(v.x + 1) / 2 * larg, (1 - v.y) / 2 * alt];
    },
  };
  organizar();
  return api;
}
