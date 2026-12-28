// The same chat open in the app and in a terminal, or in two windows (2026-12-28): each saves it whole, and what the other one had
// written was gone. Now a save keeps it, as another version beside its own, and the page takes in what is new when you come back.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer } from './fixtures/app-server.mjs';
import { pathTo } from '../../public/sessiontree.js';

const app = await startServer('two-in-one'); after(() => app.stop()); const { srv } = app;
const m = (id, role, content, ts, more = {}) => ({ id, role, content, ts, ...more }); const base = [m('a1', 'user', 'Hello', 100), m('a2', 'assistant', 'Hi', 110)];
const put = (s, was) => srv.callApi('PUT', `/api/sessions/${s.id}${was ? `?base=${was}` : ''}`, s); const get = (id) => srv.callApi('GET', `/api/sessions/${id}`); const ids = (s) => s.messages.map((x) => x.id).sort();

test('what the terminal wrote stays when the app saves its own copy, and the other way round', async () => {
  await put({ id: 'c1', title: 'One', created: 100, updated: 200, messages: structuredClone(base) });
  // the terminal goes on with it
  const t = await srv.readSession('c1'); t.messages.push(m('t1', 'user', 'From the terminal', 300), m('t2', 'assistant', 'Answer there', 310)); t.updated = 320; await srv.writeSession(t, { base: 200 });
  // the app never saw that, and saves its own copy
  const r = await put({ id: 'c1', title: 'One', created: 100, updated: 400, messages: [...structuredClone(base), m('p1', 'user', 'From the app', 390)] }, 200); assert.equal(r.added, 2);
  let s = await get('c1'); assert.deepEqual(ids(s), ['a1', 'a2', 'p1', 't1', 't2']); assert.deepEqual(pathTo(s).map((x) => x.id), ['a1', 'a2', 'p1'], 'the one who saved sees its own version'); assert.deepEqual(pathTo(s, 't2').map((x) => x.id), ['a1', 'a2', 't1', 't2'], 'and the other one is beside it, whole');
  // the terminal again, with what it knows
  t.messages.push(m('t3', 'user', 'More', 500)); t.updated = 510; assert.equal(await srv.writeSession(t, { base: 320 }), 1); s = await get('c1'); assert.deepEqual(ids(s), ['a1', 'a2', 'p1', 't1', 't2', 't3']); assert.ok(t.messages.some((x) => x.id === 'p1'), 'and it knows it from now on');
});

test('what was deleted here stays deleted, and one writer alone is never touched', async () => {
  await put({ id: 'c2', title: 'Two', created: 1, updated: 200, messages: [...structuredClone(base), m('x', 'user', 'away with it', 150)] }); assert.equal((await put({ id: 'c2', title: 'Two', created: 1, updated: 250, messages: structuredClone(base) }, 200)).added, undefined); assert.deepEqual(ids(await get('c2')), ['a1', 'a2']);
  const t = await srv.readSession('c2'); t.updated = 300; t.messages.push(m('n', 'user', 'new there', 290)); await srv.writeSession(t); await put({ id: 'c2', title: 'Two', created: 1, updated: 400, messages: [m('a1', 'user', 'Hello', 100)] }, 250); assert.deepEqual(ids(await get('c2')), ['a1', 'n'], 'deleted: a2; new there: n');
  await Promise.all([1, 2, 3, 4, 5].map((i) => put({ id: 'c3', title: 'Three', created: 1, updated: i, messages: [m(`z${i}`, 'user', String(i), i)] }, i - 1 || undefined))); assert.equal((await get('c3')).updated, 5, 'one after the other');
});

test('the page takes in what is new, also of a chat with versions, and keeps its own when it has something unsaved', async () => {
  const src = fs.readFileSync(new URL('../../public/chatkeeping.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/^import .*$/gm, '').replace('export function', 'function').replace('const T', 'const T_');
  const { fromTree, toTree, syncedAt } = await import('../../public/sessiontree.js'); const files = new Map(); const state = { sessions: [], loaded: new Map(), running: new Map() }; const running = new Set(); const pendingSave = new Map();
  const doc = { addEventListener() {}, hidden: false }; const api = async (p, o) => { const id = /sessions\/([^?]+)/.exec(p)[1]; if (!o) return structuredClone(files.get(id)); files.set(id, JSON.parse(o.body)); return {}; };
  const make = new Function('toTree', 'fromTree', 'syncedAt', 'T', 'runtimeDetach', 'rememberChat', 'trashCall', 'addEventListener', 'document', 'window', `${src}\nreturn createChatKeeping;`)(toTree, fromTree, syncedAt, (x) => x, () => {}, () => {}, () => {}, () => {}, doc, {});
  const k = make({ api, isRunning: (id) => running.has(id), pendingSave, saveTimers: new Map(), state, toast() {}, renderHeader() {}, renderSidebar() {}, keepDraft() {}, flushDrafts: async () => {} });
  const file = { id: 'p', updated: 200, messages: structuredClone(base) }; files.set('p', file); const s = fromTree(structuredClone(file)); state.sessions = [{ id: 'p', updated: 200 }]; assert.equal(await k.lookAgain(s), false);
  files.set('p', { id: 'p', updated: 300, activeLeaf: 't1', messages: [m('a1', 'user', 'Hello', 100, { parentId: null }), m('a2', 'assistant', 'Hi', 110, { parentId: 'a1' }), m('old', 'assistant', 'Another try', 120, { parentId: 'a1' }), m('t1', 'user', 'There', 290, { parentId: 'a2' })] }); state.sessions[0].updated = 300;
  assert.equal(await k.lookAgain(s), true); assert.deepEqual(s.messages.map((x) => x.id), ['a1', 'a2', 't1'], 'the version that is shown, not all of them in a row'); assert.deepEqual(s.treeRest.map((x) => x.id), ['old']);
  files.get('p').updated = 400; state.sessions[0].updated = 400; running.add('p'); assert.equal(await k.lookAgain(s), false, 'not while a reply is written here'); running.clear(); s.updated = 390; assert.equal(await k.lookAgain(s), false, 'not with something unsaved');
});
