// Bug sweep Round 5 (Batch B): regression checks for 13 public/ modules.
// Run: node --test scripts/checks/bug-sweep-r5-b.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sectionOf, sectionFor, categoryFor, kindSection, vetUpdate } from '../../public/memorysummary.js';
import { audioMime, videoMime, sseJson, ndjson } from '../../public/wire.js';
import { commandsFor, didYouMean } from '../../public/commands.js';
import { usageFrom, addModelUsage } from '../../public/context.js';
import { mathInEnglish, percentOfInEnglish, showCalc } from '../../public/calclang.js';
import { ensureIds, appendMessage, branchFrom } from '../../public/sessiontree.js';
import { normalizePersonalization, toneOf, setPersonal } from '../../public/personalization.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const readPub = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/\r\n/g, '\n');

test('memorysummary.js uses own-property checks for sections, categories, and kinds', () => {
  assert.equal(sectionOf({ by: 'auto', section: 'toString' }), 'you');
  assert.equal(sectionOf({ by: 'auto', section: 'constructor' }), 'you');
  assert.equal(sectionFor('constructor'), 'you');
  assert.equal(categoryFor('constructor'), 'fact');
  assert.equal(kindSection('toString'), '');
  const res = vetUpdate({ kind: 'toString', text: 'Lives in Lima' }, { userText: 'I live in Lima', told: true });
  assert.equal(res.ok, true);
  assert.equal(res.op.section, 'you');
});

test('wire.js guards prototype extensions, flushes trailing SSE lines, and releases stream locks', async () => {
  assert.equal(audioMime('clip.constructor'), 'audio/mpeg');
  assert.equal(audioMime('clip.toString'), 'audio/mpeg');
  assert.equal(videoMime('clip.constructor'), 'video/mp4');
  assert.equal(videoMime('clip.toString'), 'video/mp4');

  // Trailing SSE line without final newline must still be yielded.
  const enc = new TextEncoder();
  const mkRes = (chunks) => {
    let i = 0;
    let released = false;
    return {
      released: () => released,
      body: {
        getReader() {
          return {
            async read() { return i < chunks.length ? { value: enc.encode(chunks[i++]), done: false } : { value: undefined, done: true }; },
            releaseLock() { released = true; },
          };
        },
      },
    };
  };
  const r1 = mkRes(['data: {"a":1}\n\ndata: {"b":2}']);
  const out = [];
  for await (const x of sseJson(r1)) out.push(x);
  assert.deepEqual(out, [{ a: 1 }, { b: 2 }], 'final SSE data line without trailing newline must be flushed');
  assert.equal(r1.released(), true, 'sseJson must release reader lock');

  // Early break must also release locks for both sseJson and ndjson.
  const r2 = mkRes(['data: {"a":1}\n', 'data: {"b":2}\n']);
  for await (const _ of sseJson(r2)) break;
  assert.equal(r2.released(), true, 'sseJson must release reader lock on early break');

  const r3 = mkRes(['{"a":1}\n', '{"b":2}\n']);
  for await (const _ of ndjson(r3)) break;
  assert.equal(r3.released(), true, 'ndjson must release reader lock on early break');
});

test('commands.js rejects prototype places and short-circuits huge inputs in didYouMean', () => {
  assert.deepEqual(commandsFor('toString'), []);
  assert.deepEqual(commandsFor('constructor'), []);
  assert.match(readPub('commands.js'), /Object\.hasOwn\(PLACE,\s*place\)/);

  const t0 = Date.now();
  const res = didYouMean('/' + 'x'.repeat(5000));
  const dt = Date.now() - t0;
  assert.deepEqual(res, []);
  assert.ok(dt < 30, `didYouMean on 5000-char unknown command took ${dt}ms (expected <30ms)`);
});

test('context.js avoids Infinity tps on malformed ollama eval_duration and blocks prototype keys in addModelUsage', () => {
  const u = usageFrom('ollama', { prompt_eval_count: 10, eval_count: 20, eval_duration: 'bad' });
  assert.equal(u.tps, undefined, 'non-numeric eval_duration must not produce Infinity tps');

  const byModel = addModelUsage({}, { name: 'toString' }, { prompt: 5, completion: 3, cached: 0 });
  assert.deepEqual(byModel.toString, { prompt: 5, completion: 3, cached: 0, calls: 1 });
});

test('calclang.js uses own-property checks on language, base, and unit maps', () => {
  assert.equal(mathInEnglish('1+1', 'constructor'), '');
  assert.equal(percentOfInEnglish('15% of 100', 'toString'), '15% of 100');

  const uRes = showCalc({ input: '1', result: '1', unit: { x: 1, from: 'toString', y: 1, to: 'constructor' } }, 'de');
  assert.doesNotMatch(uRes.input, /function/, 'unitText must not leak Object.prototype methods');
  assert.doesNotMatch(uRes.result, /function/, 'unitText must not leak Object.prototype methods');

  const bRes = showCalc({ input: 'FF (toString) in constructor', result: '255', steps: [] }, 'de');
  assert.doesNotMatch(bRes.input, /function/, 'baseMark must not leak Object.prototype methods');
  assert.doesNotMatch(bRes.result, /function/, 'baseMark must not leak Object.prototype methods');
});

test('sessiontree.js tolerates null/primitive entries in session.messages without crashing', () => {
  const s = { messages: [{ id: 'm1', role: 'user', content: 'hi' }, null] };
  assert.doesNotThrow(() => ensureIds(s));
  assert.equal(s.activeLeaf, 'm1');
  const added = appendMessage(s, { role: 'assistant', content: 'ok' });
  assert.equal(added.parentId, 'm1');
  const br = branchFrom(s, added.id, { role: 'assistant', content: 'v2' });
  assert.equal(br.parentId, 'm1');
});

test('personalization.js blocks prototype keys in normalizePersonalization, toneOf, and setPersonal', () => {
  const p = normalizePersonalization({ warmth: 'toString', enthusiasm: 'constructor' });
  assert.equal(p.warmth, '');
  assert.equal(p.enthusiasm, '');
  assert.equal(toneOf({ style: 'toString', tones: [] }).id, '');

  assert.ok(setPersonal({}, 'toString', 'hi').error, 'toString must be rejected as an unknown setting');
  assert.ok(setPersonal({}, 'constructor', 'more').error, 'constructor must be rejected without crashing');
  assert.ok(setPersonal({}, 'warmth', 'toString').error, 'prototype trait value must be rejected');
});

test('studiotools.js escapes base64 thumbnail data and guards indexOf(ev) >= 0 on abort', () => {
  const src = readPub('studiotools.js');
  const cardFn = src.slice(src.indexOf('function lookBackCard'), src.indexOf('function noteFile'));
  assert.doesNotMatch(cardFn, /base64,\$\{att\.data\}/, 'att.data must be escaped before interpolating into <img src>');
  assert.match(cardFn, /base64,\$\{esc\(att\.data\)\}/);

  const stepFn = src.slice(src.indexOf('async function studioStep'), src.indexOf('const studioTool ='));
  assert.doesNotMatch(stepFn, /s\.messages\.splice\(s\.messages\.indexOf\(ev\),\s*1\)/, 'must guard indexOf(ev) >= 0 before splicing');
});

test('studioflow.js validates http(s) before calling window.open on data-open-url', () => {
  const src = readPub('studioflow.js');
  const idx = src.indexOf("closest('[data-open-url]')");
  assert.ok(idx > 0);
  const block = src.slice(idx, idx + 320);
  assert.match(block, /\^https\?:\\\/\\\//, 'data-open-url must validate http(s) scheme before window.open');
});

test('projectmenus.js guards detached modals and disables submit buttons during async calls', () => {
  const src = readPub('projectmenus.js');
  const sshFn = src.slice(src.indexOf('function openSshFolder'), src.indexOf('// The folder\'s branch changed'));
  assert.match(sshFn, /isConnected/, 'openSshFolder must check el.isConnected after async calls');
  assert.match(sshFn, /disabled\s*=\s*true/, 'openSshFolder must disable buttons while in flight');

  const projFn = src.slice(src.indexOf('function openProjectModal'), src.indexOf('function openProjectSettings'));
  assert.match(projFn, /isConnected/, 'openProjectModal must check el.isConnected after async calls');
  assert.match(projFn, /disabled\s*=\s*true/, 'openProjectModal must disable save button while in flight');

  const setFn = src.slice(src.indexOf('function openProjectSettings'), src.indexOf('async function removeProject'));
  assert.match(setFn, /isConnected/, 'openProjectSettings must check el.isConnected after async calls');
  assert.match(setFn, /disabled\s*=\s*true/, 'openProjectSettings must disable save button while in flight');
});

test('genuiview.js guards prototype keys, invalid JSON, zero-width chart hover, unsafe picture URLs, and zero-size images', () => {
  const src = readPub('genuiview.js');
  const clickFn = src.slice(src.indexOf('async function click(e)'), src.indexOf('function input(e)'));
  assert.match(clickFn, /__proto__|constructor/, 'data-gu-set must skip prototype-polluting keys');

  const hoverFn = src.slice(src.indexOf('function hoverChart(e)'), src.indexOf('// ------------------------------------------------------------------ carousels'));
  assert.match(hoverFn, /!r\.width|r\.width <= 0/, 'hoverChart must guard zero-width chart box');
  assert.match(hoverFn, /%\s*SERIES_COLORS\.length/, 'hoverChart must wrap SERIES_COLORS index');

  const picFn = src.slice(src.indexOf('function partPicture('), src.indexOf('// A web picture as the viewer'));
  assert.doesNotMatch(picFn, /data:image\\\//, 'partPicture must not allow arbitrary data:image/ URLs (e.g. SVG)');
  assert.match(picFn, /esc\(kind\)/, 'partPicture must escape kind attribute');

  const sheetFn = src.slice(src.indexOf('export async function pictureSheet'), src.indexOf('// ------------------------------------------------------------------ the page\'s events'));
  assert.match(sheetFn, /if \(!g\) return ''/, 'pictureSheet must guard null 2d context');
  assert.match(sheetFn, /naturalWidth && im\.naturalHeight/, 'pictureSheet must guard zero naturalWidth/naturalHeight');
});

test('rewind.js guards prototype undo ids, catches restoreFiles errors in filesSince, and guards missing undo rows', () => {
  const src = readPub('rewind.js');
  const bringFn = src.slice(src.indexOf('function bringBackChanges'), src.indexOf('async function revertFile'));
  assert.match(bringFn, /Object\.hasOwn/, 'bringBackChanges must check Object.hasOwn on s.undoneChanges');

  const sinceFn = src.slice(src.indexOf('async function filesSince'), src.indexOf('async function putBack'));
  assert.match(sinceFn, /catch/, 'filesSince must handle restoreFiles failure cleanly');

  const undoLine = src.slice(src.indexOf("querySelectorAll('[data-rw-undo]')"), src.indexOf("querySelector('[data-x=go]')"));
  assert.match(undoLine, /if \(!c\) return/, 'data-rw-undo click must guard missing undo entry');
});

test('settingsmore.js catches putSettings errors, rejects empty webhook port, and uses own-property trust lookups', () => {
  const src = readPub('settingsmore.js');
  const storageFn = src.slice(src.indexOf('const save = async ()'), src.indexOf('cleanBtn.onclick'));
  assert.match(storageFn, /try\s*\{[\s\S]*catch/, 'openStorageModal save() must catch putSettings errors');

  const whRead = src.slice(src.indexOf('const read = () =>'), src.indexOf("el.querySelector('#wh-host').oninput"));
  assert.match(whRead, /trim\(\)/, 'openWebhooksModal must distinguish empty #wh-port from port 0');

  const trustFn = src.slice(src.indexOf('export async function openTrustModal'));
  assert.match(trustFn, /Object\.hasOwn\(TRUST_STATE/, 'openTrustModal must check Object.hasOwn on TRUST_STATE');
  assert.match(trustFn, /Object\.hasOwn\(TRUST_SOURCE/, 'openTrustModal must check Object.hasOwn on TRUST_SOURCE');
  assert.match(trustFn, /if \(!f\) return/, 'openTrustModal revoke click must guard missing folder');
});
