// search_files: what is inside files, like grep. "path:line: text" for each hit, and what was left out, always.
//   context            lines before and after each hit ("path-line- text", blocks apart by --)
//   case_sensitive     exact capital letters
//   output             lines (default), files (only their names), count (hits per file)
//   multiline          a pattern that goes over several lines
//   limit, offset      the next hits
// ripgrep does it when this PC has it (much faster on big projects); the built-in search does the same without it, and
// with patterns ripgrep can't read. Both hand their lines to one Collector, so the answer looks the same. Documents (PDF, Word, Excel,
// PowerPoint) are looked into as well: "report.pdf:page 3: text" (lib/searchdocs.js). Remote folders
// (SSH, WSL, Docker) are searched with the grep or rg there: remoteSearch.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { skipDirReason, skipFileReason, gitignoreTest, fmtSize, LARGE_FILE } from './scan.js';
import { braces, globRegex, walkNames } from './findfiles.js';
import { isDocument } from './docread.js';
import { documentsIn, searchDocuments } from './searchdocs.js';

const PER_FILE = 50; // shown of one file when several have hits
const MAX_HITS = 20_000; // counted before it stops
const MAX_TIME = 30_000;
const AHEAD = 16; // files being read while the ones before them are searched
const slash = (p) => String(p).replace(/\\/g, '/');
const int = (v, min, max, or) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or; };
const yes = (v) => v === true || /^(?:true|yes|1)$/i.test(String(v ?? ''));
const n = (x) => x.toLocaleString('en-US');

export function searchArgs(a = {}) {
  if (!a.pattern) throw new Error('pattern is required');
  const out = String(a.output || '').toLowerCase();
  return {
    pattern: String(a.pattern), globs: String(a.glob || '').split(/,(?![^{]*\})|\s+(?=[!*])/).map((x) => x.trim()).filter(Boolean), context: int(a.context, 0, 20, 0), exact: yes(a.case_sensitive),
    output: /^files/.test(out) ? 'files' : /^count/.test(out) ? 'count' : 'lines', multi: yes(a.multiline), limit: int(a.limit, 1, 1000, 200), offset: int(a.offset, 0, 1e6, 0),
  };
}
const asText = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The pattern for JavaScript; one that isn't a regular expression is looked for as it is written.
function regexOf(o) {
  const flags = `${o.exact ? '' : 'i'}${o.multi ? 'gm' : ''}`; let re; let bad = false;
  try { re = new RegExp(o.pattern, flags); } catch { re = new RegExp(asText(o.pattern), flags); bad = true; }
  const words = wordsOf(re.source); return { re, bad, may: words && new RegExp(words.map(asText).join('|'), o.exact ? '' : 'i') };
}
// Words a match can't do without, one for each side of a |, or null when the pattern doesn't say: a file with none of
// them needs no look line by line. Only what stands plainly in the pattern counts, outside of groups and never what may
// be missing (colou?r: "colo"), so no match is ever lost.
export function wordsOf(source) {
  const all = []; let best = ''; let run = '';
  const end = () => { if (run.length > best.length) best = run; run = ''; };
  const side = () => { end(); if (best.length < 2) return false; all.push(best); best = ''; return true; };
  const pastClass = (i) => { while (++i < source.length && source[i] !== ']') if (source[i] === '\\') i++; return i; };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]; let times = false;
    if (ch === '\\') { const x = source[++i]; if (/[uxcpPk\d]/.test(x)) return null; if (/[a-z]/i.test(x)) end(); else run += x; }
    else if (ch === '[') { end(); i = pastClass(i); }
    else if (ch === '(') { end(); for (let deep = 0; i < source.length; i++) { const y = source[i]; if (y === '\\') i++; else if (y === '[') i = pastClass(i); else if (y === '(') deep++; else if (y === ')' && !--deep) break; } }
    else if (ch === '|') { if (!side()) return null; }
    else if (ch === '*' || ch === '?') { run = run.slice(0, -1); end(); times = true; }
    else if (ch === '+') { end(); times = true; }
    else if (ch === '{' && /^\{\d+(?:,\d*)?\}/.test(source.slice(i))) { if (!parseInt(source.slice(i + 1), 10)) run = run.slice(0, -1); end(); i = source.indexOf('}', i); times = true; }
    else if (ch === '.' || ch === '^' || ch === '$') end();
    else run += ch;
    if (times && source[i + 1] === '?') i++; // (as few times as it can)
  }
  return side() ? all : null;
}
const globTest = (globs) => { const no = globs.filter((g) => g.startsWith('!')).map((g) => globRegex(g.slice(1))); const ok = globs.filter((g) => !g.startsWith('!')).map(globRegex); return (rel) => (!ok.length || ok.some((r) => r.test(rel))) && !no.some((r) => r.test(rel)); };

// Takes hits and the lines around them, file by file and in order, and keeps what the answer shows.
export class Collector {
  constructor(o, single = false, space = ' ') { this.o = o; this.single = single; this.space = space; this.files = new Map(); this.total = 0; this.shown = 0; this.out = []; this.before = []; this.after = 0; this.last = null; this.full = false; }
  context(rel, line, text) {
    if (!this.o.context || this.o.output !== 'lines') return;
    if (this.last?.rel === rel && line <= this.last.line) return; // shown already
    if (this.after > 0 && this.last?.rel === rel && line === this.last.line + 1) { this.after--; this.put(rel, line, text, false); return; }
    this.after = 0; if (this.before.length && this.before[0].rel !== rel) this.before = [];
    this.before.push({ rel, line, text }); if (this.before.length > this.o.context) this.before.shift();
  }
  hit(rel, line, text, count = 1) {
    const f = this.files.get(rel) || this.files.set(rel, { hits: 0, shown: 0 }).get(rel); f.hits += count; this.total += count; if (this.total >= MAX_HITS) this.full = true;
    if (this.o.output !== 'lines') return;
    if (!this.single && f.shown >= PER_FILE) { this.before = []; this.after = 0; return; }
    f.shown++; const at = this.shown++;
    if (at < this.o.offset || at >= this.o.offset + this.o.limit) { this.before = []; this.after = 0; return; }
    for (const b of this.before) if (b.rel === rel && b.line < line && !(this.last?.rel === rel && b.line <= this.last.line)) this.put(b.rel, b.line, b.text, false);
    this.before = []; this.put(rel, line, text, true); this.after = this.o.context;
  }
  // In a document, which has pages, slides or sheets instead of lines
  hitIn(rel, place, text) {
    const f = this.files.get(rel) || this.files.set(rel, { hits: 0, shown: 0 }).get(rel); f.hits++; this.total++; if (this.total >= MAX_HITS) this.full = true; if (this.o.output !== 'lines' || (!this.single && f.shown >= PER_FILE)) return !this.full;
    f.shown++; const at = this.shown++; if (at >= this.o.offset && at < this.o.offset + this.o.limit) { if (this.o.context && this.out.length) this.out.push('--'); this.out.push(`${rel}:${place}:${this.space}${text}`); this.last = null; } return !this.full;
  }
  put(rel, line, text, hit) {
    const sep = hit ? ':' : '-'; const joined = this.last && this.last.rel === rel && line <= this.last.line + 1;
    if (this.o.context && this.out.length && !joined) this.out.push('--');
    const rows = String(text).split('\n'); // (more than one for a pattern over several lines)
    rows.slice(0, 30).forEach((t, i) => this.out.push(`${rel}${sep}${line + i}${sep}${this.space}${(this.o.context || rows.length > 1 ? t.trimEnd() : t.trim()).slice(0, this.o.context || rows.length > 1 ? 300 : 200)}`));
    if (rows.length > 30) this.out.push(`…(${rows.length - 30} more lines of this match)`);
    this.last = { rel, line: line + rows.length - 1 };
  }
}

export function showHits(c, o, where, { notes = [], names = [] } = {}) {
  const foot = notes.filter(Boolean).map((x) => `\n(${x})`).join(''); const plus = c.full ? '+' : '';
  if (!c.total) return `No matches for /${o.pattern}/ in ${where}${names.length ? `\nFiles with that in their name (find_files finds them all):\n${names.join('\n')}` : ''}${foot}`;
  if (o.output !== 'lines') {
    const list = [...c.files].map(([rel, f]) => [rel, f.hits]); if (o.output === 'count') list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const page = list.slice(o.offset, o.offset + o.limit); const to = o.offset + page.length;
    return `${n(c.total)}${plus} match${c.total === 1 ? '' : 'es'} in ${n(list.length)}${plus} file${list.length === 1 ? '' : 's'}:\n${page.map(([rel, h]) => (o.output === 'count' ? `${rel}: ${h}` : rel)).join('\n')}${to < list.length ? `\n…(files ${o.offset + 1} to ${to} of ${n(list.length)}${plus}. The next ones: offset ${to})` : ''}${foot}`;
  }
  const to = Math.min(c.shown, o.offset + o.limit); const cut = [...c.files].filter(([, f]) => f.hits > f.shown);
  if (!c.out.length) return `There are only ${n(c.shown)} matches for /${o.pattern}/ in ${where}.${foot}`;
  const more = to < c.shown || o.offset ? `\n…(matches ${o.offset + 1} to ${to} of ${n(c.shown)}${plus}, in ${n(c.files.size)}${plus} file${c.files.size === 1 ? '' : 's'}.${to < c.shown ? ` The next ones: offset ${to}. Or narrow it with path or glob, or ask for output "files" or "count".` : ''})` : c.full ? `\n…(stopped counting at ${n(MAX_HITS)} matches: narrow it with path or glob)` : '';
  const left = cut.length ? `\n…(only the first ${PER_FILE} of a file are shown. Left out: ${cut.slice(0, 8).map(([rel, f]) => `${n(f.hits - f.shown)} in ${rel}`).join(', ')}${cut.length > 8 ? `, and more in ${cut.length - 8} other files` : ''}. Give such a file as path to see all of it)` : '';
  return `${c.out.join('\n')}${more}${left}${foot}`;
}

// ---- ripgrep. null when it can't read the pattern (no lookahead, for instance): the built-in search does it then.
const RG_SKIP = ['node_modules', 'dist', 'build', 'out', '.next', 'target', 'vendor', '__pycache__', '.venv', 'venv', 'coverage', '.git', '.comedy'];
function withRipgrep(bin, root, o, literal) {
  // (.gitignore counts without a Git project too, and the folders above don't: a folder that is ignored can be searched by its path)
  const args = ['--json', '--sort', 'path', '--no-require-git', '--no-ignore-parent', o.exact ? '-s' : '-i', '--max-filesize', '2M', ...(o.context && o.output === 'lines' ? ['-C', String(o.context)] : []), ...(o.multi ? ['-U'] : []), ...(literal ? ['-F'] : []),
    ...o.globs.flatMap((g) => ['--glob', g.replace(/^(!?)\.?\//, '$1')]), ...RG_SKIP.flatMap((d) => ['--glob', `!${d}/`]), '-e', o.pattern, '.'];
  return new Promise((resolve) => {
    const c = new Collector(o); const child = spawn(bin, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = ''; let done = false; let slow = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); child.kill(); resolve(v); };
    const timer = setTimeout(() => { slow = true; finish({ c, slow }); }, MAX_TIME); timer.unref?.();
    const text = (x) => (x?.text ?? (x?.bytes ? Buffer.from(x.bytes, 'base64').toString('utf8') : '')).replace(/\r?\n$/, '').replace(/\r\n/g, '\n');
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      if (done) return; buf += d; let at = 0; let i;
      while ((i = buf.indexOf('\n', at)) >= 0) {
        const l = buf.slice(at, i); at = i + 1; let e; try { e = JSON.parse(l); } catch { continue; }
        if (e.type !== 'match' && e.type !== 'context') continue;
        const rel = slash(text(e.data.path)).replace(/^\.\//, '');
        if (e.type === 'match') c.hit(rel, e.data.line_number, text(e.data.lines)); else c.context(rel, e.data.line_number, text(e.data.lines));
        if (c.full) { finish({ c, slow }); return; }
      }
      buf = buf.slice(at);
    });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code === 2 && !c.total ? null : { c, slow }));
  });
}

// ---- built in
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
// may: the words a match can't do without (regexOf). Asked first on a very long line (a minified file), where a pattern
// like a.*b could otherwise take minutes.
export function searchText(c, rel, text, o, re, may = null) {
  if (o.multi) {
    const body = text.replace(/\r\n/g, '\n'); const lines = o.context ? body.split('\n') : null; let line = 1; let at = 0;
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) {
      if (!m[0]) continue;
      for (let i = body.indexOf('\n', at); i >= 0 && i < m.index; i = body.indexOf('\n', i + 1)) { line++; at = i + 1; }
      const from = body.lastIndexOf('\n', m.index - 1) + 1; const to = body.indexOf('\n', m.index + m[0].length - (m[0].endsWith('\n') ? 1 : 0)); const whole = body.slice(from, to < 0 ? undefined : to); const last = line + whole.split('\n').length - 1;
      if (lines) for (let k = Math.max(1, line - o.context); k < line; k++) c.context(rel, k, lines[k - 1]);
      c.hit(rel, line, whole);
      if (lines) for (let k = last + 1; k <= Math.min(lines.length, last + o.context); k++) c.context(rel, k, lines[k - 1]);
      if (c.full) return;
    }
    return;
  }
  const lines = text.split(/\r?\n/); if (lines.length > 1 && !lines.at(-1)) lines.pop(); const hits = []; for (let i = 0; i < lines.length; i++) if ((!may || lines[i].length < 2000 || may.test(lines[i])) && re.test(lines[i])) hits.push(i);
  let next = 0;
  for (let h = 0; h < hits.length; h++) {
    const i = hits[h];
    if (o.context) for (let k = Math.max(next, i - o.context); k < i; k++) c.context(rel, k + 1, lines[k]);
    c.hit(rel, i + 1, lines[i]); next = i + 1; if (c.full) return;
    if (o.context) for (const stop = Math.min(lines.length, i + 1 + o.context, hits[h + 1] ?? Infinity); next < stop; next++) c.context(rel, next + 1, lines[next]);
  }
}
async function builtIn(root, o, re, may) {
  const c = new Collector(o); const want = globTest(o.globs); const ignored = gitignoreTest(root); const end = Date.now() + MAX_TIME;
  const dirs = new Set(); const files = { large: 0, binary: 0, generated: 0 }; let seen = 0; let slow = false;
  const queue = []; // what comes next, in order: { rel, read } a file, { dir } a folder that is left out
  async function read(full, name, rel) {
    let size = 0; try { size = (await fsp.stat(full)).size; } catch { return null; }
    const why = skipFileReason(name, size) || (ignored(rel, false) ? 'generated' : ''); if (why) return { why };
    try { const buf = await fsp.readFile(full); return isText(buf) ? { text: buf.toString('utf8') } : { why: 'binary' }; } catch { return null; }
  }
  async function take() {
    const x = queue.shift(); if (x.dir) { dirs.add(x.dir); return; }
    const r = await x.read; if (r?.why) files[r.why]++; else if (r && (!may || may.test(r.text))) searchText(c, x.rel, r.text, o, re, may);
  }
  async function walk(dir, base, depth) {
    if (c.full || slow || depth > 40) return;
    let entries; try { entries = (await fsp.readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch { return; }
    for (const e of entries) {
      if (c.full || slow) return; const rel = base ? `${base}/${e.name}` : e.name; const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (skipDirReason(dir, e.name) || e.name.startsWith('.') || ignored(rel, true)) queue.push({ dir: e.name }); else await walk(full, rel, depth + 1); continue; }
      if (++seen % 200 === 0 && Date.now() > end) { slow = true; return; }
      if (!want(rel)) continue;
      queue.push({ rel, read: read(full, e.name, rel) }); while (queue.length > AHEAD && !c.full) await take();
    }
  }
  await walk(root, '', 0); while (queue.length && !c.full) await take();
  const parts = [dirs.size ? `folders ${[...dirs].slice(0, 12).join(', ')}${dirs.size > 12 ? '…' : ''}` : '', files.large ? `${files.large} file${files.large === 1 ? '' : 's'} over ${fmtSize(LARGE_FILE)}` : '', files.binary ? `${files.binary} binary` : '', files.generated ? `${files.generated} generated (lockfiles, minified, maps, .gitignore)` : ''].filter(Boolean);
  return { c, slow, skipped: parts.length ? `Skipped: ${parts.join('; ')}. To look inside one anyway, give its path.` : '' };
}

// On this PC. rg: the ripgrep program, or ''.
export async function searchHere(root, args, { rg = '' } = {}) {
  const o = searchArgs(args); const { re, bad, may } = regexOf(o); const st = await fsp.stat(root);
  if (st.isFile()) { // one file: all of its hits
    const name = path.basename(root); const c = new Collector(o, true); if (isDocument(name)) { const d = await searchDocuments([{ rel: name, full: root }], new RegExp(re.source, re.flags.replace('m', '')), { hit: (r, place, t) => c.hitIn(r, place, t) }); return showHits(c, o, root, { notes: [c.total ? 'read_file reads it, with pages or sheet.' : d.note] }); } const buf = await fsp.readFile(root);
    if (!isText(buf)) return `${root} is not a text file, so there is nothing to search in it.`;
    searchText(c, name, buf.toString('utf8'), o, re, may); return showHits(c, o, root);
  }
  // A file-name pattern given as the pattern ("*.js", "src/**/*.ts", or the glob again): small models mean "find these
  // files" (gemma4 counted no .js files next to math.js that way). find_files is the tool for it.
  if (/[*?]/.test(o.pattern) && /^[\w.*?\-/\\]+$/.test(o.pattern) && (bad || o.pattern === args.glob)) {
    const r = await walkNames(root, o.pattern); const note = `${r.stopped ? `\n(${r.stopped}.)` : ''}${r.skipped.length ? `\n(Skipped: folders ${r.skipped.slice(0, 12).join(', ')}${r.skipped.length > 12 ? '…' : ''}. To look inside one anyway, give its path.)` : ''}`;
    return r.hits.length ? `Files named ${o.pattern} (${r.hits.length}):\n${r.hits.slice(0, 200).map((x) => x.rel).join('\n')}${r.hits.length > 200 ? '\n…(the first 200: find_files goes on from there)' : ''}${note}` : `No files named ${o.pattern} in ${root}${note}`;
  }
  const papers = documentsIn(root, { rg, skip: RG_SKIP, want: globTest(o.globs) }).catch(() => []);
  const fast = rg ? await withRipgrep(rg, root, o, bad).catch(() => null) : null;
  const r = fast || await builtIn(root, o, re, may); const docs = await papers; const inDocs = docs.length && !r.c.full ? await searchDocuments(docs.map((rel) => ({ rel, full: path.join(root, rel) })), new RegExp(re.source, re.flags.replace('m', '')), { hit: (rel, place, t) => r.c.hitIn(rel, place, t) }) : null;
  const notes = [inDocs?.note || '', r.slow ? `Stopped after ${MAX_TIME / 1000} seconds, so some files were not searched: narrow it with path or glob.` : '', r.skipped || (fast && !r.c.total ? 'Not searched: generated and hidden folders, binary files, files over 2 MB and what .gitignore lists. To look inside one anyway, give its path.' : '')];
  // Nothing inside files, but a file has that name: say so instead of "no matches".
  const names = !r.c.total && /^[\w][\w.\- ]{2,60}$/.test(o.pattern) ? (await walkNames(root, o.pattern)).hits.slice(0, 10).map((x) => x.rel) : [];
  return showHits(r.c, o, root, { notes, names });
}

// The same search as numbers only: Map(path from root -> hits), for tools that need the files and not a text.
export async function countHits(root, args, { rg = '' } = {}) {
  const o = searchArgs({ ...args, output: 'count' }); const { re, bad, may } = regexOf(o);
  const r = (rg ? await withRipgrep(rg, root, o, bad).catch(() => null) : null) || await builtIn(root, o, re, may);
  return new Map([...r.c.files].map(([rel, f]) => [rel, f.hits]));
}

// The pattern the way "grep -E" reads it, for a grep without -P (Mac, BSD, Alpine): it has no \d, \t or (?:, and in [ ] no \w or \s.
export function forGrep(pattern) {
  let out = ''; let inside = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\' && i + 1 < pattern.length) {
      const x = pattern[++i];
      if (x === 't') out += '\t'; else if (x === 'd') out += inside ? '0-9' : '[0-9]'; else if (x === 'D' && !inside) out += '[^0-9]';
      else if (inside) out += x === 'w' ? '[:alnum:]_' : x === 's' ? '[:space:]' : x;
      else out += x === 'w' ? '[[:alnum:]_]' : x === 's' ? '[[:space:]]' : x === 'W' ? '[^[:alnum:]_]' : x === 'S' ? '[^[:space:]]' : /[\w<>]/.test(x) || /[.*+?^$()[\]{}|\\]/.test(x) ? `\\${x}` : x;
    } else if (inside) { if (ch === ']') inside = false; out += ch; } else if (ch === '[') { inside = true; out += ch; if (pattern[i + 1] === '^') out += pattern[++i]; } else if (ch === '(' && pattern.startsWith('?:', i + 1)) { out += '('; i += 2; } else if (ch === '{' && !/^\{\d+(?:,\d*)?\}/.test(pattern.slice(i))) out += '\\{'; else { out += ch; if (/[*+?}]/.test(ch) && pattern[i + 1] === '?') i++; } // (a lazy .*? finds the same lines)
  }
  return out;
}

// On a remote folder: the script to run there, and reading what comes back. q quotes a word for the shell, target is the
// quoted path, strip the folder's path (its names are shown without it).
export async function remoteSearch(run, args, { q, target, strip, where, missing }) {
  const o = searchArgs(args); const cap = 12_000; const { bad } = regexOf(o);
  const base = `${o.exact ? '' : ' -i'}${o.context && o.output === 'lines' ? ` -C ${o.context}` : ''}`;
  const skip = ['.git', 'node_modules', '.venv'];
  const rgCmd = `rg -nH --no-heading --color never --sort path${base}${o.multi ? ' -U' : ''}${bad ? ' -F' : ''} ${[...o.globs, ...skip.map((d) => `!${d}/`)].map((g) => `--glob ${q(g)}`).join(' ')} -e ${q(o.pattern)} -- ${target}`;
  // grep compares a file's name only and knows no {a,b}: what it can't say itself (src/**/*.ts, !dist/**) is sorted out here.
  const names = o.globs.map((g) => ({ no: g.startsWith('!'), any: braces(g.replace(/^!/, '').replace(/^\.?\//, '').replace(/^\*\*\//, '')) }));
  const wide = names.some((x) => !x.no && x.any.some((g) => /^\**$/.test(g.slice(g.lastIndexOf('/') + 1))));
  const inc = names.flatMap((x) => (x.no ? x.any.filter((g) => !g.includes('/')).map((g) => `--exclude=${q(g)}`) : wide ? [] : x.any.map((g) => `--include=${q(g.slice(g.lastIndexOf('/') + 1))}`))).join(' ');
  const want = globTest(o.globs);
  const grep = (how, pattern) => `grep -rnI${how} -H${base} ${skip.map((d) => `--exclude-dir=${d}`).join(' ')} ${inc} -e ${q(pattern)} -- ${target}`;
  const grepCmd = bad ? grep('F', o.pattern) : /\\|\(\?|[*+?}]\?/.test(o.pattern) ? `{ if printf x | grep -qP x 2>/dev/null; then ${grep('P', o.pattern)}; else ${grep('E', forGrep(o.pattern))}; fi; }` : grep('E', forGrep(o.pattern));
  // (a folder below ~: the names come back with the whole path of the home folder)
  const atHome = /^~\//.test(strip); const say = atHome ? 'printf \'%s\\n\' "$HOME"; ' : '';
  const res = await run(say + (o.multi ? `if command -v rg >/dev/null 2>&1; then ${rgCmd} 2>/dev/null | head -n ${cap}; else echo __NO_RG__; fi` : `${grepCmd} 2>/dev/null | head -n ${cap}`));
  let raw = res.stdout.toString('utf8').replace(/\n$/, ''); if (atHome) { const end = `${raw}\n`.indexOf('\n'); strip = `${raw.slice(0, end).replace(/\r$/, '')}${strip.slice(1)}`; raw = raw.slice(end + 1); }
  if (raw.trim() === '__NO_RG__') throw new Error('A pattern over several lines needs ripgrep (rg) on the other machine, and it is not there. Search for one line of it.');
  const lines = raw ? raw.split('\n').map((l) => l.replace(/\r$/, '')) : []; const c = new Collector(o, false, ''); // ("path:1:text", as grep writes it)
  const rel = (p) => { const s = slash(p); return s.startsWith(strip) ? s.slice(strip.length) : s; };
  // "path:12:text" is a hit. "path-11-text" is a line around one: its path is one that has a hit.
  const hits = lines.map((l) => /^(.*?):(\d+):(.*)$/.exec(l)).map((m) => (m && want(rel(m[1])) ? m : null)); const paths = new Set(hits.filter(Boolean).map((m) => m[1]));
  lines.forEach((l, i) => {
    if (hits[i] && (!o.context || !around(l))) { c.hit(rel(hits[i][1]), +hits[i][2], hits[i][3]); return; }
    const m = around(l); if (m) c.context(rel(m.p), m.line, m.text);
  });
  function around(l) { if (!o.context) return null; for (const m of l.matchAll(/-(\d+)-/g)) { const p = l.slice(0, m.index); if (paths.has(p)) return { p, line: +m[1], text: l.slice(m.index + m[0].length) }; } return null; }
  const plain = args.mode === 'ast' ? '(mode "ast", a search by code structure, only works in a folder on this computer: this was a plain text search.)\n' : '';
  if (!c.total) return plain + (missing || `No matches for /${o.pattern}/ in ${where}`);
  return plain + showHits(c, o, where, { notes: [lines.length >= cap ? `Only the first ${n(cap)} lines came back: narrow it with path or glob.` : ''] });
}
