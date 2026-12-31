// Mural do grupo: tipos de publicação, respostas, reações, "Estou orando", escrever e orar agora.
import {
  S, api, fail, toast, esc, ask, sheet, avatar, timeAgo, persist, verseRef, verseText, bookIdx, ICON,
} from '../core.js';
import { versePicker } from '../notes.js';

const range = (a, b) => { const r = []; for (let v = a; v <= (b || a); v++) r.push(v); return r; };
// "Pr. Marcos" continua "Pr. Marcos"; "Ana Paula" vira "Ana"
export const firstName = n => { const p = (n || '').trim().split(/\s+/); return /^(pr|pra|ap|bp|bpa|ev|dr|dra|sr|sra|pe|mis|miss|dc|dca|pb|pastora?|irm[ãa]o?|tia|tio|dona|seu)\.?$/i.test(p[0]) && p[1] ? `${p[0]} ${p[1]}` : p[0]; };
const svg = (d, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const GI = {
  maos: svg('<path d="M12 21V8.5c0-2-.6-3.700-1.700-5.500L6.500 11.500 4 14.500V21M12 21V8.500c0-2 .6-3.700 1.700-5.500l3.800 8.500 2.500 3V21"/>'),
  aviso: svg('<path d="M4 10v4h3l7 4V6l-7 4zM17.500 9.500a3.500 3.500 0 0 1 0 5M8 14l1 5h2"/>'),
  verso: svg('<path d="M12 6.500C10 5 7 4.500 3.500 5v13.500c3.500-.5 6.500 0 8.500 1.500 2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500zM12 6.500V20"/>'),
  fala: svg('<path d="M4 5.500h16v11H11l-4.500 3.500v-3.500H4z"/>'),
  pino: svg('<path d="M9 3.500h6l-1 6 3.500 3.500h-11L10 9.500zM12 13v7.500"/>'),
  caminho: svg('<path d="M6 20c0-4 12-4 12-8s-12-4-12-8"/><circle cx="6" cy="20" r="1.200" fill="currentColor"/><circle cx="6" cy="4" r="1.200" fill="currentColor"/>'),
};
export const TIPOS = {
  palavra: { nome: 'Palavra', icone: GI.fala, pede: 'O que Deus falou com você hoje?' },
  versiculo: { nome: 'Versículo', icone: GI.verso, pede: 'Por que este texto? (opcional)' },
  oracao: { nome: 'Pedido de oração', icone: GI.maos, pede: 'Pelo que podemos orar com você?' },
  aviso: { nome: 'Aviso', icone: GI.aviso, pede: 'Escreva o aviso. Ele fica fixado no alto do grupo.' },
  leitura: { nome: 'Leitura', icone: GI.caminho, pede: 'Uma frase basta.' },
};

/* ---------- reações ---------- */
// a mesma lista existe no servidor (src/api.js)
export const REACTIONS = ['🙏', '❤️', '🙌', '🔥', '👏', '😂', '😮', '😢', '✝️', '🕊️', '📖', '💪', '🥹', '🤍', '😊', '🎉'];
const SMILE_PLUS = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="11" cy="12.5" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8.3" cy="10.8" r="1.1" fill="currentColor"/><circle cx="13.7" cy="10.8" r="1.1" fill="currentColor"/><path d="M7.8 14.6c1.6 2 4.8 2 6.4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M19.5 2.5v5M17 5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
function reactGroups(p) {
  const g = new Map();
  for (const r of p.reactions || []) {
    const x = g.get(r.emoji) || { n: 0, mine: false, names: [] };
    x.n++; x.names.push(r.user_id === S.me.user.id ? 'você' : firstName(r.name)); if (r.user_id === S.me.user.id) x.mine = true;
    g.set(r.emoji, x);
  }
  return [...g.entries()].sort((a, b) => b[1].n - a[1].n);
}
const reactsHTML = p => reactGroups(p).map(([e, x]) => `<button class="react${x.mine ? ' mine' : ''}" data-react="${e}" aria-pressed="${x.mine}" aria-label="${e} ${x.n}: ${esc(x.names.join(', '))}">${e}<span>${x.n}</span></button>`).join('')
  + `<button class="react-add" data-react-add aria-label="Reagir com emoji">${SMILE_PLUS}</button>`;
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
  const d = sheet(`<p class="sheet-title">Reagir</p>
    <div class="react-grid">${REACTIONS.map(e => `<button data-pick="${e}" class="${e === mine ? 'mine' : ''}" aria-label="${e}" aria-pressed="${e === mine}">${e}</button>`).join('')}</div>
    ${mine ? '<button class="link-btn small" data-pick-off style="margin-top:10px">Tirar minha reação</button>' : ''}
    ${post.reactions?.length ? `<h3 class="sec" style="margin-top:20px">Quem reagiu</h3><ul class="react-who">${post.reactions.slice().reverse().map(r => `<li><span>${r.emoji}</span>${esc(r.user_id === S.me.user.id ? 'Você' : r.name)}</li>`).join('')}</ul>` : ''}`);
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-pick],[data-pick-off]'); if (!b) return;
    d.close();
    setReaction(post, 'pick' in b.dataset ? b.dataset.pick : mine, redraw);
  });
}

/* ---------- uma publicação ---------- */
const abertas = new Set();      // publicações com todas as respostas à mostra
const respondendo = new Set();  // com o campo de resposta aberto
const rascunhos = new Map();    // o que a pessoa começou a responder não se perde quando a tela é refeita
export const rostos = (list, size = 26, max = 6) => `<span class="rostos">${list.slice(0, max).map(x => avatar(x.name, x.picture, size)).join('')}${list.length > max ? `<span class="mais" style="height:${size}px;min-width:${size}px">+${list.length - max}</span>` : ''}</span>`;
export const versosDe = p => (p.verse_list ? String(p.verse_list).split(',').map(Number) : range(p.verse_from, p.verse_to));
const juntaNomes = l => (l.length < 3 ? l.join(' e ') : `${l.slice(0, 2).join(', ')} e mais ${l.length - 2}`);

function versoHTML(p) {
  if (!p.verse_book) return '';
  const ref = verseRef(p.verse_book, p.verse_chapter, versosDe(p));
  return `<div class="verso${p.verse_text.length > 260 ? ' longo' : ''}"><p>${esc(p.verse_text)}</p>
    <footer><a href="#/biblia/${esc(p.verse_book)}/${p.verse_chapter}/${p.verse_from}">${esc(ref)}</a><button class="link-btn small" data-savev>Marcar na minha Bíblia</button></footer></div>`;
}
function oracaoHTML(p) {
  const eu = S.me.user.id, minha = p.user_id === eu, orando = p.prayers || [], euOro = orando.some(x => x.user_id === eu);
  const quem = [...(euOro ? ['você'] : []), ...orando.filter(x => x.user_id !== eu).map(x => firstName(x.name))];
  const frase = quem.length ? `${juntaNomes(quem)} ${quem.length === 1 ? (euOro ? 'está orando' : 'está orando') : 'estão orando'}` : 'Ninguém marcou ainda';
  if (p.answered_at) return `<div class="resposta-oracao"><b>Deus respondeu</b>${p.answer ? `<p>${esc(p.answer)}</p>` : ''}<span class="muted small">${timeAgo(p.answered_at)}${orando.length ? `, depois da oração de ${orando.length} ${orando.length === 1 ? 'pessoa' : 'pessoas'}` : ''}</span></div>`;
  return `<div class="orando">${orando.length ? rostos(orando, 24, 5) : ''}<span class="grow small">${esc(frase[0].toUpperCase() + frase.slice(1))}</span>
    ${minha ? '<button class="pill-btn" data-answer>Foi respondido</button>' : `<button class="orar${euOro ? ' on' : ''}" data-pray aria-pressed="${euOro}">${GI.maos}<span>${euOro ? 'Orando' : 'Vou orar'}</span></button>`}</div>`;
}
export function postHTML(p, { showCommunity = false, isOwner = false } = {}) {
  const eu = S.me.user.id, dono = isOwner || p.my_role === 'owner', tipo = TIPOS[p.type] ? p.type : 'palavra';
  const cs = p.comments, tudo = abertas.has(p.id) || cs.length <= 3, mostra = tudo ? cs : cs.slice(-2);
  const etiqueta = tipo === 'leitura' ? `Leitura do dia ${p.plan_day + 1}` : tipo === 'oracao' ? (p.answered_at ? 'Oração respondida' : p.private ? 'Pedido reservado' : 'Pedido de oração') : tipo === 'aviso' ? 'Aviso' : '';
  return `<article class="post t-${tipo}${p.answered_at ? ' respondida' : ''}" data-post="${p.id}">
    <header>${avatar(p.author_name, p.author_picture, 40)}<div class="grow"><b>${esc(p.author_name)}</b>
      <span class="post-meta">${etiqueta ? `<span class="tipo">${TIPOS[tipo].icone}${etiqueta}</span>` : ''}<span>${timeAgo(p.created_at)}</span>${showCommunity ? `<a href="#/comunidade/${p.community_id}">${esc(p.community_name)}</a>` : ''}</span></div>
      ${p.user_id === eu || dono ? `<button class="icon-btn" data-more aria-label="Opções da publicação">${ICON.more}</button>` : ''}</header>
    ${p.text ? `<p class="post-text${tipo === 'palavra' && !p.verse_book && p.text.length < 90 ? ' curta' : ''}">${esc(p.text)}</p>` : ''}
    ${tipo === 'oracao' && p.private ? `<p class="reservado">${p.user_id === eu ? 'Só você e quem criou o grupo veem este pedido.' : 'Só você, que criou o grupo, vê este pedido.'}</p>` : ''}
    ${versoHTML(p)}${tipo === 'oracao' ? oracaoHTML(p) : ''}
    <div class="post-pe"><div class="reacts">${reactsHTML(p)}</div><button class="responder" data-reply aria-expanded="${respondendo.has(p.id)}">${GI.fala}${cs.length ? `<span>${cs.length}</span>` : '<span>Responder</span>'}</button></div>
    ${cs.length || respondendo.has(p.id) ? `<div class="comments">
      ${tudo ? '' : `<button class="link-btn small" data-all>Ver as ${cs.length} respostas</button>`}
      ${mostra.map(cm => `<div class="comment">${avatar(cm.author_name, cm.author_picture, 28)}
        <div class="fala"><b>${esc(firstName(cm.author_name))}</b> <span class="muted">${timeAgo(cm.created_at)}</span><p>${esc(cm.text)}</p></div>
        ${cm.user_id === eu || dono ? `<button class="icon-btn small" data-delcom="${cm.id}" aria-label="Apagar resposta">${ICON.close}</button>` : ''}</div>`).join('')}
      ${respondendo.has(p.id) ? `<form class="comment-form"><textarea rows="1" maxlength="1000" placeholder="${tipo === 'oracao' ? 'Deixe uma palavra de ânimo' : 'Escreva sua resposta'}" aria-label="Resposta">${esc(rascunhos.get(p.id) || '')}</textarea><button class="enviar" aria-label="Enviar resposta">${ICON.send}</button></form>` : ''}
    </div>` : ''}
  </article>`;
}
// Lista com separação por dia
export function listaHTML(posts, opts = {}) {
  const hoje = new Date().toDateString(), ontem = new Date(Date.now() - 86400000).toDateString();
  let dia = '';
  return posts.map(p => {
    const d = new Date(p.created_at), k = d.toDateString();
    const nome = k === hoje ? 'Hoje' : k === ontem ? 'Ontem' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const cab = k === dia ? '' : `<h3 class="dia-mural">${nome[0].toUpperCase() + nome.slice(1)}</h3>`;
    dia = k;
    return cab + postHTML(p, opts);
  }).join('');
}

/* ---------- toques ---------- */
export function bindPosts(container, getPosts, setPosts, redraw, { isOwner = false, onPin } = {}) {
  let hold = null;
  const acha = el => getPosts().find(p => p.id === el.closest('[data-post]')?.dataset.post);
  container.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-post]');
    if (!el || e.target.closest('button,a,input,textarea,form,.verso')) return;
    hold = setTimeout(() => { hold = 'done'; const post = acha(el); if (post) { navigator.vibrate?.(10); reactSheet(post, redraw); } }, 500);
  });
  const cancel = () => { if (hold && hold !== 'done') clearTimeout(hold); };
  ['pointerup', 'pointercancel', 'pointermove'].forEach(t => container.addEventListener(t, e => { if (t !== 'pointermove' || Math.abs(e.movementY) > 3) cancel(); }));
  container.addEventListener('contextmenu', e => { if (hold === 'done' || (e.target.closest('[data-post]') && !e.target.closest('a,input,textarea'))) e.preventDefault(); });
  container.addEventListener('input', e => {
    const t = e.target.closest('.comment-form textarea'); if (!t) return;
    rascunhos.set(t.closest('[data-post]').dataset.post, t.value);
    t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight) + 'px';
  });
  container.onclick = async e => {
    if (hold === 'done') { hold = null; return; }
    const t = e.target, el = t.closest('[data-post]');
    if (!el) return;
    const pid = el.dataset.post, post = acha(el);
    if (!post) return;
    if (t.closest('[data-react]')) return setReaction(post, t.closest('[data-react]').dataset.react, redraw);
    if (t.closest('[data-react-add]')) return reactSheet(post, redraw);
    if (t.closest('[data-all]')) { abertas.add(pid); return redraw(); }
    if (t.closest('[data-reply]')) {
      if (respondendo.has(pid)) respondendo.delete(pid); else { respondendo.add(pid); abertas.add(pid); }
      redraw();
      container.querySelector(`[data-post="${pid}"] .comment-form textarea`)?.focus();
      return;
    }
    if (t.closest('[data-pray]')) return ora(post, !post.prayers.some(x => x.user_id === S.me.user.id), redraw);
    if (t.closest('[data-answer]')) return respostaSheet(post, redraw);
    if (t.closest('[data-more]')) return maisSheet(post, { dono: isOwner || post.my_role === 'owner', tira: () => { setPosts(getPosts().filter(p => p.id !== pid)); redraw(); }, redraw, onPin });
    if (t.closest('[data-delcom]')) {
      const cid = t.closest('[data-delcom]').dataset.delcom;
      if (!await ask('Apagar esta resposta?', 'Apagar', true)) return;
      try { await api('DELETE', `/comments/${cid}`); post.comments = post.comments.filter(x => x.id !== cid); redraw(); } catch (err) { fail(err); }
    } else if (t.closest('[data-savev]')) {
      const verses = versosDe(post);
      try {
        const rows = await api('POST', '/verses', { book: post.verse_book, chapter: post.verse_chapter, verses, color: 'yellow' });
        S.me.verses = S.me.verses.filter(x => !(x.book === post.verse_book && x.chapter === post.verse_chapter && verses.includes(x.verse))).concat(rows);
        persist(); toast('Marcado na sua Bíblia');
      } catch (err) { fail(err); }
    }
  };
  container.onsubmit = async e => {
    e.preventDefault();
    const f = e.target, post = acha(f), text = f.querySelector('textarea').value.trim(), b = f.querySelector('.enviar');
    if (!text || b.disabled) return;
    b.disabled = true;
    try { const cm = await api('POST', `/posts/${post.id}/comments`, { text }); post.comments.push(cm); rascunhos.delete(post.id); respondendo.delete(post.id); redraw(); }
    catch (err) { b.disabled = false; fail(err); }
  };
}
async function ora(post, on, redraw) {
  const eu = S.me.user, antes = post.prayers;
  post.prayers = antes.filter(x => x.user_id !== eu.id).concat(on ? [{ user_id: eu.id, name: eu.name, picture: eu.picture }] : []);
  redraw();
  try { post.prayers = (await api('PUT', `/posts/${post.id}/pray`, { on })).prayers; redraw(); if (on) toast(`${firstName(post.author_name)} vai saber que você está orando`); }
  catch (err) { post.prayers = antes; redraw(); fail(err); }
}
function respostaSheet(post, redraw) {
  const d = sheet(`<p class="sheet-title">Conte como Deus respondeu</p><p class="muted small">Quem orou por você recebe um aviso. Se preferir, deixe em branco e só marque como respondido.</p>
    <textarea id="ansText" rows="5" maxlength="1500" placeholder="O que aconteceu?">${esc(post.answer || '')}</textarea>
    <div class="row"><button class="btn secondary" data-close>Agora não</button><button class="btn primary" id="ansOk">Marcar como respondido</button></div>`);
  d.querySelector('#ansOk').onclick = async e => {
    const text = d.querySelector('#ansText').value.trim(); e.target.disabled = true;
    try { await api('PUT', `/posts/${post.id}/answer`, { text }); post.answered_at ||= Date.now(); post.answer = text; d.close(); redraw(); toast('Glória a Deus!'); }
    catch (err) { fail(err); e.target.disabled = false; }
  };
}
function maisSheet(post, { dono, tira, redraw, onPin }) {
  const minha = post.user_id === S.me.user.id;
  const d = sheet(`<p class="sheet-title">Publicação de ${esc(firstName(post.author_name))}</p><div class="menu">
    ${dono && !post.private && onPin ? `<button data-m="pin">${GI.pino}${post.pinned_at ? 'Tirar do alto do grupo' : 'Fixar no alto do grupo'}</button>` : ''}
    ${minha && post.type === 'oracao' ? `<button data-m="ans">${ICON.pen}${post.answered_at ? 'Mudar o testemunho' : 'Marcar como respondido'}</button>` : ''}
    ${minha && post.answered_at ? `<button data-m="reabre">${GI.maos}Voltar a pedir oração</button>` : ''}
    <button data-m="del" class="danger">${ICON.close}Apagar publicação</button></div>`);
  d.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; d.close();
    try {
      if (m === 'pin') { const pinned = !post.pinned_at; await api('PUT', `/posts/${post.id}/pin`, { pinned }); onPin(post, pinned); toast(pinned ? 'Fixado no alto do grupo' : 'Não está mais fixado'); }
      else if (m === 'ans') respostaSheet(post, redraw);
      else if (m === 'reabre') { await api('PUT', `/posts/${post.id}/answer`, { answered: false }); post.answered_at = null; post.answer = null; redraw(); }
      else if (m === 'del') { if (!await ask('Apagar esta publicação e as respostas?', 'Apagar', true)) return; await api('DELETE', `/posts/${post.id}`); tira(); toast('Publicação apagada'); }
    } catch (err) { fail(err); }
  });
}

/* ---------- escrever ---------- */
const guarda = {
  k: c => 'rascunho-mural:' + c,
  le(c) { try { return JSON.parse(localStorage.getItem(this.k(c)) || 'null'); } catch { return null; } },
  poe(c, v) { try { v && (v.text || v.verse) ? localStorage.setItem(this.k(c), JSON.stringify(v)) : localStorage.removeItem(this.k(c)); } catch {} },
};
export const temRascunho = c => !!guarda.le(c);
export function escrever({ cid, tipo = 'palavra', dono = false, day = null, pergunta = '', depois }) {
  const chave = day === null ? cid : `${cid}:dia${day}`;
  const velho = guarda.le(chave);
  const st = { tipo: day !== null ? 'leitura' : tipo, text: velho?.text || '', verse: velho?.verse || null, priv: false };
  const tipos = ['palavra', 'versiculo', 'oracao', ...(dono ? ['aviso'] : [])];
  const d = sheet('<div id="esc"></div>', 'tall escrever');
  const salva = () => guarda.poe(chave, { text: st.text, verse: st.verse });
  const escolhe = () => versePicker(async (b, c, v1, v2) => {
    const verses = range(v1, v2 || v1);
    try { st.verse = { book: b, chapter: c, from: v1, to: v2 || v1, text: await verseText(b, c, verses) }; salva(); draw(); } catch { toast('O texto não carregou. Verifique a conexão.'); }
  });
  const draw = foco => {
    const v = st.verse, T = TIPOS[st.tipo];
    d.querySelector('#esc').innerHTML = `
      <p class="sheet-title">${day !== null ? `Leitura do dia ${day + 1}` : 'Publicar no mural'}</p>
      ${day !== null ? '' : `<div class="tipos" role="radiogroup" aria-label="Tipo de publicação">${tipos.map(k => `<button role="radio" aria-checked="${k === st.tipo}" data-t="${k}">${TIPOS[k].icone}<span>${k === 'oracao' ? 'Oração' : TIPOS[k].nome}</span></button>`).join('')}</div>`}
      ${pergunta ? `<p class="pergunta">${esc(pergunta)}</p>` : ''}
      ${st.tipo === 'versiculo' && !v ? `<button class="poe-verso" data-verso>${GI.verso}<b>Escolher o versículo</b></button>` : ''}
      ${v ? `<div class="verso"><p>${esc(v.text)}</p><footer><b>${esc(verseRef(v.book, v.chapter, range(v.from, v.to)))}</b><button class="link-btn small" data-tira>Tirar</button></footer></div>` : ''}
      <textarea id="escText" rows="5" maxlength="3000" placeholder="${T.pede}" aria-label="Texto">${esc(st.text)}</textarea>
      ${!v && st.tipo !== 'versiculo' ? `<button class="link-btn com-icone" data-verso>${GI.verso}Colocar um versículo</button>` : ''}
      ${st.tipo === 'oracao' ? `<label class="so-lider"><input type="checkbox" id="priv" ${st.priv ? 'checked' : ''}><span><b>Mostrar só para quem criou o grupo</b><br><span class="muted small">Use quando o assunto for delicado ou envolver outra pessoa.</span></span></label>
        <p class="muted small">A notificação no celular avisa que há um pedido, sem mostrar o texto.</p>` : ''}
      <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="publica">${st.tipo === 'oracao' ? 'Pedir oração' : st.tipo === 'aviso' ? 'Publicar aviso' : 'Publicar'}</button></div>`;
    const ta = d.querySelector('#escText');
    ta.oninput = () => { st.text = ta.value; salva(); };
    const pr = d.querySelector('#priv'); if (pr) pr.onchange = () => { st.priv = pr.checked; };
    if (foco) setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
  };
  d.addEventListener('click', async e => {
    const t = e.target.closest('[data-t]');
    if (t) { st.tipo = t.dataset.t; return draw(true); }
    if (e.target.closest('[data-verso]')) return escolhe();
    if (e.target.closest('[data-tira]')) { st.verse = null; salva(); return draw(); }
    const ok = e.target.closest('#publica'); if (!ok) return;
    const text = st.text.trim();
    if (st.tipo === 'versiculo' && !st.verse) return toast('Escolha o versículo');
    if (!text && !(st.verse && st.tipo !== 'oracao' && st.tipo !== 'aviso')) { toast('Escreva alguma coisa'); return d.querySelector('#escText').focus(); }
    ok.disabled = true;
    try {
      await api('POST', `/communities/${cid}/posts`, { text, type: st.tipo, verse: st.verse, day, private: st.tipo === 'oracao' && st.priv });
      guarda.poe(chave, null); d.close(); toast(st.tipo === 'oracao' ? 'Pedido enviado' : 'Publicado'); depois?.();
    } catch (err) { fail(err); ok.disabled = false; }
  });
  draw(true);
}

/* ---------- orar agora: um pedido de cada vez ---------- */
export async function orarAgora(cid, depois) {
  let list;
  try { list = (await api('GET', `/communities/${cid}/posts?type=oracao&open=1`)).filter(p => p.user_id !== S.me.user.id); } catch (e) { return fail(e); }
  if (!list.length) return toast('Nenhum pedido de outra pessoa em aberto');
  let i = 0, orei = 0;
  const d = document.createElement('div');
  d.className = 'orar-agora'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Orar pelos pedidos do grupo');
  const fecha = () => { d.remove(); removeEventListener('hashchange', fecha); removeEventListener('keydown', tecla); depois?.(); };
  const tecla = e => { if (e.key === 'Escape') fecha(); };
  addEventListener('hashchange', fecha); addEventListener('keydown', tecla);
  const draw = async () => {
    const p = list[i];
    if (!p) {
      let v = ''; try { v = await verseText('JAS', 5, 16); } catch {}
      d.innerHTML = `<div class="oa-fim"><span class="oa-icone">${GI.maos}</span><h2>${orei ? `Você orou por ${orei} ${orei === 1 ? 'pedido' : 'pedidos'}` : 'Até a próxima'}</h2>${v ? `<p class="oa-verso">${esc(v)}</p><p>Tiago 5:16</p>` : ''}<button class="btn" data-x>Voltar ao grupo</button></div>`;
      d.querySelector('[data-x]').focus(); return;
    }
    d.innerHTML = `<header><span>${i + 1} de ${list.length}</span><button class="icon-btn" data-x aria-label="Fechar">${ICON.close}</button></header>
      <div class="oa-pedido">${avatar(p.author_name, p.author_picture, 60)}<h2>${esc(p.author_name)}</h2><p class="oa-quando">${timeAgo(p.created_at)}</p><p class="oa-texto">${esc(p.text)}</p>
        ${p.verse_book ? `<p class="oa-verso">${esc(p.verse_text)}<br><span>${esc(verseRef(p.verse_book, p.verse_chapter, versosDe(p)))}</span></p>` : ''}</div>
      <footer><button class="btn" data-orei>${GI.maos}Orei por isso</button><button class="link-btn" data-pula>Passar para o próximo</button></footer>`;
    d.querySelector('[data-orei]').focus();
  };
  d.onclick = async e => {
    if (e.target.closest('[data-x]')) return fecha();
    if (e.target.closest('[data-pula]')) { i++; return draw(); }
    if (e.target.closest('[data-orei]')) {
      const p = list[i]; orei++; i++; draw();
      try { await api('PUT', `/posts/${p.id}/pray`, { on: true }); } catch (err) { orei--; fail(err); }
    }
  };
  document.body.append(d); draw();
}
