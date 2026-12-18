// A small model that repeats itself (2026-12-19, seen on PR #109): asked which of two files it had read, comedy:4b listed
// every file of the pull request and then wrote "scripts/release/plan.mjs" again and again until its context was full. The
// cut-off answer was no JSON, the second try was as greedy and did the same, and the review ended as not complete.
// Run: node --test scripts/checks/comedy-agent-repeated-answers.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepare, review, post, findingsSchemaFor, FINDINGS_SCHEMA } from '../comedy-agent/review-engine.mjs';
import { chat } from '../comedy-agent/ollama.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-repeats-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ } });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const FILES = ['release/files.mjs', 'release/mark.mjs', 'release/plan.mjs'];
const LOOP = `{"files_read":["release/files.mjs","release/mark.mjs"${',"release/plan.mjs"'.repeat(300)}`; // cut off, as it came

// A repository whose branch changes FILES.
const repo = path.join(tmp, 'repo'); fs.mkdirSync(path.join(repo, 'release'), { recursive: true }); git(repo, 'init', '-q', '-b', 'main');
for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(repo, 'config', k, v);
for (const f of FILES) fs.writeFileSync(path.join(repo, f), '// one\nexport const a = 1;\n');
git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'main'); git(repo, 'switch', '-q', '-c', 'feat');
for (const f of FILES) fs.writeFileSync(path.join(repo, f), '// two\nexport const a = 2;\n');
git(repo, 'commit', '-qam', 'change');

// A whole review with a stand-in Ollama. answer(files, body, n): what the model says to the n-th request about those files.
let runs = 0;
async function reviewWith(answer, { model = 'comedy:4b', size = '4.2B', capabilities = ['completion', 'tools', 'thinking'], config = {} } = {}) {
  const dir = path.join(tmp, `work${++runs}`); const asked = []; const times = new Map();
  const fetchImpl = async (url, o = {}) => {
    const p = new URL(url).pathname; let json = {};
    if (p === '/api/version') json = { version: '0.40.22' };
    else if (p === '/api/tags') json = { models: [{ name: model, size: 3e9, details: { parameter_size: size, context_length: 32768 }, capabilities }] };
    else if (p === '/api/ps') json = { models: [] };
    else if (p === '/api/show') json = { model_info: { 'x.context_length': 32768 }, capabilities };
    else if (p === '/api/chat') {
      const body = JSON.parse(o.body); const said = body.messages.map((m) => m.content).join('\n');
      const files = (/## Files to review[^\n]*\n\n((?:- [^\n]+\n)+)/.exec(said)?.[1] || '').split('\n').filter(Boolean).map((l) => l.slice(2));
      const n = (times.get(files.join()) || 0) + 1; times.set(files.join(), n); asked.push({ files, n, body });
      json = { model, message: { content: files.length ? answer(files, body, n) : '{"verdicts":[]}' }, done: true };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json };
  };
  prepare(dir, { localOnly: true, cwd: repo, main: 'main', env: {} });
  await review(dir, { config: { reviewMode: 'hybrid', models: { default: model }, ...config }, cwd: repo, env: {}, fetchImpl });
  return { asked, problems: post(dir, { dryRun: true, botLogins: [], env: {} }).problems };
}
const read = (files) => JSON.stringify({ files_read: files, findings: [] });

test('which files it read: only the ones it was given, each once at most, so there is nothing to repeat', async () => {
  const s = findingsSchemaFor(['a.js', 'b.js']);
  assert.deepEqual([s.properties.files_read.items, s.properties.files_read.maxItems], [{ type: 'string', enum: ['a.js', 'b.js'] }, 2]);
  assert.deepEqual([s.required, s.properties.findings], [FINDINGS_SCHEMA.required, FINDINGS_SCHEMA.properties.findings], 'the rest as it was');
  assert.equal(FINDINGS_SCHEMA.properties.files_read.maxItems, undefined, 'the shared one is not changed');
  // The model of #109: it loops whenever the format lets it.
  const { asked, problems } = await reviewWith((files, body) => (body.format.properties.files_read.maxItems ? read(files) : LOOP));
  assert.deepEqual(problems, [], 'the review is complete');
  for (const a of asked.filter((x) => x.files.length)) { assert.deepEqual(a.body.format.properties.files_read.items.enum, a.files); assert.equal(a.body.format.properties.files_read.maxItems, a.files.length); assert.equal(a.n, 1, 'asked once'); }
  assert.deepEqual([...new Set(asked.flatMap((a) => a.files))].sort(), FILES);
});

test('a small model: its answer has an end, and the second try does not take the same way again', async () => {
  // It loops at temperature 0, whatever the format says.
  const { asked, problems } = await reviewWith((files, body) => (body.options.temperature > 0 ? read(files) : LOOP));
  assert.deepEqual(problems, []);
  const first = asked.filter((a) => a.files.length && a.n === 1); const second = asked.filter((a) => a.n === 2);
  assert.ok(second.length); assert.ok(first.every((a) => a.body.options.temperature === 0), 'the first try stays greedy'); assert.ok(second.every((a) => a.body.options.temperature === 0.4));
  assert.ok(asked.every((a) => a.body.options.num_predict === 4096 && a.body.think === false));
  // Still no answer: said as before, and not asked for ever.
  const stuck = await reviewWith(() => LOOP);
  assert.match(stuck.problems.join(), /The model reviewer gave no answer/); assert.ok(Math.max(...stuck.asked.map((a) => a.n)) <= 4);
});

test('no limit where it could cut off a good answer: bigger models, and models that think first', async () => {
  const big = await reviewWith((files) => read(files), { model: 'coder:30b', size: '30B' });
  assert.ok(big.asked.length && big.asked.every((a) => a.body.options.num_predict === undefined));
  const thinks = await reviewWith((files) => read(files), { config: { thinking: 'on' } });
  assert.ok(thinks.asked.length && thinks.asked.every((a) => a.body.think === true && a.body.options.num_predict === undefined));
  // A higher temperature that the user chose is kept for the second try.
  const warm = await reviewWith((files, body, n) => (n === 1 ? LOOP : read(files)), { config: { temperature: 0.8 } });
  assert.deepEqual([...new Set(warm.asked.filter((a) => a.files.length).map((a) => a.body.options.temperature))], [0.8]);
  // Without a limit asked for, the request is what it was.
  let body = null; const fetchImpl = async (u, o) => { body = JSON.parse(o.body); const json = { message: { content: 'ok' } }; return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json }; };
  await chat({ model: 'comedy:4b', messages: [{ role: 'user', content: 'hi' }], fetchImpl }); assert.deepEqual(Object.keys(body.options).sort(), ['num_ctx', 'temperature']);
});
