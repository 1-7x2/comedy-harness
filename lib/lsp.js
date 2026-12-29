// Code intelligence through language servers (the Language Server Protocol): diagnostics, definitions, references,
// hover, symbols and a rename preview, for the lsp tool, plus automatic post-edit diagnostics when a server is ready.
// Extensible registry, looked up in this order:
//   - Custom entries from Settings (`lspServers`) and `<project>/.comedy/lsp.json`
//   - The npm ones in DATA/lsp (Comedy Harness's own) and global npm: TypeScript, pyright, vscode-langservers-extracted
//   - The user's own servers on PATH: typescript-language-server / vtsls, basedpyright / pyright, rust-analyzer, gopls,
//     clangd, csharp-ls / omnisharp, jdtls, vscode-html / css / json language servers
//   - Comedy Harness's own copies of rust-analyzer, clangd, gopls, csharp-ls and jdtls (lib/codetools.js installs them
//     when the PC has none; lib/toolhome.js says where they are)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ownTool, ownBin, toolsRoot, toolchainEnv } from './toolhome.js';
import { ask } from './ask.js';
import { asText } from './cmdoutput.js';

export const LSP_PACKAGES = ['typescript', 'pyright', 'vscode-langservers-extracted'];

export const BUILTIN_LSP_SERVERS = {
  ts: {
    id: 'ts',
    label: 'TypeScript / JavaScript',
    extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'],
    aliases: ['ts', 'js', 'typescript', 'javascript'],
    npmPkg: { pkg: 'typescript-language-server', bin: 'typescript-language-server', args: ['--stdio'], needsTs: true },
    pathBins: [
      { bin: 'typescript-language-server', args: ['--stdio'] },
      { bin: 'vtsls', args: ['--stdio'] },
    ],
    languageId: (f) => (/\.tsx$/i.test(f) ? 'typescriptreact' : /\.jsx$/i.test(f) ? 'javascriptreact' : /\.[cm]?ts$/i.test(f) ? 'typescript' : 'javascript'),
  },
  py: {
    id: 'py',
    label: 'Python',
    extensions: ['.py', '.pyi'],
    aliases: ['py', 'python', 'pyright', 'basedpyright'],
    npmPkg: { pkg: 'pyright', bin: 'pyright-langserver', args: ['--stdio'] },
    pathBins: [
      { bin: 'basedpyright-langserver', args: ['--stdio'] },
      { bin: 'pyright-langserver', args: ['--stdio'] },
    ],
    languageId: () => 'python',
  },
  rust: {
    id: 'rust',
    label: 'Rust',
    extensions: ['.rs'],
    aliases: ['rust', 'rs', 'rust-analyzer'],
    pathBins: [{ bin: 'rust-analyzer', args: [] }],
    own: 'rust-analyzer',
    languageId: () => 'rust',
  },
  go: {
    id: 'go',
    label: 'Go',
    extensions: ['.go'],
    aliases: ['go', 'golang', 'gopls'],
    pathBins: [{ bin: 'gopls', args: [] }],
    own: 'gopls',
    languageId: () => 'go',
  },
  cpp: {
    id: 'cpp',
    label: 'C / C++',
    extensions: ['.c', '.h', '.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx'],
    aliases: ['cpp', 'c', 'c++', 'cc', 'cxx', 'clangd'],
    pathBins: [{ bin: 'clangd', args: [] }],
    own: 'clangd',
    languageId: (f) => (/\.c$/i.test(f) ? 'c' : 'cpp'),
  },
  csharp: {
    id: 'csharp',
    label: 'C#',
    extensions: ['.cs'],
    aliases: ['csharp', 'cs', 'c#', 'dotnet', 'csharp-ls', 'omnisharp'],
    pathBins: [
      { bin: 'csharp-ls', args: [] },
      { bin: 'omnisharp', args: ['-lsp'] },
      { bin: 'OmniSharp', args: ['-lsp'] },
    ],
    own: 'csharp-ls',
    languageId: () => 'csharp',
  },
  java: {
    id: 'java',
    label: 'Java',
    extensions: ['.java'],
    aliases: ['java', 'jdtls'],
    pathBins: [{ bin: 'jdtls', args: [] }],
    own: 'jdtls',
    languageId: () => 'java',
  },
  html: {
    id: 'html',
    label: 'HTML',
    extensions: ['.html', '.htm'],
    aliases: ['html'],
    npmPkg: { pkg: 'vscode-langservers-extracted', bin: 'vscode-html-language-server', args: ['--stdio'] },
    pathBins: [{ bin: 'vscode-html-language-server', args: ['--stdio'] }],
    languageId: () => 'html',
  },
  css: {
    id: 'css',
    label: 'CSS / SCSS / LESS',
    extensions: ['.css', '.scss', '.less'],
    aliases: ['css', 'scss', 'less'],
    npmPkg: { pkg: 'vscode-langservers-extracted', bin: 'vscode-css-language-server', args: ['--stdio'] },
    pathBins: [{ bin: 'vscode-css-language-server', args: ['--stdio'] }],
    languageId: (f) => (/\.scss$/i.test(f) ? 'scss' : /\.less$/i.test(f) ? 'less' : 'css'),
  },
  json: {
    id: 'json',
    label: 'JSON',
    extensions: ['.json', '.jsonc'],
    aliases: ['json', 'jsonc'],
    npmPkg: { pkg: 'vscode-langservers-extracted', bin: 'vscode-json-language-server', args: ['--stdio'] },
    pathBins: [{ bin: 'vscode-json-language-server', args: ['--stdio'] }],
    languageId: (f) => (/\.jsonc$/i.test(f) ? 'jsonc' : 'json'),
  },
};

// Fast pure-Node PATH lookup (avoids spawning where/which per server). Cached briefly by PATH value.
let pathCacheKey = '';
let pathCache = new Map();
export function clearLspCache() {
  pathCacheKey = '';
  pathCache.clear();
  proxyOk.clear();
  javaMajors.clear();
  globalRoot = undefined;
  projectConfigCache.clear();
}
export function findOnPath(bin, envPath = process.env.PATH || process.env.Path || '') {
  const name = String(bin || '').trim();
  if (!name) return '';
  if (path.isAbsolute(name) || /[\\/]/.test(name)) {
    try { return fs.statSync(name).isFile() ? path.resolve(name) : ''; } catch { return ''; }
  }
  const key = String(envPath || '');
  if (key !== pathCacheKey) { pathCacheKey = key; pathCache = new Map(); }
  const ck = process.platform === 'win32' ? name.toLowerCase() : name;
  if (pathCache.has(ck)) return pathCache.get(ck);
  const dirs = key.split(path.delimiter).map((d) => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const exts = process.platform === 'win32'
    ? (path.extname(name) ? [''] : (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean).map((e) => e.toLowerCase()))
    : [''];
  let found = '';
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, ext ? `${name}${ext}` : name);
      try {
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        if (process.platform !== 'win32') { try { fs.accessSync(full, fs.constants.X_OK); } catch { continue; } }
        found = full;
        break;
      } catch { /* next */ }
    }
    if (found) break;
  }
  pathCache.set(ck, found);
  return found;
}

// Project-level custom LSP config: <project>/.comedy/lsp.json, cached by mtime.
const projectConfigCache = new Map();
export function loadProjectLspConfig(workspace) {
  if (!workspace || typeof workspace !== 'string') return null;
  const file = path.join(path.resolve(workspace), '.comedy', 'lsp.json');
  let st;
  try { st = fs.statSync(file); } catch { projectConfigCache.delete(file); return null; }
  const hit = projectConfigCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.value;
  let value = null;
  try { value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { value = null; }
  projectConfigCache.set(file, { mtime: st.mtimeMs, value });
  return value;
}

function normExtList(exts) {
  if (!Array.isArray(exts)) return [];
  return [...new Set(exts.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean).map((e) => (e.startsWith('.') ? e : `.${e}`)))];
}

function normalizeCustomEntries(raw, source) {
  if (!raw || typeof raw !== 'object') return [];
  const entries = [];
  const obj = !Array.isArray(raw) && raw.servers && typeof raw.servers === 'object' ? raw.servers : raw;
  const pairs = Array.isArray(obj)
    ? obj.filter((x) => x && typeof x === 'object' && x.id).map((x) => [String(x.id).trim(), x])
    : Object.entries(obj);
  for (const [rawId, spec] of pairs) {
    const id = String(rawId || '').trim().toLowerCase();
    if (!id) continue;
    if (spec === false || spec?.disabled === true || spec?.enabled === false) {
      entries.push({ id, disabled: true, source });
      continue;
    }
    if (!spec || typeof spec !== 'object') continue;
    const command = typeof spec.command === 'string' ? spec.command.trim() : '';
    const args = Array.isArray(spec.args) ? spec.args.map(String) : [];
    const extensions = normExtList(spec.extensions || spec.exts || []);
    const langIdSpec = spec.languageId ?? spec.language_id;
    const languageId = typeof langIdSpec === 'function' ? langIdSpec
      : typeof langIdSpec === 'string' && langIdSpec.trim() ? () => langIdSpec.trim()
        : langIdSpec && typeof langIdSpec === 'object' ? (f) => langIdSpec[path.extname(f).toLowerCase()] || id
          : null;
    const init = (spec.initializationOptions && typeof spec.initializationOptions === 'object')
      ? spec.initializationOptions
      : (spec.init && typeof spec.init === 'object') ? spec.init : {};
    const env = spec.env && typeof spec.env === 'object' ? Object.fromEntries(Object.entries(spec.env).map(([k, v]) => [String(k), String(v)])) : undefined;
    entries.push({
      id,
      label: typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim() : undefined,
      command,
      args,
      extensions,
      languageId,
      init,
      env,
      source,
      disabled: false,
    });
  }
  return entries;
}

// Effective language server registry: built-ins merged with Settings (`lspServers`) and `<project>/.comedy/lsp.json`.
export function resolveRegistry({ settingsLsp = null, workspace = '' } = {}) {
  const reg = {};
  for (const [id, spec] of Object.entries(BUILTIN_LSP_SERVERS)) {
    reg[id] = { ...spec, extensions: [...spec.extensions], aliases: [...(spec.aliases || [id])], custom: null, disabled: false };
  }
  const apply = (raw, source) => {
    for (const c of normalizeCustomEntries(raw, source)) {
      const prev = reg[c.id];
      if (c.disabled) {
        if (prev) prev.disabled = true;
        continue;
      }
      if (prev) {
        prev.disabled = false;
        if (c.label) prev.label = c.label;
        if (c.extensions.length) prev.extensions = c.extensions;
        if (c.languageId) prev.languageId = c.languageId;
        if (c.command) prev.custom = { command: c.command, args: c.args, init: c.init, env: c.env, source };
        else if (c.init && Object.keys(c.init).length) prev.customInit = { ...(prev.customInit || {}), ...c.init };
      } else if (c.command && c.extensions.length) {
        reg[c.id] = {
          id: c.id,
          label: c.label || c.id,
          extensions: c.extensions,
          aliases: [c.id],
          pathBins: [],
          languageId: c.languageId || (() => c.id),
          custom: { command: c.command, args: c.args, init: c.init, env: c.env, source },
          disabled: false,
        };
      }
    }
  };
  apply(settingsLsp, 'settings');
  if (workspace) apply(loadProjectLspConfig(workspace), 'project');
  return reg;
}

export function langOf(file, opts = {}) {
  const ext = path.extname(String(file || '')).toLowerCase();
  if (!ext) return '';
  const reg = resolveRegistry(opts);
  for (const [id, spec] of Object.entries(reg)) {
    if (spec.disabled) continue;
    if (spec.extensions.includes(ext)) return id;
  }
  return '';
}

export function languageIdOf(lang, file, opts = {}) {
  const reg = resolveRegistry(opts);
  const spec = reg[lang];
  if (!spec) return lang || 'plaintext';
  return typeof spec.languageId === 'function' ? spec.languageId(file) : (spec.languageId || lang);
}

// Resolve a language name or alias ("python", "rs", "c++", "ts") to a registry key.
function resolveLangName(name, reg) {
  const want = String(name || '').trim().toLowerCase();
  if (!want) return '';
  if (reg[want] && !reg[want].disabled) return want;
  for (const [id, spec] of Object.entries(reg)) {
    if (spec.disabled) continue;
    if ((spec.aliases || []).includes(want)) return id;
  }
  return '';
}

// Where a package's command script is: DATA/lsp first, then the global npm folder.
let globalRoot;
function npmGlobal() {
  if (globalRoot !== undefined) return globalRoot;
  if (process.env.APPDATA && fs.existsSync(path.join(process.env.APPDATA, 'npm', 'node_modules'))) return (globalRoot = path.join(process.env.APPDATA, 'npm', 'node_modules'));
  const r = ask({ file: 'npm root -g', timeout: 8000, shell: true });
  return (globalRoot = r.status === 0 ? r.stdout.trim() : '');
}

// How to start a language's server: { command, script?, args, version, root?, where, init, env? } (no command: run script with Node).
const readPkg = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
export function findServer(dataDir, lang, { settingsLsp = null, workspace = '', envPath } = {}) {
  const reg = resolveRegistry({ settingsLsp, workspace });
  const l = reg[lang];
  if (!l || l.disabled) return null;

  // 1. Custom override from Settings or `<project>/.comedy/lsp.json`
  if (l.custom?.command) {
    const rawCmd = l.custom.command;
    let resolved = '';
    if (path.isAbsolute(rawCmd) || /[\\/]/.test(rawCmd)) {
      const candidate = path.isAbsolute(rawCmd) ? rawCmd : (workspace ? path.resolve(workspace, rawCmd) : path.resolve(rawCmd));
      if (fs.existsSync(candidate)) resolved = candidate;
    } else {
      resolved = findOnPath(rawCmd, envPath);
    }
    if (resolved) {
      return {
        command: resolved,
        args: l.custom.args || [],
        version: path.basename(resolved),
        root: path.dirname(resolved),
        where: l.custom.source === 'project' ? 'project' : 'settings',
        init: l.custom.init || {},
        ...(l.custom.env ? { env: l.custom.env } : {}),
      };
    }
    return null;
  }

  // 2. npm-packaged servers in DATA/lsp/node_modules or global npm (preserves TS 7 native & DATA/lsp priority)
  if (l.npmPkg) {
    const roots = [dataDir ? path.join(dataDir, 'lsp', 'node_modules') : '', npmGlobal()].filter(Boolean);
    for (const root of roots) {
      const where = dataDir && path.resolve(root).toLowerCase().startsWith(path.resolve(dataDir).toLowerCase()) ? 'installed here' : 'global npm';
      if (lang === 'ts') {
        // TypeScript 7 and later: its native compiler is the language server (tsc --lsp --stdio).
        const ts = readPkg(path.join(root, 'typescript'));
        if (ts && Number(String(ts.version).split('.')[0]) >= 7) {
          const exe = path.join(root, '@typescript', `typescript-${process.platform}-${process.arch}`, 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc');
          if (fs.existsSync(exe)) return { command: exe, args: ['--lsp', '--stdio'], version: `TypeScript ${ts.version}`, root, where, init: l.customInit || {} };
        }
      }
      const pj = readPkg(path.join(root, l.npmPkg.pkg));
      const rel = pj && (typeof pj.bin === 'string' ? pj.bin : pj.bin?.[l.npmPkg.bin]);
      if (!rel || !fs.existsSync(path.join(root, l.npmPkg.pkg, rel))) continue;
      // typescript-language-server needs an older TypeScript's tsserver.js.
      const tsserver = l.npmPkg.needsTs ? path.join(root, 'typescript', 'lib', 'tsserver.js') : '';
      if (l.npmPkg.needsTs && !fs.existsSync(tsserver)) continue;
      return {
        command: '',
        script: path.join(root, l.npmPkg.pkg, rel),
        args: l.npmPkg.args,
        version: pj.version,
        root,
        where,
        init: { ...(tsserver ? { tsserver: { path: tsserver } } : {}), ...(l.customInit || {}) },
      };
    }
  }

  // 3. The user's own servers on PATH
  for (const cand of l.pathBins || []) {
    const binPath = findOnPath(cand.bin, envPath);
    if (binPath && works(binPath)) {
      return {
        command: binPath,
        args: cand.args || [],
        version: cand.bin,
        root: path.dirname(binPath),
        where: 'PATH',
        init: l.customInit || {},
      };
    }
  }

  // 4. Comedy Harness's own copy (lib/codetools.js)
  if (l.own) {
    const t = ownTool(l.own);
    if (t && l.own === 'jdtls') return jdtlsServer(t, workspace, l);
    // gopls runs go, and csharp-ls needs the .NET SDK: our copy of either, when there is one, goes into its environment.
    const env = l.own === 'gopls' ? toolchainEnv('go') : l.own === 'csharp-ls' ? toolchainEnv('dotnet') : null;
    if (t) return { command: t.bin, args: l.own === 'csharp-ls' ? [] : (l.pathBins?.[0]?.args || []), version: `${l.own} ${t.version || ''}`.trim(), root: t.dir, where: 'installed here', init: l.customInit || {}, ...(env ? { env } : {}) };
  }
  return null;
}

// rustup puts a stand-in for rust-analyzer in ~/.cargo/bin even when that part of Rust is not installed, and it only
// says "Unknown binary". A stand-in there is asked for its version once; one that fails does not count.
const proxyOk = new Map();
function works(bin) {
  if (!/[\\/]\.cargo[\\/]bin[\\/]/i.test(bin)) return true;
  if (!proxyOk.has(bin)) proxyOk.set(bin, ask({ file: bin, args: ['--version'], timeout: 8000 }).status === 0);
  return proxyOk.get(bin);
}

// Java: JAVA_HOME's, else the one on PATH.
export function findJava(env = process.env) {
  const home = env.JAVA_HOME;
  if (home) {
    const f = path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (fs.existsSync(f)) return f;
  }
  return findOnPath('java', env.PATH || env.Path || '');
}
// A Java's major version (8 for "1.8.0", 21 for "21.0.5"), asked once per file; 0 when it does not answer.
const javaMajors = new Map();
export function javaMajorOf(java) {
  if (!java) return 0;
  if (!javaMajors.has(java)) {
    const r = ask({ file: java, args: ['-version'], timeout: 8000 });
    const m = /version "(\d+)(?:\.(\d+))?/.exec(`${r.stderr}${r.stdout}`);
    javaMajors.set(java, m ? Number(m[1] === '1' ? m[2] : m[1]) || 0 : 0);
  }
  return javaMajors.get(java);
}
// The Java jdtls runs on: yours when it is 21 or newer, else ours (lib/codetools.js downloads one when needed).
export function javaFor(min = 21) {
  const mine = findJava();
  if (mine && javaMajorOf(mine) >= min) return mine;
  return ownBin('java');
}

// Our jdtls is started with Java directly (its own launchers need Python): one settings folder per project.
function jdtlsServer(t, workspace, l) {
  const java = javaFor(21) || findJava();
  if (!java) return null;
  const top = path.resolve(t.dir, '..');
  const os = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
  const config = path.join(top, `config_${os}${process.arch === 'arm64' && os !== 'win' ? '_arm' : ''}`);
  const key = crypto.createHash('sha1').update(path.resolve(workspace || '.').toLowerCase()).digest('hex').slice(0, 16);
  const data = path.join(toolsRoot() || top, 'jdtls-data', key);
  return {
    command: java,
    args: ['-Declipse.application=org.eclipse.jdt.ls.core.id1', '-Dosgi.bundles.defaultStartLevel=4', '-Declipse.product=org.eclipse.jdt.ls.core.product',
      '-Xms256m', '-Xmx1G', '--add-modules=ALL-SYSTEM', '--add-opens', 'java.base/java.util=ALL-UNNAMED', '--add-opens', 'java.base/java.lang=ALL-UNNAMED',
      '-jar', t.bin, '-configuration', config, '-data', data],
    version: `jdtls ${t.version || ''}`.trim(),
    root: top,
    where: 'installed here',
    init: l.customInit || {},
  };
}

let nodeBin;
export function systemNode() {
  if (nodeBin !== undefined) return nodeBin;
  if (!process.versions.electron) return (nodeBin = process.execPath);
  const r = ask({ file: process.platform === 'win32' ? 'where' : 'which', args: ['node'], timeout: 4000 });
  nodeBin = (r.status === 0 && r.stdout.split(/\r?\n/)[0].trim()) || ownBin('node'); // ours (lib/codetools.js), when the PC has none
  return nodeBin;
}
// Look again (after ours was installed).
export function forgetNode() { nodeBin = undefined; globalRoot = undefined; }

export function lspStatus(dataDir, { settingsLsp = null, workspace = '', envPath } = {}) {
  const reg = resolveRegistry({ settingsLsp, workspace });
  const runningLangs = new Set();
  for (const [k, c] of clients.entries()) {
    if (!c.client.dead && c.client.isReady) runningLangs.add(k.split('|')[0]);
  }
  const servers = Object.fromEntries(Object.entries(reg).map(([k, spec]) => {
    if (spec.disabled) return [k, null];
    const s = findServer(dataDir, k, { settingsLsp, workspace, envPath });
    if (!s) return [k, null];
    const where = s.where || (s.root && dataDir && path.resolve(s.root).toLowerCase().startsWith(path.resolve(dataDir).toLowerCase()) ? 'installed here' : 'global npm');
    return [k, { version: s.version, where, label: spec.label, command: s.command || s.script || '', extensions: spec.extensions, running: runningLangs.has(k) }];
  }));
  return {
    node: !!systemNode(),
    servers,
    labels: Object.fromEntries(Object.entries(reg).filter(([, spec]) => !spec.disabled).map(([k, spec]) => [k, spec.label || k])), // every language, found or not
    install: { ...installState },
  };
}

// npm sits next to the Node the language servers run with (a portable install may not have it on PATH).
export function npmCommand() {
  if (process.env.COMEDY_NPM) return process.env.COMEDY_NPM; // a test's stand-in
  const node = systemNode();
  if (node) {
    const dir = path.dirname(node);
    for (const name of process.platform === 'win32' ? ['npm.cmd', 'npm.exe', 'npm'] : ['npm']) {
      const f = path.join(dir, name);
      if (fs.existsSync(f)) return f;
    }
  }
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

// npm install into DATA/lsp (a download: the caller asks first, or ensureServers does it by default).
export function installServers(dataDir, { npm = npmCommand() } = {}) {
  const dir = path.join(dataDir, 'lsp');
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'comedy-lsp', private: true }, null, 2));
  return new Promise((resolve) => {
    // One command line (the package names are fixed here): npm is a .cmd on Windows, which needs the shell. The
    // program is quoted: Node for All Users sits in "C:\Program Files\nodejs", and cmd would stop at the space.
    const child = spawn(`"${String(npm).replace(/"/g, '')}" install --no-audit --no-fund --loglevel error ${LSP_PACKAGES.join(' ')}`, { cwd: dir, windowsHide: true, shell: true });
    let out = '';
    asText(child);
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => resolve({ ok: false, output: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, output: out.slice(-4000) }));
  });
}

// ---- coming by themselves: once after the app starts, when a server is missing. The state is what Settings shows.
let installState = { installing: false, startedAt: 0, finishedAt: 0, ok: false, error: '' };
let installRun = null;
const RETRY_MS = 6 * 3600 * 1000; // a failed download (offline, no npm) is tried again after a while, not on every start
const installFile = (dataDir) => path.join(dataDir, 'lsp', '.install.json');
function lastInstall(dataDir) { try { return JSON.parse(fs.readFileSync(installFile(dataDir), 'utf8')); } catch { return null; } }
function rememberInstall(dataDir, value) { try { fs.mkdirSync(path.join(dataDir, 'lsp'), { recursive: true }); fs.writeFileSync(installFile(dataDir), JSON.stringify(value)); } catch { /* only a hint for the next start */ } }
const lastLine = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';

// Downloads what is missing and reports back when it is done (a caller can wait for the same run). It never
// throws: a failure is in error, and Settings offers Install to try again by hand.
export function ensureServers(dataDir, { force = false, npm } = {}) {
  if (installRun) return installRun;
  const before = lspStatus(dataDir);
  if (before.servers.ts && before.servers.py) return Promise.resolve({ ok: true, output: '', already: true, status: before });
  if (!systemNode()) return Promise.resolve({ ok: false, output: '', error: 'Language servers need Node.js on this PC (nodejs.org).', already: false, status: before });
  const last = lastInstall(dataDir);
  if (!force && last && last.ok === false && Date.now() - Number(last.at || 0) < RETRY_MS) {
    const error = last.error || 'Installing failed earlier.';
    installState = { installing: false, startedAt: installState.startedAt, finishedAt: Number(last.at || 0), ok: false, error };
    return Promise.resolve({ ok: false, output: '', error, skipped: true, status: before });
  }
  installState = { installing: true, startedAt: Date.now(), finishedAt: 0, ok: false, error: '' };
  installRun = (async () => {
    const r = await installServers(dataDir, npm ? { npm } : undefined);
    const after = lspStatus(dataDir);
    const ok = !!(after.servers.ts && after.servers.py);
    const error = ok ? '' : (r.ok ? 'The language servers were downloaded but not found.' : (lastLine(r.output) || 'The download didn’t finish.'));
    installState = { installing: false, startedAt: installState.startedAt, finishedAt: Date.now(), ok, error };
    rememberInstall(dataDir, { at: Date.now(), ok, error });
    return { ...r, ok, error, status: after };
  })().finally(() => { installRun = null; });
  return installRun;
}

// ---------------------------------------------------------------- one language server
// Servers write a file's address in their own way (c%3A/… or C:/…): compared as the file's path, lower case.
const uriKey = (uri) => { try { return fileURLToPath(uri).toLowerCase(); } catch { return String(uri).toLowerCase(); } };
function spawnLspProcess({ command, script, args, root, env }) {
  const procEnv = env ? { ...process.env, ...env } : process.env;
  const opts = { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: procEnv };
  if (!command) return spawn(systemNode(), [script, ...args], opts);
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(command)) {
    const q = (a) => `"${String(a).replace(/"/g, '""')}"`;
    const line = [command, ...args].map(q).join(' ');
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { ...opts, windowsVerbatimArguments: true });
  }
  return spawn(command, args, opts);
}

class LspClient {
  // init: initializationOptions (typescript-language-server is told where typescript is).
  constructor({ command, script, args = ['--stdio'], root, init = {}, env }) {
    this.root = root; this.init = init; this.started = Date.now(); this.seq = 0; this.pending = new Map(); this.diags = new Map(); this.waitDiag = new Map(); this.open = new Map(); this.buf = Buffer.alloc(0);
    this.isReady = false;
    this.dead = false;
    this.stopErr = null;
    const onStop = (msg) => {
      if (this.dead) return;
      this.dead = true; this.isReady = false;
      this.stopErr = new Error(msg || 'the language server stopped');
      for (const p of this.pending.values()) p.reject(this.stopErr);
      this.pending.clear();
      for (const w of this.waitDiag.values()) w(this.stopErr);
      this.waitDiag.clear();
    };
    this.child = spawnLspProcess({ command, script, args, root, env });
    this.child.stdout.on('data', (d) => this.onData(d));
    this.child.stderr.on('data', () => {});
    this.child.stdin.on('error', () => {});
    this.child.on('error', (e) => onStop(`the language server couldn’t start: ${e.message}`));
    this.child.on('exit', () => onStop('the language server stopped'));
  }
  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const sep = this.buf.indexOf('\r\n\r\n');
      if (sep < 0) return;
      const len = Number(/content-length:\s*(\d+)/i.exec(this.buf.subarray(0, sep).toString('ascii'))?.[1] || 0);
      if (this.buf.length < sep + 4 + len) return;
      const body = this.buf.subarray(sep + 4, sep + 4 + len).toString('utf8');
      this.buf = this.buf.subarray(sep + 4 + len);
      let msg; try { msg = JSON.parse(body); } catch { continue; }
      if (msg.id !== undefined && !msg.method) { const p = this.pending.get(msg.id); this.pending.delete(msg.id); if (msg.error) p?.reject(new Error(msg.error.message)); else p?.resolve(msg.result); continue; }
      if (msg.method === 'textDocument/publishDiagnostics') { const k = uriKey(msg.params.uri); this.diags.set(k, msg.params.diagnostics || []); this.waitDiag.get(k)?.(); continue; }
      if (msg.id !== undefined) this.send({ jsonrpc: '2.0', id: msg.id, result: msg.method === 'workspace/configuration' ? (msg.params?.items || []).map(() => null) : null }); // the server's own requests: nothing to add
    }
  }
  send(obj) { if (this.dead) return; const b = Buffer.from(JSON.stringify(obj), 'utf8'); this.child.stdin.write(`Content-Length: ${b.length}\r\n\r\n`); this.child.stdin.write(b); }
  request(method, params, timeout = 30000) {
    if (this.dead) return Promise.reject(this.stopErr || new Error('the language server stopped'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`the language server took too long (${method})`)); }, timeout);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }
  notify(method, params) { this.send({ jsonrpc: '2.0', method, params }); }
  async start() {
    const rootUri = pathToFileURL(this.root).href;
    this.caps = (await this.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: path.basename(this.root) }], capabilities: { textDocument: { synchronization: { didSave: true }, publishDiagnostics: { relatedInformation: false }, diagnostic: { dynamicRegistration: false }, hover: { contentFormat: ['plaintext', 'markdown'] }, definition: {}, references: {}, documentSymbol: { hierarchicalDocumentSymbolSupport: true }, rename: { prepareSupport: false } }, workspace: { symbol: {}, configuration: true, workspaceFolders: true } }, initializationOptions: this.init }, 60000))?.capabilities || {};
    this.notify('initialized', {});
    this.isReady = true;
  }
  // The file as it is on disk now, open in the server.
  sync(file, languageId) {
    const uri = pathToFileURL(file).href;
    const text = fs.readFileSync(file, 'utf8');
    const o = this.open.get(uri);
    if (!o) {
      this.diags.delete(uriKey(uri));
      this.open.set(uri, { v: 1, text });
      this.notify('textDocument/didOpen', { textDocument: { uri, languageId, version: 1, text } });
    } else if (o.text !== text) {
      o.v++; o.text = text;
      this.diags.delete(uriKey(uri));
      this.notify('textDocument/didChange', { textDocument: { uri, version: o.v }, contentChanges: [{ text }] });
      this.notify('textDocument/didSave', { textDocument: { uri } });
    }
    return { uri, text };
  }
  // The file's diagnostics. A server that just started is still reading the project, so the first wait is longer; a
  // first empty list is often followed by the real one, so a moment more is given after each.
  diagnosticsFor(uri, wait = Date.now() - this.started < 30000 ? 20000 : 8000, { settleMs = 300, emptySettleMs = 1500 } = {}) {
    if (this.diags.has(uriKey(uri))) return Promise.resolve(this.diags.get(uriKey(uri)));
    if (this.dead) return Promise.reject(this.stopErr || new Error('the language server stopped'));
    return new Promise((resolve, reject) => {
      let settle = null;
      const done = (err) => {
        clearTimeout(t); clearTimeout(settle); this.waitDiag.delete(uriKey(uri));
        if (err) reject(err); else resolve(this.diags.get(uriKey(uri)) ?? null);
      };
      const t = setTimeout(() => done(null), wait);
      this.waitDiag.set(uriKey(uri), (err) => {
        if (err) { done(err); return; }
        clearTimeout(settle);
        settle = setTimeout(() => done(null), (this.diags.get(uriKey(uri)) || []).length ? settleMs : emptySettleMs);
      });
    });
  }
  stop() { this.isReady = false; if (this.dead) return; this.request('shutdown', undefined, 3000).catch(() => {}).finally(() => { try { this.notify('exit'); } catch { /* gone */ } setTimeout(() => { try { this.child.kill(); } catch { /* gone */ } }, 500).unref?.(); }); }
}

// ---------------------------------------------------------------- the lsp tool
const clients = new Map(); // `${lang}|${root}` -> { client, ready, at }
const MAX_CLIENTS = 4;
async function clientFor(dataDir, lang, root, opts = {}) {
  const key = `${lang}|${root.toLowerCase()}`;
  let c = clients.get(key);
  if (c && !c.client.dead) { c.at = Date.now(); await c.ready; return c.client; }
  const reg = resolveRegistry({ settingsLsp: opts.settingsLsp, workspace: root });
  const spec = reg[lang];
  const srv = findServer(dataDir, lang, { settingsLsp: opts.settingsLsp, workspace: root, envPath: opts.envPath });
  if (!srv) {
    if (lang === 'ts' || lang === 'py') {
      throw new Error(`The ${lang === 'py' ? 'Python (pyright)' : 'TypeScript/JavaScript'} language server is not installed yet. Comedy Harness installs it by itself; the user can also press Install Missing in Settings → General → Code Intelligence, or run: comedy lsp install. Until then, use search_files and read_file.`);
    }
    const hint = spec?.pathBins?.map((b) => b.bin).join(' / ') || lang;
    throw new Error(`The ${spec?.label || lang} language server (${hint}) is not on this PC yet. Comedy Harness installs its own copy when it can (Settings → General → Code Intelligence says what it needs, like Go, the .NET SDK or Java 21); a server can also be set in Settings (lspServers) or .comedy/lsp.json. Until then, use search_files and read_file.`);
  }
  if (!srv.command && !systemNode()) throw new Error('This language server needs Node.js on this PC (nodejs.org).');
  while (clients.size >= MAX_CLIENTS) { const [k, old] = [...clients.entries()].sort((a, b) => a[1].at - b[1].at)[0]; old.client.stop(); clients.delete(k); }
  const client = new LspClient({ ...srv, root });
  c = { client, ready: client.start(), at: Date.now() };
  clients.set(key, c);
  try { await c.ready; } catch (e) { clients.delete(key); client.stop(); throw e; }
  return client;
}
export function stopLsp() { for (const c of clients.values()) c.client.stop(); clients.clear(); }
// The first change to a file of a language whose server is already on this PC (never a download) starts that server
// in the background, so the changes after it come back with its errors (postEditDiagnostics). Returns whether one
// is starting or running.
export function warmLsp(dataDir, ws, file, { settingsLsp = null, envPath } = {}) {
  if (!ws || !file) return false;
  const root = path.resolve(ws);
  const lang = langOf(file, { settingsLsp, workspace: root });
  if (!lang) return false;
  const key = `${lang}|${root.toLowerCase()}`;
  const have = clients.get(key);
  if (have && !have.client.dead) return true;
  if (findReadyClient(lang, root)) return true;
  const srv = findServer(dataDir, lang, { settingsLsp, workspace: root, envPath });
  if (!srv || (!srv.command && !systemNode())) return false;
  clientFor(dataDir, lang, root, { settingsLsp, envPath }).catch(() => {});
  return true;
}

const SEV = ['', 'error', 'warning', 'info', 'hint'];
const rel = (root, uri) => { try { return path.relative(root, fileURLToPath(uri)).split(path.sep).join('/') || uri; } catch { return uri; } };
const where = (root, loc) => {
  const file = rel(root, loc?.uri || loc?.targetUri || '');
  const range = loc?.range || loc?.targetSelectionRange || loc?.targetRange;
  return range?.start ? `${file}:${range.start.line + 1}:${range.start.character + 1}` : file;
};
// The position: line and column (1-based) as given, or the first place the symbol is written in the file.
function positionOf(text, args) {
  if (args.line) return { line: Math.max(0, Number(args.line) - 1), character: Math.max(0, Number(args.column || 1) - 1) };
  const sym = String(args.symbol || '').trim();
  if (!sym) throw new Error('Give line (and column), or symbol: the name to look up.');
  const lines = text.split(/\r?\n/);
  const re = new RegExp(`(^|[^\\w$])(${sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\w$])`);
  for (let i = 0; i < lines.length; i++) { const m = re.exec(lines[i]); if (m) return { line: i, character: m.index + m[1].length }; }
  throw new Error(`"${sym}" is not written in this file. Give line and column instead.`);
}
const lineText = (text, n) => (text.split(/\r?\n/)[n] || '').trim().slice(0, 160);

// ---- automatic post-edit diagnostics (only when a server is ALREADY running and ready; short timeout)
function findReadyClient(lang, root) {
  const normRoot = path.resolve(root).toLowerCase();
  const exact = clients.get(`${lang}|${normRoot}`);
  if (exact && !exact.client.dead && exact.client.isReady) return exact;
  for (const [k, entry] of clients.entries()) {
    if (!k.startsWith(`${lang}|`) || entry.client.dead || !entry.client.isReady) continue;
    const cRoot = path.resolve(entry.client.root).toLowerCase();
    if (normRoot === cRoot || normRoot.startsWith(cRoot + path.sep)) return entry;
  }
  return null;
}

export function formatPostEditDiagnostics(items, { root = '', local = false, maxLines, maxWarnings } = {}) {
  if (!Array.isArray(items) || !items.length) return '';
  const lineBudget = Math.max(1, Number(maxLines) || (local ? 4 : 8));
  const warnCap = maxWarnings != null ? Math.max(0, Number(maxWarnings)) : (local ? 1 : 2);
  const maxChars = local ? 130 : 180;
  const errors = [];
  const warnings = [];
  for (const it of items) {
    const sev = Number(it.severity || 1);
    if (sev === 1) errors.push(it);
    else if (sev === 2) warnings.push(it);
  }
  if (!errors.length && !warnings.length) return '';
  const byLoc = (a, b) => a.relPath.localeCompare(b.relPath) || (a.line - b.line) || (a.col - b.col);
  errors.sort(byLoc);
  warnings.sort(byLoc);
  const picked = errors.slice(0, lineBudget);
  const rem = lineBudget - picked.length;
  if (rem > 0 && warnCap > 0) picked.push(...warnings.slice(0, Math.min(rem, warnCap)));
  const total = errors.length + warnings.length;
  const lines = picked.map((d) => {
    const msg = String(d.message || '').split(/\r?\n/)[0].trim();
    const raw = `${d.relPath}:${d.line}:${d.col} ${d.severity === 2 ? 'warning' : 'error'}: ${msg}${d.code ? ` (${d.code})` : ''}`;
    return raw.length > maxChars ? `${raw.slice(0, maxChars - 1)}…` : raw;
  });
  if (total > picked.length) lines.push(`… (+${total - picked.length} more; run lsp diagnostics)`);
  return `\n\n[LSP diagnostics:\n${lines.join('\n')}\n]`;
}

// Syncs edited file(s) to any ALREADY-RUNNING & READY language server and returns a compact diagnostic block
// (or '' when no server is ready, no errors/warnings exist, or the short timeout expires). Never throws or hangs.
export async function postEditDiagnostics(dataDir, ws, files, { settingsLsp = null, local = false, timeoutMs = 1500, maxLines, maxWarnings } = {}) {
  if (!ws || !clients.size) return '';
  const root = path.resolve(ws);
  const list = [...new Set((Array.isArray(files) ? files : [files]).filter(Boolean).map((f) => path.resolve(root, String(f))))].slice(0, 6);
  if (!list.length) return '';
  const deadline = Date.now() + Math.max(200, Math.min(Number(timeoutMs) || 1500, 5000));
  const collected = [];
  for (const file of list) {
    if (Date.now() >= deadline) break;
    if (!fs.existsSync(file)) continue;
    const lang = langOf(file, { settingsLsp, workspace: root });
    if (!lang) continue;
    const entry = findReadyClient(lang, root);
    if (!entry) continue;
    entry.at = Date.now();
    const c = entry.client;
    try {
      const { uri } = c.sync(file, languageIdOf(lang, file, { settingsLsp, workspace: root }));
      const left = Math.max(150, deadline - Date.now());
      let d = null;
      if (c.caps?.diagnosticProvider) {
        try {
          const r = await c.request('textDocument/diagnostic', { textDocument: { uri } }, left);
          d = r?.items || r?.relatedDocuments?.[uri]?.items || [];
        } catch { d = null; }
      }
      if (d === null) d = await c.diagnosticsFor(uri, left, { settleMs: 120, emptySettleMs: 300 });
      if (!Array.isArray(d) || !d.length) continue;
      const relPath = rel(root, uri);
      for (const x of d) {
        const sev = Number(x?.severity || 1);
        if (sev !== 1 && sev !== 2) continue;
        collected.push({
          relPath,
          line: (x.range?.start?.line ?? 0) + 1,
          col: (x.range?.start?.character ?? 0) + 1,
          severity: sev,
          message: x.message || '',
          code: x.code ?? '',
        });
      }
    } catch { /* never break an edit because a language server hiccuped */ }
  }
  return formatPostEditDiagnostics(collected, { root, local, maxLines, maxWarnings });
}

// The edits that rename a symbol everywhere, from the language server (lib/tools/rename.js makes them).
//   mentions(name)   files that write the name: opened in the server first, because a server without a project file
//                    (plain JavaScript) only knows the files it was shown, and would leave the others behind
// Returns { name, files: Map(file -> [{ start, end, text }]), moves: [{ from, to }] }.
export async function renameEdits(dataDir, ws, args = {}, { settingsLsp = null, envPath, mentions = null } = {}) {
  const root = path.resolve(ws || '.'); const file = path.resolve(root, String(args.path || ''));
  const o = { settingsLsp, workspace: root }; const lang = langOf(file, o);
  if (!lang) throw new Error(`No language server knows ${path.extname(file) || 'this kind of'} files.`);
  const c = await clientFor(dataDir, lang, root, { settingsLsp, envPath });
  // What the server has open may have changed on the disk since (a command, another tool).
  for (const [uri] of [...c.open]) {
    let f = ''; try { f = fileURLToPath(uri); } catch { continue; }
    if (fs.existsSync(f)) c.sync(f, languageIdOf(langOf(f, o) || lang, f, o)); else { c.open.delete(uri); c.notify('textDocument/didClose', { textDocument: { uri } }); }
  }
  const { uri, text } = c.sync(file, languageIdOf(lang, file, o)); const pos = positionOf(text, args);
  const line = text.split(/\r\n|\r|\n/)[pos.line] || ''; let a = pos.character; let b = pos.character; const word = /[\p{L}\p{N}_$]/u;
  while (a > 0 && word.test(line[a - 1])) a--; while (b < line.length && word.test(line[b])) b++;
  const name = line.slice(a, b); if (!name) throw new Error(`There is no name at line ${pos.line + 1}, column ${pos.character + 1}. Give symbol: the name as it is written.`);
  for (const f of (await mentions?.(name)) || []) if (langOf(f, o) === lang) { try { c.sync(f, languageIdOf(lang, f, o)); } catch { /* gone or locked: the server reads it itself */ } }
  const r = await c.request('textDocument/rename', { textDocument: { uri }, position: pos, newName: String(args.new_name) });
  const files = new Map(); const moves = [];
  const add = (u, list) => { const f = fileURLToPath(u); const to = files.get(f) || []; for (const e of list || []) to.push({ start: e.range.start, end: e.range.end, text: String(e.newText ?? '') }); files.set(f, to); };
  if (r?.documentChanges) { for (const d of r.documentChanges) if (d.kind === 'rename') moves.push({ from: fileURLToPath(d.oldUri), to: fileURLToPath(d.newUri) }); else if (d.textDocument) add(d.textDocument.uri, d.edits); } else for (const [u, list] of Object.entries(r?.changes || {})) add(u, list);
  return { name, files, moves };
}

// action: diagnostics | definition | references | hover | symbols | rename_preview.
export async function lspTool(dataDir, ws, args = {}, opts = {}) {
  const action = String(args.action || 'diagnostics');
  const root = path.resolve(ws || '.');
  const reg = resolveRegistry({ settingsLsp: opts.settingsLsp, workspace: root });
  const file = args.path ? path.resolve(root, String(args.path)) : '';
  if (action === 'symbols' && !file && args.query) {
    let lang = resolveLangName(args.language, reg);
    if (!lang) {
      // Prefer an already-running client for this workspace, else ts.
      for (const [k, c] of clients.entries()) {
        if (!c.client.dead && k.endsWith(`|${root.toLowerCase()}`)) { lang = k.split('|')[0]; break; }
      }
      lang ||= 'ts';
    }
    const c = await clientFor(dataDir, lang, root, opts);
    const found = (await c.request('workspace/symbol', { query: String(args.query) })) || [];
    return found.length ? found.slice(0, 50).map((s) => `${s.name} (${symbolKind(s.kind)}) ${where(root, s.location)}`).join('\n') : `No symbols match "${args.query}".`;
  }
  if (!file || !fs.existsSync(file)) throw new Error('path is required: a file in the working folder.');
  const lang = langOf(file, { settingsLsp: opts.settingsLsp, workspace: root });
  if (!lang) {
    const supported = Object.values(reg).filter((s) => !s.disabled).map((s) => s.label).join(', ');
    throw new Error(`No language server for ${path.extname(file) || 'this file'} (configured languages: ${supported}).`);
  }
  const c = await clientFor(dataDir, lang, root, opts);
  const { uri, text } = c.sync(file, languageIdOf(lang, file, { settingsLsp: opts.settingsLsp, workspace: root }));
  const at = (pos) => ({ textDocument: { uri }, position: pos });
  if (action === 'diagnostics') {
    // Pull (the server answers when asked: TypeScript 7, newer pyright), or push (it sends them after opening).
    let d = null;
    if (c.caps?.diagnosticProvider) {
      try { const r = await c.request('textDocument/diagnostic', { textDocument: { uri } }, 60000); d = r?.items || r?.relatedDocuments?.[uri]?.items || []; } catch { d = null; }
    }
    if (d === null) d = await c.diagnosticsFor(uri);
    if (d === null) return `The language server sent no diagnostics for ${rel(root, uri)} yet (it may still be loading the project). Try again in a moment.`;
    return d.length ? `${d.length} problem${d.length === 1 ? '' : 's'} in ${rel(root, uri)}:\n${d.slice(0, 80).map((x) => `${x.range.start.line + 1}:${x.range.start.character + 1} ${SEV[x.severity || 1]}: ${x.message.split('\n')[0]}${x.code ? ` (${x.code})` : ''}`).join('\n')}` : `No problems in ${rel(root, uri)}.`;
  }
  if (action === 'symbols') {
    const r = (await c.request('textDocument/documentSymbol', { textDocument: { uri } })) || [];
    const lines = [];
    const walk = (list, depth) => { for (const s of list) { lines.push(`${'  '.repeat(depth)}${s.name} (${symbolKind(s.kind)}) line ${(s.selectionRange || s.location?.range || s.range).start.line + 1}`); if (s.children) walk(s.children, depth + 1); } };
    walk(r, 0);
    return lines.length ? lines.slice(0, 300).join('\n') : 'No symbols in this file.';
  }
  const pos = positionOf(text, args);
  if (action === 'definition') {
    const r = await c.request('textDocument/definition', at(pos));
    const list = (Array.isArray(r) ? r : r ? [r] : []);
    return list.length ? list.slice(0, 20).map((l) => { const w = where(root, l); const f = fileURLToPath(l.uri || l.targetUri); let t = ''; try { t = lineText(fs.readFileSync(f, 'utf8'), (l.range || l.targetSelectionRange || l.targetRange).start.line); } catch { /* outside */ } return `${w}  ${t}`; }).join('\n') : 'No definition found there.';
  }
  if (action === 'references') {
    const r = (await c.request('textDocument/references', { ...at(pos), context: { includeDeclaration: true } })) || [];
    const cache = new Map();
    const lineOf = (l) => { const f = fileURLToPath(l.uri); if (!cache.has(f)) { try { cache.set(f, fs.readFileSync(f, 'utf8')); } catch { cache.set(f, ''); } } return lineText(cache.get(f), l.range.start.line); };
    return r.length ? `${r.length} reference${r.length === 1 ? '' : 's'}:\n${r.slice(0, 100).map((l) => `${where(root, l)}  ${lineOf(l)}`).join('\n')}` : 'No references found.';
  }
  if (action === 'hover') {
    const r = await c.request('textDocument/hover', at(pos));
    const v = r?.contents;
    const textOf = (x) => (typeof x === 'string' ? x : x?.value || '');
    const out = (Array.isArray(v) ? v.map(textOf) : [textOf(v)]).join('\n').trim();
    return out ? out.slice(0, 4000) : 'Nothing to show there.';
  }
  if (action === 'rename_preview') {
    if (!args.new_name) throw new Error('new_name is required.');
    const r = await c.request('textDocument/rename', { ...at(pos), newName: String(args.new_name) });
    const edits = [];
    for (const [u, list] of Object.entries(r?.changes || {})) for (const e of list) edits.push([u, e]);
    for (const dc of r?.documentChanges || []) for (const e of dc.edits || []) edits.push([dc.textDocument.uri, e]);
    return edits.length ? `Renaming to ${args.new_name} changes ${edits.length} place${edits.length === 1 ? '' : 's'} (nothing was changed yet; rename_symbol makes all of them in one go):\n${edits.slice(0, 100).map(([u, e]) => `${rel(root, u)}:${e.range.start.line + 1}:${e.range.start.character + 1}`).join('\n')}` : 'Nothing to rename there.';
  }
  throw new Error(`Unknown action ${action}: use diagnostics, definition, references, hover, symbols or rename_preview.`);
}
const KINDS = ['', 'file', 'module', 'namespace', 'package', 'class', 'method', 'property', 'field', 'constructor', 'enum', 'interface', 'function', 'variable', 'constant', 'string', 'number', 'boolean', 'array', 'object', 'key', 'null', 'enum member', 'struct', 'event', 'operator', 'type parameter'];
const symbolKind = (k) => KINDS[k] || 'symbol';
export const _forTests = { positionOf, LspClient, clients, formatPostEditDiagnostics };
