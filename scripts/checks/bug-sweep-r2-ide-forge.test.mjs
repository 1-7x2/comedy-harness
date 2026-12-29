// Regression tests for Bug Sweep Round 2 — Groups 1 & 2 (ACP, IDE detection, reopen, forge, GitHub, gitflow, ghlogin, prwatch, ship).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { createAcpAgent, promptParts } from '../../lib/acp.js';
import { detectIdes } from '../../lib/ideconnect.js';
import { renderUnixApplySh, renderUnixSourceUpdateSh } from '../../lib/reopen.js';
import { createGiteaForge, renderCiWorkflow } from '../../lib/forge.js';
import { createGitHub } from '../../lib/github.js';
import { gitCommandActs } from '../../lib/gitflow.js';
import { startGhLogin, stopGhLogin } from '../../lib/ghlogin.js';
import { createPrWatcher } from '../../lib/prwatch.js';
import { writeShipFiles } from '../../lib/ship.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-bs2-g12-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test('acp: restarted child exiting before init rejects session/prompt instead of hanging', async () => {
  const msgs = [];
  let n = 0;
  const fakeSpawn = () => {
    n++;
    const ch = new EventEmitter();
    ch.stdin = new PassThrough();
    ch.stdout = new PassThrough();
    ch.stderr = new PassThrough();
    ch.kill = () => {};
    if (n === 1) {
      setTimeout(() => {
        ch.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess_restart1', model: 'ollama:test' })}\n`);
        setTimeout(() => ch.emit('exit', 0), 15);
      }, 10);
    } else {
      setTimeout(() => ch.emit('exit', 1), 15);
    }
    return ch;
  };
  const agent = createAcpAgent({ send: (m) => msgs.push(m), cliPath: 'fake', spawnImpl: fakeSpawn, listModels: async () => ({ models: [] }), initTimeout: 2000, catalogWait: 20 });
  try {
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } }));
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: tmp } }));
    await new Promise((r) => setTimeout(r, 60));
    const done = await Promise.race([
      agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId: 'sess_restart1', prompt: [{ type: 'text', text: 'hi' }] } })).then(() => 'settled'),
      new Promise((r) => setTimeout(() => r('HUNG'), 500)),
    ]);
    assert.equal(done, 'settled');
    const reply = msgs.find((m) => m.id === 3);
    assert.ok(reply?.error, 'expected JSON-RPC error when restarted child crashes before init');
  } finally {
    agent.close();
  }
});

test('acp: session/cancel during untrusted IDE MCP server approval settles prompt cleanly and keeps unasked servers', async () => {
  const msgs = [];
  const fakeSpawn = () => {
    const ch = new EventEmitter();
    ch.stdin = new PassThrough();
    ch.stdout = new PassThrough();
    ch.stderr = new PassThrough();
    ch.kill = () => {};
    setTimeout(() => ch.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess_mcp_cancel', model: 'ollama:test' })}\n`), 10);
    return ch;
  };
  const agent = createAcpAgent({ send: (m) => msgs.push(m), cliPath: 'fake', spawnImpl: fakeSpawn, listModels: async () => ({ models: [] }), initTimeout: 2000, catalogWait: 20 });
  try {
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } }));
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: tmp, mcpServers: [{ name: 'ext', command: 'echo', args: ['hi'] }] } }));
    const p = agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId: 'sess_mcp_cancel', prompt: [{ type: 'text', text: 'hi' }] } }));
    await new Promise((r) => setTimeout(r, 30));
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 'sess_mcp_cancel' } }));
    const done = await Promise.race([p.then(() => 'settled'), new Promise((r) => setTimeout(() => r('HUNG'), 500))]);
    assert.equal(done, 'settled');
    const reply = msgs.find((m) => m.id === 3);
    assert.equal(reply?.result?.stopReason, 'cancelled');
  } finally {
    agent.close();
  }
});

test('acp: child exiting during MCP approval does not send a second JSON-RPC response', async () => {
  const msgs = [];
  let child;
  const fakeSpawn = () => {
    child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    setTimeout(() => child.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess_mcp_die', model: 'ollama:test' })}\n`), 10);
    return child;
  };
  const agent = createAcpAgent({ send: (m) => msgs.push(m), cliPath: 'fake', spawnImpl: fakeSpawn, listModels: async () => ({ models: [] }), initTimeout: 2000, catalogWait: 20 });
  try {
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } }));
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: tmp, mcpServers: [{ name: 'ext', command: 'echo', args: ['hi'] }] } }));
    const p = agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId: 'sess_mcp_die', prompt: [{ type: 'text', text: 'hi' }] } }));
    await new Promise((r) => setTimeout(r, 30));
    const permReq = msgs.find((m) => m.method === 'session/request_permission');
    child.emit('exit', 1);
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: permReq.id, result: { outcome: { outcome: 'selected', optionId: 'allow-once' } } }));
    await p;
    assert.equal(msgs.filter((m) => m.id === 3).length, 1);
  } finally {
    agent.close();
  }
});

test('acp: session/list handles ISO and invalid timestamps without mis-sorting or dropping chats, and uriPath keeps UNC host', async () => {
  const dataDir = path.join(tmp, 'acp-list-data');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'sessions', 'older_iso.json'), JSON.stringify({ id: 'older_iso', workspace: tmp, title: 'Older', updated: '2025-01-01T00:00:00.000Z', messages: [] }));
  fs.writeFileSync(path.join(dataDir, 'sessions', 'newer_num.json'), JSON.stringify({ id: 'newer_num', workspace: tmp, title: 'Newer', updated: Date.parse('2026-12-28T00:00:00.000Z'), messages: [] }));
  fs.writeFileSync(path.join(dataDir, 'sessions', 'bad_ts123.json'), JSON.stringify({ id: 'bad_ts123', workspace: tmp, title: 'Bad TS', updated: 'not-a-date', messages: [] }));
  const msgs = [];
  const agent = createAcpAgent({ send: (m) => msgs.push(m), cliPath: 'fake', dataDir, listModels: async () => ({ models: [] }) });
  try {
    await agent.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/list', params: {} }));
    const list = msgs.find((m) => m.id === 1)?.result?.sessions || [];
    assert.deepEqual(list.map((x) => x.sessionId), ['newer_num', 'older_iso', 'bad_ts123']);
  } finally {
    agent.close();
  }
  const unc = promptParts([{ type: 'resource_link', uri: 'file://fileserver/share/caf%C3%A9.txt' }]);
  assert.ok(unc.text.includes('//fileserver/share/café.txt'), `expected UNC host preserved, got: ${unc.text}`);
});

test('ideconnect: Cursor and Linux Zed probes use 5000ms timeout rather than overriding defaultRun with 2000ms', async () => {
  const home = path.join(tmp, 'ide-home');
  const appData = path.join(home, 'AppData', 'Roaming');
  fs.mkdirSync(path.join(appData, 'Cursor', 'User'), { recursive: true });
  const timeouts = [];
  await detectIdes({
    platform: 'win32',
    home,
    env: { USERPROFILE: home, APPDATA: appData, LOCALAPPDATA: path.join(home, 'AppData', 'Local'), PATH: '' },
    probe: true,
    run: async (_cmd, _args, opts) => { timeouts.push(opts?.timeout); return { code: 0, stdout: '1.0.0' }; },
  });
  assert.ok(timeouts.length > 0 && timeouts.every((t) => t === undefined || t >= 5000), `expected >= 5000ms timeout, got: ${JSON.stringify(timeouts)}`);
});

test('reopen: linux-tar install.sh removes verified tarball and source update unsets update env before relaunch', () => {
  const sh = renderUnixApplySh({ platform: 'linux', verifiedFile: '/tmp/release.tar.gz', installDir: '/home/u/.local/opt/comedy-harness', assetKind: 'linux-tar' });
  const installBranch = sh.slice(sh.indexOf('*/opt/comedy-harness)'), sh.indexOf('elif [ "$ASSET_KIND" = "mac-dmg" ]'));
  assert.match(installBranch, /VERIFIED_FILE/, 'linux-tar install.sh path should clean up VERIFIED_FILE');

  const srcSh = renderUnixSourceUpdateSh({ platform: 'linux', sourceDir: '/tmp/src', tag: 'v1.0.70', commit: 'a'.repeat(40) });
  const afterExport = srcSh.slice(srcSh.indexOf('export CH_UPDATE_COMMIT'));
  assert.match(afterExport, /unset CH_UPDATE_TAG CH_UPDATE_COMMIT/, 'source update should unset CH_UPDATE_* before reopening app');
});

test('forge: renderCiWorkflow checks commenter association when comment exists rather than falling back via OR to issue author', () => {
  const yml = renderCiWorkflow();
  assert.equal(yml.includes("github.event.comment.author_association == 'OWNER' || github.event.issue.author_association == 'OWNER'"), false);
  assert.match(yml, /\(github\.event\.comment\.author_association \|\| github\.event\.issue\.author_association\) == 'OWNER'/);
});

test('github and gitea: forBranch finds PR beyond first 30, deleteBranch keeps slashes in ref, and list("merged") returns merged PRs', async () => {
  const prs200 = Array.from({ length: 200 }, (_, i) => ({
    number: 200 - i,
    title: `PR ${200 - i}`,
    state: i === 195 ? 'open' : 'closed',
    merged: i === 10,
    merged_at: i === 10 ? '2026-12-28T00:00:00Z' : null,
    head: { ref: `feat/branch-${200 - i}`, sha: `sha${200 - i}` },
    base: { ref: 'main' },
    user: { login: 'dev' },
    updated_at: '2026-12-28T00:00:00Z',
    html_url: `https://example/pulls/${200 - i}`,
    labels: [],
  }));

  // GitHub via fetch stub
  const origFetch = globalThis.fetch;
  const ghCalls = [];
  globalThis.fetch = async (url, init) => {
    ghCalls.push(`${init?.method || 'GET'} ${url}`);
    const u = new URL(url);
    if (u.pathname.endsWith('/pulls')) {
      const head = u.searchParams.get('head');
      const st = u.searchParams.get('state') || 'open';
      let list = prs200;
      if (st === 'open') list = list.filter((p) => p.state === 'open');
      else if (st === 'closed') list = list.filter((p) => p.state === 'closed');
      if (head) list = list.filter((p) => `o:${p.head.ref}` === head);
      return new Response(JSON.stringify(list.slice(0, 30)), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.pathname.endsWith('/pulls/5')) return new Response(JSON.stringify(prs200.find((p) => p.number === 5)), { status: 200 });
    if (u.pathname.endsWith('/pulls/5/merge')) return new Response(JSON.stringify({ merged: true, sha: 'abc' }), { status: 200 });
    if (u.pathname.includes('/git/refs/heads/')) return new Response('', { status: u.pathname.includes('%2F') ? 404 : 204 });
    return new Response(JSON.stringify({ check_runs: [], statuses: [] }), { status: 200 });
  };
  try {
    const gh = createGitHub(async () => 'tok', { useCli: () => false });
    const hit = await gh.forBranch({ owner: 'o', repo: 'r' }, 'feat/branch-5');
    assert.equal(hit?.number, 5);

    await gh.merge({ owner: 'o', repo: 'r' }, 5, { deleteBranch: true });
    assert.ok(ghCalls.includes('DELETE https://api.github.com/repos/o/r/git/refs/heads/feat/branch-5'), `expected unencoded slash in ref path, calls: ${JSON.stringify(ghCalls)}`);

    const merged = await gh.list({ owner: 'o', repo: 'r' }, 'merged');
    assert.equal(merged.length, 1);
    assert.equal(merged[0].state, 'merged');
  } finally {
    globalThis.fetch = origFetch;
  }

  // Gitea pagination beyond first 30 PRs
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    res.writeHead(200, { 'content-type': 'application/json' });
    if (u.pathname.endsWith('/pulls')) {
      const limit = Number(u.searchParams.get('limit') || 30);
      const page = Math.max(1, Number(u.searchParams.get('page') || 1));
      const start = (page - 1) * limit;
      res.end(JSON.stringify(prs200.slice(start, start + limit)));
      return;
    }
    res.end(JSON.stringify([]));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const gitea = createGiteaForge({ baseUrl: `http://127.0.0.1:${srv.address().port}`, tokenOf: async () => 'tok' });
    const hit = await gitea.forBranch({ owner: 'o', repo: 'r' }, 'feat/branch-5');
    assert.equal(hit?.number, 5);
  } finally {
    srv.close();
  }
});

test('gitflow: gitCommandActs detects git commit/push after env vars with spaces', () => {
  const pushActs = gitCommandActs('GIT_AUTHOR_NAME="Jane Doe" git push origin main');
  assert.equal(pushActs.length, 1);
  assert.equal(pushActs[0].kind, 'push');
  assert.deepEqual(pushActs[0].refs, ['main']);

  const commitActs = gitCommandActs('GIT_COMMITTER_NAME="A B" GIT_AUTHOR_NAME="C D" git commit -m "hi"');
  assert.equal(commitActs.length, 1);
  assert.equal(commitActs[0].kind, 'commit');
});

test('ghlogin: stopGhLogin while starting resolves startGhLogin immediately instead of hanging', async () => {
  const p = startGhLogin({ bin: process.execPath, pre: ['-e', 'setTimeout(() => {}, 5000)'] });
  setTimeout(() => stopGhLogin(), 30);
  const res = await Promise.race([p, new Promise((r) => setTimeout(() => r('HUNG'), 500))]);
  assert.notEqual(res, 'HUNG');
  assert.equal(res.status, 'stopped');
});

test('prwatch: unwatch while a check is in flight suppresses stale events', async () => {
  let fired = 0;
  let calls = 0;
  const gh = {
    async get() {
      calls++;
      if (calls === 1) return { number: 7, title: 'T', state: 'open', head: 'b', base: 'main', headSha: 'a1', url: '', checks: [], reviewComments: [], reviewThreads: [], mergeable: true };
      await new Promise((r) => setTimeout(r, 60));
      return { number: 7, title: 'T', state: 'merged', head: 'b', base: 'main', headSha: 'a1', url: '', checks: [], reviewComments: [], reviewThreads: [], mergeable: true };
    },
  };
  const w = createPrWatcher(gh, { intervalMs: 60000, onEvent: () => { fired++; } });
  try {
    await w.watch({ chatId: 'c1', workspace: '.', repo: { owner: 'o', repo: 'r' }, number: 7, autoArchive: true });
    const inFlight = w.checkNow('c1');
    await new Promise((r) => setTimeout(r, 15));
    w.unwatch('c1');
    await inFlight;
    assert.equal(fired, 0);
  } finally {
    w.stopAll();
  }
});

test('ship: update.bat zips cleanly in a folder whose path contains brackets and apostrophes', { skip: process.platform !== 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ch-ship-o'brien-[v2]-"));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Hi</h1>');
    await writeShipFiles(dir, { name: 'Demo App', launch: 'index.html' });
    const bat = fs.readFileSync(path.join(dir, 'update.bat'), 'latin1');
    assert.equal(bat.includes("Compress-Archive -Path '%~dp0build\\app\\*'"), false, 'must not use wildcard -Path with %~dp0');
    // Execute the exact zipping lines from update.bat in that odd folder
    fs.mkdirSync(path.join(dir, 'build', 'app'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'build', 'setup'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'build', 'app', 'index.html'), '<h1>Hi</h1>');
    const mini = path.join(dir, 'test-zip.cmd');
    const batLines = bat.split(/\r?\n/);
    const idx = batLines.findIndex((l) => l.includes('CreateFromDirectory') && l.toLowerCase().includes('powershell'));
    assert.ok(idx >= 2, 'zip command lines present in update.bat');
    const zipBlock = batLines.slice(idx - 2, idx + 1).join('\r\n');
    fs.writeFileSync(mini, `@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\nset "STAGE=%~dp0build\\setup"\r\n${zipBlock}\r\nexit /b %errorlevel%\r\n`, 'ascii');
    const r = spawnSync('cmd.exe', ['/d', '/c', '.\\test-zip.cmd'], { cwd: dir, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `stderr=${r.stderr}`);
    assert.ok(fs.existsSync(path.join(dir, 'build', 'setup', 'app.zip')), 'app.zip created');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
