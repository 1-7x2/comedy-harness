// Block Cascade in the terminal while a reply is being written (Ctrl+T, or /block-cascade): the same game as the app's
// (public/blockcascade/game.js). It has the screen for itself (the terminal's second screen, as an editor uses it): what the
// reply writes meanwhile is held back, and shown when the game closes. It pauses by itself when the reply is ready or
// the AI needs an answer. Windows, macOS and Linux alike.
import { newGame, move, rotate, down, drop, keep, tick, picture, cellsOf, KINDS, ROWS } from '../public/blockcascade/game.js';
import { theme, isColorEnabled, visLen } from './cli-ui.js';

// The app's colors for the pieces (public/blockcascadeview.js), as the terminal's.
const RGB = { I: [255, 200, 212], O: [226, 226, 226], T: [237, 37, 83], S: [60, 207, 130], Z: [160, 28, 60], J: [138, 138, 138], L: [255, 143, 112] };
const paint = (kind, text) => (isColorEnabled() ? `\x1b[38;2;${RGB[kind].join(';')}m${text}\x1b[0m` : text);
const FULL = '\u2588\u2588'; const GHOST = '\u2591\u2591';
const LETTER = Object.fromEntries(KINDS.map((k) => [k, `${k}${k}`])); // without colors each piece is its letter
export const MIN_COLS = 42; export const MIN_ROWS = ROWS + 3;

function small(kind) {
  const rows = [0, 1].map((y) => { const row = cellsOf(kind).filter((c) => c[1] === (kind === 'I' ? y + 1 : y)).map((c) => c[0]); return Array.from({ length: 4 }, (_, x) => (row.includes(x) ? (isColorEnabled() ? paint(kind, FULL) : LETTER[kind]) : '  ')).join(''); });
  return rows;
}
// The whole screen as lines. note: the line in the middle when it is paused.
export function screenLines(g, { note = '', best = 0, status = '' } = {}) {
  const T = theme; const cells = picture(g); const line = T.faint;
  const board = cells.map((row) => row.map((c) => (!c ? '  ' : c.ghost ? `${line}${GHOST}${T.reset}` : isColorEnabled() ? paint(c.kind, FULL) : LETTER[c.kind])).join(''));
  if (note) { // the board steps back behind the note
    const words = note.split('\n'); const top = Math.floor((ROWS - words.length) / 2);
    words.forEach((w, i) => { const pad = Math.max(0, 20 - visLen(w)); board[top + i] = `${T.bold}${' '.repeat(Math.floor(pad / 2))}${w}${' '.repeat(Math.ceil(pad / 2))}${T.reset}`; });
  }
  const num = (n) => n.toLocaleString('en-US');
  const label = (t) => `${T.dim}${t}${T.reset}`;
  const side = [label('Next'), ...small(g.next[0]), '', ...small(g.next[1]), '', label('Kept'), ...(g.kept ? small(g.kept) : ['', '']), '', `${label('Score')} ${num(g.score)}`, `${label('Best')}  ${num(Math.max(best, g.score))}`, `${label('Level')} ${g.level}`, `${label('Lines')} ${g.lines}`];
  const out = [`${line}\u250c${'\u2500'.repeat(20)}\u2510${T.reset}  ${T.bold}${T.accent}Block Cascade${T.reset}`];
  for (let y = 0; y < ROWS; y++) out.push(`${line}\u2502${T.reset}${board[y]}${line}\u2502${T.reset}  ${side[y - 1] ?? ''}`);
  out.push(`${line}\u2514${'\u2500'.repeat(20)}\u2518${T.reset}  ${status}`);
  out.push(`${T.dim}\u2190 \u2192 \u2193 move \u00b7 \u2191 turn \u00b7 Space drop \u00b7 C keep \u00b7 P pause \u00b7 Q close${T.reset}`);
  return out;
}

let going = null; // the game goes on where it was the next time
let playing = false;
export const isPlaying = () => playing;
// status(): 'running' while the reply is being written, 'ask' when the AI waits for an answer, 'done' after it, 'idle'
// when nothing runs. Ends when the game is closed.
export function playBlockCascade({ stdin = process.stdin, stdout = process.stdout, status = () => 'idle', best = 0, saveBest = () => {}, now = () => Date.now(), random = Math.random } = {}) {
  if (playing) return Promise.resolve({ ok: false, why: 'open' });
  if (!stdin.isTTY || !stdout.isTTY) return Promise.resolve({ ok: false, why: 'no-terminal' });
  if ((stdout.columns || 80) < MIN_COLS || (stdout.rows || 24) < MIN_ROWS) return Promise.resolve({ ok: false, why: 'small' });
  playing = true;
  return new Promise((resolve) => {
    let g = going && !going.over ? going : newGame({ random });
    let note = ''; let told = status(); let last = now();
    const write = stdout.write; const own = (s) => write.call(stdout, s);
    const held = [];
    stdout.write = (chunk, enc, cb) => { held.push(chunk); const done = typeof enc === 'function' ? enc : cb; if (done) process.nextTick(done); return true; };
    // The input line's own key handling rests while the game is open.
    const others = stdin.listeners('keypress'); for (const l of others) stdin.removeListener('keypress', l);
    const draw = () => own(`\x1b[H${screenLines(g, { note, best, status: told === 'running' ? `${theme.dim}Writing\u2026${theme.reset}` : '' }).map((l) => `${l}\x1b[K`).join('\r\n')}\x1b[J`);
    const pause = (text = 'Paused\nP to go on') => { note = text; draw(); };
    const over = () => { if (g.score > best) { best = g.score; saveBest(best); } pause('Game over\nP to play again'); };
    const close = () => {
      clearInterval(timer); stdin.removeListener('keypress', onKey); stdout.removeListener('resize', onSize); process.removeListener('exit', close);
      for (const l of others) stdin.on('keypress', l);
      if (g.score > best) saveBest(g.score);
      going = g.over ? null : g; playing = false;
      stdout.write = write; own('\x1b[?25h\x1b[?1049l');
      for (const c of held) stdout.write(c);
      resolve({ ok: true, score: g.score });
    };
    const onKey = (ch, key = {}) => {
      const k = key.name || ch;
      if ((key.ctrl && (k === 'c' || k === 't')) || k === 'q' || k === 'escape') { close(); return; }
      if (k === 'p' || k === 'return' || (note && k === 'space')) {
        if (g.over) { g = newGame({ random }); note = ''; } else if (note) note = ''; else { pause(); return; }
        last = now(); draw(); return;
      }
      if (note) return;
      if (k === 'left') move(g, -1); else if (k === 'right') move(g, 1); else if (k === 'down') down(g);
      else if (k === 'up' || k === 'x') rotate(g, 1); else if (k === 'z') rotate(g, -1);
      else if (k === 'space') drop(g); else if (k === 'c') keep(g); else return;
      if (g.over) over(); else draw();
    };
    const onSize = () => { if ((stdout.columns || 80) < MIN_COLS || (stdout.rows || 24) < MIN_ROWS) close(); else { own('\x1b[2J'); draw(); } };
    const timer = setInterval(() => {
      const st = status(); const t = now();
      if (st !== told) {
        const was = told; told = st;
        if (st === 'ask') pause('The AI needs an\nanswer from you\nQ to answer');
        else if (was === 'running' && st !== 'running') pause('The reply is ready\nQ to read it\nP to go on');
        else draw();
      }
      if (!note && tick(g, t - last)) { if (g.over) over(); else draw(); }
      last = t;
    }, 30);
    stdin.on('keypress', onKey); stdout.on('resize', onSize); process.once('exit', close);
    own('\x1b[?1049h\x1b[?25l\x1b[2J');
    if (told === 'ask') pause('The AI needs an\nanswer from you\nQ to answer'); else draw();
  });
}
