// Comedy Chat, the Android app (android/README.md), as a whole: the page with the server in it, in a hidden browser, with
// android/dev.mjs as the phone; and the PC whose models it uses (lib/phonemodels.js, lib/pclink.js). Pretend models and
// throwaway data on both sides. The single parts: comedy-chat-parts.test.mjs. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { createPcLink, neighbours, pcAddress } from '../../lib/pclink.js';
import { createPhoneBridge } from '../../lib/phone.js';
import { createPhoneModels } from '../../lib/phonemodels.js';
import { apkFilename, checkPhoneUpdate } from '../../lib/phoneupdate.js';
import { createSelfUpdates } from '../../lib/selfupdates.js';
import { findBrowser } from '../../lib/shot.js';
import { openZip } from '../../lib/ziparchive.js';
import { mergeSettings, splitSettings } from '../../lib/everything.js';
import { askPage } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-chat-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const listen = (s) => new Promise((r) => { s.listen(0, '127.0.0.1', () => { closers.push(() => { s.closeAllConnections(); s.close(); }); r(s.address().port); }); });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------------------------------------------------------------- the PC: a pretend Ollama and LM Studio behind the real bridge
const got = [];
const ollama = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; got.push(`${q.method} ${q.url}`); const json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (q.url === '/api/tags') return json({ models: [{ name: 'pc-model:4b', size: 4e9, details: { parameter_size: '4B' }, capabilities: ['completion', 'tools'] }] }); if (q.url !== '/api/chat' || !JSON.parse(b).messages?.length) return json({ models: [], done: true, capabilities: ['completion', 'tools'], model_info: {} });
  r.writeHead(200, { 'content-type': 'application/x-ndjson' }); for (const w of ['From ', 'your ', 'PC.']) { r.write(`${JSON.stringify({ message: { role: 'assistant', content: w }, done: false })}\n`); await wait(30); } r.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })}\n`); });
const studio = http.createServer((q, r) => { q.resume(); got.push(`studio ${q.method} ${q.url}`); r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[]}'); });
const cloud = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; cloud.last = b || cloud.last; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"cloud-model"}]}'); return; } r.writeHead(200, { 'content-type': 'text/event-stream' }); for (const w of ['A ', 'tomato ', 'risotto.']) { r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: w } }] })}\n\n`); await wait(30); } r.end('data: [DONE]\n\n'); });
const [op, sp, cp] = [await listen(ollama), await listen(studio), await listen(cloud)];
async function pc({ models = true, approvals = false } = {}) {
  const settings = { phoneModels: models, phoneApprovals: approvals, ollamaUrl: `http://127.0.0.1:${op}` }; const dataDir = fs.mkdtempSync(path.join(tmp, 'pc-'));
  const bridge = createPhoneBridge({ dataDir, approvals: () => settings.phoneApprovals, pcName: () => 'MY-PC', addresses: () => [{ ip: '127.0.0.1', name: 'lo', rank: 0 }], readChat: async () => ({ title: 'Private', messages: [{ role: 'user', content: 'secret' }] }), models: createPhoneModels({ getSettings: () => settings, localEngines: async () => ({ engines: [{ id: 'local-lm', name: 'LM Studio', kind: 'lmstudio', url: `http://127.0.0.1:${sp}`, models: [{ id: 'lm-model' }] }] }), ollamaLimits: async () => ({ models: { 'pc-model:4b': { auto: 32768 } } }) }) });
  await bridge.start(48900 + Math.floor(Math.random() * 1000), '127.0.0.1'); closers.push(() => bridge.stop()); return { bridge, settings, url: `http://127.0.0.1:${bridge.port}` };
}
const link = (url, more = {}) => { const settings = { pcLink: null, ollamaUrl: 'http://127.0.0.1:11434', ...more }; const l = createPcLink({ getSettings: () => settings, saveSettings: async () => {}, around: () => (url ? [`${url.replace(/\d+$/, '1')}`, url] : []), model: () => 'My Phone' }); return { settings, l, fetch: l.withKey(fetch) }; };

test('a phone finds the PC, gets in with its code, and has its models and nothing else', async () => {
  const { bridge, settings, url } = await pc({ approvals: true }); const a = link(url); assert.deepEqual(await a.l.find(), [{ name: 'MY-PC', url }]);
  assert.match((await a.l.pair({ url, code: '123456' })).error, /wrong or has run out/, 'no code was made yet'); const { pairing } = bridge.newPairing('chat'); assert.match(pairing.url, /\/p\/chat#[A-Z2-9]{24}$/); assert.match((await a.l.pair({ url, code: pairing.code === '000000' ? '111111' : '000000' })).error, /wrong/);
  assert.deepEqual(await a.l.pair({ url, code: `${pairing.code.slice(0, 3)} ${pairing.code.slice(3)}` }), { linked: true, name: 'MY-PC', url }); assert.equal(a.settings.ollamaUrl, `${url}/p/ollama`); assert.match((await link(url).l.pair({ url, code: pairing.code })).error, /wrong or has run out/, 'a code works once');
  assert.equal((await (await a.fetch(`${url}/p/ollama/api/tags`)).json()).models[0].name, 'pc-model:4b'); assert.match(await (await a.fetch(`${url}/p/ollama/api/chat`, { method: 'POST', body: JSON.stringify({ model: 'pc-model:4b', messages: [{ role: 'user', content: 'hi' }] }) })).text(), /your [\s\S]*PC\./);
  assert.deepEqual((await a.l.engines()).engines.map((e) => [e.id, e.url]), [['local-lm', `${url}/p/engine/local-lm`]]); assert.equal((await a.l.limits()).models['pc-model:4b'].auto, 32768); assert.equal((await a.fetch(`${url}/p/engine/local-lm/models`)).status, 200);
  got.length = 0; const no = []; for (const [m, p] of [['DELETE', '/p/ollama/api/delete'], ['POST', '/p/ollama/api/pull'], ['POST', '/p/ollama/api/create'], ['GET', '/p/ollama/../../api/settings'], ['GET', '/p/asks'], ['POST', '/p/asks/x'], ['GET', '/p/chat/abc'], ['POST', '/p/test'], ['GET', '/p/engine/other/models'], ['POST', '/p/engine/local-lm/api/v1/models/unload'], ['GET', '/api/settings']]) no.push((await a.fetch(url + p, { method: m, ...(m === 'GET' ? {} : { body: '{"model":"pc-model:4b"}' }) })).status);
  assert.ok(no.every((s) => s === 403 || s === 404), no.join()); assert.deepEqual(got, [], 'none of it reached a model server');
  assert.equal((await fetch(`${url}/p/ollama/api/tags`)).status, 401, 'nobody without the key'); assert.equal((await fetch(`${url}/p/ollama/api/tags`, { headers: { 'x-comedy-phone': 'x'.repeat(43) } })).status, 401);
  // A phone that approves requests (the web page) can't use the models, and a code is only for what it was made for
  const page = bridge.newPairing('page').pairing; const as = (body) => fetch(`${url}/p/pair`, { method: 'POST', body: JSON.stringify(body) }); assert.equal((await as({ app: 'chat', code: page.code })).status, 403); const { token } = await (await as({ code: page.code })).json(); assert.ok(token);
  assert.equal((await fetch(`${url}/p/asks`, { headers: { 'x-comedy-phone': token } })).status, 200); assert.equal((await fetch(`${url}/p/ollama/api/tags`, { headers: { 'x-comedy-phone': token } })).status, 404); assert.equal((await as({ code: bridge.newPairing('chat').pairing.code })).status, 403);
  // Turned off on the PC, removed on the PC, gone
  assert.deepEqual(await a.l.check(), { ok: true, name: 'MY-PC' }); settings.phoneModels = false; assert.equal((await a.l.check()).why, 'off'); assert.equal((await fetch(`${url}/p/hello`)).status, 404, 'not even its name'); settings.phoneModels = true; bridge.removeDevice(bridge.status().devices.find((d) => d.app === 'chat').id); assert.equal((await a.l.check()).why, 'unpaired'); await a.l.remove(); assert.equal(a.settings.pcLink, null);
});

test('the key for the PC goes to the PC only, and only to one on the own network', async () => {
  for (const [t, at] of [['192.168.1.5', 'http://192.168.1.5:7780'], [' http://10.0.0.7:7781/x ', 'http://10.0.0.7:7781'], ['100.101.1.2', 'http://100.101.1.2:7780'], ['my-pc', 'http://my-pc:7780'], ['pc.local', 'http://pc.local:7780'], ['example.com', ''], ['8.8.8.8', ''], ['https://192.168.1.5', ''], ['192.168.1.5.evil.com', ''], ['http://evil.com#192.168.1.5', ''], ['172.32.0.1', ''], ['', '']]) assert.equal(pcAddress(t), at, t);
  const seen = []; const real = async (u) => { const n = new URL(u).searchParams.get('n'); return new Response(JSON.stringify({ comedy: 1, name: 'x', proof: crypto.createHmac('sha256', crypto.createHash('sha256').update('T').digest('hex')).update(n).digest('hex') })); };
  const l = createPcLink({ getSettings: () => ({ pcLink: { url: 'http://192.168.1.5:7780', name: 'x', id: 'a', token: 'T' } }), saveSettings: async () => {}, fetchImpl: real }); const f = l.withKey(async (u, i) => { seen.push([String(u), i?.headers?.['x-comedy-phone'] || '']); }); for (const u of ['http://192.168.1.5:7780/p/ollama/api/tags', 'http://192.168.1.5:77801/p/ollama', 'http://192.168.1.5:7780.evil.com/p/x', 'https://api.openai.com/v1/models']) await f(u); assert.deepEqual(seen.map((x) => x[1]), ['T', '', '', '']);
  assert.equal(neighbours({ wlan0: [{ address: '192.168.7.20', family: 'IPv4', internal: false }], lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }] }).length, 253);
  // The link stays on its phone: not in an export, and not overwritten by an import
  const mine = { pcLink: { url: 'http://192.168.1.5:7780', name: 'PC', token: 'SECRET' }, ollamaUrl: 'http://192.168.1.5:7780/p/ollama', apiKeys: {} }; const out = splitSettings(mine); assert.ok(!JSON.stringify(out).includes('SECRET') && !('ollamaUrl' in out.settings)); const next = mergeSettings(mine, { ollamaUrl: 'http://127.0.0.1:11434', pcLink: { url: 'http://1.2.3.4', token: 'x' }, phoneModels: true }, { defaults: { ollamaUrl: '', pcLink: null, phoneModels: false } }); assert.equal(next.ollamaUrl, mine.ollamaUrl); assert.equal(next.pcLink.token, 'SECRET'); assert.notEqual(next.phoneModels, true);
});

test('another device at the PC’s address never gets the key, and the PC is found again at a new one', async () => {
  const { bridge, url } = await pc(); const heard = []; const other = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; heard.push(JSON.stringify([q.url, q.headers, b])); const n = new URL(q.url, 'http://x').searchParams.get('n'); r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ comedy: 1, name: 'MY-PC', models: [], ...(other.lies ? { proof: crypto.createHmac('sha256', 'a guess').update(String(n)).digest('hex') } : {}) })); }); const fake = `http://127.0.0.1:${await listen(other)}`;
  const a = link(url); await a.l.pair({ url, code: bridge.newPairing('chat').pairing.code }); const { token } = a.settings.pcLink; assert.ok(token.length > 30 && a.settings.pcLink.id);
  a.settings.pcLink = { ...a.settings.pcLink, url: fake }; for (const lies of [false, true]) { other.lies = lies; await assert.rejects(a.fetch(`${fake}/p/ollama/api/chat`, { method: 'POST', body: '{"messages":[{"role":"user","content":"private"}]}' }), (e) => e.cause.code === 'ECONNREFUSED'); assert.deepEqual((await a.l.engines()).engines, []); }
  assert.ok(heard.length >= 2 && !heard.join().includes(token) && !heard.join().includes('private'), 'neither the key nor the message');
  assert.deepEqual(await a.l.check(), { ok: true, name: 'MY-PC' }); assert.equal(a.settings.pcLink.url, url, 'found by what only this PC knows'); assert.equal(a.settings.ollamaUrl, `${url}/p/ollama`); assert.equal((await a.fetch(`${url}/p/ollama/api/tags`)).status, 200); assert.ok(!heard.join().includes(token));
});

test('the whole app: Chat Mode only, a cloud model, the PC’s model, locked keys, Export All and Import All', { timeout: 170000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { bridge, url } = await pc(); const home = path.join(tmp, 'phone'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9' })); const app = await serve({ home }); closers.push(() => app.close());
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` });
  const js = async (code) => (await askPage(engine, 'p', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; const head = { 'x-comedy': '1', 'content-type': 'application/json' }; const say = async (text, answer) => { const i = $('#input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 100)); $('#send-btn').click(); return until(() => $$('.msg').at(-1)?.innerText.includes(answer) && $$('.msg').at(-1).innerText); }; const shown = (s) => $$(s).some((x) => x.getClientRects().length); ${code} })()`)).value;
  const ready = "await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot'));";
  for (let i = 0; i < 100; i++) { try { await js(`${ready} return 1;`); break; } catch (e) { if (i > 2) throw e; } }
  assert.equal(await js("return ['#mode-btn', '#perm-btn', '#workspace-chip', '#env-btn', '#open-automations', '#open-customizations', '#open-environments', '#open-cli', '#toggle-panel', '#project-tree'].filter(shown).join();"), '', 'nothing of a PC is shown');
  // A key: locked on the phone's disk, and a cloud model answers
  assert.equal(await js(`const s = await (await fetch('/api/settings', { method: 'PUT', headers: head, body: JSON.stringify({ apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: 'http://127.0.0.1:${cp}/v1' }, extraModels: { openai: ['cloud-model'] }, autoTitle: false }) })).json(); return s.keys.openai + ' ' + s.keyring.backend;`), '…1234 android'); const disk = fs.readFileSync(path.join(home, 'data', 'settings.json'), 'utf8'); assert.match(disk, /"openai": "android:/); assert.ok(!disk.includes('right-one')); await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` });
  assert.match(await js(`${ready} await until(() => /cloud-model/.test($('#model-label').textContent)); return await say('What can I cook?', 'risotto.');`), /A tomato risotto\./); const sent = JSON.parse(cloud.last); const tools = sent.tools.map((x) => x.function.name); assert.ok(tools.includes('web_search') && tools.includes('remember')); for (const n of ['computer', 'run_command', 'web_interact', 'write_file', 'open_application', 'create_image']) assert.ok(!tools.includes(n), n); assert.match(sent.messages[0].content, /You are in Comedy Chat, the Android app/);
  // The PC, in Settings
  assert.match(await js(`$('#open-settings').click(); (await until(() => $('[data-tab=pc]'))).click(); await until(() => $('#pc-find')); $('#pc-url').value = '${url.slice(7)}'; $('#pc-code').value = '${bridge.newPairing('chat').pairing.code}'; $('#pc-go').click(); await until(() => /Connected · /.test($('#pc-state')?.textContent || '')); return $('#modal').innerText;`), /MY-PC[\s\S]*Connected · 2 models/); const linked = fs.readFileSync(path.join(home, 'data', 'settings.json'), 'utf8'); assert.match(linked, /"token": "android:/);
  assert.match(await js("while (window.__comedyBack()) await new Promise((r) => setTimeout(r, 150)); $('#model-btn').click(); const row = await until(() => $$('#model-menu .m-item').find((x) => /pc-model/.test(x.innerText))); const at = $('#model-menu').getBoundingClientRect(); if (at.top < 0 || at.bottom > innerHeight || at.left < 0 || at.right > innerWidth || at.height < 140) throw new Error('the model menu isn’t on the screen: ' + JSON.stringify(at)); row.click(); return await say('And from the PC?', 'PC.');"), /From your PC\./); assert.ok(!JSON.stringify(await js("return await (await fetch('/api/settings', { headers: head })).json();")).includes('"token"'), 'the page never sees the key');
  // Commands: the phone's own
  assert.equal(await js("const i = $('#input'); i.value = '/'; i.dispatchEvent(new Event('input', { bubbles: true })); await until(() => $$('#slash-menu .m-item').length); const l = $$('#slash-menu .m-item').map((x) => x.innerText.split(/\\s/)[0]); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return ['/memory', '/chess', '/translate', '/agent', '/plan', '/perm', '/terminal', '/pr', '/commit', '/review', '/fix'].filter((c) => l.includes(c)).join();"), '/memory,/chess,/translate');
  // Everything out into one file, and into another phone
  assert.match(await js("$('#export-all').click(); await until(() => $$('.ev-part').length); const parts = $$('.ev-part [data-part]').map((x) => x.dataset.part).join(); $('[data-x=go]').click(); await until(() => $('.ev-done')); return parts + ' ' + $('.ev-done').innerText;"), /^settings,memory,chats,keys\s+Exported → comedy-harness-everything-.*\.zip/);
  const file = path.join(home, 'saved', fs.readdirSync(path.join(home, 'saved'))[0]); const zip = await openZip(file); assert.ok([...zip.entries].length > 2); await zip.close?.(); assert.ok(!fs.readFileSync(file).includes('right-one'));
  assert.equal(await js(`await (await fetch('/api/sessions', { headers: head })).json().then((l) => Promise.all(l.map((s) => fetch('/api/sessions/' + s.id, { method: 'DELETE', headers: head })))); const buf = Uint8Array.from(atob('${fs.readFileSync(file).toString('base64')}'), (c) => c.charCodeAt(0)); const { id } = await (await fetch('/api/everything/receive', { method: 'POST', headers: head, body: JSON.stringify({ name: 'x.zip', size: buf.length }) })).json(); await fetch('/api/everything/piece?id=' + id + '&at=0', { method: 'POST', headers: { 'x-comedy': '1' }, body: buf }); const seen = await (await fetch('/api/everything/inspect', { method: 'POST', headers: head, body: JSON.stringify({ id }) })).json(); await fetch('/api/everything/import', { method: 'POST', headers: head, body: JSON.stringify({ id, parts: ['chats'] }) }); await until(async () => (await (await fetch('/api/sessions', { headers: head })).json()).length); return seen.platform + ' ' + (await (await fetch('/api/sessions', { headers: head })).json()).length;`), 'android 1');
});

test('a PC does not change: nothing of the phone is on in a normal page or server', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'); assert.ok(!/phone\.css/.test(read('public/index.html')), 'the phone’s styles are for the app only'); for (const m of read('public/phone.css').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) for (const sel of m[1].split(/,(?![^(]*\))/)) assert.match(sel.trim(), /^html\.phone\b/, sel.trim());
  assert.match(read('server.js'), /phoneModels: false,/, 'off until somebody turns it on'); assert.match(read('server.js'), /COMEDY_PHONE === '1' && await handlePcLink/); assert.match(read('server.js'), /COMEDY_PHONE !== '1'\) await phoneBridge\.start\(/);
});

// GitHub's pages of the releases, played here: "latest" leads to the newest one, and a file is there or not
function github() {
  const say = { tag: 'v9.8.7', app: true, up: true }; const asked = []; const server = http.createServer((q, r) => { asked.push(`${q.method} ${q.url}`); if (!say.up) { q.socket.destroy(); return; } const file = q.url.startsWith('/releases/download/'); r.writeHead(file && !say.app ? 404 : 302, { location: file ? 'https://files.test/x' : `http://127.0.0.1/1-7x2/comedy-harness/releases/${say.tag ? `tag/${say.tag}` : ''}` }); r.end(); }); return { say, asked, server };
}

test('a newer version: the number of the newest release, and only when the app is in it', async () => {
  const { say, asked, server } = github(); const releases = `http://127.0.0.1:${await listen(server)}/releases`; const look = async (currentVersion) => { const r = await checkPhoneUpdate({ currentVersion, releases }); return [r.state, r.remote?.version, r.url]; };
  assert.deepEqual(await look('9.8.6'), ['available', '9.8.7', `${releases}/download/v9.8.7/${apkFilename('9.8.7')}`]); assert.deepEqual(asked.splice(0), ['GET /releases/latest', 'HEAD /releases/download/v9.8.7/comedy-chat-9.8.7-android.apk'], 'two small questions, and no file is downloaded');
  assert.equal((await look('9.8.7'))[0], 'current'); assert.equal((await look('9.10.0'))[0], 'current', '10 is more than 8'); say.app = false; assert.equal((await look('1.0.0'))[0], 'current', 'a release without the app is nothing to offer');
  say.app = true; for (const bad of ['v9.8.7-beta', 'latest', '']) { say.tag = bad; assert.equal((await look('1.0.0'))[0], 'unknown', bad); } say.up = false; assert.equal((await look('1.0.0'))[0], 'unknown', 'no internet');
});

// 1.0.64 was four minutes old, and the app said nothing: it had looked just before, and "nothing new" counted for half an hour, also
// after closing and opening it. (2026-12-27; the PC's app did the same.)
test('a release that just came out: "nothing new" is not remembered for long, and not across a restart', async (t) => {
  const { say, asked, server } = github(); const phone = [process.env.COMEDY_PHONE, process.env.COMEDY_RELEASES]; const put = (a, b) => { for (const [k, v] of [['COMEDY_PHONE', a], ['COMEDY_RELEASES', b]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; }; t.after(() => put(...phone));
  const start = (DATA, o = {}) => createSelfUpdates({ APP_VERSION: '9.8.6', DATA, ROOT, live: { settings: {} }, ...o }); const older = (DATA, minutes) => { const f = path.join(DATA, 'self-update.json'); const j = JSON.parse(fs.readFileSync(f, 'utf8')); fs.writeFileSync(f, JSON.stringify({ ...j, checkedAt: Date.now() - minutes * 60e3 })); };
  put('1', `http://127.0.0.1:${await listen(server)}/releases`); const a = fs.mkdtempSync(path.join(tmp, 'upd-')); say.tag = 'v9.8.6';
  let app = start(a); assert.equal((await app.selfUpdateState()).state, 'current'); asked.splice(0); await app.selfUpdateState(); assert.deepEqual(asked, [], 'not asked again at once'); say.tag = 'v9.8.7';
  older(a, 2); app = start(a); assert.equal((await app.selfUpdateState()).state, 'available', 'the phone, two minutes later'); asked.splice(0); older(a, 20); app = start(a); assert.equal((await app.selfUpdateState()).state, 'available'); assert.deepEqual(asked, [], 'what is there stays there');
  // The PC: GitHub's API is asked again after a restart, but not at every start in a row, and every half hour while it runs
  put(undefined, undefined); let calls = 0; const pcApp = () => start(b, { github: { api: async () => { calls++; return []; } }, netWatch: { get: async () => ({ online: true }) } }); const b = fs.mkdtempSync(path.join(tmp, 'upd-')); const ask = async (x) => { const n = calls; const r = await x.selfUpdateState(); return `${r.state} ${calls > n}`; };
  let desk = pcApp(); assert.equal(await ask(desk), 'current true'); assert.equal(await ask(desk), 'current false'); desk = pcApp(); assert.equal(await ask(desk), 'current false', 'opened again at once'); older(b, 10); desk = pcApp(); assert.equal(await ask(desk), 'current true', 'opened again ten minutes later'); assert.equal(await ask(desk), 'current false');
});

test('the app says when there is a newer version, and its button gets it', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { asked, server } = github(); const releases = `http://127.0.0.1:${await listen(server)}/releases`; const home = path.join(tmp, 'phone-update'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9' }));
  const app = await serve({ home, env: { COMEDY_RELEASES: releases } }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile-update'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('u', 'open', { url: `http://127.0.0.1:${app.port}/` });
  const js = async (code) => (await askPage(engine, 'u', `(async () => { const $ = (s, e = document) => e.querySelector(s); const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; const b = () => { const x = $('#update-btn'); const r = x.getBoundingClientRect(); return x.getClientRects().length && r.left >= 0 && r.right <= innerWidth && r.top >= 0 ? x : null; }; ${code} })()`)).value;
  await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); await until(b, 30000); return 1;"); assert.equal(await js("return b().innerText.trim() + ' / ' + b().title;"), 'Update / Comedy Chat 9.8.7 is ready on GitHub Releases');
  assert.equal(await js("window.__went = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { e.preventDefault(); window.__went.push(a.href); } }, true); b().click(); const m = await until(() => /Update to 9\\.8\\.7\\?/.test($('#modal')?.innerText || '') && $('#modal')); if (!/Android installs it over this one/.test(m.innerText)) throw new Error(m.innerText); [...m.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Download').click(); await until(() => window.__went.length); return window.__went.join();"), `${releases}/download/v9.8.7/comedy-chat-9.8.7-android.apk`);
  // (Since 2027-01-01 the app gets the file itself and the browser only when that fails, as here: comedy-chat-update.test.mjs. Until then this said that the app asks for nothing.)
  assert.deepEqual(asked.filter((x) => x.startsWith('GET /releases/download')), ['GET /releases/download/v9.8.7/SHA256SUMS'], 'it tried the app’s own way first, and that leads nowhere here');
  // Settings → General turns it off, and it stays off
  assert.equal(await js("$('#open-settings').click(); const box = await until(() => $('#s-update-check')); const row = box.closest('label'); if (row.hidden || !/newer version of Comedy Chat/.test(row.innerText)) throw new Error('the setting: ' + row.innerText); await fetch('/api/settings', { method: 'PUT', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ updateCheck: false }) }); return (await (await fetch('/api/self-update?force=1', { headers: { 'x-comedy': '1' } })).json()).state;"), 'off');
});
