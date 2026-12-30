// Notificações no celular: pedir permissão, inscrever este aparelho e mandar as preferências para o servidor.
import { api, prefs, savePrefs, S } from './core.js';

const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'; } catch { return 'America/Sao_Paulo'; } };
const toKey = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)), c => c.charCodeAt(0));
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// 'on' | 'off' (ainda não pediu) | 'denied' (bloqueado nos ajustes do celular) | 'unsupported'
export function pushState() {
  if (window.DEMO_API) return prefs.demoPush ? 'on' : 'off';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && prefs.pushOn ? 'on' : 'off';
}
export const pushHelp = () => isIOS()
  ? (standalone() ? 'No iPhone: Ajustes → Notificações → Bíblia → Permitir Notificações.' : 'No iPhone, as notificações funcionam no app instalado na Tela de Início (iOS 16.4 ou mais novo).')
  : /Android/i.test(navigator.userAgent) ? 'Nos ajustes do celular, abra Apps → Bíblia (ou o navegador) → Notificações e permita.'
  : 'No computador: clique no cadeado ao lado do endereço do site, permita as notificações e recarregue a página.';

async function subscription(create) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    const { publicKey } = await api('GET', '/push/key');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
  }
  return sub;
}
async function register(sub) {
  const r = await api('POST', '/push/subscribe', { subscription: sub.toJSON(), tz: tz(), activePlan: prefs.activeId || null });
  prefs.pushOn = true; prefs.pushSync = new Date().toDateString(); prefs.pushEndpoint = sub.endpoint; prefs.pushPlan = prefs.activeId || null; savePrefs();
  return r;
}

// Precisa ser chamado a partir de um toque (exigência do iPhone)
export async function enablePush() {
  if (window.DEMO_API) { prefs.demoPush = true; savePrefs(); setTimeout(() => window.demoNotify?.('Hora da leitura 📖', 'Assim chega o lembrete no celular, no horário que você escolher.'), 900); return { ok: true }; }
  if (pushState() === 'unsupported') return { ok: false, why: pushHelp() };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, why: perm === 'denied' ? 'As notificações foram bloqueadas. ' + pushHelp() : 'Você pode ativar quando quiser em Eu → Ajustes.' };
  try { await register(await subscription(true)); return { ok: true }; }
  catch (e) { return { ok: false, why: 'Não foi possível ativar agora. Verifique a internet e tente de novo.' }; }
}
export async function disablePush() {
  if (window.DEMO_API) { prefs.demoPush = false; savePrefs(); return; }
  try {
    const sub = await subscription(false);
    if (sub) { await api('POST', '/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
  } finally { prefs.pushOn = false; savePrefs(); }
}
// Ao abrir o app: mantém a inscrição em dia (fuso, plano atual, aparelho trocado)
export async function syncPush() {
  if (window.DEMO_API || !S.me) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return;
  try {
    const sub = await subscription(true);
    if (!sub) return;
    if (prefs.pushSync === new Date().toDateString() && prefs.pushEndpoint === sub.endpoint && prefs.pushOn && prefs.pushPlan === (prefs.activeId || null)) return;
    await register(sub);
  } catch { /* tenta de novo na próxima vez */ }
}
// Ao sair da conta: este aparelho deixa de receber as notificações dela
export async function forgetDevice() {
  if (window.DEMO_API || !prefs.pushEndpoint) return;
  await api('POST', '/push/unsubscribe', { endpoint: prefs.pushEndpoint }).catch(() => {});
  prefs.pushOn = false; prefs.pushSync = null; savePrefs();
}
// Número no ícone do app (avisos não lidos)
export function setBadge(n) {
  try { if (n > 0) navigator.setAppBadge?.(n); else navigator.clearAppBadge?.(); } catch {}
}
