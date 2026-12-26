// Lists the English text the page can show, for the translation catalog (scripts/i18n/en.txt).
//   node scripts/i18n/extract.mjs            candidates not in en.txt yet (new UI text to add and translate)
//   node scripts/i18n/extract.mjs --all      every candidate, with where it comes from
// Text written for the models (prompts, tool descriptions, harness notes) is skipped by region: those stay English.
// The page translator (public/i18n.js) looks text up exactly, so a string here must be written as it shows on
// screen, with {0}, {1}… where the code puts something in (a name, a number).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// [file, regions to skip: [from, to) by the top-level declaration that starts them ('*' = end of file)]
const SOURCES = [
  ['public/index.html', []],
  ['public/app.js', [
    ['const TONE_TAGS', 'const TONE_RE'], ['const CMD_LINE', 'function findToneTags'],
    ['const TOOL_DEFS', '// looking things up before a model answers'], ['async function streamOpenAI', 'function friendlyError'],
    ['async function approveCall', 'const chessMsgOf'], ['async function maybeTitle', 'async function send'],
    ['function changedThisTurn', 'const baseName'], ['const HEDGES', 'function scoreAnswer'],
  ]],
  ['public/studio.js', [['const LANG_PARAM', 'export const DICE_TYPES'], ['const LANG_ASK', 'export const OFFICE_ASK'], ['export const STUDIO_RESULT_RULE', 'export function coinIntent'], ['export function specPrompt', 'export function studioCard']]],
  ['public/notes.js', [['export const NOTE_TOOL_DEFS', 'export function noteCard'], ['export function notePrompt', 'export function noteCard']]],
  ['public/annotate.js', []],
  ['public/context.js', [['export function fitText', 'export function usageLine']]],
  ['public/calc.js', [['const UNITS', '*']]],
  ['public/modelsources.js', []],
  ['public/settingsmore.js', []],
  ['public/custmore.js', []],
  ['public/filesmore.js', []],
  // (moved out of public/app.js)
  // (not in this list, because only models read what is in them: modelpictures.js, promptparts.js, replystream.js,
  // toolcalls.js, toolload.js and toolpermit.js)
  ['public/attachments.js', []],
  ['public/autolookup.js', []],
  ['public/chatbranches.js', []],
  ['public/chatenv.js', []],
  ['public/chatexport.js', []],
  ['public/chatfind.js', []],
  ['public/chatkeeping.js', []],
  ['public/chesschat.js', []],
  ['public/compaction.js', [['  async function draftNotes', '*']]],
  ['public/contextmeter.js', []],
  ['public/desktoppage.js', []],
  ['public/dialogs.js', []],
  ['public/finishcards.js', []],
  ['public/follow.js', []],
  ['public/forkcards.js', []],
  ['public/inlineapps.js', []],
  ['public/memoryturn.js', []],
  ['public/memorywindow.js', []],
  ['public/modelinfo.js', []],
  ['public/modelswindow.js', []],
  ['public/modes.js', []],
  ['public/openchat.js', []],
  ['public/playerbar.js', []],
  ['public/projectinfo.js', []],
  ['public/projectmenus.js', []],
  ['public/promptrail.js', []],
  ['public/quotes.js', []],
  ['public/sendingaids.js', []],
  ['public/sidebarbits.js', []],
  ['public/sidepanel.js', []],
  ['public/slashmenu.js', []],
  ['public/sliders.js', []],
  ['public/studiotools.js', [['  async function viewChatImage', '  function noteFile'], ['  async function listenToSound', '  const studioTool']]],
  ['public/teams.js', []],
  ['public/toolswindow.js', []],
  ['public/tooltips.js', []],
  ['public/typewriter.js', []],
  ['public/workline.js', []],
];

// Strings in a JS file: quotes and templates; ${…} becomes {0}, {1}… A small tokenizer: comments, regular
// expressions and the code inside ${…} are followed properly, so their quotes and backticks never start a string
// by mistake.
const BS = '\\';
const TICK = '`';
function strings(src) {
  const out = [];
  scan(src, 0, false, out);
  return out;
}
function regexEnd(src, i) {
  let p = i - 1; while (p >= 0 && /\s/.test(src[p])) p--;
  const before = src.slice(Math.max(0, p - 6), p + 1);
  if (!(p < 0 || /[(,=:[!&|?{};+\-*%<>~^]$/.test(before) || /\b(return|typeof|case|in|of)$/.test(before))) return -1;
  let j = i + 1; let cls = false;
  while (j < src.length && src[j] !== '\n') {
    if (src[j] === BS) { j += 2; continue; }
    if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) return j + 1;
    j++;
  }
  return -1;
}
// Returns where it stopped: the end, or just past the "}" that closes a ${…} when inExpr.
function scan(src, i, inExpr, out) {
  const n = src.length;
  let depth = 0;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) return n; i += 2; continue; }
    if (c === '/') { const e = regexEnd(src, i); if (e > 0) { i = e; continue; } }
    if (inExpr && c === '{') { depth++; i++; continue; }
    if (inExpr && c === '}') { if (depth === 0) return i + 1; depth--; i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1; let s = '';
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === BS) { s += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; } s += src[j]; j++; }
      out.push({ s, at: i }); i = j + 1; continue;
    }
    if (c === TICK) {
      let j = i + 1; let s = ''; let k = 0;
      while (j < n && src[j] !== TICK) {
        if (src[j] === BS) { s += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {
          const inner = [];
          j = scan(src, j + 2, true, inner);
          out.push(...inner.map((x) => ({ ...x, at: i })));
          s += `{${k++}}`; continue;
        }
        s += src[j]; j++;
      }
      out.push({ s, at: i }); i = j + 1; continue;
    }
    i++;
  }
  return n;
}
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// Pieces of HTML as the page shows them: text between tags, and the attributes the translator reads.
function htmlPieces(src) {
  const out = [];
  const t = src.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ');
  for (const m of t.matchAll(/\b(?:title|placeholder|data-tip|aria-label|data-t)="([^"]*)"/g)) out.push(m[1]);
  for (const m of t.matchAll(/>([^<>]*)</g)) out.push(m[1]);
  // (text before the first tag and after the last one)
  const first = t.match(/^([^<]+)</); if (first) out.push(first[1]);
  const last = t.match(/>([^<>]+)$/); if (last) out.push(last[1]);
  return out.map((x) => decode(x));
}
const looksLikeText = (s) => {
  const t = s.replace(/\{\d+\}/g, '').trim();
  if (!/\p{L}{2}/u.test(t)) return false;
  if (/[=;]|=>|\|\||&&|\(\?|\\[bswd]|\.test\(|^\s*[.#[][\w-]|^[\w-]+:[\w-]+$|^[a-z]+(-[a-z]+)+$|^[a-z_]+$|^(btn|menu|studio|warn|iv-)/.test(t)) return false;
  if (/^[\w./\\:-]+\.(js|json|md|html|css|png|exe|bat|cmd)$/i.test(t) || /^https?:/.test(t)) return false;
  return /\s/.test(t) || /^[A-Z]/.test(t) || /[^\x00-\x7f]/.test(t);
};
function regionsOf(src, skip) {
  const lines = src.split('\n');
  const at = (decl) => (decl === '*' ? lines.length : lines.findIndex((l) => l.startsWith(decl)));
  return skip.map(([a, b]) => [at(a), at(b)]).filter(([a, b]) => a >= 0 && b > a);
}

export function candidates() {
  const found = new Map();
  for (const [file, skip] of SOURCES) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const add = (s, line) => {
      const k = s.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
      if (k && looksLikeText(k) && !found.has(k)) found.set(k, `${file}:${line}`);
    };
    if (file.endsWith('.html')) { for (const p of htmlPieces(src)) add(p, 0); continue; }
    const regions = regionsOf(src, skip);
    for (const { s, at } of strings(src)) {
      const line = src.slice(0, at).split('\n').length;
      if (regions.some(([a, b]) => line - 1 >= a && line - 1 < b)) continue;
      if (/<\/?[a-z][^>]*>/i.test(s)) { for (const p of htmlPieces(`>${s}<`)) add(p, line); continue; }
      add(s, line);
    }
  }
  return found;
}

export function catalog() {
  const f = path.join(ROOT, 'scripts/i18n/en.txt');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /^\d+\t/.test(l)).map((l) => l.slice(l.indexOf('\t') + 1).replace(/\\n/g, '\n').replace(/\{(\d+):t\}/g, '{$1}'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const all = process.argv.includes('--all');
  const have = new Set(catalog());
  const list = [...candidates()].filter(([s]) => all || !have.has(s));
  for (const [s, where] of list) console.log(`${where}\t${s.replace(/\n/g, '\\n')}`);
  console.error(`${list.length} ${all ? 'candidates' : 'not in en.txt'}`);
}
