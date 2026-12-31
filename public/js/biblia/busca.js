// Busca da Bíblia: entende referências ("jo 3 16", "1co13"), nomes de livros, palavras e "frases exatas".
import { S, esc, getBook, bookIdx, stripTags, prefs, savePrefs, ICON } from '../core.js';
import { genreOf } from '../path.js';
import { titulos } from './titulos.js';

export const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const APELIDOS = { SNG: ['cantico dos canticos', 'canticos', 'cantico'], ACT: ['atos dos apostolos'], REV: ['revelacao'], PSA: ['salmo', 'sal'], ECC: ['coelet'], PHM: ['filemon', 'filemao'], HAB: ['habacuc'], PRO: ['prov'], MAT: ['mat'], PHP: ['filip'], DEU: ['deut'], JOB: ['job'] };

/* ---------- referências ---------- */
function livrosPara(nome, cru) {
  const q = norm(nome).replace(/\./g, '').replace(/^(primeir[ao]|i)\s+(?=\w)/, '1 ').replace(/^(segund[ao]|ii)\s+(?=\w)/, '2 ').replace(/^(terceir[ao]|iii)\s+(?=\w)/, '3 ').replace(/^([123])\s*[ªº]?\s*/, '$1 ').trim();
  if (!q) return [];
  const junto = q.replace(/\s/g, ''), acento = /ó/i.test(cru);
  const nota = b => {
    const n = norm(b.name), a = norm(b.abbr);
    if (n === q || APELIDOS[b.id]?.includes(q)) return b.id === 'JOB' && !acento ? 2 : 1;
    if (a === junto) return b.id === 'JHN' && acento ? 3 : 1;
    if (n.startsWith(q)) return 3;
    if (APELIDOS[b.id]?.some(x => x.startsWith(q))) return 4;
    if (/^[123] /.test(n) && n.slice(2).startsWith(q)) return 5;
    return 0;
  };
  return S.books.map((b, i) => ({ b, i, k: nota(b) })).filter(x => x.k).sort((x, y) => x.k - y.k || x.i - y.i);
}
// devolve [{b, c, v, ate}] do mais provável para o menos provável
export function referencias(texto) {
  const m = texto.trim().match(/^([123]?\s*[ªº]?\s*[^\d"“”:]+?)\s*(?:(\d{1,3})(?:\s*[:.,\s]\s*(\d{1,3})(?:\s*[-–a]\s*(\d{1,3}))?)?)?\s*$/i);
  if (!m) return [];
  let l = livrosPara(m[1], m[1]);
  let c = m[2] && +m[2], v = m[3] && +m[3], ate = m[4] && +m[4];
  if (!c) return l.map(x => ({ b: x.b, k: x.k }));
  return l.map(x => {
    const caps = x.b.words.length;
    if (caps === 1 && !v && c > 1) return { b: x.b, c: 1, v: c, k: x.k }; // "Judas 3" é o versículo 3
    return { b: x.b, c, v, ate, k: x.k };
  }).filter(r => r.c >= 1 && r.c <= r.b.words.length && (!r.v || r.v <= r.b.verses[r.c - 1]));
}
export const nomeRef = r => `${r.b.name}${r.c ? ` ${r.c}` : ''}${r.v ? `:${r.v}${r.ate > r.v ? `–${r.ate}` : ''}` : ''}`;
export const urlRef = r => `#/biblia/${r.b.id}${r.c ? `/${r.c}` : ''}${r.v ? `/${r.v}` : ''}`;

/* ---------- palavras ---------- */
let index = null, peso = '';
async function montaIndice(aviso) {
  if (index) return index;
  // peso: quanto cada versículo é citado por outros (OpenBible.info, CC BY 4.0). Um algarismo por versículo, na ordem da Bíblia.
  peso = await fetch('data/peso.txt').then(r => (r.ok ? r.text() : '')).catch(() => '');
  const out = []; let k = 0;
  for (const b of S.books) {
    const data = await getBook(b.id);
    data.chapters.forEach((vs, ci) => vs.forEach((t, vi) => { const plain = stripTags(t); out.push({ b: b.id, c: ci + 1, v: vi + 1, t: plain, n: norm(plain), p: +peso[out.length] || 0 }); }));
    aviso?.(++k);
  }
  return (index = out);
}
const escR = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const raiz = w => (w.length > 5 ? w.replace(/(oes|aes|ais|eis|es|as|os|s|a|o|e)$/, '') : w.length > 4 ? w.replace(/s$/, '') : w);
const VAZIAS = new Set('a o as os e de da do das dos em no na nos nas um uma que se por para com ao aos'.split(' '));

export async function procura(texto, aviso) {
  const idx = await montaIndice(aviso);
  const frases = [...texto.matchAll(/["“”]([^"“”]+)["“”]/g)].map(m => norm(m[1]).trim()).filter(Boolean);
  const resto = norm(texto.replace(/["“”][^"“”]*["“”]?/g, ' ')).split(/[^a-z0-9]+/).filter(Boolean);
  let palavras = resto.filter(w => w.length > 1 && !VAZIAS.has(w));
  if (!palavras.length && !frases.length) palavras = resto;
  if (!palavras.length && !frases.length) return { hits: [], res: [] };
  const acha = ws => {
    const res = [...frases.map(f => new RegExp('\\b' + escR(f) + '\\b')), ...ws.map(w => new RegExp('\\b' + escR(w) + (w.length < 5 && w === palavras[ws.indexOf(w)] ? '(s|es)?\\b' : '')))];
    return { res, hits: idx.filter(x => res.every(r => r.test(x.n))) };
  };
  let r = acha(palavras), parecido = false;
  if (!r.hits.length && palavras.length) { const a = acha(palavras.map(raiz)); if (a.hits.length) { r = a; parecido = true; } }
  // palavra curta escrita com acento ("fé") não deve trazer a que tem outro acento ("fê-lo")
  for (const w of texto.normalize('NFC').toLowerCase().match(/\p{L}+/gu) || []) {
    if (w.length > 4 || norm(w) === w || parecido) continue;
    const certo = new RegExp(`(?<!\\p{L})${w}(s|es)?(?![\\p{L}-])`, 'iu'), so = r.hits.filter(x => certo.test(x.t.normalize('NFC')));
    if (so.length) r = { ...r, hits: so };
  }
  // primeiro a frase como foi escrita, depois palavras inteiras, depois o resto na ordem da Bíblia
  const frase = resto.join(' '), inteiras = palavras.map(w => new RegExp('\\b' + escR(w) + '\\b'));
  const peso = x => (resto.length > 1 && x.n.replace(/[^a-z0-9]+/g, ' ').includes(frase) ? 0 : inteiras.every(q => q.test(x.n)) ? 1 : 2);
  return { ...r, parecido, hits: r.hits.map((x, i) => [peso(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]) };
}
// trechos cujo título (ou título + nome do livro) tem as palavras procuradas
async function procuraTrechos(texto) {
  const ws = norm(texto).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !VAZIAS.has(w)).map(raiz), t = await titulos(), o = [];
  if (!ws.length) return o;
  const rs = ws.map(w => new RegExp('\\b' + escR(w)));
  for (const b of S.books) for (const [c, vs] of Object.entries(t[b.id] || {})) for (const [v, x] of Object.entries(vs)) if (rs.every(r => r.test(norm(x)))) o.push({ b, c, v, x });
  return o;
}
function marca(x, res) {
  const sp = [];
  for (const r of res) for (const m of x.n.matchAll(new RegExp(r.source, 'g'))) { let e = m.index + m[0].length; while (e < x.n.length && /[a-z0-9]/.test(x.n[e])) e++; sp.push([m.index, e]); }
  sp.sort((a, b) => a[0] - b[0]);
  let o = '', u = 0;
  for (const [a, b] of sp) { if (a < u) continue; o += esc(x.t.slice(u, a)) + '<mark>' + esc(x.t.slice(a, b)) + '</mark>'; u = b; }
  return o + esc(x.t.slice(u));
}

/* ---------- tela ---------- */
const IDEIAS = ['medo', 'perdão', 'esperança', 'descanso', 'gratidão', '“bom pastor”'];
let ultima = '', pedido = 0;
const guarda = q => { prefs.buscas = [q, ...(prefs.buscas || []).filter(x => norm(x) !== norm(q))].slice(0, 6); savePrefs(); };

export const caixaBusca = () => `<form class="search busca" id="sf" role="search"><span>${ICON.search}</span>
  <input id="q" type="search" placeholder="João 3 16, ou uma palavra" value="${esc(ultima)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Procurar na Bíblia" aria-controls="sugestoes">
  <button type="button" id="limpaQ" class="tool-btn" aria-label="Limpar a busca" hidden>${ICON.close}</button></form>
  <div id="sugestoes" hidden></div><div id="results" aria-live="polite"></div>`;

export function ligaBusca(corpo) {
  const form = document.getElementById('sf'), q = document.getElementById('q'), sug = document.getElementById('sugestoes'), res = document.getElementById('results'), limpa = document.getElementById('limpaQ');
  const fecha = () => { sug.hidden = true; };
  const abreRef = r => { guarda(nomeRef(r)); ultima = ''; location.hash = urlRef(r); };
  function sugere() {
    const t = q.value.trim(); limpa.hidden = !q.value;
    if (!t) {
      const rec = prefs.buscas || [];
      sug.innerHTML = `${rec.length ? `<div class="sg-t"><span>Buscas recentes</span><button type="button" data-apaga>Apagar</button></div><div class="sg-ideias">${rec.map(x => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
        <div class="sg-t"><span>Experimente</span></div><div class="sg-ideias">${IDEIAS.map(x => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
    } else {
      const refs = referencias(t).slice(0, 4);
      sug.innerHTML = refs.map((r, i) => `<a href="${urlRef(r)}" data-ref="${i}" style="--c:${genreOf(bookIdx(r.b.id)).color}"><i>${esc(r.b.abbr)}</i><span>${r.c ? 'Abrir ' : ''}<b>${esc(nomeRef(r))}</b></span></a>`).join('') +
        (/\d\s*$/.test(t) && refs.length ? '' : `<button type="button" data-vai><i>${ICON.search}</i><span>Procurar <b>${esc(t)}</b> nos versículos</span></button>`);
    }
    sug.hidden = false;
  }
  q.oninput = () => { sugere(); if (!q.value.trim()) { ultima = ''; res.innerHTML = ''; corpo.hidden = false; } };
  q.onfocus = sugere;
  sug.onclick = e => {
    const a = e.target.closest('[data-ref]'), b = e.target.closest('button');
    if (a) { e.preventDefault(); return abreRef(referencias(q.value)[+a.dataset.ref]); }
    if (!b) return;
    if ('apaga' in b.dataset) { prefs.buscas = []; savePrefs(); return sugere(); }
    if (b.dataset.q) q.value = b.dataset.q;
    limpa.hidden = false; envia('vai' in b.dataset);
  };
  q.onkeydown = e => { if (e.key === 'Escape') { fecha(); q.blur(); } };
  limpa.onclick = () => { q.value = ''; q.oninput(); q.focus(); };
  form.onsubmit = e => { e.preventDefault(); envia(false); };
  // tocar fora fecha as sugestões
  const fora = e => { if (!form.isConnected) return document.removeEventListener('pointerdown', fora); if (!form.contains(e.target) && !sug.contains(e.target)) fecha(); };
  document.addEventListener('pointerdown', fora);

  async function envia(soTexto) {
    const t = q.value.trim(); fecha(); q.blur();
    if (!t) { ultima = ''; res.innerHTML = ''; corpo.hidden = false; return; }
    const refs = referencias(t);
    if (!soTexto && refs[0]?.c) return abreRef(refs[0]);
    ultima = t; guarda(t); corpo.hidden = true;
    const meu = ++pedido;
    res.innerHTML = '<p class="loading">Procurando…</p>';
    let r, tr = [];
    try { tr = await procuraTrechos(t); r = await procura(t, n => { if (n % 6 === 0 && meu === pedido && res.isConnected) res.innerHTML = `<p class="loading">Abrindo a Bíblia para a busca, ${Math.round(n / 66 * 100)}%</p>`; }); }
    catch { if (res.isConnected && meu === pedido) res.innerHTML = '<p class="loading">Não deu para abrir todos os livros. Verifique a conexão e tente de novo.</p>'; return; }
    if (meu !== pedido || !res.isConnected || q.value.trim() !== t) return;
    mostra(r, t, refs.filter(x => x.k === 1)[0], tr);
  }
  function mostra(r, t, livro, tr) {
    const trecho = x => `<li><a href="#/biblia/${x.b.id}/${x.c}${+x.v > 1 ? `/${x.v}` : ''}" style="--c:${genreOf(bookIdx(x.b.id)).color}"><b>${esc(x.x)}</b><span>${esc(x.b.name)} ${x.c}${+x.v > 1 ? `:${x.v}` : ''}</span></a></li>`;
    const trechos = tr.length ? `<h2 class="res-n">${tr.length === 1 ? 'Um trecho' : 'Trechos'} sobre isso</h2><ul class="trechos">${tr.slice(0, 4).map(trecho).join('')}</ul>${tr.length > 4 ? `<details class="mais-tr"><summary>Ver mais ${tr.length - 4}</summary><ul class="trechos">${tr.slice(4, 60).map(trecho).join('')}</ul></details>` : ''}` : '';
    const topo = (livro ? `<a class="res-livro" href="${urlRef(livro)}" style="--c:${genreOf(bookIdx(livro.b.id)).color}"><i>${esc(livro.b.abbr)}</i><span>Abrir o livro de <b>${esc(livro.b.name)}</b></span>${ICON.chevron}</a>` : '') + trechos;
    if (tr.length && (r.parecido || !r.hits.length)) { res.innerHTML = topo; res.onclick = null; return; } // o trecho certo vale mais que palavras parecidas
    if (!r.hits.length) {
      res.innerHTML = `${topo}<div class="res-vazio"><h2>Nenhum versículo com isso</h2><p>A Bíblia Livre pode usar outra palavra. Tente só uma palavra, sem as aspas, ou um destes assuntos.</p><div class="sg-ideias">${IDEIAS.map(x => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
      res.onclick = e => { const b = e.target.closest('[data-q]'); if (b) { q.value = b.dataset.q; envia(false); } };
      return;
    }
    let parte = '', cod = '', ate = 30;
    const nt = x => S.books[bookIdx(x.b)].nt;
    const nAT = r.hits.filter(x => !nt(x)).length, nNT = r.hits.length - nAT;
    const pinta = () => {
      const base = r.hits.filter(x => !parte || (parte === 'nt') === !!nt(x)), conta = {};
      for (const x of base) conta[x.b] = (conta[x.b] || 0) + 1;
      if (cod && !conta[cod]) cod = '';
      const l = cod ? base.filter(x => x.b === cod) : base;
      const linha = x => `<a class="result" href="#/biblia/${x.b}/${x.c}/${x.v}" style="--c:${genreOf(bookIdx(x.b)).color}"><b>${esc(S.books[bookIdx(x.b)].name)} ${x.c}:${x.v}</b><span>${marca(x, r.res)}</span></a>`;
      const conhecidos = l.length > 8 ? l.slice().sort((a, b) => b.p - a.p).slice(0, 3).filter(x => x.p > 5) : [];
      const cods = S.books.filter(b => conta[b.id]);
      res.innerHTML = `${topo}<h2 class="res-n">${l.length === 1 ? '1 versículo' : `${l.length.toLocaleString('pt-BR')} versículos`} com ${esc(t)}</h2>
        ${r.parecido ? '<p class="muted small" style="margin:0 0 10px">Não achei exatamente assim. Estes têm palavras parecidas.</p>' : ''}
        <div class="res-filtros"><div class="alterna" role="group" aria-label="Filtrar por testamento">${[['', 'Toda', r.hits.length], ['at', 'Antigo', nAT], ['nt', 'Novo', nNT]].map(([k, n, c]) => `<button type="button" data-parte="${k}" aria-pressed="${parte === k}"${c ? '' : ' disabled'}>${n} <span>${c.toLocaleString('pt-BR')}</span></button>`).join('')}</div>
          ${cods.length > 1 || cod ? `<label class="res-livros"><span class="sr">Filtrar por livro</span><select><option value="">Todos os livros</option>${cods.map(b => `<option value="${b.id}"${b.id === cod ? ' selected' : ''}>${esc(b.name)} (${conta[b.id]})</option>`).join('')}</select></label>` : ''}</div>
        ${conhecidos.length ? `<h3 class="res-sub">Os mais lembrados</h3>${conhecidos.map(linha).join('')}<h3 class="res-sub">Todos</h3>` : ''}
        ${l.slice(0, ate).map(linha).join('')}
        ${l.length > ate ? '<button type="button" class="btn secondary" data-mais style="margin-top:16px">Mostrar mais</button>' : ''}`;
    };
    res.onclick = e => {
      const p = e.target.closest('[data-parte]');
      if (p) { parte = p.dataset.parte; ate = 30; pinta(); } else if (e.target.closest('[data-mais]')) { ate += 40; pinta(); }
    };
    res.onchange = e => { if (e.target.matches('select')) { cod = e.target.value; ate = 30; pinta(); } };
    pinta();
  }
  if (ultima) { limpa.hidden = false; envia(true); }
}
