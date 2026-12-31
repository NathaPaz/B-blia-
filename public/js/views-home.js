// Hoje: o caminho (66 livros), a semana, a leitura do dia, o versículo do dia e os grupos.
import { votdFor, parseRef } from './plans.js';
import {
  S, $view, api, fail, toast, esc, sheet, setHeader, setTab, avatar, timeAgo, greeting, prefs, savePrefs, ICON,
  activePlan, planInfo, planName, labelFor, minutes, wordsOf, toISO, todayDate, addDays,
  verseText, verseRef, persist,
} from './core.js';
import { imageSheet, shareToCommunity, noteSheet } from './reader.js';
import { ribbonHTML, legendHTML, chaptersRead } from './path.js';
import { isStudy, studyThumb, studyTitle } from './estudos/estudo.js';
import { pushState, enablePush, setBadge } from './push.js';

export async function loadStats() {
  try { S.stats = await api('GET', `/stats?today=${toISO(todayDate())}`); } catch {}
}
export async function loadUnread() {
  try { const n = await api('GET', '/notifications'); S.unread = n.filter(x => !x.read_at).length; setBadge(S.unread); } catch {}
}
const fmtInt = n => n.toLocaleString('pt-BR');

export function weekHTML() {
  const st = S.stats || { streak: 0, bestStreak: 0, yearDays: [] };
  const set = new Set(st.yearDays || []);
  const today = todayDate();
  const letters = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return `<div class="week">
    <ol>${days.map((d, i) => `<li class="${set.has(toISO(d)) ? 'on' : ''}${i === 6 ? ' today' : ''}">${letters[d.getDay()]}<span></span></li>`).join('')}</ol>
    <p><b>${st.streak} ${st.streak === 1 ? 'dia' : 'dias'}</b>${st.streak === 1 ? 'seguido' : 'seguidos'}. Recorde: ${st.bestStreak}.</p>
  </div>`;
}

/* cartão para ligar as notificações (volta a aparecer 2 dias depois de "Agora não") */
function pushCardHTML() {
  const st = pushState();
  if (st === 'on' || st === 'unsupported' || st === 'denied') return '';
  if (prefs.pushLater && Date.now() - prefs.pushLater < 2 * 86400000) return '';
  return `<section class="push-card" id="pushCard" aria-label="Notificações">
    <div class="push-ico">${ICON.bell}</div>
    <div class="grow"><p class="push-title">Deixe o app chamar você para a leitura</p>
      <p class="meta">Um lembrete na hora que você escolher, o versículo do dia e os recados do seu grupo, direto no celular.</p>
      <div class="row"><button class="btn primary" id="pushOn">Ativar notificações</button><button class="btn secondary" id="pushLater">Agora não</button></div></div>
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

export async function viewToday() {
  setHeader(null); setTab('home');
  const u = S.me.user;
  const day = todayDate(), iso = toISO(day);
  const read = chaptersRead();
  const plan = activePlan();
  let here = null, readingBlock;
  if (plan) {
    const info = planInfo(plan);
    const show = info.next === -1 ? info.todayIdx : info.next;
    const units = info.days[show];
    here = units[0]?.[0] ?? null;
    const status = info.finished ? 'Plano concluído.' : show < info.idx ? `Você está ${info.idx - show} ${info.idx - show === 1 ? 'dia' : 'dias'} atrás. Sem pressa: continue daqui.` : show > info.idx ? 'Hoje já está lido. Quer adiantar?' : 'Leitura de hoje';
    readingBlock = `<section class="reading" aria-label="Leitura do dia">
      <div class="reading-plan"><p class="label">${esc(planName(plan))}</p><a href="#/planos">Trocar</a></div>
      <p class="meta">${status}</p>
      ${isStudy(plan.kind) ? `<a class="hoje-estudo" href="#/plano/${plan.id}/dia/${show}">${studyThumb(plan.kind, show, !!plan.done[show])}<b>${esc(studyTitle(plan.kind, show))}</b></a>` : ''}
      <ul class="passages">${labelFor(S.books, units, true).split('; ').map(p => `<li>${esc(p)}</li>`).join('')}</ul>
      <p class="meta">Dia ${show + 1} de ${info.days.length}, cerca de ${minutes(wordsOf(units))} minutos.</p>
      <a class="btn primary" href="#/plano/${plan.id}/dia/${show}">${info.finished ? 'Reler' : 'Ler agora'}</a>
    </section>`;
  } else {
    readingBlock = `<section class="reading"><p class="lede" style="margin:0 0 6px">Você ainda não tem um plano de leitura.</p>
      <p class="meta">Escolha um para ler um pouco por dia: a Bíblia toda, em ordem cronológica, o Novo Testamento ou um tema como Ansiedade ou Fé.</p>
      <a class="btn primary" href="#/planos">Escolher um plano</a></section>`;
  }
  const ref = votdFor(day);
  const unit = parseRef(S.books, ref)[0];
  const code = S.books[unit[0]].id, c = unit[1];
  const verses = []; for (let v = unit[2] || 1; v <= (unit[3] || unit[2] || 1); v++) verses.push(v);
  const ref2 = verseRef(code, c, verses);

  $view.innerHTML = `
    <header class="today-head">
      <div><p class="date">${day.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 class="page-title">${greeting()}, ${esc(u.name.split(' ')[0])}.</h1></div>
      <a class="bell" href="#/notificacoes" aria-label="Notificações">${ICON.bell}${S.unread ? `<i class="badge-n">${S.unread}</i>` : ''}</a>
    </header>
    <section class="path" aria-label="Seu caminho pela Bíblia">
      <div class="path-head"><p>Você já leu <b>${fmtInt(read.size)}</b> dos 1.189 capítulos.</p><a class="link-btn small" href="#/biblia">Ver livros</a></div>
      ${ribbonHTML({ read, here, link: true })}
      ${legendHTML()}
    </section>
    ${weekHTML()}
    ${pushCardHTML()}
    ${readingBlock}
    <section class="votd" aria-label="Versículo do dia">
      <p class="label">Versículo do dia</p>
      <blockquote id="votdText">…</blockquote>
      <cite>${esc(ref2)}</cite>
      <div class="text-actions">
        <button id="like">${ICON.heart}<span>Amei</span></button>
        <button id="vimg">${ICON.image}Imagem</button>
        <button id="vgroup">${ICON.people}Enviar ao grupo</button>
        <button id="vmore">${ICON.more}Mais</button>
      </div>
    </section>
    <h2 class="sec">Nos seus grupos <a href="#/grupos">Ver grupos</a></h2>
    <div id="groupPeek"><p class="muted small">Carregando…</p></div>`;

  const text = await verseText(code, c, verses).catch(() => '');
  const tEl = document.getElementById('votdText');
  if (!tEl) return;
  tEl.textContent = text;
  const likeBtn = document.getElementById('like');
  const setLike = s => {
    likeBtn.innerHTML = `${s.liked ? ICON.heartFill : ICON.heart}<span>Amei${s.likes ? ` (${fmtInt(s.likes)})` : ''}</span>`;
    likeBtn.classList.toggle('liked', !!s.liked); likeBtn.dataset.liked = s.liked ? '1' : '';
  };
  api('GET', `/votd/${iso}`).then(setLike).catch(() => {});
  likeBtn.onclick = async () => { try { setLike(await api('POST', `/votd/${iso}/like`, { liked: !likeBtn.dataset.liked })); } catch (e) { fail(e); } };
  bindPushCard();
  document.getElementById('vimg').onclick = () => imageSheet(text, ref2);
  document.getElementById('vgroup').onclick = () => shareToCommunity(code, c, verses, text);
  document.getElementById('vmore').onclick = () => {
    const d = sheet(`<p class="sheet-title">${esc(ref2)}</p><div class="choices">
      <button class="choice" data-m="hl"><b>Marcar com açafrão</b><span>Fica destacado na sua Bíblia</span></button>
      <button class="choice" data-m="note"><b>Escrever no diário</b><span>Uma anotação presa a este versículo</span></button>
      <button class="choice" data-m="copy"><b>Copiar o texto</b></button>
      <a class="choice" href="#/biblia/${code}/${c}/${verses[0]}" data-close><b>Ler o capítulo inteiro</b></a></div>`);
    d.addEventListener('click', async e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d.close();
      if (m === 'note') return noteSheet(code, c, verses[0], verses[verses.length - 1], null);
      if (m === 'copy') { try { await navigator.clipboard.writeText(`“${text}” — ${ref2} (BLIVRE)`); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); } return; }
      try {
        const rows = await api('POST', '/verses', { book: code, chapter: c, verses, color: 'yellow' });
        S.me.verses = S.me.verses.filter(x => !(x.book === code && x.chapter === c && verses.includes(x.verse))).concat(rows);
        persist(); toast('Marcado na sua Bíblia');
      } catch (err) { fail(err); }
    });
  };
  // espiada nos grupos
  try {
    const posts = await api('GET', '/feed');
    const box = document.getElementById('groupPeek'); if (!box) return;
    box.innerHTML = posts.length ? posts.slice(0, 2).map(p => `<a class="post" href="#/comunidade/${p.community_id}" style="display:block">
        <header>${avatar(p.author_name, p.author_picture, 32)}<div class="grow"><b>${esc(p.author_name)}</b> <span class="muted small">em ${esc(p.community_name)}, ${timeAgo(p.created_at)}</span></div></header>
        ${p.text ? `<p class="post-text" style="margin-bottom:0">${esc(p.text.length > 160 ? p.text.slice(0, 160) + '…' : p.text)}</p>` : ''}
        ${p.verse_book ? `<p class="muted small" style="margin:6px 0 0">Compartilhou ${esc(verseRef(p.verse_book, p.verse_chapter, p.verse_from))}</p>` : ''}</a>`).join('')
      : '<p class="muted">Leia junto com sua família, célula ou ministério. <a class="link-btn" href="#/grupos">Criar ou entrar num grupo</a></p>';
  } catch { document.getElementById('groupPeek')?.remove(); }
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
    : n.type === 'read' ? `já fez a leitura (${esc(n.text || '')}) em <b>${esc(n.community_name || '')}</b>. E você?`
    : `entrou no grupo <b>${esc(n.community_name || '')}</b>`;
  const href = n => n.type === 'doc' && n.post_id ? `#/nota/${n.post_id}` : n.community_id ? `#/comunidade/${n.community_id}` : '#/';
  $view.innerHTML = `<ul class="notifs">${list.map(n => `<li class="${n.read_at ? '' : 'unread'}"><a href="${href(n)}">
    ${avatar(n.actor_name, n.actor_picture, 38)}<span class="grow"><b>${esc(n.actor_name)}</b> ${what(n)}<br><span class="muted small">${timeAgo(n.created_at)}</span></span></a></li>`).join('')}</ul>`;
}
