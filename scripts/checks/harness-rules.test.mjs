// Checks for the end-of-job report (public/report.js), the "doesn't know -> look it up" guardrails
// (public/lookup.js), Big Brain (public/plugins/bigbrain.js) and the auto-compact countdown (public/context.js).
// Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasReport, reportFacts, reportText, missingFromReport } from '../../public/report.js';
import { knowledgeGap, resultsMention } from '../../public/lookup.js';
import { exactFacts, brainFix, brainNote, weakModel, thinkingAid } from '../../public/plugins/bigbrain.js';
import { readMessage, fixReply } from '../../public/plugins/index.js';
import { untilCompact, countdownText, requestNeed, COMPACT_AT } from '../../public/context.js';

// ---- report
test('a reply with report headings counts as a report, a plain summary does not', () => {
  assert.equal(hasReport('Done.\n\n**Changed**: `main.js` (fixed the total)\n**Verified**: ran `node main.js`, it prints Total: $11.19'), true);
  assert.equal(hasReport('## Report\n- fixed main.js\n- ran it'), true);
  assert.equal(hasReport('Diubah: main.js\nDicek: node main.js jalan'), true);
  assert.equal(hasReport('I fixed the bug in main.js and ran it. Total: $11.19.'), false);
  assert.equal(hasReport('*Not finished: the last run failed.*'), false);
});
test('the tool log becomes a report: changed with counts, added, ran with exit codes', () => {
  const calls = [
    { name: 'read_file', args: { path: 'main.js' }, content: '1: x', ok: true },
    { name: 'edit_file', args: { path: 'main.js' }, content: 'Edited main.js', ok: true, diff: '@@ -1,2 +1,2 @@\n-a\n+b\n+c' },
    { name: 'write_file', args: { path: 'test.js' }, content: 'Created test.js (3 lines)', ok: true },
    { name: 'edit_file', args: { path: 'test.js' }, content: 'Edited test.js', ok: true },
    { name: 'edit_file', args: { path: 'ghost.js' }, content: 'Error: not found', ok: false },
    { name: 'run_command', args: { command: 'node test.js' }, content: 'ok\n[exit code 0]', ok: true },
    { name: 'run_command', args: { command: 'npm test' }, content: 'FAIL\n[exit code 1]', ok: true },
  ];
  const f = reportFacts(calls);
  assert.deepEqual([...f.changed.keys()], ['main.js']); // test.js was made this turn: added, not changed; ghost.js failed
  assert.deepEqual(f.changed.get('main.js'), { add: 2, del: 1 });
  assert.deepEqual([...f.added.keys()], ['test.js']);
  const text = reportText(f);
  assert.match(text, /Changed: `main\.js` \(\+2 −1\)/);
  assert.match(text, /Added: `test\.js`/);
  assert.match(text, /`node test\.js` \(worked, exit 0\)/);
  assert.match(text, /`npm test` \(failed, exit 1\)/);
  assert.equal(reportText(reportFacts([{ name: 'read_file', args: { path: 'a' }, content: 'x', ok: true }])), ''); // looking only: no report
});
test('changes never run say so; a report that leaves out a file gets it named', () => {
  const f = reportFacts([{ name: 'edit_file', args: { path: 'src/app.js' }, content: 'Edited', ok: true }]);
  assert.match(reportText(f), /Verified: nothing was run after these changes/);
  assert.deepEqual(missingFromReport('**Changed**: README.md\n**Verified**: nothing', f), ['src/app.js']);
  assert.deepEqual(missingFromReport('**Changed**: app.js (new total)\n**Verified**: ran it', f), []);
});

// ---- lookup guardrails
const ASK = 'Oh ok, but can you download stuff Github and connect the MCP yourself through link though?';
test('the two replies from the MCP screenshot are caught, with the term the user wrote', () => {
  const a = knowledgeGap('"MCP" is not a tool or a defined concept within my current operational scope.', ASK);
  const b = knowledgeGap('If you can provide more context on what "MCP" is (e.g., "It\'s a specific server"), I can proceed.', ASK);
  assert.equal(a?.term, 'MCP');
  assert.equal(b?.term, 'MCP');
  assert.match(a.query, /^MCP\b/);
});
test('no lookup for the user\'s own things, files, intent questions, confident answers or terms the model made up', () => {
  assert.equal(knowledgeGap("I don't know your name yet.", 'what is my name?'), null);
  assert.equal(knowledgeGap("I don't know what is in the config file without reading the file.", 'what does config.json do?'), null);
  assert.equal(knowledgeGap('Could you clarify which file you want me to change?', 'fix the bug'), null);
  assert.equal(knowledgeGap('MCP stands for Model Context Protocol.', 'what is MCP'), null);
  assert.equal(knowledgeGap("I'm not familiar with the Zorblax protocol.", 'how do I sync my phone?'), null);
});
test('Indonesian give-ups are caught too', () => {
  assert.equal(knowledgeGap('Maaf, saya tidak tahu apa itu Bun runtime.', 'apa itu Bun runtime?')?.term, 'Bun runtime');
});
test('results only count when they mention the term', () => {
  const r = [{ title: 'Master Control Program', snippet: 'Tron villain' }, { title: 'Model Context Protocol (MCP)', snippet: 'open standard' }];
  assert.equal(resultsMention(r, 'MCP').length, 1);
  assert.equal(resultsMention([{ title: 'Cats', snippet: 'meow' }], 'MCP').length, 0);
});

// ---- Big Brain
const now = new Date(2026, 10, 20);
test('exact facts small models get wrong', () => {
  const f = (q) => exactFacts(q, { now }).map((x) => x.text).join(' ');
  assert.match(f("How many r's are in strawberry?"), /"strawberry" has 3 × "r"/);
  assert.match(f('which is bigger, 9.11 or 9.9?'), /9\.9 is bigger than 9\.11/);
  assert.match(f('is 391 prime?'), /391 is not prime \(391 = 17 × 23\)/);
  assert.match(f('what day of the week was July 4, 1776?'), /1776-07-04 is a Thursday/);
  assert.match(f('how many days between March 1 and June 3, 2026?'), /is 94 days/);
  assert.match(f('how many days until December 25?'), /is 35 days/);
  assert.equal(f('how many files are in this folder?'), '');
  assert.equal(f('write a function that reverses a string'), '');
});
test('a wrong reply gets the checked fact, a right one is left alone', () => {
  assert.match(brainFix("How many r's are in strawberry?", 'There are 2 rs.', { now }), /Checked by Comedy Harness: "strawberry" has 3/);
  assert.equal(brainFix("How many r's are in strawberry?", 'There are three.', { now }), 'There are three.');
  assert.match(brainFix('is 391 prime?', 'Yes, 391 is prime.', { now }), /391 is not prime/);
  assert.equal(brainFix('is 391 prime?', 'No: 391 = 17 × 23.', { now }), 'No: 391 = 17 × 23.');
  assert.match(fixReply('which is bigger, 9.11 or 9.9?', '9.11 is bigger.'), /9\.9 is bigger than 9\.11/); // wired into the hidden plugins
});
test('shallow thinkers: small models and thinking at Off or Low', () => {
  assert.equal(weakModel({ name: 'gemma4:e4b', params: '7.5B' }), true);
  assert.equal(weakModel({ name: 'gemma4:26b', params: '25.2B' }), false);
  assert.equal(weakModel({ name: 'gpt-4o-mini' }), true);
  assert.equal(weakModel({ name: 'claude-sonnet-4' }), false);
  assert.equal(weakModel({ name: 'gpt-oss:120b', params: '116B', caps: ['thinking'] }, 'off'), true);
  assert.equal(weakModel({ name: 'gpt-oss:120b', params: '116B', caps: ['thinking'] }, 'high'), false);
});
test('thinking aids only for shallow thinkers, only on trick questions and word problems', () => {
  assert.match(thinkingAid('Sally has 3 brothers. Each brother has 2 sisters. How many sisters does Sally have?'), /logic question/);
  assert.match(thinkingAid('A shirt costs 20 dollars and is 15 percent off. How much do I pay?'), /word problem/);
  assert.equal(thinkingAid('tell me about cats'), '');
  const q = 'Sally has 3 brothers. Each brother has 2 sisters. How many sisters does Sally have?';
  assert.match(brainNote(q, { weak: true }), /Thinking aid/);
  assert.equal(brainNote(q, { weak: false }), '');
  assert.equal(readMessage(q, { seed: 't1', weak: true }).note, ''); // kept apart from the wordplay/joke note
  assert.match(readMessage(q, { seed: 't1', weak: true }).brain, /Thinking aid/);
});

// ---- a call written as the harness's own one-line signature (found live: the reviewer wrote `list_dir{path: …}`)
test('signature-style calls written as text are rescued; prose with braces is not', async () => {
  const { rescueTextCalls } = await import('../../public/toolrepair.js');
  const defs = [
    { name: 'list_dir', parameters: { type: 'object', properties: { path: { type: 'string' } } } },
    { name: 'read_file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
    { name: 'package_app', parameters: { type: 'object', properties: { name: { type: 'string' }, folder: { type: 'string' } } } },
  ];
  const a = rescueTextCalls('First, listing the files:\n`list_dir{path: "C:\\\\ws"}`', defs);
  assert.equal(a.calls[0].name, 'list_dir');
  assert.equal(a.calls[0].args.path, 'C:\\ws');
  assert.equal(a.text, 'First, listing the files:');
  assert.deepEqual(rescueTextCalls('read_file({"path": "main.js"})', defs).calls[0].args, { path: 'main.js' });
  assert.deepEqual(rescueTextCalls('package_app({name: "Shop", folder: "."})', defs).calls[0].args, { name: 'Shop', folder: '.' }); // "name" is an argument here
  assert.equal(rescueTextCalls('Use a config like {path: 1} here', defs), null);
  // Gemma's tool_code block (found live 2026-11-28: the reviewer's whole reply)
  const g = rescueTextCalls('${tool_code}\nprint(list_dir())\nprint(read_file(path="notes2.txt"))', defs);
  assert.deepEqual(g.calls.map((c) => [c.name, c.args]), [['list_dir', {}], ['read_file', { path: 'notes2.txt' }]]);
  assert.equal(g.text, '');
  assert.deepEqual(rescueTextCalls("```tool_code\nread_file('src/a.js')\n```", defs).calls[0].args, { path: 'src/a.js' });
  assert.equal(rescueTextCalls('I will call list_dir() first.\nprint(list_dir())', defs), null, 'only a reply made of calls');
  assert.equal(rescueTextCalls('print(delete_everything())', defs), null, 'only known tools');
  assert.equal(rescueTextCalls('package_app("Shop")', defs), null, 'a positional value only for a look-up');
});

// ---- the countdown
test('the countdown reaches 0 exactly where compaction starts', () => {
  const limit = 32768;
  assert.equal(untilCompact(Math.floor(limit * COMPACT_AT), limit), 0);
  assert.equal(untilCompact(Math.floor(limit * COMPACT_AT) + 500, limit), 0);
  assert.equal(untilCompact(10000, limit), Math.floor(limit * COMPACT_AT) - 10000);
  assert.equal(countdownText(16214), '16k until auto-compact');
  assert.equal(countdownText(1820), '1.8k until auto-compact');
  assert.equal(countdownText(0), '0 until auto-compact');
  // The same sum the compaction check makes: messages + tools on the wire + room for the reply.
  const msgs = [{ role: 'user', content: 'x'.repeat(3000) }];
  assert.equal(requestNeed({ provider: 'ollama' }, msgs, []), Math.ceil(JSON.stringify(msgs).length / 3) + 4096);
});
