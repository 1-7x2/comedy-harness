// Full core-dump protection for Linux and macOS (Step 38).
// Node cannot call prctl() or setrlimit(), and a launcher cannot do it for us: execve resets "dumpable" and the
// core limit is per-process. So lib/nodump.c is compiled here with the system C compiler (no npm packages, no
// downloads, no admin) into <dataDir>/bin/, then loaded into this process with process.dlopen(): its constructor
// turns core files off and blocks same-user debuggers. Everything is async because the app runs this inside
// Electron's main process, where a synchronous compiler run would freeze the window. Failures are reported, never
// thrown: a missing compiler only means the best-effort hardening in lib/secrets.js (umask, coredump_filter,
// prlimit) is what stays in force.
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_FILE = path.join(THIS_DIR, 'nodump.c');
// A Mac's first cc after the command line tools arrive (or a fresh CI machine) spends a long while finding its SDK
// before it compiles anything: 30 s was not always enough (macOS build on main, 2026-12-18).
const BUILD_TIMEOUT_MS = 120_000;
const COMPILER_NAMES = ['cc', 'gcc', 'clang'];

// Absolute cmd.exe from the host environment: a stand-in compiler may be a .cmd wrapper, and a restricted PATH
// must not decide whether cmd.exe itself can start.
const winCmdExe = () => process.env.ComSpec || process.env.comspec || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');

// Promise-based child process run; never synchronous, never rejects on a non-zero exit.
function runTool(bin, args, { env = process.env, timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    let child;
    const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
    try {
      child = isBatch
        ? spawn(winCmdExe(), ['/d', '/s', '/c', bin, ...args], { env, windowsHide: true })
        : spawn(bin, args, { env, windowsHide: true });
    } catch (e) {
      resolve({ code: -1, out: '', err: e.message, timedOut: false });
      return;
    }
    let out = ''; let err = ''; let timedOut = false; let done = false; let timer = null;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out, err, timedOut });
    };
    timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* already gone */ }
      finish(124);
    }, timeout);
    child.stdout.on('data', (d) => { if (out.length < 256 * 1024) out += d; });
    child.stderr.on('data', (d) => { if (err.length < 256 * 1024) err += d; });
    child.on('error', (e) => { err = err || e.message; finish(-1); });
    child.on('close', (code) => finish(code ?? -1));
  });
}

const firstLine = (text) => String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).find(Boolean) || '';

function compilerErrorLine(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /error/i.test(l)) || lines[0] || '';
}

function executableOnPath(name, dirs) {
  const exts = process.platform === 'win32' ? ['.cmd', '.bat', '.exe', ''] : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, `${name}${ext}`);
      try {
        if (!fs.statSync(full).isFile()) continue;
        if (process.platform !== 'win32') fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch { /* next candidate */ }
    }
  }
  return '';
}

// The C compiler to use, or a plain-English reason why there is none. Never throws.
// macOS: /usr/bin/cc must not be started before `xcode-select -p` succeeds, or the system pops up an
// "install developer tools" dialog (and blocks on it).
export async function findCompiler({ platform = process.platform, env = process.env, exec = runTool } = {}) {
  if (platform === 'win32') return { compiler: null, reason: '' };
  if (platform === 'darwin') {
    let check = null;
    try { check = await exec('/usr/bin/xcode-select', ['-p'], { env, timeout: 5000 }); } catch { check = null; }
    if (!check || check.code !== 0) return { compiler: null, reason: 'Xcode command line tools are not installed' };
    return { compiler: '/usr/bin/cc', reason: '' };
  }
  const pathVal = env?.PATH || env?.Path || env?.path || '';
  const dirs = String(pathVal).split(path.delimiter).filter(Boolean);
  for (const name of COMPILER_NAMES) {
    const found = executableOnPath(name, dirs);
    if (found) return { compiler: found, reason: '' };
  }
  return { compiler: null, reason: 'No C compiler on this computer' };
}

function pruneOldHelpers(dir, keepName) {
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return; }
  for (const name of entries) {
    if (name === keepName) continue;
    if (!/^comedy-nodump-[0-9a-f]{10}\.node$/i.test(name)) continue;
    try { fs.rmSync(path.join(dir, name), { force: true }); } catch { /* loaded files stay mapped */ }
  }
}

// Compile lib/nodump.c into <outDir>/comedy-nodump-<hash>.node (the hash covers the source and flags, so a changed
// source rebuilds and an unchanged one is reused). Stage-then-rename like lib/computer/build.js, in async steps.
export async function buildNoDump({ outDir, compiler, platform = process.platform } = {}) {
  if (!compiler) throw new Error('No C compiler on this computer');
  if (!outDir) throw new Error('No folder for the core-dump helper');
  let source;
  try { source = fs.readFileSync(SOURCE_FILE, 'utf8'); } catch (e) { throw new Error(`Could not read nodump.c: ${e.message}`); }
  const flags = platform === 'darwin' ? ['-dynamiclib', '-fPIC', '-O2'] : ['-shared', '-fPIC', '-O2'];
  const hash = crypto.createHash('sha1');
  hash.update(source);
  hash.update('\0');
  hash.update(flags.join('\0'));
  const digest = hash.digest('hex').slice(0, 10);
  const name = `comedy-nodump-${digest}.node`;
  const target = path.join(outDir, name);
  if (fs.existsSync(target)) return target;

  fs.mkdirSync(outDir, { recursive: true });
  // A packaged Electron app keeps lib/ inside app.asar; compile from a real temp copy of the source.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-nodump-build-'));
  try {
    const tmpSource = path.join(tmpDir, 'nodump.c');
    fs.writeFileSync(tmpSource, source, 'utf8');
    const tmpOut = path.join(tmpDir, name);
    const r = await runTool(compiler, [...flags, '-o', tmpOut, tmpSource], { timeout: BUILD_TIMEOUT_MS });
    if (r.code !== 0) {
      const detail = compilerErrorLine(r.err) || compilerErrorLine(r.out)
        || (r.timedOut ? `Compilation timed out after ${BUILD_TIMEOUT_MS / 1000}s.` : `Compiler exited with code ${r.code}`);
      throw new Error(detail);
    }

    // Stage in targetDir then rename so concurrent readers never see a half-written binary.
    const staged = path.join(outDir, `${name}.${process.pid}.${Date.now()}.tmp`);
    try {
      fs.copyFileSync(tmpOut, staged);
      try {
        fs.renameSync(staged, target);
      } catch (err) {
        // Another process may hold the exact same hash loaded while running; reuse it if present.
        if (fs.existsSync(target)) {
          try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
        } else {
          try { fs.copyFileSync(staged, target); } catch { throw err; }
          try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
        }
      }
    } catch (err) {
      try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
      throw err;
    }

    pruneOldHelpers(outDir, name);
    return target;
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// Find or build the helper and load it into this process. Never throws: failures become a reason.
// On Windows there is nothing to do (the doctor row is not shown there either).
export async function applyNoDump({ dataDir, platform = process.platform, env = process.env, dlopen = process.dlopen } = {}) {
  if (platform === 'win32') return { applied: false, reason: 'windows' };
  try {
    const found = await findCompiler({ platform, env });
    if (!found.compiler) return { applied: false, reason: found.reason || 'No C compiler on this computer' };
    const outDir = dataDir ? path.join(dataDir, 'bin') : path.join(os.tmpdir(), 'comedy-harness-bin');
    const file = await buildNoDump({ outDir, compiler: found.compiler, platform });
    try {
      dlopen({ exports: {} }, file);
    } catch {
      return { applied: false, reason: platform === 'darwin' ? 'macOS would not load it' : 'Linux would not load it' };
    }
    return { applied: true, reason: '', file };
  } catch (e) {
    return { applied: false, reason: firstLine(e?.message) || 'Core-dump helper could not be built' };
  }
}

const limitValue = (text) => {
  const v = String(text ?? '').trim();
  if (!v) return null;
  if (/^unlimited$/i.test(v)) return Infinity;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// What is in force in this process right now.
// Linux: a non-dumpable process's /proc/<pid> entries are owned by root, so uid 0 on /proc/self/status while we
// are not root proves PR_SET_DUMPABLE=0. The "Max core file size" line of /proc/self/limits gives both limits.
// macOS has no /proc: a child inherits our limits, so `ulimit -Sc; ulimit -Hc` in /bin/sh reports them.
export async function noDumpStatus({ platform = process.platform } = {}) {
  const status = { platform, notDumpable: null, soft: null, hard: null };
  if (platform === 'win32') return status;
  if (platform === 'linux') {
    try { status.notDumpable = fs.statSync('/proc/self/status').uid === 0 && process.getuid() !== 0; } catch { /* no procfs */ }
    try {
      const line = fs.readFileSync('/proc/self/limits', 'utf8').split('\n').find((l) => l.trim().startsWith('Max core file size'));
      if (line) {
        const parts = line.trim().split(/\s+/);
        status.soft = limitValue(parts[4]);
        status.hard = limitValue(parts[5]);
      }
    } catch { /* no procfs */ }
    return status;
  }
  if (platform === 'darwin') {
    const r = await runTool('/bin/sh', ['-c', 'ulimit -Sc; ulimit -Hc'], { timeout: 5000 });
    if (r.code === 0) {
      const lines = String(r.out).trim().split('\n');
      status.soft = limitValue(lines[0]);
      status.hard = limitValue(lines[1]);
    }
  }
  return status;
}
