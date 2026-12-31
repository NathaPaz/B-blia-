// A estante: cada livro é uma lombada. A cor é o tipo do livro e a largura acompanha o número de capítulos.
import { S, esc, bookIdx, prefs, savePrefs, ICON } from '../core.js';
import { genreOf } from '../path.js';
import { LIVROS } from './livros.js';

export const CAPA = { lei: '#5f6e2d', hist: '#8a5f1c', poe: '#9c4358', prof: '#2c4a86', ev: '#95660a', at: '#a04f2a', cart: '#266b67', ap: '#5e4285' };
const PRATELEIRAS = {
  at: [['Lei', 'GEN', 'DEU'], ['História', 'JOS', 'EST'], ['Poesia e sabedoria', 'JOB', 'SNG'], ['Profetas', 'ISA', 'MAL']],
  nt: [['Evangelhos e Atos', 'MAT', 'ACT'], ['Cartas', 'ROM', 'JUD'], ['Apocalipse', 'REV', 'REV']],
};
const cap = n => `${n} ${n === 1 ? 'capítulo' : 'capítulos'}`;
export function estanteHTML(per) {
  const parte = prefs.testamento || (prefs.lastRead && S.books[bookIdx(prefs.lastRead[0])]?.nt ? 'nt' : 'at'), modo = prefs.verLivros || 'estante';
  const lista = (de, ate) => S.books.slice(bookIdx(de), bookIdx(ate) + 1);
  const lombada = b => {
    const bi = bookIdx(b.id), n = b.words.length, pct = Math.round(per[bi] / n * 100), alt = 158 + (b.id.charCodeAt(0) * 7 + b.id.charCodeAt(1) * 5 + bi * 11) % 5 * 5;
    return `<a class="lombada" href="#/biblia/${b.id}" style="--capa:${CAPA[genreOf(bi).id]};--h:${alt}px;flex-grow:${Math.min(n, 60) + 6}" aria-label="${esc(b.name)}, ${cap(n)}${pct ? `, ${pct}% lido` : ''}"><span>${esc(b.name)}</span>${pct ? `<i style="height:${Math.max(pct, 5)}%"></i>` : ''}</a>`;
  };
  const linha = b => {
    const bi = bookIdx(b.id), n = b.words.length;
    return `<a class="li-livro" href="#/biblia/${b.id}" style="--capa:${CAPA[genreOf(bi).id]}"><i>${esc(b.abbr)}</i><span class="grow"><b>${esc(b.name)}</b><span>${esc(LIVROS[b.id][2])}</span><span class="li-n">${cap(n)}${per[bi] ? `, ${per[bi]} ${per[bi] === 1 ? 'lido' : 'lidos'}` : ''}</span></span></a>`;
  };
  return `<div class="est-topo"><div class="alterna" role="group" aria-label="Testamento">${[['at', 'Antigo'], ['nt', 'Novo']].map(([k, n]) => `<button type="button" data-test="${k}" aria-pressed="${parte === k}">${n} Testamento</button>`).join('')}</div>
      <button type="button" class="est-modo" data-modo="${modo === 'estante' ? 'lista' : 'estante'}">${modo === 'estante' ? 'Ver em lista' : 'Ver na estante'}</button></div>
    ${PRATELEIRAS[parte].map(([nome, de, ate]) => `<section class="prateleira"><h3>${nome}</h3>${modo === 'estante' ? `<div class="livros-pe">${lista(de, ate).map(lombada).join('')}</div>` : lista(de, ate).map(linha).join('')}</section>`).join('')}
    ${modo === 'estante' && per.some(Boolean) ? '<p class="est-dica">A fita dourada mostra quanto você já leu de cada livro.</p>' : ''}`;
}
export function ligaEstante(box, per) {
  box.onclick = e => {
    const t = e.target.closest('[data-test]'), m = e.target.closest('[data-modo]');
    if (!t && !m) return;
    if (t) prefs.testamento = t.dataset.test; else prefs.verLivros = m.dataset.modo;
    savePrefs(); box.innerHTML = estanteHTML(per);
    box.querySelector(t ? `[data-test="${t.dataset.test}"]` : '[data-modo]')?.focus({ preventScroll: true });
  };
}
