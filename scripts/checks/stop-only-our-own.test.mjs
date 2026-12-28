// Windows gives the number of a program that has ended to a new one, soon when many are started. Stopping "number X" then ends
// somebody else's program: Stop, or closing the app, could do that when a command's shell was gone already. On GitHub's Windows a
// check vanished after 0.15 seconds without a word (2026-12-28).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { hasEnded } from '../../lib/cmdoutput.js';
import { createTasks } from '../../lib/tasks.js';

const kids = []; after(() => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { /* gone */ } } });
const program = async () => { const p = spawn(process.execPath, ['-e', "console.log('up'); setInterval(() => {}, 1000)"], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); kids.push(p); await new Promise((r) => { p.stdout.once('data', r); }); return p; };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); }); const runs = (p) => p.exitCode === null && p.signalCode === null;
const { killProcessTree } = createTasks({ getSettings: () => ({}), sleeper: {} });

test('a program that has ended is not stopped by its number: somebody else may have it now', { timeout: 60000 }, async () => {
  for (const [how, ended] of [[{}, { exitCode: 0 }], [{ wait: true }, { exitCode: 1 }], [{ wait: true }, { exitCode: null, signalCode: 'SIGTERM' }]]) {
    const other = await program(); const gone = { pid: other.pid, signalCode: null, startedAt: Date.now() - 120000, kill() {}, ...ended };
    killProcessTree(gone, how); await pause(1500); assert.ok(runs(other), `somebody else’s program goes on: ${JSON.stringify({ how, ended })}`);
  }
});

test('one that still runs is stopped as before, also beside one that has ended', { timeout: 60000 }, async () => {
  const [mine, other] = await Promise.all([program(), program()]); mine.startedAt = Date.now() - 120000;
  killProcessTree([mine, { pid: other.pid, exitCode: 0, signalCode: null, startedAt: mine.startedAt, kill() {} }], { wait: true });
  for (const end = Date.now() + 10000; runs(mine) && Date.now() < end;) await pause(50); assert.ok(!runs(mine), 'mine is stopped'); await pause(500); assert.ok(runs(other), 'the other one goes on');
});

test('what a shell left behind is looked for only among what began while the shell was there', { skip: process.platform !== 'win32' && 'elsewhere the whole group gets the signal', timeout: 60000 }, async () => {
  // This check itself is the parent of the program: a shell with the same number ended before the program began.
  const other = await program(); const now = Date.now();
  killProcessTree({ pid: process.pid, exitCode: 0, signalCode: null, startedAt: now - 20000, endedAt: now - 10000, kill() {} }, { wait: true }); await pause(300); assert.ok(runs(other), 'it began after the shell had ended');
});

test('ended: with a code or by a signal, and not before', () => {
  assert.deepEqual([{ exitCode: 0 }, { exitCode: 1, signalCode: null }, { exitCode: null, signalCode: 'SIGKILL' }, { exitCode: null, signalCode: null }, {}, null].map(hasEnded), [true, true, true, false, false, false]);
});
