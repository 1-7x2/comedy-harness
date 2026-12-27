// Roadmap steps 17-19 (models and providers): model servers on this PC besides Ollama (lib/localengines.js), the
// opt-in models.dev catalog (lib/modelcatalog.js) and sign-in with the user's own OAuth app (lib/provideroauth.js).
// Every outside service is a stand-in on 127.0.0.1: nothing goes to the internet. Run: node --test scripts/checks.
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-g4a-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
const readAll = (req) => new Promise((resolve) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => resolve(b)); });
async function stand(handler) {
  const srv = http.createServer(async (req, res) => { try { await handler(req, res, await readAll(req)); } catch (e) { res.writeHead(500); res.end(String(e)); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of events) res.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`); res.end(); };

// --- the stand-ins
const seen = { lmLoad: null, chatAuth: '' };
const lmstudio = await stand((req, res, body) => {
  if (req.url === '/api/v0/models') return json(res, 200, { data: [
    { id: 'qwen3-coder-30b', type: 'llm', state: 'loaded', loaded_context_length: 32768, max_context_length: 262144, quantization: 'Q4_K_M', capabilities: ['tool_use'] },
    { id: 'gemma-3-12b', type: 'vlm', state: 'not-loaded', max_context_length: 131072, capabilities: [] },
    { id: 'nomic-embed-text', type: 'embeddings', state: 'loaded' },
  ] });
  if (req.url === '/api/v1/models/load' && req.method === 'POST') { seen.lmLoad = JSON.parse(body); return json(res, 200, { status: 'loaded' }); }
  if (req.url === '/v1/chat/completions') {
    const p = JSON.parse(body);
    seen.chatAuth = req.headers.authorization || '';
    return sse(res, [
      { choices: [{ index: 0, delta: { content: `local ${p.model}` } }] },
      { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }] } }] },
      { choices: [], usage: { prompt_tokens: 5, completion_tokens: 3 } }, '[DONE]',
    ]);
  }
  json(res, 404, { error: 'not here' });
});
const llama = await stand((req, res) => {
  if (req.url === '/v1/models') return json(res, 200, { data: [
    { id: 'llama-3.2-3b', status: { value: 'loaded' } },
    { id: 'qwen2.5-vl-7b', status: { value: 'unloaded' } },
  ] });
  if (req.url.startsWith('/props?model=llama-3.2-3b')) return json(res, 200, { default_generation_settings: { n_ctx: 16384 }, chat_template_caps: { supports_tools: true }, modalities: { vision: false } });
  json(res, 404, { error: 'not here' });
});
const catalog = await stand((req, res) => json(res, 200, {
  openai: { models: { 'gpt-4.1': { id: 'gpt-4.1', name: 'GPT-4.1', limit: { context: 1047576, output: 32768 }, cost: { input: 2, output: 8, cache_read: 0.5 }, tool_call: true, modalities: { input: ['text', 'image'] } },
    'gpt-new-model': { id: 'gpt-new-model', name: 'GPT New', limit: { context: 400000 }, cost: { input: 1, output: 4 } } } },
}));
let devicePolls = 0;
const oauth = await stand((req, res, body) => {
  const f = Object.fromEntries(new URLSearchParams(body));
  if (req.url === '/device') return json(res, 200, { device_code: 'dev-1', user_code: 'ABCD-1234', verification_uri: 'http://127.0.0.1/verify', interval: 1, expires_in: 120 });
  if (req.url === '/token') {
    if (f.grant_type === 'urn:ietf:params:oauth:grant-type:device_code') return ++devicePolls < 2 ? json(res, 400, { error: 'authorization_pending' }) : json(res, 200, { access_token: 'oauth-access-1', refresh_token: 'oauth-refresh-1', expires_in: 30 });
    if (f.grant_type === 'authorization_code') return f.code === 'good-code' && f.code_verifier ? json(res, 200, { access_token: 'pkce-access', refresh_token: 'pkce-refresh', expires_in: 3600 }) : json(res, 400, { error: 'invalid_grant' });
    if (f.grant_type === 'refresh_token') return json(res, 200, { access_token: 'oauth-access-2', expires_in: 3600 });
  }
  if (req.url === '/chat/completions') { seen.chatAuth = req.headers.authorization || ''; return sse(res, [{ choices: [{ index: 0, delta: { content: 'signed-in answer' } }] }, '[DONE]']); }
  json(res, 404, { error: 'not here' });
});

// --- the app's server
let base = '';
let serverEnv = null;
const H = { 'x-comedy': '1', 'content-type': 'application/json' };
const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
const call = async (p, body, method = 'POST') => { const r = await fetch(`${base}${p}`, { method, headers: H, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const streamText = async (p, body) => { const r = await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() }; };
const dataDir = path.join(tmp, 'data');
before(async () => {
  const port = await freePort();
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const env = { ...process.env, COMEDY_DATA: dataDir, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_OLLAMA_START: '1', USERPROFILE: home, HOME: home,
    COMEDY_MODELS_CATALOG_URL: `${catalog}/api.json`, COMEDY_OAUTH_WAIT_MS: '20000' };
  serverEnv = env;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  let errText = ''; child.stderr.on('data', (d) => { errText += d; });
  closers.push(() => child.kill());
  base = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 20000; Date.now() < end;) {
    try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`server did not start: ${errText.slice(-600)}`);
});

test('model servers on this PC: found, listed with their real windows and badges, loaded on request and used like a provider', { timeout: 30000 }, async () => {
  const put = await call('/api/settings', { localEngineScan: false, localEngines: [{ name: 'Mock LM Studio', url: lmstudio }, { name: 'Mock llama', url: `${llama}/v1` }, { name: 'Elsewhere', url: 'http://192.168.1.20:1234' }] }, 'PUT');
  assert.equal(put.status, 200);
  assert.equal(put.body.localEngines.length, 2, 'an address off this PC is never kept');
  const r = await get('/api/local-engines?force=1');
  assert.deepEqual(r.engines.map((e) => [e.id, e.kind]), [['local-mock-lm-studio', 'lmstudio'], ['local-mock-llama', 'llamacpp']]);
  const qwen = r.models.find((m) => m.name === 'qwen3-coder-30b');
  assert.equal(qwen.ctx, 32768, 'the loaded window');
  assert.equal(qwen.tools, true); assert.equal(qwen.loaded, true); assert.equal(qwen.local, true);
  assert.equal(r.models.find((m) => m.name === 'gemma-3-12b').vision, true, 'a vision model');
  assert.ok(!r.models.some((m) => /embed/.test(m.name)), 'embedding models are not chat models');
  const ll = r.models.find((m) => m.name === 'llama-3.2-3b');
  assert.equal(ll.ctx, 16384, "the router's /props window"); assert.equal(r.engines[1].routerMode, true);
  assert.equal(r.models.find((m) => m.name === 'qwen2.5-vl-7b').loaded, false);
  // load a model
  const load = await call('/api/local-engines/load', { engine: 'local-mock-lm-studio', model: 'gemma-3-12b', contextLength: 8192 });
  assert.equal(load.status, 200, JSON.stringify(load.body));
  assert.deepEqual(seen.lmLoad, { model: 'gemma-3-12b', context_length: 8192 });
  // chat through the same path as a cloud provider, without a key, streamed with tool calls
  const chat = await streamText('/api/llm/cloud', { provider: 'local-mock-lm-studio', payload: { model: 'qwen3-coder-30b', stream: true, messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(chat.status, 200);
  assert.match(chat.text, /local qwen3-coder-30b/); assert.match(chat.text, /read_file/);
  assert.equal(seen.chatAuth, '', 'no key is sent to a server on this PC');
  // `comedy models` (and an IDE's model picker over ACP) lists them too
  const cli = await new Promise((resolve) => { const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'models', '--json'], { cwd: ROOT, env: serverEnv, windowsHide: true }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', () => resolve(out)); });
  const listed = JSON.parse(cli.trim().split('\n').pop());
  assert.ok(listed.models.some((m) => m.provider === 'local-mock-lm-studio' && m.name === 'qwen3-coder-30b' && m.providerName === 'Mock LM Studio'), cli.slice(0, 400));
  // a removed server is no longer a target
  await call('/api/settings', { localEngines: [] }, 'PUT');
  const gone = await streamText('/api/llm/cloud', { provider: 'local-mock-lm-studio', payload: { model: 'x', messages: [] } });
  assert.equal(gone.status, 400); assert.match(gone.text, /not a model server on this PC/);
});

test('models.dev catalog: on by default but never fetched by the server alone, refreshed on request, prices and new models merged over the built-in list', { timeout: 30000 }, async () => {
  let c = await get('/api/models-catalog');
  assert.equal(c.syncEnabled, true); assert.equal(c.synced, false, 'the server does not fetch it at start (the page asks)');
  await call('/api/settings', { modelsCatalogSync: false }, 'PUT');
  c = await get('/api/models-catalog');
  assert.equal(c.syncEnabled, false); assert.equal(c.synced, false);
  assert.ok(c.providers > 30 && c.models > 100, 'the built-in list is the fallback');
  assert.equal((await get('/api/models-catalog/price?provider=openai&model=gpt-4.1')).price, null, 'no prices while it is off');
  await call('/api/settings', { modelsCatalogSync: true }, 'PUT');
  const r = await call('/api/models-catalog/refresh', {});
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.refreshed, true);
  const auto = await call('/api/models-catalog/refresh', { auto: true });
  assert.equal(auto.status, 200); assert.equal(auto.body.cached, true, 'the start-up check skips a copy less than a day old');
  c = await get('/api/models-catalog');
  assert.equal(c.synced, true); assert.ok(c.syncedAt > 0);
  assert.ok(fs.existsSync(path.join(dataDir, 'models-catalog.json')), 'cached on disk');
  assert.deepEqual((await get('/api/models-catalog/price?provider=openai&model=gpt-4.1')).price, { input: 2, output: 8, cacheRead: 0.5 });
  const full = await get('/api/models-catalog?full=1');
  const openai = full.providers.find((p) => p.id === 'openai');
  assert.ok(openai.models.some((m) => m.id === 'gpt-new-model' && m.fromSync), 'a model newer than the built-in list');
  // Settings' own price wins over the catalog's
  await call('/api/settings', { modelPricing: { 'openai:gpt-4.1': { input: 1, output: 1 } } }, 'PUT');
  assert.deepEqual((await get('/api/models-catalog/price?provider=openai&model=gpt-4.1')).price, { input: 1, output: 1 });
  // offline: the refresh fails, the cached catalog stays
  await call('/api/settings', { permissions: { internetAccess: 'off' } }, 'PUT');
  const off = await call('/api/models-catalog/refresh', {});
  assert.equal(off.body.blocked, true); assert.match(off.body.error, /Internet access is turned off/);
  assert.equal((await get('/api/models-catalog')).synced, true);
  await call('/api/settings', { permissions: { internetAccess: 'on' }, modelsCatalogSync: false, modelPricing: {} }, 'PUT');
});

test("sign-in with the user's own OAuth app: device code and browser (PKCE), the token used as the key and refreshed, sign-out wipes it", { timeout: 40000 }, async () => {
  const noApp = await call('/api/provider-oauth/start', { provider: 'openrouter' });
  assert.equal(noApp.status, 400); assert.match(noApp.body.error, /No OAuth configuration/);
  const badCfg = await call('/api/provider-oauth/config', { provider: 'openrouter', config: { clientId: 'x', tokenEndpoint: 'http://example.com/token', deviceAuthorizationEndpoint: `${oauth}/device` } });
  assert.equal(badCfg.status, 400); assert.match(badCfg.body.error, /https/);
  const cfg = await call('/api/provider-oauth/config', { provider: 'openrouter', config: { clientId: 'my-own-app', clientSecret: 'app-secret', deviceAuthorizationEndpoint: `${oauth}/device`, tokenEndpoint: `${oauth}/token`, scopes: 'chat models' } });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.body)); assert.equal(cfg.body.status.flow, 'device');
  const shown = await get('/api/settings');
  assert.equal(shown.providerOAuth.openrouter.hasClientSecret, true); assert.ok(!JSON.stringify(shown).includes('app-secret'));
  const start = await call('/api/provider-oauth/start', { provider: 'openrouter' });
  assert.equal(start.status, 200); assert.equal(start.body.userCode, 'ABCD-1234');
  let st = null;
  for (const end = Date.now() + 15000; Date.now() < end;) { st = (await get('/api/provider-oauth')).providers.openrouter; if (st.signedIn && st.run?.status !== 'waiting') break; await new Promise((r) => setTimeout(r, 200)); } // (the token is kept a moment before the run says it is done)
  assert.equal(st.signedIn, true, JSON.stringify(st)); assert.equal(st.hasRefresh, true); assert.equal(st.run.status, 'done');
  assert.ok(!JSON.stringify(await get('/api/settings')).includes('oauth-access-1'), 'tokens never reach the page');
  // the token is the key for that provider
  await call('/api/settings', { providerUrls: { openrouter: oauth } }, 'PUT');
  const chat = await streamText('/api/llm/cloud', { provider: 'openrouter', payload: { model: 'm', stream: true, messages: [] } });
  assert.equal(chat.status, 200, chat.text); assert.match(chat.text, /signed-in answer/);
  assert.equal(seen.chatAuth, 'Bearer oauth-access-2', 'a token about to run out is refreshed first');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).oauthTokens.openrouter.access_token, 'oauth-access-2', 'and saved');
  // sign out: the tokens are gone from memory and disk
  const out = await call('/api/provider-oauth/logout', { provider: 'openrouter' });
  assert.equal(out.body.hadToken, true); assert.equal(out.body.status.signedIn, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).oauthTokens.openrouter, undefined);
  const noKey = await streamText('/api/llm/cloud', { provider: 'openrouter', payload: { model: 'm', messages: [] } });
  assert.equal(noKey.status, 401);
  // the browser flow: the provider's page comes back to /oauth/provider-callback with the state
  await call('/api/provider-oauth/config', { provider: 'openrouter', config: { clientId: 'my-own-app', authorizationEndpoint: `${oauth}/authorize`, tokenEndpoint: `${oauth}/token` } });
  const pk = await call('/api/provider-oauth/start', { provider: 'openrouter', open: false });
  assert.equal(pk.body.flow, 'pkce');
  const authUrl = new URL(pk.body.url);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256'); assert.equal(authUrl.searchParams.get('client_id'), 'my-own-app');
  const redirect = authUrl.searchParams.get('redirect_uri');
  assert.match(redirect, /\/oauth\/provider-callback$/);
  const forged = await fetch(`${redirect}?state=not-the-state&code=good-code`);
  assert.equal(forged.status, 400, 'a state the app did not make does nothing');
  const back = await fetch(`${redirect}?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=good-code`);
  assert.equal(back.status, 200); assert.match(await back.text(), /Signed In/);
  st = (await get('/api/provider-oauth')).providers.openrouter;
  assert.equal(st.signedIn, true);
  const again = await fetch(`${redirect}?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=good-code`);
  assert.equal(again.status, 400, 'a state works once');
  // removing the app signs out too
  await call('/api/provider-oauth/config', { provider: 'openrouter', config: null });
  assert.equal((await get('/api/provider-oauth')).providers.openrouter, undefined);
});
