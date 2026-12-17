// Text that is too long for one attachment: the first 120,000 letters go along, and the chip says so (roadmap 49).
import { dec, num } from './i18n.js';

export const MAX_TEXT = 120000;
// { text } or, when it had to be cut, { text, cut: how long it was }.
export function cutText(text, max = MAX_TEXT) {
  const t = String(text ?? '');
  return t.length > max ? { text: `${t.slice(0, max)}\n…[truncated]`, cut: t.length } : { text: t };
}
const k = (n) => (n >= 10000 ? `${num(Math.round(n / 1000))}k` : n >= 1000 ? `${dec(n / 1000)}k` : num(n));
// "cut: first 120k of 300k letters", '' when nothing was cut.
export const cutNote = (a, T, max = MAX_TEXT) => (a?.cut ? T('cut: first {0} of {1} letters', k(max), k(a.cut)) : '');
