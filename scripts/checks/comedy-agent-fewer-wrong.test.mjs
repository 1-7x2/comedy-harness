// Fewer wrong findings in Comedy Agent (roadmap item 85): every rule has a false-alarm case (dropped, with a
// "No change:" reason) next to a real-problem case (kept) so looser filters never go blind.
// Covers real PR #86, #87, #88, #113 and #114 false alarms. No model calls, no network: calls the analyzer,
// noise-filter, summary, toolbox and verification helpers directly on recorded-looking inputs in temp dirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  runDeterministicAnalyzers,
  extractTestBlocks,
  listOrderIrrelevant,
} from '../comedy-agent/analyzers.mjs';
import {
  splitDiff,
  prepare,
  analyze,
  review,
  post,
  renderSummary,
  analyzeJsSymbols,
  parseSymbolClaim,
  checkSymbolFinding,
  checkSortFinding,
  partitionNoiseFindings,
  filterNoiseFindings,
} from '../comedy-agent/review-engine.mjs';
import {
  checkYamlSyntax,
  validateFileSyntax,
  createToolbox,
  runVerificationChecks,
  runAutoFix,
  unfinishedThought,
} from '../comedy-agent/fix-agent.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const withTmp = async (fn) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-fewer-'));
  try { return await fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}
function initRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(dir, 'config', k, v);
}
function put(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    if (text === null) { fs.rmSync(abs, { force: true }); continue; }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
}
const commit = (dir, message) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); return git(dir, 'rev-parse', 'HEAD').trim(); };
function runDiffAnalyzers(dir, before, after) {
  initRepo(dir);
  put(dir, before);
  commit(dir, 'before');
  put(dir, after);
  commit(dir, 'after');
  const files = splitDiff(git(dir, '-c', 'core.quotePath=false', 'diff', '--no-color', '--find-renames', 'HEAD~1', 'HEAD'));
  return runDeterministicAnalyzers({ files, allFiles: files.map((f) => f.path), repoDir: dir });
}

// ================================================================================================
// 1. Whole-file symbol check: missing / not defined / not imported / not exported / never called
// ================================================================================================
test('rule 1 (false alarms): symbols declared, imported, exported or called elsewhere in the whole file are dropped', () => withTmp((tmp) => {
  // PR #88: globalRoot (170 lines higher) and installRea (200 lines above the finding).
  const pad = (n) => Array.from({ length: n }, (_, i) => `// spacer line ${i + 1}`).join('\n');
  put(tmp, {
    'lib/sub.js': 'export function deepExport() { return 42; }\n',
    'lib/mod.js': [
      'export { deepExport } from "./sub.js";',
      'export function calcTotal(a, b) { return a + b; }',
      'export const DEFAULT_PORT = 17420;',
    ].join('\n') + '\n',
    'lib/consumer.js': 'import { sharedHelper } from "./setup.js";\nexport function run() { return sharedHelper(); }\n',
    'lib/setup.js': [
      'import path from "node:path";',
      'import { calcTotal, deepExport } from "./mod.js";',
      'const globalRoot = path.resolve(".");',
      'const { origName: renamedAlias } = { origName: 1 };',
      'function installRea(dir) { return path.join(dir, "rea"); }',
      'export function sharedHelper() { return calcTotal(1, 2) + deepExport(); }',
      'function formatRow(x) { return String(x); }',
      'function tplHelper(x) { return String(x); }',
      pad(180),
      'export function runSetup(targetDir) {',
      '  const base = globalRoot;',
      '  const rea = installRea(targetDir || base);',
      '  return `${tplHelper(formatRow(rea))}${renamedAlias}`;',
      '}',
    ].join('\n') + '\n',
  });

  const wrongFindings = [
    { path: 'lib/setup.js', line: 190, title: '`globalRoot` is not declared in this file', why: 'ReferenceError at runtime.', severity: 'high' },
    { path: 'lib/setup.js', line: 191, title: '`installRea()` is not defined', why: 'Missing definition of installRea.', severity: 'high' },
    { path: 'lib/setup.js', line: 190, title: '`path` is not imported', why: 'path is used without import.', severity: 'high' },
    { path: 'lib/setup.js', line: 192, title: '`renamedAlias` is not declared', why: 'Undefined variable renamedAlias.', severity: 'high' },
    { path: 'lib/setup.js', line: 191, title: '`targetDir` is not defined', why: 'Parameter is missing.', severity: 'high' },
    { path: 'lib/setup.js', line: 6, title: '`calcTotal` is not exported from `./mod.js`', why: 'Import will be undefined.', severity: 'high' },
    { path: 'lib/setup.js', line: 6, title: '`deepExport` is not exported', why: 'Re-exported symbol missing.', severity: 'high' },
    { path: 'lib/setup.js', line: 7, title: '`formatRow` is never called', why: 'Dead helper function.', severity: 'low' },
    { path: 'lib/setup.js', line: 8, title: '`tplHelper` is never called', why: 'Only called inside a template expression.', severity: 'low' },
    { path: 'lib/setup.js', line: 6, title: '`sharedHelper` is never called', why: 'Unused function.', severity: 'low' },
    { path: 'lib/setup.js', line: 5, title: '`installRea` is not imported', why: 'Local helper does not need an import.', severity: 'medium' },
  ];

  const { kept, dropped } = partitionNoiseFindings(wrongFindings, { files: ['lib/setup.js'], cwd: tmp });
  assert.deepEqual(kept, [], `all 11 false symbol claims must be dropped, kept: ${JSON.stringify(kept.map((f) => f.title))}`);
  assert.equal(dropped.length, wrongFindings.length);
  for (const d of dropped) {
    assert.equal(d.verdict, 'filtered');
    assert.equal(d.filterRule, 'symbol-exists');
    assert.match(d.reason, /^No change:/, `${d.title}: must start with "No change:"`);
  }
  assert.match(dropped[0].reason, /globalRoot.*line 3/);
  assert.match(dropped[1].reason, /installRea.*line 5/);
  assert.match(dropped[5].reason, /calcTotal.*exported from `lib\/mod\.js`/);
  assert.match(dropped[7].reason, /formatRow.*used on line 192/);
  assert.match(dropped[8].reason, /tplHelper.*used on line 192/);
  assert.match(dropped[9].reason, /sharedHelper.*exported and used in `lib\/consumer\.js:1`/);

  // Backwards-compatible filterNoiseFindings returns only kept and optionally fills opts.dropped.
  const collected = [];
  assert.deepEqual(filterNoiseFindings(wrongFindings, { files: ['lib/setup.js'], cwd: tmp, dropped: collected }), []);
  assert.equal(collected.length, wrongFindings.length);
}));

test('rule 1 (real bugs): genuinely missing, out-of-scope, unimported, unexported or unused symbols stay', () => withTmp((tmp) => {
  put(tmp, {
    'lib/mod.js': 'export function realExport() { return 1; }\n',
    'lib/buggy.js': [
      'import { ghostExport } from "./mod.js";',
      '// const onlyInComment = 1;',
      'const note = "const onlyInString = 2;";',
      'const { origKey: renamedKey } = { origKey: 10 };',
      'function helperA() {',
      '  const scopedSecret = 99;',
      '  return scopedSecret;',
      '}',
      'function deadHelper() {',
      '  return 7;',
      '}',
      'export function helperB(seen) {',
      '  const timer = setInterval(() => {}, 1000);',
      '  void timer; void note; void renamedKey; void ghostExport;',
      '  return instalRea() + onlyInComment + onlyInString + scopedSecret + origKey + missingImport() + helperA() + seen.at;',
      '}',
      'function otherCleanup(t) { clearInterval(t); }',
      'void otherCleanup;',
    ].join('\n') + '\n',
  });

  const realFindings = [
    { path: 'lib/buggy.js', line: 15, title: '`instalRea` is not defined', why: 'Typo for installRea; nowhere in the file.', severity: 'high' },
    { path: 'lib/buggy.js', line: 15, title: '`onlyInComment` is not declared in this file', why: 'Commented-out declaration does not exist at runtime.', severity: 'high' },
    { path: 'lib/buggy.js', line: 15, title: '`onlyInString` is not declared', why: 'Only inside a string literal.', severity: 'high' },
    { path: 'lib/buggy.js', line: 15, title: '`scopedSecret` is not defined', why: 'Declared inside sibling function helperA, not in scope in helperB.', severity: 'high' },
    { path: 'lib/buggy.js', line: 15, title: '`origKey` is not defined', why: 'Destructuring renamed origKey to renamedKey, so origKey is unbound.', severity: 'high' },
    { path: 'lib/buggy.js', line: 15, title: '`missingImport` is not imported', why: 'Never imported or declared anywhere.', severity: 'high' },
    { path: 'lib/buggy.js', line: 1, title: '`ghostExport` is not exported from `./mod.js`', why: 'mod.js only exports realExport.', severity: 'high' },
    { path: 'lib/buggy.js', line: 9, title: '`deadHelper` is never called', why: 'Defined locally and never referenced anywhere.', severity: 'low' },
    { path: 'lib/buggy.js', line: 13, title: '`clearInterval` is never called for timer', why: 'Timer leaks in helperB even though another function calls clearInterval.', severity: 'medium' },
    { path: 'lib/buggy.js', line: 15, title: 'fresh() should read `seen.info`, not `seen.at`', why: '`seen.at` is undefined on this object.', severity: 'high' },
  ];

  const { kept, dropped } = partitionNoiseFindings(realFindings, { files: ['lib/buggy.js'], cwd: tmp });
  assert.deepEqual(dropped, [], `real bugs must not be dropped: ${JSON.stringify(dropped.map((d) => [d.title, d.reason]))}`);
  assert.equal(kept.length, realFindings.length);

  // Sanity-check exported pure helpers directly.
  const syms = analyzeJsSymbols(fs.readFileSync(path.join(tmp, 'lib/buggy.js'), 'utf8'));
  assert.equal(syms.declarations.has('onlyInComment'), false);
  assert.equal(syms.declarations.has('origKey'), false);
  assert.equal(syms.declarations.has('renamedKey'), true);
  assert.equal(parseSymbolClaim({ title: 'Missing `await` on line 12', why: 'Promise not awaited.' }), null);
  assert.equal(checkSymbolFinding(realFindings[0], { cwd: tmp }).drop, false);
}));

// ================================================================================================
// 2. Base-aware test integrity: new tests and moved tests vs skipped/deleted base tests
// ================================================================================================
test('rule 2 (false alarms): new test files, new tests with skip, and moved tests are not flagged', () => withTmp((tmp) => {
  // 2a. Brand-new test files (PR #86 undochanges.test.mjs & PR #88 browser test): t.skip is fine on new files.
  const newFileRes = runDiffAnalyzers(path.join(tmp, 'new-file'), {
    'lib/undo.js': 'export const undo = () => 1;\n',
  }, {
    'lib/undo.js': 'export const undo = () => 2;\n',
    'scripts/checks/undochanges.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("undo works with git", (t) => {',
      '  if (!process.env.HAS_GIT) { t.skip("no git"); return; }',
      '  assert.equal(2, 2);',
      '});',
    ].join('\n') + '\n',
    'scripts/checks/browser-setup.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("browser wizard", (t) => {',
      '  if (!process.env.BROWSER) { t.skip("no browser"); return; }',
      '  assert.ok(true);',
      '});',
    ].join('\n') + '\n',
  });
  const newFileIssues = [...newFileRes.certain, ...newFileRes.heuristic].filter((f) => f.ruleId === 'test-integrity');
  assert.deepEqual(newFileIssues, [], 'skips in brand-new test files are not existing tests being skipped');
  assert.equal(newFileRes.dropped.filter((d) => d.ruleId === 'test-integrity').length, 2);
  for (const d of newFileRes.dropped) assert.match(d.reason, /^No change:.*new test file/);

  // 2b. Brand-new test with t.skip added to an EXISTING test file.
  const newInExistingRes = runDiffAnalyzers(path.join(tmp, 'new-in-existing'), {
    'scripts/checks/existing.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("existing check", () => {',
      '  assert.equal(1 + 1, 2);',
      '});',
    ].join('\n') + '\n',
  }, {
    'scripts/checks/existing.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("existing check", () => {',
      '  assert.equal(1 + 1, 2);',
      '});',
      'test("new browser check", (t) => {',
      '  if (!process.env.BROWSER) { t.skip("no browser"); return; }',
      '  assert.ok(true);',
      '});',
    ].join('\n') + '\n',
  });
  assert.deepEqual([...newInExistingRes.certain, ...newInExistingRes.heuristic].filter((f) => f.ruleId === 'test-integrity'), []);
  assert.match(newInExistingRes.dropped[0]?.reason || '', /^No change: test `new browser check`.*is new/);

  // 2c. Existing test MOVED intact to another test file in the same PR.
  const movedRes = runDiffAnalyzers(path.join(tmp, 'moved'), {
    'scripts/checks/alpha.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("stays in alpha", () => {',
      '  assert.equal(1, 1);',
      '});',
      'test("moves to beta", () => {',
      '  assert.equal(2, 2);',
      '  assert.equal(3, 3);',
      '});',
    ].join('\n') + '\n',
  }, {
    'scripts/checks/alpha.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("stays in alpha", () => {',
      '  assert.equal(1, 1);',
      '});',
    ].join('\n') + '\n',
    'scripts/checks/beta.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("moves to beta", () => {',
      '  assert.equal(2, 2);',
      '  assert.equal(3, 3);',
      '});',
    ].join('\n') + '\n',
  });
  assert.deepEqual([...movedRes.certain, ...movedRes.heuristic].filter((f) => f.ruleId === 'test-integrity'), [], 'a test moved intact to another file is not removed');
  assert.match(movedRes.dropped[0]?.reason || '', /^No change:.*moves to beta.*moved to `scripts\/checks\/beta\.test\.mjs`/);

  // 2d. Model noise filter also drops bogus "test removed" claims on moved tests (using before/ in inputDir).
  const inDir = path.join(tmp, 'in-moved');
  fs.mkdirSync(path.join(inDir, 'before', 'scripts', 'checks'), { recursive: true });
  fs.writeFileSync(path.join(inDir, 'files.json'), '[]');
  fs.writeFileSync(path.join(inDir, 'before', 'scripts', 'checks', 'alpha.test.mjs'), [
    'import test from "node:test";',
    'import assert from "node:assert/strict";',
    'test("stays in alpha", () => { assert.equal(1, 1); });',
    'test("moves to beta", () => { assert.equal(2, 2); assert.equal(3, 3); });',
  ].join('\n') + '\n');
  const partMoved = partitionNoiseFindings([
    { path: 'scripts/checks/alpha.test.mjs', line: 1, title: 'Test `moves to beta` was removed', why: 'Existing test deleted.', severity: 'high' },
  ], {
    files: ['scripts/checks/alpha.test.mjs', 'scripts/checks/beta.test.mjs'],
    cwd: path.join(tmp, 'moved'),
    deterministic: movedRes,
    inputDir: inDir,
  });
  assert.deepEqual(partMoved.kept, []);
  assert.match(partMoved.dropped[0]?.reason || '', /^No change:.*moves to beta.*moved/);
}));

test('rule 2 (real bugs): skipping or deleting an existing base test (or stripping asserts while moving) is still caught', () => withTmp((tmp) => {
  // 2a. Skipping an existing base test (test.skip + t.skip inside existing test + test.only isolating existing tests).
  const skippedRes = runDiffAnalyzers(path.join(tmp, 'skip-base'), {
    'scripts/checks/core.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("base one", () => { assert.equal(1, 1); });',
      'test("base two", () => { assert.equal(2, 2); });',
      'test("base three", () => { assert.equal(3, 3); });',
    ].join('\n') + '\n',
  }, {
    'scripts/checks/core.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test.skip("base one", () => { assert.equal(1, 1); });',
      'test("base two", (t) => { t.skip("flaky"); assert.equal(2, 2); });',
      'test.only("brand new isolated", () => { assert.equal(9, 9); });',
      'test("base three", () => { assert.equal(3, 3); });',
    ].join('\n') + '\n',
  });
  const skipFindings = skippedRes.certain.filter((f) => f.ruleId === 'test-integrity');
  assert.equal(skipFindings.length, 3, `expected 3 skip/only findings, got: ${JSON.stringify(skipFindings)}`);

  // 2b. Actually deleting a base test.
  const deletedRes = runDiffAnalyzers(path.join(tmp, 'del-base'), {
    'scripts/checks/core.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("keep me", () => { assert.equal(1, 1); });',
      'test("deleted base test", () => { assert.equal(2, 2); });',
    ].join('\n') + '\n',
  }, {
    'scripts/checks/core.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("keep me", () => { assert.equal(1, 1); });',
    ].join('\n') + '\n',
  });
  const delFindings = deletedRes.heuristic.filter((f) => f.ruleId === 'test-integrity' && /removed/i.test(f.title));
  assert.equal(delFindings.length, 1);
  assert.match(delFindings[0].why, /deleted base test/);

  // 2c. Moving a base test to another file while silently stripping its assertions is STILL caught.
  const strippedMoveRes = runDiffAnalyzers(path.join(tmp, 'strip-move'), {
    'scripts/checks/a.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("moved but weakened", () => {',
      '  assert.equal(1, 1);',
      '  assert.equal(2, 2);',
      '});',
    ].join('\n') + '\n',
  }, {
    'scripts/checks/a.test.mjs': 'import test from "node:test";\n',
    'scripts/checks/b.test.mjs': [
      'import test from "node:test";',
      'import assert from "node:assert/strict";',
      'test("moved but weakened", () => {',
      '  assert.equal(1, 1);',
      '});',
    ].join('\n') + '\n',
  });
  assert.equal(strippedMoveRes.heuristic.filter((f) => f.ruleId === 'test-integrity' && /removed/i.test(f.title)).length, 1);

  // 2d. Moving a base test to a brand-new file and skipping it there is STILL caught.
  const movedSkipRes = runDiffAnalyzers(path.join(tmp, 'move-skip'), {
    'scripts/checks/a.test.mjs': 'import test from "node:test";\ntest("old test", () => {});\n',
  }, {
    'scripts/checks/a.test.mjs': 'import test from "node:test";\n',
    'scripts/checks/b.test.mjs': 'import test from "node:test";\ntest.skip("old test", () => {});\n',
  });
  assert.equal(movedSkipRes.certain.filter((f) => f.ruleId === 'test-integrity').length, 1);
  assert.equal(extractTestBlocks('test("one", () => { assert.ok(1); });').length, 1);
}));

// ================================================================================================
// 3. Order-irrelevant lists: "sort this list" / "keep alphabetical order" / readdir
// ================================================================================================
test('rule 3 (false alarms): order-irrelevant readdir, Sets, lookup maps, and allowlists are dropped', () => withTmp((tmp) => {
  // Deterministic readdir false alarms from PR #88, PR #113, and PR #114.
  const src = [
    'import fs from "node:fs";',
    'import path from "node:path";',
    'import assert from "node:assert/strict";',
    'export function dirSize(dir) {', // PR #88: only summing file sizes
    '  let total = 0;',
    '  for (const f of fs.readdirSync(dir)) {',
    '    total += fs.statSync(path.join(dir, f)).size;',
    '  }',
    '  return total;',
    '}',
    'export function hasIndex(dir) {', // PR #88 second review: only .length and .includes
    '  const entries = fs.readdirSync(dir);',
    '  return entries.length > 0 && entries.includes("index.js");',
    '}',
    'export function checkSingle(dir) {', // PR #113: compared against 1-element list
    '  assert.deepEqual(fs.readdirSync(dir), ["only-one.txt"]);',
    '}',
    'export function checkEach(dir) {', // PR #114: each entry checked independently
    '  const files = fs.readdirSync(dir);',
    '  for (const f of files) {',
    '    assert.ok(fs.statSync(path.join(dir, f)).size >= 0);',
    '  }',
    '}',
    'export function collectSorted(dir) {', // collected and sorted before returning
    '  const out = [];',
    '  for (const f of fs.readdirSync(dir)) out.push(f);',
    '  return out.sort();',
    '}',
    'export function inSet(dir, name) {', // wrapped in Set
    '  const s = new Set(fs.readdirSync(dir));',
    '  return s.has(name);',
    '}',
  ].join('\n') + '\n';

  const detRes = runDiffAnalyzers(path.join(tmp, 'readdir-ok'), { 'lib/dirs.js': '// init\n' }, { 'lib/dirs.js': src });
  const detOrder = [...detRes.certain, ...detRes.heuristic].filter((f) => f.ruleId === 'determinism');
  assert.deepEqual(detOrder, [], `order-independent readdir uses must not trigger determinism: ${JSON.stringify(detOrder)}`);
  assert.ok(detRes.dropped.filter((d) => d.ruleId === 'determinism').length >= 5);
  for (const d of detRes.dropped) assert.match(d.reason, /^No change:/);

  // Model "sort this list" / "keep alphabetical order" findings on Set, Map, lookup object, and allowlist array.
  const listFile = [
    'const SKIP_DIRS = new Set([',
    '  "node_modules",',
    '  ".git",',
    '  "dist",',
    ']);',
    'const LABELS = new Map([',
    '  ["win32", "Windows"],',
    '  ["darwin", "macOS"],',
    '  ["linux", "Linux"],',
    ']);',
    'const MIME_MAP = {',
    '  png: "image/png",',
    '  css: "text/css",',
    '  js: "text/javascript",',
    '};',
    'const ALLOWED_ROLES = ["write", "admin", "maintain"];',
    'export function check(dir, plat, ext, role) {',
    '  if (SKIP_DIRS.has(dir)) return false;',
    '  if (!ALLOWED_ROLES.includes(role)) return false;',
    '  return `${LABELS.get(plat)} ${MIME_MAP[ext]}`;',
    '}',
  ].join('\n') + '\n';
  put(tmp, { 'lib/lists.js': listFile });

  const sortFalseAlarms = [
    { path: 'lib/lists.js', line: 2, title: 'Keep alphabetical order in `SKIP_DIRS`', why: 'Sort this Set alphabetically.', severity: 'low' },
    { path: 'lib/lists.js', line: 7, title: 'Sort this list of platform entries in `LABELS`', why: 'Map entries are not in alphabetical order.', severity: 'low' },
    { path: 'lib/lists.js', line: 12, title: 'Keep `MIME_MAP` keys in alphabetical order', why: 'Sort the keys alphabetically.', severity: 'low' },
    { path: 'lib/lists.js', line: 16, title: 'Sort this list `ALLOWED_ROLES`', why: 'Allowlist array should be sorted alphabetically.', severity: 'low' },
  ];
  const { kept, dropped } = partitionNoiseFindings(sortFalseAlarms, { files: ['lib/lists.js'], cwd: tmp });
  assert.deepEqual(kept, [], `order-irrelevant sort claims must drop: ${JSON.stringify(kept)}`);
  assert.equal(dropped.length, 4);
  for (const d of dropped) {
    assert.equal(d.filterRule, 'order-irrelevant');
    assert.match(d.reason, /^No change:/);
  }
}));

test('rule 3 (real bugs): unsorted lists that are shown, written, returned, indexed or compared in order stay', () => withTmp((tmp) => {
  // Real unsorted readdir cases (including PR #88's real finding: folder list shown unsorted).
  const badDirSrc = [
    'import fs from "node:fs";',
    'import assert from "node:assert/strict";',
    'export function listFolders(dir) {',
    '  return fs.readdirSync(dir);',
    '}',
    'export function renderFolders(dir, el) {',
    '  const items = fs.readdirSync(dir);',
    '  el.textContent = items.join("\\n");',
    '}',
    'export function firstFile(dir) {',
    '  const items = fs.readdirSync(dir);',
    '  return items[0];',
    '}',
    'export function compareTwo(dir) {',
    '  assert.deepEqual(fs.readdirSync(dir), ["a.txt", "b.txt"]);',
    '}',
  ].join('\n') + '\n';
  const detRes = runDiffAnalyzers(path.join(tmp, 'readdir-bad'), { 'lib/bad-dirs.js': '// init\n' }, { 'lib/bad-dirs.js': badDirSrc });
  const detOrder = detRes.heuristic.filter((f) => f.ruleId === 'determinism');
  assert.equal(detOrder.length, 4, `all 4 order-dependent readdir calls must be flagged, got ${detOrder.length}`);

  // Model "sort this list" finding on lists that ARE rendered/written in order MUST stay.
  const orderedFile = [
    'const MENU = ["Zoom", "Alpha", "Beta"];',
    'const MAP_RENDER = { z: 1, a: 2 };',
    'export function renderMenu() {',
    '  return MENU.map((x) => `<li>${x}</li>`).join("");',
    '}',
    'export function dumpKeys() {',
    '  return Object.keys(MAP_RENDER).join(",");',
    '}',
  ].join('\n') + '\n';
  put(tmp, { 'lib/ordered.js': orderedFile });

  const realSortFindings = [
    { path: 'lib/ordered.js', line: 1, title: 'Sort this list `MENU` before displaying', why: 'MENU is rendered in order.', severity: 'low' },
    { path: 'lib/ordered.js', line: 2, title: 'Sort keys of `MAP_RENDER`', why: 'Object.keys(MAP_RENDER) is joined without sorting.', severity: 'low' },
  ];
  assert.equal(listOrderIrrelevant(orderedFile, 1).irrelevant, false);
  assert.equal(listOrderIrrelevant(orderedFile, 2).irrelevant, false);
  assert.equal(checkSortFinding(realSortFindings[0], { cwd: tmp }).drop, false);
  const { kept, dropped } = partitionNoiseFindings(realSortFindings, { files: ['lib/ordered.js'], cwd: tmp });
  assert.deepEqual(dropped, []);
  assert.equal(kept.length, 2);
}));

// ================================================================================================
// 4 & 5. Auto-fix parse guard (JS/MJS/CJS, JSON, YAML workflows) + "No change" reporting
// ================================================================================================
test('rule 4 (broken fixes): JS, JSON and YAML parse checks reject broken files and keep valid ones', () => withTmp(async (tmp) => {
  // 4a. Direct validateFileSyntax & checkYamlSyntax on JS, MJS, CJS, JSON, and workflow YAML.
  put(tmp, {
    'good.js': 'export const add = (a, b) => a + b;\n',
    'bad.mjs': 'import { broken from "./x.mjs";\n', // like PR #86's broken import line
    'bad.cjs': 'module.exports = { a: 1,, };\n',
    'good.json': '{"ok": true, "n": 3}\n',
    'bad.json': '{"ok": true,}\n',
    '.github/workflows/good.yml': 'name: CI\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Run check\'s script\n        run: |\n          echo "ok"\n',
    '.github/workflows/bad-tab.yml': 'on: push\njobs:\n\ttest:\n    runs-on: ubuntu-latest\n',
    '.github/workflows/bad-quote.yml': 'name: "Unclosed\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n',
    '.github/workflows/bad-bracket.yml': 'on: push\njobs:\n  test:\n    runs-on: [self-hosted, linux\n',
    '.github/workflows/bad-no-jobs.yml': 'name: Missing Jobs\non: push\n',
  });

  assert.equal(validateFileSyntax(path.join(tmp, 'good.js'), 'good.js', { cwd: tmp }).ok, true);
  assert.equal(validateFileSyntax(path.join(tmp, 'bad.mjs'), 'bad.mjs', { cwd: tmp }).ok, false);
  assert.equal(validateFileSyntax(path.join(tmp, 'bad.cjs'), 'bad.cjs', { cwd: tmp }).ok, false);
  assert.equal(validateFileSyntax(path.join(tmp, 'good.json'), 'good.json', { cwd: tmp }).ok, true);
  assert.equal(validateFileSyntax(path.join(tmp, 'bad.json'), 'bad.json', { cwd: tmp }).ok, false);
  assert.equal(validateFileSyntax(path.join(tmp, '.github/workflows/good.yml'), '.github/workflows/good.yml', { cwd: tmp }).ok, true);
  for (const badWf of ['bad-tab.yml', 'bad-quote.yml', 'bad-bracket.yml', 'bad-no-jobs.yml']) {
    const r = validateFileSyntax(path.join(tmp, '.github/workflows', badWf), `.github/workflows/${badWf}`, { cwd: tmp });
    assert.equal(r.ok, false, `${badWf} must fail YAML sanity check`);
    assert.ok(r.error.length > 0);
  }
  // Every real workflow file in this repository must pass our YAML sanity check.
  for (const wf of fs.readdirSync(path.join(ROOT, '.github/workflows')).filter((f) => /\.ya?ml$/i.test(f))) {
    const text = fs.readFileSync(path.join(ROOT, '.github/workflows', wf), 'utf8');
    const r = checkYamlSyntax(text, { workflow: true });
    assert.equal(r.ok, true, `.github/workflows/${wf}: ${r.error}`);
  }

  // 4b. runVerificationChecks catches broken JSON and YAML in addition to JS.
  const verBad = await runVerificationChecks({ repoDir: tmp, changedFiles: ['bad.json', '.github/workflows/bad-tab.yml'] });
  assert.equal(verBad.ok, false);
  assert.equal(verBad.results.find((r) => r.cmd === 'json-parse bad.json')?.ok, false);
  assert.equal(verBad.results.find((r) => r.cmd === 'yaml-check .github/workflows/bad-tab.yml')?.ok, false);

  const verGood = await runVerificationChecks({ repoDir: tmp, changedFiles: ['good.js', 'good.json', '.github/workflows/good.yml'] });
  assert.equal(verGood.ok, true);

  // 4c. createToolbox immediately throws away an edit that breaks a valid JS, JSON or YAML file, keeps disk clean,
  //     and records a "No change:" reason; valid edits succeed normally.
  const boxDir = path.join(tmp, 'box');
  put(boxDir, {
    'lib/a.mjs': 'import fs from "node:fs";\nexport const a = () => fs.existsSync(".");\n',
    'config.json': '{"enabled": true}\n',
    'settings.yml': 'name: demo\nitems:\n  - one\n',
  });
  const tb = createToolbox({ repoDir: boxDir, allowWrite: true });

  const brokenJs = await tb.execute('edit_file', { path: 'lib/a.mjs', old_string: 'import fs from "node:fs";', new_string: 'import fs from "node:fs' });
  assert.equal(brokenJs.ok, false);
  assert.match(brokenJs.output, /No change: discarded edit to lib\/a\.mjs/);
  assert.equal(fs.readFileSync(path.join(boxDir, 'lib/a.mjs'), 'utf8'), 'import fs from "node:fs";\nexport const a = () => fs.existsSync(".");\n', 'original JS restored');

  const brokenJson = await tb.execute('edit_file', { path: 'config.json', old_string: '{"enabled": true}', new_string: '{"enabled": true,}' });
  assert.equal(brokenJson.ok, false);
  assert.match(brokenJson.output, /No change: discarded edit to config\.json/);
  assert.equal(fs.readFileSync(path.join(boxDir, 'config.json'), 'utf8'), '{"enabled": true}\n', 'original JSON restored');

  const brokenYaml = await tb.execute('edit_file', { path: 'settings.yml', old_string: '  - one', new_string: '\t- one' });
  assert.equal(brokenYaml.ok, false);
  assert.match(brokenYaml.output, /No change: discarded edit to settings\.yml/);
  assert.equal(fs.readFileSync(path.join(boxDir, 'settings.yml'), 'utf8'), 'name: demo\nitems:\n  - one\n', 'original YAML restored');
  assert.equal(tb.changedFiles.size, 0, 'broken edits are not counted as changed files');
  assert.equal(tb.droppedEdits.length, 3);

  // Valid edits succeed and stick.
  const validJs = await tb.execute('edit_file', { path: 'lib/a.mjs', old_string: 'fs.existsSync(".")', new_string: 'fs.existsSync("..")' });
  assert.equal(validJs.ok, true, validJs.output);
  const validJson = await tb.execute('edit_file', { path: 'config.json', old_string: 'true', new_string: 'false' });
  assert.equal(validJson.ok, true, validJson.output);
  assert.deepEqual([...tb.changedFiles].sort(), ['config.json', 'lib/a.mjs']);
}));

test('rule 4 & 5 (auto-fix end-to-end): broken fix is thrown away with "No change:" and unfinished thoughts say "No change:"', () => withTmp(async (tmp) => {
  const mkFixRepo = (name) => {
    const repo = path.join(tmp, name, 'repo');
    const origin = path.join(tmp, name, 'origin.git');
    const work = path.join(tmp, name, 'fix');
    for (const d of [repo, origin, work]) fs.mkdirSync(d, { recursive: true });
    initRepo(repo);
    git(origin, 'init', '-q', '--bare', '-b', 'main');
    git(repo, 'remote', 'add', 'origin', origin);
    put(repo, { 'lib/undo.mjs': 'import fs from "node:fs";\nexport const run = () => fs.existsSync(".");\n' });
    commit(repo, 'main');
    git(repo, 'push', '-q', 'origin', 'main');
    git(repo, 'switch', '-q', '-c', 'feat');
    put(repo, { 'lib/undo.mjs': 'import fs from "node:fs";\nexport const run = () => !fs.existsSync(".");\n' });
    const sha = commit(repo, 'feat');
    git(repo, 'push', '-q', 'origin', 'feat');
    fs.writeFileSync(path.join(work, 'findings.jsonl'), `${JSON.stringify({ path: 'lib/undo.mjs', line: 2, title: 'Inverted check', body: 'Remove !', severity: 'high' })}\n`);
    return { repo, origin, work, sha };
  };

  const mockOllama = (onChat) => {
    let n = 0;
    return async (url, opts = {}) => {
      const p = new URL(url).pathname;
      const body = opts.body ? JSON.parse(opts.body) : null;
      let json = {};
      if (p === '/api/version') json = { version: '0.40.22' };
      else if (p === '/api/tags') json = { models: [{ name: 'comedy:4b', size: 3e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] };
      else if (p === '/api/ps') json = { models: [] };
      else if (p === '/api/show') json = { model_info: { 'x.context_length': 32768 }, capabilities: ['completion', 'tools'] };
      else if (p === '/api/chat') json = { model: 'comedy:4b', message: onChat(++n, body) };
      return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json };
    };
  };

  // Case A (PR #86): auto-fix breaks the import line of lib/undo.mjs, then claims it fixed it.
  // Must throw away the broken edit, keep the file clean, push nothing, and say "No change:" with the parse error.
  const a = mkFixRepo('broken-import');
  const postedA = [];
  const logsA = [];
  const resA = await runAutoFix({
    repoDir: a.repo, workDir: a.work, repo: 'o/r', pr: 86, sha: a.sha, branch: 'feat',
    config: { models: { default: 'comedy:4b' } }, env: {}, maxTurns: 3,
    onProgress: (e) => logsA.push(e.message),
    fetchImpl: mockOllama((n) => (n === 1
      ? { content: '', tool_calls: [{ function: { name: 'edit_file', arguments: { path: 'lib/undo.mjs', old_string: 'import fs from "node:fs";', new_string: 'import { fs from "node:fs";' } } }] }
      : { content: 'No change needed: I fixed the import line in lib/undo.mjs.' })),
    ghExec: (args, opts = {}) => { if (args.includes('POST') && String(args[1]).endsWith('/issues/86/comments')) postedA.push(JSON.parse(opts.input).body); return '{}'; },
  });
  assert.equal(resA.pushed, false);
  assert.deepEqual(resA.changedFiles, []);
  assert.equal(resA.droppedFixes.length, 1);
  assert.match(resA.droppedFixes[0].reason, /^No change: discarded edit to lib\/undo\.mjs.*no longer parses/);
  assert.equal(fs.readFileSync(path.join(a.repo, 'lib/undo.mjs'), 'utf8'), 'import fs from "node:fs";\nexport const run = () => !fs.existsSync(".");\n', 'file stayed intact');
  assert.equal(postedA.length, 1);
  assert.match(postedA[0], /No change: discarded edit to lib\/undo\.mjs/);
  assert.doesNotMatch(postedA[0], /I fixed the import line/, 'bogus fix report must not be posted');
  assert.ok(logsA.some((m) => /No change: discarded edit to lib\/undo\.mjs/.test(m)), 'logged with No change');

  // Case B (PR #88): model stops with only a first thought ("Let me read the rest of lib/github.js...") and no edit.
  assert.equal(unfinishedThought('Let me read the rest of lib/github.js to see how forgetGh works.'), true);
  assert.equal(unfinishedThought('No change needed: forgetGh is already defined on line 10.'), false);
  const b = mkFixRepo('unfinished');
  const postedB = [];
  const resB = await runAutoFix({
    repoDir: b.repo, workDir: b.work, repo: 'o/r', pr: 88, sha: b.sha, branch: 'feat',
    config: { models: { default: 'comedy:4b' } }, env: {}, maxTurns: 1,
    fetchImpl: mockOllama(() => ({ content: 'Let me read the rest of lib/undo.mjs to inspect how run() works.' })),
    ghExec: (args, opts = {}) => { if (args.includes('POST') && String(args[1]).endsWith('/issues/88/comments')) postedB.push(JSON.parse(opts.input).body); return '{}'; },
  });
  assert.equal(resB.pushed, false);
  assert.equal(postedB.length, 1);
  assert.match(postedB[0], /No change: the model stopped without editing any files/);
  assert.doesNotMatch(postedB[0], /Let me read the rest/);
}));

test('rule 5 (review summary & log): dropped findings appear in the review log and summary with "No change:" and reason', () => withTmp(async (tmp) => {
  const repo = path.join(tmp, 'repo');
  initRepo(repo);
  put(repo, {
    'CLAUDE.md': '# Rules\n',
    'REVIEW.md': '# Review rules\n',
    'lib/app.js': 'const globalRoot = ".";\nexport const getRoot = () => globalRoot;\n',
  });
  commit(repo, 'main');
  git(repo, 'switch', '-q', '-c', 'feat');
  put(repo, {
    'lib/app.js': [
      'import fs from "node:fs";',
      'const globalRoot = ".";',
      'const ALLOWLIST = ["z", "a"];',
      'export function check(dir, x) {',
      '  const n = fs.readdirSync(dir).length;',
      '  return n > 0 && ALLOWLIST.includes(x) ? globalRoot : "";',
      '}',
    ].join('\n') + '\n',
  });
  commit(repo, 'feat');

  const dir = path.join(tmp, 'work');
  prepare(dir, { localOnly: true, cwd: repo, main: 'main', env: {} });
  await analyze(dir, { cwd: repo });

  const logs = [];
  const fetchImpl = async (url, opts = {}) => {
    const p = new URL(url).pathname;
    const body = opts.body ? JSON.parse(opts.body) : null;
    let json = {};
    if (p === '/api/version') json = { version: '0.40.22' };
    else if (p === '/api/tags') json = { models: [{ name: 'coder:30b', size: 18e9, details: { parameter_size: '30B', context_length: 32768 }, capabilities: ['completion', 'tools'] }] };
    else if (p === '/api/ps') json = { models: [] };
    else if (p === '/api/show') json = { model_info: { 'x.context_length': 32768 }, capabilities: ['completion', 'tools'] };
    else if (p === '/api/chat') {
      if (body.format?.required?.includes('verdicts')) json = { model: 'coder:30b', message: { content: JSON.stringify({ verdicts: [] }) } };
      else {
        json = {
          model: 'coder:30b',
          message: {
            content: JSON.stringify({
              files_read: ['lib/app.js'],
              findings: [
                { path: 'lib/app.js', line: 6, title: '`globalRoot` is not declared in this file', why: 'Missing declaration.', severity: 'high' },
                { path: 'lib/app.js', line: 3, title: 'Sort this list `ALLOWLIST`', why: 'Keep alphabetical order.', severity: 'low' },
              ],
            }),
          },
        };
      }
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json };
  };

  const res = await review(dir, {
    config: { reviewMode: 'hybrid', models: { default: 'coder:30b' } },
    cwd: repo, env: {}, fetchImpl,
    onProgress: (e) => logs.push(e),
  });
  assert.equal(res.verdicts.confirmed.length, 0);
  // 1 deterministic drop (readdirSync.length) + 2 model noise-filter drops (globalRoot + ALLOWLIST).
  assert.equal(res.verdicts.dropped.length, 3);
  assert.equal(logs.filter((l) => l.stage === 'filter' && /No change:/.test(l.message)).length, 3);

  const posted = post(dir, { dryRun: true, cwd: repo, env: {} });
  assert.equal(posted.dropped.length, 3);
  assert.match(posted.summaryBody, /<details><summary>Left out \(3\)<\/summary>/);
  assert.match(posted.summaryBody, /dropped without a model\. No change:.*globalRoot.*line 2/);
  assert.match(posted.summaryBody, /dropped without a model\. No change:.*ALLOWLIST/);
  assert.match(posted.summaryBody, /dropped without a model\. No change:.*directory listing/);

  // renderSummary also handles direct dropped input cleanly without breaking existing shape.
  const direct = renderSummary({
    sha: 'a'.repeat(40),
    files: ['lib/app.js'],
    reviewers: [1],
    dropped: [{ path: 'lib/app.js', line: 6, title: '`globalRoot` is not declared', verdict: 'filtered', reason: 'No change: `globalRoot` is declared on line 2 of `lib/app.js`.' }],
  });
  assert.match(direct, /Left out \(1\)/);
  assert.match(direct, /No change: `globalRoot` is declared on line 2/);
}));
