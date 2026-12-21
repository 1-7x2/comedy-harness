// The terminal tools of roadmap item 93, driven through the real tool runner (cli.js run) with a stand-in Ollama:
// read_chat_notes (the notes other chats kept), user_browser (asks before every call, and says when the bridge is
// not set up or not connected), enter_worktree / exit_worktree (a real local Git repository: no push, no network
// beyond the stand-in). The worktree copies live in the OS temp folder, as the app's do, and are removed again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { summarizeToolArgs } from '../../lib/cli-ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-newtools-'));
test.after(async () => { for (let i = 0; i < 20; i++) { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); return; } catch { await new Promise((r) => setTimeout(r, 300)); } } });
let seq = 0;
const scratch = () => { const dir = path.join(tmpRoot, `t${++seq}`); fs.mkdirSync(dir, { recursive: true }); return dir; };

// A stand-in Ollama: one tool call per step (counted by the tool results it has seen), then a final answer. said
// holds every request, so the tool results the runner sent back can be read from the last one.
async function standIn(steps) {
  const said = [];
  const srv = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const j = b ? JSON.parse(b) : {};
    const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/api/tags') return send({ models: [{ name: 'fake:1b', model: 'fake:1b' }] });
    if (req.url === '/api/show') return send({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 32768 } });
    if (req.url !== '/api/chat') return send({});
    const results = (j.messages || []).filter((m) => m.role === 'tool'); said.push(j);
    const step = j.tools?.length ? steps[results.length] : null;
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.end(`${JSON.stringify({ message: { role: 'assistant', content: step ? '' : 'Done.', ...(step ? { tool_calls: [{ function: step }] } : {}) }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true })}\n`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, said, close: () => { srv.close(); srv.closeAllConnections?.(); } };
}
const lastResults = (said) => said.map((j) => (j.messages || []).filter((m) => m.role === 'tool').map((m) => String(m.content))).reduce((a, b) => (b.length > a.length ? b : a), []);

const envFor = (dir, data) => ({ ...process.env, COMEDY_DATA: data, HOME: dir, USERPROFILE: dir, COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_NO_REVEAL: '1', COMEDY_CODEGRAPH_BIN: '', COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'obs'), COMEDY_POLICY_FILE: path.join(dir, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(dir, 'nomanaged'), COMEDY_SCRATCH_DIR: path.join(dir, 'scratch') });

async function runCli({ dir, data, url, prompt, perm = 'all', settings = {}, cwd }) {
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, updateCheck: false, modelsCatalogSync: false, autoTitle: false, ...settings }));
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', prompt, '--model', 'ollama:fake:1b', '--perm', perm, '--no-save', '-C', cwd || dir], { cwd: ROOT, env: envFor(dir, data), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.stdin.end();
  await new Promise((r) => { const t = setTimeout(() => { child.kill(); r(); }, 100000); child.on('exit', () => { clearTimeout(t); r(); }); });
  return out;
}

const git = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
// A bridge setup on disk (what bridgeInfo reads), with no browser polling it: the tool then says plainly that no
// browser is connected. No registry keys, no real extension: the manifest's host is never started here.
const fakeBridgeSetup = (data) => {
  fs.mkdirSync(path.join(data, 'browser-bridge'), { recursive: true });
  fs.mkdirSync(path.join(data, 'browser-extension'), { recursive: true });
  fs.writeFileSync(path.join(data, 'browser-bridge', 'com.comedy.harness.json'), JSON.stringify({ name: 'com.comedy.harness', path: process.execPath, type: 'stdio' }));
};
function gitRepo(proj) {
  fs.mkdirSync(proj, { recursive: true });
  git(['init', '-q'], proj);
  git(['config', 'user.email', 'test@example.com'], proj); git(['config', 'user.name', 'Test'], proj);
  fs.writeFileSync(path.join(proj, 'README.md'), 'base\n');
  git(['add', '.'], proj); git(['commit', '-qm', 'base'], proj);
}

test('read_chat_notes: the list (same project first), a full read, and a chat that is not there', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data'); const proj = path.join(dir, 'proj'); fs.mkdirSync(proj, { recursive: true });
  const seed = (id, title, workspace, text) => {
    fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(data, 'sessions', `${id}.json`), JSON.stringify({ id, title, workspace, updated: Date.now(), messages: [{ role: 'user', content: 'make the thing' }] }));
    fs.mkdirSync(path.join(dir, 'scratch', id), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scratch', id, 'context.md'), text);
  };
  seed('noteschat1', 'The palette job', proj, '# Chat context\n\n## Goal\nFix the palette contrast.\n\n## State and next steps\nDone: the dark theme.\n');
  seed('noteschat2', 'The game job', path.join(dir, 'other'), '# Chat context\n\n## Goal\nContinue the palette game we made.\n');
  const ai = await standIn([
    { name: 'read_chat_notes', arguments: {} },
    { name: 'read_chat_notes', arguments: { query: 'palette game' } },
    { name: 'read_chat_notes', arguments: { chat: 'noteschat1' } },
    { name: 'read_chat_notes', arguments: { chat: 'no-such-chat' } },
  ]);
  try {
    const out = await runCli({ dir, data, url: ai.url, prompt: 'Read the notes of earlier chats.', perm: 'reads', cwd: proj });
    const results = lastResults(ai.said);
    assert.ok(results.length >= 4, `${results.length} results\n${out.slice(-1500)}`);
    assert.match(results[0], /Chats that kept notes, best match first:/);
    assert.match(results[0], /\[noteschat1\] “The palette job”/);
    assert.ok(!results[0].includes('noteschat2'), 'without words, only the same project’s notes');
    assert.match(results[1], /\[noteschat2\]/, 'the words find the other project’s notes too');
    assert.match(results[2], /Notes of chat “The palette job”/);
    assert.match(results[2], /Fix the palette contrast\./);
    assert.match(results[2], /Notes can be out of date: what the user says now wins\./);
    assert.match(results[3], /Error: there is no chat with id no-such-chat/);
  } finally { ai.close(); }
});

test('user_browser: not set up, the tool list says how to set it up in the terminal', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data');
  const ai = await standIn([{ name: 'find_tool', arguments: {} }]);
  try {
    const out = await runCli({ dir, data, url: ai.url, prompt: 'What tools do you have?', perm: 'reads' });
    const results = lastResults(ai.said);
    assert.ok(results.length >= 1, out.slice(-1500));
    assert.match(results[0], /user_browser \(your browser is not set up \(comedy browser setup\)\)/);
  } finally { ai.close(); }
});

// The run-mode approval driver (--permission-prompt-tool stdio): each call that needs an OK emits a
// permission_request, answered here in order with allow/deny. Returns the events and the asks it saw.
async function runWithPermits({ dir, data, url, prompt, answers, settings = {}, perm = 'reads' }) {
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, updateCheck: false, modelsCatalogSync: false, autoTitle: false, ...settings }));
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', '--input-format', 'stream-json', '--output-format', 'stream-json', '--perm', perm, '--permission-prompt-tool', 'stdio', '--model', 'ollama:fake:1b', '--no-save', '-C', dir], { cwd: ROOT, env: envFor(dir, data), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  child.stderr.resume();
  const events = []; const asks = [];
  let initResolve; const init = new Promise((r) => { initResolve = r; });
  let done; const finished = new Promise((r) => { done = r; });
  const timer = setTimeout(() => { child.kill(); done(); }, 100000);
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let ev; try { ev = JSON.parse(line); } catch { return; }
    events.push(ev);
    if (ev.type === 'system' && ev.subtype === 'init') initResolve();
    if (ev.type === 'permission_request') {
      asks.push(ev);
      child.stdin.write(`${JSON.stringify({ type: 'permission_response', id: ev.id, behavior: answers[asks.length - 1] || 'deny' })}\n`);
    }
    if (ev.type === 'result' && ev.subtype === 'turn') { clearTimeout(timer); done(); }
  });
  child.on('exit', () => { clearTimeout(timer); done(); });
  await init;
  child.stdin.write(`${JSON.stringify({ type: 'user', content: prompt })}\n`);
  await finished;
  child.kill();
  return { events, asks };
}

test('user_browser: turned on but the setup is not there, the error says how to make it in the terminal', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data');
  const ai = await standIn([{ name: 'user_browser', arguments: { action: 'tabs' } }]);
  try {
    const { events } = await runWithPermits({ dir, data, url: ai.url, prompt: 'Look at my browser tabs.', answers: ['allow'], settings: { userBrowser: true } });
    const results = events.filter((e) => e.type === 'tool_result' && e.name === 'user_browser');
    assert.equal(results.length, 1, JSON.stringify(events).slice(-1500));
    assert.match(results[0].output, /The user's browser is not set up/);
    assert.match(results[0].output, /In the terminal: comedy browser setup\./);
  } finally { ai.close(); }
});

test('user_browser: asks before every call (a yes runs it, a no denies it), and says when no browser is connected', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data');
  const ai = await standIn([
    { name: 'user_browser', arguments: { action: 'tabs' } },
    { name: 'user_browser', arguments: { action: 'read' } },
  ]);
  fakeBridgeSetup(data);
  try {
    // Two different actions, so the doom-loop guard does not swallow the second call after the first failed.
    const { events, asks } = await runWithPermits({ dir, data, url: ai.url, prompt: 'Look at my browser tabs, then read the page.', answers: ['allow', 'deny'], settings: { userBrowser: true } });
    const browserAsks = asks.filter((a) => a.tool_name === 'user_browser');
    assert.equal(browserAsks.length, 2, `every call asks: ${JSON.stringify(asks).slice(0, 800)}`);
    assert.ok(browserAsks.every((a) => a.each_time === true), 'a yes covers that one call only (asksEachTime)');
    const results = events.filter((e) => e.type === 'tool_result' && e.name === 'user_browser');
    assert.equal(results.length, 2, JSON.stringify(events).slice(-1500));
    assert.match(results[0].output, /The user's browser is not connected/, 'the yes ran it; the bridge says plainly that no browser is there');
    assert.match(results[1].output, /Denied by user/);
  } finally { ai.close(); }
});

test('enter_worktree / exit_worktree: the turn works in the copy, the changes go on a branch', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data'); const proj = path.join(dir, 'proj');
  gitRepo(proj);
  const ai = await standIn([
    { name: 'enter_worktree', arguments: { label: 'try' } },
    { name: 'write_file', arguments: { path: 'inside.txt', content: 'hello' } },
    { name: 'exit_worktree', arguments: { message: 'Try change' } },
  ]);
  try {
    const out = await runCli({ dir, data, url: ai.url, prompt: 'Try a change in a separate copy of the project.', cwd: proj });
    const results = lastResults(ai.said);
    assert.ok(results.length >= 3, `${results.length} results\n${out.slice(-2000)}`);
    assert.match(results[0], /Now working in .*comedy-worktrees.*a Git worktree on the new branch comedy\/helper-try-/);
    const wtPath = /Now working in ([^,]+),/.exec(results[0])?.[1];
    assert.ok(wtPath, 'the copy’s path is named');
    assert.match(results[1], /inside\.txt/);
    assert.match(results[2], /Its changes are committed on the branch comedy\/helper-try-/);
    assert.match(results[2], /git merge comedy\/helper-try-/);
    assert.ok(!fs.existsSync(path.join(proj, 'inside.txt')), 'the project folder was not touched');
    assert.ok(wtPath && !fs.existsSync(wtPath), 'the copy is removed on exit');
    const branch = git(['branch', '--list', 'comedy/helper-try-*'], proj).stdout.trim().split(/\r?\n/)[0].trim();
    assert.ok(branch, 'the branch stays, to merge or delete');
    assert.equal(git(['show', `${branch}:inside.txt`], proj).stdout, 'hello');
    assert.equal(fs.readFileSync(path.join(proj, 'README.md'), 'utf8'), 'base\n');
  } finally { ai.close(); }
});

test('exit_worktree: not in one, already in one, and discard throws the changes away', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data'); const proj = path.join(dir, 'proj');
  gitRepo(proj);
  const ai = await standIn([
    { name: 'exit_worktree', arguments: {} },
    { name: 'enter_worktree', arguments: { label: 'throw' } },
    { name: 'enter_worktree', arguments: {} },
    { name: 'write_file', arguments: { path: 'gone.txt', content: 'x' } },
    { name: 'exit_worktree', arguments: { discard: true } },
  ]);
  try {
    const out = await runCli({ dir, data, url: ai.url, prompt: 'Try a change and throw it away.', cwd: proj });
    const results = lastResults(ai.said);
    assert.ok(results.length >= 5, `${results.length} results\n${out.slice(-2000)}`);
    assert.match(results[0], /Error: this chat is not in a worktree/);
    assert.match(results[1], /Now working in/);
    const wtPath = /Now working in ([^,]+),/.exec(results[1])?.[1];
    assert.match(results[2], /Error: this chat is in a worktree already/);
    assert.match(results[4], /The worktree and its branch comedy\/helper-throw-.* were removed; nothing was kept/);
    assert.ok(!fs.existsSync(path.join(proj, 'gone.txt')));
    assert.ok(wtPath && !fs.existsSync(wtPath), 'the copy is removed');
    assert.equal(git(['branch', '--list', 'comedy/helper-throw-*'], proj).stdout.trim(), '', 'the branch is gone too');
  } finally { ai.close(); }
});

test('a turn that ends in the worktree: the changes are kept on the branch and the folder goes back', { timeout: 120000 }, async () => {
  const dir = scratch(); const data = path.join(dir, 'data'); const proj = path.join(dir, 'proj');
  gitRepo(proj);
  const ai = await standIn([
    { name: 'enter_worktree', arguments: { label: 'kept' } },
    { name: 'write_file', arguments: { path: 'kept.txt', content: 'keep' } },
  ]);
  try {
    const out = await runCli({ dir, data, url: ai.url, prompt: 'Make a change in a separate copy.', cwd: proj });
    const results = lastResults(ai.said);
    assert.ok(results.length >= 2, `${results.length} results\n${out.slice(-2000)}`);
    const wtPath = /Now working in ([^,]+),/.exec(results[0])?.[1];
    assert.match(out, /The turn ended in the worktree: its changes are committed on the branch comedy\/helper-kept-/);
    assert.ok(!fs.existsSync(path.join(proj, 'kept.txt')), 'the project folder was not touched');
    assert.ok(wtPath && !fs.existsSync(wtPath), 'no copy is left behind');
    const branch = git(['branch', '--list', 'comedy/helper-kept-*'], proj).stdout.trim().split(/\r?\n/)[0].trim();
    assert.ok(branch, 'the branch stays');
    assert.equal(git(['show', `${branch}:kept.txt`], proj).stdout, 'keep');
  } finally { ai.close(); }
});

test('the tool-call lines name the new tools in the same style', () => {
  assert.equal(summarizeToolArgs('user_browser', { action: 'open', url: 'https://example.com' }), 'open https://example.com');
  assert.equal(summarizeToolArgs('user_browser', { action: 'read', tab: 3 }), 'read tab 3');
  assert.equal(summarizeToolArgs('read_chat_notes', { chat: 'abc123' }), 'abc123');
  assert.equal(summarizeToolArgs('read_chat_notes', { query: 'the palette' }), 'the palette');
  assert.equal(summarizeToolArgs('enter_worktree', { label: 'try' }), 'try');
  assert.equal(summarizeToolArgs('exit_worktree', { discard: true }), 'discard the changes');
  assert.equal(summarizeToolArgs('exit_worktree', { message: 'Try change' }), 'Try change');
});
