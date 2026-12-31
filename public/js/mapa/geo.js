// Projeção e desenho da base do mapa (terra, água, rios) num canvas. Sem biblioteca.
const G = 180 / Math.PI;
const merc = la => G * Math.log(Math.tan(Math.PI / 4 + la / G / 2));
const Y0 = merc(32);
export const px = lon => lon - 35;
export const py = lat => Y0 - merc(lat);
export const lonDe = x => x + 35;
export const latDe = y => G * (2 * Math.atan(Math.exp((Y0 - y) / G)) - Math.PI / 2);
export const kmMundo = (km, lat) => km / (111.32 * Math.cos(lat / G)); // km em unidades do mapa
export const PLACA = { x0: px(6.2), x1: px(56.8), y0: py(45.8), y1: py(20.7) };
export const naPlaca = (lat, lon) => lon > 6.2 && lon < 56.8 && lat > 20.7 && lat < 45.8;
export function distancia([a, b], [c, d]) {
  const s = Math.sin((c - a) / G / 2) ** 2 + Math.cos(a / G) * Math.cos(c / G) * Math.sin((d - b) / G / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

/* ---------- leitura da base ---------- */
function linha(a) {
  const n = a.length / 2, p = new Float64Array(a.length); let X = 0, Y = 0;
  for (let i = 0; i < n; i++) { X += a[2 * i]; Y += a[2 * i + 1]; p[2 * i] = px(X / 1000); p[2 * i + 1] = py(Y / 1000); }
  return p;
}
function forma(aneis, fecha) {
  const path = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of aneis) {
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1];
      if (i) path.lineTo(x, y); else path.moveTo(x, y);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (fecha) path.closePath();
  }
  return { path, aneis, x0, y0, x1, y1 };
}
export function preparaBase(j) {
  return {
    terra: j.terra.map(p => forma(p.map(linha), true)),
    lagos: j.lagos.map(p => arredonda(forma([linha(p)], true))),
    rios: j.rios.map(([nome, pr, l]) => ({ nome, pr, ...forma([linha(l)], false) })),
  };
}
// Os lagos vêm com poucos pontos: a margem é desenhada em curva, passando por todos eles
function arredonda(f) {
  const p = f.aneis[0], n = p.length / 2 - (p[0] === p[p.length - 2] && p[1] === p[p.length - 1] ? 1 : 0), path = new Path2D(), q = i => { const k = ((i % n) + n) % n; return [p[2 * k], p[2 * k + 1]]; };
  path.moveTo(...q(0));
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)], m = Math.hypot(c[0] - b[0], c[1] - b[1]) / 3;
    const t = (u, v) => { const e = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[0] - u[0]) / e * m, (v[1] - u[1]) / e * m]; };
    const t1 = t(a, c), t2 = t(b, d); path.bezierCurveTo(b[0] + t1[0], b[1] + t1[1], c[0] - t2[0], c[1] - t2[1], c[0], c[1]);
  }
  path.closePath(); return { ...f, path };
}
function dentro(f, x, y) {
  if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) return false;
  let c = false;
  for (const p of f.aneis) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}
export const ehTerra = (b, x, y) => b.terra.some(f => dentro(f, x, y)) && !b.lagos.some(f => dentro(f, x, y));

/* ---------- desenho ---------- */
// cam = {x, y, k}: ponto do mapa no centro da tela e escala (pixels por grau de longitude)
export function desenhaBase(ctx, base, cam, w, h, dpr, cor) {
  const { x, y, k } = cam;
  const vx0 = x - w / 2 / k, vx1 = x + w / 2 / k, vy0 = y - h / 2 / k, vy1 = y + h / 2 / k;
  const ve = f => f.x1 > vx0 && f.x0 < vx1 && f.y1 > vy0 && f.y0 < vy1;
  const tela = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const mundo = () => ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (w / 2 - x * k), dpr * (h / 2 - y * k));
  tela(); ctx.globalAlpha = 1; ctx.fillStyle = cor.fundo; ctx.fillRect(0, 0, w, h);
  const fx = (PLACA.x0 - x) * k + w / 2, fy = (PLACA.y0 - y) * k + h / 2, fw = (PLACA.x1 - PLACA.x0) * k, fh = (PLACA.y1 - PLACA.y0) * k;
  ctx.save();
  ctx.beginPath(); ctx.rect(Math.max(-5, fx), Math.max(-5, fy), Math.min(w + 5, fx + fw) - Math.max(-5, fx), Math.min(h + 5, fy + fh) - Math.max(-5, fy)); ctx.clip();
  ctx.fillStyle = cor.agua; ctx.fillRect(0, 0, w, h);
  mundo(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const terra = base.terra.filter(ve), lagos = base.lagos.filter(ve);
  // linhas d'água: curvas finas que acompanham o litoral, como nas pranchas gravadas
  const esp = k < 30 ? [6, 3] : k < 60 ? [11, 7, 3.5] : [17, 11, 5.5];
  esp.forEach((d, i) => {
    ctx.strokeStyle = cor.ondas[cor.ondas.length - esp.length + i]; ctx.lineWidth = (2 * d + 1.1) / k; terra.forEach(f => ctx.stroke(f.path));
    ctx.strokeStyle = cor.agua; ctx.lineWidth = (2 * d - 1.1) / k; terra.forEach(f => ctx.stroke(f.path));
  });
  ctx.fillStyle = cor.terra; terra.forEach(f => ctx.fill(f.path, 'evenodd'));
  // grade de latitude e longitude, bem leve
  const passo = k < 40 ? 5 : k < 130 ? 2 : k < 420 ? 1 : 0;
  if (passo) {
    tela(); ctx.strokeStyle = cor.grade; ctx.lineWidth = 0.6; ctx.beginPath();
    for (let lo = Math.ceil(lonDe(Math.max(vx0, PLACA.x0)) / passo) * passo; lo < lonDe(vx1) && lo < 57; lo += passo) { const X = (px(lo) - x) * k + w / 2; ctx.moveTo(X, 0); ctx.lineTo(X, h); }
    for (let la = Math.ceil(latDe(Math.min(vy1, PLACA.y1)) / passo) * passo; la < latDe(vy0) && la < 46; la += passo) { const Y = (py(la) - y) * k + h / 2; ctx.moveTo(0, Y); ctx.lineTo(w, Y); }
    ctx.stroke(); mundo();
  }
  ctx.strokeStyle = cor.rio;
  for (const r of base.rios) {
    if (!ve(r) || (r.pr === 2 && k < 45) || (r.pr === 3 && k < 150)) continue;
    ctx.globalAlpha = r.pr === 1 ? 1 : r.pr === 2 ? 0.7 : 0.5;
    ctx.lineWidth = (r.nome ? (k < 25 ? 1.2 : k < 200 ? 1.7 : 2.4) : r.pr === 1 ? 1 : 0.9) / k; ctx.stroke(r.path);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = cor.agua; ctx.strokeStyle = cor.costa; ctx.lineWidth = 0.9 / k;
  lagos.forEach(f => { ctx.fill(f.path); ctx.stroke(f.path); });
  ctx.lineWidth = 1.15 / k; terra.forEach(f => ctx.stroke(f.path));
  ctx.restore(); tela();
  ctx.strokeStyle = cor.moldura; ctx.lineWidth = 1; ctx.strokeRect(fx, fy, fw, fh); ctx.strokeRect(fx - 4, fy - 4, fw + 8, fh + 8);
}

/* ---------- nomes das águas ---------- */
// lado: quando o lago é pequeno demais na tela, o nome vai para fora dele
const RIOS = {
  Nilo: [[27.4, 30.8], [29.9, 31.25], [25.4, 32.6], [22.9, 32.8]],
  Eufrates: [[35.4, 40.0], [33.9, 42.4], [36.4, 38.1], [32.2, 44.4], [37.9, 38.9]],
  Tigre: [[35.2, 43.45], [33.4, 44.3], [36.9, 42.2], [32.4, 46.2]],
  'Jordão': [[32.25, 35.56], [31.95, 35.55], [33.05, 35.63]],
};
export function aguas(base, nt) {
  const mar = (ids, nome, sub, pts, kmin, kmax, tam = 13, extra) => ({ ids, nome, sub, pts: pts.map(([a, b]) => [px(b), py(a)]), kmin, kmax, tam, ...extra });
  const L = [
    mar(['aa805fb'], nt ? 'Mar Mediterrâneo' : 'Mar Grande', nt ? '' : 'Mediterrâneo', [[34.1, 27.6], [33.6, 30.6], [33.0, 33.0], [34.0, 34.6], [35.2, 18.6], [32.2, 34.2], [31.75, 33.9], [32.45, 34.45], [31.9, 34.35], [34.6, 20.5]], 6, 1500, 15),
    mar(['ad64d75', 'a3ba698', 'a3d18b2', 'a702ab6'], 'Mar Vermelho', '', [[26.2, 35.2], [24.6, 36.2], [23.2, 37.2], [27.2, 34.4]], 12, 600, 13),
    mar([], 'Golfo de Suez', '', [[29.0, 32.75], [28.4, 33.2]], 90, 900, 11.5, { quebra: true }),
    mar([], 'Golfo de Ácaba', '', [[28.75, 34.63], [28.3, 34.6]], 110, 900, 11.5, { quebra: true }),
    mar([], 'Golfo Pérsico', '', [[27.9, 50.6], [29.0, 49.6], [26.6, 52.0]], 9, 400, 13),
    mar([], 'Mar Egeu', '', [[38.6, 25.1], [37.2, 25.4], [39.4, 24.9]], 22, 400, 12.5),
    mar(['adc77fb'], 'Mar Adriático', '', [[42.6, 16.2], [41.6, 17.8], [37.8, 18.6]], 11, 200, 12.5),
    mar([], 'Mar Negro', '', [[43.2, 34.2], [42.5, 38.5], [42.3, 30.0]], 7, 200, 13),
    mar([], 'Mar Cáspio', '', [[40.2, 51.0], [42.5, 50.4], [38.5, 51.8]], 9, 200, 12.5),
    mar(['a562fcc'], nt ? 'Mar da Galileia' : 'Quinerete', nt ? '' : 'mar da Galileia', [[32.815, 35.59]], 70, 9000, 12, { kdentro: 1100, leste: [px(35.645), py(32.79)], oeste: [px(35.51), py(32.79)], quebra: true }),
    mar(['abed304'], nt ? 'Mar Morto' : 'Mar Salgado', nt ? '' : 'mar Morto', [[31.55, 35.48], [31.4, 35.48], [31.65, 35.51]], 70, 5000, 12, { kdentro: 720, leste: [px(35.6), py(31.45)], oeste: [px(35.36), py(31.4)], quebra: true }),
  ];
  const ids = { 'Jordão': ['ae686c9'], Eufrates: ['a62dec4'], Tigre: ['a38ebfd'], Nilo: [] };
  const kmin = { 'Jordão': 130, Eufrates: 16, Tigre: 20, Nilo: 12 };
  for (const [nome, pts] of Object.entries(RIOS)) {
    const segs = [];
    for (const [la, lo] of pts) {
      let d = 1e9, melhor = null; const X = px(lo), Y = py(la);
      for (const r of base.rios) if (r.nome === nome) for (const p of r.aneis) for (let i = 0; i < p.length; i += 2) {
        const e = (p[i] - X) ** 2 + (p[i + 1] - Y) ** 2;
        if (e < d) { d = e; melhor = [p, i]; }
      }
      if (melhor && d < 1) { const [p, i] = melhor; segs.push({ p, i }); }
    }
    L.push({ ids: ids[nome], nome, sub: '', rio: segs, pts: segs.map(s => [s.p[s.i], s.p[s.i + 1]]), kmin: kmin[nome], kmax: 3000, tam: 12 });
  }
  return L;
}

/* ---------- Jerusalém de perto (traçado aproximado, feito para este app) ---------- */
const P = l => l.map(([a, b]) => [px(b), py(a)]);
const JER = {
  templo: P([[31.7758, 35.2347], [31.7761, 35.2374], [31.7805, 35.237], [31.7801, 35.2338]]),
  davi: P([[31.7757, 35.2348], [31.7758, 35.237], [31.7735, 35.2369], [31.7712, 35.236], [31.7702, 35.2353], [31.7706, 35.2346], [31.773, 35.2348]]),
  muro: P([[31.7768, 35.2274], [31.7745, 35.2273], [31.7718, 35.2276], [31.7703, 35.2291], [31.7693, 35.2318], [31.7694, 35.2344], [31.7699, 35.2356], [31.7713, 35.2363], [31.7736, 35.2371], [31.7761, 35.2374], [31.7805, 35.237], [31.7801, 35.2338], [31.7809, 35.2327], [31.7815, 35.2306], [31.779, 35.2307], [31.7771, 35.2303], [31.7766, 35.2292]]),
  cedrom: P([[31.785, 35.2381], [31.7825, 35.2389], [31.78, 35.2388], [31.777, 35.2387], [31.7745, 35.2381], [31.7722, 35.2373], [31.7695, 35.2364], [31.7672, 35.236], [31.7645, 35.2372]]),
  hinom: P([[31.7785, 35.2255], [31.7755, 35.2257], [31.7722, 35.2256], [31.7696, 35.227], [31.7684, 35.2295], [31.768, 35.2325], [31.7672, 35.236]]),
  oliveiras: P([[31.7828, 35.2447], [31.7805, 35.2452], [31.7779, 35.2455], [31.7752, 35.2452], [31.773, 35.2445]]),
};
export const PERTO = 4200; // escala a partir da qual aparece o esquema de Jerusalém
export function desenhaJerusalem(ctx, S, k, cor, nt, w, h) {
  const al = Math.min(1, (k - PERTO * 0.75) / (PERTO * 0.35));
  const c = S(px(35.235), py(31.776));
  if (al <= 0 || c[0] < -900 || c[1] < -900 || c[0] > w + 900 || c[1] > h + 900) return [];
  const tr = (l, fecha) => {
    ctx.beginPath(); const q = l.map(p => S(p[0], p[1])); ctx.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) {
      if (fecha) ctx.lineTo(q[i][0], q[i][1]);
      else if (i < q.length - 1) ctx.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      else ctx.lineTo(q[i][0], q[i][1]);
    }
    if (fecha) ctx.closePath();
  };
  const m = k / 94000; // pixels por metro
  ctx.save(); ctx.globalAlpha = al; ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = cor.monte; ctx.lineWidth = 300 * m; tr(JER.oliveiras); ctx.stroke();
  ctx.strokeStyle = cor.vale; ctx.lineWidth = 75 * m; tr(JER.cedrom); ctx.stroke(); tr(JER.hinom); ctx.stroke();
  if (nt) {
    ctx.fillStyle = cor.cidade; tr(JER.muro, true); ctx.fill();
    ctx.strokeStyle = cor.muro; ctx.lineWidth = Math.max(1.6, 7 * m); ctx.setLineDash([]); ctx.stroke();
  } else { ctx.fillStyle = cor.cidade; tr(JER.davi, true); ctx.fill(); ctx.strokeStyle = cor.muro; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.stroke(); }
  ctx.fillStyle = cor.templo; ctx.strokeStyle = cor.muro; ctx.lineWidth = 1.2; ctx.setLineDash(nt ? [] : [5, 4]); tr(JER.templo, true); ctx.fill(); ctx.stroke();
  ctx.restore();
  const r = (nome, la, lo, ang = 0, lx) => ({ nome, p: [px(lo), py(la)], ang, lx, al });
  return [
    r('Monte do Templo', 31.7792, 35.2354), r('Vale do Cedrom', 31.7832, 35.2389, 1.45), r('Vale de Hinom', 31.7738, 35.2256, -1.55), r('Monte das Oliveiras', 31.7812, 35.2452),
    ...(nt ? [r('Muro da cidade', 31.7689, 35.2318), r('Cidade alta', 31.7738, 35.2295)] : []), r('Cidade de Davi', 31.7732, 35.2358),
  ];
}
