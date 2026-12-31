// Arrastar para o lado muda de capítulo: o texto acompanha o dedo e uma etiqueta mostra para onde vai.
import { prefs, savePrefs } from './core.js';

const BORDA = 24;   // as beiradas da tela ficam para o gesto de voltar do próprio celular
const PASSA = 72;   // quanto arrastar para virar
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let solta = null, chegada = 0;
// com a página ampliada, arrastar para o lado serve para ver o resto do texto
const ampliada = () => (window.visualViewport?.scale || 1) > 1.03;
window.visualViewport?.addEventListener('resize', () => document.documentElement.classList.toggle('ampliada', ampliada()));

// antes e depois: { href, nome } ou null
export function ligaArrasto(raiz, antes, depois) {
  solta?.abort();
  const fim = solta = new AbortController(), { signal } = fim, aqui = location.hash;
  addEventListener('hashchange', () => { fim.abort(); etiqueta.remove(); }, { signal });
  const texto = raiz.querySelector('.reader');
  const etiqueta = document.createElement('div');
  etiqueta.className = 'vira'; etiqueta.setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.vira').forEach(x => x.remove());
  document.body.append(etiqueta);
  if (chegada && !calmo()) texto.classList.add(chegada > 0 ? 'vem-direita' : 'vem-esquerda');
  chegada = 0;

  let t = null; // toque em andamento
  const move = dx => {
    const alvo = dx < 0 ? depois : antes, a = Math.abs(dx);
    texto.style.transform = `translateX(${alvo ? dx * 0.85 : dx * 0.18}px)`;
    texto.style.opacity = alvo ? 1 - Math.min(0.45, a / 500) : '';
    if (!alvo) { etiqueta.style.opacity = 0; return; }
    etiqueta.textContent = dx < 0 ? `${alvo.nome} ›` : `‹ ${alvo.nome}`;
    etiqueta.classList.toggle('direita', dx < 0);
    etiqueta.classList.toggle('vai', a >= PASSA);
    etiqueta.style.opacity = Math.min(1, a / 48);
  };
  const volta = () => {
    texto.classList.add('solto'); texto.style.transform = ''; texto.style.opacity = ''; etiqueta.style.opacity = 0;
    setTimeout(() => texto.classList.remove('solto'), 240);
  };
  const vira = dir => {
    const alvo = dir > 0 ? depois : antes;
    if (!prefs.arrastou) { prefs.arrastou = true; savePrefs(); }
    texto.classList.add('solto'); texto.style.transform = `translateX(${-dir * 60}vw)`; texto.style.opacity = 0;
    chegada = dir;
    setTimeout(() => { if (location.hash === aqui) location.hash = alvo.href; else chegada = 0; }, calmo() ? 0 : 150);
  };

  raiz.addEventListener('touchstart', e => {
    if (t) { if (t.lado) volta(); t = null; return; } // segundo dedo: é pinça, não arrasto
    const p = e.touches[0];
    if (ampliada() || e.touches.length > 1 || p.clientX < BORDA || p.clientX > innerWidth - BORDA) return;
    if (e.target.closest('.bible-bar') || document.querySelector('.sel-bar, .modal, .mapa-fundo') || String(getSelection())) return;
    texto.classList.remove('vem-direita', 'vem-esquerda', 'solto');
    t = { x: p.clientX, y: p.clientY, dx: 0, hora: e.timeStamp, lado: false };
  }, { signal, passive: true });
  raiz.addEventListener('touchmove', e => {
    if (!t) return;
    const p = e.touches[0], dx = p.clientX - t.x, dy = p.clientY - t.y;
    if (!t.lado) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) * 0.8) { t = null; return; } // está rolando a página
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      t.lado = true; t.x += Math.sign(dx) * 12;
    }
    if (e.cancelable) e.preventDefault();
    t.dx = p.clientX - t.x; move(t.dx);
  }, { signal, passive: false });
  const acaba = e => {
    const g = t; t = null;
    if (!g?.lado) return;
    const dir = g.dx < 0 ? 1 : -1, a = Math.abs(g.dx), rapido = a > 34 && a / (e.timeStamp - g.hora) > 0.3;
    if (e.type === 'touchend' && (dir > 0 ? depois : antes) && (a >= PASSA || rapido)) vira(dir); else volta();
  };
  raiz.addEventListener('touchend', acaba, { signal });
  raiz.addEventListener('touchcancel', acaba, { signal });

  // nas primeiras vezes, o texto dá um passinho para o lado e mostra que dá para arrastar
  if (!prefs.arrastou && (prefs.dicaArrasto || 0) < 3 && depois && matchMedia('(pointer: coarse)').matches && !calmo()) {
    setTimeout(() => {
      if (signal.aborted || t || scrollY > 200 || document.querySelector('.modal, .mapa-fundo, .sel-bar')) return;
      prefs.dicaArrasto = (prefs.dicaArrasto || 0) + 1; savePrefs();
      texto.classList.add('solto'); move(-44);
      setTimeout(() => { if (!t && !signal.aborted) volta(); }, 900);
    }, 1400);
  }
}
