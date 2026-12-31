// "Seu ano na Palavra": por onde a pessoa passou, algo que marcou e algo que escreveu. Sem notas, metas nem comparação.
import { S, $view, api, fail, toast, esc, setHeader, setTab, planDays, planName, planInfo, verseText, verseRef, HL, bookIdx, ICON } from './core.js';
import { genreOf } from './path.js';
import { CAPA } from './biblia/estante.js';
import { ceuHTML } from './inicio/ceu.js';
import { rostos } from './grupo/mural.js';

const agora = () => new Date();
export const anoDaVez = () => (agora().getMonth() === 11 ? agora().getFullYear() : agora().getFullYear() - 1);
const naJanela = () => { const d = agora(); return (d.getMonth() === 11 && d.getDate() >= 10) || d.getMonth() === 0; };
function dados(ano) {
  const no = t => t > 1 && new Date(t).getFullYear() === ano, livros = new Map(), planos = new Set();
  for (const p of S.me.plans) { const days = planDays(p); for (const [d, t] of Object.entries(p.done)) if (no(t)) { planos.add(p); for (const u of days[d] || []) livros.set(u[0], (livros.get(u[0]) || new Set()).add(u[1])); } }
  return { livros: [...livros].sort((a, b) => a[0] - b[0]), planos: [...planos], marcas: S.me.verses.filter(v => no(v.created_at)), notas: S.me.notes.filter(n => no(n.created_at)) };
}
export function cartaoAno() {
  if (!naJanela()) return '';
  const a = anoDaVez(), d = dados(a);
  return d.livros.length || d.marcas.length ? `<a class="cartao-ano" href="#/ano"><span class="grow"><b>Seu ${a} na Palavra</b><span>Por onde você passou e o que ficou</span></span>${ICON.chevron}</a>` : '';
}
export async function viewAno() {
  setHeader(null); setTab('home');
  const a = anoDaVez(), { livros, planos, marcas, notas } = dados(a);
  const range = (x, y) => { const l = []; for (let v = x; v <= y; v++) l.push(v); return l; };
  // um versículo do meio do ano e a anotação mais comprida: costumam dizer mais do que o último toque
  const mk = marcas.sort((x, y) => x.created_at - y.created_at)[Math.floor(marcas.length / 2)];
  const mv = mk ? marcas.filter(v => v.book === mk.book && v.chapter === mk.chapter && v.color === mk.color && Math.abs(v.created_at - mk.created_at) < 60000).map(v => v.verse).sort((x, y) => x - y) : [];
  const nt = notas.sort((x, y) => y.text.length - x.text.length)[0];
  const mes = t => new Date(t).toLocaleDateString('pt-BR', { month: 'long' });
  const fim = planos.filter(p => planInfo(p).finished);
  $view.innerHTML = `<header class="abre ano-topo">${ceuHTML('noite')}<div class="abre-t"><div><a class="capa-volta" href="#/">${ICON.chevron}Hoje</a><h1>Seu ${a} na Palavra</h1></div></div></header>
    ${livros.length ? `<section><h2>Você passou por aqui</h2><div class="livros-pe">${livros.map(([bi, cs]) => { const b = S.books[bi]; return `<a class="lombada" href="#/biblia/${b.id}" style="--capa:${CAPA[genreOf(bi).id]};--h:${160 + (bi * 7) % 4 * 6}px;flex-grow:${Math.min(cs.size, 40) + 6}"><span>${esc(b.name)}</span></a>`; }).join('')}</div>
      <p class="muted">${livros.length === 1 ? 'Um livro aberto.' : `Estes são os livros que você abriu nos seus planos.`}${fim.length ? ` E você foi até o fim de ${fim.map(p => `<b>${esc(planName(p))}</b>`).join(', ')}.` : ''}</p></section>` : ''}
    ${mk ? `<section><h2>Isto marcou você em ${mes(mk.created_at)}</h2><a class="ano-verso" style="--hl:${HL[mk.color]}" href="#/biblia/${mk.book}/${mk.chapter}/${mv[0]}"><p id="anoV">…</p><span>${esc(verseRef(mk.book, mk.chapter, mv))}</span></a></section>` : ''}
    ${nt ? `<section><h2>Você escreveu</h2><blockquote class="ano-nota">${esc(nt.text)}</blockquote><p class="muted">Em ${mes(nt.created_at)}, lendo ${esc(verseRef(nt.book, nt.chapter, range(nt.verse, nt.verse_to || nt.verse)))}.</p></section>` : ''}
    <section id="anoG" hidden></section>
    ${livros.length || mk || nt ? '' : '<section><h2>Este ano ainda está em branco</h2><p class="muted">Tudo bem. O próximo pode começar com uma página.</p></section>'}
    <section><h2>O que você leva para ${a + 1}?</h2><textarea id="anoT" class="full" rows="4" maxlength="3000" placeholder="Uma palavra, um versículo, um pedido" aria-label="O que você leva para ${a + 1}"></textarea>
      <button class="btn primary" id="anoOk" style="margin-top:10px">Guardar nas minhas notas</button><a class="btn secondary" style="margin-top:8px" href="#/planos">Escolher um plano para ${a + 1}</a></section>`;
  if (mk) verseText(mk.book, mk.chapter, mv).then(t => { const e = document.getElementById('anoV'); if (e) e.textContent = t; }).catch(() => {});
  const ta = document.getElementById('anoT'), k = 'biblia-ano-' + a;
  try { ta.value = localStorage.getItem(k) || ''; } catch {}
  ta.oninput = () => { try { localStorage.setItem(k, ta.value); } catch {} };
  document.getElementById('anoOk').onclick = async e => {
    const t = ta.value.trim(); if (!t) return toast('Escreva uma frase');
    e.target.disabled = true;
    try { await api('POST', '/docs', { body: `<h1>O que levo para ${a + 1}</h1>${t.split('\n').map(x => `<div>${esc(x) || '<br>'}</div>`).join('')}` }); try { localStorage.removeItem(k); } catch {} toast('Guardado em Eu, Notas'); location.hash = '#/eu/notas'; }
    catch (x) { e.target.disabled = false; fail(x); }
  };
  try {
    const g = await api('GET', '/communities'), box = document.getElementById('anoG');
    if (g.length && box) { box.hidden = false; box.innerHTML = `<h2>Quem caminhou com você</h2>${g.map(c => `<a class="ano-grupo" href="#/comunidade/${c.id}">${rostos(c.faces || [], 36, 6)}<b>${esc(c.name)}</b></a>`).join('')}`; }
  } catch {}
}
