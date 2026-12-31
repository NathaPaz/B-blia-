// Roteador, entrada (login) e inicialização.
import {
  S, $view, api, fail, toast, esc, setHeader, setTab, setMe, loadSnapshot, enviaFila, reloadMe, getBooks, prefs, savePrefs, toISO, todayDate,
} from './core.js';
import { viewToday, viewNotifications, loadStats, loadUnread, statsGuardadas } from './views-home.js';
import { viewPlans, viewPlan, viewNewConfig, viewDay, goRead } from './views-plans.js';
import { viewBible, viewChapters, viewChapter } from './views-bible.js';
import { viewGroups, viewCommunity, viewNewCommunity, viewInvite } from './views-community.js';
import { viewYou, viewMilestones, viewSettings, viewNotesTab } from './views-you.js';
import { viewNote } from './notes.js';
import { ribbonHTML } from './path.js';
import { shouldGate, viewInstall } from './install.js';
import { syncPush } from './push.js';

const OLD_KEY = 'biblia-planos-v1'; // versão antiga (planos só no aparelho)

/* ---------- entrada ---------- */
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
let loginMode = 'entrar';
async function viewLogin() {
  setHeader(null); setTab('');
  const code = (location.hash.match(/^#\/convite\/(\w+)/) || [])[1];
  if (code) { sessionStorage.setItem('convite', code); loginMode = 'criar'; }
  let invite = null;
  if (code) { try { invite = await api('GET', `/invites/${code}`); } catch {} }
  const criar = loginMode === 'criar';
  $view.innerHTML = `
    <div class="login">
      ${ribbonHTML()}
      <h1>A Bíblia, um pouco por dia.</h1>
      <p class="lede">Escolha um plano, marque o que tocou você, escreva no seu diário e leia junto com seu grupo. A faixa acima são os 66 livros: seu caminho começa nela.</p>
      ${invite ? `<div class="invite-note"><p class="muted" style="margin:0">Você foi convidado para o grupo</p><p class="display" style="font-size:22px;margin:2px 0">${esc(invite.name)}</p><p class="muted small" style="margin:0">Crie sua conta ou entre para participar.</p></div>` : ''}
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected="${!criar}" data-mode="entrar">Entrar</button>
        <button role="tab" aria-selected="${criar}" data-mode="criar">Criar conta</button>
      </div>
      <form id="authForm" class="auth-form" novalidate>
        ${criar ? '<label>Seu nome<input id="aName" autocomplete="name" maxlength="60" required></label>' : ''}
        <label>E-mail<input id="aEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="none" maxlength="200" required></label>
        <label>Senha${criar ? ' <span class="muted small">(pelo menos 8 caracteres)</span>' : ''}
          <span class="pw"><input id="aPass" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" minlength="8" maxlength="200" required><button type="button" class="link-btn small" id="showPw">Mostrar</button></span></label>
        <p class="form-error" id="aErr" role="alert" hidden></p>
        <button class="btn primary" id="aGo">${criar ? 'Criar conta' : 'Entrar'}</button>
      </form>
      ${criar ? '' : '<p class="muted small">Esqueceu a senha? Por enquanto, peça ajuda a quem administra o app.</p>'}
      <p class="small muted">Ao continuar, você concorda com a <a href="privacidade.html" style="text-decoration:underline">política de privacidade</a>.</p>
    </div>`;
  $view.querySelectorAll('[data-mode]').forEach(b => (b.onclick = () => { loginMode = b.dataset.mode; viewLogin(); }));
  const pw = document.getElementById('aPass');
  document.getElementById('showPw').onclick = e => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Esconder' : 'Mostrar'; };
  const err = document.getElementById('aErr');
  document.getElementById('authForm').onsubmit = async e => {
    e.preventDefault();
    const go = document.getElementById('aGo');
    const body = { email: document.getElementById('aEmail').value.trim(), password: pw.value };
    if (criar) body.name = document.getElementById('aName').value.trim();
    if (criar && !body.name) { err.textContent = 'Digite seu nome.'; err.hidden = false; return; }
    go.disabled = true; err.hidden = true;
    try { await api('POST', criar ? '/auth/register' : '/auth/login', body); await afterLogin(); }
    catch (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; }
  };
  document.getElementById(criar ? 'aName' : 'aEmail').focus();
}

/* ---------- dia de uso (perseverança) ---------- */
async function startDay() {
  const today = toISO(todayDate());
  if (prefs.lastActivity !== today + S.me.user.id) {
    try { await api('POST', '/activity', { date: today }); prefs.lastActivity = today + S.me.user.id; savePrefs(); } catch {}
  }
  await enviaFila();
  await Promise.all([loadStats(), loadUnread()]);
  syncPush();
}

/* ---------- rotas ---------- */
let booted = false, foraDoAr = false;
async function boot() {
  await getBooks();
  const pedido = api('GET', '/me'), snap = loadSnapshot();
  // internet lenta: abre com os dados guardados e atualiza quando a resposta chegar
  if (snap && await Promise.race([pedido.then(() => false, () => false), new Promise(ok => setTimeout(ok, 600, true))])) {
    setMe(snap); statsGuardadas(); booted = true;
    pedido.then(async d => {
      if (S.mexeu) await reloadMe(); else setMe(d); // marcou uma leitura enquanto esperava: pede de novo
      await startDay();
      if (/^(#\/?|#\/(planos|grupos|eu|biblia))?$/.test(location.hash) && !document.querySelector('.modal') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) render(true);
    }).catch(() => {}); // sem resposta: segue com o que tem (401 já leva para a entrada)
    return;
  }
  try { setMe(await pedido); await startDay(); }
  catch (e) {
    // só pede para entrar de novo quando o servidor diz que a sessão acabou (401)
    if (e.status !== 401) {
      if (snap) { setMe(snap); toast(e.status === 0 ? 'Sem conexão. Mostrando seus dados salvos' : 'O servidor não respondeu. Mostrando seus dados salvos'); await loadStats(); } else foraDoAr = true;
    }
  }
  booted = true;
}
export async function render(keepScroll) {
  const y = scrollY;
  // Pelo navegador o app não abre: mostra como instalar (prévia em #/instalar)
  if (location.hash === '#/instalar' || shouldGate()) { await getBooks(); viewInstall({ preview: !shouldGate() }); return; }
  if (!booted) await boot();
  $view.onclick = null; $view.onsubmit = null;
  if (!S.me && foraDoAr) {
    foraDoAr = false;
    $view.innerHTML = '<div class="res-vazio"><h2>Não deu para abrir agora</h2><p>Pode ser a sua internet ou o servidor. Sua conta e suas leituras estão guardadas.</p><button class="btn primary" id="tentaDeNovo">Tentar de novo</button></div>';
    document.getElementById('tentaDeNovo').onclick = () => { booted = false; render(); };
    return;
  }
  if (!S.me) { await viewLogin(); return; }
  if (prefs.lastActivity !== toISO(todayDate()) + S.me.user.id) startDay(); // app ficou aberto de um dia para o outro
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
  else if (h === '/eu/notas' || h === '/notas') { if (h === '/notas') return location.replace('#/eu/notas'); await viewNotesTab(); }
  else if ((m = h.match(/^\/nota\/([\w-]+)$/))) await viewNote(m[1]);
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

/* iPhone: as barras presas embaixo (menu, barra do versículo) às vezes "sobem" e ficam no meio da tela
   depois que o teclado fecha ou durante a rolagem. Aqui elas acompanham a área que está de fato visível,
   e o menu some enquanto a pessoa digita (como nos apps do celular). */
(() => {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const typingEl = el => el && (el.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select') || el.isContentEditable);
  const touch = matchMedia('(pointer: coarse)').matches;
  let raf = 0;
  const fix = () => {
    raf = 0;
    if (!vv) return;
    // quanto a parte de baixo da tela visível está abaixo (positivo) ou acima (negativo) da base da página
    const gap = Math.round(vv.offsetTop + vv.height - innerHeight);
    root.style.setProperty('--vvfix', (document.body.classList.contains('typing') ? 0 : gap) + 'px');
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(fix); };
  if (vv) { vv.addEventListener('resize', queue); vv.addEventListener('scroll', queue); }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  if (touch) {
    document.addEventListener('focusin', e => { if (typingEl(e.target)) { document.body.classList.add('typing'); queue(); } });
    document.addEventListener('focusout', () => setTimeout(() => {
      if (typingEl(document.activeElement)) return;
      document.body.classList.remove('typing');
      // faz o iPhone recalcular a tela depois que o teclado fecha
      window.scrollTo(window.scrollX, window.scrollY);
      queue(); setTimeout(queue, 350);
    }, 60));
  }
  fix();
})();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // toque numa notificação com o app já aberto: vai para a tela certa
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.go) location.hash = e.data.go; });
}
