// Regression tests for Round 3 bug sweep — Electron desktop shell (electron/).
// Uses a lightweight in-process 'electron' loader hook so every Electron module runs
// directly under node --test without spawning a Chromium window or touching real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDock } from '../../electron/dock.js';

// Register a minimal mock for 'electron' before dynamically importing electron/*.js.
const mockState = {
  appEvents: new EventEmitter(),
  sessions: new Map(),
  windows: [],
  views: [],
  spawnEnv: null,
  externalOpened: [],
  menuSet: 0,
  exitCodes: [],
  nextWcId: 1,
};
globalThis.__CH_R3_ELECTRON_MOCK__ = mockState;

const hookSource = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'electron') return { url: 'mock:electron', shortCircuit: true };
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url !== 'mock:electron') return nextLoad(url, context);
  return {
    format: 'module',
    shortCircuit: true,
    source: \`
      import { EventEmitter } from 'node:events';
      const S = globalThis.__CH_R3_ELECTRON_MOCK__;
      class MockWebContents extends EventEmitter {
        constructor(opts = {}) {
          super();
          this.id = S.nextWcId++;
          this._destroyed = false;
          this._url = 'about:blank';
          this._title = '';
          this._loading = false;
          this._windowOpen = null;
          this._sent = [];
          this.debugger = new EventEmitter();
          this.debugger._attached = false;
          this.debugger.isAttached = () => this.debugger._attached;
          this.debugger.attach = () => { this.debugger._attached = true; };
          this.debugger.sendCommand = async (m) => {
            if (m === 'Accessibility.getFullAXTree') return { nodes: [] };
            if (m === 'Runtime.evaluate') return { result: { value: null } };
            return {};
          };
          this.navigationHistory = {
            canGoBack: () => false,
            canGoForward: () => false,
            goBack: () => {},
            goForward: () => {},
            clear: () => {},
          };
        }
        isDestroyed() { return this._destroyed; }
        destroy() { this._destroyed = true; this.emit('destroyed'); }
        getURL() { if (this._destroyed) throw new Error('Object has been destroyed'); return this._url; }
        getTitle() { if (this._destroyed) throw new Error('Object has been destroyed'); return this._title; }
        isLoading() { return this._loading; }
        isDevToolsOpened() { return false; }
        setWindowOpenHandler(fn) { this._windowOpen = fn; }
        setAudioMuted() {}
        focus() {}
        stop() {}
        send(ch, data) { this._sent.push({ ch, data }); }
        sendInputEvent(ev) {
          if (ev.type === 'keyDown' && typeof ev.keyCode !== 'string') throw new TypeError('Invalid keyCode');
          this._sent.push({ input: ev });
        }
        insertText(t) { this._sent.push({ text: t }); }
        async loadURL(u) {
          if (this._destroyed) throw new Error('Object has been destroyed');
          if (S.onLoadURL) return S.onLoadURL(this, u);
          this._url = u;
          this._loading = false;
        }
        async loadFile(f) { this._url = 'file://' + f; }
        async executeJavaScript(js) {
          if (this._destroyed) throw new Error('Object has been destroyed');
          if (S.onExecJs) return S.onExecJs(this, js);
          return null;
        }
        async printToPDF() {
          if (this._destroyed) throw new Error('Object has been destroyed');
          return Buffer.from('%PDF-1.4');
        }
      }
      export class BrowserWindow extends EventEmitter {
        constructor(opts = {}) {
          super();
          this.opts = opts;
          this._destroyed = false;
          this._closable = opts.closable !== false;
          this.webContents = new MockWebContents(opts);
          this.contentView = { _children: [], addChildView(v) { this._children.push(v); }, removeChildView(v) { this._children = this._children.filter((x) => x !== v); } };
          S.windows.push(this);
        }
        static fromWebContents() { return null; }
        isDestroyed() { return this._destroyed; }
        destroy() {
          if (this._destroyed) throw new Error('Object has been destroyed');
          this._destroyed = true;
          this.webContents.destroy();
          this.emit('closed');
        }
        close() {
          if (this._destroyed) throw new Error('Object has been destroyed');
          this.destroy();
        }
        setPosition() {}
        show() {}
        showInactive() {}
        setClosable(v) { this._closable = v; }
        loadURL(u) { return this.webContents.loadURL(u); }
        loadFile(f) { return this.webContents.loadFile(f); }
      }
      export class WebContentsView {
        constructor(opts = {}) {
          this.opts = opts;
          this.webContents = new MockWebContents(opts);
          this._bounds = { x: 0, y: 0, width: 800, height: 600 };
          S.views.push(this);
        }
        setBounds(b) { this._bounds = b; }
        getBounds() { return this._bounds; }
        setVisible() {}
      }
      export const session = {
        fromPartition(name) {
          if (!S.sessions.has(name)) {
            const ee = new EventEmitter();
            const handlers = {};
            const ses = Object.assign(ee, {
              name,
              _handlers: handlers,
              _fetches: [],
              getUserAgent: () => 'Mozilla/5.0 Electron/30.0.0 Chrome/124.0.0.0',
              setUserAgent: () => {},
              setPermissionRequestHandler: (fn) => { handlers.permReq = fn; },
              setPermissionCheckHandler: (fn) => { handlers.permChk = fn; },
              clearStorageData: async () => {},
              clearCache: async () => {},
              fetch: async (u) => {
                ses._fetches.push(u);
                return { ok: true, url: u, headers: new Map([['content-type', 'application/json']]), arrayBuffer: async () => Buffer.from('{"secret":"nope"}') };
              },
              webRequest: {
                onBeforeRequest: (fn) => { handlers.beforeReq = fn; },
                onCompleted: (fn) => { handlers.completed = fn; },
                onErrorOccurred: (fn) => { handlers.error = fn; },
              },
            });
            S.sessions.set(name, ses);
          }
          return S.sessions.get(name);
        },
      };
      export const app = Object.assign(S.appEvents, {
        commandLine: { appendSwitch() {} },
        isPackaged: false,
        getName: () => 'Comedy Harness',
        getPath: (k) => k === 'appData' ? S.appData || process.cwd() : process.cwd(),
        setPath: () => {},
        whenReady: () => Promise.resolve(),
        configureHostResolver: () => {},
        setActivationPolicy: () => {},
        getLoginItemSettings: () => ({ openAtLogin: false }),
        setLoginItemSettings: () => {},
        quit: () => { S.exitCodes.push('quit'); S.appEvents.emit('will-quit'); },
        exit: (c) => { S.exitCodes.push(c); },
      });
      export const Menu = { setApplicationMenu: () => { S.menuSet++; }, buildFromTemplate: () => ({ popup() {} }) };
      export const clipboard = { writeText() {} };
      export const nativeImage = { createFromDataURL: () => ({ getSize: () => ({ width: 800, height: 600 }) }) };
      export const nativeTheme = { themeSource: 'dark' };
      export const screen = { getCursorScreenPoint: () => ({ x: 100, y: 100 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) };
      export const dialog = { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) };
      export const shell = { openExternal: (u) => S.externalOpened.push(u), showItemInFolder: () => {}, writeShortcutLink: () => true };
    \`,
  };
}
`;

if (typeof module.registerHooks === 'function') {
  const mockUrl = 'mock:electron';
  const mockSrc = hookSource.slice(hookSource.indexOf('source: `') + 9, hookSource.lastIndexOf('`')).replace(/\\`/g, '`').replace(/\\\$/g, '$');
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'electron') return { url: mockUrl, shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === mockUrl) return { format: 'module', shortCircuit: true, source: mockSrc };
      return nextLoad(url, context);
    },
  });
} else {
  module.register(`data:text/javascript,${encodeURIComponent(hookSource)}`);
}

// ---------------------------------------------------------------------------
// 1. electron/dock.js
// ---------------------------------------------------------------------------
function makeFakeWin(hwnd, { maximized = false, fullScreen = false, bounds = { x: 100, y: 100, width: 1000, height: 800 } } = {}) {
  const ee = new EventEmitter();
  let destroyed = false;
  let max = maximized;
  let fsMode = fullScreen;
  let cur = { ...bounds };
  let normal = { ...bounds };
  let onTop = false;
  let protectedFlag = false;
  return Object.assign(ee, {
    hwnd,
    isDestroyed: () => destroyed,
    destroy: () => { destroyed = true; ee.emit('closed'); },
    isVisible: () => !destroyed,
    isMinimized: () => false,
    isMaximized: () => max,
    isFullScreen: () => fsMode,
    isAlwaysOnTop: () => onTop,
    isFocused: () => false,
    getMinimumSize: () => [420, 520],
    getNormalBounds: () => ({ ...normal }),
    getBounds: () => ({ ...cur }),
    setBounds: (b) => {
      if (destroyed) throw new Error('Object has been destroyed');
      if (max) return; // Windows ignores setBounds while maximized
      cur = { ...b };
      normal = { ...b };
    },
    maximize: () => { max = true; },
    unmaximize: () => { if (destroyed) throw new Error('Object has been destroyed'); max = false; },
    setFullScreen: (v) => { fsMode = !!v; },
    setAlwaysOnTop: (v) => { if (destroyed) throw new Error('Object has been destroyed'); onTop = !!v; },
    setContentProtection: (v) => { if (destroyed) throw new Error('Object has been destroyed'); protectedFlag = !!v; },
    restore: () => {},
    showInactive: () => {},
    _state: () => ({ destroyed, max, fsMode, cur, onTop, protectedFlag }),
  });
}

test('dock: closing a docked window lets another window dock, and back() unmaximizes if user maximized it', async () => {
  const w1 = makeFakeWin(101);
  const w2 = makeFakeWin(202);
  const fakeScreen = {
    screenToDipRect: (_w, r) => r,
    screenToDipPoint: (p) => p,
    getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
  };
  const dock = createDock({ screen: fakeScreen, windows: () => [w1, w2], hwndOf: (w) => w.hwnd, setTimeout: (fn) => setTimeout(fn, 10) });

  assert.equal(await dock.away(101, { x: 0, y: 0, width: 1920, height: 1080 }), 'docked');
  // User closes w1 directly without calling back()
  w1.destroy();
  // Now w2 MUST be able to dock instead of being permanently blocked by destroyed w1
  assert.equal(await dock.away(202, { x: 0, y: 0, width: 1920, height: 1080 }), 'docked');

  // User maximizes w2 while it is docked (originally w2 was NOT maximized, bounds 100,100 1000x800)
  w2.maximize();
  assert.equal(await dock.back(202), true);
  assert.equal(w2.isMaximized(), false, 'back() must unmaximize a window that was not maximized originally');
  assert.deepEqual(w2.getBounds(), { x: 100, y: 100, width: 1000, height: 800 });
});

test('dock: destroying a full-screen window during leaveFullScreen does not throw or leak listeners', async () => {
  const w = makeFakeWin(303, { fullScreen: true });
  const fakeScreen = {
    screenToDipRect: (_w, r) => r,
    screenToDipPoint: (p) => p,
    getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
  };
  let timerFn = null;
  const dock = createDock({
    screen: fakeScreen,
    windows: () => [w],
    hwndOf: (x) => x.hwnd,
    setTimeout: (fn) => { timerFn = fn; return setTimeout(() => {}, 5000); },
  });
  const p = dock.away(303, { x: 0, y: 0, width: 1920, height: 1080 });
  w.destroy();
  if (timerFn) timerFn();
  const res = await p;
  assert.equal(res, null);
  assert.equal(w.listenerCount('leave-full-screen'), 0);
});

// ---------------------------------------------------------------------------
// 2. electron/pagepdf.js
// ---------------------------------------------------------------------------
test('pagepdf: rejects immediately when signal is already aborted and cleans up abort listener on success', async () => {
  const { pagePdf } = await import('../../electron/pagepdf.js');
  const ac = new AbortController();
  ac.abort();
  const beforeWins = mockState.windows.length;
  await assert.rejects(() => pagePdf('https://example.com', { signal: ac.signal }), /Stopped/);
  assert.equal(mockState.windows.length, beforeWins, 'must not open a BrowserWindow when already aborted');

  // Verify abort listener is removed after normal completion
  let added = 0; let removed = 0;
  const fakeSignal = {
    aborted: false,
    addEventListener(ev, fn) { if (ev === 'abort') added++; },
    removeEventListener(ev, fn) { if (ev === 'abort') removed++; },
  };
  const r = await pagePdf('https://example.com', { settle: 1, signal: fakeSignal });
  assert.ok(Buffer.isBuffer(r.pdf));
  assert.equal(added, 1);
  assert.equal(removed, 1, 'abort listener must be removed in finally');
});

test('pagepdf: timeout/abort does not trigger an unhandledRejection when window is destroyed', async () => {
  const { pagePdf } = await import('../../electron/pagepdf.js');
  const unhandled = [];
  const onUnh = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnh);
  mockState.onLoadURL = (wc) => new Promise((_, reject) => {
    wc.once('destroyed', () => reject(new Error('ERR_ABORTED: Object has been destroyed')));
  });
  try {
    await assert.rejects(() => pagePdf('https://slow.example', { timeoutMs: 25 }), /took longer/);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(unhandled.length, 0, `unexpected unhandledRejection: ${unhandled[0]?.message}`);
  } finally {
    mockState.onLoadURL = null;
    process.off('unhandledRejection', onUnh);
  }
});

// ---------------------------------------------------------------------------
// 3. electron/browser.js
// ---------------------------------------------------------------------------
test('electron/browser: appBase blocks case/userinfo/hex/localhost bypasses, allows other ports, and blocks subrequests + favicons', async () => {
  const { setupBrowser } = await import('../../electron/browser.js');
  const eng = setupBrowser({ partition: 'test-r3-browser' });
  eng.setAppBase('http://127.0.0.1:777');
  global.electronBrowserBlocked = (u) => (/169\.254\.169\.254/.test(u) ? 'Metadata blocked.' : '');
  try {
    // Bypasses that startsWith() missed:
    for (const bad of [
      'HTTP://127.0.0.1:777/api/settings',
      'http://user@127.0.0.1:777/api/settings',
      'http://0x7f000001:777/api/settings',
      'http://localhost:777/api/settings',
    ]) {
      await assert.rejects(() => eng.op('c1', 'open', { url: bad }), /Comedy Harness itself/, `should block ${bad}`);
    }
    // Port prefix false positive: :7770 is NOT :777!
    const ok = await eng.op('c1', 'open', { url: 'http://127.0.0.1:7770/app' });
    assert.equal(ok.ok, true);

    // Subrequests to appBase must be cancelled by onBeforeRequest
    const ses = mockState.sessions.get('test-r3-browser');
    let reqRes = null;
    ses._handlers.beforeReq({ id: 99, timestamp: 1, url: 'http://127.0.0.1:777/api/settings', resourceType: 'xhr' }, (r) => { reqRes = r; });
    assert.equal(reqRes?.cancel, true, 'subrequests to Comedy Harness appBase must be cancelled');

    // Favicon pointing at appBase or metadata IP must NEVER be fetched
    const view = mockState.views.at(-1);
    ses._fetches.length = 0;
    view.webContents.emit('page-favicon-updated', {}, ['http://127.0.0.1:777/api/settings', 'http://169.254.169.254/latest/meta-data/']);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(ses._fetches.length, 0, 'blocked/appBase favicon URLs must not be fetched');

    // state('') returns chatId 'default' consistently
    await eng.op('', 'open', { url: 'about:blank' });
    assert.equal(eng.state('').chatId, 'default');
    assert.equal(eng.state().chatId, 'default');

    // input({ type: 'key' }) with missing key rejects cleanly with a clear error instead of native conversion failure
    await assert.rejects(() => eng.input('c1', '', { type: 'key' }), /key/i);
  } finally {
    delete global.electronBrowserBlocked;
    eng.destroy();
  }
});

test('electron/browser: waitLoad does not stall 15s when navigation finishes synchronously (e.g. #hash / fast load)', async () => {
  const { setupBrowser } = await import('../../electron/browser.js');
  const eng = setupBrowser({ partition: 'test-r3-waitload' });
  try {
    const t0 = Date.now();
    await eng.op('fast', 'navigate', { url: 'https://example.com/#section' });
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 2000, `navigate took ${elapsed}ms instead of completing immediately when not loading`);
  } finally {
    eng.destroy();
  }
});

// ---------------------------------------------------------------------------
// 4. electron/updatewindow.js
// ---------------------------------------------------------------------------
test('updatewindow: closing window externally clears timer and does not throw on destroyed window', async () => {
  const { runUpdateWindow } = await import('../../electron/updatewindow.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r3-upwin-'));
  const status = path.join(dir, 'u.status');
  fs.writeFileSync(path.join(dir, 'u.json'), JSON.stringify({
    title: 'Update', head: 'Updating', log: 'Log', close: 'Close', failed: 'Failed', failedWhy: 'Why',
    steps: { close: ['Closing', 0, 200, 10], open: ['Opening', 800, 1000, 10] },
  }));
  fs.writeFileSync(status, 'close\n');
  try {
    await runUpdateWindow(status);
    const win = mockState.windows.at(-1);
    win.destroy(); // closed externally
    fs.unlinkSync(status); // now lastStep returns null on next tick
    // Wait past one 250ms tick — if timer wasn't cleared or didn't guard isDestroyed(), an uncaught exception fires!
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(win.isDestroyed(), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. electron/setupmode.js
// ---------------------------------------------------------------------------
test('setupmode: will-navigate blocks port-prefix bypasses (e.g. :port0) and only allows exact origin', async () => {
  const { runSetupMode } = await import('../../electron/setupmode.js');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r3-setupmode-'));
  const prevData = process.env.COMEDY_DATA;
  const prevSys = process.env.COMEDY_SETUP_SYSTEM;
  process.env.COMEDY_DATA = dataDir;
  process.env.COMEDY_SETUP_SYSTEM = '0';
  try {
    await runSetupMode('setup');
    const win = mockState.windows.at(-1);
    const loaded = new URL(win.webContents._url);
    const fakePrefixUrl = `${loaded.origin}0/evil`;
    let prevented = false;
    win.webContents.emit('will-navigate', { preventDefault: () => { prevented = true; } }, fakePrefixUrl);
    assert.equal(prevented, true, `must block port-prefix origin ${fakePrefixUrl} against ${loaded.origin}`);
    let samePrevented = false;
    win.webContents.emit('will-navigate', { preventDefault: () => { samePrevented = true; } }, `${loaded.origin}/setup.html`);
    assert.equal(samePrevented, false, 'same origin should be allowed');
    win.destroy();
  } finally {
    if (prevData === undefined) delete process.env.COMEDY_DATA; else process.env.COMEDY_DATA = prevData;
    if (prevSys === undefined) delete process.env.COMEDY_SETUP_SYSTEM; else process.env.COMEDY_SETUP_SYSTEM = prevSys;
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
