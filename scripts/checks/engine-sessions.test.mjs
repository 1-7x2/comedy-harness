// Roadmap Step 21: engine sessions (lib/runtime/engine.js). Every session runs on its own thread of one process with
// its own module state, talks like a child process (stdin lines in, stdout lines out, exit codes), and falls back to a
// real process when a thread cannot start. Then the real thing: `cli.js acp` with three sessions, all served by one
// process. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../lib/runtime/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-engine-'));
const kids = [];
after(() => { for (const k of kids) { try { k.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

// A stand-in for cli.js: a module-level counter (each session must have its own), stdin lines echoed as JSON.
const fake = path.join(tmp, 'fakecli.mjs');
fs.writeFileSync(fake, `import readline from 'node:readline';
import { threadId } from 'node:worker_threads';
globalThis.__count = (globalThis.__count || 0) + 1;
let n = 0;
const rl = readline.createInterface({ input: process.stdin });
console.log(JSON.stringify({ type: 'init', args: process.argv.slice(2), threadId, pid: process.pid, count: globalThis.__count, engine: process.env.COMEDY_ENGINE_SESSION || '' }));
rl.on('line', (l) => { if (l === 'quit') process.exit(7); n++; console.log(JSON.stringify({ type: 'echo', n, text: l })); });
rl.on('close', () => process.exit(0));
`);
const lines = (proc) => { const out = []; readline.createInterface({ input: proc.stdout }).on('line', (l) => { try { out.push(JSON.parse(l)); } catch { /* not JSON */ } }); return out; };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)); } };

test('engine: three sessions on three threads of this process, each with its own module state', async () => {
  const events = [];
  const engine = createEngine({ onEvent: (t, d) => events.push([t, d]) });
  const procs = [0, 1, 2].map((i) => engine.spawn(process.execPath, [fake, 'run', '--session', String(i)], { cwd: tmp }));
  const outs = procs.map(lines);
  await until(() => outs.every((o) => o.length >= 1));
  const inits = outs.map((o) => o[0]);
  assert.deepEqual(inits.map((x) => x.args), [['run', '--session', '0'], ['run', '--session', '1'], ['run', '--session', '2']]);
  assert.ok(inits.every((x) => x.pid === process.pid), 'one process');
  assert.equal(new Set(inits.map((x) => x.threadId)).size, 3, 'three threads');
  assert.ok(inits.every((x) => x.count === 1), "a session's module state is its own");
  assert.ok(inits.every((x) => x.engine === '1'));
  assert.equal(engine.list().length, 3);
  procs[0].stdin.write('hello\n'); procs[1].stdin.write('one\ntwo\n');
  await until(() => outs[0].length >= 2 && outs[1].length >= 3);
  assert.deepEqual(outs[1].slice(1).map((x) => x.text), ['one', 'two']);
  const codes = procs.map((p) => new Promise((r) => p.on('exit', (c) => r(c))));
  procs[0].stdin.write('quit\n'); procs[1].stdin.end(); procs[2].kill();
  const [c0, c1] = await Promise.all(codes.slice(0, 2));
  assert.equal(c0, 7, 'the exit code comes through');
  assert.equal(c1, 0);
  await codes[2];
  assert.equal(engine.list().length, 0);
  assert.ok(events.some(([t, d]) => t === 'engine.started' && d.mode === 'thread'));
});

test('engine: a thread that cannot start falls back to a process for that session', async () => {
  const engine = createEngine({ workerFile: path.join(tmp, 'missing-worker.mjs') });
  const p = engine.spawn(process.execPath, [fake, 'run'], { cwd: tmp });
  const out = lines(p);
  await until(() => out.length >= 1);
  assert.notEqual(out[0].pid, process.pid, 'its own process');
  assert.equal(engine.list()[0].mode, 'process');
  p.stdin.write('still talks\n');
  await until(() => out.length >= 2);
  assert.equal(out[1].text, 'still talks');
  const done = new Promise((r) => p.on('exit', r));
  p.stdin.end(); await done;
});

test('ACP: three sessions from one IDE are served by one Comedy Harness process', { timeout: 240000 }, async () => {
  // A stand-in Ollama with one model that answers "pong".
  const ollama = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url === '/api/version') return j({ version: '0.40.0' });
      if (req.url === '/api/tags') return j({ models: [{ name: 'pong:latest', model: 'pong:latest', size: 1, details: { family: 'x' }, capabilities: ['completion', 'tools'] }] });
      if (req.url === '/api/show') return j({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 8192 } });
      if (req.url === '/api/ps') return j({ models: [] });
      if (req.url === '/api/chat') {
        const stream = JSON.parse(b || '{}').stream !== false;
        if (!stream) return j({ message: { role: 'assistant', content: 'pong' }, done: true });
        res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        res.end(`${JSON.stringify({ message: { role: 'assistant', content: 'pong' }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })}\n`);
        return;
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  const data = path.join(tmp, 'acpdata'); const ws = path.join(tmp, 'acpws');
  fs.mkdirSync(data, { recursive: true }); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, projectsSeeded: true, projects: [], defaultWorkspace: ws, autoStartOllama: false, lastModel: { provider: 'ollama', name: 'pong:latest' }, permissionPreset: 'all' }));
  const acp = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'acp', '--data', data], { cwd: ws, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_ACP_PROCESSES: '' } });
  kids.push(acp);
  let errText = ''; acp.stderr.on('data', (d) => { errText += d; });
  const msgs = []; readline.createInterface({ input: acp.stdout }).on('line', (l) => { try { msgs.push(JSON.parse(l)); } catch { assert.fail(`stdout carried something that is not the protocol: ${l}`); } });
  let id = 0;
  const call = async (method, params) => { const my = ++id; acp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: my, method, params })}\n`); await until(() => msgs.some((m) => m.id === my), 120000); return msgs.find((m) => m.id === my); };
  try {
    assert.ok((await call('initialize', { protocolVersion: 1, clientCapabilities: {} })).result);
    const ids = [];
    for (let i = 0; i < 3; i++) { const r = await call('session/new', { cwd: ws, mcpServers: [] }); assert.ok(r.result?.sessionId, JSON.stringify(r.error || r)); ids.push(r.result.sessionId); }
    const started = [...errText.matchAll(/\[engine\] engine\.started (\{.*\})/g)].map((m) => JSON.parse(m[1]));
    const sessionsStarted = started.filter((x) => x.mode === 'thread');
    assert.ok(sessionsStarted.length >= 3, `every session on a thread of the ACP process (${errText.slice(-600)})`);
    assert.ok(!started.some((x) => x.mode === 'process'), 'no session needed its own process');
    // Each session answers.
    for (const sid of ids) {
      const r = await call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: 'ping' }] });
      assert.equal(r.result?.stopReason, 'end_turn', JSON.stringify(r));
      const said = msgs.filter((m) => m.method === 'session/update' && m.params?.sessionId === sid && m.params.update?.sessionUpdate === 'agent_message_chunk').map((m) => m.params.update.content.text).join('');
      assert.match(said, /pong/);
    }
    // One process: no cli.js child process (a session's tool servers, REA or CodeGraph, may run beside it).
    if (process.platform === 'win32') {
      const { execFileSync } = await import('node:child_process');
      const kidsOf = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${acp.pid}" | Where-Object { $_.CommandLine -like '*cli.js*' } | Measure-Object).Count`], { encoding: 'utf8', windowsHide: true }).trim();
      assert.equal(kidsOf, '0', 'no session process (tool servers a session starts, like REA, are not sessions)');
    }
  } finally {
    acp.stdin.end(); acp.kill(); ollama.close();
  }
});
