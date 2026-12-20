// An approval in a real terminal (colors on) draws its box and waits for the answer. Before, the turn loop read `opts`,
// which only main() has: every approval with a box threw "opts is not defined" and ended the turn.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-approval-box-'));
const closers = [];
after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };

async function standInOllama() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'fake:1b', capabilities: ['completion', 'tools'] }] })); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 32768 } })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body); seen.push(b);
      const asked = b.messages.some((m) => m.role === 'tool');
      const message = asked ? { role: 'assistant', content: 'It wasn’t allowed, so nothing ran.' } : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'run_command', arguments: { command: 'echo hello' } } }] };
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}

test('a command that needs your OK draws its box in color, and the turn goes on', { timeout: 120000 }, async () => {
  const { seen, url } = await standInOllama();
  const home = dir('home'); const data = dir('data'); const ws = dir('ws');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, permissionPreset: 'ask', aiBranches: false, projectsSeeded: true }));
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'say hello with a command', '--model', 'ollama:fake:1b', '--perm', 'ask', '-C', ws], {
    env: { ...process.env, ...quiet, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: dir('out'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs'), NO_COLOR: '', FORCE_COLOR: '1' },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((r) => child.on('close', r));
  const plain = out.replace(/\x1b\[[\d;]*m/g, '');
  assert.doesNotMatch(plain, /opts is not defined|ReferenceError/, plain.slice(-1500));
  assert.match(plain, /run_command/, 'the box names the command it asks about');
  assert.ok(seen.length >= 2 && seen[1].messages.some((m) => m.role === 'tool'), 'the model heard the answer and the turn went on');
  assert.equal(code, 0, plain.slice(-1500));
});

test('the turn loop never reads main()’s opts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  const start = src.indexOf('async function runCliTurn(');
  const end = start + src.slice(start).search(/\r?\n\}\r?\n/);
  assert.ok(start > 0 && end > start);
  assert.doesNotMatch(src.slice(start, end), /(?<![\w.$])opts\./, 'runCliTurn has no opts in scope');
});
