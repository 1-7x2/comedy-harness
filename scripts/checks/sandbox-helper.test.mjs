// Real Windows tests for the native OS sandbox C# helper (lib/sandbox-helper.cs, lib/csc.js, lib/sandbox.js).
// Skipped off Windows. Never touches %APPDATA%\Comedy Harness, never modifies ComedySandbox, never runs UAC,
// and never modifies ACLs outside disposable temp folders (verified clean with icacls).
// Set COMEDY_SANDBOX_LIVE_DATA=<dir> (pointing to an explicitly provisioned sandbox data dir) to also run
// full end-to-end credentialed ComedySandbox isolation tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSandboxHelper,
  sandboxHelperInfo,
  prepareFolder,
  revokeFolder,
  verifyFolderAclClean,
  SANDBOX_USER,
  SANDBOX_CRED_ENV,
} from '../../lib/sandbox.js';

const IS_WIN = process.platform === 'win32';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function findPingPids(marker) {
  const out = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `(Get-CimInstance Win32_Process -Filter "Name='ping.exe'" | Where-Object { $_.CommandLine -like '*${marker}*' }).ProcessId`,
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 },
  ).trim();
  return out
    .split(/\s+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

function isPidRunning(pid) {
  const out = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'ALIVE' } else { 'GONE' }`],
    { encoding: 'utf8', windowsHide: true, timeout: 8000 },
  ).trim();
  return out === 'ALIVE';
}

test('native Windows sandbox helper: async build, exec I/O, Job Object tree kill, and real temp icacls', {
  skip: !IS_WIN && 'Windows-only sandbox helper',
}, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sbx-helper-'));
  const binDir = path.join(tmp, 'bin');
  const projDir = path.join(tmp, 'proj');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  fs.writeFileSync(path.join(projDir, 'hello.txt'), 'hello-sandbox');
  fs.writeFileSync(path.join(projDir, '.env'), 'API_KEY=secret123\n');

  // Drop a fake stale helper binary to verify pruning on build
  const staleExe = path.join(binDir, 'comedy-sandbox-0000000000.exe');
  fs.writeFileSync(staleExe, 'stale');

  let exe;
  try {
    await t.test('builds comedy-sandbox-<hash>.exe asynchronously, deduplicates, caches, and prunes stale binaries', async () => {
      const [exeA, exeB] = await Promise.all([
        buildSandboxHelper({ outDir: binDir }),
        buildSandboxHelper({ outDir: binDir }),
      ]);
      exe = exeA;
      assert.equal(exeA, exeB, 'concurrent builds return the same binary path');
      assert.ok(fs.existsSync(exe), `built binary exists: ${exe}`);
      assert.match(path.basename(exe), /^comedy-sandbox-[0-9a-f]{10}\.exe$/i);
      assert.equal(fs.existsSync(staleExe), false, 'stale hashed binary was pruned');

      const info = sandboxHelperInfo({ outDir: binDir });
      assert.equal(info.exists, true);
      assert.equal(info.exePath, exe);

      const t0 = performance.now();
      const exeCached = await buildSandboxHelper({ outDir: binDir });
      const cachedMs = performance.now() - t0;
      assert.equal(exeCached, exe);
      assert.ok(cachedMs < 500, `cached build lookup should be fast, took ${cachedMs.toFixed(1)}ms`);

      const ver = execFileSync(exe, ['version'], { encoding: 'utf8', windowsHide: true, timeout: 8000 }).trim();
      assert.match(ver, /^comedy-sandbox-helper \d+/);
    });

    await t.test('exec preserves stdout, stderr, stdin, cwd, env overrides, exit code, and strips credential env', () => {
      const script = [
        "const fs = require('fs');",
        "const stdin = fs.readFileSync(0, 'utf8').trim();",
        "console.log(JSON.stringify({ stdin, cwd: process.cwd(), custom: process.env.SBX_CUSTOM, cred: process.env.COMEDY_SANDBOX_CRED || null, file: fs.readFileSync('hello.txt', 'utf8') }));",
        "console.error('stderr-check-ok');",
        'process.exit(42);',
      ].join(' ');

      const r = spawnSync(
        exe,
        ['exec', '--cwd', projDir, '--env', 'SBX_CUSTOM=value-99', '--', process.execPath, '-e', script],
        {
          input: 'from-stdin-pipe\n',
          env: { ...process.env, [SANDBOX_CRED_ENV]: 'should-not-leak-to-child' },
          encoding: 'utf8',
          windowsHide: true,
          timeout: 15000,
        },
      );
      assert.equal(r.status, 42);
      assert.match(r.stderr, /stderr-check-ok/);
      const parsed = JSON.parse(r.stdout.trim());
      assert.equal(parsed.stdin, 'from-stdin-pipe');
      assert.equal(parsed.cwd.toLowerCase(), projDir.toLowerCase());
      assert.equal(parsed.custom, 'value-99');
      assert.equal(parsed.cred, null, 'credential env must never leak to child');
      assert.equal(parsed.file, 'hello-sandbox');
    });

    await t.test('a .cmd in a folder with a space runs with its arguments intact (cmd /s /c gets its line as is)', () => {
      // wrapCommand hands .cmd/.bat files to cmd.exe as one quoted line; cmd does not read \" escapes, so the helper
      // must not re-quote that line (a project under "Epik Project" broke before).
      const spaced = path.join(projDir, 'with space');
      fs.mkdirSync(spaced, { recursive: true });
      const bat = path.join(spaced, 'say hi.cmd');
      fs.writeFileSync(bat, '@echo off\r\necho ARG1=[%~1] ARG2=[%~2]\r\n');
      const q = (a) => (/^[^\s"]+$/.test(a) ? a : `"${a}"`);
      const line = [bat, 'two words', 'plain'].map(q).join(' ');
      const r = spawnSync(exe, ['exec', '--cwd', spaced, '--', process.env.ComSpec || 'cmd.exe', '/d', '/s', '/c', line], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), 'ARG1=[two words] ARG2=[plain]');
    });

    await t.test('killing the helper kills grandchild process tree via Job Object (ping -n 30)', async () => {
      // Unique loopback IP (127.0.0.211) distinguishes our ping grandchild cleanly from any other ping.
      const markerIp = '127.0.0.211';
      const child = spawn(
        exe,
        ['exec', '--cwd', projDir, '--', 'cmd.exe', '/d', '/s', '/c', `ping -n 30 ${markerIp} >nul`],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );

      let pids = [];
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 150));
        pids = findPingPids(`-n 30 ${markerIp}`);
        if (pids.length > 0) break;
      }
      assert.ok(pids.length > 0, 'grandchild ping.exe process should be running before helper kill');

      const closed = new Promise((r) => child.once('close', r));
      child.kill();
      await closed;
      await new Promise((r) => setTimeout(r, 200));

      for (const pid of pids) {
        assert.equal(isPidRunning(pid), false, `grandchild ping.exe (pid ${pid}) must be terminated when helper dies`);
      }
    });

    await t.test('parent-pid watchdog terminates child tree if parent exits unexpectedly', async () => {
      const markerIp = '127.0.0.212';
      // Spawn a tiny Node process that launches the helper with --parent-pid <its own pid> and stays alive until killed.
      const parentScript = `
        const { spawn } = require('child_process');
        const h = spawn(${JSON.stringify(exe)}, ['exec', '--cwd', ${JSON.stringify(projDir)}, '--parent-pid', String(process.pid), '--', 'cmd.exe', '/d', '/s', '/c', 'ping -n 30 ${markerIp} >nul'], { windowsHide: true, stdio: 'ignore' });
        console.log(h.pid);
        setInterval(() => {}, 10000);
      `;
      const parent = spawn(process.execPath, ['-e', parentScript], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let helperPid = 0;
      parent.stdout.on('data', (d) => {
        const n = Number(String(d).trim());
        if (n > 0) helperPid = n;
      });

      let pingPids = [];
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (helperPid > 0) pingPids = findPingPids(`-n 30 ${markerIp}`);
        if (pingPids.length > 0) break;
      }
      assert.ok(helperPid > 0, 'helper pid reported');
      assert.ok(pingPids.length > 0, 'grandchild ping.exe running');

      const parentClosed = new Promise((r) => parent.once('close', r));
      parent.kill();
      await parentClosed;

      // Wait briefly for helper to observe parent exit and close Job Object
      let allGone = false;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (!isPidRunning(helperPid) && pingPids.every((pid) => !isPidRunning(pid))) {
          allGone = true;
          break;
        }
      }
      assert.equal(allGone, true, 'helper and grandchild ping.exe must both exit when --parent-pid exits');
    });

    await t.test('run verb fails cleanly (exit 125) on missing or invalid credentials', () => {
      const rMissing = spawnSync(exe, ['run', '--cwd', projDir, '--', 'cmd.exe', '/c', 'echo', 'hi'], {
        env: { ...process.env, [SANDBOX_CRED_ENV]: '' },
        encoding: 'utf8',
        windowsHide: true,
        timeout: 10000,
      });
      assert.equal(rMissing.status, 125);
      assert.match(rMissing.stderr, /Missing sandbox credentials/i);

      const rBadJson = spawnSync(exe, ['run', '--cwd', projDir, '--', 'cmd.exe', '/c', 'echo', 'hi'], {
        env: { ...process.env, [SANDBOX_CRED_ENV]: Buffer.from('{bad', 'utf8').toString('base64') },
        encoding: 'utf8',
        windowsHide: true,
        timeout: 10000,
      });
      assert.equal(rBadJson.status, 125);
      assert.match(rBadJson.stderr, /Invalid sandbox credentials/i);

      const bogusCred = Buffer.from(JSON.stringify({
        user: 'ComedyNonExistentUser999',
        domain: process.env.COMPUTERNAME || '',
        password: 'wrong-password-123',
      }), 'utf8').toString('base64');
      const rWrong = spawnSync(exe, ['run', '--cwd', projDir, '--', 'cmd.exe', '/c', 'echo', 'hi'], {
        env: { ...process.env, [SANDBOX_CRED_ENV]: bogusCred },
        encoding: 'utf8',
        windowsHide: true,
        timeout: 10000,
      });
      assert.equal(rWrong.status, 125);
      assert.match(rWrong.stderr, /could not start the command/i);
    });

    await t.test('real icacls grant/deny/revoke on a temp project leaves clean ACLs', () => {
      // Only run against real icacls if ComedySandbox exists on this machine (read-only user check; never modifies the user).
      const sidRes = spawnSync(exe, ['user-sid', SANDBOX_USER], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
      if (sidRes.status !== 0) return;
      assert.match(sidRes.stdout.trim(), /^S-1-5-21-/);

      const aclProj = path.join(tmp, 'acl-proj');
      const aclEnv = path.join(aclProj, '.env');
      fs.mkdirSync(aclProj, { recursive: true });
      fs.writeFileSync(aclEnv, 'SECRET=1\n');

      try {
        const denied = prepareFolder(dataDir, aclProj, undefined, { principal: SANDBOX_USER });
        assert.equal(denied.length, 1);

        const grantedAcl = execFileSync('icacls', [aclProj], { encoding: 'utf8', windowsHide: true });
        assert.match(grantedAcl, new RegExp(SANDBOX_USER, 'i'));
        const envAcl = execFileSync('icacls', [aclEnv], { encoding: 'utf8', windowsHide: true });
        assert.match(envAcl, /\(DENY\)/i);

        const rev = revokeFolder(dataDir, aclProj);
        assert.equal(rev.removed, true);
        assert.deepEqual(rev.errors, []);

        const clean = verifyFolderAclClean(aclProj, { extraPaths: [aclEnv] });
        assert.equal(clean.clean, true, `expected clean ACLs, found: ${clean.findings.join('; ')}`);
      } finally {
        try { revokeFolder(dataDir, aclProj); } catch { /* ignore */ }
      }
    });

    await t.test('server /api/sandbox/status reports native Design B shape using throwaway COMEDY_DATA', async () => {
      const port = await new Promise((resolve, reject) => {
        const s = net.createServer();
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
        s.on('error', reject);
      });
      const srvData = path.join(tmp, 'srv-data');
      const srvChild = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          COMEDY_DATA: srvData,
          COMEDY_PORT: String(port),
          COMEDY_CODETOOLS_AUTO: '0',
          COMEDY_LSP_AUTO: '0',
          COMEDY_NO_OLLAMA_START: '1',
          COMEDY_NO_REVEAL: '1',
          COMEDY_PLAIN_KEYS: '1',
          COMEDY_NO_LISTEN: '',
        },
      });
      try {
        const base = `http://127.0.0.1:${port}`;
        const H = { 'x-comedy': '1', 'content-type': 'application/json' };
        let up = false;
        for (const end = Date.now() + 20000; Date.now() < end;) {
          try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) { up = true; break; } } catch { /* wait */ }
          await new Promise((r) => setTimeout(r, 120));
        }
        assert.equal(up, true, 'server started on throwaway COMEDY_DATA');

        const st = await (await fetch(`${base}/api/sandbox/status`, { headers: H })).json();
        assert.equal(st.platform, 'win32');
        assert.equal(st.kind, 'user-helper');
        assert.equal(typeof st.ready, 'boolean');
        assert.equal(typeof st.network, 'boolean');
        assert.equal(typeof st.firewallRule, 'boolean');
        assert.equal(typeof st.hasNetUser, 'boolean');
        assert.equal(typeof st.needsUpgrade, 'boolean');
        assert.equal(typeof st.helperReady, 'boolean');
        assert.equal(typeof st.trackedGrants, 'number');

        const cl = await (await fetch(`${base}/api/sandbox/cleanup`, { method: 'POST', headers: H, body: '{"all":true}' })).json();
        assert.equal(cl.ok, true);
      } finally {
        srvChild.kill();
      }
    });
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('live credentialed sandbox isolation test (opt-in via COMEDY_SANDBOX_LIVE_DATA)', {
  skip: (!IS_WIN && 'Windows-only') || (!process.env.COMEDY_SANDBOX_LIVE_DATA && 'set COMEDY_SANDBOX_LIVE_DATA=<dir> to run credentialed ComedySandbox isolation test'),
}, async () => {
  const liveData = process.env.COMEDY_SANDBOX_LIVE_DATA;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sbx-live-'));
  const proj = path.join(tmp, 'proj');
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, '.env'), 'SECRET=topsecret\n');
  const port = await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
  const srvChild = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      COMEDY_DATA: liveData,
      COMEDY_PORT: String(port),
      COMEDY_CODETOOLS_AUTO: '0',
      COMEDY_LSP_AUTO: '0',
      COMEDY_NO_OLLAMA_START: '1',
      COMEDY_NO_REVEAL: '1',
      COMEDY_NO_LISTEN: '',
    },
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    for (const end = Date.now() + 20000; Date.now() < end;) {
      try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 120));
    }
    const r = await (await fetch(`${base}/api/sandbox/test`, { method: 'POST', headers: H, body: JSON.stringify({ workspace: proj }) })).json();
    assert.equal(r.checks?.home?.ok, true, `home read blocked: ${r.output}`);
    assert.equal(r.checks?.protectedFile?.ok, true, `.env read blocked: ${r.output}`);
    assert.equal(r.checks?.network?.ok, true, `example.com blocked at OS layer: ${r.output}`);
    assert.equal(r.checks?.aclClean?.ok, true, `ACLs clean after test: ${JSON.stringify(r.checks?.aclClean)}`);
    assert.equal(r.ok, true);
  } finally {
    srvChild.kill();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});
