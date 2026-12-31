// "O caminho": a faixa com os 66 livros, larguras proporcionais aos capítulos,
// coloridos pelo tipo de livro. É o elemento visual que conecta as telas do app.
import { S, planDays, esc } from './core.js';
import { planDef, planUnits } from './plans.js';

export const GENRES = [
  { id: 'lei', name: 'Lei', from: 'GEN', to: 'DEU', color: 'var(--g-lei)' },
  { id: 'hist', name: 'História', from: 'JOS', to: 'EST', color: 'var(--g-hist)' },
  { id: 'poe', name: 'Poesia', from: 'JOB', to: 'SNG', color: 'var(--g-poe)' },
  { id: 'prof', name: 'Profetas', from: 'ISA', to: 'MAL', color: 'var(--g-prof)' },
  { id: 'ev', name: 'Evangelhos', from: 'MAT', to: 'JHN', color: 'var(--g-ev)' },
  { id: 'at', name: 'Atos', from: 'ACT', to: 'ACT', color: 'var(--g-at)' },
  { id: 'cart', name: 'Cartas', from: 'ROM', to: 'JUD', color: 'var(--g-cart)' },
  { id: 'ap', name: 'Apocalipse', from: 'REV', to: 'REV', color: 'var(--g-ap)' },
];
export function genreOf(bi) {
  const ids = S.books.map(b => b.id);
  return GENRES.find(g => bi >= ids.indexOf(g.from) && bi <= ids.indexOf(g.to));
}

// capítulos lidos em todos os planos: Set de "bi:c"
export function chaptersRead() {
  const set = new Set(), partes = {};
  for (const p of S.me.plans) {
    const days = planDays(p);
    for (const d of Object.keys(p.done)) for (const u of days[d] || []) {
      const k = `${u[0]}:${u[1]}`;
      if (!u[2]) { set.add(k); continue; }
      // um trecho só conta como capítulo quando os trechos lidos cobrem o capítulo todo
      const vs = (partes[k] ||= new Set());
      for (let v = u[2]; v <= u[3]; v++) vs.add(v);
      if (vs.size >= S.books[u[0]].verses[u[1] - 1]) set.add(k);
    }
  }
  return set;
}
// próximo ponto do caminho (livro do plano ativo)
export function readPerBook(read) {
  const per = S.books.map(() => 0);
  for (const k of read) per[+k.split(':')[0]]++;
  return per;
}

/* opts: { read:Set, cover:Set<bi>|null, here:bi|null, link:true|false, thin:false } */
export function ribbonHTML({ read = null, cover = null, here = null, link = false, thin = false } = {}) {
  const per = read ? readPerBook(read) : null;
  const segs = S.books.map((b, bi) => {
    const g = genreOf(bi);
    const n = b.words.length;
    const pct = per ? Math.round((per[bi] / n) * 100) : 100;
    const dim = cover && !cover.has(bi);
    const tag = link ? 'a' : 'span';
    return `<${tag} class="seg${dim ? ' dim' : ''}${here === bi ? ' here' : ''}" style="flex-grow:${n};--c:${g.color}" ${link ? `href="#/biblia/${b.id}"` : ''} title="${esc(b.name)}">
      <i style="height:${per ? pct : 100}%"></i></${tag}>`;
  }).join('');
  return `<div class="ribbon${thin ? ' thin' : ''}${per ? ' progress-mode' : ''}" role="img" aria-label="Faixa dos 66 livros da Bíblia">${segs}</div>`;
}
export function legendHTML() {
  return `<div class="legend">${GENRES.map(g => `<span><i style="background:${g.color}"></i>${g.name}</span>`).join('')}</div>`;
}
// livros cobertos por um plano
export function planCover(kind) {
  return new Set(planUnits(S.books, kind).map(u => u[0]));
}
export { planDef };
