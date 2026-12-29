// Node's http. A server here has no port: the page in the same app hands its requests over (engine.js), and gets the answer
// as it is written. A request to the outside goes through Android (web.js).
import { EventEmitter } from './events.js';
import { Buffer } from './buffer.js';
import { Readable, Writable } from './stream.js';
import { outside } from './web.js';
export const STATUS_CODES = { 200: 'OK', 201: 'Created', 204: 'No Content', 206: 'Partial Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 413: 'Payload Too Large', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' };
export const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'];
export const servers = new Map(); // port -> the server that "listens" there

export class ServerResponse extends Writable {
  constructor(req, answer) {
    super({ highWaterMark: 1024 * 1024 }); this.req = req; this.statusCode = 200; this.headersSent = false; this.head = Object.create(null); this.answer = answer; this.quietly = true; this.socket = req.socket;
    this.body = new ReadableStream({ start: (c) => { this.to = c; }, pull: () => { this.room?.(); }, cancel: () => { this.gone = true; this.destroy(); } }, { highWaterMark: 1024 * 1024, size: (c) => c.length });
  }
  setHeader(k, v) { this.head[String(k).toLowerCase()] = v; return this; } getHeader(k) { return this.head[String(k).toLowerCase()]; } getHeaders() { return { ...this.head }; } hasHeader(k) { return String(k).toLowerCase() in this.head; } removeHeader(k) { delete this.head[String(k).toLowerCase()]; }
  writeHead(code, a, b) { const h = typeof a === 'string' ? b : a; this.statusCode = code; for (const [k, v] of Object.entries(h || {})) if (v !== undefined) this.setHeader(k, v); this.flushHeaders(); return this; }
  flushHeaders() { if (this.headersSent) return; this.headersSent = true; this.answer({ status: this.statusCode, headers: Object.entries(this.head).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, String(x)]) : [[k, String(v)]])), body: this.body }); }
  _write(c, e, done) { this.flushHeaders(); if (this.gone) { done(); return; } this.to.enqueue(new Uint8Array(c)); if (this.to.desiredSize > 0) done(); else this.room = () => { this.room = null; done(); }; }
  _final(done) { this.flushHeaders(); if (!this.gone) { try { this.to.close(); } catch { /* the page left */ } } done(); }
  _destroy(e, done) { if (!this.writableFinished && !this.gone) { this.flushHeaders(); try { this.to.error(e || new Error('The connection was closed')); } catch { /* closed already */ } } this.room?.(); done(null); }
  setTimeout() { return this; } writeContinue() {}
}
class Server extends EventEmitter {
  constructor(handler) { super(); if (handler) this.on('request', handler); this.listening = false; }
  listen(port, host, done) { if (port && typeof port === 'object') ({ port, host } = port); const f = [port, host, done].find((x) => typeof x === 'function'); let p = Number(port) || 0; if (!p) { p = 49152; while (servers.has(p)) p++; } this.port = p; servers.set(p, this); this.listening = true; if (f) this.once('listening', f); setTimeout(() => this.emit('listening'), 0); return this; }
  address() { return this.listening ? { address: '127.0.0.1', family: 'IPv4', port: this.port } : null; }
  close(done) { servers.delete(this.port); this.listening = false; setTimeout(() => { done?.(); this.emit('close'); }, 0); return this; }
  closeAllConnections() {} closeIdleConnections() {} setTimeout() { return this; } ref() { return this; } unref() { return this; }
}
export const createServer = (a, b) => new Server(typeof a === 'function' ? a : b);
// One request of the page to a server here: { method, url, headers, body } -> { status, headers, body (a stream) }
export function hand(server, { method = 'GET', url, headers = {}, body, signal }) {
  return new Promise((resolve) => {
    const req = Object.assign(Readable.from(body?.length ? [Buffer.from(body)] : []), { method, url, headers, rawHeaders: Object.entries(headers).flat(), httpVersion: '1.1', complete: true, socket: { remoteAddress: '127.0.0.1', remotePort: 1, encrypted: false, on() {}, once() {}, off() {}, setTimeout() {}, destroy() {} } }); req.connection = req.socket; req.autoDestroy = false; req.quietly = true;
    const res = new ServerResponse(req, resolve);
    signal?.addEventListener('abort', () => { req.destroy(); res.gone = true; res.destroy(); }, { once: true });
    try { server.emit('request', req, res); } catch (e) { console.error(e); res.statusCode = 500; res.end(String(e.message)); }
  });
}

class ClientRequest extends Writable {
  constructor(url, o, done) { super({ highWaterMark: 1024 * 1024 }); this.url = url; this.o = o; this.parts = []; this.ac = new AbortController(); this.autoDestroy = false; if (done) this.once('response', done); if (o.timeout) this.setTimeout(o.timeout); if (o.signal?.aborted) { this.ac.abort(o.signal.reason); queueMicrotask(() => this.destroy(o.signal.reason || new Error('The operation was aborted'))); } else o.signal?.addEventListener('abort', () => this.destroy(o.signal.reason), { once: true }); }
  _write(c, e, done) { this.parts.push(c); done(); }
  _final(done) { done(); this.go(); }
  setTimeout(ms, f) { if (f) this.once('timeout', f); clearTimeout(this.clock); this.clock = setTimeout(() => this.emit('timeout'), ms); return this; }
  setHeader(k, v) { (this.o.headers ||= {})[k] = v; } setNoDelay() {} setSocketKeepAlive() {} flushHeaders() {}
  async go() {
    if (this.destroyed || this.o.signal?.aborted) return;
    try {
      let ip = ''; if (this.o.lookup) ip = await new Promise((ok, no) => { this.o.lookup(this.url.hostname, { all: false }, (e, a) => (e ? no(e) : ok(Array.isArray(a) ? a[0].address : a))); });
      const r = await outside(this.url.href, { method: this.o.method || 'GET', headers: this.o.headers || {}, body: this.parts.length ? Buffer.concat(this.parts) : undefined, signal: this.ac.signal, redirect: 'manual', ip }); clearTimeout(this.clock);
      const res = new Readable(); const from = r.body?.getReader(); Object.assign(res, { statusCode: r.status, statusMessage: r.statusText, headers: Object.fromEntries(r.headers), _read: async () => { if (!from) { res.push(null); return; } try { const { done, value } = await from.read(); res.push(done ? null : Buffer.from(value.buffer, value.byteOffset, value.byteLength)); } catch (e) { res.destroy(e); } } });
      const said = r.headers.getSetCookie?.(); if (said?.length) res.headers['set-cookie'] = said; this.res = res; if (this.listenerCount('response')) this.emit('response', res); else res.resume();
    } catch (e) { clearTimeout(this.clock); if (!this.destroyed) this.destroy(e.cause || e); }
  }
  _destroy(e, done) { clearTimeout(this.clock); this.ac.abort(); if (this.res && !this.res.destroyed) { this.res.quietly = true; this.res.destroy(e); } done(e); }
  abort() { this.destroy(); }
}
export function requestWith(scheme) {
  return (a, b, c) => { let url; let o; let done; if (typeof a === 'string' || a instanceof URL) { url = new URL(a); [o, done] = typeof b === 'function' ? [{}, b] : [b || {}, c]; } else { o = a; done = b; const rawHost = String(o.hostname || o.host || 'localhost'); const hostPart = rawHost.includes(':') && !rawHost.startsWith('[') && (o.hostname || !/:\d+$/.test(rawHost)) ? `[${rawHost}]` : rawHost; const hasPort = /\]:\d+$/.test(hostPart) || (!hostPart.startsWith('[') && /:\d+$/.test(hostPart)); url = new URL(`${o.protocol || scheme}//${hostPart}${o.port && !hasPort ? `:${o.port}` : ''}${o.path || '/'}`); } return new ClientRequest(url, { ...o }, done); };
}
export const request = requestWith('http:'); export const get = (...a) => { const r = request(...a); r.end(); return r; };
export class Agent { destroy() {} } export const globalAgent = new Agent(); export { ClientRequest };
export default { createServer, request, get, Agent, globalAgent, STATUS_CODES, METHODS, ServerResponse, ClientRequest, Server };
