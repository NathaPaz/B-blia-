// Portão de instalação: pelo navegador o app não abre; a pessoa recebe as instruções
// para instalar no aparelho dela (iPhone/iPad, Android ou computador).
import { esc, setHeader, setTab, $view } from './core.js';
import { ribbonHTML } from './path.js';

// Android/Chrome: guarda o pedido de instalação para usar no botão "Instalar o app"
let installEvent = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvent = e;
  document.getElementById('installBtn')?.removeAttribute('hidden');
});
addEventListener('appinstalled', () => {
  installEvent = null;
  const box = document.getElementById('installDone');
  if (box) { box.hidden = false; document.getElementById('installSteps')?.setAttribute('hidden', ''); }
});

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches ||
  matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;

// Exceções: prévia de demonstração e testes no computador (localhost)
// Celular e tablet: só pelo app instalado. Computador: usa direto no site.
export function shouldGate() {
  if (isStandalone()) return false;
  if (window.DEMO_API) return false;
  if (detectDevice().os === 'desktop') return false;
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return false;
  return true;
}

export function detectDevice() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|TikTok|Snapchat|Twitter|LinkedInApp|GSA\//.test(ua) || (android && /; wv\)/.test(ua));
  let browser = 'outro';
  if (ios) browser = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS/.test(ua) ? 'edge' : 'safari';
  else if (android) browser = /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox/.test(ua) ? 'firefox' : /EdgA/.test(ua) ? 'edge' : 'chrome';
  return { os: ios ? 'ios' : android ? 'android' : 'desktop', browser, inApp, ipad: /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) };
}

/* ---------- ícones das instruções (desenhos simples dos botões do sistema) ---------- */
const I = {
  shareIOS: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 3.5v11M8 7.5l4-4 4 4M7 10.5H5.5v10h13v-10H17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  addHome: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 8.5v7M8.5 12h7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  dots: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="5.5" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="18.5" r="1.8" fill="currentColor"/></svg>',
  lines: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4.5 7h15M4.5 12h15M4.5 17h15" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  install: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 4v10M8 10.5l4 4 4-4M5 16.5v2a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  compass: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15.5 8.5l-2 5-5 2 2-5z" fill="currentColor"/></svg>',
};
const key = (icon, label) => `<span class="key">${icon}<span>${label}</span></span>`;
const steps = list => `<ol class="install-steps">${list.map(s => `<li>${s}</li>`).join('')}</ol>`;

function iosSteps(d) {
  const where = d.browser === 'safari'
    ? (d.ipad ? 'no alto da tela, ao lado do endereço' : 'na barra de baixo do Safari')
    : 'na barra de endereço, no alto (ou no menu do navegador)';
  const out = [];
  if (d.inApp) out.push(`Você abriu o link dentro de outro app. Toque em ${key(I.dots, 'Menu')} ou ${key(I.compass, 'Abrir no Safari')} para abrir no <b>Safari</b>.`);
  out.push(`Toque no botão ${key(I.shareIOS, 'Compartilhar')} ${where}.`);
  out.push(`Role a lista para baixo e toque em ${key(I.addHome, 'Adicionar à Tela de Início')}.`);
  out.push('Toque em <b>Adicionar</b>, no canto de cima.');
  out.push('Feche o navegador e abra o app <b>Bíblia</b> pelo ícone na sua tela de início.');
  return steps(out) + (d.browser !== 'safari' && !d.inApp
    ? '<p class="muted small">Não achou a opção? Ela existe no iPhone a partir do iOS 16.4. Se não aparecer, abra este endereço no <b>Safari</b> e repita os passos.</p>' : '');
}
function androidSteps(d) {
  const out = [];
  if (d.inApp) out.push(`Você abriu o link dentro de outro app. Toque em ${key(I.dots, 'Menu')} e escolha <b>Abrir no Chrome</b> (ou "Abrir no navegador").`);
  if (d.browser === 'samsung') {
    out.push(`Toque no menu ${key(I.lines, 'Menu')}, embaixo à direita.`);
    out.push(`Toque em <b>Adicionar página a</b> e depois em ${key(I.addHome, 'Tela inicial')}.`);
  } else if (d.browser === 'firefox') {
    out.push(`Toque no menu ${key(I.dots, 'Menu')}.`);
    out.push(`Toque em ${key(I.install, 'Instalar')}.`);
  } else {
    out.push(`Toque no menu ${key(I.dots, 'Menu')}, no canto de cima à direita.`);
    out.push(`Toque em ${key(I.install, 'Instalar app')}. Em alguns aparelhos o nome é "Adicionar à tela inicial".`);
  }
  out.push('Confirme em <b>Instalar</b>.');
  out.push('Abra o app <b>Bíblia</b> pelo ícone na tela inicial ou na lista de apps.');
  return steps(out);
}

export function viewInstall({ preview = false } = {}) {
  setHeader(null); setTab('');
  document.querySelector('.tabbar').hidden = true;
  const d = detectDevice();
  const invite = (location.hash.match(/^#\/convite\/(\w+)/) || [])[1];
  const url = location.origin + location.pathname;
  const tabs = [['ios', 'iPhone e iPad'], ['android', 'Android']];
  let shown = d.os === 'desktop' ? 'desktop' : d.os;
  const draw = () => {
    const body = shown === 'ios' ? iosSteps(d.os === 'ios' ? d : { browser: 'safari' })
      : shown === 'android' ? androidSteps(d.os === 'android' ? d : { browser: 'chrome' })
      : `<p class="lede">No computador você usa aqui mesmo, pelo site. Para ter no celular, aponte a câmera dele para o código abaixo ou digite o endereço no navegador:</p>
         <div class="qr" id="qr" aria-label="Código QR com o endereço do app"></div>
         <p class="addr">${esc(url.replace(/^https?:\/\//, ''))}</p>`;
    $view.innerHTML = `
      <div class="install">
        ${ribbonHTML()}
        ${preview && shown !== 'desktop' ? '<p class="muted small" style="margin:14px 0 0">Prévia da tela que aparece para quem abre o site pelo navegador do celular.</p>' : ''}
        ${shown === 'desktop' ? `<p style="margin:14px 0 0"><a class="link-btn" href="#/eu/ajustes">‹ Voltar</a></p><h1>Leve o app para o celular</h1>` : `<h1>Instale o app Bíblia</h1>
        <p class="lede">O app funciona instalado no seu aparelho: abre direto da tela de início, em tela cheia, e guarda sua leitura. Leva menos de um minuto.</p>`}
        ${invite ? `<div class="invite-note"><p style="margin:0">Você recebeu um convite para um grupo. Depois de instalar, crie sua conta e entre em <b>Grupos → Entrar com código</b> usando:</p><p class="invite-code" style="font-size:30px;margin:6px 0 0">${esc(invite.toUpperCase())}</p></div>` : ''}
        ${shown !== 'desktop' ? `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-os="${k}" aria-selected="${shown === k}">${l}${d.os === k ? ' <span class="badge">seu aparelho</span>' : ''}</button>`).join('')}</div>` : ''}
        <div id="installSteps">
          ${shown === 'android' && d.os === 'android' && !d.inApp ? `<button class="btn primary" id="installBtn" ${installEvent ? '' : 'hidden'}>${I.install} Instalar o app</button>
            <p class="muted small" id="orSteps">${installEvent ? 'Ou faça pelo menu do navegador:' : 'Siga os passos:'}</p>` : ''}
          ${body}
        </div>
        <div id="installDone" class="done-box" hidden><p class="display" style="font-size:22px;margin:0 0 6px">Pronto, o app foi instalado.</p><p class="muted" style="margin:0">Feche esta página e abra o <b>Bíblia</b> pela tela inicial.</p></div>
        ${shown === 'desktop' ? `<p class="muted small">Também dá para abrir as instruções de um aparelho específico: <button class="link-btn small" data-os="ios">iPhone e iPad</button> ou <button class="link-btn small" data-os="android">Android</button>.</p>` : ''}
      </div>`;
    $view.querySelectorAll('[data-os]').forEach(b => (b.onclick = () => { shown = b.dataset.os; draw(); }));
    const btn = document.getElementById('installBtn');
    if (btn) btn.onclick = async () => {
      if (!installEvent) return;
      installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === 'accepted') { installEvent = null; document.getElementById('installDone').hidden = false; document.getElementById('installSteps').hidden = true; }
    };
    if (shown === 'desktop') drawQR(url);
  };
  draw();
}

// QR code com a biblioteca qrcode-generator (MIT, em js/vendor), carregada só no computador
function drawQR(text) {
  const box = document.getElementById('qr');
  const render = () => {
    try {
      const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch { box.remove(); }
  };
  if (window.qrcode) return render();
  const s = Object.assign(document.createElement('script'), { src: 'js/vendor/qrcode.js', onload: render, onerror: () => box.remove() });
  document.head.appendChild(s);
}
