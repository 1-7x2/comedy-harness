// Node's EventEmitter, as much of it as the server's code uses.
export class EventEmitter {
  #on = new Map();
  on(n, f) { const l = this.#on.get(n); if (l) l.push(f); else this.#on.set(n, [f]); return this; }
  addListener(n, f) { return this.on(n, f); }
  prependListener(n, f) { const l = this.#on.get(n); if (l) l.unshift(f); else this.#on.set(n, [f]); return this; }
  once(n, f) { const g = (...a) => { this.off(n, g); return f.apply(this, a); }; g.listener = f; return this.on(n, g); }
  off(n, f) { const l = this.#on.get(n); if (!l) return this; const i = l.findLastIndex((x) => x === f || x.listener === f); if (i >= 0) { const left = l.toSpliced(i, 1); if (left.length) this.#on.set(n, left); else this.#on.delete(n); } return this; }
  removeListener(n, f) { return this.off(n, f); }
  removeAllListeners(n) { if (n === undefined) this.#on.clear(); else this.#on.delete(n); return this; }
  emit(n, ...a) { const l = this.#on.get(n); if (!l) { if (n === 'error') throw a[0] instanceof Error ? a[0] : new Error(String(a[0])); return false; } for (const f of [...l]) f.apply(this, a); return true; }
  listenerCount(n) { return this.#on.get(n)?.length || 0; }
  listeners(n) { return (this.#on.get(n) || []).map((f) => f.listener || f); }
  eventNames() { return [...this.#on.keys()]; }
  setMaxListeners() { return this; }
}
export const once = (from, n) => new Promise((ok, no) => { const bad = (e) => { from.off(n, good); no(e); }; const good = (...a) => { from.off('error', bad); ok(a); }; from.once(n, good); if (n !== 'error') from.once('error', bad); });
EventEmitter.once = once; EventEmitter.EventEmitter = EventEmitter; EventEmitter.defaultMaxListeners = 10;
export default EventEmitter;
