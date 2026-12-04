// Code intelligence through language servers (the Language Server Protocol): diagnostics, definitions, references,
// hover, symbols and a rename preview, for the lsp tool.
//   TypeScript / JavaScript: TypeScript 7's own language server (tsc --lsp), or typescript-language-server with an
//                            older TypeScript
//   Python: pyright
// They are npm packages, installed into DATA/lsp by themselves a few seconds after the app starts (in the
// background, so nothing waits for the download; Settings shows "installing"), or with comedy lsp install, and
// used from the global npm folder when they are already there. They run with the system's Node.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const LSP_PACKAGES = ['typescript', 'pyright'];
const LANGS = {
  ts: { exts: /\.(m?[jt]sx?|cjs|cts|mts)$/i, pkg: 'typescript-language-server', bin: 'typescript-language-server', args: ['--stdio'], id: (f) => (/\.tsx$/i.test(f) ? 'typescriptreact' : /\.jsx$/i.test(f) ? 'javascriptreact' : /\.[cm]?ts$/i.test(f) ? 'typescript' : 'javascript') },
  py: { exts: /\.pyi?$/i, pkg: 'pyright', bin: 'pyright-langserver', args: ['--stdio'], id: () => 'python' },
};
export const langOf = (file) => Object.entries(LANGS).find(([, l]) => l.exts.test(file))?.[0] || '';

// Where a package's command script is: DATA/lsp first, then the global npm folder.
let globalRoot;
function npmGlobal() {
  if (globalRoot !== undefined) return globalRoot;
  globalRoot = '';
  if (process.env.APPDATA && fs.existsSync(path.join(process.env.APPDATA, 'npm', 'node_modules'))) return (globalRoot = path.join(process.env.APPDATA, 'npm', 'node_modules'));
  try { const r = spawnSync('npm root -g', { encoding: 'utf8', timeout: 8000, windowsHide: true, shell: true }); globalRoot = r.status === 0 ? r.stdout.trim() : ''; } catch { globalRoot = ''; }
  return globalRoot;
}
// How to start a language's server: { command, args, version, root, init } (no command: run script with Node).
const readPkg = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return null; } };
export function findServer(dataDir, lang) {
  const l = LANGS[lang];
  if (!l) return null;
  for (const root of [path.join(dataDir, 'lsp', 'node_modules'), npmGlobal()].filter(Boolean)) {
    if (lang === 'ts') {
      // TypeScript 7 and later: its native compiler is the language server (tsc --lsp --stdio).
      const ts = readPkg(path.join(root, 'typescript'));
      if (ts && Number(String(ts.version).split('.')[0]) >= 7) {
        const exe = path.join(root, '@typescript', `typescript-${process.platform}-${process.arch}`, 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc');
        if (fs.existsSync(exe)) return { command: exe, args: ['--lsp', '--stdio'], version: `TypeScript ${ts.version}`, root, init: {} };
      }
    }
    const pj = readPkg(path.join(root, l.pkg));
    const rel = pj && (typeof pj.bin === 'string' ? pj.bin : pj.bin?.[l.bin]);
    if (!rel || !fs.existsSync(path.join(root, l.pkg, rel))) continue;
    // typescript-language-server needs an older TypeScript's tsserver.js.
    const tsserver = lang === 'ts' ? path.join(root, 'typescript', 'lib', 'tsserver.js') : '';
    if (lang === 'ts' && !fs.existsSync(tsserver)) continue;
    return { command: '', script: path.join(root, l.pkg, rel), args: l.args, version: pj.version, root, init: tsserver ? { tsserver: { path: tsserver } } : {} };
  }
  return null;
}
let nodeBin;
export function systemNode() {
  if (nodeBin !== undefined) return nodeBin;
  nodeBin = '';
  if (!process.versions.electron) return (nodeBin = process.execPath);
  try { const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['node'], { encoding: 'utf8', timeout: 4000, windowsHide: true }); if (r.status === 0) nodeBin = r.stdout.split(/\r?\n/)[0].trim(); } catch { /* none */ }
  return nodeBin;
}
export function lspStatus(dataDir) {
  return {
    node: !!systemNode(),
    servers: Object.fromEntries(Object.keys(LANGS).map((k) => { const s = findServer(dataDir, k); return [k, s ? { version: s.version, where: path.resolve(s.root).toLowerCase().startsWith(path.resolve(dataDir).toLowerCase()) ? 'installed here' : 'global npm' } : null]; })),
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
    const error = ok ? '' : (r.ok ? 'The language servers were downloaded but not found.' : (lastLine(r.output) || 'The download did not finish.'));
    installState = { installing: false, startedAt: installState.startedAt, finishedAt: Date.now(), ok, error };
    rememberInstall(dataDir, { at: Date.now(), ok, error });
    return { ...r, ok, error, status: after };
  })().finally(() => { installRun = null; });
  return installRun;
}

// ---------------------------------------------------------------- one language server
// Servers write a file's address in their own way (c%3A/… or C:/…): compared as the file's path, lower case.
const uriKey = (uri) => { try { return fileURLToPath(uri).toLowerCase(); } catch { return String(uri).toLowerCase(); } };
class LspClient {
  // init: initializationOptions (typescript-language-server is told where typescript is).
  constructor({ command, script, args = ['--stdio'], root, init = {} }) {
    this.root = root; this.init = init; this.started = Date.now(); this.seq = 0; this.pending = new Map(); this.diags = new Map(); this.waitDiag = new Map(); this.open = new Map(); this.buf = Buffer.alloc(0);
    this.child = command ? spawn(command, args, { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }) : spawn(systemNode(), [script, ...args], { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (d) => this.onData(d));
    this.child.stderr.on('data', () => {});
    this.child.stdin.on('error', () => {});
    this.child.on('exit', () => { this.dead = true; for (const p of this.pending.values()) p.reject(new Error('the language server stopped')); this.pending.clear(); });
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
  send(obj) { const b = Buffer.from(JSON.stringify(obj), 'utf8'); this.child.stdin.write(`Content-Length: ${b.length}\r\n\r\n`); this.child.stdin.write(b); }
  request(method, params, timeout = 30000) {
    if (this.dead) return Promise.reject(new Error('the language server stopped'));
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
  }
  // The file as it is on disk now, open in the server.
  sync(file, languageId) {
    const uri = pathToFileURL(file).href;
    const text = fs.readFileSync(file, 'utf8');
    const o = this.open.get(uri);
    if (!o) { this.open.set(uri, { v: 1, text }); this.notify('textDocument/didOpen', { textDocument: { uri, languageId, version: 1, text } }); }
    else if (o.text !== text) { o.v++; o.text = text; this.diags.delete(uriKey(uri)); this.notify('textDocument/didChange', { textDocument: { uri, version: o.v }, contentChanges: [{ text }] }); }
    return { uri, text };
  }
  // The file's diagnostics. A server that just started is still reading the project, so the first wait is longer; a
  // first empty list is often followed by the real one, so a moment more is given after each.
  diagnosticsFor(uri, wait = Date.now() - this.started < 30000 ? 20000 : 8000) {
    if (this.diags.has(uriKey(uri))) return Promise.resolve(this.diags.get(uriKey(uri)));
    return new Promise((resolve) => {
      let settle = null;
      const done = () => { clearTimeout(t); clearTimeout(settle); this.waitDiag.delete(uriKey(uri)); resolve(this.diags.get(uriKey(uri)) ?? null); };
      const t = setTimeout(done, wait);
      this.waitDiag.set(uriKey(uri), () => { clearTimeout(settle); settle = setTimeout(done, (this.diags.get(uriKey(uri)) || []).length ? 300 : 1500); });
    });
  }
  stop() { if (this.dead) return; this.request('shutdown', undefined, 3000).catch(() => {}).finally(() => { try { this.notify('exit'); } catch { /* gone */ } setTimeout(() => { try { this.child.kill(); } catch { /* gone */ } }, 500); }); }
}

// ---------------------------------------------------------------- the lsp tool
const clients = new Map(); // `${lang}|${root}` -> { client, ready, at }
const MAX_CLIENTS = 4;
async function clientFor(dataDir, lang, root) {
  const key = `${lang}|${root.toLowerCase()}`;
  let c = clients.get(key);
  if (c && !c.client.dead) { c.at = Date.now(); await c.ready; return c.client; }
  const srv = findServer(dataDir, lang);
  if (!srv) throw new Error(`The ${lang === 'py' ? 'Python (pyright)' : 'TypeScript/JavaScript'} language server is not installed. The user can install the language servers in Settings → General → Code intelligence (a download of about 60 MB), or with: comedy lsp install. Until then, use search_files and read_file.`);
  if (!srv.command && !systemNode()) throw new Error('This language server needs Node.js on this PC (nodejs.org).');
  while (clients.size >= MAX_CLIENTS) { const [k, old] = [...clients.entries()].sort((a, b) => a[1].at - b[1].at)[0]; old.client.stop(); clients.delete(k); }
  const client = new LspClient({ ...srv, root });
  c = { client, ready: client.start(), at: Date.now() };
  clients.set(key, c);
  try { await c.ready; } catch (e) { clients.delete(key); client.stop(); throw e; }
  return client;
}
export function stopLsp() { for (const c of clients.values()) c.client.stop(); clients.clear(); }

const SEV = ['', 'error', 'warning', 'info', 'hint'];
const rel = (root, uri) => { try { return path.relative(root, fileURLToPath(uri)).split(path.sep).join('/') || uri; } catch { return uri; } };
const where = (root, loc) => `${rel(root, loc.uri || loc.targetUri)}:${(loc.range || loc.targetSelectionRange || loc.targetRange).start.line + 1}:${(loc.range || loc.targetSelectionRange || loc.targetRange).start.character + 1}`;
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

// action: diagnostics | definition | references | hover | symbols | rename_preview.
export async function lspTool(dataDir, ws, args = {}) {
  const action = String(args.action || 'diagnostics');
  const root = path.resolve(ws || '.');
  const file = args.path ? path.resolve(root, String(args.path)) : '';
  if (action === 'symbols' && !file && args.query) {
    const lang = args.language === 'python' ? 'py' : 'ts';
    const c = await clientFor(dataDir, lang, root);
    const found = (await c.request('workspace/symbol', { query: String(args.query) })) || [];
    return found.length ? found.slice(0, 50).map((s) => `${s.name} (${symbolKind(s.kind)}) ${where(root, s.location)}`).join('\n') : `No symbols match "${args.query}".`;
  }
  if (!file || !fs.existsSync(file)) throw new Error('path is required: a file in the working folder.');
  const lang = langOf(file);
  if (!lang) throw new Error(`No language server for ${path.extname(file) || 'this file'} (TypeScript, JavaScript and Python are supported).`);
  const c = await clientFor(dataDir, lang, root);
  const { uri, text } = c.sync(file, LANGS[lang].id(file));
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
    return edits.length ? `Renaming to ${args.new_name} changes ${edits.length} place${edits.length === 1 ? '' : 's'} (nothing was changed yet; make these edits with edit_file or multi_edit):\n${edits.slice(0, 100).map(([u, e]) => `${rel(root, u)}:${e.range.start.line + 1}:${e.range.start.character + 1}`).join('\n')}` : 'Nothing to rename there.';
  }
  throw new Error(`Unknown action ${action}: use diagnostics, definition, references, hover, symbols or rename_preview.`);
}
const KINDS = ['', 'file', 'module', 'namespace', 'package', 'class', 'method', 'property', 'field', 'constructor', 'enum', 'interface', 'function', 'variable', 'constant', 'string', 'number', 'boolean', 'array', 'object', 'key', 'null', 'enum member', 'struct', 'event', 'operator', 'type parameter'];
const symbolKind = (k) => KINDS[k] || 'symbol';
export const _forTests = { positionOf, LspClient };
