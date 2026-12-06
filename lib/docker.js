// Docker / Podman / DevContainer environments for Comedy Harness (Step 25).
// Auto-detects `docker` or `podman` on PATH and `.devcontainer/devcontainer.json` (JSONC), builds
// `docker run` / `docker exec` invocations with fixed-path bind mounts (:rw or :ro) and optional
// `--network none`, and routes file tools and `run_command` inside the container.
// Security invariant: host provider API keys and Comedy Harness secrets NEVER enter container env.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const posix = path.posix;

export const DOCKER_TOOLS = new Set([
  'list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'search_files', 'run_command',
]);

const CONTAINER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,80}$/;

// Provider API keys, tokens, credentials, and Comedy Harness host internals that must NEVER enter a container.
export const CONTAINER_SECRET_ENV_RE = /(^COMEDY_|API_?KEY|_KEY$|^KEY$|TOKEN|SECRET|PASSW|CREDENTIAL|_AUTH|^AUTH|COOKIE|PRIVATE|SESSION_?ID|SSH_AUTH_SOCK|^AWS_|^AZURE_|^GOOGLE_APPLICATION|^GH_|^GITHUB_|^NPM_CONFIG__?AUTH|^OPENAI|^ANTHROPIC|^GEMINI|^DEEPSEEK|^OPENROUTER|^XAI_|^MISTRAL|^GROQ|^COHERE|^PERPLEXITY|^TAVILY|^BRAVE|^EXA_|^KAGI|^HF_|^HUGGING)/i;

export const isSecretEnvKey = (key) => CONTAINER_SECRET_ENV_RE.test(String(key || '').trim());

// Filter any env map so provider API keys and secret variables never enter container args or child env.
export function safeContainerEnv(envObj = {}) {
  const out = {};
  if (!envObj || typeof envObj !== 'object') return out;
  for (const [k, v] of Object.entries(envObj)) {
    const key = String(k || '').trim();
    if (!ENV_KEY_RE.test(key) || isSecretEnvKey(key)) continue;
    out[key] = String(v ?? '').slice(0, 4000);
  }
  return out;
}

// Clean host env passed to the `docker`/`podman` CLI subprocess itself (preserves PATH, DOCKER_HOST, etc.,
// while stripping AI provider keys and Comedy Harness secrets).
export function cleanHostEnvForDocker(baseEnv = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(baseEnv || {})) {
    if (isSecretEnvKey(k)) continue;
    out[k] = v;
  }
  return out;
}

export const isDocker = (ws) => /^(?:docker|devcontainer):\/\//i.test(String(ws || '').trim());

export function assertSafeContainerName(name) {
  const s = String(name || '').trim();
  if (!CONTAINER_NAME_RE.test(s)) throw new Error(`Invalid container name: ${name}`);
  return s;
}

export function slugContainerName(seed = '', prefix = 'comedy-') {
  const clean = String(seed || '')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^[^a-z0-9]+|[-.]+$/g, '')
    .slice(0, 36);
  const hash = crypto.createHash('sha1').update(String(seed || Date.now())).digest('hex').slice(0, 8);
  return `${prefix}${clean || 'env'}-${hash}`;
}

// docker://<container>/workspace or devcontainer://<container>/workspace
export function parseDocker(ws) {
  const s = String(ws || '').trim();
  const m = /^(docker|devcontainer):\/\/([^/\s]+)(\/[^\s]*)?$/i.exec(s);
  if (!m) return null;
  let container;
  try { container = decodeURIComponent(m[2]); } catch { container = m[2]; }
  if (!CONTAINER_NAME_RE.test(container)) return null;
  let root = '/workspace';
  if (m[3]) {
    try { root = decodeURIComponent(m[3]); } catch { root = m[3]; }
  }
  const normRoot = posix.normalize(root.startsWith('/') ? root : `/${root}`) || '/workspace';
  return {
    scheme: m[1].toLowerCase(),
    container,
    root: normRoot,
    url: s,
  };
}

export function toDockerUrl({ scheme = 'docker', container = '', workspaceFolder = '/workspace' } = {}) {
  const sc = scheme === 'devcontainer' ? 'devcontainer' : 'docker';
  const name = assertSafeContainerName(container);
  const p = String(workspaceFolder || '/workspace').trim().replace(/\\/g, '/');
  const norm = posix.normalize(p.startsWith('/') ? p : `/${p}`) || '/workspace';
  return `${sc}://${encodeURIComponent(name)}${norm}`;
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

export function dockerPath(r, p) {
  const s = String(p ?? '.').replace(/\\/g, '/').trim() || '.';
  if (s === '~' || s.startsWith('~/')) return s;
  return posix.normalize(s.startsWith('/') ? s : posix.join(r.root || '/workspace', s));
}

export function dockerInside(r, p) {
  const s = String(p || '').replace(/\\/g, '/');
  if (!s || /(^|\/)\.\.(\/|$)/.test(s)) return false;
  if (s.startsWith('~')) return false;
  if (!s.startsWith('/')) return true;
  const rp = posix.normalize(s);
  const root = posix.normalize(r.root || '/workspace');
  return rp === root || rp.startsWith(root.endsWith('/') ? root : `${root}/`);
}

// Map a local host path under hostRoot into its container bind-mount path under containerRoot.
export function hostToContainerPath(hostPath, hostRoot, containerRoot = '/workspace') {
  const base = path.resolve(String(hostRoot || '.'));
  const target = path.resolve(base, String(hostPath || '.'));
  const rel = path.relative(base, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path "${hostPath}" is outside host workspace "${base}".`);
  }
  const cRoot = posix.normalize(String(containerRoot || '/workspace'));
  if (!rel) return cRoot;
  return posix.join(cRoot, rel.split(path.sep).join('/'));
}

// Map a container path under containerRoot back to the corresponding host path under hostRoot.
export function containerToHostPath(containerPath, hostRoot, containerRoot = '/workspace') {
  const cRoot = posix.normalize(String(containerRoot || '/workspace'));
  const cPath = posix.normalize(String(containerPath || cRoot).replace(/\\/g, '/'));
  const rel = posix.relative(cRoot, cPath);
  if (rel.startsWith('..') || posix.isAbsolute(rel)) {
    throw new Error(`Container path "${containerPath}" is outside "${cRoot}".`);
  }
  const base = path.resolve(String(hostRoot || '.'));
  return rel ? path.resolve(base, ...rel.split('/')) : base;
}

// ------------------------------------------------------------------ JSONC parser for devcontainer.json
// Strips // line comments, /* ... */ block comments (outside string literals), and trailing commas.
export function stripJsonc(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  let out = '';
  let inStr = false;
  let esc = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (inStr) {
      out += ch;
      if (esc) { esc = false; }
      else if (ch === '\\') { esc = true; }
      else if (ch === '"') { inStr = false; }
      i++;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  // Remove trailing commas before } or ] (outside strings)
  let cleaned = '';
  inStr = false;
  esc = false;
  for (let j = 0; j < out.length; j++) {
    const ch = out[j];
    if (inStr) {
      cleaned += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; cleaned += ch; continue; }
    if (ch === ',') {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === '}' || out[k] === ']') continue;
    }
    cleaned += ch;
  }
  return cleaned;
}

export function parseJsonc(text) {
  return JSON.parse(stripJsonc(text));
}

function expandDevcontainerVars(val, hostDir) {
  if (typeof val !== 'string') return val;
  const resolved = hostDir ? path.resolve(hostDir) : '';
  const base = resolved ? path.basename(resolved) : 'workspace';
  return val
    .replace(/\$\{localWorkspaceFolder\}/g, resolved)
    .replace(/\$\{localWorkspaceFolderBasename\}/g, base);
}

// Find `.devcontainer/devcontainer.json`, `.devcontainer.json`, or `.devcontainer/<name>/devcontainer.json`.
export function findDevcontainerConfig(hostDir = '') {
  if (!hostDir || !fs.existsSync(hostDir)) return null;
  const root = path.resolve(hostDir);
  const direct = [
    path.join(root, '.devcontainer', 'devcontainer.json'),
    path.join(root, '.devcontainer.json'),
  ];
  for (const f of direct) {
    if (fs.existsSync(f)) return parseDevcontainerConfig(f, root);
  }
  const dcDir = path.join(root, '.devcontainer');
  try {
    if (fs.existsSync(dcDir) && fs.statSync(dcDir).isDirectory()) {
      for (const ent of fs.readdirSync(dcDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const sub = path.join(dcDir, ent.name, 'devcontainer.json');
        if (fs.existsSync(sub)) return parseDevcontainerConfig(sub, root);
      }
    }
  } catch { /* unreadable */ }
  return null;
}

export function parseDevcontainerConfig(filePath, hostDir = '') {
  const raw = fs.readFileSync(filePath, 'utf8');
  const json = parseJsonc(raw);
  const root = hostDir ? path.resolve(hostDir) : path.dirname(path.dirname(filePath));
  const dcDir = path.dirname(filePath);
  const buildObj = json.build && typeof json.build === 'object' ? json.build : null;
  const dockerfile = String(buildObj?.dockerfile || json.dockerFile || '').trim();
  const context = String(buildObj?.context || json.context || '.').trim();
  const base = path.basename(root) || 'workspace';
  const rawWsFolder = json.workspaceFolder ? expandDevcontainerVars(String(json.workspaceFolder), root) : `/workspaces/${base}`;
  const workspaceFolder = posix.normalize(rawWsFolder.replace(/\\/g, '/').startsWith('/') ? rawWsFolder.replace(/\\/g, '/') : `/${rawWsFolder}`);
  const mounts = Array.isArray(json.mounts)
    ? json.mounts.map((m) => (typeof m === 'string' ? expandDevcontainerVars(m, root) : '')).filter(Boolean).slice(0, 32)
    : [];
  const rawEnv = {};
  if (json.containerEnv && typeof json.containerEnv === 'object') {
    for (const [k, v] of Object.entries(json.containerEnv)) {
      rawEnv[k] = expandDevcontainerVars(String(v ?? ''), root);
    }
  }
  // Never pass provider API keys or secrets from containerEnv into the container
  const containerEnv = safeContainerEnv(rawEnv);
  let postCreateCommand = '';
  if (typeof json.postCreateCommand === 'string') {
    postCreateCommand = json.postCreateCommand.trim();
  } else if (Array.isArray(json.postCreateCommand)) {
    postCreateCommand = json.postCreateCommand.map(String).join(' ');
  } else if (json.postCreateCommand && typeof json.postCreateCommand === 'object') {
    postCreateCommand = Object.values(json.postCreateCommand)
      .map((v) => (Array.isArray(v) ? v.map(String).join(' ') : String(v || '')))
      .filter(Boolean)
      .join(' && ');
  }
  return {
    file: filePath,
    relPath: path.relative(root, filePath).split(path.sep).join('/'),
    name: String(json.name || base).trim(),
    image: String(json.image || '').trim(),
    build: dockerfile ? {
      dockerfile: path.resolve(dcDir, dockerfile),
      dockerfileRel: dockerfile,
      context: path.resolve(dcDir, context),
      args: buildObj?.args && typeof buildObj.args === 'object' ? buildObj.args : {},
    } : null,
    workspaceFolder,
    mounts,
    containerEnv,
    postCreateCommand,
    remoteUser: String(json.remoteUser || '').trim(),
    runArgs: Array.isArray(json.runArgs) ? json.runArgs.map(String) : [],
  };
}

// ------------------------------------------------------------------ Runtime detection (docker / podman)
function findBinOnPath(name, env = process.env) {
  const pathVal = env.PATH || env.Path || '';
  const dirs = pathVal.split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32'
    ? (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const cand = path.join(dir, ext && !name.toLowerCase().endsWith(ext.toLowerCase()) ? `${name}${ext}` : name);
      try {
        if (fs.statSync(cand).isFile()) return cand;
      } catch { /* next */ }
    }
  }
  return '';
}

function resolveSpawn(bin, args) {
  if (/\.m?js$/i.test(bin)) return { cmd: process.execPath, args: [bin, ...args], shell: false };
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)) {
    return { cmd: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', bin, ...args], shell: false };
  }
  return { cmd: bin, args, shell: false };
}

export function detectContainerRuntime({ preferred = 'auto', env = process.env, spawnSyncImpl = spawnSync } = {}) {
  const override = env.COMEDY_DOCKER || '';
  if (override) {
    const sp = resolveSpawn(override, ['--version']);
    const r = spawnSyncImpl(sp.cmd, sp.args, { encoding: 'utf8', timeout: 5000, windowsHide: true, env: cleanHostEnvForDocker(env) });
    if (r && r.status === 0) {
      const out = String(r.stdout || '').trim().split(/\r?\n/)[0] || '';
      const rt = /podman/i.test(out) || /podman/i.test(override) ? 'podman' : 'docker';
      return { available: true, runtime: rt, bin: override, version: out };
    }
    return { available: false, runtime: '', bin: override, version: '', error: String(r?.stderr || r?.error?.message || 'Container runtime check failed').trim() };
  }

  const order = preferred === 'podman' ? ['podman', 'docker'] : preferred === 'docker' ? ['docker', 'podman'] : ['docker', 'podman'];
  for (const name of order) {
    const bin = findBinOnPath(name, env);
    if (!bin) continue;
    const sp = resolveSpawn(bin, ['--version']);
    const r = spawnSyncImpl(sp.cmd, sp.args, { encoding: 'utf8', timeout: 5000, windowsHide: true, env: cleanHostEnvForDocker(env) });
    if (r && r.status === 0) {
      return {
        available: true,
        runtime: name,
        bin,
        version: String(r.stdout || '').trim().split(/\r?\n/)[0] || name,
      };
    }
  }
  return { available: false, runtime: '', bin: '', version: '', error: 'Neither docker nor podman was found on PATH.' };
}

// ------------------------------------------------------------------ Command building (run / exec)
// Normalize a Windows host path for bind mount syntax while preserving POSIX paths.
function mountHostPath(hostPath) {
  return path.resolve(String(hostPath || '.'));
}

export function buildRunArgs(spec = {}) {
  const container = assertSafeContainerName(spec.container || slugContainerName(spec.hostPath || spec.image || 'env'));
  const workspaceFolder = posix.normalize(String(spec.workspaceFolder || '/workspace').replace(/\\/g, '/')) || '/workspace';
  const image = String(spec.image || '').trim();
  if (!image) throw new Error('Container image is required to start a container.');
  const args = ['run', '-d', '--init', '--name', container, '--label', 'comedy.managed=1', '-w', workspaceFolder];

  if (spec.hostPath) {
    const mode = spec.readOnly ? 'ro' : 'rw';
    args.push('-v', `${mountHostPath(spec.hostPath)}:${workspaceFolder}:${mode}`);
  }
  if (Array.isArray(spec.mounts)) {
    for (const m of spec.mounts) {
      const s = String(m || '').trim();
      if (!s) continue;
      if (s.includes('type=') || s.includes('source=')) args.push('--mount', s);
      else args.push('-v', s);
    }
  }
  const net = String(spec.network || 'default').trim();
  if (net === 'none' || spec.networkNone || spec.internetPolicy === 'off') {
    args.push('--network', 'none');
  } else if (net && net !== 'default' && /^[A-Za-z0-9_.-]+$/.test(net)) {
    args.push('--network', net);
  }
  if (spec.remoteUser && /^[A-Za-z0-9_.:-]+$/.test(spec.remoteUser)) {
    args.push('-u', spec.remoteUser);
  }
  // Strictly strip provider API keys and secrets from container env!
  const mergedEnv = safeContainerEnv({ ...(spec.containerEnv || {}), ...(spec.envVars || {}) });
  for (const [k, v] of Object.entries(mergedEnv)) {
    args.push('-e', `${k}=${v}`);
  }
  args.push(image, 'sh', '-c', 'trap "exit 0" TERM INT; while :; do sleep 60 & wait $!; done');
  return args;
}

export function buildExecArgs(spec = {}, script = '', { workdir = '', envVars = {}, interactive = true, tty = false } = {}) {
  const container = assertSafeContainerName(spec.container);
  const wd = posix.normalize(String(workdir || spec.workspaceFolder || spec.root || '/workspace').replace(/\\/g, '/'));
  const args = ['exec'];
  if (interactive) args.push('-i');
  if (tty) args.push('-t');
  args.push('-w', wd);
  if (spec.remoteUser && /^[A-Za-z0-9_.:-]+$/.test(spec.remoteUser)) {
    args.push('-u', spec.remoteUser);
  }
  const safe = safeContainerEnv(envVars);
  for (const [k, v] of Object.entries(safe)) {
    args.push('-e', `${k}=${v}`);
  }
  args.push(container, 'sh', '-c', String(script || ''));
  return args;
}

// ------------------------------------------------------------------ Process runner
export function runDockerCli(cliArgs, opts = {}) {
  const env = opts.env || process.env;
  let bin = opts.dockerBin || env.COMEDY_DOCKER || '';
  if (!bin) {
    const det = detectContainerRuntime({ preferred: opts.runtime || 'auto', env });
    if (!det.available) return Promise.reject(new Error(det.error || 'Docker or Podman is not installed on this computer.'));
    bin = det.bin;
  }
  const sp = resolveSpawn(bin, cliArgs);
  const childEnv = cleanHostEnvForDocker(env);
  const timeout = opts.timeout || 120000;
  const maxBytes = opts.maxBytes || 30 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const child = spawn(sp.cmd, sp.args, { windowsHide: true, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    let size = 0;
    let done = false;
    const finish = (fn, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(val);
    };
    child.stdout.on('data', (d) => {
      size += d.length;
      if (size <= maxBytes) out.push(d);
      opts.onChunk?.(d.toString('utf8'));
    });
    child.stderr.on('data', (d) => {
      err.push(d);
      opts.onChunk?.(d.toString('utf8'));
    });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* gone */ }
      finish(reject, new Error(`Container command timed out after ${Math.round(timeout / 1000)} s.`));
    }, timeout);
    opts.signal?.addEventListener('abort', () => { try { child.kill(); } catch { /* gone */ } }, { once: true });
    child.on('error', (e) => finish(reject, e.code === 'ENOENT' ? new Error('Docker or Podman is not installed on this computer.') : e));
    child.on('close', (code) => {
      finish(resolve, {
        code: code ?? 1,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString('utf8'),
        cut: size > maxBytes,
      });
    });
    if (opts.input != null) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

// Inspect container state without pulling any image.
export async function inspectContainer(container, opts = {}) {
  const name = assertSafeContainerName(container);
  const res = await runDockerCli(['inspect', '-f', '{{.State.Running}}', name], { ...opts, timeout: opts.timeout || 10000 });
  if (res.code !== 0) return { exists: false, running: false, stderr: res.stderr.trim() };
  const running = /^true$/i.test(res.stdout.toString('utf8').trim());
  return { exists: true, running };
}

// Ensure container is running: reuse if running, start if stopped, create via `run -d` if image configured.
// Never pulls images automatically (never runs `docker pull`).
export async function ensureContainer(spec, opts = {}) {
  const name = assertSafeContainerName(spec.container);
  const st = await inspectContainer(name, opts);
  if (st.running) return { started: false, created: false, container: name };
  if (st.exists) {
    const startRes = await runDockerCli(['start', name], { ...opts, timeout: 30000 });
    if (startRes.code !== 0) throw new Error(startRes.stderr.trim() || `Could not start container ${name}.`);
    return { started: true, created: false, container: name };
  }
  if (!spec.image) throw new Error(`Container "${name}" does not exist and no image is configured.`);
  const runArgs = buildRunArgs(spec);
  const runRes = await runDockerCli(runArgs, { ...opts, timeout: 60000 });
  if (runRes.code !== 0) throw new Error(runRes.stderr.trim() || `Could not create container ${name} from image ${spec.image}.`);
  return { started: true, created: true, container: name };
}

// Run a shell script inside a container via `docker exec`.
export async function dockerRun(spec, script, opts = {}) {
  if (opts.autoEnsure && spec.image) {
    await ensureContainer(spec, opts);
  }
  const execArgs = buildExecArgs(spec, script, {
    workdir: opts.workdir || spec.workspaceFolder || spec.root || '/workspace',
    envVars: { ...(spec.containerEnv || {}), ...(opts.envVars || {}) },
    interactive: true,
  });
  return runDockerCli(execArgs, opts);
}

// ------------------------------------------------------------------ Container tool router (mirrors lib/remote.js)
const isBinary = (buf) => {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
};

export function dockerTools(spec, h) {
  const root = posix.normalize(spec.workspaceFolder || spec.root || '/workspace');
  const r = { ...spec, root };
  const run = (script, opts) => h.run(script, opts);
  const shown = (rp) => `${r.scheme || 'docker'}://${r.container}${rp.startsWith('/') ? rp : `/${rp}`}`;
  const key = (rp) => `docker-${r.container}-${rp}`;
  const assertWritable = () => {
    if (r.readOnly) throw new Error(`This container mount (${shown(root)}) is read-only; files cannot be modified.`);
  };
  const readText = async (rp) => {
    const res = await run(`if [ -d ${q(rp)} ]; then echo dir >&2; exit 3; fi; if [ ! -e ${q(rp)} ]; then exit 4; fi; cat -- ${q(rp)}`, { maxBytes: 20 * 1024 * 1024 });
    if (res.code === 3) throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
    if (res.code === 4) throw new Error(`${rp} does not exist in container ${r.container}.`);
    if (res.code) throw new Error(res.stderr.trim() || `cat failed (${res.code})`);
    if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
    if (isBinary(res.stdout)) throw new Error('File looks binary; not shown.');
    return res.stdout.toString('utf8');
  };
  const writeText = async (rp, text) => {
    assertWritable();
    const res = await run(`mkdir -p -- "$(dirname -- ${q(rp)})" && cat > ${q(rp)}`, { input: text });
    if (res.code) throw new Error(res.stderr.trim() || `writing failed (${res.code})`);
  };
  const removeFile = async (rp) => {
    assertWritable();
    const res = await run(`rm -f -- ${q(rp)}`);
    if (res.code) throw new Error(res.stderr.trim() || `rm failed (${res.code})`);
  };
  const exists = async (rp) => (await run(`test -e ${q(rp)}`)).code === 0;

  return {
    async list_dir({ path: p = '.', depth = 1 }) {
      const rp = dockerPath(r, p);
      const d = Math.max(1, Math.min(4, Math.round(Number(depth)) || 1));
      const prune = '\\( -name .git -o -name node_modules -o -name __pycache__ -o -name .venv -o -name dist -o -name build \\) -prune -o';
      const res = await run(`cd -- ${q(rp)} && { find . -mindepth 1 -maxdepth ${d} ${prune} -type d -print | sed 's|$|/|'; find . -mindepth 1 -maxdepth ${d} ${prune} ! -type d -print; } | sed 's|^\\./||' | sort | head -n 500`);
      if (res.code) throw new Error(res.stderr.trim() || `${rp} is not a folder in container ${r.container}.`);
      return `${shown(rp)}\n${res.stdout.toString('utf8').trim() || '(empty)'}`;
    },
    async read_file({ path: p, offset = 1, limit }, ctx) {
      const rp = dockerPath(r, p);
      const whole = await readText(rp);
      h.observe?.(ctx?.sessionId, key(rp), whole);
      const lines = whole.split(/\r?\n/);
      const start = Math.max(1, Number(offset) || 1);
      const slice = lines.slice(start - 1, start - 1 + (Number(limit) || 2000));
      const end = start - 1 + slice.length;
      const body = `${slice.map((l, i) => `${String(start + i).padStart(5)}  ${l.length > 2000 ? `${l.slice(0, 2000)} …[line cut at 2000 characters]` : l}`).join('\n')}${end < lines.length ? `\n…(${lines.length} lines total; use offset to read more)` : ''}`;
      return h.clip ? h.clip(body) : body;
    },
    async write_file({ path: p, content = '' }, ctx) {
      assertWritable();
      const rp = dockerPath(r, p);
      if (await exists(rp)) {
        const before = await readText(rp).catch(() => '');
        if (before === content) return `${shown(rp)} already has exactly this content; nothing changed.`;
        if (before.trim() && h.freshness?.(ctx?.sessionId, key(rp), before) === 'unread') {
          throw new Error(`${shown(rp)} already exists. Read it with read_file before replacing it, so nothing in it is lost by accident (or change it with edit_file).`);
        }
        await writeText(rp, content);
        h.observe?.(ctx?.sessionId, key(rp), content);
        return `Overwrote ${shown(rp)} (${Buffer.byteLength(content)} bytes)`;
      }
      await writeText(rp, content);
      h.observe?.(ctx?.sessionId, key(rp), content);
      h.markCreated?.(ctx?.sessionId, key(rp));
      return `Created ${shown(rp)} (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)`;
    },
    async edit_file(args, ctx) {
      assertWritable();
      const rp = dockerPath(r, args.path);
      const text = await readText(rp);
      if (args.start_line != null && args.start_line !== '') {
        const seen = h.freshness?.(ctx?.sessionId, key(rp), text);
        if (seen === 'unread') throw new Error(`Read ${shown(rp)} with read_file first: start_line and end_line have to come from what the file says now.`);
        if (seen === 'stale') throw new Error(`${shown(rp)} has changed since you last read it, so those line numbers may be wrong. Read it again, then retry.`);
      }
      const e = h.planEdit(text, args, posix.basename(rp));
      await writeText(rp, e.next);
      h.observe?.(ctx?.sessionId, key(rp), e.next);
      const around = e.next.split('\n').slice(Math.max(0, e.line - 3), e.line + 4).map((l, i) => `${String(Math.max(1, e.line - 2) + i).padStart(5)}  ${l}`).join('\n');
      return `Edited ${shown(rp)}: ${e.count} change${e.count === 1 ? '' : 's'}${e.how === 'exact' ? '' : ` (${e.how})`}. Now around line ${e.line}:\n${around}`;
    },
    async multi_edit({ path: p, edits = [] }, ctx) {
      assertWritable();
      if (!Array.isArray(edits) || !edits.length) throw new Error('edits array is required');
      const rp = dockerPath(r, p);
      let cur = await readText(rp);
      let total = 0;
      for (let i = 0; i < edits.length; i++) {
        try {
          const e = h.planEdit(cur, edits[i] || {}, posix.basename(rp));
          cur = e.next;
          total += e.count;
        } catch (err) {
          throw new Error(`Edit #${i + 1} of ${edits.length} (nothing was changed): ${err.message}`);
        }
      }
      await writeText(rp, cur);
      h.observe?.(ctx?.sessionId, key(rp), cur);
      return `Edited ${shown(rp)}: ${total} change${total === 1 ? '' : 's'} in ${edits.length} edit${edits.length === 1 ? '' : 's'}.`;
    },
    async apply_patch({ patch }, ctx) {
      assertWritable();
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
          const rp = dockerPath(r, rel);
          const existed = await exists(rp);
          const before = existed ? await readText(rp).catch(() => '') : '';
          plan.push({ rp, rel, status: existed ? 'modified' : 'added', before, after: buf.join('\n') });
          continue;
        }
        if (lines[i].startsWith('*** Delete File: ')) {
          const rel = lines[i].slice(17).trim();
          const rp = dockerPath(r, rel);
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
          const rp = dockerPath(r, rel);
          if (!(await exists(rp))) throw new Error(`Patch updates ${rel}, which does not exist. Nothing in the patch was applied.`);
          const before = await readText(rp);
          let after;
          try { after = h.applyHunks(before, hunks, rel); } catch (e) { throw new Error(`${e.message}\n(Nothing in the patch was applied.)`); }
          if (moveTo) {
            plan.push({ rp, rel, status: 'deleted', before, after: null });
            plan.push({ rp: dockerPath(r, moveTo), rel: moveTo, status: 'added', before: '', after });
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
          h.observe?.(ctx?.sessionId, key(c.rp), c.after);
          if (c.status === 'added') h.markCreated?.(ctx?.sessionId, key(c.rp));
        }
      }
      return `Applied patch in ${r.container} to ${plan.length} file(s):\n${plan.map((c) => `- ${c.status} ${c.rel}`).join('\n')}`;
    },
    async search_files({ pattern, path: p, glob }) {
      if (!pattern) throw new Error('pattern is required');
      const rp = dockerPath(r, p);
      const inc = glob ? String(glob).split(/[,\s]+/).filter(Boolean).map((g) => `--include=${q(g.replace(/^\*\*\//, ''))}`).join(' ') : '';
      const res = await run(`grep -rnIE --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.venv ${inc} -e ${q(pattern)} -- ${q(rp)} 2>/dev/null | head -n 300`);
      const text = res.stdout.toString('utf8').trim();
      const strip = `${rp.replace(/\/$/, '')}/`;
      const out = text ? text.split('\n').map((l) => (l.startsWith(strip) ? l.slice(strip.length) : l)).join('\n') : `No matches for ${pattern} in ${r.container}.`;
      return h.clip ? h.clip(out) : out;
    },
    async run_command({ command, cwd, timeout }, ctx) {
      if (!String(command || '').trim()) throw new Error('command is required');
      const dir = cwd ? dockerPath(r, cwd) : root;
      const ms = Math.min(Math.max(Number(timeout) || 120, 1), 1800) * 1000;
      const res = await run(command, { workdir: dir, timeout: ms, signal: ctx?.signal, onChunk: ctx?.onChunk });
      const out = `${res.stdout.toString('utf8')}${res.stderr ? `${res.stdout.length ? '\n' : ''}${res.stderr}` : ''}`.trim();
      const full = `(in ${r.container}) exit code ${res.code}${out ? `\n${out}` : ''}`;
      return h.clip ? h.clip(full) : full;
    },
  };
}
