// Keys at rest. API keys, web search keys and MCP servers' variables and headers are written to settings.json
// sealed with the platform's native OS keyring (Step 38):
//   - Windows: DPAPI (Data Protection API via PowerShell ProtectedData) -> "dpapi:<base64>"
//   - macOS:   Keychain (via `security` CLI, stdin interactive mode)    -> "keychain:<id>"
//   - Linux:   Secret Service (via `secret-tool` / libsecret, stdin)    -> "secret:<id>"
// When no OS keyring is available (e.g. Linux without `secret-tool`), Comedy Harness surfaces an explicit warning
// instead of silently storing plaintext.
// Also here: best-effort POSIX startup process hardening (umask, file modes, Linux coredump_filter / prlimit).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export const PREFIX = 'dpapi:';
export const KEYCHAIN_PREFIX = 'keychain:';
export const SECRET_TOOL_PREFIX = 'secret:';
export const ANDROID_PREFIX = 'android:'; // Comedy Chat: Android's own key store, handed over by android/web/engine.js
const phoneLock = () => (process.env.COMEDY_PHONE === '1' && globalThis.__comedyLock) || null;
const ALL_PREFIXES = [PREFIX, KEYCHAIN_PREFIX, SECRET_TOOL_PREFIX, ANDROID_PREFIX];
const KEYRING_SERVICE = 'comedy-harness';

const known = new Map(); // plain -> sealed (so a value is sealed once), sealed -> plain
let warnedPlain = false;
const KEYRING_COOLDOWN_MS = 5 * 60 * 1000; // avoid blocking every save for 15 s when Keychain / Secret Service doesn't answer
let keyringDown = null; // { backend, at, error }

function activeKeyringDown(backend, cooldownMs = KEYRING_COOLDOWN_MS) {
  if (!keyringDown || keyringDown.backend !== backend) return null;
  if (Date.now() - keyringDown.at >= cooldownMs) { keyringDown = null; return null; }
  return keyringDown;
}

const isKeyringTimeout = (e) => e?.code === 'ETIMEDOUT' || /timed out/i.test(String(e?.message || ''));

function markKeyringDown(backend, err) {
  keyringDown = { backend, at: Date.now(), error: String(err?.message || err || 'keyring unresponsive') };
}

export function clearSecretCache() {
  known.clear();
  warnedPlain = false;
  keyringDown = null;
}

export const isSealed = (v) => typeof v === 'string' && ALL_PREFIXES.some((p) => v.startsWith(p));

function findBinaryOnPath(name, env = process.env, platform = process.platform) {
  const pathVal = env.PATH || env.Path || env.path || '';
  const dirs = String(pathVal).split(path.delimiter).filter(Boolean);
  if (platform === 'darwin' && process.platform === 'darwin' && !dirs.includes('/usr/bin')) dirs.push('/usr/bin');
  const exts = process.platform === 'win32' ? ['.cmd', '.bat', '.exe', ''] : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, `${name}${ext}`);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) return full;
      } catch { /* next */ }
    }
  }
  return '';
}

function detectKeyring({ platform = process.platform, env = process.env } = {}) {
  if (env.COMEDY_PLAIN_KEYS === '1') {
    return {
      available: false,
      backend: 'none',
      platform,
      binary: '',
      warning: 'Key sealing is off (COMEDY_PLAIN_KEYS=1): saved API keys and tokens are stored in plaintext in settings.json.',
    };
  }
  if (phoneLock()) return { available: true, backend: 'android', platform, binary: '', warning: '' };
  if (platform === 'win32') {
    return { available: true, backend: 'dpapi', platform, binary: 'powershell.exe', warning: '' };
  }
  if (platform === 'darwin') {
    const bin = findBinaryOnPath('security', env, platform);
    if (bin) return { available: true, backend: 'keychain', platform, binary: bin, warning: '' };
    return {
      available: false,
      backend: 'none',
      platform,
      binary: '',
      warning: 'macOS’s “security” program wasn’t found on PATH, so saved API keys and tokens are stored in plaintext in settings.json.',
    };
  }
  const bin = findBinaryOnPath('secret-tool', env, platform);
  if (bin) return { available: true, backend: 'secret-tool', platform, binary: bin, warning: '' };
  return {
    available: false,
    backend: 'none',
    platform,
    binary: '',
    warning: '“secret-tool” (libsecret) wasn’t found on PATH, so saved API keys and tokens are stored in plaintext in settings.json. Install libsecret-tools (and a Secret Service daemon) to protect them.',
  };
}

export function keyringStatus({ platform = process.platform, env = process.env, cooldownMs = KEYRING_COOLDOWN_MS } = {}) {
  const st = detectKeyring({ platform, env });
  const down = st.available ? activeKeyringDown(st.backend, cooldownMs) : null;
  if (down) {
    const label = st.backend === 'keychain' ? 'macOS Keychain' : st.backend === 'secret-tool' ? 'Secret Service (secret-tool)' : 'Windows DPAPI';
    return {
      available: false,
      backend: st.backend,
      platform: st.platform,
      binary: st.binary,
      unresponsive: true,
      warning: `${label} did not respond (${down.error}), so new API keys and tokens are temporarily stored in plaintext in settings.json.`,
    };
  }
  return st;
}

export const sealingAvailable = (opts = {}) => keyringStatus(opts).available;

export function warnIfPlaintext(opts = {}, log = console.warn) {
  const st = keyringStatus(opts);
  if (!st.available && !warnedPlain) {
    warnedPlain = true;
    log(`[secrets] WARNING: ${st.warning}`);
  }
  return st;
}

// Line by line and with .NET only, because every start with saved keys waits for this: PowerShell's own JSON commands
// load whole modules first, and reading to the end of the input means waiting until this process has time to end it.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
[void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a')
$in = [Console]::In
$entropy = [Text.Encoding]::UTF8.GetBytes('Comedy Harness keys')
$seal = $in.ReadLine() -eq 'seal'
for ($left = [int]$in.ReadLine(); $left -gt 0; $left--) {
  try {
    $bytes = [Convert]::FromBase64String($in.ReadLine())
    if ($seal) { $r = [Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, 'CurrentUser') }
    else { $r = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $entropy, 'CurrentUser') }
    [Console]::Out.WriteLine([Convert]::ToBase64String($r))
  } catch { [Console]::Out.WriteLine('') }
}
`;
// One PowerShell for a batch: the mode, how many, then one per line, and one answer per line. Everything crosses as
// base64 (ASCII), whatever the console code page.
function dpapi(mode, items, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], { windowsHide: true });
    let out = ''; let err = '';
    const timer = setTimeout(() => { try { ps.kill(); } catch { /* gone */ } reject(new Error('DPAPI timed out')); }, timeout);
    ps.stdout.on('data', (d) => { out += d; });
    ps.stderr.on('data', (d) => { err += d; });
    ps.on('error', (e) => { clearTimeout(timer); reject(e); });
    ps.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error(err.trim().split('\n')[0] || `PowerShell exit code ${code}`)); return; }
      const lines = out.split(/\r?\n/);
      if (lines.length > items.length) resolve(lines.slice(0, items.length)); else reject(new Error('PowerShell stopped before the last key'));
    });
    ps.stdin.on('error', () => { /* it ended early: its exit code says so */ });
    ps.stdin.end(`${[mode, items.length, ...items.map((v) => v.replace(/\s+/g, ''))].join('\n')}\n`);
  });
}

// Absolute cmd.exe from the host environment: the child env may carry a restricted PATH (e.g. tests with
// mock keyring binaries), which must not decide whether the .cmd wrapper itself can start.
const winCmdExe = () => process.env.ComSpec || process.env.comspec || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');

function runKeyringTool(bin, args, { stdin = '', env = process.env, timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
    const child = isBatch
      ? spawn(winCmdExe(), ['/d', '/s', '/c', bin, ...args], { env, windowsHide: true })
      : spawn(bin, args, { env, windowsHide: true });
    let out = ''; let err = '';
    const timer = setTimeout(() => {
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => { try { child.kill(); } catch { /* gone */ } }).unref();
        } else {
          child.kill('SIGKILL');
        }
      } catch { /* gone */ }
      try { child.stdout?.destroy(); child.stderr?.destroy(); child.stdin?.destroy(); } catch { /* gone */ }
      reject(new Error(`${path.basename(bin)} timed out`));
    }, timeout);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.stdin.on('error', () => { /* it ended early: its exit code says so */ });
    if (stdin !== null) child.stdin.end(stdin);
  });
}

// Long ones (the token of a sign-in) in pieces: "security -i" reads 4096 letters of a line and "secret-tool" 8192, and one key
// that was too long left all of them in plain text. The name says how many: <id>.3 is <id>, <id>.2 and <id>.3.
const PIECE = 3000;
const piecesOf = (b64) => b64.match(new RegExp(`.{1,${PIECE}}`, 'g')) || [''];
const accountsOf = (id) => { const m = /^([0-9a-f]{32})\.([1-9]\d?)$/.exec(id); return m ? Array.from({ length: Number(m[2]) }, (_, i) => (i ? `${m[1]}.${i + 1}` : m[1])) : [id]; };

async function macKeychainSeal(bin, plainValues, env, timeout) {
  const results = [];
  for (const plain of plainValues) {
    const id = crypto.randomBytes(16).toString('hex');
    const b64 = Buffer.from(plain, 'utf8').toString('base64');
    // Interactive mode (`security -i`) reads the command from stdin so the secret never appears in `ps` argv.
    const pieces = piecesOf(b64); const name = pieces.length > 1 ? `${id}.${pieces.length}` : id;
    for (const [i, account] of accountsOf(name).entries()) {
      const line = `add-generic-password -U -s ${KEYRING_SERVICE} -a ${account} -w ${pieces[i]}\n`;
      const r = await runKeyringTool(bin, ['-i'], { stdin: line, env, ...(timeout ? { timeout } : {}) });
      if (r.code !== 0) throw new Error((r.err || r.out || `security exited with ${r.code}`).trim().split('\n')[0]);
    }
    const sealed = KEYCHAIN_PREFIX + name;
    known.set(`keychain:${plain}`, sealed);
    known.set(sealed, plain);
    results.push(sealed);
  }
  return results;
}

// '' when one of them is missing.
async function allPieces(id, read) {
  let out = ''; for (const account of accountsOf(id)) { const r = await read(account); if (r.code !== 0 || !r.out.trim()) return ''; out += r.out.trim(); }
  return out;
}

async function macKeychainUnseal(bin, sealedValues, env, timeout) {
  const results = [];
  for (const sealed of sealedValues) {
    const id = sealed.slice(KEYCHAIN_PREFIX.length);
    if (!/^[a-zA-Z0-9._-]{4,128}$/.test(id)) { results.push(null); continue; }
    const b64 = await allPieces(id, (account) => runKeyringTool(bin, ['find-generic-password', '-s', KEYRING_SERVICE, '-a', account, '-w'], { stdin: '', env, ...(timeout ? { timeout } : {}) }));
    if (!b64) { results.push(null); continue; }
    try { results.push(Buffer.from(b64, 'base64').toString('utf8')); } catch { results.push(null); }
  }
  return results;
}

async function linuxSecretSeal(bin, plainValues, env, timeout) {
  const results = [];
  for (const plain of plainValues) {
    const id = crypto.randomBytes(16).toString('hex');
    const b64 = Buffer.from(plain, 'utf8').toString('base64');
    const pieces = piecesOf(b64); const name = pieces.length > 1 ? `${id}.${pieces.length}` : id;
    for (const [i, account] of accountsOf(name).entries()) {
      const r = await runKeyringTool(bin, ['store', '--label', 'Comedy Harness', 'service', KEYRING_SERVICE, 'account', account], { stdin: pieces[i], env, ...(timeout ? { timeout } : {}) });
      if (r.code !== 0) throw new Error((r.err || r.out || `secret-tool exited with ${r.code}`).trim().split('\n')[0]);
    }
    const sealed = SECRET_TOOL_PREFIX + name;
    known.set(`secret-tool:${plain}`, sealed);
    known.set(sealed, plain);
    results.push(sealed);
  }
  return results;
}

async function linuxSecretUnseal(bin, sealedValues, env, timeout) {
  const results = [];
  for (const sealed of sealedValues) {
    const id = sealed.slice(SECRET_TOOL_PREFIX.length);
    if (!/^[a-zA-Z0-9._-]{4,128}$/.test(id)) { results.push(null); continue; }
    const b64 = await allPieces(id, (account) => runKeyringTool(bin, ['lookup', 'service', KEYRING_SERVICE, 'account', account], { stdin: '', env, ...(timeout ? { timeout } : {}) }));
    if (!b64) { results.push(null); continue; }
    try { results.push(Buffer.from(b64, 'base64').toString('utf8')); } catch { results.push(null); }
  }
  return results;
}

// Replace values that are already sealed in memory without touching the OS keyring, so previously sealed keys
// are never downgraded to plaintext if sealing a newly added key fails or the keyring is cooling down.
export function sealCached(values, opts = {}) {
  const env = opts.env || process.env;
  const det = detectKeyring({ platform: opts.platform || process.platform, env });
  if (!det.backend || det.backend === 'none') return values;
  const cachePrefix = `${det.backend}:`;
  return values.map((v) => (typeof v === 'string' && v && !isSealed(v) ? known.get(cachePrefix + v) || v : v));
}

// Plain values -> sealed ones ("" stays ""). Values sealed before come from memory.
export async function seal(values, opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const st = keyringStatus({ platform, env, cooldownMs: opts.cooldownMs });
  if (!st.available) {
    const cached = sealCached(values, { platform, env });
    if (cached.some((v) => typeof v === 'string' && v && !isSealed(v))) warnIfPlaintext({ platform: st.platform, env, cooldownMs: opts.cooldownMs }, opts.warn || console.warn);
    return cached;
  }
  const cachePrefix = `${st.backend}:`;
  const todo = [...new Set(values.filter((v) => typeof v === 'string' && v && !isSealed(v) && !known.has(cachePrefix + v)))];
  if (todo.length) {
    try {
      if (st.backend === 'dpapi') {
        const res = await dpapi('seal', todo.map((v) => Buffer.from(v, 'utf8').toString('base64')), opts.timeout);
        todo.forEach((v, i) => { if (res[i]) { const s = PREFIX + res[i]; known.set(cachePrefix + v, s); known.set(s, v); } });
      } else if (st.backend === 'android') {
        for (const v of todo) { const s = ANDROID_PREFIX + phoneLock().lock(v); known.set(cachePrefix + v, s); known.set(s, v); }
      } else if (st.backend === 'keychain') {
        await macKeychainSeal(st.binary, todo, env, opts.timeout);
      } else if (st.backend === 'secret-tool') {
        await linuxSecretSeal(st.binary, todo, env, opts.timeout);
      }
    } catch (e) {
      if (st.backend !== 'android' && isKeyringTimeout(e)) markKeyringDown(st.backend, e);
      throw e;
    }
  }
  return values.map((v) => (typeof v === 'string' && v && !isSealed(v) ? known.get(cachePrefix + v) || v : v));
}

// Sealed values -> plain ones. One that cannot be read (another user, another PC, another OS keyring) comes back as null.
// One call after the other: the server's then finds in memory what unsealAhead is reading at that moment.
let turn = Promise.resolve();
export function unseal(values, opts = {}) {
  const mine = turn.then(() => unsealNow(values, opts));
  turn = mine.catch(() => {});
  return mine;
}
// The saved keys of a settings file, read before the server asks for them. It takes most of a second on Windows, about
// as long as reading server.js, so the desktop app and the terminal start both at once (electron/main.js, cli.js).
export async function unsealAhead(file) {
  try { await unseal(secretSlots(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))).map(([o, k]) => o[k])); } catch { /* no file yet, or the server says what is wrong with it */ }
}
async function unsealNow(values, opts) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const st = keyringStatus({ platform, env, cooldownMs: opts.cooldownMs });
  const todo = [...new Set(values.filter((v) => isSealed(v) && !known.has(v)))];
  if (todo.length && st.available) {
    const dpapiTodo = todo.filter((v) => v.startsWith(PREFIX));
    const macTodo = todo.filter((v) => v.startsWith(KEYCHAIN_PREFIX));
    const linuxTodo = todo.filter((v) => v.startsWith(SECRET_TOOL_PREFIX));
    try {
      if (st.backend === 'android') for (const v of todo.filter((x) => x.startsWith(ANDROID_PREFIX))) { try { const p = phoneLock().open(v.slice(ANDROID_PREFIX.length)); known.set(v, p); known.set(`android:${p}`, v); } catch { /* locked on another phone, or its key is gone: it counts as missing */ } }
      if (dpapiTodo.length && st.backend === 'dpapi') {
        const res = await dpapi('unseal', dpapiTodo.map((v) => v.slice(PREFIX.length)), opts.timeout);
        dpapiTodo.forEach((v, i) => { if (res[i]) { const p = Buffer.from(res[i], 'base64').toString('utf8'); known.set(v, p); known.set(`dpapi:${p}`, v); } });
      }
      if (macTodo.length && st.backend === 'keychain') {
        const res = await macKeychainUnseal(st.binary, macTodo, env, opts.timeout);
        macTodo.forEach((v, i) => { if (res[i] != null) { known.set(v, res[i]); known.set(`keychain:${res[i]}`, v); } });
      }
      if (linuxTodo.length && st.backend === 'secret-tool') {
        const res = await linuxSecretUnseal(st.binary, linuxTodo, env, opts.timeout);
        linuxTodo.forEach((v, i) => { if (res[i] != null) { known.set(v, res[i]); known.set(`secret-tool:${res[i]}`, v); } });
      }
    } catch (e) {
      if (st.backend !== 'android' && isKeyringTimeout(e)) markKeyringDown(st.backend, e);
      throw e;
    }
  }
  return values.map((v) => (isSealed(v) ? (known.has(v) ? known.get(v) : null) : v));
}

// Best-effort POSIX process hardening on startup: cheap, synchronous steps only (no native modules here).
// Restricts file creation umask, tightens DATA dir permissions, and disables Linux core dumps where possible.
// Note: PR_SET_DUMPABLE via prctl() and RLIMIT_CORE=0 on macOS need code inside this process, so lib/nodump.js
// builds and loads a tiny C addon for that right after this function (server.js); a launcher cannot do it,
// because execve resets "dumpable" and the core limit is per-process.
export function hardenProcess({ platform = process.platform, dataDir = '', env = process.env } = {}) {
  const result = { applied: false, platform, measures: [], skipped: [] };
  if (platform === 'win32') {
    result.skipped.push('POSIX hardening not applicable on Windows');
    return result;
  }
  // 1. Restrict newly created files to owner-only (0600 files / 0700 dirs)
  try {
    if (process.platform !== 'win32' && typeof process.umask === 'function') {
      process.umask(0o077);
      result.measures.push('umask(0077)');
      result.applied = true;
    } else if (process.platform === 'win32') {
      result.skipped.push('umask skipped on Windows host');
    }
  } catch (e) { result.skipped.push(`umask: ${e.message}`); }

  // 2. Tighten DATA directory permissions to 0700 (owner only)
  if (dataDir) {
    try {
      if (fs.existsSync(dataDir)) {
        if (process.platform !== 'win32') {
          fs.chmodSync(dataDir, 0o700);
          result.measures.push('chmod-data(0700)');
          result.applied = true;
        } else {
          result.skipped.push('chmod-data skipped on Windows host');
        }
      }
    } catch (e) { result.skipped.push(`chmod-data: ${e.message}`); }
  }

  // 3. Linux: disable anonymous memory in core dumps via /proc/self/coredump_filter and RLIMIT_CORE=0 via prlimit
  if (platform === 'linux') {
    if (process.platform === 'linux') {
      try {
        if (fs.existsSync('/proc/self/coredump_filter')) {
          fs.writeFileSync('/proc/self/coredump_filter', '0');
          result.measures.push('coredump_filter=0');
          result.applied = true;
        }
      } catch (e) { result.skipped.push(`coredump_filter: ${e.message}`); }
    }
    const prlimit = findBinaryOnPath('prlimit', env, platform);
    if (prlimit) {
      try {
        const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(prlimit);
        const r = isBatch
          ? spawnSync(winCmdExe(), ['/d', '/s', '/c', prlimit, '--core=0', `--pid=${process.pid}`], { encoding: 'utf8', timeout: 2000, windowsHide: true, env })
          : spawnSync(prlimit, ['--core=0', `--pid=${process.pid}`], { encoding: 'utf8', timeout: 2000, windowsHide: true, env });
        if (r.status === 0) { result.measures.push('prlimit(--core=0)'); result.applied = true; }
        else result.skipped.push(`prlimit exit ${r.status}`);
      } catch (e) { result.skipped.push(`prlimit: ${e.message}`); }
    } else {
      result.skipped.push('prlimit not on PATH');
    }
  } else {
    result.skipped.push('RLIMIT_CORE/PR_SET_DUMPABLE handled by lib/nodump.js (native addon)');
  }
  return result;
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
  // Provider sign-ins (lib/provideroauth.js): the secret of the user's own OAuth app, and the tokens it gave.
  for (const [id, cfg] of Object.entries(settings?.providerOAuth || {})) if (cfg && typeof cfg.clientSecret === 'string') slots.push([cfg, 'clientSecret', `provoauth/${id}/clientSecret`]);
  for (const [id, tok] of Object.entries(settings?.oauthTokens || {})) for (const part of ['access_token', 'refresh_token']) if (tok && typeof tok[part] === 'string') slots.push([tok, part, `provtoken/${id}/${part}`]);
  // The variables of an environment (lib/environments.js): tokens and passwords are kept there too.
  for (const env of Array.isArray(settings?.environments) ? settings.environments : []) {
    if (env?.id && env.envVars && typeof env.envVars === 'object') for (const k of Object.keys(env.envVars)) slots.push([env.envVars, k, `env/${env.id}/${k}`]);
  }
  // On a phone: the key for the PC whose models it uses (lib/pclink.js).
  if (settings?.pcLink && typeof settings.pcLink === 'object') slots.push([settings.pcLink, 'token', 'pclink/token']);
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
  if (parts[0] === 'env') {
    const env = (Array.isArray(settings.environments) ? settings.environments : []).find((x) => x?.id === parts[1]);
    return env ? [(env.envVars ||= {}), parts.slice(2).join('/')] : [null, ''];
  }
  if (parts[0] === 'pclink') return settings.pcLink ? [settings.pcLink, 'token'] : [null, ''];
  if (parts[0] === 'provoauth') return [((settings.providerOAuth ||= {})[parts[1]] ||= {}), parts[2]];
  if (parts[0] === 'provtoken') return [((settings.oauthTokens ||= {})[parts[1]] ||= {}), parts[2]];
  return [null, ''];
}
