// The process run_code's JavaScript runs in (lib/coderun.js starts it): Node with --permission and nothing allowed
// but reading this file, so the code has no file, process or network access of its own. Its only way out is
// tools.<name>(args), which asks the app (and the app's approval rules decide). Variables stay between runs.
import vm from 'node:vm';
import util from 'node:util';

const send = (m) => process.send(m);
let seq = 0;
const waiting = new Map();
let out = [];
const fmt = (v) => (typeof v === 'string' ? v : util.inspect(v, { depth: 4, breakLength: 120, maxArrayLength: 200, maxStringLength: 20000 }));
const logTo = (prefix) => (...a) => { out.push(`${prefix}${a.map(fmt).join(' ')}`); if (out.length > 2000) out = out.slice(-1000); };
const callTool = (name, args) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); send({ type: 'call', id, name: String(name), args: args && typeof args === 'object' ? args : {} }); });
const sandbox = {
  console: { log: logTo(''), info: logTo(''), warn: logTo('warning: '), error: logTo('error: '), table: (x) => logTo('')(x) },
  tools: new Proxy({}, { get: (_, name) => (typeof name === 'string' ? (args = {}) => callTool(name, args) : undefined) }),
  setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone, atob, btoa,
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(Number(ms) || 0, 60000))),
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox, { name: 'run_code', codeGeneration: { strings: true, wasm: false } });
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`the code was still running after ${Math.round(ms / 1000)} s`)), ms))]);

process.on('message', async (m) => {
  if (m?.type === 'result') { const w = waiting.get(m.id); waiting.delete(m.id); if (!w) return; if (m.ok) w.resolve(m.output); else w.reject(new Error(m.output)); return; }
  if (m?.type !== 'run') return;
  out = [];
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
