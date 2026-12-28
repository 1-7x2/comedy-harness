// Named Environments for Comedy Harness: Local folders, isolated Git Worktrees (with branch prefix &
// automatic setup scripts), SSH remote hosts (auto-discovered from ~/.ssh/config), and WSL distributions.
// Environments carry their own environment variables, optional setup script, default base branch, and
// network/permission overrides. Stored in settings.json; secret env var values are sealed via lib/secrets.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { parseRemote, toRemoteUrl, sshRun } from './remote.js';
import { listWslDistros, wslDistroInstalled, toWslUrl, wslRun, parseWsl } from './wsl.js';
import {
  detectContainerRuntime, findDevcontainerConfig, toDockerUrl, parseDocker,
  slugContainerName, safeContainerEnv, inspectContainer, dockerRun,
} from './docker.js';
import { repoRoot, git } from './worktrees.js';
import { psCommand } from './shellfix.js';

export const ENV_TYPES = ['local', 'worktree', 'ssh', 'wsl', 'docker', 'devcontainer'];
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,80}$/;

export function newEnvId() {
  return `env-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

// Sanitize & normalize an environment record.
export function normalizeEnvironment(raw = {}, existing = null) {
  const type = ENV_TYPES.includes(raw.type) ? raw.type : (existing?.type || 'local');
  const now = Date.now();
  const id = String(raw.id || existing?.id || newEnvId()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || newEnvId();
  const name = String(raw.name ?? existing?.name ?? '').trim().slice(0, 120) || 'Environment';
  const workspace = String(raw.workspace ?? raw.path ?? existing?.workspace ?? '').trim().slice(0, 500);
  const baseBranch = String(raw.baseBranch ?? existing?.baseBranch ?? '').trim().slice(0, 120);
  const branchPrefix = String(raw.branchPrefix ?? existing?.branchPrefix ?? 'comedy/').trim().replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 48);
  const setupScript = String(raw.setupScript ?? existing?.setupScript ?? '').slice(0, 8000);
  const symlinkDirectories = Array.isArray(raw.symlinkDirectories)
    ? raw.symlinkDirectories.map((s) => String(s || '').trim()).filter((s) => s && !s.includes('..')).slice(0, 20)
    : (existing?.symlinkDirectories || []);
  const envVars = {};
  const srcVars = raw.envVars && typeof raw.envVars === 'object' ? raw.envVars : (existing?.envVars || {});
  for (const [k, v] of Object.entries(srcVars)) {
    const key = String(k || '').trim();
    if (!ENV_KEY_RE.test(key)) continue;
    envVars[key] = String(v ?? '').slice(0, 2000);
  }
  const sshIn = raw.ssh && typeof raw.ssh === 'object' ? raw.ssh : (existing?.ssh || {});
  const ssh = type === 'ssh' ? {
    host: String(sshIn.host || '').trim().slice(0, 200),
    user: String(sshIn.user || '').trim().slice(0, 100),
    port: sshIn.port ? Math.min(Math.max(Number(sshIn.port) || 22, 1), 65535) : 22,
    identityFile: String(sshIn.identityFile || '').trim().slice(0, 400),
    remotePath: String(sshIn.remotePath || '~').trim().slice(0, 400) || '~',
  } : undefined;
  const wslIn = raw.wsl && typeof raw.wsl === 'object' ? raw.wsl : (existing?.wsl || {});
  const wsl = type === 'wsl' ? {
    distro: String(wslIn.distro || '').trim().slice(0, 64),
    remotePath: String(wslIn.remotePath || '~').trim().slice(0, 400) || '~',
  } : undefined;
  const dockerIn = raw.docker && typeof raw.docker === 'object' ? raw.docker : (existing?.docker || {});
  let docker;
  if (type === 'docker' || type === 'devcontainer') {
    const hostPath = String(dockerIn.hostPath ?? raw.hostPath ?? (!/^(?:docker|devcontainer):\/\//i.test(workspace) ? workspace : '') ?? '').trim().slice(0, 500);
    const dc = type === 'devcontainer' && hostPath && fs.existsSync(hostPath) ? findDevcontainerConfig(hostPath) : null;
    const workspaceFolder = String(dockerIn.workspaceFolder || dc?.workspaceFolder || '/workspace').trim().replace(/\\/g, '/').slice(0, 400) || '/workspace';
    const image = String(dockerIn.image ?? dc?.image ?? '').trim().slice(0, 300);
    const container = String(dockerIn.container || '').trim().replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 120)
      || (hostPath || image ? slugContainerName(hostPath || image, type === 'devcontainer' ? 'comedy-dc-' : 'comedy-dk-') : '');
    docker = {
      runtime: ['auto', 'docker', 'podman'].includes(dockerIn.runtime) ? dockerIn.runtime : 'auto',
      image,
      container,
      hostPath,
      workspaceFolder: workspaceFolder.startsWith('/') ? workspaceFolder : `/${workspaceFolder}`,
      dockerfile: String(dockerIn.dockerfile ?? dc?.build?.dockerfileRel ?? '').trim().slice(0, 300),
      context: String(dockerIn.context ?? dc?.build?.context ?? '').trim().slice(0, 400),
      readOnly: dockerIn.readOnly !== undefined ? !!dockerIn.readOnly : false,
      network: String(dockerIn.network || (raw.internetPolicy === 'off' ? 'none' : 'default')).trim().slice(0, 80) || 'default',
      mounts: Array.isArray(dockerIn.mounts) ? dockerIn.mounts.map(String).filter(Boolean).slice(0, 32) : (dc?.mounts || []),
      containerEnv: safeContainerEnv(dockerIn.containerEnv && typeof dockerIn.containerEnv === 'object' ? dockerIn.containerEnv : (dc?.containerEnv || {})),
      postCreateCommand: String(dockerIn.postCreateCommand ?? dc?.postCreateCommand ?? '').slice(0, 4000),
      remoteUser: String(dockerIn.remoteUser ?? dc?.remoteUser ?? '').trim().slice(0, 80),
      devcontainerPath: String(dockerIn.devcontainerPath ?? dc?.relPath ?? '').trim().slice(0, 300),
    };
  }

  // More folders the AI may work in besides the main one (local and worktree environments, like Claude's "Add
  // folder"); chats that use the environment get them as their added folders. Absolute paths, no duplicates.
  const foldersIn = Array.isArray(raw.folders) ? raw.folders : (existing?.folders || []);
  const folders = type === 'local' || type === 'worktree'
    ? [...new Set(foldersIn.map((f) => String(f || '').trim().slice(0, 500)).filter((f) => f && f !== workspace && (/^[a-zA-Z]:[\\/]/.test(f) || f.startsWith('/') || f.startsWith('\\\\'))))].slice(0, 20)
    : [];

  let resolvedWorkspace = workspace;
  if (type === 'ssh' && ssh?.host) {
    const userPart = ssh.user ? `${ssh.user}@` : '';
    const portPart = ssh.port && ssh.port !== 22 ? `:${ssh.port}` : '';
    const p = ssh.remotePath.startsWith('/') ? ssh.remotePath : `/${ssh.remotePath}`;
    resolvedWorkspace = `ssh://${userPart}${ssh.host}${portPart}${p}`;
  } else if (type === 'wsl' && wsl?.distro) {
    try { resolvedWorkspace = toWslUrl(wsl.distro, wsl.remotePath); } catch { /* keep workspace */ }
  } else if ((type === 'docker' || type === 'devcontainer') && docker?.container) {
    try { resolvedWorkspace = toDockerUrl({ scheme: type, container: docker.container, workspaceFolder: docker.workspaceFolder }); } catch { /* keep workspace */ }
  }

  return {
    id,
    name,
    type,
    workspace: resolvedWorkspace,
    baseBranch,
    branchPrefix: branchPrefix || 'comedy/',
    setupScript,
    symlinkDirectories,
    envVars,
    folders,
    ...(ssh ? { ssh } : {}),
    ...(wsl ? { wsl } : {}),
    ...(docker ? { docker } : {}),
    internetPolicy: ['inherit', 'all', 'allowlist', 'off'].includes(raw.internetPolicy) ? raw.internetPolicy : (existing?.internetPolicy || 'inherit'),
    defaultPermission: ['inherit', 'ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all'].includes(raw.defaultPermission) ? raw.defaultPermission : (existing?.defaultPermission || 'inherit'),
    archived: raw.archived !== undefined ? !!raw.archived : !!existing?.archived,
    pinned: raw.pinned !== undefined ? !!raw.pinned : !!existing?.pinned, // pinned ones list first
    created: existing?.created || now,
    updated: now,
  };
}

// Parse ~/.ssh/config safely (read-only, follows simple local Include globs one level deep).
export function parseSshConfig(homeDir = os.homedir()) {
  const sshDir = path.join(homeDir, '.ssh');
  const mainFile = path.join(sshDir, 'config');
  if (!fs.existsSync(mainFile)) return [];
  const hosts = [];
  const seenFiles = new Set();

  function parseFile(file, depth = 0) {
    const abs = path.resolve(file);
    if (depth > 2 || seenFiles.has(abs) || !fs.existsSync(abs)) return;
    seenFiles.add(abs);
    let raw = '';
    try { raw = fs.readFileSync(abs, 'utf8'); } catch { return; }
    let current = [];
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, '').trim();
      if (!line) continue;
      const m = /^(\S+)\s*=?\s*(.+)$/.exec(line);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const val = m[2].trim().replace(/^["']|["']$/g, '');
      if (key === 'include') {
        for (const pat of val.split(/\s+/)) {
          const target = pat.startsWith('~') ? path.join(homeDir, pat.slice(1)) : path.isAbsolute(pat) ? pat : path.join(sshDir, pat);
          if (!target.includes('*') && fs.existsSync(target)) parseFile(target, depth + 1);
          else if (target.includes('*')) {
            const dir = path.dirname(target);
            const rx = new RegExp('^' + path.basename(target).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
            try {
              for (const ent of fs.readdirSync(dir)) if (rx.test(ent)) parseFile(path.join(dir, ent), depth + 1);
            } catch { /* ignore */ }
          }
        }
        continue;
      }
      if (key === 'host') {
        current = [];
        for (const alias of val.split(/\s+/)) {
          if (!alias || alias.includes('*') || alias.includes('?') || alias.startsWith('!')) continue;
          const entry = { alias, hostName: alias, user: '', port: 22, identityFile: '' };
          hosts.push(entry);
          current.push(entry);
        }
        continue;
      }
      if (key === 'match') { current = []; continue; }
      for (const h of current) {
        if (key === 'hostname') h.hostName = val;
        else if (key === 'user') h.user = val;
        else if (key === 'port') h.port = Number(val) || 22;
        else if (key === 'identityfile' && !h.identityFile) h.identityFile = val;
      }
    }
  }

  parseFile(mainFile, 0);
  // Deduplicate by alias (first match wins, per OpenSSH semantics)
  const out = [];
  const seen = new Set();
  for (const h of hosts) {
    const k = h.alias.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  return out;
}

// Auto-discover available SSH hosts, WSL distros, and workspace git context.
export async function discoverEnvironments(workspace = '') {
  const sshHosts = parseSshConfig();
  const wsl = await listWslDistros();
  const docker = detectContainerRuntime();
  let devcontainer = null;
  let gitInfo = null;
  if (workspace && fs.existsSync(workspace)) {
    try { devcontainer = findDevcontainerConfig(workspace); } catch { devcontainer = null; }
    const root = await repoRoot(workspace);
    if (root) {
      const [br, def, rem] = await Promise.all([
        git(['rev-parse', '--abbrev-ref', 'HEAD'], root),
        git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], root),
        git(['remote', 'get-url', 'origin'], root),
      ]);
      gitInfo = {
        root,
        name: path.basename(root),
        branch: br.code === 0 ? br.out.trim() : '',
        defaultBranch: def.code === 0 ? def.out.trim().replace(/^origin\//, '') : 'main',
        remote: rem.code === 0 ? rem.out.trim() : '',
      };
    }
  }
  return { sshHosts, wsl, docker, devcontainer, git: gitInfo, platform: process.platform };
}

// Verify an environment is reachable and ready.
export async function testEnvironment(env) {
  const e = normalizeEnvironment(env);
  if (e.type === 'local' || e.type === 'worktree') {
    if (!e.workspace) return { ok: false, message: 'No folder path configured.' };
    if (!fs.existsSync(e.workspace)) return { ok: false, message: `Folder does not exist: ${e.workspace}` };
    const st = await fsp.stat(e.workspace).catch(() => null);
    if (!st?.isDirectory()) return { ok: false, message: `Not a folder: ${e.workspace}` };
    if (e.type === 'worktree') {
      const root = await repoRoot(e.workspace);
      if (!root) return { ok: false, message: 'Worktree environments require a Git repository.' };
      const head = await git(['rev-parse', '--short', 'HEAD'], root);
      if (head.code !== 0) return { ok: false, message: 'Git repository has no commits yet.' };
      return { ok: true, message: `Ready (${path.basename(root)} @ ${head.out.trim()})`, repoRoot: root };
    }
    return { ok: true, message: `Folder ready: ${e.workspace}` };
  }
  if (e.type === 'ssh') {
    const url = e.workspace || toRemoteUrl(`${e.ssh?.user ? `${e.ssh.user}@` : ''}${e.ssh?.host || ''}:${e.ssh?.remotePath || '~'}`);
    const parsed = parseRemote(url);
    if (!parsed) return { ok: false, message: 'Invalid SSH host or path.' };
    const r = await sshRun(parsed, 'uname -srm && pwd', { timeout: 15000 });
    if (r.code !== 0) return { ok: false, message: r.stderr || `SSH exited with code ${r.code}` };
    const lines = r.stdout.toString('utf8').trim().split(/\r?\n/);
    return { ok: true, message: `Connected (${lines.join(' · ')})` };
  }
  if (e.type === 'wsl') {
    if (!e.wsl?.distro) return { ok: false, message: 'No WSL distribution selected.' };
    const installed = await wslDistroInstalled(e.wsl.distro);
    if (!installed) return { ok: false, message: `WSL distribution "${e.wsl.distro}" is not installed.` };
    const parsed = parseWsl(e.workspace || toWslUrl(e.wsl.distro, e.wsl.remotePath || '~'));
    const r = await wslRun(parsed, 'uname -sr && pwd', { timeout: 15000 });
    if (r.code !== 0) return { ok: false, message: r.stderr || `WSL exited with code ${r.code}` };
    const lines = r.stdout.toString('utf8').trim().split(/\r?\n/);
    return { ok: true, message: `WSL ready (${lines.join(' · ')})` };
  }
  if (e.type === 'docker' || e.type === 'devcontainer') {
    const rt = detectContainerRuntime({ preferred: e.docker?.runtime || 'auto' });
    if (!rt.available) return { ok: false, message: rt.error || 'Docker or Podman isn’t installed on this PC.' };
    if (e.docker?.hostPath && !fs.existsSync(e.docker.hostPath)) {
      return { ok: false, message: `Host folder does not exist: ${e.docker.hostPath}` };
    }
    const parsed = parseDocker(e.workspace);
    const container = e.docker?.container || parsed?.container;
    if (!container) return { ok: false, message: 'No container name or image configured.' };
    const st = await inspectContainer(container, { runtime: rt.runtime, dockerBin: rt.bin });
    if (st.running) {
      const r = await dockerRun({ ...e.docker, container }, 'uname -sr && pwd', { timeout: 15000, dockerBin: rt.bin });
      if (r.code !== 0) return { ok: false, message: r.stderr.trim() || `Container exec exited with code ${r.code}` };
      const lines = r.stdout.toString('utf8').trim().split(/\r?\n/);
      return { ok: true, message: `Container ready (${rt.runtime} · ${lines.join(' · ')})`, runtime: rt.runtime, running: true };
    }
    if (st.exists || e.docker?.image) { // (one that only names a Dockerfile can't be started: nothing here builds images)
      return { ok: true, message: `${rt.runtime} ready (${e.docker?.image || container}; container not started yet)`, runtime: rt.runtime, running: false };
    }
    return { ok: false, message: `Container "${container}" is not running and no image is configured.` };
  }
  return { ok: false, message: `Unknown environment type: ${e.type}` };
}

// Resolve process env vars for a command/server in this environment. Never injects secrets in Sandbox mode.
export function environmentProcessEnv(env, { sandbox = false, baseEnv = process.env } = {}) {
  const out = { ...baseEnv };
  if (sandbox || !env?.envVars) return out;
  for (const [k, v] of Object.entries(env.envVars)) {
    if (ENV_KEY_RE.test(k)) out[k] = String(v ?? '');
  }
  return out;
}

// Run an environment's setup script (or .comedy/setup.ps1 / .comedy/setup.sh in cwd).
// mayPull(image): may a container's image that isn't on this PC be downloaded? (lib/dockerimages.js)
export async function runSetupScript(env, cwd, { onChunk, signal, timeout = 300000, mayPull = null } = {}) {
  let script = String(env?.setupScript || env?.docker?.postCreateCommand || '').trim();
  if (!script && cwd && fs.existsSync(cwd)) {
    const candidates = process.platform === 'win32'
      ? ['.comedy/setup.ps1', '.comedy/setup.cmd', '.comedy/setup.sh']
      : ['.comedy/setup.sh'];
    for (const rel of candidates) {
      const f = path.join(cwd, rel);
      if (fs.existsSync(f)) {
        script = await fsp.readFile(f, 'utf8').catch(() => '');
        break;
      }
    }
  }
  if (!script) return { ran: false, code: 0, output: 'No setup script configured.' };

  if (env?.type === 'ssh') {
    const parsed = parseRemote(env.workspace);
    if (!parsed) throw new Error('Invalid SSH environment.');
    const r = await sshRun(parsed, script, { timeout, signal, onChunk, envVars: env.envVars });
    const out = `${r.stdout.toString('utf8')}${r.stderr ? `\n${r.stderr}` : ''}`.trim();
    return { ran: true, code: r.code, output: out || '(no output)' };
  }
  if (env?.type === 'wsl') {
    const parsed = parseWsl(env.workspace);
    if (!parsed) throw new Error('Invalid WSL environment.');
    const r = await wslRun(parsed, script, { timeout, signal, onChunk, envVars: env.envVars });
    const out = `${r.stdout.toString('utf8')}${r.stderr ? `\n${r.stderr}` : ''}`.trim();
    return { ran: true, code: r.code, output: out || '(no output)' };
  }
  if (env?.type === 'docker' || env?.type === 'devcontainer') {
    const parsed = parseDocker(env.workspace);
    const spec = { ...(env.docker || {}), container: env.docker?.container || parsed?.container, workspaceFolder: env.docker?.workspaceFolder || parsed?.root || '/workspace' };
    if (!spec.container) throw new Error('Invalid Docker environment.');
    const r = await dockerRun(spec, script, { timeout, signal, onChunk, envVars: safeContainerEnv(env.envVars), autoEnsure: !!spec.image, mayPull });
    const out = `${r.stdout.toString('utf8')}${r.stderr ? `\n${r.stderr}` : ''}`.trim();
    return { ran: true, code: r.code, output: out || '(no output)' };
  }

  const runDir = cwd && fs.existsSync(cwd) ? cwd : (env?.workspace && fs.existsSync(env.workspace) ? env.workspace : os.homedir());
  const isWin = process.platform === 'win32';
  const [cmd, args] = isWin
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(script)]]
    : ['bash', ['-lc', script]];
  const procEnv = environmentProcessEnv(env, { sandbox: false });

  return new Promise((resolve) => {
    let ch;
    try {
      ch = spawn(cmd, args, { cwd: runDir, windowsHide: true, env: procEnv });
    } catch (e) {
      resolve({ ran: true, code: 1, output: `Failed to start setup script: ${e.message}` });
      return;
    }
    let out = '';
    let done = false;
    const finish = (code, extra = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', kill);
      resolve({ ran: true, code: code ?? 1, output: (out + extra).trim() || '(no output)' });
    };
    const kill = () => { try { ch.kill(); } catch { /* gone */ } finish(130, '\n[stopped]'); };
    signal?.addEventListener('abort', kill, { once: true });
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124, `\n[timed out after ${Math.round(timeout / 1000)}s]`); }, timeout);
    const add = (d) => { const s = d.toString('utf8'); onChunk?.(s); if (out.length < 120000) out += s; };
    ch.stdout.on('data', add);
    ch.stderr.on('data', add);
    ch.on('error', (e) => finish(1, `\n${e.message}`));
    ch.on('close', (code) => finish(code));
  });
}

// Find an environment matching a workspace path (for automatic env var / setup script lookup).
export function findEnvironmentForWorkspace(environments = [], workspace = '', envId = '') {
  if (envId) {
    const byId = environments.find((e) => e.id === envId && !e.archived);
    if (byId) return byId;
  }
  if (!workspace) return null;
  const norm = String(workspace).trim().toLowerCase().replace(/[\\/]+$/, '');
  return environments.find((e) => !e.archived && String(e.workspace || '').trim().toLowerCase().replace(/[\\/]+$/, '') === norm) || null;
}
