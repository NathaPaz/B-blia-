// Notas no estilo bloco de notas: pessoais e do grupo (todos os membros editam).
// O texto é HTML simples (títulos, listas, negrito, cores…) passado por uma lista branca;
// cada versículo é guardado como <div data-v="LUK.5.1-3"></div> e aparece recolhido ("Lucas 5:1–3").
import {
  S, $view, api, fail, toast, esc, sheet, ask, setHeader, setTab, timeAgo, getBook, bookIdx, stripTags, verseRef, ICON, markColor,
} from './core.js';

const range = (a, b) => { const r = []; for (let v = a; v <= (b || a); v++) r.push(v); return r; };
const refOf = (b, c, v1, v2) => `${b}.${c}.${v1}${v2 && v2 > v1 ? '-' + v2 : ''}`;
const REF_RE = /^([1-3A-Z]{3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/;
const when = ms => {
  const d = new Date(ms), t = new Date();
  if (d.toDateString() === t.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (t - d < 6 * 86400000) return d.toLocaleDateString('pt-BR', { weekday: 'long' });
  return d.toLocaleDateString('pt-BR');
};
const previewText = p => p.replace(/📖 ([1-3A-Z]{3}) (\d+):(\d+)(?:-(\d+))?/g, (_, b, c, v1, v2) => {
  const bi = bookIdx(b); return bi < 0 ? '' : `${S.books[bi].abbr} ${c}:${v1}${v2 ? '–' + v2 : ''}`;
});

/* ---------- formatação permitida (a mesma lista existe no servidor) ---------- */
export const COLORS = [['padrao', 'Padrão', 'var(--ink)'], ['olive', 'Oliva', '#5d6b2e'], ['lapis', 'Azul', '#2c4a86'], ['rose', 'Rosa', '#a94e62'],
  ['ochre', 'Ocre', '#a8731f'], ['teal', 'Verde-água', '#2e7c78'], ['purple', 'Púrpura', '#6a4c93'], ['gray', 'Cinza', '#7a808c']];
export const MARKS = [['yellow', 'Amarelo', '#f6dc7a'], ['green', 'Verde', '#cfe3a6'], ['blue', 'Azul', '#c4daf6'], ['pink', 'Rosa', '#f4c9d3']];
const TAGS = new Set(['DIV', 'P', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'SPAN', 'MARK']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'FORM', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'LINK', 'META', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS']);
const CLASS_OK = c => /^c-(olive|lapis|rose|ochre|teal|purple|gray)$/.test(c) || /^m-(yellow|green|blue|pink)$/.test(c) || c === 'tarefas';
export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = node => {
    for (const el of [...node.childNodes]) {
      if (el.nodeType === 3) continue;
      if (el.nodeType !== 1) { el.remove(); continue; }
      if (DROP.has(el.tagName)) { el.remove(); continue; }
      walk(el);
      if (!TAGS.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      for (const a of [...el.attributes]) {
        if (a.name === 'class') { const ok = a.value.split(/\s+/).filter(CLASS_OK); ok.length ? el.setAttribute('class', ok.join(' ')) : el.removeAttribute('class'); }
        else if (a.name === 'data-v' && el.tagName === 'DIV' && REF_RE.test(a.value)) {}
        else if (a.name === 'data-done' && el.tagName === 'LI' && a.value === '1') {}
        else el.removeAttribute(a.name);
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
// formato antigo (texto simples com [[v:...]])
function legacyToHTML(text) {
  return text.replace(/\n$/, '').split('\n').map(line => {
    const m = line.trim().match(/^\[\[v:([^\]]+)\]\]$/);
    return m ? `<div data-v="${esc(m[1])}"></div>` : `<div>${esc(line) || '<br>'}</div>`;
  }).join('');
}

/* ---------- lista ---------- */
export function notesListHTML(list, { showGroup = true, empty = '' } = {}) {
  if (!list.length) return empty;
  return `<ul class="note-list">${list.map(n => `<li><a href="#/nota/${n.id}">
    <b>${esc(n.title || 'Nova nota')}</b>
    <span><span class="when">${when(n.updatedAt)}</span> ${esc(previewText(n.preview) || 'Sem texto adicional')}</span>
    ${showGroup && n.communityId ? `<span class="note-group"><i style="background:${markColor(n.communityId)}"></i>${esc(n.communityName || 'Grupo')}${n.updatedBy ? `, editada por ${esc(n.updatedBy.split(' ')[0])}` : ''}</span>` : ''}
  </a></li>`).join('')}</ul>`;
}
export async function newNote(communityId = null, body = '', kind = '') {
  try { const r = await api('POST', '/docs', { communityId, body, kind }); location.hash = `#/nota/${r.id}`; }
  catch (e) { fail(e); }
}
let query = '';
export async function notesPage(root, head) {
  let list;
  try { list = await api('GET', '/docs'); } catch (e) { root.innerHTML = head + `<p class="loading">${esc(e.message)}</p>`; return; }
  const draw = () => {
    const q = query.trim().toLowerCase();
    const f = list.filter(n => !q || (n.title + ' ' + n.preview + ' ' + (n.communityName || '')).toLowerCase().includes(q));
    const mine = f.filter(n => !n.communityId);
    const groups = [...new Map(f.filter(n => n.communityId).map(n => [n.communityId, n.communityName])).entries()];
    root.innerHTML = head + `
      <div class="notes-bar"><form class="search" role="search" onsubmit="return false"><span>${ICON.search}</span><input id="nq" type="search" placeholder="Procurar nas notas" value="${esc(query)}" aria-label="Procurar nas notas"></form>
        <button class="tool-btn" id="newNote" aria-label="Nova nota">${ICON.pen}</button></div>
      ${!list.length ? `<div class="empty"><p class="display">Suas notas ficam aqui.</p><p class="muted">Escreva estudos, esboços de pregação e reflexões. Para colocar um versículo, toque nele durante a leitura e escolha <b>Nota</b>, ou use o botão <b>Versículo</b> dentro da nota.</p></div>` : ''}
      ${mine.length ? `<h2 class="sec">Minhas notas</h2>${notesListHTML(mine, { showGroup: false })}` : ''}
      ${groups.map(([cid, name]) => `<h2 class="sec">${esc(name)}<a href="#/comunidade/${cid}">Abrir grupo</a></h2>${notesListHTML(f.filter(n => n.communityId === cid), { showGroup: false })}`).join('')}
      ${list.length && !f.length ? '<p class="muted">Nenhuma nota com esse texto.</p>' : ''}
      <button class="btn primary" id="newNote2" style="margin-top:22px">Nova nota</button>`;
    const nq = document.getElementById('nq');
    nq.oninput = () => { query = nq.value; const pos = nq.selectionStart; draw(); const n2 = document.getElementById('nq'); n2.focus(); n2.setSelectionRange(pos, pos); };
    document.getElementById('newNote').onclick = () => newNote();
    document.getElementById('newNote2').onclick = () => newNote();
  };
  draw();
}

/* ---------- guardado <-> editor ---------- */
function chipEl(ref) {
  const m = ref.match(REF_RE);
  if (!m || bookIdx(m[1]) < 0) return null;
  const det = document.createElement('details');
  det.className = 'vchip'; det.contentEditable = 'false'; det.dataset.ref = ref;
  det.innerHTML = `<summary><span class="vchip-ref">${esc(verseRef(m[1], +m[2], range(+m[3], +(m[4] || m[3]))))}</span></summary><div class="vchip-text"></div>`;
  return det;
}
function toEditor(stored) {
  const html = !stored.trim() ? '<h1><br></h1>' : stored.trim().startsWith('<') ? stored : legacyToHTML(stored);
  const box = document.createElement('div');
  box.innerHTML = sanitize(html) || '<h1><br></h1>';
  box.querySelectorAll('div[data-v]').forEach(d => { const c = chipEl(d.dataset.v); c ? d.replaceWith(c) : d.remove(); });
  if (box.lastElementChild?.classList.contains('vchip')) box.insertAdjacentHTML('beforeend', '<div><br></div>');
  return box.innerHTML;
}
function fromEditor(ed) {
  const box = ed.cloneNode(true);
  box.querySelectorAll('details.vchip').forEach(d => { const x = document.createElement('div'); x.dataset.v = d.dataset.ref; d.replaceWith(x); });
  // estilos que o navegador cria por conta própria são descartados
  box.querySelectorAll('font').forEach(el => el.replaceWith(...el.childNodes));
  let html = sanitize(box.innerHTML);
  html = html.replace(/(<div><br><\/div>)+$/, '');
  return html;
}
const isEmpty = ed => !ed.textContent.trim() && !ed.querySelector('.vchip, hr, li');
async function fillChip(det) {
  const box = det.querySelector('.vchip-text');
  if (box.dataset.done) return;
  const [b, c, vv] = det.dataset.ref.split('.');
  const [v1, v2] = vv.split('-').map(Number);
  try {
    const bookData = await getBook(b);
    const verses = bookData.chapters[+c - 1].slice(v1 - 1, v2 || v1);
    box.innerHTML = verses.map((t, i) => `<sup>${v1 + i}</sup>${esc(stripTags(t))}`).join(' ') + `<a class="vchip-open" href="#/biblia/${b}/${c}/${v1}">Abrir na Bíblia</a>`;
    box.dataset.done = '1';
  } catch { box.textContent = 'O texto não carregou. Verifique a conexão.'; }
}

/* ---------- ferramentas de formatação ---------- */
const BLOCKS = [['h1', 'Título'], ['h2', 'Subtítulo'], ['h3', 'Cabeçalho'], ['div', 'Corpo'], ['blockquote', 'Citação']];
const F = {
  b: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 4.5h6a3.75 3.75 0 0 1 0 7.5H7zM7 12h7a3.75 3.75 0 0 1 0 7.5H7z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  i: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  u: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 4v7a5 5 0 0 0 10 0V4M5.5 20.5h13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  s: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4.5 12h15M16.5 7.5c-.6-1.8-2.4-3-4.5-3-2.6 0-4.5 1.5-4.5 3.6 0 1.4.8 2.4 2.3 3M7.5 16.2c.5 2 2.4 3.3 4.7 3.3 2.7 0 4.6-1.5 4.6-3.7 0-.7-.2-1.3-.5-1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  ul: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="5" cy="6.5" r="1.6" fill="currentColor"/><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="5" cy="17.5" r="1.6" fill="currentColor"/><path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  ol: '<svg viewBox="0 0 24 24" width="20" height="20"><text x="2.5" y="9" font-size="7" font-family="sans-serif" font-weight="700" fill="currentColor">1</text><text x="2.5" y="19.5" font-size="7" font-family="sans-serif" font-weight="700" fill="currentColor">2</text><path d="M9.5 6.5h10M9.5 17h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="6" cy="7" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.6 7l1 1 2-2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="6" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 7h9M11 17h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  hr: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3.5 12h17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 7.5h10M7 16.5h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".4"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 7.5L4.5 12 9 16.5M5 12h9.5a5 5 0 0 1 0 10H12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  redo: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M15 7.5l4.5 4.5-4.5 4.5M19 12H9.5a5 5 0 0 0 0 10H12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  aa: '<span class="aa">Aa</span>',
  verse: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5V20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  done: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
function toolbarHTML() {
  return `<div class="fmt-panel" id="fmtPanel" hidden>
      <div class="fmt-blocks">${BLOCKS.map(([t, l]) => `<button type="button" data-block="${t}" class="blk-${t}">${l}</button>`).join('')}</div>
      <div class="fmt-row">
        <div class="fmt-group">${['b', 'i', 'u', 's'].map(k => `<button type="button" data-cmd="${k}" aria-label="${{ b: 'Negrito', i: 'Itálico', u: 'Sublinhado', s: 'Tachado' }[k]}">${F[k]}</button>`).join('')}</div>
        <div class="fmt-group">${['ul', 'ol', 'check'].map(k => `<button type="button" data-list="${k}" aria-label="${{ ul: 'Lista com marcadores', ol: 'Lista numerada', check: 'Lista de tarefas' }[k]}">${F[k]}</button>`).join('')}</div>
      </div>
      <p class="fmt-label">Cor do texto</p>
      <div class="fmt-colors">${COLORS.map(([k, l, c]) => `<button type="button" data-color="${k}" aria-label="${l}" style="--sw:${c}"><span>A</span></button>`).join('')}</div>
      <p class="fmt-label">Marca-texto</p>
      <div class="fmt-colors">${MARKS.map(([k, l, c]) => `<button type="button" data-mark="${k}" aria-label="Marca-texto ${l}" class="mk" style="--sw:${c}"></button>`).join('')}<button type="button" data-mark="" class="mk none" aria-label="Tirar marca-texto">${ICON.close}</button>
        <button type="button" data-cmd="hr" class="hr-btn" aria-label="Linha divisória">${F.hr}</button></div>
    </div>
    <div class="fmt-bar" id="fmtBar">
      <button type="button" id="fmtToggle" aria-label="Formatação" aria-expanded="false">${F.aa}</button>
      <button type="button" data-list="check" aria-label="Lista de tarefas">${F.check}</button>
      <button type="button" data-cmd="b" aria-label="Negrito">${F.b}</button>
      <button type="button" id="addVerse" aria-label="Colocar versículo">${F.verse}<span>Versículo</span></button>
      <button type="button" data-cmd="undo" aria-label="Desfazer">${F.undo}</button>
      <button type="button" data-cmd="redo" aria-label="Refazer">${F.redo}</button>
      <button type="button" id="doneBtn" aria-label="Concluir edição">${F.done}</button>
    </div>`;
}
// separa o item da lista vizinha (o navegador junta listas encostadas)
function splitOut(li, cls) {
  if (!li) return;
  const ul = li.parentNode;
  const items = [...ul.children];
  if (cls === 'tarefas' && ul.classList.contains('tarefas')) return;
  if (cls === 'tarefas' && items.length === 1) { ul.classList.add('tarefas'); return; }
  const i = items.indexOf(li);
  const sel = getSelection(); const r = sel.rangeCount ? sel.getRangeAt(0) : null;
  const keep = r && li.contains(r.startContainer) ? [r.startContainer, r.startOffset] : null;
  const mine = document.createElement('ul'); if (cls) mine.className = cls;
  const after = ul.cloneNode(false);
  items.slice(i + 1).forEach(x => after.appendChild(x));
  ul.after(mine); mine.appendChild(li);
  if (after.children.length) mine.after(after);
  if (!ul.children.length) ul.remove();
  if (keep) { const nr = document.createRange(); nr.setStart(keep[0], keep[1]); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); }
}
// o navegador às vezes cria <font> ou style por conta própria: tira sem mexer no cursor
function tidy(ed) {
  const junk = ed.querySelectorAll('font, [style]:not(details):not(summary)');
  if (!junk.length) return;
  const sel = getSelection(); const r = sel.rangeCount ? sel.getRangeAt(0) : null;
  const keep = r ? [r.startContainer, r.startOffset, r.endContainer, r.endOffset] : null;
  junk.forEach(el => { if (el.nodeName === 'FONT') el.replaceWith(...el.childNodes); else el.removeAttribute('style'); });
  if (keep && keep[0].isConnected && keep[2].isConnected) { try { const nr = document.createRange(); nr.setStart(keep[0], keep[1]); nr.setEnd(keep[2], keep[3]); sel.removeAllRanges(); sel.addRange(nr); } catch {} }
}
function bindToolbar(ed, onChange) {
  let saved = null;
  const remember = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  document.addEventListener('selectionchange', remember);
  const restore = () => { if (!saved) return; const s = getSelection(); s.removeAllRanges(); s.addRange(saved); };
  const panel = document.getElementById('fmtPanel'), bar = document.getElementById('fmtBar');
  const tools = [panel, bar];
  // tocar nos botões não tira o cursor do texto
  tools.forEach(t => { t.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); t.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); });
  const blockOf = node => { while (node && node !== ed && !/^(DIV|P|H1|H2|H3|BLOCKQUOTE|LI)$/.test(node.nodeName)) node = node.parentNode; return node === ed ? null : node; };
  const refresh = () => {
    if (panel.hidden) return;
    const s = getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) return;
    const blk = blockOf(s.anchorNode);
    const tag = blk ? (blk.closest('blockquote') ? 'blockquote' : blk.nodeName.toLowerCase()) : 'div';
    panel.querySelectorAll('[data-block]').forEach(b => b.classList.toggle('on', b.dataset.block === (['h1', 'h2', 'h3', 'blockquote'].includes(tag) ? tag : 'div')));
    panel.querySelectorAll('[data-cmd=b],[data-cmd=i],[data-cmd=u]' + (s.anchorNode.parentNode?.closest?.('li[data-done]') ? '' : ',[data-cmd=s]')).forEach(b => b.classList.toggle('on', document.queryCommandState({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[b.dataset.cmd])));
  };
  document.addEventListener('selectionchange', refresh);
  const wrapClass = (prefix, value) => {
    ed.focus(); restore();
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    if (r.collapsed) { toast('Selecione o texto primeiro'); return; }
    const frag = r.extractContents();
    // tira a cor anterior do mesmo tipo dentro da seleção
    frag.querySelectorAll(`span[class*="${prefix}-"],mark[class*="${prefix}-"]`).forEach(el => {
      [...el.classList].forEach(c => c.startsWith(prefix + '-') && el.classList.remove(c));
      if (!el.className) el.replaceWith(...el.childNodes);
    });
    let node = frag;
    if (value) { const w = document.createElement(prefix === 'm' ? 'mark' : 'span'); w.className = `${prefix}-${value}`; w.appendChild(frag); node = w; }
    const first = node.firstChild, last = node.lastChild;
    r.insertNode(node);
    s.removeAllRanges(); const nr = document.createRange();
    if (value) nr.selectNodeContents(node); else if (first) { nr.setStartBefore(first); nr.setEndAfter(last); }
    s.addRange(nr); saved = nr.cloneRange();
    onChange();
  };
  const exec = (cmd, arg) => { ed.focus(); restore(); document.execCommand(cmd, false, arg); onChange(); refresh(); };
  tools.forEach(t => t.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cmd) {
      const c = b.dataset.cmd;
      if (c === 'hr') exec('insertHorizontalRule');
      else exec({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough', undo: 'undo', redo: 'redo' }[c]);
    } else if (b.dataset.block) {
      const t = b.dataset.block;
      ed.focus(); restore();
      const s = getSelection(); const li = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode).closest('li');
      if (li) document.execCommand(li.parentNode.nodeName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList'); // tira da lista antes
      exec('formatBlock', `<${t}>`);
    } else if (b.dataset.list) {
      const k = b.dataset.list;
      ed.focus(); restore();
      const anchorEl = () => { const s = getSelection(); return s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode); };
      const li0 = anchorEl()?.closest('li');
      const list = li0 && ed.contains(li0) ? li0.parentNode : null;
      if (k === 'check') {
        if (list?.classList.contains('tarefas')) document.execCommand('insertUnorderedList'); // tira a lista
        else if (list?.nodeName === 'UL') list.classList.add('tarefas');
        else if (list) { document.execCommand('insertOrderedList'); document.execCommand('insertUnorderedList'); splitOut(anchorEl()?.closest('li'), 'tarefas'); }
        else { document.execCommand('insertUnorderedList'); splitOut(anchorEl()?.closest('li'), 'tarefas'); }
      } else if (k === 'ul' && list?.classList.contains('tarefas')) list.classList.remove('tarefas');
      else {
        document.execCommand(k === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
        const li = anchorEl()?.closest('li');
        if (li && li.parentNode.classList.contains('tarefas')) splitOut(li, ''); // não junta com a lista de tarefas vizinha
      }
      onChange(); refresh();
    } else if ('color' in b.dataset) wrapClass('c', b.dataset.color === 'padrao' ? '' : b.dataset.color);
    else if ('mark' in b.dataset) wrapClass('m', b.dataset.mark);
  }));
  document.getElementById('fmtToggle').onclick = e => {
    panel.hidden = !panel.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
    e.currentTarget.classList.toggle('on', !panel.hidden);
    document.body.classList.toggle('fmt-open', !panel.hidden);
    refresh();
  };
  // marcar/desmarcar item da lista de tarefas tocando na bolinha
  ed.addEventListener('click', e => {
    const li = e.target.closest?.('ul.tarefas > li');
    if (!li) return;
    if (e.clientX - li.getBoundingClientRect().left < 30) { li.dataset.done === '1' ? li.removeAttribute('data-done') : (li.dataset.done = '1'); onChange(); }
  });
  return () => { document.removeEventListener('selectionchange', remember); document.removeEventListener('selectionchange', refresh); };
}
// teclado do celular: a barra de ferramentas fica logo acima dele
function followKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const upd = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px');
  vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd); upd();
  return () => { vv.removeEventListener('resize', upd); vv.removeEventListener('scroll', upd); document.documentElement.style.setProperty('--kb', '0px'); };
}

/* ---------- editor ---------- */
let current = null; // { id, base, dirty, body, cleanup }
// rascunho de cada nota, guardado no aparelho até o servidor confirmar
function rascunho(id, v) {
  const k = 'biblia-nota:' + id;
  try { if (v === null) localStorage.removeItem(k); else if (v) localStorage.setItem(k, JSON.stringify(v)); else return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; }
}
export async function viewNote(id) {
  setHeader(null); setTab('you');
  $view.innerHTML = '<p class="loading">Abrindo a nota…</p>';
  let d;
  try { d = await api('GET', `/docs/${id}`); } catch (e) { $view.innerHTML = `<p class="loading">${esc(e.message)}</p>`; return; }
  if (location.hash !== `#/nota/${id}`) return;
  setTab(d.communityId ? 'groups' : 'you');
  const back = d.communityId ? `#/comunidade/${d.communityId}` : '#/eu/notas';
  if (d.communityId) sessionStorage.setItem('comTab:' + d.communityId, 'notas'); // ao voltar, abre a aba Notas do grupo
  $view.innerHTML = `
    <div class="note-top">
      <a class="link-btn" href="${back}">‹ ${d.communityId ? esc(d.communityName) : 'Notas'}</a>
      <span class="note-status muted small" id="nst">${d.updatedBy ? `${esc(d.updatedBy.split(' ')[0])}, ${timeAgo(d.updatedAt)}` : ''}</span>
      <button class="tool-btn" id="noteMenu" aria-label="Opções da nota">${ICON.more}</button>
    </div>
    ${d.communityId ? `<p class="note-shared"><i style="background:${markColor(d.communityId)}"></i>Nota do grupo <b>${esc(d.communityName)}</b>: todos do grupo veem e podem editar.</p>` : ''}
    <div class="note-editor" id="ed" contenteditable="true" spellcheck="true" aria-label="Texto da nota" role="textbox" aria-multiline="true">${toEditor(d.body)}</div>
    <div class="note-tools" id="noteTools">${toolbarHTML()}</div>`;
  const ed = document.getElementById('ed');
  const status = document.getElementById('nst');
  try { document.execCommand('defaultParagraphSeparator', false, 'div'); document.execCommand('styleWithCSS', false, false); } catch {}
  const st = { id, base: d.updatedAt, dirty: false, saving: false, timer: null, body: fromEditor(ed) };
  current = st;
  // texto que não chegou a ser enviado (sem internet, app fechado): volta para a nota
  const guardado = rascunho(id);
  if (guardado && guardado.body !== st.body) { ed.innerHTML = toEditor(guardado.body); st.base = guardado.base; st.dirty = true; } else rascunho(id, null);
  const markEmpty = () => ed.classList.toggle('is-empty', isEmpty(ed));
  markEmpty();
  const save = async (force = false) => {
    clearTimeout(st.timer);
    if (st.saving) { st.timer = setTimeout(save, 400); return; }
    const body = fromEditor(ed);
    if (body === st.body && !force) { st.dirty = false; status.textContent = 'Salvo'; return; }
    st.saving = true; status.textContent = 'Salvando…';
    try {
      const r = await api('PATCH', `/docs/${id}`, { body, base: force ? undefined : st.base });
      st.base = r.updatedAt; st.body = body; st.dirty = false; status.textContent = 'Salvo'; rascunho(id, null);
    } catch (e) {
      if (e.status === 409) conflict(e.message);
      else { status.textContent = 'Guardada no aparelho. Envio quando houver internet.'; st.timer = setTimeout(save, 4000); }
    } finally { st.saving = false; }
  };
  const changed = () => { tidy(ed); st.dirty = true; rascunho(id, { body: fromEditor(ed), base: st.base }); markEmpty(); status.textContent = 'Editando…'; clearTimeout(st.timer); st.timer = setTimeout(save, 900); };
  const conflict = msg => {
    status.textContent = 'Outra pessoa editou';
    const d2 = sheet(`<p class="sheet-title">A nota mudou</p><p>${esc(msg)} O que você quer fazer?</p>
      <div class="choices"><button class="choice" data-c="load"><b>Ver a versão nova</b><span>Suas últimas mudanças nesta tela são descartadas</span></button>
      <button class="choice" data-c="keep"><b>Manter a minha versão</b><span>Substitui o que a outra pessoa escreveu</span></button></div>`);
    d2.addEventListener('click', e => {
      const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return; d2.close();
      if (c === 'keep') save(true);
      else { st.dirty = false; rascunho(id, null); st.cleanup?.(); current = null; viewNote(id); }
    });
  };
  ed.addEventListener('toggle', e => { if (e.target.classList?.contains('vchip') && e.target.open) fillChip(e.target); }, true);
  ed.addEventListener('input', changed);
  ed.addEventListener('focus', () => document.body.classList.add('editing'));
  ed.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== ed) document.body.classList.remove('editing'); }, 200); if (st.dirty) save(); });
  // colar: só o texto (sem estilos de outros sites)
  ed.addEventListener('paste', e => {
    const text = e.clipboardData?.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    document.execCommand('insertText', false, text);
  });
  const unbind = bindToolbar(ed, changed);
  const unkb = followKeyboard();
  st.cleanup = () => { unbind(); unkb(); document.body.classList.remove('editing', 'fmt-open'); };
  document.getElementById('doneBtn').onclick = () => { ed.blur(); document.getElementById('fmtPanel').hidden = true; document.getElementById('fmtToggle').classList.remove('on'); document.body.classList.remove('fmt-open'); if (st.dirty) save(); };
  document.getElementById('addVerse').onclick = () => {
    const sel = getSelection();
    const anchor = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.anchorNode : null;
    versePicker((b, c, v1, v2) => insertChip(ed, anchor, refOf(b, c, v1, v2), changed));
  };
  document.getElementById('noteMenu').onclick = () => {
    const d3 = sheet(`<p class="sheet-title">${esc(d.title || 'Nota')}</p><div class="choices">
      <button class="choice" data-m="copy"><b>Copiar o texto da nota</b><span>Com os versículos escritos por extenso</span></button>
      ${d.canDelete ? `<button class="choice" data-m="del"><b class="danger">Apagar nota</b>${d.communityId ? '<span>Ela some para todos do grupo</span>' : ''}</button>` : ''}</div>`);
    d3.addEventListener('click', async e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d3.close();
      if (m === 'copy') {
        try { await navigator.clipboard.writeText(await plainText(ed)); toast('Nota copiada'); } catch { toast('Não foi possível copiar'); }
      } else if (await ask(d.communityId ? 'Apagar esta nota para todos do grupo?' : 'Apagar esta nota?', 'Apagar', true)) {
        try { clearTimeout(st.timer); st.dirty = false; st.cleanup(); current = null; await api('DELETE', `/docs/${id}`); toast('Nota apagada'); location.hash = back; } catch (err) { fail(err); }
      }
    });
  };
  if (st.dirty) save();
  if (isEmpty(ed)) { ed.focus(); const r = document.createRange(); r.selectNodeContents(ed.firstChild || ed); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
// ao sair da nota: salva o que falta; nota vazia é descartada (como no iPhone)
addEventListener('hashchange', () => {
  const st = current;
  if (!st || location.hash === `#/nota/${st.id}`) return;
  current = null;
  st.cleanup?.();
  const ed = document.getElementById('ed');
  if (ed && isEmpty(ed)) { rascunho(st.id, null); api('DELETE', `/docs/${st.id}`).catch(() => {}); return; }
  const body = ed ? fromEditor(ed) : st.body;
  if (st.dirty || body !== st.body) api('PATCH', `/docs/${st.id}`, { body, base: st.base }).then(() => rascunho(st.id, null)).catch(e => toast(e.status === 409 ? 'A nota tinha mudado; suas últimas edições não foram salvas.' : 'Sem conexão. A nota ficou guardada neste aparelho: abra de novo com internet para enviar.'));
});
function insertChip(ed, anchor, ref, onChange) {
  const chip = chipEl(ref); if (!chip) return;
  const after = document.createElement('div'); after.innerHTML = '<br>';
  let line = anchor;
  while (line && line.parentNode !== ed) line = line.parentNode;
  const next = line ? line.nextSibling : null; // sem cursor na nota: vai para o fim
  ed.insertBefore(chip, next);
  ed.insertBefore(after, chip.nextSibling);
  const r = document.createRange(); r.setStart(after, 0); r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); ed.focus();
  onChange();
  chip.open = true; fillChip(chip);
}
// texto da nota para copiar: títulos, listas e versículos por extenso
async function plainText(ed) {
  const box = ed.cloneNode(true);
  for (const det of [...box.querySelectorAll('details.vchip')]) {
    const [b, c, vv] = det.dataset.ref.split('.'); const [v1, v2] = vv.split('-').map(Number);
    let text = '';
    try { const bk = await getBook(b); text = bk.chapters[+c - 1].slice(v1 - 1, v2 || v1).map(stripTags).join(' '); } catch {}
    const p = document.createElement('div'); p.textContent = `${verseRef(b, +c, range(v1, v2 || v1))} — ${text}`; det.replaceWith(p);
  }
  box.querySelectorAll('ul.tarefas > li').forEach(li => li.prepend(li.dataset.done === '1' ? '☑ ' : '☐ '));
  box.querySelectorAll('ul:not(.check) > li').forEach(li => li.prepend('• '));
  box.querySelectorAll('ol').forEach(ol => [...ol.children].forEach((li, i) => li.prepend(`${i + 1}. `)));
  box.querySelectorAll('hr').forEach(hr => hr.replaceWith(Object.assign(document.createElement('div'), { textContent: '———' })));
  box.removeAttribute('id'); box.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(box);
  const t = box.innerText; box.remove();
  return t.replace(/\n{3,}/g, '\n\n').trim() + '\n\n(Bíblia Livre — BLIVRE)';
}

/* ---------- escolher um versículo (dentro da nota) ---------- */
export function versePicker(onPick) {
  let last = ['MAT', 1];
  try { last = JSON.parse(localStorage.getItem('biblia-prefs-v1') || '{}').lastRead || last; } catch {}
  const sel = { b: last[0], c: last[1], v1: 1, v2: 1 };
  const d = sheet(`<p class="sheet-title">Colocar versículo</p><div id="vp"></div>`);
  const draw = () => {
    const bk = S.books[bookIdx(sel.b)];
    const nv = bk.verses[sel.c - 1];
    if (sel.v1 > nv) sel.v1 = 1;
    if (sel.v2 < sel.v1 || sel.v2 > nv) sel.v2 = sel.v1;
    d.querySelector('#vp').innerHTML = `
      <div class="field"><label for="vb">Livro</label><select id="vb">${S.books.map(x => `<option value="${x.id}" ${x.id === sel.b ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="vc">Capítulo</label><select id="vc">${bk.words.map((_, i) => `<option ${i + 1 === sel.c ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>
      <div class="field"><label for="v1">Do versículo</label><select id="v1">${Array.from({ length: nv }, (_, i) => `<option ${i + 1 === sel.v1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>
      <div class="field"><label for="v2">Até o versículo</label><select id="v2">${Array.from({ length: nv - sel.v1 + 1 }, (_, i) => `<option ${sel.v1 + i === sel.v2 ? 'selected' : ''}>${sel.v1 + i}</option>`).join('')}</select></div>
      <p class="muted small" id="vprev" style="font-family:var(--serif);min-height:3em"></p>
      <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="vok">Colocar ${esc(verseRef(sel.b, sel.c, range(sel.v1, sel.v2)))}</button></div>`;
    d.querySelector('#vb').onchange = e => { sel.b = e.target.value; sel.c = 1; sel.v1 = sel.v2 = 1; draw(); };
    d.querySelector('#vc').onchange = e => { sel.c = +e.target.value; sel.v1 = sel.v2 = 1; draw(); };
    d.querySelector('#v1').onchange = e => { sel.v1 = +e.target.value; if (sel.v2 < sel.v1) sel.v2 = sel.v1; draw(); };
    d.querySelector('#v2').onchange = e => { sel.v2 = +e.target.value; draw(); };
    d.querySelector('#vok').onclick = () => { d.close(); onPick(sel.b, sel.c, sel.v1, sel.v2 > sel.v1 ? sel.v2 : null); };
    getBook(sel.b).then(bd => { const p = d.querySelector('#vprev'); if (p) p.textContent = bd.chapters[sel.c - 1].slice(sel.v1 - 1, sel.v2).map(stripTags).join(' ').slice(0, 220); }).catch(() => {});
  };
  draw();
}

/* ---------- mandar versículos da leitura para uma nota ---------- */
export async function sendToNote(b, c, verses) {
  let list;
  try { list = await api('GET', '/docs'); } catch (e) { return fail(e); }
  const v1 = verses[0], v2 = verses[verses.length - 1];
  const ref = verseRef(b, c, verses);
  const d = sheet(`<p class="sheet-title">Mandar ${esc(ref)} para uma nota</p>
    <div class="choices">
      <button class="choice" data-n="new"><b>Nova nota</b><span>Começa com este versículo</span></button>
      ${list.slice(0, 30).map(n => `<button class="choice" data-n="${n.id}"><b>${esc(n.title || 'Nova nota')}</b><span>${n.communityId ? `Grupo ${esc(n.communityName)}, ` : ''}${when(n.updatedAt)}</span></button>`).join('')}
    </div>`, 'tall');
  d.addEventListener('click', async e => {
    const id = e.target.closest('[data-n]')?.dataset.n; if (!id) return; d.close();
    try {
      if (id === 'new') return newNote(null, `<h1>${esc(ref)}</h1><div data-v="${refOf(b, c, v1, v2)}"></div><div><br></div>`);
      await api('POST', `/docs/${id}/verse`, { book: b, chapter: c, from: v1, to: v2 });
      const n = list.find(x => x.id === id);
      toast(`Colocado em “${n.title || 'Nova nota'}”`);
    } catch (err) { fail(err); }
  });
}
