// The search box of Settings: finds a setting on any page and takes you to it. The pages themselves are the list: each
// page's HTML is read for its fields, tick boxes and buttons, so a new setting is found without being added anywhere.
// What is behind a button (a window of its own) is found by the words in BEHIND.
import { fold } from './chatsearch.js';

// Words for what a button opens, by its id.
const BEHIND = {
  's-personal': 'custom instructions your name nickname greeting tone style warmth emoji pronouns occupation',
  's-keys': 'shortcut hotkey keybinding keyboard', 's-notices': 'toast notification history errors', 's-desktop': 'tray login startup quick entry hotkey link',
  's-lsp': 'language server formatter codegraph rtk rea typescript python install diagnostics', 's-ubrowser': 'chrome edge extension bridge',
  's-storage': 'disk clean up delete old retention traces telemetry screenshots space', 's-webhooks': 'http post github stripe listener port',
  's-trust': 'project folder hooks allow', 's-ms-local': 'lm studio llama.cpp vllm strata server port', 's-ms-signin': 'oauth login account client id',
  's-ms-prices': 'cost budget spend cap limit usd money models.dev', 's-ms-check': 'test provider key streaming', 's-phone': 'qr pair mobile android iphone ntfy',
  's-web-min': 'web results per answer minimum maximum how many number count slider searxng internet google',
};
const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// The words of an element in the app's language, without the ones in "skip".
function words(el, T, skip = '') {
  if (!el) return '';
  const out = [];
  const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) { const t = clean(c.data); if (t) out.push(T(t)); } else if (c.nodeType === 1 && !/^(?:svg|select|textarea|script|style)$/i.test(c.tagName) && !(skip && c.matches(skip))) walk(c); } };
  walk(el);
  return clean(out.join(' ')).replace(/^[:.,·–\u2014-]+\s*/, ''); // ("Download Guard": "Always ask…", without its colon)
}
// One page's settings: [{ tab, id, name, title, help }]. root: the page's HTML in an element (it need not be shown).
export function readSettings(root, tab, T = (x) => x) {
  const out = []; const seen = new Set();
  const add = (el, title, help = '') => {
    const key = el?.id || (el?.name ? `${el.name}=${el.value}` : ''); if (!key || !title || seen.has(key)) return;
    seen.add(key); out.push({ tab, id: el.id || '', name: el.id ? '' : el.name, value: el.id ? '' : el.value, title, help, more: Object.hasOwn(BEHIND, el.id) ? BEHIND[el.id] : '' });
  };
  for (const l of root.querySelectorAll('label.check')) {
    const box = l.querySelector('input'); const text = l.querySelector('span') || l; const strong = text.querySelector('b');
    add(box, strong ? words(strong, T) : words(text, T, '.muted, .cust-badge'), strong ? words(text, T, 'b, .cust-badge') : words(text.querySelector('.muted'), T));
  }
  for (const f of root.querySelectorAll('.field')) {
    const label = f.querySelector(':scope > label:not(.check)'); if (!label) continue;
    add(f.querySelector('input[id]:not([type=hidden]), select[id], textarea[id], button[id]') || f.querySelector('input[id], [id]'), words(label, T), words(f.querySelector(':scope > .help'), T));
  }
  for (const b of root.querySelectorAll('button[id]')) add(b, words(b, T).replace(/…$/, ''));
  return out;
}
// The ones every word of the query is in (title, explanation, page or BEHIND), the titles that match first.
export function findSettings(list, query, pageName = (tab) => tab) {
  const want = fold(query).split(/\s+/).filter(Boolean); if (!want.length) return [];
  const score = (x) => {
    const title = fold(x.title); const all = `${title} ${fold(x.help)} ${fold(x.more)} ${fold(pageName(x.tab))}`;
    if (!want.every((w) => all.includes(w))) return 0;
    return want.every((w) => title.includes(w)) ? (title.startsWith(want[0]) ? 4 : 3) : want.some((w) => title.includes(w)) ? 2 : 1;
  };
  return list.map((x, i) => ({ x, i, s: score(x) })).filter((r) => r.s).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.x);
}
