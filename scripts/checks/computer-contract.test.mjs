// Step 41.1: Cross-platform computer tool backend contract, stub adapters, and pluggable registry tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKEND_CONTRACT_VERSION,
  CORE_COMMANDS,
  OVERLAY_COMMANDS,
  REQUIRED_COMMANDS,
  BACKEND_EVENTS,
  CAPABILITY_KEYS,
  validateBackendAdapter,
  assertBackendAdapter,
  validateBackendHandle,
  assertBackendHandle,
  getBackend,
  registerBackend,
  listBackends,
  backendStatus,
  createComputer,
} from '../../lib/computer/index.js';
import { win32Backend } from '../../lib/computer/backends/win32.js';
import { darwinBackend } from '../../lib/computer/backends/darwin.js';
import { linuxBackend } from '../../lib/computer/backends/linux.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeMockHandle() {
  const listeners = new Map();
  const calls = [];
  const handle = {
    alive: true,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    async close() {
      handle.alive = false;
    },
    async call(cmd, args = {}) {
      calls.push({ cmd, args });
      switch (cmd) {
        case 'screens':
          return { screens: [{ x: 0, y: 0, width: 1280, height: 800 }] };
        case 'windows':
          return { windows: [{ hwnd: 101, pid: 999, title: 'Terminal', x: 0, y: 0, width: 800, height: 600, visible: true, minimized: false }] };
        case 'foreground':
          return { hwnd: 101, pid: 999, title: 'Terminal' };
        case 'focused_element':
          return { element: null };
        case 'cursor':
          return { x: 400, y: 300 };
        case 'capture':
          return {
            data: PNG,
            width: 1280,
            height: 800,
            cursor: { x: 400, y: 300 },
            thumb: args.thumb ? Buffer.alloc(args.thumb.width * args.thumb.height).toString('base64') : undefined,
          };
        default:
          return { ok: true };
      }
    },
  };
  return { handle, calls, listeners };
}

test('built-in win32, darwin, and linux adapters all satisfy the formal backend contract', () => {
  assert.equal(BACKEND_CONTRACT_VERSION, 1);
  assert.ok(CORE_COMMANDS.includes('screens'));
  assert.ok(CORE_COMMANDS.includes('capture'));
  assert.ok(OVERLAY_COMMANDS.includes('overlay_bar'));
  assert.equal(REQUIRED_COMMANDS.length, CORE_COMMANDS.length + OVERLAY_COMMANDS.length);
  assert.deepEqual(BACKEND_EVENTS, ['bar', 'bar_hover', 'user_input', 'user_escape']);
  assert.ok(CAPABILITY_KEYS.includes('accessibility'));

  for (const adapter of [win32Backend, darwinBackend, linuxBackend]) {
    const v = validateBackendAdapter(adapter);
    assert.equal(v.ok, true, `${adapter.id} contract errors: ${v.errors.join(', ')}`);
  }

  const all = listBackends();
  assert.ok(all.some((b) => b.platform === 'win32'));
  assert.ok(all.some((b) => b.platform === 'darwin'));
  assert.ok(all.some((b) => b.platform === 'linux'));
});

// (macOS and Linux have real backends since roadmap Later 1: scripts/checks/computer-mac-linux.test.mjs. On a machine
// that is not one, they say why they cannot start.)
test('darwin and linux need their own system; an unknown OS clearly reports "not supported on this OS yet"', async () => {
  for (const plat of ['darwin', 'linux']) {
    if (plat === process.platform) continue;
    const st = backendStatus(plat);
    assert.equal(st.supported, false);
    assert.ok(st.reason.length > 10, st.reason);
    await assert.rejects(() => getBackend(plat).start({ platform: plat, env: {} }), (err) => err?.code === 'COMPUTER_UNSUPPORTED_OS');
  }
  for (const plat of ['freebsd']) {
    const adapter = getBackend(plat);
    assert.equal(validateBackendAdapter(adapter).ok, true);

    const status = backendStatus(plat);
    assert.equal(status.supported, false);
    assert.match(status.reason, /not supported on this OS yet/i);

    await assert.rejects(
      () => adapter.start({ platform: plat }),
      (err) => err?.code === 'COMPUTER_UNSUPPORTED_OS' && /not supported on this OS yet/i.test(err.message),
    );

    const comp = createComputer({ platform: plat });
    assert.equal(comp.backendInfo().supported, false);
    await assert.rejects(
      () => comp.run({ action: 'screenshot' }, { sessionId: `test-${plat}` }),
      (err) => err?.code === 'COMPUTER_UNSUPPORTED_OS' && /not supported on this OS yet/i.test(err.message),
    );
  }
});

test('contract validation rejects incomplete adapters and incomplete handles', () => {
  const badAdapter = validateBackendAdapter({ id: 'broken', platform: 'darwin' });
  assert.equal(badAdapter.ok, false);
  assert.ok(badAdapter.errors.length >= 3);
  assert.throws(() => assertBackendAdapter({}), /Invalid computer backend adapter/);

  const badHandle = validateBackendHandle({ call: () => {} });
  assert.equal(badHandle.ok, false);
  assert.throws(() => assertBackendHandle({}), /Invalid computer backend handle/);
});

test('pluggable macOS/Linux adapter registered against the contract drives createComputer end-to-end', async (t) => {
  const mock = makeMockHandle();
  assert.equal(validateBackendHandle(mock.handle).ok, true);

  const customMacAdapter = {
    id: 'darwin-mock-cg',
    platform: 'darwin',
    name: 'macOS Mock CoreGraphics',
    contractVersion: BACKEND_CONTRACT_VERSION,
    capabilities: {
      capture: true,
      input: true,
      windows: true,
      accessibility: true,
      ocr: false,
      overlay: false,
      inputWatch: true,
    },
    isSupported() { return { supported: true }; },
    async start() { return mock.handle; },
  };

  const restore = registerBackend(customMacAdapter);
  t.after(restore);

  assert.equal(backendStatus('darwin').supported, true);
  assert.equal(backendStatus('darwin').id, 'darwin-mock-cg');

  const comp = createComputer({ platform: 'darwin', selfPids: [42] });
  t.after(() => comp.close());

  const shot = await comp.run({ action: 'screenshot' }, { sessionId: 'mac-chat' });
  assert.ok(shot.text);
  assert.ok(mock.calls.some((c) => c.cmd === 'screens'));
  assert.ok(mock.calls.some((c) => c.cmd === 'capture'));

  const pos = await comp.run({ action: 'cursor_position' }, { sessionId: 'mac-chat' });
  assert.match(pos.text, /400/);

  const done = await comp.run({ action: 'done' }, { sessionId: 'mac-chat' });
  assert.match(done.text, /Done with the computer/i);
});
