// Block Cascade, to play while a reply is being written (asked for on 2026-12-22). The rules only: the app draws it in
// public/blockcascadeview.js, the terminal in lib/blockcascade-cli.js. The usual ones: every seven pieces hold each shape once, a
// piece turns beside walls and other pieces (the standard kicks), it can be kept for later, and it waits half a second
// on the ground before it stays there. Pure: no browser or Node APIs, and the time is handed in.

export const COLS = 10;
export const ROWS = 20; // the ones to see
export const HIDDEN = 2; // above them, where a piece comes in
const H = ROWS + HIDDEN;
export const KINDS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const SHAPES = { I: ['....', 'XXXX', '....', '....'], O: ['XX', 'XX'], T: ['.X.', 'XXX', '...'], S: ['.XX', 'XX.', '...'], Z: ['XX.', '.XX', '...'], J: ['X..', 'XXX', '...'], L: ['..X', 'XXX', '...'] };
const turn = (m) => m[0].split('').map((_, x) => m.map((row) => row[x]).reverse().join(''));
// kind -> its four turns, each a list of [x, y]
const CELLS = Object.fromEntries(KINDS.map((k) => { const all = []; let m = SHAPES[k]; for (let r = 0; r < 4; r++) { all.push(m.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'X' ? [[x, y]] : [])))); m = turn(m); } return [k, all]; }));
export const cellsOf = (kind, r = 0) => CELLS[kind][r];

// Where a turned piece may go when it does not fit in place, [x, y] with y down (the Super Rotation System).
const KICKS = { '01': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], 10: [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], 12: [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], 21: [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], 23: [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], 32: [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], 30: [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], '03': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]] };
const KICKS_I = { '01': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], 10: [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], 12: [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]], 21: [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]], 23: [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], 32: [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], 30: [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]], '03': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]] };

const LOCK_MS = 500; const LOCK_MOVES = 15;
const POINTS = [0, 100, 300, 500, 800];
// Milliseconds a row at a level: a second at level 1, very fast from 15 on.
export const rowMs = (level) => Math.max(17, 1000 * (0.8 - (Math.min(level, 20) - 1) * 0.007) ** (Math.min(level, 20) - 1));

export function newGame({ random = Math.random, level = 1 } = {}) {
  const g = { board: Array.from({ length: H }, () => Array(COLS).fill('')), bag: [], next: [], kept: '', canKeep: true, piece: null, score: 0, lines: 0, level, start: level, combo: -1, four: false, over: false, fall: 0, ground: 0, moves: 0, random };
  while (g.next.length < 4) g.next.push(draw(g));
  spawn(g);
  return g;
}
function draw(g) {
  if (!g.bag.length) { g.bag = [...KINDS]; for (let i = 6; i > 0; i--) { const j = Math.floor(g.random() * (i + 1)); [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]]; } }
  return g.bag.pop();
}
function spawn(g, kind = '') {
  if (!kind) { kind = g.next.shift(); g.next.push(draw(g)); }
  g.piece = { kind, r: 0, x: kind === 'O' ? 4 : 3, y: 0 };
  g.fall = 0; g.ground = 0; g.moves = 0;
  if (!fits(g, g.piece)) { g.over = true; return; }
  if (!onGround(g)) g.piece.y++; // it is seen at once
}
const fits = (g, p) => CELLS[p.kind][p.r].every(([x, y]) => { const cx = p.x + x; const cy = p.y + y; return cx >= 0 && cx < COLS && cy < H && (cy < 0 || !g.board[cy][cx]); });
const onGround = (g) => !fits(g, { ...g.piece, y: g.piece.y + 1 });
// A move on the ground gives the piece its half second again, but not for ever.
function moved(g) { if (g.moves < LOCK_MOVES) { g.moves++; g.ground = 0; } }

export function move(g, dx) {
  if (g.over) return false;
  const p = { ...g.piece, x: g.piece.x + dx }; if (!fits(g, p)) return false;
  g.piece = p; moved(g); return true;
}
export function rotate(g, dir = 1) {
  if (g.over || g.piece.kind === 'O') return false;
  const from = g.piece.r; const r = (from + (dir > 0 ? 1 : 3)) % 4;
  for (const [x, y] of (g.piece.kind === 'I' ? KICKS_I : KICKS)[`${from}${r}`]) {
    const p = { ...g.piece, r, x: g.piece.x + x, y: g.piece.y + y };
    if (fits(g, p)) { g.piece = p; moved(g); return true; }
  }
  return false;
}
// One row down by hand: a point a row. (The key held down calls it again and again.)
export function down(g) {
  if (g.over || onGround(g)) return false;
  g.piece = { ...g.piece, y: g.piece.y + 1 }; g.score += 1; g.fall = 0; g.ground = 0; return true;
}
// Straight to the ground, where it stays: two points a row. Gives the rows that were cleared.
export function drop(g) {
  if (g.over) return [];
  const y = ghostY(g); g.score += 2 * (y - g.piece.y); g.piece = { ...g.piece, y };
  return lock(g);
}
export function keep(g) {
  if (g.over || !g.canKeep) return false;
  const now = g.piece.kind; const was = g.kept; g.kept = now; spawn(g, was); g.canKeep = false; return true;
}
export function ghostY(g) { let y = g.piece.y; while (fits(g, { ...g.piece, y: y + 1 })) y++; return y; }

function lock(g) {
  const p = g.piece; let seen = false;
  for (const [x, y] of CELLS[p.kind][p.r]) { const cy = p.y + y; if (cy >= 0) g.board[cy][p.x + x] = p.kind; if (cy >= HIDDEN) seen = true; }
  const full = g.board.flatMap((row, y) => (row.every(Boolean) ? [y] : []));
  if (full.length) {
    g.board = [...full.map(() => Array(COLS).fill('')), ...g.board.filter((_, y) => !full.includes(y))];
    g.combo++;
    const again = full.length === 4 && g.four; g.four = full.length === 4; // two fours in a row count half as much again
    g.score += Math.round(POINTS[full.length] * g.level * (again ? 1.5 : 1)) + 50 * g.combo * g.level;
    g.lines += full.length; g.level = Math.max(g.start, Math.floor(g.lines / 10) + 1);
  } else g.combo = -1;
  g.canKeep = true;
  if (!seen && !full.length) { g.over = true; return []; } // it stopped above the top
  spawn(g);
  return full.map((y) => y - HIDDEN);
}
// The time goes on by ms: true when something changed. At most a quarter of a second at once (a window that slept).
export function tick(g, ms) {
  if (g.over) return false;
  let changed = false; ms = Math.max(0, Math.min(Number(ms) || 0, 250));
  if (!ms) return false;
  if (onGround(g)) { g.ground += ms; g.fall = 0; if (g.ground >= LOCK_MS) { lock(g); return true; } return false; }
  g.fall += ms; const each = rowMs(g.level);
  while (g.fall >= each && !g.over && !onGround(g)) { g.fall -= each; g.piece = { ...g.piece, y: g.piece.y + 1 }; g.ground = 0; changed = true; }
  return changed;
}
// What to draw: 20 rows of 10, each cell { kind, ghost } or null.
export function picture(g) {
  const out = g.board.slice(HIDDEN).map((row) => row.map((k) => (k ? { kind: k, ghost: false } : null)));
  if (g.over) return out;
  const put = (y0, ghost) => { for (const [x, y] of CELLS[g.piece.kind][g.piece.r]) { const cy = y0 + y - HIDDEN; if (cy >= 0 && cy < ROWS && !(ghost && out[cy][g.piece.x + x])) out[cy][g.piece.x + x] = { kind: g.piece.kind, ghost }; } };
  put(ghostY(g), true); put(g.piece.y, false);
  return out;
}
