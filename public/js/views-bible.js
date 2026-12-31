// Bíblia: busca + livros por tipo (com o quanto já leu de cada um), capítulos e leitor.
import { S, $view, esc, setHeader, setTab, prefs, savePrefs, getBook, bookIdx, verseRef, labelFor, sheet, ICON } from './core.js';
import { renderChapters, bindReader, fontButton } from './reader.js';
import { mapButton, ligaMapas } from './mapa/mapa.js';
import { ligaArrasto } from './arrasto.js';
import { cercaTexto } from './leitura/leitura.js';
import { genreOf, chaptersRead, readPerBook } from './path.js';
import { TOPICS, planUnits } from './plans.js';
import { INDICE } from './mapa/indice.js';
import { titulos, titulosDe } from './biblia/titulos.js';
import { LIVROS } from './biblia/livros.js';
import { caixaBusca, ligaBusca } from './biblia/busca.js';
import { estanteHTML, ligaEstante, CAPA } from './biblia/estante.js';

const assunto = (code, c) => LIVROS[code]?.[3].find(x => x[0] === c)?.[1] || '';
const LIVRO1 = b => (b.words.length === 1 ? 'Abrir o livro' : 'Começar pelo capítulo 1');

export function viewBible() {
  setHeader(null); setTab('bible');
  const per = readPerBook(chaptersRead());
  const last = prefs.lastRead && bookIdx(prefs.lastRead[0]) >= 0 ? prefs.lastRead : null;
  const rec = (prefs.recentes || []).filter(([k, c]) => bookIdx(k) >= 0 && !(last && k === last[0] && c === last[1])).slice(0, 6);
  const lb = last && S.books[bookIdx(last[0])];
  $view.innerHTML = `
    <header class="biblia-topo"><h1 class="page-title">Bíblia</h1>${caixaBusca()}</header>
    <div id="books">
      ${last ? `<a class="retoma" href="#/biblia/${last[0]}/${last[1]}" style="--capa:${CAPA[genreOf(bookIdx(last[0])).id]}"><span class="grow"><span>Continue de onde parou</span><b>${esc(lb.name)} ${last[1]}</b><span id="retomaT">${esc(assunto(...last))}</span></span>${ICON.chevron}</a>` : ''}
      ${rec.length ? `<div class="recentes" role="group" aria-label="Abertos há pouco"><span>Há pouco</span>${rec.map(([k, c]) => `<a href="#/biblia/${k}/${c}">${esc(S.books[bookIdx(k)].name)} ${c}</a>`).join('')}</div>` : ''}
      <div id="estante">${estanteHTML(per)}</div>
      <h2 class="sec">Quando você precisar</h2>
      <div class="sg-ideias">${TOPICS.map(t => `<button type="button" data-tema="${t.id}">${esc(t.title)}</button>`).join('')}</div>
      <p class="est-dica">Tradução: Bíblia Livre.</p>
    </div>`;
  if (last) titulosDe(...last).then(t => { const e = document.getElementById('retomaT'), x = Object.values(t)[0]; if (e && x) e.textContent = x; });
  ligaEstante(document.getElementById('estante'), per);
  ligaBusca(document.getElementById('books'));
  $view.querySelectorAll('[data-tema]').forEach(x => { x.onclick = () => temaSheet(TOPICS.find(t => t.id === x.dataset.tema)); });
}

function temaSheet(t) {
  const dias = planUnits(S.books, t.id), vistos = new Set();
  sheet(`<p class="sheet-title">${esc(t.title)}</p><p class="muted" style="margin:-6px 0 8px">${esc(t.desc)}</p><div class="menu">${dias.filter(u => { const k = labelFor(S.books, [u], true); return !vistos.has(k) && vistos.add(k); }).map(u => `<a href="#/biblia/${S.books[u[0]].id}/${u[1]}${u[2] > 1 ? `/${u[2]}` : ''}" data-close>${esc(labelFor(S.books, [u], true))}</a>`).join('')}</div>
    <a class="btn secondary" style="margin-top:14px" href="#/novo/${t.id}" data-close>Ler um por dia, como plano</a>`);
}

export function viewChapters(code) {
  const bi = bookIdx(code);
  if (bi < 0) return location.replace('#/biblia');
  const b = S.books[bi], g = genreOf(bi), n = b.words.length, [autor, epoca, tema, chave] = LIVROS[code];
  setHeader(null); setTab('bible');
  const read = chaptersRead(), lido = c => read.has(`${bi}:${c}`), lidos = b.words.filter((_, i) => lido(i + 1)).length;
  const mapas = new Set((INDICE[code] || '').split('|').map(x => parseInt(x)).filter(Boolean));
  const aqui = prefs.lastRead?.[0] === code ? prefs.lastRead[1] : null;
  const prox = aqui || (lidos && lidos < n ? b.words.findIndex((_, i) => !lido(i + 1)) + 1 : 1);
  const min = Math.max(1, Math.round(b.words.reduce((x, y) => x + y, 0) / 200)), tempo = min < 60 ? `${min} min` : `${Math.round(min / 60)} h`;
  const marcas = S.me.verses.filter(v => v.book === code).sort((x, y) => x.chapter - y.chapter || x.verse - y.verse);
  const caps = [...new Set(marcas.map(v => v.chapter))].slice(0, 8);
  const viz = i => S.books[i] && `<a href="#/biblia/${S.books[i].id}">${i < bi ? '‹ ' : ''}${esc(S.books[i].name)}${i > bi ? ' ›' : ''}</a>`;
  $view.innerHTML = `
    <header class="capa-livro" style="--capa:${CAPA[g.id]}">
      <a class="capa-volta" href="#/biblia">${ICON.chevron}Livros</a>
      <h1>${esc(b.name)}</h1><p>${esc(tema)}</p>
      <a class="btn" href="#/biblia/${code}/${prox}">${aqui ? `Continuar no capítulo ${aqui}` : lidos && lidos < n ? `Ler o capítulo ${prox}` : LIVRO1(b)}</a>
    </header>
    <dl class="ficha"><div><dt>Quem escreveu</dt><dd>${esc(autor)}</dd></div><div><dt>Quando</dt><dd>${esc(epoca)}</dd></div><div><dt>Tamanho</dt><dd>${n} ${n === 1 ? 'capítulo' : 'capítulos'}, cerca de ${tempo} de leitura</dd></div></dl>
    ${n > 1 ? `<h2 class="sec">Por onde começar</h2><ul class="chaves">${chave.map(([c, t]) => `<li><a href="#/biblia/${code}/${c}"><i style="--c:${g.color}">${c}</i><span class="grow">${esc(t)}</span>${lido(c) ? `<span class="lido">${ICON.check}<span class="sr">lido</span></span>` : ''}</a></li>`).join('')}</ul>` : ''}
    <h2 class="sec">Capítulos${lidos ? `<span class="muted small">${lidos} de ${n} lidos</span>` : ''}</h2>
    ${n > 1 ? `<div class="alterna caps-modo" role="group" aria-label="Como ver os capítulos"><button type="button" data-caps="n">Números</button><button type="button" data-caps="t">Assuntos</button></div>` : ''}
    <div id="capsT"></div>
    <div class="chapter-grid" style="--c:${g.color}">${b.words.map((_, i) => { const c = i + 1; return `<a href="#/biblia/${code}/${c}" class="${lido(c) ? 'read' : ''}${aqui === c ? ' aqui' : ''}" aria-label="Capítulo ${c}${lido(c) ? ', lido' : ''}${mapas.has(c) ? ', com mapa' : ''}">${c}${mapas.has(c) ? '<i class="tem-mapa"></i>' : ''}</a>`; }).join('')}</div>
    ${mapas.size || lidos ? `<p class="grade-leg">${lidos ? `<span><i class="q" style="--c:${g.color}"></i>Já lido</span>` : ''}${mapas.size ? '<span><i class="tem-mapa"></i>Tem mapa da época</span>' : ''}</p>` : ''}
    ${caps.length ? `<h2 class="sec">Suas marcas neste livro</h2><div class="recentes solto">${caps.map(c => { const v = marcas.filter(x => x.chapter === c).map(x => x.verse); return `<a href="#/biblia/${code}/${c}/${v[0]}">${esc(verseRef(code, c, v))}</a>`; }).join('')}</div>` : ''}
    <nav class="chapter-nav" aria-label="Outros livros">${viz(bi - 1) || '<span></span>'}${viz(bi + 1) || ''}</nav>`;
  // capítulos em números ou com o assunto de cada trecho
  const box = document.getElementById('capsT'), grade = $view.querySelector('.chapter-grid');
  const mostra = async () => {
    const porTema = n === 1 || prefs.caps === 't';
    $view.querySelectorAll('[data-caps]').forEach(x => x.setAttribute('aria-pressed', (x.dataset.caps === 't') === porTema));
    grade.hidden = porTema; box.hidden = !porTema;
    if (!porTema || box.innerHTML) return;
    const t = (await titulos())[code] || {};
    if (!Object.keys(t).length) { box.innerHTML = '<p class="muted small">Os assuntos não carregaram. Verifique a conexão.</p>'; grade.hidden = false; return; }
    box.innerHTML = `<ol class="assuntos" style="--c:${g.color}">${b.words.map((_, i) => { const c = i + 1; return `<li><a class="as-n${lido(c) ? ' read' : ''}" href="#/biblia/${code}/${c}" aria-label="Capítulo ${c}${lido(c) ? ', lido' : ''}">${c}</a><div>${Object.entries(t[c] || {}).map(([v, x]) => `<a href="#/biblia/${code}/${c}${+v > 1 ? `/${v}` : ''}">${esc(x)}${+v > 1 ? ` <span>${v}</span>` : ''}</a>`).join('')}</div></li>`; }).join('')}</ol>`;
  };
  $view.querySelectorAll('[data-caps]').forEach(x => { x.onclick = () => { prefs.caps = x.dataset.caps; savePrefs(); mostra(); }; });
  mostra();
}

export async function viewChapter(code, c, focusV) {
  const bi = bookIdx(code);
  if (bi < 0) return location.replace('#/biblia');
  const b = S.books[bi];
  c = Math.min(Math.max(1, c), b.words.length);
  setHeader(null); setTab('bible');
  if (!focusV) prefs.lastRead = [code, c]; // abrir um versículo solto (busca, ligação) não muda onde a leitura parou
  prefs.recentes = [[code, c], ...(prefs.recentes || []).filter(([k, n]) => k !== code || n !== c)].slice(0, 8); savePrefs();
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
