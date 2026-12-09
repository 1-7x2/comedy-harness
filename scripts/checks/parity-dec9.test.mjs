// 2026-12-09: models running side by side (lib/runningjobs.js, public/forks.js), 400k compaction for API models
// (public/context.js), looking at what was built (public/steer.js), the checks summary (public/checks.js), the
// scratchpad rule's full path (public/scratchpad.js), and pages that did not open (lib/browserops.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRunning } from '../../lib/runningjobs.js';
import { othersNote, startBrief, startedText, START_SESSION_PARAMS, MAX_FORKS } from '../../public/forks.js';
import { compactWindow, API_COMPACT_TOKENS, COMPACT_AT, untilCompact } from '../../public/context.js';
import { LIVE_CHECK_RULE, UI_FILE, LOOK_TOOLS, NUDGE } from '../../public/steer.js';
import { testCounts, prCheckCounts, checksLine } from '../../public/checks.js';
import { reportFacts, reportText } from '../../public/report.js';
import { scratchRule } from '../../public/scratchpad.js';
import { loadFailure, failureFromText, failureHint, cleanUserAgent, secureDnsLocalState } from '../../lib/browserops.js';
import { needsApproval } from '../../public/approval.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('running list: each chat in its folder, stale runs gone, across processes by files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-running-'));
  let now = 1_000_000;
  const r = createRunning(dir, { now: () => now });
  await r.beat({ id: 'a', title: 'Fix login', workspace: 'C:\\Proj\\', model: 'm1', what: 'editing login.js' });
  await r.beat({ id: 'b', title: 'Docs', workspace: 'c:/proj', model: 'm2', by: 'cli' });
  await r.beat({ id: 'c', title: 'Other', workspace: 'D:/else' });
  assert.deepEqual((await r.list({ workspace: 'C:/Proj', exclude: 'a' })).map((e) => e.id), ['b'], 'same folder, any slashes or case');
  now += 30_000; await r.beat({ id: 'a', title: 'Fix login', workspace: 'C:/Proj' });
  const a = (await r.list({ workspace: 'C:/Proj' })).find((e) => e.id === 'a');
  assert.equal(a.since, 1_000_000, 'running since its first step');
  now += 80_000; // b and c stopped beating 110 s ago
  assert.deepEqual((await r.list({})).map((e) => e.id), ['a']);
  assert.equal(fs.readdirSync(dir).length, 1, 'stale files removed');
  await r.end('a');
  assert.deepEqual(await r.list({}), []);
});

test('the note: "N models are currently running in this project", with who and what', () => {
  assert.equal(othersNote([]), '');
  const n = othersNote([{ title: 'Docs', model: 'gemma4:e4b', by: 'cli', since: 0, what: 'writing README.md' }, { title: 'Video tools', model: 'qwen', since: 0, startedBy: 'Main' }], { now: 5 * 60000 });
  assert.match(n, /3 models are currently running in this project: you, and/);
  assert.match(n, /“Docs” \(gemma4:e4b, in the terminal, running for 5 minutes; now: writing README\.md\)/);
  assert.match(n, /started by the chat “Main”/);
  assert.match(n, /Don't edit a file another one is working on/);
});

test('start_session: brief, answer, schema, a limit', () => {
  assert.match(startBrief({ parentTitle: 'Main', task: 'Add tests', fork: true }), /^\[Started by the AI in the chat “Main” as a separate task \(the conversation above[^\]]*\]\n\nAdd tests$/);
  assert.match(startedText('Tests', 'fresh'), /Started the chat “Tests” \(fresh, with your brief\)/);
  assert.deepEqual(START_SESSION_PARAMS.required, ['title', 'task']);
  assert.ok(MAX_FORKS >= 1);
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  assert.match(app, /!s\.subagent && !s\.startedBy(?: && !lastUserMsg\(s\)\?\.wake)?\) names\.push\('start_session'\)/, 'a started chat cannot start more (nor a wake-up turn: forkwake.test.mjs)');
  assert.match(app, /if \(answer === 'here'\)/);
  const cli = fs.readFileSync(path.join(root, 'cli.js'), 'utf8');
  assert.match(cli, /tc\.name === 'start_session'\) return \{ ok: true, output: FORK_CLI_TEXT \}/, 'the CLI says it needs the app');
});

test('API models compact at 400k; local models and the switch keep the window', () => {
  assert.equal(API_COMPACT_TOKENS, 400000);
  const w = compactWindow(1_000_000, { api: true });
  assert.equal(Math.round(w * COMPACT_AT), 400000);
  assert.equal(untilCompact(390000, w), 10000);
  assert.equal(compactWindow(1_000_000, { api: true, on: false }), 1_000_000, 'switched off');
  assert.equal(compactWindow(1_000_000, { api: false }), 1_000_000, 'local');
  assert.equal(compactWindow(200000, { api: true }), 200000, 'a smaller window already compacts sooner');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /apiCompact400k: true,/, 'on by default');
  const ms = fs.readFileSync(path.join(root, 'public', 'modelsources.js'), 'utf8');
  assert.match(ms, /apiCompact400k: el\.querySelector\('#pr-compact'\)\.checked/);
  assert.match(ms, /Your API bill can be much higher/);
});

test('looking at what was built: the rule, the files, the nudge', () => {
  assert.match(LIVE_CHECK_RULE, /web_interact/); assert.match(LIVE_CHECK_RULE, /computer tool/);
  for (const f of ['index.html', 'src/App.tsx', 'style.css', 'x.vue']) assert.ok(UI_FILE.test(f), f);
  for (const f of ['server.js', 'main.py', 'README.md']) assert.ok(!UI_FILE.test(f), f);
  assert.ok(LOOK_TOOLS.has('web_interact') && LOOK_TOOLS.has('computer'));
  assert.match(NUDGE.look(['index.html'], 'http://127.0.0.1:5000/t/index.html'), /url http:\/\/127\.0\.0\.1:5000\/t\/index\.html/);
  assert.match(NUDGE.look(['app.css'], ''), /start its server first/);
});

test('checks: test runners, PR checks, the report', () => {
  assert.deepEqual(testCounts('ℹ tests 3\nℹ pass 2\nℹ fail 1\nℹ cancelled 0\nℹ skipped 1\nℹ todo 0'), { passed: 2, failed: 1, pending: 1, total: 4, runner: 'node' });
  assert.equal(checksLine(testCounts('  12 passing (30ms)\n  2 pending')), '12 passing, 0 failing, 2 pending');
  assert.equal(checksLine(testCounts('Tests:       1 failed, 12 passed, 13 total')), '12 passing, 1 failing, 0 pending');
  assert.equal(checksLine(testCounts('===== 1 failed, 12 passed, 2 skipped in 0.52s =====')), '12 passing, 1 failing, 2 pending');
  assert.equal(checksLine(testCounts('test result: ok. 3 passed; 0 failed; 1 ignored; 0 measured')), '3 passing, 0 failing, 1 pending');
  assert.equal(testCounts('Server listening on 3000'), null);
  assert.deepEqual(prCheckCounts([{ state: 'success' }, { state: 'failure' }, { state: 'in_progress' }, { conclusion: 'skipped' }]), { passed: 2, failed: 1, pending: 1, total: 4 });
  const f = reportFacts([{ name: 'run_command', args: { command: 'npm test' }, content: '  4 passing\n  1 failing\n[exit code 1]', ok: false }]);
  assert.match(reportText(f), /`npm test` \(4 passing, 1 failing, 0 pending\)/);
});

test('scratchpad rule: the full path, not the temp folder, risky tests in a throwaway copy', () => {
  const r = scratchRule('C:\\Users\\me\\Documents\\Comedy Harness\\Scratchpad\\abc');
  assert.match(r, /Its full path is C:\\Users\\me\\Documents\\Comedy Harness\\Scratchpad\\abc/);
  assert.match(r, /instead of the system's temp folder/); assert.match(r, /test_copy/);
  assert.match(scratchRule('/tmp/x', true), /test_copy/);
  assert.equal(needsApproval({ name: 'test_copy', args: {} }, { preset: 'reads' }), false, 'its own scratchpad: no OK needed');
  assert.equal(needsApproval({ name: 'test_copy', args: {} }, { preset: 'ask' }), true);
});

test('pages that did not open: why, in plain words, and Secure DNS for the headless profile', () => {
  assert.equal(loadFailure(-3, 'ERR_ABORTED', 'https://x.com'), null);
  assert.equal(loadFailure(-200, 'ERR_CERT_COMMON_NAME_INVALID', 'https://duckduckgo.com/').kind, 'cert');
  assert.equal(loadFailure(-105, 'ERR_NAME_NOT_RESOLVED', 'https://nope.invalid/').kind, 'notfound');
  assert.equal(loadFailure(-102, 'ERR_CONNECTION_REFUSED', 'http://localhost:3000/').kind, 'refused');
  assert.equal(failureFromText('net::ERR_CERT_COMMON_NAME_INVALID', 'https://vimeo.com/').host, 'vimeo.com');
  assert.match(failureHint('net::ERR_CERT_COMMON_NAME_INVALID'), /network may be blocking/);
  assert.equal(cleanUserAgent('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Comedy Harness/1.4.0 Chrome/156.0 Electron/45.6.2 Safari/537.36', 'Comedy Harness'), 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36');
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.129 Safari/537.36';
  assert.equal(cleanUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ComedyHarness/1.0.0 Chrome/156.0.8078.129 Electron/45.6.2 Safari/537.36', 'Comedy Harness'), chrome, 'the name without its space, as Electron writes it in the desktop app');
  assert.equal(cleanUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) comedy-harness/1.0.0 Chrome/156.0.8078.129 Safari/537.36', ''), chrome, 'any other app token before Chrome/');
  assert.equal(cleanUserAgent(chrome, 'Comedy Harness'), chrome, 'a clean one stays as it is');
  assert.deepEqual(secureDnsLocalState(), { dns_over_https: { mode: 'secure', templates: 'https://1.1.1.1/dns-query https://8.8.8.8/dns-query' } });
  const pane = fs.readFileSync(path.join(root, 'public', 'browserpane.js'), 'utf8');
  assert.match(pane, /!t\.crashed && !t\.failed/, 'a failed page is not shown as a white page');
  const eng = fs.readFileSync(path.join(root, 'electron', 'browser.js'), 'utf8');
  assert.match(eng, /secureDnsMode: 'secure'/); assert.match(eng, /did-fail-load/);
});
