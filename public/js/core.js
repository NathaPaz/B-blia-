// Núcleo compartilhado: estado, API, datas, utilidades de interface e planos.
import { planDef, durationLabel, buildPlan, labelFor, unitWords } from './plans.js';

export const S = {
  me: null,            // { user, plans, verses, notes }
  books: null,
  stats: null,
  unread: 0,
  render: () => {},    // definido em app.js
};

/* ---------- preferências do aparelho ---------- */
const PREFS_KEY = 'biblia-prefs-v1';
export const prefs = { fontSize: 19, reminder: '07:00', activeId: null, theme: 'auto', lastRead: null, lastActivity: null, feedSeen: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch {}
export const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} };
export function applyTheme() {
  const t = prefs.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : prefs.theme;
  const root = document.documentElement;
  root.dataset.theme = t;
  root.dataset.papel = t === 'light' ? (prefs.paper || 'linho') : (prefs.night || 'noite');
  root.dataset.letra = prefs.font || 'serif';
  root.classList.toggle('sem-numeros', prefs.nums === false);
  root.classList.toggle('sem-titulos', prefs.titulos === false);
  root.classList.toggle('verso-linha', !!prefs.linha);
  root.style.setProperty('--reader-line', prefs.lines || 1.8);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', { linho: '#f5f6f1', sepia: '#f3e9d6', noite: '#111725', preto: '#000000' }[root.dataset.papel]);
  document.documentElement.style.setProperty('--reader-size', prefs.fontSize + 'px');
}
applyTheme();

/* ---------- API ---------- */
export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export async function api(method, path, body) {
  if (window.DEMO_API) { // prévia de demonstração: servidor simulado no navegador
    try { return await window.DEMO_API(method, path, body); }
    catch (e) {
      if (e.status === 401 && S.me) { S.me = null; S.render(); }
      throw new ApiError(e.status ?? 500, e.message || 'Algo deu errado');
    }
  }
  let res;
  try {
    res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'x-app': 'biblia', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, 'Sem conexão com a internet'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && S.me) { S.me = null; S.render(); }
    throw new ApiError(res.status, data.error || 'Algo deu errado');
  }
  return data;
}
export const fail = e => toast(e.message || 'Algo deu errado');

/* ---------- dados do usuário ---------- */
const SNAP_KEY = 'biblia-me-cache';
export function setMe(data) {
  data.plans.forEach(p => { if (Array.isArray(p.done)) p.done = Object.fromEntries(p.done.map(d => (Array.isArray(d) ? d : [d, 1]))); });
  for (const x of fila()) { const p = data.plans.find(y => y.id === x.p); if (p) { if (x.v) p.done[x.i] ||= x.em; else delete p.done[x.i]; } }
  S.me = data;
  persist();
}
/* Leituras marcadas sem internet: ficam guardadas aqui e seguem para o servidor quando a conexão volta. */
const FILA = 'biblia-fila-v1';
function fila(nova) {
  try { if (nova) localStorage.setItem(FILA, JSON.stringify(nova)); return nova || JSON.parse(localStorage.getItem(FILA) || '[]'); } catch { return nova || []; }
}
let enviando = false;
export async function enviaFila() {
  if (enviando || !S.me) return;
  enviando = true;
  let n = 0;
  try {
    for (const x of fila().filter(y => y.u === S.me.user.id)) {
      try { await api('PUT', `/plans/${x.p}/days/${x.i}`, { done: x.v }); n++; }
      catch (e) { if (!e.status || e.status >= 500 || e.status === 429 || e.status === 401) break; } // plano apagado: descarta
      fila(fila().filter(y => !(y.p === x.p && y.i === x.i && y.em === x.em)));
    }
  } finally { enviando = false; }
  if (n) toast(n === 1 ? 'A leitura feita sem internet foi enviada' : `${n} leituras feitas sem internet foram enviadas`);
}
addEventListener('online', () => enviaFila());
export function persist() {
  if (!S.me) return;
  try { localStorage.setItem(SNAP_KEY, JSON.stringify({ ...S.me, plans: S.me.plans.map(p => ({ ...p, done: Object.entries(p.done).map(([d, t]) => [+d, t]) })) })); } catch {}
}
export const loadSnapshot = () => { try { return JSON.parse(localStorage.getItem(SNAP_KEY) || 'null'); } catch { return null; } };
export const clearSnapshot = () => localStorage.removeItem(SNAP_KEY);
export async function reloadMe() { try { setMe(await api('GET', '/me')); } catch {} }
export const highlightOf = (b, c, v) => S.me.verses.find(x => x.book === b && x.chapter === c && x.verse === v);
export const notesFor = (b, c, v) => S.me.notes.filter(x => x.book === b && x.chapter === c && v >= x.verse && v <= (x.verse_to || x.verse));

export const HL = { yellow: '#f0c24b', green: '#a9c46a', blue: '#8fb5e8', pink: '#e9a0b0', orange: '#e8a36f', purple: '#b8a0dc' };
export const HL_NAMES = { yellow: 'Açafrão', green: 'Oliva', blue: 'Céu', pink: 'Rosa', orange: 'Barro', purple: 'Púrpura' };

/* ---------- texto bíblico ---------- */
const bookCache = new Map();
export async function getBooks() {
  if (!S.books) S.books = await (await fetch('data/books.json')).json();
  return S.books;
}
export function getBook(code) {
  if (!bookCache.has(code)) bookCache.set(code, fetch(`data/bible/${code}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { bookCache.delete(code); throw e; }));
  return bookCache.get(code);
}
export const bookIdx = code => S.books.findIndex(b => b.id === code);
export const bookName = code => S.books[bookIdx(code)]?.name || code;
export const stripTags = s => s.replace(/<s>.*?<\/s>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
export async function verseText(code, c, verses) {
  const b = await getBook(code);
  const list = Array.isArray(verses) ? verses : [verses];
  return list.map(v => stripTags(b.chapters[c - 1][v - 1] || '')).join(' ');
}
// "João 3:16", "João 3:16–18", "Salmos 23:1–3, 5"
export function verseRef(code, c, verses, short = false) {
  const list = (Array.isArray(verses) ? verses : [verses]).slice().sort((a, b) => a - b);
  const parts = [];
  for (const v of list) {
    const last = parts[parts.length - 1];
    if (last && v === last[1] + 1) last[1] = v; else parts.push([v, v]);
  }
  const name = short ? S.books[bookIdx(code)].abbr : bookName(code);
  return `${name} ${c}:${parts.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ')}`;
}

/* ---------- datas ---------- */
export const pad = n => String(n).padStart(2, '0');
export const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const todayDate = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
export const dayDiff = (a, b) => Math.round((b - a) / 86400000);
export const fmtShort = d => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
export const fmtLong = d => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
export function timeAgo(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `há ${Math.floor(s / 86400)} d`;
  return new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}
export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/* ---------- interface ---------- */
export const $view = document.getElementById('view');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ICON = {
  check: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M13 2.5L5.5 13.5h6l-1 8 8-11.5h-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  heart: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  heartFill: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" fill="#ff4d5a" stroke="#ff4d5a" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M6 11.5H5v9h14v-9h-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="26" height="26"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="5.5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="18.5" cy="12" r="1.8" fill="currentColor"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L20.5 20.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pen: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  note: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4.5" y="3.5" width="15" height="17" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8.5h8M8 12h8M8 15.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  plan: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4" y="5" width="13" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 12.5l2.5 2.5 5-5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 3h11.5A1.5 1.5 0 0 1 20 4.5V17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M3.5 11.5L20.5 4l-6 16.5-3.5-7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M11 13.5l9.5-9.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 15.5V6a2 2 0 0 1 2-2h8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  people: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16.5" cy="9" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 14.2c2.6-.4 4.5 1.2 5 4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
export function avatar(name, picture, size = 36) {
  if (picture) return `<img class="avatar" src="${esc(picture)}" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer" style="width:${size}px;height:${size}px">`;
  const hue = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${size * 0.42}px;background:hsl(${hue} 40% 40%)">${esc(String(name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
}
// Cabeçalho: telas principais não têm barra; subpáginas mostram voltar + título
const $top = document.querySelector('.topbar');
export function setHeader(title, back) {
  document.title = title ? `${title} · Bíblia` : 'Bíblia — Planos de Leitura';
  $top.hidden = !back;
  document.getElementById('title').textContent = title || '';
  document.getElementById('backBtn').onclick = () => (history.length > 1 ? history.back() : (location.hash = back));
}
export function setTab(name) {
  const bar = document.querySelector('.tabbar');
  bar.hidden = !S.me;
  bar.querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.tab === name));
  const dot = bar.querySelector('[data-tab=groups] .dot');
  if (dot) dot.hidden = !S.unread;
}
export function sheet(html, cls = '') {
  const d = document.createElement('div');
  d.className = 'modal';
  d.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true"><div class="grabber"></div>${html}</div>`;
  const tecla = e => { if (e.key === 'Escape' && [...document.querySelectorAll('.modal')].pop() === d) d.close(); };
  const mudou = () => d.close();
  document.addEventListener('keydown', tecla); addEventListener('hashchange', mudou); // Esc fecha; mudar de tela também
  d.close = () => { document.removeEventListener('keydown', tecla); removeEventListener('hashchange', mudou); d.remove(); d.onclose?.(); };
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  document.body.appendChild(d);
  // o foco entra na janela, fica nela e volta para onde estava
  const antes = document.activeElement, jan = d.firstElementChild;
  jan.tabIndex = -1; jan.focus({ preventScroll: true });
  d.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const l = [...d.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex="0"]')].filter(x => !x.disabled && x.offsetParent);
    if (!l.length) return;
    const u = l[l.length - 1], a = document.activeElement;
    if (e.shiftKey && (a === l[0] || a === jan)) { e.preventDefault(); u.focus(); } else if (!e.shiftKey && a === u) { e.preventDefault(); l[0].focus(); }
  });
  const fecha = d.close;
  d.close = () => { const dentro = d.contains(document.activeElement); fecha(); if (dentro && antes?.isConnected) antes.focus({ preventScroll: true }); };
  return d;
}
export function ask(msg, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    const d = sheet(`<p class="ask">${esc(msg)}</p><div class="row"><button class="btn secondary" data-a="0">Cancelar</button><button class="btn ${danger ? 'danger-fill' : 'primary'}" data-a="1">${esc(okLabel)}</button></div>`);
    d.onclose = () => res(false);
    d.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { d.onclose = null; d.close(); res(b.dataset.a === '1'); } });
  });
}
export function download(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export async function shareOrCopy(text, url) {
  if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url ? `${text} ${url}` : text); toast('Copiado!'); } catch { toast('Não foi possível copiar'); }
}
export const appUrl = () => location.origin + location.pathname;

/* ---------- planos ---------- */
const planCache = new Map();
export function planDays(plan) {
  const k = plan.kind + ':' + plan.days;
  if (!planCache.has(k)) planCache.set(k, buildPlan(S.books, plan.kind, plan.days));
  return planCache.get(k);
}
export const WPM = 180;
export const minutes = words => Math.max(1, Math.round(words / WPM));
export const wordsOf = units => units.reduce((a, u) => a + unitWords(S.books, u), 0);
export const planName = plan => plan.name || (planDef(plan.kind).topic || planDef(plan.kind).study ? planDef(plan.kind).title : `${planDef(plan.kind).title} em ${durationLabel(plan.days)}`);
export function planInfo(plan) {
  const days = planDays(plan);
  const start = fromISO(plan.start);
  const idx = dayDiff(start, todayDate());
  const todayIdx = Math.min(Math.max(idx, 0), days.length - 1);
  const doneCount = Object.keys(plan.done).length;
  let late = 0;
  for (let i = 0; i < Math.min(idx, days.length); i++) if (!plan.done[i]) late++;
  const next = days.findIndex((_, i) => !plan.done[i]);
  const raw = (doneCount / days.length) * 100;
  return {
    days, start, idx, todayIdx, doneCount, late, next,
    pct: doneCount && doneCount < days.length ? Math.min(99, Math.max(1, Math.round(raw))) : Math.round(raw),
    finished: doneCount === days.length, notStarted: idx < 0,
  };
}
export const activePlan = () => {
  const open = S.me.plans.filter(p => !planInfo(p).finished);
  return S.me.plans.find(p => p.id === prefs.activeId && !planInfo(p).finished) || open[0] || S.me.plans[0];
};
export async function toggleDay(plan, i, value) {
  const v = value ?? !plan.done[i];
  if (v) plan.done[i] = Date.now(); else delete plan.done[i];
  S.mexeu = true;
  persist();
  try { await api('PUT', `/plans/${plan.id}/days/${i}`, { done: v }); }
  catch (e) {
    if (e.status === 0) { // sem internet: vale do mesmo jeito e segue depois
      fila([...fila().filter(x => !(x.p === plan.id && x.i === +i)), { u: S.me.user.id, p: plan.id, i: +i, v, em: Date.now() }]);
      if (v && Object.keys(plan.done).length < planDays(plan).length) { toast('Marcado. Será enviado quando houver internet'); return; }
    } else { if (v) delete plan.done[i]; else plan.done[i] = Date.now(); persist(); fail(e); S.render(true); return; }
  }
  if (v && Object.keys(plan.done).length === planDays(plan).length) toast('Parabéns! Você concluiu o plano 🎉');
}
// Cor de marca para grupos (sem imagens): tom estável a partir do nome
export function markColor(seed) {
  const palette = ['#5d6b2e', '#2c4a86', '#b7832f', '#a94e62', '#2e7c78', '#6a4c93', '#c0663a'];
  const h = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return palette[h % palette.length];
}
export const coverStyle = (seed, color) => `background:${color || markColor(seed)}`;
export { labelFor, planDef, durationLabel };
