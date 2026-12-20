// Three-mode /rewind in the terminal CLI matching the app (Code and Chat, Code Only, Chat Only):
//   - /rewind <n> --code   : restores files only; chat messages stay on the active path
//   - /rewind <n> --chat   : rewinds chat to before that message (kept as a branch in /tree); files stay untouched
//   - /rewind <n> (--both) : default when files changed — restores files AND rewinds chat (kept in /tree)
//   - /rewind <n> on a turn with no file changes defaults to Chat Only; --code explains there are no file changes
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-rewind-'));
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

async function startStandInOllama() {
  const calls = [];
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
      calls.push(b);
      const msgs = b.messages || [];
      let lastUserIdx = -1;
      for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') { lastUserIdx = i; break; }
      const prompt = String(msgs[lastUserIdx]?.content || '');
      const hasToolSince = msgs.slice(lastUserIdx + 1).some((m) => m.role === 'tool');
      const writeMatch = !hasToolSince && /MAKE_FILE:([\w.-]+)/.exec(prompt);
      const message = writeMatch
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: writeMatch[1], content: `created ${writeMatch[1]}\n` } } }] }
        : { role: 'assistant', content: `Ack (${calls.length}).` };
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { calls, url: `http://127.0.0.1:${srv.address().port}` };
}

async function startStreamSession(tag, ollamaUrl) {
  const home = dir(tag, 'home');
  const data = dir(tag, 'data');
  const ws = dir(tag, 'ws');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl,
    permissionPreset: 'turbo',
    aiBranches: false,
    projectsSeeded: true,
    webSearch: false,
    githubUseCli: false,
    localEngineScan: false,
  }));
  const env = {
    ...process.env,
    ...quiet,
    USERPROFILE: home,
    HOME: home,
    COMEDY_DATA: data,
    COMEDY_OUTPUT_DIR: dir(tag, 'out'),
    COMEDY_OBSIDIAN_DATA_BASE: dir(tag, 'obs'),
    COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
  };
  const child = spawn(process.execPath, [
    path.join(ROOT, 'cli.js'), 'run',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--perm', 'turbo',
    '--model', 'ollama:fake:1b',
    '-C', ws,
  ], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  closers.push(() => child.kill());
  child.stderr.resume();

  let waitTurn = null;
  let turnEvents = [];
  let initResolve = null;
  const initPromise = new Promise((r) => { initResolve = r; });

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'system' && ev.subtype === 'init') { initResolve?.(ev); return; }
    turnEvents.push(ev);
    if (ev.type === 'result' && ev.subtype === 'turn' && waitTurn) {
      const done = waitTurn;
      waitTurn = null;
      const evs = turnEvents;
      turnEvents = [];
      done({ events: evs, result: ev, assistant: evs.filter((x) => x.type === 'assistant').map((x) => x.text).join('\n') });
    }
  });
  const init = await initPromise;
  const send = (content) => new Promise((resolve, reject) => {
    turnEvents = [];
    const t = setTimeout(() => reject(new Error(`timeout on: ${content}`)), 45000);
    waitTurn = (r) => { clearTimeout(t); resolve(r); };
    child.stdin.write(`${JSON.stringify({ type: 'user', content })}\n`);
  });
  const close = async () => {
    child.stdin.end();
    await new Promise((r) => { child.on('exit', r); setTimeout(r, 5000); });
  };
  return { ws, data, sessionId: init.session_id, send, close };
}

test('/rewind supports Code Only (--code), Chat Only (--chat), and Code and Chat (default / --both)', { timeout: 120000 }, async () => {
  const ollama = await startStandInOllama();
  const s = await startStreamSession('modes', ollama.url);
  try {
    // Turn 1: plain chat message (no file changes)
    await s.send('TURN_ONE_TEXT');
    // Turn 2: creates alpha.txt
    await s.send('MAKE_FILE:alpha.txt');
    assert.ok(fs.existsSync(path.join(s.ws, 'alpha.txt')));
    // Turn 3: creates beta.txt
    await s.send('MAKE_FILE:beta.txt');
    assert.ok(fs.existsSync(path.join(s.ws, 'beta.txt')));

    // 1) Code Only (--code): deletes beta.txt, keeps TURN 3 in chat history!
    const rwCode = await s.send('/rewind 1 --code');
    assert.match(rwCode.assistant, /Put back 1 file/);
    assert.doesNotMatch(rwCode.assistant, /Rewound chat/);
    assert.ok(!fs.existsSync(path.join(s.ws, 'beta.txt')), '--code deleted beta.txt');
    assert.ok(fs.existsSync(path.join(s.ws, 'alpha.txt')), 'alpha.txt untouched');
    await s.send('AFTER_CODE_ONLY');
    const afterCodeMsgs = ollama.calls.at(-1).messages.filter((m) => m.role === 'user').map((m) => String(m.content));
    assert.ok(afterCodeMsgs.some((x) => x.includes('MAKE_FILE:beta.txt')), '--code kept Turn 3 in active chat history');

    // 2) Chat Only (--chat): removes AFTER_CODE_ONLY and MAKE_FILE:beta.txt? Turn #1 is AFTER_CODE_ONLY (no files).
    // Let's create gamma.txt and rewind it with --chat so we prove files stay on disk!
    await s.send('MAKE_FILE:gamma.txt');
    assert.ok(fs.existsSync(path.join(s.ws, 'gamma.txt')));
    const rwChat = await s.send('/rewind 1 --chat');
    assert.match(rwChat.assistant, /Rewound chat to before/);
    assert.doesNotMatch(rwChat.assistant, /Put back/);
    assert.ok(fs.existsSync(path.join(s.ws, 'gamma.txt')), '--chat kept gamma.txt on disk');
    await s.send('AFTER_CHAT_ONLY');
    const afterChatMsgs = ollama.calls.at(-1).messages.filter((m) => m.role === 'user').map((m) => String(m.content));
    assert.ok(!afterChatMsgs.some((x) => x.includes('MAKE_FILE:gamma.txt')), '--chat removed Turn from active chat history');

    // Saved session keeps the rewound message as a branch (not deleted)!
    const saved = JSON.parse(fs.readFileSync(path.join(s.data, 'sessions', `${s.sessionId}.json`), 'utf8'));
    assert.ok(saved.messages.some((m) => m.role === 'user' && String(m.content).includes('MAKE_FILE:gamma.txt')), 'rewound message preserved as a branch in session tree');

    // 3) Default /rewind <n> (Code and Chat): create delta.txt then run plain `/rewind 1`
    await s.send('MAKE_FILE:delta.txt');
    assert.ok(fs.existsSync(path.join(s.ws, 'delta.txt')));
    const rwBoth = await s.send('/rewind 1');
    assert.match(rwBoth.assistant, /Put back 1 file/);
    assert.match(rwBoth.assistant, /Rewound chat to before/);
    assert.ok(!fs.existsSync(path.join(s.ws, 'delta.txt')), 'default /rewind 1 restored files (deleted delta.txt)');
    await s.send('AFTER_BOTH');
    const afterBothMsgs = ollama.calls.at(-1).messages.filter((m) => m.role === 'user').map((m) => String(m.content));
    assert.ok(!afterBothMsgs.some((x) => x.includes('MAKE_FILE:delta.txt')), 'default /rewind 1 also rewound chat history');
    assert.ok(afterBothMsgs.some((x) => x.includes('TURN_ONE_TEXT')), 'earlier messages remain on active path');

    // 4) --code on a message with no file changes explains cleanly; plain /rewind 1 defaults to Chat Only
    const noCode = await s.send('/rewind 1 --code');
    assert.match(noCode.assistant, /No file changes to undo from that message on/);
    const chatDefault = await s.send('/rewind 1');
    assert.match(chatDefault.assistant, /Rewound chat to before “AFTER_BOTH”/);
  } finally {
    await s.close();
  }
});
