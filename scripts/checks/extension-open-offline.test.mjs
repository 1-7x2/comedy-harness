// Roadmap item 84: the browser extension answers a waiting Open app at once when the app's connection breaks.
// extension/background.js runs in a small fake chrome runtime here (no real browser, host or user data): the host
// port is a stand-in whose onDisconnect the test fires, and timers are faked so the 15 s timeout can be seen cleared
// without waiting for it. Run: node --test scripts/checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'extension');

function makePort() {
  const onMessage = [];
  const onDisconnect = [];
  const port = {
    posted: [],
    onMessage: { addListener: (fn) => onMessage.push(fn) },
    onDisconnect: { addListener: (fn) => onDisconnect.push(fn) },
    postMessage(m) { port.posted.push(m); },
    receive(m) { for (const fn of onMessage) fn(m); },
    disconnect() { for (const fn of onDisconnect) fn(); },
  };
  return port;
}

function loadBackground() {
  const script = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
  const listeners = { message: [], startup: [], installed: [], alarm: [] };
  const ports = [];
  const local = {};
  const session = {};
  const timers = new Map(); // id -> { fn, ms }; the 15 s Open app timeout and the reconnect waits
  const cleared = [];
  let timerSeq = 0;
  const chrome = {
    runtime: {
      connectNative: (host) => { const p = makePort(); p.host = host; ports.push(p); return p; },
      getManifest: () => ({ version: '1.1.0' }),
      onStartup: { addListener: (fn) => listeners.startup.push(fn) },
      onInstalled: { addListener: (fn) => listeners.installed.push(fn) },
      onMessage: { addListener: (fn) => listeners.message.push(fn) },
      reload: () => {},
      lastError: undefined,
    },
    action: {
      setBadgeText: () => {},
      setBadgeBackgroundColor: () => {},
    },
    storage: {
      local: {
        get: async (key) => (typeof key === 'string' ? { [key]: local[key] } : { ...local }),
        set: async (obj) => { Object.assign(local, obj); },
      },
      session: { set: async (obj) => { Object.assign(session, obj); } },
    },
    alarms: { create: () => {}, onAlarm: { addListener: (fn) => listeners.alarm.push(fn) } },
    tabs: { query: async () => [], create: async () => ({}), update: async () => ({}), get: async () => ({}) },
    windows: { update: async () => ({}) },
  };
  const sandbox = {
    chrome,
    navigator: { userAgent: 'test-browser' },
    console,
    setTimeout: (fn, ms) => { const id = ++timerSeq; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { cleared.push(id); timers.delete(id); },
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'extension/background.js' });

  // Clicks Open app in the popup, as popup.js does: { type: 'open' } and the one reply.
  function clickOpen() {
    let reply = undefined;
    let repliedAt = 0;
    const waiting = new Promise((resolve) => {
      for (const fn of listeners.message) {
        fn({ type: 'open' }, {}, (r) => { reply = r; repliedAt = Date.now(); resolve(r); });
      }
    });
    return { waiting, reply: () => reply, repliedAt: () => repliedAt };
  }
  return { ports, timers, cleared, session, clickOpen, listeners };
}

const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

function waitReply(waiting, ms = 100) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no reply within ${ms} ms`)), ms);
    waiting.then((r) => { clearTimeout(t); resolve(r); });
  });
}

test('a disconnect answers waiting Open app calls at once with offline and clears their timers', async () => {
  const bg = loadBackground();
  assert.equal(bg.ports.length, 1, 'the extension connects to the host when it starts');
  const open = bg.clickOpen();
  assert.deepEqual(plain(bg.ports[0].posted.at(-1)), { type: 'open', rid: 'o1' }, 'the request went to the host');
  assert.ok([...bg.timers.values()].some((t) => t.ms === 15000), 'Open app waits on its 15 s timeout');
  await Promise.resolve();
  assert.equal(open.reply(), undefined, 'nothing is answered while the host has not replied');

  const t0 = Date.now();
  bg.ports[0].disconnect();
  const r = await waitReply(open.waiting, 100);
  const elapsed = Date.now() - t0;
  assert.deepEqual(plain(r), { ok: false, error: 'offline' });
  assert.ok(elapsed < 100, `the popup was answered in ${elapsed} ms, not its 15 s timeout`);
  assert.equal(open.repliedAt() >= t0, true);
  assert.equal([...bg.timers.values()].some((t) => t.ms === 15000), false, 'the 15 s timer was cleared');
  assert.ok(bg.cleared.length >= 1, 'clearTimeout was called');
  assert.equal(bg.session.connected, false);
});

test('a disconnect from an older port does not fail a call waiting on the new one', async () => {
  const bg = loadBackground();
  const first = bg.clickOpen();
  bg.ports[0].disconnect();
  assert.deepEqual(plain(await waitReply(first.waiting, 100)), { ok: false, error: 'offline' });

  // The reconnect timer connects a new port; a second Open app waits on it.
  const retry = [...bg.timers.entries()].find(([, t]) => t.ms === 1000);
  assert.ok(retry, 'a reconnect is scheduled');
  bg.timers.delete(retry[0]);
  retry[1].fn();
  assert.equal(bg.ports.length, 2);
  const second = bg.clickOpen();
  assert.deepEqual(plain(bg.ports[1].posted.at(-1)), { type: 'open', rid: 'o2' });

  // The old port's late disconnect event must leave the new call alone.
  bg.ports[0].disconnect();
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(second.reply(), undefined, 'the call on the live port is still waiting');

  const t0 = Date.now();
  bg.ports[1].disconnect();
  assert.deepEqual(plain(await waitReply(second.waiting, 100)), { ok: false, error: 'offline' });
  assert.ok(Date.now() - t0 < 100);
  assert.equal([...bg.timers.values()].some((t) => t.ms === 15000), false);
});

test('the popup shows its not-connected message for offline (its text is unchanged)', () => {
  const popup = fs.readFileSync(path.join(EXT, 'popup.js'), 'utf8');
  assert.match(popup, /r\?\.error === 'offline' \? t\('notConnected'\) : t\('appNotRunning'\)/);
  const messages = JSON.parse(fs.readFileSync(path.join(EXT, '_locales', 'en', 'messages.json'), 'utf8'));
  assert.equal(messages.notConnected.message, 'Not connected. In Comedy Harness, open Settings → Your Browser… and click Set Up, then restart this browser.');
});
