// The one line that installs Comedy Harness (install.ps1 on Windows, install.sh on macOS and Linux), run the way the README
// says it, against a stand-in for GitHub's releases: it finds the newest setup, checks it, and keeps nothing that is not
// what the release says. COMEDY_INSTALL_OPEN=0: the setup itself is never opened here.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)); const WIN = process.platform === 'win32';
const box = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-install-')); test.after(() => fs.rmSync(box, { recursive: true, force: true }));
const sh = !WIN ? 'sh' : spawnSync('where.exe', ['sh.exe'], { encoding: 'utf8', windowsHide: true }).stdout?.split(/\r?\n/)[0] || '';

// A release: its files by the name GitHub gives them (spaces as dots), and the list of checksums with the real names.
const bytes = Buffer.from('a pretend setup '.repeat(4000)); const sum = crypto.createHash('sha256').update(bytes).digest('hex');
const NAMES = ['Comedy Harness Setup 9.9.9.exe', 'Comedy Harness-9.9.9-win32-x64.zip', 'Comedy Harness-9.9.9-arm64.dmg', 'Comedy Harness-9.9.9-x64.dmg', 'comedy-harness-9.9.9-linux-x64.tar.gz', 'comedy-harness_9.9.9_amd64.deb'];
async function release({ names = NAMES, tampered = false } = {}) {
  const asked = [];
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(q.url.slice(1)); asked.push(name);
    if (name === 'SHA256SUMS') return r.end(names.map((n) => `${sum}  ${n}\n`).join(''));
    if (name === 'install.ps1' || name === 'install.sh') return r.end(fs.readFileSync(path.join(ROOT, name)));
    if (!names.some((n) => n.replace(/ /g, '.') === name)) { r.writeHead(404); return r.end(); }
    r.end(tampered ? Buffer.concat([bytes, Buffer.from('!')]) : bytes);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); return { at: `http://127.0.0.1:${server.address().port}`, asked, close: () => server.close() };
}
// Runs a command with a temp folder of its own, and says what it wrote and what it left there.
const run = (exe, args, env) => new Promise((done) => {
  const temp = fs.mkdtempSync(path.join(box, 't-')); const c = spawn(exe, args, { env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp, COMEDY_INSTALL_OPEN: '0', ...env }, windowsHide: true }); let text = '';
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { text += d; }); c.on('close', (code) => done({ code, text, left: fs.readdirSync(temp, { recursive: true }).map(String) }));
});
const ps = (at, env) => run('powershell.exe', ['-NoProfile', '-Command', `irm ${at}/install.ps1 | iex`], { COMEDY_INSTALL_FROM: at, ...env });
const unix = (at, env) => run(sh, ['-c', `curl -fsSL ${at}/install.sh | sh`], { COMEDY_INSTALL_FROM: at, COMEDY_INSTALL_OS: 'Linux', COMEDY_INSTALL_ARCH: 'x86_64', ...env });

test('Windows: the line in the README downloads the newest setup, checks it and keeps it', { skip: !WIN && 'PowerShell on Windows' }, async () => {
  const r = await release(); try {
    const w = await ps(r.at); assert.match(w.text, /Downloading Comedy Harness 9\.9\.9/); assert.match(w.text, /Downloaded and checked: .*Comedy Harness Setup 9\.9\.9\.exe/);
    assert.deepEqual(r.asked, ['install.ps1', 'SHA256SUMS', 'Comedy.Harness.Setup.9.9.9.exe']);
    assert.equal(w.left.filter((f) => /Comedy Harness Setup 9\.9\.9\.exe$/.test(f)).length, 1);
  } finally { r.close(); }
});
test('Windows: a setup that is not what the release says is deleted, and it says why', { skip: !WIN && 'PowerShell on Windows' }, async () => {
  const bad = await release({ tampered: true }); const none = await release({ names: NAMES.slice(2) }); try {
    const w = await ps(bad.at); assert.match(w.text, /Comedy Harness was not installed: the download is damaged/); assert.match(w.text, /releases\/latest/); assert.deepEqual(w.left, [], 'nothing is left of it');
    assert.match((await ps(none.at)).text, /was not installed: the newest release has no setup for Windows/);
  } finally { bad.close(); none.close(); }
});
test('macOS and Linux: the line in the README downloads the right file for the PC and checks it', { skip: !sh && 'no sh here' }, async () => {
  const r = await release(); try {
    const l = await unix(r.at); assert.equal(l.code, 0, l.text); assert.match(l.text, /Downloading Comedy Harness 9\.9\.9…/); assert.match(l.text, /Downloaded and checked: comedy-harness-9\.9\.9-linux-x64\.tar\.gz/); assert.deepEqual(l.left, [], 'its folder is gone when it ends');
    const m = await unix(r.at, { COMEDY_INSTALL_OS: 'Darwin', COMEDY_INSTALL_ARCH: 'arm64' }); assert.equal(m.code, 0, m.text); assert.match(m.text, /Downloaded and checked: Comedy Harness-9\.9\.9-arm64\.dmg/);
    assert.ok(r.asked.includes('Comedy.Harness-9.9.9-arm64.dmg') && !r.asked.some((n) => /exe|zip|deb/.test(n)), r.asked.join(', '));
  } finally { r.close(); }
});
test('macOS and Linux: it stops with a reason when something is wrong', { skip: !sh && 'no sh here' }, async () => {
  const bad = await release({ tampered: true }); const none = await release({ names: NAMES.slice(0, 2) }); const gone = await release(); try {
    const t = await unix(bad.at); assert.equal(t.code, 1); assert.match(t.text, /was not installed: the download is damaged/); assert.deepEqual(t.left, []);
    const n = await unix(none.at); assert.equal(n.code, 1); assert.match(n.text, /the newest release has no setup for Linux/);
    const a = await unix(gone.at, { COMEDY_INSTALL_ARCH: 'riscv64' }); assert.equal(a.code, 1); assert.match(a.text, /no version for this processor yet \(riscv64\)/);
    const o = await unix(gone.at, { COMEDY_INSTALL_FROM: 'http://127.0.0.1:9' }); assert.equal(o.code, 1); assert.match(o.text, /GitHub could not be reached/);
    const w = await unix(gone.at, { COMEDY_INSTALL_OS: 'MINGW64_NT-10.0' }); assert.equal(w.code, 1); assert.match(w.text, /run this in PowerShell instead/);
  } finally { bad.close(); none.close(); gone.close(); }
});
test('every README and install guide has both lines, and the files they name are in the repository', () => {
  const codes = fs.readdirSync(path.join(ROOT, 'docs')).filter((d) => fs.existsSync(path.join(ROOT, 'docs', d, 'install.md'))); assert.equal(codes.length, 10);
  for (const f of codes.flatMap((c) => [c === 'en' ? 'README.md' : `README.${c}.md`, `docs/${c}/install.md`])) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(text.includes('irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex'), f); assert.ok(text.includes('curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh'), f);
    assert.doesNotMatch(text, /git clone https:\/\/github\.com\/1-7x2|^node server\.js$|^npm run app$/m, `${f} has the old way`);
  }
  // PowerShell reads a script without a mark in the PC's own alphabet: only plain letters in it.
  assert.match(fs.readFileSync(path.join(ROOT, 'install.ps1'), 'latin1'), /^[\x09\x0a\x0d\x20-\x7e]*$/);
});
// The names since 1.0.51: comedy-harness-<version>-<system>-<processor>.<type>. The ones above are of older releases, and the
// two commands take both: they are read from main, where they can be newer than the newest release for a while.
const NEW = ['windows-x64.exe', 'windows-x64.zip', 'macos-arm64.dmg', 'macos-arm64.zip', 'macos-x64.dmg', 'macos-x64.zip', 'linux-x64.deb', 'linux-x64.tar.gz', 'linux-x64.zip'].map((n) => `comedy-harness-9.9.9-${n}`);
test('Windows: the line in the README finds the setup by its new name too', { skip: !WIN && 'PowerShell on Windows' }, async () => {
  const r = await release({ names: NEW }); try {
    const w = await ps(r.at); assert.match(w.text, /Downloading Comedy Harness 9\.9\.9/); assert.match(w.text, /Downloaded and checked: .*comedy-harness-9\.9\.9-windows-x64\.exe/); assert.deepEqual(r.asked, ['install.ps1', 'SHA256SUMS', 'comedy-harness-9.9.9-windows-x64.exe']);
  } finally { r.close(); }
});
test('macOS and Linux: the line in the README finds the setup by its new name too', { skip: !sh && 'no sh here' }, async () => {
  const r = await release({ names: NEW }); try {
    for (const [env, file] of [[{}, 'linux-x64.tar.gz'], [{ COMEDY_INSTALL_OS: 'Darwin', COMEDY_INSTALL_ARCH: 'arm64' }, 'macos-arm64.dmg'], [{ COMEDY_INSTALL_OS: 'Darwin', COMEDY_INSTALL_ARCH: 'x86_64' }, 'macos-x64.dmg']]) {
      const l = await unix(r.at, env); assert.equal(l.code, 0, l.text); assert.match(l.text, /Downloading Comedy Harness 9\.9\.9…/); assert.ok(l.text.includes(`Downloaded and checked: comedy-harness-9.9.9-${file}`), l.text);
    }
  } finally { r.close(); }
});
