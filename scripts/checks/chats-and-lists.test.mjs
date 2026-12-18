// Chats and lists (roadmap items 39 to 45), and a model's time at the chess board: the search box (words in any order,
// #tags, counted, the place in the chat), tags, "Recently deleted", older chats by month, one rule for long lists, pinned
// models, and picking many chats.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fold, parseSearch, searchChats } from '../../public/chatsearch.js';
import { byDate } from '../../public/chatgroups.js';
import { moreList, earlierList, nameList, showMore } from '../../public/morelist.js';
import { trashRow } from '../../public/trashview.js';
import { createTrash, KEEP_DAYS } from '../../lib/trash.js';
import { modelTurn, MOVE_MS, LAST_MS } from '../../public/chess/turn.js';
import * as G from '../../public/chess/game.js';
import { replay, legalMoves, toSan } from '../../public/chess/rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = (tc) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-lists-')); tc.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); return d; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the model's time at the board
const board = () => { const g = G.startGame(G.newGame({ color: 'w', time: '0' })); G.play(g, 'e4', 'user'); return g; };
const san = (g, mv) => { const pos = replay(g.fen0, g.sans).pos; return toSan(pos, mv, legalMoves(pos)); };
const never = (_, { signal }) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new Error('stopped')), { once: true }));

test('chess: a model gets 20 seconds, then one last short question, then Comedy Harness moves', async () => {
  assert.deepEqual([MOVE_MS, LAST_MS], [20000, 8000]);
  const g = board(); const asked = []; const phases = []; const t0 = Date.now();
  const r = await modelTurn(g, { limit: 60, last: 60, onPhase: (u) => phases.push(u), ask: (messages, o) => { asked.push(messages); return never(messages, o); } });
  assert.deepEqual([r.who, r.why, r.say], ['harness', 'time', '']); assert.ok(san(g, r.move)); assert.ok(Date.now() - t0 < 5000);
  assert.equal(asked.length, 2, 'asked, stopped, asked once more'); assert.match(asked[1].at(-1).content, /seconds are over\. Don't think any longer.*MOVE:.* e5/s); assert.equal(phases.length, 2); assert.ok(phases.every((u) => u > t0));
});

test('chess: a model that ignores being stopped is left behind, and one that moves in time plays its own move', async () => {
  const g = board(); let r = await modelTurn(g, { limit: 40, last: 40, ask: () => new Promise(() => {}) }); assert.equal(r.why, 'time');
  r = await modelTurn(g, { limit: 2000, ask: async () => 'MOVE: e5\nSAY: Hello!' }); assert.deepEqual([san(g, r.move), r.say, r.who, r.why], ['e5', 'Hello!', 'model', '']);
  // The last question is answered: that is its move.
  let n = 0; r = await modelTurn(g, { limit: 40, last: 2000, ask: (m, o) => (++n === 1 ? never(m, o) : Promise.resolve('MOVE: Nf6')) }); assert.deepEqual([san(g, r.move), r.who], ['Nf6', 'model']);
});

test('chess: a move it had already named when its time ran out still counts; a move it only talked about does not', async () => {
  const g = board(); const talk = (text) => (m, o) => { o.reply.content = text; return never(m, o); };
  let r = await modelTurn(g, { limit: 40, last: 0, ask: talk('**MOVE:** c5\nSAY: and on and on and') }); assert.deepEqual([san(g, r.move), r.who], ['c5', 'model']);
  r = await modelTurn(g, { limit: 40, last: 0, ask: talk('Maybe c5 is good here, but wait, let me think') }); assert.equal(r.who, 'harness');
  r = await modelTurn(g, { limit: 40, last: 40, ask: talk('Hmm, maybe e5, or wait... ') }); assert.deepEqual([r.who, r.why], ['harness', 'time'], 'the last question is read the same way');
});

test('chess: all tries share the time; three wrong answers are not "too slow"; loading the model is not counted', async () => {
  const g = board(); let r = await modelTurn(g, { limit: 2000, ask: async () => 'MOVE: e9' }); assert.deepEqual([r.who, r.why], ['harness', 'illegal']);
  let n = 0; r = await modelTurn(g, { limit: 1200, last: 0, ask: async () => { n++; await wait(700); return 'MOVE: e9'; } }); assert.equal(r.why, 'time'); assert.equal(n, 2);
  const phases = []; const at = []; r = await modelTurn(g, { limit: 1000, onPhase: (u) => phases.push(u), ready: async (m) => { at.push(m.length); await wait(1500); }, ask: async () => 'MOVE: e5' });
  assert.equal(r.who, 'model', 'more than its time went into loading'); assert.equal(phases[0], 0); assert.ok(phases[1] > 0); assert.equal(at.length, 1);
  // The user took the move back, or the game was closed meanwhile; an error of the provider is an error.
  let stale = false; assert.equal(await modelTurn(g, { limit: 2000, stale: () => stale, ask: async () => { stale = true; return 'MOVE: e5'; } }), null);
  await assert.rejects(modelTurn(g, { limit: 2000, ask: async () => { throw new Error('no key'); } }), /no key/);
});

test('chess: the prompt says how long it has, and a move taken back takes its mark along', () => {
  const g = board(); assert.match(G.movePrompt(g, { seconds: 20 })[1].content, /You have 20 seconds for this move/); assert.doesNotMatch(G.movePrompt(g)[1].content, /seconds for this move/);
  G.play(g, 'e5', 'harness'); g.late = [1]; G.play(g, 'Nf3', 'user'); G.play(g, 'Nc6', 'harness'); g.late.push(3); G.takeback(g); assert.deepEqual(g.late, [1]); assert.deepEqual(g.sans, ['e4', 'e5']);
  const view = read('public/chessview.js'); assert.match(view, /g\.late\?\.includes\(ply\)/); assert.match(read('public/app.js'), /num_predict: 400/, 'a local model can\'t write on and on either');
});

// ---- 39 search
test('39: words in any order, accents and capitals don\'t matter, "words together", #tags', () => {
  assert.deepEqual(parseSearch('Budget "next  Year" #Work #"big idea" #'), { words: ['budget', 'next year', '#'], tags: ['work', 'big idea'] }); assert.deepEqual(parseSearch('  '), { words: [], tags: [] });
  for (const x of ['İstanbul Éclair ŞŁ', '서울 東京 ☕']) assert.equal(fold(x).length, x.length, 'a place in one is the place in the other'); assert.equal(fold('Éclair'), 'eclair');
  const chats = [
    { id: 'a', title: 'Budget', updated: 1, tags: ['work'], messages: [{ id: 'a1', role: 'user', content: 'Plans for next year and the café' }] },
    { id: 'b', title: 'Trip', updated: 2, tags: ['Workout'], messages: [{ id: 'b1', role: 'user', content: 'the year is next' }, { id: 'b2', role: 'tool', content: 'budget' }, { id: 'b3', role: 'assistant', content: 'Your budget for the year' }] },
    { id: 'c', title: 'PR', updated: 3, messages: [{ id: 'c1', role: 'user', content: 'see #12 now' }] }];
  const find = (q) => searchChats(chats, q).results.map((r) => `${r.chat.id}:${r.at}`);
  assert.deepEqual(find('year next'), ['b:b1', 'a:a1']); assert.deepEqual(find('"next year"'), ['a:a1']); assert.deepEqual(find('CAFE plans'), ['a:a1']);
  assert.deepEqual(find('budget year'), ['b:b3', 'a:a1'], 'the message with most of the words; a word can be in the title'); assert.deepEqual(find('budget'), ['a:', 'b:b3'], 'titles first');
  assert.deepEqual(find('#work'), ['b:', 'a:']); assert.deepEqual(find('#work café'), ['a:a1']); assert.deepEqual(find('#12'), ['c:c1'], 'no tag has that name: the text does'); assert.deepEqual(find('nope'), []); assert.deepEqual(find(''), []);
  const many = Array.from({ length: 120 }, (_, i) => ({ id: `m${i}`, title: `frog ${i}`, updated: i, messages: [] })); const r = searchChats(many, 'frog'); assert.deepEqual([r.total, r.results.length], [120, 50], 'counted, also what isn\'t shown');
  assert.match(searchChats([{ id: 'x', title: '', messages: [{ id: '1', content: `${'a '.repeat(60)}needle here\n\nand more` }] }], 'needle').results[0].snippet, /^….*needle here and more$/);
  assert.equal(searchChats([{ id: 'x', title: '', messages: [{ id: '1', content: 'sells **roses** and `tea`' }] }], 'roses').results[0].snippet, 'sells roses and tea');
});

test('39, 40: the page goes to the place, says how many, and a tag is a click away', () => {
  const app = read('public/app.js'); assert.match(app, /if \(state\.searchInfo && item\.dataset\.at !== undefined\) \{ openFound\(/); assert.match(app, /CSS\.highlights\.set\('chat-found'/); assert.match(read('public/style.css'), /::highlight\(chat-found\)/);
  const src = /function tagsHtml\(s, most\) \{[\s\S]*?\n\}/.exec(app)[0]; const tags = new Function('esc', 'T', `${src}\nreturn tagsHtml;`)((x) => x.replace(/</g, '&lt;'), (x, a) => x.replace('{0}', a));
  const html = tags({ tags: ['one', 'two', 'three', '<b>', 'five'] }, 3); assert.equal((html.match(/data-tag=/g) || []).length, 3); assert.match(html, /title="#&lt;b> #five">\+2</); assert.equal(tags({}, 3), ''); assert.doesNotMatch(tags({ tags: ['a'] }, 3), /\+/);
});

// ---- 41 recently deleted
test('41: a deleted chat waits 30 days with what was kept for it, then goes for good', async (tc) => {
  const dir = path.join(tmp(tc), 'deleted-chats'); let now = 1e12; const dropped = []; const write = async (f, t) => fs.writeFileSync(f, t);
  const t = createTrash({ dir, now: () => now, write, drop: async (id) => { dropped.push(id); } }); assert.equal(KEEP_DAYS, 30); assert.deepEqual(await t.list(), []); assert.equal(await t.sweep(), 0);
  await t.put({ id: 'a', title: 'Old', messages: [{ role: 'user' }, { role: 'tool' }] }); now += 5 * 864e5; await t.put({ id: 'b', title: 'New', messages: [] });
  const list = await t.list(); assert.deepEqual(list.map((c) => [c.id, c.messages]), [['b', 0], ['a', 1]]); assert.equal(list[1].until - list[1].deletedAt, 30 * 864e5);
  const back = await t.take('b'); assert.equal(back.chat.title, 'New'); assert.equal((await t.list()).length, 2, 'still here until it is back in the list'); await back.done(); assert.equal((await t.list()).length, 1);
  now += 24 * 864e5; assert.equal(await t.sweep(), 0); assert.deepEqual(dropped, []); now += 2 * 864e5; assert.equal(await t.sweep(), 1); assert.deepEqual(dropped, ['a']); assert.deepEqual(await t.list(), []);
  await assert.rejects(t.remove('../settings'), /bad id/); assert.equal(await t.take('gone'), null);
  const ctx = { esc: (x) => String(x).replace(/</g, '&lt;'), T: (x, a) => x.replace('{0}', a), many: (n, one, other) => (n === 1 ? one : other.replace('{0}', n)), agoText: () => 'yesterday', shownTitle: (x) => x || 'Untitled' };
  assert.match(trashRow({ id: 'x', title: '<i>', deletedAt: 0, until: 864e5 * 3 }, ctx, 864e5 * 1.5), /&lt;i>[\s\S]*yesterday · 2 days left/); assert.match(trashRow({ id: 'x', title: '', deletedAt: 0, until: 5 }, ctx, 10), /Untitled[\s\S]*goes today/);
});

test('41, 39, 44: the server: delete and bring back, search with a count, pinned models', { timeout: 60000 }, async (tc) => {
  const dir = tmp(tc); const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const port = 7740 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'obs') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('server did not start')), 25000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); ok(); } }); });
    const H = { 'x-comedy': '1', 'content-type': 'application/json' }; const call = async (p, method = 'GET', body) => (await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
    for (const [id, text] of [['one', 'green frogs sing'], ['two', 'frogs are green'], ['three', 'a red bus']]) await call(`/api/sessions/${id}`, 'PUT', { id, title: `T ${id}`, created: 1, updated: 2, tags: id === 'three' ? ['bus'] : [], messages: [{ id: `m-${id}`, role: 'user', content: text, ts: 1 }] });
    const r = await call(`/api/search?count=1&limit=1&q=${encodeURIComponent('frogs green')}`); assert.equal(r.total, 2); assert.equal(r.results.length, 1); assert.match(r.results[0].at, /^m-/); assert.deepEqual(r.words, ['frogs', 'green']); assert.ok(Array.isArray(await call('/api/search?q=bus')), 'without count: the list, as ever');
    fs.mkdirSync(path.join(data, 'scratch-of-test'), { recursive: true });
    let x = await call('/api/trash', 'POST', { action: 'put', ids: ['one', 'nothere'] }); assert.deepEqual(x.results.map((y) => y.ok), [true, false]); assert.ok(!fs.existsSync(path.join(data, 'sessions', 'one.json')));
    assert.deepEqual((await call('/api/sessions')).map((s) => s.id).sort(), ['three', 'two']); assert.deepEqual((await call('/api/search?q=sing')), [], 'not found any more'); assert.deepEqual((await call('/api/trash')).chats.map((c) => c.title), ['T one']);
    x = await call('/api/trash', 'POST', { action: 'restore', ids: ['one'] }); assert.equal(x.results[0].chat.title, 'T one'); assert.equal((await call('/api/sessions/one')).messages[0].content, 'green frogs sing'); assert.deepEqual((await call('/api/trash')).chats, []);
    assert.match((await call('/api/trash', 'POST', { action: 'restore', ids: ['one'] })).results[0].error, /not in Recently deleted/);
    await call('/api/trash', 'POST', { action: 'put', ids: ['one', 'two'] }); await call('/api/trash', 'POST', { action: 'delete', ids: ['one'] }); assert.deepEqual((await call('/api/trash')).chats.map((c) => c.id), ['two']); await call('/api/trash', 'POST', { action: 'delete', all: true }); assert.deepEqual((await call('/api/trash')).chats, []);
    assert.match((await call('/api/trash', 'POST', { action: 'put' })).results.length.toString(), /^0$/); assert.match((await call('/api/trash', 'POST', { action: 'burn', ids: ['x'] })).error, /action must be/);
    await call('/api/settings', 'PUT', { pinnedModels: [{ provider: 'ollama', name: 'a:1b' }] }); assert.deepEqual((await call('/api/settings')).pinnedModels, [{ provider: 'ollama', name: 'a:1b' }]);
  } finally { child.kill(); await wait(300); }
});

// ---- 42, 43, 45
test('42: older chats by month', () => {
  const now = +new Date(2026, 11, 17, 15); const at = (...a) => ({ id: a.join('-'), updated: +new Date(...a) });
  const list = [at(2026, 11, 17, 1), at(2026, 11, 16, 23), at(2026, 11, 12), at(2026, 10, 18), at(2026, 10, 2), at(2026, 10, 1), at(2025, 11, 30)];
  assert.deepEqual(byDate(list, { now }).map((g) => [g.label, g.items.length]), [['Today', 1], ['Yesterday', 1], ['Previous 7 days', 1], ['Previous 30 days', 1], ['November', 2], ['December 2025', 1]]);
  assert.deepEqual(byDate(list, { now, lang: 'id' }).at(-1).label, 'Desember 2025'); assert.equal(byDate(list, { now, lang: 'es' }).at(-2).label, 'Noviembre'); assert.deepEqual(byDate([], { now }), []); assert.equal(byDate([{ id: 'x' }], { now }).length, 1, 'a chat without a date is still listed');
});

test('43: no list stops without saying so, and Show more shows the rest', () => {
  const rows = Array.from({ length: 20 }, (_, i) => `<p>${i}</p>`); const html = moreList(rows, 12, 'k1'); assert.equal((html.match(/<p>/g) || []).length, 20, 'all of them are there'); assert.match(html, /<p>11<\/p><span class="more-rest" hidden><p>12<\/p>/); assert.match(html, />Show 8 more<\/button>$/);
  assert.equal(moreList(rows.slice(0, 13), 12), rows.slice(0, 13).join(''), 'one more is simply shown'); assert.match(earlierList(rows, 6, 'k2'), /^<button[^>]*>Show 14 earlier<\/button><span class="more-rest" hidden><p>0<\/p>[\s\S]*<\/span><p>14<\/p>/);
  const box = { hidden: true, classList: { contains: (c) => c === 'more-rest' } }; let gone = false; assert.equal(showMore({ dataset: { more: 'k1' }, previousElementSibling: box, nextElementSibling: null, remove: () => { gone = true; } }), true); assert.deepEqual([box.hidden, gone], [false, true]);
  assert.equal(moreList(rows, 12, 'k1'), rows.join(''), 'and it stays open when the list is drawn again');
  assert.equal(nameList(['a', 'b']), 'a, b'); assert.equal(nameList(Array.from({ length: 40 }, (_, i) => `f${i}`), 3), 'f0, f1, f2 and 37 more');
  for (const [f, cut] of [['public/app.js', /\b(?:bg|st\.links)\.slice\(0, ?12\)|steps\.slice\(-6\)|reverse\(\)\.slice\(0, 60\)/], ['public/settingsmore.js', /deliveries \|\| \[\]\)\.slice/], ['public/filesmore.js', /files\.slice\(0, 50\)/], ['public/notes.js', /vaultLabels\(found\)\.slice/]]) assert.doesNotMatch(read(f), cut, f);
});

test('43: the terminal says how many chats there are, and --all lists them', { timeout: 60000 }, (tc) => {
  const dir = tmp(tc); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.mkdirSync(ws);
  for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(data, 'sessions', `c${i}.json`), JSON.stringify({ id: `c${i}`, title: `Chat no ${i}`, workspace: ws, updated: i, messages: [{ role: 'user', content: 'x' }] }));
  const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), 'sessions', ...a, '--dir', ws], { cwd: ws, encoding: 'utf8', timeout: 50000, env: { ...process.env, NO_COLOR: '1', USERPROFILE: dir, HOME: dir, COMEDY_DATA: data, COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0' } }).stdout;
  const some = run(); assert.equal((some.match(/Chat no/g) || []).length, 25, some); assert.match(some, /The newest 25 of 30\. All of them: comedy sessions --all/); const all = run('--all'); assert.equal((all.match(/Chat no/g) || []).length, 30); assert.doesNotMatch(all, /The newest/);
});

test('44, 45: the star in the model menu, and the tools over a list of chats to tick', () => {
  const app = read('public/app.js'); assert.match(app, /closest\('\[data-pin-model\]'\); if \(pin\) \{ e\.stopPropagation\(\); pinModel/, 'a click on the star does not pick the model'); assert.equal((app.match(/wirePicker\(el/g) || []).length, 3, 'Export and Select chats use the same tools');
  const src = /function pinModel\(key\) \{[\s\S]*?\n\}/.exec(app)[0]; const state = { settings: { pinnedModels: [] } }; const models = [{ provider: 'p', name: 'a' }, { provider: 'p', name: 'b' }]; const saved = [];
  const pin = new Function('state', 'allModels', 'modelKey', 'api', 'toast', '$', 'renderModelMenu', `${src}\nreturn pinModel;`)(state, () => models, (m) => `${m.provider}:${m.name}`, (p, o) => { saved.push(JSON.parse(o.body)); return Promise.resolve(); }, () => {}, () => null, () => {});
  pin('p:b'); pin('p:a'); assert.deepEqual(state.settings.pinnedModels.map((m) => m.name), ['b', 'a']); pin('p:b'); assert.deepEqual(saved.at(-1), { pinnedModels: [{ provider: 'p', name: 'a' }] }); pin('p:gone'); assert.equal(saved.length, 3);
});

test('Recently deleted is at the top of the sidebar, above Pinned, not after every conversation', () => {
  const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const html = read('public/index.html'); const app = read('public/app.js');
  assert.ok(html.indexOf('<div id="trash-slot"></div>') > html.indexOf('<div class="side-scroll">'));
  assert.ok(html.indexOf('<div id="trash-slot"></div>') < html.indexOf('<span>Pinned Conversations</span>'), 'above Pinned');
  const side = /function renderSidebar\(\) \{[\s\S]*?\n\}/.exec(app)[0];
  assert.ok(side.indexOf("$('#trash-slot')") < side.indexOf('renderPinned();'), 'drawn before anything else');
  assert.match(side, /trash\.innerHTML = state\.trashCount \? `<button type="button" class="sb-archived sb-trash" id="open-trash">/);
  assert.equal((side.match(/id="open-trash"/g) || []).length, 1, 'only there, not also at the end of the list');
  assert.match(read('public/style.css'), /#sidebar\.searching #trash-slot \{ display: none; \}|#sidebar\.searching #project-tree, #sidebar\.searching #trash-slot \{ display: none; \}/, 'hidden while searching, like Pinned');
});
