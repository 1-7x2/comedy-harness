// Waiting for CI (2026-12-22): what a check that did not pass means (public/ciresult.js), the wait itself
// (lib/ciwait.js), what is read from GitHub and GitLab, which commands start CI, and that a turn doesn't end before the
// result. The jobs and their reasons are copied from real runs of this repository. No network: GitHub is a stand-in.
// Run: node --test scripts/checks/ciwait.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { causeOf, judgeCi, ciText, ciNext, ciNote, isCiWait, noCiWait, CI_HEAD } from '../../public/ciresult.js';
import { createCiWaiter, ciTally, ciAfterCommand, githubSource, hasCi, logTail, noteFor, LIMITS } from '../../lib/ciwait.js';
import { createSleeper } from '../../lib/sleeper.js';
import { createGitHub } from '../../lib/github.js';
import { createGitLabForge } from '../../lib/forge.js';
import { createPrWatcher } from '../../lib/prwatch.js';
import { builtinTools } from '../../lib/builtintools.js';
import { runTurnLoop } from '../../public/turnloop.js';
import { needsApproval } from '../../public/approval.js';
import * as gitx from '../../lib/git.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ciwait-'));
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

// ---- real jobs
const T0 = Date.parse('2026-12-20T10:00:00Z'); const at = (min) => new Date(T0 + min * 60000).toISOString();
const job = (o = {}) => ({ id: 1, name: 'Checks (windows)', status: 'completed', conclusion: 'success', runner: 'GitHub Actions 12', steps: 9, notes: [], created: at(0), ended: at(4), url: 'https://github.com/o/r/actions/runs/7/job/1', ...o });
const NO_MAC = job({ id: 2, name: 'macOS app', conclusion: 'cancelled', runner: '', steps: 0, ended: at(15), notes: ['The job was not acquired by Runner of type hosted even after multiple attempts'] });
const BY_PERSON = job({ id: 3, conclusion: 'cancelled', notes: ['The run was canceled by @1-7x2.', 'The operation was canceled.'] });
const REPLACED = job({ id: 4, conclusion: 'cancelled', notes: ['Canceling since a higher priority waiting request for build-90 exists', 'The operation was canceled.'] });
const TOO_LONG = job({ id: 5, name: 'review', conclusion: 'cancelled', runner: 'comedy-agent-win', notes: ['The job has exceeded the maximum execution time of 45m0s', 'The operation was canceled.'] });
const DEPENDS = job({ id: 6, name: 'release', conclusion: 'cancelled', runner: '', steps: 0, ended: at(0) });
const BROKEN = job({ id: 8, name: 'Checks (linux)', conclusion: 'failure', failedStep: 'Run the checks', notes: ['Process completed with exit code 1.'] });
const run = (jobs, o = {}) => ({ id: 7, name: 'Build', url: 'https://github.com/o/r/actions/runs/7', attempt: 1, status: 'completed', conclusion: 'failure', created: at(0), jobs, ...o });

test('why a check did not pass: only a real failure is an error', () => {
  const kind = (j) => causeOf(j)?.kind ?? null;
  assert.equal(kind(job()), null);
  assert.equal(kind(job({ conclusion: 'skipped' })), null);
  assert.equal(kind(NO_MAC), 'noRunner');
  assert.equal(kind({ ...NO_MAC, notes: [] }), 'noRunner', 'no reason written, but no machine and no step in 15 minutes');
  assert.equal(kind(BY_PERSON), 'person');
  assert.equal(kind(REPLACED), 'replaced');
  assert.equal(kind(TOO_LONG), 'timeLimit');
  assert.equal(kind(DEPENDS), 'follow');
  assert.equal(kind(BROKEN), 'error');
  assert.equal(kind(job({ conclusion: 'failure', runner: '', steps: 0, notes: ['The job was not started because recent account payments have failed or your spending limit needs to be increased.'] })), 'billing');
  assert.equal(kind(job({ conclusion: 'failure', notes: ['The self-hosted runner: comedy-agent-win lost communication with the server. Verify the machine is running.'] })), 'lostRunner');
  // A test that prints such a sentence and fails is still a failing test.
  assert.equal(kind(job({ conclusion: 'failure', failedStep: 'Run the checks', notes: ['not ok 3 - The job was not acquired by Runner of type hosted'] })), 'error');
  assert.equal(kind(job({ conclusion: 'action_required' })), 'approval');
});

test('the verdict of a commit: passed, failed, stopped (run it again once), not available', () => {
  const out = (runs, o = {}) => judgeCi({ runs, ...o });
  assert.equal(out([run([job(), job({ id: 9 })], { conclusion: 'success' })]).outcome, 'passed');
  const mac = out([run([job(), NO_MAC, DEPENDS])]);
  assert.equal(mac.outcome, 'stopped');
  assert.deepEqual(mac.stopped.map((x) => x.job.name), ['macOS app'], 'a job stopped because of it is not a cause');
  assert.deepEqual([mac.passed, mac.total], [1, 3]);
  assert.equal(out([run([job(), NO_MAC], { attempt: 2 })]).outcome, 'unavailable', 'stopped again: never a third try');
  assert.equal(out([run([BY_PERSON])]).outcome, 'unavailable', 'a person stopped it: not against their will');
  assert.equal(out([run([NO_MAC, BROKEN])]).outcome, 'failed', 'an error comes first');
  assert.equal(out([run([NO_MAC])], { canRerun: false }).outcome, 'unavailable');
  assert.equal(out([], { others: [{ name: 'netlify', state: 'failure', url: 'u' }, { name: 'x', state: 'success' }] }).outcome, 'failed');
  // A workflow file with a mistake: a run with no job at all.
  const broken = out([run([], { conclusion: 'startup_failure' })]);
  assert.equal(broken.outcome, 'failed');
  assert.match(ciText(broken), /Build — failed: “the run could not start: look at its workflow file”/);
});

test('what the model reads: the cause, the exact call for one rerun, and what to tell the user when there is no result', () => {
  const ask = { repository: 'o/r', number: 5 };
  const stopped = ciText(judgeCi({ runs: [run([job(), NO_MAC])] }), { ask, sha: 'abcdef1234', waited: 15 * 60000 });
  assert.match(stopped, /^CI result: STOPPED on commit abcdef1 \(waited 15m\), with no error in a check\. 1 of 2 checks passed\./);
  assert.match(stopped, /macOS app — no machine came to run it: “The job was not acquired by Runner/);
  assert.match(stopped, /run it again, once: github_checks \{"action":"rerun_failed","repository":"o\/r","run_id":7\}\. Then wait/);
  const twice = ciText(judgeCi({ runs: [run([job(), NO_MAC], { attempt: 2 })] }), { ask });
  assert.match(twice, /^CI result: NOT AVAILABLE/);
  assert.match(twice, /Do not wait or run it again\./);
  assert.match(twice, /1\. Why there is no CI result: macOS app did not run to the end, and not because of an error in the code\. macOS app: no machine came to run it \(The job was not acquired/);
  assert.match(twice, /2\. What you did: waited for CI and looked at the cause; it has been run again already \(attempt 2\) and stopped again\./);
  assert.match(twice, /3\. What they should do now: run it again later with the link below \(Re-run failed jobs\)/);
  assert.match(twice, /Link: https:\/\/github\.com\/o\/r\/actions\/runs\/7\/job\/1/);
  const person = ciText(judgeCi({ runs: [run([BY_PERSON])] }), { ask });
  assert.match(person, /a person stopped it: “The run was canceled by @1-7x2\.”/);
  assert.match(person, /it was not run again, because that would not help/);
  const both = ciText(judgeCi({ runs: [run([NO_MAC, { ...BY_PERSON, name: 'review' }], { attempt: 2 })] }), { ask });
  assert.match(both, /macOS app: no machine came to run it \(.*\); review: a person stopped it \(The run was canceled by @1-7x2\.\)/);
  const failed = ciText(judgeCi({ runs: [run([job(), BROKEN, NO_MAC])] }), { ask, logs: [{ name: BROKEN.name, text: 'not ok 3 - adds' }] });
  assert.match(failed, /^CI result: FAILED\. 1 of 3 checks failed, 1 passed\.\n- Checks \(linux\), step “Run the checks” — failed: “Process completed with exit code 1\.” \(job_id 8, run_id 7/);
  assert.match(failed, /Stopped, not failed:\n- macOS app/);
  assert.match(failed, /End of the log of Checks \(linux\):\n```\nnot ok 3 - adds/);
  assert.match(failed, /job_logs","repository":"o\/r","job_id":8/);
  assert.match(ciText({ outcome: 'none', conflict: true }), /merge conflicts/);
});

// ---- the wait, on a clock that only moves when it rests
function clock({ wakes = [] } = {}) {
  let t = T0; const rests = []; const seen = [];
  return {
    now: () => t, rests, seen, move: (ms) => { t += ms; },
    hold: () => ({ progress: (p) => seen.push(p), sleep: async (ms) => { rests.push(ms); t += ms; return wakes[rests.length - 1] || ''; }, close: () => { seen.push('closed'); } }),
  };
}
const wait = (c, source, opts = {}) => createCiWaiter({ hold: c.hold, now: c.now, limits: opts.limits }).wait({ sha: 'a'.repeat(40), url: 'https://github.com/o/r/pull/5', hasCi: true, ...source }, { ask: { repository: 'o/r', number: 5 }, ...opts });
const live = (jobs, o = {}) => ({ runs: [run(jobs, { status: 'in_progress', conclusion: '', ...o })], others: [] });
const over = (jobs, o = {}) => ({ runs: [run(jobs, { conclusion: 'success', ...o })], others: [] });
const running = job({ status: 'in_progress', conclusion: '' });

test('the wait: until every check is done, with how far it is; the reasons and logs of what did not pass', async () => {
  const c = clock(); let n = 0;
  const r = await wait(c, { read: async () => { n++; return n === 1 ? { runs: [], others: [] } : n < 5 ? live([job(), { ...running, id: 9 }]) : over([job(), job({ id: 9 })], { created: at(-60) }); } });
  assert.match(r.text, /^CI result: PASSED on commit aaaaaaa \(waited \S+\)\. All 2 checks passed\./);
  assert.equal(r.meta.ci.outcome, 'passed');
  assert.ok(r.meta.sleep.sleptMs > 0, 'waiting is not silence (the heartbeat)');
  assert.deepEqual(c.seen[1], { done: 1, total: 2 });
  assert.equal(c.seen.at(-1), 'closed');

  const asked = [];
  const bad = await wait(clock(), { read: async () => over([{ ...BROKEN, notes: undefined }], { created: at(-60) }), notes: async (j) => { asked.push(j.id); return ['Process completed with exit code 1.']; }, log: async () => '2026-12-20T10:00:01.1234567Z not ok 4 - the sum\n2026-12-20T10:00:02.1234567Z ##[error]Process completed with exit code 1.' });
  assert.deepEqual(asked, [8]);
  assert.match(bad.text, /```\nnot ok 4 - the sum\n##\[error\]Process completed with exit code 1\.\n```/);
});

test('the wait never goes on for nothing: no CI, a queue nobody serves, a service that is away, a CI that takes hours', async () => {
  const none = clock(); const r = await wait(none, { read: async () => ({ runs: [], others: [] }), hasCi: false });
  assert.match(r.text, /^CI result: NONE/); assert.ok(none.now() - T0 <= LIMITS.startNoCi + 5000);

  const q = clock(); q.move(60_000);
  const queue = await wait(q, { read: async () => live([job(), job({ id: 3, name: 'review', status: 'queued', conclusion: '', runner: '', steps: 0, labels: ['self-hosted', 'comedy'] })]) });
  assert.match(queue.text, /review has waited 2\dm.*for a machine with the labels self-hosted, comedy, and none came/);
  assert.match(queue.text, /turn on the machine \(the self-hosted runner\)/);

  const off = clock(); const away = await wait(off, { read: async () => { throw new Error('fetch failed'); } });
  assert.match(away.text, /NOT AVAILABLE[\s\S]*the checks could not be read \(fetch failed\)/);
  assert.ok(off.now() - T0 >= LIMITS.offline && off.now() - T0 < LIMITS.offline + 60_000);
  const signedOut = clock(); assert.match((await wait(signedOut, { read: async () => { throw new Error('Not found on GitHub: sign in with `gh auth login` or add a token for private repositories.'); } })).text, /could not be read/);
  assert.equal(signedOut.now(), T0, 'no access does not get better by waiting');

  const long = clock(); const slow = await wait(long, { read: async () => live([running]) });
  assert.match(slow.text, /^CI result: STILL RUNNING/); assert.match(slow.text, /What they should do now/);
  assert.equal(slow.meta.ci.outcome, 'running');
  // An error is told at the limit, not "still running".
  assert.match((await wait(clock(), { read: async () => live([BROKEN, running]) })).text, /^CI result: FAILED/);
});

test('the wait ends when the user writes or presses Stop Waiting, and follows a newer commit', async () => {
  const said = await wait(clock({ wakes: ['', 'message'] }), { read: async () => live([job(), running]) });
  assert.match(said.text, /^The user wrote a message, so the wait for CI stopped after 10s\. 1 of 2 checks are done so far\./);
  assert.match(said.text, /wait again after that: github_checks \{"action":"wait","repository":"o\/r","number":5\}/);
  const stop = await wait(clock({ wakes: ['user'] }), { read: async () => live([running]) });
  assert.match(stop.text, /^CI result: NOT WAITED FOR/);

  const seen = [];
  const next = await wait(clock(), { newest: async () => 'b'.repeat(40), read: async (sha) => { seen.push(sha[0]); return sha[0] === 'a' ? over([REPLACED], { created: at(-60) }) : over([job()], { created: at(-60) }); } });
  assert.deepEqual(seen, ['a', 'b']);
  assert.match(next.text, /^CI result: PASSED on commit bbbbbbb/);
});

test('checks that started a moment ago may be joined by more: one that is done at once is looked at twice', async () => {
  let n = 0; const c = clock();
  const r = await wait(c, { read: async () => { n++; return n === 1 ? over([job()], { created: at(0) }) : n < 4 ? live([job(), { ...running, id: 9 }]) : over([job(), BROKEN], { created: at(0) }); } });
  assert.match(r.text, /^CI result: FAILED/);
});

test('counting: a run with no job yet, jobs that wait for a person, checks of other services', () => {
  assert.deepEqual(ciTally({ runs: [run([], { status: 'queued', conclusion: '' })], others: [{ name: 'x', state: 'pending', pending: true }] }).total, 2);
  const person = ciTally({ runs: [run([job(), job({ id: 2, conclusion: 'action_required' })], { status: 'waiting', conclusion: '' })], others: [] });
  assert.equal(person.open.length, 0);
  // One job done and the run goes on: more jobs come (they need the first one).
  assert.equal(ciTally({ runs: [run([job()], { status: 'in_progress', conclusion: '' })], others: [] }).open.length, 1);
});

test('the end of a log: times and colours gone, test names from further up kept', () => {
  const lines = ['2026-12-20T10:00:01.1Z not ok 12 - the total is wrong', ...Array.from({ length: 80 }, (_, i) => `2026-12-20T10:00:02.1Z line ${i}`), '2026-12-20T10:00:03.1Z \x1b[31m##[error]Process completed with exit code 1.\x1b[0m', '2026-12-20T10:00:04.1Z Post job cleanup.'];
  const out = logTail(lines.join('\n'));
  assert.match(out, /^not ok 12 - the total is wrong\n…\n/);
  assert.match(out, /##\[error\]Process completed with exit code 1\.$/);
  assert.doesNotMatch(out, /2026-12-20T|Post job|\x1b/);
});

// ---- the row above the message box (lib/sleeper.js)
test('the sleeper holds a wait like a timer: listed with its progress, woken by a message, Stop or the button', async () => {
  const events = []; const s = createSleeper({ getTask: () => null, publish: (type, data) => events.push([type, data.kind, data.why]) });
  const h = s.hold({ sessionId: 'c1', kind: 'ci', reason: 'o/r #5' });
  h.progress({ done: 1, total: 3 });
  assert.deepEqual(s.list('c1').map((x) => [x.kind, x.reason, x.progress]), [['ci', 'o/r #5', { done: 1, total: 3 }]]);
  assert.equal(await h.sleep(5), '');
  const rest = h.sleep(60_000); assert.equal(s.wake('c1', '', 'message'), 1); assert.equal(await rest, 'message');
  assert.equal(await h.sleep(60_000), 'message', 'woken stays woken');
  h.close(); h.close();
  assert.equal(s.list('c1').length, 0);
  assert.deepEqual(events, [['sleep.started', 'ci', undefined], ['sleep.ended', 'ci' && undefined, 'message']]);
  const ac = new AbortController(); const h2 = s.hold({ sessionId: 'c1', signal: ac.signal }); const r2 = h2.sleep(60_000); ac.abort(); assert.equal(await r2, 'stop'); h2.close();
});

// ---- what is read
function mock(table) {
  const calls = [];
  globalThis.fetch = async (u, o = {}) => {
    const url = new URL(String(u)); const method = o.method || 'GET'; calls.push(`${method} ${url.pathname}${url.search}`);
    const hit = Object.entries(table).find(([k]) => k === `${method} ${url.pathname}`);
    const body = hit ? (typeof hit[1] === 'function' ? hit[1](url) : hit[1]) : null;
    return new Response(body == null && !hit ? '{"message":"Not Found"}' : typeof body === 'string' ? body : JSON.stringify(body), { status: hit ? 200 : 404 });
  };
  return calls;
}
const SHA = 'c'.repeat(40);
const apiRun = (o = {}) => ({ id: 70, workflow_id: 1, name: 'Build', event: 'pull_request', head_branch: 'x', status: 'completed', conclusion: 'failure', run_attempt: 1, updated_at: 'u', created_at: at(0), html_url: 'https://github.com/o/r/actions/runs/70', ...o });

test('GitHub: the newest run of each workflow, its jobs once they are done only once, and other services', async () => {
  const calls = mock({
    'GET /repos/o/r/actions/runs': { workflow_runs: [apiRun(), apiRun({ id: 60 }), apiRun({ id: 80, workflow_id: 2, event: 'issue_comment' })] },
    [`GET /repos/o/r/commits/${SHA}/check-runs`]: { check_runs: [{ name: 'Checks', status: 'completed', conclusion: 'success', app: { slug: 'github-actions' } }, { name: 'netlify', status: 'in_progress', conclusion: null, app: { slug: 'netlify' }, html_url: 'n' }] },
    [`GET /repos/o/r/commits/${SHA}/status`]: { statuses: [{ context: 'Full checks', state: 'success', target_url: 's' }] },
    'GET /repos/o/r/actions/runs/70/jobs': { jobs: [
      { id: 2, name: 'macOS app', status: 'completed', conclusion: 'cancelled', runner_id: 0, runner_name: '', steps: [], labels: ['macos-14'], created_at: at(0), completed_at: at(15), html_url: 'j2' },
      { id: 3, name: 'Linux', status: 'completed', conclusion: 'failure', runner_name: 'GitHub Actions 3', steps: [{ name: 'Set up', conclusion: 'success' }, { name: 'Run the checks', conclusion: 'failure' }], created_at: at(0), completed_at: at(3), html_url: 'j3' },
      { id: 4, name: 'deploy', status: 'waiting', conclusion: null, steps: [], created_at: at(3), html_url: 'j4' }] },
    'GET /repos/o/r/check-runs/2/annotations': [{ annotation_level: 'notice', message: 'Due to capacity constraints…' }, { annotation_level: 'warning', message: 'old Node' }, { annotation_level: 'failure', message: NO_MAC.notes[0] }],
  });
  const gh = createGitHub(async () => 'tok', { useCli: () => false }); const rp = { owner: 'o', repo: 'r' };
  const kept = new Map(); const s = await gh.ciState(rp, SHA, kept); await gh.ciState(rp, SHA, kept);
  assert.deepEqual(s.runs.map((r) => r.id), [70]);
  assert.deepEqual(s.runs[0].jobs.map((j) => [j.name, j.conclusion, j.runner, j.steps, j.failedStep]), [['macOS app', 'cancelled', '', 0, ''], ['Linux', 'failure', 'GitHub Actions 3', 2, 'Run the checks'], ['deploy', 'action_required', '', 0, '']]);
  assert.deepEqual(s.others.map((c) => [c.name, c.pending]), [['netlify', true], ['Full checks', false]], 'Actions’ own checks are counted as jobs');
  assert.equal(calls.filter((c) => c.includes('/runs/70/jobs')).length, 1);
  assert.deepEqual(await gh.jobNotes(rp, 2), [NO_MAC.notes[0], 'old Node']);
});

test('GitLab: its words become GitHub’s, a job run again counts once with its attempt', async () => {
  const gl = createGitLabForge({ tokenOf: async () => 't', useCli: () => false, fetchImpl: async (u, o = {}) => {
    const p = new URL(String(u)).pathname.replace('/api/v4', '');
    if (/\/retry$/.test(p)) return new Response(JSON.stringify({ id: 5, method: o.method }));
    if (/\/trace$/.test(p)) return new Response('all the log');
    if (/\/jobs$/.test(p)) return new Response(JSON.stringify([
      { id: 11, name: 'test', status: 'failed', failure_reason: 'stuck_or_timeout_failure', created_at: at(0), finished_at: at(60) }, { id: 21, name: 'test', status: 'failed', failure_reason: 'stuck_or_timeout_failure', created_at: at(61), finished_at: at(120) },
      { id: 12, name: 'lint', status: 'failed', failure_reason: 'script_failure', allow_failure: true, started_at: at(1), created_at: at(0), finished_at: at(2) }]));
    return new Response(JSON.stringify([{ id: 5, source: 'push', ref: 'x', status: 'failed', web_url: 'p5', created_at: at(0) }, { id: 4, source: 'push', ref: 'x', status: 'success', web_url: 'p4' }]));
  } });
  const rp = { projectPath: 'g/p' }; const s = await gl.ciState(rp, SHA);
  assert.deepEqual(s.runs.map((r) => [r.id, r.attempt, r.jobs.map((j) => `${j.id} ${j.conclusion}`).join()]), [[5, 2, '21 failure,12 neutral']]);
  const v = judgeCi(s); assert.equal(v.outcome, 'unavailable'); assert.equal(v.stopped[0].why.kind, 'noRunner');
  assert.equal(await gl.getJobLogs(rp, 21), 'all the log');
  assert.deepEqual(await gl.rerunFailedJobs(rp, 5), { ok: true, runId: 5 });
});

test('github_checks wait and rerun: by number, by the folder’s commit, a commit that was never pushed', async () => {
  const seen = []; let attempt = 1; const watched = [];
  const github = {
    prHead: async (_r, n) => ({ sha: SHA, branch: 'x', url: `https://github.com/o/r/pull/${n}`, conflict: false }), hasToken: async () => true, forBranch: async () => null,
    commitSha: async (_r, ref) => { if (ref === SHA || ref === SHA.slice(0, 12)) return SHA; throw new Error('GitHub answered 422: No commit found for SHA: 1234.'); },
    ciState: async (_r, sha) => { seen.push(sha); return { runs: [run([job(), NO_MAC], { attempt, created: at(-60) })], others: [] }; }, jobNotes: async () => NO_MAC.notes,
    runInfo: async () => ({ sha: SHA, branch: 'x', url: 'u', attempt, status: 'completed' }), rerunFailedJobs: async () => { attempt++; }, getJobLogs: async () => '',
  };
  const tools = builtinTools({ resolveIn: (ws) => ws, github, forge: null, prWatcher: { waited: (chat, sha) => watched.push([chat, sha.slice(0, 1)]) }, getSettings: () => ({}), ciWaiter: createCiWaiter({ hold: clock().hold, now: () => T0 }) });
  const r = await tools.github_checks({ action: 'wait', repository: 'o/r', number: 5 }, '', { sessionId: 'c1' });
  assert.match(r.text, /^CI result: STOPPED/);
  assert.deepEqual(watched, [['c1', 'c'], ['c1', 'c']]);
  const again = await tools.github_checks({ action: 'rerun_failed', repository: 'o/r', run_id: 7 }, '');
  assert.match(again, /^Triggered rerun of failed jobs for workflow run 7\.\n\[Comedy Harness: CI runs on this\..* call github_checks \{"action":"wait","repository":"o\/r","run_id":7\}\. /);
  assert.match((await tools.github_checks({ action: 'wait', repository: 'o/r', run_id: 7 }, '')).text, /^CI result: NOT AVAILABLE/);
  assert.match((await tools.github_checks({ action: 'wait', repository: 'o/r', ref: SHA.slice(0, 12) }, '')).text, /^CI result: NOT AVAILABLE/);
  assert.deepEqual([...new Set(seen)], [SHA]);
  const repo = makeRepo('never-pushed');
  await assert.rejects(() => githubSource({ github, gitx, repo: { owner: 'o', repo: 'r' }, cwd: repo }), /is not on GitHub yet: push it first, then wait/);
});

test('waiting reads, so it runs without asking; running CI again still needs the usual OK', () => {
  const ask = (action) => needsApproval({ name: 'github_checks', args: { action } }, { preset: 'workspace', granted: new Set() });
  assert.equal(!!ask('wait'), false);
  assert.equal(!!ask('rerun_failed'), true);
});

// ---- which commands start CI
const git = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`); return `${r.stdout}${r.stderr}`; };
function makeRepo(name, { ci = true } = {}) {
  const dir = path.join(tmp, name); fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  if (ci) { fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true }); fs.writeFileSync(path.join(dir, '.github', 'workflows', 'build.yml'), 'on: push\n'); }
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'a');
  return dir;
}
test('after a push, a new pull request or a merge: the call that waits for its CI; nothing for other commands', async () => {
  const dir = makeRepo('pushed'); const bare = path.join(tmp, 'origin.git'); git(tmp, 'init', '-q', '--bare', bare); git(dir, 'remote', 'add', 'origin', bare);
  const detect = async () => ({ kind: 'github', repo: { owner: 'o', repo: 'r', projectPath: 'o/r' } });
  const on = (command, output, ok = true, cwd = dir) => ciAfterCommand({ command, output, ok, cwd, detect, gitx });
  git(dir, 'switch', '-q', '-c', 'fix-it'); const head = git(dir, 'rev-parse', 'HEAD').trim();
  const out = git(dir, 'push', '-u', 'origin', 'fix-it');
  const r = await on('git push -u origin fix-it', out);
  assert.deepEqual(r, { tool: 'github_checks', ask: { repository: 'o/r', ref: head.slice(0, 12), branch: 'fix-it' } });
  assert.match(noteFor(r), /^\[Comedy Harness: CI runs on this\. When your own changes are finished, call github_checks \{"action":"wait","repository":"o\/r",/);
  assert.deepEqual(await on('git add -A && git commit -m x && git push && npm test', out, false), r, 'the push went through, a later command failed');
  assert.equal(await on('git push', git(dir, 'push', 'origin', 'fix-it')), null, 'everything was up to date');
  assert.equal(await on('git push', 'fatal: unable to access', false), null);
  assert.equal(await on('git push --dry-run', out), null);
  assert.equal(await on('git push origin --delete old', ' - [deleted]  old'), null);
  assert.equal(await on('git status', 'On branch fix-it'), null);
  const plain = makeRepo('no-ci', { ci: false });
  assert.equal(hasCi(plain), false); assert.equal(hasCi(path.join(dir, '.github')), true);
  assert.equal(await on('git push', out, true, plain), null, 'a project without CI: nothing to wait for');
  assert.deepEqual(await on('gh pr create --fill', 'Creating pull request…\nhttps://github.com/o/r/pull/12\n'), { tool: 'github_checks', ask: { repository: 'o/r', number: 12 } });
  assert.equal(await on('gh pr create --fill', 'https://github.com/o/r/pull/12\n', true, plain), null);
  assert.deepEqual(await on('gh run rerun 50995820258 --failed', ''), { tool: 'github_checks', ask: { repository: 'o/r', run_id: 50995820258 } });
  assert.equal((await on('gh pr merge 12 --squash', 'Merged')).ask.repository, 'o/r');
  assert.equal(await on('gh pr merge 12 --auto', 'will merge later'), null);
});

// ---- the turn
const wantsWait = { repository: 'o/r', number: 5 };
const pushed = `Created PR #5: https://github.com/o/r/pull/5\n${ciNote('github_checks', wantsWait)}`;
const entry = (name, args, content, o = {}) => ({ name, args, content, ok: true, ...o });
const result = (state) => entry('github_checks', { action: 'wait', ...wantsWait }, `${CI_HEAD}${state}`);
test('what a turn still owes before it ends', () => {
  const pr = entry('github_prs', { action: 'create' }, pushed);
  const wanted = { wait: { name: 'github_checks', args: { action: 'wait', ...wantsWait } } };
  assert.equal(ciNext([entry('run_command', { command: 'ls' }, 'a')], {}), null);
  assert.deepEqual(ciNext([pr], {}), wanted);
  assert.equal(ciNext([pr], {}, { asked: 'open the PR, don’t wait for CI' }), null);
  assert.equal(noCiWait('wait for the CI result'), false);
  assert.equal(noCiWait('no need to check the CI'), true);
  assert.equal(ciNext([pr, result('PASSED. All 3 checks passed.')], {}), null);
  assert.deepEqual(ciNext([pr, result('PASSED'), pr], {}), wanted, 'pushed again: its own result');
  assert.deepEqual(ciNext([pr, entry('github_checks', { action: 'wait' }, 'The user wrote a message, so the wait for CI stopped')], {}), wanted);
  assert.equal(ciNext([pr, result('NOT WAITED FOR. The user stopped the wait'), pr], {}), null, 'Stop Waiting counts for the whole answer');
  assert.equal(ciNext([pr, { ...result(''), content: 'Denied by user.', denied: true, ok: false }], {}), null);
  const stopped = ciText(judgeCi({ runs: [run([NO_MAC])] }), { ask: wantsWait });
  const log = [pr, entry('github_checks', { action: 'wait' }, stopped)];
  assert.match(ciNext(log, {}).nudge, /call github_checks \{"action":"rerun_failed","repository":"o\/r","run_id":7\} now/);
  assert.deepEqual(ciNext(log, { ciAgain: true }).note, ['There is no CI result: it was stopped, and not by an error in the code. See {0}', 'https://github.com/o/r/actions/runs/7/job/1']);
  assert.equal(ciNext([pr, result('FAILED. x https://u/1)')], {}, { said: 'CI failed: the linter needs a newer Node.' }), null);
  assert.deepEqual(ciNext([pr, result('FAILED. x https://u/1)')], {}, { said: 'Done!' }).note, ['CI failed. See {0}', 'https://u/1']);
  // The output of a task is shown again and again: the same line in it counts once. A file that has such a line, never.
  const task = entry('manage_task', { action: 'status' }, `[exit code 0]\n${ciNote('github_checks', wantsWait)}`);
  assert.deepEqual(ciNext([task], {}), wanted);
  assert.equal(ciNext([task, result('PASSED'), task], {}), null);
  assert.equal(ciNext([entry('read_file', { path: 'README.md' }, pushed)], {}), null);
  assert.equal(isCiWait({ name: 'github_checks', args: { action: 'pr_checks' } }), false);
});

test('"don’t wait for CI" is understood in the app’s ten languages, and "wait for CI" is not taken for it', () => {
  for (const x of ['don’t wait for CI', "don't wait for the CI result", 'no need to check the CI', 'skip CI', 'open the PR without waiting for CI', 'warte nicht auf CI', 'nicht auf die CI warten', 'no esperes a CI', 'sin esperar a CI', 'n’attends pas la CI', "n'attendez pas la CI", 'sans attendre la CI', 'jangan tunggu CI', 'tidak usah menunggu CI', 'gak usah nunggu CI', 'CI を待たないで', 'CIは待たなくていい', 'CI를 기다리지 마', 'CI 기다릴 필요 없어', 'não espere a CI', 'sem esperar a CI', 'не жди CI', 'не ждите CI', '不用等 CI', '不要等待CI', '别等CI']) assert.equal(noCiWait(x), true, x);
  for (const x of ['wait for the CI result', 'wait until CI is done, don’t stop before', 'fix CI', 'the CI fails, don’t change the tests', 'warte auf CI', 'attends la CI', 'tunggu CI', 'espera a CI', 'CI を待って', 'CI를 기다려', '等 CI', 'why does CI not wait for the build?', 'не забудь подождать CI', 'jangan lupa tunggu CI', 'no olvides esperar a CI', 'n’oublie pas d’attendre la CI', '不要忘记等 CI', 'vergiss nicht, auf CI zu warten', 'não esqueça de esperar a CI', 'open a social card, no waiting', 'don’t forget to wait for CI', '忘れないで CI を待って', 'no toques la CI, espera aquí']) assert.equal(noCiWait(x), false, x);
});

function surface(replies, results, { asked = 'fix it and open a pull request', steer = [] } = {}) {
  const ev = []; const log = []; let n = 0; const defs = [{ name: 'run_command' }, { name: 'github_prs' }];
  return {
    ev, calls: log, aborted: () => false, ctx: (ts) => ({ mode: 'agent', helper: false, automation: false, folder: true, canTools: true, tools: ts.map((x) => x.name), weak: false, light: false, quiet: false, final: false, asked }),
    stepStart: async () => true, takeSteer: () => (steer[n] ? [steer[n]] : []), hasSteer: () => false, deliverSteer: () => {}, tools: () => ({ tools: defs, later: [] }), stepNotes: async () => {}, request: () => [], compact: async () => false,
    newReply: () => ({ content: '', toolCalls: [] }), replayId: () => '', stream: async (r) => { ev.push(['model']); Object.assign(r, { content: '', toolCalls: [], ...replies[n++] }); }, isLocal: () => true, notice: () => {}, waitNet: async () => {}, pause: async () => {}, busyBudget: () => 0, modelKey: () => 'm', nextModel: async () => null,
    replyEnded: () => {}, dropReply: () => {}, leave: () => {}, repair: () => {}, activate: (names) => ev.push(['load', names.join()]), fixNames: (x) => x, evidence: () => '', redo: () => {}, recallLatest: () => null, webOn: () => false, localNote: () => '', searched: () => false, lookup: async () => false,
    commitReply: (r) => ev.push(['reply', r.content]), statusOnly: () => {}, nudge: (text) => ev.push(['nudge', text]), appendNote: (r, note) => ev.push(['note', note]), log: () => log, workspace: () => 'C:/w', shipInfo: async () => ({ platform: 'win32', files: [] }), workCheck: async () => ({ leftovers: [], verify: null }), pageAddress: () => '', openTodos: () => [], readFile: async () => '',
    review: async () => ({ problems: false }), preview: async () => '', runHooks: async () => null, finishJob: async () => ev.push(['finish']), answered: () => false, parallelSafe: () => false, formTeam: () => {}, readOnly: () => false,
    runTool: async (tc) => { const out = results[`${tc.name} ${tc.args.action}`]; return { ok: true, output: typeof out === 'function' ? out() : out }; },
    toolResult: (tc, r) => { log.push({ id: tc.id, name: tc.name, args: tc.args, content: r.output, ok: r.ok !== false }); ev.push(['ran', tc.name, tc.args.action]); }, afterGroup: () => {}, stepLimit: () => ev.push(['limit']),
  };
}
const tcall = (name, args) => ({ id: `${name}${Math.random()}`, name, args });
const goes = (h) => h.ev.filter((e) => ['ran', 'nudge', 'note', 'finish', 'reply'].includes(e[0]) && e[1] !== '').map((e) => (e[0] === 'ran' ? e[2] : e[0] === 'reply' ? `“${e[1]}”` : e[0]));

test('a turn that opened a pull request waits for CI by itself, runs it again once, and says why there is no result', async () => {
  let runs = 0;
  const wait2 = () => ciText(judgeCi({ runs: [run([job(), NO_MAC], { attempt: ++runs })] }), { ask: wantsWait });
  const h = surface([
    { toolCalls: [tcall('github_prs', { action: 'create' })] },
    { content: 'The pull request is open.' },
    { toolCalls: [tcall('github_checks', { action: 'rerun_failed', run_id: 7 })] },
    { content: 'I ran it again.' },
    { content: 'CI has no result: no Mac came, twice. Run it again later.' },
  ], { 'github_prs create': pushed, 'github_checks wait': wait2, 'github_checks rerun_failed': `Triggered rerun.\n${ciNote('github_checks', { repository: 'o/r', run_id: 7 })}` });
  const { done } = await runTurnLoop(h, { maxSteps: 12, asked: 'open a pull request', askedPlain: 'open a pull request' });
  assert.equal(done, true);
  assert.deepEqual(goes(h), ['create', '“The pull request is open.”', 'wait', 'rerun_failed', '“I ran it again.”', 'wait', '“CI has no result: no Mac came, twice. Run it again later.”', 'finish']);
  assert.ok(h.ev.some((e) => e[0] === 'load' && e[1] === 'github_checks'), 'the tool is loaded for the model');
  assert.deepEqual(h.calls.filter(isCiWait).map((c) => c.args), [{ action: 'wait', ...wantsWait }, { action: 'wait', repository: 'o/r', run_id: 7 }]);
});

test('a small model that ends without a word about it: asked once to run it again, then the answer gets the note', async () => {
  const stopped = ciText(judgeCi({ runs: [run([NO_MAC])] }), { ask: wantsWait });
  const h = surface([{ toolCalls: [tcall('github_prs', { action: 'create' })] }, { content: 'Done.' }, { content: 'Done.' }, { content: 'Done.' }], { 'github_prs create': pushed, 'github_checks wait': stopped });
  await runTurnLoop(h, { maxSteps: 12, asked: 'open a pull request', askedPlain: 'open a pull request' });
  assert.deepEqual(goes(h), ['create', '“Done.”', 'wait', '“Done.”', 'nudge', '“Done.”', 'note', 'finish']);
  assert.match(h.ev.find((e) => e[0] === 'note')[1], /^\*There is no CI result: .* See https:\/\/github\.com\/o\/r\/actions\/runs\/7\/job\/1\*$/);
});

test('"don’t wait for CI", also said while it works: the turn ends with its answer', async () => {
  const replies = [{ toolCalls: [tcall('github_prs', { action: 'create' })] }, { content: 'The pull request is open.' }];
  const results = { 'github_prs create': pushed, 'github_checks wait': `${CI_HEAD}PASSED` };
  const h = surface(replies, results, { asked: 'open a PR and don’t wait for CI' });
  await runTurnLoop(h, { maxSteps: 12, asked: 'open a PR and don’t wait for CI', askedPlain: '' });
  assert.deepEqual(goes(h), ['create', '“The pull request is open.”', 'finish']);
  const late = surface(replies, results, { steer: [null, { kind: 'message', text: 'no need to wait for the CI result' }] });
  await runTurnLoop(late, { maxSteps: 12, asked: 'open a PR', askedPlain: '' });
  assert.equal(late.calls.some(isCiWait), false);
});

test('watching with Auto-Fix CI on asks for no second fix of a failure the turn has seen', async () => {
  const events = []; let state = 'in_progress'; let headSha = SHA;
  const pr = () => ({ number: 5, title: 't', state: 'open', head: 'x', base: 'main', headSha, url: 'u', checks: [{ name: 'Linux', state }], reviewThreads: [], reviewComments: [] });
  const w = createPrWatcher({ get: async () => pr(), listWorkflowRuns: async () => [] }, { onEvent: (_c, ev) => events.push(ev) });
  await w.watch({ chatId: 'c1', repo: { owner: 'o', repo: 'r' }, number: 5, autoFix: true });
  w.waited('c1', SHA); state = 'failure'; await w.checkNow('c1');
  assert.deepEqual(events.map((e) => [e.type, e.autoFix]), [['checks_failed', false]]);
  headSha = 'd'.repeat(40); await w.checkNow('c1');
  assert.deepEqual(events.map((e) => e.autoFix), [false, true], 'a later commit is watched as before');
  w.stopAll();
});
