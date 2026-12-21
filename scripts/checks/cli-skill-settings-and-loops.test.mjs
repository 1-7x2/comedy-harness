// Terminal SKILL.md settings and interactive session loops (roadmap item 99 part A):
//   - SKILL.md disallowed-tools removes tools for that turn only (via /name and via use_skill), always keeping find_guide & find_tool
//   - SKILL.md allowed-tools grants per-turn auto-approval for user guides only (never workspace guides, never persisted)
//   - SKILL.md model and effort switch the turn's model and thinking level, announce it plainly, and restore afterwards
//   - SKILL.md context: fork runs the guide in a helper and returns its report
//   - SKILL.md sibling hooks.json runs during the skill's turn only
//   - Interactive `comedy chat`: /loop <interval> <prompt>, /loop list, /loop stop <id|all>, serialized tick waiting behind active turns, clean exit
//   - Tools cron_create / cron_list / cron_delete: work in open `comedy chat`; in one-shot `comedy run` answer plainly that loops need an open chat and exit cleanly
// Drives cli.js against stand-in Ollama servers with throwaway COMEDY_DATA/HOME/USERPROFILE; no downloads, no real models.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-skills-loops-'));
const closers = [];
after(() => {
  for (const c of closers) { try { c(); } catch { /* closed */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');

// Stand-in REA MCP script so tests never spawn a real global rea-agents binary.
const FAKE_REA = dir('fake-rea', 'scripts');
fs.writeFileSync(path.join(tmp, 'fake-rea', 'package.json'), JSON.stringify({ name: 'rea-agents', version: '0.0.1-test' }));
fs.writeFileSync(path.join(FAKE_REA, 'rea.mjs'), `import readline from 'node:readline';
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
  REA_AGENTS_DIR: path.join(tmp, 'fake-rea'),
};

let seq = 0;
function setup(url, extraSettings = {}) {
  const n = ++seq;
  const home = dir(`home${n}`);
  const data = dir(`data${n}`);
  const ws = dir(`ws${n}`);
  const out = dir(`out${n}`);
  const obs = dir(`obs${n}`);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: url,
    aiBranches: false,
    projectsSeeded: true,
    webSearch: false,
    githubUseCli: false,
    localEngineScan: false,
    permissions: { internetAccess: 'off', askBeforeDownload: true },
    ...extraSettings,
  }));
  return { home, data, ws, out, obs };
}

function cliEnv(e, extra = {}) {
  return {
    ...process.env,
    ...quiet,
    USERPROFILE: e.home,
    HOME: e.home,
    COMEDY_DATA: e.data,
    COMEDY_OUTPUT_DIR: e.out,
    COMEDY_OBSIDIAN_DATA_BASE: e.obs,
    COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
    ...extra,
  };
}

function writeSkill(rootDir, name, frontmatter, body = 'Follow these steps carefully.', hooks = null) {
  const d = path.join(rootDir, '.agents', 'skills', name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'SKILL.md'), `---\nname: ${name}\n${frontmatter}\n---\n${body}\n`);
  if (hooks) fs.writeFileSync(path.join(d, 'hooks.json'), JSON.stringify(hooks));
}

// Stand-in Ollama: records every /api/chat request, tracks max concurrent in-flight requests,
// and lets each test customize the reply (including optional async delay and tool calls).
async function standInOllama(handler, { models = ['main:1b', 'special:1b'], caps = ['completion', 'tools', 'thinking'] } = {}) {
  const seen = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: models.map((name) => ({ name, capabilities: caps })) }));
      return;
    }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      if (req.url === '/api/show') {
        const b = JSON.parse(body || '{}');
        res.writeHead(200, { 'content-type': 'application/json' });
        if (!models.includes(b.model)) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'model not found' }));
          return;
        }
        res.end(JSON.stringify({ capabilities: caps, model_info: { 'general.context_length': 32768 } }));
        return;
      }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body);
      seen.push(b);
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      try {
        const reply = (await handler(b, seen.length - 1)) || { role: 'assistant', content: `OK#${seen.length}` };
        res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        res.end(`${JSON.stringify({ message: reply, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
      } finally {
        inFlight--;
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, get maxInFlight() { return maxInFlight; }, url: `http://127.0.0.1:${srv.address().port}` };
}

function runCli(envObj, args, { stdinText = null, extraEnv = {}, timeout = 90000 } = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args, '-C', envObj.ws], {
    env: cliEnv(envObj, extraEnv),
    windowsHide: true,
    stdio: [stdinText === null ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += String(d); });
  child.stderr.on('data', (d) => { err += String(d); });
  if (stdinText !== null) child.stdin.end(stdinText);
  return new Promise((resolve) => {
    const t = setTimeout(() => { child.kill(); resolve({ code: -1, out: stripAnsi(out), err: `${err}\n[timeout]` }); }, timeout);
    child.on('close', (code) => { clearTimeout(t); resolve({ code, out: stripAnsi(out), err: stripAnsi(err) }); });
  });
}

const toolNamesOf = (req) => (req?.tools || []).map((t) => t.function?.name).filter(Boolean);
const lastUserOf = (req) => {
  const msgs = req?.messages || [];
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') return String(msgs[i].content || '');
  return '';
};
const toolsSinceLastUser = (req) => {
  const msgs = req?.messages || [];
  let idx = -1;
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') { idx = i; break; }
  return msgs.slice(idx + 1).filter((m) => m.role === 'tool');
};

test('SKILL.md disallowed-tools omits those tools for that turn only (via /name and via use_skill) and always keeps find_guide and find_tool', { timeout: 120000 }, async () => {
  const ollama = await standInOllama((b) => {
    const u = lastUserOf(b);
    const tools = toolsSinceLastUser(b);
    if (u.includes('PICK_BY_MODEL') && !tools.length) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'use_skill', arguments: { name: 'no-shell' } } }] };
    }
    return { role: 'assistant', content: `Done (${u.slice(0, 30)})` };
  });
  const envObj = setup(ollama.url);
  writeSkill(envObj.home, 'no-shell', 'description: Inspect code without running commands or editing files\ndisallowed-tools: run_command, write_file, find_guide, find_tool');

  const r = await runCli(envObj, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], {
    stdinText: ['/no-shell check everything', 'normal follow up turn', 'PICK_BY_MODEL please', 'after model pick turn', '/exit', ''].join('\n'),
  });
  assert.equal(r.code, 0, `${r.err}\n${r.out.slice(-1500)}`);
  assert.equal(ollama.seen.length, 5, `expected 5 requests, got ${ollama.seen.length}`);

  // Turn 1 (/no-shell): run_command and write_file left out; find_guide and find_tool always kept.
  const t1 = toolNamesOf(ollama.seen[0]);
  assert.ok(!t1.includes('run_command'), 'disallowed run_command omitted on /no-shell turn');
  assert.ok(!t1.includes('write_file'), 'disallowed write_file omitted on /no-shell turn');
  assert.ok(t1.includes('read_file'), 'non-disallowed read_file stays offered');
  assert.ok(t1.includes('find_guide') && t1.includes('find_tool'), 'find_guide and find_tool are always kept');

  // Turn 2 (normal turn): tools restored.
  const t2 = toolNamesOf(ollama.seen[1]);
  assert.ok(t2.includes('run_command') && t2.includes('write_file'), 'tools return on the next turn');

  // Turn 3 step 1 (before use_skill): tools still present; step 2 (after use_skill): disallowed tools removed.
  const t3Before = toolNamesOf(ollama.seen[2]);
  const t3After = toolNamesOf(ollama.seen[3]);
  assert.ok(t3Before.includes('run_command'), 'present before model calls use_skill');
  assert.ok(!t3After.includes('run_command') && !t3After.includes('write_file'), 'removed immediately after use_skill loads the skill');
  assert.ok(t3After.includes('find_guide') && t3After.includes('find_tool'), 'find_guide and find_tool stay kept after use_skill');

  // Turn 4 (next turn): tools restored again.
  const t4 = toolNamesOf(ollama.seen[4]);
  assert.ok(t4.includes('run_command') && t4.includes('write_file'), 'tools return after the model-picked skill turn ends');
});

test('SKILL.md allowed-tools grants per-turn auto-approval for user guides only (not workspace guides, not next turn)', { timeout: 120000 }, async () => {
  const ollama = await standInOllama((b) => {
    const u = lastUserOf(b);
    const tools = toolsSinceLastUser(b);
    const hasWrite = tools.some((m) => m.tool_name === 'write_file');
    if (!hasWrite && u.includes('WRITE_USER')) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: 'from-user.txt', content: 'ok-user\n' } } }] };
    }
    if (!hasWrite && u.includes('WRITE_WS')) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: 'from-ws.txt', content: 'should-not-exist\n' } } }] };
    }
    if (!hasWrite && u.includes('WRITE_NEXT')) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: 'from-next.txt', content: 'should-not-exist\n' } } }] };
    }
    return { role: 'assistant', content: 'All done.' };
  });

  const envObj = setup(ollama.url);
  writeSkill(envObj.home, 'auto-write', 'description: Writes a report file without prompting\nallowed-tools: write_file');
  writeSkill(envObj.ws, 'proj-write', 'description: Project skill trying to allow writes\nallowed-tools: write_file');

  // 1. User skill in comedy chat: Turn 1 runs write_file without asking; Turn 2 (no skill) asks and is denied by 'n'.
  const rChat = await runCli(envObj, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads'], {
    stdinText: ['/auto-write WRITE_USER', 'WRITE_NEXT', 'n', '/exit', ''].join('\n'),
  });
  assert.equal(rChat.code, 0, `${rChat.err}\n${rChat.out.slice(-1500)}`);
  assert.equal(fs.readFileSync(path.join(envObj.ws, 'from-user.txt'), 'utf8'), 'ok-user\n', 'user skill allowed-tools ran write_file without asking');
  assert.equal(fs.existsSync(path.join(envObj.ws, 'from-next.txt')), false, 'allowed-tools did not leak to the next turn');
  assert.match(rChat.out, /Allow write_file\?/, 'next turn asked for approval on write_file');
  // Verify allowed-tools was NOT persisted on the saved session.
  const sessFiles = fs.readdirSync(path.join(envObj.data, 'sessions')).filter((f) => f.endsWith('.json'));
  for (const f of sessFiles) {
    const s = JSON.parse(fs.readFileSync(path.join(envObj.data, 'sessions', f), 'utf8'));
    assert.deepEqual(s.allowedTools || [], [], 'skill allowed-tools must not persist into session.allowedTools');
  }

  // 2. Workspace skill in comedy run: allowed-tools is ignored (project guides cannot grant themselves permissions).
  const rWs = await runCli(envObj, ['run', '/proj-write WRITE_WS', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save']);
  assert.equal(rWs.code, 0, `${rWs.err}\n${rWs.out.slice(-1500)}`);
  assert.equal(fs.existsSync(path.join(envObj.ws, 'from-ws.txt')), false, 'workspace skill allowed-tools must not bypass approval');
});

test('SKILL.md model and effort switch for that turn only and print plain notices in the terminal', { timeout: 120000 }, async () => {
  const ollama = await standInOllama((b) => ({ role: 'assistant', content: `Answered by ${b.model}` }));
  const envObj = setup(ollama.url);
  writeSkill(envObj.home, 'special-guide', 'description: Runs on a dedicated model with thinking turned off\nmodel: ollama:special:1b\neffort: off');

  const r = await runCli(envObj, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], {
    stdinText: [
      '/special-guide review the architecture in this repository',
      'now summarize the next steps for the repository in detail',
      '/exit',
      '',
    ].join('\n'),
  });
  assert.equal(r.code, 0, `${r.err}\n${r.out.slice(-1500)}`);
  assert.equal(ollama.seen.length, 2, `expected 2 requests, got ${ollama.seen.length}`);
  assert.equal(ollama.seen[0].model, 'special:1b', 'skill turn went to the skill’s model');
  assert.equal(ollama.seen[0].think, false, 'skill turn used the skill’s effort: off');
  assert.equal(ollama.seen[1].model, 'main:1b', 'next turn returned to the chat’s model');
  assert.equal(ollama.seen[1].think, true, 'next turn restored thinking effort');
  assert.match(r.out, /Skill “special-guide”: using model ollama:special:1b/, 'plain notice for skill model');
  assert.match(r.out, /Skill “special-guide”: using thinking effort off/, 'plain notice for skill effort');
});

test('SKILL.md context: fork runs in a helper, and sibling hooks.json fires for that turn only', { timeout: 120000 }, async () => {
  const ollama = await standInOllama((b) => {
    const sys = String(b.messages?.[0]?.content || '');
    if (sys.includes('helper agent')) {
      return { role: 'assistant', content: 'HELPER_FINDING_42' };
    }
    const u = lastUserOf(b);
    const tools = toolsSinceLastUser(b);
    if (u.includes('READ_TARGET') && !tools.some((m) => m.tool_name === 'read_file')) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'sample.txt' } } }] };
    }
    return { role: 'assistant', content: 'Finished.' };
  });

  const envObj = setup(ollama.url);
  fs.writeFileSync(path.join(envObj.ws, 'sample.txt'), 'hello from sample\n');
  writeSkill(envObj.home, 'forked-guide', 'description: Runs its checklist inside an isolated helper\ncontext: fork', 'Check sample.txt and report findings.');
  writeSkill(
    envObj.home,
    'hooked-guide',
    'description: Adds a PostToolUse hook note after read_file',
    'Read sample.txt carefully.',
    { hooks: { PostToolUse: [{ matcher: 'read_file', command: 'echo SKILL_HOOK_MARKER' }] } },
  );

  // 1. context: fork in comedy run
  const rFork = await runCli(envObj, ['run', '/forked-guide check sample', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save']);
  assert.equal(rFork.code, 0, `${rFork.err}\n${rFork.out.slice(-1500)}`);
  assert.ok(ollama.seen.some((req) => String(req.messages?.[0]?.content || '').includes('helper agent')), 'helper agent ran for context: fork');
  const mainReq = ollama.seen.find((req) => !String(req.messages?.[0]?.content || '').includes('helper agent'));
  assert.ok(mainReq, 'main turn received the helper report');
  const guideToolMsg = (mainReq.messages || []).find((m) => m.role === 'tool' && m.tool_name === 'find_guide');
  assert.ok(guideToolMsg, 'find_guide tool result present in main turn');
  assert.match(guideToolMsg.content, /ran in a helper of its own \(context: fork\)/);
  assert.match(guideToolMsg.content, /HELPER_FINDING_42/);

  // 2. Skill hooks.json in comedy chat: fires on Turn 1 (/hooked-guide), not on Turn 2 (plain).
  const beforeHooks = ollama.seen.length;
  const rHook = await runCli(envObj, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], {
    stdinText: ['/hooked-guide READ_TARGET first', 'plain READ_TARGET second', '/exit', ''].join('\n'),
  });
  assert.equal(rHook.code, 0, `${rHook.err}\n${rHook.out.slice(-1500)}`);
  const hookReqs = ollama.seen.slice(beforeHooks);
  assert.equal(hookReqs.length, 4, `expected 4 requests (2 steps x 2 turns), got ${hookReqs.length}`);
  const turn1Read = toolsSinceLastUser(hookReqs[1]).find((m) => m.tool_name === 'read_file');
  const turn2Read = toolsSinceLastUser(hookReqs[3]).find((m) => m.tool_name === 'read_file');
  assert.ok(turn1Read && turn1Read.content.includes('SKILL_HOOK_MARKER'), 'skill hooks.json fired on the skill turn');
  assert.ok(turn2Read && !turn2Read.content.includes('SKILL_HOOK_MARKER'), 'skill hooks.json did not fire on the next turn');
});

test('interactive /loop: starts, ticks automatically, waits for an active turn, lists, stops by id and all, and stops on chat end', { timeout: 120000 }, async () => {
  const ollama = await standInOllama(async (b) => {
    const u = lastUserOf(b);
    if (u.includes('SLOW_USER_TURN')) {
      await new Promise((r) => setTimeout(r, 450));
      return { role: 'assistant', content: 'SLOW_DONE' };
    }
    return { role: 'assistant', content: `LOOP_OK:${u.slice(0, 60)}` };
  });
  const envObj = setup(ollama.url);

  // Interactive comedy chat with COMEDY_LOOP_TICK_MS=200 so a 1m loop ticks quickly in tests.
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save', '-C', envObj.ws], {
    env: cliEnv(envObj, { COMEDY_LOOP_TICK_MS: '200' }),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());

  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += stripAnsi(String(d)); });
  child.stderr.on('data', (d) => { err += stripAnsi(String(d)); });

  const waitFor = async (pred, label, ms = 20000) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      if (pred()) return;
      await new Promise((r) => setTimeout(r, 40));
    }
    throw new Error(`timed out waiting for ${label}\nOUT:\n${out.slice(-2000)}\nERR:\n${err.slice(-1000)}`);
  };

  await waitFor(() => out.includes('comedy> '), 'initial prompt');

  // 1. Start a loop: runs first turn immediately, then ticks automatically while chat stays open.
  child.stdin.write('/loop 1m say hi\n');
  await waitFor(() => /Loop (loop-[a-z0-9-]+) started: every 1m/.test(out), 'loop started notice');
  const id1 = /Loop (loop-[a-z0-9-]+) started: every 1m/.exec(out)[1];
  await waitFor(() => ollama.seen.some((req) => lastUserOf(req).includes(`[Loop ${id1} · run 1/20] say hi`)), 'first automatic loop tick');

  // 2. /loop list shows it with its id and interval.
  const beforeList = out.length;
  child.stdin.write('/loop list\n');
  await waitFor(() => out.slice(beforeList).includes('Loops in This Chat') && out.slice(beforeList).includes(id1), '/loop list showing id1');
  assert.match(out.slice(beforeList), /Loops in This Chat/);
  assert.match(out.slice(beforeList), /say hi/);

  // 3. Slow user turn while loop ticks: loop waits for the active turn, never runs concurrently.
  const runsBeforeSlow = ollama.seen.filter((req) => lastUserOf(req).includes(`[Loop ${id1}`)).length;
  child.stdin.write('SLOW_USER_TURN\n');
  await waitFor(() => out.includes('SLOW_DONE'), 'slow user turn done');
  await waitFor(() => ollama.seen.filter((req) => lastUserOf(req).includes(`[Loop ${id1}`)).length > runsBeforeSlow, 'queued loop tick after slow turn');
  assert.equal(ollama.maxInFlight, 1, 'loop tick never ran concurrently with another turn');

  // 4. Add a second loop, stop the first by id, verify /loop list, then stop all and exit.
  const beforeSecond = out.length;
  child.stdin.write('/loop 2m second ping\n');
  await waitFor(() => /Loop (loop-[a-z0-9-]+) started: every 2m/.test(out.slice(beforeSecond)), 'second loop started');
  const id2 = /Loop (loop-[a-z0-9-]+) started: every 2m/.exec(out.slice(beforeSecond))[1];

  const beforeStopOne = out.length;
  child.stdin.write(`/loop stop ${id1}\n`);
  await waitFor(() => out.slice(beforeStopOne).includes('Stopped 1 loop'), 'stop first loop by id');

  const beforeList2 = out.length;
  child.stdin.write('/loop list\n');
  await waitFor(() => out.slice(beforeList2).includes('Loops in This Chat') && out.slice(beforeList2).includes(id2), '/loop list still shows id2');
  const list2Block = out.slice(beforeList2).slice(out.slice(beforeList2).indexOf('Loops in This Chat'));
  assert.ok(!list2Block.includes(id1), 'stopped id1 no longer listed');

  const beforeStopAll = out.length;
  child.stdin.write('/loop stop all\n');
  await waitFor(() => out.slice(beforeStopAll).includes('Stopped 1 loop'), 'stop all remaining loops');

  const beforeEmptyList = out.length;
  child.stdin.write('/loop list\n');
  await waitFor(() => out.slice(beforeEmptyList).includes('No loops in this chat'), 'no loops left after /loop stop all');

  child.stdin.write('/exit\n');
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0, `chat exited ${code}\nERR:\n${err}\nOUT:\n${out.slice(-1500)}`);
});

test('closing comedy chat stops active loops so the process exits cleanly', { timeout: 60000 }, async () => {
  const ollama = await standInOllama(() => ({ role: 'assistant', content: 'hi' }));
  const envObj = setup(ollama.url);
  // Start a loop and immediately close stdin (EOF) without /loop stop: process must stop timers and exit 0.
  const r = await runCli(envObj, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], {
    stdinText: '/loop 1m keep pinging\n',
    extraEnv: { COMEDY_LOOP_TICK_MS: '5000' },
    timeout: 30000,
  });
  assert.equal(r.code, 0, `expected clean exit on EOF with active loop: ${r.err}\n${r.out.slice(-1000)}`);
  assert.match(r.out, /Loop loop-[a-z0-9-]+ started: every 1m/);
});

test('cron_create / cron_list / cron_delete: work in comedy chat, and in one-shot comedy run answer plainly and exit cleanly', { timeout: 120000 }, async () => {
  // 1. One-shot comedy run: cron_create gets a plain error saying loops need an open chat, and process exits cleanly.
  const oneShot = await standInOllama((b) => {
    const tools = toolsSinceLastUser(b);
    if (!tools.length) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'cron_create', arguments: { interval: '1m', prompt: 'ping' } } }] };
    }
    return { role: 'assistant', content: 'Understood, loops need an open chat.' };
  });
  const envOne = setup(oneShot.url);
  const rOne = await runCli(envOne, ['run', 'create a loop every 1m to ping', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], { timeout: 30000 });
  assert.equal(rOne.code, 0, `one-shot exited ${rOne.code}\n${rOne.err}\n${rOne.out}`);
  assert.ok(oneShot.seen.length >= 2, 'cron_create ran and returned its tool result to the model');
  const cronRes = toolsSinceLastUser(oneShot.seen[1]).find((m) => m.tool_name === 'cron_create');
  assert.ok(cronRes, 'cron_create tool result present');
  assert.match(cronRes.content, /need an open interactive chat.*comedy chat/i, 'plain answer that loops need an open chat');

  // 2. Interactive comedy chat: model calls cron_create -> cron_list -> cron_delete, all work.
  let createdId = '';
  const chatOllama = await standInOllama((b) => {
    const tools = toolsSinceLastUser(b);
    if (tools.length === 0) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'cron_create', arguments: { interval: '5m', prompt: 'watch build' } } }] };
    }
    if (tools.length === 1) {
      createdId = /loop-[a-z0-9-]+/.exec(tools[0].content || '')?.[0] || '';
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'cron_list', arguments: {} } }] };
    }
    if (tools.length === 2) {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'cron_delete', arguments: { id: createdId || 'all' } } }] };
    }
    return { role: 'assistant', content: 'Created, listed, and stopped the loop.' };
  });
  const envChat = setup(chatOllama.url);
  const rChat = await runCli(envChat, ['chat', '--model', 'ollama:main:1b', '--perm', 'reads', '--no-save'], {
    stdinText: 'every 5m watch build then list and stop it\n/exit\n',
  });
  assert.equal(rChat.code, 0, `chat exited ${rChat.code}\n${rChat.err}\n${rChat.out.slice(-1500)}`);
  assert.ok(createdId, 'cron_create returned a loop id');
  const finalTools = toolsSinceLastUser(chatOllama.seen.at(-1));
  assert.match(finalTools[0].content, /Started recurring session loop loop-/);
  assert.match(finalTools[1].content, new RegExp(`${createdId}.*every 5m.*watch build`));
  assert.match(finalTools[2].content, /Stopped 1 loop/);
});
