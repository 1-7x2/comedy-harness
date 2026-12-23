// Comedy Agent: a username per model (what GitHub shows instead of the model's full name, never two models with one
// name) and Strata's models beside Ollama's (strata/<model>, asked through Strata's OpenAI-style API). Every server is a
// stand-in on 127.0.0.1 and every config file is a throwaway. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  saveConfig, readFileConfig, sanitizeConfig, loadConfig, displayModel, modelForName, hideModelNames, modelServer, cleanUsername,
  DEFAULT_STRATA_URL,
} from '../comedy-agent/config.mjs';
import { listModels, listStrataModels, chat, pickModel, toOpenAiMessages } from '../comedy-agent/ollama.mjs';
import { formatCommitMessage } from '../comedy-agent/fix-agent.mjs';
import { renderSummary } from '../comedy-agent/review-engine.mjs';
import { createAppServer } from '../comedy-agent/app.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-agent-strata-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });
const readAll = (req) => new Promise((resolve) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => resolve(b)); });
async function stand(handler) {
  const srv = http.createServer(async (req, res) => { try { await handler(req, res, await readAll(req)); } catch (e) { res.writeHead(500); res.end(String(e)); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

// A stand-in Strata: its model list, and a streamed answer that names the tool it calls in two pieces.
const seen = { bodies: [] };
const strata = await stand((req, res, body) => {
  if (req.url === '/v1/models') return json(res, 200, { object: 'list', data: [{ id: 'qwen4-35b-a3b', object: 'model', owned_by: 'strata', status: { value: 'loaded' }, max_model_len: 262144, architecture: { input_modalities: ['text', 'image'] } }] });
  if (req.url === '/v1/chat/completions') {
    const p = JSON.parse(body); seen.bodies.push(p);
    if (p.response_format && seen.refuseFormat) return json(res, 400, { error: { message: 'response_format is not supported' } });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    if (p.tools) {
      send({ choices: [{ index: 0, delta: { content: 'Reading it. ' } }] });
      send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'read_', arguments: '{"path":' } }] } }] });
      send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: 'file', arguments: '"lib/a.js"}' } }] } }] });
    } else {
      send({ choices: [{ index: 0, delta: { reasoning_content: 'thinking...' } }] });
      send({ choices: [{ index: 0, delta: { content: '{"findings": []}' } }] });
    }
    send({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } });
    res.end('data: [DONE]\n\n');
    return undefined;
  }
  return json(res, 404, { error: { message: 'not found' } });
});
// A plain OpenAI-style server that is not Strata (llama.cpp, say): never listed as Strata.
const notStrata = await stand((req, res) => (req.url === '/v1/models' ? json(res, 200, { data: [{ id: 'llama-3b', status: { value: 'loaded' } }] }) : json(res, 200, { status: 'ok' })));
// A stand-in Ollama with one model.
const ollama = await stand((req, res) => {
  if (req.url === '/api/version') return json(res, 200, { version: '0.40.0' });
  if (req.url === '/api/tags') return json(res, 200, { models: [{ name: 'qwen3.5:4b', size: 3e9, details: { parameter_size: '4B' }, capabilities: ['completion', 'tools'] }] });
  if (req.url === '/api/ps') return json(res, 200, { models: [] });
  return json(res, 404, { error: 'not found' });
});
const down = 'http://127.0.0.1:9'; // nothing listens there

test('usernames: one per model, never shared, checked when saved, and shown instead of the model name', () => {
  const file = path.join(tmp, 'names.json');
  saveConfig({ usernames: { 'qwen3.5:4b': 'comedy-4b' } }, { configPath: file });
  saveConfig({ usernames: { 'gemma4:e4b': '@comedymini' } }, { configPath: file });
  assert.deepEqual(readFileConfig({ configPath: file }).usernames, { 'qwen3.5:4b': 'comedy-4b', 'gemma4:e4b': 'comedymini' }, 'an @ in front is dropped');
  assert.throws(() => saveConfig({ usernames: { 'qwen2.5-coder:7b': 'Comedy-4B' } }, { configPath: file }), /already the username of qwen3\.5:4b/, 'two models never share one (whatever the case)');
  assert.throws(() => saveConfig({ usernames: { 'qwen2.5-coder:7b': 'has space' } }, { configPath: file }), /can't be a username/);
  assert.throws(() => saveConfig({ usernames: { 'qwen2.5-coder:7b': '-dash-first' } }, { configPath: file }), /can't be a username/);
  assert.deepEqual(readFileConfig({ configPath: file }).usernames, { 'qwen3.5:4b': 'comedy-4b', 'gemma4:e4b': 'comedymini' }, 'a refused name saves nothing');
  saveConfig({ usernames: { 'qwen3.5:4b': 'comedy-4b' } }, { configPath: file }); // its own name again is fine
  saveConfig({ usernames: { 'gemma4:e4b': '' } }, { configPath: file });
  assert.deepEqual(readFileConfig({ configPath: file }).usernames, { 'qwen3.5:4b': 'comedy-4b' }, 'an empty name takes it away');
  // a file edited by hand with a shared name: the first model keeps it
  assert.deepEqual(sanitizeConfig({ usernames: { a: 'same', b: 'SAME', c: 'bad name', '': 'x' } }).usernames, { a: 'same' });
  assert.equal(cleanUsername('x'.repeat(40)), '', 'up to 39 characters');

  const conf = sanitizeConfig({ usernames: { 'qwen3.5:4b': 'comedy-4b', 'strata/qwen4-35b-a3b': 'comedy-35b' } });
  assert.equal(displayModel(conf, 'qwen3.5:4b'), 'comedy-4b');
  assert.equal(displayModel(conf, 'gemma4:e4b'), 'gemma4:e4b', 'no username: the full name');
  assert.equal(modelForName(conf, '@Comedy-4b'), 'qwen3.5:4b', 'a username stands for its model');
  assert.equal(hideModelNames(conf, 'Configured model "qwen3.5:4b" is not installed; falling back to "strata/qwen4-35b-a3b".'), 'Configured model "comedy-4b" is not installed; falling back to "comedy-35b".');
  assert.equal(modelServer('strata/qwen4-35b-a3b'), 'Strata'); assert.equal(modelServer('qwen3.5:4b'), 'Ollama');
  // what GitHub gets
  const msg = formatCommitMessage({ summary: 'Fix', model: displayModel(conf, 'strata/qwen4-35b-a3b'), via: modelServer('strata/qwen4-35b-a3b') });
  assert.match(msg, /Generated by comedy-agent\[bot\] with comedy-35b via Strata\./);
  assert.doesNotMatch(msg, /qwen4/);
  const sum = renderSummary({ sha: 'a'.repeat(40), files: [{}], reviewers: ['automated', 'model'], models: { reviewer: 'comedy-4b', verifier: 'comedy-4b' }, via: 'Strata' });
  assert.match(sum, /model: `comedy-4b`/); assert.match(sum, /Reviewed by Comedy Agent via Strata and automated checks\./);
  // a role set to a username picks that model
  const pick = pickModel({ config: sanitizeConfig({ usernames: { 'qwen3.5:4b': 'comedy-4b' }, models: { reviewer: 'comedy-4b' } }), role: 'reviewer', models: [{ name: 'gemma4:e4b', capabilities: [] }, { name: 'qwen3.5:4b', capabilities: [] }] });
  assert.equal(pick.model, 'qwen3.5:4b'); assert.equal(pick.fallbackUsed, false);
});

test("Strata's address: on by default at 127.0.0.1:8080, empty turns it off, an environment variable can set it", () => {
  assert.equal(sanitizeConfig({}).strataUrl, DEFAULT_STRATA_URL);
  assert.equal(sanitizeConfig({ strataUrl: '' }).strataUrl, '');
  assert.equal(sanitizeConfig({ strataUrl: 'http://localhost:9000/v1' }).strataUrl, 'http://localhost:9000');
  assert.equal(loadConfig({ configPath: path.join(tmp, 'none.json'), env: { COMEDY_AGENT_STRATA_URL: 'http://127.0.0.1:8181' } }).strataUrl, 'http://127.0.0.1:8181');
});

test("Strata's models are listed beside Ollama's as strata/<model>, alone when Ollama is down, never from a server that isn't Strata", async () => {
  const s = await listStrataModels(strata);
  assert.deepEqual(s.map((m) => [m.name, m.remoteName, m.contextLength, m.capabilities.join(','), m.loaded]), [['strata/qwen4-35b-a3b', 'qwen4-35b-a3b', 262144, 'completion,tools,vision', true]]);
  assert.deepEqual(await listStrataModels(notStrata), [], 'llama.cpp on the same kind of address is not Strata');
  assert.deepEqual(await listStrataModels(down), [], 'not running: nothing, no error');
  assert.deepEqual(await listStrataModels(''), [], 'turned off');
  assert.deepEqual((await listModels(ollama, { strataUrl: strata })).map((m) => m.name), ['qwen3.5:4b', 'strata/qwen4-35b-a3b']);
  assert.deepEqual((await listModels(down, { strataUrl: strata })).map((m) => m.name), ['strata/qwen4-35b-a3b'], 'Ollama down: Strata alone');
  await assert.rejects(listModels(down, { strataUrl: down }), 'neither: the Ollama error, as before');
  assert.deepEqual((await listModels(ollama)).map((m) => m.name), ['qwen3.5:4b'], 'without a Strata address, Ollama only (as before)');
});

test('a Strata model is asked through its OpenAI-style API: tool calls with ids, streamed pieces joined, JSON answers', async () => {
  const messages = [
    { role: 'system', content: 'Be brief.' },
    { role: 'user', content: 'Fix it.' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.js' } } }, { function: { name: 'list_files', arguments: {} } }] },
    { role: 'tool', content: 'const a = 1;', tool_name: 'read_file' },
    { role: 'tool', content: 'a.js', tool_name: 'list_files' },
  ];
  const conv = toOpenAiMessages(messages);
  assert.deepEqual(conv[2].tool_calls.map((c) => [c.id, c.function.name, c.function.arguments]), [['call_1', 'read_file', '{"path":"a.js"}'], ['call_2', 'list_files', '{}']]);
  assert.deepEqual(conv.slice(3).map((m) => [m.role, m.tool_call_id]), [['tool', 'call_1'], ['tool', 'call_2']], 'each result names the call it answers');

  const tools = [{ type: 'function', function: { name: 'read_file', description: 'read', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }];
  const r = await chat({ baseUrl: down, strataUrl: strata, model: 'strata/qwen4-35b-a3b', messages, tools, timeoutMs: 10000 });
  const sent = seen.bodies.at(-1);
  assert.equal(sent.model, 'qwen4-35b-a3b', 'Strata gets its own model name');
  assert.equal(sent.stream, true);
  assert.equal(sent.messages[3].tool_call_id, 'call_1');
  assert.equal(r.content, 'Reading it. ');
  assert.deepEqual(r.toolCalls.map((t) => [t.name, t.arguments]), [['read_file', { path: 'lib/a.js' }]], 'pieces of one call are joined');
  assert.equal(r.model, 'strata/qwen4-35b-a3b'); assert.equal(r.promptTokens, 12); assert.equal(r.completionTokens, 5);

  const schema = { type: 'object', properties: { findings: { type: 'array' } } };
  const j = await chat({ baseUrl: down, strataUrl: strata, model: 'strata/qwen4-35b-a3b', messages: [{ role: 'user', content: 'Review.' }], schema, timeoutMs: 10000 });
  assert.deepEqual(seen.bodies.at(-1).response_format, { type: 'json_object' });
  assert.equal(j.content, '{"findings": []}'); assert.equal(j.thinking, 'thinking...');
  seen.refuseFormat = true;
  const again = await chat({ baseUrl: down, strataUrl: strata, model: 'strata/qwen4-35b-a3b', messages: [{ role: 'user', content: 'Review.' }], schema, timeoutMs: 10000 });
  seen.refuseFormat = false;
  assert.equal(again.content, '{"findings": []}', 'a server that refuses response_format is asked again without it');
  assert.equal(seen.bodies.at(-1).response_format, undefined);
});

test('the Comedy Agent app lists Strata models and saves usernames, refusing one that another model has', async () => {
  const cfgPath = path.join(tmp, 'app.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ ollamaUrl: ollama, strataUrl: strata }));
  const { server } = createAppServer({
    configPath: cfgPath, repoDir: tmp, env: {},
    listPrsImpl: async () => ({ ok: true, prs: [], error: '' }), listRunnersImpl: async () => ({ ok: true, runners: [], error: '' }),
    checkAppSecretsImpl: async () => ({ ok: true, configured: false }), getServiceStatusImpl: async () => ({ runnerFound: false }),
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const H = { 'content-type': 'application/json', 'x-comedy-agent': '1' };
  const st = await (await fetch(`${base}/api/state`)).json();
  assert.deepEqual(st.models.map((m) => m.name), ['qwen3.5:4b', 'strata/qwen4-35b-a3b']);
  assert.deepEqual(st.strata, { ok: true, url: strata, count: 1 });
  const pickStrata = await fetch(`${base}/api/select-model`, { method: 'POST', headers: H, body: JSON.stringify({ role: 'reviewer', model: 'strata/qwen4-35b-a3b' }) });
  assert.equal(pickStrata.status, 200, 'a Strata model can be picked for a role');
  const one = await fetch(`${base}/api/username`, { method: 'POST', headers: H, body: JSON.stringify({ model: 'strata/qwen4-35b-a3b', username: 'comedy-35b' }) });
  assert.equal(one.status, 200); assert.equal((await one.json()).username, 'comedy-35b');
  const clash = await fetch(`${base}/api/username`, { method: 'POST', headers: H, body: JSON.stringify({ model: 'qwen3.5:4b', username: 'COMEDY-35B' }) });
  assert.equal(clash.status, 400); assert.match((await clash.json()).error, /already the username of strata\/qwen4-35b-a3b/);
  const noHeader = await fetch(`${base}/api/username`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3.5:4b', username: 'x' }) });
  assert.notEqual(noHeader.status, 200, "only the app's own page can change it");
  assert.deepEqual(readFileConfig({ configPath: cfgPath }).usernames, { 'strata/qwen4-35b-a3b': 'comedy-35b' });
});

// ------------------------------------------------------------------------------------------------ starting Strata
// A Strata that isn't running yet: a stand-in server comes up on its port once something "starts" it.
const { ensureStrata, prepareStrataStart, neededStrataModel, STRATA_TASK } = await import('../comedy-agent/strata.mjs');
const { resolveRoleModel } = await import('../comedy-agent/fix-agent.mjs');
const freePort = () => new Promise((resolve) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const q = s.address().port; s.close(() => resolve(q)); }); });
async function lateStrata(port) {
  const srv = http.createServer((req, res) => {
    if (req.url === '/v1/models') return json(res, 200, { object: 'list', data: [{ id: 'qwen4-35b-a3b', object: 'model', owned_by: 'strata', status: { value: 'loaded' }, max_model_len: 262144 }] });
    if (req.url === '/health') return json(res, 200, { status: 'ok', service: 'strata', loaded: true });
    return json(res, 404, {});
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  closers.push(() => srv.close());
}
// A stand-in for Strata's command line (profile list/show), and its "runtime start" brings the stand-in server up.
const strataBin = path.join(tmp, 'strata-bin'); fs.mkdirSync(strataBin, { recursive: true });
const strataJs = path.join(strataBin, 'strata-cli.mjs');
const strataCmd = path.join(strataBin, process.platform === 'win32' ? 'strata.cmd' : 'strata');
function standInStrataCli(port) {
  fs.writeFileSync(strataJs, `const a = process.argv.slice(2); const out = (o) => process.stdout.write(JSON.stringify(o));
if (a[0] === 'profile' && a[1] === 'list') out({ ok: true, profiles: [{ id: 'launch-qwen4' }] });
else if (a[0] === 'profile' && a[1] === 'show') out({ ok: true, plan: { model_name: 'qwen4-35b-a3b', effective: { host: '127.0.0.1', port: ${port} } } });
`);
  if (process.platform === 'win32') fs.writeFileSync(strataCmd, `@"${process.execPath}" "${strataJs}" %*\r\n`);
  else { fs.writeFileSync(strataCmd, `#!/bin/sh\nexec "${process.execPath}" "${strataJs}" "$@"\n`); fs.chmodSync(strataCmd, 0o755); }
  return { COMEDY_STRATA_CLI: strataCmd };
}
const strataConf = (url, extra = {}) => sanitizeConfig({ ollamaUrl: down, strataUrl: url, models: { default: 'strata/qwen4-35b-a3b' }, ...extra });

test('a review that needs Strata starts it (as you: strata runtime start) and waits for the model', { timeout: 20000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`;
  const env = standInStrataCli(port);
  assert.equal(neededStrataModel(strataConf(url), 'reviewer'), 'strata/qwen4-35b-a3b');
  assert.equal(neededStrataModel(sanitizeConfig({ models: { default: 'qwen3.5:4b' } }), 'reviewer'), '', 'an Ollama model needs no Strata');
  assert.deepEqual(await ensureStrata(sanitizeConfig({ models: { default: 'qwen3.5:4b' } }), { env }), { needed: false, ready: false, started: false });
  const started = [];
  const lines = [];
  const r = await ensureStrata(strataConf(url), { env, pollMs: 100, log: (m) => lines.push(m), launchImpl: (start) => { started.push(start); lateStrata(port); return { line: 'x' }; } });
  assert.deepEqual(started, [{ strata: 'launch-qwen4' }], 'the profile that serves its port');
  assert.equal(r.ready, true); assert.equal(r.started, true); assert.match(r.how, /strata runtime start --profile launch-qwen4/);
  assert.match(lines.join('\n'), /isn't running .*starting it/); assert.match(lines.join('\n'), /ready after/);
  // already running: nothing is started
  const again = await ensureStrata(strataConf(url), { env, launchImpl: () => { throw new Error('must not start'); } });
  assert.deepEqual(again, { needed: true, ready: true, started: false });
});

test('the Windows runner service (no Strata of its own) starts it through the Scheduled Task; off, missing or stuck says why', { timeout: 20000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`;
  const none = { COMEDY_STRATA_CLI: path.join(tmp, 'no-strata-here') };
  const calls = [];
  const exec = (file, args) => { calls.push([file, ...args].join(' ')); if (args[0] === '/Run') lateStrata(port); return ''; };
  const r = await ensureStrata(strataConf(url, { strataProfile: 'launch-qwen4' }), { env: none, platform: 'win32', exec, pollMs: 100 });
  assert.equal(r.ready, true); assert.match(r.how, /Scheduled Task "Comedy Agent Strata"/);
  assert.deepEqual(calls, [`schtasks.exe /Query /TN ${STRATA_TASK}`, `schtasks.exe /Run /TN ${STRATA_TASK}`]);
  // off in Settings: never started
  const port2 = await freePort();
  const off = await ensureStrata(strataConf(`http://127.0.0.1:${port2}`, { strataAutoStart: false }), { env: none, exec: () => { throw new Error('must not run'); } });
  assert.equal(off.ready, false); assert.match(off.error, /turned off/);
  // no Strata command line and no task: says how to set it up, at once
  const t0 = Date.now();
  const missing = await ensureStrata(strataConf(`http://127.0.0.1:${port2}`), { env: none, platform: 'win32', exec: () => { throw new Error('no task'); } });
  assert.equal(missing.started, false); assert.match(missing.error, /can't start it\. Pick strata\/qwen4-35b-a3b again/); assert.ok(Date.now() - t0 < 5000);
  // started but never ready: gives up after the wait
  const stuck = await ensureStrata(strataConf(`http://127.0.0.1:${port2}`, { strataProfile: 'p' }), { env: none, platform: 'win32', exec: () => '', waitMs: 300, pollMs: 100 });
  assert.equal(stuck.ready, false); assert.equal(stuck.started, true); assert.match(stuck.error, /wasn’t ready after .*signed in to Windows/);
});

test('resolveRoleModel starts Strata for a review whose model is Strata, then lists its model', { timeout: 30000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`;
  const env = { ...standInStrataCli(port), COMEDY_AGENT_STRATA_WAIT_MS: '15000' };
  // (its "runtime start" brings the stand-in up: the stand-in command line is changed to do that here)
  fs.appendFileSync(strataJs, `if (a[0] === 'runtime' && a[1] === 'start') { const { spawn } = await import('node:child_process'); spawn(${JSON.stringify(process.execPath)}, ['-e', ${JSON.stringify(`require('http').createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(q.url === '/health' ? '{"service":"strata","loaded":true}' : '{"data":[{"id":"qwen4-35b-a3b","owned_by":"strata","status":{"value":"loaded"}}]}'); }).listen(${port}, '127.0.0.1'); setTimeout(() => process.exit(0), 20000);`)}], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); }\n`);
  const lines = [];
  const r = await resolveRoleModel(strataConf(url), 'reviewer', { env, log: (m) => lines.push(m) });
  assert.equal(r.model, 'strata/qwen4-35b-a3b');
  assert.match(lines.join('\n'), /starting it \(strata runtime start --profile launch-qwen4\)/);
  assert.deepEqual(r.warnings.filter((w) => /Strata/.test(w)), [], 'no warning once it is up');
});

test('picking a Strata model sets up its start: the profile, and on Windows the Scheduled Task that runs it as you', async () => {
  const port = await freePort();
  const env = standInStrataCli(port);
  const conf = sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}` });
  const linux = await prepareStrataStart(conf, { env, platform: 'linux', exec: () => { throw new Error('nothing to make'); } });
  assert.deepEqual(linux, { ok: true, profile: 'launch-qwen4' }, 'the runner runs as you there');
  const ps = [];
  const dir = path.join(tmp, 'agent-home');
  const win = await prepareStrataStart(conf, { env, platform: 'win32', dir, exec: (file, args) => { ps.push([file, args.at(-1)]); return ''; } });
  assert.equal(win.ok, true); assert.equal(win.task, STRATA_TASK);
  const js = fs.readFileSync(win.script, 'utf8');
  assert.doesNotThrow(() => new Function(js), 'the script is valid JScript/JavaScript');
  assert.match(js, /runtime start --profile launch-qwen4 --quiet/); assert.match(js, /, 0, false\)/, 'hidden, not waited for');
  assert.equal(ps[0][0], 'powershell.exe');
  assert.match(ps[0][1], /Register-ScheduledTask -TaskName 'Comedy Agent Strata'/); assert.match(ps[0][1], /-Execute 'wscript\.exe'/); assert.doesNotMatch(ps[0][1], /-User|-Password|Highest/, 'it runs as you, no password, no admin');
  const noCli = await prepareStrataStart(conf, { env: { COMEDY_STRATA_CLI: path.join(tmp, 'nothing') }, platform: 'win32' });
  assert.equal(noCli.ok, false); assert.match(noCli.error, /not found on this PC/);
});

test('the Comedy Agent app sets up the Strata start when a Strata model is picked, and says how a review would start it', async () => {
  const cfgPath = path.join(tmp, 'app-start.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ ollamaUrl: ollama, strataUrl: strata }));
  const prepared = [];
  const { server } = createAppServer({
    configPath: cfgPath, repoDir: tmp, env: {},
    listPrsImpl: async () => ({ ok: true, prs: [], error: '' }), listRunnersImpl: async () => ({ ok: true, runners: [], error: '' }),
    checkAppSecretsImpl: async () => ({ ok: true, configured: false }), getServiceStatusImpl: async () => ({ runnerFound: false }),
    prepareStrataImpl: async (c) => { prepared.push(c.strataUrl); return { ok: true, profile: 'launch-qwen4', task: STRATA_TASK }; },
    strataTaskImpl: () => true,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const H = { 'content-type': 'application/json', 'x-comedy-agent': '1' };
  const ollamaPick = await (await fetch(`${base}/api/select-model`, { method: 'POST', headers: H, body: JSON.stringify({ role: 'default', model: 'qwen3.5:4b' }) })).json();
  assert.equal(ollamaPick.strataStart, undefined, 'an Ollama model needs nothing');
  const pick = await (await fetch(`${base}/api/select-model`, { method: 'POST', headers: H, body: JSON.stringify({ role: 'reviewer', model: 'strata/qwen4-35b-a3b' }) })).json();
  assert.deepEqual(pick.strataStart, { ok: true, profile: 'launch-qwen4', task: STRATA_TASK });
  assert.deepEqual(prepared, [strata]);
  assert.equal(readFileConfig({ configPath: cfgPath }).strataProfile, 'launch-qwen4', 'the profile is saved for the runner');
  const st = await (await fetch(`${base}/api/state`)).json();
  assert.deepEqual(st.strata.start, { autoStart: true, profile: 'launch-qwen4', task: process.platform === 'win32' ? true : null });
  const off = await (await fetch(`${base}/api/config`, { method: 'POST', headers: H, body: JSON.stringify({ strataAutoStart: false }) })).json();
  assert.equal(off.config.strataAutoStart, false);
});

// ------------------------------------------------------------------------------------------------ background boot service & full app settings
const {
  installStrataBackgroundServiceSync,
  removeStrataBackgroundService,
  getStrataBackgroundStatus,
  wakeStrata,
  STRATA_LAUNCHD_LABEL,
  STRATA_SYSTEMD_UNIT,
} = await import('../comedy-agent/strata.mjs');
const { installService } = await import('../comedy-agent/install-service.mjs');
const { spawnSync } = await import('node:child_process');
const { fileURLToPath } = await import('node:url');

test('Strata background auto-start registers across Windows (AtLogOn + wake), macOS (LaunchAgent), and Linux (systemd user + XDG fallback)', () => {
  const port = 18080;
  const env = standInStrataCli(port);
  const homeDir = path.join(tmp, 'bg-home');
  const agentDir = path.join(homeDir, '.comedy-agent');
  fs.mkdirSync(agentDir, { recursive: true });

  // Windows: AtLogOn trigger without -User/-Password/Highest, and removable
  const winPs = [];
  const winExec = (file, args) => { winPs.push([file, ...args]); return ''; };
  const winOn = installStrataBackgroundServiceSync(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}`, strataProfile: 'launch-qwen4', strataStartOnBoot: true }),
    { env, platform: 'win32', homeDir, dir: agentDir, exec: winExec },
  );
  assert.equal(winOn.ok, true);
  assert.equal(winOn.kind, 'scheduled-task');
  assert.equal(winOn.atLogon, true);
  assert.match(winPs[0].at(-1), /New-ScheduledTaskTrigger -AtLogOn/);
  assert.match(winPs[0].at(-1), /-Trigger \$t/);
  assert.doesNotMatch(winPs[0].at(-1), /-User|-Password|Highest/);
  assert.equal(fs.existsSync(path.join(agentDir, 'start-strata.js')), true);

  const winOff = installStrataBackgroundServiceSync(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}`, strataProfile: 'launch-qwen4', strataStartOnBoot: false }),
    { env, platform: 'win32', homeDir, dir: agentDir, exec: winExec },
  );
  assert.equal(winOff.ok, true);
  assert.equal(winOff.atLogon, false);
  assert.doesNotMatch(winPs[1].at(-1), /-Trigger \$t/);

  const winStPs = [];
  const winSt = getStrataBackgroundStatus({}, {
    env, platform: 'win32', homeDir, dir: agentDir,
    exec: (file, args) => { winStPs.push(args.at(-1)); return '{"exists":true,"state":"Ready","atLogon":true}'; },
  });
  assert.equal(winSt.installed, true);
  assert.equal(winSt.atLogon, true);
  assert.equal(winSt.profile, 'launch-qwen4');
  assert.doesNotMatch(winStPs[0], /\};\s*else\b/, 'PowerShell if/else must never have a semicolon before else');
  assert.doesNotMatch(winStPs[0], /"/, 'PowerShell -Command query uses single quotes so Windows CLI never strips double quotes');

  const winRm = removeStrataBackgroundService({ platform: 'win32', homeDir, dir: agentDir, exec: winExec });
  assert.equal(winRm.ok, true);
  assert.equal(fs.existsSync(path.join(agentDir, 'start-strata.js')), false);

  // macOS: LaunchAgent plist with RunAtLoad=true
  const macCalls = [];
  const macExec = (file, args) => { macCalls.push([file, ...args].join(' ')); return ''; };
  const macRes = installStrataBackgroundServiceSync(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}`, strataProfile: 'launch-qwen4', strataStartOnBoot: true }),
    { env, platform: 'darwin', homeDir, dir: agentDir, exec: macExec },
  );
  assert.equal(macRes.ok, true);
  assert.equal(macRes.kind, 'launchd');
  assert.equal(macRes.name, STRATA_LAUNCHD_LABEL);
  const plistXml = fs.readFileSync(macRes.plistPath, 'utf8');
  assert.match(plistXml, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(plistXml, /<string>launch-qwen4<\/string>/);
  assert.ok(macCalls.some((c) => c.includes('launchctl load -w')));
  const macSt = getStrataBackgroundStatus({}, { env, platform: 'darwin', homeDir, dir: agentDir, exec: macExec });
  assert.equal(macSt.installed, true);
  assert.equal(macSt.atLogon, true);
  assert.equal(macSt.profile, 'launch-qwen4');
  removeStrataBackgroundService({ platform: 'darwin', homeDir, dir: agentDir, exec: macExec });
  assert.equal(fs.existsSync(macRes.plistPath), false);

  // Linux: systemd --user unit, plus XDG autostart fallback when systemctl fails
  const xdg = path.join(homeDir, '.config');
  const linEnv = { ...env, XDG_CONFIG_HOME: xdg };
  const linCalls = [];
  const linExec = (file, args) => { linCalls.push([file, ...args].join(' ')); return 'enabled\n'; };
  const linRes = installStrataBackgroundServiceSync(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}`, strataProfile: 'launch-qwen4', strataStartOnBoot: true }),
    { env: linEnv, platform: 'linux', homeDir, dir: agentDir, exec: linExec },
  );
  assert.equal(linRes.ok, true);
  assert.equal(linRes.kind, 'systemd-user');
  assert.equal(linRes.name, STRATA_SYSTEMD_UNIT);
  assert.match(fs.readFileSync(linRes.unitPath, 'utf8'), /WantedBy=default\.target/);
  assert.ok(linCalls.some((c) => c.includes('systemctl --user enable')));
  const linSt = getStrataBackgroundStatus({}, { env: linEnv, platform: 'linux', homeDir, dir: agentDir, exec: linExec });
  assert.equal(linSt.installed, true);
  assert.equal(linSt.atLogon, true);
  removeStrataBackgroundService({ platform: 'linux', env: linEnv, homeDir, dir: agentDir, exec: linExec });
  assert.equal(fs.existsSync(linRes.unitPath), false);

  const linFallback = installStrataBackgroundServiceSync(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${port}`, strataProfile: 'launch-qwen4', strataStartOnBoot: true }),
    { env: linEnv, platform: 'linux', homeDir, dir: agentDir, exec: () => { throw new Error('no systemd user bus'); } },
  );
  assert.equal(linFallback.ok, true);
  assert.equal(linFallback.kind, 'autostart');
  assert.equal(fs.existsSync(linRes.unitPath), false, 'stale systemd unit removed before XDG fallback');
  assert.match(fs.readFileSync(linFallback.unitPath, 'utf8'), /X-GNOME-Autostart-enabled=true/);
  assert.equal(getStrataBackgroundStatus({}, { env: linEnv, platform: 'linux', homeDir, dir: agentDir, exec: () => { throw new Error('no bus'); } }).kind, 'autostart');
  removeStrataBackgroundService({ platform: 'linux', env: linEnv, homeDir, dir: agentDir, exec: () => '' });
});

test('installService sets up Strata background auto-start alongside the runner service and honors config.runnerDir', () => {
  const svcTmp = fs.mkdtempSync(path.join(tmp, 'svc-strata-'));
  const runnerDir = path.join(svcTmp, 'custom-runner');
  const homeDir = path.join(svcTmp, 'home');
  const cfgPath = path.join(homeDir, '.comedy-agent', 'config.json');
  fs.mkdirSync(path.join(runnerDir, 'bin'), { recursive: true });
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(path.join(runnerDir, '.runner'), JSON.stringify({ agentId: 7, agentName: 'comedy-agent-win', gitHubUrl: 'https://github.com/1-7x2/comedy-harness' }));
  fs.writeFileSync(path.join(runnerDir, 'bin', 'RunnerService.exe'), '');
  saveConfig({ strataProfile: 'launch-qwen4', strataStartOnBoot: true, runnerDir }, { configPath: cfgPath });

  const env = standInStrataCli(8080);
  const commands = [];
  const mockExec = (file, args) => {
    commands.push([file, ...args].join(' '));
    const joined = args.join(' ');
    if (joined.includes('Get-Service')) return '{"exists":true,"name":"actions.runner.1-7x2-comedy-harness.comedy-agent-win","status":"Running","startType":"Automatic"}';
    if (joined.includes('Get-ScheduledTask')) return '{"exists":false,"state":""}';
    if (joined.includes('Runner.Listener')) return '0';
    return '';
  };
  const res = installService({ configPath: cfgPath, platform: 'win32', env, homeDir, exec: mockExec });
  assert.equal(res.ok, true);
  assert.equal(res.alreadyRunning, true);
  assert.equal(res.runnerDir, runnerDir, 'honored saved config.runnerDir');
  assert.equal(res.strata.ok, true);
  assert.equal(res.strata.atLogon, true);
  assert.match(res.message, /Comedy Agent Strata/);
  assert.ok(commands.some((c) => c.includes('Register-ScheduledTask') && c.includes('New-ScheduledTaskTrigger -AtLogOn')));
});

test('Comedy Agent app exposes every setting, easy offline/online model usernames, Strata background routes, and safe DOM UI', async () => {
  const cfgPath = path.join(tmp, 'full-settings.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ ollamaUrl: ollama, strataUrl: down, botName: 'comedy-agent[bot]', botEmail: '123+comedy-agent[bot]@users.noreply.github.com' }));
  const calls = { woke: [], stopped: [], installedBg: [], removedBg: [], clearedVars: [] };
  const { server } = createAppServer({
    configPath: cfgPath, repoDir: tmp, env: {},
    listPrsImpl: async () => ({ ok: true, prs: [], error: '' }),
    listRunnersImpl: async () => ({ ok: true, runners: [], error: '' }),
    checkAppSecretsImpl: async () => ({ ok: true, configured: false }),
    getServiceStatusImpl: async () => ({ runnerFound: false }),
    listStrataProfilesImpl: async () => ({ cliFound: true, cli: 'strata', profiles: [{ id: 'launch-qwen4', model: 'qwen4-35b-a3b', url: 'http://127.0.0.1:8080' }], error: '' }),
    getStrataBgImpl: async (c) => ({ platform: process.platform, kind: 'scheduled-task', name: STRATA_TASK, cliFound: true, installed: true, atLogon: c.strataStartOnBoot, state: 'Ready', profile: c.strataProfile || 'launch-qwen4' }),
    installStrataBgImpl: async (c, opts) => { calls.installedBg.push({ profile: c.strataProfile, boot: c.strataStartOnBoot, opts }); return { ok: true, profile: c.strataProfile || 'launch-qwen4', atLogon: c.strataStartOnBoot, message: 'Installed Strata background task' }; },
    removeStrataBgImpl: async () => { calls.removedBg.push(true); return { ok: true, message: 'Removed task' }; },
    wakeStrataImpl: async (c) => { calls.woke.push(c.strataProfile); return { ok: true, started: true, profile: c.strataProfile || 'launch-qwen4', how: 'strata runtime start' }; },
    stopStrataImpl: async (c) => { calls.stopped.push(c.strataProfile); return { ok: true, profile: c.strataProfile || 'launch-qwen4' }; },
    prepareStrataImpl: async (c) => ({ ok: true, profile: c.strataProfile || 'launch-qwen4', task: STRATA_TASK }),
    clearVarsImpl: async () => { calls.clearedVars.push(true); return ['COMEDY_AGENT_MODEL']; },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const H = { 'content-type': 'application/json', 'x-comedy-agent': '1' };

  // Full settings save + validation
  const badPort = await fetch(`${base}/api/config`, { method: 'POST', headers: H, body: JSON.stringify({ port: 80 }) });
  assert.equal(badPort.status, 400);
  const badTools = await fetch(`${base}/api/config`, { method: 'POST', headers: H, body: JSON.stringify({ reviewTools: 'nope' }) });
  assert.equal(badTools.status, 400);
  const badTemp = await fetch(`${base}/api/config`, { method: 'POST', headers: H, body: JSON.stringify({ temperature: 9 }) });
  assert.equal(badTemp.status, 400);

  const savedAll = await (await fetch(`${base}/api/config`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      strataStartOnBoot: true,
      strataProfile: 'launch-qwen4',
      strataWaitMs: 420000,
      reviewMode: 'deep',
      reviewTools: 'on',
      autoFix: false,
      thinking: 'on',
      numCtx: 131072,
      temperature: 0.25,
      timeoutMs: 180000,
      port: 17425,
      runnerDir: 'D:\\my-runner',
      syncStrataBackground: true,
    }),
  })).json();
  assert.equal(savedAll.ok, true);
  assert.equal(savedAll.config.strataStartOnBoot, true);
  assert.equal(savedAll.config.strataProfile, 'launch-qwen4');
  assert.equal(savedAll.config.strataWaitMs, 420000);
  assert.equal(savedAll.config.reviewTools, 'on');
  assert.equal(savedAll.config.temperature, 0.25);
  assert.equal(savedAll.config.timeoutMs, 180000);
  assert.equal(savedAll.config.port, 17425);
  assert.equal(savedAll.config.runnerDir, 'D:\\my-runner');
  assert.equal(calls.installedBg.length, 1);

  // Offline saved Strata profile model can be selected & woken, and given a username even while Strata is stopped
  const pickOffline = await (await fetch(`${base}/api/select-model`, {
    method: 'POST', headers: H, body: JSON.stringify({ role: 'reviewer', model: 'strata/qwen4-35b-a3b', wake: true }),
  })).json();
  assert.equal(pickOffline.ok, true);
  assert.equal(pickOffline.model, 'strata/qwen4-35b-a3b');
  assert.equal(calls.woke.length, 1);

  const unameOffline = await (await fetch(`${base}/api/username`, {
    method: 'POST', headers: H, body: JSON.stringify({ model: 'strata/qwen4-35b-a3b', username: '@comedy-35b' }),
  })).json();
  assert.equal(unameOffline.ok, true);
  assert.equal(unameOffline.username, 'comedy-35b');

  // Strata routes + CSRF checks
  assert.equal((await fetch(`${base}/api/strata/wake`, { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/api/strata/background`, { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/api/config/reset`, { method: 'POST', body: '{}' })).status, 403);

  const sStatus = await (await fetch(`${base}/api/strata/status`)).json();
  assert.equal(sStatus.ok, true);
  assert.equal(sStatus.cliFound, true);
  assert.equal(sStatus.profiles[0].id, 'launch-qwen4');
  assert.equal(sStatus.background.installed, true);

  assert.equal((await (await fetch(`${base}/api/strata/wake`, { method: 'POST', headers: H, body: '{}' })).json()).ok, true);
  assert.equal((await fetch(`${base}/api/strata/stop`, { method: 'POST', headers: H, body: JSON.stringify({ profile: 'bad;rm' }) })).status, 400);
  assert.equal((await (await fetch(`${base}/api/strata/stop`, { method: 'POST', headers: H, body: '{}' })).json()).ok, true);
  assert.equal((await (await fetch(`${base}/api/strata/background`, { method: 'POST', headers: H, body: JSON.stringify({ action: 'remove' }) })).json()).ok, true);
  assert.equal(calls.removedBg.length, 1);

  const clearVars = await (await fetch(`${base}/api/sync-github-vars`, { method: 'POST', headers: H, body: JSON.stringify({ clear: true }) })).json();
  assert.equal(clearVars.ok, true);
  assert.deepEqual(clearVars.removed, ['COMEDY_AGENT_MODEL']);

  // Reset keeps bot identity & usernames when requested
  const resetRes = await (await fetch(`${base}/api/config/reset`, {
    method: 'POST', headers: H, body: JSON.stringify({ keepIdentity: true, keepUsernames: true }),
  })).json();
  assert.equal(resetRes.ok, true);
  assert.equal(resetRes.config.reviewMode, 'hybrid');
  assert.equal(resetRes.config.port, 17420);
  assert.equal(resetRes.config.botName, 'comedy-agent[bot]');
  assert.deepEqual(resetRes.config.usernames, { 'strata/qwen4-35b-a3b': 'comedy-35b' });

  // Static UI checks: zero innerHTML, contains usernames & all new settings controls
  const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../comedy-agent/ui');
  const clientJs = fs.readFileSync(path.join(uiDir, 'client.js'), 'utf8');
  assert.doesNotMatch(clientJs, /\.innerHTML\s*=/);
  const indexHtml = fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8');
  for (const id of ['uname-add-model', 'uname-add-value', 'cfg-strata-boot', 'cfg-strata-profile', 'cfg-strata-wait', 'cfg-review-mode', 'cfg-review-tools', 'cfg-temperature', 'cfg-timeout', 'cfg-port', 'cfg-runner-dir']) {
    assert.ok(indexHtml.includes(`id="${id}"`), `UI missing #${id}`);
  }

  // CLI help includes new strata and config commands
  const cliPath = path.resolve(uiDir, '..', 'cli.mjs');
  const help = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8', windowsHide: true });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /\bstrata\b/);
  assert.match(help.stdout, /\bconfig\b/);

  // wakeStrata non-blocking helper starts stand-in Strata
  const wakePort = await freePort();
  const wakeEnv = standInStrataCli(wakePort);
  const launched = [];
  const wRes = await wakeStrata(
    sanitizeConfig({ strataUrl: `http://127.0.0.1:${wakePort}` }),
    { env: wakeEnv, launchImpl: (s) => { launched.push(s); return { line: 'strata' }; } },
  );
  assert.equal(wRes.ok, true);
  assert.equal(wRes.started, true);
  assert.deepEqual(launched, [{ strata: 'launch-qwen4' }]);
});

test('Comedy Agent leaves Strata alone when every role uses an Ollama or cloud model: no wake when the app opens, no sign-in task', async () => {
  const { strataMayBeUsed } = await import('../comedy-agent/strata.mjs');
  const { startApp } = await import('../comedy-agent/app.mjs');
  assert.equal(strataMayBeUsed(sanitizeConfig({ models: { default: 'comedy:4b' } })), false, 'every role falls back to an Ollama model');
  assert.equal(strataMayBeUsed(sanitizeConfig({ models: { default: 'cloud/openai/gpt-x' } })), false);
  assert.equal(strataMayBeUsed(sanitizeConfig({ models: { default: 'comedy:4b', fixer: 'strata/qwen4-35b-a3b' } })), true);
  assert.equal(strataMayBeUsed(sanitizeConfig({ models: { default: 'strata/qwen4-35b-a3b' } })), true);
  assert.equal(strataMayBeUsed(sanitizeConfig({ usernames: { 'strata/qwen4-35b-a3b': 'big-q' }, models: { default: 'comedy:4b', verifier: 'big-q' } })), true, 'a username stands for its model');
  assert.equal(strataMayBeUsed(sanitizeConfig({ models: { reviewer: 'comedy:4b' } })), true, 'a role that picks by itself may pick a Strata model');

  // The app opens with autoWakeStrata, and no role uses Strata: nothing asks Strata anything.
  const port = await freePort();
  const appCfg = path.join(tmp, 'no-strata-role.json');
  fs.writeFileSync(appCfg, JSON.stringify({ ollamaUrl: down, strataUrl: `http://127.0.0.1:${port}`, models: { default: 'comedy:4b' } }));
  const asked = [];
  const app = await startApp({
    port: 0, openBrowser: false, autoWakeStrata: true, configPath: appCfg, repoDir: tmp,
    env: standInStrataCli(port), fetchImpl: async (u) => { asked.push(String(u)); throw new Error('offline'); },
  });
  try {
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(asked.filter((u) => u.includes(`:${port}`)), [], 'Strata was not woken');
  } finally { await new Promise((r) => app.server.close(r)); }

  // update.bat's install-service: no role uses Strata, so the task an earlier install made is taken away.
  const svcTmp = fs.mkdtempSync(path.join(tmp, 'svc-no-strata-'));
  const runnerDir = path.join(svcTmp, 'runner');
  const homeDir = path.join(svcTmp, 'home');
  const cfgPath = path.join(homeDir, '.comedy-agent', 'config.json');
  fs.mkdirSync(path.join(runnerDir, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(runnerDir, '.runner'), JSON.stringify({ agentId: 7, agentName: 'comedy-agent-win', gitHubUrl: 'https://github.com/1-7x2/comedy-harness' }));
  fs.writeFileSync(path.join(runnerDir, 'bin', 'RunnerService.exe'), '');
  saveConfig({ strataProfile: 'launch-qwen4', strataStartOnBoot: true, runnerDir, models: { default: 'comedy:4b' } }, { configPath: cfgPath });
  fs.writeFileSync(path.join(homeDir, '.comedy-agent', 'start-strata.js'), '// made by an earlier install\n');
  const commands = [];
  const mockExec = (file, args) => {
    commands.push([file, ...args].join(' '));
    const joined = args.join(' ');
    if (joined.includes('Get-Service')) return '{"exists":true,"name":"actions.runner.1-7x2-comedy-harness.comedy-agent-win","status":"Running","startType":"Automatic"}';
    if (joined.includes('Get-ScheduledTask')) return '{"exists":true,"state":"Ready","atLogon":true}';
    if (joined.includes('Runner.Listener')) return '0';
    return '';
  };
  const dry = installService({ configPath: cfgPath, platform: 'win32', env: standInStrataCli(8080), homeDir, exec: mockExec, dryRun: true });
  assert.equal(dry.strata.skipped, true);
  assert.equal(commands.some((c) => c.includes('Unregister-ScheduledTask')), false, 'a dry run takes nothing away');
  const res = installService({ configPath: cfgPath, platform: 'win32', env: standInStrataCli(8080), homeDir, exec: mockExec });
  assert.equal(res.ok, true);
  assert.equal(res.strata.skipped, true);
  assert.match(res.strata.reason, /No Comedy Agent role uses a Strata model/);
  assert.ok(commands.some((c) => c.includes("Unregister-ScheduledTask -TaskName 'Comedy Agent Strata'")));
  assert.equal(commands.some((c) => c.includes('New-ScheduledTaskTrigger')), false, 'no task is made');
  assert.equal(fs.existsSync(path.join(homeDir, '.comedy-agent', 'start-strata.js')), false);
});
