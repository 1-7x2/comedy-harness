// Checks for Step 33: Local SDK API (lib/sdkapi.js) + JS SDK (sdk/js/index.mjs) against a real server
// and a local mock Ollama server (streaming tokens, tool calls, permission approval, steering, rewind, export).
// Run: node --test scripts/checks/sdk-api.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ComedyClient, ComedyError, readSdkToken } from '../../sdk/js/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sdk-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${baseUrl}/api/info`, { headers: { 'x-comedy': '1' } });
      if (r.ok) return true;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Test server did not become ready in time');
}

function startMockOllama() {
  let chatCalls = 0;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    let body = {};
    try { body = bodyText ? JSON.parse(bodyText) : {}; } catch { /* ignore */ }

    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [{ name: 'mock-coder:latest', details: { parameter_size: '7B', quantization_level: 'Q4_K_M' } }] }));
    }
    if (req.url === '/api/show') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 32768 } }));
    }
    if (req.url === '/api/chat') {
      chatCalls++;
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const toolNames = msgs.filter((m) => m.role === 'tool').map((m) => m.tool_name || '');
      const hasToolResult = toolNames.length > 0;
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';

      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      if (String(lastUser).includes('CREATE_MARKER') && !toolNames.includes('write_file')) {
        // The server refuses to overwrite an unread file, so read hello.txt first, then write_file
        // (under 'reads' preset the write triggers permission_request!).
        const call = toolNames.includes('read_file')
          ? { name: 'write_file', arguments: { path: 'hello.txt', content: 'from-sdk\n' } }
          : { name: 'read_file', arguments: { path: 'hello.txt' } };
        const frame = {
          model: body.model || 'mock-coder:latest',
          message: {
            role: 'assistant',
            content: '',
            tool_calls: [{ function: call }],
          },
          done: true,
          prompt_eval_count: 42,
          eval_count: 15,
        };
        res.end(`${JSON.stringify(frame)}\n`);
        return;
      }
      const replyText = hasToolResult
        ? 'Created hello.txt successfully via approved tool.'
        : `Mock reply #${chatCalls} to: ${String(lastUser).slice(0, 60)}`;
      const half = Math.max(1, Math.floor(replyText.length / 2));
      res.write(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: replyText.slice(0, half) }, done: false })}\n`);
      res.write(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: replyText.slice(half) }, done: false })}\n`);
      res.end(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 50, eval_count: 20 })}\n`);
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('sdk: bearer token auth, CSRF defense, JS ComedyClient prompt streaming, tool approval, rewind and export', async () => {
  const mockOllama = await startMockOllama();
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'hello.txt'), 'original\n', 'utf8');
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    ollamaUrl: mockOllama.url,
    defaultWorkspace: ws,
    defaultModel: { provider: 'ollama', name: 'mock-coder:latest' },
    lastModel: { provider: 'ollama', name: 'mock-coder:latest' },
    think: 'off',
    jokes: false,
    updateCheck: false,
  }, null, 2), 'utf8');

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      COMEDY_DATA: dataDir,
      COMEDY_PORT: String(port),
      COMEDY_LSP_AUTO: '0',
      COMEDY_PLAIN_KEYS: '1',
      COMEDY_NO_OLLAMA_START: '1',
    },
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += String(d); });

  try {
    await waitForServer(baseUrl);

    // 1. Per-instance token file exists in DATA/sdk-token
    const token = readSdkToken({ dataDir });
    assert.ok(token.length >= 32, `expected sdk-token in ${dataDir}; stderr=${stderr}`);

    // 2. Security & CSRF checks
    const noAuth = await fetch(`${baseUrl}/api/sdk/sessions`);
    assert.equal(noAuth.status, 403);

    const badTok = await fetch(`${baseUrl}/api/sdk/sessions`, { headers: { authorization: 'Bearer wrong-token' } });
    assert.equal(badTok.status, 403);

    // Browser Origin header MUST be rejected for bearer auth (CSRF defense preserved)
    const crossOrigin = await fetch(`${baseUrl}/api/sdk/sessions`, {
      headers: { authorization: `Bearer ${token}`, origin: 'http://127.0.0.1:9999' },
    });
    assert.equal(crossOrigin.status, 403);

    const sameOriginBearer = await fetch(`${baseUrl}/api/sdk/sessions`, {
      headers: { authorization: `Bearer ${token}`, origin: baseUrl },
    });
    assert.equal(sameOriginBearer.status, 403);

    // Non-SDK route MUST be rejected for bearer token without x-comedy: 1
    const nonSdk = await fetch(`${baseUrl}/api/settings`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(nonSdk.status, 403);

    // 3. JS ComedyClient full workflow
    const client = new ComedyClient({ baseUrl, dataDir });
    const info = await client.info();
    assert.ok(info.version);
    assert.ok(Array.isArray(info.routes));

    const created = await client.createSession({
      title: 'SDK Integration Test',
      workspace: ws,
      model: 'ollama:mock-coder:latest',
      permission: 'reads',
    });
    assert.ok(created.id);

    const sessions = await client.listSessions();
    assert.ok(sessions.some((s) => s.id === created.id));

    // Stream prompt that triggers write_file -> permission_request -> approve -> tool runs -> final result!
    // The overwrite must be asked for in the user's own words: lib/guard.js refuses write_file over an existing
    // file unless turnFlags(text).allowRewrite (public/integrity.js).
    const events = [];
    let approvedId = '';
    for await (const ev of client.prompt(created.id, 'Please CREATE_MARKER now: overwrite the whole hello.txt file')) {
      events.push(ev);
      if (ev.type === 'permission_request') {
        assert.equal(ev.tool_name, 'write_file');
        approvedId = ev.id;
        const ap = await client.approve(created.id, ev.id, { allow: true });
        assert.equal(ap.ok, true);
        assert.equal(ap.behavior, 'allow');
      }
    }

    assert.ok(approvedId, `expected a permission_request event; got ${JSON.stringify(events)}`);
    assert.ok(events.some((e) => e.type === 'tool_use' && e.name === 'write_file'));
    assert.ok(events.some((e) => e.type === 'tool_result' && e.name === 'write_file' && e.ok === true));
    const finalEv = events.find((e) => e.type === 'result' && e.subtype === 'turn');
    assert.ok(finalEv, `expected final turn result; got ${JSON.stringify(events)}`);
    assert.match(finalEv.result, /Created hello\.txt/);
    assert.equal(fs.readFileSync(path.join(ws, 'hello.txt'), 'utf8'), 'from-sdk\n');

    // Verify child CLI process did NOT overwrite DATA/sdk-token!
    assert.equal(readSdkToken({ dataDir }), token);

    // Verify streamEvents SSE replays buffered events
    const ac = new AbortController();
    const replayed = [];
    for await (const ev of client.streamEvents(created.id, { since: 0, signal: ac.signal })) {
      replayed.push(ev);
      if (ev.type === 'result' && ev.subtype === 'turn') {
        ac.abort();
        break;
      }
    }
    assert.ok(replayed.length >= 3);

    // Verify steer queues a follow-up cleanly
    const steerRes = await client.steer(created.id, 'Follow-up note', { mode: 'queue' });
    assert.equal(steerRes.ok, true);

    // Verify rewind restores hello.txt back to original!
    const cps = await client.listCheckpoints(created.id);
    assert.ok(cps.length >= 1, `expected checkpoints for write_file; got ${JSON.stringify(cps)}`);
    const rew = await client.rewind(created.id, { turn: cps[0].turn });
    assert.equal(rew.done, true);
    assert.equal(fs.readFileSync(path.join(ws, 'hello.txt'), 'utf8'), 'original\n');

    // Verify exportSession (JSON & Markdown)
    const expJson = await client.exportSession(created.id, { format: 'json' });
    assert.equal(expJson.sessionCount, 1);
    assert.equal(expJson.sessions[0].id, created.id);
    const expMd = await client.exportSession(created.id, { format: 'md' });
    assert.match(expMd, /# SDK Integration Test/);

    // Verify deleteSession
    const del = await client.deleteSession(created.id);
    assert.equal(del.ok, true);
    await assert.rejects(() => client.getSession(created.id), (e) => e instanceof ComedyError && e.status === 404);
  } finally {
    try { child.kill(); } catch { /* gone */ }
    await mockOllama.close();
  }
});
