// The chess pieces (the set drawn for Comedy Harness on a 100 x 100 grid): White is light with a dark outline, Black
// the same shapes with the two colours swapped, and every piece carries the accent band.
const SHAPES = {
  p: `<circle cx="50.0" cy="38.2" r="10.2" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <path d="M 41.2 54.4 C 40.4 63.8, 35.0 71.2, 29.0 76.8 H 71.0 C 65.0 71.2, 59.6 63.8, 58.8 54.4 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <rect x="37.2" y="48.8" width="25.6" height="6.0" rx="3.0" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></rect>
      <path d="M 29.0 76.8 Q 50 74.0 71.0 76.8 L 72.8 82.0 Q 50 79.4 27.2 82.0 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 27.2 82.0 Q 50 79.4 72.8 82.0 L 74.0 86.3 C 74.3 87.3, 73.5 88.0, 72.3 88.0 H 27.7 C 26.5 88.0, 25.7 87.3, 26.0 86.3 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
  n: `<path d="M 31.0 71.4 C 30.6 62.4, 35.0 55.4, 43.2 49.4 C 40.4 47.6, 36.0 48.2, 31.2 50.8 C 28.4 52.3, 25.6 53.0, 23.2 51.8 C 21.4 50.9, 20.4 49.4, 19.2 47.4 C 17.6 44.8, 18.4 41.2, 21.4 38.6 C 26.8 34.0, 32.2 28.6, 37.8 23.8 L 40.0 17.2 C 40.3 16.2, 41.6 16.2, 42.2 17.0 L 45.4 21.4 L 48.8 16.6 C 49.4 15.8, 50.8 16.0, 51.2 17.0 L 53.0 22.2 C 64.0 24.0, 72.6 34.2, 74.6 48.4 C 75.8 57.2, 73.6 65.0, 69.2 71.4 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 52.4 25.4 C 61.8 27.6, 68.4 36.2, 70.0 48.0 C 71.0 55.2, 69.0 62.2, 64.2 67.4 C 62.8 68.8, 61.2 68.4, 62.0 66.4 C 64.4 60.8, 65.2 54.6, 64.4 48.4 C 63.2 38.2, 57.8 31.0, 50.6 27.8 Z" fill="#1F1F1F"></path>
      <path d="M 43.2 49.4 C 46.8 46.2, 48.4 41.6, 47.2 37.2" fill="none" stroke="#1F1F1F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 32.4 33.4 Q 35.8 30.6 38.8 32.8 Q 35.6 35.2 32.4 33.4 Z" fill="#1F1F1F"></path>
      <path d="M 22.6 43.2 C 24.0 42.4, 25.2 43.4, 24.4 44.8 C 23.6 45.8, 21.8 45.0, 22.6 43.2 Z" fill="#1F1F1F"></path>
      <path d="M 21.0 48.6 C 23.4 48.4, 26.0 47.4, 28.0 46.2" fill="none" stroke="#1F1F1F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 41.3 20.4 L 42.6 24.6" fill="none" stroke="#1F1F1F" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 29.0 70.8 Q 50 67.6 71.0 70.8 L 72.5 76.5 Q 50 73.5 27.5 76.5 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 26.2 76.5 Q 50 73.5 73.8 76.5 L 75.4 81.8 Q 50 78.8 24.6 81.8 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 24.6 81.8 Q 50 78.8 75.4 81.8 L 76.6 86.2 C 76.9 87.3, 76.1 88.0, 74.9 88.0 H 25.1 C 23.9 88.0, 23.1 87.3, 23.4 86.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
  b: `<circle cx="50.0" cy="18.0" r="3.7" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <path d="M 50.0 22.2 C 39.2 27.5, 31.8 38.6, 32.6 49.4 C 33.1 54.0, 35.6 57.6, 38.2 59.8 H 61.8 C 64.4 57.6, 66.9 54.0, 67.4 49.4 C 67.9 45.2, 67.2 40.6, 65.1 36.4 L 54.4 45.8 C 53.4 46.7, 51.9 46.5, 51.1 45.5 C 50.3 44.5, 50.5 43.0, 51.5 42.1 L 62.4 32.6 C 59.3 28.2, 55.0 24.6, 50.0 22.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 48.2 46.8 H 51.8 V 50.0 H 55.0 V 53.2 H 51.8 V 56.4 H 48.2 V 53.2 H 45.0 V 50.0 H 48.2 Z" fill="#1F1F1F"></path>
      <path d="M 37.5 64.8 C 36.5 70.0, 32.5 74.2, 27.0 76.8 H 73.0 C 67.5 74.2, 63.5 70.0, 62.5 64.8 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 35.8 59.6 Q 50 57.2 64.2 59.6 C 65.6 59.9, 66.2 61.2, 65.8 62.6 C 65.4 64.0, 64.2 64.8, 62.8 65.0 Q 50 62.8 37.2 65.0 C 35.8 64.8, 34.6 64.0, 34.2 62.6 C 33.8 61.2, 34.4 59.9, 35.8 59.6 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 27.0 76.8 Q 50 73.6 73.0 76.8 L 75.0 82.0 Q 50 79.0 25.0 82.0 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 25.0 82.0 Q 50 79.0 75.0 82.0 L 76.2 86.3 C 76.5 87.3, 75.7 88.0, 74.5 88.0 H 25.5 C 24.3 88.0, 23.5 87.3, 23.8 86.3 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
  r: `<path d="M 25.5 21.0 H 35.2 V 28.0 H 44.2 V 21.0 H 55.8 V 28.0 H 64.8 V 21.0 H 74.5 V 36.2 L 67.0 42.2 H 33.0 L 25.5 36.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <line x1="27.2" y1="36.0" x2="72.8" y2="36.0" fill="none" stroke="#1F1F1F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></line>
      <path d="M 33.0 48.2 L 29.5 73.8 H 70.5 L 67.0 48.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 46.8 66.8 V 57.6 A 3.2 3.2 0 0 1 53.2 57.6 V 66.8 Z" fill="#1F1F1F"></path>
      <path d="M 33.0 42.2 H 67.0 V 48.6 H 33.0 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 29.5 73.8 L 25.5 78.6 H 74.5 L 70.5 73.8 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 25.5 78.6 H 74.5 L 75.8 82.4 H 24.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 24.2 82.4 H 75.8 L 76.6 86.3 C 76.8 87.3, 76.0 88.0, 75.0 88.0 H 25.0 C 24.0 88.0, 23.2 87.3, 23.4 86.3 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
  q: `<path d="M 31.0 55.5 C 26.8 47.0, 22.2 38.8, 18.2 31.2 Q 25.0 38.2 30.8 43.2 L 34.0 24.8 Q 38.8 33.8 43.2 41.2 L 50.0 21.5 L 56.8 41.2 Q 61.2 33.8 66.0 24.8 L 69.2 43.2 Q 75.0 38.2 81.8 31.2 C 77.8 38.8, 73.2 47.0, 69.0 55.5 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <circle cx="17.2" cy="27.8" r="3.4" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <circle cx="33.5" cy="21.0" r="3.6" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <circle cx="50.0" cy="17.2" r="4.0" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <circle cx="66.5" cy="21.0" r="3.6" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <circle cx="82.8" cy="27.8" r="3.4" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></circle>
      <circle cx="50.0" cy="17.2" r="1.8" fill="#ED2553"></circle>
      <path d="M 33.6 51.6 Q 50 48.0 66.4 51.6" fill="none" stroke="#1F1F1F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 50.0 30.4 V 47.0" fill="none" stroke="#1F1F1F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 35.8 33.6 L 39.2 47.6" fill="none" stroke="#1F1F1F" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 64.2 33.6 L 60.8 47.6" fill="none" stroke="#1F1F1F" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 32.0 60.2 C 31.4 67.4, 28.5 72.8, 25.0 76.5 H 75.0 C 71.5 72.8, 68.6 67.4, 68.0 60.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 30.8 55.2 Q 50 51.5 69.2 55.2 L 68.0 61.8 Q 50 58.2 32.0 61.8 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></path>
      <circle cx="39.5" cy="57.6" r="1.5" fill="#FFFFFF"></circle>
      <circle cx="50.0" cy="56.6" r="1.8" fill="#FFFFFF"></circle>
      <circle cx="60.5" cy="57.6" r="1.5" fill="#FFFFFF"></circle>
      <path d="M 25.0 76.5 Q 50 73.2 75.0 76.5 L 76.8 81.8 Q 50 78.8 23.2 81.8 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 23.2 81.8 Q 50 78.8 76.8 81.8 L 78.0 86.2 C 78.3 87.3, 77.5 88.0, 76.3 88.0 H 23.7 C 22.5 88.0, 21.7 87.3, 22.0 86.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
  k: `<path d="M 47.4 9.5 H 52.6 V 14.3 H 58.0 V 19.5 H 52.6 V 25.5 H 47.4 V 19.5 H 42.0 V 14.3 H 47.4 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 31.5 55 C 24.5 51.5, 19.5 45.5, 20.5 37.5 C 21.5 29.2, 29.5 25.2, 37.5 27.2 C 41.2 28.1, 43.8 29.8, 45.2 31.4 C 45.6 26.2, 47.6 24.0, 50 24.0 C 52.4 24.0, 54.4 26.2, 54.8 31.4 C 56.2 29.8, 58.8 28.1, 62.5 27.2 C 70.5 25.2, 78.5 29.2, 79.5 37.5 C 80.5 45.5, 75.5 51.5, 68.5 55 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 42.5 53.0 C 41.5 42.5, 42.8 34.5, 45.2 31.4" fill="none" stroke="#1F1F1F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 57.5 53.0 C 58.5 42.5, 57.2 34.5, 54.8 31.4" fill="none" stroke="#1F1F1F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 35.5 51.2 C 28.5 47.4, 25.6 42.2, 26.8 36.8 C 27.7 33.2, 31.5 31.5, 35.5 32.8" fill="none" stroke="#1F1F1F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 64.5 51.2 C 71.5 47.4, 74.4 42.2, 73.2 36.8 C 72.3 33.2, 68.5 31.5, 64.5 32.8" fill="none" stroke="#1F1F1F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>
      <path d="M 50 32.8 L 54.0 40.5 L 50 48.2 L 46.0 40.5 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="3.2" stroke-linejoin="round"></path>
      <path d="M 32.0 59.5 C 31.6 67.0, 28.5 72.5, 24.5 76.5 H 75.5 C 71.5 72.5, 68.4 67.0, 68.0 59.5 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 30.8 54.8 Q 50 51.0 69.2 54.8 L 68.0 61.2 Q 50 57.6 32.0 61.2 Z" fill="#ED2553" stroke="#1F1F1F" stroke-width="4.0" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 24.5 76.5 Q 50 73.2 75.5 76.5 L 77.2 81.8 Q 50 78.8 22.8 81.8 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="M 22.8 81.8 Q 50 78.8 77.2 81.8 L 78.5 86.2 C 78.8 87.3, 78.0 88.0, 76.8 88.0 H 23.2 C 22.0 88.0, 21.2 87.3, 21.5 86.2 Z" fill="#FFFFFF" stroke="#1F1F1F" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"></path>`,
};
const swap = (svg) => svg.replace(/#FFFFFF|#1F1F1F/g, (c) => (c === '#FFFFFF' ? '#1F1F1F' : '#FFFFFF'));
const BLACK = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, swap(v)]));
// One piece as SVG: piece is a letter (PNBRQK White, pnbrqk Black).
export function pieceSvg(piece, cls = '') {
  const t = String(piece || '').toLowerCase();
  if (!Object.hasOwn(SHAPES, t)) return '';
  const side = piece === t ? 'b' : 'w';
  return `<svg class="cp cp-${side} ${cls}" viewBox="0 0 100 100" aria-hidden="true">${side === 'b' ? BLACK[t] : SHAPES[t]}</svg>`;
}
