import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI_PATH = path.join(ROOT, 'cli.js');

const safeEnv = (dataDir, extra = {}) => ({
  ...process.env,
  COMEDY_DATA: dataDir,
  COMEDY_OUTPUT_DIR: path.join(dataDir, 'out'),
  COMEDY_OBSIDIAN_DATA_BASE: path.join(dataDir, 'obsidian'),
  COMEDY_CODETOOLS_AUTO: '0',
  COMEDY_LSP_AUTO: '0',
  COMEDY_ENGINE_AUTO: '0',
  COMEDY_BRIDGE_AUTO: '0',
  COMEDY_IDE_AUTO: '0',
  COMEDY_NO_REVEAL: '1',
  COMEDY_SEARCH_SOURCES: 'off',
  COMEDY_UPDATE_WINDOW: 'hidden',
  COMEDY_WAKE_TASK: '0',
  ...extra,
});

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ------------------------------------------------------------------ 1. lib/cli/plugins.js
test('cli/plugins: market add rejects "..", ".", and non-ASCII names without wiping DATA or marketplaces/', async () => {
  const { createCliPlugins } = await import('../../lib/cli/plugins.js');
  const tmp = mkTmp('comedy-r3-plug-');
  const origExit = process.exitCode;
  try {
    const dataDir = path.join(tmp, 'data');
    const sentinel = path.join(dataDir, 'settings.json');
    const otherMarket = path.join(dataDir, 'marketplaces', 'good-one', 'keep.txt');
    fs.mkdirSync(path.dirname(otherMarket), { recursive: true });
    fs.writeFileSync(sentinel, '{"important":true}', 'utf8');
    fs.writeFileSync(otherMarket, 'keep-me', 'utf8');

    const added = [];
    const srv = {
      DATA: dataDir,
      pluginReg: {
        list: () => [],
        marketplaces: () => [],
        addMarket: (m) => added.push(m),
      },
      pluginsChanged: () => {},
    };
    const { cliPlugin } = createCliPlugins({ CLI_FILE: CLI_PATH, askOn: () => async () => true, callCliModel: async () => ({}), getAvailableCliModel: async () => null, rtkOn: () => false, srv });

    for (const badName of ['..', '.', '플러그인']) {
      const srcDir = path.join(tmp, `mkt-${badName === '..' ? 'dotdot' : badName === '.' ? 'dot' : 'unicode'}`);
      fs.mkdirSync(srcDir, { recursive: true });
      fs.writeFileSync(path.join(srcDir, 'marketplace.json'), JSON.stringify({ name: badName, description: 'bad', plugins: [] }), 'utf8');
      process.exitCode = 0;
      await cliPlugin({ rest: ['market', 'add', srcDir], yes: true }, tmp);
      assert.equal(process.exitCode, 1, `bad marketplace name "${badName}" must fail with exitCode 1`);
      assert.ok(fs.existsSync(sentinel), `DATA/settings.json must survive bad marketplace name "${badName}"`);
      assert.ok(fs.existsSync(otherMarket), `DATA/marketplaces/good-one must survive bad marketplace name "${badName}"`);
    }
    assert.equal(added.length, 0);
  } finally {
    process.exitCode = origExit;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('cli/plugins: remove/enable/disable set exitCode = 1 when name is missing or unknown', async () => {
  const { createCliPlugins } = await import('../../lib/cli/plugins.js');
  const origExit = process.exitCode;
  const origLog = console.log;
  const origErr = console.error;
  const logs = [];
  const errs = [];
  try {
    console.log = (...a) => logs.push(a.join(' '));
    console.error = (...a) => errs.push(a.join(' '));
    const srv = {
      DATA: os.tmpdir(),
      pluginReg: {
        list: () => [],
        marketplaces: () => [],
        remove: async () => false,
        setEnabled: () => false,
      },
      pluginsChanged: () => {},
    };
    const { cliPlugin } = createCliPlugins({ CLI_FILE: CLI_PATH, askOn: () => async () => true, callCliModel: async () => ({}), getAvailableCliModel: async () => null, rtkOn: () => false, srv });

    for (const args of [['remove'], ['remove', 'ghost'], ['enable'], ['disable', 'ghost']]) {
      process.exitCode = 0;
      await cliPlugin({ rest: args, yes: true }, os.tmpdir());
      assert.equal(process.exitCode, 1, `comedy plugin ${args.join(' ')} must set exitCode = 1`);
    }
    assert.ok(!logs.concat(errs).some((l) => l.includes('undefined')), 'must not print "undefined"');
  } finally {
    console.log = origLog;
    console.error = origErr;
    process.exitCode = origExit;
  }
});

test('cli/plugins: cliPluginEval rejects sibling-dir traversal in eval case files', async () => {
  const { createCliPlugins } = await import('../../lib/cli/plugins.js');
  const tmp = mkTmp('comedy-r3-eval-');
  const origMkdtemp = fs.mkdtempSync;
  const origLog = console.log;
  const origErr = console.error;
  try {
    console.log = () => {};
    console.error = () => {};
    const fixedDir = path.join(tmp, 'comedy-eval-fixed');
    const siblingFile = path.join(tmp, 'comedy-eval-fixed-evil', 'pwn.txt');
    const stubCli = path.join(tmp, 'stub-cli.mjs');
    fs.writeFileSync(stubCli, 'console.log(JSON.stringify({ type: "result", result: "ok" }));\n', 'utf8');
    const evalFile = path.join(tmp, 'case.json');
    fs.writeFileSync(evalFile, JSON.stringify([{
      name: 'traversal-case',
      prompt: 'hi',
      files: { '../comedy-eval-fixed-evil/pwn.txt': 'pwned' },
      expect: { contains: ['ok'] },
    }]), 'utf8');

    fs.mkdtempSync = (prefix) => {
      if (String(prefix).includes('comedy-eval-')) {
        fs.mkdirSync(fixedDir, { recursive: true });
        return fixedDir;
      }
      return origMkdtemp(prefix);
    };
    const srv = {
      DATA: tmp,
      pluginReg: {
        list: () => [{ name: 'demo', parts: { evals: [evalFile] } }],
        marketplaces: () => [],
      },
      pluginsChanged: () => {},
    };
    const { cliPlugin } = createCliPlugins({ CLI_FILE: stubCli, askOn: () => async () => true, callCliModel: async () => ({}), getAvailableCliModel: async () => null, rtkOn: () => false, srv });
    await cliPlugin({ rest: ['eval', 'demo'], perm: 'workspace' }, tmp);
    assert.equal(fs.existsSync(siblingFile), false, 'sibling traversal file must NOT be created outside eval temp dir');
  } finally {
    fs.mkdtempSync = origMkdtemp;
    console.log = origLog;
    console.error = origErr;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 2. lib/cli/flags.js
test('cli/flags: comedy test accepts --base <url>, --base=<url>, and --headed', async () => {
  const { createFlags } = await import('../../lib/cli/flags.js');
  const { parseFlags } = createFlags({ cmd: 'test' });
  const a = parseFlags(['login', '--base', 'http://127.0.0.1:4123', '--headed']);
  assert.deepEqual(a.unknown, [], 'must not reject --base or --headed as unknown options');
  assert.equal(a.base, 'http://127.0.0.1:4123');
  assert.equal(a.headed, true);
  assert.deepEqual(a.rest, ['login']);

  const b = parseFlags(['--base=http://127.0.0.1:5000', 'smoke']);
  assert.deepEqual(b.unknown, []);
  assert.equal(b.base, 'http://127.0.0.1:5000');
  assert.deepEqual(b.rest, ['smoke']);
});

// ------------------------------------------------------------------ 3. lib/cli/subcommands.js
test('cli/subcommands: projects find ignores empty path, keeps remote URIs, env add rejects regular file, and mcp/rea exit 1 on failure', async () => {
  const { createSubcommands } = await import('../../lib/cli/subcommands.js');
  const tmp = mkTmp('comedy-r3-sub-');
  const regularFile = path.join(tmp, 'not-a-dir.txt');
  fs.writeFileSync(regularFile, 'hello', 'utf8');
  const origExit = process.exit;
  const origExitCode = process.exitCode;
  const origLog = console.log;
  const origErr = console.error;
  const calls = [];
  const runWith = async (srv, cmd, opts) => {
    let exited = null;
    process.exitCode = 0;
    process.exit = (code = 0) => { if (exited === null) exited = code; throw new Error(`__EXIT_${code}__`); };
    try {
      const fn = createSubcommands({
        askOn: () => async () => true,
        CLI_FILE: CLI_PATH,
        cliAgo: () => 'now',
        cliFmtBytes: (n) => `${n}B`,
        cliManageOllama: async () => ({ ok: true }),
        cliReaLook: async () => { throw new Error('rea boom'); },
        cliSkillDoctor: () => {},
        mcpServe: async () => {},
        normalizePerm: (p) => p || 'reads',
        rawArgs: [],
        realStdout: () => {},
        srv,
        askTextOn: () => async () => '',
      });
      await fn(cmd, opts, tmp);
    } catch (e) {
      if (!/^__EXIT_\d+__$/.test(e.message)) throw e;
    } finally {
      process.exit = origExit;
    }
    return exited;
  };
  try {
    console.log = () => {};
    console.error = () => {};

    // a) projects show "." must NOT match a project with empty path ""
    const srvProjects = {
      settings: { environments: [] },
      callApi: async (method, url, body) => {
        calls.push({ method, url, body });
        if (method === 'GET' && url === '/api/projects') return [{ id: 'p1', name: 'EmptyPath', path: '' }];
        if (method === 'POST' && url === '/api/projects') return { id: 'p2', name: body.name || 'Remote', path: body.path };
        return {};
      },
      stopMcp: () => {},
      stopRea: () => {},
    };
    const showCode = await runWith(srvProjects, 'projects', { rest: ['show', '.'] });
    assert.equal(showCode, 1, 'projects show "." must not match a project whose path is ""');

    // b) projects add ssh://user@host/repo must preserve ssh:// URI (not path.resolve it)
    const addCode = await runWith(srvProjects, 'projects', { rest: ['add', 'ssh://alice@example.com/srv/app', 'RemoteApp'] });
    assert.equal(addCode, 0);
    const postCall = calls.find((c) => c.method === 'POST' && c.url === '/api/projects');
    assert.equal(postCall?.body?.path, 'ssh://alice@example.com/srv/app');

    // c) env add <name> <regular-file> must reject regular files
    const envCode = await runWith(srvProjects, 'env', { rest: ['add', 'badenv', regularFile] });
    assert.equal(envCode, 1, 'env add must reject a regular file instead of a directory');

    // d) mcp connect error must exit 1
    const srvFail = {
      settings: { permissions: { askBeforeDownload: false } },
      mcpWouldDownload: () => false,
      tools: { manage_mcp: async () => { throw new Error('connect failed'); } },
      stopMcp: () => {},
      stopRea: () => {},
    };
    const mcpCode = await runWith(srvFail, 'mcp', { rest: ['connect', 'broken'] });
    assert.equal(mcpCode, 1, 'comedy mcp connect failure must exit 1');

    // e) rea error must exit 1
    const reaCode = await runWith(srvFail, 'rea', { rest: ['missing.bin'] });
    assert.equal(reaCode, 1, 'comedy rea failure must exit 1');
  } finally {
    process.exit = origExit;
    process.exitCode = origExitCode;
    console.log = origLog;
    console.error = origErr;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 4. lib/cli/managers.js
test('cli/managers: search preserves multi-word queries and schedule change accepts local provider + uppercase field', async () => {
  const { createCliManagers } = await import('../../lib/cli/managers.js');
  let searchedQuery = '';
  const srv = {
    settings: {
      automations: [{ id: 'a1', name: 'Daily', every: 'daily', time: '09:00', prompt: 'hi', enabled: true }],
    },
    PROVIDER_MAP: {},
    automationsView: () => srv.settings.automations,
    searchSessions: async (q) => { searchedQuery = q; return { total: 0, results: [] }; },
    saveSettings: async () => {},
  };
  const { cliManageSessions, cliManageAutomations } = createCliManagers({
    askOn: () => async () => true,
    askTextOn: () => async () => '',
    cliFindSession: async () => ({ session: null, error: 'none' }),
    cliListChats: async () => {},
    srv,
    live: { cliAgo: () => 'now' },
  });

  await cliManageSessions(['search', 'fix', 'bug'], { workspace: os.tmpdir(), say: (p) => p, sayErr: (m) => m });
  assert.equal(searchedQuery, 'fix bug');
  // Single string containing two unquoted words (as /search passes) must NOT be turned into an exact phrase "\"fix bug\""
  await cliManageSessions(['search', 'fix bug'], { workspace: os.tmpdir(), say: (p) => p, sayErr: (m) => m });
  assert.equal(searchedQuery, 'fix bug', 'unquoted multi-word search arg must not be forced into exact-phrase quotes');

  // Schedule change with uppercase field name and local provider (lmstudio:...)
  const r = await cliManageAutomations(['change', 'a1', 'MODEL', 'lmstudio:qwen3-8b'], { say: (p) => p, sayErr: (m) => m });
  assert.equal(r.ok, true, `expected local provider lmstudio:* and uppercase field MODEL to succeed, got: ${r.out}`);
  assert.deepEqual(srv.settings.automations[0].model, { provider: 'lmstudio', name: 'qwen3-8b' });
});

// ------------------------------------------------------------------ 5. lib/cli/settings.js
test('cli/settings: folder strips surrounding quotes and accepts case-insensitive NONE', async () => {
  const { manageSettings } = await import('../../lib/cli/settings.js');
  const tmp = mkTmp('comedy-r3-set-');
  const quotedDir = path.join(tmp, 'My Folder With Spaces');
  fs.mkdirSync(quotedDir, { recursive: true });
  try {
    const patches = [];
    const srv = {
      settings: { defaultWorkspace: '', fastModel: 'ollama:llama3', permissions: { allowlistDomains: ['example.com'] } },
      callApi: async (_m, _u, patch) => {
        patches.push(patch);
        if (patch.permissions) srv.settings.permissions = { ...srv.settings.permissions, ...patch.permissions };
        else Object.assign(srv.settings, patch);
        return srv.settings;
      },
    };
    const r1 = await manageSettings(srv, ['folder', `"${quotedDir}"`], { say: (p) => p, sayErr: (m) => m });
    assert.equal(r1.ok, true, `quoted folder path must succeed, got: ${r1.out}`);
    assert.equal(srv.settings.defaultWorkspace, quotedDir);

    const r2 = await manageSettings(srv, ['folder', 'NONE'], { say: (p) => p, sayErr: (m) => m });
    assert.equal(r2.ok, true);
    assert.equal(srv.settings.defaultWorkspace, '');

    const r3 = await manageSettings(srv, ['fast-model', 'None'], { say: (p) => p, sayErr: (m) => m });
    assert.equal(r3.ok, true);
    assert.equal(srv.settings.fastModel, '');

    const r4 = await manageSettings(srv, ['allowed-sites', 'NONE'], { say: (p) => p, sayErr: (m) => m });
    assert.equal(r4.ok, true);
    assert.deepEqual(srv.settings.permissions.allowlistDomains, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 6. lib/cli/attaching.js
test('cli/attaching: rejects oversized files by stat size BEFORE calling fs.readFileSync', async () => {
  const { createAttaching } = await import('../../lib/cli/attaching.js');
  const tmp = mkTmp('comedy-r3-att-');
  const bigTxt = path.join(tmp, 'big.txt');
  fs.writeFileSync(bigTxt, Buffer.alloc(2_100_000, 0x61)); // > 2 MB
  const bigPng = path.join(tmp, 'big.png');
  fs.writeFileSync(bigPng, Buffer.alloc(15_100_000, 0x00)); // > 15 MB
  const origRead = fs.readFileSync;
  let readCalled = 0;
  try {
    fs.readFileSync = (...a) => { readCalled++; return origRead(...a); };
    const { loadCliAttachment } = createAttaching({
      cliId: () => 'id1',
      cliLimit: () => 8192,
      expandHome: (p) => p,
      localBase: () => tmp,
      srv: {},
      live: { cust: { skills: [], rules: [] } },
    });
    await assert.rejects(() => loadCliAttachment(bigTxt), /over 2 MB/);
    await assert.rejects(() => loadCliAttachment(bigPng), /over 15 MB/);
    assert.equal(readCalled, 0, 'fs.readFileSync must NOT be called for files exceeding size limit');
  } finally {
    fs.readFileSync = origRead;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 7. lib/cli/memory.js
test('cli/memory: guards missing project metadata on --project export without crashing', async () => {
  const { createCliMemory } = await import('../../lib/cli/memory.js');
  const tmp = mkTmp('comedy-r3-mem-');
  try {
    const srv = {
      settings: { savedInfo: [], memories: [], memoryOn: true },
      memoryCenter: {
        exportNotes: async () => ({ notes: [], project: null }),
        exportFile: () => ({ memories: [], savedInfo: [] }),
        overview: async () => ({ savedInfo: [], memories: [], notes: [], on: { saved: true, chats: true, project: true }, project: null }),
      },
      projectMemory: { list: async () => [] },
      memoryKeeper: { fresh: () => {} },
    };
    const mem = createCliMemory({ srv, askOn: () => async () => true, realStdout: () => {} });
    const outFile = path.join(tmp, 'proj-mem.json');
    const r = await mem.manage(['export', outFile], { workspace: tmp, project: true, say: (p) => p, sayErr: (m) => m });
    assert.equal(r.ok, true, `export with null project metadata must not crash, got: ${r.out}`);
    // Also test default filename when out.project is missing
    const r2 = await mem.manage(['export'], { workspace: tmp, project: true, say: (p) => p, sayErr: (m) => m });
    assert.equal(r2.ok, true, `default-filename export with null project must not crash, got: ${r2.out}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 8. lib/cli/extratools.js
test('cli/extratools: cliView marks read_file stale after move_file (from/to)', async () => {
  const { createExtraTools } = await import('../../lib/cli/extratools.js');
  const toolMeta = new WeakMap();
  const mReadSrc = { role: 'tool', content: 'old content of a.js' };
  const mMove = { role: 'tool', content: 'moved a.js -> b.js' };
  toolMeta.set(mReadSrc, { name: 'read_file', args: { path: 'src/a.js' }, ok: true, order: 1 });
  toolMeta.set(mMove, { name: 'move_file', args: { from: 'src/a.js', to: 'src/b.js' }, ok: true, order: 2 });

  const { cliView } = createExtraTools({
    callCliModel: async () => ({}),
    cliGoals: [],
    cliId: () => 'x',
    cliKept: { asked: [], rules: [], notes: null },
    cliLimit: () => 32000,
    modelFromRef: () => null,
    srv: { settings: {}, DATA: os.tmpdir() },
    toolMeta,
    live: { cliAsking: 0, cliSaid: '', cliSummary: '' },
  });
  const msgs = [{ role: 'system', content: 'sys' }, { role: 'assistant', content: 'reading' }, mReadSrc, mMove];
  const view = cliView(msgs, { provider: 'openai', name: 'gpt-4o' }, [], null);
  assert.notEqual(view[2].content, 'old content of a.js', 'read_file of moved source file must be marked stale');
  assert.match(view[2].content, /stale|changed|edited|moved|re-read|read_file/i);
});

// ------------------------------------------------------------------ 9. lib/cli/rewind.js
test('cli/rewind: rejects "1 cancel" in interactive prompt and guards missing restored/failed arrays', async () => {
  const { createCliRewind } = await import('../../lib/cli/rewind.js');
  let restoredCalled = false;
  const srv = {
    listCheckpoints: async () => [{ turn: 't1', at: Date.now(), files: [{ path: 'a.txt' }] }],
    readSession: async () => ({ id: 's1', messages: [{ id: 't1', role: 'user', content: 'hello', ts: Date.now() }] }),
    restoreCheckpoint: async (_id, { dryRun }) => {
      if (dryRun) return { items: [{ action: 'restore', path: 'a.txt' }] };
      restoredCalled = true;
      return { done: true }; // omitted restored / failed
    },
    writeSession: async () => {},
  };
  const { cliRewind } = createCliRewind({ branchFrom: () => {}, cliAgo: () => 'now', cliId: () => 'id1', pathTo: (s) => s.messages || [], srv });
  await cliRewind('s1', async () => '1 cancel', async () => true, { surface: 'terminal' });
  assert.equal(restoredCalled, false, '"1 cancel" must NOT be parsed as checkpoint #1');

  // Now run with explicit "1 --code" where restoreCheckpoint returns { done: true } without arrays
  const out = await cliRewind('s1', async () => '', async () => true, { arg: '1 --code', surface: 'terminal' });
  assert.equal(restoredCalled, true);
  assert.match(out, /Put back 0 files/);
});

// ------------------------------------------------------------------ 10. lib/cli/data.js
test('cli/data: importAll rejects a directory and exportAll drops job + cleans up on write error', async () => {
  const { exportAll, importAll } = await import('../../lib/cli/data.js');
  const tmp = mkTmp('comedy-r3-data-');
  try {
    let receiveCalled = false;
    const srvDir = {
      everythingUse: async () => ({
        receive: async () => { receiveCalled = true; return { id: 'x' }; },
      }),
    };
    await assert.rejects(() => importAll(srvDir, [tmp]), /isn’t a file|not a file/i);
    assert.equal(receiveCalled, false, 'importAll must reject directories before calling receive()');

    let dropped = '';
    const badTarget = path.join(tmp, 'no-such-parent', 'out.zip');
    const srvExp = {
      everythingUse: async () => ({
        prepare: async () => ({ job: 'job-1', name: 'export.zip', url: '/api/everything/export/tok' }),
        send: async () => new Promise(() => {}), // never finishes before stream errors
        status: () => ({ state: 'running' }),
        drop: async (id) => { dropped = id; },
      }),
    };
    await assert.rejects(() => exportAll(srvExp, [badTarget]));
    assert.equal(dropped, 'job-1', 'exportAll must drop prepared job on write stream error');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 11. lib/cli/servers.js
test('cli/servers: remove prints full name, start calls engineKeeper.leave() on failure, and removes stdin/SIGINT listeners', async () => {
  const { manageServers } = await import('../../lib/cli/servers.js');
  const msgs = [];
  let joined = 0;
  let left = 0;
  const fakeStdin = new EventEmitter();
  fakeStdin.resume = () => {};
  const srv = {
    settings: { localEngines: [] },
    engineKeeper: { join: () => { joined++; }, leave: () => { left++; }, others: () => 0 },
    callApi: async (method, url) => {
      if (url.startsWith('/api/local-engines?')) {
        return { engines: [], configured: [{ id: 'my-srv', name: 'My Server', url: 'http://127.0.0.1:8080', line: 'run' }] };
      }
      if (method === 'POST' && url === '/api/local-engines/start') throw new Error('start failed');
      return {};
    },
  };
  const r1 = await manageServers(srv, ['servers', 'remove', 'My', 'Server'], { say: (p) => p, sayErr: (m) => { msgs.push(m); return m; } });
  assert.equal(r1.ok, false);
  assert.match(msgs[0], /My Server/, 'remove error message must include full multi-word server name');

  const r2 = await manageServers(srv, ['start', 'My Server'], { say: (p) => p, sayErr: (m) => m, stdin: fakeStdin });
  assert.equal(r2.ok, false);
  assert.equal(joined, 1);
  assert.equal(left, 1, 'engineKeeper.leave() must be called when start fails');

  // Now test listener cleanup on normal start + Enter
  let polls = 0;
  const sigintBefore = process.listenerCount('SIGINT');
  const srvOk = {
    settings: { localEngines: [] },
    engineKeeper: { join: () => { joined++; }, leave: () => { left++; }, others: () => 0 },
    callApi: async (method, url) => {
      if (url.startsWith('/api/local-engines?')) {
        polls++;
        return {
          engines: polls >= 2 ? [{ id: 'my-srv', name: 'My Server', url: 'http://127.0.0.1:8080' }] : [],
          configured: [{ id: 'my-srv', name: 'My Server', url: 'http://127.0.0.1:8080', line: 'run' }],
        };
      }
      return { ok: true };
    },
  };
  const p = manageServers(srvOk, ['start', 'My Server'], { say: (s) => s, sayErr: (m) => m, stdin: fakeStdin });
  // Wait for stdin listener to attach, then trigger Enter
  const deadline = Date.now() + 5000;
  while (fakeStdin.listenerCount('data') === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 30));
  fakeStdin.emit('data', Buffer.from('\n'));
  const r3 = await p;
  assert.equal(r3.ok, true);
  assert.equal(fakeStdin.listenerCount('data'), 0, 'stdin data listener must be removed after stop');
  assert.equal(process.listenerCount('SIGINT'), sigintBefore, 'SIGINT listener must be removed after stop');
});

// ------------------------------------------------------------------ 12. lib/cli/mcpserve.js
test('cli/mcpserve: rejects non-object/array params.arguments with JSON-RPC -32602', async () => {
  const { createMcpServe } = await import('../../lib/cli/mcpserve.js');
  const out = [];
  const origExit = process.exit;
  const origStdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  const fakeIn = new EventEmitter();
  fakeIn.resume = () => fakeIn;
  fakeIn.pause = () => fakeIn;
  fakeIn.setEncoding = () => fakeIn;
  const origLog = console.log; const origInfo = console.info; const origWarn = console.warn;
  try {
    Object.defineProperty(process, 'stdin', { value: fakeIn, configurable: true });
    process.exit = () => { throw new Error('__EXIT__'); };
    const { mcpServe } = createMcpServe({
      CLI_TOOL_DEFS: [{ name: 'read_file', description: 'read', parameters: { type: 'object' } }],
      realStdout: (s) => out.push(JSON.parse(s.trim())),
      srv: {
        APP_VERSION: '1.0.0',
        tools: { read_file: async () => 'ok' },
        toolLimits: () => null,
        serverApproval: () => 'run',
        finishToolOutput: (_n, _a, t) => t,
        toolError: (_n, _a, e) => e.message,
        stopMcp: () => {},
        stopRea: () => {},
      },
    });
    const run = mcpServe(os.tmpdir(), 'all').catch((e) => { if (e.message !== '__EXIT__') throw e; });
    await new Promise((r) => setTimeout(r, 20));
    fakeIn.emit('data', 'null\n');
    fakeIn.emit('data', '42\n');
    fakeIn.emit('data', `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read_file', arguments: ['not', 'an', 'object'] } })}\n`);
    fakeIn.emit('data', `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'read_file', arguments: 'bad-str' } })}\n`);
    fakeIn.emit('end');
    await run;
    assert.equal(out.length, 2);
    assert.equal(out[0].id, 1);
    assert.equal(out[0].error?.code, -32602, 'array params.arguments must return JSON-RPC -32602');
    assert.equal(out[1].id, 2);
    assert.equal(out[1].error?.code, -32602, 'string params.arguments must return JSON-RPC -32602');
  } finally {
    if (origStdin) Object.defineProperty(process, 'stdin', origStdin);
    process.exit = origExit;
    console.log = origLog; console.info = origInfo; console.warn = origWarn;
  }
});

// ------------------------------------------------------------------ 13. lib/cli/prompts.js & lib/cli/setup.js
test('cli/prompts: accepts uppercase subcommand and field names; cli/setup uses escaped dot regex', async () => {
  const { managePrompts } = await import('../../lib/cli/prompts.js');
  const srv = {
    settings: { skills: [{ name: 'greet', description: 'hi', prompt: 'say hello' }] },
    callApi: async (_m, _u, body) => { srv.settings.skills = body.skills; },
  };
  const origLog = console.log;
  try {
    console.log = () => {};
    await managePrompts(srv, ['CHANGE', 'greet', 'DESCRIPTION', 'updated desc']);
    assert.equal(srv.settings.skills[0].description, 'updated desc');
  } finally {
    console.log = origLog;
  }
  const setupSrc = fs.readFileSync(path.join(ROOT, 'lib', 'cli', 'setup.js'), 'utf8');
  assert.match(setupSrc, /\\\.\(cmd\|bat\)\$\/i/, 'lib/cli/setup.js must escape dot in /\\.(cmd|bat)$/i');
});

// ------------------------------------------------------------------ 14. lib/cli/longchat.js
test('cli/longchat: cliBeat cleans up ALL session ids beaten in a process on exit', async () => {
  const { createLongChat } = await import('../../lib/cli/longchat.js');
  const tmp = mkTmp('comedy-r3-beat-');
  const runDir = path.join(tmp, 'running');
  fs.mkdirSync(runDir, { recursive: true });
  const exitHandlers = [];
  const origOnce = process.once.bind(process);
  try {
    process.once = (ev, fn) => {
      if (ev === 'exit') { exitHandlers.push(fn); return process; }
      return origOnce(ev, fn);
    };
    const { cliBeat } = createLongChat({
      CLI_RUN: {},
      cliCap: () => 8192,
      cliCompactLimit: () => 8192,
      cliHookBg: async () => {},
      cliKept: {},
      cliModelCall: async () => ({}),
      cliMsgText: (x) => String(x || ''),
      cliResolvePhysical: async () => null,
      cliView: (m) => m,
      HARNESS_NOTE: /^$/,
      srv: {
        DATA: tmp,
        running: {
          beat: async ({ id }) => { fs.writeFileSync(path.join(runDir, `${id}.json`), '{}'); },
          list: async () => [],
        },
      },
      live: {},
    });
    await cliBeat({ id: 'chat-a', title: 'A' }, tmp, { name: 'm' }, []);
    await cliBeat({ id: 'chat-b', title: 'B' }, tmp, { name: 'm' }, []);
    assert.ok(fs.existsSync(path.join(runDir, 'chat-a.json')));
    assert.ok(fs.existsSync(path.join(runDir, 'chat-b.json')));
    for (const h of exitHandlers) h();
    assert.equal(fs.existsSync(path.join(runDir, 'chat-a.json')), false, 'first chat running file removed');
    assert.equal(fs.existsSync(path.join(runDir, 'chat-b.json')), false, 'second chat running file must ALSO be removed on exit');
  } finally {
    process.once = origOnce;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ 15. lib/cli/modelpick.js
test('cli/modelpick: cliOllamaCaps does not permanently cache [] after transient error or HTTP 500', async () => {
  const { createModelPick } = await import('../../lib/cli/modelpick.js');
  let calls = 0;
  const server = http.createServer((req, res) => {
    calls++;
    if (calls === 1) { res.writeHead(500); res.end('err'); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ capabilities: ['tools', 'vision'], details: { family: 'qwen3' } }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    const { cliOllamaCaps } = createModelPick({
      srv: { settings: { ollamaUrl: `http://127.0.0.1:${port}` }, PROVIDER_MAP: {} },
    });
    const first = await cliOllamaCaps({ provider: 'ollama', name: 'qwen3:8b' });
    assert.deepEqual(first, []);
    const second = await cliOllamaCaps({ provider: 'ollama', name: 'qwen3:8b' });
    assert.deepEqual(second, ['tools', 'vision'], 'must retry after transient HTTP 500 instead of caching [] forever');
    assert.equal(calls, 2);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// ------------------------------------------------------------------ 16. lib/cli/personalization.js
test('cli/personalization: show handles all-empty personalization without -Infinity padding', async () => {
  const { managePersonalization } = await import('../../lib/cli/personalization.js');
  const srv = {
    settings: { personalization: { on: true, tone: 'default', traits: {}, tones: [], nickname: '', occupation: '', about: '', extra: false }, instructions: '' },
    saveSettings: async () => {},
  };
  let plainOut = '';
  const r = await managePersonalization(srv, ['show'], { say: (p) => { plainOut = p; return p; }, sayErr: (m) => m });
  assert.equal(r.ok, true);
  assert.ok(!plainOut.includes('Infinity'));
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'cli', 'personalization.js'), 'utf8');
  assert.match(src, /Math\.max\(0,/);
});

// ------------------------------------------------------------------ 17. cli.js end-to-end regressions
test('cli.js: one-shot studio command with --output-format stream-json emits valid NDJSON', () => {
  const tmp = mkTmp('comedy-r3-cli-studio-');
  try {
    const r = spawnSync(process.execPath, [CLI_PATH, 'run', '--no-save', '--output-format', 'stream-json', '/roll 2d6'], {
      env: safeEnv(tmp),
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    assert.ok(lines.some((ev) => ev.type === 'assistant' && ev.text), `expected assistant NDJSON event, got: ${r.stdout}`);
    assert.ok(lines.some((ev) => ev.type === 'result' && ev.is_error === false && ev.result), `expected result NDJSON event, got: ${r.stdout}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('cli.js: /browser error in REPL is caught cleanly instead of crashing the CLI process', () => {
  const tmp = mkTmp('comedy-r3-cli-browser-');
  try {
    const r = spawnSync(process.execPath, [CLI_PATH, 'chat', '--no-save', '-C', tmp], {
      input: '/browser http://127.0.0.1:1/unreachable\n/exit\n',
      env: safeEnv(tmp),
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(r.status, 0, `REPL crashed on /browser error:\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('cli.js: list_agents awaits listBg(srv.DATA), readSchema guards dirs, pause/openInBrowser/statusLine/cliCtx/control:reload are hardened', () => {
  const src = fs.readFileSync(CLI_PATH, 'utf8');
  assert.doesNotMatch(src, /listBg\(\{\s*data:\s*srv\.DATA\s*\}\)/, 'list_agents must pass string srv.DATA, not { data: srv.DATA }');
  assert.match(src, /await\s+listBg\(srv\.DATA\)/, 'list_agents must await listBg(srv.DATA)');
  assert.match(src, /function openInBrowser[\s\S]{0,400}\.on\('error'/, 'openInBrowser must attach error handler on spawned child');
  assert.match(src, /function readSchema[\s\S]{0,350}isFile\(\)/, 'readSchema must check stat.isFile() before reading file');
  assert.match(src, /if \(j\.type === 'control' && j\.subtype === 'reload'\)[\s\S]{0,200}reloadEverything\(\{ ide: true \}\)/, 'control:reload must call reloadEverything({ ide: true })');
  assert.match(src, /const statusLine = \(\) => \{[\s\S]{0,450}localBase\(\)/, 'statusLine must use localBase() as cwd');
  assert.match(src, /const statusLine = \(\) => \{[\s\S]{0,450}PSModulePath/, 'statusLine must strip PSModulePath on Windows');
  const chessSrc = fs.readFileSync(path.join(ROOT, 'lib', 'cli', 'chess.js'), 'utf8');
  assert.match(chessSrc, /w\.on\('exit'/, 'reviewGame must handle worker exit without done');
});
