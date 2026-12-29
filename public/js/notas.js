// Resumo de cada livro: um + parado ao lado de quem não tem, uma nota flutuando em quem tem.
import { $, h, bi, icone, trocar, avisar } from './dom.js';
import { url, agendar } from './api.js';
import { mostrarMarkdown, resumoDaNota } from './markdown.js';

const simples = s => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
export function criarNotas({ livros, irPara, mudou }) {
  const camada = $('#notas'), d = $('#dialogo'), textos = new Map(), pecas = new Map(); // id -> começo da nota; id -> elemento
  const tem = id => !!textos.get(id)?.trim();
  camada.addEventListener('wheel', e => { e.preventDefault(); $('#cena').dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false }); // rolar em cima de uma nota rola a estante
  addEventListener('blur', () => camada.classList.add('parada')); addEventListener('focus', () => camada.classList.remove('parada'));

  function peca(l) {
    const chave = l.titulo + '\n' + (textos.get(l.id) || ''); let p = pecas.get(l.id);
    if (p?.chave === chave) return p; p?.e.remove();
    const cheia = tem(l.id), r = cheia && resumoDaNota(textos.get(l.id));
    const e = h('button', { type: 'button', class: cheia ? 'nota-livro' : 'nova-nota', tabIndex: -1, title: cheia ? `Resumo de “${l.titulo}”` : `Escrever um resumo de “${l.titulo}”`, 'aria-label': cheia ? `Resumo de “${l.titulo}”` : `Escrever um resumo de “${l.titulo}”`, onclick: () => abrir(l), style: { '--atraso': `-${(l.criado % 50) / 10}s` } },
      cheia ? h('span', { class: 'papel' }, h('b', {}, r.titulo), r.texto && h('span', {}, r.texto)) : icone('mais'));
    camada.append(e); p = { e, chave, onde: '' }; pecas.set(l.id, p); return p;
  }
  // A cena manda onde está o canto de cada livro, a cada quadro em que algo se mexe
  function posicionar(lugares) {
    const vistos = new Set();
    for (const { livro, x, y, escala } of lugares) {
      const p = peca(livro), k = Math.min(1.15, Math.max(tem(livro.id) ? .5 : .72, escala)), onde = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${k.toFixed(3)})`;
      vistos.add(livro.id); if (p.onde !== onde) { p.onde = onde; p.e.style.transform = onde; } if (p.e.hidden) p.e.hidden = false;
    }
    for (const [id, p] of pecas) if (!vistos.has(id) && !p.e.hidden) p.e.hidden = true;
  }

  async function abrir(l) {
    let texto = '', nova = !tem(l.id), editando = nova, mexeu = false;
    if (!nova) try { const r = await fetch(url(l.id, 'resumo.md')); if (r.ok) texto = await r.text(); else if (r.status !== 404) throw new Error(r.status); } catch (e) { console.error(e); return avisar('Não foi possível abrir a nota. Tente de novo.', true); }
    if (d.open) return;
    if (!texto.trim()) { texto = `# ${l.titulo}\n\n`; editando = true; }
    const guardar = () => { mexeu = true; const vai = texto.trim() ? texto : ''; textos.set(l.id, vai.slice(0, 700)); agendar(l.id, 'resumo.md', () => vai); contar(); mudou(); };
    const campo = h('textarea', { class: 'escrita', spellcheck: true, 'aria-label': 'Texto da nota', placeholder: 'Escreva o que ficou do livro…', oninput: () => { texto = campo.value; guardar(); }, onkeydown: tecla }), folha = h('div', { class: 'lida' }), conta = h('small', { role: 'status' });
    const contar = () => { const n = (texto.replace(/[#>*_=`~[\]-]/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length; conta.textContent = `${n} ${n === 1 ? 'palavra' : 'palavras'}${mexeu ? ', salva sozinha' : ''}`; };
    const por = (ini, fim, novo, a, b = a) => { campo.focus(); campo.setSelectionRange(ini, fim); if (!document.execCommand('insertText', false, novo)) { campo.setRangeText(novo, ini, fim, 'end'); campo.dispatchEvent(new Event('input')); } campo.setSelectionRange(a, b); }; // assim o Ctrl+Z continua valendo
    const cercar = s => { const a = campo.selectionStart, b = campo.selectionEnd, t = campo.value.slice(a, b), n = s.length;
      if (campo.value.slice(a - n, a) === s && campo.value.slice(b, b + n) === s) por(a - n, b + n, t, a - n, b - n); else por(a, b, s + t + s, a + n, b + n); };
    const comecar = s => { const v = campo.value, a = v.lastIndexOf('\n', campo.selectionStart - 1) + 1; let b = v.indexOf('\n', campo.selectionEnd); if (b < 0) b = v.length;
      const ls = v.slice(a, b).split('\n'), todas = ls.every(x => x.startsWith(s)), n = ls.map(x => todas ? x.slice(s.length) : s + x.replace(/^(#{1,6}\s|>\s|- \[[ xX]\]\s|- )/, '')).join('\n'); por(a, b, n, a + n.length); };
    function tecla(e) {
      const k = e.key.toLowerCase();
      if (e.ctrlKey && !e.altKey && { b: 1, i: 1, h: 1 }[k]) { e.preventDefault(); cercar({ b: '**', i: '*', h: '==' }[k]); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { // continua a lista; numa linha vazia, sai dela
        const v = campo.value, a = campo.selectionStart, ini = v.lastIndexOf('\n', a - 1) + 1, m = /^(\s*)([-*+]|(\d+)[.)]|>)\s+(\[[ xX]\]\s+)?/.exec(v.slice(ini, a)); if (!m || a !== campo.selectionEnd) return; e.preventDefault();
        if (ini + m[0].length === a) por(ini, a, '', ini); else { const s = `\n${m[1]}${m[3] ? +m[3] + 1 + '.' : m[2]} ${m[4] ? '[ ] ' : ''}`; por(a, a, s, a + s.length); }
      }
    }
    const citar = t => { const x = livros().find(q => simples(q.titulo) === simples(t)) || livros().find(q => simples(q.titulo).includes(simples(t))); if (!x) return avisar(`“${t}” não está na estante.`); d.close(); irPara(x.id); };
    const marcar = n => { const ls = texto.split('\n'); ls[n] = ls[n].replace(/\[([ xX])\]/, (_, c) => c === ' ' ? '[x]' : '[ ]'); texto = ls.join('\n'); guardar(); pintar(); };
    const b = (rotulo, conteudo, f, extra = {}) => h('button', { type: 'button', title: rotulo, 'aria-label': rotulo, onmousedown: e => e.preventDefault(), onclick: f, ...extra }, conteudo);
    const outros = livros().filter(q => q !== l), cita = h('select', { 'aria-label': 'Citar outro livro', title: 'Citar outro livro', onchange: () => { const t = `[[${cita.value}]]`, a = campo.selectionStart; cita.selectedIndex = 0; por(a, campo.selectionEnd, t, a + t.length); } }, h('option', { value: '', disabled: true, selected: true }, 'Citar livro'), ...outros.map(q => h('option', { value: q.titulo }, q.titulo)));
    const barra = h('div', { class: 'barra-nota', role: 'toolbar', 'aria-label': 'Formatação' }, b('Título', 'Título', () => comecar('## ')), b('Negrito (Ctrl+B)', h('b', {}, 'N'), () => cercar('**')), b('Itálico (Ctrl+I)', h('i', {}, 'I'), () => cercar('*')), b('Grifo (Ctrl+H)', h('mark', {}, 'G'), () => cercar('==')), b('Lista', 'Lista', () => comecar('- ')), b('Tarefa', 'Tarefa', () => comecar('- [ ] ')), b('Citação', 'Citação', () => comecar('> ')), outros.length > 0 && cita);
    const troca = h('div', { class: 'seg', role: 'group', 'aria-label': 'Modo da nota' }, ...[['Escrever', true], ['Ler', false]].map(([n, v]) => h('button', { type: 'button', onclick: () => { editando = v; pintar(); } }, n)));
    function pintar() {
      [...troca.children].forEach((x, i) => x.setAttribute('aria-pressed', String(editando === !i))); campo.hidden = barra.hidden = !editando; folha.hidden = editando; contar();
      if (editando) { if (campo.value !== texto) campo.value = texto; campo.focus({ focusVisible: false }); if (!mexeu) campo.setSelectionRange(texto.length, texto.length); } else trocar(folha, ...mostrarMarkdown(texto, { citar, marcar }));
    }
    folha.addEventListener('dblclick', e => { if (!e.target.closest('button,a,input')) { editando = true; pintar(); } });
    const apagar = bi('lixo', 'Apagar a nota', () => { texto = ''; guardar(); d.close(); avisar('A nota foi para a lixeira da estante.'); });
    const alterna = e => { if (e.ctrlKey && e.key.toLowerCase() === 'e') { e.preventDefault(); editando = !editando; pintar(); } };
    d.classList.add('dialogo-nota'); d.addEventListener('keydown', alterna);
    d.onclose = () => { d.classList.remove('dialogo-nota'); d.removeEventListener('keydown', alterna); d.replaceChildren(); mudou(); };
    d.replaceChildren(h('div', { class: 'editor-nota' }, h('div', { class: 'cab' }, h('h2', {}, `Resumo de ${l.titulo}`), troca, !nova && apagar, bi('fechar', 'Fechar', () => d.close())), barra, campo, folha, conta));
    d.showModal(); pintar();
  }
  return { abrir, posicionar, tem,
    async carregar() { try { const r = await fetch('/api/resumos'); if (r.ok) for (const [id, t] of Object.entries(await r.json())) textos.set(id, t); } catch (e) { console.error(e); } mudou(); } };
}
