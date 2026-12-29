// find_files: files (or folders) by their name, newest first, with their size and when they changed.
//   "user-service"          a name, or a part of one
//   "*.test.js"             a pattern: * any letters, ? one letter, ** any folders, {js,ts} one of these
//   "src/**/*.ts, *.md"     several patterns
// It leaves out what search_files leaves out (lib/scan.js), and says so. An ignored file is still found by its name (a
// .env is what people look for); an ignored folder is not opened unless its path is given.
// On SSH, WSL and Docker folders `find` lists the names there and the same matching is done here (findRemote).
import fsp from 'node:fs/promises';
import path from 'node:path';
import { skipDirReason, gitignoreTest, fmtSize } from './scan.js';

const MAX_ENTRIES = 300_000; // looked at before it stops and says so
const MAX_TIME = 20_000;
const slash = (p) => String(p).replace(/\\/g, '/');
const num = (v, min, max, or) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or; };

// "a.{js,ts}" -> ["a.js", "a.ts"]
export function braces(p) {
  const m = /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(p);
  return m ? m[2].split(',').slice(0, 30).flatMap((x) => braces(`${m[1]}${x}${m[3]}`)).slice(0, 200) : [p];
}
// "*.js, *.ts" -> two patterns; the comma of "{js,ts}" is not one between patterns.
const splitPatterns = (s) => { const out = ['']; let deep = 0; for (const c of s) { if (c === '{') deep++; else if (c === '}') deep = Math.max(0, deep - 1); if (c === ',' && !deep) out.push(''); else out[out.length - 1] += c; } return out.map((x) => x.trim()).filter(Boolean); };

// A file-name pattern as a test for a path with / in it. "src/*.js" may start anywhere on a folder's edge, like in search_files.
export function globRegex(glob) {
  const one = (g) => {
    let re = '';
    for (let i = 0; i < g.length; i++) {
      const c = g[i];
      if (c === '*' && g[i + 1] === '*') { if (g[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; } } else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else if (c === '[') {
        const end = g.indexOf(']', i + 2);
        if (end < 0) re += '\\[';
        else {
          const cls = `[${g.slice(i + 1, end).replace(/^!/, '^').replace(/[\\[]/g, '\\$&')}]`;
          try { new RegExp(cls); re += cls; i = end; } catch { re += '\\['; }
        }
      } else re += c.replace(/[.+^${}()|\]\\]/g, '\\$&');
    }
    return re;
  };
  return new RegExp(`(?:^|/)(?:${braces(slash(glob).replace(/^\.?\//, '')).map(one).join('|')})$`, 'i');
}

const plain = (s) => s.toLowerCase().replace(/[-_. ]+/g, '');
// { test(rel), near(rel) }: near is for "userservice" when the file is user-service.ts.
export function nameMatcher(pattern) {
  const text = slash(String(pattern || '').trim());
  const parts = /[*?{[]/.test(text) ? splitPatterns(text) : [text];
  const tests = parts.map((p) => {
    if (/[*?{[]/.test(p)) { const re = globRegex(p); return (rel) => re.test(rel); }
    const want = p.toLowerCase().replace(/^\.\//, ''); return want.includes('/') ? (rel) => rel.toLowerCase().includes(want) : (rel) => rel.slice(rel.lastIndexOf('/') + 1).toLowerCase().includes(want);
  });
  const loose = parts.map((p) => plain(p.replace(/[*?{}[\],]/g, ' ').slice(p.lastIndexOf('/') + 1))).filter((x) => x.length > 2);
  return { test: (rel) => tests.some((t) => t(rel)), near: (rel) => { const n = plain(rel.slice(rel.lastIndexOf('/') + 1)); return loose.some((w) => n.includes(w)); } };
}

export function findArgs(a = {}) {
  const pattern = String(a.pattern ?? '').trim(); if (!pattern) throw new Error('pattern is required: a file name, a part of one, or a pattern like *.test.js');
  const type = /^(?:folders?|dirs?|directory|directories)$/i.test(a.type || '') ? 'folder' : /^(?:any|all|both)$/i.test(a.type || '') ? 'any' : 'file';
  return { pattern, type, sort: /^(?:name|size)$/i.test(a.sort || '') ? a.sort.toLowerCase() : 'newest', limit: num(a.limit, 1, 1000, 100), offset: num(a.offset, 0, 1e6, 0) };
}

// Every match under root: { hits: [{ rel, dir, why }], near: [...], skipped: [folder names], stopped }
export async function walkNames(root, pattern, type = 'file') {
  const m = nameMatcher(pattern); const ignored = gitignoreTest(root); const end = Date.now() + MAX_TIME;
  const hits = []; const near = []; const skipped = new Set(); let seen = 0; let stopped = '';
  const look = (rel, dir, why) => { if (type !== 'any' && dir !== (type === 'folder')) return; if (m.test(rel)) hits.push({ rel, dir, why }); else if (near.length < 200 && m.near(rel)) near.push({ rel, dir, why }); };
  async function walk(dir, base) {
    if (stopped) return;
    // By name: Windows gives a folder in order, Linux doesn't, and a list that is cut short has to be the same each time.
    let entries; try { entries = (await fsp.readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch { return; }
    for (const e of entries) {
      if (++seen > MAX_ENTRIES || (seen % 500 === 0 && Date.now() > end)) { stopped = `stopped after looking at ${seen.toLocaleString('en-US')} files and folders: give a folder with path to look deeper`; return; }
      const rel = base ? `${base}/${e.name}` : e.name;
      if (!e.isDirectory()) { look(rel, false, ignored(rel, false) ? 'in .gitignore' : ''); continue; }
      const why = skipDirReason(dir, e.name) || (ignored(rel, true) ? 'in .gitignore' : '');
      look(rel, true, why);
      if (why) { skipped.add(e.name); continue; }
      await walk(path.join(dir, e.name), rel);
      if (stopped) return;
    }
  }
  await walk(root, '');
  return { hits, near, skipped: [...skipped], stopped };
}

const when = (ms) => { const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const order = { newest: (a, b) => b.at - a.at || a.rel.localeCompare(b.rel), name: (a, b) => a.rel.localeCompare(b.rel), size: (a, b) => b.size - a.size || a.rel.localeCompare(b.rel) };

// The answer the model reads. list: matches with { rel, dir, why, size, at }.
export function showFound(list, o, where, { near = [], skipped = [], stopped = '', unsorted = false } = {}) {
  const what = o.type === 'folder' ? 'folder' : o.type === 'any' ? 'file or folder' : 'file'; const many = o.type === 'any' ? 'files and folders' : `${what}s`;
  const notes = [stopped, skipped.length ? `Not opened: ${skipped.slice(0, 12).join(', ')}${skipped.length > 12 ? '…' : ''}. To look inside one, give its path` : ''].filter(Boolean).map((x) => `\n(${x}.)`).join('');
  if (!list.length) return `No ${what} named ${o.pattern} in ${where}.${near.length ? ` Close to it:\n${near.slice(0, 15).map((x) => `${x.rel}${x.dir ? '/' : ''}`).join('\n')}` : ''}${notes}`;
  const page = [...list].sort(order[o.sort]).slice(o.offset, o.offset + o.limit); const to = o.offset + page.length;
  if (!page.length) return `There are only ${list.length} ${list.length === 1 ? what : many} named ${o.pattern} in ${where}.`;
  const row = (x) => `${x.rel}${x.dir ? '/' : ''}${x.at || x.why ? `  (${[x.dir || !x.at ? '' : fmtSize(x.size), x.at ? when(x.at) : '', x.why].filter(Boolean).join(', ')})` : ''}`;
  const sorted = unsorted ? '' : `, ${o.sort === 'newest' ? 'newest first' : o.sort === 'size' ? 'biggest first' : 'by name'}`;
  const rest = list.length - to;
  return `${list.length} ${list.length === 1 ? what : many} named ${o.pattern} in ${where}${list.length > 1 ? sorted : ''}:\n${page.map(row).join('\n')}${rest > 0 || o.offset ? `\n…(${o.offset + 1} to ${to} of ${list.length}${rest > 0 ? `. The next ones: offset ${to}` : ''}.)` : ''}${notes}`;
}

// On this PC.
export async function findHere(root, args) {
  const o = findArgs(args); const st = await fsp.stat(root);
  if (st.isFile()) throw new Error(`${root} is a file. Give the folder to look in.`);
  const r = await walkNames(root, o.pattern, o.type);
  await addTimes(r.hits, (rel) => path.join(root, rel));
  return showFound(r.hits, o, root, r);
}
async function addTimes(list, full) {
  for (let i = 0; i < list.length; i += 64) await Promise.all(list.slice(i, i + 64).map(async (x) => { const s = await fsp.lstat(full(x.rel)).catch(() => null); x.size = s?.size || 0; x.at = s?.mtimeMs || 0; }));
}

// On a remote folder. run(script) -> { stdout }, quoted: the folder for the shell, where: how it is written to the model.
export async function findRemote(run, quoted, where, args) {
  const o = findArgs(args); const cap = 60_000;
  const skip = ['.git', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', '.next', '.cache', 'coverage'];
  const kind = o.type === 'folder' ? '-type d' : o.type === 'any' ? '' : '! -type d';
  const res = await run(`cd -- ${quoted} && find . -mindepth 1 \\( ${skip.map((x) => `-name ${x}`).join(' -o ')} \\) -prune -o ${kind} -print 2>/dev/null | head -n ${cap}`);
  const names = res.stdout.toString('utf8').split('\n').filter(Boolean).map((l) => l.replace(/^\.\//, '')); const m = nameMatcher(o.pattern);
  const list = names.filter(m.test).map((rel) => ({ rel, dir: o.type === 'folder', size: 0, at: 0 }));
  // Size and time of the matches: GNU and busybox first, then the BSD stat of macOS. Without either, the names alone.
  const some = list.slice(0, 1500); const sq = (s) => `'./${s.replace(/'/g, `'\\''`)}'`;
  for (let i = 0; i < some.length; i += 300) {
    const part = some.slice(i, i + 300); const files = part.map((x) => sq(x.rel)).join(' ');
    const out = (await run(`cd -- ${quoted} && { stat -c '%Y %s %F' ${files} 2>/dev/null || stat -f '%m %z %HT' ${files} 2>/dev/null; }`)).stdout.toString('utf8').trim().split('\n');
    if (out.length === part.length) out.forEach((l, k) => { const s = /^(\d+) (\d+) (.*)$/.exec(l); if (s) Object.assign(part[k], { at: s[1] * 1000, size: +s[2], dir: /directory/i.test(s[3]) }); });
  }
  return showFound(list, o, where, { near: list.length ? [] : names.filter(m.near).map((rel) => ({ rel })), stopped: names.length >= cap ? `only the first ${cap.toLocaleString('en-US')} names were looked at: give a folder with path to look deeper` : '', unsorted: list.length > some.length });
}
