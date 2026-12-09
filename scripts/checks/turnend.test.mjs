// 2026-12-09, roadmap Rounds A to C (public/turnend.js): the next-step box (wrap_up and the harness's own recap), the
// heartbeat, ask_user with details, chapters, handing a job over, and file:line references.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeWrapUp, harnessRecap, recapSentences, WRAP_UP_PARAMS,
  newHeartbeat, heartbeatDue, heartbeatAfter, heartbeatAsked, HEARTBEAT_MS, HEARTBEAT_CALLS,
  askSpec, askAnswerText, askPicksFrom, ASK_USER_PARAMS,
  chapterTitle, handOffBrief, HANDED_TEXT,
  parseFileRef, findFileRefs, resolveRef,
} from '../../public/turnend.js';
import { reportFacts } from '../../public/report.js';

test('wrap_up: a recap, a question and at most two answers', () => {
  assert.deepEqual(WRAP_UP_PARAMS.required, ['recap']);
  const b = normalizeWrapUp({ recap: '  Fixed the login.\n Not checked on Safari. ', ask: 'Push it?', actions: ['Yes, push', 'Not now', 'Maybe', 'Yes, push'] });
  assert.equal(b.recap, 'Fixed the login. Not checked on Safari.');
  assert.deepEqual(b.actions, ['Yes, push', 'Not now']);
  assert.equal(b.by, 'model');
  assert.deepEqual(normalizeWrapUp({ recap: 'Done.', actions: ['Yes'] }).actions, [], 'answers need a question');
  assert.deepEqual(normalizeWrapUp({ recap: 'x', ask: 'Which?', actions: 'A | B' }).actions, ['A', 'B'], 'answers written as one string');
  assert.equal(normalizeWrapUp({}), null);
});

test('the harness recap comes from what the tools really did', () => {
  const f = reportFacts([
    { name: 'edit_file', args: { path: 'src/app.js' }, content: 'Edited', ok: true, diff: '+a\n-b' },
    { name: 'write_file', args: { path: 'src/new.js' }, content: 'Created src/new.js', ok: true },
    { name: 'run_command', args: { command: 'npm test' }, content: '# pass 3\n# fail 1\n[exit code 1]', ok: false },
  ]);
  const r = harnessRecap(f);
  assert.equal(r.by, 'harness');
  assert.equal(r.changed, 'app.js');
  assert.equal(r.added, 'new.js');
  const lines = recapSentences(r);
  assert.ok(lines.includes('Changed: app.js.'));
  assert.ok(lines.includes('Added: new.js.'));
  assert.ok(lines.some((l) => /^Tests: 3 passing, 1 failing/.test(l)), lines.join(' | '));
  // Changed and nothing run after it: said so.
  const r2 = harnessRecap(reportFacts([{ name: 'edit_file', args: { path: 'a.css' }, content: 'Edited', ok: true }]));
  assert.ok(recapSentences(r2).includes('Not checked: nothing was run after the last change.'));
  // A command that failed is named.
  const r3 = harnessRecap(reportFacts([{ name: 'run_command', args: { command: 'node build.js' }, content: 'boom\n[exit code 2]', ok: false }]));
  assert.deepEqual(recapSentences(r3), ['Commands run: 1. Failed: node build.js.']);
  // Nothing done: no box.
  assert.equal(harnessRecap(reportFacts([{ name: 'read_file', args: { path: 'a' }, content: 'x', ok: true }])), null);
  // The page passes its own translator.
  assert.deepEqual(recapSentences(r3, (s, ...a) => `T:${s}:${a.join(',')}`), ['T:Commands run: {0}. Failed: {1}.:1,node build.js']);
});

test('the heartbeat: two minutes or 15 calls without a word', () => {
  const t0 = 1_000_000;
  const hb = newHeartbeat(t0);
  assert.equal(heartbeatDue(hb, t0 + 1000), false);
  heartbeatAfter(hb, { text: '', calls: HEARTBEAT_CALLS - 1 }, t0 + 2000);
  assert.equal(heartbeatDue(hb, t0 + 3000), false);
  heartbeatAfter(hb, { text: '', calls: 1 }, t0 + 4000);
  assert.equal(heartbeatDue(hb, t0 + 5000), true, '15 calls');
  heartbeatAsked(hb, t0 + 5000);
  assert.equal(heartbeatDue(hb, t0 + 6000), false, 'asked: counts again from here');
  heartbeatAfter(hb, { text: 'Reading the tests now.', calls: 2 }, t0 + 7000);
  assert.equal(hb.calls, 0);
  assert.equal(heartbeatDue(hb, t0 + 7000 + HEARTBEAT_MS - 1), false);
  assert.equal(heartbeatDue(hb, t0 + 7000 + HEARTBEAT_MS), true, 'two minutes');
});

test('ask_user: details, a recommendation, several picks, and plain options as before', () => {
  for (const k of ['options', 'descriptions', 'previews']) assert.equal(ASK_USER_PARAMS.properties[k].items.type, 'string', 'flat strings every provider takes');
  const plain = askSpec({ question: 'Which?', options: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] });
  assert.equal(plain.rich, false);
  assert.equal(plain.options.length, 6);
  const rich = askSpec({ question: 'Which store?', options: ['SQLite (Recommended)', 'JSON files', 'Postgres', 'Redis', 'Mongo'], descriptions: ['One file, fast', 'Simple', 'A server'], previews: ['db.prepare(…)'] });
  assert.equal(rich.rich, true);
  assert.equal(rich.options.length, 4, 'four with details');
  assert.equal(rich.options[0].label, 'SQLite');
  assert.equal(rich.options[0].recommended, true);
  assert.equal(rich.options[0].preview, 'db.prepare(…)');
  assert.equal(rich.options[2].description, 'A server');
  const objs = askSpec({ question: 'Q', options: [{ label: 'Tabs', description: 'Use tabs' }, { label: 'Spaces', preview: '  x' }], recommended: '2', multi_select: true });
  assert.equal(objs.options[1].recommended, true);
  assert.equal(objs.multi, true);
  assert.equal(askAnswerText(objs, ['Spaces', 'Tabs'], 'and 2 wide'), 'Picked these: Tabs; Spaces\nAlso: and 2 wide');
  assert.equal(askAnswerText(rich, ['JSON files']), 'JSON files');
  assert.equal(askAnswerText(rich, [], 'neither'), 'neither');
  assert.deepEqual(askPicksFrom(objs, '1, 2'), ['Tabs', 'Spaces']);
  assert.equal(askPicksFrom(rich, '1 2'), null, 'one pick only');
  assert.equal(askPicksFrom(rich, 'the first one'), null);
});

test('chapters and handing a job over', () => {
  assert.equal(chapterTitle({ title: '  Verification.  ' }), 'Verification');
  const brief = handOffBrief({ parentTitle: 'Fix login', plan: 'Finish the tests in auth.test.js', todos: [{ content: 'Write fix', status: 'completed' }, { content: 'Run tests', status: 'in_progress' }, { content: 'Docs', status: 'pending' }] });
  assert.match(brief, /Handed over by the AI in the chat “Fix login”/);
  assert.match(brief, /Remaining plan:\nFinish the tests/);
  assert.match(brief, /- \(in progress\) Run tests\n- Docs$/);
  assert.doesNotMatch(brief, /Write fix/);
  assert.match(HANDED_TEXT('Login job'), /Stop working on the job here/);
});

test('file:line references', () => {
  assert.deepEqual(parseFileRef('src/app.js:42'), { path: 'src/app.js', line: 42, col: 0, end: 0, text: 'src/app.js:42' });
  assert.equal(parseFileRef('app.js:42:7').col, 7);
  assert.equal(parseFileRef('app.js:42-50').end, 50);
  assert.equal(parseFileRef('lib/a.ts#L10-L20').end, 20);
  assert.equal(parseFileRef('C:\\x\\y.js:3').path, 'C:\\x\\y.js');
  assert.equal(parseFileRef('127.0.0.1:8080'), null, 'an address, not a file');
  assert.equal(parseFileRef('localhost:3000'), null);
  assert.equal(parseFileRef('app.js'), null, 'no line');
  const found = findFileRefs('See public/app.js:2790 and (cli.js:12). Not http://x.com:80/a.');
  assert.deepEqual(found.map((r) => r.text), ['public/app.js:2790', 'cli.js:12']);
  assert.equal(resolveRef('src/a.js', 'C:\\Proj\\App'), 'C:\\Proj\\App\\src\\a.js');
  assert.equal(resolveRef('./src/a.js', '/home/me/app'), '/home/me/app/src/a.js');
  assert.equal(resolveRef('/etc/hosts.txt', '/home/me/app'), '/etc/hosts.txt');
  assert.equal(resolveRef('../secret.js', 'C:\\Proj'), '', 'never outside the folder by ..');
  assert.equal(resolveRef('a.js', ''), '', 'no folder: only full paths');
});
