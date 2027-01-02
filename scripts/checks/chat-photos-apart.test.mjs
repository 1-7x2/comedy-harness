// A phone wrote a chat with its photo whole about four times for one answer, 6 MB each time. Since 2027-01-02 its photos have files of
// their own there (lib/chatphotos.js). Whatever reads a chat has to get it as it was, to the last letter: the page, the model, Export
// All, a saved chat, Recently Deleted, and a PC that gets it. On a PC a chat stays one file (photos-travel-once.test.mjs looks at that).
// Run: node --test scripts/checks/chat-photos-apart.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { createChatPhotos, numberOf } from '../../lib/chatphotos.js';
import { createChatStore } from '../../lib/chatstore.js';
import { createEverything } from '../../lib/everything.js';
import { encodePng } from '../../lib/media/png.js';
import { findBrowser } from '../../lib/shot.js';
import { BIG } from '../../public/photosonce.js';
import { askPage } from './fixtures/page-ready.mjs';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-apart-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
let seed = 9; const letters = (n) => { let s = ''; const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; while (s.length < n) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; s += all[(seed >> 16) & 63]; } return s; };
const copy = (x) => JSON.parse(JSON.stringify(x));
// The real store on a folder of its own. wrote: what went to the disk, [file, letters]
let n = 0;
function store({ photosApart = true, dataDir = path.join(tmp, `data-${++n}`), slow = 0 } = {}) {
  const SESSIONS = path.join(dataDir, 'sessions'); fs.mkdirSync(SESSIONS, { recursive: true }); const wrote = []; const settings = { projects: [] };
  const atomicWrite = async (file, text) => { const half = `${file}.${Math.random().toString(36).slice(2)}.tmp`; await fsp.writeFile(half, text); if (slow) await new Promise((r) => { setTimeout(r, slow); }); for (let i = 0; ; i++) { try { await fsp.rename(half, file); break; } catch (e) { if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i > 40) throw e; await new Promise((r) => { setTimeout(r, 10 + i * 5); }); } } wrote.push([path.relative(dataDir, file).replace(/\\/g, '/'), text.length]); };
  const s = createChatStore({
    APP_VERSION: '1', atomicWrite, closeSession: async (id) => { await fsp.rm(path.join(SESSIONS, `${id}.json`), { force: true }); await s.dropPhotos(id); }, dataDir, DEFAULT_SETTINGS: {}, dropShots: async () => {}, EXPORT_FORMAT: 'comedy-harness-export',
    getSettings: () => settings, getTools: () => ({}), portableSettings: () => ({}), saveSettings: async () => {}, scratchDirFor: (id) => path.join(dataDir, 'scratch', id), SESSIONS, telemetry: { deleteSession: async () => {} }, photosApart,
  });
  closers.push(() => { for (const t of s.sqlPending.values()) clearTimeout(t); return s.sqlIndex.close?.(); });
  const files = (id) => { try { return fs.readdirSync(path.join(dataDir, 'chat-photos', id)).sort(); } catch { return []; } };
  return Object.assign(s, { wrote, files, dataDir, disk: (id) => fs.readFileSync(path.join(SESSIONS, `${id}.json`), 'utf8') });
}
const chatWith = (photo, more = {}) => ({ id: 'rice12345', title: 'Rice', created: 1, updated: 2, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'What is this?', ts: 1, attachments: [{ name: 'a.jpg', kind: 'image', mime: 'image/jpeg', data: photo }] }, { id: 'a', role: 'assistant', content: '', ts: 2 }], ...more });

test('a photo is written once, however often its chat is saved, and comes back to the last letter', async () => {
  const photo = letters(BIG * 9); const s = store(); const chat = chatWith(photo);
  for (const text of ['R', 'Rice', 'Rice, and', 'Rice, and a spoon.']) { chat.messages[1].content = text; chat.updated++; await s.writeSession(copy(chat)); assert.deepEqual(await s.readSession(chat.id), chat); }
  const big = s.wrote.filter(([, size]) => size > BIG); assert.equal(big.length, 1, JSON.stringify(s.wrote)); assert.match(big[0][0], /^chat-photos\/rice12345\//); assert.ok(s.wrote.filter(([f]) => f.startsWith('sessions/')).every(([, size]) => size < 2000));
  // The list and the search get it without the photo, a file you save with it
  const [listed] = await s.allSessions(); assert.equal(listed.messages[0].attachments[0].data, ''); assert.equal(listed.messages[0].attachments[0].name, 'a.jpg'); assert.deepEqual(await s.wholeChat(listed), chat); assert.match((await s.readChatMessages(chat.id)).output, /Rice, and a spoon/);
  // A second photo joins, the first one goes, then the last
  const two = letters(BIG + 3); chat.messages.push({ id: 'u2', role: 'user', content: 'And this?', ts: 5, attachments: [{ name: 'b.png', data: `data:image/png;base64,${two}` }, { name: 'again.jpg', data: photo }] }); await s.writeSession(copy(chat)); assert.equal(s.files(chat.id).length, 2); assert.deepEqual(await s.readSession(chat.id), chat);
  chat.messages.splice(0, 2); chat.messages[0].attachments.pop(); await s.writeSession(copy(chat)); assert.equal(s.files(chat.id).length, 1); assert.deepEqual(await s.readSession(chat.id), chat); chat.messages = []; await s.writeSession(copy(chat)); assert.deepEqual(s.files(chat.id), []);
});

test('a chat from before, a PC’s chat on the phone, and a phone’s chat on a PC', async () => {
  const photo = letters(BIG * 3); const chat = chatWith(photo); const pc = store({ photosApart: false }); await pc.writeSession(copy(chat)); assert.equal(pc.disk(chat.id), JSON.stringify(chat), 'on a PC it is one file, as before'); assert.deepEqual(pc.files(chat.id), []);
  const phone = store(); fs.writeFileSync(path.join(phone.dataDir, 'sessions', `${chat.id}.json`), JSON.stringify(chat)); assert.deepEqual(await phone.readSession(chat.id), chat); assert.deepEqual((await phone.allSessions())[0], chat); assert.deepEqual(await phone.wholeChat((await phone.allSessions())[0]), chat);
  const pinned = await phone.setSessionPinned(chat.id, true); assert.equal(pinned.pinned, true); assert.ok(phone.disk(chat.id).length < 2000, 'the next time it is saved, its photo gets a file'); assert.deepEqual(await phone.readSession(chat.id), { ...chat, pinned: true, archived: false });
  // The same folder, read by a PC: whole, and whole again when it is saved there
  const there = store({ photosApart: false, dataDir: phone.dataDir }); assert.deepEqual(await there.readSession(chat.id), { ...chat, pinned: true, archived: false }); await there.writeSession({ ...chat, title: 'PC' }); assert.equal(JSON.parse(there.disk(chat.id)).messages[0].attachments[0].data, photo);
  // A saved chat and a bulk export have all of it
  const bundle = phone.exportBundle(await Promise.all((await phone.allSessions()).map(phone.wholeChat))); const other = store(); const got = await other.importBundle(copy(bundle), { applySettings: false }); assert.equal(got.added, 1); assert.equal((await other.readSession(chat.id)).messages[0].attachments[0].data, photo); assert.equal(other.files(chat.id).length, 1);
});

test('deleting, Recently Deleted and back, and what an app that was closed in the middle leaves behind', async () => {
  const photo = letters(BIG * 2); const s = store(); const chat = chatWith(photo); await s.writeSession(copy(chat)); await s.writeSession({ ...copy(chat), id: 'other12345' }); assert.equal(s.files(chat.id).length, 1);
  await s.trashSession(chat.id); assert.deepEqual(s.files(chat.id), []); assert.equal(s.files('other12345').length, 1, 'the same photo in another chat stays'); assert.equal(await s.readSession(chat.id), null); await s.restoreSession(chat.id); assert.deepEqual(await s.readSession(chat.id), chat); await s.deleteSession(chat.id); assert.deepEqual(s.files(chat.id), []);
  const lost = path.join(s.dataDir, 'chat-photos', 'gone12345'); const fresh = path.join(s.dataDir, 'chat-photos', 'new12345'); for (const d of [lost, fresh]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'x.json'), '""'); } const long = new Date(Date.now() - 2 * 3600e3); fs.utimesSync(lost, long, long); fs.utimesSync(path.join(s.dataDir, 'chat-photos', 'other12345'), long, long);
  assert.equal(await s.sweepPhotos(), 1); assert.deepEqual(fs.readdirSync(path.join(s.dataDir, 'chat-photos')).sort(), ['new12345', 'other12345'], 'a new chat’s photos may be there before the chat is');
  // A photo that is gone: the chat still opens, and the next save doesn't make up a photo
  const f = path.join(s.dataDir, 'chat-photos', 'other12345'); fs.rmSync(path.join(f, s.files('other12345')[0])); const open = await s.readSession('other12345'); assert.equal(open.messages[0].attachments[0].data, ''); assert.equal(open.messages[0].content, 'What is this?');
  fs.writeFileSync(path.join(f, `${numberOf(photo)}.json.12.tmp`), 'half a pho'); await s.writeSession({ ...copy(chat), id: 'other12345' }); assert.equal(s.files('other12345').length, 1); assert.equal((await s.readSession('other12345')).messages[0].attachments[0].data, photo);
});

test('whoever reads while it is saved gets a whole chat, and odd texts stay as they are', async () => {
  const s = store({ slow: 3 }); const photos = Array.from({ length: 4 }, () => letters(BIG + 50)); let stop = false; await s.writeSession(chatWith(photos[0]));
  const reader = (async () => { let seen = 0; while (!stop) { const c = await s.readSession('rice12345'); if (!c) continue; /* Windows lets nobody read a file in the moment it is replaced */ assert.ok(photos.includes(c.messages[0].attachments[0].data), 'never one without its photo'); seen++; } return seen; })();
  for (let i = 1; i < 24; i++) await s.writeSession(chatWith(photos[i % 4], { updated: i })); stop = true; assert.ok(await reader > 3);
  await Promise.all([1, 2, 3].map((i) => s.writeSession(chatWith(photos[i], { updated: 100 + i })))); assert.equal((await s.readSession('rice12345')).messages[0].attachments[0].data, photos[3]); assert.equal(s.files('rice12345').length, 1);
  const half = `${'x'.repeat(BIG)}\ud83d`; const odd = chatWith(letters(BIG), { id: 'odd12345', messages: [{ id: 'u', role: 'user', content: 'word '.repeat(BIG), attachments: [{ kind: 'text', name: 'a.txt', text: `${'ü\n'.repeat(BIG)}\ud800` }, { kind: 'text', name: 'b.txt', text: half }, { name: 'c', data: `data:image/png,${letters(BIG)}` }, { name: 'd', data: letters(BIG + 1) }], args: { '\u0002photo': 'mine', head: 'x' }, n: null, on: false, list: [1, [2, { x: letters(BIG + 2) }]] }] });
  await s.writeSession(copy(odd)); assert.deepEqual(await s.readSession('odd12345'), copy(odd)); assert.ok(s.disk('odd12345').length < BIG * 7, 'only what doesn’t change while it is written goes into files');
  // A chat of the list that is saved by mistake keeps the numbers it has
  const p = createChatPhotos({ dir: path.join(tmp, 'by-hand'), write: (f, t) => fsp.writeFile(f, t) }); const first = await p.apart(chatWith(photos[1])); await first.done(); const again = await p.apart(JSON.parse(first.text)); await again.done(); assert.equal(again.text, first.text); const back = JSON.parse(again.text); assert.equal(await p.whole(back), 0); assert.equal(back.messages[0].attachments[0].data, photos[1]);
});

test('no two pictures share a number', () => {
  const a = letters(BIG); const seen = new Set([numberOf(a)]); assert.equal(numberOf(`${a.slice(0, 5)}${a.slice(5)}`), [...seen][0]); let count = 1;
  for (let i = 0; i < 400; i++) { const at = (i * 7919) % (a.length - 2); const other = a[at] === 'A' ? 'B' : 'A'; seen.add(numberOf(a.slice(0, at) + other + a.slice(at + 1))); count++; if (a[at] !== a[at + 1]) { seen.add(numberOf(a.slice(0, at) + a[at + 1] + a[at] + a.slice(at + 2))); count++; } }
  for (let i = 1; i < 60; i++) { seen.add(numberOf(a.slice(0, -i))); seen.add(numberOf(`${a}${'A'.repeat(i)}`)); seen.add(numberOf(a.slice(i) + a.slice(0, i))); count += 3; } assert.equal(seen.size, count);
  const t = performance.now(); numberOf(letters(8e6)); assert.ok(performance.now() - t < 8000); for (const odd of ['', 'a', 'ü', '\ud83d']) assert.match(numberOf(odd), /^[0-9a-f]{32}-\d$/);
});

test('Export All of a phone has whole chats, and says how big they are', async () => {
  const photo = letters(BIG * 4); const s = store(); const chat = chatWith(photo); await s.writeSession(copy(chat)); await s.writeSession({ id: 'plain12345', title: 'Plain', created: 1, updated: 1, messages: [{ id: 'u', role: 'user', content: 'Hi' }] });
  const settings = {}; const all = createEverything({ dataDir: s.dataDir, version: '1', home: tmp, filesRoot: () => path.join(s.dataDir, 'none'), getSettings: () => settings, defaults: {}, replaceSettings: async () => {}, saveSettings: async () => {}, chats: s, memory: { exportFile: () => ({}) }, project: {} });
  const about = await all.overview(); assert.equal(about.chats.count, 2); assert.ok(about.chats.bytes > photo.length, `${about.chats.bytes}`);
  const j = await all.prepare({ parts: ['chats'] }); assert.ok(j.total > photo.length); for (let i = 0; i < 400 && all.status(j.job).state !== 'ready'; i++) await new Promise((r) => { setTimeout(r, 25); }); assert.equal(all.status(j.job).state, 'ready', all.status(j.job).error);
  const zip = path.join(s.dataDir, 'export', `${j.job}.zip`); const { openZip } = await import('../../lib/ziparchive.js');
  const z = await openZip(zip); const names = z.entries.map((x) => x.name); const text = (await z.read(z.entries.find((x) => x.name === 'chats/sessions/rice12345.json'))).toString('utf8'); await z.close?.(); assert.deepEqual(JSON.parse(text), chat); assert.ok(!names.some((x) => /chat-photos/.test(x)), names.join());
  // And into a PC, and into another phone
  for (const photosApart of [false, true]) { const to = store({ photosApart }); const into = createEverything({ dataDir: to.dataDir, version: '1', home: tmp, filesRoot: () => path.join(to.dataDir, 'none'), getSettings: () => settings, defaults: {}, replaceSettings: async () => {}, saveSettings: async () => {}, chats: to, memory: { exportFile: () => ({}) }, project: {} });
    const f = await into.receive({ size: fs.statSync(zip).size }); await into.piece(f.id, 0, fs.createReadStream(zip)); await into.inspect(f.id); const job = await into.start({ id: f.id, parts: ['chats'] }); for (let i = 0; i < 400 && !['done', 'failed'].includes(into.status(job.job)?.state); i++) await new Promise((r) => { setTimeout(r, 25); });
    assert.equal(into.status(job.job).state, 'done', JSON.stringify(into.status(job.job))); assert.deepEqual(await to.readSession(chat.id), chat); assert.equal(to.files(chat.id).length, photosApart ? 1 : 0); }
});

test('in Comedy Chat: two answers about a photo write it once', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const heard = []; const model = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; }
    heard.push((b.match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g) || []).map((x) => x.length)); r.writeHead(200, { 'content-type': 'text/event-stream' }); const words = ['Ri', 'ce ', 'and ', 'a ', 'spoon.']; for (const w of words) { r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: w } }] })}\n\n`); await new Promise((ok) => { setTimeout(ok, 250); }); } r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((ok) => { model.listen(0, '127.0.0.1', ok); }); closers.push(() => { model.closeAllConnections(); model.close(); });
  const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', onboarded: true, localEngineScan: false, updateCheck: false, modelsCatalogSync: false, ghostSuggest: false, autoTitle: false, autoMemory: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model.address().port}/v1` }, extraModels: { openai: ['gpt-4o'] }, lastModel: { provider: 'openai', name: 'gpt-4o' } }));
  const app = await serve({ home, env: { COMEDY_SEARCH_SOURCES: 'off' } }); closers.push(() => app.close()); const wrote = []; const real = app.phone.call; app.phone.call = (what, d) => { if (what === 'write' && /\/(?:sessions|chat-photos)\//.test(d.path)) wrote.push([d.path.replace(/^.*\/data\//, ''), (d.text || d.data || '').length]); return real(what, d); };
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` });
  const js = async (code) => (await askPage(engine, 'p', `(async () => { const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(30); } throw new Error('waited too long for ' + f + ' ' + $('#messages')?.innerText.slice(-200)); }; const say = async (text, n) => { const i = $('#input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await pause(60); $('#send-btn').click(); await until(() => $$('.msg.assistant').length === n && !$('#send-btn').classList.contains('stop') && /spoon\\./.test($$('.msg.assistant').at(-1).innerText)); await pause(700); }; ${code} })()`, { ms: 90000 })).value;
  const noise = encodePng({ width: 900, height: 900, channels: 4, data: (() => { const d = new Uint8Array(900 * 900 * 4); let x = 7; for (let i = 0; i < d.length; i += 4) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = 190 + (x >> 16) % 40; d[i + 1] = 30 + (x >> 8) % 30; d[i + 2] = 50; d[i + 3] = 255; } return d; })() }).toString('base64');
  await js(`await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); $('#new-chat-top').click(); await pause(150); const bytes = Uint8Array.from(atob('${noise}'), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bytes], 'photo.png', { type: 'image/png' })); $('#photo-input').files = dt.files; $('#photo-input').dispatchEvent(new Event('change', { bubbles: true })); await until(() => $('#attachments .attach-chip, #attachments .attachment, #attachments img')); await say('What is this?', 1); return 1;`);
  await js("await say('And what else?', 2); return 1;"); const big = wrote.filter(([, size]) => size > BIG); const saves = wrote.filter(([f]) => /^sessions\//.test(f));
  assert.equal(big.length, 1, `${big.length} times: ${big.map(([f, size]) => `${f} ${size}`).join(', ')}`); assert.match(big[0][0], /^chat-photos\//); assert.ok(saves.length >= 4, `${saves.length} saves`); assert.ok(heard.length >= 2 && heard.every((x) => x.length === 1 && x[0] > 1000), 'the model still sees it');
  // Started again: the photo is there, in the page and for the model
  await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` }); const shown = await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); const row = await until(() => $('.session-item')); if (!$('.msg.assistant')) row.click(); const img = await until(() => $('.msg.user img')); await until(() => img.complete && img.naturalWidth); return img.naturalWidth;"); assert.ok(shown > 50, `${shown}`);
  heard.length = 0; await js("await say('Thanks', 3); return 1;"); assert.ok(heard.at(-1).length === 1 && heard.at(-1)[0] > 1000); assert.equal(wrote.filter(([, size]) => size > BIG).length, 1);
});
