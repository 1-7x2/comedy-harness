// The process run_code's JavaScript runs in (lib/coderun.js starts it): Node with --permission and nothing allowed
// but reading this file, so the code has no file, process or network access of its own. Its only ways out are
// tools.<name>(args) / servers.<server>.<tool>(args), which ask the app (and the app's approval rules decide), and the
// app's code-mode services (fs on servers/, workspace/ and skills/; tool search; store; skills; lib/codemode.js).
// Variables stay between runs.
import vm from 'node:vm';
import util from 'node:util';

const send = (m) => process.send(m);
let seq = 0;
const waiting = new Map();
let out = [];
let info = {};
const fmt = (v) => (typeof v === 'string' ? v : util.inspect(v, { depth: 4, breakLength: 120, maxArrayLength: 200, maxStringLength: 20000 }));
const logTo = (prefix) => (...a) => { out.push(`${prefix}${a.map(fmt).join(' ')}`); if (out.length > 4000) out = out.slice(-2000); };
// A request to the app: a tool call ({ type: 'call', name }) or a code-mode service ({ type: 'svc', op }).
const ask = (msg) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); send({ ...msg, id }); });
const callTool = (name, args) => ask({ type: 'call', name: String(name), args: args && typeof args === 'object' ? args : {} });
const svc = (op, args = {}) => ask({ type: 'svc', op, args });

// export … in a saved skill becomes exports.… (the code runs as the body of a function, where import/export can't).
function skillModule(src) {
  const names = [];
  let code = String(src).replace(/^\s*import\s.+$/gm, (l) => { throw new Error(`skills can't import (${l.trim().slice(0, 60)}): load other skills with importSkill() inside a function`); });
  code = code.replace(/\bexport\s+default\s+/g, 'exports.default = ');
  code = code.replace(/\bexport\s+((?:async\s+)?function\s*\*?\s*|class\s+|const\s+|let\s+|var\s+)([A-Za-z_$][\w$]*)/g, (_, kw, n) => { names.push(n); return `${kw}${n}`; });
  code = code.replace(/\bexport\s*\{([^}]*)\};?/g, (_, list) => list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b] = x.split(/\s+as\s+/); return `exports.${(b || a).trim()} = ${a.trim()};`; }).join(' '));
  return `${code}\n${names.map((n) => `exports.${n} = ${n};`).join('\n')}`;
}

const sandbox = {
  console: { log: logTo(''), info: logTo(''), warn: logTo('warning: '), error: logTo('error: '), table: (x) => logTo('')(x) },
  // tools.read_file({ path }) — every tool by its full name (mcp_<server>_<tool> and rea_<tool> too).
  tools: new Proxy({}, { get: (_, name) => (typeof name === 'string' && name !== 'then' ? (args = {}) => callTool(name, args) : undefined) }),
  // servers.github.create_issue({ … }), servers.rea.binary_overview({ … }), servers.builtin.read_file({ … })
  servers: new Proxy({}, { get: (_, server) => (typeof server === 'string' && server !== 'then'
    ? new Proxy({}, { get: (__, tool) => (typeof tool === 'string' && tool !== 'then' ? (args = {}) => callTool(`${server}/${tool}`, args) : undefined) })
    : undefined) }),
  // The code's own files: servers/ (read-only, the tool definitions), workspace/ and skills/ (kept between runs).
  fs: Object.freeze({
    ls: (p = '') => svc('fs', { op: 'ls', path: p }),
    read: (p) => svc('fs', { op: 'read', path: p }),
    readJson: async (p) => JSON.parse(await svc('fs', { op: 'read', path: p })),
    write: (p, content) => svc('fs', { op: 'write', path: p, content }),
    append: (p, content) => svc('fs', { op: 'append', path: p, content }),
    exists: (p) => svc('fs', { op: 'exists', path: p }),
    rm: (p) => svc('fs', { op: 'rm', path: p }),
  }),
  // Progressive disclosure: find tools, then read only the definitions needed.
  searchTools: (query = '', opts = {}) => svc('search', { query: String(query), ...(typeof opts === 'string' ? { detail: opts } : opts) }),
  describeTool: (name) => svc('describe', { name: String(name) }),
  listServers: () => svc('servers'),
  get ALL_TOOLS() { return info.allTools || []; },
  // Small values kept between runs (and chats of this project).
  store: (key, value) => svc('store', { key: String(key), value }),
  load: (key) => svc('load', { key: String(key) }),
  // Reusable functions: saveSkill('save-sheet-as-csv', code, 'what it does'); const m = await importSkill('save-sheet-as-csv').
  saveSkill: (name, code, description = '') => svc('saveSkill', { name, code: typeof code === 'function' ? `export ${code.toString()}` : String(code ?? ''), description: String(description || '') }),
  listSkills: () => svc('listSkills'),
  importSkill: async (name) => {
    const src = await svc('readSkill', { name: String(name) });
    const fn = new vm.Script(`(async (exports) => {\n${skillModule(src)}\nreturn exports;\n})`, { filename: `skills/${name}/index.js`, lineOffset: -1 }).runInContext(sandbox);
    return fn({});
  },
  json: (t) => { try { return typeof t === 'string' ? JSON.parse(t) : t; } catch { return undefined; } },
  setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone, atob, btoa,
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(Number(ms) || 0, 60000))),
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox, { name: 'run_code', codeGeneration: { strings: true, wasm: false } });
const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`the code was still running after ${Math.round(ms / 1000)} s`)), ms); })]).finally(() => clearTimeout(t)); };

process.on('message', async (m) => {
  if (m?.type === 'result') {
    const w = waiting.get(m.id); waiting.delete(m.id); if (!w) return;
    if (m.ok) w.resolve(m.value !== undefined ? m.value : m.output); else w.reject(new Error(m.output));
    return;
  }
  if (m?.type !== 'run') return;
  out = [];
  info = m.info || {};
  try {
    const code = String(m.code || '');
    // Code with await runs as the body of an async function (return gives the value); other code as a script,
    // whose last expression is the value and whose top-level names stay for the next run.
    // A top-level return or await only parses inside a function, so such code is wrapped.
    let script;
    try { script = new vm.Script(code, { filename: 'code.js' }); } catch (e) {
      if (!(e instanceof SyntaxError) || !/Illegal return|await is only valid|Unexpected reserved word|Unexpected identifier/.test(e.message)) throw e;
      script = new vm.Script(`(async () => {\n${code}\n})()`, { filename: 'code.js', lineOffset: -1 });
    }
    let value = script.runInContext(sandbox, { timeout: m.timeout, displayErrors: false });
    if (value && typeof value.then === 'function') value = await withTimeout(value, m.timeout);
    send({ type: 'done', id: m.id, ok: true, output: out.join('\n'), value: value === undefined ? undefined : fmt(value) });
  } catch (e) {
    send({ type: 'done', id: m.id, ok: false, output: out.join('\n'), error: String(e?.stack || e).split('\n').filter((l) => !/node:internal|coderun-host/.test(l)).slice(0, 8).join('\n') });
  }
});
send({ type: 'ready' });
