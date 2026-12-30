// Nuvem: guarda a biblioteca num repositório Git (GitHub privado), com o estágio de cada leitura.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { empacotar, desempacotar } from './pacote.mjs';
import { diaDe, desenharSvg } from '../public/js/trilha.js';

const LIMITE = 95 * 1024 * 1024; // o GitHub recusa arquivos acima de 100 MB
const PESADO = Number(process.env.ESTANTE_PESADO) || 4 * 1024 * 1024; // a partir daqui vale a pena compactar
const LOTE = 300 * 1024 * 1024; // envios muito grandes caem no meio: vão em partes
const API = process.env.ESTANTE_API_GITHUB || 'https://api.github.com';
const LIVRES = new Set(['README.md', 'leituras.svg', '.gitignore', '.gitattributes', 'estante.json', 'perfil.json', 'LICENSE']);
const PARTICULAR = ['livro.pdf', 'livro.sda*', 'anotacoes.json', 'resumo.md'], ehParticular = f => /(^|\/)(livro\.pdf|livro\.sda(\.\d\d)?|anotacoes\.json|resumo\.md)$/.test(f); // uma estante criada pública não leva nada disso
const ESTAGIOS = [['lendo', 'Lendo'], ['ler', 'Para ler'], ['pausado', 'Pausados'], ['lido', 'Lidos']];
export const estagioDe = l => l.concluido ? 'lido' : l.estagio || (l.ultimaPagina > 1 ? 'lendo' : 'ler');
export class ErroNuvem extends Error { constructor(m, codigo = 400, extra = {}) { super(m); this.codigo = codigo; this.extra = extra; } }

// Junta dois lados que mudaram o mesmo JSON: campo a campo, e só no mesmo campo vale o mais recente
export function juntar(base, a, b, aNovo) {
  const obj = v => v && typeof v === 'object' && !Array.isArray(v), igual = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (igual(a, b) || igual(b, base)) return a;
  if (igual(a, base)) return b;
  if (!obj(a) || !obj(b)) return aNovo ? a : b;
  const r = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const v = juntar(obj(base) ? base[k] : undefined, a[k], b[k], aNovo); if (v !== undefined) r[k] = v; }
  return r;
}

// O Git do computador; se não houver, o que vai dentro do programa
const GIT_EXE = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean).some(p => fs.existsSync(path.join(p, 'git.exe'))) && !process.env.ESTANTE_GIT_PROPRIO ? 'git'
  : [path.join(import.meta.dirname, '..', 'ferramentas', 'git', 'cmd', 'git.exe').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)].find(p => fs.existsSync(p)) || 'git';

export function criarNuvem(DADOS, listar) {
  const GIT = path.join(DADOS, '.git');
  const st = { ocupado: false, etapa: '', erro: '', fora: [], compactos: [], tarefa: null };

  function rodar(args, { conversa = false, espera = 60_000, entrada, bruto = false, nasceu } = {}) {
    return new Promise((ok, no) => {
      const p = spawn(GIT_EXE, args, { cwd: DADOS, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: conversa ? 'always' : 'never', LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' } });
      nasceu?.(p); const s = [], e = []; let t = setTimeout(() => { p.kill(); no(new ErroNuvem('O GitHub demorou demais para responder.', 504)); }, espera);
      p.stdout.on('data', d => s.push(d)); p.stderr.on('data', d => e.push(d)); p.stdin.on('error', () => {});
      p.on('error', x => { clearTimeout(t); no(x.code === 'ENOENT' ? new ErroNuvem('Não encontrei o Git neste computador. Instale a S.D.A. de novo.', 501) : x); });
      p.on('close', c => { clearTimeout(t); const saida = Buffer.concat(s); if (!c) return ok(bruto ? saida : saida.toString('utf8').trim()); const x = new Error(Buffer.concat(e).toString('utf8').trim() || `git terminou com código ${c}`); x.git = c; no(x); });
      p.stdin.end(entrada || '');
    });
  }
  const git = (args, o) => rodar(['--git-dir', GIT, '--work-tree', DADOS, ...args], o);
  const tentar = (args, o) => git(args, o).catch(e => { if (e.git) return null; throw e; });
  const ligada = () => { try { return /^\[remote "origin"\]/m.test(fs.readFileSync(path.join(GIT, 'config'), 'utf8')); } catch { return false; } };
  const confs = async () => Object.fromEntries((await lista0(['config', '--local', '-l', '-z'])).map(l => { const i = l.indexOf('\n'); return [l.slice(0, i), l.slice(i + 1)]; }));
  const conf = async k => (await confs())[k];
  const lista0 = async args => (await git(args)).split('\0').filter(Boolean);

  function traduzir(e) {
    if (e instanceof ErroNuvem) return e;
    const m = e.message; console.error('Nuvem:', m);
    if (/could not resolve host|failed to connect|unable to access.*(timed out|connect)|fetch failed|network/i.test(m)) return new ErroNuvem('Sem internet agora. Suas leituras continuam salvas aqui e sobem na próxima vez.', 503);
    if (/authentication failed|could not read (username|password)|\b40[13]\b|interactiv|denied|cancel/i.test(m)) return new ErroNuvem('O GitHub não aceitou o login. Conecte de novo.', 401);
    if (/rejected|non-fast-forward|fetch first/i.test(m)) return new ErroNuvem('Há novidades no GitHub. Baixe antes de enviar.', 409);
    if (/repository.*not found|does not appear to be a git/i.test(m)) return new ErroNuvem('Repositório não encontrado nesta conta. Confira o endereço.', 404);
    return new ErroNuvem('Não foi possível sincronizar. ' + m.split('\n').at(-1).replace(/https:\/\/[^@\s]*@/g, 'https://').slice(0, 160), 500);
  }

  // ---------- Conta do GitHub ----------
  let esperando = null; // o login aberto no navegador, para poder desistir
  async function comJanela(args, o) {
    let p; try { return await rodar(args, { ...o, nasceu: x => { p = x; if (o.conversa) esperando = x; } }); }
    catch (e) { if (p?.desistiu) throw new ErroNuvem('Login cancelado.', 499, { cancelado: true }); throw e; }
    finally { if (esperando === p) esperando = null; }
  }
  function desistir() { if (esperando) { esperando.desistiu = true; spawn('taskkill', ['/pid', String(esperando.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); } return {}; }
  async function contas() { // quem já entrou no GitHub neste computador
    if (process.env.ESTANTE_GIT_TESTE) return (process.env.ESTANTE_CONTAS || '').split(',').filter(Boolean);
    return (await rodar(['credential-manager', 'github', 'list'], { espera: 15_000 }).catch(() => '')).split('\n').map(l => l.trim()).filter(l => /^[\w-]{1,40}$/.test(l));
  }
  async function outraConta() { // sempre abre o navegador, mesmo com outra conta já guardada
    const antes = await contas(); if (!antes.length || process.env.ESTANTE_GIT_TESTE) return { login: (await conta()).login };
    await comJanela(['credential-manager', 'github', 'login', '--browser', '--force'], { conversa: true, espera: 300_000 });
    const depois = await contas(), nova = depois.find(c => !antes.includes(c)); return nova ? { login: (await conta(nova)).login } : { contas: depois };
  }
  async function credencial(conta, conversa) { // o Git abre o navegador para autorizar, se ainda não tiver o login guardado
    const pedido = `protocol=https\nhost=github.com\n${conta ? `username=${conta}\n` : ''}\n`;
    const r = Object.fromEntries((await comJanela(['credential', 'fill'], { conversa, espera: 300_000, entrada: pedido })).split('\n').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    if (!r.password) throw new ErroNuvem('O login do GitHub não foi concluído.', 401);
    return r;
  }
  async function api(cred, rota, corpo, metodo = corpo ? 'POST' : 'GET') {
    const r = await fetch(API + rota, { method: metodo, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'estante-local', ...(cred && { Authorization: `Bearer ${cred.password}` }) }, body: corpo && JSON.stringify(corpo), signal: AbortSignal.timeout(metodo === 'PUT' ? 120_000 : 20_000) });
    return { status: r.status, dados: await r.json().catch(() => ({})) };
  }
  // A conta da estante fica anotada nela: com mais de um login no computador, o Windows devolvia o de outra conta
  const donoDe = url => /^https:\/\/(?:([\w-]+)@)?github\.com\/([\w-]+)\//.exec(url || '')?.slice(1).find(Boolean);
  async function contaDaEstante() { if (!ligada()) return undefined; const c = await confs(); return c['estante.conta'] || donoDe(c['remote.origin.url']); }
  async function conta(nome, conversa = true, denovo = false) {
    nome ||= await contaDaEstante();
    const cred = await credencial(nome, conversa), r = await api(cred, '/user');
    if (r.status === 401 && conversa && !denovo) { // autorização vencida: esquece só essa e pede outra
      await rodar(['credential', 'reject'], { entrada: `protocol=https\nhost=github.com\nusername=${cred.username}\npassword=${cred.password}\n\n` }).catch(() => {});
      return conta(nome, conversa, true);
    }
    if (r.status !== 200) throw new ErroNuvem('O GitHub não aceitou o login guardado. Tente de novo.', 401);
    await rodar(['credential', 'approve'], { entrada: `protocol=https\nhost=github.com\nusername=${cred.username}\npassword=${cred.password}\n\n` });
    const dona = await contaDaEstante(); if (!dona || dona.toLowerCase() === r.dados.login.toLowerCase()) guardarPerfil(r.dados).catch(() => {});
    return { cred, login: r.dados.login };
  }
  const DESCRICAO = 'Minha estante de livros (S.D.A.)';
  async function estantes(quem) { // as que essa conta já tem no GitHub
    const { cred, login } = await conta(quem), todos = [];
    for (let p = 1; p <= 5; p++) { const r = await api(cred, `/user/repos?affiliation=owner&sort=pushed&per_page=100&page=${p}`); if (r.status !== 200 || !Array.isArray(r.dados)) { if (p === 1) throw new ErroNuvem('O GitHub não mostrou os seus repositórios. Tente de novo.', 502); break; } todos.push(...r.dados); if (r.dados.length < 100) break; }
    let olhar = 12; const achou = await Promise.all(todos.map(async q => q.description === DESCRICAO || q.topics?.includes(MARCA) || /sda|estante|livro|biblioteca/i.test(q.name) && olhar-- > 0 && (await api(cred, `/repos/${login}/${q.name}/contents/estante.json`).catch(() => ({}))).status === 200));
    return { login, estantes: todos.filter((_, i) => achou[i]).map(q => ({ nome: q.name, publica: !q.private, em: Date.parse(q.pushed_at) || 0, url: process.env.ESTANTE_GIT_TESTE || `https://${login}@github.com/${login}/${q.name}.git` })) };
  }
  const MARCA = 'sda-estante'; // etiqueta no GitHub: é por ela que os amigos acham a estante pública
  async function criar({ nome, conta: quem, publica = false }) {
    if (!/^[\w.-]{1,80}$/.test(nome || '')) throw new ErroNuvem('Use só letras sem acento, números e hífen no nome.');
    const { cred, login } = await conta(quem);
    let r = await api(cred, '/user/repos', { name: nome, private: !publica, description: DESCRICAO, auto_init: false });
    if (r.status === 422) {
      if (publica) throw new ErroNuvem(`Você já tem um repositório chamado “${nome}”. Escolha outro nome.`, 409);
      r = await api(cred, `/repos/${login}/${nome}`); if (r.status === 200 && !r.dados.private) throw new ErroNuvem(`Já existe um repositório público chamado “${nome}”. Escolha outro nome.`, 409);
    }
    if (![200, 201].includes(r.status)) throw new ErroNuvem(r.status === 403 || r.status === 404 ? 'O login não tem permissão para criar repositórios. Crie no site e cole o endereço aqui.' : 'O GitHub não criou o repositório. Tente de novo.', 502);
    if (publica) await etiquetar(cred, login, nome);
    return conectar({ url: (publica && process.env.ESTANTE_GIT_TESTE2) || process.env.ESTANTE_GIT_TESTE || `https://${login}@github.com/${login}/${nome}.git`, publica, conta: login });
  }
  async function etiquetar(cred, login, nome) { const r = await api(cred, `/repos/${login}/${nome}/topics`, { names: [...new Set([...((await api(cred, `/repos/${login}/${nome}`)).dados?.topics || []), MARCA])] }, 'PUT'); if (r.status !== 200) throw new ErroNuvem('O GitHub não deixou marcar a estante como pública. Tente de novo.', 502); }

  // Muda só a visibilidade do mesmo repositório. O que já está nele, livros e histórico inclusive, fica visível: a tela avisa antes
  async function tornar({ publica }) {
    const { cred } = await conta(), g = process.env.ESTANTE_GIT_TESTE ? [0, 'fulano', 'teste'] : /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(await conf('remote.origin.url'));
    if (!g) throw new ErroNuvem('Só dá para mudar isso em repositórios do GitHub.');
    if (publica) await etiquetar(cred, g[1], g[2]); // antes de abrir: se falhar aqui, ela continua privada
    const r = await api(cred, `/repos/${g[1]}/${g[2]}`, { private: !publica }, 'PATCH');
    if (r.status !== 200 || r.dados.private !== !publica) throw new ErroNuvem(`O GitHub não deixou tornar a estante ${publica ? 'pública' : 'privada'}. Tente de novo.`, 502);
    await marcar(publica, publica); if (publica && (await conf('estante.vitrine')) === 'sim') await esconder();
    return sincronizar({ conversa: true });
  }

  // ---------- Conectar ----------
  async function conectar({ url, publicoOk, publica = false, conta: quem }) {
    url = String(url || '').trim().replace(/\/$/, '');
    const g = /^https:\/\/(?:[\w-]+@)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(url);
    if (![process.env.ESTANTE_GIT_TESTE, process.env.ESTANTE_GIT_TESTE2].includes(url) && !g && !/^https:\/\/[\w.-]+(:\d+)?\/[\w./-]+$/.test(url)) throw new ErroNuvem('Endereço inválido. Ele é parecido com https://github.com/seu-nome/minha-estante');
    const rep = g ? [g[1], g[2]] : url === process.env.ESTANTE_GIT_TESTE ? ['fulano', 'my_sda'] : null;
    if (rep && !publica && await ehPublico(...rep)) {
      if (!publicoOk) throw new ErroNuvem('Essa estante é pública. Se os livros estão guardados nela, qualquer pessoa pode baixar, e os deste computador também vão aparecer lá.', 409, { publico: true });
      publica = true;
    }
    if (g && !url.includes('@')) { const dono = quem || ((await api(null, `/users/${g[1]}`).catch(() => ({}))).dados?.type === 'User' ? g[1] : ''); if (dono) url = url.replace('https://', `https://${dono}@`); } // o login certo vai junto do endereço
    if (!fs.existsSync(GIT)) await rodar(['init', '-q', '-b', 'main']);
    const cfg = { 'core.autocrlf': 'false', 'core.longpaths': 'true', 'core.quotepath': 'false', 'user.name': 'S.D.A.', 'user.email': 'estante@localhost', 'commit.gpgsign': 'false', 'http.postBuffer': '157286400' };
    for (const [k, v] of Object.entries(cfg)) await git(['config', '--local', k, v]);
    let completa = false; const antes = await tentar(['remote', 'get-url', 'origin']), ramoAntes = await conf('estante.ramo');
    await git(antes === null ? ['remote', 'add', 'origin', url] : ['remote', 'set-url', 'origin', url]);
    try {
      const refs = await git(['ls-remote', '--symref', 'origin'], { conversa: true, espera: 300_000 }), ramo = /ref: refs\/heads\/(\S+)\s+HEAD/.exec(refs)?.[1] || 'main';
      await git(['config', '--local', 'estante.ramo', ramo]);
      if (new RegExp(`refs/heads/${ramo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(refs)) {
        await git(['fetch', '-q', 'origin', `+refs/heads/${ramo}:refs/remotes/origin/${ramo}`], { conversa: true, espera: 1_800_000 });
        const nomes = await lista0(['ls-tree', '-z', '--name-only', `origin/${ramo}`]);
        if (!nomes.includes('estante.json') && nomes.some(n => !LIVRES.has(n))) throw new ErroNuvem('Esse repositório já guarda outras coisas. Use um vazio, só para a estante.', 409);
        if (publica && (await lista0(['ls-tree', '-r', '-z', '--name-only', `origin/${ramo}`])).some(ehParticular)) completa = true; // já está aberta com os livros dentro, pelo app ou pelo site do GitHub: continua assim
      }
    } catch (e) { if (antes === null) await tentar(['remote', 'remove', 'origin']); else { await tentar(['remote', 'set-url', 'origin', antes]); if (ramoAntes) await git(['config', '--local', 'estante.ramo', ramoAntes]); } throw e; }
    if (publica && !completa) try { await limparHistorico(); } catch (e) { if (antes === null) await tentar(['remote', 'remove', 'origin']); else await tentar(['remote', 'set-url', 'origin', antes]); throw e; }
    await marcar(publica, completa); if (quem || donoDe(url)) await git(['config', '--local', 'estante.conta', quem || donoDe(url)]);
    if (completa && rep) await conta(quem, false).then(c => etiquetar(c.cred, ...rep)).catch(e => console.error('Nuvem: etiqueta', e.message)); // aberta pelo site não tem a etiqueta, e os amigos não a achariam
    return sincronizar({ conversa: true });
  }
  const ehPublico = async (dono, nome) => (await api(null, `/repos/${dono}/${nome}`).catch(() => ({}))).status === 200;
  async function limparHistorico() { // refaz o histórico sem os livros, as anotações e os resumos; as datas ficam. O de antes continua guardado aqui
    if (!await temBase()) return;
    const atual = await git(['symbolic-ref', 'HEAD']), limpo = 'refs/estante/limpo'; await tentar(['update-ref', '-d', limpo]);
    const fora = PARTICULAR.map(n => `:(exclude,glob)**/${n}`);
    const fluxo = await git(['fast-export', '--no-data', `--refspec=${atual}:${limpo}`, atual, '--', '.', ...fora], { bruto: true, espera: 600_000 });
    await git(['fast-import', '--quiet', '--force'], { entrada: fluxo, espera: 600_000 });
    if (await temParticular([limpo])) throw new ErroNuvem('Não foi possível separar os livros do histórico. Nada foi enviado.', 500);
    await git(['update-ref', `refs/estante/privada-${Date.now()}`, 'HEAD']); await git(['update-ref', atual, limpo]); await git(['update-ref', '-d', limpo]);
    await git(['read-tree', 'HEAD']); historico = { ate: '', dias: {}, marca: new Map() };
  }
  const temParticular = async revs => (await git(['rev-list', '--objects', ...revs], { espera: 300_000 })).split('\n').some(l => ehParticular(l.slice(41)));
  const ehPublica = async () => (await conf('estante.publica')) === 'sim', soVitrine = async () => await ehPublica() && (await conf('estante.completa')) !== 'sim'; // só vitrine: criada pública, sem os livros
  const marcar = async (publica, completa) => { await git(['config', '--local', 'estante.completa', completa ? 'sim' : 'nao']); await git(['config', '--local', 'estante.publica', publica ? 'sim' : 'nao']); };
  async function desconectar() { if (await tentar(['remote', 'get-url', 'origin']) !== null) await git(['remote', 'remove', 'origin']); st.erro = ''; perfil = null; await Promise.all(['estante-perfil.json', 'estante-foto'].map(f => fsp.rm(path.join(GIT, f), { force: true }))); }

  // ---------- Páginas lidas por dia, tiradas do histórico de sincronizações ----------
  // Em cada registro, o quanto a leitura de um livro avançou entra no dia daquele registro. Voltar páginas não desconta nem conta de novo
  const lidasDe = l => l.concluido ? l.paginas || 0 : l.ultimaPagina > 1 ? Math.min(l.ultimaPagina, l.paginas || l.ultimaPagina) : 0;
  let historico = { ate: '', dias: {}, marca: new Map() };
  async function leituras(agora) { // agora: livros como estão, para contar o que vai no próximo registro
    const ate = await temBase() || '';
    if (ate && ate !== historico.ate) {
      const mudou = []; let dia = '';
      for (const l of (await git(['log', '--reverse', '--no-merges', '--date-order', '--date=format-local:%Y-%m-%d', '--format=@%cd', '--raw', '--no-abbrev', '--no-renames', 'HEAD', '--', ':(glob)*/livro.json'], { espera: 120_000 })).split('\n')) {
        if (l[0] === '@') dia = l.slice(1); else { const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [AM]\t(.+)\/livro\.json$/.exec(l); if (m) mudou.push([dia, m[2], m[1]]); }
      }
      const saida = mudou.length ? await git(['cat-file', '--batch'], { entrada: mudou.map(m => m[2]).join('\n') + '\n', bruto: true, espera: 120_000 }) : Buffer.alloc(0), dias = {}, marca = new Map(); let i = 0;
      for (const [d, id] of mudou) {
        const f = saida.indexOf(10, i), z = +saida.toString('latin1', i, f).split(' ')[2]; if (f < 0 || !Number.isFinite(z)) break;
        try { const n = lidasDe(JSON.parse(saida.toString('utf8', f + 1, f + 1 + z))), a = marca.get(id) || 0; if (n > a) { dias[d] = (dias[d] || 0) + n - a; marca.set(id, n); } } catch { /* registro ilegível: pula */ }
        i = f + z + 2;
      }
      historico = { ate, dias, marca };
    }
    const r = ate ? { ...historico.dias } : {}, hoje = diaDe();
    for (const l of agora || []) { const n = lidasDe(l) - (ate && historico.marca.get(l.id) || 0); if (n > 0) r[hoje] = (r[hoje] || 0) + n; }
    return r;
  }

  // ---------- Página do repositório: a estante para ver no GitHub ----------
  let vitrine = null; // capas pequenas e pontos de leitura, montados pela tela
  async function escreverPagina() {
    const livros = await listar(), esc = s => String(s || '').replace(/[&<>"|]/g, c => `&#${c.charCodeAt(0)};`).replace(/\s+/g, ' ');
    const capa = l => ({ imagem: 'capa-imagem.jpg', arte: l.separado?.base === 'imagem' ? 'capa-imagem.jpg' : 'capa-original.jpg' }[l.capa?.base] || 'capa-original.jpg');
    const conta = e => livros.filter(l => estagioDe(l) === e).length;
    let t = `# Minha estante\n\n${livros.length} ${livros.length === 1 ? 'livro' : 'livros'}: ${ESTAGIOS.map(([e, n]) => `${conta(e)} ${n.toLowerCase()}`).join(', ')}.\n\n![Calendário de leitura](leituras.svg)\n`;
    for (const [e, nome] of ESTAGIOS) {
      const ls = livros.filter(l => estagioDe(l) === e); if (!ls.length) continue;
      t += `\n## ${nome}\n\n| Capa | Livro | Leitura |\n|---|---|---|\n`;
      for (const l of ls) { const pc = e === 'lido' ? 100 : Math.min(99, Math.round((l.ultimaPagina > 1 ? l.ultimaPagina : 0) / l.paginas * 100)), n = Math.round(pc / 10);
        t += `| <img src="${l.id}/${capa(l)}" width="70"> | **${esc(l.titulo)}**${l.autor ? `<br>${esc(l.autor)}` : ''} | ${'▰'.repeat(n)}${'▱'.repeat(10 - n)} ${pc}%<br>${e === 'lido' ? `${l.paginas} páginas` : `página ${l.ultimaPagina || 1} de ${l.paginas}`} |\n`; }
    }
    if (st.compactos.length && !await soVitrine()) t += '\nOs arquivos `livro.sda` são PDFs compactados sem perda. A S.D.A. devolve o original, idêntico, ao sincronizar em outro computador.\n';
    const por = async (n, c) => { const f = path.join(DADOS, n); if (await fsp.readFile(f, 'utf8').catch(() => null) !== c) await fsp.writeFile(f, c); };
    const dias = await leituras(livros), marca = `<!-- ${JSON.stringify(Object.entries(dias).sort())} -->`, svg = path.join(DADOS, 'leituras.svg');
    if (!(await fsp.readFile(svg, 'utf8').catch(() => '')).endsWith(marca)) await fsp.writeFile(svg, desenharSvg(dias) + marca); // só muda quando houve leitura
    await por('README.md', t); await por('.gitignore', '_lixeira/\n*.tmp\n'); await por('.gitattributes', '* -text\n'); await por('estante.json', '{"formato":1}\n');
    if (await ehPublica()) { // o que os amigos veem mora na própria estante
      const v = vitrine || limparVitrine(await fsp.readFile(path.join(DADOS, 'perfil.json'), 'utf8').then(JSON.parse).catch(() => null)) || { livros: [] };
      await por('perfil.json', JSON.stringify({ formato: 1, leituras: Object.fromEntries(Object.entries(dias).sort()), livros: v.livros }));
    } else await fsp.rm(path.join(DADOS, 'perfil.json'), { force: true });
    return livros;
  }

  // ---------- Sincronizar ----------
  // Livro pesado sobe como livro.sda (menor e reversível); o livro.pdf fica só neste computador
  const DIRETOS = path.join(GIT, 'estante-diretos.json'), falhou = new Set();
  const pacotes = async id => (await fsp.readdir(path.join(DADOS, id)).catch(() => [])).filter(n => /^livro\.sda(\.\d\d)?$/.test(n)).sort().map(n => path.join(DADOS, id, n));
  const tamanho = f => fsp.stat(f).then(s => s.size, () => 0);
  let diretos = null, cuidando = null;
  async function deixarGrandes(livros) {
    diretos ||= new Set(await fsp.readFile(DIRETOS, 'utf8').then(JSON.parse).catch(() => []));
    if (await soVitrine()) { await fsp.mkdir(path.join(GIT, 'info'), { recursive: true }); await fsp.writeFile(path.join(GIT, 'info', 'exclude'), PARTICULAR.join('\n') + '\n'); return Object.assign(st, { fora: [], compactos: [] }); }
    const fora = [], linhas = [], compactos = []; let falta = false;
    for (const l of livros) for (const n of await fsp.readdir(path.join(DADOS, l.id))) {
      const z = await tamanho(path.join(DADOS, l.id, n));
      if (n === 'livro.pdf') {
        const ps = await pacotes(l.id);
        if (ps.length) { linhas.push(`/${l.id}/${n}`); compactos.push({ titulo: l.titulo, de: z, para: (await Promise.all(ps.map(tamanho))).reduce((a, b) => a + b, 0) }); }
        else if (z > PESADO && !diretos.has(l.id)) { linhas.push(`/${l.id}/${n}`); falta = true; if (falhou.has(l.id)) fora.push(l.titulo); }
      } else if (z > LIMITE) { linhas.push(`/${l.id}/${n}`); fora.push(l.titulo); }
    }
    for (const l of livros) if (!await tamanho(path.join(DADOS, l.id, 'livro.pdf')) && (await pacotes(l.id)).length) falta = true;
    await fsp.mkdir(path.join(GIT, 'info'), { recursive: true }); await fsp.writeFile(path.join(GIT, 'info', 'exclude'), linhas.join('\n') + '\n'); Object.assign(st, { fora, compactos });
    if (falta && ligada()) cuidar().catch(e => { st.erro = e.message; });
  }
  const cuidar = () => cuidando ||= cuidarDosLivros().finally(() => { cuidando = null; st.tarefa = null; });
  async function cuidarDosLivros() { // compacta o que vai subir e reconstrói o que chegou, em segundo plano
    diretos ||= new Set(await fsp.readFile(DIRETOS, 'utf8').then(JSON.parse).catch(() => []));
    const publica = await soVitrine();
    for (const l of await listar()) {
      if (falhou.has(l.id)) continue;
      const pdf = path.join(DADOS, l.id, 'livro.pdf'), z = await tamanho(pdf), ps = await pacotes(l.id), anda = oque => p => { st.tarefa = { oque, titulo: l.titulo, parte: p }; if (st.ocupado) st.etapa = `${oque} “${l.titulo}”, ${Math.round(p * 100)}%`; };
      try {
        if (!z && ps.length) { anda('Reconstruindo')(0); await desempacotar(ps, pdf, anda('Reconstruindo')); }
        else if (!publica && z > PESADO && !ps.length && !diretos.has(l.id)) {
          if (z > 1.9e9) { falhou.add(l.id); continue; }
          let vale = !await tentar(['ls-files', '--error-unmatch', '--', `${l.id}/livro.pdf`]); // o que já subiu inteiro continua como está
          if (vale) { anda('Compactando')(0); const n = await empacotar(pdf, path.join(DADOS, l.id, 'livro.sda'), anda('Compactando')); if (n > z * .97 && z <= LIMITE) { vale = false; await Promise.all((await pacotes(l.id)).map(f => fsp.rm(f))); } }
          if (!vale) { diretos.add(l.id); await fsp.writeFile(DIRETOS, JSON.stringify([...diretos])); }
        }
      } catch (e) { console.error('Nuvem: livro', l.id, e.message); falhou.add(l.id); if (!z) throw new ErroNuvem(`Não foi possível reconstruir “${l.titulo}”. ${e.message}`, 500); }
    }
  }
  async function recolherSobras(antes) { // livro tirado em outro computador: o PDF que ficou só aqui vai para a lixeira
    for (const d of await fsp.readdir(DADOS, { withFileTypes: true })) if (d.isDirectory() && !/^[._]/.test(d.name) && fs.existsSync(path.join(DADOS, d.name, 'livro.pdf')) && !fs.existsSync(path.join(DADOS, d.name, 'livro.json')) && await tentar(['cat-file', '-e', `${antes}:${d.name}/livro.json`]) !== null) { // um livro que está chegando agora nunca esteve no histórico: esse não se mexe
      await fsp.mkdir(path.join(DADOS, '_lixeira'), { recursive: true }); await fsp.rename(path.join(DADOS, d.name), path.join(DADOS, '_lixeira', `${d.name}-${Date.now()}`)); }
  }
  const GERADOS = ['README.md', 'leituras.svg', '.gitignore', '.gitattributes', 'estante.json', 'perfil.json'];
  const gerados = async () => { const r = []; for (const g of GERADOS) if (fs.existsSync(path.join(DADOS, g)) || await tentar(['ls-files', '--error-unmatch', '--', g]) !== null) r.push(g); return r; };
  async function mudancas() { // [{p: arquivo, x: preparado, y: ainda não}], sem os arquivos que o app gera
    await deixarGrandes(await listar());
    return (await git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], { bruto: true })).toString('utf8').split('\0').filter(l => l.length > 3 && l.slice(3).includes('/')).map(l => ({ p: l.slice(3), x: l[0] === '?' ? '' : l[0].trim(), y: l[1] === '?' ? 'U' : l[1].trim() }));
  }
  const caminhos = (args, ps) => git(['--literal-pathspecs', ...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { entrada: ps.join('\0'), espera: 600_000 });
  const escolhidos = async (alvo, lado) => (await mudancas()).filter(m => m[lado] && (!alvo || m.p === alvo || m.p.startsWith(alvo + '/')));
  const temBase = () => tentar(['rev-parse', '-q', '--verify', 'HEAD']);
  async function preparar(alvo) { const ps = (await escolhidos(alvo, 'y')).map(m => m.p); if (ps.length) await caminhos(['add', '-A'], ps); }
  async function retirar(alvo) { const ps = (await escolhidos(alvo, 'x')).map(m => m.p); if (ps.length) await caminhos(['reset', '-q'], ps); }
  async function descartar(alvo) { // volta ao último registro; a versão de agora vai para a lixeira
    const ms = await escolhidos(alvo, 'y'), lixo = path.join(DADOS, '_lixeira', 'descartados-' + Date.now());
    for (const m of ms) if (m.y !== 'D') { const para = path.join(lixo, m.p); await fsp.mkdir(path.dirname(para), { recursive: true }); await (m.y === 'U' ? fsp.rename : fsp.copyFile)(path.join(DADOS, m.p), para); }
    for (const d of new Set(ms.map(m => m.p.split('/')[0]))) await fsp.rmdir(path.join(DADOS, d)).catch(() => {}); // só sai se ficou vazia
    const ps = ms.filter(m => m.y !== 'U').map(m => m.p); if (ps.length) await caminhos(['restore', '--worktree'], ps);
    return ms.length > 0;
  }
  async function registrar(mensagem) { // só o que foi preparado; sem nada preparado, tudo
    mensagem = String(mensagem || '').trim().slice(0, 500) || undefined;
    const ms = await mudancas(); if (!ms.length) throw new ErroNuvem('Nada mudou desde o último registro.', 409);
    if (!ms.some(m => m.x)) return guardar(mensagem);
    await escreverPagina(); await git(['add', '-A', '--', ...await gerados()]); await git(['commit', '-q', '-m', mensagem || 'Estante atualizada'], { espera: 300_000 });
  }
  async function guardar(mensagem) { // vira histórico: livros novos em lotes, depois o que mudou na leitura
    await cuidar(); const livros = await escreverPagina(), titulo = id => livros.find(l => l.id === id)?.titulo || 'livro tirado da estante';
    await deixarGrandes(livros);
    const lotes = [[]]; let soma = 0; const pastas = new Map();
    for (const f of await lista0(['ls-files', '-z', '--others', '--exclude-standard'])) { const d = f.split('/')[0]; if (f.includes('/')) pastas.set(d, (pastas.get(d) || 0) + (await fsp.stat(path.join(DADOS, f))).size); }
    for (const [d, n] of pastas) { if (soma && soma + n > LOTE) { lotes.push([]); soma = 0; } lotes.at(-1).push(d); soma += n; }
    const gravar = async m => { if (await tentar(['diff', '--cached', '--quiet']) === null) await git(['commit', '-q', '-m', mensagem || m], { espera: 300_000 }); };
    for (const l of lotes) if (l.length) { await git(['add', '-A', '--', ...l], { espera: 600_000 }); await gravar(l.length === 1 ? `Livro: ${titulo(l[0])}` : `${l.length} livros`); }
    await git(['add', '-A'], { espera: 600_000 });
    const quais = [...new Set((await lista0(['diff', '--cached', '--name-only', '-z'])).filter(f => f.includes('/')).map(f => titulo(f.split('/')[0])))];
    await gravar(quais.length === 1 ? `Leitura: ${quais[0]}` : quais.length ? `Leitura de ${quais.length} livros` : 'Estante atualizada');
  }
  async function resolver() { // os dois computadores mexeram no mesmo arquivo
    const partes = new Map();
    for (const l of await lista0(['ls-files', '-u', '-z'])) { const [info, arq] = l.split('\t'), n = +info.split(' ')[2]; (partes.get(arq) || partes.set(arq, new Set()).get(arq)).add(n); }
    for (const [arq, p] of partes) {
      const pasta = arq.split('/')[0];
      if (!p.has(2) || !p.has(3)) { // tirado de um lado e lido no outro: o livro fica, inteiro
        if (arq.includes('/')) await git(['checkout', p.has(2) ? 'HEAD' : 'MERGE_HEAD', '--', pasta]); else await git(['add', '-A', '--', arq]);
        continue;
      }
      if (/\/resumo\.md$/.test(arq)) { // resumo escrito nos dois: ficam os dois textos
        const tmp = await fsp.mkdtemp(path.join(GIT, 'juntar-'));
        try { const lados = await Promise.all([2, 1, 3].map(async n => { const f = path.join(tmp, String(n)); await fsp.writeFile(f, p.has(n) ? await git(['cat-file', 'blob', `:${n}:${arq}`], { bruto: true }) : ''); return f; }));
          await fsp.writeFile(path.join(DADOS, arq), await git(['merge-file', '-p', '--union', ...lados], { bruto: true })); await git(['add', '--', arq]); continue; }
        finally { await fsp.rm(tmp, { recursive: true, force: true }); }
      }
      const quando = async r => +(await git(['log', '-1', '--format=%ct', r, '--', arq]) || 0), aNovo = await quando('HEAD') >= await quando('MERGE_HEAD');
      if (/\.json$/.test(arq) && arq.includes('/')) {
        try {
          const ler = async n => p.has(n) ? JSON.parse(await git(['show', `:${n}:${arq}`])) : undefined;
          await fsp.writeFile(path.join(DADOS, arq), JSON.stringify(juntar(await ler(1), await ler(2), await ler(3), aNovo))); await git(['add', '--', arq]); continue;
        } catch (e) { console.error('Nuvem: não juntou', arq, e.message); }
      }
      await git(['checkout', aNovo ? '--ours' : '--theirs', '--', arq]); await git(['add', '--', arq]);
    }
  }
  const LONGO = conversa => ({ conversa, espera: 1_800_000 });
  const nomes = async () => { const ramo = await conf('estante.ramo') || 'main'; return { ramo, remoto: `origin/${ramo}` }; };
  async function verificar(conversa) { // só olha se há novidade
    const { ramo, remoto } = await nomes(); st.etapa = 'Procurando novidades';
    if (!await git(['ls-remote', '--heads', 'origin', `refs/heads/${ramo}`], LONGO(conversa))) { await tentar(['update-ref', '-d', `refs/remotes/${remoto}`]); return false; }
    await git(['fetch', '-q', 'origin', `+refs/heads/${ramo}:refs/remotes/${remoto}`], LONGO(conversa)); return true;
  }
  async function baixar(conversa) {
    if (fs.existsSync(path.join(GIT, 'MERGE_HEAD'))) await tentar(['merge', '--abort']);
    if (!await temBase()) await guardar();
    const { remoto } = await nomes();
    if (!await verificar(conversa) || await tentar(['merge-base', '--is-ancestor', remoto, 'HEAD']) !== null) return false;
    const temPerfil = async r => await tentar(['cat-file', '-e', `${r}:perfil.json`]) !== null, base = await tentar(['merge-base', 'HEAD', remoto]), la = await temPerfil(remoto);
    if (base && await temPerfil(base) !== la && await ehPublica() !== la) await marcar(la, la); // outro computador abriu ou fechou a estante: este acompanha
    if ((await mudancas()).length) throw new ErroNuvem('Há novidades no GitHub e alterações aqui. Registre as suas antes de baixar, ou use “Registrar e sincronizar”.', 409);
    st.etapa = 'Baixando'; for (const g of GERADOS) if (await tentar(['checkout', 'HEAD', '--', g]) === null) await fsp.rm(path.join(DADOS, g), { force: true });
    const antes = await git(['rev-parse', 'HEAD']);
    const veio = async () => { await recolherSobras(antes); await cuidar();
      return (await lista0(['diff', '--name-only', '-z', antes, 'HEAD'])).some(f => f.includes('/')); };
    if (await tentar(['merge-base', '--is-ancestor', 'HEAD', remoto]) !== null) { await git(['merge', '-q', '--ff-only', remoto], { espera: 600_000 }); return veio(); } // nada novo aqui: só avança
    try { await git(['merge', '-q', '--no-commit', '--no-ff', '--allow-unrelated-histories', remoto], { espera: 600_000 }); }
    catch (e) { if (!await tentar(['ls-files', '-u'])) { await tentar(['merge', '--abort']); throw e; } await resolver(); }
    await escreverPagina(); await git(['add', '-A'], { espera: 600_000 }); await git(['commit', '-q', '--allow-empty', '-m', 'Junta as leituras de outro computador'], { espera: 300_000 });
    return veio();
  }
  let vistoEm = 0;
  async function conferirEnvio(revs) { // os livros só vão para um lugar público se a pessoa abriu a estante pelo app
    if (await ehPublica()) { if (await soVitrine() && await temParticular(revs)) throw new ErroNuvem('O envio parou: havia livros ou anotações indo para a estante pública.', 409); return; }
    const g = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(await conf('remote.origin.url')); if (!g || Date.now() - vistoEm < 6e5) return;
    if (await ehPublico(g[1], g[2])) throw new ErroNuvem('O repositório da estante está público no GitHub e guarda seus livros inteiros. Deixe-o privado no site, ou use “Tornar pública” aqui se for isso mesmo.', 409); vistoEm = Date.now();
  }
  async function enviar(conversa) {
    if (!await temBase()) throw new ErroNuvem('Registre as alterações antes de enviar.', 409);
    const { ramo, remoto } = await nomes(), existe = await tentar(['rev-parse', '-q', '--verify', `refs/remotes/${remoto}`]);
    const faltam = (await git(['rev-list', '--reverse', '--first-parent', 'HEAD', ...(existe ? [`^${remoto}`] : [])])).split('\n').filter(Boolean);
    await conferirEnvio(existe ? ['HEAD', `^${remoto}`] : ['HEAD']);
    let envios = []; for (const c of faltam) if (!existe || await tentar(['merge-base', '--is-ancestor', remoto, c]) !== null) envios.push(c);
    if (!envios.length && faltam.length) envios = [faltam.at(-1)]; // o GitHub está à frente: ele recusa e avisamos
    for (const [i, c] of envios.entries()) { st.etapa = envios.length > 1 ? `Enviando ${i + 1} de ${envios.length}` : 'Enviando'; await git(['push', '-q', 'origin', `${c}:refs/heads/${ramo}`], LONGO(conversa)); }
    if (envios.length) await git(['update-ref', `refs/remotes/${remoto}`, envios.at(-1)]);
    await git(['config', '--local', 'estante.ultimo', String(Date.now())]);
  }
  async function trocar(conversa, mensagem, tentativa = 0) {
    st.etapa = 'Registrando as alterações'; if (fs.existsSync(path.join(GIT, 'MERGE_HEAD'))) await tentar(['merge', '--abort']);
    await guardar(String(mensagem || '').trim().slice(0, 500) || undefined);
    const mudou = await baixar(conversa);
    try { await enviar(conversa); }
    catch (e) { if (tentativa < 2 && /rejected|non-fast-forward|fetch first/i.test(e.message)) return (await trocar(conversa, mensagem, tentativa + 1)) || mudou; throw e; }
    return mudou;
  }
  let fila = Promise.resolve();
  function vez(f) { // uma operação por vez: duas ao mesmo tempo travam o Git
    const p = fila.then(async () => {
      st.ocupado = true; st.erro = '';
      try { return { mudou: !!await f() }; }
      catch (e) { const x = traduzir(e); st.erro = x.message; throw x; }
      finally { st.ocupado = false; st.etapa = ''; }
    });
    fila = p.catch(() => {}); return p;
  }
  const sincronizar = ({ conversa = false, mensagem } = {}) => vez(() => trocar(conversa, mensagem));
  async function estado() {
    const c = ligada() ? await confs() : {}, url = c['remote.origin.url'];
    const r = { ...st, conectado: !!url, url: url?.replace(/\/\/[^@/]+@/, '//').replace(/\.git$/, '') || null, ultimo: +c['estante.ultimo'] || null, auto: c['estante.auto'] === 'sim', publica: c['estante.publica'] === 'sim', completa: c['estante.completa'] === 'sim', antiga: c['estante.vitrine'] === 'sim' };
    if (!url) return r;
    r.perfil = await lerPerfil(url); if (st.ocupado) return r;
    const remoto = `origin/${c['estante.ramo'] || 'main'}`;
    const [ms, livros, conta] = await Promise.all([mudancas(), listar(), tentar(['rev-list', '--left-right', '--count', `HEAD...${remoto}`])]); // juntas, para o painel responder na hora
    r.mudancas = ms; r.titulos = Object.fromEntries(livros.map(l => [l.id, l.titulo]));
    await Promise.all([...new Set(ms.map(m => m.p.split('/')[0]))].filter(id => !r.titulos[id]).map(async id => { try { r.titulos[id] = JSON.parse(await git(['show', `HEAD:${id}/livro.json`])).titulo; } catch { r.titulos[id] = 'Livro tirado da estante'; } }));
    [r.enviar, r.baixar] = conta ? conta.split(/\s+/).map(Number) : [+(await tentar(['rev-list', '--count', 'HEAD'])) || 0, 0];
    r.fora = st.fora; r.compactos = st.compactos; r.tarefa = st.tarefa; return r;
  }

  // ---------- Perfil ----------
  let perfil = null, buscando = 0;
  const arqPerfil = path.join(GIT, 'estante-perfil.json'), arqFoto = path.join(GIT, 'estante-foto');
  async function guardarPerfil(d) {
    if (!d?.login || !fs.existsSync(GIT)) return;
    let foto = false; try { const u = new URL(d.avatar_url); if (/(^|\.)githubusercontent\.com$/.test(u.hostname)) { u.searchParams.set('s', '128'); const r = await fetch(u, { signal: AbortSignal.timeout(15_000) }); if (r.ok) { await fsp.writeFile(arqFoto, Buffer.from(await r.arrayBuffer())); foto = true; } } } catch { /* sem foto, fica a inicial */ }
    perfil = { login: d.login, nome: d.name || d.login, foto, em: Date.now() }; await fsp.writeFile(arqPerfil, JSON.stringify(perfil));
  }
  async function lerPerfil(url) {
    perfil ||= await fsp.readFile(arqPerfil, 'utf8').then(JSON.parse).catch(() => null);
    if ((!perfil || Date.now() - perfil.em > 864e5 || perfil.login.toLowerCase() !== (await contaDaEstante() || perfil.login).toLowerCase()) && Date.now() - buscando > 6e5) { // em segundo plano, uma vez por dia
      buscando = Date.now();
      (async () => { try { await conta(undefined, false); } catch { const dono = await contaDaEstante() || donoDe(url + '/'); if (dono) await guardarPerfil((await api(null, `/users/${dono}`)).dados); } })().catch(() => {});
    }
    return perfil && { login: perfil.login, nome: perfil.nome, foto: perfil.foto ? perfil.em : 0 };
  }

  // ---------- Amigos: quem se segue dos dois lados e tem a estante pública ----------
  const VITRINE = 'sda-perfil', CRU = process.env.ESTANTE_CRU_GITHUB || 'https://raw.githubusercontent.com';
  let amigosEm = 0, listaAmigos = null;
  const texto = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', inteiro = v => Number.isFinite(v) ? Math.max(0, Math.min(99999, Math.round(v))) : 0;
  function limparVitrine(v) { // veio da internet: só passa o que a tela espera
    if (!v || v.formato !== 1 || !Array.isArray(v.livros)) return null;
    const leituras = Object.fromEntries(Object.entries(v.leituras && typeof v.leituras === 'object' ? v.leituras : {}).filter(([d, n]) => /^\d{4}-\d\d-\d\d$/.test(d) && inteiro(n) > 0).slice(-400).map(([d, n]) => [d, Math.min(5000, inteiro(n))]));
    return { atualizado: inteiro(v.atualizado / 864e5) * 864e5, leituras, livros: v.livros.slice(0, 600).filter(l => l && typeof l === 'object').map(l => ({ titulo: texto(l.titulo, 200), autor: texto(l.autor, 120), estagio: ['lendo', 'ler', 'pausado', 'lido'].includes(l.estagio) ? l.estagio : 'ler', paginas: inteiro(l.paginas), pagina: inteiro(l.pagina), capa: typeof l.capa === 'string' && l.capa.length < 90_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(l.capa) ? l.capa : '' })) };
  }
  async function amigos(denovo) {
    if (listaAmigos && !denovo && Date.now() - amigosEm < 6e5) return listaAmigos;
    const { cred } = await conta();
    const todos = async rota => { const r = []; for (let p = 1; p <= 10; p++) { const x = await api(cred, `${rota}?per_page=100&page=${p}`); if (x.status !== 200 || !Array.isArray(x.dados)) break; r.push(...x.dados); if (x.dados.length < 100) break; } return r; };
    const [sigo, seguem] = await Promise.all([todos('/user/following'), todos('/user/followers')]), meus = new Set(seguem.map(u => u.login)), r = sigo.filter(u => meus.has(u.login) && /^[\w-]{1,40}$/.test(u.login)); let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (i < r.length) { const k = i++, u = r[k]; let v = null; try { const rs = await api(cred, `/users/${u.login}/repos?per_page=100&sort=pushed`), seus = Array.isArray(rs.dados) ? rs.dados : [], e = seus.find(q => !q.private && q.topics?.includes(MARCA)) || seus.find(q => !q.private && q.name === VITRINE); if (!e || !/^[\w.-]{1,100}$/.test(e.name)) throw 0; const x = await fetch(`${CRU}/${u.login}/${e.name}/HEAD/perfil.json`, { signal: AbortSignal.timeout(15_000) }); if (x.ok && +x.headers.get('content-length') < 3e7) v = limparVitrine(await x.json()); } catch { /* sem vitrine */ } r[k] = { login: u.login, foto: /^https:\/\/avatars\.githubusercontent\.com\//.test(u.avatar_url) ? u.avatar_url : '', vitrine: v }; } }));
    amigosEm = Date.now(); return listaAmigos = { amigos: r.sort((a, b) => !!b.vitrine - !!a.vitrine || a.login.localeCompare(b.login)) };
  }
  // Antes a vitrine morava num repositório separado, o sda-perfil: aqui só se tira do ar
  async function esconder() {
    const { cred, login } = await conta(), base = `/repos/${login}/${VITRINE}`, atual = await api(cred, `${base}/contents/perfil.json`);
    if (atual.dados?.sha) { const r = await api(cred, `${base}/contents/perfil.json`, { message: 'Esconde a vitrine', sha: atual.dados.sha }, 'DELETE'); if (r.status !== 200) throw new ErroNuvem('O GitHub não tirou a vitrine do ar. Tente de novo.', 502); }
    await git(['config', '--local', 'estante.vitrine', 'nao']); return {};
  }

  return {
    estado, sincronizar, foto: arqFoto,
    async pedir(acao, dados) { // rotas do app
      try {
        if (dados.vitrine) vitrine = limparVitrine({ ...dados.vitrine, formato: 1 });
        if (acao === 'conta') return { login: (await conta(dados.conta)).login };
        if (acao === 'contas') return { contas: await contas() };
        if (acao === 'outra') return await outraConta();
        if (acao === 'desistir') return desistir();
        if (acao === 'estantes') return await estantes(dados.conta);
        if (acao === 'criar') return await criar({ nome: dados.nome, conta: dados.conta, publica: dados.publica === true });
        if (acao === 'conectar') return await conectar({ url: dados.url, publicoOk: dados.publicoOk === true, conta: dados.conta ? String(dados.conta) : undefined });
        if (!ligada()) throw new ErroNuvem('A estante ainda não está conectada.');
        if (acao === 'amigos') return await amigos(dados.denovo);
        if (acao === 'leituras') return { leituras: await leituras() };
        if (acao === 'tornar') return await tornar({ publica: dados.publica === true });
        if (acao === 'esconder') return await esconder();
        const alvo = dados.alvo ? String(dados.alvo) : '';
        const acoes = {
          sincronizar: () => trocar(true, dados.mensagem), registrar: () => registrar(dados.mensagem).then(() => false), enviar: () => enviar(true).then(() => false), baixar: () => baixar(true),
          verificar: () => verificar(!!dados.conversa).then(() => false), preparar: () => preparar(alvo), retirar: () => retirar(alvo), descartar: () => descartar(alvo),
          auto: () => git(['config', '--local', 'estante.auto', dados.ligado ? 'sim' : 'nao']).then(() => false), desconectar: () => desconectar(),
        };
        if (acao === 'sincronizar' && dados.silencio) return await sincronizar();
        if (Object.hasOwn(acoes, acao)) return await vez(acoes[acao]);
      } catch (e) { throw traduzir(e); }
      throw new ErroNuvem('Não encontrado', 404);
    },
  };
}
