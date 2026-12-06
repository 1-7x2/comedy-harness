// Checks for Step 34: Sidecars (approval gate, crash-restart backoff, ring-buffer logs),
// Inbound Webhooks (separate listener, HMAC-SHA256 verification, dispatch),
// and External Messaging Channels (adapter registry + in-memory test adapter).
// Run: node --test scripts/checks/sidecars-webhooks-channels.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSidecarManager, sidecarKeyOf } from '../../lib/sidecars.js';
import { createWebhookServer, signHmacSha256, verifyHmacSha256 } from '../../lib/webhooks.js';
import { createChannelRegistry, createMemoryChannelAdapter } from '../../lib/channels.js';
import { pluginParts } from '../../lib/plugins.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-s34-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const put = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
};

async function waitFor(fn, timeoutMs = 8000, intervalMs = 40) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for condition');
}

// ---- Sidecars
test('sidecars: nothing starts unless approved; crash-restart with exponential backoff and ring-buffer logs', async () => {
  const home = path.join(tmp, 'sc-home');
  const scDir = path.join(home, '.comedy', 'sidecars', 'flaky');
  const counterFile = path.join(scDir, 'runs.txt');

  // Script that crashes on run 1 & 2, then stays alive on run 3 printing logs.
  put(path.join(scDir, 'worker.mjs'), `
    import fs from 'node:fs';
    const f = ${JSON.stringify(counterFile)};
    const n = (fs.existsSync(f) ? Number(fs.readFileSync(f, 'utf8')) : 0) + 1;
    fs.writeFileSync(f, String(n), 'utf8');
    console.log('boot #' + n);
    if (n <= 2) {
      console.error('simulated crash #' + n);
      process.exit(1);
    }
    console.log('healthy on run #' + n);
    setInterval(() => {}, 10000);
  `);

  const manifestRaw = JSON.stringify({
    name: 'flaky',
    description: 'Crash-restart test sidecar',
    command: process.execPath,
    args: ['${SIDECAR_DIR}/worker.mjs'],
    autoStart: true,
    restart: { enabled: true, maxRestarts: 5, baseDelayMs: 40, maxDelayMs: 300, resetAfterMs: 5000 },
  }, null, 2);
  const manifestFile = put(path.join(scDir, 'sidecar.json'), manifestRaw);
  const key = sidecarKeyOf(manifestFile, manifestRaw);

  // Also test plugin sidecar discovery
  const plugDir = path.join(tmp, 'sc-plug');
  put(path.join(plugDir, '.comedy-plugin', 'plugin.json'), JSON.stringify({ name: 'pbot', version: '1.0.0' }));
  put(path.join(plugDir, 'sidecar.json'), JSON.stringify({ name: 'relay', command: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'] }));
  const parts = pluginParts(plugDir);
  assert.equal(parts.sidecars.length, 1);

  const settings = { customizations: { sidecarsTrusted: [], disabledSidecars: [] } };
  const mgr = createSidecarManager({
    home: () => home,
    getSettings: () => settings,
    getPlugins: () => [{ name: 'pbot', dir: plugDir, parts }],
    maxLogLines: 20,
  });

  try {
    const before = mgr.list();
    assert.equal(before.length, 2);
    assert.ok(before.every((s) => s.approved === false));

    // Nothing starts unless approved!
    assert.throws(() => mgr.start('flaky'), (e) => e.code === 'SIDECAR_NOT_APPROVED');
    assert.deepEqual(mgr.startApprovedAutoStart(), []);
    assert.equal(fs.existsSync(counterFile), false);

    // Approve flaky sidecar and auto-start
    settings.customizations.sidecarsTrusted.push(key);
    const started = mgr.startApprovedAutoStart();
    assert.equal(started.length, 1);
    assert.equal(started[0].name, 'flaky');

    // Wait until it crashes twice and reaches healthy run #3
    await waitFor(() => {
      const logs = mgr.logs('flaky', { limit: 50 });
      return logs.some((l) => l.text.includes('healthy on run #3'));
    });

    const st = mgr.status('flaky');
    assert.equal(st.status, 'running');
    assert.equal(st.restarts, 2);
    assert.ok(st.pid > 0);
    const logs = mgr.logs('flaky');
    assert.ok(logs.some((l) => l.stream === 'stderr' && l.text.includes('simulated crash #1')));
    assert.ok(logs.some((l) => l.stream === 'system' && l.text.includes('Restarting in 40ms')));
    assert.ok(logs.some((l) => l.stream === 'system' && l.text.includes('Restarting in 80ms')));

    // Stop cleanly
    const stopped = mgr.stop('flaky', { wait: true });
    assert.equal(stopped.status, 'stopped');
  } finally {
    mgr.stopAll({ wait: true });
  }
});

test('sidecars: hits maxRestarts and transitions to crashed', async () => {
  const home = path.join(tmp, 'sc-home2');
  const scDir = path.join(home, '.comedy', 'sidecars', 'dying');
  const raw = JSON.stringify({
    name: 'dying',
    command: process.execPath,
    args: ['-e', 'process.exit(2)'],
    restart: { enabled: true, maxRestarts: 2, baseDelayMs: 25, maxDelayMs: 100 },
  });
  const file = put(path.join(scDir, 'sidecar.json'), raw);
  const settings = { customizations: { sidecarsTrusted: [sidecarKeyOf(file, raw)] } };
  const mgr = createSidecarManager({ home: () => home, getSettings: () => settings });

  try {
    mgr.start('dying');
    await waitFor(() => mgr.status('dying')?.status === 'crashed');
    const st = mgr.status('dying');
    assert.equal(st.restarts, 2);
    assert.equal(st.lastExitCode, 2);
  } finally {
    mgr.stopAll({ wait: true });
  }
});

// ---- Webhooks
test('webhooks: HMAC-SHA256 verification and separate HTTP listener dispatch', async () => {
  const secret = 'whsec_test_secret_12345';
  const body = JSON.stringify({
    action: 'opened',
    repository: { full_name: 'acme/app' },
    pull_request: { number: 42, title: 'Fix login bug', body: 'Fixes #10', html_url: 'https://github.com/acme/app/pull/42' },
    sender: { login: 'alice' },
  });
  const validSig = signHmacSha256(body, secret);
  assert.equal(verifyHmacSha256(body, validSig, secret), true);
  assert.equal(verifyHmacSha256(body, validSig.slice(0, -1) + (validSig.endsWith('0') ? '1' : '0'), secret), false);
  assert.equal(verifyHmacSha256(`${body} `, validSig, secret), false);
  assert.equal(verifyHmacSha256(body, '', secret), false);
  assert.equal(verifyHmacSha256(body, validSig, ''), false);

  const dispatched = { automations: [], cli: [], notify: [] };
  let cfg = {
    enabled: false,
    host: '127.0.0.1',
    port: 0,
    rules: [
      { id: 'r1', name: 'PR automation', enabled: true, path: '/github', events: ['pull_request'], action: 'automation', automationId: 'auto_1' },
      { id: 'r2', name: 'Issue CLI', enabled: true, path: '/github', events: ['issues'], action: 'cli', prompt: 'Triage {{repo}}#{{number}}: {{title}} by {{sender}}', workspace: tmp },
      { id: 'r3', name: 'Notify push', enabled: true, path: '/notify', events: ['*'], action: 'notify', sessionId: 'chat_9', prompt: 'Event {{event}} on {{repo}}' },
    ],
  };

  const wh = createWebhookServer({
    getConfig: () => cfg,
    getSecret: () => secret,
    onRunAutomation: async (id, ctx) => { dispatched.automations.push({ id, info: ctx.info }); return { started: id }; },
    onRunCli: async (opts) => { dispatched.cli.push(opts); return { started: true }; },
    onNotifySession: async (opts) => { dispatched.notify.push(opts); return { notified: true }; },
  });

  // Off by default
  assert.equal(wh.isListening(), false);
  await wh.start();
  assert.equal(wh.isListening(), false);

  // Enable and start on 127.0.0.1 ephemeral port
  cfg.enabled = true;
  const st = await wh.start();
  assert.equal(st.listening, true);
  assert.equal(st.host, '127.0.0.1');
  assert.ok(st.port > 0);
  const base = `http://127.0.0.1:${st.port}`;

  try {
    // 1. Missing or invalid HMAC -> 401 and zero dispatch
    const badRes = await fetch(`${base}/github`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-github-event': 'pull_request', 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) },
      body,
    });
    assert.equal(badRes.status, 401);
    assert.equal(dispatched.automations.length, 0);

    // 2. Valid HMAC -> dispatches automation
    const okPr = await fetch(`${base}/github`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-github-event': 'pull_request', 'x-hub-signature-256': validSig },
      body,
    });
    assert.equal(okPr.status, 200);
    assert.equal(dispatched.automations.length, 1);
    assert.equal(dispatched.automations[0].id, 'auto_1');
    assert.equal(dispatched.automations[0].info.number, '42');

    // 3. Valid HMAC on issues -> dispatches CLI with rendered template
    const issueBody = JSON.stringify({ repository: { full_name: 'acme/app' }, issue: { number: 7, title: 'Crash on start' }, sender: { login: 'bob' } });
    const okIssue = await fetch(`${base}/github`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-github-event': 'issues', 'x-hub-signature-256': signHmacSha256(issueBody, secret) },
      body: issueBody,
    });
    assert.equal(okIssue.status, 200);
    assert.equal(dispatched.cli.length, 1);
    assert.equal(dispatched.cli[0].prompt, 'Triage acme/app#7: Crash on start by bob');

    // 4. Valid HMAC on /notify -> notifies session
    const pushBody = JSON.stringify({ repository: { full_name: 'acme/app' } });
    const okNotify = await fetch(`${base}/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-github-event': 'push', 'x-hub-signature-256': signHmacSha256(pushBody, secret) },
      body: pushBody,
    });
    assert.equal(okNotify.status, 200);
    assert.equal(dispatched.notify.length, 1);
    assert.equal(dispatched.notify[0].sessionId, 'chat_9');
    assert.equal(dispatched.notify[0].message, 'Event push on acme/app');

    // 5. Unmatched event -> 202 ignored; unknown path -> 404
    const ign = await fetch(`${base}/github`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-github-event': 'star' },
      body: '{}',
    });
    assert.equal(ign.status, 202);
    const nf = await fetch(`${base}/nope`, { method: 'POST', body: '{}' });
    assert.equal(nf.status, 404);

    // Delivery log recorded events cleanly
    assert.ok(wh.deliveries().length >= 4);
  } finally {
    await wh.stop();
    assert.equal(wh.isListening(), false);
  }
});

// ---- Messaging Channels
test('channels: adapter registry receive, reply, approval_prompt and in-memory adapter', async () => {
  const seen = [];
  const reg = createChannelRegistry({ onReceive: (msg) => { seen.push(msg); return { ack: msg.id }; } });
  const mem = createMemoryChannelAdapter({ id: 'mem-test', name: 'Test Bot' });
  reg.register(mem);

  assert.equal(reg.list().length, 1);
  assert.equal(reg.list()[0].id, 'mem-test');

  // Inbound message via adapter simulateReceive
  const r = await mem.simulateReceive({ conversationId: 'room-1', sender: 'alice', text: 'please run tests', workspace: tmp });
  assert.equal(r.ok, true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].text, 'please run tests');

  // Notes queue drains cleanly
  const notes = reg.takeNotes(tmp);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Test Bot.*alice.*please run tests/);
  assert.equal(reg.takeNotes(tmp).length, 0);

  // Outbound reply
  await reg.reply('mem-test', 'room-1', 'All 12 tests passed.');
  assert.equal(mem.sent.length, 1);
  assert.equal(mem.sent[0].text, 'All 12 tests passed.');

  // Approval prompt (async resolution via adapter respondApproval)
  const pending = reg.requestApproval('mem-test', { id: 'ap1', tool: 'run_command', args: { command: 'npm test' }, conversationId: 'room-1' });
  await waitFor(() => mem.prompts.length === 1);
  assert.equal(reg.pendingApprovals('mem-test').length, 1);
  assert.equal(mem.respondApproval('ap1', 'allow', 'alice'), true);
  const verdict = await pending;
  assert.deepEqual(verdict, { decision: 'allow', by: 'alice' });
  assert.equal(reg.pendingApprovals('mem-test').length, 0);

  // Approval prompt timeout falls back to deny
  const denied = await reg.requestApproval('mem-test', { id: 'ap2', tool: 'write_file' }, { timeoutMs: 60 });
  assert.equal(denied.decision, 'deny');
  assert.equal(denied.by, 'timeout');

  await reg.unregister('mem-test');
  assert.equal(reg.list().length, 0);
});
