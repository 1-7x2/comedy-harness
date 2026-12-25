// Checks for scripts/release/big-change.mjs: the rule that decides whether a pull request runs the full test suite
// before merging, and that .github/workflows/build.yml wires the "big" job's output into the tests job's condition.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bigChange, parseNumstat, isAppCode, CORE_FILES, LIMITS } from '../release/big-change.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const yml = () => fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build.yml'), 'utf8').replace(/\r\n/g, '\n');
// numstat text from [added, deleted, file] triples, the way git diff --numstat writes them.
const stat = (...rows) => rows.map(([a, d, f]) => `${a}\t${d}\t${f}`).join('\n') + '\n';

test('app code is what ships and runs; tests, docs, translations, Comedy Agent and workflows are not', () => {
  for (const f of ['server.js', 'cli.js', 'lib/office/docx.js', 'public/app.js', 'public/turnloop.js', 'electron/main.js']) assert.ok(isAppCode(f), f);
  for (const f of ['public/i18n/de.json', 'scripts/i18n/de.txt', 'scripts/checks/x.test.mjs', 'scripts/comedy-agent/cli.mjs', 'scripts/release/plan.mjs', 'README.md', 'docs/en/x.md', '.github/workflows/build.yml', 'package.json']) assert.ok(!isAppCode(f), f);
  assert.ok(isAppCode('lib\\office\\docx.js'), 'backslashes count too');
  assert.ok(isAppCode('rust/chess.rs'), 'built into public/fast.wasm, it runs in the app'); assert.ok(!isAppCode('rust/README.md'));
});

test('parseNumstat reads added/deleted/file, binaries as zero lines, and renames under their new name', () => {
  assert.deepEqual(parseNumstat('12\t3\tlib/a.js\n'), [{ added: 12, deleted: 3, file: 'lib/a.js' }]);
  assert.deepEqual(parseNumstat('-\t-\tlib/img.png\n'), [{ added: 0, deleted: 0, file: 'lib/img.png' }], 'a binary is a file with no lines');
  assert.deepEqual(parseNumstat('0\t0\tlib/{old => new}.js\n'), [{ added: 0, deleted: 0, file: 'lib/new.js' }], 'a brace rename');
  assert.deepEqual(parseNumstat('1\t1\told.js => lib/new.js\n'), [{ added: 1, deleted: 1, file: 'lib/new.js' }], 'a whole-path rename');
  assert.deepEqual(parseNumstat('2\t0\tdocs/my file.md\n'), [{ added: 2, deleted: 0, file: 'docs/my file.md' }], 'spaces in the name');
  assert.deepEqual(parseNumstat('\n  \n'), [], 'blank lines are skipped');
});

test('a docs-only, translation-only or Comedy Agent-only pull request is not big', () => {
  assert.equal(bigChange(stat([1, 1, 'README.md'], [40, 0, 'docs/en/guide.md'], [2, 2, 'CONTRIBUTING.md'])).big, false, 'docs only');
  const translation = [];
  for (const code of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) {
    translation.push([200, 50, `public/i18n/${code}.json`], [200, 50, `scripts/i18n/${code}.txt`], [30, 10, `README.${code}.md`]);
  }
  assert.equal(bigChange(stat(...translation)).big, false, 'a translation-only change touches no app code');
  assert.equal(bigChange(stat([300, 40, 'scripts/comedy-agent/review-engine.mjs'], [80, 10, '.github/workflows/comedy-agent-review.yml'], [120, 0, 'scripts/checks/comedy-agent.test.mjs'])).big, false, 'Comedy Agent only');
});

test('one small fix is not big, even in a core file', () => {
  assert.equal(bigChange(stat([1, 0, 'cli.js'], [76, 0, 'scripts/checks/x.test.mjs'])).big, false, '#87: one cli.js line');
  assert.equal(bigChange(stat([5, 0, 'cli.js'], [82, 0, 'scripts/checks/x.test.mjs'])).big, false, '#82');
  assert.equal(bigChange(stat([13, 0, 'public/app.js'], [40, 0, 'scripts/checks/x.test.mjs'], [51, 0, 'scripts/release/files.mjs'], [12, 0, 'README.md'])).big, false, '#112: 13 core lines, 22 files but only 5 app-code files');
  assert.equal(bigChange(stat([16, 0, 'lib/a.js'], [20, 0, 'scripts/checks/x.test.mjs'])).big, false, '#114');
});

test('a lot of app code is big: over 350 changed app-code lines', () => {
  const r = bigChange(stat([400, 0, 'lib/a.js']));
  assert.equal(r.big, true);
  assert.equal(r.appLines, 400);
  assert.match(r.reasons.join('; '), /app-code lines/);
  // The big pull requests, by their app-code line counts (git diff --numstat <merge>^1 <merge>).
  for (const [pr, lines] of [[86, 4459], [90, 1027], [91, 3322], [92, 735], [93, 397], [94, 828], [95, 642], [96, 815], [105, 1286], [106, 883], [111, 1726]]) {
    assert.equal(bigChange(stat([lines, 0, 'lib/a.js'])).big, true, `#${pr}`);
  }
  assert.equal(bigChange(stat([350, 0, 'lib/a.js'])).big, false, 'exactly 350 is not over the limit');
  assert.equal(bigChange(stat([205, 0, 'lib/a.js'])).big, false, '#100 stays under');
});

test('a substantial change to the core files is big even when it is small overall: #113', () => {
  const r = bigChange(stat([27, 0, 'server.js'], [14, 0, 'public/app.js'], [3, 0, 'cli.js'], [112, 0, 'scripts/checks/x.test.mjs'], [103, 0, 'scripts/installer/windows.mjs'], [20, 0, 'README.md']));
  assert.equal(r.big, true);
  assert.equal(r.appLines, 44, 'only 44 app-code lines, under the line limit');
  assert.equal(r.coreLines, 44);
  assert.equal(r.appFiles, 3, 'under the file limit');
  assert.match(r.reasons.join('; '), /core-file lines/);
  assert.equal(bigChange(stat([25, 0, 'server.js'])).big, true, 'exactly 25 core lines fires');
  assert.equal(bigChange(stat([24, 0, 'server.js'])).big, false, '24 does not');
  assert.deepEqual(CORE_FILES, ['server.js', 'public/app.js', 'cli.js', 'public/turnloop.js']);
});

test('a wide change is big: more than 15 app-code files', () => {
  const rows = Array.from({ length: 16 }, (_, i) => [1, 0, `lib/f${i}.js`]);
  const r = bigChange(stat(...rows));
  assert.equal(r.big, true);
  assert.equal(r.appFiles, 16);
  assert.equal(r.appLines, 16, 'barely any lines, but wide');
  assert.match(r.reasons.join('; '), /app-code files/);
  assert.equal(bigChange(stat(...Array.from({ length: 15 }, (_, i) => [1, 0, `lib/f${i}.js`]))).big, false, 'exactly 15 is not over');
});

test('the limits are the calibrated ones', () => {
  assert.deepEqual(LIMITS, { appLines: 350, coreLines: 25, appFiles: 15 });
});

test('build.yml wires the big job output into the tests condition, and keeps the rest working', () => {
  const w = yml();
  const big = w.slice(w.indexOf('\n  big:'), w.indexOf('\n  # Full test suite'));
  assert.match(big, /outputs:\n      big: \$\{\{ steps\.decide\.outputs\.big \}\}/, 'the job exposes the decision');
  assert.match(big, /run: node scripts\/release\/big-change\.mjs/);
  assert.match(big, /BASE: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.match(big, /HEAD: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
  assert.match(big, /fetch-depth: 0/, 'enough history for the merge base');
  assert.match(big, /uses: actions\/checkout@[0-9a-f]{40} # v\d+(\.\d+)*$/m, 'the checkout is pinned');
  assert.doesNotMatch(big, /: write/, 'the decision job writes nothing');

  const tests = w.slice(w.indexOf('\n  tests:'), w.indexOf('\n  windows:'));
  assert.match(tests, /needs: big/);
  assert.match(tests, /if: github\.event_name != 'pull_request' \|\| needs\.big\.outputs\.big == 'true'/, 'not a pull request, or a big one');
  assert.match(tests, /os: \["windows-latest", "ubuntu-latest", "macos-latest"\]/, 'the same three systems as after a merge');

  const release = w.slice(w.indexOf('\n  release:'));
  assert.match(release, /needs: \[plan, tests, windows, linux, macos\]/, 'the release job is unchanged');
  assert.match(release, /github\.event_name == 'pull_request' \|\| needs\.tests\.result == 'success'/);
  assert.match(w, /group: build-\$\{\{ github\.event\.pull_request\.number/, 'concurrency is unchanged');
});
