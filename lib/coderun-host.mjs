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
  // tools.read_file({ path }): every tool by its full name (mcp_<server>_<tool> and rea_<tool> too).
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
const BUILTINS = new Set(Object.keys(sandbox));
const BUILTIN_DESCS = Object.fromEntries([...BUILTINS].map((k) => [k, Object.getOwnPropertyDescriptor(sandbox, k)]));
const restoreBuiltins = () => {
  for (const [k, d] of Object.entries(BUILTIN_DESCS)) {
    try { Object.defineProperty(sandbox, k, d); } catch { /* ignore */ }
  }
};
vm.createContext(sandbox, { name: 'run_code', codeGeneration: { strings: true, wasm: false } });
const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`the code was still running after ${Math.round(ms / 1000)} s`)), ms); })]).finally(() => clearTimeout(t)); };

const NO_REQUIRE_MSG = 'require() is not available in run_code: use the built-in globals (tools.<name>, servers.<server>.<tool>, fs, store, load, importSkill) instead.';
const NO_IMPORT_MSG = 'import statements are not available in run_code: use the built-in globals (tools.<name>, servers.<server>.<tool>, fs, store, load, importSkill) instead.';
const STMT_KW = /^(?:const|let|var|function|async\s+function|class|if|for|while|do|switch|try|throw|return|break|continue|debugger|import|export)\b/;
const REGEX_AFTER = new Set(['', '(', '[', '{', ',', ';', ':', '?', '=', '!', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>', '=>', 'return', 'throw', 'case', 'in', 'of', 'typeof', 'void', 'delete', 'await', 'yield', 'new', 'else', 'do']);
const CONT_START = /^(?:[+*/%.,?:&|^=<>!]|&&|\|\||\?\?|=>|-[^>])/;
const CONT_END = /(?:[+\-*/%.,?:&|^=([]|&&|\|\||\?\?|=>)$/;
const isIdStart = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
const isIdPart = (c) => isIdStart(c) || (c >= '0' && c <= '9');

// Scan top-level JS tokens while skipping comments, strings, templates (with nested ${}) and regex literals (T61).
function analyzeTopLevel(code) {
  const n = code.length;
  const cuts = [0];
  const declared = new Set();
  let hasTopReturn = false;
  let hasTopImport = false;
  let paren = 0; let brace = 0; let bracket = 0;
  const tplStack = []; // brace depths where template ${ ... } began
  let prev = '';
  let stmtStart = true;

  const skipWs = (i) => {
    while (i < n) {
      const c = code[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue; }
      if (c === '/' && code[i + 1] === '/') { i += 2; while (i < n && code[i] !== '\n') i++; continue; }
      if (c === '/' && code[i + 1] === '*') { i += 2; while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
      break;
    }
    return i;
  };
  const readId = (i) => {
    let j = i;
    while (j < n && isIdPart(code[j])) j++;
    return [code.slice(i, j), j];
  };
  const parsePattern = (i) => {
    i = skipWs(i);
    if (i >= n) return i;
    if (code[i] === '{') {
      i++;
      while (i < n) {
        i = skipWs(i);
        if (code[i] === '}') return i + 1;
        if (code.slice(i, i + 3) === '...') { i = parsePattern(i + 3); }
        else if (code[i] === '[') {
          let d = 1; i++;
          while (i < n && d > 0) { if (code[i] === '[') d++; else if (code[i] === ']') d--; i++; }
          i = skipWs(i);
          if (code[i] === ':') i = parsePattern(i + 1);
        } else if (code[i] === '"' || code[i] === "'") {
          const q = code[i++]; while (i < n && code[i] !== q) { if (code[i] === '\\') i++; i++; } i++;
          i = skipWs(i);
          if (code[i] === ':') i = parsePattern(i + 1);
        } else if (isIdStart(code[i])) {
          const [id, next] = readId(i); i = skipWs(next);
          if (code[i] === ':') i = parsePattern(i + 1);
          else declared.add(id);
        } else break;
        i = skipWs(i);
        if (code[i] === '=') i = skipInit(i + 1, '}');
        i = skipWs(i);
        if (code[i] === ',') i++;
        else if (code[i] === '}') return i + 1;
        else break;
      }
      return i;
    }
    if (code[i] === '[') {
      i++;
      while (i < n) {
        i = skipWs(i);
        if (code[i] === ']') return i + 1;
        if (code[i] === ',') { i++; continue; }
        if (code.slice(i, i + 3) === '...') i = parsePattern(i + 3);
        else i = parsePattern(i);
        i = skipWs(i);
        if (code[i] === '=') i = skipInit(i + 1, ']');
        i = skipWs(i);
        if (code[i] === ',') i++;
        else if (code[i] === ']') return i + 1;
        else break;
      }
      return i;
    }
    if (isIdStart(code[i])) {
      const [id, next] = readId(i);
      declared.add(id);
      return next;
    }
    return i;
  };
  const skipInit = (i, endCh) => {
    let p = 0; let b = 0; let k = 0;
    while (i < n) {
      const c = code[i];
      if (c === '"' || c === "'" || c === '`') {
        const q = c; i++;
        while (i < n && code[i] !== q) { if (code[i] === '\\') i++; i++; }
        i++; continue;
      }
      if (c === '/' && code[i + 1] === '/') { while (i < n && code[i] !== '\n') i++; continue; }
      if (c === '/' && code[i + 1] === '*') { i += 2; while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
      if (c === '(') p++; else if (c === ')') { if (!p) break; p--; }
      else if (c === '[') k++; else if (c === ']') { if (!k && endCh === ']') break; if (k) k--; }
      else if (c === '{') b++; else if (c === '}') { if (!b && endCh === '}') break; if (b) b--; }
      else if (!p && !b && !k && (c === ',' || c === ';' || (!endCh && c === '\n'))) break;
      i++;
    }
    return i;
  };
  const scanDeclList = (i) => {
    while (i < n) {
      i = parsePattern(i);
      i = skipWs(i);
      if (code[i] === '=') i = skipInit(i + 1, '');
      i = skipWs(i);
      if (code[i] === ',') { i++; continue; }
      break;
    }
  };

  for (let i = 0; i < n; ) {
    const c = code[i];
    const top = paren === 0 && brace === 0 && bracket === 0 && tplStack.length === 0;
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\n') { i++; if (top) cuts.push(i); continue; }
    if (c === '/' && code[i + 1] === '/') { i += 2; while (i < n && code[i] !== '\n') i++; continue; }
    if (c === '/' && code[i + 1] === '*') { i += 2; while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'") {
      i++; while (i < n && code[i] !== c) { if (code[i] === '\\') i++; i++; } i++;
      prev = 'str'; stmtStart = false; continue;
    }
    if (c === '`') {
      i++;
      while (i < n && code[i] !== '`') {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '$' && code[i + 1] === '{') { tplStack.push(brace); brace++; i += 2; prev = '{'; break; }
        i++;
      }
      if (code[i] === '`') { i++; prev = 'str'; stmtStart = false; }
      continue;
    }
    if (c === '/' && REGEX_AFTER.has(prev)) {
      i++; let inClass = false;
      while (i < n && (inClass || code[i] !== '/')) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '[') inClass = true; else if (code[i] === ']') inClass = false;
        if (code[i] === '\n') break;
        i++;
      }
      if (code[i] === '/') { i++; while (i < n && /[a-z]/i.test(code[i])) i++; }
      prev = 're'; stmtStart = false; continue;
    }
    if (c === '{') { brace++; prev = '{'; stmtStart = true; i++; continue; }
    if (c === '}') {
      if (tplStack.length && brace - 1 === tplStack.at(-1)) {
        tplStack.pop(); brace--; i++;
        while (i < n && code[i] !== '`') {
          if (code[i] === '\\') { i += 2; continue; }
          if (code[i] === '$' && code[i + 1] === '{') { tplStack.push(brace); brace++; i += 2; prev = '{'; break; }
          i++;
        }
        if (code[i] === '`') { i++; prev = 'str'; stmtStart = false; }
        continue;
      }
      if (brace > 0) brace--;
      i++; prev = '}';
      if (paren === 0 && brace === 0 && bracket === 0 && tplStack.length === 0) { cuts.push(i); stmtStart = true; }
      continue;
    }
    if (c === '(') { paren++; prev = '('; stmtStart = false; i++; continue; }
    if (c === ')') { if (paren > 0) paren--; prev = ')'; stmtStart = false; i++; continue; }
    if (c === '[') { bracket++; prev = '['; stmtStart = false; i++; continue; }
    if (c === ']') { if (bracket > 0) bracket--; prev = ']'; stmtStart = false; i++; continue; }
    if (c === ';') { i++; prev = ';'; if (top) { cuts.push(i); stmtStart = true; } continue; }
    if (c === '=' && code[i + 1] === '>') { i += 2; prev = '=>'; stmtStart = false; continue; }
    if (isIdStart(c)) {
      const [id, next] = readId(i);
      const afterDot = prev === '.';
      if (top && !afterDot) {
        if (id === 'return') hasTopReturn = true;
        else if (id === 'import' && stmtStart) {
          const j = skipWs(next);
          if (code[j] !== '(' && code[j] !== '.') hasTopImport = true;
        } else if (id === 'const' || id === 'let' || id === 'var') {
          scanDeclList(next);
        } else if (id === 'function' || id === 'class') {
          let j = skipWs(next);
          if (id === 'function' && code[j] === '*') j = skipWs(j + 1);
          if (j < n && isIdStart(code[j])) declared.add(readId(j)[0]);
        }
      }
      prev = id; stmtStart = false; i = next; continue;
    }
    prev = c; stmtStart = false; i++;
  }
  return { cuts, declared, hasTopReturn, hasTopImport };
}

function buildScript(code) {
  const { cuts, declared, hasTopReturn, hasTopImport } = analyzeTopLevel(code);
  if (hasTopImport) throw new Error(NO_IMPORT_MSG);
  const names = [...declared].filter((k) => !BUILTINS.has(k));
  // What a run declares stays for the next one, and it is the same variable, not a copy of its value: after "let count = 0; function inc() { count++; }"
  // the next run's "inc(); inc(); count" gave 0. (void: one that was never reached, after an early return, is left out.)
  const saveBody = names.map((k) => `try { void ${k}; Object.defineProperty(globalThis, ${JSON.stringify(k)}, { configurable: true, enumerable: true, get: () => ${k}, set: (v) => { ${k} = v; } }); } catch {}`).join(' ');
  const wrap = (body) => `(async () => {\nlet __ch_commit_7f3a;\nlet __ch_err_7f3a = false;\ntry {\n__ch_commit_7f3a = () => { ${saveBody} };\n${body}\n} catch (e) { __ch_err_7f3a = true; throw e; } finally { if (!__ch_err_7f3a && __ch_commit_7f3a) __ch_commit_7f3a(); }\n})()`;
  const opts = { filename: 'code.js', lineOffset: -5 };

  // Auto-return the last top-level expression (works for both sync and await) when there is no top-level return.
  if (!hasTopReturn) {
    for (let k = cuts.length - 1; k >= 0; k--) {
      const pos = cuts[k];
      const tail = code.slice(pos).trim();
      if (!tail || /^\/\/|^\/\*[\s\S]*\*\/$/.test(tail)) continue;
      const head = code.slice(0, pos);
      const headTrim = head.trimEnd();
      if (pos > 0 && headTrim && !/[;}]$/.test(headTrim) && (CONT_END.test(headTrim) || CONT_START.test(tail))) continue;
      if (STMT_KW.test(tail)) break;
      const expr = tail.replace(/;+\s*$/, '');
      if (!expr) continue;
      try {
        return new vm.Script(wrap(`${head}\nreturn (\n${expr}\n);`), opts);
      } catch { /* try an earlier statement boundary */ }
    }
  }
  try {
    return new vm.Script(wrap(code), opts);
  } catch (e) {
    if (e?.name === 'SyntaxError' && /Cannot use import statement/i.test(e.message)) throw new Error(NO_IMPORT_MSG);
    throw e;
  }
}

process.on('message', async (m) => {
  if (m?.type === 'result') {
    const w = waiting.get(m.id); waiting.delete(m.id); if (!w) return;
    if (m.ok) w.resolve(m.value !== undefined ? m.value : m.output); else w.reject(new Error(m.output));
    return;
  }
  if (m?.type !== 'run') return;
  out = [];
  info = m.info || {};
  const prevKeys = new Map(Object.keys(sandbox).filter((k) => !BUILTINS.has(k)).map((k) => [k, Object.getOwnPropertyDescriptor(sandbox, k)])); const before = new Map([...prevKeys.keys()].map((k) => { try { return [k, sandbox[k]]; } catch { return [k, undefined]; } }));
  try {
    const code = String(m.code || '');
    const script = buildScript(code);
    let value = script.runInContext(sandbox, { timeout: m.timeout, displayErrors: false });
    if (value && typeof value.then === 'function') value = await withTimeout(value, m.timeout);
    restoreBuiltins();
    send({ type: 'done', id: m.id, ok: true, output: out.join('\n'), value: value === undefined ? undefined : fmt(value) });
  } catch (e) {
    // Roll back any globals modified or added during a failed run, and always keep built-ins intact (T61).
    for (const k of Object.keys(sandbox)) {
      if (BUILTINS.has(k)) continue;
      if (!prevKeys.has(k)) { try { delete sandbox[k]; } catch { /* ignore */ } }
    }
    for (const [k, d] of prevKeys) {
      try { Object.defineProperty(sandbox, k, d); if (!Object.is(sandbox[k], before.get(k))) sandbox[k] = before.get(k); } catch { /* a constant */ }
    }
    restoreBuiltins();
    const rawMsg = String(e?.stack || e);
    const errText = e?.name === 'ReferenceError' && /\brequire is not defined\b/.test(String(e?.message || rawMsg))
      ? `${NO_REQUIRE_MSG}\n${rawMsg.split('\n')[0]}`
      : rawMsg.split('\n').filter((l) => !/node:internal|coderun-host/.test(l)).slice(0, 8).join('\n');
    send({ type: 'done', id: m.id, ok: false, output: out.join('\n'), error: errText });
  }
});
send({ type: 'ready' });
