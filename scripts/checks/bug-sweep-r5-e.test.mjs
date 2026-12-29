// Bug sweep Round 5 (Batch E): regression checks for 67 public/ modules.
// Run: node --test scripts/checks/bug-sweep-r5-e.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { whyText, toolSources } from '../../public/toolsview.js';
import { newGame, tick } from '../../public/blockcascade/game.js';
import { chatText } from '../../public/mentions.js';
import { checkReportText } from '../../public/providercheck.js';
import { othersNote } from '../../public/forks.js';
import { realCall, heldBack } from '../../public/toolchoice.js';
import { netDelay } from '../../public/netretry.js';
import { testCounts, prCheckCounts } from '../../public/checks.js';
import { computerDef } from '../../public/pointing.js';
import { traceSteps, argLine } from '../../public/traceview.js';
import { exactOf } from '../../public/extraresponse.js';
import { keyCaps } from '../../public/keys.js';
import { usageCostUsd } from '../../public/spendcap.js';
import { checkJson } from '../../public/jsonschema.js';
import { pictureName } from '../../public/picacts.js';
import { clipBox } from '../../public/imageregion.js';
import { previewForFileUrl } from '../../public/preview.js';
import { osWords, joinIn } from '../../public/os.js';
import { folderChanged } from '../../public/extrafolders.js';
import { pickedAt, cleanPicks } from '../../public/vaultpicks.js';
import { mcpPromptMissing } from '../../public/mcpprompts.js';
import { byDate } from '../../public/chatgroups.js';
import { ageOf } from '../../public/age.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const readPub = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/\r\n/g, '\n');

test('forkcards.js guards missing state.sessions in forkCardInner', () => {
  const src = readPub('forkcards.js');
  assert.match(src, /\(state\.sessions \|\| \[\]\)\.find/);
});

test('playerbar.js guards missing blob, detached card, zero bar width, pointercancel, and own-property acts', () => {
  const src = readPub('playerbar.js');
  const turnFn = src.slice(src.indexOf('async function turnModel'), src.indexOf("document.addEventListener('pointerdown'"));
  assert.match(turnFn, /mediaBlobs\.get\(p\)\?\.blob/);
  assert.match(turnFn, /card\.isConnected/);
  const ptrFn = src.slice(src.indexOf("document.addEventListener('pointerdown'"), src.indexOf('function mdfToggle'));
  assert.match(ptrFn, /r\.width > 0|!r\.width/);
  assert.match(ptrFn, /pointercancel/);
  const keyFn = src.slice(src.indexOf("document.addEventListener('keydown'"));
  assert.match(keyFn, /Object\.hasOwn\(acts/);
});

test('boot.js uses own-property RANK/mark lookups and flushes trailing buffer in readChecks', () => {
  const src = readPub('boot.js');
  assert.match(src, /Object\.hasOwn\(RANK/);
  assert.match(src, /Object\.hasOwn\(mark/);
  const rcFn = src.slice(src.indexOf('async function readChecks'));
  assert.match(rcFn, /dec\.decode\(\)/, 'readChecks must flush trailing decoded bytes after stream ends');
});

test('contextmeter.js guards zero context limit, indexOf(ev) >= 0, and passes target session to summarizeTurns', () => {
  const src = readPub('contextmeter.js');
  const meterFn = src.slice(src.indexOf('function renderTokenMeter'), src.indexOf('const estMemo'));
  assert.match(meterFn, /limit > 0/);
  const compactFn = src.slice(src.indexOf('async function autoCompact'));
  assert.doesNotMatch(compactFn, /s\.messages\.splice\(s\.messages\.indexOf\(ev\),\s*1\)/);
  assert.match(compactFn, /summarizeTurns\([^\n]+,\s*notes,\s*s\)/);
});

test('modelswindow.js guards unload errors, detached modal, null pull status/bar, and own-property PROVIDER_MAP', () => {
  const src = readPub('modelswindow.js');
  const unloadLine = src.slice(src.indexOf('[data-m=unload]'), src.indexOf('[data-m=delete]'));
  assert.match(unloadLine, /try\s*\{[\s\S]*catch/);
  const pullFn = src.slice(src.indexOf('async function pullModel'), src.indexOf('function settingsMoreCtx'));
  assert.match(pullFn, /if \(!status\) return/);
  assert.match(pullFn, /if \(j\.total && bar\)/);
  assert.match(src, /Object\.hasOwn\(PROVIDER_MAP/);
});

test('chatfind.js guards missing #messages container in scrollFindMatch', () => {
  const src = readPub('chatfind.js');
  const fn = src.slice(src.indexOf('function scrollFindMatch'), src.indexOf('function chatFindRun'));
  assert.match(fn, /if \(!box\) return/);
});

test('downloads.js uses own-property KIND/STEP lookups and guards missing finishedAt/active', () => {
  const src = readPub('downloads.js');
  assert.match(src, /Object\.hasOwn\(KIND/);
  assert.match(src, /Object\.hasOwn\(STEP/);
  assert.match(src, /e\.finishedAt \|\| 0\)/);
  assert.match(src, /st\?\.active\?\.length/);
});

test('toolsview.js uses own-property lookups and ranks unknown kinds/groups after known ones', () => {
  assert.equal(whyText('toString', (s) => s), 'toString');
  const srcs = toolSources({
    items: [{ name: 't1', description: 'desc', source: { kind: 'custom-kind', name: 'z' } }],
    off: [{ name: 'toString', why: 'not now' }],
    about: {},
  });
  assert.equal(srcs[0].kind, 'built-in', 'unknown source kinds must sort after built-in');
  const src = readPub('toolsview.js');
  assert.match(src, /Object\.hasOwn\(TOOL_ABOUT/);
  assert.match(src, /Object\.hasOwn\(SOURCE_NAME/);
  assert.match(src, /Object\.hasOwn\(GROUP_TITLES/);
});

test('draftbox.js copies restored arrays, validates local drafts object, and avoids stale draftSent on drop', () => {
  const src = readPub('draftbox.js');
  const restoreFn = src.slice(src.indexOf('function restoreDraft'), src.indexOf('function dropDraft'));
  assert.match(restoreFn, /\[\.\.\.\(d\?\.attachments \|\| \[\]\)\]/);
  assert.match(restoreFn, /\[\.\.\.\(d\?\.quotes \|\| \[\]\)\]/);
  const flushFn = src.slice(src.indexOf('function flushDrafts'), src.indexOf('const chatSetup'));
  assert.match(flushFn, /state\.drafts\.get\(id\) === d/);
  const loadFn = src.slice(src.indexOf('async function loadDrafts'), src.indexOf('function writeLocalDrafts'));
  assert.match(loadFn, /!Array\.isArray\(local\)/);
});

test('follow.js clears pending card timer on openAtEnd and pinTo', () => {
  const src = readPub('follow.js');
  const openFn = src.slice(src.indexOf('function openAtEnd'), src.indexOf('function pinTo'));
  assert.match(openFn, /clearTimeout\(late\)/);
  const pinFn = src.slice(src.indexOf('function pinTo'), src.indexOf('let last ='));
  assert.match(pinFn, /clearTimeout\(late\)/);
});

test('finishcards.js preserves null s.model and checks abort after PR branch lookup', () => {
  const src = readPub('finishcards.js');
  assert.doesNotMatch(src, /model: \{ \.\.\.s\.model \}/);
  const prFn = src.slice(src.indexOf('async function askAboutPr'));
  const afterFetch = prFn.slice(prFn.indexOf('/api/git/prs/branch'));
  assert.match(afterFetch, /run\.ac\.signal\.aborted/);
});

test('websearchset.js guards zero slider span, catches setPointerCapture, and disconnects ResizeObserver', () => {
  const src = readPub('websearchset.js');
  assert.match(src, /const span = r\.width - t; if \(!\(span > 0\)\)/);
  assert.match(src, /try \{ track\.setPointerCapture/);
  assert.match(src, /ro\?\.disconnect\(\)/);
});

test('projectinfo.js guards workspace switch in loadProjectDocs, missing r.project in autoProjectLog, and empty url in loadPreview', () => {
  const src = readPub('projectinfo.js');
  const docsFn = src.slice(src.indexOf('async function loadProjectDocs'), src.indexOf('const vaultBriefs'));
  assert.match(docsFn, /normWs\(s\.workspace\) !== at/);
  const logFn = src.slice(src.indexOf('async function autoProjectLog'), src.indexOf('const previewBases'));
  assert.match(logFn, /r\.created && r\.project\?\.name/);
  const prevFn = src.slice(src.indexOf('async function loadPreview'), src.indexOf('const previewOf'));
  assert.match(prevFn, /if \(r\?\.url\)/);
});

test('blockcascade/game.js ignores negative or NaN dt in tick()', () => {
  const g = newGame({ random: () => 0 });
  assert.equal(tick(g, -100), false);
  assert.equal(g.fall, 0);
  assert.equal(g.ground, 0);
  assert.equal(tick(g, NaN), false);
  assert.equal(g.fall, 0);
});

test('typewriter.js clamps negative dt and binds rafPending entries to their session', () => {
  const src = readPub('typewriter.js');
  const tickFn = src.slice(src.indexOf('function typeTick'), src.indexOf('let rafPending'));
  assert.match(tickFn, /Math\.max\(0,/);
  const schedFn = src.slice(src.indexOf('let rafPending'), src.indexOf('function updateMessageEl'));
  assert.match(schedFn, /new Map\(\)/);
  assert.match(schedFn, /state\.current\?\.id !== s\.id/);
});

test('treeui.js checks el.isConnected after async branch summary before closing or reopening modal', () => {
  const src = readPub('treeui.js');
  const sumBlock = src.slice(src.indexOf('const sum = row.querySelector'));
  assert.match(sumBlock, /el\.isConnected/);
});

test('mentions.js uses own-property check on WHO in chatText', () => {
  const r = chatText({ title: 'T', messages: [{ role: 'toString', content: 'should ignore' }, { role: 'user', content: 'hi' }] });
  assert.equal(r.total, 1);
  assert.doesNotMatch(r.text, /should ignore/);
});

test('pluginsui.js guards missing parts/plugins arrays and disables install button while installing', () => {
  const src = readPub('pluginsui.js');
  assert.match(src, /pv\.parts \|\| \{\}/);
  const yesBlock = src.slice(src.indexOf("'[data-x=yes]'"), src.indexOf('async function pluginsChanged'));
  assert.match(yesBlock, /\.disabled = true/);
  assert.match(src, /\(r\.plugins \|\| \[\]\)\.length/);
});

test('modes.js uses own-property MODES/PERMS checks, guards null s.model in toggleFast, and checks state after async openModeMenu', () => {
  const src = readPub('modes.js');
  assert.match(src, /Object\.hasOwn\(MODES/);
  assert.match(src, /Object\.hasOwn\(PERMS/);
  const fastFn = src.slice(src.indexOf('function toggleFast'), src.indexOf('function nextMode'));
  assert.doesNotMatch(fastFn, /s\.fastFrom = \{ \.\.\.s\.model \}/);
  const menuFn = src.slice(src.indexOf('async function openModeMenu'));
  assert.match(menuFn, /!anchor\?\.isConnected \|\| state\.current\?\.id !== s\.id/);
});

test('desktoppage.js guards terminal stream response, releases reader lock, flushes trailing data, and cancels timers on abort', () => {
  const src = readPub('desktoppage.js');
  const termFn = src.slice(src.indexOf('async function openTerminal'));
  assert.match(termFn, /if \(!res\.ok \|\| !res\.body\) return/);
  assert.match(termFn, /reader\?\.releaseLock\(\)/);
  assert.match(termFn, /dec\.decode\(\)/);
  assert.match(termFn, /clearTimeout\(resizeTimer\)/);
  assert.match(termFn, /!tm\.ac\.signal\.aborted && !tm\.exited/);
});

test('modelview.js resets failed THREE script promise and stops previous viewer before replacing on same path/host', () => {
  const src = readPub('modelview.js');
  const loadBlock = src.slice(src.indexOf('const loadThree'), src.indexOf('const live ='));
  assert.match(loadBlock, /s\.onload[\s\S]*three = null/);
  const openFn = src.slice(src.indexOf('export async function openModelView'), src.indexOf('export function keepModelViews'));
  assert.match(openFn, /_stop3d\?\.\(\)/);
});

test('promptrail.js clamps railActive index and guards missing list/box elements', () => {
  const src = readPub('promptrail.js');
  const activeFn = src.slice(src.indexOf('function railActive'), src.indexOf('function updateRail'));
  assert.match(activeFn, /Math\.min\(rows\.length - 1/);
  const updFn = src.slice(src.indexOf('function updateRail'), src.indexOf('function jumpToPrompt'));
  assert.match(updFn, /if \(on && list &&/);
  const jumpFn = src.slice(src.indexOf('function jumpTo('));
  assert.match(jumpFn, /if \(!box\) return/);
});

test('providercheck.js uses own-property lookup on CHECK_LABELS', () => {
  const txt = checkReportText([{ provider: 'p', model: 'm', ok: true, rows: [{ key: 'toString', ok: true, detail: 'ok' }] }]);
  assert.doesNotMatch(txt, /function toString/);
  assert.match(txt, /toString: ok/);
});

test('forks.js guards non-finite timestamps in othersNote', () => {
  const note = othersNote([{ title: 'A', since: 'not-a-number' }], { now: 100000 });
  assert.doesNotMatch(note, /NaN/);
  assert.match(note, /under a minute/);
});

test('phonetools.js uses own-property PHONE_SAYS lookup and guards missing colon in phoneRule', () => {
  const src = readPub('phonetools.js');
  assert.match(src, /Object\.hasOwn\(PHONE_SAYS/);
  const ruleFn = src.slice(src.indexOf('export function phoneRule'), src.indexOf('const OURS'));
  assert.match(ruleFn, /if \(!rest\.length\) return rule/);
});

test('quotes.js clears prior highlight/flash timers and checks Highlight constructor', () => {
  const src = readPub('quotes.js');
  const goFn = src.slice(src.indexOf('function goToQuote'), src.indexOf('function findTextRange'));
  assert.match(goFn, /clearTimeout/);
  assert.match(goFn, /typeof Highlight === 'function'/);
});

test('pcpane.js uses own-property WHY lookup, handles missing found array, and catches disconnect errors', () => {
  const src = readPub('pcpane.js');
  assert.match(src, /Object\.hasOwn\(WHY/);
  assert.match(src, /Array\.isArray\(r\?\.found\)/);
  const offBlock = src.slice(src.indexOf('off.onclick ='), src.indexOf('const find ='));
  assert.match(offBlock, /try\s*\{[\s\S]*catch/);
});

test('chatenv.js uses own-property PERMS check and checks active chat after async git-status', () => {
  const src = readPub('chatenv.js');
  const fn = src.slice(src.indexOf('async function applyEnvironmentToChat'), src.indexOf('function chatEnvironment'));
  assert.match(fn, /Object\.hasOwn\(live\.PERMS/);
  assert.match(fn, /const gs = await api\([\s\S]*if \(state\.current\?\.id === s\.id\) state\.gitStatus = gs/);
});

test('toolchoice.js uses own-property maps, guards null args, and rejects Infinity minutes', () => {
  assert.equal(heldBack(['toString', 'remember']).size, 0);
  assert.equal(realCall('sleep_timer', null, () => true), null);
  const r = realCall('schedule_task', { this_chat: true, minutes: Infinity, prompt: 'hi' }, () => true);
  assert.ok(r?.error, 'Infinity minutes must be rejected');
});

test('netretry.js handles NaN attempt in netDelay and avoids overlapping online() probes in waitForNet', () => {
  assert.ok(Number.isFinite(netDelay(NaN)));
  const src = readPub('netretry.js');
  const waitFn = src.slice(src.indexOf('export function waitForNet'), src.indexOf('export const RESUME_NOTE'));
  assert.match(waitFn, /let checking = false/);
});

test('chatbranches.js reference-counts navJumping across concurrent navStep calls and guards negative keepBranch index', () => {
  const src = readPub('chatbranches.js');
  const navFn = src.slice(src.indexOf('async function navStep'), src.indexOf('function keepBranch'));
  assert.match(navFn, /navDepth/);
  const keepFn = src.slice(src.indexOf('function keepBranch'), src.indexOf('function switchBranch'));
  assert.match(keepFn, /i < 0 \|\| i >= s\.messages\.length/);
});

test('checks.js clamps RSpec passed count and respects conclusion on completed PR checks', () => {
  const rspec = testCounts('1 example, 2 failures, 1 pending');
  assert.equal(rspec.passed, 0);
  const pr = prCheckCounts([{ state: 'completed', conclusion: 'failure' }, { state: 'completed', conclusion: 'success' }]);
  assert.deepEqual(pr, { passed: 1, failed: 1, pending: 0, total: 2 });
});

test('openlinks.js guards indexOf(ev) >= 0 before splice and propagates AbortError from screenshot fetch', () => {
  const src = readPub('openlinks.js');
  assert.doesNotMatch(src, /s\.messages\.splice\(s\.messages\.indexOf\(ev\),\s*1\)/);
  const shotLine = src.slice(src.indexOf('/api/tools/web_interact'), src.indexOf('if (sr?.meta?.browserState)'));
  assert.match(shotLine, /AbortError/);
});

test('sidebarbits.js guards non-finite timestamps in agoText', () => {
  const src = readPub('sidebarbits.js');
  const fn = src.slice(src.indexOf('function agoText'), src.indexOf('function renderPinned'));
  assert.match(fn, /Number\.isFinite/);
});

test('mods.js sequence-guards start() against worker leaks and settles pending emit promises on stop()', () => {
  const src = readPub('mods.js');
  assert.match(src, /startSeq/);
  const stopLine = src.slice(src.indexOf('const stop ='), src.indexOf('async function start'));
  assert.match(stopLine, /pending/);
});

test('sidepanel.js sequence-guards loadSkillsFor and askFilesTab across rapid chat switches', () => {
  const src = readPub('sidepanel.js');
  const skFn = src.slice(src.indexOf('async function loadSkillsFor'), src.indexOf('const shotWaits'));
  assert.match(skFn, /skillsSeq/);
  const flFn = src.slice(src.indexOf('async function askFilesTab'));
  assert.match(flFn, /filesSeq|state\.current\?\.id !== s\.id/);
});

test('pointing.js uses own-property OTHER_WORDS lookup and caches per def object', () => {
  const d1 = { name: 'computer', description: 'Coordinates are the pixels of your picture of the whole screen; a close-up has rulers in the same numbers.', parameters: { properties: { coordinate: { description: 'old' } } } };
  const d2 = { name: 'computer', description: 'Coordinates are the pixels of your picture of the whole screen; a close-up has rulers in the same numbers. EXTRA', parameters: { properties: { coordinate: { description: 'old' } } } };
  assert.equal(computerDef(d1, 'toString'), d1);
  assert.notEqual(computerDef(d1, '1000'), computerDef(d2, '1000'));
});

test('suretoggle.js closes existing open dialog before opening another', () => {
  const src = readPub('suretoggle.js');
  const askFn = src.slice(src.indexOf('export function ask'), src.indexOf('function now'));
  assert.match(askFn, /if \(open\) open\.answer\(false\)/);
});

test('trashview.js checks el.isConnected before drawing or closing modal after async trashCall', () => {
  const src = readPub('trashview.js');
  const backBlock = src.slice(src.indexOf("'[data-tr-back]'"), src.indexOf("'[data-tr-all]'"));
  assert.match(backBlock, /el\.isConnected/);
});

test('traceview.js uses own-property KIND lookup and catches circular objects in argLine', () => {
  const steps = traceSteps([{ kind: 'toString', text: 'x' }], { T: (s) => s });
  assert.equal(steps[0].title, 'Check');
  const cyc = {}; cyc.self = cyc;
  assert.doesNotThrow(() => argLine({ a: cyc }));
});

test('sleepbar.js guards missing startedAt and re-enables wake button on failure', () => {
  const src = readPub('sleepbar.js');
  assert.match(src, /t\.startedAt \|\| Date\.now\(\)/);
  const clk = src.slice(src.indexOf("el.addEventListener('click'"), src.indexOf('const timer ='));
  assert.match(clk, /b\.disabled = false/);
});

test('chatexport.js catches comedyPhone.print errors, validates window.open url, and uses own-property svgs check', () => {
  const src = readPub('chatexport.js');
  const pdfFn = src.slice(src.indexOf('async function saveAsPdf'), src.indexOf('const fileToBase64'));
  assert.match(pdfFn, /try[\s\S]*comedyPhone\.print[\s\S]*catch/);
  assert.ok(pdfFn.includes('/^(?:\\/|https?:)/i.test(r.url)'), 'saveAsPdf must validate URL scheme before window.open');
  assert.match(src, /Object\.hasOwn\(svgs/);
});

test('settingsfind.js uses own-property lookup on BEHIND', () => {
  const src = readPub('settingsfind.js');
  assert.match(src, /Object\.hasOwn\(BEHIND/);
});

test('extraresponse.js guards missing flips array in exactOf', () => {
  assert.doesNotThrow(() => exactOf({ kind: 'coin', heads: 1, tails: 0 }));
});

test('keys.js uses own-property lookups in keyCaps so prototype keys do not leak functions', () => {
  const caps = keyCaps('ctrl+toString', false, 'en');
  assert.deepEqual(caps, ['Ctrl', 'ToString']);
});

test('spendcap.js uses own-property pricing lookup and ignores non-finite usage.cost / cacheRead', () => {
  assert.equal(usageCostUsd({ provider: 'x', name: 'toString' }, { prompt: 1000, completion: 500 }, {}), 0);
  assert.equal(usageCostUsd({ provider: 'x', name: 'm' }, { prompt: 1000, completion: 0, cost: NaN }, { 'x:m': { input: 2, output: 4 } }), 0);
  const c = usageCostUsd({ provider: 'x', name: 'm' }, { prompt: 1000, cached: 500, completion: 0 }, { 'x:m': { input: 2, output: 4, cacheRead: 'bad' } });
  assert.ok(Number.isFinite(c) && c > 0);
});

test('jsonschema.js uses own-property required/properties checks and enforces oneOf exclusivity', () => {
  assert.ok(checkJson({ type: 'object', required: ['toString'] }, {}).length > 0, 'missing required "toString" must fail');
  const obj = JSON.parse('{"toString": 1}');
  assert.ok(checkJson({ type: 'object', properties: { a: { type: 'number' } }, additionalProperties: false }, obj).length > 0, 'extra "toString" must fail additionalProperties: false');
  assert.ok(checkJson({ oneOf: [{ type: 'number' }, { minimum: 0 }] }, 5).length > 0, 'oneOf matching two schemas must fail');
});

test('sliders.js disconnects ResizeObserver when slider detaches and guards CTX_STOPS index', () => {
  const src = readPub('sliders.js');
  assert.match(src, /ro\?\.disconnect\(\)/);
  assert.match(src, /CTX_STOPS\[i\] \?\? CTX_STOPS\[0\]/);
});

test('confidence.js guards empty logprobs and missing factors array', () => {
  const src = readPub('confidence.js');
  const fn = src.slice(src.indexOf('function scoreAnswer'), src.indexOf('function confBadge'));
  assert.match(fn, /!Array\.isArray\(lps\) \|\| !lps\.length/);
  assert.match(src, /\(c\.factors \|\| \[\]\)/);
});

test('elicitationui.js uses openModal onClose with settled guard and rejects non-integer strings like 12abc', () => {
  const src = readPub('elicitationui.js');
  assert.match(src, /onClose:/);
  assert.match(src, /\/\^-\?\\d\+\$\//);
});

test('modelpick.js escapes data-model-list id and guards missing hidden field', () => {
  const src = readPub('modelpick.js');
  assert.match(src, /CSS\.escape/);
  assert.match(src, /if \(!field\) return/);
});

test('picacts.js uses own-property TYPE_EXT lookup and handles mime parameters', () => {
  assert.equal(pictureName('pic', 'toString'), 'pic.png');
  assert.equal(pictureName('pic', 'image/jpeg; charset=utf-8'), 'pic.jpg');
  const src = readPub('picacts.js');
  assert.match(src, /const ctx = c\.getContext\('2d'\); if \(!ctx\)/);
});

test('trustgate.js adds workspace to trustAsked before awaiting API and clears on error', () => {
  const src = readPub('trustgate.js');
  const addIdx = src.indexOf('trustAsked.add(k)');
  const apiIdx = src.indexOf("await api(`/api/trust?");
  assert.ok(addIdx > 0 && addIdx < apiIdx, 'trustAsked.add(k) must happen before await api(/api/trust) to prevent duplicate modals');
});

test('imageregion.js rejects non-positive or non-finite image dimensions in clipBox', () => {
  assert.equal(clipBox({ x: 0, y: 0, w: 10, h: 10 }, 0, 100), null);
  assert.equal(clipBox({ x: 0, y: 0, w: 10, h: 10 }, 100, -5), null);
  assert.equal(clipBox({ x: 0, y: 0, w: 10, h: 10 }, NaN, 100), null);
});

test('phoneoffline.js guards missing #offline-note element', () => {
  const src = readPub('phoneoffline.js');
  assert.match(src, /if \(!note \|\| note\.dataset\.phone\) return note/);
});

test('preview.js preserves query/hash and rejects .. traversal in previewForFileUrl', () => {
  assert.equal(previewForFileUrl('file:///C:/proj/index.html?a=1#top', 'C:\\proj', 'http://127.0.0.1:9/t/'), 'http://127.0.0.1:9/t/index.html?a=1#top');
  assert.equal(previewForFileUrl('file:///C:/proj/sub/../../secret.txt', 'C:\\proj', 'http://127.0.0.1:9/t/'), null);
});

test('savefile.js revokes blob url in finally on phone error and queues concurrent desktop saves of same URL', () => {
  const src = readPub('savefile.js');
  assert.match(src, /try \{ return await phone\.save\(url, name\); \} finally \{ free\?\.\(\); \}/);
  assert.match(src, /shift\(\)/, 'concurrent desktop saves for the same URL must queue resolvers');
});

test('secretcard.js clears password input on modal close and guards double-resolve', () => {
  const src = readPub('secretcard.js');
  assert.match(src, /let settled = false/);
  const closeBlock = src.slice(src.indexOf('onClose:'));
  assert.match(closeBlock, /box\.value = ''|clear/);
});

test('os.js uses own-property WORDS lookup and treats devcontainer:// as posix remote in joinIn', () => {
  assert.equal(osWords('toString').name, 'Linux');
  assert.equal(joinIn('devcontainer://abc/work', 'src/app.js', 'win32'), 'devcontainer://abc/work/src/app.js');
});

test('fitrow.js guards empty row without children', () => {
  const src = readPub('fitrow.js');
  assert.match(src, /if \(!row\?\.lastElementChild\) return 0/);
});

test('extrafolders.js uses own-property lookup on kept map in folderChanged', () => {
  const s = { workspace: 'constructor', addedFolders: ['a'], envFolders: [] };
  folderChanged(s, 'other');
  assert.deepEqual(s.addedFolders, []);
});

test('vaultpicks.js uses own-property check in pickedAt and rejects backslash traversal in cleanPicks', () => {
  assert.equal(pickedAt({}, 'toString'), false);
  const c = cleanPicks({ 'a\\..\\b': true, __proto__: true, 'ok/note.md': true });
  assert.deepEqual(Object.keys(c), ['ok/note.md']);
});

test('mcpprompts.js uses own-property lookup in mcpPromptMissing', () => {
  const miss = mcpPromptMissing([{ name: 'toString', required: true }], {});
  assert.equal(miss.length, 1);
  assert.equal(miss[0].name, 'toString');
});

test('topng.js closes ImageBitmap in finally and guards null canvas context', () => {
  const src = readPub('topng.js');
  assert.match(src, /finally \{ bmp\.close\?\.\(\); \}/);
  assert.match(src, /const ctx = c\.getContext\('2d'\); if \(!ctx\)/);
});

test('chatgroups.js guards non-finite s.updated timestamps', () => {
  const groups = byDate([{ id: '1', updated: 'not-a-date' }], { now: Date.UTC(2026, 5, 1) });
  assert.doesNotMatch(groups[0].label, /Invalid Date|NaN/i);
});

test('age.js returns [0, "minute"] for non-finite timestamps instead of [NaN, "week"]', () => {
  assert.deepEqual(ageOf(NaN), [0, 'minute']);
  assert.deepEqual(ageOf('invalid'), [0, 'minute']);
});

test('quick.js sets shown language only after setLanguage succeeds', () => {
  const src = readPub('quick.js');
  const setIdx = src.indexOf('await setLanguage(want)');
  const shownIdx = src.indexOf('shown = want');
  assert.ok(setIdx > 0 && shownIdx > setIdx, 'shown = want must happen after await setLanguage(want) succeeds');
});
