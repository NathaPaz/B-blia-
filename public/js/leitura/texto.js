// Painel "Texto": fundo, tamanho, espaço, letra e números, com uma amostra que muda na hora.
import { prefs, savePrefs, applyTheme, sheet, verseText, esc } from '../core.js';

export const FUNDOS = { linho: ['Linho', 'light'], sepia: ['Sépia', 'light'], noite: ['Noite', 'dark'], preto: ['Preto', 'dark'], auto: ['Automático', 'auto'] };
export const fundoAtual = () => (prefs.theme === 'auto' ? 'auto' : prefs.theme === 'dark' ? (prefs.night || 'noite') : (prefs.paper || 'linho'));
export function mudaFundo(k) {
  prefs.theme = FUNDOS[k][1];
  if (k === 'linho' || k === 'sepia') prefs.paper = k;
  if (k === 'noite' || k === 'preto') prefs.night = k;
  savePrefs(); applyTheme();
}
export const fundosHTML = () => `<div class="fundos" role="radiogroup" aria-label="Fundo">${Object.entries(FUNDOS).map(([k, [n]]) => `<button role="radio" data-fundo="${k}" aria-checked="${fundoAtual() === k}"><i class="f-${k}">Aa</i>${n}</button>`).join('')}</div>`;
export function openTextPanel() {
  const seg = (id, nome, atual, op) => `<div class="field"><span>${nome}</span><div class="seg-mini">${op.map(([v, l]) => `<button data-op="${id}" data-v="${v}" aria-pressed="${String(atual) === String(v)}">${l}</button>`).join('')}</div></div>`;
  const chave = (id, nome, on) => `<label class="field"><span>${nome}</span><input type="checkbox" class="chave" data-ch="${id}" ${on ? 'checked' : ''}></label>`;
  const d = sheet(`<p class="sheet-title">Texto</p>
    <div class="reader amostra"><p><span class="v"><sup>1</sup><span id="am1"></span></span> <span class="v"><sup>2</sup><span id="am2"></span></span></p></div>
    ${fundosHTML()}
    <div class="field"><span>Tamanho</span><div class="stepper"><button data-f="-1" aria-label="Diminuir a letra">A−</button><b id="fsz">${prefs.fontSize}</b><button data-f="1" aria-label="Aumentar a letra">A+</button></div></div>
    ${seg('lines', 'Espaço entre linhas', prefs.lines || 1.8, [[1.55, 'Menor'], [1.8, 'Médio'], [2.1, 'Maior']])}
    ${seg('font', 'Letra', prefs.font || 'serif', [['serif', 'Com serifa'], ['sans', 'Sem serifa']])}
    ${chave('nums', 'Números dos versículos', prefs.nums !== false)}
    ${chave('titulos', 'Títulos dos trechos', prefs.titulos !== false)}
    ${chave('linha', 'Um versículo por linha', prefs.linha)}`, 'painel-texto');
  verseText('PSA', 23, 1).then(t => { d.querySelector('#am1').textContent = t; return verseText('PSA', 23, 2); }).then(t => { d.querySelector('#am2').textContent = t; }).catch(() => { d.querySelector('#am1').textContent = esc('O SENHOR é meu pastor.'); });
  d.addEventListener('click', e => {
    const f = e.target.closest('[data-f]'), o = e.target.closest('[data-op]'), u = e.target.closest('[data-fundo]');
    if (f) { prefs.fontSize = Math.min(30, Math.max(14, prefs.fontSize + +f.dataset.f)); d.querySelector('#fsz').textContent = prefs.fontSize; }
    if (o) { prefs[o.dataset.op] = o.dataset.op === 'lines' ? +o.dataset.v : o.dataset.v; d.querySelectorAll(`[data-op="${o.dataset.op}"]`).forEach(b => b.setAttribute('aria-pressed', b === o)); }
    if (u) { mudaFundo(u.dataset.fundo); d.querySelectorAll('[data-fundo]').forEach(b => b.setAttribute('aria-checked', b === u)); }
    if (f || o) { savePrefs(); applyTheme(); }
  });
  d.addEventListener('change', e => { const c = e.target.closest('[data-ch]'); if (c) { prefs[c.dataset.ch] = c.checked; savePrefs(); applyTheme(); } });
}
