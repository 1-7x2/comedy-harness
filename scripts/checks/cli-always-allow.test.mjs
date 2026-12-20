// "Always allow for this chat" (y/a/N) in the terminal CLI:
//   - formatApprovalBox keeps (y/N): by default, uses (y/a/N): only when allowAlways is true and never for downloads
//   - Pressing 'a' grants the tool's approvalKey (public/approval.js) for THIS chat only (saved on session.allowedTools)
//   - External file scope (write_file:external) stays separate from in-workspace write_file
//   - Download Guard always asks (y/N): even after 'a' on run_command, and 'a' on a download is refused
//   - Starting a /new chat clears grants so the next chat asks again
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formatApprovalBox, stripAnsi, setColorEnabled } from '../../lib/cli-ui.js';
import { asksEachTime } from '../../public/approval.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-always-'));
const closers = [];
after(() => {
  for (const c of closers) { try { c(); } catch { /* closed */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});

const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };

const FAKE_REA = path.join(tmp, 'fake-rea');
fs.mkdirSync(path.join(FAKE_REA, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(FAKE_REA, 'package.json'), JSON.stringify({ name: 'rea-agents', version: '0.0.1-test' }));
fs.writeFileSync(path.join(FAKE_REA, 'scripts', 'rea.mjs'), `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.id === undefined) return;
  const result = m.method === 'initialize'
    ? { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'rea-standin', version: '0.0.1' } }
    : m.method === 'tools/list' ? { tools: [] } : {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');
});
`);

const quiet = {
  COMEDY_ENGINE_AUTO: '0',
  COMEDY_NO_OLLAMA_START: '1',
  COMEDY_ENGINE_APPS: '0',
  COMEDY_CODETOOLS_AUTO: '0',
  COMEDY_LSP_AUTO: '0',
  COMEDY_IDE_AUTO: '0',
  COMEDY_WAKE_TASK: '0',
  COMEDY_PLAIN_KEYS: '1',
  COMEDY_NO_REVEAL: '1',
  COMEDY_CODEGRAPH_BIN: '',
  REA_AGENTS_DIR: FAKE_REA,
};

test('formatApprovalBox uses (y/a/N): only when allowAlways is true and never for downloads', () => {
  setColorEnabled(true, 'truecolor');
  const def = formatApprovalBox({ reason: 'WRITE/EXEC', tool: 'write_file', args: { path: 'a.txt' } });
  assert.match(stripAnsi(def.ask), /^  \[WRITE\/EXEC\] Allow write_file\? \(y\/N\): $/);

  const always = formatApprovalBox({ reason: 'WRITE/EXEC', tool: 'write_file', args: { path: 'a.txt' }, allowAlways: true, alwaysLabel: 'a = always allow write_file in this chat' });
  assert.match(stripAnsi(always.ask), /^  \[WRITE\/EXEC\] Allow write_file\? \(y\/a\/N\): $/);
  assert.match(stripAnsi(always.banner), /a = always allow write_file in this chat/);

  const dl = formatApprovalBox({ reason: 'DOWNLOAD DETECTED', tool: 'run_command', args: { command: 'npm i foo' }, allowAlways: true, alwaysLabel: 'should not show' });
  assert.match(stripAnsi(dl.ask), /^  \[DOWNLOAD DETECTED\] Allow run_command\? \(y\/N\): $/);
  assert.doesNotMatch(stripAnsi(dl.banner), /should not show/);

  assert.equal(asksEachTime('screen_capture', 'reads'), true);
  assert.equal(asksEachTime('user_browser', 'reads'), true);
  assert.equal(asksEachTime('write_file', 'reads'), false);
});

async function standInOllama(scriptByPrompt) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'fake:1b', capabilities: ['completion', 'tools'] }] }));
      return;
    }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 32768 } }));
        return;
      }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body);
      seen.push(b);
      const msgs = b.messages || [];
      let lastUserIdx = -1;
      for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') { lastUserIdx = i; break; }
      const promptText = String(msgs[lastUserIdx]?.content || '');
      const toolsSince = msgs.slice(lastUserIdx + 1).filter((m) => m.role === 'tool');
      const steps = scriptByPrompt(promptText) || [];
      const next = steps[toolsSince.length];
      const message = next
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: next.name, arguments: next.args } }] }
        : { role: 'assistant', content: `Finished all requested steps. Result: ${toolsSince.map((m) => `${m.tool_name}:${/^Denied|Error:/i.test(m.content) ? 'denied' : 'ok'}`).join(', ')}.` };
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}

test('terminal REPL: "a" always allows in this chat only, keeps external scope separate, never bypasses Download Guard, resets on /new', { timeout: 120000 }, async () => {
  const home = dir('home');
  const data = dir('data');
  const ws = dir('ws');
  const outside = dir('outside');
  const outsideFile = path.join(outside, 'ext.txt');

  const { url } = await standInOllama((p) => {
    if (p.includes('STEP_WRITE_TWICE')) {
      return [
        { name: 'write_file', args: { path: 'first.txt', content: 'one\n' } },
        { name: 'write_file', args: { path: 'second.txt', content: 'two\n' } },
      ];
    }
    if (p.includes('STEP_WRITE_OUTSIDE')) {
      return [{ name: 'write_file', args: { path: outsideFile, content: 'ext\n' } }];
    }
    if (p.includes('STEP_CMD_AND_DL')) {
      return [
        { name: 'run_command', args: { command: 'echo CMD_ONE' } },
        { name: 'run_command', args: { command: 'echo CMD_TWO' } },
        { name: 'run_command', args: { command: 'npm install fake-pkg-never-run' } },
      ];
    }
    if (p.includes('STEP_NEW_CHAT')) {
      return [{ name: 'write_file', args: { path: 'third.txt', content: 'three\n' } }];
    }
    return [];
  });

  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: url,
    permissionPreset: 'reads',
    aiBranches: false,
    projectsSeeded: true,
    webSearch: false,
    githubUseCli: false,
    localEngineScan: false,
    permissions: { askBeforeDownload: true, externalFiles: 'ask' },
  }));

  const env = {
    ...process.env,
    ...quiet,
    USERPROFILE: home,
    HOME: home,
    COMEDY_DATA: data,
    COMEDY_OUTPUT_DIR: dir('out'),
    COMEDY_OBSIDIAN_DATA_BASE: dir('obs'),
    COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
  };

  // Drive interactive REPL stdin line-by-line as each approval question appears.
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '--model', 'ollama:fake:1b', '--perm', 'reads', '-C', ws], {
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());

  let fullOut = '';
  const asks = [];
  const queue = [
    'STEP_WRITE_TWICE',
    'STEP_WRITE_OUTSIDE',
    'STEP_CMD_AND_DL',
    '/new',
    'STEP_NEW_CHAT',
    '/exit',
  ];
  let started = false;
  let waitingDone = false;

  const sendNext = () => {
    if (!queue.length) return;
    const next = queue.shift();
    if (next === '/exit') {
      child.stdin.write('/exit\n');
      child.stdin.end();
      return;
    }
    waitingDone = true;
    child.stdin.write(`${next}\n`);
  };

  let tail = '';
  child.stdout.on('data', (chunk) => {
    const text = stripAnsi(String(chunk));
    fullOut += text;
    tail = (tail + text).slice(-2000);

    // Detect approval prompts.
    const askMatch = /\[([^\]]+)\] Allow ([a-z0-9_]+)\? \((y\/a\/N|y\/N)\): /m.exec(tail);
    if (askMatch) {
      asks.push({ reason: askMatch[1], tool: askMatch[2], choices: askMatch[3] });
      tail = tail.slice(askMatch.index + askMatch[0].length);
      if (askMatch[1] === 'DOWNLOAD DETECTED') {
        // Sending 'a' to a download prompt MUST be rejected (treated as No).
        child.stdin.write('a\n');
      } else if (asks.length === 1) {
        // First write_file -> Always allow in this chat.
        child.stdin.write('a\n');
      } else if (asks.length === 2) {
        // External write_file -> Deny (proves write_file grant didn't cover :external).
        child.stdin.write('n\n');
      } else if (asks.length === 3) {
        // First run_command -> Always allow in this chat.
        child.stdin.write('a\n');
      } else {
        // New chat after /new -> Deny (proves grants did not leak to the new chat).
        child.stdin.write('n\n');
      }
      return;
    }

    if (!started && /comedy> $/.test(tail)) {
      started = true;
      tail = '';
      sendNext();
      return;
    }
    if (waitingDone && /comedy> $/.test(tail)) {
      waitingDone = false;
      tail = '';
      sendNext();
    }
  });
  let errOut = '';
  child.stderr.on('data', (d) => { errOut += String(d); });

  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0, `exit ${code}\nSTDERR:\n${errOut}\nSTDOUT:\n${fullOut.slice(-2000)}`);

  // Verify the exact sequence of approval prompts:
  // 1. write_file inside workspace -> (y/a/N), answered 'a'; second write_file inside workspace asked ZERO times!
  // 2. write_file outside workspace -> (y/a/N), answered 'n' (separate :external grant key!)
  // 3. run_command echo -> (y/a/N), answered 'a'; second run_command echo asked ZERO times!
  // 4. run_command npm install -> [DOWNLOAD DETECTED] (y/N), answered 'a' -> REFUSED!
  // 5. after /new, write_file inside workspace -> (y/a/N) asked AGAIN!
  assert.deepEqual(
    asks.map((x) => [x.reason, x.tool, x.choices]),
    [
      ['WRITE/EXEC', 'write_file', 'y/a/N'],
      ['WRITE/EXEC', 'write_file', 'y/a/N'],
      ['WRITE/EXEC', 'run_command', 'y/a/N'],
      ['DOWNLOAD DETECTED', 'run_command', 'y/N'],
      ['WRITE/EXEC', 'write_file', 'y/a/N'],
    ],
    `unexpected prompts:\n${JSON.stringify(asks, null, 2)}\nOUT:\n${fullOut.slice(-2000)}`,
  );

  // Check file effects on disk.
  assert.equal(fs.readFileSync(path.join(ws, 'first.txt'), 'utf8'), 'one\n');
  assert.equal(fs.readFileSync(path.join(ws, 'second.txt'), 'utf8'), 'two\n');
  assert.equal(fs.existsSync(outsideFile), false, 'external write_file was denied');
  assert.equal(fs.existsSync(path.join(ws, 'third.txt')), false, 'new chat write_file was denied');

  // Check approvals.jsonl recorded 'always' decisions.
  const logLines = fs.readFileSync(path.join(data, 'approvals.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(logLines.some((e) => e.tool === 'write_file' && e.decision === 'always' && e.by === 'cli'));
  assert.ok(logLines.some((e) => e.tool === 'run_command' && e.decision === 'always' && e.by === 'cli'));
  assert.ok(!logLines.some((e) => /npm install/.test(String(e.args || ''))), 'download denied with "a" was never logged as approved');

  // Check the saved session persisted allowedTools with exact approvalKey values.
  const sessFiles = fs.readdirSync(path.join(data, 'sessions')).filter((f) => f.endsWith('.json'));
  const firstChat = sessFiles.map((f) => JSON.parse(fs.readFileSync(path.join(data, 'sessions', f), 'utf8'))).find((s) => (s.allowedTools || []).length > 0);
  assert.ok(firstChat, 'first chat saved allowedTools');
  assert.deepEqual([...firstChat.allowedTools].sort(), ['run_command', 'write_file']);
});
