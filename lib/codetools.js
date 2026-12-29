// Everything Settings → General → Code Intelligence lists, built in: the language servers, the formatters, CodeGraph,
// RTK and REA. A program the user already has is used as it is; one that is missing is installed into the data folder
// (lib/toolhome.js says where), by itself a little after the app starts (settings.codeToolsAuto, on by default) or
// when the user presses Install missing. The Update button (server.js updateAll) brings them all up to date.
//
//   npm      TypeScript, pyright, the HTML/CSS/JSON servers, Prettier, Biome, oxfmt   → <data>/lsp (one npm install)
//   GitHub   rust-analyzer, clangd, Ruff, CodeGraph, RTK                               → the latest release's file
//   PyPI     clang-format (its wheel is a zip with the program in it)
//   toolchain gopls (go install), csharp-ls (dotnet tool install), jdtls (Eclipse's build; needs Java 21)
//   REA      the rea-agents npm package, in a folder of its own                     → <data>/tools/rea
//   what they run on: Node.js (nodejs.org; for the npm ones, REA and MCP servers started with npx), Go (go.dev), the .NET SDK (Microsoft's builds) and Java (Eclipse Temurin), each downloaded only
//     when a server above needs it and this PC has none. gofmt comes with that Go and dotnet format with that SDK.
//   comes with its language: rustfmt (Rust): nothing to install
//
// The user's own CodeGraph is updated with `codegraph upgrade` and a winget RTK with `winget upgrade`; other programs
// the user installed are left to where they came from. A failed install is tried again after 6 hours, not on every
// start; Install missing tries at once. One run at a time: a second caller gets the same run.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findServer, systemNode, npmCommand, forgetNode, clearLspCache, findOnPath, stopLsp, findJava, javaFor, javaMajorOf } from './lsp.js';
import { findCodegraph, forgetCodegraph } from './codegraph.js';
import { findRtk, forgetRtk, rtkStatus } from './rtk.js';
import { findRea, forgetRea, stopRea } from './rea.js';
import { ghCandidatePaths, forgetGh } from './github.js';
import { spawnPlan } from './mcp.js';
import { ask } from './ask.js';
import { unzipToAsync, untgzToAsync, gunzipAsync } from './plugins.js';
import { withDownload, readBody } from './downloads.js';
import { setToolsHome, toolsRoot, toolDir, npmToolsDir, ownTool, ownBin, ownNpmBin, ownNpmVersion, isOurs, ownGofmt, toolchainEnv, nodeFitsRea, offerOwnNode, programFiles } from './toolhome.js';
import { asText } from './cmdoutput.js';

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
    github: { repo: 'clangd/clangd', asset: { win32: /^clangd-windows-[\d.]+\.zip$/, linux: /^clangd-linux-[\d.]+\.zip$/, darwin: /^clangd-mac-[\d.]+\.zip$/ }[process.platform], bin: 'clangd', x64Only: process.platform !== 'darwin' } }, // (the file for the Mac is built for both kinds of Mac)
  { id: 'gopls', group: 'server', label: 'Go', lang: 'go', name: 'gopls', program: 'gopls', needs: 'Go', go: 'golang.org/x/tools/gopls', runsOn: 'go' },
  { id: 'csharp-ls', group: 'server', label: 'C#', lang: 'csharp', name: 'csharp-ls', program: 'csharp-ls', needs: '.NET SDK', dotnet: 'csharp-ls', runsOn: 'dotnet' },
  { id: 'jdtls', group: 'server', label: 'Java', lang: 'java', name: 'jdtls', program: 'jdtls', needs: 'Java 21', jdtls: true, runsOn: 'java' },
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
  { id: 'rea', group: 'other', label: 'REA', name: 'REA', rea: true, runsOn: 'node' },
  // Only when asked for (the setup's checklist): GitHub CLI, for a PC without one. ask: never installed by itself.
  { id: 'gh', group: 'other', label: 'GitHub CLI', name: 'GitHub CLI', ask: true,
    github: { repo: 'cli/cli', asset: new RegExp(`^gh_[\\d.]+_${{ win32: 'windows', darwin: 'macOS', linux: 'linux' }[process.platform] || 'none'}_${{ x64: 'amd64', arm64: 'arm64' }[process.arch] || 'none'}\\.${process.platform === 'linux' ? 'tar\\.gz' : 'zip'}$`), bin: 'gh' } },
  // What the npm tools, REA, gopls, csharp-ls and jdtls run on (and where gofmt and dotnet format come from). Yours
  // when you have one; otherwise downloaded, but only while something above needs it.
  { id: 'node', group: 'toolchain', label: 'Node.js', name: 'Node.js', toolchain: 'node', bin: 'node', for: ['ts', 'py', 'web', 'prettier', 'biome', 'oxfmt', 'rea'] },
  { id: 'go', group: 'toolchain', label: 'Go', name: 'Go', toolchain: 'go', bin: 'go', for: ['gopls'] },
  { id: 'dotnet', group: 'toolchain', label: '.NET SDK', name: '.NET SDK', toolchain: 'dotnet', bin: 'dotnet', for: ['csharp-ls'] },
  { id: 'java', group: 'toolchain', label: 'Java', name: 'Java', toolchain: 'java', bin: 'java', for: ['jdtls'] },
];
const byId = new Map(CODE_TOOLS.map((t) => [t.id, t]));
export const NPM_TOOLS = CODE_TOOLS.filter((t) => t.npm);

// ---------------------------------------------------------------- where each one is now
const envPath = () => process.env.PATH || process.env.Path || '';
// Go's and .NET's own folders, which a fresh install puts on PATH only for new windows.
function userGo() { return findOnPath('go', envPath()) || (WIN && fs.existsSync(programFiles('Go', 'bin', 'go.exe')) ? programFiles('Go', 'bin', 'go.exe') : ''); }
function findDotnet() { return findOnPath('dotnet', envPath()) || (WIN && fs.existsSync(programFiles('dotnet', 'dotnet.exe')) ? programFiles('dotnet', 'dotnet.exe') : ''); }
// Yours first, else ours.
const findGo = () => userGo() || ownBin('go');
const toolchainCache = new Map(); // what a toolchain answered, for a minute
function cached(key, fn) {
  const c = toolchainCache.get(key);
  if (c && Date.now() - c.at < 60000) return c.v;
  const v = fn();
  toolchainCache.set(key, { at: Date.now(), v });
  return v;
}
function run(file, args, { timeout = 8000, env } = {}) {
  let plan;
  try { plan = /\.(cmd|bat)$/i.test(file) ? spawnPlan(file, args) : { file, args, opts: {} }; } catch (e) { return { code: -1, out: e.message }; }
  const r = ask({ file: plan.file, args: plan.args, ...plan.opts, timeout, env: env || process.env });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
// Java 21 or later (jdtls needs it), yours or ours: its major version, or 0.
export function javaMajor() { return cached('java', () => javaMajorOf(javaFor(21) || findJava())); }
// Your dotnet has an SDK (a runtime alone cannot build csharp-ls or format code).
const userSdk = () => cached('dotnet', () => { const d = findDotnet(); return !!d && /\d+\.\d+\.\d+/.test(run(d, ['--list-sdks']).out); });
// The major versions of your SDKs ("8.0.404 [C:\…\sdk]" → 8).
const userSdkMajors = () => cached('dotnet-sdks', () => { const d = findDotnet(); return d ? [...run(d, ['--list-sdks']).out.matchAll(/^(\d+)\.\d+\.\d+/gm)].map((m) => Number(m[1])) : []; });
// The dotnet with an SDK: ours when there is one (it came because yours was missing or too old for csharp-ls), else yours.
const sdkDotnet = () => ownBin('dotnet') || (userSdk() ? findDotnet() : '');
// Your Java when it is 21 or newer.
const userJava = () => { const j = findJava(); return j && javaMajorOf(j) >= 21 ? j : ''; };
// Your Node.js when it is new enough for REA: the one on PATH, or the one this server runs on (the browser version).
const userNode = () => cached('node', () => {
  if (!process.versions.electron && nodeFitsRea(process.version)) return process.execPath;
  const n = findOnPath('node', envPath());
  return n && !isOurs(n) && nodeFitsRea(run(n, ['--version']).out) ? n : '';
});
// Can Node.js, Go, the .NET SDK or Java be downloaded for this kind of PC?
const NODE_FILE = { 'win32-x64': 'win-x64.zip', 'win32-arm64': 'win-arm64.zip', 'linux-x64': 'linux-x64.tar.gz', 'linux-arm64': 'linux-arm64.tar.gz', 'darwin-x64': 'darwin-x64.tar.gz', 'darwin-arm64': 'darwin-arm64.tar.gz' }[PLAT];
const GO_OS = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[process.platform];
const GO_ARCH = { x64: 'amd64', arm64: 'arm64', ia32: '386' }[process.arch];
const DOTNET_RID = { 'win32-x64': 'win-x64', 'win32-arm64': 'win-arm64', 'linux-x64': 'linux-x64', 'linux-arm64': 'linux-arm64', 'darwin-x64': 'osx-x64', 'darwin-arm64': 'osx-arm64' }[PLAT];
const JAVA_OS = { win32: 'windows', linux: 'linux', darwin: 'mac' }[process.platform];
const JAVA_ARCH = { x64: 'x64', arm64: 'aarch64' }[process.arch];
const canGet = (id) => (id === 'node' ? !!NODE_FILE : id === 'go' ? !!(GO_OS && GO_ARCH) : id === 'dotnet' ? !!DOTNET_RID : !!(JAVA_OS && JAVA_ARCH));
// Is what a server runs on here now (yours or ours)?
const toolchainHere = (id) => !!(id === 'node' ? userNode() || ownBin('node') : id === 'go' ? findGo() : id === 'dotnet' ? sdkDotnet() : javaFor(21));
// What a tool needs that this PC lacks and cannot get ('' when nothing).
function missingNeed(t) {
  if (t.go) return findGo() || canGet('go') ? '' : 'Go';
  if (t.dotnet) return sdkDotnet() || canGet('dotnet') ? '' : '.NET SDK';
  if (t.jdtls) return javaMajor() >= 21 || canGet('java') ? '' : 'Java 21';
  if (t.toolchain) return canGet(t.toolchain) ? '' : 'a supported PC';
  if (t.npm) return systemNode() || canGet('node') ? '' : 'Node.js';
  if (t.rea) return toolchainHere('node') || canGet('node') ? '' : 'Node.js';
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
  if (t.id === 'gh') {
    const own = ownTool('gh');
    if (own) return { found: true, where: 'built in', version: own.version || '', path: own.bin };
    const mine = findOnPath('gh', envPath()) || ghCandidatePaths().find((f) => fs.existsSync(f)) || '';
    return mine ? { found: true, where: 'yours', version: '', path: mine } : { found: false };
  }
  if (t.id === 'rtk') {
    const bin = findRtk();
    if (!bin) return { found: false };
    const ours = isOurs(bin);
    return { found: true, where: ours ? 'built in' : 'yours', version: (ours ? ownTool('rtk')?.version : '') || String(rtkStatus().version || '').replace(/^rtk\s*/i, ''), path: bin };
  }
  if (t.rea) {
    const r = findRea({ reaPath: reaPath() });
    return r ? { found: true, where: isOurs(r.dir) ? 'built in' : 'yours', version: r.version, path: r.script } : { found: false };
  }
  if (t.npm) {
    const bin = ownNpmBin(t.bin);
    return bin ? { found: true, where: 'built in', version: ownNpmVersion(t.npm), path: bin } : { found: false };
  }
  if (t.toolchain) {
    // Our .NET SDK first: it is only there because yours was missing or too old for csharp-ls.
    if (t.toolchain === 'dotnet' && ownTool('dotnet')) return { found: true, where: 'built in', version: ownTool('dotnet').version || '', path: ownTool('dotnet').bin };
    const mine = t.toolchain === 'node' ? userNode() : t.toolchain === 'go' ? userGo() : t.toolchain === 'dotnet' ? (userSdk() ? findDotnet() : '') : userJava();
    if (mine) return { found: true, where: 'yours', version: toolchainVersion(t.toolchain, mine), path: mine };
    const own = ownTool(t.id);
    return own ? { found: true, where: 'built in', version: own.version || '', path: own.bin } : { found: false };
  }
  // dotnet format runs on our SDK when there is one (as lib/formatter.js does), else on yours (an SDK, not only dotnet).
  if (t.id === 'dotnet-format' && ownBin('dotnet')) return { found: true, where: 'built in', version: ownTool('dotnet')?.version || '', path: ownBin('dotnet') };
  const mine = t.path && (t.id !== 'dotnet-format' || userSdk()) ? findOnPath(t.path, envPath()) : '';
  if (mine && ASK_VERSION.has(t.id)) {
    // Its --version; one that does not answer (a rustup stand-in for a part that is not installed) is not there.
    const v = versionOf(mine);
    if (v !== null) return { found: true, where: 'yours', version: v, path: mine };
  } else if (mine) return { found: true, where: 'yours', version: '', path: mine };
  // gofmt and dotnet format: the ones in our Go and .NET SDK.
  if (t.id === 'gofmt' && ownGofmt()) return { found: true, where: 'built in', version: ownTool('go')?.version || '', path: ownGofmt() };
  const own = ownTool(t.id);
  return own ? { found: true, where: 'built in', version: own.version || '', path: own.bin } : { found: false };
}
// Your Go's, .NET SDK's or Java's version, asked once per file.
function toolchainVersion(id, file) {
  const out = versionOf(file, id === 'go' ? ['version'] : id === 'java' ? ['-version'] : ['--version'], id === 'java' ? /version "([^"]+)"/ : null);
  return out || '';
}
// The REA folder set in Settings, read when it is asked for (server.js useReaPath).
let reaPath = () => '';
export function useReaPath(fn) { reaPath = fn; }
let dataHome = '';
const toolsHomeData = () => dataHome;

// The version of a program you installed yourself (its --version), kept while the file stays the same: the dialog
// asks for the list every few seconds while something installs. null: it did not answer.
const ASK_VERSION = new Set(['ruff', 'clang-format', 'rustfmt']);
const yourVersions = new Map();
function versionOf(file, args = ['--version'], pattern = null) {
  let key;
  try { key = `${file}|${fs.statSync(file).mtimeMs}|${args.join(' ')}`; } catch { return null; }
  if (!yourVersions.has(key)) {
    const r = run(file, args, { timeout: 5000 });
    const m = r.code === 0 ? (pattern || /\d+\.\d+(?:\.\d+)?/).exec(r.out) : null;
    yourVersions.set(key, r.code === 0 ? m?.[1] || m?.[0] || '' : null);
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
  const rows = new Map();
  // The toolchains last: whether one is needed depends on the servers that run on it.
  for (const t of [...CODE_TOOLS.filter((x) => !x.toolchain), ...CODE_TOOLS.filter((x) => x.toolchain)]) {
    const loc = locate(t, { settingsLsp, workspace });
    const need = loc.found ? '' : t.comesWith ? '' : missingNeed(t);
    const last = st[t.id];
    // A toolchain is needed while a server on it is missing, or is ours (it runs on it); else nothing downloads it.
    const needed = !t.toolchain || t.for.some((id) => { const d = rows.get(id); return d && ((d.state !== 'ready' && d.state !== 'off' && d.state !== 'needs') || (d.state === 'ready' && d.where === 'built in')); });
    const state = loc.found ? 'ready'
      : job.running && job.busy.includes(t.id) ? 'installing'
        : job.running && job.queue.includes(t.id) ? 'queued'
          : t.comesWith ? 'comes-with'
            : t.ask ? 'optional'
            : t.lang && settingsLsp?.[t.lang]?.disabled === true ? 'off'
              : !needed ? 'not-needed'
                : need ? 'needs'
                  : last && last.ok === false ? 'failed' : 'missing';
    rows.set(t.id, { id: t.id, group: t.group, label: t.label, name: t.name, ...loc, state, needs: need, comesWith: t.comesWith || '', error: state === 'failed' ? String(last.error || '') : '' });
  }
  const tools = CODE_TOOLS.map((t) => rows.get(t.id));
  return { tools, running: job.running, node: !!systemNode(), missing: tools.filter((x) => x.state === 'missing' || x.state === 'failed').map((x) => x.id) };
}

function init(dataDir) {
  if (dataDir && path.resolve(dataDir) !== dataHome) { dataHome = path.resolve(dataDir); setToolsHome(dataHome); }
}
function forgetAll() { clearLspCache(); forgetCodegraph(); forgetRtk(); forgetNode(); forgetRea(); forgetGh(); toolchainCache.clear(); offerOwnNode(); }

// ---------------------------------------------------------------- downloads
// GitHub's, PyPI's and Eclipse's addresses (COMEDY_GITHUB_API, COMEDY_PYPI and COMEDY_ECLIPSE point a test at its own server).
const apiBase = (env, fallback) => String(process.env[env] || fallback).replace(/\/+$/, '');
const UA ={ 'user-agent': 'ComedyHarness (code intelligence tools)' };
// A token for GitHub's API from COMEDY_GITHUB_TOKEN, sent to api.github.com and nowhere else. Without one GitHub allows
// 60 requests an hour per address, which machines that share one (GitHub's own runners) run out of.
export function githubAuth(url) {
  const t = String(process.env.COMEDY_GITHUB_TOKEN || '').trim();
  try { return t && new URL(url).host === 'api.github.com' ? { authorization: `Bearer ${t}` } : {}; } catch { return {}; }
}
// A connection from the request before is used again, and may be closed at that very moment: the PC slept, or was too busy for some
// seconds. That is no answer, so it is asked once more, on a new one. (Without that a tool waits six hours for its next try.)
async function fetchAgain(url, init) { try { return await fetch(url, init); } catch (e) { if (!['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'].includes(e?.cause?.code)) throw e; return fetch(url, init); } }
async function getJson(url) {
  const res = await fetchAgain(url, { headers: { ...UA, ...githubAuth(url), accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}${res.status === 403 ? ' (too many requests for now; try again later)' : ''}`);
  return res.json();
}
// The checksum is worked out piece by piece as the file arrives (hashing 340 MB at the end held up the app's window),
// and the download bar shows the bytes (lib/downloads.js; d is its entry).
async function getFile(url, { sha256 = '', sha512 = '', minutes = 15, d = null } = {}) {
  const res = await fetchAgain(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(minutes * 60000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  const buf = await readBody(res, d, { hashes: [...(sha256 ? ['sha256'] : []), ...(sha512 ? ['sha512'] : [])] });
  if (sha256 && buf.digests.sha256 !== sha256.toLowerCase()) throw new Error('the download didn’t match its checksum');
  if (sha512 && buf.digests.sha512 !== sha512.toLowerCase()) throw new Error('the download didn’t match its checksum');
  return buf;
}
// The latest GitHub release: { tag, asset: { name, url, sha256 } }.
async function latestGithub(t) {
  const rel = await getJson(`${apiBase('COMEDY_GITHUB_API', 'https://api.github.com')}/repos/${t.github.repo}/releases/latest`);
  const a = (rel.assets || []).find((x) => t.github.asset.test(x.name));
  if (!a) throw new Error(`its newest release (${rel.tag_name}) has no file for this PC`);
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
  const res = await fetchAgain(`${base}/latest.txt`, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`download.eclipse.org answered ${res.status}`);
  const name = (await res.text()).trim();
  if (!/^jdt-language-server-[\w.-]+\.tar\.gz$/.test(name)) throw new Error('download.eclipse.org names no jdtls build');
  return { tag: name.replace(/^jdt-language-server-|\.tar\.gz$/g, ''), asset: { name, url: `${base}/${name}`, sha256: '' } };
}
// The newest long-term Node.js release that REA runs on, from nodejs.org (COMEDY_NODE_DL for a test).
export async function latestNode() {
  const base = apiBase('COMEDY_NODE_DL', 'https://nodejs.org/dist');
  const rel = (await getJson(`${base}/index.json`)).find((r) => r.lts && nodeFitsRea(r.version));
  if (!rel) throw new Error('nodejs.org lists no release REA runs on');
  const name = `node-${rel.version}-${NODE_FILE}`;
  const sums = await fetchAgain(`${base}/${rel.version}/SHASUMS256.txt`, { headers: UA, signal: AbortSignal.timeout(30000) });
  const sha256 = sums.ok ? (await sums.text()).split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((c) => c[1] === name)?.[0] || '' : '';
  if (!/^[0-9a-f]{64}$/i.test(sha256)) throw new Error(`nodejs.org has no checksum for ${name}`);
  return { tag: rel.version.replace(/^v/, ''), asset: { name, url: `${base}/${rel.version}/${name}`, sha256 } };
}
// Go's newest stable release from go.dev (COMEDY_GO_DL for a test).
async function latestGo() {
  const base = apiBase('COMEDY_GO_DL', 'https://go.dev');
  const list = await getJson(`${base}/dl/?mode=json`);
  const rel = (Array.isArray(list) ? list : []).find((r) => r.stable);
  const f = rel?.files?.find((x) => x.os === GO_OS && x.arch === GO_ARCH && x.kind === 'archive');
  if (!f) throw new Error(`Go ${rel?.version || ''} has no file for this PC`.replace('  ', ' '));
  return { tag: String(rel.version).replace(/^go/, ''), asset: { name: f.filename, url: `${base}/dl/${f.filename}`, sha256: f.sha256 || '' } };
}
// The .NET csharp-ls's newest release is built for ("11.0" from its tools/net11.0 folder), or '' when NuGet does not say.
async function csharpLsDotnet() {
  try {
    const v = await latestBuilt({ dotnet: 'csharp-ls' });
    const reg = await getJson(`${apiBase('COMEDY_NUGET', 'https://api.nuget.org')}/v3/registration5-semver1/csharp-ls/${v}.json`);
    const cat = await getJson(reg.catalogEntry);
    return (cat.packageEntries || []).map((e) => /^tools\/net(\d+\.\d+)\//i.exec(e.fullName || '')?.[1]).find(Boolean) || '';
  } catch { return ''; }
}
// The .NET SDK from Microsoft's builds (COMEDY_DOTNET_DL for a test): the release csharp-ls is built for (an older SDK
// cannot run it), else the newest one still supported.
async function latestDotnet() {
  const idx = await getJson(`${apiBase('COMEDY_DOTNET_DL', 'https://builds.dotnet.microsoft.com')}/dotnet/release-metadata/releases-index.json`);
  const list = (idx['releases-index'] || []).filter((c) => !/preview|go-live/i.test(c['support-phase'] || ''));
  const wanted = await csharpLsDotnet();
  const ch = list.find((c) => wanted && c['channel-version'] === wanted)
    || list.filter((c) => c['support-phase'] === 'active').sort((a, b) => parseFloat(b['channel-version']) - parseFloat(a['channel-version']))[0];
  if (!ch) throw new Error('Microsoft lists no .NET release to download');
  const rel = await getJson(ch['releases.json']);
  const sdk = (rel.releases || []).find((r) => r.sdk?.files?.length)?.sdk;
  const want = WIN ? /\.zip$/i : /\.tar\.gz$/i;
  const f = sdk?.files?.find((x) => x.rid === DOTNET_RID && want.test(x.name));
  if (!f) throw new Error(`.NET SDK ${sdk?.version || ''} has no file for this PC`.replace('  ', ' '));
  return { tag: String(sdk.version), asset: { name: f.name, url: f.url, sha512: f.hash || '' } };
}
// Java (a JRE of the newest long-term release, at least 21) from Eclipse Temurin (COMEDY_ADOPTIUM for a test).
async function latestJava() {
  const base = apiBase('COMEDY_ADOPTIUM', 'https://api.adoptium.net');
  const info = await getJson(`${base}/v3/info/available_releases`);
  const lts = Math.max(21, Number(info.most_recent_lts) || 21);
  const list = await getJson(`${base}/v3/assets/latest/${lts}/hotspot?architecture=${JAVA_ARCH}&image_type=jre&os=${JAVA_OS}&vendor=eclipse`);
  const a = (Array.isArray(list) ? list : []).find((x) => x.binary?.package?.link);
  if (!a) throw new Error(`Java ${lts} has no file for this PC`);
  const p = a.binary.package;
  return { tag: String(a.release_name || a.version?.openjdk_version || lts).replace(/^jdk-?/, ''), asset: { name: p.name, url: p.link, sha256: p.checksum || '' } };
}
// The newest version of a tool built with Go (from the Go module proxy) or .NET (from NuGet).
async function latestBuilt(t) {
  if (t.go) return String((await getJson(`${apiBase('COMEDY_GOPROXY', 'https://proxy.golang.org')}/${t.go}/@latest`)).Version || '').replace(/^v/, '');
  const j = await getJson(`${apiBase('COMEDY_NUGET', 'https://api.nuget.org')}/v3-flatcontainer/${t.dotnet.toLowerCase()}/index.json`);
  return (j.versions || []).filter((v) => !v.includes('-')).pop() || '';
}
const latestRea = async () => String((await getJson(`${apiBase('COMEDY_NPM_REGISTRY', 'https://registry.npmjs.org')}/rea-agents/latest`)).version || '');
// The newest release of a downloaded tool.
const latestFor = (t) => (t.github ? latestGithub(t) : t.pypi ? latestPypi(t) : t.jdtls ? latestJdtls()
  : t.toolchain === 'node' ? latestNode() : t.toolchain === 'go' ? latestGo() : t.toolchain === 'dotnet' ? latestDotnet() : latestJava());

// A file named like the program, as deep as 5 folders, the one in a bin folder first. (Read without blocking: Go's
// folder alone has some 2,000 of them.)
async function findProgram(root, name, { launcher = false } = {}) {
  const want = WIN ? (launcher ? [`${name}.cmd`, `${name}.exe`] : [`${name}.exe`]) : [name];
  const hits = [];
  const walk = async (dir, depth) => {
    let list = [];
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 5 && e.name !== 'node_modules') await walk(full, depth + 1);
      else if (e.isFile() && want.some((w) => w.toLowerCase() === e.name.toLowerCase())) hits.push(full);
    }
  };
  await walk(root, 0);
  hits.sort((a, b) => (/[\\/]bin[\\/][^\\/]+$/i.test(b) - /[\\/]bin[\\/][^\\/]+$/i.test(a)) || a.length - b.length);
  return hits[0] || '';
}

// Unpacks a download into a new version folder and points tool.json at the program. The old version folder is removed
// when it can be (a running program keeps its folder until it stops; it goes on the next install).
async function placeDownload(t, latest, buf) {
  const dir = toolDir(t.id);
  const ver = `v-${String(latest.tag).replace(/[^\w.-]+/g, '_')}-${Date.now().toString(36)}`;
  const into = path.join(dir, ver);
  await fsp.mkdir(into, { recursive: true });
  const name = latest.asset.name;
  let bin = '';
  // Unpacked without blocking (lib/plugins.js): this runs in the desktop app's main process, 4 s after it opens.
  if (/\.(zip|whl)$/i.test(name)) await unzipToAsync(buf, into);
  else if (/\.(tar\.gz|tgz)$/i.test(name)) await untgzToAsync(buf, into);
  else if (/\.gz$/i.test(name)) { bin = path.join(into, exe(t.github?.bin || t.id)); await fsp.writeFile(bin, await gunzipAsync(buf)); }
  else throw new Error(`unknown file type: ${name}`);
  if (t.jdtls) {
    const plugins = path.join(into, 'plugins');
    const jar = (fs.existsSync(plugins) ? fs.readdirSync(plugins) : []).find((f) => /^org\.eclipse\.equinox\.launcher_.*\.jar$/.test(f));
    if (!jar) throw new Error('the jdtls build has no launcher');
    bin = path.join(plugins, jar);
  }
  if (t.toolchain === 'dotnet' && fs.existsSync(path.join(into, exe('dotnet')))) bin = path.join(into, exe('dotnet')); // at the top
  if (!bin) bin = await findProgram(into, t.github?.bin || t.pypi?.bin || t.bin || t.id, { launcher: !!t.github?.launcher });
  if (!bin) throw new Error(`${name} has no ${t.name} program in it`);
  if (!WIN && !t.jdtls) {
    try { fs.chmodSync(bin, 0o755); } catch { /* best effort */ }
    // CodeGraph's launcher runs the node next to it.
    for (const f of [path.join(into, 'node'), path.join(path.dirname(bin), '..', 'node')]) { try { if (fs.statSync(f).isFile()) fs.chmodSync(f, 0o755); } catch { /* best effort */ } }
    // npm and npx are links in Node's own package, and links are not unpacked: two small launchers in their place.
    if (t.toolchain === 'node') for (const name of ['npm', 'npx']) {
      fs.writeFileSync(path.join(path.dirname(bin), name), `#!/bin/sh\nhere=$(cd "$(dirname "$0")" && pwd)\nexec "$here/node" "$here/../lib/node_modules/npm/bin/${name}-cli.js" "$@"\n`, { mode: 0o755 });
    }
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

// npm packages into <data>/lsp, all in one go; when that fails, one at a time so the others still come. label: the
// tools' names for the download bar.
function npmInstall(pkgs, { latest = false, label = '' } = {}) {
  return withDownload({ name: label || pkgs.join(', '), kind: 'code-tools', from: 'npm', step: latest ? 'update' : 'install' }, async (d) => {
    const r = await npmInstallNow(pkgs, { latest });
    if (!Object.values(r).some((x) => x.ok)) d.fail(lastLine(Object.values(r)[0]?.output) || 'npm didn’t finish');
    return r;
  });
}
async function npmInstallNow(pkgs, { latest = false } = {}) {
  const dir = npmToolsDir();
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'comedy-lsp', private: true }, null, 2));
  const npm = npmCommand();
  const env = npmEnv();
  const once = (list) => new Promise((resolve) => {
    // One command line (the names come from the list above): npm is a .cmd on Windows, which needs the shell.
    const names = list.map((p) => (latest ? `${p}@latest` : p)).join(' ');
    const child = spawn(`"${String(npm).replace(/"/g, '')}" install --no-audit --no-fund --loglevel error ${names}`, { cwd: dir, env, windowsHide: true, shell: true });
    let out = '';
    // A stuck npm (a network that never answers) gives up after 15 minutes, so the next start tries again.
    const timer = setTimeout(() => {
      out += '\nnpm didn’t finish within 15 minutes';
      // shell: the npm under cmd.exe goes too
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      else try { child.kill(); } catch { /* gone */ }
    }, 15 * 60000);
    asText(child);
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

// One tool from GitHub, PyPI, Eclipse, go.dev, Microsoft or Temurin, or built with Go or .NET. Returns the version now installed.
async function installOne(t, { latest: known } = {}) {
  if (t.github || t.pypi || t.jdtls || t.toolchain) {
    const latest = known || await latestFor(t);
    return withDownload({ name: `${t.name} ${latest.tag}`, kind: 'code-tools', from: latest.asset.url }, async (d) => {
      // Go, the .NET SDK and Java are large (the SDK is about 300 MB): more time for a slow line.
      const buf = await getFile(latest.asset.url, { sha256: latest.asset.sha256, sha512: latest.asset.sha512, minutes: t.toolchain ? 45 : 15, d });
      d.step('unpack');
      return placeDownload(t, latest, buf);
    });
  }
  if (t.rea) return withDownload({ name: t.name, kind: 'code-tools', from: 'npm', step: 'install' }, () => installRea());
  // gopls and csharp-ls are built: their sources and packages download as they build.
  if (t.go || t.dotnet) return withDownload({ name: t.name, kind: 'code-tools', from: t.go ? 'go install' : 'dotnet tool', step: 'build' }, () => buildOne(t));
  throw new Error('nothing to install');
}
// The environment npm runs in: our Node.js first when the PC has none (npm's own scripts start "node").
function npmEnv() {
  const node = systemNode();
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  return isOurs(node) ? { ...process.env, [key]: `${path.dirname(node)}${path.delimiter}${process.env[key] || ''}` } : process.env;
}
// REA into a folder of its own (COMEDY_REA_PACKAGE for a test). The new version is put next to the old one and takes
// its place only when it is complete, so a download that breaks off leaves the working copy alone.
// It installs without asking (like the other code tools, settings.codeToolsAuto), so no package's install script runs
// but frida's, named here: it fetches the native part REA's Frida tools need. A dependency that brings a script of its
// own later doesn't get to run it.
const REA_SCRIPTS = ['frida'];
export async function installRea() {
  const dir = toolDir('rea');
  const next = `${dir}.new`;
  await fsp.rm(next, { recursive: true, force: true, maxRetries: 3 });
  await fsp.mkdir(next, { recursive: true });
  fs.writeFileSync(path.join(next, 'package.json'), JSON.stringify({ name: 'comedy-rea', private: true }, null, 2));
  try {
    const r = await runLong(npmCommand(), ['install', '--no-audit', '--no-fund', '--loglevel', 'error', '--ignore-scripts', process.env.COMEDY_REA_PACKAGE || 'rea-agents@latest'], { cwd: next, env: npmEnv(), timeout: 30 * 60000 });
    const pkg = path.join(next, 'node_modules', 'rea-agents');
    let pj = null; try { pj = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8')); } catch { /* not there */ }
    const script = path.join('node_modules', 'rea-agents', pj?.bin?.rea || 'scripts/rea.mjs');
    if (!r.ok || !pj || !fs.existsSync(path.join(next, script))) throw new Error(lastLine(r.output) || 'npm didn’t finish');
    const scripted = REA_SCRIPTS.filter((n) => fs.existsSync(path.join(pkg, 'node_modules', n)) || fs.existsSync(path.join(next, 'node_modules', n)));
    if (scripted.length) {
      const b = await runLong(npmCommand(), ['rebuild', ...scripted, '--loglevel', 'error'], { cwd: next, env: npmEnv(), timeout: 15 * 60000 });
      if (!b.ok) throw new Error(lastLine(b.output) || `${scripted.join(', ')} couldn’t be set up`);
    }
    fs.writeFileSync(path.join(next, 'tool.json'), JSON.stringify({ version: pj.version, bin: script, from: 'npm rea-agents', at: Date.now() }, null, 2));
    stopRea(); // a running copy holds its files
    const prev = `${dir}.old-${Date.now().toString(36)}`;
    let backedUp = false;
    if (fs.existsSync(dir)) {
      await fsp.rename(dir, prev);
      backedUp = true;
    }
    try {
      await fsp.rename(next, dir);
    } catch (err) {
      if (backedUp && !fs.existsSync(dir)) await fsp.rename(prev, dir).catch(() => {});
      throw err;
    }
    if (backedUp) await fsp.rm(prev, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }).catch(() => {});
    return pj.version;
  } finally { await fsp.rm(next, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
}
async function buildOne(t) {
  if (t.go) {
    const go = findGo();
    if (!go) throw new Error('it needs Go');
    const dir = toolDir(t.id);
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    // With our Go, what the build downloads and keeps stays in the data folder and is removed afterwards.
    const ours = isOurs(go);
    const work = path.join(toolsRoot(), 'go-build');
    const env = { ...process.env, GOBIN: bin, GOFLAGS: '-mod=mod',
      ...(ours ? { ...toolchainEnv('go'), GOPATH: path.join(work, 'path'), GOMODCACHE: path.join(work, 'mod'), GOCACHE: path.join(work, 'cache'), GOFLAGS: '-mod=mod -modcacherw', GOTOOLCHAIN: 'local', CGO_ENABLED: '0' } : {}) };
    try {
      const r = await runLong(go, ['install', `${t.go}@latest`], { env });
      if (!r.ok) throw new Error(lastLine(r.output) || 'go install didn’t finish');
    } finally {
      if (ours) {
        await runLong(go, ['clean', '-modcache'], { env, timeout: 120000 }); // its files are read-only
        await fsp.rm(work, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); // thousands of files: never rmSync here (the next build cleans up)
      }
    }
    const prog = path.join(bin, exe('gopls'));
    const version = /\bv\d+\.\d+\.\d+\S*/.exec(run(prog, ['version']).out)?.[0]?.replace(/^v/, '') || '';
    fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version, bin: path.relative(dir, prog), from: `go install ${t.go}@latest`, at: Date.now() }, null, 2));
    return version;
  }
  if (t.dotnet) {
    let dotnet = sdkDotnet();
    // csharp-ls's newest release is built for a newer .NET than every SDK of yours: ours comes first (yours stays).
    if (dotnet && !isOurs(dotnet) && canGet('dotnet')) {
      const wanted = parseFloat(await csharpLsDotnet()) || 0;
      if (wanted && !userSdkMajors().some((m) => m >= Math.floor(wanted))) {
        const version = await installOne(byId.get('dotnet'));
        remember('dotnet', { ok: true, error: '', version });
        forgetAll();
        dotnet = sdkDotnet();
      }
    }
    if (!dotnet) throw new Error('it needs the .NET SDK');
    const dir = toolDir(t.id);
    const bin = path.join(dir, 'bin');
    const has = fs.existsSync(path.join(bin, exe(t.dotnet)));
    fs.mkdirSync(bin, { recursive: true });
    // With our SDK, its home and package downloads stay in the data folder (the downloads are removed afterwards),
    // and its first run neither adds to your PATH nor makes a certificate (lib/toolhome.js toolchainEnv).
    const ours = isOurs(dotnet);
    const work = path.join(toolsRoot(), 'dotnet-build');
    const env = { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1',
      ...(ours ? { ...toolchainEnv('dotnet'), NUGET_PACKAGES: path.join(work, 'nuget') } : {}) };
    let version = '';
    try {
      const r = await runLong(dotnet, ['tool', has ? 'update' : 'install', t.dotnet, '--tool-path', bin], { env });
      if (!r.ok) throw new Error(lastLine(r.output) || 'dotnet tool didn’t finish');
      version = new RegExp(`${esc(t.dotnet)}\\s+(\\d[\\w.-]*)`, 'i').exec(run(dotnet, ['tool', 'list', '--tool-path', bin], { env }).out)?.[1] || '';
    } finally {
      if (ours) await fsp.rm(work, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); // NuGet's thousands of files (the next install cleans up)
    }
    fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version, bin: path.relative(dir, path.join(bin, exe(t.dotnet))), from: `dotnet tool ${t.dotnet}`, at: Date.now() }, null, 2));
    return version;
  }
  throw new Error('nothing to install');
}

// ---------------------------------------------------------------- install what is missing
// Installs every missing tool (or only the ones named), one after another, and reports
// [{ id, name, ok, version, error, skipped }]. auto: a start-up run, which skips tools that failed in the last 6 hours.
// skip: ids left for later (the setup leaves REA to the app, which installs it by itself at its first start).
export function ensureCodeTools(dataDir, { auto = false, only = null, settingsLsp = null, skip = [] } = {}) {
  init(dataDir);
  if (jobRun) return jobRun;
  const st = codeToolsStatus(dataDir, { settingsLsp });
  // A server named on its own brings what it runs on (Go, the .NET SDK, Java) when that is missing too.
  const named = only && [...only, ...only.map((id) => byId.get(id)?.runsOn).filter(Boolean), ...CODE_TOOLS.filter((t) => t.toolchain && t.for?.some((id) => only.includes(id))).map((t) => t.id)];
  const want = st.tools.filter((x) => (x.state === 'missing' || x.state === 'failed' || (x.state === 'optional' && named?.includes(x.id))) && (!named || named.includes(x.id)) && !skip.includes(x.id));
  const last = readState().tools || {};
  // What they run on first, so the servers after them can be built and started.
  // REA before those: it only needs Node.js, and Go, the .NET SDK and Java are the big ones (a slow line had it waiting
  // for more than a gigabyte of them).
  const rank = (id) => (byId.get(id).rea ? 2 : byId.get(id).toolchain ? 1 : 0);
  const todo = want.filter((x) => !auto || !(last[x.id]?.ok === false && Date.now() - Number(last[x.id].at || 0) < RETRY_MS))
    .sort((a, b) => rank(b.id) - rank(a.id));
  if (!todo.length) return Promise.resolve({ ok: true, results: [], nothing: true });
  job = { running: true, busy: [], queue: todo.map((x) => x.id), startedAt: Date.now(), finishedAt: 0, results: [] };
  const take = (ids) => { job.busy = ids; job.queue = job.queue.filter((id) => !ids.includes(id)); };
  jobRun = (async () => {
    const results = [];
    const npmOnes = todo.map((x) => byId.get(x.id)).filter((t) => t.npm);
    // Node.js before everything npm installs. (With an older Node.js of yours, the npm tools use that one.)
    const node = todo.find((x) => x.id === 'node') && byId.get('node');
    if (node) {
      take(['node']);
      try {
        const version = await installOne(node);
        forgetAll();
        remember('node', { ok: true, error: '', version });
        results.push({ id: 'node', name: node.name, ok: true, version });
      } catch (e) {
        const error = String(e?.message || e).slice(0, 300);
        remember('node', { ok: false, error });
        results.push({ id: 'node', name: node.name, ok: false, error });
      }
    }
    if (npmOnes.length) {
      take(npmOnes.map((t) => t.id));
      const r = await npmInstall(npmOnes.map((t) => t.npm), { label: npmOnes.map((t) => t.name).join(", ") });
      forgetAll();
      for (const t of npmOnes) {
        const now = locate(t);
        const ok = now.found;
        const error = ok ? '' : r[t.npm]?.ok ? 'it was downloaded but not found' : lastLine(r[t.npm]?.output) || 'the download didn’t finish';
        remember(t.id, { ok, error, version: now.version || '' });
        results.push({ id: t.id, name: t.name, ok, version: now.version || '', error });
      }
    }
    for (const x of todo) {
      const t = byId.get(x.id);
      if (t.npm || t.id === 'node') continue;
      take([t.id]);
      // Its Go, .NET SDK or Java did not come: nothing to build it with or run it on.
      if (t.runsOn && !toolchainHere(t.runsOn)) {
        const error = `it needs ${t.runsOn === 'java' ? 'Java 21' : byId.get(t.runsOn).name}, which couldn’t be installed`;
        remember(t.id, { ok: false, error });
        results.push({ id: t.id, name: t.name, ok: false, error });
        continue;
      }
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
    if (loc.where === 'built in') out.push({ id: t.id, name: t.name, how: t.npm ? 'npm' : t.rea ? 'rea' : 'download' });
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
      const r = await npmInstall(npmOnes.map((t) => t.npm), { latest: true, label: npmOnes.map((t) => t.name).join(", ") });
      for (const t of npmOnes) {
        const version = ownNpmVersion(t.npm);
        const ok = !!r[t.npm]?.ok && !!version;
        results.push({ id: t.id, name: t.name, ok, from: before[t.id], version, upToDate: ok && version === before[t.id], error: ok ? '' : lastLine(r[t.npm]?.output) || 'the download didn’t finish' });
      }
    }
    // Go, the .NET SDK and Java first: gopls and csharp-ls are then built with the new one.
    for (const p of plan.filter((x) => x.how !== 'npm').sort((a, b) => !!byId.get(b.id).toolchain - !!byId.get(a.id).toolchain)) {
      const t = byId.get(p.id);
      job.busy = [t.id];
      const from = locate(t).version || '';
      try {
        if (p.how === 'download') {
          if (t.go || t.dotnet) {
            // Built only when there is a newer one (building downloads its source).
            const newest = await latestBuilt(t).catch(() => '');
            if (newest && newest === from) { results.push({ id: t.id, name: t.name, ok: true, from, version: from, upToDate: true }); continue; }
            const version = await installOne(t);
            results.push({ id: t.id, name: t.name, ok: true, from, version, upToDate: version === from });
            continue;
          }
          const latest = await latestFor(t);
          if (latest.tag === ownTool(t.id)?.version) { results.push({ id: t.id, name: t.name, ok: true, from, version: from, upToDate: true }); continue; }
          const version = await installOne(t, { latest });
          results.push({ id: t.id, name: t.name, ok: true, from, version, upToDate: false });
        } else if (p.how === 'rea') {
          const newest = await latestRea().catch(() => '');
          if (newest && newest === from) { results.push({ id: t.id, name: t.name, ok: true, from, version: from, upToDate: true }); continue; }
          const version = await installOne(t);
          results.push({ id: t.id, name: t.name, ok: true, from, version, upToDate: version === from });
        } else if (p.how === 'codegraph upgrade') {
          const r = await withDownload({ name: t.name, kind: 'code-tools', from: 'codegraph upgrade', step: 'update' }, async (d) => { const x = await runLong(findCodegraph(), ['upgrade'], { timeout: 10 * 60000 }); if (!x.ok) d.fail(lastLine(x.output) || 'codegraph upgrade didn’t finish'); return x; });
          forgetAll();
          const version = locate(t).version || '';
          results.push({ id: t.id, name: t.name, ok: r.ok, from, version, upToDate: r.ok && version === from, error: r.ok ? '' : lastLine(r.output) || 'codegraph upgrade didn’t finish' });
        } else if (p.how === 'winget') {
          const r = await withDownload({ name: t.name, kind: 'code-tools', from: 'winget', step: 'update' }, () => runLong(wingetCmd(), ['upgrade', '--id', 'rtk-ai.rtk', '--exact', '--silent', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'], { timeout: 10 * 60000 }));
          forgetAll();
          const version = locate(t).version || '';
          const none = r.code === WINGET_NO_UPGRADE || r.code === (WINGET_NO_UPGRADE >>> 0) || /no (available )?upgrade|no newer|No applicable/i.test(r.output);
          const ok = r.ok || none;
          results.push({ id: t.id, name: t.name, ok, from, version, upToDate: none || (ok && version === from), error: ok ? '' : lastLine(r.output) || 'winget didn’t finish' });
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
