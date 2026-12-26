// Checks for custom modes (roadmap Step 11.3, lib/modes.js): the front matter, discovery (the project's win over
// ~/.comedy's), the tools allow-list (names and globs), editPaths (globs and regexes, inside the folder only),
// the run_command bypass refusal, and the server's enforcement on the tool route + GET /api/modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseMode, discoverModes, modeFor, modeAllowsTool, modeAllowsPath, modeToolProblem, BUILTIN_MODES } from '../../lib/modes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-modes-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const DOCS_ONLY = '---\nname: docs-only\ndescription: Writes documentation, never code\neditPaths: "*.md", docs/**\npreset: reads\n---\nYou write and tidy documentation. Never change code.\n';

test('front matter: name, description, tools, editPaths, preset, model, body', () => {
  const m = parseMode('---\nname: Docs Only\ndescription: Writes docs\ntools: read_file, write_*\neditPaths:\n  - "*.md"\n  - re:^docs/\npreset: sandbox\nmodel: ollama:qwen2.5:3b\n---\nBody text.', path.join(tmp, 'docs-only.md'), 'workspace');
  assert.equal(m.name, 'docs-only');
  assert.equal(m.description, 'Writes docs');
  assert.deepEqual(m.tools, ['read_file', 'write_*']);
  assert.deepEqual(m.editPaths, ['*.md', 're:^docs/']);
  assert.equal(m.preset, 'sandbox');
  assert.equal(m.model, 'ollama:qwen2.5:3b');
  assert.equal(m.body, 'Body text.');
  assert.equal(m.scope, 'workspace');
  // The file name is the name when the front matter leaves it out; built-in names cannot be replaced.
  assert.equal(parseMode('No front matter.', path.join(tmp, 'reviewer.md'), 'user').name, 'reviewer');
  assert.equal(parseMode('---\nname: agent\n---\nx', path.join(tmp, 'agent.md'), 'user'), null);
  assert.equal(parseMode('---\nname: plan\n---\nx', path.join(tmp, 'plan.md'), 'user'), null);
  assert.equal(parseMode('---\npreset: turbo\n---\nx', path.join(tmp, 'p.md'), 'user').preset, '', 'an unknown preset is not used');
  assert.deepEqual(BUILTIN_MODES, ['agent', 'goal', 'boost', 'plan', 'chat']);
});

test('discovery: ~/.comedy/modes and the project\'s .comedy/modes, the project\'s win', () => {
  const home = path.join(tmp, 'home');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(home, '.comedy', 'modes'), { recursive: true });
  fs.mkdirSync(path.join(ws, '.comedy', 'modes'), { recursive: true });
  fs.writeFileSync(path.join(home, '.comedy', 'modes', 'docs-only.md'), DOCS_ONLY);
  fs.writeFileSync(path.join(home, '.comedy', 'modes', 'mine.md'), '---\ndescription: Mine\n---\nMy mode.');
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'docs-only.md'), DOCS_ONLY.replace('Writes documentation, never code', 'The project\'s own docs mode'));
  const all = discoverModes(ws, { home });
  assert.deepEqual(all.map((m) => m.name).sort(), ['docs-only', 'mine']);
  assert.equal(all.find((m) => m.name === 'docs-only').scope, 'workspace');
  assert.equal(all.find((m) => m.name === 'docs-only').description, 'The project\'s own docs mode');
  assert.equal(modeFor(ws, 'mine', { home }).scope, 'user');
  assert.equal(modeFor(ws, 'agent', { home }), null, 'built-in names are not custom modes');
  assert.equal(modeFor(ws, 'nope', { home }), null);
});

test('the tools allow-list: names and globs', () => {
  const m = parseMode('---\ntools: read_file, write_*, mcp_github_*\n---\nx', path.join(tmp, 't.md'), 'user');
  assert.ok(modeAllowsTool(m, 'read_file'));
  assert.ok(modeAllowsTool(m, 'write_file'));
  assert.ok(modeAllowsTool(m, 'mcp_github_list_prs'));
  assert.ok(!modeAllowsTool(m, 'run_command'));
  assert.ok(!modeAllowsTool(m, 'edit_file'));
  assert.ok(modeAllowsTool(parseMode('---\n---\nx', path.join(tmp, 't2.md'), 'user'), 'anything'), 'no tools list: every tool');
});

test('editPaths: globs at any depth, regexes, and nothing outside the folder', () => {
  const m = parseMode(DOCS_ONLY, path.join(tmp, 'docs-only.md'), 'user');
  assert.ok(modeAllowsPath(m, 'README.md'));
  assert.ok(modeAllowsPath(m, 'docs/guide.md'));
  assert.ok(modeAllowsPath(m, 'docs/deep/a.txt'), 'docs/** covers every file under docs');
  assert.ok(!modeAllowsPath(m, 'server.js'));
  assert.ok(!modeAllowsPath(m, 'src/app.js'));
  assert.ok(!modeAllowsPath(m, '../outside.md'), 'outside the working folder');
  assert.ok(!modeAllowsPath(m, 'D:/elsewhere/a.md'), 'another drive is outside too');
  const re = parseMode('---\neditPaths: re:^docs/.*\\.md$\n---\nx', path.join(tmp, 're.md'), 'user');
  assert.ok(modeAllowsPath(re, 'docs/a.md'));
  assert.ok(!modeAllowsPath(re, 'docs/a.txt'));
  const slash = parseMode('---\neditPaths: /\\.md$/i\n---\nx', path.join(tmp, 'sl.md'), 'user');
  assert.ok(modeAllowsPath(slash, 'any/where/A.MD'));
});

test('modeToolProblem: docs-only blocks a .js edit, allows a .md, and refuses commands', () => {
  const home = path.join(tmp, 'home2');
  const ws = path.join(tmp, 'ws2');
  fs.mkdirSync(path.join(ws, '.comedy', 'modes'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'docs-only.md'), DOCS_ONLY);
  const opts = { home };
  assert.equal(modeToolProblem('write_file', { path: 'notes.md' }, ws, 'docs-only', opts), '');
  assert.equal(modeToolProblem('edit_file', { path: 'docs/a.md', old_string: 'x', new_string: 'y' }, ws, 'docs-only', opts), '');
  assert.match(modeToolProblem('edit_file', { path: 'server.js', old_string: 'x', new_string: 'y' }, ws, 'docs-only', opts), /docs-only.*\*\.md/s);
  assert.match(modeToolProblem('write_file', { path: 'src/app.js' }, ws, 'docs-only', opts), /only lets file tools change/);
  assert.match(modeToolProblem('multi_edit', { path: 'a.js', edits: [] }, ws, 'docs-only', opts), /only lets file tools change/);
  assert.match(modeToolProblem('notebook_edit', { path: 'nb.ipynb', cell: 1 }, ws, 'docs-only', opts), /only lets file tools change/);
  // apply_patch names several files: one outside the list blocks the whole patch.
  assert.match(modeToolProblem('apply_patch', { patch: '*** Begin Patch\n*** Update File: docs/a.md\n*** Update File: code.js\n*** End Patch' }, ws, 'docs-only', opts), /code\.js/);
  assert.equal(modeToolProblem('apply_patch', { patch: '*** Begin Patch\n*** Add File: docs/new.md\n*** End Patch' }, ws, 'docs-only', opts), '');
  // The bypass: commands could change what the file tools may not.
  assert.match(modeToolProblem('run_command', { command: 'echo x > a.js' }, ws, 'docs-only', opts), /does not allow run_command/);
  assert.match(modeToolProblem('manage_task', { action: 'start', command: 'node build.js' }, ws, 'docs-only', opts), /does not allow run_command/);
  assert.match(modeToolProblem('monitor', { command: 'npm test' }, ws, 'docs-only', opts), /does not allow run_command/);
  assert.equal(modeToolProblem('read_file', { path: 'server.js' }, ws, 'docs-only', opts), '', 'reads stay free');
  // Built-in and unknown modes: no extra limits.
  assert.equal(modeToolProblem('write_file', { path: 'a.js' }, ws, 'agent', opts), '');
  assert.equal(modeToolProblem('write_file', { path: 'a.js' }, ws, '', opts), '');
  // A mode that allows run_command: commands run even with editPaths set.
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'docs-cmd.md'), '---\nname: docs-cmd\ntools: run_command, write_file\neditPaths: "*.md"\n---\nx');
  assert.equal(modeToolProblem('run_command', { command: 'npm test' }, ws, 'docs-cmd', opts), '');
  assert.match(modeToolProblem('write_file', { path: 'a.js' }, ws, 'docs-cmd', opts), /only lets file tools change/);
  // The allow-list alone (no editPaths): a tool outside it is refused, commands included.
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'reader.md'), '---\nname: reader\ntools: read_file, search_files\n---\nx');
  assert.match(modeToolProblem('run_command', { command: 'ls' }, ws, 'reader', opts), /does not allow run_command/);
  assert.match(modeToolProblem('write_file', { path: 'a.md' }, ws, 'reader', opts), /does not allow write_file/);
  assert.equal(modeToolProblem('read_file', { path: 'a.js' }, ws, 'reader', opts), '');
});

test('the server: GET /api/modes, and the tool route enforces editPaths and the allow-list', { timeout: 60000 }, async () => {
  const home = path.join(tmp, 'home3');
  const ws = path.join(tmp, 'ws3');
  fs.mkdirSync(path.join(ws, '.comedy', 'modes'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'docs-only.md'), DOCS_ONLY);
  fs.writeFileSync(path.join(ws, 'code.js'), 'const a = 1;\n');
  fs.writeFileSync(path.join(ws, 'notes.md'), '# Notes\n\nold line\n');
  const port = 7820 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'data3'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs3'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy3.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged3') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const modes = await get(`/api/modes?ws=${encodeURIComponent(ws)}`);
    assert.deepEqual(modes.modes.map((m) => m.name), ['docs-only']);
    assert.deepEqual(modes.modes[0].editPaths, ['*.md', 'docs/**']);
    assert.equal(modes.modes[0].preset, 'reads');
    assert.match(modes.modes[0].body, /Never change code/);
    const call = (name, args, mode) => post(`/api/tools/${name}`, { args, workspace: ws, sessionId: 'modes-test', preset: 'all', mode });
    // The docs-only mode: a .js edit is blocked, a .md edit goes through.
    let r = await call('edit_file', { path: 'code.js', old_string: 'const a = 1;', new_string: 'const a = 2;' }, 'docs-only');
    assert.equal(r.ok, false);
    assert.match(r.output, /docs-only/);
    assert.equal(fs.readFileSync(path.join(ws, 'code.js'), 'utf8'), 'const a = 1;\n', 'the .js file was not changed');
    r = await call('edit_file', { path: 'notes.md', old_string: 'old line', new_string: 'new line' }, 'docs-only');
    assert.equal(r.ok, true, r.output);
    assert.match(fs.readFileSync(path.join(ws, 'notes.md'), 'utf8'), /new line/);
    r = await call('write_file', { path: 'fresh.md', content: '# Fresh\n' }, 'docs-only');
    assert.equal(r.ok, true, r.output);
    r = await call('write_file', { path: 'fresh.js', content: 'x' }, 'docs-only');
    assert.equal(r.ok, false);
    assert.ok(!fs.existsSync(path.join(ws, 'fresh.js')));
    // Commands cannot get around editPaths; reads and built-in modes are untouched.
    r = await call('run_command', { command: 'echo hi' }, 'docs-only');
    assert.equal(r.ok, false);
    assert.match(r.output, /run_command/);
    r = await call('read_file', { path: 'code.js' }, 'docs-only');
    assert.equal(r.ok, true, r.output);
    r = await call('edit_file', { path: 'code.js', old_string: 'const a = 1;', new_string: 'const a = 3;' }, 'agent');
    assert.equal(r.ok, true, r.output);
  } finally {
    child.kill();
  }
});

test('the CLI: --mode docs-only refuses a .js edit in the loop (mock Ollama)', { timeout: 90000 }, async () => {
  const home = path.join(tmp, 'cli-home');
  const data = path.join(tmp, 'cli-data');
  const ws = path.join(tmp, 'cli-ws');
  fs.mkdirSync(path.join(ws, '.comedy', 'modes'), { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'modes', 'docs-only.md'), DOCS_ONLY);
  fs.writeFileSync(path.join(ws, 'code.js'), 'const a = 1;\n');
  let chatCalls = 0;
  // First reply: an edit_file call on the .js file (Turbo preset, so only the mode can stop it). Second: done.
  const mock = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'mock-model' }] })); return; }
    if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: [] })); return; }
    if (req.url === '/api/chat') {
      chatCalls++;
      res.setHeader('content-type', 'application/x-ndjson');
      const msg = chatCalls === 1
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'edit_file', arguments: { path: 'code.js', old_string: 'const a = 1;', new_string: 'const a = 2;' } } }] }
        : { role: 'assistant', content: 'Done.' };
      res.end(`${JSON.stringify({ message: msg, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
      return;
    }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${mock.address().port}` }));
  try {
    const out = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'change the code', '--mode', 'docs-only', '--model', 'ollama:mock-model', '--perm', 'all', '--no-save', '--max-turns', '3', '-C', ws], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data }, stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '';
      child.stdout.on('data', (d) => { text += d; });
      child.stderr.on('data', (d) => { text += d; });
      const t = setTimeout(() => { child.kill(); resolve(`${text}\n[timeout]`); }, 60000);
      child.on('exit', () => { clearTimeout(t); resolve(text); });
    });
    assert.ok(!/Unknown mode/.test(out), `--mode docs-only was accepted\n${out.slice(-1500)}`);
    assert.match(out, /docs-only/);
    assert.equal(fs.readFileSync(path.join(ws, 'code.js'), 'utf8'), 'const a = 1;\n', 'the .js file was not changed');
    assert.equal(chatCalls, 2, 'the loop went on after the refused call');
  } finally {
    mock.close();
  }
});
