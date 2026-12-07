// RTK ("Rust Token Killer") makes a command's output shorter before the AI reads it, which saves tokens on big
// listings, diffs and test runs. It is the user's program on PATH (installed with winget or cargo on Windows), else
// Comedy Harness's own copy (lib/codetools.js installs it when the PC has none); when it is missing, every command
// runs unchanged, so it is safe to offer as a default.
//
// `rtk rewrite <command>` is the one place that knows which commands it supports: exit 0 or 3 prints a rewritten
// command on stdout (for example `rtk rewrite "git status"` prints `rtk git status`), exit 1 means "leave it alone",
// and exit 2 is a deny (a message when it has one). Only a real program can be rewritten: Windows PowerShell's own
// aliases and cmdlets (ls, cat, curl…) are not programs, so `rtk ls` would fail with "Binary 'ls' not found on PATH".
import path from 'node:path';
import os from 'node:os';
import { execFile, execFileSync } from 'node:child_process';
import { findOnPath } from './mcp.js';
import { ownBin } from './toolhome.js';

// Windows PowerShell 5.1's aliases, plus the cmdlets they and the models type directly. None of them is a program,
// so RTK cannot run them. The list is the common ones a model reaches for, not every alias in PowerShell.
const PS_ALIASES = new Set([
  '?', '%', 'ls', 'dir', 'gci', 'get-childitem', 'cat', 'gc', 'type', 'get-content', 'ac', 'add-content',
  'cp', 'copy', 'cpi', 'copy-item', 'mv', 'move', 'mi', 'move-item', 'rm', 'del', 'erase', 'rd', 'rmdir', 'ri',
  'remove-item', 'ren', 'rename-item', 'ni', 'new-item', 'md', 'mkdir', 'echo', 'write', 'write-output', 'write-host',
  'pwd', 'gl', 'get-location', 'cd', 'chdir', 'sl', 'set-location', 'pushd', 'popd', 'clc', 'clear', 'cls',
  'clear-host', 'history', 'h', 'get-history', 'r', 'invoke-history', 'sort', 'sort-object', 'tee', 'tee-object',
  'diff', 'compare', 'compare-object', 'sleep', 'start-sleep', 'kill', 'spps', 'stop-process', 'ps', 'gps',
  'get-process', 'man', 'help', 'get-help', 'curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod',
  'select', 'select-object', 'where', 'where-object', 'foreach', 'foreach-object', 'select-string', 'sls', 'gi',
  'get-item', 'sc', 'set-content', 'sp', 'set-itemproperty', 'start', 'saps', 'start-process', 'measure',
  'measure-object', 'group', 'group-object', 'more', 'pause', 'fc', 'fl', 'ft', 'fw', 'gwmi', 'gv', 'sv', 'rv',
  'oh', 'out-host', 'ogv', 'out-gridview', 'test-path', 'get-command', 'get-member', 'gm', 'iex', 'invoke-expression',
]);

const CACHE_MAX = 200;
const WIN_EXTS = new Set(['.exe', '.cmd', '.bat', '.com']);
const cache = new Map(); // exact command (and rtk path) -> the answer, so a repeated command is instant
let cachedPath; // undefined: not looked up yet; null: not installed
let cachedVersion;

// Where rtk may be that a plain PATH does not show: winget's links folder and cargo's bin, then our own copy.
function pathFor(env) {
  const parts = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  const seen = new Set(parts.map((p) => p.toLowerCase()));
  const local = env.LOCALAPPDATA || process.env.LOCALAPPDATA;
  const extra = [];
  if (local) extra.push(path.join(local, 'Microsoft', 'WinGet', 'Links'));
  extra.push(path.join(os.homedir(), '.cargo', 'bin'));
  const own = ownBin('rtk');
  if (own) extra.push(path.dirname(own));
  for (const dir of extra) if (!seen.has(dir.toLowerCase())) parts.push(dir);
  return parts.join(path.delimiter);
}
const withPath = (env) => ({ ...env, PATH: pathFor(env) });

// The rtk program, or null. Looked up once; a custom env (tests) is looked up every time so it cannot poison the
// cache for the real one.
export function findRtk(env = process.env) {
  const real = env === process.env;
  if (real && cachedPath !== undefined) return cachedPath;
  const found = findOnPath('rtk', withPath(env));
  if (real) cachedPath = found;
  return found;
}

// Only a file Windows can start counts (a bare name or a PowerShell alias does not).
function executable(file) {
  if (!file) return false;
  if (process.platform !== 'win32') return true;
  return WIN_EXTS.has(path.extname(file).toLowerCase());
}

// The first word of a command, with a leading `&` and quotes removed: PowerShell writes `& "C:\x\y.exe" args`.
function firstWord(command) {
  const s = String(command).trim().replace(/^&\s*/, '');
  if (!s) return '';
  const quoted = /^"([^"]+)"/.exec(s) || /^'([^']+)'/.exec(s);
  return quoted ? quoted[1] : s.split(/\s+/)[0];
}

// Can RTK run this command at all? A single line, starting with a real program, not a PowerShell alias.
function rewritable(command, env) {
  if (/[\r\n]/.test(command)) return false;
  const word = firstWord(command);
  if (!word || /[$`(){}[\]@]/.test(word)) return false; // a PowerShell expression, not a program
  if (process.platform === 'win32' && !/[\\/]/.test(word) && PS_ALIASES.has(word.toLowerCase())) return false;
  return executable(findOnPath(word, withPath(env)));
}

function execRtk(file, args, timeout, env) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, env, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

const runRtk = (file, args, env) => execRtk(file, args, 3000, env);

function remember(key, value) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

// What to run instead of `command`: { command, rewritten: true } when RTK said yes, { command, rewritten: false }
// when it did not, and { command, rewritten: false, blocked: "why" } when RTK denied it. Any error, timeout or a
// missing rtk means the command runs unchanged: RTK is an optimization, never a reason for a command to fail.
// run/rtkPath are for tests; with no rtkPath, the real rtk on this PC is used.
export async function rtkRewrite(command, { enabled = true, env = process.env, run = runRtk, rtkPath } = {}) {
  const src = String(command ?? '');
  const unchanged = { command: src, rewritten: false };
  if (!enabled || !src.trim()) return unchanged;
  const exe = rtkPath !== undefined ? rtkPath : findRtk(env);
  if (!exe || !rewritable(src, env)) return unchanged;
  const key = `${exe}\u0000${src}`;
  const hit = cache.get(key);
  if (hit) {
    remember(key, hit);
    return { ...hit };
  }
  let r;
  try { r = await run(exe, ['rewrite', '--', src], env); } catch { return unchanged; }
  const code = Number(r?.code);
  const out = String(r?.stdout || '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').trim();
  let result = unchanged;
  if ((code === 0 || code === 3) && /^rtk\s/.test(out)) result = { command: out, rewritten: true };
  else if (code === 2) {
    const why = String(r?.stdout || r?.stderr || '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').trim().slice(0, 4000);
    if (why) result = { command: src, rewritten: false, blocked: why };
  }
  // A definite answer is worth keeping; a spawn error or timeout may be temporary, so it is not.
  if (code === 0 || code === 1 || code === 2 || code === 3) remember(key, result);
  return { ...result };
}

// { found, path, version } for the app's settings page and `comedy rtk`. The version is looked up once.
// Forget what was looked up (after an install or an update).
export function forgetRtk() { cachedPath = undefined; cachedVersion = undefined; cache.clear(); }

export function rtkStatus() {
  const exe = findRtk();
  if (!exe) return { found: false, path: '', version: '' };
  if (cachedVersion === undefined) {
    cachedVersion = '';
    try {
      const out = execFileSync(exe, ['--version'], { timeout: 3000, windowsHide: true, encoding: 'utf8' });
      cachedVersion = String(out).trim().split(/\r?\n/)[0] || '';
    } catch { /* a version is nice to have, not needed */ }
  }
  return { found: true, path: exe, version: cachedVersion };
}

// The first lines of `rtk gain` (what it has saved so far), for GET /api/rtk. Empty when rtk cannot answer.
export async function rtkGain() {
  const exe = findRtk();
  if (!exe) return '';
  const r = await execRtk(exe, ['gain'], 5000, process.env);
  return String(r.stdout || '').split(/\r?\n/).slice(0, 25).join('\n').trim();
}
