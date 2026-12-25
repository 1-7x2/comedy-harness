// The crash log (lib/crashlog.js) on the system the checks run on: programs that really crash, one for each part that writes it,
// the dumps of crashes too hard to write anything down, and the button that shows the file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crashDumps, logLine, noteDumps, watchCrashes } from '../../lib/crashlog.js';
import { createUpkeepRoutes } from '../../lib/routes/upkeep.js';

const root = fileURLToPath(new URL('../../', import.meta.url)); const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const url = (f) => JSON.stringify(pathToFileURL(path.join(root, f)).href);
const SYSTEM = { win32: /Windows \d/, darwin: /macOS \(Darwin \d/, linux: /Linux \d/ }[process.platform];
const folder = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-crash-')); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); return d; };
const run = (args, env = {}) => new Promise((ok) => { const c = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); let err = ''; c.stdin.on('error', () => {}); c.stdout.resume(); c.stderr.on('data', (d) => { err += d; }); c.on('close', (code) => ok({ code, err })); });
const script = (dir, name, code) => { const f = path.join(dir, name); fs.writeFileSync(f, code); return f; };

test('what stops a program is written down with the time, the part, the version, the system and the place in the code, and without keys', { timeout: 60000 }, async (t) => {
  const dir = folder(t); const logs = path.join(dir, 'data', 'logs');
  // as in the desktop app: main.js says what this is, and the server it loads later doesn't change that or write it twice
  const start = `import { watchCrashes } from ${url('lib/crashlog.js')}; watchCrashes({ dir: ${JSON.stringify(logs)}, part: 'desktop app' }); watchCrashes({ dir: ${JSON.stringify(logs)}, part: 'browser version', version: '1.2.3' });`;
  const thrown = await run([script(dir, 'thrown.mjs', `${start} setTimeout(() => { throw new Error('no reading with api_key=abcdef123456'); }, 10);`)]);
  assert.notEqual(thrown.code, 0, 'it still ends as Node wants it'); assert.match(thrown.err, /no reading with/, 'and still says why');
  await run([script(dir, 'refused.mjs', `${start} Promise.reject(new TypeError('nobody caught this'));`)]);
  const entries = fs.readFileSync(path.join(logs, 'crash.log'), 'utf8').split(/\n\n(?=\d{4}-)/); assert.equal(entries.length, 2, 'one entry for each');
  for (const e of entries) { assert.match(e, /^\d{4}-\d\d-\d\dT[\d:.]+Z desktop app 1\.2\.3, /); assert.match(e.split('\n')[0], SYSTEM); assert.match(e.split('\n')[0], /Node \d+\.\d+\.\d+$/); }
  assert.match(entries[0], /\nuncaughtException: Error: no reading with api_key=\[removed\]\n\s+at .*thrown\.mjs:1:/); assert.doesNotMatch(entries[0], /abcdef123456/);
  assert.match(entries[1], /\nunhandledRejection: TypeError: nobody caught this\n/);
});

test('an editor’s agent, which never loads the app’s server, and Comedy Agent write it too', { timeout: 60000 }, async (t) => {
  const dir = folder(t); const soon = pathToFileURL(script(dir, 'soon.mjs', `import { isMainThread } from 'node:worker_threads'; if (isMainThread) setTimeout(() => { throw new Error('on purpose'); }, 2500);`)).href;
  const data = path.join(dir, 'data'); const editor = run(['--import', soon, 'cli.js', 'acp', '--data', data]);
  const its = path.join(dir, 'agent', 'config.json'); await run([script(dir, 'agent.mjs', `const { crashLog } = await import(${url('scripts/comedy-agent/config.mjs')}); await crashLog('Comedy Agent'); throw new Error('its own');`)], { COMEDY_AGENT_CONFIG: its });
  assert.match(fs.readFileSync(path.join(dir, 'agent', 'logs', 'crash.log'), 'utf8'), /Z Comedy Agent, [\s\S]+\nunhandledRejection: Error: its own\n/);
  assert.notEqual((await editor).code, 0); assert.match(fs.readFileSync(path.join(data, 'logs', 'crash.log'), 'utf8'), /Z agent of a code editor[\s\S]+\nuncaughtException: Error: on purpose\n/);
});

test('every part says what it is, and the desktop app also notes its window, its helper processes and a start that failed', () => {
  assert.match(read('server.js'), /watchCrashes\(\{ dir: LOG_DIR, part: process\.env\.COMEDY_EMBEDDED \? 'desktop app' : 'browser version', version: APP_VERSION \}\)/);
  const cli = read('cli.js'); assert.ok(cli.indexOf(`'terminal version')`) < cli.indexOf(`await import('./server.js')`), 'before the server is read'); assert.match(cli, /main\(\)\.catch\(\(e\) => \{\s+const log = noteCrash\(/);
  const main = read('electron/main.js'); assert.ok(main.indexOf('watchCrashes({') < main.indexOf(`await import('../server.js')`));
  for (const what of [/crashReporter\.start\(\{ uploadToServer: false/, /'child-process-gone'[^\n]+noteCrash\(/, /'render-process-gone'[\s\S]{0,200}noteCrash\('its window'/, /noteCrash\('it couldn’t start', e\);\s+dialog\.showErrorBox\('Comedy Harness couldn’t start'/, /noteDumps\(process\.env\.COMEDY_CRASH_DUMPS\)/]) assert.match(main, what);
  for (const f of ['scripts/comedy-agent/app.mjs', 'scripts/comedy-agent/cli.mjs']) assert.match(read(f), /await crashLog\('Comedy Agent/);
});

test('a crash dump is found in the folders of Windows, macOS and Linux and named once', (t) => {
  const dir = folder(t); const logs = path.join(dir, 'logs'), pad = path.join(dir, 'Crashpad'); watchCrashes({ dir: logs, part: 'desktop app', version: '9.9.9' });
  const put = (f, days = 0) => { const file = path.join(pad, f); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'dump'); const at = new Date(Date.now() - days * 86400000); fs.utimesSync(file, at, at); };
  put('reports/windows.dmp', 2); put('completed/mac.dmp', 1); put('pending/linux.dmp'); put('reports/old.dmp', 30); put('settings.dat'); put('attachments/x/y.dmp');
  assert.deepEqual(crashDumps(pad).map((d) => path.basename(d.file)), ['old.dmp', 'windows.dmp', 'mac.dmp', 'linux.dmp'], 'the newest last'); assert.deepEqual(crashDumps(''), []); assert.deepEqual(crashDumps(path.join(dir, 'nowhere')), []);
  assert.equal(noteDumps(pad), 3, 'not the one from last month'); assert.equal(noteDumps(pad), 0, 'each one once'); put('new/another.dmp'); assert.equal(noteDumps(pad), 1);
  const log = fs.readFileSync(path.join(logs, 'crash.log'), 'utf8'); for (const n of ['windows', 'mac', 'linux', 'another']) assert.equal(log.split(`${n}.dmp`).length, 2, n);
  assert.match(read('server.js'), /crashDumps: crashDumps\(process\.env\.COMEDY_CRASH_DUMPS\)/, 'the support bundle names the dumps, not their folders');
});

test('a run that ended without closing is noted at the next start, one that closed is not', { timeout: 60000 }, async (t) => {
  const dir = folder(t); const file = path.join(dir, 'crash.log'); const app = (closes) => run([script(dir, 'app.mjs', `import { markRunning, watchCrashes } from ${url('lib/crashlog.js')}; watchCrashes({ dir: ${JSON.stringify(dir)}, part: 'desktop app' }); const closed = markRunning(); ${closes ? 'closed();' : 'process.kill(process.pid, "SIGKILL");'}`)]);
  await app(true); assert.ok(!fs.existsSync(file)); await app(false); assert.ok(!fs.existsSync(file), 'nobody could write it down then');
  await app(true); assert.match(fs.readFileSync(file, 'utf8'), /^\S+ desktop app, [^\n]+\nit ended without closing: the run since \d{4}-\S+Z\. /); const size = fs.statSync(file).size;
  await app(true); assert.equal(fs.statSync(file).size, size, 'only once');
  const main = read('electron/main.js'); assert.match(main, /const closed = markRunning\(\); app\.on\('will-quit', closed\)/); assert.match(main, /'session-end', \(\) => \{[^\n]*closed\(\)/, 'Windows shutting down is no crash: will-quit doesn’t come then');
});

test('a log is kept to its last 512 KB, with the newest entry', (t) => {
  const dir = folder(t); for (let i = 0; i < 12; i++) logLine(dir, 'crash.log', `entry ${i} ${'x'.repeat(100_000)}`);
  const file = path.join(dir, 'crash.log'); assert.ok(fs.statSync(file).size <= 1024 * 1024); assert.match(fs.readFileSync(file, 'utf8'), /entry 11 x+\n\n$/);
});

test('Show Crash Log: the file when there is one, and a word when there was no crash', async (t) => {
  const dir = folder(t); const was = process.env.COMEDY_NO_REVEAL; process.env.COMEDY_NO_REVEAL = '1'; t.after(() => { if (was === undefined) delete process.env.COMEDY_NO_REVEAL; else process.env.COMEDY_NO_REVEAL = was; });
  const handle = createUpkeepRoutes({ dataDir: dir, getSettings: () => ({}), send: (res, code, body) => { res.said = { code, body }; return true; } });
  const ask = async () => { const res = {}; await handle({ method: 'POST' }, res, new URL('http://x/api/support/crash-log')); return res.said; };
  assert.deepEqual(await ask(), { code: 200, body: { none: true } });
  logLine(path.join(dir, 'logs'), 'crash.log', 'it stopped'); assert.deepEqual(await ask(), { code: 200, body: { file: path.join(dir, 'logs', 'crash.log') } });
  const app = read('public/app.js'); assert.match(app, /id="s-crash"[^>]*>Show Crash Log</); assert.match(app, /'\/api\/support\/crash-log'/);
});
