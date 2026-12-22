// Block Cascade, to play while a reply is being written: the rules (public/blockcascade/game.js), the terminal's version
// (lib/blockcascade-cli.js) and how the app opens it (public/blockcascadeview.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { newGame, move, rotate, down, drop, keep, tick, picture, ghostY, cellsOf, rowMs, KINDS, COLS, ROWS, HIDDEN } from '../../public/blockcascade/game.js';
import { playBlockCascade, screenLines, isPlaying, MIN_COLS } from '../../lib/blockcascade-cli.js';
import { stripAnsi, visLen, setColorEnabled, createSpinner } from '../../lib/cli-ui.js';

const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', '..', f), 'utf8');
const seeded = (n = 7) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
const put = (g, kind, r = 0, x = 3, y = 5) => { g.piece = { kind, r, x, y }; g.ground = 0; g.fall = 0; g.moves = 0; };

test('every seven pieces hold each shape once', () => {
  const g = newGame({ random: seeded() }); const seen = [];
  for (let i = 0; i < 21; i++) { seen.push(g.piece.kind); g.board = g.board.map(() => Array(COLS).fill('')); drop(g); }
  for (let i = 0; i < 21; i += 7) assert.deepEqual(seen.slice(i, i + 7).sort(), [...KINDS].sort());
});

test('a piece moves, stays inside the walls, falls and lands', () => {
  const g = newGame({ random: seeded() }); put(g, 'T');
  while (move(g, -1)); assert.equal(Math.min(...cellsOf('T').map(([x]) => g.piece.x + x)), 0); assert.equal(move(g, -1), false);
  while (move(g, 1)); assert.equal(Math.max(...cellsOf('T').map(([x]) => g.piece.x + x)), COLS - 1);
  const y = g.piece.y; assert.equal(tick(g, 250), false); for (let i = 0; i < 4; i++) tick(g, 250); assert.equal(g.piece.y, y + 1); // a second a row at level 1
  assert.ok(rowMs(1) === 1000 && rowMs(5) < rowMs(2) && rowMs(30) >= 17);
  while (down(g)); assert.equal(g.piece.y, ghostY(g));
  tick(g, 250); assert.equal(g.piece.kind, 'T'); tick(g, 250); assert.ok(g.board.flat().filter(Boolean).length === 4); // half a second on the ground
});

test('it turns beside a wall, and four turns are none', () => {
  const g = newGame({ random: seeded() });
  for (const kind of KINDS) { put(g, kind); const a = JSON.stringify(cellsOf(kind, g.piece.r)); for (let i = 0; i < 4; i++) rotate(g, 1); assert.equal(JSON.stringify(cellsOf(kind, g.piece.r)), a); assert.equal(g.piece.x, 3, kind); assert.equal(cellsOf(kind).length, 4); }
  put(g, 'I', 1, -2, 8); assert.equal(rotate(g, 1), true); assert.ok(cellsOf('I', g.piece.r).every(([x]) => g.piece.x + x >= 0)); // kicked away from the wall
});

test('full rows go, points and levels as in the usual rules', () => {
  const g = newGame({ random: seeded() }); const bottom = HIDDEN + ROWS - 1;
  for (let y = bottom - 3; y <= bottom; y++) g.board[y] = Array(COLS).fill('J').map((k, x) => (x === 9 ? '' : k));
  g.board[bottom - 4][0] = 'L';
  put(g, 'I', 1, 7, 2); const fall = ghostY(g) - g.piece.y;
  assert.equal(drop(g).length, 4); assert.equal(g.lines, 4); assert.equal(g.score, 800 + 2 * fall);
  assert.equal(g.board[bottom][0], 'L'); // the rest came down
  g.lines = 9; g.board[bottom] = Array(COLS).fill('J').map((k, x) => (x >= 3 && x < 7 ? '' : k)); put(g, 'I', 0, 3, 2); drop(g); assert.equal(g.level, 2);
});

test('one piece can be kept, once a turn; the game ends at the top', () => {
  const g = newGame({ random: seeded() }); const a = g.piece.kind; const next = g.next[0];
  assert.equal(keep(g), true); assert.equal(g.kept, a); assert.equal(g.piece.kind, next); assert.equal(keep(g), false);
  drop(g); assert.equal(keep(g), true); assert.equal(g.piece.kind, a);
  for (let i = 0; i < 60 && !g.over; i++) drop(g);
  assert.equal(g.over, true); assert.equal(move(g, 1), false); assert.equal(tick(g, 1000), false); assert.equal(picture(g).length, ROWS);
});

// ---- the terminal
function terminal({ cols = 100, rows = 40 } = {}) {
  const stdin = Object.assign(new EventEmitter(), { isTTY: true }); const out = [];
  const stdout = Object.assign(new EventEmitter(), { isTTY: true, columns: cols, rows, write(s) { out.push(String(s)); return true; } });
  return { stdin, stdout, out, key: (name, o = {}) => stdin.emit('keypress', name.length === 1 ? name : '', { name, ...o }) };
}
test('terminal: it holds back what the reply writes and shows it when it closes; the input line rests meanwhile', async () => {
  const t = terminal(); let typed = 0; t.stdin.on('keypress', () => { typed++; });
  let st = 'running'; const done = playBlockCascade({ ...t, status: () => st, random: seeded() });
  assert.ok(isPlaying() && t.out[0].startsWith('\x1b[?1049h'));
  t.stdout.write('The reply.'); assert.ok(!t.out.includes('The reply.'));
  const before = t.out.length; t.key('left'); t.key('space'); assert.ok(t.out.length > before); assert.equal(typed, 0);
  st = 'idle'; await new Promise((r) => setTimeout(r, 80));
  assert.match(stripAnsi(t.out.at(-1)), /The reply is ready/); // it pauses by itself
  const n = t.out.length; t.key('left'); assert.equal(t.out.length, n);
  t.key('q'); const r = await done;
  assert.ok(r.ok && !isPlaying()); assert.equal(t.out.at(-1), 'The reply.'); assert.match(t.out.at(-2), /\x1b\[\?1049l$/);
  t.key('a'); assert.equal(typed, 1); assert.equal(t.stdin.listenerCount('keypress'), 1);
});
test('terminal: a question from the AI pauses it, a small window or a pipe says why it can’t open', async () => {
  const t = terminal(); let st = 'running'; const done = playBlockCascade({ ...t, status: () => st });
  st = 'ask'; await new Promise((r) => setTimeout(r, 80)); assert.match(stripAnsi(t.out.at(-1)), /needs an/); t.key('escape'); await done;
  assert.deepEqual(await playBlockCascade(terminal({ cols: 30 })), { ok: false, why: 'small' });
  const pipe = terminal(); pipe.stdin.isTTY = false; assert.deepEqual(await playBlockCascade(pipe), { ok: false, why: 'no-terminal' });
});
test('terminal: every line fits, with colors and without', () => {
  for (const on of [true, false]) {
    setColorEnabled(on); const g = newGame({ random: seeded() }); g.score = 1234567; keep(g);
    const lines = screenLines(g, { note: 'Paused\nP to go on', best: 9999999, status: 'Writing…' });
    assert.equal(lines.length, ROWS + 3); for (const l of lines.slice(0, -1)) assert.ok(visLen(l) <= MIN_COLS, l);
    assert.ok(visLen(lines.at(-1)) <= 80);
    for (const l of lines.slice(1, ROWS + 1)) assert.equal(stripAnsi(l).indexOf('│', 1), 21, l); // the right wall is straight
  }
  setColorEnabled(false);
});
test('terminal: the waiting line says how to open it, after a few seconds', () => {
  const said = []; const real = Date.now; const s0 = createSpinner('Thinking…', { tty: true, write: (s) => said.push(s), tip: 'Ctrl+T: Block Cascade' });
  try { Date.now = () => real() + 6000; s0.set('Thinking…'); } finally { Date.now = real; s0.stop(); }
  assert.ok(!said[0].includes('Ctrl+T')); assert.ok(said.some((s) => s.includes('Ctrl+T: Block Cascade')));
});

// ---- the app
test('app: a button beside Stop while a reply runs; its keys never reach the chat', () => {
  const html = read('public/index.html'); const app = read('public/app.js'); const view = read('public/blockcascadeview.js');
  assert.ok(html.indexOf('id="block-cascade-btn"') > 0 && html.indexOf('id="block-cascade-btn"') < html.indexOf('id="send-btn"'));
  assert.match(app, /blockCascadeButton\(!!running\)/); assert.match(app, /case '\/block-cascade': openBlockCascade\(\); return true;/);
  assert.match(view, /e\.stopPropagation\(\); \/\/ Esc stops the reply/);
  assert.match(view, /pause\('ready'\)/); assert.match(view, /pause\('ask'\)/);
  const hex = [...read('public/blockcascadeview.js').matchAll(/#([0-9a-f]{6})'/g)].map((m) => [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)));
  assert.equal(hex.length, 7);
  for (const [r, g, b] of hex) { assert.ok(!(b > r + 20 && b > g), 'no blue or purple'); assert.ok(!(r > 200 && g > 180 && b < 120), 'no yellow'); }
});

test('app: the game has a name and styles of its own', () => {
  const css = read('public/style.css'); const app = read('public/app.js');
  const own = [...new Set([...css.matchAll(/\.(bc-[a-z]+)/g)].map((m) => m[1]))]; assert.ok(own.length >= 9);
  for (const c of own) assert.ok(!app.includes(c), `${c} is the game's only`);
  // "tt-" is the task list inside a reply: a bare .tt-head here once gave its button the game's grab cursor and height.
  assert.doesNotMatch(css, /^\.tt-(?:head|body|row|list|text)\b/m);
  for (const f of ['public/index.html', 'public/commands.js', 'public/blockcascadeview.js', 'lib/blockcascade-cli.js', 'cli.js', 'scripts/i18n/en.txt', 'README.md']) assert.doesNotMatch(read(f), /tetris/i, f);
});

// The window itself, with a page that has only what it asks for. As in a browser, a button that goes away while it is
// chosen says so (focusout, to nothing): that is what paused the game again right after Keep Playing.
test('app: Keep Playing goes on, and nothing else does; the window stays below the top bar and says it can be moved', async () => {
  const kept = {}; for (const k of ['document', 'window', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) kept[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  let active = null; let frames = 0; const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  class El {
    constructor(cls = '') { this.cls = new Set(cls.split(' ').filter(Boolean)); this.on = {}; this.dataset = {}; this.style = {}; this.parent = null; this.kids = {}; this.textContent = ''; this.title = ''; this.offsetWidth = 320; this.offsetHeight = 470; this.html = ''; }
    get classList() { const c = this.cls; return { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) }; }
    set className(v) { this.cls = new Set(v.split(' ')); }
    set innerHTML(v) { this.html = v; if (active?.parent === this) { active = null; this.fire('focusout', { relatedTarget: null }); } this.button = /<button/.test(v) ? Object.assign(new El('btn'), { parent: this, dataset: { bc: /data-bc="(\w+)"/.exec(v)?.[1] } }) : null; }
    get innerHTML() { return this.html; }
    setAttribute() {} getContext() { return ctx; } append() {} remove() {} setPointerCapture() {}
    getBoundingClientRect() { return this.rect || { left: 0, top: 0, right: 0, bottom: 0 }; }
    addEventListener(n, f) { (this.on[n] ||= []).push(f); }
    fire(n, e = {}) { const ev = { target: this, preventDefault() {}, stopPropagation() {}, ...e }; for (let x = this; x; x = x.parent) for (const f of x.on[n] || []) f(ev); }
    querySelector(s) { return (this.kids[s] ||= Object.assign(new El(s === '.bc-note' ? 'bc-note hidden' : ''), { parent: this, dataset: s.startsWith('[data-bc') ? { bc: /"(\w+)"/.exec(s)[1] } : {} })); }
    contains(x) { for (; x; x = x.parent) if (x === this) return true; return false; }
    closest(s) { return s === 'button' ? (this.dataset.bc ? this : null) : s === '[data-bc]' ? (this.dataset.bc ? this : null) : null; }
    focus() { const was = active; active = this; if (was && was !== this) was.fire('focusout', { relatedTarget: this }); }
  }
  const ids = { 'block-cascade-btn': new El('hidden'), topbar: Object.assign(new El(), { rect: { bottom: 49 } }), 'win-ctl': Object.assign(new El(), { rect: { bottom: 48 } }), 'composer-wrap': Object.assign(new El(), { rect: { top: 374 } }) };
  let made = null;
  set('document', { getElementById: (i) => ids[i] || null, createElement: () => (made = new El()), body: new El(), addEventListener() {}, removeEventListener() {}, hidden: false, get activeElement() { return active; } });
  set('window', { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1.25, addEventListener() {}, removeEventListener() {} });
  set('localStorage', { getItem: () => null, setItem() {} }); set('requestAnimationFrame', () => ++frames); set('cancelAnimationFrame', () => {});
  const view = await import('../../public/blockcascadeview.js');
  try {
    view.setupBlockCascade({ T: (s) => s, esc: (s) => s, num: String, chat: () => 'c1', status: () => 'running' }); view.openBlockCascade();
    const note = made.querySelector('.bc-note'); const paused = () => !note.cls.has('hidden'); const well = made.querySelector('.bc-well'); const top = made.querySelector('[data-bc="pause"]');
    assert.equal(paused(), false); assert.match(made.html, /class="bc-hint">Drag to move</); assert.equal(parseFloat(made.style.top) >= 49 + 8 - 1, true, `at ${made.style.top}: below the top bar`);
    top.fire('click'); assert.equal(paused(), true); assert.match(note.html, /Keep Playing/);
    well.fire('pointerdown', { pointerType: 'mouse' }); assert.equal(paused(), true, 'a click on the board does not go on');
    note.button.focus(); note.button.fire('click'); assert.equal(paused(), false, 'Keep Playing goes on'); assert.equal(active, made, 'and the keys are the game\'s');
    well.fire('pointerdown', { pointerType: 'mouse' }); assert.equal(paused(), false, 'a click on the running board changes nothing');
    made.fire('focusout', { relatedTarget: null }); assert.equal(paused(), true, 'a click elsewhere pauses');
    top.focus(); top.fire('click'); assert.equal(paused(), false, 'the button at the top goes on too');
    for (let i = 0; i < 40 && !paused(); i++) made.fire('keydown', { key: ' ' });
    assert.match(note.html, /Game Over[\s\S]*Play Again/); top.fire('click'); assert.equal(paused(), false, 'after Game Over it starts a new game');
  } finally { view.closeBlockCascade(); for (const [k, d] of Object.entries(kept)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
});
