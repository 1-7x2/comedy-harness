// A website that took too long once could not be asked again in the same answer: "You called the identical command … It was not run again"
// (2026-12-30). That rule is for mistakes; a bad connection is none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { guardedRun, wasHiccup } from '../../public/turnloop.js';

const run = (answers) => { const holder = {}; let ran = 0; return { call: (tc) => guardedRun(holder, tc, async () => { const a = answers[Math.min(ran, answers.length - 1)]; ran++; return { ...a }; }), get ran() { return ran; } }; };
const PAGE = { name: 'web_fetch', args: { url: 'https://slow.example/' } };

test('after a time-out the same call runs again, twice at most, and a success counts', async () => {
  const late = { ok: false, output: 'https://slow.example/ could not be opened: it timed out.' }; const a = run([late, { ok: true, output: 'the page' }]); const first = await a.call(PAGE); assert.match(first.output, /may run again/); assert.equal((await a.call(PAGE)).output, 'the page'); assert.equal(a.ran, 2);
  const b = run([late]); for (let i = 0; i < 5; i++) await b.call(PAGE); assert.equal(b.ran, 3, 'once, and two more tries');
});
test('a mistake stays a mistake: it runs once', async () => {
  const a = run([{ ok: false, output: 'Error: HTTP 404, there is no such page.' }]); await a.call(PAGE); await a.call(PAGE); assert.equal(a.ran, 1);
  const cmd = { name: 'run_command', args: { command: 'node endless.js' } }; const b = run([{ ok: false, output: '[timed out after 120s, process stopped]' }]); await b.call(cmd); await b.call(cmd); assert.equal(b.ran, 1, 'a command that ran into its time limit'); const no = run([{ ok: false, denied: true, output: 'The user declined. timed out' }]); await no.call(PAGE); await no.call(PAGE); assert.equal(no.ran, 1, 'a no is a no');
});
test('which words are a bad connection', () => {
  for (const t of ['npm error code ETIMEDOUT', 'Error: HTTP 503', 'github: search took longer than 60 s', 'fetch failed', 'the connection was cut']) assert.ok(wasHiccup(PAGE, t), t); for (const t of ['HTTP 401', 'No such file', 'SyntaxError: Unexpected token', 'timeout must be a number', 'Port 5030 is taken']) assert.ok(!wasHiccup({ name: 'run_command' }, t), t);
});
