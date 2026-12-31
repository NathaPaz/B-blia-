// API do app (Cloudflare Worker + banco D1). Chamada por src/worker.js para /api/*.
// Login comum: e-mail e senha (guardada com PBKDF2-SHA256).
// Banco: binding D1 chamado DB.

import { vapid, rememberSite, enqueue, drain } from './push.js';

const BOOKS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
const COLORS = ['yellow', 'green', 'blue', 'pink', 'orange', 'purple'];
const SESSION_DAYS = 60;
const CONSENT = '2026-12'; // versão da política de privacidade. Mudou algo importante? Troque aqui e todos aceitam de novo
const now = () => Date.now();
const uid = () => crypto.randomUUID();

/* ---------- respostas ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

/* ---------- validação ---------- */
const str = (v, max, { required = false, name = 'texto' } = {}) => {
  if (v == null) v = '';
  if (typeof v !== 'string') fail(400, `${name} inválido`);
  v = v.trim();
  if (required && !v) fail(400, `${name} é obrigatório`);
  if (v.length > max) fail(400, `${name} muito longo (máx. ${max})`);
  return v;
};
const int = (v, min, max, name = 'número') => {
  if (!Number.isInteger(v) || v < min || v > max) fail(400, `${name} inválido`);
  return v;
};
const isoDate = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toJSON()?.startsWith(v) ? v : fail(400, 'data inválida'));
const book = v => (BOOKS.includes(v) ? v : fail(400, 'livro inválido'));
const kind = v => (typeof v === 'string' && /^[a-z0-9-]{2,40}$/.test(v) ? v : fail(400, 'plano inválido'));
const color = v => (COLORS.includes(v) ? v : 'yellow');

/* ---------- utilidades de cripto ---------- */
const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const bytesToB64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToB64url(new Uint8Array(h));
}
function inviteCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(r, x => A[x % A.length]).join('');
}

/* ---------- senhas ---------- */
const PBKDF2_ITER = 100000; // limite do Cloudflare Workers
async function pbkdf2(password, salt, iterations = PBKDF2_ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${bytesToB64url(salt)}$${bytesToB64url(await pbkdf2(password, salt))}`;
}
async function checkPassword(password, stored) {
  const [alg, iter, salt, hash] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !hash) return false;
  const got = await pbkdf2(password, b64urlToBytes(salt), +iter);
  const want = b64urlToBytes(hash);
  if (got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}
const emailOf = v => {
  const e = str(v, 200, { required: true, name: 'E-mail' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail(400, 'Digite um e-mail válido, como nome@gmail.com');
  return e;
};
const passwordOf = v => {
  if (typeof v !== 'string' || v.length < 8) fail(400, 'A senha precisa ter pelo menos 8 caracteres');
  if (v.length > 200) fail(400, 'Senha muito longa');
  return v;
};
// trava depois de muitas tentativas erradas (por e-mail e por endereço de rede)
// limits: [[chave, máximo]…]. A tentativa é contada antes de conferir a senha, para que muitas ao mesmo tempo não passem.
// O limite por rede é maior: no Wi-Fi da igreja, muita gente sai pelo mesmo endereço.
async function countAttempt(env, limits) {
  const t = now(), since = t - 15 * 60000;
  const r = await env.DB.batch([
    ...limits.map(([k]) => env.DB.prepare('INSERT INTO login_attempts (key, at) VALUES (?, ?)').bind(k, t)),
    env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(t - 86400000),
    ...limits.map(([k]) => env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?').bind(k, since)),
  ]);
  if (limits.some(([, max], i) => r[limits.length + 1 + i].results[0].n > max)) fail(429, 'Muitas tentativas erradas. Espere 15 minutos e tente de novo.');
}
const clearAttempts = (env, key) => env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();

async function startSession(env, request, userId) {
  const token = bytesToB64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = now() + SESSION_DAYS * 86400000;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, expires).run();
  return sessionCookie(request, token);
}
function sessionCookie(request, token) {
  const secure = new URL(request.url).protocol === 'https:' ? ' Secure;' : '';
  return `sid=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
function readCookie(request, name) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
async function currentUser(env, request) {
  const token = readCookie(request, 'sid');
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.*, s.expires_at AS session_expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(await sha256(token), now()).first();
  return row || null;
}
// quem usa o app não precisa entrar de novo: a sessão é renovada antes de vencer
async function renewSession(env, request, user, res) {
  if (!user || user.session_expires - now() > (SESSION_DAYS - 15) * 86400000) return res;
  const token = readCookie(request, 'sid');
  await env.DB.batch([
    env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(now() + SESSION_DAYS * 86400000, await sha256(token)),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
  ]);
  if (!res.headers.has('set-cookie')) res.headers.set('set-cookie', sessionCookie(request, token));
  return res;
}
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, picture: u.picture });
const accountUser = u => ({ ...publicUser(u), recovery: !!u.recovery_hash, consent: u.consent_version === CONSENT });

/* ---------- consultas reutilizadas ---------- */
async function myPlans(env, userId) {
  const plans = (await env.DB.prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY created_at').bind(userId).all()).results;
  const days = (await env.DB.prepare(
    'SELECT d.plan_id, d.day, d.done_at FROM plan_days d JOIN plans p ON p.id = d.plan_id WHERE p.user_id = ?'
  ).bind(userId).all()).results;
  const map = {};
  for (const d of days) (map[d.plan_id] ||= []).push([d.day, d.done_at]);
  return plans.map(p => ({ id: p.id, kind: p.kind, days: p.days, start: p.start, name: p.name, communityId: p.community_id, createdAt: p.created_at, done: map[p.id] || [] }));
}
async function ownPlan(env, user, id) {
  const p = await env.DB.prepare('SELECT * FROM plans WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  return p || fail(404, 'Plano não encontrado');
}
async function membership(env, communityId, userId) {
  return env.DB.prepare('SELECT * FROM members WHERE community_id = ? AND user_id = ?').bind(communityId, userId).first();
}
async function requireMember(env, communityId, user) {
  const m = await membership(env, communityId, user.id);
  if (!m) fail(403, 'Você não participa desta comunidade');
  return m;
}
async function joinCommunity(env, c, user, role = 'member') {
  const t = now();
  const stmts = [env.DB.prepare('INSERT OR IGNORE INTO members (community_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').bind(c.id, user.id, role, t)];
  if (c.plan_kind) {
    const has = await env.DB.prepare('SELECT id FROM plans WHERE user_id = ? AND community_id = ?').bind(user.id, c.id).first();
    // quem saiu e voltou retoma o plano de onde estava
    const old = !has && await env.DB.prepare('SELECT p.id FROM plans p WHERE p.user_id = ? AND p.community_id IS NULL AND p.kind = ? AND p.days = ? AND p.start = ? AND p.name = ? ORDER BY (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id) DESC LIMIT 1')
      .bind(user.id, c.plan_kind, c.plan_days, c.plan_start, c.name).first();
    if (old) stmts.push(env.DB.prepare('UPDATE plans SET community_id = ? WHERE id = ?').bind(c.id, old.id));
    else if (!has) stmts.push(env.DB.prepare('INSERT INTO plans (id, user_id, kind, days, start, name, community_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), user.id, c.plan_kind, c.plan_days, c.plan_start, c.name, c.id, t));
  }
  await env.DB.batch(stmts);
}
async function deleteCommunity(env, id) {
  const planIds = (await env.DB.prepare('SELECT id FROM plans WHERE community_id = ?').bind(id).all()).results.map(r => r.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM comments WHERE post_id IN (SELECT id FROM posts WHERE community_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM reactions WHERE post_id IN (SELECT id FROM posts WHERE community_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM prayers WHERE post_id IN (SELECT id FROM posts WHERE community_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM posts WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM members WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM notifications WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM docs WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM rsvps WHERE meeting_id IN (SELECT id FROM meetings WHERE community_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM meetings WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM handovers WHERE community_id = ?').bind(id),
    // os planos dos membros continuam como planos pessoais
    env.DB.prepare('UPDATE plans SET community_id = NULL WHERE community_id = ?').bind(id),
    env.DB.prepare('DELETE FROM communities WHERE id = ?').bind(id),
  ]);
  return planIds;
}

/* ---------- rotas ---------- */
const routes = [];
const route = (method, pattern, handler, { auth = true } = {}) =>
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, auth });

route('GET', '/config', async () => json({ login: 'password' }), { auth: false });

route('POST', '/auth/register', async ({ env, request, body }) => {
  const name = str(body.name, 60, { required: true, name: 'Nome' });
  const email = emailOf(body.email);
  const password = passwordOf(body.password);
  if (body.consent !== true) fail(400, 'Para criar a conta, marque que você concorda com a política de privacidade');
  const ip = 'ip:' + (request.headers.get('cf-connecting-ip') || 'local');
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?').bind('reg:' + ip, now() - 3600000).first();
  if (recent.n >= 80) fail(429, 'Muitas contas criadas daqui agora há pouco. Tente de novo mais tarde.');
  if (await env.DB.prepare('SELECT 1 AS x FROM users WHERE email = ?').bind(email).first()) fail(409, 'Já existe uma conta com esse e-mail. Toque em “Entrar”.');
  const user = { id: uid(), email, name, picture: null, created_at: now() };
  const code = recoveryCode();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, email, name, picture, password_hash, created_at, recovery_hash, consent_at, consent_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(user.id, email, name, null, await hashPassword(password), user.created_at, await sha256(plainCode(code)), user.created_at, CONSENT),
    env.DB.prepare('INSERT INTO login_attempts (key, at) VALUES (?, ?)').bind('reg:' + ip, now()),
  ]);
  return json({ user: publicUser(user), recoveryCode: code }, 200, { 'set-cookie': await startSession(env, request, user.id) });
}, { auth: false });

/* Código para recuperar a conta: 12 letras e números. O banco guarda só o resumo (hash); cada código vale uma vez. */
const recoveryCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
const plainCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
route('POST', '/auth/recover', async ({ env, request, body }) => {
  const email = emailOf(body.email), next = passwordOf(body.password);
  await countAttempt(env, [['rec:' + email, 8], ['ip:' + (request.headers.get('cf-connecting-ip') || 'local'), 80]]);
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user?.recovery_hash || (await sha256(plainCode(body.code))) !== user.recovery_hash) fail(400, 'E-mail ou código não conferem. Veja se copiou o código inteiro.');
  const code = recoveryCode();
  const r = await env.DB.prepare('UPDATE users SET password_hash = ?, recovery_hash = ? WHERE id = ? AND recovery_hash = ?').bind(await hashPassword(next), await sha256(plainCode(code)), user.id, user.recovery_hash).run();
  if (!r.meta.changes) fail(409, 'Este código já foi usado');
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  await clearAttempts(env, 'rec:' + email); await clearAttempts(env, 'email:' + email);
  return json({ user: publicUser(user), recoveryCode: code }, 200, { 'set-cookie': await startSession(env, request, user.id) });
}, { auth: false });
// código novo (precisa da senha); o anterior deixa de valer
route('POST', '/me/recovery', async ({ env, user, body }) => {
  await countAttempt(env, [['senha:' + user.id, 8]]);
  if (!(await checkPassword(String(body.password || ''), user.password_hash))) fail(400, 'A senha está incorreta');
  await clearAttempts(env, 'senha:' + user.id);
  const code = recoveryCode();
  await env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await sha256(plainCode(code)), user.id).run();
  return json({ recoveryCode: code });
});
route('POST', '/me/consent', async ({ env, user }) => {
  await env.DB.prepare('UPDATE users SET consent_at = ?, consent_version = ? WHERE id = ?').bind(now(), CONSENT, user.id).run();
  return json({ ok: true });
});
// tudo o que o app guarda sobre a pessoa (LGPD, art. 18)
route('GET', '/me/export', async ({ env, user }) => {
  const all = (sql, n = 1) => env.DB.prepare(sql).bind(...Array(n).fill(user.id)).all().then(r => r.results);
  const [plans, verses, notes, docs, groups, posts, comments, reactions, prayers, memory, meetings, days, settings, devices] = await Promise.all([
    myPlans(env, user.id),
    all('SELECT book, chapter, verse, color, created_at FROM saved_verses WHERE user_id = ? ORDER BY created_at'),
    all('SELECT book, chapter, verse, verse_to, text, created_at, updated_at FROM notes WHERE user_id = ? ORDER BY created_at'),
    all('SELECT d.title, d.body, d.created_at, d.updated_at, c.name AS group_name FROM docs d LEFT JOIN communities c ON c.id = d.community_id WHERE d.owner_id = ? ORDER BY d.created_at'),
    all('SELECT c.name, m.role, m.joined_at FROM members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ?'),
    all('SELECT c.name AS group_name, p.type, p.text, p.verse_book, p.verse_chapter, p.verse_from, p.verse_to, p.private, p.answer, p.created_at FROM posts p JOIN communities c ON c.id = p.community_id WHERE p.user_id = ? ORDER BY p.created_at'),
    all('SELECT text, created_at FROM comments WHERE user_id = ? ORDER BY created_at'),
    all('SELECT emoji, created_at FROM reactions WHERE user_id = ?'),
    all('SELECT created_at FROM prayers WHERE user_id = ?'),
    all('SELECT book, chapter, verse, verse_to, box, due FROM memory WHERE user_id = ?'),
    all('SELECT m.day, m.theme, r.going, r.present FROM rsvps r JOIN meetings m ON m.id = r.meeting_id WHERE r.user_id = ?'),
    all('SELECT day FROM activity_days WHERE user_id = ? ORDER BY day'),
    all('SELECT * FROM user_settings WHERE user_id = ?'),
    all('SELECT created_at FROM push_subs WHERE user_id = ?'),
  ]);
  return json({ user: { name: user.name, email: user.email, created_at: user.created_at, consent_at: user.consent_at, consent_version: user.consent_version },
    plans, verses, notes, docs, groups, posts, comments, reactions, prayers, memory, meetings, days: days.map(d => d.day), settings, devices });
});

route('POST', '/auth/login', async ({ env, request, body }) => {
  const email = emailOf(body.email);
  if (typeof body.password !== 'string' || !body.password) fail(400, 'Digite sua senha');
  await countAttempt(env, [['email:' + email, 8], ['ip:' + (request.headers.get('cf-connecting-ip') || 'local'), 80]]);
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user || !(await checkPassword(body.password, user.password_hash))) fail(401, 'E-mail ou senha incorretos');
  await clearAttempts(env, 'email:' + email);
  return json({ user: publicUser(user) }, 200, { 'set-cookie': await startSession(env, request, user.id) });
}, { auth: false });

route('POST', '/auth/password', async ({ env, request, user, body }) => {
  await countAttempt(env, [['senha:' + user.id, 8]]);
  const full = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first();
  if (!(await checkPassword(String(body.current || ''), full.password_hash))) fail(400, 'A senha atual está incorreta');
  const next = passwordOf(body.password);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(next), user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await startSession(env, request, user.id) });
});

route('PATCH', '/me', async ({ env, user, body }) => {
  const name = str(body.name, 60, { required: true, name: 'Nome' });
  await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
  return json({ ok: true });
});

route('POST', '/auth/logout', async ({ env, request }) => {
  const token = readCookie(request, 'sid');
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
}, { auth: false });

route('GET', '/me', async ({ env, user }) => {
  const [plans, verses, notes, memory] = await Promise.all([
    myPlans(env, user.id),
    env.DB.prepare('SELECT id, book, chapter, verse, color, created_at FROM saved_verses WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all(),
    env.DB.prepare('SELECT id, book, chapter, verse, verse_to, text, created_at, updated_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC').bind(user.id).all(),
    env.DB.prepare('SELECT book, chapter, verse, verse_to, box, due FROM memory WHERE user_id = ? ORDER BY due, created_at').bind(user.id).all(),
  ]);
  return json({ user: accountUser(user), plans, verses: verses.results, notes: notes.results, memory: memory.results });
});

route('DELETE', '/me', async ({ env, user }) => {
  // grupo com outras pessoas não some junto: antes, passa para alguém que aceite ou é excluído de propósito
  const owned = (await env.DB.prepare('SELECT c.id, c.name, (SELECT COUNT(*) FROM members m WHERE m.community_id = c.id) AS n FROM communities c WHERE c.owner_id = ?').bind(user.id).all()).results;
  if (owned.some(c => c.n > 1)) fail(409, 'Você lidera um grupo com outras pessoas. Passe a liderança ou exclua o grupo antes.');
  for (const c of owned) await deleteCommunity(env, c.id);
  const u = user.id;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM comments WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM comments WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)').bind(u),
    env.DB.prepare('DELETE FROM reactions WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?)').bind(u, u),
    env.DB.prepare('DELETE FROM prayers WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?)').bind(u, u),
    env.DB.prepare('DELETE FROM posts WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM members WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM plan_days WHERE plan_id IN (SELECT id FROM plans WHERE user_id = ?)').bind(u),
    env.DB.prepare('DELETE FROM plans WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM saved_verses WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM notes WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM docs WHERE owner_id = ?').bind(u),
    env.DB.prepare('UPDATE docs SET updated_by = owner_id WHERE updated_by = ?').bind(u),
    env.DB.prepare('DELETE FROM memory WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM rsvps WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM handovers WHERE to_id = ?').bind(u),
    env.DB.prepare('DELETE FROM login_attempts WHERE key IN (?, ?)').bind('senha:' + u, 'rec:' + user.email),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM activity_days WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM votd_likes WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?').bind(u, u),
    env.DB.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM push_queue WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM push_log WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM user_settings WHERE user_id = ?').bind(u),
    env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind('email:' + user.email),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
});

/* planos */
function planFields(body) {
  return {
    kind: kind(body.kind),
    days: int(body.days, 1, 3650, 'duração'),
    start: isoDate(body.start),
    name: str(body.name, 60, { name: 'Nome' }),
  };
}
route('POST', '/plans', async ({ env, user, body }) => {
  const f = planFields(body);
  const p = { id: uid(), ...f, created_at: now() };
  await env.DB.prepare('INSERT INTO plans (id, user_id, kind, days, start, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(p.id, user.id, p.kind, p.days, p.start, p.name, p.created_at).run();
  return json({ id: p.id, kind: p.kind, days: p.days, start: p.start, name: p.name, communityId: null, createdAt: p.created_at, done: [] });
});
route('PATCH', '/plans/:id', async ({ env, user, body, params }) => {
  const p = await ownPlan(env, user, params.id);
  const start = body.start != null ? isoDate(body.start) : p.start;
  const name = body.name != null ? str(body.name, 60, { name: 'Nome' }) : p.name;
  await env.DB.prepare('UPDATE plans SET start = ?, name = ? WHERE id = ?').bind(start, name, p.id).run();
  return json({ ok: true });
});
route('DELETE', '/plans/:id', async ({ env, user, params }) => {
  const p = await ownPlan(env, user, params.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM plan_days WHERE plan_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM plans WHERE id = ?').bind(p.id),
  ]);
  return json({ ok: true });
});
route('PUT', '/plans/:id/days/:day', async ({ env, ctx, user, body, params }) => {
  const p = await ownPlan(env, user, params.id);
  const day = int(+params.day, 0, p.days - 1, 'dia');
  if (body.done) {
    const r = await env.DB.prepare('INSERT OR IGNORE INTO plan_days (plan_id, day, done_at) VALUES (?, ?, ?)').bind(p.id, day, now()).run();
    // plano do grupo: avisa os outros membros (uma vez por dia por pessoa)
    if (p.community_id && r.meta?.changes) {
      const recent = await env.DB.prepare("SELECT 1 AS x FROM notifications WHERE type = 'read' AND actor_id = ? AND community_id = ? AND created_at > ? LIMIT 1").bind(user.id, p.community_id, now() - 18 * 3600000).first();
      if (!recent) await groupNews(env, ctx, {
        community: p.community_id, actor: user.id, type: 'read', text: `Dia ${day + 1}`,
        msg: { title: await groupName(env, p.community_id), body: `${user.name} já fez a leitura do dia ${day + 1}. E você? 📖`, url: `#/comunidade/${p.community_id}`, tag: groupTag(p.community_id) },
      });
    }
  } else await env.DB.prepare('DELETE FROM plan_days WHERE plan_id = ? AND day = ?').bind(p.id, day).run();
  return json({ ok: true });
});
// Importa planos que estavam salvos só no aparelho (versão antiga do app)
route('POST', '/import', async ({ env, user, body }) => {
  if (!Array.isArray(body.plans) || body.plans.length > 50) fail(400, 'Dados inválidos');
  const stmts = [];
  for (const raw of body.plans) {
    const f = planFields({ ...raw, kind: raw.kind || raw.order || 'canon', name: raw.name || '' });
    const id = uid();
    stmts.push(env.DB.prepare('INSERT INTO plans (id, user_id, kind, days, start, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, f.kind, f.days, f.start, f.name, now()));
    for (const k of Object.keys(raw.done || {}).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < f.days))
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO plan_days (plan_id, day, done_at) VALUES (?, ?, ?)').bind(id, k, now()));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ plans: await myPlans(env, user.id) });
});

/* versículos salvos e anotações */
// Destacar versículos: { book, chapter, verses: [1,2,3], color }
route('POST', '/verses', async ({ env, user, body }) => {
  const b = book(body.book), c = int(body.chapter, 1, 150, 'capítulo'), col = color(body.color);
  const list = Array.isArray(body.verses) ? body.verses : [body.verse];
  if (!list.length || list.length > 200) fail(400, 'Versículos inválidos');
  const t = now();
  await env.DB.batch(list.map(v => env.DB.prepare(
    `INSERT INTO saved_verses (id, user_id, book, chapter, verse, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, book, chapter, verse) DO UPDATE SET color = excluded.color`
  ).bind(uid(), user.id, b, c, int(v, 1, 176, 'versículo'), col, t)));
  const rows = (await env.DB.prepare(`SELECT id, book, chapter, verse, color, created_at FROM saved_verses WHERE user_id = ? AND book = ? AND chapter = ? AND verse IN (SELECT value FROM json_each(?))`)
    .bind(user.id, b, c, JSON.stringify(list)).all()).results;
  return json(rows);
});
route('POST', '/verses/remove', async ({ env, user, body }) => {
  const b = book(body.book), c = int(body.chapter, 1, 150, 'capítulo');
  const list = Array.isArray(body.verses) ? body.verses.map(v => int(v, 1, 176, 'versículo')) : [];
  if (!list.length) fail(400, 'Versículos inválidos');
  await env.DB.prepare(`DELETE FROM saved_verses WHERE user_id = ? AND book = ? AND chapter = ? AND verse IN (SELECT value FROM json_each(?))`).bind(user.id, b, c, JSON.stringify(list)).run();
  return json({ ok: true });
});
route('DELETE', '/verses/:id', async ({ env, user, params }) => {
  await env.DB.prepare('DELETE FROM saved_verses WHERE id = ? AND user_id = ?').bind(params.id, user.id).run();
  return json({ ok: true });
});
route('POST', '/notes', async ({ env, user, body }) => {
  const n = {
    id: uid(), book: book(body.book), chapter: int(body.chapter, 1, 150, 'capítulo'), verse: int(body.verse, 1, 176, 'versículo'),
    text: str(body.text, 5000, { required: true, name: 'Anotação' }), created_at: now(),
  };
  n.verse_to = body.verse_to ? int(body.verse_to, n.verse, 176, 'versículo') : null;
  n.updated_at = n.created_at;
  await env.DB.prepare('INSERT INTO notes (id, user_id, book, chapter, verse, verse_to, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(n.id, user.id, n.book, n.chapter, n.verse, n.verse_to, n.text, n.created_at, n.updated_at).run();
  return json(n);
});
route('PATCH', '/notes/:id', async ({ env, user, body, params }) => {
  const text = str(body.text, 5000, { required: true, name: 'Anotação' });
  const r = await env.DB.prepare('UPDATE notes SET text = ?, updated_at = ? WHERE id = ? AND user_id = ?').bind(text, now(), params.id, user.id).run();
  if (!r.meta.changes) fail(404, 'Anotação não encontrada');
  return json({ ok: true });
});
route('DELETE', '/notes/:id', async ({ env, user, params }) => {
  await env.DB.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').bind(params.id, user.id).run();
  return json({ ok: true });
});

/* comunidades */
route('GET', '/communities', async ({ env, user }) => {
  const rows = (await env.DB.prepare(`
    SELECT c.id, c.name, c.description, c.plan_kind, c.plan_days, c.plan_start, m.role,
      (SELECT COUNT(*) FROM members WHERE community_id = c.id) AS member_count,
      (SELECT MAX(created_at) FROM posts WHERE community_id = c.id) AS last_post
    FROM members m JOIN communities c ON c.id = m.community_id
    WHERE m.user_id = ? ORDER BY COALESCE(last_post, c.created_at) DESC`).bind(user.id).all()).results;
  const people = rows.length ? (await env.DB.prepare(`SELECT m.community_id, u.name, u.picture FROM members m JOIN users u ON u.id = m.user_id
    WHERE m.community_id IN (${rows.map(() => '?').join(',')}) ORDER BY u.name COLLATE NOCASE`).bind(...rows.map(r => r.id)).all()).results : [];
  for (const r of rows) r.faces = people.filter(p => p.community_id === r.id).slice(0, 6).map(({ name, picture }) => ({ name, picture }));
  return json(rows);
});
route('POST', '/communities', async ({ env, user, body }) => {
  const name = str(body.name, 60, { required: true, name: 'Nome' });
  const description = str(body.description, 300, { name: 'Descrição' });
  let plan = null;
  if (body.plan) plan = { kind: kind(body.plan.kind), days: int(body.plan.days, 1, 3650, 'duração'), start: isoDate(body.plan.start) };
  // limite simples contra abuso
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM communities WHERE owner_id = ?').bind(user.id).first();
  if (count.n >= 20) fail(429, 'Limite de 20 comunidades por pessoa');
  const c = { id: uid(), name, description, invite_code: inviteCode(), owner_id: user.id, plan_kind: plan?.kind || null, plan_days: plan?.days || null, plan_start: plan?.start || null, created_at: now() };
  await env.DB.prepare('INSERT INTO communities (id, name, description, invite_code, owner_id, plan_kind, plan_days, plan_start, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(c.id, c.name, c.description, c.invite_code, c.owner_id, c.plan_kind, c.plan_days, c.plan_start, c.created_at).run();
  await joinCommunity(env, c, user, 'owner');
  return json({ id: c.id });
});
route('GET', '/invites/:code', async ({ env, params }) => {
  const c = await env.DB.prepare('SELECT id, name, description, plan_kind, plan_days, (SELECT COUNT(*) FROM members WHERE community_id = communities.id) AS member_count FROM communities WHERE invite_code = ?')
    .bind(String(params.code).toUpperCase()).first();
  return c ? json(c) : fail(404, 'Convite inválido ou expirado');
}, { auth: false });
route('POST', '/communities/join', async ({ env, ctx, user, body }) => {
  const code = str(body.code, 12, { required: true, name: 'Código' }).toUpperCase();
  const c = await env.DB.prepare('SELECT * FROM communities WHERE invite_code = ?').bind(code).first();
  if (!c) fail(404, 'Código não encontrado');
  const already = await membership(env, c.id, user.id);
  await joinCommunity(env, c, user);
  if (!already) await groupNews(env, ctx, {
    community: c.id, actor: user.id, type: 'join',
    msg: { title: c.name, body: `${user.name} entrou no grupo. Dê as boas-vindas no mural 👋`, url: `#/comunidade/${c.id}`, tag: groupTag(c.id) },
  });
  return json({ id: c.id });
});
route('GET', '/communities/:id', async ({ env, user, params, url }) => {
  const me = await requireMember(env, params.id, user);
  const c = await env.DB.prepare('SELECT * FROM communities WHERE id = ?').bind(params.id).first();
  const today = Number(url.searchParams.get('today'));
  const members = (await env.DB.prepare(`
    SELECT u.id, u.name, u.picture, m.role, m.joined_at, p.id AS plan_id,
      (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id) AS done_count,
      (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id AND d.day = ?) AS done_today
    FROM members m JOIN users u ON u.id = m.user_id
    LEFT JOIN plans p ON p.user_id = m.user_id AND p.community_id = m.community_id
    WHERE m.community_id = ? ORDER BY u.name COLLATE NOCASE`).bind(Number.isInteger(today) ? today : -1, c.id).all()).results; // ordem alfabética: não é ranking
  const leader = me.role === 'owner' ? 1 : 0;
  const [week, pinned, open, hand, meeting] = await Promise.all([
    // os últimos 7 dias do plano, de cada pessoa
    env.DB.prepare('SELECT p.user_id, d.day FROM plan_days d JOIN plans p ON p.id = d.plan_id WHERE p.community_id = ? AND d.day BETWEEN ? AND ?').bind(c.id, today - 6, today).all(),
    env.DB.prepare('SELECT p.id, p.text, p.verse_text, p.created_at, u.name AS author_name FROM posts p JOIN users u ON u.id = p.user_id WHERE p.community_id = ? AND p.pinned_at IS NOT NULL AND p.private = 0 ORDER BY p.pinned_at DESC LIMIT 1').bind(c.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE community_id = ? AND type = 'oracao' AND answered_at IS NULL AND (private = 0 OR user_id = ? OR private = ?)").bind(c.id, user.id, leader || -1).first(),
    env.DB.prepare('SELECT h.to_id, u.name FROM handovers h JOIN users u ON u.id = h.to_id WHERE h.community_id = ?').bind(c.id).first(),
    env.DB.prepare('SELECT * FROM meetings WHERE community_id = ? AND day >= ? ORDER BY day, time LIMIT 1').bind(c.id, isoDate(url.searchParams.get('date') || new Date().toISOString().slice(0, 10))).first(),
  ]);
  for (const m of members) m.week = week.results.filter(w => w.user_id === m.id).map(w => w.day);
  return json({
    pinned: pinned || null, openPrayers: open.n,
    handover: hand && (leader || hand.to_id === user.id) ? { to: hand.to_id, name: hand.name } : null,
    meeting: meeting ? (await withRsvps(env, [meeting], user, leader))[0] : null,
    id: c.id, name: c.name, description: c.description, ownerId: c.owner_id, role: me.role,
    inviteCode: c.invite_code,
    plan: c.plan_kind ? { kind: c.plan_kind, days: c.plan_days, start: c.plan_start } : null,
    members,
  });
});
route('PATCH', '/communities/:id', async ({ env, user, body, params }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem criou pode editar');
  const name = str(body.name, 60, { required: true, name: 'Nome' });
  const description = str(body.description, 300, { name: 'Descrição' });
  await env.DB.prepare('UPDATE communities SET name = ?, description = ? WHERE id = ?').bind(name, description, params.id).run();
  return json({ ok: true });
});
route('POST', '/communities/:id/code', async ({ env, user, params }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem criou pode trocar o código');
  const code = inviteCode();
  await env.DB.prepare('UPDATE communities SET invite_code = ? WHERE id = ?').bind(code, params.id).run();
  return json({ inviteCode: code });
});
route('POST', '/communities/:id/leave', async ({ env, user, params }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role === 'owner') fail(400, 'Você lidera este grupo. Para sair, passe a liderança para outra pessoa.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM handovers WHERE community_id = ? AND to_id = ?').bind(params.id, user.id),
    env.DB.prepare('DELETE FROM members WHERE community_id = ? AND user_id = ?').bind(params.id, user.id),
    env.DB.prepare('UPDATE plans SET community_id = NULL WHERE community_id = ? AND user_id = ?').bind(params.id, user.id),
  ]);
  return json({ ok: true });
});
route('DELETE', '/communities/:id/members/:uid', async ({ env, user, params }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem criou pode remover membros');
  if (params.uid === user.id) fail(400, 'Você não pode se remover');
  const code = inviteCode(); // o código antigo deixa de valer: quem foi removido não volta sozinho
  await env.DB.batch([
    env.DB.prepare('UPDATE communities SET invite_code = ? WHERE id = ?').bind(code, params.id),
    env.DB.prepare('DELETE FROM handovers WHERE community_id = ? AND to_id = ?').bind(params.id, params.uid),
    env.DB.prepare('DELETE FROM members WHERE community_id = ? AND user_id = ?').bind(params.id, params.uid),
    env.DB.prepare('UPDATE plans SET community_id = NULL WHERE community_id = ? AND user_id = ?').bind(params.id, params.uid),
  ]);
  return json({ ok: true, inviteCode: code });
});
/* ---------- passar a liderança ---------- */
route('POST', '/communities/:id/handover', async ({ env, ctx, user, params, body }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem lidera pode passar a liderança');
  if (body.to === user.id || typeof body.to !== 'string' || !(await membership(env, params.id, body.to))) fail(400, 'Escolha alguém do grupo');
  const c = await env.DB.prepare('SELECT name FROM communities WHERE id = ?').bind(params.id).first();
  await env.DB.prepare('INSERT OR REPLACE INTO handovers (community_id, to_id, created_at) VALUES (?, ?, ?)').bind(params.id, body.to, now()).run();
  await notify(env, { to: body.to, actor: user.id, type: 'handover', community: params.id });
  await pushNow(env, ctx, [body.to], { title: `${user.name} quer passar a liderança para você`, body: `Grupo ${c.name}. Abra para aceitar ou recusar.`, url: `#/comunidade/${params.id}`, tag: 'lider' + params.id.slice(0, 8) });
  return json({ ok: true });
});
route('POST', '/communities/:id/handover/accept', async ({ env, ctx, user, params }) => {
  await requireMember(env, params.id, user);
  const c = await env.DB.prepare('SELECT * FROM communities WHERE id = ?').bind(params.id).first();
  // tira o convite antes: só vale uma vez, e só para quem foi escolhido
  const r = await env.DB.prepare('DELETE FROM handovers WHERE community_id = ? AND to_id = ?').bind(params.id, user.id).run();
  if (!r.meta.changes) fail(404, 'Este convite não vale mais');
  await env.DB.batch([
    env.DB.prepare("UPDATE members SET role = 'member' WHERE community_id = ? AND role = 'owner'").bind(params.id),
    env.DB.prepare("UPDATE members SET role = 'owner' WHERE community_id = ? AND user_id = ?").bind(params.id, user.id),
    env.DB.prepare('UPDATE communities SET owner_id = ? WHERE id = ?').bind(user.id, params.id),
    // pedidos reservados foram feitos a quem liderava: a nova liderança não os vê
    env.DB.prepare('UPDATE posts SET private = 2 WHERE community_id = ? AND private = 1').bind(params.id),
  ]);
  await groupNews(env, ctx, { community: params.id, actor: user.id, type: 'leader', msg: { title: `${user.name} agora lidera o grupo`, body: c.name, url: `#/comunidade/${params.id}`, tag: 'lider' + params.id.slice(0, 8) } });
  return json({ ok: true });
});
// quem lidera desiste, ou a pessoa escolhida recusa
route('DELETE', '/communities/:id/handover', async ({ env, user, params }) => {
  const m = await requireMember(env, params.id, user);
  const h = await env.DB.prepare('SELECT * FROM handovers WHERE community_id = ?').bind(params.id).first();
  if (h && m.role !== 'owner' && h.to_id !== user.id) fail(403, 'Sem permissão');
  if (h) {
    await env.DB.prepare('DELETE FROM handovers WHERE community_id = ?').bind(params.id).run();
    if (h.to_id === user.id) {
      const c = await env.DB.prepare('SELECT owner_id FROM communities WHERE id = ?').bind(params.id).first();
      await notify(env, { to: c.owner_id, actor: user.id, type: 'handno', community: params.id });
    }
  }
  return json({ ok: true });
});

/* ---------- encontros do grupo ---------- */
// quem vai aparece para todos; a presença, só para quem lidera
async function withRsvps(env, list, user, leader) {
  if (!list.length) return [];
  const rows = (await env.DB.prepare('SELECT r.*, u.name, u.picture FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.meeting_id IN (SELECT value FROM json_each(?)) ORDER BY u.name COLLATE NOCASE')
    .bind(JSON.stringify(list.map(m => m.id))).all()).results;
  return list.map(m => {
    const r = rows.filter(x => x.meeting_id === m.id), who = v => r.filter(x => x.going === v).map(x => ({ id: x.user_id, name: x.name, picture: x.picture }));
    return { id: m.id, day: m.day, time: m.time, place: m.place, theme: m.theme, steps: JSON.parse(m.steps), going: who(1), not: who(0).length, mine: r.find(x => x.user_id === user.id)?.going ?? null,
      ...(leader ? { present: r.filter(x => x.present).map(x => x.user_id) } : {}) };
  });
}
function meetingFields(b) {
  const time = str(b.time, 5);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, 'horário inválido');
  if (!Array.isArray(b.steps) || b.steps.length > 12) fail(400, 'roteiro inválido');
  const steps = b.steps.map(s => ({ t: str(s?.t, 60, { required: true, name: 'Nome da parte' }), min: int(s?.min ?? 0, 0, 240, 'minutos'), ref: str(s?.ref, 60, { name: 'Passagem' }), text: str(s?.text, 3000, { name: 'Texto' }) }));
  return [isoDate(b.day), time, str(b.place, 120, { name: 'Lugar' }), str(b.theme, 120, { name: 'Tema' }), JSON.stringify(steps)];
}
async function meetingOf(env, user, id, lead) {
  const m = await env.DB.prepare('SELECT * FROM meetings WHERE id = ?').bind(id).first() || fail(404, 'Encontro não encontrado');
  const me = await requireMember(env, m.community_id, user);
  if (lead && me.role !== 'owner') fail(403, 'Só quem lidera pode fazer isso');
  return { m, me };
}
route('GET', '/communities/:id/meetings', async ({ env, user, params, url }) => {
  const me = await requireMember(env, params.id, user), date = isoDate(url.searchParams.get('date') || '');
  const [next, past] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM meetings WHERE community_id = ? AND day >= ? ORDER BY day, time LIMIT 10').bind(params.id, date),
    env.DB.prepare('SELECT * FROM meetings WHERE community_id = ? AND day < ? ORDER BY day DESC LIMIT 10').bind(params.id, date),
  ]);
  const all = await withRsvps(env, [...next.results, ...past.results], user, me.role === 'owner');
  return json({ next: all.slice(0, next.results.length), past: all.slice(next.results.length) });
});
route('POST', '/communities/:id/meetings', async ({ env, ctx, user, params, body }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem lidera marca o encontro');
  const f = meetingFields(body), id = uid();
  await env.DB.prepare('INSERT INTO meetings (id, community_id, day, time, place, theme, steps, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, params.id, ...f, now()).run();
  const c = await env.DB.prepare('SELECT name FROM communities WHERE id = ?').bind(params.id).first();
  const when = new Date(f[0] + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + (f[1] ? `, às ${f[1]}` : '');
  await groupNews(env, ctx, { community: params.id, actor: user.id, type: 'meeting', text: when, msg: { title: `${c.name}: encontro marcado`, body: `${when}. Você vai?`, url: `#/comunidade/${params.id}`, tag: 'encontro' + params.id.slice(0, 8) } });
  return json({ id });
});
route('PUT', '/meetings/:id', async ({ env, user, params, body }) => {
  await meetingOf(env, user, params.id, true);
  await env.DB.prepare('UPDATE meetings SET day = ?, time = ?, place = ?, theme = ?, steps = ? WHERE id = ?').bind(...meetingFields(body), params.id).run();
  return json({ ok: true });
});
route('DELETE', '/meetings/:id', async ({ env, user, params }) => {
  await meetingOf(env, user, params.id, true);
  await env.DB.batch([env.DB.prepare('DELETE FROM rsvps WHERE meeting_id = ?').bind(params.id), env.DB.prepare('DELETE FROM meetings WHERE id = ?').bind(params.id)]);
  return json({ ok: true });
});
route('PUT', '/meetings/:id/going', async ({ env, user, params, body }) => {
  const { m, me } = await meetingOf(env, user, params.id);
  const v = body.going === null ? null : body.going ? 1 : 0;
  await env.DB.prepare('INSERT INTO rsvps (meeting_id, user_id, going) VALUES (?, ?, ?) ON CONFLICT (meeting_id, user_id) DO UPDATE SET going = excluded.going').bind(params.id, user.id, v).run();
  return json((await withRsvps(env, [m], user, me.role === 'owner'))[0]);
});
route('PUT', '/meetings/:id/present', async ({ env, user, params, body }) => {
  const { m } = await meetingOf(env, user, params.id, true);
  if (typeof body.user !== 'string' || !(await membership(env, m.community_id, body.user))) fail(400, 'Pessoa não encontrada no grupo');
  await env.DB.prepare('INSERT INTO rsvps (meeting_id, user_id, present) VALUES (?, ?, ?) ON CONFLICT (meeting_id, user_id) DO UPDATE SET present = excluded.present').bind(params.id, body.user, body.present ? 1 : 0).run();
  return json({ ok: true });
});

/* ---------- versículos para memorizar ---------- */
const memKey = b => { const v = int(b.verse, 1, 200, 'versículo'), to = int(b.verse_to ?? v, v, v + 9, 'versículo'); return [book(b.book), int(b.chapter, 1, 150, 'capítulo'), v, to]; };
route('PUT', '/memory', async ({ env, user, body }) => { // guarda um versículo novo ou o resultado do treino
  const k = memKey(body), box = int(body.box, 0, 6, 'etapa'), due = isoDate(body.due);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM memory WHERE user_id = ?').bind(user.id).first();
  if (n.n >= 300) fail(400, 'Você já tem 300 versículos na lista');
  await env.DB.prepare('INSERT INTO memory (user_id, book, chapter, verse, verse_to, box, due, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET box = excluded.box, due = excluded.due').bind(user.id, ...k, box, due, now()).run();
  return json({ ok: true });
});
route('POST', '/memory/remove', async ({ env, user, body }) => {
  await env.DB.prepare('DELETE FROM memory WHERE user_id = ? AND book = ? AND chapter = ? AND verse = ? AND verse_to = ?').bind(user.id, ...memKey(body)).run();
  return json({ ok: true });
});

route('DELETE', '/communities/:id', async ({ env, user, params }) => {
  const m = await requireMember(env, params.id, user);
  if (m.role !== 'owner') fail(403, 'Só quem criou pode excluir');
  await deleteCommunity(env, params.id);
  return json({ ok: true });
});

/* mural */
// Reações: uma por pessoa em cada publicação (tocar de novo tira; escolher outra troca)
export const REACTIONS = ['🙏', '❤️', '🙌', '🔥', '👏', '😂', '😮', '😢', '✝️', '🕊️', '📖', '💪', '🥹', '🤍', '😊', '🎉'];
// Tipos: palavra, versículo, pedido de oração, aviso (só quem criou o grupo) e conversa da leitura do dia
const POST_TYPES = ['palavra', 'versiculo', 'oracao', 'aviso', 'leitura'];
// Pedido reservado: só quem escreveu e quem criou o grupo veem. A regra vale aqui no servidor, em toda consulta.
// private: 1 = quem pediu e quem lidera; 2 = só quem pediu (a liderança mudou depois do pedido)
const canSee = (p, user, role) => !p.private || p.user_id === user.id || (p.private === 1 && role === 'owner');
const verseList = (v, from, to) => {
  if (!Array.isArray(v)) return null;
  const l = [...new Set(v.map(x => int(x, from, to, 'versículo')))].sort((x, y) => x - y);
  return l.length && l.length < to - from + 1 ? l.join(',') : null; // só quando há versículos pulados
};
// comentários, reações e quem está orando, numa ida ao banco cada
async function withExtras(env, posts) {
  if (!posts.length) return [];
  const ids = posts.map(p => p.id), qs = ids.map(() => '?').join(',');
  const [comments, reactions, prayers] = await Promise.all([
    env.DB.prepare(`SELECT c.*, u.name AS author_name, u.picture AS author_picture FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.post_id IN (${qs}) ORDER BY c.created_at`).bind(...ids).all(),
    env.DB.prepare(`SELECT r.post_id, r.user_id, r.emoji, u.name FROM reactions r JOIN users u ON u.id = r.user_id
      WHERE r.post_id IN (${qs}) ORDER BY r.created_at`).bind(...ids).all(),
    env.DB.prepare(`SELECT r.post_id, r.user_id, u.name, u.picture FROM prayers r JOIN users u ON u.id = r.user_id
      WHERE r.post_id IN (${qs}) ORDER BY r.created_at`).bind(...ids).all(),
  ]);
  const of = (rows, id) => rows.results.filter(x => x.post_id === id);
  return posts.map(p => ({
    ...p,
    comments: of(comments, p.id),
    reactions: of(reactions, p.id).map(({ user_id, emoji, name }) => ({ user_id, emoji, name })),
    prayers: of(prayers, p.id).map(({ user_id, name, picture }) => ({ user_id, name, picture })),
  }));
}
route('GET', '/communities/:id/posts', async ({ env, user, params, url }) => {
  const m = await requireMember(env, params.id, user);
  const before = Number(url.searchParams.get('before')) || 9e15;
  const type = url.searchParams.get('type'), day = url.searchParams.get('day');
  const where = [], args = [];
  if (type === 'versiculo') where.push('AND p.verse_book IS NOT NULL'); // qualquer publicação com versículo
  else if (POST_TYPES.includes(type)) { where.push('AND p.type = ?'); args.push(type); }
  if (type === 'oracao' && url.searchParams.get('open')) where.push('AND p.answered_at IS NULL');
  if (day !== null && /^\d{1,4}$/.test(day)) { where.push("AND p.type = 'leitura' AND p.plan_day = ?"); args.push(+day); }
  const posts = (await env.DB.prepare(`
    SELECT p.*, u.name AS author_name, u.picture AS author_picture
    FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.community_id = ? AND p.created_at < ? AND (p.private = 0 OR p.user_id = ? OR p.private = ?) ${where.join(' ')}
    ORDER BY p.created_at DESC LIMIT ${day !== null ? 60 : 20}`).bind(params.id, before, user.id, m.role === 'owner' ? 1 : 0, ...args).all()).results;
  return json(await withExtras(env, posts));
});
route('POST', '/communities/:id/posts', async ({ env, ctx, user, body, params }) => {
  const m = await requireMember(env, params.id, user);
  const text = str(body.text, 3000, { name: 'Mensagem' });
  let v = null;
  if (body.verse) {
    v = {
      book: book(body.verse.book), chapter: int(body.verse.chapter, 1, 150, 'capítulo'),
      from: int(body.verse.from, 1, 176, 'versículo'), to: int(body.verse.to ?? body.verse.from, 1, 176, 'versículo'),
      text: str(body.verse.text, 4000, { required: true, name: 'Texto do versículo' }),
    };
    v.list = verseList(body.verse.verses, v.from, v.to);
  }
  if (!text && !v) fail(400, 'Escreva uma mensagem');
  let type = body.type || (v ? 'versiculo' : 'palavra');
  if (!POST_TYPES.includes(type)) fail(400, 'Tipo inválido');
  if (type === 'aviso' && m.role !== 'owner') fail(403, 'Só quem criou o grupo publica avisos');
  if (type === 'oracao' && !text) fail(400, 'Escreva o pedido de oração');
  const day = type === 'leitura' ? int(body.day, 0, 3650, 'dia') : null;
  const priv = type === 'oracao' && body.private ? 1 : 0;
  const p = { id: uid(), created_at: now() };
  const stmts = [];
  if (type === 'aviso') stmts.push(env.DB.prepare('UPDATE posts SET pinned_at = NULL WHERE community_id = ?').bind(params.id)); // um aviso fixado por vez
  stmts.push(env.DB.prepare('INSERT INTO posts (id, community_id, user_id, text, verse_book, verse_chapter, verse_from, verse_to, verse_text, created_at, type, verse_list, plan_day, private, pinned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(p.id, params.id, user.id, text, v?.book ?? null, v?.chapter ?? null, v?.from ?? null, v?.to ?? null, v?.text ?? null, p.created_at, type, v?.list ?? null, day, priv, type === 'aviso' ? p.created_at : null));
  await env.DB.batch(stmts);
  const says = { oracao: `${user.name} fez um pedido de oração 🙏`, aviso: `Aviso de ${user.name}: ${cut(text)}`, leitura: `${user.name} comentou a leitura do dia ${day + 1}: ${cut(text)}` }[type]
    || (text ? `${user.name}: ${cut(text)}` : `${user.name} compartilhou um versículo: “${cut(v?.text, 90)}”`);
  await groupNews(env, ctx, {
    // o texto de um pedido de oração nunca vai para a notificação (aparece na tela bloqueada)
    community: params.id, actor: user.id, type: 'post', post: p.id, text: type === 'oracao' ? '🙏 Pedido de oração' : cut(text || v.text, 140),
    only: priv ? 'owner' : null,
    msg: { title: await groupName(env, params.id), body: says, url: `#/comunidade/${params.id}`, tag: groupTag(params.id) },
  });
  return json({ id: p.id });
});
// Conversas do grupo sobre um capítulo (aparecem dentro da leitura)
route('GET', '/talk/:book/:chapter', async ({ env, user, params }) => {
  const b = book(params.book), c = int(+params.chapter, 1, 150, 'capítulo');
  const posts = (await env.DB.prepare(`
    SELECT p.*, u.name AS author_name, u.picture AS author_picture, c.name AS community_name, m.role AS my_role
    FROM posts p JOIN members m ON m.community_id = p.community_id AND m.user_id = ?
    JOIN users u ON u.id = p.user_id JOIN communities c ON c.id = p.community_id
    WHERE p.verse_book = ? AND p.verse_chapter = ? AND p.private = 0 ORDER BY p.created_at DESC LIMIT 60`).bind(user.id, b, c).all()).results;
  return json(await withExtras(env, posts));
});
async function postWithRole(env, user, postId) {
  const p = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(postId).first();
  if (!p) fail(404, 'Publicação não encontrada');
  const m = await requireMember(env, p.community_id, user);
  if (!canSee(p, user, m.role)) fail(404, 'Publicação não encontrada');
  return { p, m };
}
route('DELETE', '/posts/:id', async ({ env, user, params }) => {
  const { p, m } = await postWithRole(env, user, params.id);
  if (p.user_id !== user.id && m.role !== 'owner') fail(403, 'Sem permissão');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM comments WHERE post_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM reactions WHERE post_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM prayers WHERE post_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM notifications WHERE post_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(p.id),
  ]);
  return json({ ok: true });
});
// Fixar no topo (só quem criou o grupo; um por vez)
route('PUT', '/posts/:id/pin', async ({ env, user, body, params }) => {
  const { p, m } = await postWithRole(env, user, params.id);
  if (m.role !== 'owner') fail(403, 'Só quem criou o grupo pode fixar');
  if (p.private) fail(400, 'Um pedido reservado não pode ser fixado');
  await env.DB.batch([
    env.DB.prepare('UPDATE posts SET pinned_at = NULL WHERE community_id = ?').bind(p.community_id),
    ...(body.pinned ? [env.DB.prepare('UPDATE posts SET pinned_at = ? WHERE id = ?').bind(now(), p.id)] : []),
  ]);
  return json({ ok: true });
});
// "Estou orando"
route('PUT', '/posts/:id/pray', async ({ env, ctx, user, body, params }) => {
  const { p } = await postWithRole(env, user, params.id);
  if (p.type !== 'oracao') fail(400, 'Esta publicação não é um pedido de oração');
  let fresh = false;
  if (body.on) {
    const r = await env.DB.prepare('INSERT OR IGNORE INTO prayers (post_id, user_id, created_at) VALUES (?, ?, ?)').bind(p.id, user.id, now()).run();
    fresh = !!r.meta?.changes;
  } else await env.DB.prepare('DELETE FROM prayers WHERE post_id = ? AND user_id = ?').bind(p.id, user.id).run();
  const before = await env.DB.prepare("SELECT 1 AS x FROM notifications WHERE type = 'pray' AND post_id = ? AND actor_id = ?").bind(p.id, user.id).first();
  if (fresh && !before && p.user_id !== user.id) {
    await notify(env, { to: p.user_id, actor: user.id, type: 'pray', community: p.community_id, post: p.id });
    await pushNow(env, ctx, [p.user_id], { title: await groupName(env, p.community_id), body: `${user.name} está orando por você 🙏`, url: `#/comunidade/${p.community_id}`, tag: 'o' + p.id.replace(/-/g, '').slice(0, 30) });
  }
  return json({ prayers: (await withExtras(env, [p]))[0].prayers });
});
// Quem pediu conta como Deus respondeu (texto vazio desfaz)
route('PUT', '/posts/:id/answer', async ({ env, ctx, user, body, params }) => {
  const { p } = await postWithRole(env, user, params.id);
  if (p.type !== 'oracao' || p.user_id !== user.id) fail(403, 'Só quem fez o pedido pode contar a resposta');
  const on = body.answered !== false, answer = str(body.text, 1500, { name: 'Resposta' });
  await env.DB.prepare('UPDATE posts SET answered_at = ?, answer = ? WHERE id = ?').bind(on ? (p.answered_at || now()) : null, on ? answer : null, p.id).run();
  if (on && !p.answered_at) {
    const who = (await env.DB.prepare('SELECT r.user_id FROM prayers r JOIN members m ON m.user_id = r.user_id AND m.community_id = ? WHERE r.post_id = ? AND r.user_id != ?').bind(p.community_id, p.id, user.id).all()).results.map(r => r.user_id);
    for (const to of who) await notify(env, { to, actor: user.id, type: 'answered', community: p.community_id, post: p.id });
    if (who.length) await pushNow(env, ctx, who, { title: await groupName(env, p.community_id), body: `O pedido de ${user.name} foi respondido 🙌`, url: `#/comunidade/${p.community_id}`, tag: 'o' + p.id.replace(/-/g, '').slice(0, 30) });
  }
  return json({ ok: true });
});
route('POST', '/posts/:id/comments', async ({ env, ctx, user, body, params }) => {
  const { p } = await postWithRole(env, user, params.id);
  const text = str(body.text, 1000, { required: true, name: 'Comentário' });
  const c = { id: uid(), created_at: now() };
  await env.DB.prepare('INSERT INTO comments (id, post_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(c.id, p.id, user.id, text, c.created_at).run();
  const gname = await groupName(env, p.community_id), prayer = p.type === 'oracao'; // em pedido de oração, a notificação não leva o texto
  if (p.user_id !== user.id) {
    await notify(env, { to: p.user_id, actor: user.id, type: 'comment', community: p.community_id, post: p.id, text: prayer ? '🙏 Pedido de oração' : text.slice(0, 140) });
    await pushNow(env, ctx, [p.user_id], { title: gname, body: prayer ? `${user.name} respondeu ao seu pedido de oração` : `${user.name} comentou na sua publicação: ${cut(text)}`, url: `#/comunidade/${p.community_id}`, tag: groupTag(p.community_id), urgency: 'high' });
  }
  if (p.private !== 2) await groupNews(env, ctx, {
    community: p.community_id, actor: user.id, type: 'gcomment', post: p.id, text: prayer ? '🙏 Pedido de oração' : text.slice(0, 140), exclude: [p.user_id], only: p.private ? 'owner' : null,
    msg: { title: gname, body: prayer ? `${user.name} respondeu a um pedido de oração` : `${user.name} comentou: ${cut(text)}`, url: `#/comunidade/${p.community_id}`, tag: groupTag(p.community_id) },
  });
  return json({ id: c.id, post_id: p.id, user_id: user.id, text, created_at: c.created_at, author_name: user.name, author_picture: user.picture });
});
route('PUT', '/posts/:id/reaction', async ({ env, ctx, user, body, params }) => {
  const { p } = await postWithRole(env, user, params.id);
  const emoji = body.emoji ?? null;
  if (emoji !== null && !REACTIONS.includes(emoji)) fail(400, 'Reação inválida');
  const stmts = [env.DB.prepare("DELETE FROM notifications WHERE type = 'reaction' AND post_id = ? AND actor_id = ?").bind(p.id, user.id)];
  if (emoji) {
    stmts.push(env.DB.prepare('INSERT INTO reactions (post_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(post_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at')
      .bind(p.id, user.id, emoji, now()));
    if (p.user_id !== user.id) stmts.push(env.DB.prepare('INSERT INTO notifications (id, user_id, actor_id, type, community_id, post_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), p.user_id, user.id, 'reaction', p.community_id, p.id, (emoji + ' ' + (p.type === 'oracao' ? 'Pedido de oração' : p.text || p.verse_text || '')).slice(0, 140), now()));
  } else stmts.push(env.DB.prepare('DELETE FROM reactions WHERE post_id = ? AND user_id = ?').bind(p.id, user.id));
  await env.DB.batch(stmts);
  if (emoji && p.user_id !== user.id) await pushNow(env, ctx, [p.user_id], {
    title: await groupName(env, p.community_id), body: p.type === 'oracao' ? `${user.name} reagiu ${emoji} ao seu pedido de oração` : `${user.name} reagiu ${emoji} à sua publicação: “${cut(p.text || p.verse_text, 80)}”`,
    url: `#/comunidade/${p.community_id}`, tag: 'r' + p.id.replace(/-/g, '').slice(0, 30),
  });
  const rows = (await env.DB.prepare('SELECT r.user_id, r.emoji, u.name FROM reactions r JOIN users u ON u.id = r.user_id WHERE r.post_id = ? ORDER BY r.created_at').bind(p.id).all()).results;
  return json({ reactions: rows });
});
route('DELETE', '/comments/:id', async ({ env, user, params }) => {
  const c = await env.DB.prepare('SELECT * FROM comments WHERE id = ?').bind(params.id).first();
  if (!c) fail(404, 'Comentário não encontrado');
  const { m } = await postWithRole(env, user, c.post_id);
  if (c.user_id !== user.id && m.role !== 'owner') fail(403, 'Sem permissão');
  await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(c.id).run();
  return json({ ok: true });
});

/* ---------- notificações ---------- */
async function notify(env, { to, actor, type, community = null, post = null, text = null }) {
  await env.DB.prepare('INSERT INTO notifications (id, user_id, actor_id, type, community_id, post_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(uid(), to, actor, type, community, post, text, now()).run();
}
const cut = (t, n = 110) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// Roda depois de responder ao app (o envio não deixa a tela esperando)
function later(ctx, job) {
  const p = (async () => { try { await job(); } catch (e) { console.error('push', e); } })();
  if (ctx?.waitUntil) ctx.waitUntil(p);
  return p;
}
// Notificação no celular: direta (para uma pessoa) ou de atividade do grupo (respeita quem desligou)
async function pushNow(env, ctx, userIds, msg, { group = false } = {}) {
  return later(ctx, async () => {
    let ids = [...new Set(userIds)].filter(Boolean);
    if (group && ids.length) {
      const off = new Set((await env.DB.prepare(`SELECT user_id FROM user_settings WHERE group_activity = 0 AND user_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all()).results.map(r => r.user_id));
      ids = ids.filter(id => !off.has(id));
    }
    if (await enqueue(env, ids, msg)) await drain(env, 6);
  });
}
// Atividade no grupo: aviso no app para todos os membros (menos quem fez) + notificação no celular
// only: 'owner' avisa só quem criou o grupo (pedido de oração reservado)
async function groupNews(env, ctx, { community, actor, type, post = null, text = null, exclude = [], only = null, msg }) {
  const members = (await env.DB.prepare(`SELECT user_id FROM members WHERE community_id = ?${only === 'owner' ? " AND role = 'owner'" : ''}`).bind(community).all()).results
    .map(r => r.user_id).filter(u => u !== actor && !exclude.includes(u));
  if (!members.length) return;
  await env.DB.prepare('INSERT INTO notifications (id, user_id, actor_id, type, community_id, post_id, text, created_at) SELECT lower(hex(randomblob(16))), value, ?, ?, ?, ?, ?, ? FROM json_each(?)')
    .bind(actor, type, community, post, text, now(), JSON.stringify(members)).run();
  await pushNow(env, ctx, members, msg, { group: true });
}
const groupName = async (env, id) => (await env.DB.prepare('SELECT name FROM communities WHERE id = ?').bind(id).first())?.name || 'Grupo';
const groupTag = id => 'g' + String(id).replace(/-/g, '');

/* ---------- notificações no celular: inscrição e preferências ---------- */
const SETTINGS_DEFAULT = { tz: 'America/Sao_Paulo', reminder: '07:00', remind_read: 1, remind_votd: 1, remind_evening: 1, group_activity: 1, active_plan: null };
async function getSettings(env, userId) {
  const row = await env.DB.prepare('SELECT * FROM user_settings WHERE user_id = ?').bind(userId).first();
  return { ...SETTINGS_DEFAULT, ...(row || {}) };
}
const validTz = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
async function saveSettings(env, userId, patch) {
  const cur = await getSettings(env, userId);
  const next = { ...cur };
  if (patch.tz !== undefined && typeof patch.tz === 'string' && patch.tz.length < 60 && validTz(patch.tz)) next.tz = patch.tz;
  if (patch.reminder !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(patch.reminder))) fail(400, 'Horário inválido');
    next.reminder = patch.reminder;
  }
  for (const k of ['remind_read', 'remind_votd', 'remind_evening', 'group_activity']) if (patch[k] !== undefined) next[k] = patch[k] ? 1 : 0;
  if (patch.active_plan !== undefined) next.active_plan = typeof patch.active_plan === 'string' ? patch.active_plan.slice(0, 64) : null;
  await env.DB.prepare(`INSERT INTO user_settings (user_id, tz, reminder, remind_read, remind_votd, remind_evening, group_activity, active_plan, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET tz = excluded.tz, reminder = excluded.reminder, remind_read = excluded.remind_read, remind_votd = excluded.remind_votd,
    remind_evening = excluded.remind_evening, group_activity = excluded.group_activity, active_plan = excluded.active_plan, updated_at = excluded.updated_at`)
    .bind(userId, next.tz, next.reminder, next.remind_read, next.remind_votd, next.remind_evening, next.group_activity, next.active_plan, now()).run();
  return next;
}
const settingsOut = (s, devices) => ({ reminder: s.reminder, remindRead: !!s.remind_read, remindVotd: !!s.remind_votd, remindEvening: !!s.remind_evening, groupActivity: !!s.group_activity, tz: s.tz, devices });
route('GET', '/push/key', async ({ env }) => json({ publicKey: (await vapid(env)).publicKey }), { auth: false });
route('POST', '/push/subscribe', async ({ env, url, user, body }) => {
  const sub = body.subscription || {};
  const endpoint = str(sub.endpoint, 1000, { required: true, name: 'Endereço' });
  const devLocal = ['127.0.0.1', 'localhost'].includes(url.hostname) && /^http:\/\/127\.0\.0\.1:\d+\//.test(endpoint); // só para testes locais
  if (!/^https:\/\//.test(endpoint) && !devLocal) fail(400, 'Endereço inválido');
  const p256dh = str(sub.keys?.p256dh, 200, { required: true, name: 'Chave' }), auth = str(sub.keys?.auth, 100, { required: true, name: 'Chave' });
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(p256dh) || !/^[A-Za-z0-9_-]+={0,2}$/.test(auth)) fail(400, 'Chave inválida');
  await env.DB.prepare(`INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`).bind(endpoint, user.id, p256dh, auth, now()).run();
  // no máximo 10 aparelhos por pessoa: os mais antigos saem
  await env.DB.prepare('DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created_at DESC LIMIT 10)').bind(user.id, user.id).run();
  await rememberSite(env, url.origin);
  const s = await saveSettings(env, user.id, { tz: body.tz, active_plan: body.activePlan });
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(user.id).first();
  return json(settingsOut(s, n.n));
});
route('POST', '/push/unsubscribe', async ({ env, user, body }) => {
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(String(body.endpoint || ''), user.id).run();
  return json({ ok: true });
});
route('GET', '/settings/notifications', async ({ env, user }) => {
  const [s, n] = await Promise.all([getSettings(env, user.id), env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(user.id).first()]);
  return json(settingsOut(s, n.n));
});
route('PUT', '/settings/notifications', async ({ env, user, body }) => {
  const s = await saveSettings(env, user.id, {
    reminder: body.reminder, tz: body.tz, active_plan: body.activePlan,
    remind_read: body.remindRead, remind_votd: body.remindVotd, remind_evening: body.remindEvening, group_activity: body.groupActivity,
  });
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(user.id).first();
  return json(settingsOut(s, n.n));
});
route('POST', '/push/test', async ({ env, ctx, user }) => {
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(user.id).first();
  if (!n.n) fail(400, 'Este aparelho ainda não está com as notificações ligadas');
  await pushNow(env, ctx, [user.id], { title: 'Notificações ligadas ✅', body: 'É assim que o app vai chamar você para a leitura.', url: '#/', tag: 'teste' });
  return json({ ok: true, devices: n.n });
});
route('GET', '/notifications', async ({ env, user }) => {
  const rows = (await env.DB.prepare(`
    SELECT n.*, u.name AS actor_name, u.picture AS actor_picture, c.name AS community_name
    FROM notifications n JOIN users u ON u.id = n.actor_id LEFT JOIN communities c ON c.id = n.community_id
    WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 50`).bind(user.id).all()).results;
  return json(rows);
});
route('POST', '/notifications/read', async ({ env, user }) => {
  await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(now(), user.id).run();
  return json({ ok: true });
});
const ENCOURAGE = ['🙏 Estou orando por você!', '💪 Continue firme na leitura!', '❤️ Deus abençoe seu dia!', '🔥 Que bom ver você lendo a Palavra!', '🤝 Vamos juntos até o fim do plano!'];
route('GET', '/encouragements', async () => json(ENCOURAGE), { auth: false });
route('POST', '/communities/:id/encourage/:uid', async ({ env, ctx, user, body, params }) => {
  await requireMember(env, params.id, user);
  if (params.uid === user.id) fail(400, 'Escolha outra pessoa');
  if (!(await membership(env, params.id, params.uid))) fail(404, 'Membro não encontrado');
  const msg = ENCOURAGE[int(body.message, 0, ENCOURAGE.length - 1, 'mensagem')];
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications WHERE actor_id = ? AND user_id = ? AND type = 'encourage' AND created_at > ?")
    .bind(user.id, params.uid, now() - 3600000).first();
  if (recent.n >= 3) fail(429, 'Você já encorajou essa pessoa várias vezes na última hora');
  await notify(env, { to: params.uid, actor: user.id, type: 'encourage', community: params.id, text: msg });
  await pushNow(env, ctx, [params.uid], { title: `${user.name} chamou você para ler 📖`, body: msg, url: '#/', tag: 'chamado' + user.id.replace(/-/g, '').slice(0, 20), urgency: 'high' });
  return json({ ok: true });
});

/* ---------- atividade, estatísticas, versículo do dia ---------- */
function streaks(days, today) {
  // days: lista ordenada AAAA-MM-DD
  const t = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
  let best = 0, run = 0, prev = null;
  for (const d of days) { const x = t(d); run = prev !== null && x === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  const last = days.length ? t(days[days.length - 1]) : null;
  const current = last !== null && t(today) - last <= 1 ? run : 0;
  return { current, best };
}
route('POST', '/activity', async ({ env, user, body }) => {
  const day = isoDate(body.date);
  await env.DB.prepare('INSERT OR IGNORE INTO activity_days (user_id, day) VALUES (?, ?)').bind(user.id, day).run();
  return json({ ok: true });
});
route('GET', '/stats', async ({ env, user, url }) => {
  const today = isoDate(url.searchParams.get('today') || '');
  const days = (await env.DB.prepare('SELECT day FROM activity_days WHERE user_id = ? ORDER BY day').bind(user.id).all()).results.map(r => r.day);
  const { current, best } = streaks(days, today);
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b).first().then(r => r.n);
  const [encouragements, communities, posts] = await Promise.all([
    q("SELECT COUNT(*) AS n FROM notifications WHERE actor_id = ? AND type = 'encourage'", user.id),
    q('SELECT COUNT(*) AS n FROM members WHERE user_id = ?', user.id),
    q('SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND verse_book IS NOT NULL', user.id),
  ]);
  return json({
    streak: current, bestStreak: best,
    daysThisYear: days.filter(d => d.startsWith(today.slice(0, 4))).length,
    yearDays: days.filter(d => d.startsWith(today.slice(0, 4))),
    recentDays: days.slice(-14), // a semana da tela inicial atravessa a virada do ano
    encouragements, communities, sharedVerses: posts,
  });
});
route('GET', '/votd/:day', async ({ env, user, params }) => {
  const day = isoDate(params.day);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM votd_likes WHERE day = ?').bind(day).first();
  const mine = await env.DB.prepare('SELECT 1 AS x FROM votd_likes WHERE day = ? AND user_id = ?').bind(day, user.id).first();
  return json({ likes: n.n, liked: !!mine });
});
route('POST', '/votd/:day/like', async ({ env, user, params, body }) => {
  const day = isoDate(params.day);
  if (body.liked) await env.DB.prepare('INSERT OR IGNORE INTO votd_likes (day, user_id) VALUES (?, ?)').bind(day, user.id).run();
  else await env.DB.prepare('DELETE FROM votd_likes WHERE day = ? AND user_id = ?').bind(day, user.id).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM votd_likes WHERE day = ?').bind(day).first();
  return json({ likes: n.n, liked: !!body.liked });
});

/* ---------- feed: publicações de todas as minhas comunidades ---------- */
route('GET', '/feed', async ({ env, user, url }) => {
  const before = Number(url.searchParams.get('before')) || 9e15;
  const posts = (await env.DB.prepare(`
    SELECT p.*, u.name AS author_name, u.picture AS author_picture, c.name AS community_name, m.role AS my_role
    FROM posts p JOIN members m ON m.community_id = p.community_id AND m.user_id = ?
    JOIN users u ON u.id = p.user_id JOIN communities c ON c.id = p.community_id
    WHERE p.created_at < ? AND (p.private = 0 OR p.user_id = ? OR (p.private = 1 AND m.role = 'owner')) ORDER BY p.created_at DESC LIMIT 20`).bind(user.id, before, user.id).all()).results;
  return json(await withExtras(env, posts));
});

/* ---------- notas (pessoais e do grupo) ---------- */
const VTOKEN = /\[\[v:([1-3A-Z]{3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?\]\]/g;
// Formatação permitida nas notas (a mesma lista existe em public/js/notes.js)
const NOTE_TAGS = new Set(['div', 'p', 'br', 'h1', 'h2', 'h3', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'blockquote', 'hr', 'span', 'mark']);
const NOTE_DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'form', 'input', 'textarea', 'select', 'button', 'link', 'meta', 'img', 'video', 'audio', 'canvas', 'base', 'frame', 'frameset']);
const NOTE_CLASS = c => /^c-(olive|lapis|rose|ochre|teal|purple|gray)$/.test(c) || /^m-(yellow|green|blue|pink)$/.test(c) || c === 'tarefas';
const REF_RE = /^([1-3A-Z]{3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/;
async function sanitizeHTML(html) {
  const rw = new HTMLRewriter()
    .on('*', {
      element(e) {
        const t = e.tagName;
        if (NOTE_DROP.has(t)) { e.remove(); return; }
        if (!NOTE_TAGS.has(t)) { e.removeAndKeepContent(); return; }
        for (const [n, v] of [...e.attributes]) {
          if (n === 'class') { const ok = v.split(/\s+/).filter(NOTE_CLASS); ok.length ? e.setAttribute('class', ok.join(' ')) : e.removeAttribute('class'); }
          else if (n === 'data-v' && t === 'div' && REF_RE.test(v)) { /* versículo */ }
          else if (n === 'data-done' && t === 'li' && v === '1') { /* tarefa feita */ }
          else e.removeAttribute(n);
        }
      },
      comments(c) { c.remove(); },
    })
    .onDocument({ comments(c) { c.remove(); }, doctype() {} });
  return rw.transform(new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })).text();
}
const unescapeHTML = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function noteText(body) {
  if (!body.trim().startsWith('<')) // formato antigo: texto com [[v:...]]
    return body.replace(VTOKEN, (_, b, c, v1, v2) => `📖 ${b} ${c}:${v1}${v2 ? '-' + v2 : ''}`);
  return unescapeHTML(body
    .replace(/<div data-v="([^"]+)"><\/div>/g, (_, r) => { const m = r.match(REF_RE); return m ? `\n📖 ${m[1]} ${m[2]}:${m[3]}${m[4] ? '-' + m[4] : ''}\n` : ''; })
    .replace(/<(br|hr)[^>]*>|<\/(div|p|h1|h2|h3|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ''));
}
// título = primeira linha com texto; prévia = o que vem depois
function docMeta(body) {
  const lines = noteText(body).split('\n').map(l => l.trim()).filter(Boolean);
  return { title: (lines[0] || '').slice(0, 120), preview: lines.slice(1).join(' ').slice(0, 160) };
}
async function cleanBody(v) {
  const body = str(v, 200000, { name: 'Nota' }).replace(/\r/g, '');
  if (body.startsWith('<')) return sanitizeHTML(body);
  for (const m of body.matchAll(VTOKEN)) book(m[1]);
  return body;
}
async function docAccess(env, user, id) {
  const d = await env.DB.prepare('SELECT * FROM docs WHERE id = ?').bind(id).first();
  if (!d) fail(404, 'Nota não encontrada');
  if (d.community_id) {
    const m = await membership(env, d.community_id, user.id);
    if (!m) fail(403, 'Esta nota é de um grupo do qual você não participa');
    return { d, m };
  }
  if (d.owner_id !== user.id) fail(404, 'Nota não encontrada');
  return { d, m: null };
}
// tarefas da nota: [feitas, total]
function taskCount(body) {
  let done = 0, all = 0;
  for (const m of body.matchAll(/<ul class="tarefas">([\s\S]*?)<\/ul>/g)) { all += (m[1].match(/<li/g) || []).length; done += (m[1].match(/<li data-done="1"/g) || []).length; }
  return all ? [done, all] : null;
}
const DOC_KINDS = ['', 'estudo', 'esboco', 'oracao', 'encontro'];
const docList = rows => rows.map(r => ({ id: r.id, title: r.title, preview: docMeta(r.body).preview, kind: r.kind || '', pinned: !!r.pinned_at, createdAt: r.created_at,
  refs: [...new Set([...r.body.matchAll(/data-v="([^"]+)"/g)].map(m => m[1]))].slice(0, 4),
  tasks: r.body.includes('class="tarefas"') ? taskCount(r.body) : null, communityId: r.community_id, communityName: r.community_name || null,
  updatedAt: r.updated_at, updatedBy: r.updated_by_name || null, ownerId: r.owner_id }));
route('GET', '/docs', async ({ env, user }) => {
  const rows = (await env.DB.prepare(`
    SELECT d.*, c.name AS community_name, u.name AS updated_by_name FROM docs d
    LEFT JOIN communities c ON c.id = d.community_id LEFT JOIN users u ON u.id = d.updated_by
    WHERE (d.community_id IS NULL AND d.owner_id = ?) OR d.community_id IN (SELECT community_id FROM members WHERE user_id = ?)
    ORDER BY d.updated_at DESC LIMIT 300`).bind(user.id, user.id).all()).results;
  return json(docList(rows));
});
route('GET', '/communities/:id/docs', async ({ env, user, params }) => {
  await requireMember(env, params.id, user);
  const rows = (await env.DB.prepare(`SELECT d.*, u.name AS updated_by_name FROM docs d LEFT JOIN users u ON u.id = d.updated_by
    WHERE d.community_id = ? ORDER BY d.pinned_at IS NULL, d.updated_at DESC LIMIT 300`).bind(params.id).all()).results;
  return json(docList(rows));
});
route('POST', '/docs', async ({ env, user, body }) => {
  const cid = body.communityId || null;
  if (cid) await requireMember(env, cid, user);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM docs WHERE owner_id = ?').bind(user.id).first();
  if (n.n >= 1000) fail(429, 'Limite de 1.000 notas por pessoa');
  const text = await cleanBody(body.body || '');
  const d = { id: uid(), t: now() };
  const k = DOC_KINDS.includes(body.kind) ? body.kind : '';
  await env.DB.prepare('INSERT INTO docs (id, owner_id, community_id, title, body, created_at, updated_at, updated_by, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(d.id, user.id, cid, docMeta(text).title, text, d.t, d.t, user.id, k).run();
  return json({ id: d.id, updatedAt: d.t });
});
route('GET', '/docs/:id', async ({ env, user, params }) => {
  const { d, m } = await docAccess(env, user, params.id);
  const by = await env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(d.updated_by).first();
  const c = d.community_id ? await env.DB.prepare('SELECT name FROM communities WHERE id = ?').bind(d.community_id).first() : null;
  return json({ id: d.id, body: d.body, title: d.title, communityId: d.community_id, communityName: c?.name || null,
    updatedAt: d.updated_at, updatedBy: by?.name || null, canDelete: d.owner_id === user.id || m?.role === 'owner' });
});
// base = updatedAt que o aparelho tinha; se alguém salvou depois, devolve 409 com a versão nova
route('PATCH', '/docs/:id', async ({ env, ctx, user, body, params }) => {
  const { d } = await docAccess(env, user, params.id);
  const text = await cleanBody(body.body);
  if (body.base && d.updated_at > body.base && d.updated_by !== user.id) {
    const by = await env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(d.updated_by).first();
    return json({ error: `${by?.name || 'Outra pessoa'} editou esta nota agora há pouco.`, conflict: true, body: d.body, updatedAt: d.updated_at }, 409);
  }
  const t = Math.max(now(), d.updated_at + 1);
  await env.DB.prepare('UPDATE docs SET body = ?, title = ?, updated_at = ?, updated_by = ? WHERE id = ?').bind(text, docMeta(text).title, t, user.id, d.id).run();
  await docNews(env, ctx, user, d, docMeta(text).title);
  return json({ updatedAt: t });
});
// avisa o grupo que a nota mudou (no máximo uma vez a cada 30 minutos por pessoa e nota)
async function docNews(env, ctx, user, d, title) {
  if (!d.community_id || !title) return;
  const recent = await env.DB.prepare("SELECT 1 AS x FROM notifications WHERE type = 'doc' AND post_id = ? AND actor_id = ? AND created_at > ? LIMIT 1").bind(d.id, user.id, now() - 30 * 60000).first();
  if (recent) return;
  const fresh = now() - d.created_at < 15 * 60000 && d.owner_id === user.id;
  await groupNews(env, ctx, {
    community: d.community_id, actor: user.id, type: 'doc', post: d.id, text: (fresh ? 'criou|' : 'editou|') + cut(title, 100),
    msg: { title: await groupName(env, d.community_id), body: `${user.name} ${fresh ? 'criou' : 'editou'} a nota “${cut(title, 80)}”`, url: `#/nota/${d.id}`, tag: groupTag(d.community_id) },
  });
}
// acrescenta um versículo no fim da nota (usado pela leitura, sem sobrescrever o que outros escreveram)
route('POST', '/docs/:id/verse', async ({ env, ctx, user, body, params }) => {
  const { d } = await docAccess(env, user, params.id);
  const b = book(body.book), c = int(body.chapter, 1, 150, 'capítulo'), v1 = int(body.from, 1, 176, 'versículo'), v2 = int(body.to ?? body.from, v1, 176, 'versículo');
  const ref = `${b}.${c}.${v1}${v2 > v1 ? '-' + v2 : ''}`;
  const text = d.body.trim().startsWith('<') || !d.body.trim()
    ? d.body + `<div data-v="${ref}"></div><div><br></div>`
    : d.body.replace(/\n+$/, '') + '\n' + `[[v:${ref}]]` + '\n';
  if (text.length > 200000) fail(413, 'A nota ficou grande demais');
  const t = Math.max(now(), d.updated_at + 1);
  await env.DB.prepare('UPDATE docs SET body = ?, title = ?, updated_at = ?, updated_by = ? WHERE id = ?').bind(text, docMeta(text).title, t, user.id, d.id).run();
  await docNews(env, ctx, user, d, docMeta(text).title);
  return json({ updatedAt: t });
});
route('PUT', '/docs/:id/pin', async ({ env, user, body, params }) => {
  const { d, m } = await docAccess(env, user, params.id);
  if (d.community_id && m.role !== 'owner' && d.owner_id !== user.id) fail(403, 'Só quem criou a nota ou o grupo pode fixar');
  await env.DB.prepare('UPDATE docs SET pinned_at = ? WHERE id = ?').bind(body.pinned ? now() : null, d.id).run();
  return json({ ok: true });
});
route('DELETE', '/docs/:id', async ({ env, user, params }) => {
  const { d, m } = await docAccess(env, user, params.id);
  if (d.owner_id !== user.id && m?.role !== 'owner') fail(403, 'Só quem criou a nota (ou o criador do grupo) pode apagá-la');
  await env.DB.prepare('DELETE FROM docs WHERE id = ?').bind(d.id).run();
  return json({ ok: true });
});

/* ---------- entrada ---------- */
export async function onRequest({ request, env, ctx }) {
  try {
    if (!env.DB) fail(500, 'Banco D1 não configurado (binding DB)');
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '').replace(/\/$/, '') || '/';
    const method = request.method;
    // Proteção contra requisições de outros sites: mutações precisam do cabeçalho do app
    if (method !== 'GET' && request.headers.get('x-app') !== 'biblia') fail(403, 'Requisição recusada');
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const user = await currentUser(env, request);
      if (r.auth && !user) fail(401, 'Faça login para continuar');
      let body = {};
      if (method !== 'GET' && method !== 'DELETE') {
        const text = await request.text();
        if (text.length > 250000) fail(413, 'Conteúdo muito grande');
        try { body = text ? JSON.parse(text) : {}; } catch { fail(400, 'JSON inválido'); }
        if (typeof body !== 'object' || body === null) fail(400, 'JSON inválido');
      }
      const res = await r.handler({ request, env, ctx, url, user, body, params: m.groups || {} });
      return path === '/me' && method === 'GET' ? await renewSession(env, request, user, res) : res;
    }
    fail(404, 'Não encontrado');
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Erro no servidor' }, 500);
  }
}
