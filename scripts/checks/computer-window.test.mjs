// Comedy Harness gets out of the way while the AI uses the computer (lib/computer/index.js), with a pretend helper and
// no desktop app (no corner window: computer-dock.test.mjs has that), so its windows are minimised:
// minimised before every action (also after an OK brought it back, or the user opened it), back as it was when the
// AI is done, and the same for screen_capture's screenshotOnly. The real thing was checked live with the desktop app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createComputer } from '../../lib/computer/index.js';

const SELF = 4242;
// A 1×1 PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function pretendHelper() {
  const wins = [
    { hwnd: 11, pid: SELF, title: 'Comedy Harness', process: 'Comedy Harness.exe', x: -9, y: -9, width: 1938, height: 1098, visible: true, minimized: false, maximized: true },
    { hwnd: 22, pid: 777, title: 'Discord', process: 'Discord.exe', x: 100, y: 100, width: 1200, height: 800, visible: true, minimized: false },
    { hwnd: 33, pid: SELF, title: 'Comedy Harness (a chat window)', process: 'Comedy Harness.exe', x: 2100, y: 50, width: 1200, height: 900, visible: true, minimized: false }, // on the second screen
  ];
  const w = (hwnd) => wins.find((x) => x.hwnd === hwnd);
  const st = { fg: 22, log: [] };
  const h = {
    alive: true,
    on() {},
    close() { h.alive = false; },
    async call(cmd, args = {}) {
      if (cmd === 'window') st.log.push(`${args.op} ${args.hwnd}`);
      switch (cmd) {
        case 'screens': return { screens: [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 1920, height: 1080 }] };
        case 'windows': return { windows: wins.map((x) => ({ ...x, foreground: x.hwnd === st.fg })) };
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
const make = () => { const p = pretendHelper(); return { ...p, c: createComputer({ selfPids: [SELF], start: async () => p.h }) }; };
const ctx = { sessionId: 'chat1' };

test('the first action minimises Comedy Harness on that screen only, and done brings it back as it was', async () => {
  const { c, w, st } = make();
  try {
    const r = await c.run({ action: 'screenshot' }, ctx);
    assert.match(r.text, /^Screenshot/);
    assert.equal(w(11).minimized, true, 'the main window steps aside');
    assert.equal(w(33).minimized, false, 'a Comedy Harness window on the other screen stays');
    assert.equal(w(22).minimized, false, 'other apps are not touched');
    const done = await c.run({ action: 'done' }, ctx);
    assert.match(done.text, /back on screen/);
    assert.equal(w(11).minimized, false);
    assert.equal(st.fg, 11, 'and it is in front again');
  } finally { await c.close(); }
});

test('after an OK brought it back (surface), the next action minimises it again and gives the keys back', async () => {
  const { c, w, st } = make();
  try {
    await c.run({ action: 'screenshot' }, ctx); // the front window is Discord: remembered
    await c.surface('chat1');
    assert.equal(w(11).minimized, false, 'back on screen for the approval');
    assert.equal(st.fg, 11);
    st.log.length = 0;
    await c.run({ action: 'screenshot' }, ctx);
    assert.equal(w(11).minimized, true, 'out of the way again');
    assert.deepEqual(st.log, ['minimize 11', 'focus 22'], 'Discord gets the keyboard back');
    await c.surface('other chat'); // another chat's approval does not bring it back
    assert.equal(w(11).minimized, true);
  } finally { await c.close(); }
});

test('the user opening Comedy Harness mid-session does not leave it covering the screen', async () => {
  const { c, w } = make();
  try {
    await c.run({ action: 'screenshot' }, ctx);
    w(11).minimized = false; // clicked on the taskbar
    await c.run({ action: 'windows' }, ctx);
    assert.equal(w(11).minimized, true);
    await c.release('chat1'); // the turn ended
    assert.equal(w(11).minimized, false, 'back when the AI is done');
  } finally { await c.close(); }
});

test('screen_capture: minimised for the picture, back for an OK, back when the turn ends', async () => {
  const { c, w, st } = make();
  try {
    const shot = await c.screenshotOnly({ display: 0, chatId: 'chat2' });
    assert.match(shot.image, /^data:image\/png;base64,/);
    assert.equal(w(11).minimized, true);
    assert.equal(w(33).minimized, false);
    await c.surface('chat2');
    assert.equal(w(11).minimized, false);
    await c.screenshotOnly({ display: 0, chatId: 'chat2' });
    assert.equal(w(11).minimized, true);
    await c.release('chat1'); // a different chat's turn ending leaves it
    assert.equal(w(11).minimized, true);
    await c.release('chat2');
    assert.equal(w(11).minimized, false);
    assert.equal(st.fg, 11);
  } finally { await c.close(); }
});
