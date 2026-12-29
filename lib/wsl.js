// Windows Subsystem for Linux (WSL) workspace support for Comedy Harness.
// Discovers installed WSL distributions via `wsl.exe`, maps wsl://<distro>/<path> URLs,
// and exposes remote-style file and command execution inside a selected WSL distro.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findRemote } from './findfiles.js';
import { remoteSearch } from './searchfiles.js';
import { commandAnswer, commandTimeout, fileTools, shellFiles } from './remotefiles.js';
import { createByteOutput, textDecoder } from './cmdoutput.js';

const posix = path.posix;
const DISTRO_RE = /^[A-Za-z0-9._ -]{1,64}$/;
export const WSL_TOOLS = new Set(['list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'move_file', 'copy_file', 'delete_file', 'edit_document', 'read_database', 'search_files', 'find_files', 'run_command']);

export function assertSafeWslDistro(name) {
  const s = String(name || '').trim();
  if (!DISTRO_RE.test(s)) throw new Error('Invalid WSL distribution name: use letters, digits, spaces, ".", "_" or "-", up to 64 characters.');
  return s;
}

export const isWsl = (ws) => /^wsl:\/\//i.test(String(ws || '').trim());

// wsl://<distro>/path/in/linux -> { distro, root } (a folder's name can have spaces)
export function parseWsl(ws) {
  const m = /^wsl:\/\/([^/\s]+)(\/.*)?$/i.exec(String(ws || '').trim());
  if (!m) return null;
  let distro = '';
  try { distro = decodeURIComponent(m[1]); } catch { return null; }
  if (!DISTRO_RE.test(distro)) return null;
  const root = m[2] ? posix.normalize(m[2]) : '/~';
  return { distro, root };
}

export function toWslUrl(distro, linuxPath = '~') {
  const d = assertSafeWslDistro(distro);
  const p = String(linuxPath || '~').trim().replace(/\\/g, '/');
  const norm = p === '~' || p.startsWith('~/') ? `/${p}` : p.startsWith('/') ? p : `/~/${p}`;
  return `wsl://${encodeURIComponent(d)}${norm}`;
}

export function decodeWslOutput(buf) {
  if (!buf || !buf.length) return '';
  const isUtf16 = (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) || buf.includes(0);
  return buf.toString(isUtf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
}

export function wslExec(args, { timeout = 10000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  if (process.platform !== 'win32') return Promise.resolve({ code: 1, stdout: '', stderr: 'WSL is only available on Windows.' });
  return new Promise((resolve) => {
    let ch;
    try {
      ch = spawn('wsl.exe', args, { windowsHide: true, env: { ...process.env, WSL_UTF8: '1' } });
    } catch (e) {
      resolve({ code: 1, stdout: '', stderr: e.message });
      return;
    }
    const outChunks = [];
    const errChunks = [];
    let outLen = 0;
    let errLen = 0;
    let done = false;
    const finish = (code, extraErr = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        code,
        stdout: decodeWslOutput(Buffer.concat(outChunks)),
        stderr: (decodeWslOutput(Buffer.concat(errChunks)) + extraErr).trim(),
      });
    };
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124, '\n[timed out]'); }, timeout);
    ch.stdout.on('data', (d) => { if (outLen < maxBuffer) { outChunks.push(d); outLen += d.length; } });
    ch.stderr.on('data', (d) => { if (errLen < maxBuffer) { errChunks.push(d); errLen += d.length; } });
    ch.on('error', (e) => finish(1, e.code === 'ENOENT' ? 'WSL isn’t installed on this PC.' : e.message));
    ch.on('close', (code) => finish(code ?? 1));
  });
}

// The Linux that Docker Desktop or Rancher Desktop keeps for itself there: whose it is, or ''.
export const wslOwner = (name) => (/^docker-desktop/i.test(name) ? 'Docker Desktop' : /^rancher-desktop/i.test(name) ? 'Rancher Desktop' : '');
// What "wsl --list --verbose" prints: [{ name, state, version, isDefault }]. Docker Desktop and Rancher Desktop keep a small
// Linux of their own there. It has no bash and isn't one to work in, so it is left out, as Windows Terminal does.
export const parseWslList = (text) => wslRows(text).filter((d) => !wslOwner(d.name));
function wslRows(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
  const distros = [];
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    const isDefault = raw.trimStart().startsWith('*');
    const clean = raw.replace(/^\s*\*?\s*/, '');
    const parts = clean.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 1 && DISTRO_RE.test(parts[0])) {
      distros.push({
        name: parts[0],
        state: parts[1] || 'Unknown',
        version: parts[2] ? Number(parts[2]) || parts[2] : 2,
        isDefault,
      });
    }
  }
  return distros;
}
// Lists installed WSL distributions: { available, installed, distros: [{ name, state, version, isDefault }], owner, error }.
// installed: WSL itself is there, also when it has no Linux to work in; owner: who uses it then (Docker Desktop).
export const listWslDistros = async () => (process.platform === 'win32' ? readWslList(await wslExec(['--list', '--verbose'], { timeout: 8000 })) : { available: false, installed: false, distros: [], owner: '', error: 'WSL is only available on Windows.' });
export function readWslList(r) {
  if (r.code !== 0) {
    const msg = (r.stderr || r.stdout || '').trim();
    if (/no installed distributions/i.test(msg)) return { available: false, installed: true, distros: [], owner: '', error: 'No WSL distributions are installed.' };
    const notInstalled = /not installed|not recognized|wsl\.exe --install/i.test(msg);
    return { available: false, installed: false, distros: [], owner: '', error: notInstalled ? 'WSL isn’t installed on this PC.' : (msg || 'WSL didn’t answer.') };
  }
  const distros = parseWslList(r.stdout);
  const owner = distros.length ? '' : wslRows(r.stdout).map((d) => wslOwner(d.name)).find(Boolean) || '';
  return { available: distros.length > 0, installed: true, distros, owner, error: distros.length ? '' : owner ? `The only Linux in WSL is the one ${owner} keeps for itself. For one the AI can work in, run \`wsl --install Ubuntu\`.` : 'No WSL distributions are installed.' };
}
// "wsl.exe -- command" gives the line to the shell of that Linux first, and it fills in every $ before the command's own shell
// reads it: in "for f in *; do echo $f; done" the name came out empty. With -e the command is started as it is.
export const startedDirectly = (run) => ({ ...run, args: run.args.map((a, i, all) => (a === '--' && all.indexOf('--') === i ? '-e' : a)) });

export async function wslDistroInstalled(name) {
  const { distros } = await listWslDistros();
  return distros.some((d) => d.name.toLowerCase() === String(name || '').toLowerCase());
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const home = (p) => (p === '/~' ? '~' : p.startsWith('/~/') ? p.slice(1) : p);
export function wslPath(r, p) {
  const s = String(p ?? '.').replace(/\\/g, '/').trim() || '.';
  if (s === '~' || s.startsWith('~/')) return s;
  return home(posix.normalize(s.startsWith('/') ? s : posix.join(r.root, s)));
}
const qp = (rp) => (rp === '~' ? '"$HOME"' : rp.startsWith('~/') ? `"$HOME"/${q(rp.slice(2))}` : q(rp));
const rootQ = (r) => qp(home(r.root));

export function wslInside(r, p) {
  const s = String(p || '');
  if (!s || /(^|[\\/])\.\.([\\/]|$)/.test(s)) return false;
  if (s.startsWith('~')) return false;
  if (!s.startsWith('/')) return true;
  const rp = posix.normalize(s);
  return rp === r.root || rp.startsWith(r.root.endsWith('/') ? r.root : `${r.root}/`);
}

// The terminal of a WSL project: a shell of its own in the folder ("--cd" of wsl.exe doesn't know ~/folder).
export function wslTerminal(r) {
  const start = ['-d', assertSafeWslDistro(r.distro), '-e', 'sh', '-c'];
  return { file: 'wsl.exe', args: [...start, `cd; cd ${rootQ(r)}; exec "\${SHELL:-sh}" -l`], pipeArgs: [...start, `cd; cd ${rootQ(r)}; exec sh -s`], name: `wsl ${r.distro}`, env: {} };
}

// Run a shell command inside a WSL distribution at r.root.
export function wslRun(r, script, { input, timeout = 120000, signal, onChunk, maxBytes = 30 * 1024 * 1024, envVars = {}, secrets = {} } = {}) {
  const distro = assertSafeWslDistro(r.distro);
  const envExports = Object.entries(envVars || {})
    .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
    .map(([k, v]) => `export ${k}=${q(String(v ?? ''))}`)
    .join('; ');
  const full = `${envExports ? `${envExports}; ` : ''}cd ${rootQ(r)} 2>/dev/null || { echo "comedy: WSL folder ${r.root.replace(/[^\w./~-]/g, '')} was not found" >&2; exit 97; }; ${script}`;
  return new Promise((resolve) => {
    let ch;
    try {
      ch = spawn('wsl.exe', ['-d', distro, '-e', 'sh', '-lc', full], { windowsHide: true, env: { ...process.env, WSL_UTF8: '1', ...secrets } });
    } catch (e) {
      resolve({ code: 1, stdout: Buffer.alloc(0), stderr: e.message, cut: false });
      return;
    }
    const out = createByteOutput(maxBytes); const errOut = createByteOutput(4 * 1024 * 1024);
    const outText = textDecoder(); const errText = textDecoder(); // a letter can arrive in two pieces
    let done = false;
    const finish = (code, extra = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', kill);
      resolve({ code: code ?? 1, stdout: out.buffer(), stderr: (errOut.buffer().toString('utf8') + extra).trim(), cut: out.cut });
    };
    const kill = () => { try { ch.kill(); } catch { /* gone */ } finish(130, '\n[stopped]'); };
    signal?.addEventListener('abort', kill, { once: true });
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124, `\n[timed out after ${Math.round(timeout / 1000)}s]`); }, timeout);
    ch.stdout.on('data', (d) => { out.add(d); onChunk?.(outText(d)); });
    ch.stderr.on('data', (d) => { errOut.add(d); onChunk?.(errText(d)); });
    ch.on('error', (e) => finish(1, e.message));
    ch.on('close', (code) => finish(code));
    ch.stdin.on('error', () => { /* it ended before it read everything: its exit code says why */ });
    try {
      if (input !== undefined && input !== null) ch.stdin.end(input);
      else ch.stdin.end();
    } catch { /* ignore */ }
  });
}

// Mirrors lib/remote.js remoteTools, so a WSL project has the same file and command tools (the file tools:
// lib/remotefiles.js). Every tool gets (args, ctx), as on SSH and in containers.
export function wslTools(r, h) {
  const run = (script, opts) => h.run(script, opts);
  const shown = (rp) => `wsl://${r.distro}${rp.startsWith('/') ? rp : `/${rp}`}`;
  const key = (rp) => `wsl-${r.distro}-${rp}`;
  const where = `in WSL (${r.distro})`;
  return {
    ...fileTools(shellFiles(run, { quote: qp, where }), { at: (p) => wslPath(r, p), shown, key, host: where }, h),
    async list_dir({ path: p = '.', depth = 1 }) {
      const rp = wslPath(r, p);
      const d = Math.min(Math.max(Number(depth) || 1, 1), 4);
      const res = await run(`if [ ! -d ${qp(rp)} ]; then echo "Not a folder: ${rp.replace(/"/g, '')}" >&2; exit 2; fi
find ${qp(rp)} -maxdepth ${d} \\( -name node_modules -o -name .git -o -name dist -o -name build -o -name __pycache__ -o -name .venv \\) -prune -o -printf '%y\\t%P\\n' 2>/dev/null | head -n 500`);
      if (res.code) throw new Error(res.stderr || `Could not list ${rp}`);
      const lines = res.stdout.toString('utf8').split('\n').filter(Boolean).map((l) => {
        const [t, rel] = l.split('\t');
        return rel ? (t === 'd' ? `${rel}/` : rel) : '';
      }).filter(Boolean).sort();
      return `${shown(rp)}\n${lines.join('\n') || '(empty)'}`;
    },
    async find_files(args = {}) {
      const rp = wslPath(r, args.path || '.');
      const out = await findRemote(run, qp(rp), shown(rp), args);
      return h.clip ? h.clip(out) : out;
    },
    async search_files(args = {}) {
      if (!args.pattern) throw new Error('pattern is required');
      const rp = wslPath(r, args.path || '.');
      const out = await remoteSearch(run, args, { q, target: qp(rp), strip: `${rp.replace(/\/$/, '')}/`, where: shown(rp) });
      return h.clip ? h.clip(out) : out;
    },
    async run_command(args = {}, ctx) {
      const { command, cwd } = args;
      if (!String(command || '').trim()) throw new Error('command is required');
      const dir = cwd ? `cd -- ${qp(wslPath(r, cwd))} && ` : '';
      return commandAnswer(where, await run(`${dir}${command}`, { timeout: commandTimeout(args), signal: ctx?.signal, onChunk: ctx?.onChunk, secrets: h.secrets }));
    },
  };
}
