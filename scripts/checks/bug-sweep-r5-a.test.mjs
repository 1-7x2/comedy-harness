// Bug sweep Round 5 (CI follow-up + Batch A): regression checks.
// Run: node --test scripts/checks/bug-sweep-r5-a.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTaskStore } from '../../lib/taskstore.js';
import { createTasks } from '../../lib/tasks.js';
import { noteCard } from '../../public/notes.js';
import { drawOp } from '../../public/annotate.js';
import { reactStreamView } from '../../public/react.js';
import { memorySystem, memoryOn, noteKind, projectAction, noteFromMemory, formatNote } from '../../public/memorykinds.js';
import { normLang, langInfo, aiLanguageLine, setLanguage, lang } from '../../public/i18n.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const readPub = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/\r\n/g, '\n');

test('app.js runTurn calls updateComposer immediately when marking chat running before awaiting runtimeBegin', () => {
  const src = readPub('app.js');
  const start = src.indexOf('async function runTurn(s, opts = {})');
  assert.ok(start > 0, 'runTurn not found');
  const beginIdx = src.indexOf('await runtimeBegin(', start);
  const runningIdx = src.indexOf('state.running.set(s.id, run);', start);
  assert.ok(runningIdx > start && beginIdx > runningIdx, 'expected state.running.set before await runtimeBegin');
  const between = src.slice(runningIdx, beginIdx);
  assert.match(between, /\bupdateComposer\(\)/, 'updateComposer() must run synchronously after state.running.set(s.id, run) and before await runtimeBegin()');
});

test('modelsources.js validates http(s) device URL, guards disconnected modals, and catches mutation errors', () => {
  const src = readPub('modelsources.js');
  const devIdx = src.indexOf("run.flow === 'device'");
  assert.ok(devIdx > 0);
  const devLine = src.slice(devIdx, src.indexOf('\n', devIdx));
  assert.match(devLine, /\^https\?:\\\/\\\/|safeHref|safeUrl/, 'device OAuth verification URL must validate http(s) before rendering <a href>');

  const prStart = src.indexOf("el.querySelector('#pr-refresh').onclick");
  const prRefresh = src.slice(prStart, src.indexOf("el.querySelector('[data-x=save]').onclick", prStart));
  assert.match(prRefresh, /isConnected/, 'pr-refresh must not force-reopen Prices modal after user closed it');

  const checkBlock = src.slice(src.indexOf('const check = async (these)'), src.indexOf('const run = el.querySelector'));
  assert.match(checkBlock, /isConnected/, 'provider check loop must stop if modal is closed');
  assert.match(checkBlock, /finally\s*\{/, 'provider check must re-enable buttons in finally');
});

test('memorywindow.js guards save re-entry, null selected item, search race, and export errors', () => {
  const src = readPub('memorywindow.js');
  const saveFn = src.slice(src.indexOf('async function save()'), src.indexOf('async function remove(x)'));
  assert.match(saveFn, /saving|disabled/, 'save() must guard against double-submit while API is in flight');

  const removeFn = src.slice(src.indexOf('async function remove(x)'), src.indexOf('// ---- the More menu'));
  assert.match(removeFn, /if \(!x\) return;/, 'remove(x) must guard null/undefined item');

  const exportFn = src.slice(src.indexOf('async function exportNow()'), src.indexOf('async function importNow('));
  assert.match(exportFn, /try\s*\{[\s\S]*catch/, 'exportNow() must catch API errors');

  const searchLine = src.slice(src.indexOf("$('#mw-search', el).oninput"), src.indexOf("$('#mw-tell', el).onkeydown"));
  assert.match(searchLine, /searchSeq|seq|turn/, 'async search input must sequence-guard loadNote/drawRight');
});

test('projectpanel.js sequence-guards panel refreshes, catches putSettings errors, and guards changesModal async races', () => {
  const src = readPub('projectpanel.js');
  const renderFn = src.slice(src.indexOf('export async function renderProjectPanel'), src.indexOf('async function loadEditors'));
  assert.match(renderFn, /seq/, 'renderProjectPanel must sequence-guard cache writes and draws');

  const chooseFn = src.slice(src.indexOf('function chooseMenu'), src.indexOf('function popAtPoint'));
  assert.match(chooseFn, /\.catch\(/, 'chooseMenu putSettings must catch errors');

  const changesFn = src.slice(src.indexOf('async function changesModal'), src.indexOf('async function diffHtml'));
  assert.match(changesFn, /isConnected/, 'changesModal async handlers must check el.isConnected');
  assert.match(changesFn, /seq/, 'changesModal side-by-side toggle must sequence-guard async diffHtml');
});

test('chessview.js guards NaN/zero-width review graph clicks and cleans up drag on pointercancel', () => {
  const src = readPub('chessview.js');
  const reviewGoFn = src.slice(src.indexOf('function reviewGo('), src.indexOf('function reviewPlay('));
  assert.match(reviewGoFn, /Number\.isFinite/, 'reviewGo must ignore non-finite move indices');

  const gStart = src.indexOf("if (what === 'graph')");
  const graphLine = src.slice(gStart, src.indexOf("if (what === 'play')", gStart));
  assert.match(graphLine, /r\.width/, 'graph click must guard zero-width bounding box');

  const setupFn = src.slice(src.indexOf('export function setupChess'), src.indexOf('export function wakeChess'));
  assert.match(setupFn, /pointercancel/, 'setupChess must clean up piece drag ghost on pointercancel');
});

test('notes.js noteCard handles empty folders array and prototype action names safely', () => {
  const emptyFolders = noteCard({ kind: 'note-folders', vaultName: 'Vault', total: 0, folders: [] });
  assert.doesNotMatch(emptyFolders, /-1 folders/, 'empty folders list must not render -1 folders');

  const protoAction = noteCard({ kind: 'note', action: 'toString', title: 'T', vaultName: 'V', path: '/v/T.md' });
  assert.match(protoAction, /Saved/, 'prototype action name must fall back to Saved');
  assert.doesNotMatch(protoAction, /function toString/, 'prototype method must not leak into noteCard');
});

test('annotate.js inkOn handles 3-digit light hex (#fff) and openImageViewer guards concurrent loads', () => {
  const fills = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, arc() {}, fill() {},
    measureText: () => ({ actualBoundingBoxDescent: 10, actualBoundingBoxAscent: 70, actualBoundingBoxRight: 40, actualBoundingBoxLeft: 0 }),
    fillText() { fills.push(this.fillStyle); },
    set fillStyle(v) { this._fs = v; },
    get fillStyle() { return this._fs; },
  };
  drawOp(ctx, { t: 'step', c: '#fff', n: 1, p: [50, 50], r: 12 });
  assert.equal(fills[0], '#111', 'step number on #fff circle must use dark #111 ink, not white #fff');

  const src = readPub('annotate.js');
  const openFn = src.slice(src.indexOf('export async function openImageViewer'), src.indexOf('const many = '));
  assert.match(openFn, /seq !== turning|mine !== turning/, 'openImageViewer must abort stale async image load if another viewer opened or closed');
});

test('react.js reactStreamView fallback unescape handles escaped backslash before n (\\\\n)', () => {
  // Invalid escape \\q forces JSON.parse to throw and exercises the fallback unescape path.
  const view = reactStreamView('{"thought": "path C:\\\\new\\q');
  assert.equal(view.thought, 'path C:\\new\\q', '\\\\n must unescape to literal backslash + n, not backslash + newline');
});

test('memorykinds.js blocks prototype keys and handles out-of-range timestamps in formatNote', () => {
  assert.equal(memorySystem('constructor'), null);
  assert.equal(memorySystem('toString'), null);
  assert.equal(memoryOn({}, 'toString'), false);
  assert.equal(noteKind('constructor'), 'decision');
  assert.equal(projectAction({ action: 'toString' }), 'list');
  assert.equal(noteFromMemory({ category: 'constructor', text: 'test note' }).kind, 'decision');

  const md = formatNote({ name: 'bad-ts', description: 'desc', kind: 'decision', text: 'body', created: 1e20, updated: 1e20 });
  assert.match(md, /created: \d{4}-\d{2}-\d{2}T/, 'out-of-range timestamp must not throw RangeError in formatNote');
});

test('phone.js fitHint guards null 2d canvas context', () => {
  const src = readPub('phone.js');
  const fn = src.slice(src.indexOf('export function fitHint'), src.indexOf('export function setUpPhone'));
  assert.match(fn, /!ruler\b/, 'fitHint must return early if canvas 2d context is unavailable');
});

test('everythingwindow.js guards vault search race, detached folder picker, and missing problems array', () => {
  const src = readPub('everythingwindow.js');
  const treeFn = src.slice(src.indexOf('function drawTree'), src.indexOf('// ---------------------------------------------------------------- Export All'));
  assert.doesNotMatch(treeFn, /let turn = 0; q\.oninput/, 'vault filter turn counter must not reset on every drawTree redraw');

  const runningFn = src.slice(src.indexOf('async function running(job)'), src.indexOf('return { openExportAll'));
  assert.match(runningFn, /r\.problems \|\| \[\]/, 'running() must guard missing r.problems');

  const chooseFn = src.slice(src.indexOf('function choose(info, drop)'), src.indexOf('async function running(job)'));
  assert.match(chooseFn, /isConnected/, 'choose folder picker callback must check el.isConnected');
});

test('i18n.js blocks prototype keys in lang helpers and guards setLanguage race & pack base cycles', async () => {
  assert.equal(normLang('toString'), 'toString');
  assert.equal(langInfo('constructor').code, 'en');
  assert.equal(aiLanguageLine('constructor'), '');
  assert.equal(aiLanguageLine('toString'), '');

  const src = readPub('i18n.js');
  const fetchFn = src.slice(src.indexOf('async function fetchPack'), src.indexOf('export async function availablePacks'));
  assert.match(fetchFn, /seen/, 'fetchPack must guard against cyclic pack.base references');
  const setFn = src.slice(src.indexOf('export async function setLanguage'), src.indexOf('function applyRoot'));
  assert.match(setFn, /seq|turn/, 'setLanguage must guard against stale async pack fetches overwriting a newer choice');
  assert.equal(lang(), 'en');
  assert.equal(await setLanguage('en'), 'en');
});

test('notesflow.js guards indexOf >= 0 before splicing ev out of s.messages', () => {
  const src = readPub('notesflow.js');
  assert.doesNotMatch(src, /s\.messages\.splice\(s\.messages\.indexOf\(ev\),\s*1\)/, 'must check indexOf(ev) >= 0 so -1 does not delete the last message in the chat');
});

test('app.js Settings tab switching guards stale/re-entrant clicks and null tab controls in saveSettingsFrom', () => {
  const src = readPub('app.js');
  const openIdx = src.indexOf('el.dataset.settingsTab = tab;');
  assert.ok(openIdx > 0, 'openSettings must tag el.dataset.settingsTab');
  const saveFn = src.slice(src.indexOf('async function saveSettingsFrom('), src.indexOf('function openTransfer('));
  assert.match(saveFn, /settingsTab !== tab/, 'saveSettingsFrom must skip if modal already switched tabs');
  assert.match(saveFn, /tab === 'general' && \(!v\('s-midjob'\)/, 'saveSettingsFrom general tab must guard missing controls');
  assert.match(saveFn, /tab === 'models' && v\('s-ollama'\)/, 'saveSettingsFrom models tab must guard missing controls');
});

test('tasks clear right after stop deletes stale running log file instead of reviving a phantom running task', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-task-clear-race-'));
  const store = createTaskStore({ dir });
  try {
    const tasks = createTasks({
      ciLineAfter: async () => '',
      clip: (s) => s,
      getPORT: () => 0,
      getSettings: () => ({}),
      insideDir: () => true,
      noteSuiteRun: async () => {},
      osSandboxed: async (cmd, args) => ({ cmd, args }),
      policyFor: () => ({}),
      resolveIn: (ws, p) => path.resolve(ws, p || '.'),
      sandboxEnv: () => ({}),
      sandboxNetProxies: {},
      shouldUseNetProxy: () => false,
      sleeper: { recordTask() {} },
      startSandboxed: (c) => c,
      store,
    });
    const fakeChild = Object.assign(new EventEmitter(), { pid: null, exitCode: null, stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
    const entry = tasks.adoptTask(fakeChild, 'node hold.mjs', dir, 'race-chat', 'holding\n', undefined, { title: 'Keep going' });
    await store.settled(); // disk now has status: "running"
    // Queue a running save, then immediately stop + clear (v.cleared=true cancels the queued "killed" save before disk updates).
    store.save(entry);
    tasks.stopTask(entry);
    await tasks.runManageTask({ action: 'clear' }, dir, 'race-chat');
    assert.deepEqual(await tasks.tasksOf('race-chat'), [], 'cleared stopped task must not reappear from stale running log on disk');
  } finally {
    store.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
