// Encontro do grupo: data, quem vai, roteiro por partes, modo de conduzir e presença (só quem lidera vê).
import { S, api, fail, toast, esc, ask, sheet, ICON, toISO, fromISO, addDays, todayDate, dayDiff, getBook, stripTags } from '../core.js';
import { rostos, firstName } from './mural.js';
import { referencias, nomeRef } from '../biblia/busca.js';

const PADRAO = pergunta => [
  { t: 'Chegada', min: 10, ref: '', text: 'Cada um conta uma coisa boa da semana.' },
  { t: 'Louvor', min: 15, ref: '', text: '' },
  { t: 'Palavra', min: 20, ref: '', text: '' },
  { t: 'Conversa', min: 25, ref: '', text: [pergunta, 'O que este texto mostra sobre Deus?', 'O que muda na nossa semana?'].filter(Boolean).join('\n') },
  { t: 'Oração', min: 15, ref: '', text: 'Cada um diz um pedido. Oramos uns pelos outros.' },
  { t: 'Avisos', min: 5, ref: '', text: '' },
];
const quando = (m, curto) => { const d = fromISO(m.day), n = dayDiff(todayDate(), d); return `${n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : d.toLocaleDateString('pt-BR', curto ? { weekday: 'long', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' })}${m.time ? `, às ${m.time.replace(':00', 'h').replace(':', 'h')}` : ''}`; };
const cap = s => s[0].toUpperCase() + s.slice(1);

export function encontroHTML(c, dono) {
  const m = c.meeting;
  if (!m) return dono ? `<button class="marca-enc" data-enc-novo>${ICON.plan}<span><b>Marcar o próximo encontro</b><br>Data, roteiro e quem vai</span>${ICON.chevron}</button>` : '';
  const q = m.going;
  return `<section class="encontro" aria-label="Próximo encontro"><div class="enc-data"><b>${fromISO(m.day).getDate()}</b><span>${fromISO(m.day).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span></div>
    <div class="grow"><h2>${esc(m.theme || 'Encontro do grupo')}</h2><p>${esc(cap(quando(m)))}${m.place ? `<br>${esc(m.place)}` : ''}</p></div>
    <div class="enc-vai" role="group" aria-label="Você vai?"><button data-vai="1" aria-pressed="${m.mine === 1}">Vou</button><button data-vai="0" aria-pressed="${m.mine === 0}">Não vou</button></div>
    <div class="enc-pe">${q.length ? `${rostos(q, 26, 5)}<span>${esc(q.length < 3 ? q.map(x => firstName(x.name)).join(' e ') : `${firstName(q[0].name)}, ${firstName(q[1].name)} e mais ${q.length - 2}`)} ${q.length === 1 ? 'vai' : 'vão'}</span>` : '<span>Ninguém confirmou ainda</span>'}<button class="link-btn" data-enc-ver>Ver roteiro</button></div></section>`;
}
// cliques do cartão; `muda` redesenha o mural com o encontro novo, `recarrega` busca o grupo de novo
export async function cliqueEncontro(e, { c, cid, dono, pergunta, muda, recarrega }) {
  const vai = e.target.closest('[data-vai]');
  if (vai) {
    const v = +vai.dataset.vai, m = c.meeting;
    try { muda(await api('PUT', `/meetings/${m.id}/going`, { going: m.mine === v ? null : !!v })); } catch (x) { fail(x); }
    return true;
  }
  if (e.target.closest('[data-enc-novo]')) { editar(cid, null, pergunta, recarrega); return true; }
  if (e.target.closest('[data-enc-ver]')) { ver(c, cid, c.meeting, dono, pergunta, recarrega); return true; }
  return false;
}
const partesHTML = m => `<ol class="roteiro">${m.steps.map(s => `<li><b>${esc(s.t)}</b>${s.min ? `<span>${s.min} min</span>` : ''}${s.ref ? `<p class="rt-ref">${esc(s.ref)}</p>` : ''}${s.text ? `<p>${esc(s.text).replace(/\n/g, '<br>')}</p>` : ''}</li>`).join('')}</ol>`;
function ver(c, cid, m, dono, pergunta, recarrega) {
  const total = m.steps.reduce((a, s) => a + s.min, 0), passou = dayDiff(todayDate(), fromISO(m.day)) <= 0;
  const d = sheet(`<p class="sheet-title">${esc(m.theme || 'Encontro do grupo')}</p><p class="muted" style="margin:-6px 0 14px">${esc(cap(quando(m)))}${m.place ? `, ${esc(m.place)}` : ''}${total ? `. Cerca de ${total >= 60 ? `${Math.floor(total / 60)}h${total % 60 ? String(total % 60).padStart(2, '0') : ''}` : `${total} min`}` : ''}</p>
    ${dono ? '<button class="btn primary" data-a="conduz">Conduzir o encontro</button>' : ''}${partesHTML(m)}
    <div class="menu">${dono ? `${passou ? `<button data-a="presenca">${ICON.check}Marcar quem veio</button>` : ''}<button data-a="edita">${ICON.pen}Editar</button><button data-a="proximo">${ICON.plan}Marcar outro, uma semana depois</button><button data-a="apaga" class="danger">${ICON.close}Cancelar o encontro</button>` : ''}
      <button data-a="antes">${ICON.note}Encontros anteriores</button></div>`, 'tall');
  d.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    d.close();
    if (a === 'conduz') conduzir(m);
    if (a === 'edita') editar(cid, m, pergunta, recarrega);
    if (a === 'proximo') editar(cid, { ...m, id: null, day: toISO(addDays(fromISO(m.day), 7)), theme: '', steps: m.steps.map(s => ({ ...s, ref: '', text: s.t === 'Palavra' ? '' : s.text })) }, pergunta, recarrega);
    if (a === 'presenca') presenca(c, m);
    if (a === 'antes') anteriores(c, cid, dono);
    if (a === 'apaga' && await ask('Cancelar este encontro? O roteiro e as confirmações somem para todos.', 'Cancelar o encontro', true)) { try { await api('DELETE', `/meetings/${m.id}`); toast('Encontro cancelado'); recarrega(); } catch (x) { fail(x); } }
  });
}
async function anteriores(c, cid, dono) {
  let r; try { r = await api('GET', `/communities/${cid}/meetings?date=${toISO(todayDate())}`); } catch (e) { return fail(e); }
  const d = sheet(`<p class="sheet-title">Encontros</p>${r.next.length + r.past.length ? '' : '<p class="muted">Nenhum encontro ainda.</p>'}<ul class="lista-enc">${[...r.next.slice(1).reverse(), ...r.past].map(m => `<li><button data-m="${m.id}"><b>${esc(m.theme || 'Encontro')}</b><span>${esc(fromISO(m.day).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }))}${m.present?.length ? `, ${m.present.length} ${m.present.length === 1 ? 'presente' : 'presentes'}` : ''}</span></button></li>`).join('')}</ul>`);
  d.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const m = [...r.next, ...r.past].find(x => x.id === b.dataset.m); d.close(); if (dono && r.past.includes(m)) return presenca(c, m); sheet(`<p class="sheet-title">${esc(m.theme || 'Encontro')}</p>${partesHTML(m)}`, 'tall'); });
}
function presenca(c, m) {
  const p = new Set(m.present || []);
  const d = sheet(`<p class="sheet-title">Quem veio</p><p class="muted small" style="margin:-6px 0 10px">Só você vê esta lista. Toque nos nomes.</p>
    <div class="veio">${c.members.map(x => `<button data-u="${x.id}" aria-pressed="${p.has(x.id)}"><i>${ICON.check}</i>${esc(x.name)}</button>`).join('')}</div>`, 'tall');
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
    try { await api('PUT', `/meetings/${m.id}/present`, { user: b.dataset.u, present: on }); on ? p.add(b.dataset.u) : p.delete(b.dataset.u); m.present = [...p]; } catch (x) { b.setAttribute('aria-pressed', !on); fail(x); }
  });
}
function editar(cid, m, pergunta, recarrega) {
  const f = m || { day: toISO(addDays(todayDate(), 7)), time: '20:00', place: '', theme: '', steps: PADRAO(pergunta) };
  const steps = f.steps.map(s => ({ ...s }));
  const parte = (s, i) => `<fieldset data-i="${i}"><div class="pt-l1"><input data-k="t" maxlength="60" value="${esc(s.t)}" aria-label="Nome da parte"><input data-k="min" type="number" inputmode="numeric" min="0" max="240" value="${s.min || ''}" aria-label="Minutos"><span>min</span><button type="button" class="icon-btn" data-sobe ${i ? '' : 'disabled'} aria-label="Subir ${esc(s.t)}">${ICON.down}</button><button type="button" class="icon-btn" data-tira aria-label="Tirar ${esc(s.t)}">${ICON.close}</button></div>
    <input data-k="ref" maxlength="60" value="${esc(s.ref)}" placeholder="Passagem (opcional), como João 15 1-8" aria-label="Passagem"><textarea data-k="text" rows="${Math.min(6, Math.max(2, s.text.split('\n').length + 1))}" maxlength="3000" placeholder="O que fazer, perguntas, quem cuida" aria-label="Detalhes">${esc(s.text)}</textarea></fieldset>`;
  const d = sheet(`<p class="sheet-title">${m?.id ? 'Editar o encontro' : 'Marcar encontro'}</p><form id="encF">
    <div class="row"><label class="enc-c">Dia<input type="date" id="eD" value="${f.day}" required></label><label class="enc-c">Hora<input type="time" id="eH" value="${f.time}"></label></div>
    <label class="enc-c">Tema<input id="eT" maxlength="120" value="${esc(f.theme)}" placeholder="A videira verdadeira"></label><label class="enc-c">Lugar<input id="eL" maxlength="120" value="${esc(f.place)}" placeholder="Casa do Marcos"></label>
    <h3 class="sub">Roteiro</h3><div id="eP" class="enc-partes"></div><button type="button" class="link-btn" data-mais>Acrescentar uma parte</button>
    <div class="row" style="margin-top:16px"><button type="button" class="btn secondary" data-close>Cancelar</button><button class="btn primary">${m?.id ? 'Salvar' : 'Marcar e avisar o grupo'}</button></div></form>`, 'tall');
  const box = d.querySelector('#eP'), pinta = () => { box.innerHTML = steps.map(parte).join(''); };
  pinta();
  box.oninput = e => { const k = e.target.dataset.k; if (k) steps[+e.target.closest('[data-i]').dataset.i][k] = k === 'min' ? Math.min(240, Math.max(0, parseInt(e.target.value) || 0)) : e.target.value; };
  d.addEventListener('click', e => {
    const i = +e.target.closest('[data-i]')?.dataset.i;
    if (e.target.closest('[data-tira]')) { steps.splice(i, 1); pinta(); }
    if (e.target.closest('[data-sobe]') && i) { steps.splice(i - 1, 0, steps.splice(i, 1)[0]); pinta(); }
    if (e.target.closest('[data-mais]') && steps.length < 12) { steps.push({ t: 'Nova parte', min: 10, ref: '', text: '' }); pinta(); box.lastElementChild.querySelector('input').select(); }
  });
  d.querySelector('#encF').onsubmit = async e => {
    e.preventDefault();
    const corpo = { day: d.querySelector('#eD').value, time: d.querySelector('#eH').value, theme: d.querySelector('#eT').value.trim(), place: d.querySelector('#eL').value.trim(), steps };
    if (steps.some(s => !s.t.trim())) return toast('Dê um nome para cada parte');
    try { await (m?.id ? api('PUT', `/meetings/${m.id}`, corpo) : api('POST', `/communities/${cid}/meetings`, corpo)); d.close(); toast(m?.id ? 'Encontro salvo' : 'Encontro marcado'); recarrega(); } catch (x) { fail(x); }
  };
}
/* uma parte por tela, em letra grande, para quem está conduzindo */
function conduzir(m) {
  let i = 0;
  const d = document.createElement('div');
  d.className = 'orar-agora conduz'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Conduzir o encontro');
  const fecha = () => { d.remove(); trava?.release?.().catch(() => {}); removeEventListener('hashchange', fecha); removeEventListener('keydown', tecla); };
  const tecla = e => { if (e.key === 'Escape') fecha(); if (e.key === 'ArrowRight' && i < m.steps.length - 1) { i++; draw(); } if (e.key === 'ArrowLeft' && i) { i--; draw(); } };
  let trava = null; navigator.wakeLock?.request('screen').then(t => { trava = t; }).catch(() => {}); // a tela não apaga durante o encontro
  addEventListener('hashchange', fecha); addEventListener('keydown', tecla);
  const draw = async () => {
    const s = m.steps[i], n = m.steps[i + 1], r = s.ref && referencias(s.ref)[0];
    d.innerHTML = `<header><span>${i + 1} de ${m.steps.length}</span><button class="icon-btn" data-x aria-label="Fechar">${ICON.close}</button></header>
      <div class="cd-corpo"><h2>${esc(s.t)}</h2>${s.min ? `<p class="oa-quando">Cerca de ${s.min} min</p>` : ''}${s.ref ? `<p class="cd-ref">${esc(r?.c ? nomeRef(r) : s.ref)}</p><div class="cd-texto"></div>` : ''}
        ${s.text ? `<ul class="cd-itens">${s.text.split('\n').filter(x => x.trim()).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
      <footer class="cd-pe"><button class="link-btn" data-v ${i ? '' : 'disabled'}>Voltar</button><button class="btn" data-p>${n ? `A seguir: ${esc(n.t)}` : 'Terminar'}</button></footer>`;
    d.scrollTop = 0; d.querySelector('[data-p]').focus({ preventScroll: true });
    if (r?.c) try {
      const eu = i, b = await getBook(r.b.id), vs = b.chapters[r.c - 1], a = r.v || 1, z = r.v ? r.ate || r.v : vs.length;
      if (eu === i) d.querySelector('.cd-texto').innerHTML = vs.slice(a - 1, z).map((t, k) => `<sup>${a + k}</sup>${esc(stripTags(t))}`).join(' ');
    } catch { /* sem o texto: fica a referência */ }
  };
  d.onclick = e => { if (e.target.closest('[data-x]')) return fecha(); if (e.target.closest('[data-v]')) { i--; return draw(); } if (e.target.closest('[data-p]')) { if (i === m.steps.length - 1) return fecha(); i++; draw(); } };
  document.body.append(d); draw();
}
