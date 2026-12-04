// Checks for the bridges (2026-11-29): the user's browser queue and its native messaging host's framing
// (lib/userbrowser.js, lib/bridgehost.mjs), end-to-end specs (lib/e2e.js), SSH projects (lib/remote.js, with a
// stand-in for ssh), and the OS sandbox's helpers (lib/sandbox.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createUserBrowser, bridgeInfo, _forTests as userBrowserForTests } from '../../lib/userbrowser.js';
import { parseStep, parseSpec } from '../../lib/e2e.js';
import { parseRemote, remotePath, remoteInside, toRemoteUrl, remoteTools, sshRun } from '../../lib/remote.js';
import { isProtected, protectedFilesIn, commandEnv, wrapCommand } from '../../lib/sandbox.js';
import { planEdit } from '../../lib/edit.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-bridges-'));

test('user browser: a call waits for the host to take it and answer', async () => {
  const ub = createUserBrowser();
  assert.equal(ub.status().connected, false);
  const waiting = ub.next({ browser: 'Edge', version: '1.0.0' });
  assert.equal(ub.status().connected, true);
  const call = ub.call('tabs', {}, 5000);
  const [cmd] = await waiting;
  assert.equal(cmd.action, 'tabs');
  assert.ok(ub.result({ id: cmd.id, ok: true, value: [{ tab: 1 }] }));
  assert.deepEqual(await call, [{ tab: 1 }]);
  const bad = ub.call('read', {}, 5000);
  const [c2] = await ub.next({ browser: 'Edge' });
  ub.result({ id: c2.id, ok: false, error: 'The user paused Comedy Harness Bridge in the browser.' });
  await assert.rejects(bad, /paused/);
  await assert.rejects(ub.call('tabs', {}, 50), /did not answer in time/);
});

test('bridge host: 4-byte framing both ways, and requests passed on from the app', async () => {
  const data = tmp();
  const ub = createUserBrowser();
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/userbrowser/next') { const commands = await ub.next({ browser: u.searchParams.get('browser') }); res.end(JSON.stringify({ commands })); return; }
    const chunks = []; for await (const c of req) chunks.push(c);
    ub.result(JSON.parse(Buffer.concat(chunks).toString('utf8'))); res.end('{}');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: srv.address().port }));
  const host = spawn(process.execPath, [path.join(ROOT, 'lib', 'bridgehost.mjs'), data], { stdio: ['pipe', 'pipe', 'ignore'] });
  const frame = (o) => { const b = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };
  host.stdin.write(frame({ type: 'hello', version: '1.0.0', browser: 'Mozilla/5.0 Chrome/150 Edg/150' }));
  let buf = Buffer.alloc(0);
  host.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0); const m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n);
      host.stdin.write(frame({ id: m.id, ok: true, value: `did ${m.action}` }));
    }
  });
  try {
    assert.equal(await ub.call('tabs', {}, 10000), 'did tabs');
    assert.deepEqual(ub.status().browsers.map((b) => b.browser), ['Edge']);
  } finally { host.kill(); srv.close(); }
});

test('bridge launcher: host.exe forwards native messages while it runs', { skip: process.platform !== 'win32' }, async () => {
  const data = tmp();
  const dir = path.join(data, 'bridge');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'lib', 'bridge-launcher.exe'), path.join(dir, 'host.exe'));
  fs.writeFileSync(path.join(dir, 'host.conf'), `${process.execPath}\n${path.join(ROOT, 'lib', 'bridgehost.mjs')}\n${data}\n`, 'utf8');
  const ub = createUserBrowser();
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/userbrowser/next') { const commands = await ub.next({ browser: u.searchParams.get('browser') }); res.end(JSON.stringify({ commands })); return; }
    const chunks = []; for await (const c of req) chunks.push(c);
    ub.result(JSON.parse(Buffer.concat(chunks).toString('utf8'))); res.end('{}');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: srv.address().port }));
  const host = spawn(path.join(dir, 'host.exe'), [], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = ''; host.stderr.on('data', (d) => { stderr += d; });
  const frame = (o) => { const b = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };
  let buf = Buffer.alloc(0);
  host.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0); const m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n);
      host.stdin.write(frame({ id: m.id, ok: true, value: `did ${m.action}` }));
    }
  });
  host.stdin.write(frame({ type: 'hello', version: '1.0.0', browser: 'Mozilla/5.0 Chrome/158 Safari/537.36' }));
  try {
    // This is the regression: the old host.bat could not be started at all, and a CopyTo launcher held messages back.
    assert.equal(await ub.call('tabs', {}, 15000), 'did tabs', stderr);
    assert.deepEqual(ub.status().browsers.map((b) => b.browser), ['Chrome']);
  } finally { host.kill(); srv.close(); }
});

test('bridge setup: the Windows launcher is a real MZ .exe, started through host.conf', { skip: process.platform !== 'win32' }, () => {
  const data = tmp();
  const dir = path.join(data, 'browser-bridge');
  fs.mkdirSync(dir, { recursive: true });
  const exe = userBrowserForTests.windowsHost(dir, ROOT, process.execPath, data);
  assert.equal(exe, path.join(dir, 'host.exe'));
  assert.equal(fs.readFileSync(exe).subarray(0, 2).toString(), 'MZ', 'an executable, not a .bat');
  const conf = fs.readFileSync(path.join(dir, 'host.conf'), 'utf8').split(/\r?\n/);
  assert.deepEqual(conf.slice(0, 3), [process.execPath, path.join(dir, 'host.mjs'), data]);
});

test('bridge info: an old .bat setup is out of date; the .exe is a working setup', () => {
  const data = tmp();
  const dir = path.join(data, 'browser-bridge');
  fs.mkdirSync(dir, { recursive: true });
  const manifest = path.join(dir, 'com.comedy.harness.json');
  fs.mkdirSync(path.join(data, 'browser-extension'), { recursive: true });
  const bat = path.join(dir, 'host.bat');
  fs.writeFileSync(bat, '@echo off\r\n');
  fs.writeFileSync(manifest, JSON.stringify({ name: 'com.comedy.harness', path: bat }));
  const old = bridgeInfo({ data });
  assert.equal(old.manifest, true);
  assert.equal(old.setup, process.platform !== 'win32', 'a browser cannot start a .bat on Windows');
  const exe = path.join(dir, process.platform === 'win32' ? 'host.exe' : 'host.sh');
  fs.writeFileSync(exe, '');
  fs.writeFileSync(manifest, JSON.stringify({ name: 'com.comedy.harness', path: exe }));
  const now = bridgeInfo({ data });
  assert.equal(now.setup, true);
  assert.equal(now.host, exe);
  assert.equal(now.extensionId, 'oioomdoecjngjnkhknkednpkkbiihfhl');
});

test('e2e: plain steps and specs', () => {
  assert.deepEqual(parseStep('type "Ada" into "Your name"'), { k: 'type', text: 'Ada', field: 'Your name' });
  assert.equal(parseStep('should not see "Error"').k, 'notsee');
  assert.equal(parseStep('wait 2 s').ms, 2000);
  assert.equal(parseStep('wait 300').ms, 300);
  assert.equal(parseStep('url contains /done').k, 'url');
  assert.equal(parseStep('dance a jig').k, 'unknown');
  const spec = parseSpec('# Shop\nbase: http://localhost:3000\nallow: fonts.googleapis.com\nviewport: 390x844\n\n## Buy\n- open /\n- click "Buy"\n\nA note.\n\n## Empty\n- open /cart\n- see "Empty"\n', 'shop.test.md');
  assert.equal(spec.title, 'Shop');
  assert.equal(spec.base, 'http://localhost:3000');
  assert.deepEqual(spec.allow, ['fonts.googleapis.com']);
  assert.deepEqual(spec.viewport, { width: 390, height: 844 });
  assert.deepEqual(spec.tests.map((t) => [t.name, t.steps.length]), [['Buy', 2], ['Empty', 2]]);
  assert.equal(spec.tests[0].steps[1].src, 'click "Buy"');
});

test('ssh: addresses, paths and what is inside the project', () => {
  const r = parseRemote('ssh://ada@box.local:2222/srv/app');
  assert.deepEqual([r.user, r.host, r.port, r.root], ['ada', 'box.local', 2222, '/srv/app']);
  assert.equal(remotePath(r, 'src/a.js'), '/srv/app/src/a.js');
  assert.equal(remotePath(r, '~/x'), '~/x');
  assert.ok(remoteInside(r, 'src/a.js') && remoteInside(r, '/srv/app/b'));
  assert.ok(!remoteInside(r, '/srv/other') && !remoteInside(r, '../x') && !remoteInside(r, '~/x'));
  assert.equal(remotePath(parseRemote('ssh://dev/~/proj'), 'x.txt'), '~/proj/x.txt');
  assert.equal(toRemoteUrl('ada@box:/srv/app'), 'ssh://ada@box/srv/app');
  assert.equal(toRemoteUrl('box:proj'), 'ssh://box/~/proj');
  assert.equal(toRemoteUrl('C:/Users'), '');
});

test('ssh: the tools over a stand-in ssh (scripts run in a local shell)', { skip: process.platform === 'win32' && !fs.existsSync('C:/Program Files/Git/bin/bash.exe') }, async () => {
  const dir = tmp();
  const fake = path.join(dir, 'fake-ssh.mjs');
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
  fs.writeFileSync(fake, `import { spawnSync } from 'node:child_process';
const a = process.argv.slice(2); let i = 0; while (a[i] === '-o' || a[i] === '-p') i += 2; i++;
const input = await new Promise((res) => { const c = []; process.stdin.on('data', (d) => c.push(d)); process.stdin.on('end', () => res(Buffer.concat(c))); });
const r = spawnSync(${JSON.stringify(bash)}, ['-c', a.slice(i).join(' ')], { input });
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); process.exit(r.status ?? 1);
`);
  const proj = path.join(dir, 'proj'); fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'a.js'), 'const x = 1;\n');
  const unix = process.platform === 'win32' ? `/${proj.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}` : proj;
  const r = parseRemote(`ssh://t@host${unix}`);
  const seen = new Map();
  const t = remoteTools(r, { run: (s, o) => sshRun(r, s, { ...o, ssh: fake }), planEdit, observe: (id, k, v) => seen.set(k, v), freshness: (id, k, v) => (seen.get(k) === v ? 'fresh' : seen.has(k) ? 'stale' : 'unread'), markCreated: () => {}, clip: (x) => x });
  assert.match(await t.list_dir({ path: '.', depth: 2 }), /src\/a\.js/);
  assert.match(await t.read_file({ path: 'src/a.js' }), /1 {2}const x = 1;/);
  await t.edit_file({ path: 'src/a.js', old_string: 'x = 1', new_string: 'x = 2' });
  assert.equal(fs.readFileSync(path.join(proj, 'src', 'a.js'), 'utf8'), 'const x = 2;\n');
  assert.match(await t.search_files({ pattern: 'x = 2' }), /^src\/a\.js:1:/);
  assert.match(await t.run_command({ command: 'echo hi' }), /exit code 0\nhi/);
});

test('sandbox: protected files, secrets in the environment, the wrapped command', () => {
  for (const f of ['.env', '.env.local', 'server.pem', 'id_rsa', 'credentials.json']) assert.ok(isProtected(f), f);
  for (const f of ['.env.example', 'id_rsa.pub', 'index.js', 'keys.md']) assert.ok(!isProtected(f), f);
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.env'), 'A=1'); fs.writeFileSync(path.join(dir, 'node_modules', 'x', '.env'), 'B=1');
  assert.deepEqual(protectedFilesIn(dir).map((f) => path.basename(path.dirname(f)) + '/' + path.basename(f)), [`${path.basename(dir)}/.env`]);
  const base = { PATH: 'p', OPENAI_API_KEY: 'sk', GITHUB_TOKEN: 'g', COMEDY_DATA: 'd' };
  assert.deepEqual(commandEnv(base, 'pass'), base);
  assert.deepEqual(commandEnv(base, 'remove'), { PATH: 'p' });
  assert.deepEqual(Object.keys(commandEnv(base, 'mask')).sort(), ['GITHUB_TOKEN', 'OPENAI_API_KEY', 'PATH']);
  if (process.platform === 'win32') assert.match(wrapCommand({ data: dir, root: dir, cwd: dir, cmd: 'x', args: [], password: '' }).error, /not set up/);
});
