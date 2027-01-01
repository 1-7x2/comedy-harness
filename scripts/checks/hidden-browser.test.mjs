// macOS: a browser that Comedy Harness runs hidden never gets what is meant for the person's own one (lib/hiddenbrowser.js).
// Before 2026-12-28 a link, a click on the icon and "Set Up in Chrome" went to ours when it had started first: nothing showed.
// The try with real browsers opens windows, so it runs on GitHub's Mac only, with throwaway profiles.
// Run: node --test scripts/checks/hidden-browser.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { allBrowsers, showExtensionsPage } from '../../lib/extensionspage.js';
import { hiddenExe } from '../../lib/hiddenbrowser.js';
import { ONE_PROCESS } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-hidden-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a browser still ends */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- the copy
function fakeApp(name = 'Some Browser') {
  const contents = path.posix.join(tmp.replace(/\\/g, '/'), `${name}.app`, 'Contents');
  for (const d of ['MacOS', 'Frameworks']) fs.mkdirSync(path.join(contents, d), { recursive: true });
  for (const f of ['Info.plist', 'Frameworks/big part', `MacOS/${name}`]) fs.writeFileSync(path.join(contents, f), f);
  return { contents, exe: `${contents}/MacOS/${name}` };
}
test('Windows and Linux start the browser itself, and so does macOS when it is no app or a copy can’t share its place on the disk', async () => {
  const { contents, exe } = fakeApp(); const dir = path.join(tmp, 'never');
  for (const platform of ['win32', 'linux']) assert.equal(await hiddenExe(exe, { platform, dir }), exe);
  assert.equal(await hiddenExe('/opt/homebrew/bin/chromium', { platform: 'darwin', dir }), '/opt/homebrew/bin/chromium'); assert.equal(fs.existsSync(dir), false);
  const file = path.join(tmp, 'a file'); fs.writeFileSync(file, ''); assert.equal(await hiddenExe(exe, { platform: 'darwin', dir: file }), exe);
  if (process.platform !== 'darwin') { // (these disks can't do it, or only some: then the browser itself, and nothing half made is left)
    const got = await hiddenExe(exe, { platform: 'darwin', dir }); if (got === exe) assert.deepEqual(fs.readdirSync(dir), []); else assert.equal(fs.readFileSync(got, 'utf8'), `MacOS/Some Browser`);
  }
  assert.equal(fs.readFileSync(path.join(contents, 'Info.plist'), 'utf8'), 'Info.plist', 'the browser stays as it is');
});

test('macOS: one copy for everyone who asks, a new one when the browser was updated or a day has passed, and old ones go', async () => {
  const { contents, exe } = fakeApp('My Browser'); const dir = path.join(tmp, 'copies'); const ask = () => hiddenExe(exe, { platform: 'darwin', dir, clone: false });
  const [a, b] = await Promise.all([ask(), ask()]); assert.equal(a, b); assert.equal(await ask(), a); assert.equal(fs.readdirSync(dir).length, 1);
  assert.match(a, /My Browser-\d+-\d+-\d+.My Browser\.app.Contents.MacOS.My Browser$/); assert.notEqual(fs.realpathSync(a), fs.realpathSync(exe)); assert.equal(fs.readFileSync(path.join(path.dirname(a), '..', 'Frameworks', 'big part'), 'utf8'), 'Frameworks/big part');
  fs.writeFileSync(path.join(contents, 'Info.plist'), 'version 2'); const c = await ask(); assert.notEqual(c, a, 'updated'); assert.equal(fs.readFileSync(path.join(path.dirname(c), '..', 'Info.plist'), 'utf8'), 'version 2');
  const top = path.basename(path.resolve(c, '..', '..', '..', '..')); const aged = (days) => top.replace(/\d+$/, String(Date.now() - days * 864e5));
  fs.renameSync(path.join(dir, top), path.join(dir, aged(1.5))); fs.mkdirSync(path.join(dir, `half-1-${Date.now() - 3 * 864e5}`)); fs.mkdirSync(path.join(dir, aged(3)));
  await sleep(5); const d = await ask(); assert.notEqual(d, c, 'a day old'); // (its name has the time in it: made in the same millisecond, it would be the same one)
  for (let i = 0; i < 50 && fs.readdirSync(dir).length > 3; i++) await sleep(50);
  const left = fs.readdirSync(dir).map((n) => Date.now() - Number(/-(\d+)$/.exec(n)[1])); assert.equal(left.length, 3, 'one that may still run stays'); assert.ok(left.every((ms) => ms < 2 * 864e5));
});

test('macOS: the copy is made whatever number its kind of disk has on this Mac, and never on another kind of disk', async () => {
  const { exe } = fakeApp('Any Mac'); const cp = async (app, to) => fs.cpSync(app, path.join(to, path.basename(app)), { recursive: true });
  const ask = (dir, system, here) => hiddenExe(exe, { platform: 'darwin', dir: path.join(tmp, dir), cp, statfs: async (p) => ({ type: p === '/' ? system : here }) });
  for (const n of [24, 26, 27]) { const got = await ask(`number ${n}`, n, n); assert.notEqual(got, exe, `${n}: a copy`); assert.equal(fs.readFileSync(got, 'utf8'), 'MacOS/Any Mac'); }
  for (const [system, here] of [[27, 26], [26, 17]]) { assert.equal(await ask(`other ${here}`, system, here), exe, `${here} where the system has ${system}`); assert.deepEqual(fs.readdirSync(path.join(tmp, `other ${here}`)), []); }
});

test('everything that starts a hidden browser starts it that way', () => {
  const files = fs.readdirSync(path.join(ROOT, 'lib'), { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(path.join(ROOT, 'lib', f), 'utf8')]).filter(([, s]) => /'--headless=new'/.test(s));
  assert.ok(files.length >= 4, files.map(([f]) => f).join());
  for (const [f, s] of files) assert.match(s, /spawn\((?:headed \? browser : )?await hiddenExe\(|const program = await hiddenExe\(exe\);[\s\S]{0,1500}spawn(?:Impl)?\(program, /, f);
});

// ---------------------------------------------------------------- the real thing
const real = process.env.GITHUB_ACTIONS === 'true' && process.platform === 'darwin';
test('macOS: with our hidden browser running first, the extensions page and a link open in the person’s own window', { skip: !real && 'opens real browser windows: on GitHub’s Mac only', timeout: 180000 }, async (t) => {
  const seen = []; const web = http.createServer((q, s) => { if (/^\/link/.test(q.url)) seen.push(/Headless/.test(q.headers['user-agent']) ? 'hidden' : 'window'); s.setHeader('content-type', 'text/html'); s.end('<title>link</title>here'); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); closers.push(() => { web.closeAllConnections(); web.close(); }); const base = `http://127.0.0.1:${web.address().port}`;
  const browsers = allBrowsers(); t.diagnostic(`the disks: ${['/', '/Applications', os.tmpdir()].map((p) => `${p} is number ${fs.statfsSync(p).type} on ${fs.statSync(p).dev}`).join(', ')}`); // (the number differs between Macs)
  for (const b of browsers.filter((x) => ['Chrome', 'Edge'].includes(x.name))) {
    const began = Date.now(); assert.notEqual(await hiddenExe(b.exe), b.exe, `${b.name}: a copy`); t.diagnostic(`${b.name}: the copy was there after ${Date.now() - began} ms`);
    const engine = createCdpBrowser({ findExe: () => b.exe, profileRoot: path.join(tmp, `hidden-${b.name}`), launchTimeoutMs: 60000 }); closers.push(() => engine.destroy());
    await engine.op('x', 'open', { url: `${base}/ours` }); assert.equal((await engine.op('x', 'evaluate', { js: 'document.body.innerText' })).value, 'here', `${b.name}: the hidden one works`);
    const prof = path.join(tmp, `prof-${b.name}`); fs.mkdirSync(prof);
    const p = spawn(b.exe, [ONE_PROCESS, '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', 'data:text/html,<title>mine</title>reading'], { stdio: 'ignore' }); closers.push(() => p.kill('SIGKILL'));
    const tabs = async () => { const port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((x) => x.type === 'page').map((x) => x.url); };
    const wait = async (re) => { let now = []; for (let i = 0; i < 80 && !now.some((u) => re.test(u)); i++) { await sleep(250); now = await tabs().catch(() => []); } return now; };
    await wait(/^data:/);
    const r = await showExtensionsPage(b.name, { browsers }); const now = await wait(/^(?:chrome|edge):\/\/extensions/);
    t.diagnostic(`${b.name}: ${JSON.stringify(r)} ${JSON.stringify(now)}`); assert.ok(now.some((u) => /^(?:chrome|edge):\/\/extensions/.test(u)), `${b.name}: ${now}`);
    const app = b.exe.replace(/(\.app)\/.*$/, '$1'); assert.equal(spawnSync('/usr/bin/open', ['-a', app, `${base}/link-${b.name}`], { timeout: 20000 }).status, 0);
    assert.ok((await wait(/\/link-/)).some((u) => u.includes(`/link-${b.name}`)), `${b.name}: a link`); assert.equal(seen.at(-1), 'window');
    p.kill('SIGKILL'); await engine.destroy();
  }
});
