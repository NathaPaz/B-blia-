// Telas dos estudos ("Os sinais de Jesus" e "Um ano na Palavra"): capa, lista, leitura do dia, compromisso e certificado.
import { S, esc, prefs, savePrefs, toast, sheet, planName, planDays, planInfo, labelFor, fmtShort, addDays, ICON, download, fail } from '../core.js';
import { GENRES, genreOf } from '../path.js';
import { newNote } from '../notes.js';
import { SINAIS, PARTES, INTRO } from './sinais.js';
import { SEMANAS, REFLEXOES, INTRO_ANO } from './ano.js';
import { cena, simbolo } from './cenas.js';

export const isStudy = kind => kind === 'e-sinais' || kind === 'e-ano';
const parteDe = i => { let a = 0; for (let k = 0; k < PARTES.length; k++) { if (i < a + PARTES[k].n) return { ...PARTES[k], k, pos: i - a + 1, start: a }; a += PARTES[k].n; } };
export const semanaDe = i => Math.min(51, Math.floor(i / 7)); // a última semana tem 8 dias
const ultimoDaSemana = i => (i === 364 || (i % 7 === 6 && i < 363));

/* ---------- cena que se toca ---------- */
function cenaHTML(i, on = false) {
  const s = SINAIS[i];
  return `<figure class="cena-box">
    <button class="cena-btn" data-cena="${i}" aria-pressed="${on}">${cena(i, { on, label: esc(on ? s.depois : s.antes) })}</button>
    <figcaption><span class="cena-leg" aria-live="polite">${esc(on ? s.depois : s.antes)}</span><button class="link-btn small" data-cena-go>${on ? 'Ver o antes' : 'Ver o que aconteceu'}</button></figcaption>
  </figure>`;
}
function bindCena(root) {
  root.querySelectorAll('.cena-box').forEach(box => {
    const b = box.querySelector('[data-cena]'), go = box.querySelector('[data-cena-go]'), leg = box.querySelector('.cena-leg');
    const s = SINAIS[+b.dataset.cena];
    b.onclick = go.onclick = () => {
      const svg = b.querySelector('svg'), on = svg.classList.toggle('on');
      b.setAttribute('aria-pressed', String(on)); svg.setAttribute('aria-label', on ? s.depois : s.antes);
      leg.textContent = on ? s.depois : s.antes; go.textContent = on ? 'Ver o antes' : 'Ver o que aconteceu';
      if (on) navigator.vibrate?.(12);
    };
  });
}

/* ---------- catálogo e tela "novo plano" ---------- */
export function studyCards(list) {
  return `<div class="study-cards">${list.map(p => `<a class="study-card" href="#/novo/${p.id}">
    ${p.id === 'e-sinais' ? cena(28, { on: true, thumb: true }) : simbolo('caminho')}
    <span class="study-txt"><b>${esc(p.title)}</b><span>${esc(p.desc)}</span></span></a>`).join('')}</div>`;
}
export function studyIntro(kind) {
  if (kind === 'e-sinais') return `${cenaHTML(28)}
    ${INTRO.map(p => `<p class="estudo-p">${esc(p)}</p>`).join('')}
    <h2 class="sec">As nove partes</h2><ol class="partes">${PARTES.map(p => `<li><b>${esc(p.t)}</b><span>${esc(p.d)} ${p.n} dias.</span></li>`).join('')}</ol>`;
  return `<div class="faixa-semana">${simbolo('caminho')}</div>${INTRO_ANO.map(p => `<p class="estudo-p">${esc(p)}</p>`).join('')}${conhecaHTML()}`;
}

/* ---------- conheça a sua Bíblia ---------- */
function conhecaHTML() {
  const bks = S.books, caps = bks.reduce((a, b) => a + b.words.length, 0), vs = bks.reduce((a, b) => a + b.verses.reduce((x, y) => x + y, 0), 0);
  const at = bks.filter(b => !b.nt).length, n = x => x.toLocaleString('pt-BR');
  const grade = nt => `<div class="livros">${bks.map((b, i) => (!!b.nt === nt ? `<a href="#/biblia/${b.id}" style="--c:${genreOf(i).color}" title="${esc(b.name)}">${esc(b.abbr)}</a>` : '')).join('')}</div>`;
  return `<details class="conheca"><summary>Conheça a sua Bíblia</summary>
    <p class="estudo-p">A palavra Bíblia vem do grego e quer dizer “livros”. É uma biblioteca: ${bks.length} livros, ${n(caps)} capítulos e, na edição deste app, ${n(vs)} versículos.</p>
    <dl class="fatos">
      <div><dt>1.500 anos</dt><dd>é mais ou menos o tempo entre os primeiros textos e os últimos</dd></div>
      <div><dt>40 autores</dt><dd>aproximadamente: reis, pastores, pescadores, um médico, um cobrador de impostos</dd></div>
      <div><dt>3 línguas</dt><dd>hebraico em quase todo o Antigo Testamento, aramaico em alguns trechos e grego no Novo</dd></div>
      <div><dt>3 continentes</dt><dd>Ásia, África e Europa</dd></div>
    </dl>
    <h3 class="sub">Antigo Testamento, ${at} livros</h3>${grade(false)}
    <h3 class="sub">Novo Testamento, ${bks.length - at} livros</h3>${grade(true)}
    <div class="legend">${GENRES.map(g => `<span><i style="background:${g.color}"></i>${g.name}</span>`).join('')}</div>
  </details>`;
}

/* ---------- compromisso ---------- */
function compromissoHTML(plan) {
  const c = prefs.compromissos?.[plan.id];
  if (c) return `<div class="compromisso assinado"><p>Eu, <b>${esc(c.nome)}</b>, separo um tempo por dia para ouvir Deus na sua Palavra. Se eu falhar um dia, recomeço no outro.</p><span class="muted small">Assinado em ${new Date(c.em).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>`;
  return `<div class="compromisso"><p>Eu separo um tempo por dia para ouvir Deus na sua Palavra. Se eu falhar um dia, recomeço no outro.</p>
    <div class="row"><input type="text" id="cNome" maxlength="60" aria-label="Seu nome" value="${esc(S.me.user.name)}"><button class="btn primary sm" id="cOk">Assinar</button></div></div>`;
}

/* ---------- página do plano ---------- */
export function studyPlanTop(plan, info, show) {
  const fim = info.finished ? `<button class="btn primary" id="certBtn" style="margin-top:14px">Ver meu certificado</button>` : '';
  if (plan.kind === 'e-sinais') return `<div class="faixa-cena">${cena(Math.min(show, 34), { on: !!plan.done[show], thumb: true })}</div>${fim}${compromissoHTML(plan)}
    <details class="conheca"><summary>Sobre este estudo</summary>${INTRO.map(p => `<p class="estudo-p">${esc(p)}</p>`).join('')}</details>`;
  const w = SEMANAS[semanaDe(show)];
  return `<div class="faixa-semana">${simbolo(w[0])}<div><b>Semana ${semanaDe(show) + 1}: ${esc(w[1])}</b><span>${esc(w[2])}</span></div></div>${fim}${compromissoHTML(plan)}${conhecaHTML()}`;
}
const check = (i, done) => `<button class="check" data-toggle="${i}" aria-label="${done ? 'Desmarcar' : 'Marcar'} dia ${i + 1} como lido" aria-pressed="${done}">${ICON.check}</button>`;
export function studyDays(plan, info) {
  if (plan.kind === 'e-sinais') {
    let i = 0;
    return PARTES.map(p => {
      const cards = Array.from({ length: p.n }, () => {
        const k = i++, done = !!plan.done[k];
        return `<li class="day sinal${done ? ' is-done' : ''}${k === info.idx ? ' is-today' : ''}" data-day="${k}">${cena(k, { on: done, thumb: true })}
          <a class="sinal-t" href="#/plano/${plan.id}/dia/${k}"><b>${esc(SINAIS[k].t)}</b><span>Dia ${k + 1}, ${labelFor(S.books, info.days[k])}</span></a>${check(k, done)}</li>`;
      }).join('');
      return `<h2 class="sec">${esc(p.t)}</h2><p class="muted small" style="margin:-6px 0 10px">${esc(p.d)}</p><ul class="sinais">${cards}</ul>`;
    }).join('');
  }
  const atual = semanaDe(info.next === -1 ? info.todayIdx : info.next);
  return `<h2 class="sec">As 52 semanas</h2>` + SEMANAS.map((w, s) => {
    const a = s * 7, b = s === 51 ? 365 : a + 7, dias = Array.from({ length: b - a }, (_, x) => a + x), n = dias.filter(d => plan.done[d]).length;
    return `<details class="semana" ${s === atual ? 'open' : ''}><summary>${simbolo(w[0])}<span class="grow"><b>${s + 1}. ${esc(w[1])}</b><span class="muted small">${n === dias.length ? 'Semana lida' : n ? `${n} de ${dias.length} dias` : `A partir de ${fmtShort(addDays(info.start, a))}`}</span></span></summary>
      <ul class="days">${dias.map(d => { const done = !!plan.done[d]; return `<li class="day${done ? ' is-done' : ''}${d === info.idx ? ' is-today' : ''}${!done && d < info.idx ? ' is-late' : ''}" data-day="${d}"><div class="num"><b>${d + 1}</b>${fmtShort(addDays(info.start, d))}</div><div class="ref">${labelFor(S.books, info.days[d])}</div>${check(d, done)}</li>`; }).join('')}</ul></details>`;
  }).join('');
}
export function bindStudyPlan(plan, root) {
  const ok = root.querySelector('#cOk');
  if (ok) ok.onclick = () => {
    const nome = root.querySelector('#cNome').value.trim();
    if (!nome) return toast('Escreva o seu nome');
    prefs.compromissos = { ...(prefs.compromissos || {}), [plan.id]: { nome, em: Date.now() } }; savePrefs();
    root.querySelector('.compromisso').outerHTML = compromissoHTML(plan); toast('Compromisso assinado');
  };
  const c = root.querySelector('#certBtn'); if (c) c.onclick = () => certificado(plan);
}

/* ---------- leitura do dia ---------- */
export function studyTitle(kind, i) { return kind === 'e-sinais' ? SINAIS[i].t : SEMANAS[semanaDe(i)][1]; }
export function studyThumb(kind, i, on) { return kind === 'e-sinais' ? cena(i, { on, thumb: true }) : simbolo(SEMANAS[semanaDe(i)][0]); }
export function studyBefore(plan, i) {
  if (plan.kind === 'e-sinais') {
    const s = SINAIS[i], p = parteDe(i);
    return `<div class="estudo"><p class="muted small" style="margin:10px 0 0">${esc(p.t)}, ${p.pos} de ${p.n}</p><h1 class="estudo-h">${esc(s.t)}</h1>
      ${cenaHTML(i, !!plan.done[i])}
      <h2 class="estudo-s">O cenário</h2>${s.cen.map(x => `<p class="estudo-p">${esc(x)}</p>`).join('')}
      <h2 class="estudo-s">A passagem</h2></div>`;
  }
  const w = SEMANAS[semanaDe(i)];
  return `<div class="faixa-semana">${simbolo(w[0])}<div><b>Semana ${semanaDe(i) + 1}: ${esc(w[1])}</b><span>${esc(w[2])}</span></div></div>`;
}
export function studyAfter(plan, i) {
  const grupo = plan.communityId ? `<button class="btn secondary" data-nota="grupo">Abrir uma nota do grupo</button>` : '';
  if (plan.kind === 'e-sinais') {
    const s = SINAIS[i];
    return `<div class="estudo"><h2 class="estudo-s">Repare</h2><div class="repare">${s.rep.map(([t, x]) => `<div><b>${esc(t)}</b><p>${esc(x)}</p></div>`).join('')}</div>
      <div class="viver"><h2>Para viver hoje</h2><p>${esc(s.viv)}</p></div>
      <h2 class="estudo-s">Para pensar</h2><p class="pergunta">${esc(s.per)}</p>
      <div class="row"><button class="btn secondary" data-nota="eu">Responder nas minhas notas</button>${grupo}</div>
      <h2 class="estudo-s">Oração</h2><p class="oracao">${esc(s.ora)}</p></div>`;
  }
  const w = SEMANAS[semanaDe(i)];
  return `<div class="estudo"><div class="viver"><h2>Depois de ler</h2><p>${esc(REFLEXOES[i])}</p></div>
    ${ultimoDaSemana(i) ? `<h2 class="estudo-s">O que ficou desta semana</h2><p class="pergunta">${esc(w[3])}</p><div class="row"><button class="btn secondary" data-nota="eu">Escrever nas minhas notas</button>${grupo}</div>` : ''}</div>`;
}
export function bindStudyDay(plan, i, root) {
  bindCena(root);
  root.querySelectorAll('[data-nota]').forEach(b => (b.onclick = () => {
    const com = b.dataset.nota === 'grupo' ? plan.communityId : null;
    const days = planInfo(plan).days[i];
    if (plan.kind === 'e-sinais') {
      const s = SINAIS[i];
      // versículos entram recolhidos, como nas outras notas
      const refs = days.map(([bi, c, a, z]) => `<div data-v="${S.books[bi].id}.${c}.${a || 1}-${z || S.books[bi].verses[c - 1]}"></div>`).join('');
      newNote(com, `<h1>${esc(s.t)}</h1><h3>Os sinais de Jesus, dia ${i + 1}</h3>${refs}<blockquote>${esc(s.per)}</blockquote><div><br></div>`);
    } else {
      const w = SEMANAS[semanaDe(i)];
      newNote(com, `<h1>Semana ${semanaDe(i) + 1}: ${esc(w[1])}</h1><h3>Um ano na Palavra</h3><blockquote>${esc(w[3])}</blockquote><div><br></div>`);
    }
  }));
}

/* ---------- certificado (imagem) ---------- */
export async function certificado(plan) {
  try {
    await Promise.all([document.fonts.load('700 60px Literata'), document.fonts.load('italic 500 40px Literata'), document.fonts.load('500 34px "IBM Plex Sans"')]).catch(() => {});
    const nome = prefs.compromissos?.[plan.id]?.nome || S.me.user.name;
    const fim = new Date(Math.max(...Object.values(plan.done).map(v => (typeof v === 'number' && v > 1e11 ? v : Date.now()))));
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
    const x = cv.getContext('2d');
    x.fillStyle = '#f5f6f1'; x.fillRect(0, 0, 1080, 1350);
    const arte = (plan.kind === 'e-sinais' ? cena(34, { on: true }) : simbolo(plan.kind === 'e-ano' ? 'cidade' : 'caminho')).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="560" ')
      .replace('xMidYMid', 'xMidYMax').replace('</defs>', '</defs><style>.b{opacity:0}</style>');
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(arte); await img.decode();
    x.drawImage(img, 0, 0, 1080, 560);
    x.textAlign = 'center'; x.fillStyle = '#5e6573'; x.font = '500 34px "IBM Plex Sans", sans-serif'; x.fillText('Certificado de conclusão', 540, 660);
    x.fillStyle = '#1d2433'; let fs = 84; do { x.font = `700 ${fs}px Literata, serif`; fs -= 4; } while (x.measureText(nome).width > 920 && fs > 36);
    x.fillText(nome, 540, 780);
    x.strokeStyle = '#d99a1e'; x.lineWidth = 5; x.beginPath(); x.moveTo(420, 826); x.lineTo(660, 826); x.stroke();
    x.font = '500 40px Literata, serif'; x.fillStyle = '#1d2433';
    (plan.kind === 'e-sinais' ? ['concluiu o estudo', '“Os sinais de Jesus”', 'e leu 35 milagres nos Evangelhos.'] : plan.kind === 'e-ano' ? ['leu a Bíblia inteira,', 'de Gênesis a Apocalipse,', 'no plano “Um ano na Palavra”.'] : ['concluiu o plano', `“${planName(plan).length > 38 ? planName(plan).slice(0, 36) + '…' : planName(plan)}”`, `em ${planDays(plan).length} dias de leitura.`]).forEach((l, k) => x.fillText(l, 540, 910 + k * 58));
    x.font = 'italic 500 34px Literata, serif'; x.fillStyle = '#5d6b2e';
    x.fillText(plan.kind === 'e-sinais' ? '“É o Senhor!”' : '“Tua palavra é lâmpada para os meus pés.”', 540, 1130);
    x.font = '500 28px "IBM Plex Sans", sans-serif'; x.fillText(plan.kind === 'e-sinais' ? 'João 21:7' : 'Salmo 119:105', 540, 1178);
    x.fillStyle = '#5e6573'; x.fillText(fim.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }), 540, 1270);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png')), url = URL.createObjectURL(blob);
    const d = sheet(`<p class="sheet-title">${esc(planName(plan))}</p><img src="${url}" alt="Certificado de conclusão de ${esc(nome)}" style="width:100%;border-radius:10px;border:1px solid var(--rule)">
      <div class="row" style="margin-top:14px"><button class="btn primary" id="cvShare">Salvar ou compartilhar</button></div>`, 'tall');
    addEventListener('hashchange', () => d.close(), { once: true }); // o botão voltar do celular fecha o certificado
    d.querySelector('#cvShare').onclick = async () => {
      const file = new File([blob], 'certificado.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* cancelou */ } }
      else download('certificado.png', blob);
    };
  } catch (e) { fail(e); }
}
