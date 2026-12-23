// The models menu: what "Recently used" holds, where the pin shows, its buttons' middle, and how a context window is
// written (8K ctx, 1M ctx, 1B ctx). Run: node --test scripts/checks/model-menu.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ctxText } from '../../public/ctxtext.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const fn = (src, name) => new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`).exec(src)[0];
const key = (m) => (m ? `${m.provider}:${m.name}` : '');
const O = (name) => ({ provider: 'ollama', name });

// ------------------------------------------------------------------ context windows
test('a context window is written with a capital K, M or B', () => {
  const want = { 512: '512 ctx', 1000: '1K ctx', 8192: '8K ctx', 32768: '32K ctx', 128000: '128K ctx', 131072: '128K ctx', 200000: '200K ctx', 262144: '256K ctx', 950000: '950K ctx',
    1000000: '1M ctx', 1047576: '1M ctx', 1048576: '1M ctx', 2097152: '2M ctx', 10485760: '10M ctx', 1000000000: '1B ctx', [2 ** 30]: '1B ctx', 2500000000: '2.5B ctx' };
  for (const [n, t] of Object.entries(want)) assert.equal(ctxText(Number(n)), t, n);
  for (const none of [0, null, undefined, '', NaN, -5]) assert.equal(ctxText(none), '');
  assert.equal(ctxText(1500000, (n) => n.toLocaleString('de')), '1,5M ctx', 'the number is written the language’s way');
});

test('nothing writes a small k before ctx any more, and Comedy Agent’s own list follows the same rule', () => {
  const files = ['server.js', 'cli.js', 'scripts/comedy-agent/ui/client.js', ...['public', 'lib'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))];
  for (const f of files) assert.doesNotMatch(read(f), /[}\d]k ctx/, f);
  const src = /  function fmtCtx\(n\) \{[\s\S]*?\n  \}/.exec(read('scripts/comedy-agent/ui/client.js'))[0]; const fmtCtx = new Function(`${src}\nreturn fmtCtx;`)();
  for (const n of [0, 512, 4096, 128000, 131072, 1047576, 1048576, 2 ** 30]) assert.equal(fmtCtx(n), ctxText(n), String(n));
});

// ------------------------------------------------------------------ Recently used
test('picking a model does not put it under Recently used; an answer from it does', () => {
  const app = read('public/app.js'); const saved = [];
  const state = { settings: { lastModel: null, recentModels: [] } };
  const { picked, used } = new Function('state', 'api', 'RECENT_MODELS', `${fn(app, 'noteModelPicked')}\n${fn(app, 'noteModelUsed')}\nreturn { picked: noteModelPicked, used: noteModelUsed };`)(state, (p, o) => { saved.push(JSON.parse(o.body)); return Promise.resolve(); }, 5);
  picked(O('a')); assert.deepEqual(saved, [{ lastModel: O('a') }], 'the next new chat starts with it'); assert.deepEqual(state.settings.recentModels, []);
  picked(O('a')); assert.equal(saved.length, 1, 'nothing new to save');
  for (const m of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) used(O(m));
  assert.deepEqual(state.settings.recentModels.map((x) => x.name), ['c', 'f', 'e', 'd', 'b'], 'the last five, newest first, each once'); assert.ok(state.settings.recentModels.every((x) => x.at > 0));
  const n = saved.length; used(O('c')); used({ provider: 'studio', name: 'x' }); used(null); assert.equal(saved.length, n);
  assert.deepEqual(state.settings.lastModel, O('a'));
  for (const f of ['selectModel', 'retryAnswer']) { assert.match(fn(app, f), /noteModelPicked\(/, f); assert.doesNotMatch(fn(app, f), /noteModelUsed\(/, f); }
  assert.match(app, /delete s\.fastFrom; noteModelPicked\(m\);/, '/model');
});

test('a reply counts once a turn, also a stopped one; a failed one and a helper’s do not', () => {
  const app = read('public/app.js'); assert.equal((app.match(/noteModelUsed\(/g) || []).length, 2, 'the function and the one place that calls it');
  const cond = /finally \{[^\n]*\n\s*(if \(!s\.subagent[^\n]*)\n/.exec(app)[1]; const seen = [];
  const run = new Function('s', 'run', 'reply', 'model', 'modelKey', 'noteModelUsed', cond); const note = (m) => seen.push(m.name); const r = {};
  run({}, r, { content: '', reasoning: '' }, O('broken'), key, note); assert.deepEqual(seen, []);
  run({}, r, { content: 'Hi' }, O('a'), key, note); run({}, r, { content: 'More' }, O('a'), key, note); assert.deepEqual(seen, ['a']);
  run({}, r, { content: '', toolCalls: [{}] }, O('b'), key, note); run({ subagent: true }, {}, { content: 'Hi' }, O('c'), key, note); assert.deepEqual(seen, ['a', 'b'], 'the one that took over counts too');
});

test('the old list of picked models is made new once, from the chats that have an answer', () => {
  const app = read('public/app.js'); const saved = [];
  const make = (recentModels, sessions) => { const state = { settings: { recentModels }, sessions }; new Function('state', 'api', 'modelKey', 'isVirtualModel', 'RECENT_MODELS', `${fn(app, 'recentFromChats')}\nrecentFromChats();`)(state, (p, o) => { saved.push(JSON.parse(o.body)); return Promise.resolve(); }, key, (m) => m.provider === 'router', 5); return state.settings.recentModels; };
  const chats = [{ model: O('old'), updated: 10, messageCount: 4 }, { model: O('new'), updated: 90, messageCount: 2 }, { model: O('never-answered'), updated: 95, messageCount: 1 }, { model: { provider: 'router', name: 'auto' }, updated: 99, messageCount: 8 }, { model: O('new'), updated: 5, messageCount: 2 }, { updated: 100, messageCount: 2 }];
  assert.deepEqual(make([O('picked')], chats), [{ ...O('new'), at: 90 }, { ...O('old'), at: 10 }]); assert.equal(saved.length, 1);
  const good = [{ ...O('x'), at: 1 }]; assert.equal(make(good, chats), good); assert.deepEqual(make([], chats), [], 'an emptied list stays empty'); assert.equal(saved.length, 1);
  assert.match(app, /\n  recentFromChats\(\);\n/);
});

// ------------------------------------------------------------------ the pin and the x
test('the pin shows in the Pinned group only, and a right-click pins a model from anywhere in the menu', () => {
  const app = read('public/app.js'); const menu = fn(app, 'renderModelMenu');
  assert.equal((menu.match(/pinIcon\(/g) || []).length, 1); assert.match(menu, /where === 'pinned' \? `<button[^\n]*data-pin-model[^\n]*pinIcon\(true\)/); assert.match(menu, /: where === 'recent' \? `<button[^\n]*data-recent-x/);
  assert.match(menu, /pins\.map\(\(x\) => row\(x, 'pinned'\)\)/); assert.match(menu, /recent\.map\(\(x\) => row\(x, 'recent'\)\)/); assert.match(menu, /const item = \(x\) => row\(x\);/);
  assert.match(app, /closest\('#model-menu \.m-item\[data-key\]'\)/); assert.match(app, /label: pinned \? 'Unpin' : 'Pin to the Top', run: \(\) => pinModel\(key\)/);
  assert.match(app, /closest\('\.model-picker, #pop'\)/, 'the menu stays open while its right-click menu is used');
  const n = /^(\d+)\tRight-click to pin it to the top$/m.exec(read('scripts/i18n/en.txt'))[1];
  for (const c of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) assert.match(read(`scripts/i18n/${c}.txt`), new RegExp(`^${n}\\t\\S`, 'm'), c);
});

test('the pin and the x have a middle: their box and their drawing are both an odd number of screen pixels', () => {
  const css = read('public/style.css'); assert.equal((css.match(/\.br-site, \.m-pin\)/g) || []).length, 2, 'sized like the other icon buttons');
  const [, b, i] = /^\.m-pin \{ --b: ([\d.]+)px; --bo: 1; --i: ([\d.]+)px; --io: 1; \}/m.exec(css).map(Number);
  const px = (v, dpr) => Math.round((v * dpr - 1) / 2) * 2 + 1; // style.css: round(v - 1 screen pixel, 2 screen pixels) + 1 screen pixel
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) { const box = px(b, dpr); const ink = px(i, dpr); assert.equal(box % 2, 1); assert.equal((box - ink) % 2, 0, `${dpr}: ${box} and ${ink}`); }
  assert.equal(px(b, 1.25), 29); assert.equal(px(i, 1.25), 17);
  assert.doesNotMatch(/^\.m-pin \{ display[^\n]*/m.exec(css)[0], /width|height/);
});

// ------------------------------------------------------------------ 2026-12-18: Recently used from the first answer, one list for every window, and a pin button
test('Recently used shows from the first model that answered, and the server keeps one list for every window', async () => {
  const { recentWith, RECENT_MODELS } = await import('../../lib/recentmodels.js');
  let list = [];
  for (const m of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) list = recentWith(list, O(m), 100);
  assert.deepEqual(list.map((x) => x.name), ['c', 'f', 'e', 'd', 'b'], 'the last five, newest first, each once');
  assert.equal(RECENT_MODELS, 5);
  assert.deepEqual(recentWith([null, { provider: 'x' }, 'junk', O('k')], O('n'), 7), [{ ...O('n'), at: 7 }, O('k')], 'broken entries are dropped');
  assert.deepEqual(recentWith(undefined, O('a'), 1), [{ ...O('a'), at: 1 }]);
  const app = read('public/app.js'); const menu = fn(app, 'renderModelMenu');
  assert.match(menu, /if \(recent\.length\) h \+= `<div class="m-group mm-recent">/, 'one model that answered is enough');
  assert.match(fn(app, 'noteModelUsed'), /api\('\/api\/settings\/recent-model', \{ method: 'POST'/, 'added on the server, not by writing this window\'s whole copy');
  assert.match(fn(app, 'refreshModelLists'), /api\('\/api\/settings\/recent-model'\)/);
  assert.match(app, /Promise\.all\(\[loadModels\(\), refreshModelLists\(\)\]\)/, 'the menu reads them again as it opens');
  const server = read('server.js');
  assert.match(server, /p === '\/api\/settings\/recent-model' && m === 'POST'[\s\S]{0,400}settings\.recentModels = recentWith\(settings\.recentModels, \{ provider, name \}\);\n\s*await saveSettings\(\);/);
  assert.match(server, /p === '\/api\/settings\/recent-model' && m === 'GET'\) return send\(res, 200, \{ recentModels: settings\.recentModels \|\| \[\], pinnedModels: settings\.pinnedModels \|\| \[\] \}\)/);
});

test('a model that isn\'t pinned has a plain pin button beside it, like a chat; the red filled pin stays the one that unpins', () => {
  const app = read('public/app.js'); const menu = fn(app, 'renderModelMenu');
  assert.match(menu, /const pinBtn = \(x\) => \(isPinned\.has\(modelKey\(x\)\) \? '' : `<button type="button" class="m-pin m-pin-add" data-pin-model="[^`]*title="\$\{esc\(T\('Pin to the Top'\)\)\}"[^`]*\$\{ic\('pin'\)\}<\/button>`\);/);
  assert.match(menu, /data-recent-x=[^\n]*\$\{ic\('x'\)\}<\/button>\$\{pinBtn\(x\)\}` : pinBtn\(x\);/, 'in the providers\' lists and beside a recently used one');
  assert.match(menu, /const tip = x\.name;/, 'no "right-click to pin" note needed any more');
  const css = read('public/style.css');
  assert.match(css, /^\.m-pin\.m-pin-add:hover \{ color: var\(--text\); \}/m, 'grey, not red');
  assert.match(css, /^\.m-item \[data-recent-x\] \{ order: 1; \}/m, 'the x stays at the end');
  assert.match(css, /^\.m-item:hover \.m-pin, \.m-pin:focus-visible, \.m-pin\.on \{ opacity: 1; \}/m, 'shown as the pointer is on the row');
});
