// The app on a Mac and on Linux: the Mac's keys, menu and window buttons, each system's own words and paths, start at
// login, the folder window, opening apps by name, and pictures and the text in them. Stand-ins for the system's programs
// on every computer; the real ones where this runs on a Mac or on Linux (GitHub runs it on both).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMac, mainKey, heldKeys, keyName, keyCaps, macKeys } from '../../public/keys.js';
import { LANGS, usePack, t, tr, useMacKeys } from '../../public/i18n.js';
import { osWords, systemOf, hasWsl, joinIn } from '../../public/os.js';
import { forVision } from '../../public/topng.js';
import { messagePath, noteTopic } from '../../public/notes.js';
import { studioCard } from '../../public/studio.js';
import { macMenu } from '../../electron/macmenu.js';
import { autostartFile, autostartText, setAutostart } from '../../lib/autostart.js';
import { pickCommands, pickFolderUnix } from '../../lib/folderpick.js';
import { openApp, matchStartApp } from '../../lib/apps.js';
import { ALIASES, macApps, linuxApps, readDesktop, execWords, openUnixApp } from '../../lib/appsunix.js';
import { headerOf, turned, decodeOnUnix, NO_PICTURES, canReadText, inOrder, tesseractLines, readOnUnix, NO_READER } from '../../lib/vision/unix.js';
import { decodePng } from '../../lib/vision/image.js';
import { encodePng } from '../../lib/media/png.js';
import { vaultInfo } from '../../lib/obsidian.js';

process.env.COMEDY_NO_OCR_HELPER = '1'; // (the one that stays running would keep this file from ending)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const strings = (c) => JSON.parse(read(`public/i18n/${c}.json`)).strings;
const PICS = path.join(ROOT, 'scripts/checks/fixtures/pictures');
const tmp = (tc) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-unix-')); tc.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 })); return d; };
const key = (k, mods = '', code = '') => ({ key: k, code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m') });

test('69: Cmd does on a Mac what Ctrl does elsewhere, and is drawn as ⌘', () => {
  assert.equal(isMac({ platform: 'MacIntel' }), true); assert.equal(isMac({ userAgentData: { platform: 'macOS' } }), true); for (const p of ['Win32', 'Linux x86_64', '']) assert.equal(isMac({ platform: p }), false, p);
  assert.equal(keyName(key('n', 'm'), true), 'ctrl+n'); assert.equal(keyName(key('n', 'c'), true), 'meta+n', 'the Mac\'s Control key is another one');
  assert.equal(keyName(key('n', 'c'), false), 'ctrl+n'); assert.equal(keyName(key('n', 'm'), false), 'meta+n');
  assert.equal(keyName(key('¸', 'as', 'KeyZ'), true), 'alt+shift+z', 'Option writes another letter'); assert.equal(keyName(key(' ', 'c'), false), 'ctrl+space');
  assert.equal(heldKeys(key('Shift', 'ms'), true), 'ctrl+shift'); assert.equal(mainKey(key('x', 'm'), true), true);
  assert.deepEqual(keyCaps('ctrl+shift+f', true), ['⌘', '⇧', 'F']); assert.deepEqual(keyCaps('ctrl+shift+f', false), ['Ctrl', 'Shift', 'F']);
  assert.deepEqual(keyCaps('ctrl++', true), ['⌘', '+']); assert.deepEqual(keyCaps('alt+arrowleft', false), ['Alt', '←']); assert.deepEqual(keyCaps('', true), []);
});

test('69: Ctrl works on a Mac as well, except where the Mac uses it to move in a text', () => {
  const src = /function keyAction\(e\) \{[\s\S]*?\n\}/.exec(read('public/app.js'))[0]; const keys = { newChat: 'ctrl+n', findInPage: 'ctrl+f', off: '' };
  const on = (mac, box, e) => new Function('keyName', 'keysNow', 'MAC', 'e', `${src}\nreturn keyAction(e);`)((x, m = mac) => keyName(x, m), () => keys, mac, { ...e, target: { closest: () => box } });
  for (const box of [true, false]) { assert.equal(on(true, box, key('n', 'm')), 'newChat'); assert.equal(on(true, box, key('f', 'c')), 'findInPage'); assert.equal(on(false, box, key('n', 'c')), 'newChat'); assert.equal(on(false, box, key('n', 'm')), ''); }
  assert.equal(on(true, false, key('n', 'c')), 'newChat'); assert.equal(on(true, true, key('n', 'c')), '', 'one line down'); assert.equal(on(true, false, key('x', 'c')), '');
});

test('a key has one name in a language: the key caps and the texts of the app say the same word', () => {
  assert.deepEqual(keyCaps('ctrl+shift+enter', false, 'de'), ['Strg', 'Umschalt', 'Enter']); assert.deepEqual(keyCaps('ctrl+shift+enter', false, 'fr'), ['Ctrl', 'Maj', 'Entrée']); assert.deepEqual(keyCaps('ctrl+shift+enter', false, 'es'), ['Ctrl', 'Shift', 'Enter']);
  assert.deepEqual(keyCaps('ctrl+space', false, 'zh-CN'), ['Ctrl', '空格']); assert.deepEqual(keyCaps('ctrl+shift+f', true, 'de'), ['⌘', '⇧', 'F'], 'a Mac keeps its signs');
  // German tooltips said "Strg+N" from the catalog and "Ctrl+N" once the shortcuts were loaded.
  const named = { ctrl: /(?<![\p{L}])Ctrl(?=\+)/u, shift: /(?<![\p{L}])Shift(?=\+)/u, enter: /(?<![\p{L}])Enter(?=[).])/u, escape: /(?<![\p{L}])Esc(?=\))/u, home: /(?<=\+)Home/, end: /(?<=\+)End/ };
  const en = read('scripts/i18n/en.txt').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')); let seen = 0;
  for (const { code } of LANGS) { if (code === 'en') continue; const own = strings(code);
    for (const [, text] of en) for (const [key, re] of Object.entries(named)) { const x = own[text]; if (!x || !re.test(text)) continue; seen++; const cap = keyCaps(key, false, code)[0]; if (key === 'home' && code === 'es') assert.ok(x.includes('Inicio')); assert.ok(x.includes(cap), `${code}: “${x}” should name the key ${cap}`); } }
  assert.ok(seen > 200, `${seen} places`);
  assert.deepEqual(['Fokusmodus (Alt+Umschalt+F)', 'Valider (Ctrl+Entrée)', 'Strg+Umschalt+I', 'Mode (Alt+Maj+F)', 'Ctrl+Alt+T'].map(macKeys), ['Fokusmodus (⌥⇧F)', 'Valider (⌘↩)', '⇧⌘I', 'Mode (⌥⇧F)', 'Ctrl+Alt+T']);
});

test('69: every text that names a key names the Mac\'s key there, in every language', () => {
  assert.deepEqual(['Reload (Ctrl+R)', 'Search chats · Ctrl K', 'Redo (Ctrl+Y)', 'Jump (Ctrl+Home)', 'Strg+Ende', 'Steer (Ctrl+Enter)', 'Tools (Ctrl+Shift+I)', 'Press Ctrl+Alt+T', 'Control'].map(macKeys),
    ['Reload (⌘R)', 'Search chats · ⌘K', 'Redo (⇧⌘Z)', 'Jump (⌘↑)', '⌘↓', 'Steer (⌘↩)', 'Tools (⇧⌘I)', 'Press Ctrl+Alt+T', 'Control']);
  const named = read('scripts/i18n/en.txt').split('\n').map((l) => l.split('\t')[1] || '').filter((x) => /Ctrl/.test(x) && !/Ctrl\+Alt/.test(x)); assert.ok(named.length > 12);
  try {
    useMacKeys(); assert.equal(t('Reload (Ctrl+R)'), 'Reload (⌘R)', 'English too');
    for (const { code } of LANGS) {
      usePack(code, code === 'en' ? undefined : strings(code));
      for (const x of named) { assert.doesNotMatch(tr(x), /Ctrl|Strg/, `${code}: ${tr(x)}`); assert.match(tr(x), /⌘/, `${code}: ${x}`); }
    }
  } finally { useMacKeys(false); usePack('en'); }
  assert.equal(t('Reload (Ctrl+R)'), 'Reload (Ctrl+R)');
});

test('69: a Mac has its menu bar (⌘C and ⌘V need it) and only its own window buttons', () => {
  let opened = 0; const menu = macMenu({ T: (x, ...a) => `<${x.replace('{0}', a[0])}>`, openSettings: () => { opened++; } }); const items = menu.flatMap((m) => m.submenu);
  for (const r of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'quit', 'hide', 'minimize', 'close', 'togglefullscreen']) assert.ok(items.some((x) => x.role === r), r);
  for (const x of items) assert.ok(x.type === 'separator' || /^<.+>$/.test(x.label), 'every label is translated');
  items.find((x) => x.accelerator === 'Command+,').click(); assert.equal(opened, 1); assert.ok(!macMenu().flatMap((m) => m.submenu).some((x) => x.click), 'before the app is ready there is nothing to open');
  for (const { code } of LANGS) if (code !== 'en') for (const x of macMenu().flatMap((m) => [m, ...m.submenu]).filter((m) => m.label && m.label !== 'Comedy Harness')) assert.ok(strings(code)[x.label.replace('Comedy Harness', '{0}')], `${code}: ${x.label}`);
  const main = read('electron/main.js'); assert.match(main, /setApplicationMenu\(MAC \? Menu\.buildFromTemplate\(macMenu\(\)\) : null\)/); assert.match(main, /trafficLightPosition/);
  assert.match(read('public/app.js'), /if \(!ctl \|\| MAC \|\|/, 'the page draws none there'); assert.match(read('public/style.css'), /html\.desktop\.mac #app\.side-collapsed #topbar \{ padding-left/);
  for (const f of ['public/app.js', 'public/browserpane.js']) assert.doesNotMatch(read(f), /if \(e\.ctrlKey|[^!]e\.ctrlKey && !e\.shiftKey && \[/, `${f}: a shortcut asks mainKey()`);
  assert.match(read('electron/desktop.js'), /app\.on\('activate', showMain\)/, 'the Dock icon shows a hidden window');
});

test('70, 71: paths and words of the system the app runs on', () => {
  assert.equal(joinIn('C:\\app\\', 'src/pages/', 'win32'), 'C:\\app\\src\\pages'); assert.equal(joinIn('/Users/ada/app', 'src/pages/', 'darwin'), '/Users/ada/app/src/pages'); assert.equal(joinIn('/home/ada/app/', 'a b/', 'linux'), '/home/ada/app/a b');
  assert.equal(joinIn('ssh://box/srv/app', 'src/', 'win32'), 'ssh://box/srv/app/src', 'another computer'); assert.equal(joinIn('/home/ada/app', 'odd\\name', 'linux'), '/home/ada/app/odd\\name');
  assert.deepEqual(['win32', 'darwin', 'linux', 'freebsd'].map((p) => osWords(p).files), ['File Explorer', 'Finder', 'Files', 'Files']);
  assert.deepEqual(['C:\\a', '\\\\nas\\x', '/Users/a', '/home/a'].map(systemOf), ['win32', 'win32', 'darwin', 'linux']); assert.equal(hasWsl('darwin'), false);
  assert.match(studioCard({ kind: 'project-folder', name: 'x', path: '/Users/ada/x' }), />Open in Finder</); assert.match(studioCard({ kind: 'project-folder', name: 'x', path: 'C:\\x' }), />Open in File Explorer</);
  const app = read('public/app.js'); const env = read('public/envpane.js'); assert.doesNotMatch(app + env, /placeholder="C:/); assert.match(app, /attachFolder\(joinIn\(s\.workspace, mval, state\.info\.platform\)\)/);
  assert.match(env, /hasWsl\(ctx\.platform\) \|\| d\.type === 'wsl'/, 'WSL is offered on Windows only');
});

test('72: start at login on Linux writes the file the desktops read, and takes only its own away', (tc) => {
  const home = tmp(tc); const env = {}; const file = autostartFile(env, home);
  assert.equal(file, path.join(home, '.config', 'autostart', 'comedy-harness.desktop')); assert.equal(autostartFile({ XDG_CONFIG_HOME: home }, 'x'), path.join(home, 'autostart', 'comedy-harness.desktop'));
  const opts = { exec: '/opt/Comedy Harness/comedy-harness', args: ['--hidden-start'], env, home };
  assert.equal(setAutostart(false, opts), false); assert.equal(setAutostart(true, opts), true); assert.equal(setAutostart(true, opts), false, 'already right');
  const d = readDesktop(fs.readFileSync(file, 'utf8')); assert.deepEqual(d.exec, ['/opt/Comedy Harness/comedy-harness', '--hidden-start']); assert.equal(d.hidden, false);
  assert.equal(setAutostart(true, { ...opts, env: { APPIMAGE: '/home/ada/Comedy.AppImage' } }), true); assert.match(fs.readFileSync(file, 'utf8'), /Exec="\/home\/ada\/Comedy\.AppImage" "--hidden-start"/);
  assert.equal(setAutostart(false, opts), true); assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, '[Desktop Entry]\nExec=mine\n'); assert.equal(setAutostart(false, opts), false); assert.ok(fs.existsSync(file), 'one you wrote yourself stays');
  for (const odd of ['/a b/$x`y"z\\w', '/100% real/%u']) assert.deepEqual(readDesktop(autostartText({ exec: odd })).exec, [odd], odd);
  assert.match(read('lib/setup/uninstall.js'), /'autostart', 'comedy-harness\.desktop'/, 'the uninstaller takes it away');
});

test('73: the folder window in the browser version', async (tc) => {
  const dir = tmp(tc); const title = 'Pick "a" $(folder)'; const on = { DISPLAY: ':0' };
  const [[cmd, args]] = pickCommands({ title, start: dir, platform: 'darwin' }); assert.equal(cmd, '/usr/bin/osascript'); assert.deepEqual(args.slice(-2), [title, dir]);
  assert.ok(!args.slice(0, -2).join('\n').includes('Pick'), 'the title is an argument, not part of the script');
  assert.deepEqual(pickCommands({ title, platform: 'linux', env: on }).map(([c]) => c), ['zenity', 'kdialog']); assert.deepEqual(pickCommands({ title, platform: 'linux', env: { WAYLAND_DISPLAY: 'w', XDG_CURRENT_DESKTOP: 'KDE' } }).map(([c]) => c), ['kdialog', 'zenity']);
  assert.deepEqual(pickCommands({ title, platform: 'linux', env: {} }), [], 'no screen');
  let tried = []; const pick = (answers, start = dir) => pickFolderUnix({ title, start, platform: 'linux', env: on, exec: async (c, a) => { tried.push([c, a]); return { missing: false, code: 0, out: '', err: '', ...answers.shift() }; } });
  assert.deepEqual(await pick([{ out: '/home/ada/My Notes\n' }]), { path: '/home/ada/My Notes' }); assert.ok(tried[0][1].includes(`--filename=${dir.replace(/\/*$/, '/')}`)); tried = [];
  assert.deepEqual(await pick([{ missing: true }, { out: '/srv/x/\n' }]), { path: '/srv/x' }); assert.deepEqual(tried.map(([c]) => c), ['zenity', 'kdialog']);
  assert.deepEqual(await pick([{ code: 1 }], path.join(dir, 'gone')), { cancelled: true });
  const mac = (r) => pickFolderUnix({ title, start: '', platform: 'darwin', exec: async () => ({ missing: false, code: 1, out: '', err: r }) }); assert.deepEqual(await mac('execution error: User canceled. (-128)'), { cancelled: true }); await assert.rejects(mac('execution error: not allowed (-1743)'), /-1743/);
  await assert.rejects(pick([{ missing: true }, { missing: true }]), /zenity or kdialog/); await assert.rejects(pick([{ code: 1, err: 'cannot open display: :0' }]), /cannot open display/);
});

test('74: a vault\'s path in a message, as each system writes it', () => {
  assert.deepEqual(['save it in my vault at C:\\Notes', 'in my vault at /Users/ada/My Notes', 'my vault is ~/Notes.', 'vault "/home/ada/Notes" please', '(/Volumes/Disk/Notes)'].map(messagePath), ['C:\\Notes', '/Users/ada/My Notes', '~/Notes', '/home/ada/Notes', '/Volumes/Disk/Notes']);
  for (const no of ['use 1/2 cup and/or milk', 'a note on /r/sourdough', '/note plan', 'and ~5 minutes']) assert.equal(messagePath(no), '', no);
  assert.equal(noteTopic('Make a note about /r/sourdough tips'), 'r sourdough tips');
  const home = os.homedir(); assert.equal(vaultInfo('~').path, path.resolve(home)); assert.equal(vaultInfo('~/nothing-here-42').path, path.join(home, 'nothing-here-42'));
});

const put = (dir, name, text = '') => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
test('77: the apps of a Mac, and opening one', async (tc) => {
  const dir = tmp(tc); for (const a of ['Apps/Discord.app/Contents/Info.plist', 'Apps/Visual Studio Code.app/x', 'Apps/Utilities/Terminal.app/x', 'Apps/.hidden/No.app/x', 'Core/CoreServices/Finder.app/x']) put(dir, a);
  const where = { roots: [path.join(dir, 'Apps'), path.join(dir, 'Core', 'CoreServices')] }; assert.deepEqual(macApps(where).map((a) => a.Name).sort(), ['Discord', 'Finder', 'Terminal', 'Visual Studio Code']);
  const ran = []; const io = { exec: async (c, a) => { ran.push([path.basename(c), ...a]); return { code: 0, out: says, err: '' }; } }; let says = ''; const go = (name, o = {}) => openApp(name, { platform: 'darwin', where, io, ...o });
  assert.match((await go('my discord app')).text, /^Opened Discord/); assert.deepEqual(ran.pop(), ['open', path.join(dir, 'Apps', 'Discord.app')]);
  await go('vs code', { ifRunning: 'new' }); assert.deepEqual(ran.pop(), ['open', '-n', path.join(dir, 'Apps', 'Visual Studio Code.app')]); await go('file explorer'); assert.match(ran.pop()[1], /Finder\.app$/);
  await go('Discord', { ifRunning: 'restart' }); assert.equal(ran.at(-2)[0], 'osascript'); assert.equal(ran.at(-2).at(-1), 'Discord'); assert.equal(ran.at(-1)[0], 'open');
  says = 'open'; await assert.rejects(go('Discord', { ifRunning: 'restart' }), /did not close: it may be asking about unsaved work/); assert.equal(ran.at(-1)[0], 'osascript', 'not opened twice');
  await assert.rejects(openApp('Discrod', { platform: 'darwin', where, io: { exec: async () => ({ code: 1, err: 'Unable to find application' }) } }), /No app called "Discrod" was found here \(close names: Discord/);
});

test('77: the apps of a Linux PC, and opening one', async (tc) => {
  const dir = tmp(tc); const entry = (name, v) => put(dir, `${name}.desktop`, `#x\n[Desktop Entry]\nType=Application\n${v}\n\n[Desktop Action new]\nName=New window\nExec=wrong\n`);
  entry('home/.local/share/applications/org.gnome.Nautilus', 'Name=Files\nName[de]=Dateien\nExec=nautilus --new-window %U'); entry('usr/applications/org.gnome.Nautilus', 'Name=Old files\nExec=old');
  entry('usr/applications/discord', 'Name=Discord\nExec="/opt/My Discord/Discord" --x=%%1 %f'); entry('usr/applications/hid', 'Name=Hidden\nNoDisplay=true\nExec=h'); entry('usr/applications/htop', 'Name=Htop\nTerminal=true\nExec=htop');
  // (XDG_DATA_DIRS is a list with ":" between, so a Windows path can't be in it: there the second folder is the first one's.)
  const win = process.platform === 'win32'; if (win) for (const f of ['discord', 'hid', 'htop']) fs.copyFileSync(path.join(dir, 'usr/applications', `${f}.desktop`), path.join(dir, 'home/.local/share/applications', `${f}.desktop`));
  const where = { home: path.join(dir, 'home'), env: { XDG_DATA_DIRS: win ? '/nothing' : path.join(dir, 'usr') } }; const apps = linuxApps(where);
  for (const n of ['Dateien', 'Discord', 'Files', 'Htop']) assert.ok(apps.some((a) => a.Name === n), n); for (const n of ['Hidden', 'Old files', 'New window']) assert.ok(!apps.some((a) => a.Name === n), n);
  assert.deepEqual(execWords('a "b c" %U d%%e'), ['a', 'b c', 'd%e']); assert.equal(matchStartApp('file explorer', apps, ALIASES.linux).AppID, 'org.gnome.Nautilus'); assert.equal(matchStartApp('dateien', apps, ALIASES.linux).title, 'Files');
  const ran = []; const io = { start: async (c, a) => { if (c === 'nope') throw new Error('ENOENT'); ran.push([c, ...a]); } }; const go = (name, o = {}) => openApp(name, { platform: 'linux', where, io, ...o });
  assert.match((await go('discord')).text, /^Opened Discord\. If it was open already/); assert.deepEqual(ran.pop(), ['/opt/My Discord/Discord', '--x=%1']);
  await go('files'); assert.deepEqual(ran.pop(), ['nautilus', '--new-window']); await go('htop'); assert.deepEqual(ran.pop(), ['x-terminal-emulator', '-e', 'htop']);
  await assert.rejects(go('discord', { ifRunning: 'restart' }), /can't close an app by name on Linux/); await assert.rejects(go('nope'), /No app called "nope" was found here/);
  assert.equal((await openUnixApp({ name: 'gimp', app: null, platform: 'linux', io })).started, true, 'a program that has no menu entry');
});

// ---- pictures
const half = fs.readFileSync(path.join(PICS, 'half.jpg')); // 60 x 30, the left half red and the right half blue
function withTurn(n) { // the same photo with an EXIF orientation
  const exif = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, n, 0, 0, 0, 0, 0, 0, 0]); const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), exif]);
  const head = Buffer.alloc(4); head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(body.length + 2, 2); return Buffer.concat([half.subarray(0, 2), head, body, half.subarray(2)]);
}
const isRed = ({ w, data }, x, y) => data[(y * w + x) * 4] > 180 && data[(y * w + x) * 4 + 2] < 90;
const WANT = { 1: [60, 30, 5, 15], 3: [60, 30, 55, 15], 6: [30, 60, 15, 5], 8: [30, 60, 15, 55] }; // size, and a place that is red

test('76: a photo\'s size and which way up it is', () => {
  assert.deepEqual(headerOf(half), { w: 60, h: 30, turn: 1 }); for (const n of [3, 6, 8]) assert.deepEqual(headerOf(withTurn(n)), { w: 60, h: 30, turn: n });
  assert.equal(headerOf(Buffer.from('not a picture at all, really')), null); assert.equal(headerOf(half.subarray(0, 40)), null);
  const webp = Buffer.alloc(40); webp.write('RIFF', 0); webp.write('WEBPVP8X', 8); webp.writeUIntLE(99, 24, 3); webp.writeUIntLE(49, 27, 3); assert.deepEqual(headerOf(webp), { w: 100, h: 50, turn: 1 });
  assert.deepEqual(headerOf(Buffer.from('GIF89a\x07\x00\x05\x00xx', 'latin1')), { w: 7, h: 5, turn: 1 });
  const img = { w: 60, h: 30, data: new Uint8ClampedArray(60 * 30 * 4) }; for (let y = 0; y < 30; y++) for (let x = 0; x < 60; x++) img.data.set(x < 30 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 60 + x) * 4);
  for (const [n, [w, h, x, y]] of Object.entries(WANT)) { const out = turned(img, Number(n)); assert.deepEqual([out.w, out.h, isRed(out, x, y), isRed(out, w - 1 - x, h - 1 - y)], [w, h, true, false], `EXIF ${n}`); }
  for (const n of [2, 4, 5, 7]) { const twice = turned(turned(img, n), n); assert.equal(twice.w, 60); assert.equal(Buffer.compare(Buffer.from(twice.data), Buffer.from(img.data)), 0, `mirrored twice is as before (${n})`); }
});

const flat = (w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data.set(i % w < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4); return encodePng({ width: w, height: h, data }); };
test('76: the system\'s own programs open JPEG and WebP, one after the other until one can', async () => {
  const tried = [];
  const exec = (can) => async (cmd, args) => { tried.push([path.basename(cmd), ...args]); if (path.basename(cmd) !== can) return { missing: true, code: 1, out: '', err: '' }; fs.writeFileSync(String(args.at(-1)).replace('PNG32:', ''), flat(60, 30)); return { code: 0, out: '', err: '' }; };
  const open = async (buf, can, platform, max = 2400) => { tried.length = 0; return (await decodeOnUnix([{ buf, format: 'jpeg' }], max, { platform, exec: exec(can), chromium: null }))[0]; };
  const mac = await open(withTurn(6), 'sips', 'darwin'); assert.deepEqual([mac.ok, mac.origW, mac.origH, mac.img.w, mac.img.h, isRed(mac.img, 15, 5)], [true, 30, 60, 30, 60, true]); assert.ok(!tried[0].includes('-Z'), 'a small picture is not made bigger');
  const less = await open(half, 'sips', 'darwin', 40); assert.equal(tried[0][tried[0].indexOf('-Z') + 1], '40'); assert.deepEqual([less.origW, less.img.w, less.img.h], [60, 40, 20]);
  const lin = await open(withTurn(3), 'ffmpeg', 'linux'); assert.deepEqual(tried.map((x) => x[0]), ['magick', 'convert', 'gdk-pixbuf-thumbnailer', 'ffmpeg']); assert.equal(isRed(lin.img, 55, 15), true);
  assert.equal(isRed((await open(withTurn(3), 'magick', 'linux')).img, 5, 15), true, 'ImageMagick has turned it already'); assert.deepEqual(await open(half, 'nothing', 'linux'), { ok: false, error: NO_PICTURES });
  const app = await decodeOnUnix([{ buf: half, format: 'jpeg' }], 2400, { platform: 'linux', exec: exec('nothing'), chromium: async (b, f, m) => ({ ok: true, f, m }) }); assert.deepEqual(app, [{ ok: true, f: 'jpeg', m: 2400 }], 'the desktop app asks its own Chromium first');
});

test('76: the real programs of this Mac or Linux PC', { skip: process.platform === 'win32' && 'Windows opens pictures itself' }, async (tc) => {
  const got = await decodeOnUnix([1, 3, 6, 8].map((n) => ({ buf: n === 1 ? half : withTurn(n), format: 'jpeg' })), 2400);
  if (process.platform !== 'darwin' && got[0].error === NO_PICTURES) { tc.diagnostic('no ImageMagick, GTK or ffmpeg here'); return; }
  got.forEach((r, i) => { const n = [1, 3, 6, 8][i]; const [w, h, x, y] = WANT[n]; assert.ok(r.ok, r.error); assert.deepEqual([r.origW, r.origH, r.img.w, r.img.h, isRed(r.img, x, y), isRed(r.img, w - 1 - x, h - 1 - y)], [w, h, w, h, true, false], `EXIF ${n}`); });
  const small = (await decodeOnUnix([{ buf: half, format: 'jpeg' }], 30))[0]; assert.deepEqual([small.origW, small.img.w, small.img.h], [60, 30, 15]);
});

test('76: the page turns an attached picture into a PNG first, except on Windows', async () => {
  const p = [{ name: 'a.jpg', mime: 'image/jpeg', data: 'AAAA', extra: 1 }]; const same = [{ name: 'a.jpg', mime: 'image/jpeg', data: 'AAAA' }];
  assert.deepEqual(await forVision(p, 'win32'), same); assert.deepEqual(await forVision(p, 'linux'), same, 'a picture nobody can open goes as it came'); assert.deepEqual(await forVision(undefined, 'darwin'), []);
  assert.doesNotMatch(read('public/app.js'), /images: pics\(/, 'each one is waited for');
});

// ---- text in pictures
test('75: lines in reading order, and Tesseract\'s words as lines', async () => {
  const l = (text, x, y, w = 50, h = 10) => ({ t: text, x, y, w, h }); const r = inOrder([l('right', 100, 2), l('left', 0, 0), l('below', 0, 14), l('later', 0, 60)]);
  assert.equal(r.text, 'left\nright\nbelow\n\nlater'); assert.equal(r.layout, 'horizontal'); assert.equal(inOrder([]).text, '');
  assert.equal(inOrder([l('左の', 0, 0, 10, 40), l('右の', 60, 0, 10, 40)]).text.replace(/\n+/, '|'), '右の|左の', 'upright text: from the right');
  const row = (...c) => c.join('\t'); const tsv = ['level\t…', row(5, 1, 1, 1, 1, 1, 10, 5, 40, 12, 96, 'Garden'), row(5, 1, 1, 1, 1, 2, 55, 4, 30, 13, 91, 'plan'), row(5, 1, 1, 1, 2, 1, 10, 30, 12, 12, 88, '東'),
    row(5, 1, 1, 1, 2, 2, 24, 30, 12, 12, 88, '京'), row(5, 1, 2, 1, 1, 1, 0, 90, 3, 3, 12, '~|'), row(4, 1, 2, 1, 1, 0, 0, 90, 3, 3, -1, '')].join('\n');
  assert.deepEqual(tesseractLines(tsv), [{ t: 'Garden plan', x: 10, y: 4, w: 75, h: 13 }, { t: '東京', x: 10, y: 30, w: 26, h: 12 }]);
  const asked = []; const exec = async (c, a, o) => { asked.push(a); if (a[0] !== '--list-langs') assert.equal(o.env.OMP_THREAD_LIMIT, '1', 'several copies, one thread each'); return a[0] === '--list-langs' ? { code: 0, out: 'List of available languages in "/x" (4):\ndeu\neng\nosd\nchi_sim\n', err: '' } : { code: 0, out: tsv, err: '' }; };
  const got = await readOnUnix('', [{ id: 'a', path: '/x/a.png', w: 1, h: 1 }], { platform: 'linux', exec }); assert.match(got.get('a').text, /^Garden plan\n+東京$/); assert.ok(asked[1].includes('eng+deu+chi_sim'), 'the languages that are installed, English first');
  const none = async () => ({ missing: true, code: 1, out: '', err: '' }); assert.equal(await canReadText({ platform: 'linux', exec: none }), false); await assert.rejects(readOnUnix('', [{ id: 'a' }], { platform: 'linux', exec: none }), { message: NO_READER });
  for (const { code } of LANGS) if (code !== 'en') for (const x of [NO_READER, NO_PICTURES]) assert.ok(strings(code)[x], `${code}: ${x.slice(0, 40)}`);
});

test('75: Apple\'s answer, and what is said when it fails', async (tc) => {
  const dir = tmp(tc); const batch = [{ id: 'a', path: '/x.png', w: 100, h: 50 }, { id: 'b', path: '/y.png', w: 1, h: 1 }];
  const exec = async (c, a) => { assert.equal(a[1], 'JavaScript'); assert.deepEqual(JSON.parse(fs.readFileSync(a[3], 'utf8')), batch); return { code: 0, out: JSON.stringify([{ id: 'a', lines: [{ t: 'Hi', x: 1, y: 2, w: 3, h: 4 }] }, { id: 'b', error: 'broken' }]), err: '' }; };
  const got = await readOnUnix(dir, batch, { platform: 'darwin', exec }); assert.deepEqual([got.get('a').text, got.get('a').success, got.get('b').success, got.get('b').error], ['Hi', true, false, 'broken']);
  await assert.rejects(readOnUnix(dir, batch, { platform: 'darwin', exec: async () => ({ code: 1, out: '', err: 'execution error: nope' }) }), /macOS could not read the text: execution error/);
});

test('75: this computer really reads a picture', { timeout: 180000 }, async (tc) => {
  if (!(await canReadText())) { tc.diagnostic('no Tesseract here'); return; }
  const { readImageText } = await import('../../lib/vision/index.js'); const [r] = await readImageText([{ name: 'words.png', path: path.join(PICS, 'words.png') }]);
  assert.ok(r.ok, r.error); assert.match(r.text, /Garden plan/); assert.match(r.text, /18[:.]30/);
  const line = r.lines.find((l) => /Garden/.test(l.text)); const { w, h } = decodePng(fs.readFileSync(path.join(PICS, 'words.png')));
  assert.ok(line.x >= 5 && line.x < 60 && line.y >= 0 && line.y < 45 && line.x + line.w <= w && line.y + line.h <= h, JSON.stringify(line)); assert.ok(r.lines.find((l) => /18/.test(l.text)).y > line.y);
});

test('78: a Mac\'s notification has Open and Dismiss', () => {
  const src = read('electron/desktop.js'); assert.match(src, /'darwin'\) Object\.assign\(opts, \{ actions: \[\{ type: 'button', text: T\('Open'\) \}\], closeButtonText: T\('Dismiss'\) \}\)/);
  assert.match(src, /n\.on\('click', openIt\); n\.on\('action', openIt\)/);
});
