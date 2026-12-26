// Personalization (public/personalization.js): every choice reaches the model, in the system prompt and once more beside the
// newest message, nothing else in the prompt speaks against it, and compacting a chat takes neither it nor the memories
// away, in the app and in the terminal. And the old "Your Name (for greeting)" is the nickname.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../../public/personalization.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-personal-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may hold a file a moment longer */ } });
const set = (personalization, instructions = '') => ({ personalization, instructions });

test('every choice is in the system prompt and in the line beside the newest message', () => {
  for (const x of P.STYLES.filter((y) => y.id)) { const s = set({ style: x.id }); assert.ok(P.personalizationPrompt(s).includes(x.says), x.id); assert.ok(P.personalizationNote(s).includes(x.says), x.id); assert.equal(P.promptStyle(s).ownVoice, false); }
  for (const t of P.TRAITS) for (const v of Object.keys(t.says)) { const s = set({ [t.id]: v }); assert.ok(P.personalizationPrompt(s).includes(t.says[v]), `${t.id} ${v}`); assert.ok(P.personalizationNote(s).includes(t.says[v]), `${t.id} ${v}`); }
  assert.equal(P.promptStyle(set({ warmth: 'less' })).ownVoice, false, 'no “friendly and witty” beside it'); assert.equal(P.promptStyle({}).ownVoice, true);
  const own = set({ style: 'x', tones: [{ id: 'x', name: 'Narcissistic', text: 'Every good idea was its own.' }], nickname: 'badak', occupation: 'Student', about: 'I like\nold radios' }, 'Answer briefly.');
  const p = P.personalizationPrompt(own); for (const w of ['part of your system instructions', '“Narcissistic”', 'Every good idea was its own.', 'Answer briefly.', '“badak”', 'they/them, never he or she', 'Student', 'I like\n  old radios']) assert.ok(p.includes(w), w);
  assert.match(P.personalizationNote(own), /^\[System reminder from Comedy Harness, not typed by the user\..*Narcissistic.*Answer briefly\..*\]$/s); assert.match(P.personalizationPrompt(set({ style: 'y', tones: [{ id: 'y', name: 'Blunt' }] })), /Take the word at its full meaning/, 'a name alone is enough');
  assert.match(P.personalizationNote(set({}, 'x'.repeat(2000))), /every one of the custom instructions/, 'long ones are pointed to');
});

test('nothing chosen: no reminder to talk about, and every model still says they/them; turned off, none of it counts', () => {
  assert.equal(P.personalizationNote({}), ''); assert.match(P.personalizationPrompt({}), /never he or she/); assert.doesNotMatch(P.personalizationPrompt({}), /PERSONALIZATION/); assert.equal(P.personalizationNote(set({ nickname: 'badak' })), '', 'a name alone is no style');
  const off = set({ on: false, style: 'cynical', nickname: 'badak', emoji: 'less' }, 'Answer briefly.'); assert.equal(P.personalizationNote(off), ''); assert.doesNotMatch(P.personalizationPrompt(off), /badak|briefly|dry and/); assert.equal(P.nicknameOf(off), ''); assert.equal(P.keepToStyle('Hi 🎉', off), 'Hi 🎉');
  assert.match(P.whoRule(set({ pronouns: 'she/her' })), /it is the user and she\/her:/);
});

test('settings from anywhere come in clean', () => {
  const p = P.normalizePersonalization({ style: 'nope', warmth: 'lots', emoji: 'less', visuals: 'more', nickname: '  a\nb  ', tones: [{ id: 'candid', name: 'Mine' }, { name: '' }, null, { id: 'k', name: 'x'.repeat(90), text: 'y'.repeat(5000) }], junk: 1 });
  assert.deepEqual([p.on, p.style, p.warmth, p.emoji, p.visuals, p.nickname, p.junk], [true, '', '', 'less', '', 'a b', undefined]); assert.equal(p.tones.length, 2); assert.notEqual(p.tones[0].id, 'candid', 'never the id of a built-in one'); assert.equal(p.tones[1].name.length, P.TONE_NAME_MAX); assert.equal(p.tones[1].text.length, P.TONE_TEXT_MAX);
  for (const bad of [null, 'x', 5, []]) assert.deepEqual(P.normalizePersonalization(bad), P.PERSONALIZATION); assert.equal(P.normalizePersonalization({ style: 'k', tones: [{ id: 'k', name: 'K' }] }).style, 'k');
});

test('no emoji means none, but never in code, never when they are asked for', () => {
  const s = set({ emoji: 'less' }); assert.equal(P.keepToStyle('Done! 🎉 Next:\n- 🚀 Fast\n## 🎯 Goal\n`🚀` and ✔ © 100%\n```\n🚀\n```', s), 'Done! Next:\n- Fast\n## Goal\n`🚀` and ✔ © 100%\n```\n🚀\n```');
  assert.equal(P.keepToStyle('👨‍👩‍👧 family 🇮🇩', s), 'family'); assert.equal(P.keepToStyle('👍', s, { asked: ['Which emoji fits?', 'And now?'] }), '👍'); for (const t of ['no emoji please', 'ohne Emoji bitte', '别用表情']) assert.equal(P.keepToStyle('Hi 👍', s, { asked: [t] }), 'Hi', t); assert.equal(P.keepToStyle('Hi 🎉', set({})), 'Hi 🎉');
});

test('“call me …” and “my pronouns are …” in any of the languages, and not where it means something else', () => {
  for (const [t, want] of [['Call me Rafi from now on', { nickname: 'Rafi' }], ['please call me Dr. Smith', { nickname: 'Dr. Smith' }], ['my pronouns are he/him', { pronouns: 'he/him' }], ['I go by Kay', { nickname: 'Kay' }], ['use she/her for me', { pronouns: 'she/her' }], ['refer to me as they', { pronouns: 'they/them' }], ['call me "the boss"', { nickname: 'the boss' }], ['panggil aku Budi ya', { nickname: 'Budi' }], ['llámame Ana', { nickname: 'Ana' }], ['nenn mich Max', { nickname: 'Max' }], ['appelle-moi Léa', { nickname: 'Léa' }], ['me chame de Bia', { nickname: 'Bia' }], ['зови меня Саша', { nickname: 'Саша' }], ['以后叫我小明吧', { nickname: '小明' }], ['ケンと呼んで', {}], ['私のことはケンと呼んで', { nickname: 'ケン' }], ['저를 민수라고 불러 주세요', { nickname: '민수' }]]) assert.deepEqual(P.calledAs(t), want, t);
  for (const t of ['call me crazy, but it works', 'call me when you are done', 'call me back later', 'Use he/she in the text', 'My name is Rafi', 'dime la hora', 'I use any library', 'How do I call me.save() in JS?']) assert.deepEqual(P.calledAs(t), {}, t);
});

test('the terminal: the same places, one at a time', () => {
  assert.equal(P.setPersonal({}, 'tone', 'Candid').patch.personalization.style, 'candid'); assert.match(P.setPersonal({}, 'tone', 'Loud').error, /Choose one of/); assert.equal(P.setPersonal({}, 'visuals', 'simple').patch.personalization.visuals, 'less'); assert.match(P.setPersonal({}, 'emoji', 'lots').error, /more, default or less/);
  const a = P.addTone({}, 'Blunt', 'No sugar.'); assert.equal(a.patch.personalization.style, a.id); assert.match(P.addTone({}, 'candid').error, /built-in/); assert.deepEqual(P.removeTone(a.patch, 'blunt').patch.personalization.tones, []);
  const data = path.join(tmp, 'cli'); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, obsidianVault: '', userName: 'badak' }));
  const run = (...args) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), 'personalization', ...args], { cwd: tmp, env: { ...env(data), NO_COLOR: '1' }, encoding: 'utf8', windowsHide: true, timeout: 40000 }); return { code: r.status, out: r.stdout + r.stderr }; };
  assert.match(run().out, /Nickname\s+badak/, 'the greeting’s name'); assert.equal(run('pronouns', 'he/him').code, 0); assert.equal(run('emoji', 'lots').code, 1);
  const s = JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')); assert.deepEqual([s.personalization.nickname, s.personalization.pronouns, 'userName' in s], ['badak', 'he/him', false]);
});

test('nothing the app’s own prompt says speaks against a choice, and it stands last', () => {
  const app = read('public/app.js'); assert.match(app, /w\.emoji \? '' : "\\n- Don't use emoji in your replies\."/); assert.match(app, /w\.paragraphs \? NOTE_STYLE_PLAIN : NOTE_STYLE\}/); assert.match(app, /promptStyle\(state\.settings\)\.plain \? \[\]/);
  assert.ok(app.indexOf('p.push(personalizationPrompt(state.settings))') > app.indexOf('if (kept) p.push(kept);'), 'after the summary and what a compaction keeps');
  const settings = app.slice(app.indexOf('function openSettings('), app.indexOf('async function saveSettingsFrom(')); assert.doesNotMatch(settings, /Your Name|id="s-instr"|id="s-user"/); assert.match(settings, /id="s-personal"/);
  const nav = read('public/index.html').match(/id="open-[a-z]+"/g).join(' '); assert.match(nav, /open-customizations" id="open-personalization" id="open-memory"/);
});

// ------------------------------------------------------------------ live: what a model gets, before and after a compaction
const env = (data, more = {}) => ({ ...process.env, COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), ...more });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
async function ollama() {
  const calls = []; const m = { name: 'mock:7b', model: 'mock:7b', size: 4e9, digest: 'd', modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '7B' }, capabilities: ['completion', 'tools'] };
  const server = http.createServer(async (req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; let raw = ''; for await (const c of req) raw += c; const body = raw ? JSON.parse(raw) : {};
    if (req.url === '/api/version') return json({ version: '0.99.0' }); if (req.url === '/api/tags') return json({ models: [m] }); if (req.url === '/api/ps') return json({ models: [{ ...m, size_vram: 4e9 }] });
    if (req.url === '/api/show') return json({ capabilities: m.capabilities, details: m.details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 32768 } }); if (req.url !== '/api/chat') { res.writeHead(404); return res.end(); }
    calls.push(body); const sys = String(body.messages?.[0]?.content || ''); const content = /^You keep a small long-term memory/.test(sys) ? 'detail | Has a parrot named Kiwi | 0' : /summar/i.test(sys.slice(0, 300)) && !/PERSONALIZATION/.test(sys) ? 'Goal: small talk. They said hello and asked two things.' : 'All right. 🎉';
    if (body.stream === false) return json({ model: 'mock:7b', message: { role: 'assistant', content }, done: true });
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'mock:7b', message: { role: 'assistant', content }, done: false })}\n${JSON.stringify({ model: 'mock:7b', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); closers.push(() => { server.closeAllConnections(); server.close(); }); return { url: `http://127.0.0.1:${server.address().port}`, calls };
}
const seed = (url) => ({ projectsSeeded: true, onboarded: true, newDefaultsOn: 3, memoryKinds: 1, updateCheck: false, obsidianVault: '', webSearch: false, autoTitle: false, ghostSuggest: false, ollamaUrl: url, projects: [], lastModel: { provider: 'ollama', name: 'mock:7b' }, instructions: 'End with the word banana.', personalization: { style: 'x', tones: [{ id: 'x', name: 'Blunt' }], emoji: 'less', nickname: 'badak' },
  savedInfo: [{ id: 's1', text: 'Lives in Osaka', by: 'auto', section: 'you', created: 1 }, { id: 's2', text: 'No yellow, please.', created: 2 }], memories: [{ id: 'm1', text: 'Has a cat named Miso', category: 'person', source: 'auto', core: true, created: 3 }] });
function holdsAll(call, where) {
  const sys = call.messages[0].content; assert.equal(call.messages[0].role, 'system'); for (const w of ['PERSONALIZATION.', '“Blunt”', 'End with the word banana.', '“badak”', 'no emoji at all', 'Memory Summary:', 'Lives in Osaka', 'No yellow, please.', 'Has a cat named Miso']) assert.ok(sys.includes(w), `${where}: ${w}`);
  assert.doesNotMatch(sys, /witty/, `${where}: another tone`); assert.match(String(call.messages.at(-1).content), /\[System reminder from Comedy Harness[^\]]*“Blunt”[^\]]*banana/, `${where}: beside the newest message`);
}

test('the terminal keeps all of it after a compaction', { timeout: 90000 }, async () => {
  const { url, calls } = await ollama(); const data = path.join(tmp, 'term'); const ws = path.join(tmp, 'term-ws'); for (const d of [data, ws]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(seed(url)));
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '--dir', ws, '--model', 'ollama:mock:7b', '--mode', 'chat'], { cwd: ws, env: { ...env(data), NO_COLOR: '1' }, windowsHide: true }); let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; }); child.stdin.on('error', () => {});
  const ended = new Promise((r) => { child.on('exit', r); }); for (const l of ['hello there friend', 'and what about the second thing?', '/compact', 'one more question for you', '/exit']) child.stdin.write(`${l}\n`); child.stdin.end(); await Promise.race([ended, new Promise((r) => { setTimeout(r, 70000).unref(); })]); child.kill();
  const turns = calls.filter((c) => c.messages.some((m) => /one more question/.test(String(m.content)))); assert.ok(turns.length, out.slice(-1500)); const last = turns.find((c) => /PERSONALIZATION/.test(c.messages[0].content)); assert.ok(last); holdsAll(last, 'terminal');
  assert.match(last.messages[0].content, /Summary of the earlier part/, 'it was compacted'); assert.doesNotMatch(out, /🎉/, 'and no emoji came through');
});

test('the app: the window, the greeting, and all of it after a compaction', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { url, calls } = await ollama(); const data = path.join(tmp, 'app'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(seed(url))); const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: env(data, { COMEDY_PORT: String(port) }), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  await new Promise((resolve, reject) => { const to = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(to); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exit ${c}`))); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('p', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 'p');
  const js = async (code) => (await engine.op('p', 'evaluate', { js: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error('waited too long for ' + f); await pause(40); } }; const type = (sel, v) => { const f = $(sel); f.focus(); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); }; const menu = async (id, label) => { $('#pz-' + id).click(); (await until(() => $$('#pop .m-item').find((x) => x.querySelector('b').textContent === label))).click(); }; ${code} })()` })).value;
  const settings = async () => (await fetch(`http://127.0.0.1:${port}/api/settings`, { headers: { 'x-comedy': '1' } })).json(); const waitFor = async (f) => { for (let i = 0; i < 100; i++) { if (f(await settings())) return; await new Promise((r) => { setTimeout(r, 60); }); } assert.fail(`never saved: ${f}`); };
  assert.match(await js("return (await until(() => $('.ag-hero h2'))).textContent;"), /badak/);
  const seen = await js("await until(() => $('#open-personalization').getClientRects().length); $('#open-personalization').click(); await until(() => $('#pz-style')); return { tone: $('#pz-style').textContent.trim(), rows: $$('.pz-rows .mm-row').length, nick: $('#pz-nickname').value, instr: $('#pz-instructions').value };"); assert.deepEqual(seen, { tone: 'Blunt', rows: 6, nick: 'badak', instr: 'End with the word banana.' });
  await js("await menu('style', 'Candid'); await until(() => $('#pz-style').textContent.trim() === 'Candid'); await menu('lists', 'Less'); await until(() => $('#pz-lists').textContent.trim() === 'Less'); type('#pz-nickname', 'Rafi'); return true;"); await waitFor((s) => s.personalization.style === 'candid' && s.personalization.lists === 'less' && s.personalization.nickname === 'Rafi');
  await js("await menu('style', 'Add Your Own Tone…'); await until(() => $('#pz-tone-name')); $('[data-do=tone-save]').click(); await until(() => /name/.test($('.pz-tone .mw-err').textContent)); type('#pz-tone-name', 'candid'); $('[data-do=tone-save]').click(); await until(() => /already/.test($('.pz-tone .mw-err').textContent)); type('#pz-tone-name', 'Grumpy'); type('#pz-tone-text', 'Sighs a lot.'); $('[data-do=tone-save]').click(); await until(() => $('#pz-style')?.textContent.trim() === 'Grumpy'); return true;"); assert.equal((await settings()).personalization.tones.length, 2);
  await js("$('[data-do=tone-delete]').click(); await until(() => $('#pz-style').textContent.trim() === 'Default'); await menu('style', 'Blunt'); await until(() => $('#pz-style').textContent.trim() === 'Blunt'); type('#pz-nickname', 'badak'); await pause(700); $('.pz [data-do=close]').click(); await until(() => /badak/.test($('.ag-hero h2')?.textContent || '')); return true;");
  const say = (text, n) => js(`type('#input', ${JSON.stringify(text)}); await pause(150); $('#send-btn').click(); await until(() => $$('#messages .msg.assistant, #messages .msg.a, #messages .msg').filter((m) => /All right\\./.test(m.innerText)).length >= ${n}, 30000); await pause(500); return $('#messages').innerText;`);
  await say('hello there friend, I have a parrot named Kiwi', 1); assert.doesNotMatch(await say('and what about the second thing?', 2), /🎉/, 'no emoji'); await waitFor((s) => s.memories.some((m) => /parrot/.test(m.text)));
  await js("type('#input', '/compact'); await pause(200); $('#send-btn').click(); await pause(2500); return true;"); await say('one more question for you', 1); // (the answers from before are still there: it has gone out once its request is here)
  for (let i = 0; i < 400 && !calls.some((c) => c.messages.some((m) => /one more question/.test(String(m.content))) && /PERSONALIZATION/.test(c.messages[0].content)); i++) await new Promise((r) => { setTimeout(r, 50); });
  const last = calls.filter((c) => c.messages.some((m) => /one more question/.test(String(m.content))) && /PERSONALIZATION/.test(c.messages[0].content)).at(-1); assert.ok(last); holdsAll(last, 'app'); assert.match(last.messages[0].content, /Summary of the earlier part/, 'it was compacted'); assert.match(last.messages[0].content, /parrot named Kiwi/, 'and what it learned on the way is there too');
  await js("$('#open-memory').click(); await until(() => $$('.doc .mw-head').length === 2); return true;"); assert.deepEqual(await js("return $$('.doc .mw-head').map((x) => x.textContent);"), ['About You', 'In Your Own Words']);
});
