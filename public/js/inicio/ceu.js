// O céu da tela inicial: muda com a hora do dia. A última colina tem a cor do fundo e se junta à página.
const FASES = {
  aurora: { ceu: ['#33457c', '#8d5a80', '#d98a63'], longe: '#6a5078', perto: '#4d4a55', astro: [312, 134, 20, '#ffd9a0'] },
  dia: { ceu: ['#27508f', '#4d7fb5', '#9cc3d8'], longe: '#5f8578', perto: '#4c6a45', astro: [334, 114, 19, '#fff3cf'] },
  tarde: { ceu: ['#2c2a5a', '#85456f', '#dc8450'], longe: '#5c3f62', perto: '#3d3a42', astro: [96, 136, 21, '#ffc27a'] },
  noite: { ceu: ['#0c142b', '#182449', '#2b3b6a'], longe: '#1c2847', perto: '#161e33', astro: [292, 112, 15, '#eceff8'] },
};
export const faseDoDia = (h = new Date().getHours()) => (h >= 5 && h < 8 ? 'aurora' : h >= 8 && h < 17 ? 'dia' : h >= 17 && h < 19 ? 'tarde' : 'noite');
const ESTRELAS = [[28, 30, 1.3], [66, 82, 1], [112, 24, 1], [150, 66, 1.4], [196, 30, 1], [232, 92, 1], [258, 40, 1.2], [348, 98, 1.2], [372, 34, 1], [90, 118, .9], [182, 112, .9]];
export function ceuHTML(fase = faseDoDia()) {
  const f = FASES[fase], [x, y, r, cor] = f.astro, noite = fase === 'noite';
  return `<svg class="ceu" viewBox="0 0 390 230" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="ceuG" x1="0" y1="0" x2="0" y2="1">${f.ceu.map((c, i) => `<stop offset="${[0, .52, .92][i]}" stop-color="${c}"/>`).join('')}</linearGradient>
      <radialGradient id="ceuL"><stop offset="0" stop-color="${cor}" stop-opacity=".55"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></radialGradient></defs>
    <rect width="390" height="230" fill="url(#ceuG)"/>
    ${noite ? ESTRELAS.map(([a, b, c]) => `<circle cx="${a}" cy="${b}" r="${c}" fill="#fff" opacity=".8"/>`).join('') : ''}
    <circle cx="${x}" cy="${y}" r="${r * 3.4}" fill="url(#ceuL)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${cor}"/>
    ${noite ? `<circle cx="${x + 6}" cy="${y - 4}" r="${r - 1}" fill="${f.ceu[0]}"/>` : ''}
    <path d="M0 172 C 46 142 92 150 140 164 S 226 134 282 146 S 352 170 390 150 V230 H0z" fill="${f.longe}"/>
    <path d="M0 196 C 60 168 118 176 176 192 S 300 200 390 172 V230 H0z" fill="${f.perto}"/>
    <path class="chao" d="M0 212 C 70 226 150 204 230 210 S 340 226 390 206 V231 H0z"/></svg>`;
}
