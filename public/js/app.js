// Estante: importação, ficha do livro e editor de capa.
import { criarCursor } from './cursor.js';
import { $, h, trocar, icone, bi, avisar, perguntar, novoId } from './dom.js';
import { listarLivros, gravar, excluir, lerImagem, agendar, esquecer, url } from './api.js';
import { abrirPdf, pintarPagina, paraJpeg, criarCaderno } from './pdf.js';
import { converter, juntarImagens, ehAceito, ehImagem, ErroImportacao, ACEITA } from './importar.js';
import { desenharCapa, capaPadrao, completar, claro, CORES_CAPA } from './capa.js';
import { criarCena } from './cena.js';
import { detectar, corViva, VERSAO } from './deteccao.js';
import { abrirLeitor } from './leitor.js';
import { criarEditor } from './editor.js';
import { criarNuvem } from './nuvem.js';
import { criarNotas } from './notas.js';

let livros = [], escolhido = null, abrindo = false;
const ficha = $('#ficha'), rotulo = $('#rotulo');
const achar = id => livros.find(l => l.id === id);
const salvar = l => agendar(l.id, 'livro.json', () => l);
const ESTAGIOS = [['lendo', 'Lendo'], ['ler', 'Para ler'], ['pausado', 'Pausado'], ['lido', 'Lido']];
const estagioDe = l => l.concluido ? 'lido' : l.estagio || (l.ultimaPagina > 1 ? 'lendo' : 'ler'); // sem escolha, a página diz
function mudarEstagio(l, e) { l.concluido = e === 'lido'; if (e !== 'lido') l.estagio = e; salvar(l); mostrar(); }
const lugar = l => l.ordem ?? l.criado; // quem nunca foi arrastado fica na ordem em que chegou
function reordenar(id, antes, depois, estagio) {
  const l = achar(id); if (!l) return mostrar();
  const a = achar(antes), d = achar(depois), x = a ? lugar(a) : d ? lugar(d) - 2000 : lugar(l), y = d ? lugar(d) : x + 2000, meio = a ? (x + y) / 2 : x;
  if (a && d && !(meio > x && meio < y)) { // acabou o espaço entre os dois: numera a estante de novo
    const fila = livros.filter(q => q !== l); fila.splice(fila.indexOf(a) + 1, 0, l); fila.forEach((q, i) => { q.ordem = (i + 1) * 1e6; salvar(q); });
  } else if ((a || d) && !(a && lugar(l) > x && (!d || lugar(l) < y)) && !(!a && lugar(l) < y)) { l.ordem = meio; salvar(l); }
  livros.sort((p, q) => lugar(p) - lugar(q));
  if (estagio && estagio !== estagioDe(l)) mudarEstagio(l, estagio); else mostrar();
}
const ligados = {}; // estágios marcados no cabeçalho: filtram a estante. Abre sempre mostrando tudo
const imagens = new Map(); // id -> {pagina, imagem}
new EventSource('/api/vivo'); // enquanto a janela existe, o servidor fica ligado

let cena;
const notas = criarNotas({ livros: () => livros, irPara: id => { if (!abrindo && !editor.aberto) escolher(id); }, mudou: () => { cena?.redesenhar(); const b = $('#ver-resumo'); if (b && escolhido) b.textContent = notas.tem(escolhido) ? 'Ver resumo' : 'Escrever resumo'; } });
try {
  cena = criarCena($('#cena'), {
    notas: l => notas.posicionar(l), recarregar, estagios: ESTAGIOS, estagioDe, reordenar, alternar: id => { const l = achar(id); mudarEstagio(l, estagioDe(l) === 'lendo' ? 'pausado' : 'lendo'); },
    escolher, voltar, concluir: id => marcarConcluido(achar(id)), abrir: (id, pagina) => abrir(id, pagina),
    rotulo(l, x, y, larg, alt) {
      rotulo.hidden = !l; if (!l) return;
      const chave = l.id + l.titulo + situacao(l);
      if (rotulo.dataset.id !== chave) { rotulo.dataset.id = chave; rotulo.replaceChildren(l.titulo, h('small', {}, situacao(l))); }
      const meia = rotulo.offsetWidth / 2 + 8; rotulo.style.left = Math.round(Math.max(meia, Math.min(larg - meia, x))) + 'px'; rotulo.style.top = Math.round(Math.min(alt - rotulo.offsetHeight - 8, y)) + 'px'; // nunca sai da tela
    },
    riscoInicio: p => editor.pegar(p), riscoMove: p => editor.mover(p), riscoFim: () => editor.largar(), rodaCapa: (p, d) => editor.roda(p, d), sobreCapa: p => editor.passar(p),
  });
} catch (e) {
  console.error(e);
  $('#vazio').hidden = false; $('#vazio').replaceChildren(h('h2', {}, 'Não foi possível abrir a estante 3D'), h('p', {}, 'Ative a aceleração de hardware nas configurações do navegador e abra de novo.'));
  throw e;
}
const situacao = l => l.concluido ? 'Concluído' : l.estagio === 'pausado' ? `Pausado na página ${l.ultimaPagina}` : l.ultimaPagina > 1 ? `Parou na página ${l.ultimaPagina} de ${l.paginas}` : l.paginas === 1 ? '1 página' : `${l.paginas} páginas`;

function marcarConcluido(l) {
  l.concluido = !l.concluido; salvar(l); if (localStorage.getItem('estante-modo') === 'leitura') return mostrar(); cena.redesenhar();
  const b = $(`#lista-acessivel [data-id="${l.id}"]`); if (b) b.textContent = `${l.titulo}, ${situacao(l)}`;
}

// ---------- Lista ----------
function mostrar() {
  const limpo = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), q = limpo($('#busca').value.trim());
  const filtra = Object.values(ligados).some(Boolean);
  const lista = livros.filter(l => l.id === escolhido || (!filtra || ligados[estagioDe(l)]) && (!q || limpo(l.titulo + ' ' + l.autor).includes(q)));
  cena.definir(lista);
  const v = $('#vazio'); v.hidden = !!lista.length;
  if (!lista.length) {
    v.classList.toggle('inicio', !q && !filtra);
    v.querySelector('h2').textContent = q ? 'Nada com esse nome' : filtra ? 'Nenhum livro neste filtro' : 'Sua estante está vazia';
    v.querySelector('p').textContent = q ? 'Confira a busca ou adicione o livro que falta.' : filtra ? 'Clique de novo no ícone marcado lá em cima para ver todos.' : 'Arraste livros, HQs ou mangás para cá (PDF, CBZ, CBR, EPUB), ou crie um caderno em branco para escrever.';
  }
  $('#lista-acessivel').replaceChildren(...lista.map(l => h('li', {}, h('button', { 'data-id': l.id, onfocus: () => cena.sobrevoar(l.id), onblur: () => cena.sobrevoar(null), onclick: () => escolher(l.id) }, `${l.titulo}, ${situacao(l)}`))));
}
async function carregarImagens(l) {
  const guardadas = imagens.get(l.id) || {}; imagens.set(l.id, guardadas);
  try { if (l.capa.base !== 'cor') guardadas[l.capa.base] ??= await lerImagem(l.id, { imagem: 'capa-imagem.jpg', arte: 'capa-arte.jpg' }[l.capa.base] || 'capa-original.jpg'); }
  catch (e) { console.error('Capa de', l.titulo, e); }
  try { if (l.temLogo) guardadas.logo ??= await lerImagem(l.id, 'capa-logo.png'); } catch (e) { console.error('Logo de', l.titulo, e); }
  try { if (l.capa.base === 'arte') guardadas.pecas ??= await lerImagem(l.id, 'capa-pecas.png'); } catch (e) { console.error('Camadas de', l.titulo, e); }
  return guardadas;
}
async function carregarCapa(l) {
  const guardadas = await carregarImagens(l);
  cena.camadas(l.id, guardadas.logo || null, guardadas.pecas || null);
  cena.imagem(l.id, guardadas[l.capa.base] || null);
}
// Só o livro escolhido fica com as imagens originais na memória; os outros já estão pintados
function aliviar(id) { if (id === escolhido) return; for (const v of Object.values(imagens.get(id) || {})) v?.close?.(); imagens.delete(id); cena.aliviar(id); }
async function recarregar(id) { const l = achar(id); if (l) { await carregarCapa(l); aliviar(id); } }

// ---------- Importar ----------
function corDaBorda(canvas) { // a lombada herda a cor média da borda esquerda da capa
  const d = canvas.getContext('2d').getImageData(0, 0, Math.max(1, canvas.width * .05 | 0), canvas.height).data; let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  return '#' + [r, g, b].map(v => Math.round(v / (d.length / 4)).toString(16).padStart(2, '0')).join('');
}
async function importar({ blob, titulo, autor = '', quadrinho, tipo }, capa) {
  const id = novoId(), u = URL.createObjectURL(blob), tarefa = abrirPdf(u);
  try {
    const pdf = await tarefa.promise, p1 = await pdf.getPage(1), v = p1.getViewport({ scale: 1 }), img = await pintarPagina(p1, 900);
    const l = { id, titulo, autor, paginas: pdf.numPages, proporcao: Math.min(3, Math.max(.3, v.width / v.height)), criado: Date.now(), ultimaPagina: 1, marcadores: [], capa: capaPadrao({ lombada: corDaBorda(img), ...capa }) };
    completar(l);
    l.detectado = capa ? 'caderno' : tipo || await detectar(pdf, titulo);
    if (quadrinho && !['hq', 'manga'].includes(l.detectado)) l.detectado = 'hq'; l.deteccao = VERSAO; l.acento = corViva(img);
    await gravar(id, 'livro.pdf', blob);
    await gravar(id, 'capa-original.jpg', await paraJpeg(img));
    await gravar(id, 'livro.json', JSON.stringify(l)); // por último: só entra na estante quando está completo
    livros.push(l);
    return l;
  } finally { tarefa.destroy(); URL.revokeObjectURL(u); }
}
async function adicionar(arquivos) {
  const lista = [...arquivos], bonsTipos = lista.filter(ehAceito), imagens = bonsTipos.filter(ehImagem);
  if (lista.length > bonsTipos.length) avisar('Alguns arquivos ficaram de fora. A estante aceita PDF, CBZ, CBR, EPUB, TXT e imagens.', true);
  // cada arquivo vira um livro; imagens soltas viram um livro só
  const trabalhos = bonsTipos.filter(a => !ehImagem(a)).map(a => ({ nome: a.name, fazer: p => converter(a, p) }));
  if (imagens.length) trabalhos.push({ nome: imagens[0].name, fazer: p => juntarImagens(imagens, p) });
  if (!trabalhos.length) return;
  voltar(); $('#busca').value = ''; limparFiltros();
  const a = avisar('Colocando na estante…'); let bons = 0; clearTimeout(a.fim);
  for (const [i, t] of trabalhos.entries()) {
    const conta = trabalhos.length > 1 ? `${i + 1} de ${trabalhos.length}: ` : '';
    const progresso = m => { a.textContent = `${conta}${t.nome}${m ? `, ${m}` : ''}`; };
    progresso('');
    try {
      const r = await t.fazer(progresso); progresso('guardando');
      const l = await importar(r); bons++;
      if (r.puladas) avisar(`${r.puladas} ${r.puladas > 1 ? 'páginas' : 'página'} de “${t.nome}” não abriram e ficaram de fora.`, true);
      mostrar(); await carregarCapa(l); aliviar(l.id);
    } catch (e) {
      console.error(e);
      avisar(e.name === 'PasswordException' ? `“${t.nome}” tem senha. Salve uma cópia sem senha e adicione de novo.` : e instanceof ErroImportacao ? `“${t.nome}” ${e.message}.` : `Não foi possível adicionar “${t.nome}”. O arquivo pode estar danificado.`, true);
    }
  }
  a.remove(); if (bons) avisar(bons > 1 ? `${bons} livros na estante` : 'Livro na estante');
}
async function novoCaderno() {
  const r = await perguntar({ titulo: 'Novo caderno', ok: 'Criar caderno', corpo: [
    h('label', { class: 'campo' }, 'Nome', h('input', { name: 'titulo', required: true, maxLength: 120, value: 'Meu caderno' })),
    h('div', { class: 'dupla' }, h('label', { class: 'campo' }, 'Páginas', h('input', { name: 'folhas', type: 'number', min: 1, max: 400, value: 60, required: true })),
      h('label', { class: 'campo' }, 'Folha', h('select', { name: 'pauta' }, [['pautado', 'Pautada'], ['quadriculado', 'Quadriculada'], ['liso', 'Lisa']].map(([v, t]) => h('option', { value: v }, t)))))] });
  if (!r) return;
  try {
    const cor = CORES_CAPA[livros.length % 8], capa = { base: 'cor', cor, cor2: claro(cor) ? '#13213b' : '#ffffff', corTexto: claro(cor) ? '#13213b' : '#ffffff', estampa: 'moldura', mostrarTexto: true, lombada: cor, posicao: 'meio' };
    const l = await importar({ blob: await criarCaderno(+r.folhas, r.pauta), titulo: r.titulo.trim() || 'Meu caderno' }, capa);
    $('#busca').value = ''; limparFiltros(); mostrar(); await carregarCapa(l); escolher(l.id);
  } catch (e) { console.error(e); avisar('Não foi possível criar o caderno.', true); }
}

// Livros que já estavam na estante: identifica aos poucos, em segundo plano
async function identificarAntigos() {
  for (const l of [...livros]) {
    if (l.deteccao === VERSAO) continue;
    while (abrindo) await new Promise(r => setTimeout(r, 1500)); // não disputa com a leitura
    if (!livros.includes(l)) continue;
    const tarefa = abrirPdf(url(l.id, 'livro.pdf'));
    try {
      const pdf = await tarefa.promise, tipo = await detectar(pdf, l.titulo), viva = corViva(await pintarPagina(await pdf.getPage(1), 200));
      if (!livros.includes(l)) continue;
      Object.assign(l, { detectado: tipo, acento: viva, deteccao: VERSAO }); salvar(l); cena.atualizar(l.id);
    } catch (e) { console.error('Não foi possível identificar', l.titulo, e); } finally { tarefa.destroy(); }
  }
}

// ---------- Ficha ----------
const espaco = () => innerWidth <= 760 ? { direita: 0, baixo: ficha.offsetHeight } : { direita: ficha.offsetWidth + 20, baixo: 0 };
function enquadrar() { if (escolhido && !abrindo) cena.focar(escolhido, espaco()); }
addEventListener('resize', () => requestAnimationFrame(enquadrar));

function escolher(id) {
  escolhido = id; $('#topo').hidden = true;
  mostrarFicha(achar(id)); enquadrar(); ficha.querySelector('.forte')?.focus({ preventScroll: true, focusVisible: false });
}
function voltar() {
  if (!escolhido) return;
  editor.fechar(); const id = escolhido; escolhido = null; ficha.hidden = true; $('#topo').hidden = false; cena.modoDesenho(false); cena.soltar(); aliviar(id); if (Object.values(ligados).some(Boolean)) mostrar(); // pode ter saído do filtro
  if (ficha.contains(document.activeElement) || document.activeElement === document.body) $(`#lista-acessivel [data-id="${id}"]`)?.focus({ preventScroll: true, focusVisible: false }), cena.sobrevoar(null);
}
function mostrarFicha(l) {
  cena.modoDesenho(false); ficha.hidden = false; ficha.scrollTop = 0;
  trocar(ficha, 
    h('div', { class: 'linha-t' }, h('div', {}, h('h2', {}, l.titulo), l.autor && h('p', { class: 'sub' }, l.autor), h('p', { class: 'sub' }, situacao(l))), bi('fechar', 'Voltar para a estante', voltar)),
    h('button', { class: 'bt forte largo', id: 'abrir-livro', onclick: () => abrir(l.id) }, l.ultimaPagina > 1 ? `Continuar na página ${l.ultimaPagina}` : 'Abrir livro'),
    l.ultimaPagina > 1 && h('button', { class: 'bt linha largo', onclick: () => abrir(l.id, 1) }, 'Abrir do começo'),
    h('div', { class: 'seg estagios', role: 'group', 'aria-label': 'Estágio da leitura' }, ESTAGIOS.map(([e, n]) => h('button', { type: 'button', id: e === 'lido' ? 'concluido' : 'estagio-' + e, 'aria-pressed': String(estagioDe(l) === e), onclick: ev => { mudarEstagio(l, e); const id = ev.currentTarget.id; mostrarFicha(l); $('#' + id).focus({ focusVisible: false }); } }, n))),
    h('button', { class: 'bt linha largo', id: 'ver-resumo', onclick: () => notas.abrir(l) }, notas.tem(l.id) ? 'Ver resumo' : 'Escrever resumo'),
    h('h3', {}, 'Marcadores'),
    l.marcadores.length ? h('ul', { class: 'marcas' }, l.marcadores.map(m => h('li', {}, h('button', { class: 'ir', onclick: () => abrir(l.id, m.pagina) }, h('i', { class: 'fita', style: { background: m.cor } }), h('span', {}, m.nome), h('b', {}, `p. ${m.pagina}`)))))
      : h('p', { class: 'sub' }, 'Marque páginas durante a leitura. Elas viram adesivos coloridos no livro e abrem direto daqui.'),
    h('div', { class: 'fim' }, h('button', { class: 'bt linha', id: 'virar-lombada', onclick: e => {
      const b = e.currentTarget, ver = b.textContent === 'Ver só a lombada';
      ver ? cena.lombada() : cena.frente(); b.textContent = ver ? 'Ver a capa' : 'Ver só a lombada';
    } }, 'Ver só a lombada'), h('button', { class: 'bt linha', id: 'editar-capa', onclick: async () => { await carregarCapa(l); if (escolhido !== l.id) return; editor.abrir(l); cena.frente(); enquadrar(); } }, 'Editar capa'),
      h('button', { class: 'bt perigo', onclick: () => remover(l) }, 'Tirar da estante')));
}
async function remover(l) {
  if (!await perguntar({ titulo: `Tirar “${l.titulo}” da estante?`, corpo: [h('p', {}, 'O livro e as anotações vão para a pasta biblioteca\\_lixeira, de onde podem ser recuperados.')], ok: 'Tirar da estante', perigo: true })) return;
  try {
    esquecer(l.id); await excluir(l.id); voltar();
    livros = livros.filter(x => x !== l); imagens.delete(l.id); cena.remover(l.id); mostrar();
  } catch (e) { console.error(e); avisar('Não foi possível tirar o livro. Tente de novo.', true); }
}

// ---------- Editor de capa ----------
const editor = criarEditor({ ficha, cena, salvar, imagens, carregarCapa, corDaBorda, concluir });
function concluir(l) { editor.fechar(); cena.frente(); mostrar(); mostrarFicha(l); enquadrar(); }

// ---------- Abrir ----------
async function abrir(id, pagina) {
  if (abrindo) return;
  const l = achar(id), paginaAntes = l.ultimaPagina; abrindo = true;
  if (escolhido !== id) { escolhido = id; $('#topo').hidden = true; cena.focar(id, { direita: 0, baixo: 0 }); }
  cena.modoDesenho(false); ficha.hidden = true;
  try {
    await cena.abrir();
    await abrirLeitor(l, pagina || l.ultimaPagina || 1, {
      mudou: x => cena.marcadores(x.id),
      sair() { abrindo = false; if (l.estagio && l.estagio !== 'lendo' && l.ultimaPagina !== paginaAntes && !l.concluido) { delete l.estagio; salvar(l); } cena.ativar(true); cena.fechar(); mostrar(); mostrarFicha(l); enquadrar(); $('#abrir-livro').focus({ focusVisible: false }); },
    });
    cena.ativar(false);
  } catch (e) {
    console.error(e); abrindo = false; $('#leitor').hidden = true; cena.fechar(); mostrarFicha(l); enquadrar();
    avisar('Não foi possível abrir este livro. Se a estante é pública, o arquivo só existe no computador onde ele foi adicionado.', true);
  }
}

// ---------- Eventos gerais ----------
$('#arquivos').accept = ACEITA;
const MODOS = [['capas', 'Capas'], ['lombadas', 'Lombadas'], ['pilhas', 'Pilhas'], ['carrossel', 'Carrossel'], ['leitura', 'Leitura']];
function modoEstante(m) {
  const caixa = $('#modos'), marcar = q => { for (const [k] of MODOS) $('#ver-' + k).setAttribute('aria-pressed', k === q); }, antes = localStorage.getItem('estante-modo');
  caixa.classList.add('medindo'); marcar(m); const b = $('#ver-' + m), x = b.offsetLeft, w = b.offsetWidth; // mede onde o destaque vai parar
  if (caixa.style.getPropertyValue('--x')) { marcar(antes); caixa.offsetWidth; caixa.classList.remove('medindo'); marcar(m); } else requestAnimationFrame(() => caixa.classList.remove('medindo'));
  caixa.style.setProperty('--x', x + 'px'); caixa.style.setProperty('--w', w + 'px');
  localStorage.setItem('estante-modo', m); cena.modo(m);
}
$('#modos').replaceChildren(...MODOS.map(([k, n]) => h('button', { type: 'button', id: 'ver-' + k, title: n, 'aria-label': n, onclick: () => modoEstante(k) }, icone(k), h('span', {}, n))));
modoEstante(MODOS.some(m => m[0] === localStorage.getItem('estante-modo')) ? localStorage.getItem('estante-modo') : localStorage.getItem('estante-lombadas') ? 'lombadas' : 'capas');
const SELOS = [['ler', 'ver-ler', 'para ler'], ['lendo', 'ver-lendo', 'em andamento'], ['pausado', 'ver-pausados', 'pausados'], ['lido', 'ver-concluidos', 'concluídos']];
function verSelos() {
  for (const [k, id, nome] of SELOS) { const b = $('#' + id); b.setAttribute('aria-pressed', String(!!ligados[k])); b.title = ligados[k] ? `Tirar o filtro: ${nome}` : `Ver só os ${nome}`; b.setAttribute('aria-label', b.title); }
  cena.mostrarSelos(ligados);
}
function limparFiltros() { for (const k in ligados) ligados[k] = false; verSelos(); }
for (const [k, id] of SELOS) $('#' + id).addEventListener('click', () => { ligados[k] = !ligados[k]; verSelos(); mostrar(); });
verSelos(); addEventListener('resize', () => modoEstante(localStorage.getItem('estante-modo')));
$('#busca').addEventListener('input', mostrar);
$('#novo-caderno').addEventListener('click', novoCaderno);
for (const s of ['#adicionar', '#vazio-add']) $(s).addEventListener('click', () => $('#arquivos').click());
$('#arquivos').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; await adicionar(fs); });
addEventListener('keydown', e => { if (!abrindo && !$('#dialogo').open && editor.tecla(e)) return; if (!abrindo && !escolhido && !$('#dialogo').open && !e.target.matches('input,select,textarea') && !e.target.closest('#notas')) { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n && cena.girar(n)) return; if (e.key === 'Enter' && e.target === document.body && cena.escolherCentro()) return; }
  if (e.key === 'Escape' && escolhido && !abrindo && !$('#dialogo').open) { if ($('#capa-pronta')) concluir(achar(escolhido)); else voltar(); } });
let dentro = 0;
const temArquivo = e => [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (temArquivo(e) && !abrindo) { dentro++; $('#soltar').hidden = false; } });
addEventListener('dragleave', e => { if (temArquivo(e) && --dentro <= 0) { dentro = 0; $('#soltar').hidden = true; } });
addEventListener('dragover', e => { if (temArquivo(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!temArquivo(e)) return; e.preventDefault(); dentro = 0; $('#soltar').hidden = true; if (!abrindo) adicionar(e.dataTransfer.files); });

try {
  livros = (await listarLivros()).map(completar);
  await Promise.all(['700 20px "Figtree Variable"', '20px Bangers', '20px Anton', '700 20px Lora', '20px Kalam'].map(f => document.fonts.load(f)));
  mostrar();
  const abrirLink = () => { // link direto para uma página
    const m = /^#\/livro\/([a-z0-9-]+)(?:\/pagina\/(\d+))?/.exec(location.hash);
    if (m && achar(m[1])) abrir(m[1], Number(m[2]) || undefined);
  };
  addEventListener('hashchange', abrirLink); abrirLink();
  notas.carregar();
  for (const l of livros) { await carregarCapa(l); aliviar(l.id); }
  const vitrine = { titulos: () => livros.map(l => l.titulo), // o que os amigos podem ver: nada de PDF nem de anotação
    async montar() { const r = []; for (const l of [...livros]) { const c = document.createElement('canvas'), tinha = imagens.has(l.id), g = await carregarImagens(l); desenharCapa(c, l, g[l.capa.base] || null, 200, { logo: g.logo, pecas: g.pecas }); r.push({ titulo: l.titulo, autor: l.autor || '', estagio: estagioDe(l), paginas: l.paginas, pagina: l.ultimaPagina || 1, capa: c.toDataURL('image/jpeg', .72) }); if (!tinha) aliviar(l.id); } return { livros: r }; } };
  criarNuvem({ vitrine, escolher: id => achar(id) && !abrindo && !editor.aberto && escolher(id), livre: () => !abrindo && !editor.aberto && !$('#dialogo').open });
  identificarAntigos();
} catch (e) { console.error(e); avisar('Não foi possível ler a estante. Feche e abra o programa de novo.', true); }
criarCursor();
if (location.search === '?teste') window.__cena = cena;
