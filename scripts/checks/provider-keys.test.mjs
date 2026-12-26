// Settings → Models & Keys → Your Providers keeps real keys only (lib/keycheck.js): the provider is asked about a key before
// it is saved, and "Custom" isn't added by looking at it. With a stand-in for a provider that takes one key, in the
// app's own page and in the terminal. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkKey, keyShape, refusesKey } from '../../lib/keycheck.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-keys-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const GOOD = 'sk-the-right-one-1234';

// /strict refuses a wrong key everywhere, /open shows its models to anybody (as OpenRouter does), /free wants no key at all.
const asked = [];
const provider = http.createServer((req, res) => {
  req.resume(); asked.push(`${req.method} ${req.url}`); const right = req.headers.authorization === `Bearer ${GOOD}`; const say = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const list = () => say(200, { data: [{ id: 'stand-in-1' }, { id: 'stand-in-2' }] }); const no = () => say(401, { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } });
  if (req.url === '/free/models') return list();
  if (req.url === '/open/models') return list();
  if (!right) return no();
  return req.url.endsWith('/models') ? list() : say(400, { error: { message: 'you must provide a model parameter' } });
});
await new Promise((r) => { provider.listen(0, '127.0.0.1', r); }); closers.push(() => { provider.closeAllConnections(); provider.close(); });
const at = `http://127.0.0.1:${provider.address().port}`;

function home(name, settings = {}) {
  const base = path.join(tmp, name); const dir = (n) => { const d = path.join(base, n); fs.mkdirSync(d, { recursive: true }); return d; }; const data = dir('data');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, onboarded: true, newDefaultsOn: 3, memoryKinds: 1, language: 'en', loadingScreen: false, updateCheck: false, codeToolsAuto: false, ideAutoConnect: false, autoMemory: false, localEngineScan: false, obsidianVault: '', projects: [], ollamaUrl: 'http://127.0.0.1:9', ...settings }));
  const env = { ...process.env, USERPROFILE: dir('home'), HOME: dir('home'), COMEDY_DATA: data, COMEDY_DATA_DEFAULT: '', COMEDY_LEGACY_DATA: '', COMEDY_OUTPUT_DIR: dir('files'), COMEDY_OBSIDIAN_DATA_BASE: dir('obsidian'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SETUP_FIRST: '0' };
  return { env, kept: () => JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')) };
}

test('what a refusal looks like, and what only looks like one', () => {
  // As the providers answered a made-up key on 2026-12-26
  assert.equal(refusesKey(401, '{"error":{"message":"Authentication Fails, Your api key: ****0000 is invalid"}}'), true, 'DeepSeek');
  assert.equal(refusesKey(400, '{ "error": { "code": 400, "message": "Please pass a valid API key", "status": "INVALID_ARGUMENT" } }'), true, 'Gemini');
  assert.equal(refusesKey(400, '{"code":"invalid-argument","error":"Incorrect API key provided."}'), true, 'xAI');
  assert.equal(refusesKey(401, '{"error":"Invalid username or password."}'), true, 'Hugging Face');
  // The key is right
  assert.equal(refusesKey(400, '{"error":{"message":"you must provide a model parameter"}}'), false);
  assert.equal(refusesKey(403, '{"error":{"message":"You have insufficient permissions for this operation. Missing scopes: api.model.read"}}'), false, 'a key with fewer rights');
  assert.equal(refusesKey(403, '{"error":{"message":"Country, region, or territory not supported"}}'), false);
  assert.equal(refusesKey(402, '{"error":{"message":"Insufficient Balance"}}'), false);
  assert.equal(refusesKey(403, '<html>Invalid token. Access denied</html>'), false, 'a firewall’s page');
  assert.equal(refusesKey(500, 'invalid api key'), false);
  assert.deepEqual(['', '   ', 'two words here', 'sk-line\nbreak-1234', 'schlüssel-1234', 'abc', GOOD, `  ${GOOD}\n`].map((k) => keyShape(k)), ['empty', 'empty', 'spaces', 'spaces', 'letters', 'short', '', '']);
  assert.equal(keyShape('abc', { short: true }), '', 'a server of your own may have a short one');
});

test('the provider is asked: refused, taken, or nobody can say', async () => {
  const ask = (where, key, p = {}) => checkKey({ p: { id: 'x', wire: 'openai', ...p }, key, base: where, headers: key ? { authorization: `Bearer ${key}` } : {}, timeout: 3000 });
  assert.equal((await ask(`${at}/strict`, 'sk-made-up-000')).state, 'refused');
  assert.equal((await ask(`${at}/strict`, GOOD)).state, 'ok');
  assert.equal((await ask(`${at}/open`, 'sk-made-up-000')).state, 'refused', 'its list alone would have said yes');
  assert.equal((await ask(`${at}/open`, GOOD)).state, 'ok');
  assert.equal((await ask(`${at}/free`, '', { keyOptional: true })).state, 'ok');
  assert.equal((await ask(`${at}/strict`, 'sk-made-up-000', { discover: false })).state, 'refused', 'one that lists no models');
  assert.equal((await ask(`http://127.0.0.1:${await freePort()}`, GOOD)).state, 'unknown', 'nothing there: no reason to throw the key away');
  assert.deepEqual(await ask('https://{RESOURCE}.example.com/v1', GOOD), { state: 'unknown', error: 'address' });
  const n = asked.length; assert.deepEqual(await ask(`${at}/strict`, 'not a key'), { state: 'shape', error: 'spaces' }); assert.equal(asked.length, n, 'what is no key is sent to nobody');
});

test('in Settings: Custom isn’t added by itself, and a key the provider refuses isn’t saved', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const quiet = await freePort(); const port = await freePort(); const app = home('page', { providerUrls: { openai: `${at}/strict`, groq: `${at}/open` } });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...app.env, COMEDY_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; child.stderr.on('data', (d) => { err += d; });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000).unref(); }));
  await new Promise((resolve, reject) => { const w = setTimeout(() => reject(new Error(`the server did not start: ${err}`)), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(w); resolve(); } }); child.on('exit', (c) => reject(new Error(`the server ended (${c}): ${err}`))); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('k', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 'k');
  const js = async (code) => (await askPage(engine, 'k', `(async () => {
    const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); };
    const open = async () => { if (!$('#s-prov')) { $('#open-settings').click(); (await until(() => $('[data-tab=models]'))).click(); } await until(() => $('#s-prov')); };
    const pick = async (id) => { await open(); const s = $('#s-prov'); if (s.value === id) return; s.value = id; s.dispatchEvent(new Event('change')); await until(() => $('#s-key')?.dataset.prov === id); };
    const list = () => $$('.model-row[data-prov]').map((r) => r.dataset.prov + ' ' + $('.mr-info', r).textContent.trim()).join('; ');
    const said = async (re) => until(() => $$('#toasts > *, .toast').map((x) => x.textContent).find((x) => re.test(x)));
    ${code} })()`)).value;
  // Looked at, left again, and Settings saved with it on the form: no provider
  assert.equal(await js("await pick('custom'); await pick('openai'); const left = list(); await pick('custom'); $('#modal [data-x=save]').click(); await until(() => !$('#s-prov')); await open(); return left + '|' + list();"), '|');
  assert.equal(app.kept().providerUrls?.custom, undefined);
  // Add, and nothing answers there
  assert.match(await js(`await pick('custom'); $('#s-base').value = 'http://127.0.0.1:${quiet}/v1'; $('#s-prov-save').click(); return await said(/Nothing answers/) + '|' + list() + '|' + $('#s-base').value;`), new RegExp(`Nothing answers at .*${quiet}/v1, so it wasn’t added.*\\|\\|http://127.0.0.1:${quiet}/v1$`));
  // A wrong key: with Add, with Save (Settings stays open), and at a provider that shows its models to anybody
  assert.match(await js("$('#s-base').value = 'http://127.0.0.1:1234/v1'; await pick('openai'); $('#s-key').value = 'sk-made-up-000'; $('#s-prov-save').click(); const a = await said(/OpenAI refused this key/); await until(() => !$('#s-prov-save').disabled); return a + '|' + $('#s-key').value + '|' + list();"), /OpenAI refused this key, so it wasn’t saved\.\|sk-made-up-000\|$/);
  assert.equal(await js("$('#modal [data-x=save]').click(); await new Promise((r) => setTimeout(r, 1500)); return !!$('#s-prov') + ' ' + $('#s-key').value;"), 'true sk-made-up-000');
  assert.match(await js("$('#s-key').value = ''; await pick('groq'); $('#s-key').value = 'sk-made-up-000'; $('#s-prov-save').click(); return await said(/Groq refused this key/) + '|' + list();"), /\|$/);
  assert.match(await js("$('#s-key').value = 'my key'; $('#s-prov-save').click(); return await said(/isn’t an API key/) + '|' + list();"), /\|$/);
  assert.deepEqual(app.kept().apiKeys || {}, {});
  // The right one, and a server of your own that needs none
  assert.match(await js("$('#s-key').value = ''; await pick('openai'); $('#s-key').value = '" + GOOD + "'; $('#s-prov-save').click(); return await until(list);"), /^openai key …1234 · 2 models/);
  assert.match(await js(`await pick('custom'); $('#s-base').value = '${at}/free'; $('#s-prov-save').click(); return await until(() => /custom/.test(list()) && list());`), /openai key …1234 · 2 models.*; custom no key · 2 models/);
  // Removed means gone, also when Settings is saved afterwards
  assert.equal(await js("$('.model-row[data-prov=custom] [data-pv=remove]').click(); (await until(() => $$('#modal button').find((b) => b.textContent.trim() === 'Remove' && !b.dataset.pv))).click(); await until(() => $('#s-prov') && !/custom/.test(list())); $('#modal [data-x=save]').click(); await until(() => !$('#s-prov')); await open(); return list().replace(/ .*/, '');"), 'openai');
  assert.deepEqual(app.kept().apiKeys, { openai: GOOD }); assert.equal(app.kept().providerUrls.custom, undefined);
});

test('the terminal does the same: comedy keys add', { timeout: 90000 }, async () => {
  const app = home('cli', { providerUrls: { openai: `${at}/strict`, groq: `http://127.0.0.1:${await freePort()}` } });
  const add = (id, key) => new Promise((resolve) => { const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'keys', 'add', id], { cwd: tmp, env: { ...app.env, NO_COLOR: '1' }, stdio: ['pipe', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('exit', (code) => resolve(`${code} ${out}`)); c.stdin.end(`${key}\n`); });
  assert.match(await add('openai', 'sk-made-up-000'), /^1 [\s\S]*OpenAI refused this key, so it wasn’t saved/);
  assert.match(await add('openai', 'my key'), /^1 [\s\S]*isn’t an API key/);
  assert.deepEqual(app.kept().apiKeys || {}, {});
  assert.match(await add('openai', GOOD), /^0 [\s\S]*Saved API key for OpenAI/);
  assert.match(await add('groq', 'gsk-offline-12345'), /^0 [\s\S]*Saved API key for Groq[\s\S]*couldn’t be checked/);
  assert.deepEqual(app.kept().apiKeys, { openai: GOOD, groq: 'gsk-offline-12345' });
});
