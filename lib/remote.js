// SSH projects: a project whose folder is ssh://[user@]host[:port]/path (or ssh://alias/path with a Host from
// ~/.ssh/config) is worked on over the computer's own ssh (OpenSSH; Windows 10 and later have it). Each tool call is
// one ssh command run in that folder on the remote computer, which needs a POSIX shell (Linux, macOS, WSL, BSD).
// Keys and the ssh agent work as in a terminal. A password, a key's passphrase or "trust this new host?" is asked
// through SSH_ASKPASS: a small helper (lib/sshaskpass.mjs) that puts the question in the app (or the CLI), so the
// user answers it there; the answer goes to ssh and is not kept.
// The tools here: list_dir, read_file, write_file, edit_file, multi_edit, apply_patch, search_files, find_files, run_command.
// Optional persistent multiplexed JSON-RPC worker (lib/sshworker.js) avoids spawning a new `ssh` per call when
// enabled (settings.sshPersistent) and automatically falls back to per-call `sshRun`.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { findRemote } from './findfiles.js';
import { remoteSearch } from './searchfiles.js';
import { createSshWorker, createSshWorkerPool, defaultSshPool, buildWorkerBootstrap } from './sshworker.js';

export { createSshWorker, createSshWorkerPool, defaultSshPool, buildWorkerBootstrap };

const posix = path.posix;
export const REMOTE_TOOLS = new Set(['list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'search_files', 'run_command']);
export const isRemote = (ws) => /^ssh:\/\//i.test(String(ws || '').trim());

export function parseRemote(ws) {
  const m = /^ssh:\/\/(?:([^@/\s:]+)@)?(\[[^\]]+\]|[^:/\s]+)(?::(\d+))?(\/[^\s]*)?$/i.exec(String(ws || '').trim());
  if (!m) return null;
  let root = '/';
  try { root = decodeURIComponent(m[4] || '/'); } catch { root = m[4] || '/'; }
  return { user: m[1] || '', host: m[2].replace(/^\[|\]$/g, ''), port: m[3] ? Number(m[3]) : 0, root: posix.normalize(root) || '/', url: String(ws).trim() };
}
// "user@host:/path" or "host:path" (as scp writes it) → ssh://user@host/path
export function toRemoteUrl(text) {
  const s = String(text || '').trim();
  if (isRemote(s)) return parseRemote(s) ? s : '';
  const m = /^(?:([^@\s]+)@)?([^:\s]+):(\S*)$/.exec(s);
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
    const out = []; const err = []; let size = 0; let done = false;
    const cap = opts.maxBytes || 30 * 1024 * 1024;
    child.stdout.on('data', (d) => { size += d.length; if (size <= cap) out.push(d); opts.onChunk?.(d.toString('utf8')); });
    child.stderr.on('data', (d) => { err.push(d); opts.onChunk?.(d.toString('utf8')); });
    const timer = setTimeout(() => { if (!done) { child.kill(); reject(new Error(`It took longer than ${Math.round((opts.timeout || 120000) / 1000)} s and was stopped (the command may still run on the remote computer).`)); } }, opts.timeout || 120000);
    opts.signal?.addEventListener('abort', () => child.kill(), { once: true });
    child.on('error', (e) => { done = true; clearTimeout(timer); reject(e.code === 'ENOENT' ? new Error('ssh is not installed on this computer (Windows: Settings → Optional features → OpenSSH Client).') : e); });
    child.on('close', (code) => {
      done = true; clearTimeout(timer);
      const stderr = Buffer.concat(err).toString('utf8');
      if (code === 255) {
        const why = /Permission denied|Authentication failed/i.test(stderr) ? 'ssh could not sign in (no key the server accepts, or a wrong password).'
          : /Host key verification failed/i.test(stderr) ? 'the host key was not trusted (a new host is confirmed when ssh asks; a changed key needs fixing in ~/.ssh/known_hosts by the user).'
            : /Could not resolve|Name or service not known|No such host/i.test(stderr) ? `the host "${r.host}" was not found.`
              : /Connection (refused|timed out)|timed out/i.test(stderr) ? `nothing answers on ${r.host}${r.port ? `:${r.port}` : ''}.` : '';
        reject(new Error(`ssh could not connect to ${r.host}${why ? `: ${why}` : ''}${stderr.trim() ? `\n${stderr.trim().slice(0, 600)}` : ''}`));
        return;
      }
      if (code === 97) { reject(new Error(stderr.replace(/^comedy: /, '').trim() || 'The project folder is not there.')); return; }
      resolve({ code, stdout: Buffer.concat(out), stderr, cut: size > cap });
    });
    if (opts.input != null) child.stdin.end(opts.input); else child.stdin.end();
  });
}

const isBinary = (buf) => { const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return true; return false; };

// The tools. h: { run(script, opts), worker? (() => Promise<worker|null> | worker), sandbox?, planEdit, applyHunks?, observe, freshness, markCreated, clip }.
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
  const readText = async (rp) => {
    const w = await getWorker();
    if (w && w.capabilities?.read) {
      try {
        const res = await w.call('read', { path: workerPath(rp), maxBytes: 20 * 1024 * 1024 });
        if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
        if (res.isBinary) throw new Error('File looks binary; not shown.');
        return res.content;
      } catch (e) {
        if (e?.data?.code === 'EISDIR') throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
        if (e?.data?.code === 'ENOENT') throw new Error(`${rp} does not exist on ${r.host}.`);
        if (!e?.transport) throw e;
      }
    }
    const res = await run(`if [ -d ${qp(rp)} ]; then echo dir >&2; exit 3; fi; if [ ! -e ${qp(rp)} ]; then exit 4; fi; cat -- ${qp(rp)}`, { maxBytes: 20 * 1024 * 1024 });
    if (res.code === 3) throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
    if (res.code === 4) throw new Error(`${rp} does not exist on ${r.host}.`);
    if (res.code) throw new Error(res.stderr.trim() || `cat failed (${res.code})`);
    if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
    if (isBinary(res.stdout)) throw new Error('File looks binary; not shown.');
    return res.stdout.toString('utf8');
  };
  const writeText = async (rp, text) => {
    const w = await getWorker();
    if (w && w.capabilities?.write) {
      try {
        await w.call('write', { path: workerPath(rp), content: text });
        return;
      } catch (e) {
        if (!e?.transport) throw e;
      }
    }
    const res = await run(`mkdir -p -- "$(dirname -- ${qp(rp)})" && cat > ${qp(rp)}`, { input: text });
    if (res.code) throw new Error(res.stderr.trim() || `writing failed (${res.code})`);
  };
  const removeFile = async (rp) => {
    const w = await getWorker();
    if (w && w.capabilities?.remove) {
      try {
        await w.call('remove', { path: workerPath(rp) });
        return;
      } catch (e) {
        if (!e?.transport) throw e;
      }
    }
    const res = await run(`rm -f -- ${qp(rp)}`);
    if (res.code) throw new Error(res.stderr.trim() || `rm failed (${res.code})`);
  };
  const exists = async (rp) => {
    const w = await getWorker();
    if (w && w.capabilities?.stat) {
      try {
        const st = await w.call('stat', { path: workerPath(rp) });
        return !!st.exists;
      } catch (e) {
        if (!e?.transport) throw e;
      }
    }
    return (await run(`test -e ${qp(rp)}`)).code === 0;
  };
  const key = (rp) => `ssh-${r.host}-${rp}`; // what the edit guard remembers (read before change)
  return {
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
    async read_file({ path: p, offset = 1, limit }, ctx) {
      const rp = remotePath(r, p);
      const whole = await readText(rp);
      h.observe(ctx?.sessionId, key(rp), whole);
      const lines = whole.split(/\r?\n/);
      const start = Math.max(1, Number(offset) || 1);
      const slice = lines.slice(start - 1, start - 1 + (Number(limit) || 2000));
      const end = start - 1 + slice.length;
      return h.clip(`${slice.map((l, i) => `${String(start + i).padStart(5)}  ${l.length > 2000 ? `${l.slice(0, 2000)} …[line cut at 2000 characters]` : l}`).join('\n')}${end < lines.length ? `\n…(${lines.length} lines total; use offset to read more)` : ''}`);
    },
    async write_file({ path: p, content = '' }, ctx) {
      const rp = remotePath(r, p);
      if (await exists(rp)) {
        const before = await readText(rp).catch(() => '');
        if (before === content) return `${shown(r, rp)} already has exactly this content; nothing changed.`;
        if (before.trim() && h.freshness(ctx?.sessionId, key(rp), before) === 'unread') throw new Error(`${shown(r, rp)} already exists. Read it with read_file before replacing it, so nothing in it is lost by accident (or change it with edit_file).`);
        await writeText(rp, content); h.observe(ctx?.sessionId, key(rp), content);
        return `Overwrote ${shown(r, rp)} (${Buffer.byteLength(content)} bytes)`;
      }
      await writeText(rp, content); h.observe(ctx?.sessionId, key(rp), content); h.markCreated(ctx?.sessionId, key(rp));
      return `Created ${shown(r, rp)} (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)`;
    },
    async edit_file(args, ctx) {
      const rp = remotePath(r, args.path);
      const text = await readText(rp);
      if (args.start_line != null && args.start_line !== '') {
        const seen = h.freshness(ctx?.sessionId, key(rp), text);
        if (seen === 'unread') throw new Error(`Read ${shown(r, rp)} with read_file first: start_line and end_line have to come from what the file says now.`);
        if (seen === 'stale') throw new Error(`${shown(r, rp)} has changed since you last read it, so those line numbers may be wrong. Read it again, then retry.`);
      }
      const e = h.planEdit(text, args, posix.basename(rp));
      await writeText(rp, e.next); h.observe(ctx?.sessionId, key(rp), e.next);
      const around = e.next.split('\n').slice(Math.max(0, e.line - 3), e.line + 4).map((l, i) => `${String(Math.max(1, e.line - 2) + i).padStart(5)}  ${l}`).join('\n');
      return `Edited ${shown(r, rp)}: ${e.count} change${e.count === 1 ? '' : 's'}${e.how === 'exact' ? '' : ` (${e.how})`}. Now around line ${e.line}:\n${around}`;
    },
    async multi_edit({ path: p, edits = [] }, ctx) {
      if (!Array.isArray(edits) || !edits.length) throw new Error('edits array is required');
      const rp = remotePath(r, p);
      let cur = await readText(rp); let total = 0;
      for (let i = 0; i < edits.length; i++) {
        try { const e = h.planEdit(cur, edits[i] || {}, posix.basename(rp)); cur = e.next; total += e.count; } catch (err) { throw new Error(`Edit #${i + 1} of ${edits.length} (nothing was changed): ${err.message}`); }
      }
      await writeText(rp, cur); h.observe(ctx?.sessionId, key(rp), cur);
      return `Edited ${shown(r, rp)}: ${total} change${total === 1 ? '' : 's'} in ${edits.length} edit${edits.length === 1 ? '' : 's'}.`;
    },
    async apply_patch({ patch }, ctx) {
      if (!patch || typeof patch !== 'string') throw new Error('patch string is required');
      if (typeof h.applyHunks !== 'function') throw new Error('apply_patch helper is not configured.');
      const lines = patch.replace(/\r\n/g, '\n').split('\n');
      const plan = [];
      let i = 0;
      while (i < lines.length) {
        if (lines[i].startsWith('*** Add File: ')) {
          const rel = lines[i].slice(14).trim();
          i++;
          const buf = [];
          while (i < lines.length && !lines[i].startsWith('*** ')) { buf.push(lines[i].startsWith('+') ? lines[i].slice(1) : lines[i]); i++; }
          const rp = remotePath(r, rel);
          const existed = await exists(rp);
          const before = existed ? await readText(rp).catch(() => '') : '';
          plan.push({ rp, rel, status: existed ? 'modified' : 'added', before, after: buf.join('\n') });
          continue;
        }
        if (lines[i].startsWith('*** Delete File: ')) {
          const rel = lines[i].slice(17).trim();
          const rp = remotePath(r, rel);
          if (!(await exists(rp))) throw new Error(`Patch deletes ${rel}, which does not exist. Nothing in the patch was applied.`);
          plan.push({ rp, rel, status: 'deleted', before: '', after: null });
          i++;
          continue;
        }
        if (lines[i].startsWith('*** Update File: ') || lines[i].startsWith('--- ')) {
          let rel = '';
          let moveTo = '';
          if (lines[i].startsWith('*** Update File: ')) { rel = lines[i].slice(17).trim(); i++; }
          else { i++; if (lines[i]?.startsWith('+++ ')) { rel = lines[i].slice(4).trim().replace(/^[ab]\//, ''); i++; } }
          if (lines[i]?.startsWith('*** Move to: ')) { moveTo = lines[i].slice(13).trim(); i++; }
          const hunks = [];
          while (i < lines.length && !lines[i].startsWith('*** ') && !lines[i].startsWith('--- ')) { hunks.push(lines[i]); i++; }
          if (!rel || rel === '/dev/null') continue;
          const rp = remotePath(r, rel);
          if (!(await exists(rp))) throw new Error(`Patch updates ${rel}, which does not exist. Nothing in the patch was applied.`);
          const before = await readText(rp);
          let after;
          try { after = h.applyHunks(before, hunks, rel); } catch (e) { throw new Error(`${e.message}\n(Nothing in the patch was applied.)`); }
          if (moveTo) {
            plan.push({ rp, rel, status: 'deleted', before, after: null });
            plan.push({ rp: remotePath(r, moveTo), rel: moveTo, status: 'added', before: '', after });
          } else {
            plan.push({ rp, rel, status: 'modified', before, after });
          }
          continue;
        }
        i++;
      }
      if (!plan.length) throw new Error('No valid patch sections found.');
      for (const c of plan) {
        if (c.after === null) await removeFile(c.rp);
        else {
          await writeText(c.rp, c.after);
          h.observe(ctx?.sessionId, key(c.rp), c.after);
          if (c.status === 'added') h.markCreated(ctx?.sessionId, key(c.rp));
        }
      }
      return `Applied patch on ${r.host} to ${plan.length} file(s):\n${plan.map((c) => `- ${c.status} ${c.rel}`).join('\n')}`;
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
      const more = args.context || args.case_sensitive || args.multiline || args.output || args.offset || args.limit;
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
    async run_command({ command, cwd, timeout }, ctx) {
      if (!String(command || '').trim()) throw new Error('command is required');
      const ms = Math.min(Math.max(Number(timeout) || 120, 1), 1800) * 1000;
      const w = await getWorker();
      if (w && w.capabilities?.exec && w.runtime === 'node') {
        try {
          const res = await w.execScript(command, { cwd: cwd ? workerPath(remotePath(r, cwd)) : undefined, timeout: ms, signal: ctx?.signal, onChunk: ctx?.onChunk, sandbox: !!h.sandbox });
          const out = `${res.stdout.toString('utf8')}${res.stderr ? `${res.stdout.length ? '\n' : ''}${res.stderr}` : ''}`.trim();
          return h.clip(`(on ${r.host}) exit code ${res.code}${out ? `\n${out}` : ''}`);
        } catch (e) {
          if (!e?.transport) throw e;
        }
      }
      const dir = cwd ? `cd -- ${qp(remotePath(r, cwd))} && ` : '';
      const res = await run(`${dir}${command}`, { timeout: ms, signal: ctx?.signal, onChunk: ctx?.onChunk });
      const out = `${res.stdout.toString('utf8')}${res.stderr ? `${res.stdout.length ? '\n' : ''}${res.stderr}` : ''}`.trim();
      return h.clip(`(on ${r.host}) exit code ${res.code}${out ? `\n${out}` : ''}`);
    },
  };
}
