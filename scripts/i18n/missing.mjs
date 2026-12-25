// Finds texts of the app that stay English in every other language, whole or in part.
//   node scripts/i18n/missing.mjs          lists them, with the file and line
// It reads the page's source and takes: what T('…') is given, messages (toast, confirmDialog), replies the app writes into
// a chat itself, what an element's title, tooltip, placeholder and aria-label say, and the words between tags in the HTML
// the code writes. Then it asks the translator (public/i18n.js) the way the page does:
//   - a changing part (`Deleted ${name}`) is filled with a made-up word, and a sentence with {0} in en.txt has to fit;
//   - a choice in the middle (`${open ? 'Click to close' : 'Click to open'}. Drag to move`) is tried with each of its
//     texts, and no English may be left over: that is how half-translated sentences came about;
//   - a word that was put in a variable first (const state = on ? 'Running' : 'Stopped') is looked up where it was made.
// Zones the translator leaves alone (class="notranslate", code, file names) are left out. What is English on purpose is in
// scripts/i18n/english-on-purpose.tsv, with the reason. scripts/checks/language-everywhere.test.mjs runs it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { addPack, usePack, tr } from '../../public/i18n.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(DIR, '..', '..');
// Left out: the translator itself, libraries, and files that only hold what models read.
const SKIP_FILES = /(?:^|\/)(?:vendor|i18n|plugins)\/|(?:^|\/)(?:i18n|extra-tools|textrules|turnloop|toolrepair|react|memory|numbers|calclang|emoji|toollist|context|safety|approval|steer|lookback|commands|intent|intentlang|quickask|handoff|projectnotes|genui|schema|providers|lookup|report|wire)\.js$|(?:^|\/)chess\/game\.js$/;
const FILL = 'Qzx'; // what a name, a number or a file stands for: no word of the app
const HOLE = '\u0001';

// One JavaScript string or template from where its quote is: { text, end, holes }: text has HOLE for each ${…}.
function readString(src, at) {
  const q = src[at]; let out = ''; const holes = [];
  for (let i = at + 1; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { const n = src[i + 1]; if (n === 'n') out += '\n'; else if (n === 'u') { const m = /^u(?:\{([\da-f]+)\}|([\da-f]{4}))/i.exec(src.slice(i + 1, i + 12)); if (m) { out += String.fromCodePoint(parseInt(m[1] || m[2], 16)); i += m[0].length; continue; } } else if (n !== '\n') out += n; i++; continue; }
    if (c === q) return { text: out, end: i, holes };
    if (q === '`' && c === '$' && src[i + 1] === '{') { const end = skipCode(src, i + 2); holes.push({ at: i + 2, code: src.slice(i + 2, end) }); i = end; out += HOLE; continue; }
    if (c === '\n' && q !== '`') return null;
    out += c;
  }
  return null;
}
// The end of ${ … }: strings, templates and braces inside it counted.
function skipCode(src, at) {
  for (let i = at, deep = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && REGEX_BEFORE.test(src.slice(Math.max(at, i - 12), i))) { const e = regexEnd(src, i); if (e) { i = e; continue; } }
    if (c === "'" || c === '"' || c === '`') { const s = readString(src, i); if (!s) return i; i = s.end; } else if (c === '{') deep++; else if (c === '}') { if (!deep) return i; deep--; }
  }
  return src.length;
}
// A regular expression in the code: what stands before it, and where it ends (0: it is none).
const REGEX_BEFORE = /[(,=:[!&|?{};\n]\s*$|\breturn\s*$|=>\s*$/;
function regexEnd(src, at) {
  let j = at + 1; let set = false; for (; j < src.length && src[j] !== '\n'; j++) { if (src[j] === '\\') j++; else if (src[j] === '[') set = true; else if (src[j] === ']') set = false; else if (src[j] === '/' && !set) break; }
  return src[j] === '/' ? j : 0;
}
let FILE = ''; // the file being read, for the variables in it
// What a variable was given last before this place: the code after its "=", or null.
function madeOf(name, at) {
  let from = -1; const re = new RegExp(`(?:\\b(?:const|let|var)\\s+|[,;{(]\\s*)${name.replace(/\$/g, '\\$')}\\s*=(?![=>])\\s*`, 'g');
  for (let m = re.exec(FILE); m && m.index < at; m = re.exec(FILE)) from = m.index + m[0].length;
  if (from < 0 || at - from > 6000) return null;
  for (let i = from, deep = 0; i < FILE.length; i++) {
    const c = FILE[i];
    if (c === "'" || c === '"' || c === '`') { const s = readString(FILE, i); if (!s) return null; i = s.end; continue; }
    if (c === '/' && REGEX_BEFORE.test(FILE.slice(Math.max(0, i - 12), i))) { const e = regexEnd(FILE, i); if (e) { i = e; continue; } }
    if ('([{'.includes(c)) deep++; else if (')]}'.includes(c)) { if (!deep) return FILE.slice(from, i); deep--; } else if (!deep && (c === ';' || c === ',')) return FILE.slice(from, i);
  }
  return null;
}
// The texts a ${…} can put there: the plain strings of a choice (a ? 'x' : b ? 'y' : 'z'), or FILL for anything else.
function choices(code, at = 0, deeper = 0) {
  if (deeper < 3 && /^\s*[A-Za-z_$][\w$]*\s*$/.test(code)) { const made = madeOf(code.trim(), at); if (made && /['"`]/.test(made)) { const q = /^\s*['"`]/.test(made) ? readString(made, made.search(/\S/)) : null; return q && !made.slice(q.end + 1).trim() ? expand(q, at, deeper + 1) : choices(made, at, deeper + 1); } }
  const inner = /^\s*esc\(([\s\S]*)\)\s*$/.exec(code); if (inner && !/^\s*T\(/.test(inner[1])) code = inner[1];
  if (/^\s*(?:ic|icon|ICON|toneIcon)\b|^\s*\w*(?:Html|icon)\s*$/i.test(code)) return ['<svg></svg>']; // (an icon: the words before and after it are two texts)
  const out = []; let deep = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '/' && REGEX_BEFORE.test(code.slice(Math.max(0, i - 12), i))) { const e = regexEnd(code, i); if (e) { i = e; continue; } }
    if (c === '(' || c === '[' || c === '{') deep++; else if (c === ')' || c === ']' || c === '}') deep--;
    if (c !== "'" && c !== '"' && c !== '`') continue;
    const s = readString(code, i); if (!s) break; const before = code.slice(0, i).trimEnd(); const after = code.slice(s.end + 1).trimStart();
    if (!deep && /[?:]$/.test(before) && /^(?:$|:)/.test(after)) out.push(...expand(s, at, deeper));
    if (!deep && /(?:\|\||\?\?)$/.test(before) && !after) out.push(FILL, ...expand(s, at, deeper).filter(Boolean)); // (what is said when there is nothing: c.size || 'about 340 MB')
    i = s.end;
  }
  return out.length ? [...new Set(out)].slice(0, 6) : [FILL];
}
// A template with every choice filled in: at most 24 of them.
function expand(s, at = 0, deeper = 0) {
  let all = ['']; const parts = s.text.split(HOLE);
  parts.forEach((p, i) => { all = all.map((x) => x + p); if (i < parts.length - 1) { const c = choices(s.holes[i].code, at, deeper); all = all.flatMap((x) => c.map((y) => x + y)).slice(0, 24); } });
  return all;
}

// Tags that make a string a piece of the page (<name> in a text is not one), and what only a model reads: a rule ("- …") or
// a text that names the tools (read_file, find_guide).
const TAG = /<\/?(?:a|b|i|p|br|hr|h[1-6]|em|strong|small|span|div|button|label|input|select|option|textarea|table|tr|td|th|ul|ol|li|details|summary|img|svg|form|header|footer|section|code|kbd|pre|iframe)\b[^<>]*>/i;
const ATTR = /(?:^|\s)(?:title|placeholder|data-tip|aria-label)="/;
const FOR_MODELS = (s) => /^(?:- |\[)/.test(s) && !TAG.test(s.slice(0, 40)) || (/\b(?:read_file|find_guide|find_tool|run_e2e|run_command|web_fetch|tools\.\w+|update\.bat nopause)\b/.test(s) && !/<(?:div|button|h[1-6]|p)\b/i.test(s));
const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'source', 'col', 'meta', 'link']);
const QUIET = /\b(?:notranslate|mono|t-name|t-arg|s-title|proj-name|task-text|md|bubble|diff|file-pill|plink|calc-expr|calc-res|rea-box|browser-frame)\b/;
const plainText = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
// The words in a piece of HTML: between its tags, and in the attributes the translator reads.
function wordsOf(html, inTag = false) {
  if (!inTag && !TAG.test(html) && ATTR.test(html)) return wordsOf(`<i ${html.trim()}>`, true); // only attributes, for a tag around it
  const out = []; const open = []; const quiet = () => open.some((x) => x.quiet); let at = 0;
  const text = (s) => { if (!quiet() && s.trim()) out.push(plainText(s)); };
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)>/gi)) {
    text(html.slice(at, m.index)); at = m.index + m[0].length; const tag = m[2].toLowerCase();
    if (m[1]) { const i = open.map((x) => x.tag).lastIndexOf(tag); if (i >= 0) open.length = i; continue; }
    const keep = /data-keep="([^"]*)"/.exec(m[3])?.[1] || ''; const own = QUIET.test(/class="([^"]*)"/.exec(m[3])?.[1] || '');
    if (!quiet() && !(own && !/^(?:input|textarea)$/.test(tag))) for (const a of m[3].matchAll(/\s(title|placeholder|data-tip|aria-label|alt)="([^"]*)"/g)) if (!keep.includes(a[1]) && a[2].trim()) out.push(plainText(a[2]));
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) open.push({ tag, quiet: own || ['code', 'pre', 'kbd', 'samp', 'script', 'style', 'svg', 'textarea'].includes(tag) });
  }
  text(html.slice(at)); return out;
}

// Every text in a file that a person reads: [{ line, text, how }]. how: T (its exact words have to be in en.txt),
// message, reply, set or html.
export function textsIn(src, base = 0) { // base: where src begins in the file (a ${…} inside a text is read on its own)
  if (!base) FILE = src;
  const found = []; const starts = [0]; for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  const line = (i) => { let a = 0; let b = starts.length; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] <= i) a = m; else b = m; } return a + 1; };
  const add = (i, text, how) => found.push({ line: line(i), text, how });
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/' && src[i - 1] !== ':') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; if (i < 1) break; continue; }
    if (c === '/' && REGEX_BEFORE.test(src.slice(Math.max(0, i - 12), i))) { const e = regexEnd(src, i); if (e) { i = e; continue; } }
    if (c !== "'" && c !== '"' && c !== '`') continue;
    const s = readString(src, i); if (!s) continue;
    const before = src.slice(Math.max(0, i - 160), i); const html = TAG.test(s.text) || ATTR.test(s.text);
    if (FOR_MODELS(s.text)) { i = s.end; continue; }
    if (/(?:^|[^\w$.])many\((?:[^()'"`]|\([^()]*\))*,\s*(?:'(?:[^'\\]|\\.)*',\s*)?$/.test(before) || (/(?:^|[^\w$.])say\($/.test(before) && /noteReplyIn/.test(src)) || /(?:^|[^\w$.])(?:(?:C|ctx|x)\.)?T\((?:[^()'"`]*\?\s*(?:'[^']*'\s*:\s*(?:[^()'"`]*\?\s*)?)?)?$/.test(before)) add(i, s.text, 'T');
    else if (/(?:role: 'assistant',[^{}`]{0,80}content: |\bharnessSay\(\s*)$/.test(before)) for (const x of expand(s, base + i)) add(i, x, 'reply');
    else if (!html && /(?:\btoast|\bconfirmDialog)\((?:[^()'"`]|'[^']*'|\([^()]*\))*$/.test(before)) for (const x of expand(s, base + i)) add(i, x, 'message');
    // The windows with a field or a form: their title, the words over a field, the example in it and the button.
    else if (!html && (/\b(?:promptDialog|formDialog)\((?:[^()'"`]|'[^']*'|\([^()]*\))*$/.test(before) || /[{,]\s*(?:label|placeholder)\s*:\s*(?:[^,{}'"`]*\?\s*(?:'[^']*'\s*:\s*)?)?$/.test(before))) for (const x of expand(s, base + i)) add(i, x, 'form');
    else if (!html && /\.(?:title|placeholder|textContent|innerText)\s*=\s*(?:[^;=]*\?\s*(?:'[^']*'\s*:\s*)?)?$/.test(before)) for (const x of expand(s, base + i)) add(i, x, 'set');
    else if (html) for (const x of expand(s, base + i)) for (const w of wordsOf(x)) add(i, w, 'html');
    // Any other sentence with a changing part: when the sentence is known, what its part can say has to be known too.
    else if (s.holes.length && s.text.split(HOLE).length === s.holes.length + 1 && !/^Error: /.test(s.text)) { const whole = s.text.replaceAll(HOLE, FILL); for (const x of expand(s, base + i)) if (x !== whole && !TAG.test(x)) found.push({ line: line(i), text: x, whole, how: 'part' }); }
    for (const h of s.holes) for (const x of textsIn(h.code, base + h.at)) found.push({ ...x, line: x.line + line(h.at) - 1 });
    i = s.end;
  }
  return found;
}

const clean = (t) => t.replace(/\s+/g, ' ').trim();
const WORD = /\p{L}{2,}/u;
// Names that are the same in every language.
const NAMES = /\b(?:Comedy Harness|Ollama|REA|GitHub|GitLab|Obsidian|Markdown|gh|MCP|JSON|CSV|PDF|HTML|CSS|npm|Docker|SSH|WSL)\b/g;
const strip = (t) => t.replace(/(?:\b[\w-]+|(?<=\s))\.[a-z]{2,4}\b/g, ' ').replaceAll(FILL, ' ').replace(NAMES, ' ').replace(/`[^`]*`/g, ' ');
const words = (t) => WORD.test(strip(t));
// '' when a text is translated whole, 'missing' when it isn't at all, or what stays English of it.
function check(text) {
  const t = clean(text); if (!words(t)) return '';
  for (const fill of [FILL, '3', 's', '']) { const x = clean(t.replaceAll(FILL, fill)); if (!x) return ''; const out = tr(x); if (out === x) continue; const left = clean(strip(out.replaceAll(fill || FILL, ' ')).replace(/[\u0002\d]/g, ' ')); if (!WORD.test(left) || left === 's') return ''; if (fill === FILL) return left; }
  return 'missing';
}
export function purpose() {
  const f = path.join(DIR, 'english-on-purpose.tsv'); const all = new Map(); if (!fs.existsSync(f)) return all;
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { const m = /^([^#\t][^\t]*)\t+(.+)$/.exec(l); if (m) all.set(m[1].replace(/\\n/g, ' '), m[2]); }
  return all;
}
export const shown = (t) => { let k = 0; return clean(t).replaceAll(FILL, () => `{${k++}}`); };
export function missing({ files, used = new Set() } = {}) {
  // A "translation" that only keeps what it was given: whatever comes back besides the made-up word was not translated.
  const exact = new Set(); const pack = {};
  for (const l of fs.readFileSync(path.join(DIR, 'en.txt'), 'utf8').split(/\r?\n/)) { const m = /^\d+\t(.*)$/.exec(l); if (!m) continue; const k = m[1].replace(/\\n/g, '\n'); exact.add(k.replace(/:t\}/g, '}')); pack[k] = `\u0002${[...k.matchAll(/\{(\d+)(?::t)?\}/g)].map((x) => `{${x[1]}}`).join('\u0002')}`; }
  addPack('id', pack); usePack('id');
  const fine = purpose(); const out = []; const list = files || [...walk(path.join(ROOT, 'public')), ...walk(path.join(ROOT, 'electron'))].filter((f) => f.endsWith('.js') && !SKIP_FILES.test(slash(f)));
  for (const f of list) for (const x of textsIn(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'))) {
    if (x.how === 'part' && (!words(clean(x.whole)) || check(x.whole) || /[:(“]\s*$/.test(x.text))) continue; // (not a sentence of the app, or one with nothing in its place, which the code doesn't say)
    const left = x.how === 'T' ? (exact.has(x.text) || !WORD.test(x.text.replace(/\{\d+\}/g, ' ')) ? '' : 'missing') : check(x.text); if (!left) continue;
    const t = x.how === 'T' ? clean(x.text) : shown(x.text); if (fine.has(t)) { used.add(t); continue; }
    if (x.how !== 'T' && (/^[\w.$:/@-]+$/.test(t) && !/^[A-Z][a-z]+$/.test(t))) continue; // a name in code, not a sentence
    if (!out.some((o) => o.file === f && o.text === t)) out.push({ file: slash(path.relative(ROOT, f)), line: x.line, how: x.how, text: t, left });
  }
  usePack('en'); return out.filter((x, i) => out.findIndex((y) => y.file === x.file && y.text === x.text) === i);
}
const slash = (p) => p.replace(/\\/g, '/');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = missing();
  for (const x of list) console.log(`${x.file}:${x.line}  [${x.how}]  ${x.text}${x.left === 'missing' ? '' : `\n      stays English: ${x.left}`}`);
  console.log(`${list.length} text${list.length === 1 ? '' : 's'} not in scripts/i18n/en.txt`); process.exitCode = list.length ? 1 : 0;
}
