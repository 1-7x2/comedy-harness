// API keys of cloud model providers for Comedy Agent, in keys.json next to config.json (never in config.json, which the
// app's page gets whole). A key is never put in the page, the logs, GitHub or the environment of the
// checks Comedy Agent runs: only its last four characters are shown.
//   Windows: encrypted with DPAPI for this PC (not for one account: the GitHub runner is a service that runs as
//            LocalSystem and has to read it), in a file only you, SYSTEM and Administrators can open.
//   macOS and Linux: a file only your account can read (0600); the runner is a service of your own account there.
// Each key is kept with the address it is sent to. Node built-ins only.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultConfigPath } from './config.mjs';

const SEALED = 'dpapi-pc:';
const PLAIN = 'plain:';
export const PROVIDER_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const WIRES = ['openai', 'anthropic'];
let tmpCounter = 0;

export function keysPath({ env = process.env, configPath = '' } = {}) {
  return path.join(path.dirname(configPath ? path.resolve(configPath) : defaultConfigPath(env)), 'keys.json');
}

// How keys are protected here, in words for the app and the terminal.
export const keyProtection = (platform = process.platform) => (platform === 'win32'
  ? 'Encrypted with Windows (DPAPI) so it only opens on this PC, in a file only you, SYSTEM (the runner service) and administrators can read.'
  : 'Kept in a file only your account can read (like the GitHub CLI without a keychain). It isn’t encrypted.');

// The letters in $entropy are part of the lock: a key saved with them opens only with them. So they stay as they are, also now
// that the app has another name.
const PS = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$req = [Console]::In.ReadToEnd() | ConvertFrom-Json
$entropy = [Text.Encoding]::UTF8.GetBytes('ComedyAgent keys')
$scope = [Security.Cryptography.DataProtectionScope]::LocalMachine
$bytes = [Convert]::FromBase64String([string]$req.value)
if ($req.mode -eq 'seal') { $r = [Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, $scope) }
else { $r = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $entropy, $scope) }
[Console]::Out.Write([Convert]::ToBase64String($r))
`;
// The value crosses on stdin as base64, so it is never on a command line.
function dpapi(mode, value) {
  return new Promise((resolve, reject) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const ps = spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS], { windowsHide: true });
    let out = ''; let err = '';
    const timer = setTimeout(() => { try { ps.kill(); } catch { /* gone */ } reject(new Error('Windows took too long to encrypt or decrypt the key.')); }, 30000);
    ps.stdout.on('data', (d) => { out += d; });
    ps.stderr.on('data', (d) => { err += d; });
    ps.on('error', (e) => { clearTimeout(timer); reject(e); });
    ps.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && out.trim()) resolve(out.trim());
      else reject(new Error(err.trim().split('\n')[0] || `PowerShell exit code ${code}`));
    });
    ps.stdin.on('error', () => { /* reported by close */ });
    ps.stdin.end(JSON.stringify({ mode, value }));
  });
}
async function seal(key, platform) {
  if (!key) return '';
  if (platform !== 'win32') return PLAIN + key;
  return SEALED + await dpapi('seal', Buffer.from(key, 'utf8').toString('base64'));
}
async function unseal(stored) {
  if (!stored) return '';
  if (stored.startsWith(PLAIN)) return stored.slice(PLAIN.length);
  if (!stored.startsWith(SEALED)) throw new Error('it wasn’t saved by Comedy Agent');
  if (process.platform !== 'win32') throw new Error('it was encrypted on a Windows PC');
  return Buffer.from(await dpapi('unseal', stored.slice(SEALED.length)), 'base64').toString('utf8');
}

function readStore(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return j?.providers && typeof j.providers === 'object' && !Array.isArray(j.providers) ? j.providers : {};
  } catch { return {}; }
}
function writeStore(file, providers, platform) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  try {
    fs.writeFileSync(tmp, '', { mode: 0o600 });
    // The folder's own rules usually say the same already; this holds wherever COMEDY_AGENT_CONFIG points. (S-1-5-18 is
    // SYSTEM and S-1-5-32-544 Administrators, in every language of Windows.)
    if (platform === 'win32' && process.platform === 'win32') {
      spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe'), [tmp, '/inheritance:r', '/grant:r', `${os.userInfo().username}:F`, '*S-1-5-18:F', '*S-1-5-32-544:F'], { windowsHide: true, stdio: 'ignore', timeout: 15000 });
    }
    fs.writeFileSync(tmp, `${JSON.stringify({ version: 1, providers }, null, 2)}\n`);
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* best-effort cleanup */ }
    throw err;
  }
}

// An address a key may go to: https, or http on this PC or a private network (LM Studio, vLLM and the like).
const PRIVATE_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z0-9-]+|[a-z0-9-]+\.local)$/i;
export function cleanBaseUrl(raw) {
  let s = String(raw ?? '').trim();
  if (!s) throw new Error('Type the server’s address first.');
  const gap = /\{[^}]*\}/.exec(s);
  if (gap) throw new Error(`Replace ${gap[0]} in the address with your own value first.`);
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { throw new Error(`“${s.slice(0, 120)}” isn’t an address.`); }
  if (u.username || u.password) throw new Error('The address can’t hold a name or password.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname))) throw new Error('The address has to start with https:// (http:// only works for this PC or your own network), so the key is never sent in the clear.');
  u.search = ''; u.hash = '';
  return u.toString().replace(/\/+$/, '').replace(/\/(?:chat\/completions|models|v1\/messages)$/i, '');
}

const asConnection = (id, c) => ({
  id,
  name: String(c?.name || id).slice(0, 80),
  wire: WIRES.includes(c?.wire) ? c.wire : 'openai',
  baseUrl: String(c?.baseUrl || ''),
  auth: c?.auth === 'api-key' ? 'api-key' : '',
  hint: String(c?.hint || ''),
  hasKey: Boolean(c?.key),
  savedAt: String(c?.savedAt || ''),
});
// The providers with a saved key (never the key itself).
export function listConnections(file) {
  return Object.entries(readStore(file)).filter(([id, c]) => PROVIDER_ID.test(id) && c?.baseUrl).map(([id, c]) => asConnection(id, c)).sort((a, b) => a.name.localeCompare(b.name));
}
export const getConnection = (file, id) => listConnections(file).find((c) => c.id === id) || null;

// A provider's key. Decrypting takes Windows about a second, so it is done once for each saved value.
const opened = new Map();
export async function readKey(file, id) {
  const store = readStore(file);
  const stored = Object.hasOwn(store, id) ? String(store[id]?.key || '') : '';
  if (!opened.has(stored)) opened.set(stored, await unseal(stored));
  return opened.get(stored);
}

export async function saveKey(file, { id, name = '', wire = 'openai', baseUrl, auth = '', key = '' }, { platform = process.platform } = {}) {
  if (!PROVIDER_ID.test(String(id || ''))) throw new Error(`“${String(id).slice(0, 60)}” isn’t a provider.`);
  if (!WIRES.includes(wire)) throw new Error(`Comedy Agent can’t talk to ${name || id} yet.`);
  const k = String(key).trim();
  if (/[^\x21-\x7e]/.test(k)) throw new Error('An API key has no spaces or special characters. Copy it again.');
  const entry = {
    name: String(name || id), wire, baseUrl: cleanBaseUrl(baseUrl), ...(auth === 'api-key' ? { auth } : {}),
    hint: k.length >= 12 ? k.slice(-4) : '', savedAt: new Date().toISOString(), key: await seal(k, platform),
  };
  writeStore(file, { ...readStore(file), [id]: entry }, platform);
  return asConnection(id, entry);
}
export function removeKey(file, id, { platform = process.platform } = {}) {
  const all = readStore(file);
  if (!Object.hasOwn(all, id)) return false;
  delete all[id];
  writeStore(file, all, platform);
  return true;
}
