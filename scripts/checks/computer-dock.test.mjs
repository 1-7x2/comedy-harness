// The corner window while the AI uses the computer: lib/computer/index.js with a pretend helper and a pretend dock
// (the window in the way becomes the corner window, the keyboard goes to the app behind it, an OK keeps it in view and
// the user's hands then are not a take-over, a click under it moves it first), and electron/dock.js itself with a
// pretend Electron (where it goes, what it remembers, how it comes back). The real thing was checked live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createComputer } from '../../lib/computer/index.js';
import { createDock, cornerFor } from '../../electron/dock.js';

const SELF = 4242;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pretendHelper() {
  const wins = [
    { hwnd: 11, pid: SELF, title: 'Comedy Harness', x: -9, y: -9, width: 1938, height: 1098, visible: true, minimized: false, maximized: true },
    { hwnd: 22, pid: 777, title: 'Discord', x: 100, y: 100, width: 1200, height: 800, visible: true, minimized: false },
    { hwnd: 33, pid: SELF, title: 'Comedy Harness (a chat window)', x: 2100, y: 50, width: 1200, height: 900, visible: true, minimized: false },
  ];
  const w = (hwnd) => wins.find((x) => x.hwnd === hwnd);
  const st = { fg: 11, log: [], on: {} };
  const h = {
    alive: true,
    on(ev, fn) { st.on[ev] = fn; },
    close() { h.alive = false; },
    async call(cmd, args = {}) {
      if (cmd === 'window') st.log.push(`${args.op} ${args.hwnd}`);
      if (cmd === 'mouse') st.log.push(`mouse ${args.action} ${args.x},${args.y}`);
      switch (cmd) {
        case 'screens': return { screens: [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 1920, height: 1080 }] };
        case 'windows': return { windows: wins.map((x) => ({ ...x })) };
        case 'window': {
          const x = w(args.hwnd);
          if (args.op === 'minimize') x.minimized = true;
          if (args.op === 'restore') x.minimized = false;
          if (args.op === 'focus') st.fg = x.hwnd;
          return { ok: true };
        }
        case 'foreground': return { ...w(st.fg), hwnd: st.fg };
        case 'focused_element': return { element: null };
        case 'capture': return { data: PNG, width: 1280, height: 720, cursor: { x: 5, y: 5 }, thumb: args.thumb ? Buffer.alloc(args.thumb.width * args.thumb.height).toString('base64') : undefined };
        default: return {};
      }
    },
  };
  return { h, w, st };
}
// The controller's side of electron/dock.js: window 11 can be the corner window (bottom right of screen 0).
function pretendDock({ w, st }) {
  const held = new Map();
  const d = {
    ownsIt: false,
    away(hwnd) {
      st.log.push(`away ${hwnd}`);
      if (hwnd !== 11) return null;
      const x = w(hwnd);
      if (held.has(hwnd) && !x.maximized) return 'kept';
      if (!held.has(hwnd)) held.set(hwnd, { ...x });
      Object.assign(x, { x: 1488, y: 506, width: 420, height: 520, maximized: false });
      return 'docked';
    },
    back(hwnd) { st.log.push(`back ${hwnd}`); const was = held.get(hwnd); held.delete(hwnd); if (was) Object.assign(w(hwnd), was); return !!was; },
    show(hwnd) { st.log.push(`show ${hwnd}`); return true; },
    avoid(points) {
      const pts = points.filter(Boolean);
      st.log.push(`avoid ${pts.map((p) => `${p.x},${p.y}`).join(' ')}`);
      const x = w(11);
      if (!held.has(11) || !pts.some((p) => p.x >= x.x && p.x < x.x + x.width && p.y >= x.y && p.y < x.y + x.height)) return false;
      x.x = 12; // to the bottom-left corner
      return true;
    },
    owns: () => d.ownsIt,
    docked: () => [...held.keys()],
  };
  return d;
}
const make = () => {
  const p = pretendHelper();
  const dock = pretendDock(p);
  return { ...p, dock, c: createComputer({ selfPids: [SELF], dock, start: async () => p.h }) };
};
const ctx = { sessionId: 'chat1' };
const userClick = (st, x, y) => st.on.user_input({ kind: 'mouse', button: 'left', x, y });

test('the window in the way becomes the corner window, and the keyboard goes to the app behind it', async () => {
  const { c, w, st } = make();
  try {
    await c.run({ action: 'screenshot' }, ctx); // the user had just sent the message from Comedy Harness (in front)
    assert.equal(w(11).minimized, false, 'not minimised: it waits in the corner');
    assert.deepEqual([w(11).width, w(11).height, w(11).maximized], [420, 520, false]);
    assert.equal(w(33).minimized, false, 'a Comedy Harness window on the other screen stays');
    assert.ok(!st.log.includes('away 33'));
    assert.equal(st.fg, 22, 'the AI\'s keys go to Discord, never into Comedy Harness');
    st.log.length = 0;
    await c.run({ action: 'screenshot' }, ctx);
    assert.deepEqual(st.log, ['away 11'], 'already in the corner: nothing moves');
    const list = await c.run({ action: 'windows' }, ctx);
    assert.match(list.text, /Comedy Harness itself in a corner \(on top for the user, but left out of your screenshots/);
    const done = await c.run({ action: 'done' }, ctx);
    assert.match(done.text, /back on screen/);
    assert.deepEqual([w(11).width, w(11).maximized], [1938, true], 'back as it was, maximised');
    assert.equal(st.fg, 11, 'and in front');
  } finally { await c.close(); }
});

test('an OK keeps it in the corner, and the user\'s hands on Comedy Harness are not a take-over', async () => {
  const { c, w, st, dock } = make();
  try {
    await c.run({ action: 'screenshot' }, ctx);
    await sleep(650); // past the moment after the start when a hand on the mouse does not count
    dock.ownsIt = true; // the user clicks in the corner window, to read the chat
    userClick(st, 1600, 700);
    assert.equal(c.state().state, 'active');
    dock.ownsIt = false;
    st.log.length = 0;
    await c.surface('chat1'); // an approval: the card shows in the corner window
    assert.deepEqual(st.log, ['show 11'], 'it stays in the corner (nothing to restore)');
    assert.equal(w(11).width, 420);
    userClick(st, 300, 300); // on the way to the card, and anywhere else, while the OK waits
    assert.equal(c.state().state, 'active', 'not a take-over while Comedy Harness waits for the OK');
    st.fg = 11; // the user clicked Allow
    st.log.length = 0;
    await c.run({ action: 'screenshot' }, ctx);
    assert.deepEqual(st.log, ['away 11', 'focus 22'], 'the keyboard goes back to Discord');
    userClick(st, 300, 300); // letting go of the mouse
    assert.equal(c.state().state, 'active', 'a moment to let go of the mouse');
    await sleep(1550);
    userClick(st, 300, 300);
    assert.equal(c.state().state, 'takeover', 'after that, the user\'s click on another app takes over as always');
  } finally { await c.close(); }
});

test('a click under the corner window moves it out of the way first', async () => {
  const { c, w, st } = make();
  try {
    await c.run({ action: 'screenshot' }, ctx);
    st.log.length = 0;
    await c.run({ action: 'click', coordinate: [1100, 600] }, ctx); // 1650, 900 physical: in the corner window
    const avoid = st.log.findIndex((l) => l.startsWith('avoid'));
    const click = st.log.findIndex((l) => l.startsWith('mouse click'));
    assert.equal(st.log[avoid], 'avoid 1650,900');
    assert.ok(avoid >= 0 && avoid < click, 'it moves before the click');
    assert.equal(w(11).x, 12, 'to another corner');
    st.log.length = 0;
    await c.run({ action: 'drag', coordinate: [100, 100], to: [700, 400] }, ctx);
    assert.equal(st.log.find((l) => l.startsWith('avoid')), 'avoid 150,150 1050,600', 'both ends of a drag count');
  } finally { await c.close(); }
});

test('screen_capture: the corner window for the picture, still there for an OK, back when the turn ends', async () => {
  const { c, w, st } = make();
  try {
    await c.screenshotOnly({ display: 0, chatId: 'chat2' });
    assert.equal(w(11).width, 420);
    assert.equal(w(11).minimized, false);
    await c.surface('chat2');
    assert.equal(w(11).width, 420, 'the approval shows in the corner window');
    await c.screenshotOnly({ display: 0, chatId: 'chat2' });
    await c.release('chat1');
    assert.equal(w(11).width, 420, 'another chat\'s turn ending leaves it');
    await c.release('chat2');
    assert.deepEqual([w(11).width, w(11).maximized], [1938, true]);
    assert.equal(st.fg, 11);
  } finally { await c.close(); }
});

// ---- electron/dock.js with a pretend Electron: one 1920×1080 screen at 125% (1536×864 DIPs, taskbar 48 DIPs high)

function pretendElectron() {
  const S = 1.25;
  const display = { bounds: { x: 0, y: 0, width: 1536, height: 864 }, workArea: { x: 0, y: 0, width: 1536, height: 816 } };
  const screen = {
    screenToDipRect: (_w, r) => ({ x: r.x / S, y: r.y / S, width: r.width / S, height: r.height / S }),
    screenToDipPoint: (p) => ({ x: p.x / S, y: p.y / S }),
    getDisplayMatching: () => display,
  };
  const makeWin = (hwnd, bounds) => {
    const s = { bounds: { ...bounds }, normal: { x: 120, y: 80, width: 1280, height: 840 }, maximized: true, fullScreen: false, minimized: false, visible: true, focused: false, onTop: false, protect: false };
    return {
      s, hwnd,
      isDestroyed: () => false,
      isMaximized: () => s.maximized, isFullScreen: () => s.fullScreen, isMinimized: () => s.minimized, isVisible: () => s.visible, isFocused: () => s.focused,
      isAlwaysOnTop: () => s.onTop,
      getBounds: () => ({ ...s.bounds }), getNormalBounds: () => ({ ...(s.maximized ? s.normal : s.bounds) }),
      getMinimumSize: () => [420, 520],
      setBounds(b) { s.bounds = { ...b }; },
      unmaximize() { s.maximized = false; s.bounds = { ...s.normal }; },
      maximize() { s.maximized = true; s.normal = { ...s.bounds }; s.bounds = { x: 0, y: 0, width: 1536, height: 816 }; },
      minimize() { s.minimized = true; }, restore() { s.minimized = false; }, showInactive() { s.minimized = false; s.visible = true; },
      setAlwaysOnTop(on) { s.onTop = !!on; }, setContentProtection(on) { s.protect = !!on; },
      setFullScreen(on) { s.fullScreen = !!on; }, once() {},
    };
  };
  const main = makeWin(11, { x: 0, y: 0, width: 1536, height: 816 });
  const quick = makeWin(44, { x: 448, y: 200, width: 640, height: 132 });
  quick.s.maximized = false;
  const wins = [main, quick];
  const dock = createDock({ screen, windows: () => wins, hwndOf: (w) => w.hwnd, canDock: (w) => w !== quick });
  return { dock, main, quick };
}
const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 };

test('electron/dock: the smallest size in the bottom-right corner, on top, out of screenshots; back as it was', async () => {
  const { dock, main } = pretendElectron();
  assert.equal(await dock.away(11, SCREEN), 'docked');
  assert.deepEqual(main.s.bounds, { x: 1536 - 420 - 12, y: 816 - 520 - 12, width: 420, height: 520 }, 'above the taskbar, 12 DIPs from the edges');
  assert.equal(main.s.maximized, false);
  assert.equal(main.s.onTop, true);
  assert.equal(main.s.protect, true, 'left out of every screenshot');
  assert.deepEqual(dock.docked(), [11]);
  assert.equal(await dock.away(11, SCREEN), 'kept');
  main.s.bounds.x = 900; // the user moved it: it stays where they put it
  assert.equal(await dock.away(11, SCREEN), 'kept');
  assert.equal(main.s.bounds.x, 900);
  main.maximize(); // the user maximised it to read: the next action puts it back in the corner
  assert.equal(await dock.away(11, SCREEN), 'docked');
  assert.equal(main.s.bounds.width, 420);
  assert.equal(await dock.back(11), true);
  assert.equal(main.s.maximized, true, 'maximised again, as it was before the AI started');
  assert.deepEqual(main.s.normal, { x: 120, y: 80, width: 1280, height: 840 }, 'with its own size for when it is restored');
  assert.equal(main.s.onTop, false);
  assert.equal(main.s.protect, false);
  assert.deepEqual(dock.docked(), []);
});

test('electron/dock: only one corner window, not Quick Entry; a click under it moves it; the user\'s input in it is theirs', async () => {
  const { dock, main, quick } = pretendElectron();
  assert.equal(await dock.away(44, SCREEN), null, 'Quick Entry is minimised instead');
  await dock.away(11, SCREEN);
  const b = main.getBounds();
  const phys = (x, y) => ({ x: x * 1.25, y: y * 1.25 });
  assert.equal(dock.owns({ kind: 'mouse', ...phys(b.x + 50, b.y + 50) }), true, 'a click in the corner window');
  assert.equal(dock.owns({ kind: 'mouse', ...phys(300, 300) }), false, 'a click on another app');
  assert.equal(dock.owns({ kind: 'key' }), false, 'keys while another app has the keyboard');
  main.s.focused = true;
  assert.equal(dock.owns({ kind: 'key' }), true, 'keys typed into Comedy Harness');
  assert.equal(await dock.avoid([phys(300, 300)]), false, 'nothing under it: it stays');
  assert.equal(await dock.avoid([phys(b.x + 100, b.y + 100)]), true);
  assert.deepEqual(main.getBounds(), { x: 12, y: b.y, width: 420, height: 520 }, 'to the bottom-left corner');
  assert.equal(await dock.avoid([phys(100, 600)]), true, 'and back when the AI works there');
  assert.equal(main.getBounds().x, b.x);
  dock.show(11);
  assert.equal(main.s.onTop, true);
  main.s.minimized = true;
  dock.show(11);
  assert.equal(main.s.minimized, false, 'an OK brings a minimised corner window back into view');
  assert.equal(quick.s.onTop, false);
});

test('cornerFor: the first free corner, bottom right first; none when every corner has a point', () => {
  const work = { x: 0, y: 0, width: 1000, height: 800 };
  assert.deepEqual(cornerFor(work, 400, 300), { x: 588, y: 488, width: 400, height: 300 });
  assert.deepEqual(cornerFor(work, 400, 300, [{ x: 900, y: 700 }]), { x: 12, y: 488, width: 400, height: 300 });
  assert.deepEqual(cornerFor(work, 400, 300, [{ x: 900, y: 700 }, { x: 100, y: 700 }]), { x: 588, y: 12, width: 400, height: 300 });
  assert.equal(cornerFor(work, 400, 300, [{ x: 900, y: 700 }, { x: 100, y: 700 }, { x: 900, y: 100 }, { x: 100, y: 100 }]), null);
});
