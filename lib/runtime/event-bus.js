// In-process runtime event bus for Comedy Harness.
// Gives every event a monotonic sequence number, retains a bounded ring buffer for replay
// (Last-Event-ID / ?since=), and isolates each subscriber behind a bounded per-client queue
// so a slow or stalled SSE client is dropped rather than blocking the server.

export function formatSse(ev) {
  return `id: ${ev.seq}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`;
}

function parseSeq(raw) {
  if (raw == null || raw === '') return 0;
  const n = Number(String(raw).trim());
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

function normalizeTypes(types) {
  if (!types) return null;
  if (types instanceof Set) return types.size ? types : null;
  const arr = Array.isArray(types) ? types : String(types).split(',');
  const set = new Set(arr.map((t) => String(t || '').trim()).filter(Boolean));
  return set.size ? set : null;
}

function matchesEvent(ev, types, sessionId) {
  if (types && !types.has(ev.type)) return false;
  if (sessionId) {
    const d = ev.data || {};
    const sid = d.sessionId || (ev.type.startsWith('session.') ? d.id : '') || '';
    if (sid !== sessionId) return false;
  }
  return true;
}

export function createEventBus({ maxBuffer = 500, maxQueue = 128, heartbeatMs = 20000 } = {}) {
  const cap = Math.max(1, Math.floor(Number(maxBuffer) || 500));
  const defaultMaxQueue = Math.max(1, Math.floor(Number(maxQueue) || 128));
  const defaultHeartbeatMs = Math.max(1000, Math.floor(Number(heartbeatMs) || 20000));

  const ring = new Array(cap);
  let head = 0; // next write slot
  let size = 0; // number of items currently stored
  let seq = 0;
  let droppedTotal = 0;
  const clients = new Set();

  function oldestSeq() {
    if (size === 0) return 0;
    const idx = (head - size + cap) % cap;
    return ring[idx].seq;
  }

  function snapshotRange(sinceSeq = 0, { types = null, sessionId = '' } = {}) {
    const after = parseSeq(sinceSeq);
    const typeSet = normalizeTypes(types);
    const sid = String(sessionId || '');
    const oldest = oldestSeq();
    const missed = after > 0 && size > 0 && oldest > after + 1;
    const events = [];
    const start = (head - size + cap) % cap;
    for (let i = 0; i < size; i++) {
      const ev = ring[(start + i) % cap];
      if (ev.seq <= after) continue;
      if (matchesEvent(ev, typeSet, sid)) events.push(ev);
    }
    return { events, missed, oldestSeq: oldest, latestSeq: seq };
  }

  function pushToClient(client, ev) {
    if (client.closed) return;
    if (!matchesEvent(ev, client.types, client.sessionId)) return;
    if (client.paused) {
      if (client.queue.length >= client.maxQueue) {
        dropClient(client, 'slow-client');
        return;
      }
      client.queue.push(ev);
      return;
    }
    try {
      const ok = client.deliver(ev);
      if (ok === false) {
        client.paused = true;
      }
    } catch {
      dropClient(client, 'deliver-error');
    }
  }

  function flushClient(client) {
    if (client.closed) return;
    client.paused = false;
    while (client.queue.length && !client.closed) {
      const next = client.queue.shift();
      try {
        const ok = client.deliver(next);
        if (ok === false) {
          client.paused = true;
          return;
        }
      } catch {
        dropClient(client, 'deliver-error');
        return;
      }
    }
  }

  function dropClient(client, reason = 'closed') {
    if (client.closed) return;
    client.closed = true;
    clients.delete(client);
    client.queue.length = 0;
    if (reason === 'slow-client') droppedTotal++;
    try { client.onDrop?.(reason); } catch { /* listener errors must not disrupt the bus */ }
  }

  function publish(type, data = {}) {
    const name = String(type || '').trim();
    if (!name) throw new Error('Event type is required');
    const ev = { seq: ++seq, type: name, ts: Date.now(), data: data && typeof data === 'object' ? data : { value: data } };
    ring[head] = ev;
    head = (head + 1) % cap;
    if (size < cap) size++;
    for (const client of [...clients]) pushToClient(client, ev);
    return ev;
  }

  // Subscribe in-process. `onEvent(ev)` may return `false` to apply backpressure; call `sub.drain()`
  // when ready again. Overflowing `maxQueue` drops the subscriber without blocking `publish()`.
  function subscribe(onEvent, { since = 0, types = null, sessionId = '', maxQueue: mq, onDrop } = {}) {
    if (typeof onEvent !== 'function') throw new Error('onEvent callback is required');
    const client = {
      deliver: onEvent,
      types: normalizeTypes(types),
      sessionId: String(sessionId || ''),
      maxQueue: Math.max(1, Math.floor(Number(mq) || defaultMaxQueue)),
      queue: [],
      paused: false,
      closed: false,
      onDrop: typeof onDrop === 'function' ? onDrop : null,
    };
    clients.add(client);
    const replay = parseSeq(since) > 0 ? snapshotRange(since, { types: client.types, sessionId: client.sessionId }) : null;
    if (replay) {
      for (const ev of replay.events) {
        if (client.closed) break;
        pushToClient(client, ev);
      }
    }
    return {
      missed: !!replay?.missed,
      get closed() { return client.closed; },
      get queued() { return client.queue.length; },
      drain() { flushClient(client); },
      close() { dropClient(client, 'unsubscribe'); },
    };
  }

  // Attach an HTTP SSE response with replay (`Last-Event-ID` or `?since=`), bounded backpressure
  // queue (drops slow clients via `res.destroy()`), and keepalive heartbeats.
  function attachSse(req, res, { since, types, sessionId, maxQueue: mq, heartbeatMs: hbMs } = {}) {
    const lastId = since ?? req.headers?.['last-event-id'] ?? '';
    const sinceSeq = parseSeq(lastId);
    const typeSet = normalizeTypes(types);
    const sid = String(sessionId || '');
    const limit = Math.max(1, Math.floor(Number(mq) || defaultMaxQueue));
    const beatMs = Math.max(1000, Math.floor(Number(hbMs) || defaultHeartbeatMs));

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store, no-transform',
      'connection': 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();

    const pendingChunks = [];
    let backpressured = false;
    let ended = false;
    let beatTimer = null;
    let sub = null;

    const cleanup = (destroy = false) => {
      if (ended) return;
      ended = true;
      if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
      pendingChunks.length = 0;
      const curSub = sub;
      sub = null;
      if (curSub && !curSub.closed) curSub.close();
      if (destroy) {
        try { res.destroy(); } catch { /* already gone */ }
      } else if (!res.writableEnded) {
        try { res.end(); } catch { /* already gone */ }
      }
    };

    const writeChunk = (chunk) => {
      if (ended || res.writableEnded || res.destroyed) return false;
      if (backpressured) {
        if (pendingChunks.length >= limit) {
          droppedTotal++;
          cleanup(true);
          return false;
        }
        pendingChunks.push(chunk);
        return true;
      }
      try {
        const ok = res.write(chunk);
        if (!ok) backpressured = true;
        return true;
      } catch {
        cleanup(true);
        return false;
      }
    };

    const onDrain = () => {
      if (ended) return;
      backpressured = false;
      while (pendingChunks.length && !ended) {
        const chunk = pendingChunks.shift();
        try {
          if (!res.write(chunk)) { backpressured = true; return; }
        } catch {
          cleanup(true);
          return;
        }
      }
    };

    res.on('drain', onDrain);
    req.on('close', () => cleanup(false));
    res.on('close', () => cleanup(false));
    res.on('error', () => cleanup(true));

    // Initial frame ensures fetch() resolves headers & gives clients reconnect retry hint.
    writeChunk('retry: 3000\n: connected\n\n');

    const replay = sinceSeq > 0 ? snapshotRange(sinceSeq, { types: typeSet, sessionId: sid }) : null;
    if (replay?.missed && !ended) {
      writeChunk(`event: bus.gap\ndata: ${JSON.stringify({ type: 'bus.gap', since: sinceSeq, oldestSeq: replay.oldestSeq, latestSeq: replay.latestSeq })}\n\n`);
    }
    if (replay?.events.length && !ended) {
      for (const ev of replay.events) {
        if (ended) break;
        writeChunk(formatSse(ev));
      }
    }

    if (!ended) {
      sub = subscribe((ev) => {
        if (ended) return true;
        return writeChunk(formatSse(ev));
      }, {
        types: typeSet,
        sessionId: sid,
        maxQueue: limit,
        onDrop(reason) {
          if (reason === 'slow-client') cleanup(true);
          else if (reason === 'shutdown') cleanup(false);
        },
      });
      beatTimer = setInterval(() => {
        if (ended || backpressured || res.writableEnded || res.destroyed) return;
        writeChunk(': ping\n\n');
      }, beatMs);
      beatTimer.unref?.();
    }

    return {
      get closed() { return ended; },
      close() { cleanup(false); },
    };
  }

  function closeAll() {
    for (const c of [...clients]) dropClient(c, 'shutdown');
  }

  function reset() {
    closeAll();
    ring.fill(undefined);
    head = 0;
    size = 0;
    seq = 0;
    droppedTotal = 0;
  }

  function stats() {
    return { seq, buffered: size, capacity: cap, clients: clients.size, dropped: droppedTotal, oldestSeq: oldestSeq() };
  }

  return { publish, subscribe, replay: snapshotRange, attachSse, closeAll, reset, stats };
}

export const eventBus = createEventBus();
export const publish = (type, data) => eventBus.publish(type, data);
