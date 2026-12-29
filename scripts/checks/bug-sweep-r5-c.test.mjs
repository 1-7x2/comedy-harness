// Bug sweep Round 5 (Batch C): regression checks for 20 public/ modules.
// Run: node --test scripts/checks/bug-sweep-r5-c.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ansiToHtml } from '../../public/term.js';
import { ciText, causeOf } from '../../public/ciresult.js';
import { searchTools, foundText } from '../../public/findtool.js';
import { resultSource, NEVER_TEXT, ASK_NOTE, refLabel } from '../../public/safety.js';
import { toolIcon, toolDoing } from '../../public/toolwords.js';
import { waitLabel } from '../../public/waitplan.js';
import { stallReason } from '../../public/steer.js';
import { compactSchema } from '../../public/schema.js';
import { pictureLookup } from '../../public/webpics.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const readPub = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/\r\n/g, '\n');

test('term.js balances spans across \\r, clamps 256-color indices, and bounds CSI loops & saved cursor', () => {
  const html = ansiToHtml('\x1b[31m50%\r100%');
  assert.equal(html, '<span style="color:#e05561">100%</span>', 'carriage return must preserve open SGR span instead of leaving an unmatched </span>');
  const html2 = ansiToHtml('\x1b[31m50%\r\x1b[32m100%');
  assert.equal(html2, '<span style="color:#e05561"></span><span style="color:#8cc265">100%</span>', 'changing color after \\r must not emit a leading stray </span>');

  const badColor = ansiToHtml('\x1b[38;5;999mhi\x1b[0m');
  assert.doesNotMatch(badColor, /undefined|NaN|rgb\(2\d{3}/, 'out-of-range 256-color index must clamp to 0..255');

  const src = readPub('term.js');
  const csiFn = src.slice(src.indexOf('csi(raw, f)'), src.indexOf('schedule() {'));
  assert.match(csiFn, /Math\.min\(n\(0\),\s*this\.rows\)/, 'CSI L/M/S/T must cap repeat count to terminal rows');
  assert.match(csiFn, /Math\.min\(n\(0\),\s*this\.cols\)/, 'CSI @/P must cap repeat count to terminal cols');
  assert.match(csiFn, /case 'u':.*clampX\(\)/, 'CSI u must clamp restored cursor after resize');
  const disposeFn = src.slice(src.indexOf('dispose()'));
  assert.match(disposeFn, /removeEventListener\('mousedown'/, 'dispose() must remove mousedown listener');
});

test('slashmenu.js uses own-property checks and guards stale chat switches during async showMentions', () => {
  const src = readPub('slashmenu.js');
  assert.match(src, /Object\.hasOwn\(LEVEL,\s*f\.level\)/);
  assert.match(src, /MID_REPLY\.map\([^;\n]+\)\.filter\(Boolean\)/);
  const mentionsFn = src.slice(src.indexOf('async function showMentions'), src.indexOf('// Whether a row of the "@"'));
  assert.match(mentionsFn, /if \(!s\) return;/);
  assert.match(mentionsFn, /state\.current\?\.id !== s\.id/);
  const pickFn = src.slice(src.indexOf('function pickMenuItem'));
  assert.match(pickFn, /Object\.hasOwn\(MENTION_STEP,\s*k\)/);
});

test('ciresult.js handles invalid timestamps without NaN and blocks prototype keys in WHAT/NEXT', () => {
  const why = causeOf({ conclusion: 'cancelled', runner: '', steps: 0, created: 'not-a-date', ended: 'also-bad' });
  assert.doesNotMatch(why.say, /NaN/);
  const txt = ciText({ outcome: 'unavailable', passed: 0, total: 1, errors: [], stopped: [{ run: { id: 1 }, job: { name: 'j' }, why: { kind: 'toString', say: 'x' } }] });
  assert.doesNotMatch(txt, /function toString/, 'prototype kind must not leak Object.prototype.toString into ciText');
  assert.doesNotThrow(() => ciText({ outcome: 'failed', passed: 0, total: 1, errors: [], stopped: [] }));
});

test('automationsui.js guards invalid schedule dates, catches putSettings errors, and reverts failed wake toggle', () => {
  const src = readPub('automationsui.js');
  assert.match(src, /Number\.isFinite\(/, 'must guard invalid a.at / #a-at timestamps before calling toISOString()');
  const saveBlock = src.slice(src.indexOf("'[data-x=save]'"), src.indexOf('backdropCloses();'));
  assert.match(saveBlock, /try\s*\{[\s\S]*putSettings[\s\S]*catch/, 'save must catch putSettings errors');
  assert.match(saveBlock, /disabled\s*=\s*true/, 'save button must disable while in flight');
  const wakeBlock = src.slice(src.indexOf("'#auto-wake'"), src.indexOf("'[data-x=new]'"));
  assert.match(wakeBlock, /if \(!r\.ok\)|if \(r\.ok\)/, 'wake toggle must not update state.settings.automationWake on failure');
});

test('findtool.js blocks prototype keys in TOOL_HINTS, SAYS, ABOUT, and TOOL_ALIASES', () => {
  const items = [{ name: 'toString', description: 'convert value to string' }, { name: 'read_file', description: 'read file' }];
  const r = searchTools('convert value', items);
  const txt = foundText('convert value', { picks: [], near: ['toString'] }, { def: (n) => items.find((x) => x.name === n) });
  assert.doesNotMatch(txt, /function toString/, 'foundText must not leak Object.prototype.toString from TOOL_HINTS');
  assert.ok(Array.isArray(r.picks));
});

test('askcards.js uses own-property lookup in sleepCard and guards missing s.planNotes in planClick', () => {
  const src = readPub('askcards.js');
  const sleepFn = src.slice(src.indexOf('function sleepCard'), src.indexOf('function planWithNotes'));
  assert.match(sleepFn, /Object\.hasOwn\(SLEEP_WHY/);
  const planFn = src.slice(src.indexOf('function planClick'));
  assert.match(planFn, /s\.planNotes\?\.\[tcId\]/, 'deleting a plan note must guard missing s.planNotes');
});

test('safety.js blocks prototype keys in resultSource/NEVER_TEXT/ASK_NOTE and ignores empty cleaned ref', () => {
  assert.equal(resultSource('toString'), 'a tool');
  assert.equal(resultSource('constructor'), 'a tool');
  assert.doesNotMatch(NEVER_TEXT({ kind: 'toString', label: 'x' }), /function toString/);
  assert.doesNotMatch(ASK_NOTE({ kind: 'constructor', label: 'x' }), /function Object/);
  assert.equal(refLabel('- button "Save" [ref=]', { ref: '!!!' }), null, 'non-word ref must not match empty [ref=]');
});

test('bykeys.js guards unsupported :open selector and detached parentElement in nameOf', () => {
  const src = readPub('bykeys.js');
  assert.match(src, /try\s*\{[^}]*select:open[^}]*\}\s*catch/, 'select:open must be guarded in try/catch for browsers without CSS :open');
  const nameFn = src.slice(src.indexOf('function nameOf'), src.indexOf('const alive ='));
  assert.match(nameFn, /parentElement\?\.dataset\?\.proj/);
});

test('toolwords.js uses own-property lookups in toolIcon and manage_task toolDoing', () => {
  assert.equal(toolIcon('toString'), 'sliders');
  assert.equal(toolIcon('constructor'), 'sliders');
  assert.equal(toolIcon(''), 'sliders');
  assert.deepEqual(toolDoing('manage_task', { command: 'npm test', action: 'toString' }), ['Terminal', 'looking at the background programs']);
});

test('waitplan.js waitLabel handles NaN/non-numeric inputs cleanly', () => {
  assert.equal(waitLabel('bad'), '0s');
  assert.equal(waitLabel(NaN), '0s');
  assert.equal(waitLabel(Infinity), '0s');
});

test('toolcalls.js clears GitHub login interval in finally, validates http(s) login URL, and guards loop ticks', () => {
  const src = readPub('toolcalls.js');
  const ghFn = src.slice(src.indexOf('async function askGitHubCli'), src.indexOf('function ghAskCard'));
  assert.match(ghFn, /finally\s*\{\s*clearInterval\(timer\)/, 'askGitHubCli must clear polling interval in finally');
  const cardFn = src.slice(src.indexOf('function ghAskCard'), src.indexOf('// A tool call to the server'));
  assert.match(cardFn, /\^https\?:\\\/\\\//, 'ghAskCard must validate http(s) on login URL');
  const loopFn = src.slice(src.indexOf('function startSessionLoop'), src.indexOf('function stopSessionLoop'));
  assert.match(loopFn, /ticking|inFlight/, 'startSessionLoop must guard against overlapping async ticks');
});

test('steer.js stallReason ignores empty sanitized tool names so empty alternation cannot match every line', () => {
  const reason = stallReason('(note) All done.', { steps: 1, names: ['---', 'read_file'] });
  assert.equal(reason, null, 'non-word tool names must not produce an empty regex branch (|read_file)');
});

test('filesmore.js uses own-property status lookup and sequence-guards async net/scratch mounts', () => {
  const src = readPub('filesmore.js');
  const stLine = src.slice(src.indexOf('const statusHtml ='), src.indexOf('// ---- Deliverables'));
  assert.match(stLine, /Object\.hasOwn\(STATUS/);
  const netFn = src.slice(src.indexOf('export async function mountNetChanges'), src.indexOf('// ---- Scratchpad'));
  assert.match(netFn, /seq/, 'mountNetChanges must sequence-guard async updates across chat switches');
  const scrFn = src.slice(src.indexOf('export async function mountScratch'), src.indexOf('// ---- Helper branches'));
  assert.match(scrFn, /seq/, 'mountScratch must sequence-guard async updates across chat switches');
});

test('toolload.js uses own-property checks on TOOL_DEFS and TOOL_HINTS', () => {
  const src = readPub('toolload.js');
  assert.match(src, /Object\.hasOwn\(TOOL_DEFS,\s*t\.name\)/);
  assert.match(src, /Object\.hasOwn\(TOOL_HINTS/);
});

test('schema.js handles malformed percent-encoded $ref, blocks prototype traversal in $ref, and uses own-property checks for required', () => {
  assert.doesNotThrow(() => compactSchema({ $defs: {}, type: 'object', properties: { a: { $ref: '#/$defs/100%' } } }, 'lean'));
  const protoRef = compactSchema({ type: 'object', properties: { a: { $ref: '#/__proto__/toString' }, b: { $ref: '#/constructor' } } }, 'lean');
  assert.equal(typeof protoRef.properties.a, 'object');
  assert.equal(typeof protoRef.properties.b, 'object');
  const reqProto = compactSchema({ type: 'object', properties: { a: { type: 'string' } }, required: ['a', 'toString', 'constructor'] }, 'lean');
  assert.deepEqual(reqProto.required, ['a'], 'required must drop prototype keys not present as own properties');
});

test('autolookup.js guards null lastUser before userWords, cleans up aborted autoPictures, guards splice index, and normalizes allowlist domains', () => {
  const src = readPub('autolookup.js');
  const recallFn = src.slice(src.indexOf('async function autoRecall'), src.indexOf('// "What did the build print?"'));
  const guardIdx = recallFn.indexOf('if (!lastUser');
  const wordsIdx = recallFn.indexOf('live.userWords(lastUser)');
  assert.ok(guardIdx > 0 && wordsIdx > guardIdx, 'autoRecall must check !lastUser BEFORE calling live.userWords(lastUser)');

  const picFn = src.slice(src.indexOf('async function autoPictures'), src.indexOf('// The end of a turn that looked'));
  assert.match(picFn, /dropMessageEl\(ev\.id\)/, 'autoPictures must clean up pending event on AbortError');

  const gapFn = src.slice(src.indexOf('async function lookupGap'), src.indexOf('function domainAllowed'));
  assert.doesNotMatch(gapFn, /s\.messages\.splice\(s\.messages\.indexOf\(ev\),\s*1\)/, 'lookupGap must check indexOf(ev) >= 0');

  const domFn = src.slice(src.indexOf('function domainAllowed'));
  assert.match(domFn, /replace\(\/\^\\\*\\\./, 'domainAllowed must normalize wildcard *.domain entries');
});

test('memoryturn.js uses function replacement in memoryLine and checks indexOf(from) >= 0 in savedByAi', () => {
  const src = readPub('memoryturn.js');
  const lineFn = src.slice(src.indexOf('function memoryLine'), src.indexOf('// The user\'s own spellings'));
  assert.match(lineFn, /\.replace\('\\u0001',\s*\(\)\s*=>/, 'memoryLine must pass a function to .replace() so $&/$` in memory text cannot corrupt HTML');
  const savedFn = src.slice(src.indexOf('const savedByAi ='), src.indexOf('// "Call me Rafi"'));
  assert.match(savedFn, /at >= 0|at < 0|idx < 0|i < 0/, 'savedByAi must return false when from is not in s.messages');
});

test('replystream.js releases stream reader lock in finally and uses own-property PROVIDER_MAP lookup', () => {
  const src = readPub('replystream.js');
  const readFn = src.slice(src.indexOf('async function* readLines'), src.indexOf('async function postStream'));
  assert.match(readFn, /finally\s*\{\s*reader\.releaseLock\(\)/, 'readLines must release stream reader lock in finally');
  const cloudFn = src.slice(src.indexOf('async function streamCloud'), src.indexOf('// A reply\'s tokens'));
  assert.match(cloudFn, /Object\.hasOwn\(PROVIDER_MAP/);
});

test('modelinfo.js sequence-guards loadModels and guards unknown effort in renderModelButton', () => {
  const src = readPub('modelinfo.js');
  const loadFn = src.slice(src.indexOf('async function loadModels'), src.indexOf('// Each local model\'s context window'));
  assert.match(loadFn, /seq/, 'loadModels must sequence-guard async cloud model results');
  const btnFn = src.slice(src.indexOf('function renderModelButton'), src.indexOf('// The model menu opens upward'));
  assert.doesNotMatch(btnFn, /EFFORTS\.find\([^)]+\)\[1\]/, 'renderModelButton must not crash when effortOf() is absent from EFFORTS');
});

test('webpics.js pictureLookup matches ids case-insensitively', () => {
  const lookup = pictureLookup([{ pics: [{ id: 'web:frog-hat-k3-1', key: '0123456789abcdef', title: 'Frog', page: 'https://example.com/1', site: 'example.com' }] }]);
  assert.equal(lookup('web:frog-hat-k3-1')?.title, 'Frog');
  assert.equal(lookup('WEB:frog-hat-k3-1')?.title, 'Frog', 'pictureLookup must match uppercase web: ids consistently with plainPictures/pictureInfo');
});
