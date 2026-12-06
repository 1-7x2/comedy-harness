// Checks for Comedy Harness as an ACP agent (2026-12-05, lib/acp.js, `comedy acp`): the translation from the CLI's
// stream-json events to ACP session updates, permissions and cancel with a stand-in CLI, and one real run of
// `cli.js acp` against a stand-in Ollama (a tool call, its result and the streamed answer; stdout only protocol).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import readline from 'node:readline';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAcpAgent, toolKind, planOf, promptText, historyUpdates } from '../../lib/acp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-acp-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* later */ } });

test('tool kinds, plans, prompts and history', () => {
  assert.equal(toolKind('read_file'), 'read');
  assert.equal(toolKind('edit_file'), 'edit');
  assert.equal(toolKind('run_command'), 'execute');
  assert.equal(toolKind('web_fetch'), 'fetch');
  assert.equal(toolKind('github_prs'), 'search');
  assert.equal(toolKind('mcp_x_y'), 'other');
  assert.deepEqual(planOf({ todos: [{ content: 'a', status: 'done' }, { content: 'b', status: 'in_progress', priority: 'high' }, { content: '' }] }),
    [{ content: 'a', priority: 'medium', status: 'completed' }, { content: 'b', priority: 'high', status: 'in_progress' }]);
  const file = process.platform === 'win32' ? 'file:///C:/p/a.js' : 'file:///p/a.js';
  const text = promptText([{ type: 'text', text: 'Fix it' }, { type: 'resource_link', uri: file, name: 'a.js' }, { type: 'resource', resource: { uri: file, text: 'let x' } }, { type: 'image', data: '', mimeType: 'image/png' }]);
  assert.match(text, /^Fix it/);
  assert.match(text, /\(file: .*a\.js\)/);
  assert.match(text, /Contents of .*a\.js:\n```\nlet x\n```/);
  assert.match(text, /passes text only/);
  assert.deepEqual(historyUpdates({ messages: [{ role: 'user', content: 'hi' }, { role: 'tool', content: 'x' }, { role: 'assistant', content: 'hello' }, { role: 'assistant', content: '' }] }).map((u) => u.sessionUpdate), ['user_message_chunk', 'agent_message_chunk']);
});

// A stand-in for `cli.js run --input-format stream-json`: says init, then plays a script for each user line.
function fakeCli(script) {
  const spawned = [];
  const spawnImpl = (cmd, args) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => { child.emit('exit', 0); };
    child.args = args;
    const out = (ev) => child.stdout.write(`${JSON.stringify(ev)}\n`);
    spawned.push(child);
    const sid = args.includes('--session-id') ? args[args.indexOf('--session-id') + 1] : `chat-${spawned.length}`;
    setImmediate(() => out({ type: 'system', subtype: 'init', session_id: sid }));
    readline.createInterface({ input: child.stdin }).on('line', (l) => { script(JSON.parse(l), out, child); });
    return child;
  };
  return { spawnImpl, spawned };
}

// What `cli.js models --json` answers: a local model, a cloud provider's two, the last-used one and the recent ones.
const CATALOG = {
  current: 'ollama:gemma4:e4b', effort: 'on', recent: ['ollama:gemma4:e4b', 'openrouter:qwen/qwen4-35b-a3b'],
  models: [
    { provider: 'ollama', providerName: 'Ollama', name: 'gemma4:e4b', label: 'gemma4:e4b', info: '7.5B · Q4_K_M' },
    { provider: 'ollama', providerName: 'Ollama', name: 'qwen2.5:3b', label: 'qwen2.5:3b' },
    { provider: 'openrouter', providerName: 'OpenRouter', name: 'qwen/qwen4-35b-a3b', label: 'Qwen: Qwen4 35B A3B' },
    { provider: 'openrouter', providerName: 'OpenRouter', name: 'z-ai/glm-5.4', label: 'Z.ai: GLM 5.4' },
  ],
};

function client(agentOpts) {
  const sent = [];
  const waiters = [];
  const agent = createAcpAgent({ cliPath: 'cli.js', nodePath: 'node', log: () => {}, dataDir: '', listModels: async () => CATALOG, ...agentOpts, send: (m) => { sent.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); } } });
  let n = 0;
  const waitFor = (fn) => { const hit = sent.find(fn); return hit ? Promise.resolve(hit) : new Promise((resolve) => waiters.push({ test: fn, resolve })); };
  const call = (method, params) => { const id = ++n; agent.handle(JSON.stringify({ jsonrpc: '2.0', id, method, params })); return waitFor((m) => m.id === id && !m.method); };
  return { agent, sent, call, waitFor, reply: (id, result) => agent.handle(JSON.stringify({ jsonrpc: '2.0', id, result })), notify: (method, params) => agent.handle(JSON.stringify({ jsonrpc: '2.0', method, params })) };
}

test('a turn: deltas, a tool call with a diff, a permission asked in the IDE, a plan', async () => {
  const cwd = tmp;
  const { spawnImpl } = fakeCli((msg, out) => {
    if (msg.type === 'user') {
      out({ type: 'stream_event', event: { type: 'thinking_delta', text: 'hmm' } });
      out({ type: 'tool_use', id: 't1', name: 'todo_write', input: { todos: [{ content: 'Edit a.js', status: 'in_progress' }] } });
      out({ type: 'tool_result', id: 't1', name: 'todo_write', ok: true, output: '' });
      out({ type: 'tool_use', id: 't2', name: 'edit_file', input: { path: 'a.js', old_string: 'let x', new_string: 'const x' } });
      out({ type: 'permission_request', id: 'p1', tool_name: 'edit_file', input: { path: 'a.js' }, reason: 'Edit outside the preset' });
    }
    if (msg.type === 'permission_response') {
      out({ type: 'tool_result', id: 't2', name: 'edit_file', ok: msg.behavior === 'allow', output: 'Edited a.js' });
      out({ type: 'stream_event', event: { type: 'text_delta', text: 'Done.' } });
      out({ type: 'assistant', text: 'Done.' });
      out({ type: 'result', subtype: 'turn', result: 'Done.' });
    }
  });
  const c = client({ spawnImpl });
  const init = await c.call('initialize', { protocolVersion: 3 });
  assert.equal(init.result.protocolVersion, 1);
  assert.equal(init.result.agentCapabilities.loadSession, true);
  const ns = await c.call('session/new', { cwd, mcpServers: [] });
  assert.equal(ns.result.sessionId, 'chat-1');
  assert.equal(ns.result.modes.currentModeId, 'agent');
  const done = c.call('session/prompt', { sessionId: 'chat-1', prompt: [{ type: 'text', text: 'make x const' }] });
  const ask = await c.waitFor((m) => m.method === 'session/request_permission');
  assert.equal(ask.params.toolCall.toolCallId, 't2', 'the permission names the tool call it is about');
  assert.deepEqual(ask.params.options.map((o) => o.kind), ['allow_once', 'allow_always', 'reject_once']);
  c.reply(ask.id, { outcome: { outcome: 'selected', optionId: 'allow-always' } });
  const r = await done;
  assert.deepEqual(r.result, { stopReason: 'end_turn' });
  const ups = c.sent.filter((m) => m.method === 'session/update').map((m) => m.params.update);
  assert.deepEqual(ups.map((u) => u.sessionUpdate), ['agent_thought_chunk', 'plan', 'tool_call', 'tool_call_update', 'agent_message_chunk']);
  assert.equal(ups[1].entries[0].status, 'in_progress');
  assert.equal(ups[2].kind, 'edit');
  assert.equal(ups[2].content[0].type, 'diff');
  assert.equal(ups[2].content[0].oldText, 'let x');
  assert.equal(ups[2].locations[0].path, path.resolve(cwd, 'a.js'));
  assert.equal(ups[3].status, 'completed');
  assert.equal(ups[3].content[0].type, 'diff', 'a finished edit keeps its diff');
  assert.equal(ups.filter((u) => u.sessionUpdate === 'agent_message_chunk').length, 1, 'the whole-reply event is not sent twice after its deltas');
  assert.ok(c.agent.sessions.get('chat-1').always.has('edit_file'), '"Always allow" is kept for this chat');
});

test('cancel: the CLI is interrupted, open permissions are denied, the prompt ends "cancelled"', async () => {
  const seen = [];
  const { spawnImpl } = fakeCli((msg, out) => {
    seen.push(msg.type === 'control' ? `control:${msg.subtype}` : msg.type === 'permission_response' ? `perm:${msg.behavior}` : msg.type);
    if (msg.type === 'user') { out({ type: 'tool_use', id: 't1', name: 'run_command', input: { command: 'npm test' } }); out({ type: 'permission_request', id: 'p1', tool_name: 'run_command', input: {} }); }
    if (msg.type === 'control') out({ type: 'result', subtype: 'turn', result: '' });
  });
  const c = client({ spawnImpl });
  await c.call('initialize', { protocolVersion: 1 });
  const ns = await c.call('session/new', { cwd: tmp, mcpServers: [] });
  const done = c.call('session/prompt', { sessionId: ns.result.sessionId, prompt: [{ type: 'text', text: 'run the tests' }] });
  await c.waitFor((m) => m.method === 'session/request_permission');
  c.notify('session/cancel', { sessionId: ns.result.sessionId });
  assert.deepEqual((await done).result, { stopReason: 'cancelled' });
  assert.deepEqual(seen, ['user', 'perm:deny', 'control:interrupt']);
});

test('errors: unknown method, bad cwd, unknown session; a mode change goes to the running chat (no restart)', async () => {
  const controls = [];
  const { spawnImpl, spawned } = fakeCli((msg) => { if (msg.type === 'control') controls.push(msg); });
  const c = client({ spawnImpl });
  assert.equal((await c.call('nope/x', {})).error.code, -32601);
  assert.equal((await c.call('session/new', { cwd: 'relative/dir', mcpServers: [] })).error.code, -32602);
  assert.equal((await c.call('session/prompt', { sessionId: 'missing', prompt: [] })).error.code, -32002);
  assert.equal((await c.call('session/load', { sessionId: 'missing-chat', cwd: tmp, mcpServers: [] })).error.code, -32002);
  const ns = await c.call('session/new', { cwd: tmp, mcpServers: [] });
  const r = await c.call('session/set_mode', { sessionId: ns.result.sessionId, modeId: 'plan' });
  assert.deepEqual(r.result, {});
  assert.equal(spawned.length, 1, 'the chat keeps running');
  await new Promise((res) => setImmediate(res));
  assert.deepEqual(controls, [{ type: 'control', subtype: 'set_mode', mode: 'plan' }]);
  assert.ok(c.sent.some((m) => m.params?.update?.sessionUpdate === 'current_mode_update'));
  assert.equal(c.sent.filter((m) => m.params?.update?.sessionUpdate === 'config_option_update').at(-1).params.update.configOptions.find((o) => o.id === 'mode').currentValue, 'plan');
  assert.equal((await c.call('session/set_mode', { sessionId: ns.result.sessionId, modeId: 'yolo' })).error.code, -32602);
  c.agent.close();
});

test('pickers: every model the app has, thinking effort and mode, changed without a restart', async () => {
  const controls = [];
  const { spawnImpl, spawned } = fakeCli((msg) => { if (msg.type === 'control') controls.push(msg); });
  const c = client({ spawnImpl });
  await c.call('initialize', { protocolVersion: 1 });
  const ns = await c.call('session/new', { cwd: tmp, mcpServers: [] });
  const sid = ns.result.sessionId;
  const opts = ns.result.configOptions;
  assert.deepEqual(opts.map((o) => [o.id, o.category, o.type]), [['model', 'model', 'select'], ['effort', 'thought_level', 'select'], ['mode', 'mode', 'select']]);
  const model = opts[0];
  assert.equal(model.currentValue, 'ollama:gemma4:e4b', 'the model a new chat starts with, as in the app');
  assert.deepEqual(model.options.map((g) => g.name), ['Recently used', 'Ollama', 'OpenRouter']);
  const all = model.options.flatMap((g) => g.options.map((o) => o.value));
  assert.deepEqual([...all].sort(), CATALOG.models.map((m) => `${m.provider}:${m.name}`).sort(), 'every model, each once');
  assert.equal(model.options[0].options[1].name, 'Qwen: Qwen4 35B A3B (OpenRouter)');
  assert.equal(ns.result.models.availableModels.length, 4, 'the older model list too');
  assert.deepEqual(opts[1].options.map((o) => o.value), ['on', 'off', 'low', 'medium', 'high']);

  const r = await c.call('session/set_config_option', { sessionId: sid, configId: 'model', value: 'openrouter:z-ai/glm-5.4' });
  assert.equal(r.result.configOptions[0].currentValue, 'openrouter:z-ai/glm-5.4');
  await c.call('session/set_config_option', { sessionId: sid, configId: 'effort', value: 'high' });
  await c.call('session/set_model', { sessionId: sid, modelId: 'ollama:qwen2.5:3b' });
  assert.equal((await c.call('session/set_config_option', { sessionId: sid, configId: 'effort', value: 'max' })).error.code, -32602);
  assert.equal((await c.call('session/set_config_option', { sessionId: sid, configId: 'colour', value: 'red' })).error.code, -32602);
  await new Promise((res) => setImmediate(res));
  assert.deepEqual(controls.map((m) => [m.subtype, m.model || m.effort]), [['set_model', 'openrouter:z-ai/glm-5.4'], ['set_effort', 'high'], ['set_model', 'ollama:qwen2.5:3b']]);
  assert.equal(spawned.length, 1, 'no restart');

  // The chat's process stopped: the next prompt starts it with the picked model and effort.
  spawned[0].kill();
  c.call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: 'hi' }] });
  await new Promise((res) => setTimeout(res, 20));
  const a = spawned[1].args;
  assert.equal(a[a.indexOf('--model') + 1], 'ollama:qwen2.5:3b');
  assert.equal(a[a.indexOf('--effort') + 1], 'high');
  c.agent.close();
});

test('a model list that comes after the session: config_option_update brings it', async () => {
  let give;
  const late = new Promise((r) => { give = r; });
  const { spawnImpl } = fakeCli(() => {});
  const c = client({ spawnImpl, listModels: () => late, catalogWait: 10 });
  await c.call('initialize', { protocolVersion: 1 });
  const ns = await c.call('session/new', { cwd: tmp, mcpServers: [] });
  assert.deepEqual(ns.result.configOptions.map((o) => o.id), ['effort', 'mode'], 'no model picker without a list');
  give(CATALOG);
  const up = await c.waitFor((m) => m.params?.update?.sessionUpdate === 'config_option_update');
  assert.equal(up.params.sessionId, ns.result.sessionId);
  assert.equal(up.params.update.configOptions[0].id, 'model');
  assert.equal(up.params.update.configOptions[0].options.flatMap((g) => g.options).length, 4);
  c.agent.close();
});

test('the real thing: `cli.js acp` with a stand-in Ollama reads a file and answers', { timeout: 120000 }, async () => {
  const data = path.join(tmp, 'data');
  const proj = path.join(tmp, 'proj');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, 'hello.txt'), 'hi from the file\n');
  const ollama = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const j = body ? JSON.parse(body) : {};
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'fake:1b', model: 'fake:1b', size: 1, details: {} }] }));
    if (req.url === '/api/show') return res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 8192 } }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
    if (req.url !== '/api/chat') { res.statusCode = 404; return res.end('{}'); }
    const line = (o) => res.write(`${JSON.stringify(o)}\n`);
    const hasTool = j.messages.some((m) => m.role === 'tool');
    const lastUser = [...j.messages].reverse().find((m) => m.role === 'user')?.content || '';
    if (!hasTool && /hello\.txt/.test(lastUser)) line({ message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'hello.txt' } } }] }, done: false });
    else { line({ message: { role: 'assistant', content: 'The file says ' }, done: false }); line({ message: { role: 'assistant', content: 'hi.' }, done: false }); }
    res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, lastModel: { provider: 'ollama', name: 'fake:1b' }, permissionPreset: 'reads' }));
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'acp', '--data', data], {
    cwd: proj, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_LSP_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_NO_REVEAL: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
  });
  child.stderr.resume();
  const pending = new Map(); const updates = []; const notJson = [];
  readline.createInterface({ input: child.stdout }).on('line', (l) => {
    let m; try { m = JSON.parse(l); } catch { notJson.push(l); return; }
    if (m.method === 'session/update') updates.push(m.params.update);
    else pending.get(m.id)?.(m);
  });
  let n = 0;
  const rpc = (method, params) => new Promise((resolve) => { const id = ++n; pending.set(id, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  try {
    assert.equal((await rpc('initialize', { protocolVersion: 1, clientCapabilities: {} })).result.agentInfo.title, 'Comedy Harness');
    const ns = await rpc('session/new', { cwd: proj, mcpServers: [] });
    assert.ok(ns.result?.sessionId, JSON.stringify(ns));
    // The model picker has Ollama's model (asked through `cli.js models --json`), whenever the list came.
    const pickers = ns.result.configOptions.some((o) => o.id === 'model') ? ns.result.configOptions
      : await new Promise((resolve) => { const t = setInterval(() => { const u = updates.find((x) => x.sessionUpdate === 'config_option_update'); if (u) { clearInterval(t); resolve(u.configOptions); } }, 50); });
    assert.ok(pickers.find((o) => o.id === 'model').options.flatMap((g) => g.options).some((o) => o.value === 'ollama:fake:1b'), JSON.stringify(pickers));
    assert.ok(fs.existsSync(path.join(data, 'acp-models.json')), 'the list is kept for next time');
    assert.ok((await rpc('session/set_config_option', { sessionId: ns.result.sessionId, configId: 'effort', value: 'off' })).result.configOptions);
    updates.length = 0;
    const pr = await rpc('session/prompt', { sessionId: ns.result.sessionId, prompt: [{ type: 'text', text: 'What does hello.txt say?' }] });
    assert.deepEqual(pr.result, { stopReason: 'end_turn' });
    const call = updates.find((u) => u.sessionUpdate === 'tool_call');
    assert.equal(call?.title, 'Read hello.txt');
    assert.equal(updates.find((u) => u.sessionUpdate === 'tool_call_update')?.status, 'completed');
    assert.equal(updates.filter((u) => u.sessionUpdate === 'agent_message_chunk').map((u) => u.content.text).join(''), 'The file says hi.');
    assert.ok(fs.existsSync(path.join(data, 'sessions', `${ns.result.sessionId}.json`)), 'the chat is saved like any other');
    updates.length = 0;
    await rpc('session/load', { sessionId: ns.result.sessionId, cwd: proj, mcpServers: [] });
    assert.ok(updates.some((u) => u.sessionUpdate === 'user_message_chunk' && /hello\.txt/.test(u.content.text)), 'loading replays the chat');
    assert.deepEqual(notJson, [], 'stdout carries only the protocol');
  } finally {
    child.stdin.end();
    await new Promise((r) => { child.on('exit', r); setTimeout(r, 10000); });
    ollama.close();
  }
});
