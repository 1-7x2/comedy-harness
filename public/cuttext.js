// Text that is too long for one attachment: the chat keeps its first 2,000,000 letters (about 700 pages), and the chip says so (roadmap 49). What of
// it goes along with a message is decided for each model (public/attachedtext.js), at most 120,000 letters.
import { dec, num } from './i18n.js';

export const MAX_TEXT = 120000; export const KEEP_TEXT = 2000000;
// { text } or, when it had to be cut, { text, cut: how long it was }.
export function cutText(text, max = KEEP_TEXT) {
  const t = String(text ?? '');
  return t.length > max ? { text: `${t.slice(0, max)}\n…[truncated]`, cut: t.length } : { text: t };
}
const k = (n) => (n >= 10000 ? `${num(Math.round(n / 1000))}k` : n >= 1000 ? `${dec(n / 1000)}k` : num(n));
// "cut: first 120k of 300k letters", '' when nothing was cut.
export const cutNote = (a, T, max = KEEP_TEXT) => (a?.cut ? T('cut: first {0} of {1} letters', k(max), k(a.cut)) : '');
