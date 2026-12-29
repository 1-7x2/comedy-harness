// Key names for the computer tool on macOS and Linux (roadmap Later 1): the same chords the Windows helper takes
// ("ctrl+c", "alt+tab", "Enter", "f5"), as macOS virtual key codes (kVK_*, the positions of a US keyboard) and X11
// keysyms. ctrl is Control on every system; meta (cmd, win, super) is Command on a Mac and Super on Linux.
const ALIASES = {
  control: 'ctrl', ctl: 'ctrl', option: 'alt', opt: 'alt', altgr: 'alt', cmd: 'meta', command: 'meta', win: 'meta', windows: 'meta', super: 'meta', os: 'meta',
  return: 'enter', esc: 'escape', del: 'delete', bksp: 'backspace', back: 'backspace', pgup: 'pageup', pgdn: 'pagedown', page_up: 'pageup', page_down: 'pagedown',
  ins: 'insert', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', spacebar: 'space', caps: 'capslock', prtsc: 'printscreen', print: 'printscreen',
  plus: '+', minus: '-', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';', quote: "'", backquote: '`', equals: '=',
};
export const MODIFIERS = ['ctrl', 'shift', 'alt', 'meta'];
export const keyName = (k) => { const s = String(k || '').trim().toLowerCase(); return Object.hasOwn(ALIASES, s) ? ALIASES[s] : s; };

// "ctrl+shift+t" -> { mods: ['ctrl', 'shift'], key: 't' }; "+" alone and "ctrl++" work too.
export function parseChord(chord) {
  const raw = String(chord || '').trim();
  if (!raw) throw new Error('keys cannot be empty');
  const parts = raw === '+' ? ['+'] : raw.replace(/\+\s*\+$/, '+plus').split('+').map((p) => p.trim()).filter(Boolean);
  const names = parts.map(keyName);
  const mods = []; let key = '';
  for (const n of names) { if (MODIFIERS.includes(n) && (names.length > 1 || key)) { if (!mods.includes(n)) mods.push(n); } else key = n; }
  if (!key && mods.length) key = mods.pop(); // "shift" alone
  return { mods, key };
}

// macOS virtual key codes (HIToolbox Events.h, kVK_ANSI_* and kVK_*).
export const MAC_KEYCODES = Object.freeze({
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17,
  1: 18, 2: 19, 3: 20, 4: 21, 6: 22, 5: 23, '=': 24, 9: 25, 7: 26, '-': 27, 8: 28, 0: 29, ']': 30, o: 31, u: 32, '[': 33, i: 34, p: 35,
  enter: 36, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44, n: 45, m: 46, '.': 47, tab: 48, space: 49, '`': 50,
  backspace: 51, escape: 53, meta: 55, shift: 56, capslock: 57, alt: 58, ctrl: 59, fn: 63,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111, f13: 105, f14: 107, f15: 113, f16: 106, f17: 64, f18: 79, f19: 80, f20: 90,
  help: 114, insert: 114, home: 115, pageup: 116, delete: 117, end: 119, pagedown: 121, left: 123, right: 124, down: 125, up: 126,
});
// CGEventFlags for the modifiers.
export const MAC_FLAGS = Object.freeze({ shift: 0x20000, ctrl: 0x40000, alt: 0x80000, meta: 0x100000 });
export const macFlags = (mods) => (mods || []).reduce((f, m) => { const k = keyName(m); return f | (Object.hasOwn(MAC_FLAGS, k) ? MAC_FLAGS[k] : 0); }, 0);

// X11 keysyms (X11/keysymdef.h).
export const X11_KEYSYMS = Object.freeze({
  enter: 0xff0d, tab: 0xff09, escape: 0xff1b, backspace: 0xff08, delete: 0xffff, insert: 0xff63, home: 0xff50, end: 0xff57,
  left: 0xff51, up: 0xff52, right: 0xff53, down: 0xff54, pageup: 0xff55, pagedown: 0xff56, space: 0x20, capslock: 0xffe5,
  printscreen: 0xff61, menu: 0xff67, pause: 0xff13, scrolllock: 0xff14, numlock: 0xff7f,
  shift: 0xffe1, ctrl: 0xffe3, alt: 0xffe9, meta: 0xffeb,
  ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`f${i + 1}`, 0xffbe + i])),
});
// A key's keysym: a named key, or the character itself (Latin-1 as is, the rest as Unicode keysyms).
export function x11Keysym(key) {
  const k = keyName(key);
  if (Object.hasOwn(X11_KEYSYMS, k)) return X11_KEYSYMS[k];
  const ch = [...String(key)];
  if (ch.length !== 1) throw new Error(`Unknown key "${key}"`);
  const cp = ch[0].codePointAt(0);
  return cp < 0x100 ? cp : 0x01000000 + cp;
}
