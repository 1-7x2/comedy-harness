// Code an AI writes got a big file the way the AI reads it: the first 300 lines, with numbers. So it counted 100 rows for Berlin where there are
// 20,000, and nothing said that it was wrong (2026-12-30). Now it gets the file itself, or an error.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { plainLines } from '../../lib/readlines.js';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { startServer } from './fixtures/app-server.mjs';

const app = await startServer('code-all', { settings: { codeMode: true } }); const { srv, ws, file } = app; after(async () => { await app.stop(); setTimeout(() => process.exit(), 500).unref(); });
const run = async (code, more = {}) => { const r = await srv.tools.run_code({ code, ...more }, ws, app.ctx({ preset: 'all' })); return app.text(r); };

test('a big table, a big JSON file and one long line arrive whole, without line numbers', async () => {
  file('people.csv', `name,city\n${Array.from({ length: 60000 }, (_, i) => `Person ${i},${i % 3 ? 'Paris' : 'Berlin'}`).join('\n')}\n`); file('data.json', JSON.stringify({ rows: Array.from({ length: 30000 }, (_, i) => ({ i, text: 'x'.repeat(20) })) })); file('long.txt', `start ${'y'.repeat(150000)} end`);
  assert.match(await run("const t = await tools.read_file({ path: 'people.csv' });\nconst rows = t.trim().split('\\n').slice(1).map((l) => l.split(','));\nreturn [rows.length, rows.filter((r) => r[1] === 'Berlin').length, rows[0][0]].join(' ');"), /60000 20000 Person 0/);
  assert.match(await run("const d = JSON.parse(await tools.read_file({ path: 'data.json' }));\nreturn d.rows.length + ' ' + d.rows.at(-1).i;"), /30000 29999/); assert.match(await run("const t = await tools.read_file({ path: 'long.txt' });\nreturn t.length + t.slice(-4);"), /150010 end/);
  assert.match(await run("return (await tools.read_file({ path: 'people.csv', offset: 2, limit: 2 }));"), /=> Person 0,Berlin\nPerson 1,Paris\n/); assert.equal(plainLines('a\nb\nc', { offset: 2 }), 'b\nc'); assert.equal(plainLines('a\nb\nc'), 'a\nb\nc');
});
test('a search with many hits, and a table in Excel', async () => {
  file('hits.txt', Array.from({ length: 900 }, (_, i) => `hit number ${i} ${'z'.repeat(60)}`).join('\n')); assert.doesNotMatch(await run("const t = await tools.search_files({ pattern: 'hit number', path: 'hits.txt', limit: 900 });\nreturn t.includes('characters not shown') + ' ' + t.split('\\n').filter((l) => /hit number/.test(l)).length;"), /true/);
  fs.writeFileSync(path.join(ws, 'big.xlsx'), buildXlsx({ sheets: [{ name: 'A', columns: [{ name: 'n', type: 'number' }, { name: 'city' }], rows: Array.from({ length: 5000 }, (_, i) => [i, i % 2 ? 'Rome' : 'Oslo']) }] }).buffer); assert.match(await run("const t = await tools.read_file({ path: 'big.xlsx' });\nreturn t.split('\\n').filter((l) => /Oslo/.test(l)).length;"), /=> 2500/);
});
test('what the folder’s rules say goes to the AI, not into the file’s text', async () => {
  file('sub/CLAUDE.md', 'In this folder every number is written in red.'); file('sub/a.json', '{"n": 7}'); const out = await run("return JSON.parse(await tools.read_file({ path: 'sub/a.json' })).n;"); assert.match(out, /=> 7/); assert.doesNotMatch(out, /Error/);
});
test('an AI that reads the file itself still gets it in parts, with numbers', async () => {
  const t = app.text(await srv.tools.read_file({ path: 'people.csv' }, ws, app.ctx())); assert.match(t, /^\s*\(.*a big file, so this is lines 1-300/); assert.match(t, /\n\s+2 {2}Person 0,Berlin/);
});
test('a variable that a function changes is the same one in the next run', async () => {
  const at = app.ctx({ preset: 'all' }); const go = async (code) => /=> ([\s\S]*?)\n\(\d+ tool calls?\)/.exec(app.text(await srv.tools.run_code({ code }, ws, at)))?.[1] ?? 'no value';
  await go('let count = 0; function inc() { count++; } const list = []; const add = (x) => { list.push(x); return list.length; }; let { a, b: [c] } = { a: 1, b: [2] }; class Box { n = 5; }'); assert.equal(await go('inc(); inc(); count'), '2'); assert.equal(await go('count = 10; inc(); count'), '11'); assert.equal(await go('add("x"); add("y"); list.join("-")'), 'x-y'); assert.equal(await go('a + c + new Box().n'), '8');
  assert.equal(await go('let count = 100; inc(); count'), '100', 'a new one of that name is a new variable'); assert.equal(await go('count + 1'), '101'); const fails = (code, why) => assert.rejects(async () => srv.tools.run_code({ code }, ws, at), why); await fails('let broken = 1; count = 7; nope();', /nope is not defined/); assert.equal(await go('typeof broken + count'), 'undefined100', 'a run that failed changed nothing');
  await go('const early = 1; if (early) return "out"; const later = 2;'); assert.equal(await go('typeof later + early'), 'undefined1'); await fails('early = 5;', /constant variable/); assert.equal(await go('const early = 3; early * 2'), '6');
});
