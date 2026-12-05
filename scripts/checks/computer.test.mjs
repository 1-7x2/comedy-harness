// Computer use (lib/computer/index.js): the parts that need no screen. The helper itself is tested in
// computer-helper.test.mjs (COMEDY_COMPUTER_LIVE=1 for the parts that move the mouse).
import test from 'node:test';
import assert from 'node:assert/strict';
import { unitScale, toPhys, toUnits, parsePoint, parseRegion, parseKeys, diffThumbs, changeClusters, measureGray, measureInside, rulerStep, createComputer, COMPUTER_ACTIONS, COMPUTER_READ_ACTIONS } from '../../lib/computer/index.js';
import { needsApproval, approvalDecision } from '../../public/approval.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS } from '../../public/extra-tools.js';

test('screen units: the full screenshot is at most 1280×800 and maps back to physical pixels', () => {
  assert.deepEqual(unitScale(1920, 1080), { s: 1280 / 1920, W: 1280, H: 720 });
  assert.deepEqual(unitScale(1280, 720), { s: 1, W: 1280, H: 720 });
  assert.deepEqual(unitScale(1080, 1920), { s: 800 / 1920, W: 450, H: 800 }); // a portrait screen
  const screen = { x: -1920, y: 0, width: 1920, height: 1080 }; // a second screen left of the main one
  const { s } = unitScale(1920, 1080);
  assert.deepEqual(toPhys(screen, s, 0, 0), { x: -1920, y: 0 });
  assert.deepEqual(toPhys(screen, s, 640, 360), { x: -1920 + 960, y: 540 });
  assert.deepEqual(toPhys(screen, s, 1279.9, 719.9), { x: -1, y: 1079 }); // never past the last pixel
  for (const [x, y] of [[0, 0], [100, 50], [640, 360], [1279, 719]]) {
    const p = toPhys(screen, s, x, y);
    assert.deepEqual(toUnits(screen, s, p.x, p.y), { x, y });
  }
});

test('points, regions and keys in the forms models write them', () => {
  assert.deepEqual(parsePoint([10, 20]), { x: 10, y: 20 });
  assert.deepEqual(parsePoint('10, 20'), { x: 10, y: 20 });
  assert.deepEqual(parsePoint({ x: 3, y: 4 }), { x: 3, y: 4 });
  assert.equal(parsePoint([1]), null);
  assert.equal(parsePoint('a,b'), null);
  assert.deepEqual(parseRegion([1, 2, 30, 40]), { x: 1, y: 2, width: 30, height: 40 });
  assert.deepEqual(parseRegion({ x: 1, y: 2, w: 3, h: 4 }), { x: 1, y: 2, width: 3, height: 4 });
  assert.equal(parseRegion([1, 2, 0, 4]), null);
  assert.deepEqual(parseKeys('Ctrl + S'), ['ctrl+s']);
  assert.deepEqual(parseKeys('ctrl+a backspace'), ['ctrl+a', 'backspace']);
  assert.deepEqual(parseKeys(['alt+tab']), ['alt+tab']);
});

const thumb = (w, h, v = 40) => new Uint8Array(w * h).fill(v);
const paint = (g, w, x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * w + x] = v; };

test('change detection: what changed, and where', () => {
  const w = 64; const h = 36;
  const a = thumb(w, h); const b = thumb(w, h);
  assert.equal(diffThumbs(a, b, w, h).n, 0);
  assert.deepEqual(changeClusters(a, b, w, h), []);
  paint(b, w, 10, 5, 14, 8, 200); // a menu opened
  paint(b, w, 55, 30, 57, 31, 200); // a clock ticked far away
  b[20 * w + 30] = 43; // noise under the threshold
  const d = diffThumbs(a, b, w, h);
  assert.equal(d.n, 20 + 6);
  assert.deepEqual(d.box, { x: 10, y: 5, width: 48, height: 27 });
  const c = changeClusters(a, b, w, h);
  assert.equal(c.length, 2);
  assert.deepEqual(c[0], { n: 20, box: { x: 10, y: 5, width: 5, height: 4 } });
  assert.deepEqual(c[1], { n: 6, box: { x: 55, y: 30, width: 3, height: 2 } });
  // Pixels a few apart belong to one change (the letters of a word).
  const e = thumb(w, h); paint(e, w, 5, 5, 6, 6, 200); paint(e, w, 9, 5, 10, 6, 200);
  assert.equal(changeClusters(a, e, w, h).length, 1);
});

test('measure: margins of what is inside an area, in exact pixels', () => {
  const w = 100; const h = 40;
  const g = thumb(w, h, 240);
  paint(g, w, 40, 15, 59, 24, 20); // 20×10, 40 px from the left, 40 from the right
  const m = measureGray(g, w, h);
  assert.equal(m.bg, 240);
  assert.deepEqual(m.box, { x: 40, y: 15, width: 20, height: 10 });
  assert.deepEqual(m.margins, { left: 40, right: 40, top: 15, bottom: 15 });
  assert.deepEqual(m.offset, { x: 0, y: 0 });
  paint(g, w, 62, 15, 69, 24, 20); // an icon and a label: two parts with a 2 px gap... joined (gap < 4)
  paint(g, w, 75, 15, 79, 24, 20); // ...and a third part 5 px further: separate
  const m2 = measureGray(g, w, h);
  assert.deepEqual(m2.columns, [[40, 69], [75, 79]]);
  assert.equal(m2.offset.x, (40 - 20) / 2);
  assert.equal(measureGray(thumb(10, 10, 7), 10, 10).empty, true);
});

test('measure inside a button: its label against its own face, not its border', () => {
  const w = 130; const h = 36;
  const g = thumb(w, h, 240); // the window behind
  paint(g, w, 1, 1, 128, 34, 173); // the border
  paint(g, w, 2, 2, 127, 33, 225); // the face
  for (const [x, y] of [[1, 1], [128, 1], [1, 34], [128, 34]]) g[y * w + x] = 240; // rounded corners
  paint(g, w, 40, 12, 88, 22, 30); // the label: 39 px from the face's left edge (x 1), 39 from its right (x 128)
  const r = measureInside(g, w, h);
  assert.deepEqual(r.face, { x: 1, y: 1, width: 128, height: 34 });
  assert.deepEqual(r.inner.box, { x: 40, y: 12, width: 49, height: 11 });
  assert.deepEqual(r.inner.margins, { left: 39, right: 40, top: 11, bottom: 12 });
  assert.deepEqual(r.inner.offset, { x: -0.5, y: -0.5 });
  // A plain area with no face is measured as it is.
  const plain = thumb(50, 20, 255); paint(plain, 50, 10, 5, 20, 10, 0);
  assert.equal(measureInside(plain, 50, 20).face, undefined);
});

test('ruler steps stay readable at every magnification', () => {
  assert.equal(rulerStep(1 / 6), 20); // 1.5 physical px per unit, magnified 4×
  assert.equal(rulerStep(2 / 3), 100);
  assert.equal(rulerStep(0.01), 1);
});

test('the computer tool: one definition for the app and the CLI, read-only actions in Plan mode', () => {
  const def = EXTRA_TOOL_DEFS.find((t) => t.name === 'computer');
  assert.ok(def);
  assert.deepEqual(def.parameters.properties.action.enum, COMPUTER_ACTIONS);
  assert.ok(EXTRA_PLAN_TOOLS.has('computer'));
  for (const a of ['screenshot', 'zoom', 'measure', 'find', 'elements']) assert.ok(COMPUTER_READ_ACTIONS.has(a));
  for (const a of ['click', 'type', 'key', 'drag', 'ask_help']) assert.ok(!COMPUTER_READ_ACTIONS.has(a));
});

test('approval: the computer asks once per chat in every preset, Turbo too; done never asks', () => {
  const ctx = (preset, grants = []) => ({ preset, grants, inside: () => true });
  for (const p of ['ask', 'reads', 'workspace', 'all', 'auto']) {
    assert.equal(needsApproval({ name: 'computer', args: { action: 'click' } }, ctx(p)), true, p);
    assert.equal(needsApproval({ name: 'computer', args: { action: 'screenshot' } }, ctx(p, ['computer'])), false, p);
    assert.equal(needsApproval({ name: 'computer', args: { action: 'done' } }, ctx(p)), false, p);
  }
  assert.equal(approvalDecision({ name: 'computer', args: { action: 'click' } }, ctx('auto')), 'ask'); // the user decides, not the safety check
  assert.equal(approvalDecision({ name: 'computer', args: { action: 'click' } }, ctx('dontask')), 'deny');
});

test('a wrong action is refused before anything starts', async () => {
  const c = createComputer();
  await assert.rejects(() => c.run({ action: 'fly' }, { sessionId: 'x' }), /Unknown action "fly"/);
  assert.deepEqual(c.state(), { active: false, state: 'idle' });
  assert.match((await c.run({ action: 'done' }, { sessionId: 'x' })).text, /was not running/);
});
