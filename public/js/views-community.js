// Grupos: lista, criar, convite e a página do grupo (mural, leitura e notas).
import { encontroHTML, cliqueEncontro } from './grupo/encontro.js';
import { CATALOG } from './plans.js';
import {
  S, $view, api, fail, toast, esc, ask, sheet, setHeader, setTab, avatar, timeAgo, reloadMe, prefs, savePrefs,
  planInfo, planDef, durationLabel, labelFor, wordsOf, minutes, shareOrCopy, appUrl, toISO, todayDate, dayDiff, fromISO, addDays, fmtLong, markColor, ICON,
} from './core.js';
import { planConfigForm, bindPlanConfig } from './views-plans.js';
import { ribbonHTML, planCover } from './path.js';
import { GI, TIPOS, listaHTML, bindPosts, escrever, orarAgora, temRascunho, rostos, firstName } from './grupo/mural.js';
import { notasHTML, bindNotas } from './grupo/notas.js';
import { perguntaDoDia } from './grupo/perguntas.js';

const mark = (id, name, size = 46) => `<span class="group-mark" style="background:${markColor(id)};width:${size}px;height:${size}px">${esc(name.trim()[0]?.toUpperCase() || '?')}</span>`;
const pessoas = n => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;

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
      <p class="page-sub">Cada um no seu ritmo, todos no mesmo caminho.</p>
      ${list.length ? `<div class="grupos">${list.map(c => {
        const i = c.plan_kind ? planInfo({ kind: c.plan_kind, days: c.plan_days, start: c.plan_start, done: {} }) : null;
        return `<a class="grupo-cartao" href="#/comunidade/${c.id}" style="--g:${markColor(c.id)}">${trilha(i ? (i.notStarted ? 0 : ((i.todayIdx + 1) / i.days.length) * 100) : 0)}
          <h2>${esc(c.name)}</h2>
          <p>${i ? (i.notStarted ? `Começa ${fmtLong(i.start)}` : `Hoje: ${esc(labelFor(S.books, i.days[i.todayIdx], true))}`) : esc(c.description || 'Grupo de conversa')}</p>
          <span class="gc-pe">${rostos(c.faces || [], 28, 5)}<span>${pessoas(c.member_count)}${c.last_post ? `, última conversa ${timeAgo(c.last_post)}` : ''}</span></span></a>`;
      }).join('')}</div>` : `
        <div class="empty"><p class="lede">“Onde dois ou três estão reunidos em meu nome, ali estou eu no meio deles.”</p><p class="muted small">Mateus 18:20</p></div>`}
      <div class="group-actions"><a class="btn ${list.length ? 'secondary' : 'primary'}" href="#/comunidades/nova">Criar grupo</a><button class="btn secondary" id="joinBtn">Tenho um código</button></div>
      ${list.length ? `<h2 class="sec">Conversas recentes</h2><div id="feed"></div>` : ''}`;
    document.getElementById('joinBtn').onclick = joinSheet;
    const feed = document.getElementById('feed');
    if (feed) {
      const pinta = () => { feed.innerHTML = posts.length ? listaHTML(posts, { showCommunity: list.length > 1 }) : '<p class="muted">Ninguém publicou ainda. Entre num grupo e comece a conversa.</p>'; };
      bindPosts(feed, () => posts, v => (posts = v), pinta); pinta();
    }
  };
  draw();
}
// a linha do caminho: marca de cada grupo, preenchida até o dia de hoje do plano
function trilha(pct) {
  const d = 'M-10 96 C 40 96 48 40 100 44 S 160 98 212 84 S 262 22 318 30 S 372 72 410 58';
  return `<svg class="trilha" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" pathLength="100"/><path class="feito" d="${d}" pathLength="100" style="stroke-dasharray:${Math.max(0, pct).toFixed(1)} 200"/></svg>`;
}
export function joinSheet() {
  const d = sheet(`<p class="sheet-title">Entrar num grupo</p><p class="muted small">Digite o código de 6 letras que você recebeu.</p>
    <input id="code" class="code-input" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="K7M2QA" aria-label="Código do grupo">
    <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="go">Entrar no grupo</button></div>`);
  const inp = d.querySelector('#code'); inp.onkeydown = e => { if (e.key === 'Enter') d.querySelector('#go').click(); }; setTimeout(() => inp.focus(), 50);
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
const FILTROS = [['', 'Tudo'], ['oracao', 'Oração'], ['versiculo', 'Versículos'], ['leitura', 'Leitura'], ['aviso', 'Avisos']];
export async function viewCommunity(id, querPassar) {
  if (querPassar) history.replaceState(null, '', `#/comunidade/${id}`); // veio de “excluir minha conta”
  const st = { aba: sessionStorage.getItem('comTab:' + id) || 'mural', filtro: '', dia: 0, fala: null, docs: null };
  setHeader('Grupos', '#/grupos'); setTab('groups');
  $view.innerHTML = '<div class="loading">Carregando…</div>';
  const aqui = () => location.hash === `#/comunidade/${id}`;
  const myPlan = S.me.plans.find(p => p.communityId === id);
  let c, posts;
  const carregaGrupo = async () => {
    const s = myPlan?.start; // o começo do plano do grupo decide qual é o dia de hoje
    return api('GET', `/communities/${id}?today=${s ? dayDiff(fromISO(s), todayDate()) : -1}&date=${toISO(todayDate())}`);
  };
  try { [c, posts] = await Promise.all([carregaGrupo(), api('GET', `/communities/${id}/posts`)]); }
  catch (e) { $view.innerHTML = `<p class="loading">${esc(e.message)}</p>`; return; }
  if (!aqui()) return;
  document.title = `${c.name} · Bíblia`;
  const dono = c.role === 'owner', eu = S.me.user.id;
  const plano = c.plan ? (myPlan || { kind: c.plan.kind, days: c.plan.days, start: c.plan.start, done: {} }) : null;
  const info = plano && planInfo(plano), hoje = info ? info.todayIdx : 0;
  st.dia = hoje;
  const lider = c.members.find(m => m.role === 'owner');

  /* ----- partes ----- */
  const leram = () => c.members.filter(m => (m.week || []).includes(hoje));
  const hojeHTML = () => {
    if (!plano) return '';
    if (info.notStarted) return `<section class="hoje-grupo"><p class="hg-dia">A leitura começa ${fmtLong(info.start)}</p><h2>${esc(labelFor(S.books, info.days[0], true))}</h2></section>`;
    const L = leram(), feito = !!myPlan?.done[hoje];
    return `<section class="hoje-grupo"><p class="hg-dia">Leitura de hoje, dia ${hoje + 1}</p>
      <h2>${esc(labelFor(S.books, info.days[hoje], true))}</h2>
      <div class="hg-pe"><button class="hg-quem" data-pessoas>${L.length ? rostos(L, 28, 4) : ''}<span>${L.length ? `${L.length} de ${c.members.length} já ${L.length === 1 ? 'leu' : 'leram'}` : 'Ninguém leu ainda. Comece você'}</span></button>
      ${myPlan ? `<a class="btn sm ${feito ? 'secondary' : 'primary'}" href="#/plano/${myPlan.id}/dia/${hoje}">${feito ? 'Reler' : `Ler, ${minutes(wordsOf(info.days[hoje]))} min`}</a>` : ''}</div></section>`;
  };
  const convite = () => {
    const h = c.handover; if (!h) return '';
    return h.to === eu ? `<section class="passa-lider"><h2>${esc(firstName(lider.name))} quer passar a liderança para você</h2><p>Quem lidera convida e remove pessoas, marca encontros, publica avisos e recebe os pedidos de oração reservados.</p><div class="row"><button class="btn secondary" data-lider="nao">Agora não</button><button class="btn primary" data-lider="sim">Aceitar</button></div></section>`
      : `<section class="passa-lider"><p>Você convidou <b>${esc(h.name)}</b> para liderar o grupo. Falta a pessoa aceitar.</p><button class="link-btn" data-lider="cancela">Cancelar o convite</button></section>`;
  };
  const muralHTML = () => `
    ${convite()}${hojeHTML()}${encontroHTML(c, dono)}
    ${c.pinned ? `<button class="fixado" data-fixado="${c.pinned.id}">${GI.pino}<span><b>${esc(firstName(c.pinned.author_name))}</b> ${esc(c.pinned.text || c.pinned.verse_text)}</span></button>` : ''}
    <div class="escreve"><button class="escreve-campo" data-novo="palavra">${avatar(S.me.user.name, S.me.user.picture, 36)}<span>${temRascunho(id) ? 'Continuar o que você estava escrevendo' : TIPOS.palavra.pede}</span></button>
      <div class="escreve-tipos"><button data-novo="versiculo">${GI.verso}Versículo</button><button data-novo="oracao">${GI.maos}Pedir oração</button>${dono ? `<button data-novo="aviso">${GI.aviso}Aviso</button>` : ''}</div></div>
    <div class="filtros" role="group" aria-label="Mostrar">${FILTROS.filter(([k]) => k !== 'leitura' || plano).map(([k, n]) => `<button aria-pressed="${st.filtro === k}" data-filtro="${k}">${n}${k === 'oracao' && c.openPrayers ? ` <b>${c.openPrayers}</b>` : ''}</button>`).join('')}</div>
    ${st.filtro === 'oracao' && c.openPrayers ? `<button class="chama-oracao" data-orar>${GI.maos}<span><b>Orar agora</b><br>Um pedido de cada vez, sem pressa</span>${ICON.chevron}</button>` : ''}
    <div id="posts"></div><button class="btn secondary" id="more" hidden>Ver publicações mais antigas</button>`;
  const VAZIO = {
    '': ['O mural está em branco', 'Uma frase já começa a conversa: o que Deus falou com você na leitura de hoje?', 'palavra', 'Escrever a primeira'],
    oracao: ['Nenhum pedido por aqui', 'Quando alguém pede oração, o grupo marca “Vou orar” e quem pediu fica sabendo.', 'oracao', 'Pedir oração'],
    versiculo: ['Nenhum versículo ainda', 'Escolha um texto que marcou você, ou toque nele durante a leitura.', 'versiculo', 'Escolher um versículo'],
    leitura: ['Ninguém comentou as leituras', 'Ao terminar a leitura do dia, conte ao grupo o que ficou.', null, ''],
    aviso: ['Nenhum aviso', 'Os avisos de quem criou o grupo ficam aqui.', null, ''],
  };
  const pintaPosts = () => {
    const box = document.getElementById('posts'); if (!box) return;
    const v = VAZIO[st.filtro];
    box.innerHTML = posts.length ? listaHTML(posts, { isOwner: dono }) : `<div class="vazio"><h2>${v[0]}</h2><p>${v[1]}</p>${v[2] ? `<button class="btn secondary" data-novo="${v[2]}">${v[3]}</button>` : ''}</div>`;
    document.getElementById('more').hidden = !(posts.length && posts.length % 20 === 0);
  };
  const buscaPosts = async (antes = '') => api('GET', `/communities/${id}/posts?${st.filtro ? `type=${st.filtro}&` : ''}${antes ? `before=${antes}` : ''}`);
  const recarrega = async () => {
    try { const [g, p] = await Promise.all([carregaGrupo(), buscaPosts()]); c = g; posts = p; if (aqui()) draw(); } catch (err) { fail(err); }
  };

  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const semanaHTML = () => {
    const idx = Array.from({ length: 7 }, (_, k) => hoje - 6 + k);
    const data = i => addDays(info.start, i);
    return `<h2 class="sec">A semana do grupo</h2><div class="semana" role="table" aria-label="Quem leu em cada dia">
      <div class="sem-l sem-cab" role="row"><span role="columnheader"></span>${idx.map(i => `<span role="columnheader" class="${i === hoje ? 'hj' : ''}">${i < 0 ? '' : `${DIAS[data(i).getDay()]}<b>${data(i).getDate()}</b>`}</span>`).join('')}</div>
      ${c.members.filter(m => m.plan_id).map(m => `<div class="sem-l" role="row"><button role="rowheader" data-pessoa="${m.id}">${avatar(m.name, m.picture, 28)}<span>${m.id === eu ? 'Você' : esc(firstName(m.name))}</span></button>${idx.map(i => {
        const leu = (m.week || []).includes(i);
        return `<span role="cell" class="${i === hoje ? 'hj' : ''}">${i < 0 ? '' : `<i class="${leu ? 'leu' : ''}" aria-label="${leu ? 'leu' : 'sem marcação'}">${leu ? ICON.check : ''}</i>`}</span>`;
      }).join('')}</div>`).join('')}</div>
      <p class="muted small sem-nota">Em ordem alfabética. Toque num nome para chamar a pessoa para ler.</p>`;
  };
  const falaHTML = () => {
    const i = st.dia, feita = !!myPlan?.done[i];
    return `<div class="conversa"><div class="conv-cab"><button class="icon-btn" data-dia="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Dia anterior">${ICON.chevron}</button>
        <div class="grow"><h2>Conversa do dia ${i + 1}</h2><p class="muted small">${esc(labelFor(S.books, info.days[i], true))}</p></div>
        <button class="icon-btn" data-dia="1" ${i >= hoje ? 'disabled' : ''} aria-label="Dia seguinte">${ICON.chevron}</button></div>
      <p class="pergunta">${esc(perguntaDoDia(c.plan.kind, i))}</p>
      <button class="escreve-campo" data-fala>${avatar(S.me.user.name, S.me.user.picture, 34)}<span>${feita || !myPlan ? 'Responda ao grupo. Uma frase basta' : 'Uma frase basta'}</span></button>
      <div id="falas">${st.fala ? '' : '<p class="muted small">Carregando…</p>'}</div></div>`;
  };
  const pintaFalas = () => { const b = document.getElementById('falas'); if (b && st.fala) b.innerHTML = st.fala.length ? st.fala.map(p => listaHTML([p], { isOwner: dono })).join('').replace(/<h3 class="dia-mural">.*?<\/h3>/g, '') : '<p class="muted small conv-vazia">Ninguém respondeu ainda. Quem começa anima os outros.</p>'; };
  const buscaFalas = async () => {
    const dia = st.dia; st.fala = null;
    try { const r = await api('GET', `/communities/${id}/posts?day=${dia}`); if (dia === st.dia && aqui()) { st.fala = r.reverse(); pintaFalas(); } } catch { const b = document.getElementById('falas'); if (b) b.innerHTML = '<p class="muted small">A conversa não carregou. Verifique a conexão.</p>'; }
  };
  const leituraHTML = () => {
    if (!plano) return `<div class="vazio"><h2>Este grupo é só de conversa</h2><p>Ele foi criado sem um plano de leitura. Para ler juntos, crie um grupo novo com plano.</p><a class="btn secondary" href="#/comunidades/nova">Criar grupo com plano</a></div><h2 class="sec">${pessoas(c.members.length)}</h2>${membrosHTML()}`;
    if (info.notStarted) return `${hojeHTML()}<h2 class="sec">${pessoas(c.members.length)}</h2>${membrosHTML()}`;
    const partes = labelFor(S.books, info.days[hoje], true).split('; '), feito = !!myPlan?.done[hoje];
    const atras = myPlan && info.next >= 0 && info.next < hoje ? info.late : 0;
    return `<section class="dia-grupo"><div class="dg-num"><b>${hoje + 1}</b><span>de ${info.days.length}</span></div>
        <div class="grow"><p class="muted small">${fmtLong(addDays(info.start, hoje))}</p><ul>${partes.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted small">${minutes(wordsOf(info.days[hoje]))} minutos de leitura</p></div>
        ${myPlan ? `<a class="btn ${feito ? 'secondary' : 'primary'}" href="#/plano/${myPlan.id}/dia/${hoje}">${feito ? 'Você já leu. Reler' : `Ler o dia ${hoje + 1}`}</a>` : '<p class="muted small">Você excluiu seu plano deste grupo.</p>'}
        ${atras ? `<p class="so-voce">Só você vê isto: ${atras === 1 ? 'ficou 1 dia para trás' : `ficaram ${atras} dias para trás`}. Leia o de hoje com o grupo ou <a href="#/plano/${myPlan.id}/dia/${info.next}">retome do dia ${info.next + 1}</a>.</p>` : ''}</section>
      ${falaHTML()}${semanaHTML()}
      ${hoje < info.days.length - 1 ? `<h2 class="sec">O que vem pela frente${myPlan ? `<a href="#/plano/${myPlan.id}">Ver o plano</a>` : ''}</h2><ol class="proximos">${info.days.slice(hoje + 1, hoje + 4).map((d, k) => `<li><span>${k === 0 ? 'Amanhã' : DIAS[addDays(info.start, hoje + 1 + k).getDay()] + ', ' + addDays(info.start, hoje + 1 + k).getDate()}</span><b>${esc(labelFor(S.books, d, true))}</b></li>`).join('')}</ol>` : ''}`;
  };
  const membrosHTML = () => `<ul class="members">${c.members.map(m => `<li class="member">${avatar(m.name, m.picture, 40)}
      <div class="grow"><b>${esc(m.name)}</b>${m.id === eu ? ' <span class="muted small">você</span>' : ''}<br><span class="muted small">${m.role === 'owner' ? 'Criou o grupo' : `No grupo desde ${new Date(m.joined_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`}${c.plan && m.plan_id && (m.week || []).includes(hoje) ? ', leu hoje' : ''}</span></div>
      ${m.id !== eu ? `<button class="pill-btn" data-enc="${m.id}">Chamar</button>` : ''}
      ${dono && m.id !== eu ? `<button class="icon-btn small" data-remove="${m.id}" aria-label="Remover ${esc(m.name)} do grupo">${ICON.close}</button>` : ''}</li>`).join('')}</ul>`;

  /* ----- folhas ----- */
  const pessoasSheet = () => {
    const d = sheet(`<p class="sheet-title">${pessoas(c.members.length)}</p><div id="pess">${membrosHTML()}</div><button class="btn secondary" data-convida style="margin-top:16px">Convidar mais alguém</button>`, 'tall');
    d.addEventListener('click', e => { if (e.target.closest('[data-convida]')) { d.close(); conviteSheet(); } else pessoaClique(e, () => { d.querySelector('#pess').innerHTML = membrosHTML(); }); });
  };
  const pessoaClique = async (e, refaz) => {
    const enc = e.target.closest('[data-enc]'), rem = e.target.closest('[data-remove]');
    if (enc) return encourageSheet(id, c.members.find(m => m.id === enc.dataset.enc));
    if (!rem) return;
    const m = c.members.find(x => x.id === rem.dataset.remove);
    if (!await ask(`Remover ${m.name} do grupo? O código de convite será trocado, para a pessoa não voltar sem você saber.`, 'Remover', true)) return;
    try { await api('DELETE', `/communities/${id}/members/${m.id}`); c.members = c.members.filter(x => x.id !== m.id); refaz(); draw(); } catch (err) { fail(err); }
  };
  const conviteSheet = () => {
    const d = sheet(`<p class="sheet-title">Convidar para ${esc(c.name)}</p>
      <div class="invite-box"><p class="muted" style="margin:0">Código do grupo</p><p class="invite-code">${esc(c.inviteCode)}</p><p class="muted small">Quem tiver o código ou o link entra no grupo.</p></div>
      <button class="btn primary" data-envia style="margin-top:14px">Enviar convite</button>
      ${dono ? '<button class="link-btn" data-troca style="margin-top:10px">Trocar o código</button>' : ''}`);
    d.addEventListener('click', async e => {
      if (e.target.closest('[data-envia]')) return shareOrCopy(`Vem ler a Bíblia com a gente no grupo “${c.name}”. Código: ${c.inviteCode}`, `${appUrl()}#/convite/${c.inviteCode}`);
      if (!e.target.closest('[data-troca]') || !await ask('Trocar o código? O código e o link antigos param de funcionar.', 'Trocar o código')) return;
      try { c.inviteCode = (await api('POST', `/communities/${id}/code`)).inviteCode; d.querySelector('.invite-code').textContent = c.inviteCode; toast('Código trocado'); } catch (err) { fail(err); }
    });
  };
  const editaSheet = () => {
    const d = sheet(`<p class="sheet-title">Editar grupo</p>
      <input id="en" maxlength="60" value="${esc(c.name)}" class="full" aria-label="Nome"><textarea id="ed" rows="3" maxlength="300" placeholder="Para quem é">${esc(c.description)}</textarea>
      <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="sv">Salvar</button></div>`);
    d.querySelector('#sv').onclick = async () => {
      const name = d.querySelector('#en').value.trim(), description = d.querySelector('#ed').value.trim();
      try { await api('PATCH', `/communities/${id}`, { name, description }); c.name = name; c.description = description; d.close(); draw(); toast('Salvo'); } catch (err) { fail(err); }
    };
  };
  const liderSheet = () => {
    const outros = c.members.filter(m => m.id !== eu);
    if (!outros.length) return toast('Convide alguém para o grupo primeiro');
    const d = sheet(`<p class="sheet-title">Passar a liderança</p><p class="muted">Escolha quem vai cuidar do grupo. Só muda quando a pessoa aceitar, e você continua como participante. Os pedidos de oração reservados que você recebeu não passam para ela.</p>
      <div class="menu">${outros.map(m => `<button data-u="${m.id}">${avatar(m.name, m.picture, 34)}${esc(m.name)}</button>`).join('')}</div>`, 'tall');
    d.addEventListener('click', async e => {
      const b = e.target.closest('[data-u]'); if (!b) return; d.close();
      const m = c.members.find(x => x.id === b.dataset.u);
      if (!await ask(`Convidar ${m.name} para liderar “${c.name}”?`, 'Convidar')) return;
      try { await api('POST', `/communities/${id}/handover`, { to: m.id }); toast('Convite enviado'); st.aba = 'mural'; recarrega(); } catch (err) { fail(err); }
    });
  };
  const menuSheet = () => {
    const d = sheet(`<p class="sheet-title">${esc(c.name)}</p><div class="menu">
      <button data-m="convida">${ICON.share}Convidar</button><button data-m="pessoas">${ICON.people}Ver as pessoas</button>
      ${dono ? `<button data-m="edita">${ICON.pen}Editar nome e descrição</button><button data-m="lider">${ICON.people}Passar a liderança</button><button data-m="exclui" class="danger">${ICON.close}Excluir grupo</button>` : `<button data-m="sai" class="danger">${ICON.close}Sair do grupo</button>`}</div>`);
    d.addEventListener('click', async e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d.close();
      if (m === 'convida') return conviteSheet();
      if (m === 'pessoas') return pessoasSheet();
      if (m === 'edita') return editaSheet();
      if (m === 'lider') return liderSheet();
      if (m === 'exclui') {
        if (!await ask(`Excluir “${c.name}”? O mural, as notas e a lista de pessoas somem. O plano de cada um continua como plano pessoal.`, 'Excluir grupo', true)) return;
        try { await api('DELETE', `/communities/${id}`); await reloadMe(); toast('Grupo excluído'); location.hash = '#/grupos'; } catch (err) { fail(err); }
      } else {
        if (!await ask(`Sair de “${c.name}”? Seu plano continua como plano pessoal.`, 'Sair do grupo', true)) return;
        try { await api('POST', `/communities/${id}/leave`); await reloadMe(); toast('Você saiu do grupo'); location.hash = '#/grupos'; } catch (err) { fail(err); }
      }
    });
  };

  /* ----- tela ----- */
  const draw = () => {
    const abas = [['mural', 'Mural'], ['caminho', plano ? 'Leitura' : 'Pessoas'], ['notas', 'Notas']];
    if (!abas.some(a => a[0] === st.aba)) st.aba = 'mural';
    $view.innerHTML = `
      <header class="grupo-capa" style="--g:${markColor(c.id)}">${trilha(info && !info.notStarted ? ((hoje + 1) / info.days.length) * 100 : 0)}
        <div class="gc-topo"><h1>${esc(c.name)}</h1><button class="icon-btn" data-menu aria-label="Opções do grupo">${ICON.more}</button></div>
        ${c.description ? `<p>${esc(c.description)}</p>` : ''}
        <div class="gc-pe"><button class="gc-gente" data-pessoas aria-label="Ver as ${pessoas(c.members.length)}">${rostos(c.members, 30, 5)}</button><button class="gc-convida" data-convidar>Convidar</button></div>
        ${plano ? `<p class="gc-plano">${esc(planDef(c.plan.kind).title)}${info.notStarted ? '' : `, dia ${hoje + 1} de ${info.days.length}`}</p>` : ''}</header>
      <div class="tabs" role="tablist">${abas.map(([k, n]) => `<button role="tab" aria-selected="${st.aba === k}" data-tab="${k}">${n}${k === 'notas' && st.docs?.length ? ` <span class="conta">${st.docs.length}</span>` : ''}</button>`).join('')}</div>
      <div id="aba">${st.aba === 'mural' ? muralHTML() : st.aba === 'caminho' ? leituraHTML() : `<div id="notas">${notasHTML(st.docs, c)}</div>`}</div>`;
    if (st.aba === 'mural') {
      bindPosts(document.getElementById('posts'), () => posts, v => (posts = v), pintaPosts, { isOwner: dono, onPin: recarrega });
      pintaPosts();
    } else if (st.aba === 'caminho' && plano && !info.notStarted) {
      bindPosts(document.getElementById('falas'), () => st.fala || [], v => (st.fala = v), pintaFalas, { isOwner: dono, onPin: recarrega });
      st.fala ? pintaFalas() : buscaFalas();
    } else if (st.aba === 'notas') bindNotas(document.getElementById('notas'), id, () => st.docs, draw);
  };
  $view.onclick = async e => {
    const q = s => e.target.closest(s);
    if (q('[data-tab]')) { st.aba = q('[data-tab]').dataset.tab; sessionStorage.setItem('comTab:' + id, st.aba); return draw(); }
    if (q('[data-menu]')) return menuSheet();
    if (q('.encontro, [data-enc-novo]') && await cliqueEncontro(e, { c, cid: id, dono, pergunta: plano && !info.notStarted ? perguntaDoDia(c.plan.kind, hoje) : '', muda: m => { c.meeting = m; const y = scrollY; draw(); scrollTo(0, y); }, recarrega })) return;
    const pl = q('[data-lider]')?.dataset.lider;
    if (pl) {
      try { await api(pl === 'sim' ? 'POST' : 'DELETE', `/communities/${id}/handover${pl === 'sim' ? '/accept' : ''}`); toast(pl === 'sim' ? 'Agora você lidera o grupo' : pl === 'nao' ? 'Tudo bem. Avisamos quem convidou' : 'Convite cancelado'); } catch (err) { fail(err); }
      return viewCommunity(id);
    }
    if (q('[data-convidar]')) return conviteSheet();
    if (q('[data-pessoas]')) return pessoasSheet();
    if (q('[data-novo]')) return escrever({ cid: id, tipo: q('[data-novo]').dataset.novo, dono, lider: lider?.name, depois: recarrega });
    if (q('[data-fala]')) return escrever({ cid: id, day: st.dia, pergunta: perguntaDoDia(c.plan.kind, st.dia), depois: buscaFalas });
    if (q('[data-orar]')) return orarAgora(id, recarrega);
    if (q('[data-filtro]')) {
      st.filtro = q('[data-filtro]').dataset.filtro;
      try { posts = await buscaPosts(); } catch (err) { return fail(err); }
      const y = scrollY; draw(); scrollTo(0, y); return;
    }
    if (q('[data-fixado]')) {
      const alvo = () => document.querySelector(`[data-post="${c.pinned.id}"]`);
      if (!alvo() && st.filtro !== 'aviso') { st.filtro = 'aviso'; try { posts = await buscaPosts(); } catch (err) { return fail(err); } draw(); }
      const el = alvo(); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('pisca'); } else toast(c.pinned.text.slice(0, 200));
      return;
    }
    if (q('[data-dia]')) { st.dia = Math.min(hoje, Math.max(0, st.dia + +q('[data-dia]').dataset.dia)); st.fala = null; const y = scrollY; draw(); scrollTo(0, y); return; }
    if (q('[data-pessoa]')) { const m = c.members.find(x => x.id === q('[data-pessoa]').dataset.pessoa); if (m.id !== eu) encourageSheet(id, m); return; }
    if (q('#more')) { try { posts = posts.concat(await buscaPosts(posts[posts.length - 1].created_at)); pintaPosts(); } catch (err) { fail(err); } return; }
    if (q('[data-enc],[data-remove]') && q('#aba')) pessoaClique(e, () => {});
  };
  draw();
  if (querPassar && dono) liderSheet();
  api('GET', `/communities/${id}/docs`).then(r => { st.docs = r; if (!aqui()) return; if (st.aba === 'notas') draw(); else { const t = $view.querySelector('[data-tab=notas]'); if (t && r.length) t.innerHTML = `Notas <span class="conta">${r.length}</span>`; } }).catch(() => { st.docs = []; });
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
