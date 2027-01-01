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
export const normLang = (c) => (Object.hasOwn(OLD, c) ? OLD[c] : c);
export const LANG_MAP = Object.fromEntries(LANGS.map((l) => [l.code, l]));
const hasLangCode = (c) => Object.hasOwn(LANG_MAP, c);
export const langInfo = (c) => { const n = normLang(c); return hasLangCode(n) ? LANG_MAP[n] : LANG_MAP.en; };
// Sorted by English name, like the reference picker (English sits among the E's).
export const sortedLangs = () => [...LANGS].sort((a, b) => a.english.localeCompare(b.english, 'en'));

// The line every AI gets when the app is not in English: replies follow the user's own language, the app's language
// only decides when a message doesn't show one (a short "ok", only code, a pasted error).
export function aiLanguageLine(code) {
  code = normLang(code);
  if (!code || code === 'en' || !hasLangCode(code)) return '';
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
  const own = lits.join('');
  return { key: key.replace(/:t\}/g, '}'), re: new RegExp(re, 'u'), out, lits, groups, weight: own.length, count: /^\{0\} (?:(?:\p{Ll}+ )?\p{Ll}+s|in|out|left|done|failed|failing|passing|pending|skipped|selected|unresolved)$/u.test(key), loose: (own.match(/\p{L}/gu) || []).length <= 6 && !/[:“(#`]/.test(own) };
}
// "{0} of {1}" and "Use {0}" fit almost any English sentence ("A set of tools for…", from a plugin): with a whole sentence in its
// slots such a pattern is not meant, and half of it would be translated. A path or a file name counts as one word.
const wordsIn = (s) => (/[\\/]|\.\p{L}\w{0,5}$/u.test(s.trim()) ? 1 : (s.match(/\p{L}[\p{L}’'-]*/gu) || []).length);
// "{0} notes" counts something, so "Release notes" is not meant.
const tooLoose = (p, m) => (p.count && !/\p{N}/u.test(m[1])) || (p.loose && p.groups.reduce((n, g, i) => n + (g.ui ? 0 : wordsIn(m[i + 1] || '')), 0) >= 8);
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
  if (!c || c === 'en' || !hasLangCode(c) || !strings) return;
  tables.set(c, makeTable(strings));
}
// Makes a language the app's own (its table must have been added; English needs none).
export function usePack(c, strings) {
  if (strings) addPack(c, strings);
  code = c && hasLangCode(c) && (c === 'en' || tables.has(c)) ? c : 'en';
  cur = code === 'en' ? null : tables.get(code); said = new Set(); saidBefore = new Set();
  setNumberLang(code); // the calculator reads and writes numbers this language's way
}

// (Japanese and Chinese put a space around a name in Latin letters: "files を". One in wide quotes has none: 「files」を.)
const SLOT = /((?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]) )?\{(\d+)\}( (?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]))?/gu;
const fill = (s, args) => s.replace(SLOT, (all, before = '', i, after = '') => {
  if (args[i] === undefined) return all;
  const v = String(args[i]).replace(/^\s+(?=[「『（【《])/, '');
  return `${/^[「『（【《“]/.test(v) ? '' : before}${v}${/[」』）】》”]$/.test(v) ? '' : after}`;
});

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
      if (!m || tooLoose(p, m)) continue;
      // A plain slot never spans pieces joined with " · " ("Excel · 1 sheet · 3 rows" is not "{0} rows"): the pieces are translated one by one instead.
      if (!p.key.includes('·') && p.groups.some((g, i) => (g.ui ? /^·\s|\s·$/ : /(?:^|\s)·(?:\s|$)/).test(m[i + 1]))) continue; // ("Stopped · not set up" is not "Stopped {0}")
      const args = [];
      p.groups.forEach((g, i) => {
        const v = m[i + 1];
        const known = g.ui && !(tb === cur && isSaid(v.trim())) ? lookupWords(tb, v.trim()) : null; // only a {n:t} slot: the app's own words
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
// A page shows two kinds of text: English that the code writes plainly, for the page translator below, and sentences the code
// translated itself (t, tl, many). The second kind is left alone: read as English once more, a German "…, in" fits "{0} in"
// (tokens in) and became "…, rein", and a Spanish "3 modelos" became "3 modeloos". So what was said last is remembered, and
// where a sentence has a bold name in it, its pieces, as the page holds them.
let said = new Set(); let saidBefore = new Set();
const isSaid = (text) => said.has(text) || saidBefore.has(text);
const PLAIN = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'' };
function say(out) {
  if (said.size > 8000) { saidBefore = said; said = new Set(); }
  said.add(out.trim());
  if (/<[a-z/]/i.test(out)) for (const p of out.split(/<[^>]*>/)) if (p.trim()) said.add(p.trim().replace(/&(?:amp|lt|gt|quot|#39);/g, (x) => PLAIN[x]));
  return out;
}
function trIn(tb, text, exactOnly, page = false) {
  if (!tb || !text) return text;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (!m[2] || !/\p{L}/u.test(m[2]) || (page && isSaid(m[2]))) return text;
  const core = m[2].replace(/[ \t]{2,}/g, ' '); // "Search Chats  ·  Ctrl+K" is written with wider gaps
  // "· Warning: may contain traces of sarcasm." is that whole sentence, not "{0} of {1}".
  const after = /^·\s+/.exec(core); const whole = after && !tb.dict.has(core) ? tb.dict.get(core.slice(after[0].length)) : undefined;
  const mine = page && !tb.dict.has(core) && /(^|\s)·(\s|$)/.test(core) && core.split(/(?:^|\s)·(?:\s|$)/).some((p) => isSaid(p.trim())); // one of its pieces is done: the others are looked up one by one first
  // Two lines that are a text each ("… answered HTTP 410: gone", then "Tried: …"): line by line, when every one is known.
  const lines = !exactOnly && core.includes('\n') && !tb.dict.has(core) ? core.split('\n').map((l) => (/\p{L}/u.test(l) ? lookup(tb, l.trim()) : l)) : [null];
  let hit = whole !== undefined ? after[0] + whole : mine ? null : lines.every((l) => l !== null) ? lines.join('\n') : lookup(tb, core, exactOnly);
  // Pieces joined with " · " ("· Your conversations travel by file…", "Ollama · 8 models"): each piece on its own.
  if (hit === null && !exactOnly && /(^|\s)·(\s|$)/.test(core)) {
    const parts = core.split(/((?:^|\s)·(?:\s|$))/);
    let any = false; let unknown = false;
    const out = parts.map((p, i) => {
      if (i % 2 || !p.trim() || (page && isSaid(p.trim()))) return p;
      const one = lookup(tb, p.trim()) ?? lookup(tb, `· ${p.trim()}`)?.replace(/^·\s*/, '') ?? null;
      if (one === null) { unknown = unknown || /\p{L}/u.test(p); return p; }
      any = true;
      return p.replace(p.trim(), () => one);
    });
    if (any) hit = out.join('');
    if (mine && unknown) hit = lookup(tb, core) ?? hit; // "Arbeitet… · Esc to stop" is "{0} · Esc to stop"
  }
  return hit === null ? text : m[1] + hit + m[3];
}
// On a Mac, the keys a text names are the Mac's (public/keys.js), in English too.
let macOn = false;
export const useMacKeys = (on = true) => { macOn = !!on; };
// On a phone some texts say something else than on a PC (public/phone.js): one text of the app for another (get), and the
// app's own name in it (name), in every language.
let words = null;
export const useWords = (map) => { words = map; };
const other = (en) => words?.get(en) ?? en;
const named = (en, said) => words?.name?.(en, said) ?? said;
const busy = () => !!cur || macOn || !!words; // is there anything to change on the page?
const shown = (text) => (macOn && text ? macKeys(text) : text);
// Translates a UI string into the app's language, keeping the spaces around it. Unknown text comes back as it was.
export function tr(text, exactOnly = false) {
  let en = text;
  if (words && typeof text === 'string') { const x = text.trim(); if (isSaid(x)) return text; en = other(x); if (en !== x) text = text.replace(x, () => en); }
  const out = trIn(cur, text, exactOnly, true); const done = named(en, shown(out));
  return out === text ? done : say(done);
}
// For text the code writes itself (a toast, a label): t('Moved “{0}” to {1}', a, b).
export function t(en, ...args) {
  en = other(en);
  const p = cur && /\{\d+\}/.test(en) ? cur.pats.find((x) => x.key === en) : null; const own = cur ? cur.dict.get(en) ?? p?.out : null;
  // A {0:t} slot: "Couldn’t get the plugin: {0:t}" says the server's reason in this language too, when it is a known text.
  for (const g of p?.groups || []) { const v = args[g.n]; if (g.ui && typeof v === 'string' && v.trim() && !isSaid(v.trim())) args[g.n] = lookupWords(cur, v.trim()) ?? v; }
  const out = fill(named(en, shown(own ?? en)), args);
  return own || words ? say(out) : out; // (with words also in English: a name somebody gave a chat isn't the app's)
}
// A word the code keeps in small letters ("running", "built-in", "tools"), shown by itself on a badge or as a state: it is a
// label there, so it gets a capital (public/textcase.js).
export function tl(en, ...args) { const own = t(en); const out = fill(titleCase(own, code), args); return cur && (own !== en || cur.dict.has(en)) ? say(out) : out; }
// A reply the harness writes into the chat, in language c (loaded with ensureLang first): each paragraph is looked
// up whole ("3 notes match" matches "{0} notes match"); unknown ones stay as written. What a card answers doesn't need it:
// its sentences are written in the chat's language from the start (tIn() below, studioReply and noteReply).
const SAYS_NAME = /^Yes: Comedy Harness lets me /; // (the one reply with the app's name in it: turnloop.js recallYes)
export function localize(text, c) {
  const tb = c && c !== 'en' ? tables.get(c) : null;
  if ((!tb && !words) || !text) return text;
  return String(text).split(/(\n{2,})/).map((part, i) => (i % 2 ? part : SAYS_NAME.test(part) ? named(part, trIn(tb, part)) : trIn(tb, part))).join('');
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
// A note in brackets behind something, as the language writes it: "Shop (fork)", "店（フォーク）", "가게(포크)".
export const inBrackets = (text) => (/^(?:ja|zh)/.test(code) ? `（${text}）` : `${code === 'ko' ? '' : ' '}(${text})`);
// Between the parts of a list that have commas of their own: "notes, weather; hooks".
export const semicolon = () => ({ fr: ' ; ', ja: ' / ', 'zh-CN': '；' }[code] || '; ');
// The unit of a size: French counts octets (Ko, Mo, Go), Russian writes its own letters. The texts say it the same way.
const BYTE_UNITS = { fr: { B: 'o', KB: 'Ko', MB: 'Mo', GB: 'Go', TB: 'To', GiB: 'Gio' }, ru: { B: 'Б', KB: 'КБ', MB: 'МБ', GB: 'ГБ', TB: 'ТБ', GiB: 'ГиБ' } };
export const byteUnit = (unit) => BYTE_UNITS[code]?.[unit] || unit;
// What dates and times are written in. English: in the style of the system's country (24 hours or AM and PM, the day or the month first),
// and in English words also where the system itself speaks another language: "Kam, 31 Des" stood between English words (2027-01-01).
let here = null; const systemStyle = () => { here ||= new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions(); return here; };
export const dateLocale = (system = systemStyle()) => {
  if (code !== 'en') return code; if (/^en\b/i.test(system.locale)) return [];
  try { const { region } = new Intl.Locale(system.locale).maximize(); return new Intl.Locale('en', { region, hourCycle: system.hourCycle }).toString(); } catch { return 'en-US'; }
};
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
export const tIn = (c) => (text, ...args) => { const en = other(text); const tb = c && c !== 'en' ? tables.get(c) : null; return fill(named(en, tb ? tb.dict.get(en) ?? tb.pats.find((p) => p.key === en)?.out ?? en : en), args); };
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
const SRC = new WeakMap(); // Text node -> [english, shown, the language's table]
const ASRC = new WeakMap(); // Element -> { attr: [english, shown, table] }

// For finding text the dictionaries miss: localStorage['ch-i18n-missing'] = '1', then window.i18nMissing lists it.
let MISSING = null;
try { if (typeof window !== 'undefined' && globalThis.localStorage?.getItem('ch-i18n-missing') === '1') MISSING = globalThis.i18nMissing = new Set(); } catch { /* no storage */ }
function textNode(n) {
  const was = SRC.get(n);
  if (was && n.data === was[1] && was[2] === cur) return; // (done before)
  const src = was && n.data === was[1] ? was[0] : n.data;
  if (!/\p{L}/u.test(src)) return;
  const own = cur && isSaid(src.trim()); const out = own ? src : tr(src);
  if (MISSING && out === src && !own) MISSING.add(src.trim());
  if (out === src && !was && !own) return;
  SRC.set(n, [src, out, cur]);
  if (n.data !== out) n.data = out;
}
function attrsOf(el) {
  const keep = el.getAttribute('data-keep') || '';
  for (const a of ATTRS) {
    if (!el.hasAttribute(a) || keep.includes(a)) continue;
    const v = el.getAttribute(a);
    const map = ASRC.get(el);
    const was = map?.[a];
    if (was && v === was[1] && was[2] === cur) continue;
    const src = was && v === was[1] ? was[0] : v;
    const own = cur && isSaid(src.trim()); const out = own ? src : tr(src);
    if (MISSING && out === src && !own && /\p{L}{2}/u.test(src)) MISSING.add(`[${a}] ${src}`);
    if (out === src && !was && !own) continue;
    const m = map || {};
    m[a] = [src, out, cur];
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
  if (!hasLangCode(c)) return false;
  try { addPack(c, (await fetchPack(c)).strings); return true; } catch { return false; }
}
async function fetchPack(c, seen = new Set()) {
  if (packCache.has(c)) return packCache.get(c);
  if (seen.has(c)) throw new Error(`Cyclic language pack base: ${c}`);
  seen.add(c);
  const res = await fetch(`/i18n/${c}.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No ${langInfo(c).english} pack (${res.status})`);
  const pack = await res.json();
  // A pack may list only what differs from a base pack ("#base" in its source).
  const strings = pack.base ? { ...(await fetchPack(pack.base, seen)).strings, ...pack.strings } : pack.strings;
  const full = { ...pack, strings };
  packCache.set(c, full);
  return full;
}
// Which languages have a dictionary in this build: { code: strings }.
export async function availablePacks() {
  try { const r = await fetch('/i18n/packs.json', { cache: 'no-store' }); return r.ok ? await r.json() : {}; } catch { return {}; }
}

let langSeq = 0;
// Switches the page to a language. English is the app as written.
export async function setLanguage(c) {
  const seq = ++langSeq;
  c = normLang(c);
  const want = hasLangCode(c) ? c : 'en';
  let strings = null;
  if (want !== 'en') {
    try { strings = (await fetchPack(want)).strings; } catch (e) { if (seq !== langSeq) return code; console.warn(e.message); usePack('en'); applyRoot(); return 'en'; }
  }
  if (seq !== langSeq) return code;
  if (typeof document !== 'undefined') {
    if (busy()) untranslate(document.documentElement);
    usePack(want, strings);
    applyRoot();
    if (busy()) { patchWriters(); watch(); translateIn(document.documentElement); }
  } else usePack(want, strings);
  try { localStorage.setItem('ch-lang', code); } catch { /* private mode */ }
  return code;
}
function applyRoot() {
  const html = document.documentElement;
  html.lang = htmlLang(code);
  html.classList.remove('i18n-wait');
}
