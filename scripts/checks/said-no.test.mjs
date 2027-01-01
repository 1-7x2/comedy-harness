// The user says no, and that is the end of it (public/saidno.js). gemma4:e4b read "Denied by user ... or try another way", and asked for the
// same file five more times, each time a little different; and where nobody could be asked at all it was told "the user denied it".
// An unknown --perm ("full") was taken as "reads" without a word. (Found with real models, 2027-01-02.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callsOf, noText, timesNo } from '../../public/saidno.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const edit = (path, n) => ({ name: 'edit_file', args: { path, old_string: `a${n}`, new_string: 'b' } });
test('the same file, the same program or the same website: that is what a no counts for', () => {
  const no = (c, text = noText()) => ({ ...c, content: text }); const log = [no(edit('sum.js', 1)), no(edit('./SUM.js', 2)), no(edit('other.js', 3)), no({ name: 'run_command', args: { command: 'npm install left-pad' } }), { ...edit('sum.js', 4), content: 'Error: old_string was not found' }];
  assert.equal(timesNo(log, edit('sum.js', 9)), 2); assert.equal(timesNo(log, { name: 'write_file', args: { path: 'sum.js', content: 'x' } }), 2, 'another tool for the same file'); assert.equal(timesNo(log, edit('new.js', 1)), 0);
  assert.equal(timesNo(log, { name: 'run_command', args: { command: 'npm install chalk' } }), 1); assert.equal(timesNo(log, { name: 'run_command', args: { command: 'npm test' } }), 0);
  for (const t of [noText({ times: 2 }), noText({ download: true }), noText({ nobody: true }), 'The user denied this action.', 'The user declined the download/confirmation prompt.']) assert.equal(timesNo([no(edit('a', 1), t)], edit('a', 2)), 1, t);
});
test('only this answer counts, and what the model reads says to stop', () => {
  const call = (id) => ({ role: 'assistant', toolCalls: [{ id, name: 'edit_file', args: { path: 'sum.js' } }] }); const result = (id) => ({ role: 'tool', toolCallId: id, content: noText() });
  const old = [{ role: 'user', content: 'fix it' }, call('1'), result('1'), call('2'), result('2')]; assert.equal(timesNo(callsOf(old), edit('sum.js', 1)), 2); assert.equal(timesNo(callsOf([...old, { role: 'assistant', content: 'Not done.' }, { role: 'user', content: 'ok, do it now' }]), edit('sum.js', 1)), 0, 'the user wrote again');
  assert.match(noText(), /do not try the same thing another way/); assert.doesNotMatch(noText(), /download/); assert.match(noText({ download: true }), /another way that needs no download/); assert.match(noText({ nobody: true }), /nobody is there to be asked/);
});

// A model that never gives up, in the real terminal: 1. nobody can be asked, 2. an unknown --perm.
test('the terminal: nobody to ask is said as it is, and an unknown --perm is not taken silently', { timeout: 90000 }, async (t) => {
  const told = []; let n = 0; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-no-')); const work = path.join(tmp, 'work'); fs.mkdirSync(work); fs.writeFileSync(path.join(work, 'sum.js'), 'a0 a1 a2 a3 a4 a5\n');
  const ollama = http.createServer((q, r) => { let b = ''; q.on('data', (x) => { b += x; }); q.on('end', () => {
    const j = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(`${JSON.stringify(o)}\n`); }; if (q.url === '/api/tags') return j({ models: [{ name: 'stubborn:1b', size: 1 }] }); if (q.url === '/api/show') return j({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 32768 } }); if (q.url !== '/api/chat') return j({});
    const m = JSON.parse(b || '{}').messages || []; told.push(...m.filter((x) => x.role === 'tool').map((x) => x.content)); const go = n++ < 5; j({ model: 'stubborn:1b', message: { role: 'assistant', content: go ? '' : 'I could not change sum.js.', ...(go ? { tool_calls: [{ function: { name: 'edit_file', arguments: { path: 'sum.js', old_string: `a${n}`, new_string: 'b' } } }] } : {}) }, done: true, done_reason: 'stop', eval_count: 5, prompt_eval_count: 5 });
  }); });
  await new Promise((r) => { ollama.listen(0, '127.0.0.1', r); }); t.after(() => { ollama.closeAllConnections?.(); ollama.close(); });
  const data = path.join(tmp, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, localEngineScan: false, autoTitle: false, updateCheck: false, projectsSeeded: true }));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off', NO_COLOR: '1' }; delete env.FORCE_COLOR;
  const { out, err } = await new Promise((done) => { const p = spawn(process.execPath, ['cli.js', 'run', 'change a1 to b in sum.js', '--model', 'ollama:stubborn:1b', '--perm', 'full', '--dir', work], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; let e = ''; p.stdout.on('data', (x) => { o += x; }); p.stderr.on('data', (x) => { e += x; }); p.on('close', () => done({ out: o, err: e })); });
  assert.match(err, /Unknown permission “full”: using reads \(ask, reads, workspace/); assert.match(out, /--perm workspace lets it change files/); assert.equal(out.split('--perm workspace lets it').length - 1, 1, 'the hint comes once');
  assert.ok(told.some((x) => /nobody is there to be asked/.test(x)), told.join('\n---\n')); assert.ok(told.some((x) => /^Not run: the user denied this 2 times/.test(x)), 'the third time nobody is asked'); assert.equal(fs.readFileSync(path.join(work, 'sum.js'), 'utf8'), 'a0 a1 a2 a3 a4 a5\n');
});
