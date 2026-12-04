// Windows Subsystem for Linux (WSL) workspace support for Comedy Harness.
// Discovers installed WSL distributions via `wsl.exe`, maps wsl://<distro>/<path> URLs,
// and exposes remote-style file and command execution inside a selected WSL distro.
import path from 'node:path';
import { spawn } from 'node:child_process';

const posix = path.posix;
const DISTRO_RE = /^[A-Za-z0-9._ -]{1,64}$/;
export const WSL_TOOLS = new Set(['list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'search_files', 'run_command']);

export function assertSafeWslDistro(name) {
  const s = String(name || '').trim();
  if (!DISTRO_RE.test(s)) throw new Error('Invalid WSL distribution name: use letters, digits, spaces, ".", "_" or "-", up to 64 characters.');
  return s;
}

export const isWsl = (ws) => /^wsl:\/\//i.test(String(ws || '').trim());

// wsl://<distro>/path/in/linux -> { distro, root }
export function parseWsl(ws) {
  const m = /^wsl:\/\/([^/\s]+)(\/[^\s]*)?$/i.exec(String(ws || '').trim());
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
    ch.on('error', (e) => finish(1, e.code === 'ENOENT' ? 'WSL is not installed on this computer.' : e.message));
    ch.on('close', (code) => finish(code ?? 1));
  });
}

// Lists installed WSL distributions: { available, distros: [{ name, state, version, isDefault }], error }
export async function listWslDistros() {
  if (process.platform !== 'win32') return { available: false, distros: [], error: 'WSL is only available on Windows.' };
  const r = await wslExec(['--list', '--verbose'], { timeout: 8000 });
  if (r.code !== 0) {
    const msg = (r.stderr || r.stdout || '').trim();
    const notInstalled = /not installed|no installed distributions|not recognized|wsl\.exe --install/i.test(msg);
    return { available: false, distros: [], error: notInstalled ? 'WSL is not installed.' : (msg || 'Could not query WSL.') };
  }
  const lines = r.stdout.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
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
  return { available: distros.length > 0, distros, error: distros.length ? '' : 'No WSL distributions installed.' };
}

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

// Run a shell command inside a WSL distribution at r.root.
export function wslRun(r, script, { input, timeout = 120000, signal, onChunk, maxBytes = 256 * 1024, envVars = {} } = {}) {
  const distro = assertSafeWslDistro(r.distro);
  const envExports = Object.entries(envVars || {})
    .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
    .map(([k, v]) => `export ${k}=${q(String(v ?? ''))}`)
    .join('; ');
  const full = `${envExports ? `${envExports}; ` : ''}cd ${rootQ(r)} 2>/dev/null || { echo "comedy: WSL folder ${r.root.replace(/[^\w./~-]/g, '')} was not found" >&2; exit 97; }; ${script}`;
  return new Promise((resolve) => {
    let ch;
    try {
      ch = spawn('wsl.exe', ['-d', distro, '--', 'sh', '-lc', full], { windowsHide: true, env: { ...process.env, WSL_UTF8: '1' } });
    } catch (e) {
      resolve({ code: 1, stdout: Buffer.alloc(0), stderr: e.message, cut: false });
      return;
    }
    const chunks = [];
    let bytes = 0;
    let cut = false;
    let err = '';
    let done = false;
    const finish = (code, extra = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', kill);
      resolve({ code: code ?? 1, stdout: Buffer.concat(chunks), stderr: (err + extra).trim(), cut });
    };
    const kill = () => { try { ch.kill(); } catch { /* gone */ } finish(130, '\n[stopped]'); };
    signal?.addEventListener('abort', kill, { once: true });
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124, `\n[timed out after ${Math.round(timeout / 1000)}s]`); }, timeout);
    ch.stdout.on('data', (d) => {
      onChunk?.(d.toString('utf8'));
      if (bytes < maxBytes) { chunks.push(d); bytes += d.length; } else cut = true;
    });
    ch.stderr.on('data', (d) => {
      const s = d.toString('utf8');
      onChunk?.(s);
      if (err.length < 64000) err += s;
    });
    ch.on('error', (e) => finish(1, e.message));
    ch.on('close', (code) => finish(code));
    try {
      if (input !== undefined && input !== null) ch.stdin.end(input);
      else ch.stdin.end();
    } catch { /* ignore */ }
  });
}

const isBinary = (buf) => {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
};

// Mirrors lib/remote.js remoteTools so WSL workspaces support all file & command tools natively.
export function wslTools(r, h) {
  const run = (script, opts) => h.run(script, opts);
  const shown = (rp) => `wsl://${r.distro}${rp.startsWith('/') ? rp : `/${rp}`}`;
  const key = (rp) => `wsl-${r.distro}-${rp}`;
  const readText = async (rp) => {
    const res = await run(`if [ -d ${qp(rp)} ]; then echo dir >&2; exit 3; fi; if [ ! -e ${qp(rp)} ]; then exit 4; fi; cat -- ${qp(rp)}`, { maxBytes: 20 * 1024 * 1024 });
    if (res.code === 3) throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
    if (res.code === 4) throw new Error(`${rp} does not exist in WSL (${r.distro}).`);
    if (res.code) throw new Error(res.stderr.trim() || `cat failed (${res.code})`);
    if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
    if (isBinary(res.stdout)) throw new Error('File looks binary; not shown.');
    return res.stdout.toString('utf8');
  };
  const writeText = async (rp, text) => {
    const res = await run(`mkdir -p -- "$(dirname -- ${qp(rp)})" && cat > ${qp(rp)}`, { input: text });
    if (res.code) throw new Error(res.stderr.trim() || `writing failed (${res.code})`);
  };
  const exists = async (rp) => (await run(`test -e ${qp(rp)}`)).code === 0;

  return {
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
    async read_file({ path: p, offset = 1, limit = 2000 }) {
      if (!p) throw new Error('path is required');
      const rp = wslPath(r, p);
      const text = await readText(rp);
      h.observe?.(key(rp), text);
      const lines = text.split(/\r?\n/);
      const start = Math.max(1, Number(offset) || 1);
      const slice = lines.slice(start - 1, start - 1 + (Number(limit) || 2000));
      const body = slice.map((l, i) => `${String(start + i).padStart(5)}  ${l}`).join('\n');
      const more = start - 1 + slice.length < lines.length ? `\n…(${lines.length} lines total; use offset to read more)` : '';
      return h.clip ? h.clip(body + more) : body + more;
    },
    async write_file({ path: p, content = '' }) {
      if (!p) throw new Error('path is required');
      const rp = wslPath(r, p);
      const existed = await exists(rp);
      if (existed) throw new Error(`${rp} already exists in WSL (${r.distro}). Use edit_file to modify it.`);
      await writeText(rp, content);
      h.markCreated?.(key(rp));
      h.observe?.(key(rp), content);
      return `Created ${shown(rp)} (${Buffer.byteLength(content)} bytes)`;
    },
    async edit_file({ path: p, old_string, new_string = '', replace_all = false, start_line, end_line }) {
      if (!p) throw new Error('path is required');
      const rp = wslPath(r, p);
      const before = await readText(rp);
      const plan = h.planEdit(before, { old_string, new_string, replace_all, start_line, end_line });
      await writeText(rp, plan.next);
      h.observe?.(key(rp), plan.next);
      return `Edited ${shown(rp)} (${plan.count} replacement${plan.count > 1 ? 's' : ''})`;
    },
    async multi_edit({ path: p, edits = [] }) {
      if (!p || !Array.isArray(edits) || !edits.length) throw new Error('path and edits are required');
      const rp = wslPath(r, p);
      let text = await readText(rp);
      let total = 0;
      for (const e of edits) {
        const plan = h.planEdit(text, e);
        text = plan.next;
        total += plan.count;
      }
      await writeText(rp, text);
      h.observe?.(key(rp), text);
      return `Edited ${shown(rp)} (${edits.length} edits, ${total} replacement${total > 1 ? 's' : ''})`;
    },
    async search_files({ pattern, path: p = '.', glob }) {
      if (!pattern) throw new Error('pattern is required');
      const rp = wslPath(r, p);
      const globFlag = glob ? `--glob ${q(glob)}` : '';
      const res = await run(`if command -v rg >/dev/null 2>&1; then rg -n -i --max-count 200 --no-heading ${globFlag} -- ${q(pattern)} ${qp(rp)} | head -n 200; else grep -rnI -i --exclude-dir=.git --exclude-dir=node_modules -- ${q(pattern)} ${qp(rp)} | head -n 200; fi`);
      const out = res.stdout.toString('utf8').trim();
      return out ? (h.clip ? h.clip(out) : out) : `No matches for /${pattern}/ in ${shown(rp)}`;
    },
    async run_command({ command, timeout_seconds = 120 }, _ws, extra = {}) {
      if (!command) throw new Error('command is required');
      const timeout = Math.min(Math.max(Number(timeout_seconds) || 120, 1), 600) * 1000;
      const res = await run(command, { timeout, signal: extra.signal, onChunk: extra.onChunk });
      const out = `${res.stdout.toString('utf8')}${res.stderr ? `\n${res.stderr}` : ''}`.trim() || '(no output)';
      return `${h.clip ? h.clip(out) : out}\n[exit code ${res.code}]`;
    },
  };
}
