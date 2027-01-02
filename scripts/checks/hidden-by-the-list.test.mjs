// Bugs, most of them on macOS and Linux, that a list of checks "known to fail on GitHub's machines" had been hiding: each of them was
// let by "for reasons outside the code", and in these it was the code. Found on 2026-12-27 by reading every reason; the list is gone.
// Where a bug needs another system, its part is given that system's answers here. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-hidden-'))); const kept = [process.env.TEMP, process.env.TMP, process.env.TMPDIR]; fs.mkdirSync(path.join(tmp, 't'));
process.env.TEMP = process.env.TMP = process.env.TMPDIR = path.join(tmp, 't'); // (a helper's copy goes into the temporary folder: not into the user's)
after(async () => { ['TEMP', 'TMP', 'TMPDIR'].forEach((k, i) => { if (kept[i] === undefined) delete process.env[k]; else process.env[k] = kept[i]; }); const { closeRenderHost } = await import('../../lib/media/renderhost.js'); await closeRenderHost?.(); try { fs.unlinkSync(path.join(tmp, 'link')); } catch { try { fs.rmdirSync(path.join(tmp, 'link')); } catch { /* not made */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const { astSandboxProblem, unixSystemDirs, UNIX_PROGRAM_DIRS } = await import('../../public/shellast.js'); const { astGrepPath, isSystemSg } = await import('../../lib/repomap.js'); const { createCodeRunner } = await import('../../lib/coderun.js');
const real = path.join(tmp, 'real'); const link = path.join(tmp, 'link'); fs.mkdirSync(real); fs.symlinkSync(real, link, 'junction');

test('1. Linux: its own program "sg" is not taken for ast-grep', () => {
  for (const f of ['/usr/bin/sg', '/bin/sg', '/run/wrappers/bin/sg']) assert.equal(isSystemSg(f, 'linux'), true, f);
  for (const f of ['/home/ada/.cargo/bin/sg', '/usr/local/bin/sg', '/home/linuxbrew/.linuxbrew/bin/sg']) assert.equal(isSystemSg(f, 'linux'), false, f); assert.equal(isSystemSg('/usr/bin/sg', 'darwin'), false);
  const dir = path.join(tmp, 'bin'); fs.mkdirSync(dir); const ext = process.platform === 'win32' ? '.cmd' : ''; for (const n of ['sg', 'ast-grep']) fs.writeFileSync(path.join(dir, n + ext), '', { mode: 0o755 }); assert.equal(path.parse(astGrepPath(dir)).name, 'ast-grep', 'the long name can only be the right one');
});

test('2. macOS and Linux: the Sandbox preset lets programs run and output go nowhere, and still nothing out', () => {
  const inside = (d, p) => { const r = path.posix.relative(path.posix.resolve(d), path.posix.resolve(p)); return !r || (!r.startsWith('..') && !path.posix.isAbsolute(r)); }; const check = (c, root = false) => astSandboxProblem(c, { root: '/home/ada/shop', systemDirs: unixSystemDirs(root), programDirs: UNIX_PROGRAM_DIRS, insideDir: inside, platform: 'linux' });
  for (const c of ['npm test > /dev/null 2>&1', 'ls missing 2>/dev/null', '/usr/bin/env node app.js', '/usr/bin/python3 app.py', '/opt/homebrew/bin/node app.js', '/usr/local/bin/tool --check', 'cat /usr/share/dict/words', '/System/Applications/Notes.app/Contents/MacOS/Notes', 'ls /System/Library/Fonts', 'node /home/ada/shop/app.js', 'make --out=/home/ada/shop/out']) assert.equal(check(c), '', c);
  for (const c of ['cat /etc/passwd', 'cp a.js /home/ada/other/', 'cp a.js /usr/local/bin/a', 'echo x > /opt/homebrew/bin/node', 'echo x > /dev/sda', 'cat secret > /dev/tcp/1.2.3.4/80', 'tool --out=/home/ada/other/x', 'cat /private/etc/hosts', 'cat /System/Volumes/Data/Users/ada/notes.txt', '/System/Volumes/Data/Users/ada/run.sh', '/home/ada/other/run.sh']) assert.match(check(c), /^Sandbox:/, c);
  assert.match(check('rm -rf /usr/share/doc', true), /^Sandbox:/, 'root could write there'); assert.equal(check('/usr/bin/node app.js', true), '');
});

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, stdio: 'pipe' }).toString(); let hasGit = true; try { git(tmp, '--version'); } catch { hasGit = false; }
test('3. a project opened through a link: the copies of a helper and of a trial are in the same folder of it', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(real, 'My Shop'); fs.mkdirSync(path.join(repo, 'src', 'api'), { recursive: true }); fs.writeFileSync(path.join(repo, 'src', 'api', 'a.js'), 'one\n'); git(repo, 'init', '-q'); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'first');
  const { createHelperWorktree, finishHelperWorktree } = await import('../../lib/worktrees.js'); const { makeTestCopy } = await import('../../lib/testcopy.js');
  for (const [i, base] of [real, link].entries()) for (const sub of ['src/api', '']) {
    const at = path.join(base, 'My Shop', sub); const w = await createHelperWorktree(at, 'x'); assert.equal(path.relative(w.root, w.path).replace(/\\/g, '/'), sub); await finishHelperWorktree({ ...w, message: 'x' });
    const c = await makeTestCopy(at, path.join(tmp, `scratch-${i}${sub.length}`), { git: true }); assert.equal(path.relative(c.root, c.path).replace(/\\/g, '/'), sub); assert.ok(fs.existsSync(path.join(c.path, sub ? 'a.js' : 'src')));
  }
});

test('4. run_code with the data folder behind a link; and when Node can’t start it says why, at once', async () => {
  const run = async (hostDir) => { const r = createCodeRunner({ nodeBin: () => process.execPath, hostDir }); try { return await r.run('k', 'return 6 * 7', { onCall: async () => '' }); } finally { r.stop?.('k'); r.stopAll?.(); } };
  assert.equal((await run(path.join(link, 'coderun'))).value, '42');
  const was = process.env.NODE_OPTIONS; process.env.NODE_OPTIONS = '--no-such-switch'; const began = Date.now(); try { await assert.rejects(run(path.join(real, 'coderun')), /the code runner did not start: .*--no-such-switch/); } finally { if (was === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = was; } assert.ok(Date.now() - began < 10000, 'not after 15 seconds of waiting');
});

// Seen on GitHub's Mac on 2026-12-28: the program was gone before its reason had arrived, and the reason was left out.
test('4a. run_code says why Node can’t start, also when the reason arrives after the end', async () => {
  const gone = (last) => () => { const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), kill() {}, send() {}, connected: false }); setTimeout(() => { child.emit('exit', 9); setTimeout(() => { child.stderr.emit('data', 'node: error: no memory left\n'); if (last) child.emit('close', 9); }, 60); }, 5); return child; };
  for (const last of [true, false]) { const r = createCodeRunner({ nodeBin: () => process.execPath, hostDir: path.join(real, 'coderun'), spawnImpl: gone(last) }); const began = Date.now(); await assert.rejects(r.run('k', 'return 1', { onCall: async () => '' }), /the code runner did not start: node: error: no memory left/); assert.ok(Date.now() - began < 5000); r.stopAll?.(); }
});

test('5. a browser without AAC (Chrome on Linux): an MP4 has its sound all the same', { timeout: 120000 }, async (t) => {
  const { mediaBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const rate = 44100; const left = Float32Array.from({ length: rate / 2 }, (_, i) => Math.sin((i / rate) * 440 * 2 * Math.PI) / 2); const draw = 'function draw(ctx, t, info) { ctx.fillStyle = "#223"; ctx.fillRect(0, 0, info.width, info.height); }';
  const noAac = 'const can = AudioEncoder.isConfigSupported.bind(AudioEncoder); AudioEncoder.isConfigSupported = async (c) => (/^mp4a/.test(c.codec) ? { supported: false, config: c } : can(c));\n';
  const r = await renderVideo({ mode: 'canvas', code: noAac + draw, width: 160, height: 96, fps: 10, duration: 0.5, format: 'mp4', audio: { left, right: left, sampleRate: rate } });
  assert.equal(r.audioCodec, 'opus'); if (r.ext === 'mp4') { const s = r.bytes.toString('latin1'); assert.ok(s.includes('dOps') && s.includes('Opus'), 'the sound is in the file'); } assert.ok(!r.warnings.some((w) => /silent/.test(w)), String(r.warnings));
});

test('6. Linux: an old "images" beside "Images" goes into it', async (t) => {
  const root = path.join(tmp, 'two'); fs.mkdirSync(root); if (process.platform === 'win32') { try { execFileSync('fsutil', ['file', 'setCaseSensitiveInfo', root, 'enable'], { stdio: 'pipe', windowsHide: true }); } catch { /* not on this PC */ } }
  fs.mkdirSync(path.join(root, 'x')); if (fs.existsSync(path.join(root, 'X'))) { t.skip('"images" and "Images" are one folder here'); return; } fs.rmdirSync(path.join(root, 'x'));
  const { tidyWorkFolders } = await import('../../lib/workfolders.js'); fs.writeFileSync(path.join(root, 'icon.png'), 'loose'); fs.mkdirSync(path.join(root, 'images')); fs.writeFileSync(path.join(root, 'images', 'cat.png'), 'cat'); fs.writeFileSync(path.join(root, 'images', 'icon.png'), 'the other icon');
  const moved = await tidyWorkFolders(root); assert.ok(moved.every((m) => !m.error), JSON.stringify(moved)); assert.deepEqual(fs.readdirSync(root), ['Images']); assert.deepEqual(fs.readdirSync(path.join(root, 'Images')).sort(), ['cat.png', 'icon (2).png', 'icon.png']);
});

// A font file with nothing in it but its names (and an empty table of outlines)
function fontFile(family, style, { outlines = 'glyf', collection = false } = {}) {
  const words = [[1, family], [2, style], [4, style === 'Regular' ? family : `${family} ${style}`]].map(([id, s]) => [id, Buffer.from(s, 'utf16le').swap16()]); const recs = Buffer.alloc(6 + words.length * 12); recs.writeUInt16BE(words.length, 2); recs.writeUInt16BE(recs.length, 4); let off = 0;
  words.forEach(([id, b], i) => { [3, 1, 0x409, id, b.length, off].forEach((v, k) => recs.writeUInt16BE(v, 6 + i * 12 + k * 2)); off += b.length; }); const name = Buffer.concat([recs, ...words.map(([, b]) => b)]);
  const base = collection ? 16 : 0; const head = Buffer.alloc(base + 12 + 32); if (collection) { head.write('ttcf', 0, 'latin1'); head.writeUInt32BE(1, 8); head.writeUInt32BE(base, 12); } head.writeUInt32BE(0x00010000, base); head.writeUInt16BE(2, base + 4); [[outlines, 0], ['name', name.length]].forEach(([tag, len], i) => { const r = base + 12 + i * 16; head.write(tag, r, 'latin1'); head.writeUInt32BE(head.length, r + 8); head.writeUInt32BE(len, r + 12); }); return Buffer.concat([head, name]);
}
test('7. macOS and Linux: 3D text finds the installed fonts, and one like it for a font only Windows has', async () => {
  const { unixFonts, fontNames, closestFont } = await import('../../lib/media/unixfonts.js'); const { findFont } = await import('../../lib/media/renderhost.js'); const dir = path.join(tmp, 'fonts'); fs.mkdirSync(path.join(dir, 'truetype', 'dejavu'), { recursive: true }); const put = (rel, ...a) => { const f = path.join(dir, rel); fs.writeFileSync(f, fontFile(...a)); return f; };
  const bold = put('truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVu Sans', 'Bold'); const plain = put('truetype/dejavu/DejaVuSans.ttf', 'DejaVu Sans', 'Regular'); const mono = put('truetype/mono.TTF', 'Liberation Mono', 'Regular'); const menlo = put('Menlo.ttc', 'Menlo', 'Regular', { collection: true }); put('emoji.ttf', 'Noto Color Emoji', 'Regular', { outlines: 'CBDT' }); fs.writeFileSync(path.join(dir, 'broken.ttf'), 'no font');
  assert.deepEqual(fontNames(plain), ['dejavu sans', 'dejavu sans regular']); const fonts = unixFonts({ dirs: [dir, path.join(tmp, 'not-there')] }); assert.equal(fonts.get('menlo'), menlo); assert.ok(!fonts.has('noto color emoji'), 'it has no outlines');
  const find = (n, m = fonts) => findFont(n, m, 'linux'); assert.equal(find('DejaVu Sans Bold').file, bold); assert.equal(find('dejavu sans').file, plain); assert.equal(find('DejaVuSans.ttf').file, plain);
  assert.equal(find('Segoe UI Black').file, bold, 'the font of the guide in skills/3d-craft'); assert.equal(find('Segoe UI').file, plain); assert.equal(find('seguibl.ttf').file, bold); assert.equal(find('Consolas').file, menlo); assert.equal(closestFont('Consolas', new Map([['liberation mono', mono]])), mono);
  assert.match(find('No Such Font 12345').error, /"No Such Font 12345" is not installed.*DejaVu Sans, DejaVu Sans Bold/); assert.match(find('Malgun Gothic').error, /not installed/, 'no Korean letters in these'); assert.match(findFont('No Such Font 12345', new Map(), 'win32').error, /is not installed/);
  if (process.platform !== 'win32') { const here = unixFonts(); if (here.size) assert.ok(find('Segoe UI Black', here).file, `${here.size} names, none like it`); }
});

const moving = (seconds) => ({ mode: 'canvas', code: 'function draw(ctx, t, info) { ctx.fillStyle = "#223"; ctx.fillRect(0, 0, info.width, info.height); ctx.fillStyle = "hsl(" + t * 120 + " 80% 50%)"; ctx.fillRect(t * 40, 10, 60, 60); }', width: 160, height: 96, fps: 10, duration: seconds, format: 'mp4' });
// A virtual Mac (all of GitHub's are) can't take this check with macOS's own encoder: when the graphics part stops in the middle of a
// video, that encoder waits for good for the computer the Mac runs on (AppleVideoToolboxParavirtualization, a driver only virtual Macs
// have), and no program there gets a video from it any more, not even after it was ended by force. In about one of three runs, every
// later check with a video failed because of that.
// The app is asked the same there, with the browser's own encoder.
const virtualMac = process.platform === 'darwin' && execFileSync('/usr/sbin/sysctl', ['-n', 'kern.hv_vmm_present'], { encoding: 'utf8' }).trim() === '1';
const OWN = "const canHere = VideoEncoder.isConfigSupported.bind(VideoEncoder); VideoEncoder.isConfigSupported = async (c) => (c.hardwareAcceleration === 'prefer-hardware' ? { supported: false, config: c } : canHere(c));\n";
const stoppable = (seconds) => { const o = moving(seconds); return virtualMac ? { ...o, code: OWN + o.code } : o; };
test('8. the browser’s graphics part stops while a video is made: it is made again, never handed over empty', { timeout: 150000 }, async (t) => {
  const { mediaBrowser, renderBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const plain = await renderVideo(stoppable(4)); let stopped = 0; const stop = (times) => { stopped = 0; return { onProgress: ({ frame, phase }) => { if (phase === 'encode' && frame === 6 && stopped < times) { stopped++; renderBrowser().cdp.send('Browser.crashGpuProcess').catch(() => {}); } } }; };
  const whole = (r) => r.bytes.length > plain.bytes.length * 0.8; const about = (r) => `${r.bytes.length} bytes, left alone ${plain.bytes.length}`;
  const again = await renderVideo({ ...stoppable(4), ...stop(1) }); assert.ok(whole(again), about(again)); assert.deepEqual(again.warnings, plain.warnings);
  // Twice in a row it may not work out (on a PC that draws without its graphics card it does), but it is never an empty one without a word.
  const twice = await renderVideo({ ...stoppable(4), ...stop(2) }).catch((e) => e); if (twice instanceof Error) assert.match(twice.message, /graphics part of the browser stopped twice/); else assert.ok(whole(twice) || /stopped twice/.test(twice.warnings.join()), about(twice));
  assert.ok(whole(await renderVideo(stoppable(4))), 'the next one is fine'); t.diagnostic(`the second time: ${twice instanceof Error ? twice.message.slice(0, 60) : about(twice)}, stopped ${stopped} times`);
  // A scene that draws nothing is tried twice as well, and then it is the scene
  const blank = await renderVideo({ ...moving(1), code: 'function draw() {}' }); assert.match(blank.checks.join(), /came out empty/); assert.ok(!/stopped twice/.test(blank.warnings.join()));
});

// Seen on 2026-12-28 in 2 of 5 tries: when the graphics part stops while the encoder is only just starting, the browser uses other words for it.
test('8a. the encoder breaks off as it starts: that is the graphics part, too, and the video is tried again', { timeout: 60000 }, async (t) => {
  const { mediaBrowser, renderBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  await renderVideo(moving(1)); const first = renderBrowser();
  const breaks = "const Own = VideoEncoder; globalThis.VideoEncoder = class extends Own { constructor(o) { super(o); this.off = () => o.error(new DOMException('Encoder initialization error.', 'OperationError')); } encode(...a) { super.encode(...a); if (this.off) { setTimeout(this.off); this.off = null; } } flush() { return new Promise((r) => { setTimeout(r, 20); }).then(() => super.flush()); } };\n"; const o = stoppable(2);
  await assert.rejects(renderVideo({ ...o, code: breaks + o.code }), /stopped twice.*Encoder initialization error/); assert.notEqual(renderBrowser(), first, 'in a new browser');
  assert.ok((await renderVideo(moving(1))).bytes.length > 1500, 'the next one is fine');
});

test('8b. a system whose own encoder stops answering: the browser’s encoder makes the video', { timeout: 120000 }, async (t) => {
  const { mediaBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const deaf = "const can = VideoEncoder.isConfigSupported.bind(VideoEncoder); VideoEncoder.isConfigSupported = (c) => (c.hardwareAcceleration === 'prefer-hardware' ? new Promise(() => {}) : can(c));\n";
  for (const format of ['mp4', 'webm']) { const o = moving(1); const began = Date.now(); const r = await renderVideo({ ...o, code: deaf + o.code, format }); assert.ok(r.bytes.length > 1500, `${format}: ${r.bytes.length} bytes`); assert.deepEqual(r.checks, []); t.diagnostic(`${format}: ${r.ext}, ${r.videoCodec}, ${Date.now() - began} ms`); }
});

// What macOS's encoder does to a browser when it is stuck like that, seen on GitHub's Mac on 2026-12-28: AAC is there and never comes.
test('8d. in that state a video with sound is made, too, with the sound the browser makes itself', { timeout: 60000 }, async (t) => {
  const { mediaBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const deaf = "const can = VideoEncoder.isConfigSupported.bind(VideoEncoder); VideoEncoder.isConfigSupported = (c) => (c.hardwareAcceleration === 'prefer-hardware' ? new Promise(() => {}) : can(c)); const Sound = AudioEncoder; globalThis.AudioEncoder = class extends Sound { configure(c) { this.aac = /^mp4a/.test(c.codec); super.configure(c); } flush() { return this.aac ? new Promise(() => {}) : super.flush(); } };\n";
  const rate = 44100; const left = Float32Array.from({ length: rate }, (_, i) => Math.sin((i / rate) * 440 * 2 * Math.PI) / 2); const o = moving(1);
  const r = await renderVideo({ ...o, code: deaf + o.code, format: 'mp4', audio: { left, right: left, sampleRate: rate } }); assert.equal(r.audioCodec, 'opus'); assert.ok(r.bytes.length > 3000, `${r.bytes.length} bytes`); assert.ok(!r.warnings.some((w) => /silent/.test(w)), String(r.warnings));
});

// The end of a video had no limit of its own: 8d ran out of its minute there on GitHub's Mac (2027-01-02), and in the app it would have been an
// error after a minute, without the second try that every other step gets.
test('8e. the encoders never hand over the end of a video: it is made again in a new browser, long before a minute is over', { timeout: 60000 }, async (t) => {
  const { mediaBrowser, renderBrowser, renderVideo } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  await renderVideo(moving(1)); let hung = 0; const deaf = () => { const b = renderBrowser(); const send = b.cdp.send.bind(b.cdp); b.cdp.send = (m, p, ...a) => (m === 'Runtime.evaluate' && /CanvasFinish/.test(p?.expression) ? (hung++, new Promise(() => {})) : send(m, p, ...a)); return b; };
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms >= 20000 && (ms === 20000 || ms % 10000) ? 800 : ms, ...a); // (the app's 20 seconds for it, shorter here)
  try { const first = deaf(); const r = await renderVideo(moving(1)); assert.equal(hung, 1); assert.notEqual(renderBrowser(), first, 'in a new browser'); assert.ok(r.bytes.length > 1500, `${r.bytes.length} bytes`); assert.deepEqual(r.warnings, []); } finally { globalThis.setTimeout = real; }
});

test('8c. a browser that stops answering while a page is closed or opened: the job ends, and the next one is not held up', { timeout: 120000 }, async (t) => {
  const { mediaBrowser, renderBrowser, renderImage } = await import('../../lib/media/renderhost.js'); if (!mediaBrowser().ok) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const picture = () => renderImage({ html: '<b>tomato</b>', width: 120, height: 60 }); await picture();
  const deaf = (method) => { const { cdp } = renderBrowser(); const send = cdp.send.bind(cdp); cdp.send = (m, ...a) => (m === method ? new Promise(() => {}) : send(m, ...a)); return renderBrowser(); };
  const first = deaf('Target.disposeBrowserContext'); assert.ok((await picture()).bytes.length > 100, 'the picture was made, only closing its page hangs'); assert.notEqual(renderBrowser(), first, 'that browser is closed');
  assert.ok((await picture()).bytes.length > 100, 'the next one'); deaf('Target.createBrowserContext');
  await assert.rejects(picture(), /Opening a page timed out/); assert.ok((await picture()).bytes.length > 100, 'and the one after that');
});

test('9. a Mac: Cmd+A selects, so typing into a field replaces what was in it', async (t) => {
  const { press } = await import('../../lib/browserops.js'); const was = Object.getOwnPropertyDescriptor(process, 'platform'); const sent = async (key, platform) => { const got = []; Object.defineProperty(process, 'platform', { ...was, value: platform }); try { await press({ send: async (m, p) => { got.push(p); } }, { key }); } finally { Object.defineProperty(process, 'platform', was); } return got[0].commands; };
  assert.deepEqual(await sent('Meta+A', 'darwin'), ['selectAll']); assert.deepEqual(await sent('Meta+Shift+Z', 'darwin'), ['redo']); assert.equal(await sent('Control+A', 'darwin'), undefined); assert.equal(await sent('a', 'darwin'), undefined); assert.equal(await sent('Meta+A', 'win32'), undefined);
  // and for real, in this system's own browser
  const { findBrowser } = await import('../../lib/shot.js'); if (!findBrowser()) { t.diagnostic('no browser here'); return; } const { createCdpBrowser } = await import('../../lib/cdpbrowser.js'); const http = await import('node:http');
  const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<input id="q" value="what was there">'); }); await new Promise((r) => { site.listen(0, '127.0.0.1', r); }); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile-type'), launchTimeoutMs: 40000 });
  try { await engine.op('t', 'open', { url: `http://127.0.0.1:${site.address().port}/` }); await engine.op('t', 'type', { selector: '#q', text: 'tomato rice' }); assert.equal((await engine.op('t', 'evaluate', { js: "document.querySelector('#q').value" })).value, 'tomato rice'); } finally { await engine.destroy(); site.close(); }
});

test('10. Windows on another drive: Go and .NET are looked for in its own Program Files', { skip: process.platform !== 'win32' && 'Windows' }, async () => {
  const { programFiles } = await import('../../lib/toolhome.js'); const was = process.env.ProgramFiles; process.env.ProgramFiles = path.join(tmp, 'E', 'Program Files'); try { assert.equal(programFiles('Go', 'bin'), path.join(tmp, 'E', 'Program Files', 'Go', 'bin')); } finally { process.env.ProgramFiles = was; }
});
