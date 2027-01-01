// A terminal without a window, for checks: what a program writes is drawn by the app's own terminal (public/term.js), and read here as text.
import { EventEmitter } from 'node:events';
import { Term } from '../../../public/term.js';

export function screen(cols = 80, rows = 24) {
  const t = Object.create(Term.prototype); Object.assign(t, { cols, rows, back: [], st: {}, state: 0, buf: '', maxBack: 5000, onInput() {} }); Object.defineProperty(t, 'schedule', { value() {} }); t.reset();
  const line = (l) => l.map((c) => c.ch).join('').trimEnd(); const out = new EventEmitter();
  Object.assign(out, { isTTY: true, columns: cols, rows, raw: '', write(s, enc, cb) { out.raw += s; t.write(String(s).replace(/\r?\n/g, '\r\n')); (typeof enc === 'function' ? enc : cb)?.(); return true; } });
  return { out, term: t, lines: () => t.lines.map(line), all: () => [...t.back.map(line), ...t.lines.map(line)], text: () => t.lines.map(line).join('\n').trimEnd(), get cursor() { return { x: t.x, y: t.y }; } };
}
// Keys as they come from a terminal: typed on a PC with Windows, or on macOS and Linux.
export const win = (vk, uc, held = 0) => `\x1b[${vk};0;${uc};1;${held};1_\x1b[${vk};0;${uc};0;${held};1_`;
export const WIN = { enter: win(13, 13), shiftEnter: win(13, 13, 16), up: win(38, 0), down: win(40, 0), left: win(37, 0), right: win(39, 0), tab: win(9, 9), shiftTab: win(9, 9, 16), esc: win(27, 27), backspace: win(8, 8), home: win(36, 0), end: win(35, 0), ctrlC: win(67, 3, 8), ctrlD: win(68, 4, 8), ctrlZ: win(90, 26, 8), altP: win(80, 112, 2), type: (s) => [...s].map((c) => win(/[a-z0-9 ]/i.test(c) ? c.toUpperCase().charCodeAt(0) : 191, c.charCodeAt(0))).join('') };
export const VT = { enter: '\r', shiftEnter: '\x1b[13;2u', up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', tab: '\t', shiftTab: '\x1b[Z', esc: '\x1b', backspace: '\x7f', home: '\x1b[H', end: '\x1b[F', ctrlC: '\x03', ctrlD: '\x04', ctrlZ: '\x1a', altP: '\x1bp', type: (s) => s };
