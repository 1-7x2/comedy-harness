// Terminals for the Terms pane: a real shell through node-pty (ConPTY on Windows), or, until node-pty is installed,
// a plain shell on pipes (commands run, line by line, but full-screen programs do not). node-pty is an npm package
// with prebuilt binaries; it installs into DATA/pty when the user asks (a download).
// Server-side scrollback ring buffers survive page reloads (and optionally server restarts via lib/ptyhost.mjs).
// Writes to user terminals stay user-only; AI tools may only read recent ANSI-stripped output (`recent()`).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { textDecoder } from './cmdoutput.js';

const PTY_VERSION = '1.1.0';
const KEEP = 256 * 1024; // raw replay scrollback ring (bytes) sent when a reloaded page re-attaches
const MAX_RING_LINES = 4000; // cleaned line scrollback ring buffer per terminal
const HOST_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ptyhost.mjs');

// Strip ANSI CSI/OSC/2-byte escape sequences and control noise while preserving newlines and tabs.
export function stripAnsi(text) {
  return String(text ?? '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '') // OSC (titles, hyperlinks)
    .replace(/\x1bP[\s\S]*?\x1b\\/g, '') // DCS
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '') // CSI (SGR colors, cursor moves, erases)
    .replace(/\x1b[()#%][A-Za-z0-9]/g, '') // charset select
    .replace(/\x1b[=>A-Z\\^_]/g, '') // 2-byte ESC
    .replace(/[\x00\x07]/g, ''); // NUL, BEL
}

// Convert raw terminal output into clean, ANSI-stripped lines with carriage-return and backspace handling.
export function cleanTerminalLines(raw, { maxLines = 80, maxChars = 16000 } = {}) {
  const plain = stripAnsi(raw);
  const lines = [];
  let cur = '';
  for (let i = 0; i < plain.length; i++) {
    const ch = plain[i];
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
    } else if (ch === '\r') {
      if (plain[i + 1] === '\n') {
        lines.push(cur);
        cur = '';
        i++;
      } else {
        cur = ''; // progress bar / prompt overwrite
      }
    } else if (ch === '\b' || ch === '\x7f') {
      if (cur.length) cur = cur.slice(0, -1);
    } else {
      cur += ch;
    }
  }
  if (cur.length) lines.push(cur);
  // Drop trailing blank lines only if nothing follows, keeping inner blank lines.
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const totalLines = lines.length;
  const want = Math.max(1, Math.min(500, Math.round(Number(maxLines)) || 80));
  const slice = lines.slice(-want);
  let text = slice.join('\n');
  let truncated = totalLines > slice.length;
  const cap = Math.max(200, Math.min(100000, Math.round(Number(maxChars)) || 16000));
  if (text.length > cap) {
    text = `…[earlier output clipped]\n${text.slice(-(cap - 26))}`;
    truncated = true;
  }
  return { lines: slice, text, totalLines, returnedLines: slice.length, truncated };
}

// Trim a raw terminal buffer to <= maxBytes on a newline boundary so re-attach replay never starts mid-CSI.
function trimRawBuf(buf, maxBytes = KEEP) {
  if (buf.length <= maxBytes) return buf;
  const cut = buf.slice(-maxBytes);
  const nl = cut.indexOf('\n');
  return nl >= 0 && nl < 4096 ? cut.slice(nl + 1) : cut;
}

export function createInProcessTerms(dataDir, { prefix = 'term' } = {}) {
  const dir = path.join(dataDir, 'pty');
  let pty = null; let ptyError = '';
  const loadPty = () => {
    if (pty) return pty;
    if (!fs.existsSync(path.join(dir, 'node_modules', 'node-pty'))) return null;
    try { pty = createRequire(path.join(dir, 'package.json'))('node-pty'); ptyError = ''; } catch (e) { ptyError = e.message; pty = null; }
    return pty;
  };
  const terms = new Map(); // id -> { proc, kind, name, buf, ringLines, pendingLine, listeners, cwd, shell, cols, rows, exited, code, createdAt, lastActivity }
  let seq = 0;
  const shellFor = () => {
    if (process.platform === 'win32') {
      const pwsh = spawnSync('where', ['pwsh'], { encoding: 'utf8', windowsHide: true }).status === 0;
      return { file: pwsh ? 'pwsh.exe' : 'powershell.exe', args: ['-NoLogo'], name: pwsh ? 'PowerShell 7' : 'PowerShell' };
    }
    const sh = process.env.SHELL || '/bin/bash';
    return { file: sh, args: ['-l'], name: path.basename(sh) };
  };
  const emit = (t, msg) => { for (const fn of t.listeners) { try { fn(msg); } catch { /* a closed stream */ } } };
  const appendRing = (t, data) => {
    const clean = stripAnsi(data);
    let cur = t.pendingLine; if (t.cr && clean) { t.cr = false; if (clean[0] !== '\n') cur = ''; }
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (ch === '\n') {
        t.ringLines.push(cur);
        cur = '';
      } else if (ch === '\r') {
        if (clean[i + 1] === '\n') {
          t.ringLines.push(cur);
          cur = '';
          i++;
        } else if (i === clean.length - 1) {
          t.cr = true; // (its "\n" may come with the next piece)
        } else {
          cur = '';
        }
      } else if (ch === '\b' || ch === '\x7f') {
        if (cur.length) cur = cur.slice(0, -1);
      } else {
        cur += ch;
      }
    }
    t.pendingLine = cur;
    if (t.ringLines.length > MAX_RING_LINES) {
      t.ringLines.splice(0, t.ringLines.length - MAX_RING_LINES);
    }
  };
  const add = (t, data) => {
    const s = String(data ?? '');
    t.buf = trimRawBuf(t.buf + s, KEEP);
    t.lastActivity = Date.now();
    appendRing(t, s);
    emit(t, { type: 'data', data: s });
  };
  const metaOf = (id, t) => ({
    id,
    name: t.name,
    kind: t.kind,
    cwd: t.cwd,
    shell: t.shell,
    cols: t.cols,
    rows: t.rows,
    exited: t.exited,
    code: t.code,
    createdAt: t.createdAt,
    lastActivity: t.lastActivity,
    lineCount: t.ringLines.length + (t.pendingLine.trim() ? 1 : 0),
  });
  const resolveTarget = (idOrName) => {
    const q = String(idOrName || '').trim();
    if (!q || q === 'latest' || q === 'active') {
      const all = [...terms.entries()];
      if (!all.length) return null;
      // Prefer the most recently active running terminal; fall back to most recently active exited terminal.
      const running = all.filter(([, t]) => !t.exited);
      const pool = running.length ? running : all;
      pool.sort((a, b) => (b[1].lastActivity || 0) - (a[1].lastActivity || 0));
      return pool[0];
    }
    if (terms.has(q)) return [q, terms.get(q)];
    const ql = q.toLowerCase();
    for (const entry of terms.entries()) {
      const [id, t] = entry;
      if (id.toLowerCase() === ql || t.name.toLowerCase() === ql) return entry;
    }
    for (const entry of terms.entries()) {
      const [, t] = entry;
      if (t.name.toLowerCase().includes(ql) || t.shell.toLowerCase().includes(ql) || t.cwd.toLowerCase().includes(ql)) return entry;
    }
    return null;
  };

  return {
    status() { const p = loadPty(); return { pty: !!p, version: p ? PTY_VERSION : '', error: ptyError, installed: fs.existsSync(path.join(dir, 'node_modules', 'node-pty')) }; },
    list() { return [...terms.entries()].map(([id, t]) => metaOf(id, t)); },
    // run: { file, args, pipeArgs, name, env } another program instead of the shell (ssh/docker/wsl).
    create({ cwd, cols = 100, rows = 30, run = null, name = '' } = {}) {
      const where = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
      const sh = run ? { file: run.file, args: run.args, name: run.name } : shellFor();
      const id = `${prefix}${++seq}`;
      const c = Math.max(20, Math.min(400, Number(cols) || 100));
      const r = Math.max(5, Math.min(200, Number(rows) || 30));
      const label = String(name || '').trim().slice(0, 80) || `${sh.name} · ${where.split(/[\\/]/).pop() || where}`;
      const now = Date.now();
      const t = { kind: '', name: label, buf: '', ringLines: [], pendingLine: '', listeners: new Set(), cwd: where, shell: sh.name, cols: c, rows: r, exited: false, code: null, createdAt: now, lastActivity: now };
      const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...(run?.env || {}) };
      for (const k of ['COMEDY_EMBEDDED', 'ELECTRON_RUN_AS_NODE']) delete env[k];
      const p = loadPty();
      if (p) {
        t.kind = 'pty';
        t.proc = p.spawn(sh.file, sh.args, { name: 'xterm-256color', cols: c, rows: r, cwd: where, env, useConpty: true });
        t.proc.onData((d) => add(t, d));
        t.proc.onExit(({ exitCode }) => { t.exited = true; t.code = exitCode; t.lastActivity = Date.now(); emit(t, { type: 'exit', code: exitCode }); });
        t.write = (d) => t.proc.write(d);
        t.resize = (nc, nr) => {
          t.cols = Math.max(20, Math.min(400, nc)); t.rows = Math.max(5, Math.min(200, nr));
          try { t.proc.resize(t.cols, t.rows); } catch { /* exited */ }
        };
        t.kill = () => { try { t.proc.kill(); } catch { /* gone */ } };
      } else {
        // No node-pty: PowerShell (or the shell) reading commands from a pipe. The page echoes what you type.
        t.kind = 'pipe';
        // Windows: through a cmd that sets UTF-8 first, for the shell and for all it starts (é came as "├⌐").
        const win = process.platform === 'win32'; const own = win && !run;
        const args = run ? run.pipeArgs || run.args : win ? ['/d', '/s', '/c', `"chcp 65001>nul & ${sh.file} -NoLogo -NoProfile -Command -"`] : ['-s'];
        t.proc = spawn(own ? process.env.ComSpec || 'cmd.exe' : sh.file, args, { cwd: where, env, windowsHide: true, windowsVerbatimArguments: own, detached: !win });
        const lines = () => { const read = textDecoder(); let cr = false; return (d) => { const s = read(d); const out = s.replace(/\r?\n/g, (nl, at) => (cr && !at && nl === '\n' ? nl : '\r\n')); if (s) cr = s.endsWith('\r'); return out; }; }; const outText = lines(); const errText = lines(); // (a letter can arrive in two pieces)
        t.proc.stdout.on('data', (d) => add(t, outText(d)));
        t.proc.stderr.on('data', (d) => add(t, `\x1b[31m${errText(d)}\x1b[0m`));
        t.proc.on('error', (e) => { t.exited = true; t.lastActivity = Date.now(); add(t, `${e.message}\r\n`); emit(t, { type: 'exit', code: null }); });
        t.proc.on('exit', (code) => { t.exited = true; t.code = code; t.lastActivity = Date.now(); emit(t, { type: 'exit', code }); });
        t.proc.stdin.on('error', () => {});
        let line = '';
        t.write = (d) => {
          for (const ch of String(d)) {
            if (ch === '\r') { add(t, '\r\n'); t.proc.stdin.write(`${line}\n`); line = ''; }
            else if (ch === '\x7f' || ch === '\b') { if (line) { line = line.slice(0, -1); add(t, '\b \b'); } }
            else if (ch === '\x03') { add(t, '^C\r\n'); line = ''; }
            else if (ch >= ' ') { line += ch; add(t, ch); }
          }
        };
        t.resize = (nc, nr) => { t.cols = Math.max(20, Math.min(400, nc)); t.rows = Math.max(5, Math.min(200, nr)); };
        // With what runs in it: a server started here went on when its tab was closed.
        t.kill = (closing) => {
          if (t.exited) return; const tree = ['/pid', String(t.proc.pid), '/T', '/F'];
          if (win && closing) spawnSync('taskkill', tree, { windowsHide: true, stdio: 'ignore', timeout: 5000 }); // (Comedy Harness closes: nothing runs after it)
          else if (win) { try { spawn('taskkill', tree, { windowsHide: true, stdio: 'ignore' }).on('error', () => t.proc.kill()).unref(); return; } catch { /* below */ } }
          else { try { process.kill(-t.proc.pid, 'SIGHUP'); return; } catch { /* below */ } }
          try { t.proc.kill(); } catch { /* gone */ }
        };
        add(t, `\x1b[90m${sh.name} without a real terminal (install terminal support for full-screen programs and colors).\x1b[0m\r\n${run ? '' : `${where}> `}`); // (another computer: not a folder of this one)
      }
      terms.set(id, t);
      return metaOf(id, t);
    },
    write(id, data) { const t = terms.get(id); if (!t || t.exited) return false; t.lastActivity = Date.now(); t.write(String(data).slice(0, 64 * 1024)); return true; },
    resize(id, cols, rows) { const t = terms.get(id); if (!t) return false; t.resize(Number(cols) || 80, Number(rows) || 24); return true; },
    kill(id) { const t = terms.get(id); if (!t) return false; t.kill(); terms.delete(id); return true; },
    // Read-only ANSI-stripped tail from the server-side scrollback ring buffer (for `read_terminal` and `@terminal`).
    recent(id = '', { lines = 80, maxChars = 16000 } = {}) {
      const allMeta = [...terms.entries()].map(([k, v]) => metaOf(k, v));
      if (!terms.size) {
        return { ok: false, empty: true, notFound: false, error: 'No user terminals are currently open.', text: '', lines: [], totalLines: 0, returnedLines: 0, truncated: false, terminals: allMeta };
      }
      const hit = resolveTarget(id);
      if (!hit) {
        return { ok: false, empty: false, notFound: true, error: `No terminal matches "${id}". Open terminals: ${allMeta.map((x) => `${x.id} (${x.name})`).join(', ')}`, text: '', lines: [], totalLines: 0, returnedLines: 0, truncated: false, terminals: allMeta };
      }
      const [tid, t] = hit;
      const allLines = t.pendingLine ? [...t.ringLines, t.pendingLine] : [...t.ringLines];
      while (allLines.length && !allLines[allLines.length - 1].trim()) allLines.pop();
      const want = Math.max(1, Math.min(500, Math.round(Number(lines)) || 80));
      const slice = allLines.slice(-want);
      let text = slice.join('\n');
      let truncated = allLines.length > slice.length;
      const cap = Math.max(200, Math.min(100000, Math.round(Number(maxChars)) || 16000));
      if (text.length > cap) {
        text = `…[earlier output clipped]\n${text.slice(-(cap - 26))}`;
        truncated = true;
      }
      return {
        ok: true,
        empty: false,
        notFound: false,
        ...metaOf(tid, t),
        lines: slice,
        text,
        totalLines: allLines.length,
        returnedLines: slice.length,
        truncated,
        terminals: allMeta,
      };
    },
    // fn(msg) for everything after what was kept (which comes first for reload re-attach); returns the way to stop.
    subscribe(id, fn) {
      const t = terms.get(id);
      if (!t) return null;
      if (t.buf) fn({ type: 'data', data: t.buf, replay: true });
      if (t.exited) fn({ type: 'exit', code: t.code });
      t.listeners.add(fn);
      return () => t.listeners.delete(fn);
    },
    // npm install node-pty into DATA/pty (a download: the caller asks first).
    install({ npm = process.platform === 'win32' ? 'npm.cmd' : 'npm' } = {}) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'comedy-pty', private: true }, null, 2));
      return new Promise((resolve) => {
        // The prebuilt binaries come with the package (no build step, no compiler needed).
        const child = spawn(`${npm} install --no-audit --no-fund --ignore-scripts --loglevel error node-pty@${PTY_VERSION}`, { cwd: dir, windowsHide: true, shell: true });
        let out = '';
        child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
        child.on('error', (e) => resolve({ ok: false, output: e.message }));
        child.on('close', (code) => { pty = null; const ok = code === 0 && !!loadPty(); resolve({ ok, output: ok ? '' : (out || ptyError).slice(-3000) }); });
      });
    },
    stopAll() { for (const [id, t] of terms) { t.kill(true); terms.delete(id); } },
  };
}

// ------------------------------------------------------------------ Optional detached background PTY host
function readHostInfo(dataDir) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'pty-host.json'), 'utf8')); } catch { return null; }
}

function ptyHostRequest(info, method, urlPath, body = null, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const payload = body != null ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1',
      port: info.port,
      path: urlPath,
      method,
      headers: {
        'x-pty-token': info.token,
        ...(payload != null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
      },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = raw ? JSON.parse(raw) : {}; } catch { json = { error: raw }; }
        resolve({ status: res.statusCode || 500, body: json });
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('PTY host timed out')); });
    req.on('error', reject);
    if (payload != null) req.write(payload);
    req.end();
  });
}

export async function probePtyHost(dataDir) {
  const info = readHostInfo(dataDir);
  if (!info?.port || !info?.token) return null;
  try {
    const r = await ptyHostRequest(info, 'GET', '/health', null, 1500);
    if (r.status === 200 && r.body?.ok) return info;
  } catch { /* stale info */ }
  return null;
}

export async function ensurePtyHost(dataDir, { nodePath = process.execPath, script = HOST_SCRIPT, timeoutMs = 6000 } = {}) {
  const alive = await probePtyHost(dataDir);
  if (alive) return alive;
  fs.mkdirSync(dataDir, { recursive: true });
  if (!nodePath || !script) throw new Error('Keeping terminals running needs Node.js on this PC (nodejs.org).');
  const child = spawn(nodePath, [script, path.resolve(dataDir)], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => { /* it never answers, below */ });
  child.unref();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    const ready = await probePtyHost(dataDir);
    if (ready) return ready;
  }
  throw new Error('The terminal didn’t start in time. Try again.');
}

export async function stopPtyHost(dataDir) {
  const info = await probePtyHost(dataDir);
  if (!info) return false;
  try { await ptyHostRequest(info, 'POST', '/shutdown', {}, 3000); } catch { /* exited */ }
  return true;
}

// Create a client backed by the detached background PTY host (`lib/ptyhost.mjs`).
export function createPtyHostClient(info) {
  return {
    hostInfo: () => ({ persistent: true, pid: info.pid, port: info.port }),
    async status() { const r = await ptyHostRequest(info, 'GET', '/terms'); return r.body?.status || { pty: false }; },
    async list() { const r = await ptyHostRequest(info, 'GET', '/terms'); return r.body?.terms || []; },
    async create(opts = {}) { const r = await ptyHostRequest(info, 'POST', '/terms', opts); if (r.status >= 400) throw new Error(r.body?.error || 'The terminal couldn’t be opened.'); return r.body; },
    async write(id, data) { const r = await ptyHostRequest(info, 'POST', '/terms/input', { id, data }); return !!r.body?.ok; },
    async resize(id, cols, rows) { const r = await ptyHostRequest(info, 'POST', '/terms/resize', { id, cols, rows }); return !!r.body?.ok; },
    async kill(id) { const r = await ptyHostRequest(info, 'POST', '/terms/kill', { id }); return !!r.body?.ok; },
    async recent(id = '', { lines = 80, maxChars = 16000 } = {}) {
      const qs = new URLSearchParams({ id: String(id || ''), lines: String(lines || 80), maxChars: String(maxChars || 16000) });
      const r = await ptyHostRequest(info, 'GET', `/terms/recent?${qs}`);
      return r.body;
    },
    subscribe(id, fn) {
      let stopped = false;
      const req = http.request({
        host: '127.0.0.1',
        port: info.port,
        path: `/terms/stream?id=${encodeURIComponent(String(id || ''))}`,
        method: 'GET',
        headers: { 'x-pty-token': info.token },
      }, (res) => {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          if (stopped) return;
          buf += chunk;
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line) continue;
            try { fn(JSON.parse(line)); } catch { /* ignore */ }
          }
        });
        res.on('end', () => { if (!stopped) fn({ type: 'exit', code: null }); });
      });
      req.on('error', () => { if (!stopped) fn({ type: 'exit', code: null, gone: true }); });
      req.end();
      return () => { stopped = true; try { req.destroy(); } catch { /* gone */ } };
    },
    async install() { const r = await ptyHostRequest(info, 'POST', '/terms/install', {}, 120000); return r.body; },
    stopAll() { /* persistent host outlives caller; call stopPtyHost(dataDir) explicitly to shut down */ },
  };
}

// Primary factory used by server.js: in-process scrollback ring buffers (survive page reloads with zero latency)
// plus optional detached background PTY host (`persistentHost` toggle) for surviving server restarts.
// host: () => { nodePath, script }, what runs that host (the desktop app's own exe is no Node: scripts/fuses.mjs).
export function createTerms(dataDir, { persistentHost = false, host = () => ({}) } = {}) {
  const local = createInProcessTerms(dataDir);
  let remote = null;
  let usePersistent = !!persistentHost; let failedAt = 0;

  async function backend() {
    if (!usePersistent) return local;
    if (remote) {
      const ok = await probePtyHost(dataDir);
      if (ok) return remote;
      remote = null;
    }
    if (Date.now() - failedAt < 60000) return local; // (every look at the list would wait for it again)
    try {
      const info = await ensurePtyHost(dataDir, host());
      remote = createPtyHostClient(info);
      return remote;
    } catch {
      failedAt = Date.now();
      return local;
    }
  }

  const hasLocal = (id) => local.list().some((t) => t.id === id);

  return {
    setPersistentHost(enabled) { usePersistent = !!enabled; failedAt = 0; if (!usePersistent) remote = null; },
    isPersistentHost() { return usePersistent; },
    async status() { const b = await backend(); const st = await b.status(); return { ...st, persistentHost: usePersistent && b !== local }; },
    async list() {
      const b = await backend();
      if (b === local) return local.list();
      return [...local.list(), ...(await b.list())];
    },
    async create(opts = {}) { const b = await backend(); return b.create(opts); },
    async write(id, data) { if (hasLocal(id)) return local.write(id, data); const b = await backend(); return b.write(id, data); },
    async resize(id, cols, rows) { if (hasLocal(id)) return local.resize(id, cols, rows); const b = await backend(); return b.resize(id, cols, rows); },
    async kill(id) { if (hasLocal(id)) return local.kill(id); const b = await backend(); return b.kill(id); },
    async recent(id = '', opts = {}) {
      const b = await backend();
      if (b === local) return local.recent(id, opts);
      const localList = local.list();
      if (!localList.length) return b.recent(id, opts);
      const [lr, rr] = [local.recent(id, opts), await b.recent(id, opts)];
      const remoteList = Array.isArray(rr?.terminals) ? rr.terminals : await b.list();
      const allMeta = [...localList, ...remoteList];
      if (!allMeta.length) return rr;
      const q = String(id || '').trim();
      if (!q || q === 'latest' || q === 'active') {
        const cands = [lr, rr].filter((r) => r?.ok);
        if (!cands.length) return { ...rr, terminals: allMeta };
        const running = cands.filter((r) => !r.exited);
        const pool = running.length ? running : cands;
        pool.sort((a, z) => (z.lastActivity || 0) - (a.lastActivity || 0));
        return { ...pool[0], terminals: allMeta };
      }
      if (lr?.ok && !rr?.ok) return { ...lr, terminals: allMeta };
      if (rr?.ok && !lr?.ok) return { ...rr, terminals: allMeta };
      if (lr?.ok && rr?.ok) {
        const ql = q.toLowerCase();
        const exactLocal = lr.id?.toLowerCase() === ql || lr.name?.toLowerCase() === ql;
        const exactRemote = rr.id?.toLowerCase() === ql || rr.name?.toLowerCase() === ql;
        const win = exactRemote && !exactLocal ? rr : exactLocal && !exactRemote ? lr : ((rr.lastActivity || 0) > (lr.lastActivity || 0) ? rr : lr);
        return { ...win, terminals: allMeta };
      }
      return {
        ok: false,
        empty: false,
        notFound: true,
        error: `No terminal matches "${id}". Open terminals: ${allMeta.map((x) => `${x.id} (${x.name})`).join(', ')}`,
        text: '',
        lines: [],
        totalLines: 0,
        returnedLines: 0,
        truncated: false,
        terminals: allMeta,
      };
    },
    async subscribe(id, fn) { if (hasLocal(id)) return local.subscribe(id, fn); const b = await backend(); return b.subscribe(id, fn); },
    async install(opts) { const b = await backend(); return b.install(opts); },
    stopAll() { local.stopAll(); },
  };
}
