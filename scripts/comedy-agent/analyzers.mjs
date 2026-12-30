// Deterministic pre-checks for Comedy Agent's PR review: the part a machine can decide without a model. Each analyzer
// reads the diff (and, where it needs surrounding code, the checked-out file) and returns findings shaped exactly like
// the ones scripts/review/review.mjs posts, so the reviewer can merge them with Claude's own. The rules mirror
// REVIEW.md / CLAUDE.md; a finding is only raised when the change clearly breaks one, never for pre-existing problems.
// Node built-ins only, and the same on Windows, macOS and Linux: git paths always use "/", disk paths go through
// path.join. Every file list and finding array is sorted so two runs on the same input agree.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { functionsIn, htmlIsEscaped, onlyTextChanged } from './htmlvalues.mjs';

// The ten app languages (REVIEW.md Rule 2). English is the source; the other nine must move with it.
const LANGS = ['zh-CN', 'en', 'fr', 'de', 'id', 'ja', 'ko', 'pt', 'ru', 'es'];
const OTHER_LANGS = LANGS.filter((c) => c !== 'en');

const JS_EXT = /\.(js|mjs|cjs)$/;
const isTest = (p) => /\.test\.|\.spec\./.test(p) || /(^|\/)__tests__\//.test(p);
const isFixture = (p) => /(^|\/)fixtures?\//.test(p) || /(^|\/)__fixtures__\//.test(p);
const isComment = (t) => /^\s*(\/\/|\/\*|\*|#)/.test(t);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A git path or a { path } entry -> the repo-relative "/" form the findings and all-files.txt use.
const norm = (p) => String((p && p.path) || p || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

const readText = (abs) => { try { return fs.readFileSync(abs, 'utf8'); } catch { return null; } };
const isFile = (abs) => { try { return fs.statSync(abs).isFile(); } catch { return false; } };

// One finding, with the exact shape review.mjs expects. line 0 means "about the whole file" (goes in the summary).
const finding = (o) => ({
  path: o.path,
  line: Number(o.line) || 0,
  title: o.title,
  why: o.why,
  severity: o.severity,
  subject: o.subject,
  confidence: o.confidence,
  ruleId: o.ruleId,
  source: 'automated',
});

const cmpFinding = (a, b) =>
  (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) ||
  (a.line - b.line) ||
  (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) ||
  (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);

// Two analyzers can land on the same line for the same reason; keep the first, drop the twin.
function dedupe(findings) {
  const seen = new Set();
  const out = [];
  for (const f of findings) {
    const key = `${f.path}\u0000${f.line}\u0000${f.ruleId}\u0000${f.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

// -------------------------------------------------------------------------------------------- diff parsing
// Walk the hunks once, tracking both sides' line numbers. Headers (diff/index/---/+++) live outside any hunk, so a
// "+++"/"---" inside a hunk is real content (an added "++" / removed "--"), not a header. "\" no-newline markers and
// blank filler lines never advance a counter incorrectly. block: lines that changed together, with nothing kept in between;
// at: where in the new file that is.
function hunkLines(patch) {
  const out = [];
  let oldLine = 0; let newLine = 0; let inHunk = false; let block = 0;
  for (const raw of String(patch || '').split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) { oldLine = Number(h[1]); newLine = Number(h[2]); inHunk = true; block++; continue; }
    if (!inHunk) continue;
    if (raw.startsWith('diff --git ') || raw.startsWith('index ')) { inHunk = false; continue; }
    if (raw.startsWith('\\')) continue;
    if (raw.startsWith('+')) { out.push({ sign: '+', text: raw.slice(1), newLine, oldLine: 0, block, at: newLine }); newLine++; }
    else if (raw.startsWith('-')) { out.push({ sign: '-', text: raw.slice(1), newLine: 0, oldLine, block, at: newLine }); oldLine++; }
    else { newLine++; oldLine++; block++; } // context (a leading space, or an empty filler line)
  }
  return out;
}

export function parseAddedLines(patch) {
  return hunkLines(patch).filter((l) => l.sign === '+').map((l) => ({ line: l.newLine, text: l.text }));
}

export function parseRemovedLines(patch) {
  return hunkLines(patch).filter((l) => l.sign === '-').map((l) => ({ line: l.oldLine, text: l.text }));
}

// The lines that changed together: [{ at, removed: [{ line, text }], added: [{ line, text }] }].
function changeBlocks(patch) {
  const out = []; let id = -1;
  for (const l of hunkLines(patch)) {
    if (l.block !== id) { id = l.block; out.push({ at: l.at, removed: [], added: [] }); }
    out[out.length - 1][l.sign === '+' ? 'added' : 'removed'].push({ line: l.newLine || l.oldLine, text: l.text });
  }
  return out;
}

// The new-file span of each hunk, for extractContext.
function hunkRanges(patch) {
  const out = [];
  for (const raw of String(patch || '').split('\n')) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (m) out.push({ start: Number(m[1]), len: m[2] === undefined ? 1 : Number(m[2]) });
  }
  return out;
}

// Base lines of a patch (context + removed) when the base file isn't on disk or in before/.
function baseLinesFromPatch(patch) {
  const out = [];
  let inHunk = false;
  for (const raw of String(patch || '').split('\n')) {
    if (/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(raw)) { inHunk = true; continue; }
    if (!inHunk) continue;
    if (raw.startsWith('diff --git ') || raw.startsWith('index ')) { inHunk = false; continue; }
    if (raw.startsWith('\\') || raw.startsWith('+')) continue;
    out.push(raw.startsWith('-') || raw.startsWith(' ') ? raw.slice(1) : raw);
  }
  return out;
}

export function isNewFilePatch(patch) {
  const s = String(patch || '');
  return /^--- \/dev\/null(?:\s|$)/m.test(s) || /^new file mode /m.test(s) || /^@@ -0,0 \+/m.test(s);
}

// Replace comments, regex literals and string/template text with spaces while keeping line breaks and exact offsets,
// so JS scanners never match inside strings or comments and every line number stays 1:1. String values are kept in
// `strings` keyed by opening-quote offset.
const RE_BEFORE_REGEX = /^(?:return|typeof|case|in|of|delete|void|throw|new|else|do|await|yield)$/;
export function maskJs(text) {
  const src = String(text || '');
  const out = new Array(src.length);
  const strings = new Map();
  let i = 0;
  let prevKind = 'op'; // 'op' | 'id' | 'val' | 'close'
  let prevWord = '';
  const tplStack = []; // each entry: brace depth inside a template ${...}

  const blank = (from, to) => {
    for (let k = from; k < to; k++) out[k] = src[k] === '\n' ? '\n' : src[k] === '\r' ? '\r' : ' ';
  };
  const unescapeStr = (raw) => raw.replace(/\\(['"`\\nrt])/g, (_, ch) => ({ n: '\n', r: '\r', t: '\t' }[ch] ?? ch));

  const scanTemplate = (startQuote) => {
    const start = i;
    out[i++] = '`';
    let hasExpr = false;
    let raw = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        if (i + 1 < src.length) { raw += src.slice(i, i + 2); blank(i, i + 2); i += 2; continue; }
        blank(i, i + 1); i++; break;
      }
      if (c === '`') {
        out[i++] = '`';
        if (!hasExpr) strings.set(startQuote, unescapeStr(raw));
        prevKind = 'val'; prevWord = '';
        return;
      }
      if (c === '$' && src[i + 1] === '{') {
        hasExpr = true;
        out[startQuote] = ' ';
        blank(i, i + 2);
        i += 2;
        tplStack.push({ braceDepth: 0 });
        prevKind = 'op'; prevWord = '';
        return;
      }
      raw += c;
      out[i] = c === '\n' ? '\n' : c === '\r' ? '\r' : ' ';
      i++;
    }
    if (!hasExpr && start < src.length) strings.set(startQuote, unescapeStr(raw));
  };

  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { out[i++] = c; continue; }
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i + 2);
      const to = end < 0 ? src.length : end;
      blank(i, to); i = to; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const to = end < 0 ? src.length : end + 2;
      blank(i, to); i = to; continue;
    }
    if (c === '\'' || c === '"') {
      const start = i;
      out[i++] = c;
      const bodyStart = i;
      while (i < src.length && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\' && i + 1 < src.length) { blank(i, i + 2); i += 2; continue; }
        out[i] = src[i] === '\r' ? '\r' : ' '; i++;
      }
      const bodyEnd = i;
      if (i < src.length && src[i] === c) out[i++] = c;
      strings.set(start, unescapeStr(src.slice(bodyStart, bodyEnd)));
      prevKind = 'val'; prevWord = '';
      continue;
    }
    if (c === '`') { scanTemplate(i); continue; }
    if (c === '{') {
      if (tplStack.length) tplStack[tplStack.length - 1].braceDepth++;
      out[i++] = c; prevKind = 'op'; prevWord = ''; continue;
    }
    if (c === '}') {
      if (tplStack.length) {
        const top = tplStack[tplStack.length - 1];
        if (top.braceDepth === 0) {
          tplStack.pop();
          out[i++] = ' ';
          // Continue scanning the rest of the enclosing template literal.
          while (i < src.length) {
            const tc = src[i];
            if (tc === '\\') { blank(i, Math.min(src.length, i + 2)); i += 2; continue; }
            if (tc === '`') { out[i++] = ' '; prevKind = 'val'; prevWord = ''; break; }
            if (tc === '$' && src[i + 1] === '{') { blank(i, i + 2); i += 2; tplStack.push({ braceDepth: 0 }); prevKind = 'op'; prevWord = ''; break; }
            out[i] = tc === '\n' ? '\n' : tc === '\r' ? '\r' : ' '; i++;
          }
          continue;
        }
        top.braceDepth--;
      }
      out[i++] = c; prevKind = 'close'; prevWord = ''; continue;
    }
    if (c === '/' && (prevKind === 'op' || (prevKind === 'id' && RE_BEFORE_REGEX.test(prevWord)))) {
      let j = i + 1; let inClass = false; let ok = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) { ok = true; j++; while (j < src.length && /[a-z]/i.test(src[j])) j++; break; }
        j++;
      }
      if (ok) { blank(i, j); i = j; prevKind = 'val'; prevWord = ''; continue; }
    }
    if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < src.length && /[\w$]/.test(src[i])) { out[i] = src[i]; i++; }
      prevKind = 'id'; prevWord = src.slice(start, i);
      continue;
    }
    if (/\d/.test(c)) {
      while (i < src.length && /[\w.]/.test(src[i])) { out[i] = src[i]; i++; }
      prevKind = 'val'; prevWord = '';
      continue;
    }
    out[i++] = c;
    prevKind = (c === ')' || c === ']') ? 'close' : 'op';
    prevWord = '';
  }
  return { code: out.join(''), strings };
}

function lineAtOffset(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}

function findMatchingDelim(code, openPos, openChar, closeChar) {
  let depth = 0;
  for (let i = openPos; i < code.length; i++) {
    if (code[i] === openChar) depth++;
    else if (code[i] === closeChar) { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// -------------------------------------------------------------------------------------------- shared context
// Built once per run so every analyzer reads the same diff sides and the same on-disk text.
function makeContext({ files, allFiles, guides, repoDir, inputDir }) {
  let list = Array.isArray(files) ? files : [];
  let all = Array.isArray(allFiles) ? allFiles : [];
  // A prepared review folder (scripts/review/review.mjs "prepare") can stand in for the arguments.
  if (!list.length && inputDir) {
    try {
      const idx = JSON.parse(fs.readFileSync(path.join(inputDir, 'files.json'), 'utf8'));
      list = idx.map((e) => ({ path: e.file, patch: fs.readFileSync(path.join(inputDir, e.patch), 'utf8'), added: e.added, removed: e.removed }));
    } catch { /* no prepared files */ }
  }
  if (!all.length && inputDir) {
    try { all = fs.readFileSync(path.join(inputDir, 'all-files.txt'), 'utf8').split('\n').map((l) => l.split('\t')[2]).filter(Boolean); } catch { /* none */ }
  }

  const normFiles = list.map((f) => ({ ...f, path: norm(f.path) })).filter((f) => f.path);
  const allPaths = [...new Set(all.map(norm).filter(Boolean))].sort();
  const allSet = new Set(allPaths);

  const addedCache = new Map();
  const removedCache = new Map();
  const textCache = new Map();
  const newSideCache = new Map();
  const beforeCache = new Map();
  const dropped = [];
  const drop = (o) => dropped.push({
    path: o.path,
    line: Number(o.line) || 0,
    title: o.title,
    ruleId: o.ruleId,
    verdict: 'filtered',
    reason: /^No change:/i.test(String(o.reason || '')) ? String(o.reason) : `No change: ${o.reason}`,
  });

  const addedOf = (f) => {
    if (!addedCache.has(f.path)) addedCache.set(f.path, parseAddedLines(f.patch));
    return addedCache.get(f.path);
  };
  const removedOf = (f) => {
    if (!removedCache.has(f.path)) removedCache.set(f.path, parseRemovedLines(f.patch));
    return removedCache.get(f.path);
  };
  const textOf = (p) => {
    if (!textCache.has(p)) textCache.set(p, readText(path.join(repoDir, p)));
    return textCache.get(p);
  };
  // The new file as it stands after the change: from disk when checked out, else reconstructed from the patch's
  // added + context lines (so a brand-new file still has analyzable text).
  const newSideOf = (f) => {
    if (!newSideCache.has(f.path)) {
      const disk = textOf(f.path);
      if (disk !== null) newSideCache.set(f.path, disk);
      else newSideCache.set(f.path, hunkLines(f.patch).filter((l) => l.sign !== '-').map((l) => l.text).join('\n'));
    }
    return newSideCache.get(f.path);
  };
  const newLinesOf = (f) => {
    const disk = textOf(f.path);
    if (disk !== null) return disk.split(/\r?\n/);
    const arr = [];
    for (const l of hunkLines(f.patch)) if (l.sign !== '-') arr[l.newLine - 1] = l.text;
    return arr;
  };
  // The base version of a changed file before this PR, or null when the file is brand-new in the PR.
  // Used by test-integrity so skips/removals only count against tests that already existed before.
  const beforeOf = (f) => {
    if (beforeCache.has(f.path)) return beforeCache.get(f.path);
    let val = null;
    if (typeof f.before === 'string') {
      val = f.before === '' && isNewFilePatch(f.patch) ? null : f.before;
    } else if (f.before === null || isNewFilePatch(f.patch)) {
      val = null;
    } else {
      const fromInput = inputDir ? readText(path.join(inputDir, 'before', f.path)) : null;
      if (fromInput !== null) {
        val = fromInput;
      } else {
        const disk = textOf(f.path);
        const blocks = changeBlocks(f.patch);
        const now = disk !== null ? disk.split(/\r?\n/) : null;
        const diskMatches = now && blocks.every((b) => b.added.every((x) => (now[x.line - 1] ?? '').trimEnd() === x.text.trimEnd()));
        if (diskMatches) {
          const before = [...now];
          for (const b of [...blocks].reverse()) before.splice(Math.max(0, b.at - 1), b.added.length, ...b.removed.map((x) => x.text));
          val = before.join('\n');
        } else {
          const patchBase = baseLinesFromPatch(f.patch);
          val = patchBase.length || /^--- a\//m.test(String(f.patch || '')) ? patchBase.join('\n') : null;
        }
      }
    }
    beforeCache.set(f.path, val);
    return val;
  };

  // A changed file's own change. An English guide an earlier review read isn't in files any more; its change is in guides.
  const patchOf = (p) => (normFiles.find((f) => f.path === p) || (Array.isArray(guides) ? guides : []).find((f) => norm(f) === p))?.patch || '';

  return { files: normFiles, allPaths, allSet, repoDir, inputDir, addedOf, removedOf, textOf, newSideOf, newLinesOf, beforeOf, patchOf, dropped, drop };
}

// -------------------------------------------------------------------------------------------- a. syntax-check
function syntaxCheck(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (!JS_EXT.test(f.path)) continue;
    const abs = path.join(ctx.repoDir, f.path);
    if (!isFile(abs)) continue; // deleted in this PR, or not checked out
    try {
      execFileSync(process.execPath, ['--check', abs], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
    } catch (e) {
      const stderr = String(e.stderr || e.stdout || e.message || '');
      const first = (stderr.split(/\r?\n/)[0] || '').trim();
      const m = /:(\d+)\s*$/.exec(first) || /:(\d+)\s*(?:\r?\n|$)/.exec(stderr);
      const msg = (/SyntaxError:\s*(.+)/.exec(stderr)?.[1] || 'file does not parse').trim().slice(0, 160);
      out.push(finding({
        path: f.path, line: m ? Number(m[1]) : 0, severity: 'high', subject: 'bugs', confidence: 'certain', ruleId: 'syntax-check',
        title: `Syntax error: ${msg}`,
        why: `\`node --check\` failed on ${f.path}. ${stderr.trim().slice(0, 400)}`,
      }));
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------- b. rules-ci-watch
const RULES_PATH = (p) => p === 'CLAUDE.md' || p === 'REVIEW.md' || p.startsWith('.claude/') || p.startsWith('.github/workflows/') || p.startsWith('.github/ISSUE_TEMPLATE/');
const isWorkflow = (p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p);
// A removed line that looks like a safeguard being taken away (REVIEW.md Rule 1: "no safeguard was loosened").
const SAFEGUARD = /\b(never|must|only|required|approv\w*|confirm\w*|guard\w*|safeguard\w*)\b|--check|--test\b|node --test|ci-checks|\bpermissions\b|contents:\s*read|fail-fast|timeout-minutes|continue-on-error:\s*false/i;
const PINNED_USES = /^\s*(?:-\s*)?uses:\s*[\w.-]+\/[\w.-]+@[0-9a-f]{40}\s+#\s*v\d+(?:\.\d+){0,2}(?:[-+][\w.-]+)?\s*$/;
const DANGEROUS_EXPR = /\$\{\{\s*github\.event\.(?:issue|pull_request|comment|review)\.(?:title|body)\s*\}\}|\$\{\{\s*github\.head_ref\s*\}\}/;

// Which lines of a workflow sit inside a "run:" script (unsafe for expressions) vs an "env:" block (the safe pattern).
// A light YAML scan: block scalars (run: | / >) own every more-indented line until a sibling key dedents.
function yamlRunContext(lines) {
  const run = new Set();
  const env = new Set();
  let mode = null;
  let base = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] || '';
    const indent = (/^\s*/.exec(line)[0]).length;
    const trimmed = line.trim();
    if (mode && trimmed && indent <= base) mode = null;
    const runM = /^(\s*)(?:-\s*)?run:\s*(.*)$/.exec(line);
    const envM = /^(\s*)(?:-\s*)?env:\s*$/.exec(line);
    if (runM) {
      run.add(i + 1);
      mode = /^[|>]/.test(runM[2].trim()) ? 'run' : null;
      base = runM[1].length;
      continue;
    }
    if (envM) { env.add(i + 1); mode = 'env'; base = envM[1].length; continue; }
    if (mode === 'run' && indent > base) run.add(i + 1);
    else if (mode === 'env' && indent > base) env.add(i + 1);
  }
  return { run, env };
}

function rulesCiWatch(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (!RULES_PATH(f.path)) continue;
    const added = ctx.addedOf(f);
    const removed = ctx.removedOf(f);
    const loosened = removed.some((l) => SAFEGUARD.test(l.text)) || added.some((l) => /continue-on-error:\s*true|permissions:\s*write-all/.test(l.text));
    out.push(finding({
      path: f.path, line: 0, severity: loosened ? 'high' : 'low', subject: 'rules', confidence: 'certain', ruleId: 'rules-ci-watch',
      title: loosened ? `Review/CI safeguard may be loosened: ${f.path}` : `Review/CI file changed: ${f.path}`,
      why: `REVIEW.md Rule 1: ${f.path} changed (+${added.length}/-${removed.length}). A maintainer must confirm no safeguard was loosened${loosened ? '; a removed line looks like a safeguard (a check, a permission, or a "never/must/only" rule)' : ''}.`,
    }));
    if (!isWorkflow(f.path)) continue;

    const lines = ctx.newLinesOf(f);
    const fullText = lines.map((l) => l || '').join('\n');

    // Unpinned actions: only ones this PR adds (REVIEW.md "don't flag problems already there"). Local ./ and docker://
    // actions cannot be SHA-pinned, so they are not flagged.
    for (const l of added) {
      if (!/^\s*(?:-\s*)?uses:/.test(l.text)) continue;
      if (/uses:\s*(\.\/|docker:\/\/)/.test(l.text)) continue;
      if (PINNED_USES.test(l.text)) continue;
      out.push(finding({
        path: f.path, line: l.line, severity: 'high', subject: 'rules', confidence: 'certain', ruleId: 'rules-ci-watch',
        title: 'Unpinned GitHub Action',
        why: `Added \`${l.text.trim()}\` is not pinned to a 40-character commit SHA with a version comment (uses: owner/repo@<sha> # vX.Y.Z). A mutable tag can be repointed at malicious code.`,
      }));
    }

    // pull_request_target + a checkout of the PR head runs untrusted code with the base repo's token.
    const hasTarget = lines.some((l) => /\bpull_request_target\b/.test(l || ''));
    const hasCheckout = lines.some((l) => /uses:\s*actions\/checkout@/.test(l || ''));
    const headRef = /github\.event\.pull_request\.head|refs\/pull\/|pull\/\$\{\{/.test(fullText);
    if (hasTarget && hasCheckout && headRef) {
      const anchor = added.find((l) => /pull_request_target|actions\/checkout|github\.event\.pull_request\.head|refs\/pull\//.test(l.text));
      if (anchor) {
        out.push(finding({
          path: f.path, line: anchor.line, severity: 'high', subject: 'safety', confidence: 'certain', ruleId: 'rules-ci-watch',
          title: 'pull_request_target checks out the PR head',
          why: 'This workflow runs on pull_request_target and checks out the pull request head (github.event.pull_request.head / a pull/ ref). That executes untrusted fork code with the base repository\'s token and secrets. Use pull_request, or checkout the base and never run the head\'s code.',
        }));
      }
    }

    // Script injection: an attacker-controlled expression interpolated straight into a run: script.
    const { run, env } = yamlRunContext(lines);
    for (const l of added) {
      if (!DANGEROUS_EXPR.test(l.text)) continue;
      if (env.has(l.line) && !run.has(l.line)) continue; // safely passed through env:
      if (!run.has(l.line)) continue; // only run: interpolation is the injection
      out.push(finding({
        path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'certain', ruleId: 'rules-ci-watch',
        title: 'GitHub Actions script injection',
        why: `Added run: line interpolates \`${(DANGEROUS_EXPR.exec(l.text) || [''])[0]}\` directly into the shell. A crafted title/body/branch can inject commands. Pass it through an env: variable and reference "$VAR" instead.`,
      }));
    }

    // Broad permissions.
    for (const l of added) {
      if (/permissions:\s*write-all\b/.test(l.text)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'rules-ci-watch',
          title: 'permissions: write-all',
          why: 'write-all grants every scope to the token. Grant only the scopes the job needs (least privilege).',
        }));
      } else if (/(^|[\s{,])contents:\s*write\b/.test(l.text) && !/#/.test(l.text)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'rules-ci-watch',
          title: 'contents: write without justification',
          why: 'Added contents: write lets the job push to the repository. Keep contents: read unless a release/publish step truly needs write, and say why in a comment on the line.',
        }));
      }
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------- c. i18n-docs-parity
const UI_ASSIGN = /\.(?:textContent|innerText)\s*=\s*(['"`])([^'"`]*?)\1/g;
const UI_CALL = /\b(?:alert|toast)\(\s*(['"`])([^'"`]*?)\1/g;
const twoEnglishWords = (s) => /\s/.test(s) && (s.match(/[A-Za-z]{2,}/g) || []).length >= 2 && !/^https?:\/\//.test(s.trim());

// English as the translations see it: capitals, spaces, the shape of a quote and British or American spelling don't count.
// Chinese, Japanese and Korean have no capitals, and no other language follows the English spelling.
const AMERICAN = [
  [/(armo|behavio|cando|clamo|colo|demeano|endeavo|favo|flavo|harbo|hono|humo|labo|neighbo|odo|parlo|rigo|rumo|savio|savo|splendo|tumo|valo|vapo|vigo)ur/g, '$1r'],
  [/\b(\w*(?:cent|fib|lit|met|theat|calib|meag|somb|spect|lust))re(s?)\b/g, '$1er$2'],
  [/\b(\w*(?:cent|calib))red\b/g, '$1ered'],
  [/(defen|offen|licen|preten)ce/g, '$1se'],
  [/\bpractic(e[sd]?|ing)\b/g, 'practis$1'],
  [/\b(\w{3,}?)is(e[sdr]?|ers|ing|ations?|able)\b/g, '$1iz$2'],
  [/\b(\w*(?:anal|paral|catal))ys(e[sdr]?|ers|ing)\b/g, '$1yz$2'],
  [/\b(\w*(?:cancel|travel|label|model|signal|channel|level|dial|fuel|tunnel|total|marvel|jewel|counsel|initial|equal|panel|quarrel|spiral|funnel|marshal|parcel))l(ed|er|ers|ing|ings|ous|able|ations?)\b/g, '$1$2'],
  [/\b(fulfil|enrol|instil|distil)(s|ments?)?\b/g, '$1l$2'],
  [/\b(ski|wi)lful/g, '$1llful'],
  [/\binstalment/g, 'installment'],
  [/\b(catalog|dialog|analog|monolog|prolog|epilog)ue(s?)\b/g, '$1$2'],
  [/\bprogramme(s?)\b/g, 'program$1'],
  [/\bgrey/g, 'gray'],
  [/\b(judg|acknowledg)ement/g, '$1ment'],
  [/\bageing\b/g, 'aging'],
  [/\bartefact/g, 'artifact'],
  [/\baluminium\b/g, 'aluminum'],
  [/\bsceptic/g, 'skeptic'],
  [/\bmould/g, 'mold'],
  [/\bcos(y|ier|iest)\b/g, 'coz$1'],
  [/\bmanoeuvre/g, 'maneuver'],
  [/\b(to|after|back|for|up|down)wards\b/g, '$1ward'],
  [/\bwhilst\b/g, 'while'],
  [/\bamongst\b/g, 'among'],
  [/\blearnt\b/g, 'learned'],
  [/\bspelt\b/g, 'spelled'],
];
// Inline code and where a link goes are the same in every language (docs.test.mjs), so a change there always counts.
const GUIDE_CODE = /(`+[^`]+`+|\]\([^)\s]+\)|\b(?:href|src|id)="[^"]*")/;
const toTranslate = (text) => text.split(GUIDE_CODE).map((part, i) => {
  if (i % 2) return part;
  const plain = part.toLowerCase().replace(/[\u2018\u2019\u201a\u201b\u02bc\u00b4\u201c\u201d\u201e\u201f\u00ab\u00bb"]/g, "'");
  return AMERICAN.reduce((s, [from, to]) => s.replace(from, to), plain).replace(/\s+/g, '');
}).join('\n');

// The lines of a Markdown file that are in a code block (its fences too), which is the same in every language as well.
function fencedLines(lines) {
  const out = new Set(); let open = false;
  lines.forEach((l, i) => { const fence = /^\s*```/.test(l || ''); if (open || fence) out.add(i + 1); if (fence) open = !open; });
  return out;
}

// Has an English guide changed in a way the other languages have to follow? null when it hasn't, else how to say where.
function guideChange(ctx, p) {
  const patch = ctx.patchOf(p);
  const fenced = fencedLines(ctx.newLinesOf({ path: p, patch }));
  const blocks = changeBlocks(patch);
  for (const b of blocks) {
    const read = fenced.has(b.at) ? (s) => s.trimEnd() : toTranslate;
    const all = (ls) => read(ls.map((l) => l.text).join('\n'));
    if (all(b.removed) === all(b.added)) continue;
    const others = (ls) => new Set(ls.map((l) => read(l.text)));
    const [was, now] = [others(b.removed), others(b.added)];
    const added = b.added.find((l) => l.text.trim() && !was.has(read(l.text)));
    const l = added || b.removed.find((x) => x.text.trim() && !now.has(read(x.text))) || b.added[0] || b.removed[0];
    const text = l.text.trim().replace(/``+/g, '`');
    return ` See line ${l.line}${b.added.includes(l) ? '' : ' of the old version, now gone'}: \`\` ${text.length > 160 ? `${text.slice(0, 160)}...` : text} \`\``;
  }
  // (a guide that was renamed, or whose change isn't known here, has no lines to compare)
  return blocks.length && !/^(?:rename|copy) from /m.test(patch) ? null : '';
}

function i18nDocsParity(ctx) {
  const out = [];
  const { allSet, allPaths } = ctx;

  if (allSet.has('README.md')) {
    const missing = OTHER_LANGS.filter((c) => !allSet.has(`README.${c}.md`));
    const where = missing.length ? guideChange(ctx, 'README.md') : null;
    if (where !== null) out.push(finding({
      path: 'README.md', line: 0, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'i18n-docs-parity',
      title: 'README.md changed without all translations',
      why: `REVIEW.md Rule 2: README.md changed but ${missing.map((c) => `README.${c}.md`).join(', ')} ${missing.length === 1 ? 'was' : 'were'} not changed in this pull request. Change every language together.${where}`,
    }));
  }

  for (const p of allPaths) {
    const m = /^docs\/en\/(.+\.md)$/.exec(p);
    if (!m) continue;
    const missing = OTHER_LANGS.filter((c) => !allSet.has(`docs/${c}/${m[1]}`));
    const where = missing.length ? guideChange(ctx, p) : null;
    if (where !== null) out.push(finding({
      path: p, line: 0, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'i18n-docs-parity',
      title: `docs/en/${m[1]} changed without all translations`,
      why: `REVIEW.md Rule 2: ${p} changed but ${missing.map((c) => `docs/${c}/${m[1]}`).join(', ')} ${missing.length === 1 ? 'was' : 'were'} not changed. Change every language together.${where}`,
    }));
  }

  if (allSet.has('scripts/i18n/en.txt')) {
    const missing = OTHER_LANGS.filter((c) => !allSet.has(`scripts/i18n/${c}.txt`));
    if (missing.length) out.push(finding({
      path: 'scripts/i18n/en.txt', line: 0, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'i18n-docs-parity',
      title: 'en.txt changed without all nine languages',
      why: `REVIEW.md Rule 2: scripts/i18n/en.txt changed but ${missing.map((c) => `scripts/i18n/${c}.txt`).join(', ')} ${missing.length === 1 ? 'was' : 'were'} not changed. Add the same number to every language.`,
    }));
  }

  // The packs must still build: run the repo's own check when any language file moved.
  const buildAbs = path.join(ctx.repoDir, 'scripts/i18n/build.mjs');
  const txtChanged = allPaths.some((p) => /^scripts\/i18n\/[^/]+\.txt$/.test(p));
  if (txtChanged && isFile(buildAbs)) {
    try {
      execFileSync(process.execPath, [buildAbs, '--check'], { cwd: ctx.repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    } catch (e) {
      const msg = String(e.stderr || e.stdout || e.message || '').trim();
      const at = allPaths.find((p) => /^scripts\/i18n\/[^/]+\.txt$/.test(p)) || 'scripts/i18n/en.txt';
      out.push(finding({
        path: at, line: 0, severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'i18n-docs-parity',
        title: 'Translation packs fail build --check',
        why: `\`node scripts/i18n/build.mjs --check\` failed: ${msg.slice(-400)}`,
      }));
    }
  }

  // Hardcoded English UI strings in the app's own code (not the model-facing scripts, not tests, not comments).
  for (const f of ctx.files) {
    if (!/^(public|electron)\//.test(f.path)) continue;
    if (f.path.startsWith('scripts/comedy-agent/') || isTest(f.path) || isFixture(f.path)) continue;
    for (const l of ctx.addedOf(f)) {
      if (isComment(l.text)) continue;
      for (const re of [UI_ASSIGN, UI_CALL]) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(l.text))) {
          if (!twoEnglishWords(m[2])) continue;
          out.push(finding({
            path: f.path, line: l.line, severity: 'low', subject: 'rules', confidence: 'heuristic', ruleId: 'i18n-docs-parity',
            title: 'Hardcoded English UI string',
            why: `Added line sets a user-visible string directly ("${m[2].slice(0, 80)}"). REVIEW.md Rule 2: on-screen text goes through scripts/i18n (t(...)/tr(...)) so all ten languages show it.`,
          }));
        }
      }
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------- d. os-parity
const OS_COVER = {
  win: /\bwin32\b|\bpowershell\b|\bcmd\.exe\b|\bnetsh\b|\breg\.exe\b/i,
  mac: /\bdarwin\b|\bosascript\b/i,
  linux: /\blinux\b|\bxdg-open\b|\bpkexec\b/i,
};
const OS_OF_BIN = { powershell: 'win', 'cmd.exe': 'win', netsh: 'win', 'reg.exe': 'win', osascript: 'mac', 'xdg-open': 'linux', pkexec: 'linux' };
const OS_NAME = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

function osParity(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (!JS_EXT.test(f.path) || isTest(f.path) || isFixture(f.path) || f.path.startsWith('scripts/checks/')) continue;
    if (/(^|\/)(?:windows|macos|darwin|linux)\.(?:js|mjs|cjs)$/.test(f.path)) continue;
    const added = ctx.addedOf(f);
    const signaled = new Map(); // os -> first added line that signals it
    for (const l of added) {
      if (isComment(l.text)) continue;
      let m;
      const plat = /process\.platform\s*===?\s*['"](win32|darwin|linux)['"]/g;
      while ((m = plat.exec(l.text))) {
        const os = m[1] === 'win32' ? 'win' : m[1] === 'darwin' ? 'mac' : 'linux';
        if (!signaled.has(os)) signaled.set(os, l.line);
      }
      const bin = /\b(powershell|cmd\.exe|osascript|xdg-open|pkexec|netsh|reg\.exe)\b/ig;
      while ((m = bin.exec(l.text))) {
        const os = OS_OF_BIN[m[1].toLowerCase()];
        if (os && !signaled.has(os)) signaled.set(os, l.line);
      }
    }
    if (!signaled.size) continue;
    const combined = `${ctx.newSideOf(f)}\n${added.map((l) => l.text).join('\n')}`;
    const covered = { win: OS_COVER.win.test(combined), mac: OS_COVER.mac.test(combined), linux: OS_COVER.linux.test(combined) };
    const missing = new Set();
    for (const os of signaled.keys()) for (const other of ['win', 'mac', 'linux']) if (other !== os && !covered[other]) missing.add(other);
    if (!missing.size) continue;
    const firstLine = Math.min(...signaled.values());
    const sigNames = [...signaled.keys()].map((o) => OS_NAME[o]).sort();
    const missNames = [...missing].map((o) => OS_NAME[o]).sort();
    out.push(finding({
      path: f.path, line: firstLine, severity: 'medium', subject: 'fit', confidence: 'heuristic', ruleId: 'os-parity',
      title: `One-OS change without the other OSes (${sigNames.join(', ')})`,
      why: `REVIEW.md Rule 3: added code is specific to ${sigNames.join(', ')} but the file and diff show no handling for ${missNames.join(', ')}. Add the closest equivalent on the other systems where the feature can exist.`,
    }));
  }

  // The three installers move together.
  const installers = ['windows', 'macos', 'linux'].filter((os) => ctx.allSet.has(`scripts/installer/${os}.mjs`));
  if (installers.length && installers.length < 3) {
    const missing = ['windows', 'macos', 'linux'].filter((os) => !installers.includes(os));
    out.push(finding({
      path: `scripts/installer/${installers[0]}.mjs`, line: 0, severity: 'low', subject: 'fit', confidence: 'heuristic', ruleId: 'os-parity',
      title: 'Installer changed without its siblings',
      why: `REVIEW.md Rule 3: scripts/installer/${installers.join('.mjs, ')}.mjs changed but ${missing.map((m) => `${m}.mjs`).join(', ')} did not. Keep the Windows, macOS and Linux installers in step.`,
    }));
  }
  return out;
}

// -------------------------------------------------------------------------------------------- e. test-integrity
// Strip quoted spans so a fixture string like "'.skip('" or a regex-as-data does not read as a real skipped test.
const stripStrings = (s) => s.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
const SKIP_PATTERNS = [
  [/\.skip\s*\(/, '.skip('],
  [/\.only\s*\(/, '.only('],
  [/\bxit\s*\(/, 'xit('],
  [/\bxdescribe\s*\(/, 'xdescribe('],
  [/\{\s*skip\s*:\s*true/, '{ skip: true }'],
  [/\{\s*todo\s*:\s*true/, '{ todo: true }'],
  [/\bif\s*\(\s*false\s*\)/, 'if (false)'],
];
const isRuntimeSource = (p) => {
  if (isTest(p) || isFixture(p)) return false;
  if (/^public\/(i18n|vendor)\//.test(p) || /(^|\/)package-lock\.json$/.test(p)) return false;
  if (!/\.(js|mjs|cjs|html|css)$/.test(p)) return false;
  if (p.startsWith('lib/') || p === 'server.js' || p === 'cli.js' || p.startsWith('electron/') || p.startsWith('public/')) return true;
  if (p.startsWith('scripts/') && !p.startsWith('scripts/checks/') && !p.startsWith('scripts/i18n/') && !p.startsWith('scripts/comedy-agent/ui/')) return true;
  return false;
};

// Extract named test/it/describe blocks from JS source: name, line span, skip/only modifier, and assertion count.
// Uses maskJs so strings and comments never masquerade as tests or assertions.
export function extractTestBlocks(text) {
  if (!text) return [];
  const { code, strings } = maskJs(text);
  const totalLines = code.split('\n').length;
  const blocks = [];
  const re = /(?:^|[^\w$.])(test|it|describe|xit|xtest|xdescribe|fit|fdescribe)(?:\s*\.\s*(skip|only|todo))?\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    const fn = m[1];
    const mod = m[2] || (/^x/.test(fn) ? 'skip' : /^f/.test(fn) ? 'only' : '');
    const openPos = m.index + m[0].length - 1;
    let p = openPos + 1;
    while (p < code.length && /\s/.test(code[p])) p++;
    if (!strings.has(p)) continue;
    const name = strings.get(p).trim();
    if (!name) continue;
    const closePos = findMatchingDelim(code, openPos, '(', ')');
    const startLine = lineAtOffset(code, openPos);
    const endLine = closePos >= 0 ? lineAtOffset(code, closePos) : totalLines;
    const body = code.slice(openPos, closePos >= 0 ? closePos + 1 : code.length);
    const asserts = (body.match(/\bassert(?:\.\w+)?\s*\(|\bexpect\s*\(/g) || []).length;
    blocks.push({ name, startLine, endLine, modifier: mod, asserts });
  }
  return blocks;
}

function testIntegrity(ctx) {
  const out = [];
  const testFiles = ctx.files.filter((f) => isTest(f.path));

  // Scan base and new test blocks across all changed test files first so moved tests (and tests moved-then-skipped)
  // are recognized across file boundaries.
  const perFile = new Map();
  const allBaseTests = new Map(); // name -> Set<path>
  const addedAcrossPr = new Map(); // name -> [{ path, asserts }]
  for (const f of testFiles) {
    const beforeText = ctx.beforeOf(f);
    const newText = ctx.newSideOf(f);
    const baseBlocks = beforeText !== null ? extractTestBlocks(beforeText) : [];
    const newBlocks = extractTestBlocks(newText);
    const baseNames = new Set(baseBlocks.map((b) => b.name));
    const newNames = new Set(newBlocks.map((b) => b.name));
    perFile.set(f.path, { f, beforeText, newText, baseBlocks, newBlocks, baseNames, newNames });
    for (const b of baseBlocks) {
      if (!allBaseTests.has(b.name)) allBaseTests.set(b.name, new Set());
      allBaseTests.get(b.name).add(f.path);
    }
    for (const b of newBlocks) {
      if (!baseNames.has(b.name)) {
        if (!addedAcrossPr.has(b.name)) addedAcrossPr.set(b.name, []);
        addedAcrossPr.get(b.name).push({ path: f.path, asserts: b.asserts });
      }
    }
  }

  for (const f of testFiles) {
    const info = perFile.get(f.path);
    const added = ctx.addedOf(f);
    const removed = ctx.removedOf(f);
    const blocks = changeBlocks(f.patch);
    const isNewFile = info.beforeText === null;
    const enclosingOf = (line) => {
      const hits = info.newBlocks.filter((b) => b.startLine <= line && line <= b.endLine);
      if (!hits.length) return null;
      return hits.sort((a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine))[0];
    };

    for (const l of added) {
      if (isComment(l.text)) continue;
      const code = stripStrings(l.text);
      for (const [re, label] of SKIP_PATTERNS) {
        if (!re.test(code)) continue;
        const enc = enclosingOf(l.line);
        // .only() in a file with existing tests isolates one test and skips every existing test in the file.
        if (label === '.only(') {
          if (info.baseBlocks.length === 0 && !isNewFile && info.beforeText && !/\b(?:test|it|describe)\s*\(/.test(info.beforeText)) {
            ctx.drop({ path: f.path, line: l.line, title: `Test skipped or focused (${label})`, ruleId: 'test-integrity', reason: `No change: \`${f.path}\` had no existing tests in the base version, so \`${label}\` on line ${l.line} does not skip any existing test.` });
            break;
          }
          if (isNewFile) {
            ctx.drop({ path: f.path, line: l.line, title: `Test skipped or focused (${label})`, ruleId: 'test-integrity', reason: `No change: \`${f.path}\` is a new test file (not in the base version), so \`${label}\` on line ${l.line} does not skip an existing test.` });
            break;
          }
        } else if (isNewFile) {
          // A brand-new test file can only skip an existing test if that test was moved in from another base test file.
          const movedFrom = enc && allBaseTests.has(enc.name);
          if (!movedFrom) {
            ctx.drop({ path: f.path, line: l.line, title: `Test skipped or focused (${label})`, ruleId: 'test-integrity', reason: `No change: \`${f.path}\` is a new test file (not in the base version), so \`${label}\` on line ${l.line} does not skip an existing test.` });
            break;
          }
        } else if (enc) {
          const existedBefore = info.baseNames.has(enc.name) || allBaseTests.has(enc.name);
          // Catch renaming an existing test AND skipping it in the same change block.
          const blk = blocks.find((b) => b.added.some((x) => x.line === l.line));
          const replacedBaseTest = blk && blk.removed.some((r) => {
            const remBlocks = extractTestBlocks(r.text);
            return remBlocks.some((rb) => info.baseNames.has(rb.name) && !info.newNames.has(rb.name));
          });
          if (!existedBefore && !replacedBaseTest) {
            ctx.drop({ path: f.path, line: l.line, title: `Test skipped or focused (${label})`, ruleId: 'test-integrity', reason: `No change: test \`${enc.name}\` in \`${f.path}\` is new (not in the base version), so \`${label}\` on line ${l.line} does not skip an existing test.` });
            break;
          }
        }
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'rules', confidence: 'certain', ruleId: 'test-integrity',
          title: `Test skipped or focused (${label})`,
          why: `REVIEW.md Rule 4 / CLAUDE.md: existing tests only grow. Added \`${l.text.trim().slice(0, 120)}\` skips or isolates a test instead of fixing it. Never change, skip or delete a test to make something pass.`,
        }));
        break; // one finding per line is enough
      }
    }

    const isTestOrAssert = (l) => /\btest\s*\(|\bassert\./.test(l.text);
    const removedTestLines = removed.filter(isTestOrAssert);
    const gone = removedTestLines.length;
    const back = added.filter(isTestOrAssert).length;
    // Check whether removed named tests actually moved intact to another test file in this PR.
    const removedBaseBlocks = info.baseBlocks.filter((b) => !info.newNames.has(b.name));
    const movedBlocks = [];
    const deletedBlocks = [];
    for (const b of removedBaseBlocks) {
      const dests = (addedAcrossPr.get(b.name) || []).filter((d) => d.path !== f.path && d.asserts >= b.asserts);
      if (dests.length) movedBlocks.push({ ...b, movedTo: dests[0].path });
      else deletedBlocks.push(b);
    }
    const movedLineCount = movedBlocks.length
      ? removedTestLines.filter((l) => movedBlocks.some((b) => l.line >= b.startLine && l.line <= b.endLine)).length
      : 0;
    const unreplaced = gone - movedLineCount;
    if (deletedBlocks.length > 0 || (unreplaced > 0 && back < unreplaced)) {
      const named = deletedBlocks.length ? ` Removed base test(s): ${deletedBlocks.slice(0, 4).map((b) => `\`${b.name}\``).join(', ')}.` : '';
      out.push(finding({
        path: f.path, line: 0, severity: 'medium', subject: 'rules', confidence: 'heuristic', ruleId: 'test-integrity',
        title: 'Tests/assertions removed without replacement',
        why: `REVIEW.md Rule 4: ${unreplaced > 0 ? unreplaced : gone} test(/assert. line(s) removed but only ${back} added.${named} Existing tests only grow; confirm nothing was loosened or deleted to make the change pass.`,
      }));
    } else if (movedBlocks.length > 0 && gone > 0 && back < gone) {
      const dests = [...new Set(movedBlocks.map((b) => `\`${b.movedTo}\``))].join(', ');
      ctx.drop({
        path: f.path, line: 0, title: 'Tests/assertions removed without replacement', ruleId: 'test-integrity',
        reason: `No change: test(s) ${movedBlocks.map((b) => `\`${b.name}\``).join(', ')} in \`${f.path}\` were moved to ${dests} with their assertions intact, not removed.`,
      });
    }
  }

  const sourcePaths = ctx.allPaths.filter(isRuntimeSource);
  const hasTest = ctx.allPaths.some((p) => /\.test\./.test(p));
  if (sourcePaths.length && !hasTest) {
    out.push(finding({
      path: sourcePaths[0], line: 0, severity: 'low', subject: 'rules', confidence: 'heuristic', ruleId: 'test-integrity',
      title: 'Runtime change without a test',
      why: `REVIEW.md Rule 4: runtime source changed (${sourcePaths.length} file(s), e.g. ${sourcePaths[0]}) but no *.test.* file is in this pull request. Add a test for the new path or fix when one is practical.`,
    }));
  }
  return out;
}

// -------------------------------------------------------------------------------------------- f. security-static
const SECRET_PATTERNS = [
  [/sk-[A-Za-z0-9]{20,}/, 'OpenAI-style secret key (sk-)'],
  [/ghp_[A-Za-z0-9]{20,}/, 'GitHub personal access token (ghp_)'],
  [/gho_[A-Za-z0-9]{20,}/, 'GitHub OAuth token (gho_)'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'GitHub fine-grained PAT (github_pat_)'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key id (AKIA)'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key block'],
];
// Lines that set HTML, for one file: is there something to say about line l? Not when every value in it is escaped, and not
// when only the text inside its strings changed (what it puts in was already so). See htmlvalues.mjs.
function htmlLines(ctx, f) {
  let now = null; let before = null; let look = null; let blocks = null;
  const from = (lines, line) => { const rest = lines.slice(line - 1, line + 300); const gap = rest.findIndex((x) => x === undefined); return (gap < 0 ? rest : rest.slice(0, gap)).join('\n'); };
  const judge = (l) => {
    if (!now) {
      now = Array.from(ctx.newLinesOf(f)); look = functionsIn(ctx.newSideOf(f)); blocks = changeBlocks(f.patch);
      before = [...now]; // the old file: the new one with each change taken back, from the end
      for (const b of [...blocks].reverse()) before.splice(Math.max(0, b.at - 1), b.added.length, ...b.removed.map((x) => x.text));
    }
    // (the file on disk isn't the one the diff is about: the line alone has to do)
    const same = (now[l.line - 1] ?? '').trimEnd() === l.text.trimEnd();
    const src = same ? from(now, l.line) : l.text;
    if (htmlIsEscaped(src, look)) return false;
    const block = same ? blocks.find((b) => b.added.some((x) => x.line === l.line)) : null;
    return !block?.removed.some((r) => onlyTextChanged(from(before, r.line), src));
  };
  return (l) => { try { return judge(l); } catch { return true; } }; // can't be read: reported, and the other checks go on
}
const hasInterpolation = (t) => /\$\{/.test(t) || /['"`]\s*\+|\+\s*['"`]/.test(t);

function securityStatic(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (isTest(f.path) || isFixture(f.path)) continue;
    const unescaped = htmlLines(ctx, f);
    for (const l of ctx.addedOf(f)) {
      if (isComment(l.text)) continue;
      const t = l.text;

      const code = stripStrings(t);
      if (/\.listen\s*\([^)]*['"](?:0\.0\.0\.0|::)['"]/.test(t)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'certain', ruleId: 'security-static',
          title: 'Server bound to all interfaces',
          why: 'REVIEW.md Rule 5: .listen() binds 0.0.0.0/::, making the local server reachable from other machines and sites. Bind 127.0.0.1 (or ::1) unless exposure is the explicit, approved goal.',
        }));
      }
      for (const [re, label] of [[/\bnodeIntegration\s*:\s*true\b/, 'nodeIntegration: true'], [/\bcontextIsolation\s*:\s*false\b/, 'contextIsolation: false'], [/\bwebSecurity\s*:\s*false\b/, 'webSecurity: false']]) {
        if (re.test(code)) out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'certain', ruleId: 'security-static',
          title: `Unsafe Electron webPreferences (${label})`,
          why: `REVIEW.md Rule 5: ${label} in webPreferences lets page content reach Node / bypass the same-origin policy. Keep nodeIntegration off, contextIsolation and webSecurity on.`,
        }));
      }
      for (const [re, label] of SECRET_PATTERNS) {
        if (re.test(t)) out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'certain', ruleId: 'security-static',
          title: `Hardcoded secret (${label})`,
          why: `REVIEW.md Rule 5: a ${label} appears in added code. Keys and tokens must never be written into the repository, exports, logs or the page. Load it from config/env at runtime and rotate the exposed value.`,
        }));
      }

      // Injection heuristics (a model should confirm intent). Ignore RegExp.prototype.exec (.exec()).
      if (((/(?<![.\w$])(?:exec|execSync)\s*\(/.test(code) || /\bchild_process\s*\.\s*(?:exec|execSync)\s*\(/.test(code)) || /\bshell\s*:\s*true\b/.test(code)) && hasInterpolation(t)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'heuristic', ruleId: 'security-static',
          title: 'Possible command injection',
          why: 'REVIEW.md Rule 5: a shell command is built with interpolation/concatenation. If any part comes from a user, file, page or tool result it can inject commands. Use execFile with an argument array, or validate/escape the input.',
        }));
      }
      if (/\beval\s*\(/.test(code) || /\bnew\s+Function\s*\(/.test(code)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'heuristic', ruleId: 'security-static',
          title: 'Dynamic code evaluation (eval / new Function)',
          why: 'REVIEW.md Rule 5: eval/new Function executes a string as code. If that string can be influenced by untrusted input it is remote code execution. Parse data instead of evaluating it.',
        }));
      }
      if ((/\.innerHTML\s*=/.test(code) || /\binsertAdjacentHTML\s*\(/.test(code)) && /\$\{/.test(t) && unescaped(l)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'safety', confidence: 'heuristic', ruleId: 'security-static',
          title: 'Possible DOM XSS',
          why: 'REVIEW.md Rule 5: HTML is built with interpolation and assigned via innerHTML/insertAdjacentHTML. Untrusted values become markup/script. Use textContent, or sanitize before inserting.',
        }));
      }
      if (/Access-Control-Allow-Origin['"]?\s*[:=,]\s*['"]\*/i.test(t)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'medium', subject: 'safety', confidence: 'heuristic', ruleId: 'security-static',
          title: 'CORS allows any origin',
          why: 'REVIEW.md Rule 5: Access-Control-Allow-Origin: * lets any site call this server from a visitor\'s browser. Restrict it to the app\'s own origin unless public access is intended.',
        }));
      }
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------- g. errors-and-cleanup
const CLEANUP = [
  [/\bsetInterval\s*\(/, 'setInterval', /\bclearInterval\b|\bunref\s*\(/],
  [/\bfs\.watch\s*\(|\bwatch\s*\(/, 'fs.watch', /\.close\s*\(|\bunref\s*\(/],
  [/\bspawn\s*\(/, 'spawn', /\.kill\s*\(|\bunref\s*\(/],
  [/\bcreateServer\s*\(/, 'createServer', /\.close\s*\(|\bunref\s*\(/],
];
const CLASSIC_BUGS = [
  [/===?\s*NaN|!==?\s*NaN/, 'comparison with NaN (always false; use Number.isNaN)'],
  [/typeof\s+\S+\s*===?\s*['"](?!undefined|boolean|number|string|symbol|bigint|object|function)[a-z]+['"]/, 'typeof compared to a string it can never return'],
  [/new\s+Promise\s*\(\s*async\b/, 'async Promise executor (swallows rejections; use an async function instead)'],
];

function errorsAndCleanup(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (isTest(f.path) || isFixture(f.path)) continue;
    const added = ctx.addedOf(f);
    const current = ctx.newSideOf(f);
    for (const l of added) {
      if (isComment(l.text)) continue;
      const t = l.text;

      if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(t) && !/\/\/|\/\*/.test(t)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'medium', subject: 'bugs', confidence: 'heuristic', ruleId: 'errors-and-cleanup',
          title: 'Empty catch swallows the error',
          why: 'REVIEW.md Rule 6: an empty catch hides a failure on a path that may matter. Handle it, log it, or rethrow; if ignoring is truly intended, say so in a comment inside the catch.',
        }));
      }

      for (const [trigger, label, cleanup] of CLEANUP) {
        if (!trigger.test(t)) continue;
        if (cleanup.test(current)) continue;
        out.push(finding({
          path: f.path, line: l.line, severity: 'medium', subject: 'fit', confidence: 'heuristic', ruleId: 'errors-and-cleanup',
          title: `${label} without cleanup`,
          why: `REVIEW.md Rule 6: added ${label} but the file shows no matching cleanup (clearInterval / .close() / .kill() / unref()). A process, watcher, timer or server left running on error, timeout or Stop leaks; clean it up.`,
        }));
      }

      for (const [re, label] of CLASSIC_BUGS) {
        if (!re.test(t)) continue;
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'bugs', confidence: 'certain', ruleId: 'errors-and-cleanup',
          title: `Likely bug: ${label}`,
          why: `Added \`${t.trim().slice(0, 120)}\` is ${label}. This never behaves as intended.`,
        }));
      }
    }
  }
  return out;
}

// -------------------------------------------------------------------------------------------- h. determinism
// Does the order of a list, Set, lookup map, allowlist or readdir result actually matter?
// Shared by the deterministic `determinism` analyzer (readdir/readdirSync) and review-engine.mjs (model "sort this
// list" / "keep alphabetical order" findings). Returns { irrelevant: boolean, reason: string }.
function countArrayElements(inner) {
  const s = inner.trim();
  if (!s) return 0;
  let depth = 0; let items = 1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      if (s.slice(i + 1).trim()) items++;
    } else if (depth === 0 && s.startsWith('...', i)) {
      return 2; // spread can hold many items
    }
  }
  return items;
}

// Extract the body of a `for (...)` or `.forEach(...)` loop starting at `{` (or single statement up to `;` / newline).
function loopBodyAt(code, pos) {
  let p = pos;
  while (p < code.length && /\s/.test(code[p])) p++;
  if (code[p] === '{') {
    const close = findMatchingDelim(code, p, '{', '}');
    return close >= 0 ? { body: code.slice(p + 1, close), end: close + 1 } : { body: code.slice(p + 1), end: code.length };
  }
  const semi = code.indexOf(';', p);
  const nl = code.indexOf('\n', p);
  const end = semi >= 0 && (nl < 0 || semi < nl) ? semi + 1 : nl >= 0 ? nl : code.length;
  return { body: code.slice(p, end), end };
}

function isOrderIndependentLoopBody(body, restOfScope, isForEach = false) {
  // Returning a value from a for..of picks the first matching entry (order-dependent); bare `return;` in forEach is continue.
  if (!isForEach && /\breturn\b(?=\s*[^;\s}])/.test(body)) return false;
  // Writing output, logging, or concatenating strings depends on traversal order.
  if (/\b(?:writeFile|appendFile|write|console\.log|stdout\.write)\s*\(/.test(body)) return false;
  if (/\+=\s*['"`]/.test(body) || /\.concat\s*\(/.test(body)) return false;

  // Pushing into an array is only order-independent if that target array is sorted afterwards in the same scope.
  const pushes = [...body.matchAll(/([A-Za-z_$][\w$]*)\s*\.\s*push\s*\(/g)].map((m) => m[1]);
  if (pushes.length) {
    const allSorted = pushes.every((arr) => new RegExp(`\\b${escapeRe(arr)}\\s*\\.\\s*sort\\s*\\(`).test(restOfScope));
    if (!allSorted) return false;
    return true;
  }

  // Numeric accumulation (e.g. summing file sizes), Set/Map/object lookup population, or independent per-item checks/cleanups.
  const numericAccum = /\b[A-Za-z_$][\w$]*\s*(?:\+=\s*(?!['"`])|\+\+)|\+\+\s*[A-Za-z_$][\w$]*/.test(body);
  const mapOrSetFill = /\b[A-Za-z_$][\w$]*\s*\.\s*(?:add|set|delete)\s*\(|\b[A-Za-z_$][\w$]*\s*\[[^\]]+\]\s*=(?!=)/.test(body);
  const perItemCheckOrClean = /\b(?:assert(?:\.\w+)?|expect|unlink(?:Sync)?|rm(?:Sync)?|rmdir(?:Sync)?)\s*\(/.test(body);
  return numericAccum || mapOrSetFill || perItemCheckOrClean;
}

// Find the enclosing `{ ... }` function/block slice around `offset`, or the full file when at top level.
function scopeRangeAt(code, offset) {
  const opens = [];
  for (let i = 0; i < offset && i < code.length; i++) {
    if (code[i] === '{') opens.push(i);
    else if (code[i] === '}' && opens.length) opens.pop();
  }
  if (!opens.length) return { start: 0, end: code.length, topLevel: true };
  // Walk up to the enclosing block that owns this declaration.
  const open = opens[opens.length - 1];
  const close = findMatchingDelim(code, open, '{', '}');
  return { start: open, end: close >= 0 ? close + 1 : code.length, topLevel: false };
}

function lineOffsets(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

// Find every standalone identifier reference to `name` in `scopeCode`, skipping property accesses (`.name`)
// and non-shorthand object keys (`{ name: ... }`).
function identifierRefs(scopeCode, name) {
  const re = new RegExp(`\\b${escapeRe(name)}\\b`, 'g');
  const refs = [];
  let m;
  while ((m = re.exec(scopeCode))) {
    const idx = m.index;
    const end = idx + name.length;
    const before = scopeCode.slice(Math.max(0, idx - 20), idx);
    if (/(?:\?\.|\.)\s*$/.test(before)) continue;
    const after = scopeCode.slice(end, Math.min(scopeCode.length, end + 60));
    // Skip non-shorthand object literal key `{ name: value }` (not a ternary `cond ? name : other`).
    if (/^\s*:(?!:)/.test(after) && /(?:[{,]\s*)$/.test(before)) continue;
    refs.push({ idx, end, before, after });
  }
  return refs;
}

function isSingleElementAssert(scopeCode, refIdx, refEnd) {
  const head = scopeCode.slice(Math.max(0, refIdx - 60), refIdx);
  if (!/\bassert\s*\.\s*deep(?:Strict)?Equal\s*\(\s*(?:await\s+)?(?:[\w$]+\s*(?:\?\.|\.)\s*)*$/.test(head)) return false;
  const tail = scopeCode.slice(refEnd);
  const m = /^\s*,\s*\[/.exec(tail);
  if (!m) return false;
  const open = refEnd + m[0].length - 1;
  const close = findMatchingDelim(scopeCode, open, '[', ']');
  if (close < 0) return false;
  return countArrayElements(scopeCode.slice(open + 1, close)) <= 1;
}

function isNumericReduce(scopeCode, refEnd) {
  const m = /^\s*(?:\?\.|\.)\s*reduce\s*\(/.exec(scopeCode.slice(refEnd));
  if (!m) return false;
  const open = refEnd + m[0].length - 1;
  const close = findMatchingDelim(scopeCode, open, '(', ')');
  if (close < 0) return false;
  const inner = scopeCode.slice(open + 1, close);
  if (/\b(?:push|concat)\s*\(|\[\s*\.\.\./.test(inner)) return false;
  return /,\s*0\s*$/.test(inner) && /\+/.test(inner) && !/\+\s*['"`]/.test(inner);
}

// Check whether a single usage of an array/readdir variable `name` is order-independent.
function isSafeArrayRef(scopeCode, ref, name) {
  const { idx, end, before, after } = ref;
  if (/^\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
  if (/^\s*(?:\?\.|\.)\s*(?:length\b|includes\s*\(|some\s*\(|every\s*\()/.test(after)) {
    // `for (let i = 0; i < name.length; i++)` uses length to index the array in order; check the loop separately.
    if (/^\s*(?:\?\.|\.)\s*length\b/.test(after) && /\bfor\s*\([^;]*;[^;]*$/.test(scopeCode.slice(Math.max(0, idx - 60), idx))) return false;
    return true;
  }
  if (/^\s*(?:\?\.|\.)\s*filter\s*\(/.test(after)) {
    const fOpen = end + after.indexOf('(');
    const fClose = findMatchingDelim(scopeCode, fOpen, '(', ')');
    if (fClose >= 0) {
      const chained = scopeCode.slice(fClose + 1, fClose + 40);
      if (/^\s*(?:\?\.|\.)\s*(?:length\b|includes\s*\(|some\s*\(|every\s*\(|sort\s*\()/.test(chained)) return true;
    }
  }
  if (/^\s*(?:\?\.|\.)\s*slice\s*\(\s*\)\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
  if (/\[\s*\.\.\.\s*$/.test(before) && /^\s*\]\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
  if (/\bnew\s+Set\s*\(\s*$/.test(before) && /^\s*\)/.test(after)) return true;
  if (isSingleElementAssert(scopeCode, idx, end)) return true;
  if (isNumericReduce(scopeCode, end)) return true;
  // Truthiness / type checks: `if (!name)`, `Array.isArray(name)`, `Boolean(name)`.
  if (/(?:\bif\s*\(\s*!?|Array\.isArray\s*\(\s*|Boolean\s*\(\s*)$/.test(before) && /^\s*(?:\)|&&|\|\|)/.test(after)) return true;
  // `for (const x of name) { ... }`
  if (/\bof\s+$/.test(before) && /^\s*\)/.test(after)) {
    const closeParen = end + after.indexOf(')');
    const { body, end: bodyEnd } = loopBodyAt(scopeCode, closeParen + 1);
    return isOrderIndependentLoopBody(body, scopeCode.slice(bodyEnd), false);
  }
  // `name.forEach((x) => { ... })`
  if (/^\s*(?:\?\.|\.)\s*forEach\s*\(/.test(after)) {
    const openParen = end + after.indexOf('(');
    const closeParen = findMatchingDelim(scopeCode, openParen, '(', ')');
    if (closeParen >= 0) {
      const cb = scopeCode.slice(openParen + 1, closeParen);
      const arrow = cb.indexOf('=>');
      const bodyStart = arrow >= 0 ? openParen + 1 + arrow + 2 : openParen + 1 + Math.max(0, cb.indexOf('{'));
      const { body } = loopBodyAt(scopeCode, bodyStart);
      return isOrderIndependentLoopBody(body, scopeCode.slice(closeParen + 1), true);
    }
  }
  return false;
}

export function listOrderIrrelevant(text, line, { varName = '' } = {}) {
  const no = { irrelevant: false, reason: '' };
  if (!text) return no;
  const { code } = maskJs(text);
  const starts = lineOffsets(code);
  const codeLines = code.split('\n');
  const ln = Number(line) || 0;

  // 1. Check inline readdir/readdirSync or inline Set/membership expressions right on `line`.
  if (ln >= 1 && ln <= codeLines.length) {
    const lineStart = starts[ln - 1];
    const lineCode = codeLines[ln - 1] || '';
    const rdm = /\breaddir(?:Sync)?\s*\(/.exec(lineCode);
    if (rdm) {
      const openPos = lineStart + rdm.index + rdm[0].length - 1;
      const closePos = findMatchingDelim(code, openPos, '(', ')');
      if (closePos >= 0) {
        const tail = code.slice(closePos + 1, Math.min(code.length, closePos + 200));
        const beforeCall = code.slice(Math.max(0, lineStart + rdm.index - 50), lineStart + rdm.index);
        if (/^\s*(?:\?\.|\.)\s*sort\s*\(/.test(tail)) return { irrelevant: true, reason: 'the directory listing is already sorted with `.sort()`.' };
        if (/^\s*(?:\?\.|\.)\s*(?:length\b|includes\s*\(|some\s*\(|every\s*\()/.test(tail)) {
          return { irrelevant: true, reason: 'the directory listing is only checked with `.length`, `.includes()`, `.some()`, or `.every()`, so its order does not matter.' };
        }
        if (/^\s*(?:\?\.|\.)\s*filter\s*\(/.test(tail)) {
          const fOpen = closePos + 1 + tail.indexOf('(');
          const fClose = findMatchingDelim(code, fOpen, '(', ')');
          if (fClose >= 0 && /^\s*(?:\?\.|\.)\s*(?:length\b|includes\s*\(|some\s*\(|every\s*\(|sort\s*\()/.test(code.slice(fClose + 1, fClose + 40))) {
            return { irrelevant: true, reason: 'the filtered directory listing is only checked for length, membership, or already sorted, so its order does not matter.' };
          }
        }
        if (isNumericReduce(code, closePos + 1)) return { irrelevant: true, reason: 'the directory listing is only summed numerically, so its order does not matter.' };
        if (isSingleElementAssert(code, lineStart + rdm.index, closePos + 1)) {
          return { irrelevant: true, reason: 'the directory listing is compared against zero or one expected entry, so its order cannot be wrong.' };
        }
        if (/\bnew\s+Set\s*\(\s*(?:await\s+)?[\w$.]*$/.test(beforeCall) && /^\s*\)\s*(?:\?\.|\.)\s*(?:has|size)\b/.test(tail)) {
          return { irrelevant: true, reason: 'the directory listing is only used in a `Set` membership check, so its order does not matter.' };
        }
        // Inline `for (const f of fs.readdirSync(dir)) { ... }`
        if (/\bof\s+(?:await\s+)?[\w$.]*$/.test(beforeCall) && /^\s*\)/.test(tail)) {
          const closeParen = closePos + 1 + tail.indexOf(')');
          const { body, end: bodyEnd } = loopBodyAt(code, closeParen + 1);
          const scope = scopeRangeAt(code, lineStart);
          if (isOrderIndependentLoopBody(body, code.slice(bodyEnd, scope.end), false)) {
            return { irrelevant: true, reason: 'the loop over the directory listing does not depend on entry order.' };
          }
        }
      }
    }
    if (/\bnew\s+Set\s*\([\s\S]*\)\s*\.\s*(?:has|size)\b/.test(lineCode) || /\]\s*\.\s*(?:includes|some|every)\s*\(/.test(lineCode)) {
      return { irrelevant: true, reason: 'an inline `Set` or membership lookup does not depend on list order.' };
    }
  }

  // 2. Locate the declared/assigned variable at or enclosing `line` (or named by `varName`).
  let declName = '';
  let declEqPos = -1;
  let declStartPos = -1;
  let isExported = false;

  const findDeclOnLine = (idx0) => {
    const s = codeLines[idx0] || '';
    const m = /^\s*(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=(?!=)/.exec(s);
    if (m) return { name: m[2], eq: starts[idx0] + m[0].length - 1, start: starts[idx0], exported: Boolean(m[1]) };
    const a = /^\s*([A-Za-z_$][\w$]*)\s*=(?!=)\s*(?:await\s+)?[\w$.]*\breaddir(?:Sync)?\s*\(/.exec(s);
    if (a) return { name: a[1], eq: starts[idx0] + a[0].indexOf('='), start: starts[idx0], exported: false };
    return null;
  };

  if (ln >= 1 && ln <= codeLines.length) {
    const direct = findDeclOnLine(ln - 1);
    if (direct) {
      declName = direct.name; declEqPos = direct.eq; declStartPos = direct.start; isExported = direct.exported;
    } else {
      // Line may be inside a multi-line `[ ... ]`, `{ ... }`, `new Set([ ... ])`, or `new Map([ ... ])`.
      for (let back = ln - 2; back >= Math.max(0, ln - 60); back--) {
        const hit = findDeclOnLine(back);
        if (!hit) continue;
        // Confirm the container opened after `=` actually encloses `ln`.
        const afterEq = code.slice(hit.eq + 1);
        const openM = /^\s*(?:new\s+(?:Set|Map)\s*)?([([{])/.exec(afterEq);
        if (!openM) break;
        const openPos = hit.eq + 1 + openM[0].length - 1;
        const closeMap = { '(': ')', '[': ']', '{': '}' };
        const closePos = findMatchingDelim(code, openPos, openM[1], closeMap[openM[1]]);
        if (closePos >= starts[ln - 1]) {
          declName = hit.name; declEqPos = hit.eq; declStartPos = hit.start; isExported = hit.exported;
        }
        break;
      }
    }
  }
  if (!declName && varName) {
    const m = new RegExp(`(^|\\n)\\s*(export\\s+)?(?:const|let|var)\\s+${escapeRe(varName)}\\s*=(?!=)`).exec(code);
    if (m) {
      declName = varName;
      declStartPos = m.index + m[1].length;
      declEqPos = m.index + m[0].length - 1;
      isExported = Boolean(m[2]);
    }
  }
  if (!declName || declEqPos < 0) return no;

  // 3. Determine container kind from the initializer expression.
  const rhs = code.slice(declEqPos + 1);
  let initEnd = declEqPos + 1;
  let kind = 'other';
  const openContainer = (openCh, closeCh) => {
    const p = declEqPos + 1 + rhs.indexOf(openCh);
    const c = findMatchingDelim(code, p, openCh, closeCh);
    return c >= 0 ? c + 1 : code.length;
  };
  if (/^\s*new\s+Set\s*\(/.test(rhs)) { kind = 'set'; initEnd = openContainer('(', ')'); }
  else if (/^\s*new\s+Map\s*\(/.test(rhs)) { kind = 'map'; initEnd = openContainer('(', ')'); }
  else if (/^\s*\{/.test(rhs)) { kind = 'object'; initEnd = openContainer('{', '}'); }
  else if (/^\s*\[/.test(rhs)) { kind = 'array'; initEnd = openContainer('[', ']'); }
  else {
    const semi = rhs.indexOf(';');
    const nl = rhs.indexOf('\n');
    initEnd = declEqPos + 1 + (semi >= 0 ? semi + 1 : nl >= 0 ? nl : rhs.length);
    const initSlice = code.slice(declEqPos + 1, initEnd);
    if (/\breaddir(?:Sync)?\s*\(/.test(initSlice)) {
      if (/\.sort\s*\(/.test(initSlice)) return { irrelevant: true, reason: `\`${declName}\` is already sorted with \`.sort()\`.` };
      kind = 'readdir';
    }
  }
  if (kind === 'other') return no;

  // Check if exported via `export { declName }` or `module.exports`.
  if (!isExported && (new RegExp(`\\bexport\\s*\\{[^}]*\\b${escapeRe(declName)}\\b`).test(code) || new RegExp(`\\bexport\\s+default\\s+${escapeRe(declName)}\\b`).test(code))) {
    isExported = true;
  }

  // 4. Analyze all usages of `declName` within its scope.
  const scope = scopeRangeAt(code, declStartPos);
  const scopeCode = scope.topLevel
    ? `${code.slice(0, declStartPos)}${' '.repeat(Math.max(0, initEnd - declStartPos))}${code.slice(initEnd)}`
    : code.slice(initEnd, scope.end);
  const refs = identifierRefs(scopeCode, declName);

  if (kind === 'set') {
    const orderedRead = refs.some(({ before, after, idx, end }) => {
      if (/\[\s*\.\.\.\s*$/.test(before) && !/^\s*\]\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
      if (/\bArray\.from\s*\(\s*$/.test(before) && !/^\s*\)\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
      if (/^\s*(?:\?\.|\.)\s*(?:values|keys|entries)\s*\(/.test(after) && !/\.sort\s*\(/.test(scopeCode.slice(end, end + 60))) return true;
      if (/\bof\s+$/.test(before) && /^\s*\)/.test(after)) {
        const closeParen = end + after.indexOf(')');
        const { body, end: bodyEnd } = loopBodyAt(scopeCode, closeParen + 1);
        return !isOrderIndependentLoopBody(body, scopeCode.slice(bodyEnd), false);
      }
      if (/^\s*(?:\?\.|\.)\s*forEach\s*\(/.test(after)) return !isSafeArrayRef(scopeCode, { idx, end, before, after }, declName);
      return false;
    });
    if (!orderedRead) return { irrelevant: true, reason: `\`${declName}\` is a \`Set\` whose order is not read, so sorting it does not matter.` };
    return no;
  }

  if (kind === 'map') {
    const orderedRead = refs.some(({ before, after, idx, end }) => {
      if (/\[\s*\.\.\.\s*$/.test(before) && !/^\s*\]\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
      if (/\bArray\.from\s*\(\s*$/.test(before) && !/^\s*\)\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
      if (/^\s*(?:\?\.|\.)\s*(?:values|keys|entries)\s*\(/.test(after) && !/\.sort\s*\(/.test(scopeCode.slice(end, end + 60))) return true;
      if (/\bof\s+$/.test(before) && /^\s*\)/.test(after)) {
        const closeParen = end + after.indexOf(')');
        const { body, end: bodyEnd } = loopBodyAt(scopeCode, closeParen + 1);
        return !isOrderIndependentLoopBody(body, scopeCode.slice(bodyEnd), false);
      }
      if (/^\s*(?:\?\.|\.)\s*forEach\s*\(/.test(after)) return !isSafeArrayRef(scopeCode, { idx, end, before, after }, declName);
      return false;
    });
    if (!orderedRead) return { irrelevant: true, reason: `\`${declName}\` is a lookup \`Map\` whose order is not read, so sorting it does not matter.` };
    return no;
  }

  if (kind === 'object') {
    const orderedRead = refs.some(({ before, after, end }) => {
      if (/\bObject\s*\.\s*(?:keys|values|entries)\s*\(\s*$/.test(before) && !/^\s*\)\s*(?:\?\.|\.)\s*sort\s*\(/.test(after)) return true;
      if (/\bin\s+$/.test(before) && /^\s*\)/.test(after)) return true;
      if (/\bJSON\s*\.\s*stringify\s*\(\s*$/.test(before)) return true;
      if (/\breturn\s+$/.test(before) && /^\s*[;\n}]/.test(after) && isExported) return true;
      return false;
    });
    if (!orderedRead) return { irrelevant: true, reason: `\`${declName}\` is a lookup map whose key order is not read, so sorting it does not matter.` };
    return no;
  }

  // kind === 'array' or 'readdir'
  if (kind === 'array' && /^\s*(?:\?\.|\.)\s*sort\s*\(/.test(code.slice(initEnd, initEnd + 30))) {
    return { irrelevant: true, reason: `\`${declName}\` is already sorted with \`.sort()\`.` };
  }
  const firstSort = refs.findIndex(({ after }) => /^\s*(?:\?\.|\.)\s*sort\s*\(/.test(after));
  if (firstSort >= 0 && refs.slice(0, firstSort).every((r) => isSafeArrayRef(scopeCode, r, declName))) {
    return { irrelevant: true, reason: `\`${declName}\` is already sorted with \`.sort()\`.` };
  }
  if (kind === 'array' && isExported) return no; // exported arrays may be read in order by other files
  if (!refs.length) return kind === 'array' ? { irrelevant: true, reason: `\`${declName}\` is not read in order anywhere in the file.` } : no;
  if (refs.every((r) => isSafeArrayRef(scopeCode, r, declName))) {
    return {
      irrelevant: true,
      reason: kind === 'readdir'
        ? `\`${declName}\` from \`readdir\` is only used in order-independent checks or operations, so its order does not matter.`
        : `\`${declName}\` is only used as a lookup/allowlist (not read in order), so its order does not matter.`,
    };
  }
  return no;
}

function determinism(ctx) {
  const out = [];
  for (const f of ctx.files) {
    const added = ctx.addedOf(f);
    const fullText = ctx.newSideOf(f);
    for (let i = 0; i < added.length; i++) {
      const l = added[i];
      if (isComment(l.text)) continue;
      const code = stripStrings(l.text);
      if (/\breaddir(?:Sync)?\s*\(/.test(code)) {
        const window = added.slice(i, i + 3).map((x) => stripStrings(x.text)).join('\n');
        if (!/\.sort\s*\(/.test(window)) {
          const check = listOrderIrrelevant(fullText, l.line);
          if (check.irrelevant) {
            ctx.drop({
              path: f.path, line: l.line, title: 'Directory listing not sorted', ruleId: 'determinism',
              reason: `No change: ${check.reason}`,
            });
          } else {
            out.push(finding({
              path: f.path, line: l.line, severity: 'low', subject: 'bugs', confidence: 'heuristic', ruleId: 'determinism',
              title: 'Directory listing not sorted',
              why: 'REVIEW.md Rule 7: readdir/readdirSync returns entries in filesystem order, which differs across machines and runs. Sort the list before it decides what gets written or shown.',
            }));
          }
        }
      }
      if (/^scripts\/checks\//.test(f.path) && /\.test\./.test(f.path) && /\bMath\.random\s*\(/.test(code)) {
        out.push(finding({
          path: f.path, line: l.line, severity: 'low', subject: 'bugs', confidence: 'heuristic', ruleId: 'determinism',
          title: 'Unseeded randomness in a check',
          why: 'REVIEW.md Rule 7: Math.random() in a test makes it flaky and its output change run to run. Use a fixed seed or deterministic values.',
        }));
      }
    }
  }
  return out;
}

const ANALYZERS = [syntaxCheck, rulesCiWatch, i18nDocsParity, osParity, testIntegrity, securityStatic, errorsAndCleanup, determinism];

// guides: the changes to the English guides that aren't in files (an earlier review read them), as { path, patch }.
export function runDeterministicAnalyzers({ files = [], allFiles = [], guides = [], repoDir = process.cwd(), inputDir = '' } = {}) {
  const ctx = makeContext({ files, allFiles, guides, repoDir, inputDir });
  const all = [];
  for (const analyze of ANALYZERS) {
    try { all.push(...analyze(ctx)); } catch { /* an analyzer must never sink the whole run */ }
  }
  const sorted = dedupe(all).sort(cmpFinding);
  const certain = sorted.filter((f) => f.confidence === 'certain');
  const heuristic = sorted.filter((f) => f.confidence === 'heuristic');
  const dropped = dedupe(ctx.dropped).sort(cmpFinding);
  return {
    certain,
    heuristic,
    dropped,
    stats: {
      checkedFiles: new Set(ctx.files.map((f) => f.path)).size,
      certainCount: certain.length,
      heuristicCount: heuristic.length,
      droppedCount: dropped.length,
      analyzersRun: ANALYZERS.length,
    },
  };
}

// -------------------------------------------------------------------------------------------- context for the model
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.claude', '.codegraph', 'data']);
const MAX_FILE_BYTES = 512 * 1024;

// Every JS/MJS/CJS file in the repo, sorted, minus the folders nobody reviews and oversized files.
function walkJs(repoDir) {
  const out = [];
  const rec = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(repoDir, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || r === 'public/vendor' || r === 'public/i18n') continue;
        rec(r);
      } else if (e.isFile() && JS_EXT.test(e.name)) {
        out.push(r);
      }
    }
  };
  rec('');
  return out.sort();
}

const SYMBOL_PATTERNS = [
  /(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g,
  /(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/g,
  /(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
  /(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b/g,
];

function symbolsOf(patch) {
  const names = new Set();
  for (const l of parseAddedLines(patch)) {
    for (const re of SYMBOL_PATTERNS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(l.text))) names.add(m[1]);
    }
  }
  return [...names].sort();
}

export function extractContext({ files = [], repoDir = process.cwd(), maxHunksPerFile = 8, contextRadius = 15, maxCallersPerFile = 6 } = {}) {
  const list = (Array.isArray(files) ? files : []).map((f) => ({ ...f, path: norm(f.path) })).filter((f) => f.path);
  list.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  // Read the candidate caller files once, then search them for every symbol.
  const contents = new Map();
  for (const rel of walkJs(repoDir)) {
    const abs = path.join(repoDir, rel);
    try {
      if (fs.statSync(abs).size > MAX_FILE_BYTES) continue;
      contents.set(rel, fs.readFileSync(abs, 'utf8'));
    } catch { /* unreadable */ }
  }

  const out = {};
  for (const f of list) {
    const disk = readText(path.join(repoDir, f.path));
    const diskLines = disk !== null ? disk.split(/\r?\n/) : null;
    const patchLines = diskLines ? null : (() => { const a = []; for (const l of hunkLines(f.patch)) if (l.sign !== '-') a[l.newLine - 1] = l.text; return a; })();
    const lines = diskLines || patchLines;

    const hunks = [];
    for (const h of hunkRanges(f.patch).slice(0, Math.max(0, maxHunksPerFile))) {
      const end = h.start + Math.max(h.len, 1) - 1;
      const s = Math.max(1, h.start - contextRadius);
      const e = Math.min(end + contextRadius, lines.length || end);
      const width = String(Math.max(e, s)).length;
      const body = [];
      for (let n = s; n <= e; n++) body.push(`${String(n).padStart(width)}: ${lines[n - 1] ?? ''}`);
      hunks.push({ startLine: s, endLine: e, numberedCode: body.join('\n') });
    }

    const symbols = symbolsOf(f.patch);
    const callers = [];
    if (symbols.length) {
      const res = symbols.map((s) => ({ s, call: new RegExp(`\\b${escapeRe(s)}\\s*\\(`), decl: new RegExp(`(?:function|class)\\s+${escapeRe(s)}\\b|(?:const|let|var)\\s+${escapeRe(s)}\\s*=`) }));
      for (const [rel, text] of contents) {
        if (rel === f.path) continue; // a file is not its own caller
        if (callers.length >= maxCallersPerFile) break;
        const fileLines = text.split(/\r?\n/);
        for (let i = 0; i < fileLines.length && callers.length < maxCallersPerFile; i++) {
          const line = fileLines[i];
          if (isComment(line)) continue;
          for (const { s, call, decl } of res) {
            if (!call.test(line) || decl.test(line)) continue; // a call, not another definition
            callers.push({ path: rel, line: i + 1, symbol: s, text: line.trim().slice(0, 200) });
            if (callers.length >= maxCallersPerFile) break;
          }
        }
      }
      callers.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) || (a.line - b.line) || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
    }

    out[f.path] = { hunks, symbols, callers };
  }
  return out;
}
