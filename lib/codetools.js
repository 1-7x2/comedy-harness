// Everything Settings → General → Code intelligence lists, built in: the language servers, the formatters, CodeGraph
// and RTK. A program the user already has is used as it is; one that is missing is installed into the data folder
// (lib/toolhome.js says where), by itself a little after the app starts (settings.codeToolsAuto, on by default) or
// when the user presses Install missing. The Update button (server.js updateAll) brings them all up to date.
//
//   npm      TypeScript, pyright, the HTML/CSS/JSON servers, Prettier, Biome, oxfmt   → <data>/lsp (one npm install)
//   GitHub   rust-analyzer, clangd, Ruff, CodeGraph, RTK                               → the latest release's file
//   PyPI     clang-format (its wheel is a zip with the program in it)
//   toolchain gopls (go install), csharp-ls (dotnet tool install), jdtls (Eclipse's build; needs Java 21)
//   comes with its language: gofmt (Go), rustfmt (Rust), dotnet format (.NET SDK): nothing to install
//
// The user's own CodeGraph is updated with `codegraph upgrade` and a winget RTK with `winget upgrade`; other programs
// the user installed are left to where they came from. A failed install is tried again after 6 hours, not on every
// start; Install missing tries at once. One run at a time: a second caller gets the same run.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { findServer, systemNode, npmCommand, clearLspCache, findOnPath, stopLsp, findJava } from './lsp.js';
import { findCodegraph, forgetCodegraph } from './codegraph.js';
import { findRtk, forgetRtk, rtkStatus } from './rtk.js';
import { spawnPlan } from './mcp.js';
import { unzipTo, untgzTo } from './plugins.js';
import { setToolsHome, toolsRoot, toolDir, npmToolsDir, ownTool, ownNpmBin, ownNpmVersion, isOurs } from './toolhome.js';

export { setToolsHome };

const PLAT = `${process.platform}-${process.arch}`;
const WIN = process.platform === 'win32';
const exe = (name) => (WIN ? `${name}.exe` : name);
const TRIPLE = {
  'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc', 'win32-ia32': 'i686-pc-windows-msvc',
  'linux-x64': 'x86_64-unknown-linux-gnu', 'linux-arm64': 'aarch64-unknown-linux-gnu',
  'darwin-x64': 'x86_64-apple-darwin', 'darwin-arm64': 'aarch64-apple-darwin',
}[PLAT] || '';
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WHEEL = { 'win32-x64': /win_amd64/, 'win32-arm64': /win_arm64/, 'win32-ia32': /-win32\.whl$/, 'linux-x64': /manylinux.*x86_64/, 'linux-arm64': /manylinux.*aarch64/, 'darwin-x64': /macosx.*x86_64/, 'darwin-arm64': /macosx.*arm64/ }[PLAT];

// The list, in the order the dialog shows it. group: server | formatter | other.
export const CODE_TOOLS = [
  { id: 'ts', group: 'server', label: 'TypeScript / JavaScript', lang: 'ts', npm: 'typescript', name: 'TypeScript', program: 'TypeScript' },
  { id: 'py', group: 'server', label: 'Python', lang: 'py', npm: 'pyright', name: 'pyright', program: 'pyright' },
  { id: 'web', group: 'server', label: 'HTML, CSS and JSON', lang: 'html', npm: 'vscode-langservers-extracted', name: 'HTML/CSS/JSON servers', program: 'vscode-langservers-extracted' },
  { id: 'rust-analyzer', group: 'server', label: 'Rust', lang: 'rust', name: 'rust-analyzer', program: 'rust-analyzer',
    github: { repo: 'rust-lang/rust-analyzer', asset: TRIPLE && new RegExp(`^rust-analyzer-${esc(TRIPLE)}\\.(zip|gz)$`), bin: 'rust-analyzer' } },
  { id: 'clangd', group: 'server', label: 'C / C++', lang: 'cpp', name: 'clangd', program: 'clangd',
    github: { repo: 'clangd/clangd', asset: { win32: /^clangd-windows-[\d.]+\.zip$/, linux: /^clangd-linux-[\d.]+\.zip$/, darwin: /^clangd-mac-[\d.]+\.zip$/ }[process.platform], bin: 'clangd', x64Only: true } },
  { id: 'gopls', group: 'server', label: 'Go', lang: 'go', name: 'gopls', program: 'gopls', needs: 'Go', go: 'golang.org/x/tools/gopls' },
  { id: 'csharp-ls', group: 'server', label: 'C#', lang: 'csharp', name: 'csharp-ls', program: 'csharp-ls', needs: '.NET SDK', dotnet: 'csharp-ls' },
  { id: 'jdtls', group: 'server', label: 'Java', lang: 'java', name: 'jdtls', program: 'jdtls', needs: 'Java 21', jdtls: true },
  { id: 'prettier', group: 'formatter', label: 'Prettier', npm: 'prettier', bin: 'prettier', name: 'Prettier' },
  { id: 'biome', group: 'formatter', label: 'Biome', npm: '@biomejs/biome', bin: 'biome', name: 'Biome' },
  { id: 'oxfmt', group: 'formatter', label: 'oxfmt', npm: 'oxfmt', bin: 'oxfmt', name: 'oxfmt' },
  { id: 'ruff', group: 'formatter', label: 'Ruff', name: 'Ruff', path: 'ruff',
    github: { repo: 'astral-sh/ruff', asset: TRIPLE && new RegExp(`^ruff-${esc(TRIPLE)}\\.(zip|tar\\.gz)$`), bin: 'ruff' } },
  { id: 'clang-format', group: 'formatter', label: 'clang-format', name: 'clang-format', path: 'clang-format', pypi: { name: 'clang-format', bin: 'clang-format' } },
  { id: 'gofmt', group: 'formatter', label: 'gofmt', name: 'gofmt', path: 'gofmt', comesWith: 'Go' },
  { id: 'rustfmt', group: 'formatter', label: 'rustfmt', name: 'rustfmt', path: 'rustfmt', comesWith: 'Rust' },
  { id: 'dotnet-format', group: 'formatter', label: 'dotnet format', name: 'dotnet format', path: 'dotnet', comesWith: '.NET SDK' },
  { id: 'codegraph', group: 'other', label: 'CodeGraph', name: 'CodeGraph',
    github: { repo: 'colbymchenry/codegraph', asset: new RegExp(`^codegraph-${esc(process.platform)}-${esc(process.arch)}\\.(zip|tar\\.gz)$`), bin: 'codegraph', launcher: true } },
  { id: 'rtk', group: 'other', label: 'RTK', name: 'RTK',
    github: { repo: 'rtk-ai/rtk', asset: TRIPLE && new RegExp(`^rtk-${esc(TRIPLE.replace('unknown-linux-gnu', 'unknown-linux-'))}(gnu|musl)?\\.(zip|tar\\.gz)$`), bin: 'rtk' } },
];
const byId = new Map(CODE_TOOLS.map((t) => [t.id, t]));
export const NPM_TOOLS = CODE_TOOLS.filter((t) => t.npm);

// ---------------------------------------------------------------- where each one is now
const envPath = () => process.env.PATH || process.env.Path || '';
// Go's and .NET's own folders, which a fresh install puts on PATH only for new windows.
function findGo() { return findOnPath('go', envPath()) || (WIN && fs.existsSync('C:\\Program Files\\Go\\bin\\go.exe') ? 'C:\\Program Files\\Go\\bin\\go.exe' : ''); }
function findDotnet() { return findOnPath('dotnet', envPath()) || (WIN && fs.existsSync('C:\\Program Files\\dotnet\\dotnet.exe') ? 'C:\\Program Files\\dotnet\\dotnet.exe' : ''); }
const toolchainCache = new Map(); // what a toolchain answered, for a minute
function cached(key, fn) {
  const c = toolchainCache.get(key);
  if (c && Date.now() - c.at < 60000) return c.v;
  const v = fn();
  toolchainCache.set(key, { at: Date.now(), v });
  return v;
}
function run(file, args, { timeout = 8000, env } = {}) {
  try {
    const plan = /\.(cmd|bat)$/i.test(file) ? spawnPlan(file, args) : { file, args, opts: {} };
    const r = spawnSync(plan.file, plan.args, { ...plan.opts, encoding: 'utf8', timeout, windowsHide: true, env: env || process.env });
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  } catch (e) { return { code: -1, out: e.message }; }
}
// Java 21 or later (jdtls needs it): its major version, or 0.
export function javaMajor() {
  return cached('java', () => {
    const java = findJava();
    if (!java) return 0;
    const m = /version "(\d+)(?:\.(\d+))?/.exec(run(java, ['-version']).out);
    if (!m) return 0;
    return m[1] === '1' ? Number(m[2]) || 0 : Number(m[1]) || 0;
  });
}
const dotnetSdk = () => cached('dotnet', () => { const d = findDotnet(); return !!d && /\d+\.\d+\.\d+/.test(run(d, ['--list-sdks']).out); });
// What a tool needs that this PC lacks ('' when nothing).
function missingNeed(t) {
  if (t.go) return findGo() ? '' : 'Go';
  if (t.dotnet) return dotnetSdk() ? '' : '.NET SDK';
  if (t.jdtls) return javaMajor() >= 21 ? '' : 'Java 21';
  if (t.npm) return systemNode() ? '' : 'Node.js';
  if (t.github?.x64Only && process.arch !== 'x64') return 'an x64 PC';
  if (t.github && !t.github.asset) return 'a supported PC';
  if (t.pypi && !WHEEL) return 'a supported PC';
  return '';
}

// One tool's state: { found, where: 'built in' | 'yours' | '', version, path }.
function locate(t, { settingsLsp, workspace } = {}) {
  if (t.lang) {
    const s = findServer(toolsHomeData(), t.lang, { settingsLsp, workspace });
    if (!s) return { found: false };
    const file = s.command || s.script || '';
    const ours = s.where === 'installed here' || isOurs(file);
    // Ours: the program and its version. Yours: what the finder says (a version, or the program's name).
    return ours ? { found: true, where: 'built in', program: t.program, version: (t.npm ? ownNpmVersion(t.npm) : ownTool(t.id)?.version) || '', path: file }
      : { found: true, where: 'yours', program: '', version: s.version || path.basename(file).replace(/\.(exe|cmd|bat)$/i, ''), path: file };
  }
  if (t.id === 'codegraph') {
    const bin = findCodegraph();
    if (!bin) return { found: false };
    const ours = isOurs(bin);
    let version = ours ? ownTool('codegraph')?.version || '' : '';
    if (!version) { try { version = JSON.parse(fs.readFileSync(path.join(path.dirname(bin), '..', 'lib', 'package.json'), 'utf8')).version || ''; } catch { /* a version is nice to have */ } }
    if (!version && !/\.(mjs|cjs|js)$/i.test(bin)) version = versionOf(bin) || '';
    return { found: true, where: ours ? 'built in' : 'yours', version: String(version).replace(/^v/, ''), path: bin };
  }
  if (t.id === 'rtk') {
    const bin = findRtk();
    if (!bin) return { found: false };
    const ours = isOurs(bin);
    return { found: true, where: ours ? 'built in' : 'yours', version: (ours ? ownTool('rtk')?.version : '') || String(rtkStatus().version || '').replace(/^rtk\s*/i, ''), path: bin };
  }
  if (t.npm) {
    const bin = ownNpmBin(t.bin);
    return bin ? { found: true, where: 'built in', version: ownNpmVersion(t.npm), path: bin } : { found: false };
  }
  const mine = t.path && (t.id !== 'dotnet-format' || dotnetSdk()) ? findOnPath(t.path, envPath()) : ''; // dotnet format needs the SDK, not only dotnet
  if (mine && ASK_VERSION.has(t.id)) {
    // Its --version; one that does not answer (a rustup stand-in for a part that is not installed) is not there.
    const v = versionOf(mine);
    if (v !== null) return { found: true, where: 'yours', version: v, path: mine };
  } else if (mine) return { found: true, where: 'yours', version: '', path: mine };
  const own = ownTool(t.id);
  return own ? { found: true, where: 'built in', version: own.version || '', path: own.bin } : { found: false };
}
let dataHome = '';
const toolsHomeData = () => dataHome;

// The version of a program you installed yourself (its --version), kept while the file stays the same: the dialog
// asks for the list every few seconds while something installs. null: it did not answer.
const ASK_VERSION = new Set(['ruff', 'clang-format', 'rustfmt']);
const yourVersions = new Map();
function versionOf(file) {
  let key;
  try { key = `${file}|${fs.statSync(file).mtimeMs}`; } catch { return null; }
  if (!yourVersions.has(key)) {
    const r = run(file, ['--version'], { timeout: 5000 });
    yourVersions.set(key, r.code === 0 ? /\d+\.\d+(?:\.\d+)?/.exec(r.out)?.[0] || '' : null);
  }
  return yourVersions.get(key);
}

// ---------------------------------------------------------------- what the dialog shows
let job = { running: false, busy: [], queue: [], startedAt: 0, finishedAt: 0, results: [] };
let jobRun = null;
const STATE_FILE = () => path.join(toolsRoot(), 'state.json');
function readState() { try { return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8')); } catch { return { tools: {} }; } }
function writeState(st) { try { fs.mkdirSync(toolsRoot(), { recursive: true }); fs.writeFileSync(STATE_FILE(), JSON.stringify(st, null, 2)); } catch { /* only a hint for the next start */ } }
function remember(id, value) { const st = readState(); (st.tools ||= {})[id] = { ...value, at: Date.now() }; writeState(st); }
const RETRY_MS = 6 * 3600 * 1000;

export function codeToolsStatus(dataDir, { settingsLsp = null, workspace = '' } = {}) {
  init(dataDir);
  const st = readState().tools || {};
  const tools = CODE_TOOLS.map((t) => {
    const loc = locate(t, { settingsLsp, workspace });
    const need = loc.found ? '' : t.comesWith ? '' : missingNeed(t);
    const last = st[t.id];
    const state = loc.found ? 'ready'
      : job.running && job.busy.includes(t.id) ? 'installing'
        : job.running && job.queue.includes(t.id) ? 'queued'
          : t.comesWith ? 'comes-with'
            : t.lang && settingsLsp?.[t.lang]?.disabled === true ? 'off'
              : need ? 'needs'
                : last && last.ok === false ? 'failed' : 'missing';
    return { id: t.id, group: t.group, label: t.label, name: t.name, ...loc, state, needs: need, comesWith: t.comesWith || '', error: state === 'failed' ? String(last.error || '') : '' };
  });
  return { tools, running: job.running, node: !!systemNode(), missing: tools.filter((x) => x.state === 'missing' || x.state === 'failed').map((x) => x.id) };
}

function init(dataDir) {
  if (dataDir && path.resolve(dataDir) !== dataHome) { dataHome = path.resolve(dataDir); setToolsHome(dataHome); }
}
function forgetAll() { clearLspCache(); forgetCodegraph(); forgetRtk(); toolchainCache.clear(); }

// ---------------------------------------------------------------- downloads
// GitHub's, PyPI's and Eclipse's addresses (COMEDY_GITHUB_API, COMEDY_PYPI and COMEDY_ECLIPSE point a test at its own server).
const apiBase = (env, fallback) => String(process.env[env] || fallback).replace(/\/+$/, '');
const UA ={ 'user-agent': 'ComedyHarness (code intelligence tools)' };
async function getJson(url) {
  const res = await fetch(url, { headers: { ...UA, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}${res.status === 403 ? ' (too many requests for now; try again later)' : ''}`);
  return res.json();
}
async function getFile(url, { sha256 = '' } = {}) {
  const res = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(15 * 60000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256 && crypto.createHash('sha256').update(buf).digest('hex') !== sha256.toLowerCase()) throw new Error('the download did not match its checksum');
  return buf;
}
// The latest GitHub release: { tag, asset: { name, url, sha256 } }.
async function latestGithub(t) {
  const rel = await getJson(`${apiBase('COMEDY_GITHUB_API', 'https://api.github.com')}/repos/${t.github.repo}/releases/latest`);
  const a = (rel.assets || []).find((x) => t.github.asset.test(x.name));
  if (!a) throw new Error(`its latest release (${rel.tag_name}) has no file for this PC`);
  return { tag: String(rel.tag_name || '').replace(/^v(?=\d)/, ''), asset: { name: a.name, url: a.browser_download_url, sha256: /^sha256:([0-9a-f]{64})$/i.exec(a.digest || '')?.[1] || '' } };
}
async function latestPypi(t) {
  const j = await getJson(`${apiBase('COMEDY_PYPI', 'https://pypi.org')}/pypi/${t.pypi.name}/json`);
  const u = (j.urls || []).find((x) => x.packagetype === 'bdist_wheel' && WHEEL.test(x.filename));
  if (!u) throw new Error(`version ${j.info?.version} has no file for this PC`);
  return { tag: String(j.info.version), asset: { name: u.filename, url: u.url, sha256: u.digests?.sha256 || '' } };
}
async function latestJdtls() {
  const base = `${apiBase('COMEDY_ECLIPSE', 'https://download.eclipse.org')}/jdtls/snapshots`;
  const res = await fetch(`${base}/latest.txt`, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`download.eclipse.org answered ${res.status}`);
  const name = (await res.text()).trim();
  if (!/^jdt-language-server-[\w.-]+\.tar\.gz$/.test(name)) throw new Error('download.eclipse.org did not name a jdtls build');
  return { tag: name.replace(/^jdt-language-server-|\.tar\.gz$/g, ''), asset: { name, url: `${base}/${name}`, sha256: '' } };
}

// A file named like the program, as deep as 5 folders, the one in a bin folder first.
function findProgram(root, name, { launcher = false } = {}) {
  const want = WIN ? (launcher ? [`${name}.cmd`, `${name}.exe`] : [`${name}.exe`]) : [name];
  const hits = [];
  const walk = (dir, depth) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 5 && e.name !== 'node_modules') walk(full, depth + 1);
      else if (e.isFile() && want.some((w) => w.toLowerCase() === e.name.toLowerCase())) hits.push(full);
    }
  };
  walk(root, 0);
  hits.sort((a, b) => (/[\\/]bin[\\/][^\\/]+$/i.test(b) - /[\\/]bin[\\/][^\\/]+$/i.test(a)) || a.length - b.length);
  return hits[0] || '';
}

// Unpacks a download into a new version folder and points tool.json at the program. The old version folder is removed
// when it can be (a running program keeps its folder until it stops; it goes on the next install).
async function placeDownload(t, latest, buf) {
  const dir = toolDir(t.id);
  const ver = `v-${String(latest.tag).replace(/[^\w.-]+/g, '_')}-${Date.now().toString(36)}`;
  const into = path.join(dir, ver);
  fs.mkdirSync(into, { recursive: true });
  const name = latest.asset.name;
  let bin = '';
  if (/\.(zip|whl)$/i.test(name)) unzipTo(buf, into);
  else if (/\.(tar\.gz|tgz)$/i.test(name)) untgzTo(buf, into);
  else if (/\.gz$/i.test(name)) { bin = path.join(into, exe(t.github?.bin || t.id)); fs.writeFileSync(bin, zlib.gunzipSync(buf)); }
  else throw new Error(`unknown file type: ${name}`);
  if (t.jdtls) {
    const plugins = path.join(into, 'plugins');
    const jar = (fs.existsSync(plugins) ? fs.readdirSync(plugins) : []).find((f) => /^org\.eclipse\.equinox\.launcher_.*\.jar$/.test(f));
    if (!jar) throw new Error('the jdtls build has no launcher');
    bin = path.join(plugins, jar);
  }
  if (!bin) bin = findProgram(into, t.github?.bin || t.pypi?.bin || t.id, { launcher: !!t.github?.launcher });
  if (!bin) throw new Error(`${name} has no ${t.name} program in it`);
  if (!WIN && !t.jdtls) {
    try { fs.chmodSync(bin, 0o755); } catch { /* best effort */ }
    // CodeGraph's launcher runs the node next to it.
    for (const f of [path.join(into, 'node'), path.join(path.dirname(bin), '..', 'node')]) { try { if (fs.existsSync(f)) fs.chmodSync(f, 0o755); } catch { /* best effort */ } }
  }
  const before = fs.readdirSync(dir).filter((d) => d !== ver && d.startsWith('v-'));
  fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version: latest.tag, bin: path.relative(dir, bin), from: latest.asset.url, at: Date.now() }, null, 2));
  for (const d of before) await fsp.rm(path.join(dir, d), { recursive: true, force: true }).catch(() => {});
  return latest.tag;
}

// Runs a program to the end: { ok, code, output } (the last 4000 characters).
function runLong(file, args, { cwd, env, timeout = 15 * 60000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      // A .mjs/.js stand-in (tests) runs with this Node; a .cmd through cmd.exe.
      const plan = /\.(mjs|cjs|js)$/i.test(file) ? { file: process.execPath, args: [file, ...args], opts: {} }
        : /\.(cmd|bat)$/i.test(file) ? spawnPlan(file, args, env || process.env) : { file, args, opts: {} };
      child = spawn(plan.file, plan.args, { ...plan.opts, cwd, env: env || process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { resolve({ ok: false, code: -1, output: e.message }); return; }
    let out = '';
    const add = (d) => { out = (out + d).slice(-8000); };
    child.stdout.on('data', add); child.stderr.on('data', add);
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, timeout);
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, code: -1, output: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, code, output: out.slice(-4000) }); });
  });
}
const lastLine = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';

// npm packages into <data>/lsp, all in one go; when that fails, one at a time so the others still come.
async function npmInstall(pkgs, { latest = false } = {}) {
  const dir = npmToolsDir();
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'comedy-lsp', private: true }, null, 2));
  const npm = npmCommand();
  const once = (list) => new Promise((resolve) => {
    // One command line (the names come from the list above): npm is a .cmd on Windows, which needs the shell.
    const names = list.map((p) => (latest ? `${p}@latest` : p)).join(' ');
    const child = spawn(`"${String(npm).replace(/"/g, '')}" install --no-audit --no-fund --loglevel error ${names}`, { cwd: dir, windowsHide: true, shell: true });
    let out = '';
    // A stuck npm (a network that never answers) gives up after 15 minutes, so the next start tries again.
    const timer = setTimeout(() => {
      out += '\nnpm did not finish within 15 minutes';
      // shell: the npm under cmd.exe goes too
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      else try { child.kill(); } catch { /* gone */ }
    }, 15 * 60000);
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, output: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, output: out.slice(-4000) }); });
  });
  const all = await once(pkgs);
  if (all.ok || pkgs.length === 1) return Object.fromEntries(pkgs.map((p) => [p, all]));
  const each = {};
  for (const p of pkgs) each[p] = await once([p]);
  return each;
}

// One tool from GitHub, PyPI, Go, .NET or Eclipse. Returns the version now installed.
async function installOne(t, { latest: known } = {}) {
  if (t.github || t.pypi || t.jdtls) {
    const latest = known || (t.github ? await latestGithub(t) : t.pypi ? await latestPypi(t) : await latestJdtls());
    const buf = await getFile(latest.asset.url, { sha256: latest.asset.sha256 });
    return placeDownload(t, latest, buf);
  }
  if (t.go) {
    const dir = toolDir(t.id);
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const r = await runLong(findGo(), ['install', `${t.go}@latest`], { env: { ...process.env, GOBIN: bin, GOFLAGS: '-mod=mod' } });
    if (!r.ok) throw new Error(lastLine(r.output) || 'go install did not finish');
    const prog = path.join(bin, exe('gopls'));
    const version = /\bv\d+\.\d+\.\d+\S*/.exec(run(prog, ['version']).out)?.[0]?.replace(/^v/, '') || '';
    fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version, bin: path.relative(dir, prog), from: `go install ${t.go}@latest`, at: Date.now() }, null, 2));
    return version;
  }
  if (t.dotnet) {
    const dir = toolDir(t.id);
    const bin = path.join(dir, 'bin');
    const has = fs.existsSync(path.join(bin, exe(t.dotnet)));
    fs.mkdirSync(bin, { recursive: true });
    const r = await runLong(findDotnet(), ['tool', has ? 'update' : 'install', t.dotnet, '--tool-path', bin], { env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } });
    if (!r.ok) throw new Error(lastLine(r.output) || 'dotnet tool did not finish');
    const version = new RegExp(`${esc(t.dotnet)}\\s+(\\d[\\w.-]*)`, 'i').exec(run(findDotnet(), ['tool', 'list', '--tool-path', bin]).out)?.[1] || '';
    fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version, bin: path.relative(dir, path.join(bin, exe(t.dotnet))), from: `dotnet tool ${t.dotnet}`, at: Date.now() }, null, 2));
    return version;
  }
  throw new Error('nothing to install');
}

// ---------------------------------------------------------------- install what is missing
// Installs every missing tool (or only the ones named), one after another, and reports
// [{ id, name, ok, version, error, skipped }]. auto: a start-up run, which skips tools that failed in the last 6 hours.
export function ensureCodeTools(dataDir, { auto = false, only = null, settingsLsp = null } = {}) {
  init(dataDir);
  if (jobRun) return jobRun;
  const st = codeToolsStatus(dataDir, { settingsLsp });
  const want = st.tools.filter((x) => (x.state === 'missing' || x.state === 'failed') && (!only || only.includes(x.id)));
  const last = readState().tools || {};
  const todo = want.filter((x) => !auto || !(last[x.id]?.ok === false && Date.now() - Number(last[x.id].at || 0) < RETRY_MS));
  if (!todo.length) return Promise.resolve({ ok: true, results: [], nothing: true });
  job = { running: true, busy: [], queue: todo.map((x) => x.id), startedAt: Date.now(), finishedAt: 0, results: [] };
  const take = (ids) => { job.busy = ids; job.queue = job.queue.filter((id) => !ids.includes(id)); };
  jobRun = (async () => {
    const results = [];
    const npmOnes = todo.map((x) => byId.get(x.id)).filter((t) => t.npm);
    if (npmOnes.length) {
      take(npmOnes.map((t) => t.id));
      const r = await npmInstall(npmOnes.map((t) => t.npm));
      forgetAll();
      for (const t of npmOnes) {
        const now = locate(t);
        const ok = now.found;
        const error = ok ? '' : r[t.npm]?.ok ? 'it was downloaded but not found' : lastLine(r[t.npm]?.output) || 'the download did not finish';
        remember(t.id, { ok, error, version: now.version || '' });
        results.push({ id: t.id, name: t.name, ok, version: now.version || '', error });
      }
    }
    for (const x of todo) {
      const t = byId.get(x.id);
      if (t.npm) continue;
      take([t.id]);
      try {
        const version = await installOne(t);
        forgetAll();
        remember(t.id, { ok: true, error: '', version });
        results.push({ id: t.id, name: t.name, ok: true, version });
      } catch (e) {
        const error = String(e?.message || e).slice(0, 300);
        remember(t.id, { ok: false, error });
        results.push({ id: t.id, name: t.name, ok: false, error });
      }
    }
    forgetAll();
    job = { running: false, busy: [], queue: [], startedAt: job.startedAt, finishedAt: Date.now(), results };
    return { ok: results.every((r) => r.ok), results };
  })().finally(() => { jobRun = null; if (job.running) job = { ...job, running: false, busy: [], queue: [] }; });
  return jobRun;
}
export const codeToolsRunning = () => !!jobRun;

// ---------------------------------------------------------------- the Update button
// What it would update (each a download): ours, the user's CodeGraph (codegraph upgrade) and a winget RTK.
export function codeToolsUpdatePlan(dataDir) {
  init(dataDir);
  const out = [];
  for (const t of CODE_TOOLS) {
    if (t.comesWith) continue;
    const loc = locate(t);
    if (!loc.found) continue;
    if (loc.where === 'built in') out.push({ id: t.id, name: t.name, how: t.npm ? 'npm' : 'download' });
    else if (t.id === 'codegraph') out.push({ id: t.id, name: t.name, how: 'codegraph upgrade' });
    else if (t.id === 'rtk' && wingetRtk(loc.path)) out.push({ id: t.id, name: t.name, how: 'winget' });
  }
  return out;
}
const wingetRtk = (file) => WIN && /[\\/]Microsoft[\\/]WinGet[\\/]/i.test(String(file || ''));
const wingetCmd = () => process.env.COMEDY_WINGET || 'winget';
const WINGET_NO_UPGRADE = -1978335189; // 0x8A15002B: no newer version

// Brings each one up to date: [{ id, name, ok, from, version, upToDate, error }]. Language servers are stopped first
// (their programs are replaced) and start again on the next use.
export async function updateCodeTools(dataDir) {
  init(dataDir);
  if (jobRun) await jobRun.catch(() => {});
  const plan = codeToolsUpdatePlan(dataDir);
  if (!plan.length) return [];
  stopLsp();
  const results = [];
  job = { running: true, busy: [], queue: [], startedAt: Date.now(), finishedAt: 0, results: [] };
  try {
    const npmOnes = plan.filter((p) => p.how === 'npm').map((p) => byId.get(p.id));
    if (npmOnes.length) {
      job.busy = npmOnes.map((t) => t.id);
      const before = Object.fromEntries(npmOnes.map((t) => [t.id, ownNpmVersion(t.npm)]));
      const r = await npmInstall(npmOnes.map((t) => t.npm), { latest: true });
      for (const t of npmOnes) {
        const version = ownNpmVersion(t.npm);
        const ok = !!r[t.npm]?.ok && !!version;
        results.push({ id: t.id, name: t.name, ok, from: before[t.id], version, upToDate: ok && version === before[t.id], error: ok ? '' : lastLine(r[t.npm]?.output) || 'the download did not finish' });
      }
    }
    for (const p of plan.filter((x) => x.how !== 'npm')) {
      const t = byId.get(p.id);
      job.busy = [t.id];
      const from = locate(t).version || '';
      try {
        if (p.how === 'download') {
          if (t.go || t.dotnet) {
            const version = await installOne(t);
            results.push({ id: t.id, name: t.name, ok: true, from, version, upToDate: version === from });
            continue;
          }
          const latest = t.github ? await latestGithub(t) : t.pypi ? await latestPypi(t) : await latestJdtls();
          if (latest.tag === ownTool(t.id)?.version) { results.push({ id: t.id, name: t.name, ok: true, from, version: from, upToDate: true }); continue; }
          const version = await installOne(t, { latest });
          results.push({ id: t.id, name: t.name, ok: true, from, version, upToDate: false });
        } else if (p.how === 'codegraph upgrade') {
          const r = await runLong(findCodegraph(), ['upgrade'], { timeout: 10 * 60000 });
          forgetAll();
          const version = locate(t).version || '';
          results.push({ id: t.id, name: t.name, ok: r.ok, from, version, upToDate: r.ok && version === from, error: r.ok ? '' : lastLine(r.output) || 'codegraph upgrade did not finish' });
        } else if (p.how === 'winget') {
          const r = await runLong(wingetCmd(), ['upgrade', '--id', 'rtk-ai.rtk', '--exact', '--silent', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'], { timeout: 10 * 60000 });
          forgetAll();
          const version = locate(t).version || '';
          const none = r.code === WINGET_NO_UPGRADE || r.code === (WINGET_NO_UPGRADE >>> 0) || /no (available )?upgrade|no newer|No applicable/i.test(r.output);
          const ok = r.ok || none;
          results.push({ id: t.id, name: t.name, ok, from, version, upToDate: none || (ok && version === from), error: ok ? '' : lastLine(r.output) || 'winget did not finish' });
        }
      } catch (e) {
        results.push({ id: t.id, name: t.name, ok: false, from, error: String(e?.message || e).slice(0, 300) });
      }
    }
  } finally {
    forgetAll();
    job = { running: false, busy: [], queue: [], startedAt: job.startedAt, finishedAt: Date.now(), results };
  }
  for (const r of results) if (r.ok) remember(r.id, { ok: true, error: '', version: r.version || '' });
  return results;
}
