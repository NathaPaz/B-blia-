// Hoje: o caminho (66 livros), a semana, a leitura do dia, o versículo do dia e os grupos.
import { votdFor, parseRef } from './plans.js';
import {
  S, $view, api, fail, toast, esc, sheet, setHeader, setTab, avatar, timeAgo, greeting, prefs, savePrefs, ICON,
  activePlan, planInfo, planName, labelFor, minutes, wordsOf, toISO, fromISO, dayDiff, fmtLong, todayDate, addDays, HL, markColor,
  verseText, verseRef, persist,
} from './core.js';
import { imageSheet, shareToCommunity, noteSheet } from './reader.js';
import { ribbonHTML, legendHTML, chaptersRead, planCover, genreOf } from './path.js';
import { assuntos } from './biblia/titulos.js';
import { paraHoje, memoriza } from './memoria.js';
import { cartaoAno } from './ano.js';
import { novoCodigoSheet } from './conta.js';
import { ceuHTML } from './inicio/ceu.js';
import { ligacoesSheet } from './leitura/leitura.js';
import { GI, rostos, firstName } from './grupo/mural.js';
import { isStudy, studyThumb, studyTitle } from './estudos/estudo.js';
import { pushState, enablePush, setBadge } from './push.js';

// sem internet, vale a última conta que chegou (só desta pessoa)
const STATS = 'biblia-stats-v1';
export function statsGuardadas() { try { const g = JSON.parse(localStorage.getItem(STATS)); if (!S.stats && g?.eu === S.me.user.id) S.stats = g.st; } catch {} }
export async function loadStats() {
  try { S.stats = await api('GET', `/stats?today=${toISO(todayDate())}`); localStorage.setItem(STATS, JSON.stringify({ eu: S.me.user.id, st: S.stats })); }
  catch { statsGuardadas(); }
}
export async function loadUnread() {
  try { const n = await api('GET', '/notifications'); S.unread = n.filter(x => !x.read_at).length; setBadge(S.unread); } catch {}
}
const fmtInt = n => n.toLocaleString('pt-BR');

export function weekHTML() {
  const st = S.stats || { streak: 0, yearDays: [] };
  const set = new Set(st.recentDays || st.yearDays || []);
  const today = todayDate(), letras = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dias = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), n = dias.filter(d => set.has(toISO(d))).length;
  const frase = st.streak > 1 ? `${st.streak} dias seguidos por aqui` : n > 1 ? `${n} dos últimos 7 dias por aqui` : 'Que bom ver você aqui hoje';
  return `<section class="semana-eu" aria-label="Sua semana"><p>${frase}</p>
    <ol>${dias.map((d, i) => `<li class="${set.has(toISO(d)) ? 'on' : ''}${i === 6 ? ' hj' : ''}"><i>${set.has(toISO(d)) ? ICON.check : ''}</i>${i === 6 ? 'hoje' : letras[d.getDay()]}</li>`).join('')}</ol></section>`;
}

/* cartão para ligar as notificações (volta a aparecer 2 dias depois de "Agora não") */
function pushCardHTML() {
  const st = pushState();
  if (st === 'on' || st === 'unsupported' || st === 'denied') return '';
  if (prefs.pushLater && Date.now() - prefs.pushLater < 2 * 86400000) return '';
  return `<section class="push-card" id="pushCard" aria-label="Notificações">
    <div class="push-ico">${ICON.bell}</div>
    <div class="grow"><p class="push-title">Quer um lembrete para ler?</p>
      <p class="meta">Na hora que você escolher, junto com os recados do grupo.</p>
      <div class="row"><button class="btn primary" id="pushOn">Ativar</button><button class="btn secondary" id="pushLater">Agora não</button></div></div>
  </section>`;
}
function bindPushCard() {
  const on = document.getElementById('pushOn'); if (!on) return;
  on.onclick = async () => {
    on.disabled = true;
    const r = await enablePush();
    if (r.ok) { document.getElementById('pushCard')?.remove(); toast('Notificações ativadas. Ajuste os horários em Eu → Ajustes.'); }
    else { on.disabled = false; toast(r.why); }
  };
  document.getElementById('pushLater').onclick = () => { prefs.pushLater = Date.now(); savePrefs(); document.getElementById('pushCard')?.remove(); };
}

/* ---------- a leitura de hoje ---------- */
const partesDe = units => labelFor(S.books, units, true).split('; ');
function leituraHTML(plan) {
  const info = planInfo(plan), g = !!plan.communityId;
  if (info.finished) return `<section class="hoje-leitura"><div class="hl-topo"><span>${esc(planName(plan))}</span></div><h2>Você chegou ao fim deste plano</h2><p class="hl-meta">Foram ${info.days.length} dias. Que tal o próximo?</p><a class="btn primary" href="#/planos">Escolher outro plano</a><a class="link-btn hl-extra" href="#/plano/${plan.id}">Rever este plano</a></section>`;
  const i = info.next, units = info.days[i], url = `#/plano/${plan.id}/dia/${i}`;
  const leuHoje = !info.notStarted && !!plan.done[info.todayIdx], atras = i < info.idx ? info.idx - i : 0;
  const ponto = prefs.ponto?.h === url && prefs.ponto.v.match(/^v-(\w+)-(\d+)-(\d+)$/);
  const aviso = info.notStarted ? `Começa ${fmtLong(info.start)}. Se quiser, já pode ler.` : leuHoje && !atras ? 'A leitura de hoje está feita. Se quiser adiantar, a próxima é esta.' : atras ? `Você parou no dia ${i + 1}. Continue daqui, sem pressa.` : '';
  return `<section class="hoje-leitura" aria-label="Leitura de hoje">
    <div class="hl-topo"><span>${esc(planName(plan))}</span><a href="#/planos">Trocar de plano</a></div>
    ${leuHoje && !atras ? `<p class="hl-feito">${ICON.check}Leitura de hoje feita</p>` : ''}
    ${isStudy(plan.kind) ? `<a class="hoje-estudo" href="${url}">${studyThumb(plan.kind, i, false)}<b>${esc(studyTitle(plan.kind, i))}</b></a>` : ''}
    <h2${isStudy(plan.kind) ? ' class="menor"' : ''}>${partesDe(units).map(esc).join('<br>')}</h2>
    ${isStudy(plan.kind) ? '' : '<p class="hl-temas" hidden></p>'}
    <p class="hl-meta">Dia ${i + 1} de ${info.days.length}, ${minutes(wordsOf(units))} min de leitura</p>
    ${aviso ? `<p class="hl-aviso">${aviso}</p>` : ''}
    <a class="btn ${leuHoje && !atras ? 'secondary' : 'primary'}" href="${url}">${ponto ? `Continuar de ${esc(verseRef(ponto[1], +ponto[2], +ponto[3]))}` : leuHoje && !atras ? 'Adiantar a leitura' : 'Ler agora'}</a>
    ${atras && g ? `<a class="link-btn hl-extra" href="#/plano/${plan.id}/dia/${info.todayIdx}">Ou ler o de hoje com o grupo: ${esc(partesDe(info.days[info.todayIdx]).join('; '))}</a>` : ''}
    <div class="hl-grupo" data-grupo="${plan.communityId || ''}"></div></section>`;
}
function comecoHTML() {
  const op = [['gospels', 'Conhecer Jesus', 'Os quatro Evangelhos, em 30 dias'], ['e-sinais', 'Um milagre por dia', '35 dias com cenas para tocar'], ['e-ano', 'A Bíblia toda', 'Um ano, com uma reflexão por dia']];
  return `<section class="hoje-leitura"><h2>Por onde você quer começar?</h2><p class="hl-meta">Um pouco por dia já basta. O app guarda onde você parou.</p>
    <div class="comecos">${op.map(([id, t, d]) => `<a href="#/novo/${id}">${ribbonHTML({ cover: planCover(id), thin: true })}<b>${t}</b><span>${d}</span></a>`).join('')}</div>
    <a class="btn secondary" href="#/planos">Ver todos os planos</a><a class="link-btn hl-extra" href="#/biblia">Só quero abrir a Bíblia</a></section>`;
}
function outrosHTML(ativo) {
  const l = S.me.plans.filter(p => p !== ativo && !planInfo(p).finished);
  if (!l.length) return '';
  return `<h2 class="sec">Seus outros planos</h2><ul class="outros">${l.slice(0, 4).map(p => {
    const f = planInfo(p), feito = !f.notStarted && !!p.done[f.todayIdx] && f.next >= f.idx;
    return `<li><a href="#/plano/${p.id}/dia/${f.next}"><span class="grow"><b>${esc(planName(p))}</b><span>${feito ? 'Feito hoje. A seguir, ' : ''}${esc(partesDe(f.days[f.next]).join('; '))}</span></span>${feito ? `<i class="feito">${ICON.check}</i>` : ICON.chevron}</a></li>`;
  }).join('')}</ul>`;
}
/* ---------- da sua Bíblia: um versículo marcado ou anotação de outro dia ---------- */
function lembranca(day) {
  const velho = Date.now() - 2 * 86400000;
  const l = [...S.me.notes.filter(n => n.created_at < velho).map(n => ({ t: 'nota', b: n.book, c: n.chapter, v: range(n.verse, n.verse_to || n.verse), em: n.created_at, texto: n.text })),
    ...juntaMarcas(S.me.verses.filter(v => v.created_at < velho))].sort((a, b) => a.em - b.em);
  return l.length ? l[Math.floor(day / 86400000) % l.length] : null;
}
const range = (a, b) => { const r = []; for (let v = a; v <= b; v++) r.push(v); return r; };
function juntaMarcas(vs) { // versículos vizinhos marcados juntos viram um só
  const o = [];
  for (const v of vs.slice().sort((a, b) => a.book.localeCompare(b.book) || a.chapter - b.chapter || a.verse - b.verse)) {
    const u = o[o.length - 1];
    if (u && u.b === v.book && u.c === v.chapter && u.v[u.v.length - 1] === v.verse - 1 && u.v.length < 4) u.v.push(v.verse);
    else o.push({ t: 'marca', b: v.book, c: v.chapter, v: [v.verse], em: v.created_at, cor: v.color });
  }
  return o;
}
const quando = ms => { const d = Math.round((Date.now() - ms) / 86400000); return d < 14 ? `há ${d} dias` : d < 60 ? `há ${Math.round(d / 7)} semanas` : d < 365 ? `há ${Math.round(d / 30)} meses` : `há ${d < 550 ? 'um ano' : 'mais de um ano'}`; };

const memoriaCard = () => { const n = paraHoje().length; return n ? `<a class="linha-mem" href="#/memorizar"><span class="grow">${n === 1 ? 'Um versículo' : `${n} versículos`} para relembrar hoje</span><b>Treinar</b></a>` : ''; };
// quem criou a conta antes dos códigos: sem ele, esquecer a senha é perder a conta
const codigoCard = () => (S.me.user.recovery === false && (!prefs.codigoDepois || Date.now() - prefs.codigoDepois > 7 * 86400000) ? `<section class="cartao-cod"><p><b>Se você esquecer a senha, como volta?</b> Crie um código e guarde. Leva um minuto.</p><div class="row"><button class="btn secondary" id="codDepois">Depois</button><button class="btn primary" id="codJa">Criar código</button></div></section>` : '');
export async function viewToday() {
  setHeader(null); setTab('home');
  const u = S.me.user;
  const day = todayDate(), iso = toISO(day);
  const read = chaptersRead();
  const plan = activePlan(), info = plan && planInfo(plan);
  const here = info && !info.finished ? info.days[info.next][0]?.[0] ?? null : null;
  const ref = votdFor(day);
  const unit = parseRef(S.books, ref)[0];
  const code = S.books[unit[0]].id, c = unit[1];
  const verses = range(unit[2] || 1, unit[3] || unit[2] || 1);
  const ref2 = verseRef(code, c, verses), lem = lembranca(+day);

  $view.innerHTML = `
    <header class="abre">${ceuHTML()}
      <div class="abre-t"><div><p>${day.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>${greeting()}, ${esc(u.name.split(' ')[0])}</h1></div>
        <a class="bell" href="#/notificacoes" aria-label="${S.unread ? `Notificações, ${S.unread} novas` : 'Notificações'}">${ICON.bell}${S.unread ? `<i class="badge-n">${S.unread > 9 ? '9+' : S.unread}</i>` : ''}</a></div></header>
    ${plan ? leituraHTML(plan) : comecoHTML()}
    ${codigoCard()}${cartaoAno()}
    ${memoriaCard()}${weekHTML()}
    ${pushCardHTML()}
    <section class="palavra-dia" aria-label="Versículo do dia">
      <p class="pd-t">Versículo do dia</p>
      <blockquote id="votdText">…</blockquote>
      <a class="pd-ref" href="#/biblia/${code}/${c}/${verses[0]}">${esc(ref2)}</a>
      <div class="pd-acoes"><button id="like">${ICON.heart}<span>Amei</span></button><button id="vgroup">${ICON.people}<span>Grupo</span></button><button id="vimg">${ICON.image}<span>Imagem</span></button><button id="vmore">${ICON.more}<span>Mais</span></button></div>
    </section>
    ${outrosHTML(plan)}
    <div id="groupPeek"></div>
    ${lem ? `<section class="lembra"><h2 class="sec">Da sua Bíblia</h2><a href="#/biblia/${lem.b}/${lem.c}/${lem.v[0]}" style="--hl:${HL[lem.cor] || 'var(--lapis)'}"><p id="lemText">…</p><span><b>${esc(verseRef(lem.b, lem.c, lem.v))}</b> ${lem.t === 'nota' ? `Você anotou ${quando(lem.em)}` : `Você marcou ${quando(lem.em)}`}</span>${lem.t === 'nota' ? `<q>${esc(lem.texto.length > 180 ? lem.texto.slice(0, 180) + '…' : lem.texto)}</q>` : ''}</a></section>` : ''}
    <section class="caminho-eu" aria-label="Seu caminho pela Bíblia">
      <h2 class="sec">Seu caminho pela Bíblia<a href="#/biblia">Ver livros</a></h2>
      <p>${read.size ? `<b>${fmtInt(read.size)}</b> de 1.189 capítulos lidos${here !== null ? `. Agora você está em <b>${esc(S.books[here].name)}</b>, ${genreOf(here).id === 'lei' || genreOf(here).id === 'poe' ? 'na' : 'em'} ${esc(genreOf(here).name)}` : ''}.` : 'Cada faixa é um livro. Elas ganham cor conforme você lê.'}</p>
      ${ribbonHTML({ read, here })}${legendHTML()}
    </section>`;

  bindPushCard();
  const cj = document.getElementById('codJa'); if (cj) { cj.onclick = novoCodigoSheet; document.getElementById('codDepois').onclick = () => { prefs.codigoDepois = Date.now(); savePrefs(); viewToday(); }; }
  if (info && !info.finished) assuntos(info.days[info.next]).then(l => { const e = $view.querySelector('.hl-temas'); if (e && l.length) { e.textContent = l.slice(0, 3).join(', '); e.hidden = false; } });
  if (lem) verseText(lem.b, lem.c, lem.v).then(t => { const e = document.getElementById('lemText'); if (e) e.textContent = t; }).catch(() => {});
  espiaGrupos(plan);
  const text = await verseText(code, c, verses).catch(() => '');
  const tEl = document.getElementById('votdText');
  if (!tEl) return;
  tEl.textContent = text || 'O texto não carregou. Verifique a conexão.';
  if (text.length > 170) tEl.classList.add('longo');
  const likeBtn = document.getElementById('like');
  const setLike = s => {
    likeBtn.innerHTML = `${s.liked ? ICON.heartFill : ICON.heart}<span>${s.likes ? fmtInt(s.likes) : 'Amei'}</span>`;
    likeBtn.setAttribute('aria-label', `Amei${s.likes ? `, ${s.likes} pessoas` : ''}`); likeBtn.setAttribute('aria-pressed', !!s.liked);
    likeBtn.dataset.liked = s.liked ? '1' : '';
  };
  api('GET', `/votd/${iso}`).then(setLike).catch(() => {});
  likeBtn.onclick = async () => { try { setLike(await api('POST', `/votd/${iso}/like`, { liked: !likeBtn.dataset.liked })); } catch (e) { fail(e); } };
  document.getElementById('vimg').onclick = () => imageSheet(text, ref2);
  document.getElementById('vgroup').onclick = () => shareToCommunity(code, c, verses, text);
  document.getElementById('vmore').onclick = () => {
    const d = sheet(`<p class="sheet-title">${esc(ref2)}</p><div class="menu">
      <a href="#/biblia/${code}/${c}/${verses[0]}" data-close>${ICON.plan}Ler o capítulo inteiro</a>
      <button data-m="liga">${ICON.search}Ver textos ligados</button>
      <button data-m="decor">${ICON.bolt}Memorizar</button>
      <button data-m="hl">${ICON.pen}Marcar na minha Bíblia</button>
      <button data-m="note">${ICON.note}Escrever no diário</button>
      <button data-m="copy">${ICON.copy}Copiar o texto</button></div>`);
    d.addEventListener('click', async e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d.close();
      if (m === 'decor') return memoriza(code, c, verses);
      if (m === 'liga') return ligacoesSheet(code, c, verses);
      if (m === 'note') return noteSheet(code, c, verses[0], verses[verses.length - 1], null);
      if (m === 'copy') { try { await navigator.clipboard.writeText(`“${text}” — ${ref2} (BLIVRE)`); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); } return; }
      try {
        const rows = await api('POST', '/verses', { book: code, chapter: c, verses, color: 'yellow' });
        S.me.verses = S.me.verses.filter(x => !(x.book === code && x.chapter === c && verses.includes(x.verse))).concat(rows);
        persist(); toast('Marcado na sua Bíblia');
      } catch (err) { fail(err); }
    });
  };
}
// O que está acontecendo nos grupos: quem já leu, pedidos de oração e a última conversa
async function espiaGrupos(plan) {
  const box = document.getElementById('groupPeek');
  let grupos, posts;
  try { [grupos, posts] = await Promise.all([api('GET', '/communities'), api('GET', '/feed')]); } catch { return; }
  if (!box?.isConnected) return;
  if (!grupos.length) { box.innerHTML = `<section class="convite-grupo"><div class="grow"><h2>Ler junto ajuda a continuar</h2><p>Chame a família ou a célula: cada um lê no seu celular e vocês conversam sobre o texto.</p></div><a class="btn secondary" href="#/grupos">Criar ou entrar num grupo</a></section>`; return; }
  const deHoje = g => { const p = S.me.plans.find(x => x.communityId === g.id); return p ? dayDiff(fromISO(p.start), todayDate()) : -1; };
  const det = await Promise.all(grupos.slice(0, 3).map(g => api('GET', `/communities/${g.id}?today=${deHoje(g)}`).catch(() => null)));
  if (!box.isConnected) return;
  const leram = (g, d) => (d?.members || []).filter(m => (m.week || []).includes(deHoje(g)));
  box.innerHTML = `<h2 class="sec">Nos seus grupos<a href="#/grupos">Ver todos</a></h2><div class="espia">${grupos.slice(0, 3).map((g, i) => {
    const d = det[i], L = leram(g, d), p = posts.find(x => x.community_id === g.id);
    const fala = p && (p.type === 'oracao' ? 'fez um pedido de oração' : p.text ? `“${p.text.length > 110 ? p.text.slice(0, 110) + '…' : p.text}”` : `compartilhou ${verseRef(p.verse_book, p.verse_chapter, p.verse_from)}`);
    return `<a href="#/comunidade/${g.id}" style="--g:${markColor(g.id)}"><h3>${esc(g.name)}</h3>
      ${p ? `<span class="es-fala">${avatar(p.author_name, p.author_picture, 34)}<span><b>${esc(firstName(p.author_name))}</b> ${esc(fala)}<br><span class="muted small">${timeAgo(p.created_at)}</span></span></span>` : '<span class="muted">Ainda sem conversa. Comece você.</span>'}
      ${d && (d.plan || d.openPrayers) ? `<span class="es-pe">${d.plan ? `<span>${L.length ? `${L.length} de ${d.members.length} já ${L.length === 1 ? 'leu' : 'leram'} hoje` : 'Ninguém leu ainda hoje'}</span>` : ''}${d.openPrayers ? `<span class="es-ora">${GI.maos}${d.openPrayers} ${d.openPrayers === 1 ? 'pedido de oração' : 'pedidos de oração'}</span>` : ''}</span>` : ''}</a>`;
  }).join('')}</div>`;
  // no cartão da leitura: quem do grupo já leu
  const slot = document.querySelector('.hl-grupo'), k = grupos.findIndex(g => g.id === plan?.communityId);
  if (slot && k >= 0 && det[k]) {
    const L = leram(grupos[k], det[k]).filter(m => m.id !== S.me.user.id);
    if (L.length) slot.innerHTML = `${rostos(L, 26, 4)}<span>${esc(L.length < 3 ? L.map(m => firstName(m.name)).join(' e ') : `${firstName(L[0].name)}, ${firstName(L[1].name)} e mais ${L.length - 2}`)} já ${L.length === 1 ? 'leu' : 'leram'} hoje</span>`;
  }
}

export async function viewNotifications() {
  setHeader('Notificações', '#/'); setTab('home');
  $view.innerHTML = '<p class="loading">Carregando…</p>';
  let list;
  try { list = await api('GET', '/notifications'); } catch (e) { $view.innerHTML = `<p class="loading">${esc(e.message)}</p>`; return; }
  if (S.unread) { api('POST', '/notifications/read').catch(() => {}); S.unread = 0; setTab('home'); }
  setBadge(0);
  if (!list.length) { $view.innerHTML = '<div class="empty"><p class="display">Nada por aqui ainda.</p><p class="muted">Tudo o que acontece nos seus grupos aparece aqui: publicações, comentários, reações, notas, quem já leu e quem chamou você para ler.</p></div>'; return; }
  const what = n => n.type === 'comment' ? `comentou na sua publicação em <b>${esc(n.community_name || '')}</b>: “${esc(n.text)}”`
    : n.type === 'reaction' ? `reagiu com ${esc([...(n.text || '').split(' ')][0])} à sua publicação em <b>${esc(n.community_name || '')}</b>${n.text && n.text.indexOf(' ') > 0 && n.text.slice(n.text.indexOf(' ') + 1).trim() ? `: “${esc(n.text.slice(n.text.indexOf(' ') + 1).slice(0, 80))}${n.text.length > 80 ? '…' : ''}”` : ''}`
    : n.type === 'encourage' ? `chamou você para ler: <b>${esc(n.text)}</b>`
    : n.type === 'pray' ? `está orando pelo seu pedido em <b>${esc(n.community_name || '')}</b>`
    : n.type === 'answered' ? `contou que um pedido pelo qual você orou foi respondido, em <b>${esc(n.community_name || '')}</b>`
    : n.type === 'post' ? `publicou em <b>${esc(n.community_name || '')}</b>: “${esc(n.text || '')}”`
    : n.type === 'gcomment' ? `comentou no mural de <b>${esc(n.community_name || '')}</b>: “${esc(n.text || '')}”`
    : n.type === 'doc' ? `${(n.text || '').startsWith('criou|') ? 'criou' : 'editou'} a nota <b>${esc((n.text || '').replace(/^(criou|editou)\|/, ''))}</b> em ${esc(n.community_name || '')}`
    : n.type === 'handover' ? `quer passar para você a liderança de <b>${esc(n.community_name || '')}</b>. Toque para responder`
    : n.type === 'handno' ? `não pode assumir a liderança de <b>${esc(n.community_name || '')}</b> agora`
    : n.type === 'leader' ? `agora lidera <b>${esc(n.community_name || '')}</b>`
    : n.type === 'meeting' ? `marcou um encontro em <b>${esc(n.community_name || '')}</b>: ${esc(n.text || '')}. Você vai?`
    : n.type === 'read' ? `já fez a leitura (${esc(n.text || '')}) em <b>${esc(n.community_name || '')}</b>. E você?`
    : `entrou no grupo <b>${esc(n.community_name || '')}</b>`;
  const href = n => n.type === 'doc' && n.post_id ? `#/nota/${n.post_id}` : n.community_id ? `#/comunidade/${n.community_id}` : '#/';
  $view.innerHTML = `<ul class="notifs">${list.map(n => `<li class="${n.read_at ? '' : 'unread'}"><a href="${href(n)}">
    ${avatar(n.actor_name, n.actor_picture, 38)}<span class="grow"><b>${esc(n.actor_name)}</b> ${what(n)}<br><span class="muted small">${timeAgo(n.created_at)}</span></span></a></li>`).join('')}</ul>`;
}
