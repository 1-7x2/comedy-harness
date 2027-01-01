// The message box of the terminal: two lines with the text between them, like the box of the app. "It's kinda hard to use CLI version, especially
// the message, since shift + enter create new message or leave empty message" (the user, 2027-01-01): before, it was readline's one line.
//
//   Enter sends, Shift+Enter makes a new line (also Ctrl+J, Alt+Enter, "\" and Enter, for a terminal that can't tell)
//   ↑ ↓ move between lines, and at the top and the bottom to earlier messages       / and @ open a menu below the box
//   grey text in the empty box is a suggestion: Tab or → takes it                     Esc stops the AI, twice it empties the box
//
// It stays at the bottom while the AI works, and what is printed meanwhile goes above it: every write to the screen first takes the box
// away and puts it back below. Keys: lib/cli/keys.js. What the menus list and what sending does is the chat's (cli.js).
import { StringDecoder } from 'node:string_decoder';
import { renderRule, stripAnsi, theme, truncateVis } from '../cli-ui.js';
import { charWidth } from '../../public/term.js';
import { KEYS_OFF, KEYS_ON, createKeyReader } from './keys.js';

const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); const letters = (s) => [...segments.segment(s)].map((x) => x.segment);
const cells = (g) => { let n = 0; for (const c of g) n += c === '\t' ? 2 : charWidth(c); return Math.min(2, n); }; const widthOf = (s) => letters(s).reduce((a, g) => a + cells(g), 0);
// The text as rows on the screen: a line that is too long goes on in the next row, at a space when there is one. [{ start, end }]
export function rowsOf(text, width) {
  const rows = []; let at = 0;
  for (const line of String(text).split('\n')) {
    let start = at; let pos = at; let w = 0; let space = -1;
    for (const g of letters(line)) { const c = cells(g); if (w + c > width && pos > start) { const cut = space > start && /\S/.test(g) ? space : pos; rows.push({ start, end: cut, soft: true }); start = cut; w = widthOf(text.slice(start, pos)); space = -1; } pos += g.length; w += c; if (g === ' ') space = pos; }
    rows.push({ start, end: at + line.length }); at += line.length + 1;
  }
  return rows;
}
const WORD = /[\p{L}\p{N}_]/u;

// The text being written and where the cursor is, by itself (no screen, no keys).
export function createEditor() {
  let text = ''; let at = 0; let goal = -1; let last = ''; const undo = []; const redo = []; let killed = '';
  const keep = (kind) => { if (kind !== last || kind === 'step') { undo.push({ text, at }); if (undo.length > 300) undo.shift(); } redo.length = 0; last = kind; goal = -1; };
  const before = () => letters(text.slice(0, at)).at(-1)?.length || 0; const after = () => letters(text.slice(at, at + 64))[0]?.length || 0; const cut = (from, to, kind) => { if (from === to) return false; keep(kind); killed = kind === 'step' ? text.slice(from, to) : killed; text = text.slice(0, from) + text.slice(to); at = from; return true; };
  const wordLeft = () => { let i = at; while (i > 0 && !WORD.test(text[i - 1])) i--; while (i > 0 && WORD.test(text[i - 1])) i--; return i; }; const wordRight = () => { let i = at; while (i < text.length && !WORD.test(text[i])) i++; while (i < text.length && WORD.test(text[i])) i++; return i; };
  const lineStart = () => text.lastIndexOf('\n', at - 1) + 1; const lineEnd = () => { const i = text.indexOf('\n', at); return i < 0 ? text.length : i; }; const go = (i) => { at = Math.max(0, Math.min(text.length, i)); last = ''; goal = -1; };
  const nextWord = () => { let i = at; while (i < text.length && WORD.test(text[i])) i++; while (i < text.length && !WORD.test(text[i])) i++; return i; }; // (vim's w: where the next one begins)
  const me = {
    nextWord() { go(nextWord()); }, killNextWord() { const to = nextWord(); const was = at; if (to === was) return; keep('step'); killed = text.slice(was, to); text = text.slice(0, was) + text.slice(to); },
    get text() { return text; }, get at() { return at; }, set(t, i = t.length) { if (t !== text) keep('step'); text = t; at = Math.max(0, Math.min(t.length, i)); goal = -1; }, clear() { me.set(''); }, insert(s, kind = 'type') { keep(/\s$/.test(s) ? 'step' : kind); text = text.slice(0, at) + s + text.slice(at); at += s.length; },
    replace(from, to, s) { keep('step'); text = text.slice(0, from) + s + text.slice(to); at = from + s.length; }, backspace(whole = 0) { const n = whole || before(); return cut(at - n, at, whole ? 'step' : 'back'); }, remove() { const n = after(); const was = at; if (!n) return false; keep('del'); text = text.slice(0, was) + text.slice(was + n); return true; },
    left() { go(at - before()); }, right() { go(at + after()); }, wordLeft() { go(wordLeft()); }, wordRight() { go(wordRight()); }, home() { go(lineStart()); }, end() { go(lineEnd()); }, top() { go(0); }, bottom() { go(text.length); },
    killWord() { return cut(wordLeft(), at, 'step'); }, killWordRight() { const to = wordRight(); const was = at; if (to === was) return false; keep('step'); text = text.slice(0, was) + text.slice(to); return true; }, killLeft() { return cut(lineStart(), at, 'step'); }, killRight() { const to = at === lineEnd() && at < text.length ? at + 1 : lineEnd(); const was = at; if (to === was) return false; keep('step'); killed = text.slice(was, to); text = text.slice(0, was) + text.slice(to); return true; }, killLine() { const from = lineStart(); const to = Math.min(text.length, lineEnd() + 1); keep('step'); killed = text.slice(from, to); text = text.slice(0, from) + text.slice(to); at = Math.min(from, text.length); }, yank() { if (killed) me.insert(killed, 'step'); },
    undo() { const u = undo.pop(); if (!u) return false; redo.push({ text, at }); ({ text, at } = u); last = ''; return true; }, redo() { const u = redo.pop(); if (!u) return false; undo.push({ text, at }); ({ text, at } = u); last = ''; return true; },
    // One row up or down on the screen, in the same column where there is one. false: there is no such row.
    row(by, width) { const rows = rowsOf(text, width); const i = me.place(width).row; const to = rows[i + by]; if (!to) return false; const col = goal >= 0 ? goal : me.place(width).col; let pos = to.start; let w = 0; for (const g of letters(text.slice(to.start, to.end))) { if (w + cells(g) > col) break; w += cells(g); pos += g.length; } if (to.soft && pos === to.end && pos > to.start) pos -= letters(text.slice(to.start, to.end)).at(-1).length; at = pos; last = ''; goal = col; return true; },
    place(width) { const rows = rowsOf(text, width); let i = rows.findIndex((r, k) => at >= r.start && (at < r.end || (at === r.end && !r.soft) || k === rows.length - 1)); if (i < 0) i = rows.length - 1; return { row: i, col: widthOf(text.slice(rows[i].start, at)), rows }; },
  };
  return me;
}

// menu(text, at) -> { from, to, items: [{ put, label, about, run }], title } | null, or a promise of it. busy(): is the AI working?
// on: { send(text, shown), stop(), interrupt(), end(), key(k) -> true when it was something of the chat's }
export function createMessageBox({ stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, rl = null, status = () => '', menu = () => null, busy = () => false, hint = () => '', vim = null, on = {}, platform = process.platform, below = true } = {}) {
  const ed = createEditor(); const T = theme; const real = stdout.write.bind(stdout); const realErr = stderr?.write?.bind(stderr); let active = false; let paused = 0; let drawn = null; let lineStart = true; let list = null; let pick = 0; let closedFor = ''; let asked = 0; let ghost = ''; let note = ''; let noteTimer = null; let escAt = 0; const history = []; let hist = -1; let draft = ''; const pasted = new Map(); let scroll = 0; let pre = []; let ttyWrite = null; let refresh = null; let question = null;
  const cols = () => Math.max(24, stdout.columns || 80); const height = () => Math.max(8, stdout.rows || 24); const width = () => cols() - 4; const mode = { normal: false, pending: '' };
  const flash = (text, ms = 2500) => { note = text; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note = ''; draw(); }, ms); noteTimer.unref?.(); };

  // ---- drawing
  function picture() {
    const w = width(); const { row, col, rows } = ed.place(w); const most = Math.max(1, Math.min(14, height() - 8)); if (row < scroll) scroll = row; if (row >= scroll + most) scroll = row - most + 1; scroll = Math.max(0, Math.min(scroll, rows.length - most)); const seen = rows.slice(scroll, scroll + most); const rule = (up, down) => { const more = up ? ` ${up} more above ` : down ? ` ${down} more below ` : ''; const n = cols() - 1; return more && n > more.length + 8 ? `${T.rule}${'─'.repeat(3)}${T.reset}${T.faint}${more}${T.reset}${T.rule}${'─'.repeat(n - 3 - more.length)}${T.reset}` : renderRule(n); };
    const empty = !ed.text; const above = pre.slice(-Math.max(0, Math.min(10, height() - 9 - seen.length))); const out = [...above, rule(scroll, 0)]; const sign = `${T.bold}${T.accent}❯${T.reset} `;
    seen.forEach((r, i) => { const t = ed.text.slice(r.start, r.end).replace(/\t/g, '  '); out.push(`${i + scroll === 0 ? sign : '  '}${empty ? `${T.faint}${truncateVis(ghost || hint(), w)}${T.reset}` : paint(t)}`); }); out.push(rule(0, rows.length - scroll - seen.length));
    if (list?.items.length) { const room = Math.max(3, Math.min(8, height() - out.length - 3)); const from = Math.max(0, Math.min(pick - Math.floor(room / 2), list.items.length - room)); const shown = list.items.slice(from, from + room); const wide = Math.min(34, Math.max(...shown.map((x) => widthOf(x.label))) + 2); for (const [i, x] of shown.entries()) { const me = from + i === pick; const label = truncateVis(x.label, wide); out.push(truncateVis(`${me ? `${T.accent}❯ ${label}${T.reset}` : `  ${T.text}${label}${T.reset}`}${' '.repeat(Math.max(1, wide - widthOf(stripAnsi(label))))}${T.muted}${String(x.about || '').replace(/\s+/g, ' ')}${T.reset}`, cols() - 1)); } if (list.items.length > room) out.push(`  ${T.faint}${pick + 1} of ${list.items.length} · ↑ ↓ to choose, Tab to take it, Esc to close${T.reset}`); } else out.push(note ? truncateVis(`${T.muted}${note}${T.reset}`, cols() - 1) : status(cols() - 1));
    return { out, row: above.length + row - scroll + 1, col: 2 + (empty ? 0 : col) };
  }
  // A command at the beginning and what is mentioned with @ stand out, like in the app.
  const paint = (t) => t.replace(/^(\/[a-z][\w:-]*)|(@[\w./:\\-]+|@"[^"]+")|(\[Pasted #\d+: [^\]]+\])/gi, (m, a) => `${a && !ed.text.startsWith(a) ? '' : T.accent}${m}${T.reset}`);
  const sync = (s) => `\x1b[?2026h\x1b[?25l${s}\x1b[?25h\x1b[?2026l`;
  function away() { if (!drawn) return ''; const s = `${drawn.row ? `\x1b[${drawn.row}A` : ''}\r${drawn.below ? '\x1b8' : ''}\x1b[0J`; drawn = null; return s; }
  // The box goes below what was printed last. Room is made first (the screen moves up), so that where the printing stopped stays put.
  function place() { const p = picture(); const need = lineStart ? p.out.length - 1 : p.out.length; const s = `${need ? `${'\x1bD'.repeat(need)}\x1b[${need}A` : ''}\x1b7${lineStart ? '\r' : '\x1b[1B\r'}${p.out.map((l) => `\x1b[2K${l}`).join('\x1b[1B\r')}${p.out.length - 1 - p.row ? `\x1b[${p.out.length - 1 - p.row}A` : ''}\r${p.col ? `\x1b[${p.col}C` : ''}`; drawn = { row: p.row, below: true, out: p.out, col: p.col }; return s; }
  function draw() { if (!active || paused) return; real(sync(away() + place())); }
  const startsLine = (chunk) => { const t = String(chunk); if (/\x1b\[H[^\n\r]*$/.test(t) && !stripAnsi(t.slice(t.lastIndexOf('\x1b[H'))).trim()) return true; const i = Math.max(t.lastIndexOf('\n'), t.lastIndexOf('\r')); const rest = stripAnsi(t.slice(i + 1)); if (i < 0) return lineStart && !rest; if (rest) return false; return t[i] === '\n' || /\r(?:\x1b\[[\d;]*m)*\x1b\[[02]?K(?:\x1b\[[\d;]*m)*$/.test(t); };
  function through(write) { return (chunk, enc, cb) => { const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(typeof enc === 'string' ? enc : 'utf8'); const back = typeof enc === 'function' ? enc : cb; if (!active || paused || !text) { if (text) lineStart = startsLine(text); return write(chunk, enc, cb); } const first = away(); lineStart = startsLine(text); if (write === real) return real(`\x1b[?2026h\x1b[?25l${first}${text}${place()}\x1b[?25h\x1b[?2026l`, back); real(`\x1b[?25l${first}`); write(text); return real(`${place()}\x1b[?25h`, back); }; }

  // ---- menus
  async function look() {
    const mine = ++asked; const t = ed.text; const at = ed.at; if (closedFor && closedFor !== t) closedFor = ''; if (closedFor || (hist >= 0 && t === history[hist])) { list = null; return; } const m = menu(t, at); const got = m && typeof m.then === 'function' ? await m.catch(() => null) : m; if (mine !== asked) return; const was = list?.items[pick]?.label; list = got?.items?.length ? got : null; pick = list ? Math.max(0, list.items.findIndex((x) => x.label === was && got.keep)) : 0; if (m && typeof m.then === 'function') draw();
  }
  function take({ run = false } = {}) { const x = list?.items[pick]; if (!x) return false; ed.replace(list.from, list.to, x.put); list = null; closedFor = ed.text; if (run && x.run) { send(); return true; } if (/[/:]$/.test(x.put)) closedFor = ''; look(); return true; }

  // ---- sending
  const whole = (t) => { let s = t; for (const [mark, text] of pasted) s = s.split(mark).join(text); return s; };
  function remember(t) { if (t.trim() && history.at(-1) !== t) history.push(t); hist = -1; draft = ''; }
  function send() { const shown = ed.text; const text = whole(shown); if (!text.trim()) { ed.set(''); list = null; draw(); return; } remember(text); ed.set(''); list = null; closedFor = ''; ghost = ''; scroll = 0; pasted.clear(); draw(); on.send?.(text, shown); }
  function recall(by) { if (!history.length) return false; if (hist < 0) { if (by > 0) return false; draft = ed.text; hist = history.length; } const to = hist + by; if (to < 0) return true; if (to >= history.length) { hist = -1; ed.set(draft); } else { hist = to; ed.set(history[to]); } list = null; return true; }
  function paste(text) { const clean = text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''); const lines = clean.split('\n').length; if (lines > 12 || clean.length > 1500) { const mark = `[Pasted #${pasted.size + 1}: ${lines > 1 ? `${lines} lines` : `${clean.length} letters`}]`; pasted.set(mark, clean); ed.insert(mark, 'step'); } else ed.insert(clean, 'step'); }

  // ---- keys
  function vimKey(k) { // (/vim: a small vim, as on the line before)
    const c = k.name === 'text' ? k.text : ''; if (k.name === 'enter' || k.ctrl || !c) return false; if (mode.pending === 'd') { mode.pending = ''; if (c === 'd') ed.killLine(); else if (c === 'w') ed.killNextWord(); return true; }
    const DO = { h: () => ed.left(), l: () => ed.right(), j: () => ed.row(1, width()), k: () => ed.row(-1, width()), 0: () => ed.home(), $: () => ed.end(), w: () => ed.nextWord(), b: () => ed.wordLeft(), G: () => ed.bottom(), g: () => ed.top(), x: () => ed.remove(), d: () => { mode.pending = 'd'; }, D: () => ed.killRight(), u: () => ed.undo(), p: () => ed.yank(), i: () => { mode.normal = false; }, a: () => { ed.right(); mode.normal = false; }, A: () => { ed.end(); mode.normal = false; }, I: () => { ed.home(); mode.normal = false; }, o: () => { ed.end(); ed.insert('\n', 'step'); mode.normal = false; } };
    (Object.hasOwn(DO, c) ? DO[c] : () => {})(); return true;
  }
  function key(k) {
    const { name, ctrl, alt, shift } = k; if (on.key?.(k, api)) { draw(); return; } if (vim?.() && mode.normal && vimKey(k)) { draw(); return; } let changed = true;
    if (name === 'text') ed.insert(k.text); else if (name === 'paste') paste(k.text);
    else if (name === 'enter') {
      if (shift || ctrl || alt) ed.insert('\n', 'step'); else if (ed.text.slice(0, ed.at).endsWith('\\') && ed.at === ed.text.length) { ed.backspace(); ed.insert('\n', 'step'); } else { const x = list?.items[pick]; if (x && !(ed.text.slice(list.from, list.to).toLowerCase() === x.put.trim().toLowerCase())) { take({ run: true }); draw(); return; } send(); return; }
    } else if (name === 'tab') { if (list) take(); else if (!ed.text && (ghost || hint())) ed.set((ghost || hint()).replace(/^Try "(.*)"$/, '$1')); else changed = false; } else if (name === 'backspace') { const mark = [...pasted.keys()].find((m) => ed.text.slice(0, ed.at).endsWith(m)); if (ctrl || alt) ed.killWord(); else ed.backspace(mark ? mark.length : 0); } else if (name === 'delete') { if (ctrl) ed.killWordRight(); else ed.remove(); }
    else if (name === 'up' || name === 'down') { const by = name === 'up' ? -1 : 1; if (list) { pick = (pick + by + list.items.length) % list.items.length; draw(); return; } if (!ed.row(by, width()) && !recall(by)) { if (by < 0) ed.top(); else ed.bottom(); } draw(); return; }
    else if (name === 'left' || name === 'right') { const word = ctrl || alt; if (name === 'right' && !ed.text && ghost) ed.set(ghost); else if (name === 'left') (word ? ed.wordLeft : ed.left)(); else (word ? ed.wordRight : ed.right)(); } else if (name === 'home') (ctrl ? ed.top : ed.home)(); else if (name === 'end') (ctrl ? ed.bottom : ed.end)(); else if (name === 'pageup' && list) pick = Math.max(0, pick - 8); else if (name === 'pagedown' && list) pick = Math.min(list.items.length - 1, pick + 8);
    else if (name === 'escape') { if (list) { list = null; closedFor = ed.text; asked++; draw(); return; } if (vim?.() && !mode.normal) { mode.normal = true; draw(); return; } if (busy()) { on.stop?.(); return; } if (ed.text) { if (Date.now() - escAt < 1200) { remember(whole(ed.text)); ed.set(''); pasted.clear(); note = ''; } else { escAt = Date.now(); flash('Esc again empties the box'); } } changed = false; }
    else if (ctrl && !alt) {
      const DO = { a: () => ed.home(), e: () => ed.end(), b: () => ed.left(), f: () => ed.right(), h: () => ed.backspace(), w: () => ed.killWord(), u: () => ed.killLeft(), k: () => ed.killRight(), y: () => ed.yank(), z: () => ed.undo(), _: () => ed.undo(), p: () => recall(-1), n: () => recall(1) };
      if (name === 'c') { if (ed.text) { remember(whole(ed.text)); ed.set(''); pasted.clear(); list = null; draw(); } else on.interrupt?.(); return; } if (name === 'd') { if (ed.text) ed.remove(); else { on.end?.(); return; } } else if (name === 'l') { real('\x1b[2J\x1b[H'); drawn = null; lineStart = true; } else if (Object.hasOwn(DO, name)) DO[name](); else changed = false;
    } else if (alt && (name === 'b' || name === 'f')) (name === 'b' ? ed.wordLeft : ed.wordRight)(); else if (alt && name === 'd') ed.killWordRight(); else changed = false;
    if (changed) { if (name !== 'up' && name !== 'down' && ed.text !== history[hist]) hist = -1; look(); } draw();
  }
  const reader = createKeyReader((k) => { if (active && !paused) key(k); }, { platform }); const decoder = new StringDecoder('utf8'); const onData = (d) => { if (active && !paused) reader.feed(typeof d === 'string' ? d : decoder.write(d)); };
  // Made wider or narrower: the terminal breaks the lines anew, the box with them. What of it is above the cursor now has to go.
  const onResize = () => { if (!active || paused || !drawn) return; const n = Math.max(1, cols()); const above = drawn.out.slice(0, drawn.row).reduce((a, l) => a + Math.max(1, Math.ceil(widthOf(stripAnsi(l)) / n)), 0) + Math.floor(drawn.col / n); drawn = null; lineStart = true; real(sync(`${above ? `\x1b[${above}A` : ''}\r\x1b[0J${place()}`)); };
  const last = () => { try { real(`${KEYS_OFF(platform)}\x1b[?25h`); } catch { /* the window is gone */ } };
  const api = {
    get text() { return ed.text; }, get shown() { return active && !paused; }, get normal() { return mode.normal; }, set normal(v) { mode.normal = v; }, history, editor: ed, redraw: draw, setText(t) { ed.set(t); look(); draw(); }, suggest(t) { ghost = String(t || ''); draw(); }, preview(lines) { const next = (lines || []).map((l) => truncateVis(l, cols() - 1)); if (!next.length && !pre.length) return; pre = next; draw(); }, flash(t, ms) { flash(t, ms); draw(); }, key,
    show() {
      if (active) { draw(); return; } active = true; paused = 0; stdout.write = through(real); if (stderr && stderr !== stdout && stderr.isTTY) stderr.write = through(realErr);
      if (rl) { ttyWrite = rl._ttyWrite; refresh = rl._refreshLine; question = rl.question; rl._ttyWrite = function off(...a) { if (!api.shown) ttyWrite.apply(this, a); }; rl._refreshLine = function off(...a) { if (!api.shown) refresh.apply(this, a); };
        rl.question = function ask(q, o, cb) { const back = cb || o; let done = false; const over = () => { if (!done) { done = true; api.resume(); } }; api.pause(); (cb ? o : {})?.signal?.addEventListener('abort', over, { once: true }); return question.call(this, q, cb ? o : {}, (a) => { over(); back(a); }); }; }
      stdin.on('data', onData); stdout.on?.('resize', onResize); process.on('exit', last); real(KEYS_ON(platform)); draw();
    },
    // While somebody else has the screen and the keys: a question, a game, an editor.
    pause() { if (!active) return; if (paused++) return; real(`${away()}${KEYS_OFF(platform)}\x1b[?25h`); reader.end(); }, resume() { if (!active || !paused) return; if (--paused) return; real(KEYS_ON(platform)); draw(); },
    hide() { if (!active) return; if (!paused) real(`${away()}${KEYS_OFF(platform)}\x1b[?25h`); active = false; paused = 0; stdout.write = real; if (stderr && realErr && stderr !== stdout) stderr.write = realErr; if (rl) { rl._ttyWrite = ttyWrite; rl._refreshLine = refresh; rl.question = question; } stdin.off('data', onData); stdout.off?.('resize', onResize); process.off('exit', last); reader.end(); clearTimeout(noteTimer); },
  };
  return api;
}
// A box below running text needs the sequence that makes room without moving the cursor sideways. Windows has it since Windows 11.
export const canStayBelow = ({ platform = process.platform, release = '', env = process.env } = {}) => platform !== 'win32' || !!env.WT_SESSION || Number(String(release).split('.')[2]) >= 22000;
