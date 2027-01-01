// The rules of chess, exactly (FIDE Laws of Chess): every legal move and nothing else, so no model can make an
// impossible move, an impossible win or an impossible loss. Castling (not out of, through or into check), en
// passant, promotion, check, checkmate, stalemate, threefold repetition, the 50-move rule and insufficient material.
// Pure functions, no DOM: the board in the app (public/chessview.js), the model's moves (public/chessgame.js) and the
// checks (scripts/checks/chess.test.mjs, which counts the moves of known positions: "perft") all use this file.
//
// A position: { board: [64 pieces or ''], turn: 'w'|'b', castling: 'KQkq' (or part of it, '' for none), ep: square
// index or -1, half: moves since the last capture or pawn move, full: move number }. Squares: 0 = a1, 7 = h1,
// 56 = a8, 63 = h8. Pieces: PNBRQK (White), pnbrqk (Black).
// A move: { from, to, piece, captured, promo, flags } with flags: 'n' normal, 'c' capture, 'b' pawn two squares,
// 'e' en passant, 'k' castles king side, 'q' castles queen side, 'p' promotion (with 'pc' for a capture).

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
export const sqName = (i) => `${FILES[i & 7]}${(i >> 3) + 1}`;
export const sqIndex = (name) => { const m = /^([a-h])([1-8])$/.exec(String(name || '')); return m ? FILES.indexOf(m[1]) + (Number(m[2]) - 1) * 8 : -1; };
export const colorOf = (p) => (!p ? '' : p === p.toUpperCase() ? 'w' : 'b');
export const other = (c) => (c === 'w' ? 'b' : 'w');
const fileOf = (i) => i & 7;
const rankOf = (i) => i >> 3;

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const at = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

// ---------------------------------------------------------------- FEN
export function parseFen(fen) {
  const parts = String(fen || '').trim().split(/\s+/);
  if (parts.length < 4) throw new Error('Not a FEN position.');
  const board = new Array(64).fill('');
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('A FEN board needs 8 ranks.');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/[1-8]/.test(ch)) { f += Number(ch); continue; }
      if (!/[pnbrqkPNBRQK]/.test(ch) || f > 7) throw new Error('Bad FEN board.');
      board[(7 - r) * 8 + f] = ch; f++;
    }
    if (f !== 8) throw new Error('Bad FEN rank.');
  }
  if (!/^[wb]$/.test(parts[1])) throw new Error('Bad FEN side to move.');
  const castling = parts[2] === '-' ? '' : parts[2].replace(/[^KQkq]/g, '');
  const ep = parts[3] === '-' ? -1 : sqIndex(parts[3]);
  if (parts[3] !== '-' && ep < 0) throw new Error('Bad FEN en passant square.');
  const pos = { board, turn: parts[1], castling, ep, half: Math.max(0, Math.floor(Number(parts[4]) || 0)), full: Math.max(1, Math.floor(Number(parts[5]) || 1)) };
  if (board.filter((p) => p === 'K').length !== 1 || board.filter((p) => p === 'k').length !== 1) throw new Error('Each side needs exactly one king.');
  return pos;
}
export function toFen(pos) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = ''; let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r * 8 + f];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p;
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${pos.turn} ${pos.castling || '-'} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.half} ${pos.full}`;
}

// ---------------------------------------------------------------- attacks
// Is square sq attacked by a piece of colour by?
export function attacked(board, sq, by) {
  const f = fileOf(sq); const r = rankOf(sq);
  const pawn = by === 'w' ? 'P' : 'p';
  const dr = by === 'w' ? -1 : 1; // a white pawn attacks upward, so it stands one rank below
  for (const df of [-1, 1]) { const i = at(f + df, r + dr); if (i >= 0 && board[i] === pawn) return true; }
  const n = by === 'w' ? 'N' : 'n';
  for (const [a, b] of KNIGHT) { const i = at(f + a, r + b); if (i >= 0 && board[i] === n) return true; }
  const k = by === 'w' ? 'K' : 'k';
  for (const [a, b] of KING) { const i = at(f + a, r + b); if (i >= 0 && board[i] === k) return true; }
  const rq = by === 'w' ? 'RQ' : 'rq';
  for (const [a, b] of ROOK_DIRS) {
    for (let s = 1; ; s++) { const i = at(f + a * s, r + b * s); if (i < 0) break; const p = board[i]; if (!p) continue; if (rq.includes(p)) return true; break; }
  }
  const bq = by === 'w' ? 'BQ' : 'bq';
  for (const [a, b] of BISHOP_DIRS) {
    for (let s = 1; ; s++) { const i = at(f + a * s, r + b * s); if (i < 0) break; const p = board[i]; if (!p) continue; if (bq.includes(p)) return true; break; }
  }
  return false;
}
export const kingSquare = (board, c) => board.indexOf(c === 'w' ? 'K' : 'k');
export const inCheck = (pos, c = pos.turn) => attacked(pos.board, kingSquare(pos.board, c), other(c));

// ---------------------------------------------------------------- move generation
function pseudoMoves(pos) {
  const out = [];
  const { board, turn } = pos;
  const add = (from, to, flags, promo = '') => out.push({ from, to, piece: board[from], captured: flags === 'e' ? (turn === 'w' ? 'p' : 'P') : board[to], promo, flags });
  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (!p || colorOf(p) !== turn) continue;
    const f = fileOf(from); const r = rankOf(from);
    const t = p.toLowerCase();
    if (t === 'p') {
      const dir = turn === 'w' ? 1 : -1;
      const startRank = turn === 'w' ? 1 : 6;
      const lastRank = turn === 'w' ? 7 : 0;
      const one = at(f, r + dir);
      const promos = (to, capture) => { for (const q of 'qrbn') add(from, to, capture ? 'pc' : 'p', turn === 'w' ? q.toUpperCase() : q); };
      if (one >= 0 && !board[one]) {
        if (rankOf(one) === lastRank) promos(one, false);
        else {
          add(from, one, 'n');
          const two = at(f, r + 2 * dir);
          if (r === startRank && !board[two]) add(from, two, 'b');
        }
      }
      for (const df of [-1, 1]) {
        const to = at(f + df, r + dir);
        if (to < 0) continue;
        if (board[to] && colorOf(board[to]) !== turn) { if (rankOf(to) === lastRank) promos(to, true); else add(from, to, 'c'); }
        else if (to === pos.ep && !board[to]) add(from, to, 'e');
      }
      continue;
    }
    if (t === 'n' || t === 'k') {
      for (const [a, b] of t === 'n' ? KNIGHT : KING) {
        const to = at(f + a, r + b);
        if (to < 0) continue;
        if (!board[to]) add(from, to, 'n');
        else if (colorOf(board[to]) !== turn) add(from, to, 'c');
      }
      if (t === 'k') {
        // Castling: the rights still there, the squares between empty, and the king not in, through or into check.
        const home = turn === 'w' ? 4 : 60;
        const enemy = other(turn);
        if (from === home && !attacked(board, home, enemy)) {
          const rook = turn === 'w' ? 'R' : 'r';
          const [kRight, qRight] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'];
          if (pos.castling.includes(kRight) && board[home + 3] === rook && !board[home + 1] && !board[home + 2]
            && !attacked(board, home + 1, enemy) && !attacked(board, home + 2, enemy)) add(from, home + 2, 'k');
          if (pos.castling.includes(qRight) && board[home - 4] === rook && !board[home - 1] && !board[home - 2] && !board[home - 3]
            && !attacked(board, home - 1, enemy) && !attacked(board, home - 2, enemy)) add(from, home - 2, 'q');
        }
      }
      continue;
    }
    const dirs = t === 'r' ? ROOK_DIRS : t === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
    for (const [a, b] of dirs) {
      for (let s = 1; ; s++) {
        const to = at(f + a * s, r + b * s);
        if (to < 0) break;
        if (!board[to]) { add(from, to, 'n'); continue; }
        if (colorOf(board[to]) !== turn) add(from, to, 'c');
        break;
      }
    }
  }
  return out;
}

const CASTLE_ROOKS = { 0: 'Q', 7: 'K', 56: 'q', 63: 'k' };
// The position after a move (the move is trusted: use legalMoves to get one). Returns a new position.
export function makeMove(pos, mv) {
  const board = pos.board.slice();
  const turn = pos.turn;
  board[mv.to] = mv.promo || board[mv.from];
  board[mv.from] = '';
  if (mv.flags === 'e') board[mv.to + (turn === 'w' ? -8 : 8)] = '';
  if (mv.flags === 'k') { board[mv.to - 1] = board[mv.to + 1]; board[mv.to + 1] = ''; }
  if (mv.flags === 'q') { board[mv.to + 1] = board[mv.to - 2]; board[mv.to - 2] = ''; }
  let castling = pos.castling;
  if (mv.piece === 'K') castling = castling.replace(/[KQ]/g, '');
  if (mv.piece === 'k') castling = castling.replace(/[kq]/g, '');
  for (const sq of [mv.from, mv.to]) if (CASTLE_ROOKS[sq]) castling = castling.replace(CASTLE_ROOKS[sq], '');
  const pawn = mv.piece.toLowerCase() === 'p';
  return {
    board,
    turn: other(turn),
    castling,
    ep: mv.flags === 'b' ? (mv.from + mv.to) / 2 : -1,
    half: pawn || mv.captured ? 0 : pos.half + 1,
    full: pos.full + (turn === 'b' ? 1 : 0),
  };
}

// Every legal move: the pseudo-legal ones that do not leave the mover's own king in check.
export function legalMoves(pos) {
  return pseudoMoves(pos).filter((mv) => {
    const next = makeMove(pos, mv);
    return !attacked(next.board, kingSquare(next.board, pos.turn), next.turn);
  });
}

// Counting leaf positions to a depth: the standard check that move generation is exactly right.
export function perft(pos, depth) {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const mv of moves) n += perft(makeMove(pos, mv), depth - 1);
  return n;
}

// ---------------------------------------------------------------- notation
// Standard Algebraic Notation: Nf3, exd5, O-O, e8=Q+, Raxd1#.
export function toSan(pos, mv, legal = legalMoves(pos)) {
  let san;
  if (mv.flags === 'k') san = 'O-O';
  else if (mv.flags === 'q') san = 'O-O-O';
  else {
    const t = mv.piece.toUpperCase();
    const capture = !!mv.captured;
    if (t === 'P') san = `${capture ? `${FILES[fileOf(mv.from)]}x` : ''}${sqName(mv.to)}${mv.promo ? `=${mv.promo.toUpperCase()}` : ''}`;
    else {
      // The same kind of piece that can also go there: say which one by its file, its rank, or both.
      const twins = legal.filter((o) => o.piece === mv.piece && o.to === mv.to && o.from !== mv.from);
      let dis = '';
      if (twins.length) {
        const sameFile = twins.some((o) => fileOf(o.from) === fileOf(mv.from));
        const sameRank = twins.some((o) => rankOf(o.from) === rankOf(mv.from));
        if (!sameFile) dis = FILES[fileOf(mv.from)];
        else if (!sameRank) dis = String(rankOf(mv.from) + 1);
        else dis = sqName(mv.from);
      }
      san = `${t}${dis}${capture ? 'x' : ''}${sqName(mv.to)}`;
    }
  }
  const next = makeMove(pos, mv);
  if (inCheck(next)) san += legalMoves(next).length ? '+' : '#';
  return san;
}
export const toUci = (mv) => `${sqName(mv.from)}${sqName(mv.to)}${mv.promo ? mv.promo.toLowerCase() : ''}`;

// A move written by a person or a model, in any common way: SAN ("Nf3", "exd5", "O-O", "e8=Q", with or without + # ! ?),
// long algebraic ("e2-e4", "Ng1-f3", "e7e8q"), coordinates ("e2e4"), "0-0" with zeros. Returns the legal move, or
// null when the text names no legal move (or more than one).
export function parseMove(pos, text, legal = legalMoves(pos)) {
  let raw = String(text || '').trim().replace(/[!?]+$/, '').replace(/[+#]+$/, '').replace(/\s+/g, '').replace(/^\d+\.+/, '');
  if (!raw) return null;
  raw = raw.replace(/[‐‑–\u2014−]/g, '-').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));
  const castle = raw.replace(/0/g, 'O').replace(/o/g, 'O');
  if (/^O-?O-?O$/.test(castle)) return legal.find((m) => m.flags === 'q') || null;
  if (/^O-?O$/.test(castle)) return legal.find((m) => m.flags === 'k') || null;
  const uci = /^([a-h][1-8])-?x?([a-h][1-8])=?([qrbnQRBN])?$/.exec(raw);
  if (uci) {
    const from = sqIndex(uci[1]); const to = sqIndex(uci[2]);
    const want = uci[3] ? uci[3].toLowerCase() : '';
    const hits = legal.filter((m) => m.from === from && m.to === to && (!m.promo ? !want : m.promo.toLowerCase() === (want || 'q')));
    if (hits.length) return hits[0];
  }
  // SAN, exactly as this position writes it (case matters: "Bc4" is a bishop, "bc4" a pawn on the b-file).
  const plain = (s) => s.replace(/[+#]/g, '').replace(/=/g, '');
  const sans = legal.map((m) => ({ m, san: plain(toSan(pos, m, legal)) }));
  const exact = sans.filter((x) => x.san === raw.replace(/=/g, ''));
  if (exact.length === 1) return exact[0].m;
  // Long algebraic with a piece letter ("Ng1-f3", "Ng1f3", "Qd1xh5").
  const lan = /^([NBRQK])([a-h][1-8])[-x]?([a-h][1-8])$/i.exec(raw);
  if (lan) {
    const from = sqIndex(lan[2].toLowerCase()); const to = sqIndex(lan[3].toLowerCase());
    const hit = legal.find((m) => m.from === from && m.to === to && m.piece.toUpperCase() === lan[1].toUpperCase());
    if (hit) return hit;
  }
  // Without the capture mark or with a missing or added one ("Nxf3" for "Nf3", "exd5" written "ed5").
  const loose = (s) => s.replace(/x/g, '').replace(/-/g, '');
  const noX = sans.filter((x) => loose(x.san) === loose(raw.replace(/=/g, '')));
  if (noX.length === 1) return noX[0].m;
  // A piece letter in lower case ("nf3", "qh5"): only when it can mean nothing else.
  const upper = raw[0] && /[nrqk]/.test(raw[0]) ? raw[0].toUpperCase() + raw.slice(1) : '';
  if (upper) { const u = sans.filter((x) => loose(x.san) === loose(upper)); if (u.length === 1) return u[0].m; }
  if (raw[0] === 'b' && raw.length >= 3) { // "bc4": a pawn on the b-file can't go to c4 without taking, so a bishop
    const pawnRead = sans.filter((x) => loose(x.san) === loose(raw));
    const bishopRead = sans.filter((x) => loose(x.san) === loose(`B${raw.slice(1)}`));
    if (!pawnRead.length && bishopRead.length === 1) return bishopRead[0].m;
  }
  return null;
}

// ---------------------------------------------------------------- the end of the game
// Not enough to checkmate by any series of legal moves: K v K, K+B v K, K+N v K, and only bishops on squares of one colour.
export function insufficientMaterial(board) {
  const pieces = [];
  for (let i = 0; i < 64; i++) if (board[i] && board[i].toLowerCase() !== 'k') pieces.push({ p: board[i], i });
  if (!pieces.length) return true;
  if (pieces.some((x) => 'pqr'.includes(x.p.toLowerCase()))) return false;
  if (pieces.length === 1) return true; // one minor piece
  if (pieces.every((x) => x.p.toLowerCase() === 'b')) {
    const shade = (i) => (fileOf(i) + rankOf(i)) % 2;
    return pieces.every((x) => shade(x.i) === shade(pieces[0].i));
  }
  return false;
}
// Can colour c still checkmate at all with what it has (for a flag fall: the side out of time only loses when the
// other side could still mate)? A lone king can't; K+N or K+B alone can't force it, but can mate with the other side's
// help, so FIDE scores those a win too. Only a bare king, or nothing that could ever give mate, is a draw.
export function canEverMate(board, c) {
  const mine = [];
  for (let i = 0; i < 64; i++) if (board[i] && colorOf(board[i]) === c && board[i].toLowerCase() !== 'k') mine.push(board[i].toLowerCase());
  return mine.length > 0;
}
// The repetition key: what makes two positions the same (pieces, side to move, castling rights, and en passant only
// when a capture there is really possible).
export function positionKey(pos) {
  const epReal = pos.ep >= 0 && legalMoves(pos).some((m) => m.flags === 'e');
  return `${toFen(pos).split(' ').slice(0, 3).join(' ')} ${epReal ? sqName(pos.ep) : '-'}`;
}

// ---------------------------------------------------------------- a game: the start position and the moves
// Replays the moves (SAN) from the start and says how things stand. Throws when a move is not legal, so a saved game
// that was tampered with can't come back with an impossible position.
export function replay(fen0, sans) {
  let pos = parseFen(fen0 || START_FEN);
  const keys = [positionKey(pos)];
  const moves = [];
  for (const san of sans || []) {
    const legal = legalMoves(pos);
    const mv = parseMove(pos, san, legal);
    if (!mv) throw new Error(`Illegal move in the saved game: ${san}`);
    moves.push({ ...mv, san: toSan(pos, mv, legal), uci: toUci(mv) });
    pos = makeMove(pos, mv);
    keys.push(positionKey(pos));
  }
  return { pos, moves, keys };
}
// How the position stands: { over, winner: 'w'|'b'|null, reason } where reason is one of checkmate, stalemate,
// repetition, fifty, material; or { over: false, check }.
export function status(pos, keys = []) {
  const legal = legalMoves(pos);
  const check = inCheck(pos);
  if (!legal.length) return check ? { over: true, winner: other(pos.turn), reason: 'checkmate' } : { over: true, winner: null, reason: 'stalemate' };
  if (insufficientMaterial(pos.board)) return { over: true, winner: null, reason: 'material' };
  const now = keys.at(-1);
  if (now && keys.filter((k) => k === now).length >= 3) return { over: true, winner: null, reason: 'repetition' };
  if (pos.half >= 100) return { over: true, winner: null, reason: 'fifty' };
  return { over: false, check };
}

// PGN for the game, for copying or saving.
export function toPgn({ white = 'White', black = 'Black', result = '*', date = new Date(), sans = [], fen0 = '', onTime = false } = {}) {
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  const tags = [['Event', 'Comedy Harness game'], ['Site', 'Comedy Harness'], ['Date', d], ['White', white], ['Black', black], ['Result', result]];
  if (fen0 && fen0 !== START_FEN) tags.push(['SetUp', '1'], ['FEN', fen0]);
  if (onTime) tags.push(['Termination', 'time forfeit']);
  const fenParts = fen0 ? fen0.trim().split(/\s+/) : [];
  const blackFirst = fenParts[1] === 'b';
  const startNo = Number(fenParts[5]) || 1;
  let body = '';
  sans.forEach((san, i) => {
    const ply = i + (blackFirst ? 1 : 0);
    const no = startNo + Math.floor(ply / 2);
    if (ply % 2 === 0) body += `${no}. ${san} `;
    else body += `${i === 0 ? `${no}... ` : ''}${san} `;
  });
  return `${tags.map(([k, v]) => `[${k} "${String(v).replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, "'")}"]`).join('\n')}\n\n${(body + result).trim()}\n`;
}

// What a person or a model can read: the board as text, White at the bottom.
export function boardText(pos, from = 'w') {
  const rows = [];
  const ranks = from === 'w' ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = from === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  for (const r of ranks) rows.push(`${r + 1} ${files.map((f) => pos.board[r * 8 + f] || '.').join(' ')}`);
  rows.push(`  ${files.map((f) => FILES[f]).join(' ')}`);
  return rows.join('\n');
}
export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
