// Round 7 regression tests proving and verifying all 4 "Not sure yet" items from Bug Sweeps.md:
// 1. Stopping / timing out a command in a container stops the process running inside the container, not just the host CLI.
// 2. Turning on "Keep terminals running" keeps already-open in-process terminals visible, writable, readable, and killable.
// 3. cdpbrowser connectCdp enforces a handshake timeout on stalled connections, cleans up stderr listeners, and survives EBUSY cleanup.
// 4. Unresponsive macOS Keychain / Linux secret-tool cools down instead of hanging 15s on every save, warns honestly via keyringStatus,
//    and never downgrades previously sealed keys to plaintext when a new key fails to seal.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import * as dockerMod from '../../lib/docker.js';
import { createTerms, stopPtyHost } from '../../lib/terms.js';
import { connectCdp, createCdpBrowser } from '../../lib/cdpbrowser.js';
import * as secretsMod from '../../lib/secrets.js';
const { dockerRun } = dockerMod;
const { seal, unseal, isSealed, keyringStatus, clearSecretCache, KEYCHAIN_PREFIX } = secretsMod;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-r7-nsy-'));
const cleanups = [];
after(async () => {
  for (const fn of cleanups.reverse()) { try { await fn(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ }
});

const WIN = process.platform === 'win32';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function writeMockBin(dir, name, jsBody) {
  fs.mkdirSync(dir, { recursive: true });
  const jsFile = path.join(dir, `${name}.mock.mjs`);
  fs.writeFileSync(jsFile, jsBody, 'utf8');
  if (WIN) {
    const cmdFile = path.join(dir, `${name}.cmd`);
    fs.writeFileSync(cmdFile, `@echo off\r\n"${process.execPath}" "${jsFile}" %*\r\n`, 'utf8');
  } else {
    const shFile = path.join(dir, name);
    fs.writeFileSync(shFile, `#!/bin/sh\nexec "${process.execPath}" "${jsFile}" "$@"\n`, { mode: 0o755 });
  }
  return jsFile;
}

test('Not sure yet #1 (Docker): aborting or timing out dockerRun dispatches an in-container stop by exec tag and stops detached inner child', async () => {
  assert.equal(typeof dockerMod.buildContainerKillScript, 'function');
  const killScript = dockerMod.buildContainerKillScript('abc123def456');
  assert.match(killScript, /CH_EXEC_TAG=abc123def456/);
  assert.match(killScript, /kill -TERM/);
  assert.match(killScript, /kill -KILL/);

  // Fake docker runtime that mimics real Docker's daemon behavior:
  // `docker exec` spawns a detached background process inside the "container" that keeps running if only the host CLI is killed,
  // and executes the cleanup `docker exec` script by matching CH_EXEC_TAG against its tracked running processes.
  const binDir = path.join(tmp, 'docker-stop-bin');
  const stateFile = path.join(binDir, 'running.json');
  const logFile = path.join(binDir, 'calls.jsonl');
  const fakeScript = writeMockBin(binDir, 'docker', `
    import fs from 'node:fs';
    import { spawn } from 'node:child_process';
    const argv = process.argv.slice(2);
    const stateFile = ${JSON.stringify(stateFile)};
    const logFile = ${JSON.stringify(logFile)};
    const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
    const save = (s) => fs.writeFileSync(stateFile, JSON.stringify(s));
    fs.appendFileSync(logFile, JSON.stringify(argv) + '\\n');
    if (argv[0] === 'exec') {
      const execEnv = {};
      for (let i = 1; i < argv.length; i++) {
        if (argv[i] === '-e' && argv[i + 1]) {
          const kv = argv[i + 1]; const eq = kv.indexOf('=');
          if (eq > 0) execEnv[kv.slice(0, eq)] = kv.slice(eq + 1);
          i++;
        }
      }
      const ci = argv.indexOf('-c');
      const script = ci >= 0 ? argv[ci + 1] : '';
      // Cleanup invocation: find matching tagged "container" PID and kill it!
      const km = /CH_EXEC_TAG=([0-9a-f]+)/.exec(script);
      if (km && script.includes('kill -TERM')) {
        const db = load();
        const pid = db[km[1]];
        if (pid) { try { process.kill(pid, 'SIGKILL'); } catch {} delete db[km[1]]; save(db); }
        process.exit(0);
      }
      if (script === 'sleep-forever') {
        const inner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore', windowsHide: true });
        inner.unref();
        const db = load();
        db[execEnv.CH_EXEC_TAG || 'untagged'] = inner.pid;
        save(db);
        process.stdout.write('STARTED:' + inner.pid + '\\n');
        // Keep the host docker-exec CLI alive until killed
        setInterval(() => {}, 1000);
      } else {
        process.exit(0);
      }
    } else {
      process.exit(0);
    }
  `);

  let startedPid = 0;
  const ac = new AbortController();
  const runP = dockerRun({ container: 'box1', workspaceFolder: '/workspace' }, 'sleep-forever', {
    dockerBin: fakeScript,
    signal: ac.signal,
    timeout: 20000,
    onChunk: (s) => { const m = /STARTED:(\d+)/.exec(s); if (m) startedPid = Number(m[1]); },
  });
  for (let i = 0; i < 80 && !startedPid; i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(startedPid > 0 && alive(startedPid), 'inner container process is running');
  cleanups.push(() => { try { process.kill(startedPid, 'SIGKILL'); } catch { /* gone */ } });

  ac.abort();
  const res = await runP;
  assert.equal(res.code, 130);
  // Wait briefly for OS process table to reflect SIGKILL
  for (let i = 0; i < 40 && alive(startedPid); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(alive(startedPid), false, 'aborting dockerRun must kill the detached process inside the container');
  const calls = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
  assert.ok(calls.some((a) => a[0] === 'exec' && a.some((x) => typeof x === 'string' && x.includes('kill -TERM'))), 'cleanup docker exec was sent');
});

test('Not sure yet #2 (Keep terminals running): turning on persistentHost keeps already-open local terminals visible and usable', async () => {
  const data = path.join(tmp, 'terms-keep-open');
  fs.mkdirSync(data, { recursive: true });
  cleanups.push(() => stopPtyHost(data));
  const ECHO = {
    file: process.execPath,
    args: ['-e', 'process.stdin.on("data", (d) => process.stdout.write("ECHO:" + d))'],
    name: 'LocalEcho',
  };
  const terms = createTerms(data, {
    persistentHost: false,
    host: () => ({ nodePath: process.execPath, script: path.resolve('lib/ptyhost.mjs') }),
  });
  cleanups.push(() => terms.stopAll());

  // 1. Open a terminal while Keep terminals running is OFF
  const localMeta = await terms.create({ cwd: tmp, run: ECHO, name: 'BeforeToggle' });
  await terms.write(localMeta.id, 'first\r');
  for (let i = 0; i < 50; i++) {
    if ((await terms.recent(localMeta.id)).text.includes('ECHO:first')) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.match((await terms.recent(localMeta.id)).text, /ECHO:first/);

  // 2. Turn ON Keep terminals running
  terms.setPersistentHost(true);
  assert.equal((await terms.status()).persistentHost, true);

  // 3. Already-open local terminal must STILL appear in list(), accept input, stream, and respond to recent()
  const listed1 = await terms.list();
  assert.ok(listed1.some((t) => t.id === localMeta.id), 'already-open terminal stays listed after turning on persistentHost');
  assert.equal(await terms.write(localMeta.id, 'after-toggle\r'), true, 'already-open terminal stays writable');
  for (let i = 0; i < 50; i++) {
    if ((await terms.recent(localMeta.id)).text.includes('ECHO:after-toggle')) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const recLocal = await terms.recent(localMeta.id);
  assert.equal(recLocal.ok, true);
  assert.match(recLocal.text, /ECHO:after-toggle/);

  // 4. Opening a NEW terminal goes to the persistent host with a non-colliding ID, and BOTH appear in list() & recent()
  const persistMeta = await terms.create({ cwd: tmp, run: ECHO, name: 'AfterToggle' });
  assert.notEqual(persistMeta.id, localMeta.id, 'persistent terminal ID must not collide with local terminal ID');
  const listed2 = await terms.list();
  assert.equal(listed2.length, 2, 'both local and persistent terminals are visible together');
  assert.ok(listed2.some((t) => t.id === localMeta.id) && listed2.some((t) => t.id === persistMeta.id));
  const recByName = await terms.recent('BeforeToggle');
  assert.equal(recByName.ok, true);
  assert.equal(recByName.id, localMeta.id);
  assert.equal(recByName.terminals.length, 2);

  // 5. Killing the old local terminal removes it while leaving the persistent one alive
  assert.equal(await terms.kill(localMeta.id), true);
  const listed3 = await terms.list();
  assert.equal(listed3.length, 1);
  assert.equal(listed3[0].id, persistMeta.id);
  await terms.kill(persistMeta.id);
});

test('Not sure yet #3 (cdpbrowser): stalled WebSocket handshake times out cleanly and stderr listener does not leak', async () => {
  // 1. connectCdp ready must honor timeoutMs when the handshake stalls
  const hangingServer = http.createServer(() => { /* never responds to upgrade */ });
  await new Promise((r) => hangingServer.listen(0, '127.0.0.1', r));
  cleanups.push(() => new Promise((r) => { hangingServer.closeAllConnections(); hangingServer.close(r); }));
  const port = hangingServer.address().port;
  const t0 = Date.now();
  const conn = connectCdp(`ws://127.0.0.1:${port}/devtools/browser/hang`, { timeoutMs: 250 });
  await assert.rejects(() => conn.ready, /didn’t start in time|not running|timed out/i);
  assert.ok(Date.now() - t0 < 2500, 'connectCdp ready must reject promptly instead of hanging indefinitely');
  conn.close();

  // 2. stderr listener is removed once DevTools URL is printed (no unbounded errBuf leak)
  let spawnedChild = null;
  const mockWs = class FakeWs {
    constructor() { setImmediate(() => this.onopen?.()); }
    send(raw) {
      const m = JSON.parse(raw);
      setImmediate(() => this.onmessage?.({ data: JSON.stringify({ id: m.id, result: {} }) }));
    }
    close() {}
  };
  const engine = createCdpBrowser({
    findExe: () => 'fake-chrome',
    WebSocketImpl: mockWs,
    profileRoot: path.join(tmp, 'cdp-leak'),
    spawnImpl: () => {
      const ch = new EventEmitter();
      ch.stderr = new EventEmitter();
      ch.exitCode = null;
      ch.killed = false;
      ch.kill = () => { ch.killed = true; ch.exitCode = 0; };
      spawnedChild = ch;
      setImmediate(() => ch.stderr.emit('data', Buffer.from('DevTools listening on ws://127.0.0.1:9999/devtools/browser/ok\n')));
      return ch;
    },
  });
  cleanups.push(() => engine.destroy());
  await engine.op('c1', 'clearData', {});
  assert.equal(spawnedChild.stderr.listenerCount('data'), 0, 'stderr data listener must be removed after DevTools URL is read');
});

test('Not sure yet #4 (macOS Keychain hang & plaintext downgrade): unresponsive Keychain cools down instead of hanging every save, reports warning, and keeps already-sealed keys sealed', async () => {
  clearSecretCache();
  const binDir = path.join(tmp, 'mac-hang-bin');
  const countFile = path.join(tmp, 'mac-hang-calls.txt');
  const modeFile = path.join(tmp, 'mac-hang-mode.txt');
  fs.writeFileSync(modeFile, 'ok', 'utf8');
  writeMockBin(binDir, 'security', `
    import fs from 'node:fs';
    const countFile = ${JSON.stringify(countFile)};
    const modeFile = ${JSON.stringify(modeFile)};
    fs.appendFileSync(countFile, 'call\\n');
    const mode = fs.readFileSync(modeFile, 'utf8').trim();
    if (mode === 'hang') {
      // Simulate locked/headless macOS Keychain that never responds
      setInterval(() => {}, 1000);
    } else if (process.argv[2] === '-i') {
      process.stdin.resume();
      process.stdin.on('end', () => process.exit(0));
    } else {
      process.exit(1);
    }
  `);

  const env = { PATH: binDir };

  // Step 1: While Keychain works, seal an existing key, cached in memory.
  // (15 s, as the app gives it: a busy PC needed more than half a second only to start the played one)
  const [existingSealed] = await seal(['sk-existing-good'], { platform: 'darwin', env, timeout: 15000 });
  assert.ok(existingSealed.startsWith(KEYCHAIN_PREFIX) && isSealed(existingSealed));

  // Step 2: Keychain stops answering (locked/headless Mac). First attempt with a new key times out ONCE.
  fs.writeFileSync(modeFile, 'hang', 'utf8');
  fs.writeFileSync(countFile, '', 'utf8');
  // (4 s: on a busy PC the played one was ended before it had even started, and no call was counted)
  await assert.rejects(() => seal(['sk-existing-good', 'sk-brand-new'], { platform: 'darwin', env, timeout: 4000 }), /timed out/i);
  const callsAfterFirst = fs.readFileSync(countFile, 'utf8').trim().split(/\r?\n/).filter(Boolean).length;
  assert.equal(callsAfterFirst, 1);

  // Step 3: keyringStatus now honestly reports Keychain unresponsive (not available: true!)
  const stDown = keyringStatus({ platform: 'darwin', env });
  assert.equal(stDown.available, false, 'keyringStatus must report available:false while Keychain is unresponsive');
  assert.equal(stDown.unresponsive, true);
  assert.match(stDown.warning, /Keychain|plaintext/i);

  // Step 4: sealCached preserves ALREADY-SEALED keys (never downgrading sk-existing-good to plaintext!)
  assert.equal(typeof secretsMod.sealCached, 'function');
  const cachedRes = secretsMod.sealCached(['sk-existing-good', 'sk-brand-new'], { platform: 'darwin', env });
  assert.equal(cachedRes[0], existingSealed, 'existing sealed key must stay sealed even when Keychain fails for a new key');
  assert.equal(cachedRes[1], 'sk-brand-new');

  // Step 5: Subsequent saves during cooldown do NOT spawn `security` or wait 15s again!
  const t0 = Date.now();
  const warnings = [];
  const second = await seal(['sk-existing-good', 'sk-brand-new'], { platform: 'darwin', env, timeout: 300, warn: (m) => warnings.push(m) });
  assert.ok(Date.now() - t0 < 200, 'second save during cooldown must return immediately without waiting for timeout');
  assert.equal(second[0], existingSealed, 'already-sealed key stays sealed on subsequent saves');
  assert.equal(second[1], 'sk-brand-new');
  const callsAfterSecond = fs.readFileSync(countFile, 'utf8').trim().split(/\r?\n/).filter(Boolean).length;
  assert.equal(callsAfterSecond, 1, 'security must NOT be spawned again during cooldown');

  clearSecretCache();
});
