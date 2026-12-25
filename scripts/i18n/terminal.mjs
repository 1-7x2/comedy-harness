// The terminal (cli.js, lib/cli-ui.js and what moved out of cli.js, lib/cli/) stays in English (roadmap item 38), but what it prints follows the same text rules
// as the app (scripts/i18n/text-rules.md): the apostrophe ’, couldn’t and not "could not", “quotes” around a name, … and →,
// one way to ask (y/N), no full stop after a short note, names as their owners write them.
//   node scripts/i18n/terminal.mjs     lists what doesn't fit (exit 1 when there is something)
// Its texts aren't in the catalog: they are found in the code. A text counts when it is the first thing given to something
// that prints (console.log, say, sayErr, log, an ask…), or anywhere in a console.log line; lib/cli-ui.js is all screen, so
// every text in it counts. Text only the models read (tool descriptions, prompts, tool results) is never given to those,
// so it is left alone, as the rules say. scripts/checks/terminal-text.test.mjs runs this.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNote, wrongName } from './style.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const TERMINAL_FILES = ['cli.js', 'lib/cli-ui.js'];
export const TERMINAL_PARTS = fs.readdirSync(path.join(ROOT, 'lib/cli')).filter((f) => f.endsWith('.js')).sort().map((f) => `lib/cli/${f}`);

// Every string in a piece of JavaScript: { text, line, before } (a template's ${…} parts become {}). Comments and regular
// expressions are skipped.
export function jsStrings(src) {
  const out = [];
  let i = 0; let line = 1; let last = '';
  const n = src.length;
  const skipQuoted = (q) => { i++; while (i < n && src[i] !== q) { if (src[i] === '\\') i++; else if (src[i] === '\n') line++; i++; } i++; };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const start = i; const at = line; let s = ''; i++;
      while (i < n && src[i] !== c) {
        if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; continue; }
        if (c === '`' && src[i] === '$' && src[i + 1] === '{') {
          s += '{}'; i += 2; let depth = 1;
          while (i < n && depth) {
            const d = src[i];
            if (d === '{') depth++; else if (d === '}') depth--;
            if (d === '"' || d === "'" || d === '`') { skipQuoted(d); continue; }
            if (d === '\n') line++;
            i++;
          }
          continue;
        }
        if (src[i] === '\n') line++;
        s += src[i]; i++;
      }
      i++;
      out.push({ text: s, line: at, before: src.slice(Math.max(0, start - 120), start) });
      last = 'x'; continue;
    }
    if (c === '/' && (/[(,=:[!&|?{};+\-*%<>~^]$|^$/.test(last) || /(?:^|[^\w$])(?:return|typeof|case|in|of|new|void|throw|else)\s*$/.test(src.slice(Math.max(0, i - 9), i)))) {
      i++; let cls = false;
      while (i < n && src[i] !== '\n') { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; i++; }
      i++; while (/[a-z]/i.test(src[i] || '')) i++;
      last = 'x'; continue;
    }
    if (!/\s/.test(c)) last = c;
    i++;
  }
  return out;
}

// The strings of the terminal that a person reads.
const PRINTS = /(?:console\.(?:log|error|warn)|process\.std(?:out|err)\.write|\bsay|\bsayErr|\blog|\bask|\baskFn|askOn\(rl\))\(\s*$/;
const IN_LOG = /console\.(?:log|error|warn)\([^;]*$/;
// (resolve, not join: a path may be absolute, on another drive than the repo: GitHub's Windows has the repo on D:)
export function terminalTexts(file, src = fs.readFileSync(path.resolve(ROOT, file), 'utf8')) {
  const all = file.endsWith('cli-ui.js');
  // The jokes under the banner speak their own way, like the app's ("free" in kinds.tsv).
  const lines = src.split('\n'); const from = lines.findIndex((l) => /CLI_TAGLINES = \[/.test(l)) + 1;
  const to = from ? from + lines.slice(from - 1).findIndex((l) => /^\];/.test(l)) : 0;
  return jsStrings(src).filter((s) => /\p{L}{2}/u.test(s.text) && (all || PRINTS.test(s.before) || IN_LOG.test(s.before.split('\n').pop())))
    .filter((s) => !/^[.A-Z]+$/.test(s.text) && !(s.line >= from && s.line <= to)); // and the jester hat, drawn in letters
}

// What is typed stays as it is typed: a command line (comedy …, /mode …, npm …) and a provider:model name.
const typed = (s) => s.replace(/`[^`]*`/g, ' ').replace(/(?:\bcomedy|\bnode cli\.js|\bnpm|\bgh|\bollama|\bwinget)(?: [^\s,.;)]+)*/g, ' ').replace(/(?:^|\s)\/[a-z][\w-]*(?: [^\s,.;)]+)*/g, ' ').replace(/\b[\w.-]+:[\w./:-]+/g, ' ');
const RULES = [
  [/\p{L}'\p{L}/u, 'write the apostrophe ’'],
  [/\b(?:[Cc]ould|[Dd]id|[Dd]oes|[Dd]o|[Ii]s|[Aa]re|[Ww]as|[Ww]ere|[Hh]as|[Hh]ave|[Hh]ad|[Ww]ould|[Ss]hould|[Ww]ill) not\b|\b[Cc]annot\b/, 'write the short form (couldn’t, didn’t, can’t)'],
  [/\b(?:colour|grey|favourite|behaviour|centre)/i, 'write the American spelling (color, gray)'],
  [/\bconversations?\b/i, 'write “chat”'],
  [/\.\.\.(?![\w/])/, 'write …'],
  [/ -> /, 'write →'],
  [/\[y\/N\]/i, 'ask with (y/N):, like every other question'],
  [/\b(?:Okay|Ok)\b/, 'write OK'],
  [/\{\}[ \u00a0](?:ms|s|m|h|d|w|mo|min|sec)(?![\p{L}’'])/u, 'no space between a number and a short time'],
  [/\p{L}\(e?s\)/u, 'write one and many apart: “1 tool”, “2 tools”'],
];

// Every problem, as { file, line, text, why }.
export function terminalProblems(files = [...TERMINAL_FILES, ...TERMINAL_PARTS]) {
  const out = [];
  for (const file of files) {
    for (const s of terminalTexts(file)) {
      const words = typed(s.text.replace(/\\[nrt]/g, ' ').replace(/\\u[\da-f]{4}/gi, ' ').replace(/\\(['"`])/g, '$1'));
      const add = (why) => out.push({ file, line: s.line, text: s.text, why });
      for (const [re, why] of RULES) if (re.test(words)) add(why);
      const name = wrongName(words); if (name) add(`a name is written as its owner writes it: ${name}`);
      const plain = s.text.replace(/\{\}/g, '').replace(/\\[nrt]/g, ' ').trim();
      if (isNote(plain)) add('a short note has no full stop');
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = terminalProblems();
  for (const p of list) console.log(`${p.file}:${p.line}: ${p.text.slice(0, 160)}\n    ${p.why}`);
  console.log(list.length ? `${list.length} terminal texts don’t follow scripts/i18n/text-rules.md` : 'Every terminal text follows the rules.');
  process.exitCode = list.length ? 1 : 0;
}
