// Memorizar versículos: ler, completar as palavras que somem e dizer de cor. Volta em 1, 3, 7, 14, 30 e 60 dias.
import { S, $view, api, fail, toast, esc, ask, setHeader, setTab, persist, ICON, verseText, verseRef, toISO, fromISO, addDays, todayDate, dayDiff } from './core.js';

const VOLTA = [1, 3, 7, 14, 30, 60], POR_DIA = 5;
const SUGESTOES = [['PSA', 23, 1, 1], ['PHP', 4, 13, 13], ['JHN', 3, 16, 16], ['JOS', 1, 9, 9], ['PRO', 3, 5, 6]];
const faixa = m => { const l = []; for (let v = m.verse; v <= m.verse_to; v++) l.push(v); return l; };
const refDe = m => verseRef(m.book, m.chapter, faixa(m));
const igual = (a, b) => a.book === b.book && a.chapter === b.chapter && a.verse === b.verse && a.verse_to === b.verse_to;
const lista = () => (S.me.memory ||= []);
export const paraHoje = () => { const h = toISO(todayDate()); return lista().filter(m => m.due <= h).sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box).slice(0, POR_DIA); };
async function grava(m) {
  await api('PUT', '/memory', m);
  const k = lista().findIndex(x => igual(x, m)); if (k < 0) lista().push(m); else lista()[k] = m;
  persist();
}
export async function memoriza(book, chapter, verses) {
  let a = verses[0], b = a; while (verses.includes(b + 1) && b - a < 9) b++; // só versículos seguidos, até 10
  const m = { book, chapter, verse: a, verse_to: b, box: 0, due: toISO(todayDate()) };
  if (lista().some(x => igual(x, m))) return toast('Já está na sua lista. Veja em Eu');
  try { await grava(m); toast('Guardado para memorizar. Fica em Eu'); } catch (e) { fail(e); }
}
export function viewMemoria() {
  setHeader('Memorizar', '#/eu'); setTab('you');
  const l = lista(), hoje = paraHoje();
  const quando = m => { const n = dayDiff(todayDate(), fromISO(m.due)); return n <= 0 ? 'Para hoje' : n === 1 ? 'Volta amanhã' : `Volta em ${n} dias`; };
  $view.innerHTML = `<h1 class="page-title">Memorizar</h1><p class="page-sub">Poucos por dia. O versículo volta em intervalos cada vez maiores, até ficar.</p>
    ${hoje.length ? `<button class="btn primary" id="treina">Treinar ${hoje.length === 1 ? 'um versículo' : `${hoje.length} versículos`}, ${Math.max(1, Math.round(hoje.length * 1.2))} min</button>` : l.length ? '<p class="hl-feito">' + ICON.check + 'Por hoje é só</p>' : ''}
    ${l.length ? `<ul class="decor">${l.slice().sort((a, b) => a.due.localeCompare(b.due)).map(m => `<li><a href="#/biblia/${m.book}/${m.chapter}/${m.verse}"><b>${esc(refDe(m))}</b><span class="etapas" aria-label="Etapa ${m.box} de 6">${VOLTA.map((_, i) => `<i class="${i < m.box ? 'on' : ''}"></i>`).join('')}</span><span class="muted small">${m.box >= 6 ? 'De cor. ' : ''}${quando(m)}</span></a><button class="icon-btn" data-tira="${l.indexOf(m)}" aria-label="Tirar ${esc(refDe(m))} da lista">${ICON.close}</button></li>`).join('')}</ul>` : ''}
    <h2 class="sec">${l.length ? 'Mais versículos' : 'Comece por um destes'}</h2>
    <div class="sug-mem">${SUGESTOES.filter(([b, c, v, t]) => !l.some(m => igual(m, { book: b, chapter: c, verse: v, verse_to: t }))).map(([b, c, v, t], i) => `<button data-sug="${b}.${c}.${v}.${t}"><b>${esc(refDe({ book: b, chapter: c, verse: v, verse_to: t }))}</b><span data-t="${i}">…</span></button>`).join('')}</div>
    <p class="muted small">Na leitura, toque num versículo e escolha Memorizar.</p>`;
  $view.querySelectorAll('[data-sug]').forEach(b => {
    const [bk, c, v, t] = b.dataset.sug.split('.'), vs = faixa({ verse: +v, verse_to: +t });
    verseText(bk, +c, vs).then(x => { b.querySelector('span').textContent = x; }).catch(() => {});
    b.onclick = async () => { await memoriza(bk, +c, vs); viewMemoria(); };
  });
  $view.querySelectorAll('[data-tira]').forEach(b => { b.onclick = async () => {
    const m = l[+b.dataset.tira];
    if (!await ask(`Tirar ${refDe(m)} da sua lista?`, 'Tirar')) return;
    try { await api('POST', '/memory/remove', m); S.me.memory = l.filter(x => x !== m); persist(); viewMemoria(); } catch (e) { fail(e); }
  }; });
  const t = document.getElementById('treina'); if (t) t.onclick = () => treinar(hoje);
}
// some com parte das palavras, sempre as mesmas para o mesmo versículo e etapa
function lacunas(texto, etapa) {
  const parte = [0.3, 0.45, 0.6][Math.min(2, etapa)];
  return texto.split(/(\s+)/).map((p, i) => {
    const w = p.replace(/[^\p{L}]/gu, ''); let h = i * 31 + etapa * 17; for (const c of w) h = (h * 33 + c.charCodeAt(0)) % 997;
    return w.length > 2 && h / 997 < parte ? `<button class="lac" data-w="${esc(p)}" aria-label="Palavra escondida">${'\u2007'.repeat(Math.min(10, p.length))}</button>` : esc(p);
  }).join('');
}
async function treinar(fila) {
  let i = 0, passo = null, bem = 0, texto = '';
  const d = document.createElement('div');
  d.className = 'orar-agora treino'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Memorizar versículos');
  const fecha = () => { d.remove(); removeEventListener('hashchange', fecha); removeEventListener('keydown', tecla); if (location.hash === '#/memorizar') viewMemoria(); };
  const tecla = e => { if (e.key === 'Escape') fecha(); };
  addEventListener('hashchange', fecha); addEventListener('keydown', tecla);
  const draw = async () => {
    const m = fila[i];
    if (!m) { d.innerHTML = `<div class="oa-fim"><h2>${bem === fila.length ? 'Muito bem' : 'Bom treino'}</h2><p>${bem ? `Você lembrou ${bem === 1 ? 'de um versículo' : `de ${bem} versículos`}. ` : ''}${bem < fila.length ? 'O que não veio hoje volta amanhã.' : 'Eles voltam no dia certo.'}</p><button class="btn" data-x>Fechar</button></div>`; d.querySelector('[data-x]').focus(); return; }
    if (passo === null) { passo = m.box === 0 ? 'ler' : m.box < 3 ? 'lacuna' : 'cor'; try { texto = await verseText(m.book, m.chapter, faixa(m)); } catch { toast('O texto não carregou. Verifique a conexão.'); return fecha(); } }
    const T = { ler: ['Leia devagar, em voz alta', `<p class="tr-texto">${esc(texto)}</p>`, '<button class="btn" data-ir="lacuna">Já li duas vezes</button>'],
      lacuna: ['Complete o que sumiu', `<p class="tr-texto">${lacunas(texto, m.box)}</p><p class="tr-dica">Diga a palavra e toque no espaço para conferir.</p>`, '<button class="btn" data-ir="cor">Agora de cor</button><button class="link-btn" data-ir="ler">Ler de novo</button>'],
      cor: ['Diga de cor', `<p class="tr-texto tr-ini">${esc(texto).replace(/(\p{L})\p{L}*/gu, '$1')}</p><p class="tr-dica">Só as primeiras letras, para ajudar.</p>`, '<button class="btn" data-ir="confere">Conferir</button><button class="link-btn" data-ir="ler">Ler de novo</button>'],
      confere: ['Você lembrou?', `<p class="tr-texto">${esc(texto)}</p>`, '<div class="tr-dois"><button class="btn nao" data-fim="0">Ainda não</button><button class="btn" data-fim="1">Lembrei</button></div>'] }[passo];
    d.innerHTML = `<header><span>${i + 1} de ${fila.length}</span><button class="icon-btn" data-x aria-label="Fechar">${ICON.close}</button></header>
      <div class="cd-corpo"><h2>${esc(refDe(m))}</h2><p class="oa-quando">${T[0]}</p>${T[1]}</div><footer>${T[2]}</footer>`;
    d.scrollTop = 0; d.querySelector('footer button').focus({ preventScroll: true });
  };
  d.onclick = async e => {
    const q = s => e.target.closest(s);
    if (q('[data-x]')) return fecha();
    const w = q('.lac'); if (w) { w.outerHTML = `<mark>${esc(w.dataset.w)}</mark>`; return; }
    if (q('[data-ir]')) { passo = q('[data-ir]').dataset.ir; return draw(); }
    const f = q('[data-fim]'); if (!f) return;
    const m = fila[i], sim = f.dataset.fim === '1', box = sim ? Math.min(6, m.box + 1) : Math.max(0, m.box - 1);
    f.disabled = true;
    try { await grava({ ...m, box, due: toISO(addDays(todayDate(), sim ? VOLTA[box - 1] : 1)) }); if (sim) bem++; i++; passo = null; draw(); } catch (x) { f.disabled = false; fail(x); }
  };
  document.body.append(d); draw();
}
