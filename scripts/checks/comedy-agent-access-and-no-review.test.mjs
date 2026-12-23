// Who can reach Comedy Agent (2026-12-19): the app answers only its own page on this PC, and the GitHub runner on this PC
// takes no job somebody else could have written (job-gate.js, the workflows). Also the label "no review", and no "local"
// or "Ollama" in what GitHub shows: a model can come from a provider's API key too. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { createAppServer, startApp } = await import('../comedy-agent/app.mjs');
const { installService, jobGateStatus, syncJobGate, syncRunnerEnv } = await import('../comedy-agent/install-service.mjs');
const { renderSummary } = await import('../comedy-agent/review-engine.mjs');
const { formatCommitMessage } = await import('../comedy-agent/fix-agent.mjs');
const { viaName } = await import('../comedy-agent/config.mjs');
const { buildManifest, renderManifestFormHtml, renderResultHtml } = await import('../comedy-agent/create-github-app.mjs');

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ca-access-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const job = (yml, name) => { const rest = yml.slice(yml.indexOf(`\n  ${name}:\n`) + 1); const end = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/); return end < 0 ? rest : rest.slice(0, end + 2); };
const cond = (text) => /\n {4}if: (>-\n[\s\S]*?\}\}|.*)/.exec(text)?.[1].replace(/\s+/g, ' ') || '';

test('the app answers its own page only: not another website open in the browser, not another address', async () => {
  const { server } = createAppServer({ configPath: path.join(tmp, 'config.json'), repoDir: tmp, env: {}, fetchImpl: async () => { throw new Error('offline'); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port, address } = server.address();
  // (Node's fetch can't set these headers, http can)
  const ask = (p, headers = {}) => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port, path: p, headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject); });
  try {
    assert.equal(address, '127.0.0.1');
    for (const site of ['cross-site', 'same-site']) for (const p of ['/api/state', '/api/models?ollamaUrl=http://127.0.0.1:1', '/github-app/start']) assert.equal(await ask(p, { 'sec-fetch-site': site }), 403, `${p} from ${site}`);
    for (const site of ['same-origin', 'none']) assert.equal(await ask('/api/state', { 'sec-fetch-site': site }), 200, site);
    assert.equal(await ask('/api/state'), 200, 'a program that is not a browser (the CLI, a check)');
    assert.equal(await ask('/', { 'sec-fetch-site': 'cross-site' }), 200, 'the page itself holds nothing private');
    assert.equal(await ask('/github-app/callback?state=x', { 'sec-fetch-site': 'cross-site' }), 400, 'GitHub may come back, and needs its one-time code');
    assert.equal(await ask('/api/state', { host: `192.168.1.5:${port}` }), 403);
  } finally { server.close(); }
  const src = read('scripts/comedy-agent/app.mjs');
  assert.deepEqual([...src.matchAll(/\.listen\(([^)]*)\)/g)].map((m) => m[1]), ["port, '127.0.0.1'"], 'the one address it ever listens on');
});

test('the lock on this PC: a job from somebody else\'s fork never starts, whatever its workflow says', () => {
  const gate = path.join(ROOT, 'scripts/comedy-agent/job-gate.js');
  let n = 0;
  const run = (event, env = {}) => {
    const file = path.join(tmp, `event-${n++}.json`); fs.writeFileSync(file, typeof event === 'string' ? event : JSON.stringify(event));
    const r = spawnSync(process.execPath, [gate], { encoding: 'utf8', windowsHide: true, env: { ...process.env, GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_PATH: file, GITHUB_EVENT_NAME: 'pull_request', ...env } });
    return [r.status, r.stdout];
  };
  const pr = (full_name) => ({ pull_request: { number: 7, head: { repo: full_name ? { full_name } : null } } });
  assert.equal(run(pr('o/r'))[0], 0);
  assert.equal(run(pr('O/R'))[0], 0, 'GitHub names ignore capitals');
  for (const [event, why] of [[pr('someone/r'), /#7 comes from someone\/r/], [pr(''), /a fork that is gone/], [{}, /which pull request/], ['{', /can't be read/]]) {
    const [code, said] = run(event); assert.equal(code, 1, said); assert.match(said, why); assert.match(said, /^::error::/);
  }
  assert.equal(run(pr('someone/r'), { GITHUB_EVENT_NAME: 'pull_request_review_comment' })[0], 1, 'a comment on the lines of a fork\'s pull request runs the fork\'s workflow too');
  assert.equal(run({ issue: { number: 3 } }, { GITHUB_EVENT_NAME: 'issue_comment' })[0], 0, 'these run main\'s workflow');
  assert.equal(run({ inputs: { pr_number: '7' } }, { GITHUB_EVENT_NAME: 'workflow_dispatch' })[0], 0, 'only a maintainer can start one by hand');
  assert.equal(run(pr('o/r'), { GITHUB_EVENT_PATH: path.join(tmp, 'nothing') })[0], 1);
  assert.equal(run(pr('o/r'), { GITHUB_REPOSITORY: '' })[0], 1);
  assert.doesNotMatch(read('scripts/comedy-agent/job-gate.js').replace(/^\/\/.*$/gm, ''), /\brequire\(|\bimport\b/, 'works as a script of either kind');
});

test('the runner gets the lock from its installer, next to what is in its .env, and keeps a hook of yours', () => {
  const dir = (name) => { const d = path.join(tmp, name); fs.mkdirSync(path.join(d, 'bin'), { recursive: true }); fs.writeFileSync(path.join(d, '.runner'), JSON.stringify({ agentName: 'a', gitHubUrl: 'https://github.com/o/r' })); fs.writeFileSync(path.join(d, 'bin', 'RunnerService.exe'), ''); fs.writeFileSync(path.join(d, 'svc.sh'), ''); return d; };
  const env = (d) => fs.readFileSync(path.join(d, '.env'), 'utf8');
  const runner = dir('runner'); const configPath = path.join(tmp, 'cfg', 'config.json');
  fs.writeFileSync(path.join(runner, '.env'), 'LANG=en_US.UTF-8\n');
  assert.equal(jobGateStatus({ runnerDir: runner }).set, false);
  syncRunnerEnv({ runnerDir: runner, configPath });
  const first = syncJobGate({ runnerDir: runner, configPath });
  assert.deepEqual([first.set, first.updated, path.dirname(first.path)], [true, true, path.dirname(configPath)]);
  assert.match(env(runner), /^LANG=en_US\.UTF-8\nCOMEDY_AGENT_CONFIG=.+\nACTIONS_RUNNER_HOOK_JOB_STARTED=.+comedy-agent-job-gate\.js\n$/);
  assert.equal(fs.readFileSync(first.path, 'utf8'), fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent/job-gate.js'), 'utf8'));
  assert.equal(syncJobGate({ runnerDir: runner, configPath }).updated, false, 'once is enough');
  assert.equal(syncRunnerEnv({ runnerDir: runner, configPath }).updated, false);
  assert.equal(jobGateStatus({ runnerDir: runner }).set, true);
  fs.rmSync(first.path); assert.equal(jobGateStatus({ runnerDir: runner }).set, false, 'a lock without its file is none');
  assert.equal(syncJobGate({ runnerDir: runner, configPath, dryRun: true }).set, true); assert.equal(fs.existsSync(first.path), false, 'a dry run writes nothing');

  // The runner starts a hook without quotes: a space in the path moves it to the runner's own folder.
  const spaced = syncJobGate({ runnerDir: dir('runner2'), configPath: path.join(tmp, 'my cfg', 'config.json') });
  assert.equal(path.dirname(spaced.path), path.join(tmp, 'runner2'));
  const none = syncJobGate({ runnerDir: dir('my runner'), configPath: path.join(tmp, 'my cfg', 'config.json') });
  assert.equal(none.set, false); assert.match(none.error, /without a space/);

  const own = dir('runner3'); fs.writeFileSync(path.join(own, '.env'), 'ACTIONS_RUNNER_HOOK_JOB_STARTED=C:\\mine\\clean.ps1\n');
  assert.deepEqual(syncJobGate({ runnerDir: own, configPath }), { set: false, updated: false, other: 'C:\\mine\\clean.ps1' });
  assert.equal(env(own), 'ACTIONS_RUNNER_HOOK_JOB_STARTED=C:\\mine\\clean.ps1\n');
});

test('a running service starts again for the lock only when a person asked, and an update says what is left to do', () => {
  const runner = path.join(tmp, 'runner4'); fs.mkdirSync(path.join(runner, 'bin'), { recursive: true }); fs.writeFileSync(path.join(runner, '.runner'), JSON.stringify({ agentName: 'a', gitHubUrl: 'https://github.com/o/r' })); fs.writeFileSync(path.join(runner, 'bin', 'RunnerService.exe'), '');
  const install = (opts) => {
    const ran = []; fs.rmSync(path.join(runner, '.env'), { force: true });
    const exec = (cmd, args) => { const s = args.join(' '); ran.push(s); return /Get-Service/.test(s) ? '{"exists":true,"name":"svc","status":"Running","startType":"Automatic"}' : /IsInRole/.test(s) ? 'True' : ''; };
    return { r: installService({ runnerDir: runner, configPath: path.join(tmp, 'cfg4', 'config.json'), platform: 'win32', includeStrata: false, env: {}, exec, ...opts }), restarts: ran.filter((s) => /Restart-Service -Name 'svc'/.test(s)).length };
  };
  const asked = install({}); assert.equal(asked.restarts, 1); assert.equal(asked.r.restarted, true); assert.match(asked.r.message, /forks are refused now/);
  const update = install({ auto: true }); assert.equal(update.restarts, 0); assert.match(update.r.message, /counts from the runner's next start/); assert.equal(update.r.gate.set, true);
  assert.equal(install({ dryRun: true }).restarts, 0);
});

test('workflows: a fork\'s pull request and a stranger\'s comment never reach the PC by themselves', () => {
  const review = read('.github/workflows/comedy-agent-review.yml');
  assert.match(cond(job(review, 'review')), /needs\.input\.outputs\.review == 'on' && \(needs\.input\.outputs\.is_fork == 'false' \|\| github\.event_name == 'workflow_dispatch'\)/);
  assert.match(cond(job(review, 'auto-fix')), /needs\.input\.outputs\.is_fork == 'false'/);
  const agent = read('.github/workflows/comedy-agent.yml');
  const who = job(agent, 'who');
  assert.match(who, /runs-on: ubuntu-latest/); assert.match(who, /check-mention/);
  assert.match(job(agent, 'agent'), /\n {4}needs: who\n {4}if: needs\.who\.outputs\.ok == 'true'\n/);
  // Comments on a pull request's lines run in its merge commit: without a ref that would be the pull request's scripts.
  const checkouts = agent.split('uses: actions/checkout@').slice(1);
  assert.equal(checkouts.length, 2);
  for (const c of checkouts) assert.match(c.slice(0, 200), /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  for (const f of fs.readdirSync(path.join(ROOT, '.github/workflows'))) for (const [, name] of read(`.github/workflows/${f}`).matchAll(/\n {2}([a-z][\w-]*):\n/g)) {
    const text = job(read(`.github/workflows/${f}`), name);
    if (/runs-on: \[self-hosted/.test(text)) assert.match(cond(text), /is_fork == 'false'|needs\.who\.outputs\.ok == 'true'/, `${f}: ${name} runs on the PC`);
  }
});

test('the label "no review": nothing is reviewed and nothing holds the pull request up, also when it comes later', () => {
  const review = read('.github/workflows/comedy-agent-review.yml');
  const input = job(review, 'input');
  const re = new RegExp(/test\("(.+?)"; "i"\)/.exec(input)[1].replace(/\\\\/g, '\\'), 'i');
  assert.deepEqual(['no review', 'no-review', 'No Review', 'no auto-fix', 'review', 'no review needed', 'needs no review'].map((l) => re.test(l)), [true, true, true, false, false, false, false]);
  assert.match(input, /\.labels\[\]\.name/, 'read from the pull request as it is now');
  const steps = input.split(/\n {6}- /).slice(2);
  assert.ok(steps.length >= 4); for (const s of steps) assert.match(s, /if: steps\.meta\.outputs\.review != 'off'/, s.split('\n')[0]);
  for (const name of ['review', 'comedy-agent-review']) assert.match(cond(job(review, name)), /needs\.input\.outputs\.review (?:== 'on'|!= 'off')/, name);
  assert.match(cond(job(review, 'auto-fix')), /needs\.comedy-agent-review\.result != 'skipped'/);

  const triage = read('.github/workflows/triage.yml');
  const guarded = /GUARDED: \|\n((?: {4}.+\n)+)/.exec(triage)[1].split('\n').map((l) => l.trim());
  assert.ok(guarded.includes('no review') && guarded.includes('no-review'), 'maintainers only');
  assert.match(triage, /pull_request_target:[^\n]*\n {4}types: \[opened, labeled, unlabeled\]/);
  const later = job(triage, 'no-review');
  assert.match(later, /actions: write/); assert.match(later, /admin\|maintain\|write\) ;; \*\)/); assert.match(later, /\/cancel"/); assert.match(later, /\/rerun"/);
  assert.match(read('CONTRIBUTING.md'), /`no review`/);
});

test('what GitHub shows names no local model and no Ollama: the model can be a provider\'s', () => {
  const sum = (via) => renderSummary({ sha: 'a'.repeat(40), files: ['lib/a.js'], reviewers: [1], via });
  assert.match(sum(''), /Reviewed by Comedy Agent and automated checks\./);
  assert.match(sum('DeepSeek'), /Reviewed by Comedy Agent via DeepSeek and automated checks\./, 'the provider your key is for is still named');
  assert.equal(viaName('qwen3.5:4b'), ''); assert.equal(viaName('strata/x'), 'Strata'); assert.equal(viaName('cloud/groq/x'), 'groq');
  assert.match(formatCommitMessage({ summary: 'Fix', model: 'comedy-4b' }), /with comedy-4b\.$/m);
  const said = /\bollama\b|\blocal(?:ly)?\b/i;
  assert.doesNotMatch(buildManifest({ name: 'Comedy Agent', repo: 'o/r', redirectUrl: 'http://127.0.0.1:1/x' }).description, said);
  for (const f of ['.github/ISSUE_TEMPLATE/comedy-agent-task.yml', '.github/workflows/comedy-agent.yml', '.github/workflows/comedy-agent-review.yml']) assert.doesNotMatch(read(f).replace(/COMEDY_AGENT_OLLAMA_URL/g, ''), said, f);
  const about = read('CONTRIBUTING.md'); const from = about.indexOf('## Comedy Agent tasks');
  assert.doesNotMatch(about.slice(from, about.indexOf('## Releases')), said);
  assert.doesNotMatch(about.split('\n').filter((l) => /Comedy Agent/.test(l)).join('\n'), said);
  assert.doesNotMatch(read('docs/en/changelog.md').split('\n').filter((l) => /^- \*\*Comedy Agent/.test(l)).join('\n'), said);
  // The app's page (its ids and the value the server knows stay as they are).
  assert.doesNotMatch(read('scripts/comedy-agent/ui/index.html').replace(/<!--[\s\S]*?-->/g, '').replace(/(?:id|for|value)="[^"]*"/g, ''), said);
});

test('the app\'s look: sharp edges, light gray instead of pink-red, texts written by the rules', () => {
  const css = read('scripts/comedy-agent/ui/style.css');
  assert.deepEqual([...css.matchAll(/border-radius: ([^;]+);/g)].map((m) => m[1]).filter((v) => v !== '0'), []);
  assert.match(css, /--accent: #c3c3c3;/);
  const pages = `${renderManifestFormHtml({ manifest: { name: 'x' }, targetUrl: 'https://github.com', nonce: 'n' })}${renderResultHtml({ ok: true, title: 't', message: 'm' })}${renderResultHtml({ ok: false, title: 't', message: 'm', result: { warnings: ['w'] } })}`;
  for (const [name, text] of [['style.css', css], ['GitHub App pages', pages]]) {
    assert.doesNotMatch(text, /border-radius: [1-9]/, name);
    for (const [, hex] of text.matchAll(/#([0-9a-f]{6})\b/gi)) { const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)); assert.ok(r <= Math.max(g, b) + 12, `${name}: #${hex} is red or pink`); }
  }
  const html = read('scripts/comedy-agent/ui/index.html'); const client = read('scripts/comedy-agent/ui/client.js');
  assert.doesNotMatch(html, /\.\.\.[<"]/); assert.doesNotMatch(client, /\.\.\.['`]/);
  for (const id of ['gate-row', 'gate-dot', 'gate-detail']) { assert.ok(html.includes(`id="${id}"`), id); assert.ok(client.includes(`$('${id}')`), id); }
  // A button is a label: every word starts with a capital, but for the small ones.
  const small = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'by', 'from', 'with', 'as']);
  for (const [, text] of html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)) {
    const words = text.replace(/&amp;/g, '&').replace(/\([^)]*\)/g, '').trim().split(/[\s/]+/).filter((w) => /^[a-z]/i.test(w));
    words.forEach((w, i) => assert.ok(/^[A-Z]/.test(w) || w === 'macOS' || (i && i < words.length - 1 && small.has(w)), text));
  }
});

test('a second start finds the app that is already open, also when its model servers answer slowly', async () => {
  // /api/state waits for a model server that says nothing; the second start must not wait for it.
  const slow = (url, opts) => new Promise((ok, no) => { opts?.signal?.addEventListener('abort', () => no(new Error('aborted'))); });
  const { server } = createAppServer({ configPath: path.join(tmp, 'slow.json'), repoDir: tmp, env: {}, fetchImpl: slow }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const { port } = server.address(); const opened = [];
  try {
    const t0 = Date.now(); const again = await startApp({ port, configPath: path.join(tmp, 'slow.json'), repoDir: tmp, env: {}, fetchImpl: slow, openWindowImpl: (u) => opened.push(u) });
    assert.equal(again.reused, true); assert.equal(again.server, null); assert.deepEqual(opened, [`http://127.0.0.1:${port}`]); assert.ok(Date.now() - t0 < 5000, 'without waiting for the model servers');
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
});

test('"No" at the administrator prompt is a no: nothing says the lock is on, and the runner still starts at sign-in', async () => {
  const { asAdministrator } = await import('../comedy-agent/install-service.mjs');
  const runner = path.join(tmp, 'runner5'); fs.mkdirSync(path.join(runner, 'bin'), { recursive: true }); fs.writeFileSync(path.join(runner, '.runner'), JSON.stringify({ agentName: 'a', gitHubUrl: 'https://github.com/o/r' })); fs.writeFileSync(path.join(runner, 'bin', 'RunnerService.exe'), ''); fs.writeFileSync(path.join(runner, 'run.cmd'), '');
  const install = (service) => { const ran = []; const exec = (cmd, args) => { const s = args.join(' '); ran.push(`${cmd} ${s}`); if (/RunAs/.test(s)) throw Object.assign(new Error('Command failed'), { status: 1223, stderr: '' }); return /Get-Service/.test(s) ? service : /IsInRole/.test(s) ? 'False' : ''; }; return { ran, r: installService({ runnerDir: runner, configPath: path.join(tmp, 'cfg5', 'config.json'), platform: 'win32', includeStrata: false, env: {}, exec }) }; };
  // The service runs already, and only the lock is new: it counts from the next start, and that is what it says.
  const running = install('{"exists":true,"name":"svc","status":"Running","startType":"Automatic"}'); assert.ok(running.ran.some((s) => /RunAs/.test(s)), 'it asked'); assert.equal(running.r.restarted, false);
  assert.match(running.r.message, /counts from the runner's next start/); assert.doesNotMatch(running.r.message, /refused now/);
  // There is no service yet: a task at sign-in instead.
  const fresh = install('{"exists":false}'); assert.equal(fresh.r.mode, 'scheduled-task'); assert.ok(fresh.ran.some((s) => /^schtasks\.exe \/Create/.test(s))); assert.equal(fresh.r.error, 'the administrator prompt was answered with No'); assert.doesNotMatch(fresh.r.message, /was created/);
  if (process.platform !== 'win32') return;
  // The command itself, in the real PowerShell (without asking for the rights): a start that fails is 1223, else the program's own code.
  const code = (command) => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true }).status;
  const plain = asAdministrator("'/c','exit 7'").replace(' -Verb RunAs', ' -WindowStyle Hidden'); assert.equal(code(plain.replace('powershell.exe', 'no-such-program-xyz.exe')), 1223); assert.equal(code(plain.replace('powershell.exe', 'cmd.exe')), 7); assert.equal(code(plain.replace('powershell.exe', 'cmd.exe').replace('exit 7', 'exit 0')), 0);
});
