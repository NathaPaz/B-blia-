// Prévia do mapa no começo do capítulo: um pedaço de verdade do mapa, com o caminho sendo traçado.
import { px, py, kmMundo, PLACA, desenhaBase, desenhaJerusalem } from './geo.js';
import { lugaresDe, gruposDe, caminhosDe, montaCaminho, ehNT } from './dados.js';

const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));

export function previa(caixa, caps, dados) {
  const cv = caixa.querySelector('canvas'), c = cv.getContext('2d');
  const doCap = p => caps.some(([k, n]) => p.ref[0] === k && p.ref[1] === n);
  const cam0 = caminhosDe(caps, dados)[0], j = cam0 && montaCaminho(cam0, dados.base);
  const fortes = j ? j.segs.filter(s => doCap(j.ps[s.ate])) : [];
  // pontos do capítulo; se nenhum tiver lugar conhecido, a parada de antes e a de depois
  let marcos = j ? j.ps.filter(p => p.ll && doCap(p)) : [];
  if (j && !marcos.length) {
    const i = j.ps.findIndex(doCap), firme = p => p.ll && p.tipo !== 'planejou';
    marcos = [j.ps.slice(0, i).reverse().find(firme), j.ps.slice(i).find(firme)].filter(Boolean);
  }
  if (fortes[0] && !doCap(j.ps[fortes[0].de])) marcos.unshift(j.ps[fortes[0].de]);
  const pts = marcos.map(p => ({ x: p.x, y: p.y, nome: p.nome, n: p.n, regiao: p.certeza === 0, certeza: p.certeza }));
  if (!pts.length) for (const g of gruposDe(lugaresDe(caps, dados)).filter(g => !g.interno).slice(0, 14)) pts.push({ x: g.x, y: g.y, nome: g.nome, regiao: g.regiao, certeza: g.certeza });
  if (!pts.length) { caixa.classList.add('sem-previa'); return { toca() {}, redesenha() {} }; }

  const q = [...pts.map(p => [p.x, p.y]), ...fortes.filter(s => !s.plano).flatMap(s => s.pts)];
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const perto = q.every(([x, y]) => Math.hypot(x - px(35.237), y - py(31.776)) < 0.03) && q.length > 1;
  let w, h, d, cam, cor, base, parte = calmo() ? 1 : 0, raf = 0;
  const S = (x, y) => [(x - cam.x) * cam.k + w / 2, (y - cam.y) * cam.k + h / 2];

  function prepara() {
    const r = cv.getBoundingClientRect(); w = r.width; h = r.height; d = Math.min(2, devicePixelRatio || 1);
    if (!w) return false;
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    const s = getComputedStyle(caixa), v = n => s.getPropertyValue('--m-' + n).trim();
    cor = { ondas: [v('onda3'), v('onda2'), v('onda1')] };
    for (const n of ['fundo', 'agua', 'terra', 'costa', 'rio', 'grade', 'moldura', 'rota', 'rotafraca', 'planejado', 'mancha', 'monte', 'vale', 'cidade', 'muro', 'templo', 'ponto', 'halo']) cor[n] = v(n);
    const vao = perto ? 0.012 : pts.length > 1 ? 0.35 : 1.6;
    // de perto demais some o litoral, e a pessoa perde a noção de onde está
    const largura = perto ? 0 : fortes.some(s => s.mar) ? 0.7 : 1.9;
    const k = Math.min(largura ? w / largura : 1e9, (w - 130) / Math.max(x1 - x0, vao), (h - 62) / Math.max(y1 - y0, vao * 0.45));
    const mw = w / 2 / k, mh = h / 2 / k;
    cam = { k, x: lim((x0 + x1) / 2, Math.min(PLACA.x0 + mw, 0), Math.max(PLACA.x1 - mw, 0)), y: lim((y0 + y1) / 2, PLACA.y0 + mh, Math.max(PLACA.y0 + mh, PLACA.y1 - mh)) };
    base = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height });
    const b = base.getContext('2d'); desenhaBase(b, dados.base, cam, w, h, d, cor); desenhaJerusalem(b, S, k, cor, ehNT(caps), w, h);
    return true;
  }
  function traca(s, ate, forte) {
    let l = s.pts.map(p => S(p[0], p[1]));
    if (s.lado) l = l.map((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = 2.6 * s.lado; return [p[0] - ((b[1] - a[1]) / n) * e, p[1] + ((b[0] - a[0]) / n) * e]; });
    let total = 0; const comp = [0]; for (let i = 1; i < l.length; i++) comp.push(total += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const fim = total * ate, via = [l[0]]; let ponta = l[0];
    for (let i = 1; i < l.length; i++) {
      if (comp[i] <= fim) { via.push(ponta = l[i]); continue; }
      const u = (fim - comp[i - 1]) / (comp[i] - comp[i - 1] || 1); via.push(ponta = [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * u, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * u]); break;
    }
    const risca = () => { c.beginPath(); via.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
    c.lineCap = c.lineJoin = 'round';
    if (forte) { c.strokeStyle = cor.terra; c.lineWidth = 6.4; risca(); }
    c.globalAlpha = forte ? 1 : 0.4; c.strokeStyle = s.plano ? cor.planejado : cor.rota; c.lineWidth = forte ? 3.4 : 1.8;
    c.setLineDash(s.plano ? [1, 6] : s.mar ? (forte ? [8, 6.5] : [5, 4]) : []); risca(); c.setLineDash([]); c.globalAlpha = 1;
    return ponta;
  }
  function pinta() {
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(base, 0, 0); c.setTransform(d, 0, 0, d, 0, 0);
    if (j) j.segs.filter(s => !fortes.includes(s)).forEach(s => traca(s, 1, false));
    const total = fortes.length, onde = parte * total; let ponta = null;
    fortes.forEach((s, i) => { if (onde > i) { const f = traca(s, Math.min(1, onde - i), true); if (onde < i + 1) ponta = f; } });
    // pontos e nomes, sem um por cima do outro
    const cheio = [], bate = r => r[0] < 4 || r[2] > w - 4 || r[1] < 4 || r[3] > h - 4 || cheio.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]);
    const P = pts.map(p => { const [x, y] = S(p.x, p.y); return { ...p, X: x, Y: y }; });
    for (const p of P) if (p.regiao) { const r = c.createRadialGradient(p.X, p.Y, 2, p.X, p.Y, 26); r.addColorStop(0, cor.mancha); r.addColorStop(1, 'transparent'); c.fillStyle = r; c.fillRect(p.X - 26, p.Y - 26, 52, 52); }
    for (const p of P) {
      cheio.push([p.X - 7, p.Y - 7, p.X + 7, p.Y + 7]);
      if (p.regiao && !j) continue;
      c.beginPath(); c.arc(p.X, p.Y, j ? 6 : 5, 0, 7); c.fillStyle = cor.terra; c.fill();
      c.beginPath(); c.arc(p.X, p.Y, j ? 4.6 : 3.8, 0, 7); c.fillStyle = c.strokeStyle = j ? cor.rota : cor.ponto; c.lineWidth = 1.8; p.certeza >= 3 ? c.stroke() : c.fill();
    }
    c.font = '600 14px Literata, Georgia, serif'; c.textBaseline = 'middle'; c.lineJoin = 'round'; const ja = new Set();
    const lugar = p => `${Math.round(p.X / 3)},${Math.round(p.Y / 3)}`; // o mesmo ponto não leva dois nomes
    for (const p of [P[0], P[P.length - 1], ...P.slice(1, -1)]) {
      if (ja.has(p.nome) || ja.has(lugar(p))) continue;
      const t = c.measureText(p.nome).width;
      for (const [x, y] of [[p.X + 11, p.Y], [p.X - 11 - t, p.Y], [p.X - t / 2, p.Y - 17], [p.X - t / 2, p.Y + 18]]) {
        const r = [x - 2, y - 9, x + t + 2, y + 9]; if (bate(r)) continue;
        cheio.push(r); ja.add(p.nome).add(lugar(p)); c.strokeStyle = cor.halo; c.lineWidth = 3.4; c.strokeText(p.nome, x, y); c.fillStyle = cor.ponto; c.fillText(p.nome, x, y); break;
      }
    }
    if (ponta) { c.beginPath(); c.arc(...ponta, 5, 0, 7); c.fillStyle = cor.rota; c.fill(); }
  }
  const redesenha = () => { if (prepara()) pinta(); };
  redesenha(); caixa.classList.add('pronta');
  let foi = false;
  return {
    redesenha,
    toca() {
      if (foi) return; foi = true;
      if (!fortes.length || parte === 1) { parte = 1; return pinta(); }
      const t0 = performance.now(), ms = lim(fortes.length * 520, 1100, 2800);
      const passo = t => { if (!cv.isConnected) return; const u = lim((t - t0) / ms, 0, 1); parte = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2; pinta(); if (u < 1) raf = requestAnimationFrame(passo); };
      cancelAnimationFrame(raf); raf = requestAnimationFrame(passo);
    },
  };
}
