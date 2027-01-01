// The Browser's per-site approvals (public/approval.js), which the page and the server (approvalCtx.siteOf) both
// decide from. Since 2027-01-01 the built-in browser asks nobody for a click or a keystroke ("everything that only run inside
// Comedy Harness and won't affect user PC like built-in browser require no need to ask user for permission", the user). It still
// asks for its own JavaScript and for uploads, once per site per chat, and for what reaches past it (safety.test.mjs: buying,
// sending, deleting). In "Ask every time" everything asks: once per site, and always on a page whose site can't be told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { needsApproval, approvalKey, approvalDecision } from '../../public/approval.js';

const ctx = (site, extra = {}) => ({ preset: 'workspace', grants: [], inside: () => true, siteOf: () => site, ...extra });
const each = (site, extra = {}) => ctx(site, { preset: 'ask', ...extra });
const call = (action, args = {}) => ({ name: 'web_interact', args: { action, ...args } });

test('browser: nobody is asked for a click or a keystroke, whatever the site, outside "Ask every time"', () => {
  for (const preset of ['reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all']) for (const a of ['click', 'double_click', 'type', 'fill', 'press', 'select', 'check', 'drag', 'dialog']) for (const site of ['github.com', 'localhost', '']) assert.equal(approvalDecision(call(a, { ref: 'e3', text: 'x' }), ctx(site, { preset })), 'run', `${preset} ${a} ${site}`);
  for (const preset of ['reads', 'workspace', 'sandbox']) { assert.equal(needsApproval(call('upload', { path: 'a.png' }), ctx('github.com', { preset })), true, 'a file of the user'); assert.equal(needsApproval(call('click', { ref: 'e3' }), ctx('shop.com', { preset, webRisk: 'ask' })), true, 'buying, sending, deleting: whatever the permissions are'); }
});
test('browser: in "Ask every time" an AI click asks once per site, and the grant is that site only', () => {
  assert.equal(needsApproval(call('click', { ref: 'e3' }), each('github.com')), true);
  assert.equal(approvalKey(call('click'), ctx('github.com')), 'web_interact@github.com');
  assert.equal(needsApproval(call('type', { text: 'x' }), each('github.com', { grants: ['web_interact@github.com'] })), false);
  assert.equal(needsApproval(call('click'), each('gitlab.com', { grants: ['web_interact@github.com'] })), true);
  assert.equal(approvalKey(call('click'), ctx('www.github.com')), 'web_interact@github.com', 'www. is the same site');
});

test('browser: running its own JavaScript is a separate grant', () => {
  const g = ctx('example.com', { grants: ['web_interact@example.com'] });
  assert.equal(needsApproval(call('evaluate', { js: '1' }), g), true);
  assert.equal(approvalKey(call('evaluate'), g), 'web_interact:js@example.com');
  assert.equal(needsApproval(call('evaluate', { js: '1' }), ctx('example.com', { grants: ['web_interact:js@example.com'] })), false);
});

test('browser: reading and moving around never ask for a site', () => {
  for (const a of ['snapshot', 'find', 'extract', 'screenshot', 'scroll', 'hover', 'tabs']) {
    assert.equal(needsApproval(call(a), ctx('example.com')), false, a);
  }
});

test('browser: pages on this PC, Turbo, and an unknown site', () => {
  assert.equal(needsApproval(call('click'), ctx('localhost')), false);
  assert.equal(needsApproval(call('click'), ctx('127.0.0.1')), false);
  assert.equal(needsApproval(call('click'), ctx('localhost', { preset: 'ask' })), true, '"Ask every time" asks on this PC too');
  assert.equal(needsApproval(call('click'), ctx('example.com', { preset: 'all' })), false, 'Turbo');
  assert.equal(needsApproval(call('click'), each('')), true); assert.equal(needsApproval(call('evaluate', { js: '1' }), ctx('')), true);
  assert.equal(approvalKey(call('click'), ctx('')), 'web_interact@?', 'no site: a grant nothing ever matches');
  assert.equal(approvalDecision(call('evaluate', { js: '1' }), ctx('example.com', { preset: 'dontask' })), 'deny');
});
