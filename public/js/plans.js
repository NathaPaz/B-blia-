// Planos de leitura: ordem dos capítulos + divisão em dias balanceada pelo tamanho do texto.

// Ordem cronológica aproximada (por capítulos). Cada item: "LIVRO inicio-fim" ou "LIVRO cap".
const CHRONO = `
GEN 1-11; JOB 1-42; GEN 12-50; EXO 1-40; LEV 1-27; NUM 1-36; DEU 1-34; PSA 90;
JOS 1-24; JDG 1-21; RUT 1-4; 1SA 1-31; 1CH 1-10; 2SA 1-4; 1CH 11-12; 2SA 5-6; 1CH 13-16;
2SA 7; 1CH 17; 2SA 8-10; 1CH 18-20; 2SA 11-12; PSA 51; PSA 32; 2SA 13-15; PSA 3; 2SA 16-24;
1CH 21-29; PSA 1-2; PSA 4-31; PSA 33-50; PSA 52-89; PSA 91-150;
1KI 1-4; 2CH 1; PRO 1-31; 1KI 5-8; 2CH 2-7; 1KI 9-11; 2CH 8-9; SNG 1-8; ECC 1-12;
1KI 12-14; 2CH 10-12; 1KI 15-16; 2CH 13-17; 1KI 17-22; 2CH 18-20; 2KI 1-8; OBA 1; 2CH 21-22;
2KI 9-11; 2CH 23; 2KI 12; 2CH 24; JOL 1-3; 2KI 13-14; 2CH 25; JON 1-4; AMO 1-9; 2KI 15;
2CH 26-27; HOS 1-14; ISA 1-39; MIC 1-7; 2KI 16-17; 2CH 28; 2KI 18-20; 2CH 29-32; ISA 40-66;
NAM 1-3; 2KI 21; 2CH 33; ZEP 1-3; 2KI 22-23; 2CH 34-35; HAB 1-3; JER 1-52; 2KI 24-25; 2CH 36;
LAM 1-5; EZK 1-48; DAN 1-12; EZR 1-6; HAG 1-2; ZEC 1-14; EST 1-10; EZR 7-10; NEH 1-13; MAL 1-4;
MAT 1-28; MRK 1-16; LUK 1-24; JHN 1-21; ACT 1-14; JAS 1-5; ACT 15; GAL 1-6; ACT 16-17;
1TH 1-5; 2TH 1-3; ACT 18-19; 1CO 1-16; 2CO 1-13; ACT 20; ROM 1-16; ACT 21-28;
EPH 1-6; PHP 1-4; COL 1-4; PHM 1; 1TI 1-6; TIT 1-3; 1PE 1-5; HEB 1-13; 2TI 1-4; 2PE 1-3;
JUD 1; 1JN 1-5; 2JN 1; 3JN 1; REV 1-22`;

// books: [{id, name, abbr, nt, words:[...]}] (data/books.json)
const ix = (books, code) => books.findIndex(b => b.id === code);

// Capítulos de um intervalo de livros na ordem canônica, ex.: range(books, 'GEN', 'DEU')
function range(books, from, to = from, skip = []) {
  const seq = [];
  for (let bi = ix(books, from); bi <= ix(books, to); bi++) {
    if (skip.includes(books[bi].id)) continue;
    books[bi].words.forEach((_, ci) => seq.push([bi, ci + 1]));
  }
  return seq;
}
function chrono(books) {
  const seq = [];
  for (const part of CHRONO.split(';')) {
    const [code, r] = part.trim().split(/\s+/);
    const [a, b] = r.split('-').map(Number);
    for (let c = a; c <= (b || a); c++) seq.push([ix(books, code), c]);
  }
  return seq;
}
const GOSPELS = ['MAT', 'MRK', 'LUK', 'JHN'];

// Catálogo de planos. Cada plano tem uma ou mais "trilhas"; cada trilha é dividida
// no mesmo número de dias e a leitura do dia junta um trecho de cada trilha.
export const CATALOG = [
  { id: 'canon', group: 'Bíblia inteira', title: 'Bíblia toda', desc: 'De Gênesis a Apocalipse, na ordem dos livros', durations: [90, 182, 365, 730], def: 365,
    tracks: [b => range(b, 'GEN', 'REV')] },
  { id: 'chrono', group: 'Bíblia inteira', title: 'Bíblia cronológica', desc: 'Na ordem em que os fatos aconteceram: Jó junto de Gênesis, Salmos com Davi, profetas com os reis, cartas dentro de Atos', durations: [90, 182, 365, 730], def: 365,
    tracks: [chrono] },
  { id: 'ot-nt', group: 'Bíblia inteira', title: 'Antigo e Novo juntos', desc: 'Todo dia um trecho do Antigo e um do Novo Testamento', durations: [182, 365, 730], def: 365,
    tracks: [b => range(b, 'GEN', 'MAL'), b => range(b, 'MAT', 'REV')] },
  { id: 'balanced', group: 'Bíblia inteira', title: 'Bíblia equilibrada', desc: 'Todo dia Antigo Testamento, Novo Testamento e um salmo ou provérbio', durations: [365, 730], def: 365,
    tracks: [b => range(b, 'GEN', 'MAL', ['PSA', 'PRO']), b => range(b, 'MAT', 'REV'), b => [...range(b, 'PSA'), ...range(b, 'PRO')]] },

  { id: 'nt', group: 'Testamentos', title: 'Novo Testamento', desc: 'De Mateus a Apocalipse', durations: [30, 90, 182, 260], def: 90,
    tracks: [b => range(b, 'MAT', 'REV')] },
  { id: 'ot', group: 'Testamentos', title: 'Antigo Testamento', desc: 'De Gênesis a Malaquias', durations: [182, 365, 730], def: 365,
    tracks: [b => range(b, 'GEN', 'MAL')] },
  { id: 'nt-chrono', group: 'Testamentos', title: 'Atos e cartas em ordem cronológica', desc: 'A história da igreja primitiva, com cada carta lida no momento em que foi escrita', durations: [30, 60, 90], def: 60,
    tracks: [b => chrono(b).filter(([bi]) => b[bi].nt && !GOSPELS.includes(b[bi].id))] },

  { id: 'gospels', group: 'Livros e temas', title: 'Os quatro Evangelhos', desc: 'A vida de Jesus em Mateus, Marcos, Lucas e João', durations: [30, 60, 89], def: 30,
    tracks: [b => range(b, 'MAT', 'JHN')] },
  { id: 'paul', group: 'Livros e temas', title: 'Cartas de Paulo', desc: 'De Romanos a Filemom', durations: [21, 30, 60], def: 30,
    tracks: [b => range(b, 'ROM', 'PHM')] },
  { id: 'psalms', group: 'Livros e temas', title: 'Salmos', desc: 'Os 150 salmos', durations: [30, 75, 150], def: 150,
    tracks: [b => range(b, 'PSA')] },
  { id: 'proverbs', group: 'Livros e temas', title: 'Provérbios em 31 dias', desc: 'Um capítulo por dia, um para cada dia do mês', durations: [31], def: 31,
    tracks: [b => range(b, 'PRO')] },
  { id: 'torah', group: 'Livros e temas', title: 'Pentateuco', desc: 'Os cinco livros de Moisés, de Gênesis a Deuteronômio', durations: [30, 60, 90], def: 60,
    tracks: [b => range(b, 'GEN', 'DEU')] },
  { id: 'history', group: 'Livros e temas', title: 'Livros históricos', desc: 'De Josué a Ester: a conquista, os juízes, os reis e o exílio', durations: [60, 90, 180], def: 90,
    tracks: [b => range(b, 'JOS', 'EST')] },
  { id: 'poetry', group: 'Livros e temas', title: 'Livros poéticos', desc: 'Jó, Salmos, Provérbios, Eclesiastes e Cantares', durations: [60, 90, 120], def: 90,
    tracks: [b => range(b, 'JOB', 'SNG')] },
  { id: 'prophets', group: 'Livros e temas', title: 'Profetas', desc: 'De Isaías a Malaquias', durations: [60, 90, 182], def: 90,
    tracks: [b => range(b, 'ISA', 'MAL')] },
];

// Planos por tema: cada dia é uma lista de passagens ("SL 23", "MAT 6:25-34", "1JN 1:5-2:2")
const T = (id, title, color, desc, days) =>
  ({ id, group: 'Temas', topic: true, title, color, desc, durations: [days.length], def: days.length, fixed: days });
export const TOPICS = [
  T('t-ansiedade', 'Ansiedade', 'var(--g-prof)', 'Sete dias entregando a Deus as preocupações', ['PSA 23', 'MAT 6:25-34', 'PHP 4:4-9', '1PE 5:6-11', 'ISA 41:8-13', 'PSA 46', 'JHN 14:1-27']),
  T('t-amor', 'Amor', 'var(--g-poe)', 'O amor de Deus por nós e o nosso amor pelos outros', ['1CO 13', '1JN 4:7-21', 'JHN 15:9-17', 'ROM 8:31-39', 'LUK 10:25-37', 'EPH 3:14-21', 'JHN 3:1-21']),
  T('t-cura', 'Cura', 'var(--g-at)', 'Promessas e histórias de cura e restauração', ['PSA 103', 'ISA 53', 'MRK 5:21-43', 'JAS 5:13-18', 'PSA 30', 'MAT 8:1-17', 'REV 21:1-7']),
  T('t-esperanca', 'Esperança', 'var(--g-ev)', 'Para quem está esperando o agir de Deus', ['PSA 27', 'ISA 40:21-31', 'LAM 3:19-33', 'ROM 5:1-5', 'ROM 8:18-28', 'PSA 130', 'HEB 11:1-16']),
  T('t-medo', 'Medo', 'var(--g-cart)', 'Coragem para os dias difíceis', ['JOS 1:1-9', 'PSA 91', 'ISA 43:1-7', 'MAT 14:22-33', '2TI 1:3-14', 'PSA 56', 'MRK 4:35-41']),
  T('t-raiva', 'Raiva', 'var(--g-hist)', 'Domínio próprio e mansidão', ['EPH 4:17-32', 'JAS 1:19-27', 'PRO 15:1-18', 'MAT 5:21-26', 'PSA 37:1-11', 'ROM 12:14-21', 'GAL 5:16-26']),
  T('t-tristeza', 'Tristeza', 'var(--g-ap)', 'Consolo para quando o coração está pesado. Se a tristeza não passa, converse com alguém de confiança ou ligue 188 (CVV).', ['PSA 42', '1KI 19:1-18', 'PSA 34', 'MAT 11:25-30', '2CO 4:7-18', 'PSA 40:1-5', 'ISA 61:1-3']),
  T('t-perdao', 'Perdão', 'var(--g-lei)', 'Receber e oferecer perdão', ['MAT 18:21-35', 'LUK 15:11-32', 'PSA 51', 'COL 3:12-17', 'GEN 45:1-15', '1JN 1:5-2:2', 'LUK 23:32-43']),
  T('t-gratidao', 'Gratidão', 'var(--g-ev)', 'Um coração agradecido em todo tempo', ['PSA 100', 'PSA 136', 'LUK 17:11-19', '1TH 5:12-24', 'PHP 4:10-20', 'PSA 116', 'HAB 3:17-19']),
  T('t-familia', 'Família', 'var(--g-lei)', 'A Palavra de Deus dentro de casa', ['PSA 127; PSA 128', 'EPH 5:21-6:4', 'DEU 6:1-9', 'PRO 31:10-31', 'RUT 1', 'JOS 24:14-15; COL 3:18-21', '1PE 3:1-12']),
  T('t-fe', 'Fé', 'var(--g-at)', 'Confiar em Deus mesmo sem ver', ['HEB 11:17-40', 'GEN 22:1-19', 'MRK 9:14-29', 'ROM 4:16-25', 'JAS 2:14-26', 'MAT 15:21-28', 'JHN 20:24-31']),
  T('t-sabedoria', 'Sabedoria', 'var(--g-ap)', 'Pedir e viver a sabedoria que vem do alto', ['PSA 1', 'PRO 1:1-7; PRO 2', '1KI 3', 'PRO 3', 'JAS 1:1-8; JAS 3:13-18', '1CO 1:18-31', 'ECC 12']),
];
CATALOG.push(...TOPICS);

// Estudos: planos com texto, ilustração e reflexão próprios (o conteúdo fica em js/estudos/)
// SINAIS: cada item é a passagem do dia, na ordem das partes do estudo.
const SINAIS = [
  'JHN 2:1-11', 'LUK 5:1-11', 'MAT 14:13-21', 'MAT 15:29-39', 'MAT 17:24-27',
  'MAT 8:14-17', 'JHN 5:1-15', 'MRK 2:1-12', 'MAT 12:9-14', 'LUK 13:10-17', 'LUK 14:1-6',
  'MAT 8:1-4', 'MRK 5:24-34', 'MRK 7:31-37', 'LUK 17:11-19',
  'MAT 9:27-31', 'MRK 8:22-26', 'JHN 9:1-11', 'MRK 10:46-52',
  'MRK 1:21-28', 'MAT 12:22-29', 'MAT 9:32-34', 'MRK 5:1-20', 'MRK 9:14-29',
  'JHN 4:46-54', 'MAT 8:5-13', 'MAT 15:21-28',
  'MAT 8:23-27', 'MAT 14:22-33',
  'LUK 7:11-17', 'MRK 5:21-24; MRK 5:35-43', 'JHN 11:17-44',
  'MRK 11:12-14; MRK 11:20-25', 'LUK 22:47-53', 'JHN 21:1-14'];
// UM ANO: três trilhas. O Antigo Testamento segue a história; cada estação do ano abre com um Evangelho;
// e todo dia tem um trecho de oração ou sabedoria.
const seqOf = (b, list) => list.flatMap(x => { const [f, t] = x.split('-'); return range(b, f, t || f); });
const ANO = [
  b => seqOf(b, ['GEN-RUT', '1SA-2KI', 'ISA', 'JER-LAM', 'HOS-ZEP', 'EZK', 'DAN', '1CH-2CH', 'EZR', 'HAG-ZEC', 'EST', 'NEH', 'MAL', 'JOB']),
  b => seqOf(b, ['LUK', 'ACT', 'JAS', 'GAL', 'MRK', '1PE-2PE', 'ROM', '1CO-2CO', 'MAT', 'HEB', 'EPH-COL', '1TH-PHM', 'JHN', '1JN-JUD', 'REV']),
  b => seqOf(b, ['PSA', 'PRO', 'ECC', 'SNG']),
];
export const STUDIES = [
  { id: 'e-sinais', group: 'Estudos', study: true, title: 'Os sinais de Jesus', color: 'var(--g-ev)', desc: '35 milagres em 35 dias, cada um com uma cena para tocar, o contexto da época e um passo para o dia', durations: [35], def: 35, fixed: SINAIS },
  { id: 'e-ano', group: 'Estudos', study: true, title: 'Um ano na Palavra', color: 'var(--g-lei)', desc: 'A Bíblia toda em 365 dias, com uma reflexão curta por dia e um tema por semana', durations: [365], def: 365, tracks: ANO },
];
CATALOG.push(...STUDIES);

// "MAT 6:25-34" | "PSA 23" | "PSA 127-128" | "1JN 1:5-2:2" -> unidades
export function parseRef(books, ref) {
  const out = [];
  for (const part of ref.split(';')) {
    const m = part.trim().match(/^(\w+)\s+(\d+)(?::(\d+))?(?:-(\d+)(?::(\d+))?)?$/);
    if (!m) throw new Error('Referência inválida: ' + part);
    const bi = ix(books, m[1]);
    const c1 = +m[2], v1 = m[3] ? +m[3] : null;
    let c2 = c1, v2 = null;
    if (m[4] && m[5]) { c2 = +m[4]; v2 = +m[5]; }
    else if (m[4]) { if (v1) v2 = +m[4]; else c2 = +m[4]; }
    for (let c = c1; c <= c2; c++) {
      const n = books[bi].verses[c - 1];
      const a = c === c1 && v1 ? v1 : 1;
      const b = c === c2 && v2 ? v2 : (c === c1 && v1 && !v2 && c2 === c1 ? v1 : n);
      out.push(a === 1 && b === n ? [bi, c] : [bi, c, a, b]);
    }
  }
  return out;
}

// Versículo do dia: um por dia do ano (repete a lista em ciclo)
export const VOTD = ['JHN 3:16', 'PSA 23:1', 'PHP 4:13', 'JER 29:11', 'ROM 8:28', 'PRO 3:5-6', 'ISA 41:10', 'MAT 11:28', 'JOS 1:9', 'PSA 46:1',
  'ROM 12:2', '2CO 5:17', 'GAL 2:20', 'EPH 2:8-9', 'PHP 4:6-7', 'HEB 11:1', 'JAS 1:5', '1PE 5:7', '1JN 1:9', 'REV 21:4',
  'PSA 119:105', 'PSA 37:4', 'PSA 27:1', 'PSA 34:8', 'PSA 51:10', 'PSA 91:1-2', 'PSA 121:1-2', 'PSA 139:14', 'PRO 16:3', 'PRO 18:10',
  'PRO 27:17', 'ISA 40:31', 'ISA 26:3', 'ISA 43:2', 'ISA 53:5', 'LAM 3:22-23', 'MIC 6:8', 'ZEP 3:17', 'MAT 5:14', 'MAT 6:33',
  'MAT 7:7', 'MAT 28:20', 'MRK 10:27', 'LUK 1:37', 'JHN 1:5', 'JHN 8:12', 'JHN 10:10', 'JHN 14:6', 'JHN 14:27', 'JHN 15:5',
  'JHN 16:33', 'ACT 1:8', 'ROM 5:8', 'ROM 8:1', 'ROM 8:38-39', 'ROM 10:9', 'ROM 15:13', '1CO 10:13', '1CO 13:4-5', '1CO 16:14',
  '2CO 12:9', 'GAL 5:22-23', 'GAL 6:9', 'EPH 3:20', 'EPH 4:32', 'EPH 6:10', 'PHP 1:6', 'COL 3:23', '1TH 5:16-18', '2TI 1:7',
  '2TI 3:16', 'HEB 4:12', 'HEB 12:1-2', 'HEB 13:8', 'JAS 1:2-3', '1PE 2:9', '1JN 4:18', '1JN 4:19', 'DEU 31:8', 'NUM 6:24-26',
  'PSA 16:11', 'PSA 19:14', 'PSA 55:22', 'PSA 62:1-2', 'PSA 73:26', 'PSA 90:12', 'PSA 103:2', 'PSA 118:24', 'PSA 143:8', 'PSA 147:3',
  'ISA 9:6', 'ISA 55:8-9', 'ISA 60:1', 'JER 33:3', 'EZK 36:26', 'HAB 3:19', 'MAT 5:16', 'MAT 22:37-39', 'LUK 6:31', 'JHN 13:34'];
export function votdFor(date) {
  const start = new Date(date.getFullYear(), 0, 0);
  const doy = Math.floor((date - start) / 86400000);
  return VOTD[(doy + date.getFullYear()) % VOTD.length];
}

export const planDef = id => CATALOG.find(p => p.id === id) || CATALOG[0];

export function durationLabel(n) {
  return { 30: '1 mês', 60: '2 meses', 90: '3 meses', 182: '6 meses', 365: '1 ano', 730: '2 anos' }[n] || `${n} dias`;
}

// Uma unidade é [livro, capítulo] ou [livro, capítulo, versoInicial, versoFinal].
export function unitWords(books, [bi, c, v1, v2]) {
  const w = books[bi].words[c - 1];
  if (!v1) return w;
  return (w * (v2 - v1 + 1)) / books[bi].verses[c - 1];
}

// Se houver menos capítulos do que dias, divide os capítulos maiores em trechos de versículos,
// para que todo dia tenha leitura desta trilha.
function ensureUnits(books, seq, days) {
  seq = seq.slice();
  while (seq.length < days) {
    let best = -1, bw = -1;
    seq.forEach((u, i) => {
      const n = u[2] ? u[3] - u[2] + 1 : books[u[0]].verses[u[1] - 1];
      const w = unitWords(books, u);
      if (n > 1 && w > bw) { bw = w; best = i; }
    });
    if (best < 0) break;
    const [bi, c, v1 = 1, v2 = books[bi].verses[c - 1]] = seq[best];
    const mid = Math.floor((v1 + v2) / 2);
    seq.splice(best, 1, [bi, c, v1, mid], [bi, c, mid + 1, v2]);
  }
  return seq;
}

// Junta trechos seguidos do mesmo capítulo; se cobrirem o capítulo todo, vira capítulo inteiro.
function mergeUnits(books, units) {
  const out = [];
  for (const u of units) {
    const p = out[out.length - 1];
    if (p && u[2] && p[2] && p[0] === u[0] && p[1] === u[1] && u[2] === p[3] + 1) p[3] = u[3];
    else out.push(u.slice());
  }
  return out.map(u => (u[2] === 1 && u[3] === books[u[0]].verses[u[1] - 1] ? [u[0], u[1]] : u));
}

// Divide a sequência em `days` dias, equilibrando a quantidade de palavras.
export function splitIntoDays(books, seq, days) {
  seq = ensureUnits(books, seq, days);
  const w = seq.map(u => unitWords(books, u));
  const total = w.reduce((a, b) => a + b, 0);
  const out = [];
  let i = 0, cum = 0;
  for (let d = 0; d < days; d++) {
    const left = days - d;
    const target = (total * (d + 1)) / days;
    const day = [];
    const minTake = seq.length - i > left - 1 ? 1 : 0;
    while (i < seq.length) {
      const canTake = seq.length - i > Math.max(0, left - 1);
      if (!canTake && day.length >= minTake) break;
      if (day.length >= minTake && cum + w[i] / 2 > target) break;
      day.push(seq[i]); cum += w[i]; i++;
    }
    out.push(day);
  }
  while (i < seq.length) { out[out.length - 1].push(seq[i]); i++; }
  return out.map(d => mergeUnits(books, d));
}

// unidades -> "Gn 1–3; Sl 119:1–88"
export function labelFor(books, units, long = false) {
  const groups = [];
  for (const u of units) {
    const g = groups[groups.length - 1];
    if (!u[2] && g && !g.part && g.bi === u[0] && g.end === u[1] - 1) g.end = u[1];
    else groups.push({ bi: u[0], start: u[1], end: u[1], part: u[2] ? `:${u[2]}–${u[3]}` : '' });
  }
  return groups
    .map(g => `${long ? books[g.bi].name : books[g.bi].abbr} ${g.start}${g.part || (g.end > g.start ? '–' + g.end : '')}`)
    .join('; ');
}

export function buildPlan(books, id, days) {
  const def = planDef(id);
  if (def.fixed) return def.fixed.map(r => parseRef(books, r));
  const parts = def.tracks.map(t => splitIntoDays(books, t(books), days));
  return Array.from({ length: days }, (_, d) => parts.flatMap(p => p[d]));
}
// todas as unidades de um plano (para calcular o tempo de leitura)
export function planUnits(books, id) {
  const def = planDef(id);
  return def.fixed ? def.fixed.flatMap(r => parseRef(books, r)) : def.tracks.flatMap(t => t(books));
}
