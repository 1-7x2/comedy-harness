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
    return { kind: 'user', ready: !!(exists && j?.password), user: exists ? SANDBOX_USER : '', installed: exists, hasPassword: !!j?.password, network: false };
  }
  if (process.platform === 'darwin') return { kind: 'sandbox-exec', ready: fs.existsSync('/usr/bin/sandbox-exec'), network: true };
  return { kind: 'bwrap', ready: which('bwrap'), network: true };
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
export async function uninstallSandbox(data) {
  // the folders it was given first (this user's own rights are enough), then the user itself (administrator)
  const granted = readJson(path.join(sdir(data), 'granted.json')) || [];
  for (const d of granted) { try { execFileSync('icacls', [d, '/remove', SANDBOX_USER, '/T', '/C', '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 120000 }); } catch { /* gone */ } }
  fs.rmSync(path.join(sdir(data), 'granted.json'), { force: true });
  return runElevated(data, 'uninstall.ps1', UNINSTALL_PS1);
}
// The project folder for the sandbox user (once), and its protected files denied to it (each run: new ones count).
export function prepareFolder(data, root, patterns = PROTECTED_DEFAULT) {
  const f = path.join(sdir(data), 'granted.json');
  const granted = readJson(f) || [];
  const key = path.resolve(root).toLowerCase();
  if (!granted.some((g) => path.resolve(g).toLowerCase() === key)) {
    execFileSync('icacls', [root, '/grant', `${SANDBOX_USER}:(OI)(CI)M`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 60000 });
    fs.writeFileSync(f, JSON.stringify([...granted, root]));
  }
  const denied = protectedFilesIn(root, patterns);
  for (const p of denied) { try { execFileSync('icacls', [p, '/deny', `${SANDBOX_USER}:(R,W,D)`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 }); } catch { /* read-only or gone */ } }
  return denied;
}
const winQuote = (a) => (/^[^\s"]+$/.test(a) && a !== '' ? a : `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`);

// ---------------------------------------------------------------- wrapping a command
// cmd/args: what would run; cwd: the project folder (or inside it). Returns { cmd, args, input, osSandbox, note }:
// the command run through the sandbox, or why it cannot be.
export function wrapCommand({ data, root, cwd, cmd, args, password, noNetwork = false, patterns = PROTECTED_DEFAULT, runner }) {
  if (process.platform === 'win32') {
    if (!password) return { error: 'The Windows sandbox user is not set up (Settings → Permissions → Operating system sandbox → Set up).' };
    const denied = prepareFolder(data, root, patterns);
    const argline = args.map(winQuote).join(' ');
    return { cmd: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', runner, '-Cwd', cwd, '-ParentPid', String(process.pid)], input: `${JSON.stringify({ user: SANDBOX_USER, password, file: cmd, argline })}\n`, osSandbox: true, denied };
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
