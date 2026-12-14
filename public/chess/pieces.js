// The chess pieces, drawn for Comedy Harness (plain shapes on a 45 x 45 grid, one outline for both colours). White
// pieces are light with a dark outline, Black pieces dark with lighter details, so both read on both square colours.
const SHAPES = {
  p: `<path class="pc-b" d="M15.5 36.5C15.5 30 19 27 19.6 22.5h5.8C26 27 29.5 30 29.5 36.5z"/>
      <rect class="pc-b" x="17" y="19.8" width="11" height="3.4" rx="1.7"/>
      <circle class="pc-b" cx="22.5" cy="14.2" r="5.6"/>
      <rect class="pc-b" x="12" y="35.5" width="21" height="4.6" rx="2"/>`,
  r: `<rect class="pc-b" x="10.5" y="35.2" width="24" height="4.8" rx="1.4"/>
      <rect class="pc-b" x="13" y="31" width="19" height="4.2" rx="1"/>
      <path class="pc-b" d="M15.4 31L16.4 17.4h12.2L29.6 31z"/>
      <rect class="pc-b" x="13" y="14.4" width="19" height="3.2" rx=".8"/>
      <path class="pc-b" d="M12.5 14.6V8.6h4.4v2.8h3.4V8.6h4.4v2.8h3.4V8.6h4.4v6z"/>
      <path class="pc-d" d="M16.6 20.6h11.8M16.2 27.6h12.6"/>`,
  n: `<rect class="pc-b" x="11" y="35.4" width="23" height="4.6" rx="2"/>
      <path class="pc-b" d="M31.6 35.6C33.2 27.6 32.8 17 26.4 11.2L25.6 6.6 22.8 9.8C17.4 10.4 13.4 14.4 10.6 21.2 9.8 23.2 10.4 25.4 12.6 25.8 15.2 26.2 17.6 24.4 20.4 22.4 21.4 25.6 17.4 29.4 16.2 35.6z"/>
      <circle class="pc-e" cx="19.4" cy="15.4" r="1.3"/>
      <circle class="pc-e" cx="12.6" cy="22.4" r=".8"/>
      <path class="pc-d" d="M27.6 14.4C30 19 30.2 26 28.6 32.4"/>`,
  b: `<rect class="pc-b" x="11" y="35.4" width="23" height="4.6" rx="2"/>
      <rect class="pc-b" x="15.6" y="30.2" width="13.8" height="4" rx="1.4"/>
      <path class="pc-b" d="M17.2 30.4C13.4 25.4 14.6 18.2 22.5 10.8 30.4 18.2 31.6 25.4 27.8 30.4z"/>
      <circle class="pc-b" cx="22.5" cy="8.2" r="2.6"/>
      <path class="pc-d" d="M25.6 16.4L21.4 22.6M19.4 25.4h6.2"/>`,
  q: `<rect class="pc-b" x="10.5" y="35.2" width="24" height="4.8" rx="1.8"/>
      <path class="pc-b" d="M12.2 35.4L9.6 15.6 15.4 25.8 16.2 11.8 21.2 24.6 22.5 9.6 23.8 24.6 28.8 11.8 29.6 25.8 35.4 15.6 32.8 35.4z"/>
      <circle class="pc-b" cx="9.6" cy="13.6" r="2.2"/><circle class="pc-b" cx="16.2" cy="9.8" r="2.2"/><circle class="pc-b" cx="22.5" cy="7.6" r="2.2"/><circle class="pc-b" cx="28.8" cy="9.8" r="2.2"/><circle class="pc-b" cx="35.4" cy="13.6" r="2.2"/>
      <path class="pc-d" d="M12.8 30.6C18.6 28.8 26.4 28.8 32.2 30.6"/>`,
  k: `<rect class="pc-b" x="10.5" y="35.2" width="24" height="4.8" rx="1.8"/>
      <path class="pc-b" d="M12.6 35.4C8.4 28.6 9.8 20 16.6 19.8 19.2 19.7 21.4 21.6 22.5 24.2 23.6 21.6 25.8 19.7 28.4 19.8 35.2 20 36.6 28.6 32.4 35.4z"/>
      <path class="pc-b" d="M19 22.6C18.4 17.4 26.6 17.4 26 22.6 24.6 23 23.4 23.6 22.5 24.6 21.6 23.6 20.4 23 19 22.6z"/>
      <path class="pc-b" d="M21.1 4h2.8v3.3h3.3v2.8h-3.3v6.4h-2.8v-6.4h-3.3V7.3h3.3z"/>
      <path class="pc-d" d="M12.8 30.4C18.6 28.4 26.4 28.4 32.2 30.4"/>`,
};
// One piece as SVG: piece is a letter (PNBRQK White, pnbrqk Black).
export function pieceSvg(piece, cls = '') {
  const t = String(piece || '').toLowerCase();
  if (!SHAPES[t]) return '';
  const side = piece === t ? 'b' : 'w';
  return `<svg class="cp cp-${side} ${cls}" viewBox="0 0 45 45" aria-hidden="true">${SHAPES[t]}</svg>`;
}
