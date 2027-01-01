// The benchmark tool (2027-01-01): "can models benchmark, like comparing time before vs after, so it can know if something is faster or
// slower, maybe even token per second, took how long to open something" (the user). lib/benchmark.js, public/benchtool.js.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createBenchmark, modelClock } from '../../lib/benchmark.js';
import { parseModelRef } from '../../lib/llm.js';
import { benchCalls, chance, inTime, isPaidModel, median, verdict, versus } from '../../public/benchtool.js';
import { asksEachTime, needsApproval } from '../../public/approval.js';
import { TOOL_TRIGGERS, repairToolCall } from '../../public/toolrepair.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-bench-t-'))); const closers = []; after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
const dir = path.join(tmp, 'project'); fs.mkdirSync(dir); const waits = (ms) => `setTimeout(() => {}, ${ms});\n`; fs.writeFileSync(path.join(dir, 'slow.js'), waits(900)); fs.writeFileSync(path.join(dir, 'fast.js'), waits(20)); fs.writeFileSync(path.join(dir, 'bad.js'), 'console.error("no such table"); process.exit(4)');
let n = 0; const bench = (o = {}) => createBenchmark({ file: path.join(tmp, `kept${++n}.json`), folder: (ws) => ws || dir, scratch: () => path.join(tmp, 'room'), ...o });
const listen = async (fn) => { const s = http.createServer(fn); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}`; };

test('chance is told from a difference, both ways, and a wild run decides nothing', () => {
  assert.ok(chance([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]) < 0.01); assert.equal(chance([1, 2, 3], [4, 5, 6]), 0.1, 'three runs are never enough to be sure'); assert.equal(chance([5, 5, 5], [5, 5, 5]), 1);
  const a = [100, 101, 99, 102, 100]; assert.equal(versus(a, [70, 71, 69, 72, 70]).sure, 'yes'); assert.equal(versus(a, [100, 99, 101, 100, 102]).sure, 'no'); assert.equal(versus(a, [100, 99, 101, 100, 900]).sure, 'no', 'one run while something else went on'); assert.equal(versus([100, 110, 90], [75, 80, 70]).sure, 'maybe'); assert.equal(versus([54, 55, 54], [20, 21, 20]).sure, 'yes', 'a gap anybody sees'); assert.equal(versus([54], [20]).sure, 'no', 'one run says nothing'); assert.equal(versus(a.map((x) => x * 100), a.map((x) => x * 99)).sure, 'no', 'under 2% nobody has anything of it');
  assert.match(verdict(a, [70, 71, 69, 72, 70], { now: 'It is now' }), /^It is now 1\.43 times as fast \(30% less time\)\. That is sure/); assert.match(verdict([70, 71, 69, 72, 70], a), /^It is 1\.43 times as slow \(43% more time\)/); assert.match(verdict(a, a), /^No difference that can be told from chance: the same/); assert.match(verdict([40, 41, 39, 40, 41], [52, 53, 51, 52, 54], { more: true }), /1\.30 times as fast \(30% more\)/); assert.equal(median([3, 1, 2, 4]), 2.5); assert.deepEqual([0.5, 5, 50, 500, 5000, 65000].map(inTime), ['500 µs', '5.00 ms', '50.0 ms', '500 ms', '5.00 s', '1 min 5 s']);
  // One run while something else was busy hides no difference, and is named; two of five are too many to be left out, and it makes none where there is none
  const slow = [1300, 1120, 1450, 1250, 1310]; const quick = [216, 225, 232, 240, 1530]; assert.equal(versus(slow, quick).sure, 'yes'); assert.deepEqual(versus(slow, quick).wild, [1530]); assert.match(verdict(slow, quick), /^It is 5\.60 times as fast \(82% less time\)\. That is sure: even the closest runs don’t overlap\. \(One run was much slower than the rest, 1\.53 s: something else was busy just then, so it is left aside\.\)$/); assert.match(verdict([54, 55, 54, 53, 12], [20, 21, 20, 20, 21], { more: true }), /times as slow[\s\S]*much slower than the rest, 12\.0/);
  assert.deepEqual(versus(slow, [216, 225, 232, 1500, 1530]).wild, []); assert.notEqual(versus(slow, [216, 225, 232, 1500, 1530]).sure, 'yes'); assert.equal(versus(a, [97, 99, 101, 98, 900]).sure, 'no'); assert.doesNotMatch(verdict(a, [70, 71, 69, 72, 70]), /left aside/);
  const many = Array.from({ length: 30 }, (_, i) => 100 + (i % 7)); assert.ok(chance(many, many.map((x) => x + 20)) < 0.001); assert.equal(chance(many, many.map((x) => x + 1)), chance(many, many.map((x) => x + 1)), 'the same numbers, the same answer');
});
test('two programs against each other, and the same one again after a change', async () => {
  const b = bench(); const r = await b.run({ commands: ['node slow.js', 'node fast.js'], runs: 5 }, dir); assert.match(r, /^5 runs of each, in turns, after one that doesn't count\./); assert.match(r, /node fast\.js against node slow\.js: It is \d+\.\d\d times as fast/); assert.match(r, /That is sure/);
  const again = bench(); assert.match(await again.run({ commands: ['node slow.js'], runs: 5 }, dir), /Measured for the first time here/); fs.writeFileSync(path.join(dir, 'slow.js'), waits(10)); try { assert.match(await again.run({ commands: ['node slow.js'], runs: 5 }, dir), /Last time \(less than a minute ago\): [\s\S]*It is now \d+\.\d\d times as fast/); } finally { fs.writeFileSync(path.join(dir, 'slow.js'), waits(900)); }
  await assert.rejects(b.run({ commands: ['node bad.js'] }, dir), /node bad\.js doesn't work, so its time says nothing: it ended with exit code 4\nIt printed:\nno such table/); await assert.rejects(b.run({ commands: ['nothere-xyz-9'] }, dir), /nothere-xyz-9/); await assert.rejects(b.run({}, dir), /What should be measured\?/); await assert.rejects(b.run({ open: 'x', against: 'last commit' }, dir), /against goes with commands/);
  await assert.rejects(bench({ refuse: (c) => (/fast/.test(c) ? 'Blocked by a rule.' : '') }).run({ commands: ['node slow.js', 'node fast.js'] }, dir), /Blocked by a rule/, 'before any of them has run');
});
test('a command for the shell: its own start is taken off', async () => {
  const r = await bench().run({ commands: ['node fast.js && node fast.js'.replace('&&', process.platform === 'win32' ? ';' : '&&')], runs: 3 }, dir); assert.match(r, /Started through (?:PowerShell|the shell), whose own start \(.+\) is taken off/);
});
test('against the last commit: nothing in the project is touched, and no copy stays', { skip: (() => { try { execFileSync('git', ['--version'], { windowsHide: true }); return false; } catch { return 'no Git here'; } })() }, async () => {
  const repo = path.join(tmp, 'repo'); fs.mkdirSync(path.join(repo, 'node_modules', 'dep'), { recursive: true }); fs.writeFileSync(path.join(repo, 'node_modules', 'dep', 'index.js'), 'module.exports = 1;\n'); fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n'); fs.writeFileSync(path.join(repo, 'work.js'), `require('dep');\n${waits(900)}`);
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd: repo, windowsHide: true, encoding: 'utf8' }); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'one'); fs.writeFileSync(path.join(repo, 'work.js'), `require('dep');\n${waits(10)}`);
  const r = await bench().run({ commands: ['node work.js'], against: 'last commit', runs: 5 }, repo); assert.match(r, /node work\.js \(last commit\): [\s\S]*node work\.js \(now\): [\s\S]*It is now \d+\.\d\d times as fast/); assert.equal(fs.readFileSync(path.join(repo, 'work.js'), 'utf8'), `require('dep');\n${waits(10)}`, 'the change is still there'); assert.ok(fs.existsSync(path.join(repo, 'node_modules', 'dep', 'index.js')), 'what was only linked is still there');
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'room', 'throwaway')), []); await assert.rejects(bench().run({ commands: ['node work.js'], against: 'no-such-branch' }, repo), /There is no "no-such-branch" in the history/);
});
test('tokens per second, from what Ollama says and from the stream of the others', async () => {
  const asked = []; const base = await listen(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const j = b ? JSON.parse(b) : {}; asked.push({ url: q.url, ...j }); if (q.url === '/api/ps') return r.end(JSON.stringify({ models: [{ name: 'small:4b', size: 100, size_vram: 60, context_length: 24576 }] }));
    if (q.url === '/api/chat') { r.write(`${JSON.stringify({ message: { content: 'Once' } })}\n`); return r.end(`${JSON.stringify({ done: true, load_duration: 2e9, prompt_eval_count: 500, prompt_eval_duration: 5e8, eval_count: 200, eval_duration: 4e9 })}\n`); }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`); ev({ choices: [{ delta: { content: 'Once ' } }] }); setTimeout(() => { ev({ choices: [{ delta: { content: 'more' } }] }); if (j.model !== 'uncounted') ev({ choices: [], usage: { completion_tokens: 101 } }); r.end('data: [DONE]\n\n'); }, 200); return null;
  });
  const clock = modelClock({ srv: () => ({ settings: { ollamaUrl: base }, cloudTarget: () => ({ p: { wire: 'openai' }, base: `${base}/v1`, key: 'k' }), providerHeaders: () => ({ 'content-type': 'application/json' }) }), parse: parseModelRef }); const b = bench({ models: clock });
  const r = await b.run({ models: ['small:4b'], runs: 2 }, dir); assert.match(r, /small:4b: writes 50\.0 tokens per second \(50\.0 to 50\.0\), reads 1000 per second, [\s\S]*loading it took 2\.00 s\. It runs 60% on the graphics card, the rest on the processor/); assert.ok(asked.filter((x) => x.url === '/api/chat').every((x) => x.options.num_ctx === 24576), 'the window it is loaded with, or Ollama would load it again'); const notes = asked.filter((x) => x.options?.num_predict === 200).map((x) => x.messages[0].content); assert.equal(new Set(notes).size, notes.length, 'never the same text twice: nothing is read from memory');
  const c = await b.run({ models: ['openai:gpt-x', 'small:4b'], runs: 2 }, dir); const speed = Number(/openai:gpt-x: writes (\d+)/.exec(c)[1]); assert.ok(speed > 250 && speed < 700, c); assert.match(c, /openai:gpt-x against small:4b: It is \d+\.\d\d times as fast/); assert.match(c, /small:4b, last time/); assert.match(await b.run({ models: ['openai:uncounted'], runs: 1 }, dir), /reckoned from the letters/);
});
test('how long an address takes', async () => {
  let wait = 120; const at = await listen((q, r) => { if (q.url === '/old') { r.writeHead(302, { location: '/new' }); return r.end(); } setTimeout(() => r.end('x'.repeat(2048)), wait); return null; }); const b = bench();
  const r = await b.run({ open: `${at}/old`, runs: 5 }, dir); assert.match(r, /\/new \(.*\/old leads there\): the answer came after \d+ ms[\s\S]*all of it \(2\.0 KB\)[\s\S]*the server thought for/); wait = 5; assert.match(await b.run({ open: `${at}/new`, runs: 5 }, dir), /Last time [\s\S]*It is now \d+\.\d\d times as fast/); await assert.rejects(b.run({ open: 'http://127.0.0.1:1/' }, dir), /ECONNREFUSED/);
});
test('it asks for what it does, and a yes for one says nothing about the next', () => {
  const ctx = (preset, more = {}) => ({ preset, inside: () => true, grants: [], mode: 'agent', allowlistCommands: [], ...more }); const ask = (args, preset = 'reads') => needsApproval({ name: 'benchmark', args }, ctx(preset));
  assert.ok(ask({ commands: ['node a.js'] })); assert.ok(!ask({ commands: ['node a.js'] }, 'all')); assert.equal(ask({ commands: ['node a.js'] }, 'workspace'), needsApproval({ name: 'run_command', args: { command: 'node a.js' } }, ctx('workspace'))); assert.ok(!ask({ models: ['gemma4:e4b'] }), 'a model on this PC costs nothing'); assert.ok(ask({ models: ['gemma4:e4b', 'openai:gpt-5'] }), 'one of a provider does'); assert.ok(!ask({ open: 'https://example.com' })); assert.ok(ask({ open: 'notepad' })); assert.ok(asksEachTime('benchmark', 'reads'));
  for (const [m, paid] of [['gemma4:e4b', false], ['ollama:gemma4:e4b', false], ['local-strata-1:qwen4', false], ['gpt-oss:120b-cloud', true], ['openrouter:qwen/qwen4', true]]) assert.equal(isPaidModel(m), paid, m); assert.deepEqual(benchCalls({ command: 'x', open: 'https://a.b' }).map((c) => c.name), ['run_command', 'web_fetch']);
});
test('the words people use load it', () => {
  const on = (s) => TOOL_TRIGGERS.some(([k, re]) => k === 'benchmark' && re.test(s)); for (const s of ['how long does it take to run "node -e 1" here? run it', 'benchmark this', 'is it faster now than before?', 'how fast is my script', 'how many tokens per second does gemma4 write', 'how long does my app take to open', 'measure the time of both versions', 'compare the speed before and after', 'seberapa cepat script ini', 'which one is faster, slow.js or fast.js?']) assert.ok(on(s), s); for (const s of ['hello', 'how are you', 'how long is the great wall', 'write a fast food menu', 'what time is it']) assert.ok(!on(s), s);
  const def = EXTRA_TOOL_DEFS.find((d) => d.name === 'benchmark'); assert.ok(def); assert.equal(repairToolCall({ name: 'hyperfine', args: { commands: 'node a.js' } }, [def]).name, 'benchmark');
});
