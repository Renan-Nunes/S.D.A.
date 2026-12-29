// Painel da nuvem, no jeito do Obsidian Git: o que mudou, preparar, registrar, enviar e baixar.
import { calendario } from './cobrinha.js';
import { $, h, bi, icone, trocar, perguntar, avisar } from './dom.js';
import { descarregar, aoGravar } from './api.js';

async function pedir(acao, dados = {}) {
  const r = await fetch('/api/nuvem' + (acao ? '/' + acao : ''), acao ? { method: 'POST', body: JSON.stringify(dados) } : {});
  if (r.status === 404 && !r.headers.get('content-type')?.includes('json')) throw new Error('Feche a Estante, espere um minuto e abra de novo para usar a nuvem.');
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.erro || 'Não foi possível sincronizar.'), j); return j;
}
const quando = t => { if (!t) return 'ainda não'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'agora mesmo' : m < 60 ? `há ${m} min` : new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
const PADRAO = 'backup da estante: {{date}}';
const dataHora = () => new Date().toLocaleString('sv-SE'); // 2026-12-28 21:40:05, como no Obsidian
const TIPOS = { 'livro.json': 'leitura e capa', 'anotacoes.json': 'anotações', 'livro.pdf': 'PDF', 'livro.sda': 'PDF compactado' };
const mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', ',');
const tipo = p => { const n = p.split('/').pop(); return TIPOS[n.replace(/\.\d\d$/, '')] || (n.startsWith('capa-') ? 'imagem da capa' : n); };
const LETRAS = { M: 'alterado', A: 'novo', U: 'novo', D: 'tirado' };

export function criarNuvem({ livre, escolher, vitrine }) {
  const botao = $('#nuvem'), bola = $('#perfil'), menu = $('#menu-perfil'), painel = $('#painel-nuvem'), d = $('#dialogo');
  let st = { conectado: false }, espera, olhar, novidade = false, indo = false, antes = '', erro = '', login = '', publico = '', nome = 'minha-estante', link = '', quem = '', arvore = !!localStorage.getItem('estante-git-arvore');
  const fechados = new Set();
  const campoMsg = h('input', { id: 'git-mensagem', 'aria-label': 'Mensagem do registro', value: localStorage.getItem('estante-git-mensagem') ?? PADRAO, autocomplete: 'off', oninput: e => localStorage.setItem('estante-git-mensagem', e.target.value), onkeydown: e => { if (e.key === 'Enter') registrar(); } });
  const mensagem = () => (campoMsg.value.trim() || PADRAO).replaceAll('{{date}}', dataHora());
  botao.append(icone('nuvem'));

  const marcar = () => {
    const n = new Set((st.mudancas || []).map(m => m.p)).size, falta = n || st.enviar || st.baixar;
    const e = indo ? 'indo' : !st.conectado ? '' : st.erro ? 'erro' : falta ? 'muda' : 'ok';
    const t = indo ? 'Nuvem: trabalhando' : !st.conectado ? 'Guardar a estante no GitHub' : st.erro ? 'Nuvem: ' + st.erro : n ? `Nuvem: ${n} ${n === 1 ? 'alteração' : 'alterações'}` : st.enviar ? 'Nuvem: falta enviar' : st.baixar ? 'Nuvem: há novidades para baixar' : 'Nuvem em dia';
    botao.dataset.e = e; botao.title = t; botao.setAttribute('aria-label', t); pintarPerfil(); pinta();
  };
  const ver = async () => { try { const n = await pedir(); if (n.ocupado) n.mudancas = st.mudancas, n.titulos = st.titulos, n.enviar = st.enviar, n.baixar = st.baixar; st = n; } catch (e) { st = { conectado: false }; erro = e.message; } marcar(); acompanhar(); };
  let olho2; const acompanhar = () => { clearTimeout(olho2); if (st.tarefa && !indo) olho2 = setTimeout(ver, 1200); }; // compactação em segundo plano
  function recarregar() { if (!novidade) return; if (livre()) location.reload(); else setTimeout(recarregar, 1500); } // os arquivos mudaram: a estante precisa ler de novo

  async function fazer(acao, dados = {}, silencio) {
    if (indo) return; indo = true; erro = ''; marcar();
    const olho = setInterval(async () => { try { st.etapa = (await pedir()).etapa; pinta(); } catch { /* tenta de novo */ } }, 900);
    try { await descarregar(); const r = await pedir(acao, dados); novidade ||= !!r.mudou; if (st.publico && ['sincronizar', 'enviar'].includes(acao)) publicar().catch(console.error); return r; }
    catch (e) { if (silencio) console.error(e); else { erro = e.message; publico = e.publico ? link : ''; } }
    finally { clearInterval(olho); indo = false; await ver(); recarregar(); }
  }
  const agendarEnvio = (ms = 45_000) => { if (!st.auto) return; clearTimeout(espera); espera = setTimeout(() => livre() && !indo ? fazer('sincronizar', { silencio: true }, true) : agendarEnvio(5000), ms); };
  aoGravar(() => { agendarEnvio(); clearTimeout(olhar); olhar = setTimeout(() => { if (st.conectado && !indo) ver(); }, 700); });

  async function registrar() { if (await fazer('registrar', { mensagem: mensagem() })) avisar('Registrado. Falta enviar ao GitHub.'); }
  async function descartar(alvo, oque) {
    if (await perguntar({ titulo: `Descartar ${oque}?`, corpo: [h('p', {}, 'Volta ao último registro. A versão de agora fica guardada em biblioteca\\_lixeira.')], ok: 'Descartar', perigo: true })) fazer('descartar', { alvo });
  }

  // ---------- Listas ----------
  const mini = (ic, rotulo, chave, f) => bi(ic, rotulo, f, { disabled: indo, 'data-k': chave });
  function dobra(chave, classe, texto, ...resto) {
    const aberto = !fechados.has(chave);
    return h('div', { class: 'g-linha ' + classe }, h('button', { type: 'button', class: 'nome', 'aria-expanded': String(aberto), 'data-k': chave, onclick: () => { aberto ? fechados.add(chave) : fechados.delete(chave); pinta(true); } }, icone('prox'), h('span', {}, texto)), ...resto);
  }
  function secao(lado, texto) {
    const ms = (st.mudancas || []).filter(m => m[lado]), pronto = lado === 'x', acoes = (alvo, oque, k) => pronto
      ? [mini('menos', `Retirar ${oque}`, k + '-', () => fazer('retirar', { alvo }))]
      : [mini('desfazer', `Descartar ${oque}`, k + 'd', () => descartar(alvo, oque)), mini('mais', `Preparar ${oque}`, k + '+', () => fazer('preparar', { alvo }))];
    const linha = (m, n) => { const id = m.p.split('/')[0], t = st.titulos?.[id] || id, oque = `${tipo(m.p)} de “${t}”`;
      return h('div', { class: 'g-linha n' + n }, h('button', { type: 'button', class: 'nome', title: `${t}: ${tipo(m.p)}, ${LETRAS[m[lado]] || 'alterado'}`, 'data-k': lado + m.p, onclick: () => escolher(id) }, n === 2 ? h('span', {}, tipo(m.p)) : [h('span', {}, t), h('small', {}, tipo(m.p))]), ...acoes(m.p, oque, lado + m.p), h('em', { 'data-l': m[lado], title: LETRAS[m[lado]] || 'alterado' }, m[lado])); };
    const r = [dobra(lado, 'grupo', texto, ...(ms.length ? acoes('', 'tudo', lado) : []), h('em', {}, ms.length))];
    if (fechados.has(lado)) return r;
    if (!arvore) return [...r, ...ms.map(m => linha(m, 1))];
    const livros = new Map(); for (const m of ms) { const id = m.p.split('/')[0]; (livros.get(id) || livros.set(id, []).get(id)).push(m); }
    for (const [id, seus] of livros) { const k = lado + id, t = st.titulos?.[id] || id; r.push(dobra(k, 'n1', t, ...acoes(id, `“${t}”`, k), h('em', {}, seus.length))); if (!fechados.has(k)) r.push(...seus.map(m => linha(m, 2))); }
    return r;
  }
  function controle() {
    const b = (ic, rotulo, id, f, n) => { const e = bi(ic, rotulo, f, { id: 'git-' + id, disabled: indo, 'data-k': id }); if (n) e.append(h('i', {}, n > 99 ? '99+' : n)); return e; };
    return [
      h('div', { class: 'g-botoes', role: 'toolbar', 'aria-label': 'Ações da nuvem' },
        b('subir', 'Registrar e sincronizar tudo', 'tudo', () => fazer('sincronizar', { mensagem: mensagem() })),
        b('certo', 'Registrar', 'registrar', registrar),
        b('maisc', 'Preparar tudo', 'preparar', () => fazer('preparar')),
        b('menosc', 'Retirar tudo', 'retirar', () => fazer('retirar')),
        b('enviar', 'Enviar ao GitHub', 'enviar', () => fazer('enviar'), st.enviar),
        b('receber', 'Baixar do GitHub', 'baixar', () => fazer('baixar'), st.baixar),
        b('pasta', arvore ? 'Mostrar em lista' : 'Agrupar por livro', 'arvore', () => { arvore = !arvore; localStorage.setItem('estante-git-arvore', arvore ? '1' : ''); pinta(true); }),
        b('girar', 'Atualizar', 'atualizar', () => fazer('verificar', { conversa: true }))),
      h('div', { class: 'g-msg' }, campoMsg, bi('limpar', 'Limpar mensagem', () => { campoMsg.value = ''; localStorage.setItem('estante-git-mensagem', ''); campoMsg.focus(); })),
      indo && h('p', { class: 'g-nada', role: 'status' }, (st.etapa || 'Trabalhando') + '…'),
      ...secao('x', 'Preparadas'), ...secao('y', 'Alterações'),
      h('div', { class: 'g-pe' },
        st.tarefa && h('div', { class: 'g-tarefa', role: 'status' }, `${st.tarefa.oque} “${st.tarefa.titulo}”`, h('progress', { value: st.tarefa.parte, max: 1 })),
        ...(st.compactos || []).filter(c => c.de).map(c => h('p', {}, `“${c.titulo}” sobe compactado: ${mb(c.de)} → ${mb(c.para)} MB. Em outro computador volta idêntico.`)),
        st.fora?.length > 0 && h('p', { class: 'erro' }, `Não deu para preparar para o GitHub: ${st.fora.join(', ')}.`),
        h('label', {}, h('input', { type: 'checkbox', id: 'git-auto', checked: !!st.auto, disabled: indo, 'data-k': 'auto', onchange: e => fazer('auto', { ligado: e.target.checked }) }), 'Sincronizar sozinho'),
        h('p', {}, `Último envio: ${quando(st.ultimo)}`)),
    ];
  }

  // ---------- Conexão ----------
  const campo = (rotulo, valor, por, extra = {}) => h('label', { class: 'campo' }, rotulo, h('input', { value: valor, oninput: e => por(e.target.value.trim()), autocomplete: 'off', spellcheck: false, ...extra }));
  function conexao() {
    if (indo) return h('div', { class: 'nuvem' }, h('p', { role: 'status' }, st.etapa ? st.etapa + '…' : login ? 'Conectando…' : 'Autorize na janela do GitHub que abriu no navegador.'), h('p', {}, 'O primeiro envio pode levar alguns minutos, porque os livros sobem inteiros.'));
    if (login) return h('div', { class: 'nuvem' }, h('p', {}, 'Conta do GitHub: ', h('b', {}, login), '. Vou criar um repositório privado, que só você vê, e enviar seus livros para ele.'),
      campo('Nome do repositório', nome, v => { nome = v; }, { id: 'nuvem-nome' }),
      h('button', { class: 'bt forte', id: 'nuvem-criar', onclick: () => fazer('criar', { nome, conta: login }) }, 'Criar e enviar'),
      h('button', { class: 'bt linha', onclick: () => { login = ''; pinta(); } }, 'Usar outra conta'));
    return h('div', { class: 'nuvem' }, h('p', {}, 'Guarde livros, anotações e o estágio de cada leitura num repositório privado do GitHub. Em outro computador, é só conectar.'),
      h('button', { class: 'bt forte', id: 'nuvem-conectar', onclick: async () => { const r = await fazer('conta', { conta: quem }); if (r) { login = r.login; pinta(); } } }, 'Conectar com o GitHub'),
      publico && h('button', { class: 'bt perigo', onclick: () => fazer('conectar', { url: publico, publicoOk: true }) }, 'Usar mesmo sendo público'),
      h('details', { open: !!(link || quem) }, h('summary', {}, 'Já tenho um repositório ou outra conta'),
        campo('Endereço do repositório', link, v => { link = v; }, { placeholder: 'https://github.com/seu-nome/minha-estante', id: 'nuvem-link' }),
        h('button', { class: 'bt linha', id: 'nuvem-usar', onclick: () => fazer('conectar', { url: link }) }, 'Usar este repositório'),
        campo('Nome da conta, para entrar com outra', quem, v => { quem = v; })));
  }

  function pinta(forcar) {
    if (painel.hidden) return;
    const chave = JSON.stringify([st, indo, erro, login, publico, arvore]); if (!forcar && chave === antes) return; antes = chave;
    const foco = painel.contains(document.activeElement) && (document.activeElement === campoMsg ? campoMsg : document.activeElement.dataset.k), rolo = painel.scrollTop, sel = campoMsg.selectionStart;
    trocar(painel, h('div', { class: 'cab' }, h('h2', {}, 'Nuvem'), bi('fechar', 'Fechar', () => abrir(false))),
      (erro || st.conectado && st.erro) && h('p', { class: 'erro', role: 'alert' }, erro || st.erro), ...(st.conectado ? controle() : [conexao()]));
    painel.scrollTop = rolo;
    if (foco === campoMsg) { campoMsg.focus(); campoMsg.setSelectionRange(sel, sel); } else if (foco) painel.querySelector(`[data-k="${CSS.escape(foco)}"]`)?.focus();
  }
  function abrir(v) {
    painel.hidden = !v; $('#estante').classList.toggle('com-nuvem', v); botao.setAttribute('aria-expanded', String(v)); localStorage.setItem('estante-git-aberto', v ? '1' : '');
    if (v) { pinta(true); if (!indo) ver(); } else (st.conectado ? botao : bola).focus({ focusVisible: false });
  }
  // ---------- Perfil e amigos ----------
  function pintarPerfil() {
    const p = st.perfil, chave = JSON.stringify([st.conectado, p]); botao.hidden = !st.conectado; if (bola.dataset.c === chave) return; bola.dataset.c = chave;
    const t = !st.conectado ? 'Entrar com o GitHub' : p ? `Perfil de ${p.nome}` : 'Seu perfil'; bola.title = t; bola.setAttribute('aria-label', t); bola.classList.toggle('dentro', !!st.conectado);
    trocar(bola, rosto(st.conectado && p, p?.foto && `/api/nuvem/foto?${p.foto}`));
  }
  function rosto(p, foto) { if (!p) return icone('pessoa'); const letra = h('b', {}, (p.nome || p.login)[0].toUpperCase()); return foto ? h('img', { src: foto, alt: '', draggable: false, onerror: e => e.target.replaceWith(letra) }) : letra; }
  function abrirMenu() {
    const p = st.perfil, item = (ic, t, f, extra = {}) => h('button', { type: 'button', onclick: () => { menu.hidePopover(); f(); }, ...extra }, icone(ic), t);
    trocar(menu, h('div', { class: 'quem' }, h('span', { class: 'rosto' }, rosto(p || { nome: '?' }, p?.foto && `/api/nuvem/foto?${p.foto}`)), h('div', {}, h('b', {}, p?.nome || 'Conta do GitHub'), p && h('small', {}, '@' + p.login))),
      item('duas', 'Minhas leituras', minhasLeituras, { id: 'ver-leituras' }), item('amigos', 'Amigos', abrirAmigos, { id: 'ver-amigos' }), item('nuvem', 'Abrir no GitHub', () => window.open(st.url, '_blank', 'noopener')),
      item('fechar', 'Desconectar', async () => { if (await perguntar({ titulo: 'Desconectar do GitHub?', corpo: [h('p', {}, 'Nada é apagado, nem aqui nem no GitHub.')], ok: 'Desconectar' })) { login = ''; await fazer('desconectar'); abrir(false); } }));
    menu.showPopover(); const r = bola.getBoundingClientRect(); menu.style.top = r.bottom + 8 + 'px'; menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
  }
  const NOMES = [['lendo', 'Lendo'], ['pausado', 'Pausados'], ['ler', 'Para ler'], ['lido', 'Lidos']], simples = s => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  function janela(...filhos) { d.classList.add('larga'); d.replaceChildren(h('div', { class: 'social' }, ...filhos.flat().filter(Boolean))); d.onclose = () => { d.classList.remove('larga'); recarregar(); }; if (!d.open) d.showModal(); }
  async function abrirAmigos(denovo) {
    const topo = h('div', { class: 'cab' }, h('h2', {}, 'Amigos'), bi('fechar', 'Fechar', () => d.close())), lista = h('div', { class: 'amigos' }, h('p', { role: 'status' }, 'Procurando seus amigos no GitHub…')), recado = h('p', { class: 'erro', role: 'alert', hidden: true });
    const liga = h('input', { type: 'checkbox', id: 'mostrar-estante', checked: !!st.publico, onchange: async e => {
      const v = e.target.checked; liga.disabled = true; recado.hidden = true;
      try { if (v) await publicar(true); else { await pedir('esconder'); } st.publico = v; avisar(v ? 'Sua estante está visível para os amigos.' : 'Sua estante saiu do ar.'); } catch (x) { e.target.checked = !v; recado.textContent = x.message; recado.hidden = false; }
      liga.disabled = false; } });
    janela(topo, h('label', { class: 'mostrar' }, liga, h('span', {}, h('b', {}, 'Mostrar minha estante'), h('small', {}, 'Publica títulos, autores, capas pequenas, o ponto da leitura e quantas páginas você leu por dia num repositório público, o sda-perfil: qualquer pessoa com o endereço consegue ver. Os livros e as anotações não vão.'))), recado, lista);
    try {
      const { amigos } = await pedir('amigos', { denovo: denovo === true }); if (!lista.isConnected) return;
      trocar(lista, amigos.length ? amigos.map(a => h('button', { type: 'button', class: 'amigo', disabled: !a.vitrine, onclick: () => visitar(a) }, h('span', { class: 'rosto' }, rosto({ nome: a.login }, a.foto)), h('span', {}, h('b', {}, a.login), h('small', {}, a.vitrine ? resumo(a.vitrine.livros) : 'Ainda não mostra a estante')))) : h('p', {}, 'Aqui aparecem as pessoas que você segue no GitHub e que também seguem você.'));
    } catch (e) { trocar(lista, h('p', { class: 'erro', role: 'alert' }, e.message)); }
  }
  const resumo = ls => { const n = ls.filter(l => l.estagio === 'lendo').length; return `${ls.length} ${ls.length === 1 ? 'livro' : 'livros'}${n ? `, ${n} em andamento` : ''}`; };
  async function minhasLeituras() {
    const p = st.perfil, lugar = h('p', { role: 'status' }, 'Lendo o histórico da estante…'); janela(h('div', { class: 'cab' }, h('span', { class: 'rosto' }, rosto(p || { nome: '?' }, p?.foto && `/api/nuvem/foto?${p.foto}`)), h('h2', {}, 'Minhas leituras'), bi('fechar', 'Fechar', () => d.close())),
      lugar);
    try { const { leituras } = await pedir('leituras'); lugar.replaceWith(calendario(leituras, 'Sincronize a estante: as páginas lidas entram no dia do envio.')); } catch (e) { lugar.className = 'erro'; lugar.textContent = e.message; }
  }
  function visitar(a) { // só para olhar
    const meus = new Set(vitrine.titulos().map(simples)), ls = a.vitrine.livros;
    janela(h('div', { class: 'cab' }, bi('voltar', 'Voltar aos amigos', () => abrirAmigos()), h('span', { class: 'rosto' }, rosto({ nome: a.login }, a.foto)), h('h2', {}, `Estante de ${a.login}`), bi('fechar', 'Fechar', () => d.close())),
      calendario(a.vitrine.leituras || {}, `${a.login} ainda não tem páginas registradas.`),
      h('div', { class: 'visita' }, NOMES.map(([e, nome]) => { const seus = ls.filter(l => l.estagio === e); return seus.length && [h('h3', {}, nome, h('small', {}, seus.length)), h('div', { class: 'prateleira' }, seus.map(l => h('figure', {}, l.capa ? h('img', { src: l.capa, alt: '', loading: 'lazy' }) : h('div', { class: 'sem-capa' }, l.titulo), h('figcaption', {}, h('b', {}, l.titulo), h('small', {}, l.autor || (e === 'lido' ? `${l.paginas} páginas` : `página ${l.pagina} de ${l.paginas}`))), meus.has(simples(l.titulo)) && h('em', {}, 'Você também tem'))))]; }).flat().filter(Boolean)));
  }
  let ultima = localStorage.getItem('estante-vitrine') || '';
  async function publicar(forcar) { const v = await vitrine.montar(), chave = String(JSON.stringify(v).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)); if (!forcar && chave === ultima) return; await pedir('publicar', { vitrine: v }); localStorage.setItem('estante-vitrine', ultima = chave); }

  bola.addEventListener('click', () => { if (!st.conectado) abrir(painel.hidden); else abrirMenu(); });
  botao.addEventListener('click', () => abrir(painel.hidden));
  if (localStorage.getItem('estante-git-aberto')) abrir(true);
  ver().then(() => { if (st.conectado) fazer(st.auto ? 'sincronizar' : 'verificar', { silencio: true }, true); }); // ao abrir, vê se veio algo de outro computador
}
