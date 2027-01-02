// The JavaScript of a tool an AI made, on a phone (Comedy Chat). A PC runs it in a Node of its own that may do nothing
// (coderun.js); a phone's server runs in a web view and can start no program, so the closed box is the one a browser has:
//
//   a frame with an origin of its own (sandbox): nothing of the app, its files or its storage is in it, and its rules let it load
//   nothing from anywhere, so no request goes out
//   a worker in that frame: a loop without an end is stopped, and the app goes on meanwhile; ComedyPhone isn't there either
//
// The code's only way out are tools.<name>(args), answered by the server's own rules, as on a PC.
// (The same as in lib/pausable.js: this file stands alone, so that a page can load it without the server.)
function pausable(ms, end) {
  let left = ms; let since = 0; let timer = null; let held = 0; let over = false; const go = () => { since = Date.now(); timer = setTimeout(end, left); }; go();
  return { hold() { if (!over && held++ === 0) { clearTimeout(timer); left = Math.max(1, left - (Date.now() - since)); } }, go() { if (!over && held > 0 && --held === 0) go(); }, stop() { over = true; clearTimeout(timer); } };
}

const WORKER = `'use strict';
for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'navigator', 'Notification', 'RTCPeerConnection']) { try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch { /* not there */ } }
const say = self.postMessage.bind(self); const waiting = new Map(); let seq = 0; const out = [];
const fmt = (v) => { if (typeof v === 'string') return v; if (v instanceof Error) return String(v.stack || v); try { const s = JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x + 'n' : x instanceof Map ? [...x] : x instanceof Set ? [...x] : x), 2); return s === undefined ? String(v) : s; } catch { return String(v); } };
const log = (before) => (...a) => { if (out.length < 4000) out.push(before + a.map(fmt).join(' ')); };
const console = { log: log(''), info: log(''), debug: log(''), warn: log('warning: '), error: log('error: '), table: log('') };
let idle = null; const loose = new Map(); self.addEventListener('unhandledrejection', (e) => { e.preventDefault(); loose.set(e.promise, String((e.reason && e.reason.message) || e.reason)); }); self.addEventListener('rejectionhandled', (e) => loose.delete(e.promise));
const turn = () => new Promise((r) => setTimeout(r, 0)); const restOfCalls = async () => { await turn(); while (waiting.size) { await new Promise((r) => { idle = r; }); await turn(); await turn(); } idle = null; if (loose.size) { const why = [...new Set(loose.values())]; loose.clear(); throw new Error('a call without await in front of it failed: ' + why.slice(0, 5).join('; ')); } }; // (a run is over when its calls are, also those it didn't wait for: lib/coderun-host.mjs)
const ask = (name, args) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); say({ type: 'call', id, name: String(name), args: args && typeof args === 'object' ? JSON.parse(JSON.stringify(args)) : {} }); });
const tools = new Proxy({}, { get: (_, name) => (typeof name === 'string' && name !== 'then' ? (args = {}) => ask(name, args) : undefined) });
const Code = Object.getPrototypeOf(async () => {}).constructor;
self.onmessage = async ({ data: m }) => {
  if (m.type === 'result') { const w = waiting.get(m.id); waiting.delete(m.id); if (m.ok) w?.resolve(m.value === undefined ? m.output : m.value); else w?.reject(new Error(m.output)); if (!waiting.size) idle?.(); return; }
  if (m.type !== 'run') return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.min(Number(ms) || 0, 60000)));
  // The value of the last line is the result, as on a PC ("const a = 3; a * 2"). Code with its own return or await can't be read that way: nothing of it has run then, and it runs as a function.
  let began = false; Object.assign(self, { tools, console, sleep, __go: () => { began = true; } });
  try { let value; try { value = await (0, eval)('__go();' + m.code); } catch (e) { if (began || !(e instanceof SyntaxError)) throw e; value = await new Code('tools', 'console', 'sleep', m.code)(tools, console, sleep); } await restOfCalls(); say({ type: 'done', ok: true, output: out.join('\\n'), value: value === undefined ? undefined : fmt(value) }); } catch (e) { say({ type: 'done', ok: false, output: out.join('\\n'), error: String(e && e.name && e.message !== undefined ? e.name + ': ' + e.message : e) }); }
};
say({ type: 'ready' });`;
const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>
const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER).replace(/</g, '\\u003c')}], { type: 'text/javascript' })));
w.onmessage = (e) => parent.postMessage(e.data, '*'); w.onerror = (e) => { e.preventDefault(); parent.postMessage({ type: 'done', ok: false, output: '', error: String(e.message || 'it stopped') }, '*'); };
addEventListener('message', (e) => { if (e.source === parent) w.postMessage(e.data); });
</script>`;

export function createPhoneCodeRunner({ page = () => globalThis.document, view = () => globalThis.window, startMs = 60_000 } = {}) {
  const open = new Map(); // key -> stop(why)
  const stop = (key, why = 'stopped') => open.get(key)?.(why);
  return {
    // { ok, output, value, error, calls }, the same as on a PC.
    run(key, code, { timeout = 60_000, onCall = async () => { throw new Error('no tools here'); }, reset = false } = {}) {
      const doc = page(); if (!doc?.body) return Promise.reject(new Error('code can’t run here')); if (reset || open.has(key)) stop(key);
      return new Promise((resolve) => {
        const frame = doc.createElement('iframe'); frame.setAttribute('sandbox', 'allow-scripts'); frame.style.cssText = 'display:none'; frame.srcdoc = PAGE; let calls = 0; let over = false;
        const done = (r) => { if (over) return; over = true; late.stop(); view().removeEventListener('message', onMessage); frame.remove(); if (open.get(key) === quit) open.delete(key); resolve({ output: '', ...r, calls }); };
        const quit = (why) => done({ ok: false, error: why }); let late = pausable(startMs, () => quit('the code runner did not start')); const asked = async (question) => { late.hold(); try { return await question(); } finally { late.go(); } };
        async function onMessage(e) {
          if (e.source !== frame.contentWindow) return; const m = e.data || {}; const back = (x) => { if (!over) frame.contentWindow?.postMessage(x, '*'); };
          if (m.type === 'ready') { late.stop(); late = pausable(timeout, () => quit(`the code was still running after ${Math.round(timeout / 1000)} s, so it was stopped (a loop that never ends?)`)); back({ type: 'run', code: String(code) }); } else if (m.type === 'done') done({ ok: !!m.ok, output: String(m.output || ''), ...(m.value !== undefined ? { value: m.value } : {}), ...(m.error ? { error: String(m.error) } : {}) });
          else if (m.type === 'call') {
            calls++; let ok = true; let output = ''; let value;
            try { if (calls > 500) throw new Error('more than 500 tool calls in one run'); const r = await onCall(String(m.name), m.args || {}, asked); if (r && typeof r === 'object' && 'output' in r && Object.keys(r).every((k) => k === 'output' || k === 'value')) { output = String(r.output ?? ''); value = r.value; } else if (typeof r === 'string') output = r; else value = r; } catch (err) { ok = false; output = String(err?.message || err); }
            back({ type: 'result', id: m.id, ok, output, ...(value !== undefined ? { value } : {}) });
          }
        }
        open.set(key, quit); view().addEventListener('message', onMessage); doc.body.append(frame);
      });
    },
    reset: stop,
    stopAll() { for (const k of [...open.keys()]) stop(k); },
  };
}
