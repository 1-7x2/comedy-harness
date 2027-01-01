// Roadmap item 99 part B: terminal parity with the app:
// (a) Chat mode offers the same tools as the app's Chat mode list (shared in public/toolparity.js), minus APP_ONLY.
// (b) delegate_task with background: true, list_agents, one-shot wait before exit, and enter_plan_mode / exit_plan_mode.
// (c) Local model servers (lib/localengines.js) picked by router:auto and default fallback when Ollama has no models.
// (d) Prompt helpers: dateNote (datenote.js), TONE_GUIDE + toneNote (tonetag.js), envLine / pcTools (os.js), COPY_RULE.
// Uses only stand-in loopback servers and throwaway scratch dirs: no downloads, no real providers, no user data.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chatModeTools, APP_ONLY } from '../../public/toolparity.js';
import { COPY_RULE, COPY_RULE_LEAN } from '../../public/report.js';
import { TONE_GUIDE } from '../../public/tonetag.js';
import { screenCaptureWhere } from '../../lib/computer/look.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-parity99b-'));
const closers = [];
after(async () => {
  for (const c of closers) { try { c(); } catch { /* gone */ } }
  for (let i = 0; i < 15; i++) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); return; }
    catch { await new Promise((r) => setTimeout(r, 200)); }
  }
});
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const stripAnsi = (s) => String(s).replace(/\x1b\[[\d;?]*[ -/]*[@-~]/g, '');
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
};

// Tiny solid PNG (same helper as cli-pictures.test.mjs).
function crc32(buf) { let c; const t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let crc = 0xffffffff; for (const b of buf) crc = t[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(w, h, [r, g, b]) {
  const stride = w * 4; const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (stride + 1) + 1 + x * 4; raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function startServer(handler) {
  const srv = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    await handler(req, res, body);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => { srv.closeAllConnections?.(); srv.close(); });
  return `http://127.0.0.1:${srv.address().port}`;
}

async function standInOllama(onChat, { models = [{ name: 'sees:1b', capabilities: ['completion', 'tools', 'vision'] }] } = {}) {
  const seen = [];
  const url = await startServer(async (req, res, body) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/api/tags') return json({ models });
    if (req.url === '/api/show') return json({ capabilities: ['completion', 'tools', 'vision'], model_info: { 'x.context_length': 32768 } });
    if (req.url !== '/api/chat') { res.statusCode = 404; return res.end('{}'); }
    const payload = JSON.parse(body || '{}');
    seen.push(payload);
    const message = onChat ? await onChat(payload, seen.length - 1) : { role: 'assistant', content: 'OK.' };
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.end(`${JSON.stringify({ message: { role: 'assistant', ...message }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 8 })}\n`);
  });
  return { url, seen };
}

let seq = 0;
function setup(settings = {}) {
  const n = ++seq;
  const base = dir(`case${n}`);
  const home = dir(`case${n}`, 'home');
  const data = dir(`case${n}`, 'data');
  const ws = dir(`case${n}`, 'ws');
  const out = dir(`case${n}`, 'out');
  const obs = dir(`case${n}`, 'obs');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    aiBranches: false,
    projectsSeeded: true,
    obsidianVault: '',
    localEngineScan: false,
    updateCheck: false,
    modelsCatalogSync: false,
    autoTitle: false,
    ...settings,
  }));
  const env = {
    ...process.env,
    ...quiet,
    USERPROFILE: home,
    HOME: home,
    COMEDY_DATA: data,
    COMEDY_OUTPUT_DIR: out,
    COMEDY_OBSIDIAN_DATA_BASE: obs,
    COMEDY_POLICY_FILE: path.join(base, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(base, 'nomanaged'),
  };
  return { base, home, data, ws, out, obs, env };
}

function runCli(ctx, args, { stdinText = null, onStdout = null, timeoutMs = 120000 } = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args, '-C', ctx.ws], {
    cwd: ROOT,
    env: ctx.env,
    windowsHide: true,
    stdio: [stdinText !== null || onStdout ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let stdout = ''; let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; onStdout?.(stripAnsi(stdout), child); });
  child.stderr.on('data', (d) => { stderr += d; });
  if (stdinText !== null) child.stdin.end(stdinText);
  return new Promise((resolve) => {
    const t = setTimeout(() => { child.kill(); resolve({ code: -1, stdout: stripAnsi(stdout), stderr: `${stripAnsi(stderr)}\n[timeout]` }); }, timeoutMs);
    child.on('close', (code) => { clearTimeout(t); resolve({ code, stdout: stripAnsi(stdout), stderr: stripAnsi(stderr) }); });
  });
}

// ------------------------------------------------------------------ (a) Chat mode tools
// A chat starts with the everyday ones (T87, 2027-01-02); the others are named in one line of its prompt and load when they are called.
const inReach = (req, all) => { const more = /More tools load when you call them by name: ([^\n]*)/.exec(String(req.messages[0].content))?.[1] || ''; return [...new Set([...(req.tools || []).map((t) => t.function.name), ...all.filter((n) => new RegExp(`\\b${n}\\b`).test(more))])].sort(); };
test('(a) Chat mode offers the same tool names as the shared app Chat mode list (minus APP_ONLY)', { timeout: 180000 }, async () => {
  const { url, seen } = await standInOllama();
  const hasScreen = !!screenCaptureWhere().how;

  // Plain chat turn (no images attached): exact set from shared chatModeTools(..., { terminal: true }).
  const ctx1 = setup({ ollamaUrl: url, webSearch: true });
  const r1 = await runCli(ctx1, ['run', 'tell me about cats', '--mode', 'chat', '--model', 'ollama:sees:1b', '--perm', 'all', '--no-save']);
  assert.equal(r1.code, 0, `${r1.stdout}\n${r1.stderr}`.slice(-1500));
  assert.ok(seen.length >= 1, 'model received the Chat mode request');
  const expected = chatModeTools({ web: true, hasImages: false, screen: hasScreen, terminal: true }).sort();
  const offered = inReach(seen[0], expected);
  assert.deepEqual(offered, expected, 'terminal Chat mode matches shared chatModeTools({ terminal: true })');
  assert.ok(!offered.includes('start_chess') && typeof APP_ONLY.start_chess === 'string', 'start_chess stays app-only with a reason in public/toolparity.js');
  for (const name of ['detect_palette', 'read_image_text', 'create_presentation', 'create_document', 'create_spreadsheet', 'read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'computer', 'create_image', 'create_sound', 'create_video', 'create_3d']) {
    assert.ok(offered.includes(name), `Chat mode includes ${name}`);
  }

  // With a picture attached in Chat mode: look_at_image, pick_color and view_chat_image join as in the app.
  const start2 = seen.length;
  const ctx2 = setup({ ollamaUrl: url, webSearch: true });
  fs.writeFileSync(path.join(ctx2.ws, 'red.png'), png(16, 16, [220, 40, 60]));
  const r2 = await runCli(ctx2, ['run', 'what color is this?', '--mode', 'chat', '--model', 'ollama:sees:1b', '--perm', 'all', '--no-save', '--attach', 'red.png']);
  assert.equal(r2.code, 0, `${r2.stdout}\n${r2.stderr}`.slice(-1500));
  assert.ok(seen.length > start2);
  const expectedWithPic = chatModeTools({ web: true, hasImages: true, hasPictures: true, screen: hasScreen, terminal: true }).sort();
  const offeredWithPic = inReach(seen[start2], expectedWithPic);
  assert.deepEqual(offeredWithPic, expectedWithPic, 'Chat mode with a picture adds look_at_image, pick_color and view_chat_image');
});

// ------------------------------------------------------------------ (b) background delegate_task, list_agents, enter/exit_plan_mode
test('(b) delegate_task background: true + list_agents: helper is listed and awaited before one-shot exit', { timeout: 180000 }, async () => {
  const mainReqs = [];
  let helperStarted = false;
  let helperDone = false;

  const { url } = await standInOllama(async (payload) => {
    const sys = String(payload.messages?.[0]?.content || '');
    if (sys.includes('helper agent')) {
      helperStarted = true;
      await new Promise((r) => setTimeout(r, 300));
      helperDone = true;
      return { content: 'Background helper report: all 3 checks green.' };
    }
    mainReqs.push(payload);
    const toolCount = (payload.messages || []).filter((m) => m.role === 'tool').length;
    if (toolCount === 0) {
      return { content: '', tool_calls: [{ function: { name: 'delegate_task', arguments: { task: 'run background audit', background: true } } }] };
    }
    if (toolCount === 1) {
      return { content: '', tool_calls: [{ function: { name: 'list_agents', arguments: {} } }] };
    }
    return { content: 'Main agent finished.' };
  });

  const ctx = setup({ ollamaUrl: url });
  const r = await runCli(ctx, ['run', 'Start a background helper and list active agents', '--model', 'ollama:sees:1b', '--mode', 'agent', '--perm', 'all', '--no-save']);
  assert.equal(r.code, 0, `${r.stdout}\n${r.stderr}`.slice(-1500));
  assert.ok(mainReqs.length >= 3, `expected at least 3 main model requests, got ${mainReqs.length}`);

  // Request 2 (after delegate_task): delegate_task returned immediately with background notice.
  const toolAfterBg = (mainReqs[1].messages || []).filter((m) => m.role === 'tool').map((m) => m.content);
  assert.match(toolAfterBg[0], /Started the background helper/, 'delegate_task background: true started without waiting');

  // Request 3 (after list_agents): list_agents lists the helper with its state and task.
  const toolsAfterList = (mainReqs[2].messages || []).filter((m) => m.role === 'tool').map((m) => m.content);
  assert.ok(toolsAfterList.length >= 2);
  assert.match(toolsAfterList[1], /helper "helper" \[(running|done)\] \(background\): run background audit/, 'list_agents lists the helper and its state');

  // One-shot run waited for the background helper to finish before exiting, and printed its short line.
  assert.equal(helperStarted, true, 'background helper ran');
  assert.equal(helperDone, true, 'one-shot run waited for background helper before exiting');
  assert.match(r.stdout, /Background helper “helper” finished: Background helper report: all 3 checks green/, 'terminal printed the short completion line');
});

test('(b) background helper result is delivered to the model as a note on the next turn', { timeout: 180000 }, async () => {
  const mainReqs = [];
  const { url } = await standInOllama(async (payload) => {
    const sys = String(payload.messages?.[0]?.content || '');
    if (sys.includes('helper agent')) {
      return { content: 'Audit complete: found 42 items.' };
    }
    mainReqs.push(payload);
    const toolCount = (payload.messages || []).filter((m) => m.role === 'tool').length;
    if (mainReqs.length === 1 && toolCount === 0) {
      return { content: '', tool_calls: [{ function: { name: 'delegate_task', arguments: { task: 'count items', background: true } } }] };
    }
    return { content: `Ack turn ${mainReqs.length}.` };
  });

  const ctx = setup({ ollamaUrl: url });
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '-C', ctx.ws, '--model', 'ollama:sees:1b', '--mode', 'agent', '--perm', 'all', '--no-save'], {
    cwd: ROOT, env: ctx.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let out = ''; let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  let code = null;
  child.on('close', (c) => { code = c; });
  const waitFor = async (fn, what, ms = 60000) => {
    const t0 = Date.now();
    while (!fn()) {
      if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}\nOUT:\n${stripAnsi(out).slice(-1500)}\nERR:\n${stripAnsi(err).slice(-800)}`);
      await new Promise((r) => setTimeout(r, 80));
    }
  };
  try {
    await waitFor(() => /Comedy Harness/.test(stripAnsi(out)), 'banner');
    child.stdin.write('Kick off the counter helper\n');
    await waitFor(() => /Background helper “helper” finished/.test(stripAnsi(out)) && /Ack turn 2/.test(stripAnsi(out)), 'background helper finished and turn 1 done');
    child.stdin.write('What did the helper report?\n');
    await waitFor(() => /Ack turn 3/.test(stripAnsi(out)), 'turn 2 reply');
    child.stdin.write('/exit\n');
    await waitFor(() => code !== null, 'exit');
    assert.equal(code, 0, err);
    const allMainText = mainReqs.slice(1).flatMap((req) => (req.messages || []).map((m) => String(m.content || ''))).join('\n');
    assert.match(allMainText, /\[Background helper helper finished\. Its report:[\s\S]*Audit complete: found 42 items\./, 'background helper result delivered as a note to the model');
  } finally {
    child.kill();
  }
});

test('(b) enter_plan_mode switches to Plan mode and exit_plan_mode shows the plan and asks (y/N): before Agent mode', { timeout: 180000 }, async () => {
  // 1. Approved: enter_plan_mode -> Plan mode (read-only) -> exit_plan_mode (y) -> Agent mode
  const reqsApprove = [];
  const approveOllama = await standInOllama(async (payload) => {
    reqsApprove.push(payload);
    const tools = (payload.tools || []).map((t) => t.function.name);
    const toolCount = (payload.messages || []).filter((m) => m.role === 'tool').length;
    if (toolCount === 0) {
      return { content: '', tool_calls: [{ function: { name: 'enter_plan_mode', arguments: { reason: 'Design first' } } }] };
    }
    if (toolCount === 1) {
      assert.match(String(payload.messages[0].content), /Mode: plan/, 'switched system prompt to Plan mode');
      assert.ok(!tools.includes('write_file'), 'Plan mode removes write tools');
      assert.ok(tools.includes('exit_plan_mode'), 'Plan mode offers exit_plan_mode');
      return { content: '', tool_calls: [{ function: { name: 'exit_plan_mode', arguments: { title: 'Widget Plan', plan: '1. Add widget\n2. Test widget' } } }] };
    }
    assert.match(String(payload.messages[0].content), /Mode: agent/, 'approved exit_plan_mode switched back to Agent mode');
    assert.ok(tools.includes('write_file'), 'Agent mode restores write tools');
    return { content: 'Plan approved and ready to implement.' };
  });

  const ctx1 = setup({ ollamaUrl: approveOllama.url });
  let answered1 = false;
  const r1 = await runCli(ctx1, ['run', 'Plan and implement the widget', '--model', 'ollama:sees:1b', '--mode', 'agent', '--perm', 'all', '--no-save'], {
    onStdout: (out, child) => {
      if (!answered1 && /Approve this plan and switch to Agent Mode\? \(y\/N\): /.test(out)) {
        answered1 = true;
        child.stdin.write('y\n');
      }
    },
  });
  assert.equal(r1.code, 0, `${r1.stdout}\n${r1.stderr}`.slice(-1500));
  assert.equal(reqsApprove.length, 3, 'enter_plan_mode -> exit_plan_mode -> final reply');
  assert.match(r1.stdout, /Mode → plan \(Design first\)/);
  assert.match(r1.stdout, /Plan: Widget Plan/);
  assert.match(r1.stdout, /Approve this plan and switch to Agent Mode\? \(y\/N\): /);
  assert.match(r1.stdout, /Mode → agent/);

  // 2. Declined: exit_plan_mode (n) stays in Plan mode and stops the turn to wait for feedback
  const reqsDecline = [];
  const declineOllama = await standInOllama(async (payload) => {
    reqsDecline.push(payload);
    return { content: '', tool_calls: [{ function: { name: 'exit_plan_mode', arguments: { title: 'Draft', plan: '1. Draft step' } } }] };
  });
  const ctx2 = setup({ ollamaUrl: declineOllama.url });
  let answered2 = false;
  const r2 = await runCli(ctx2, ['run', 'Make a plan', '--model', 'ollama:sees:1b', '--mode', 'plan', '--perm', 'reads', '--no-save'], {
    onStdout: (out, child) => {
      if (!answered2 && /Approve this plan and switch to Agent Mode\? \(y\/N\): /.test(out)) {
        answered2 = true;
        child.stdin.write('n\n');
      }
    },
  });
  assert.equal(r2.code, 0, `${r2.stdout}\n${r2.stderr}`.slice(-1500));
  assert.equal(reqsDecline.length, 1, 'declined exit_plan_mode stops the turn cleanly');
  assert.match(r2.stdout, /Approve this plan and switch to Agent Mode\? \(y\/N\): /);
  assert.doesNotMatch(r2.stdout, /Mode → agent/, 'declining keeps Plan mode');
});

// ------------------------------------------------------------------ (c) Local model server in router:auto and default fallback
test('(c) stand-in local model server is picked by router:auto and default fallback when Ollama has no models', { timeout: 180000 }, async () => {
  const emptyOllama = await standInOllama(null, { models: [] });
  const localSeen = [];
  const localUrl = await startServer((req, res, body) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/models') return json({ data: [{ id: 'standin-local-7b', object: 'model', owned_by: 'llamacpp' }] });
    if (req.url === '/props') return json({ default_generation_settings: { n_ctx: 16384 }, model_alias: 'standin-local-7b' });
    if (req.url !== '/v1/chat/completions') { res.statusCode = 404; return res.end('{}'); }
    const p = JSON.parse(body || '{}');
    localSeen.push(p);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `Local server answered as ${p.model}` } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 5 } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });

  // 1. router:auto picks the local model server when Ollama has nothing and no cloud key is set
  const ctxRouter = setup({
    ollamaUrl: emptyOllama.url,
    localEngineScan: false,
    localEngines: [{ name: 'Stand-in Local', url: localUrl }],
  });
  const rRouter = await runCli(ctxRouter, ['run', 'Say hi', '--model', 'router:auto', '--perm', 'reads', '--max-turns', '1', '--no-save', '--output-format', 'json']);
  assert.equal(rRouter.code, 0, `${rRouter.stdout}\n${rRouter.stderr}`.slice(-1500));
  const routerLine = rRouter.stdout.trim().split(/\r?\n/).reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(routerLine, `expected JSON result:\n${rRouter.stdout}\n${rRouter.stderr}`);
  const routerRes = JSON.parse(routerLine);
  assert.equal(routerRes.is_error, false, routerRes.error || '');
  assert.equal(routerRes.result, 'Local server answered as standin-local-7b');
  assert.equal(localSeen.length, 1);
  assert.equal(localSeen[0].model, 'standin-local-7b');

  // 2. Default fallback (no --model flag) also falls back to the running local model server
  const ctxDefault = setup({
    ollamaUrl: emptyOllama.url,
    localEngineScan: false,
    localEngines: [{ name: 'Stand-in Local', url: localUrl }],
  });
  const rDef = await runCli(ctxDefault, ['run', 'Say hi again', '--perm', 'reads', '--max-turns', '1', '--no-save', '--output-format', 'json']);
  assert.equal(rDef.code, 0, `${rDef.stdout}\n${rDef.stderr}`.slice(-1500));
  const defLine = rDef.stdout.trim().split(/\r?\n/).reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(defLine, `expected JSON result:\n${rDef.stdout}\n${rDef.stderr}`);
  const defRes = JSON.parse(defLine);
  assert.equal(defRes.is_error, false, defRes.error || '');
  assert.equal(defRes.model, 'local-stand-in-local:standin-local-7b');
  assert.equal(defRes.result, 'Local server answered as standin-local-7b');
  assert.equal(localSeen.length, 2);
});

// ------------------------------------------------------------------ (d) Prompt helpers: datenote, tonetag, envLine/pcTools, COPY_RULE
test('(d) prompt carries envLine/pcTools, COPY_RULE, TONE_GUIDE/toneNote and dateNote under the app’s conditions', { timeout: 240000 }, async () => {
  const { url, seen } = await standInOllama();

  // 1. Agent mode + work request + tone tag (/s): envLine, COPY_RULE_LEAN, TONE_GUIDE, toneNote, and dateNote all present
  const ctx1 = setup({ ollamaUrl: url });
  const r1 = await runCli(ctx1, ['run', 'Edit notes.md for today’s release /s', '--model', 'ollama:sees:1b', '--mode', 'agent', '--perm', 'reads', '--no-save']);
  assert.equal(r1.code, 0, `${r1.stdout}\n${r1.stderr}`.slice(-1500));
  const sys1 = String(seen[0].messages[0].content);
  const usr1 = String(seen[0].messages[1].content);
  assert.match(sys1, new RegExp(`Environment: .*; run_command uses .*; .*Node ${process.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), 'envLine with pcTools is in the system prompt');
  assert.ok(sys1.includes(COPY_RULE_LEAN), 'COPY_RULE_LEAN is in the Ollama agent system prompt');
  assert.ok(sys1.includes(TONE_GUIDE), 'TONE_GUIDE is added when the message uses a tone tag');
  assert.match(usr1, /\[Reading guide added by Comedy Harness, not typed by the user: “\/s” = sarcastic/, 'toneNote reading guide goes with the user message');
  assert.match(usr1, /\[From Comedy Harness, not typed by the user: today is /, 'dateNote goes with a work/date message');

  // 2. Agent mode + plain work request without tone tag on Ollama: envLine + COPY_RULE_LEAN + dateNote, no TONE_GUIDE (lean)
  const at2 = seen.length;
  const ctx2 = setup({ ollamaUrl: url });
  const r2 = await runCli(ctx2, ['run', 'Edit notes.md', '--model', 'ollama:sees:1b', '--mode', 'agent', '--perm', 'reads', '--no-save']);
  assert.equal(r2.code, 0, `${r2.stdout}\n${r2.stderr}`.slice(-1500));
  const sys2 = String(seen[at2].messages[0].content);
  const usr2 = String(seen[at2].messages[1].content);
  assert.match(sys2, /Environment: /);
  assert.ok(sys2.includes(COPY_RULE_LEAN));
  assert.ok(!sys2.includes(TONE_GUIDE), 'lean Ollama agent prompt omits TONE_GUIDE when no tone tag/slang is present');
  assert.match(usr2, /\[From Comedy Harness, not typed by the user: today is /, 'work turn gets dateNote');

  // 3. Chat mode + small talk ("hi"): TONE_GUIDE + COPY_RULE, no Environment:, and NO dateNote
  const at3 = seen.length;
  const ctx3 = setup({ ollamaUrl: url });
  const r3 = await runCli(ctx3, ['run', 'hi', '--model', 'ollama:sees:1b', '--mode', 'chat', '--perm', 'reads', '--no-save']);
  assert.equal(r3.code, 0, `${r3.stdout}\n${r3.stderr}`.slice(-1500));
  const sys3 = String(seen[at3].messages[0].content);
  const usr3 = String(seen[at3].messages[1].content);
  assert.ok(sys3.includes(TONE_GUIDE), 'Chat mode includes TONE_GUIDE');
  assert.ok(sys3.includes(COPY_RULE), 'Chat mode includes COPY_RULE');
  assert.ok(!sys3.includes('Environment: '), 'Chat mode omits Environment line as the app does');
  assert.ok(!sys3.includes('today is ') && !usr3.includes('today is '), 'small talk ("hi") gets no dateNote');

  // 4. Chat mode + date question: user message DOES get dateNote
  const at4 = seen.length;
  const ctx4 = setup({ ollamaUrl: url });
  const r4 = await runCli(ctx4, ['run', 'what day is it today?', '--model', 'ollama:sees:1b', '--mode', 'chat', '--perm', 'reads', '--no-save']);
  assert.equal(r4.code, 0, `${r4.stdout}\n${r4.stderr}`.slice(-1500));
  assert.match(String(seen[at4].messages[1].content), /\[From Comedy Harness, not typed by the user: today is /, 'date question in Chat mode gets dateNote');

  // 5. Plan mode: Environment line present, COPY_RULE absent (read-only mode)
  const at5 = seen.length;
  const ctx5 = setup({ ollamaUrl: url });
  const r5 = await runCli(ctx5, ['run', 'Inspect app.js', '--model', 'ollama:sees:1b', '--mode', 'plan', '--perm', 'reads', '--no-save']);
  assert.equal(r5.code, 0, `${r5.stdout}\n${r5.stderr}`.slice(-1500));
  const sys5 = String(seen[at5].messages[0].content);
  assert.match(sys5, /Environment: /);
  assert.ok(!sys5.includes(COPY_RULE) && !sys5.includes(COPY_RULE_LEAN), 'Plan mode omits COPY_RULE');
});

// The app's own list_agents read s.subagents, which nothing fills: helpers are recorded in s.subagentLogs
// (runSubagentCore), so the app always said none were running.
test('the app’s list_agents lists the helpers this chat recorded', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const at = app.indexOf("if (tc.name === 'list_agents') {");
  const body = app.slice(at, at + 900);
  assert.ok(at > 0);
  assert.match(body, /s\.subagentLogs \|\| \[\]/);
  assert.doesNotMatch(body, /s\.subagents\b/);
  assert.match(app, /\(s\.subagentLogs \|\|= \[\]\)\.push\(logEntry\)/, 'where the helpers are recorded');
});
