// The built-in browser, used the way small models use it (gemma4:e4b with a website it had made, 2027-01-02). An address without an action was
// "Invalid call"; a look at an address was "No page is open yet"; and when the page was open at last, the same look was refused four times as
// "the identical command" that had failed before. Found beside it: with "Allowed Sites Only" the server's own check looked at "navigate", and not
// at "open" (a new tab) or an address without an action. (The window and the terminal asked about those; this is the check behind them.)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CORE } from '../../public/coretools.js';
import { repairToolCall } from '../../public/toolrepair.js';
import { guardedRun } from '../../public/turnloop.js';
import { createBrowserEngine } from '../../lib/browserengine.js';
import { createAccessRules } from '../../lib/accessrules.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-looks-')); after(() => { delete global.electronBrowser; });
const defs = [{ name: 'web_interact', ...CORE.web_interact }]; const call = (args) => ({ id: 'c', name: 'web_interact', args });

test('an address alone means: open it', () => {
  const r = repairToolCall(call({ url: 'http://127.0.0.1:5000/' }), defs); assert.equal(r.error, undefined); assert.equal(r.args.action, 'navigate');
  assert.match(repairToolCall(call({ ref: 'e3' }), defs).error, /needs "action"/, 'without an address nobody knows what is meant');
});

test('what failed while no page was open is done once one is open, and what fails again and again is still stopped', async () => {
  const holder = {}; const look = call({ action: 'snapshot' }); let open = false; let n = 0; const exec = async () => { n++; return open ? { ok: true, output: 'Page: Cats' } : { ok: false, output: 'Error: No page is open yet.' }; };
  await guardedRun(holder, look, exec); assert.match((await guardedRun(holder, look, exec)).output, /^SYSTEM: You called the identical command/); assert.equal(n, 1);
  await guardedRun(holder, call({ action: 'navigate', url: 'http://x.test/' }), async () => { open = true; return { ok: true, output: 'Navigated' }; }); assert.equal((await guardedRun(holder, look, exec)).output, 'Page: Cats');
  const bad = call({ action: 'click', ref: 'e9' }); await guardedRun(holder, bad, async () => ({ ok: false, output: 'Error: no e9' })); await guardedRun(holder, look, exec); assert.match((await guardedRun(holder, bad, async () => ({ ok: true, output: 'ran' }))).output, /identical command/, 'only looking changes nothing');
});

test('a look at an address opens it, unless it is open', async () => {
  const ops = []; let url = ''; global.electronBrowser = { available: () => true, op: async (_s, op, a) => { ops.push(`${op} ${a.url || ''}`.trim()); if (op === 'navigate') url = a.url; if (!url) throw new Error('No page is open yet.'); return { text: `${op} ${url}`, tab: 't1' }; }, legacyState: async () => ({ url, active: url ? 't1' : '', tabs: url ? [{ id: 't1', url }] : [] }) };
  const eng = createBrowserEngine({ dataDir: tmp, getSettings: () => ({}), clip: (s, n) => s.slice(0, n), blockedAddress: () => '' }); const go = (args) => { ops.length = 0; return eng.browserInteract(args, 'l1'); };
  await go({ action: 'snapshot', url: 'http://127.0.0.1:5000/index.html' }); assert.deepEqual(ops.map((o) => o.split(' ')[0]), ['navigate', 'snapshot']);
  await go({ action: 'screenshot', url: 'http://127.0.0.1:5000/index.html#top' }); assert.deepEqual(ops.map((o) => o.split(' ')[0]), ['screenshot'], 'it is open');
  await go({ action: 'snapshot', url: 'http://127.0.0.1:5000/other.html' }); assert.match(ops[0], /^navigate .*other\.html$/); await go({ action: 'snapshot' }); assert.equal(ops.length, 1);
});

test('Allowed Sites Only asks about every action that opens an address', () => {
  const rules = (internetAccess) => createAccessRules({ commandPolicy: () => '', insideDir: () => true, normalizeInternet: (v) => v || 'on', policyFile: () => '', projectOf: () => null, protectedPatterns: () => [], resolveIn: (w, p) => path.resolve(w || tmp, p), ruleFor: () => null, trustStore: { isRestricted: () => false }, live: { PORT: 3456, settings: { permissions: { internetAccess, allowlistDomains: ['*.example.com'] } }, flagRules: [] } });
  const { webPolicy } = rules('allowlist');
  for (const action of ['navigate', 'open', undefined, 'snapshot', 'screenshot', 'extract']) { assert.match(webPolicy('web_interact', { action, url: 'https://elsewhere.test/x' }, tmp)?.ask || '', /elsewhere\.test is not on the allowlisted domains/, String(action)); assert.equal(webPolicy('web_interact', { action, url: 'https://a.example.com/x' }, tmp), null); }
  assert.equal(webPolicy('web_interact', { action: 'click', ref: 'e1' }, tmp), null); assert.match(rules('off').webPolicy('web_interact', { action: 'open', url: 'https://a.example.com/' }, tmp).refuse, /turned off/);
});
