// What the computer tool does around a click or a text (lib/computer/index.js): naming a control by its words, looking up
// where it is right before the click, near misses, several actions in one call, stopping in the middle when the user
// takes over, scrolling and waiting for words, windows that stay behind, and the quick look after an action. A pretend
// helper: no screen or mouse is used. Run: node --test scripts/checks/computer-actions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createComputer, stepsOf, onlyLooks, COMPUTER_ACTIONS } from '../../lib/computer/index.js';
import { createGenericHandle } from '../../lib/computer/backends/generic.js';
import { blank } from '../../lib/computer/imaging.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SELF = 4242;
// Two screens side by side, a mail window in front and a browser behind it. controls: what the window has; every click or
// key changes the picture a little (still: false keeps it as it is).
function pretend({ controls = [], answers = {}, more = {} } = {}) {
  const wins = [
    { hwnd: 22, pid: 777, title: 'Mail', process: 'Mail.exe', x: 0, y: 0, width: 1920, height: 1080, visible: true, minimized: false },
    { hwnd: 33, pid: 778, title: 'Browser', process: 'browser.exe', x: 100, y: 100, width: 900, height: 700, visible: true, minimized: false },
    { hwnd: 44, pid: 779, title: 'Player', process: 'player.exe', x: 2000, y: 100, width: 900, height: 700, visible: true, minimized: false },
  ];
  const st = { log: [], on: {}, controls, seen: 0, still: false, fg: 22, answers };
  const box = (c) => ({ enabled: true, offscreen: false, ...c });
  const thumb = (a) => { const g = Buffer.alloc(a.thumb.width * a.thumb.height, 40); g.fill(200, 0, (st.seen % 9) * 40); return g.toString('base64'); };
  const h = {
    alive: true, on(ev, fn) { st.on[ev] = fn; }, close() { h.alive = false; },
    async call(cmd, a = {}) {
      st.log.push([cmd, a]);
      if (st.answers[cmd]) { const r = await st.answers[cmd](a); if (r !== undefined) return r; }
      switch (cmd) {
        case 'screens': return { screens: [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 1920, height: 1080 }] };
        case 'windows': return { windows: wins.map((w) => ({ ...w, foreground: w.hwnd === st.fg })) };
        case 'foreground': return wins.find((w) => w.hwnd === st.fg);
        case 'focused_element': return { element: null };
        case 'window': if (a.op === 'focus') st.fg = a.hwnd; return { focused: true };
        case 'capture': return { data: PNG, width: 1280, height: 720, ...(a.thumb ? { thumb: thumb(a) } : {}) };
        case 'settle': return { thumb: thumb(a), settled: true };
        case 'find': { const want = a.text.toLowerCase(); const hits = st.controls.filter((c) => c.name.toLowerCase().includes(want)).map((c) => ({ ...box(c), score: c.name.toLowerCase() === want ? 100 : 80 })).sort((p, q) => q.score - p.score); return { elements: hits, where: hits.length && hits.every((c) => c.offscreen) ? 'out of view' : 'front' }; }
        case 'element_tree': return { window: wins[0], elements: st.controls.map(box) };
        case 'element_box': { const c = st.controls.find((x) => x.ref === a.ref); if (!c) return { gone: true }; if (c.offscreen && a.reveal) { c.offscreen = false; st.seen++; } return { element: box(c), x: c.x + (c.width >> 1), y: c.y + (c.height >> 1), hwnd: 22 }; }
        case 'text': return { lines: [] };
        case 'mouse': case 'key': case 'type': if (!st.still) st.seen++; return {};
        default: return {};
      }
    },
  };
  return { st, h, wins, c: createComputer({ selfPids: [SELF], start: async () => h, ...more }), of: (cmd) => st.log.filter(([k]) => k === cmd).map(([, a]) => a) };
}
const button = (ref, name, x, y, more = {}) => ({ ref, type: 'Button', name, x, y, width: 100, height: 40, ...more });
const mine = { sessionId: 'c', turn: 't', sight: { sees: true, points: 'px', local: false } }; const small = { ...mine, sight: { sees: true, points: '1000', local: true } };
const clicks = (p) => p.of('mouse').filter((m) => m.action === 'click').map((m) => [m.x, m.y]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a control by its words: looked up right before the click; several get listed, none is guessed', async () => {
  const p = pretend({ controls: [button(1, 'Save', 100, 100), button(2, 'Save as…', 100, 200), button(3, 'Delete', 500, 100, { in: 'Letter to Ada' }), button(4, 'Delete', 500, 200, { in: 'Bill' }), { ref: 5, type: 'Text', name: 'Search', x: 700, y: 100, width: 60, height: 20 }, { ref: 6, type: 'Edit', name: 'Search', x: 700, y: 130, width: 200, height: 30 }] });
  try {
    const r = await p.c.run({ action: 'click', target: 'Save' }, mine); assert.deepEqual(clicks(p), [[150, 120]]); assert.match(r.text, /^Clicked at \(100, 80\) on Button "Save"\./);
    p.st.controls[0].x = 300; // the window moved it meanwhile
    await p.c.run({ action: 'click', ref: 1 }, mine); assert.deepEqual(clicks(p).at(-1), [350, 120], 'where it is now, not where it was');
    await p.c.run({ action: 'click', target: 'Save', window: 'Mail' }, mine); assert.equal(p.of('find').at(-1).hwnd, 22); const some = clicks(p).length; await p.c.run({ action: 'click', target: 'Save', window: 'the settings app' }, mine); assert.equal(clicks(p).length, some + 1, 'a window it names wrongly does not matter');
    await p.c.run({ action: 'click', text: 'Save as' }, mine); assert.deepEqual(clicks(p).at(-1), [150, 220], 'for a click, text says the same as target');
    await assert.rejects(p.c.run({ action: 'click', target: 'Delete' }, mine), /^Error: 2 things say "Delete"\. Which one\? Use its ref:\n\[3\] Button "Delete" at .*in "Letter to Ada"\n\[4\] Button "Delete" at .*in "Bill"$/);
    await assert.rejects(p.c.run({ action: 'click', target: 'Print' }, mine), /Nothing on the screen says "Print"/);
    await assert.rejects(p.c.run({ action: 'click', target: 'Print' }, small), /Nothing on the screen says "Print"[^\n]*\nControls you can use \(ref in brackets\):\n\[1\] Button "Save"/, 'a small model gets the list with it');
    const n = clicks(p).length; await p.c.run({ action: 'click', target: 'Print', coordinate: [10, 10] }, mine); assert.equal(clicks(p).length, n + 1, 'its position counts when the words are not there');
    await p.c.run({ action: 'type', target: 'Search', text: 'ada' }, mine); assert.deepEqual(clicks(p).at(-1), [800, 145], 'the box to type in, not the word above it'); assert.equal(p.of('type').at(-1).text, 'ada');
    await assert.rejects(p.c.run({ action: 'click' }, mine), /click needs target \(the words on the control\), ref or coordinate: \[x, y\]/);
  } finally { await p.c.close(); }
});

test('a box that is named is filled: what a one-line box holds makes way, a document is written into', async () => {
  const p = pretend({ controls: [{ ref: 1, type: 'Edit', name: 'File name', value: 'Untitled', x: 100, y: 100, width: 300, height: 30 }, { ref: 2, type: 'Document', name: 'Text editor', value: 'milk', x: 100, y: 200, width: 900, height: 600 }, { ref: 3, type: 'Edit', name: 'Notes', value: 'one\ntwo', x: 100, y: 850, width: 300, height: 40 }] }); let at = null;
  p.st.answers.focused_element = () => ({ element: at && p.st.controls.find((c) => c.ref === at) }); const keys = () => p.st.log.filter(([k]) => k === 'key' || k === 'type').map(([, a]) => a.keys?.[0] || a.text);
  try {
    at = 1; assert.match((await p.c.run({ action: 'type', target: 'File name', text: 'Groceries' }, mine)).text, /^Typed 9 characters into Edit "File name", in place of "Untitled"\./); assert.deepEqual(keys(), [process.platform === 'darwin' ? 'cmd+a' : 'ctrl+a', 'Groceries']);
    at = 2; await p.c.run({ action: 'type', target: 'Text editor', text: 'eggs' }, mine); at = 3; await p.c.run({ action: 'type', ref: 3, text: 'three' }, mine); at = 1; await p.c.run({ action: 'type', text: '.txt' }, mine); assert.deepEqual(keys().slice(2), ['eggs', 'three', '.txt'], 'nor is anything replaced in a box that was not named');
  } finally { await p.c.close(); }
});

test('gone, drawn again, out of view, or with something in front of it', async () => {
  const p = pretend({ controls: [button(1, 'Reply', 100, 100), button(2, 'Archive', 300, 100)] });
  try {
    await p.c.run({ action: 'elements' }, mine);
    p.st.controls = [button(8, 'Reply', 100, 400), button(2, 'Archive', 300, 100)]; // the app drew its list again
    await p.c.run({ action: 'click', ref: 1 }, mine); assert.deepEqual(clicks(p).at(-1), [150, 420], 'the same control under its new number');
    p.st.controls = [button(2, 'Archive', 300, 100)];
    await assert.rejects(p.c.run({ action: 'click', ref: 8 }, mine), /button "Reply" is not on the screen any more/i);
    p.st.controls.push(button(9, 'Terms', 100, 2000, { offscreen: true }));
    assert.match((await p.c.run({ action: 'find', text: 'terms' }, mine)).text, /all out of view in the window: clicking one scrolls to it[\s\S]*\[9\] Button "Terms" \(out of view\)/);
    await p.c.run({ action: 'click', target: 'Terms' }, mine); assert.equal(p.of('element_box').at(-1).reveal, true);
    // Another window in front: the control's own window comes forward first.
    let covered = true; const n = clicks(p).length;
    p.st.answers.element_box = (a) => (a.ref === 2 ? { element: { ...button(2, 'Archive', 300, 100), enabled: true }, x: 350, y: 120, hwnd: 22, ...(covered ? { covered: { kind: 'window', title: 'Browser', process: 'browser.exe', pid: 778 } } : {}) } : undefined);
    p.st.answers.window = (a) => { if (a.op === 'focus' && a.hwnd === 22) covered = false; };
    await p.c.run({ action: 'click', ref: 2 }, mine); assert.equal(clicks(p).length, n + 1);
    covered = true; p.st.answers.window = null; await assert.rejects(p.c.run({ action: 'click', ref: 2 }, mine), /is behind the window "Browser" \(browser\.exe\), which stays in front/);
    // Another button of the same window: that one is not pressed by mistake. A text or a picture on the control is fine.
    p.st.answers.element_box = () => ({ element: { ...button(2, 'Archive', 300, 100), enabled: true }, x: 350, y: 120, hwnd: 22, covered: { kind: 'element', type: 'Button', name: 'Accept cookies' } });
    await assert.rejects(p.c.run({ action: 'click', ref: 2 }, mine), /Not done: Button "Accept cookies" is in front of Button "Archive"/); assert.equal(clicks(p).length, n + 1, 'nothing was clicked');
    p.st.answers.element_box = () => ({ element: { ...button(2, 'Archive', 300, 100), enabled: true }, x: 350, y: 120, hwnd: 22, covered: { kind: 'element', type: 'Text', name: 'Archive' } });
    await p.c.run({ action: 'click', ref: 2 }, mine); assert.equal(clicks(p).length, n + 2);
  } finally { await p.c.close(); }
});

test('what became of a control is said, and a second click on a switch is caught, also when no list came before', async () => {
  const check = (ref, name, toggle, y) => ({ ref, type: 'CheckBox', name, toggle, x: 100, y, width: 200, height: 30 });
  const p = pretend({ controls: [check(1, 'Wi-Fi', 'off', 100), button(2, 'More', 100, 200)] }); let dead = false;
  p.st.answers.mouse = (a) => { const c = !dead && a.action === 'click' && p.st.controls.find((e) => a.x >= e.x && a.x < e.x + e.width && a.y >= e.y && a.y < e.y + e.height); if (c?.toggle) c.toggle = c.toggle === 'on' ? 'off' : 'on'; if (c?.name === 'More') p.st.controls.push(check(3, 'Bluetooth', 'on', 300)); };
  try {
    // The first thing it does is a click.
    assert.match((await p.c.run({ action: 'click', target: 'Wi-Fi' }, small)).text, /^Clicked \[1\] CheckBox "Wi-Fi"\. It is now checked\.\n[\s\S]*Controls you can use \(ref in brackets\):\n\[1\] CheckBox "Wi-Fi", checked\n\[2\] Button "More"$/);
    const n = clicks(p).length; assert.match((await p.c.run({ action: 'click', target: 'Wi-Fi' }, small)).text, /^Not clicked again: your last click did it already/); assert.equal(clicks(p).length, n);
    // The step before it, in the same call, brought the control.
    assert.match((await p.c.run({ action: 'click', target: 'More', then: [{ action: 'click', target: 'Bluetooth' }] }, small)).text, /^1\. Clicked \[2\] Button "More"\.\n2\. Clicked \[3\] CheckBox "Bluetooth"\. It is now unchecked\.\nNew on the screen:\n\[3\] CheckBox "Bluetooth", unchecked$/);
  } finally { await p.c.close(); }
  // A click that did nothing to the switch claims nothing, whatever else moved on the screen.
  const q = pretend({ controls: [check(1, 'Wi-Fi', 'off', 100)] }); dead = true;
  try { const r = await q.c.run({ action: 'click', target: 'Wi-Fi' }, small); assert.match(r.text, /^Clicked \[1\] CheckBox "Wi-Fi"\.\n/); assert.doesNotMatch(r.text, /It is now/); } finally { await q.c.close(); }
  // Typing as the first thing.
  const w = pretend({ controls: [{ ref: 1, type: 'Edit', name: 'Name', value: '', x: 100, y: 100, width: 200, height: 30 }] }); w.st.answers.focused_element = () => ({ element: { ...w.st.controls[0] } }); w.st.answers.type = (a) => { w.st.controls[0].value += a.text; };
  try { assert.match((await w.c.run({ action: 'type', target: 'Name', text: 'Ada' }, small)).text, /^Typed 3 characters into Edit "Name"\. It now says "Ada"\.\n/); } finally { await w.c.close(); }
});

test('a click by position says what it hit, goes to a button it misses by a little, and tells when nothing is there', async () => {
  const p = pretend(); const ok = { ...button(7, 'OK', 600, 300), usable: undefined };
  p.st.answers.element_at = (a) => (Math.abs(a.x - 650) < 60 && a.y >= 300 && a.y < 340 ? { element: a.x < 600 ? { ...ok, off_by: 600 - a.x } : ok } : { element: { ref: 9, type: 'Pane', name: '', usable: false, x: 0, y: 0, width: 1920, height: 1080 } });
  try {
    assert.match((await p.c.run({ action: 'click', coordinate: [430, 210] }, mine)).text, /^Clicked at \(430, 210\) on Button "OK"\./);
    const r = await p.c.run({ action: 'click', coordinate: [397, 210] }, mine); assert.deepEqual(clicks(p).at(-1), [604, 315], 'just inside its edge'); assert.match(r.text, /on Button "OK" \(your point was 4 px beside it\)/);
    p.st.still = true; assert.match((await p.c.run({ action: 'click', coordinate: [20, 20] }, mine)).text, /Nothing on the screen changed\.[\s\S]*There is no control at that point\./);
    const n = p.of('element_at').length; await p.c.run({ action: 'drag', coordinate: [397, 210], to: [500, 210] }, mine); assert.deepEqual([p.of('mouse').at(-1).x, p.of('element_at').length], [596, n], 'a drag starts exactly where it was told to');
  } finally { await p.c.close(); }
});

test('several actions in one call: in order, one look at the end; it stops at the first that does not work', async () => {
  const p = pretend({ controls: [{ ref: 1, type: 'Edit', name: 'Name', x: 100, y: 100, width: 200, height: 30 }, button(2, 'Next', 100, 200)] });
  try {
    const r = await p.c.run({ action: 'type', target: 'Name', text: 'Ada', then: [{ action: 'key', text: 'tab' }, { action: 'click', target: 'Next' }] }, mine);
    assert.match(r.text, /^1\. Typed 3 characters\.\n2\. Pressed tab\.\n3\. Clicked at \(100, 147\) on Button "Next"\.\nThe screen changed/); assert.ok(r.meta.image);
    assert.deepEqual(p.st.log.filter(([k]) => ['mouse', 'type', 'key'].includes(k)).map(([k, a]) => a.text || a.keys?.[0] || k), ['mouse', 'Ada', 'tab', 'mouse']); assert.equal(p.of('capture').filter((a) => a.format === 'png').length, 1, 'one picture, after the last');
    const f = await p.c.run({ action: 'key', text: 'enter', then: [{ action: 'click', target: 'Finish' }, { action: 'key', text: 'esc' }, { action: 'key', text: 'esc' }] }, mine);
    assert.match(f.text, /^1\. Pressed enter\.\n2\. Not done: Nothing on the screen says "Finish"\.[^\n]*\nThe 2 actions after it were not done either\. Here is the screen now \(1280×720 screen units\)\./); assert.ok(f.meta.image); assert.equal(p.of('key').at(-1).keys[0], 'enter');
    await assert.rejects(p.c.run({ action: 'click', target: 'Finish', then: [{ action: 'key', text: 'esc' }] }, mine), /says "Finish"/, 'the first one fails like it does alone');
    assert.match((await p.c.run({ action: 'key', text: 'esc', then: '[{"action":"done"}]' }, mine)).text, /^1\. Pressed esc\.\n2\. Done with the computer/); assert.equal(p.c.state().active, false);
  } finally { await p.c.close(); }
  assert.deepEqual(stepsOf({ action: 'key' }), []); assert.equal(stepsOf({ then: { action: 'key' } }).length, 1); assert.equal(stepsOf({ then: [{ action: 'key', then: [{ action: 'wait' }] }] }).length, 2);
  assert.throws(() => stepsOf({ then: 'press enter' }), /then needs a list of actions/); assert.throws(() => stepsOf({ then: [{ action: 'fly' }] }), /Unknown action "fly" in then/); assert.throws(() => stepsOf({ then: Array.from({ length: 21 }, () => ({ action: 'wait' })) }), /20 actions at most/);
  // Plan mode only looks: what comes in then counts too.
  assert.equal(onlyLooks({ action: 'screenshot', then: [{ action: 'zoom' }] }), true); assert.equal(onlyLooks({ action: 'screenshot', then: [{ action: 'click' }] }), false); assert.equal(onlyLooks({ action: 'type' }), false);
  assert.equal(COMPUTER_ACTIONS.length, new Set(COMPUTER_ACTIONS).size);
});

test('the user takes over in the middle of a text: it stops at once, and the AI hears how far it got', async () => {
  const p = pretend(); let cancelled = null;
  p.st.answers.type = (a) => new Promise((r) => { cancelled = () => r({ typed: 12, stopped: true }); void a; }); p.st.answers.cancel = () => { cancelled?.(); return {}; };
  const text = 'A long letter that takes a while to type.';
  try {
    await p.c.run({ action: 'screenshot' }, mine);
    const typing = p.c.run({ action: 'type', text }, mine); while (!cancelled) await wait(10);
    await wait(1600); p.st.on.user_input({ kind: 'key', button: '', x: 0, y: 0 }); // (after Resume and the start of a session there is a moment of grace)
    assert.equal(p.c.state().state, 'takeover'); await wait(50); assert.equal(p.of('cancel').length, 1); p.st.on.bar({ action: 'done' });
    const r = await typing; assert.match(r.text, /^Stopped in the middle: the user took over the computer \(they pressed a key\) for \d+ s and then handed it back\. 12 of the 41 characters were typed\. The screen may have changed/); assert.ok(r.meta.image);
    // Stop on the bar, and Stop in the chat.
    cancelled = null; const again = p.c.run({ action: 'type', text }, mine); while (!cancelled) await wait(10); p.st.on.bar({ action: 'stop' }); await assert.rejects(again, /clicked Stop/); assert.equal(p.of('cancel').length, 2);
  } finally { await p.c.close(); }
  const q = pretend(); let stopped = null; q.st.answers.type = () => new Promise((r) => { stopped = () => r({ typed: 3, stopped: true }); }); q.st.answers.cancel = () => { stopped?.(); return {}; }; const ac = new AbortController();
  try { const t = q.c.run({ action: 'type', text }, { ...mine, signal: ac.signal }); while (!stopped) await wait(10); ac.abort(); await assert.rejects(t, /stopped/); assert.equal(q.of('cancel').length, 1, 'the rest is not typed after Stop in the chat'); } finally { await q.c.close(); }
});

test('where there is no bar (macOS, Linux) the AI goes on when the hands are still, and asks for help in the chat', async () => {
  const p = pretend({ answers: { overlay_bar: () => ({ shown: false }) }, more: { handsOffMs: 300 } }); const hand = () => p.st.on.user_input({ kind: 'mouse', button: 'wheel', x: 5, y: 5 });
  try {
    await p.c.run({ action: 'screenshot' }, mine); await wait(700); hand(); assert.equal(p.c.state().state, 'takeover');
    const next = p.c.run({ action: 'click', coordinate: [10, 10] }, mine); await wait(200); hand(); await wait(200); assert.equal(p.c.state().state, 'takeover', 'still moving: it waits on'); assert.equal(clicks(p).length, 0);
    assert.match((await next).text, /^Not done: the user took over the computer \(they scrolled\) for \d s and then handed it back\./); assert.equal(p.c.state().state, 'active');
    await assert.rejects(p.c.run({ action: 'ask_help', text: 'Please sign in' }, mine), /no bar to ask the user on\. Ask in the chat with ask_user/);
  } finally { await p.c.close(); }
  const q = pretend({ more: { handsOffMs: 60 } }); try { await q.c.run({ action: 'screenshot' }, mine); await wait(700); q.st.on.user_input({ kind: 'mouse', button: 'wheel', x: 5, y: 5 }); await wait(250); assert.equal(q.c.state().state, 'takeover', 'with a bar it waits for Done'); q.st.on.bar({ action: 'done' }); } finally { await q.c.close(); }
});

test('scrolling to words, waiting until they are gone, and a window that stays behind', async () => {
  const p = pretend({ controls: [button(1, 'Top', 100, 100)] });
  try {
    let turns = 0; p.st.answers.mouse = (a) => { if (a.action === 'scroll' && ++turns === 3) p.st.controls.push(button(5, 'Imprint', 100, 900)); };
    const r = await p.c.run({ action: 'scroll', text: 'Imprint' }, mine); assert.equal(turns, 3); assert.match(r.text, /^Scrolled until "Imprint" was in view: \[5\] Button "Imprint"/);
    assert.match((await p.c.run({ action: 'scroll', text: 'Imprint' }, mine)).text, /^"Imprint" is in view already/); assert.equal(turns, 3);
    p.st.still = true; assert.match((await p.c.run({ action: 'scroll', text: 'Nowhere' }, mine)).text, /^"Nowhere" did not come up: scrolled down to the end\./); p.st.still = false;
    setTimeout(() => { p.st.controls = p.st.controls.filter((c) => c.name !== 'Top'); }, 250);
    assert.match((await p.c.run({ action: 'wait', text: 'Top', op: 'gone', seconds: 5 }, mine)).text, /^"Top" is gone after \d\.\d s\./); assert.match((await p.c.run({ action: 'wait', target: 'Imprint', op: 'gone', seconds: 0.3 }, mine)).text, /^"Imprint" is still on the screen after 0\.3 s/);
    p.st.answers.window = () => ({ focused: false }); assert.match((await p.c.run({ action: 'focus_window', window: 'Browser' }, mine)).text, /^"Browser" did not come to the front/); p.st.answers.window = null;
    assert.match((await p.c.run({ action: 'focus_window', window: 'Browser' }, mine)).text, /^Brought "Browser" to the front\./); await assert.rejects(p.c.run({ action: 'focus_window', window: 'Paint' }, mine), /No open window matches "Paint"\. Open: "Mail", "Browser", "Player"\./);
    // A window on the other display: the AI goes on there.
    const o = await p.c.run({ action: 'focus_window', window: 'Player' }, mine); assert.match(o.text, /"Player" is on screen 1, which you use from now on/); assert.equal(p.of('capture').at(-1).x, 1920);
  } finally { await p.c.close(); }
});

test('the look after an action: the helper waits until the screen is still, and the picture is that last look', async () => {
  const p = pretend();
  try {
    await p.c.run({ action: 'click', coordinate: [100, 100] }, mine); const s = p.of('settle'); assert.equal(s.length, 2); assert.equal(s[0].before, true); assert.ok(s[1].max_ms > 0 && !s[1].before); assert.equal(p.of('capture').length, 1, 'no more copies of the screen than that'); assert.equal(p.of('capture')[0].last, true);
    const order = p.st.log.map(([k]) => k); assert.ok(order.indexOf('overlay_ripple') < order.indexOf('settle') && order.indexOf('settle') < order.indexOf('mouse'), 'the first look is taken while the ring shows');
  } finally { await p.c.close(); }
  const q = pretend(); q.st.answers.settle = () => ({}); // a helper that cannot wait by itself
  try { const r = await q.c.run({ action: 'click', coordinate: [100, 100] }, mine); assert.match(r.text, /The screen changed in/); assert.equal(q.of('settle').length, 1, 'asked once'); assert.ok(q.of('capture').filter((a) => a.thumb).length >= 3); assert.equal(q.of('capture').at(-1).last, undefined); } finally { await q.c.close(); }
});

test('macOS and Linux: the same waiting, the picture from the last look, and a text that stops in the middle', async () => {
  let at = 0; let grabs = 0; const typed = []; const pressed = [];
  const native = {
    id: 'fake', screens: async () => [{ index: 0, x: 0, y: 0, width: 200, height: 100, workArea: { x: 0, y: 0, width: 200, height: 100 }, scale: 2 }], cursor: async () => ({ x: 1, y: 1 }), mouse: async () => {},
    grab: async (b) => { grabs++; return blank(b.width * 2, b.height * 2, at++ < 3 ? [at * 85, at * 85, 0] : [0, 0, 0]); }, // it moves for three looks; twice the pixels, as on a Retina screen
    type: async (a) => { typed.push(a.text); await wait(20); }, key: async (a) => { pressed.push(a.repeat); await wait(20); }, elementBox: async (a) => ({ element: { ref: a.ref } }),
  };
  const h = createGenericHandle(native, { os: 'testOS' }); const area = { x: 0, y: 0, width: 200, height: 100, thumb: { width: 20, height: 10 } };
  assert.equal(Buffer.from((await h.call('settle', { ...area, before: true })).thumb, 'base64').length, 200);
  const r = await h.call('settle', { ...area, min_ms: 1, quiet_ms: 60, nothing_ms: 300, max_ms: 2000 }); assert.equal(r.settled, true); assert.equal(r.moved, true); assert.ok(r.looks >= 3);
  const n = grabs; const part = await h.call('capture', { x: 50, y: 20, width: 40, height: 30, last: true }); assert.equal(grabs, n, 'no new copy of the screen'); assert.deepEqual([part.width, part.height], [40, 30]);
  await h.call('capture', { x: 50, y: 20, width: 40, height: 30, last: true }); assert.equal(grabs, n + 1, 'it is used once');
  const long = 'x'.repeat(100); const t = h.call('type', { text: long }); await wait(5); await h.call('cancel'); assert.deepEqual(await t, { typed: 24, stopped: true }); assert.equal(typed.length, 1);
  assert.deepEqual(await h.call('type', { text: 'a🙂b' }), { typed: 4 }); const k = h.call('key', { keys: ['down'], repeat: 9 }); await wait(5); await h.call('cancel'); assert.deepEqual(await k, { pressed: 1, stopped: true });
  assert.deepEqual(await h.call('key', { keys: ['ctrl+a', 'delete'] }), { pressed: 2 }); assert.deepEqual(await h.call('element_box', { ref: 3 }), { element: { ref: 3 } });
  await h.close();
});
