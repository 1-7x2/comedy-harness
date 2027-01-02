// Docker / Podman / DevContainer environments for Comedy Harness (Step 25).
// Auto-detects `docker` or `podman` on PATH and `.devcontainer/devcontainer.json` (JSONC), builds
// `docker run` / `docker exec` invocations with fixed-path bind mounts (:rw or :ro) and optional
// `--network none`, and routes file tools and `run_command` inside the container.
// Security invariant: host provider API keys and Comedy Harness secrets NEVER enter container env.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { findRemote } from './findfiles.js';
import { remoteSearch } from './searchfiles.js';
import { commandAnswer, commandTimeout, fileTools, shellFiles } from './remotefiles.js';
import { createByteOutput, textDecoder } from './cmdoutput.js';

const posix = path.posix;

export const DOCKER_TOOLS = new Set([
  'list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'move_file', 'copy_file', 'delete_file', 'edit_document', 'read_database', 'search_files', 'find_files', 'run_command',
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
  const m = /^(docker|devcontainer):\/\/([^/\s]+)(\/.*)?$/i.exec(s);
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
export function findBinOnPath(name, env = process.env) {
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
  return { available: false, runtime: '', bin: '', version: '', error: 'Docker or Podman isn’t installed on this PC.' };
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
  if (!image || image.startsWith('-')) throw new Error('Container image is required to start a container.');
  const args = ['run', '--pull', 'never', '-d', '--init', '--name', container, '--label', 'comedy.managed=1', '-w', workspaceFolder];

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

// Pure POSIX sh cleanup script that finds and stops any process inside the container carrying CH_EXEC_TAG=<tag>
// (its shell and any child processes it spawned), skipping PID 1 and the cleanup shell itself.
export function buildContainerKillScript(tag) {
  const safe = String(tag || '').replace(/[^0-9a-f]/gi, '');
  if (!safe) return 'true';
  return `t='CH_EXEC_TAG=${safe}'; pids=''; for e in /proc/[0-9]*/environ; do p=\${e#/proc/}; p=\${p%/environ}; [ "$p" = "$$" ] || [ "$p" = "$PPID" ] || [ "$p" = "1" ] && continue; if tr '\\0' '\\n' < "$e" 2>/dev/null | { f=1; while IFS= read -r l; do [ "$l" = "$t" ] && f=0 && break; done; exit $f; }; then pids="$pids $p"; fi; done; if [ -n "$pids" ]; then kill -TERM $pids 2>/dev/null; sleep 1; kill -KILL $pids 2>/dev/null; fi`;
}

// ------------------------------------------------------------------ Process runner
export function runDockerCli(cliArgs, opts = {}) {
  if (opts.signal?.aborted) {
    return Promise.resolve({ code: 130, stdout: Buffer.alloc(0), stderr: '[stopped]', cut: false });
  }
  const env = opts.env || process.env;
  let bin = opts.dockerBin || env.COMEDY_DOCKER || '';
  if (!bin) {
    const det = detectContainerRuntime({ preferred: opts.runtime || 'auto', env });
    if (!det.available) return Promise.reject(new Error(det.error || 'Docker or Podman isn’t installed on this PC.'));
    bin = det.bin;
  }
  const sp = resolveSpawn(bin, cliArgs);
  const childEnv = cleanHostEnvForDocker(env);
  const timeout = opts.timeout || 120000;
  const maxBytes = opts.maxBytes || 30 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const child = spawn(sp.cmd, sp.args, { windowsHide: true, env: childEnv, ...(opts.cwd ? { cwd: opts.cwd } : {}), stdio: ['pipe', 'pipe', 'pipe'] });
    const out = createByteOutput(maxBytes); const err = createByteOutput(4 * 1024 * 1024);
    const outText = textDecoder(); const errText = textDecoder(); // a letter can arrive in two pieces
    let done = false;
    let stopRan = false;
    const stopInner = () => {
      if (stopRan || !opts.onStop) return Promise.resolve();
      stopRan = true;
      return Promise.race([
        Promise.resolve().then(() => opts.onStop()).catch(() => {}),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
    };
    const finish = (fn, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      fn(val);
    };
    const onAbort = () => {
      if (done) return;
      try { child.kill(); } catch { /* gone */ }
      stopInner().finally(() => finish(resolve, {
        code: 130,
        stdout: out.buffer(),
        stderr: `${err.buffer().toString('utf8')}\n[stopped]`.trim(),
        cut: out.cut,
      }));
    };
    child.stdout.on('data', (d) => { out.add(d); opts.onChunk?.(outText(d)); });
    child.stderr.on('data', (d) => { err.add(d); opts.onChunk?.(errText(d)); });
    const timer = setTimeout(() => {
      if (done) return;
      try { child.kill(); } catch { /* gone */ }
      stopInner().finally(() => finish(reject, new Error(`Container command timed out after ${Math.round(timeout / 1000)} s.`)));
    }, timeout);
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (e) => finish(reject, e.code === 'ENOENT' ? new Error('Docker or Podman isn’t installed on this PC.') : e));
    child.on('close', (code) => {
      if (stopRan) return;
      finish(resolve, {
        code: code ?? 1,
        stdout: out.buffer(),
        stderr: err.buffer().toString('utf8'),
        cut: out.cut,
      });
    });
    child.stdin.on('error', () => { /* it ended before it read everything: its exit code says why */ });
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

// What docker and podman say when an image isn't on this PC
export const IMAGE_NOT_HERE = /no such image|image not known|unable to find image/i;
export const notDownloaded = (image) => `${Array.isArray(image) && image.length > 1 ? `The images ${image.join(', ')} aren’t on this PC, and they were` : `The image ${image} isn’t on this PC, and it was`} not downloaded: that needs the user’s yes. Don’t try again or get it another way in this answer. Tell the user what is missing.`;
const making = new Map(); // two tools at once: the container is made once

// Ensure container is running: reuse if running, start if stopped, create via `run -d` if image configured.
// An image that isn't here is downloaded only when opts.mayPull(image) says yes (lib/dockerimages.js asks the user).
export async function ensureContainer(spec, opts = {}) {
  const name = assertSafeContainerName(spec.container);
  if (!making.has(name)) making.set(name, makeContainer(name, spec, opts).finally(() => making.delete(name)));
  return making.get(name);
}
async function makeContainer(name, spec, opts) {
  const st = await inspectContainer(name, opts);
  if (st.running) return { started: false, created: false, container: name };
  if (st.exists) {
    const startRes = await runDockerCli(['start', name], { ...opts, timeout: 30000 });
    if (startRes.code !== 0) throw new Error(startRes.stderr.trim() || `Couldn’t start the container ${name}`);
    return { started: true, created: false, container: name };
  }
  if (!spec.image) throw new Error(`The container “${name}” isn’t running, and there is no image to start one from.`);
  const runArgs = buildRunArgs(spec);
  let runRes = await runDockerCli(runArgs, { ...opts, timeout: 60000 });
  if (runRes.code !== 0 && IMAGE_NOT_HERE.test(runRes.stderr)) {
    if (!(await opts.mayPull?.(spec.image))) throw new Error(notDownloaded(spec.image));
    const got = await runDockerCli(['pull', spec.image], { ...opts, onChunk: opts.onPull, timeout: 60 * 60000 });
    if (got.code !== 0) throw new Error(got.stderr.trim() || 'docker pull didn’t finish');
    runRes = await runDockerCli(runArgs, { ...opts, timeout: 60000 });
  }
  if (runRes.code !== 0) throw new Error(runRes.stderr.trim() || `Couldn’t make the container ${name} from the image ${spec.image}`);
  return { started: true, created: true, container: name };
}

// Run a shell script inside a container via `docker exec`.
export async function dockerRun(spec, script, opts = {}) {
  if (opts.autoEnsure && spec.image) {
    const { onChunk, input, maxBytes, ...quiet } = opts; // (what docker says on the way is not the command's output: "true" stood above every one)
    await ensureContainer(spec, { ...quiet, onPull: onChunk }); // (a download shows how far it is)
  }
  const runTag = crypto.randomBytes(8).toString('hex');
  const execArgs = buildExecArgs(spec, script, {
    workdir: opts.workdir || spec.workspaceFolder || spec.root || '/workspace',
    envVars: { ...(spec.containerEnv || {}), ...(opts.envVars || {}), CH_EXEC_TAG: runTag },
    interactive: true,
  });
  const onStop = () => runDockerCli(
    buildExecArgs(spec, buildContainerKillScript(runTag), { interactive: false }),
    { env: opts.env, dockerBin: opts.dockerBin, runtime: opts.runtime, timeout: 8000 },
  ).catch(() => {});
  return runDockerCli(execArgs, { ...opts, onStop });
}

// ------------------------------------------------------------------ Container tool router (mirrors lib/remote.js; the file tools: lib/remotefiles.js)
export function dockerTools(spec, h) {
  const root = posix.normalize(spec.workspaceFolder || spec.root || '/workspace');
  const r = { ...spec, root };
  const run = (script, opts) => h.run(script, opts);
  const shown = (rp) => `${r.scheme || 'docker'}://${r.container}${rp.startsWith('/') ? rp : `/${rp}`}`;
  const key = (rp) => `docker-${r.container}-${rp}`;
  const assertWritable = () => {
    if (r.readOnly) throw new Error(`This container mount (${shown(root)}) is read-only; files cannot be modified.`);
  };
  const where = `in container ${r.container}`;
  return {
    ...fileTools(shellFiles(run, { quote: q, where }), { at: (p) => dockerPath(r, p), shown, key, host: `in ${r.container}`, writable: assertWritable }, h),
    async list_dir({ path: p = '.', depth = 1 }) {
      const rp = dockerPath(r, p);
      const d = Math.max(1, Math.min(4, Math.round(Number(depth)) || 1));
      const prune = '\\( -name .git -o -name node_modules -o -name __pycache__ -o -name .venv -o -name dist -o -name build \\) -prune -o';
      const res = await run(`cd -- ${q(rp)} && { find . -mindepth 1 -maxdepth ${d} ${prune} -type d -print | sed 's|$|/|'; find . -mindepth 1 -maxdepth ${d} ${prune} ! -type d -print; } | sed 's|^\\./||' | sort | head -n 500`);
      if (res.code) throw new Error(res.stderr.trim() || `${rp} is not a folder in container ${r.container}.`);
      return `${shown(rp)}\n${res.stdout.toString('utf8').trim() || '(empty)'}`;
    },
    async find_files(args = {}) {
      const rp = dockerPath(r, args.path);
      const out = await findRemote(run, q(rp), shown(rp), args);
      return h.clip ? h.clip(out) : out;
    },
    async search_files(args = {}) {
      if (!args.pattern) throw new Error('pattern is required');
      const rp = dockerPath(r, args.path);
      const out = await remoteSearch(run, args, { q, target: q(rp), strip: `${rp.replace(/\/$/, '')}/`, where: shown(rp), missing: `No matches for ${args.pattern} in ${r.container}.` });
      return h.clip ? h.clip(out) : out;
    },
    async run_command(args = {}, ctx) {
      const { command, cwd } = args;
      if (!String(command || '').trim()) throw new Error('command is required');
      return commandAnswer(`in ${r.container}`, await run(command, { workdir: cwd ? dockerPath(r, cwd) : root, timeout: commandTimeout(args), signal: ctx?.signal, onChunk: ctx?.onChunk }));
    },
  };
}
