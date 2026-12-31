// Planos: meus planos, catálogo com mini-faixas, temas, criação, detalhe e leitura do dia.
import { syncPush } from './push.js';
import { CATALOG, TOPICS, STUDIES, planUnits, buildPlan } from './plans.js';
import {
  S, $view, api, fail, toast, esc, ask, persist, prefs, savePrefs, setHeader, setTab, ICON,
  planInfo, planName, planDays, planDef, durationLabel, labelFor, minutes, wordsOf, toggleDay,
  toISO, fromISO, addDays, todayDate, fmtShort, fmtLong,
} from './core.js';
import { renderChapters, bindReader, fontButton } from './reader.js';
import { cercaTexto, fimHTML, ligaFim } from './leitura/leitura.js';
import { mapButton, ligaMapas } from './mapa/mapa.js';
import { ribbonHTML, planCover, chaptersRead } from './path.js';
import { isStudy, studyCards, studyIntro, studyPlanTop, studyDays, studyBefore, studyAfter, bindStudyPlan, bindStudyDay } from './estudos/estudo.js';

const span = p => (p.durations.length > 1 ? `${durationLabel(p.durations[0])} a ${durationLabel(p.durations[p.durations.length - 1])}` : `${p.durations[0]} dias`);
function planRow(p) {
  return `<a class="plan-row" href="#/novo/${p.id}">
    <h3>${esc(p.title)}</h3><span class="when">${span(p)}</span>
    <p class="desc">${esc(p.desc)}</p>
    ${ribbonHTML({ cover: planCover(p.id), thin: true })}</a>`;
}

export function viewPlans() {
  setHeader(null); setTab('read');
  const mine = S.me.plans;
  const groups = [...new Set(CATALOG.filter(p => !p.topic && !p.study).map(p => p.group))];
  $view.innerHTML = `
    <h1 class="page-title">Planos</h1>
    <p class="page-sub">Um pouco por dia. A faixa mostra que parte da Bíblia cada plano percorre.</p>
    ${mine.length ? `<h2 class="sec">Seus planos</h2><div class="mine">${mine.map(p => {
      const i = planInfo(p);
      const read = new Set(); Object.keys(p.done).forEach(d => (planDays(p)[d] || []).forEach(u => read.add(`${u[0]}:${u[1]}`)));
      return `<a href="#/plano/${p.id}"><h3>${esc(planName(p))}</h3>
        ${ribbonHTML({ read, cover: planCover(p.kind), thin: true })}
        <span class="muted small">${i.finished ? 'Concluído' : `Dia ${i.todayIdx + 1} de ${i.days.length}, ${i.pct}% lido${i.late ? `, ${i.late} ${i.late === 1 ? 'dia atrasado' : 'dias atrasados'}` : ''}`}${p.communityId ? '. Em grupo.' : '.'}</span></a>`;
    }).join('')}</div>` : ''}
    <h2 class="sec">Estudos ilustrados</h2>
    ${studyCards(STUDIES)}
    <h2 class="sec">Por tema, em 7 dias</h2>
    <div class="topics">${TOPICS.map(t => `<a class="topic" href="#/novo/${t.id}" style="--tc:${t.color}"><b>${esc(t.title)}</b><span>${esc(t.desc.split('.')[0])}</span></a>`).join('')}</div>
    ${groups.map(g => `<h2 class="sec">${g === 'Bíblia inteira' ? 'A Bíblia inteira' : g}</h2>
      <div class="plan-rows">${CATALOG.filter(p => p.group === g).map(planRow).join('')}</div>`).join('')}`;
}

function dayRow(plan, info, i) {
  const done = !!plan.done[i];
  const cls = ['day', done && 'is-done', i === info.idx && 'is-today', !done && i < info.idx && 'is-late'].filter(Boolean).join(' ');
  return `<li class="${cls}" data-day="${i}">
    <div class="num"><b>${i + 1}</b>${fmtShort(addDays(info.start, i))}</div>
    <div class="ref">${labelFor(S.books, info.days[i])}</div>
    <button class="check" data-toggle="${i}" aria-label="${done ? 'Desmarcar' : 'Marcar'} dia ${i + 1} como lido" aria-pressed="${done}">${ICON.check}</button>
  </li>`;
}
export function bindDayRows(plan) {
  $view.querySelectorAll('.day[data-day]').forEach(li => {
    li.onclick = async e => {
      const t = e.target.closest('[data-toggle]');
      if (t) { e.stopPropagation(); const p = toggleDay(plan, +t.dataset.toggle); S.render(true); await p; return; }
      location.hash = `#/plano/${plan.id}/dia/${li.dataset.day}`;
    };
  });
}

export function viewPlan(id) {
  const plan = S.me.plans.find(p => p.id === id);
  if (!plan) return location.replace('#/planos');
  setHeader(null); setTab('read');
  const info = planInfo(plan);
  const def = planDef(plan.kind);
  const read = new Set(); Object.keys(plan.done).forEach(d => (info.days[d] || []).forEach(u => read.add(`${u[0]}:${u[1]}`)));
  const study = isStudy(plan.kind);
  let html = study ? studyDays(plan, info) : '', lastMonth = '';
  if (!study) info.days.forEach((_, i) => {
    const m = addDays(info.start, i).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    if (m !== lastMonth) { html += `${lastMonth ? '</ul>' : ''}<h3 class="month">${m}</h3><ul class="days">`; lastMonth = m; }
    html += dayRow(plan, info, i);
  });
  const show = info.next === -1 ? info.todayIdx : info.next;
  $view.innerHTML = `
    <p><a class="link-btn" href="#/planos">‹ Planos</a></p>
    <div class="plan-head"><h1>${esc(planName(plan))}</h1><p class="muted" style="margin:0">${esc(def.desc)}</p>
      ${ribbonHTML({ read, cover: planCover(plan.kind), here: info.days[show]?.[0]?.[0] ?? null })}
      <p class="muted small">${info.doneCount} de ${info.days.length} dias lidos. Termina em ${addDays(info.start, info.days.length - 1).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}.</p></div>
    ${study ? studyPlanTop(plan, info, show) : ''}
    ${info.finished ? '' : `<a class="btn primary" style="margin-top:14px" href="#/plano/${plan.id}/dia/${show}">Ler o dia ${show + 1}</a>`}
    <div class="row" style="margin-top:10px">
      ${plan.communityId ? `<a class="btn secondary" href="#/comunidade/${plan.communityId}">Abrir o grupo</a>` : ''}
      ${info.late && !plan.communityId ? '<button class="btn secondary" id="catchup">Recomeçar daqui</button>' : ''}
    </div>
    ${html}${study ? '' : '</ul>'}
    <button class="btn secondary danger" id="delPlan" style="margin-top:28px">Excluir este plano</button>`;
  bindDayRows(plan);
  if (study) bindStudyPlan(plan, $view);
  const cu = document.getElementById('catchup');
  if (cu) cu.onclick = async () => {
    if (!await ask(`Você tem ${info.late} ${info.late === 1 ? 'dia atrasado' : 'dias atrasados'}. Mover o calendário para que a próxima leitura seja a de hoje? O que já foi lido continua marcado.`, 'Recomeçar daqui')) return;
    const start = toISO(addDays(todayDate(), -info.next));
    try { await api('PATCH', `/plans/${plan.id}`, { start }); plan.start = start; persist(); toast('Calendário ajustado'); S.render(true); } catch (e) { fail(e); }
  };
  document.getElementById('delPlan').onclick = async () => {
    const msg = plan.communityId ? `Excluir “${planName(plan)}”? Seu progresso também some do grupo.` : `Excluir “${planName(plan)}” e todo o progresso dele?`;
    if (!await ask(msg, 'Excluir plano', true)) return;
    try { await api('DELETE', `/plans/${plan.id}`); S.me.plans = S.me.plans.filter(p => p.id !== plan.id); persist(); toast('Plano excluído'); location.hash = '#/planos'; } catch (e) { fail(e); }
  };
}

// Prazo + início (plano pessoal e de grupo)
export function planConfigForm(def, sel) {
  const total = wordsOf(planUnits(S.books, def.id));
  const days = buildPlan(S.books, def.id, sel.days);
  const end = addDays(fromISO(sel.start), sel.days - 1);
  return `
    ${def.durations.length > 1 ? `<h2 class="sec">Em quanto tempo?</h2>
    <div class="choices cols">${def.durations.map(d => `<button type="button" class="choice" data-days="${d}" aria-pressed="${sel.days === d}"><b>${durationLabel(d)}</b><span>cerca de ${minutes(total / d)} min por dia</span></button>`).join('')}</div>` : ''}
    <div class="field"><label for="start">Começar em</label><input type="date" id="start" value="${sel.start}"></div>
    <p class="summary">São <b>${days.length} dias</b>, com cerca de <b>${minutes(total / days.length)} minutos</b> por dia. Termina em <b>${end.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</b>.</p>
    <h2 class="sec">${def.topic ? 'As leituras' : 'Os primeiros dias'}</h2>
    <ul class="days">${days.slice(0, def.topic ? 7 : 3).map((d, i) => `<li class="day preview"><div class="num"><b>${i + 1}</b></div><div class="ref">${labelFor(S.books, d, true)}</div></li>`).join('')}</ul>`;
}
export function bindPlanConfig(sel, redraw) {
  $view.querySelectorAll('[data-days]').forEach(b => (b.onclick = () => { sel.days = +b.dataset.days; redraw(); }));
  const st = document.getElementById('start');
  if (st) st.onchange = e => { if (e.target.value) { sel.start = e.target.value; redraw(); } };
}
export function viewNewConfig(id) {
  const def = CATALOG.find(p => p.id === id);
  if (!def) return location.replace('#/planos');
  setHeader(null); setTab('read');
  const sel = { days: def.def, start: toISO(todayDate()), name: '' };
  const draw = () => {
    $view.innerHTML = `<p><a class="link-btn" href="#/planos">‹ Planos</a></p>
      <div class="plan-head"><h1>${esc(def.title)}</h1><p class="lede muted" style="margin:0">${esc(def.desc)}</p>
      ${ribbonHTML({ cover: planCover(def.id) })}</div>${def.study ? studyIntro(def.id) : ''}` + planConfigForm(def, sel) + `
      <div class="field"><label for="pname">Nome do plano</label><input type="text" id="pname" placeholder="${esc(planName({ kind: def.id, days: sel.days }))}" value="${esc(sel.name)}" maxlength="60"></div>
      <button class="btn primary" id="create" style="margin-top:18px">Começar o plano</button>`;
    bindPlanConfig(sel, draw);
    if (def.study) bindStudyDay({ kind: def.id }, 0, $view);
    document.getElementById('pname').oninput = e => { sel.name = e.target.value.trim(); };
    document.getElementById('create').onclick = async e => {
      e.target.disabled = true;
      try {
        const plan = await api('POST', '/plans', { kind: def.id, days: sel.days, start: sel.start, name: sel.name });
        plan.done = {}; S.me.plans.push(plan); persist();
        prefs.activeId = plan.id; savePrefs(); syncPush();
        toast('Plano começado'); location.replace('#/');
      } catch (err) { fail(err); e.target.disabled = false; }
    };
  };
  draw();
}

// Capítulos da leitura do dia, sem repetir
const capitulosDe = dia => [...new Set(dia.map(([bi, c]) => `${S.books[bi].id}.${c}`))].map(x => x.split('.')).map(([k, c]) => [k, +c]);
export async function viewDay(id, i) {
  const plan = S.me.plans.find(p => p.id === id);
  if (!plan) return location.replace('#/planos');
  const info = planInfo(plan);
  i = Math.min(Math.max(0, i), info.days.length - 1);
  setHeader(`Dia ${i + 1} de ${info.days.length}`, `#/plano/${id}`); setTab('read');
  prefs.activeId = plan.id; savePrefs(); syncPush();
  $view.innerHTML = `<div class="reader-top"><span class="muted small grow" id="ondeLi">${esc(planName(plan))}, ${fmtLong(addDays(info.start, i))}</span>${mapButton(capitulosDe(info.days[i]))}${fontButton()}</div>
    ${isStudy(plan.kind) ? studyBefore(plan, i) : ''}
    <article class="reader"><div class="loading">Carregando…</div></article>`;
  bindReader($view);
  let html;
  try { html = await renderChapters(info.days[i]); }
  catch { html = '<p class="loading">O texto não carregou. Verifique a conexão e tente de novo.</p>'; }
  if (location.hash !== `#/plano/${id}/dia/${i}`) return;
  const done = !!plan.done[i];
  $view.querySelector('.reader').innerHTML = html;
  const caps = capitulosDe(info.days[i]);
  ligaMapas($view.querySelector('.reader'), true);
  cercaTexto($view.querySelector('.reader'), caps, { plano: true });
  if (isStudy(plan.kind)) { $view.insertAdjacentHTML('beforeend', studyAfter(plan, i)); bindStudyDay(plan, i, $view); }
  $view.insertAdjacentHTML('beforeend', `
    ${fimHTML(plan, i, done)}
    <div class="reader-end">
      <button class="btn ${done ? 'done' : 'primary'}" id="markDone">${done ? 'Dia lido ✓' : `Concluir o dia ${i + 1}`}</button>
      ${done && plan.communityId ? `<a class="btn secondary" href="#/comunidade/${plan.communityId}" id="verConversa">Ver a conversa do grupo</a>` : ''}
      <div class="row">
        ${i > 0 ? `<a class="btn secondary" href="#/plano/${id}/dia/${i - 1}">‹ Dia ${i}</a>` : ''}
        ${i < info.days.length - 1 ? `<a class="btn secondary" href="#/plano/${id}/dia/${i + 1}">Dia ${i + 2} ›</a>` : ''}
      </div>
    </div>`);
  const envia = ligaFim($view, plan, i, caps[0]);
  const praConversa = () => sessionStorage.setItem('comTab:' + plan.communityId, 'caminho');
  const vc = document.getElementById('verConversa'); if (vc) vc.onclick = praConversa;
  document.getElementById('markDone').onclick = async e => {
    const now = !plan.done[i];
    if (now) { e.target.disabled = true; if (!await envia()) { e.target.disabled = false; return; } }
    const p = toggleDay(plan, i, now);
    if (now) {
      if (Object.keys(plan.done).length < info.days.length) toast('Dia marcado como lido');
      if (plan.communityId) praConversa();
      location.hash = plan.communityId ? `#/comunidade/${plan.communityId}` : '#/';
    } else S.render(true);
    await p;
  };
}

// Botão "Ler": vai direto para a próxima leitura
export function goRead() {
  const plans = S.me.plans.filter(p => !planInfo(p).finished);
  const plan = plans.find(p => p.id === prefs.activeId) || plans[0];
  if (plan) { const i = planInfo(plan); location.replace(`#/plano/${plan.id}/dia/${i.next === -1 ? i.todayIdx : i.next}`); }
  else if (prefs.lastRead) location.replace(`#/biblia/${prefs.lastRead[0]}/${prefs.lastRead[1]}`);
  else location.replace('#/planos');
}
export { chaptersRead };
