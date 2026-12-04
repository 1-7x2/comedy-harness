// Keys at rest. API keys, web search keys and MCP servers' variables and headers are written to settings.json
// encrypted with Windows' DPAPI (Data Protection API, for this Windows user only, with Comedy Harness's own
// entropy), as "dpapi:<base64>". In memory they are plain, so nothing else changes. Another Windows user, another
// PC or a copied settings.json cannot read them (keys are never exported anyway).
// DPAPI is reached through Windows PowerShell's ProtectedData class (no native module): one PowerShell per batch, and
// only when there is something new to seal or something to unseal at start. Off Windows, keys stay plain text.
import { spawn } from 'node:child_process';

export const PREFIX = 'dpapi:';
export const sealingAvailable = () => process.platform === 'win32' && process.env.COMEDY_PLAIN_KEYS !== '1';
export const isSealed = (v) => typeof v === 'string' && v.startsWith(PREFIX);
const known = new Map(); // plain -> sealed (so a value is sealed once), sealed -> plain

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$req = [Console]::In.ReadToEnd() | ConvertFrom-Json
$entropy = [Text.Encoding]::UTF8.GetBytes('Comedy Harness keys')
$out = New-Object System.Collections.ArrayList
foreach ($v in @($req.items)) {
  try {
    $bytes = [Convert]::FromBase64String([string]$v)
    if ($req.mode -eq 'seal') { $r = [Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, 'CurrentUser') }
    else { $r = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $entropy, 'CurrentUser') }
    [void]$out.Add([Convert]::ToBase64String($r))
  } catch { [void]$out.Add('') }
}
ConvertTo-Json -InputObject @($out.ToArray()) -Compress
`;
// One PowerShell for a batch. Everything crosses as base64 (ASCII), whatever the console code page.
function dpapi(mode, items) {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], { windowsHide: true });
    let out = ''; let err = '';
    const timer = setTimeout(() => { try { ps.kill(); } catch { /* gone */ } reject(new Error('DPAPI timed out')); }, 20000);
    ps.stdout.on('data', (d) => { out += d; });
    ps.stderr.on('data', (d) => { err += d; });
    ps.on('error', (e) => { clearTimeout(timer); reject(e); });
    ps.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error(err.trim().split('\n')[0] || `PowerShell exit code ${code}`)); return; }
      try { const arr = JSON.parse(out.trim() || '[]'); resolve(Array.isArray(arr) ? arr : [arr]); } catch (e) { reject(e); }
    });
    ps.stdin.end(JSON.stringify({ mode, items }));
  });
}

// Plain values -> sealed ones ("" stays ""). Values sealed before come from memory.
export async function seal(values) {
  if (!sealingAvailable()) return values;
  const todo = [...new Set(values.filter((v) => typeof v === 'string' && v && !isSealed(v) && !known.has(v)))];
  if (todo.length) {
    const res = await dpapi('seal', todo.map((v) => Buffer.from(v, 'utf8').toString('base64')));
    todo.forEach((v, i) => { if (res[i]) { const s = PREFIX + res[i]; known.set(v, s); known.set(s, v); } });
  }
  return values.map((v) => (typeof v === 'string' && v && !isSealed(v) ? known.get(v) || v : v));
}
// Sealed values -> plain ones. One that cannot be read (another user, another PC) comes back as null.
export async function unseal(values) {
  const todo = [...new Set(values.filter((v) => isSealed(v) && !known.has(v)))];
  if (todo.length && sealingAvailable()) {
    const res = await dpapi('unseal', todo.map((v) => v.slice(PREFIX.length)));
    todo.forEach((v, i) => { if (res[i]) { const p = Buffer.from(res[i], 'base64').toString('utf8'); known.set(v, p); known.set(p, v); } });
  }
  return values.map((v) => (isSealed(v) ? (known.has(v) ? known.get(v) : null) : v));
}

// Where the secrets are in the settings object: [obj, key, path] (path names it, like "apiKeys/openai" or
// "mcp/github/env/TOKEN"). Empty values are left out.
export function secretSlots(settings) {
  const slots = [];
  for (const name of ['apiKeys', 'searchKeys']) {
    const group = settings?.[name];
    if (group && typeof group === 'object') for (const k of Object.keys(group)) slots.push([group, k, `${name}/${k}`]);
  }
  for (const srv of settings?.customizations?.mcpServers || []) {
    for (const part of ['env', 'headers']) {
      const group = srv?.[part];
      if (group && typeof group === 'object') for (const k of Object.keys(group)) slots.push([group, k, `mcp/${srv.name}/${part}/${k}`]);
    }
  }
  // What the user gave a plugin at install (its userConfig): kept sealed, sensitive or not.
  for (const [name, cfg] of Object.entries(settings?.customizations?.pluginConfig || {})) {
    if (cfg && typeof cfg === 'object') for (const k of Object.keys(cfg)) slots.push([cfg, k, `plugin/${name}/${k}`]);
  }
  for (const [key, tok] of Object.entries(settings?.customizations?.mcpOauth || {})) {
    for (const part of ['access_token', 'refresh_token']) if (tok && typeof tok[part] === 'string') slots.push([tok, part, `mcpoauth/${key}/${part}`]);
    if (tok?.client && typeof tok.client.client_secret === 'string') slots.push([tok.client, 'client_secret', `mcpoauth/${key}/client_secret`]);
  }
  return slots.filter(([o, k]) => typeof o[k] === 'string' && o[k]);
}
// The object a path points at in a settings object, made if it is missing (for putting an unreadable key back).
export function slotFor(settings, p) {
  const parts = p.split('/');
  if (parts[0] === 'apiKeys' || parts[0] === 'searchKeys') return [(settings[parts[0]] ||= {}), parts.slice(1).join('/')];
  if (parts[0] === 'mcp') {
    const srv = (settings.customizations?.mcpServers || []).find((x) => x?.name === parts[1]);
    return srv ? [(srv[parts[2]] ||= {}), parts.slice(3).join('/')] : [null, ''];
  }
  if (parts[0] === 'plugin') return [(((settings.customizations ||= {}).pluginConfig ||= {})[parts[1]] ||= {}), parts.slice(2).join('/')];
  if (parts[0] === 'mcpoauth') {
    const tok = ((settings.customizations ||= {}).mcpOauth ||= {})[parts[1]] ||= {};
    return parts[2] === 'client_secret' ? [(tok.client ||= {}), 'client_secret'] : [tok, parts[2]];
  }
  return [null, ''];
}
