// Chess in the terminal (/chess, comedy chess): the app's game with its rules, clocks and opponents (public/chess/), drawn
// with letters and typed instead of clicked. The game is a message of the chat like the app's board, so it can be started
// in one of them and go on in the other.
import { Worker } from 'node:worker_threads';
import * as G from '../../public/chess/game.js';
import { modelTurn, MOVE_MS } from '../../public/chess/turn.js';
import { inCheck, kingSquare, replay, toSan, legalMoves } from '../../public/chess/rules.js';
import { CLASSES, CLASS_NAMES, accuracy, classCounts } from '../../public/chess/review.js';
import { theme as C, isColorEnabled } from '../cli-ui.js';

const FIGURE = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟\uFE0E' }; // (the pawn is an emoji too: the mark behind it asks for the letter, as in public/chess/figures.js)
const bg = ([r, g, b]) => `\x1b[48;2;${r};${g};${b}m`; const fg = ([r, g, b]) => `\x1b[38;2;${r};${g};${b}m`;
const LIGHT = [122, 122, 122]; const DARK = [78, 78, 78]; const MOVED = [150, 60, 84]; const CHECK = [237, 37, 83]; const WHITE = [255, 255, 255]; const BLACK = [16, 16, 16];
const mmss = (ms) => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, '0')}`;

// The board as lines, seen from the side of the player. Without colors: capital letters are White.
export function boardLines(g, { color = isColorEnabled() } = {}) {
  const { pos } = replay(g.fen0, g.sans); const last = g.sans.length ? lastMove(g) : null; const king = inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1; const flip = g.user === 'b';
  const files = flip ? 'hgfedcba' : 'abcdefgh'; const out = [];
  for (let y = 0; y < 8; y++) {
    const rank = flip ? y : 7 - y; let line = ` ${rank + 1} `;
    for (let x = 0; x < 8; x++) {
      const file = flip ? 7 - x : x; const i = rank * 8 + file; const p = pos.board[i];
      if (!color) { line += ` ${p || '.'}`; continue; }
      const back = i === king ? CHECK : last && (i === last.from || i === last.to) ? MOVED : (rank + file) % 2 ? LIGHT : DARK;
      line += `${bg(back)}${p ? fg(p === p.toUpperCase() ? WHITE : BLACK) : ''} ${p ? FIGURE[p.toLowerCase()] : ' '} \x1b[0m`;
    }
    out.push(line);
  }
  out.push(color ? `   ${[...files].map((f) => ` ${f} `).join('')}` : `    ${[...files].join(' ')}`);
  return out;
}
function lastMove(g) { const before = replay(g.fen0, g.sans.slice(0, -1)).pos; const legal = legalMoves(before); return legal.find((m) => toSan(before, m, legal) === g.sans.at(-1)) || null; }

// Every move looked at again, like the app's review: in a worker, so the terminal stays awake. onPly(i, all): how far it is.
export function reviewGame(g, { onPly = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    let done = false;
    const steps = g.sans.length; const plies = []; const w = new Worker(new URL('./chessreview.mjs', import.meta.url), { workerData: { fen0: g.fen0, sans: g.sans, book: G.bookPlies(g.sans, g.fen0) } });
    w.on('message', (m) => { if (m.ply) { plies[m.i] = m.ply; onPly(m.i + 1, steps); } else if (m.done) { done = true; w.terminate(); resolve({ plies, e0: m.e0 }); } });
    w.on('error', (err) => { if (!done) { done = true; reject(err); } });
    w.on('exit', (code) => { if (!done) { done = true; reject(new Error(`Chess review worker exited unexpectedly (code ${code})`)); } });
  });
}
const PAINT = { brilliant: [60, 207, 207], great: [120, 170, 230], tricky: [176, 120, 230], blunder: [237, 37, 83], mistake: [255, 143, 112], miss: [255, 120, 120], inaccuracy: [255, 200, 212] };
function reviewLines(g, { plies }, name) {
  const word = (cls) => (isColorEnabled() && PAINT[cls] ? `${fg(PAINT[cls])}${CLASS_NAMES[cls]}\x1b[0m` : CLASS_NAMES[cls]); const first = replay(g.fen0, []).pos.turn; const acc = accuracy(plies, first); const you = g.user; const them = G.modelSide(g);
  const mine = classCounts(plies, you, first); const theirs = classCounts(plies, them, first); const pct = (x) => (x == null ? '–' : `${Math.round(x * 10) / 10}%`);
  const out = [`${C.bold}${''.padEnd(14)}${'You'.padEnd(8)}${name}${C.reset}`, `${'Accuracy'.padEnd(14)}${pct(acc[you]).padEnd(8)}${pct(acc[them])}`];
  for (const c of CLASSES) if (mine[c] || theirs[c]) out.push(`${CLASS_NAMES[c].padEnd(14)}${String(mine[c] || 0).padEnd(8)}${theirs[c] || 0}`);
  out.push(''); g.sans.forEach((san, i) => { const p = plies[i]; if (!p) return; const best = p.b ? ` ${C.dim}(best: ${p.b})${C.reset}` : ''; out.push(`${`${Math.floor((i + (first === 'b' ? 1 : 0)) / 2) + 1}${(i % 2 === 0) === (first === 'w') ? '.' : '…'}`.padStart(5)} ${san.padEnd(8)}${word(p.c)}${best}`); });
  return out;
}

const HELP = ['A move: e4, Nf3, exd5, O-O, e8=Q, or from and to (e2e4)', 'moves    every move you have', 'hint     a good move', 'undo     take your last move back', 'pause    stop the clocks', 'resign   end the game (it counts as lost)', 'pgn      the game as text, for other chess programs', 'close    back to the chat; /chess goes on with the game'];

// game: a game of the chat to go on with, or a new one from pick ({ color, time }). ask(question) -> what is typed.
// askModel(messages, { signal, reply }), readyModel: as in public/chess/turn.js. keep(game): the game changed, save it.
export async function playChess({ game = null, pick = {}, mercy = false, opponent, name, ask, askModel, readyModel = null, keep = () => {}, langLine = '', out = (l) => console.log(l) } = {}) {
  const g = game || G.newGame({ ...pick, opponent }); if (mercy) g.mercy = true;
  if (g.phase === 'setup') { Object.assign(g.pick, pick); G.startGame(g, { opponent }); out(`${C.bold}${C.accent}Chess${C.reset} ${C.muted}against ${name} · you are ${g.user === 'w' ? 'White' : 'Black'} · ${G.timeLabel(g.pick.time) === 'No Timer' ? 'no timer' : G.timeLabel(g.pick.time)} · type help for what you can type${C.reset}`); }
  if (g.paused) G.resume(g); keep(g);
  const draw = () => {
    const c = G.clocks(g); const opening = G.openingName(g.sans, g.fen0); const last = g.sans.at(-1); const n = Math.ceil(g.sans.length / 2);
    out(''); for (const l of boardLines(g)) out(l);
    const facts = [last && `${n}${g.sans.length % 2 ? '.' : '…'} ${last}`, opening, c && `${g.user === 'w' ? 'you' : name} ${mmss(c.w)} · ${g.user === 'b' ? 'you' : name} ${mmss(c.b)}`].filter(Boolean); if (facts.length) out(`${C.dim}   ${facts.join(' · ')}${C.reset}`);
    if (g.say && g.phase === 'play') out(`   ${C.accentSoft}${name}:${C.reset} ${g.say}`);
  };
  draw();
  while (g.phase === 'play') {
    if (G.checkFlag(g)) { keep(g); break; }
    if (G.isModelTurn(g)) {
      const ac = new AbortController(); const stop = () => ac.abort(); process.once('SIGINT', stop); const flag = setInterval(() => { if (G.checkFlag(g)) ac.abort(); }, 500);
      if (process.stdout.isTTY) process.stdout.write(`   ${C.dim}${name} is thinking (up to ${Math.round(MOVE_MS / 1000)}s)…${C.reset}`);
      let r = null; let why = '';
      try { r = await modelTurn(g, { ask: askModel, ready: readyModel, signal: ac.signal, langLine, stale: () => g.phase !== 'play' || ac.signal.aborted }); } catch (e) { why = ac.signal.aborted ? '' : e.message; } finally { clearInterval(flag); process.removeListener('SIGINT', stop); if (process.stdout.isTTY) process.stdout.write('\r\x1b[K'); }
      if (g.phase !== 'play') { keep(g); break; }
      if (!r) { G.pause(g); keep(g); out(why ? `${C.bad}No move came from the model: ${why}${C.reset}` : 'The game is paused. /chess goes on with it.'); return g; }
      if (r.why === 'time') (g.late ||= []).push(g.sans.length);
      G.play(g, r.move, r.who); g.say = r.who === 'model' && r.say && !G.sayProblem(g, r.say) ? r.say : r.who === 'harness' ? `(Comedy Harness played this move: ${r.why === 'time' ? 'the time was over' : 'no legal move came'})` : ''; keep(g); draw(); continue;
    }
    const typed = String(await ask(`   ${C.accent}Your move:${C.reset} `) ?? '').trim(); const word = typed.toLowerCase();
    if (g.phase !== 'play' || G.checkFlag(g)) { keep(g); break; }
    if (!typed) { if (!process.stdin.isTTY) { G.pause(g); keep(g); return g; } continue; }
    if (['close', 'quit', 'exit', 'q', 'pause'].includes(word)) { G.pause(g); keep(g); out('The game is paused. /chess goes on with it.'); return g; }
    if (word === 'help' || word === '?') { for (const l of HELP) out(`   ${l}`); continue; }
    if (word === 'board') { draw(); continue; }
    if (word === 'moves') { const { pos } = replay(g.fen0, g.sans); const legal = legalMoves(pos); out(`   ${legal.map((m) => toSan(pos, m, legal)).join(' ')}`); continue; }
    if (word === 'hint') { const { analyse } = await import('../../public/chess/search.js'); const { pos } = replay(g.fen0, g.sans); const legal = legalMoves(pos); const b = analyse(pos, { ms: 1200 }).best?.move; const m = b && legal.find((x) => x.from === b.from && x.to === b.to && (x.promo || '').toLowerCase() === (b.promo || '').toLowerCase()); g.hints = (g.hints || 0) + 1; out(m ? `   Try ${toSan(pos, m, legal)}` : '   No hint'); continue; }
    if (word === 'undo' || word === 'back') { if (G.takeback(g)) { keep(g); draw(); } else out('   There is no move of yours to take back'); continue; }
    if (word === 'pgn') { out(G.pgn(g, name)); continue; }
    if (word === 'resign' || word === 'end') { if (/^y(es)?$/i.test(String(await ask('   End the game? It counts as lost. (y/N): ') ?? '').trim())) { G.resign(g); keep(g); } continue; }
    try { G.play(g, typed, 'user'); g.say = ''; keep(g); draw(); } catch (e) { out(`   ${C.bad}${e.message}${C.reset} ${C.dim}(moves lists the ones you have, help what else you can type)${C.reset}`); }
  }
  out(`\n   ${C.bold}${G.resultLine(g, name)}${C.reset} · ${G.resultScore(g)}`);
  if (g.sans.length >= 4 && process.stdin.isTTY && /^y(es)?$/i.test(String(await ask('   Go through the game, move by move? (y/N): ') ?? '').trim())) {
    const r = await reviewGame(g, { onPly: (i, all) => { if (process.stdout.isTTY) process.stdout.write(`\r   ${C.dim}Looking at move ${i} of ${all}…${C.reset}\x1b[K`); } }); if (process.stdout.isTTY) process.stdout.write('\r\x1b[K');
    for (const l of reviewLines(g, r, name)) out(`   ${l}`);
  }
  return g;
}
export { reviewLines };
