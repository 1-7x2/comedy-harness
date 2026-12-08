// Tests for Step 38: full core-dump protection (lib/nodump.js + lib/nodump.c).
// Portable tests use stand-in compilers so they run on Windows too; the real compile, the child-process limit
// checks and the crash check run on Linux/macOS (the crash check only when COMEDY_CORE_TEST_DIR is set by CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findCompiler, buildNoDump, applyNoDump, noDumpStatus } from '../../lib/nodump.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-nodump-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const isWin = process.platform === 'win32';

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

function makeExecutable(file, text) {
  writeFile(file, text);
  if (!isWin) fs.chmodSync(file, 0o755);
  return file;
}

// A stand-in compiler: writes the file named after -o and appends every call to logPath.
// Windows uses a .cmd wrapper because a raw script is not executable there; buildNoDump/runTool handle .cmd.
function makeStandinCompiler(dir, name, logPath) {
  fs.mkdirSync(dir, { recursive: true });
  if (isWin) {
    const script = path.join(dir, 'standin-compiler.cjs');
    fs.writeFileSync(script, [
      "const fs = require('node:fs');",
      'const args = process.argv.slice(2);',
      `fs.appendFileSync(${JSON.stringify(logPath)}, args.join(' ') + '\\n');`,
      "const at = args.indexOf('-o');",
      "if (at >= 0 && args[at + 1]) fs.writeFileSync(args[at + 1], 'standin library');",
      'process.exit(0);',
      '',
    ].join('\r\n'));
    return makeExecutable(path.join(dir, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  }
  const script = [
    '#!/bin/sh',
    `echo "$@" >> ${JSON.stringify(logPath)}`,
    'out=""',
    'prev=""',
    'for a in "$@"; do',
    '  if [ "$prev" = "-o" ]; then out="$a"; fi',
    '  prev="$a"',
    'done',
    '[ -n "$out" ] && printf "standin library" > "$out"',
    'exit 0',
    '',
  ].join('\n');
  return makeExecutable(path.join(dir, name), script);
}

function runNode(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, windowsHide: true });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: -1, out, err: e.message }));
    child.on('close', (code, signal) => resolve({ code, signal, out, err }));
  });
}

function runShell(command, env = {}) {
  return new Promise((resolve) => {
    const child = spawn('/bin/sh', ['-c', command], { env: { ...process.env, ...env } });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: -1, out, err: e.message }));
    child.on('close', (code, signal) => resolve({ code, signal, out, err }));
  });
}

async function waitForNewFile(dir, before, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const fresh = fs.readdirSync(dir).filter((n) => !before.has(n));
    if (fresh.length) return path.join(dir, fresh[0]);
    await new Promise((r) => setTimeout(r, 100));
  }
  return '';
}

// ---------------------------------------------------------------- compiler discovery

test('findCompiler searches cc, gcc, clang on Linux and only uses /usr/bin/cc on macOS with the command line tools', async () => {
  const dir = path.join(tmp, 'compiler-path');
  fs.mkdirSync(dir, { recursive: true });
  makeExecutable(path.join(dir, 'gcc'), '');
  makeExecutable(path.join(dir, 'clang'), '');

  let r = await findCompiler({ platform: 'linux', env: { PATH: dir } });
  assert.equal(r.compiler, path.join(dir, 'gcc'));

  makeExecutable(path.join(dir, 'cc'), '');
  r = await findCompiler({ platform: 'linux', env: { PATH: dir } });
  assert.equal(r.compiler, path.join(dir, 'cc'));

  r = await findCompiler({ platform: 'win32', env: { PATH: dir } });
  assert.equal(r.compiler, null);

  // macOS without the command line tools: /usr/bin/cc must never be touched (it would pop up a dialog).
  let asked = [];
  r = await findCompiler({
    platform: 'darwin',
    env: {},
    exec: async (cmd, args) => { asked.push([cmd, ...args].join(' ')); return { code: 1, out: '', err: '' }; },
  });
  assert.equal(r.compiler, null);
  assert.match(r.reason, /Xcode command line tools are not installed/);
  assert.deepEqual(asked, ['/usr/bin/xcode-select -p']);

  // With them, /usr/bin/cc is the one compiler.
  asked = [];
  r = await findCompiler({
    platform: 'darwin',
    env: {},
    exec: async (cmd, args) => { asked.push([cmd, ...args].join(' ')); return { code: 0, out: '/Applications/Xcode.app/Contents/Developer\n', err: '' }; },
  });
  assert.equal(r.compiler, '/usr/bin/cc');
  assert.deepEqual(asked, ['/usr/bin/xcode-select -p']);
});

test('findCompiler never throws on a bad PATH or a failing xcode-select check', async () => {
  const r = await findCompiler({ platform: 'linux', env: {} });
  assert.equal(r.compiler, null);
  assert.match(r.reason, /No C compiler on this computer/);

  const r2 = await findCompiler({ platform: 'linux', env: { PATH: path.join(tmp, 'missing-dir') } });
  assert.equal(r2.compiler, null);

  const r3 = await findCompiler({ platform: 'darwin', env: {}, exec: () => { throw new Error('spawn failed'); } });
  assert.equal(r3.compiler, null);
  assert.match(r3.reason, /Xcode command line tools are not installed/);
});

// ---------------------------------------------------------------- build + apply with a stand-in compiler

test('buildNoDump compiles once per source hash and reuses the .node file', async () => {
  const compilerDir = path.join(tmp, 'cache-bin');
  const log = path.join(tmp, 'cache-calls.log');
  const compiler = makeStandinCompiler(compilerDir, 'cc', log);
  const outDir = path.join(tmp, 'cache-out');

  const first = await buildNoDump({ outDir, compiler, platform: 'linux' });
  assert.match(path.basename(first), /^comedy-nodump-[0-9a-f]{10}\.node$/);
  assert.ok(fs.existsSync(first));
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1);

  const second = await buildNoDump({ outDir, compiler, platform: 'linux' });
  assert.equal(second, first);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1);

  // macOS uses -dynamiclib, so it is a different hash and gets its own file.
  const mac = await buildNoDump({ outDir, compiler, platform: 'darwin' });
  assert.notEqual(mac, first);
  assert.match(path.basename(mac), /^comedy-nodump-[0-9a-f]{10}\.node$/);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 2);
});

test('applyNoDump builds the helper and hands it to dlopen', async () => {
  const dir = path.join(tmp, 'apply-bin');
  const log = path.join(tmp, 'apply-calls.log');
  makeStandinCompiler(dir, 'cc', log);
  const dataDir = path.join(tmp, 'apply-data');
  const loaded = [];
  const r = await applyNoDump({
    dataDir,
    platform: 'linux',
    env: { PATH: dir },
    dlopen: (mod, file) => { loaded.push(file); return mod.exports; },
  });
  assert.equal(r.applied, true);
  assert.equal(r.reason, '');
  assert.equal(loaded.length, 1);
  assert.equal(path.dirname(loaded[0]), path.join(dataDir, 'bin'));
  assert.match(path.basename(loaded[0]), /^comedy-nodump-[0-9a-f]{10}\.node$/);
  assert.equal(loaded[0], r.file);
});

test('applyNoDump reports plain-English reasons instead of throwing', async () => {
  assert.deepEqual(await applyNoDump({ platform: 'win32', dataDir: tmp }), { applied: false, reason: 'windows' });

  const missing = await applyNoDump({ platform: 'linux', env: { PATH: path.join(tmp, 'nothing-here') }, dataDir: path.join(tmp, 'no-compiler') });
  assert.equal(missing.applied, false);
  assert.match(missing.reason, /No C compiler on this computer/);

  const dir = path.join(tmp, 'broken-bin');
  const log = path.join(tmp, 'broken-calls.log');
  makeStandinCompiler(dir, 'cc', log);
  const failed = await applyNoDump({
    platform: 'linux',
    env: { PATH: dir },
    dataDir: path.join(tmp, 'broken-data'),
    dlopen: () => { throw new Error('dlopen said no'); },
  });
  assert.equal(failed.applied, false);
  assert.match(failed.reason, /Linux would not load it/);
});

test('applyNoDump turns a compiler error into its first error line', async () => {
  const dir = path.join(tmp, 'fail-bin');
  fs.mkdirSync(dir, { recursive: true });
  let compiler;
  if (isWin) {
    compiler = makeExecutable(path.join(dir, 'cc.cmd'), '@echo off\r\n>&2 echo "standin: cannot compile this"\r\nexit 1\r\n');
  } else {
    compiler = makeExecutable(path.join(dir, 'cc'), '#!/bin/sh\necho "standin: cannot compile this" >&2\nexit 1\n');
  }
  const r = await applyNoDump({ platform: 'linux', env: { PATH: dir }, dataDir: path.join(tmp, 'fail-data') });
  assert.equal(r.applied, false);
  assert.match(r.reason, /standin: cannot compile this/);
});

// ---------------------------------------------------------------- status in this process

test('noDumpStatus reports platform limits without throwing', async () => {
  const win = await noDumpStatus({ platform: 'win32' });
  assert.deepEqual(win, { platform: 'win32', notDumpable: null, soft: null, hard: null });

  const st = await noDumpStatus();
  assert.equal(st.platform, process.platform);
  if (process.platform === 'linux') {
    assert.equal(typeof st.notDumpable, 'boolean');
    assert.ok(st.soft !== null && st.hard !== null, 'expected /proc/self/limits to be readable');
  } else if (process.platform === 'darwin') {
    assert.ok(st.soft !== null && st.hard !== null, 'expected ulimit to report core limits');
  }
});

// ---------------------------------------------------------------- the real thing (Linux/macOS)

const realCompiler = isWin ? null : (await findCompiler({ platform: process.platform })).compiler;
let realLib = null;
async function realLibrary() {
  if (!realCompiler) return null;
  if (!realLib) realLib = await buildNoDump({ outDir: path.join(tmp, 'real-lib'), compiler: realCompiler, platform: process.platform });
  return realLib;
}

test('the compiled helper disables core dumps in a real child process', {
  skip: isWin ? 'Linux/macOS only' : (!realCompiler ? 'no C compiler on this computer' : false),
}, async () => {
  const lib = await realLibrary();
  const script = `
    process.dlopen({ exports: {} }, process.argv[1]);
    const fs = require('node:fs');
    if (process.platform === 'linux') {
      const st = fs.statSync('/proc/self/status');
      const line = fs.readFileSync('/proc/self/limits', 'utf8').split('\\n').find((l) => l.startsWith('Max core file size'));
      console.log(JSON.stringify({ uid: st.uid, getuid: process.getuid(), line }));
    } else {
      const out = require('node:child_process').execFileSync('/bin/sh', ['-c', 'ulimit -Sc; ulimit -Hc'], { encoding: 'utf8' });
      console.log(JSON.stringify({ limits: out.trim().split('\\n') }));
    }
  `;
  const r = await runNode(['-e', script, lib]);
  assert.equal(r.code, 0, r.err);
  const data = JSON.parse(r.out.trim());
  if (process.platform === 'linux') {
    if (data.getuid !== 0) assert.equal(data.uid, 0, '/proc/self/status should be root-owned once not dumpable');
    assert.match(data.line, /Max core file size\s+0\s+0(\s|$)/);
  } else {
    assert.equal(data.limits[0].trim(), '0');
    assert.equal(data.limits[1].trim(), '0');
  }
});

const coreDir = process.platform === 'linux' ? (process.env.COMEDY_CORE_TEST_DIR || '') : '';

test('a crashing child leaves a core file without the helper and none with it (Linux, CI only)', {
  skip: process.platform !== 'linux' ? 'Linux only' : (!coreDir ? 'COMEDY_CORE_TEST_DIR not set' : (!realCompiler ? 'no C compiler on this computer' : false)),
}, async () => {
  const lib = await realLibrary();
  const node = process.execPath;
  const before = new Set(fs.readdirSync(coreDir));

  const control = await runShell('ulimit -c unlimited; exec "$COMEDY_NODE" -e \'process.abort()\'', { COMEDY_NODE: node });
  assert.equal(control.signal, 'SIGABRT', `the control child should abort${control.err ? `: ${control.err}` : ''}`);
  const controlCore = await waitForNewFile(coreDir, before, 5000);
  assert.ok(controlCore, 'the control child should have left a core file (check kernel.core_pattern)');

  const seen = new Set(fs.readdirSync(coreDir));
  const protectedRun = await runShell(
    'ulimit -c unlimited; exec "$COMEDY_NODE" -e \'process.dlopen({ exports: {} }, process.env.COMEDY_NODUMP); process.abort()\'',
    { COMEDY_NODE: node, COMEDY_NODUMP: lib },
  );
  assert.equal(protectedRun.signal, 'SIGABRT', `the protected child should load the helper, then abort${protectedRun.err ? `: ${protectedRun.err}` : ''}`);
  await new Promise((r) => setTimeout(r, 500));
  const fresh = fs.readdirSync(coreDir).filter((n) => !seen.has(n));
  assert.deepEqual(fresh, [], `core files written despite the helper: ${fresh.join(', ')}`);

  // Leave the CI core folder as clean as it was.
  for (const name of fs.readdirSync(coreDir)) if (!before.has(name)) fs.rmSync(path.join(coreDir, name), { force: true });
});
