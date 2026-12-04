// The Browser's per-site approvals (public/approval.js), which the page and the server (approvalCtx.siteOf) both
// decide from: an AI click or keystroke asks once per site per chat, its own JavaScript asks separately, reading
// never asks, pages on this PC don't ask (but in "Ask every time"), Turbo never asks, and a page whose site can't be
// told always asks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { needsApproval, approvalKey, approvalDecision } from '../../public/approval.js';

const ctx = (site, extra = {}) => ({ preset: 'workspace', grants: [], inside: () => true, siteOf: () => site, ...extra });
const call = (action, args = {}) => ({ name: 'web_interact', args: { action, ...args } });

test('browser: an AI click asks once per site, and the grant is that site only', () => {
  assert.equal(needsApproval(call('click', { ref: 'e3' }), ctx('github.com')), true);
  assert.equal(approvalKey(call('click'), ctx('github.com')), 'web_interact@github.com');
  assert.equal(needsApproval(call('type', { text: 'x' }), ctx('github.com', { grants: ['web_interact@github.com'] })), false);
  assert.equal(needsApproval(call('click'), ctx('gitlab.com', { grants: ['web_interact@github.com'] })), true);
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
  assert.equal(needsApproval(call('click'), ctx('')), true);
  assert.equal(approvalKey(call('click'), ctx('')), 'web_interact@?', 'no site: a grant nothing ever matches');
  assert.equal(approvalDecision(call('click'), ctx('example.com', { preset: 'dontask' })), 'deny');
});
