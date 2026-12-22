// The search behind the game review and the Hint (since 2026-12-22): much faster than engine.js, so it looks 7 to 10
// half-moves ahead in the time that one took for 3. That is what telling a brilliant sacrifice from a blunder needs.
// The usual parts of a chess engine: one board that moves are made and taken back on, a table of positions seen, the
// best moves first, less time for moves that look bad, and captures followed to their end. No DOM, no Node APIs.
// Counted in positions, not in seconds, so the same game always gets the same review.
import { colorOf } from './rules.js';
import { PST, MATE_SCORE as MATE } from './engine.js';

const P = 1; const N = 2; const B = 3; const R = 4; const Q = 5; const K = 6; // black: + 8
const MG = [0, 100, 320, 330, 500, 900, 0]; const EG = [0, 120, 300, 320, 520, 930, 0]; const PHASE = [0, 0, 1, 1, 2, 4, 0];
const LETTERS = { p: P, n: N, b: B, r: R, q: Q, k: K };
// Squares are 0x88 (rank * 16 + file): off the board is one test. 0..63 there and back:
const wide = (i) => i + (i & 56); const small = (s) => (s + (s & 7)) >> 1;
const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14]; const DIAG = [17, 15, -17, -15]; const LINE = [16, -16, 1, -1]; const ALL = [...DIAG, ...LINE];
// Piece-square values, [middle game, end game] by piece code and square, from White's side (a black piece's are negative).
const VMG = Array.from({ length: 16 }, () => new Int32Array(128)); const VEG = Array.from({ length: 16 }, () => new Int32Array(128));
for (const [l, t] of Object.entries(LETTERS)) {
  for (let i = 0; i < 64; i++) {
    const s = wide(i); const w = (7 - (i >> 3)) * 8 + (i & 7); const b = (i >> 3) * 8 + (i & 7); const end = l === 'k' ? PST.ke : PST[l];
    const push = (r) => (l === 'p' ? [0, 0, 5, 12, 25, 45, 80, 0][r] : 0); // a pawn near the last rank is worth more at the end
    VMG[t][s] = MG[t] + PST[l][w]; VEG[t][s] = EG[t] + (l === 'p' ? push(i >> 3) : end[w]);
    VMG[t + 8][s] = -(MG[t] + PST[l][b]); VEG[t + 8][s] = -(EG[t] + (l === 'p' ? push(7 - (i >> 3)) : end[b]));
  }
}
// Random numbers for the table of positions, the same on every run.
let seed = 20261222;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZL = Array.from({ length: 16 }, () => Int32Array.from({ length: 128 }, rnd)); const ZH = Array.from({ length: 16 }, () => Int32Array.from({ length: 128 }, rnd));
const ZC = Int32Array.from({ length: 32 }, rnd); const ZE = Int32Array.from({ length: 256 }, rnd); const ZS = [rnd(), rnd()];
const RIGHTS = new Uint8Array(128).fill(15); // which castling rights are left after a move from or to a square
RIGHTS[0] = 13; RIGHTS[7] = 14; RIGHTS[4] = 12; RIGHTS[112] = 7; RIGHTS[119] = 11; RIGHTS[116] = 3;

const BITS = 17; const SIZE = 1 << BITS; const MAX = 64;
const tLo = new Int32Array(SIZE); const tHi = new Int32Array(SIZE); const tMove = new Int32Array(SIZE); const tScore = new Int32Array(SIZE); const tInfo = new Int8Array(SIZE); const tKind = new Int8Array(SIZE); // kind: 1 exact, 2 at least, 3 at most
const list = new Int32Array(MAX * 256 * 2); const rank = new Int32Array(MAX * 256 * 2);
const killer = new Int32Array(MAX * 4); const hist = new Int32Array(16 * 128);
const b = new Uint8Array(128); const king = [0, 0];
let side = 0; let rights = 0; let ep = -1; let half = 0; let lo = 0; let hi = 0; let mg = 0; let eg = 0; let phase = 0;
let sp = 0; const undo = []; let nodes = 0; let limit = 0; let until = 0; let stop = false;
const pLo = new Int32Array(MAX * 2); const pHi = new Int32Array(MAX * 2); let pn = 0; let before = null; // the positions on the way down, and how often the game itself had each one

const put = (s, p) => { b[s] = p; mg += VMG[p][s]; eg += VEG[p][s]; phase += PHASE[p & 7]; lo ^= ZL[p][s]; hi ^= ZH[p][s]; };
const take = (s) => { const p = b[s]; b[s] = 0; mg -= VMG[p][s]; eg -= VEG[p][s]; phase -= PHASE[p & 7]; lo ^= ZL[p][s]; hi ^= ZH[p][s]; };
const keyOf = () => `${lo}:${hi}`;

function load(pos) {
  b.fill(0); mg = eg = phase = lo = hi = 0; sp = 0;
  for (let i = 0; i < 64; i++) { const p = pos.board[i]; if (!p) continue; const code = LETTERS[p.toLowerCase()] + (colorOf(p) === 'b' ? 8 : 0); put(wide(i), code); if ((code & 7) === K) king[code >> 3] = wide(i); }
  side = pos.turn === 'b' ? 1 : 0; rights = [...pos.castling].reduce((n, c) => n | { K: 1, Q: 2, k: 4, q: 8 }[c], 0); half = pos.half || 0;
  ep = pos.ep >= 0 ? wide(pos.ep) : -1; if (ep >= 0 && !canTakeEp()) ep = -1; // (only when a pawn can really take there: the same position otherwise)
  lo ^= ZC[rights] ^ ZE[ep + 1]; hi ^= ZC[rights + 16] ^ ZE[ep + 129]; if (side) { lo ^= ZS[0]; hi ^= ZS[1]; }
}
function canTakeEp() { const d = side ? 16 : -16; const me = P + side * 8; for (const x of [1, -1]) { const s = ep + d + x; if (!(s & 0x88) && b[s] === me) return true; } return false; }

function attacked(s, by) {
  const c = by * 8; const pd = by ? 16 : -16;
  let t = s + pd + 1; if (!(t & 0x88) && b[t] === P + c) return true;
  t = s + pd - 1; if (!(t & 0x88) && b[t] === P + c) return true;
  for (let i = 0; i < 8; i++) { t = s + KNIGHT[i]; if (!(t & 0x88) && b[t] === N + c) return true; t = s + ALL[i]; if (!(t & 0x88) && b[t] === K + c) return true; }
  for (let i = 0; i < 8; i++) {
    const d = ALL[i]; const line = i < 4 ? B : R; t = s + d;
    while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === line + c || p === Q + c) return true; break; } t += d; }
  }
  return false;
}
const checked = (c = side) => attacked(king[c], c ^ 1);

// A move as one number: from, to, what it takes, what a pawn becomes, and 1 en passant, 2 two squares, 3 castling.
const mv = (from, to, cap = 0, promo = 0, flag = 0) => from | (to << 7) | (cap << 14) | (promo << 18) | (flag << 21);
const FROM = (m) => m & 127; const TO = (m) => (m >> 7) & 127; const CAP = (m) => (m >> 14) & 15; const PROMO = (m) => (m >> 18) & 7; const FLAG = (m) => (m >> 21) & 3;

function generate(at, loud) { // writes the moves from at on, gives where they end (loud: only captures and promotions)
  let n = at; const c = side * 8; const foe = c ^ 8;
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p || (p & 8) !== c) continue; const t = p & 7;
    if (t === P) {
      const d = side ? -16 : 16; const last = side ? 0 : 7; const one = s + d;
      if (!b[one]) {
        if (one >> 4 === last) for (let q = Q; q >= N; q--) list[n++] = mv(s, one, 0, q);
        else if (!loud) { list[n++] = mv(s, one); if (s >> 4 === (side ? 6 : 1) && !b[one + d]) list[n++] = mv(s, one + d, 0, 0, 2); }
      }
      for (let x = -1; x <= 1; x += 2) {
        const to = one + x; if (to & 0x88) continue;
        if (b[to] && (b[to] & 8) === foe) { if (to >> 4 === last) for (let q = Q; q >= N; q--) list[n++] = mv(s, to, b[to], q); else list[n++] = mv(s, to, b[to]); }
        else if (to === ep) list[n++] = mv(s, to, P + foe, 0, 1);
      }
      continue;
    }
    if (t === N || t === K) {
      const dirs = t === N ? KNIGHT : ALL;
      for (let i = 0; i < 8; i++) { const to = s + dirs[i]; if (to & 0x88) continue; const x = b[to]; if (x ? (x & 8) === foe : !loud) list[n++] = mv(s, to, x); }
      if (t === K && !loud && s === (side ? 116 : 4)) {
        const e = side ^ 1; const k = side ? 4 : 1;
        if ((rights & k) && !b[s + 1] && !b[s + 2] && !attacked(s, e) && !attacked(s + 1, e)) list[n++] = mv(s, s + 2, 0, 0, 3);
        if ((rights & (k * 2)) && !b[s - 1] && !b[s - 2] && !b[s - 3] && !attacked(s, e) && !attacked(s - 1, e)) list[n++] = mv(s, s - 2, 0, 0, 3);
      }
      continue;
    }
    for (let i = t === R ? 4 : 0; i < (t === B ? 4 : 8); i++) {
      const d = ALL[i]; let to = s + d;
      while (!(to & 0x88)) { const x = b[to]; if (x) { if ((x & 8) === foe) list[n++] = mv(s, to, x); break; } if (!loud) list[n++] = mv(s, to); to += d; }
    }
  }
  return n;
}
// Makes a move; false (and nothing changed) when it leaves its own king in check.
function make(m) {
  const from = FROM(m); const to = TO(m); const flag = FLAG(m); const p = b[from]; const me = side;
  const u = undo[sp] || (undo[sp] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); sp++;
  u[0] = m; u[1] = rights; u[2] = ep; u[3] = half; u[4] = lo; u[5] = hi; u[6] = mg; u[7] = eg; u[8] = phase; u[9] = p;
  lo ^= ZC[rights] ^ ZE[ep + 1]; hi ^= ZC[rights + 16] ^ ZE[ep + 129];
  if (CAP(m)) take(flag === 1 ? to + (me ? 16 : -16) : to);
  take(from); put(to, PROMO(m) ? PROMO(m) + me * 8 : p);
  if (flag === 3) { const right = to > from; const r = right ? to + 1 : to - 2; const code = b[r]; take(r); put(right ? to - 1 : to + 1, code); }
  if ((p & 7) === K) king[me] = to;
  rights &= RIGHTS[from] & RIGHTS[to]; half = CAP(m) || (p & 7) === P ? 0 : half + 1; side ^= 1; ep = -1;
  if (flag === 2) { ep = (from + to) >> 1; if (!canTakeEp()) ep = -1; }
  lo ^= ZC[rights] ^ ZE[ep + 1] ^ ZS[0]; hi ^= ZC[rights + 16] ^ ZE[ep + 129] ^ ZS[1];
  if (attacked(king[me], me ^ 1)) { unmake(); return false; }
  return true;
}
function unmake() {
  const u = undo[--sp]; const m = u[0]; const from = FROM(m); const to = TO(m); const flag = FLAG(m); side ^= 1; const me = side;
  b[from] = u[9]; b[to] = 0;
  if (flag === 1) b[to + (me ? 16 : -16)] = CAP(m); else b[to] = CAP(m);
  if (flag === 3) { const right = to > from; const now = right ? to - 1 : to + 1; b[right ? to + 1 : to - 2] = b[now]; b[now] = 0; }
  if ((u[9] & 7) === K) king[me] = from;
  rights = u[1]; ep = u[2]; half = u[3]; lo = u[4]; hi = u[5]; mg = u[6]; eg = u[7]; phase = u[8];
}

// What a side wins on a square when both take there as long as it pays, cheapest piece first (in centipawns).
function exchange(m) {
  const to = TO(m); const off = []; const gain = [MG[CAP(m) & 7]]; let s = FROM(m); let who = side; let d = 0;
  let on = PROMO(m) || (b[s] & 7); if (PROMO(m)) gain[0] += MG[PROMO(m)] - MG[P];
  if (FLAG(m) === 1) { const x = to + (side ? 16 : -16); off.push([x, b[x]]); b[x] = 0; }
  for (;;) {
    off.push([s, b[s]]); b[s] = 0; who ^= 1; s = cheapest(to, who); if (s < 0) break;
    if ((b[s] & 7) === K && cheapest(to, who ^ 1) >= 0) break; // a king can't take what is covered
    d++; gain[d] = MG[on] - gain[d - 1]; on = b[s] & 7;
  }
  for (const [x, p] of off) b[x] = p;
  while (d > 0) { gain[d - 1] = -Math.max(-gain[d - 1], gain[d]); d--; }
  return gain[0];
}
function cheapest(to, by) {
  const c = by * 8; const pd = by ? 16 : -16; let best = -1; let val = 99; let t;
  for (const x of [1, -1]) { t = to + pd + x; if (!(t & 0x88) && b[t] === P + c) return t; }
  for (let i = 0; i < 8; i++) { t = to + KNIGHT[i]; if (!(t & 0x88) && b[t] === N + c) return t; }
  for (let i = 0; i < 8; i++) {
    const d = ALL[i]; t = to + d; let far = false;
    while (!(t & 0x88)) { const p = b[t]; if (p) { const k = p & 7; if ((p & 8) === c && (k === Q || k === (i < 4 ? B : R) || (k === K && !far)) && k < val) { val = k; best = t; } break; } t += d; far = true; }
  }
  return best;
}

const files = [new Int8Array(10), new Int8Array(10)]; const deep = [new Int8Array(10), new Int8Array(10)];
function evaluate() { // from the side to move, in centipawns
  let m = mg; let e = eg; const w = files[0]; const k = files[1]; w.fill(0); k.fill(0); deep[0].fill(9); deep[1].fill(-1); let bw = 0; let bb = 0; const rooks = [];
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue; const f = (s & 7) + 1; const r = s >> 4;
    if (p === P) { w[f]++; if (r < deep[0][f]) deep[0][f] = r; } else if (p === P + 8) { k[f]++; if (r > deep[1][f]) deep[1][f] = r; } else if (p === B) bw++; else if (p === B + 8) bb++; else if ((p & 7) === R) rooks.push(s);
  }
  if (bw > 1) { m += 25; e += 40; } if (bb > 1) { m -= 25; e -= 40; }
  for (let f = 1; f < 9; f++) {
    if (w[f]) { if (w[f] > 1) { m -= 10; e -= 20; } if (!w[f - 1] && !w[f + 1]) { m -= 10; e -= 14; } }
    if (k[f]) { if (k[f] > 1) { m += 10; e += 20; } if (!k[f - 1] && !k[f + 1]) { m += 10; e += 14; } }
  }
  for (let s = 16; s < 104; s++) { // passed pawns: nothing of the other side in front or beside the way
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if ((p & 7) !== P) continue; const f = (s & 7) + 1; const r = s >> 4;
    if (p === P) { if (deep[1][f] <= r && deep[1][f - 1] <= r && deep[1][f + 1] <= r) { m += r * 5; e += r * r * 3; } } else if (deep[0][f] >= r && deep[0][f - 1] >= r && deep[0][f + 1] >= r) { const q = 7 - r; m -= q * 5; e -= q * q * 3; }
  }
  for (const s of rooks) { const f = (s & 7) + 1; const own = b[s] >> 3; const v = files[own][f] ? 0 : files[own ^ 1][f] ? 10 : 20; m += own ? -v : v; }
  if (phase > 8) for (let c = 0; c < 2; c++) { // the pawns before the king
    const s = king[c]; const f = (s & 7) + 1; if (s >> 4 !== (c ? 7 : 0) && s >> 4 !== (c ? 6 : 1)) continue; let gone = 0;
    for (let x = f - 1; x <= f + 1; x++) if (x > 0 && x < 9 && !files[c][x]) gone++;
    m += (c ? 1 : -1) * gone * 14;
  }
  const ph = Math.min(24, phase); const v = Math.round((m * ph + e * (24 - ph)) / 24);
  return (side ? -v : v) + 8;
}

const spent = () => { if (++nodes > limit || (!(nodes & 1023) && Date.now() > until)) stop = true; return stop; };
function sortFrom(i, end) { let at = i; for (let j = i + 1; j < end; j++) if (rank[j] > rank[at]) at = j; if (at !== i) { const m = list[i]; const r = rank[i]; list[i] = list[at]; rank[i] = rank[at]; list[at] = m; rank[at] = r; } }

function quiet(alpha, beta, ply) { // captures to their end, so a trade is never judged half way
  if (spent()) return 0;
  const check = checked(); let best = -MATE + ply;
  if (!check) { best = evaluate(); if (best >= beta || ply > MAX - 4) return best; if (best > alpha) alpha = best; }
  else if (ply > MAX - 4) return evaluate();
  const at = ply * 256; const end = generate(at, !check);
  for (let i = at; i < end; i++) { const m = list[i]; rank[i] = CAP(m) ? 1000 + MG[CAP(m) & 7] * 10 - MG[b[FROM(m)] & 7] : PROMO(m) * 100; }
  const stand = best;
  for (let i = at; i < end; i++) {
    sortFrom(i, end); const m = list[i];
    if (!check) { if (stand + MG[CAP(m) & 7] + (PROMO(m) ? 800 : 0) + 180 < alpha) continue; if (MG[b[FROM(m)] & 7] > MG[CAP(m) & 7] && exchange(m) < 0) continue; }
    if (!make(m)) continue;
    const s = -quiet(-beta, -alpha, ply + 1); unmake(); if (stop) return 0;
    if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
  }
  return best;
}

function search(depth, alpha, beta, ply, canPass) {
  if (half >= 100 && !checked()) return 0;
  for (let i = pn - 2; i >= 0 && i >= pn - half; i -= 2) if (pLo[i] === lo && pHi[i] === hi) return 0; // the same position again: a draw
  if (before && (before.get(keyOf()) || 0) > 1) return 0;
  const check = checked(); if (check) depth++;
  if (depth <= 0) return quiet(alpha, beta, ply);
  if (spent()) return 0; if (ply > MAX - 6) return evaluate();
  const slot = lo & (SIZE - 1); let first = 0; const pv = beta - alpha > 1;
  if (tLo[slot] === lo && tHi[slot] === hi && tKind[slot]) {
    first = tMove[slot];
    if (!pv && tInfo[slot] >= depth) { let s = tScore[slot]; if (s > MATE - 1000) s -= ply; else if (s < -MATE + 1000) s += ply; if (tKind[slot] === 1 || (tKind[slot] === 2 && s >= beta) || (tKind[slot] === 3 && s <= alpha)) return s; }
  }
  pLo[pn] = lo; pHi[pn++] = hi;
  if (!check && !pv && Math.abs(beta) < MATE - 1000) {
    const now = evaluate();
    if (depth <= 3 && now - 110 * depth >= beta) { pn--; return now; }
    // Far ahead even after passing: this line needs no closer look (not in an end game with only pawns, where having to move can lose).
    if (canPass && depth >= 3 && now >= beta && phase > 2) {
      const e0 = ep; lo ^= ZE[ep + 1] ^ ZE[0] ^ ZS[0]; hi ^= ZE[ep + 129] ^ ZE[128] ^ ZS[1]; ep = -1; side ^= 1;
      const s = -search(depth - 3 - (depth >> 2), -beta, -beta + 1, ply + 1, false);
      side ^= 1; ep = e0; lo ^= ZE[ep + 1] ^ ZE[0] ^ ZS[0]; hi ^= ZE[ep + 129] ^ ZE[128] ^ ZS[1];
      if (stop) { pn--; return 0; } if (s >= beta) { pn--; return s > MATE - 1000 ? beta : s; }
    }
  }
  const at = ply * 256; const end = generate(at, false); const k = ply * 2;
  for (let i = at; i < end; i++) {
    const m = list[i]; const c = CAP(m);
    rank[i] = m === first ? 1e9 : c ? 1e6 + MG[c & 7] * 10 - MG[b[FROM(m)] & 7] : PROMO(m) ? 9e5 : m === killer[k] ? 8e5 : m === killer[k + 1] ? 7e5 : hist[(b[FROM(m)] << 7) | TO(m)];
  }
  let best = -Infinity; let pick = 0; let done = 0; const was = alpha;
  for (let i = at; i < end; i++) {
    sortFrom(i, end); const m = list[i]; const p = b[FROM(m)]; const calm = !CAP(m) && !PROMO(m);
    if (!make(m)) continue; done++;
    let s;
    if (done === 1) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
    else {
      const less = depth >= 3 && done > 3 && calm && !check && !checked() ? 1 + (done > 10 ? 1 : 0) + (depth > 6 ? 1 : 0) : 0;
      s = -search(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
      if (s > alpha && less) s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
      if (s > alpha && s < beta) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
    }
    unmake(); if (stop) { pn--; return 0; }
    if (s > best) { best = s; pick = m; if (s > alpha) { alpha = s; if (s >= beta) { if (calm) { if (killer[k] !== m) { killer[k + 1] = killer[k]; killer[k] = m; } hist[(p << 7) | TO(m)] = Math.min(6e5, hist[(p << 7) | TO(m)] + depth * depth); } break; } } }
  }
  pn--;
  if (!done) return check ? -MATE + ply : 0;
  tLo[slot] = lo; tHi[slot] = hi; tMove[slot] = pick; tInfo[slot] = depth; tKind[slot] = best >= beta ? 2 : best > was ? 1 : 3; tScore[slot] = best > MATE - 1000 ? best + ply : best < -MATE + 1000 ? best - ply : best;
  return best;
}

// The best of some first moves, deeper and deeper: { move, score, depth }. What is found when the count runs out stays.
function deepen(moves, { depth, count, ms }) {
  let order = [...moves]; let out = null; limit = nodes + count; until = Date.now() + ms; stop = false;
  for (let d = 1; d <= depth; d++) {
    let alpha = -Infinity; let pick = 0; const scores = new Map();
    pLo[0] = lo; pHi[0] = hi; pn = 1;
    for (const m of order) {
      make(m); let s;
      if (!pick) s = -search(d - 1, -Infinity, Infinity, 1, true);
      else { s = -search(d - 1, -alpha - 1, -alpha, 1, true); if (!stop && s > alpha) s = -search(d - 1, -Infinity, -alpha, 1, true); }
      unmake(); if (stop) break;
      scores.set(m, s); if (!pick || s > alpha) { alpha = s; pick = m; }
    }
    if (pick && (!stop || !out || (pick !== out.move && alpha > out.score))) out = { move: pick, score: alpha, depth: stop && out ? out.depth : d };
    if (stop || Math.abs(alpha) > MATE - d - 1) break; // a mate found: looking further changes nothing
    order = [pick, ...order.filter((m) => m !== pick).sort((x, y) => (scores.get(y) ?? -Infinity) - (scores.get(x) ?? -Infinity))];
  }
  return out || { move: order[0], score: 0, depth: 0 };
}
const same = (m, x) => small(FROM(m)) === x.from && small(TO(m)) === x.to && (PROMO(m) || 0) === (x.promo ? LETTERS[x.promo.toLowerCase()] : 0);
const plain = (m) => ({ from: small(FROM(m)), to: small(TO(m)), promo: PROMO(m) ? 'pnbrqk'[PROMO(m) - 1] : '' });
function legalList() { const end = generate(0, false); const out = []; for (let i = 0; i < end; i++) { const m = list[i]; if (make(m)) { unmake(); out.push(m); } } return out; }
// How the game would go on after a move, from the table (only what this look found): [{ from, to, promo }...]
function lineAfter(m, max) {
  const out = []; let n = 0; if (!make(m)) return out; n++;
  while (out.length < max) { const slot = lo & (SIZE - 1); const x = tMove[slot]; if (tLo[slot] !== lo || tHi[slot] !== hi || !tKind[slot] || !x || !legalList().includes(x)) break; out.push(plain(x)); make(x); n++; }
  while (n--) unmake();
  return out;
}
// The most the side to move can win at once by taking something.
function loot() { let most = 0; for (const m of legalList()) if (CAP(m)) most = Math.max(most, exchange(m)); return most; }

// Looks at a position. played: also this move (from rules.js legalMoves); second: also the best move besides the best
// one; seen: the positions the game had before, for draws by repetition. Gives { best, second, played }, each
// { move: { from, to, promo }, score (centipawns for the side to move, mates near MATE_SCORE), depth, line }, and
// offer: how much the played move gives away that was not to be taken before it (a sacrifice), in centipawns.
export function analyse(pos, { played = null, second = false, depth = 12, count = 60000, ms = 2500, seen = [] } = {}) {
  before = seen.length > 1 ? new Map() : null; if (before) for (const p of seen) { load(p); before.set(keyOf(), (before.get(keyOf()) || 0) + 1); }
  load(pos); tKind.fill(0); killer.fill(0); hist.fill(0); nodes = 0;
  const all = legalList(); if (!all.length) return { best: null, second: null, played: null, offer: 0, won: 0 };
  const show = (r) => ({ move: plain(r.move), score: r.score, depth: r.depth, line: lineAfter(r.move, 4) });
  const first = deepen(all, { depth, count, ms }); const out = { best: show(first), second: null, played: null, offer: 0, won: 0 };
  const mine = played ? all.find((m) => same(m, played)) : 0; const again = { depth: Math.max(1, first.depth), count: Math.round(count * 0.8), ms };
  if (mine) out.played = mine === first.move ? out.best : show(deepen([mine], again));
  if (second && all.length > 1) out.second = show(deepen(all.filter((m) => m !== first.move), again));
  if (mine) {
    out.won = exchange(mine) * (CAP(mine) ? 1 : 0);
    if (!checked()) { side ^= 1; const e0 = ep; ep = -1; const was = loot(); side ^= 1; ep = e0; make(mine); const now = loot(); unmake(); out.offer = now - MG[CAP(mine) & 7] - was - (PROMO(mine) ? MG[PROMO(mine)] - MG[P] : 0); }
  }
  return out;
}
// Every position some moves ahead, counted: the check that this board follows the rules (chess-search.test.mjs).
export function countMoves(pos, depth) {
  load(pos);
  const go = (d, ply) => { const at = ply * 256; const end = generate(at, false); let n = 0; for (let i = at; i < end; i++) if (make(list[i])) { n += d > 1 ? go(d - 1, ply + 1) : 1; unmake(); } return n; };
  return go(depth, 0);
}
