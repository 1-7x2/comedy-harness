// Where Comedy Harness keeps its own copies of the code-intelligence programs (lib/codetools.js installs them):
//   <data>/tools/<id>/tool.json   { version, bin, ... }: bin is the program, relative to <data>/tools/<id>
//   <data>/lsp/node_modules        the npm ones (TypeScript, pyright, the HTML/CSS/JSON servers, Prettier, Biome, oxfmt)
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
