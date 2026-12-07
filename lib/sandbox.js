// The operating system's own sandbox for commands in the Sandbox preset (on top of Comedy Harness's rules):
//   Windows  a low-privilege local user, ComedySandbox, made once by a script the user runs as administrator (the
//            UAC prompt is theirs). Commands then run as that user (lib/sandbox-runner.ps1): it can only reach the
//            project folders it was given (icacls), not the user's own files, and protected files in the project
//            (keys, .env) are denied to it. Its password is random, sealed with DPAPI for this Windows user.
//   Linux    bubblewrap (bwrap): the system read-only, the home folder hidden, only the project writable, protected
//            files hidden, no network when the Internet setting is off.
//   macOS    sandbox-exec with a profile to the same effect.
// Also here: which environment variables look like secrets, and passing, masking or removing them for commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { NETPROXY_LIMITATION_NOTE } from './netproxy.js';

export const SANDBOX_USER = 'ComedySandbox';
const sdir = (data) => path.join(data, 'sandbox');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
const which = (c) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { encoding: 'utf8', windowsHide: true, timeout: 4000 }).status === 0;

// ---------------------------------------------------------------- secrets in the environment
export const SECRET_ENV = /(^COMEDY_|API_?KEY|_KEY$|^KEY$|TOKEN|SECRET|PASSW|CREDENTIAL|_AUTH|^AUTH|COOKIE|PRIVATE|SESSION_?ID|SSH_AUTH_SOCK|^AWS_|^AZURE_|^GOOGLE_APPLICATION|^GH_|^GITHUB_|^NPM_CONFIG__?AUTH|^OPENAI|^ANTHROPIC|^GEMINI|^GROQ|^MISTRAL|^HF_|^HUGGING)/i;
const KEEP = /^(COMEDY_SANDBOX)$/;
// mode: 'pass' (as they are), 'mask' (the name stays, the value is a placeholder), 'remove'.
export function commandEnv(base = process.env, mode = 'pass') {
  if (mode !== 'mask' && mode !== 'remove') return { ...base };
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (!SECRET_ENV.test(k) || KEEP.test(k)) env[k] = v;
    else if (mode === 'mask' && !/^COMEDY_/i.test(k)) env[k] = `masked-by-comedy-harness-${k.toLowerCase()}`;
  }
  return env;
}

// ---------------------------------------------------------------- protected files
export const PROTECTED_DEFAULT = ['.env', '.env.*', '*.pem', '*.key', '*.pfx', '*.p12', 'id_rsa*', 'id_ed25519*', 'id_ecdsa*', '.npmrc', '.pypirc', '.netrc', 'credentials.json', 'secrets.json', 'service-account*.json'];
const NOT_SECRET = /\.(example|sample|template|dist|pub)$/i; // public keys and examples are not secrets
const globRe = (g) => new RegExp(`^${String(g).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
export function isProtected(file, patterns = PROTECTED_DEFAULT) {
  const base = path.basename(String(file || ''));
  if (!base || NOT_SECRET.test(base)) return false;
  return patterns.some((p) => globRe(p).test(base));
}
// The protected files in a folder (not inside node_modules, .git and the like; a few levels deep).
export function protectedFilesIn(root, patterns = PROTECTED_DEFAULT, depth = 4) {
  const out = [];
  const walk = (d, n) => {
    let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (out.length >= 200) return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (n < depth && !/^(node_modules|\.git|\.venv|venv|dist|build|__pycache__|\.next|target)$/.test(e.name)) walk(p, n + 1); }
      else if (isProtected(e.name, patterns)) out.push(p);
    }
  };
  walk(root, 0);
  return out;
}

// ---------------------------------------------------------------- what this computer has
export function sandboxStatus(data) {
  if (process.platform === 'win32') {
    const j = readJson(path.join(sdir(data), 'sandbox.json'));
    let exists = false;
    try { exists = spawnSync('net', ['user', SANDBOX_USER], { windowsHide: true, timeout: 8000 }).status === 0; } catch { exists = false; }
    return {
      kind: 'user',
      ready: !!(exists && j?.password),
      user: exists ? SANDBOX_USER : '',
      installed: exists,
      hasPassword: !!j?.password,
      network: false, // OS-level network blocking needs AppContainer/WFP; loopback proxy enforces proxy-aware clients
      networkProxy: true,
      networkNote: NETPROXY_LIMITATION_NOTE,
      trackedGrants: listGrants(data).length,
    };
  }
  if (process.platform === 'darwin') return { kind: 'sandbox-exec', ready: fs.existsSync('/usr/bin/sandbox-exec'), network: true, networkProxy: true };
  return { kind: 'bwrap', ready: which('bwrap'), network: true, networkProxy: true };
}

// ---------------------------------------------------------------- Windows: the sandbox user
const INSTALL_PS1 = `param([string]$Data)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $Data 'sandbox'
$log = Join-Path $dir 'install.log'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
try {
  Add-Type -AssemblyName System.Security
  $name = '${SANDBOX_USER}'
  $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+=?'
  $bytes = New-Object byte[] 40
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $pw = 'Aa1!' + (-join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] }))
  $sec = ConvertTo-SecureString $pw -AsPlainText -Force
  if (Get-LocalUser -Name $name -ErrorAction SilentlyContinue) { Set-LocalUser -Name $name -Password $sec }
  else { New-LocalUser -Name $name -Password $sec -FullName 'Comedy Harness sandbox' -Description 'Comedy Harness: runs Sandbox-preset commands' -PasswordNeverExpires -UserMayNotChangePassword -AccountNeverExpires | Out-Null }
  try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $name -ErrorAction Stop } catch { }
  $k = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\SpecialAccounts\\UserList'
  New-Item -Path $k -Force | Out-Null
  New-ItemProperty -Path $k -Name $name -Value 0 -PropertyType DWord -Force | Out-Null
  $entropy = [Text.Encoding]::UTF8.GetBytes('Comedy Harness keys')
  $sealed = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($pw), $entropy, 'CurrentUser'))
  $json = @{ user = $name; password = "dpapi:$sealed"; created = (Get-Date).ToString('o') } | ConvertTo-Json
  [IO.File]::WriteAllText((Join-Path $dir 'sandbox.json'), $json)
  [IO.File]::WriteAllText($log, 'ok')
} catch { [IO.File]::WriteAllText($log, "error: $($_.Exception.Message)"); exit 1 }
`;
const UNINSTALL_PS1 = `param([string]$Data)
$ErrorActionPreference = 'Continue'
$dir = Join-Path $Data 'sandbox'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$name = '${SANDBOX_USER}'
$u = Get-LocalUser -Name $name -ErrorAction SilentlyContinue
if ($u) {
  $sid = $u.SID.Value
  Remove-LocalUser -Name $name
  Get-CimInstance Win32_UserProfile | Where-Object { $_.SID -eq $sid } | Remove-CimInstance -ErrorAction SilentlyContinue
}
Remove-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\SpecialAccounts\\UserList' -Name $name -ErrorAction SilentlyContinue
Remove-Item (Join-Path $dir 'sandbox.json') -ErrorAction SilentlyContinue
[IO.File]::WriteAllText((Join-Path $dir 'install.log'), 'removed')
`;
// Runs a script as administrator: Windows shows its UAC prompt, which the user answers. Resolves to the script's log.
function runElevated(data, name, body) {
  const dir = sdir(data);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, `﻿${body}`);
  fs.rmSync(path.join(dir, 'install.log'), { force: true });
  const q = (s) => s.replace(/'/g, "''");
  const outer = `$p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','"${q(file)}"','-Data','"${q(data)}"'); exit $p.ExitCode`;
  return new Promise((resolve) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', outer], { windowsHide: true });
    let err = '';
    ps.stderr.on('data', (d) => { err += d; });
    ps.on('close', () => {
      let log = '';
      try { log = fs.readFileSync(path.join(dir, 'install.log'), 'utf8').trim(); } catch { log = ''; }
      resolve(log || (/cancel/i.test(err) ? 'cancelled' : `error: ${err.trim().split('\n')[0] || 'nothing was done'}`));
    });
  });
}
export const SANDBOX_SCRIPTS = { install: INSTALL_PS1, uninstall: UNINSTALL_PS1 }; // (for checks)
export const installSandbox = (data) => runElevated(data, 'install.ps1', INSTALL_PS1);
// ---------------------------------------------------------------- Windows ACL grant tracking & cleanup (Step 37)
const grantsFile = (data) => path.join(sdir(data), 'grants.json');
const legacyGrantedFile = (data) => path.join(sdir(data), 'granted.json');
const normKey = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
const defaultPidAlive = (pid) => {
  if (!pid || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

function readGrants(data) {
  const map = new Map();
  const cur = readJson(grantsFile(data));
  const list = Array.isArray(cur?.grants) ? cur.grants : Array.isArray(cur) ? cur : [];
  for (const g of list) {
    if (!g || typeof g !== 'object' || !g.root) continue;
    const k = normKey(g.root);
    map.set(k, {
      root: path.resolve(String(g.root)),
      deniedFiles: Array.isArray(g.deniedFiles) ? [...new Set(g.deniedFiles.map((f) => path.resolve(String(f))))] : [],
      pid: Number(g.pid) || 0,
      grantedAt: Number(g.grantedAt) || 0,
      lastUsedAt: Number(g.lastUsedAt) || 0,
    });
  }
  // Merge legacy granted.json (string[] from older versions) so stray grants get cleaned up too.
  const legacy = readJson(legacyGrantedFile(data));
  if (Array.isArray(legacy)) {
    for (const d of legacy) {
      if (typeof d !== 'string' || !d.trim()) continue;
      const k = normKey(d);
      if (!map.has(k)) map.set(k, { root: path.resolve(d), deniedFiles: [], pid: 0, grantedAt: 0, lastUsedAt: 0 });
    }
  }
  return [...map.values()];
}

function writeGrants(data, grants) {
  const dir = sdir(data);
  if (!grants.length) {
    fs.rmSync(grantsFile(data), { force: true });
    fs.rmSync(legacyGrantedFile(data), { force: true });
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(grantsFile(data), JSON.stringify({ version: 1, grants }, null, 2));
  fs.writeFileSync(legacyGrantedFile(data), JSON.stringify(grants.map((g) => g.root)));
}

export function listGrants(data) {
  return data ? readGrants(data) : [];
}

export async function uninstallSandbox(data, { exec = execFileSync } = {}) {
  // Remove tracked folder/file ACL grants first (this user's own rights are enough), then remove the user (admin).
  cleanupSandboxGrants(data, { exec, forceAll: true, platform: 'win32' });
  return runElevated(data, 'uninstall.ps1', UNINSTALL_PS1);
}

// Grant the project folder to the sandbox user (tracked in DATA/sandbox/grants.json) and deny protected files.
export function prepareFolder(data, root, patterns = PROTECTED_DEFAULT, { exec = execFileSync, pid = process.pid } = {}) {
  const absRoot = path.resolve(root);
  const key = normKey(absRoot);
  const grants = readGrants(data);
  let entry = grants.find((g) => normKey(g.root) === key);
  if (!entry) {
    exec('icacls', [absRoot, '/grant', `${SANDBOX_USER}:(OI)(CI)M`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 60000 });
    entry = { root: absRoot, deniedFiles: [], pid, grantedAt: Date.now(), lastUsedAt: Date.now() };
    grants.push(entry);
  } else {
    entry.pid = pid;
    entry.lastUsedAt = Date.now();
  }
  const denied = protectedFilesIn(absRoot, patterns);
  const deniedSet = new Set(entry.deniedFiles.map((f) => normKey(f)));
  for (const p of denied) {
    const absP = path.resolve(p);
    try {
      exec('icacls', [absP, '/deny', `${SANDBOX_USER}:(R,W,D)`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 });
      if (!deniedSet.has(normKey(absP))) {
        deniedSet.add(normKey(absP));
        entry.deniedFiles.push(absP);
      }
    } catch { /* read-only or gone */ }
  }
  writeGrants(data, grants);
  return denied;
}

// Remove the ACL entries prepareFolder() added for one folder (protected-file denies + folder grant).
export function revokeFolder(data, root, { exec = execFileSync } = {}) {
  const absRoot = path.resolve(root);
  const key = normKey(absRoot);
  const grants = readGrants(data);
  const entry = grants.find((g) => normKey(g.root) === key);
  if (!entry) return { root: absRoot, removed: false, errors: [] };
  const errors = [];
  for (const p of entry.deniedFiles || []) {
    try { exec('icacls', [p, '/remove', SANDBOX_USER, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 }); }
    catch (e) { errors.push(`${p}: ${e?.message || e}`); }
  }
  try { exec('icacls', [entry.root, '/remove', SANDBOX_USER, '/T', '/C', '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 120000 }); }
  catch (e) { errors.push(`${entry.root}: ${e?.message || e}`); }
  writeGrants(data, grants.filter((g) => normKey(g.root) !== key));
  return { root: entry.root, removed: true, errors };
}

// Clean up tracked ACL grants on exit (for this PID) or on next start (onlyDead: true cleans stale grants from dead PIDs).
export function cleanupSandboxGrants(data, {
  exec = execFileSync,
  onlyDead = false,
  currentPid = process.pid,
  isPidAlive = defaultPidAlive,
  forceAll = false,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32' || !data) return { cleaned: [], kept: [], errors: [] };
  const grants = readGrants(data);
  if (!grants.length) return { cleaned: [], kept: [], errors: [] };
  const cleaned = [];
  const kept = [];
  const errors = [];
  const remaining = [];
  for (const entry of grants) {
    let shouldClean = forceAll;
    if (!shouldClean) {
      if (onlyDead) shouldClean = !entry.pid || (entry.pid !== currentPid && !isPidAlive(entry.pid));
      else shouldClean = !entry.pid || entry.pid === currentPid || !isPidAlive(entry.pid);
    }
    if (!shouldClean) {
      kept.push(entry.root);
      remaining.push(entry);
      continue;
    }
    for (const p of entry.deniedFiles || []) {
      try { exec('icacls', [p, '/remove', SANDBOX_USER, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 }); }
      catch (e) { errors.push(`${p}: ${e?.message || e}`); }
    }
    try { exec('icacls', [entry.root, '/remove', SANDBOX_USER, '/T', '/C', '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 120000 }); }
    catch (e) { errors.push(`${entry.root}: ${e?.message || e}`); }
    cleaned.push(entry.root);
  }
  writeGrants(data, remaining);
  return { cleaned, kept, errors };
}
const winQuote = (a) => (/^[^\s"]+$/.test(a) && a !== '' ? a : `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`);

// ---------------------------------------------------------------- wrapping a command
// cmd/args: what would run; cwd: the project folder (or inside it). Returns { cmd, args, input, osSandbox, note }:
// the command run through the sandbox, or why it cannot be.
export function wrapCommand({ data, root, cwd, cmd, args, password, noNetwork = false, patterns = PROTECTED_DEFAULT, runner, env = null, exec = execFileSync }) {
  if (process.platform === 'win32') {
    if (!password) return { error: 'The Windows sandbox user is not set up (Settings → Permissions → Operating system sandbox → Set up).' };
    const denied = prepareFolder(data, root, patterns, { exec });
    const argline = args.map(winQuote).join(' ');
    const payload = { user: SANDBOX_USER, password, file: cmd, argline, ...(env && typeof env === 'object' ? { env } : {}) };
    return { cmd: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', runner, '-Cwd', cwd, '-ParentPid', String(process.pid)], input: `${JSON.stringify(payload)}\n`, osSandbox: true, denied };
  }
  const home = os.homedir();
  const denied = protectedFilesIn(root, patterns);
  // The home folder is hidden, but toolchains installed in it stay readable (Node from nvm, Rust, pyenv…).
  const tools = ['.nvm', '.volta', '.fnm', '.bun', '.deno', '.cargo', '.rustup', '.pyenv', '.local/bin', '.local/lib', '.sdkman', 'go', '.gradle/wrapper'].map((d) => path.join(home, d)).filter((d) => fs.existsSync(d));
  if (process.platform === 'darwin') {
    const s = (p) => JSON.stringify(path.resolve(p));
    const profile = ['(version 1)', '(allow default)', '(deny file-write* (subpath "/"))',
      '(allow file-write* (subpath "/private/tmp") (subpath "/private/var/folders") (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/fd/"))',
      `(deny file-read* (subpath ${s(home)}))`, ...tools.map((d) => `(allow file-read* (subpath ${s(d)}))`), `(allow file-read* file-write* (subpath ${s(root)}))`,
      ...denied.map((f) => `(deny file-read* file-write* (literal ${s(f)}))`), ...(noNetwork ? ['(deny network*)'] : [])].join('\n');
    return { cmd: '/usr/bin/sandbox-exec', args: ['-p', profile, cmd, ...args], osSandbox: true, denied };
  }
  const b = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--tmpfs', home, ...tools.flatMap((d) => ['--ro-bind', d, d]), '--bind', root, root,
    ...denied.flatMap((f) => ['--ro-bind', '/dev/null', f]), ...(noNetwork ? ['--unshare-net'] : []), '--unshare-pid', '--die-with-parent', '--new-session', '--chdir', cwd, cmd, ...args];
  return { cmd: 'bwrap', args: b, osSandbox: true, denied };
}
