// Checks for IDE ACP auto-connect (lib/ideconnect.js): JSONC editing with comment & trailing-comma preservation,
// cross-platform IDE detection (Zed, JetBrains/Android Studio, Windsurf, VS Code family, Obsidian, T3 Code),
// idempotent registration, in-place updates, one-time backups, BOM-free plain JSON, profiles, dryRun, and corrupt files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import {
  agentSpec,
  detectIdes,
  registerIde,
  unregisterIde,
  connectAll,
  disconnectAll,
  extensionInstallCommand,
  installObsidianPlugin,
  jsoncSetPath,
  jsoncDeletePath,
} from '../../lib/ideconnect.js';

const rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ide-'));
test.after(() => {
  try { fs.rmSync(rootTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* ignore */ }
});

let seq = 0;
function makeSandbox() {
  const dir = path.join(rootTmp, `case-${++seq}`);
  const home = path.join(dir, 'home');
  const appData = path.join(home, 'AppData', 'Roaming');
  const localAppData = path.join(home, 'AppData', 'Local');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(appData, { recursive: true });
  fs.mkdirSync(localAppData, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  return { dir, home, appData, localAppData, bin };
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

const AGENT_V1 = agentSpec({ nodePath: 'C:\\node\\node.exe', cliPath: 'C:\\comedy\\cli.js' });
const AGENT_V2 = agentSpec({ nodePath: 'C:\\node22\\node.exe', cliPath: 'C:\\comedy-v2\\cli.js' });

test('agentSpec builds expected ACP spec with empty env', () => {
  assert.deepEqual(AGENT_V1, {
    id: 'comedy-harness',
    name: 'Comedy Harness',
    command: 'C:\\node\\node.exe',
    args: ['C:\\comedy\\cli.js', 'acp'],
    env: {},
  });
  const posix = agentSpec({ nodePath: '/usr/bin/node', cliPath: '/opt/ch/cli.js', name: 'My Agent', id: 'my-agent' });
  assert.deepEqual(posix, {
    id: 'my-agent',
    name: 'My Agent',
    command: '/usr/bin/node',
    args: ['/opt/ch/cli.js', 'acp'],
    env: {},
  });
});

test('JSONC set/insert/replace/delete preserves comments, trailing commas, strings and indentation', () => {
  const src = [
    '// Top comment with "quotes" and { braces }',
    '{',
    '    /* Block comment */',
    '    "theme": "One Dark", // inline comment with http://example.com',
    '    "url": "https://a.test/path/*not-comment*/\\"quoted\\"",',
    '    "agent_servers": {',
    '        // Existing agent',
    '        "Other Agent": {',
    '            "type": "custom",',
    '            "command": "other",',
    '        },',
    '    },',
    '}',
    '',
  ].join('\n');

  const inserted = jsoncSetPath(src, ['agent_servers', 'Comedy Harness'], {
    type: 'custom', command: 'node', args: ['cli.js', 'acp'], env: {},
  });
  assert.match(inserted, /\/\/ Top comment with "quotes"/);
  assert.match(inserted, /\/\* Block comment \*\//);
  assert.match(inserted, /\/\/ inline comment with http:\/\/example\.com/);
  assert.match(inserted, /\/\/ Existing agent/);
  assert.match(inserted, /"Other Agent": \{/);
  assert.match(inserted, /\n        "Comedy Harness": \{\n            "type": "custom",/); // 4-space indent preserved
  assert.match(inserted, /"url": "https:\/\/a\.test\/path\/\*not-comment\*\/\\"quoted\\""/);

  // Replace in place keeps comments and key order.
  const replaced = jsoncSetPath(inserted, ['agent_servers', 'Comedy Harness'], {
    type: 'custom', command: 'node2', args: ['cli2.js', 'acp'], env: {},
  });
  assert.match(replaced, /"command": "node2"/);
  assert.doesNotMatch(replaced, /"command": "node"/);
  assert.match(replaced, /\/\/ Existing agent/);
  assert.ok(replaced.indexOf('"Other Agent"') < replaced.indexOf('"Comedy Harness"'));

  // Delete removes only our property cleanly and keeps trailing comma style & comments.
  const deleted = jsoncDeletePath(replaced, ['agent_servers', 'Comedy Harness']);
  assert.doesNotMatch(deleted, /"Comedy Harness"/);
  assert.match(deleted, /"Other Agent"/);
  assert.match(deleted, /\/\/ Existing agent/);
  assert.match(deleted, /\/\* Block comment \*\//);
  // Deleting again is a no-op.
  assert.equal(jsoncDeletePath(deleted, ['agent_servers', 'Comedy Harness']), deleted);

  // Creating missing parent object on tab-indented file without trailing commas.
  const tabbed = '{\n\t// tab comment\n\t"fontSize": 14 // keep\n}\n';
  const withParent = jsoncSetPath(tabbed, ['acp.agents', 'Comedy Harness'], { command: 'node', args: ['cli.js', 'acp'], env: {} });
  assert.match(withParent, /\t"fontSize": 14, \/\/ keep\n\t"acp\.agents": \{\n\t\t"Comedy Harness": \{/);
  const backOut = jsoncDeletePath(withParent, ['acp.agents', 'Comedy Harness']);
  assert.match(backOut, /"acp\.agents": \{\}/);
  assert.match(backOut, /\t\/\/ tab comment/);

  // Empty and whitespace-only files count as {}.
  const fromEmpty = jsoncSetPath('   \n  ', ['agent_servers', 'Comedy Harness'], { type: 'custom' });
  assert.deepEqual(JSON.parse(fromEmpty), { agent_servers: { 'Comedy Harness': { type: 'custom' } } });

  // Deleting the last property without trailing comma drops the previous property's comma while preserving inline comments.
  const noTrailing = '{\n  "a": 1, // keep a\n  "b": 2\n}\n';
  const delLast = jsoncDeletePath(noTrailing, ['b']);
  assert.equal(delLast, '{\n  "a": 1 // keep a\n}\n');

  // Malformed JSONC throws.
  assert.throws(() => jsoncSetPath('{ bad: 1 }', ['a'], 1), SyntaxError);
  assert.throws(() => jsoncDeletePath('{ "a": 1', ['a']), SyntaxError);

  // CRLF line endings, comments inside empty object, comment-only file, and inline comment on deleted first prop.
  const crlf = '{\r\n  "agent_servers": {\r\n    // empty so far\r\n  }\r\n}\r\n';
  const crlfSet = jsoncSetPath(crlf, ['agent_servers', 'Comedy Harness'], { type: 'custom' });
  assert.ok(crlfSet.includes('\r\n'));
  assert.match(crlfSet, /\/\/ empty so far\r\n    "Comedy Harness":/);
  const crlfDel = jsoncDeletePath(crlfSet, ['agent_servers', 'Comedy Harness']);
  assert.match(crlfDel, /\/\/ empty so far/);
  assert.doesNotMatch(crlfDel, /Comedy Harness/);

  const commentOnly = '// user header\n';
  const fromComment = jsoncSetPath(commentOnly, ['agent_servers', 'Comedy Harness'], { type: 'custom' });
  assert.ok(fromComment.startsWith('// user header\n{'));

  const inlineFirst = '{\n  "a": 1, // keep a note\n  "b": 2\n}\n';
  assert.equal(jsoncDeletePath(inlineFirst, ['a']), '{\n  // keep a note\n  "b": 2\n}\n');
});

test('win32 detection covers all six IDE families and ignores empty sandbox', async () => {
  // Empty sandbox: nothing detected (verifies no leakage from real machine).
  const empty = makeSandbox();
  const emptyEnv = { APPDATA: empty.appData, LOCALAPPDATA: empty.localAppData, USERPROFILE: empty.home, PATH: '' };
  const none = await detectIdes({ platform: 'win32', home: empty.home, env: emptyEnv, probe: false });
  assert.ok(none.every((t) => !t.detected), 'no IDE should be detected in an empty sandbox');

  // Populated sandbox covering all 6 families.
  const sb = makeSandbox();
  // 1. Zed via %LOCALAPPDATA%\Programs\Zed\zed.exe, plus PATH with Zed Nightly (must be skipped!).
  const nightlyDir = path.join(sb.dir, 'Zed Nightly', 'bin');
  writeFile(path.join(nightlyDir, 'zed.exe'), 'fake-nightly');
  const zedExe = path.join(sb.localAppData, 'Programs', 'Zed', 'zed.exe');
  writeFile(zedExe, 'fake-zed');

  // 2. JetBrains via AndroidStudio folder under %APPDATA%\Google.
  fs.mkdirSync(path.join(sb.appData, 'Google', 'AndroidStudio2025.1'), { recursive: true });

  // 3. Windsurf + Windsurf Next.
  fs.mkdirSync(path.join(sb.home, '.windsurf'), { recursive: true });
  fs.mkdirSync(path.join(sb.home, '.windsurf-next'), { recursive: true });

  // 4. VS Code (with extension + Windows fallback CLI), Cursor (probed), Antigravity IDE (no extension).
  fs.mkdirSync(path.join(sb.appData, 'Code', 'User'), { recursive: true });
  const codeCmd = path.join(sb.localAppData, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd');
  writeFile(codeCmd, '@echo off\r\n');
  fs.mkdirSync(path.join(sb.home, '.vscode', 'extensions', 'formulahendry.acp-client-0.5.0'), { recursive: true });
  fs.mkdirSync(path.join(sb.appData, 'Cursor', 'User'), { recursive: true });
  fs.mkdirSync(path.join(sb.appData, 'Antigravity IDE', 'User'), { recursive: true });

  // 5. Obsidian with one plugin vault, one non-plugin vault, and one DO NOT READ vault (must be skipped!).
  const vaultOk = path.join(sb.dir, 'vaults', 'Notes');
  const vaultNoPlugin = path.join(sb.dir, 'vaults', 'Plain');
  const vaultPrivate = path.join(sb.dir, 'DO NOT READ', 'SecretVault');
  writeFile(path.join(vaultOk, '.obsidian', 'plugins', 'agent-client', 'main.js'), '// plugin');
  fs.mkdirSync(path.join(vaultNoPlugin, '.obsidian'), { recursive: true });
  fs.mkdirSync(path.join(vaultPrivate, '.obsidian', 'plugins', 'agent-client'), { recursive: true });
  writeFile(path.join(sb.appData, 'obsidian', 'obsidian.json'), JSON.stringify({
    vaults: {
      v1: { path: vaultOk, ts: 100, open: true },
      v2: { path: vaultNoPlugin, ts: 90 },
      v3: { path: vaultPrivate, ts: 80 },
    },
  }));

  // 6. T3 Code.
  writeFile(path.join(sb.home, '.t3', 'userdata', 'settings.json'), JSON.stringify({ theme: 'dark', providerInstances: {} }));

  const env = { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: nightlyDir };
  const stubRun = async (cmd, args) => {
    if (/cursor/i.test(cmd) && args[0] === '--version') return { code: 1, stdout: '' }; // simulate uninstalled Cursor
    return { code: 1, stdout: '' };
  };

  const targets = await detectIdes({ platform: 'win32', home: sb.home, env, probe: true, run: stubRun, agent: AGENT_V1 });
  const byId = (id) => targets.find((t) => t.id === id);

  // Zed skipped Nightly on PATH and picked stable %LOCALAPPDATA%\Programs\Zed\zed.exe.
  assert.equal(byId('zed').detected, true);
  assert.equal(byId('zed').cli, zedExe);
  assert.equal(byId('zed').configPath, path.join(sb.appData, 'Zed', 'settings.json'));

  // JetBrains detected via AndroidStudio.
  assert.equal(byId('jetbrains').detected, true);
  assert.equal(byId('jetbrains').configPath, path.join(sb.home, '.jetbrains', 'acp.json'));

  // Windsurf and Windsurf Next both detected with reload note.
  assert.equal(byId('windsurf').detected, true);
  assert.match(byId('windsurf').notes, /Reload ACP Connections/);
  assert.equal(byId('windsurf-next').detected, true);
  assert.equal(byId('windsurf-next').configPath, path.join(sb.home, '.windsurf-next', 'acp', 'registry.json'));

  // VS Code detected with extension + CLI; Cursor rejected by non-zero `--version`; Antigravity IDE detected without extension.
  assert.equal(byId('vscode').detected, true);
  assert.equal(byId('vscode').cli, codeCmd);
  assert.equal(byId('vscode').extensionInstalled, true);
  assert.equal(byId('vscode').needsExtension, 'formulahendry.acp-client');
  assert.equal(byId('cursor').detected, false);
  assert.equal(byId('antigravity-ide').detected, true);
  assert.equal(byId('antigravity-ide').extensionInstalled, false);

  // Antigravity IDE keeps extensions in ~/.antigravity-ide (its product.json dataFolderName): found there.
  fs.mkdirSync(path.join(sb.home, '.antigravity-ide', 'extensions', 'formulahendry.acp-client-0.2.0-universal'), { recursive: true });
  const again = await detectIdes({ platform: 'win32', home: sb.home, env, probe: true, run: stubRun, agent: AGENT_V1 });
  assert.equal(again.find((t) => t.id === 'antigravity-ide').extensionInstalled, true);

  // Obsidian lists Notes (plugin installed) and Plain (needs the plugin: an Install button); DO NOT READ is skipped.
  const obsTargets = targets.filter((t) => t.family === 'obsidian');
  assert.deepEqual(obsTargets.map((t) => t.name), ['Obsidian (Notes)', 'Obsidian (Plain)']);
  assert.equal(obsTargets[0].configPath, path.join(vaultOk, '.obsidian', 'plugins', 'agent-client', 'data.json'));
  assert.equal(obsTargets[0].extensionInstalled, true);
  assert.equal(obsTargets[1].configPath, path.join(vaultNoPlugin, '.obsidian', 'plugins', 'agent-client', 'data.json'));
  assert.equal(obsTargets[1].extensionInstalled, false);
  assert.equal(obsTargets[1].needsExtension, 'agent-client');
  assert.match(obsTargets[1].notes, /Agent Client/);

  // T3 Code detected; it notices the change itself.
  assert.equal(byId('t3code').detected, true);
  assert.match(byId('t3code').notes, /T3 Code picks Comedy Harness up by itself/);

  // Cursor returns detected:true when `cursor --version` exits 0.
  const withCursor = await detectIdes({
    platform: 'win32', home: sb.home, env, probe: true,
    run: async (cmd) => (/cursor/i.test(cmd) ? { code: 0, stdout: '0.49.0' } : { code: 1, stdout: '' }),
  });
  assert.equal(withCursor.find((t) => t.id === 'cursor').detected, true);
});

test('Linux Zed handles OpenZFS zed collision, zeditor preference, and Flatpak', async () => {
  const sb = makeSandbox();
  const zedBin = path.join(sb.bin, 'zed');
  writeFile(zedBin, '#!/bin/sh\n');
  const env = { HOME: sb.home, XDG_CONFIG_HOME: path.join(sb.home, '.config'), PATH: sb.bin };

  // OpenZFS zed outputs non-"Zed" version -> must NOT be detected.
  const zfsTargets = await detectIdes({
    platform: 'linux', home: sb.home, env, probe: true,
    run: async (cmd, args) => {
      assert.equal(cmd, zedBin);
      assert.deepEqual(args, ['--version']);
      return { code: 0, stdout: 'zfs-2.2.4-1\n' };
    },
  });
  assert.equal(zfsTargets.find((t) => t.id === 'zed').detected, false);
  assert.equal(zfsTargets.find((t) => t.id === 'zed').cli, null);

  // Real Zed outputs "Zed 0.175.0" -> detected.
  const realTargets = await detectIdes({
    platform: 'linux', home: sb.home, env, probe: true,
    run: async () => ({ code: 0, stdout: 'Zed 0.175.0\n' }),
  });
  assert.equal(realTargets.find((t) => t.id === 'zed').detected, true);
  assert.equal(realTargets.find((t) => t.id === 'zed').cli, zedBin);

  // zeditor on PATH is preferred without needing to probe zed.
  const zeditorBin = path.join(sb.bin, 'zeditor');
  writeFile(zeditorBin, '#!/bin/sh\n');
  let probeCalls = 0;
  const zeditorTargets = await detectIdes({
    platform: 'linux', home: sb.home, env, probe: true,
    run: async () => { probeCalls++; return { code: 1, stdout: '' }; },
  });
  assert.equal(probeCalls, 0);
  assert.equal(zeditorTargets.find((t) => t.id === 'zed').cli, zeditorBin);

  // Flatpak Zed detected alongside native Zed.
  const fpDir = path.join(sb.home, '.var', 'app', 'dev.zed.Zed', 'config', 'zed');
  fs.mkdirSync(fpDir, { recursive: true });
  const fpTargets = await detectIdes({ platform: 'linux', home: sb.home, env, probe: false });
  const zeds = fpTargets.filter((t) => t.family === 'zed' && t.detected);
  assert.equal(zeds.length, 2);
  assert.ok(zeds.some((t) => t.configPath === path.join(fpDir, 'settings.json')));
});

test('Zed register/idempotent/update-in-place/backup-once/unregister with type:custom', async () => {
  const sb = makeSandbox();
  const cfg = path.join(sb.appData, 'Zed', 'settings.json');
  const original = '// Zed config\n{\n  /* theme */\n  "theme": "Ayu Dark",\n}\n';
  writeFile(cfg, original);
  const target = { id: 'zed', name: 'Zed', family: 'zed', detected: true, configPath: cfg };

  const r1 = await registerIde(target, AGENT_V1);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);
  assert.equal(r1.backup, `${cfg}.comedy-backup`);
  assert.equal(fs.readFileSync(r1.backup, 'utf8'), original);
  assert.match(r1.after, /\/\/ Zed config/);
  assert.match(r1.after, /\/\* theme \*\//);
  assert.match(r1.after, /"type": "custom"/);
  assert.match(r1.after, /"command": "C:\\\\node\\\\node\.exe"/);

  // Second register is idempotent.
  const r2 = await registerIde(target, AGENT_V1);
  assert.equal(r2.ok, true);
  assert.equal(r2.changed, false);
  assert.equal(r2.backup, null);

  // Updating command edits in place and does NOT overwrite the original backup.
  const r3 = await registerIde(target, AGENT_V2);
  assert.equal(r3.ok, true);
  assert.equal(r3.changed, true);
  assert.equal(r3.backup, null);
  assert.match(r3.after, /node22/);
  assert.equal(fs.readFileSync(`${cfg}.comedy-backup`, 'utf8'), original);

  // Unregister removes only our entry and leaves empty agent_servers + comments.
  const u1 = await unregisterIde(target, AGENT_V2);
  assert.equal(u1.ok, true);
  assert.equal(u1.changed, true);
  assert.doesNotMatch(u1.after, /Comedy Harness/);
  assert.match(u1.after, /"agent_servers": \{\}/);
  assert.match(u1.after, /\/\/ Zed config/);
  assert.match(u1.after, /"theme": "Ayu Dark"/);
});

test('JetBrains reads BOM, writes UTF-8 without BOM, omits type, and keeps other keys', async () => {
  const sb = makeSandbox();
  const cfg = path.join(sb.home, '.jetbrains', 'acp.json');
  const initial = {
    default_mcp_settings: { autoStart: true },
    agent_servers: { 'Other Agent': { command: 'other', args: [], env: {} } },
  };
  fs.mkdirSync(path.dirname(cfg), { recursive: true });
  fs.writeFileSync(cfg, `\uFEFF${JSON.stringify(initial, null, 2)}`, 'utf8');

  const target = { id: 'jetbrains', name: 'JetBrains', family: 'jetbrains', detected: true, configPath: cfg };
  const r1 = await registerIde(target, AGENT_V1);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);

  const rawBuf = fs.readFileSync(cfg);
  assert.notEqual(rawBuf[0], 0xef, 'must be written without UTF-8 BOM');
  assert.ok(rawBuf.toString('utf8').endsWith('\n'));
  const parsed = JSON.parse(rawBuf.toString('utf8'));
  assert.deepEqual(parsed.default_mcp_settings, { autoStart: true });
  assert.deepEqual(parsed.agent_servers['Other Agent'], { command: 'other', args: [], env: {} });
  assert.deepEqual(parsed.agent_servers['Comedy Harness'], { command: AGENT_V1.command, args: AGENT_V1.args, env: {} });
  assert.equal('type' in parsed.agent_servers['Comedy Harness'], false);

  // Idempotent on second call.
  const r2 = await registerIde(target, AGENT_V1);
  assert.equal(r2.changed, false);

  // Unregister keeps Other Agent and default_mcp_settings.
  const u1 = await unregisterIde(target, AGENT_V1);
  assert.equal(u1.ok, true);
  assert.equal(u1.changed, true);
  const afterUnreg = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  assert.equal(afterUnreg.agent_servers['Comedy Harness'], undefined);
  assert.deepEqual(afterUnreg.agent_servers['Other Agent'], { command: 'other', args: [], env: {} });
  assert.deepEqual(afterUnreg.default_mcp_settings, { autoStart: true });
});

test('VS Code uses literal top-level "acp.agents" key and updates profile settings files', async () => {
  const sb = makeSandbox();
  const userDir = path.join(sb.appData, 'Code', 'User');
  const mainSettings = path.join(userDir, 'settings.json');
  const profSettings = path.join(userDir, 'profiles', 'work-1', 'settings.json');
  fs.mkdirSync(path.join(userDir, 'profiles', 'empty-2'), { recursive: true }); // no settings.json -> untouched
  writeFile(mainSettings, '// main\n{\n  "editor.tabSize": 2\n}\n');
  writeFile(profSettings, '// profile\n{\n  "editor.fontSize": 15,\n}\n');

  const target = { id: 'vscode', name: 'VS Code', family: 'vscode', detected: true, configPath: mainSettings };
  const r1 = await registerIde(target, AGENT_V1);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);

  const mainText = fs.readFileSync(mainSettings, 'utf8');
  const profText = fs.readFileSync(profSettings, 'utf8');
  assert.match(mainText, /\/\/ main/);
  assert.match(mainText, /"acp\.agents": \{/);
  assert.doesNotMatch(mainText, /"acp": \{/);
  assert.match(profText, /\/\/ profile/);
  assert.match(profText, /"acp\.agents": \{/);
  assert.equal(fs.existsSync(path.join(userDir, 'profiles', 'empty-2', 'settings.json')), false);

  // detectIdes reflects registered & upToDate across main + profile.
  const env = { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: '' };
  const detected = await detectIdes({ platform: 'win32', home: sb.home, env, probe: false, agent: AGENT_V1 });
  const vs = detected.find((t) => t.id === 'vscode');
  assert.equal(vs.registered, true);
  assert.equal(vs.upToDate, true);

  // Idempotent on second register.
  assert.equal((await registerIde(target, AGENT_V1)).changed, false);

  // Unregister cleans both main and profile settings, keeping comments and other keys.
  const u = await unregisterIde(target, AGENT_V1);
  assert.equal(u.ok, true);
  assert.equal(u.changed, true);
  assert.doesNotMatch(fs.readFileSync(mainSettings, 'utf8'), /Comedy Harness/);
  assert.doesNotMatch(fs.readFileSync(profSettings, 'utf8'), /Comedy Harness/);
  assert.match(fs.readFileSync(mainSettings, 'utf8'), /"acp\.agents": \{\}/);
  assert.match(fs.readFileSync(profSettings, 'utf8'), /"editor\.fontSize": 15/);

  // Re-register, then add a new profile without Comedy Harness -> upToDate becomes false, registerIde updates it.
  await registerIde(target, AGENT_V1);
  const prof3 = path.join(userDir, 'profiles', 'new-3', 'settings.json');
  writeFile(prof3, '{\n  "workbench.colorTheme": "Light"\n}\n');
  const mid = (await detectIdes({ platform: 'win32', home: sb.home, env, probe: false, agent: AGENT_V1 })).find((t) => t.id === 'vscode');
  assert.equal(mid.registered, true);
  assert.equal(mid.upToDate, false);
  assert.equal((await registerIde(target, AGENT_V1)).changed, true);
  assert.match(fs.readFileSync(prof3, 'utf8'), /"acp\.agents"/);

  // If a profile settings file is corrupt JSONC, registerIde fails cleanly without modifying main settings.
  const mainBefore = fs.readFileSync(mainSettings, 'utf8');
  writeFile(prof3, '{ broken jsonc');
  const badProf = await registerIde(target, AGENT_V2);
  assert.equal(badProf.ok, false);
  assert.equal(fs.readFileSync(mainSettings, 'utf8'), mainBefore);
});

test('VS Code on Windows quotes paths with spaces (the ACP Client extension starts agents through cmd.exe)', async () => {
  const sb = makeSandbox();
  const settings = path.join(sb.appData, 'Code', 'User', 'settings.json');
  const env = { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: '' };
  const detect = async (agent) => (await detectIdes({ platform: 'win32', home: sb.home, env, probe: false, agent })).find((t) => t.id === 'vscode');
  const saved = () => JSON.parse(fs.readFileSync(settings, 'utf8'))['acp.agents']['Comedy Harness'];
  const spaced = agentSpec({ nodePath: 'C:\\Program Files\\nodejs\\node.exe', cliPath: 'C:\\Epik Project\\Comedy Harness\\cli.js' });
  spaced.args.push('--data', 'C:\\Users\\A B\\Comedy Harness\\data');

  // An entry with bare paths (what older versions wrote) is found but not up to date, so Connect and start-up fix it.
  writeFile(settings, JSON.stringify({ 'acp.agents': { 'Comedy Harness': { command: spaced.command, args: spaced.args, env: {} } } }, null, 2));
  const before = await detect(spaced);
  assert.equal(before.platform, 'win32');
  assert.equal(before.registered, true);
  assert.equal(before.upToDate, false);
  assert.equal((await registerIde(before, spaced)).changed, true);
  assert.equal(saved().command, '"C:\\Program Files\\nodejs\\node.exe"');
  assert.deepEqual(saved().args, ['"C:\\Epik Project\\Comedy Harness\\cli.js"', 'acp', '--data', '"C:\\Users\\A B\\Comedy Harness\\data"']);
  const after = await detect(spaced);
  assert.equal(after.upToDate, true);
  assert.equal((await registerIde(after, spaced)).changed, false);

  // macOS and Linux: the extension quotes each part itself, so the entry keeps plain paths.
  await registerIde({ ...after, platform: 'darwin' }, spaced);
  assert.equal(saved().command, spaced.command);
  assert.deepEqual(saved().args, spaced.args);

  // The real thing: the saved entry starts through cmd.exe exactly as the extension starts it.
  if (process.platform === 'win32') {
    const dir = path.join(sb.dir, 'with space (1)');
    const script = path.join(dir, 'agent.js');
    writeFile(script, "process.stdout.write('ok ' + process.argv.slice(2).join('|'));\n");
    const real = agentSpec({ nodePath: process.execPath, cliPath: script });
    real.args.push('--data', path.join(dir, 'data dir'));
    await registerIde(await detect(real), real);
    const e = saved();
    const out = spawnSync(e.command, e.args, { shell: true, encoding: 'utf8', windowsHide: true });
    assert.equal(out.stdout, `ok acp|--data|${path.join(dir, 'data dir')}`, out.stderr);
  }
});

test('Obsidian upserts customAgents by id, lists a vault without the plugin, and refuses DO NOT READ', async () => {
  const sb = makeSandbox();
  // Case A: a vault lacking agent-client is listed, needing the plugin (the page offers to install it).
  const plainVault = path.join(sb.dir, 'PlainVault');
  fs.mkdirSync(path.join(plainVault, '.obsidian'), { recursive: true });
  writeFile(path.join(sb.appData, 'obsidian', 'obsidian.json'), JSON.stringify({
    vaults: { a: { path: plainVault, ts: 1 } },
  }));
  const env = { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: '' };
  const infoList = await detectIdes({ platform: 'win32', home: sb.home, env, probe: false });
  const obsInfo = infoList.find((t) => t.family === 'obsidian');
  assert.equal(obsInfo.id, 'obsidian:plainvault');
  assert.equal(obsInfo.detected, true);
  assert.equal(obsInfo.configPath, path.join(plainVault, '.obsidian', 'plugins', 'agent-client', 'data.json'));
  assert.equal(obsInfo.extensionInstalled, false);
  assert.equal(obsInfo.notes, 'Install the Agent Client community plugin in Obsidian to connect');
  // connectAll leaves it alone (installing the plugin is a download, asked first).
  assert.deepEqual((await connectAll(AGENT_V1, { platform: 'win32', home: sb.home, env, probe: false })).filter((r) => r.id.startsWith('obsidian')), []);
  assert.equal(fs.existsSync(obsInfo.configPath), false);

  // Case B: Vault with agent-client plugin -> array upsert by id + update in place + unregister.
  const pluginDir = path.join(plainVault, '.obsidian', 'plugins', 'agent-client');
  const dataFile = path.join(pluginDir, 'data.json');
  writeFile(path.join(pluginDir, 'main.js'), '// plugin');
  writeFile(dataFile, JSON.stringify({
    defaultAgentId: 'other',
    customAgents: [{ id: 'other', displayName: 'Other', command: 'other', args: [], env: {} }],
  }, null, 2));

  const targets = await detectIdes({ platform: 'win32', home: sb.home, env, probe: false, agent: AGENT_V1 });
  const obs = targets.find((t) => t.family === 'obsidian');
  assert.equal(obs.detected, true);
  assert.equal(obs.configPath, dataFile);

  const r1 = await registerIde(obs, AGENT_V1);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);
  let data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(data.defaultAgentId, 'other');
  assert.equal(data.customAgents.length, 2);
  assert.deepEqual(data.customAgents[1], {
    id: 'comedy-harness', displayName: 'Comedy Harness', command: AGENT_V1.command, args: AGENT_V1.args, env: [],
  });
  // Registering again is a no-op (env is stored the way the plugin itself saves it).
  assert.equal((await registerIde(obs, AGENT_V1)).changed, false);

  // Update in place does not duplicate.
  const r2 = await registerIde(obs, AGENT_V2);
  assert.equal(r2.changed, true);
  data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(data.customAgents.length, 2);
  assert.equal(data.customAgents[1].command, AGENT_V2.command);

  // Unregister removes only comedy-harness.
  const u = await unregisterIde(obs, AGENT_V2);
  assert.equal(u.changed, true);
  data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.deepEqual(data.customAgents.map((a) => a.id), ['other']);

  // Defense-in-depth: direct registerIde against a DO NOT READ vault is refused.
  const badTarget = {
    id: 'obsidian:bad', name: 'Obsidian (Bad)', family: 'obsidian', detected: true,
    configPath: path.join(sb.dir, 'DO NOT READ', 'v', '.obsidian', 'plugins', 'agent-client', 'data.json'),
  };
  const refused = await registerIde(badTarget, AGENT_V1);
  assert.equal(refused.ok, false);
  assert.equal(fs.existsSync(badTarget.configPath), false);

  // A data.json the plugin never wrote: Comedy Harness becomes the agent it opens with.
  fs.rmSync(dataFile);
  const fresh = await registerIde(obs, AGENT_V1);
  assert.equal(fresh.changed, true);
  data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(data.defaultAgentId, 'comedy-harness');
  assert.deepEqual(data.customAgents.map((a) => a.id), ['comedy-harness']);
});

test('installObsidianPlugin: downloads the release into the vault, turns it on, and refuses what it should', async () => {
  const sb = makeSandbox();
  const release = {
    'manifest.json': JSON.stringify({ id: 'agent-client', name: 'Agent Client', version: '0.13.2' }),
    'main.js': `// agent client\n${'x'.repeat(5000)}`,
    'styles.css': '.agent-client {}',
  };
  const calls = [];
  const fakeFetch = (files) => async (url) => {
    calls.push(url);
    const name = url.split('/').pop();
    if (!(name in files)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(files[name]).buffer };
  };
  const vaultA = path.join(sb.dir, 'vaults', 'A');
  const vaultB = path.join(sb.dir, 'vaults', 'B');
  fs.mkdirSync(path.join(vaultA, '.obsidian'), { recursive: true });
  writeFile(path.join(vaultB, '.obsidian', 'community-plugins.json'), JSON.stringify(['dataview']));
  writeFile(path.join(sb.appData, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { a: { path: vaultA, ts: 2 }, b: { path: vaultB, ts: 1 } } }));
  const env = { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: '' };
  const opts = { platform: 'win32', home: sb.home, env, probe: false };
  const list = () => detectIdes({ ...opts, agent: AGENT_V1 }).then((ts) => ts.filter((t) => t.family === 'obsidian'));
  const [tA, tB] = await list();

  // Vault A had never turned community plugins on: the list is made, and the answer says so.
  const rA = await installObsidianPlugin(tA, { fetchImpl: fakeFetch(release) });
  assert.equal(rA.ok, true, rA.message);
  assert.equal(rA.version, '0.13.2');
  assert.equal(rA.restrictedMode, true);
  assert.deepEqual(calls.slice(0, 3), ['manifest.json', 'main.js', 'styles.css'].map((n) => `https://github.com/rait-09/obsidian-agent-client/releases/latest/download/${n}`));
  const pA = path.join(vaultA, '.obsidian', 'plugins', 'agent-client');
  assert.equal(fs.readFileSync(path.join(pA, 'main.js'), 'utf8'), release['main.js']);
  assert.equal(fs.readFileSync(path.join(pA, 'styles.css'), 'utf8'), release['styles.css']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(vaultA, '.obsidian', 'community-plugins.json'), 'utf8')), ['agent-client']);
  assert.deepEqual(fs.readdirSync(pA).filter((n) => n.includes('.tmp-')), []);

  // Vault B keeps its other plugins; no styles.css in the release is fine.
  const { 'styles.css': _css, ...noCss } = release;
  const rB = await installObsidianPlugin(tB, { fetchImpl: fakeFetch(noCss) });
  assert.equal(rB.ok, true, rB.message);
  assert.equal(rB.restrictedMode, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(vaultB, '.obsidian', 'community-plugins.json'), 'utf8')), ['dataview', 'agent-client']);
  assert.equal((await installObsidianPlugin(tB, { fetchImpl: fakeFetch(noCss) })).ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(vaultB, '.obsidian', 'community-plugins.json'), 'utf8')), ['dataview', 'agent-client']);

  // Now both vaults can connect, and connectAll does.
  const after = await list();
  assert.deepEqual(after.map((t) => t.extensionInstalled), [true, true]);
  assert.deepEqual((await connectAll(AGENT_V1, opts)).filter((r) => r.id.startsWith('obsidian')).map((r) => r.ok), [true, true]);

  // Something that isn't the Agent Client plugin, or a missing main.js, is not written.
  const vaultC = path.join(sb.dir, 'vaults', 'C');
  fs.mkdirSync(path.join(vaultC, '.obsidian'), { recursive: true });
  const tC = { ...tA, id: 'obsidian:c', configPath: path.join(vaultC, '.obsidian', 'plugins', 'agent-client', 'data.json') };
  const wrong = await installObsidianPlugin(tC, { fetchImpl: fakeFetch({ ...release, 'manifest.json': JSON.stringify({ id: 'evil' }) }) });
  assert.equal(wrong.ok, false);
  assert.match(wrong.message, /isn’t the Agent Client plugin/);
  const { 'main.js': _main, ...noMain } = release;
  assert.equal((await installObsidianPlugin(tC, { fetchImpl: fakeFetch(noMain) })).ok, false);
  const offline = await installObsidianPlugin(tC, { fetchImpl: async () => { throw new Error('offline'); } });
  assert.match(offline.message, /Couldn’t download the Agent Client plugin: offline/);
  assert.equal(fs.existsSync(path.join(vaultC, '.obsidian', 'plugins')), false);
  assert.equal(fs.existsSync(path.join(vaultC, '.obsidian', 'community-plugins.json')), false);

  // A private vault is refused before anything is downloaded; so is a target that isn't an Obsidian vault.
  calls.length = 0;
  const priv = { ...tA, configPath: path.join(sb.dir, 'DO NOT READ', 'v', '.obsidian', 'plugins', 'agent-client', 'data.json') };
  assert.equal((await installObsidianPlugin(priv, { fetchImpl: fakeFetch(release) })).ok, false);
  assert.equal((await installObsidianPlugin({ ...tA, configPath: path.join(sb.dir, 'x', 'data.json') }, { fetchImpl: fakeFetch(release) })).ok, false);
  assert.equal((await installObsidianPlugin({ family: 'vscode', configPath: 'x' }, { fetchImpl: fakeFetch(release) })).ok, false);
  assert.deepEqual(calls, []);
});

test('T3 Code and Windsurf upsert preserving other instances/agents, then unregister cleanly', async () => {
  const sb = makeSandbox();
  const t3File = path.join(sb.home, '.t3', 'userdata', 'settings.json');
  writeFile(t3File, JSON.stringify({
    theme: 'midnight',
    providerInstances: {
      claude_1: { driver: 'claude', displayName: 'Claude', enabled: true },
    },
  }, null, 2));

  const t3Target = { id: 't3code', name: 'T3 Code', family: 't3code', detected: true, configPath: t3File };
  const r1 = await registerIde(t3Target, AGENT_V1);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);
  let t3 = JSON.parse(fs.readFileSync(t3File, 'utf8'));
  assert.equal(t3.theme, 'midnight');
  assert.deepEqual(t3.providerInstances.claude_1, { driver: 'claude', displayName: 'Claude', enabled: true });
  assert.deepEqual(t3.providerInstances.acpRegistry_comedy_harness, {
    driver: 'acpRegistry',
    displayName: 'Comedy Harness',
    accentColor: '#ed2553',
    enabled: true,
    config: {
      agentId: 'comedy-harness',
      distribution: 'auto',
      source: 'local',
      commandPath: AGENT_V1.command,
      commandArgs: AGENT_V1.args,
    },
  });
  assert.equal((await registerIde(t3Target, AGENT_V1)).changed, false);

  const u1 = await unregisterIde(t3Target, AGENT_V1);
  assert.equal(u1.changed, true);
  t3 = JSON.parse(fs.readFileSync(t3File, 'utf8'));
  assert.equal(t3.providerInstances.acpRegistry_comedy_harness, undefined);
  assert.deepEqual(t3.providerInstances.claude_1, { driver: 'claude', displayName: 'Claude', enabled: true });

  // Windsurf registry.json
  const wsFile = path.join(sb.home, '.windsurf', 'acp', 'registry.json');
  writeFile(wsFile, JSON.stringify({ agents: { existing: { command: 'ex', args: [] } } }, null, 2));
  const wsTarget = { id: 'windsurf', name: 'Windsurf', family: 'windsurf', detected: true, configPath: wsFile };
  const wr = await registerIde(wsTarget, AGENT_V1);
  assert.equal(wr.ok, true);
  assert.equal(wr.changed, true);
  let ws = JSON.parse(fs.readFileSync(wsFile, 'utf8'));
  assert.deepEqual(ws.agents['comedy-harness'], { command: AGENT_V1.command, args: AGENT_V1.args });
  assert.deepEqual(ws.agents.existing, { command: 'ex', args: [] });
  await unregisterIde(wsTarget, AGENT_V1);
  ws = JSON.parse(fs.readFileSync(wsFile, 'utf8'));
  assert.equal(ws.agents['comedy-harness'], undefined);
  assert.deepEqual(ws.agents.existing, { command: 'ex', args: [] });
});

test('dryRun writes nothing and unparseable files are left untouched', async () => {
  const sb = makeSandbox();
  // dryRun on a non-existent Zed settings file creates neither folder nor file.
  const newCfg = path.join(sb.appData, 'Zed', 'settings.json');
  const dry = await registerIde({ id: 'zed', name: 'Zed', family: 'zed', configPath: newCfg }, AGENT_V1, { dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.equal(dry.backup, null);
  assert.equal(dry.before, '');
  assert.match(dry.after, /"Comedy Harness"/);
  assert.equal(fs.existsSync(newCfg), false);
  assert.equal(fs.existsSync(path.dirname(newCfg)), false);

  // dryRun on an existing JetBrains file leaves it untouched and creates no backup.
  const jbCfg = path.join(sb.home, '.jetbrains', 'acp.json');
  writeFile(jbCfg, '{}\n');
  const jbDry = await registerIde({ id: 'jetbrains', name: 'JetBrains', family: 'jetbrains', configPath: jbCfg }, AGENT_V1, { dryRun: true });
  assert.equal(jbDry.ok, true);
  assert.equal(jbDry.changed, true);
  assert.equal(fs.readFileSync(jbCfg, 'utf8'), '{}\n');
  assert.equal(fs.existsSync(`${jbCfg}.comedy-backup`), false);

  // Unparseable JSONC (Zed) and plain JSON (T3 Code) return ok:false and leave bytes intact.
  const badZed = path.join(sb.appData, 'Zed', 'bad-settings.json');
  const badZedRaw = '{ not valid jsonc !!!';
  writeFile(badZed, badZedRaw);
  const badZedRes = await registerIde({ id: 'zed', name: 'Zed', family: 'zed', configPath: badZed }, AGENT_V1);
  assert.equal(badZedRes.ok, false);
  assert.equal(badZedRes.changed, false);
  assert.equal(fs.readFileSync(badZed, 'utf8'), badZedRaw);
  assert.equal(fs.existsSync(`${badZed}.comedy-backup`), false);

  const badT3 = path.join(sb.home, '.t3', 'userdata', 'settings.json');
  const badT3Raw = '{ "broken": ';
  writeFile(badT3, badT3Raw);
  const badT3Res = await registerIde({ id: 't3code', name: 'T3 Code', family: 't3code', configPath: badT3 }, AGENT_V1);
  assert.equal(badT3Res.ok, false);
  assert.equal(fs.readFileSync(badT3, 'utf8'), badT3Raw);
  assert.equal(fs.existsSync(`${badT3}.comedy-backup`), false);
});

test('connectAll, disconnectAll, and extensionInstallCommand coordinate across detected IDEs', async () => {
  const sb = makeSandbox();
  fs.mkdirSync(path.join(sb.appData, 'Zed'), { recursive: true });
  fs.mkdirSync(path.join(sb.home, '.jetbrains'), { recursive: true });
  // VS Code WITH extension installed -> connectAll connects it.
  fs.mkdirSync(path.join(sb.appData, 'Code', 'User'), { recursive: true });
  fs.mkdirSync(path.join(sb.home, '.vscode', 'extensions', 'formulahendry.acp-client-1.0.0'), { recursive: true });
  const codeCmd = path.join(sb.bin, 'code.cmd');
  writeFile(codeCmd, '@echo off\r\n');
  // Kiro WITHOUT extension installed -> connectAll skips it; extensionInstallCommand returns its CLI args.
  fs.mkdirSync(path.join(sb.appData, 'Kiro', 'User'), { recursive: true });
  const kiroCmd = path.join(sb.bin, 'kiro.cmd');
  writeFile(kiroCmd, '@echo off\r\n');
  // Obsidian without plugin -> connectAll skips it.
  fs.mkdirSync(path.join(sb.appData, 'obsidian'), { recursive: true });

  const opts = {
    platform: 'win32',
    home: sb.home,
    env: { APPDATA: sb.appData, LOCALAPPDATA: sb.localAppData, USERPROFILE: sb.home, PATH: sb.bin },
    probe: false,
  };

  const detected = await detectIdes({ ...opts, agent: AGENT_V1 });
  assert.deepEqual(extensionInstallCommand(detected.find((t) => t.id === 'kiro')), {
    command: kiroCmd,
    args: ['--install-extension', 'formulahendry.acp-client'],
  });
  assert.equal(extensionInstallCommand(detected.find((t) => t.id === 'zed')), null);
  assert.equal(extensionInstallCommand(detected.find((t) => t.id === 'obsidian')), null);

  const connected = await connectAll(AGENT_V1, opts);
  const connectedIds = connected.map((r) => r.id).sort();
  assert.deepEqual(connectedIds, ['jetbrains', 'vscode', 'zed']);
  assert.ok(connected.every((r) => r.ok && r.changed));

  // Second connectAll is idempotent.
  const again = await connectAll(AGENT_V1, opts);
  assert.ok(again.every((r) => r.ok && !r.changed));

  // disconnectAll removes every registered target.
  const disconnected = await disconnectAll(AGENT_V1, opts);
  assert.deepEqual(disconnected.map((r) => r.id).sort(), ['jetbrains', 'vscode', 'zed']);
  assert.ok(disconnected.every((r) => r.ok && r.changed));
  assert.deepEqual(await disconnectAll(AGENT_V1, opts), []);
});

test('Zed Windows nearest-parent filter, macOS/Linux paths, JetBrains Toolbox, and real defaultRun .cmd probe', async () => {
  // Windows Zed PATH: skip Zed Preview, keep nested Zed under a parent whose name has nightly.
  const sbWin = makeSandbox();
  const prevDir = path.join(sbWin.dir, 'Zed Preview', 'bin');
  const stableDir = path.join(sbWin.dir, 'zed-nightly-container', 'Zed', 'bin');
  writeFile(path.join(prevDir, 'zed.exe'), 'preview');
  const stableExe = path.join(stableDir, 'zed.exe');
  writeFile(stableExe, 'stable');
  const winRes = await detectIdes({
    platform: 'win32', home: sbWin.home, probe: false,
    env: { APPDATA: sbWin.appData, LOCALAPPDATA: sbWin.localAppData, USERPROFILE: sbWin.home, PATH: `${prevDir};${stableDir}` },
  });
  assert.equal(winRes.find((t) => t.id === 'zed').cli, stableExe);

  // macOS detection: Zed.app, VS Code + CLI, JetBrains Toolbox, Obsidian.
  const sbMac = makeSandbox();
  fs.mkdirSync(path.join(sbMac.home, 'Applications', 'Zed.app', 'Contents', 'MacOS'), { recursive: true });
  const zedMacCli = path.join(sbMac.home, 'Applications', 'Zed.app', 'Contents', 'MacOS', 'cli');
  writeFile(zedMacCli, '#!/bin/sh\n');
  const macAppSup = path.join(sbMac.home, 'Library', 'Application Support');
  fs.mkdirSync(path.join(macAppSup, 'Code', 'User'), { recursive: true });
  const macCodeCli = path.join(sbMac.home, 'Applications', 'Visual Studio Code.app', 'Contents', 'Resources', 'app', 'bin', 'code');
  writeFile(macCodeCli, '#!/bin/sh\n');
  fs.mkdirSync(path.join(macAppSup, 'JetBrains', 'Toolbox', 'scripts'), { recursive: true });
  const macVault = path.join(sbMac.dir, 'MacVault');
  fs.mkdirSync(path.join(macVault, '.obsidian', 'plugins', 'agent-client'), { recursive: true });
  writeFile(path.join(macAppSup, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { m1: { path: macVault, ts: 1 } } }));
  const macTargets = await detectIdes({ platform: 'darwin', home: sbMac.home, env: { HOME: sbMac.home, PATH: '' }, probe: false });
  assert.equal(macTargets.find((t) => t.id === 'zed').detected, true);
  assert.equal(macTargets.find((t) => t.id === 'zed').cli, zedMacCli);
  assert.equal(macTargets.find((t) => t.id === 'zed').configPath, path.join(sbMac.home, '.config', 'zed', 'settings.json'));
  assert.equal(macTargets.find((t) => t.id === 'vscode').cli, macCodeCli);
  assert.equal(macTargets.find((t) => t.id === 'jetbrains').detected, true);
  assert.equal(macTargets.find((t) => t.family === 'obsidian').name, 'Obsidian (MacVault)');

  // Linux detection: Obsidian Snap + JetBrains XDG Toolbox.
  const sbLin = makeSandbox();
  const xdgData = path.join(sbLin.home, '.local', 'share');
  fs.mkdirSync(path.join(xdgData, 'JetBrains', 'Toolbox', 'scripts'), { recursive: true });
  const snapVault = path.join(sbLin.dir, 'SnapVault');
  fs.mkdirSync(path.join(snapVault, '.obsidian', 'plugins', 'agent-client'), { recursive: true });
  writeFile(path.join(sbLin.home, 'snap', 'obsidian', 'current', '.config', 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { s1: { path: snapVault } } }));
  const linTargets = await detectIdes({
    platform: 'linux', home: sbLin.home, probe: false,
    env: { HOME: sbLin.home, XDG_CONFIG_HOME: path.join(sbLin.home, '.config'), XDG_DATA_HOME: xdgData, PATH: '' },
  });
  assert.equal(linTargets.find((t) => t.id === 'jetbrains').detected, true);
  assert.equal(linTargets.find((t) => t.family === 'obsidian').name, 'Obsidian (SnapVault)');

  // Real defaultRun on win32 with a temporary .cmd script in a spaced folder (no IDE CLI touched).
  if (process.platform === 'win32') {
    const sbRun = makeSandbox();
    const spacedBin = path.join(sbRun.dir, 'spaced bin dir');
    fs.mkdirSync(path.join(sbRun.appData, 'Cursor', 'User'), { recursive: true });
    writeFile(path.join(spacedBin, 'cursor.cmd'), '@echo off\r\necho 0.49.1\r\n');
    const runTargets = await detectIdes({
      platform: 'win32', home: sbRun.home, probe: true,
      env: { APPDATA: sbRun.appData, LOCALAPPDATA: sbRun.localAppData, USERPROFILE: sbRun.home, PATH: spacedBin },
    });
    assert.equal(runTargets.find((t) => t.id === 'cursor').detected, true);
  }
});

