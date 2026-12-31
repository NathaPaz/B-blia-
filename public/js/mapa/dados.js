// Dados do mapa: carrega uma vez e monta o conteúdo do(s) capítulo(s): lugares, caminhos e cidades de apoio.
import { bookIdx } from '../core.js';
import { px, py, naPlaca, preparaBase, ehTerra, distancia } from './geo.js';

let pronto = null;
export function carregar() {
  return (pronto ||= Promise.all(['base', 'lugares', 'jornadas'].map(f => fetch(`data/mapa/${f}.json`).then(r => { if (!r.ok) throw new Error(f); return r.json(); })))
    .then(([base, lug, jor]) => ({ base: preparaBase(base), lug, jor }))
    .catch(e => { pronto = null; throw e; }));
}
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const mai = s => s[0].toUpperCase() + s.slice(1);
const JERUSALEM = 'a15257a', JLL = [31.7767, 35.2342];
const naCidade = (la, lo) => Math.abs(la - 31.7765) < 0.0125 && lo > 35.222 && lo < 35.248;
export const CERTEZA = ['Região', 'Local conhecido', 'Local provável', 'Local discutido', 'Local desconhecido'];
export const STATUS = { seguro: 1, provavel: 2, disputado: 3, desconhecido: 4, regiao: 0, tradicao: 3 };
export const TIPOS = { cidade: 'Cidade ou povoado', regiao: 'Região', monte: 'Monte', rio: 'Rio', vale: 'Vale', agua: 'Mar ou águas', ilha: 'Ilha', fonte: 'Fonte ou poço', acampamento: 'Acampamento', porta: 'Porta da cidade', marco: 'Marco do lugar' };

/* ---------- cidades de apoio (em cinza), por época ---------- */
const APOIO = {
  patriarcas: 'a69c1d4 a98e4d7 aa8edd2 a6d9af3 a85151a adf74d4 a231f80 a70fd5d a217d18',
  reinos: 'a15257a a69c1d4 a160272 aa8edd2 a85151a adf74d4 a231f80 ae023a9 a075d61 a98e4d7 aa9c505 a70fd5d a217d18 a8ec269 a6d9af3 a9674fc',
  exilio: 'a15257a a69c1d4 a160272 aa8edd2 a231f80 ae023a9 a98e4d7 aa9c505 a217d18 a033b84 a8ec269 a6d9af3',
  evangelhos: 'a15257a af5884f af2161c aaf03fa a112427 a69c1d4 a160272 a98e4d7 a58735e ae023a9 aa8edd2',
  atos: 'a15257a a69c1d4 a58735e ae41ab4 a5feb15 afc8e7a a6f437a a1fe6e7 aee7248 a666ea0 afa9d8e a160272 a75d2c1',
};
export function epoca(code) {
  const i = bookIdx(code), k = c => bookIdx(c);
  if (i >= k('ACT')) return 'atos';
  if (i >= k('MAT')) return 'evangelhos';
  if (i <= k('DEU') || code === 'JOB') return 'patriarcas';
  if (['EZR', 'NEH', 'EST', 'JER', 'LAM', 'EZK', 'DAN', 'OBA', 'HAG', 'ZEC', 'MAL'].includes(code)) return 'exilio';
  return 'reinos';
}
// Águas que já têm nome próprio na base: não viram ponto
const AGUAS = new Set(['aa805fb', 'ad64d75', 'a3ba698', 'a3d18b2', 'a702ab6', 'adc77fb', 'a562fcc', 'abed304', 'ae686c9', 'a62dec4', 'a38ebfd']);

/* ---------- lugares ---------- */
export function lugaresDe(caps, { lug }) {
  const m = new Map();
  for (const [code, c] of caps) for (const [id, nome, vs] of lug.capitulos[code + c] || []) {
    const v = lug.lugares[id];
    let l = m.get(id);
    if (!l) {
      const [n, t, la, lo, certeza, hoje, alt] = v;
      l = { id, nome: mai(nome || n), tipo: lug.tipos[t], ll: [la, lo], certeza, hoje: hoje || '', alt: (alt || []).filter(a => naPlaca(a[0], a[1])), refs: [], fora: !naPlaca(la, lo), agua: AGUAS.has(id) };
      m.set(id, l);
    }
    vs.forEach(x => l.refs.push([code, c, x]));
  }
  const lista = [...m.values()];
  // Jerusalém reúne o que fica dentro ou ao lado dela
  const antigo = epoca(caps[0][0]) === 'patriarcas';
  for (const l of lista) l.interno = !antigo && l.id !== JERUSALEM && l.tipo !== 'regiao' && naCidade(...l.ll);
  return lista;
}
// Um alfinete por ponto do mapa: nomes que caem no mesmo lugar ficam juntos
export function gruposDe(lugares) {
  const gs = [];
  const novo = (l, ll) => { const g = { ll, x: px(ll[1]), y: py(ll[0]), itens: [], dentro: [] }; if (l) g.itens.push(l); gs.push(g); return g; };
  for (const l of lugares) {
    if (l.fora || l.agua || l.certeza === 4 || l.interno) continue;
    const regiao = l.certeza === 0;
    const g = gs.find(q => q.regiao === regiao && Math.abs(q.ll[0] - l.ll[0]) < 0.0015 && Math.abs(q.ll[1] - l.ll[1]) < 0.0015);
    if (g) g.itens.push(l); else novo(l, l.ll).regiao = regiao;
  }
  const internos = lugares.filter(l => l.interno);
  if (internos.length) {
    let j = gs.find(g => !g.regiao && Math.abs(g.ll[0] - JLL[0]) < 0.0015 && Math.abs(g.ll[1] - JLL[1]) < 0.0015);
    if (!j) { j = novo(null, JLL); j.regiao = false; j.nome = 'Jerusalém'; }
    j.dentro = internos;
    for (const l of internos) { // só ganha ponto próprio, de perto, o que tem lugar próprio dentro da cidade
      if (l.tipo === 'porta' || l.certeza === 4 || (Math.abs(l.ll[0] - JLL[0]) < 0.0004 && Math.abs(l.ll[1] - JLL[1]) < 0.0004)) { l.solto = l.tipo !== 'cidade'; continue; }
      const g = gs.find(q => q.interno && Math.abs(q.ll[0] - l.ll[0]) < 0.0003 && Math.abs(q.ll[1] - l.ll[1]) < 0.0003);
      if (g) g.itens.push(l); else novo(l, l.ll).interno = true;
    }
  }
  for (const g of gs) {
    const ord = l => (l.tipo === 'cidade' ? 0 : l.tipo === 'regiao' ? 1 : 2) - l.refs.length / 100;
    g.itens.sort((a, b) => ord(a) - ord(b));
    const nomes = [...new Set(g.itens.map(l => l.nome))];
    if (!g.nome) g.nome = nomes.length > 2 ? `${nomes[0]} e mais ${nomes.length - 1}` : nomes.join(' e ');
    g.certeza = g.itens.length ? Math.min(...g.itens.map(l => l.certeza || 9)) : 1;
    if (g.certeza === 9) g.certeza = 0;
    g.peso = g.itens.reduce((a, l) => a + l.refs.length, 0) + g.dentro.length;
    g.tipo = g.itens[0]?.tipo || 'cidade';
    g.jerusalem = !g.regiao && !g.interno && naCidade(...g.ll) && !antiga(g);
  }
  return gs.sort((a, b) => b.peso - a.peso);
}
const antiga = g => g.itens.some(l => l.refs.some(([k]) => epoca(k) === 'patriarcas'));

/* ---------- caminhos ---------- */
export function caminhosDe(caps, { jor }) {
  const no = p => caps.some(([k, c]) => p.ref[0] === k && p.ref[1] === c);
  return jor.map((j, n) => ({ j, n, q: j.paradas.filter(no).length })).filter(x => x.q).sort((a, b) => b.q - a.q || a.n - b.n).map(x => x.j);
}
export const HIPOTESES = {
  mar: [['Lagos do istmo', 30.4, 32.4], ['Golfo de Suez', 29.7, 32.5], ['Golfo de Ácaba', 28.98, 34.67]],
  sinai: [['Jebel Musa', 28.54, 33.97], ['Har Karkom', 30.29, 34.75], ['Jebel al-Lawz', 28.65, 35.3]],
};
const cache = new Map();
export function montaCaminho(j, base) {
  if (cache.has(j.id)) return cache.get(j.id);
  const ps = j.paradas.map((p, i) => {
    // A travessia do mar não tem ponto único: o mapa mostra as hipóteses lado a lado
    const semPonto = j.id === 'exodo-sinai' && p.id === 'a3d18b2';
    const ll = semPonto ? null : p.ll || null;
    return { ...p, i, n: i + 1, nome: mai(p.nome), ll, hip: semPonto ? 'mar' : j.id === 'exodo-sinai' && p.id === 'abfba2a' ? 'sinai' : null,
      x: ll && px(ll[1]), y: ll && py(ll[0]), certeza: p.tipo === 'planejou' && p.raio === 0 ? 4 : STATUS[p.status],
      foraDaRota: p.tipo === 'passou' && p.modo !== 'mar' }; // cena de outros: aparece, mas a linha não vai até lá
  });
  const segs = []; let ant = null; const pares = {};
  for (const p of ps) {
    if (!p.ll || p.foraDaRota) continue;
    if (ant && Math.hypot(ant.x - p.x, ant.y - p.y) > 1e-5) {
      const chave = [ant.ll, p.ll].join('>'); const vez = (pares[chave] = (pares[chave] || 0) + 1) - 1;
      segs.push({ de: ant.i, ate: p.i, mar: p.modo === 'mar', plano: p.tipo === 'planejou', ...curva(ant, p, vez, base) });
    }
    if (p.tipo !== 'planejou') ant = p;
  }
  const r = { ...j, ps, segs };
  cache.set(j.id, r);
  return r;
}
function curva(a, b, vez, base) {
  const via = (b.via || []).map(([la, lo]) => [px(lo), py(la)]);
  const pts = [[a.x, a.y], ...via, [b.x, b.y]], mar = b.modo === 'mar';
  const custo = l => { let e = 0; for (let i = 2; i < l.length - 2; i++) if (ehTerra(base, l[i][0], l[i][1]) === mar) e++; return e; };
  const opcoes = [];
  if (!via.length) {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    for (const f of (mar ? [0.1, -0.1, 0.18, -0.18, 0.05, 0.28, -0.28, 0] : [0.11, 0.07, 0.04, 0])) {
      const g = f + Math.sign(f || 1) * vez * 0.09, c = [(a.x + b.x) / 2 - dy * g * 2, (a.y + b.y) / 2 + dx * g * 2], l = [];
      for (let i = 0; i <= 26; i++) { const t = i / 26, u = 1 - t; l.push([u * u * a.x + 2 * u * t * c[0] + t * t * b.x, u * u * a.y + 2 * u * t * c[1] + t * t * b.y]); }
      opcoes.push(l);
    }
  } else for (const tensao of [1, 0.6, 0.25, 0]) opcoes.push(suave(pts, tensao));
  let melhor = opcoes[0], cm = custo(melhor);
  for (const o of opcoes.slice(1)) { if (!cm) break; const c = custo(o); if (c < cm) { cm = c; melhor = o; } }
  return { pts: melhor, erro: cm, lado: via.length ? 1 + vez : 0, km: distancia(a.ll, b.ll) };
}
// Curva que passa por todos os pontos (Catmull-Rom), com tensão ajustável
function suave(p, s) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], z = p[i - 1] || a, c = p[i + 2] || b, d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tg = (q, r) => { const e = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [((r[0] - q[0]) / e) * d * 0.8 * s, ((r[1] - q[1]) / e) * d * 0.8 * s]; };
    const m1 = tg(z, b), m2 = tg(a, c), N = 14;
    for (let k = i ? 1 : 0; k <= N; k++) {
      const t = k / N, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = 3 * t2 - 2 * t3, h4 = t3 - t2;
      out.push([h1 * a[0] + h2 * m1[0] + h3 * b[0] + h4 * m2[0], h1 * a[1] + h2 * m1[1] + h3 * b[1] + h4 * m2[1]]);
    }
  }
  return out;
}
export const mesmoNome = (a, b) => norm(a) === norm(b);

export function apoioDe(caps, { lug }, citados) {
  const eps = [...new Set(caps.map(([k]) => epoca(k)))], ep = eps[0];
  const vale = id => eps.every(e => APOIO[e].includes(id)); // leitura que mistura épocas: só o que existia em todas
  return APOIO[ep].split(' ').filter(id => vale(id) && lug.lugares[id] && !citados.has(id)).map(id => {
    let [nome, , la, lo] = lug.lugares[id];
    if (ep === 'patriarcas' && id === 'a217d18') nome = 'Babel';
    return { id, nome, ll: [la, lo], x: px(lo), y: py(la) };
  }).filter(a => !citados.has(nomeChave(a.nome)));
}
export const nomeChave = n => '~' + norm(n);
export const ehNT = caps => bookIdx(caps[0][0]) >= bookIdx('MAT');
