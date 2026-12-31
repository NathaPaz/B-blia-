// Conta: entrar, criar, recuperar a senha com o código guardado, consentimento, meus dados e exclusão.
import {
  S, $view, api, fail, toast, esc, ask, sheet, setHeader, setTab, prefs, savePrefs, persist, ICON, download, clearSnapshot,
  planInfo, planName, planDays, labelFor, verseRef, appUrl,
} from './core.js';
import { ribbonHTML } from './path.js';
import { shareOrCopy } from './core.js';
import { forgetDevice } from './push.js';

let modo = '';
const senhaCampo = (id, rotulo, novo) => `<label>${rotulo}${novo ? ' <span class="muted small">(pelo menos 8 caracteres)</span>' : ''}
  <span class="pw"><input id="${id}" type="password" autocomplete="${novo ? 'new-password' : 'current-password'}" minlength="8" maxlength="200" required><button type="button" class="link-btn small" data-ver="${id}">Mostrar</button></span></label>`;
const ligaVer = raiz => raiz.querySelectorAll('[data-ver]').forEach(b => { b.onclick = () => { const i = raiz.querySelector('#' + b.dataset.ver), m = i.type === 'password'; i.type = m ? 'text' : 'password'; b.textContent = m ? 'Esconder' : 'Mostrar'; }; });

export async function viewLogin(depois) {
  setHeader(null); setTab('');
  const code = (location.hash.match(/^#\/convite\/(\w+)/) || [])[1];
  if (code) { sessionStorage.setItem('convite', code); modo ||= 'criar'; }
  modo ||= prefs.jaEntrou || window.DEMO_API ? 'entrar' : 'criar';
  let invite = null;
  if (code) { try { invite = await api('GET', `/invites/${code}`); } catch {} }
  const criar = modo === 'criar', rec = modo === 'recuperar';
  $view.innerHTML = `
    <div class="login">
      ${ribbonHTML()}
      <h1>${rec ? 'Recuperar a conta' : 'A Bíblia, um pouco por dia.'}</h1>
      ${rec ? '<p class="lede">Use o código que você guardou quando criou a conta. Ele tem 12 letras e números, em três grupos.</p>'
    : invite ? `<div class="invite-note"><p class="muted" style="margin:0">Você foi convidado para o grupo</p><p class="display" style="font-size:22px;margin:2px 0">${esc(invite.name)}</p><p class="muted small" style="margin:0">Crie sua conta ou entre para participar.</p></div>`
    : '<p class="lede">Escolha um plano, marque o que tocou você e leia junto com seu grupo. Cada cor da faixa é uma parte da Bíblia.</p>'}
      ${rec ? '' : `<div class="tabs" role="tablist"><button role="tab" aria-selected="${criar}" data-modo="criar">Criar conta</button><button role="tab" aria-selected="${!criar}" data-modo="entrar">Já tenho conta</button></div>`}
      <form id="authForm" class="auth-form" novalidate>
        ${criar ? '<label>Seu nome<input id="aName" autocomplete="name" maxlength="60" required></label>' : ''}
        <label>E-mail<input id="aEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="none" maxlength="200" required></label>
        ${rec ? '<label>Código guardado<input id="aCode" class="code-input" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="20" placeholder="ABCD-2345-WXYZ" required></label>' : ''}
        ${senhaCampo('aPass', rec ? 'Senha nova' : 'Senha', criar || rec)}
        ${criar ? '<label class="aceite"><input type="checkbox" id="aOk"><span>Concordo que o app guarde meus dados, inclusive os que mostram a minha fé (leituras, anotações e pedidos de oração), como explica a <a href="privacidade.html" target="_blank">política de privacidade</a>.</span></label>' : ''}
        <p class="form-error" id="aErr" role="alert" hidden></p>
        <button class="btn primary" id="aGo">${criar ? 'Criar conta' : rec ? 'Trocar a senha e entrar' : 'Entrar'}</button>
      </form>
      ${rec ? '<button class="link-btn" data-modo="entrar">Voltar para a entrada</button>' : criar ? '' : '<button class="link-btn" data-modo="recuperar">Esqueci a senha</button>'}
      ${window.DEMO_API ? '<p class="small demo-dica">Demonstração: entre com <b>nathan@exemplo.com</b> e a senha <b>biblia123</b>.</p>' : ''}
    </div>`;
  $view.querySelectorAll('[data-modo]').forEach(b => (b.onclick = () => { const e = document.getElementById('aEmail').value; modo = b.dataset.modo; viewLogin(depois).then(() => { document.getElementById('aEmail').value = e; }); }));
  ligaVer($view);
  const el = id => document.getElementById(id), err = el('aErr'), erro = t => { err.textContent = t; err.hidden = false; };
  el('authForm').onsubmit = async e => {
    e.preventDefault();
    const go = el('aGo'), body = { email: el('aEmail').value.trim(), password: el('aPass').value };
    if (criar) { body.name = el('aName').value.trim(); body.consent = el('aOk').checked; }
    if (criar && !body.name) return erro('Digite seu nome.');
    if (criar && !body.consent) return erro('Para criar a conta, marque que você concorda com a política de privacidade.');
    if (rec) body.code = el('aCode').value;
    go.disabled = true; err.hidden = true;
    try {
      const r = await api('POST', criar ? '/auth/register' : rec ? '/auth/recover' : '/auth/login', body);
      prefs.jaEntrou = true; savePrefs(); modo = 'entrar';
      if (r.recoveryCode) telaCodigo(r.recoveryCode, rec, depois); else await depois();
    } catch (x) { erro(x.message); go.disabled = false; }
  };
}

/* ---------- código para recuperar a conta ---------- */
const codigoHTML = c => `<div class="invite-box"><p class="muted" style="margin:0">Seu código</p><p class="invite-code cod-rec">${esc(c)}</p></div>
  <div class="row" style="margin-top:12px"><button class="btn secondary" data-cod="copia">Copiar</button><button class="btn secondary" data-cod="envia">Enviar para mim</button></div>`;
const ligaCodigo = (raiz, c) => raiz.addEventListener('click', async e => {
  const k = e.target.closest('[data-cod]')?.dataset.cod; if (!k) return;
  if (k === 'envia') return shareOrCopy(`Meu código para recuperar a conta do app da Bíblia: ${c}. Guarde e não mostre a ninguém.`);
  try { await navigator.clipboard.writeText(c); toast('Código copiado'); } catch { toast('Não deu para copiar. Anote num papel.'); }
});
function telaCodigo(c, trocou, depois) {
  $view.innerHTML = `<div class="login guarda-cod"><h1>${trocou ? 'Senha trocada' : 'Sua conta está pronta'}</h1>
    <p class="lede">${trocou ? 'O código antigo deixou de valer. Este é o novo.' : 'Guarde este código. Se esquecer a senha, é com ele que você volta a entrar.'}</p>
    ${codigoHTML(c)}<p class="muted small" style="margin:14px 0 18px">Mande para você mesmo no WhatsApp, tire um print ou anote num papel. Ele não aparece de novo, mas dá para criar outro em Ajustes.</p>
    <button class="btn primary" id="guardei">Já guardei, continuar</button></div>`;
  ligaCodigo($view.firstElementChild, c);
  document.getElementById('guardei').onclick = () => depois();
  scrollTo(0, 0);
}
export function novoCodigoSheet() {
  const d = sheet(`<p class="sheet-title">Código para recuperar a conta</p><p class="muted">Se você esquecer a senha, entra de novo com este código. Criar um novo faz o antigo deixar de valer.</p>
    <form class="auth-form" id="codF">${senhaCampo('codS', 'Confirme a sua senha', false)}<p class="form-error" id="codE" role="alert" hidden></p>
    <div class="row"><button type="button" class="btn secondary" data-close>Agora não</button><button class="btn primary">Criar o código</button></div></form>`);
  ligaVer(d);
  d.querySelector('#codF').onsubmit = async e => {
    e.preventDefault();
    try {
      const { recoveryCode } = await api('POST', '/me/recovery', { password: d.querySelector('#codS').value });
      S.me.user.recovery = true; persist();
      d.querySelector('.sheet').innerHTML = `<div class="grabber"></div><p class="sheet-title">Guarde este código</p>${codigoHTML(recoveryCode)}<p class="muted small" style="margin:14px 0">Mande para você mesmo, tire um print ou anote num papel. Não mostre a ninguém.</p><button class="btn primary" data-close>Já guardei</button>`;
      ligaCodigo(d, recoveryCode); d.onclose = () => S.render(true);
    } catch (x) { const p = d.querySelector('#codE'); p.textContent = x.message; p.hidden = false; }
  };
}

/* ---------- consentimento de quem já tinha conta ---------- */
let perguntou = false;
export function pedeConsentimento() {
  if (perguntou || S.me?.user.consent !== false || document.querySelector('.modal')) return;
  perguntou = true;
  const d = sheet(`<p class="sheet-title">Antes de continuar</p>
    <p>Atualizamos a <a href="privacidade.html" target="_blank" style="text-decoration:underline">política de privacidade</a>. Este app guarda dados que mostram a sua fé: leituras, versículos marcados, anotações e pedidos de oração. Eles servem só para o app funcionar para você e para os seus grupos.</p>
    <p class="muted small">Você pode ver, baixar ou apagar tudo em Eu, Ajustes, Meus dados.</p>
    <button class="btn primary" data-ok>Concordo</button><a class="btn secondary" style="margin-top:8px" href="#/eu/dados" data-close>Ver meus dados primeiro</a>`);
  d.querySelector('[data-ok]').onclick = async () => { try { await api('POST', '/me/consent'); S.me.user.consent = true; persist(); d.close(); } catch (e) { fail(e); } };
}

/* ---------- meus dados ---------- */
export function viewDados() {
  setHeader('Meus dados', '#/eu/ajustes'); setTab('you');
  const m = S.me, li = (n, um, mais, quem) => `<li><b>${n.toLocaleString('pt-BR')}</b><span>${n === 1 ? um : mais}<br><span class="muted small">${quem}</span></span></li>`;
  $view.innerHTML = `<h1 class="page-title">Meus dados</h1><p class="page-sub">O que o app guarda sobre você e o que dá para fazer com isso.</p>
    <ul class="dados">
      ${li(m.plans.length, 'plano de leitura, com os dias lidos', 'planos de leitura, com os dias lidos', 'Só você vê. Nos planos em grupo, o grupo vê os dias lidos.')}
      ${li(m.verses.length, 'versículo marcado', 'versículos marcados', 'Só você vê.')}
      ${li(m.notes.length, 'anotação no diário', 'anotações no diário', 'Só você vê.')}
      ${li((m.memory || []).length, 'versículo para memorizar', 'versículos para memorizar', 'Só você vê.')}
    </ul>
    <p>Também ficam guardados seu nome, seu e-mail, suas notas, o que você publica nos grupos e os dias em que abriu o app. O arquivo abaixo traz tudo.</p>
    <button class="btn primary" id="baixa">Baixar meus dados</button>
    <h2 class="sec">Consentimento</h2>
    <p>${m.user.consent === false ? 'Você ainda não aceitou a política de privacidade atual.' : 'Você aceitou a <a href="privacidade.html" style="text-decoration:underline">política de privacidade</a>.'} Para voltar atrás, exclua a conta: sem esses dados, o app não tem como funcionar para você.</p>
    ${m.user.consent === false ? '<button class="btn secondary" id="aceita">Concordo com a política</button>' : ''}
    <button class="btn secondary danger" id="exclui" style="margin-top:10px">Excluir minha conta</button>`;
  document.getElementById('baixa').onclick = async e => { e.target.disabled = true; try { baixa(await api('GET', '/me/export')); } catch (x) { fail(x); } e.target.disabled = false; };
  document.getElementById('exclui').onclick = excluiConta;
  const a = document.getElementById('aceita'); if (a) a.onclick = async () => { try { await api('POST', '/me/consent'); m.user.consent = true; persist(); viewDados(); toast('Obrigado'); } catch (x) { fail(x); } };
}
function baixa(x) {
  const dt = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), r = (a, b) => { const l = []; for (let v = a; v <= (b || a); v++) l.push(v); return l; };
  const ref = v => (v.book || v.verse_book ? verseRef(v.book || v.verse_book, v.chapter || v.verse_chapter, r(v.verse || v.verse_from, v.verse_to)) : '');
  const bloco = (t, l) => (l.length ? `<h2>${t} (${l.length})</h2><ul>${l.map(i => `<li>${i}</li>`).join('')}</ul>` : '');
  const planos = S.me.plans.map(p => { const f = planInfo(p); return `<b>${esc(planName(p))}</b>, começou em ${f.start.toLocaleDateString('pt-BR')}, ${f.doneCount} de ${f.days.length} dias lidos<ul>${Object.keys(p.done).map(d => `<li>Dia ${+d + 1}: ${esc(labelFor(S.books, planDays(p)[d] || [], true))}${p.done[d] > 1 ? `, em ${dt(p.done[d])}` : ''}</li>`).join('')}</ul>`; });
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meus dados no app da Bíblia</title>
    <style>body{font:17px/1.55 Georgia,serif;max-width:720px;margin:24px auto;padding:0 18px;color:#1d2433}h2{margin-top:36px}li{margin:6px 0}</style>
    <h1>Meus dados</h1><p>${esc(x.user.name)}, ${esc(x.user.email)}. Conta criada em ${dt(x.user.created_at)}.${x.user.consent_at ? ` Política de privacidade (${esc(x.user.consent_version)}) aceita em ${dt(x.user.consent_at)}.` : ''} Arquivo gerado em ${dt(Date.now())}.</p>
    ${bloco('Planos', planos)}
    ${bloco('Versículos marcados', x.verses.map(v => `${esc(ref(v))}, em ${dt(v.created_at)}`))}
    ${bloco('Diário', x.notes.map(n => `<b>${esc(ref(n))}</b>, ${dt(n.created_at)}<br>${esc(n.text)}`))}
    ${bloco('Notas', x.docs.map(d => `<b>${esc(d.title || 'Sem título')}</b>${d.group_name ? ` (grupo ${esc(d.group_name)})` : ''}, ${dt(d.updated_at)}${d.body}`))}
    ${bloco('Versículos para memorizar', x.memory.map(v => esc(ref(v))))}
    ${bloco('Grupos', x.groups.map(g => `${esc(g.name)}, desde ${dt(g.joined_at)}${g.role === 'owner' ? ', você lidera' : ''}`))}
    ${bloco('Publicações', x.posts.map(p => `<b>${esc(p.group_name)}</b>, ${dt(p.created_at)}${p.private ? ' (reservado)' : ''}<br>${esc(p.text || '')} ${esc(ref(p))}`))}
    ${bloco('Comentários', x.comments.map(c => `${dt(c.created_at)}: ${esc(c.text)}`))}
    ${bloco('Encontros', x.meetings.map(m => `${esc(m.day)} ${esc(m.theme || '')}${m.going === 1 ? ', disse que ia' : m.going === 0 ? ', disse que não ia' : ''}${m.present ? ', presença marcada' : ''}`))}
    ${bloco('Dias em que abriu o app', x.days.map(d => esc(d.split('-').reverse().join('/'))))}
    <h2>Outros</h2><p>${x.reactions.length} reações, ${x.prayers.length} pedidos em que marcou “Vou orar”, ${x.devices.length} aparelhos com notificação.${x.settings[0] ? ` Lembrete às ${esc(x.settings[0].reminder)}.` : ''}</p></html>`;
  download('meus-dados-biblia.html', html, 'text/html');
  toast('Arquivo pronto');
}
export async function excluiConta() {
  let g = [];
  try { g = (await api('GET', '/communities')).filter(c => c.role === 'owner' && c.member_count > 1); } catch (e) { return fail(e); }
  if (g.length) return sheet(`<p class="sheet-title">Quem vai cuidar do grupo?</p>
    <p>Você lidera ${g.length === 1 ? 'um grupo' : `${g.length} grupos`} com outras pessoas. Antes de excluir a conta, passe a liderança para alguém que aceite, ou exclua o grupo.</p>
    <div class="menu">${g.map(c => `<a href="#/comunidade/${c.id}/lider" data-close>${ICON.people}Resolver ${esc(c.name)}</a>`).join('')}</div>`);
  if (!await ask('Excluir sua conta? Planos, marcações, anotações, notas, publicações e comentários são apagados para sempre. As notas que você criou nos grupos também somem.', 'Excluir minha conta', true)) return;
  try { await api('DELETE', '/me'); await forgetDevice().catch(() => {}); S.me = null; S.stats = null; clearSnapshot(); toast('Conta excluída'); location.hash = '#/'; S.render(); } catch (e) { fail(e); }
}
