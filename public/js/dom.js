// Pequenos utilitários de interface.
export const $ = s => document.querySelector(s);

export function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? e.style.setProperty(p, x) : (e.style[p] = x);
    else if (k === 'class') e.className = v;
    else if (k in e && !k.startsWith('aria') && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos.flat().filter(f => f != null && f !== false));
  return e;
}

export const DESENHOS = {
  voltar: 'M15 5l-7 7 7 7', ant: 'M15 5l-7 7 7 7', prox: 'M9 5l7 7-7 7', fechar: 'M6 6l12 12M18 6L6 18',
  ler: 'M5 3l6.500 16 2.300-6.700L20.500 10z', caneta: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', marca: 'M9 14l-3 3v3h5l2-2M9 14l4 4 7-9-4-4zM3 22h18',
  borracha: 'M8 20h12M5 13l8-8 6 6-9 9H8l-4-4a2 2 0 010-2zM9 9l6 6', lupa: 'M10.5 4a6.5 6.5 0 100 13a6.5 6.5 0 000-13zM15.5 15.5L21 21M10.5 7.500v6M7.500 10.5h6', postit: 'M4 4h16v10l-6 6H4zM14 20v-6h6', texto: 'M5 7V4h14v3M12 4v16M9 20h6',
  desfazer: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', refazer: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', marcador: 'M6 3h12v18l-6-5-6 5z',
  capas: 'M4 4h7v16H4zM14 4h6v16h-6z', lombadas: 'M4 4h4v16H4zM8 7h4v13H8zM12 4h3v16h-3zM16.500 5l3.500-.8 3 15.500-3.500.7z', pilhas: 'M4 16h16v4H4zM6 12h13v4H6zM4 8h14v4H4zM7 4h11v4H7z', carrossel: 'M8 4h8v16H8zM5 6.500L2 8v8l3 1.500M19 6.500L22 8v8l-3 1.500', leitura: 'M3 5h18M3 12h18M3 19h18M6 5V2M11 5V2M6 12V9M6 19v-3M11 19v-3M16 19v-3',
  nuvem: 'M7 18.500a4.500 4.500 0 01-.6-8.960 6 6 0 0111.600 1.460A3.800 3.800 0 0117.500 18.500zM12 16v-5M9.800 13L12 10.800l2.200 2.200',
  subir: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 16.500V8M8.500 11.200L12 7.700l3.500 3.500', maisc: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12h8M12 8v8', menosc: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12h8', enviar: 'M12 15V4M7.500 8.500L12 4l4.500 4.500M4 14.500V20h16v-5.500', receber: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M4 14.500V20h16v-5.500', pasta: 'M3 19V5h6l2 2.500h8V11M3 19l3.200-8H22l-3 8z', girar: 'M20 5v5h-5M4 19v-5h5M19.300 10A8 8 0 005.600 7.200M4.700 14a8 8 0 0013.700 2.800', limpar: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 9l6 6M15 9l-6 6',
  lesma: 'M2.500 19h12.700c3 0 4.800-1.800 4.800-4.800V10M20 10l-2-3.600M20 10l1.700-3.600M5.200 19a6 6 0 119.600-5.200c0 3.200-4.600 4.200-5.900 1.500-.9-2.100 1-3.800 2.500-3', pausa: 'M8.500 6v12M15.500 6v12', alfinete: 'M8.500 3.500h7M9.700 3.500l-.5 7-3.200 3.700h12l-3.200-3.700-.5-7M12 14.200v6.800', pessoa: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4.500 20.500c.6-4 3.600-6 7.500-6s6.900 2 7.500 6', amigos: 'M9 5a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM2.500 19.500c.5-3.500 3-5.200 6.500-5.200s6 1.700 6.500 5.200M15.500 5.300a3.500 3.500 0 010 6.500M18 14.900c2 .7 3.200 2.200 3.500 4.600',
  certo: 'M5 13l5 5L20 7', menos: 'M5 12h14', mais: 'M5 12h14M12 5v14', uma: 'M6 3h12v18H6z', duas: 'M12 5v15M3 4c4 0 7 0 9 2 2-2 5-2 9-2v14c-4 0-7 0-9 2-2-2-5-2-9-2z',
  painel: 'M4 5h16v14H4zM14 5v14', baixar: 'M12 4v11M7 11l5 5 5-5M4 20h16', lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', ajustar: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
};
export function icone(nome) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', DESENHOS[nome]); s.append(p);
  return s;
}
export const bi = (nome, rotulo, onclick, extra = {}) =>
  h('button', { type: 'button', class: 'ic', title: rotulo, 'aria-label': rotulo, onclick, ...extra }, icone(nome));

export const trocar = (e, ...filhos) => e.replaceChildren(...filhos.flat().filter(f => f != null && f !== false));

export function avisar(texto, erro = false) {
  const a = h('div', { class: 'aviso' + (erro ? ' erro' : '') }, texto);
  $('#avisos').append(a);
  a.fim = setTimeout(() => a.remove(), erro ? 7000 : 3000);
  return a;
}

// Abre o diálogo e devolve os dados do formulário, ou null se a pessoa cancelar.
export function perguntar({ titulo, corpo = [], ok, perigo }) {
  const d = $('#dialogo');
  return new Promise(res => {
    let saida = null;
    const f = h('form', { onsubmit: e => { e.preventDefault(); saida = Object.fromEntries(new FormData(f)); d.close(); } },
      h('h2', {}, titulo), ...corpo,
      h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'bt linha', onclick: () => d.close() }, 'Cancelar'),
        h('button', { class: 'bt ' + (perigo ? 'linha perigo' : 'forte') }, ok)));
    d.replaceChildren(f);
    d.onclose = () => res(saida);
    d.showModal();
  });
}

export const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
export const novoId = () => crypto.randomUUID();
export const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');
