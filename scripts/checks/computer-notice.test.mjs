// The notice in the middle of the screen when the user's own mouse or keys paused the AI (lib/computer/index.js with a
// pretend helper): it says what did it (moved, clicked, scrolled, pressed a key), in the app's language, and goes with
// Done, Stop or Keep control; Pause and Take over (which the user meant) show none; and the AI hears what happened.
// The card itself (lib/computer/overlay.cs) was checked live in every language: everything centred, Korean wrapped
// between words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createComputer } from '../../lib/computer/index.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pretendHelper() {
  const st = { notices: [], on: {} };
  const h = {
    alive: true,
    on(ev, fn) { st.on[ev] = fn; },
    close() { h.alive = false; },
    async call(cmd, args = {}) {
      switch (cmd) {
        case 'overlay_notice': st.notices.push(args); return { notice: args.on !== false };
        case 'screens': return { screens: [{ x: 0, y: 0, width: 1920, height: 1080 }] };
        case 'windows': return { windows: [{ hwnd: 22, pid: 777, title: 'Notepad', x: 100, y: 100, width: 900, height: 700, visible: true, minimized: false }] };
        case 'foreground': return { hwnd: 22, pid: 777, title: 'Notepad' };
        case 'focused_element': return { element: null };
        case 'capture': return { data: PNG, width: 1280, height: 720, cursor: { x: 5, y: 5 }, thumb: args.thumb ? Buffer.alloc(args.thumb.width * args.thumb.height).toString('base64') : undefined };
        default: return {};
      }
    },
  };
  return { h, st };
}
// The translator marks what it translated, so the test sees every word on the card went through it.
const t = (s) => `«${s}»`;
const make = () => {
  const p = pretendHelper();
  return { ...p, c: createComputer({ t, selfPids: [4242], start: async () => p.h }) };
};
const ctx = { sessionId: 'chat1' };
const lastNotice = (st) => st.notices[st.notices.length - 1];
const settle = () => sleep(20); // the bar and the notice are drawn without waiting
async function started(c) {
  await c.run({ action: 'screenshot' }, ctx);
  await sleep(650); // past the moment after the start when a hand on the mouse does not count
}
function moveMouse(st) {
  for (const x of [100, 160, 220]) st.on.user_input({ kind: 'mouse', button: 'move', x, y: 500 });
}

test('the mouse moved by the user: a notice in the middle of the screen says so, and goes with Done', async () => {
  const { c, st } = make();
  try {
    await started(c);
    moveMouse(st);
    await settle();
    assert.equal(c.state().state, 'takeover');
    const n = lastNotice(st);
    assert.equal(n.on, true);
    assert.equal(n.title, '«The AI is paused»');
    assert.equal(n.cause, '«You moved the mouse while the AI was working.»');
    assert.match(n.body, /^«The AI stops whenever you use the mouse or keyboard.*click Pause on the bar first\.\nClick Done to let it carry on\.»$/s);
    assert.deepEqual([n.labels.done, n.labels.keep, n.labels.stop], ['«Done»', '«Keep control»', '«Stop»']);
    assert.deepEqual([n.x, n.y], [960, 540], 'the middle of the AI\'s screen');
    const shown = st.notices.length;
    moveMouse(st); // more of the same while it shows: nothing new
    await settle();
    assert.equal(st.notices.length, shown);
    st.on.bar({ action: 'done' });
    await settle();
    assert.equal(c.state().state, 'active');
    assert.equal(lastNotice(st).on, false, 'gone when the AI carries on');
  } finally { await c.close(); }
});

test('it names what paused it: a click, the wheel, a key', async () => {
  for (const [input, words] of [
    [{ kind: 'mouse', button: 'left', x: 5, y: 5 }, 'You clicked while the AI was working.'],
    [{ kind: 'mouse', button: 'right', x: 5, y: 5 }, 'You clicked while the AI was working.'],
    [{ kind: 'mouse', button: 'wheel', x: 5, y: 5 }, 'You scrolled while the AI was working.'],
    [{ kind: 'key', x: 5, y: 5 }, 'You pressed a key while the AI was working.'],
  ]) {
    const { c, st } = make();
    try {
      await started(c);
      st.on.user_input(input);
      await settle();
      assert.equal(lastNotice(st)?.cause, `«${words}»`, JSON.stringify(input));
    } finally { await c.close(); }
  }
});

test('Pause and Take over on the bar show no notice: the user meant those', async () => {
  const { c, st } = make();
  try {
    await started(c);
    st.on.bar({ action: 'pause' });
    await settle();
    assert.equal(c.state().state, 'paused');
    st.on.bar({ action: 'resume' });
    st.on.bar({ action: 'takeover' });
    await settle();
    assert.equal(c.state().state, 'takeover');
    assert.equal(st.notices.length, 0);
  } finally { await c.close(); }
});

test('Keep control: the notice goes, the user keeps the computer, and it comes back only after the next accident', async () => {
  const { c, st } = make();
  try {
    await started(c);
    st.on.user_input({ kind: 'key', x: 5, y: 5 });
    await settle();
    assert.equal(lastNotice(st).on, true);
    st.on.bar({ action: 'keep' }); // the card hid itself
    await settle();
    assert.equal(c.state().state, 'takeover', 'the user still has the computer; the bar keeps Done');
    const count = st.notices.length;
    const busy = c.run({ action: 'screenshot' }, ctx); // the AI's next step waits; the bar redraws
    await settle();
    assert.equal(st.notices.length, count, 'not shown again');
    st.on.bar({ action: 'done' });
    await busy;
    await sleep(1550); // the moment to let go of the mouse
    st.on.user_input({ kind: 'mouse', button: 'left', x: 5, y: 5 });
    await settle();
    assert.equal(lastNotice(st).on, true, 'the next accident shows it again');
    assert.equal(lastNotice(st).cause, '«You clicked while the AI was working.»');
  } finally { await c.close(); }
});

test('Stop on the notice ends computer use; the AI hears what paused it', async () => {
  {
    const { c, st } = make();
    try {
      await started(c);
      moveMouse(st);
      await settle();
      const step = c.run({ action: 'click', coordinate: [400, 300] }, ctx); // waits while the user has the computer
      await settle();
      st.on.bar({ action: 'done' });
      const r = await step;
      assert.match(r.text, /^Not done: the user took over the computer \(they moved the mouse\) for \d+ s and then handed it back\./);
    } finally { await c.close(); }
  }
  {
    const { c, st } = make();
    try {
      await started(c);
      st.on.user_input({ kind: 'mouse', button: 'wheel', x: 5, y: 5 });
      await settle();
      st.on.bar({ action: 'stop' });
      await settle();
      assert.equal(c.state().state, 'stopped');
      await assert.rejects(c.run({ action: 'screenshot' }, ctx), /clicked Stop/);
    } finally { await c.close(); }
  }
});
