// An earlier chat comes back whole in the terminal (roadmap item 98, survey bugs 4, 5, 7 and 8): what was attached to
// an earlier message still reaches the model, /resume inside a running chat brings back that chat's model and mode,
// the project's own helper agents (.comedy/agents) are named to the model, and manage_environment add_dir adds the
// folder to the chat. Drives cli.js against a stand-in Ollama and asserts what the stand-in RECEIVED and what was saved.
// No downloads, no real model, nothing outside a throwaway folder.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-resume-'));
const closers = [];
after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };

// The stand-in Ollama: two models, every /api/chat body kept. firstTool: the model calls it once, then answers.
async function standInOllama(firstTool = null) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'first:1b' }, { name: 'second:1b' }] })); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 32768 } })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body); seen.push(b);
      const asked = b.messages.some((m) => m.role === 'tool');
      const message = firstTool && !asked
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: firstTool.name, arguments: firstTool.args || {} } }] }
        : { role: 'assistant', content: `Answer ${seen.length}` };
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}

let seq = 0;
function setup(url) {
  const n = ++seq;
  const e = { home: dir(`home${n}`), data: dir(`data${n}`), ws: dir(`ws${n}`), out: dir(`out${n}`), obs: dir(`obs${n}`) };
  fs.mkdirSync(path.join(e.data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(e.data, 'settings.json'), JSON.stringify({ ollamaUrl: url, aiBranches: false, projectsSeeded: true, localEngineScan: false, webSearch: false }));
  return e;
}
function runCli(e, args, stdin = null) {
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args, '-C', e.ws], {
    env: { ...process.env, ...quiet, USERPROFILE: e.home, HOME: e.home, COMEDY_DATA: e.data, COMEDY_OUTPUT_DIR: e.out, COMEDY_OBSIDIAN_DATA_BASE: e.obs },
    windowsHide: true, stdio: [stdin == null ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let outText = ''; child.stdout.on('data', (d) => { outText += d; }); child.stderr.on('data', (d) => { outText += d; });
  if (stdin != null) child.stdin.end(stdin);
  return new Promise((r) => {
    const t = setTimeout(() => { child.kill(); r({ code: -1, out: `${outText}\n[timeout]` }); }, 150000);
    child.on('close', (code) => { clearTimeout(t); r({ code, out: outText.replace(/\x1b\[[\d;]*m/g, '') }); });
  });
}
const textOf = (m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((p) => p.text || '').join('\n') : '');
const allText = (req) => (req?.messages || []).map(textOf).join('\n');
const systemText = (req) => textOf((req?.messages || []).find((m) => m.role === 'system') || {});
const savedChat = (e, id) => JSON.parse(fs.readFileSync(path.join(e.data, 'sessions', `${id}.json`), 'utf8'));
function pastChat(e, id, extra = {}) {
  const now = Date.now();
  fs.writeFileSync(path.join(e.data, 'sessions', `${id}.json`), JSON.stringify({
    id, title: 'Past Chat', workspace: e.ws, created: now - 60000, updated: now - 30000,
    messages: [
      { id: 'u1', role: 'user', content: 'Read my notes', ts: now - 60000, attachments: [{ kind: 'text', name: 'notes.txt', text: 'ATTACHED_BODY_4242' }] },
      { id: 'a1', role: 'assistant', content: 'Read them.', ts: now - 59000, parentId: 'u1' },
    ],
    activeLeaf: 'a1',
    ...extra,
  }));
}

test('a resumed chat still sends what was attached to an earlier message, not only its name', { timeout: 180000 }, async () => {
  const { seen, url } = await standInOllama();
  const e = setup(url);
  pastChat(e, 'pastatt');
  const r = await runCli(e, ['run', 'and now?', '--model', 'ollama:first:1b', '--resume', 'pastatt']);
  assert.equal(r.code, 0, r.out.slice(-1500));
  assert.ok(seen.length >= 1, 'the model was asked');
  const text = allText(seen[seen.length - 1]);
  assert.match(text, /ATTACHED_BODY_4242/, 'the earlier attachment’s text went with the history');
  assert.match(text, /<attachment name="notes\.txt">/, 'as the app sends it, inside its attachment tag');
});

test('/resume inside a running chat brings back that chat’s model and mode', { timeout: 180000 }, async () => {
  const { seen, url } = await standInOllama();
  const e = setup(url);
  pastChat(e, 'pastmode', { model: { provider: 'ollama', name: 'second:1b' }, mode: 'plan' });
  const r = await runCli(e, ['chat', '--model', 'ollama:first:1b', '--trust'], '/resume pastmode\nwhat next?\n/exit\n');
  assert.equal(r.code, 0, r.out.slice(-1500));
  assert.match(r.out, /Continuing “Past Chat”/);
  const req = seen[seen.length - 1];
  assert.ok(req, 'the model was asked after /resume');
  assert.equal(req.model, 'second:1b', 'the resumed chat’s own model answers');
  assert.match(systemText(req), /Mode: plan\./, 'in the resumed chat’s own mode');
  assert.match(allText(req), /ATTACHED_BODY_4242/, 'with its earlier attachment');
});

test('the project’s own helper agents are named to the model', { timeout: 180000 }, async () => {
  const { seen, url } = await standInOllama();
  const e = setup(url);
  fs.mkdirSync(path.join(e.ws, '.comedy', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(e.ws, '.comedy', 'agents', 'diff-reviewer.md'), '---\nname: diff-reviewer\ndescription: Reviews a diff for wrong edge cases\n---\nYou review diffs.\n');
  const trust = await runCli(e, ['trust', 'allow', e.ws]);
  assert.equal(trust.code, 0, trust.out.slice(-800));
  const r = await runCli(e, ['run', 'hello', '--model', 'ollama:first:1b', '--mode', 'agent']);
  assert.equal(r.code, 0, r.out.slice(-1500));
  const sys = systemText(seen[0]);
  assert.match(sys, /Helper agents set up for this project \(delegate_task with agent: their name\)/);
  assert.match(sys, /diff-reviewer \(Reviews a diff for wrong edge cases\)/);
});

test('manage_environment add_dir adds the folder to the chat, as in the app', { timeout: 180000 }, async () => {
  const e0 = setup('http://127.0.0.1:9');
  const extra = dir(`extra-${seq}`);
  const { url } = await standInOllama({ name: 'manage_environment', args: { action: 'add_dir', path: extra } });
  fs.writeFileSync(path.join(e0.data, 'settings.json'), JSON.stringify({ ollamaUrl: url, aiBranches: false, projectsSeeded: true, localEngineScan: false, webSearch: false }));
  const r = await runCli(e0, ['run', 'add that folder', '--model', 'ollama:first:1b', '--perm', 'turbo', '--yes']);
  assert.equal(r.code, 0, r.out.slice(-1500));
  const files = fs.readdirSync(path.join(e0.data, 'sessions')).filter((f) => f.endsWith('.json'));
  const chats = files.map((f) => savedChat(e0, f.replace(/\.json$/, '')));
  const chat = chats.find((c) => (c.messages || []).some((m) => m.role === 'tool'));
  assert.ok(chat, `the chat was saved (${files.join(', ')})`);
  assert.ok((chat.addedFolders || []).some((f) => path.resolve(f) === path.resolve(extra)), `the folder is in the chat’s added folders: ${JSON.stringify(chat.addedFolders)}`);
});
