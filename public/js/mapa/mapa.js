// Mapa da época: o botão, o cartão no começo do capítulo e a abertura. A prévia e o mapa só carregam depois do texto.
import { esc, toast } from '../core.js';
import { INDICE, CAMINHOS } from './indice.js';

const lidos = new Map();
function doIndice(code, c) {
  if (!lidos.has(code)) lidos.set(code, new Map((INDICE[code] || '').split('|').filter(Boolean).map(x => { const m = x.match(/^(\d+)([#:])(.*)$/); return [+m[1], [m[2], m[3]]]; })));
  return lidos.get(code).get(+c);
}
export const temMapa = (code, c) => !!doIndice(code, c);
const ICONE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const lista = caps => esc(caps.map(([k, c]) => `${k}.${c}`).join(' '));

export function mapButton(capitulos) {
  const caps = capitulos.filter(([k, c]) => temMapa(k, c));
  return caps.length ? `<button class="tool-btn mapa-btn" data-mapa="${lista(caps)}" aria-label="Mapa da época">${ICONE}<span>Mapa</span></button>` : '';
}
// Cartão com a prévia do mapa, logo abaixo do título do capítulo
export function mapLine(code, c) {
  const x = doIndice(code, c);
  if (!x) return '';
  let txt;
  if (x[0] === '#') {
    const js = x[1].split(',');
    txt = CAMINHOS[+js[0]] + (js.length > 1 ? ` e mais ${js.length - 1 === 1 ? 'um caminho' : `${js.length - 1} caminhos`}` : '');
  } else {
    const [nomes, mais] = x[1].split('+');
    txt = nomes + (mais ? ` e mais ${mais}` : '');
  }
  const caminho = x[0] === '#';
  return `<button class="mapa-linha" data-mapa="${lista([[code, c]])}" aria-label="Abrir o mapa da época: ${esc(txt)}">
    <span class="ml-mapa" aria-hidden="true"><canvas></canvas></span>
    <span class="ml-pe"><span class="ml-txt"><b>${esc(txt)}</b><span class="ml-t">${caminho ? 'Veja o caminho no mapa' : 'Veja onde fica no mapa'}</span></span><span class="ml-abrir">${ICONE}Abrir mapa</span></span></button>`;
}
export const lerCapitulos = el => el.dataset.mapa.split(' ').map(x => x.split('.')).map(([k, c]) => [k, +c]);

let abrindo = false, estilo = null;
// O desenho das telas do mapa fica num arquivo de estilo à parte, ligado só aqui
function carregaEstilo() {
  return (estilo ||= new Promise((ok, erro) => {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'css/mapa.css' });
    l.onload = ok; l.onerror = () => { l.remove(); estilo = null; erro(new Error('estilo')); };
    document.head.appendChild(l);
  }));
}
export async function openMap(capitulos) {
  if (abrindo) return;
  abrindo = true;
  const aqui = location.hash;
  try {
    const [tela, dados] = await Promise.all([import('./tela.js'), import('./dados.js').then(m => m.carregar()), carregaEstilo()]);
    if (location.hash === aqui) tela.abrir(capitulos, dados);
  } catch (e) {
    console.warn('mapa', e);
    toast('O mapa não carregou. Verifique a conexão e tente de novo.');
  } finally { abrindo = false; }
}

/* ---------- prévias e botão que acompanha a leitura ---------- */
const prontas = new Set();
const refaz = () => prontas.forEach(x => (x.el.isConnected ? x.p.redesenha() : prontas.delete(x)));
new MutationObserver(refaz).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
let espera; addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(refaz, 200); });

// flutua: nos planos a barra do topo rola junto com o texto, então um botão acompanha a leitura
export function ligaMapas(raiz, flutua = false) {
  const cartoes = [...raiz.querySelectorAll('.mapa-linha')];
  if (!cartoes.length || !('IntersectionObserver' in window)) return;
  const monta = new IntersectionObserver(es => es.forEach(async e => {
    if (!e.isIntersecting) return;
    const el = e.target; monta.unobserve(el);
    try {
      const [m, dados] = await Promise.all([import('./previa.js'), import('./dados.js').then(x => x.carregar()), carregaEstilo(), document.fonts?.load('600 14px Literata').catch(() => {})]);
      if (!el.isConnected) return;
      const p = m.previa(el.querySelector('.ml-mapa'), lerCapitulos(el), dados);
      prontas.add({ el, p });
      const ve = new IntersectionObserver(x => { if (x.some(y => y.isIntersecting)) { ve.disconnect(); p.toca(); } }, { threshold: 0.6 });
      ve.observe(el);
    } catch { el.querySelector('.ml-mapa').classList.add('sem-previa'); } // sem conexão: fica o cartão, sem o desenho
  }), { rootMargin: '300px' });
  cartoes.forEach(x => monta.observe(x));
  if (!flutua) return;
  const b = document.createElement('button');
  b.className = 'mapa-flutua'; b.hidden = true; b.innerHTML = `${ICONE}<span>Mapa</span>`;
  b.onclick = () => openMap(lerCapitulos(b));
  raiz.append(b);
  let pede = 0;
  const olha = () => {
    pede = 0;
    if (!b.isConnected) return removeEventListener('scroll', rola);
    const meio = innerHeight * 0.5, topo = h => h.getBoundingClientRect().top;
    const h = [...raiz.querySelectorAll('h2')].filter(x => topo(x) < meio).pop(); // capítulo que está sendo lido
    const cartao = h?.nextElementSibling?.matches('.mapa-linha') ? h.nextElementSibling : null;
    const visto = cartoes.some(x => { const r = x.getBoundingClientRect(); return r.bottom > 90 && r.top < innerHeight - 120; });
    b.hidden = !cartao || visto || raiz.getBoundingClientRect().bottom < meio;
    if (cartao) { b.dataset.mapa = cartao.dataset.mapa; b.setAttribute('aria-label', `Mapa da época, ${lerCapitulos(cartao).map(([, c]) => 'capítulo ' + c)}`); }
  };
  const rola = () => { pede ||= requestAnimationFrame(olha); };
  addEventListener('scroll', rola, { passive: true }); rola();
}
