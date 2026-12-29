// The language of the Comedy Agent app (roadmap item 86): the same 10 languages as Comedy Harness, with the same
// translator (public/i18n.js) and the same dictionaries (public/i18n/<code>.json, built from scripts/i18n/*.txt).
// Its page loads them from this app's own server (app.mjs serves the translator's files and nothing else of public/).
//
// Which language: the one picked in Comedy Agent's Settings; else Comedy Harness's own (its settings.json, wherever the
// desktop app, the browser version or COMEDY_DATA keeps it); else the language of this PC; else English.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.resolve(HERE, '..', '..', 'public');
// The app's languages, as public/i18n.js has them (LANGS): this folder also runs alone on GitHub, without public/.
export const LANGS = [
  { code: 'zh-CN', native: '中文（简体）' }, { code: 'en', native: 'English' }, { code: 'fr', native: 'Français' },
  { code: 'de', native: 'Deutsch' }, { code: 'id', native: 'Bahasa Indonesia' }, { code: 'ja', native: '日本語' },
  { code: 'ko', native: '한국어' }, { code: 'pt', native: 'Português' }, { code: 'ru', native: 'Русский' },
  { code: 'es', native: 'Español' },
];
const CODES = new Set(LANGS.map((l) => l.code));
const PACK = /^i18n\/[a-zA-Z-]+\.json$/;

// A language code the app has, or ''. "id-ID", "pt_BR", "zh-Hans-CN" and "zh-TW" become id, pt and zh-CN.
export function knownLanguage(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (CODES.has(s)) return s;
  const base = s.toLowerCase().split(/[-_.@]/)[0];
  if (base === 'zh') return 'zh-CN';
  return [...CODES].find((c) => c.toLowerCase() === base) || '';
}

// Where Comedy Harness keeps its settings on this PC: COMEDY_DATA, the desktop app's folder on each system, and the
// browser version's folder next to the code.
export function harnessSettingsFiles(env = process.env, platform = process.platform, home = os.homedir()) {
  const data = [];
  if (env.COMEDY_DATA) data.push(env.COMEDY_DATA);
  if (platform === 'win32') data.push(path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Comedy Harness', 'data'));
  else if (platform === 'darwin') data.push(path.join(home, 'Library', 'Application Support', 'Comedy Harness', 'data'));
  else data.push(path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Comedy Harness', 'data'));
  data.push(path.resolve(HERE, '..', '..', 'data'));
  return data.map((d) => path.join(d, 'settings.json'));
}

// Comedy Harness's language, or '' when no copy of it says one.
export function harnessLanguage({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  for (const f of harnessSettingsFiles(env, platform, home)) {
    try { const c = knownLanguage(JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')).language); if (c) return c; } catch { /* not there, or not readable */ }
  }
  return '';
}

// This PC's language, or ''.
export function systemLanguage(env = process.env) {
  for (const v of [env.LC_ALL, env.LC_MESSAGES, env.LANG]) { const c = knownLanguage(v); if (c && c !== 'c') return c; }
  try { return knownLanguage(Intl.DateTimeFormat().resolvedOptions().locale); } catch { return ''; }
}

// The language the page shows: { code, from } with from = settings | harness | system | default.
export function uiLanguage(config = {}, opts = {}) {
  const own = knownLanguage(config.language);
  if (own) return { code: own, from: 'settings' };
  const harness = harnessLanguage(opts);
  if (harness) return { code: harness, from: 'harness' };
  const sys = systemLanguage(opts.env);
  if (sys) return { code: sys, from: 'system' };
  return { code: 'en', from: 'default' };
}

export const languageChoices = () => LANGS.map(({ code, native }) => ({ code, native }));

// The translator's files the page may load: public/i18n.js with every module it imports (followed through their own
// imports, like lib/setup/page.js does for the setup window), and the dictionaries.
const IMPORTS = /(?:^|[;\s])(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]/g;
function modulesOf(entry) {
  const found = new Set();
  const visit = (rel) => {
    if (found.has(rel)) return;
    let text; try { text = fs.readFileSync(path.join(PUBLIC_DIR, rel), 'utf8'); } catch { return; }
    found.add(rel);
    for (const m of text.matchAll(IMPORTS)) {
      const spec = m[1] || m[2];
      if (!/^\.{1,2}\//.test(spec)) continue;
      const next = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (!next.startsWith('../') && /\.m?js$/.test(next)) visit(next);
    }
  };
  visit(entry);
  return found;
}
let files = null;
export function translatorFile(rel) {
  files ||= modulesOf('i18n.js');
  const clean = String(rel || '').replace(/^\/+/, '');
  return files.has(clean) || PACK.test(clean) ? path.join(PUBLIC_DIR, clean) : '';
}

// The pages this folder makes on its own (the two GitHub App pages): their texts in the app's language, from the same
// dictionaries the page's translator uses. English, a language without its dictionary (this folder alone on GitHub)
// and a text not translated yet stay as written. t(text, ...values) fills {0}, {1}…; t(text) leaves them for the page
// to fill with its own markup.
const packs = new Map();
export function translator(code = 'en') {
  const lang = knownLanguage(code);
  if (lang && lang !== 'en' && !packs.has(lang)) {
    let strings = {};
    try { strings = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'i18n', `${lang}.json`), 'utf8')).strings || {}; } catch { /* not here */ }
    packs.set(lang, strings);
  }
  const strings = (lang && packs.get(lang)) || {};
  return (text, ...values) => String(Object.hasOwn(strings, text) ? strings[text] : text).replace(/\{(\d+)\}/g, (m, i) => (values.length ? String(values[i] ?? m) : m));
}
