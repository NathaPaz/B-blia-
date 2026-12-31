// Planos: meus planos, catálogo com mini-faixas, temas, criação, detalhe e leitura do dia.
import { syncPush } from './push.js';
import { CATALOG, TOPICS, STUDIES, planUnits, buildPlan } from './plans.js';
import {
  S, $view, api, fail, toast, esc, ask, persist, prefs, savePrefs, setHeader, setTab, ICON,
  sheet, verseRef, planInfo, planName, planDays, planDef, durationLabel, labelFor, minutes, wordsOf, toggleDay,
  toISO, fromISO, addDays, todayDate, fmtShort, fmtLong,
} from './core.js';
import { renderChapters, bindReader, fontButton } from './reader.js';
import { cercaTexto, fimHTML, ligaFim } from './leitura/leitura.js';
import { mapButton, ligaMapas } from './mapa/mapa.js';
import { simbolo } from './estudos/cenas.js';
import { ribbonHTML, planCover, chaptersRead } from './path.js';
import { isStudy, studyCards, studyIntro, studyPlanTop, studyDays, studyBefore, studyAfter, bindStudyPlan, bindStudyDay, studyThumb, certificado } from './estudos/estudo.js';

const span = p => (p.durations.length > 1 ? `${durationLabel(p.durations[0])} a ${durationLabel(p.durations[p.durations.length - 1])}` : `${p.durations[0]} dias`);
function planRow(p) {
  return `<a class="plan-row" href="#/novo/${p.id}">
    <h3>${esc(p.title)}</h3><span class="when">${span(p)}</span>
    <p class="desc">${esc(p.desc)}</p>
    ${ribbonHTML({ cover: planCover(p.id), thin: true })}</a>`;
}

/* ---------- escolher por perguntas ---------- */
const TEMPO = [[6, '5 min'], [12, '10 min'], [22, '20 min'], [45, '30 min ou mais']];
const BUSCA = [
  ['jesus', 'Conhecer Jesus', ['gospels', 'e-sinais', 'nt']], ['dificil', 'Passar por um tempo difícil', ['t-ansiedade', 'psalms', 't-esperanca']],
  ['tudo', 'Ler a Bíblia toda', ['e-ano', 'chrono', 'ot-nt', 'canon']], ['orar', 'Orar com a Bíblia', ['psalms', 't-gratidao', 'proverbs']],
  ['vida', 'Conselhos para o dia a dia', ['proverbs', 't-familia', 't-sabedoria']], ['estudar', 'Entender melhor a fé', ['paul', 'nt-chrono', 'torah']],
];
const porDia = (id, d) => minutes(wordsOf(planUnits(S.books, id)) / d);
function sugere(busca, tempo) {
  return BUSCA.find(b => b[0] === busca)[2].map(id => {
    const p = CATALOG.find(x => x.id === id);
    // o prazo mais curto que cabe no tempo da pessoa; se nenhum couber, o mais longo
    const d = p.durations.slice().sort((a, b) => a - b).find(x => porDia(id, x) <= tempo) || Math.max(...p.durations);
    return { p, d, min: porDia(id, d) };
  }).sort((a, b) => (a.min > tempo) - (b.min > tempo)).slice(0, 3);
}
const escolha = { busca: '', tempo: 12 };
const escolheHTML = () => `<div class="escolhe"><h2>O que você procura agora?</h2>
  <div class="sg-ideias">${BUSCA.map(([k, n]) => `<button data-busca="${k}" aria-pressed="${escolha.busca === k}">${n}</button>`).join('')}</div>
  ${escolha.busca ? `<h3>Quanto tempo você tem por dia?</h3><div class="alterna">${TEMPO.map(([v, n]) => `<button data-tempo="${v}" aria-pressed="${escolha.tempo === v}">${n}</button>`).join('')}</div>
    <ul class="combina">${sugere(escolha.busca, escolha.tempo).map(({ p, d, min }) => `<li><a href="#/novo/${p.id}/${d}"><span class="grow"><b>${esc(p.title)}</b><span>${durationLabel(d)}, cerca de ${min} min por dia</span></span>${ICON.chevron}</a></li>`).join('')}</ul>` : ''}</div>`;

const SIMB = { 't-ansiedade': 'lirio', 't-amor': 'coracao', 't-cura': 'azeite', 't-esperanca': 'ancora', 't-medo': 'escudo', 't-raiva': 'rio', 't-tristeza': 'harpa', 't-perdao': 'porta', 't-gratidao': 'pao', 't-familia': 'casa', 't-fe': 'estrela', 't-sabedoria': 'lampada' };
const ultimoToque = p => Math.max(p.createdAt || 0, ...Object.values(p.done));
export function viewPlans() {
  setHeader(null); setTab('read');
  const abertos = S.me.plans.filter(p => !planInfo(p).finished).sort((a, b) => ultimoToque(b) - ultimoToque(a)), prontos = S.me.plans.filter(p => planInfo(p).finished);
  const groups = [...new Set(CATALOG.filter(p => !p.topic && !p.study).map(p => p.group))];
  $view.innerHTML = `
    <h1 class="page-title">Planos</h1>
    ${abertos.length ? `<ul class="meus">${abertos.map(p => {
      const f = planInfo(p), i = f.next, feito = !f.notStarted && !!p.done[f.todayIdx] && i >= f.idx;
      return `<li>${isStudy(p.kind) ? `<a class="meu-cena" href="#/plano/${p.id}" tabindex="-1" aria-hidden="true">${studyThumb(p.kind, i, false)}</a>` : ''}
        <a class="meu-t" href="#/plano/${p.id}"><h2>${esc(planName(p))}</h2><p>${esc(labelFor(S.books, f.days[i], true))}</p>
          <span>${f.notStarted ? `Começa ${fmtLong(f.start)}` : `Dia ${i + 1} de ${f.days.length}, ${minutes(wordsOf(f.days[i]))} min${feito ? '. Hoje já está feito' : ''}`}</span>
          <i class="andou" role="img" aria-label="${f.pct}% lido"><b style="width:${f.pct}%"></b></i></a>
        <a class="btn sm ${feito ? 'secondary' : 'primary'}" href="#/plano/${p.id}/dia/${i}">${feito ? 'Adiantar' : 'Ler'}</a></li>`;
    }).join('')}</ul>` : ''}
    <div id="escolhe">${escolheHTML()}</div>
    <h2 class="sec">Estudos ilustrados</h2>
    ${studyCards(STUDIES)}
    <h2 class="sec">Por tema, em 7 dias</h2>
    <div class="temas">${TOPICS.map(t => `<a href="#/novo/${t.id}">${simbolo(SIMB[t.id] || 'livro')}<b>${esc(t.title)}</b><span>Começa em ${esc(labelFor(S.books, buildPlan(S.books, t.id, 7)[0], true))}</span></a>`).join('')}</div>
    ${groups.map(g => `<h2 class="sec">${g === 'Bíblia inteira' ? 'A Bíblia inteira' : g}</h2>
      <div class="plan-rows">${CATALOG.filter(p => p.group === g).map(planRow).join('')}</div>`).join('')}
    ${prontos.length ? `<h2 class="sec">Você já terminou</h2><ul class="outros">${prontos.map(p => `<li><a href="#/plano/${p.id}"><span class="grow"><b>${esc(planName(p))}</b><span>${planInfo(p).days.length} dias</span></span><i class="feito">${ICON.check}</i></a></li>`).join('')}</ul>` : ''}`;
  const box = document.getElementById('escolhe');
  box.onclick = e => {
    const b = e.target.closest('[data-busca]'), t = e.target.closest('[data-tempo]'); if (!b && !t) return;
    if (b) escolha.busca = b.dataset.busca; else escolha.tempo = +t.dataset.tempo;
    box.innerHTML = escolheHTML(); box.querySelector(b ? `[data-busca="${escolha.busca}"]` : `[data-tempo="${escolha.tempo}"]`).focus({ preventScroll: true });
  };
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
  const show = info.next === -1 ? info.todayIdx : info.next;
  // um mês por vez: só o da próxima leitura vem aberto
  const meses = [];
  if (!study) info.days.forEach((_, i) => {
    const m = addDays(info.start, i).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    if (meses[meses.length - 1]?.m !== m) meses.push({ m, l: [] });
    meses[meses.length - 1].l.push(i);
  });
  const html = study ? studyDays(plan, info) : meses.map(({ m, l }) => {
    const n = l.filter(i => plan.done[i]).length;
    return `<details class="mes" ${l.includes(show) || meses.length === 1 ? 'open' : ''}><summary><span class="grow">${m[0].toUpperCase() + m.slice(1)}</span><span class="muted small">${n === l.length ? 'Tudo lido' : n ? `${n} de ${l.length}` : `${l.length} ${l.length === 1 ? 'dia' : 'dias'}`}</span></summary><ul class="days">${l.map(i => dayRow(plan, info, i)).join('')}</ul></details>`;
  }).join('');
  const fim = addDays(info.start, info.days.length - 1).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  $view.innerHTML = `
    <div class="plano-topo"><a class="link-btn" href="#/planos">‹ Planos</a><button class="tool-btn" id="planoMenu" aria-label="Opções do plano">${ICON.more}</button></div>
    <div class="plan-head"><h1>${esc(planName(plan))}</h1>
      ${ribbonHTML({ read, cover: planCover(plan.kind), here: info.days[show]?.[0]?.[0] ?? null })}
      <p class="muted small">${info.finished ? `${info.days.length} dias lidos.` : `${info.doneCount} de ${info.days.length} dias lidos. Termina em ${fim}.`}</p></div>
    ${info.finished ? terminouHTML(plan, info, study) : `<section class="prox"><p>Próxima leitura, dia ${show + 1}</p><h2>${esc(labelFor(S.books, info.days[show], true))}</h2><a class="btn primary" href="#/plano/${plan.id}/dia/${show}">Ler, ${minutes(wordsOf(info.days[show]))} min</a>
      ${info.late && !plan.communityId ? `<button class="link-btn" id="catchup">Ajustar o calendário para começar de hoje</button>` : ''}
      ${plan.communityId ? `<a class="link-btn" href="#/comunidade/${plan.communityId}">Abrir o grupo</a>` : ''}</section>`}
    ${study ? studyPlanTop(plan, info, show) : ''}
    ${html}`;
  bindDayRows(plan);
  if (study) bindStudyPlan(plan, $view);
  const cu = document.getElementById('catchup');
  if (cu) cu.onclick = async () => {
    if (!await ask(`Você tem ${info.late} ${info.late === 1 ? 'dia atrasado' : 'dias atrasados'}. Mover o calendário para que a próxima leitura seja a de hoje? O que já foi lido continua marcado.`, 'Recomeçar daqui')) return;
    const start = toISO(addDays(todayDate(), -info.next));
    try { await api('PATCH', `/plans/${plan.id}`, { start }); plan.start = start; persist(); toast('Calendário ajustado'); S.render(true); } catch (e) { fail(e); }
  };
  const ct = document.getElementById('certPlano'); if (ct) ct.onclick = () => certificado(plan);
  const exclui = async () => {
    const msg = plan.communityId ? `Excluir “${planName(plan)}”? Seu progresso também some do grupo.` : `Excluir “${planName(plan)}” e todo o progresso dele?`;
    if (!await ask(msg, 'Excluir plano', true)) return;
    try { await api('DELETE', `/plans/${plan.id}`); S.me.plans = S.me.plans.filter(p => p.id !== plan.id); persist(); toast('Plano excluído'); location.hash = '#/planos'; } catch (e) { fail(e); }
  };
  document.getElementById('planoMenu').onclick = () => {
    const d = sheet(`<p class="sheet-title">${esc(planName(plan))}</p><p class="muted" style="margin:-6px 0 8px">${esc(def.desc)}</p><div class="menu">
      ${plan.communityId ? `<a href="#/comunidade/${plan.communityId}" data-close>${ICON.people}Abrir o grupo</a>` : `<button data-m="nome">${ICON.pen}Mudar o nome</button>`}
      <button data-m="del" class="danger">${ICON.close}Excluir este plano</button></div>`);
    d.addEventListener('click', e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d.close();
      if (m === 'del') return exclui();
      const n = sheet(`<p class="sheet-title">Nome do plano</p><input id="pn" class="full" maxlength="60" value="${esc(planName(plan))}" aria-label="Nome do plano"><div class="row" style="margin-top:14px"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="pnOk">Salvar</button></div>`);
      n.querySelector('#pnOk').onclick = async () => { const name = n.querySelector('#pn').value.trim(); try { await api('PATCH', `/plans/${plan.id}`, { name }); plan.name = name; persist(); n.close(); S.render(true); } catch (x) { fail(x); } };
    });
  };
}
/* fim do plano: o que ficou e um próximo passo */
function terminouHTML(plan, info, study) {
  const ts = Object.values(plan.done).filter(t => t > 1), de = Math.min(...ts), ate = Math.max(...ts) + 86400000, caps = new Set(info.days.flat().map(u => `${S.books[u[0]].id}.${u[1]}`));
  const dentro = x => caps.has(`${x.book}.${x.chapter}`) && x.created_at >= de - 86400000 && x.created_at <= ate;
  const mv = S.me.verses.filter(dentro), nt = S.me.notes.filter(dentro);
  const prox = { gospels: 'e-sinais', 'e-sinais': 'gospels', nt: 'psalms', psalms: 'proverbs', proverbs: 'gospels', paul: 'nt-chrono', torah: 'history' }[plan.kind] || (planDef(plan.kind).topic ? 'psalms' : 'gospels'), p = CATALOG.find(x => x.id === prox);
  return `<section class="terminou"><h2>Você chegou ao fim</h2><p>${mv.length || nt.length ? `No caminho, ${[mv.length ? `marcou ${mv.length} ${mv.length === 1 ? 'versículo' : 'versículos'}` : '', nt.length ? `escreveu ${nt.length} ${nt.length === 1 ? 'anotação' : 'anotações'}` : ''].filter(Boolean).join(' e ')}.` : 'Que estas leituras continuem com você.'}</p>
    ${mv.length ? `<div class="recentes solto">${mv.slice(0, 6).map(v => `<a href="#/biblia/${v.book}/${v.chapter}/${v.verse}">${esc(verseRef(v.book, v.chapter, [v.verse]))}</a>`).join('')}</div>` : ''}
    ${study ? '' : '<button class="btn secondary" id="certPlano">Ver meu certificado</button>'}
    ${S.me.plans.some(x => x.kind === prox) ? '<a class="btn primary" href="#/planos">Escolher o próximo</a>' : `<a class="btn primary" href="#/novo/${prox}">A seguir: ${esc(p.title)}</a><a class="link-btn" href="#/planos">Ver outros planos</a>`}</section>`;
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
    <p class="summary">São <b>${days.length} dias</b>, com cerca de <b>${minutes(total / days.length)} min</b> por dia. Termina em <b>${end.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</b>.</p>
    <h2 class="sec">${def.topic ? 'As leituras' : 'Os primeiros dias'}</h2>
    <ul class="days">${days.slice(0, def.topic ? 7 : 3).map((d, i) => `<li class="day preview"><div class="num"><b>${i + 1}</b></div><div class="ref">${labelFor(S.books, d, true)}</div></li>`).join('')}</ul>`;
}
export function bindPlanConfig(sel, redraw) {
  $view.querySelectorAll('[data-days]').forEach(b => (b.onclick = () => { sel.days = +b.dataset.days; redraw(); }));
  const st = document.getElementById('start');
  if (st) st.onchange = e => { if (e.target.value) { sel.start = e.target.value; redraw(); } };
}
export function viewNewConfig(id, dias) {
  const def = CATALOG.find(p => p.id === id);
  if (!def) return location.replace('#/planos');
  setHeader(null); setTab('read');
  const sel = { days: def.durations.includes(dias) ? dias : def.def, start: toISO(todayDate()), name: '' };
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
