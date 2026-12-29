// Notificações no celular (Web Push), sem serviço de terceiros:
// - as chaves VAPID são criadas sozinhas na primeira vez e guardadas no D1;
// - cada mensagem é criptografada para o aparelho (RFC 8291, aes128gcm) e assinada (RFC 8292);
// - os envios passam por uma fila (push_queue) para não estourar os limites do Worker:
//   uma parte sai na hora e o resto sai no próximo minuto, pelo agendamento (cron).

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const now = () => Date.now();
const rid = () => crypto.randomUUID();

/* ---------- chaves VAPID ---------- */
let vapidCache = null;
export async function vapid(env) {
  if (vapidCache) return vapidCache;
  let row = await env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const value = JSON.stringify({ priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) });
    await env.DB.prepare("INSERT OR IGNORE INTO app_keys (name, value) VALUES ('vapid', ?)").bind(value).run();
    row = await env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first(); // se dois criaram ao mesmo tempo, vale o primeiro
  }
  const { priv, pub } = JSON.parse(row.value);
  const site = await env.DB.prepare("SELECT value FROM app_keys WHERE name = 'site'").first();
  vapidCache = {
    publicKey: pub,
    key: await crypto.subtle.importKey('jwk', priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
    subject: site?.value || 'mailto:biblia@example.com',
  };
  return vapidCache;
}
// endereço do site, usado como contato nas assinaturas (a Apple exige um)
export async function rememberSite(env, origin) {
  if (!/^https:\/\//.test(origin)) return;
  await env.DB.prepare("INSERT INTO app_keys (name, value) VALUES ('site', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value WHERE app_keys.value <> excluded.value").bind(origin).run();
  if (vapidCache) vapidCache.subject = origin;
}
async function jwt(v, aud) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now() / 1000) + 12 * 3600, sub: v.subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

/* ---------- criptografia da mensagem (RFC 8291) ---------- */
async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}
export async function encrypt(payload, p256dh, auth) {
  const uaPub = unb64u(p256dh), secret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(secret, shared, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(payload), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return concat(head, asPub, data);
}

/* ---------- envio ---------- */
// devolve 'ok', 'gone' (inscrição não vale mais) ou 'retry'
async function sendTo(sub, payload, v, jwts, { topic, urgency = 'normal', ttl = 86400 } = {}) {
  let aud;
  try { aud = new URL(sub.endpoint).origin; } catch { return 'gone'; }
  jwts[aud] ||= jwt(v, aud);
  const token = await jwts[aud];
  const headers = {
    TTL: String(ttl), Urgency: urgency, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
    Authorization: `vapid t=${token}, k=${v.publicKey}`,
  };
  if (topic) headers.Topic = topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  try {
    const res = await fetch(sub.endpoint, { method: 'POST', headers, body: await encrypt(payload, sub.p256dh, sub.auth) });
    if (res.ok) return 'ok';
    if ([400, 403, 404, 410].includes(res.status)) return 'gone';
    return 'retry';
  } catch { return 'retry'; }
}

// Coloca mensagens na fila. msg: { title, body, url, tag, urgency }
export async function enqueue(env, userIds, msg) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return 0;
  const withSubs = (await env.DB.prepare(`SELECT DISTINCT user_id FROM push_subs WHERE user_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results.map(r => r.user_id);
  if (!withSubs.length) return 0;
  await env.DB.batch(withSubs.map(u => env.DB.prepare('INSERT INTO push_queue (id, user_id, tag, payload, created_at, tries) VALUES (?, ?, ?, ?, ?, 0)')
    .bind(rid(), u, msg.tag || null, JSON.stringify(msg), now())));
  return withSubs.length;
}

// Envia o que está na fila, até `budget` aparelhos por vez.
// Poucas consultas ao banco por vez (o plano grátis do Cloudflare limita consultas e conexões por execução).
export async function drain(env, budget = 6) {
  const rows = (await env.DB.prepare('SELECT * FROM push_queue ORDER BY created_at LIMIT 80').all()).results;
  if (!rows.length) return 0;
  // mesma pessoa + mesma etiqueta: só a mais recente importa (o celular substituiria a anterior)
  const latest = new Map(), drop = [];
  for (const r of rows) { const k = r.tag ? r.user_id + '|' + r.tag : r.id; if (latest.has(k)) drop.push(latest.get(k).id); latest.set(k, r); }
  const users = [...new Set([...latest.values()].map(r => r.user_id))];
  const subs = (await env.DB.prepare(`SELECT * FROM push_subs WHERE user_id IN (${users.map(() => '?').join(',')})`).bind(...users).all()).results;
  // escolhe as mensagens que cabem neste envio
  const pick = [];
  let devices = 0;
  for (const r of latest.values()) {
    const n = subs.filter(s => s.user_id === r.user_id).length;
    if (!n) { drop.push(r.id); continue; }
    if (devices + n > budget && pick.length) break;
    pick.push(r); devices += n;
  }
  // tira da fila antes de enviar: quem conseguir apagar a linha é quem envia (evita mensagem repetida)
  const ids = [...drop, ...pick.map(r => r.id)];
  const gone = (await env.DB.prepare(`DELETE FROM push_queue WHERE id IN (${ids.map(() => '?').join(',')}) RETURNING id`).bind(...ids).all()).results.map(r => r.id);
  const mine = pick.filter(r => gone.includes(r.id));
  if (!mine.length) return 0;
  const who = [...new Set(mine.map(r => r.user_id))];
  const unread = Object.fromEntries((await env.DB.prepare(`SELECT user_id, COUNT(*) AS n FROM notifications WHERE read_at IS NULL AND user_id IN (${who.map(() => '?').join(',')}) GROUP BY user_id`)
    .bind(...who).all()).results.map(r => [r.user_id, r.n]));
  const v = await vapid(env), jwts = {}, after = [];
  let sent = 0;
  await Promise.all(mine.map(async r => {
    const msg = JSON.parse(r.payload);
    const payload = JSON.stringify({ title: msg.title, body: msg.body || '', url: msg.url || './', tag: msg.tag || undefined, badge: unread[r.user_id] || 0 });
    let retry = false, ok = false;
    for (const s of subs.filter(x => x.user_id === r.user_id)) {
      sent++;
      const st = await sendTo(s, payload, v, jwts, { topic: msg.tag, urgency: msg.urgency });
      if (st === 'gone') after.push(env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(s.endpoint));
      else if (st === 'retry') retry = true;
      else { ok = true; after.push(env.DB.prepare('UPDATE push_subs SET last_ok = ? WHERE endpoint = ?').bind(now(), s.endpoint)); }
    }
    if (retry && !ok && r.tries < 3) after.push(env.DB.prepare('INSERT INTO push_queue (id, user_id, tag, payload, created_at, tries) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(r.id, r.user_id, r.tag, r.payload, now(), r.tries + 1));
  }));
  if (after.length) await env.DB.batch(after);
  return sent;
}
