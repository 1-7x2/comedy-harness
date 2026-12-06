// Checks for Step 33: Python SDK (sdk/python/comedy_client.py, stdlib only) against a real server and a local
// mock Ollama server. Skips when no Python 3 is on PATH (the SDK itself needs nothing but the standard library).
// Run: node --test scripts/checks/sdk-python.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sdkpy-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

function findPython() {
  for (const cmd of ['python', 'python3', 'py']) {
    try {
      const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', timeout: 10000, windowsHide: true });
      if (r.status === 0 && /Python 3\./.test(`${r.stdout || ''}${r.stderr || ''}`)) return cmd;
    } catch { /* try next */ }
  }
  return '';
}
const PY = findPython();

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
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { /* ignore */ }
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
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      if (String(lastUser).includes('CREATE_MARKER') && !toolNames.includes('write_file')) {
        // The server refuses to overwrite an unread file, so read hello.txt first, then write_file
        // (under 'reads' preset the write triggers permission_request!).
        const call = toolNames.includes('read_file')
          ? { name: 'write_file', arguments: { path: 'hello.txt', content: 'from-sdk\n' } }
          : { name: 'read_file', arguments: { path: 'hello.txt' } };
        res.end(`${JSON.stringify({ model: body.model || 'mock-coder:latest', message: { role: 'assistant', content: '', tool_calls: [{ function: call }] }, done: true, prompt_eval_count: 42, eval_count: 15 })}\n`);
        return;
      }
      const replyText = toolNames.length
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
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

// The whole client flow runs in Python; any failed assert exits non-zero with a traceback.
const pyScript = `import os, sys
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'sdk', 'python'))})
from comedy_client import ComedyClient

c = ComedyClient(base_url=os.environ['SMOKE_BASE_URL'], data_dir=os.environ['SMOKE_DATA'])
ws = os.environ['SMOKE_WS']
assert c.info().get('version')
s = c.create_session(title='Python SDK smoke', workspace=ws, model='ollama:mock-coder:latest', permission='reads')
sid = s['id']
events, approved = [], False
for ev in c.prompt(sid, 'Please CREATE_MARKER now: overwrite the whole hello.txt file'):
    events.append(ev)
    if ev.get('type') == 'permission_request':
        assert ev.get('tool_name') == 'write_file', ev
        r = c.approve(sid, ev['id'], allow=True)
        assert r.get('ok') is True and r.get('behavior') == 'allow', r
        approved = True
types = [e.get('type') for e in events]
assert approved, types
assert any(e.get('type') == 'tool_result' and e.get('name') == 'write_file' and e.get('ok') is True for e in events), types
final = [e for e in events if e.get('type') == 'result' and e.get('subtype') == 'turn']
assert final and 'Created hello.txt' in (final[-1].get('result') or ''), final
assert open(os.path.join(ws, 'hello.txt'), encoding='utf-8').read() == 'from-sdk\\n'
assert c.steer(sid, 'Follow-up note', mode='queue').get('ok') is True
cps = c.list_checkpoints(sid)
assert cps, cps
rew = c.rewind(sid, turn=cps[0]['turn'])
assert rew.get('done') is True, rew
assert open(os.path.join(ws, 'hello.txt'), encoding='utf-8').read() == 'original\\n'
exp = c.export_session(sid, fmt='json')
assert exp.get('sessionCount') == 1 and exp['sessions'][0]['id'] == sid, exp
assert '# Python SDK smoke' in c.export_session(sid, fmt='md')
assert any(x['id'] == sid for x in c.list_sessions())
assert c.delete_session(sid).get('ok') is True
print('PY_SMOKE_OK')
`;

test('sdk: Python ComedyClient prompt streaming, tool approval, rewind and export', { skip: PY ? false : 'Python 3 not found on PATH' }, async () => {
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
  const pyFile = path.join(tmp, 'smoke.py');
  fs.writeFileSync(pyFile, pyScript, 'utf8');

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
    const py = spawn(PY, [pyFile], {
      cwd: tmp,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, SMOKE_BASE_URL: baseUrl, SMOKE_DATA: dataDir, SMOKE_WS: ws, PYTHONIOENCODING: 'utf-8' },
    });
    let out = '', err = '';
    py.stdout.on('data', (d) => { out += String(d); });
    py.stderr.on('data', (d) => { err += String(d); });
    const code = await new Promise((r) => py.on('exit', r));
    assert.equal(code, 0, `Python SDK smoke failed (exit ${code}):\n${err}\n${out}\nserver stderr: ${stderr.slice(-1500)}`);
    assert.match(out, /PY_SMOKE_OK/);
  } finally {
    try { child.kill(); } catch { /* gone */ }
    await mockOllama.close();
  }
});
