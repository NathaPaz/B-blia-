// Tela do mapa: câmera, gestos, rótulos, caminho passo a passo e painel.
import { esc, verseText, verseRef, bookName, ICON } from '../core.js';
import { px, py, latDe, kmMundo, naPlaca, PLACA, desenhaBase, desenhaJerusalem, aguas, PERTO } from './geo.js';
import { lugaresDe, gruposDe, caminhosDe, montaCaminho, apoioDe, nomeChave, mesmoNome, ehNT, epoca, CERTEZA, TIPOS, HIPOTESES } from './dados.js';

const KMAX = 45000;
const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const largo = () => matchMedia('(min-width: 900px)').matches;
const SETA_E = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FIT = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const sinal = d => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h14${d}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

let M = null; // mapa aberto

/* ---------- abrir e fechar ---------- */
export function abrir(caps, dados) {
  if (M) return;
  const el = document.createElement('div');
  el.className = 'mapa-fundo';
  el.innerHTML = `<div class="mapa" role="dialog" aria-modal="true" aria-label="Mapa da época">
    <header class="mapa-topo">
      <button class="icon-btn" data-m="fechar" aria-label="Fechar o mapa e voltar à leitura">${ICON.close}</button>
      <div class="mapa-tit"><h2>Mapa da época</h2><div id="mapaCap"></div></div>
      <button class="mapa-leg-btn" data-m="legenda">Legenda</button>
    </header>
    <div class="mapa-corpo">
      <div class="mapa-palco" tabindex="0" role="group" aria-label="Mapa. Use as setas para mover, mais e menos para aproximar ou afastar, e Esc para fechar.">
        <canvas aria-hidden="true"></canvas>
        <div class="mapa-marcas"></div>
        <div class="mapa-zoom"><button data-m="mais" aria-label="Aproximar">${sinal('M12 5v14')}</button><button data-m="menos" aria-label="Afastar">${sinal('')}</button><button data-m="tudo" aria-label="Enquadrar tudo">${FIT}</button></div>
        <div class="mapa-pe"><span class="mapa-escala"><i></i><span></span></span><p id="mapaAviso"></p></div>
      </div>
      <section class="mapa-painel" aria-label="Sobre o mapa"></section>
    </div>
    <p class="so-leitor" aria-live="polite" id="mapaVoz"></p>
  </div>`;
  document.body.appendChild(el);
  const q = s => el.querySelector(s);
  M = {
    el, dados, caps, foco: document.activeElement, palco: q('.mapa-palco'), cv: q('canvas'), marcas: q('.mapa-marcas'), painel: q('.mapa-painel'),
    cam: { x: 0, y: 0, k: 30 }, w: 0, h: 0, baixo: 0, aberto: true, limpa: [], marca: new Map(), larguras: new Map(), alvos: [], passo: -1, traco: 1,
  };
  M.ctx = M.cv.getContext('2d'); M.fundo = document.createElement('canvas'); M.fctx = M.fundo.getContext('2d');
  const on = (alvo, ev, f, o) => { alvo.addEventListener(ev, f, o); const m = M; m.limpa.push(() => alvo.removeEventListener(ev, f, o)); };

  // o resto da página fica fora do alcance do teclado e do leitor de tela
  const outros = [...document.body.children].filter(x => x !== el && x.id !== 'toast' && x.tagName !== 'SCRIPT' && !x.inert);
  outros.forEach(x => (x.inert = true));
  document.documentElement.classList.add('com-mapa');
  M.limpa.push(() => { outros.forEach(x => (x.inert = false)); document.documentElement.classList.remove('com-mapa'); });

  // Voltar do celular fecha o mapa: uma entrada extra no histórico, com o mesmo endereço
  history.pushState({ mapa: 1 }, '');
  on(window, 'popstate', () => fechar(true));
  on(window, 'hashchange', () => fechar(true));
  on(el, 'click', clique);
  on(el, 'keydown', tecla);
  on(el, 'change', e => { if (e.target.id === 'mapaSel') { usa(e.target.value === 'tudo' ? M.caps : [M.caps[+e.target.value]]); } });
  gestos(on);
  M.ro = new ResizeObserver(medir); M.ro.observe(M.palco); M.ro.observe(M.painel);
  const ro = M.ro; M.limpa.push(() => ro.disconnect());
  const tema = new MutationObserver(() => { cores(); M.base = null; pede(); });
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); M.limpa.push(() => tema.disconnect());
  cores();
  document.fonts?.load('600 14px Literata').then(() => document.fonts.load('italic 500 13px Literata')).then(() => { if (M) { M.larguras.clear(); pede(); } }).catch(() => {});

  const misto = new Set(caps.map(([k]) => epoca(k))).size > 1;
  usa(misto ? [caps[0]] : caps);
  q('[data-m=fechar]').focus({ preventScroll: true });
}
function fechar(doHistorico) {
  if (!M) return;
  const m = M; M = null;
  m.limpa.forEach(f => f()); cancelAnimationFrame(m.raf); clearTimeout(m.nitido);
  m.el.remove();
  if (!doHistorico && history.state?.mapa) history.back();
  if (m.foco?.isConnected) m.foco.focus({ preventScroll: true });
}
function irAoVersiculo(code, c, v) {
  const el = document.getElementById(`v-${code}-${c}-${v}`);
  if (!el) { location.replace(`#/biblia/${code}/${c}/${v}`); return; } // troca a entrada do mapa pela leitura; o hashchange fecha
  addEventListener('popstate', () => setTimeout(() => {
    el.scrollIntoView({ block: 'center' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 2400);
  }, 80), { once: true });
  fechar();
}

/* ---------- conteúdo ---------- */
const mesmo = (r, caps) => caps.some(([k, c]) => r[0] === k && r[1] === c);
function nomeCaps(caps) {
  const g = [];
  for (const [k, c] of caps) { const u = g[g.length - 1]; if (u && u[0] === k && u[2] === c - 1) u[2] = c; else g.push([k, c, c]); }
  return g.map(([k, a, b]) => `${bookName(k)} ${a}${b > a ? ` a ${b}` : ''}`).join(', ');
}
function usa(caps) {
  M.uso = caps; M.nt = ehNT(caps);
  M.lugares = lugaresDe(caps, M.dados);
  M.caminhos = caminhosDe(caps, M.dados);
  const cab = M.el.querySelector('#mapaCap');
  const val = caps === M.caps ? 'tudo' : M.caps.indexOf(caps[0]);
  if (M.caps.length > 1) cab.innerHTML = `<select id="mapaSel" aria-label="Capítulo mostrado no mapa"><option value="tudo">${esc(nomeCaps(M.caps))}</option>${M.caps.map((c, i) => `<option value="${i}">${esc(nomeCaps([c]))}</option>`).join('')}</select>`;
  else cab.innerHTML = `<span>${esc(nomeCaps(caps))}</span>`;
  if (M.caps.length > 1) cab.firstChild.value = String(val);
  M.aguas = aguas(M.dados.base, M.nt);
  M.escopo = 'tudo';
  escolheCaminho(M.caminhos[0] || null, true);
}
function escolheCaminho(j, primeiro) {
  M.j = j && montaCaminho(j, M.dados.base);
  M.passo = -1; M.lugar = null; M.traco = 1;
  // o que a jornada já mostra não vira segundo ponto
  const ps = M.j ? M.j.ps.filter(p => mesmo(p.ref, M.uso)) : [];
  const repetido = l => M.j && M.j.ps.some(p => (p.ll || p.hip) && (p.id === l.id || (mesmoNome(p.nome, l.nome) && (ps.includes(p) || l.certeza === 0))));
  M.grupos = gruposDe(M.lugares);
  for (const g of M.grupos) g.noCaminho = g.itens.length > 0 && g.itens.every(repetido);
  for (const l of M.lugares) l.parada = M.j ? M.j.ps.find(p => mesmoNome(p.nome, l.nome) && !p.id && mesmo(p.ref, M.uso)) : null;
  const citados = new Set();
  M.lugares.forEach(l => { citados.add(l.id); citados.add(nomeChave(l.nome)); });
  M.j?.ps.forEach(p => { if (p.id) citados.add(p.id); citados.add(nomeChave(p.nome)); });
  M.apoio = apoioDe(M.uso, M.dados, citados);
  M.marcas.textContent = ''; M.marca.clear();
  M.vista = M.j ? 'caminho' : 'lugares';
  M.aberto = true;
  painel();
  medir();
  enquadra(primeiro ? 0 : 700, 'cap');
}
const doCap = p => mesmo(p.ref, M.uso);
function origem() { // parada de onde se sai para chegar à primeira do capítulo
  const s = M.j.segs.find(x => doCap(M.j.ps[x.ate]) && !doCap(M.j.ps[x.de]));
  return s ? s.de : -1;
}
const visiveis = () => (M.j ? M.j.ps.filter(p => M.escopo === 'tudo' || doCap(p) || p.i === M.org) : []);
const passos = () => (M.escopo === 'tudo' ? M.j.ps : M.j.ps.filter(doCap));

/* ---------- câmera ---------- */
const livre = () => {
  const l = largo(), t = 14, b = (l ? 0 : Math.min(M.baixo, M.h * 0.62)) + 14;
  return { l: 16, r: 62, t, b: Math.min(b + 34, M.h - 90) };
};
const minK = () => { const f = livre(); return Math.min((M.w - 24) / (PLACA.x1 - PLACA.x0), Math.max(60, M.h - f.t - f.b) / (PLACA.y1 - PLACA.y0) * 1.6); };
function prende(c) {
  c.k = lim(c.k, minK(), KMAX);
  // não deixa a prancha fugir da parte livre da tela
  const f = livre(), cx = c.x + ((f.l + M.w - f.r) / 2 - M.w / 2) / c.k, cy = c.y + ((f.t + M.h - f.b) / 2 - M.h / 2) / c.k;
  c.x += lim(cx, PLACA.x0, PLACA.x1) - cx; c.y += lim(cy, PLACA.y0, PLACA.y1) - cy;
  return c;
}
function camPara(pts, { vao = 1, kmax = KMAX } = {}) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const f = livre(), W = Math.max(80, M.w - f.l - f.r), H = Math.max(80, M.h - f.t - f.b);
  const mx = Math.min(56, W * 0.16), my = Math.min(40, H * 0.14);
  const k = Math.min(kmax, (W - 2 * mx) / Math.max(x1 - x0, vao * 0.8), (H - 2 * my) / Math.max(y1 - y0, vao * 0.8));
  return prende({ k, x: (x0 + x1) / 2 - ((f.l + M.w - f.r) / 2 - M.w / 2) / k, y: (y0 + y1) / 2 - ((f.t + M.h - f.b) / 2 - M.h / 2) / k });
}
function voa(faz, ms = 750) {
  M.alvo = faz; // se o painel mudar de tamanho, refaz a conta
  const b = faz();
  if (!M.w) return;
  if (!ms || calmo()) { M.cam = b; M.voo = null; return pede(); }
  const a = { ...M.cam };
  // viagens longas afastam um pouco no meio do caminho, para não perder a noção do lugar
  const d = Math.hypot(a.x - b.x, a.y - b.y), kv = Math.min(M.w, M.h) / Math.max(d * 1.25, 1e-9), sobe = Math.max(0, Math.log(Math.min(a.k, b.k) / kv));
  M.voo = { a, b, t0: performance.now(), ms: ms + Math.min(700, sobe * 260), sobe }; pede();
}
function passoVoo(t) {
  const v = M.voo; if (!v) return;
  const u = lim((t - v.t0) / v.ms, 0, 1), e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
  const { a, b } = v;
  M.cam.k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e - Math.sin(Math.PI * e) * v.sobe);
  M.cam.x = a.x + (b.x - a.x) * e; M.cam.y = a.y + (b.y - a.y) * e;
  if (u >= 1) { M.cam = { ...b }; M.voo = null; }
}
const vaoPara = pts => { // quanto mostrar em volta: de perto só quando tudo é de Jerusalém
  const j = pts.every(([x, y]) => Math.hypot(x - px(35.237), y - py(31.776)) < 0.03);
  return j && pts.length > 1 ? 0.017 : 0.2;
};
function pontos(qual) {
  const L = [];
  if (M.j) {
    const ps = qual === 'cap' ? M.j.ps.filter(p => doCap(p) || p.i === M.org) : visiveis();
    ps.forEach(p => { if (p.ll) { L.push([p.x, p.y]); if (p.raio && p.raio < 60) { const r = kmMundo(p.raio, p.ll[0]) * 0.7; L.push([p.x - r, p.y - r], [p.x + r, p.y + r]); } } });
    M.j.segs.forEach(s => { if (s.plano && qual === 'cap' && !doCap(M.j.ps[s.ate])) return; if (qual !== 'cap' ? ps.includes(M.j.ps[s.ate]) : doCap(M.j.ps[s.ate])) s.pts.forEach(p => L.push(p)); });
    if (M.j.id === 'exodo-sinai') HIPOTESES.mar.forEach(h => L.push([px(h[2]), py(h[1])]));
  }
  if (!L.length && M.j) { // capítulo cuja parada não tem lugar conhecido: mostra de onde veio e para onde vai
    const i = M.j.ps.findIndex(doCap), firme = p => p.ll && p.tipo !== 'planejou';
    [M.j.ps.slice(0, i).reverse().find(firme), M.j.ps.slice(i).find(firme)].forEach(p => p && L.push([p.x, p.y]));
  }
  if (!L.length || qual === 'tudo') M.grupos.forEach(g => { if (!g.interno) L.push([g.x, g.y]); });
  if (!L.length || qual === 'tudo') M.lugares.forEach(l => { if (l.agua && !l.fora) { const a = M.aguas.find(q => q.ids.includes(l.id)); if (a) L.push(a.pts[0]); } });
  return L.length ? L : [[px(35.2), py(31.8)]];
}
function enquadra(ms, qual) {
  M.org = M.j ? origem() : -1;
  voa(() => {
    const L = pontos(qual);
    // só lugares de dentro de Jerusalém: abre já de perto
    const dentro = !M.j && M.grupos.every(g => g.jerusalem || g.interno) && M.grupos.some(g => g.interno) && !M.lugares.some(l => l.agua);
    if (dentro) return camPara(M.grupos.map(g => [g.x, g.y]), { vao: 0.014 });
    return camPara(L, { vao: M.j ? vaoPara(L) : L.length > 1 ? 0.3 : 1.3 });
  }, ms);
}

/* ---------- medidas e desenho ---------- */
function medir() {
  if (!M) return;
  const r = M.palco.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  const mudou = Math.abs(r.width - M.w) > 0.5 || Math.abs(r.height - M.h) > 0.5;
  const baixo = largo() ? 0 : M.painel.offsetHeight, mb = Math.abs(baixo - M.baixo) > 1;
  M.w = r.width; M.h = r.height; M.baixo = baixo; M.dpr = dpr;
  if (mudou) { M.cv.width = Math.round(M.w * dpr); M.cv.height = Math.round(M.h * dpr); M.base = null; }
  M.palco.style.setProperty('--baixo', baixo + 'px');
  if ((mudou || mb) && M.alvo) { if (M.voo) { const v = M.voo; v.b = M.alvo(); } else if (mudou && !M.jaDesenhou) { M.cam = M.alvo(); } else voa(M.alvo, 260); }
  pede();
}
function cores() {
  const s = getComputedStyle(M.el.firstElementChild), v = n => s.getPropertyValue('--m-' + n).trim();
  M.cor = { ondas: [v('onda3'), v('onda2'), v('onda1')] };
  for (const n of ['fundo', 'agua', 'terra', 'costa', 'rio', 'grade', 'moldura', 'rota', 'planejado', 'mancha', 'nomeagua', 'apoio', 'monte', 'vale', 'cidade', 'muro', 'templo', 'esquema']) M.cor[n] = v(n);
}
const pede = () => { if (M && !M.raf) M.raf = requestAnimationFrame(quadro); };
const S = (x, y) => [(x - M.cam.x) * M.cam.k + M.w / 2, (y - M.cam.y) * M.cam.k + M.h / 2];

// A base é cara de desenhar: fica guardada com uma sobra em volta e é só deslocada durante o gesto
const SOBRA = 0.22;
function base(ctx) {
  const { cam, w, h } = M, B = M.base, e = B ? cam.k / B.k : 0;
  const bw = w * (1 + 2 * SOBRA), bh = h * (1 + 2 * SOBRA);
  const cobre = B && Math.abs((cam.x - B.x) * cam.k) <= (bw * e - w) / 2 + 1 && Math.abs((cam.y - B.y) * cam.k) <= (bh * e - h) / 2 + 1;
  const parado = !M.voo && !M.dedos?.size;
  if (!B || e > 1.8 || (!cobre && (parado || e > 0.75 || !B)) || (e < 0.5) || (parado && (e !== 1) && M.querNitido)) {
    const d = Math.min(2, M.dpr);
    if (M.fundo.width !== Math.round(bw * d) || M.fundo.height !== Math.round(bh * d)) { M.fundo.width = Math.round(bw * d); M.fundo.height = Math.round(bh * d); }
    desenhaBase(M.fctx, M.dados.base, cam, bw, bh, d, M.cor);
    M.base = { ...cam }; M.querNitido = false;
  } else if (e !== 1) { clearTimeout(M.nitido); M.nitido = setTimeout(() => { if (M) { M.querNitido = true; pede(); } }, 140); }
  const b = M.base, f = cam.k / b.k;
  ctx.fillStyle = M.cor.fundo; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(M.fundo, (b.x - cam.x) * cam.k + w / 2 - (bw * f) / 2, (b.y - cam.y) * cam.k + h / 2 - (bh * f) / 2, bw * f, bh * f);
}
function quadro(t) {
  M.raf = 0;
  if (!M.w) return;
  passoVoo(t);
  if (M.inercia) {
    const i = M.inercia; M.cam.x -= i.vx / M.cam.k; M.cam.y -= i.vy / M.cam.k; prende(M.cam);
    i.vx *= 0.93; i.vy *= 0.93; if (Math.hypot(i.vx, i.vy) < 0.3) M.inercia = null;
  }
  if (M.anima) { M.traco = lim((t - M.anima.t0) / M.anima.ms, 0, 1); if (M.traco >= 1) M.anima = null; }
  const c = M.ctx; c.setTransform(M.dpr, 0, 0, M.dpr, 0, 0);
  base(c);
  manchas(c);
  const rotulosJ = desenhaJerusalem(c, S, M.cam.k, M.cor, M.nt, M.w, M.h);
  if (M.j) rota(c);
  arruma(c, rotulosJ);
  escala();
  M.jaDesenhou = true;
  if (M.voo || M.inercia || M.anima) pede();
}
const atual = () => (M.passo >= 0 ? M.j.ps[M.passo] : null);
function forca(p) { // quanto cada parada aparece: 1 forte, 0 apagada
  const a = atual();
  if (a) return p.i === a.i ? 1 : p.i < a.i && (M.escopo === 'tudo' ? p.i >= Math.min(primeira(), a.i) : true) ? 0.75 : 0.25;
  return doCap(p) ? 1 : 0.25;
}
const primeira = () => { const p = M.j.ps.find(doCap); return p ? p.i : 0; };
function manchas(c) {
  const pinta = (la, x, y, km, f) => {
    const [X, Y] = S(x, y), r = kmMundo(km, la) * M.cam.k;
    if (r < 6 || X + r < 0 || X - r > M.w || Y + r < 0 || Y - r > M.h) return;
    const g = c.createRadialGradient(X, Y, r * 0.35, X, Y, r);
    g.addColorStop(0, M.cor.mancha); g.addColorStop(1, 'transparent');
    c.globalAlpha = f; c.fillStyle = g; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill(); c.globalAlpha = 1;
  };
  for (const p of visiveis()) if (p.ll && p.raio) pinta(p.ll[0], p.x, p.y, p.raio, 0.35 + forca(p) * 0.65);
}
function rota(c) {
  const vis = new Set(visiveis().map(p => p.i)), a = atual();
  M.traco2 = [];
  const fila = M.j.segs.filter(s => vis.has(s.ate) && vis.has(s.de)).map(s => {
    const p = M.j.ps[s.ate];
    let f = forca(p);
    if (!a && !doCap(p)) f = 0.25;
    return { s, f, parte: a && a.i === s.ate ? M.traco : 1 };
  }).sort((x, y) => x.f - y.f);
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const { s, f, parte } of fila) {
    let l = s.pts.map(p => S(p[0], p[1]));
    const x0 = Math.min(...l.map(p => p[0])), x1 = Math.max(...l.map(p => p[0])), y0 = Math.min(...l.map(p => p[1])), y1 = Math.max(...l.map(p => p[1]));
    if (x1 < -20 || x0 > M.w + 20 || y1 < -20 || y0 > M.h + 20) continue;
    if (s.lado) { // caminhos de ida e volta pelo mesmo lugar correm lado a lado
      const d = 3.6 * s.lado;
      l = l.map((p, i) => { const q = l[Math.max(0, i - 1)], r = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [p[0] - ((r[1] - q[1]) / n) * d, p[1] + ((r[0] - q[0]) / n) * d]; });
    }
    // corta no ponto da animação
    const comp = [0]; for (let i = 1; i < l.length; i++) comp.push(comp[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const total = comp[comp.length - 1], ate = total * parte;
    const em = d => { let i = 1; while (i < l.length - 1 && comp[i] < d) i++; const u = (d - comp[i - 1]) / (comp[i] - comp[i - 1] || 1); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * u, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * u, Math.atan2(l[i][1] - l[i - 1][1], l[i][0] - l[i - 1][0])]; };
    if (ate < 1) continue;
    const via = l.filter((_, i) => comp[i] < ate), fim = em(ate);
    const traca = () => { c.beginPath(); via.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.lineTo(fim[0], fim[1]); c.stroke(); };
    c.globalAlpha = f < 0.5 ? 0.42 : 1;
    const larg = f >= 1 ? 3.6 : f > 0.5 ? 3 : 2;
    if (f > 0.5) { c.strokeStyle = M.cor.terra; c.lineWidth = larg + 3; c.setLineDash([]); c.globalAlpha = 0.75; traca(); c.globalAlpha = 1; }
    c.strokeStyle = s.plano ? M.cor.planejado : M.cor.rota; c.lineWidth = s.plano ? 2.4 : larg;
    c.setLineDash(s.plano ? [1, 6.5] : s.mar ? [larg * 2.3, larg * 1.9] : []); traca(); c.setLineDash([]);
    // setas de direção
    const tam = f > 0.5 ? 6.2 : 4.6, livreDe = 16;
    if (total > 46 && !(parte < 1)) for (let n = Math.max(1, Math.round(total / 170)), i = 0; i < n; i++) {
      const d = livreDe + ((total - 2 * livreDe) * (i + 0.55)) / n, [x, y, g] = em(d);
      const [x2, y2] = em(Math.max(0, d - 5)), ang = Math.atan2(y - y2, x - x2) || g;
      c.save(); c.translate(x, y); c.rotate(ang); c.beginPath(); c.moveTo(tam, 0); c.lineTo(-tam * 0.8, -tam * 0.85); c.lineTo(-tam * 0.35, 0); c.lineTo(-tam * 0.8, tam * 0.85); c.closePath();
      c.lineWidth = 2.4; c.strokeStyle = M.cor.terra; c.stroke(); c.fillStyle = c.strokeStyle = s.plano ? M.cor.planejado : M.cor.rota; c.fill(); c.restore();
    }
    if (parte < 1) { c.fillStyle = M.cor.rota; c.beginPath(); c.arc(fim[0], fim[1], 5, 0, 7); c.fill(); }
    if (f > 0.5) for (let d = 10; d < total; d += 13) { const p = em(d); M.traco2.push(p[0], p[1]); }
    c.globalAlpha = 1;
  }
}

/* ---------- marcas e rótulos, sem um por cima do outro ---------- */
function mede(txt, fonte) {
  const ch = fonte + txt; let v = M.larguras.get(ch);
  if (v === undefined) { M.ctx.font = fonte; v = M.ctx.measureText(txt).width; M.larguras.set(ch, v); }
  return v;
}
function quebra(txt, max = 19) {
  if (txt.length <= max) return [txt];
  const l = ['']; for (const p of txt.split(' ')) { const u = l[l.length - 1]; if (u && (u + ' ' + p).length > max) l.push(p); else l[l.length - 1] = u ? u + ' ' + p : p; }
  return l;
}
function numeros(l) {
  const s = [...new Set(l)].sort((a, b) => a - b), o = [];
  for (const n of s) { const u = o[o.length - 1]; if (u && u[1] === n - 1) u[1] = n; else o.push([n, n]); }
  if (o.length > 3) return `${s[0]} … ${s[s.length - 1]}`;
  return o.map(([a, b]) => (a === b ? a : b === a + 1 ? `${a} · ${b}` : `${a} a ${b}`)).join(' · ');
}
function marca(chave, classe, aria) {
  let m = M.marca.get(chave);
  if (!m) {
    const el = document.createElement('button');
    el.type = 'button'; el.dataset.k = chave;
    el.innerHTML = '<span class="pt"></span><span class="rt"></span>';
    M.marcas.appendChild(el);
    m = { el, pt: el.firstChild, rt: el.lastChild }; M.marca.set(chave, m);
  }
  if (m.classe !== classe) { m.classe = classe; el_(m).className = 'mk ' + classe; }
  if (m.aria !== aria) { m.aria = aria; m.el.setAttribute('aria-label', aria); }
  m.vivo = M.volta;
  return m;
}
const el_ = m => m.el;
const F = { parada: '600 14px Literata, Georgia, serif', lugar: '600 13.5px Literata, Georgia, serif', fraca: '500 12.5px Literata, Georgia, serif', regiao: '500 13px "IBM Plex Sans", sans-serif', apoio: '400 12px "IBM Plex Sans", sans-serif', alt: '500 12px "IBM Plex Sans", sans-serif' };
function arruma(c, rotulosJ) {
  M.volta = (M.volta || 0) + 1;
  const { w, h } = M, k = M.cam.k, chao = h - (largo() ? 0 : M.baixo), ocupado = [], alvos = [];
  const zoom = M.palco.querySelector('.mapa-zoom');
  ocupado.push([w - zoom.offsetWidth - 14, 0, w, zoom.offsetHeight + 16]);
  ocupado.push([0, chao - 58, Math.min(w * 0.72, 270), chao]);
  const bate = (r, folga = 0) => ocupado.some(o => r[0] < o[2] + folga && r[2] > o[0] - folga && r[1] < o[3] + folga && r[3] > o[1] - folga);
  const noPonto = g => (M.j && g.noCaminho ? visiveis().find(p => p.ll && Math.abs(p.x - g.x) + Math.abs(p.y - g.y) < 0.002) : null);
  const naTela = ([x, y], f = 30) => x > -f && x < w + f && y > -f && y < h + f;
  const itens = [];

  /* paradas: as que ficam coladas nesta escala dividem a mesma marca */
  const a = atual();
  if (M.j) {
    const ordem = visiveis().filter(p => p.ll).sort((p, q) => (q === a) - (p === a) || (p.tipo === 'planejou') - (q.tipo === 'planejou') || doCap(q) - doCap(p) || p.i - q.i), nos = [];
    for (const p of ordem) {
      const s = S(p.x, p.y), junto = nos.find(n => Math.hypot(n.s[0] - s[0], n.s[1] - s[1]) < (n.plano || p.tipo === 'planejou' ? 14 : 23));
      if (junto) { junto.ps.push(p); continue; }
      nos.push({ s, ps: [p], plano: p.tipo === 'planejou' });
    }
    for (const n of nos) {
      if (!naTela(n.s)) continue;
      const p = n.ps[0], f = forca(p), rot = p === a ? n.ps.filter(q => q.x === p.x && q.y === p.y && forca(q) > 0.5) : n.ps.filter(q => q.tipo === p.tipo || q.tipo !== 'planejou').filter(q => forca(q) >= Math.min(f, 0.75)), nomes = [...new Set(rot.map(q => q.nome))];
      const rumo = p.tipo === 'planejou';
      const txt = rumo && p.raio === 0 ? `Rumo a ${p.nome}` : nomes.length > 2 ? `${nomes[0]} e mais ${nomes.length - 1}` : nomes.join(' e ');
      const num = numeros(rot.map(q => q.n)), cert = ['reg', 'c1', 'c2', 'c3', 'c4'][p.certeza];
      const classe = `parada ${cert}${f < 0.5 ? ' fraca' : ''}${p === a || (M.lugar && noPonto(M.lugar) === p) ? ' atual' : ''}${rumo ? ' plano' : ''}${p.tipo === 'passou' ? ' passou' : ''}`;
      const m = marca('p' + p.i, classe, `Parada ${num}: ${txt}. ${CERTEZA[p.certeza]}`);
      const tn = num + (p.certeza >= 3 && !rumo ? '?' : ''); if (m.tn !== tn) { m.tn = tn; m.pt.textContent = tn; }
      const lw = Math.max(f < 0.5 ? 19 : 25, mede(tn, '600 13px "IBM Plex Sans", sans-serif') + 12), lh = f < 0.5 ? 19 : 25;
      itens.push({ m, s: n.s, txt, rw: lw / 2 + 1, rh: lh / 2 + 1, fonte: f < 0.5 ? F.fraca : F.parada, alt: 17, prio: p === a ? 0 : f >= 1 ? 1 : f > 0.5 ? 2 : 6 });
      ocupado.push([n.s[0] - lw / 2 - 1, n.s[1] - lh / 2 - 1, n.s[0] + lw / 2 + 1, n.s[1] + lh / 2 + 1]);
      alvos.push({ s: n.s, r: 25, faz: () => tocaParada(f < 0.5 ? n.ps : rot) });
    }
  }
  /* lugares do capítulo */
  // capítulo com muitos lugares (como Josué 15): de longe, só os principais de cada canto
  const perto = k > PERTO * 0.8, pontos = [], muitos = M.grupos.length > 25; let ocultos = 0;
  for (const g of M.grupos) {
    if (g.noCaminho && !(M.lugar === g && !noPonto(g))) continue;
    if ((g.interno && !perto) || (g.jerusalem && M.j && k > PERTO && M.lugar !== g)) continue;
    const s = S(g.x, g.y);
    if (!naTela(s, g.regiao ? 60 : 30)) continue;
    const sel = M.lugar === g;
    if (g.regiao) { itens.push({ g, s, regiao: true, prio: sel ? 0.5 : 4 - Math.min(1, g.peso / 20) }); continue; }
    if (!sel && ocupado.slice(2).some(o => s[0] > o[0] - 4 && s[0] < o[2] + 4 && s[1] > o[1] - 4 && s[1] < o[3] + 4) && M.j) continue;
    if (muitos && !sel && pontos.some(o => Math.hypot((o[0] + o[2]) / 2 - s[0], (o[1] + o[3]) / 2 - s[1]) < 15)) { ocultos++; continue; }
    const m = marca('l' + M.grupos.indexOf(g), `lugar c${g.certeza || 1}${sel ? ' atual' : ''}${M.j ? ' com-rota' : ''}${g.tipo === 'monte' ? ' monte' : g.tipo === 'ilha' ? ' ilha' : ''}`, `${g.nome}. ${CERTEZA[g.certeza || 1]}`);
    const tn = g.certeza === 3 ? '?' : ''; if (m.tn !== tn) { m.tn = tn; m.pt.textContent = tn; }
    const r = g.certeza === 3 ? 8.5 : 6;
    itens.push({ m, s, txt: g.nome, rw: r, rh: r, fonte: F.lugar, alt: 16, prio: sel ? 0.5 : (M.j ? 3 : 1) + (g.certeza === 3 ? 0.3 : 0) - Math.min(0.9, g.peso / 30) });
    pontos.push([s[0] - r, s[1] - r, s[0] + r, s[1] + r]);
    alvos.push({ s, r: 22, faz: () => abreLugar(g) });
  }
  ocupado.push(...pontos);
  /* propostas diferentes para o mesmo lugar, em cinza */
  for (const q of propostas()) {
    const s = S(q.x, q.y); if (!naTela(s) || (!q.de && itens.some(i => i.txt && Math.hypot(i.s[0] - s[0], i.s[1] - s[1]) < 18))) continue;
    if (q.de) { const d = S(q.de[0], q.de[1]); c.strokeStyle = M.cor.planejado; c.lineWidth = 1.2; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(...d); c.lineTo(...s); c.stroke(); c.setLineDash([]); }
    const m = marca('a' + q.nome + q.x.toFixed(3), 'alt', `Outra proposta: ${q.nome}`);
    if (m.tn !== '?') { m.tn = '?'; m.pt.textContent = '?'; }
    itens.push({ m, s, txt: q.nome, rw: 8, rh: 8, fonte: F.alt, alt: 15, prio: q.prio });
    ocupado.push([s[0] - 8, s[1] - 8, s[0] + 8, s[1] + 8]);
  }

  /* rótulos na ordem de importância; cada um tenta oito lados e foge do traçado */
  itens.sort((x, y) => x.prio - y.prio);
  const cruza = r => { let n = 0; const T = M.traco2 || []; if (M.j) for (let i = 0; i < T.length; i += 2) if (T[i] > r[0] && T[i] < r[2] && T[i + 1] > r[1] && T[i + 1] < r[3]) n++; return n; };
  for (const it of itens) {
    const [x, y] = it.s;
    if (it.regiao) { rotuloRegiao(it, ocupado, bate, alvos, chao); continue; }
    const linhas = quebra(it.txt), lw = Math.max(...linhas.map(l => mede(l, it.fonte))) + 3, lh = linhas.length * it.alt, dx = it.rw + 4, dy = it.rh + 2;
    const cand = [[dx, -lh / 2], [-dx - lw, -lh / 2], [-lw / 2, dy], [-lw / 2, -dy - lh], [dx - 3, -dy - lh + 5], [dx - 3, dy - 5], [-dx - lw + 3, -dy - lh + 5], [-dx - lw + 3, dy - 5]];
    let melhor = null, nota = 1e9;
    cand.forEach(([a1, b1], i) => {
      const r = [x + a1, y + b1, x + a1 + lw, y + b1 + lh];
      if (r[0] < 4 || r[2] > w - 4 || r[1] < 2 || r[3] > chao - 2 || bate(r, 1)) return;
      const n = cruza(r) * 3 + i * 0.6; if (n < nota) { nota = n; melhor = [a1, b1, r]; }
    });
    // sem espaço ao lado: afasta o nome e liga por um fio
    if (!melhor && it.prio <= 2 && !(muitos && !M.j)) for (const d of [16, 30, 44]) {
      for (const [ux, uy] of [[1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [0, 1], [0, -1]]) {
        const ax = x + ux * (it.rw + d), ay = y + uy * (it.rh + d), X = ux > 0.1 ? ax : ux < -0.1 ? ax - lw : ax - lw / 2, Y = uy > 0.1 ? ay : uy < -0.1 ? ay - lh : ay - lh / 2, r = [X, Y, X + lw, Y + lh];
        if (r[0] < 4 || r[2] > w - 4 || r[1] < 2 || r[3] > chao - 2 || bate(r, 1)) continue;
        const n = cruza(r); if (n < nota) { nota = n; melhor = [X - x, Y - y, r, ax, ay]; }
      }
      if (melhor) { c.strokeStyle = M.cor.esquema; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(melhor[3], melhor[4]); c.stroke(); break; }
    }
    const { m } = it;
    const tr = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (m.tr !== tr) { m.tr = tr; m.el.style.transform = tr; }
    if (melhor) {
      const ht = linhas.map(esc).join('<br>'); if (m.ht !== ht) { m.ht = ht; m.rt.innerHTML = ht; }
      const al = it.s[0] + melhor[0] < x - lw * 0.7 ? 'right' : Math.abs(melhor[0] + lw / 2) < 1 ? 'center' : 'left';
      const st = `${melhor[0].toFixed(1)},${melhor[1].toFixed(1)},${al}`;
      if (m.st !== st) { m.st = st; m.rt.style.transform = `translate(${melhor[0].toFixed(1)}px,${melhor[1].toFixed(1)}px)`; m.rt.style.width = lw + 'px'; m.rt.style.textAlign = al; }
      ocupado.push(melhor[2]);
      const alvo = alvos.find(q => q.s === it.s); if (alvo) alvo.rt = melhor[2];
    }
    if (m.mostra !== !!melhor) { m.mostra = !!melhor; m.rt.hidden = !melhor; }
  }
  for (const [ch, m] of M.marca) if (m.vivo !== M.volta) { m.el.remove(); M.marca.delete(ch); }

  /* nomes desenhados no canvas: esquema de Jerusalém, águas, cidades de apoio */
  for (const r of rotulosJ) {
    if ([...M.grupos, ...(M.j ? M.j.ps : [])].some(g => g.x !== undefined && (g.nome || '').includes(r.nome) && Math.hypot(g.x - r.p[0], g.y - r.p[1]) < 0.01)) continue;
    const s = S(...r.p); textoGirado(c, r.nome, s, r.ang, 'italic 500 12px Literata, Georgia, serif', M.cor.esquema, r.al, bate, ocupado);
  }
  aviso(rotulosJ.length > 0, ocultos);
  nomesAguas(c, bate, ocupado, alvos, chao);
  let postos = 0;
  const maxApoio = w > 700 ? 9 : 6, distAp = [];
  if (k > 5) for (const p of M.apoio) {
    if (postos >= maxApoio) break;
    const s = S(p.x, p.y); if (!naTela(s, -8) || s[1] > chao - 8) continue;
    if (distAp.some(q => Math.hypot(q[0] - s[0], q[1] - s[1]) < 70)) continue;
    const lw = mede(p.nome, F.apoio);
    if (bate([s[0] - 4, s[1] - 4, s[0] + 4, s[1] + 4], 6)) continue;
    const op = [[7, -7], [-7 - lw, -7]].map(([a1, b1]) => [s[0] + a1, s[1] + b1, s[0] + a1 + lw, s[1] + b1 + 14]).find(r => r[0] > 3 && r[2] < w - 3 && !bate(r, 4) && !cruza(r));
    if (!op) continue;
    c.fillStyle = M.cor.apoio; c.beginPath(); c.arc(s[0], s[1], 2.4, 0, 7); c.fill();
    c.font = F.apoio; c.textBaseline = 'middle'; c.textAlign = 'left'; halo(c, p.nome, op[0], s[1]);
    ocupado.push(op, [s[0] - 4, s[1] - 4, s[0] + 4, s[1] + 4]); distAp.push(s); postos++;
  }
  M.alvos = alvos;
}
function aviso(perto, ocultos) {
  const t = ocultos && !M.j ? 'Aproxime para ver mais lugares. O litoral e os rios são os atuais.' : perto ? (M.j ? 'A ordem das paradas vem do texto. O caminho e o desenho da cidade são aproximados.' : 'O desenho da cidade é aproximado.') : M.j ? 'A ordem das paradas vem do texto. O traçado entre elas é aproximado.' : 'O litoral e os rios são os atuais.';
  const p = M.palco.querySelector('#mapaAviso'); if (p.textContent !== t) p.textContent = t;
}
function halo(c, txt, x, y, cor = M.cor.terra) { c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = cor; const a = c.globalAlpha; c.globalAlpha = a * 0.85; c.strokeText(txt, x, y); c.globalAlpha = a; c.fillText(txt, x, y); }
function textoGirado(c, txt, s, ang, fonte, cor, al, bate, ocupado) {
  const lw = mede(txt, fonte), W = Math.abs(Math.cos(ang)) * lw + Math.abs(Math.sin(ang)) * 14, H = Math.abs(Math.sin(ang)) * lw + Math.abs(Math.cos(ang)) * 14;
  const r = [s[0] - W / 2, s[1] - H / 2, s[0] + W / 2, s[1] + H / 2];
  if (bate(r, 2) || r[0] < 2 || r[2] > M.w - 2) return;
  c.save(); c.globalAlpha = al; c.translate(...s); c.rotate(ang); c.font = fonte; c.fillStyle = cor; c.textAlign = 'center'; c.textBaseline = 'middle'; halo(c, txt, 0, 0); c.restore();
  ocupado.push(r);
}
function rotuloRegiao(it, ocupado, bate, alvos, chao) {
  const { g, s } = it, sel = M.lugar === g;
  const linhas = quebra(g.nome, 16), esp = 2.2, lw = Math.max(...linhas.map(l => mede(l, F.regiao) + l.length * esp)), lh = linhas.length * 16;
  for (const [ox, oy] of [[0, 0], [0, -20], [0, 20], [-lw * 0.4, -26], [lw * 0.4, 26], [lw * 0.6, 0], [-lw * 0.6, 0], [0, -40], [0, 40]]) {
    const r = [s[0] + ox - lw / 2, s[1] + oy - lh / 2, s[0] + ox + lw / 2, s[1] + oy + lh / 2];
    if (r[0] < 4 || r[2] > M.w - 4 || r[1] < 2 || r[3] > chao - 2 || bate(r, 2)) continue;
    const m = marca('r' + M.grupos.indexOf(g), `regiao${sel ? ' atual' : ''}`, `${g.nome}. Região`);
    const tr = `translate(${(s[0] + ox).toFixed(1)}px,${(s[1] + oy).toFixed(1)}px)`; if (m.tr !== tr) { m.tr = tr; m.el.style.transform = tr; }
    const ht = linhas.map(esc).join('<br>'); if (m.ht !== ht) { m.ht = ht; m.rt.innerHTML = ht; m.rt.style.width = lw + 4 + 'px'; m.rt.style.transform = `translate(${-lw / 2 - 1}px,${-lh / 2}px)`; }
    ocupado.push(r); alvos.push({ s: [s[0] + ox, s[1] + oy], r: 16, rt: r, faz: () => abreLugar(g) });
    return;
  }
}
function nomesAguas(c, bate, ocupado, alvos, chao) {
  const k = M.cam.k;
  const citadas = new Map(M.lugares.filter(l => l.agua).flatMap(l => { const a = M.aguas.find(q => q.ids.includes(l.id)); return a ? [[a, l]] : []; }));
  for (const a of [...M.aguas].sort((x, y) => citadas.has(y) - citadas.has(x))) {
    const cit = citadas.get(a);
    if ((k < a.kmin && !(cit && k > a.kmin / 4)) || k > a.kmax) continue;
    const tam = a.tam + (cit ? 1 : 0), fonte = `italic ${cit ? 600 : 500} ${tam}px Literata, Georgia, serif`, esp = a.rio ? 0.6 : 1.3;
    let linhas = [a.nome, ...(a.sub ? [a.sub] : [])];
    const dentro = !a.kdentro || k > a.kdentro;
    if (a.quebra && (dentro || !a.sub)) linhas = [...a.nome.replace(' de ', ' de\u00a0').replace(' da ', ' da\u00a0').split(' '), ...(a.sub ? a.sub.split(/ (?=\S+$)/) : [])];
    const larg = Math.max(...linhas.map(l => mede(l, fonte) + (l.length - 1) * esp)), alt = tam * 1.15;
    let pts = a.pts, alin = 0;
    if (!dentro) { pts = [a.leste, a.oeste]; }
    for (let i = 0; i < pts.length; i++) {
      const s = S(...pts[i]); let ang = 0;
      if (!dentro) alin = i ? -1 : 1;
      if (a.rio) { // o nome acompanha o rio
        const { p, i: n } = a.rio[i]; let u = n, v = n; const L = larg / 2 / k;
        while (u > 0 && Math.hypot(p[u] - p[n], p[u + 1] - p[n + 1]) < L) u -= 2; while (v < p.length - 2 && Math.hypot(p[v] - p[n], p[v + 1] - p[n + 1]) < L) v += 2;
        if (u === v) continue;
        ang = Math.atan2(p[v + 1] - p[u + 1], p[v] - p[u]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        const m = S((p[u] + p[v]) / 2, (p[u + 1] + p[v + 1]) / 2); s[0] = m[0] + Math.sin(ang) * 11; s[1] = m[1] - Math.cos(ang) * 11;
      }
      const H = linhas.length * alt, W0 = larg, cx = s[0] + (alin * W0) / 2;
      const W = Math.abs(Math.cos(ang)) * W0 + Math.abs(Math.sin(ang)) * H, HH = Math.abs(Math.sin(ang)) * W0 + Math.abs(Math.cos(ang)) * H;
      const r = [cx - W / 2, s[1] - HH / 2, cx + W / 2, s[1] + HH / 2];
      if (r[0] < 4 || r[2] > M.w - 4 || r[1] < 4 || r[3] > chao - 4 || bate(r, 3)) continue;
      c.save(); c.translate(cx, s[1]); c.rotate(ang); c.fillStyle = M.cor.nomeagua; c.textAlign = 'left'; c.textBaseline = 'middle';
      linhas.forEach((l, n) => {
        const sub = a.sub && n >= linhas.length - (a.quebra && dentro ? a.sub.split(/ (?=\S+$)/).length : 1);
        c.font = sub ? `italic 400 ${tam - 2}px Literata, Georgia, serif` : fonte;
        let x = -(mede(l, c.font) + (l.length - 1) * esp) / 2; const y = (n - (linhas.length - 1) / 2) * alt;
        for (const ch of l) { halo(c, ch, x, y, a.rio || !dentro ? M.cor.terra : M.cor.agua); x += mede(ch, c.font) + esp; }
      });
      c.restore(); ocupado.push(r);
      if (cit) alvos.push({ s: [cx, s[1]], r: 18, rt: r, faz: () => abreAgua(cit) });
      break;
    }
  }
}
function propostas() {
  const L = [];
  if (M.j?.id === 'exodo-sinai') {
    const a = atual(), f = M.vista !== 'lugar';
    if (f) for (const [t, hs] of Object.entries(HIPOTESES)) for (const [n, la, lo] of hs) {
      if (M.escopo !== 'tudo' && t === 'sinai' && !M.uso.some(([kk, cc]) => kk === 'EXO' && cc >= 19)) continue;
      L.push({ nome: `${t === 'mar' ? 'Mar' : 'Sinai'}: ${n}?`, x: px(lo), y: py(la), prio: a?.hip === t ? 0.8 : 3.5 });
    }
  }
  const g = M.vista === 'lugar' ? M.lugar : null;
  const daParada = !g && atual() && atual().id && atual().certeza === 3 ? M.dados.lug.lugares[atual().id] : null;
  if (g) for (const l of g.itens) l.alt.forEach(a => L.push({ nome: a[2] || 'Outra proposta', x: px(a[1]), y: py(a[0]), de: [g.x, g.y], prio: 0.9 }));
  else if (daParada && !atual().hip) (daParada[6] || []).filter(a => naPlaca(a[0], a[1])).forEach(a => L.push({ nome: a[2] || 'Outra proposta', x: px(a[1]), y: py(a[0]), de: atual().ll ? [atual().x, atual().y] : null, prio: 2.5 }));
  return L;
}
function escala() {
  const lat = latDe(M.cam.y), kmPx = (111.32 * Math.cos(lat * Math.PI / 180)) / M.cam.k;
  let km = 0.05; for (const p of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (p / kmPx <= 92) km = p;
  const t = km < 1 ? `${km * 1000} m` : `${km.toLocaleString('pt-BR')} km`, e = M.palco.querySelector('.mapa-escala');
  e.firstChild.style.width = Math.round(km / kmPx) + 'px'; if (e.lastChild.textContent !== t) e.lastChild.textContent = t;
}

/* ---------- gestos ---------- */
function solto() { M.alvo = null; M.voo = null; M.inercia = null; }
function zoomEm(x, y, f, ms) {
  const { cam } = M, k = lim(cam.k * f, minK(), KMAX), wx = cam.x + (x - M.w / 2) / cam.k, wy = cam.y + (y - M.h / 2) / cam.k;
  const b = prende({ k, x: wx - (x - M.w / 2) / k, y: wy - (y - M.h / 2) / k });
  solto();
  if (ms) { voa(() => b, ms); M.alvo = null; if (M.voo) M.voo.sobe = 0; } else { M.cam = b; pede(); }
}
const centroLivre = () => { const f = livre(); return [(f.l + M.w - f.r) / 2, (f.t + M.h - f.b) / 2]; };
function gestos(on) {
  const D = (M.dedos = new Map()), el = M.palco; let ant = null, toque = null, ultimo = { t: 0 }, vel = [0, 0], tv = 0;
  const loc = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const estado = () => { const p = [...D.values()]; return p.length === 1 ? { c: p[0], d: 0 } : { c: [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) }; };
  on(el, 'pointerdown', e => {
    if (e.target.closest('.mapa-zoom') || (e.pointerType === 'mouse' && e.button)) return;
    try { el.setPointerCapture(e.pointerId); } catch {}
    D.set(e.pointerId, loc(e)); solto(); ant = estado(); vel = [0, 0];
    toque = D.size === 1 ? { p: loc(e), t: e.timeStamp } : null;
  });
  on(el, 'pointermove', e => {
    if (!D.has(e.pointerId)) { if (e.pointerType === 'mouse') el.classList.toggle('sobre', !!acha(...loc(e))); return; }
    D.set(e.pointerId, loc(e));
    if (D.size > 2) return;
    const n = estado();
    if (toque && Math.hypot(n.c[0] - toque.p[0], n.c[1] - toque.p[1]) < 7) return;
    if (toque) { toque = null; ant = n; el.classList.add('arrasta'); return; }
    const c = M.cam, f = n.d && ant.d ? n.d / ant.d : 1, k = lim(c.k * f, minK(), KMAX);
    const wx = c.x + (ant.c[0] - M.w / 2) / c.k, wy = c.y + (ant.c[1] - M.h / 2) / c.k;
    M.cam = prende({ k, x: wx - (n.c[0] - M.w / 2) / k, y: wy - (n.c[1] - M.h / 2) / k });
    vel = [vel[0] * 0.6 + (n.c[0] - ant.c[0]) * 0.4, vel[1] * 0.6 + (n.c[1] - ant.c[1]) * 0.4]; tv = e.timeStamp;
    ant = n; pede();
  });
  const fim = e => {
    if (!D.delete(e.pointerId)) return;
    el.classList.remove('arrasta');
    if (D.size) { ant = estado(); vel = [0, 0]; toque = null; return; }
    if (toque && e.type === 'pointerup') {
      const [x, y] = toque.p, duplo = e.timeStamp - ultimo.t < 320 && Math.hypot(x - ultimo.x, y - ultimo.y) < 30;
      const alvo = acha(x, y);
      if (duplo && !ultimo.alvo) { zoomEm(x, y, 2.2, 280); ultimo = { t: 0 }; }
      else { ultimo = { t: e.timeStamp, x, y, alvo: !!alvo }; alvo?.faz(); }
    } else if (!calmo() && Math.hypot(...vel) > 2 && e.timeStamp - tv < 60) M.inercia = { vx: vel[0], vy: vel[1] };
    toque = null; pede();
  };
  on(el, 'pointerup', fim); on(el, 'pointercancel', fim);
  on(el, 'wheel', e => { e.preventDefault(); const [x, y] = loc(e); zoomEm(x, y, Math.exp(-lim(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * (e.ctrlKey ? 0.011 : 0.0022))); }, { passive: false });
  on(el, 'gesturestart', e => e.preventDefault());
}
function acha(x, y) { // marca mais próxima do dedo
  let m = null, d = 1e9;
  for (const a of M.alvos) {
    let e = Math.hypot(a.s[0] - x, a.s[1] - y) / a.r;
    if (a.rt && x > a.rt[0] - 4 && x < a.rt[2] + 4 && y > a.rt[1] - 6 && y < a.rt[3] + 6) e = Math.min(e, 0.45);
    if (e <= 1 && e < d) { d = e; m = a; }
  }
  return m;
}
function tecla(e) {
  if (e.key === 'Escape') { e.preventDefault(); return fechar(); }
  if (e.key === 'Tab') {
    const f = [...M.el.querySelectorAll('button, select, a[href], [tabindex="0"]')].filter(x => !x.disabled && x.offsetParent);
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    return;
  }
  if (e.target.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d && !e.target.closest('.mapa-painel')) { e.preventDefault(); const c = M.voo ? M.voo.b : { ...M.cam }; solto(); const b = prende({ k: c.k, x: c.x + (d[0] * 90) / c.k, y: c.y + (d[1] * 90) / c.k }); voa(() => b, 180); M.alvo = null; if (M.voo) M.voo.sobe = 0; }
  else if (e.key === '+' || e.key === '=') zoomEm(...centroLivre(), 1.7, 220);
  else if (e.key === '-' || e.key === '_') zoomEm(...centroLivre(), 1 / 1.7, 220);
  else if (e.key === '0') enquadra(600, 'tudo');
}

/* ---------- ações ---------- */
function tocaParada(ps) {
  const a = atual(), juntas = ps.filter(p => Math.hypot(p.x - ps[0].x, p.y - ps[0].y) * M.cam.k > 1);
  // várias paradas diferentes no mesmo toque: aproxima até elas se separarem
  if (juntas.length && M.cam.k < KMAX * 0.7 && new Set(ps.map(p => p.ll.join())).size > 1 && ps.length > 1 && (!a || ps.includes(a) || ps.length > 2)) {
    return voa(() => camPara(ps.map(p => [p.x, p.y]), { vao: 0.002 }), 700);
  }
  const i = a ? ps.indexOf(a) : -1;
  vaiPara((i >= 0 && ps.length > 1 ? ps[(i + 1) % ps.length] : ps[0]).i);
}
function vaiPara(i) {
  const antes = M.passo, p = M.j.ps[i];
  if (M.escopo !== 'tudo' && !doCap(p)) M.escopo = 'tudo';
  M.passo = i; M.vista = 'parada'; M.lugar = null; M.aberto = true;
  const seg = M.j.segs.find(s => s.ate === i);
  painel(); medir();
  voa(() => {
    let L = [];
    if (p.ll) L.push([p.x, p.y]);
    if (seg) L.push(...seg.pts);
    if (p.hip) HIPOTESES[p.hip].forEach(h => L.push([px(h[2]), py(h[1])]));
    if (p.raio) { const r = kmMundo(p.raio, p.ll[0]); L.push([p.x - r, p.y - r], [p.x + r, p.y + r]); }
    if (!L.length) { let q = i; while (q > 0 && !M.j.ps[q].ll) q--; const z = M.j.ps[q].ll ? M.j.ps[q] : M.j.ps.find(x => x.ll); L.push([z.x, z.y]); }
    return camPara(L, { vao: vaoPara(L.length > 1 ? L : [L[0], L[0]]) < 0.1 ? 0.01 : 0.35 });
  }, 800);
  if (seg && antes !== i && !calmo()) { M.traco = 0; M.anima = { t0: performance.now() + 420, ms: 1000 }; } else { M.traco = 1; M.anima = null; }
  diz(`Parada ${p.n}: ${p.nome}. ${p.fato}`);
}
function abreLugar(g, volta) {
  M.vista = 'lugar'; M.lugar = g; M.lugarVolta = volta || (M.lugarVolta ?? null); M.passo = -1; M.aberto = true;
  painel(); medir();
  voa(() => {
    const L = [[g.x, g.y]]; g.itens.forEach(l => l.alt.forEach(a => { if (Math.hypot(px(a[1]) - g.x, py(a[0]) - g.y) < 6) L.push([px(a[1]), py(a[0])]); }));
    if (L.length > 1) return camPara(L, { vao: 0.35 });
    const c = camPara(L, { vao: g.interno ? 0.012 : g.regiao ? 3 : 0.8 });
    // não afasta quem já está de perto
    if (!g.interno && !g.regiao && M.cam.k > c.k && M.cam.k < PERTO) return camPara(L, { vao: 0.8, kmax: 1e9 }) && camCentro(g.x, g.y, M.cam.k);
    return c;
  }, 650);
  diz(g.nome);
}
function camCentro(x, y, k) { const [cx, cy] = centroLivre(); return prende({ k, x: x - (cx - M.w / 2) / k, y: y - (cy - M.h / 2) / k }); }
function abreAgua(l) {
  const a = M.aguas.find(q => q.ids.includes(l.id));
  M.vista = 'lugar'; M.passo = -1; M.aberto = true;
  M.lugar = { nome: l.nome, itens: [l], dentro: [], x: a.pts[0][0], y: a.pts[0][1], agua: true };
  painel(); medir();
  voa(() => camPara([a.pts[0]], { vao: { 'Mar da Galileia': 0.25, Quinerete: 0.25, 'Mar Morto': 1, 'Mar Salgado': 1, 'Jordão': 0.9 }[a.nome] || 7 }), 650);
}
const aspas = t => esc(String(t).replace(/"([^"]*)"/g, '“$1”'));
const diz = t => { const v = M.el.querySelector('#mapaVoz'); v.textContent = t; };
function mostraLugar(id) {
  const l = M.lugares.find(x => x.id === id); if (!l) return;
  if (l.agua && M.aguas.some(q => q.ids.includes(id))) return abreAgua(l);
  const g = M.grupos.find(q => q.interno && q.itens.includes(l)) || M.grupos.find(q => q.itens.includes(l)) || M.grupos.find(q => q.dentro.includes(l));
  if (l.parada?.ll) return vaiPara(l.parada.i);
  if (g) return abreLugar(g);
  // fora da prancha ou sem local: só o cartão, sem mexer no mapa
  M.vista = 'lugar'; M.passo = -1; M.lugar = { nome: l.nome, itens: [l], dentro: [], semMapa: true }; painel(); medir(); pede();
}
function clique(e) {
  if (e.target === M.el) return fechar();
  const mk = e.target.closest('.mk'); // teclado e leitor de tela
  if (mk) {
    const k = mk.dataset.k, n = +k.slice(1);
    if (k[0] === 'p') vaiPara(n); else if (k[0] === 'l' || k[0] === 'r') abreLugar(M.grupos[n]);
    return;
  }
  const b = e.target.closest('[data-m]'); if (!b) return;
  const [ac, arg] = b.dataset.m.split(':');
  if (ac === 'fechar') fechar();
  else if (ac === 'mais') zoomEm(...centroLivre(), 1.8, 240);
  else if (ac === 'menos') zoomEm(...centroLivre(), 1 / 1.8, 240);
  else if (ac === 'tudo') enquadra(700, 'tudo');
  else if (ac === 'legenda') { if (M.vista === 'legenda') return volta(); M.antes = [M.vista, M.passo, M.lugar]; M.vista = 'legenda'; M.aberto = true; painel(); medir(); foca('h3'); }
  else if (ac === 'aba') { const v = M.vista; M.vista = arg; M.passo = -1; M.lugar = null; M.traco = 1; M.aberto = true; painel(); medir(); if (v === 'parada' || v === 'lugar') enquadra(600, 'cap'); foca(`[data-m="aba:${arg}"]`); }
  else if (ac === 'recolhe') { M.aberto = !M.aberto; painel(); medir(); foca('[data-m=recolhe]'); }
  else if (ac === 'j') { escolheCaminho(M.caminhos[+arg]); foca(`[data-m="j:${arg}"]`); }
  else if (ac === 'escopo') { M.escopo = arg; M.org = origem(); painel(); medir(); enquadra(700, arg === 'cap' ? 'cap' : 'tudo'); foca(`[data-m="escopo:${arg}"]`); }
  else if (ac === 'percorrer') { vaiPara(passos().find(doCap)?.i ?? passos()[0].i); foca('[data-m=prox]'); }
  else if (ac === 'prox' || ac === 'ant') {
    const l = passos(), i = l.findIndex(p => p.i === M.passo), n = l[i + (ac === 'prox' ? 1 : -1)];
    if (n) { vaiPara(n.i); foca(`[data-m=${ac}]:not(:disabled)`) || foca('[data-m=ant], [data-m=prox]'); }
    else if (ac === 'prox' && M.escopo !== 'tudo' && M.j.ps[M.passo + 1]) { M.escopo = 'tudo'; vaiPara(M.passo + 1); foca('[data-m=prox]'); }
  } else if (ac === 'p') { vaiPara(+arg); foca('[data-m=prox]:not(:disabled), [data-m=ant]'); }
  else if (ac === 'l') { mostraLugar(arg); foca('[data-m=volta]'); }
  else if (ac === 'perto') { voa(() => camPara([[px(35.2262), py(31.7672)], [px(35.2465), py(31.7825)]], { vao: 0.01 }), 900); }
  else if (ac === 'v') { const [k, c, v] = arg.split('.'); irAoVersiculo(k, +c, +v); }
  else if (ac === 'volta') volta();
}
function volta() {
  if (M.vista === 'legenda' && M.antes) { [M.vista, M.passo, M.lugar] = M.antes; painel(); medir(); return foca('h3'); }
  const deLugar = M.vista === 'lugar';
  M.vista = deLugar || !M.j ? 'lugares' : 'caminho'; M.passo = -1; M.lugar = null; M.traco = 1; painel(); medir();
  if (!deLugar) enquadra(600, 'cap'); else pede();
  foca('h3');
}
const foca = s => { const x = M?.painel.querySelector(s); if (!x) return false; if (x.tagName === 'H3') x.tabIndex = -1; x.focus({ preventScroll: true }); return true; };

/* ---------- painel ---------- */
const refBtn = ([k, c, v], curto) => `<button class="mp-ref" data-m="v:${k}.${c}.${v}" aria-label="Ler ${esc(verseRef(k, c, v))}">${curto ? `${c}:${v}` : esc(verseRef(k, c, v))}</button>`;
const selo = (n, txt) => `<span class="selo s${n}"><i></i>${esc(txt || CERTEZA[n])}</span>`;
const certezaParada = p => (p.tipo === 'planejou' && p.raio === 0 ? selo(4, 'Destino que não se sabe onde fica') : p.status === 'tradicao' ? selo(3, 'Lugar da tradição') : selo(p.certeza));
function painel() {
  const P = M.painel, v = M.vista, temJ = !!M.j;
  const cab = temJ && (v === 'caminho' || v === 'lugares')
    ? `<div class="mp-abas"><button data-m="aba:caminho" aria-pressed="${v === 'caminho'}">Caminho</button>${M.lugares.length ? `<button data-m="aba:lugares" aria-pressed="${v === 'lugares'}">Lugares <small>${M.lugares.length}</small></button>` : ''}</div>`
    : v === 'lugares' ? `<h3 class="mp-h">${M.lugares.length === 1 ? 'Um lugar citado' : `${M.lugares.length} lugares citados`}</h3>`
      : `<button class="mp-volta" data-m="volta">${SETA_E}<span>${v === 'legenda' ? 'Voltar' : v === 'lugar' || !temJ ? 'Lugares' : 'Caminho'}</span></button>`;
  const corpo = { caminho: pCaminho, parada: pParada, lugares: pLugares, lugar: pLugar, legenda: pLegenda }[v]();
  P.className = `mapa-painel v-${v}${M.aberto ? '' : ' recolhido'}`;
  P.innerHTML = `<div class="mp-topo">${cab}<button class="icon-btn mp-rec" data-m="recolhe" aria-expanded="${M.aberto}" aria-label="${M.aberto ? 'Recolher' : 'Abrir'} o painel">${ICON.down}</button></div>${corpo}`;
  const corp = P.querySelector('.mp-corpo'); if (corp) corp.scrollTop = 0;
  if (!M.aberto) { const t = v === 'parada' ? `${atual().n}. ${atual().nome}` : v === 'lugar' ? M.lugar.nome : ''; if (t) P.querySelector('.mp-volta').insertAdjacentHTML('afterend', `<b class="mp-mini">${esc(t)}</b>`); }
  P.querySelectorAll('[data-texto]').forEach(async el => {
    const [k, c, n] = el.dataset.texto.split('.');
    try { const t = await verseText(k, +c, +n); if (el.isConnected && t) { el.textContent = t; el.hidden = false; medir(); } } catch {}
  });
}
const pCaminho = () => {
  const j = M.j, n = j.ps.filter(doCap).length, l = passos();
  const cap = nomeCaps(M.uso), umCap = M.uso.length === 1;
  return `<div class="mp-corpo">
    ${M.caminhos.length > 1 ? `<div class="mp-chips" role="group" aria-label="Escolha o caminho">${M.caminhos.map((x, i) => `<button data-m="j:${i}" aria-pressed="${x.id === j.id}">${esc(x.titulo)}</button>`).join('')}</div>` : ''}
    <h3>${esc(j.titulo)}</h3>
    <p class="mp-quem"><span>Quem percorreu</span> ${esc(j.quem)}</p>
    <button class="btn primary mp-go" data-m="percorrer">Percorrer passo a passo</button>
    <p class="mp-res">${aspas(j.resumo)}</p>
    ${n < j.ps.length ? `<div class="mp-seg" role="group" aria-label="O que mostrar"><button data-m="escopo:tudo" aria-pressed="${M.escopo === 'tudo'}">Caminho inteiro</button><button data-m="escopo:cap" aria-pressed="${M.escopo === 'cap'}">${umCap ? 'Só este capítulo' : 'Só esta leitura'}</button></div>` : ''}
    <ol class="mp-paradas">${l.map(p => `<li class="${doCap(p) ? '' : 'fora'}"><button data-m="p:${p.i}"><i class="num s${p.certeza}">${p.n}</i><span><b>${esc(p.nome)}</b><small>${esc(verseRef(...p.ref))}${p.ll || p.hip ? '' : ', local desconhecido'}${doCap(p) && !umCap ? '' : ''}</small></span></button></li>`).join('')}</ol>
    ${n < j.ps.length ? `<p class="mp-dica">Em destaque, as paradas de ${esc(cap)}.</p>` : ''}
  </div>`;
};
function pParada() {
  const p = atual(), j = M.j, l = passos(), i = l.indexOf(p), s = j.segs.find(x => x.ate === p.i), de = s && j.ps[s.de];
  const outras = p.ll ? j.ps.filter(q => q !== p && q.ll && q.ll.join() === p.ll.join()) : [];
  const firme = q => q.certeza === 1 || q.certeza === 2;
  const dist = s && !s.plano && firme(p) && firme(de) && s.km >= 1 ? `Cerca de ${Math.round(s.km > 60 ? Math.round(s.km / 10) * 10 : s.km).toLocaleString('pt-BR')} km em linha reta desde ${esc(de.nome)}${s.mar ? ', por mar' : ''}.` : '';
  const semPonto = p.ll ? '' : p.hip ? 'O mapa mostra em cinza as hipóteses, sem escolher nenhuma.' : 'Sem ponto no mapa: ninguém sabe ao certo onde ficava.';
  const tipo = p.tipo === 'planejou' ? 'Era o plano, mas não chegou lá.' : p.tipo === 'passou' ? (p.foraDaRota ? 'Não foi uma parada deste caminho: é uma cena que acontece em outro lugar.' : 'Não foi uma parada: só passou perto.') : '';
  const mais = !l[i + 1] && M.escopo !== 'tudo' && j.ps[p.i + 1];
  return `<div class="mp-corpo"><p class="mp-conta">Parada ${p.n} de ${j.ps.length}. <span>${esc(j.titulo)}</span></p>
    <h3>${esc(p.nome)}</h3>
    <p class="mp-fato">${aspas(p.fato)}</p>
    ${tipo ? `<p class="mp-nota">${tipo}</p>` : ''}
    <div class="mp-verso">${refBtn(p.ref)}<p data-texto="${p.ref.join('.')}" hidden></p></div>
    <p class="mp-selo">${certezaParada(p)}</p>
    ${p.nota || semPonto ? `<p class="mp-nota">${[p.nota, semPonto].filter(Boolean).map(aspas).join(' ')}</p>` : ''}
    ${dist ? `<p class="mp-nota">${dist}</p>` : ''}
    ${outras.length ? `<div class="mp-outras"><span>No mesmo lugar:</span>${outras.map(q => `<button data-m="p:${q.i}">Parada ${q.n}, ${esc(verseRef(...q.ref, true))}</button>`).join('')}</div>` : ''}
  </div>
  <div class="mp-nav"><button class="btn secondary" data-m="ant" ${i > 0 ? '' : 'disabled'}>Anterior</button><button class="btn primary" data-m="prox" ${l[i + 1] || mais ? '' : 'disabled'}>${mais ? 'Continuar o caminho' : 'Próxima'}</button></div>`;
}
const certo = l => (l.parada ? l.parada.certeza : l.certeza);
const rotCerteza = l => (l.fora ? 'Fora deste mapa' : l.solto ? 'Ponto exato não marcado' : '');
const hoje = l => (l.hoje && !l.parada ? `<p class="mp-hoje"><span>${l.certeza === 1 ? 'Hoje:' : 'Local provável hoje:'}</span> ${esc(l.hoje)}</p>` : '');
function versos(l) {
  const por = []; for (const r of l.refs) { const u = por[por.length - 1]; if (u && u.k === r[0]) u.r.push(r); else por.push({ k: r[0], r: [r] }); }
  const varios = new Set(l.refs.map(r => r[0])).size > 1;
  return `<div class="mp-refs">${por.map(g => (varios ? `<span>${esc(bookName(g.k))}</span>` : '') + g.r.map(r => refBtn(r, true)).join('')).join('')}</div>`;
}
const pLugares = () => {
  const ord = [...M.lugares].sort((a, b) => (a.fora || a.certeza === 4) - (b.fora || b.certeza === 4) || (a.refs[0][2] - b.refs[0][2]) * (M.uso.length === 1));
  return `<div class="mp-corpo"><ul class="mp-lugares">${ord.map(l => `<li>
    <button class="mp-l" data-m="l:${l.id}"><b>${esc(l.nome)}</b>${selo(certo(l), rotCerteza(l))}</button>
    ${hoje(l)}${versos(l)}</li>`).join('')}</ul></div>`;
};
function pLugar() {
  const g = M.lugar, ficha = (l, sozinho) => `<section class="mp-ficha">${sozinho ? '' : `<h4>${esc(l.nome)}</h4>`}
    <p class="mp-selo">${selo(certo(l), rotCerteza(l))}<span class="mp-tipo">${TIPOS[l.tipo]}</span></p>
    ${hoje(l)}
    ${certo(l) === 3 && l.alt.length ? `<p class="mp-nota">Os estudiosos não concordam sobre o lugar. No mapa, em cinza: ${l.alt.map(a => esc(a[2] || 'outro ponto proposto')).join('; ')}.</p>` : certo(l) === 3 ? '<p class="mp-nota">Os estudiosos não concordam sobre o lugar.</p>' : certo(l) === 4 ? '<p class="mp-nota">Ninguém sabe ao certo onde ficava.</p>' : ''}
    ${l.fora ? '<p class="mp-nota">Fica longe demais para caber nesta prancha.</p>' : ''}
    <div class="mp-verso"><p data-texto="${l.refs[0].join('.')}" hidden></p></div>${versos(l)}</section>`;
  const um = g.itens.length === 1;
  const jer = g.jerusalem || g.nome === 'Jerusalém';
  return `<div class="mp-corpo"><h3>${esc(um || !g.itens.length ? g.nome : g.itens.map(l => l.nome).join(', '))}</h3>
    ${!um && g.itens.length ? '<p class="mp-nota">Estes nomes ficam no mesmo ponto do mapa.</p>' : ''}
    ${jer ? '<button class="btn secondary mp-perto" data-m="perto">Ver Jerusalém de perto</button>' : ''}
    ${g.itens.map(l => ficha(l, um)).join('')}
    ${g.dentro.length ? `<h4 class="mp-sub">Dentro ou ao lado de Jerusalém</h4><ul class="mp-lugares">${g.dentro.map(l => `<li><button class="mp-l" data-m="l:${l.id}"><b>${esc(l.nome)}</b>${selo(certo(l), rotCerteza(l))}</button>${versos(l)}</li>`).join('')}</ul>` : ''}
  </div>`;
}
const pLegenda = () => `<div class="mp-corpo"><h3>Como ler este mapa</h3>
  <ul class="mp-leg">
    <li>${selo(1, ' ')}Ponto cheio: local conhecido</li><li>${selo(2, ' ')}Cheio com contorno: provável</li><li>${selo(3, ' ')}Vazado com “?”: discutido entre estudiosos</li><li>${selo(0, ' ')}Mancha ou nome espaçado: região</li>
    <li><i class="lin terra"></i>Caminho por terra</li><li><i class="lin mar"></i>Caminho por mar</li><li><i class="lin plano"></i>Plano que não se cumpriu</li><li><i class="lin apoio"></i>Em cinza: cidades da época que o texto não cita</li>
  </ul>
  <p class="mp-nota">A ordem das paradas vem do texto. O traçado entre elas é aproximado. O litoral e os rios são os atuais; na época, algumas margens eram diferentes.</p>
  <h3>Fontes e créditos</h3>
  <dl class="mp-fontes">
    <dt>Lugares</dt><dd><a href="https://www.openbible.info/geo/" target="_blank" rel="noopener">OpenBible.info, Bible Geocoding Data</a>, com nomes por Christian Pure, bible-places. Os dois com licença <a href="https://creativecommons.org/licenses/by/4.0/deed.pt-br" target="_blank" rel="noopener">CC BY 4.0</a>, adaptados para este app.</dd>
    <dt>Litoral, lagos e rios</dt><dd><a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>, domínio público.</dd>
    <dt>Texto e ordem das paradas</dt><dd>Bíblia Livre.</dd>
    <dt>Caminhos, explicações e desenho</dt><dd>Feitos para este app. O esquema de Jerusalém também é nosso, e é aproximado.</dd>
  </dl></div>`;
