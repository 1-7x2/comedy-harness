// What was pressed in a terminal, out of the bytes it sends. A terminal sends the same "\r" for Enter and Shift+Enter, unless it is asked
// to tell them apart, and each kind is asked in its own way:
//   Windows (the old console and Windows Terminal)   ESC[?9001h   every key as ESC[ key ; … ; letter ; down ; held keys ; times _
//   macOS, Linux (kitty, WezTerm, Ghostty, iTerm2…)  ESC[>1u      ESC[13;2u for Shift+Enter
//   xterm and its relatives                           ESC[>4;1m    ESC[27;2;13~
// A terminal that knows none of them sends the plain keys, and then Ctrl+J, Alt+Enter or "\" and Enter make a new line.
// Used by the message box (lib/cli/messagebox.js). Pure but for the one timer that tells a lone Esc from the beginning of a sequence.
export const KEYS_ON = (platform = process.platform) => (platform === 'win32' ? '\x1b[?9001h\x1b[?2004h' : '\x1b[>1u\x1b[>4;1m\x1b[?2004h');
export const KEYS_OFF = (platform = process.platform) => (platform === 'win32' ? '\x1b[?2004l\x1b[?9001l' : '\x1b[?2004l\x1b[>4;0m\x1b[<u');

const FINAL = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end', P: 'f1', Q: 'f2', R: 'f3', S: 'f4', E: 'clear' };
const TILDE = { 1: 'home', 2: 'insert', 3: 'delete', 4: 'end', 5: 'pageup', 6: 'pagedown', 7: 'home', 8: 'end', 11: 'f1', 12: 'f2', 13: 'f3', 14: 'f4', 15: 'f5', 17: 'f6', 18: 'f7', 19: 'f8', 20: 'f9', 21: 'f10', 23: 'f11', 24: 'f12' };
const CODE = { 13: 'enter', 9: 'tab', 27: 'escape', 127: 'backspace', 8: 'backspace', 32: 'space', 57414: 'enter', 57417: 'left', 57418: 'right', 57419: 'up', 57420: 'down', 57423: 'home', 57424: 'end', 57426: 'delete' };
const VK = { 8: 'backspace', 9: 'tab', 13: 'enter', 27: 'escape', 33: 'pageup', 34: 'pagedown', 35: 'end', 36: 'home', 37: 'left', 38: 'up', 39: 'right', 40: 'down', 45: 'insert', 46: 'delete' };
const held = (m) => { const k = Math.max(0, (Number(m) || 1) - 1); return { shift: !!(k & 1), alt: !!(k & 2), ctrl: !!(k & 4) }; };

// onKey({ name, text, shift, alt, ctrl }): name 'text' for letters, 'paste' for what was pasted, else the key (one letter with ctrl or alt).
export function createKeyReader(onKey, { platform = process.platform, wait = 45 } = {}) {
  let buf = ''; let pasting = null; let timer = null; let inner = null; let high = ''; const win = platform === 'win32';
  const key = (name, more = {}) => onKey({ name, text: '', shift: false, alt: false, ctrl: false, ...more });
  const plain = (c) => { const n = c.charCodeAt(0); if (c === '\r') key('enter'); else if (c === '\n') key('enter', { ctrl: true }); else if (c === '\t') key('tab'); else if (c === '\x7f') key('backspace'); else if (c === '\b') key('backspace', { ctrl: win }); else if (n === 0) key('space', { ctrl: true }); else if (n === 31) key('_', { ctrl: true }); else if (n < 27) key(String.fromCharCode(n + 96), { ctrl: true }); };
  const pasted = (text) => key('paste', { text: text.replace(/\r\n?/g, '\n') });
  // One key of Windows: [ key, place, letter, down, held, times ]
  function windows([vk, , uc, down, cs, times]) {
    const ctrl = !!(cs & 0xC); const alt = !!(cs & 3); const shift = !!(cs & 0x10); const altGr = (cs & 1) && (cs & 8); const c = uc ? String.fromCharCode(uc) : ''; inner ||= createKeyReader(onKey, { platform, wait });
    if (!down) { if (vk === 18 && c) inner.feed(c); return; } // (Alt and a number on the keypad: the letter comes when Alt is let go)
    if (inner.pasting()) { if (c) inner.feed(vk === 13 ? '\n' : c); return; }
    if (vk === 0 || vk === 231) { if (c) inner.feed(c); return; } // (pasted, an input method, or a sequence in pieces)
    if (high || (uc >= 0xD800 && uc < 0xDC00)) { if (high) { const both = high + c; high = ''; key('text', { text: both }); } else high = c; return; } // (an emoji comes in two halves)
    if (VK[vk] && uc < 32) { for (let i = 0; i < Math.max(1, times); i++) key(VK[vk], { ctrl, alt, shift }); return; } if (vk >= 112 && vk <= 123) { key(`f${vk - 111}`, { ctrl, alt, shift }); return; } if ([16, 17, 18, 20, 91, 92, 93, 144, 145].includes(vk)) return;
    if (c && uc >= 32 && (!ctrl || altGr)) { if (alt && !altGr) key(c.toLowerCase(), { alt, shift }); else key('text', { text: c.repeat(Math.max(1, times)) }); return; } if (ctrl) { if (vk >= 65 && vk <= 90) key(String.fromCharCode(vk + 32), { ctrl, alt, shift }); else if (vk === 189) key('_', { ctrl }); else if (vk === 32) key('space', { ctrl }); }
  }
  function one() { // the next thing at the front of buf: true when something was taken
    if (pasting !== null) { const end = buf.indexOf('\x1b[201~'); if (end < 0) { const keep = Math.max(0, buf.length - 5); pasting += buf.slice(0, keep); buf = buf.slice(keep); return false; } const text = pasting + buf.slice(0, end); pasting = null; buf = buf.slice(end + 6); pasted(text); return true; }
    if (!buf) return false; if (buf[0] !== '\x1b') { const m = /^[^\x00-\x1f\x7f\x1b]+/.exec(buf); if (m) { buf = buf.slice(m[0].length); key('text', { text: m[0] }); return true; } const c = buf[0]; buf = buf.slice(1); plain(c); return true; }
    let m = /^\x1b\[(\d*);(\d*);(\d*);(\d*);(\d*);(\d*)_/.exec(buf); if (m) { buf = buf.slice(m[0].length); windows(m.slice(1).map((x) => Number(x) || 0)); return true; } if (buf.startsWith('\x1b[200~')) { buf = buf.slice(6); pasting = ''; return true; }
    m = /^\x1b\[([?<=>]?)([\d;:]*)([ -/]*)([@-~])/.exec(buf);
    if (m) {
      buf = buf.slice(m[0].length); if (m[1]) return true; const p = m[2].split(';').map((x) => Number(x.split(':')[0]) || 0); const h = held(p[1]); const end = m[4];
      if (end === 'Z') key('tab', { shift: true }); else if (end === '~') { if (p[0] === 27 && p[2]) typed(p[2], h); else if (TILDE[p[0]]) key(TILDE[p[0]], h); } else if (end === 'u') typed(p[0], h); else if (FINAL[end]) key(FINAL[end], h); return true;
    }
    m = /^\x1bO([A-Za-z])/.exec(buf); if (m) { buf = buf.slice(3); if (FINAL[m[1]]) key(FINAL[m[1]]); else if (m[1] === 'M') key('enter'); return true; }
    if (/^\x1b(?:\[[\d;:?<=>]*|O)?$/.test(buf)) return false; // (the rest is on its way)
    if (buf[1] === '\x1b') { buf = buf.slice(1); key('escape'); return true; } const c = [...buf.slice(1)][0]; buf = buf.slice(1 + c.length); if (c === '\r' || c === '\n') key('enter', { alt: true }); else if (c === '\x7f' || c === '\b') key('backspace', { alt: true }); else if (c >= ' ') key(c.toLowerCase(), { alt: true, shift: c !== c.toLowerCase() }); return true;
  }
  // A letter that came as a number (kitty, xterm)
  function typed(code, h) { if (CODE[code] && code !== 32) { key(CODE[code], h); return; } if (code < 32 || code > 0x10FFFF) return; const c = String.fromCodePoint(code); if (h.ctrl || h.alt) key(c === ' ' ? 'space' : c.toLowerCase(), h); else key('text', { text: h.shift ? c.toUpperCase() : c }); }
  return {
    pasting: () => pasting !== null,
    feed(data) {
      clearTimeout(timer); const s = String(data);
      // Pasted in a terminal that doesn't mark it: letters and line ends in one go. Nobody types that fast, and every line was sent by itself.
      if (pasting === null && !buf && !s.includes('\x1b') && s.length > 2 && /[\r\n]/.test(s.replace(/[\r\n]+$/, '')) && /[^\x00-\x1f\x7f]/.test(s)) { pasted(s); return; }
      buf += s; while (one()) { /* until nothing whole is left */ }
      if (buf && pasting === null) { timer = setTimeout(() => { if (buf === '\x1b') { buf = ''; key('escape'); } else { const c = buf; buf = ''; if (c === '\x1b[') key('[', { alt: true }); else if (c === '\x1bO') key('o', { alt: true, shift: true }); } }, wait); timer.unref?.(); }
    },
    end() { clearTimeout(timer); inner?.end(); buf = ''; pasting = null; },
  };
}
