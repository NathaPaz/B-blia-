// Bíblia: busca + livros por tipo (com o quanto já leu de cada um), capítulos e leitor.
import { S, $view, esc, setHeader, setTab, prefs, savePrefs, getBook, bookIdx, stripTags, ICON } from './core.js';
import { renderChapters, bindReader, fontButton } from './reader.js';
import { mapButton, ligaMapas } from './mapa/mapa.js';
import { ligaArrasto } from './arrasto.js';
import { cercaTexto } from './leitura/leitura.js';
import { GENRES, genreOf, chaptersRead, readPerBook, ribbonHTML } from './path.js';

/* ---------- busca ---------- */
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let index = null;
async function buildIndex(onProgress) {
  if (index) return index;
  const out = []; let k = 0;
  for (const b of S.books) {
    const data = await getBook(b.id);
    data.chapters.forEach((vs, ci) => vs.forEach((t, vi) => { const plain = stripTags(t); out.push({ b: b.id, c: ci + 1, v: vi + 1, t: plain, n: norm(plain) }); }));
    onProgress?.(++k);
  }
  return (index = out);
}
let lastQuery = '';

export function viewBible() {
  setHeader(null); setTab('bible');
  const read = chaptersRead();
  const per = readPerBook(read);
  const ids = S.books.map(b => b.id);
  const last = prefs.lastRead;
  $view.innerHTML = `
    <h1 class="page-title">Bíblia</h1>
    <p class="page-sub">Bíblia Livre. Toque num livro para escolher o capítulo.</p>
    <form class="search" id="sf" role="search"><span>${ICON.search}</span><input id="q" type="search" placeholder="Procurar palavras, como “bom pastor”" value="${esc(lastQuery)}" autocomplete="off" enterkeyhint="search" aria-label="Procurar na Bíblia"></form>
    <div id="results"></div>
    <div id="books">
      ${last ? `<a class="btn secondary" href="#/biblia/${last[0]}/${last[1]}" style="margin:6px 0 4px">Continuar em ${esc(S.books[bookIdx(last[0])].name)} ${last[1]}</a>` : ''}
      <div style="margin-top:18px">${ribbonHTML({ read, link: true })}</div>
      ${GENRES.map(g => `<section class="genre"><h3><i style="background:${g.color}"></i>${g.name}</h3><div class="book-list">${
        S.books.slice(ids.indexOf(g.from), ids.indexOf(g.to) + 1).map((b, k) => {
          const bi = ids.indexOf(g.from) + k;
          const pct = Math.round((per[bi] / b.words.length) * 100);
          return `<a class="book" href="#/biblia/${b.id}" style="--c:${g.color}">${esc(b.name)}${pct ? `<span class="fill" style="width:${pct}%"></span>` : ''}</a>`;
        }).join('')}</div></section>`).join('')}
    </div>`;
  const form = document.getElementById('sf'), q = document.getElementById('q'), res = document.getElementById('results');
  form.onsubmit = async e => {
    e.preventDefault(); q.blur();
    const query = q.value.trim(); lastQuery = query;
    document.getElementById('books').hidden = !!query;
    if (!query) { res.innerHTML = ''; return; }
    const words = norm(query).split(/\s+/).filter(w => w.length > 1);
    if (!words.length) return;
    res.innerHTML = '<p class="loading">Procurando…</p>';
    const idx = await buildIndex(n => { if (n % 6 === 0) res.innerHTML = `<p class="loading">Abrindo a Bíblia para a busca… ${Math.round(n / 66 * 100)}%</p>`; });
    const res_ = words.map(w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    const hits = idx.filter(x => res_.every(r => { r.lastIndex = 0; return r.test(x.n); }));
    const mark = (t, n) => {
      const spans = [];
      for (const r of res_) { r.lastIndex = 0; let m; while ((m = r.exec(n))) { let e2 = m.index + m[0].length; while (e2 < n.length && /[a-z0-9]/.test(n[e2])) e2++; spans.push([m.index, e2]); } }
      spans.sort((a, b) => a[0] - b[0]);
      let o = '', last2 = 0;
      for (const [a, b] of spans) { if (a < last2) continue; o += esc(t.slice(last2, a)) + '<mark>' + esc(t.slice(a, b)) + '</mark>'; last2 = b; }
      return o + esc(t.slice(last2));
    };
    res.innerHTML = `<p class="muted small" style="margin:10px 0">${hits.length ? `${hits.length} ${hits.length === 1 ? 'versículo encontrado' : 'versículos encontrados'}${hits.length > 100 ? '. Mostrando os 100 primeiros' : ''}.` : 'Nenhum versículo com essas palavras. Tente menos palavras ou outra forma, como “pastor” em vez de “pastores”.'}</p>` +
      hits.slice(0, 100).map(x => `<a class="result" href="#/biblia/${x.b}/${x.c}/${x.v}"><b>${esc(S.books[bookIdx(x.b)].name)} ${x.c}:${x.v}</b><span>${mark(x.t, x.n)}</span></a>`).join('') +
      '<button class="btn secondary" id="clearQ" style="margin-top:16px">Voltar aos livros</button>';
    document.getElementById('clearQ').onclick = () => { q.value = ''; form.requestSubmit(); };
  };
  if (lastQuery) form.requestSubmit();
}

export function viewChapters(code) {
  const bi = bookIdx(code);
  if (bi < 0) return location.replace('#/biblia');
  const b = S.books[bi];
  setHeader(b.name, '#/biblia'); setTab('bible');
  const read = chaptersRead();
  const g = genreOf(bi);
  $view.innerHTML = `<p class="muted small" style="margin:8px 0 14px">${g.name}. ${b.words.length} ${b.words.length === 1 ? 'capítulo' : 'capítulos'}; os já lidos nos seus planos aparecem coloridos.</p>
    <div class="chapter-grid" style="--c:${g.color}">${b.words.map((_, i) => `<a href="#/biblia/${code}/${i + 1}" class="${read.has(`${bi}:${i + 1}`) ? 'read' : ''}">${i + 1}</a>`).join('')}</div>`;
}

export async function viewChapter(code, c, focusV) {
  const bi = bookIdx(code);
  if (bi < 0) return location.replace('#/biblia');
  const b = S.books[bi];
  c = Math.min(Math.max(1, c), b.words.length);
  setHeader(null); setTab('bible');
  prefs.lastRead = [code, c]; savePrefs();
  const prev = c > 1 ? [code, c - 1] : bi > 0 ? [S.books[bi - 1].id, S.books[bi - 1].words.length] : null;
  const next = c < b.words.length ? [code, c + 1] : bi < S.books.length - 1 ? [S.books[bi + 1].id, 1] : null;
  const nm = ([k, n]) => `${S.books[bookIdx(k)].name} ${n}`;
  $view.innerHTML = `
    <div class="bible-bar">
      <a class="ref-pill" href="#/biblia/${code}" aria-label="${esc(b.name)} ${c}, escolher capítulo">${b.name.length > 12 && b.abbr ? `<span class="longo">${esc(b.name)}</span><span class="curto">${esc(b.abbr)}</span>` : esc(b.name)} ${c} ${ICON.down}</a>
      <span class="ver">BLIVRE</span><span class="spacer"></span>
      <a class="tool-btn" href="#/biblia" aria-label="Livros e busca">${ICON.search}</a>
      ${mapButton([[code, c]])}
      ${fontButton()}
    </div>
    <article class="reader"><div class="loading">Carregando…</div></article>
    <nav class="chapter-nav" aria-label="Capítulos">
      ${prev ? `<a href="#/biblia/${prev[0]}/${prev[1]}">‹ ${esc(nm(prev))}</a>` : ''}
      ${next ? `<a href="#/biblia/${next[0]}/${next[1]}">${esc(nm(next))} ›</a>` : ''}
    </nav>
    <p class="dica-arrasto">Arraste para o lado para mudar de capítulo.</p>`;
  bindReader($view);
  const destino = x => x && { href: `#/biblia/${x[0]}/${x[1]}`, nome: nm(x) };
  ligaArrasto($view, destino(prev), destino(next));
  const here = location.hash;
  let html;
  try { html = await renderChapters([[bi, c]]); }
  catch { html = '<p class="loading">O texto não carregou. Verifique a conexão e tente de novo.</p>'; }
  if (location.hash !== here) return;
  $view.querySelector('.reader').innerHTML = html;
  ligaMapas($view.querySelector('.reader'));
  cercaTexto($view.querySelector('.reader'), [[code, c]], { depois: next && `#/biblia/${next[0]}/${next[1]}`, focado: !!focusV });
  if (focusV) {
    const el = document.getElementById(`v-${code}-${c}-${focusV}`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); }
    return true;
  }
}
