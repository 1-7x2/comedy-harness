// Comedy Harness in other languages: the language list, the dictionaries and the page translator.
//
// Each language is a dictionary from the English text on screen to its translation (public/i18n/<code>.json, built
// from scripts/i18n/ with `node scripts/i18n/build.mjs`). English entries with {0}, {1}… stand for text that
// changes ("Moved “{0}” to {1}"). Nothing goes over the internet: the dictionaries ship with the app.
//
// The page is translated the way a browser's "translate this page" works, but locally and without a service: every
// text and UI attribute (title, placeholder, tooltip…) the app draws is looked up and swapped as it appears. Chat
// content is never touched: replies, your messages, code, file names, paths, model names and tool output stay as
// they are. The AI's own language is set in its prompt (aiLanguageLine); it replies in the language you write in.
// Shared by the page and the CLI (no DOM at import time).
import { setNumberLang } from './numbers.js';
import { macKeys } from './keys.js';
import { titleCase } from './textcase.js';

// The app's languages. Native name first, as people look for their own language; English name under it.
export const LANGS = [
  { code: 'zh-CN', native: '中文（简体）', english: 'Chinese (Simplified)', ai: 'Simplified Chinese' },
  { code: 'en', native: 'English', english: 'English', ai: 'English' },
  { code: 'fr', native: 'Français', english: 'French', ai: 'French' },
  { code: 'de', native: 'Deutsch', english: 'German', ai: 'German' },
  { code: 'id', native: 'Bahasa Indonesia', english: 'Indonesian', ai: 'Indonesian' },
  { code: 'ja', native: '日本語', english: 'Japanese', ai: 'Japanese' },
  { code: 'ko', native: '한국어', english: 'Korean', ai: 'Korean' },
  { code: 'pt', native: 'Português', english: 'Portuguese', ai: 'Portuguese' },
  { code: 'ru', native: 'Русский', english: 'Russian', ai: 'Russian' },
  { code: 'es', native: 'Español', english: 'Spanish', ai: 'Spanish' },
];
// Choices saved by earlier builds: regional Spanish, Portuguese and Chinese are now one each; a language that is no
// longer offered falls back to English (langInfo, setLanguage).
const OLD = { 'es-419': 'es', 'es-ES': 'es', 'pt-BR': 'pt', 'pt-PT': 'pt', 'zh-TW': 'zh-CN' };
export const normLang = (c) => OLD[c] || c;
export const LANG_MAP = Object.fromEntries(LANGS.map((l) => [l.code, l]));
export const langInfo = (c) => LANG_MAP[normLang(c)] || LANG_MAP.en;
// Sorted by English name, like the reference picker (English sits among the E's).
export const sortedLangs = () => [...LANGS].sort((a, b) => a.english.localeCompare(b.english, 'en'));

// The line every AI gets when the app is not in English: replies follow the user's own language, the app's language
// only decides when a message doesn't show one (a short "ok", only code, a pasted error).
export function aiLanguageLine(code) {
  code = normLang(code);
  if (!code || code === 'en' || !LANG_MAP[code]) return '';
  const name = LANG_MAP[code].ai;
  return `App language: the user set Comedy Harness to ${name}. Reply in ${name} unless they write to you in another language (then use theirs). Tool names, commands, code, file names and quoted text stay as they are; questions about your tools, plugins and features in any language are about Comedy Harness's own (the list in this prompt).`;
}

// ---------------------------------------------------------------- dictionaries
// One table per language that was loaded: the app's own, and any language a reply is written in (a message in
// Japanese gets the harness's own answers in Japanese, whatever the app is set to).
const tables = new Map(); // code -> { dict: Map english -> translation, pats: [{ re, out, lits, groups }], memo }
let code = 'en';
let cur = null; // the app language's table
export const lang = () => code;
export const active = () => code !== 'en' && !!cur;
export const hasLang = (c) => c === 'en' || tables.has(c);

// {0} in an English key stands for something the code puts in: kept exactly as it is (a chat title, a model or file
// name, a number). {0:t} marks a slot that holds the app's own words ("{0:t} reset to defaults" with General), which
// are translated too.
function compile(key, out) {
  const parts = key.split(/(\{\d+(?::t)?\})/);
  let re = '^';
  const lits = [];
  const groups = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const m = /^\{(\d+)(:t)?\}$/.exec(p);
    if (!m) { if (p) { re += p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); lits.push(p); } continue; }
    groups.push({ n: Number(m[1]), ui: !!m[2] });
    // A placeholder glued to a word is usually an ending ("model{1}" → models), tried first; otherwise anything
    // ("Good to see you{0}." → ", VICTUS"). Any placeholder may be empty.
    // At the very end it is only ever an ending, or "· {0} file{1}" would swallow whatever follows "file".
    const before = parts[i - 1] || '';
    const last = parts.slice(i + 1).every((x) => !x);
    re += /\p{L}$/u.test(before) ? (last ? '(\\p{L}{0,4})' : '(\\p{L}{0,4}|[\\s\\S]*?)') : '([\\s\\S]*?)';
  }
  re += '$';
  return { key: key.replace(/:t\}/g, '}'), re: new RegExp(re, 'u'), out, lits, groups, weight: lits.join('').length };
}
function makeTable(strings) {
  const dict = new Map();
  const pats = [];
  for (const [k, v] of Object.entries(strings || {})) {
    if (typeof v !== 'string' || !v) continue;
    if (/\{\d+(?::t)?\}/.test(k)) pats.push(compile(k, v));
    else dict.set(k, v);
  }
  pats.sort((a, b) => b.weight - a.weight); // the most specific first
  return { dict, pats, memo: new Map() };
}
// Keeps a language's table (strings: { english: translation }).
export function addPack(c, strings) {
  if (!c || c === 'en' || !LANG_MAP[c] || !strings) return;
  tables.set(c, makeTable(strings));
}
// Makes a language the app's own (its table must have been added; English needs none).
export function usePack(c, strings) {
  if (strings) addPack(c, strings);
  code = c && LANG_MAP[c] && (c === 'en' || tables.has(c)) ? c : 'en';
  cur = code === 'en' ? null : tables.get(code);
  setNumberLang(code); // the calculator reads and writes numbers this language's way
}

const fill = (s, args) => s.replace(/\{(\d+)\}/g, (all, i) => (args[i] === undefined ? all : String(args[i])));

// The translation of one piece of text (no surrounding spaces) in a table, or null.
function lookup(tb, core, exactOnly = false) {
  if (!tb) return null;
  const known = tb.dict.get(core);
  if (known !== undefined) return known;
  if (exactOnly) return null;
  if (tb.memo.has(core)) return tb.memo.get(core);
  let hit = null;
  if (/\p{L}/u.test(core)) {
    for (const p of tb.pats) {
      if (!p.lits.every((l) => core.includes(l))) continue;
      const m = p.re.exec(core);
      if (!m) continue;
      // A plain slot never spans pieces joined with " · " ("Excel · 1 sheet · 3 rows" is not "{0} rows"): the pieces are translated one by one instead.
      if (!p.key.includes('·') && p.groups.some((g, i) => !g.ui && /\s·\s/.test(m[i + 1]))) continue;
      const args = [];
      p.groups.forEach((g, i) => {
        const v = m[i + 1];
        const known = g.ui ? lookupWords(tb, v.trim()) : null; // only a {n:t} slot: the app's own words
        args[g.n] = known === null || known === undefined ? v : v.replace(v.trim(), () => known);
      });
      hit = fill(p.out, args);
      break;
    }
  }
  if (tb.memo.size > 20000) tb.memo.clear();
  tb.memo.set(core, hit);
  return hit;
}
// An app-words slot may hold pieces joined with " · " ("12 slides · Harvest"): each piece is looked up on its own.
// (Pieces first: a pattern like "{0} rows" would otherwise swallow "1 sheet · 3 rows" whole.)
function lookupWords(tb, v) {
  if (/\s·\s/.test(v)) {
    let any = false;
    const out = v.split(' · ').map((p) => { const one = lookup(tb, p.trim()); if (one === null || one === undefined) return p; any = true; return one; }).join(' · ');
    if (any) return out;
  }
  return lookup(tb, v);
}
function trIn(tb, text, exactOnly) {
  if (!tb || !text) return text;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (!m[2] || !/\p{L}/u.test(m[2])) return text;
  const core = m[2].replace(/[ \t]{2,}/g, ' '); // "Search Chats  ·  Ctrl K" is written with wider gaps
  // "· Warning: may contain traces of sarcasm." is that whole sentence, not "{0} of {1}".
  const after = /^·\s+/.exec(core); const whole = after && !tb.dict.has(core) ? tb.dict.get(core.slice(after[0].length)) : undefined;
  let hit = whole !== undefined ? after[0] + whole : lookup(tb, core, exactOnly);
  // Pieces joined with " · " ("· Your conversations travel by file…", "Ollama · 8 models"): each piece on its own.
  if (hit === null && !exactOnly && /(^|\s)·(\s|$)/.test(core)) {
    const parts = core.split(/((?:^|\s)·(?:\s|$))/);
    let any = false;
    const out = parts.map((p, i) => {
      if (i % 2 || !p.trim()) return p;
      const one = lookup(tb, p.trim()) ?? lookup(tb, `· ${p.trim()}`)?.replace(/^·\s*/, '') ?? null;
      if (one === null) return p;
      any = true;
      return p.replace(p.trim(), () => one);
    });
    if (any) hit = out.join('');
  }
  return hit === null ? text : m[1] + hit + m[3];
}
// On a Mac, the keys a text names are the Mac's (public/keys.js), in English too.
let macOn = false;
export const useMacKeys = (on = true) => { macOn = !!on; };
const busy = () => !!cur || macOn; // is there anything to change on the page?
const shown = (text) => (macOn && text ? macKeys(text) : text);
// Translates a UI string into the app's language, keeping the spaces around it. Unknown text comes back as it was.
export const tr = (text, exactOnly = false) => shown(trIn(cur, text, exactOnly));
// For text the code writes itself (a toast, a label): t('Moved “{0}” to {1}', a, b).
export function t(en, ...args) {
  const out = cur ? (cur.dict.get(en) ?? (/\{\d+\}/.test(en) ? cur.pats.find((p) => p.key === en)?.out : null) ?? en) : en;
  return fill(shown(out), args);
}
// A word the code keeps in small letters ("running", "built-in", "tools"), shown by itself on a badge or as a state: it is a
// label there, so it gets a capital (public/textcase.js).
export const tl = (en, ...args) => fill(titleCase(t(en), code), args);
// A reply the harness writes into the chat, in language c (loaded with ensureLang first): each paragraph is looked
// up whole ("You rolled **4** on 1d6." matches "You rolled **{0}** on {1}{2}.{3}"); unknown ones stay as written.
export function localize(text, c) {
  const tb = c && c !== 'en' ? tables.get(c) : null;
  if (!tb || !text) return text;
  return String(text).split(/(\n{2,})/).map((part, i) => (i % 2 ? part : trIn(tb, part))).join('');
}

// "5 minutes ago" and "yesterday" in the app's language (null in English: the app's own wording is used).
export function ago(n, unit) {
  const l = intlLang();
  if (!l || !Intl.RelativeTimeFormat.supportedLocalesOf(l).length) return null;
  try { return new Intl.RelativeTimeFormat(l, { numeric: 'auto' }).format(-n, unit); } catch { return null; }
}
// A number and its short unit, with no space between, in every language: "5m", "5mnt", "3日". The browser's own short units
// have a space, and some a full stop ("1 Std."). A single letter that reads as the English one is written out: "m" for a
// month in Spanish and French, "s" for a second there and in Portuguese.
const OWN_UNITS = { es: { month: (n) => (n === 1 ? 'mes' : 'meses'), second: () => 'seg' }, fr: { month: () => 'mois', second: () => 'sec' }, pt: { second: () => 'seg' } };
function withUnit(l, n, unit, opts = {}) {
  const parts = new Intl.NumberFormat(l, { style: 'unit', unit, unitDisplay: 'short', ...opts }).formatToParts(n);
  return parts.map((p) => (p.type === 'literal' ? p.value.trim() : p.type !== 'unit' ? p.value : OWN_UNITS[l]?.[unit] ? OWN_UNITS[l][unit](n) : p.value.replace(/\.$/, '').trim())).join('');
}
// The sidebar's short times ("5m", "3d") in the app's language ("5mnt", "3日").
export function shortTime(n, unit) {
  const l = intlLang();
  if (!l || !Intl.NumberFormat.supportedLocalesOf(l).length) return null;
  try { return withUnit(l, n, unit); } catch { return null; }
}
// ---- counts, numbers and times the way the app's language writes them
// A number: 12,345 in English, 12.345 in Indonesian, 12 345 in French.
export const num = (n, opts) => Number(n || 0).toLocaleString(code === 'en' ? 'en-US' : code, opts);
// With so many digits after the point: 1.5 in English, 1,5 in German.
export const dec = (n, digits = 1) => num(n, { minimumFractionDigits: digits, maximumFractionDigits: digits });
// What dates and times are written in (English: the PC's own style, 24 hours or AM and PM).
export const dateLocale = () => (code === 'en' ? [] : code);
// The right words for one and for more: many(1, '1 file', '{0} files') is "1 file", not "1 files".
export const many = (n, one, other, ...rest) => (Number(n) === 1 ? t(one, num(n), ...rest) : t(other, num(n), ...rest));
// How long something took: 840ms, 1.2s, 3m 5s, or the language's own ("3mnt 5dtk", "3分 5秒").
export function spanText(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v < 0) return '';
  const s = Math.round(v / 1000);
  if (code === 'en' || !Intl.NumberFormat.supportedLocalesOf(code).length) {
    if (v < 1000) return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)}ms`;
    return v < 60000 ? `${v < 10000 ? (v / 1000).toFixed(1) : s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  }
  const unit = (x, u, digits = 0) => withUnit(code, x, u, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (v < 1000) return unit(v, 'millisecond');
  return v < 60000 ? unit(v < 10000 ? v / 1000 : s, 'second', v < 10000 ? 1 : 0) : `${unit(Math.floor(s / 60), 'minute')} ${unit(s % 60, 'second')}`;
}
// t() in the language a reply is written in, which can be another than the app's (loaded with ensureLang first).
export const tIn = (c) => (en, ...args) => { const tb = c && c !== 'en' ? tables.get(c) : null; return fill(tb ? tb.dict.get(en) ?? tb.pats.find((p) => p.key === en)?.out ?? en : en, args); };
// The locale the browser formats times in (null in English).
const intlLang = () => (code === 'en' ? null : code);
export const htmlLang = (c = code) => c;

// ---------------------------------------------------------------- the page
// Never translated: what people and models wrote, code, names and paths.
// Never translated, as people and models wrote them or as they are named: chat content, titles, names, paths, tool
// calls. Templates mark other such spots with class="notranslate"; an element's data-keep="title" keeps those
// attributes as they are (a chat title shown as a tooltip).
const SKIP = ['title', 'script', 'style', 'textarea', 'pre', 'code', 'kbd', 'samp', 'svg', '[contenteditable]', '[translate="no"]', '.notranslate', '.md', '.bubble',
  '.think-body', '#input-mirror', '.file-pill', '.plink', '.ulink', '.mlink', '.diff', '.mono', '.s-title', '#chat-title', '.proj-name', '.proj-chat .t',
  '#workspace-label', '#model-label', '.t-name', '.t-arg', '.task-text', '.task-log', '.browser-frame', '.ev-open', '[data-answer]', '.rea-box',
  '.made-path', '.nh-path', '.nh-snip', '.note-tags', '.note-links', '.calc-expr', '.calc-res', '.attach-chip .name', '.live-out', '[data-vault-fill]'].join(', ');
// Only whole known labels ("New Chat", "Untitled", "helper agent"): these also show names people and tools chose.
const ATTRS = ['title', 'placeholder', 'data-tip', 'aria-label', 'data-t', 'alt'];
const SRC = new WeakMap(); // Text node -> [english, shown]
const ASRC = new WeakMap(); // Element -> { attr: [english, shown] }

// For finding text the dictionaries miss: localStorage['ch-i18n-missing'] = '1', then window.i18nMissing lists it.
let MISSING = null;
try { if (typeof window !== 'undefined' && globalThis.localStorage?.getItem('ch-i18n-missing') === '1') MISSING = globalThis.i18nMissing = new Set(); } catch { /* no storage */ }
function textNode(n) {
  const was = SRC.get(n);
  const src = was && n.data === was[1] ? was[0] : n.data;
  if (!/\p{L}/u.test(src)) return;
  const out = tr(src);
  if (MISSING && out === src) MISSING.add(src.trim());
  if (out === src && !was) return;
  SRC.set(n, [src, out]);
  if (n.data !== out) n.data = out;
}
function attrsOf(el) {
  const keep = el.getAttribute('data-keep') || '';
  for (const a of ATTRS) {
    if (!el.hasAttribute(a) || keep.includes(a)) continue;
    const v = el.getAttribute(a);
    const map = ASRC.get(el);
    const was = map?.[a];
    const src = was && v === was[1] ? was[0] : v;
    const out = tr(src);
    if (MISSING && out === src && /\p{L}{2}/u.test(src)) MISSING.add(`[${a}] ${src}`);
    if (out === src && !was) continue;
    const m = map || {};
    m[a] = [src, out];
    if (!map) ASRC.set(el, m);
    if (v !== out) el.setAttribute(a, out);
  }
}
// An app control drawn inside a skipped zone (the Copy button on a code block in a reply) is marked .i18n-ui: it is
// translated, the reply around it is not.
const skipped = (el) => !!el && !el.closest('.i18n-ui') && el.closest(SKIP) !== null;
function islands(root) {
  if (root.querySelectorAll) for (const el of root.querySelectorAll('.i18n-ui')) { attrsOf(el); for (const n of el.childNodes) if (n.nodeType === 3) textNode(n); }
}
// Translates everything under (and including) a node.
export function translateIn(root) {
  if (!busy() || !root) return;
  if (root.nodeType === 3) { if (!skipped(root.parentElement)) textNode(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 11) return;
  if (root.nodeType === 1) { if (skipped(root)) { if (root.matches('textarea, input')) attrsOf(root); islands(root); return; } attrsOf(root); }
  const walk = document.createTreeWalker(root, 5 /* elements and text */, {
    acceptNode: (n) => {
      if (n.nodeType !== 1 || !n.matches(SKIP)) return 1;
      if (n.matches('textarea, input')) attrsOf(n); // a text box's placeholder and tooltip are the app's, its text is the user's
      return 2; // reject the subtree
    },
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) n.nodeType === 3 ? textNode(n) : attrsOf(n);
  islands(root);
}
// Puts English back everywhere (switching to English, or to another language).
function untranslate(root) {
  const walk = document.createTreeWalker(root, 5);
  for (let n = walk.currentNode; n; n = walk.nextNode()) {
    if (n.nodeType === 3) { const w = SRC.get(n); if (w && n.data === w[1]) n.data = w[0]; SRC.delete(n); continue; }
    if (n.nodeType !== 1) continue;
    const m = ASRC.get(n);
    if (m) { for (const [a, [src, out]] of Object.entries(m)) if (n.getAttribute(a) === out) n.setAttribute(a, src); ASRC.delete(n); }
  }
}

let observer = null;
let patched = false;
// innerHTML, insertAdjacentHTML and textContent translate at once, not a moment later, so menus and popups that are
// measured right after they are drawn get the translated width.
function patchWriters() {
  if (patched) return;
  patched = true;
  const ih = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, enumerable: ih.enumerable, get() { return ih.get.call(this); }, set(v) { ih.set.call(this, v); if (busy()) translateIn(this); } });
  const tc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  Object.defineProperty(Node.prototype, 'textContent', { configurable: true, enumerable: tc.enumerable, get() { return tc.get.call(this); }, set(v) { tc.set.call(this, v); if (busy() && this.nodeType === 1) translateIn(this); } });
  const ia = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (where, html) { ia.call(this, where, html); if (busy()) translateIn(where === 'beforebegin' || where === 'afterend' ? this.parentNode : this); };
}
function watch() {
  if (observer) return;
  observer = new MutationObserver((recs) => {
    if (!busy()) return;
    for (const r of recs) {
      if (r.type === 'childList') { for (const n of r.addedNodes) if (n.isConnected) translateIn(n); }
      else if (r.type === 'characterData') { if (!skipped(r.target.parentElement)) textNode(r.target); }
      else if (r.type === 'attributes' && (!skipped(r.target) || r.target.matches('textarea, input'))) attrsOf(r.target);
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

const packCache = new Map();
// Loads a language's dictionary for replies without changing the app's language (false when there is none).
export async function ensureLang(c) {
  c = normLang(c);
  if (!c || c === 'en' || tables.has(c)) return true;
  if (!LANG_MAP[c]) return false;
  try { addPack(c, (await fetchPack(c)).strings); return true; } catch { return false; }
}
async function fetchPack(c) {
  if (packCache.has(c)) return packCache.get(c);
  const res = await fetch(`/i18n/${c}.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No ${langInfo(c).english} pack (${res.status})`);
  const pack = await res.json();
  // A pack may list only what differs from a base pack ("#base" in its source).
  const strings = pack.base ? { ...(await fetchPack(pack.base)).strings, ...pack.strings } : pack.strings;
  const full = { ...pack, strings };
  packCache.set(c, full);
  return full;
}
// Which languages have a dictionary in this build: { code: strings }.
export async function availablePacks() {
  try { const r = await fetch('/i18n/packs.json', { cache: 'no-store' }); return r.ok ? await r.json() : {}; } catch { return {}; }
}

// Switches the page to a language. English is the app as written.
export async function setLanguage(c) {
  c = normLang(c);
  const want = LANG_MAP[c] ? c : 'en';
  let strings = null;
  if (want !== 'en') {
    try { strings = (await fetchPack(want)).strings; } catch (e) { console.warn(e.message); usePack('en'); applyRoot(); return 'en'; }
  }
  if (busy()) untranslate(document.documentElement);
  usePack(want, strings);
  applyRoot();
  if (busy()) { patchWriters(); watch(); translateIn(document.documentElement); }
  try { localStorage.setItem('ch-lang', code); } catch { /* private mode */ }
  return code;
}
function applyRoot() {
  const html = document.documentElement;
  html.lang = htmlLang(code);
  html.classList.remove('i18n-wait');
}
