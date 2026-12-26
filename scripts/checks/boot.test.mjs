// The loading screen (public/boot.js): which rows wait for what, what each check says, when it is over, and the page's
// own rules about when it is not shown. The server's checks: startup.test.mjs. Run: node --test scripts/checks/boot.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
// boot.js imports '/i18n.js' the way the page does: the same file, from the disk.
const src = read('public/boot.js').replace("from '/i18n.js'", `from '${pathToFileURL(path.join(ROOT, 'public/i18n.js')).href}'`);
const { createBoot, checkText, ROWS } = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
const en = (s, ...a) => s.replace(/\{(\d+)\}/g, (m, i) => a[i] ?? m);
const c = (id, code, state = 'ok', data = {}) => ({ id, code, state, data });

test('a row waits for the page\'s part and the server\'s check, whichever comes last', () => {
  const b = createBoot();
  const of = (id) => b.rows().find((r) => r.id === id).state;
  assert.equal(b.done, false); assert.equal(b.ended, 0);
  b.part('chats'); assert.equal(of('chats'), 'wait', 'the server has not looked yet');
  b.check(c('chats', 'ok', 'ok', { count: 3 })); assert.equal(of('chats'), 'ok');
  b.check(c('models', 'ok')); assert.equal(of('models'), 'wait', 'the page has not read them yet');
  b.part('models'); assert.equal(of('models'), 'ok');
  b.check(c('data', 'ok')); assert.equal(of('data'), 'wait', 'the settings are part of that row');
  b.check(c('settings', 'broken', 'warn')); assert.equal(of('data'), 'warn');
  assert.equal(b.done, false);
  b.part('app'); b.part('tools'); b.check(c('tools', 'nogit', 'warn')); b.check(c('internet', 'offline', 'warn'));
  assert.equal(b.done, true); assert.equal(b.ended, Object.keys(ROWS).length); assert.equal(b.worst, 'warn');
});

test('something broken shows at once; a server without the checks, or one that hangs, never holds the screen', () => {
  const b = createBoot();
  b.check(c('data', 'readonly', 'fail'));
  assert.equal(b.rows().find((r) => r.id === 'data').state, 'fail', 'not waiting for the rest of the row');
  assert.equal(b.worst, 'fail');
  const old = createBoot();
  for (const p of ['app', 'chats', 'models', 'tools']) old.part(p);
  assert.equal(old.done, false);
  old.serverDone(); // 404: no such route
  assert.equal(old.done, true); assert.equal(old.worst, 'ok');
  const slow = createBoot(); slow.part('app'); slow.late();
  assert.equal(slow.done, true);
  assert.equal(checkText(slow.rows().find((r) => r.id === 'models').from, en), 'Taking longer than usual');
});

test('what each check says', () => {
  const say = (...a) => checkText(c(...a), en);
  assert.equal(say('chats', 'ok', 'ok', { count: 1 }), '1 chat');
  assert.equal(say('chats', 'ok', 'ok', { count: 128 }), '128 chats');
  assert.equal(say('models', 'ok', 'ok', { ollama: 8, local: 1, cloud: 3 }), '9 on this PC · 3 cloud providers');
  assert.equal(say('models', 'ok', 'ok', { ollama: 0, local: 0, cloud: 1 }), '1 cloud provider');
  assert.equal(say('tools', 'ok', 'ok', { git: true, mcp: 0 }), 'Git found');
  assert.equal(say('tools', 'ok', 'ok', { git: true, mcp: 2 }), 'Git and 2 MCP servers');
  assert.equal(say('data', 'lowspace', 'warn', { freeMb: 120 }), 'Only 120 MB free on the disk');
  assert.equal(say('internet', 'skip', 'skip'), 'Turned Off');
  assert.equal(say('models', 'slow', 'warn'), 'Taking longer than usual');
  assert.equal(say('models', 'something-new'), '', 'a code this page does not know says nothing');
});

test('the page: there from the first paint, with Skip, its own script before app.js, and not after a reload', () => {
  const html = read('public/index.html'); const app = read('public/app.js'); const css = read('public/style.css');
  for (const id of Object.keys(ROWS)) assert.match(html, new RegExp(`data-boot="${id}" data-state="wait"`), id);
  assert.match(html, /id="boot-skip">Skip</);
  assert.ok(html.indexOf('src="/boot.js"') < html.indexOf('src="/app.js"') && html.includes('src="/boot.js"'));
  assert.match(html, /getEntriesByType\('navigation'\)\[0\]\.type !== 'navigate'/);
  assert.match(html, /localStorage\.getItem\('ch-boot'\) === '0'/);
  for (const p of ['app', 'chats', 'models', 'tools']) assert.match(app, new RegExp(`bootPart\\('${p}'`), p);
  assert.match(css, /html\.no-boot #boot \{ display: none; \}/);
  assert.match(css, /#boot \{[^}]*z-index: 250/); assert.match(css, /#win-ctl \{[^}]*z-index: 300/); // the window buttons stay on top
});

test('the desktop window opens on loading.html before the server is read, and only app pages may call the bridge', () => {
  const main = read('electron/main.js');
  assert.ok(main.indexOf("makeWindow({ main: true, loading: true })") < main.indexOf("await import('../server.js')"));
  assert.match(main, /const fromApp = \(e\) => \{[^\n]*!!base && /, 'nothing is answered before the app\'s address is known');
  const page = read('electron/loading.html');
  assert.doesNotMatch(page, /<script/i);
  for (const size of ['width: 344px', 'width: 72px; height: 72px', 'margin: 24px 0 20px']) { assert.ok(page.includes(size), size); assert.ok(read('public/style.css').includes(size), `${size} (style.css)`); }
});

test('the Tasks strip has no icon before its name', () => {
  assert.match(read('public/app.js'), /data-tasks-toggle><b>\$\{esc\(T\('Tasks'\)\)\}/);
});

test('quitting for an update ends the app also when the tray would keep it running', () => {
  const main = read('electron/main.js');
  // Saving the chats cancels the first quit and closes the window itself; the app then has to go on quitting.
  assert.match(main, /'window-all-closed', \(\) => \{ if \(quitting\.value \|\| !desk\?\.keepInTray\?\.\(\)\) app\.quit\(\); \}/);
  assert.match(main, /global\.electronQuit = [^\n]*\n\s*quitting\.value = true;/);
});

test('loading.html puts its box on the same screen pixels as the page', () => {
  const load = read('electron/loading.html'); const css = read('public/style.css');
  const rule = (src, sel) => new RegExp(`${sel.replace('.', '\\.')} \\{([^}]*)\\}`).exec(src)?.[1] || '';
  const same = (s) => s.replace(/var\(--dp, 1px\)/g, 'var(--dp)').replace(/var\(--dp2, 2px\)/g, 'var(--dp2)');
  const margin = (s) => /margin: (round\(.*?auto 24px)/.exec(same(s))?.[1]; const height = (s) => /height: (round\([^;]*)/.exec(same(s))?.[1];
  assert.ok(margin(rule(css, '.boot-box'))); assert.equal(margin(rule(load, '.box')), margin(rule(css, '.boot-box')));
  assert.ok(height(rule(css, '.boot-name'))); assert.equal(height(rule(load, '.name')), height(rule(css, '.boot-name')));
  // From the left too: the box on a whole pixel in a window an odd number of them wide, and the logo's word and tag whole pixels wide.
  const part = (s, name) => new RegExp(`(?:^|[ ;])${name}: ([^;]*)`).exec(same(s))?.[1]; const pairs = [['.box', '.boot-box', 'width', 'max-width', 'margin'], ['.name', '.boot-name', 'grid-template-columns', 'letter-spacing', 'font-size'], ['.tag', '.boot-name .tag', 'min-width', 'height', 'padding', 'letter-spacing']];
  for (const [a, b, ...names] of pairs) for (const n of names) { assert.ok(part(rule(css, b), n), `${b} ${n}`); assert.equal(part(rule(load, a), n), part(rule(css, b), n), `${a} and ${b}: ${n}`); }
  assert.match(part(rule(load, '.box'), 'margin'), /auto 24px round\(max\(24px, 50% - 172px\), var\(--dp\)\)$/); assert.match(part(rule(load, '.box'), 'max-width'), /^round\(down, .*var\(--dp2\)\)$/);
  for (const scale of [1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]) assert.ok(load.includes(`--dp: calc(1px / ${scale});`), `${scale * 100}%`);
});
