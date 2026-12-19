// The operating system's own sandbox for commands in the Sandbox preset (on top of Comedy Harness's rules):
//   Windows  two low-privilege local users created once with a UAC prompt: ComedySandbox (with a Windows Firewall
//            outbound block rule for OS-level network blocking in Off and Allowlist modes) and ComedySandboxNet (for
//            Internet On). Commands launch directly through the native C# helper (lib/sandbox-helper.cs, compiled on
//            demand with csc.exe into comedy-sandbox-<hash>.exe) via CreateProcessWithLogonW + a Job Object with
//            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE so killing the helper instantly stops the whole process tree.
//            Project folders get tracked ACL grants (icacls, per principal) and protected files (.env, keys…) are
//            denied; passwords are random and DPAPI-sealed for this Windows user.
//   Linux    bubblewrap (bwrap): the system read-only, the home folder hidden, only the project writable, protected
//            files hidden, no network when the Internet setting is off.
//   macOS    sandbox-exec with a profile to the same effect.
// Also here: which environment variables look like secrets, and passing, masking or removing them for commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { NETPROXY_LIMITATION_NOTE } from './netproxy.js';
import { findCsc, cachedHelperInfo, compileCsharpHelper } from './csc.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

export const SANDBOX_USER = 'ComedySandbox';
export const SANDBOX_NET_USER = 'ComedySandboxNet';
export const SANDBOX_FW_RULE = 'ComedyHarness-Sandbox-BlockOutbound';
export const SANDBOX_CRED_ENV = 'COMEDY_SANDBOX_CRED';
export const SANDBOX_FIREWALL_NETWORK_NOTE = 'OS-level Windows Firewall outbound block rule enforces Internet Off and blocks direct-socket bypasses in Allowlist mode (loopback remains open for the local allowlist proxy; Internet On runs as ComedySandboxNet).';

const sdir = (data) => path.join(data, 'sandbox');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
const which = (c) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { encoding: 'utf8', windowsHide: true, timeout: 4000 }).status === 0;

// ---------------------------------------------------------------- native Windows C# helper build (async)
const HELPER_PREFIX = 'comedy-sandbox';
export const sandboxHelperSource = () => path.join(THIS_DIR, 'sandbox-helper.cs');
export const sandboxHelperFlags = () => [
  '/nologo',
  '/target:exe',
  '/platform:anycpu',
  '/optimize+',
  '/r:System.dll',
  '/r:System.Core.dll',
  '/r:System.Web.Extensions.dll',
];
export function sandboxHelperInfo({ outDir } = {}) {
  return cachedHelperInfo({
    prefix: HELPER_PREFIX,
    sources: [sandboxHelperSource()],
    flags: sandboxHelperFlags(),
    outDir,
  });
}
export async function buildSandboxHelper({ force = false, outDir } = {}) {
  return compileCsharpHelper({
    prefix: HELPER_PREFIX,
    label: 'comedy-sandbox helper',
    sources: [sandboxHelperSource()],
    flags: sandboxHelperFlags(),
    outDir,
    force,
  });
}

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
const FW_RULES_REG = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules';
const FW_POLICY_REG = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy';

function defaultLocalUserExists(name) {
  try { return spawnSync('net', ['user', name], { windowsHide: true, timeout: 8000 }).status === 0; } catch { return false; }
}

export function parseFirewallRuleString(raw) {
  const text = String(raw || '');
  const m = text.match(/v\d+\.\d+\|[^\r\n]+/i);
  if (!m) return { installed: false, active: false, action: '', dir: '', owner: '' };
  const parts = m[0].split('|');
  let action = '';
  let active = false;
  let dir = '';
  let owner = '';
  // Whose traffic the rule matches is LUAuth (New-NetFirewallRule -LocalUser), an SDDL list such as
  // O:LSD:(A;;CC;;;S-1-5-21-...). LUOwn is only who owns the rule (Store apps); it does not pick whose traffic is blocked.
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim().toLowerCase();
    const v = part.slice(eq + 1).trim();
    if (k === 'action') action = v;
    else if (k === 'active') active = v.toUpperCase() === 'TRUE';
    else if (k === 'dir') dir = v;
    else if (k === 'luauth') owner = (/\(A;[^;]*;CC;;;(S-1-5-[\d-]+)\)/i.exec(v) || [])[1] || '';
  }
  const ok = active && action.toLowerCase() === 'block' && dir.toLowerCase() === 'out' && /^S-1-5-\d+/i.test(owner);
  return { installed: true, active: ok, action, dir, owner };
}

function defaultCheckFirewallRule(ruleName = SANDBOX_FW_RULE, expectedSid = '') {
  try {
    const r = spawnSync('reg', ['query', FW_RULES_REG, '/v', ruleName], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    if (r.status !== 0) return { installed: false, active: false, owner: '' };
    const parsed = parseFirewallRuleString(r.stdout || '');
    const sidMatch = !expectedSid || parsed.owner.toUpperCase() === String(expectedSid).trim().toUpperCase();
    return { ...parsed, active: !!(parsed.active && sidMatch) };
  } catch {
    return { installed: false, active: false, owner: '' };
  }
}

function defaultCheckFirewallEnabled() {
  try {
    const r = spawnSync('reg', ['query', FW_POLICY_REG, '/s', '/v', 'EnableFirewall'], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    if (r.status !== 0) return false;
    const vals = [...String(r.stdout || '').matchAll(/EnableFirewall\s+REG_DWORD\s+0x([0-9a-f]+)/gi)].map((m) => parseInt(m[1], 16));
    return vals.length > 0 && vals.every((v) => v === 1);
  } catch {
    return false;
  }
}

// The Windows answers (net user ×2, reg query ×2) take about 200 ms of programs the server waits for, and every
// sandboxed command asks: they are kept 30 s, forgotten after Set up / Remove (forgetSandboxStatus), and read fresh
// when Settings asks (fresh: true).
const probeCache = new Map();
const PROBE_TTL = 30000;
const cachedProbe = (key, fn) => {
  const hit = probeCache.get(key);
  if (hit && Date.now() - hit.at < PROBE_TTL) return hit.value;
  const value = fn();
  probeCache.set(key, { at: Date.now(), value });
  return value;
};
export function forgetSandboxStatus() { probeCache.clear(); }

export function sandboxStatus(data, {
  platform = process.platform,
  fresh = false,
  userExists = defaultLocalUserExists,
  checkFirewallRule = defaultCheckFirewallRule,
  checkFirewallEnabled = defaultCheckFirewallEnabled,
  hasCsc = () => !!findCsc(),
  helperBuilt = () => { try { return sandboxHelperInfo().exists; } catch { return false; } },
} = {}) {
  if (platform === 'win32') {
    if (fresh) forgetSandboxStatus();
    // Only the real probes are kept; stand-ins passed in by a check always run.
    if (userExists === defaultLocalUserExists) userExists = (name) => cachedProbe(`user:${name}`, () => defaultLocalUserExists(name));
    if (checkFirewallRule === defaultCheckFirewallRule) checkFirewallRule = (rule, sid) => cachedProbe(`fw:${rule}:${sid}`, () => defaultCheckFirewallRule(rule, sid));
    if (checkFirewallEnabled === defaultCheckFirewallEnabled) checkFirewallEnabled = () => cachedProbe('fw-enabled', defaultCheckFirewallEnabled);
    const j = readJson(path.join(sdir(data), 'sandbox.json'));
    const exists = !!userExists(SANDBOX_USER);
    const netExists = exists ? !!userExists(SANDBOX_NET_USER) : false;
    const fw = exists ? (checkFirewallRule(SANDBOX_FW_RULE, j?.sid || '') || { installed: false, active: false }) : { installed: false, active: false };
    const firewallEnabled = fw.active ? !!checkFirewallEnabled() : false;
    const network = !!(fw.active && firewallEnabled);
    const hasNetUser = !!(netExists && j?.netPassword);
    const built = !!helperBuilt();
    const helperReady = !!(built || hasCsc());
    const needsUpgrade = !!(exists && (!fw.active || !hasNetUser));
    return {
      kind: 'user-helper',
      ready: !!(exists && j?.password && helperReady),
      user: exists ? SANDBOX_USER : '',
      netUser: netExists ? SANDBOX_NET_USER : '',
      installed: exists,
      hasPassword: !!j?.password,
      hasNetUser,
      firewallRule: !!fw.active,
      firewallEnabled,
      network,
      needsUpgrade,
      networkProxy: true,
      networkNote: network ? SANDBOX_FIREWALL_NETWORK_NOTE : NETPROXY_LIMITATION_NOTE,
      helperReady,
      helperBuilt: built,
      trackedGrants: listGrants(data).length,
    };
  }
  if (platform === 'darwin') return { kind: 'sandbox-exec', ready: fs.existsSync('/usr/bin/sandbox-exec'), network: true, networkProxy: true };
  return { kind: 'bwrap', ready: which('bwrap'), network: true, networkProxy: true };
}

// ---------------------------------------------------------------- Windows: sandbox users & firewall rule
const INSTALL_PS1 = `param([string]$Data)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $Data 'sandbox'
$log = Join-Path $dir 'install.log'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
try {
  Add-Type -AssemblyName System.Security
  $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+=?'
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $entropy = [Text.Encoding]::UTF8.GetBytes('Comedy Harness keys')
  $hideKey = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\SpecialAccounts\\UserList'
  New-Item -Path $hideKey -Force | Out-Null

  function Ensure-SandboxUser([string]$Name, [string]$FullName, [string]$Desc) {
    $bytes = New-Object byte[] 40
    $rng.GetBytes($bytes)
    $pw = 'Aa1!' + (-join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] }))
    $sec = ConvertTo-SecureString $pw -AsPlainText -Force
    if (Get-LocalUser -Name $Name -ErrorAction SilentlyContinue) { Set-LocalUser -Name $Name -Password $sec }
    else { New-LocalUser -Name $Name -Password $sec -FullName $FullName -Description $Desc -PasswordNeverExpires -UserMayNotChangePassword -AccountNeverExpires | Out-Null }
    try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $Name -ErrorAction Stop } catch { }
    New-ItemProperty -Path $hideKey -Name $Name -Value 0 -PropertyType DWord -Force | Out-Null
    $sid = (Get-LocalUser -Name $Name).SID.Value
    $sealed = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($pw), $entropy, 'CurrentUser'))
    return @{ name = $Name; sid = $sid; password = "dpapi:$sealed" }
  }

  $off = Ensure-SandboxUser '${SANDBOX_USER}' 'Comedy Harness sandbox' 'Comedy Harness: runs Sandbox-preset commands (outbound network blocked)'
  $on  = Ensure-SandboxUser '${SANDBOX_NET_USER}' 'Comedy Harness sandbox (Internet On)' 'Comedy Harness: runs Sandbox-preset commands with Internet On'

  $ruleName = '${SANDBOX_FW_RULE}'
  Remove-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
  New-NetFirewallRule -Name $ruleName -DisplayName 'Comedy Harness Sandbox (block outbound network)' -Description 'Blocks non-loopback outbound network traffic for ComedySandbox when Internet is Off or Allowlist.' -Direction Outbound -Action Block -Profile Any -Protocol Any -LocalUser "D:(A;;CC;;;$($off.sid))" -Enabled True | Out-Null

  $json = @{
    version = 2
    user = $off.name
    password = $off.password
    sid = $off.sid
    netUser = $on.name
    netPassword = $on.password
    netSid = $on.sid
    firewallRule = $ruleName
    created = (Get-Date).ToString('o')
  } | ConvertTo-Json
  [IO.File]::WriteAllText((Join-Path $dir 'sandbox.json'), $json)
  [IO.File]::WriteAllText($log, 'ok')
} catch { [IO.File]::WriteAllText($log, "error: $($_.Exception.Message)"); exit 1 }
`;
const UNINSTALL_PS1 = `param([string]$Data)
$ErrorActionPreference = 'Continue'
$dir = Join-Path $Data 'sandbox'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Remove-NetFirewallRule -Name '${SANDBOX_FW_RULE}' -ErrorAction SilentlyContinue
foreach ($name in @('${SANDBOX_USER}', '${SANDBOX_NET_USER}')) {
  $u = Get-LocalUser -Name $name -ErrorAction SilentlyContinue
  if ($u) {
    $sid = $u.SID.Value
    Remove-LocalUser -Name $name
    Get-CimInstance Win32_UserProfile | Where-Object { $_.SID -eq $sid } | Remove-CimInstance -ErrorAction SilentlyContinue
  }
  Remove-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\SpecialAccounts\\UserList' -Name $name -ErrorAction SilentlyContinue
}
Remove-Item (Join-Path $dir 'sandbox.json') -ErrorAction SilentlyContinue
Remove-Item (Join-Path $dir 'runner.ps1') -ErrorAction SilentlyContinue
[IO.File]::WriteAllText((Join-Path $dir 'install.log'), 'removed')
`;
// Runs a script as administrator: Windows shows its UAC prompt, which the user answers. Resolves to the script's log.
function runElevated(data, name, body) {
  const dir = sdir(data);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, `﻿${body}`);
  fs.rmSync(path.join(dir, 'install.log'), { force: true });
  const q = (s) => s.replace(/['\u2018-\u201b]/g, '$&$&');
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
export const installSandbox = (data) => runElevated(data, 'install.ps1', INSTALL_PS1).finally(forgetSandboxStatus);

// ---------------------------------------------------------------- Windows ACL grant tracking & cleanup (Step 37)
const grantsFile = (data) => path.join(sdir(data), 'grants.json');
const legacyGrantedFile = (data) => path.join(sdir(data), 'granted.json');
const normKey = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
const normPrincipal = (principal = SANDBOX_USER) => String(principal || SANDBOX_USER).trim().replace(/^\*/, '').toLowerCase() || SANDBOX_USER.toLowerCase();
export function icaclsPrincipal(principal = SANDBOX_USER) {
  const p = String(principal || SANDBOX_USER).trim() || SANDBOX_USER;
  if (/^S-1-\d+/i.test(p)) return `*${p}`;
  return p;
}
const grantKey = (root, principal = SANDBOX_USER) => `${normKey(root)}|${normPrincipal(principal)}`;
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
    const principal = String(g.principal || SANDBOX_USER).trim() || SANDBOX_USER;
    const k = grantKey(g.root, principal);
    map.set(k, {
      root: path.resolve(String(g.root)),
      principal,
      deniedFiles: Array.isArray(g.deniedFiles) ? [...new Set(g.deniedFiles.map((f) => path.resolve(String(f))))] : [],
      pid: Number(g.pid) || 0,
      grantedAt: Number(g.grantedAt) || 0,
      lastUsedAt: Number(g.lastUsedAt) || 0,
    });
  }
  // Merge legacy granted.json (string[] from older versions) under SANDBOX_USER so stray grants get cleaned up too.
  const legacy = readJson(legacyGrantedFile(data));
  if (Array.isArray(legacy)) {
    for (const d of legacy) {
      if (typeof d !== 'string' || !d.trim()) continue;
      const k = grantKey(d, SANDBOX_USER);
      if (!map.has(k)) map.set(k, { root: path.resolve(d), principal: SANDBOX_USER, deniedFiles: [], pid: 0, grantedAt: 0, lastUsedAt: 0 });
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
  fs.writeFileSync(grantsFile(data), JSON.stringify({ version: 2, grants }, null, 2));
  fs.writeFileSync(legacyGrantedFile(data), JSON.stringify([...new Set(grants.map((g) => g.root))]));
}

export function listGrants(data) {
  return data ? readGrants(data) : [];
}

export async function uninstallSandbox(data, { exec = execFileSync } = {}) {
  // Remove tracked folder/file ACL grants first (this user's own rights are enough), then remove the users & firewall rule (admin).
  cleanupSandboxGrants(data, { exec, forceAll: true, platform: 'win32' });
  try { return await runElevated(data, 'uninstall.ps1', UNINSTALL_PS1); } finally { forgetSandboxStatus(); }
}

// Grant the project folder to a sandbox principal (tracked in DATA/sandbox/grants.json) and deny protected files.
export function prepareFolder(data, root, patterns = PROTECTED_DEFAULT, { exec = execFileSync, pid = process.pid, principal = SANDBOX_USER } = {}) {
  const absRoot = path.resolve(root);
  const princ = String(principal || SANDBOX_USER).trim() || SANDBOX_USER;
  const aclPrinc = icaclsPrincipal(princ);
  const key = grantKey(absRoot, princ);
  const grants = readGrants(data);
  let entry = grants.find((g) => grantKey(g.root, g.principal) === key);
  if (!entry) {
    exec('icacls', [absRoot, '/grant', `${aclPrinc}:(OI)(CI)M`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 60000 });
    entry = { root: absRoot, principal: princ, deniedFiles: [], pid, grantedAt: Date.now(), lastUsedAt: Date.now() };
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
      exec('icacls', [absP, '/deny', `${aclPrinc}:(R,W,D)`, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 });
      if (!deniedSet.has(normKey(absP))) {
        deniedSet.add(normKey(absP));
        entry.deniedFiles.push(absP);
      }
    } catch { /* read-only or gone */ }
  }
  writeGrants(data, grants);
  return denied;
}

// Remove the ACL entries prepareFolder() added for one folder (optionally scoped to one principal).
export function revokeFolder(data, root, { exec = execFileSync, principal = null } = {}) {
  const absRoot = path.resolve(root);
  const rootKey = normKey(absRoot);
  const targetPrinc = principal ? normPrincipal(principal) : '';
  const grants = readGrants(data);
  const matches = grants.filter((g) => normKey(g.root) === rootKey && (!targetPrinc || normPrincipal(g.principal) === targetPrinc));
  if (!matches.length) return { root: absRoot, removed: false, principals: [], errors: [] };
  const errors = [];
  const removedPrincipals = [];
  for (const entry of matches) {
    const aclPrinc = icaclsPrincipal(entry.principal || SANDBOX_USER);
    for (const p of entry.deniedFiles || []) {
      try { exec('icacls', [p, '/remove', aclPrinc, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 }); }
      catch (e) { errors.push(`${p}: ${e?.message || e}`); }
    }
    try { exec('icacls', [entry.root, '/remove', aclPrinc, '/T', '/C', '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 120000 }); }
    catch (e) { errors.push(`${entry.root}: ${e?.message || e}`); }
    removedPrincipals.push(entry.principal || SANDBOX_USER);
  }
  const remaining = grants.filter((g) => !(normKey(g.root) === rootKey && (!targetPrinc || normPrincipal(g.principal) === targetPrinc)));
  writeGrants(data, remaining);
  return { root: absRoot, removed: true, principals: removedPrincipals, errors };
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
    const aclPrinc = icaclsPrincipal(entry.principal || SANDBOX_USER);
    for (const p of entry.deniedFiles || []) {
      try { exec('icacls', [p, '/remove', aclPrinc, '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 20000 }); }
      catch (e) { errors.push(`${p}: ${e?.message || e}`); }
    }
    try { exec('icacls', [entry.root, '/remove', aclPrinc, '/T', '/C', '/Q'], { windowsHide: true, stdio: 'ignore', timeout: 120000 }); }
    catch (e) { errors.push(`${entry.root}: ${e?.message || e}`); }
    cleaned.push(entry.root);
  }
  writeGrants(data, remaining);
  return { cleaned, kept, errors };
}

// Verify with icacls that no sandbox user or AppContainer SID ACEs remain on a folder (or extra files like .env).
export function verifyFolderAclClean(root, {
  exec = execFileSync,
  principals = [SANDBOX_USER, SANDBOX_NET_USER],
  extraPaths = [],
} = {}) {
  const targets = [path.resolve(root), ...extraPaths.map((p) => path.resolve(p))].filter((p) => fs.existsSync(p));
  const findings = [];
  const patterns = [
    /S-1-15-2-\d+/i,
    ...principals.filter(Boolean).map((p) => {
      const bare = String(p).trim().replace(/^\*/, '');
      return new RegExp(`(?:^|[\\\\\\s])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?::|\\s|$)`, 'i');
    }),
  ];
  for (const target of targets) {
    try {
      const out = String(exec('icacls', [target], { encoding: 'utf8', windowsHide: true, timeout: 15000 }) || '');
      for (const line of out.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || /^Successfully processed/i.test(trimmed)) continue;
        if (patterns.some((re) => re.test(trimmed))) findings.push(`${target}: ${trimmed}`);
      }
    } catch (e) {
      findings.push(`${target}: icacls failed (${e?.message || e})`);
    }
  }
  return { clean: findings.length === 0, findings };
}

const winQuote = (a) => (/^[^\s"]+$/.test(a) && a !== '' ? a : `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`);

// ---------------------------------------------------------------- wrapping a command
// cmd/args: what would run; cwd: the project folder (or inside it). Returns { cmd, args, env, osSandbox, principal, denied }:
// the command run through the sandbox, or why it cannot be.
export function wrapCommand({
  data,
  root,
  cwd,
  cmd,
  args = [],
  user = SANDBOX_USER,
  password,
  helper = '',
  noNetwork = false,
  patterns = PROTECTED_DEFAULT,
  env = null,
  parentPid = process.pid,
  exec = execFileSync,
}) {
  if (process.platform === 'win32') {
    if (!password) return { error: 'The Windows sandbox user is not set up (Settings → Permissions → Operating System Sandbox → Set Up).' };
    if (!helper) return { error: 'The Windows sandbox helper binary is not ready yet.' };
    const principal = String(user || SANDBOX_USER).trim() || SANDBOX_USER;
    const denied = prepareFolder(data, root, patterns, { exec, principal });
    // Batch scripts (.cmd/.bat) must be launched via cmd.exe when using CreateProcessWithLogonW.
    let targetCmd = cmd;
    let targetArgs = Array.isArray(args) ? [...args] : [];
    if (/\.(cmd|bat)$/i.test(String(cmd || ''))) {
      const cmdline = [cmd, ...targetArgs].map(winQuote).join(' ');
      targetCmd = process.env.ComSpec || 'cmd.exe';
      targetArgs = ['/d', '/s', '/c', cmdline];
    }
    const helperArgs = ['run', '--cwd', cwd];
    if (parentPid > 0) helperArgs.push('--parent-pid', String(parentPid));
    const helperEnv = {};
    if (env && typeof env === 'object') {
      for (const [k, v] of Object.entries(env)) {
        if (!k || v === undefined || v === null) continue;
        helperArgs.push('--env', `${k}=${String(v)}`);
        helperEnv[k] = String(v);
      }
    }
    helperArgs.push('--', targetCmd, ...targetArgs);
    const credPayload = Buffer.from(JSON.stringify({
      user: principal,
      domain: process.env.COMPUTERNAME || '',
      password,
    }), 'utf8').toString('base64');
    helperEnv[SANDBOX_CRED_ENV] = credPayload;
    return { cmd: helper, args: helperArgs, env: helperEnv, osSandbox: true, principal, denied };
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
