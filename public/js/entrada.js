// Entrar com o GitHub e abrir ou criar a estante, um passo por vez: conta, estante, pronto.
import { $, h, bi, icone, avisar } from './dom.js';

const quando = t => { const d = Math.floor((Date.now() - t) / 864e5); return !t ? '' : d < 1 ? 'usada hoje' : d === 1 ? 'usada ontem' : d < 60 ? `usada há ${d} dias` : `usada em ${new Date(t).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`; };
const PASSOS = ['Conta', 'Estante', 'Pronto'], ONDE = { conta: 0, navegador: 0, procurando: 1, escolher: 1, nova: 1, endereco: 1, enviando: 2, pronto: 2 };

export function criarEntrada({ pedir, fazer, estado, erro, ocupado, painel, limpar }) {
  const d = $('#dialogo');
  let fase = 'conta', contas = null, login = '', achadas = [], nome = 'minha-estante', publica = false, link = '', confirmar = false, recado = '', antes = '', aberta = false, volta = 0, escolhida = '';

  const ir = f => { fase = f; recado = ''; confirmar = false; limpar(); pinta(true); };
  const cartao = (letra, titulo, sub, f, extra = {}) => h('button', { type: 'button', class: 'cartao-e', onclick: f, ...extra }, h('span', { class: 'rosto' }, letra), h('span', {}, h('b', {}, titulo), sub && h('small', {}, sub)), icone('prox'));
  const texto = (t, f, extra = {}) => h('button', { type: 'button', class: 'so-texto', onclick: f, ...extra }, t);
  const voltar = (f, t = 'Voltar') => h('button', { type: 'button', class: 'bt linha', onclick: () => ir(f) }, t);
  const espera = t => h('p', { class: 'espera', role: 'status' }, h('i', {}), t);

  // ---------- O que cada passo faz ----------
  async function entrar(acao, dados = {}) {
    const minha = ++volta; let r;
    if (dados.conta) { login = dados.conta; ir('procurando'); setTimeout(() => { if (minha === volta && !r && fase === 'procurando') ir('navegador'); }, 2500); } else ir('navegador'); // com login guardado nem passa pelo navegador
    try { r = await pedir(acao, dados); } catch (e) { if (minha !== volta) return; volta++; ir('conta'); recado = e.cancelado ? '' : e.message; return pinta(true); }
    if (minha !== volta) return;
    if (r.contas) { contas = r.contas; ir('conta'); recado = 'Essa conta já estava aqui. Escolha na lista.'; return pinta(true); }
    login = r.login; procurar(minha);
  }
  async function procurar(minha = ++volta) {
    ir('procurando');
    try { achadas = (await pedir('estantes', { conta: login })).estantes; if (minha === volta) ir(achadas.length ? 'escolher' : 'nova'); }
    catch (e) { if (minha !== volta) return; achadas = []; ir('nova'); recado = e.message; pinta(true); }
  }
  async function mandar(acao, dados, de) {
    if (ocupado()) return; ir('enviando'); const r = await fazer(acao, dados);
    if (!aberta) { fase = 'conta'; return avisar(r && !r.publico ? 'Sua estante está guardada no GitHub.' : erro() || 'A estante não foi guardada. Tente de novo.', !r || !!r.publico); }
    if (r?.publico) { fase = de; confirmar = true; recado = erro(); return pinta(true); }
    if (r) return ir('pronto');
    if (estado().conectado) { d.close(); return painel(); } // conectou, mas o envio parou: o painel mostra e tenta de novo
    fase = de; recado = erro(); pinta(true);
  }

  // ---------- As telas ----------
  const telas = {
    conta: () => [
      h('h2', {}, 'Leve a estante com você'),
      h('p', {}, 'Ela fica guardada no seu GitHub. Trocou de computador? É só entrar e os livros voltam, na página em que você parou.'),
      contas === null ? espera('Vendo quem já entrou neste computador…') : contas.length
        ? h('div', { class: 'pilha-e' }, contas.map(c => cartao(c[0].toUpperCase(), c, '', () => entrar('conta', { conta: c }), { 'data-conta': c, 'aria-label': `Continuar como ${c}` })), cartao(icone('mais'), 'Entrar com outra conta', 'Abre o GitHub no navegador', () => entrar('outra'), { id: 'nuvem-outra' }))
        : h('button', { type: 'button', class: 'bt forte grande', id: 'nuvem-conectar', onclick: () => entrar('outra') }, 'Entrar com o GitHub'),
      contas && !contas.length && h('p', { class: 'mini' }, 'Ainda não tem conta? ', h('a', { href: 'https://github.com/signup', target: '_blank', rel: 'noopener' }, 'Crie uma, é grátis'), '. Depois volte aqui.'),
    ],
    navegador: () => [h('h2', {}, 'Falta só autorizar'), h('p', {}, 'Se o GitHub abriu no navegador, entre e clique em autorizar. Esta tela segue sozinha.'), espera('Esperando o GitHub…'), h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'bt linha', id: 'nuvem-desistir', onclick: () => { volta++; pedir('desistir').catch(() => {}); ir('conta'); } }, 'Cancelar'))],
    procurando: () => [h('h2', {}, `Oi, ${login}`), espera('Procurando sua estante…')],
    escolher: () => [
      h('h2', {}, achadas.length === 1 ? 'Achei a sua estante' : 'Achei as suas estantes'), h('p', {}, 'Os livros deste computador entram junto com os que já estão lá.'),
      h('div', { class: 'pilha-e' }, achadas.map(e => cartao(icone('lombadas'), e.nome, [e.publica ? 'Pública' : 'Privada', quando(e.em)].filter(Boolean).join(', '), () => { escolhida = e.url; mandar('conectar', { url: e.url, conta: login }, 'escolher'); }, { 'data-estante': e.nome }))),
      confirmar && h('button', { type: 'button', class: 'bt linha perigo', id: 'nuvem-publica-ok', onclick: () => mandar('conectar', { url: escolhida, conta: login, publicoOk: true }, 'escolher') }, 'Entendi, abrir mesmo assim'),
      h('div', { class: 'acoes' }, voltar('conta', 'Trocar de conta'), h('button', { type: 'button', class: 'bt linha', id: 'nuvem-nova', onclick: () => ir('nova') }, 'Criar outra')),
    ],
    nova: () => [
      h('h2', {}, 'Crie a sua estante'),
      h('form', { class: 'nova-e', onsubmit: e => { e.preventDefault(); mandar('criar', { nome, conta: login, publica }, 'nova'); } },
        h('label', { class: 'campo' }, 'Nome', h('input', { id: 'nuvem-nome', value: nome, required: true, maxLength: 80, autocomplete: 'off', spellcheck: false, oninput: e => { const i = e.target, p = i.selectionStart; nome = i.value.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s/g, '-').replace(/[^\w.-]/g, ''); if (nome !== i.value) { i.value = nome; i.setSelectionRange(p, p); } } })),
        h('fieldset', { class: 'escolha' }, h('legend', {}, 'Quem pode ver'), ...[[false, 'Só eu', 'Guarda tudo: livros inteiros, anotações e resumos.'], [true, 'Meus amigos também', 'Mostra capas, títulos e o seu progresso para qualquer pessoa. Livros, anotações e resumos ficam só neste computador, sem cópia na nuvem.']]
          .map(([v, n, t]) => h('label', {}, h('input', { type: 'radio', name: 'quem-ve', id: v ? 'estante-publica' : 'estante-privada', checked: publica === v, onchange: () => { publica = v; } }), h('span', {}, h('b', {}, n), h('small', {}, t))))),
        h('div', { class: 'acoes' }, achadas.length ? voltar('escolher') : voltar('conta', 'Trocar de conta'), h('button', { class: 'bt forte', id: 'nuvem-criar' }, 'Criar estante'))),
      texto('Ela já existe em outro endereço', () => ir('endereco'), { id: 'nuvem-ja' }),
    ],
    endereco: () => [
      h('h2', {}, 'Qual é o endereço?'), h('p', {}, 'Abra a estante no GitHub e copie o que aparece na barra do navegador.'),
      h('form', { class: 'nova-e', onsubmit: e => { e.preventDefault(); mandar('conectar', { url: link, conta: login, publicoOk: confirmar }, 'endereco'); } },
        h('label', { class: 'campo' }, 'Endereço da estante', h('input', { id: 'nuvem-link', value: link, required: true, placeholder: 'https://github.com/seu-nome/minha-estante', autocomplete: 'off', spellcheck: false, oninput: e => { link = e.target.value.trim(); confirmar = false; } })),
        h('div', { class: 'acoes' }, voltar('nova'), h('button', { class: 'bt forte', id: 'nuvem-usar' }, confirmar ? 'Entendi, abrir mesmo assim' : 'Abrir estante'))),
    ],
    enviando: () => [h('h2', {}, 'Arrumando as prateleiras'), espera(`${estado().etapa || 'Conectando'}…`), h('p', {}, 'Na primeira vez pode levar alguns minutos, porque os livros vão inteiros. Pode fechar esta janela e continuar lendo.')],
    pronto: () => [
      h('h2', {}, 'Sua estante está guardada'), estado().publica && !estado().completa ? h('p', {}, 'Quem você segue e também segue você já pode ver. Os livros continuam só neste computador.') : h('p', {}, 'Para ver em outro computador, instale a S.D.A. e entre com a conta ', h('b', {}, login), '.'),
      h('label', { class: 'mostrar' }, h('input', { type: 'checkbox', id: 'nuvem-sozinha', checked: !!estado().auto, onchange: e => fazer('auto', { ligado: e.target.checked }) }), h('span', {}, h('b', {}, 'Guardar sozinha'), h('small', {}, 'Envia enquanto você lê, sem precisar lembrar.'))),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'bt forte', id: 'nuvem-pronto', onclick: () => d.close() }, 'Ver minha estante')),
    ],
  };

  function pinta(forcar) {
    if (!aberta || !d.open) return;
    const chave = JSON.stringify([fase, contas, recado, confirmar, fase === 'enviando' && estado().etapa]); if (!forcar && chave === antes) return; const mudou = antes.split('"')[1] !== fase; antes = chave;
    const n = ONDE[fase];
    d.replaceChildren(h('div', { class: 'entrada' + (mudou ? ' chega' : '') },
      h('div', { class: 'cab' }, h('ol', { class: 'passos', 'aria-label': `Passo ${n + 1} de 3` }, PASSOS.map((p, i) => h('li', { class: i < n || fase === 'pronto' ? 'feito' : '', 'aria-current': i === n ? 'step' : null }, p))), bi('fechar', 'Fechar', () => d.close())),
      ...telas[fase]().flat().filter(Boolean), recado && h('p', { class: 'erro', role: 'alert' }, recado)));
    if (mudou) (d.querySelector('.entrada input[type=text], .entrada input:not([type])') || d.querySelector('.entrada .bt.forte, .cartao-e'))?.focus({ focusVisible: false });
  }
  function abrir() {
    if (d.open) return;
    aberta = true; antes = ''; d.classList.add('dialogo-entrada'); d.onclose = () => { aberta = false; d.classList.remove('dialogo-entrada'); d.onclose = null; if (fase === 'navegador') { volta++; pedir('desistir').catch(() => {}); } if (fase !== 'enviando') fase = 'conta'; };
    d.showModal(); if (fase === 'enviando' && ocupado()) return pinta(true);
    fase = 'conta'; contas = null; login = ''; recado = ''; pinta(true);
    pedir('contas').then(r => { contas = r.contas; }, () => { contas = []; }).then(() => pinta());
  }
  return { abrir, pinta };
}
