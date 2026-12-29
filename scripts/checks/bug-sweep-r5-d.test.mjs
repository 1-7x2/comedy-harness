// Bug sweep Round 5 (Batch D): regression checks for 30 public/ modules.
// Run: node --test scripts/checks/bug-sweep-r5-d.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tookText } from '../../public/taskspane.js';
import { pageRead, lineTitle, stepHtml } from '../../public/thoughtline.js';
import { findToneTags, toneNote } from '../../public/tonetag.js';
import { skillAbout } from '../../public/toolabout.js';
import { scheduleOf } from '../../public/automationtool.js';
import { parseRatio, shapeArgs, chatShape } from '../../public/mediaratio.js';
import { cleanSteps } from '../../public/tasklist.js';
import { toolListing } from '../../public/toollist.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const readPub = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/\r\n/g, '\n');

test('taskspane.js handles NaN duration, stale chat switches in read(), and missing card in beat()', () => {
  assert.equal(tookText('bad'), '1s');
  assert.equal(tookText(NaN), '1s');
  const src = readPub('taskspane.js');
  const readFn = src.slice(src.indexOf('async function read(t)'), src.indexOf('async function refresh()'));
  assert.match(readFn, /chat\.id !== cid/, 'read() must not write output into texts after switching chats');
  const beatFn = src.slice(src.indexOf('function beat()'), src.indexOf('const act ='));
  assert.doesNotMatch(beatFn, /cards\.get\(t\.id\) \|\| root/, 'beat() must not overwrite root first .bt-time when card is missing');
});

test('center.js guards detached parentElement, null canvas 2d ctx, and non-numeric color in lean()', () => {
  const src = readPub('center.js');
  assert.match(src, /parentElement\?\.closest\(boxes\)/);
  assert.match(src, /if \(!inkCtx\)/, 'textInk must guard null canvas 2d context');
  const leanFn = src.slice(src.indexOf('function lean(color)'), src.indexOf('function opticalCentre'));
  assert.match(leanFn, /match\([^)]+\) \|\| \[\]/, 'lean() must guard null regex match on keyword colors');
});

test('blockcascadeview.js handles pointercancel, null canvas ctx, and own-property key/note maps', () => {
  const src = readPub('blockcascadeview.js');
  const touchFn = src.slice(src.indexOf('function touch(well)'), src.indexOf('// ---- drawing'));
  assert.match(touchFn, /pointercancel/, 'touch() must clear gesture state on pointercancel');
  const fitFn = src.slice(src.indexOf('function fit('), src.indexOf('function block('));
  assert.match(fitFn, /if \(!c\)/, 'fit() must guard null 2d context');
  const keyFn = src.slice(src.indexOf('function onKey(e)'), src.indexOf('// By touch'));
  assert.match(keyFn, /Object\.hasOwn/);
});

test('custmore.js uses own-property lookups, sequence-guards mountExtensionsTab, and uses windowTurn on sidecar logs', () => {
  const src = readPub('custmore.js');
  assert.match(src, /Object\.hasOwn\(EXT_COUNTS/);
  assert.match(src, /Object\.hasOwn\(SIDECAR_STATE/);
  assert.match(src, /Object\.hasOwn\(FORGE_NAME/);
  const mountFn = src.slice(src.indexOf('export async function mountExtensionsTab'));
  assert.match(mountFn, /seq/, 'mountExtensionsTab must sequence-guard concurrent refreshes');
  const logsBlock = mountFn.slice(mountFn.indexOf("k === 'logs'"), mountFn.indexOf("const r = await post(`/api/sidecars/${k}`"));
  assert.match(logsBlock, /windowTurn\(\)/, 'sidecar logs modal must check windowTurn() after async fetch');
});

test('modelpictures.js guards empty page / null 2d ctx in drawSheet and empty path in editedAfter', () => {
  const src = readPub('modelpictures.js');
  const drawFn = src.slice(src.indexOf('async function drawSheet'), src.indexOf('// recent: one of the latest'));
  assert.match(drawFn, /if \(!page\.length\)/, 'drawSheet must guard empty page array');
  assert.match(drawFn, /if \(!g\)/, 'drawSheet must guard null 2d context');
  const shownFn = src.slice(src.indexOf('function toolResultsShown'), src.indexOf('// The anchor for this turn'));
  assert.match(shownFn, /if \(!p\) return false|!norm\(path\)/, 'editedAfter must not treat empty path as matching every apply_patch');
});

test('promptparts.js checks own property on OFFICE_TOOL and avoids spreading null s.model', () => {
  const src = readPub('promptparts.js');
  assert.match(src, /Object\.hasOwn\(OFFICE_TOOL/);
  assert.match(src, /model: s\.model \? \{ \.\.\.s\.model \} : null/);
});

test('inlineapps.js uses own-property store lookup, safe ask-approval key, and checks el.isConnected in loadMdImages', () => {
  const src = readPub('inlineapps.js');
  const artMsg = src.slice(src.indexOf("m.type === 'store.get'"), src.indexOf('// Pictures in answers'));
  assert.match(artMsg, /Object\.hasOwn\(/, 'store.get must check Object.hasOwn on r.data');
  assert.match(artMsg, /const askKey =|a\.slug \|\|/, 'artAskOk must not key all slugless inline artifacts under undefined');
  const imgFn = src.slice(src.indexOf('function loadMdImages'));
  assert.match(imgFn, /el\.isConnected/, 'loadMdImages must verify el.isConnected before replaceWith');
});

test('thoughtline.js blocks non-http schemes in pageRead, guards empty lineTitle, and uses own-property STEP_ICON', () => {
  assert.deepEqual(pageRead('javascript://example.com/%0aalert(1)', ''), [], 'javascript: scheme must not be turned into an https:// link');
  assert.equal(lineTitle([], { T: (x) => x }), '', 'empty steps array must not throw in lineTitle');
  const html = stepHtml({ kind: 'toString', state: 'done', title: 'Hi' }, '1', { esc: (s) => String(s), T: (s) => s, ic: (n) => `<i:${n}>`, md: (s) => s });
  assert.match(html, /<i:tick>/, 'prototype kind must fall back to tick icon');
});

test('openchat.js sequence-guards openSession across rapid chat switches and newChat', () => {
  const src = readPub('openchat.js');
  const openFn = src.slice(src.indexOf('async function openSession'), src.indexOf('// A turn another window'));
  assert.match(openFn, /openSeq/, 'openSession must sequence-guard async loads');
  const newFn = src.slice(src.indexOf('function newChat'), src.indexOf('async function openSession'));
  assert.match(newFn, /openSeq/, 'newChat must invalidate any in-flight openSession');
});

test('viewers.js handles corrupt base64 in frameUrl and missing frame index in openFramesViewer', () => {
  const src = readPub('viewers.js');
  const urlFn = src.slice(src.indexOf('export function frameUrl'), src.indexOf('export function createViewers'));
  assert.match(urlFn, /try\s*\{[\s\S]*atob[\s\S]*catch/, 'frameUrl must catch invalid base64 in atob()');
  const framesFn = src.slice(src.indexOf('function openFramesViewer'), src.indexOf('async function openTurnDiff'));
  assert.match(framesFn, /if \(at < 0\) return/, 'openFramesViewer must guard missing frame index');
});

test('tonetag.js uses own-property checks on TONE_TAGS and SLANG', () => {
  const src = readPub('tonetag.js');
  assert.match(src, /Object\.hasOwn\(TONE_TAGS/);
  assert.match(src, /Object\.hasOwn\(SLANG/);
  assert.deepEqual(findToneTags('hello /s'), [{ start: 6, end: 8, tag: 's', meaning: 'sarcastic' }]);
  assert.match(toneNote('lol'), /laughing/);
});

test('toolabout.js uses own-property check on SKILL_ABOUT', () => {
  assert.equal(skillAbout({ source: 'builtin', name: 'toString', description: 'desc' }, (s) => s), 'desc');
  assert.equal(skillAbout({ source: 'builtin', name: 'constructor', description: 'desc' }, (s) => s), 'desc');
});

test('sendingaids.js catches takeBackSent errors and guards active chat in runShellEscape', () => {
  const src = readPub('sendingaids.js');
  const tbFn = src.slice(src.indexOf('function takeBackSent'), src.indexOf('function sentAction'));
  assert.match(tbFn, /\.catch\(/, 'takeBackSent must catch inboxTake/inboxAdd rejections');
  const shFn = src.slice(src.indexOf('async function runShellEscape'), src.indexOf('// One of your messages'));
  assert.match(shFn, /state\.current\?\.id === s\.id/, 'runShellEscape must not overwrite another chat composer or view on decline/finish');
});

test('personalizationwindow.js guards unknown trait in openPick and closed modal after async saves', () => {
  const src = readPub('personalizationwindow.js');
  const pickFn = src.slice(src.indexOf('function openPick'), src.indexOf('async function saveTone'));
  assert.match(pickFn, /if \(!t\) return;/);
  assert.match(pickFn, /modalShows\('personalization'\)/, 'openPick must check modal is still open before drawRows after await');
});

test('dialogs.js passes onClose, guards un-id\'d popMenu toggles, and guards null menu items', () => {
  const src = readPub('dialogs.js');
  const confFn = src.slice(src.indexOf('function confirmDialog'), src.indexOf('function promptDialog'));
  assert.match(confFn, /onClose/, 'confirmDialog must pass onClose so Escape/modal replacement resolves its Promise');
  const popFn = src.slice(src.indexOf('function popMenu'), src.indexOf('function popAt'));
  assert.match(popFn, /!!anchor\.id &&/, 'popMenu must not treat two anchors without ids as the same open menu');
  assert.match(popFn, /if \(!item\) return|if \(item\)/, 'popMenu click must guard missing item');
});

test('phoneways.js checks own property on image mime map and guards missing chat in shareChat', () => {
  const src = readPub('phoneways.js');
  assert.match(src, /Object\.hasOwn\(/);
  assert.match(src, /const shareChat = async \(s\) => \{ if \(!s\) return;/);
});

test('workline.js guards message not in s.messages in turnRange', () => {
  const src = readPub('workline.js');
  const fn = src.slice(src.indexOf('function turnRange'), src.indexOf('// Offered on a turn'));
  assert.match(fn, /if \(to < 0\)/, 'turnRange must guard indexOf(m) === -1');
});

test('automationtool.js rejects invalid 12-hour clock times like 13pm and 0am', () => {
  assert.ok(scheduleOf({ every: 'daily', time: '13pm' }).error, '13pm must be rejected as an invalid 12-hour time');
  assert.ok(scheduleOf({ every: 'daily', time: '0am' }).error, '0am must be rejected as an invalid 12-hour time');
  assert.equal(scheduleOf({ every: 'daily', time: '12am' }).time, '00:00');
  assert.equal(scheduleOf({ every: 'daily', time: '12pm' }).time, '12:00');
});

test('attachments.js escapes base64 image data and attachment ids in chip HTML and guards missing text', () => {
  const src = readPub('attachments.js');
  assert.doesNotMatch(src, /base64,\$\{a\.data\}/, 'a.data must be escaped in <img src>');
  assert.match(src, /base64,\$\{esc\(a\.data\)\}/);
  assert.doesNotMatch(src, /data-remove="\$\{a\.id\}"/, 'a.id must be escaped');
  assert.match(src, /\(a\.text \|\| ''\)\.length/, 'attachChipInner must guard missing a.text');
});

test('mediaratio.js blocks prototype keys in parseRatio and handles invalid ratios without crashing', () => {
  assert.equal(parseRatio('toString'), null);
  assert.equal(parseRatio('constructor'), null);
  assert.doesNotThrow(() => shapeArgs({}, 'image', 'invalid'));
  assert.doesNotThrow(() => chatShape('create_image', { svg: '<svg viewBox="0 0 100 100"></svg>' }, { ratio: 'invalid' }));
});

test('prwatch.js sequence-guards refreshPrPill and catches archiveChat errors', () => {
  const src = readPub('prwatch.js');
  const pillFn = src.slice(src.indexOf('async function refreshPrPill'), src.indexOf('// ---- PR watches'));
  assert.match(pillFn, /pillSeq|seq/, 'refreshPrPill must sequence-guard async branch PR lookups');
  const evFn = src.slice(src.indexOf('async function handlePrEvent'));
  assert.match(evFn, /archiveChat\(chatId\)\)?\.catch|try\s*\{[^}]*archiveChat/, 'handlePrEvent must catch archiveChat errors');
});

test('rewindall.js guards indexOf(m) >= 0 in look() and chatBack()', () => {
  const src = readPub('rewindall.js');
  assert.doesNotMatch(src, /s\.messages\.slice\(s\.messages\.indexOf\(m\)\)/, 'look() must guard indexOf(m) === -1');
  assert.doesNotMatch(src, /s\.messages\.slice\(0,\s*s\.messages\.indexOf\(m\)\)/, 'chatBack() must guard indexOf(m) === -1');
});

test('phoneui.js checks already-aborted signal in waitFor, own-property MUST_ASK_TEXT, and stops tick when detached', () => {
  const src = readPub('phoneui.js');
  const waitFn = src.slice(src.indexOf('function waitFor'), src.indexOf('// The cards with their own'));
  assert.match(waitFn, /run\.ac\.signal\.aborted/, 'waitFor must resolve immediately if signal is already aborted');
  assert.match(src, /Object\.hasOwn\(MUST_ASK_TEXT/);
  const tickBlock = src.slice(src.indexOf('if (pair) tick = setInterval'), src.indexOf('const shown ='));
  assert.match(tickBlock, /!box\.isConnected/, 'countdown timer must stop when modal box is detached');
  const rmBlock = src.slice(src.indexOf('[data-phone-rm]'), src.indexOf('[data-phone-name]'));
  assert.match(rmBlock, /\.catch\(/, 'device removal must catch API errors');
});

test('permmenu.js catches savePolicy and openAllowlistModal errors and guards detached modal', () => {
  const src = readPub('permmenu.js');
  const saveFn = src.slice(src.indexOf('const savePolicy = async'), src.indexOf("querySelectorAll('[data-preset]')"));
  assert.match(saveFn, /try\s*\{[\s\S]*catch/, 'savePolicy must catch API/putSettings errors');
  const allowFn = src.slice(src.indexOf('function openAllowlistModal'));
  assert.match(allowFn, /try\s*\{[\s\S]*catch/, 'openAllowlistModal save must catch errors');
  assert.match(allowFn, /isConnected/, 'openAllowlistModal save must check el.isConnected');
});

test('tasklist.js uses own-property lookup for status aliases', () => {
  const out = cleanSteps([{ content: 'Do thing', status: 'toString' }, { content: 'Other', status: 'constructor' }]);
  assert.equal(out[0].status, 'pending');
  assert.equal(out[1].status, 'pending');
});

test('teams.js blocks prototype mailbox names and guards null starters / s.model', () => {
  const src = readPub('teams.js');
  assert.match(src, /Object\.hasOwn\(team\.mailbox/);
  assert.match(src, /__proto__|constructor/);
  assert.match(src, /model: s\.model \? \{ \.\.\.s\.model \} : null/);
});

test('toollist.js uses own-property lookup for MCP server state text', () => {
  const txt = toolListing({ tools: [], servers: [{ name: 'srv', state: 'toString' }] });
  assert.doesNotMatch(txt, /function toString/, 'offLine must not leak Object.prototype.toString');
});

test('branchchip.js skips devcontainer: workspaces, guards un-id\'d toggle, and checks el.isConnected on rename', () => {
  const src = readPub('branchchip.js');
  assert.match(src, /ssh\|wsl\|docker\|devcontainer/);
  assert.match(src, /!!anchor\.id &&/);
  const subFn = src.slice(src.indexOf("'.br-form').addEventListener('submit'"), src.indexOf("el.addEventListener('click'"));
  assert.match(subFn, /el\.isConnected/, 'branch rename must check el.isConnected after async calls');
});

test('chatlinks.js uses own-property lookup on server response maps and drains >200 waiting paths', () => {
  const src = readPub('chatlinks.js');
  assert.match(src, /Object\.hasOwn\(r\.results/);
  assert.match(src, /Object\.hasOwn\(r\.paths/);
  const cpFn = src.slice(src.indexOf('function checkPaths'), src.indexOf('function paintPaths'));
  assert.match(cpFn, /if \(pathWaiting\.size\)/, 'checkPaths must schedule another batch when >200 paths were queued');
});

test('compaction.js passes target session to summarizeTurns in precomputeCompaction instead of using state.current', () => {
  const src = readPub('compaction.js');
  const sumFn = src.slice(src.indexOf('async function summarizeTurns'), src.indexOf('// Compaction written in advance'));
  assert.match(sumFn, /session = state\.current/, 'summarizeTurns must accept the session being compacted');
  const preFn = src.slice(src.indexOf('async function precomputeCompaction'));
  assert.match(preFn, /summarizeTurns\([^\n]+,\s*s\)/, 'precomputeCompaction must pass s to summarizeTurns');
});
