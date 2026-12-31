// Lembretes agendados (roda a cada minuto pelo cron do Worker):
// - Hora da leitura: no horário escolhido pela pessoa, se ainda não leu hoje (ou "Sentimos sua falta" após dias parado);
// - Versículo do dia: ao meio-dia;
// - Ainda dá tempo: à noite, se ainda não leu hoje (lembra a sequência de dias).
// Cada lembrete sai no máximo uma vez por dia (tabela push_log), no fuso horário da pessoa.
import books from '../public/data/books.json';
import { buildPlan, planDef, durationLabel, labelFor, unitWords, votdFor } from '../public/js/plans.js';
import { drain } from './push.js';

const DEFAULT_TZ = 'America/Sao_Paulo';
const fmtCache = new Map();
// dia (AAAA-MM-DD) e minuto do dia no fuso da pessoa
export function localClock(tz, t = Date.now()) {
  let f = fmtCache.get(tz);
  if (!f) {
    try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch { f = localClockFmt(DEFAULT_TZ); }
    fmtCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
}
const localClockFmt = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayNum = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
const hm = s => { const [h, m] = String(s || '07:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

const planCache = new Map();
function planDays(kind, days) {
  const k = kind + ':' + days;
  if (!planCache.has(k)) { if (planCache.size > 40) planCache.clear(); planCache.set(k, buildPlan(books, kind, days)); }
  return planCache.get(k);
}
const planName = p => p.name || (planDef(p.kind).topic || planDef(p.kind).study ? planDef(p.kind).title : `${planDef(p.kind).title} em ${durationLabel(p.days)}`);

let votdCache = { day: null, text: null };
async function votdText(env, day) {
  if (votdCache.day === day) return votdCache;
  const ref = votdFor(new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)));
  const m = ref.match(/^(\S+) (\d+):(\d+)(?:-(\d+))?$/);
  const bi = books.findIndex(b => b.id === m[1]);
  let text = '';
  try {
    const res = await env.ASSETS.fetch(new Request(`https://assets.local/data/bible/${m[1]}.json`));
    const data = await res.json();
    text = data.chapters[+m[2] - 1].slice(+m[3] - 1, +(m[4] || m[3])).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  } catch { /* sem texto: manda só a referência */ }
  votdCache = { day, text, ref: `${books[bi]?.name || m[1]} ${m[2]}:${m[3]}${m[4] ? '–' + m[4] : ''}` };
  return votdCache;
}

// Situação de leitura da pessoa hoje
function readingState(plans, doneRows, activity, tz, today) {
  const doneDays = new Set(doneRows.map(d => localClock(tz, d.done_at).day));
  const readToday = doneDays.has(today) || (!plans.length && activity.has(today));
  // sequência de dias seguidos com leitura (até ontem, se ainda não leu hoje)
  let streak = 0;
  for (let d = dayNum(today) - (readToday ? 0 : 1); ; d--) {
    const iso = new Date(d * 86400000).toISOString().slice(0, 10);
    if (doneDays.has(iso)) streak++; else break;
  }
  const lastRead = doneRows.length ? Math.max(...doneRows.map(d => d.done_at)) : null;
  const away = lastRead ? dayNum(today) - dayNum(localClock(tz, lastRead).day) : null;
  return { readToday, streak, away };
}
function pickPlan(plans, doneRows, active) {
  const info = plans.map(p => {
    const days = planDays(p.kind, p.days);
    const done = new Set(doneRows.filter(d => d.plan_id === p.id).map(d => d.day));
    return { p, days, done, finished: done.size >= days.length, last: Math.max(0, ...doneRows.filter(d => d.plan_id === p.id).map(d => d.done_at)) };
  });
  const open = info.filter(i => !i.finished);
  return open.find(i => i.p.id === active) || open.sort((a, b) => b.last - a.last || b.p.created_at - a.p.created_at)[0] || null;
}

function readMessage(kind, pl, st, today) {
  if (!pl) return {
    title: kind === 'evening' ? 'Ainda dá tempo 🌙' : 'Hora da Palavra 📖',
    body: 'Que tal começar um plano de leitura? Poucos minutos por dia e você lê a Bíblia inteira.',
    url: '#/planos', tag: 'leitura',
  };
  const idx = dayNum(today) - dayNum(pl.p.start);
  if (idx < 0) return null; // plano ainda não começou
  const next = pl.days.findIndex((_, i) => !pl.done.has(i));
  const late = [...Array(Math.min(idx, pl.days.length)).keys()].filter(i => !pl.done.has(i)).length;
  const units = pl.days[next];
  const label = labelFor(books, units, true);
  const mins = Math.max(1, Math.round(units.reduce((a, u) => a + unitWords(books, u), 0) / 180));
  const url = `#/plano/${pl.p.id}/dia/${next}`;
  const what = `Dia ${next + 1} de ${planName(pl.p)}: ${label} (${mins} min).`;
  if (kind === 'evening') return {
    title: 'Ainda dá tempo 🌙',
    body: st.streak > 1 ? `Leia hoje e mantenha sua sequência de ${st.streak} dias. ${label}, ${mins} min.` : `Antes de dormir, ${mins} minutos com Deus: ${label}.`,
    url, tag: 'leitura', urgency: 'high',
  };
  if (st.away >= 2) return { title: 'Sentimos sua falta 🙏', body: `Faz ${st.away} dias sem leitura. Volte hoje: ${what}`, url, tag: 'leitura', urgency: 'high' };
  return { title: 'Hora da leitura 📖', body: what + (late > 1 ? ` Você tem ${late} dias para pôr em dia.` : ''), url, tag: 'leitura' };
}

export async function runSchedule(env, t = Date.now()) {
  const settings = (await env.DB.prepare('SELECT s.* FROM user_settings s WHERE EXISTS (SELECT 1 FROM push_subs p WHERE p.user_id = s.user_id)').all()).results;
  if (!settings.length) return 0;
  const since = new Date(t - 2 * 86400000).toISOString().slice(0, 10);
  const logged = new Set((await env.DB.prepare('SELECT user_id, kind, day FROM push_log WHERE day >= ?').bind(since).all()).results.map(r => `${r.user_id}|${r.kind}|${r.day}`));
  // quem tem lembrete vencendo agora
  const due = [];
  for (const s of settings) {
    const { day, min } = localClock(s.tz || DEFAULT_TZ, t);
    const slots = [];
    if (s.remind_read) slots.push(['read', hm(s.reminder), 120]);
    if (s.remind_votd) slots.push(['votd', 12 * 60, 120]);
    if (s.remind_evening && hm(s.reminder) < 19 * 60 + 30) slots.push(['evening', 20 * 60 + 30, 90]);
    for (const [kind, at, win] of slots) if (min >= at && min < at + win && !logged.has(`${s.user_id}|${kind}|${day}`)) due.push({ s, kind, day });
  }
  if (!due.length) return 0;
  const users = [...new Set(due.filter(d => d.kind !== 'votd').map(d => d.s.user_id))];
  let plans = [], doneRows = [], acts = [];
  if (users.length) {
    const q = 'SELECT value FROM json_each(?)', lista = JSON.stringify(users); // num parâmetro só: o D1 aceita no máximo 100
    [plans, doneRows, acts] = (await env.DB.batch([
      env.DB.prepare(`SELECT * FROM plans WHERE user_id IN (${q})`).bind(lista),
      env.DB.prepare(`SELECT d.plan_id, d.day, d.done_at, p.user_id FROM plan_days d JOIN plans p ON p.id = d.plan_id WHERE p.user_id IN (${q})`).bind(lista),
      env.DB.prepare(`SELECT user_id, day FROM activity_days WHERE day >= ? AND user_id IN (${q})`).bind(since, lista),
    ])).map(r => r.results);
  }
  const logs = [];
  let n = 0;
  for (const { s, kind, day } of due) {
    logs.push(env.DB.prepare('INSERT OR IGNORE INTO push_log (user_id, kind, day) VALUES (?, ?, ?)').bind(s.user_id, kind, day));
    let msg;
    if (kind === 'votd') {
      const v = await votdText(env, day);
      msg = { title: 'Versículo do dia ✨', body: v.text ? `“${v.text.length > 170 ? v.text.slice(0, 168) + '…' : v.text}” ${v.ref}` : v.ref, url: '#/', tag: 'versiculo' };
    } else {
      const myPlans = plans.filter(p => p.user_id === s.user_id);
      const myDone = doneRows.filter(d => d.user_id === s.user_id);
      const st = readingState(myPlans, myDone, new Set(acts.filter(a => a.user_id === s.user_id).map(a => a.day)), s.tz || DEFAULT_TZ, day);
      if (st.readToday) continue; // já leu: nada de insistir
      msg = readMessage(kind, pickPlan(myPlans, myDone, s.active_plan), st, day);
    }
    if (msg) { n++; logs.push(env.DB.prepare('INSERT INTO push_queue (id, user_id, tag, payload, created_at, tries) VALUES (?, ?, ?, ?, ?, 0)').bind(crypto.randomUUID(), s.user_id, msg.tag || null, JSON.stringify(msg), t)); }
  }
  for (let i = 0; i < logs.length; i += 200) await env.DB.batch(logs.slice(i, i + 200));
  return n;
}

// Cron do Worker: lembretes + fila de envio + limpeza
export async function cron(env, t = Date.now()) {
  try { await runSchedule(env, t); } catch (e) { console.error('lembretes', e); } // a fila segue mesmo com erro aqui
  await drain(env, 15);
  if (new Date(t).getUTCMinutes() === 7) await env.DB.batch([
    env.DB.prepare('DELETE FROM push_log WHERE day < ?').bind(new Date(t - 4 * 86400000).toISOString().slice(0, 10)),
    env.DB.prepare('DELETE FROM push_queue WHERE created_at < ?').bind(t - 2 * 86400000),
  ]);
}
