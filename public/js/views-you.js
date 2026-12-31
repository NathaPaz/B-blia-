// Eu: diário (marcações, anotações e leituras), mapa do ano, marcos do caminho e ajustes.
import { pushState, pushHelp, enablePush, disablePush, forgetDevice } from './push.js';
import {
  S, $view, api, fail, toast, esc, ask, sheet, setHeader, setTab, avatar, timeAgo, prefs, savePrefs, applyTheme, ICON, HL, HL_NAMES,
  planInfo, planName, planDef, planDays, labelFor, verseText, verseRef, getBook, clearSnapshot, persist,
  toISO, todayDate, addDays, pad, download, activePlan,
} from './core.js';
import { loadStats } from './views-home.js';
import { noteSheet, imageSheet, shareToCommunity } from './reader.js';
import { chaptersRead } from './path.js';
import { notesPage } from './notes.js';

function head(tab) {
  const u = S.me.user;
  const st = S.stats || {};
  return `<header class="me-head">${avatar(u.name, u.picture, 64)}<div class="grow"><h1>${esc(u.name)}</h1></div></header>
    <div class="facts">
      <div><b>${st.streak ?? 0}</b><span>dias seguidos</span></div>
      <div><b>${st.daysThisYear ?? 0}</b><span>dias em ${new Date().getFullYear()}</span></div>
      <div><b>${chaptersRead().size}</b><span>capítulos lidos</span></div>
    </div>
    <div class="tabs" role="tablist">
      <a role="tab" href="#/eu" aria-selected="${tab === 'diario'}">Diário</a>
      <a role="tab" href="#/eu/notas" aria-selected="${tab === 'notas'}">Notas</a>
      <a role="tab" href="#/eu/marcos" aria-selected="${tab === 'marcos'}">Marcos</a>
      <a role="tab" href="#/eu/ajustes" aria-selected="${tab === 'ajustes'}">Ajustes</a>
    </div>`;
}

/* ---------- mapa do ano ---------- */
function yearHTML() {
  const set = new Set(S.stats?.yearDays || []);
  const today = todayDate();
  const jan1 = new Date(today.getFullYear(), 0, 1);
  const cells = [];
  for (let i = 0; i < jan1.getDay(); i++) cells.push('<i class="future"></i>'); // alinha pelo dia da semana
  for (let d = jan1; d.getFullYear() === today.getFullYear(); d = addDays(d, 1)) {
    const k = toISO(d);
    cells.push(`<i class="${d > today ? 'future' : set.has(k) ? 'on' : ''}" title="${d.toLocaleDateString('pt-BR')}"></i>`);
  }
  return `<section class="year" aria-label="Dias em que você abriu o app em ${today.getFullYear()}">
    <div class="year-grid">${cells.join('')}</div>
    <div class="year-cap"><span>jan</span><span>abr</span><span>jul</span><span>out</span><span>dez</span></div></section>`;
}

/* ---------- marcos ---------- */
export function medals() {
  const st = S.stats || {};
  const plans = S.me.plans.map(p => ({ p, i: planInfo(p) }));
  const daysRead = plans.reduce((a, x) => a + x.i.doneCount, 0);
  const finished = plans.filter(x => x.i.finished);
  const M = (emoji, title, desc, ok, color) => ({ emoji, title, desc, ok: !!ok, color });
  return [
    M('📖', 'Primeiro passo', 'Leu o primeiro dia de um plano', daysRead >= 1, 'var(--g-lei)'),
    M('🕯️', 'Uma semana', '7 dias seguidos', st.bestStreak >= 7, 'var(--g-ev)'),
    M('🌿', 'Um mês', '30 dias seguidos', st.bestStreak >= 30, 'var(--g-lei)'),
    M('🏔️', 'Cem dias', '100 dias seguidos', st.bestStreak >= 100, 'var(--g-prof)'),
    M('✓', 'Plano completo', 'Terminou um plano', finished.length, 'var(--g-cart)'),
    M('🧭', 'Um tema', 'Terminou um plano por tema', finished.some(x => planDef(x.p.kind).topic), 'var(--g-at)'),
    M('✨', 'Testemunha', 'Terminou “Os sinais de Jesus”', finished.some(x => x.p.kind === 'e-sinais'), 'var(--g-ev)'),
    M('📜', 'De Gênesis a Apocalipse', 'Leu a Bíblia inteira num plano', finished.some(x => ['canon', 'chrono', 'ot-nt', 'balanced', 'e-ano'].includes(x.p.kind)), 'var(--g-ap)'),
    M('📚', 'Cinquenta leituras', '50 dias de plano lidos', daysRead >= 50, 'var(--g-hist)'),
    M('🖍️', 'Marca-texto', 'Marcou o primeiro versículo', S.me.verses.length >= 1, 'var(--g-ev)'),
    M('🎨', 'Bíblia colorida', '50 versículos marcados', S.me.verses.length >= 50, 'var(--g-poe)'),
    M('✍️', 'Primeira anotação', 'Escreveu no diário', S.me.notes.length >= 1, 'var(--g-hist)'),
    M('📔', 'Diário em dia', '10 anotações', S.me.notes.length >= 10, 'var(--g-ap)'),
    M('🤝', 'Em grupo', 'Entrou num grupo', st.communities >= 1, 'var(--g-prof)'),
    M('🌱', 'Semeador', 'Enviou um versículo a um grupo', st.sharedVerses >= 1, 'var(--g-lei)'),
    M('💌', 'Encorajador', 'Encorajou alguém', st.encouragements >= 1, 'var(--g-poe)'),
  ];
}
export async function viewMilestones() {
  setHeader(null); setTab('you');
  if (!S.stats) await loadStats();
  const ms = medals();
  $view.innerHTML = `${head('marcos')}
    <p class="muted" style="margin:0 0 18px">${ms.filter(m => m.ok).length} de ${ms.length} marcos alcançados no caminho.</p>
    <div class="milestones">${ms.map(m => `<div class="ms ${m.ok ? '' : 'locked'}" style="--mc:${m.color}"><span class="seal">${m.emoji}</span><b>${esc(m.title)}</b><span>${esc(m.desc)}</span></div>`).join('')}</div>`;
}

/* ---------- diário ---------- */
let filter = 'tudo', colorFilter = '';
export async function viewYou() {
  setHeader(null); setTab('you');
  if (!S.stats) await loadStats();
  if (!/^#\/eu\/?$/.test(location.hash)) return;
  const items = [];
  // marcações feitas juntas no mesmo capítulo viram uma entrada só
  const hls = S.me.verses.slice().sort((a, b) => b.created_at - a.created_at);
  for (const v of hls) {
    const prev = items[items.length - 1];
    if (prev?.type === 'hl' && prev.book === v.book && prev.chapter === v.chapter && prev.color === v.color && Math.abs(prev.t - v.created_at) < 60000) { prev.vs.push(v.verse); prev.ids.push(v.id); }
    else items.push({ type: 'hl', t: v.created_at, book: v.book, chapter: v.chapter, color: v.color, vs: [v.verse], ids: [v.id] });
  }
  for (const n of S.me.notes) items.push({ type: 'note', t: n.updated_at, n });
  for (const p of S.me.plans) for (const [d, ts] of Object.entries(p.done)) if (ts > 1) items.push({ type: 'plan', t: ts, p, d: +d });
  items.sort((a, b) => b.t - a.t);
  const shown = items.filter(x => (filter === 'tudo' || (filter === 'marcas' && x.type === 'hl') || (filter === 'notas' && x.type === 'note') || (filter === 'leituras' && x.type === 'plan'))
    && (!colorFilter || (x.type === 'hl' && x.color === colorFilter))).slice(0, 50);
  $view.innerHTML = `${head('diario')}
    ${yearHTML()}
    <div class="chips" style="margin-top:22px">
      ${[['tudo', 'Tudo'], ['marcas', 'Marcações'], ['notas', 'Anotações'], ['leituras', 'Leituras']].map(([k, l]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
    </div>
    ${filter === 'marcas' ? `<div class="chips"><button class="chip ${colorFilter ? '' : 'on'}" data-c="">Todas as cores</button>${Object.entries(HL).map(([k, c]) => `<button class="chip ${colorFilter === k ? 'on' : ''}" data-c="${k}"><i class="dotc" style="background:${c}"></i>${HL_NAMES[k]}</button>`).join('')}</div>` : ''}
    <div id="journal">${shown.length ? '<p class="loading">Carregando…</p>' : `<div class="empty"><p class="display">${filter === 'tudo' ? 'Seu diário começa na leitura.' : 'Nada aqui ainda.'}</p><p class="muted">Toque nos versículos para marcar ou anotar. Cada dia de plano lido também entra aqui.</p></div>`}</div>`;
  $view.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => { filter = b.dataset.f; colorFilter = ''; viewYou(); }));
  $view.querySelectorAll('[data-c]').forEach(b => (b.onclick = () => { colorFilter = b.dataset.c; viewYou(); }));
  if (!shown.length) return;
  const vs = n => { const r = []; for (let v = n.verse; v <= (n.verse_to || n.verse); v++) r.push(v); return r; };
  const texts = await Promise.all(shown.map(x => x.type === 'hl' ? verseText(x.book, x.chapter, x.vs.slice().sort((a, b) => a - b)).catch(() => '')
    : x.type === 'note' ? verseText(x.n.book, x.n.chapter, vs(x.n)).catch(() => '') : Promise.resolve('')));
  const box = document.getElementById('journal'); if (!box) return;
  let lastDay = '', html = '';
  shown.forEach((x, i) => {
    const day = new Date(x.t).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    if (day !== lastDay) { html += `<h3 class="journal-day">${day}</h3>`; lastDay = day; }
    if (x.type === 'hl') {
      const ref = verseRef(x.book, x.chapter, x.vs);
      html += `<div class="entry" style="--ec:${HL[x.color]}"><span class="what">Você marcou <b>${esc(ref)}</b></span>
        <p class="txt">${esc(texts[i])}</p>
        <div class="acts"><a class="link-btn small" href="#/biblia/${x.book}/${x.chapter}/${Math.min(...x.vs)}">Abrir</a><button class="link-btn small" data-img="${i}">Imagem</button><button class="link-btn small" data-share="${i}">Enviar ao grupo</button><button class="link-btn small danger" data-un="${i}">Desmarcar</button></div></div>`;
    } else if (x.type === 'note') {
      html += `<div class="entry" style="--ec:var(--lapis)"><span class="what">Você anotou em <b>${esc(verseRef(x.n.book, x.n.chapter, vs(x.n)))}</b></span>
        <p class="txt muted">“${esc(texts[i])}”</p><p class="note">${esc(x.n.text)}</p>
        <div class="acts"><button class="link-btn small" data-edit="${i}">Editar</button></div></div>`;
    } else {
      html += `<a class="entry" href="#/plano/${x.p.id}" style="--ec:var(--olive)"><span class="what">Você leu o dia ${x.d + 1} de <b>${esc(planName(x.p))}</b></span>
        <p class="txt">${labelFor(S.books, planDays(x.p)[x.d] || [], true)}</p></a>`;
    }
  });
  box.innerHTML = html;
  box.onclick = async e => {
    const t = e.target.dataset; const x = shown[t.img ?? t.share ?? t.un ?? t.edit];
    if (!x) return;
    const i = +(t.img ?? t.share ?? t.un ?? t.edit);
    if (t.img) imageSheet(texts[i], verseRef(x.book, x.chapter, x.vs));
    else if (t.share) shareToCommunity(x.book, x.chapter, x.vs.slice().sort((a, b) => a - b), texts[i]);
    else if (t.edit) noteSheet(x.n.book, x.n.chapter, x.n.verse, x.n.verse_to, x.n);
    else if (t.un) {
      try { await api('POST', '/verses/remove', { book: x.book, chapter: x.chapter, verses: x.vs }); S.me.verses = S.me.verses.filter(v => !x.ids.includes(v.id)); persist(); toast('Marcação removida'); viewYou(); }
      catch (err) { fail(err); }
    }
  };
}

/* ---------- ajustes ---------- */
export async function viewSettings() {
  setHeader(null); setTab('you');
  if (!S.stats) await loadStats();
  const plan = activePlan();
  $view.innerHTML = `${head('ajustes')}
    <div class="settings">
      <a href="#/notificacoes">${ICON.bell}<span class="grow">Avisos dos grupos</span>${ICON.chevron}</a>
      <a href="#/grupos">${ICON.people}<span class="grow">Meus grupos</span>${ICON.chevron}</a>
      <a href="#/instalar">${ICON.share}<span class="grow">Como instalar em outro aparelho</span>${ICON.chevron}</a>
      <div class="field"><span>Aparência</span><div class="seg-mini">${[['light', 'Dia'], ['dark', 'Noite'], ['auto', 'Automático']].map(([k, l]) => `<button data-t="${k}" aria-pressed="${prefs.theme === k}">${l}</button>`).join('')}</div></div>
      <div class="field"><span>Tamanho da letra</span><div class="stepper"><button data-f="-1" aria-label="Diminuir">A−</button><b id="fsz">${prefs.fontSize}</b><button data-f="1" aria-label="Aumentar">A+</button></div></div>
    </div>
    <h2 class="sec">Notificações no celular</h2>
    <div id="pushBox"><p class="muted small">Carregando…</p></div>
    <h2 class="sec">Mais</h2>
    <button class="btn secondary" id="ics" ${plan ? '' : 'disabled'}>Pôr o lembrete também no calendário</button>
    <button class="btn secondary" id="offline" style="margin-top:10px">Guardar a Bíblia para ler sem internet</button>
    <h2 class="sec">Conta</h2>
    <p class="muted small" style="margin:-4px 0 12px">${esc(S.me.user.email || '')}</p>
    <div class="row"><button class="btn secondary" id="editName">Mudar nome</button><button class="btn secondary" id="changePw">Trocar senha</button></div>
    <button class="btn secondary" id="logout" style="margin-top:10px">Sair</button>
    <button class="btn secondary danger" id="delAcc" style="margin-top:10px">Excluir minha conta</button>
    ${window.DEMO_API ? '<h2 class="sec">Demonstração</h2><p class="muted small" style="margin:-4px 0 12px">Esta prévia usa dados de exemplo, guardados só neste navegador.</p><button class="btn secondary" id="resetDemo">Recomeçar a demonstração</button>' : ''}
    <h2 class="sec">Sobre o texto</h2>
    <p class="credits">Todas as Escrituras citadas são da <b>Bíblia Livre (BLIVRE)</b>, Copyright © Diego Santos, Mario Sérgio e Marco Teles, <a href="https://sites.google.com/site/biblialivre/" target="_blank" rel="noopener">sites.google.com/site/biblialivre</a>, fevereiro de 2018. Licença <a href="https://creativecommons.org/licenses/by/3.0/br/" target="_blank" rel="noopener">Creative Commons Atribuição 3.0 Brasil</a>. Reprodução permitida. Edição Textus Receptus, sem notas de rodapé.</p>
    <p class="credits">A ordem cronológica é aproximada e organizada por capítulos. <a href="privacidade.html">Privacidade</a></p>`;
  $view.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { prefs.theme = b.dataset.t; savePrefs(); applyTheme(); viewSettings(); }));
  $view.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => { prefs.fontSize = Math.min(30, Math.max(14, prefs.fontSize + +b.dataset.f)); savePrefs(); applyTheme(); document.getElementById('fsz').textContent = prefs.fontSize; }));
  pushSettings(document.getElementById('pushBox'));
  document.getElementById('resetDemo')?.addEventListener('click', () => window.resetDemo());
  if (plan) document.getElementById('ics').onclick = () => makeICS(plan);
  document.getElementById('offline').onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true; let n = 0;
    try { for (const b of S.books) { await getBook(b.id); btn.textContent = `Guardando… ${++n} de 66 livros`; } btn.textContent = 'A Bíblia está guardada neste aparelho'; }
    catch { btn.textContent = 'Não deu certo. Toque para tentar de novo'; btn.disabled = false; }
  };
  document.getElementById('editName').onclick = () => {
    const d = sheet(`<p class="sheet-title">Seu nome</p><input id="nn" class="full" maxlength="60" value="${esc(S.me.user.name)}" aria-label="Nome">
      <div class="row" style="margin-top:14px"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="sv">Salvar</button></div>`);
    d.querySelector('#sv').onclick = async () => {
      const name = d.querySelector('#nn').value.trim();
      try { await api('PATCH', '/me', { name }); S.me.user.name = name; persist(); d.close(); toast('Nome salvo'); viewSettings(); } catch (e) { fail(e); }
    };
  };
  document.getElementById('changePw').onclick = () => {
    const d = sheet(`<p class="sheet-title">Trocar senha</p>
      <form class="auth-form" id="pwf"><label>Senha atual<input id="pc" type="password" autocomplete="current-password" required></label>
      <label>Nova senha <span class="muted small">(pelo menos 8 caracteres)</span><input id="pn" type="password" autocomplete="new-password" minlength="8" required></label>
      <p class="form-error" id="pe" role="alert" hidden></p>
      <div class="row"><button type="button" class="btn secondary" data-close>Cancelar</button><button class="btn primary">Trocar senha</button></div></form>`);
    d.querySelector('#pwf').onsubmit = async e => {
      e.preventDefault();
      const pe = d.querySelector('#pe');
      try { await api('POST', '/auth/password', { current: d.querySelector('#pc').value, password: d.querySelector('#pn').value }); d.close(); toast('Senha trocada. Outros aparelhos foram desconectados.'); }
      catch (x) { pe.textContent = x.message; pe.hidden = false; }
    };
  };
  document.getElementById('logout').onclick = async () => {
    await forgetDevice();
    try { await api('POST', '/auth/logout'); } catch {}
    S.me = null; S.stats = null; clearSnapshot(); location.hash = '#/'; S.render();
  };
  document.getElementById('delAcc').onclick = async () => {
    if (!await ask('Excluir sua conta? Seus planos, marcações, anotações, publicações e os grupos que você criou serão apagados para sempre.', 'Excluir minha conta', true)) return;
    try { await api('DELETE', '/me'); S.me = null; clearSnapshot(); toast('Conta excluída'); location.hash = '#/'; S.render(); } catch (e) { fail(e); }
  };
}
/* notificações: ligar/desligar, horário do lembrete e o que avisar */
async function pushSettings(box) {
  const st = pushState();
  if (st !== 'on') {
    box.innerHTML = st === 'unsupported' || st === 'denied'
      ? `<p class="muted small">${st === 'denied' ? 'As notificações estão bloqueadas neste aparelho. ' : ''}${esc(pushHelp())}</p>`
      : `<p class="muted small" style="margin:0 0 10px">Ligue para receber o lembrete da leitura, o versículo do dia e os recados dos seus grupos.</p><button class="btn primary" id="pOn">Ativar notificações</button>`;
    const on = box.querySelector('#pOn');
    if (on) on.onclick = async () => { on.disabled = true; const r = await enablePush(); if (r.ok) { toast('Notificações ativadas'); pushSettings(box); } else { on.disabled = false; toast(r.why); } };
    return;
  }
  let cfg;
  try { cfg = await api('GET', '/settings/notifications'); } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  const sw = (k, title, desc) => `<label class="switch-row"><span class="grow"><b>${title}</b><span class="muted small">${desc}</span></span>
    <input type="checkbox" role="switch" data-k="${k}" ${cfg[k] ? 'checked' : ''}></label>`;
  box.innerHTML = `<div class="settings switches">
      <label class="switch-row"><span class="grow"><b>Hora da leitura</b><span class="muted small">Todo dia, se você ainda não leu. Depois de dias parado, um chamado para voltar.</span></span>
        <input type="time" id="rtime" value="${esc(cfg.reminder)}" aria-label="Horário do lembrete"><input type="checkbox" role="switch" data-k="remindRead" ${cfg.remindRead ? 'checked' : ''} aria-label="Lembrete da leitura"></label>
      ${sw('remindVotd', 'Versículo do dia', 'Ao meio-dia.')}
      ${sw('remindEvening', 'Insistir à noite', 'Às 20h30, se a leitura do dia ainda não foi feita.')}
      ${sw('groupActivity', 'Atividade dos grupos', 'Publicações, comentários, notas, quem entrou e quem já leu. Reações, comentários nas suas publicações e chamados para ler chegam sempre.')}
    </div>
    <div class="row" style="margin-top:12px"><button class="btn secondary" id="pTest">Enviar um teste</button><button class="btn secondary" id="pOff">Desligar neste aparelho</button></div>`;
  const save = async patch => {
    try { cfg = await api('PUT', '/settings/notifications', patch); prefs.reminder = cfg.reminder; savePrefs(); toast('Salvo'); }
    catch (e) { fail(e); pushSettings(box); }
  };
  box.querySelectorAll('[data-k]').forEach(i => (i.onchange = () => save({ [i.dataset.k]: i.checked })));
  box.querySelector('#rtime').onchange = e => e.target.value && save({ reminder: e.target.value, remindRead: true });
  box.querySelector('#pTest').onclick = async () => { try { await api('POST', '/push/test'); toast('Enviado. Deve chegar em alguns segundos.'); } catch (e) { fail(e); } };
  box.querySelector('#pOff').onclick = async () => { await disablePush(); toast('Notificações desligadas neste aparelho'); pushSettings(box); };
}
function makeICS(plan) {
  const info = planInfo(plan);
  const [h, m] = prefs.reminder.split(':');
  const first = info.idx < 0 ? info.start : todayDate();
  const remaining = Math.max(1, info.days.length - Math.max(0, info.idx));
  const dt = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const url = location.origin + location.pathname;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Biblia Planos//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:leitura-${plan.id}-${Date.now()}@biblia-planos`, `DTSTAMP:${stamp}`,
    `DTSTART:${dt(first)}T${h}${m}00`, 'DURATION:PT15M', `RRULE:FREQ=DAILY;COUNT=${remaining}`,
    'SUMMARY:📖 Leitura bíblica do dia', `DESCRIPTION:${planName(plan).replace(/[,;]/g, ' ')} — abra o app: ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora da leitura bíblica', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download('lembrete-leitura-biblica.ics', ics, 'text/calendar');
  toast('Abra o arquivo para adicionar ao calendário');
}

export async function viewNotesTab() {
  setHeader(null); setTab('you');
  if (!S.stats) await loadStats();
  await notesPage($view, head('notas'));
}
