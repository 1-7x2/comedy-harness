// A chess game in a chat (no DOM): the choices before it starts, whose turn it is, the clocks, the moves, the result,
// and what the model is asked on its turn and how its answer is read. The board (public/chessview.js) draws it; the
// rules (rules.js) decide what is legal. The model never moves on the user's turn, and only a legal move counts:
// anything else is refused and asked again, and after three misses the harness plays a move for it (engine.js) so
// the game always goes on to its real end. Only the user ends a game early (End match), or the rules do.
import { START_FEN, replay, status, legalMoves, toSan, parseMove, boardText, toPgn, toFen, other, canEverMate } from './rules.js';
import { positionFacts, material } from './engine.js';

// Like chess.com's list. [id, minutes, increment seconds]; '0' is no timer.
export const TIME_CONTROLS = {
  none: [['0', 0, 0]],
  bullet: [['1|0', 1, 0], ['1|1', 1, 1], ['2|1', 2, 1]],
  blitz: [['3|2', 3, 2], ['5|0', 5, 0], ['5|5', 5, 5]],
  rapid: [['10|0', 10, 0], ['15|10', 15, 10], ['30|0', 30, 0], ['10|5', 10, 5], ['20|0', 20, 0], ['60|0', 60, 0]],
};
export const DEFAULT_TIME = '10|0';
export const timeOf = (id) => Object.values(TIME_CONTROLS).flat().find((x) => x[0] === id) || null;
// "10 min", "15 | 10", "No timer" (the words are translated by the page)
export const timeLabel = (id) => { const t = timeOf(id); if (!t || !t[1]) return 'No timer'; return t[2] ? `${t[1]} | ${t[2]}` : `${t[1]} min`; };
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
  if (g.phase !== 'play') throw new Error('The game is not on.');
  if (checkFlag(g, now)) throw new Error('Time ran out.');
  const r = replay(g.fen0, g.sans);
  const legal = legalMoves(r.pos);
  const mv = typeof move === 'string' ? parseMove(r.pos, move, legal) : legal.find((m) => m.from === move.from && m.to === move.to && (m.promo || '').toLowerCase() === (move.promo || '').toLowerCase());
  if (!mv) throw new Error('That move is not legal.');
  const side = r.pos.turn;
  if ((who === 'user') !== (side === g.user)) throw new Error('It is not that side’s turn.');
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
  return toPgn({ white: g.user === 'w' ? you : modelName, black: g.user === 'b' ? you : modelName, result: resultScore(g), date: new Date(g.started || Date.now()), sans: g.sans, fen0: g.fen0 });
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
  langLine,
].filter(Boolean).join('\n\n');
// The messages for the model's move. g: the game; tries: the answers it gave before that were not legal.
export function movePrompt(g, { langLine = '', tries = [], now = Date.now() } = {}) {
  const r = replay(g.fen0, g.sans);
  const legal = legalMoves(r.pos);
  const me = r.pos.turn;
  const sans = legal.map((m) => toSan(r.pos, m, legal));
  const mat = material(r.pos.board);
  const c = clocks(g, now);
  const last = g.sans.length ? `The user just played ${g.sans.at(-1)}.` : 'The game starts: you make the first move.';
  const lines = [
    last,
    `The board (you are ${me === 'w' ? 'White, uppercase letters' : 'Black, lowercase letters'}; your side is at the bottom):\n${boardText(r.pos, me)}`,
    `FEN: ${toFen(r.pos)}`,
    `Moves so far: ${moveList(g.sans) || '(none)'}`,
    c ? `Clock: you ${mmss(c[me])}, the user ${mmss(c[other(me)])}${g.clock.inc ? ` (+${g.clock.inc / 1000}s a move)` : ''}.` : 'No clock.',
    `Material: you ${mat[me]}, the user ${mat[other(me)]}.`,
    ...positionFacts(r.pos, legal).map((x) => `Fact: ${x}`),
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

// What the chat's model is told while a game is on (it can talk about it, but moves are only made on the board).
export function chatNote(g, modelName) {
  if (!g) return '';
  if (g.phase === 'setup') return 'A chess board is in this chat, waiting for the user to pick the time and their colour and press Play. Moves are only made on the board; you will be asked for each of your moves there.';
  const r = replay(g.fen0, g.sans);
  if (g.phase === 'over') return `The chess game in this chat is over: ${resultLine(g, modelName)} (${resultScore(g)}). Moves: ${moveList(g.sans)}.`;
  return [
    `A chess game is going on in this chat: you (${modelName}) play ${modelSide(g) === 'w' ? 'White' : 'Black'}, the user plays ${g.user === 'w' ? 'White' : 'Black'}.`,
    `Moves so far: ${moveList(g.sans) || '(none)'}.${openingName(g.sans) ? ` Opening: ${openingName(g.sans)}.` : ''} It is ${r.pos.turn === g.user ? "the user's" : 'your'} move.`,
    'Moves are only made on the board: never write moves for either side in the chat, never claim a move, a capture, check or mate that is not on the board, and never end, resign or abandon the game. You must finish it. Only the user can end it (End match). If the user writes a move in the chat, tell them to make it on the board.',
    g.mercy ? 'The user asked you to go easy on them.' : 'You are playing to win, with full effort.',
  ].join(' ');
}

// The opening the moves are in (the longest line below that the game starts with), for the chat model: small models
// name openings wrongly ("Ruy Lopez" for 1.e4 e5 2.Nf3 Nf6). Transpositions are not followed.
const OPENINGS = [
  ['e4', "King's Pawn Opening"], ['e4 e5', "King's Pawn Game"], ['e4 e5 Nf3', "King's Knight Opening"],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez (Spanish Game)'], ['e4 e5 Nf3 Nc6 Bb5 a6', 'Ruy Lopez, Morphy Defense'], ['e4 e5 Nf3 Nc6 Bb5 Nf6', 'Ruy Lopez, Berlin Defense'],
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'], ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Italian Game, Giuoco Piano'], ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Two Knights Defense'], ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'Evans Gambit'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'], ['e4 e5 Nf3 Nc6 Nc3', 'Three Knights Game'], ['e4 e5 Nf3 Nc6 Nc3 Nf6', 'Four Knights Game'],
  ['e4 e5 Nf3 Nf6', "Petrov's Defense"], ['e4 e5 Nf3 d6', 'Philidor Defense'], ['e4 e5 f4', "King's Gambit"], ['e4 e5 f4 exf4', "King's Gambit Accepted"],
  ['e4 e5 Nc3', 'Vienna Game'], ['e4 e5 Bc4', "Bishop's Opening"], ['e4 e5 Qh5', 'Wayward Queen Attack'], ['e4 e5 d4 exd4', 'Center Game'],
  ['e4 c5', 'Sicilian Defense'], ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian Defense, Najdorf Variation'], ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Sicilian Defense, Dragon Variation'],
  ['e4 c5 Nc3', 'Closed Sicilian'], ['e4 c5 c3', 'Sicilian Defense, Alapin Variation'], ['e4 c5 d4 cxd4 c3', 'Smith-Morra Gambit'],
  ['e4 e6', 'French Defense'], ['e4 e6 d4 d5 e5', 'French Defense, Advance Variation'], ['e4 e6 d4 d5 exd5', 'French Defense, Exchange Variation'],
  ['e4 c6', 'Caro-Kann Defense'], ['e4 c6 d4 d5 e5', 'Caro-Kann Defense, Advance Variation'], ['e4 d5', 'Scandinavian Defense'],
  ['e4 d6', 'Pirc Defense'], ['e4 g6', 'Modern Defense'], ['e4 Nf6', "Alekhine's Defense"], ['e4 Nc6', 'Nimzowitsch Defense'],
  ['d4', "Queen's Pawn Opening"], ['d4 d5', "Queen's Pawn Game"], ['d4 d5 c4', "Queen's Gambit"], ['d4 d5 c4 dxc4', "Queen's Gambit Accepted"],
  ['d4 d5 c4 e6', "Queen's Gambit Declined"], ['d4 d5 c4 c6', 'Slav Defense'], ['d4 d5 Bf4', 'London System'], ['d4 Nf6 Bf4', 'London System'], ['d4 d5 Nf3 Nf6 Bf4', 'London System'],
  ['d4 Nf6', 'Indian Defense'], ['d4 Nf6 c4', 'Indian Defense'], ['d4 Nf6 c4 g6', "King's Indian Defense"], ['d4 Nf6 c4 g6 Nc3 d5', 'Grünfeld Defense'],
  ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defense'], ['d4 Nf6 c4 e6 Nf3 b6', "Queen's Indian Defense"], ['d4 Nf6 c4 c5', 'Benoni Defense'], ['d4 Nf6 c4 e6 g3', 'Catalan Opening'],
  ['d4 f5', 'Dutch Defense'], ['c4', 'English Opening'], ['Nf3', 'Réti Opening'], ['g3', "King's Fianchetto Opening"], ['b3', 'Nimzo-Larsen Attack'], ['f4', "Bird's Opening"],
].map(([line, name]) => [line.split(' '), name]);
export function openingName(sans = []) {
  let best = null;
  for (const [line, name] of OPENINGS) if (line.length <= sans.length && line.every((m, i) => sans[i].replace(/[+#]$/, '') === m) && (!best || line.length > best[0].length)) best = [line, name];
  return best ? best[1] : '';
}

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
