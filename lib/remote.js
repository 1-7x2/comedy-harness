// SSH projects: a project whose folder is ssh://[user@]host[:port]/path (or ssh://alias/path with a Host from
// ~/.ssh/config) is worked on over the computer's own ssh (OpenSSH; Windows 10 and later have it). Each tool call is
// one ssh command run in that folder on the remote computer, which needs a POSIX shell (Linux, macOS, WSL, BSD).
// Keys and the ssh agent work as in a terminal. A password, a key's passphrase or "trust this new host?" is asked
// through SSH_ASKPASS: a small helper (lib/sshaskpass.mjs) that puts the question in the app (or the CLI), so the
// user answers it there; the answer goes to ssh and is not kept.
// The tools here: list_dir, search_files, find_files, run_command; the file tools are lib/remotefiles.js.
// Optional persistent multiplexed JSON-RPC worker (lib/sshworker.js) avoids spawning a new `ssh` per call when
// enabled (settings.sshPersistent) and automatically falls back to per-call `sshRun`.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { findRemote } from './findfiles.js';
import { remoteSearch } from './searchfiles.js';
import { commandAnswer, commandTimeout, fileTools, MAX_READ, shellFiles } from './remotefiles.js';
import { createByteOutput, textDecoder } from './cmdoutput.js';
import { createSshWorker, createSshWorkerPool, defaultSshPool, buildWorkerBootstrap } from './sshworker.js';

export { createSshWorker, createSshWorkerPool, defaultSshPool, buildWorkerBootstrap };

const posix = path.posix;
export const REMOTE_TOOLS = new Set(['list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'move_file', 'copy_file', 'delete_file', 'edit_document', 'read_database', 'search_files', 'find_files', 'run_command']);
export const isRemote = (ws) => /^ssh:\/\//i.test(String(ws || '').trim());
// A folder over SSH, in WSL or in a container: looking on this PC says nothing about it, so it counts as there (a phone reaches none).
export const farFolder = (ws) => /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws || '').trim());
export const folderThere = (ws) => (farFolder(ws) ? process.env.COMEDY_PHONE !== '1' : fs.existsSync(ws));

export function parseRemote(ws) {
  const m = /^ssh:\/\/(?:([^@/\s:]+)@)?(\[[^\]]+\]|[^:/\s]+)(?::(\d+))?(\/.*)?$/i.exec(String(ws || '').trim()); // (a folder's name can have spaces)
  if (!m) return null;
  let root = '/';
  try { root = decodeURIComponent(m[4] || '/'); } catch { root = m[4] || '/'; }
  return { user: m[1] || '', host: m[2].replace(/^\[|\]$/g, ''), port: m[3] ? Number(m[3]) : 0, root: posix.normalize(root) || '/', url: String(ws).trim() };
}
// "user@host:/path" or "host:path" (as scp writes it) → ssh://user@host/path
export function toRemoteUrl(text) {
  const s = String(text || '').trim();
  if (isRemote(s)) return parseRemote(s) ? s : '';
  const m = /^(?:([^@\s]+)@)?([^:\s]+):(\S*|[/~].*)$/.exec(s);
  if (!m || /^[a-z]$/i.test(m[2])) return ''; // C:\… is a Windows path, not a host
  const p = m[3].startsWith('/') ? m[3] : m[3].startsWith('~') ? m[3] : `~/${m[3]}`;
  return `ssh://${m[1] ? `${m[1]}@` : ''}${m[2]}${p.startsWith('/') ? p : `/${p}`}`;
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`; // POSIX single quotes
// A path on the remote computer: relative ones are inside the project; ~ is the remote home.
const home = (p) => (p === '/~' ? '~' : p.startsWith('/~/') ? p.slice(1) : p); // ssh://host/~/x is in the remote home
export function remotePath(r, p) {
  const s = String(p ?? '.').replace(/\\/g, '/').trim() || '.';
  if (s === '~' || s.startsWith('~/')) return s;
  return home(posix.normalize(s.startsWith('/') ? s : posix.join(r.root, s)));
}
const qp = (rp) => (rp === '~' ? '"$HOME"' : rp.startsWith('~/') ? `"$HOME"/${q(rp.slice(2))}` : q(rp));
const rootQ = (r) => qp(home(r.root));
export function remoteInside(r, p) {
  const s = String(p || '');
  if (!s || /(^|[\\/])\.\.([\\/]|$)/.test(s)) return false;
  if (s.startsWith('~')) return false;
  if (!s.startsWith('/')) return true;
  const rp = posix.normalize(s);
  return rp === r.root || rp.startsWith(r.root.endsWith('/') ? r.root : `${r.root}/`);
}
const prefix = (r) => `ssh://${r.user ? `${r.user}@` : ''}${r.host.includes(':') ? `[${r.host}]` : r.host}${r.port ? `:${r.port}` : ''}`;
const shown = (r, rp) => `${prefix(r)}${rp.startsWith('/') ? rp : `/${rp}`}`;

// ssh's questions (password, passphrase, trust a new host) go to ask(prompt) → the answer, or null to refuse. A
// small listener on 127.0.0.1 with a random token takes them from the helper (lib/sshaskpass.mjs), which ssh starts
// through a launcher in dir. node: the Node.js that runs the helper (none: ssh only uses keys and the agent).
export function createAskpass({ dir, node, helper, ask }) {
  let ready = null;
  const token = crypto.randomBytes(18).toString('hex');
  const start = () => ready || (ready = new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      let b = {}; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* bad */ }
      if (req.method !== 'POST' || b.token !== token) { res.writeHead(403); res.end('{}'); return; }
      let answer = null; try { answer = await ask(String(b.prompt || '').slice(0, 1000)); } catch { answer = null; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer == null ? {} : { answer: String(answer) }));
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      srv.unref();
      fs.mkdirSync(dir, { recursive: true });
      const script = path.join(dir, 'askpass.mjs'); // a copy: an installed app keeps lib/ inside app.asar
      fs.writeFileSync(script, fs.readFileSync(helper));
      const win = process.platform === 'win32';
      const launcher = path.join(dir, win ? 'askpass.cmd' : 'askpass.sh');
      fs.writeFileSync(launcher, win ? `@"${node}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${node}" "${script}" "$@"\n`);
      if (!win) fs.chmodSync(launcher, 0o755);
      resolve({ SSH_ASKPASS: launcher, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: process.env.DISPLAY || 'comedy:0', COMEDY_ASKPASS_URL: `http://127.0.0.1:${srv.address().port}/`, COMEDY_ASKPASS_TOKEN: token });
    });
  }));
  return { env: async () => (node ? start() : null) };
}

// Runs one script on the remote computer. opts: { input, timeout, signal, onChunk, askpass: { env }, envVars }.
export function sshRun(r, script, opts = {}) {
  const args = ['-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20', '-o', 'LogLevel=ERROR'];
  if (!opts.askpass) args.push('-o', 'BatchMode=yes');
  if (r.port) args.push('-p', String(r.port));
  const exports = opts.envVars && typeof opts.envVars === 'object'
    ? Object.entries(opts.envVars)
      .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
      .map(([k, v]) => `export ${k}=${q(String(v))};`)
      .join(' ')
    : '';
  const body = exports ? `${exports} ${script}` : script;
  args.push(r.user ? `${r.user}@${r.host}` : r.host, `cd ${rootQ(r)} 2>/dev/null || { echo "comedy: the project folder ${r.root.replace(/[^\w./~-]/g, '')} is not there" >&2; exit 97; }; ${body}`);
  // COMEDY_SSH: another ssh program (a .js/.mjs one runs with this Node: the tests use a stand-in).
  const bin = opts.ssh || process.env.COMEDY_SSH || 'ssh';
  const [cmd, pre] = /\.m?js$/i.test(bin) ? [process.execPath, [bin]] : [bin, []];
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, [...pre, ...args], { windowsHide: true, env: { ...process.env, ...(opts.askpass?.env || {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = createByteOutput(opts.maxBytes || 30 * 1024 * 1024); const err = createByteOutput(4 * 1024 * 1024); let done = false;
    const outText = textDecoder(); const errText = textDecoder(); // a letter can arrive in two pieces
    child.stdout.on('data', (d) => { out.add(d); opts.onChunk?.(outText(d)); });
    child.stderr.on('data', (d) => { err.add(d); opts.onChunk?.(errText(d)); });
    const timer = setTimeout(() => { if (!done) { child.kill(); reject(new Error(`It took longer than ${Math.round((opts.timeout || 120000) / 1000)} s and was stopped (the command may still run on the remote computer).`)); } }, opts.timeout || 120000);
    // Stop: what ssh itself started (a ProxyCommand) can keep the line open, so the answer doesn't wait for it.
    opts.signal?.addEventListener('abort', () => { child.kill(); setTimeout(() => { if (!done) { done = true; clearTimeout(timer); resolve({ code: 130, stdout: out.buffer(), stderr: `${err.buffer().toString('utf8')}\n[stopped]`.trim(), cut: out.cut }); } }, 800); }, { once: true });
    child.on('error', (e) => { done = true; clearTimeout(timer); reject(e.code === 'ENOENT' ? new Error('ssh isn’t installed on this PC (Windows: Settings → Optional features → OpenSSH Client).') : e); });
    child.on('close', (code) => {
      done = true; clearTimeout(timer);
      const stderr = err.buffer().toString('utf8');
      if (code === 255) {
        const why = /Permission denied|Authentication failed/i.test(stderr) ? 'ssh could not sign in (no key the server accepts, or a wrong password).'
          : /Host key verification failed/i.test(stderr) ? 'the host key was not trusted (a new host is confirmed when ssh asks; a changed key needs fixing in ~/.ssh/known_hosts by the user).'
            : /Could not resolve|Name or service not known|No such host/i.test(stderr) ? `the host "${r.host}" was not found.`
              : /Connection (refused|timed out)|timed out/i.test(stderr) ? `nothing answers on ${r.host}${r.port ? `:${r.port}` : ''}.` : '';
        reject(new Error(`ssh could not connect to ${r.host}${why ? `: ${why}` : ''}${stderr.trim() ? `\n${stderr.trim().slice(0, 600)}` : ''}`));
        return;
      }
      if (code === 97) { reject(new Error(stderr.replace(/^comedy: /, '').trim() || 'The project folder is not there.')); return; }
      resolve({ code, stdout: out.buffer(), stderr, cut: out.cut });
    });
    child.stdin.on('error', () => { /* ssh ended before it read everything: its exit code says why */ });
    if (opts.input != null) child.stdin.end(opts.input); else child.stdin.end();
  });
}

// The tools. h: { run(script, opts), worker? (() => Promise<worker|null> | worker), sandbox?, planEdit, observe, freshness, markCreated, unseen?, clip }.
export function remoteTools(r, h) {
  const getWorker = async () => {
    if (!h.worker) return null;
    try {
      const w = typeof h.worker === 'function' ? await h.worker() : h.worker;
      return w?.alive ? w : null;
    } catch { return null; }
  };
  const workerPath = (rp) => {
    const base = home(r.root);
    const rel = posix.relative(base, rp);
    if (!rel) return '.';
    if (!rel.startsWith('..') && !posix.isAbsolute(rel)) return rel;
    return rp;
  };
  const run = async (script, opts = {}) => {
    const w = await getWorker();
    if (w && w.capabilities?.exec) {
      try {
        return await w.execScript(script, { ...opts, sandbox: !!h.sandbox });
      } catch (e) {
        if (!e?.transport) throw e;
      }
    }
    return h.run(script, opts);
  };
  // The small program on the other side (lib/sshworker.js) when it is there, else one ssh command each.
  const shell = shellFiles(run, { quote: qp, where: `on ${r.host}` });
  const viaWorker = (cap, act) => async (...a) => {
    const w = await getWorker();
    if (w?.capabilities?.[cap]) { try { return await act(w, ...a); } catch (e) { if (!e?.transport) throw e; } }
    return shell[cap === 'stat' ? 'exists' : cap](...a);
  };
  const io = {
    read: viaWorker('read', async (w, rp) => {
      let res;
      try { res = await w.call('read', { path: workerPath(rp), maxBytes: MAX_READ, raw: true }); } catch (e) {
        if (e?.data?.code === 'EISDIR') throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
        if (e?.data?.code === 'ENOENT') throw new Error(`${rp} does not exist on ${r.host}.`);
        throw e;
      }
      if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
      return Buffer.from(res.base64, 'base64');
    }),
    write: viaWorker('write', (w, rp, bytes) => w.call('write', { path: workerPath(rp), base64: Buffer.from(bytes).toString('base64') })),
    remove: viaWorker('remove', (w, rp) => w.call('remove', { path: workerPath(rp) })),
    move: viaWorker('move', (w, from, to) => w.call('move', { from: workerPath(from), to: workerPath(to) })),
    kind: shell.kind, copy: shell.copy, trash: shell.trash,
    exists: viaWorker('stat', async (w, rp) => !!(await w.call('stat', { path: workerPath(rp) })).exists),
    async same(a, b) {
      if (a.toLowerCase() !== b.toLowerCase()) return false;
      const w = await getWorker(); if (!w?.capabilities?.move) return shell.same(a, b);
      const [x, y] = await Promise.all([a, b].map((p) => w.call('stat', { path: workerPath(p) }))); return !!x.exists && !!y.exists && !!x.ino && x.ino === y.ino && x.dev === y.dev;
    },
  };
  const key = (rp) => `ssh-${r.host}-${rp}`; // what the edit guard remembers (read before change)
  return {
    ...fileTools(io, { at: (p) => remotePath(r, p), shown: (rp) => shown(r, rp), key, host: `on ${r.host}` }, h),
    async list_dir({ path: p, depth = 1 }) {
      const rp = remotePath(r, p);
      const d = Math.max(1, Math.min(4, Math.round(Number(depth)) || 1));
      const w = await getWorker();
      if (w && w.capabilities?.list) {
        try {
          const res = await w.call('list', { path: workerPath(rp), depth: d });
          const entries = Array.isArray(res.entries) ? res.entries : [];
          return `${shown(r, rp)}\n${entries.join('\n') || '(empty)'}`;
        } catch (e) {
          if (e?.data?.code === 'ENOTDIR' || e?.data?.code === 'ENOENT') throw new Error(`${rp} is not a folder on ${r.host}.`);
          if (!e?.transport) throw e;
        }
      }
      const prune = "\\( -name .git -o -name node_modules -o -name __pycache__ -o -name .venv -o -name dist -o -name build \\) -prune -o";
      const res = await run(`cd -- ${qp(rp)} && { find . -mindepth 1 -maxdepth ${d} ${prune} -type d -print | sed 's|$|/|'; find . -mindepth 1 -maxdepth ${d} ${prune} ! -type d -print; } | sed 's|^\\./||' | sort | head -n 500`);
      if (res.code) throw new Error(res.stderr.trim() || `${rp} is not a folder on ${r.host}.`);
      return `${shown(r, rp)}\n${res.stdout.toString('utf8').trim() || '(empty)'}`;
    },
    async find_files(args = {}) {
      const rp = remotePath(r, args.path);
      return h.clip(await findRemote(run, qp(rp), `${rp} on ${r.host}`, args));
    },
    async search_files(args = {}) {
      const { pattern, path: p, glob } = args;
      if (!pattern) throw new Error('pattern is required');
      const rp = remotePath(r, p);
      // (the small program on the other side does a plain search; what it can't do goes through grep or rg there)
      const more = args.context || args.case_sensitive || args.multiline || args.output || args.offset || args.limit || args.mode === 'ast' || /[{!/]/.test(String(glob || '').replace(/^(?:\*\*\/)+/, ''));
      const w = await getWorker();
      if (!more && w && w.capabilities?.search) {
        try {
          const res = await w.call('search', { path: workerPath(rp), pattern, glob: glob || '', maxHits: 300 });
          const hits = Array.isArray(res.matches) ? res.matches : [];
          return hits.length ? h.clip(`${hits.join('\n')}${hits.length >= 300 ? '\n…(stopped at 300 matches, at most 50 in a file: narrow it with path or glob, or go on with offset 300)' : ''}`) : `No matches for ${pattern} on ${r.host}.`;
        } catch (e) {
          if (!e?.transport) throw e;
        }
      }
      return h.clip(await remoteSearch(run, args, { q, target: qp(rp), strip: `${home(rp)}/`, where: `${rp} on ${r.host}`, missing: `No matches for ${pattern} on ${r.host}.` }));
    },
    async run_command(args = {}, ctx) {
      const { command, cwd } = args;
      if (!String(command || '').trim()) throw new Error('command is required');
      const ms = commandTimeout(args);
      const w = await getWorker();
      if (w && w.capabilities?.exec && w.runtime === 'node') {
        try {
          const res = await w.execScript(command, { cwd: cwd ? workerPath(remotePath(r, cwd)) : undefined, timeout: ms, signal: ctx?.signal, onChunk: ctx?.onChunk, sandbox: !!h.sandbox, envVars: h.secrets });
          return commandAnswer(`on ${r.host}`, res);
        } catch (e) {
          if (!e?.transport) throw e;
        }
      }
      const dir = cwd ? `cd -- ${qp(remotePath(r, cwd))} && ` : '';
      const res = await run(`${dir}${command}`, { timeout: ms, signal: ctx?.signal, onChunk: ctx?.onChunk, envVars: h.secrets });
      return commandAnswer(`on ${r.host}`, res);
    },
  };
}
