// Checks that the app's texts follow one set of rules (scripts/i18n/text-rules.md): which words get a capital, where a full
// stop goes, one word for one thing, no space in short times.
//   node scripts/i18n/style.mjs          lists what doesn't fit, with how to write it (exit 1 when there is something)
// Each text is one of four kinds: a label ("Add Folder"), talk ("No chats yet"), a detail ("3 models") or a name that is
// someone else's. kindOf works it out from the text; scripts/i18n/kinds.tsv says it where the text alone doesn't show it.
// scripts/checks/text-style.test.mjs runs this.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleCase } from '../../public/textcase.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const lines = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
export const readTexts = (code) => new Map(lines(`${code}.txt`).map((l) => /^(\d+)\t(.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2].trim()]));
export function readKinds() {
  const kinds = new Map();
  for (const l of lines('kinds.tsv')) { const m = /^(talk|label|name)\s+([\d\s]+)$/.exec(l); if (m) for (const n of m[2].trim().split(/\s+/)) kinds.set(Number(n), m[1]); }
  return kinds;
}

export const LABEL_WORDS = 6; // a longer text explains something
const bare = (s) => s.replace(/\([^()]*\)?|\{\d+(?::t)?\}/g, ' ');
export const wordCount = (s) => (bare(s).match(/[\p{L}\p{N}][^\s]*/gu) || []).length;
const TALKS = /[.?!]\*{0,2}$|[.?!]\s|\\n|^\W*(?:No|Nothing|Couldn’t|Can’t|Didn’t|Click|Drag)\b(?! Timer)|^\p{L}+ing\b[^·]*…$|^(?:\W*)\*\*/u;
export function kindOf(n, text, kinds = readKinds()) {
  if (kinds.has(n)) return kinds.get(n);
  const first = /\p{L}/u.exec(text.replace(/\{\d+(?::t)?\}/g, ''));
  if (!first) return 'detail';
  if (first[0] !== first[0].toUpperCase()) return 'detail';
  if (/^[·{(,…]/.test(text) && !/^\{\d+\} \p{Lu}/u.test(text)) return 'detail';
  return TALKS.test(text) || wordCount(text) > LABEL_WORDS ? 'talk' : 'label';
}

// Words and signs written one way only, in English: [what is wrong, how to write it].
const ONE_WAY = [
  [/\p{L}'\p{L}|\p{L}'(?=\s|$)/u, 'the apostrophe ’'],
  [/\b(?:[Cc]ould|[Dd]id|[Dd]oes|[Dd]o|[Ii]s|[Aa]re|[Ww]as|[Ww]ere|[Hh]as|[Hh]ave|[Hh]ad|[Ww]ould|[Ss]hould|[Ww]ill) not\b|\b[Cc]annot\b/, 'the short form (couldn’t, didn’t, can’t)'],
  [/\b(?:colour|grey|favourite|behaviour|centre)/i, 'the American spelling (color, gray)'],
  [/\bconversations?\b/i, '“chat”'],
];
// A short note about a state or a result ("No chats yet", "Thread resolved") has no full stop.
export const isNote = (text) => /^(?:No|Nothing|Couldn’t|Not)\b[^.?!:]*\.$/.test(text) && !/^(?:No|Nothing)\b.*\b(?:is|are|was|were|has|could|can)\b/.test(text) && wordCount(text) <= LABEL_WORDS;
// Short times have no space ("5m", "5mnt"); a size does ("10 MB").
const UNITS = { en: 's|ms|m|h|d|w|mo|y|min|sec', id: 'dtk|md|mnt|j|hr|mgg|bln|thn', de: 'ms|Sek|Min|Std|Tg', es: 'seg|s|ms|min|h', fr: 'sec|s|ms|min|h', pt: 'seg|s|ms|min|h', ru: 'с|мс|мин|ч', ja: '秒|分|ms', ko: '초|분|ms', 'zh-CN': '秒|分钟|毫秒' };
const spacedUnit = (lang) => new RegExp(`\\{\\d+\\}[ \\u00a0\\u202f](?:${UNITS[lang] || UNITS.en})(?![\\p{L}’'])`, 'u');
const STOP = /[.。]$/;

// Every problem, as { lang, n, text, want, why }.
export function problems(codes) {
  const kinds = readKinds(); const en = readTexts('en'); const out = [];
  const add = (lang, n, text, why, want = '') => out.push({ lang, n, text, why, want });
  const labels = new Set([...en].filter(([n, s]) => kindOf(n, s, kinds) === 'label').map(([, s]) => s.replace(/\s*\([^)]*\)$|…$/g, '')));
  for (const n of kinds.keys()) if (!en.has(n)) add('en', n, '', 'kinds.tsv names a text that is not in en.txt');
  for (const [n, s] of en) {
    const kind = kindOf(n, s, kinds); if (kind === 'name') continue;
    if (kind === 'label' && s !== titleCase(s)) add('en', n, s, 'a label starts every word with a capital; if it tells or explains something, add its number to a talk line of kinds.tsv', titleCase(s));
    for (const [re, want] of ONE_WAY) if (re.test(s.replace(/`[^`]*`/g, ''))) add('en', n, s, `write ${want}`);
    if (isNote(s)) add('en', n, s, 'a short note has no full stop', s.slice(0, -1));
    if (spacedUnit('en').test(s)) add('en', n, s, 'no space between a number and a short time');
    for (const m of s.matchAll(/(?:Settings|Customizations) → ([^→().,;:]+)/g)) {
      const name = m[1].trim(); if (![...labels].some((l) => name === l || name.startsWith(`${l} `) || name.startsWith(`${l}”`))) add('en', n, s, `“${name}” is not written as on its button`);
    }
  }
  for (const code of codes) for (const [n, tr] of readTexts(code)) {
    const s = en.get(n); if (!s) continue;
    const kind = kindOf(n, s, kinds); if (kind === 'name') continue;
    if (kind === 'label' && tr !== titleCase(tr, code)) add(code, n, tr, 'a label is written like the English one, every word with a capital', titleCase(tr, code));
    if (STOP.test(tr) && !s.includes('.') && kind !== 'detail' && !/\p{L}\.$/u.test(s) && !/(?:^|\s)\p{L}{1,4}\.$/u.test(tr)) add(code, n, tr, 'the English has no full stop');
    if (spacedUnit(code).test(tr)) add(code, n, tr, 'no space between a number and a short time');
    if (/\p{L}'\p{L}/u.test(tr.replace(/`[^`]*`/g, ''))) add(code, n, tr, 'write the apostrophe ’');
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const codes = fs.readdirSync(DIR).filter((f) => /^[a-z]{2}(-[A-Z]{2})?\.txt$/.test(f) && f !== 'en.txt').map((f) => f.slice(0, -4));
  const list = problems(codes);
  for (const p of list) console.log(`${p.lang}.txt #${p.n}: ${p.text}\n    ${p.why}${p.want ? `: ${p.want}` : ''}`);
  console.log(list.length ? `${list.length} texts don’t follow scripts/i18n/text-rules.md` : 'Every text follows the rules.');
  process.exitCode = list.length ? 1 : 0;
}
