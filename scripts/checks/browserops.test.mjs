// Checks for the browser's pure CDP logic (lib/browserops.js) with a fake cdp: the snapshot format and its refs,
// ONE numbering for the legacy "[n]" target, the key mapping, the click command sequence, type via insertText, and
// the stale-ref error. No Electron, no real page. Run: node --test scripts/checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ops from '../../lib/browserops.js';

// A small accessibility tree: a heading, a paragraph (text in a StaticText child), a generic wrapper holding a
// link, a textbox, a button, a checkbox and a combobox. Only the interactive nodes get refs, in tree order.
const axNodes = [
  { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Example Domain' }, childIds: ['2', '3', '4'] },
  { nodeId: '2', role: { value: 'heading' }, name: { value: 'Example Domain' }, properties: [{ name: 'level', value: { value: 1 } }], childIds: [] },
  { nodeId: '3', role: { value: 'paragraph' }, name: { value: '' }, childIds: ['5'] },
  { nodeId: '5', role: { value: 'StaticText' }, name: { value: 'This domain is for use in illustrative examples.' }, childIds: [] },
  { nodeId: '4', role: { value: 'generic' }, name: { value: '' }, childIds: ['6', '7', '8', '9', '10'] },
  { nodeId: '6', role: { value: 'link' }, name: { value: 'More information...' }, backendDOMNodeId: 106, properties: [{ name: 'focusable', value: { value: true } }], childIds: [] },
  { nodeId: '7', role: { value: 'textbox' }, name: { value: 'Search' }, backendDOMNodeId: 107, value: { value: 'cats' }, properties: [{ name: 'editable', value: { value: true } }, { name: 'focusable', value: { value: true } }], childIds: ['11'] },
  { nodeId: '11', role: { value: 'InlineTextBox' }, name: { value: 'cats' }, childIds: [] },
  { nodeId: '8', role: { value: 'button' }, name: { value: 'Sign in' }, backendDOMNodeId: 108, properties: [{ name: 'focusable', value: { value: true } }], childIds: [] },
  { nodeId: '9', role: { value: 'checkbox' }, name: { value: 'Remember me' }, backendDOMNodeId: 109, properties: [{ name: 'focusable', value: { value: true } }, { name: 'checked', value: { value: false } }], childIds: [] },
  { nodeId: '10', role: { value: 'combobox' }, name: { value: 'Country' }, backendDOMNodeId: 110, value: { value: 'Indonesia' }, properties: [{ name: 'focusable', value: { value: true } }], childIds: [] },
];

// A fake cdp that records every send and answers from canned results. on() registers event listeners the test can
// fire by hand.
function fakeCdp(overrides = {}) {
  const calls = [];
  const listeners = new Map();
  const canned = {
    'Accessibility.getFullAXTree': { nodes: axNodes },
    'DOM.getContentQuads': { quads: [[0, 0, 100, 0, 100, 20, 0, 20]] },
    'DOM.getBoxModel': { model: { content: [0, 0, 100, 0, 100, 20, 0, 20] } },
    'DOM.describeNode': { node: { backendNodeId: 500 } },
    'DOM.resolveNode': { object: { objectId: 'obj-1' } },
    'Runtime.evaluate': { result: { value: true } },
    'Runtime.callFunctionOn': { result: { value: { value: 'id', label: 'Indonesia' } } },
    'Page.getLayoutMetrics': { cssVisualViewport: { clientWidth: 1000, clientHeight: 800 }, cssContentSize: { width: 1000, height: 5000 } },
    'Page.captureScreenshot': { data: 'QUJD' },
    ...overrides,
  };
  return {
    calls,
    listeners,
    fire(event, params) { for (const fn of listeners.get(event) ?? []) fn(params); },
    async send(method, params = {}) {
      calls.push({ method, params });
      if (method in canned) return typeof canned[method] === 'function' ? canned[method](params) : canned[method];
      return {};
    },
    on(event, fn) {
      const set = listeners.get(event) ?? new Set();
      set.add(fn); listeners.set(event, set);
      return () => set.delete(fn);
    },
  };
}

const sent = (cdp, method) => cdp.calls.filter((c) => c.method === method);

test('snapshot: the contract format, with refs only on interactive nodes', async () => {
  const cdp = fakeCdp();
  const { text, refs } = await ops.snapshot(cdp, {});
  assert.equal(text, [
    '- heading "Example Domain" [level=1]',
    '- paragraph: This domain is for use in illustrative examples.',
    '- link "More information..." [ref=e1]',
    '- textbox "Search" [ref=e2] value="cats"',
    '- button "Sign in" [ref=e3]',
    '- checkbox "Remember me" [ref=e4] checked=false',
    '- combobox "Country" [ref=e5] value="Indonesia"',
  ].join('\n'));
  assert.deepEqual([...refs.entries()], [['e1', 106], ['e2', 107], ['e3', 108], ['e4', 109], ['e5', 110]]);
  assert.equal(sent(cdp, 'Accessibility.getFullAXTree').length, 1); // one AX call, no DOM walk
});

test('snapshot: a header is prepended when given, and maxChars cuts with the contract footer', async () => {
  const cdp = fakeCdp();
  const { text } = await ops.snapshot(cdp, { header: 'Page: Example Domain · https://example.com/   (tab t1)', maxChars: 60 });
  assert.ok(text.startsWith('Page: Example Domain · https://example.com/   (tab t1)\n'));
  assert.ok(text.endsWith('… (snapshot cut at 60 characters; use find to look for something)'));
});

test('ONE numbering: "[3]" is the third interactive ref (the button), not a link-then-button index', async () => {
  const cdp = fakeCdp();
  const { refs } = await ops.snapshot(cdp, {});
  const t = await ops.resolveTarget(cdp, { target: '[3]' }, refs);
  assert.equal(t.backendNodeId, 108); // Sign in button, even though a link [1] exists
  const t1 = await ops.resolveTarget(cdp, { target: '1' }, refs);
  assert.equal(t1.backendNodeId, 106); // the link
});

test('resolveRef: an unknown ref fails closed with the page-changed error', async () => {
  const cdp = fakeCdp();
  const { refs } = await ops.snapshot(cdp, {});
  assert.equal(ops.resolveRef(refs, 'e2'), 107);
  assert.throws(() => ops.resolveRef(refs, 'e99'), /the page changed: take a new snapshot/);
  await assert.rejects(ops.click(cdp, { ref: 'e99' }, refs), /the page changed/);
});

test('click: scroll into view, read quads, then mouseMoved / mousePressed / mouseReleased at the centre', async () => {
  const cdp = fakeCdp();
  const { refs } = await ops.snapshot(cdp, {});
  const r = await ops.click(cdp, { ref: 'e3' }, refs);
  assert.equal(r.via, 'mouse');
  assert.deepEqual(cdp.calls.map((c) => c.method), [
    'Accessibility.getFullAXTree',
    'DOM.scrollIntoViewIfNeeded',
    'DOM.getContentQuads',
    'Input.dispatchMouseEvent',
    'Input.dispatchMouseEvent',
    'Input.dispatchMouseEvent',
  ]);
  const mouse = sent(cdp, 'Input.dispatchMouseEvent').map((c) => c.params);
  assert.deepEqual(mouse.map((m) => m.type), ['mouseMoved', 'mousePressed', 'mouseReleased']);
  for (const m of mouse) { assert.equal(m.x, 50); assert.equal(m.y, 10); }
  assert.equal(mouse[1].clickCount, 1);
  assert.equal(mouse[1].button, 'left');
});

test('click: double uses clickCount 1 then 2; no box falls back to a JS click', async () => {
  const cdp = fakeCdp();
  const { refs } = await ops.snapshot(cdp, {});
  await ops.click(cdp, { ref: 'e3', double: true }, refs);
  const presses = sent(cdp, 'Input.dispatchMouseEvent').filter((c) => c.params.type === 'mousePressed');
  assert.deepEqual(presses.map((c) => c.params.clickCount), [1, 2]);

  const noBox = fakeCdp({ 'DOM.getContentQuads': { quads: [] }, 'DOM.getBoxModel': () => { throw new Error('no box'); } });
  const r2 = await ops.click(noBox, { ref: 'e3' }, refs);
  assert.equal(r2.via, 'js');
  assert.equal(sent(noBox, 'DOM.resolveNode').length, 1);
  assert.equal(sent(noBox, 'Runtime.callFunctionOn').length, 1);
  assert.equal(sent(noBox, 'Input.dispatchMouseEvent').length, 0);
});

test('type: focus, select-all, delete, then Input.insertText (never a .value assignment); Enter when submit', async () => {
  const cdp = fakeCdp();
  const { refs } = await ops.snapshot(cdp, {});
  await ops.type(cdp, { ref: 'e2', text: 'dogs', submit: true }, refs);
  const methods = cdp.calls.map((c) => c.method);
  assert.ok(methods.includes('DOM.focus'));
  const insert = sent(cdp, 'Input.insertText');
  assert.equal(insert.length, 1);
  assert.equal(insert[0].params.text, 'dogs');
  // No Runtime.callFunctionOn writing .value (the old React-breaking bug).
  assert.equal(sent(cdp, 'Runtime.callFunctionOn').length, 0);
  const keys = sent(cdp, 'Input.dispatchKeyEvent').map((c) => c.params);
  assert.ok(keys.some((k) => k.type === 'keyDown' && k.key === 'a' && k.modifiers === (process.platform === 'darwin' ? 4 : 2))); // Control+A, Cmd+A on a Mac
  assert.ok(keys.some((k) => k.type === 'keyDown' && k.key === 'Enter')); // submit
  assert.ok(methods.indexOf('Input.insertText') < methods.lastIndexOf('Input.dispatchKeyEvent')); // Enter after typing
});

test('key mapping: Enter, Control+A, Shift+Tab, ArrowDown', () => {
  const enter = ops.keyParams('Enter');
  assert.equal(enter.keyDown.key, 'Enter');
  assert.equal(enter.keyDown.windowsVirtualKeyCode, 13);
  assert.equal(enter.keyDown.modifiers, 0);
  assert.equal(enter.keyDown.text, '\r'); // Enter submits forms only with its character data
  assert.equal(enter.keyUp.text, undefined);

  const ctrlA = ops.keyParams('Control+A');
  assert.equal(ctrlA.keyDown.key, 'a');
  assert.equal(ctrlA.keyDown.code, 'KeyA');
  assert.equal(ctrlA.keyDown.windowsVirtualKeyCode, 65);
  assert.equal(ctrlA.keyDown.modifiers, 2);
  assert.equal(ctrlA.keyDown.text, undefined); // a Control chord is a shortcut, not the letter

  const shiftTab = ops.keyParams('Shift+Tab');
  assert.equal(shiftTab.keyDown.key, 'Tab');
  assert.equal(shiftTab.keyDown.windowsVirtualKeyCode, 9);
  assert.equal(shiftTab.keyDown.modifiers, 8);

  const down = ops.keyParams('ArrowDown');
  assert.equal(down.keyDown.key, 'ArrowDown');
  assert.equal(down.keyDown.windowsVirtualKeyCode, 40);
  assert.equal(down.keyDown.modifiers, 0);
  assert.equal(down.keyDown.text, undefined);
});

test('find: case-insensitive matches on role/name/value, keeping the full refs map', async () => {
  const cdp = fakeCdp();
  const r = await ops.find(cdp, { query: 'sign' });
  assert.equal(r.matches, 1);
  assert.match(r.text, /button "Sign in" \[ref=e3\]/);
  assert.equal(r.refs.get('e3'), 108);
  const byValue = await ops.find(cdp, { query: 'indonesia' });
  assert.match(byValue.text, /combobox "Country"/);
});

test('scroll: a wheel event at the viewport centre, one viewport by default', async () => {
  const cdp = fakeCdp();
  await ops.scroll(cdp, { direction: 'down' }, new Map());
  const wheel = sent(cdp, 'Input.dispatchMouseEvent').find((c) => c.params.type === 'mouseWheel');
  assert.equal(wheel.params.x, 500);
  assert.equal(wheel.params.y, 400);
  assert.equal(wheel.params.deltaY, 800);
  assert.equal(wheel.params.deltaX, 0);
});

test('screenshot: JPEG clip scaled to at most 1280 px wide; full uses the content size', async () => {
  const cdp = fakeCdp({ 'Page.getLayoutMetrics': { cssVisualViewport: { clientWidth: 2560, clientHeight: 1440 }, cssContentSize: { width: 2560, height: 9000 } } });
  const url = await ops.screenshot(cdp, {});
  assert.ok(url.startsWith('data:image/jpeg;base64,'));
  const cap = sent(cdp, 'Page.captureScreenshot')[0].params;
  assert.equal(cap.format, 'jpeg');
  assert.equal(cap.captureBeyondViewport, false);
  assert.ok(cap.clip.width * cap.clip.scale <= 1280.001);
  const full = await ops.screenshot(cdp, { full: true });
  assert.ok(full.startsWith('data:image/jpeg;base64,'));
  const capFull = sent(cdp, 'Page.captureScreenshot')[1].params;
  assert.equal(capFull.captureBeyondViewport, true);
  assert.equal(capFull.clip.height, 9000);
});

test('waitFor: a plain delay is met; a missing text times out as met:false, not an exception', async () => {
  const cdp = fakeCdp({ 'Runtime.evaluate': (p) => ({ result: { value: !p.expression.includes('never') } }) });
  const delay = await ops.waitFor(cdp, { ms: 20 });
  assert.equal(delay.met, true);
  const missing = await ops.waitFor(cdp, { text: 'never', timeout_ms: 120 }, undefined);
  assert.equal(missing.met, false);
  const present = await ops.waitFor(cdp, { text: 'yes', timeout_ms: 500 });
  assert.equal(present.met, true);
});

test('settle: returns on loadEventFired, and on network quiet', async () => {
  const cdp = fakeCdp();
  const p = ops.settle(cdp, { maxMs: 2000, quietMs: 60 });
  setTimeout(() => cdp.fire('Page.loadEventFired', {}), 20);
  await p; // resolves via the load event, well before maxMs
  const cdp2 = fakeCdp();
  const start = Date.now();
  await ops.settle(cdp2, { maxMs: 2000, quietMs: 60 });
  assert.ok(Date.now() - start >= 55); // no events: waits out the quiet period
});

test('dialog tracking: opening is recorded, answering sends handleJavaScriptDialog', async () => {
  const cdp = fakeCdp();
  const tracker = ops.trackDialogs(cdp);
  assert.equal(tracker.get(), null);
  cdp.fire('Page.javascriptDialogOpening', { type: 'confirm', message: 'Proceed?' });
  assert.equal(tracker.get().type, 'confirm');
  await tracker.answer({ accept: true });
  const handle = sent(cdp, 'Page.handleJavaScriptDialog')[0].params;
  assert.equal(handle.accept, true);
  assert.equal(tracker.get(), null);
  await assert.rejects(tracker.answer({ accept: true }), /No JavaScript dialog is open/);
});
