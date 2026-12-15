// The terminal's teamwork reviewer: its "LGTM" ends the job there, and a list of problems sends the agent back once.
// The CLI runs for real; Ollama is a stand-in on 127.0.0.1 with scripted replies. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cli-reviewer-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

// The model: the agent writes notes.js and runs it, then says it is done; the reviewer (a helper of its own, with a
// task that starts "Review the work another agent just did") answers with `verdict`.
async function job(name, verdict) {
  const seen = { agentAfterReview: [], reviews: 0 };
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = (j) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (req.url === '/api/tags') return json({ models: [{ name: 'stand-in:7b' }] });
      if (req.url === '/api/show') return json({ capabilities: ['completion', 'tools'], model_info: { 'general.architecture': 'x', 'x.context_length': 32768 } });
      if (req.url !== '/api/chat') { res.writeHead(404); return res.end('{}'); }
      const { messages = [] } = JSON.parse(body);
      let message;
      if (messages.some((m) => m.role === 'user' && /^Review the work another agent just did/.test(String(m.content)))) { seen.reviews++; message = { content: verdict }; }
      else if (seen.reviews) { seen.agentAfterReview.push(String(messages.at(-1)?.content || '')); message = { content: 'All done, notes.js prints ok.' }; }
      else {
        const ran = messages.filter((m) => m.role === 'tool').length;
        message = ran === 0 ? { content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: 'notes.js', content: "console.log('ok');\n" } } }] }
          : ran === 1 ? { content: '', tool_calls: [{ function: { name: 'run_command', arguments: { command: 'node notes.js' } } }] }
            : { content: 'All done, notes.js prints ok.' };
      }
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message: { role: 'assistant', ...message }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 3, eval_count: 4 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => { srv.closeAllConnections?.(); srv.close(); });
  const dir = path.join(tmp, name); const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${srv.address().port}`, projectsSeeded: true, obsidianVault: '', localEngineScan: false, webSearch: false }));
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(dir, 'out'), COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'appdata') };
  const out = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Write notes.js that prints ok, and run it.', '--model', 'ollama:stand-in:7b', '--mode', 'agent', '--perm', 'all', '--no-save', '-C', ws], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = ''; let err = '';
    child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => { child.kill(); resolve(`${text}\n${err}\n[timeout]`); }, 90000);
    child.on('exit', () => { clearTimeout(t); resolve(`${text}\n${err}`); });
  });
  assert.ok(fs.existsSync(path.join(ws, 'notes.js')), `the job ran\n${out.slice(-3000)}`);
  assert.equal(seen.reviews, 1, `one review\n${out.slice(-3000)}`);
  return { ...seen, out };
}

test("a clean LGTM ends the terminal's job: nothing to fix, no extra model call", { timeout: 120000 }, async () => {
  const r = await job('clean', 'LGTM');
  assert.match(r.out, /The reviewer found nothing to fix\./);
  assert.doesNotMatch(r.out, /The reviewer found problems\./);
  assert.deepEqual(r.agentAfterReview, [], 'the agent is not asked again after a clean review');
});

test("the reviewer's problems go back to the agent in the reviewer's own words", { timeout: 120000 }, async () => {
  const r = await job('problems', '1. notes.js: prints ok without a newline check; add one.');
  assert.match(r.out, /The reviewer found problems\./);
  assert.equal(r.agentAfterReview.length, 1, 'one more pass');
  assert.match(r.agentAfterReview[0], /^A reviewer checked your changes and found these problems:\n1\. notes\.js: prints ok/);
});
