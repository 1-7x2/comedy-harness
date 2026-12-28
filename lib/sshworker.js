// Persistent SSH JSON-RPC worker for Comedy Harness (Step 26).
// Windows OpenSSH has no ControlMaster, so instead of spawning a new `ssh` per tool call,
// this opens one long-lived SSH channel running a tiny line-delimited JSON-RPC 2.0 worker
// streamed over stdin at startup (`node` when available remotely, or POSIX `sh -s` fallback).
// Supports capability handshake, concurrent request multiplexing, streaming exec chunks,
// per-request timeouts/cancellation, idle teardown, and automatic fallback to per-call `sshRun`.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import readline from 'node:readline';

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const home = (p) => (p === '/~' ? '~' : p.startsWith('/~/') ? p.slice(1) : p);
const qp = (rp) => (rp === '~' ? '"$HOME"' : rp.startsWith('~/') ? `"$HOME"/${q(rp.slice(2))}` : q(rp));
const rootQ = (r) => qp(home(r.root));

export const WORKER_END_MARKER = '\n__COMEDY_END__\n';

// Tiny ~250-byte bootstrap passed to `node -e`: reads the full worker script from stdin until
// WORKER_END_MARKER, then runs it while forwarding any buffered trailing bytes (first RPC lines).
export const NODE_LOADER = `let s='';process.stdin.setEncoding('utf8');const on=c=>{s+=c;const i=s.indexOf('\\n__COMEDY_END__\\n');if(i>=0){process.stdin.removeListener('data',on);new Function('require','process','__rest',s.slice(0,i))(require,process,s.slice(i+16));}};process.stdin.on('data',on);`;

// Self-contained Node JSON-RPC 2.0 worker streamed once over stdin at channel startup.
// Methods: stat, read, write, remove, move, list, search, exec, ping, shutdown.
// Notifications out: ready, chunk. Notifications in: cancel.
export const NODE_WORKER_SRC = `'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'dist', 'build']);
const running = new Map();

function send(obj) {
  try { process.stdout.write(JSON.stringify(obj) + '\\n'); } catch {}
}
function ok(id, result) { send({ jsonrpc: '2.0', id, result }); }
function fail(id, code, message, data) {
  const err = { code, message: String(message || 'error') };
  if (data !== undefined) err.data = data;
  send({ jsonrpc: '2.0', id, error: err });
}

function hasCmd(name) {
  try {
    const bin = process.platform === 'win32' ? 'where' : 'sh';
    const args = process.platform === 'win32' ? [name] : ['-c', 'command -v ' + name + ' >/dev/null 2>&1'];
    return spawnSync(bin, args, { stdio: 'ignore', timeout: 2000, windowsHide: true }).status === 0;
  } catch { return false; }
}

const CAPS = {
  read: true,
  write: true,
  remove: true,
  move: true,
  list: true,
  search: true,
  exec: true,
  stat: true,
  rg: hasCmd('rg'),
  bwrap: process.platform === 'linux' && hasCmd('bwrap'),
};

function resolveP(p) {
  let s = String(p == null || p === '' ? '.' : p).replace(/\\\\/g, '/').trim() || '.';
  if (s === '~') return os.homedir();
  if (s.startsWith('~/')) return path.join(os.homedir(), s.slice(2));
  if (s.startsWith('/~/')) return path.join(os.homedir(), s.slice(3));
  if (path.isAbsolute(s)) return path.normalize(s);
  return path.resolve(ROOT, s);
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

async function doStat(params) {
  const target = resolveP(params.path);
  try {
    const st = await fsp.stat(target);
    return { exists: true, isDir: st.isDirectory(), isFile: st.isFile(), size: st.size, mtimeMs: st.mtimeMs, ino: st.ino, dev: st.dev, path: target };
  } catch (e) {
    if (e && e.code === 'ENOENT') return { exists: false, isDir: false, isFile: false, size: 0, mtimeMs: 0, path: target };
    throw e;
  }
}

async function doRead(params) {
  const target = resolveP(params.path);
  const maxBytes = Number(params.maxBytes) || 20 * 1024 * 1024;
  let st;
  try { st = await fsp.stat(target); } catch (e) {
    if (e && e.code === 'ENOENT') { const er = new Error('ENOENT'); er.code = 'ENOENT'; throw er; }
    throw e;
  }
  if (st.isDirectory()) { const er = new Error('EISDIR'); er.code = 'EISDIR'; throw er; }
  if (st.size > maxBytes) return { cut: true, size: st.size, content: '', isBinary: false };
  const buf = await fsp.readFile(target);
  if (params.raw) return { cut: false, size: buf.length, base64: buf.toString('base64') };
  if (isBinary(buf)) return { cut: false, size: buf.length, content: '', isBinary: true };
  return { cut: false, size: buf.length, content: buf.toString('utf8'), isBinary: false };
}

async function doWrite(params) {
  const target = resolveP(params.path);
  const content = typeof params.base64 === 'string' ? Buffer.from(params.base64, 'base64') : Buffer.from(String(params.content ?? ''), 'utf8');
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, content);
  return { bytes: content.length, path: target };
}

async function doMove(params) {
  const from = resolveP(params.from); const to = resolveP(params.to);
  await fsp.mkdir(path.dirname(to), { recursive: true });
  try { await fsp.rename(from, to); } catch (e) {
    if (!e || e.code !== 'EXDEV') throw e;
    await fsp.copyFile(from, to); await fsp.rm(from, { force: true });
  }
  return { ok: true };
}

async function doRemove(params) {
  const target = resolveP(params.path);
  await fsp.rm(target, { force: true });
  return { ok: true };
}

async function doList(params) {
  const dir = resolveP(params.path);
  const maxD = Math.max(1, Math.min(4, Math.round(Number(params.depth)) || 1));
  const st = await fsp.stat(dir);
  if (!st.isDirectory()) { const er = new Error('ENOTDIR'); er.code = 'ENOTDIR'; throw er; }
  const out = [];
  async function walk(cur, rel, d) {
    if (d > maxD || out.length >= 500) return;
    let ents;
    try { ents = await fsp.readdir(cur, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (out.length >= 500) break;
      if (IGNORE_DIRS.has(ent.name)) continue;
      const r2 = rel ? rel + '/' + ent.name : ent.name;
      if (ent.isDirectory()) {
        out.push(r2 + '/');
        if (d < maxD) await walk(path.join(cur, ent.name), r2, d + 1);
      } else {
        out.push(r2);
      }
    }
  }
  await walk(dir, '', 1);
  out.sort();
  return { entries: out.slice(0, 500) };
}

function globToRegex(glob) {
  const parts = String(glob || '').split(/[,\\s]+/).filter(Boolean).map((g) => g.replace(/^\\*\\*\\//, ''));
  if (!parts.length) return null;
  const alts = parts.map((p) => p.replace(/[.+^\${}()|[\\]\\\\]/g, '\\\\$&').replace(/\\*/g, '.*').replace(/\\?/g, '.'));
  return new RegExp('^(' + alts.join('|') + ')$', 'i');
}

async function doSearch(params) {
  const pattern = String(params.pattern || '');
  if (!pattern) throw new Error('pattern is required');
  const base = resolveP(params.path);
  const maxHits = Math.max(1, Math.min(500, Number(params.maxHits) || 300));
  const globStr = String(params.glob || '').trim();

  if (CAPS.rg) {
    const args = ['--no-heading', '--line-number', '--color', 'never', '-i', '--max-count', '50', '--glob', '!.git', '--glob', '!node_modules', '--glob', '!.venv'];
    if (globStr) {
      for (const g of globStr.split(/[,\\s]+/).filter(Boolean)) args.push('--glob', g);
    }
    args.push('-e', pattern, '--', base);
    const matches = await new Promise((resolve) => {
      const child = spawn('rg', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let out = '';
      child.stdout.on('data', (d) => { if (out.length < 512 * 1024) out += d.toString('utf8'); });
      child.on('error', () => resolve(null));
      child.on('close', (code) => {
        if (code === 2 && !out) { resolve(null); return; } // a pattern rg can't read
        const lines = out.trim() ? out.trim().split(/\\r?\\n/).slice(0, maxHits) : [];
        const normBase = base.replace(/\\\\/g, '/').replace(/\\/$/, '') + '/';
        resolve(lines.map((l) => {
          const n = l.replace(/\\\\/g, '/');
          return n.startsWith(normBase) ? n.slice(normBase.length) : n;
        }));
      });
    });
    if (matches !== null) return { matches, engine: 'rg' };
  }

  let rx;
  try { rx = new RegExp(pattern, 'i'); } catch {
    rx = new RegExp(pattern.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&'), 'i');
  }
  const globRx = globToRegex(globStr);
  const matches = [];
  async function scanFile(full, rel) {
    if (matches.length >= maxHits) return;
    if (globRx && !globRx.test(path.basename(full))) return;
    let st;
    try { st = await fsp.stat(full); } catch { return; }
    if (st.size > 4 * 1024 * 1024) return;
    let buf;
    try { buf = await fsp.readFile(full); } catch { return; }
    if (isBinary(buf)) return;
    const lines = buf.toString('utf8').split(/\\r?\\n/);
    for (let i = 0; i < lines.length && matches.length < maxHits; i++) {
      if (rx.test(lines[i])) matches.push(rel + ':' + (i + 1) + ':' + lines[i].slice(0, 500));
    }
  }
  async function walk(cur, rel) {
    if (matches.length >= maxHits) return;
    let ents;
    try { ents = await fsp.readdir(cur, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (matches.length >= maxHits) break;
      if (IGNORE_DIRS.has(ent.name)) continue;
      const full = path.join(cur, ent.name);
      const r2 = rel ? rel + '/' + ent.name : ent.name;
      if (ent.isDirectory()) await walk(full, r2);
      else await scanFile(full, r2);
    }
  }
  const st = await fsp.stat(base);
  if (st.isDirectory()) await walk(base, '');
  else await scanFile(base, path.basename(base));
  return { matches, engine: 'js' };
}

function killChild(ch) {
  if (!ch) return;
  if (process.platform === 'win32' && (ch.exitCode !== null || ch.signalCode !== null)) return; // (its number may be somebody else's by now)
  if (process.platform === 'win32' && ch.pid) {
    try { spawnSync('taskkill', ['/pid', String(ch.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 3000 }); } catch {}
  }
  // The whole group: sh alone would end, and what it started would go on.
  else if (ch.pid) { try { process.kill(-ch.pid, 'SIGTERM'); setTimeout(() => { try { process.kill(-ch.pid, 'SIGKILL'); } catch {} }, 2000).unref(); } catch {} }
  try { ch.kill(); } catch {}
}

function doExec(id, params) {
  const command = String(params.command || '');
  if (!command.trim()) return Promise.reject(new Error('command is required'));
  const cwd = params.cwd ? resolveP(params.cwd) : ROOT;
  const timeout = Math.min(Math.max(Number(params.timeout) || 120000, 500), 1800000);
  const maxBytes = Number(params.maxBytes) || 30 * 1024 * 1024;
  const env = { ...process.env };
  if (params.envVars && typeof params.envVars === 'object') {
    for (const [k, v] of Object.entries(params.envVars)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) env[k] = String(v);
    }
  }
  const useBwrap = !!params.sandbox && CAPS.bwrap;
  let spawnFn;
  if (useBwrap) {
    const args = ['--ro-bind', '/', '/', '--bind', ROOT, ROOT, '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--unshare-pid', '--die-with-parent', '--chdir', cwd, '--', 'sh', '-c', command];
    spawnFn = () => spawn('bwrap', args, { cwd, env, detached: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } else if (process.platform === 'win32') {
    spawnFn = () => spawn(command, { shell: true, cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } else {
    spawnFn = () => spawn('sh', ['-c', command], { cwd, env, detached: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  }
  return new Promise((resolve, reject) => {
    const child = spawnFn();
    running.set(id, child);
    const half = Math.floor(maxBytes / 2); const out = []; const last = []; let kept = 0; let lastLen = 0; const err = [];
    const outText = new StringDecoder('utf8'); const errText = new StringDecoder('utf8');
    let size = 0; let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      running.delete(id);
      fn(v);
    };
    child.stdout.on('data', (d) => {
      size += d.length;
      if (kept < half) { out.push(d); kept += d.length; } // the beginning and the end are kept: errors come last
      else { last.push(d); lastLen += d.length; while (last.length > 1 && lastLen - last[0].length >= half) lastLen -= last.shift().length; }
      send({ jsonrpc: '2.0', method: 'chunk', params: { id, stream: 'stdout', text: outText.write(d) } });
    });
    child.stderr.on('data', (d) => {
      err.push(d);
      send({ jsonrpc: '2.0', method: 'chunk', params: { id, stream: 'stderr', text: errText.write(d) } });
    });
    const timer = setTimeout(() => {
      killChild(child);
      finish(reject, new Error('Timed out after ' + Math.round(timeout / 1000) + ' s.'));
    }, timeout);
    child.on('error', (e) => finish(reject, e));
    child.on('close', (code) => {
      finish(resolve, {
        code: code == null ? 1 : code,
        stdout: Buffer.concat(size > maxBytes ? out.concat(Buffer.from('\\n…[' + (size - kept - lastLen) + ' bytes in the middle not kept]…\\n'), last) : out.concat(last)).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        cut: size > maxBytes,
        sandboxed: useBwrap,
      });
    });
    child.stdin.on('error', () => {});
    if (params.input64 != null) child.stdin.end(Buffer.from(params.input64, 'base64'));
    else if (params.input != null) child.stdin.end(String(params.input));
    else child.stdin.end();
  });
}

async function handle(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.method === 'cancel') {
    const cid = msg.params && msg.params.id;
    const ch = running.get(cid);
    if (ch) { killChild(ch); running.delete(cid); }
    return;
  }
  const id = msg.id;
  if (id === undefined) return;
  const p = msg.params || {};
  try {
    let res;
    switch (msg.method) {
      case 'ping': res = { ok: true, pid: process.pid, cwd: ROOT }; break;
      case 'stat': res = await doStat(p); break;
      case 'read': res = await doRead(p); break;
      case 'write': res = await doWrite(p); break;
      case 'remove': res = await doRemove(p); break;
      case 'move': res = await doMove(p); break;
      case 'list': res = await doList(p); break;
      case 'search': res = await doSearch(p); break;
      case 'exec': res = await doExec(id, p); break;
      case 'shutdown': ok(id, { ok: true }); setTimeout(() => process.exit(0), 10); return;
      default: fail(id, -32601, 'Method not found: ' + msg.method); return;
    }
    ok(id, res);
  } catch (e) {
    fail(id, -32000, e && e.message ? e.message : String(e), e && e.code ? { code: e.code } : undefined);
  }
}

let buf = typeof __rest === 'string' ? __rest : '';
function drain() {
  let idx;
  while ((idx = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    handle(msg);
  }
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { buf += chunk; drain(); });
process.stdin.on('end', () => {
  for (const ch of running.values()) killChild(ch);
  process.exit(0);
});

send({
  jsonrpc: '2.0',
  method: 'ready',
  params: {
    version: 1,
    runtime: 'node',
    pid: process.pid,
    cwd: ROOT,
    home: os.homedir(),
    platform: process.platform,
    capabilities: CAPS,
  },
});
drain();
`;

// Minimal POSIX `sh -s` fallback worker for remote hosts without Node.js.
// Handles `ping` and `exec` over one persistent channel (host executes read/write/list/search
// using `exec` scripts through the same channel, avoiding a new ssh handshake per call!).
export const SH_WORKER_SRC = `
_b64() { base64 | tr -d '\\n\\r'; }
_d64() { printf '%s' "$1" | base64 -d 2>/dev/null || printf '%s' "$1" | base64 -D 2>/dev/null; }
_has_bwrap=false; command -v bwrap >/dev/null 2>&1 && _has_bwrap=true
_has_rg=false; command -v rg >/dev/null 2>&1 && _has_rg=true
printf '{"jsonrpc":"2.0","method":"ready","params":{"version":1,"runtime":"sh","pid":%s,"cwd":"%s","capabilities":{"exec":true,"rg":%s,"bwrap":%s}}}\\n' "$$" "$(pwd | sed 's/\\\\/\\\\\\\\/g;s/"/\\\\"/g')" "$_has_rg" "$_has_bwrap"
while IFS= read -r _line; do
  case "$_line" in
    *"\\"method\\":\\"ping\\""*)
      _id=$(printf '%s' "$_line" | sed -n 's/.*"id":\\([0-9][0-9]*\\).*/\\1/p')
      printf '{"jsonrpc":"2.0","id":%s,"result":{"ok":true,"pid":%s}}\\n' "$_id" "$$"
      ;;
    *"\\"method\\":\\"shutdown\\""*)
      _id=$(printf '%s' "$_line" | sed -n 's/.*"id":\\([0-9][0-9]*\\).*/\\1/p')
      printf '{"jsonrpc":"2.0","id":%s,"result":{"ok":true}}\\n' "$_id"
      exit 0
      ;;
    *"\\"method\\":\\"exec_b64\\""*)
      _id=$(printf '%s' "$_line" | sed -n 's/.*"id":\\([0-9][0-9]*\\).*/\\1/p')
      _cmd64=$(printf '%s' "$_line" | sed -n 's/.*"cmd64":"\\([^"]*\\)".*/\\1/p')
      _in64=$(printf '%s' "$_line" | sed -n 's/.*"in64":"\\([^"]*\\)".*/\\1/p')
      _to=$(mktemp 2>/dev/null || echo "/tmp/ch_out_$$_$_id")
      _te=$(mktemp 2>/dev/null || echo "/tmp/ch_err_$$_$_id")
      _script=$(_d64 "$_cmd64")
      if [ -n "$_in64" ]; then
        _d64 "$_in64" | sh -c "$_script" >"$_to" 2>"$_te"
      else
        sh -c "$_script" </dev/null >"$_to" 2>"$_te"
      fi
      _rc=$?
      _o64=$(_b64 <"$_to")
      _e64=$(_b64 <"$_te")
      rm -f -- "$_to" "$_te"
      printf '{"jsonrpc":"2.0","id":%s,"result":{"code":%s,"stdout64":"%s","stderr64":"%s"}}\\n' "$_id" "$_rc" "$_o64" "$_e64"
      ;;
    *)
      _id=$(printf '%s' "$_line" | sed -n 's/.*"id":\\([0-9][0-9]*\\).*/\\1/p')
      [ -n "$_id" ] && printf '{"jsonrpc":"2.0","id":%s,"error":{"code":-32601,"message":"unsupported in sh worker"}}\\n' "$_id"
      ;;
  esac
done
`;

// Build the remote ssh bootstrap command line for starting the persistent worker.
export function buildWorkerBootstrap(r, { envVars = {}, workerMode = 'auto' } = {}) {
  const exports = envVars && typeof envVars === 'object'
    ? Object.entries(envVars)
      .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
      .map(([k, v]) => `export ${k}=${q(String(v))};`)
      .join(' ')
    : '';
  const cdPart = `cd ${rootQ(r)} 2>/dev/null || { echo "comedy: the project folder ${r.root.replace(/[^\w./~-]/g, '')} is not there" >&2; exit 97; };`;
  const envPart = exports ? ` ${exports}` : '';
  if (workerMode === 'node') {
    return `${cdPart}${envPart} printf "COMEDY_READY node\\n"; exec node -e "${NODE_LOADER}"`;
  }
  if (workerMode === 'sh') {
    return `${cdPart}${envPart} printf "COMEDY_READY sh\\n"; exec sh -s`;
  }
  return `${cdPart}${envPart} if command -v node >/dev/null 2>&1; then printf "COMEDY_READY node\\n"; exec node -e "${NODE_LOADER}"; else printf "COMEDY_READY sh\\n"; exec sh -s; fi`;
}

// Create one persistent multiplexed SSH JSON-RPC worker connection.
export function createSshWorker(r, opts = {}) {
  const args = ['-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20', '-o', 'LogLevel=ERROR'];
  if (!opts.askpass) args.push('-o', 'BatchMode=yes');
  if (r.port) args.push('-p', String(r.port));
  const remoteCmd = buildWorkerBootstrap(r, { envVars: opts.envVars, workerMode: opts.workerMode || 'auto' });
  args.push(r.user ? `${r.user}@${r.host}` : r.host, remoteCmd);

  const bin = opts.ssh || process.env.COMEDY_SSH || 'ssh';
  const [cmd, pre] = /\.m?js$/i.test(bin) ? [process.execPath, [bin]] : [bin, []];
  const child = spawn(cmd, [...pre, ...args], {
    windowsHide: true,
    env: { ...process.env, ...(opts.askpass?.env || {}) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin.on('error', () => {});

  let alive = true;
  let nextId = 1;
  let capabilities = null;
  let info = null;
  let scriptSent = false;
  let stderrBuf = '';
  const pending = new Map();
  let lastUsed = Date.now();
  const idleMs = opts.idleTimeout ?? 5 * 60 * 1000;
  let idleTimer = null;

  const bumpIdle = () => {
    lastUsed = Date.now();
    if (idleTimer) clearTimeout(idleTimer);
    if (idleMs > 0 && alive) {
      idleTimer = setTimeout(() => {
        if (pending.size === 0) close();
        else bumpIdle();
      }, idleMs);
      idleTimer.unref?.();
    }
  };

  function failAll(err) {
    for (const [id, p] of pending) {
      clearTimeout(p.timer);
      p.cleanup?.();
      p.reject(err);
      pending.delete(id);
    }
  }

  function close() {
    if (!alive) return;
    alive = false;
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    try { child.stdin.end(); } catch { /* gone */ }
    try { child.kill(); } catch { /* gone */ }
    failAll(Object.assign(new Error('SSH worker closed'), { transport: true }));
  }

  let readyResolve; let readyReject; let readyDone = false;
  const readyPromise = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
  const hsTimeout = setTimeout(() => {
    if (!readyDone) {
      readyDone = true;
      close();
      readyReject(Object.assign(new Error(`SSH worker handshake timed out on ${r.host}`), { transport: true, handshake: true }));
    }
  }, opts.handshakeTimeout || 15000);
  hsTimeout.unref?.();

  child.stderr.on('data', (d) => {
    if (stderrBuf.length < 4000) stderrBuf += d.toString('utf8');
  });

  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (!scriptSent && (trimmed === 'COMEDY_READY node' || trimmed === 'COMEDY_READY sh')) {
      scriptSent = true;
      const mode = trimmed.endsWith('node') ? 'node' : 'sh';
      try {
        if (mode === 'node') child.stdin.write(`${NODE_WORKER_SRC}${WORKER_END_MARKER}`);
        else child.stdin.write(`${SH_WORKER_SRC}\n`);
      } catch (e) {
        if (!readyDone) { readyDone = true; clearTimeout(hsTimeout); readyReject(Object.assign(e, { transport: true, handshake: true })); }
        close();
      }
      return;
    }
    if (!trimmed.startsWith('{')) return;
    let msg;
    try { msg = JSON.parse(trimmed); } catch { return; }

    if (msg.method === 'ready' && msg.params) {
      if (!readyDone) {
        readyDone = true;
        clearTimeout(hsTimeout);
        info = msg.params;
        capabilities = msg.params.capabilities || {};
        bumpIdle();
        readyResolve(client);
      }
      return;
    }

    if (msg.method === 'chunk' && msg.params) {
      const p = pending.get(msg.params.id);
      if (p?.onChunk) p.onChunk(String(msg.params.text || ''), msg.params.stream || 'stdout');
      bumpIdle();
      return;
    }

    if (msg.id !== undefined && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(p.timer);
      p.cleanup?.();
      bumpIdle();
      if (msg.error) {
        const e = new Error(msg.error.message || 'Remote worker error');
        e.rpcCode = msg.error.code;
        e.data = msg.error.data;
        p.reject(e);
      } else {
        p.resolve(msg.result);
      }
    }
  });

  child.on('error', (e) => {
    alive = false;
    clearTimeout(hsTimeout);
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    const err = Object.assign(e.code === 'ENOENT' ? new Error('ssh isn’t installed on this PC (Windows: Settings → Optional features → OpenSSH Client).') : e, { transport: true });
    if (!readyDone) { readyDone = true; readyReject(Object.assign(err, { handshake: true })); }
    failAll(err);
  });

  child.on('close', (code) => {
    alive = false;
    clearTimeout(hsTimeout);
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    const detail = stderrBuf.trim().slice(0, 400);
    const err = Object.assign(
      new Error(code === 97 ? (detail.replace(/^comedy: /, '') || 'The project folder is not there.') : `SSH worker exited (${code})${detail ? `: ${detail}` : ''}`),
      { transport: true, exitCode: code },
    );
    if (!readyDone) { readyDone = true; readyReject(Object.assign(err, { handshake: true })); }
    failAll(err);
  });

  function call(method, params = {}, callOpts = {}) {
    if (!alive) return Promise.reject(Object.assign(new Error('SSH worker is not running'), { transport: true }));
    const id = nextId++;
    const timeout = callOpts.timeout || 120000;
    bumpIdle();
    return new Promise((resolve, reject) => {
      const sendCancel = () => {
        if (!alive) return;
        try { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'cancel', params: { id } })}\n`); } catch { /* gone */ }
      };
      const timer = setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        cleanup();
        sendCancel();
        reject(Object.assign(new Error(`Remote ${method} timed out after ${Math.round(timeout / 1000)} s.`), { timedOut: true }));
      }, timeout);
      timer.unref?.();
      const onAbort = () => {
        if (!pending.has(id)) return;
        pending.delete(id);
        clearTimeout(timer);
        cleanup();
        sendCancel();
        reject(Object.assign(new Error(`Remote ${method} was aborted.`), { aborted: true }));
      };
      const cleanup = () => callOpts.signal?.removeEventListener('abort', onAbort);
      if (callOpts.signal?.aborted) {
        clearTimeout(timer);
        reject(Object.assign(new Error(`Remote ${method} was aborted.`), { aborted: true }));
        return;
      }
      callOpts.signal?.addEventListener('abort', onAbort, { once: true });
      pending.set(id, { resolve, reject, timer, onChunk: callOpts.onChunk, cleanup });
      try {
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      } catch (e) {
        pending.delete(id);
        clearTimeout(timer);
        cleanup();
        reject(Object.assign(e, { transport: true }));
      }
    });
  }

  // Run an arbitrary shell script through either the `node` or `sh` persistent worker.
  let busy = false; // the sh worker does one thing after the other
  async function execScript(script, callOpts = {}) {
    if (info?.runtime === 'sh') {
      if (busy) throw Object.assign(new Error('The connection is busy with another command'), { transport: true }); // (this one gets an ssh of its own)
      const vars = Object.entries(callOpts.envVars || {}).filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k)).map(([k, v]) => `export ${k}=${q(String(v))}; `).join('');
      const cmd64 = Buffer.from(`${vars}${String(script || '')}`, 'utf8').toString('base64');
      const in64 = callOpts.input != null ? Buffer.from(callOpts.input).toString('base64') : ''; // text or bytes
      busy = true; let res;
      try { res = await call('exec_b64', { cmd64, in64 }, callOpts); } catch (e) {
        // It still waits for that command and can't be told to stop: the next call starts a new connection.
        if (e?.timedOut || e?.aborted) close();
        if (e?.timedOut) throw Object.assign(new Error(`It timed out: it took longer than ${Math.round((callOpts.timeout || 120000) / 1000)} s and was stopped (the command may still run on the remote computer).`), { timedOut: true });
        throw e;
      } finally { busy = false; }
      const stdout = Buffer.from(res.stdout64 || '', 'base64');
      const stderr = Buffer.from(res.stderr64 || '', 'base64').toString('utf8');
      if (callOpts.onChunk) {
        if (stdout.length) callOpts.onChunk(stdout.toString('utf8'));
        if (stderr) callOpts.onChunk(stderr);
      }
      return { code: res.code ?? 0, stdout, stderr, cut: false };
    }
    const res = await call('exec', {
      command: script,
      cwd: callOpts.cwd,
      timeout: callOpts.timeout,
      maxBytes: callOpts.maxBytes,
      input64: callOpts.input != null ? Buffer.from(callOpts.input).toString('base64') : undefined, // text or bytes
      envVars: callOpts.envVars,
      sandbox: !!callOpts.sandbox,
    }, callOpts);
    return {
      code: res.code ?? 0,
      stdout: Buffer.from(res.stdout || '', 'utf8'),
      stderr: String(res.stderr || ''),
      cut: !!res.cut,
      sandboxed: !!res.sandboxed,
    };
  }

  const client = {
    get alive() { return alive; },
    get info() { return info; },
    get capabilities() { return capabilities || {}; },
    get runtime() { return info?.runtime || ''; },
    get lastUsed() { return lastUsed; },
    ready: readyPromise,
    call,
    execScript,
    close,
  };
  return client;
}

// Connection pool of persistent SSH workers keyed by destination + root + env fingerprint.
export function createSshWorkerPool({ failureCooldownMs = 120000, idleTimeout = 5 * 60 * 1000 } = {}) {
  const workers = new Map(); // key -> { worker, promise }
  const failedAt = new Map(); // key -> timestamp

  const keyFor = (r, opts = {}) => {
    const envHash = opts.envVars && Object.keys(opts.envVars).length
      ? crypto.createHash('sha1').update(JSON.stringify(Object.entries(opts.envVars).sort())).digest('hex').slice(0, 10)
      : '';
    const sshBin = opts.ssh || process.env.COMEDY_SSH || 'ssh';
    return `${r.user}@${r.host}:${r.port}:${r.root}:${opts.workerMode || 'auto'}:${sshBin}:${envHash}`;
  };

  async function get(r, opts = {}) {
    const key = keyFor(r, opts);
    const existing = workers.get(key);
    if (existing) {
      if (existing.worker?.alive) return existing.worker;
      if (existing.promise) {
        try {
          const w = await existing.promise;
          if (w?.alive) return w;
        } catch { /* fall through */ }
      }
      workers.delete(key);
    }
    const failTs = failedAt.get(key);
    if (!opts.forceRetry && failTs && Date.now() - failTs < failureCooldownMs) return null;

    const worker = createSshWorker(r, { ...opts, idleTimeout: opts.idleTimeout ?? idleTimeout });
    const entry = { worker: null, promise: null };
    entry.promise = worker.ready.then(
      (w) => {
        entry.worker = w;
        entry.promise = null;
        failedAt.delete(key);
        return w;
      },
      () => {
        if (workers.get(key) === entry) workers.delete(key);
        failedAt.set(key, Date.now());
        return null;
      },
    );
    workers.set(key, entry);
    return entry.promise;
  }

  function peek(r, opts = {}) {
    const entry = workers.get(keyFor(r, opts));
    return entry?.worker?.alive ? entry.worker : null;
  }

  function closeAll() {
    for (const [, entry] of workers) {
      try { entry.worker?.close(); } catch { /* gone */ }
    }
    workers.clear();
    failedAt.clear();
  }

  function stats() {
    const active = [];
    for (const [k, entry] of workers) {
      if (entry.worker?.alive) active.push({ key: k, runtime: entry.worker.runtime, capabilities: entry.worker.capabilities, lastUsed: entry.worker.lastUsed });
    }
    return { count: active.length, active };
  }

  return { get, peek, closeAll, stats, keyFor };
}

export const defaultSshPool = createSshWorkerPool();
