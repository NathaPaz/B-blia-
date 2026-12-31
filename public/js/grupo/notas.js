// Notas do grupo: cartões com tipo, versículos, tarefas e quem editou; modelos para começar.
import { S, api, fail, toast, esc, sheet, avatar, timeAgo, bookIdx, ICON } from '../core.js';
import { newNote } from '../notes.js';
import { GI, firstName } from './mural.js';

const ic = d => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const L = '<div><br></div>';
const tarefas = l => `<ul class="tarefas">${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
const ol = l => `<ol>${l.map(x => `<li>${x}</li>`).join('')}</ol>`;
export const MODELOS = {
  estudo: { nome: 'Estudo bíblico', sobre: 'Texto, observações e perguntas', cor: 'var(--lapis)', icone: GI.verso,
    corpo: `<h1>Estudo de </h1><h3>Texto base</h3>${L}<h2>O que o texto diz</h2>${L}<h2>O que ele mostra sobre Deus</h2>${L}<h2>Perguntas para conversar</h2>${ol(['<br>', '<br>'])}<h2>O que vamos praticar</h2>${L}` },
  esboco: { nome: 'Esboço de pregação', sobre: 'Tema, pontos e aplicação', cor: 'var(--g-hist)', icone: ic('<path d="M5 5h14M5 10h9M8 15h11M8 19.500h7"/><circle cx="4.500" cy="15" r=".6" fill="currentColor"/>'),
    corpo: `<h1>Tema: </h1><h3>Texto base</h3>${L}<h2>Introdução</h2>${L}<h2>Pontos principais</h2>${ol(['<br>', '<br>', '<br>'])}<h2>Conclusão</h2>${L}<h2>Aplicação para a semana</h2>${L}` },
  oracao: { nome: 'Lista de oração', sobre: 'Motivos para marcar um a um', cor: 'var(--rose)', icone: GI.maos,
    corpo: `<h1>Motivos de oração</h1><h2>Pela igreja</h2>${tarefas(['<br>'])}<h2>Pelas famílias</h2>${tarefas(['<br>'])}<h2>Pelos que ainda não conhecem Jesus</h2>${tarefas(['<br>'])}<h2>Agradecimentos</h2>${L}` },
  encontro: { nome: 'Encontro do grupo', sobre: 'Roteiro e quem cuida do quê', cor: 'var(--olive)', icone: ic('<rect x="4" y="5.500" width="16" height="14.500" rx="2.500"/><path d="M8 3.500v4M16 3.500v4M4 10.500h16M9 15l2 2 4-4"/>'),
    corpo: `<h1>Encontro do dia </h1><h3>Leitura</h3>${L}<h2>Para começar a conversa</h2>${L}<h2>Perguntas</h2>${ol(['<br>', '<br>', '<br>'])}<h2>Quem cuida do quê</h2>${tarefas(['Louvor: ', 'Palavra: ', 'Lanche: '])}<h2>Pedidos de oração</h2>${L}` },
};
const LIVRE = { nome: 'Em branco', sobre: 'Comece do zero', cor: 'var(--muted)', icone: ICON.pen, corpo: '' };
const refCurta = r => { const m = r.match(/^([1-3A-Z]{3})\.(\d+)\.(\d+)(?:-(\d+))?$/); const bi = m ? bookIdx(m[1]) : -1; return bi < 0 ? '' : `${S.books[bi].abbr} ${m[2]}:${m[3]}${m[4] ? '–' + m[4] : ''}`; };
const modelosHTML = () => `<div class="modelos">${[...Object.entries(MODELOS), ['', LIVRE]].map(([k, m]) => `<button data-modelo="${k}" style="--cor:${m.cor}"><i>${m.icone}</i><b>${m.nome}</b><span>${m.sobre}</span></button>`).join('')}</div>`;
export const criaNota = (cid, k) => newNote(cid, MODELOS[k]?.corpo || '', k);

export function notasHTML(docs, c) {
  if (!docs) return '<p class="loading">Carregando…</p>';
  if (!docs.length) return `<div class="vazio"><h2>O caderno do grupo</h2><p>Todos veem e escrevem na mesma nota. Escolha por onde começar:</p></div>${modelosHTML()}`;
  return `<div class="notas-topo"><p class="muted small">Todos do grupo veem e podem escrever.</p><button class="btn primary sm" data-nova>${ICON.pen}Nova nota</button></div>
    <div class="cadernos">${docs.map(n => {
      const m = MODELOS[n.kind] || LIVRE, m2 = c.members.find(x => firstName(x.name) === firstName(n.updatedBy) || x.name === n.updatedBy);
      const refs = (n.refs || []).map(refCurta).filter(Boolean);
      const previa = (n.preview || '').replace(/📖 [1-3A-Z]{3} \d+:\d+(?:-\d+)?/g, '').trim();
      return `<article class="caderno" style="--cor:${m.cor}"><a href="#/nota/${n.id}">
        <span class="cad-tipo"><i>${m.icone}</i>${n.kind ? m.nome : 'Nota'}${n.pinned ? `<em>${GI.pino}Fixada</em>` : ''}</span>
        <h3>${esc(n.title || 'Nova nota')}</h3>${previa ? `<p>${esc(previa)}</p>` : ''}
        ${refs.length || n.tasks ? `<span class="cad-refs">${refs.map(r => `<span>${esc(r)}</span>`).join('')}${n.tasks ? `<span class="feitas">${n.tasks[0]} de ${n.tasks[1]} ${n.tasks[1] === 1 ? 'tarefa feita' : 'tarefas feitas'}</span>` : ''}</span>` : ''}
        <span class="cad-pe">${avatar(n.updatedBy || '?', m2?.picture, 22)}${esc(firstName(n.updatedBy))} ${n.updatedAt - n.createdAt < 60000 ? 'criou' : 'editou'} ${timeAgo(n.updatedAt)}</span></a>
        ${n.ownerId === S.me.user.id || c.role === 'owner' ? `<button class="icon-btn" data-nota="${n.id}" aria-label="Opções da nota ${esc(n.title || '')}">${ICON.more}</button>` : ''}</article>`;
    }).join('')}</div>`;
}
export function bindNotas(box, cid, docs, redraw) {
  box.onclick = e => {
    const mod = e.target.closest('[data-modelo]'), nota = e.target.closest('[data-nota]');
    if (mod) return criaNota(cid, mod.dataset.modelo);
    if (e.target.closest('[data-nova]')) {
      const d = sheet(`<p class="sheet-title">Nova nota do grupo</p>${modelosHTML()}`);
      d.addEventListener('click', x => { const m = x.target.closest('[data-modelo]'); if (m) { d.close(); criaNota(cid, m.dataset.modelo); } });
    }
    if (nota) {
      const n = docs().find(x => x.id === nota.dataset.nota);
      const d = sheet(`<p class="sheet-title">${esc(n.title || 'Nota')}</p><div class="menu"><button data-m="pin">${GI.pino}${n.pinned ? 'Tirar do alto da lista' : 'Fixar no alto da lista'}</button></div>`);
      d.querySelector('[data-m]').onclick = async () => {
        d.close();
        try { await api('PUT', `/docs/${n.id}/pin`, { pinned: !n.pinned }); n.pinned = !n.pinned; docs().sort((a, b) => b.pinned - a.pinned || b.updatedAt - a.updatedAt); redraw(); toast(n.pinned ? 'Nota fixada' : 'Não está mais fixada'); } catch (err) { fail(err); }
      };
    }
  };
}
