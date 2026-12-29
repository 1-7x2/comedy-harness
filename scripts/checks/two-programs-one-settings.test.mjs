// The app, a terminal and an editor share one settings.json, and each wrote it whole: a key or an automation made in the terminal
// was gone after the app's next save, and the other way round. Also: a save that had to seal a new key ended after the next one
// and put the older settings back. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-two-')));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });

test('what the app and the terminal change is all there, whoever saves last', { timeout: 180000 }, async () => {
  const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true }); const file = path.join(data, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ projectsSeeded: true, apiKeys: { openai: 'sk-old', mistral: 'key-gone-soon' }, automations: [{ id: 'a0', name: 'First', prompt: 'x', every: 'day' }] }));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_LISTEN: '1', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_SEARCH_SOURCES: 'off' };
  const code = `const s = await import(${JSON.stringify(new URL('../../server.js', import.meta.url).href)}); await s.ready; console.log('READY'); for await (const l of (await import('node:readline')).createInterface({ input: process.stdin })) { const r = await Promise.all(JSON.parse(l).map((b) => s.callApi('PUT', '/api/settings', b))); console.log('DONE ' + JSON.stringify(r.at(-1))); }`;
  const program = async () => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, env, windowsHide: true }); p.stderr.resume(); const lines = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]();
    const next = async (word) => { for (;;) { const { value, done } = await lines.next(); assert.ok(!done, 'it ended'); if (value.startsWith(word)) return value.slice(word.length); } }; await next('READY');
    return { save: async (...bodies) => { p.stdin.write(`${JSON.stringify(bodies)}\n`); return JSON.parse(await next('DONE ')); }, end: () => p.kill() };
  };
  const [app, terminal] = await Promise.all([program(), program()]); const now = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  try {
    await terminal.save({ apiKeys: { groq: 'gsk-new', mistral: '' }, spendWarnAt: 0.5, automations: [{ id: 'a0', name: 'First', prompt: 'x', every: 'day' }, { id: 't1', name: 'From the terminal', prompt: 'y', every: 'day' }] });
    const page = await app.save({ spendCapChat: 3, automations: [{ id: 'a0', name: 'First, renamed', prompt: 'x', every: 'day' }] }); let s = now();
    assert.deepEqual(s.apiKeys, { openai: 'sk-old', groq: 'gsk-new' }, 'the key from the terminal is there, and the one removed there is not back'); assert.deepEqual([s.spendWarnAt, s.spendCapChat], [0.5, 3]);
    assert.deepEqual(s.automations.map((a) => a.name), ['First, renamed', 'From the terminal']); assert.equal(page.spendWarnAt, 0.5, 'and the page gets to know it');
    await terminal.save({ spendCapDaily: 9 }); s = now(); assert.deepEqual([s.spendCapChat, s.spendCapDaily, s.apiKeys.groq, s.automations[0].name], [3, 9, 'gsk-new', 'First, renamed']);
    await app.save({ spendWarnAt: 0.7 }); await terminal.save({ spendWarnAt: 0.9 }); assert.equal(now().spendWarnAt, 0.9, 'the same setting on both sides: the last one');
    await app.save({ spendCapChat: 1 }, { spendCapChat: 2 }, { spendCapDaily: 5 }); assert.deepEqual([now().spendCapChat, now().spendCapDaily], [2, 5], 'several at once');
  } finally { app.end(); terminal.end(); }
});

test('two lists and two groups come together, thing by thing', async () => {
  const { mergeChanges } = await import('../../lib/settingskeeper.js'); const p = (id, x) => ({ id, ...x });
  assert.deepEqual(mergeChanges([p(1), p(2), p(3)], [p(1), p(3), p(4)], [p(1, { on: true }), p(2), p(3), p(5)]), [p(1, { on: true }), p(3), p(5), p(4)], 'theirs: 2 away, 4 new. Mine: 1 changed, 5 new');
  assert.deepEqual(mergeChanges([p(1), p(2)], [p(1), p(2, { a: 1 })], [p(1)]), [p(1)], 'what I took away stays away');
  assert.deepEqual(mergeChanges(['a', 'b'], ['a', 'b', 'c'], ['b', 'd']), ['b', 'd', 'c']); assert.deepEqual(mergeChanges({ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 3, z: 4 }), { x: 2, y: 3, z: 4 }); assert.deepEqual(mergeChanges({ x: 1 }, {}, { x: 1, y: 2 }), { y: 2 });
});

test('a sealed key that can’t be opened at the moment is the one there was, not one that was taken away', async () => {
  const { createSettingsKeeper } = await import('../../lib/settingskeeper.js'); const file = path.join(tmp, 'sealed.json'); const settings = { apiKeys: { openai: 'sk-mine' }, theme: 'dark' }; fs.writeFileSync(file, '{}'); const unreadable = new Map();
  const k = createSettingsKeeper({ file, getSettings: () => settings, normalize: (x) => x, unreadable, openKeys: async () => { throw new Error('locked'); } }); await k.ready();
  fs.writeFileSync(file, JSON.stringify({ apiKeys: { openai: 'dpapi:AAAA', groq: 'dpapi:BBBB' }, theme: 'light' })); assert.equal(await k.take(), 'taken');
  assert.deepEqual(settings, { apiKeys: { openai: 'sk-mine' }, theme: 'light' }); assert.deepEqual([...unreadable], [['apiKeys/groq', 'dpapi:BBBB']], 'a new one stays sealed until it can be opened'); assert.equal(await k.take(), 'same');
  fs.writeFileSync(file, '{ "theme": "li'); assert.equal(await k.take(), 'damaged'); assert.equal(settings.theme, 'light');
});

test('a folder restricted in the terminal stays restricted when the app trusts another one', async () => {
  const { createTrustStore } = await import('../../lib/trust.js'); const dataDir = path.join(tmp, 'trust'); fs.mkdirSync(dataDir, { recursive: true }); const [a, b] = ['one', 'two'].map((n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; });
  const app = createTrustStore({ dataDir }); const terminal = createTrustStore({ dataDir }); app.setTrust(a, 'trusted'); assert.equal(terminal.isTrusted(a), true); terminal.setTrust(a, 'restricted'); assert.equal(app.isTrusted(a), false, 'the app knows it at once'); app.setTrust(b, 'trusted'); assert.deepEqual([createTrustStore({ dataDir }).isRestricted(a), terminal.isTrusted(b)], [true, true]);
});

test('a plugin whose new version can’t be copied keeps the one that is there', async () => {
  const { createPlugins } = await import('../../lib/plugins.js'); const src = path.join(tmp, 'plugin'); const put = (v) => { fs.mkdirSync(src, { recursive: true }); fs.writeFileSync(path.join(src, 'plugin.json'), JSON.stringify({ name: 'hat', version: v })); }; put('1.0.0');
  const reg = createPlugins(path.join(tmp, 'plugdata')); const { dir } = await reg.install(src); put('2.0.0'); const cp = fs.promises.cp; fs.promises.cp = async (from, to, o) => { await cp(from, to, o); throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); };
  try { await assert.rejects(reg.install(src), /no space/); } finally { fs.promises.cp = cp; } assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')).version, '1.0.0'); assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['hat']);
  await reg.install(src); assert.equal(reg.list()[0].version, '2.0.0'); assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['hat']);
});

// On a Mac whose Keychain doesn't answer, each question takes 15 seconds. A save asked twice, so the plugin check on macOS ran into its time limit.
test('a save asks for the lock of the keys once, also when it doesn’t work', { timeout: 60000 }, async () => {
  const data = path.join(tmp, 'locked'); const bin = path.join(tmp, 'locked-bin'); for (const d of [data, bin]) fs.mkdirSync(d, { recursive: true }); const asked = path.join(tmp, 'asked.txt'); fs.writeFileSync(asked, '');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, apiKeys: { openai: 'sk-one' } }));
  // The Keychain (macOS) and secret-tool (Linux) are programs on PATH; Windows' own PowerShell is stopped where it would start.
  for (const n of ['security', 'secret-tool']) fs.writeFileSync(path.join(bin, n), `#!/bin/sh\necho x >> "${asked}"\nexit 1\n`, { mode: 0o755 });
  const stop = path.join(tmp, 'stop.mjs'); fs.writeFileSync(stop, `import cp from 'node:child_process'; import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const real = cp.spawn;
cp.spawn = (file, args, o) => { if (process.platform !== 'win32' || !String(args).includes('ProtectedData')) return real(file, args, o); fs.appendFileSync(${JSON.stringify(asked)}, 'x\\n'); return real(process.execPath, ['-e', 'process.exit(1)'], o); }; syncBuiltinESMExports();`);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_NO_LISTEN: '1', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0' }; delete env.COMEDY_PLAIN_KEYS;
  const code = `const fs = await import('node:fs'); const s = await import(${JSON.stringify(new URL('../../server.js', import.meta.url).href)}); await s.ready; await new Promise((r) => { setTimeout(r, 1500); }); const n = () => fs.readFileSync(${JSON.stringify(asked)}, 'utf8').split('\\n').length - 1; const before = n(); for (const v of [1, 2, 3]) await s.callApi('PUT', '/api/settings', { spendCapChat: v }); console.log('ASKED ' + (n() - before)); process.exit(0);`;
  const p = spawn(process.execPath, ['--import', new URL(`file://${process.platform === 'win32' ? '/' : ''}${stop.replace(/\\/g, '/')}`).href, '--input-type=module', '-e', code], { cwd: ROOT, env, windowsHide: true }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); await new Promise((r) => { p.on('close', r); });
  assert.equal(/ASKED (\d+)/.exec(out)?.[1], '3', out.slice(-1500)); assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).spendCapChat, 3, 'and it is saved all the same');
});
