// Step 9: Tree-structured sessions (public/sessiontree.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureIds,
  pathTo,
  appendMessage,
  branchFrom,
  listBranches,
  siblingsOf,
  switchTo,
  latestLeafUnder,
  summarizeBranch,
  formatBranchSummaryNote,
  getTreeStructure,
  formatTreePicker,
  fromTree,
  toTree,
  treeOf,
} from '../../public/sessiontree.js';
import { renderHelp, stripAnsi } from '../../lib/cli-ui.js';

test('backward compatibility: old linear sessions load as a single root->leaf path and migrate idempotently', () => {
  const legacy = {
    id: 'chat-legacy',
    title: 'Old linear chat',
    messages: [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
      { role: 'user', content: 'How are you?' },
      { role: 'assistant', content: 'Doing well.' },
    ],
  };

  // pathTo works even before ensureIds is called
  assert.deepEqual(pathTo(legacy).map((m) => m.content), ['Hello', 'Hi there!', 'How are you?', 'Doing well.']);

  ensureIds(legacy);
  assert.equal(legacy.messages.length, 4);
  assert.equal(legacy.messages[0].parentId, null);
  assert.equal(legacy.messages[1].parentId, legacy.messages[0].id);
  assert.equal(legacy.messages[2].parentId, legacy.messages[1].id);
  assert.equal(legacy.messages[3].parentId, legacy.messages[2].id);
  assert.equal(legacy.activeLeaf, legacy.messages[3].id);

  // Idempotent on second call
  const snapshot = JSON.stringify(legacy);
  ensureIds(legacy);
  assert.equal(JSON.stringify(legacy), snapshot);

  const branches = listBranches(legacy);
  assert.equal(branches.length, 1);
  assert.equal(branches[0].active, true);
  assert.equal(branches[0].turns, 2);
});

test('backward compatibility: legacy keepBranch() tails migrate into tree nodes with parentId', () => {
  const oldBranched = {
    id: 'chat-old-branch',
    messages: [
      { id: 'u1', role: 'user', content: 'Build a CLI', ts: 100 },
      {
        id: 'a1', role: 'assistant', content: 'Sure, Python or Node?', ts: 200,
        branch: {
          cur: 1,
          tails: [
            [
              { id: 'u2_py', role: 'user', content: 'Use Python', ts: 300 },
              { id: 'a2_py', role: 'assistant', content: 'Writing Python CLI...', ts: 400 },
            ],
            null,
          ],
        },
      },
      { id: 'u2_js', role: 'user', content: 'Use Node', ts: 500 },
      { id: 'a2_js', role: 'assistant', content: 'Writing Node CLI...', ts: 600 },
    ],
  };

  ensureIds(oldBranched);
  assert.equal(oldBranched.messages.length, 6);
  assert.equal(oldBranched.activeLeaf, 'a2_js');
  assert.equal('branch' in oldBranched.messages.find((m) => m.id === 'a1'), false);
  assert.equal(oldBranched.messages.find((m) => m.id === 'u2_py').parentId, 'a1');
  assert.equal(oldBranched.messages.find((m) => m.id === 'u2_js').parentId, 'a1');

  // Active path sees ONLY the Node branch
  assert.deepEqual(pathTo(oldBranched).map((m) => m.id), ['u1', 'a1', 'u2_js', 'a2_js']);
  // Python branch is still intact and reachable via switchTo
  const branches = listBranches(oldBranched);
  assert.equal(branches.length, 2);
  const pyBranch = branches.find((b) => b.leafId === 'a2_py');
  assert.ok(pyBranch);
  const sw = switchTo(oldBranched, pyBranch.leafId);
  assert.equal(sw.ok, true);
  assert.deepEqual(pathTo(oldBranched).map((m) => m.id), ['u1', 'a1', 'u2_py', 'a2_py']);
});

test('branchFrom creates sibling branches for edit/retry without erasing history, and only active path goes to model', () => {
  const s = { id: 'chat-tree', messages: [] };
  const u1 = appendMessage(s, { id: 'u1', role: 'user', content: 'Design database schema', ts: 100 });
  const a1 = appendMessage(s, { id: 'a1', role: 'assistant', content: 'Let us use SQLite.', ts: 200 });
  const u2 = appendMessage(s, { id: 'u2', role: 'user', content: 'Add Redis caching', ts: 300 });
  const a2 = appendMessage(s, { id: 'a2', role: 'assistant', content: 'Adding Redis layer.', ts: 400 });

  assert.equal(s.activeLeaf, a2.id);
  assert.equal(s.messages.length, 4);

  // Edit u2 -> creates sibling u2b with parentId === a1.id (old u2 & a2 NOT erased!)
  const edited = branchFrom(s, u2.id, { id: 'u2b', role: 'user', content: 'Keep it zero-dependency in-memory cache', ts: 500 });
  assert.equal(edited.parentId, a1.id);
  assert.equal(s.activeLeaf, 'u2b');
  const a2b = appendMessage(s, { id: 'a2b', role: 'assistant', content: 'Using Map-based LRU cache.', ts: 600 });

  // Retry a2b -> creates sibling a2c with parentId === u2b.id
  const retried = branchFrom(s, a2b.id, { id: 'a2c', role: 'assistant', content: 'Using bounded TTL Map cache.', ts: 700 });
  assert.equal(retried.parentId, 'u2b');
  assert.equal(s.activeLeaf, 'a2c');

  // All 7 messages preserved
  assert.equal(s.messages.length, 7);
  // Active path contains ONLY u1 -> a1 -> u2b -> a2c (never u2, a2, or a2b!)
  assert.deepEqual(pathTo(s).map((m) => m.id), ['u1', 'a1', 'u2b', 'a2c']);

  // Siblings check at both fork points
  assert.deepEqual(siblingsOf(s, 'u2b'), { parentId: 'a1', siblings: ['u2', 'u2b'], index: 1, count: 2 });
  assert.deepEqual(siblingsOf(s, 'a2c'), { parentId: 'u2b', siblings: ['a2b', 'a2c'], index: 1, count: 2 });

  // listBranches lists all 3 leaves with 1-based indexes
  const branches = listBranches(s);
  assert.equal(branches.length, 3);
  assert.deepEqual(branches.map((b) => b.leafId), ['a2', 'a2b', 'a2c']);
  assert.equal(branches[2].active, true);
  assert.equal(branches[0].active, false);

  // switchTo by 1-based branch number works
  const sw1 = switchTo(s, 1);
  assert.equal(sw1.ok, true);
  assert.equal(s.activeLeaf, 'a2');
  assert.deepEqual(pathTo(s).map((m) => m.id), ['u1', 'a1', 'u2', 'a2']);

  // latestLeafUnder jumps to newest descendant leaf
  assert.equal(latestLeafUnder(s, 'u2b'), 'a2c');

  // JSON export/import round-trip preserves tree completely
  const roundTripped = JSON.parse(JSON.stringify(s));
  ensureIds(roundTripped);
  assert.equal(roundTripped.activeLeaf, 'a2');
  assert.equal(roundTripped.messages.length, 7);
  assert.deepEqual(pathTo(roundTripped).map((m) => m.id), ['u1', 'a1', 'u2', 'a2']);
  assert.deepEqual(listBranches(roundTripped).map((b) => b.leafId), ['a2', 'a2b', 'a2c']);

  // Picker text & tree structure
  const picker = formatTreePicker(s);
  assert.match(picker, /\* 1\./);
  assert.match(picker, / 2\./);
  assert.match(picker, / 3\./);
  const tree = getTreeStructure(s);
  assert.deepEqual(tree.roots, ['u1']);
  assert.deepEqual(tree.activePathIds, ['u1', 'a1', 'u2', 'a2']);
});

test('summarizeBranch builds model input from ONLY diverged messages after LCA', () => {
  const s = { id: 'chat-sum', messages: [] };
  appendMessage(s, { id: 'u1', role: 'user', content: 'Shared root prompt', ts: 100 });
  appendMessage(s, { id: 'a1', role: 'assistant', content: 'Shared initial reply', ts: 200 });
  appendMessage(s, { id: 'u2a', role: 'user', content: 'Try approach A with worker threads', ts: 300 });
  appendMessage(s, { id: 'a2a', role: 'assistant', content: 'Found deadlock in worker_pool.js line 42.', ts: 400 });

  branchFrom(s, 'u2a', { id: 'u2b', role: 'user', content: 'Try approach B with async queue', ts: 500 });
  appendMessage(s, { id: 'a2b', role: 'assistant', content: 'Async queue looks clean.', ts: 600 });

  // Active leaf is a2b; summarize abandoned branch a2a
  const input = summarizeBranch(s, 'a2a', { targetLeafId: s.activeLeaf });
  assert.equal(input.ok, true);
  assert.equal(input.lcaId, 'a1');
  assert.equal(input.divergedCount, 2);
  assert.match(input.transcript, /worker threads/);
  assert.match(input.transcript, /worker_pool\.js line 42/);
  // Must NOT re-include shared prefix messages
  assert.doesNotMatch(input.transcript, /Shared root prompt/);
  assert.doesNotMatch(input.transcript, /Shared initial reply/);
  assert.equal(input.messages.length, 2);
  assert.equal(input.messages[0].role, 'system');
  assert.equal(input.messages[1].role, 'user');

  const note = formatBranchSummaryNote('- Deadlock in worker_pool.js:42', { branchLabel: 'Try approach A' });
  assert.match(note, /Try approach A/);
  assert.match(note, /worker_pool\.js:42/);
});

test('CLI /help lists the tree commands (/tree, /edit, /retry)', () => {
  const help = stripAnsi(renderHelp('1.0.0'));
  assert.match(help, /\/tree/);
  assert.match(help, /\/edit/);
  assert.match(help, /\/retry/);
});

// The page's view (public/app.js): the active path in s.messages, the other branches in s.treeRest.
const savedFile = (s) => { const { treeRest, ...rest } = s; return JSON.parse(JSON.stringify({ ...rest, ...toTree(s, s.messages.map((m) => ({ ...m }))) })); };

test('page view: a CLI chat with branches shows the active one and keeps the others on save', () => {
  const file = { id: 'c1', messages: [
    { id: 'u1', role: 'user', content: 'one' }, { id: 'a1', role: 'assistant', content: 'A1' },
    { id: 'u2', role: 'user', content: 'two' }, { id: 'a2', role: 'assistant', content: 'A2' },
  ] };
  ensureIds(file);
  branchFrom(file, 'a1', { id: 'u2b', role: 'user', content: 'two again' }, { asChild: true });
  file.messages.push({ id: 'a2b', role: 'assistant', content: 'A2b', parentId: 'u2b' });
  file.activeLeaf = 'a2b';
  const s = fromTree(JSON.parse(JSON.stringify(file)));
  assert.deepEqual(s.messages.map((m) => m.id), ['u1', 'a1', 'u2b', 'a2b']);
  assert.deepEqual(s.treeRest.map((m) => m.id).sort(), ['a2', 'u2']);
  s.messages.push({ id: 'u3', role: 'user', content: 'three' }); // the page adds a message without a parentId
  const saved = savedFile(s);
  assert.equal(saved.activeLeaf, 'u3');
  assert.deepEqual(pathTo(saved).map((m) => m.id), ['u1', 'a1', 'u2b', 'a2b', 'u3']);
  assert.equal(listBranches(saved).length, 2);
});

test('page view: versions kept by Edit (keepBranch tails) are branches in treeOf, and a switch shows them', () => {
  const s = { id: 'c2', messages: [{ id: 'x1', role: 'user', content: 'q' }] };
  s.messages[0].branch = { tails: [[{ id: 'x2', role: 'assistant', content: 'old answer' }], null], cur: 1 };
  s.messages.push({ id: 'x3', role: 'assistant', content: 'new answer' });
  const t = treeOf(s);
  assert.ok(s.messages[0].branch, 'treeOf works on a copy');
  const branches = listBranches(t);
  assert.equal(branches.length, 2);
  const r = switchTo(t, branches.find((b) => !b.active).leafId, { toLatestLeaf: true });
  assert.ok(r.ok);
  assert.deepEqual(r.path.map((m) => m.id), ['x1', 'x2']);
});

test('page view: a plain chat is saved exactly as before', () => {
  const s = fromTree({ id: 'c3', messages: [{ id: 'p1', role: 'user', content: 'hi' }] });
  const saved = savedFile(s);
  assert.equal(saved.activeLeaf, undefined);
  assert.equal(saved.messages[0].parentId, undefined);
  assert.equal(s.treeRest, undefined);
});
