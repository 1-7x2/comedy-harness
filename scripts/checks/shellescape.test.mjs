// Checks for public/shellescape.js and the server's /api/shell-escape + /api/export routes (a throwaway server
// on a spare port, a temp workspace, harmless commands only).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseShellEscape, shellContextNote, SHELL_NOTE_CAP } from '../../public/shellescape.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-shell-'));

test('parseShellEscape: only a line that starts with ! is a command', () => {
  assert.deepEqual(parseShellEscape('!node -v'), { command: 'node -v' });
  assert.deepEqual(parseShellEscape('  !  git status  '), { command: 'git status' });
  assert.deepEqual(parseShellEscape('!npm test -- --filter x'), { command: 'npm test -- --filter x' });
  assert.equal(parseShellEscape('!'), null);
  assert.equal(parseShellEscape('!   '), null);
  assert.equal(parseShellEscape(''), null);
  assert.equal(parseShellEscape('hello !x'), null);
  assert.equal(parseShellEscape('/help'), null);
});

test('shellContextNote: the capped user-role note the next turn reads', () => {
  assert.equal(shellContextNote({ command: 'node -v', stdout: 'v26.13.0', stderr: '', code: 0, ms: 5 }), '[Shell] $ node -v\nexit 0\nv26.13.0');
  assert.equal(shellContextNote({ command: 'x', stdout: '', stderr: 'bad', code: 2 }), '[Shell] $ x\nexit 2\nbad');
  assert.equal(shellContextNote({ command: 'x', stdout: 'a\nb', stderr: 'c', code: 0 }), '[Shell] $ x\nexit 0\na\nb\nc');
  assert.equal(shellContextNote({ command: 'x', code: null }), '[Shell] $ x\nexit error');
  assert.equal(shellContextNote({ command: 'x', code: null, timedOut: true }), '[Shell] $ x\nexit timeout');
  assert.equal(shellContextNote({ command: 'x', code: 0 }), '[Shell] $ x\nexit 0');
  const long = shellContextNote({ command: 'x', stdout: 'a'.repeat(SHELL_NOTE_CAP + 500), code: 0 });
  assert.ok(long.includes(`[truncated 500 characters]`));
  assert.ok(long.length < SHELL_NOTE_CAP + 200);
  const small = shellContextNote({ command: 'x', stdout: 'a'.repeat(100), code: 0 }, 10);
  assert.ok(small.includes('aaaaaaaaaa\n…[truncated 90 characters]'));
});

test('the server: shell escape runs guarded, export gains html/markdown/sanitize', { timeout: 90000 }, async () => {
  const data = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ permissions: { allowlistCommands: ['node'], denylistCommands: ['rm -rf /', 'format', 'evil-command'] } }));
  fs.writeFileSync(path.join(data, 'sessions', 'sh1.json'), JSON.stringify({
    id: 'sh1', title: 'Export me', created: 1, updated: 2, workspace: ws,
    messages: [
      { role: 'user', content: 'my key sk-FAKEFAKEFAKE123456 and mail alice@example.com at C:\\Users\\alice\\proj' },
      { role: 'assistant', content: 'Noted.', toolCalls: [{ id: 't1', name: 'run_command', args: { command: 'node -v' } }] },
      { role: 'tool', toolCallId: 't1', toolName: 'run_command', content: 'v26.0.0', ok: true },
    ],
  }));
  const port = 7680 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let errLog = '';
    child.stderr.on('data', (d) => { errLog += String(d); });
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error(`server exited: ${errLog.slice(0, 800)}`))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => fetch(`${base}${p}`, { headers: { 'x-comedy': '1' } });

    // The app header is required, like every API route.
    assert.equal((await fetch(`${base}/api/shell-escape`, { method: 'POST', body: '{}' })).status, 403);

    // An allowlisted harmless command runs in the workspace: structured result, no model-facing text.
    const r = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'node -v', preset: 'reads' });
    assert.equal(r.ok, true);
    assert.match(r.stdout, /^v\d+/);
    assert.equal(r.code, 0);
    assert.equal(typeof r.ms, 'number');
    assert.equal(typeof r.stderr, 'string');

    // The denylist refuses, even though the user typed it.
    const denied = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'evil-command --now', preset: 'all' });
    assert.equal(denied.ok, false);
    assert.match(denied.error, /denylist/i);

    // A command that would ask is not run without an OK; a one-time approval lets exactly that call through.
    const ask = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'git --version', preset: 'reads' });
    assert.equal(ask.ok, false);
    assert.equal(ask.needsConfirmation, true);
    const { id: approval } = await post('/api/approvals', { sessionId: 'sh1', tool: 'run_command', args: { command: 'git --version' }, decision: 'once', by: 'user' });
    const approved = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'git --version', preset: 'reads', approval });
    assert.equal(approved.ok, true);
    assert.equal(typeof approved.code, 'number');

    // Download Guard: a download asks even in Turbo.
    const dl = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'npm install left-pad', preset: 'all' });
    assert.equal(dl.ok, false);
    assert.equal(dl.needsConfirmation, true);
    assert.match(dl.error, /Download detected/i);

    // No working folder: refused, nothing runs.
    const noWs = await post('/api/shell-escape', { sessionId: 'nobody-here', command: 'node -v' });
    assert.equal(noWs.ok, false);
    assert.ok(noWs.error);

    // Timeout: the process is stopped and the result says so.
    const slow = await post('/api/shell-escape', { sessionId: 'sh1', ws, command: 'node -e "setTimeout(() => {}, 8000)"', preset: 'reads', timeout_seconds: 1 });
    assert.equal(slow.ok, true, JSON.stringify(slow));
    assert.equal(slow.timedOut, true);
    assert.equal(slow.code, null);

    // Export: HTML (self-contained), Markdown, and sanitize in every format.
    const htmlRes = await get('/api/export?ids=sh1&format=html');
    assert.match(htmlRes.headers.get('content-type'), /text\/html/);
    const html = await htmlRes.text();
    assert.ok(html.includes('Export me'));
    assert.ok(!/<script/i.test(html));
    assert.ok(html.includes('sk-FAKEFAKEFAKE123456'), 'unsanitized keeps the text');
    const cleanRes = await get('/api/export?ids=sh1&format=html&sanitize=1');
    const clean = await cleanRes.text();
    assert.ok(!clean.includes('sk-FAKEFAKEFAKE123456') && !clean.includes('alice@example.com'));
    assert.ok(clean.includes('[REDACTED]') && clean.includes('[EMAIL]'));
    assert.match(cleanRes.headers.get('content-disposition'), /\.html"/);
    const mdRes = await get('/api/export?ids=sh1&format=md&sanitize=1');
    assert.match(mdRes.headers.get('content-type'), /text\/markdown/);
    const md = await mdRes.text();
    assert.ok(md.includes('# Export me') && !md.includes('sk-FAKEFAKEFAKE123456'));
    const jsonClean = await (await get('/api/export?ids=sh1&sanitize=1')).json();
    assert.equal(jsonClean.format, 'comedy-harness-export');
    assert.ok(!JSON.stringify(jsonClean).includes('sk-FAKEFAKEFAKE123456'));
    const jsonPlain = await (await get('/api/export?ids=sh1')).json();
    assert.ok(JSON.stringify(jsonPlain).includes('sk-FAKEFAKEFAKE123456'));
    assert.match((await get('/api/export?ids=sh1')).headers.get('content-disposition'), /\.json"/);
  } finally { child.kill(); }
});
