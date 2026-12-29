// Bringing an MCP server up to date, for the Update button (server.js updateAll). What starts the server decides how:
//   npx <pkg> / npm exec    npm's latest vs the copy in npx's cache (<npm cache>/_npx/<hash>, which records the exact
//                           package it was asked for); an older copy is removed, so the restart gets the newest
//   uvx <pkg> / uv tool run PyPI's latest vs the version the server reported; uv's copy is cleared (uv cache clean)
//   docker/podman run <img> docker pull <img>, and the image's ID before and after says whether anything changed
//   a global npm command    npm install -g <pkg>@latest when npm has a newer version (also REA, rea-agents)
//   a uv tool / pipx app    uv tool upgrade <pkg> / pipx upgrade <pkg>
//   a URL                   runs online: always its newest, nothing to update here
//   anything else           a program on this PC that Comedy Harness can only start again
// A pinned version (pkg@1.2.3, pkg==1.2.3) stays as it is. Every result says what changed: { how, from, version,
// upToDate, restarted, online, pinned, error }. COMEDY_NPM, COMEDY_UV, COMEDY_DOCKER, COMEDY_PIPX, COMEDY_NPM_CACHE,
// COMEDY_NPM_REGISTRY and COMEDY_PYPI are stand-ins for the tests.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { splitCommandLine } from './mcpservers.js';
import { findOnPath, spawnPlan } from './mcp.js';

const WIN = process.platform === 'win32';
const base = (cmd) => path.basename(String(cmd || '')).replace(/\.(cmd|exe|bat|ps1)$/i, '').toLowerCase();
const npmBin = () => process.env.COMEDY_NPM || (WIN ? 'npm.cmd' : 'npm');
const uvBin = () => process.env.COMEDY_UV || 'uv';
const pipxBin = () => process.env.COMEDY_PIPX || 'pipx';
const dockerBin = (name) => process.env.COMEDY_DOCKER || name;
const npmRegistry = () => (process.env.COMEDY_NPM_REGISTRY || 'https://registry.npmjs.org').replace(/\/+$/, '');
const pypi = () => (process.env.COMEDY_PYPI || 'https://pypi.org').replace(/\/+$/, '');

// ---------------------------------------------------------------- running a program
function plan(file, args) {
  if (/\.(mjs|cjs|js)$/i.test(file)) return { file: process.execPath, args: [file, ...args], opts: {} }; // a test stand-in
  return WIN ? spawnPlan(file, args) : { file, args, opts: {} };
}
function runSync(file, args, timeout = 20000) {
  try {
    const p = plan(file, args);
    const r = spawnSync(p.file, p.args, { ...p.opts, encoding: 'utf8', timeout, windowsHide: true });
    return { code: r.status, out: String(r.stdout || ''), err: String(r.stderr || '') };
  } catch (e) { return { code: -1, out: '', err: e.message }; }
}
function runLong(file, args, timeout = 10 * 60000) {
  return new Promise((resolve) => {
    let child;
    try { const p = plan(file, args); child = spawn(p.file, p.args, { ...p.opts, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ ok: false, out: e.message }); return; }
    let out = ''; let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const add = (d) => { out = (out + d).slice(-6000); };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', add); child.stderr.on('data', add);
    const timer = setTimeout(() => {
      try {
        if (WIN && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        else child.kill();
      } catch { /* gone */ }
      finish({ ok: false, code: 124, out: out || 'timed out' });
    }, timeout);
    child.on('error', (e) => finish({ ok: false, out: e.message }));
    child.on('close', (code) => finish({ ok: code === 0, code, out }));
  });
}
const compareSemver = (a, b) => {
  const pa = String(a || '').replace(/^v/i, '').split(/[.-]/);
  const pb = String(b || '').replace(/^v/i, '').split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? ''; const y = pb[i] ?? '';
    const nx = /^\d+$/.test(x) ? Number(x) : null;
    const ny = /^\d+$/.test(y) ? Number(y) : null;
    if (nx !== null && ny !== null) { if (nx !== ny) return nx - ny; }
    else if (x !== y) return x.localeCompare(y);
  }
  return 0;
};
const lastLine = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'ComedyHarness (MCP update)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- package specs
// "@scope/name@1.2" -> { name: '@scope/name', ver: '1.2' }
export function npmSpec(spec) {
  const s = String(spec || '');
  const at = s.indexOf('@', s.startsWith('@') ? 1 : 0);
  return at > 0 ? { name: s.slice(0, at), ver: s.slice(at + 1) } : { name: s, ver: '' };
}
const NPM_NAME = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
const exactVersion = (v) => /^v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(String(v || ''));
// "name==1.2", "name@1.2", "name[extra]@latest" -> { name, ver }
export function pySpec(spec) {
  const m = /^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?(?:(?:==|@)([\w.!+-]+))?$/.exec(String(spec || '').trim());
  return m ? { name: m[1], ver: m[2] || '' } : null;
}

// ---------------------------------------------------------------- what starts it
let globalRootCache;
function npmGlobalRoot() {
  if (globalRootCache !== undefined) return globalRootCache;
  globalRootCache = '';
  if (WIN && process.env.APPDATA && fs.existsSync(path.join(process.env.APPDATA, 'npm', 'node_modules'))) return (globalRootCache = path.join(process.env.APPDATA, 'npm', 'node_modules'));
  const r = runSync(npmBin(), ['root', '-g'], 10000);
  globalRootCache = r.code === 0 ? r.out.trim() : '';
  return globalRootCache;
}
// The global npm package a file belongs to (a shim in npm's folder, or a script under its node_modules), or ''.
export function globalPackageOf(file) {
  const root = npmGlobalRoot();
  if (!root || !file) return '';
  const inside = (f) => { const rel = path.relative(root, f); return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(/[\\/]/) : null; };
  const parts = inside(path.resolve(file));
  if (parts) return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
  // A shim next to node_modules (Windows: <prefix>\name.cmd; elsewhere <prefix>/bin/name -> a link into it).
  try {
    const real = fs.realpathSync(file);
    const p2 = inside(real);
    if (p2) return p2[0].startsWith('@') ? `${p2[0]}/${p2[1]}` : p2[0];
    if (/\.cmd$/i.test(file) && path.dirname(file).toLowerCase() === path.dirname(root).toLowerCase()) {
      const m = /node_modules[\\/]((?:@[^\\/"]+[\\/])?[^\\/"]+)[\\/]/.exec(fs.readFileSync(file, 'utf8'));
      if (m) return m[1].replace(/\\/g, '/');
    }
  } catch { /* not a file */ }
  return '';
}
function globalVersion(name) {
  try { return String(JSON.parse(fs.readFileSync(path.join(npmGlobalRoot(), ...name.split('/'), 'package.json'), 'utf8')).version || ''); } catch { return ''; }
}

// uv's and pipx's installed apps: { exe name (lower case, no .exe) -> { pkg, version } }.
function uvTools() {
  const r = runSync(uvBin(), ['tool', 'list'], 15000);
  const map = new Map();
  if (r.code !== 0) return map;
  let cur = null;
  for (const line of r.out.split(/\r?\n/)) {
    const head = /^([A-Za-z0-9][\w.-]*) v(\S+)/.exec(line);
    if (head) { cur = { pkg: head[1], version: head[2] }; continue; }
    const app = /^-\s+(\S+)/.exec(line.trim());
    if (app && cur) map.set(base(app[1]), cur);
  }
  return map;
}
function pipxApps() {
  const r = runSync(pipxBin(), ['list', '--json'], 20000);
  const map = new Map();
  if (r.code !== 0) return map;
  try {
    for (const v of Object.values(JSON.parse(r.out).venvs || {})) {
      const main = v?.metadata?.main_package;
      if (!main) continue;
      for (const a of main.apps || []) map.set(base(a), { pkg: main.package, version: main.package_version || '' });
    }
  } catch { /* not pipx's answer */ }
  return map;
}

// How this server is brought up to date: { how, name?, spec?, ver?, pinned?, image?, bin? }.
// server: { kind, command (the command line), builtIn }
export function mcpUpdateKind(server, { findBin = (c) => findOnPath(c) } = {}) {
  if (!server) return { how: 'local' };
  if (server.kind && server.kind !== 'stdio') return { how: 'online' };
  if (server.builtIn) return { how: 'builtin' };
  const parts = splitCommandLine(String(server.command || ''));
  const cmd = base(parts[0]);
  let args = parts.slice(1);
  // npx [flags] <pkg> / npm exec|x [flags] [--] <pkg>
  if (cmd === 'npx' || (cmd === 'npm' && /^(exec|x)$/.test(args[0] || ''))) {
    if (cmd === 'npm') args = args.slice(1);
    let pkg = '';
    let first = '';
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') { first = args[i + 1] || ''; break; }
      if (a === '-p' || a === '--package') { pkg = args[++i] || ''; continue; }
      if (a.startsWith('--package=')) { pkg = a.slice(10); continue; }
      if (a === '-c' || a === '--call') return { how: 'local' };
      if (a.startsWith('-')) continue;
      first = a; break;
    }
    const spec = pkg || first;
    const { name, ver } = npmSpec(spec);
    if (!NPM_NAME.test(name)) return { how: 'local' };
    return { how: 'npx', spec, name, ver, pinned: !!ver && !/^[a-z][\w-]*$/i.test(ver) };
  }
  // uvx [flags] <pkg> / uv tool run [flags] <pkg>
  if (cmd === 'uvx' || (cmd === 'uv' && args[0] === 'tool' && /^(run|x)$/.test(args[1] || ''))) {
    if (cmd === 'uv') args = args.slice(2);
    let from = '';
    let first = '';
    const takesValue = new Set(['--with', '--with-editable', '--with-requirements', '--python', '-p', '--index', '--index-url', '--extra-index-url', '--default-index', '-c', '--constraints', '--env-file']);
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--from') { from = args[++i] || ''; continue; }
      if (a.startsWith('--from=')) { from = a.slice(7); continue; }
      if (takesValue.has(a)) { i++; continue; }
      if (a.startsWith('-')) continue;
      first = a; break;
    }
    const sp = pySpec(from || first);
    if (!sp) return { how: 'local' };
    return { how: 'uvx', spec: from || first, name: sp.name, ver: sp.ver, pinned: !!sp.ver && sp.ver !== 'latest' };
  }
  // docker|podman run [flags] <image>
  if ((cmd === 'docker' || cmd === 'podman') && args[0] === 'run') {
    const takesValue = /^(-e|--env|-v|--volume|-p|--publish|--name|--network|--net|-w|--workdir|--entrypoint|-u|--user|--env-file|--platform|-l|--label|--add-host|--cpus|-m|--memory|--mount|--pull|--hostname|-h|--device|--gpus|--ipc|--pid|--restart|--runtime|--shm-size|--ulimit|--cap-add|--cap-drop|--security-opt|--tmpfs|--log-driver|--log-opt)$/;
    for (let i = 1; i < args.length; i++) {
      const a = args[i];
      if (takesValue.test(a)) { i++; continue; }
      if (a.startsWith('-')) continue;
      return { how: 'docker', image: a, bin: parts[0] };
    }
    return { how: 'local' };
  }
  // node <script> under the global npm folder
  if (/^(node|bun|deno)$/.test(cmd)) {
    const script = args.find((a) => !a.startsWith('-'));
    const name = script ? globalPackageOf(script) : '';
    return name ? { how: 'npm-global', name } : { how: 'local' };
  }
  // A command on PATH: a global npm package's shim, a uv tool or a pipx app
  const bin = parts[0] && (path.isAbsolute(parts[0]) ? parts[0] : findBin(parts[0]));
  if (!bin) return { how: 'local' };
  const name = globalPackageOf(bin);
  if (name) return { how: 'npm-global', name };
  if (/[\\/]\.local[\\/]bin[\\/]/i.test(bin) || /[\\/]uv[\\/]tools?[\\/]/i.test(bin) || /pipx/i.test(bin)) {
    const uv = uvTools().get(cmd);
    if (uv) return { how: 'uv-tool', name: uv.pkg };
    const px = pipxApps().get(cmd);
    if (px) return { how: 'pipx', name: px.pkg };
  }
  return { how: 'local' };
}
// Kinds whose update downloads something (the Update button asks first).
export const downloadsToUpdate = (how) => ['npx', 'uvx', 'docker', 'npm-global', 'uv-tool', 'pipx'].includes(how);

// ---------------------------------------------------------------- versions
export async function npmLatest(name, tag = 'latest') {
  const j = await getJson(`${npmRegistry()}/${name.replace('/', '%2F')}/${encodeURIComponent(tag || 'latest')}`);
  if (!j?.version) throw new Error(`npm has no ${tag || 'latest'} version of ${name}`);
  return String(j.version);
}
export async function pypiLatest(name) {
  const j = await getJson(`${pypi()}/pypi/${encodeURIComponent(name)}/json`);
  if (!j?.info?.version) throw new Error(`PyPI has no ${name}`);
  return String(j.info.version);
}
let npmCacheDir;
function npxRoot() {
  if (process.env.COMEDY_NPM_CACHE) return path.join(process.env.COMEDY_NPM_CACHE, '_npx');
  if (npmCacheDir === undefined) {
    npmCacheDir = WIN && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'npm-cache') : path.join(os.homedir(), '.npm');
    if (!fs.existsSync(npmCacheDir)) { const r = runSync(npmBin(), ['config', 'get', 'cache'], 10000); if (r.code === 0 && r.out.trim()) npmCacheDir = r.out.trim(); }
  }
  return path.join(npmCacheDir, '_npx');
}
// npx's cached copies of exactly this package spec: [{ dir, version }].
export function npxCopies(spec, name) {
  const root = npxRoot();
  let dirs = [];
  try { dirs = fs.readdirSync(root); } catch { return []; }
  const out = [];
  for (const d of dirs) {
    const dir = path.join(root, d);
    try {
      const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      const asked = pj?._npx?.packages || Object.keys(pj?.dependencies || {});
      if (!asked.includes(spec) && !(spec === name && asked.includes(name))) continue;
      const v = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', ...name.split('/'), 'package.json'), 'utf8')).version;
      out.push({ dir, version: String(v || '') });
    } catch { /* not a finished copy */ }
  }
  return out;
}

// ---------------------------------------------------------------- the update itself
// Before the server starts again: looks up the newest version and makes way for it. Returns what finish() needs.
// server: { name, kind, command, builtIn, version (what it reported last) }
export async function prepareMcpUpdate(server, kind = mcpUpdateKind(server)) {
  const r = { how: kind.how, name: kind.name || kind.image || '', from: '', version: '', upToDate: false, pinned: !!kind.pinned, error: '' };
  try {
    if (kind.how === 'online') return { ...r, online: true, upToDate: true };
    if (kind.how === 'local' || kind.how === 'builtin') return { ...r, restarted: true };
    if (kind.pinned) {
      const v = String(kind.ver || '').replace(/^v/, '');
      return { ...r, from: v, version: v, upToDate: true };
    }
    if (kind.how === 'npx') {
      const latest = await npmLatest(kind.name, kind.ver || 'latest');
      const copies = npxCopies(kind.spec, kind.name);
      const from = copies.map((c) => c.version).sort(compareSemver).pop() || '';
      if (!from || copies.every((c) => c.version === latest)) return { ...r, from: from || latest, version: latest, upToDate: true, spec: kind.spec, pkg: kind.name };
      // npx keeps using its copy: without it, the restart installs the newest. The copy is moved aside first, so one
      // another app is running from (Windows keeps its files locked) stays whole instead of half removed.
      for (const c of copies) {
        if (c.version === latest) continue;
        const aside = `${c.dir}.old-${Date.now().toString(36)}`;
        try { fs.renameSync(c.dir, aside); } catch { throw new Error('another program is using it: close that program and update again'); }
        await fsp.rm(aside, { recursive: true, force: true }).catch(() => {});
      }
      return { ...r, from, latest, spec: kind.spec, pkg: kind.name };
    }
    if (kind.how === 'uvx') {
      const latest = await pypiLatest(kind.name);
      const from = String(server.version || '');
      if (from && from === latest) return { ...r, from, version: latest, upToDate: true };
      const c = await runLong(uvBin(), ['cache', 'clean', kind.name], 120000);
      if (!c.ok) throw new Error(lastLine(c.out) || 'uv cache clean didn’t finish');
      return { ...r, from, latest };
    }
    if (kind.how === 'docker') {
      const bin = dockerBin(kind.bin || 'docker');
      const id = () => runSync(bin, ['image', 'inspect', '--format', '{{.Id}}', kind.image], 20000).out.trim();
      const before = id();
      const p = await runLong(bin, ['pull', kind.image], 20 * 60000);
      if (!p.ok) throw new Error(lastLine(p.out) || 'docker pull didn’t finish');
      const after = id();
      const short = (x) => x.replace(/^sha256:/, '').slice(0, 12);
      return { ...r, from: short(before), version: short(after), upToDate: !!before && before === after };
    }
    if (kind.how === 'npm-global') {
      const from = globalVersion(kind.name);
      const latest = await npmLatest(kind.name);
      if (from === latest) return { ...r, from, version: latest, upToDate: true };
      const i = await runLong(npmBin(), ['install', '-g', '--no-audit', '--no-fund', '--loglevel', 'error', `${kind.name}@latest`]);
      if (!i.ok) throw new Error(lastLine(i.out) || 'npm install -g didn’t finish');
      return { ...r, from, version: globalVersion(kind.name) || latest };
    }
    if (kind.how === 'uv-tool' || kind.how === 'pipx') {
      const list = kind.how === 'uv-tool' ? uvTools : pipxApps;
      const ver = () => [...list().values()].find((x) => x.pkg === kind.name)?.version || '';
      const from = ver();
      const u = await runLong(kind.how === 'uv-tool' ? uvBin() : pipxBin(), kind.how === 'uv-tool' ? ['tool', 'upgrade', kind.name] : ['upgrade', kind.name]);
      if (!u.ok) throw new Error(lastLine(u.out) || 'the upgrade didn’t finish');
      const version = ver();
      return { ...r, from, version, upToDate: !!from && from === version };
    }
  } catch (e) {
    return { ...r, error: String(e?.message || e).slice(0, 300) };
  }
  return { ...r, restarted: true };
}

// After the server started again: the version it has now. x: the server's fresh status (version = what it reported).
export function finishMcpUpdate(prep, x = {}) {
  if (prep.error || prep.upToDate || prep.online || prep.restarted) return prep;
  if (prep.how === 'npx') {
    const now = npxCopies(prep.spec, prep.pkg).map((c) => c.version).sort(compareSemver).pop() || '';
    return { ...prep, version: now || prep.latest || '' };
  }
  if (prep.how === 'uvx') {
    const now = String(x.version || '');
    return { ...prep, version: now || prep.latest || '', upToDate: !!now && now === prep.from };
  }
  return prep;
}
