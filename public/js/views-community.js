// Grupos: lista e conversas, página do grupo (mural, caminho do grupo, convite), criar e convite.
import { CATALOG } from './plans.js';
import {
  S, $view, api, fail, toast, esc, ask, sheet, setHeader, setTab, avatar, timeAgo, reloadMe, persist, prefs, savePrefs,
  planInfo, planDef, durationLabel, labelFor, verseRef, shareOrCopy, appUrl, toISO, todayDate, dayDiff, fromISO, fmtLong, markColor, ICON,
} from './core.js';
import { planConfigForm, bindPlanConfig } from './views-plans.js';
import { ribbonHTML, planCover } from './path.js';
import { notesListHTML, newNote } from './notes.js';

const range = (a, b) => { const r = []; for (let v = a; v <= (b || a); v++) r.push(v); return r; };
const mark = (id, name, size = 46) => `<span class="group-mark" style="background:${markColor(id)};width:${size}px;height:${size}px">${esc(name.trim()[0]?.toUpperCase() || '?')}</span>`;

/* ---------- publicações ---------- */
// a mesma lista existe no servidor (src/api.js)
export const REACTIONS = ['🙏', '❤️', '🙌', '🔥', '👏', '😂', '😮', '😢', '✝️', '🕊️', '📖', '💪', '🥹', '🤍', '😊', '🎉'];
const SMILE_PLUS = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="11" cy="12.5" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8.3" cy="10.8" r="1.1" fill="currentColor"/><circle cx="13.7" cy="10.8" r="1.1" fill="currentColor"/><path d="M7.8 14.6c1.6 2 4.8 2 6.4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M19.5 2.5v5M17 5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const firstName = n => (n || '').split(' ')[0];
function reactGroups(p) {
  const g = new Map();
  for (const r of p.reactions || []) {
    const x = g.get(r.emoji) || { n: 0, mine: false, names: [] };
    x.n++; x.names.push(r.user_id === S.me.user.id ? 'você' : firstName(r.name)); if (r.user_id === S.me.user.id) x.mine = true;
    g.set(r.emoji, x);
  }
  return [...g.entries()].sort((a, b) => b[1].n - a[1].n);
}
function reactsHTML(p) {
  const groups = reactGroups(p);
  return `<div class="reacts">${groups.map(([e, x]) => `<button class="react${x.mine ? ' mine' : ''}" data-react="${e}" aria-pressed="${x.mine}" aria-label="${e} ${x.n}: ${esc(x.names.join(', '))}" title="${esc(x.names.join(', '))}">${e}<span>${x.n}</span></button>`).join('')}
    <button class="react-add" data-react-add aria-label="Reagir com emoji">${SMILE_PLUS}${groups.length ? '' : '<span>Reagir</span>'}</button></div>`;
}
export function postHTML(p, { showCommunity = false, isOwner = false } = {}) {
  const canDel = p.user_id === S.me.user.id || isOwner || p.my_role === 'owner';
  const verse = p.verse_book ? `<blockquote class="verse-card">${esc(p.verse_text)}
    <cite><a href="#/biblia/${esc(p.verse_book)}/${p.verse_chapter}/${p.verse_from}">${esc(verseRef(p.verse_book, p.verse_chapter, range(p.verse_from, p.verse_to)))}</a>
    <button class="link-btn small" data-savev>Marcar na minha Bíblia</button></cite></blockquote>` : '';
  return `<article class="post" data-post="${p.id}">
    <header>${avatar(p.author_name, p.author_picture, 38)}<div class="grow"><b>${esc(p.author_name)}</b><br>
      <span class="muted small">${showCommunity ? `em <a href="#/comunidade/${p.community_id}">${esc(p.community_name)}</a>, ` : ''}${timeAgo(p.created_at)}</span></div>
      ${canDel ? `<button class="icon-btn small" data-delpost aria-label="Apagar publicação">${ICON.close}</button>` : ''}</header>
    ${p.text ? `<p class="post-text">${esc(p.text)}</p>` : ''}${verse}
    ${reactsHTML(p)}
    <div class="comments">${p.comments.map(cm => `<div class="comment">${avatar(cm.author_name, cm.author_picture, 26)}
      <div class="grow"><b>${esc(cm.author_name)}</b> ${esc(cm.text)} <span class="muted small">${timeAgo(cm.created_at)}</span></div>
      ${cm.user_id === S.me.user.id || isOwner || p.my_role === 'owner' ? `<button class="icon-btn small" data-delcom="${cm.id}" aria-label="Apagar comentário">${ICON.close}</button>` : ''}</div>`).join('')}
      <form class="comment-form"><input maxlength="1000" placeholder="Responder…" aria-label="Responder"><button class="link-btn">Enviar</button></form>
    </div>
  </article>`;
}
async function setReaction(post, emoji, redraw) {
  const me = S.me.user;
  const mine = (post.reactions ||= []).find(r => r.user_id === me.id);
  const next = mine?.emoji === emoji ? null : emoji;
  const before = post.reactions;
  post.reactions = post.reactions.filter(r => r.user_id !== me.id).concat(next ? [{ user_id: me.id, emoji: next, name: me.name }] : []);
  redraw();
  try { post.reactions = (await api('PUT', `/posts/${post.id}/reaction`, { emoji: next })).reactions; redraw(); }
  catch (err) { post.reactions = before; redraw(); fail(err); }
}
function reactSheet(post, redraw) {
  const mine = (post.reactions || []).find(r => r.user_id === S.me.user.id)?.emoji;
  const groups = reactGroups(post);
  const d = sheet(`<p class="sheet-title">Reagir</p>
    <div class="react-grid">${REACTIONS.map(e => `<button data-pick="${e}" class="${e === mine ? 'mine' : ''}" aria-label="${e}" aria-pressed="${e === mine}">${e}</button>`).join('')}</div>
    ${mine ? '<button class="link-btn small" data-pick-off style="margin-top:10px">Tirar minha reação</button>' : ''}
    ${groups.length ? `<h3 class="sec" style="margin-top:20px">Quem reagiu</h3><ul class="react-who">${(post.reactions || []).slice().reverse().map(r => `<li><span>${r.emoji}</span>${esc(r.user_id === S.me.user.id ? 'Você' : r.name)}</li>`).join('')}</ul>` : ''}`);
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-pick],[data-pick-off]'); if (!b) return;
    d.close();
    setReaction(post, 'pick' in b.dataset ? b.dataset.pick : mine, redraw);
  });
}
export function bindPosts(container, getPosts, setPosts, redraw) {
  // segurar o dedo na publicação também abre as reações
  let hold = null;
  container.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-post]');
    if (!el || e.target.closest('button,a,input,form,.verse-card')) return;
    hold = setTimeout(() => { hold = 'done'; const post = getPosts().find(p => p.id === el.dataset.post); if (post) { navigator.vibrate?.(10); reactSheet(post, redraw); } }, 500);
  });
  const cancel = () => { if (hold && hold !== 'done') clearTimeout(hold); };
  ['pointerup', 'pointercancel', 'pointermove'].forEach(t => container.addEventListener(t, e => { if (t !== 'pointermove' || Math.abs(e.movementY) > 3) cancel(); }));
  container.addEventListener('contextmenu', e => { if (hold === 'done' || e.target.closest('[data-post]') && !e.target.closest('a,input')) e.preventDefault(); });
  container.onclick = async e => {
    if (hold === 'done') { hold = null; return; }
    const t = e.target;
    const el = t.closest('[data-post]');
    if (!el) return;
    const pid = el.dataset.post;
    const post = getPosts().find(p => p.id === pid);
    if (t.closest('[data-react]')) return setReaction(post, t.closest('[data-react]').dataset.react, redraw);
    if (t.closest('[data-react-add]')) return reactSheet(post, redraw);
    if (t.closest('[data-delpost]')) {
      if (!await ask('Apagar esta publicação e as respostas?', 'Apagar', true)) return;
      try { await api('DELETE', `/posts/${pid}`); setPosts(getPosts().filter(p => p.id !== pid)); redraw(); toast('Publicação apagada'); } catch (err) { fail(err); }
    } else if (t.closest('[data-delcom]')) {
      const cid = t.closest('[data-delcom]').dataset.delcom;
      if (!await ask('Apagar este comentário?', 'Apagar', true)) return;
      try { await api('DELETE', `/comments/${cid}`); post.comments = post.comments.filter(x => x.id !== cid); redraw(); } catch (err) { fail(err); }
    } else if (t.closest('[data-savev]')) {
      const verses = range(post.verse_from, post.verse_to);
      try {
        const rows = await api('POST', '/verses', { book: post.verse_book, chapter: post.verse_chapter, verses, color: 'yellow' });
        S.me.verses = S.me.verses.filter(x => !(x.book === post.verse_book && x.chapter === post.verse_chapter && verses.includes(x.verse))).concat(rows);
        persist(); toast('Marcado na sua Bíblia');
      } catch (err) { fail(err); }
    }
  };
  container.onsubmit = async e => {
    e.preventDefault();
    const f = e.target, pid = f.closest('[data-post]').dataset.post;
    const text = f.querySelector('input').value.trim();
    if (!text) return;
    try { const cm = await api('POST', `/posts/${pid}/comments`, { text }); getPosts().find(p => p.id === pid).comments.push(cm); redraw(); }
    catch (err) { fail(err); }
  };
}

/* ---------- aba Grupos ---------- */
export async function viewGroups() {
  setHeader(null); setTab('groups');
  $view.innerHTML = '<h1 class="page-title">Grupos</h1><p class="loading">Carregando…</p>';
  let list, posts;
  try { [list, posts] = await Promise.all([api('GET', '/communities'), api('GET', '/feed')]); }
  catch (e) { $view.innerHTML = `<h1 class="page-title">Grupos</h1><p class="loading">${esc(e.message)}</p>`; return; }
  if (location.hash !== '#/grupos') return;
  prefs.feedSeen = Date.now(); savePrefs();
  const draw = () => {
    $view.innerHTML = `
      <h1 class="page-title">Grupos</h1>
      <p class="page-sub">Leia junto com sua família, célula ou ministério: cada um no seu ritmo, todos no mesmo caminho.</p>
      <div class="group-actions"><a class="btn primary" href="#/comunidades/nova">Criar grupo</a><button class="btn secondary" id="joinBtn">Entrar com código</button></div>
      ${list.length ? `<div class="group-list" style="margin-top:18px">${list.map(c => `<a class="group" href="#/comunidade/${c.id}">${mark(c.id, c.name)}
        <span class="grow"><h3>${esc(c.name)}</h3><span class="muted small">${c.member_count} ${c.member_count === 1 ? 'pessoa' : 'pessoas'}${c.plan_kind ? `, lendo ${esc(planDef(c.plan_kind).title)}` : ''}${c.role === 'owner' ? '. Você criou.' : '.'}</span></span></a>`).join('')}</div>` : ''}
      ${list.length ? `<h2 class="sec">Conversas recentes</h2><div id="feed">${posts.length ? posts.map(p => postHTML(p, { showCommunity: true })).join('') : '<p class="muted">Ninguém publicou ainda. Que tal começar?</p>'}</div>` : `
        <div class="empty"><p class="lede">“Onde dois ou três estão reunidos em meu nome, ali estou eu no meio deles.”</p><p class="muted small">Mateus 18:20</p></div>`}`;
    document.getElementById('joinBtn').onclick = joinSheet;
    const feed = document.getElementById('feed');
    if (feed) bindPosts(feed, () => posts, v => (posts = v), draw);
  };
  draw();
}
export function joinSheet() {
  const d = sheet(`<p class="sheet-title">Entrar num grupo</p><p class="muted small">Digite o código de 6 letras que você recebeu.</p>
    <input id="code" class="code-input" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="K7M2QA" aria-label="Código do grupo">
    <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="go">Entrar no grupo</button></div>`);
  const inp = d.querySelector('#code'); setTimeout(() => inp.focus(), 50);
  d.querySelector('#go').onclick = async () => {
    try { const r = await api('POST', '/communities/join', { code: inp.value.trim() }); d.close(); await reloadMe(); location.hash = `#/comunidade/${r.id}`; }
    catch (e) { fail(e); }
  };
}

/* ---------- criar ---------- */
export function viewNewCommunity() {
  setHeader('Novo grupo', '#/grupos'); setTab('groups');
  const sel = { name: '', description: '', kind: '', days: 0, start: toISO(todayDate()) };
  const draw = () => {
    const def = sel.kind ? planDef(sel.kind) : null;
    $view.innerHTML = `
      <div class="field col"><label for="cname">Nome do grupo</label><input type="text" id="cname" maxlength="60" placeholder="Célula Esperança" value="${esc(sel.name)}"></div>
      <div class="field col"><label for="cdesc">Para quem é (opcional)</label><textarea id="cdesc" rows="2" maxlength="300" placeholder="Célula de quarta-feira, família Silva…">${esc(sel.description)}</textarea></div>
      <h2 class="sec">Plano em grupo</h2>
      ${def ? `<div class="plan-item"><div class="grow"><b>${esc(def.title)}</b><br><span class="muted small">${esc(def.desc)}</span></div><button class="link-btn" id="clearPlan">Trocar</button></div>` + planConfigForm(def, sel)
        : `<p class="muted small" style="margin:0 0 6px">Todos leem o mesmo plano e veem quem já leu. Escolha um ou crie o grupo só para conversar.</p>
           <div class="plan-rows">${CATALOG.map(p => `<button class="plan-row" data-pick="${p.id}"><h3>${esc(p.title)}</h3><span class="when">${p.durations.length > 1 ? durationLabel(p.def) : p.def + ' dias'}</span>${ribbonHTML({ cover: planCover(p.id), thin: true })}</button>`).join('')}</div>`}
      <button class="btn primary" id="createCom" style="margin-top:20px">Criar grupo${def ? '' : ' sem plano'}</button>`;
    document.getElementById('cname').oninput = e => { sel.name = e.target.value; };
    document.getElementById('cdesc').oninput = e => { sel.description = e.target.value; };
    $view.querySelectorAll('[data-pick]').forEach(b => (b.onclick = () => { sel.kind = b.dataset.pick; sel.days = planDef(sel.kind).def; draw(); }));
    const cp = document.getElementById('clearPlan'); if (cp) cp.onclick = () => { sel.kind = ''; draw(); };
    if (def) bindPlanConfig(sel, draw);
    document.getElementById('createCom').onclick = async e => {
      if (!sel.name.trim()) { toast('Dê um nome ao grupo'); document.getElementById('cname').focus(); return; }
      e.target.disabled = true;
      try {
        const r = await api('POST', '/communities', { name: sel.name, description: sel.description, plan: sel.kind ? { kind: sel.kind, days: sel.days, start: sel.start } : null });
        await reloadMe(); toast('Grupo criado');
        location.replace(`#/comunidade/${r.id}`);
      } catch (err) { fail(err); e.target.disabled = false; }
    };
  };
  draw();
}

/* ---------- página do grupo ---------- */
let comTab = 'mural';
export async function viewCommunity(id) {
  comTab = sessionStorage.getItem('comTab:' + id) || 'mural';
  sessionStorage.removeItem('comTab:' + id);
  setHeader('Grupo', '#/grupos'); setTab('groups');
  $view.innerHTML = '<div class="loading">Carregando…</div>';
  const myPlan = S.me.plans.find(p => p.communityId === id);
  const todayIdx = myPlan ? dayDiff(fromISO(myPlan.start), todayDate()) : -1;
  let c, posts;
  try { [c, posts] = await Promise.all([api('GET', `/communities/${id}?today=${todayIdx}`), api('GET', `/communities/${id}/posts`)]); }
  catch (e) { $view.innerHTML = `<p class="loading">${esc(e.message)}</p>`; return; }
  if (location.hash !== `#/comunidade/${id}`) return;
  setHeader(c.name, '#/grupos');
  const owner = c.role === 'owner';
  const inviteLink = `${appUrl()}#/convite/${c.inviteCode}`;
  let docs = null;
  api('GET', `/communities/${id}/docs`).then(r => { docs = r; if (location.hash === `#/comunidade/${id}`) { const box = document.getElementById('groupNotes'); if (box) box.innerHTML = notesListHTML(docs, { showGroup: false, empty: '<p class="muted">Nenhuma nota ainda.</p>' }); } }).catch(() => {});
  const draw = () => {
    let planBlock = '';
    if (c.plan) {
      const p = myPlan || { kind: c.plan.kind, days: c.plan.days, start: c.plan.start, done: {} };
      const info = planInfo(p);
      const i = info.todayIdx;
      const readToday = c.members.filter(m => m.done_today).length;
      // a trilha vai do dia 1 até o dia de hoje (ou até quem estiver mais adiantado)
      const walkers = c.members.filter(m => m.plan_id).map(m => ({ m, d: m.done_count }));
      const scale = Math.max(1, i + 1, ...walkers.map(w => w.d));
      walkers.sort((a, b) => a.d - b.d);
      planBlock = `<section class="reading" style="margin-top:0">
        <p class="label">${esc(planDef(c.plan.kind).title)}${planDef(c.plan.kind).study ? '' : `, ${durationLabel(c.plan.days)}`}</p>
        <ul class="passages">${info.notStarted ? `<li>Começa ${fmtLong(info.start)}</li>` : labelFor(S.books, info.days[i], true).split('; ').map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <p class="meta">Dia ${i + 1}. ${readToday} de ${c.members.length} já ${readToday === 1 ? 'leu' : 'leram'} hoje.</p>
        ${myPlan ? `<a class="btn ${myPlan.done[i] ? 'secondary' : 'primary'}" href="#/plano/${myPlan.id}/dia/${i}">${myPlan.done[i] ? 'Você já leu hoje. Reler' : 'Ler o dia ' + (i + 1)}</a>` : '<p class="muted small">Você excluiu seu plano deste grupo.</p>'}
      </section>
      <h2 class="sec">Onde cada um está</h2>
      <div class="trail" aria-label="Progresso de cada membro no plano">${walkers.map((w, k) => {
        const same = walkers.slice(0, k).filter(x => Math.abs(x.d - w.d) / scale < 0.04).length; // quem está no mesmo ponto fica lado a lado
        return `<span class="walker" style="left:calc(${4 + (w.d / scale) * 88}% + ${same * 24}px)" title="${esc(w.m.name)}: ${w.m.done_count} ${w.m.done_count === 1 ? 'dia' : 'dias'}">${avatar(w.m.name, w.m.picture, 30)}</span>`;
      }).join('')}</div>
      <div class="trail-ends"><span>Dia 1</span><span>${scale === i + 1 ? `Hoje, dia ${scale}` : `Dia ${scale}`}</span></div>`;
    }
    const members = c.members.map(m => `<li class="member">${avatar(m.name, m.picture, 38)}
      <div class="grow"><b>${esc(m.name)}</b>${m.role === 'owner' ? ' <span class="badge">criou o grupo</span>' : ''}
      ${c.plan && m.plan_id ? `<br><span class="muted small">${m.done_count} ${m.done_count === 1 ? 'dia lido' : 'dias lidos'}${m.done_today ? ', leu hoje' : ''}</span>` : ''}</div>
      ${m.id !== S.me.user.id ? `<button class="pill-btn" data-enc="${m.id}">Chamar para ler</button>` : ''}
      ${owner && m.id !== S.me.user.id ? `<button class="icon-btn small" data-remove="${m.id}" aria-label="Remover ${esc(m.name)} do grupo">${ICON.close}</button>` : ''}</li>`).join('');
    $view.innerHTML = `
      <header class="me-head" style="margin-top:8px">${mark(c.id, c.name, 56)}<div class="grow"><h1 style="font-size:26px">${esc(c.name)}</h1>${c.description ? `<p class="muted">${esc(c.description)}</p>` : ''}</div></header>
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected="${comTab === 'mural'}" data-tab="mural">Mural</button>
        <button role="tab" aria-selected="${comTab === 'caminho'}" data-tab="caminho">${c.plan ? 'Leitura' : 'Pessoas'}</button>
        <button role="tab" aria-selected="${comTab === 'notas'}" data-tab="notas">Notas</button>
        <button role="tab" aria-selected="${comTab === 'convite'}" data-tab="convite">Convidar</button>
      </div>
      <div ${comTab === 'mural' ? '' : 'hidden'}>
        <form class="composer" id="composer"><textarea id="postText" rows="2" maxlength="3000" placeholder="O que Deus falou com você hoje?" aria-label="Escrever no mural"></textarea>
          <div class="row"><span class="muted small grow">Para enviar um versículo, toque nele durante a leitura.</span><button class="btn primary sm">Publicar</button></div></form>
        <div id="posts">${posts.length ? posts.map(p => postHTML(p, { isOwner: owner })).join('') : '<p class="muted" style="padding:20px 0">Ninguém publicou ainda. Comece a conversa.</p>'}</div>
        ${posts.length && posts.length % 20 === 0 ? '<button class="btn secondary" id="more">Ver publicações mais antigas</button>' : ''}
      </div>
      <div ${comTab === 'caminho' ? '' : 'hidden'}>${planBlock}
        <h2 class="sec">${c.members.length} ${c.members.length === 1 ? 'pessoa' : 'pessoas'}</h2><ul class="members">${members}</ul></div>
      <div ${comTab === 'notas' ? '' : 'hidden'}>
        <p class="muted small" style="margin:0 0 12px">Notas que todo o grupo vê e pode editar: estudos, esboços, pedidos de oração. Para colocar um versículo, toque nele na leitura e escolha <b>Nota</b>.</p>
        <button class="btn primary" id="newGroupNote">Nova nota do grupo</button>
        <div id="groupNotes" style="margin-top:14px">${docs ? notesListHTML(docs, { showGroup: false, empty: '<p class="muted">Nenhuma nota ainda.</p>' }) : '<p class="muted small">Carregando…</p>'}</div>
      </div>
      <div ${comTab === 'convite' ? '' : 'hidden'}>
        <div class="invite-box"><p class="muted" style="margin:0">Código do grupo</p><p class="invite-code">${esc(c.inviteCode)}</p>
          <p class="muted small">Quem tiver o código ou o link entra no grupo.</p>
          <button class="btn primary" id="shareInvite">Enviar convite</button>
          ${owner ? '<button class="link-btn" id="newCode" style="margin-top:12px">Trocar o código</button>' : ''}</div>
        ${owner ? `<h2 class="sec">Administrar</h2><button class="btn secondary" id="editCom">Editar nome e descrição</button>
          <button class="btn secondary danger" id="delCom" style="margin-top:10px">Excluir grupo</button>`
        : '<button class="btn secondary danger" id="leaveCom" style="margin-top:18px">Sair do grupo</button>'}
      </div>`;
    $view.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => { comTab = b.dataset.tab; draw(); }));
    document.getElementById('newGroupNote').onclick = () => newNote(id);
    document.getElementById('composer').onsubmit = async e => {
      e.preventDefault();
      const text = document.getElementById('postText').value.trim();
      if (!text) return;
      try { await api('POST', `/communities/${id}/posts`, { text }); posts = await api('GET', `/communities/${id}/posts`); draw(); toast('Publicado'); } catch (err) { fail(err); }
    };
    const more = document.getElementById('more');
    if (more) more.onclick = async () => {
      try { const older = await api('GET', `/communities/${id}/posts?before=${posts[posts.length - 1].created_at}`); posts = posts.concat(older); draw(); } catch (err) { fail(err); }
    };
    bindPosts(document.getElementById('posts'), () => posts, v => (posts = v), draw);
    $view.querySelectorAll('[data-enc]').forEach(b => (b.onclick = () => encourageSheet(id, c.members.find(m => m.id === b.dataset.enc))));
    $view.querySelectorAll('[data-remove]').forEach(b => (b.onclick = async () => {
      const m = c.members.find(x => x.id === b.dataset.remove);
      if (!await ask(`Remover ${m.name} do grupo?`, 'Remover', true)) return;
      try { await api('DELETE', `/communities/${id}/members/${m.id}`); c.members = c.members.filter(x => x.id !== m.id); draw(); } catch (err) { fail(err); }
    }));
    document.getElementById('shareInvite').onclick = () => shareOrCopy(`Vem ler a Bíblia com a gente no grupo “${c.name}”. Código: ${c.inviteCode}`, inviteLink);
    const nc = document.getElementById('newCode');
    if (nc) nc.onclick = async () => {
      if (!await ask('Trocar o código? O código e o link antigos param de funcionar.', 'Trocar o código')) return;
      try { c.inviteCode = (await api('POST', `/communities/${id}/code`)).inviteCode; draw(); toast('Código trocado'); } catch (err) { fail(err); }
    };
    const ed = document.getElementById('editCom');
    if (ed) ed.onclick = () => {
      const d = sheet(`<p class="sheet-title">Editar grupo</p>
        <input id="en" maxlength="60" value="${esc(c.name)}" class="full" aria-label="Nome"><textarea id="ed" rows="3" maxlength="300" placeholder="Para quem é">${esc(c.description)}</textarea>
        <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="sv">Salvar</button></div>`);
      d.querySelector('#sv').onclick = async () => {
        const name = d.querySelector('#en').value.trim(), description = d.querySelector('#ed').value.trim();
        try { await api('PATCH', `/communities/${id}`, { name, description }); c.name = name; c.description = description; setHeader(name, '#/grupos'); d.close(); draw(); toast('Salvo'); } catch (err) { fail(err); }
      };
    };
    const dc = document.getElementById('delCom');
    if (dc) dc.onclick = async () => {
      if (!await ask(`Excluir “${c.name}”? O mural e a lista de pessoas somem. O plano de cada um continua como plano pessoal.`, 'Excluir grupo', true)) return;
      try { await api('DELETE', `/communities/${id}`); await reloadMe(); toast('Grupo excluído'); location.hash = '#/grupos'; } catch (err) { fail(err); }
    };
    const lc = document.getElementById('leaveCom');
    if (lc) lc.onclick = async () => {
      if (!await ask(`Sair de “${c.name}”? Seu plano continua como plano pessoal.`, 'Sair do grupo', true)) return;
      try { await api('POST', `/communities/${id}/leave`); await reloadMe(); toast('Você saiu do grupo'); location.hash = '#/grupos'; } catch (err) { fail(err); }
    };
  };
  draw();
}
let encMsgs = null;
async function encourageSheet(cid, m) {
  try { encMsgs ||= await api('GET', '/encouragements'); } catch (e) { return fail(e); }
  const first = m.name.split(' ')[0];
  const d = sheet(`<p class="sheet-title">Chamar ${esc(first)} para ler</p><p class="muted small" style="margin-top:-4px">${esc(first)} recebe uma notificação no celular com a mensagem.</p>
    <div class="choices">${encMsgs.map((t, i) => `<button class="choice" data-m="${i}"><b>${esc(t)}</b></button>`).join('')}</div>`);
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    try { await api('POST', `/communities/${cid}/encourage/${m.id}`, { message: +b.dataset.m }); d.close(); toast(`${first} foi chamado para ler`); S.stats = null; }
    catch (err) { fail(err); }
  });
}

export async function viewInvite(code) {
  setHeader('Convite', '#/grupos'); setTab('groups');
  let inv;
  try { inv = await api('GET', `/invites/${code}`); }
  catch (e) { $view.innerHTML = `<div class="empty"><p class="display">Este convite não vale mais.</p><p class="muted">Peça um código novo para quem te convidou.</p><a class="btn primary" href="#/grupos">Ver meus grupos</a></div>`; return; }
  $view.innerHTML = `<header class="me-head" style="margin-top:16px">${mark(inv.id, inv.name, 56)}<div class="grow"><p class="muted" style="margin:0">Você foi convidado para</p><h1 style="font-size:26px">${esc(inv.name)}</h1></div></header>
    ${inv.description ? `<p class="lede">${esc(inv.description)}</p>` : ''}
    <p class="muted">${inv.member_count} ${inv.member_count === 1 ? 'pessoa' : 'pessoas'}${inv.plan_kind ? `, lendo ${esc(planDef(inv.plan_kind).title)}${planDef(inv.plan_kind).study ? '' : ` em ${durationLabel(inv.plan_days)}`}` : ''}.</p>
    <button class="btn primary" id="join" style="margin-top:12px">Entrar no grupo</button>`;
  document.getElementById('join').onclick = async () => {
    try { const r = await api('POST', '/communities/join', { code }); await reloadMe(); toast('Você entrou no grupo'); location.replace(`#/comunidade/${r.id}`); } catch (e) { fail(e); }
  };
}
