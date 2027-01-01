// A small terminal for the Terms pane: enough of a VT100/xterm to show a real shell (PowerShell through ConPTY,
// bash) with its colors, cursor moves, erasing, scroll regions, the alternate screen of full-screen programs and
// a scrollback; keys go back as the escape sequences shells expect. Also ansiToHtml(), the colors of a command's
// output for the tool cards and task logs.
//
//   const t = new Term(el, { onInput: (data) => send(data), onResize: (cols, rows) => … });
//   t.write(chunk);  t.fit();  t.dispose();

const PALETTE = ['#1f1f1f', '#e05561', '#8cc265', '#d18f52', '#4aa5f0', '#c162de', '#42b3c2', '#d7dae0',
  '#5c6370', '#ff616e', '#a5e075', '#f0a45d', '#4dc4ff', '#de73ff', '#4cd1e0', '#ffffff'];
const color256 = (n) => {
  const idx = Math.max(0, Math.min(255, Math.floor(Number(n) || 0)));
  if (idx < 16) return PALETTE[idx];
  if (idx >= 232) { const v = 8 + (idx - 232) * 10; return `rgb(${v},${v},${v})`; }
  const i = idx - 16; const lv = [0, 95, 135, 175, 215, 255];
  return `rgb(${lv[Math.floor(i / 36)]},${lv[Math.floor(i / 6) % 6]},${lv[i % 6]})`;
};
const rgb255 = (n) => Math.max(0, Math.min(255, Math.floor(Number(n) || 0)));
// How many columns a character takes: 2 for Chinese, Japanese, Korean and emoji, 0 for what joins the letter before it
// (accents, joiners), 1 for the rest. Programs count this way, so the terminal has to as well, or lines and the cursor
// end up in the wrong place.
export function charWidth(c) {
  const cp = c.codePointAt(0);
  if (cp < 0x300) return 1;
  if (/^[\p{Mn}\p{Me}\p{Cf}]/u.test(c) || (cp >= 0x1160 && cp <= 0x11ff)) return 0;
  if (cp < 0x1100) return 1;
  if (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0x303e) || (cp >= 0x3041 && cp <= 0x4dbf) || (cp >= 0x4e00 && cp <= 0xa4cf) || (cp >= 0xa960 && cp <= 0xa97f) || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe10 && cp <= 0xfe19) || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6)
    || (cp >= 0x17000 && cp <= 0x18aff) || (cp >= 0x1b000 && cp <= 0x1b2ff) || (cp >= 0x1f200 && cp <= 0x1f265) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
  return /^\p{Emoji_Presentation}/u.test(c) ? 2 : 1;
}
// A wide character fills two cells: itself (w: 2) and an empty one. Half of one left behind (something was written or
// erased over the other half) becomes a space.
function mendRow(row) {
  for (let i = 0; i < row.length; i++) {
    if (row[i].w === 2 && row[i + 1]?.ch !== '') row[i] = { ch: ' ', s: row[i].s };
    else if (row[i].ch === '' && row[i - 1]?.w !== 2) row[i] = { ch: ' ', s: row[i].s };
  }
  return row;
}
const escHtml = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BLANK = { fg: null, bg: null, b: false, d: false, i: false, u: false, inv: false };
const styleKey = (s) => `${s.fg}|${s.bg}|${+s.b}${+s.d}${+s.i}${+s.u}${+s.inv}`;
const css = (s) => {
  let fg = s.fg; let bg = s.bg;
  if (s.inv) { fg = s.bg || '#1f1f1f'; bg = s.fg || '#d7dae0'; }
  return [fg && `color:${fg}`, bg && `background:${bg}`, s.b && 'font-weight:600', s.d && 'opacity:.7', s.i && 'font-style:italic', s.u && 'text-decoration:underline'].filter(Boolean).join(';');
};
// SGR (ESC [ … m) on a style.
function sgr(st, params) {
  const p = params.length ? params : [0];
  for (let k = 0; k < p.length; k++) {
    const n = p[k];
    if (n === 0) Object.assign(st, BLANK);
    else if (n === 1) st.b = true; else if (n === 2) st.d = true; else if (n === 3) st.i = true; else if (n === 4) st.u = true; else if (n === 7) st.inv = true;
    else if (n === 22) { st.b = false; st.d = false; } else if (n === 23) st.i = false; else if (n === 24) st.u = false; else if (n === 27) st.inv = false;
    else if (n >= 30 && n <= 37) st.fg = PALETTE[n - 30]; else if (n === 39) st.fg = null;
    else if (n >= 40 && n <= 47) st.bg = PALETTE[n - 40]; else if (n === 49) st.bg = null;
    else if (n >= 90 && n <= 97) st.fg = PALETTE[n - 82]; else if (n >= 100 && n <= 107) st.bg = PALETTE[n - 92];
    else if (n === 38 || n === 48) {
      const key = n === 38 ? 'fg' : 'bg';
      if (p[k + 1] === 5) { st[key] = color256(p[k + 2] || 0); k += 2; } else if (p[k + 1] === 2) { st[key] = `rgb(${rgb255(p[k + 2])},${rgb255(p[k + 3])},${rgb255(p[k + 4])})`; k += 4; }
    }
  }
}

// A command's output as HTML with its colors (cursor moves and other codes dropped; \r overwrites the line).
export function ansiToHtml(text) {
  const st = { ...BLANK };
  let out = ''; let line = ''; let open = '';
  const flush = () => { out += line; line = ''; };
  const parts = String(text).split(/(\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\r\n|\r|\n)/);
  for (const part of parts) {
    if (!part) continue;
    if (part === '\n' || part === '\r\n') { flush(); out += '\n'; continue; }
    if (part === '\r') { line = open ? `<span style="${open}">` : ''; continue; } // progress bars rewrite their line
    const m = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (m) { sgr(st, m[1] ? m[1].split(';').map(Number) : []); const c = css(st); if (open) line += '</span>'; open = c; if (c) line += `<span style="${c}">`; continue; }
    if (part[0] === '\x1b') continue;
    line += escHtml(part);
  }
  flush();
  if (open) out += '</span>';
  return out;
}

export class Term {
  constructor(el, { onInput = () => {}, onResize = () => {}, scrollback = 2000 } = {}) {
    this.el = el; this.onInput = onInput; this.onResize = onResize; this.maxBack = scrollback;
    this.cols = 80; this.rows = 24; this.back = []; this.st = { ...BLANK }; this.state = 0; this.buf = ''; this.appCursor = false; this.paste = false; this.cursorOn = true;
    this.reset();
    el.classList.add('term'); el.tabIndex = -1;
    this.view = document.createElement('div'); this.view.className = 'term-view'; el.appendChild(this.view);
    // Typed text arrives in a hidden text field (so other scripts' input methods work too); keys like arrows,
    // Enter and Ctrl combinations are read from the key presses.
    this.ta = document.createElement('textarea'); this.ta.className = 'term-input'; this.ta.setAttribute('aria-label', 'Terminal Input'); this.ta.spellcheck = false; this.ta.autocapitalize = 'off';
    el.appendChild(this.ta);
    this.onFocus = () => { if (document.activeElement !== this.ta) this.ta.focus({ preventScroll: true }); this.schedule(); };
    this.onMouseDown = () => setTimeout(() => { if (!String(getSelection())) this.onFocus(); }, 0);
    el.addEventListener('mousedown', this.onMouseDown);
    el.addEventListener('focus', this.onFocus);
    this.ta.addEventListener('focus', () => { el.classList.add('focused'); this.schedule(); });
    this.ta.addEventListener('blur', () => { el.classList.remove('focused'); this.schedule(); });
    this.composing = false;
    this.ta.addEventListener('compositionstart', () => { this.composing = true; });
    this.ta.addEventListener('compositionend', (e) => { this.composing = false; if (e.data) this.onInput(e.data); this.ta.value = ''; });
    this.ta.addEventListener('input', (e) => { if (this.composing || e.isComposing) return; if (this.ta.value) this.onInput(this.ta.value.replace(/\r?\n/g, '\r')); this.ta.value = ''; });
    this.onKey = (e) => this.key(e); this.ta.addEventListener('keydown', this.onKey);
    this.onPaste = (e) => { e.preventDefault(); this.sendPaste(e.clipboardData.getData('text')); }; this.ta.addEventListener('paste', this.onPaste);
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(el);
    this.fitRaf = requestAnimationFrame(() => this.fit());
  }
  blankLine() { return Array.from({ length: this.cols }, () => ({ ch: ' ', s: BLANK })); }
  reset() { this.lines = Array.from({ length: this.rows }, () => this.blankLine()); this.x = 0; this.y = 0; this.top = 0; this.bottom = this.rows - 1; this.saved = { x: 0, y: 0 }; this.alt = null; this.wrapNext = false; }
  // Columns and rows from the box's size and the font's cell.
  fit() {
    // One row as the view draws it (a div), and ten characters in it: the cell's height and width.
    const probe = document.createElement('div'); probe.style.visibility = 'hidden'; const span = document.createElement('span'); span.textContent = 'MMMMMMMMMM'; probe.appendChild(span); this.view.appendChild(probe);
    const cw = span.getBoundingClientRect().width / 10 || 7.5; const ch = probe.getBoundingClientRect().height || 16; probe.remove();
    const cols = Math.max(20, Math.floor((this.el.clientWidth - 12) / cw)); const rows = Math.max(5, Math.floor((this.el.clientHeight - 8) / ch));
    if (cols === this.cols && rows === this.rows) return;
    const fixRow = (r) => { while (r.length < cols) r.push({ ch: ' ', s: BLANK }); r.length = cols; return mendRow(r); };
    this.lines = this.lines.map(fixRow);
    while (this.lines.length < rows) this.lines.push(Array.from({ length: cols }, () => ({ ch: ' ', s: BLANK })));
    while (this.lines.length > rows) { const l = this.lines.shift(); if (!this.alt) this.pushBack(l); this.y = Math.max(0, this.y - 1); }
    this.cols = cols; this.rows = rows; this.top = 0; this.bottom = rows - 1; this.x = Math.min(this.x, cols - 1); this.y = Math.min(this.y, rows - 1);
    this.onResize(cols, rows); this.draw();
  }
  pushBack(line) { this.back.push(line); if (this.back.length > this.maxBack) this.back.splice(0, this.back.length - this.maxBack); }
  scrollUp(n = 1) { for (let k = 0; k < n; k++) { const l = this.lines.splice(this.top, 1)[0]; if (this.top === 0 && !this.alt) this.pushBack(l); this.lines.splice(this.bottom, 0, this.blankLine()); } }
  scrollDown(n = 1) { for (let k = 0; k < n; k++) { this.lines.splice(this.bottom, 1); this.lines.splice(this.top, 0, this.blankLine()); } }
  lineFeed() { if (this.y === this.bottom) this.scrollUp(); else if (this.y < this.rows - 1) this.y++; }
  put(ch) {
    const w = charWidth(ch);
    if (w === 0) { // an accent: part of the character before it
      const line = this.lines[this.y]; let at = this.wrapNext ? this.x : this.x - 1;
      if (at > 0 && line[at]?.ch === '') at--;
      if (at >= 0 && line[at] && line[at].ch.length < 16) line[at] = { ...line[at], ch: line[at].ch + ch };
      return;
    }
    if (this.wrapNext) { this.x = 0; this.lineFeed(); this.wrapNext = false; }
    if (w === 2 && this.x === this.cols - 1) { this.lines[this.y][this.x] = { ch: ' ', s: { ...this.st } }; this.x = 0; this.lineFeed(); } // no room for both halves: the next line
    const line = this.lines[this.y];
    const torn = line[this.x].ch === '' || line[this.x].w === 2 || line[this.x + w - 1]?.w === 2;
    line[this.x] = w === 2 ? { ch, s: { ...this.st }, w } : { ch, s: { ...this.st } };
    if (w === 2) line[this.x + 1] = { ch: '', s: { ...this.st } };
    if (torn) mendRow(line);
    if (this.x + w >= this.cols) { this.x = this.cols - 1; this.wrapNext = true; } else this.x += w;
  }
  erase(line, from, to) { for (let i = Math.max(0, from); i < Math.min(this.cols, to); i++) line[i] = { ch: ' ', s: { ...BLANK, bg: this.st.bg } }; mendRow(line); }
  write(data) {
    for (const c of String(data)) {
      const code = c.codePointAt(0);
      if (this.state === 0) {
        if (c === '\x1b') { this.state = 1; continue; }
        if (c === '\r') { this.x = 0; this.wrapNext = false; } else if (c === '\n' || c === '\x0b' || c === '\x0c') { this.lineFeed(); this.wrapNext = false; } else if (c === '\b') { this.x = Math.max(0, this.x - 1); this.wrapNext = false; } else if (c === '\t') { this.x = Math.min(this.cols - 1, (Math.floor(this.x / 8) + 1) * 8); } else if (c === '\x07') { /* bell */ } else if (code >= 32) this.put(c);
      } else if (this.state === 1) { // after ESC
        if (c === '[') { this.state = 2; this.buf = ''; } else if (c === ']') { this.state = 3; this.buf = ''; } else if (c === '(' || c === ')') { this.state = 4; } else {
          if (c === '7') this.saved = { x: this.x, y: this.y }; else if (c === '8') { this.x = Math.max(0, Math.min(this.cols - 1, this.saved.x)); this.y = Math.max(0, Math.min(this.rows - 1, this.saved.y)); } else if (c === 'M') { if (this.y === this.top) this.scrollDown(); else this.y = Math.max(0, this.y - 1); } else if (c === 'D') this.lineFeed(); else if (c === 'E') { this.x = 0; this.lineFeed(); } else if (c === 'c') { this.st = { ...BLANK }; this.reset(); }
          this.state = 0;
        }
      } else if (this.state === 2) { // CSI
        if (code >= 0x40 && code <= 0x7e) { this.csi(this.buf, c); this.state = 0; } else if (this.buf.length < 4096) this.buf += c;
      } else if (this.state === 3) { // OSC: until BEL or ESC \ (a window title: not shown)
        if (c === '\x07') this.state = 0; else if (c === '\x1b') this.state = 5; else if (this.buf.length < 4096) this.buf += c;
      } else if (this.state === 4) this.state = 0; // a character set: ignored
      else if (this.state === 5) this.state = 0;
    }
    this.schedule();
  }
  csi(raw, f) {
    if (/^[<=>]/.test(raw)) return; // (what only newer terminals can do, like telling Shift+Enter apart: ESC[>1u moved the cursor here, and ESC[>4;1m underlined)
    const priv = raw.startsWith('?'); const params = (priv ? raw.slice(1) : raw).split(';').map((x) => (x === '' ? NaN : Number(x)));
    const n = (i, d = 1) => (Number.isFinite(params[i]) && params[i] > 0 ? params[i] : d);
    const clampY = () => { this.y = Math.max(0, Math.min(this.rows - 1, this.y)); }; const clampX = () => { this.x = Math.max(0, Math.min(this.cols - 1, this.x)); };
    this.wrapNext = false;
    switch (f) {
      case 'A': this.y -= n(0); clampY(); break;
      case 'B': case 'e': this.y += n(0); clampY(); break;
      case 'C': case 'a': this.x += n(0); clampX(); break;
      case 'D': this.x -= n(0); clampX(); break;
      case 'E': this.x = 0; this.y += n(0); clampY(); break;
      case 'F': this.x = 0; this.y -= n(0); clampY(); break;
      case 'G': case '`': this.x = n(0) - 1; clampX(); break;
      case 'd': this.y = n(0) - 1; clampY(); break;
      case 'H': case 'f': this.y = n(0) - 1; this.x = n(1) - 1; clampY(); clampX(); break;
      case 'J': {
        const m = Number.isFinite(params[0]) ? params[0] : 0;
        if (m === 0) { this.erase(this.lines[this.y], this.x, this.cols); for (let r = this.y + 1; r < this.rows; r++) this.erase(this.lines[r], 0, this.cols); }
        else if (m === 1) { this.erase(this.lines[this.y], 0, this.x + 1); for (let r = 0; r < this.y; r++) this.erase(this.lines[r], 0, this.cols); }
        else { for (let r = 0; r < this.rows; r++) this.erase(this.lines[r], 0, this.cols); if (m === 3) this.back = []; }
        break;
      }
      case 'K': { const m = Number.isFinite(params[0]) ? params[0] : 0; if (m === 0) this.erase(this.lines[this.y], this.x, this.cols); else if (m === 1) this.erase(this.lines[this.y], 0, this.x + 1); else this.erase(this.lines[this.y], 0, this.cols); break; }
      case 'L': if (this.y >= this.top && this.y <= this.bottom) for (let k = 0, lim = Math.min(n(0), this.rows); k < lim; k++) { this.lines.splice(this.bottom, 1); this.lines.splice(this.y, 0, this.blankLine()); } break;
      case 'M': if (this.y >= this.top && this.y <= this.bottom) for (let k = 0, lim = Math.min(n(0), this.rows); k < lim; k++) { this.lines.splice(this.y, 1); this.lines.splice(this.bottom, 0, this.blankLine()); } break;
      case 'P': { const l = this.lines[this.y]; l.splice(this.x, Math.min(n(0), this.cols)); while (l.length < this.cols) l.push({ ch: ' ', s: BLANK }); mendRow(l); break; }
      case '@': { const l = this.lines[this.y]; for (let k = 0, lim = Math.min(n(0), this.cols); k < lim; k++) l.splice(this.x, 0, { ch: ' ', s: BLANK }); l.length = this.cols; mendRow(l); break; }
      case 'X': this.erase(this.lines[this.y], this.x, this.x + Math.min(n(0), this.cols)); break;
      case 'S': this.scrollUp(Math.min(n(0), this.rows)); break;
      case 'T': this.scrollDown(Math.min(n(0), this.rows)); break;
      case 'm': sgr(this.st, params.map((x) => (Number.isFinite(x) ? x : 0))); break;
      case 'r': this.top = n(0) - 1; this.bottom = Math.min(this.rows - 1, n(1, this.rows) - 1); if (this.top >= this.bottom) { this.top = 0; this.bottom = this.rows - 1; } this.x = 0; this.y = this.top; break;
      case 's': this.saved = { x: this.x, y: this.y }; break;
      case 'u': this.x = this.saved.x; this.y = this.saved.y; clampX(); clampY(); break;
      case 'n': if (params[0] === 6) this.onInput(`\x1b[${this.y + 1};${this.x + 1}R`); else if (params[0] === 5) this.onInput('\x1b[0n'); break; // where the cursor is (ConPTY asks)
      case 'c': if (!raw.startsWith('>')) this.onInput('\x1b[?1;2c'); break;
      case 'h': case 'l': if (priv) for (const p of params) {
        const on = f === 'h';
        if (p === 25) this.cursorOn = on; else if (p === 1) this.appCursor = on; else if (p === 2004) this.paste = on;
        else if (p === 1049 || p === 1047 || p === 47) {
          if (on && !this.alt) { this.alt = { lines: this.lines, x: this.x, y: this.y }; this.lines = Array.from({ length: this.rows }, () => this.blankLine()); this.x = 0; this.y = 0; }
          else if (!on && this.alt) {
            this.lines = this.alt.lines.map((r) => { while (r.length < this.cols) r.push({ ch: ' ', s: BLANK }); r.length = this.cols; return mendRow(r); });
            while (this.lines.length < this.rows) this.lines.push(this.blankLine());
            if (this.lines.length > this.rows) this.lines.length = this.rows;
            this.x = this.alt.x; this.y = this.alt.y; clampX(); clampY(); this.alt = null;
          }
        }
      } break;
      default: break;
    }
  }
  schedule() { if (this.pending) return; this.pending = requestAnimationFrame(() => { this.pending = 0; this.draw(); }); }
  draw() {
    const stick = this.el.scrollTop + this.el.clientHeight >= this.el.scrollHeight - 4;
    const row = (cells, y) => {
      let html = ''; let key = null; let text = '';
      const end = () => { if (text) html += key === styleKey(BLANK) ? text : `<span style="${css(cells.find(() => true) && runStyle)}">${text}</span>`; text = ''; };
      const at = cells[this.x]?.ch === '' ? this.x - 1 : this.x; // (on the second half of a wide character: the whole of it is lit)
      let runStyle = BLANK;
      for (let x = 0; x < cells.length; x++) {
        const c = cells[x]; let s = c.s;
        if (y === this.y && x === at && this.cursorOn && this.el.classList.contains('focused')) s = { ...s, inv: !s.inv };
        const k = styleKey(s);
        if (k !== key) { end(); key = k; runStyle = s; }
        text += c.w === 2 ? `<span class="tw">${escHtml(c.ch)}</span>` : escHtml(c.ch); // (two columns wide, whatever font draws it)
      }
      end();
      return html.replace(/\s+$/, '') || ' ';
    };
    const shown = this.alt ? this.lines : [...this.back.slice(-this.maxBack), ...this.lines];
    const off = this.alt ? 0 : this.back.length;
    this.view.innerHTML = shown.map((l, i) => `<div>${row(l, i - off)}</div>`).join('');
    if (stick) this.el.scrollTop = this.el.scrollHeight;
  }
  sendPaste(text) { if (!text) return; this.onInput(this.paste ? `\x1b[200~${text}\x1b[201~` : text.replace(/\r?\n/g, '\r')); }
  key(e) {
    if (e.isComposing || e.keyCode === 229) return; // an input method is composing
    const k = e.key; let out = null;
    const arrows = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D' };
    if (e.ctrlKey && !e.altKey && (k === 'c' || k === 'C') && String(getSelection()).length) return; // copy the selection
    if (e.ctrlKey && !e.altKey && (k === 'v' || k === 'V')) { e.preventDefault(); navigator.clipboard.readText().then((t) => this.sendPaste(t)).catch(() => {}); return; }
    if (Object.hasOwn(arrows, k)) out = `\x1b${this.appCursor ? 'O' : '['}${arrows[k]}`;
    else if (k === 'Enter') out = '\r'; else if (k === 'Backspace') out = e.ctrlKey ? '\x17' : '\x7f'; else if (k === 'Tab') out = e.shiftKey ? '\x1b[Z' : '\t'; else if (k === 'Escape') out = '\x1b';
    else if (k === 'Home') out = '\x1b[H'; else if (k === 'End') out = '\x1b[F'; else if (k === 'Delete') out = '\x1b[3~'; else if (k === 'Insert') out = '\x1b[2~'; else if (k === 'PageUp') out = '\x1b[5~'; else if (k === 'PageDown') out = '\x1b[6~';
    else if (/^F([1-9]|1[0-2])$/.test(k)) out = ['\x1bOP', '\x1bOQ', '\x1bOR', '\x1bOS', '\x1b[15~', '\x1b[17~', '\x1b[18~', '\x1b[19~', '\x1b[20~', '\x1b[21~', '\x1b[23~', '\x1b[24~'][Number(k.slice(1)) - 1];
    else if (e.ctrlKey && !e.altKey && k.length === 1 && /[a-z@\[\\\]^_]/i.test(k)) out = String.fromCharCode(k.toUpperCase().charCodeAt(0) & 31);
    else if (k.length === 1 && e.altKey && !e.ctrlKey && !e.metaKey) out = `\x1b${k}`; // plain typing comes through the text field
    if (out == null) return;
    e.preventDefault(); this.onInput(out);
  }
  focus() { this.onFocus(); }
  dispose() { this.ro.disconnect(); this.ta.removeEventListener('keydown', this.onKey); this.ta.removeEventListener('paste', this.onPaste); this.el.removeEventListener('focus', this.onFocus); this.el.removeEventListener('mousedown', this.onMouseDown); cancelAnimationFrame(this.fitRaf); cancelAnimationFrame(this.pending); }
}
