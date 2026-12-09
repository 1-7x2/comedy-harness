// 2026-12-09, roadmap Step 6 (public/forks.js): a chat goes on by itself once when every chat its AI started has
// finished, never while something runs or the user has something waiting, and never as a started chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wakeDecision, wakeNote } from '../../public/forks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('when the parent goes on by itself', () => {
  assert.equal(wakeDecision({ done: 2 }), 'wake');
  assert.equal(wakeDecision({ done: 0 }), 'no', 'nothing finished: nothing to go on with (once per batch: the answers are used up)');
  assert.equal(wakeDecision({ done: 1, on: false }), 'no', 'the switch in Settings');
  assert.equal(wakeDecision({ done: 1, started: true }), 'no', 'a started chat never wakes anything (no chains)');
  assert.equal(wakeDecision({ done: 1, childrenRunning: 1 }), 'wait', 'one of them still runs');
  assert.equal(wakeDecision({ done: 1, parentRunning: true }), 'wait', 'its own turn runs: the answers reach it at its next step');
  assert.equal(wakeDecision({ done: 1, typing: true }), 'wait', 'the user is typing');
  assert.equal(wakeDecision({ done: 1, queued: 1 }), 'wait', 'a message the user queued goes first');
});

test('the wake-up note: every answer, go on, no new chats', () => {
  const n = wakeNote([{ title: 'Write the docs', output: 'docs.md written' }, { title: 'Fix login', output: '' }]);
  assert.match(n, /^\[Comedy Harness, not typed by the user: every chat you started has finished/);
  assert.match(n, /The chat “Write the docs” finished\. Its last answer:\ndocs\.md written/);
  assert.match(n, /“Fix login” finished\. Its last answer:\n\(no answer\)/);
  assert.match(n, /Do not start new chats now/);
});

test('the page: the switch is on by default, and a wake-up turn starts no chats', () => {
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /forkWake: true,/);
  assert.match(app, /on: state\.settings\.forkWake !== false/);
  assert.match(app, /!s\.startedBy && !lastUserMsg\(s\)\?\.wake\) names\.push\('start_session'\)/);
  assert.match(app, /if \(lastUserMsg\(s\)\?\.wake\) return \{ ok: false, output: 'Not started: this turn is the one Comedy Harness started by itself/);
  assert.match(app, /setTimeout\(\(\) => wakeParent\(parent\), 0\)/, 'a started chat finishing');
  assert.match(app, /else if \(!run\.ac\.signal\.aborted && !s\.subagent\) setTimeout\(\(\) => wakeParent\(s\), 0\)/, 'the parent\'s own turn ending');
});
