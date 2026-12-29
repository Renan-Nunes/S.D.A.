// Conversa com o servidor local e fila de gravação.
const conferir = async r => { if (!r.ok) throw new Error(await r.text() || `Erro ${r.status}`); return r; };
export const url = (id, nome) => `/api/livros/${id}/${nome}`;
export const listarLivros = () => fetch('/api/livros').then(conferir).then(r => r.json());
export const gravar = (id, nome, corpo) => fetch(url(id, nome), { method: 'PUT', body: corpo }).then(conferir);
export const excluir = id => fetch(`/api/livros/${id}`, { method: 'DELETE' }).then(conferir);
export async function lerAnotacoes(id) {
  const r = await fetch(url(id, 'anotacoes.json'));
  if (r.status === 404) return { paginas: {} };
  return (await conferir(r)).json();
}
export async function lerImagem(id, nome) {
  const r = await fetch(url(id, nome));
  if (r.status === 404) return null;
  return createImageBitmap(await (await conferir(r)).blob());
}

const fila = new Map(); // chave -> {id, nome, obter, timer}
let emCurso = Promise.resolve(), ouvinte = () => {}, falhou = false, ativos = 0;
export const aoMudarEstado = f => { ouvinte = f; };
let gravou = () => {};
export const aoGravar = f => { gravou = f; };

export function agendar(id, nome, obter, espera = 500) {
  const k = `${id}/${nome}`;
  clearTimeout(fila.get(k)?.timer);
  fila.set(k, { id, nome, obter, timer: setTimeout(() => enviar(k), espera) });
  ouvinte('salvando');
}
function enviar(k) {
  const item = fila.get(k);
  if (!item) return emCurso;
  clearTimeout(item.timer); fila.delete(k); ativos++;
  // Em série: uma gravação antiga nunca passa por cima de uma mais nova.
  emCurso = emCurso.then(() => { const v = item.obter(); return gravar(item.id, item.nome, typeof v === 'string' ? v : JSON.stringify(v)); })
    .then(() => { falhou = false; gravou(); }, e => {
      console.error(e); falhou = true;
      if (!fila.has(k)) fila.set(k, { ...item, timer: setTimeout(() => enviar(k), 4000) });
    })
    .finally(() => { ativos--; ouvinte(falhou ? 'erro' : fila.size || ativos ? 'salvando' : 'salvo'); });
  return emCurso;
}
export async function descarregar() { for (const k of [...fila.keys()]) enviar(k); await emCurso; }
export function esquecer(id) { for (const [k, v] of fila) if (v.id === id) { clearTimeout(v.timer); fila.delete(k); } }
addEventListener('visibilitychange', () => { if (document.hidden) descarregar(); });
addEventListener('beforeunload', e => { if (fila.size || ativos) { descarregar(); e.preventDefault(); } });
