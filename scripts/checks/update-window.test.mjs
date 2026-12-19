// The window while Comedy Harness updates itself (2026-12-19; lib/updatewindow.js, lib/smallwindow.js, electron/updatewindow.js):
// it shows the steps the helpers write, says when an update failed, and closes once the app is open again. No console
// window. The real window is never opened here. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { UPDATE_STEPS, UPDATE_TEXTS, openUpdateWindow, renderUpdateWindowPs1, updateIsOver, updateWindowDir, updateWindowInfo } from '../../lib/updatewindow.js';
import { WINDOW_CS } from '../../lib/smallwindow.js';
import { launchReleaseApplyHelper, psSingle, renderUnixApplySh, renderUnixSourceUpdateSh, renderWindowsApplyPs1 } from '../../lib/reopen.js';
import { startUpdate } from '../../lib/selfupdate.js';
import { titleCase } from '../../public/textcase.js';

process.env.COMEDY_UPDATE_WINDOW = 'hidden';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WIN = process.platform === 'win32';
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-updwin-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
function makeZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = []; const centrals = []; let off = 0;
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const raw = Buffer.from(text);
    const deflate = i % 2 === 1;
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10);
    ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const until = async (what, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = what(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } throw new Error('timed out'); };
const recorder = () => { const calls = []; return { calls, spawnImpl: (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { on() {}, unref() {} }; } }; };
const OPEN = { hidden: false, version: '1.2.0', iconDir: path.join(ROOT, 'build') };

test('the steps follow each other without a jump back, and every text is written by the rules and in every language', () => {
  const at = (ids) => ids.map((id) => UPDATE_STEPS[id]);
  for (const way of [['close', 'unpack', 'place', 'open'], ['close', 'get', 'packages', 'build', 'open']]) at(way).forEach(([, from, to, secs], i, all) => { assert.ok(to > from && secs > 0); if (i) assert.equal(from, all[i - 1][2], way[i]); });
  for (const label of [UPDATE_TEXTS.title, UPDATE_TEXTS.log, UPDATE_TEXTS.close]) assert.equal(label, titleCase(label));
  for (const s of at(Object.keys(UPDATE_STEPS))) assert.match(s[0], /^[A-Z][^A-Z]*(?:Comedy Harness)?…$/);
  for (const f of fs.readdirSync(path.join(ROOT, 'public/i18n')).filter((x) => x.endsWith('.json'))) {
    const { strings } = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/i18n', f), 'utf8')); if (!strings) continue; // (not a language pack)
    for (const s of [...Object.values(UPDATE_TEXTS), ...at(Object.keys(UPDATE_STEPS)).map((x) => x[0])]) assert.ok(strings[s], `${f}: ${s}`);
  }
  assert.equal(updateWindowInfo({ version: '1.2.0', t: (s, ...a) => s.replace('{0}', a[0]) }).head, 'Installing version 1.2.0…');
  assert.equal(updateWindowInfo({}).head, 'Installing the update…');
});

test('it opens before the app closes: a small program on Windows, the app itself elsewhere, and never in a console', () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    const dataDir = path.join(tmp, `open-${platform}`); const { calls, spawnImpl } = recorder();
    const w = openUpdateWindow({ ...OPEN, dataDir, platform, spawnImpl, app: { exe: '/app/comedy', args: ['/src'] } });
    assert.equal(fs.readFileSync(w.statusFile, 'utf8'), 'close\n'); assert.equal(path.dirname(w.statusFile), updateWindowDir(dataDir)); assert.equal(calls.length, 1);
    for (const f of ['app.ico', 'app.png']) assert.ok(fs.statSync(path.join(updateWindowDir(dataDir), f)).size > 0, 'out of the app\'s archive, where a program of Windows can read it');
    if (platform === 'win32') {
      assert.match(calls[0].args.at(-1), /^start "" \/b powershell\.exe -NoProfile -STA /); assert.equal(calls[0].opts.windowsHide, true); assert.equal(calls[0].opts.detached, undefined);
    } else {
      assert.deepEqual(calls[0].args, ['/src', `--update-window=${w.statusFile}`]); assert.equal(calls[0].opts.detached, true);
      assert.equal(JSON.parse(fs.readFileSync(w.statusFile.replace(/\.status$/, '.json'), 'utf8')).logFile, w.logFile);
    }
    updateIsOver(dataDir); assert.equal(fs.existsSync(w.statusFile), false, 'the app is open: the window closes');
  }
  assert.equal(openUpdateWindow({ ...OPEN, hidden: undefined, dataDir: tmp, spawnImpl: () => { throw new Error('opened'); } }), null, 'the checks get none');
  assert.equal(openUpdateWindow({ ...OPEN, dataDir: tmp, platform: 'linux' }), null, 'the browser version has no app to draw one');
  assert.doesNotThrow(() => updateIsOver(path.join(tmp, 'nothing')));
  const main = read('electron/main.js');
  assert.ok(main.indexOf('--update-window=') < main.indexOf('requestSingleInstanceLock'), 'the window never takes the app\'s place');
  assert.match(main, /if \(main\) w\.once\('show', [^\n]*updateIsOver\(process\.env\.COMEDY_DATA\)/);
});

test('the helpers write each step, and nothing at all without a window', () => {
  const common = { verifiedFile: '/d/new.zip', installDir: '/a/Comedy Harness.app', launchPath: '/a/Comedy Harness.app', statusFile: '/d/u.status' };
  const order = (text, names) => { let at = -1; for (const n of names) { const i = text.indexOf(n, at + 1); assert.ok(i > at, `${n} in its order`); at = i; } };
  order(renderWindowsApplyPs1(common), ['Wait-AppClosed\r\n  Set-Step "unpack"', 'Set-Step "place"', 'Set-Step "open"\r\n  $null = Launch-App', 'Set-Step "fail"']);
  const mac = renderUnixApplySh({ ...common, platform: 'darwin' });
  order(mac, ['wait_closed\nstep unpack', 'step place', 'step open\nlaunch_app']); assert.match(mac, /cleanup_fail\(\) \{\n {2}log "\$1"\n {2}step fail/);
  assert.match(mac, /\{ open -n "\$LAUNCH_PATH"/, 'the window is the old app, still open: "open" alone would only bring that one to the front'); assert.match(renderUnixApplySh({ ...common, platform: 'darwin', statusFile: '' }), /\{ open "\$LAUNCH_PATH"/);
  order(renderUnixSourceUpdateSh({ sourceDir: '/s', tag: 'v1.2.0', commit: 'a'.repeat(40), statusFile: '/d/u.status' }), ['step get', 'step packages', 'step build', 'step open']);
  const bat = read('update.bat');
  order(bat, ['call :step packages', 'call :step build', 'call :step open', 'call :step get', 'call :step fail', ':step\n']);
  assert.match(bat, /:fail_pause\n[^\n]*\nif defined CH_UPDATE_STATUS exit \/b 1\n/, 'a console nobody sees never waits for a key');
  for (const id of [...bat.matchAll(/call :step (\w+)/g)].map((m) => m[1])) assert.ok(id === 'fail' || UPDATE_STEPS[id], id);
});

test('Windows: no console for an update from a release or from the source folder, and the app that opens is visible', () => {
  const statusFile = path.join(tmp, 'st', 'update-x.status'); fs.mkdirSync(path.dirname(statusFile)); const logFile = path.join(tmp, 'st', 'update-x.log');
  const a = recorder();
  const helper = launchReleaseApplyHelper({ platform: 'win32', dataDir: path.join(tmp, 'rel'), verifiedFile: 'C:\\x\\new.zip', installDir: 'C:\\Apps\\Comedy Harness', hidden: false, statusFile, logFile, spawnImpl: a.spawnImpl });
  assert.match(a.calls[0].args.at(-1), /^start "Comedy Harness - Update" \/b cmd \/c /); assert.equal(a.calls[0].opts.windowsHide, true); assert.equal(helper.logFile, logFile);
  const ps1 = fs.readFileSync(helper.ps1File, 'utf8'); assert.match(ps1, /\$Hidden = \$false/, 'only the helper is hidden'); assert.match(ps1, /\$PauseOnFail = \$false/);
  const src = path.join(tmp, 'src'); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'update.bat'), '@echo off\r\n');
  const b = recorder();
  const r = startUpdate(src, { platform: 'win32', tag: 'v1.2.0', commit: 'b'.repeat(40), statusFile, logFile, spawnImpl: b.spawnImpl });
  assert.deepEqual([r.window, r.logFile], [true, logFile]); assert.match(b.calls[0].args.at(-1), /\/b cmd \/c \.\\update-x\.cmd$/); assert.equal(b.calls[0].opts.windowsHide, true);
  assert.deepEqual([b.calls[0].opts.env.CH_UPDATE_STATUS, b.calls[0].opts.env.CH_UPDATE_LOG, b.calls[0].opts.env.CH_UPDATE_SRC_DIR, b.calls[0].opts.env.CH_UPDATE_TAG], [statusFile, logFile, src, 'v1.2.0']);
  assert.match(fs.readFileSync(path.join(path.dirname(statusFile), 'update-x.cmd'), 'utf8'), /\.\\update\.bat pull relaunch >> "%CH_UPDATE_LOG%" 2>&1/);
});

test('Windows: a real update walks through its steps and ends with "open", a broken one with "fail"', { skip: !WIN && 'Windows only', timeout: 120000 }, async () => {
  const run = async (name, zip) => {
    const dir = path.join(tmp, `real ${name} & O’Brien`); const installDir = path.join(dir, 'App'); fs.mkdirSync(installDir, { recursive: true });
    fs.writeFileSync(path.join(installDir, 'standin.cmd'), '@echo off\r\necho old> "%~dp0..\\started.txt"\r\n'); const verifiedFile = path.join(dir, 'new.zip'); fs.writeFileSync(verifiedFile, zip);
    const statusFile = path.join(dir, 'u.status'); fs.writeFileSync(statusFile, 'close\n');
    launchReleaseApplyHelper({ platform: 'win32', dataDir: path.join(dir, 'data'), verifiedFile, installDir, launchPath: path.join(installDir, 'standin.cmd'), waitTimeoutSec: 5, statusFile });
    const started = await until(() => { try { return fs.readFileSync(path.join(dir, 'started.txt'), 'utf8').trim(); } catch { return ''; } });
    return [started, fs.readFileSync(statusFile, 'utf8').trim().split(/\s+/)];
  };
  assert.deepEqual(await run('good', makeZip({ 'App/standin.cmd': '@echo off\r\necho new> "%~dp0..\\started.txt"\r\n' })), ['new', ['close', 'unpack', 'place', 'open']]);
  assert.deepEqual(await run('bad', Buffer.from('not a zip')), ['old', ['close', 'unpack', 'fail']]);
});

test('update.bat writes a step only for the window', { skip: !WIN && 'Windows only' }, () => {
  const sub = /\r?\n(:step\r?\n[\s\S]+)$/.exec(fs.readFileSync(path.join(ROOT, 'update.bat'), 'utf8'))[1];
  const bat = path.join(tmp, 'step.bat'); fs.writeFileSync(bat, `@echo off\r\ncall :step packages\r\ncall :step build\r\nexit /b 0\r\n${sub}`);
  const status = path.join(tmp, 'a & b’s.status'); const go = (env) => spawnSync('cmd.exe', ['/d', '/c', '.\\step.bat'], { cwd: tmp, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true });
  assert.equal(go({ CH_UPDATE_STATUS: status }).status, 0); assert.deepEqual(fs.readFileSync(status, 'utf8').split(/\s+/).filter(Boolean), ['packages', 'build']);
  const none = go({ CH_UPDATE_STATUS: '' }); assert.equal(none.status, 0); assert.equal(none.stdout + none.stderr, '');
});

test('texts with a curly quote stay text in PowerShell: a folder called O’Brien can\'t end its own quotes', { skip: !WIN && 'Windows only' }, () => {
  const odd = ['O’Brien', '‘a’', "it's", '‚low‘ ‛x', '’; "ran"; ’', 'The update didn’t finish'];
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; @(${odd.map(psSingle).join(', ')}) | ForEach-Object { $_ }`, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true });
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), odd, r.stderr);
  for (const f of ['lib/apps.js', 'lib/desktoptools.js', 'lib/sandbox.js', 'lib/shellfix.js', 'server.js']) assert.doesNotMatch(read(f), /\.replace\(\/'\/g, "''"\)/, f);
});

test('the window\'s own program compiles with the PowerShell of Windows, in every language', { skip: !WIN && 'Windows only', timeout: 90000 }, () => {
  const texts = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/i18n/fr.json'), 'utf8')).strings;
  const info = updateWindowInfo({ version: '1.2.0', logFile: 'C:\\x’s\\u.log', t: (s, ...a) => (texts[s] || s).replace('{0}', a[0] ?? '') });
  const script = renderUpdateWindowPs1({ info, statusFile: 'C:\\x’s\\u.status', iconDir: 'C:\\x’s' });
  // Everything but the last line, which opens it; then whether the types are there and the call would fit.
  const at = script.lastIndexOf('[Update]::Show('); const file = path.join(tmp, 'win.ps1');
  fs.writeFileSync(file, `\uFEFF${script.slice(0, at)}function Show-It { $args.Count }\n"args: $([Update].GetMethod('Show').GetParameters().Count)"\n"form: $([Update].Assembly.GetType('Splash').BaseType.Name)"\n$call = { ${script.slice(at).trim()} }\n"call: $($call.Ast.EndBlock.Statements.Count)"\n`);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', windowsHide: true });
  assert.match(r.stdout, /args: 15\s+form: Form\s+call: 1/, r.stderr || r.stdout);
});

test('the window looks the same on every system: the setup\'s window on Windows, its twin page elsewhere', () => {
  const html = read('electron/update.html');
  assert.match(WINDOW_CS, /ClientSize = new Size\(S\(420\), S\(112\)\)/); assert.match(read('electron/updatewindow.js'), /width: 420, height: 112/);
  assert.match(WINDOW_CS, /S\(22\), S\(18\), S\(46\), S\(46\)/); assert.match(html, /img \{ position: absolute; left: 22px; top: 18px; width: 46px; height: 46px; \}/);
  assert.match(WINDOW_CS, /237, 37, 83\), S\(22\), S\(84\), S\(376\)[^;]*S\(6\)\)/); assert.match(html, /\.bar \{ position: absolute; left: 22px; right: 22px; top: 84px; height: 6px;/); assert.match(html, /background: #ed2553/);
  assert.match(read('scripts/installer/windows.mjs'), /\$\{WINDOW_CS\}/);
});
