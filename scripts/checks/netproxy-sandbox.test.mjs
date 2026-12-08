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
import {
  prepareFolder,
  revokeFolder,
  cleanupSandboxGrants,
  listGrants,
  verifyFolderAclClean,
  icaclsPrincipal,
  parseFirewallRuleString,
  sandboxStatus,
  SANDBOX_USER,
  SANDBOX_NET_USER,
  SANDBOX_FW_RULE,
  SANDBOX_CRED_ENV,
  SANDBOX_SCRIPTS,
  wrapCommand,
} from '../../lib/sandbox.js';
import { runDoctor } from '../../lib/desktoptools.js';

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

  // Legacy v1 grants.json entries (no principal field) default to SANDBOX_USER and clean up cleanly
  calls.length = 0;
  fs.mkdirSync(path.join(dataDir, 'sandbox'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'sandbox', 'grants.json'), JSON.stringify({
    version: 1,
    grants: [{ root: projA, deniedFiles: [path.join(projA, '.env')], pid: 0, grantedAt: 1, lastUsedAt: 1 }],
  }));
  const migrated = listGrants(dataDir);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].principal, SANDBOX_USER);
  const v1Clean = cleanupSandboxGrants(dataDir, { exec: mockExec, onlyDead: true, currentPid: 33333, platform: 'win32' });
  assert.deepEqual(v1Clean.cleaned, [path.resolve(projA)]);
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA, '.env') && c[2] === '/remove' && c[3] === SANDBOX_USER));
  assert.ok(calls.some((c) => c[0] === 'icacls' && c[1] === path.resolve(projA) && c[2] === '/remove' && c[3] === SANDBOX_USER));

  // Multiple principals on the same folder (e.g. ComedySandbox, ComedySandboxNet, and SID S-1-15-2-...) are tracked & cleaned independently
  calls.length = 0;
  const sidPrinc = 'S-1-15-2-111-222-333-444';
  assert.equal(icaclsPrincipal(sidPrinc), `*${sidPrinc}`);
  assert.equal(icaclsPrincipal(`*${sidPrinc}`), `*${sidPrinc}`);
  assert.equal(icaclsPrincipal(SANDBOX_NET_USER), SANDBOX_NET_USER);

  prepareFolder(dataDir, projA, undefined, { exec: mockExec, pid: 44444, principal: SANDBOX_USER });
  prepareFolder(dataDir, projA, undefined, { exec: mockExec, pid: 44444, principal: SANDBOX_NET_USER });
  prepareFolder(dataDir, projA, undefined, { exec: mockExec, pid: 44444, principal: sidPrinc });
  assert.equal(listGrants(dataDir).length, 3);
  assert.ok(calls.some((c) => c[2] === '/grant' && c[3] === `${SANDBOX_NET_USER}:(OI)(CI)M`));
  assert.ok(calls.some((c) => c[2] === '/grant' && c[3] === `*${sidPrinc}:(OI)(CI)M`));
  assert.ok(calls.some((c) => c[2] === '/deny' && c[3] === `*${sidPrinc}:(R,W,D)`));

  // Revoking one principal leaves the other two intact
  calls.length = 0;
  const revOne = revokeFolder(dataDir, projA, { exec: mockExec, principal: sidPrinc });
  assert.equal(revOne.removed, true);
  assert.deepEqual(revOne.principals, [sidPrinc]);
  assert.ok(calls.some((c) => c[2] === '/remove' && c[3] === `*${sidPrinc}`));
  assert.equal(listGrants(dataDir).length, 2);

  // Revoking without principal removes all remaining principals on that folder
  calls.length = 0;
  const revAll = revokeFolder(dataDir, projA, { exec: mockExec });
  assert.equal(revAll.removed, true);
  assert.equal(revAll.principals.length, 2);
  assert.ok(calls.some((c) => c[2] === '/remove' && c[3] === SANDBOX_USER));
  assert.ok(calls.some((c) => c[2] === '/remove' && c[3] === SANDBOX_NET_USER));
  assert.equal(listGrants(dataDir).length, 0);

  // verifyFolderAclClean catches leftover ComedySandbox, ComedySandboxNet, or S-1-15-2- entries
  const dirtyCheck = verifyFolderAclClean(projA, {
    exec: () => `${projA} DESKTOP\\${SANDBOX_USER}:(OI)(CI)(M)\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`,
  });
  assert.equal(dirtyCheck.clean, false);
  assert.equal(dirtyCheck.findings.length, 1);

  const dirtySidCheck = verifyFolderAclClean(projA, {
    exec: () => `${projA} S-1-15-2-123-456:(OI)(CI)(M)\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`,
  });
  assert.equal(dirtySidCheck.clean, false);

  const cleanCheck = verifyFolderAclClean(projA, {
    exec: () => `${projA} NT AUTHORITY\\SYSTEM:(I)(OI)(CI)(F)\r\nDESKTOP\\USER:(I)(OI)(CI)(F)\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`,
  });
  assert.equal(cleanCheck.clean, true);
  assert.deepEqual(cleanCheck.findings, []);

  // wrapCommand uses native helper args + base64 credential env (never exposes password on argv or steals stdin)
  if (process.platform === 'win32') {
    const wrapped = wrapCommand({
      data: dataDir,
      root: projA,
      cwd: projA,
      cmd: 'cmd.exe',
      args: ['/c', 'echo', 'hi'],
      user: SANDBOX_USER,
      password: 'dummy-secret-password',
      helper: 'C:\\bin\\comedy-sandbox-test.exe',
      env: { HTTP_PROXY: 'http://127.0.0.1:9999' },
      exec: mockExec,
    });
    assert.equal(wrapped.osSandbox, true);
    assert.equal(wrapped.cmd, 'C:\\bin\\comedy-sandbox-test.exe');
    assert.equal(wrapped.input, undefined, 'native helper leaves stdin free for the child');
    assert.ok(!wrapped.args.join(' ').includes('dummy-secret-password'), 'password must never appear in argv');
    assert.ok(wrapped.args.includes('--env') && wrapped.args.includes('HTTP_PROXY=http://127.0.0.1:9999'));
    assert.equal(wrapped.env.HTTP_PROXY, 'http://127.0.0.1:9999');
    const cred = JSON.parse(Buffer.from(wrapped.env[SANDBOX_CRED_ENV], 'base64').toString('utf8'));
    assert.equal(cred.user, SANDBOX_USER);
    assert.equal(cred.password, 'dummy-secret-password');

    // .cmd/.bat targets are wrapped with cmd.exe /d /s /c for CreateProcessWithLogonW
    const batWrapped = wrapCommand({
      data: dataDir,
      root: projA,
      cwd: projA,
      cmd: 'C:\\proj\\node_modules\\.bin\\prettier.cmd',
      args: ['--write', 'a.js'],
      user: SANDBOX_NET_USER,
      password: 'dummy',
      helper: 'C:\\bin\\comedy-sandbox-test.exe',
      exec: mockExec,
    });
    const sepIdx = batWrapped.args.indexOf('--');
    assert.match(batWrapped.args[sepIdx + 1], /cmd\.exe$/i);
    assert.equal(batWrapped.principal, SANDBOX_NET_USER);

    assert.match(wrapCommand({ data: dataDir, root: projA, cwd: projA, cmd: 'x', args: [], password: 'p', helper: '' }).error, /helper/i);
    cleanupSandboxGrants(dataDir, { exec: mockExec, forceAll: true, platform: 'win32' });
  }
});

test('sandboxStatus, firewall rule parser, install/uninstall scripts, and doctor row', async () => {
  // Firewall rule parser
  const validRule = '    ComedyHarness-Sandbox-BlockOutbound    REG_SZ    v2.33|Action=Block|Active=TRUE|Dir=Out|Profile=Domain|Profile=Private|Profile=Public|LUAuth=O:LSD:(A;;CC;;;S-1-5-21-1-2-3-1003)|Name=Comedy|';
  const parsedOk = parseFirewallRuleString(validRule);
  assert.equal(parsedOk.installed, true);
  assert.equal(parsedOk.active, true);
  assert.equal(parsedOk.owner, 'S-1-5-21-1-2-3-1003');

  // LUOwn only says who owns a rule; a rule keyed that way would not block the sandbox user's traffic.
  assert.equal(parseFirewallRuleString('v2.33|Action=Block|Active=TRUE|Dir=Out|LUOwn=S-1-5-21-1-2-3-1003|').active, false);
  assert.equal(parseFirewallRuleString('v2.33|Action=Allow|Active=TRUE|Dir=Out|LUAuth=O:LSD:(A;;CC;;;S-1-5-21-1-2-3-1003)|').active, false);
  assert.equal(parseFirewallRuleString('v2.33|Action=Block|Active=FALSE|Dir=Out|LUAuth=O:LSD:(A;;CC;;;S-1-5-21-1-2-3-1003)|').active, false);
  assert.equal(parseFirewallRuleString('v2.33|Action=Block|Active=TRUE|Dir=In|LUAuth=O:LSD:(A;;CC;;;S-1-5-21-1-2-3-1003)|').active, false);
  assert.equal(parseFirewallRuleString('v2.33|Action=Block|Active=TRUE|Dir=Out|').active, false);

  // Install/uninstall scripts cover both users and the Windows Firewall rule
  assert.match(SANDBOX_SCRIPTS.install, new RegExp(SANDBOX_USER));
  assert.match(SANDBOX_SCRIPTS.install, new RegExp(SANDBOX_NET_USER));
  assert.match(SANDBOX_SCRIPTS.install, new RegExp(SANDBOX_FW_RULE));
  assert.match(SANDBOX_SCRIPTS.install, /New-NetFirewallRule[\s\S]*-Direction Outbound[\s\S]*-Action Block[\s\S]*-LocalUser "D:\(A;;CC;;;\$\(\$off\.sid\)\)"/);
  assert.doesNotMatch(SANDBOX_SCRIPTS.install, /-Owner\b/);
  assert.match(SANDBOX_SCRIPTS.uninstall, new RegExp(SANDBOX_FW_RULE));
  assert.match(SANDBOX_SCRIPTS.uninstall, new RegExp(SANDBOX_NET_USER));

  // sandboxStatus states with injected probes (zero real OS calls)
  const sbDir = path.join(tmp, 'status-data');
  fs.mkdirSync(path.join(sbDir, 'sandbox'), { recursive: true });

  // 1. Not installed
  const sNone = sandboxStatus(sbDir, {
    platform: 'win32',
    userExists: () => false,
    hasCsc: () => true,
    helperBuilt: () => false,
  });
  assert.equal(sNone.kind, 'user-helper');
  assert.equal(sNone.ready, false);
  assert.equal(sNone.network, false);
  assert.equal(sNone.needsUpgrade, false);

  // 2. Legacy v1 install (ComedySandbox exists with password, no firewall rule, no ComedySandboxNet)
  fs.writeFileSync(path.join(sbDir, 'sandbox', 'sandbox.json'), JSON.stringify({ user: SANDBOX_USER, password: 'dpapi:abc' }));
  const sLegacy = sandboxStatus(sbDir, {
    platform: 'win32',
    userExists: (u) => u === SANDBOX_USER,
    checkFirewallRule: () => ({ installed: false, active: false, owner: '' }),
    checkFirewallEnabled: () => true,
    hasCsc: () => true,
    helperBuilt: () => false,
  });
  assert.equal(sLegacy.ready, true);
  assert.equal(sLegacy.network, false);
  assert.equal(sLegacy.hasNetUser, false);
  assert.equal(sLegacy.needsUpgrade, true);

  // 3. Full v2 install (both users + active firewall rule + firewall enabled)
  fs.writeFileSync(path.join(sbDir, 'sandbox', 'sandbox.json'), JSON.stringify({
    version: 2,
    user: SANDBOX_USER,
    password: 'dpapi:off',
    sid: 'S-1-5-21-1-2-3-1003',
    netUser: SANDBOX_NET_USER,
    netPassword: 'dpapi:on',
    netSid: 'S-1-5-21-1-2-3-1004',
    firewallRule: SANDBOX_FW_RULE,
  }));
  const sFull = sandboxStatus(sbDir, {
    platform: 'win32',
    userExists: (u) => u === SANDBOX_USER || u === SANDBOX_NET_USER,
    checkFirewallRule: () => ({ installed: true, active: true, owner: 'S-1-5-21-1-2-3-1003' }),
    checkFirewallEnabled: () => true,
    hasCsc: () => true,
    helperBuilt: () => true,
  });
  assert.equal(sFull.ready, true);
  assert.equal(sFull.network, true);
  assert.equal(sFull.firewallRule, true);
  assert.equal(sFull.firewallEnabled, true);
  assert.equal(sFull.hasNetUser, true);
  assert.equal(sFull.needsUpgrade, false);
  assert.equal(sFull.helperBuilt, true);

  // 4. Firewall rule exists, but Windows Firewall disabled -> network: false
  const sFwOff = sandboxStatus(sbDir, {
    platform: 'win32',
    userExists: () => true,
    checkFirewallRule: () => ({ installed: true, active: true, owner: 'S-1-5-21-1-2-3-1003' }),
    checkFirewallEnabled: () => false,
    hasCsc: () => true,
    helperBuilt: () => true,
  });
  assert.equal(sFwOff.ready, true);
  assert.equal(sFwOff.firewallRule, true);
  assert.equal(sFwOff.firewallEnabled, false);
  assert.equal(sFwOff.network, false);

  // 5. Missing csc.exe and no built helper -> ready: false
  const sNoCsc = sandboxStatus(sbDir, {
    platform: 'win32',
    userExists: () => true,
    checkFirewallRule: () => ({ installed: true, active: true, owner: 'S-1-5-21-1-2-3-1003' }),
    checkFirewallEnabled: () => true,
    hasCsc: () => false,
    helperBuilt: () => false,
  });
  assert.equal(sNoCsc.ready, false);
  assert.equal(sNoCsc.helperReady, false);

  // Doctor row reflects ready+network and needsUpgrade accurately
  const docOk = await runDoctor({ sandboxStatus: sFull, ollamaUrl: 'http://127.0.0.1:1' });
  const rowOk = docOk.checks.find((c) => c.id === 'sandbox');
  assert.equal(rowOk.status, 'ok');
  assert.match(rowOk.detail, /OS firewall network block active/);

  const docUp = await runDoctor({ sandboxStatus: sLegacy, ollamaUrl: 'http://127.0.0.1:1' });
  const rowUp = docUp.checks.find((c) => c.id === 'sandbox');
  assert.equal(rowUp.status, 'warn');
  assert.match(rowUp.detail, /not set up yet/);
  assert.match(rowUp.fix, /comedy sandbox install/);
});
