// Debounced workspace file watcher (lib/watcher.js): watches active project folders for external edits and branch
// switches, ignoring .git internals, .gitignore entries and lib/scan.js skip lists. Uses recursive fs.watch on
// Windows/macOS with a bounded polling fallback elsewhere (or when fs.watch fails). Starts lazily per workspace,
// caps concurrent watchers with LRU eviction, stops idle watchers automatically, invalidates affected read_file
// caches (lib/guard.js), emits events on an EventEmitter, and forwards workspace.changed to lib/runtime/event-bus.js
// when that module is present.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skipDirReason, skipFileReason, gitignoreTest, LARGE_FILE } from './scan.js';
import { canonicalPath } from './filelock.js';
import { markStale } from './guard.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVENT_BUS_FILE = path.join(HERE, 'runtime', 'event-bus.js');

let cachedPublish = undefined; // undefined = not resolved yet, null = loaded without publish(), fn = publish(type, data)
async function publishEventBus(type, data) {
  if (cachedPublish === undefined) {
    if (!fs.existsSync(EVENT_BUS_FILE)) return;
    try {
      const mod = await import('./runtime/event-bus.js');
      const fn = typeof mod?.publish === 'function' ? mod.publish
        : typeof mod?.eventBus?.publish === 'function' ? mod.eventBus.publish.bind(mod.eventBus)
          : typeof mod?.default?.publish === 'function' ? mod.default.publish.bind(mod.default) : null;
      cachedPublish = fn;
    } catch {
      cachedPublish = null;
    }
  }
  if (cachedPublish) {
    try { cachedPublish(type, data); } catch { /* bus errors never break watcher */ }
  }
}

const normRel = (rel) => String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

function readGitHead(root) {
  try { return fs.readFileSync(path.join(root, '.git', 'HEAD'), 'utf8').trim(); } catch { return ''; }
}

function isIgnoredPath(root, rel, isDir, ignoredFn) {
  if (!rel || rel === '.') return true;
  const parts = rel.split('/');
  if (parts[0] === '.git') return true;
  // Walk each folder component against lib/scan.js skipDirReason.
  const dirCount = isDir ? parts.length : parts.length - 1;
  let parent = root;
  for (let i = 0; i < dirCount; i++) {
    if (skipDirReason(parent, parts[i])) return true;
    parent = path.join(parent, parts[i]);
  }
  if (!isDir) {
    const base = parts[parts.length - 1];
    if (base !== '.gitignore' && skipFileReason(base, 0)) return true;
  }
  if (rel !== '.gitignore' && parts[parts.length - 1] !== '.gitignore' && ignoredFn(rel, isDir)) return true;
  return false;
}

async function scanSnapshot(root, ignoredFn, maxFiles = 10000) {
  const map = new Map(); // rel -> { mtimeMs, size }
  let count = 0;
  async function walk(dir, prefix, depth) {
    if (count >= maxFiles || depth > 14) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (count >= maxFiles) return;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (isIgnoredPath(root, rel, true, ignoredFn)) continue;
        await walk(path.join(dir, e.name), rel, depth + 1);
        continue;
      }
      if (!e.isFile()) continue;
      if (isIgnoredPath(root, rel, false, ignoredFn)) continue;
      try {
        const st = await fsp.stat(path.join(dir, e.name));
        if (skipFileReason(e.name, st.size)) continue;
        map.set(rel, { mtimeMs: st.mtimeMs, size: st.size });
        count++;
      } catch { /* vanished mid-walk */ }
    }
  }
  await walk(root, '', 0);
  return map;
}

export function createWorkspaceWatcher({
  debounceMs = 200,
  idleMs = 5 * 60 * 1000,
  maxWatchers = 4,
  pollIntervalMs = 1500,
  maxHistory = 100,
  maxPollFiles = 10000,
  forcePolling = false,
  markStaleFn = markStale,
  publishFn = publishEventBus,
} = {}) {
  const events = new EventEmitter();
  events.setMaxListeners(100);
  const watchers = new Map(); // canonical key -> entry

  const canRecursiveWatch = !forcePolling && (process.platform === 'win32' || process.platform === 'darwin');

  function stopKey(key) {
    const entry = watchers.get(key);
    if (!entry) return false;
    entry.closed = true;
    watchers.delete(key);
    clearTimeout(entry.debounceTimer);
    clearTimeout(entry.idleTimer);
    clearInterval(entry.pollTimer);
    try { entry.fsWatcher?.close(); } catch { /* already closed */ }
    return true;
  }

  function touch(entry) {
    entry.lastUsed = Date.now();
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
    if (entry.subscribers === 0 && idleMs > 0) {
      entry.idleTimer = setTimeout(() => {
        if (entry.subscribers === 0) stopKey(entry.key);
      }, idleMs);
      entry.idleTimer.unref?.();
    }
  }

  function evictIfNeeded() {
    if (watchers.size < maxWatchers) return;
    // Prefer evicting idle (0 subscriber) watchers first, oldest lastUsed first.
    const candidates = [...watchers.values()].sort((a, b) => (a.subscribers - b.subscribers) || (a.lastUsed - b.lastUsed));
    while (watchers.size >= maxWatchers && candidates.length) {
      const victim = candidates.shift();
      stopKey(victim.key);
    }
  }

  async function flush(entry) {
    entry.debounceTimer = null;
    if (entry.closed) return;
    const rawItems = [...entry.pending.values()];
    const gitChanged = entry.pendingGitHead;
    entry.pending.clear();
    entry.pendingGitHead = false;
    if (!rawItems.length && !gitChanged) return;

    const files = [];
    for (const item of rawItems) {
      const { rel, fullPath } = item;
      let st = null;
      try { st = await fsp.lstat(fullPath); } catch { /* deleted */ }
      if (st?.isSymbolicLink()) continue;
      if (st?.isDirectory()) continue; // directory mtime bumps are noise once child file events arrive
      if (!st) {
        const existed = entry.knownFiles.delete(rel);
        // A file never tracked vanished: nothing to report. macOS fs.watch names the watched folder itself in
        // events, which would otherwise surface as a phantom delete of a child that never existed.
        if (!existed) continue;
        if (markStaleFn) markStaleFn(fullPath, { force: true });
        files.push({ path: fullPath, rel, kind: 'delete', existed });
        continue;
      }
      if (skipFileReason(path.basename(fullPath), st.size)) continue;
      const prev = entry.knownFiles.get(rel);
      // Same mtime and size as last seen: a late or repeated event (macOS FSEvents delivers them), not a change.
      if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) continue;
      let text = null;
      if (st.size <= LARGE_FILE) {
        try { text = await fsp.readFile(fullPath, 'utf8'); } catch { text = null; }
      }
      if (markStaleFn) markStaleFn(fullPath, { mtimeMs: st.mtimeMs, text });
      const kind = prev ? 'change' : 'create';
      entry.knownFiles.set(rel, { mtimeMs: st.mtimeMs, size: st.size });
      files.push({ path: fullPath, rel, kind, mtimeMs: st.mtimeMs, size: st.size });
    }

    if (!files.length && !gitChanged) return;
    entry.seq += 1;
    const payload = { seq: entry.seq, ws: entry.root, at: Date.now(), files, gitChanged };
    entry.history.push(payload);
    if (entry.history.length > maxHistory) entry.history.splice(0, entry.history.length - maxHistory);
    events.emit('change', payload);
    if (publishFn) Promise.resolve(publishFn('workspace.changed', payload)).catch(() => {});
  }

  function scheduleFlush(entry) {
    if (entry.closed) return;
    clearTimeout(entry.debounceTimer);
    entry.debounceTimer = setTimeout(() => { flush(entry).catch(() => {}); }, debounceMs);
    entry.debounceTimer.unref?.();
  }

  function queueRaw(entry, rawName) {
    if (entry.closed || !rawName) return;
    const rel = normRel(rawName);
    if (!rel || rel === '.') return;
    const parts = rel.split('/');
    // .git internals are ignored, except an actual change to .git/HEAD signals branch/HEAD switch.
    if (parts[0] === '.git') {
      if (rel === '.git/HEAD') {
        const nextHead = readGitHead(entry.root);
        if (nextHead && nextHead !== entry.lastHead) {
          entry.lastHead = nextHead;
          entry.pendingGitHead = true;
          scheduleFlush(entry);
        }
      }
      return;
    }
    if (parts[parts.length - 1] === '.gitignore') {
      entry.ignored = gitignoreTest(entry.root);
    }
    if (isIgnoredPath(entry.root, rel, false, entry.ignored)) return;
    entry.pending.set(rel, { rel, fullPath: path.join(entry.root, ...parts) });
    scheduleFlush(entry);
  }

  function startPolling(entry) {
    entry.mode = 'poll';
    let polling = false;
    let initialized = false;
    const init = async () => {
      if (initialized || entry.closed) return;
      const snap = await scanSnapshot(entry.root, entry.ignored, maxPollFiles);
      if (entry.closed) return;
      entry.pollMap = snap;
      for (const [rel, meta] of snap) entry.knownFiles.set(rel, meta);
      initialized = true;
    };
    const tick = async () => {
      if (entry.closed || polling) return;
      polling = true;
      try {
        if (!initialized) { await init(); return; }
        const nextHead = readGitHead(entry.root);
        if (nextHead && nextHead !== entry.lastHead) {
          entry.lastHead = nextHead;
          entry.pendingGitHead = true;
        }
        const snap = await scanSnapshot(entry.root, entry.ignored, maxPollFiles);
        if (entry.closed) return;
        for (const [rel, cur] of snap) {
          const prev = entry.pollMap.get(rel);
          if (!prev || prev.mtimeMs !== cur.mtimeMs || prev.size !== cur.size) {
            if (rel === '.gitignore' || rel.endsWith('/.gitignore')) entry.ignored = gitignoreTest(entry.root);
            entry.pending.set(rel, { rel, fullPath: path.join(entry.root, ...rel.split('/')) });
          }
        }
        for (const rel of entry.pollMap.keys()) {
          if (!snap.has(rel)) {
            entry.pending.set(rel, { rel, fullPath: path.join(entry.root, ...rel.split('/')) });
          }
        }
        entry.pollMap = snap;
        if (entry.pending.size || entry.pendingGitHead) scheduleFlush(entry);
      } finally {
        polling = false;
      }
    };
    init().catch(() => {});
    entry.pollTimer = setInterval(tick, pollIntervalMs);
    entry.pollTimer.unref?.();
  }

  function ensure(ws) {
    if (!ws || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return null;
    const root = path.resolve(String(ws));
    let st;
    try { st = fs.statSync(root); } catch { return null; }
    if (!st.isDirectory()) return null;
    const key = canonicalPath(root);
    const existing = watchers.get(key);
    if (existing && !existing.closed) {
      touch(existing);
      return existing;
    }
    evictIfNeeded();
    const entry = {
      key,
      root,
      mode: 'watch',
      seq: 0,
      history: [],
      pending: new Map(),
      pendingGitHead: false,
      knownFiles: new Map(),
      pollMap: new Map(),
      ignored: gitignoreTest(root),
      lastHead: readGitHead(root),
      fsWatcher: null,
      debounceTimer: null,
      idleTimer: null,
      pollTimer: null,
      subscribers: 0,
      lastUsed: Date.now(),
      closed: false,
    };
    watchers.set(key, entry);

    if (canRecursiveWatch) {
      try {
        const w = fs.watch(root, { recursive: true }, (_type, filename) => {
          if (filename) queueRaw(entry, String(filename));
        });
        w.unref?.();
        w.on('error', () => {
          if (entry.closed) return;
          try { w.close(); } catch { /* ignore */ }
          entry.fsWatcher = null;
          startPolling(entry);
        });
        entry.fsWatcher = w;
        // Seed knownFiles asynchronously (non-blocking) so edits are distinguished from creates.
        scanSnapshot(root, entry.ignored, maxPollFiles).then((snap) => {
          if (!entry.closed) for (const [rel, meta] of snap) if (!entry.knownFiles.has(rel)) entry.knownFiles.set(rel, meta);
        }).catch(() => {});
      } catch {
        startPolling(entry);
      }
    } else {
      startPolling(entry);
    }
    touch(entry);
    return entry;
  }

  function watchWorkspace(ws) {
    const entry = ensure(ws);
    if (!entry) return null;
    return { ws: entry.root, seq: entry.seq, mode: entry.mode };
  }

  function unwatchWorkspace(ws) {
    const key = canonicalPath(ws);
    return key ? stopKey(key) : false;
  }

  function changesSince(ws, since = 0) {
    const entry = ensure(ws);
    if (!entry) return null;
    const s = Math.max(0, Number(since) || 0);
    const changes = entry.history.filter((c) => c.seq > s);
    return { ws: entry.root, seq: entry.seq, mode: entry.mode, changes, gitChanged: changes.some((c) => c.gitChanged) };
  }

  function subscribeWorkspace(ws, listener) {
    const entry = ensure(ws);
    if (!entry) return null;
    entry.subscribers += 1;
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
    const onChange = (ev) => {
      if (canonicalPath(ev.ws) === entry.key) listener(ev);
    };
    events.on('change', onChange);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      events.off('change', onChange);
      entry.subscribers = Math.max(0, entry.subscribers - 1);
      if (!entry.closed) touch(entry);
    };
  }

  function waitForChanges(ws, { since = 0, timeoutMs = 25000, signal = null } = {}) {
    const entry = ensure(ws);
    if (!entry) return Promise.resolve(null);
    const s = Math.max(0, Number(since) || 0);
    const immediate = entry.history.filter((c) => c.seq > s);
    if (immediate.length) {
      return Promise.resolve({ ws: entry.root, seq: entry.seq, mode: entry.mode, changes: immediate, gitChanged: immediate.some((c) => c.gitChanged), timeout: false });
    }
    return new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = (res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        unsub?.();
        signal?.removeEventListener?.('abort', onAbort);
        resolve(res);
      };
      const onAbort = () => finish({ ws: entry.root, seq: entry.seq, mode: entry.mode, changes: [], gitChanged: false, timeout: true, aborted: true });
      const unsub = subscribeWorkspace(entry.root, (ev) => {
        if (ev.seq > s) finish({ ws: entry.root, seq: ev.seq, mode: entry.mode, changes: [ev], gitChanged: !!ev.gitChanged, timeout: false });
      });
      if (signal?.aborted) { onAbort(); return; }
      signal?.addEventListener?.('abort', onAbort, { once: true });
      timer = setTimeout(() => finish({ ws: entry.root, seq: entry.seq, mode: entry.mode, changes: [], gitChanged: false, timeout: true }), Math.max(50, Math.min(Number(timeoutMs) || 25000, 60000)));
      timer.unref?.();
    });
  }

  function status() {
    return {
      count: watchers.size,
      maxWatchers,
      active: [...watchers.values()].map((e) => ({ ws: e.root, seq: e.seq, mode: e.mode, subscribers: e.subscribers, lastUsed: e.lastUsed })),
    };
  }

  function stopAll() {
    for (const k of [...watchers.keys()]) stopKey(k);
  }

  return { events, watchWorkspace, unwatchWorkspace, changesSince, subscribeWorkspace, waitForChanges, status, stopAll };
}

const shared = createWorkspaceWatcher();
export const workspaceEvents = shared.events;
export const watchWorkspace = shared.watchWorkspace;
export const unwatchWorkspace = shared.unwatchWorkspace;
export const changesSince = shared.changesSince;
export const subscribeWorkspace = shared.subscribeWorkspace;
export const waitForChanges = shared.waitForChanges;
export const watcherStatus = shared.status;
export const stopAllWatchers = shared.stopAll;
