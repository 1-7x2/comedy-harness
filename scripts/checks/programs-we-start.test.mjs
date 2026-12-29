// Programs Comedy Harness starts, tried for real (2026-12-28): cmd got every " as \", and ü came back broken from it and from the
// plain terminal; a server started in a terminal went on when its tab was closed; "npm" in .comedy/launch.json didn't start on
// Windows; a dev server on ::1 took 25 seconds, and one whose port was taken showed the other program's page as its own; and the
// installed app started itself as if it were Node.js (that is turned off in it) for a preview, the SDK and terminals that go on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createInProcessTerms, createTerms } from '../../lib/terms.js';
import { createPreviewManager } from '../../lib/previewmcp.js';
import { createSdkApi } from '../../lib/sdkapi.js';
import { read, startServer } from './fixtures/app-server.mjs';

const WIN = process.platform === 'win32';
const app = await startServer('programs'); const { srv, ws, tmp, ctx, text, file } = app; after(() => app.stop());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = await fn(); if (v) return v; } return null; };
const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const up = (port, host = '127.0.0.1') => fetch(`http://${host}:${port}`, { signal: AbortSignal.timeout(1500) }).then((r) => r.text()).catch(() => '');

test('a command for cmd arrives as it is written, and its letters come back right', { skip: !WIN && 'cmd is only on Windows' }, async () => {
  file('grüße.txt', 'x'); file('my dir/inner.txt', 'y'); const run = async (command) => text(await srv.tools.run_command({ shell: 'cmd', command }, ws, ctx()));
  assert.match(await run('cd "my dir" && dir /b'), /\ninner\.txt\r?\n\[exit code 0\]/);
  assert.match(await run('echo "a & b" & echo c^&d !x!'), /\n"a & b" \r?\nc&d !x!\r?\n/);
  assert.match(await run('echo ärger & dir /b'), /\närger \r?\n[\s\S]*grüße\.txt/); assert.match(await run('exit 7'), /\[exit code 7\]/);
});

test('the plain terminal: letters, lines that come in pieces, and what runs in it ends with its tab', { timeout: 60000 }, async () => {
  const t = createInProcessTerms(dir('terms')); const cwd = dir('shell'); const port = await freePort(); fs.writeFileSync(path.join(cwd, 'srv.js'), `console.log('ärger €'); require('http').createServer((q, r) => r.end('up')).listen(${port}, '127.0.0.1');`);
  const { id } = t.create({ cwd });
  try {
    await wait(300); t.write(id, 'node srv.js\r'); assert.equal(await until(() => up(port)), 'up'); assert.ok(await until(() => /\närger €/.test(t.recent(id).text)), t.recent(id).text);
  } finally { t.kill(id); }
  assert.ok(await until(async () => !(await up(port)), 10000), 'the server is gone with the tab');
  const two = t.create({ run: { file: process.execPath, args: [], pipeArgs: ['-e', "process.stdout.write('first\\r'); setTimeout(() => process.stdout.write('\\nsecond\\n'), 400); setTimeout(() => process.stdout.write('50%\\r100%\\n'), 700)"], name: 'x' } });
  await until(() => /100%/.test(t.recent(two.id).text)); assert.match(t.recent(two.id).text, /first\nsecond\n100%$/, 'the AI reads every line'); t.stopAll();
});

test('a dev server: npm by its name, on ::1, and with its port taken by another program', { timeout: 90000 }, async () => {
  const m = createPreviewManager(); const proj = dir('dev project'); after(() => m.stopAll());
  const server = (host, more = '') => `const http = require('http'); const s = http.createServer((q, r) => r.end('mine')); ${more} s.listen(process.env.PORT, '${host}');`;
  fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ name: 'x', scripts: { dev: 'node srv.js' } })); fs.writeFileSync(path.join(proj, 'srv.js'), server('127.0.0.1'));
  const port = await freePort(); const a = (await m.start({ workspace: proj, config: { name: 'npm', runtimeExecutable: 'npm', runtimeArgs: ['run', 'dev'], port } })).server;
  assert.equal(a.status, 'running', JSON.stringify(m.getLogs(a.serverId).lines)); assert.equal(await up(port), 'mine'); m.stop(a.serverId); assert.ok(await until(async () => !(await up(port)), 10000), 'it ends with what npm started');
  if (await new Promise((r) => { const s = http.createServer(); s.on('error', () => r(false)); s.listen(0, '::1', () => s.close(() => r(true))); })) {
    const t0 = Date.now(); fs.writeFileSync(path.join(proj, 'six.js'), server('::1')); const b = (await m.start({ workspace: proj, config: { name: 'six', runtimeExecutable: process.execPath, runtimeArgs: ['six.js'], port: await freePort() } })).server;
    assert.ok(Date.now() - t0 < 15000, 'found at once'); assert.match(b.url, /^http:\/\/localhost:/); assert.equal(await up(b.port, '[::1]'), 'mine'); m.stop(b.serverId);
  }
  const other = http.createServer((q, r) => r.end('another program')); await new Promise((r) => { other.listen(0, '127.0.0.1', r); });
  try {
    const c = (await m.start({ workspace: proj, config: { name: 'taken', runtimeExecutable: process.execPath, runtimeArgs: ['srv.js'], port: other.address().port } })).server;
    assert.equal(c.status, 'exited', 'the page of the other program is not this server'); assert.ok(m.getLogs(c.serverId).lines.some((l) => /EADDRINUSE/.test(l.text)));
    fs.writeFileSync(path.join(proj, 'next.js'), `${server('127.0.0.1', 'process.env.PORT = 0; s.on("listening", () => console.log("Local: http://localhost:" + s.address().port + "/"));')}`);
    const d = (await m.start({ workspace: proj, config: { name: 'next', runtimeExecutable: process.execPath, runtimeArgs: ['next.js'], port: other.address().port } })).server;
    assert.equal(d.status, 'running'); assert.equal(await (await fetch(d.url)).text(), 'mine', 'it took the next port, as Vite does'); m.stop(d.serverId);
  } finally { other.close(); }
});

test('the installed app never starts its own exe as Node.js: a preview, the SDK and terminals that go on', async () => {
  const none = createTerms(dir('host'), { persistentHost: true, host: () => ({ nodePath: '', script: '' }) }); const t0 = Date.now();
  assert.deepEqual(await none.list(), []); assert.deepEqual(await none.list(), []); assert.ok(Date.now() - t0 < 4000, 'without Node.js the terminals are the ordinary ones, at once'); assert.equal((await none.status()).persistentHost, false);
  const sdk = createSdkApi({ dataDir: dir('sdk'), launch: () => ({ nodePath: '', script: '' }), getSettings: () => ({}) }); assert.ok(sdk);
  const server = read('server.js'); assert.match(server, /if \(!process\.versions\.electron\) return \{ nodePath: process\.execPath/); assert.match(server, /host: \(\) => ownProgram\('lib\/ptyhost\.mjs'\)/); assert.match(server, /launch: \(\) => ownProgram\('cli\.js'\)/); assert.match(server, /nodeBin: \(\) => systemNode\(\)/);
  assert.match(read('lib/previewmcp.js'), /runtimeExecutable: process\.versions\.electron \? 'node' : process\.execPath/); assert.match(read('lib/sdkapi.js'), /if \(!node \|\| !script\) return Promise\.reject/);
});
