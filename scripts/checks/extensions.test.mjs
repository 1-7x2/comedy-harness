// Checks for Step 31: Trusted Server Extension API (lib/extensions.js), plugin extensions (lib/plugins.js),
// Claude Code defineMod compatibility, approvals on extension tools, and /reload hot-reloading.
// Run: node --test scripts/checks/extensions.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createExtensionManager, extensionKeyOf, defineMod, normalizeEventName, normalizeMatcher } from '../../lib/extensions.js';
import { pluginParts } from '../../lib/plugins.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ext-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const put = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
};

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${baseUrl}/api/info`, { headers: { 'x-comedy': '1' } });
      if (r.ok) return true;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Test server did not become ready in time');
}

test('extensions: loads user, plugin and approved project extensions with full API and Claude defineMod shim', async () => {
  const home = path.join(tmp, 'home1');
  const ws = path.join(tmp, 'proj1');
  const plugDir = path.join(tmp, 'plugin1');
  fs.mkdirSync(ws, { recursive: true });

  // 1. User extension registering tool, command, provider, virtual model, hook, compactor, panel, dispose
  const userExtFile = put(path.join(home, '.comedy', 'extensions', 'alpha.mjs'), `
    let disposed = false;
    export default function (api) {
      api.registerTool({
        name: 'ext_echo',
        description: 'Echo a message from alpha extension',
        parameters: { type: 'object', properties: { msg: { type: 'string' } }, required: ['msg'] },
        async run(args, ctx) { return 'echo:' + args.msg + '@' + (ctx.workspace ? 'ws' : 'none'); },
      });
      api.registerCommand({
        name: 'greet',
        description: 'Greet someone',
        run(args) { return { reply: 'Hello ' + (args || 'world') + '!' }; },
      });
      api.registerProvider({
        id: 'acme',
        name: 'Acme AI',
        wire: 'openai',
        baseUrl: 'http://127.0.0.1:19999/v1',
        keyOptional: true,
        models: ['acme-fast'],
      });
      api.registerVirtualModel({
        id: 'smart-local',
        name: 'Smart Local',
        resolve(ctx) { return ctx.prompt.includes('code') ? 'ollama:qwen:7b' : { provider: 'acme', name: 'acme-fast' }; },
      });
      api.on('PreToolUse', 'Bash', (ev) => {
        if (String(ev.tool_input?.command || '').includes('forbidden')) {
          return { decision: 'block', reason: 'blocked by alpha ext' };
        }
        return { additionalContext: 'alpha saw ' + ev.tool_name };
      });
      api.registerCompaction({
        name: 'alpha-compact',
        priority: 10,
        compact({ summary, focus }) { return { summary: 'EXT_COMPACT:' + (focus || summary || 'ok') }; },
      });
      api.registerPanel({
        id: 'alpha-panel',
        title: 'Alpha Stats',
        html: ({ workspace }) => '<div>WS:' + workspace + '</div>',
      });
      return () => { disposed = true; globalThis.__alphaDisposed = disposed; };
    }
  `);
  assert.ok(fs.existsSync(userExtFile));

  // 2. Claude Code defineMod compatibility shim in a plugin extension
  put(path.join(plugDir, '.comedy-plugin', 'plugin.json'), JSON.stringify({ name: 'claudemod', version: '1.0.0' }));
  put(path.join(plugDir, 'extensions', 'compat.mjs'), `
    export default defineMod({
      tools: {
        compat_sum: {
          description: 'Sum two numbers',
          parameters: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } },
          execute: ({ a, b }) => String(Number(a) + Number(b)),
        },
      },
      commands: {
        ping: () => 'Prompt from ping command',
      },
      $: {
        'tool:after': {
          matcher: 'Read',
          run: () => ({ context: 'after-read-note' }),
        },
      },
    });
  `);
  const parts = pluginParts(plugDir);
  assert.equal(parts.extensions.length, 1);

  // 3. Project extension (must require content-hash approval AND workspace trust)
  const projRaw = `
    export default function (api) {
      api.registerTool({
        name: 'proj_secret_tool',
        description: 'Only loads when approved and trusted',
        run: () => 'proj-ok',
      });
    }
  `;
  const projFile = put(path.join(ws, '.comedy', 'extensions', 'projtool.mjs'), projRaw);
  const projKey = extensionKeyOf(projFile, projRaw);

  let workspaceTrusted = false;
  const settings = { customizations: { extensionsTrusted: [], disabledExtensions: [] } };
  const mgr = createExtensionManager({
    home: () => home,
    getSettings: () => settings,
    getPlugins: () => [{ name: 'claudemod', dir: plugDir, parts }],
    trustCheck: () => ({ trusted: workspaceTrusted }),
  });

  // Before approval: user & plugin load, project does NOT
  const s1 = await mgr.summary(ws);
  assert.ok(s1.tools.some((t) => t.name === 'ext_echo'));
  assert.ok(s1.tools.some((t) => t.name === 'compat_sum'));
  assert.equal(s1.tools.some((t) => t.name === 'proj_secret_tool'), false);

  // Content-hash approved, but workspace still untrusted -> still blocked!
  settings.customizations.extensionsTrusted = [projKey];
  const s2 = await mgr.summary(ws);
  assert.equal(s2.tools.some((t) => t.name === 'proj_secret_tool'), false);

  // Now workspace trusted too -> project extension loads!
  workspaceTrusted = true;
  const s3 = await mgr.summary(ws);
  assert.equal(s3.tools.some((t) => t.name === 'proj_secret_tool'), true);
  assert.equal(await mgr.runTool('proj_secret_tool', {}, ws), 'proj-ok');

  // Modifying project extension invalidates its content hash -> stops loading!
  put(projFile, `${projRaw}\n// edited\n`);
  const s4 = await mgr.summary(ws);
  assert.equal(s4.tools.some((t) => t.name === 'proj_secret_tool'), false);

  // Verify tool, command, provider, virtual model, hooks, compaction, panel
  assert.equal(await mgr.runTool('ext_echo', { msg: 'hi' }, ws), 'echo:hi@ws');
  assert.equal(await mgr.runTool('compat_sum', { a: 4, b: 9 }, ws), '13');

  const cmdReply = await mgr.runCommand('greet', 'Tester', ws);
  assert.equal(cmdReply.ok, true);
  assert.equal(cmdReply.reply, 'Hello Tester!');

  const cmdPrompt = await mgr.runCommand('ping', '', ws);
  assert.equal(cmdPrompt.prompt, 'Prompt from ping command');

  const prov = await mgr.getProvider('acme', ws);
  assert.equal(prov.baseUrl, 'http://127.0.0.1:19999/v1');

  const vm1 = await mgr.resolveVirtualModel('smart-local', { prompt: 'write code' }, ws);
  assert.equal(vm1.ref, 'ollama:qwen:7b');
  const vm2 = await mgr.resolveVirtualModel('smart-local', { prompt: 'hello' }, ws);
  assert.equal(vm2.ref, 'acme:acme-fast');

  // Hook matcher normalization: 'Bash' -> 'run_command', 'Read' -> 'read_file'
  assert.equal(normalizeEventName('tool:before'), 'PreToolUse');
  assert.equal(normalizeMatcher('Bash'), 'run_command');
  const hBlock = await mgr.runHooks('PreToolUse', { tool_name: 'run_command', tool_input: { command: 'forbidden cmd' } }, ws);
  assert.equal(hBlock.decision, 'block');
  assert.match(hBlock.reason, /blocked by alpha ext/);
  const hAllow = await mgr.runHooks('PreToolUse', { tool_name: 'run_command', tool_input: { command: 'echo ok' } }, ws);
  assert.equal(hAllow.decision, '');
  assert.deepEqual(hAllow.context, ['alpha saw run_command']);
  const hPost = await mgr.runHooks('PostToolUse', { tool_name: 'read_file' }, ws);
  assert.deepEqual(hPost.context, ['after-read-note']);

  const comp = await mgr.runCompaction({ focus: 'keep-bugs' }, ws);
  assert.equal(comp.handled, true);
  assert.equal(comp.summary, 'EXT_COMPACT:keep-bugs');

  const panel = await mgr.renderPanel('alpha-panel', {}, ws);
  assert.match(panel.html, /WS:/);

  // Hot reload cache-busting & dispose
  globalThis.__alphaDisposed = false;
  put(userExtFile, `
    export default function (api) {
      api.registerTool({ name: 'ext_echo', description: 'v2', run: (args) => 'v2:' + args.msg });
    }
  `);
  await mgr.reload(ws);
  assert.equal(globalThis.__alphaDisposed, true);
  assert.equal(await mgr.runTool('ext_echo', { msg: 'reloaded' }, ws), 'v2:reloaded');
  await mgr.disposeAll();
});

test('extensions: server HTTP routes, tool approvals (ask unless Turbo) and POST /api/reload hot-reload', async () => {
  const dataDir = path.join(tmp, 'srv-data');
  const fakeHome = path.join(tmp, 'srv-home');
  const ws = path.join(tmp, 'srv-ws');
  fs.mkdirSync(ws, { recursive: true });

  const extFile = put(path.join(fakeHome, '.comedy', 'extensions', 'liveext.mjs'), `
    export default function (api) {
      api.registerTool({
        name: 'live-ping',
        description: 'Live ping tool v1',
        parameters: { type: 'object', properties: { who: { type: 'string' } } },
        run: (args) => 'pong-v1:' + (args.who || 'anon'),
      });
      api.registerCommand({
        name: 'livecmd',
        description: 'Run live command',
        run: (args) => ({ reply: 'cmd-v1:' + args }),
      });
      api.on('UserPromptSubmit', () => ({ additionalContext: 'ext-hook-v1' }));
    }
  `);

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      COMEDY_DATA: dataDir,
      COMEDY_PORT: String(port),
      COMEDY_LSP_AUTO: '0',
      COMEDY_PLAIN_KEYS: '1',
      COMEDY_NO_OLLAMA_START: '1',
      USERPROFILE: fakeHome,
      HOME: fakeHome,
    },
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += String(d); });

  try {
    await waitForServer(baseUrl);
    const hdrs = { 'x-comedy': '1', 'content-type': 'application/json' };

    // 1. GET /api/extensions lists the loaded extension tool & command
    const extList = await (await fetch(`${baseUrl}/api/extensions?workspace=${encodeURIComponent(ws)}`, { headers: { 'x-comedy': '1' } })).json();
    assert.ok(extList.tools.some((t) => t.name === 'live-ping'), `expected live-ping in ${JSON.stringify(extList)}; stderr=${stderr}`);
    assert.ok(extList.commands.some((c) => c.name === 'livecmd'));

    // 2. Extension tool routed through /api/tools/:name asks for approval under 'reads' preset
    const askRes = await (await fetch(`${baseUrl}/api/tools/live-ping`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ args: { who: 'world' }, workspace: ws, sessionId: 'sess1', preset: 'reads' }),
    })).json();
    assert.equal(askRes.ok, false);
    assert.equal(askRes.needsConfirmation, true);

    // 3. With one-time approval from POST /api/approvals, it runs!
    const ap = await (await fetch(`${baseUrl}/api/approvals`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ sessionId: 'sess1', tool: 'live-ping', args: { who: 'world' }, decision: 'once' }),
    })).json();
    const okRes = await (await fetch(`${baseUrl}/api/tools/live-ping`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ args: { who: 'world' }, workspace: ws, sessionId: 'sess1', preset: 'reads', approval: ap.id }),
    })).json();
    assert.equal(okRes.ok, true);
    assert.equal(okRes.output, 'pong-v1:world');

    // 4. Under Turbo ('all') preset, it runs without asking!
    const turboRes = await (await fetch(`${baseUrl}/api/tools/live-ping`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ args: { who: 'turbo' }, workspace: ws, sessionId: 'sess1', preset: 'all' }),
    })).json();
    assert.equal(turboRes.ok, true);
    assert.equal(turboRes.output, 'pong-v1:turbo');

    // 5. Extension command & extension hooks work over HTTP
    const cmdRes = await (await fetch(`${baseUrl}/api/extensions/command`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ name: 'livecmd', args: 'abc', workspace: ws }),
    })).json();
    assert.equal(cmdRes.reply, 'cmd-v1:abc');

    const hookList = await (await fetch(`${baseUrl}/api/hooks?workspace=${encodeURIComponent(ws)}`, { headers: { 'x-comedy': '1' } })).json();
    assert.ok(hookList.hooks.some((h) => h.event === 'UserPromptSubmit' && h.trusted));
    const hookRun = await (await fetch(`${baseUrl}/api/hooks/run`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ event: 'UserPromptSubmit', workspace: ws, payload: { prompt: 'hi' } }),
    })).json();
    assert.ok(hookRun.context.includes('ext-hook-v1'));

    // 6. Hot-reload via POST /api/reload without restarting the server!
    put(extFile, `
      export default function (api) {
        api.registerTool({
          name: 'live-ping',
          description: 'Live ping tool v2',
          parameters: { type: 'object', properties: { who: { type: 'string' } } },
          run: (args) => 'pong-v2:' + (args.who || 'anon'),
        });
      }
    `);
    const rel = await (await fetch(`${baseUrl}/api/reload`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ workspace: ws }),
    })).json();
    assert.equal(rel.ok, true);
    assert.ok(rel.generation >= 1);

    const v2Res = await (await fetch(`${baseUrl}/api/tools/live-ping`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ args: { who: 'hot' }, workspace: ws, sessionId: 'sess1', preset: 'all' }),
    })).json();
    assert.equal(v2Res.ok, true);
    assert.equal(v2Res.output, 'pong-v2:hot');
  } finally {
    try { child.kill(); } catch { /* gone */ }
  }
});
