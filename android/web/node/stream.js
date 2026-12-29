// Node's streams, as much of them as the server's code uses: reading (events, `for await`, pipe), writing (one piece after
// the other, 'drain', 'finish'), and both at once with something done in between.
import { EventEmitter } from './events.js';
import { Buffer } from './buffer.js';
const HIGH = 64 * 1024; const size = (c) => c?.length ?? 1;
const gone = () => Object.assign(new Error('Cannot call write after a stream was destroyed'), { code: 'ERR_STREAM_DESTROYED' });

function destroy(err) {
  if (this.destroyed) return this; this.destroyed = true; this.errored = err || null;
  const done = (e) => queueMicrotask(() => { this.closed = true; if (e) { if (this.listenerCount('error')) this.emit('error', e); else if (!this.quietly) console.error(e); } this.emit('close'); this.wake?.(); });
  if (this._destroy) this._destroy(err || null, (e) => done(e || err)); else done(err); this.wake?.(); return this;
}
export class Readable extends EventEmitter {
  constructor(o = {}) { super(); this.highWaterMark = o.highWaterMark || HIGH; if (o.read) this._read = o.read; if (o.destroy) this._destroy = o.destroy; this.waiting = []; this.held = 0; this.readable = true; this.readableEnded = false; this.destroyed = false; this.flowing = null; this.ended = false; this.asked = false; }
  static from(list) { const r = new Readable(); const it = list[Symbol.asyncIterator]?.() || (typeof list === 'string' || list instanceof Uint8Array ? [list] : list)[Symbol.iterator](); r._read = async () => { try { const { done, value } = await it.next(); r.push(done ? null : value); } catch (e) { r.destroy(e); } }; return r; }
  push(c) { this.asked = false; if (c === null) { this.ended = true; this.wake?.(); if (this.flowing) this.flow(); return false; } if (typeof c === 'string' && !this.text) c = Buffer.from(c); this.waiting.push(c); this.held += size(c); this.wake?.(); if (this.flowing) this.flow(); return this.held < this.highWaterMark; }
  more() { if (!this.asked && !this.ended && !this.destroyed && this._read && this.held < this.highWaterMark) { this.asked = true; this._read(this.highWaterMark); } }
  take() { const c = this.waiting.shift(); this.held -= size(c); return this.decoder ? this.decoder.decode(c, { stream: true }) : c; }
  read() { if (!this.waiting.length) { this.more(); return null; } return this.take(); }
  flow() { if (this.running) return; this.running = true; queueMicrotask(async () => { try { while (this.flowing && !this.destroyed) { if (this.waiting.length) { this.emit('data', this.take()); continue; } if (this.ended) { this.finish(); break; } const next = new Promise((r) => { this.wake = r; }); this.more(); if (!this.waiting.length && !this.ended) await next; } } catch (e) { this.destroy(e); } finally { this.running = false; } }); }
  finish() { if (this.readableEnded) return; if (this.decoder) { const tail = this.decoder.decode(); if (tail) this.emit('data', tail); } this.readableEnded = true; this.readable = false; this.emit('end'); if (this.autoDestroy !== false) this.destroy(); }
  on(n, f) { super.on(n, f); if (n === 'data' && this.flowing !== false) this.resume(); if (n === 'end' && this.readableEnded) queueMicrotask(f); return this; }
  resume() { this.flowing = true; this.flow(); return this; }
  pause() { this.flowing = false; return this; }
  isPaused() { return this.flowing === false; }
  setEncoding(e) { this.decoder = new TextDecoder(e === 'latin1' ? 'windows-1252' : 'utf-8'); return this; }
  unpipe() { this.pause(); return this; }
  pipe(to, { end = true } = {}) { this.on('data', (c) => { if (to.write(c) === false) { this.pause(); to.once('drain', () => this.resume()); } }); if (end) this.on('end', () => to.end()); to.emit?.('pipe', this); return to; }
  async* [Symbol.asyncIterator]() {
    let failed = null; const bad = (e) => { failed = e; this.wake?.(); }; this.on('error', bad);
    try { for (;;) { if (failed) throw failed; if (this.waiting.length) { yield this.take(); continue; } if (this.ended) { if (this.decoder) { const tail = this.decoder.decode(); if (tail) yield tail; } this.readableEnded = true; this.readable = false; this.emit('end'); return; } if (this.destroyed) throw this.errored || Object.assign(new Error('Premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' }); const next = new Promise((r) => { this.wake = r; }); this.more(); if (!this.waiting.length && !this.ended && !failed && !this.destroyed) await next; } }
    finally { this.off('error', bad); if (this.autoDestroy !== false && !this.destroyed) { this.quietly = true; this.destroy(); } }
  }
}
Readable.prototype.destroy = destroy;

const writing = {
  setup(o = {}) { this.writableHighWaterMark = o.highWaterMark || HIGH; if (o.write) this._write = o.write; if (o.final) this._final = o.final; if (o.destroy) this._destroy = o.destroy; this.todo = []; this.todoSize = 0; this.writable = true; this.writableEnded = false; this.writableFinished = false; this.destroyed = false; this.busy = false; this.full = false; },
  write(c, e, done) { if (typeof e === 'function') { done = e; e = undefined; } if (this.destroyed || this.writableEnded) { const err = this.destroyed ? gone() : Object.assign(new Error('write after end'), { code: 'ERR_STREAM_WRITE_AFTER_END' }); queueMicrotask(() => { done?.(err); if (!this.destroyed) this.destroy(err); }); return false; } if (typeof c === 'string') c = Buffer.from(c, e); this.todo.push([c, done]); this.todoSize += size(c); this.next(); const ok = this.todoSize < this.writableHighWaterMark; if (!ok) this.full = true; return ok; },
  next() {
    if (this.busy || this.destroyed) return; const job = this.todo.shift();
    if (!job) { if (this.full) { this.full = false; queueMicrotask(() => this.emit('drain')); } if (this.writableEnded && !this.writableFinished) { this.busy = true; const over = (e) => { if (e) { this.destroy(e); return; } this.writableFinished = true; this.writable = false; queueMicrotask(() => { this.emit('finish'); this.written?.(); }); }; if (this._final) this._final(over); else over(); } return; }
    this.busy = true; const [c, done] = job;
    this._write(c, 'buffer', (e) => { this.busy = false; this.todoSize -= size(c); done?.(e || null); if (e) { this.destroy(e); return; } queueMicrotask(() => this.next()); });
  },
  end(c, e, done) { if (typeof c === 'function') { done = c; c = undefined; } if (typeof e === 'function') { done = e; e = undefined; } if (c != null) this.write(c, e); if (done) { if (this.writableFinished) queueMicrotask(done); else this.once('finish', done); } if (!this.writableEnded) { this.writableEnded = true; this.next(); } return this; },
  cork() {}, uncork() {}, setDefaultEncoding() { return this; },
};
export class Writable extends EventEmitter { constructor(o) { super(); this.setup(o); } written() { if (this.autoDestroy !== false) this.destroy(); } }
Object.assign(Writable.prototype, writing); Writable.prototype.destroy = destroy;
export class Duplex extends Readable { constructor(o = {}) { super(o); this.setup(o); this.autoDestroy = false; } }
Object.assign(Duplex.prototype, writing);
export class Transform extends Duplex {
  constructor(o = {}) { super(o); if (o.transform) this._transform = o.transform; if (o.flush) this._flush = o.flush; }
  _write(c, e, done) { this._transform(c, e, (err, out) => { if (!err && out != null) this.push(out); if (err || this.held < this.highWaterMark) done(err); else this.later = done; }); }
  _final(done) { const over = (err, out) => { if (!err && out != null) this.push(out); if (!err) this.push(null); done(err); }; if (this._flush) this._flush(over); else over(); }
  take() { const c = super.take(); if (this.later && this.held < this.highWaterMark) { const f = this.later; this.later = null; queueMicrotask(() => f()); } return c; }
}
export class PassThrough extends Transform { _transform(c, e, done) { done(null, c); } }
export async function pipelineOf(...parts) {
  const last = parts.at(-1); const from = parts[0]; const offs = [];
  const wrong = parts.map((p) => new Promise((_, no) => { const h = (e) => no(e); p.on?.('error', h); offs.push(() => p.off?.('error', h)); }));
  const over = new Promise((ok, no) => { last.once('finish', ok); last.once('close', () => { if (!last.writableFinished) no(last.errored || Object.assign(new Error('Premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' })); }); });
  for (let i = 1; i < parts.length - 1; i++) parts[i - 1].pipe(parts[i]); (parts.length > 2 ? parts.at(-2) : from).pipe(last);
  try { await Promise.race([over, ...wrong]); } catch (e) { for (const p of parts) if (!p.destroyed) { p.quietly = true; p.destroy?.(); } throw e; } finally { for (const off of offs) off(); }
}
export const pipeline = (...a) => { const done = a.pop(); pipelineOf(...a).then(() => done(null), done); return a.at(-1); };
export default Object.assign(Readable, { Readable, Writable, Duplex, Transform, PassThrough, pipeline });
