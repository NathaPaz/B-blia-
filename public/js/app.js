// Roteador, entrada (login) e inicialização.
import {
  S, $view, api, fail, toast, esc, setHeader, setTab, setMe, loadSnapshot, getBooks, prefs, savePrefs, toISO, todayDate,
} from './core.js';
import { viewToday, viewNotifications, loadStats, loadUnread } from './views-home.js';
import { viewPlans, viewPlan, viewNewConfig, viewDay, goRead } from './views-plans.js';
import { viewBible, viewChapters, viewChapter } from './views-bible.js';
import { viewGroups, viewCommunity, viewNewCommunity, viewInvite } from './views-community.js';
import { viewYou, viewMilestones, viewSettings } from './views-you.js';
import { ribbonHTML } from './path.js';

const OLD_KEY = 'biblia-planos-v1'; // versão antiga (planos só no aparelho)

/* ---------- entrada ---------- */
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: res, onerror: rej });
    document.head.appendChild(s);
  });
}
async function afterLogin() {
  setMe(await api('GET', '/me'));
  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
    if (old?.plans?.length) {
      const r = await api('POST', '/import', { plans: old.plans });
      S.me.plans = r.plans; setMe(S.me);
      toast('Seus planos deste aparelho foram salvos na sua conta');
    }
    localStorage.removeItem(OLD_KEY);
  } catch {}
  await startDay();
  const pending = sessionStorage.getItem('convite');
  sessionStorage.removeItem('convite');
  const target = pending ? `#/convite/${pending}` : location.hash;
  if (pending && location.hash !== target) location.hash = target;
  else render();
}
async function viewLogin() {
  setHeader(null); setTab('');
  const code = (location.hash.match(/^#\/convite\/(\w+)/) || [])[1];
  if (code) sessionStorage.setItem('convite', code);
  let invite = null;
  if (code) { try { invite = await api('GET', `/invites/${code}`); } catch {} }
  $view.innerHTML = `
    <div class="login">
      ${ribbonHTML()}
      <h1>A Bíblia, um pouco por dia.</h1>
      <p class="lede">Escolha um plano, marque o que tocou você, escreva no seu diário e leia junto com seu grupo. A faixa acima são os 66 livros: seu caminho começa nela.</p>
      ${invite ? `<div class="invite-note"><p class="muted" style="margin:0">Você foi convidado para o grupo</p><p class="display" style="font-size:22px;margin:2px 0">${esc(invite.name)}</p><p class="muted small" style="margin:0">Entre para participar.</p></div>` : ''}
      <div id="gbtn" class="gbtn"></div>
      ${S.config.devLogin ? `<form id="devForm" class="dev-login"><p class="muted small">Modo de teste: entre só com um nome.</p><div class="row"><input id="devName" placeholder="Seu nome" required maxlength="60" aria-label="Seu nome"><button class="btn primary">Entrar</button></div></form>` : ''}
      ${!S.config.googleClientId && !S.config.devLogin ? '<p class="small danger">O login com Google ainda não foi configurado (GOOGLE_CLIENT_ID).</p>' : ''}
      <p class="small muted">Ao entrar, você concorda com a <a href="privacidade.html" style="text-decoration:underline">política de privacidade</a>.</p>
    </div>`;
  if (S.config.googleClientId) {
    try {
      await loadGoogle();
      google.accounts.id.initialize({
        client_id: S.config.googleClientId,
        callback: async r => { try { await api('POST', '/auth/google', { credential: r.credential }); await afterLogin(); } catch (e) { fail(e); } },
      });
      const el = document.getElementById('gbtn');
      if (el) google.accounts.id.renderButton(el, { theme: document.documentElement.dataset.theme === 'light' ? 'outline' : 'filled_black', size: 'large', shape: 'rectangular', text: 'continue_with', locale: 'pt-BR', width: Math.min(320, el.clientWidth || 300) });
    } catch { toast('Não foi possível carregar o login do Google'); }
  }
  const f = document.getElementById('devForm');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    try { await api('POST', '/auth/dev', { name: document.getElementById('devName').value }); await afterLogin(); } catch (err) { fail(err); }
  };
}

/* ---------- dia de uso (perseverança) ---------- */
async function startDay() {
  const today = toISO(todayDate());
  if (prefs.lastActivity !== today) {
    try { await api('POST', '/activity', { date: today }); prefs.lastActivity = today; savePrefs(); } catch {}
  }
  await Promise.all([loadStats(), loadUnread()]);
}

/* ---------- rotas ---------- */
let booted = false;
async function boot() {
  await getBooks();
  try { S.config = await api('GET', '/config'); } catch {}
  try { setMe(await api('GET', '/me')); await startDay(); }
  catch (e) {
    if (e.status === 0) { const snap = loadSnapshot(); if (snap) { setMe(snap); toast('Sem conexão — mostrando seus dados salvos'); } }
  }
  booted = true;
}
export async function render(keepScroll) {
  const y = scrollY;
  if (!booted) await boot();
  $view.onclick = null; $view.onsubmit = null;
  if (!S.me) { await viewLogin(); return; }
  if (prefs.lastActivity !== toISO(todayDate())) startDay(); // app ficou aberto de um dia para o outro
  const h = location.hash.replace(/^#/, '') || '/';
  let m, keep = false;
  if (h === '/') await viewToday();
  else if (h === '/ler') return goRead();
  else if (h === '/notificacoes') await viewNotifications();
  else if (h === '/planos') viewPlans();
  else if ((m = h.match(/^\/novo\/([\w-]+)$/))) viewNewConfig(m[1]);
  else if ((m = h.match(/^\/plano\/([\w-]+)\/dia\/(\d+)$/))) await viewDay(m[1], +m[2]);
  else if ((m = h.match(/^\/plano\/([\w-]+)$/))) viewPlan(m[1]);
  else if (h === '/biblia' || h === '/biblia/livros' || h === '/descubra') viewBible();
  else if ((m = h.match(/^\/biblia\/(\w+)$/))) viewChapters(m[1]);
  else if ((m = h.match(/^\/biblia\/(\w+)\/(\d+)(?:\/(\d+))?$/))) keep = await viewChapter(m[1], +m[2], m[3] && +m[3]);
  else if (h === '/grupos' || h === '/feed' || h === '/comunidades') { if (h !== '/grupos') return location.replace('#/grupos'); await viewGroups(); }
  else if (h === '/comunidades/nova') viewNewCommunity();
  else if ((m = h.match(/^\/comunidade\/([\w-]+)$/))) await viewCommunity(m[1]);
  else if ((m = h.match(/^\/convite\/(\w+)$/))) await viewInvite(m[1]);
  else if (h === '/eu') await viewYou();
  else if (h === '/eu/marcos') await viewMilestones();
  else if (h === '/eu/ajustes') await viewSettings();
  else if (h.startsWith('/voce') || h === '/perfil' || h === '/ajustes') return location.replace('#/eu');
  else if (h === '/novo') return location.replace('#/planos');
  else { location.replace('#/'); return; }
  if (!keep) scrollTo(0, keepScroll ? y : 0);
}
S.render = render;
addEventListener('hashchange', () => render());
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
