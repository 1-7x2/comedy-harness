// Comedy Chat's server side. The phone runs the same server.js as the PC, in a frame nobody sees: Node's modules are stood
// in for (node/), and instead of listening on a port, the server gets the page's requests handed over (page.js).
import { call } from './node/phone.js';
import { Buffer, toBase64 } from './node/buffer.js';
import { EventEmitter } from './node/events.js';
import { hand, servers } from './node/http.js';
import nodePath from './node/path.js';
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
// API keys are locked with a key that Android keeps and never gives out (lib/secrets.js).
globalThis.__comedyLock = { lock: (text) => call('lock', { text }), open: (data) => call('unlock', { data }) };
// Who opens at one of these addresses? All of them at once (lib/pclink.js looks for the PC that way).
globalThis.__comedyKnock = async (urls, ms = 3000) => { const id = call('knock', { list: urls.map((u) => new URL(u).host), ms }); for (let r; ;) { await new Promise((ok) => { start(ok, 100); }); r = call('knocked', { id }); if (r) return r.map((h) => `http://${h}`); } };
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
const ask = ({ method, url, headers = {}, body = null, signal }) => hand(server, { method, url, headers: { ...headers, host: `127.0.0.1:${PORT}` }, body, signal });
const wait = (ms) => new Promise((r) => { start(r, ms); });
// The answer to a tag's request, handed to Android piece by piece (Given in Net.java).
async function give(id, url) {
  try { const a = await ask({ method: 'GET', url, headers: {} }); if (a.status !== 200) throw new Error(`HTTP ${a.status}`); const from = a.body.getReader(); for (;;) { const { done, value } = await from.read(); if (done) break; for (let i = 0; i < value.length; i += 262144) call('give', { id, data: toBase64(value.subarray(i, i + 262144)) }); } call('give', { id, end: true }); } catch (e) { call('give', { id, end: true, error: String(e.message) }); }
}
// Android's window asks where the file goes; only then is it read, and written there.
async function save(name, open) {
  const id = call('savePick', { name }); let at; while ((at = call('savePicked', { id })) === null) await wait(200); if (!at.name) return { saved: false, name, path: '' };
  try { const r = await open(); if (!r.ok) throw new Error(`HTTP ${r.status}`); const from = r.body.getReader(); for (;;) { const { done, value } = await from.read(); if (done) break; for (let i = 0; i < value.length; i += 524288) { call('saveWrite', { id, data: toBase64(value.subarray(i, i + 524288)) }); await wait(0); } } call('saveEnd', { id }); return { saved: true, name: at.name, path: '' }; }
  catch (e) { console.error(e); try { call('saveEnd', { id, failed: true }); } catch { /* gone */ } return { saved: false, name, path: '', failed: true }; }
}
// ---- what a phone does with a file or a text instead of a folder (public/phoneways.js). Android's side: Files.java, Work.java.
const PIECE = 524288; const OURS = [`${me.home}/files/`, `${me.tmp}/share/`]; const own1 = (p) => { const r = nodePath.resolve(String(p || '')); if (!OURS.some((d) => r.startsWith(d))) throw new Error('not a file of the app'); return r; };
const pieces = (filePath) => { const safe = own1(filePath); const { size } = call('stat', { path: safe }); let at = 0; return new Response(new ReadableStream({ async pull(c) { if (at >= size) { c.close(); return; } const part = Buffer.from(call('read', { path: safe, from: at, len: PIECE }), 'base64'); at += part.length; if (!part.length) { c.close(); return; } c.enqueue(new Uint8Array(part)); await wait(0); } })); };
// how: 'open' | 'share' | 'save'. -> { done } or { done: false } (no app takes it), or what save() says
async function file(path, name, how) { return how === 'save' ? save(name, async () => pieces(path)) : { done: call('hand', { path: own1(path), how }) }; }
// A picture on the page, or a text
let shareSeq = 0;
async function share({ url = '', name = 'file', text = '' }) {
  if (!url) return { done: call('shareText', { text }) }; const r = await own(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); const all = new Uint8Array(await r.arrayBuffer());
  const dir = `${me.tmp}/share/out-${Date.now()}-${++shareSeq}`; call('mkdir', { path: dir, recursive: true }); const safeName = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_').trim() || 'file'; const path = `${dir}/${safeName}`; call('write', { path, flag: 'w', data: '' }); for (let i = 0; i < all.length; i += PIECE) { call('write', { path, flag: 'a', data: toBase64(all.subarray(i, i + PIECE)) }); await wait(0); }
  return { done: call('hand', { path, how: 'share' }) };
}
// A page the server made (its preview address), into Android's print window: "Save as PDF" is there.
async function print(url, title) { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); call('print', { title, html: await r.text() }); }
async function working(on, { title = '', text = '', chat = '' } = {}) { call('work', { on, title, text, chat }); } async function tell(note) { call('notify', note); }
async function taken({ path, name, type }) { const bytes = await pieces(path).arrayBuffer(); call('unlink', { path }); return new Blob([bytes], { type }); }
// The phone's own voices (lib/media/sound/speech.js)
const answered = async (what, d, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = call(what, d); if (v !== null) return v; } throw new Error('The phone’s speech gave no answer in time'); };
async function internet() { return { done: call('internet') }; } // Android's internet settings (public/phoneoffline.js)
async function up(words) { call('up', words); } // the page is there (public/phoneways.js)
async function language(lang) { call('language', { lang }); } // (what Android writes in the app is in it, too)
globalThis.__comedyVoice = { list: () => answered('voices', {}, 15000), say: async ({ text, rate, id, file: path }) => { const wrong = await answered('said', { id: call('speak', { text, rate, voice: id, path }) }, 120000); if (wrong) throw new Error(`The phone could not say "${text.slice(0, 60)}": ${wrong}`); } };
window.parent.__comedyEngine({ ask, give, save, file, share, working, tell, taken, print, up, language, internet }, Math.round(performance.now() - began));
