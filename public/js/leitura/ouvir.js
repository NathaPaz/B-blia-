// Ouvir a leitura: a voz do próprio aparelho lê versículo por versículo e a tela acompanha.
import { prefs, savePrefs, toast, verseRef, bookIdx, S, ICON } from '../core.js';

export const temVoz = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const RITMOS = [0.8, 1, 1.2, 1.5];
const ic = d => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${d}</svg>`;
const I = { toca: ic('<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>'), pausa: ic('<path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" fill="currentColor"/>'),
  volta: ic('<path d="M18 5.500v13L9 12zM6.500 5.500v13" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round" stroke-linecap="round"/>'), vai: ic('<path d="M6 5.500v13l9-6.500zM17.500 5.500v13" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round" stroke-linecap="round"/>') };
let t = null, emenda = false; // t: { vs, i, tocando, vez, bar, depois }

function vozes() {
  return new Promise(res => {
    const l = speechSynthesis.getVoices();
    if (l.length) return res(l);
    const fim = () => { clearTimeout(tm); speechSynthesis.removeEventListener?.('voiceschanged', fim); res(speechSynthesis.getVoices()); };
    const tm = setTimeout(fim, 1500); speechSynthesis.addEventListener?.('voiceschanged', fim);
  });
}
const textoDe = el => { const c = el.cloneNode(true); c.querySelectorAll('sup, s').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
export function paraVoz() {
  if (!t) return;
  const a = t; t = null; a.vez++;
  speechSynthesis.cancel(); a.bar.remove(); document.body.classList.remove('ouvindo');
  document.querySelectorAll('.v.falando').forEach(x => x.classList.remove('falando'));
}
addEventListener('hashchange', paraVoz);
addEventListener('pagehide', paraVoz);
function marca() {
  document.querySelectorAll('.v.falando').forEach(x => x.classList.remove('falando'));
  const el = t.vs[t.i]; el.classList.add('falando');
  const r = el.getBoundingClientRect();
  if (r.top < 120 || r.bottom > innerHeight - 230) el.scrollIntoView({ block: r.height > innerHeight * 0.4 ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const { b, c, v } = el.dataset;
  t.bar.querySelector('.tv-ref').textContent = verseRef(b, +c, +v);
  const p = t.bar.querySelector('[data-o=play]'); p.innerHTML = t.tocando ? I.pausa : I.toca; p.setAttribute('aria-label', t.tocando ? 'Pausar' : 'Continuar');
}
function fala() {
  const eu = t, vez = ++eu.vez;
  speechSynthesis.cancel(); marca();
  if (!eu.tocando) return;
  const u = new SpeechSynthesisUtterance(textoDe(eu.vs[eu.i]));
  u.lang = 'pt-BR'; u.rate = prefs.ritmo || 1; if (eu.voz) u.voice = eu.voz;
  u.onend = () => { if (t !== eu || eu.vez !== vez) return; if (eu.i < eu.vs.length - 1) { eu.i++; fala(); } else fim(); };
  u.onerror = e => { if (t !== eu || eu.vez !== vez || e.error === 'interrupted' || e.error === 'canceled') return; eu.tocando = false; marca(); toast('A voz parou. Toque para continuar.'); };
  eu.u = u; // alguns navegadores perdem o aviso de fim se a fala não ficar guardada
  speechSynthesis.speak(u);
}
function fim() {
  const segue = t.depois; paraVoz();
  if (segue) { emenda = true; location.hash = segue; } else toast('Fim da leitura');
}
export async function ouve(raiz, { de = null, depois = null } = {}) {
  if (!temVoz()) return toast('Este navegador não lê em voz alta');
  paraVoz();
  const vs = [...raiz.querySelectorAll('.v')]; if (!vs.length) return;
  const bar = document.createElement('div');
  bar.className = 'toca-voz'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Ouvir a leitura');
  bar.innerHTML = `<div class="tv"><button data-o="ritmo" class="tv-ritmo" aria-label="Velocidade">${String(prefs.ritmo || 1).replace('.', ',')}×</button>
    <button data-o="volta" aria-label="Versículo anterior">${I.volta}</button><button data-o="play" class="tv-play" aria-label="Pausar">${I.pausa}</button><button data-o="vai" aria-label="Próximo versículo">${I.vai}</button>
    <span class="tv-ref"></span><button data-o="fecha" aria-label="Parar de ouvir">${ICON.close}</button></div>`;
  document.body.append(bar); document.body.classList.add('ouvindo');
  t = { vs, i: Math.max(0, de ? vs.indexOf(de) : 0), tocando: true, vez: 0, bar, depois };
  const eu = t;
  bar.onclick = e => {
    const o = e.target.closest('[data-o]')?.dataset.o; if (!o || t !== eu) return;
    if (o === 'fecha') return paraVoz();
    if (o === 'play') { t.tocando = !t.tocando; return fala(); }
    if (o === 'volta') { t.i = Math.max(0, t.i - 1); return fala(); }
    if (o === 'vai') { t.i = Math.min(t.vs.length - 1, t.i + 1); return fala(); }
    if (o === 'ritmo') { prefs.ritmo = RITMOS[(RITMOS.indexOf(prefs.ritmo || 1) + 1) % RITMOS.length]; savePrefs(); e.target.closest('button').textContent = `${String(prefs.ritmo).replace('.', ',')}×`; fala(); }
  };
  marca();
  const l = await vozes();
  if (t !== eu) return;
  const pt = l.filter(v => /^pt/i.test(v.lang));
  if (l.length && !pt.length) { paraVoz(); return toast('Este aparelho não tem voz em português. Dá para instalar nos ajustes do celular.'); }
  eu.voz = pt.find(v => /br/i.test(v.lang) && v.localService) || pt.find(v => /br/i.test(v.lang)) || pt[0] || null;
  fala();
}
// ao terminar um capítulo da Bíblia, o próximo começa sozinho
export function continuaOuvindo(raiz, op) { if (emenda) { emenda = false; ouve(raiz, op); } }
