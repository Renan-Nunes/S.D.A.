// Modelos 3D feitos por código: prateleiras, livro e marca-páginas.
import * as T from 'three';
import { DESENHOS } from './dom.js';
import { tipoDe, ehDura } from './capa.js';

const suave = t => t * t * (3 - 2 * t);
function ruido(semente) { // ruído de valor, suficiente para o corte das folhas
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + semente * 74.7) * 43758.5453; return s - Math.floor(s); };
  return (x, y) => {
    const a = Math.floor(x), b = Math.floor(y), u = suave(x - a), v = suave(y - b);
    return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v;
  };
}
const textura = (c, cor = true) => { const t = new T.CanvasTexture(c); if (cor) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.anisotropy = 8; return t; };
const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };

// Estante lisa: parede e prateleiras no mesmo grafite, sem textura; só a luz desenha o volume
export function criarMoveis() {
  const parede = tom => { // grão quase invisível, para o degradê escuro não formar faixas
    const [c, x] = tela(256, 512), d = x.createImageData(256, 512);
    for (let j = 0, k = 0; j < 512; j++) for (let i = 0; i < 256; i++, k += 4) { const v = tom(j / 511), g = (Math.random() - .5) * 2.5; d.data[k] = 45.5 * v + g; d.data[k + 1] = 45 * v + g; d.data[k + 2] = 45.5 * v + g; d.data[k + 3] = 255; }
    x.putImageData(d, 0, 0);
    return new T.MeshStandardMaterial({ map: textura(c), roughness: 1, envMapIntensity: .3 });
  };
  const matFundo = parede(t => (.5 + .5 * suave(Math.min(1, t / .42))) * (1 - .14 * suave(Math.max(0, (t - .6) / .4)))), matAlto = parede(t => 1 - .14 * suave(Math.max(0, (t - .87) / .13)));
  const matMovel = new T.MeshStandardMaterial({ color: '#565049', roughness: .85, envMapIntensity: .35 });
  // Penumbra onde a prateleira encontra o fundo
  const [p, z] = tela(8, 128), g = z.createLinearGradient(0, 0, 0, 128); [[0, .5], [.3, .26], [.65, .07], [1, 0]].forEach(([t, a]) => g.addColorStop(t, `rgba(10,8,7,${a})`)); z.fillStyle = g; z.fillRect(0, 0, 8, 128);
  const matPenumbra = new T.MeshBasicMaterial({ map: textura(p), transparent: true, depthWrite: false });
  return { matMovel, matFundo, matAlto, matPenumbra };
}

// Tábua com quinas suaves
export function tabua(comp, alt, prof, mat, deitada = true) {
  const r = Math.min(alt, prof) * .16, s = new T.Shape(), a = prof / 2 - r, b = alt / 2 - r;
  s.moveTo(-a - r, -b); s.lineTo(-a - r, b); s.quadraticCurveTo(-a - r, b + r, -a, b + r); s.lineTo(a, b + r); s.quadraticCurveTo(a + r, b + r, a + r, b); s.lineTo(a + r, -b); s.quadraticCurveTo(a + r, -b - r, a, -b - r); s.lineTo(-a, -b - r); s.quadraticCurveTo(-a - r, -b - r, -a - r, -b);
  const g = new T.ExtrudeGeometry(s, { depth: comp, bevelEnabled: false, curveSegments: 5 }); g.translate(0, 0, -comp / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / 5 + .13, (p.getX(i) + p.getY(i)) / 2.6);
  g.rotateY(-Math.PI / 2); if (!deitada) g.rotateZ(Math.PI / 2);
  const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- Livro ----------
function texturaPapel() {
  const [c, x] = tela(64, 512), n = ruido(5); x.fillStyle = '#efe6d3'; x.fillRect(0, 0, 64, 512);
  for (let j = 0; j < 512; j += 2) { x.fillStyle = `rgba(110,85,55,${.08 + n(j, 1) * .3})`; x.fillRect(0, j, 64, 1); }
  return textura(c);
}
let papeis, guarda, sombraTex;
// O que muda de um tipo para outro é o objeto: brilho da capa, cor do papel e cantos
const ACABAMENTO = {
  classica: { brilho: .35, aspero: .5, raio: .022, papel: [1, 1, 1] },
  moderna: { brilho: .35, aspero: .5, raio: .016, papel: [1.04, 1.06, 1.1] },
  brochura: { brilho: .15, aspero: .6, raio: .01, papel: [.97, .94, .88] },
  hq: { brilho: 1, aspero: .32, raio: .006, papel: [1.08, 1.13, 1.24] },
  manga: { brilho: .06, aspero: .75, raio: .012, papel: [.88, .86, .84] },
  caderno: { brilho: 0, aspero: .92, raio: .1, papel: [1.03, 1.02, .98] },
};

function placa(w, h, e, raio) { // capa: cantos levemente redondos e borda chanfrada
  const b = Math.min(.007, e * .3), s = new T.Shape(), X = w / 2 - b, Y = h / 2 - b, r = raio;
  s.moveTo(-X, -Y); s.lineTo(X - r, -Y); s.quadraticCurveTo(X, -Y, X, -Y + r); s.lineTo(X, Y - r); s.quadraticCurveTo(X, Y, X - r, Y); s.lineTo(-X, Y); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: e - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(e - 2 * b) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, Math.min(1, Math.max(0, p.getX(i) / w + .5)), Math.min(1, Math.max(0, p.getY(i) / h + .5)));
  return g;
}
function lombada(h, t, curva, nervos) { // superfície curva com filetes em relevo
  const g = new T.PlaneGeometry(1, 1, 20, nervos ? 120 : 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + .5, v = p.getY(i) + .5, a = (u - .5) * Math.PI;
    let relevo = 0; if (nervos) for (const c of [.1, .16, .84, .9]) relevo = Math.max(relevo, 1 - Math.min(1, Math.abs(v - c) / .012));
    p.setXYZ(i, -(curva > .02 ? Math.cos(a) : Math.min(1, Math.cos(a) * 5)) * (curva + suave(relevo) * .014), (v - .5) * h, Math.sin(a) * t / 2);
  }
  g.computeVertexNormals();
  return g;
}
function meiaLua(t, curva) { // tampa em cima e embaixo da lombada
  const s = new T.Shape(); for (let i = 0; i <= 20; i++) { const a = (i / 20 - .5) * Math.PI, x = -(curva > .02 ? Math.cos(a) : Math.min(1, Math.cos(a) * 5)) * curva, z = Math.sin(a) * t / 2; i ? s.lineTo(x, z) : s.moveTo(x, z); }
  return new T.ShapeGeometry(s);
}
function miolo(w, h, t, frente, tras) { // bloco de folhas: corte da frente levemente côncavo
  const s = new T.Shape(), x0 = -w / 2, x1 = w / 2, z = t / 2;
  s.moveTo(x0, -z); s.lineTo(x1, -z); s.quadraticCurveTo(x1 - frente, 0, x1, z); s.lineTo(x0, z); s.quadraticCurveTo(x0 - tras, 0, x0, -z);
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 12 }); g.translate(0, 0, -h / 2); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, Math.abs(n.getY(i)) > .5 ? p.getX(i) : p.getY(i), p.getZ(i) / t + .5);
  return g;
}

export function materiaisLivro() {
  return {
    frente: new T.MeshPhysicalMaterial({ roughness: .5, clearcoat: .35, clearcoatRoughness: .3 }),
    dorso: new T.MeshPhysicalMaterial({ roughness: .5, clearcoat: .35, clearcoatRoughness: .3, side: T.DoubleSide }),
    cor: new T.MeshStandardMaterial({ roughness: .6, side: T.DoubleSide }),
  };
}

export function montarLivro(o) {
  papeis ||= (mapa => Object.fromEntries(Object.entries(ACABAMENTO).map(([k, a]) => [k, new T.MeshStandardMaterial({ map: mapa, color: new T.Color(...a.papel), roughness: .95, envMapIntensity: .5 })])))(texturaPapel());
  guarda ||= new T.MeshStandardMaterial({ color: '#f1e9da', roughness: .95, envMapIntensity: .5 });
  if (!sombraTex) { const [c, x] = tela(128, 128), g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(.55, 'rgba(0,0,0,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); sombraTex = textura(c); }
  for (const m of [...o.corpo.children, ...o.dobra.children]) { m.geometry.dispose(); }
  o.corpo.clear(); o.dobra.clear();
  const { w, h, t } = o, tipo = tipoDe(o.livro), dura = ehDura(tipo), e = dura ? .034 : .012, curva = tipo === 'classica' ? Math.min(.15, t * .3) : tipo === 'moderna' ? Math.min(.07, t * .16) : .02, sobra = dura ? .05 : .004;
  o.saliencia = curva;
  const ac = ACABAMENTO[tipo], papel = papeis[tipo];
  for (const m of [o.frente, o.dorso]) { m.clearcoat = ac.brilho; m.clearcoatRoughness = tipo === 'hq' ? .12 : .3; m.roughness = ac.aspero; }
  const por = (geo, mat, x, y, z, pai = o.corpo) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.userData.id = o.livro.id; pai.add(m); return m; };
  por(miolo(w - sobra, h - sobra * 1.7, t - 2 * e, dura ? Math.min(.09, t * .25) : 0, curva * .7), papel, -sobra / 2, 0, 0);
  const folha = por(new T.PlaneGeometry(w - sobra, h - sobra * 1.7), guarda, -sobra / 2, 0, t / 2 - e + .001); folha.castShadow = false;
  por(placa(w, h, e, ac.raio), o.cor, 0, 0, -t / 2 + e / 2);
  por(lombada(h, t, curva, tipo === 'classica'), o.dorso, -w / 2, 0, 0);
  for (const s of [1, -1]) { const l = meiaLua(t, curva); l.rotateX(Math.PI / 2); por(l, o.cor, -w / 2, s * (h / 2 - .001), 0); }
  o.dobra.position.set(-w / 2, 0, t / 2 - e / 2);
  o.capaFrente = por(placa(w, h, e, ac.raio), [o.frente, o.cor], w / 2, 0, 0, o.dobra);
  const dentro = new T.PlaneGeometry(w * .97, h * .97); dentro.rotateY(Math.PI); por(dentro, guarda, w / 2, 0, -e / 2 - .0015, o.dobra).castShadow = false;
}
export function sombraDeContato(o) {
  const g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
  const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: sombraTex, transparent: true, depthWrite: false, opacity: .9 }));
  ajustarSombra(o, m); return m;
}
export const ajustarSombra = (o, m = o.sombra) => m.scale.set(o.w * 1.35, 1, o.t * 2.6 + .3);

// Selos do livro: o V de concluído e o estágio (alfinete para ler, lesminha lendo, pausa). Na capa ficam no canto superior esquerdo; na lombada, no pé
let selo;
export function selos(o) {
  if (!selo) {
    const face = f => { const [c, x] = tela(128, 128); x.lineCap = x.lineJoin = 'round'; f(x); return new T.MeshBasicMaterial({ map: textura(c), transparent: true, depthWrite: false, toneMapped: false }); };
    const v = (x, larg, cor) => { x.beginPath(); x.moveTo(37, 66); x.lineTo(56, 85); x.lineTo(92, 45); x.lineWidth = larg; x.strokeStyle = cor; x.stroke(); };
    // contorno branco com o desenho colorido dentro; vazio, o V fica apagado. A área de clique é maior que o desenho
    const traco = (d, cor) => face(x => { const p = new Path2D(DESENHOS[d]); x.translate(18, 18); x.scale(92 / 24, 92 / 24); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 5; x.lineWidth = 5.200; x.strokeStyle = '#fff'; x.stroke(p); x.shadowColor = 'transparent'; x.lineWidth = 2.300; x.strokeStyle = cor; x.stroke(p); });
    selo = { geo: new T.CircleGeometry(1, 40),
      lido: face(x => { x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 5; v(x, 23, '#fff'); x.shadowColor = 'transparent'; v(x, 12, '#689d6a'); }),
      vazio: face(x => { x.globalAlpha = .7; v(x, 23, '#fff'); x.globalAlpha = 1; x.globalCompositeOperation = 'destination-out'; v(x, 13, '#000'); x.globalCompositeOperation = 'source-over'; v(x, 13, 'rgba(20,12,8,.35)'); }),
      lendo: traco('lesma', '#9d6cb3'), pausado: traco('pausa', '#458588'), ler: traco('alfinete', '#d65d0e') };
  }
  o.selos ||= ['feito', 'feito', 'estagio', 'estagio'].map(tipo => { const m = new T.Mesh(selo.geo, selo.vazio); m.visible = false; m.userData = { id: o.livro.id, selo: tipo }; const r = m.raycast; m.raycast = (a, b) => { if (m.visible && m.userData.clica) r.call(m, a, b); }; return m; });
  const r = Math.min(.13, o.t * .48);
  o.selos.forEach((m, i) => {
    if (i % 2) { m.scale.setScalar(r); m.rotation.y = -Math.PI / 2; o.corpo.add(m); m.userData.lugar = n => m.position.set(-o.w / 2 - o.saliencia - .012, -o.h / 2 + Math.max(.1, r * .75) + n * r * 1.7, 0); }
    else { m.scale.setScalar(.15); o.dobra.add(m); m.userData.lugar = n => m.position.set(.12 + n * .24, o.h / 2 - .11, .035); }
    m.userData.lugar(0);
  });
}
// qual selo aparece: os ligados no cabeçalho, ou todos os do livro sob o mouse
export function mostrarSelos(o, estagio, { naLombada, sobre, ligados, clica }) {
  const anda = estagio !== 'lido', lido = estagio === 'lido';
  o.selos.forEach((m, i) => {
    const lado = (i % 2 === 1) === naLombada, feito = i < 2;
    m.visible = clica && lado && (feito ? sobre || lido && ligados.lido : anda && (sobre || ligados[estagio])); m.userData.clica = clica; if (!m.visible) return;
    m.material = selo[feito ? lido ? 'lido' : 'vazio' : estagio]; m.userData.lugar(feito && anda ? 1 : 0);
  });
}

// Marca-página adesivo: ponta arredondada, preso dentro das folhas
export function marcaPagina(o, m) {
  const larg = .17, fora = .23, preso = .12, s = new T.Shape(), r = .045, L = larg / 2, C = fora + preso;
  s.moveTo(0, -L); s.lineTo(C - r, -L); s.quadraticCurveTo(C, -L, C, -L + r); s.lineTo(C, L - r); s.quadraticCurveTo(C, L, C - r, L); s.lineTo(0, L); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: .007, bevelEnabled: false, curveSegments: 6 });
  const mat = new T.MeshStandardMaterial({ color: m.cor, roughness: .45, emissive: m.cor, emissiveIntensity: .1 }), f = new T.Mesh(g, mat);
  const frac = o.livro.paginas > 1 ? (m.pagina - 1) / (o.livro.paginas - 1) : 0, z = (o.t / 2 - .05) * (1 - 2 * frac);
  if (m.lado === 'topo') { f.rotation.z = Math.PI / 2; f.position.set((m.pos / 100 - .5) * (o.w - .3), o.h / 2 - preso, z); }
  else f.position.set(o.w / 2 - preso, (.5 - m.pos / 100) * (o.h - .3), z);
  f.castShadow = true; f.userData = { id: o.livro.id, pagina: m.pagina, nome: m.nome };
  return f;
}
