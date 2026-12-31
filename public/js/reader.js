// Leitor: texto bíblico, seleção de versículos, destaques, anotações, compartilhamento e imagem.
import { memoriza } from './memoria.js';
import { titulosDe } from './biblia/titulos.js';
import {
  S, api, fail, toast, esc, sheet, ask, persist, getBook, bookIdx, verseText, verseRef, highlightOf, notesFor,
  HL, HL_NAMES, ICON, shareOrCopy, download, timeAgo,
} from './core.js';
import { sendToNote } from './notes.js';
import { mapLine, openMap, lerCapitulos } from './mapa/mapa.js';
import { openTextPanel } from './leitura/texto.js';
import { ouve, temVoz } from './leitura/ouvir.js';
import { falasDe, falasSheet, ligacoesSheet, buscaFalas } from './leitura/leitura.js';

/* ---------- texto ---------- */
export async function renderChapters(list) {
  const parts = [];
  for (const [bi, c, v1, v2] of list) {
    const code = S.books[bi].id;
    const b = await getBook(code);
    const all = b.chapters[c - 1];
    const from = v1 || 1, to = v2 || all.length;
    const title = from === 1 ? b.titles[c] : '';
    const head = `<span class="cap">${c}</span><span>${esc(b.name)}${v1 ? ` ${c}:${from}–${to}` : ''}</span>`;
    const tit = await titulosDe(code, c);
    const verses = all.slice(from - 1, to).map((v, i) => {
      const n = from + i;
      const h = highlightOf(code, c, n);
      const noted = notesFor(code, c, n).some(x => x.verse === n);
      const antes = tit[n] ? `${n > from ? '</p>' : ''}<h3 class="trecho">${esc(tit[n])}</h3>${title && n === 1 ? `<p class="ps-title">${esc(title)}</p>` : ''}<p>` : n === from ? `${title ? `<p class="ps-title">${esc(title)}</p>` : ''}<p>` : '';
      return `${antes}<span class="v${noted ? ' noted' : ''}" ${h ? `style="--hl:${HL[h.color] || HL.yellow}" data-hl` : ''} data-b="${code}" data-c="${c}" data-v="${n}" id="v-${code}-${c}-${n}"><sup>${n}</sup>${v}</span>`;
    }).join(' ');
    parts.push(`<h2>${head}</h2>${mapLine(code, c)}${verses}</p>`);
  }
  return parts.join('');
}
export function fontButton() {
  return `<button class="tool-btn" data-font-menu aria-label="Texto: letra, fundo e espaço">Aa</button>`;
}
export const openFontMenu = openTextPanel;

/* ---------- seleção ---------- */
let sel = null; // { book, chapter, verses:Set }
let bar = null;
function clearSelection() {
  document.querySelectorAll('.v.selected').forEach(el => el.classList.remove('selected'));
  sel = null;
  bar?.remove(); bar = null;
}
addEventListener('hashchange', clearSelection);
const abreMapa = b => { clearSelection(); openMap(lerCapitulos(b)); };
export function bindReader(root) {
  root.querySelectorAll('[data-font-menu]').forEach(b => (b.onclick = openFontMenu));
  root.querySelectorAll('.tool-btn[data-mapa]').forEach(b => (b.onclick = () => abreMapa(b)));
  const r = root.querySelector('.reader');
  if (!r) return;
  r.onclick = e => {
    const mapa = e.target.closest('[data-mapa]');
    if (mapa) return abreMapa(mapa);
    const v = e.target.closest('.v');
    if (!v) return;
    const code = v.dataset.b, c = +v.dataset.c, n = +v.dataset.v;
    if (!sel || sel.book !== code || sel.chapter !== c) { clearSelection(); sel = { book: code, chapter: c, verses: new Set() }; }
    if (sel.verses.has(n)) { sel.verses.delete(n); v.classList.remove('selected'); }
    else { sel.verses.add(n); v.classList.add('selected'); }
    if (!sel.verses.size) return clearSelection();
    showBar();
  };
}
function refreshVerses(code, c, verses) {
  for (const n of verses) {
    const el = document.getElementById(`v-${code}-${c}-${n}`);
    if (!el) continue;
    const h = highlightOf(code, c, n);
    if (h) { el.style.setProperty('--hl', HL[h.color]); el.dataset.hl = ''; } else { el.style.removeProperty('--hl'); delete el.dataset.hl; }
    el.classList.toggle('noted', notesFor(code, c, n).some(x => x.verse === n));
  }
}
function showBar() {
  const verses = [...sel.verses].sort((a, b) => a - b);
  const anyHl = verses.some(v => highlightOf(sel.book, sel.chapter, v));
  const notes = S.me.notes.filter(x => x.book === sel.book && x.chapter === sel.chapter && verses.some(v => v >= x.verse && v <= (x.verse_to || x.verse)));
  const conversas = falasDe(sel.book, sel.chapter, verses);
  if (!bar) { bar = document.createElement('div'); bar.className = 'sel-bar'; document.body.appendChild(bar); }
  bar.innerHTML = `
    <div class="sel-head"><b>${esc(verseRef(sel.book, sel.chapter, verses))}</b><button class="icon-btn" data-x aria-label="Cancelar seleção">${ICON.close}</button></div>
    <div class="swatches">${Object.entries(HL).map(([k, c]) => `<button class="swatch" style="background:${c}" data-color="${k}" aria-label="Marcar em ${HL_NAMES[k]}"></button>`).join('')}
      ${anyHl ? `<button class="swatch none" data-color="" aria-label="Remover marcação">${ICON.close}</button>` : ''}</div>
    <div class="sel-actions">
      <button data-act="doc">${ICON.pen}<span>Nota</span></button>
      <button data-act="note">${ICON.note}<span>Diário</span></button>
      <button data-act="community">${ICON.people}<span>Grupo</span></button>
      <button data-act="image">${ICON.image}<span>Imagem</span></button>
      <button data-act="copy">${ICON.copy}<span>Copiar</span></button>
    </div>
    <div class="sel-mais">${conversas.length ? `<button data-act="falas" class="tem">${conversas.length} ${conversas.length === 1 ? 'conversa' : 'conversas'} do grupo</button>` : ''}<button data-act="liga">Textos ligados</button><button data-act="decor">Memorizar</button>${temVoz() ? '<button data-act="ouve">Ouvir daqui</button>' : ''}</div>
    ${notes.length ? `<div class="sel-notes">${notes.map(n => `<button data-note="${n.id}">✎ ${esc(n.text.slice(0, 80))}${n.text.length > 80 ? '…' : ''}</button>`).join('')}</div>` : ''}`;
  bar.onclick = async e => {
    const { book, chapter } = sel;
    if (e.target.closest('[data-x]')) return clearSelection();
    const sw = e.target.closest('[data-color]');
    if (sw) {
      const color = sw.dataset.color;
      try {
        if (color) {
          const rows = await api('POST', '/verses', { book, chapter, verses, color });
          S.me.verses = S.me.verses.filter(x => !(x.book === book && x.chapter === chapter && verses.includes(x.verse))).concat(rows);
        } else {
          await api('POST', '/verses/remove', { book, chapter, verses });
          S.me.verses = S.me.verses.filter(x => !(x.book === book && x.chapter === chapter && verses.includes(x.verse)));
        }
        persist(); refreshVerses(book, chapter, verses); clearSelection();
        toast(color ? 'Marcado' : 'Marcação removida');
      } catch (err) { fail(err); }
      return;
    }
    const n = e.target.closest('[data-note]');
    if (n) { const note = S.me.notes.find(x => x.id === n.dataset.note); clearSelection(); return noteSheet(note.book, note.chapter, note.verse, note.verse_to, note); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'decor') { clearSelection(); return memoriza(book, chapter, verses); }
    if (act === 'liga') { clearSelection(); return ligacoesSheet(book, chapter, verses); }
    if (act === 'falas') { clearSelection(); return falasSheet(conversas, verseRef(book, chapter, verses)); }
    if (act === 'ouve') { const el = document.getElementById(`v-${book}-${chapter}-${verses[0]}`); clearSelection(); return ouve(el.closest('.reader'), { de: el }); }
    const text = await verseText(book, chapter, verses);
    const ref = verseRef(book, chapter, verses);
    clearSelection();
    if (act === 'doc') sendToNote(book, chapter, verses);
    else if (act === 'note') noteSheet(book, chapter, verses[0], verses[verses.length - 1], null);
    else if (act === 'community') shareToCommunity(book, chapter, verses, text);
    else if (act === 'image') imageSheet(text, ref);
    else if (act === 'copy') shareOrCopy(`“${text}” — ${ref} (BLIVRE)`);
  };
}

/* ---------- anotações ---------- */
export function noteSheet(code, c, v1, v2, note) {
  const verses = []; for (let v = v1; v <= (v2 || v1); v++) verses.push(v);
  const d = sheet(`
    <p class="sheet-title">${note ? 'Editar anotação' : 'Anotar no diário'}</p>
    <p class="muted small">${esc(verseRef(code, c, verses))}${note ? ` · ${timeAgo(note.updated_at)}` : ''}</p>
    <textarea id="noteText" rows="6" maxlength="5000" placeholder="Escreva no seu diário: o que esse texto falou com você?">${esc(note?.text || '')}</textarea>
    <div class="row">${note ? '<button class="btn secondary danger" data-n="del">Excluir</button>' : '<button class="btn secondary" data-close>Cancelar</button>'}<button class="btn primary" data-n="save">Salvar</button></div>`);
  const ta = d.querySelector('#noteText'); setTimeout(() => ta.focus(), 50);
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    try {
      if (b.dataset.n === 'del') {
        if (!await ask('Excluir esta anotação?', 'Excluir', true)) return;
        await api('DELETE', `/notes/${note.id}`); S.me.notes = S.me.notes.filter(x => x.id !== note.id); toast('Anotação excluída');
      } else {
        const text = ta.value.trim();
        if (!text) return toast('Escreva algo');
        if (note) { await api('PATCH', `/notes/${note.id}`, { text }); note.text = text; note.updated_at = Date.now(); }
        else S.me.notes.unshift(await api('POST', '/notes', { book: code, chapter: c, verse: v1, verse_to: v2 && v2 !== v1 ? v2 : null, text }));
        toast('Anotação salva');
      }
      persist(); d.close(); refreshVerses(code, c, verses);
      if (location.hash.startsWith('#/eu')) S.render(true);
    } catch (err) { fail(err); }
  });
}

/* ---------- compartilhar numa comunidade ---------- */
export async function shareToCommunity(code, c, verses, text) {
  let list = [];
  try { list = await api('GET', '/communities'); } catch (e) { return fail(e); }
  if (!list.length) {
    sheet(`<p class="sheet-title">Enviar ao grupo</p><p class="muted">Você ainda não está em nenhum grupo. Crie um ou entre com o código que recebeu.</p><div class="row"><button class="btn secondary" data-close>Agora não</button><a class="btn primary" href="#/grupos" data-close>Ver grupos</a></div>`);
    return;
  }
  const from = verses[0], to = verses[verses.length - 1];
  const ref = verseRef(code, c, verses);
  const d = sheet(`
    <p class="sheet-title">Enviar ao grupo</p>
    <blockquote class="verse-card">${esc(text)}<cite>${esc(ref)}</cite></blockquote>
    <div class="choices">${list.map((x, i) => `<label class="choice radio"><input type="radio" name="com" value="${x.id}" ${i === 0 ? 'checked' : ''}><b>${esc(x.name)}</b></label>`).join('')}</div>
    <textarea id="shareText" rows="3" maxlength="3000" placeholder="Escreva o que esse texto falou com você (opcional)"></textarea>
    <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="doShare">Enviar ao grupo</button></div>`);
  d.querySelector('#doShare').onclick = async e => {
    e.target.disabled = true;
    const cid = d.querySelector('input[name=com]:checked').value;
    try {
      await api('POST', `/communities/${cid}/posts`, { type: 'versiculo', text: d.querySelector('#shareText').value, verse: { book: code, chapter: c, from, to, verses, text } });
      d.close(); toast('Enviado ao grupo');
      const art = document.querySelector('.reader:not(.amostra)'); if (art) buscaFalas(art, [[code, c]]);
    } catch (err) { fail(err); e.target.disabled = false; }
  };
}

/* ---------- imagem do versículo ---------- */
export const PALETTES = [
  { name: 'Linho', stops: ['#f5f6f1', '#e6e8df'], ink: '#1d2433', accent: '#5d6b2e' },
  { name: 'Lápis', stops: ['#2c4a86', '#182a52'], ink: '#ffffff', accent: '#e9b44c' },
  { name: 'Oliva', stops: ['#6f7f36', '#3f4a1c'], ink: '#ffffff', accent: '#f1e6c2' },
  { name: 'Noite', stops: ['#1a2133', '#0d1220'], ink: '#e9ecf2', accent: '#e9b44c' },
  { name: 'Açafrão', stops: ['#e9b44c', '#c47f12'], ink: '#1d2433', accent: '#1d2433' },
  { name: 'Rosa', stops: ['#c2707f', '#7d3445'], ink: '#ffffff', accent: '#f6dfe4' },
];
function wrap(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
export async function verseImage(text, ref, palette = PALETTES[0]) {
  const W = 1080, H = 1350, M = 110;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = cv.getContext('2d');
  try { await document.fonts.load('48px Literata'); await document.fonts.load('italic 48px Literata'); } catch {}
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, palette.stops[0]); g.addColorStop(1, palette.stops[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const serif = 'Literata, Georgia, serif';
  let size = 72, lines;
  do { ctx.font = `italic ${size}px ${serif}`; lines = wrap(ctx, text, W - M * 2 - 30); size -= 3; } while (lines.length * size * 1.4 > H * 0.58 && size > 30);
  size += 3;
  const lh = size * 1.4, top = (H - lines.length * lh) / 2 - 30;
  ctx.fillStyle = palette.accent; ctx.fillRect(M, top + 6, 8, lines.length * lh - 18);
  ctx.fillStyle = palette.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, M + 40, top + i * lh));
  ctx.font = `600 42px ${serif}`;
  ctx.fillText(ref, M + 40, top + lines.length * lh + 40);
  ctx.globalAlpha = 0.65; ctx.font = `30px "IBM Plex Sans", system-ui, sans-serif`;
  ctx.fillText('Bíblia Livre (BLIVRE)', M + 40, H - 120);
  ctx.globalAlpha = 1;
  return new Promise(res => cv.toBlob(res, 'image/jpeg', 0.92));
}
export async function imageSheet(text, ref) {
  let pi = 0, blob = null, url = null;
  const d = sheet(`<p class="sheet-title">Imagem do versículo</p>
    <div class="img-preview"><img alt="Prévia da imagem"></div>
    <div class="palettes">${PALETTES.map((p, i) => `<button class="pal" data-p="${i}" aria-label="${p.name}" style="background:linear-gradient(180deg, ${p.stops.join(',')})"></button>`).join('')}</div>
    <div class="row"><button class="btn secondary" id="dl">Salvar imagem</button><button class="btn primary" id="sh">Enviar</button></div>`, 'tall');
  const img = d.querySelector('img');
  const draw = async () => {
    blob = await verseImage(text, ref, PALETTES[pi]);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob); img.src = url;
    d.querySelectorAll('[data-p]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.p === pi));
  };
  d.onclose = () => url && URL.revokeObjectURL(url);
  d.addEventListener('click', e => { const p = e.target.closest('[data-p]'); if (p) { pi = +p.dataset.p; draw(); } });
  d.querySelector('#dl').onclick = () => download('versiculo.jpg', blob);
  d.querySelector('#sh').onclick = async () => {
    const file = new File([blob], 'versiculo.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: ref }); } catch {} }
    else download('versiculo.jpg', blob);
  };
  draw();
}
