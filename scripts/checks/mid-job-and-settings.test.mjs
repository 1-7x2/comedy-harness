// What the user sends while the AI works, its questions, GitHub CLI and Obsidian that aren't there, the chat list's tags,
// archive, fork and Restore all, and roadmap 53 to 61 and 90 (2026-12-18): the search in Settings, models picked from a
// list, Browse for an SSH key, the memory list, the Tools tab, schedules in words, and an automation's time limit.
// Everything runs on throwaway folders with stand-ins. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { steerNote, hasSteer, joinsJob, askedMeanwhile, parseDelivery } from '../../public/steering.js';
import { anchorNote, NUDGE } from '../../public/steer.js';
import { runTurnLoop, addedDue } from '../../public/turnloop.js';
import { wireToApp, traceOf } from '../../public/react.js';
import { queueRowsHtml } from '../../public/messagebox.js';
import { findSettings } from '../../public/settingsfind.js';
import { modelOptions, refsIn, refOf } from '../../public/modelpick.js';
import { filterMemories, memoryProjects, alwaysIncluded, toggleAlways } from '../../public/memorylist.js';
import { rankMemoriesBM25 } from '../../public/memory.js';
import { toolSources, searchTools, toolTotal, whyText, GROUP_TITLES } from '../../public/toolsview.js';
import { TOOL_GROUPS } from '../../public/toollist.js';
import { weeklyCron, weeklyOf, cronMeaning, limitMinutes, nextRun } from '../../public/schedule.js';
import { pickCommands } from '../../lib/folderpick.js';
import { createAcpAgent } from '../../lib/acp.js';
import { startGhLogin, stopGhLogin, ghLoginStatus } from '../../lib/ghlogin.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-midjob-'));
const closers = [];
after(() => {
  for (const c of closers) { try { c(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };
const output = (child) => new Promise((resolve) => { let t = ''; child.stdout.on('data', (d) => { t += d; }); child.stderr?.on('data', (d) => { t += d; }); child.on('close', () => resolve(t)); });

// ---------------------------------------------------------------- what is sent while a job runs
test('a message sent during a job: who reads it when, and what the model is told', () => {
  const j = (text, mode = 'agent', when = 'step') => joinsJob({ text, mode, when });
  assert.equal(j('add a dark mode'), true);
  for (const m of ['goal', 'boost', 'plan']) assert.equal(j('x', m), true, m);
  assert.equal(j('x', 'chat'), false, 'a plain chat has no steps');
  assert.equal(j('x', 'agent', 'done'), false, 'the setting keeps it for after the reply');
  for (const t of ['', '  ', '/compact', '!git status']) assert.equal(j(t), false, JSON.stringify(t));
  const note = steerNote([{ kind: 'message', text: 'Add a dark mode' }, { kind: 'steer', text: 'Use tabs' }, { kind: 'inject', text: 'API v2' }]);
  assert.match(note, /^\[New message from the user, sent while you worked\.[^\]]*todo_write[^\]]*finish the step you are on[^\]]*\]:\nAdd a dark mode\n\n\[Mid-turn steering/);
  assert.equal(hasSteer([{ kind: 'message', text: 'x' }]), true);
  assert.deepEqual(askedMeanwhile([{ kind: 'message', text: 'a' }, 'b', { kind: 'inject', text: 'c' }]), ['a', 'b']);
  assert.deepEqual(parseDelivery('/steer go'), { kind: 'steer', text: 'go' });
  // Pinned with the task, so a small model doesn't lose it after the next tool result.
  assert.match(anchorNote({ goal: 'Build the page', also: ['Add a dark mode'] }), /Build the page"\nThe user also wrote while you worked: "Add a dark mode"\./);
  assert.doesNotMatch(anchorNote({ goal: 'Build the page' }), /also wrote/);
  // The trace shows it as the user's words, not as a note of the harness.
  const wire = wireToApp([{ role: 'user', content: 'go' }, { role: 'user', content: steerNote([{ kind: 'message', text: 'Add a dark mode' }]) }]);
  assert.deepEqual([wire[1].kind, wire[1].content], ['steer', 'Add a dark mode']);
  assert.equal(traceOf(wire)[0].kind, 'user');
});

test('a waiting message can be edited, taken back or left for after the reply', () => {
  const html = queueRowsHtml(['<b>x</b>'], { sent: true, esc: (s) => String(s).replace(/</g, '&lt;') });
  assert.match(html, /data-q-sent/);
  assert.match(html, /&lt;b>x/);
  assert.deepEqual([...html.matchAll(/data-q-act="(\w+)"/g)].map((m) => m[1]), ['wait', 'edit', 'drop']);
  assert.doesNotMatch(queueRowsHtml(['x']), /data-q-sent/);
});

// The one loop of the app and the terminal, with a surface that only counts.
function loopHost({ replies, steer = {}, todos = [] }) {
  const log = []; const nudges = []; const delivered = []; let step = -1; let waiting = [];
  const host = {
    aborted: () => false,
    ctx: () => ({ mode: 'agent', canTools: true, tools: ['todo_write'], light: true, asked: 'build it' }),
    stepStart: async (n) => { step = n; waiting = [...waiting, ...(steer[n] || [])]; return true; },
    takeSteer: () => waiting.splice(0), hasSteer: () => hasSteer(waiting), deliverSteer: (items) => delivered.push(...items),
    tools: () => ({ tools: [], later: [] }), stepNotes: async () => {}, request: async () => [], compact: async () => false,
    newReply: () => ({ content: '', toolCalls: [] }), replayId: () => '',
    stream: async (r) => Object.assign(r, replies[Math.min(step, replies.length - 1)]()),
    replyEnded: () => {}, repair: () => {}, activate: () => {}, fixNames: (t) => t, recallLatest: () => null, webOn: () => false,
    commitReply: async () => {}, nudge: (t) => nudges.push(t), leave: () => {}, dropReply: () => {}, appendNote: () => {},
    log: () => log, workspace: () => tmp, openTodos: () => todos, answered: () => false, parallelSafe: () => false, readOnly: () => true,
    runTool: async (tc) => { log.push({ name: tc.name, args: tc.args, content: 'ok', ok: true }); return { ok: true, output: 'ok' }; },
    toolResult: async () => {}, afterGroup: () => {}, runHooks: async () => null, finishJob: async () => {}, stepLimit: () => {}, notice: () => {},
    isLocal: () => true, modelKey: () => 'm', evidence: () => '',
  };
  return { nudges, delivered, run: () => runTurnLoop(host, { maxSteps: 8, asked: 'build it', light: true }) };
}
const calls = (...c) => () => ({ content: '', toolCalls: c.map(([name, args], i) => ({ id: `${name}${i}${Math.random()}`, name, args })) });
const says = (t) => () => ({ content: t, toolCalls: [] });

test('the turn loop: read after the step, and asked about once when the open task list was left as it was', async () => {
  const msg = [{ kind: 'message', text: 'Add a dark mode' }];
  const a = loopHost({ replies: [calls(['read_file', { path: 'a' }]), calls(['read_file', { path: 'b' }]), says('Done.'), says('Really done.')], steer: { 1: msg }, todos: ['Make the footer'] });
  await a.run();
  assert.deepEqual(a.delivered.map((x) => x.text), ['Add a dark mode']);
  assert.equal(a.nudges.filter((n) => n === NUDGE.added(['Add a dark mode'])).length, 1, 'once');
  assert.match(a.nudges.join(), /Your task list has not changed since/);
  const b = loopHost({ replies: [calls(['read_file', { path: 'a' }]), calls(['todo_write', { todos: [] }]), says('Done.')], steer: { 1: msg }, todos: ['Make the footer'] });
  await b.run();
  assert.equal(b.nudges.length, 0, 'the list was written since: nothing to ask');
  const c = loopHost({ replies: [calls(['read_file', { path: 'a' }]), says('Done.')], steer: { 1: msg } });
  await c.run();
  assert.equal(c.nudges.length, 0, 'no open list: nothing to compare with');
  const also = { also: { asked: ['x'], at: 0, listed: true } };
  assert.equal(addedDue({ mode: 'agent', canTools: true, tools: ['todo_write'] }, [{ name: 'todo_write', ok: false }], also), true, 'a write that failed does not count');
  assert.equal(addedDue({ mode: 'chat', canTools: true, tools: ['todo_write'] }, [], also), false);
});

// A stand-in Ollama: answer(messages, n) gives the reply to its nth request (text, or a list of [tool, arguments]).
async function mockOllama(answer) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'fake:1b', capabilities: ['completion', 'tools'] }] })); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 32768 } })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body); seen.push(b);
      const a = await answer(b.messages, seen.length);
      res.setHeader('content-type', 'application/x-ndjson');
      const message = { role: 'assistant', content: typeof a === 'string' ? a : '', ...(typeof a === 'string' ? {} : { tool_calls: a.map(([name, args]) => ({ function: { name, arguments: args } })) }) };
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}
function cliEnv(name, url, extra = {}) {
  const home = dir(name, 'home'); const data = dir(name, 'data'); const ws = dir(name, 'ws'); const obs = dir(name, 'obs', 'obsidian');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, permissionPreset: 'all', aiBranches: false, projectsSeeded: true }));
  return { ws, data, obs, env: { ...process.env, ...quiet, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: dir(name, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.dirname(obs), COMEDY_OBSIDIAN_APP: 'missing', NO_COLOR: '1', ...extra } };
}

test('the terminal: a line typed while a job runs reaches it after the step', { timeout: 120000 }, async () => {
  const sleep = `"${process.execPath}" -e "setTimeout(()=>console.log('slept'),2500)"`;
  const { seen, url } = await mockOllama((m) => {
    if (!m.some((x) => x.role === 'tool')) return [['run_command', { command: process.platform === 'win32' ? `& ${sleep}` : sleep }]];
    return m.some((x) => String(x.content).includes('also write the footer')) ? 'Header and footer are done.' : 'Only the header is done.';
  });
  const { env, ws } = cliEnv('live', url, { COMEDY_STDIN_LIVE: '1' });
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '--dir', ws, '--model', 'ollama:fake:1b', '--perm', 'turbo'], { cwd: ws, env, windowsHide: true });
  closers.push(() => child.kill());
  let out = ''; let typed = false; let left = false;
  child.stdout.on('data', (d) => {
    out += d;
    if (!typed && /run_command/.test(out)) { typed = true; child.stdin.write('also write the footer\n'); }
    if (!left && /footer are done|header is done/.test(out)) { left = true; child.stdin.write('/exit\n'); }
  });
  child.stdin.write('build the header of the page\n');
  await new Promise((resolve) => child.on('close', resolve));
  assert.match(out, /Sent: the AI reads this after the step it is on/);
  assert.match(out, /Header and footer are done/, out.slice(-1500));
  const last = seen.findLast((b) => b.messages.some((x) => x.role === 'tool')).messages;
  const at = last.findIndex((x) => String(x.content).includes('[New message from the user, sent while you worked'));
  assert.ok(at > last.findIndex((x) => x.role === 'tool'), 'after the result of the step that ran');
  assert.equal(last.filter((x) => x.role === 'user' && x.content === 'also write the footer').length, 0, 'not also sent as a message of its own');
});

// ---------------------------------------------------------------- questions in an IDE
function acpClient(script) {
  const sent = []; const waiters = []; const lines = []; let child;
  const spawnImpl = (cmd, args) => {
    child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), args });
    child.kill = () => child.emit('exit', 0);
    const out = (ev) => child.stdout.write(`${JSON.stringify(ev)}\n`);
    setImmediate(() => out({ type: 'system', subtype: 'init', session_id: 'chat-1' }));
    readline.createInterface({ input: child.stdin }).on('line', (l) => { const j = JSON.parse(l); lines.push(j); script(j, out); });
    return child;
  };
  const send = (m) => { sent.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); } };
  const agent = createAcpAgent({ cliPath: 'cli.js', nodePath: 'node', log: () => {}, dataDir: '', listModels: async () => ({ models: [] }), spawnImpl, send });
  const wait = (t) => { const hit = sent.find(t); return hit ? Promise.resolve(hit) : new Promise((resolve) => waiters.push({ test: t, resolve })); };
  let n = 0;
  const call = (method, params) => { const id = ++n; agent.handle(JSON.stringify({ jsonrpc: '2.0', id, method, params })); return wait((m) => m.id === id && !m.method); };
  return { agent, wait, call, lines, args: () => child.args };
}

test('an IDE: the AI asks with a list of answers, and a prompt sent while it works joins the job', { timeout: 20000 }, async () => {
  const c = acpClient((j, out) => {
    if (j.type === 'user') out({ type: 'question_request', id: 'q1', questions: [{ question: 'Which color?', options: [{ label: 'Pink', description: 'Matches', recommended: true }, { label: 'Gray' }] }, { question: 'Which size?', options: [{ label: 'Big' }, { label: 'Small' }] }] });
    if (j.type === 'control' && j.subtype === 'steer') { out({ type: 'assistant', text: 'ok' }); out({ type: 'result', subtype: 'turn', result: 'ok' }); }
  });
  await c.call('initialize', { protocolVersion: 1 });
  const { result } = await c.call('session/new', { cwd: tmp, mcpServers: [] });
  const prompt = (text) => c.call('session/prompt', { sessionId: result.sessionId, prompt: [{ type: 'text', text }] });
  const first = prompt('go');
  const pick = async (title, name) => {
    const r = await c.wait((m) => m.method === 'session/request_permission' && m.params.toolCall.title === title);
    const o = r.params.options.find((x) => x.name.startsWith(name));
    c.agent.handle(JSON.stringify({ jsonrpc: '2.0', id: r.id, result: { outcome: { outcome: 'selected', optionId: o.optionId } } }));
    return r;
  };
  const r = await pick('Which color?', 'Pink');
  assert.deepEqual(r.params.options.map((o) => o.name), ['Pink (recommended)', 'Gray', 'Something Else…']);
  assert.match(JSON.stringify(r.params.toolCall.content), /Pink: Matches/);
  await pick('Which size?', 'Small');
  for (let i = 0; i < 100 && !c.lines.some((l) => l.type === 'question_response'); i++) await new Promise((x) => setTimeout(x, 20));
  assert.deepEqual(c.lines.find((l) => l.type === 'question_response'), { type: 'question_response', id: 'q1', answers: ['Pink', 'Small'] });
  assert.ok(c.args().join(' ').includes('--question-prompt-tool stdio'));
  const second = prompt('and a footer');
  assert.deepEqual([(await first).result, (await second).result], [{ stopReason: 'end_turn' }, { stopReason: 'end_turn' }], 'the same job answers both');
  assert.deepEqual(c.lines.find((l) => l.subtype === 'steer'), { type: 'control', subtype: 'steer', kind: 'message', content: 'and a footer' });
});

// ---------------------------------------------------------------- a program that isn't there
test('GitHub CLI: signing in without a terminal gives the code, and says how it ended', { timeout: 20000 }, async () => {
  const gh = path.join(dir('gh'), 'gh.mjs'); const flag = path.join(tmp, 'gh', 'entered');
  fs.writeFileSync(gh, `import fs from 'node:fs';
if (process.argv.slice(2).join(' ') !== 'auth login --hostname github.com --git-protocol https --web') { console.error('bad args'); process.exit(3); }
console.error('! First copy your one-time code: ABCD-1234\\nOpen this URL to continue in your web browser: https://github.com/login/device');
const flag = ${JSON.stringify(flag)};
setInterval(() => { let said = ''; try { said = fs.readFileSync(flag, 'utf8'); } catch { return; } if (said) process.exit(said === 'ok' ? 0 : 1); }, 30);`);
  const start = (onDone) => startGhLogin({ bin: process.execPath, pre: [gh], onDone });
  let ended; const over = new Promise((resolve) => { ended = resolve; });
  assert.deepEqual(await start(ended), { status: 'waiting', code: 'ABCD-1234', url: 'https://github.com/login/device', error: '' });
  assert.equal((await start(() => {})).code, 'ABCD-1234', 'asked again: the same one');
  fs.writeFileSync(flag, 'ok');
  assert.equal((await over).status, 'done');
  assert.equal(ghLoginStatus().status, 'done');
  fs.writeFileSync(flag, 'no');
  assert.equal((await new Promise((resolve) => { start(resolve); })).status, 'failed');
  fs.rmSync(flag);
  await start(() => {}); stopGhLogin();
  assert.equal(ghLoginStatus().status, 'none');
  // The app asks on the step's own card, once a turn, and only then runs it again.
  assert.match(read('public/app.js'), /r\?\.code === 'GH_CLI_SETUP_REQUIRED' && !s\.subagent && !s\.automation && !run\.ghAsked/);
  assert.match(read('server.js'), /e\?\.code === 'GH_CLI_SETUP_REQUIRED' \? \{ code: e\.code/);
});

test('a note in the terminal: without Obsidian it asks (no is no), with one vault it is used', { timeout: 90000 }, async () => {
  const run = (o, text) => output(spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', text, '--model', 'ollama:fake:1b', '--perm', 'turbo', '-C', o.ws], { env: o.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  const a = await mockOllama(() => 'never asked'); const none = cliEnv('note-none', a.url);
  const out = await run(none, 'create a note about watering tomatoes');
  assert.match(out, /Obsidian isn't installed on this PC/);
  assert.match(out, /no note was made/);
  assert.equal(a.seen.length, 0, 'no model call: there is nowhere to put it');
  const b = await mockOllama((m) => (m.some((x) => x.role === 'tool') ? 'Saved.' : [['note_create', { title: 'Watering Tomatoes', content: '## When\n- Mornings.' }]]));
  const one = cliEnv('note-one', b.url, { COMEDY_OBSIDIAN_APP: 'here' });
  const vault = dir('note-one', 'My Vault'); fs.mkdirSync(path.join(vault, '.obsidian'));
  fs.writeFileSync(path.join(one.obs, 'obsidian.json'), JSON.stringify({ vaults: { a: { path: vault, ts: 1 } } }));
  const said = await run(one, 'create a note about watering tomatoes');
  assert.match(said, /Notes go to your Obsidian vault My Vault/);
  assert.ok(fs.existsSync(path.join(vault, 'Watering Tomatoes.md')), said.slice(-800));
  assert.equal(JSON.parse(fs.readFileSync(path.join(one.data, 'settings.json'), 'utf8')).obsidianVault, vault);
  // "Can you make notes?" is a question, not a note.
  const c = await mockOllama(() => 'Yes, I can.');
  assert.match(await run(cliEnv('note-ask', c.url), 'can you make notes in Obsidian?'), /Yes, I can/);
});

test('Obsidian on a Mac and on Linux: not there unless something says so', { skip: process.platform === 'win32' && 'the Windows check is its own' }, async () => {
  const code = `const o = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib/obsidian.js')).href)}); console.log(await o.obsidianInstalled(true));`;
  const env = { ...process.env, COMEDY_OBSIDIAN_APP: '', COMEDY_SETUP_HOME: dir('nohome'), COMEDY_OBSIDIAN_DATA_BASE: dir('noobs'), PATH: '' };
  assert.equal((await output(spawn(process.execPath, ['--input-type=module', '-e', code], { env }))).trim(), 'false');
});

test('REA is installed before Go, the .NET SDK and Java', { timeout: 60000 }, async () => {
  const closed = `http://127.0.0.1:${await freePort()}`; const npm = path.join(dir('npm'), 'npm.mjs'); fs.writeFileSync(npm, 'process.exit(1);');
  const code = `const t = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib/codetools.js')).href)}); const r = await t.ensureCodeTools(${JSON.stringify(dir('tools'))}, { only: ['go', 'java', 'rea'] }); console.log(JSON.stringify((r.results || []).map((x) => x.id)));`;
  const env = { ...process.env, APPDATA: dir('appdata'), HOME: dir('bare'), USERPROFILE: dir('bare'), npm_config_prefix: dir('prefix'), REA_AGENTS_DIR: '', COMEDY_NPM: npm, COMEDY_GO_DL: closed, COMEDY_ADOPTIUM: closed, COMEDY_NODE_DL: closed };
  const out = (await output(spawn(process.execPath, ['--input-type=module', '-e', code], { env }))).trim();
  const order = JSON.parse(out.split('\n').pop());
  if (order.includes('rea')) assert.equal(order[0], 'rea', out); // (a PC that has REA in a system folder installs none)
});

// ---------------------------------------------------------------- the chat list
test('tags come off one chat or several, and the list offers it, a fork, the archive and Restore all', { timeout: 60000 }, async () => {
  const port = await freePort(); const data = dir('srv', 'data'); const home = dir('srv', 'home'); fs.mkdirSync(path.join(data, 'sessions'));
  const chat = (id, tags) => fs.writeFileSync(path.join(data, 'sessions', `${id}.json`), JSON.stringify({ id, title: id, created: 1, updated: 5, tags, messages: [{ id: 'u', role: 'user', content: 'hi', ts: 1 }] }));
  chat('a', ['Work', 'home']); chat('b', ['work']); chat('c', ['home']);
  const env = { ...process.env, ...quiet, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_LEGACY_DATA: path.join(tmp, 'none'), COMEDY_OUTPUT_DIR: dir('srv', 'out'), COMEDY_OBSIDIAN_DATA_BASE: dir('srv', 'obs'), USERPROFILE: home, HOME: home };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: 'ignore', windowsHide: true });
  closers.push(() => child.kill());
  const headers = { 'x-comedy': '1', 'content-type': 'application/json' };
  const api = async (p, body) => (await fetch(`http://127.0.0.1:${port}${p}`, { headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) })).json();
  for (const end = Date.now() + 25000; ;) {
    try { await api('/api/info'); break; } catch { if (Date.now() > end) throw new Error('the server did not start'); await new Promise((r) => setTimeout(r, 120)); }
  }
  const r = await api('/api/sessions/bulk', { ids: ['a', 'b', 'c'], action: 'untag', tag: '#WORK' });
  assert.deepEqual(r.results.map((x) => x.tags), [['home'], [], ['home']], 'in any capitals, with or without #');
  assert.match((await api('/api/sessions/bulk', { ids: ['a'], action: 'untag', tag: ' ' })).error, /tag is empty/, 'an empty name removes nothing');
  assert.deepEqual((await api('/api/sessions/bulk', { ids: ['a'], action: 'untag' })).results[0].tags, [], 'no tag named: all of them');
  assert.equal((await api('/api/sessions/a')).updated, 5, 'it stays where it is in the list');
  await api('/api/trash', { action: 'put', ids: ['a', 'b'] });
  assert.deepEqual((await api('/api/trash', { action: 'restore', all: true })).results.map((x) => x.chat.id).sort(), ['a', 'b']);
  assert.equal((await api('/api/github/cli/login')).status, 'none');
  const app = read('public/app.js'); const html = read('public/index.html');
  assert.ok(html.indexOf('id="archive-slot"') > 0 && html.indexOf('id="archive-slot"') < html.indexOf('id="trash-slot"'), 'the archive is above Recently deleted');
  assert.match(app, /\{ label: 'Fork', run: \(\) => forkById\(id\) \}/);
  assert.match(app, /label: T\('Remove All Tags'\)/);
  assert.match(read('public/trashview.js'), /data-tr-back[\s\S]*trashCall\(ctx, 'restore', null\)/);
});

// ---------------------------------------------------------------- roadmap 53 to 61 and 90
test('Settings: a setting is found by its title, what it explains, its page or what is behind its button', () => {
  const list = [
    { tab: 'general', id: 's-keys', title: 'Keyboard Shortcuts', help: '', more: 'hotkey' },
    { tab: 'permissions', id: 's-dl', title: 'Download Guard', help: 'Always ask before downloading', more: '' },
    { tab: 'general', id: 's-upd', title: 'Check for updates', help: 'Looks for a download', more: '' },
    { tab: 'models', id: 's-x', title: 'Clé API', help: '', more: '' },
  ];
  const page = { general: 'General', permissions: 'Permissions', models: 'Models & Keys' };
  const ids = (q) => findSettings(list, q, (t) => page[t]).map((x) => x.id);
  assert.deepEqual(ids('download'), ['s-dl', 's-upd'], 'titles first');
  assert.deepEqual(ids('hotkey'), ['s-keys']);
  assert.deepEqual(ids('cle'), ['s-x'], 'without the accent');
  assert.deepEqual(ids('permissions guard'), ['s-dl']);
  assert.deepEqual(ids('zzz'), []);
  assert.deepEqual(ids('  '), []);
});

test('models are picked from a list, and one that is off for now stays picked', () => {
  const models = [{ provider: 'ollama', name: 'a:1b' }, { provider: 'openrouter', name: 'x/<y>' }];
  assert.equal(refOf(models[0]), 'ollama:a:1b');
  assert.deepEqual(refsIn(' a:b ,, c:d '), ['a:b', 'c:d']);
  const html = modelOptions(models, 'lmstudio:gone', { none: 'None', gone: 'not now', groupName: (p) => p.toUpperCase() });
  assert.match(html, /^<option value="">None<\/option><option value="lmstudio:gone" selected[^>]*>lmstudio:gone \(not now\)/);
  assert.match(html, /<optgroup label="OLLAMA"/);
  assert.match(html, /x\/&lt;y&gt;/);
  assert.match(modelOptions(models, 'ollama:a:1b'), /value="ollama:a:1b"[^>]* selected/);
});

test('Browse for an SSH key asks for a file', () => {
  const mac = pickCommands({ title: 'T', start: '/a', platform: 'darwin', file: true })[0][1];
  assert.ok(mac.includes('return POSIX path of (choose file with prompt (item 1 of argv) default location (POSIX file (item 2 of argv)) invisibles true)'));
  for (const l of mac) { assert.doesNotMatch(l, /choose folder/); assert.equal((l.match(/\(/g) || []).length, (l.match(/\)/g) || []).length, l); }
  const [zenity, kde] = pickCommands({ title: 'T', platform: 'linux', env: { DISPLAY: ':0' }, file: true });
  assert.ok(!zenity[1].includes('--directory'));
  assert.ok(kde[1].includes('--getopenfilename'));
});

test('memories: searched, filtered, newest first, and the ones always included all go along', () => {
  const list = [{ id: '1', text: 'Name is Sam', category: 'fact', created: 1 }, { id: '2', text: 'Uses tabs', category: 'preference', created: 3, project: 'C:\\w\\site\\' }, { id: '3', text: 'Likes café', category: 'preference', created: 2 }];
  const pick = (f) => filterMemories(list, f).map((i) => list[i].id);
  assert.deepEqual(pick({}), ['2', '3', '1']);
  assert.deepEqual(pick({ q: 'cafe' }), ['3']);
  assert.deepEqual(pick({ kind: 'preference' }), ['2', '3']);
  assert.deepEqual(pick({ where: 'every' }), ['3', '1']);
  assert.deepEqual(pick({ where: 'c:/w/site' }), ['2']);
  assert.equal(memoryProjects([...list, { text: 'x', project: 'c:/w/SITE' }]).length, 1);
  assert.equal(alwaysIncluded(list[0]), true, 'a name counts by itself');
  assert.equal(toggleAlways(list[0]).core, false);
  assert.equal(alwaysIncluded(toggleAlways(list[2])), true);
  const many = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, text: `thing number ${i}`, category: 'fact', core: true, created: i }));
  assert.equal(rankMemoriesBM25(many, 'nothing alike').core.length, 7, 'more than the four that count by themselves');
});

test('the Tools tab: by source, ready or not, what is missing with the reason in words', () => {
  const items = [
    { name: 'read_file', description: 'Read a text file. More.', loaded: true }, { name: 'github_prs', description: 'x', hint: 'pull requests' },
    { name: 'rea_open', description: 'Open', source: { kind: 'rea' } }, { name: 'mcp_a_b', description: 'b', source: { kind: 'mcp', name: 'alpha', plugin: 'P' } },
  ];
  const s = toolSources({ items, off: [{ name: 'web_search', why: 'web search is off in Settings' }], servers: [{ name: 'beta', state: 'failed' }], about: { web_search: { description: 'Search the web' } } });
  assert.deepEqual(s.map((x) => [x.id, x.total]), [['built-in', 2], ['rea:', 1], ['mcp:alpha', 1], ['mcp:beta', 0]]);
  assert.equal(toolTotal(s), 4, 'one that is not here does not count');
  assert.equal(s[3].down, 'failed');
  assert.deepEqual(s[0].parts.map((p) => p.key), ['files', 'web', 'github']);
  assert.deepEqual(s[0].parts[0].tools[0], { name: 'read_file', about: 'Read a text file', full: 'Read a text file. More.', ready: true, why: '' });
  assert.deepEqual(searchTools(s, 'pull request').flatMap((x) => x.parts.flatMap((p) => p.tools.map((t) => t.name))), ['github_prs']);
  assert.equal(searchTools(s, ''), s);
  assert.equal(whyText('not in Chat Mode'), 'not in Chat Mode');
  assert.equal(whyText('it needs a project folder'), 'needs a project folder');
  for (const [k] of TOOL_GROUPS) assert.ok(GROUP_TITLES[k], k);
  // Every reason the app gives has words for the screen, in the app's texts.
  const src = read('public/app.js'); const body = src.slice(src.indexOf('function toolsOff('), src.indexOf('// find_tool with no words'));
  const texts = new Set(read('scripts/i18n/en.txt').split('\n').map((l) => l.replace(/^\d+\t/, '')));
  const reasons = [...body.matchAll(/[?:] '([a-z][^']+)'/g)].map((m) => m[1]).filter((x) => / /.test(x));
  assert.ok(reasons.length > 9, String(reasons.length));
  for (const r of reasons) assert.ok(texts.has(whyText(r)), `"${r}" → "${whyText(r)}"`);
});

test('automations: days of the week, cron in words, and a time limit of their own', () => {
  assert.equal(weeklyCron([3, 1, 1], '09:05'), '5 9 * * 1,3');
  assert.deepEqual(weeklyOf('5 9 * * 1,3'), { days: [1, 3], time: '09:05' });
  assert.deepEqual(weeklyOf('0 9 * * MON-FRI').days, [1, 2, 3, 4, 5]);
  for (const c of ['0 9 * * *', '*/5 * * * *', '0 9 1 * 1', '0 9 * 5 1', 'x']) assert.equal(weeklyOf(c), null, c);
  assert.deepEqual(cronMeaning('0 9 * * *'), { kind: 'daily', time: '09:00' });
  assert.deepEqual(cronMeaning('30 7 * * 0,6'), { kind: 'weekly', days: [0, 6], time: '07:30' });
  assert.deepEqual(cronMeaning('0 8 1,15 * *'), { kind: 'monthly', dates: [1, 15], time: '08:00' });
  assert.deepEqual(cronMeaning('*/15 * * * *'), { kind: 'minutes', n: 15 });
  assert.deepEqual(cronMeaning('0 */6 * * *'), { kind: 'hours', n: 6, at: 0 });
  assert.deepEqual(cronMeaning('5 * * * *'), { kind: 'hours', n: 1, at: 5 });
  for (const c of ['*/7 * * * *', '0 9-17 * * *', '0 9 1 * 1', '0 9 * 1 *', 'nope']) assert.equal(cronMeaning(c), null, c);
  const t = new Date(nextRun({ every: 'cron', cron: weeklyCron([1], '09:00'), lastRun: +new Date(2026, 11, 18, 12) }));
  assert.deepEqual([t.getDay(), t.getHours(), t.getDate()], [1, 9, 21]);
  assert.deepEqual([undefined, 0, -5, 'x', 60, 5000].map((limitMin) => limitMinutes({ limitMin })), [30, 30, 30, 30, 60, 720]);
  const server = read('server.js');
  assert.match(server, /limitMinutes\(a\) \* 60 \* 1000/);
  assert.match(server, /\['--effort', a\.think\]/);
  assert.match(read('public/app.js'), /showNotification\(\{ title: ok \?/);
});

test('shortcuts: tooltips and /help read the keys the user has now', () => {
  const app = read('public/app.js');
  assert.match(app, /syncKeyTips\(\); toast\(T\('Saved'\)\)/);
  assert.doesNotMatch(app, /Ctrl\+N new chat · Ctrl\+K search/);
  for (const a of ['modelMenu', 'switchMode', 'copyReply', 'paneTasks', 'paneArtifacts', 'paneAgents', 'paneTerms', 'paneFiles', 'paneBrowser']) assert.match(app, new RegExp(`\\n  ${a}: \\{ label: '`), a);
  const keys = [...app.slice(app.indexOf('const KEY_ACTIONS'), app.indexOf('if (MAC) { KEY_ACTIONS')).matchAll(/key: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, keys.length, 'no two actions start on the same keys');
});
