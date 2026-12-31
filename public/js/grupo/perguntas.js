// Pergunta que abre a conversa de cada dia. Os estudos têm a sua; os outros planos usam esta lista em rodízio.
import { SINAIS } from '../estudos/sinais.js';
import { SEMANAS } from '../estudos/ano.js';
const GERAIS = [
  'O que esta leitura mostra sobre quem Deus é?',
  'Que versículo você leria de novo? Por quê?',
  'O que você não tinha reparado antes neste texto?',
  'Há alguma promessa ou ordem aqui? Como ela chega até a sua semana?',
  'Com qual pessoa do texto você mais se parece hoje?',
  'O que deixou você com dúvida? Pergunte ao grupo.',
  'Se você fosse contar esta leitura a uma criança, o que diria?',
  'O que muda na sua oração depois deste texto?',
  'Que atitude pequena cabe no seu dia por causa desta leitura?',
  'O que este texto ensina sobre confiar quando não se entende?',
  'Por quem você lembrou de orar enquanto lia?',
  'Como esta parte da história aponta para Jesus?',
];
export function perguntaDoDia(kind, i) {
  if (kind === 'e-sinais' && SINAIS[i]) return SINAIS[i].per;
  if (kind === 'e-ano') { const w = SEMANAS[Math.min(51, Math.floor(i / 7))]; if (w) return w[3]; }
  return GERAIS[i % GERAIS.length];
}
