// Comedy Chat's server side. The phone runs the same server.js as the PC, in a frame nobody sees: Node's modules are stood
// in for (node/), and instead of listening on a port, the server gets the page's requests handed over (page.js).
import { call } from './node/phone.js';
import { Buffer } from './node/buffer.js';
import { EventEmitter } from './node/events.js';
import { hand, servers } from './node/http.js';
import { outside } from './node/web.js';

const PORT = 7777; const me = call('device'); const data = `${me.home}/data`; const began = performance.now();
const process = Object.assign(new EventEmitter(), {
  platform: 'linux', arch: me.arch, pid: 1, ppid: 0, title: 'comedy', version: 'v24.0.0', versions: { node: '24.0.0', android: me.release }, release: { name: 'node' }, execPath: '/app/node', execArgv: [], argv: ['/app/node', '/app/server.js'], exitCode: 0,
  env: {
    HOME: me.home, TMPDIR: me.tmp, PATH: '', LANG: navigator.language.replace('-', '_'), COMEDY_PHONE: '1', COMEDY_PORT: String(PORT), COMEDY_DATA: data, COMEDY_OUTPUT_DIR: `${me.home}/files`, COMEDY_SETUP_FIRST: '0', COMEDY_NO_REVEAL: '1',
    COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_LSP_WARM: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_OBSIDIAN_DATA_BASE: `${me.home}/none`, ...(globalThis.__phoneEnv || {}),
  },
  cwd: () => me.home, chdir() {}, uptime: () => (performance.now() - began) / 1000, umask: () => 0o22, getuid: () => 10000, getgid: () => 10000, geteuid: () => 10000,
  nextTick: (f, ...a) => queueMicrotask(() => f(...a)), hrtime: Object.assign((from) => { const t = performance.now(); const s = Math.floor(t / 1000); const n = Math.floor((t % 1000) * 1e6); return from ? [s - from[0] - (n < from[1] ? 1 : 0), (n - from[1] + 1e9) % 1e9] : [s, n]; }, { bigint: () => BigInt(Math.floor(performance.now() * 1e6)) }),
  memoryUsage: Object.assign(() => ({ rss: 0, heapTotal: 0, heapUsed: performance.memory?.usedJSHeapSize || 0, external: 0, arrayBuffers: 0 }), { rss: () => 0 }), cpuUsage: () => ({ user: 0, system: 0 }), resourceUsage: () => ({}),
  kill: () => { throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH', syscall: 'kill' }); }, exit: (code) => { console.error(`The server asked to end (${code ?? 0}).`); }, abort() {}, emitWarning: (w) => console.warn(String(w)),
  stdout: { isTTY: false, columns: 80, write: (s) => { console.log(String(s).trimEnd()); return true; }, on() {}, once() {} }, stderr: { isTTY: false, write: (s) => { console.error(String(s).trimEnd()); return true; }, on() {}, once() {} }, stdin: { isTTY: false, on() {}, once() {}, resume() {}, pause() {}, setEncoding() {} },
});
// Node's timers can be told not to keep the program open: here there is nothing to keep, but they are objects then.
class Timer { constructor(id, again) { this.id = id; this.again = again; } ref() { return this; } unref() { return this; } hasRef() { return false; } refresh() { return this; } close() { (this.again ? stopEvery : stop)(this.id); return this; } [Symbol.toPrimitive]() { return this.id; } [Symbol.dispose]() { this.close(); } }
const start = globalThis.setTimeout.bind(globalThis); const stop = globalThis.clearTimeout.bind(globalThis); const every = globalThis.setInterval.bind(globalThis); const stopEvery = globalThis.clearInterval.bind(globalThis);
const id = (t) => (t instanceof Timer ? t.id : t);
Object.assign(globalThis, {
  global: globalThis, process, Buffer,
  setTimeout: (f, ms, ...a) => new Timer(start(f, Math.min(ms || 0, 2 ** 31 - 1), ...a), false), clearTimeout: (t) => stop(id(t)), setInterval: (f, ms, ...a) => new Timer(every(f, ms, ...a), true), clearInterval: (t) => stopEvery(id(t)), setImmediate: (f, ...a) => new Timer(start(f, 0, ...a), false), clearImmediate: (t) => stop(id(t)),
});
const own = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input), location.href);
  if (url.origin === location.origin) return own(input, init);
  const here = /^(127\.0\.0\.1|localhost)$/.test(url.hostname) && servers.get(Number(url.port) || 80); // the server asking itself
  if (here) { const r = await hand(here, { method: init?.method || 'GET', url: url.pathname + url.search, headers: { host: url.host, ...Object.fromEntries(new Headers(init?.headers || {})) }, body: init?.body == null ? null : new Uint8Array(await new Response(init.body).arrayBuffer()), signal: init?.signal }); return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: r.headers }); }
  return outside(input, init);
};

await import('/engine/server.js'); // (read already: android/files.mjs puts all of it in one file)
const server = servers.get(PORT); if (!server) throw new Error('The server didn’t start.');
// The page's side: a request in, { status, headers, body } out.
export const ask = ({ method, url, headers = {}, body = null, signal }) => hand(server, { method, url, headers: { ...headers, host: `127.0.0.1:${PORT}` }, body, signal });
window.parent.__comedyEngine(ask, Math.round(performance.now() - began));
