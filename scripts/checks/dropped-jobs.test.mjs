// GitHub drops a job when no machine is free for it within 15 minutes (2026-12-28: five times in a row for one release, each
// time started again by hand). scripts/release/dropped-jobs.mjs starts such jobs again, and nothing else. The shapes here are
// the ones GitHub's API gave for those runs. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, isDropped, MAX_TRIES, WORKFLOWS } from '../release/dropped-jobs.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const run = (more = {}) => ({ id: 500, path: '.github/workflows/build.yml', status: 'completed', conclusion: 'failure', event: 'push', head_branch: 'main', head_sha: 'a'.repeat(40), run_attempt: 1, ...more });
const ran = (name, conclusion = 'success') => ({ name, conclusion, runner_id: 1000004597, steps: [{ name: 'Set up job' }, { name: 'Run every check' }] });
const DROPPED = { name: 'tests (macos-latest)', conclusion: 'cancelled', runner_id: 0, runner_name: '', steps: [] }; const RELEASE = { name: 'release', conclusion: 'skipped', runner_id: null, steps: [] };
const JOBS = [ran('plan'), ran('tests (windows-latest)'), ran('tests (ubuntu-latest)'), DROPPED, ran('macos'), RELEASE, ran('dropped')];

test('a job that never had a machine is started again, and says for which one', () => {
  const said = decide({ run: run(), jobs: JOBS, newest: 500 }); assert.equal(said.restart, true); assert.match(said.why, /no machine for tests \(macos-latest\): started again \(try 2 of 12\)/);
  assert.equal(decide({ run: run(), jobs: [...JOBS, { ...DROPPED, name: 'macos' }], newest: '500' }).restart, true, 'two of them');
  assert.ok(isDropped(DROPPED)); for (const j of [RELEASE, ran('x', 'failure'), ran('x', 'cancelled'), { ...DROPPED, conclusion: null }, { ...DROPPED, runner_id: 7 }, { ...DROPPED, steps: [{}] }]) assert.ok(!isDropped(j), JSON.stringify(j));
});

test('nothing else is ever started again', () => {
  const no = (what, more, why) => { const said = decide({ run: run(), jobs: JOBS, newest: 500, ...more }); assert.equal(said.restart, false, what); assert.match(said.why, why, what); };
  no('a test that failed', { jobs: [ran('plan'), ran('tests (macos-latest)', 'failure'), RELEASE] }, /No job was dropped/);
  no('a test that failed beside a dropped job', { jobs: [...JOBS, ran('windows', 'failure')] }, /has to be read: windows/);
  no('a job that ran into its time limit', { jobs: [...JOBS, ran('linux', 'cancelled')] }, /has to be read: linux/);
  no('stopped by somebody, or by a newer push', { run: run({ conclusion: 'cancelled' }) }, /was stopped/);
  no('a newer run is there: it would be stopped, or older code released after it', { newest: 501 }, /newer run/); no('and when GitHub names none', { newest: undefined }, /newer run/);
  no('the pull request is closed', { run: run({ event: 'pull_request' }), open: false }, /closed/);
  no('often enough', { run: run({ run_attempt: MAX_TRIES }) }, /12 times/); assert.equal(decide({ run: run({ run_attempt: MAX_TRIES - 1 }), jobs: JOBS, newest: 500 }).restart, true);
  no('green', { run: run({ conclusion: 'success' }) }, /Nothing failed/); no('still going', { run: run({ status: 'in_progress', conclusion: null }) }, /hasn’t ended/); no('another workflow', { run: run({ path: '.github/workflows/claude.yml' }) }, /build\.yml/);
});

// The script as GitHub runs it, with a stand-in for GitHub's API.
const servers = []; after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
async function script(id, { answers, late = 0 }) {
  const calls = []; let asked = 0;
  const s = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url); calls.push(`${req.method} ${url}`); const hit = Object.entries(answers).find(([k]) => url.startsWith(`/repos/o/r/${k}`)); let body = hit?.[1];
    if (url === '/repos/o/r/actions/runs/500' && asked++ < late) body = { ...body, status: 'in_progress', conclusion: null };
    res.writeHead(req.method === 'POST' ? 201 : body ? 200 : 403, { 'content-type': 'application/json' }); res.end(req.method === 'POST' ? '' : JSON.stringify(body || { message: 'no' }));
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); servers.push(s);
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'release', 'dropped-jobs.mjs'), id], { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${s.address().port}`, GITHUB_STEP_SUMMARY: '', GH_TOKEN: 't', REPO: 'o/r', PAUSE_MS: '20' }, windowsHide: true });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; }); const code = await new Promise((r) => { child.on('close', r); }); return { code, out, calls, posts: calls.filter((c) => c.startsWith('POST')) };
}

test('the script waits until the run has ended, starts its failed jobs once, and never ends red itself', { timeout: 60000 }, async () => {
  const pr = run({ event: 'pull_request', head_branch: 'my-branch' }); const pull = (state, sha = pr.head_sha) => [{ state, head: { sha } }];
  const github = (r, more = {}) => ({ 'actions/runs/500/jobs': { jobs: JOBS }, 'actions/runs/500': r, 'actions/workflows/build.yml/runs': { workflow_runs: [{ id: 500 }] }, [`commits/${r.head_sha}/pulls`]: pull('open'), ...more });
  const [main, open, closed, moved, refused, odd] = await Promise.all([
    script('500', { answers: github(run()), late: 3 }), script('500', { answers: github(pr) }), script('500', { answers: github(pr, { [`commits/${pr.head_sha}/pulls`]: pull('closed') }) }),
    script('500', { answers: github(pr, { [`commits/${pr.head_sha}/pulls`]: pull('open', 'b'.repeat(40)) }) }), script('500', { answers: {} }), script('5; rm', { answers: {} }),
  ]);
  // The install check is a workflow of its own (2026-12-28: it had to be started again by hand). It is compared with its own runs.
  const live = run({ ...pr, path: '.github/workflows/setup-live.yml' }); const setup = await script('500', { answers: { 'actions/runs/500/jobs': { jobs: [ran('install (windows-latest, obsidian gh)'), { ...DROPPED, name: 'install (macos-latest, ollama obsidian gh)' }, ran('dropped')] }, 'actions/runs/500': live, 'actions/workflows/setup-live.yml/runs': { workflow_runs: [{ id: 500 }] }, 'actions/workflows/build.yml/runs': { workflow_runs: [{ id: 999 }] }, [`commits/${pr.head_sha}/pulls`]: pull('open') } });
  assert.deepEqual(setup.posts, ['POST /repos/o/r/actions/runs/500/rerun-failed-jobs'], setup.out); assert.match(setup.out, /no machine for install \(macos-latest/);
  assert.deepEqual(main.posts, ['POST /repos/o/r/actions/runs/500/rerun-failed-jobs'], main.out); assert.equal(main.calls.filter((c) => c === 'GET /repos/o/r/actions/runs/500').length, 4, 'asked until it had ended'); assert.ok(main.calls.includes('GET /repos/o/r/actions/workflows/build.yml/runs?branch=main&event=push&per_page=1'));
  assert.equal(open.posts.length, 1, open.out); for (const r of [closed, moved, refused, odd]) assert.equal(r.posts.length, 0, r.out); assert.match(refused.out, /::warning::Run 500 was not started again: .*403/); assert.equal(odd.calls.length, 0);
  assert.deepEqual([main, open, closed, moved, refused, odd].map((r) => r.code), [0, 0, 0, 0, 0, 0], 'a red run on main’s newest commit would stop the app’s Update button');
});

test('the workflows: the build calls it by its file, and only main’s own code gets the right to start jobs', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8').replace(/\r\n/g, '\n'); const build = read('build.yml'); const again = read('restart-dropped.yml');
  const last = build.slice(build.indexOf('\n  dropped:\n')); assert.match(last, /needs: \[big, tests, windows, linux, macos, release\]/, 'it is the last one');
  // When it looks: tried with every word GitHub may have for a job, also one that isn't on its list. (It waited for "failure" and "cancelled",
  // and a dropped job was neither: it was skipped five times.)
  const rule = /\n    if: \$\{\{ (.+) \}\}\n/.exec(last)[1].replace(/needs\.(\w+)\.(result|outputs\.big)/g, (m, job, what) => (what === 'result' ? `r.${job}` : 'big')).replace('github.event_name', 'event').replace(/ == /g, ' === ').replace(/ != /g, ' !== '); assert.match(rule, /^always\(\) && /);
  const looks = new Function('always', 'r', 'event', 'big', `return ${rule};`); const go = (event, big, r = {}) => looks(() => true, { tests: 'success', windows: 'success', linux: 'success', macos: 'success', release: 'success', ...r }, event, big);
  assert.deepEqual([go('push', 'true'), go('pull_request', 'true'), go('pull_request', 'false', { tests: 'skipped' })], [false, false, false], 'it rests while all is green, and when a small pull request has no tests');
  for (const word of ['failure', 'cancelled', 'skipped', 'abandoned', '']) { assert.equal(go('push', 'true', { tests: word, release: 'skipped' }), true, `main: ${word}`); assert.equal(go('pull_request', 'true', { tests: word }), true, `a big pull request: ${word}`); assert.equal(go('pull_request', 'false', { tests: 'skipped', macos: word, release: 'skipped' }), true, `a small one, its Mac build: ${word}`); }
  assert.match(last, /permissions: \{ actions: write \}/); assert.doesNotMatch(last, /uses:|contents: write/, 'no code of a pull request runs with it'); assert.match(last, /workflows\/restart-dropped\.yml\/dispatches" -f ref=main /);
  // Every workflow that uses a Mac has that last job, and the script knows it.
  const dir = path.join(ROOT, '.github', 'workflows'); assert.deepEqual(fs.readdirSync(dir).filter((f) => /macos-(latest|\d)/.test(read(f).replace(/^\s*#.*$/gm, ''))).sort(), [...WORKFLOWS].sort());
  const step = (yml) => yml.slice(yml.indexOf('      - name: Have dropped jobs started again')).replace(/ *RESULTS: .*\n/, '').trimEnd(); assert.equal(step(read('setup-live.yml')), step(build), 'the same step in both'); assert.match(read('setup-live.yml'), /\n  dropped:\n    needs: install\n    if: \$\{\{ always\(\) && needs\.install\.result != 'success' \}\}\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    permissions: \{ actions: write \}\n/);
  assert.match(again, /\non:\n  workflow_dispatch:\n/); assert.match(again, /\npermissions: \{\}\n/); assert.match(again, /if: github\.ref == 'refs\/heads\/main'/); assert.match(again, /node scripts\/release\/dropped-jobs\.mjs "\$RUN"/); assert.doesNotMatch(again, /contents: write|run: .*\$\{\{/);
  assert.equal(again.match(/continue-on-error: true/g).length, 2, 'neither step can turn main red');
  const release = build.slice(build.indexOf('\n  release:'), build.indexOf('\n  dropped:')); assert.match(release, /GIT_HTTP_LOW_SPEED_LIMIT: 1000, GIT_HTTP_LOW_SPEED_TIME: 20/, 'git doesn’t wait for minutes when GitHub is silent'); assert.match(release, /timeout-minutes: \d+/);
});

// The step as it stands in build.yml, with a stand-in for gh: how often the upload stands still before it works.
const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash'; const noShell = (!fs.existsSync(BASH) && 'no bash here') || (process.platform === 'darwin' && 'a Mac has no timeout, and the release runs on Linux');
test('an upload that stands still is tried again, over the draft it left, and a finished release is never deleted', { skip: noShell, timeout: 60000 }, async () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build.yml'), 'utf8').replace(/\r\n/g, '\n'); const step = /- name: Publish the release\n[\s\S]*?        run: \|\n((?: {10}.*\n|\n)+)/.exec(yml)[1].replace(/^ {10}/gm, '');
  const at = step.indexOf('for try in'); assert.ok(at > 0); assert.match(step, /timeout -k 10 300 gh release create/); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-release-')); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });
  const go = async (name, { still = 0, there = 'none' }) => {
    const dir = path.join(tmp, name); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'state'), there); fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/bash
echo "$2" >> log
case "$2" in
  view) case "$(cat state)" in none) echo "release not found" >&2; exit 1 ;; draft) echo true ;; *) echo false ;; esac ;;
  delete) echo none > state ;;
  create) echo draft > state; if [ "$(grep -c create log)" -le ${still} ]; then sleep 20; fi; echo released > state ;;
esac
`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'step.sh'), `files=(a b)\n${step.slice(at).replace('timeout -k 10 300', 'timeout -k 1 1')}`);
    const c = spawn(BASH, ['-e', '-c', 'PATH="$PWD:$PATH"; . ./step.sh'], { cwd: dir, env: { ...process.env, TAG: 'v1.2.3', REPO: 'o/r', VERSION: '1.2.3', GITHUB_SHA: 'abc', GITHUB_STEP_SUMMARY: 'summary' }, windowsHide: true }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
    const code = await new Promise((r) => { c.on('exit', r); }); return { code, out, did: fs.readFileSync(path.join(dir, 'log'), 'utf8').trim().split('\n').join(' ') };
  };
  const [first, second, never, done] = await Promise.all([go('first', {}), go('second', { still: 1 }), go('never', { still: 9 }), go('done', { there: 'released' })]);
  assert.deepEqual([first.code, first.did], [0, 'view create'], first.out); assert.deepEqual([second.code, second.did], [0, 'view create view delete create'], second.out); assert.match(second.out, /try 1 of 3/);
  assert.deepEqual([never.code, never.did], [1, 'view create view delete create view delete create'], never.out); assert.deepEqual([done.code, done.did], [0, 'view upload'], done.out);
});
