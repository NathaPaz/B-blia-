// Títulos dos trechos: escritos para este app. { GEN: { 1: { 1: 'A criação…', 26: '…' } } }
import { S } from '../core.js';
let dados = null, pedido = null;
export const titulos = () => dados || (pedido ||= fetch('data/titulos.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => (dados = j)).catch(() => { pedido = null; return {}; }));
export const titulosDe = async (code, c) => (await titulos())[code]?.[c] || {};
// assuntos de uma leitura ([[livro, capítulo, de, até]…]), na ordem
export async function assuntos(units) {
  const t = await titulos(), o = [];
  for (const [bi, c, a = 1, b = 999] of units) for (const [v, x] of Object.entries(t[S.books[bi].id]?.[c] || {})) if (+v >= a && +v <= b) o.push(x);
  return o;
}
