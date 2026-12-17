// One rule for every long list: the first rows, then a button that says how many more there are and shows them. A list is
// never cut short without saying so. What you opened stays open when the app draws the list again (by its key).
// Rows are HTML strings. (Relative import: the CLI loads files that use this.)
import { many, t as T } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opened = new Set();
const button = (key, text) => `<button type="button" class="aux-mini more-btn" data-more="${esc(key)}">${esc(text)}</button>`;
const rest = (rows) => `<span class="more-rest" hidden>${rows.join('')}</span>`;
// One row too many is simply shown: a button for it would take as much room.
const fits = (rows, limit, key) => rows.length <= limit + 1 || (!!key && opened.has(key));

export const moreList = (rows, limit, key = '') => (fits(rows, limit, key) ? rows.join('') : `${rows.slice(0, limit).join('')}${rest(rows.slice(limit))}${button(key, many(rows.length - limit, 'Show 1 more', 'Show {0} more'))}`);
// The newest are at the end (a helper's steps): the earlier ones open above them.
export const earlierList = (rows, limit, key = '') => (fits(rows, limit, key) ? rows.join('') : `${button(key, T('Show {0} earlier', rows.length - limit))}${rest(rows.slice(0, -limit))}${rows.slice(-limit).join('')}`);
// In a sentence, where there is nothing to click: "a.js, b.js and 12 more".
export const nameList = (names, limit = 30) => (names.length <= limit + 1 ? names.join(', ') : T('{0} and {1} more', names.slice(0, limit).join(', '), names.length - limit));

export function showMore(btn) {
  const box = [btn.previousElementSibling, btn.nextElementSibling].find((x) => x?.classList?.contains('more-rest')); if (!box) return false;
  if (btn.dataset.more) opened.add(btn.dataset.more);
  box.hidden = false; btn.remove(); return true;
}
globalThis.document?.addEventListener?.('click', (e) => { const b = e.target.closest?.('[data-more]'); if (b && showMore(b)) e.preventDefault(); });
