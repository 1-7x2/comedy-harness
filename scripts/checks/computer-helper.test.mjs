// Tests for the Windows native Computer Use helper (lib/computer/{helper.cs,build.js,client.js}).
// Default tests are strictly read-only (no cursor moves, typing, focus changes, or windows opened).
// Set COMEDY_COMPUTER_LIVE=1 to run the interactive end-to-end WinForms fixture tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHelper, findCsc, helperSources } from '../../lib/computer/build.js';
import { startHelper } from '../../lib/computer/client.js';

const IS_WIN = process.platform === 'win32';
const LIVE = process.env.COMEDY_COMPUTER_LIVE === '1';
const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function waitForEvent(events, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const hit = events.find(predicate);
      if (hit) { resolve(hit); return; }
      if (Date.now() - start >= timeoutMs) {
        reject(new Error(`Timed out waiting for fixture event (seen: ${JSON.stringify(events)})`));
        return;
      }
      setTimeout(check, 20);
    };
    check();
  });
}

test('computer helper: default non-intrusive suite', { skip: !IS_WIN && 'Windows-only helper' }, async (t) => {
  const sources = helperSources();
  assert.equal(sources.length, 2);
  assert.ok(sources[0].endsWith('helper.cs'));
  assert.ok(sources[1].endsWith('overlay.cs') || sources[1].endsWith('overlay-stub.cs'));

  const exe = await buildHelper();
  assert.ok(fs.existsSync(exe), `built exe exists: ${exe}`);

  // Second call reuses the cached binary without recompiling.
  const t0 = performance.now();
  const exe2 = await buildHelper();
  const cachedMs = performance.now() - t0;
  assert.equal(exe2, exe);
  assert.ok(cachedMs < 500, `cached buildHelper should be fast, took ${cachedMs.toFixed(1)}ms`);

  const helper = await startHelper({ exe });
  try {
    assert.equal(helper.alive, true);
    assert.ok(Number.isInteger(helper.pid) && helper.pid > 0);

    await t.test('hello and ping', async () => {
      const info = await helper.call('hello');
      assert.equal(info.version, '1');
      assert.equal(info.pid, helper.pid);
      assert.ok(typeof info.dpiAwareness === 'string' && info.dpiAwareness.length > 0);
      assert.ok(typeof info.osVersion === 'string' && info.osVersion.length > 0);

      const pong = await helper.call('ping');
      assert.deepEqual(pong, {});
    });

    let primaryScreen;
    await t.test('screens', async () => {
      const res = await helper.call('screens');
      assert.ok(Array.isArray(res.screens) && res.screens.length >= 1);
      primaryScreen = res.screens.find((s) => s.primary) || res.screens[0];
      assert.ok(primaryScreen.primary === true);
      assert.ok(primaryScreen.width > 0 && primaryScreen.height > 0);
      assert.ok(primaryScreen.scale > 0);
      assert.ok(primaryScreen.workArea && primaryScreen.workArea.width > 0);
      assert.ok(res.virtual && res.virtual.width >= primaryScreen.width && res.virtual.height >= primaryScreen.height);
    });

    let curPos;
    await t.test('cursor', async () => {
      curPos = await helper.call('cursor');
      assert.ok(Number.isInteger(curPos.x) && Number.isInteger(curPos.y));
    });

    await t.test('capture primary scaled to maxWidth 400 with grayscale thumb', async () => {
      const cap = await helper.call('capture', {
        maxWidth: 400,
        thumb: { width: 32, height: 18 },
      });
      assert.ok(typeof cap.data === 'string' && cap.data.length > 100);
      assert.ok(cap.width > 0 && cap.width <= 400);
      assert.ok(cap.height > 0);
      assert.ok(cap.scale > 0 && cap.scale <= 1);
      assert.equal(cap.source.width, primaryScreen.width);
      assert.equal(cap.source.height, primaryScreen.height);
      assert.ok(cap.cursor && Number.isInteger(cap.cursor.x) && Number.isInteger(cap.cursor.y));

      const png = Buffer.from(cap.data, 'base64');
      assert.equal(png.subarray(0, 8).compare(PNG_MAGIC), 0, 'PNG magic bytes');
      assert.equal(png.readUInt32BE(16), cap.width, 'IHDR width matches');
      assert.equal(png.readUInt32BE(20), cap.height, 'IHDR height matches');

      assert.equal(cap.thumbWidth, 32);
      assert.equal(cap.thumbHeight, 18);
      const thumbBuf = Buffer.from(cap.thumb, 'base64');
      assert.equal(thumbBuf.length, 32 * 18);
    });

    await t.test('capture region with grid, marks, and out file', async () => {
      const tmpOut = path.join(os.tmpdir(), `comedy-capture-${process.pid}-${Date.now()}.png`);
      try {
        const cap = await helper.call('capture', {
          x: primaryScreen.x,
          y: primaryScreen.y,
          width: 320,
          height: 240,
          grid: 50,
          marks: [
            { x: primaryScreen.x + 80, y: primaryScreen.y + 60, kind: 'cross', label: 'A' },
            { x: primaryScreen.x + 160, y: primaryScreen.y + 120, kind: 'dot', label: 'B' },
            { x: primaryScreen.x + 200, y: primaryScreen.y + 140, w: 60, h: 40, kind: 'box', label: 'Box' },
          ],
          out: tmpOut,
        });
        assert.equal(cap.path, tmpOut);
        assert.equal(cap.data, undefined);
        assert.equal(cap.width, 320);
        assert.equal(cap.height, 240);
        assert.equal(cap.scale, 1);
        const png = fs.readFileSync(tmpOut);
        assert.equal(png.subarray(0, 8).compare(PNG_MAGIC), 0);
        assert.equal(png.readUInt32BE(16), 320);
        assert.equal(png.readUInt32BE(20), 240);
      } finally {
        try { fs.rmSync(tmpOut, { force: true }); } catch { /* ignore */ }
      }
    });

    await t.test('capture jpeg format', async () => {
      const cap = await helper.call('capture', {
        x: primaryScreen.x,
        y: primaryScreen.y,
        width: 240,
        height: 180,
        format: 'jpeg',
        quality: 75,
      });
      const jpg = Buffer.from(cap.data, 'base64');
      assert.equal(jpg[0], 0xff);
      assert.equal(jpg[1], 0xd8);
      assert.equal(jpg[2], 0xff);
      assert.equal(cap.width, 240);
      assert.equal(cap.height, 180);
    });

    await t.test('windows list is non-empty and excludes helper pid', async () => {
      const res = await helper.call('windows');
      assert.ok(Array.isArray(res.windows) && res.windows.length > 0, 'at least one visible window');
      for (let i = 0; i < res.windows.length; i++) {
        const w = res.windows[i];
        assert.notEqual(w.pid, helper.pid, 'helper pid must be excluded');
        assert.equal(w.z, i);
        assert.equal(typeof w.hwnd, 'number');
        assert.equal(typeof w.title, 'string');
        assert.equal(typeof w.elevated, 'boolean');
      }
    });

    await t.test('foreground window info', async () => {
      const fg = await helper.call('foreground');
      assert.equal(typeof fg.hwnd, 'number');
      assert.equal(typeof fg.title, 'string');
      assert.equal(typeof fg.process, 'string');
      assert.notEqual(fg.pid, helper.pid);
    });

    await t.test('element_at at cursor and find on foreground window', async () => {
      const at = await helper.call('element_at', { x: curPos.x, y: curPos.y });
      if (at.element) {
        assert.equal(typeof at.element.ref, 'number');
        assert.equal(typeof at.element.type, 'string');
        assert.equal(typeof at.element.password, 'boolean');
      }

      const found = await helper.call('find', { text: 'a' });
      assert.ok(Array.isArray(found.elements));
      assert.ok(found.elements.length <= 20);
    });

    await t.test('watch on and off', async () => {
      await helper.call('watch', { on: true });
      await helper.call('watch', { on: false });
    });

    await t.test('settle waits until an area is still, and the picture can be made from its last look', async () => {
      const area = { x: curPos.x - (curPos.x % 8), y: curPos.y - (curPos.y % 8), width: 200, height: 120, thumb: { width: 50, height: 30 } };
      const before = await helper.call('settle', { ...area, before: true });
      assert.equal(Buffer.from(before.thumb, 'base64').length, 1500);
      const after = await helper.call('settle', { ...area, min_ms: 1, quiet_ms: 30, nothing_ms: 60, max_ms: 600 });
      assert.equal(Buffer.from(after.thumb, 'base64').length, 1500);
      assert.equal(typeof after.settled, 'boolean'); assert.equal(typeof after.moved, 'boolean'); assert.ok(after.looks >= 1 && after.ms >= 1);
      for (const last of [true, true, false]) { // the second time there is no last look left: it takes a new one
        const pic = await helper.call('capture', { x: area.x + 20, y: area.y + 20, width: 100, height: 60, format: 'png', cursor: false, last });
        assert.deepEqual([pic.width, pic.height], [100, 60]); assert.equal(Buffer.from(pic.data, 'base64').subarray(1, 4).toString(), 'PNG');
      }
    });

    await t.test('text: words with their places, where Windows can read them', async () => {
      const r = await helper.call('text', { x: 0, y: 0, width: 800, height: 400, scale: 1.5 }).catch((e) => { assert.match(e.message, /not part of this helper|language|recogni/i); return null; });
      if (!r) return;
      assert.ok(Array.isArray(r.lines));
      for (const l of r.lines.slice(0, 5)) { assert.equal(typeof l.text, 'string'); assert.ok(l.x >= -2 && l.y >= -2 && l.x + l.width <= 804 && l.y + l.height <= 404, JSON.stringify(l)); assert.ok(l.words.length > 0); }
    });

    await t.test('the controls of the front window: numbers from 1 on, kept while they are there, and looked up again', async () => {
      const list = await helper.call('element_tree', { interactive_only: true, texts: true, fresh: true, max: 60 });
      assert.ok(Array.isArray(list.elements));
      const controls = list.elements.filter((e) => e.usable !== false);
      for (const e of list.elements) if (e.usable === false) { assert.equal(e.ref, undefined, 'a text needs no number'); assert.ok(e.name); }
      if (!controls.length) return; // a session without a desktop
      assert.equal(Math.min(...controls.map((e) => e.ref)), 1);
      const again = await helper.call('element_tree', { interactive_only: true, max: 60, hwnd: list.window.hwnd }); const same = again.elements.filter((e) => controls.some((c) => c.ref === e.ref && c.type === e.type));
      assert.ok(same.length >= controls.length / 2, `${same.length} of ${controls.length} kept their number`);
      const box = await helper.call('element_box', { ref: controls[0].ref, reveal: false }); assert.ok(box.gone || box.element);
      if (box.element?.width > 0 && !box.element.offscreen) assert.ok(box.x >= box.element.x && box.x <= box.element.x + box.element.width);
      await assert.rejects(() => helper.call('element_box', { ref: 987654 }), /not found/);
    });

    await t.test('cancel stops input that is still waiting its turn: not one key is pressed', async () => {
      const busy = helper.call('settle', { x: 0, y: 0, width: 64, height: 64, thumb: { width: 8, height: 8 }, min_ms: 200, nothing_ms: 300 });
      const keys = helper.call('key', { keys: ['f24'], repeat: 5 }); const stop = helper.call('cancel');
      await stop; await busy;
      assert.deepEqual([(await keys).pressed, (await keys).stopped], [0, true]);
    });

    await t.test('unknown command returns an error', async () => {
      await assert.rejects(
        () => helper.call('definitely_not_a_real_command'),
        /Unknown command/,
      );
    });
  } finally {
    await helper.close();
    assert.equal(helper.alive, false);
  }

  await t.test('helper exits cleanly when stdin closes without quit', async () => {
    const child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let outBuf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { outBuf += d; });

    const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
    child.stdin.write(JSON.stringify({ id: 1, cmd: 'ping' }) + '\n');
    await new Promise((resolve, reject) => {
      const start = Date.now();
      const poll = () => {
        if (outBuf.includes('\n')) { resolve(); return; }
        if (Date.now() - start > 4000) { reject(new Error('No ping reply')); return; }
        setTimeout(poll, 20);
      };
      poll();
    });

    child.stdin.end();
    const res = await Promise.race([
      exited,
      new Promise((_, reject) => setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        reject(new Error('Helper did not exit within 3s after stdin closed'));
      }, 3000)),
    ]);
    assert.equal(res.code, 0);
  });
});

test('computer helper: live interactive WinForms fixture', {
  skip: (!IS_WIN && 'Windows-only helper') || (!LIVE && 'set COMEDY_COMPUTER_LIVE=1 to run live input tests'),
}, async () => {
  const csc = findCsc();
  assert.ok(csc, 'csc.exe found');

  const fixtureSrc = path.join(THIS_DIR, 'fixtures', 'computer', 'target.cs');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-computer-target-'));
  const targetExe = path.join(tmpDir, 'target.exe');
  execFileSync(csc, [
    '/nologo',
    '/target:winexe',
    '/platform:anycpu',
    '/optimize+',
    '/r:System.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Web.Extensions.dll',
    `/out:${targetExe}`,
    fixtureSrc,
  ], { windowsHide: true, timeout: 60000 });

  const helper = await startHelper();
  const origCursor = await helper.call('cursor');
  const origFg = await helper.call('foreground');
  const userInputs = [];
  const offInput = helper.on('user_input', (e) => userInputs.push(e));
  const offEsc = helper.on('user_escape', (e) => userInputs.push(e));

  const target = spawn(targetExe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: false });
  const events = [];
  let lineBuf = '';
  target.stdout.setEncoding('utf8');
  target.stdout.on('data', (chunk) => {
    lineBuf += chunk;
    let nl;
    while ((nl = lineBuf.indexOf('\n')) !== -1) {
      const line = lineBuf.slice(0, nl).trim();
      lineBuf = lineBuf.slice(nl + 1);
      if (line) {
        try { events.push(JSON.parse(line)); } catch { /* ignore */ }
      }
    }
  });

  try {
    const ready = await waitForEvent(events, (e) => e.event === 'ready', 6000);
    await helper.call('watch', { on: true });

    // Focus target window
    const foc = await helper.call('window', { hwnd: ready.hwnd, op: 'focus' });
    assert.equal(foc.focused, true, 'target window focused');

    // Capture the fixture window directly
    const winCap = await helper.call('capture', { window: ready.hwnd });
    assert.ok(winCap.width >= 400 && winCap.height >= 300);
    assert.equal(Buffer.from(winCap.data, 'base64').subarray(0, 8).compare(PNG_MAGIC), 0);

    // Inspect UIA element tree
    const tree = await helper.call('element_tree', { hwnd: ready.hwnd, depth: 5 });
    const btnEl = tree.elements.find((e) => e.type === 'Button' && e.name === 'Click Me');
    const txtEl = tree.elements.find((e) => (e.type === 'Edit' || e.type === 'Document') && e.automationId === 'TestInput');
    const chkEl = tree.elements.find((e) => e.type === 'CheckBox' && e.name === 'Enable Feature');
    assert.ok(btnEl, 'Button found in element_tree');
    assert.ok(txtEl, 'TextBox found in element_tree');
    assert.ok(chkEl, 'CheckBox found in element_tree');

    // Click button by coordinates
    await helper.call('mouse', { action: 'click', x: ready.button.x, y: ready.button.y });
    await waitForEvent(events, (e) => e.event === 'click' && e.count === 1);

    // Click button by UIA ref
    await helper.call('element', { ref: btnEl.ref, action: 'click' });
    await waitForEvent(events, (e) => e.event === 'click' && e.count === 2);

    // Type unicode text into TextBox
    await helper.call('mouse', { action: 'click', x: ready.textbox.x, y: ready.textbox.y });
    const typed = await helper.call('type', { text: 'Hi 👋 Привет\n' });
    assert.ok(typed.typed >= 12);
    const textEv = await waitForEvent(
      events,
      (e) => e.event === 'text' && e.value.includes('Hi 👋 Привет') && e.value.includes('\n'),
    );
    assert.ok(textEv.value.startsWith('Hi 👋 Привет'));

    // Verify focused_element sees the text box value
    const focusedEl = await helper.call('focused_element');
    assert.ok(focusedEl.element && focusedEl.element.password === false);
    assert.ok(focusedEl.element.value.includes('Hi 👋 Привет'));

    // Select all and delete via key chords
    await helper.call('key', { keys: ['ctrl+a', 'delete'] });
    await waitForEvent(events, (e) => e.event === 'text' && e.value === '');

    // Toggle checkbox via UIA action
    const toggled = await helper.call('element', { ref: chkEl.ref, action: 'toggle' });
    await waitForEvent(events, (e) => e.event === 'checked' && e.value === true);
    assert.equal(toggled.element.toggle, 'on');

    // Scroll down over the drag/scroll panel (positive amount = scroll down = negative Win32 wheel delta)
    await helper.call('mouse', { action: 'scroll', x: ready.scrollPoint.x, y: ready.scrollPoint.y, amount: 3 });
    const wheelEv = await waitForEvent(events, (e) => e.event === 'wheel');
    assert.ok(wheelEv.delta < 0, `expected negative Win32 wheel delta for scroll down, got ${wheelEv.delta}`);

    // Drag across the panel
    await helper.call('mouse', {
      action: 'drag',
      x: ready.dragFrom.x,
      y: ready.dragFrom.y,
      to_x: ready.dragTo.x,
      to_y: ready.dragTo.y,
      duration_ms: 140,
    });
    const dragEv = await waitForEvent(events, (e) => e.event === 'drag');
    assert.ok(Math.abs(dragEv.from.x - ready.dragFrom.x) <= 4);
    assert.ok(Math.abs(dragEv.from.y - ready.dragFrom.y) <= 4);
    assert.ok(Math.abs(dragEv.to.x - ready.dragTo.x) <= 4);
    assert.ok(Math.abs(dragEv.to.y - ready.dragTo.y) <= 4);
    assert.ok(dragEv.moves > 0, 'smooth drag emitted intermediate move events');

    // Brief pause so any queued watch events would flush before we check
    await new Promise((r) => setTimeout(r, 80));
    await helper.call('watch', { on: false });
    assert.equal(userInputs.length, 0, `injected input must not emit user_input events, saw: ${JSON.stringify(userInputs)}`);
  } finally {
    offInput();
    offEsc();
    try { await helper.call('watch', { on: false }); } catch { /* ignore */ }
    try { target.stdin.end(); } catch { /* ignore */ }
    try { target.kill(); } catch { /* ignore */ }
    try { await helper.call('mouse', { action: 'move', x: origCursor.x, y: origCursor.y }); } catch { /* ignore */ }
    if (origFg && origFg.hwnd) {
      try { await helper.call('window', { hwnd: origFg.hwnd, op: 'focus' }); } catch { /* ignore */ }
    }
    await helper.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});
