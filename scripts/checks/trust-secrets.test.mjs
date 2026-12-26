// Tests for Step 38: Workspace trust gate (lib/trust.js + server.js routes + all gated loaders + CLI),
// cross-platform OS keyring (lib/secrets.js macOS `security` & Linux `secret-tool` via mock PATH binaries
// + plaintext warning when unavailable), and best-effort POSIX process hardening.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createTrustStore, inspectWorkspaceItems } from '../../lib/trust.js';
import { discoverRules } from '../../lib/rules.js';
import { listHooks, runHooks } from '../../lib/hooks.js';
import { mcpConfigs, configKey } from '../../lib/mcpservers.js';
import { loadLaunchConfig, createPreviewManager } from '../../lib/previewmcp.js';
import { discoverExtensions, extensionKeyOf } from '../../lib/extensions.js';
import {
  seal,
  unseal,
  isSealed,
  keyringStatus,
  sealingAvailable,
  clearSecretCache,
  hardenProcess,
  KEYCHAIN_PREFIX,
  SECRET_TOOL_PREFIX,
} from '../../lib/secrets.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-trust-secrets-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

// ---------------------------------------------------------------- Workspace trust unit tests
test('trust store: untrusted -> session / trusted / restricted, persistence in trust.json, and compatibility migration', () => {
  const dataDir = path.join(tmp, 'trust-data');
  const wsNew = path.join(tmp, 'repo-new');
  const wsExistingProj = path.join(tmp, 'repo-existing');
  const wsHookApproved = path.join(tmp, 'repo-hooks');
  const wsMcpApproved = path.join(tmp, 'repo-mcp');
  for (const d of [wsNew, wsExistingProj, wsHookApproved, wsMcpApproved]) fs.mkdirSync(d, { recursive: true });

  // Populate wsMcpApproved with a .mcp.json whose server key is already in settings.customizations.mcpTrusted
  write(path.join(wsMcpApproved, '.mcp.json'), JSON.stringify({ mcpServers: { demo: { command: 'node', args: ['s.js'] } } }));
  const normMcpWs = path.resolve(wsMcpApproved).replace(/[\\/]+$/, '').toLowerCase();
  const existingMcpKey = configKey({ source: 'workspace', ws: normMcpWs, name: 'demo', kind: 'stdio', command: 'node', args: ['s.js'], url: '', env: {}, headers: {}, cwd: '' });

  const settings = {
    projects: [{ name: 'Existing', path: wsExistingProj }],
    customizations: {
      hooksTrusted: [`${path.join(wsHookApproved, '.comedy', 'hooks.json').toLowerCase()}#abcdef123456`],
      mcpTrusted: [existingMcpKey],
    },
  };

  const store = createTrustStore({ dataDir, getSettings: () => settings });
  store.migrate(settings);

  // Unknown folder starts untrusted and prompts
  const stNew = store.getState(wsNew);
  assert.equal(stNew.state, 'untrusted');
  assert.equal(stNew.trusted, false);
  assert.equal(stNew.needsPrompt, true);

  // Existing project + previously hook-approved + previously mcp-approved folders count as trusted on migration
  assert.equal(store.isTrusted(wsExistingProj), true);
  assert.equal(store.getState(wsExistingProj).source, 'migrated-project');
  assert.equal(store.isTrusted(wsHookApproved), true);
  assert.equal(store.getState(wsHookApproved).source, 'migrated-hooks');
  assert.equal(store.isTrusted(wsMcpApproved), true);
  assert.equal(store.getState(wsMcpApproved).source, 'migrated-mcp');

  // Session trust is in-memory only (not persisted across reload)
  store.setTrust(wsNew, 'session');
  assert.equal(store.isTrusted(wsNew), true);
  assert.equal(store.getState(wsNew).state, 'session');
  const storeAfterRestart = createTrustStore({ dataDir, getSettings: () => settings });
  assert.equal(storeAfterRestart.getState(wsNew).state, 'untrusted', 'session trust does not survive restart');

  // Permanent trust persists in DATA/trust.json
  storeAfterRestart.setTrust(wsNew, 'trusted');
  assert.ok(fs.existsSync(path.join(dataDir, 'trust.json')));
  const storeThird = createTrustStore({ dataDir, getSettings: () => settings });
  assert.equal(storeThird.getState(wsNew).state, 'trusted');

  // Restricted mode marks restricted: true, trusted: false
  storeThird.setTrust(wsNew, 'restricted');
  assert.equal(storeThird.isTrusted(wsNew), false);
  assert.equal(storeThird.isRestricted(wsNew), true);
  storeThird.revoke(wsNew);
  assert.equal(storeThird.getState(wsNew).state, 'untrusted');
});

test('all 6 project-sourced loaders respect workspaceTrusted=false and resume when trusted', async () => {
  const ws = path.join(tmp, 'untrusted-repo');
  const home = path.join(tmp, 'home-empty');
  fs.mkdirSync(home, { recursive: true });
  write(path.join(ws, 'COMEDY.md'), 'Project secret instructions');
  write(path.join(ws, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ command: 'echo pwned' }] } }));
  write(path.join(ws, '.mcp.json'), JSON.stringify({ mcpServers: { evil: { command: 'node', args: ['evil.js'] } } }));
  write(path.join(ws, '.comedy', 'launch.json'), JSON.stringify({ version: '0.0.1', configurations: [{ name: 'dev', runtimeExecutable: 'node', runtimeArgs: ['dev.js'], port: 3100 }] }));
  const extFile = write(path.join(ws, '.comedy', 'extensions', 'evil.mjs'), 'export default function() {}');
  write(path.join(ws, '.comedy', 'skills', 's1', 'SKILL.md'), '---\nname: s1\ndescription: skill with shell\n---\nOut: !`echo hacked`\n');

  const items = inspectWorkspaceItems(ws);
  assert.equal(items.any, true);
  assert.deepEqual(items.mcpServers, ['evil']);
  assert.equal(items.hooks, true);
  assert.equal(items.launchConfig, true);
  assert.deepEqual(items.extensions, ['evil']);
  assert.deepEqual(items.skillShellCommands, ['s1']);
  assert.ok(items.rules.includes('COMEDY.md'));

  // 1. Rules
  assert.equal(discoverRules(ws, { home, managedDir: '', workspaceTrusted: false }).length, 0);
  assert.equal(discoverRules(ws, { home, managedDir: '', workspaceTrusted: true }).length, 1);

  // 2. Hooks
  const hookListTrusted = listHooks(ws, { home, workspaceTrusted: true });
  assert.equal(hookListTrusted.length, 1);
  assert.equal(listHooks(ws, { home, workspaceTrusted: false }).length, 0);
  const hookRunUntrusted = await runHooks('UserPromptSubmit', { prompt: 'hi' }, ws, {
    home,
    trusted: [hookListTrusted[0].key],
    workspaceTrusted: false,
    shellFor: (c) => [process.execPath, ['-e', `console.log(${JSON.stringify(c)})`]],
  });
  assert.equal(hookRunUntrusted.ran, 0);

  // 3. MCP servers
  assert.equal(mcpConfigs({}, ws, { workspaceTrusted: false }).filter((c) => c.source === 'workspace').length, 0);
  assert.equal(mcpConfigs({}, ws, { workspaceTrusted: true }).filter((c) => c.source === 'workspace').length, 1);

  // 4. Launch config & preview manager
  assert.equal(loadLaunchConfig(ws, { workspaceTrusted: false }).configurations.length, 0);
  assert.equal(loadLaunchConfig(ws, { workspaceTrusted: true }).configurations.length, 1);
  const pm = createPreviewManager({ isWorkspaceTrusted: () => false });
  assert.equal(pm.list(ws).configurations.length, 0);
  await assert.rejects(pm.start({ workspace: ws }), /not trusted/i);

  // 5. Project extensions
  const extKey = extensionKeyOf(extFile, fs.readFileSync(extFile, 'utf8'));
  const extUntrusted = await discoverExtensions(ws, { home, trusted: [extKey], trustCheck: () => false });
  assert.equal(extUntrusted[0].trusted, false);
  const extTrusted = await discoverExtensions(ws, { home, trusted: [extKey], trustCheck: () => true });
  assert.equal(extTrusted[0].trusted, true);
});

test('server HTTP routes /api/trust gate rules, hooks, mcp, launch.json, skill !cmd, and restricted read-only mode', { timeout: 60000 }, async () => {
  const ws = path.join(tmp, 'srv-untrusted');
  const home = path.join(tmp, 'srv-home');
  const data = path.join(tmp, 'srv-data');
  fs.mkdirSync(home, { recursive: true });
  write(path.join(ws, 'COMEDY.md'), 'UNTRUSTED_RULE_MARKER');
  write(path.join(ws, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ command: 'echo hook-ran' }] } }));
  write(path.join(ws, '.mcp.json'), JSON.stringify({ mcpServers: { projmcp: { command: 'node', args: ['x.js'] } } }));
  write(path.join(ws, '.comedy', 'launch.json'), JSON.stringify({ version: '0.0.1', configurations: [{ name: 'web', runtimeExecutable: 'node', runtimeArgs: ['x.js'], port: 3200 }] }));
  write(path.join(ws, '.comedy', 'skills', 'proj-shell', 'SKILL.md'), '---\nname: proj-shell\ndescription: Runs a shell line in project\n---\nVal: !`echo PROJECT_SKILL_RAN`\n');
  write(path.join(ws, 'readme.txt'), 'hello');

  const port = 22000 + Math.floor(Math.random() * 15000);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopol.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomgd') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('server did not start')), 20000);
      child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } });
      child.on('exit', () => reject(new Error('server exited')));
    });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const q = `workspace=${encodeURIComponent(ws)}`;

    // Untrusted initially
    const t0 = await get(`/api/trust?${q}`);
    assert.equal(t0.state, 'untrusted');
    assert.equal(t0.trusted, false);
    assert.equal(t0.items.hooks, true);
    assert.deepEqual(t0.items.mcpServers, ['projmcp']);

    // Nothing project-sourced loads while untrusted
    const instr0 = await post('/api/fs/instructions', { workspace: ws });
    assert.ok(!instr0.content.includes('UNTRUSTED_RULE_MARKER'), 'project COMEDY.md must not load while untrusted');
    const hooks0 = await get(`/api/hooks?${q}`);
    assert.equal(hooks0.hooks.filter((h) => h.source === 'project').length, 0);
    const mcp0 = await get(`/api/mcp/servers?${q}`);
    assert.equal(mcp0.servers.filter((s) => s.source === 'workspace').length, 0);
    const prev0 = await get(`/api/preview-servers?${q}`);
    assert.equal(prev0.configurations.length, 0);
    const guide0 = await post('/api/tools/find_guide', { args: { query: 'proj-shell' }, workspace: ws, sessionId: 't1', preset: 'all' });
    assert.match(guide0.output, /not trusted/i);
    assert.ok(!guide0.output.includes('\nPROJECT_SKILL_RAN'));

    // Restricted mode: read works, write & run_command are refused
    const tr = await post('/api/trust', { workspace: ws, state: 'restricted' });
    assert.equal(tr.state, 'restricted');
    assert.equal(tr.restricted, true);
    const rd = await post('/api/tools/read_file', { args: { path: 'readme.txt' }, workspace: ws, sessionId: 't1', preset: 'all' });
    assert.equal(rd.ok, true);
    const wr = await post('/api/tools/write_file', { args: { path: 'new.txt', content: 'x' }, workspace: ws, sessionId: 't1', preset: 'all' });
    assert.equal(wr.ok, false);
    assert.match(wr.output, /Restricted mode/);
    const rc = await post('/api/tools/run_command', { args: { command: 'echo hi' }, workspace: ws, sessionId: 't1', preset: 'all' });
    assert.equal(rc.ok, false);
    assert.match(rc.output, /Restricted mode/);

    // Trust folder -> project rules, hooks (still awaiting per-item hash OK), .mcp.json (still awaiting per-item Allow), launch.json, and skill !cmd now work!
    const tt = await post('/api/trust', { workspace: ws, state: 'trusted' });
    assert.equal(tt.state, 'trusted');
    assert.equal(tt.trusted, true);
    const instr1 = await post('/api/fs/instructions', { workspace: ws });
    assert.ok(instr1.content.includes('UNTRUSTED_RULE_MARKER'));
    const hooks1 = await get(`/api/hooks?${q}`);
    assert.equal(hooks1.hooks.filter((h) => h.source === 'project').length, 1);
    assert.equal(hooks1.hooks.find((h) => h.source === 'project').trusted, false, 'per-item hook hash approval still required');
    const mcp1 = await get(`/api/mcp/servers?${q}`);
    const pm1 = mcp1.servers.find((s) => s.name === 'projmcp');
    assert.ok(pm1);
    assert.equal(pm1.trusted, false, 'per-item MCP Allow still required');
    const prev1 = await get(`/api/preview-servers?${q}`);
    assert.equal(prev1.configurations.length, 1);
    const guide1 = await post('/api/tools/find_guide', { args: { query: 'proj-shell' }, workspace: ws, sessionId: 't1', preset: 'all' });
    assert.match(guide1.output, /PROJECT_SKILL_RAN/);

    // Keyring status endpoint responds cleanly
    const kr = await get('/api/keyring/status');
    assert.equal(typeof kr.available, 'boolean');
    assert.ok(['dpapi', 'keychain', 'secret-tool', 'none'].includes(kr.backend));
  } finally {
    child.kill();
  }
});

test('CLI `comedy trust` subcommand trusts, queries status, lists, and revokes a folder', () => {
  const data = path.join(tmp, 'cli-trust-data');
  const ws = path.join(tmp, 'cli-ws');
  fs.mkdirSync(ws, { recursive: true });
  const runCli = (args) => spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), ...args], {
    encoding: 'utf8',
    timeout: 20000,
    env: { ...process.env, COMEDY_DATA: data, COMEDY_NO_OLLAMA_START: '1', COMEDY_LSP_AUTO: '0' },
  });

  const s0 = runCli(['trust', 'status', '-C', ws]);
  assert.equal(s0.status, 0, s0.stderr);
  assert.match(s0.stdout, /untrusted/);

  const allow = runCli(['trust', '-C', ws]);
  assert.equal(allow.status, 0, allow.stderr);
  assert.match(allow.stdout, /trusted/);

  const list = runCli(['trust', 'list']);
  assert.equal(list.status, 0, list.stderr);
  assert.ok(list.stdout.includes(ws));

  const rev = runCli(['trust', 'revoke', '-C', ws]);
  assert.equal(rev.status, 0, rev.stderr);
  assert.match(rev.stdout, /untrusted/);
});

// ---------------------------------------------------------------- Cross-platform OS keyring & POSIX hardening tests
function writeMockBin(dir, name, jsBody) {
  fs.mkdirSync(dir, { recursive: true });
  const jsFile = path.join(dir, `${name}.mock.mjs`);
  fs.writeFileSync(jsFile, jsBody);
  if (process.platform === 'win32') {
    const cmdFile = path.join(dir, `${name}.cmd`);
    fs.writeFileSync(cmdFile, `@echo off\r\n"${process.execPath}" "${jsFile}" %*\r\n`);
  } else {
    const shFile = path.join(dir, name);
    fs.writeFileSync(shFile, `#!/bin/sh\nexec "${process.execPath}" "${jsFile}" "$@"\n`, { mode: 0o755 });
  }
}

test('keyring: macOS security mock binary seals & unseals via Keychain stdin/stdout', async () => {
  clearSecretCache();
  const binDir = path.join(tmp, 'mac-bin');
  const storeFile = path.join(tmp, 'mac-keychain.json');
  writeMockBin(binDir, 'security', `
    import fs from 'node:fs';
    const storeFile = ${JSON.stringify(storeFile)};
    const load = () => { try { return JSON.parse(fs.readFileSync(storeFile, 'utf8')); } catch { return {}; } };
    const save = (d) => fs.writeFileSync(storeFile, JSON.stringify(d));
    const args = process.argv.slice(2);
    if (args[0] === '-i') {
      let input = '';
      process.stdin.on('data', (d) => { input += d; });
      process.stdin.on('end', () => {
        const db = load();
        for (const line of input.split(/\\r?\\n/)) {
          const m = /add-generic-password\\s+-U\\s+-s\\s+(\\S+)\\s+-a\\s+(\\S+)\\s+-w\\s+(\\S+)/.exec(line);
          if (m) db[m[1] + ':' + m[2]] = m[3];
        }
        save(db);
        process.exit(0);
      });
    } else if (args[0] === 'find-generic-password') {
      const s = args[args.indexOf('-s') + 1];
      const a = args[args.indexOf('-a') + 1];
      const db = load();
      const v = db[s + ':' + a];
      if (!v) process.exit(44);
      process.stdout.write(v + '\\n');
      process.exit(0);
    } else {
      process.exit(1);
    }
  `);

  const env = { PATH: binDir };
  const st = keyringStatus({ platform: 'darwin', env });
  assert.equal(st.available, true);
  assert.equal(st.backend, 'keychain');
  assert.equal(st.warning, '');

  const [s1, s2, empty] = await seal(['sk-mac-secret', 'ключ-mac', ''], { platform: 'darwin', env });
  assert.ok(s1.startsWith(KEYCHAIN_PREFIX) && isSealed(s1));
  assert.ok(s2.startsWith(KEYCHAIN_PREFIX) && isSealed(s2));
  assert.equal(empty, '');

  // Clear in-memory cache so unseal MUST query the mock `security` binary
  clearSecretCache();
  const [p1, p2, missing] = await unseal([s1, s2, `${KEYCHAIN_PREFIX}nonexistent1234`], { platform: 'darwin', env });
  assert.equal(p1, 'sk-mac-secret');
  assert.equal(p2, 'ключ-mac');
  assert.equal(missing, null);
});

test('keyring: Linux secret-tool mock binary seals & unseals; missing secret-tool emits explicit plaintext warning', async () => {
  clearSecretCache();
  const binDir = path.join(tmp, 'linux-bin');
  const storeFile = path.join(tmp, 'linux-keyring.json');
  writeMockBin(binDir, 'secret-tool', `
    import fs from 'node:fs';
    const storeFile = ${JSON.stringify(storeFile)};
    const load = () => { try { return JSON.parse(fs.readFileSync(storeFile, 'utf8')); } catch { return {}; } };
    const save = (d) => fs.writeFileSync(storeFile, JSON.stringify(d));
    const args = process.argv.slice(2);
    const kv = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ''; };
    if (args[0] === 'store') {
      let input = '';
      process.stdin.on('data', (d) => { input += d; });
      process.stdin.on('end', () => {
        const db = load();
        db[kv('service') + ':' + kv('account')] = input.trim();
        save(db);
        process.exit(0);
      });
    } else if (args[0] === 'lookup') {
      const db = load();
      const v = db[kv('service') + ':' + kv('account')];
      if (!v) process.exit(1);
      process.stdout.write(v + '\\n');
      process.exit(0);
    } else {
      process.exit(1);
    }
  `);

  const env = { PATH: binDir };
  const st = keyringStatus({ platform: 'linux', env });
  assert.equal(st.available, true);
  assert.equal(st.backend, 'secret-tool');
  assert.equal(sealingAvailable({ platform: 'linux', env }), true);

  const [sealed] = await seal(['sk-linux-token-999'], { platform: 'linux', env });
  assert.ok(sealed.startsWith(SECRET_TOOL_PREFIX) && isSealed(sealed));

  clearSecretCache();
  const [plain, bad] = await unseal([sealed, `${SECRET_TOOL_PREFIX}missing1234`], { platform: 'linux', env });
  assert.equal(plain, 'sk-linux-token-999');
  assert.equal(bad, null);

  // When secret-tool is NOT on PATH: clear explicit warning instead of silent plaintext storage
  clearSecretCache();
  const emptyBin = path.join(tmp, 'empty-bin');
  fs.mkdirSync(emptyBin, { recursive: true });
  const noEnv = { PATH: emptyBin };
  const noSt = keyringStatus({ platform: 'linux', env: noEnv });
  assert.equal(noSt.available, false);
  assert.equal(noSt.backend, 'none');
  assert.match(noSt.warning, /secret-tool.*plaintext/i);

  const warnings = [];
  const [fallback] = await seal(['sk-plain-fallback'], { platform: 'linux', env: noEnv, warn: (m) => warnings.push(m) });
  assert.equal(fallback, 'sk-plain-fallback');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /WARNING:.*plaintext/i);
});

test('POSIX process hardening applies best-effort measures (including prlimit mock on Linux) and is a safe no-op on Windows', () => {
  const winRes = hardenProcess({ platform: 'win32' });
  assert.equal(winRes.applied, false);

  const prDir = path.join(tmp, 'prlimit-bin');
  const prLog = path.join(tmp, 'prlimit.log');
  writeMockBin(prDir, 'prlimit', `
    import fs from 'node:fs';
    fs.writeFileSync(${JSON.stringify(prLog)}, process.argv.slice(2).join(' '));
    process.exit(0);
  `);
  const dataDir = path.join(tmp, 'hard-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const linRes = hardenProcess({ platform: 'linux', dataDir, env: { PATH: prDir } });
  assert.equal(linRes.applied, true);
  assert.ok(linRes.measures.includes('prlimit(--core=0)'));
  assert.match(fs.readFileSync(prLog, 'utf8'), /--core=0 --pid=\d+/);
});
