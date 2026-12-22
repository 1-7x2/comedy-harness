// The search of search.js in Rust (rust/chess.rs, built into public/fast.wasm): the same answers, number for number,
// several times as fast. Until it is loaded, and where it can't run, search.js answers. It is loaded in the review's
// worker (review-worker.js), not on the page: the page's rules (its CSP) don't let it run WebAssembly, and a search
// there would hold everything up. No DOM, no Node APIs.
import { analyse as plainAnalyse } from './search.js';

const PIECES = 'pnbrqk'; const RIGHTS = { K: 1, Q: 2, k: 4, q: 8 };
let x = null; let loading = null;

// -> true when the Rust search is there. bytes: the file itself, else it is fetched from beside this folder.
export function loadFast(bytes) { return x ? Promise.resolve(true) : (loading ||= load(bytes).finally(() => { loading = null; })); }
async function load(bytes) {
  try {
    if (!bytes) { const r = await fetch(new URL('../fast.wasm', import.meta.url)); if (!r.ok) return false; bytes = await r.arrayBuffer(); }
    x = (await WebAssembly.instantiate(bytes, { js: { now: () => Date.now() } })).instance.exports; return true;
  } catch { return false; }
}
export const isFast = () => !!x;

const code = (letter) => PIECES.indexOf(letter.toLowerCase()) + 1; // a piece as a number: 1 to 6
function place(pos) { // the position, where the search reads it: 64 squares (black: + 8), whose turn, castling, en passant, half-moves
  const at = new Int32Array(x.memory.buffer, x.chess_place(), 68);
  for (let i = 0; i < 64; i++) { const p = pos.board[i]; at[i] = p ? code(p) + (p === p.toLowerCase() ? 8 : 0) : 0; }
  at[64] = pos.turn === 'b' ? 1 : 0; at[65] = [...pos.castling].reduce((n, c) => n | (RIGHTS[c] || 0), 0); at[66] = pos.ep >= 0 ? pos.ep : -1; at[67] = pos.half || 0;
}
const plain = (m) => { const p = (m >> 16) & 7; return { from: m & 63, to: (m >> 6) & 63, promo: p ? PIECES[p - 1] : '' }; };

// Like search.js analyse: the same options, the same answer.
export function analyse(pos, opts = {}) {
  if (!x) return plainAnalyse(pos, opts);
  const { played = null, second = false, depth = 12, count = 60000, ms = 2500, seen = [] } = opts;
  try {
    x.chess_fresh(); if (seen.length > 1) for (const p of seen) { place(p); x.chess_seen(); }
    place(pos);
    const at = x.chess_analyse(played ? played.from : -1, played ? played.to : -1, played?.promo ? code(played.promo) : 0, second ? 1 : 0, depth, count, Math.round(count * 0.8), ms);
    const r = new Int32Array(x.memory.buffer, at, 28); const has = r[0];
    if (!(has & 1)) return { best: null, second: null, played: null, offer: 0, won: 0 };
    const show = (i) => ({ move: plain(r[i]), score: r[i + 1], depth: r[i + 2], line: Array.from(r.subarray(i + 4, i + 4 + r[i + 3]), plain) });
    const best = show(4); const mine = !(has & 4) ? null : r[20] === r[4] ? best : show(20);
    return { best, second: has & 2 ? show(12) : null, played: mine, offer: r[1], won: r[2] };
  } catch { x = null; return plainAnalyse(pos, opts); } // (it broke: not used again)
}
