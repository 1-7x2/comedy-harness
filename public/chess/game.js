// A chess game in a chat (no DOM): the choices before it starts, whose turn it is, the clocks, the moves, the result,
// and what the model is asked on its turn and how its answer is read. The board (public/chessview.js) draws it; the
// rules (rules.js) decide what is legal. The model never moves on the user's turn, and only a legal move counts:
// anything else is refused and asked again, and after three misses the harness plays a move for it (engine.js) so
// the game always goes on to its real end. Only the user ends a game early (End Match), or the rules do.
import { START_FEN, replay, status, legalMoves, toSan, parseMove, boardText, toPgn, toFen, other, canEverMate, colorOf, sqName, inCheck, PIECE_NAMES, parseFen, makeMove, positionKey } from './rules.js';
import { positionFacts, material } from './engine.js';
import { openingAt } from './openings.js';

// Like chess.com's list. [id, minutes, increment seconds]; '0' is no timer.
export const TIME_CONTROLS = {
  none: [['0', 0, 0]],
  bullet: [['1|0', 1, 0], ['1|1', 1, 1], ['2|1', 2, 1]],
  blitz: [['3|2', 3, 2], ['5|0', 5, 0], ['5|5', 5, 5]],
  rapid: [['10|0', 10, 0], ['15|10', 15, 10], ['30|0', 30, 0], ['10|5', 10, 5], ['20|0', 20, 0], ['60|0', 60, 0]],
};
export const DEFAULT_TIME = '10|0';
export const timeOf = (id) => Object.values(TIME_CONTROLS).flat().find((x) => x[0] === id) || null;
// "10 min", "15 | 10", "No Timer" (the words are translated by the page)
export const timeLabel = (id) => { const t = timeOf(id); if (!t || !t[1]) return 'No Timer'; return t[2] ? `${t[1]} | ${t[2]}` : `${t[1]}min`; };
// The time and colour asked for ("/chess black 5", "3+2", "no timer"; start_chess { color, minutes }), when said.
// loose: a bare number is the minutes (the slash command); in a sentence only "5 min" is.
export function chessPick(words = '', args = {}, loose = false) {
  const t = String(words || '').toLowerCase();
  const pick = {};
  const color = String(args.color || (/\bblack\b/.test(t) ? 'black' : /\bwhite\b/.test(t) ? 'white' : /\brandom\b/.test(t) ? 'random' : '')).toLowerCase();
  if (['white', 'w'].includes(color)) pick.color = 'w'; else if (['black', 'b'].includes(color)) pick.color = 'b'; else if (color === 'random') pick.color = 'random';
  const inc = t.match(/\b(\d{1,2})\s*[+|]\s*(\d{1,2})\b/);
  const given = args.minutes != null && args.minutes !== '' && Number.isFinite(Number(args.minutes));
  const min = given ? Number(args.minutes) : Number((t.match(loose ? /(?:^|\s)(\d{1,3})(?:\s*(?:m|mins?|minutes?))?(?=\s|$)/ : /\b(\d{1,3})\s*-?\s*(?:m|mins?|minutes?)\b/) || [])[1] ?? NaN);
  if (/\b(no|without)\s+(timer|clock|time limit)\b|\b(untimed|unlimited)\b/.test(t) || min === 0) pick.time = '0';
  else if (inc && timeOf(`${Number(inc[1])}|${Number(inc[2])}`)) pick.time = `${Number(inc[1])}|${Number(inc[2])}`;
  else if (min > 0) pick.time = Object.values(TIME_CONTROLS).flat().filter((x) => x[1] && !x[2]).sort((a, b) => Math.abs(a[1] - min) - Math.abs(b[1] - min))[0][0];
  return pick;
}
const MAX_TRIES = 3;

const rid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
// A new game, waiting for the user's choices. opts: { color: 'w'|'b'|'random' (the user's side), time: id }.
export function newGame(opts = {}) {
  const time = timeOf(opts.time) ? opts.time : DEFAULT_TIME;
  const color = ['w', 'b', 'random'].includes(opts.color) ? opts.color : 'w';
  return { v: 1, id: rid(), phase: 'setup', pick: { time, color }, user: '', fen0: START_FEN, sans: [], by: [], clock: null, result: null, mercy: false, say: '', opponent: opts.opponent || null, created: Date.now() };
}
// The user pressed Play: sides chosen (random picks one), clocks set.
export function startGame(g, { now = Date.now(), random = Math.random, opponent = null } = {}) {
  g.user = g.pick.color === 'random' ? (random() < 0.5 ? 'w' : 'b') : g.pick.color;
  const t = timeOf(g.pick.time);
  g.clock = t && t[1] ? { base: t[1] * 60000, inc: t[2] * 1000, w: t[1] * 60000, b: t[1] * 60000, at: 0 } : null;
  g.phase = 'play'; g.sans = []; g.by = []; g.result = null; g.say = ''; g.started = now; g.paused = false;
  if (opponent) g.opponent = opponent;
  return g;
}
export const modelSide = (g) => (g.user ? other(g.user) : '');
export function view(g) {
  const r = replay(g.fen0, g.sans);
  return { ...r, st: status(r.pos, r.keys), legal: legalMoves(r.pos) };
}
export const turnOf = (g) => replay(g.fen0, g.sans).pos.turn;
export const isModelTurn = (g) => g.phase === 'play' && !g.paused && turnOf(g) === modelSide(g);
export const isUserTurn = (g) => g.phase === 'play' && !g.paused && turnOf(g) === g.user;

// ---------------------------------------------------------------- clocks
// A side's clock runs from the moment both sides have made their first move (as on chess.com), while the game is on.
const running = (g) => !!g.clock && g.phase === 'play' && !g.paused && g.sans.length >= 2 && g.clock.at > 0;
export function clocks(g, now = Date.now()) {
  if (!g.clock) return null;
  const side = running(g) ? turnOf(g) : '';
  const left = { w: g.clock.w, b: g.clock.b };
  if (side) left[side] = Math.max(0, left[side] - (now - g.clock.at));
  return { ...left, side };
}
// Someone's time ran out: the game ends (a draw when the other side has nothing left to mate with).
export function checkFlag(g, now = Date.now()) {
  const c = clocks(g, now);
  if (!c?.side || c[c.side] > 0) return false;
  g.clock[c.side] = 0;
  const pos = replay(g.fen0, g.sans).pos;
  const winner = other(c.side);
  end(g, canEverMate(pos.board, winner) ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout-material' }, now);
  return true;
}
// Stops the clocks for now (the app closed, a model error); Resume starts them again from where they were.
export function pause(g, now = Date.now()) {
  if (g.phase !== 'play' || g.paused) return;
  const c = clocks(g, now);
  if (c) { g.clock.w = c.w; g.clock.b = c.b; g.clock.at = 0; }
  g.paused = true;
}
export function resume(g, now = Date.now()) {
  if (!g.paused) return;
  g.paused = false;
  if (g.clock && g.sans.length >= 2) g.clock.at = now;
}

// ---------------------------------------------------------------- moves
// Plays a move for the side to move. who: 'user' | 'model' | 'harness' (a move the harness made for a model that
// could not give a legal one). Returns the SAN, or throws when the move is not legal now.
export function play(g, move, who, now = Date.now()) {
  if (g.phase !== 'play') throw new Error('The game isn’t on.');
  if (checkFlag(g, now)) throw new Error('Time ran out.');
  const r = replay(g.fen0, g.sans);
  const legal = legalMoves(r.pos);
  const mv = typeof move === 'string' ? parseMove(r.pos, move, legal) : legal.find((m) => m.from === move.from && m.to === move.to && (m.promo || '').toLowerCase() === (move.promo || '').toLowerCase());
  if (!mv) throw new Error('That move isn’t legal.');
  const side = r.pos.turn;
  if ((who === 'user') !== (side === g.user)) throw new Error('It isn’t that side’s turn.');
  const san = toSan(r.pos, mv, legal);
  if (g.clock) {
    if (running(g)) { g.clock[side] = Math.max(0, g.clock[side] - (now - g.clock.at)) + g.clock.inc; }
    g.clock.at = g.sans.length + 1 >= 2 ? now : 0; // the clocks start once both sides have moved
  }
  g.sans.push(san); g.by.push(who);
  g.lastAt = now;
  const after = replay(g.fen0, g.sans);
  const st = status(after.pos, after.keys);
  if (st.over) end(g, { winner: st.winner, reason: st.reason }, now);
  return san;
}
export function end(g, result, now = Date.now()) {
  if (g.clock && running(g)) { const c = clocks(g, now); g.clock.w = c.w; g.clock.b = c.b; g.clock.at = 0; }
  g.phase = 'over'; g.result = result; g.ended = now; g.paused = false;
}
// End match: the user stops; it counts as their loss (resigning), as it would anywhere.
export const resign = (g, now = Date.now()) => end(g, { winner: modelSide(g), reason: 'resign' }, now);
// Take back: the user's last move and the model's answer to it, back to the user's turn.
export function takeback(g, now = Date.now()) {
  if (g.phase !== 'play') return false;
  const last = g.by.lastIndexOf('user');
  if (last < 0) return false;
  // Everything from the user's last move on goes: the position before it had the user to move.
  g.sans.length = last; g.by.length = last;
  if (g.late) g.late = g.late.filter((ply) => ply < last);
  if (g.clock) g.clock.at = g.sans.length >= 2 && !g.paused ? now : 0;
  g.takebacks = (g.takebacks || 0) + 1;
  g.say = '';
  return true;
}

// ---------------------------------------------------------------- the result in words (translated by the page)
export function resultLine(g, modelName) {
  const r = g.result; if (!r) return '';
  const youWon = r.winner && r.winner === g.user;
  const how = { checkmate: 'by checkmate', resign: 'by resignation', timeout: 'on time' }[r.reason] || '';
  if (r.winner) return youWon ? `You won ${how}` : `${modelName} won ${how}`;
  return { stalemate: 'Draw by stalemate', repetition: 'Draw by threefold repetition', fifty: 'Draw by the 50-move rule', material: 'Draw: not enough pieces left to checkmate', 'timeout-material': 'Draw: time ran out, but nothing is left that could checkmate' }[r.reason] || 'Draw';
}
export const resultScore = (g) => (!g.result ? '*' : !g.result.winner ? '1/2-1/2' : g.result.winner === 'w' ? '1-0' : '0-1');
export function pgn(g, modelName = 'Comedy Harness') {
  const you = 'Player';
  return toPgn({ white: g.user === 'w' ? you : modelName, black: g.user === 'b' ? you : modelName, result: resultScore(g), date: new Date(g.started || Date.now()), sans: g.sans, fen0: g.fen0, onTime: /^timeout/.test(g.result?.reason || '') });
}
// The other way: a game from a PGN file, this app's or any other's (comments, side lines and marks are left out; of
// several games, the first). A finished one can be looked through and reviewed; one without a result goes on from its
// last move, against the chat's model. You are the side called Player, else White.
export function pgnTags(text) {
  const tags = {};
  for (const line of String(text || '').replace(/^\uFEFF/, '').trimStart().split(/\r?\n/)) {
    const m = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/.exec(line);
    if (m) tags[m[1]] = m[2].replace(/\\(.)/g, '$1').trim(); else if (line.trim()) break;
  }
  return tags;
}
export function readPgn(text) {
  const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimStart();
  const tags = pgnTags(src); const fen0 = tags.FEN || START_FEN;
  let body = src.replace(/^(?:[ \t]*\[\w+\s+"(?:[^"\\]|\\.)*"\][ \t]*\n*)+/, '').split(/\n[ \t]*\[Event /)[0].replace(/^%.*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  for (let was = ''; was !== body;) { was = body; body = body.replace(/\([^()]*\)/g, ' '); }
  let pos; try { pos = parseFen(fen0); } catch { throw new Error('This file has no chess game that can be read.'); }
  const sans = []; const keys = [positionKey(pos)]; let score = '';
  for (const word of body.split(/\s+/)) {
    if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(word)) { score = word; break; }
    const san = word.replace(/^\d+\.+/, ''); if (!san || /^(?:\$\d+|\.+|e\.p\.|[!?]+)$/.test(san)) continue;
    const legal = legalMoves(pos); const mv = parseMove(pos, san, legal);
    if (!mv) throw new Error(sans.length ? 'The game in this file has a move that isn’t legal, so it can’t be opened.' : 'This file has no chess game that can be read.');
    if (sans.length >= 1200) throw new Error('The game in this file is too long to open.');
    sans.push(toSan(pos, mv, legal)); pos = makeMove(pos, mv); keys.push(positionKey(pos));
  }
  if (!sans.length) throw new Error('This file has no chess game that can be read.');
  const user = /^player$/i.test(tags.Black || '') ? 'b' : 'w'; const first = parseFen(fen0).turn;
  const day = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(tags.Date || ''); const started = day ? new Date(+day[1], +day[2] - 1, +day[3], 12).getTime() : 0;
  const g = { ...newGame({ color: user, time: '0' }), phase: 'play', user, fen0, sans, by: sans.map((_, i) => ((i % 2 === 0 ? first : other(first)) === user ? 'user' : 'model')), created: started, started, paused: true };
  const st = status(pos, keys); if (!score || score === '*') score = tags.Result || '*'; const onTime = /time/i.test(tags.Termination || '');
  const result = st.over ? { winner: st.winner, reason: st.reason } : score === '1-0' || score === '0-1' ? { winner: score === '1-0' ? 'w' : 'b', reason: onTime ? 'timeout' : 'resign' } : score === '1/2-1/2' ? { winner: null, reason: onTime ? 'timeout-material' : 'agreed' } : null;
  if (result) Object.assign(g, { phase: 'over', paused: false, result, ended: started, against: String((user === 'w' ? tags.Black : tags.White) || '').slice(0, 60) }); // (who played the other side: shown instead of the chat's model)
  return g;
}
// "1. e4 c5 2. c4 Nc6"
export function moveList(sans) {
  const out = [];
  for (let i = 0; i < sans.length; i += 2) out.push(`${i / 2 + 1}. ${sans[i]}${sans[i + 1] ? ` ${sans[i + 1]}` : ''}`);
  return out.join(' ');
}

// ---------------------------------------------------------------- the model's turn
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const CHESS_SYSTEM = (side, mercy, langLine = '') => [
  `You are playing a real game of chess against the user inside Comedy Harness, as ${side === 'w' ? 'White' : 'Black'}.`,
  mercy
    ? 'The user asked you to go easy on them. Still play real, legal chess and keep going until the game is over, but play relaxed: do not punish every mistake, prefer simple, friendly moves over crushing ones, and give them a chance. Never resign and never stop the game yourself.'
    : 'Play to win: give every move 100% of your effort and play the strongest move you can find. Never lose on purpose, never resign, never offer a draw, and never stop before the game is over.',
  'Comedy Harness keeps the board and checks every move against the official rules of chess (FIDE). Only a move from the list of legal moves counts; anything else is refused and you are asked again. Think about what the position needs (threats against you, pieces you can win, checks and checkmates) before you choose.',
  'Answer in exactly this form and nothing else:\nMOVE: <one move from the legal list, written exactly as it is listed>\nSAY: <optional: one short, friendly line to the user about the game, like a chess bot\'s chat bubble>',
  'The SAY line must be true on this board: talk about your move, the user\'s last move or the position as the notes describe them. Name only pieces that are really there ("Pieces on the board") or were just taken, and checks or captures only when the notes say so. The game is still going until Comedy Harness ends it, so never say "good game", "that was a game" or that someone won. Keep SAY to light chat (a reaction, a friendly taunt, encouragement), not an explanation: never claim what a move blocks, defends, protects, pins or forks, because that is easy to get wrong. When unsure, write a short general line or leave SAY out.',
  langLine,
].filter(Boolean).join('\n\n');
// The messages for the model's move. g: the game; tries: the answers it gave before that were not legal.
// seconds: how long it may take for this move (public/chess/turn.js).
export function movePrompt(g, { langLine = '', tries = [], now = Date.now(), seconds = 0 } = {}) {
  const r = replay(g.fen0, g.sans);
  const legal = legalMoves(r.pos);
  const me = r.pos.turn;
  const sans = legal.map((m) => toSan(r.pos, m, legal));
  const mat = material(r.pos.board);
  const c = clocks(g, now);
  const lastMv = r.moves.at(-1);
  const last = lastMv ? `The user just played ${g.sans.at(-1)}: ${moveWords(lastMv, 'their', 'your')}.` : 'The game starts: you make the first move.';
  const lead = mat[me] - mat[other(me)];
  const lines = [
    last,
    `The board (you are ${me === 'w' ? 'White, uppercase letters' : 'Black, lowercase letters'}; your side is at the bottom):\n${boardText(r.pos, me)}`,
    `FEN: ${toFen(r.pos)}`,
    `Moves so far: ${moveList(g.sans) || '(none)'}`,
    c ? `Clock: you ${mmss(c[me])}, the user ${mmss(c[other(me)])}${g.clock.inc ? ` (+${g.clock.inc / 1000}s a move)` : ''}.` : 'No clock.',
    `Pieces on the board: you have ${piecesWords(r.pos.board, me)}; the user has ${piecesWords(r.pos.board, other(me))}.`,
    `Material: you ${mat[me]}, the user ${mat[other(me)]} (${lead > 0 ? `you are ahead by ${lead}` : lead < 0 ? `you are behind by ${-lead}` : 'level'}). The game is still going (move ${r.pos.full}).`,
    ...positionFacts(r.pos, legal).map((x) => `Fact: ${x}`),
    ...(seconds ? [`You have ${seconds} seconds for this move. Decide quickly and answer at once.`] : []),
    `Legal moves (${sans.length}): ${sans.join(', ')}`,
  ];
  const messages = [{ role: 'system', content: CHESS_SYSTEM(me, g.mercy, langLine) }, { role: 'user', content: lines.join('\n') }];
  for (const t of tries) {
    messages.push({ role: 'assistant', content: t.text || '(no answer)' });
    messages.push({ role: 'user', content: `${t.why} Pick exactly one move from this list, written as listed: ${sans.join(', ')}\nAnswer with MOVE: <move> (and SAY: <line> if you like).` });
  }
  return messages;
}

// Reads the model's answer: { move (a legal move), say } or { why } when it named no legal move.
export function readAnswer(g, text) {
  const r = replay(g.fen0, g.sans);
  const legal = legalMoves(r.pos);
  const clean = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/[*`_]/g, '');
  const say = (/^\s*SAY\s*[:：]\s*(.+)$/im.exec(clean)?.[1] || '').trim().replace(/^["“']|["”']$/g, '').slice(0, 220);
  const named = /^\s*MOVE\s*[:：]\s*([^\s,;]+(?:\s*-\s*O(?:\s*-\s*O)?)?)/im.exec(clean)?.[1]?.replace(/\s+/g, '') || '';
  if (named) {
    const mv = parseMove(r.pos, named.replace(/[.,;:!]+$/, ''), legal);
    if (mv) return { move: mv, say };
    return { why: `“${named}” is not a legal move in this position.`, say };
  }
  // No MOVE line: one legal move named in the text is taken; more than one is a question back.
  const found = new Set();
  for (const tok of clean.split(/[\s,;()[\]{}"“”]+/)) {
    const t = tok.replace(/^\d+\.+/, '').replace(/[.!?:]+$/, '');
    if (t.length < 2 || t.length > 8) continue;
    const mv = parseMove(r.pos, t, legal);
    if (mv) found.add(toSan(r.pos, mv, legal));
  }
  if (found.size === 1) return { move: parseMove(r.pos, [...found][0], legal), say };
  return { why: found.size ? 'Your answer named more than one move.' : 'Your answer had no MOVE line with a legal move.', say };
}
export const MAX_MODEL_TRIES = MAX_TRIES;

// ---------------------------------------------------------------- the bot's line (its chat bubble)
const ORDER = ['k', 'q', 'r', 'b', 'n', 'p'];
// "king, queen, 2 rooks, bishop, 5 pawns"
export function piecesWords(board, side) {
  const n = { k: 0, q: 0, r: 0, b: 0, n: 0, p: 0 };
  for (const p of board) if (p && colorOf(p) === side) n[p.toLowerCase()]++;
  return ORDER.filter((t) => n[t]).map((t) => (n[t] === 1 ? PIECE_NAMES[t] : `${n[t]} ${PIECE_NAMES[t]}s`)).join(', ');
}
// A move in words: "their pawn from c5 to c6, taking your knight, giving check". mover/victim: whose pieces.
export function moveWords(mv, mover = 'their', victim = 'your') {
  if (mv.flags === 'k' || mv.flags === 'q') return `${mover} king castled ${mv.flags === 'k' ? 'king' : 'queen'} side${/\+$/.test(mv.san || '') ? ', giving check' : ''}`;
  const parts = [`${mover} ${PIECE_NAMES[mv.piece.toLowerCase()]} from ${sqName(mv.from)} to ${sqName(mv.to)}`];
  if (mv.captured) parts.push(`taking ${victim} ${PIECE_NAMES[mv.captured.toLowerCase()]}${mv.flags === 'e' ? ' en passant' : ''}`);
  if (mv.promo) parts.push(`becoming a ${PIECE_NAMES[mv.promo.toLowerCase()]}`);
  if (/#$/.test(mv.san || '')) parts.push('checkmate'); else if (/\+$/.test(mv.san || '')) parts.push('giving check');
  return parts.join(', ');
}
const PIECE_WORD = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
// Why the model's SAY line can't stand after its move (the move is already played): '' when it is fine. Small models
// write things the board shows are false ("You have so many queens!" with none on the board, "That was a messy
// game!" in the middle of one). Only English is checked; a line in another language passes.
export function sayProblem(g, say) {
  const t = String(say || '').toLowerCase().replace(/[’‘]/g, "'");
  if (!t.trim()) return 'empty';
  const r = replay(g.fen0, g.sans);
  const over = g.phase === 'over';
  const mv = r.moves.at(-1); const prev = r.moves.at(-2);
  if (!over && /\b(good game|gg|ggs|well played|game over|what a game|(that|this) (was|has been) (a|an|one|quite a|such a|some)\b[^.!?]{0,24}\bgame|you (win|won)|i (win|won)|i resign|i give up)\b/.test(t)) return 'over';
  const mated = over && g.result?.reason === 'checkmate';
  if (!mated && /\bcheck ?mate\b|\bmate in \d|\b(that'?s|it'?s|is|queen'?s) mate\b/.test(t) && !/\b(going for|look(ing)? for|hunt|soon|threat|plan|try|trying|will|gonna|want|close|near|coming)\b/.test(t)) return 'mate';
  // A capture claimed that the last moves don't have ("You took my queen!" after a quiet move).
  if (/\byou (just )?(took|take|captured|capture|grabbed|snatched|ate)\b/.test(t) && !prev?.captured) return 'capture';
  if (/\bi (just )?(took|captured|grabbed|snatched|ate)\b/.test(t) && !mv?.captured) return 'capture';
  // Claims about what a move does (small models get them wrong: "d5 stops the attack on my e5 pawn").
  if (/\b(block|blocks|blocking|blocked|defend|defends|defending|protect|protects|protecting|pin|pins|pinned|pinning|fork|forks|forking|skewer|skewers|stop(s|ping)? (the|your|their) (attack|threat|plan))\b/.test(t)) return 'claim';
  const checks = inCheck(r.pos) || /[+#]$/.test(prev?.san || '');
  if (!checks && /\bcheck\b(?!\s*(this|it|out|that|the|my|your|on))/.test(t.replace(/check ?mate/g, ''))) return 'check';
  // A piece named has to be on the board, or have just moved, been taken or been promoted to.
  const recent = new Set();
  for (const m of [mv, prev]) if (m) { recent.add(m.piece.toLowerCase()); if (m.captured) recent.add(m.captured.toLowerCase()); if (m.promo) recent.add(m.promo.toLowerCase()); }
  const count = (side, tp) => r.pos.board.filter((p) => p && p.toLowerCase() === tp && (!side || colorOf(p) === side)).length;
  for (const m of t.matchAll(/\b(?:(your|my)\s+(?:[a-z]+\s+)?|(so many|many|lots of|all those|all these|plenty of)\s+(?:[a-z]+\s+)?)?(king|queen|rook|bishop|knight|pawn)(s)?\b/g)) {
    const tp = PIECE_WORD[m[3]];
    if (recent.has(tp) && !m[2]) continue;
    // ("you have so many queens": the user's; "I have…": the model's)
    const side = m[1] === 'your' || (m[2] && /\byou(\s+have|'ve| got)\b/.test(t)) ? g.user : m[1] === 'my' || (m[2] && /\bi(\s+have|'ve| got)\b/.test(t)) ? modelSide(g) : '';
    const n = count(side, tp);
    if (!n || (m[4] && n < (m[2] ? 3 : 2))) return 'piece';
  }
  return '';
}
// The bot's reaction to something that just happened on the board (a check, a capture, a promotion, castling, getting
// out of check), like a chess site's bot. Always true, so it is shown instead of the model's own line, which small
// models get wrong exactly there. English; the page translates it. '' after a quiet move.
export function botReaction(g) {
  const r = replay(g.fen0, g.sans);
  const mv = r.moves.at(-1); const prev = r.moves.at(-2);
  if (!mv) return '';
  if (/#$/.test(mv.san)) return 'Checkmate!';
  if (mv.promo) return mv.promo.toLowerCase() === 'q' ? 'A new queen for me!' : 'Promotion!';
  if (/\+$/.test(mv.san)) return 'Check!';
  if (mv.captured && mv.captured.toLowerCase() === 'q') return 'I’ll take your queen, thank you!';
  if (mv.captured) return 'I’ll take that, thank you.';
  if (prev?.captured && prev.captured.toLowerCase() === 'q') return 'Ouch, my queen!';
  if (prev?.captured) return 'Ouch, nice capture.';
  if (/\+$/.test(prev?.san || '')) return 'Out of check. Phew.';
  if (mv.flags === 'k' || mv.flags === 'q') return 'Time to tuck my king away.';
  return '';
}
// A line for a quiet move when the model said nothing that holds: how the game stands, or one that is always true.
export function quietLine(g) {
  const r = replay(g.fen0, g.sans);
  const mat = material(r.pos.board); const me = modelSide(g);
  const lead = mat[me] - mat[other(me)];
  if (lead >= 5) return 'Things are looking good for me.';
  if (lead <= -5) return 'You’re ahead, but I’m not done yet.';
  return QUIET[g.sans.length % QUIET.length];
}
// Lines that are true after any move, for when nothing stands out.
const QUIET = ['Your move.', 'Let’s see what you do now.', 'Interesting position.', 'Your turn. Take your time.'];
// The bubble's line when the game is over (English; the page translates it).
export function overLine(g) {
  const r = g.result; if (!r) return 'Good game!';
  if (r.reason === 'resign') return 'Good game! Want a rematch?';
  if (!r.winner) return 'A draw. Well fought!';
  return r.winner === g.user ? 'Well played, you got me!' : 'Good game! Want a rematch?';
}

// What the chat's model is told while a game is on (it can talk about it, but moves are only made on the board).
export function chatNote(g, modelName) {
  if (!g) return '';
  if (g.phase === 'setup') return 'A chess board is in this chat, waiting for the user to pick the time and their colour and press Play. Moves are only made on the board; you will be asked for each of your moves there.';
  const r = replay(g.fen0, g.sans);
  if (g.phase === 'over') return `The chess game in this chat is over: ${resultLine(g, modelName)} (${resultScore(g)}). Moves: ${moveList(g.sans)}.`;
  return [
    `A chess game is going on in this chat: you (${modelName}) play ${modelSide(g) === 'w' ? 'White' : 'Black'}, the user plays ${g.user === 'w' ? 'White' : 'Black'}.`,
    `Moves so far: ${moveList(g.sans) || '(none)'}.${openingName(g.sans) ? ` Opening: ${openingName(g.sans)}.` : ''} It is ${r.pos.turn === g.user ? "the user's" : 'your'} move.`,
    `Pieces on the board now: you have ${piecesWords(r.pos.board, modelSide(g))}; the user has ${piecesWords(r.pos.board, g.user)}.${inCheck(r.pos) ? ` ${r.pos.turn === g.user ? 'The user is' : 'You are'} in check.` : ''} The game is still going: never call it over or say who won.`,
    'Moves are only made on the board: never write moves for either side in the chat, never claim a move, a capture, check or mate that is not on the board, and never end, resign or abandon the game. You must finish it. Only the user can end it (End Match). If the user writes a move in the chat, tell them to make it on the board.',
    g.mercy ? 'The user asked you to go easy on them.' : 'You are playing to win, with full effort.',
  ].join(' ');
}

// The opening the moves are in (public/chess/openings.js), and how many of the first moves are in a known opening line
// (Book moves in the game review).
export const openingName = (sans = [], fen0 = '') => openingAt(sans, fen0).name;
export const bookPlies = (sans = [], fen0 = '') => openingAt(sans, fen0).plies;

// The chat model's rules about chess in the chat itself (app.js systemPrompt).
export const CHESS_OFFER_RULE = 'The user is talking about chess. Answer them as usual, then end with one short line in their language offering to start a real chess board here so they can play against you (for example: "I can start a chess board here if you want to play, just let me know!"). Offer it only this once, and do not start a game unless they ask.';
export const CHESS_TEXT_RULE = 'Never play chess in plain text (no game of moves or boards written out). If the user wants to play, tell them to type /chess for a real board, where you play them and the rules are kept.';

// ---------------------------------------------------------------- words in the user's messages
// Talk about chess, for the one-time offer to start a game ("I can start a board here if you want to play!").
const CHESS_WORDS = /\b(chess|chessboard|checkmate|stalemate|en passant|castling|gambit|sicilian|ruy lopez|caro[- ]kann|french defen[cs]e|king'?s indian|queen'?s gambit|grandmaster|magnus carlsen|hikaru|stockfish|lichess|chess\.com|catur|skakmat|ajedrez|xadrez|échecs|echecs|schach|scacchi)\b|шахмат|チェス|체스|国际象棋|國際象棋|象棋/i;
export const chessTalk = (text, english = '') => CHESS_WORDS.test(String(text || '')) || CHESS_WORDS.test(String(english || ''));
// A clear ask to play (for models without tools, and small models that tend to play in the text instead).
const PLAY_ASK = /\b(play|start|begin|set up|setup|open|show|bring|let'?s|wanna|want to|could we|can we|game of|ayo|main|mau main)\b[^.?!\n]{0,30}\b(chess|catur|chessboard)\b|\b(chess|catur)\b[^.?!\n]{0,8}\b(game|match|board|yuk|ayo|dong)\b/i;
const NOT_PLAY = /\b(how (do|to|does)|rules? of|history of|what is|explain|tips?|strategy|learn|teach|code|program|engine|write|build|make an? (chess )?(game|app)|python|javascript)\b/i;
export const playAsk = (text, english = '') => { const t = `${text}\n${english}`; return PLAY_ASK.test(t) && !NOT_PLAY.test(t); };
// "Go easy on me" / "not too serious" (and back: "play for real now").
const MERCY = /\b(go easy|easy on me|be (nice|gentle|kind)|(have|show|give)( me| some)? mercy|mercy|don'?t (be|play) (so |too )?(serious|hard|tough)|not (be )?(too|so) serious|let me win|take it easy|play (casual|casually|relaxed|chill)|kasihan|santai|jangan (terlalu |begitu )?serius|pelan[- ]pelan|ngalah|mengalah|biarin aku menang)\b/i;
const SERIOUS = /\b(no (more )?mercy|play (for real|seriously|serious|all out|at full (power|strength))|(be|get) serious|full (power|effort|strength)|try (your )?(best|harder)|don'?t go easy|stop (going easy|holding back)|main (serius|beneran)|serius (dong|lagi|aja)|jangan ngalah)\b/i;
const NOT_SERIOUS = /\b(don'?t (be|play) (so |too )?(serious|hard|tough)|not (be )?(too|so) serious|jangan (terlalu |begitu )?serius)\b/i;
// A message about the game on the board ("nice move", "go easy on me"), not a task about chess ("write a chess engine").
const CHESS_TASK = /\b(code|coding|program|script|engine|write|build|implement|make an? (chess )?(game|app|website)|python|javascript|typescript|html|css|file|folder|repo)\b/i;
export const gameTalk = (text, english = '') => { const t = `${text}\n${english}`; return (CHESS_WORDS.test(t) || !!mercyWords(text, english) || t.trim().length < 60) && !CHESS_TASK.test(t); };
export function mercyWords(text, english = '') {
  const t = `${text}\n${english}`;
  if (NOT_SERIOUS.test(t)) return 'mercy';
  if (SERIOUS.test(t)) return 'serious';
  if (MERCY.test(t)) return 'mercy';
  return '';
}
