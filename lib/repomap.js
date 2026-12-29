// A map of a project the AI has not seen before (roadmap step 15), for folders CodeGraph has not indexed: the files
// that matter most, with the functions, classes and types each one defines and their line numbers, in a few thousand
// characters. No dependencies and no download: each language's definitions are found by a few line patterns (good
// enough for an outline, not a parser). Files rank by how many other files use the names they define (the idea of
// Aider's repo map, without a graph library), with a lift for entry files and for the words in focus.
// Also structural search (search_files mode "ast"): ast-grep (`sg`) when it is on this PC; otherwise the pattern is
// matched as text, and the result says so. ast-grep is never downloaded.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findOnPath } from './lsp.js';
import { skipDirReason, skipFileReason, gitignoreTest } from './scan.js';
import { asText } from './cmdoutput.js';

// language -> [file extensions, definition patterns]. Each pattern's last capture group is the name; kind is shown.
const LANGS = {
  js: { ext: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.vue', '.svelte'], defs: [
    ['function', /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/],
    ['class', /^(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/],
    ['interface', /^(?:export\s+)?(?:declare\s+)?interface\s+([A-Za-z_$][\w$]*)/],
    ['type', /^(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^=]*>)?\s*=/],
    ['enum', /^(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/],
    ['function', /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/],
    ['const', /^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/],
  ] },
  py: { ext: ['.py', '.pyi'], defs: [['class', /^class\s+([A-Za-z_]\w*)/], ['function', /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/], ['method', /^ {4}(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/]] },
  go: { ext: ['.go'], defs: [['func', /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[[(]/], ['type', /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface|func|\w)/]] },
  rust: { ext: ['.rs'], defs: [['fn', /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/], ['struct', /^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_]\w*)/], ['enum', /^\s*(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_]\w*)/], ['trait', /^\s*(?:pub(?:\([^)]*\))?\s+)?trait\s+([A-Za-z_]\w*)/], ['impl', /^impl(?:<[^>]*>)?\s+(?:[\w:]+\s+for\s+)?([A-Za-z_]\w*)/]] },
  java: { ext: ['.java', '.kt', '.kts', '.scala'], defs: [['class', /^\s*(?:(?:public|private|protected|internal|abstract|final|sealed|data|open|static)\s+)*(?:class|interface|enum|record|object)\s+([A-Za-z_]\w*)/], ['method', /^\s+(?:(?:public|protected|private|static|final|abstract|synchronized|override|suspend)\s+)+[\w<>[\],.? ]*?\b([a-z_]\w*)\s*\([^;]*$/], ['fun', /^\s*(?:(?:public|private|internal|override|suspend|inline)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?([A-Za-z_]\w*)\s*\(/]] },
  cs: { ext: ['.cs'], defs: [['class', /^\s*(?:(?:public|private|protected|internal|abstract|sealed|static|partial|readonly|record)\s+)*(?:class|interface|struct|enum|record)\s+([A-Za-z_]\w*)/], ['method', /^\s+(?:(?:public|protected|private|internal|static|virtual|override|async|abstract|sealed)\s+)+[\w<>[\],.? ]+?\s+([A-Z]\w*)\s*\([^;]*$/]] },
  c: { ext: ['.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.hh', '.hxx'], defs: [['class', /^\s*(?:class|struct)\s+([A-Za-z_]\w*)\s*(?::[^{;]*)?\{?\s*$/], ['function', /^(?!\s|#|return\b|else\b|if\b|for\b|while\b|switch\b)[\w:<>*&,\s]+?\b([A-Za-z_][\w:]*)\s*\([^;]*\)\s*(?:const\s*)?\{?\s*$/]] },
  rb: { ext: ['.rb'], defs: [['class', /^\s*(?:class|module)\s+([A-Z]\w*(?:::\w+)*)/], ['def', /^\s*def\s+(?:self\.)?([a-z_]\w*[?!=]?)/]] },
  php: { ext: ['.php'], defs: [['class', /^\s*(?:(?:abstract|final)\s+)?(?:class|interface|trait|enum)\s+([A-Za-z_]\w*)/], ['function', /^\s*(?:(?:public|private|protected|static|abstract|final)\s+)*function\s+&?([A-Za-z_]\w*)\s*\(/]] },
  swift: { ext: ['.swift'], defs: [['type', /^\s*(?:(?:public|private|internal|open|final)\s+)*(?:class|struct|enum|protocol|actor|extension)\s+([A-Za-z_]\w*)/], ['func', /^\s*(?:(?:public|private|internal|open|static|override|mutating)\s+)*func\s+([A-Za-z_]\w*)/]] },
  lua: { ext: ['.lua'], defs: [['function', /^\s*(?:local\s+)?function\s+([\w.:]+)\s*\(/]] },
  sh: { ext: ['.sh', '.bash', '.ps1', '.psm1'], defs: [['function', /^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*(?:\(\s*\))?\s*\{\s*$/]] },
};
const EXT_LANG = new Map(Object.entries(LANGS).flatMap(([lang, l]) => l.ext.map((e) => [e, lang])));
const ENTRY = /^(index|main|app|server|cli|lib|mod|__init__|program|startup)\.[a-z]+$/i;
const IMPORTING = new Set(['js', 'py']);
const WORD = /[A-Za-z_$][\w$]*/g;
const COMMON = new Set(['main', 'init', 'run', 'get', 'set', 'add', 'new', 'test', 'setup', 'start', 'stop', 'update', 'render', 'handle', 'create', 'default', 'constructor', 'toString', 'call', 'apply', 'value', 'data', 'name', 'id', 'type', 'list', 'map', 'filter']);

export const langOfFile = (file) => EXT_LANG.get(path.extname(String(file)).toLowerCase()) || '';

// The definitions in one file's text: [{ name, kind, line }] (line 1-based), at most `max`.
export function outlineText(text, lang, { max = 60 } = {}) {
  const l = LANGS[lang];
  if (!l) return [];
  const out = []; const seen = new Set();
  const lines = String(text).split(/\r?\n/);
  let inBlock = false; // inside a /* */ or """ block
  for (let i = 0; i < lines.length && out.length < max; i++) {
    const line = lines[i];
    if (line.length > 400) continue; // minified or data
    if (inBlock) { if (/\*\/|"""|'''/.test(line)) inBlock = false; continue; }
    if (/^\s*\/\*(?!.*\*\/)/.test(line) || (lang === 'py' && /^\s*("""|''')(?!.*\1)/.test(line))) { inBlock = true; continue; }
    if (/^\s*(\/\/|#(?!include)|--|\*)/.test(line) && lang !== 'c') continue;
    for (const [kind, re] of l.defs) {
      const m = re.exec(line);
      if (!m) continue;
      const name = m[m.length - 1];
      if (!name || /^(if|for|while|switch|return|catch|function|new|else|sizeof)$/.test(name)) break;
      const k = `${kind}:${name}`;
      if (!seen.has(k)) { seen.add(k); out.push({ name, kind, line: i + 1, sig: line.trim().replace(/\s*\{\s*$/, '').slice(0, 120) }); }
      break;
    }
  }
  return out;
}

// The code files under root, skipping what is generated, ignored or too big (lib/scan.js), at most maxFiles.
async function codeFiles(root, { maxFiles = 600, maxDepth = 10 } = {}) {
  const ignored = gitignoreTest(root);
  const files = [];
  async function walk(dir, depth) {
    if (files.length >= maxFiles || depth > maxDepth) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.isDirectory() - b.isDirectory()) || a.name.localeCompare(b.name)); // files of a folder before its subfolders
    for (const e of entries) {
      if (files.length >= maxFiles) return;
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (e.isDirectory()) {
        if (skipDirReason(dir, e.name) || e.name.startsWith('.') || ignored(rel, true)) continue;
        await walk(full, depth + 1);
      } else if (e.isFile() && langOfFile(e.name)) {
        let size = 0; let mtimeMs = 0;
        try { const st = await fsp.stat(full); size = st.size; mtimeMs = st.mtimeMs; } catch { continue; }
        if (size > 2_000_000 || skipFileReason(e.name, Math.min(size, 900_000)) || ignored(rel, false)) continue; // big source files are the main ones: read them too
        files.push({ full, rel, size, mtimeMs, depth });
      }
    }
  }
  await walk(root, 0);
  return files;
}

const cache = new Map(); // root -> { at, key, files }
// [{ rel, lang, defs, score, refs }] for the project, best first. focus: words to lift ("auth login").
export async function rankFiles(root, { focus = '', maxFiles = 600 } = {}) {
  const abs = path.resolve(root);
  const list = await codeFiles(abs, { maxFiles });
  const key = list.map((f) => `${f.rel}:${f.size}:${Math.trunc(f.mtimeMs || 0)}`).join('|');
  let files = cache.get(abs)?.key === key ? cache.get(abs).files : null;
  if (!files) {
    files = [];
    for (const f of list) {
      let text = '';
      try { text = await fsp.readFile(f.full, 'utf8'); } catch { continue; }
      const lang = langOfFile(f.rel);
      const words = new Set(text.match(WORD) || []);
      files.push({ rel: f.rel, lang, depth: f.depth, defs: outlineText(text, lang), words, imports: importsOf(text, lang) });
    }
    cache.set(abs, { at: Date.now(), key, files });
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  // Who uses whom. Imports first (./x.js, ../lib/y, /z.js from a web root, Python's from .m import): a file another
  // imports is used by it. Then names: one defined in a file and written in another, when it is long and rare enough
  // to mean that (a name in many files, like edge or row, is an ordinary word there).
  const byRel = new Map(files.map((f) => [f.rel, f]));
  const importers = new Map(files.map((f) => [f.rel, new Set()]));
  const outs = new Map(files.map((f) => [f.rel, 0])); // how many project files each one imports: a hub (server.js, app.js) is where to start
  for (const f of files) for (const spec of f.imports) { const to = resolveImport(f.rel, spec, f.lang, byRel); if (to && to !== f.rel && !importers.get(to).has(f.rel)) { importers.get(to).add(f.rel); outs.set(f.rel, outs.get(f.rel) + 1); } }
  const definedIn = new Map();
  for (const f of files) for (const d of f.defs) if (d.name.length > 3 && !COMMON.has(d.name)) (definedIn.get(d.name) || definedIn.set(d.name, new Set()).get(d.name)).add(f.rel);
  const rareMax = Math.max(6, Math.ceil(files.length * 0.12));
  const inFiles = new Map(); // in how many files each of these names is written
  for (const f of files) for (const w of f.words) if (definedIn.has(w)) inFiles.set(w, (inFiles.get(w) || 0) + 1);
  for (const [name, n] of inFiles) if (n > rareMax) definedIn.delete(name);
  const users = new Map(files.map((f) => [f.rel, new Set(importers.get(f.rel))])); // file -> the other files that use it
  const used = new Map(); // `${rel}:${name}` -> files using it
  for (const f of files) {
    for (const w of f.words) {
      const owners = definedIn.get(w);
      if (!owners || owners.has(f.rel) || owners.size > 3) continue; // a name defined in many files says little
      for (const o of owners) {
        const owner = byRel.get(o);
        // JavaScript and Python say what they import, so only an import makes a user there; other languages (Go, Rust,
        // C#, Java, C…) share names inside a package, so a rare name of the same language does.
        if (owner.lang === f.lang && (IMPORTING.has(owner.lang) ? importers.get(o).has(f.rel) : w.length > 4)) users.get(o).add(f.rel);
        used.set(`${o}:${w}`, (used.get(`${o}:${w}`) || 0) + 1);
      }
    }
  }
  const refs = new Map([...users].map(([rel, set]) => [rel, set.size]));
  const terms = String(focus || '').toLowerCase().split(/[^a-z0-9_$]+/).filter((t) => t.length > 2);
  const ranked = files.filter((f) => f.defs.length).map((f) => {
    const name = path.basename(f.rel);
    const stem = (t) => t.replace(/(ing|ed|es|s)$/, '');
    const focusHit = terms.reduce((n, t) => n + (f.rel.toLowerCase().includes(stem(t)) ? 2 : f.defs.some((d) => d.name.toLowerCase().includes(stem(t))) ? 1 : 0), 0);
    const score = Math.log2(1 + refs.get(f.rel)) * 3 + Math.log2(1 + outs.get(f.rel)) * 1.5 + (ENTRY.test(name) ? 2 : 0) + Math.min(f.defs.length, 20) / 10 - f.depth * 0.3 - (/(^|\/)(test|tests|__tests__|spec|examples?|fixtures?)\//i.test(f.rel) || /\.(test|spec)\.[a-z]+$/i.test(name) ? 2 : 0) + focusHit * 7;
    const defs = [...f.defs].sort((a, b) => (used.get(`${f.rel}:${b.name}`) || 0) - (used.get(`${f.rel}:${a.name}`) || 0) || a.line - b.line);
    return { rel: f.rel, lang: f.lang, defs, refs: refs.get(f.rel), score };
  });
  return ranked.sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel));
}

// The local files a file imports: './x.js', '../lib/y', '/z.js' (a web page's root), Python's '.m' and 'pkg.m'.
export function importsOf(text, lang) {
  const out = new Set();
  if (lang === 'js') for (const m of String(text).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]((?:\.{1,2})?\/[^'"\n]+)['"]/g)) out.add(m[1]);
  if (lang === 'py') for (const m of String(text).matchAll(/^\s*(?:from\s+(\.*[\w.]*)\s+import|import\s+([\w.]+))/gm)) out.add(m[1] || m[2]);
  return [...out].slice(0, 200);
}
const JS_EXTS = ['', '.js', '.ts', '.tsx', '.jsx', '.mjs', '.cjs', '.mts', '.vue', '.svelte', '/index.js', '/index.ts', '/index.tsx'];
function resolveImport(fromRel, spec, lang, byRel) {
  const dir = path.posix.dirname(fromRel);
  const tryAll = (base) => { for (const e of lang === 'py' ? ['.py', '/__init__.py'] : JS_EXTS) { const c = path.posix.normalize(base + e).replace(/^\.\//, ''); if (byRel.has(c)) return c; } return ''; };
  if (lang === 'py') {
    const dots = /^\.*/.exec(spec)[0].length;
    const rest = spec.slice(dots).replace(/\./g, '/');
    if (dots) { let d = dir; for (let i = 1; i < dots; i++) d = path.posix.dirname(d); return tryAll(path.posix.join(d, rest || '__init__').replace(/\/__init__$/, '')); }
    return tryAll(rest) || tryAll(path.posix.join(dir, rest));
  }
  if (spec.startsWith('/')) { // from the folder a web page is served from: try each folder above the file
    for (let d = dir; ; d = path.posix.dirname(d)) { const hit = tryAll(path.posix.join(d === '.' ? '' : d, spec.slice(1))); if (hit) return hit; if (d === '.' || d === '/' || !d) break; }
    return '';
  }
  return tryAll(path.posix.join(dir, spec));
}

// The map as text, within budget characters: the best files, each with its most-used definitions.
export async function repoMap(root, { focus = '', budget = 6000, maxFiles = 600, perFile = 12 } = {}) {
  const ranked = await rankFiles(root, { focus, maxFiles });
  if (!ranked.length) return { text: `No source files with functions, classes or types were found in ${root}.`, files: 0, shown: 0 };
  const parts = []; let used = 0; let shown = 0;
  for (const f of ranked) {
    const defs = f.defs.slice(0, perFile).sort((a, b) => a.line - b.line);
    const block = `${f.rel}${f.refs ? `  (used by ${f.refs} other file${f.refs === 1 ? '' : 's'})` : ''}\n${defs.map((d) => `  ${String(d.line).padStart(5)}  ${d.kind} ${d.name}`).join('\n')}${f.defs.length > perFile ? `\n         …${f.defs.length - perFile} more` : ''}`;
    if (used + block.length > budget && shown) break;
    parts.push(block); used += block.length + 1; shown++;
  }
  const head = `Repo map of ${root}: ${shown} of ${ranked.length} source files, most-used first${focus ? `, lifted for "${focus}"` : ''}. Line numbers are where each name is defined; read_file with offset reads it.`;
  return { text: `${head}\n\n${parts.join('\n')}${shown < ranked.length ? `\n\n…${ranked.length - shown} more files. Narrow it with path (a subfolder) or focus (words of the task).` : ''}`, files: ranked.length, shown };
}

// ---- structural search
// Every Linux has another program called sg (it runs a command as another group, beside newgrp). Taken for ast-grep, it made every
// structural search end with "no matches". ast-grep comes under both names, but not into the system's own folders.
export const isSystemSg = (bin, platform = process.platform) => platform === 'linux' && /^\/(?:(?:usr\/)?s?bin|run\/.*)\/sg$/.test(bin);
export const astGrepPath = (envPath) => { const long = findOnPath('ast-grep', envPath); if (long) return long; const sg = findOnPath('sg', envPath); return sg && !isSystemSg(sg) ? sg : ''; };
const SG_LANG = { js: 'javascript', ts: 'typescript', tsx: 'tsx', py: 'python', go: 'go', rust: 'rust', rs: 'rust', java: 'java', kt: 'kotlin', cs: 'csharp', c: 'c', cpp: 'cpp', rb: 'ruby', php: 'php', swift: 'swift', lua: 'lua', html: 'html', css: 'css' };
// An ast-grep pattern as a plain regex, for when sg is not there: $NAME is one name or value, $$$ anything (on the line).
export function astPatternToRegex(pattern) {
  const p = String(pattern || '').trim();
  let out = '';
  for (let i = 0; i < p.length;) {
    if (p.startsWith('$$$', i)) { i += 3; while (/[A-Z_0-9]/.test(p[i] || '')) i++; out += '.*?'; continue; }
    if (p[i] === '$' && /[A-Z_]/.test(p[i + 1] || '')) { i++; while (/[A-Z_0-9]/.test(p[i] || '')) i++; out += '[\\w$.\\[\\]\'"`]+'; continue; }
    if (/\s/.test(p[i])) { while (/\s/.test(p[i] || '')) i++; out += '\\s*'; continue; }
    out += p[i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); i++;
  }
  return new RegExp(out);
}
// npm puts ast-grep on Windows as sg.cmd, which only cmd.exe runs: the line is quoted for it ("" for a quote inside).
// % (cmd would expand it) and line breaks cannot go through it.
function spawnBin(bin, args, opts) {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)) {
    if (args.some((x) => /[%\r\n]/.test(x))) throw new Error('ast-grep installed through npm on Windows cannot take a pattern with % or a line break: write it on one line, without %');
    const q = (x) => `"${String(x).replace(/"/g, '""')}"`;
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[bin, ...args].map(q).join(' ')}"`], { ...opts, windowsVerbatimArguments: true });
  }
  return spawn(bin, args, opts);
}
// sg run --pattern: [{ rel, line, text }] or null when sg is not there or failed.
export function astGrep(root, pattern, { lang = '', glob = '', max = 200, timeoutMs = 30000, envPath } = {}) {
  const bin = astGrepPath(envPath);
  if (!bin) return Promise.resolve(null);
  const args = ['run', '--pattern', String(pattern), '--json=stream', ...(lang ? ['--lang', SG_LANG[String(lang).toLowerCase()] || String(lang)] : []), ...(glob ? ['--globs', glob] : []), '.'];
  return new Promise((resolve) => {
    let child;
    try { child = spawnBin(bin, args, { cwd: root, windowsHide: true }); } catch (e) { resolve(Object.assign([], { error: e.message })); return; }
    const hits = []; let buf = ''; let err = ''; let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    asText(child);
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const m = JSON.parse(line); hits.push({ rel: String(m.file || '').replace(/^\.[\\/]/, '').split(path.sep).join('/'), line: (m.range?.start?.line ?? 0) + 1, text: String(m.lines || m.text || '').split(/\r?\n/)[0].trim().slice(0, 200) }); } catch { /* partial */ }
        if (hits.length >= max) { child.kill(); finish(hits); return; }
      }
    });
    child.stderr.on('data', (d) => { if (err.length < 2000) err += d; });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code && code !== 1 && !hits.length ? Object.assign([], { error: err.trim().split(/\r?\n/)[0] || `exit ${code}` }) : hits));
    const t = setTimeout(() => { child.kill(); finish(hits); }, timeoutMs);
  });
}
