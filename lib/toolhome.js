// Where Comedy Harness keeps its own copies of the code-intelligence programs (lib/codetools.js installs them):
//   <data>/tools/<id>/tool.json   { version, bin, ... }: bin is the program, relative to <data>/tools/<id>
//   <data>/lsp/node_modules        the npm ones (TypeScript, pyright, the HTML/CSS/JSON servers, Prettier, Biome, oxfmt)
//   <data>/tools/go|dotnet|java    Go, the .NET SDK and Java, only when a server needs one and the PC has none
//   <data>/tools/go-cache, dotnet-home, dotnet-cache, jdtls-data   what those keep while they run
//   <data>/tools/node              Node.js (with npm and npx), only when the PC has none that is new enough for REA
//   <data>/tools/rea               REA (the rea-agents npm package), when the PC has none
// The finders (lib/lsp.js, lib/formatter.js, lib/codegraph.js, lib/rtk.js) look here after the user's own installs.
// No imports from the app, so every finder can use it without an import cycle.
import fs from 'node:fs';
import path from 'node:path';

let home = '';
export function setToolsHome(dataDir) { home = dataDir ? path.resolve(dataDir) : ''; cache.clear(); }
export const toolsHome = () => home;
export const toolsRoot = () => (home ? path.join(home, 'tools') : '');
export const toolDir = (id) => (home ? path.join(home, 'tools', id) : '');
export const npmToolsDir = () => (home ? path.join(home, 'lsp') : '');

// Is this file inside the data folder (one of ours)?
export function isOurs(file) {
  if (!home || !file) return false;
  const rel = path.relative(home, path.resolve(String(file)));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// Our copy of a tool: { version, bin (absolute), dir, ... } or null. tool.json is read again only when it changes.
const cache = new Map();
export function ownTool(id) {
  const dir = toolDir(id);
  if (!dir) return null;
  const f = path.join(dir, 'tool.json');
  let st;
  try { st = fs.statSync(f); } catch { cache.delete(id); return null; }
  const c = cache.get(id);
  if (c && c.file === f && c.mtime === st.mtimeMs) return c.info;
  let info = null;
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    const bin = path.resolve(dir, String(j.bin || ''));
    if (j.bin && bin.startsWith(dir + path.sep) && fs.statSync(bin).isFile()) info = { ...j, bin, dir: path.dirname(bin) };
  } catch { /* half-written or removed: not installed */ }
  cache.set(id, { file: f, mtime: st.mtimeMs, info });
  return info;
}
export const ownBin = (id) => ownTool(id)?.bin || '';

// Our Go, .NET SDK and Java (<data>/tools/go|dotnet|java), downloaded for the servers that run on them.
// gofmt comes in the same folder as our go.
export function ownGofmt() {
  const go = ownBin('go');
  const f = go ? path.join(path.dirname(go), process.platform === 'win32' ? 'gofmt.exe' : 'gofmt') : '';
  try { return f && fs.statSync(f).isFile() ? f : ''; } catch { return ''; }
}
// What a program that runs on our Go or .NET needs in its environment, or null when we have no copy. What they keep
// stays in <data>/tools, and nothing changes your PATH, certificate store or home folder:
//   go      our go at the end of PATH (gopls runs `go`; yours, when you have one, comes first). When this PC has no
//           Go of its own, the module and build caches and gopls's cache are in <data>/tools/go-cache (with your
//           Go, gopls shares yours). Go's usage counters stay where every Go keeps them: on this PC, never sent.
//   dotnet  DOTNET_ROOT and our dotnet first on PATH (csharp-ls and dotnet format find the SDK there). Its first-run
//           files are in <data>/tools/dotnet-home, without the first-run extras (adding ~/.dotnet/tools to your PATH,
//           making an HTTPS development certificate). With no SDK of yours, NuGet's caches are in <data>/tools/dotnet-cache.
export function toolchainEnv(id, base = process.env) {
  const bin = ownBin(id);
  if (!bin) return null;
  const dir = path.dirname(bin);
  const key = Object.keys(base).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const now = base[key] || '';
  const root = toolsRoot();
  if (id === 'go') {
    const env = { [key]: now ? `${now}${path.delimiter}${dir}` : dir };
    if (yoursToo('go', now)) return env;
    const c = path.join(root, 'go-cache');
    return { ...env, GOPATH: path.join(c, 'path'), GOMODCACHE: path.join(c, 'mod'), GOCACHE: path.join(c, 'build'), GOPLSCACHE: path.join(c, 'gopls'), ...(base.GOFLAGS ? {} : { GOFLAGS: '-modcacherw' }) };
  }
  const env = { [key]: now ? `${dir}${path.delimiter}${now}` : dir, DOTNET_ROOT: dir, DOTNET_MULTILEVEL_LOOKUP: '0',
    DOTNET_CLI_HOME: path.join(root, 'dotnet-home'), DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: '0', DOTNET_GENERATE_ASPNET_CERTIFICATE: 'false',
    DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' };
  if (yoursToo('dotnet', now)) return env;
  const c = path.join(root, 'dotnet-cache');
  return { ...env, NUGET_PACKAGES: path.join(c, 'packages'), NUGET_HTTP_CACHE_PATH: path.join(c, 'http'), NUGET_PLUGINS_CACHE_PATH: path.join(c, 'plugins') };
}
// Does this PC have a Go or a .NET SDK of its own (on PATH, or in its usual Windows folder)? A .NET runtime alone
// (no sdk folder next to it) does not count.
export const programFiles = (...p) => path.join(process.env.ProgramFiles || 'C:\\Program Files', ...p); // (Windows can be on another drive)
function yoursToo(id, pathValue) {
  const exe = process.platform === 'win32' ? `${id}.exe` : id;
  const dirs = String(pathValue || '').split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  if (process.platform === 'win32') dirs.push(id === 'go' ? programFiles('Go', 'bin') : programFiles('dotnet'));
  return dirs.some((d) => {
    if (isOurs(d)) return false;
    let real;
    try { real = fs.realpathSync(path.join(d, exe)); if (!fs.statSync(real).isFile()) return false; } catch { return false; }
    if (id !== 'dotnet') return true;
    try { return fs.readdirSync(path.join(path.dirname(real), 'sdk')).some((v) => /^\d+\.\d+\.\d+/.test(v)); } catch { return false; }
  });
}

// Which Node.js versions REA runs on (its package.json says '^22.23.4 || ^24.22.1 || >=26.12.1').
export function nodeFitsRea(version) {
  const v = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version || '').trim());
  if (!v) return false;
  const [maj, min, pat] = v.slice(1).map(Number);
  const from = (m, p) => min > m || (min === m && pat >= p);
  return (maj === 22 && from(23, 4)) || (maj === 24 && from(22, 1)) || (maj === 26 && from(12, 1)) || maj > 26;
}
// On a PC without Node.js, ours goes at the end of this process's PATH, so whatever Comedy Harness starts finds node,
// npm and npx: MCP servers ("npx -y …"), the AI's commands, hooks. A Node.js of yours always comes first, and
// nothing outside this process changes. Returns the folder that was added ('' when there was nothing to do).
export function offerOwnNode(env = process.env) {
  const bin = ownBin('node');
  if (!bin) return '';
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const dirs = String(env[key] || '').split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  const name = process.platform === 'win32' ? 'node.exe' : 'node';
  const has = dirs.some((d) => { if (isOurs(d)) return false; try { return fs.statSync(path.join(d, name)).isFile(); } catch { return false; } });
  const dir = path.dirname(bin);
  const kept = dirs.filter((d) => !(isOurs(d) && /[\\/]tools[\\/]node[\\/]/i.test(d))); // an older copy of ours
  if (has || (dirs.at(-1) === dir && kept.length === dirs.length - 1)) return '';
  env[key] = [...kept, dir].join(path.delimiter);
  return dir;
}

// An npm tool's command in <data>/lsp/node_modules/.bin (a .cmd launcher on Windows).
export function ownNpmBin(name) {
  const d = npmToolsDir();
  if (!d) return '';
  for (const ext of process.platform === 'win32' ? ['.cmd', '.exe', ''] : ['']) {
    const f = path.join(d, 'node_modules', '.bin', `${name}${ext}`);
    try { if (fs.statSync(f).isFile()) return f; } catch { /* next */ }
  }
  return '';
}
// The version of an npm package in <data>/lsp/node_modules, or ''.
export function ownNpmVersion(pkg) {
  const d = npmToolsDir();
  if (!d) return '';
  try { return String(JSON.parse(fs.readFileSync(path.join(d, 'node_modules', ...pkg.split('/'), 'package.json'), 'utf8')).version || ''); } catch { return ''; }
}
