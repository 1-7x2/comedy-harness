// Comedy Agent's API keys (scripts/comedy-agent/keys.mjs, cloud.mjs): where a key is kept, what the app gives away about
// it (its last four characters), how cloud models are asked (OpenAI-style and the Messages API), and that a paid model
// only runs when a role is set to it. Stand-in servers, made-up keys and a temp config: no real provider, no real
// ~/.comedy-agent, no real Ollama.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloudParts, isCloudModel, loadConfig, modelServer, saveConfig, sanitizeConfig } from '../comedy-agent/config.mjs';
import { cleanBaseUrl, getConnection, keysPath, listConnections, readKey, removeKey, saveKey } from '../comedy-agent/keys.mjs';
import { chatCloud, claudeHistory, cleanProviderText, cloudModelForRole, listCloudModels, openAiHistory, partToDrop, providerChoices, providerError, retryWait } from '../comedy-agent/cloud.mjs';
import { chat, detectModelTier, pickModel } from '../comedy-agent/ollama.mjs';
import { createToolbox, ctxLimit, resolveRoleModel, runToolLoop } from '../comedy-agent/fix-agent.mjs';
import { runPr } from '../comedy-agent/review-engine.mjs';
import { createAppServer } from '../comedy-agent/app.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-agent-keys-'));
const closers = [];
test.after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const KEY = 'made-up-key-for-checks-9Zq7';
const down = 'http://127.0.0.1:9'; // nothing listens there
let dirs = 0;
const newConfig = () => { const d = path.join(tmp, `c${++dirs}`); fs.mkdirSync(d); return path.join(d, 'config.json'); };
const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of events) res.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`); res.end(); };
// A stand-in provider: handler(req, res, body, n) gets the parsed body and the number of the request.
async function stand(handler) {
  const seen = [];
  const s = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => { const body = b ? JSON.parse(b) : null; seen.push({ url: req.url, headers: req.headers, body }); handler(req, res, body, seen.length); });
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  closers.push(() => { s.closeAllConnections?.(); s.close(); });
  return { url: `http://127.0.0.1:${s.address().port}`, seen };
}
const say = (text, usage = { prompt_tokens: 12, completion_tokens: 3 }) => [{ choices: [{ delta: { content: text } }] }, { choices: [], usage }, '[DONE]'];

test('a key is kept apart from the settings, never readable as it was typed on Windows, and only its end is shown', async () => {
  const configPath = newConfig(); const file = keysPath({ configPath });
  assert.equal(file, path.join(path.dirname(configPath), 'keys.json'));
  assert.equal(keysPath({ env: { COMEDY_AGENT_CONFIG: configPath } }), file, 'the runner finds it through COMEDY_AGENT_CONFIG');
  const conn = await saveKey(file, { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1/', key: `  ${KEY}\n` });
  assert.deepEqual([conn.hint, conn.hasKey, conn.baseUrl], ['9Zq7', true, 'https://openrouter.ai/api/v1']);
  assert.equal(JSON.stringify(listConnections(file)).includes(KEY.slice(0, 12)), false);
  const raw = fs.readFileSync(file, 'utf8');
  if (process.platform === 'win32') {
    assert.equal(raw.includes(KEY), false, 'encrypted'); assert.match(raw, /"key": "dpapi-pc:/);
    const acl = spawnSync('icacls', [file], { encoding: 'utf8' }).stdout;
    assert.doesNotMatch(acl, /\(I\)/, 'nothing inherited'); assert.equal((acl.match(/:\(F\)/g) || []).length, 3, 'you, SYSTEM and Administrators');
  } else assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(await readKey(file, 'openrouter'), KEY);
  // Read by another process too (the runner is one, with another account).
  const other = spawnSync(process.execPath, ['--input-type=module', '-e', "const { readKey } = await import(process.argv[1]); process.stdout.write(await readKey(process.argv[2], 'openrouter'));", new URL('../comedy-agent/keys.mjs', import.meta.url).href, file], { encoding: 'utf8' });
  assert.equal(other.stdout, KEY, other.stderr);
  await saveKey(file, { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', key: 'another-made-up-key-1' });
  assert.equal(removeKey(file, 'openrouter'), true); assert.equal(removeKey(file, 'openrouter'), false);
  assert.deepEqual(listConnections(file).map((c) => c.id), ['groq']);
  await assert.rejects(saveKey(file, { id: 'groq', baseUrl: 'https://a.test', key: 'two words' }), /no spaces/);
  await assert.rejects(saveKey(file, { id: '__proto__', baseUrl: 'https://a.test', key: 'abc' }), /isn’t a provider/);
  fs.writeFileSync(file, 'not json');
  assert.deepEqual(listConnections(file), [], 'a broken file counts as empty');
});

test('a key only goes to https, this PC or the own network, and to no address with a gap in it', () => {
  assert.equal(cleanBaseUrl('api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(cleanBaseUrl('https://api.example.com/v1/chat/completions?x=1'), 'https://api.example.com/v1');
  for (const ok of ['http://127.0.0.1:1234/v1', 'http://localhost:8000/v1', 'http://192.168.1.20:1234/v1', 'http://my-nas:1234/v1', 'http://10.0.0.4/v1']) assert.equal(cleanBaseUrl(ok), ok);
  for (const bad of ['http://api.example.com/v1', 'http://172.32.0.1/v1', 'http://8.8.8.8/v1', 'ftp://localhost/x']) assert.throws(() => cleanBaseUrl(bad), /https/);
  assert.throws(() => cleanBaseUrl('https://{RESOURCE}.openai.azure.com/openai/v1'), /Replace \{RESOURCE\}/);
  assert.throws(() => cleanBaseUrl('https://me:pw@a.test'), /name or password/); assert.throws(() => cleanBaseUrl(''), /address first/);
});

test('cloud models: their names, what the settings keep about them, and never an automatic pick', () => {
  assert.deepEqual(cloudParts('cloud/openrouter/~anthropic/claude-x:free'), { provider: 'openrouter', model: '~anthropic/claude-x:free' });
  for (const no of ['strata/x', 'mistral:7b', 'cloud/', 'cloud/openai', 'cloud/OpenAI/x', 'cloud/a/b c']) assert.equal(cloudParts(no), null);
  assert.equal(isCloudModel('cloud/a/b'), true); assert.equal(isCloudModel('mistral:7b'), false);
  const name = 'cloud/groq/llama-3.3-70b';
  const conf = sanitizeConfig({ models: { reviewer: name }, cloudModels: { [name]: { provider: 'Groq`<b>', contextLength: 131072, maxOut: '32768', capabilities: ['tools', '<x>'], key: KEY }, 'cloud/openai/unused': { provider: 'OpenAI' } } });
  assert.deepEqual(conf.cloudModels, { [name]: { provider: 'Groq b', contextLength: 131072, maxOut: 32768, capabilities: ['tools'] } }, 'only the models the roles use, only known fields');
  assert.equal(modelServer(name, conf), 'Groq b'); assert.equal(modelServer('cloud/groq/other', conf), 'groq'); assert.equal(modelServer('strata/x', conf), 'Strata'); assert.equal(modelServer('x'), 'Ollama');
  const models = [{ name: 'gemma4:e4b', capabilities: ['tools'] }, { name, server: 'cloud', capabilities: ['tools'] }];
  assert.equal(pickModel({ config: sanitizeConfig({}), models }).model, 'gemma4:e4b', 'automatic: a model on this PC');
  assert.equal(pickModel({ config: sanitizeConfig({}), models: [models[1]] }).model, '', 'never the paid one, also when it is the only one');
  assert.equal(pickModel({ config: conf, role: 'reviewer', models }).model, name, 'picked by a person');
  const lost = pickModel({ config: conf, role: 'reviewer', models: [models[0]] });
  assert.equal(lost.model, 'gemma4:e4b'); assert.match(lost.warning, /needs an API key/);
  assert.deepEqual([detectModelTier({}, 'cloud/openai/gpt-x').tier, detectModelTier({}, 'cloud/groq/llama-3.1-8b').tier, detectModelTier({}, 'cloud/a/tiny-3b').isSmall, detectModelTier({}, 'unknown').tier], ['large', 'medium', true, 'medium']);
  assert.deepEqual([ctxLimit({ contextLength: 1000000, cloud: {} }, {}), ctxLimit({ contextLength: 1000000 }, {}), ctxLimit({ contextLength: 1000000, cloud: {} }, { numCtx: 20000 })], [65536, 16384, 20000]);
});

test('the app: a key is checked before it is saved, never given back, and its models can be picked and taken away', async () => {
  const provider = await stand((req, res) => {
    if (req.headers.authorization !== `Bearer ${KEY}`) return json(res, 401, { error: { message: `Incorrect API key provided: ${String(req.headers.authorization).slice(7)}` } });
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: 'big-coder-70b', context_length: 131072, architecture: { input_modalities: ['text', 'image'] }, supported_parameters: ['tools', 'reasoning'], top_provider: { max_completion_tokens: 30000 } }, { id: 'text-embedding-3' }, { id: 'small-chat', supported_parameters: ['temperature'] }] });
    return json(res, 404, {});
  });
  const configPath = newConfig();
  saveConfig({ ollamaUrl: down, strataUrl: '' }, { configPath });
  const { server } = createAppServer({ configPath, repoDir: ROOT, env: {} });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); closers.push(() => { server.closeAllConnections?.(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const texts = [];
  const call = async (url, body, headers = { 'x-comedy-agent': '1' }) => {
    const r = await fetch(base + url, body ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) } : {});
    const text = await r.text(); texts.push(text);
    return { status: r.status, ...JSON.parse(text) };
  };
  const offered = (await call('/api/keys')).providers;
  assert.ok(offered.length > 30); assert.ok(offered.every((p) => ['openai', 'anthropic'].includes(p.wire)));
  assert.equal(offered.find((p) => p.id === 'azure').needsUrl, true); assert.equal(offered.find((p) => p.id === 'openai').needsUrl, false);
  assert.equal((await call('/api/keys', { provider: 'custom', key: KEY, baseUrl: `${provider.url}/v1` }, {})).status, 403, 'another page can\'t save a key');

  const wrong = await call('/api/keys', { provider: 'custom', key: 'wrong-made-up-key-000', baseUrl: `${provider.url}/v1` });
  assert.equal(wrong.status, 400); assert.match(wrong.error, /isn’t valid \(HTTP 401\)/); assert.doesNotMatch(wrong.error, /wrong-made-up/, 'a key the provider repeats is taken out');
  assert.equal(fs.existsSync(keysPath({ configPath })), false, 'not saved');
  assert.match((await call('/api/keys', { provider: 'openai', key: '' })).error, /Paste the API key/);
  assert.match((await call('/api/keys', { provider: 'nobody', key: KEY })).error, /isn’t a provider/);
  assert.match((await call('/api/select-model', { role: 'reviewer', model: 'cloud/custom/big-coder-70b' })).error, /Save an API key for custom first/);

  const saved = await call('/api/keys', { provider: 'custom', key: KEY, baseUrl: `${provider.url}/v1` });
  assert.equal(saved.status, 200); assert.equal(saved.count, 2, 'the embedding model is left out'); assert.equal(saved.saved.hint, '9Zq7');
  const state = await call('/api/state');
  const row = state.models.find((m) => m.name === 'cloud/custom/big-coder-70b');
  assert.deepEqual([row.server, row.contextLength, row.maxOut, row.capabilities.join(',')], ['cloud', 131072, 30000, 'completion,thinking,tools,vision']);
  assert.deepEqual(state.models.find((m) => m.name === 'cloud/custom/small-chat').capabilities, ['completion']);
  assert.deepEqual(state.cloud.map((c) => [c.id, c.count, c.error]), [['custom', 2, '']]);
  assert.equal(state.resolved.reviewer.model, '', 'nothing is picked by itself');

  const picked = await call('/api/select-model', { role: 'reviewer', model: 'cloud/custom/big-coder-70b' });
  assert.equal(picked.config.models.reviewer, 'cloud/custom/big-coder-70b');
  assert.deepEqual(picked.config.cloudModels['cloud/custom/big-coder-70b'], { provider: 'Custom (OpenAI-compatible)', contextLength: 131072, maxOut: 30000, capabilities: ['completion', 'thinking', 'tools', 'vision'] });
  assert.equal((await call('/api/select-model', { role: 'fixer', model: 'cloud/custom/not-in-the-list' })).config.models.fixer, 'cloud/custom/not-in-the-list', 'a model typed by its name');
  const now = await call('/api/state');
  assert.equal(now.resolved.reviewer.model, 'cloud/custom/big-coder-70b'); assert.equal(now.resolved.fixer.model, 'cloud/custom/not-in-the-list'); assert.equal(now.resolved.fixer.warning, '');

  const gone = await call('/api/keys/remove', { provider: 'custom' });
  assert.deepEqual([gone.removed, gone.cleared.sort().join()], [true, 'fixer,reviewer']);
  assert.deepEqual(loadConfig({ configPath, env: {} }).models, { default: '', reviewer: '', verifier: '', fixer: '' });
  assert.deepEqual((await call('/api/state')).cloud, []);
  assert.equal(texts.some((t) => t.includes(KEY)), false, 'no answer of the app holds the key');
  assert.equal(fs.readFileSync(configPath, 'utf8').includes(KEY), false, 'nor config.json');
});

const toolsOf = (...names) => names.map((name) => ({ type: 'function', function: { name, description: `${name}.`, parameters: { type: 'object', properties: { path: { type: 'string' } } } } }));
async function cloudInfo(url, over = {}) {
  const file = keysPath({ configPath: newConfig() });
  const id = over.id || 'custom';
  await saveKey(file, { id, name: over.name || 'Stand-in', wire: over.wire || 'openai', baseUrl: url, auth: over.auth, key: KEY });
  return { contextLength: 128000, capabilities: ['completion', 'tools'], cloud: { ...getConnection(file, id), model: 'm1', maxOut: over.maxOut || 0, echo: Boolean(over.echo), keysFile: file } };
}

test('an OpenAI-style provider: the key in the header, ids and reasoning go back, what it refuses is left out from then on', async () => {
  const p = await stand((req, res, body, n) => {
    if (body.temperature !== undefined) return json(res, 400, { error: { message: "Unsupported value: 'temperature' does not support 0.1 with this model." } });
    if (body.stream_options) return json(res, 400, { error: { message: 'Unknown field', param: 'stream_options' } });
    if (n === 3) {
      return sse(res, [
        { choices: [{ delta: { reasoning_content: 'I should read it.' } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'abc123xyz', function: { name: 'read_file', arguments: '{"path":' }, extra_content: { google: { thought_signature: 'sig' } } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"a.js"}' } }] } }] }, '[DONE]']);
    }
    return sse(res, say('All good.'));
  });
  const modelInfo = await cloudInfo(`${p.url}/v1`, { echo: true });
  const ask = (messages) => chat({ model: 'cloud/custom/refusing', messages, modelInfo, tools: toolsOf('read_file'), temperature: 0.1 });
  const first = await ask([{ role: 'user', content: 'Look.' }]);
  assert.deepEqual(first.toolCalls, [{ id: 'abc123xyz', name: 'read_file', arguments: { path: 'a.js' } }]); assert.equal(first.thinking, 'I should read it.'); assert.equal(first.toolsUnsupported, false);
  const second = await ask([{ role: 'user', content: 'Look.' }, { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.js' } } }], keep: first.keep }, { role: 'tool', tool_name: 'read_file', content: 'the file' }]);
  assert.equal(second.content, 'All good.'); assert.deepEqual([second.promptTokens, second.completionTokens], [12, 3]);
  assert.equal(p.seen.length, 4, 'asked again only until it knew what to leave out');
  assert.ok(p.seen.every((r) => r.url === '/v1/chat/completions' && r.headers.authorization === `Bearer ${KEY}`));
  const sent = p.seen[3].body;
  assert.equal(sent.model, 'm1'); assert.equal('keep' in sent.messages[1], false);
  assert.deepEqual(sent.messages[1], { role: 'assistant', content: '', tool_calls: [{ id: 'abc123xyz', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.js"}' }, extra_content: { google: { thought_signature: 'sig' } } }], reasoning_content: 'I should read it.' });
  assert.deepEqual(sent.messages[2], { role: 'tool', tool_call_id: 'abc123xyz', content: 'the file' });
  // Ids of its own are nine letters and digits (Mistral takes nothing else), and each result names its call.
  const made = openAiHistory([{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'a', arguments: {} } }, { function: { name: 'b', arguments: {} } }] }, { role: 'tool', content: '1' }, { role: 'tool', content: '2' }]);
  assert.deepEqual(made[0].tool_calls.map((c) => c.id), ['c00000001', 'c00000002']); assert.deepEqual(made.slice(1).map((m) => m.tool_call_id), ['c00000001', 'c00000002']);
  assert.match(made[0].tool_calls[0].id, /^[A-Za-z0-9]{9}$/);
  // A model without tools says so, and the loop writes them into the prompt instead.
  const none = await stand((req, res, body) => (body.tools ? json(res, 404, { error: { message: 'No endpoints found that support tool use.' } }) : sse(res, say('{"name":"read_file","arguments":{"path":"b.js"}}'))));
  const r = await chat({ model: 'cloud/custom/toolless', messages: [{ role: 'user', content: 'x' }], modelInfo: await cloudInfo(none.url), tools: toolsOf('read_file') });
  assert.equal(r.toolsUnsupported, true); assert.deepEqual(r.toolCalls.map((c) => c.arguments), [{ path: 'b.js' }]);
  // Azure's header.
  const azure = await stand((req, res) => sse(res, say('hi')));
  await chat({ model: 'cloud/azure/dep', messages: [{ role: 'user', content: 'x' }], modelInfo: await cloudInfo(azure.url, { id: 'azure', auth: 'api-key' }) });
  assert.equal(azure.seen[0].headers['api-key'], KEY); assert.equal(azure.seen[0].headers.authorization, undefined);
});

test('a busy provider is asked again after the wait it names; a wrong key, no credit or a redirect is not, and errors hold no key', async () => {
  const waits = []; const wait = (ms) => { waits.push(ms); return Promise.resolve(); };
  const busy = await stand((req, res, body, n) => (n === 1 ? json(res, 429, { error: { message: 'Slow down' } }, { 'retry-after': '7' }) : n === 2 ? json(res, 503, {}) : sse(res, say('ok'))));
  const modelInfo = await cloudInfo(busy.url);
  assert.equal((await chatCloud({ model: 'cloud/custom/busy', messages: [{ role: 'user', content: 'x' }], modelInfo, wait })).content, 'ok');
  assert.deepEqual(waits, [7000, 8000]);
  assert.equal(retryWait({ retryAfter: '9999' }, 0), 90000);
  let n = 0;
  const fails = async (answer) => {
    const s = await stand(answer);
    const err = await chatCloud({ model: `cloud/custom/fails-${++n}`, messages: [{ role: 'user', content: 'x' }], modelInfo: await cloudInfo(s.url), wait: () => Promise.resolve() }).then(() => null, (e) => e);
    return { message: err?.message || '', asked: s.seen.length };
  };
  const bad = await fails((req, res) => json(res, 401, { error: { message: `Incorrect API key provided: ${KEY}. Organization org-AbCdEf123456.` } }));
  assert.equal(bad.asked, 1); assert.match(bad.message, /^Stand-in refused the API key \(HTTP 401\)/); assert.match(bad.message, /\[key\]/); assert.doesNotMatch(bad.message, /made-up|org-AbC/);
  const broke = await fails((req, res) => json(res, 429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota.' } }));
  assert.equal(broke.asked, 1); assert.match(broke.message, /no credit left/);
  const always = await fails((req, res) => json(res, 500, { error: 'oops' }));
  assert.equal(always.asked, 5); assert.match(always.message, /HTTP 500\)\. It said: oops/);
  const target = await stand((req, res) => sse(res, say('stolen')));
  const away = await fails((req, res) => { res.writeHead(307, { location: `${target.url}/v1/chat/completions` }); res.end(); });
  assert.match(away.message, /somewhere else/); assert.equal(away.asked, 1); assert.equal(target.seen.length, 0, 'the key went nowhere');
  assert.match(providerError({ name: 'X' }, Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })).message, /^X can't be reached \(ENOTFOUND\)\.$/);
  assert.equal(cleanProviderText('key sk-abcdef123456789 and AIza-foo_bar99 gone'), 'key [key] and [key] gone');
  const stopped = new AbortController(); stopped.abort(new Error('Stopped by user'));
  await assert.rejects(chatCloud({ model: 'cloud/custom/x', messages: [{ role: 'user', content: 'x' }], modelInfo, signal: stopped.signal }), /Stopped by user/);
  assert.equal(partToDrop({ status: 400, json: { error: { message: 'bad' } } }, { response_format: {} }), 'response_format'); assert.equal(partToDrop({ status: 500 }, { temperature: 1 }), '');
});

test('the Messages API: instructions apart, tool results right after their calls, thinking sent back as it came, no temperature', async () => {
  const p = await stand((req, res, body, n) => {
    if (n === 1) {
      return sse(res, [
        { type: 'message_start', message: { usage: { input_tokens: 5, cache_read_input_tokens: 100 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIG' } },
        { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Reading.' } },
        { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_1', name: 'read_file', input: {} } },
        { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"path":"a' } },
        { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '.js"}' } },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 9 } }, { type: 'message_stop' }]);
    }
    if (n === 2) return json(res, 200, { type: 'message', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 2 } });
    return json(res, 200, { type: 'message', content: [], stop_reason: 'refusal', stop_details: { category: 'cyber' } });
  });
  const modelInfo = await cloudInfo(p.url, { id: 'anthropic', wire: 'anthropic', name: 'Anthropic (Claude)', maxOut: 128000 });
  const ask = (messages) => chat({ model: 'cloud/anthropic/claude', messages, modelInfo, tools: toolsOf('read_file'), temperature: 0.1 });
  const history = [{ role: 'system', content: 'Be careful.' }, { role: 'user', content: 'Look.' }];
  const first = await ask(history);
  assert.deepEqual([first.content, first.toolCalls, first.promptTokens, first.completionTokens], ['Reading.', [{ id: 'toolu_1', name: 'read_file', arguments: { path: 'a.js' } }], 105, 9]);
  const turn = [...history, { role: 'assistant', content: 'Reading.', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.js' } } }], keep: first.keep }, { role: 'tool', content: 'the file' }];
  assert.equal((await ask(turn)).content, 'Done.');
  const { url, headers, body } = p.seen[1];
  assert.equal(url, '/v1/messages'); assert.equal(headers['x-api-key'], KEY); assert.equal(headers['anthropic-version'], '2023-06-01'); assert.equal(headers.authorization, undefined);
  assert.equal(body.system, 'Be careful.'); assert.equal('temperature' in body, false); assert.equal(body.max_tokens, 32000); assert.deepEqual(body.cache_control, { type: 'ephemeral' });
  assert.deepEqual(body.tools, [{ name: 'read_file', description: 'read_file.', input_schema: { type: 'object', properties: { path: { type: 'string' } } } }]);
  assert.deepEqual(body.messages, [
    { role: 'user', content: [{ type: 'text', text: 'Look.' }] },
    { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'SIG' }, { type: 'text', text: 'Reading.' }, { type: 'tool_use', id: 'toolu_1', name: 'read_file', input: { path: 'a.js' } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'the file' }] }]);
  await assert.rejects(ask(history), /declined to answer this request \(cyber\)/);
  // Once an old tool result was shortened, the thinking before it doesn't hold any more and stays out.
  const cut = claudeHistory([...turn.slice(0, 3), { role: 'tool', content: '[removed]', shortened: true }, { role: 'user', content: 'Go on.' }]);
  assert.deepEqual(cut.messages[1].content.map((b) => b.type), ['text', 'tool_use']);
  assert.deepEqual(cut.messages[2].content.map((b) => b.type), ['tool_result', 'text'], 'one turn, the result first');
});

test('a role set to a cloud model needs no Ollama; without its key a model on this PC does the work and the review says so', async () => {
  const configPath = newConfig(); const env = { COMEDY_AGENT_CONFIG: configPath };
  const name = 'cloud/custom/reviewer-1';
  const conf = saveConfig({ ollamaUrl: down, strataUrl: '', models: { default: 'gemma4:e4b', reviewer: name }, usernames: { [name]: 'comedy-cloud' }, cloudModels: { [name]: { provider: 'Stand-in', contextLength: 200000, capabilities: ['completion', 'tools'] } } }, { configPath }).config;
  const ollama = await stand((req, res) => (req.url === '/api/tags' ? json(res, 200, { models: [{ name: 'gemma4:e4b', details: {} }, { name: 'zz', details: {} }] }) : json(res, 200, { models: [], capabilities: ['completion'] })));
  const without = await resolveRoleModel({ ...conf, ollamaUrl: ollama.url }, 'reviewer', { env });
  assert.equal(without.model, 'gemma4:e4b', 'the default model, not any model'); assert.match(without.warnings.join(' '), /no API key for custom on this PC.*A model on this PC was used instead/);
  await saveKey(keysPath({ env }), { id: 'custom', name: 'Stand-in', baseUrl: 'http://127.0.0.1:9/v1', key: KEY });
  const withKey = await resolveRoleModel(conf, 'reviewer', { env });
  assert.equal(withKey.model, name); assert.deepEqual(withKey.warnings, []); assert.equal(withKey.modelInfo.contextLength, 200000); assert.equal(withKey.modelInfo.cloud.model, 'reviewer-1');
  assert.equal(JSON.stringify(withKey).includes(KEY), false, 'the key isn\'t carried around');
  assert.equal((await resolveRoleModel({ ...conf, models: { ...conf.models, reviewer: 'comedy-cloud' } }, 'reviewer', { env })).model, name, 'its username stands for it');
  assert.equal(await cloudModelForRole(conf, 'verifier', { env }), null, 'a role with a model on this PC');
});

test('the tool loop and a whole review with a cloud model: "via" names the provider, and the key is in no file or message', async () => {
  const p = await stand((req, res, body) => {
    const last = JSON.stringify(body.messages.at(-1)); const all = JSON.stringify(body.messages);
    if (body.tools) return last.includes('"role":"tool"') ? sse(res, say('It adds.')) : sse(res, [{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'q1w2e3r4t', function: { name: 'read_file', arguments: '{"path":"lib/math.js"}' } }] } }] }, '[DONE]']);
    if (/verdicts\\"/.test(all)) return sse(res, say(JSON.stringify({ verdicts: [1, 2, 3].map((id) => ({ id, verdict: 'confirmed', reason: 'Line 1 subtracts.' })) })));
    return sse(res, say(JSON.stringify({ files_read: ['lib/math.js'], findings: [{ path: 'lib/math.js', line: 1, title: 'add subtracts instead of adding', why: 'add(2, 3) gives -1. Fix: return a + b.', severity: 'high' }] })));
  });
  const repo = path.join(tmp, 'repo'); fs.mkdirSync(path.join(repo, 'lib'), { recursive: true });
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: repo, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(repo, 'lib', 'math.js'), 'export const add = (a, b) => a + b;\n'); git('add', '.'); git('commit', '-qm', 'one');
  fs.writeFileSync(path.join(repo, 'lib', 'math.js'), 'export const add = (a, b) => { return a - b; };\n');
  const configPath = newConfig(); const env = { COMEDY_AGENT_CONFIG: configPath };
  const name = 'cloud/custom/review-1';
  const config = saveConfig({ ollamaUrl: down, strataUrl: '', models: { default: name }, cloudModels: { [name]: { provider: 'Stand-in', contextLength: 200000, capabilities: ['completion', 'tools'] } } }, { configPath }).config;
  await saveKey(keysPath({ env }), { id: 'custom', name: 'Stand-in', baseUrl: `${p.url}/v1`, key: KEY });

  const { model, modelInfo } = await resolveRoleModel(config, 'fixer', { env });
  const loop = await runToolLoop({ conf: config, model, modelInfo, messages: [{ role: 'user', content: 'What does it do?' }], toolbox: createToolbox({ repoDir: repo, env }), maxTurns: 3 });
  assert.equal(loop.reply, 'It adds.'); assert.deepEqual(p.seen[1].body.messages.slice(1).map((m) => [m.role, m.tool_calls?.[0].id || m.tool_call_id]), [['assistant', 'q1w2e3r4t'], ['tool', 'q1w2e3r4t']]);

  const work = path.join(tmp, 'work'); const said = [];
  const res = await runPr({ cwd: repo, config, dryRun: true, localOnly: true, main: 'main', env, workDir: work, onProgress: (e) => said.push(JSON.stringify(e)) });
  assert.equal(res.error, ''); assert.equal(res.ok, true, JSON.stringify(res.problems));
  assert.match(res.summaryBody, /add subtracts instead of adding/); assert.equal(res.review.meta.via, 'Stand-in', 'what "via" says on GitHub');
  const files = fs.readdirSync(work, { recursive: true }).map((f) => path.join(work, String(f))).filter((f) => fs.statSync(f).isFile());
  assert.ok(files.length > 3); for (const f of files) assert.equal(fs.readFileSync(f, 'utf8').includes(KEY), false, f);
  assert.equal(said.join('').includes(KEY), false); assert.equal(JSON.stringify(res).includes(KEY), false);
});

test('a provider that is down shows its built-in models and says why; the list is asked for once', async () => {
  const configPath = newConfig(); const file = keysPath({ configPath }); let up = false;
  const p = await stand((req, res) => (up ? json(res, 200, { data: [{ id: 'claude-new', display_name: 'Claude New', max_input_tokens: 1000000, max_tokens: 128000 }] }) : json(res, 500, {})));
  await saveKey(file, { id: 'anthropic', name: 'Anthropic (Claude)', wire: 'anthropic', baseUrl: p.url, key: KEY });
  const [off] = await listCloudModels({ configPath });
  assert.ok(off.models.length > 5); assert.match(off.error, /HTTP 500/); assert.ok(off.models.every((m) => m.name.startsWith('cloud/anthropic/')));
  up = true;
  const [on] = await listCloudModels({ configPath, refresh: true });
  assert.deepEqual(on.models.map((m) => [m.name, m.label, m.contextLength, m.maxOut]), [['cloud/anthropic/claude-new', 'Claude New', 1000000, 128000]]); assert.equal(on.error, '');
  const asked = p.seen.length; await listCloudModels({ configPath }); assert.equal(p.seen.length, asked, 'kept for ten minutes');
  assert.equal(p.seen.at(-1).url, '/v1/models?limit=1000'); assert.ok((await providerChoices()).some((c) => c.id === 'anthropic'));
});

test('the terminal: a key comes from the keyboard or a pipe, is checked, listed without the key, used and removed', async () => {
  const p = await stand((req, res) => (req.headers.authorization === `Bearer ${KEY}` ? json(res, 200, { data: [{ id: 'm1', context_length: 64000 }] }) : json(res, 401, { error: { message: 'no' } })));
  const configPath = newConfig(); saveConfig({ ollamaUrl: down, strataUrl: '' }, { configPath });
  const outs = [];
  const run = (args, input = '') => new Promise((resolve) => { // (not spawnSync: the stand-in answers from this process)
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/comedy-agent/cli.mjs'), ...args], { env: { ...process.env, COMEDY_AGENT_CONFIG: configPath, NO_COLOR: '1' }, windowsHide: true });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; }); child.stderr.on('data', (d) => { stderr += d; });
    child.stdin.on('error', () => { /* it ended without reading */ });
    child.on('close', (status) => { outs.push(stdout, stderr); resolve({ status, stdout, stderr }); }); child.stdin.end(input);
  });
  assert.match((await run(['keys', 'add', 'azure'], KEY)).stderr, /--url/);
  assert.match((await run(['keys', 'add', 'custom', '--url', `${p.url}/v1`], 'wrong-made-up-key')).stderr, /isn’t valid/);
  const added = await run(['keys', 'add', 'custom', '--url', `${p.url}/v1`], `${KEY}\n`);
  assert.equal(added.status, 0, added.stderr); assert.match(added.stdout, /Saved the Custom .* key/);
  assert.match((await run(['keys'])).stdout, /key ending in 9Zq7/);
  assert.match((await run(['models', '--cloud'])).stdout, /cloud\/custom\/m1/);
  const used = await run(['use', 'cloud/custom/m1', '--role', 'fixer']);
  assert.equal(used.status, 0, used.stderr); assert.match(used.stdout, /sent to Custom/); assert.equal(loadConfig({ configPath, env: {} }).cloudModels['cloud/custom/m1'].contextLength, 64000);
  assert.match((await run(['use', 'cloud/openai/gpt-x'])).stderr, /keys add openai/);
  assert.match((await run(['keys', 'remove', 'custom'])).stdout, /Back to automatic: fixer/);
  assert.equal(outs.some((t) => t.includes(KEY)), false);
});
