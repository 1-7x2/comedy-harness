// Deterministic pre-checks for ComedyAgent's PR review: the part a machine can decide without a model. Each analyzer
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

  // A changed file's own change. An English guide an earlier review read isn't in files any more; its change is in guides.
  const patchOf = (p) => (normFiles.find((f) => f.path === p) || (Array.isArray(guides) ? guides : []).find((f) => norm(f) === p))?.patch || '';

  return { files: normFiles, allPaths, allSet, repoDir, inputDir, addedOf, removedOf, textOf, newSideOf, newLinesOf, patchOf };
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

function testIntegrity(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (!isTest(f.path)) continue;
    const added = ctx.addedOf(f);
    const removed = ctx.removedOf(f);
    for (const l of added) {
      if (isComment(l.text)) continue;
      const code = stripStrings(l.text);
      for (const [re, label] of SKIP_PATTERNS) {
        if (!re.test(code)) continue;
        out.push(finding({
          path: f.path, line: l.line, severity: 'high', subject: 'rules', confidence: 'certain', ruleId: 'test-integrity',
          title: `Test skipped or focused (${label})`,
          why: `REVIEW.md Rule 4 / CLAUDE.md: existing tests only grow. Added \`${l.text.trim().slice(0, 120)}\` skips or isolates a test instead of fixing it. Never change, skip or delete a test to make something pass.`,
        }));
        break; // one finding per line is enough
      }
    }
    const count = (ls) => ls.filter((l) => /\btest\s*\(|\bassert\./.test(l.text)).length;
    const gone = count(removed);
    const back = count(added);
    if (gone > 0 && back < gone) {
      out.push(finding({
        path: f.path, line: 0, severity: 'medium', subject: 'rules', confidence: 'heuristic', ruleId: 'test-integrity',
        title: 'Tests/assertions removed without replacement',
        why: `REVIEW.md Rule 4: ${gone} test(/assert. line(s) removed but only ${back} added. Existing tests only grow; confirm nothing was loosened or deleted to make the change pass.`,
      }));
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
      for (const b of [...blocks].reverse()) before.splice(b.at - 1, b.added.length, ...b.removed.map((x) => x.text));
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
function determinism(ctx) {
  const out = [];
  for (const f of ctx.files) {
    const added = ctx.addedOf(f);
    for (let i = 0; i < added.length; i++) {
      const l = added[i];
      if (isComment(l.text)) continue;
      const code = stripStrings(l.text);
      if (/\breaddir(?:Sync)?\s*\(/.test(code)) {
        const window = added.slice(i, i + 3).map((x) => stripStrings(x.text)).join('\n');
        if (!/\.sort\s*\(/.test(window)) {
          out.push(finding({
            path: f.path, line: l.line, severity: 'low', subject: 'bugs', confidence: 'heuristic', ruleId: 'determinism',
            title: 'Directory listing not sorted',
            why: 'REVIEW.md Rule 7: readdir/readdirSync returns entries in filesystem order, which differs across machines and runs. Sort the list before it decides what gets written or shown.',
          }));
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
  return {
    certain,
    heuristic,
    stats: {
      checkedFiles: new Set(ctx.files.map((f) => f.path)).size,
      certainCount: certain.length,
      heuristicCount: heuristic.length,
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
