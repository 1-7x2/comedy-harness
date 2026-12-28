// Built-in auto-formatter after file edits (Step 14): a formatter runs when the project has its config file. The
// program is the project's own (node_modules/.bin prettier/biome/oxfmt, a .venv's ruff), else the user's on PATH
// (gofmt, rustfmt, ruff, clang-format, dotnet format), else Comedy Harness's own copy of Prettier, Biome, oxfmt, Ruff,
// clang-format, or the gofmt and dotnet format of its own Go and .NET SDK (lib/codetools.js installs those,
// lib/toolhome.js says where). Never npx.
// Respects Sandbox (runs only inside the workspace, stripped env / no-network flags / OS sandbox wrap)
// and refreshes the checkpoint "after" hash so /rewind never sees a false conflict.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findOnPath } from './lsp.js';
import { ownBin, ownNpmBin, ownGofmt, isOurs, toolchainEnv } from './toolhome.js';
import { commandEnv } from './sandbox.js';

const insideDir = (root, target) => {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

function findConfigUp(root, startDir, names) {
  const top = path.resolve(root);
  let cur = path.resolve(startDir || top);
  if (!insideDir(top, cur)) cur = top;
  for (;;) {
    for (const name of names) {
      const f = path.join(cur, name);
      try { if (fs.statSync(f).isFile()) return f; } catch { /* next */ }
    }
    if (cur.toLowerCase() === top.toLowerCase()) break;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return '';
}

function findGlobInRoot(root, regex) {
  try {
    const entries = fs.readdirSync(root, { withFileTypes: true });
    for (const e of entries) {
      if (e.isFile() && regex.test(e.name)) return path.join(root, e.name);
    }
  } catch { /* ignore */ }
  return '';
}

function findLocalNodeBin(root, startDir, binName) {
  const top = path.resolve(root);
  let cur = path.resolve(startDir || top);
  if (!insideDir(top, cur)) cur = top;
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (;;) {
    const binDir = path.join(cur, 'node_modules', '.bin');
    for (const ext of exts) {
      const full = path.join(binDir, `${binName}${ext}`);
      try { if (fs.statSync(full).isFile()) return full; } catch { /* next */ }
    }
    if (cur.toLowerCase() === top.toLowerCase()) break;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return '';
}

function findLocalVenvBin(root, binName) {
  const dirs = process.platform === 'win32'
    ? [path.join(root, '.venv', 'Scripts'), path.join(root, 'venv', 'Scripts')]
    : [path.join(root, '.venv', 'bin'), path.join(root, 'venv', 'bin')];
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', ''] : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, `${binName}${ext}`);
      try { if (fs.statSync(full).isFile()) return full; } catch { /* next */ }
    }
  }
  return '';
}

function readPackageJson(root, startDir) {
  const f = findConfigUp(root, startDir, ['package.json']);
  if (!f) return null;
  try { return { file: f, json: JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) }; } catch { return null; }
}

function hasRuffInPyproject(root, startDir) {
  const f = findConfigUp(root, startDir, ['pyproject.toml']);
  if (!f) return '';
  try {
    const text = fs.readFileSync(f, 'utf8');
    return /\[tool\.ruff\b/i.test(text) ? f : '';
  } catch { return ''; }
}

const JS_TS_EXTS = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.json', '.jsonc', '.css'];
const PRETTIER_EXTS = [...JS_TS_EXTS, '.scss', '.less', '.html', '.htm', '.md', '.yaml', '.yml', '.vue', '.svelte', '.graphql'];
const OXFMT_EXTS = [...JS_TS_EXTS, '.html', '.md'];

// Ordered formatter definitions. Each checks for a project config file first, then an already-installed binary.
export const FORMATTERS = [
  {
    id: 'oxfmt',
    label: 'oxfmt',
    extensions: OXFMT_EXTS,
    detectConfig(root, dir) {
      const cfg = findConfigUp(root, dir, ['.oxfmtrc.json', '.oxfmtrc.jsonc', 'oxfmt.config.js', 'oxfmt.config.mjs', 'oxfmt.config.ts']);
      if (cfg) return cfg;
      const pj = readPackageJson(root, dir);
      if (pj?.json?.oxfmt) return pj.file;
      return '';
    },
    findBin(root, dir) { return findLocalNodeBin(root, dir, 'oxfmt') || ownNpmBin('oxfmt'); },
    buildArgs: (relFile) => [relFile],
    timeoutMs: 10000,
  },
  {
    id: 'biome',
    label: 'Biome',
    extensions: JS_TS_EXTS,
    detectConfig(root, dir) { return findConfigUp(root, dir, ['biome.json', 'biome.jsonc']); },
    findBin(root, dir) { return findLocalNodeBin(root, dir, 'biome') || ownNpmBin('biome'); },
    buildArgs: (relFile) => ['format', '--write', relFile],
    timeoutMs: 10000,
  },
  {
    id: 'prettier',
    label: 'Prettier',
    extensions: PRETTIER_EXTS,
    detectConfig(root, dir) {
      const cfg = findConfigUp(root, dir, [
        '.prettierrc', '.prettierrc.json', '.prettierrc.yml', '.prettierrc.yaml', '.prettierrc.json5',
        '.prettierrc.js', '.prettierrc.cjs', '.prettierrc.mjs',
        'prettier.config.js', 'prettier.config.cjs', 'prettier.config.mjs',
      ]);
      if (cfg) return cfg;
      const pj = readPackageJson(root, dir);
      if (pj?.json?.prettier) return pj.file;
      return '';
    },
    findBin(root, dir) { return findLocalNodeBin(root, dir, 'prettier') || ownNpmBin('prettier'); },
    buildArgs: (relFile) => ['--write', relFile],
    timeoutMs: 10000,
  },
  {
    id: 'gofmt',
    label: 'gofmt',
    extensions: ['.go'],
    detectConfig(root, dir) { return findConfigUp(root, dir, ['go.mod', 'go.work']); },
    findBin(_root, _dir, envPath) { return findOnPath('gofmt', envPath) || ownGofmt(); },
    buildArgs: (relFile) => ['-w', relFile],
    timeoutMs: 10000,
  },
  {
    id: 'rustfmt',
    label: 'rustfmt',
    extensions: ['.rs'],
    detectConfig(root, dir) { return findConfigUp(root, dir, ['rustfmt.toml', '.rustfmt.toml', 'Cargo.toml']); },
    findBin(_root, _dir, envPath) { return findOnPath('rustfmt', envPath); },
    buildArgs: (relFile) => [relFile],
    timeoutMs: 10000,
  },
  {
    id: 'ruff',
    label: 'Ruff',
    extensions: ['.py', '.pyi'],
    detectConfig(root, dir) { return findConfigUp(root, dir, ['ruff.toml', '.ruff.toml']) || hasRuffInPyproject(root, dir); },
    findBin(root, _dir, envPath) { return findLocalVenvBin(root, 'ruff') || findOnPath('ruff', envPath) || ownBin('ruff'); },
    buildArgs: (relFile) => ['format', relFile],
    timeoutMs: 10000,
  },
  {
    id: 'clang-format',
    label: 'clang-format',
    extensions: ['.c', '.h', '.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx'],
    detectConfig(root, dir) { return findConfigUp(root, dir, ['.clang-format', '_clang-format']); },
    findBin(_root, _dir, envPath) { return findOnPath('clang-format', envPath) || ownBin('clang-format'); },
    buildArgs: (relFile) => ['-i', relFile],
    timeoutMs: 10000,
  },
  {
    id: 'dotnet-format',
    label: 'dotnet format',
    extensions: ['.cs'],
    detectConfig(root) { return findGlobInRoot(root, /\.(sln|csproj)$/i); },
    // Our .NET SDK when there is one (it came because this PC had no SDK; a runtime alone has no format).
    findBin(_root, _dir, envPath) { return ownBin('dotnet') || findOnPath('dotnet', envPath); },
    // --no-restore ensures zero network / NuGet downloads.
    buildArgs: (relFile) => ['format', '--include', relFile, '--no-restore'],
    timeoutMs: 15000,
  },
];

// Detect all available formatters for a project folder (for Settings / status display).
export function detectFormatters(ws, { envPath } = {}) {
  if (!ws || typeof ws !== 'string') return [];
  const root = path.resolve(ws);
  if (!fs.existsSync(root)) return [];
  const found = [];
  for (const f of FORMATTERS) {
    const config = f.detectConfig(root, root);
    if (!config) continue;
    const bin = f.findBin(root, root, envPath);
    found.push({
      id: f.id,
      label: f.label,
      config: path.relative(root, config).split(path.sep).join('/'),
      bin: bin || '',
      installed: !!bin,
      extensions: f.extensions,
    });
  }
  return found;
}

// Detect the matching installed formatter for one edited file inside ws.
export function detectFormatterForFile(ws, file, { envPath } = {}) {
  if (!ws || !file) return null;
  const root = path.resolve(ws);
  const full = path.resolve(root, String(file));
  if (!insideDir(root, full)) return null;
  const ext = path.extname(full).toLowerCase();
  if (!ext) return null;
  const dir = path.dirname(full);
  for (const f of FORMATTERS) {
    if (!f.extensions.includes(ext)) continue;
    const config = f.detectConfig(root, dir);
    if (!config) continue;
    const bin = f.findBin(root, dir, envPath);
    if (!bin) continue;
    return { spec: f, bin, config };
  }
  return null;
}

// Effective autoFormat setting: .comedy/settings.local.json > project.autoFormat > global settings.autoFormat (on by default).
export function isAutoFormatEnabled(settings, ws, project = null) {
  if (ws && typeof ws === 'string' && !/^(ssh|wsl|docker|devcontainer):\/\//i.test(ws)) {
    try {
      const localFile = path.join(path.resolve(ws), '.comedy', 'settings.local.json');
      if (fs.existsSync(localFile)) {
        const local = JSON.parse(fs.readFileSync(localFile, 'utf8').replace(/^\uFEFF/, ''));
        if (typeof local?.autoFormat === 'boolean') return local.autoFormat;
      }
    } catch { /* ignore invalid local settings */ }
  }
  if (typeof project?.autoFormat === 'boolean') return project.autoFormat;
  return settings?.autoFormat !== false;
}

function buildFormatterEnv(baseEnv, sandboxed) {
  const env = sandboxed ? commandEnv(baseEnv || process.env, 'remove') : { ...(baseEnv || process.env) };
  // Prevent telemetry or network proxy surprises during formatting.
  env.DOTNET_CLI_TELEMETRY_OPTOUT = '1';
  env.NO_UPDATE_NOTIFIER = '1';
  if (sandboxed) {
    env.COMEDY_SANDBOX = '1';
    // Block proxy-based egress and make toolchains stay offline when sandboxed.
    env.HTTP_PROXY = '';
    env.HTTPS_PROXY = '';
    env.http_proxy = '';
    env.https_proxy = '';
    env.NO_PROXY = '*';
  }
  return env;
}

function spawnFormatter(cmd, args, { cwd, env, timeoutMs, wrapped }) {
  return new Promise((resolve) => {
    let child;
    try {
      if (wrapped?.osSandbox) {
        const spawnEnv = wrapped.env ? { ...env, ...wrapped.env } : env;
        child = spawn(wrapped.cmd, wrapped.args, { cwd, windowsHide: true, env: spawnEnv, stdio: ['pipe', 'pipe', 'pipe'] });
        if (wrapped.input) { child.stdin.on('error', () => {}); child.stdin.write(wrapped.input); }
        try { child.stdin.end(); } catch { /* ignore */ }
      } else if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) {
        const q = (a) => `"${String(a).replace(/"/g, '""')}"`;
        const line = [cmd, ...args].map(q).join(' ');
        child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { cwd, windowsHide: true, windowsVerbatimArguments: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
      } else {
        child = spawn(cmd, args, { cwd, windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
      }
    } catch (e) {
      resolve({ ok: false, code: -1, error: e.message });
      return;
    }
    let stderr = '';
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* gone */ }
      finish({ ok: false, code: -1, error: `formatter timed out after ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);
    timer.unref?.();
    child.stderr?.on('data', (d) => { if (stderr.length < 4000) stderr += d.toString('utf8'); });
    child.stdout?.on('data', () => {});
    child.on('error', (e) => finish({ ok: false, code: -1, error: e.message }));
    child.on('close', (code) => finish({ ok: code === 0, code: code ?? -1, error: code === 0 ? '' : stderr.trim().slice(0, 400) }));
  });
}

// Run the detected project formatter on one file inside ws.
// Never throws; returns { formatted, changed, formatter, content?, skipped?, error? }.
export async function formatFile(ws, file, { sandboxed = false, wrapExec = null, envPath, env: baseEnv, timeoutMs } = {}) {
  if (!ws || !file || /^(ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return { formatted: false, changed: false, skipped: 'unsupported workspace' };
  const root = path.resolve(ws);
  const full = path.resolve(root, String(file));
  if (!insideDir(root, full)) return { formatted: false, changed: false, skipped: 'outside workspace' };
  if (!fs.existsSync(full)) return { formatted: false, changed: false, skipped: 'file missing' };

  const hit = detectFormatterForFile(root, full, { envPath });
  if (!hit) return { formatted: false, changed: false, skipped: 'no formatter detected' };

  // Relative path stays strictly inside the workspace (no ".." traversal).
  const relFile = path.relative(root, full);
  if (!relFile || relFile.startsWith('..') || path.isAbsolute(relFile)) {
    return { formatted: false, changed: false, skipped: 'outside workspace' };
  }
  // Reject dangerous shell metacharacters on Windows .cmd invocation.
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(hit.bin) && /[&|<>^%\r\n]/.test(relFile)) {
    return { formatted: false, changed: false, skipped: 'unsafe path for .cmd formatter' };
  }

  let before = '';
  try { before = await fsp.readFile(full, 'utf8'); } catch { return { formatted: false, changed: false, skipped: 'unreadable' }; }

  const cmd = hit.bin;
  const args = hit.spec.buildArgs(relFile);
  let wrapped = null;
  if (sandboxed && typeof wrapExec === 'function') {
    try {
      wrapped = await wrapExec(cmd, args, root, ws);
      if (wrapped?.error) return { formatted: false, changed: false, formatter: hit.spec.id, skipped: wrapped.error };
    } catch (e) {
      return { formatted: false, changed: false, formatter: hit.spec.id, skipped: e.message };
    }
  }

  const procEnv = buildFormatterEnv(baseEnv, sandboxed);
  // Our .NET SDK: DOTNET_ROOT, its own home, and no first-run changes to your PATH or certificates.
  if (hit.spec.id === 'dotnet-format' && isOurs(cmd)) Object.assign(procEnv, toolchainEnv('dotnet', procEnv) || {});
  const r = await spawnFormatter(cmd, args, { cwd: root, env: procEnv, timeoutMs: timeoutMs || hit.spec.timeoutMs || 10000, wrapped });
  if (!r.ok) return { formatted: false, changed: false, formatter: hit.spec.id, error: r.error || `exit ${r.code}` };

  let after = before;
  try { after = await fsp.readFile(full, 'utf8'); } catch { return { formatted: false, changed: false, formatter: hit.spec.id, error: 'could not re-read formatted file' }; }
  return { formatted: true, changed: after !== before, formatter: hit.spec.id, content: after };
}

// Convenience helper for edit tools: formats the file and immediately refreshes the checkpoint "after" hash
// (so /rewind sees no false conflict) and guard observation (so subsequent edits see it as fresh).
export async function formatAndRefresh(ws, file, { ctx, afterChange, observe, ...opts } = {}) {
  const res = await formatFile(ws, file, opts);
  if (res.formatted && res.changed) {
    if (typeof afterChange === 'function') await afterChange(ctx, file);
    if (typeof observe === 'function') observe(ctx?.sessionId, file, res.content);
  }
  return res;
}
