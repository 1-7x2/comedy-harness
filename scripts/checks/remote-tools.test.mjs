// The tools in a project on another machine (SSH, WSL, a container): the same names, limits and answers as on this PC.
// The real server works over a stand-in for ssh that runs each script here in a POSIX shell (Git Bash on Windows), and
// the three kinds of remote folder share one set of file tools (lib/remotefiles.js). Also: the clipboard and the open
// windows on macOS and Linux (lib/desktoptools.js). Run: node --test scripts/checks/remote-tools.test.mjs. Not packaged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { REMOTE_TOOLS } from '../../lib/remote.js';
import { WSL_TOOLS, wslTools } from '../../lib/wsl.js';
import { DOCKER_TOOLS, dockerTools } from '../../lib/docker.js';
import { commandAnswer, commandTimeout } from '../../lib/remotefiles.js';
import { exitCodeOf } from '../../public/steer.js';
import { clipboardPrograms, listWindows } from '../../lib/desktoptools.js';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { startServer } from './fixtures/app-server.mjs';

const WIN = process.platform === 'win32'; const SH = WIN ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh'; const none = !fs.existsSync(SH) && 'no POSIX shell here';
const unix = (p) => (WIN ? `/${p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}` : p);
const app = await startServer('remote', { settings: { sshPersistent: false } }); after(() => app.stop());
const { srv, tmp, ctx, text } = app; const proj = path.join(tmp, 'far'); fs.mkdirSync(path.join(proj, 'sub'), { recursive: true }); const home = path.join(tmp, 'farhome'); fs.mkdirSync(home);
const fake = path.join(tmp, 'ssh.mjs'); process.env.COMEDY_SSH = fake;
fs.writeFileSync(fake, `import { spawn } from 'node:child_process';
const c = spawn(${JSON.stringify(SH)}, ['-c', process.argv.at(-1)], { stdio: 'inherit', windowsHide: true, env: { ...process.env, HOME: ${JSON.stringify(unix(home))}, XDG_DATA_HOME: '' } }); c.on('close', (code) => process.exit(code ?? 1));\n`);
const far = `ssh://t@host${unix(proj)}`; const at = (p, c) => { const f = path.join(proj, p); if (c !== undefined) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); } return f; };
const T = async (name, args, c = ctx()) => text(await srv.toolFor(name)(args, far, c));

test('SSH, WSL and containers offer the same tools', () => {
  for (const n of ['find_files', 'apply_patch', 'move_file', 'copy_file', 'delete_file', 'edit_document', 'read_database', 'multi_edit']) for (const [k, set] of [['ssh', REMOTE_TOOLS], ['wsl', WSL_TOOLS], ['docker', DOCKER_TOOLS]]) assert.ok(set.has(n), `${k}: ${n}`);
  assert.deepEqual([...WSL_TOOLS].sort(), [...REMOTE_TOOLS].sort()); assert.deepEqual([...DOCKER_TOOLS].sort(), [...REMOTE_TOOLS].sort());
});

test('files there: read, change in their own format, patch, move, copy, the Trash', { skip: none }, async () => {
  const c = ctx(); at('old.txt', Buffer.from('caf\xe9 one\r\n', 'latin1')); assert.match(await T('read_file', { path: 'old.txt' }, c), /café one/); await T('edit_file', { path: 'old.txt', old_string: 'one', new_string: 'two' }, c); assert.ok(fs.readFileSync(at('old.txt')).equals(Buffer.from('caf\xe9 two\r\n', 'latin1')));
  at("it's.txt", 'x\n'); await T('move_file', { path: "it's.txt", to: 'sub/' }, c); assert.ok(fs.existsSync(at("sub/it's.txt"))); await T('copy_file', { path: 'sub', to: 'sub2' }, c); assert.ok(fs.existsSync(at("sub2/it's.txt")));
  await assert.rejects(T('move_file', { path: 'old.txt', to: "sub2/it's.txt" }, c), /already there, and nothing is written over/); await assert.rejects(T('delete_file', { path: '.' }, c), /project's own folder/);
  const gone = await T('delete_file', { path: 'sub2' }, c); assert.match(gone, /in the Trash there/); assert.equal(fs.existsSync(at('sub2')), false); assert.ok(fs.readdirSync(home, { recursive: true }).some((n) => /it's\.txt$/.test(n)), 'not simply gone');
  await T('apply_patch', { patch: '*** Begin Patch\n*** Update File: old.txt\n*** Move to: new.txt\n@@\n-café two\n+café three\n*** Add File: b.txt\n+b\n*** End Patch' }, c); assert.ok(fs.readFileSync(at('new.txt')).equals(Buffer.from('caf\xe9 three\r\n', 'latin1'))); assert.equal(fs.readFileSync(at('b.txt'), 'utf8').trim(), 'b');
});

test('documents and databases there are read and changed as here', { skip: none }, async () => {
  at('t.xlsx', buildXlsx({ title: 'T', sheets: [{ name: 'One', columns: [{ name: 'City' }], rows: [['Oslo']] }] }).buffer); await T('edit_document', { path: 't.xlsx', changes: [{ find: 'Oslo', replace: 'Bergen' }] }); assert.match(await T('read_file', { path: 't.xlsx' }), /Bergen/);
  const db = new DatabaseSync(at('x.db')); db.exec("create table t(a); insert into t values ('far')"); db.close(); assert.match(await T('read_database', { path: 'x.db', sql: 'select a from t' }), /\| far \|/);
});

test('commands there: the folder, the time limit, the exit code in the same words, Stop', { skip: none }, async () => {
  at('sub/here.txt', 'x'); assert.match(await T('run_command', { command: 'ls', cwd: 'sub' }), /here\.txt/); const bad = await T('run_command', { command: 'echo no; exit 3' }); assert.match(bad, /\[exit code 3\]$/); assert.equal(Number(exitCodeOf(bad)), 3);
  assert.equal(commandTimeout({ timeout_seconds: 600 }), 600000); assert.equal(commandTimeout({}), 120000); assert.equal(Number(exitCodeOf(commandAnswer('in x', { code: 1, stdout: Buffer.from('out'), stderr: 'err' }))), 1);
  await assert.rejects(T('run_command', { command: 'sleep 20', timeout_seconds: 1 }), /longer than 1 s/); const stop = new AbortController(); setTimeout(() => stop.abort(), 700); const t0 = Date.now(); await T('run_command', { command: 'sleep 15' }, { ...ctx(), signal: stop.signal }).catch(() => {}); assert.ok(Date.now() - t0 < 12000, 'Stop reaches it');
});

test('finding there; a search by structure says that it was a text search', { skip: none }, async () => {
  at('src/code.js', 'function hello() { return 1; }\n'); assert.match(await T('find_files', { pattern: '*.js' }), /src\/code\.js/); const t = await T('search_files', { pattern: 'hello', mode: 'ast' }); assert.match(t, /^\(mode "ast".*only works in a folder on this computer: this was a plain text search\.\)\n/); assert.match(t, /code\.js:1:/); assert.doesNotMatch(await T('search_files', { pattern: 'hello' }), /mode "ast"/);
  const h = { run: async (s) => { const r = spawnSync(SH, ['-c', s]); return { code: r.status, stdout: r.stdout, stderr: String(r.stderr), cut: false }; }, observe() {}, freshness: () => 'fresh', markCreated() {} };
  for (const t2 of [wslTools({ distro: 'U', root: unix(proj) }, h), dockerTools({ container: 'c', root: unix(proj), workspaceFolder: unix(proj) }, h)]) assert.match(await t2.search_files({ pattern: 'hello', mode: 'ast' }), /plain text search/);
});

test('waiting there: for a command\'s output, and for a file', { skip: none }, async () => {
  assert.match(await T('monitor', { command: 'echo ready now', until: 'ready', timeout_seconds: 20 }), /^Matched after 1 check: "ready"/); at("sub/a b's.log", 'starting\n'); setTimeout(() => fs.appendFileSync(at("sub/a b's.log"), 'done here\n'), 1500);
  assert.match(await T('monitor', { path: "sub/a b's.log", until: '^done', timeout_seconds: 30, interval_seconds: 1 }), /^Matched after \d+ checks?: "done"/);
});

test('the clipboard on macOS and Linux: the program that fits comes first', () => {
  const first = (os, env) => clipboardPrograms(os, env).map((p) => [p.read[0], p.write[0]].map((x) => x.split('/').pop()).join());
  assert.deepEqual(first('darwin', {}), ['pbpaste,pbcopy']); assert.deepEqual(first('linux', { WAYLAND_DISPLAY: 'wayland-0' }), ['wl-paste,wl-copy', 'xclip,xclip', 'xsel,xsel']); assert.deepEqual(first('linux', {}), ['xclip,xclip', 'xsel,xsel', 'wl-paste,wl-copy']);
});

test('the open windows on macOS and Linux come from the computer helper; its reason is passed on when it can\'t', async () => {
  const win = (o) => ({ title: 'A', process: 'app', pid: 1, visible: true, minimized: false, x: 0, y: 0, width: 800, height: 600, ...o }); const helper = async (cmd) => { assert.equal(cmd, 'windows'); return { windows: [win({}), win({ title: '', process: 'Notes' }), win({ width: 5 }), win({ visible: false }), win({ visible: false, minimized: true, title: 'Small' })] }; };
  assert.deepEqual((await listWindows({ helper, platform: 'linux' })).map((w) => `${w.process}:${w.title}`), ['app:A', 'Notes:', 'app:Small']);
  await assert.rejects(listWindows({ helper: async () => { throw new Error('The window list is not possible on Wayland.'); }, platform: 'linux' }), /Wayland/); await assert.rejects(listWindows({ platform: 'darwin' }), /not available here/);
});
