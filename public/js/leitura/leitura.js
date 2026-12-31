// O que envolve o texto: ouvir, tempo que falta, ponto onde parou, conversas do grupo, ligações e fim do dia.
import { S, api, fail, toast, esc, sheet, prefs, savePrefs, getBook, bookIdx, bookName, verseRef, verseText, stripTags, minutes, persist, labelFor, ICON } from '../core.js';
import { GI, listaHTML, bindPosts } from '../grupo/mural.js';
import { perguntaDoDia } from '../grupo/perguntas.js';
import { ouve, continuaOuvindo, temVoz } from './ouvir.js';

const range = (a, b) => { const r = []; for (let v = a; v <= (b || a); v++) r.push(v); return r; };
const FONE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4.500 15v-3a7.500 7.500 0 0 1 15 0v3M4.500 14.500h3v5H6a1.500 1.500 0 0 1-1.500-1.500zM19.500 14.500h-3v5H18a1.500 1.500 0 0 0 1.500-1.500z" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round"/></svg>';

/* ---------- conversas do grupo dentro do texto ---------- */
const falas = new Map(); // "JHN.4" -> publicações
const chave = (b, c) => `${b}.${c}`;
const cobre = (p, v) => (p.verse_list ? String(p.verse_list).split(',').includes(String(v)) : v >= p.verse_from && v <= p.verse_to);
export const falasDe = (b, c, verses) => (falas.get(chave(b, c)) || []).filter(p => verses.some(v => cobre(p, v)));
export async function buscaFalas(raiz, caps) {
  const r = await Promise.all(caps.slice(0, 8).map(([b, c]) => api('GET', `/talk/${b}/${c}`).then(l => { falas.set(chave(b, c), l); return l.length; }).catch(() => (falas.get(chave(b, c)) || []).length)));
  if (!raiz.isConnected) return;
  raiz.querySelectorAll('.v[data-falas]').forEach(x => delete x.dataset.falas);
  for (const [b, c] of caps) for (const p of falas.get(chave(b, c)) || []) {
    const vs = p.verse_list ? String(p.verse_list).split(',').map(Number) : [p.verse_to];
    const el = document.getElementById(`v-${b}-${c}-${vs[vs.length - 1]}`); if (el) el.dataset.falas = (+el.dataset.falas || 0) + 1;
  }
  const n = r.reduce((a, x) => a + x, 0), bt = raiz.parentNode.querySelector('[data-falas-cap]');
  if (bt) { bt.hidden = !n; bt.querySelector('span').textContent = `${n} ${n === 1 ? 'conversa' : 'conversas'} do grupo`; }
}
export function falasSheet(posts, titulo) {
  const d = sheet(`<p class="sheet-title">${esc(titulo)}</p><div id="fs"></div>`, 'tall');
  const box = d.querySelector('#fs'), pinta = () => { box.innerHTML = posts.length ? listaHTML(posts, { showCommunity: true }) : '<p class="muted">Nenhuma conversa aqui.</p>'; };
  bindPosts(box, () => posts, v => (posts = v), pinta); pinta();
  box.addEventListener('click', e => { if (e.target.closest('a')) d.close(); });
}

/* ---------- ligações entre versículos ---------- */
const refs = new Map();
const carregaRefs = b => { if (!refs.has(b)) refs.set(b, fetch(`data/ref/${b}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { refs.delete(b); throw e; })); return refs.get(b); };
export async function ligacoesSheet(b, c, verses) {
  const d = sheet(`<p class="sheet-title">Ligado a ${esc(verseRef(b, c, verses))}</p><div id="lg"><p class="loading">Procurando…</p></div>`, 'tall');
  const box = d.querySelector('#lg');
  try {
    const doLivro = (await carregaRefs(b))[c] || {}, vistos = new Set(), lista = [];
    // versículos selecionados: um pouco de cada um, começando pelas ligações mais fortes
    for (let k = 0; k < 8; k++) for (const v of verses) { const r = doLivro[v]?.[k]; if (r && !vistos.has(r)) { vistos.add(r); lista.push(r); } }
    const itens = await Promise.all(lista.slice(0, 12).map(async r => {
      const [rb, rc, rv] = r.split('.'), [v1, v2] = rv.split('-').map(Number);
      if (bookIdx(rb) < 0) return '';
      const bk = await getBook(rb), t = (bk.chapters[rc - 1] || []).slice(v1 - 1, Math.min(v2 || v1, v1 + 3)).map(stripTags).join(' ');
      return t ? `<li><a href="#/biblia/${rb}/${rc}/${v1}" data-close><b>${esc(verseRef(rb, +rc, range(v1, v2 || v1)))}</b><p>${esc(t.length > 260 ? t.slice(0, 260) + '…' : t)}</p></a></li>` : '';
    }));
    box.innerHTML = itens.some(Boolean) ? `<p class="muted small" style="margin-top:-4px">Outros textos que falam do mesmo assunto. Toque para abrir; o Voltar traz você de volta.</p><ul class="ligacoes">${itens.join('')}</ul><p class="muted small">Ligações: OpenBible.info (CC BY 4.0), adaptadas.</p>` : '<p class="muted">Não há ligações para este versículo.</p>';
  } catch { box.innerHTML = '<p class="muted">As ligações não carregaram. Verifique a conexão.</p>'; }
}

/* ---------- em volta do texto ---------- */
let larga = null;
// caps: [[codigo, capitulo]]; plano: leitura do dia; depois: próximo capítulo para continuar ouvindo
export function cercaTexto(raiz, caps, { plano = false, depois = null, focado = false } = {}) {
  larga?.abort(); const ac = larga = new AbortController(), { signal } = ac, aqui = location.hash;
  const vs = [...raiz.querySelectorAll('.v')]; if (!vs.length) return;
  const palavras = raiz.textContent.split(/\s+/).length, total = minutes(palavras);
  const ponto = prefs.ponto?.h === aqui && !focado ? document.getElementById(prefs.ponto.v) : null;
  const nomeV = el => verseRef(el.dataset.b, +el.dataset.c, +el.dataset.v);
  const linha = document.createElement('div');
  linha.className = 'em-volta';
  linha.innerHTML = `${temVoz() ? `<button data-ouvir>${FONE}<span>Ouvir</span></button>` : ''}<span class="tempo">${total} min de leitura</span>
    <button data-falas-cap hidden>${GI.fala}<span></span></button>${ponto ? `<button data-ponto class="ponto">${ICON.down}<span>Continuar de ${esc(nomeV(ponto))}</span></button>` : ''}`;
  if (plano) raiz.before(linha); else raiz.querySelector('h2').after(linha);
  linha.onclick = e => {
    if (e.target.closest('[data-ouvir]')) { // começa do que está na tela
      const topo = scrollY > 300 ? vs.find(v => v.getBoundingClientRect().top > 110) : null; return ouve(raiz, { de: topo, depois });
    }
    if (e.target.closest('[data-falas-cap]')) return falasSheet(caps.flatMap(([b, c]) => falas.get(chave(b, c)) || []), 'O que o grupo falou aqui');
    if (e.target.closest('[data-ponto]')) { ponto.scrollIntoView({ block: 'center' }); ponto.classList.add('flash'); e.target.closest('[data-ponto]').remove(); }
  };
  // fio de progresso, tempo que falta e ponto onde parou
  const fio = document.createElement('div'); fio.className = 'fio'; fio.setAttribute('aria-hidden', 'true'); fio.innerHTML = '<i></i>';
  document.body.append(fio);
  const onde = document.getElementById('ondeLi'), antes = onde?.textContent, h2 = [...raiz.querySelectorAll('h2')];
  let pede = 0, guarda = 0;
  const olha = () => {
    pede = 0; if (!raiz.isConnected) return ac.abort();
    const r = raiz.getBoundingClientRect(), f = Math.min(1, Math.max(0, (innerHeight * 0.75 - r.top) / r.height)), andou = scrollY > 60;
    fio.firstChild.style.transform = `scaleX(${andou ? f : 0})`;
    if (onde) {
      const cap = h2.filter(h => h.getBoundingClientRect().top < innerHeight * 0.4).pop(), v = cap && vs.find(x => cap.compareDocumentPosition(x) & 4), falta = Math.ceil(total * (1 - f));
      onde.textContent = !andou ? antes : f >= 0.98 ? 'Leitura completa' : `${v ? `${bookName(v.dataset.b)} ${v.dataset.c}, ` : ''}${falta <= 1 ? 'falta 1 min' : `faltam ${falta} min`}`;
    }
    clearTimeout(guarda);
    guarda = setTimeout(() => {
      if (signal.aborted || !andou) return;
      const topo = f > 0.97 ? null : vs.find(x => x.getBoundingClientRect().bottom > 150);
      prefs.ponto = topo && topo !== vs[0] ? { h: aqui, v: topo.id } : prefs.ponto?.h === aqui ? null : prefs.ponto; savePrefs();
    }, 700);
  };
  const rola = () => { pede ||= requestAnimationFrame(olha); };
  addEventListener('scroll', rola, { passive: true, signal }); addEventListener('resize', rola, { signal });
  addEventListener('hashchange', () => ac.abort(), { signal });
  signal.addEventListener('abort', () => { clearTimeout(guarda); fio.remove(); });
  buscaFalas(raiz, caps);
  continuaOuvindo(raiz, { depois });
}

/* ---------- fim da leitura do dia ---------- */
export function fimHTML(plan, i, done) {
  const g = !!plan.communityId;
  return `<section class="fim">
    ${done ? '' : `<p class="fim-t">${g ? 'O que ficou desta leitura?' : 'Guarde uma frase desta leitura'}</p><p class="pergunta">${esc(perguntaDoDia(plan.kind, i))}</p>
    <textarea id="fimText" rows="3" maxlength="3000" placeholder="Uma frase basta (opcional)" aria-label="O que ficou desta leitura"></textarea>
    ${g ? `<div class="seg-mini fim-onde" role="radiogroup" aria-label="Quem vai ver"><button role="radio" data-onde="grupo" aria-pressed="true">Contar ao grupo</button><button role="radio" data-onde="mim" aria-pressed="false">Só para mim</button></div>` : '<p class="muted small" style="margin:0">Fica no seu diário. Só você vê.</p>'}`}
  </section>`;
}
export function ligaFim(raiz, plan, i, primeiro) {
  let onde = plan.communityId ? 'grupo' : 'mim';
  const ta = raiz.querySelector('#fimText'); if (!ta) return async () => true;
  const k = `rascunho-fim:${plan.id}:${i}`;
  try { ta.value = localStorage.getItem(k) || ''; } catch {}
  ta.oninput = () => { try { ta.value ? localStorage.setItem(k, ta.value) : localStorage.removeItem(k); } catch {} };
  raiz.querySelectorAll('[data-onde]').forEach(b => (b.onclick = () => { onde = b.dataset.onde; raiz.querySelectorAll('[data-onde]').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
  return async () => { // devolve false se o texto não pôde ser enviado
    const text = ta.value.trim(); if (!text) return true;
    try {
      if (onde === 'grupo') await api('POST', `/communities/${plan.communityId}/posts`, { type: 'leitura', day: i, text });
      else { S.me.notes.unshift(await api('POST', '/notes', { book: primeiro[0], chapter: primeiro[1], verse: 1, verse_to: null, text })); persist(); }
      try { localStorage.removeItem(k); } catch {} return true;
    } catch (e) { fail(e); return false; }
  };
}
