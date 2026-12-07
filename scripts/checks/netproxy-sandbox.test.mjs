// Tests for Step 37: loopback HTTP/HTTPS CONNECT proxy (lib/netproxy.js) enforcing Internet policies
// (Off / Allowlist / On), and Windows sandbox ACL grant tracking & cleanup (lib/sandbox.js) with mocked icacls.
// Never invokes real icacls or real external network hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createNetProxy, createNetProxyPool, isHostAllowed, proxyEnv, NETPROXY_LIMITATION_NOTE } from '../../lib/netproxy.js';
import { prepareFolder, revokeFolder, cleanupSandboxGrants, listGrants, SANDBOX_USER, wrapCommand } from '../../lib/sandbox.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-netproxy-sandbox-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function rawHttpThroughProxy(proxyPort, reqText) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(proxyPort, '127.0.0.1');
    let data = '';
    sock.setTimeout(5000);
    sock.on('connect', () => sock.write(reqText));
    sock.on('data', (d) => {
      data += d.toString('utf8');
      if (data.includes('\r\n\r\n') && /^HTTP\/1\.1 (200 Connection|403|400|502)/.test(data)) {
        sock.end();
      }
    });
    sock.on('end', () => resolve(data));
    sock.on('error', reject);
    sock.on('timeout', () => { sock.destroy(); resolve(data); });
  });
}

test('netproxy policy decisions: Off, Allowlist, On, cloud metadata, and self-server protection', () => {
  assert.equal(isHostAllowed('example.com', { mode: 'off' }).allowed, false);
  assert.equal(isHostAllowed('127.0.0.1', { mode: 'off' }).allowed, false);
  assert.equal(isHostAllowed('api.github.com', { mode: 'allowlist', allowlist: ['github.com'] }).allowed, true);
  assert.equal(isHostAllowed('github.com', { mode: 'allowlist', allowlist: ['*.github.com'] }).allowed, true);
  assert.equal(isHostAllowed('notgithub.com', { mode: 'allowlist', allowlist: ['github.com'] }).allowed, false);
  assert.equal(isHostAllowed('example.com', { mode: 'on' }).allowed, true);
  assert.equal(isHostAllowed('169.254.169.254', { mode: 'on' }).allowed, false, 'cloud metadata always blocked');
  assert.equal(isHostAllowed('127.0.0.1', { mode: 'on', port: 7777, selfPort: 7777 }).allowed, false, 'Comedy Harness itself always blocked');
  assert.match(NETPROXY_LIMITATION_NOTE, /ignore proxy/i);

  const envOff = proxyEnv('http://127.0.0.1:12345', { mode: 'off' });
  assert.equal(envOff.HTTP_PROXY, 'http://127.0.0.1:12345');
  assert.equal(envOff.HTTPS_PROXY, 'http://127.0.0.1:12345');
  assert.equal(envOff.ALL_PROXY, 'http://127.0.0.1:12345');
  assert.equal(envOff.NO_PROXY, '');
  const envAllow = proxyEnv('http://127.0.0.1:12345', { mode: 'allowlist', allowlist: ['127.0.0.1', 'github.com'] });
  assert.equal(envAllow.NO_PROXY, '127.0.0.1');
});

test('loopback proxy enforces HTTP forward and HTTPS CONNECT for Off, Allowlist, and On against a local mock target', async () => {
  // Local mock upstream HTTP server
  const target = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`upstream-ok:${req.url}`);
  });
  await new Promise((r) => target.listen(0, '127.0.0.1', r));
  const targetPort = target.address().port;

  const decisions = [];
  const proxy = createNetProxy({ mode: 'off', allowlist: [], onDecision: (d) => decisions.push(d) });
  await proxy.start();

  try {
    // 1. Mode = Off: both HTTP forward and HTTPS CONNECT are rejected with 403
    const httpOff = await rawHttpThroughProxy(
      proxy.port,
      `GET http://127.0.0.1:${targetPort}/hello HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\nConnection: close\r\n\r\n`,
    );
    assert.match(httpOff, /^HTTP\/1\.1 403 Forbidden/);
    assert.match(httpOff, /X-Comedy-Proxy: blocked/i);

    const connectOff = await rawHttpThroughProxy(
      proxy.port,
      `CONNECT 127.0.0.1:${targetPort} HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\n\r\n`,
    );
    assert.match(connectOff, /^HTTP\/1\.1 403 Forbidden/);

    // 2. Mode = Allowlist: disallowed host blocked, allowlisted host forwarded & tunneled
    proxy.setPolicy({ mode: 'allowlist', allowlist: ['github.com'] });
    const httpBlocked = await rawHttpThroughProxy(
      proxy.port,
      `GET http://127.0.0.1:${targetPort}/nope HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\nConnection: close\r\n\r\n`,
    );
    assert.match(httpBlocked, /^HTTP\/1\.1 403 Forbidden/);

    proxy.setPolicy({ mode: 'allowlist', allowlist: ['127.0.0.1'] });
    const httpOk = await rawHttpThroughProxy(
      proxy.port,
      `GET http://127.0.0.1:${targetPort}/allowed HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\nConnection: close\r\n\r\n`,
    );
    assert.match(httpOk, /^HTTP\/1\.1 200 OK/);
    assert.match(httpOk, /upstream-ok:\/allowed/);

    // Tunnel through CONNECT to the local mock server and send an HTTP request inside the tunnel
    const tunneled = await new Promise((resolve, reject) => {
      const sock = net.connect(proxy.port, '127.0.0.1');
      let stage = 0;
      let buf = '';
      sock.setTimeout(5000);
      sock.on('connect', () => sock.write(`CONNECT 127.0.0.1:${targetPort} HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\n\r\n`));
      sock.on('data', (d) => {
        buf += d.toString('utf8');
        if (stage === 0 && buf.includes('\r\n\r\n')) {
          stage = 1;
          assert.match(buf, /^HTTP\/1\.1 200 Connection Established/);
          buf = '';
          sock.write(`GET /via-connect HTTP/1.1\r\nHost: 127.0.0.1:${targetPort}\r\nConnection: close\r\n\r\n`);
        }
      });
      sock.on('end', () => resolve(buf));
      sock.on('error', reject);
    });
    assert.match(tunneled, /upstream-ok:\/via-connect/);

    // 3. Proxy pool reuses per policy and cleans up cleanly
    const pool = createNetProxyPool({ selfPort: 7777 });
    const e1 = await pool.envFor({ mode: 'off' });
    const e2 = await pool.envFor({ mode: 'off' });
    assert.equal(e1.HTTP_PROXY, e2.HTTP_PROXY, 'pool reuses same proxy for same policy');
    assert.deepEqual(await pool.envFor({ mode: 'on' }), {}, 'mode on needs no proxy env');
    await pool.stopAll();
    assert.ok(decisions.length >= 4);
  } finally {
    await proxy.close();
    await new Promise((r) => target.close(r));
  }
});

test('sandbox ACL grant tracking & cleanup (mocked icacls — never touches real folders)', () => {
  const dataDir = path.join(tmp, 'sbdata');
  const projA = path.join(tmp, 'proj-a');
  const projB = path.join(tmp, 'proj-b');
  fs.mkdirSync(projA, { recursive: true });
  fs.mkdirSync(projB, { recursive: true });
  fs.writeFileSync(path.join(projA, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(projB, 'credentials.json'), '{}');

  const calls = [];
  const mockExec = (bin, args) => {
    calls.push([bin, ...args]);
    return '';
  };

  // prepareFolder grants projA and denies .env; calling a second time does not re-grant folder ACL
  const denied1 = prepareFolder(dataDir, projA, undefined, { exec: mockExec, pid: 11111 });
  assert.equal(denied1.length, 1);
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA) && c[2] === '/grant' && c[3] === `${SANDBOX_USER}:(OI)(CI)M`));
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA, '.env') && c[2] === '/deny'));

  const beforeSecond = calls.length;
  prepareFolder(dataDir, projA, undefined, { exec: mockExec, pid: 11111 });
  assert.ok(!calls.slice(beforeSecond).some((c) => c[2] === '/grant'), 'folder grant is recorded once');

  // Second folder tracked under a different PID
  prepareFolder(dataDir, projB, undefined, { exec: mockExec, pid: 22222 });
  assert.equal(listGrants(dataDir).length, 2);

  // On next start (onlyDead: true): cleans grants from dead PID 11111, keeps live PID 22222
  calls.length = 0;
  const startClean = cleanupSandboxGrants(dataDir, {
    exec: mockExec,
    onlyDead: true,
    currentPid: 33333,
    isPidAlive: (pid) => pid === 22222,
    platform: 'win32',
  });
  assert.deepEqual(startClean.cleaned, [path.resolve(projA)]);
  assert.deepEqual(startClean.kept, [path.resolve(projB)]);
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA, '.env') && c[2] === '/remove' && c[3] === SANDBOX_USER));
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA) && c[2] === '/remove' && c[3] === SANDBOX_USER));
  assert.equal(listGrants(dataDir).length, 1);

  // Explicit revokeFolder removes projB and deletes grants.json when empty
  calls.length = 0;
  const rev = revokeFolder(dataDir, projB, { exec: mockExec });
  assert.equal(rev.removed, true);
  assert.equal(listGrants(dataDir).length, 0);
  assert.equal(fs.existsSync(path.join(dataDir, 'sandbox', 'grants.json')), false);

  // Legacy granted.json from older builds is migrated and cleaned up too
  fs.mkdirSync(path.join(dataDir, 'sandbox'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'sandbox', 'granted.json'), JSON.stringify([projA]));
  const legacyClean = cleanupSandboxGrants(dataDir, { exec: mockExec, onlyDead: true, currentPid: 33333, platform: 'win32' });
  assert.deepEqual(legacyClean.cleaned, [path.resolve(projA)]);
  assert.equal(fs.existsSync(path.join(dataDir, 'sandbox', 'granted.json')), false);

  // wrapCommand passes optional proxy env through stdin payload on Windows without running real icacls
  if (process.platform === 'win32') {
    const wrapped = wrapCommand({
      data: dataDir,
      root: projA,
      cwd: projA,
      cmd: 'cmd.exe',
      args: ['/c', 'echo', 'hi'],
      password: 'dummy',
      runner: 'runner.ps1',
      env: { HTTP_PROXY: 'http://127.0.0.1:9999' },
      exec: mockExec,
    });
    assert.equal(wrapped.osSandbox, true);
    const parsedInput = JSON.parse(wrapped.input.trim());
    assert.deepEqual(parsedInput.env, { HTTP_PROXY: 'http://127.0.0.1:9999' });
    cleanupSandboxGrants(dataDir, { exec: mockExec, forceAll: true, platform: 'win32' });
  }
});
