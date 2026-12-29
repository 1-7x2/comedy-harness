// A message sent while the AI works has the buttons of your other messages, and all of them have Rewind: that message and everything after
// it go out of the chat, also while the AI is still working, and the files changed after it can go back, too. What the user asked for on
// 2026-12-28. Run: node --test scripts/checks/rewind-to-a-sent-message.test.mjs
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
import { afterChange, beforeChange, configureCheckpoints, listCheckpoints, recordShellChanges, restore } from '../../lib/checkpoints.js';
import { createCliRewind } from '../../lib/cli/rewind.js';
import { findBrowser } from '../../lib/shot.js';
import { branchFrom, pathTo } from '../../public/sessiontree.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-rewmid-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

test('the copies of files know the message sent in the middle of a turn', async () => {
  configureCheckpoints({ dataDir: path.join(tmp, 'cp') }); const dir = path.join(tmp, 'ws'); fs.mkdirSync(dir, { recursive: true }); const f = (n) => path.join(dir, n); const read = (n) => (fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8') : null);
  const change = async (turn, n, text) => { const ctx = { turn: { chat: 'c', ...turn } }; await beforeChange(ctx, f(n)); fs.writeFileSync(f(n), text); await afterChange(ctx, f(n)); };
  const start = async () => { fs.rmSync(path.join(tmp, 'cp'), { recursive: true, force: true }); for (const n of fs.readdirSync(dir)) fs.rmSync(f(n)); fs.writeFileSync(f('a'), 'a0'); fs.writeFileSync(f('b'), 'b0'); await change({ id: 'm1' }, 'a', 'a1'); await change({ id: 'm1', mid: 's1' }, 'a', 'a2'); await change({ id: 'm1', mid: 's1' }, 'new', 'n'); await change({ id: 'm1', mid: 's2' }, 'b', 'b1'); };
  await start(); assert.deepEqual((await listCheckpoints('c')).map((c) => [c.turn, c.files.length]), [['m1', 3]], 'the list of turns is as it was'); assert.deepEqual((await listCheckpoints('c', { mid: true })).map((c) => [c.turn, c.kind, c.of]), [['m1', 'turn', undefined], ['s1', 'mid', 'm1'], ['s2', 'mid', 'm1']]);
  const r = await restore('c', { turn: 's1' }); assert.equal(r.done, true, JSON.stringify(r)); assert.deepEqual(['a', 'b', 'new'].map(read), ['a1', 'b0', null], 'as they were when the message was read, not as before the turn');
  const rest = await listCheckpoints('c', { mid: true }); assert.deepEqual(rest.filter((c) => c.kind !== 'rewind').map((c) => [c.turn, c.files.map((x) => path.basename(x.path))]), [['m1', ['a']]], 'what was undone is none of the turn’s changes any more');
  const dry = await restore('c', { turn: 'm1', dryRun: true }); assert.deepEqual(dry.items.map((x) => x.changedSince), [false], 'nobody changed it since: the undo did'); await restore('c', { turn: rest.find((c) => c.kind === 'rewind').turn, force: true }); assert.deepEqual(['a', 'b', 'new'].map(read), ['a2', 'b1', 'n'], 'and the undo can be undone');
  await start(); await restore('c', { turn: 'm1' }); assert.deepEqual(['a', 'b', 'new'].map(read), ['a0', 'b0', null], 'the whole turn, as ever'); assert.deepEqual((await listCheckpoints('c', { mid: true })).filter((c) => c.kind !== 'rewind'), [], 'and its messages in the middle go with it');
  // What a command changed after the message is added at the end of the turn, when the turn's own record may be the younger one
  await start(); fs.writeFileSync(f('b'), 'by a command'); await recordShellChanges({ turn: { chat: 'c2', id: 's1', of: 'm1' } }, [{ file: f('b'), existed: true, before: Buffer.from('b1') }]); await new Promise((ok) => { setTimeout(ok, 5); }); await recordShellChanges({ turn: { chat: 'c2', id: 'm1' } }, [{ file: f('b'), existed: true, before: Buffer.from('b0') }]);
  await restore('c2', { turn: 's1' }); assert.equal(read('b'), 'b1');
});

test('/rewind in the terminal lists it, and puts back only what came after it', async () => {
  configureCheckpoints({ dataDir: path.join(tmp, 'cli') }); const file = path.join(tmp, 'cli.txt'); fs.writeFileSync(file, '0'); const s = { id: 'cli', title: 'x', messages: [], updated: 1, activeLeaf: 't2' }; let last = null;
  for (const m of [{ id: 'm1', role: 'user', content: 'Build it' }, { id: 'a1', role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'write_file', args: {} }] }, { id: 't1', role: 'tool', toolCallId: 'c1', content: 'ok' }, { id: 's1', role: 'event', kind: 'steer', steer: 'message', from: 'terminal', content: 'In blue, please' }, { id: 'a2', role: 'assistant', content: '', toolCalls: [{ id: 'c2', name: 'write_file', args: {} }] }, { id: 't2', role: 'tool', toolCallId: 'c2', content: 'ok' }]) { s.messages.push({ ...m, parentId: last, ts: 1 }); last = m.id; }
  for (const [text, mid] of [['1', undefined], ['2', 's1']]) { const ctx = { turn: { chat: 'cli', id: 'm1', mid } }; await beforeChange(ctx, file); fs.writeFileSync(file, text); await afterChange(ctx, file); }
  const { cliRewind } = createCliRewind({ branchFrom, cliAgo: () => 'now', cliId: () => 'n', pathTo, srv: { listCheckpoints, restoreCheckpoint: restore, readSession: async () => s, writeSession: async () => {} } }); const log = console.log; const out = []; console.log = (x) => out.push(String(x));
  try { await cliRewind('cli', null, async () => true, { arg: '1 --both', session: s }); } finally { console.log = log; } assert.match(out.join('\n'), /In blue, please/); assert.equal(fs.readFileSync(file, 'utf8'), '1'); assert.equal(s.activeLeaf, 't1', 'the chat goes on before the message');
});

// ---- in the real page, with a pretend model that writes a file in each step and waits when it is told to
const asked = []; let hold = null; const waiting = () => new Promise((r) => { const t = setTimeout(r, 25000); hold = () => { clearTimeout(t); r(); }; });
const model = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; } const j = JSON.parse(b); asked.push(j);
  const all = JSON.stringify(j.messages); const step = j.messages.filter((m) => m.role === 'assistant' && /write_file/.test(JSON.stringify(m.tool_calls || ''))).length; const seen = /In blue, please/.test(all);
  r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`); const call = (name, args) => { ev({ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: `c${asked.length}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] }); ev({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }); r.end('data: [DONE]\n\n'); }; const say = (t) => { ev({ choices: [{ index: 0, delta: { content: t } }] }); ev({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }); r.end('data: [DONE]\n\n'); };
  if (!j.tools?.length || !/Make the page/.test(all)) return say('Fine.');
  if (!step) return call('write_file', { path: 'page.html', content: '<p>gray</p>\n' });
  if (step === 1 && !seen) { ev({ choices: [{ index: 0, delta: { content: 'Thinking about it. ' } }] }); await waiting(); if (r.destroyed || r.writableEnded) return; return call('list_dir', { path: '.' }); }
  if (step === 1) return call('write_file', { path: 'page.html', content: '<p>blue</p>\n' }); if (step === 2) return call('write_file', { path: 'blue.css', content: 'p{color:blue}\n' });
  ev({ choices: [{ index: 0, delta: { content: 'It is blue. ' } }] }); if (/WAIT/.test(all)) await waiting(); if (r.destroyed || r.writableEnded) return; say('Done.');
});
let at = null; // (one server and one browser for both)
async function start() {
  await new Promise((r) => { model.listen(0, '127.0.0.1', r); }); closers.push(() => { hold?.(); model.closeAllConnections(); model.close(); }); const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'site'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.mkdirSync(ws); const port = await freePort(); const m = { provider: 'openai', name: 'gpt-4o' };
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', projectsSeeded: true, onboarded: true, updateCheck: false, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', autoTitle: false, ghostSuggest: false, autoMemory: false, bigBrain: false, permissionPreset: 'workspace', ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model.address().port}/v1` }, extraModels: { openai: ['gpt-4o'] }, lastModel: m, defaultWorkspace: ws, projects: [{ id: 'p', name: 'site', path: ws }] }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); })); await new Promise((resolve, reject) => { const late = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(late); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exit ${c}`))); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('t', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 't');
  const js = async (code) => (await askPage(engine, 't', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const shown = (e) => !!e && e.getClientRects().length > 0; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f + ' ' + $('#messages').innerText.slice(-300)); };
    const type = (v) => { const i = $('#input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }; const working = () => $('#send-btn').classList.contains('stop'); const sent = () => $$('.msg.event').find((x) => /In blue, please/.test(x.innerText)); const acts = (e) => $$('[data-act]', e).map((b) => b.innerText.trim()).join(); const said = () => $('#messages').innerText; const asked = async () => (await until(() => $('dialog.sure'))).innerText; const yes = (label = 'Yes') => [...$('dialog.sure').querySelectorAll('button')].find((b) => b.textContent === label).click(); ${code} })()`, { ms: 70000 })).value;
  return { js, file: (n) => { try { return fs.readFileSync(path.join(ws, n), 'utf8').trim(); } catch { return null; } } };
}
const BEGIN = (more = '') => `$('#new-chat').click(); await pause(300); type('Make the page${more}'); await pause(100); $('#send-btn').click(); await until(() => /Thinking about it/.test(said())); type('In blue, please'); await pause(100); const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); $('#input').dispatchEvent(enter); await until(() => /In blue, please/.test($('#queue-list').innerText));`;

test('in the page: the buttons, Rewind while it works and afterwards, the branch, and Fork', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await (at ||= start()); assert.equal(await p.js(`${BEGIN(' WAIT')} return 1;`), 1); hold();
  // While it still works: Copy, Quote and Rewind. Rewind stops it, asks about the files, and only what came after goes back
  assert.equal(await p.js("await until(() => /It is blue/.test(said())); const first = $$('.msg.user [data-act]').filter(shown).map((b) => b.innerText.trim()).join(); return [working(), acts(sent()), first].join('|');"), 'true|Copy,Quote,Rewind|Copy,Quote,Rewind', 'and none to change what it is working on, also not under the message drawn before it began'); assert.deepEqual([p.file('page.html'), p.file('blue.css')], ['<p>blue</p>', 'p{color:blue}']);
  const box = await p.js("type('and a footer'); $('[data-act=rewind]', sent()).click(); const q = await asked(); yes(); await until(() => /In blue/.test($('#input').value)); await pause(300); return [working(), $('#input').value, !!sent(), /It is blue/.test(said()), /page\\.html/.test(q) && /blue\\.css/.test(q)].join('|');");
  assert.equal(box, 'false|In blue, please\n\nand a footer|false|false|true'); assert.deepEqual([p.file('page.html'), p.file('blue.css')], ['<p>gray</p>', null], 'what was made before the message is still there');
  // Sent again: the model reads it once, and the version from before is one click away
  asked.length = 0; assert.equal(await p.js("type('In green, please'); await pause(100); $('#send-btn').click(); await until(() => working()); return 1;"), 1); for (const end = Date.now() + 15000; !asked.length && Date.now() < end;) await new Promise((r) => { setTimeout(r, 50); }); hold?.(); const now = JSON.stringify(asked.at(-1).messages); assert.ok(!now.includes('In blue, please') && now.includes('In green, please'), 'what was taken out isn’t sent to the model any more');
  await p.js("if (working()) $('#send-btn').click(); await until(() => !working()); return 1;"); assert.equal(await p.js("const nav = () => $$('.branch-nav').map((x) => x.innerText.replace(/\\s/g, '')).join(); const a = nav(); $('.branch-nav button').click(); await until(() => sent()); const b = [nav(), acts(sent()), /In green/.test(said())]; $$('.branch-nav button')[1].click(); await until(() => /In green/.test(said())); return [a, ...b, nav()].join('|');"), '‹2/2›|‹1/2›|Copy,Quote,Edit,Fork,Rewind|false|‹2/2›');
  // When it is over (stopped here): Edit, Quote and Fork. The fork has the message and what the AI did with it
  assert.equal(await p.js(`${BEGIN(' WAIT')} return 1;`), 1); hold(); await p.js("await until(() => /It is blue/.test(said())); $('#send-btn').click(); await until(() => !working()); await pause(300); return 1;"); assert.equal(await p.js("return acts(sent());"), 'Copy,Quote,Edit,Fork,Rewind');
  assert.equal(await p.js("$('[data-act=quote]', sent()).click(); await pause(150); const a = $('#quotes').innerText.trim(); $('#quotes').querySelector('button').click(); $('[data-act=edit]', sent()).click(); await pause(150); const b = $('#input').value; $('#input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await pause(200); return [a, b, !!sent()].join('|');"), 'In blue, please|In blue, please|true');
  asked.length = 0; assert.equal(await p.js("$('[data-act=fork]', sent()).click(); await until(() => /fork/.test($('#chat-title').innerText)); await until(() => sent()); return /It is blue/.test(said());"), true); await p.js("type('Thanks'); await pause(100); $('#send-btn').click(); await until(() => !working() && $$('.msg.user').length === 2); await pause(300); return 1;"); assert.match(JSON.stringify(asked.at(-1).messages), /In blue, please/, 'the AI knows it in the fork');
});

test('two read together, a branch behind a line of the app’s own, and what a fork takes along', async () => {
  const page = (f) => { const at = new URL(`../../public/${f}`, import.meta.url); const src = fs.readFileSync(at, 'utf8').replace(/from '\.?\/([\w./-]+)'/g, (_, x) => `from '${new URL(`../../public/${x}`, import.meta.url).href}'`); return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(src)}`); };
  const { createChatBranches } = await page('chatbranches.js'); const { createRewind } = await page('rewind.js'); let n = 0; const state = { current: null }; const nothing = () => {};
  const b = createChatBranches({ esc: String, isRunning: () => false, newChat: (o) => { state.current = { id: 'fork', messages: [], ...o }; }, renderMessages: nothing, renderSidebar: nothing, shownTitle: String, state, toast: nothing, touch: nothing });
  const harnessNudge = (s, text) => s.messages.push({ id: `n${++n}`, role: 'assistant', nudge: true, unseen: true, toolCalls: [{ id: `k${n}` }] }, { id: `r${n}`, role: 'tool', content: text });
  const { cutFrom } = createRewind({ getState: () => state, keepBranch: b.keepBranch, harnessNudge }); const steer = (id, content) => ({ id, role: 'event', kind: 'steer', steer: 'message', content });
  const chat = () => { const s = { id: 'x', title: 'x', messages: [{ id: 'm1', role: 'user', content: 'Build it' }, { id: 'a1', role: 'assistant', toolCalls: [] }, { id: 't1', role: 'tool', content: 'ok' }, steer('s1', 'In blue'), steer('s2', 'With a footer')] }; harnessNudge(s, 'In blue + With a footer'); s.messages.push({ id: 'a2', role: 'assistant', content: 'Done.' }, steer('s3', 'Bigger'), { id: 'a3', role: 'assistant', content: 'Bigger now.' }, { id: 'm2', role: 'user', content: 'Thanks' }); return s; }; const ids = (s) => s.messages.map((m) => m.id.replace(/^[nr]\d+$/, '·')).join();
  const s = chat(); cutFrom(s, 4); assert.equal(ids(s), 'm1,a1,t1,s1,·,·'); assert.match(s.messages.at(-1).content, /In blue/); assert.doesNotMatch(s.messages.at(-1).content, /footer/, 'only the one that is left'); s.messages.push({ id: 'm3', role: 'user', content: 'With a header' });
  assert.match(b.branchNav(s, s.messages[3]), /2\/2/, 'the switch stands at the first of them'); assert.equal(b.branchNav(s, s.messages.at(-1)), ''); b.switchBranch(s, 't1', 0); assert.equal(ids(s), 'm1,a1,t1,s1,s2,·,·,a2,s3,a3,m2'); b.switchBranch(s, 't1', 1); assert.equal(ids(s), 'm1,a1,t1,s1,·,·,m3', 'and back, with nothing lost');
  // A line of the app's own ("Compacted", "Interrupted") before the message: its versions are still one click apart
  const c = { id: 'c', messages: [{ id: 'm1', role: 'user' }, { id: 'a1', role: 'assistant' }, { id: 'e', role: 'event', kind: 'compact' }, { id: 'm2', role: 'user' }] }; b.keepBranch(c, 3); c.messages.splice(3); c.messages.push({ id: 'm2b', role: 'user' }); assert.match(b.branchNav(c, c.messages.at(-1)), /2\/2/); b.switchBranch(c, 'a1', 0); assert.equal(ids(c), 'm1,a1,e,m2');
  for (const [from, want] of [['s1', 'm1,a1,t1,s1,s2,·,·,a2'], ['s2', 'm1,a1,t1,s1,s2,·,·,a2'], ['s3', 'm1,a1,t1,s1,s2,·,·,a2,s3,a3'], ['m1', 'm1,a1,t1,s1,s2,·,·,a2,s3,a3'], ['m2', 'm1,a1,t1,s1,s2,·,·,a2,s3,a3,m2']]) { b.forkChat(chat(), from); assert.equal(ids(state.current), want, from); }
});

test('an ordinary message: Rewind brings back its words, its files and what it quoted, and so does Edit', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await (at ||= start()); const say = (text) => `type(${JSON.stringify(text)}); await pause(120); $('#send-btn').click(); await until(() => $$('.msg.user').at(-1)?.innerText.includes(${JSON.stringify(text)}) && !working() && /Fine/.test($$('.msg').at(-1).innerText)); await pause(150);`;
  await p.js(`$('#new-chat').click(); await pause(300); ${say('First')} $('.msg.user [data-act=quote]').click(); await pause(150); const dt = new DataTransfer(); dt.items.add(new File(['Milk'], 'list.txt', { type: 'text/plain' })); $('#file-input').files = dt.files; $('#file-input').dispatchEvent(new Event('change', { bubbles: true })); await until(() => $('.attach-chip')); ${say('Second')} ${say('Third')} return 1;`);
  const box = "[$('#input').value, $('#quotes').innerText.trim(), $('.attach-chip')?.innerText.includes('list.txt') || false, $$('.msg.user').length].join('|')"; assert.equal(await p.js("return $$('.msg.user').map((m) => acts(m)).join(' ');"), 'Copy,Quote,Edit,Fork,Rewind Copy,Quote,Edit,Fork,Rewind Copy,Quote,Edit,Fork,Rewind');
  // Edit has all of it in the box; Esc gives the empty box back
  assert.equal(await p.js(`$('[data-act=edit]', $$('.msg.user')[1]).click(); await pause(200); const a = ${box}; $('#input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await pause(200); return a + ' / ' + ${box};`), 'Second|First|true|3 / ||false|3');
  // Rewind takes it and the third out; ‹ 1/2 › has them, once something else was sent
  assert.equal(await p.js(`$('[data-act=rewind]', $$('.msg.user')[1]).click(); await asked(); yes('No'); await pause(300); if ($$('.msg.user').length !== 3) throw new Error('No means no'); $('[data-act=rewind]', $$('.msg.user')[1]).click(); await asked(); yes(); await until(() => $$('.msg.user').length === 1); await pause(200); return ${box};`), 'Second|First|true|1'); assert.equal(await p.js(`$('.attach-chip button').click(); $('#quotes button').click(); ${say('Fourth')} const a = $$('.branch-nav').map((x) => x.innerText.replace(/\\s/g, '')).join(); $('.branch-nav button').click(); await until(() => $$('.msg.user').length === 3); return [a, /Third/.test(said()), /Fourth/.test(said())].join('|');`), '‹2/2›|true|false');
  // The very first one: the chat is empty again, and the message waits
  assert.equal(await p.js(`$('[data-act=rewind]', $$('.msg.user')[0]).click(); await asked(); yes(); await until(() => !$$('.msg.user').length); await pause(200); return ${box};`), 'First||false|0');
  // The menu of a right-click has it, too
  assert.match(await p.js("type(''); $('#new-chat').click(); await pause(300); " + say('Again') + " $('.msg.user .bubble').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 200 })); await until(() => $('#pop')); return $('#pop').innerText;"), /Rewind to Here/);
});
