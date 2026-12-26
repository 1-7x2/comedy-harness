// Windows keeps blocks of about a hundred ports for itself (Hyper-V, WSL and Docker take them when the PC starts; "netsh
// interface ipv4 show excludedportrange protocol=tcp" lists them). A port in one answers EACCES, "permission denied", though
// nothing uses it. Comedy Harness and Comedy Agent didn't start at all then, and the phone page tried ten ports of the same
// block and said there was no free one. Here a block is made up, so it is the same on every PC.
// Run: node --test scripts/checks/reserved-ports.test.mjs. Not packaged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPhoneBridge } from '../../lib/phone.js';
import { startApp } from '../comedy-agent/app.mjs';
import { saveConfig } from '../comedy-agent/config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ports-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });

// Makes every port from FROM to TO answer EACCES in this process.
const reserve = (from, to) => {
  const real = net.Server.prototype.listen; let asked = 0;
  net.Server.prototype.listen = function listen(...args) {
    const port = typeof args[0] === 'object' ? args[0]?.port : args[0];
    if (port < from || port > to) return real.apply(this, args);
    asked++; setImmediate(() => this.emit('error', Object.assign(new Error(`listen EACCES: permission denied 127.0.0.1:${port}`), { code: 'EACCES', port })));
    return this;
  };
  return { asked: () => asked, free: () => { net.Server.prototype.listen = real; } };
};
const start = 20000 + Math.floor(Math.random() * 200) * 100; // the block: [start, start + 99]

test('the phone page goes on behind the block', async () => {
  const block = reserve(start, start + 99); const phone = createPhoneBridge({ dataDir: tmp, addresses: () => [{ ip: '127.0.0.1', rank: 0 }] });
  try {
    const st = await phone.start(start + 40, '127.0.0.1'); assert.equal(st.on, true);
    assert.ok(phone.port > start + 99, `port ${phone.port}`); assert.equal(block.asked(), 1, 'one try is enough: the whole block is left out');
    assert.equal((await fetch(`http://127.0.0.1:${phone.port}/p`)).status, 200);
  } finally { await phone.stop(); block.free(); }
});

test('Comedy Agent opens on another port', async () => {
  const configPath = path.join(tmp, 'agent.json'); saveConfig({ port: start + 95 }, { configPath }); // (its next ports are in the block, then behind it)
  const block = reserve(start, start + 99); let app = null;
  try {
    app = await startApp({ openBrowser: false, configPath, repoDir: ROOT, env: {}, fetchImpl: async () => { throw new Error('nothing here goes to the network'); } });
    assert.equal(app.reused, false); assert.ok(app.port > start + 99, `port ${app.port}`); assert.equal((await fetch(app.url)).status, 200);
  } finally { if (app?.server) await new Promise((r) => { app.server.close(r); app.server.closeAllConnections?.(); }); block.free(); }
});

// The real server.js, as the browser version and as the desktop app start it.
for (const embedded of [false, true]) test(`Comedy Harness starts on another port (${embedded ? 'the desktop app' : 'node server.js'})`, async () => {
  const port = start + 7; const patch = path.join(tmp, 'reserve.mjs');
  fs.writeFileSync(patch, `import net from 'node:net'; const real = net.Server.prototype.listen;
net.Server.prototype.listen = function listen(...a) { if (a[0] !== ${port}) return real.apply(this, a); setImmediate(() => this.emit('error', Object.assign(new Error('listen EACCES'), { code: 'EACCES' }))); return this; };\n`);
  const data = path.join(tmp, embedded ? 'app' : 'web'); fs.mkdirSync(data);
  const child = spawn(process.execPath, ['--import', pathToFileURL(patch).href, 'server.js'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_EMBEDDED: embedded ? '1' : '' } });
  let said = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said += d; });
  const gone = new Promise((r) => child.on('exit', r));
  try {
    for (const end = Date.now() + 60000; Date.now() < end && !/is live at/.test(said) && child.exitCode === null;) await new Promise((r) => setTimeout(r, 100));
    const at = /is live at http:\/\/127\.0\.0\.1:(\d+)/.exec(said); assert.ok(at, `it did not start:\n${said.slice(0, 600)}`);
    assert.notEqual(Number(at[1]), port); assert.equal((await fetch(`http://127.0.0.1:${at[1]}/`)).status, 200);
  } finally { child.kill(); await gone; }
});
