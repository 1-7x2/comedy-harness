// A phone's photo (6 MB) went from the page to the server eight times for one answer: with every save, every look at it and the question
// to the model. Now once, and after that only its number (public/photosonce.js, 2026-12-29). What arrives, and what is on the disk, has
// to be the same as before to the last letter, also when the server was started again in between and has no photo any more.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { encodePng } from '../../lib/media/png.js';
import { findBrowser } from '../../lib/shot.js';
import { BIG, createKeeper, createSender, HEADER, MARK } from '../../public/photosonce.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-photo-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } });
let seed = 5; const letters = (n) => { let s = ''; const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; while (s.length < n) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; s += all[(seed >> 16) & 63]; } return s; };
const copy = (x) => JSON.parse(JSON.stringify(x)); const answer = (status, headers = {}) => ({ status, ok: status < 300, headers: { get: (k) => headers[k] ?? null } });
// A server as server.js does it: claim before anything, then the body with the pictures put back
function pretend(opts) {
  let keeper = createKeeper(opts); const got = []; const sizes = []; let refused = 0;
  const go = async (body, headers) => { sizes.push(body.length); const req = { headers: { ...headers } }; if (!keeper.claim(req)) { refused++; return answer(409, { [HEADER]: 'gone' }); } got.push(keeper.restore(JSON.parse(body), req)); return answer(200); };
  return { go, got, sizes, refused: () => refused, restart: () => { keeper = createKeeper(opts); } };
}

test('the picture goes along once, and every request arrives as it was', async () => {
  const photo = letters(BIG * 3); const other = letters(BIG + 7); const s = pretend(); const page = createSender();
  const chat = { id: 'c', messages: [{ role: 'user', content: 'What is it?', attachments: [{ name: 'a.jpg', data: photo }, { name: 'b.jpg', data: other }] }, { role: 'assistant', content: '' }] };
  const asks = { payload: { messages: [{ content: [{ type: 'text', text: 'What is it?' }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${photo}` } }] }], n: null, on: false, list: [1, [2, { x: other }]] } };
  for (const what of [chat, { images: [{ data: photo }] }, asks, chat]) { await page.send(s.go, copy(what)); assert.deepEqual(s.got.at(-1), what); }
  assert.ok(s.sizes[0] > BIG * 4, 'the first time with both'); assert.deepEqual(s.sizes.slice(1).map((n) => n < 2000), [true, true, true], s.sizes.join()); assert.equal(s.refused(), 0);
});

test('the server has no picture any more: it says so before it does anything, and gets all of it once more', async () => {
  const photo = letters(BIG * 2); const s = pretend(); const page = createSender(); const chat = { a: photo, b: [`data:image/png;base64,${photo}`] };
  await page.send(s.go, chat); s.restart(); await page.send(s.go, chat); assert.equal(s.refused(), 1); assert.equal(s.got.length, 2, 'handled once'); assert.deepEqual(s.got[1], chat); await page.send(s.go, chat); assert.ok(s.sizes.at(-1) < 500); assert.deepEqual(s.got[2], chat);
  // What is saved again is what is there by then
  s.restart(); let now = 'old'; const ready = page.pack({ t: now, photo }); now = 'new'; await page.send(s.go, ready, () => ({ t: now, photo })); assert.equal(s.got.at(-1).t, 'new'); assert.equal(s.got.at(-1).photo, photo);
  // Too many of them: the ones that weren't used for longest go, on both sides, and nothing gets lost
  const small = pretend({ room: BIG * 3 }); const p2 = createSender({ room: BIG * 9 }); const many = Array.from({ length: 6 }, () => letters(BIG + 1)); for (let round = 0; round < 3; round++) for (const m of many) { await p2.send(small.go, { m }); assert.equal(small.got.at(-1).m, m); }
  const p3 = createSender({ room: BIG * 2 }); const s3 = pretend(); for (let round = 0; round < 2; round++) for (const m of many) { await p3.send(s3.go, { m }); assert.equal(s3.got.at(-1).m, m); }
});

test('two requests at once, a refusal of another kind, and texts that only look like it', async () => {
  const photo = letters(BIG * 2); const s = pretend(); const page = createSender(); const three = await Promise.all([1, 2, 3].map((n) => page.send(s.go, { n, photo }))); assert.ok(three.every((r) => r.ok)); assert.deepEqual(s.got.map((x) => [x.n, x.photo === photo]), [[1, true], [2, true], [3, true]]);
  // A request that failed brought nothing that counts
  const p2 = createSender(); await p2.send(async () => answer(500), { photo }); await p2.send(s.go, { photo }); assert.equal(s.got.at(-1).photo, photo); assert.equal(s.refused(), 0); let calls = 0; const no = await p2.send(async () => { calls++; return answer(409); }, { photo }); assert.equal(no.status, 409); assert.equal(calls, 1, 'another 409 is not ours');
  // Somebody writes the mark into a message, and a long text that is no picture
  const like = { a: `${MARK}abc:`, b: `${MARK}abc=0|x`, c: MARK, f: `${MARK}!x` }; const odd = { ...like, d: `${'word '.repeat(BIG)}`, e: 'ü'.repeat(BIG + 5), photo }; await page.send(s.go, odd); assert.ok(s.got.at(-1).d === odd.d && s.got.at(-1).e === odd.e && s.got.at(-1).photo === photo); for (const k of Object.keys(like)) assert.equal(s.got.at(-1)[k], like[k], k); await page.send(s.go, like); assert.deepEqual(s.got.at(-1), like, 'also without a picture beside it');
  const plain = pretend(); await createSender().send(plain.go, { t: 'hello', n: 1 }); assert.deepEqual(plain.got, [{ t: 'hello', n: 1 }]); assert.deepEqual(createSender().pack({ t: 'hello' }).headers, {}, 'without a picture nothing changes');
  const keeper = createKeeper(); assert.equal(keeper.claim({ headers: { [HEADER]: 'nobody' } }), false); assert.equal(keeper.claim({ headers: {} }), true);
});

test('in the app: a photo in a chat, asked about twice, with the server started again in between', { timeout: 240000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const listen = async (on) => { const s = http.createServer(on); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return s.address().port; };
  const photo = encodePng({ width: 900, height: 900, channels: 4, data: (() => { const d = new Uint8Array(900 * 900 * 4); let x = 7; for (let i = 0; i < d.length; i += 4) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = 190 + (x >> 16) % 40; d[i + 1] = 30 + (x >> 8) % 30; d[i + 2] = 50; d[i + 3] = 255; } return d; })() }).toString('base64');
  const heard = []; const model = await listen(async (q, r) => {
    let b = ''; for await (const c of q) b += c; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; }
    const pictures = (b.match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g) || []).map((x) => x.length); heard.push({ pictures, mark: b.includes('photo:') }); r.writeHead(200, { 'content-type': 'text/event-stream' }); r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `Answer ${heard.length}.` }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'site'); for (const d of [path.join(data, 'sessions'), ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    language: 'en', projectsSeeded: true, onboarded: true, updateCheck: false, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', autoTitle: false, ghostSuggest: false, autoMemory: false, bigBrain: false,
    ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model}/v1` }, extraModels: { openai: ['gpt-4o'] }, lastModel: { provider: 'openai', name: 'gpt-4o' }, defaultWorkspace: ws, projects: [],
  }));
  const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => r(p)); }); });
  const env = { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const app = async () => { const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); const stop = () => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }); await new Promise((resolve, reject) => { const late = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(late); resolve(); } }); }); return stop; };
  let stop = await app(); closers.push(() => stop());
  // Between the page and the app: how much the page sends
  let sent = 0; const front = await listen((q, r) => {
    q.on('data', (c) => { sent += c.length; }); const on = http.request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers: { ...q.headers, host: `127.0.0.1:${port}`, ...(q.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); on.on('error', () => r.destroy()); q.pipe(on);
  });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('f', 'open', { url: `http://127.0.0.1:${front}/` }); await pageReady(engine, 'f');
  const js = async (code) => (await askPage(engine, 'f', `(async () => { const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f + ' ' + $('#messages').innerText.slice(-300)); }; const say = async (text, n) => { const i = $('#input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await pause(60); $('#send-btn').click(); await until(() => $$('.msg.assistant').length >= n && !$('#send-btn').classList.contains('stop')); await pause(900); }; ${code} })()`)).value;
  await js(`$('#new-chat').click(); await pause(150); const bytes = Uint8Array.from(atob('${photo}'), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bytes], 'photo.png', { type: 'image/png' })); $('#file-input').files = dt.files; $('#file-input').dispatchEvent(new Event('change', { bubbles: true })); await until(() => $('.attach-chip') && !/…\\)/.test($('.attach-chip').innerText)); await pause(200); return 1;`);
  await js("await say('What is in this photo?', 1); return 1;"); const first = sent; assert.ok(first > photo.length, 'it did go there'); assert.ok(first < photo.length * 2.6, `${(first / photo.length).toFixed(1)} times the photo for one answer`); // (its own size once, once more when two requests start together)
  const disk = () => { const f = fs.readdirSync(path.join(data, 'sessions')).filter((x) => x.endsWith('.json')); assert.equal(f.length, 1); return JSON.parse(fs.readFileSync(path.join(data, 'sessions', f[0]), 'utf8')); };
  const whole = (chat) => chat.messages.find((m) => m.attachments?.length)?.attachments[0]; assert.equal(whole(disk()).data, photo, 'on the disk it is all there, as before'); assert.ok(heard[0].pictures.length === 1 && heard[0].pictures[0] > 1000 && !heard[0].mark, JSON.stringify(heard[0]));
  await stop(); stop = await app(); await js("await say('And what colour is it?', 2); return 1;"); assert.equal(whole(disk()).data, photo, 'after a restart of the server, too'); assert.ok(!JSON.stringify(disk()).includes('photo:'), 'no number is left behind'); assert.ok(heard.at(-1).pictures.length >= 1 && !heard.at(-1).mark); assert.equal(disk().messages.filter((m) => m.role === 'assistant').length, 2);
  sent = 0; await js("await say('Thank you', 3); return 1;"); assert.ok(sent < photo.length / 4, `${sent} bytes for an answer after that`); assert.equal(whole(disk()).data, photo);
});
