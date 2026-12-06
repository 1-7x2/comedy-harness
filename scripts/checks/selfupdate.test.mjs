// Checks for the update check (2026-12-05): the Update button and the CLI's "Update Now" appear only when GitHub's
// main branch is ahead of this copy and every check on its newest commit finished green.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkForUpdate, judgeChecks, repoFromUrl, readStamp, updateBlocker, localVersion } from '../../lib/selfupdate.js';

const LOCAL = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);

function fakeGitHub({ head = HEAD, compare = { status: 'ahead', ahead_by: 3 }, runs = [], checkRuns = [], status = { state: 'success', statuses: [] }, fail = {} } = {}) {
  const seen = [];
  const request = async (p) => {
    seen.push(p);
    for (const [k, v] of Object.entries(fail)) if (p.includes(k)) throw new Error(v);
    if (/\/commits\/main$/.test(p)) return { sha: head, html_url: 'https://github.com/x/y/commit/b', commit: { message: 'Newest\n\nbody', committer: { date: '2026-12-05T10:00:00Z' } } };
    if (p.includes('/compare/')) return compare;
    if (p.includes('/actions/runs')) return { workflow_runs: runs };
    if (p.includes('/check-runs')) return { check_runs: checkRuns };
    if (p.endsWith('/status')) return status;
    throw new Error(`unexpected ${p}`);
  };
  return { request, seen };
}

const done = (name, conclusion = 'success') => ({ name, status: 'completed', conclusion });
const local = { commit: LOCAL, repo: 'VROOM-YAY/comedy-harness', from: 'git', branch: 'main' };

test('available: main is ahead and every check passed', async () => {
  const { request, seen } = fakeGitHub({ runs: [done('Build setups')], checkRuns: [done('windows'), done('linux'), done('macos'), done('release', 'skipped')] });
  const r = await checkForUpdate({ local, request });
  assert.equal(r.state, 'available');
  assert.equal(r.remote.behind, 3);
  assert.equal(r.remote.message, 'Newest');
  assert.equal(r.checks.total, 5);
  assert.ok(seen[0].startsWith('/repos/VROOM-YAY/comedy-harness/commits/main'));
});

test('no button while a check is running, queued, or hasn\'t started', async () => {
  const running = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows'), { name: 'macos', status: 'in_progress', conclusion: null }] }).request });
  assert.equal(running.state, 'pending');
  assert.deepEqual(running.checks.waiting, ['macos']);
  const queuedRun = await checkForUpdate({ local, request: fakeGitHub({ runs: [{ name: 'Build setups', status: 'queued' }], checkRuns: [done('windows')] }).request });
  assert.equal(queuedRun.state, 'pending', 'a queued workflow run counts even before its jobs exist');
  const nothingYet = await checkForUpdate({ local, request: fakeGitHub({}).request });
  assert.equal(nothingYet.state, 'pending', 'no checks at all yet: wait');
  const statusPending = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows')], status: { state: 'pending', statuses: [{ context: 'ci/x', state: 'pending' }] } }).request });
  assert.equal(statusPending.state, 'pending');
});

test('no button when a check failed, was cancelled or timed out', async () => {
  for (const c of ['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']) {
    const r = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows'), done('linux', c)] }).request });
    assert.equal(r.state, 'failed', c);
    assert.deepEqual(r.checks.failed, ['linux']);
  }
  const legacy = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows')], status: { state: 'failure', statuses: [{ context: 'ci/old', state: 'error' }] } }).request });
  assert.equal(legacy.state, 'failed');
});

test('current, diverged and unknown', async () => {
  assert.equal((await checkForUpdate({ local: { ...local, commit: HEAD }, request: fakeGitHub({}).request })).state, 'current');
  assert.equal((await checkForUpdate({ local, request: fakeGitHub({ compare: { status: 'behind', ahead_by: 0, behind_by: 2 } }).request })).state, 'current', 'this copy is ahead of main');
  assert.equal((await checkForUpdate({ local, request: fakeGitHub({ compare: { status: 'diverged', ahead_by: 2, behind_by: 1 } }).request })).state, 'diverged');
  const offline = await checkForUpdate({ local, request: fakeGitHub({ fail: { '/commits/main': 'fetch failed' } }).request });
  assert.equal(offline.state, 'unknown');
  assert.equal(offline.reason, 'offline-or-no-access');
  const unpushed = await checkForUpdate({ local, request: fakeGitHub({ fail: { '/compare/': 'Not found' } }).request });
  assert.equal(unpushed.reason, 'local-commit-unknown');
  assert.equal((await checkForUpdate({ local: null, request: fakeGitHub({}).request })).state, 'unknown');
});

test('judging checks directly', () => {
  assert.equal(judgeChecks({ checkRuns: [done('a'), done('b', 'neutral')] }).state, 'green');
  assert.equal(judgeChecks({}).state, 'pending');
  assert.equal(judgeChecks({ checkRuns: [done('a'), done('b', 'failure'), { name: 'c', status: 'queued' }] }).state, 'failed', 'a failure wins over waiting');
});

test('repo from a remote URL, the build stamp, and when this copy can update itself', async () => {
  assert.equal(repoFromUrl('https://github.com/VROOM-YAY/comedy-harness.git'), 'VROOM-YAY/comedy-harness');
  assert.equal(repoFromUrl('git@github.com:VROOM-YAY/comedy-harness.git'), 'VROOM-YAY/comedy-harness');
  assert.equal(repoFromUrl('https://gitlab.com/a/b'), '');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-selfupdate-'));
  try {
    fs.mkdirSync(path.join(tmp, 'build'));
    fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ commit: LOCAL, branch: 'main', repo: 'VROOM-YAY/comedy-harness' }));
    assert.equal(readStamp(tmp).commit, LOCAL);
    const v = await localVersion({ root: tmp, packaged: true });
    assert.equal(v.from, 'build');
    assert.equal(v.commit, LOCAL);
    assert.equal(updateBlocker(v), 'no-source', 'no Git folder next to it');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'feature', dirty: false }), 'not-main');
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'main', dirty: true }), 'dirty');
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'main', dirty: false }), '');
});
