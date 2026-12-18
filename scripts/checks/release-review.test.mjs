// Checks for the GitHub workflows' own scripts: which version a run releases (scripts/release/plan.mjs), whether a
// release is complete (files.mjs), and the deterministic core of ComedyAgent Review
// (scripts/comedy-agent/review-engine.mjs): what has to be read, that every step really happened, and what is written on GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planRelease, nextVersion, bumpFrom, parseLabels, readTags, renderPlanSummary } from '../release/plan.mjs';
import { releaseFiles, checkFiles, sumsText, releaseNotes } from '../release/files.mjs';
import { splitDiff, filesToReview, isGenerated, noteLines, noteLine, readReviewer, mergeFindings, readVerdicts, renderSummary, renderNote, lastReviewed, quiet, MARK, earlierNotes, uncheckedFiles, writeBefore } from '../comedy-agent/review-engine.mjs';
import { appVersion, checkReleaseUpdate } from '../../lib/selfupdate.js';
import { failedChecks, failedFiles, knownFor, judge } from '../ci-checks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const workflow = (name) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8').replace(/\r\n/g, '\n');

test('a merge to main publishes the next version; a pull request and a manual run publish nothing', () => {
  const tags = ['v1.0.0', 'v1.0.10', 'v1.0.9'];
  assert.deepEqual(planRelease({ event: 'push', ref: 'refs/heads/main', tags }), { version: '1.0.11', tag: 'v1.0.11', publish: true });
  assert.deepEqual(planRelease({ event: 'pull_request', ref: 'refs/pull/61/merge', tags }), { version: '1.0.11', tag: 'v1.0.11', publish: false });
  assert.equal(planRelease({ event: 'workflow_dispatch', ref: 'refs/heads/main', tags }).publish, false);
  assert.equal(planRelease({ event: 'push', ref: 'refs/heads/some-branch', tags }).publish, false);
  assert.deepEqual(planRelease({ event: 'push', ref: 'refs/tags/v2.0.0', tags }), { version: '2.0.0', tag: 'v2.0.0', publish: true });
  assert.throws(() => planRelease({ event: 'push', ref: 'refs/tags/vNext', tags }), /not a version tag/);
  assert.equal(planRelease({ event: 'push', ref: 'refs/heads/main', tags, tagsHere: ['v1.0.10'] }).version, '1.0.10', 'the same commit again keeps its version');
});

test('labels and package.json can make a bigger jump', () => {
  assert.equal(bumpFrom(['bug', 'release/minor']), 'minor');
  assert.equal(bumpFrom(['release/minor', 'Release/Major']), 'major');
  assert.deepEqual(parseLabels('release/minor release/major\nbug,extra'), ['release/minor', 'release/major', 'bug', 'extra']);
  assert.equal(bumpFrom('release/minor release/major'), 'major', 'space-separated RELEASE_LABELS work');
  assert.equal(nextVersion({ tags: ['v1.4.7'], bump: 'minor' }), '1.5.0');
  assert.equal(nextVersion({ tags: ['v1.4.7'], bump: 'major' }), '2.0.0');
  assert.equal(nextVersion({ tags: ['v1.4.7'], pkgVersion: '1.0.0' }), '1.4.8');
  assert.equal(nextVersion({ tags: ['v1.4.7'], pkgVersion: '3.0.0' }), '3.0.0');
  assert.equal(nextVersion({ tags: [], pkgVersion: '1.0.0' }), '1.0.0');
  const summary = renderPlanSummary({ plan: { version: '1.5.0', tag: 'v1.5.0', publish: true }, lastTag: 'v1.4.7', bump: 'minor', labels: 'release/minor', event: 'push', ref: 'refs/heads/main' });
  assert.match(summary, /### Release Plan/);
  assert.match(summary, /`1\.5\.0` \(`v1\.5\.0`\)/);
  assert.match(summary, /`release\/minor`/);
});

test('tags are read from git ls-remote, with the commit an annotated tag points at', () => {
  const a = 'a'.repeat(40); const b = 'b'.repeat(40); const c = 'c'.repeat(40);
  const text = `${a}\trefs/tags/v1.0.0\n${b}\trefs/tags/v1.1.0\n${c}\trefs/tags/v1.1.0^{}\n${c}\trefs/tags/very-old\n${c}\trefs/tags/v1.2.0-rc1\n`;
  assert.deepEqual(readTags(text, c), { tags: ['v1.0.0', 'v1.1.0'], tagsHere: ['v1.1.0'] });
});

test('a release needs every file, big enough, with a checksum', () => {
  const version = '1.0.5';
  const files = Object.values(releaseFiles(version)).flat().map((name) => ({ name, size: 120e6, sha256: 'a'.repeat(64) }));
  assert.equal(files.length, 9);
  assert.deepEqual(checkFiles(version, files), []);
  assert.match(checkFiles(version, files.slice(1)).join(), /win32-x64\.zip is missing/);
  assert.match(checkFiles('1.0.6', files).join(), /Setup 1\.0\.6\.exe is missing.*Setup 1\.0\.5\.exe isn't one of/);
  assert.match(checkFiles(version, files.map((f, i) => (i ? f : { ...f, size: 2000 }))).join(), /too small/);
  assert.equal(sumsText(files).split('\n').length, 10);
  assert.match(sumsText(files), /^a{64} {2}Comedy Harness Setup 1\.0\.5\.exe$/m);
  const notes = releaseNotes(version);
  for (const f of files) assert.ok(notes.includes(f.name.replace(/ /g, '.')), `the notes name ${f.name} as GitHub does`);
});

test('the version a copy shows comes from its build', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-version-'));
  try {
    assert.equal(appVersion(tmp), '1.0.0');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    fs.mkdirSync(path.join(tmp, 'build'));
    const stamp = (version) => fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ version, commit: 'a'.repeat(40) }));
    stamp('1.0.12');
    assert.equal(appVersion(tmp), '1.0.12');
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.1.0' }));
    assert.equal(appVersion(tmp), '1.1.0', 'an older stamp next to newer source');
    stamp('nonsense');
    assert.equal(appVersion(tmp), '1.1.0');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /const APP_VERSION = '/, 'never a fixed number: every release would look newer forever');
});

test('a failed run that is not about the release commit does not hide the release', async () => {
  const sha = 'b'.repeat(40);
  const check = (name, conclusion, suite) => ({ name, status: 'completed', conclusion, check_suite: { id: suite } });
  const request = (runs, checkRuns) => async (p) => {
    if (p.includes('/releases')) return [{ tag_name: 'v1.0.1', assets: [{ name: 'Comedy.Harness-win32-x64.zip', size: 1, browser_download_url: 'https://x/z' }, { name: 'SHA256SUMS', size: 1, browser_download_url: 'https://x/s' }] }];
    if (p.includes('/compare/')) return { status: 'ahead', files: [{ filename: 'a' }] };
    if (p.includes('/actions/runs')) return { workflow_runs: runs };
    if (p.includes('/check-runs')) return { check_runs: checkRuns };
    if (p.endsWith('/status')) return { statuses: [] };
    return { sha };
  };
  const ask = (runs, checkRuns) => checkReleaseUpdate({ local: { commit: 'a'.repeat(40), repo: 'x/y' }, request: request(runs, checkRuns), platform: 'win32', arch: 'x64', currentVersion: '1.0.0' });
  const build = { name: 'Build setups', event: 'push', status: 'completed', conclusion: 'success', check_suite_id: 1 };
  const triage = { name: 'Triage', event: 'schedule', status: 'completed', conclusion: 'failure', check_suite_id: 2 };
  assert.equal((await ask([build, triage], [check('windows', 'success', 1), check('close-quiet', 'failure', 2)])).state, 'available');
  assert.equal((await ask([{ ...build, conclusion: 'failure' }], [check('windows', 'failure', 1)])).state, 'failed', 'its own builds still count');
});

// ------------------------------------------------------------------------------------------------ the review
const patch = (file, hunk = '@@ -10,3 +10,4 @@ function x() {\n a\n-b\n+c\n+d\n e\n', index = '1111111..2222222') => `diff --git a/${file} b/${file}\nindex ${index} 100644\n--- a/${file}\n+++ b/${file}\n${hunk}`;

test('review: one patch per file, without generated files and translations', () => {
  const diff = patch('lib/a.js') + patch('docs/de/install.md') + patch('docs/en/install.md') + patch('scripts/i18n/de.txt') + patch('scripts/i18n/en.txt') + patch('public/i18n/de.json')
    + 'diff --git a/old.js b/old.js\ndeleted file mode 100644\nindex 1..0\n--- a/old.js\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-a\n-b\n'
    + 'diff --git a/a.js b/b.js\nsimilarity index 100%\nrename from a.js\nrename to b.js\n';
  const files = splitDiff(diff);
  assert.deepEqual(files.map((f) => f.path), ['lib/a.js', 'docs/de/install.md', 'docs/en/install.md', 'scripts/i18n/de.txt', 'scripts/i18n/en.txt', 'public/i18n/de.json', 'old.js', 'b.js']);
  assert.deepEqual([files[0].added, files[0].removed, files[6].added, files[6].removed], [2, 1, 0, 2]);
  assert.deepEqual(filesToReview(files).map((f) => f.path), ['lib/a.js', 'docs/en/install.md', 'scripts/i18n/en.txt', 'old.js', 'b.js']);
  for (const f of ['public/vendor/katex.js', 'README.zh-CN.md', 'build/icon.ico', 'package-lock.json']) assert.ok(isGenerated(f), f);
  for (const f of ['README.md', 'scripts/i18n/build.mjs', 'public/i18n.js', '.github/workflows/build.yml']) assert.ok(!isGenerated(f), f);
});

test('review: a later push only reviews files whose own change is different, also after merging main', () => {
  const before = splitDiff(patch('a.js') + patch('b.js'));
  const moved = splitDiff(patch('a.js', '@@ -110,3 +110,4 @@ function y() {\n a\n-b\n+c\n+d\n e\n', '3333333..4444444') + patch('b.js', '@@ -10,3 +10,4 @@\n a\n-b\n+c\n+different\n e\n') + patch('new.js'));
  assert.deepEqual(filesToReview(moved, before).map((f) => f.path), ['b.js', 'new.js']);
  assert.deepEqual(filesToReview(before, before), []);
});

test('review: a note only goes on a line GitHub accepts', () => {
  const p = patch('a.js');
  assert.deepEqual([...noteLines(p)], [10, 11, 12, 13]);
  assert.equal(noteLine(p, 12), 12);
  assert.equal(noteLine(p, 16), 13, 'the nearest line of the diff');
  assert.equal(noteLine(p, 300), 0, 'too far away: it goes in the summary');
  assert.equal(noteLine('', 3), 0);
});

test('review: an unread file, no answer and a missing verdict are all noticed', () => {
  const find = { path: './lib/a.js', line: 12, title: 'Wrong sign', why: 'x is negative', severity: 'high' };
  const one = JSON.stringify({ files_read: ['lib/a.js'], findings: [find, { title: '', why: 'nothing' }] });
  const r = readReviewer([one], ['lib/a.js', 'lib/b.js']);
  assert.deepEqual([r.answered, r.missing, r.findings.length, r.findings[0].path], [true, ['lib/b.js'], 1, 'lib/a.js']);
  assert.deepEqual(readReviewer([one, JSON.stringify({ files_read: ['lib/b.js'], findings: [] })], ['lib/a.js', 'lib/b.js']).missing, [], 'the second pass adds to the first');
  assert.deepEqual([readReviewer(['', 'not json'], ['a']).answered, readReviewer([], ['a']).missing], [false, ['a']]);

  const list = mergeFindings([{ reviewer: 'bugs', findings: r.findings }, { reviewer: 'fit', findings: [{ ...r.findings[0], line: 13, title: 'Sign is wrong', why: 'callers' }, { path: 'lib/b.js', line: 1, title: 'Leak', why: 'timer', severity: 'low' }] }]);
  assert.deepEqual(list.map((f) => [f.id, f.by.join('+')]), [[1, 'bugs+fit'], [2, 'fit']]);
  assert.match(list[0].why, /Also: Sign is wrong/);

  const v = readVerdicts([JSON.stringify({ verdicts: [{ id: 1, verdict: 'confirmed', reason: 'seen' }, { id: 2, verdict: 'maybe', reason: 'hm' }] })], list);
  assert.deepEqual([v.confirmed.length, v.leftOut.length, v.missing], [1, 0, [2]]);
  assert.deepEqual(readVerdicts([], list).missing, [1, 2]);
});

test('review: the summary says what was left out and why, and never pings anyone', () => {
  const f = { path: 'a.js', line: 3, title: 'Wrong | sign', why: 'ask @someone', severity: 'high', by: ['bugs'] };
  const body = renderSummary({ sha: 'a'.repeat(40), files: [1, 2], reviewers: [1, 2, 3, 4], confirmed: [f], leftOut: [{ ...f, title: 'Race', verdict: 'wrong', reason: 'the lock holds' }] });
  assert.match(body, /4 reviewers read 2 changed files/);
  assert.match(body, /\*\*1 confirmed\*\*, 1 left out/);
  assert.match(body, /Race.*not a problem\. the lock holds/);
  assert.match(body, /Wrong \\\| sign/);
  assert.ok(!/@someone/.test(renderNote(f)) && /@​someone/.test(renderNote(f)));
  assert.equal(quiet('a <!-- x'), 'a &lt;!-- x');
  const bot = { login: 'comedyagent[bot]' };
  assert.equal(lastReviewed([{ user: bot, body }, { user: { login: 'someone' }, body: `${MARK} sha=${'b'.repeat(40)} -->` }]), 'a'.repeat(40));
  const unfinished = renderSummary({ sha: 'c'.repeat(40), problems: ['The bugs reviewer gave no answer.'] });
  assert.equal(lastReviewed([{ user: bot, body: unfinished }]), '', 'an incomplete review is done again in full');
});

// ------------------------------------------------------------------------------------------------ the workflow files
test('every GitHub Action is pinned to one exact commit', () => {
  for (const name of fs.readdirSync(path.join(ROOT, '.github', 'workflows'))) {
    for (const line of workflow(name).split('\n').filter((l) => /^\s*(- )?uses:/.test(l))) assert.match(line, /uses: [\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${name}: ${line.trim()}`);
  }
});

test('the release job runs on pull requests and merges; pull requests skip the slow test matrix while main checks all three systems', () => {
  const yml = workflow('build.yml');
  const tests = yml.slice(yml.indexOf('\n  tests:'), yml.indexOf('\n  windows:'));
  assert.match(tests, /if: github\.event_name != 'pull_request'/);
  assert.match(tests, /os: \["windows-latest", "ubuntu-24\.04", "macos-15"\]/);
  const release = yml.slice(yml.indexOf('\n  release:'));
  assert.match(release, /needs: \[plan, tests, windows, linux, macos\]/);
  assert.match(release, /github\.event_name == 'pull_request' \|\| needs\.tests\.result == 'success'/);
  assert.match(release, /if \[ "\$PUBLISH" != true \]/);
  assert.match(yml, /run: node scripts\/ci-checks\.mjs /);
});

test('Claude Code Review is removed while Claude Code and ComedyAgent Review remain active', () => {
  assert.equal(fs.existsSync(path.join(ROOT, '.github', 'workflows', 'claude-code-review.yml')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts', 'review', 'review.mjs')), false);
  assert.equal(fs.existsSync(path.join(ROOT, '.github', 'workflows', 'claude.yml')), true);
  const yml = workflow('comedy-agent-review.yml');
  assert.match(yml, /review-engine\.mjs" prepare/);
  assert.match(yml, /review-engine\.mjs'?\)\s*,\s*'review'/);
  assert.match(yml, /review-engine\.mjs" post/);
  assert.match(yml, /fix-agent\.mjs'?\)\s*,\s*'check-auto-fix'/);
});

test('every label that makes the automation act is guarded: only people who can push may set it', () => {
  const triage = workflow('triage.yml');
  const guarded = /GUARDED: \|\n((?: {4}.+\n)+)/.exec(triage)[1].split('\n').map((l) => l.trim()).filter(Boolean);
  const acted = ['comedy-agent/implement', 'claude/implement', 'no-auto-fix', 'release/minor', 'release/major', 'spam', 'needs info', 'contributor'];
  for (const label of acted) assert.ok(guarded.includes(label), `${label} is guarded`);
  assert.match(workflow('claude.yml'), /label_trigger: 'claude\/implement'/);
  assert.match(workflow('comedy-agent.yml'), /github\.event\.label\.name == 'comedy-agent\/implement'/);
  assert.match(workflow('build.yml'), /select\(\.event == "labeled" and \(\.label\.name \| startswith\("release\/"\)\)\)/, 'a release label counts only when a maintainer set it');
  const guard = triage.slice(triage.indexOf('  label-guard:'), triage.indexOf('  spam:'));
  assert.match(guard, /collaborators\/\$SENDER\/permission/);
  assert.match(guard, /admin\|maintain\|write\) exit 0/);
  assert.doesNotMatch(triage, /actions\/checkout/, 'nothing from an issue or a pull request is ever checked out here');
});

test('GitHub\'s check run stops on a new failure, lets the known ones by, and says which known ones pass again', () => {
  const out = 'ok 1\n✖ a flaky one (12.5ms)\n✔ fine (1ms)\n\n✖ failing tests:\n\ntest at a.test.mjs:1:1\n✖ a flaky one (12.5ms)\n  AssertionError\n\ntest at b.test.mjs:2:1\n✖ a new bug (3ms)\n';
  assert.deepEqual(failedChecks(out), ['a flaky one', 'a new bug']);
  assert.deepEqual(failedChecks('✔ all good'), []);
  assert.deepEqual([...failedFiles(out)], [['a flaky one', 'a.test.mjs'], ['a new bug', 'b.test.mjs']], 'each failure\'s file, to run it once more on its own');
  const known = knownFor('# comment\nwindows: a flaky one\nlinux: a new bug\nwindows: fixed since\n', 'windows');
  assert.deepEqual(known, ['a flaky one', 'fixed since']);
  assert.deepEqual(judge(failedChecks(out), known), { unknown: ['a new bug'], fixed: ['fixed since'] });
  const list = fs.readFileSync(path.join(ROOT, 'scripts', 'checks', 'ci-known-failures.txt'), 'utf8');
  for (const line of list.split(/\r?\n/).filter((l) => l && !l.startsWith('#'))) assert.match(line, /^(windows|linux|macos): \S/, line);
});

test('review: a reviewer that names a file by its patch (patches/0001.diff) has read that file, and no other', () => {
  const patches = { 'patches/0001.diff': 'lib/a.js', 'patches/0002.diff': 'lib/b.js' };
  const said = (...files) => JSON.stringify({ files_read: files, findings: [] });
  assert.deepEqual(readReviewer([said('patches/0001.diff', '/tmp/pr/patches/0002.diff')], ['lib/a.js', 'lib/b.js'], patches).missing, []);
  assert.deepEqual(readReviewer([said('patches/0001.diff'), said('lib/b.js')], ['lib/a.js', 'lib/b.js'], patches).missing, [], 'the two ways of naming mix');
  assert.deepEqual(readReviewer([said('patches/0003.diff', 'patches/x.diff', 'constructor', 'toString')], ['lib/a.js'], patches).missing, ['lib/a.js'], 'an unknown patch counts for nothing');
  assert.deepEqual(readReviewer([said('patches/0001.diff')], ['lib/a.js']).missing, ['lib/a.js'], 'without the list a patch name is just a name');
});

test('release: only a draft is ever deleted, and a release GitHub can\'t look up stops the job', () => {
  const yml = fs.readFileSync(new URL('../../.github/workflows/build.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const deletes = yml.split('\n').filter((l) => /gh release delete/.test(l));
  assert.equal(deletes.length, 1, 'one delete');
  assert.ok(!/\|\|\s*true/.test(deletes[0]) && !/2>\/dev\/null/.test(deletes[0]), 'its failure is not hidden');
  const at = yml.indexOf(deletes[0]);
  const before = yml.slice(yml.lastIndexOf('gh release view', at), at);
  assert.match(before, /if \[ "\$draft" != true \]; then[\s\S]*exit 0\n\s*fi\n\s*$/, 'a published release is never deleted');
  assert.match(yml.slice(at), /elif ! grep -qi 'release not found'[\s\S]*?exit 1/, 'any other answer stops the job');
});

test('review: ComedyAgent review job is read-only and never pushes commits', () => {
  const yml = workflow('comedy-agent-review.yml');
  const reviewJob = yml.slice(yml.indexOf('\n  review:'), yml.indexOf('\n  comedy-agent-review:'));
  assert.match(reviewJob, /contents: read/);
  assert.doesNotMatch(reviewJob, /contents: write/);
});

test('review: a finding without a line goes in the summary; unread dependency files are named there', () => {
  const patch = 'diff --git a/x.js b/x.js\n--- /dev/null\n+++ b/x.js\n@@ -0,0 +1,3 @@\n+a\n+b\n+c\n';
  assert.equal(noteLine(patch, 2), 2);
  assert.equal(noteLine(patch, 0), 0, 'no line: no note near the top');
  assert.equal(noteLine(patch, undefined), 0);
  assert.deepEqual(uncheckedFiles(['package-lock.json', 'public/vendor/lib.js', 'tools/x.exe', 'lib/a.js', 'public/i18n/de.json', 'sdk/package-lock.json']), ['package-lock.json', 'public/vendor/lib.js', 'tools/x.exe', 'sdk/package-lock.json']);
  const body = renderSummary({ sha: 'a'.repeat(40), files: ['lib/a.js'], reviewers: [1, 2, 3, 4], unchecked: ['package-lock.json'] });
  assert.match(body, /Not read by the reviewers[^\n]*`package-lock\.json`/);
  assert.doesNotMatch(renderSummary({ sha: 'a'.repeat(40), files: ['lib/a.js'], reviewers: [1] }), /Not read by the reviewers/);
});

test('checks on GitHub: a rerun that broke off proves nothing, and a file URL still finds its file', async () => {
  const { afterRerun } = await import('../../scripts/ci-checks.mjs');
  const where = new Map([['a', 'scripts/checks/a.test.mjs'], ['b', 'scripts/checks/b.test.mjs']]);
  assert.deepEqual(afterRerun(['a', 'b'], where, { code: 1, out: 'SyntaxError: Unexpected token' }), { flaky: [], unknown: ['a', 'b'] }, 'a crash');
  assert.deepEqual(afterRerun(['a', 'b'], where, { code: 1, out: '' }), { flaky: [], unknown: ['a', 'b'] }, 'killed');
  assert.deepEqual(afterRerun(['a', 'b'], where, { code: 1, out: '\u2716 failing tests:\n\ntest at scripts/checks/b.test.mjs:3:1\n\u2716 b (1ms)\n' }), { flaky: ['a'], unknown: ['b'] });
  assert.deepEqual(afterRerun(['a', 'b'], where, { code: 0, out: 'all passed' }), { flaky: ['a', 'b'], unknown: [] });
  const url = new URL('../../scripts/checks/x.test.mjs', import.meta.url).href;
  assert.equal(failedFiles(`\u2716 failing tests:\n\ntest at ${url}:3:1\n\u2716 x (1ms)\n`).get('x'), 'scripts/checks/x.test.mjs');
});

test('release: the version a build is stamped with, in its order', async () => {
  const { stampVersion } = await import('../../scripts/release/plan.mjs');
  const all = { told: '1.4.0', branch: 'v1.3.0', updateTag: 'v1.2.0', described: 'v1.1.0', pkgVersion: '1.0.0' };
  assert.equal(stampVersion(all), '1.4.0', 'what the release build was told');
  assert.equal(stampVersion({ ...all, told: '' }), '1.3.0', 'the tag it is built from');
  assert.equal(stampVersion({ ...all, told: '', branch: 'main' }), '1.2.0', 'the release an update goes to');
  assert.equal(stampVersion({ described: 'v1.1.0', pkgVersion: '1.0.0', branch: 'main' }), '1.1.0', 'the newest release before it');
  assert.equal(stampVersion({ described: 'v1.1.0', pkgVersion: '1.5.0' }), '1.5.0', 'or package.json, when that is higher');
  assert.equal(stampVersion({ told: 'not a version', branch: 'feature/x' }), '1.0.0');
});

test('release: a withdrawn release label doesn\'t stop the plan, and a manual run never takes a merge\'s place', () => {
  const yml = fs.readFileSync(new URL('../../.github/workflows/build.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(yml, /RELEASE_LABELS=\$\(for l in \$RELEASE_LABELS; do .*; done; true\)/);
  assert.match(yml, /group: build-\$\{\{ github\.event\.pull_request\.number \|\| \(github\.event_name == 'push' && github\.ref\) \|\| github\.run_id \}\}/);
});

test('checks on GitHub: Windows frees the ports the checks take before they run, and only there', () => {
  const yml = fs.readFileSync(new URL('../../.github/workflows/build.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const tests = yml.slice(yml.indexOf('\n  tests:'), yml.indexOf('\n  windows:'));
  const step = /- name: Free the ports the checks use\n([\s\S]*?)\n      - name: Run every check/.exec(tests)?.[1] || '';
  assert.match(step, /if: runner\.os == 'Windows'/);
  assert.match(step, /set dynamicport tcp start=50000/);
  assert.match(step, /show excludedportrange/, 'the log shows the reserved ranges');
  assert.match(step, /exit 0/, 'it never stops the checks itself');
});

test('auto-fix: ComedyAgent auto-fix runs check-auto-fix guardrails before touching a pull request', () => {
  const yml = workflow('comedy-agent-review.yml');
  const job = yml.slice(yml.indexOf('\n  auto-fix:'));
  assert.match(job, /Check auto-fix guardrails/);
  assert.match(job, /fix-agent\.mjs'?\)\s*,\s*'check-auto-fix'/);
  assert.match(job, /if: steps\.go\.outputs\.ok == 'true'/);
});

test('review: only the workflow\'s own inline notes are earlier notes, cut to one short line', () => {
  const bot = { login: 'comedyagent[bot]' };
  const mark = (t) => `**${t}**\n\nwhy\n\n<sub>Found by the bugs reviewer, confirmed by a second check.</sub>\n${MARK} finding -->`;
  const notes = earlierNotes([
    { user: bot, path: 'lib/a.js', line: 3, body: mark('Real note') },
    { user: { login: 'someone' }, path: 'lib/b.js', line: 9, body: mark('Planted note') },
    { user: { login: 'someone' }, path: 'lib/c.js', line: 1, body: `${MARK}\nlib/c.js:1 the real bug` },
    { user: bot, path: 'lib/d.js', line: 2, body: 'a reply by the bot without the marker' },
    { user: bot, path: 'lib/e.js', original_line: 7, body: mark('x'.repeat(1000)) },
  ]);
  assert.deepEqual(notes.map((n) => n.split('  ')[0]), ['lib/a.js:3', 'lib/e.js:7']);
  assert.ok(notes[1].length < 340, 'a long first line is cut');
});

test('review: the review input keeps hidden folders, so before/.github/ reaches the reviewers', () => {
  const yml = workflow('comedy-agent-review.yml');
  const up = /name: comedy-agent-input\n([\s\S]*?)\n\n/.exec(yml)?.[1] || '';
  assert.match(up, /include-hidden-files: true/);
});

test('review: prepare and post on a pull request, with a stand-in for gh: what is read, a rerun, notes, the summary', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-review-gh-'));
  try {
    const BOT = { login: 'github-actions[bot]' };
    // A small repository: main, then a pull request with two commits.
    const repo = path.join(tmp, 'repo'); fs.mkdirSync(repo);
    const g = (...a) => { const r = spawnSync('git', a, { cwd: repo, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
    const lines = (n, at, to) => Array.from({ length: n }, (_, i) => (i + 1 === at ? to : `line ${i + 1}`)).join('\n') + '\n';
    g('init', '-q', '-b', 'main'); g('config', 'user.name', 'Test'); g('config', 'user.email', 'test@example.invalid'); g('config', 'core.autocrlf', 'false');
    put('lib/a.js', lines(20)); put('lib/b.js', lines(20)); put('REVIEW.md', '# the rules on main\n'); put('CLAUDE.md', '# claude\n'); put('public/i18n/de.json', '{}\n');
    g('add', '-A'); g('commit', '-q', '-m', 'main');
    g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    g('checkout', '-q', '-b', 'topic');
    put('lib/a.js', lines(20, 5, 'changed')); put('lib/new.js', 'new\n'); put('public/i18n/de.json', '{"a":1}\n'); put('REVIEW.md', '# changed on the branch\n');
    g('add', '-A'); g('commit', '-q', '-m', 'first');
    const first = g('rev-parse', 'HEAD');
    put('lib/b.js', lines(20, 10, 'changed too'));
    g('add', '-A'); g('commit', '-q', '-m', 'second');
    const second = g('rev-parse', 'HEAD');

    // The stand-in: answers the calls review.mjs makes from a state file, and writes down every call.
    const stand = path.join(tmp, 'gh.mjs'); const stateFile = path.join(tmp, 'state.json');
    fs.writeFileSync(stand, `import fs from 'node:fs';
const state = JSON.parse(fs.readFileSync(process.env.GH_STATE, 'utf8'));
const a = process.argv.slice(2); const url = a[1];
const method = a.includes('--method') ? a[a.indexOf('--method') + 1] : 'GET';
const input = a.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : null;
state.calls.push({ method, url, input });
const save = () => fs.writeFileSync(process.env.GH_STATE, JSON.stringify(state));
const list = (l) => process.stdout.write(l.map((x) => JSON.stringify(x)).join('\\n') + '\\n');
if (method === 'GET' && /\\/issues\\/\\d+\\/comments/.test(url)) list(state.issueComments);
else if (method === 'GET' && /\\/pulls\\/\\d+\\/comments/.test(url)) list(state.reviewComments);
else if (method === 'GET' && /\\/pulls\\/\\d+$/.test(url)) process.stdout.write(JSON.stringify(state.pr));
else if (method === 'POST' && /\\/reviews$/.test(url) && state.refuseNotes) { save(); process.stderr.write('HTTP 422: line must be part of the diff'); process.exit(1); }
else if (method === 'PATCH') state.issueComments.find((c) => url.endsWith('/' + c.id)).body = input.body;
else if (method === 'POST' && /\\/issues\\/\\d+\\/comments$/.test(url)) state.issueComments.push({ id: 900, user: { login: 'github-actions[bot]' }, body: input.body });
save();
`);
    const state = (s) => { if (s) fs.writeFileSync(stateFile, JSON.stringify({ calls: [], ...s })); return JSON.parse(fs.readFileSync(stateFile, 'utf8')); };
    const output = path.join(tmp, 'out');
    const run = (args, env) => {
      fs.writeFileSync(output, '');
      const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'comedy-agent', 'review-engine.mjs'), ...args], { cwd: repo, encoding: 'utf8',
        env: { ...process.env, REVIEW_GH: stand, GH_STATE: stateFile, REPO: 'o/r', PR: '7', MAIN: 'main', BASE: '', GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: '', REVIEWERS: '', ...env } });
      return { code: r.status, text: r.stdout + r.stderr, out: fs.readFileSync(output, 'utf8') };
    };
    const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
    const planted = `planted\n${MARK} finding -->`;
    const pr = { state: 'open', title: 'The change', body: 'What it does', head: { sha: first } };

    // The first review: every changed file but the translation, the files as they were, the rules from main.
    state({ issueComments: [], pr, reviewComments: [
      { user: BOT, path: 'lib/a.js', line: 5, body: `**Old problem**\n\nwhy\n${MARK} finding -->` },
      { user: { login: 'someone' }, path: 'lib/a.js', line: 6, body: planted }] });
    const in1 = path.join(tmp, 'in1');
    let r = run(['prepare', in1], { SHA: first });
    assert.equal(r.code, 0, r.text);
    assert.match(r.out, /count=3/); assert.match(r.out, /since=\s*$/m);
    assert.deepEqual(JSON.parse(read(in1, 'files.json')).map((f) => f.file).sort(), ['REVIEW.md', 'lib/a.js', 'lib/new.js']);
    assert.match(read(in1, 'all-files.txt'), /public\/i18n\/de\.json/);
    assert.equal(read(in1, 'before/lib/a.js'), lines(20), 'the file as it was');
    assert.ok(!fs.existsSync(path.join(in1, 'before', 'lib', 'new.js')), 'a new file has no earlier copy');
    assert.equal(read(in1, 'REVIEW.md'), '# the rules on main\n', 'the rules come from main, not from the pull request');
    assert.equal(read(in1, 'earlier-notes.txt'), 'lib/a.js:5  **Old problem**\n', 'only the workflow\'s own notes');
    assert.match(read(in1, 'about.md'), /# The change\n\nWhat it does/);
    assert.match(read(in1, 'commits.txt'), /first/);

    // A rerun on the commit that was just reviewed: a review in full again, not "nothing new".
    const done = renderSummary({ sha: first, files: [1, 2, 3], reviewers: [1, 2, 3, 4] });
    state({ issueComments: [{ id: 5, user: BOT, body: done }], pr, reviewComments: [] });
    r = run(['prepare', path.join(tmp, 'in2')], { SHA: first });
    assert.match(r.out, /count=3/, r.text); assert.match(r.out, /since=\s*$/m);

    // The next push: only what changed since the review.
    const run3 = path.join(tmp, 'run3'); const in3 = path.join(run3, 'input');
    state({ issueComments: [{ id: 5, user: BOT, body: done }, { id: 6, user: { login: 'someone' }, body: `${MARK} sha=${'f'.repeat(40)} -->` }], pr: { ...pr, head: { sha: second } }, reviewComments: [] });
    r = run(['prepare', in3], { SHA: second });
    assert.match(r.out, /count=1/, r.text); assert.match(r.out, new RegExp(`since=${first}`));
    assert.deepEqual(JSON.parse(read(in3, 'files.json')).map((f) => f.file), ['lib/b.js']);

    // post: a note on a line of the diff, the one too far away in the summary, and the summary updated in place.
    fs.mkdirSync(path.join(run3, 'reviewers')); fs.mkdirSync(path.join(run3, 'result'));
    for (const id of ['bugs', 'fit']) fs.writeFileSync(path.join(run3, 'reviewers', `${id}.json`), JSON.stringify({ reviewer: id, answered: true, missing: [], findings: [] }));
    const near = { path: 'lib/b.js', line: 10, title: 'Off by one', why: 'ask @someone', severity: 'medium', by: ['bugs'] };
    const far = { ...near, line: 900, title: 'Far away', why: 'the reason it is wrong' };
    fs.writeFileSync(path.join(run3, 'result', 'verdicts.json'), JSON.stringify({ confirmed: [near, far], leftOut: [], missing: [] }));
    fs.writeFileSync(path.join(run3, 'result', 'meta.json'), JSON.stringify({ reviewers: ['bugs', 'fit'], mode: 'deep' }));
    r = run(['post', run3], { SHA: second, REVIEWERS: 'bugs fit' });
    assert.equal(r.code, 0, r.text); assert.match(r.out, /findings=2/);
    let s = state();
    const review = s.calls.find((c) => c.method === 'POST' && c.url.endsWith('/reviews'));
    assert.deepEqual(review.input.comments.map((c) => [c.path, c.line, c.side]), [['lib/b.js', 10, 'RIGHT']]);
    assert.equal(review.input.commit_id, second);
    assert.ok(!/@someone/.test(review.input.comments[0].body), 'nobody is pinged');
    assert.deepEqual(s.calls.filter((c) => c.method === 'PATCH').map((c) => c.url), ['repos/o/r/issues/comments/5'], 'the workflow\'s own summary, not one somebody else wrote');
    const body = s.issueComments[0].body;
    assert.ok(body.startsWith(`${MARK} sha=${second} -->`));
    assert.match(body, /\*\*2 confirmed\*\*/); assert.match(body, /\*\*Far away\*\* \(`lib\/b\.js:900`\)\n\nthe reason it is wrong/);
    assert.ok(!/\*\*Off by one\*\* \(/.test(body), 'a problem with a note is only in the table');
    assert.equal(lastReviewed(s.issueComments), second);
    assert.equal(read(run3, 'findings.jsonl').trim().split('\n').length, 2);

    // GitHub refuses the notes: both go in the summary.
    state({ ...s, calls: [], refuseNotes: true });
    r = run(['post', run3], { SHA: second, REVIEWERS: 'bugs fit' });
    assert.equal(r.code, 0, r.text); assert.match(r.text, /::warning::GitHub refused the notes/);
    assert.match(state().issueComments[0].body, /\*\*Off by one\*\* \(`lib\/b\.js:10`\)/);

    // A newer commit came in meanwhile: nothing is posted.
    state({ ...state(), calls: [], refuseNotes: false, pr: { ...pr, head: { sha: 'e'.repeat(40) } } });
    r = run(['post', run3], { SHA: second, REVIEWERS: 'bugs fit' });
    assert.equal(r.code, 0, r.text); assert.match(r.out, /findings=0/); assert.match(r.text, /has a newer commit/);
    assert.deepEqual(state().calls.map((c) => c.method), ['GET'], 'it only looked');

    // A reviewer gave no answer: the summary says the review isn't complete, the job fails, and the next run starts over.
    state({ ...state(), calls: [], pr: { ...pr, head: { sha: second } } });
    r = run(['post', run3], { SHA: second, REVIEWERS: 'bugs fit safety' });
    assert.equal(r.code, 1); assert.match(r.text, /::error::The safety reviewer gave no answer/);
    s = state();
    assert.match(s.issueComments[0].body, /This review is not complete/);
    assert.equal(lastReviewed(s.issueComments), '');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('review: a finding without a line is not merged with one near the top of the file', () => {
  const f = (line, title) => ({ path: 'lib/a.js', line, title, why: title + ' because', severity: 'medium' });
  // Without a line, and on line 1 or 2, in either order and from either reviewer: two findings.
  for (const line of [1, 2]) {
    for (const pair of [[f(0, 'The file has no licence header'), f(line, 'An import is unused')], [f(line, 'An import is unused'), f(0, 'The file has no licence header')]]) {
      for (const list of [mergeFindings([{ reviewer: 'bugs', findings: pair }]), mergeFindings([{ reviewer: 'bugs', findings: [pair[0]] }, { reviewer: 'fit', findings: [pair[1]] }])]) {
        assert.equal(list.length, 2, JSON.stringify(list.map((x) => [x.line, x.title])));
        assert.ok(list.every((x) => !x.why.includes('Also:') && x.by.length === 1));
      }
    }
  }
  // Two without a line and the same title are still one; lines 1 and 2 are still one.
  assert.equal(mergeFindings([{ reviewer: 'bugs', findings: [f(0, 'No header')] }, { reviewer: 'fit', findings: [f(0, 'no header')] }]).length, 1);
  const near = mergeFindings([{ reviewer: 'bugs', findings: [f(1, 'Unused import')] }, { reviewer: 'fit', findings: [f(2, 'The import is never used')] }]);
  assert.equal(near.length, 1); assert.deepEqual(near[0].by, ['bugs', 'fit']);
});

// ------------------------------------------------------------------------------- the fifth review's fixes (2026-12-13)

test('review: a folder named b in the pull request keeps its name; the b/ of a diff in front of a path still goes', () => {
  const said = (...files) => JSON.stringify({ files_read: files, findings: [{ path: files[0], line: 3, title: 'T', why: 'W' }] });
  const own = readReviewer([said('b/x.js', 'lib/a.js')], ['b/x.js', 'lib/a.js']);
  assert.deepEqual(own.missing, [], 'b/x.js is a file of the pull request: read');
  assert.equal(own.findings[0].path, 'b/x.js', 'and its finding stays on it');
  const diffy = readReviewer([said('b/lib/a.js', './b/b/x.js')], ['b/x.js', 'lib/a.js']);
  assert.deepEqual(diffy.missing, []);
  assert.equal(diffy.findings[0].path, 'lib/a.js');
});

test('review: a renamed file gets its copy from before the rename in before/', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-review-rename-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-review-before-'));
  try {
    const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' }).stdout;
    git('init', '-b', 'main');
    for (const [k, v] of [['user.email', 'test@example.com'], ['user.name', 'Test'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git('config', k, v);
    const old = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n') + '\n';
    fs.mkdirSync(path.join(repo, 'lib'));
    fs.writeFileSync(path.join(repo, 'lib', 'a.js'), old);
    fs.writeFileSync(path.join(repo, 'c.js'), 'same\nas\nbefore\n');
    fs.writeFileSync(path.join(repo, 'kept.js'), 'one\n');
    git('add', '-A'); git('commit', '-m', 'first');
    const from = git('rev-parse', 'HEAD').trim();
    git('mv', 'lib/a.js', 'lib/b.js'); git('mv', 'c.js', 'd.js');
    fs.writeFileSync(path.join(repo, 'lib', 'b.js'), old + 'one more line\n');
    fs.writeFileSync(path.join(repo, 'kept.js'), 'one\ntwo\n');
    fs.writeFileSync(path.join(repo, 'new.js'), 'new\n');
    git('add', '-A'); git('commit', '-m', 'second');
    const files = splitDiff(git('-c', 'core.quotePath=false', 'diff', '--no-color', '--find-renames', from, 'HEAD'));
    const by = Object.fromEntries(files.map((f) => [f.path, f.oldPath || '']));
    assert.deepEqual(by, { 'kept.js': '', 'lib/b.js': 'lib/a.js', 'd.js': 'c.js', 'new.js': '' }, 'a renamed file names its old path, others none');
    writeBefore(out, from, files, repo);
    assert.equal(fs.readFileSync(path.join(out, 'before', 'lib', 'b.js'), 'utf8'), old, 'renamed and changed: as it was');
    assert.equal(fs.readFileSync(path.join(out, 'before', 'd.js'), 'utf8'), 'same\nas\nbefore\n', 'only renamed');
    assert.equal(fs.readFileSync(path.join(out, 'before', 'kept.js'), 'utf8'), 'one\n');
    assert.ok(!fs.existsSync(path.join(out, 'before', 'new.js')), 'a new file has no copy');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(out, { recursive: true, force: true });
  }
});

test('a new push does not wait behind the auto-fix of an older commit', () => {
  const yml = workflow('comedy-agent-review.yml'); const line = (name) => { const job = yml.slice(yml.indexOf(`\n  ${name}:\n`)); const m = /\n    concurrency:\r?\n      group: (.+?)\r?\n      cancel-in-progress: (\w+)/.exec(job); return [m[1], m[2]]; };
  const [review, stops] = line('review'); const [fix, fixStops] = line('auto-fix');
  assert.equal(fix, review, 'both use the one runner on the PC, so they stand in one line'); assert.equal(stops, 'true', 'the newest review stops what is older'); assert.equal(fixStops, 'false', 'an auto-fix never stops a review');
});

test('a copy run from its Git checkout says the newest release it includes, not package.json\'s 1.0.0', async () => {
  // git clone, then node server.js or npm run app: no build/version.json (only a build writes it), package.json at 1.0.0.
  const { gitVersion } = await import('../../lib/selfupdate.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-gitversion-'));
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { cwd: tmp, encoding: 'utf8' });
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    assert.equal(gitVersion(tmp), '', 'not a checkout');
    if (git('init', '-q').status !== 0) return; // no Git here
    git('add', '.'); git('commit', '-q', '-m', 'one');
    assert.equal(appVersion(tmp), '1.0.0', 'no release yet');
    git('tag', 'v1.0.22'); git('tag', 'not-a-release');
    fs.writeFileSync(path.join(tmp, 'x.txt'), 'x'); git('add', '.'); git('commit', '-q', '-m', 'two'); git('tag', 'v1.0.23');
    fs.writeFileSync(path.join(tmp, 'y.txt'), 'y'); git('add', '.'); git('commit', '-q', '-m', 'merged, not released yet');
    assert.equal(gitVersion(tmp), '1.0.23');
    assert.equal(appVersion(tmp), '1.0.23');
    // After an update (git pull brings the next release's tag), the number follows.
    git('tag', 'v1.0.24');
    assert.equal(appVersion(tmp), '1.0.24');
    // A build of the same folder can be newer still (a release built from it): the highest wins.
    fs.mkdirSync(path.join(tmp, 'build'));
    fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ version: '1.1.0', commit: 'a'.repeat(40) }));
    assert.equal(appVersion(tmp), '1.1.0');
    assert.equal(appVersion(tmp, { git: () => '' }), '1.1.0');
    assert.equal(gitVersion(tmp, { run: () => { throw new Error('no git'); } }), '', 'no Git: no number from it');
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('release: package.json and package-lock.json get the released number, only ever higher, on main', async () => {
  const { packageWithVersion, lockWithVersion, setVersion } = await import('../../scripts/release/set-version.mjs');
  const pkg = '{\r\n  "name": "comedy-harness",\r\n  "version": "1.0.0",\r\n  "dependencies": {\r\n    "x": { "version": "2.0.0" }\r\n  }\r\n}\r\n';
  assert.equal(packageWithVersion(pkg, '1.0.25'), pkg.replace('"version": "1.0.0"', '"version": "1.0.25"'), 'only the top-level line, CRLF kept');
  assert.equal(packageWithVersion(pkg.replace('1.0.0', '2.0.0'), '1.0.25'), pkg.replace('1.0.0', '2.0.0'), 'a higher number made by hand stays');
  const lock = `${JSON.stringify({ name: 'comedy-harness', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'comedy-harness', version: '1.0.0' }, 'node_modules/x': { version: '2.0.0' } } }, null, 2)}\n`;
  const lock2 = JSON.parse(lockWithVersion(lock, '1.0.25'));
  assert.equal(lock2.version, '1.0.25');
  assert.equal(lock2.packages[''].version, '1.0.25');
  assert.equal(lock2.packages['node_modules/x'].version, '2.0.0', 'a dependency keeps its own');
  assert.equal(lockWithVersion(lockWithVersion(lock, '1.0.25'), '1.0.24'), lockWithVersion(lock, '1.0.25'), 'never lowered');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-set-version-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), pkg); fs.writeFileSync(path.join(dir, 'package-lock.json'), lock);
    assert.equal(setVersion('1.0.25', { root: dir }), true);
    assert.equal(setVersion('1.0.25', { root: dir }), false, 'a second run changes nothing');
    assert.throws(() => setVersion('main', { root: dir }), /not a version/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const yml = fs.readFileSync(new URL('../../.github/workflows/build.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const step = /- name: Write the version into package\.json on main\n([\s\S]*?)(?:\n {6}- |\n\n|\n {2}\w|$)/.exec(yml)?.[1] || '';
  assert.match(step, /if: env\.PUBLISH == 'true' && github\.ref == 'refs\/heads\/main'/, 'only after a real release from main');
  assert.match(step, /node scripts\/release\/set-version\.mjs "\$VERSION"/);
  assert.match(step, /\[skip ci\]/);
  assert.ok(yml.indexOf('Write the version into package.json') > yml.indexOf('gh release create'), 'after the release is published');
});

test('main shows its checks: what a manual run writes on its commit', async () => {
  const { markFor, CONTEXT } = await import('../release/mark.mjs');
  assert.equal(CONTEXT, 'Full checks');
  const all = (over = {}) => Object.fromEntries(Object.entries({ plan: 'success', tests: 'success', windows: 'success', linux: 'success', macos: 'success', release: 'success', ...over }).map(([k, result]) => [k, { result, outputs: {} }]));
  assert.deepEqual(markFor(all()), { state: 'success', description: 'Every check passed on Windows, macOS and Linux' });
  const jobs = [{ name: 'plan', conclusion: 'success' }, { name: 'tests (macos-15)', conclusion: 'failure' }, { name: 'tests (windows-latest)', conclusion: 'success' }, { name: 'release', conclusion: 'skipped' }, { name: 'mark-result', conclusion: null }];
  assert.deepEqual(markFor(all({ tests: 'failure', release: 'skipped' }), jobs), { state: 'failure', description: 'Failed: tests (macos-15)' });
  assert.deepEqual(markFor(all({ tests: 'failure', release: 'skipped' }), []), { state: 'failure', description: 'Failed: tests' }, 'the names could not be read');
  assert.equal(markFor(all({ tests: 'cancelled', release: 'skipped' })).state, 'error', 'stopped is not passed');
  const noMac = [{ name: 'tests (macos-15)', conclusion: 'cancelled', runner_id: 0 }, { name: 'tests (windows-latest)', conclusion: 'success', runner_id: 7 }, { name: 'release', conclusion: 'skipped', runner_id: null }]; // as GitHub told it on 2026-12-18
  assert.deepEqual(markFor(all({ tests: 'cancelled', release: 'skipped' }), noMac), { state: 'error', description: 'Nothing failed, but GitHub had no machine free for tests (macos-15)' });
  assert.equal(markFor(all({ tests: 'cancelled', release: 'skipped' }), [...noMac, { name: 'tests (ubuntu-24.04)', conclusion: 'cancelled', runner_id: 9 }]).description, 'Stopped before every check had run', 'someone stopped it');
  assert.equal(markFor(all({ release: 'skipped' })).state, 'error', 'a skipped job is not passed either');
  assert.equal(markFor({}).state, 'error');
  assert.ok(markFor(all({ tests: 'failure' }), Array.from({ length: 30 }, (_, i) => ({ name: 'tests (system ' + i + ')', conclusion: 'failure' }))).description.length <= 140);

  const yml = workflow('build.yml'); const job = (name) => new RegExp('\\n  ' + name + ':\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|\\n  #|$)').exec(yml)?.[1] || '';
  assert.match(job('mark-start'), /if: github\.event_name == 'workflow_dispatch'/);
  assert.match(job('mark-result'), /if: \$\{\{ always\(\) && github\.event_name == 'workflow_dispatch' \}\}/, 'a failed or stopped run is shown too');
  assert.match(job('mark-result'), /needs: \[plan, tests, windows, linux, macos, release\]/);
  for (const j of ['mark-start', 'mark-result']) { assert.match(job(j), /statuses: write/); assert.doesNotMatch(job(j), /contents: write|pull_request/); }
  assert.doesNotMatch(job('plan') + job('tests') + job('windows') + job('linux') + job('macos'), /: write/, 'what builds and tests can write nothing');
});

// The real step of build.yml, in a real clone of a stand-in GitHub, with a gh that writes down what it is asked.
const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
test('main shows its checks: the version commit gets a clean name and its own full run', { skip: !fs.existsSync(BASH), timeout: 60000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-version-commit-'));
  try {
    const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    const origin = path.join(dir, 'origin.git'); const repo = path.join(dir, 'repo'); fs.mkdirSync(path.join(repo, 'scripts', 'release'), { recursive: true }); fs.mkdirSync(path.join(dir, 'bin'));
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin); git(repo, 'init', '-q', '-b', 'main'); git(repo, 'config', 'core.autocrlf', 'false');
    for (const f of ['set-version.mjs', 'plan.mjs']) fs.copyFileSync(path.join(ROOT, 'scripts', 'release', f), path.join(repo, 'scripts', 'release', f));
    fs.writeFileSync(path.join(repo, 'package.json'), '{\n  "name": "x",\n  "version": "1.0.4"\n}\n'); fs.writeFileSync(path.join(repo, 'package-lock.json'), '{\n  "name": "x",\n  "version": "1.0.4",\n  "lockfileVersion": 3,\n  "packages": { "": { "name": "x", "version": "1.0.4" } }\n}\n');
    git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'Merge pull request #1'); git(repo, 'remote', 'add', 'origin', origin); git(repo, 'push', '-q', 'origin', 'main');
    fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\necho "$@" >> "$GH_LOG"\nexit "$' + '{GH_CODE:-0}"\n', { mode: 0o755 });
    const script = /- name: Write the version into package\.json on main\n[\s\S]*?\n        run: \|\n([\s\S]*?)\n(?=\n| {0,9}\S)/.exec(workflow('build.yml'))[1].replace(/^ {10}/gm, '');
    const run = (VERSION, extra = {}) => {
      fs.writeFileSync(path.join(dir, 'step.sh'), 'PATH="$' + 'BIN:$PATH"\n' + script);
      const r = spawnSync(BASH, ['-e', path.join(dir, 'step.sh').replace(/\\/g, '/')], { cwd: repo, encoding: 'utf8', env: { ...process.env, VERSION, REPO: 'o/r', GH_TOKEN: 'none', BIN: process.platform === 'win32' ? path.join(dir, 'bin').replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase()) : path.join(dir, 'bin'), GH_LOG: path.join(dir, 'gh.log').replace(/\\/g, '/'), GITHUB_STEP_SUMMARY: path.join(dir, 'sum.md').replace(/\\/g, '/'), ...extra } });
      assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout;
    };
    const asked = () => { try { return fs.readFileSync(path.join(dir, 'gh.log'), 'utf8').trim().split('\n'); } catch { return []; } };
    run('1.0.5');
    assert.equal(git(origin, 'log', '-1', '--format=%s', 'main'), 'Version 1.0.5', 'nothing about skipping in the name people see');
    assert.match(git(origin, 'log', '-1', '--format=%b', 'main'), /\[skip ci\]/, 'the push itself makes no second release');
    assert.deepEqual(asked(), ['workflow run build.yml --repo o/r --ref main']);
    run('1.0.5'); assert.equal(asked().length, 1, 'nothing written, nothing started');
    assert.match(run('1.0.6', { GH_CODE: '1' }), /::warning::The full checks could not be started/, 'the release stays a success');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
