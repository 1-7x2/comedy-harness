// Folders on another computer, tried with a real SSH server and a real WSL for the first time (2026-12-28). Searches said "No
// matches" for *.{js,ts}, src/**/*.ts, \d+ and foo(; a command that ran into its time limit blocked every call after it (no Node.js
// on the other side) or went on there (with Node.js); and what the user typed for ask_secret never reached a computer without Node.js.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRemote, remoteTools } from '../../lib/remote.js';
import { wslTools } from '../../lib/wsl.js';
import { dockerTools } from '../../lib/docker.js';
import { createSshWorker } from '../../lib/sshworker.js';
import { forGrep } from '../../lib/searchfiles.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-far-')); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });
const proj = path.join(tmp, 'my project'); const put = (p, t) => { const f = path.join(proj, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
put('src/one.js', 'const a = 1;\n'); put('src/deep/two.ts', 'let a = 22;\nfoo(1)\n'); put('dist/three.js', 'var a = 3;\n'); put('notes.md', 'a = b\nlet\ta tab\n');
const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh'; const skip = !fs.existsSync(BASH) && 'no shell here';
const unixOf = (p) => (process.platform === 'win32' ? `/${p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}` : p);
// grep: a stand-in for one without -P (Mac, BSD, Alpine)
const h = (oldGrep = false) => ({ clip: (x) => x, planEdit: () => ({}), observe() {}, freshness: () => 'fresh', markCreated() {}, run: async (s) => { const r = spawnSync(BASH, ['-c', oldGrep ? `grep() { case "$1" in -qP) return 2;; esac; command grep "$@"; }; ${s}` : s], { env: { ...process.env, HOME: unixOf(tmp) } }); return { code: r.status, stdout: r.stdout, stderr: String(r.stderr), cut: false }; } });
const files = (text) => [...new Set(text.split('\n').map((l) => /^(.+?):\d+:/.exec(l)?.[1]).filter(Boolean))].sort();

test('a search on another computer finds what the same search finds here', { skip }, async () => {
  for (const old of [false, true]) {
    const root = unixOf(proj); const all = { wsl: wslTools({ distro: 'U', root }, h(old)), docker: dockerTools({ container: 'c', root, workspaceFolder: root }, h(old)), ssh: remoteTools(parseRemote(`ssh://t@host${root}`), h(old)), home: wslTools({ distro: 'U', root: '/~/my project' }, h(old)) };
    for (const [k, t] of Object.entries(all)) {
      const s = async (a) => files(await t.search_files(a)); const say = `${k}${old ? ', an old grep' : ''}`;
      assert.deepEqual(await s({ pattern: 'a = ', glob: '*.{js,ts}' }), ['dist/three.js', 'src/deep/two.ts', 'src/one.js'], say);
      assert.deepEqual(await s({ pattern: 'a = ', glob: 'src/**/*.ts' }), ['src/deep/two.ts'], say);
      assert.deepEqual(await s({ pattern: 'a = ', glob: 'src/*.{js,ts}' }), ['src/one.js'], say);
      assert.deepEqual(await s({ pattern: 'a = ', glob: 'src/**' }), ['src/deep/two.ts', 'src/one.js'], say);
      assert.deepEqual(await s({ pattern: 'a = ', glob: '!dist/**, !*.md' }), ['src/deep/two.ts', 'src/one.js'], say);
      assert.deepEqual(await s({ pattern: '\\d{2};' }), ['src/deep/two.ts'], say);
      assert.deepEqual(await s({ pattern: '[\\w]+\\(\\d\\)' }), ['src/deep/two.ts'], say);
      assert.deepEqual(await s({ pattern: '(?:let|var)\\s+?a =' }), ['dist/three.js', 'src/deep/two.ts'], say);
      assert.deepEqual(await s({ pattern: 'let\\ta' }), ['notes.md'], say);
      assert.deepEqual(await s({ pattern: 'foo(' }), ['src/deep/two.ts'], `${say}: not a regular expression, as it is written`);
      assert.match(await t.search_files({ pattern: 'nothing-like-this' }), /^No matches/, say);
    }
  }
  assert.equal(forGrep('[\\w.-]+@[^\\s]+'), '[[:alnum:]_.-]+@[^[:space:]]+'); assert.equal(forGrep('x{2,3}.*?f() {'), 'x{2,3}.*f() \\{'); assert.equal(forGrep('\\bsrc\\/a\\.b\\b'), '\\bsrc/a\\.b\\b');
});

// ssh as a stand-in: what it is told to run over there runs here.
const fake = path.join(tmp, 'ssh.mjs'); fs.writeFileSync(fake, `import { spawn } from 'node:child_process'; const c = spawn(${JSON.stringify(BASH)}, ['-c', process.argv.at(-1)], { stdio: 'inherit', windowsHide: true }); c.on('exit', (x) => process.exit(x ?? 1)); process.on('SIGTERM', () => { c.kill(); process.exit(0); });\n`);
const far = parseRemote(`ssh://t@host${unixOf(proj)}`);

test('without Node.js on the other side: a command that takes too long blocks nothing, and two go at the same time', { skip, timeout: 60000 }, async () => {
  const w = createSshWorker(far, { ssh: fake, workerMode: 'sh' }); await w.ready;
  try {
    assert.equal(w.runtime, 'sh'); assert.equal(String((await w.execScript('echo "$COMEDY_KEY"; pwd', { envVars: { COMEDY_KEY: "it's $1" } })).stdout).split('\n')[0], "it's $1", 'what was typed for ask_secret arrives');
    const slow = w.execScript('sleep 20', { timeout: 1500 }); const missed = assert.rejects(slow, (e) => /timed out/.test(e.message) && !e.transport);
    await assert.rejects(w.execScript('echo hi'), (e) => e.transport === true, 'the second one gets an ssh of its own instead of waiting');
    await missed; assert.equal(w.alive, false, 'the connection that still waits for it is given up: the next call starts a new one');
  } finally { w.close(); }
});

test('with Node.js on the other side: what a stopped command had started ends, too', { skip: skip || (process.platform === 'win32' && 'needs a Linux or a Mac'), timeout: 60000 }, async () => {
  const w = createSshWorker(far, { ssh: fake, workerMode: 'node' }); await w.ready; const mark = path.join(tmp, 'pid');
  try {
    await assert.rejects(w.execScript(`sleep 57 & echo $! > '${mark}'; wait; echo never`, { timeout: 1500 }), /[Tt]imed out/);
    const pid = Number(fs.readFileSync(mark, 'utf8')); const alive = () => { try { process.kill(pid, 0); return !/^\S+ \(.*\) Z/.test(fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8') : ''); } catch { return false; } };
    for (let i = 0; i < 50 && alive(); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(alive(), false); assert.equal((await w.execScript('echo after')).stdout.toString().trim(), 'after');
  } finally { w.close(); }
});
