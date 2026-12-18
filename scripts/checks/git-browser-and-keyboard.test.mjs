// Roadmap 62 to 68 (2026-12-18): stage and unstage everything, stashes you look into and apply, the branch menu's search,
// the Browser tab's zoom, find, PDF and titles, the players' keys, and menus, pop-ups, the chat list and the chess board
// without a mouse. Everything runs on throwaway folders, pages and browser profiles.
// Run: node --test scripts/checks/git-browser-and-keyboard.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as gitx from '../../lib/git.js';
import * as ops from '../../lib/browserops.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-gitkeys-'));
const closers = [];
after(async () => {
  for (const c of closers) { try { await c(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const put = (cwd, f, text) => { const p = path.join(cwd, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
function repo(name, { empty = false } = {}) {
  const cwd = path.join(tmp, name); fs.mkdirSync(cwd, { recursive: true });
  git(cwd, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(cwd, 'config', k, v);
  if (!empty) { put(cwd, 'a.txt', 'one\n'); put(cwd, 'b.txt', 'two\n'); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'first'); }
  return cwd;
}
const staged = async (cwd) => (await gitx.status(cwd)).files.filter((f) => f.staged).map((f) => f.path).sort();

// ------------------------------------------------------------------ Git
test('Stage All and Unstage All: changed, new and deleted files, also from a folder inside and before the first commit', { timeout: 60000 }, async () => {
  const cwd = repo('all');
  put(cwd, 'a.txt', 'changed\n'); fs.rmSync(path.join(cwd, 'b.txt')); put(cwd, 'sub/new file.txt', 'new\n'); put(cwd, `sub/[odd] ${process.platform === 'win32' ? '' : '*'}name.txt`, 'odd\n');
  await gitx.stageAll(path.join(cwd, 'sub'));
  assert.deepEqual(await staged(cwd), process.platform === 'win32' ? ['a.txt', 'b.txt', 'sub/[odd] name.txt', 'sub/new file.txt'] : ['a.txt', 'b.txt', 'sub/[odd] *name.txt', 'sub/new file.txt']);
  await gitx.unstageAll(path.join(cwd, 'sub'));
  assert.deepEqual(await staged(cwd), []);
  assert.equal(fs.readFileSync(path.join(cwd, 'a.txt'), 'utf8'), 'changed\n', 'the files themselves stay as they are');
  git(cwd, 'checkout', '-q', '--', '.'); git(cwd, 'mv', 'b.txt', 'moved.txt'); assert.deepEqual(await staged(cwd), ['moved.txt']);
  await gitx.unstageAll(cwd); assert.deepEqual((await gitx.status(cwd)).files.map((f) => `${f.code} ${f.path}`).filter((x) => /moved|b\.txt/.test(x)).sort(), ['?? moved.txt', 'D b.txt'], 'a renamed file: both of its names');
  const fresh = repo('unborn', { empty: true });
  put(fresh, 'x.txt', 'x\n'); await gitx.stageAll(fresh); assert.deepEqual(await staged(fresh), ['x.txt']);
  await gitx.unstageAll(fresh); assert.deepEqual(await staged(fresh), []); assert.ok(fs.existsSync(path.join(fresh, 'x.txt')));
});

test('Stage All never calls a merge conflict resolved, and Unstage All keeps it', { timeout: 60000 }, async () => {
  const cwd = repo('conflict');
  git(cwd, 'checkout', '-q', '-b', 'side'); put(cwd, 'a.txt', 'side\n'); git(cwd, 'commit', '-qam', 'side');
  git(cwd, 'checkout', '-q', 'main'); put(cwd, 'a.txt', 'main\n'); git(cwd, 'commit', '-qam', 'main');
  assert.throws(() => git(cwd, 'merge', 'side'));
  put(cwd, 'c.txt', 'other work\n');
  await gitx.stageAll(cwd);
  assert.deepEqual(await gitx.conflicts(cwd), ['a.txt']); assert.ok((await staged(cwd)).includes('c.txt'));
  await gitx.unstageAll(cwd);
  assert.deepEqual(await gitx.conflicts(cwd), ['a.txt']); assert.ok(fs.existsSync(path.join(cwd, '.git', 'MERGE_HEAD')), 'the merge goes on');
});

test('a stash shows what is in it, comes back with Apply and stays, and is found again when its number changed', { timeout: 60000 }, async () => {
  const cwd = repo('stash');
  put(cwd, 'a.txt', 'one\nmore\n'); put(cwd, 'note.txt', 'new\n'); await gitx.stashPush(cwd, { message: 'first idea' });
  const [first] = await gitx.stashList(cwd);
  assert.match(first.hash, /^[0-9a-f]{40,}$/); assert.match(first.message, /first idea$/);
  const { files, more } = await gitx.stashShow(cwd, 0, { hash: first.hash });
  assert.equal(more, 0); assert.deepEqual(files.map((f) => f.path).sort(), ['a.txt', 'note.txt']);
  assert.ok(files.find((f) => f.path === 'a.txt').hunks[0].lines.includes('+more'));
  put(cwd, 'b.txt', 'second\n'); await gitx.stashPush(cwd, { message: 'second idea' }); // now "first idea" is stash@{1}
  await gitx.stashApply(cwd, 0, first.hash);
  assert.equal(fs.readFileSync(path.join(cwd, 'a.txt'), 'utf8'), 'one\nmore\n'); assert.equal(fs.readFileSync(path.join(cwd, 'b.txt'), 'utf8'), 'two\n', 'not the other stash');
  assert.equal((await gitx.stashList(cwd)).length, 2, 'Apply keeps it');
  await gitx.stashDrop(cwd, 0, first.hash);
  assert.match((await gitx.stashList(cwd))[0].message, /second idea$/);
  await assert.rejects(gitx.stashPop(cwd, 0, first.hash), /gone/);
});

test('a diff of several files, file by file: renamed, deleted, binary and with a space in the name', () => {
  const files = gitx.filesOfDiff(['diff --git a/old name.txt b/new name.txt', 'similarity index 80%', 'rename from old name.txt', 'rename to new name.txt', '--- a/old name.txt\t', '+++ b/new name.txt\t', '@@ -1 +1 @@', '-a', '+b',
    'diff --git a/gone.txt b/gone.txt', 'deleted file mode 100644', '--- a/gone.txt', '+++ /dev/null', '@@ -1 +0,0 @@', '-x', 'diff --git a/pic.png b/pic.png', 'Binary files a/pic.png and b/pic.png differ', ''].join('\n'));
  assert.deepEqual(files.map((f) => [f.path, f.hunks.length, f.binary]), [['new name.txt', 1, false], ['gone.txt', 1, false], ['pic.png', 0, true]]);
});

test('the branch menu: six newest first, and a search over all of them, the ones only on origin last', async () => {
  const src = read('public/branchchip.js').replace("from '/branchstyle.js'", `from 'data:text/javascript,export const branchProblem = () => ""'`);
  const { matchBranches } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
  const local = ['a-one', 'b-two', 'c-three', 'd-four', 'e-five', 'f-six', 'g-seven'].map((name) => ({ name })); const origin = [{ name: 'fix/Login-page' }];
  const names = (q) => matchBranches(local, origin, q).map((b) => b.name);
  assert.deepEqual(names(''), local.slice(0, 6).map((b) => b.name)); assert.deepEqual(names('seven'), ['g-seven']);
  assert.deepEqual(names('login fix'), ['fix/Login-page']); assert.deepEqual(names('nothing like it'), []);
});

test('the Git pane does one thing at a time, and Commit & Push waits through its question', () => {
  const src = read('public/gitpane.js');
  assert.match(src, /const act = async \(fn, ok\) => \{\n\s+if \(u\.busy\) return;/);
  assert.match(src, /#g-commit-push'\)\.onclick = \(\) => act\(/); assert.match(src, /if \(u\.busy\) wait\(true\);/, 'a pane drawn again meanwhile waits too');
});

// ------------------------------------------------------------------ the Browser tab
test('zoom: the steps of a browser, the ends, a chosen level, and the size the page is laid out for', () => {
  assert.equal(ops.zoomStep(1, 1), 1.1); assert.equal(ops.zoomStep(1.1, -1), 1); assert.equal(ops.zoomStep(3, 1), 3); assert.equal(ops.zoomStep(0.5, -1), 0.5); assert.equal(ops.zoomStep(1.75, 0), 1);
  assert.equal(ops.zoomOf({ level: 9 }), 3); assert.equal(ops.zoomOf({ level: 1.2 }), 1.2); assert.equal(ops.zoomOf({ step: 1 }, 1.2), 1.25);
  assert.equal(ops.zoomView(null, 1, { width: 600, height: 400 }), null, 'at 100% a page keeps its pane’s own size');
  assert.deepEqual(ops.zoomView(null, 2, { width: 600, height: 400 }), { bars: true, width: 300, height: 200 });
  assert.deepEqual(ops.zoomView({ width: 1280, height: 820, dpr: 1 }, 1.25, null), { width: 1024, height: 656, dpr: 1 });
});

test('zoom goes back to 100% when the AI works in a tab, in both engines, and both know the same user actions', () => {
  for (const f of ['electron/browser.js', 'lib/cdpbrowser.js']) {
    const src = read(f); assert.match(src, /if \(by === 'ai'\) \{[^\n]*tab\.zoom = 1/, f);
    for (const k of ['pagezoom', 'findtext', 'findstop', 'pdf']) assert.ok(src.includes(`case '${k}':`), `${f}: ${k}`);
  }
  const tools = read('public/toollist.js'); for (const k of ['pagezoom', 'findtext', 'findstop']) assert.ok(!tools.includes(k), 'they are the user’s, not the AI’s');
});

test('the Browser tab’s keys on Windows and Linux, and on a Mac', async () => {
  const { keyName, mainKey } = await import('../../public/keys.js');
  const src = read('public/browserpane.js').match(/function paneKey\(e\) \{[\s\S]*?\n\}/)[0];
  const on = (mac) => { const f = new Function('keyName', 'mainKey', `${src}; return paneKey;`)((e) => keyName(e, mac), (e) => mainKey(e, mac)); return (key, held = '') => f({ key, code: '', ctrlKey: held.includes('c'), metaKey: held.includes('m'), shiftKey: held.includes('s'), altKey: held.includes('a') }); };
  const pc = on(false); const mac = on(true);
  assert.deepEqual([pc('Tab', 'c'), pc('Tab', 'cs'), pc('=', 'c'), pc('+', 'cs'), pc('-', 'c'), pc('0', 'c'), pc('f', 'c'), pc('T', 'cs')], ['next-tab', 'prev-tab', 'zoom-in', 'zoom-in', 'zoom-out', 'zoom-reset', 'find', 'reopen-tab']);
  assert.deepEqual([mac('Tab', 'c'), mac('Tab', 'cs'), mac('=', 'm'), mac('-', 'm'), mac('f', 'm'), mac('T', 'ms')], ['next-tab', 'prev-tab', 'zoom-in', 'zoom-out', 'find', 'reopen-tab']);
  assert.deepEqual([pc('Tab'), pc('f'), pc('=', 'ca'), mac('=', 'c'), mac('f', 'c')], ['', '', '', '', ''], 'nothing without the right key');
});

const PAGE = `<!doctype html><title>Garden Guide</title><body style="margin:0"><button style="width:200px;height:60px" onclick="this.textContent='Clicked'">Go</button>${'<p>tomato plants need sun</p>'.repeat(30)}</body>`;
// The page of the keyboard check: the app's own ids with public/bykeys.js working on them.
const KEYS_PAGE = `<!doctype html><title>Keys</title><body><button id="before">Before</button>
<aside id="sidebar"><input id="search"><div class="proj-item open" data-proj="p1"><div class="proj-head"><span class="proj-name">Garden</span></div><div class="proj-chat" data-open-id="c1"><span class="t">Plants</span></div></div>
<nav id="session-list"><div class="session-item active" data-id="c2"><div class="s-title">Recipes<span>#food</span></div></div><div class="session-item" data-id="c3"><div class="s-title">Holiday</div></div></nav></aside>
<button id="opener">Open</button><textarea id="input"></textarea><div id="slash-menu" class="hidden"></div><div id="attach-menu" class="hidden"></div><div id="model-menu" class="hidden"></div>
<div id="modal-backdrop" class="hidden"><div id="modal"></div></div><style>.hidden{display:none}</style>
<script type="module">
import { initByKeys } from '/bykeys.js';
window.did = []; const $ = (s) => document.querySelector(s); const closePop = () => $('#pop')?.remove();
window.menu = () => { closePop(); const m = document.createElement('div'); m.id = 'pop'; m.innerHTML = ['Open', 'Rename', 'Fork', 'Delete'].map((t, i) => '<div class="m-item' + (i === 1 ? ' dis' : '') + '" data-i="' + i + '">' + t + '</div>').join(''); m.onclick = (e) => { const t = e.target.textContent; closePop(); did.push(t); if (t === 'Delete') modal(); }; document.body.append(m); };
window.modal = () => { $('#modal').innerHTML = '<h2>Sure?</h2><input type="radio" name="r"><input type="radio" name="r" checked><button id="no">No</button><button id="yes">Yes</button><button disabled>Off</button>'; $('#modal-backdrop').classList.remove('hidden'); setTimeout(() => $('#yes').focus(), 10); };
window.shut = () => { $('#modal-backdrop').classList.add('hidden'); $('#modal').innerHTML = ''; };
$('#opener').onclick = window.menu;
for (const r of document.querySelectorAll('.session-item, .proj-chat, .proj-head')) r.onclick = () => did.push('row ' + r.textContent);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') did.push('escape reached the app'); });
initByKeys({ closePop, rename: (id) => did.push('rename ' + id) });
window.on = () => { const a = document.activeElement; return a === document.body ? 'body' : a.id || a.textContent.trim(); };
window.ready = true;
</script></body>`;

test('a real browser: the title, a click in a small picture, zoom, find and a PDF; then menus, pop-ups and the chat list by keyboard', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) return t.skip('No Edge, Chrome or Chromium on this PC.');
  const srv = http.createServer((req, res) => {
    if (req.url === '/bykeys.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(read('public/bykeys.js')); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(req.url === '/keys' ? KEYS_PAGE : PAGE);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); closers.push(() => new Promise((r) => srv.close(r)));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 45000 }); closers.push(() => engine.destroy());
  const op = (name, args = {}, by = 'user') => engine.op('k', name, args, { by }); const js = async (code) => (await op('evaluate', { js: code })).value;
  const until = async (fn, what) => { for (const end = Date.now() + 8000; Date.now() < end;) { if (await fn()) return; await new Promise((r) => setTimeout(r, 40)); } assert.fail(`timed out: ${what}`); };
  try { await op('open', { url }); } catch (e) { return t.skip(`The headless browser would not start here: ${e.message}`); }

  await until(() => engine.state('k').tabs[0].title === 'Garden Guide', 'the page’s title');
  assert.equal((await op('pagezoom', { level: 2 })).zoom, 2); assert.equal(await js('innerWidth'), 640);
  // The picture is as wide as the pane (500), the page 640 of its own pixels: a third of the way is a third of the page.
  await engine.frame('k', '', { width: 500 });
  await engine.input('k', '', { type: 'click', x: 90, y: 30, rx: 150 / 640, ry: 30 / (await js('innerHeight')) });
  await until(() => js('document.querySelector("button").textContent === "Clicked"'), 'the click in the picture');
  const find = async (a) => (await op('findtext', { text: 'Tomato', ...a })).found;
  assert.deepEqual([await find({ fresh: true }), await find({}), await find({ back: true }), await find({ back: true })], [{ count: 30, at: 1 }, { count: 30, at: 2 }, { count: 30, at: 1 }, { count: 30, at: 30 }]);
  assert.deepEqual((await op('findtext', { text: 'zzz', fresh: true })).found, { count: 0, at: 0 }); await op('findstop');
  assert.equal(Buffer.from((await op('pdf')).pdf, 'base64').subarray(0, 5).toString(), '%PDF-');
  await op('snapshot', {}, 'ai'); assert.equal(engine.state('k').tabs[0].zoom, 1); assert.equal(await js('innerWidth'), ops.AI_VIEW.width);

  await op('navigate', { url: `${url}/keys` }); await until(() => js('window.ready === true'), 'the keyboard page');
  const press = async (...keys) => { for (const k of keys) await op('press', { key: k }); await js('new Promise((r) => setTimeout(() => r(1), 90))'); return js('on()'); };
  // a menu: the first row has the focus, rows that are off are passed over, letters find, Esc closes only the menu
  await js('document.querySelector("#opener").focus()');
  assert.equal(await press('Enter'), 'Open'); assert.equal(await js('document.querySelector("#pop").getAttribute("role")'), 'menu');
  assert.equal(await press('ArrowDown'), 'Fork'); assert.equal(await press('End'), 'Delete'); assert.equal(await press('ArrowDown'), 'Open'); assert.equal(await press('f'), 'Fork');
  assert.equal(await press('Escape'), 'opener', 'the focus is back on the button'); assert.deepEqual(await js('did'), [], 'Esc went no further');
  // a row that opens a pop-up: Tab goes round inside it, and closing it goes back to the button the menu came from
  assert.equal(await press('Enter', 'End', 'Enter'), 'yes');
  assert.equal(await js('document.querySelector("#modal").getAttribute("aria-label")'), 'Sure?');
  await press('Tab'); assert.equal(await js('document.activeElement.checked'), true, 'the picked one of the radio buttons');
  assert.equal(await press('Shift+Tab'), 'yes'); assert.equal(await press('Shift+Tab'), 'no');
  // the find bar over an open pop-up keeps what you type, also when the pop-up is drawn again
  await js('{ const b = document.createElement("div"); b.id = "find-bar"; b.innerHTML = "<input id=\\"find-q\\">"; document.body.append(b); document.querySelector("#find-q").focus(); document.querySelector("#modal").append(document.createElement("p")); }');
  assert.equal(await press('a', 'b'), 'find-q'); assert.equal(await js('document.querySelector("#find-q").value'), 'ab'); await js('document.querySelector("#find-bar").remove()');
  await js('shut()'); assert.equal(await press('Shift'), 'opener');
  // the chat list: one stop for Tab, arrows through everything, Enter opens, F2 renames
  assert.equal(await js('document.querySelectorAll("#sidebar [tabindex=\\"0\\"]").length'), 1); assert.equal(await js('document.querySelector(".session-item").getAttribute("aria-label")'), 'Recipes, #food');
  await js('document.querySelector("#search").focus()'); assert.equal(await press('ArrowDown'), 'Recipes#food'); assert.equal(await press('ArrowDown'), 'Holiday');
  await press('F2'); assert.equal((await js('did')).at(-1), 'rename c3'); assert.equal(await press('ArrowUp', 'ArrowUp'), 'Plants'); await press('Enter'); assert.equal((await js('did')).at(-1), 'row Plants');
  assert.equal(await press('ArrowLeft'), 'Garden'); await press('ArrowLeft'); assert.equal((await js('did')).at(-1), 'row Garden', '← closes the project');
  // a list drawn again keeps its place
  assert.equal(await press('End'), 'Holiday'); await js('{ const l = document.querySelector("#session-list"); l.innerHTML = l.innerHTML; }'); assert.equal(await press('Shift'), 'Holiday');
  // "/" and "@": the message box says which row is picked
  await js('{ const m = document.querySelector("#slash-menu"); m.innerHTML = "<div class=\\"m-item\\">/chess</div><div class=\\"m-item sel\\">/cost</div>"; m.classList.remove("hidden"); }'); await press('Shift');
  assert.equal(await js('document.getElementById(document.querySelector("#input").getAttribute("aria-activedescendant")).textContent'), '/cost');
  await js('document.querySelector("#slash-menu").classList.add("hidden")'); await press('Shift'); assert.equal(await js('document.querySelector("#input").hasAttribute("aria-activedescendant")'), false);
});

// ------------------------------------------------------------------ players, chess, the line comment
test('players: mute and speed on the card, and ← → jump five seconds; the chess board and a diff’s lines have their keys', () => {
  const app = read('public/app.js');
  assert.match(app, /const MEDIA_RATES = \[1, 1\.5, 2\];/); assert.match(app, /e\.key === 'ArrowRight' \? 5 : -5/); assert.match(app, /\$\{rate\('md-btn'\)\}\$\{mute\('md-btn'\)\}/); assert.match(app, /initByKeys\(\{ closePop, rename:/);
  const chess = read('public/chessview.js');
  assert.match(chess, /tabindex="\$\{sq === o\.cur \? 0 : -1\}" aria-label=/); assert.match(chess, /document\.addEventListener\('keydown', onBoardKey, true\)/); assert.match(chess, /host\.say\?\.\(T\('\{0\} played \{1\}'/);
  assert.match(read('public/gitpane.js'), /focusin: over, focusout: out, keydown: key/);
});
