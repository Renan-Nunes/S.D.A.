// Markdown das notas: vira elementos da página, nunca HTML solto.
import { h } from './dom.js';

const REGRAS = [
  [/`([^`]+)`/, m => h('code', {}, m[1])],
  [/\[\[([^\]\n]+)\]\]/, (m, o) => h('button', { type: 'button', class: 'elo', onclick: () => o.citar?.(m[1].trim()) }, m[1].trim())],
  [/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/, m => h('a', { href: m[2], target: '_blank', rel: 'noopener noreferrer' }, m[1])],
  [/\*\*(.+?)\*\*|__(.+?)__/, (m, o) => h('strong', {}, ...linha(m[1] ?? m[2], o))],
  [/~~(.+?)~~/, (m, o) => h('s', {}, ...linha(m[1], o))],
  [/==(.+?)==/, (m, o) => h('mark', {}, ...linha(m[1], o))],
  [/\*([^*\s][^*]*?)\*|(?<![\p{L}\d])_([^_\s][^_]*?)_(?![\p{L}\d])/u, (m, o) => h('em', {}, ...linha(m[1] ?? m[2], o))],
];
function linha(t, o = {}) {
  let melhor = null, qual = null;
  for (const [re, f] of REGRAS) { const m = re.exec(t); if (m && (!melhor || m.index < melhor.index)) { melhor = m; qual = f; } }
  if (!melhor) return t ? [t] : [];
  return [t.slice(0, melhor.index), qual(melhor, o), ...linha(t.slice(melhor.index + melhor[0].length), o)].filter(x => x !== '');
}
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;

export function mostrarMarkdown(texto, o = {}) { // o: { citar(titulo), marcar(numeroDaLinha) }
  const ls = texto.replace(/\r\n?/g, '\n').split('\n'), r = []; let i = 0;
  const especial = l => /^\s*$|^#{1,6}\s|^\s*>|^```|^\s*([-*_])(\s*\1){2,}\s*$/.test(l) || ITEM.test(l);
  while (i < ls.length) {
    const l = ls[i]; let m;
    if (!l.trim()) i++;
    else if (/^```/.test(l)) { const c = []; i++; while (i < ls.length && !/^```/.test(ls[i])) c.push(ls[i++]); i++; r.push(h('pre', {}, h('code', {}, c.join('\n')))); }
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { r.push(h('h' + m[1].length, {}, ...linha(m[2], o))); i++; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { r.push(h('hr')); i++; }
    else if (/^\s*>/.test(l)) { const c = []; while (i < ls.length && /^\s*>/.test(ls[i])) c.push(ls[i++].replace(/^\s*>\s?/, '')); r.push(h('blockquote', {}, ...mostrarMarkdown(c.join('\n'), { citar: o.citar }))); }
    else if (ITEM.test(l)) {
      const pilha = [];
      while (i < ls.length && (m = ITEM.exec(ls[i]))) {
        const nivel = m[1].replace(/\t/g, '  ').length, n = i, tipo = /\d/.test(m[2]) ? 'ol' : 'ul';
        while (pilha.length && pilha.at(-1).nivel > nivel) pilha.pop();
        if (!pilha.length || pilha.at(-1).nivel < nivel) { const lista = h(tipo, tipo === 'ol' ? { start: parseInt(m[2]) } : {}); if (pilha.length) pilha.at(-1).lista.lastChild.append(lista); else r.push(lista); pilha.push({ nivel, lista }); }
        pilha.at(-1).lista.append(h('li', { class: m[3] ? 'tarefa' : '' }, m[3] && h('input', { type: 'checkbox', checked: m[3] !== ' ', disabled: !o.marcar, 'aria-label': m[4] || 'Tarefa', onchange: () => o.marcar(n) }), h('span', {}, ...linha(m[4], o)))); i++;
      }
    } else { const c = [l]; i++; while (i < ls.length && !especial(ls[i])) c.push(ls[i++]); r.push(h('p', {}, ...c.flatMap((x, k) => k ? [h('br'), ...linha(x, o)] : linha(x, o)))); }
  }
  return r;
}
// Título e começo da nota, sem os sinais do Markdown
export function resumoDaNota(texto) {
  const ls = texto.split('\n').map(l => l.replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '').replace(/\*\*|__|~~|==|`|\[\[|\]\]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim()).filter(l => l && !/^[-*_\s]+$/.test(l));
  return { titulo: (ls[0] || 'Nota').slice(0, 60), texto: ls.slice(1).join(' ').slice(0, 130) };
}
