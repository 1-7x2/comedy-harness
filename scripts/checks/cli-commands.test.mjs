// Checks for shared terminal & IDE slash commands (public/commands.js, cli.js, lib/cli-ui.js, lib/acp.js):
//   - Tab completion (slashCompletions): every terminal command + aliases, spaces on next/need, saved prompts/plugins/extensions
//   - /help (renderHelp & renderSlashHelp): grouped with groupCommands, aliases, 80-col readable, 1-arg renderHelp
//   - /perm validation + Alt+P 7-preset cycle
//   - ACP_COMMANDS built from commandsFor('ide') + IDE picker sync (config_option_update / current_mode_update)
//   - Every 't' command driven through a real `cli.js chat` stdin session with a stand-in Ollama server
//   - Every 'i' command driven through a real `cli.js run --input-format stream-json` session with zero stray stdout/ANSI
// Run: node --test scripts/checks/cli-commands.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import readline from 'node:readline';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMANDS, commandsFor, namesOf, groupCommands, describe } from '../../public/commands.js';
import { JOKES as JOKE_BOOK } from '../../public/plugins/jokebook.js';
import {
  renderHelp,
  renderSlashHelp,
  slashCompletions,
  stripAnsi,
  visLen,
  setColorEnabled,
  PERM_CYCLE,
  PERM_NAMES,
  parsePerm,
  permLabel,
} from '../../lib/cli-ui.js';
import { ACP_COMMANDS, createAcpAgent } from '../../lib/acp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY_COLOR_RE = /\x1b\[(?:31|32|33|34|35|36|91|92|93|94|95|96)m/;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cli-commands-'));
const closers = [];
test.after(() => {
  for (const fn of closers) { try { fn(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});

// Stand-in REA MCP script so tests never spawn a real global rea-agents or CodeGraph binary.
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

function isolatedEnv(baseDir, dataDir, extra = {}) {
  const home = path.join(baseDir, 'home');
  const localAppData = path.join(baseDir, 'localappdata');
  const appData = path.join(baseDir, 'appdata');
  for (const d of [home, localAppData, appData]) fs.mkdirSync(d, { recursive: true });
  // Keep PATH minimal so tests never probe or update the user's real CodeGraph/RTK/toolchain installs.
  const minPath = [
    path.dirname(process.execPath),
    ...(process.platform === 'win32'
      ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')]
      : ['/usr/bin', '/bin']),
  ].join(path.delimiter);
  const env = {
    ...process.env,
    PATH: minPath,
    USERPROFILE: home,
    HOME: home,
    LOCALAPPDATA: localAppData,
    APPDATA: appData,
    XDG_CONFIG_HOME: path.join(baseDir, 'xdg-config'),
    XDG_DATA_HOME: path.join(baseDir, 'xdg-data'),
    COMEDY_DATA: dataDir,
    COMEDY_ENGINE_AUTO: '0',
    COMEDY_CODETOOLS_AUTO: '0',
    COMEDY_LSP_AUTO: '0',
    COMEDY_IDE_AUTO: '0',
    COMEDY_WAKE_TASK: '0',
    COMEDY_NO_OLLAMA_START: '1',
    COMEDY_ENGINE_APPS: '0',
    COMEDY_NO_REVEAL: '1',
    COMEDY_CODEGRAPH_BIN: '',
    REA_AGENTS_DIR: FAKE_REA,
    COMEDY_OBSIDIAN_DATA_BASE: path.join(baseDir, 'obs'),
    COMEDY_POLICY_FILE: path.join(baseDir, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(baseDir, 'nomanaged'),
    ...extra,
  };
  delete env.Path; // avoid case-duplicate PATH on Windows
  return env;
}

// Stand-in Ollama server: records every /api/chat payload so tests can prove which commands call the model
// and what model/mode/effort/prompt arrived.
async function startStandInOllama() {
  const calls = [];
  const srv = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const j = body ? JSON.parse(body) : {};
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [{ name: 'fake:1b', model: 'fake:1b' }, { name: 'second:1b', model: 'second:1b' }] }));
    }
    if (req.url === '/api/show') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ capabilities: ['completion', 'tools', 'thinking'], model_info: { 'general.context_length': 16384 } }));
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [] }));
    }
    if (req.url !== '/api/chat') {
      res.statusCode = 404;
      return res.end('{}');
    }
    calls.push(j);
    const msgs = Array.isArray(j.messages) ? j.messages : [];
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
    const hasTool = msgs.some((m) => m.role === 'tool');
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    if (!hasTool && /MAKE_CHECKPOINT_FILE/.test(String(lastUser))) {
      res.write(`${JSON.stringify({ message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'write_file', arguments: { path: 'checkpoint-test.txt', content: 'created by AI\n' } } }] }, done: false })}\n`);
      return res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 12, eval_count: 6 })}\n`);
    }
    const tag = `MOCK_REPLY#${calls.length} model=${j.model}`;
    res.write(`${JSON.stringify({ message: { role: 'assistant', content: tag }, done: false })}\n`);
    res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { url: `http://127.0.0.1:${srv.address().port}`, calls };
}

test('completer (slashCompletions): every terminal command + aliases, trailing space on need/next, extras', async () => {
  const list = slashCompletions({
    savedPrompts: [{ name: 'deploy-check', description: 'Check deploy' }],
    pluginCommands: [{ name: 'plug-cmd', description: 'Plugin command', plugin: 'demo' }],
    extensionCommands: [{ name: 'ext-cmd', description: 'Extension command', extension: 'demo' }],
  });
  const set = new Set(list);
  for (const cmd of commandsFor('terminal')) {
    const needSpace = Boolean(cmd.need || describe(cmd, 'terminal').next);
    for (const name of namesOf(cmd)) {
      const want = needSpace ? `${name} ` : name;
      assert.ok(set.has(want), `completer missing "${want}"`);
    }
  }
  assert.ok(set.has('/steer '), '/steer gets a space');
  assert.ok(set.has('/inject '), '/inject gets a space');
  assert.ok(set.has('/help'), '/help has no trailing space');
  assert.ok(set.has('/new') && set.has('/clear'), '/new and /clear have no trailing space');
  assert.ok(set.has('/deploy-check'), 'saved prompts included');
  assert.ok(set.has('/plug-cmd'), 'plugin commands included');
  assert.ok(set.has('/ext-cmd'), 'extension commands included');
  for (const appOnly of COMMANDS.filter((x) => !x.in.includes('t'))) {
    assert.ok(!list.some((x) => x.trim() === appOnly.c), `app-only ${appOnly.c} not in terminal completer`);
  }
  // Drive Node's real readline completer in terminal mode to confirm live Tab expansion.
  const completer = (lineNow) => {
    if (/^\/\S*$/.test(lineNow)) {
      const q = lineNow.toLowerCase();
      const hits = list.filter((c) => c.toLowerCase().startsWith(q));
      return [hits.length ? hits : list, lineNow];
    }
    return [[], lineNow];
  };
  for (const [typed, want] of [['/he', '/help'], ['/HE', '/help'], ['/per', '/perm '], ['/ste', '/steer '], ['/clea', '/clear'], ['/deploy-c', '/deploy-check']]) {
    const inp = new PassThrough();
    const out = new PassThrough();
    const rl = readline.createInterface({ input: inp, output: out, terminal: true, completer });
    rl.write(typed);
    rl._tabComplete(false);
    await new Promise((r) => setImmediate(r));
    assert.equal(rl.line, want, `Tab on "${typed}" should complete to "${want}"`);
    rl.close();
  }
});

test('/help (renderHelp & renderSlashHelp): grouped, aliases, 80-col readable, extras after, 1-arg renderHelp', () => {
  setColorEnabled(true, 'truecolor');
  const oneArg = renderHelp('1.0.0');
  const plainOne = stripAnsi(oneArg);
  assert.match(plainOne, /Usage/);
  assert.match(plainOne, /Commands/);
  assert.match(plainOne, /Options/);
  assert.match(plainOne, /Keyboard Shortcuts/);
  assert.doesNotMatch(oneArg, LEGACY_COLOR_RE);

  const full = renderHelp('1.0.0', {
    cols: 80,
    savedPrompts: [{ name: 'my-prompt', description: 'Saved prompt description' }],
    pluginCommands: [{ name: 'my-plugin', description: 'Plugin helper', plugin: 'p1' }],
    extensionCommands: [{ name: 'my-ext', description: 'Extension helper', extension: 'e1' }],
  });
  const plain = stripAnsi(full);
  const slashIdx = plain.indexOf('Interactive Slash Commands');
  const keysIdx = plain.indexOf('Keyboard Shortcuts');
  assert.ok(slashIdx > 0 && keysIdx > slashIdx);
  const slashBlock = plain.slice(slashIdx, keysIdx);

  // Every group title appears in groupCommands order.
  let lastPos = -1;
  for (const g of groupCommands(commandsFor('terminal'))) {
    const pos = slashBlock.indexOf(g.title);
    assert.ok(pos > lastPos, `group "${g.title}" in order`);
    lastPos = pos;
  }
  // Every terminal command and every alias appears.
  for (const cmd of commandsFor('terminal')) {
    for (const name of namesOf(cmd)) {
      assert.ok(slashBlock.includes(name), `/help missing ${name}`);
    }
  }
  // Saved prompts, plugin and extension commands appear after the built-in groups.
  for (const extra of ['Saved Prompts', '/my-prompt', 'Plugin Commands', '/my-plugin', 'Extension Commands', '/my-ext']) {
    const pos = slashBlock.indexOf(extra);
    assert.ok(pos > lastPos, `"${extra}" appears after built-in groups`);
  }
  // Readable at 80 columns: every line in the slash section fits within 80 cols.
  for (const line of full.slice(full.indexOf('Interactive Slash Commands'), full.indexOf('Keyboard Shortcuts')).split('\n')) {
    assert.ok(visLen(line) <= 80, `help line exceeded 80 cols (${visLen(line)}): ${stripAnsi(line)}`);
  }

  // Markdown mode for IDE /help: zero ANSI, every IDE command present.
  const ideMd = renderSlashHelp({ place: 'ide', markdown: true, savedPrompts: [{ name: 'my-prompt', description: 'Custom' }] });
  assert.doesNotMatch(ideMd, /\x1b/);
  for (const cmd of commandsFor('ide')) assert.ok(ideMd.includes(`\`${cmd.c}\``), `IDE /help missing ${cmd.c}`);
  assert.ok(ideMd.includes('/my-prompt'));
});

test('/perm parsing and Alt+P 7-preset cycle', () => {
  assert.equal(PERM_CYCLE.length, 7);
  assert.deepEqual(PERM_NAMES, ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'turbo']);
  let p = 'reads';
  const visited = [];
  for (let i = 0; i < 7; i++) {
    p = PERM_CYCLE[(PERM_CYCLE.indexOf(p) + 1) % PERM_CYCLE.length];
    visited.push(permLabel(p));
  }
  assert.equal(p, 'reads', 'cycles cleanly back to start after 7 Alt+P presses');
  assert.deepEqual([...visited].sort(), [...PERM_NAMES].sort(), 'visits all 7 presets including auto and dontask');
  for (const name of ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask']) {
    assert.equal(parsePerm(name), name);
  }
  assert.equal(parsePerm('turbo'), 'all');
  assert.equal(parsePerm('all'), 'all');
  assert.equal(parsePerm('dont-ask'), 'dontask');
  assert.equal(parsePerm('dont_ask'), 'dontask');
  assert.equal(parsePerm('bogus'), null, 'unknown preset is rejected, never silently reads');
  assert.equal(parsePerm(''), null);
  // Confirm cli.js Alt+P keypress handler cycles PERM_CYCLE (all 7 presets, including auto & dontask).
  const cliSrc = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  assert.match(cliSrc, /const PERMS = PERM_CYCLE\.filter\(permAllowed\);/);
  assert.match(cliSrc, /key\?\.meta && key\?\.name === 'p'/);
});

test('ACP_COMMANDS matches commandsFor("ide") and IDE pickers learn about /mode, /effort, /model', async () => {
  const ideCmds = commandsFor('ide');
  assert.equal(ACP_COMMANDS.length, ideCmds.length);
  for (let i = 0; i < ideCmds.length; i++) {
    const src = ideCmds[i];
    const acp = ACP_COMMANDS[i];
    assert.equal(acp.name, src.c.slice(1));
    assert.equal(acp.description, describe(src, 'ide').text);
    if (describe(src, 'ide').next) assert.deepEqual(acp.input, { hint: describe(src, 'ide').next });
    else assert.equal(acp.input, undefined);
  }

  const spawnImpl = (cmd, args) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => child.emit('exit', 0);
    const out = (ev) => child.stdout.write(`${JSON.stringify(ev)}\n`);
    setImmediate(() => out({ type: 'system', subtype: 'init', session_id: 'acp-sync-1', model: 'ollama:fake:1b' }));
    readline.createInterface({ input: child.stdin }).on('line', (l) => {
      const m = JSON.parse(l);
      if (m.type !== 'user') return;
      if (m.content === '/mode plan') {
        out({ type: 'system', subtype: 'mode', mode: 'plan' });
        out({ type: 'assistant', text: 'Mode -> plan' });
        out({ type: 'result', subtype: 'turn', result: 'Mode -> plan' });
      } else if (m.content === '/effort high') {
        out({ type: 'system', subtype: 'effort', effort: 'high' });
        out({ type: 'assistant', text: 'Effort: high' });
        out({ type: 'result', subtype: 'turn', result: 'Effort: high' });
      } else if (m.content === '/model ollama:second:1b') {
        out({ type: 'system', subtype: 'model', model: 'ollama:second:1b' });
        out({ type: 'assistant', text: 'Active model: ollama:second:1b' });
        out({ type: 'result', subtype: 'turn', result: 'Active model: ollama:second:1b' });
      }
    });
    return child;
  };
  const sent = [];
  const waiters = [];
  const acpData = path.join(tmp, 'acp-unit-data');
  fs.mkdirSync(acpData, { recursive: true });
  fs.writeFileSync(path.join(acpData, 'settings.json'), JSON.stringify({
    skills: [{ name: 'deploy-check', description: 'Check deploy readiness', prompt: 'Check deploy' }],
  }));
  const agent = createAcpAgent({
    cliPath: 'cli.js',
    nodePath: 'node',
    dataDir: acpData,
    log: () => {},
    spawnImpl,
    listModels: async () => ({
      current: 'ollama:fake:1b',
      effort: 'on',
      recent: ['ollama:fake:1b'],
      models: [
        { provider: 'ollama', providerName: 'Ollama', name: 'fake:1b' },
        { provider: 'ollama', providerName: 'Ollama', name: 'second:1b' },
      ],
    }),
    send: (m) => { sent.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); } },
  });
  let seq = 0;
  const call = (method, params) => {
    const id = ++seq;
    agent.handle(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    const hit = sent.find((m) => m.id === id && !m.method);
    return hit ? Promise.resolve(hit) : new Promise((resolve) => waiters.push({ test: (m) => m.id === id && !m.method, resolve }));
  };
  await call('initialize', { protocolVersion: 1 });
  const ns = await call('session/new', { cwd: tmp, mcpServers: [] });
  const sid = ns.result.sessionId;
  await call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: '/mode plan' }] });
  await call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: '/effort high' }] });
  await call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: '/model ollama:second:1b' }] });

  const ups = sent.filter((m) => m.method === 'session/update').map((m) => m.params.update);
  const avail = ups.find((u) => u.sessionUpdate === 'available_commands_update');
  assert.ok(avail, 'available_commands_update emitted');
  assert.ok(avail.availableCommands.some((c) => c.name === 'deploy-check'), 'saved prompts still added to ACP available commands');
  assert.ok(ups.some((u) => u.sessionUpdate === 'current_mode_update' && u.currentModeId === 'plan'), 'current_mode_update emitted on /mode plan');
  const lastCfg = ups.filter((u) => u.sessionUpdate === 'config_option_update').at(-1);
  assert.ok(lastCfg, 'config_option_update emitted');
  assert.equal(lastCfg.configOptions.find((o) => o.id === 'mode').currentValue, 'plan');
  assert.equal(lastCfg.configOptions.find((o) => o.id === 'effort').currentValue, 'high');
  assert.equal(lastCfg.configOptions.find((o) => o.id === 'model').currentValue, 'ollama:second:1b');
  agent.close();
});

test('terminal REPL and Indonesian /joke', { timeout: 120000 }, async () => {
  await Promise.all([runTerminalReplTest(), runJokeLanguageTest()]);
});

test('IDE stream-json commands and permission-prompt-tool handoff/rewind', { timeout: 120000 }, async () => {
  await Promise.all([runIdeStreamJsonTest(), runIdePermAndVaultTest()]);
});

async function runTerminalReplTest() {
  const ollama = await startStandInOllama();
  const base = path.join(tmp, 'repl');
  const data = path.join(base, 'data');
  const ws = path.join(base, 'ws');
  const sub = path.join(ws, 'sub');
  const extra = path.join(base, 'extra');
  const homeSub = path.join(base, 'home', 'tilde-proj');
  for (const d of [data, ws, sub, extra, homeSub]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(ws, 'hello.txt'), 'hello terminal\n');
  fs.mkdirSync(path.join(ws, '.comedy', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'workflows', 'demo.js'), '// Demo workflow\nreturn "ok";\n');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: ollama.url,
    lastModel: { provider: 'ollama', name: 'fake:1b' },
    permissionPreset: 'reads',
    webSearch: false,
    githubUseCli: false,
    permissions: { internetAccess: 'off' },
    projectsSeeded: true,
    localEngineScan: false,
    obsidianVault: '',
    projects: [{ name: 'DemoProj', path: ws }],
    skills: [{ name: 'greet', description: 'Say hi', prompt: 'Greet $ARGUMENTS warmly.' }],
    automations: [{ id: 'a1', name: 'Morning check', prompt: 'check status', enabled: true, every: 'daily', time: '09:00', created: Date.now() }],
  }));

  // Map every single 't' command in public/commands.js to a real stdin invocation (plus extra cases).
  const covered = new Set();
  const track = (cmdLine, canonical = null) => {
    const name = canonical || cmdLine.split(/\s+/)[0];
    covered.add(name);
    return cmdLine;
  };

  // Commands before the first message (so /copy, /rewind, /retry, /compact, /handoff etc. test their safe empty states too).
  const script = [
    // Core info & empty-state commands
    track('/help'),
    track('/status'),
    track('/cost'),
    track('/context'),
    track('/insights 7'),
    track('/projects'),
    track('/skills'),
    track('/skill-doctor'),
    track('/sessions'),
    track('/tree'),
    track('/trace'),
    track('/diff'),
    track('/branch'),
    track('/env'),
    '/environments',
    track('/doctor'),
    track('/pr'),
    track('/vault'),
    track('/loop'),
    '/loop list',
    '/loop stop all',
    track('/tasks'),
    '/tasks stop',
    '/tasks clear',
    '/tasks no-such-task',
    track('/schedule'),
    track('/offline'),
    track('/update'),
    track('/login'),
    track('/logout'),
    track('/statusline off'),
    track('/vim'),
    '/vim',
    track('/copy'),
    track('/rewind'),
    track('/block-cascade'), // (needs a terminal window: it says so here)
    track('/chess'), // (the same)
    track('/browser example.org'), // (web pages are turned off here: it says so)
    track('/settings web-min 7'),
    track('/retry'),
    track('/compact'),
    // Usage hints for commands that need words (must NOT say "Unknown command")
    track('/resume'),
    track('/btw'),
    track('/fetch'),
    track('/click'),
    track('/rea'),
    track('/bg'),
    track('/j'),
    track('/steer'),
    track('/inject'),
    track('/edit'),
    track('/handoff'),
    // /perm: alone, bad value refused, valid values including auto & dontask
    track('/perm'),
    '/perm boguspreset',
    '/perm auto',
    '/perm dontask',
    '/perm turbo',
    '/perm reads',
    // Modes & models & thinking & style & fast & ratio
    track('/mode'),
    '/mode plan',
    '/mode agent',
    track('/plan'),
    track('/agent'),
    track('/chat'),
    track('/goal'),
    track('/boost'),
    '/agent',
    track('/think'),
    '/think high',
    '/effort off',
    '/think on',
    track('/fast'),
    '/fast',
    track('/model'),
    '/model ollama:second:1b',
    '/model ollama:fake:1b',
    track('/style concise'),
    '/style default',
    track('/ratio 16:9'),
    '/ratio default',
    // Folder & extra dir & attach (including ~ home expansion)
    track('/folder'),
    `/folder ${sub}`,
    '/folder ~/tilde-proj',
    `/folder ${ws}`,
    track('/ide'),
    track('/add-dir'),
    `/add-dir ${extra}`,
    '/status',
    track(`/attach ${path.join(ws, 'hello.txt')}`),
    '/attach clear',
    // Studio commands & joke & note (no vault) & workflow list & reload
    track('/roll 2d6+3'),
    track('/flip 3'),
    track('/calc 15% of 240'),
    track('/palette'),
    track('/ocr'),
    track('/ppt'),
    track('/doc'),
    track('/sheet'),
    track('/joke'),
    track('/note'),
    track('/workflow'),
    track('/reload-skills'),
    '/reload',
    // App-only commands (must explain they need the app's window)
    ...COMMANDS.filter((x) => !x.in.includes('t')).map((x) => x.c),
    // Unknown commands (didYouMean)
    '/hepl',
    '/cos',
    '/zzzzz',
    // Now create one real turn so rename, tag, archive, unarchive, fork, export, md, recap, btw, playbooks run with history!
    'Hello model',
    track('/rename Terminal Renamed'),
    '/title Title Alias',
    track('/tag work'),
    '/tag -work',
    track('/archive'),
    track('/unarchive'),
    track('/fork'),
    track('/export json out.json'),
    '/export md out.md',
    '/export html out.html',
    '/export html --sanitize --force out.html',
    '/export-html out-san.html --sanitize',
    '/export-html "my redact report.html"',
    track('/md out-md.md'),
    // What was saved comes back: Markdown as a chat of its own, a page of the same chat is that one again, and the JSON is this chat.
    track('/import out-md.md "my redact report.html" missing.json'),
    '/import out.json',
    '/import',
    track('/recap'),
    '/btw what did I say?',
    '/inject extra context line',
    // Model-calling playbook / mode-with-prompt / workflow / grill-me / learn / e2e / joke tag
    '/plan plan this briefly',
    '/agent',
    track('/grill-me auth'),
    track('/code-review'),
    track('/security-review'),
    track('/simplify'),
    track('/verify'),
    track('/e2e'),
    track('/init'),
    track('/deep-research caching'),
    track('/autofix-pr 42'),
    track('/learn'),
    '/workflow demo',
    '/j why did the chicken cross the road?',
    '/greet Alice',
    // The chat and model commands the terminal has since 2026-12-21 (safe forms: no prompt, nothing deleted)
    track('/pin'),
    '/unpin',
    track('/search hello'),
    track('/delete no-such-chat'),
    track('/models'),
    track('/keys'),
    track('/about-me'),
    track('/memory'),
    track('/tools'),
    track('/benchmark'),
    track('/new'),
    '/clear',
    track('/exit'),
  ];

  // Assert our script genuinely exercises EVERY SINGLE 't' command from public/commands.js!
  const allTerm = commandsFor('terminal').map((x) => x.c);
  const missing = allTerm.filter((c) => !covered.has(c));
  assert.deepEqual(missing, [], `test script missed terminal commands: ${missing.join(', ')}`);

  const run = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '-C', ws, '--model', 'ollama:fake:1b'], {
      cwd: ROOT,
      env: isolatedEnv(base, data),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    closers.push(() => child.kill());
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => { child.kill(); resolve({ code: -1, out, err: `${err}\n[timeout]` }); }, 90000);
    child.on('exit', (code) => { clearTimeout(t); resolve({ code, out, err }); });
    child.stdin.end(`${script.join('\n')}\n`);
  });

  assert.equal(run.code, 0, `cli.js chat exited ${run.code}\nSTDERR:\n${run.err.slice(-1500)}\nSTDOUT tail:\n${run.out.slice(-1500)}`);
  const plain = stripAnsi(run.out);

  // Zero unexpected "Unknown command" (only our 3 deliberate typos: /hepl, /cos, /zzzzz).
  const unknowns = [...plain.matchAll(/Unknown command (\/\S+)/g)].map((m) => m[1].replace(/[.,?]+$/, ''));
  assert.deepEqual(unknowns, ['/hepl', '/cos', '/zzzzz'], `unexpected Unknown command hits: ${unknowns.join(', ')}`);

  // didYouMean suggestions
  assert.match(plain, /Unknown command \/hepl\. Did you mean \/help\?/);
  assert.match(plain, /Unknown command \/cos\. Did you mean \/cost\?/);
  assert.match(plain, /Unknown command \/zzzzz \(\/help lists them\)\./);

  // App-only commands
  for (const appOnly of COMMANDS.filter((x) => !x.in.includes('t'))) {
    assert.ok(plain.includes(`${appOnly.c} needs the app’s window. Open it with: comedy serve`), `missing app-only notice for ${appOnly.c}`);
  }

  // /perm alone, invalid refused, valid accepted
  assert.match(plain, /Permission preset: reads\. Choices: ask, reads, workspace, sandbox, auto, dontask, turbo\./);
  assert.match(plain, /Unknown permission preset “boguspreset”\. Choices: ask, reads, workspace, sandbox, auto, dontask, turbo\./);
  assert.match(plain, /Perm → auto/);
  assert.match(plain, /Perm → dontask/);
  assert.match(plain, /Perm → turbo/);

  // Usage messages for missing args
  assert.match(plain, /Usage: \/resume <id>/);
  assert.match(plain, /Usage: \/btw <question>/);
  assert.match(plain, /Usage: \/fetch <url>/);
  assert.match(plain, /Usage: \/click <number or text>/);
  assert.match(plain, /Usage: \/rea <file/);
  assert.match(plain, /Usage: \/bg <task>/);
  assert.match(plain, /Usage: \/j <your joke>/);

  // New terminal commands worked for real
  assert.match(plain, /Morning check \[on\] · daily at 09:00 · next:/);
  assert.match(plain, /No Obsidian vault is connected yet/);
  assert.match(plain, /Added folder:/);
  assert.match(plain, /Extra Folders:/);
  assert.match(plain, /Working Folder →/);
  assert.match(plain, /Renamed chat to “Terminal Renamed”/);
  assert.match(plain, /Renamed chat to “Title Alias”/);
  assert.match(plain, /Forked into new chat/);
  assert.match(plain, /= \*\*36\*\*/);
  assert.match(plain, /You rolled \*\*\d+\*\* on 2d6\+3|You rolled \d+ on 2d6\+3/);
  assert.match(plain, /\/workflow demo/);
  assert.match(plain, /Reloaded \(gen /);
  assert.match(plain, /Nothing has run in this chat yet[\s\S]*No task to stop[\s\S]*No finished task to clear/);
  assert.match(stripAnsi(run.err), /There is no task “no-such-task” here: \/tasks lists them/);

  // Exported files actually exist with valid content
  const jsonExport = JSON.parse(fs.readFileSync(path.join(ws, 'out.json'), 'utf8'));
  assert.equal(jsonExport.format, 'comedy-harness-export');
  assert.equal(jsonExport.sessions.length, 1);
  assert.match(fs.readFileSync(path.join(ws, 'out.md'), 'utf8'), /^# Title Alias/m);
  assert.match(fs.readFileSync(path.join(ws, 'out.html'), 'utf8'), /<!doctype html>/i);
  assert.match(fs.readFileSync(path.join(ws, 'out.html'), 'utf8'), /sanitized: secrets and personal paths redacted/i);
  assert.ok(!fs.existsSync(path.join(ws, '--force out.html')), 'adjacent --sanitize --force flags must not corrupt filename');
  assert.match(fs.readFileSync(path.join(ws, 'out-san.html'), 'utf8'), /sanitized: secrets and personal paths redacted/i);
  const quotedExport = fs.readFileSync(path.join(ws, 'my redact report.html'), 'utf8');
  assert.match(quotedExport, /<!doctype html>/i);
  assert.doesNotMatch(quotedExport, /sanitized: secrets and personal paths redacted/i, 'quoted filename containing "redact" must not trigger sanitize');
  assert.match(fs.readFileSync(path.join(ws, 'out-md.md'), 'utf8'), /^# Title Alias/m);
  assert.ok(plain.includes(`Working Folder → ${homeSub}`), '/folder expands leading ~ to home folder');
  const [, imported] = /Imported “Title Alias \(fork\)” \((imported-[0-9a-f]+)\)\. Open it with \/resume \1/.exec(plain) || assert.fail('/import opens Markdown again');
  assert.ok(plain.includes(`Already here: “Title Alias (fork)” (${imported})`), 'the page of the same chat is the same chat'); assert.match(plain, /Couldn’t import missing\.json: there is no such file/);
  assert.equal(plain.split('Already here: “Title Alias (fork)”').length - 1, 2, 'the JSON of a chat that is here changes nothing'); assert.match(plain, /Usage: \/import <file>/);

  // Saved prompt expanded and playbook / grill-me / learn / e2e / workflow prompts reached the stand-in model
  const allUserPrompts = ollama.calls.flatMap((c) => (c.messages || []).filter((m) => m.role === 'user').map((m) => String(m.content || '')));
  assert.ok(allUserPrompts.some((p) => /Greet Alice warmly/.test(p)), 'saved prompt /greet expanded');
  assert.ok(allUserPrompts.some((p) => /find_guide\("grill-me"\)/.test(p)), '/grill-me reached model');
  assert.ok(allUserPrompts.some((p) => /run_e2e/.test(p)), '/e2e reached model');
  assert.ok(allUserPrompts.some((p) => /create_skill/.test(p)), '/learn reached model');
  assert.ok(allUserPrompts.some((p) => /workflow: "demo"/.test(p)), '/workflow demo reached model');
}

async function runJokeLanguageTest() {
  const ollama = await startStandInOllama();
  const base = path.join(tmp, 'joke-id');
  const data = path.join(base, 'data');
  const ws = path.join(base, 'ws');
  const vault = path.join(base, 'my-vault');
  for (const d of [data, ws, vault]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: ollama.url,
    lastModel: { provider: 'ollama', name: 'fake:1b' },
    language: 'id',
    obsidianVault: vault,
    webSearch: false,
    githubUseCli: false,
    permissions: { internetAccess: 'off' },
    projectsSeeded: true,
    localEngineScan: false,
  }));
  const idJokes = JOKE_BOOK.split('\n').map((l) => l.trim()).filter((l) => /^\w+@id\s*\|/.test(l)).map((l) => {
    const [, setup = '', punch = ''] = l.split(' | ').map((x) => x.trim());
    return `${setup} ${punch}`;
  });
  const run = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '-C', ws, '--model', 'ollama:fake:1b', '--no-save'], {
      cwd: ROOT,
      env: isolatedEnv(base, data),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    closers.push(() => child.kill());
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => { child.kill(); resolve({ code: -1, out, err: `${err}\n[timeout]` }); }, 60000);
    child.on('exit', (code) => { clearTimeout(t); resolve({ code, out, err }); });
    child.stdin.end('/joke\n/vault\n/exit\n');
  });
  assert.equal(run.code, 0, run.err);
  assert.equal(ollama.calls.length, 0, '/joke and /vault never call the model');
  const plain = stripAnsi(run.out);
  assert.ok(idJokes.some((j) => plain.includes(j)), `expected an Indonesian joke from jokebook.js in:\n${plain}`);
  assert.ok(plain.includes(`Connected Obsidian vault: my-vault (${vault})`), '/vault shows connected vault name and path');
}

async function runIdeStreamJsonTest() {
  const ollama = await startStandInOllama();
  const base = path.join(tmp, 'ide');
  const data = path.join(base, 'data');
  const ws = path.join(base, 'ws');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(path.join(ws, '.comedy', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'workflows', 'demo.js'), '// Demo\nreturn "ok";\n');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: ollama.url,
    lastModel: { provider: 'ollama', name: 'fake:1b' },
    permissionPreset: 'turbo',
    webSearch: false,
    githubUseCli: false,
    permissions: { internetAccess: 'off' },
    projectsSeeded: true,
    localEngineScan: false,
    obsidianVault: '',
    skills: [{ name: 'greet', description: 'Say hi', prompt: 'Greet $ARGUMENTS warmly.' }],
  }));

  const child = spawn(process.execPath, [
    path.join(ROOT, 'cli.js'), 'run',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--perm', 'turbo',
    '--model', 'ollama:fake:1b',
    '-C', ws,
  ], {
    cwd: ROOT,
    env: isolatedEnv(base, data),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  child.stderr.resume();

  const notJson = [];
  const allEvents = [];
  let waitTurn = null;
  let turnEvents = [];
  let initEvent = null;
  let initResolve = null;
  const initPromise = new Promise((r) => { initResolve = r; });

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try { ev = JSON.parse(line); } catch { notJson.push(line); return; }
    allEvents.push(ev);
    if (ev.type === 'system' && ev.subtype === 'init') { initEvent = ev; initResolve?.(ev); return; }
    turnEvents.push(ev);
    if (ev.type === 'result' && ev.subtype === 'turn' && waitTurn) {
      const done = waitTurn;
      waitTurn = null;
      const evs = turnEvents;
      turnEvents = [];
      done({ events: evs, result: ev, assistant: evs.filter((x) => x.type === 'assistant').map((x) => x.text).join('\n') });
    }
  });

  const sendTurn = (content, images = []) => new Promise((resolve, reject) => {
    turnEvents = [];
    const timer = setTimeout(() => reject(new Error(`timeout waiting for turn: ${content}`)), 45000);
    waitTurn = (r) => { clearTimeout(timer); resolve(r); };
    child.stdin.write(`${JSON.stringify({ type: 'user', content, ...(images.length ? { images } : {}) })}\n`);
  });

  const covered = new Set();
  const runNoModel = async (cmdLine, canonical = null, images = []) => {
    const key = canonical || cmdLine.split(/\s+/)[0];
    if (commandsFor('ide').some((x) => x.c === key)) covered.add(key);
    const before = ollama.calls.length;
    const r = await sendTurn(cmdLine, images);
    assert.equal(ollama.calls.length, before, `"${cmdLine}" must NOT call the model`);
    assert.ok(r.assistant.length > 0, `"${cmdLine}" must emit an assistant reply`);
    assert.doesNotMatch(r.assistant, /\x1b/, `"${cmdLine}" assistant text must contain zero ANSI`);
    assert.doesNotMatch(String(r.result.result || ''), /\x1b/, `"${cmdLine}" result must contain zero ANSI`);
    return r;
  };
  const runWithModel = async (cmdLine, canonical = null) => {
    const key = canonical || cmdLine.split(/\s+/)[0];
    if (commandsFor('ide').some((x) => x.c === key)) covered.add(key);
    const before = ollama.calls.length;
    const r = await sendTurn(cmdLine);
    assert.ok(ollama.calls.length > before, `"${cmdLine}" is meant to call the model`);
    assert.doesNotMatch(r.assistant, /\x1b/, `"${cmdLine}" assistant text must contain zero ANSI`);
    return r;
  };

  try {
    await initPromise;
    assert.ok(initEvent?.session_id);

    // 1. All non-model IDE commands
    const helpR = await runNoModel('/help');
    assert.ok(helpR.assistant.includes('`/cost`') && helpR.assistant.includes('`/mode`'));
    await runNoModel('/status');
    await runNoModel('/cost');
    await runNoModel('/context');
    await runNoModel('/insights');
    await runNoModel('/diff');
    assert.match((await runNoModel('/tasks')).assistant, /Nothing has run in this chat yet/);
    const renR = await runNoModel('/rename IDE Session');
    assert.match(renR.assistant, /IDE Session/);
    await runNoModel('/title IDE Alias', '/rename');
    await runNoModel('/compact'); // < 2 msgs -> no model call
    await runNoModel('/handoff'); // no goal -> usage
    await runNoModel('/rewind'); // no checkpoints yet
    await runNoModel('/retry'); // no messages yet
    await runNoModel('/btw'); // usage
    await runNoModel('/recap'); // no messages yet
    await runNoModel('/export'); // no messages yet
    await runNoModel('/note'); // no vault connected
    await runNoModel('/workflow'); // lists workflows (includes demo)
    await runNoModel('/reload-skills');
    await runNoModel('/style concise');
    await runNoModel('/style default');
    await runNoModel('/fast');
    await runNoModel('/fast');
    await runNoModel('/j'); // usage without text

    // Studio commands in stream-json: direct answer, zero model calls (plus ask-back /roll -> d20)
    const calcR = await runNoModel('/calc 15% of 240');
    assert.match(calcR.assistant, /\*\*36\*\*/);
    assert.match((await runNoModel('/benchmark')).assistant, /node a\.js vs node b\.js/); // (what it can measure)
    const flipR = await runNoModel('/flip 3');
    assert.match(flipR.assistant, /3 flips/);
    const rollAsk = await runNoModel('/roll');
    assert.match(rollAsk.assistant, /Which die/);
    const rollAns = await runNoModel('d20', null);
    assert.match(rollAns.assistant, /on 1d20/);
    await runNoModel('/palette');
    // /palette with an attached opaque 4x4 #ed2553 BMP answers directly with hex colors and zero model calls.
    const makeBmp = (r, g, b) => {
      const w = 4; const h = 4; const size = w * 3 * h;
      const buf = Buffer.alloc(54 + size);
      buf.write('BM', 0); buf.writeUInt32LE(54 + size, 2); buf.writeUInt32LE(54, 10);
      buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
      buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28);
      for (let i = 0; i < w * h; i++) { const o = 54 + i * 3; buf[o] = b; buf[o + 1] = g; buf[o + 2] = r; }
      return buf.toString('base64');
    };
    const bmpAccent = makeBmp(237, 37, 83);
    const palImgR = await runNoModel('/palette', '/palette', [{ name: 'accent.bmp', mime: 'image/bmp', data: bmpAccent }]);
    assert.match(palImgR.assistant, /#ed2553/i, '/palette with attached image returns real hex color');
    // An image sent alongside a non-image slash command must not leak onto the following model turn.
    await runNoModel('/status', '/status', [{ name: 'stale.bmp', mime: 'image/bmp', data: bmpAccent }]);
    await runNoModel('/ocr');
    await runNoModel('/ppt');
    await runNoModel('/doc');
    await runNoModel('/sheet');

    // Mode, perm, effort, model switches: verify system events AND that the next turn uses the new values!
    const modeR = await runNoModel('/mode plan');
    assert.ok(modeR.events.some((e) => e.type === 'system' && e.subtype === 'mode' && e.mode === 'plan'));
    await runNoModel('/plan');
    await runNoModel('/chat');
    await runNoModel('/goal');
    await runNoModel('/boost');
    await runNoModel('/mode plan');
    const thinkR = await runNoModel('/think off');
    assert.ok(thinkR.events.some((e) => e.type === 'system' && e.subtype === 'effort' && e.effort === 'off'));
    const permR = await runNoModel('/perm sandbox');
    assert.ok(permR.events.some((e) => e.type === 'system' && e.subtype === 'permission' && e.permission === 'sandbox'));
    const modelR = await runNoModel('/model ollama:second:1b');
    assert.ok(modelR.events.some((e) => e.type === 'system' && e.subtype === 'model' && e.model === 'ollama:second:1b'));

    // Next turn MUST use model=second:1b, mode=plan, perm=sandbox, effort=off, and NOT have stale.png attached!
    await runWithModel('check settings', null);
    const checkReq = ollama.calls.at(-1);
    assert.equal(checkReq.model, 'second:1b', 'next turn used /model value');
    assert.equal(checkReq.think, false, 'next turn used /think off value');
    assert.match(checkReq.messages[0].content, /Mode: plan\./, 'next turn used /mode plan');
    assert.match(checkReq.messages[0].content, /Permission preset: Sandbox/, 'next turn used /perm sandbox');
    assert.ok(!checkReq.messages.some((m) => /stale\.bmp|Built-in vision/.test(String(m.content || '')) || (m.images?.length > 0)), 'image attached to /status must not leak to next turn');

    // Switch back to agent/turbo/fake:1b/on and verify saved prompt + non-IDE command guard
    await runNoModel('/agent');
    await runNoModel('/perm turbo');
    await runNoModel('/effort on', '/think');
    await runNoModel('/model ollama:fake:1b');

    // Non-IDE commands must NOT reach the model and must NOT kill the session
    const chessR = await runNoModel('/chess', null);
    assert.match(chessR.assistant, /needs the app’s window/);
    const exitR = await runNoModel('/exit', null);
    assert.match(exitR.assistant, /only works in the terminal chat/);
    const typoR = await runNoModel('/hepl', null);
    assert.match(typoR.assistant, /Unknown command \/hepl\. Did you mean \/help\?/);

    // Saved prompt still works in stream-json
    await runWithModel('/greet Bob', null);
    assert.ok(ollama.calls.at(-1).messages.some((m) => m.role === 'user' && /Greet Bob warmly/.test(String(m.content))), 'saved prompt expanded in stream-json');

    // Real file checkpoint -> non-hanging /rewind list -> invalid /rewind 1abc refused -> /rewind 1 restores file!
    await runWithModel('MAKE_CHECKPOINT_FILE', null);
    assert.ok(fs.existsSync(path.join(ws, 'checkpoint-test.txt')), 'tool created checkpoint-test.txt');
    const rwList = await runNoModel('/rewind');
    assert.match(rwList.assistant, /1\./);
    assert.match(rwList.assistant, /\/rewind <number>/);
    const rwBad = await runNoModel('/rewind 1abc', '/rewind');
    assert.match(rwBad.assistant, /No checkpoint “1abc”/);
    assert.ok(fs.existsSync(path.join(ws, 'checkpoint-test.txt')), 'invalid /rewind 1abc must NOT restore checkpoint #1');
    const rwDo = await runNoModel('/rewind 1');
    assert.match(rwDo.assistant, /Put back 1 file/);
    assert.ok(!fs.existsSync(path.join(ws, 'checkpoint-test.txt')), '/rewind 1 deleted the AI-created file');

    // Non-hanging /handoff with history (returns draft + --start hint without hanging)
    const hoR = await runWithModel('/handoff next milestone', '/handoff');
    assert.match(hoR.assistant, /Handoff draft/i);
    assert.match(hoR.assistant, /--start/);

    // Export with real messages in stream-json: safe overwrite refusal without --force, succeeds with --force
    const expR = await runNoModel('/export md ide-export.md');
    assert.match((await runNoModel('/import ide-export.md')).assistant, /Imported “.*” \(imported-[0-9a-f]+\)\. Open it with \/resume/);
    assert.match(expR.assistant, /Exported this chat \(md\)/);
    assert.ok(fs.existsSync(path.join(ws, 'ide-export.md')));
    const expRefuse = await runNoModel('/export md ide-export.md', '/export');
    assert.match(expRefuse.assistant, /already exists.*--force/i);
    const expForce = await runNoModel('/export md --sanitize --force ide-export.md', '/export');
    assert.match(expForce.assistant, /Exported this chat \(md\).*sanitized/);
    assert.ok(!fs.existsSync(path.join(ws, '--force ide-export.md')));

    // /plan <prompt> switches mode AND sends the prompt in plan mode
    const planPromptR = await runWithModel('/plan outline the plan', '/plan');
    assert.ok(planPromptR.events.some((e) => e.type === 'system' && e.subtype === 'mode' && e.mode === 'plan'));
    assert.match(ollama.calls.at(-1).messages[0].content, /Mode: plan\./);
    await runNoModel('/agent');

    // Remaining model-calling 'i' commands
    await runWithModel('/btw quick side question');
    await runWithModel('/recap');
    await runWithModel('/retry');
    await runWithModel('/grill-me api');
    await runWithModel('/code-review');
    await runWithModel('/security-review');
    await runWithModel('/simplify');
    await runWithModel('/verify');
    await runWithModel('/e2e');
    await runWithModel('/init');
    await runWithModel('/deep-research locks');
    await runWithModel('/autofix-pr 7');
    await runWithModel('/learn');
    await runWithModel('/j why did the chicken cross the road?');
    await runNoModel('/joke');
    const sessionFile = (id) => JSON.parse(fs.readFileSync(path.join(data, 'sessions', `${id}.json`), 'utf8'));
    const before = sessionFile(initEvent.session_id);
    const started = await runNoModel('/new');
    // What was said is kept as a chat of its own: starting over in an IDE never loses anything.
    const keptId = /saved as chat (\S+?)\.$/.exec(started.assistant)?.[1];
    assert.ok(keptId && keptId !== initEvent.session_id, started.assistant);
    assert.equal(sessionFile(keptId).messages.length, before.messages.length); assert.ok(before.messages.length > 4);
    // Verify /new persisted the cleared history to disk so reloading doesn't resurrect old messages.
    // Its file checkpoints went with it: the new chat can't undo them, the old one still can.
    assert.match((await runNoModel('/rewind')).assistant, /No file changes to undo/);
    assert.ok(fs.existsSync(path.join(data, 'checkpoints', keptId)), 'the old chat keeps its checkpoints');
    const savedAfterNew = JSON.parse(fs.readFileSync(path.join(data, 'sessions', `${initEvent.session_id}.json`), 'utf8'));
    assert.equal(savedAfterNew.messages.length, 0, '/new in IDE mode clears saved session history on disk');

    // Words that only look like commands go to the AI: a tone tag, a file at the top of the project.
    await runWithModel('/s great job');
    await runWithModel('/README.md has a broken link');

    // Verify ALL 48 'i' commands from public/commands.js were tested!
    const allIde = commandsFor('ide').map((x) => x.c);
    const missingIde = allIde.filter((c) => !covered.has(c));
    assert.deepEqual(missingIde, [], `test missed IDE commands: ${missingIde.join(', ')}`);

    assert.deepEqual(notJson, [], `non-JSON lines leaked to stdout: ${notJson.join('\n')}`);
  } finally {
    child.stdin.end();
    await new Promise((r) => { child.on('exit', r); setTimeout(r, 8000); });
  }
}

test('--restricted: no command lifts it, and a folder opened with /folder is not trusted by itself', { timeout: 90000 }, async () => {
  const ollama = await startStandInOllama();
  const base = path.join(tmp, 'restricted'); const data = path.join(base, 'data'); const ws = path.join(base, 'ws'); const other = path.join(base, 'other');
  for (const d of [data, ws, other]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: ollama.url, lastModel: { provider: 'ollama', name: 'fake:1b' }, projectsSeeded: true, localEngineScan: false, githubUseCli: false }));
  const chat = (flags, lines) => new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '-C', ws, '--model', 'ollama:fake:1b', '--no-save', ...flags], { cwd: ROOT, env: isolatedEnv(base, data), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    closers.push(() => child.kill());
    let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    const t = setTimeout(() => child.kill(), 40000);
    child.on('exit', () => { clearTimeout(t); resolve(stripAnsi(out)); });
    child.stdin.end(`${[...lines, '/exit'].join('\n')}\n`);
  });
  const shut = await chat(['--restricted'], ['/perm turbo', '/perm workspace', '/perm ask', '/bg do something', `/folder "${other}"`]);
  assert.match(shut, /--restricted only allows ask, reads and sandbox, not turbo/); assert.match(shut, /not workspace/); assert.match(shut, /Perm → ask/);
  assert.match(shut, /\/bg is off with --restricted/); assert.match(shut, /This folder isn’t trusted, so it is read-only/);
  const open = await chat([], ['/perm turbo', `/folder "${other}"`]);
  assert.match(open, /Perm → turbo/); assert.match(open, /This folder isn’t trusted yet/);
});

async function runIdePermAndVaultTest() {
  const ollama = await startStandInOllama();
  const base = path.join(tmp, 'ide-perm');
  const data = path.join(base, 'data');
  const ws = path.join(base, 'ws');
  const vault = path.join(base, 'vault');
  for (const d of [data, ws, vault]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: ollama.url,
    lastModel: { provider: 'ollama', name: 'fake:1b' },
    permissionPreset: 'turbo',
    webSearch: false,
    githubUseCli: false,
    permissions: { internetAccess: 'off' },
    projectsSeeded: true,
    localEngineScan: false,
    obsidianVault: vault,
  }));

  // Pre-seed a saved session so we verify --session-id resume emits ZERO stray non-JSON stdout lines.
  const seededId = 'ide-perm-seeded-1';
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'sessions', `${seededId}.json`), JSON.stringify({
    id: seededId,
    title: 'Seeded IDE Chat',
    workspace: ws,
    mode: 'agent',
    created: Date.now() - 1000,
    updated: Date.now() - 1000,
    messages: [{ id: 'seed-u1', role: 'user', content: 'earlier message', ts: Date.now() - 1000 }],
  }));

  const child = spawn(process.execPath, [
    path.join(ROOT, 'cli.js'), 'run',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--permission-prompt-tool', 'stdio',
    '--session-id', seededId,
    '--perm', 'turbo',
    '--model', 'ollama:fake:1b',
    '-C', ws,
  ], {
    cwd: ROOT,
    env: isolatedEnv(base, data),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  child.stderr.resume();

  const permReqs = [];
  const strayStdout = [];
  let allowExport = false;
  let waitTurn = null;
  let turnEvents = [];
  let initResolve = null;
  const initPromise = new Promise((r) => { initResolve = r; });

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try { ev = JSON.parse(line); } catch { strayStdout.push(line); return; }
    if (ev.type === 'system' && ev.subtype === 'init') { initResolve?.(ev); return; }
    if (ev.type === 'permission_request') {
      permReqs.push(ev);
      const allow = ev.tool_name === 'rewind' || (ev.tool_name === 'export' && allowExport);
      child.stdin.write(`${JSON.stringify({ type: 'permission_response', id: ev.id, behavior: allow ? 'allow' : 'deny' })}\n`);
      return;
    }
    turnEvents.push(ev);
    if (ev.type === 'result' && ev.subtype === 'turn' && waitTurn) {
      const done = waitTurn;
      waitTurn = null;
      const evs = turnEvents;
      turnEvents = [];
      done({ events: evs, result: ev, assistant: evs.filter((x) => x.type === 'assistant').map((x) => x.text).join('\n') });
    }
  });

  const sendTurn = (content) => new Promise((resolve, reject) => {
    turnEvents = [];
    const timer = setTimeout(() => reject(new Error(`timeout waiting for turn: ${content}`)), 45000);
    waitTurn = (r) => { clearTimeout(timer); resolve(r); };
    child.stdin.write(`${JSON.stringify({ type: 'user', content })}\n`);
  });

  try {
    await initPromise;
    assert.deepEqual(strayStdout, [], `non-JSON stdout leaked on --session-id resume: ${strayStdout.join('\n')}`);
    // /note with a connected vault sends the Obsidian note prompt to the model
    await sendTurn('/note Sourdough Starters');
    assert.ok(ollama.calls.at(-1).messages.some((m) => m.role === 'user' && /Create an Obsidian note about Sourdough Starters/.test(String(m.content))));

    // /handoff with --permission-prompt-tool stdio asks via permission_request (denied -> returns draft, no hang)
    const ho = await sendTurn('/handoff next step');
    assert.ok(permReqs.some((p) => p.tool_name === 'handoff' && p.each_time === true), '/handoff asked via permission_request');
    assert.match(ho.assistant, /not started/i);

    // /export overwrite with --permission-prompt-tool stdio: deny preserves file, allow overwrites it
    const expPath = path.join(ws, 'existing.md');
    fs.writeFileSync(expPath, 'ORIGINAL_CONTENT', 'utf8');
    allowExport = false;
    const expDeny = await sendTurn('/export md existing.md');
    assert.ok(permReqs.some((p) => p.tool_name === 'export' && p.each_time === true), '/export overwrite asked via permission_request');
    assert.match(expDeny.assistant, /Export cancelled/i);
    assert.equal(fs.readFileSync(expPath, 'utf8'), 'ORIGINAL_CONTENT');
    allowExport = true;
    const expAllow = await sendTurn('/export md existing.md');
    assert.match(expAllow.assistant, /Exported this chat \(md\)/);
    assert.notEqual(fs.readFileSync(expPath, 'utf8'), 'ORIGINAL_CONTENT');

    // /rewind 1 with --permission-prompt-tool stdio asks via permission_request (allowed -> restores file!)
    await sendTurn('MAKE_CHECKPOINT_FILE');
    assert.ok(fs.existsSync(path.join(ws, 'checkpoint-test.txt')));
    const rw = await sendTurn('/rewind 1');
    assert.ok(permReqs.some((p) => p.tool_name === 'rewind' && p.each_time === true), '/rewind 1 asked via permission_request');
    assert.match(rw.assistant, /Put back 1 file/);
    assert.ok(!fs.existsSync(path.join(ws, 'checkpoint-test.txt')));
    assert.deepEqual(strayStdout, [], `non-JSON stdout leaked: ${strayStdout.join('\n')}`);
  } finally {
    child.stdin.end();
    await new Promise((r) => { child.on('exit', r); setTimeout(r, 8000); });
  }
}
