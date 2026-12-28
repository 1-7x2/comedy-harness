// Export All and Import All (lib/everything.js, lib/ziparchive.js, public/vaultpicks.js): two throwaway servers play the
// old PC and the new one, each with a data folder, a home folder, a Documents\Comedy Harness and a vault of its own. What
// the first one saves is opened, looked at and brought in on the second one, and again on one that has other things.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZipWriter, openZip, sameAs, crc32 } from '../../lib/ziparchive.js';
import { createEverything, createPathMap, lockKeys, mergeKeys, mergeSettings, safeRel, splitSettings, unlockKeys, walk } from '../../lib/everything.js';
import { unzip } from '../../lib/extract.js';
import { pickState, pickedAt, setPick } from '../../public/vaultpicks.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-all-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const get = (file) => fs.readFileSync(file, 'utf8');
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const zipTo = async (name, fill) => { const file = path.join(tmp, name); const z = createZipWriter(fs.createWriteStream(file)); await fill(z); await z.end(); return file; };

test('a ZIP is written and read as a stream: big files, names in any language, the exact time, and nothing half', async () => {
  const big = put(path.join(tmp, 'zip', 'big.bin'), Buffer.concat([crypto.randomBytes(3e6), Buffer.alloc(4e6, 'abc')])); const when = new Date('2025-03-04T05:06:07Z');
  const small = put(path.join(tmp, 'zip', 'small.txt'), 'héllo\n'.repeat(1000)); fs.utimesSync(small, when, when);
  const file = await zipTo('a.zip', async (z) => {
    await z.add({ name: 'a/big.bin', file: big }); await z.add({ name: 'b/日本 ü.txt', file: small }); await z.add({ name: 'empty.txt', data: '' });
    await assert.rejects(z.add({ name: 'gone', file: path.join(tmp, 'nope') }), { code: 'unread' }); // (the rest goes on)
  });
  const a = await openZip(file); assert.deepEqual(a.entries.map((e) => e.name), ['a/big.bin', 'b/日本 ü.txt', 'empty.txt']);
  assert.equal(a.entries[1].mtime, when.getTime()); assert.equal((await a.read(a.entries[1])).toString(), get(small)); assert.equal((await a.read(a.entries[2])).length, 0);
  const out = path.join(tmp, 'zip', 'out.bin'); await a.extract(a.entries[0], out); assert.ok(fs.readFileSync(out).equals(fs.readFileSync(big))); assert.ok(await sameAs(a.entries[0], big)); assert.ok(!await sameAs(a.entries[0], small));
  await a.extract(a.entries[1], out); assert.equal(fs.statSync(out).mtimeMs, when.getTime()); await a.close();
  assert.equal(unzip(fs.readFileSync(file)).get('b/日本 ü.txt')().toString(), get(small)); // (another reader agrees)
  // Damaged: said, and no half file is left
  const bytes = fs.readFileSync(file); bytes[5000] ^= 255; const bad = put(path.join(tmp, 'zip', 'bad.zip'), bytes); const b = await openZip(bad); const half = path.join(tmp, 'zip', 'half', 'x.bin'); fs.mkdirSync(path.dirname(half));
  await assert.rejects(b.extract(b.entries[0], half), { code: 'damaged' }); assert.deepEqual(fs.readdirSync(path.dirname(half)), []); await b.close();
  await assert.rejects(openZip(small), { code: 'notzip' }); await assert.rejects(openZip(put(path.join(tmp, 'zip', 'cut.zip'), bytes.subarray(0, bytes.length - 40))), (e) => ['notzip', 'damaged'].includes(e.code));
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926); assert.equal(crc32(Buffer.from('6789'), crc32(Buffer.from('12345'))), 0xcbf43926);
});

test('a ZIP with more than 65,535 files', async () => {
  const file = await zipTo('many.zip', async (z) => { for (let i = 0; i < 65600; i++) await z.add({ name: `${i}`, data: '' }); });
  const a = await openZip(file); assert.equal(a.entries.length, 65600); assert.equal(a.entries.at(-1).name, '65599'); await a.close();
});

test('names in a file from somebody else never lead out of their folder, and fit this system', () => {
  for (const bad of ['', '../x', 'a/../../x', '/etc/x', 'C:/x', 'c:x', 'a//b', 'a\\..\\x', './x', 'a/\0']) for (const p of ['win32', 'linux', 'darwin']) assert.equal(safeRel(bad, p), '', `${JSON.stringify(bad)} on ${p}`);
  assert.equal(safeRel('a/b: what?.md', 'win32'), 'a\\b_ what_.md'); assert.equal(safeRel('a/b: what?.md', 'linux'), 'a/b: what?.md');
  assert.equal(safeRel('con.txt', 'win32'), '_con.txt'); assert.equal(safeRel('end. ', 'win32'), 'end__');
});

test('paths of the old PC become the ones of the new one, also on another system', () => {
  const win = { platform: 'win32', home: 'C:\\Users\\Ada', files: 'C:\\Users\\Ada\\Documents\\Comedy Harness', data: 'C:\\Users\\Ada\\AppData\\Roaming\\Comedy Harness\\data' };
  const mac = { platform: 'darwin', home: '/Users/ada', files: '/Users/ada/Documents/Comedy Harness', data: '/Users/ada/Library/Application Support/Comedy Harness/data' };
  const m = createPathMap(win, mac);
  assert.equal(m.path('c:\\users\\ada\\code\\shop'), '/Users/ada/code/shop'); assert.equal(m.path('C:\\Users\\Adam\\x'), 'C:\\Users\\Adam\\x', 'another person’s folder'); assert.equal(m.path('D:\\work'), 'D:\\work');
  assert.equal(m.text('It is in C:\\Users\\Ada\\Documents\\Comedy Harness\\Images\\hat.png now'), 'It is in /Users/ada/Documents/Comedy Harness/Images/hat.png now');
  assert.equal(m.text('{"path":"C:\\\\Users\\\\Ada\\\\Documents\\\\Comedy Harness\\\\Images\\\\hat.png"}'), '{"path":"/Users/ada/Documents/Comedy Harness/Images/hat.png"}');
  assert.equal(m.text('see C:\\Users\\Ada\\notes.txt'), 'see C:\\Users\\Ada\\notes.txt', 'what was said in a chat stays');
  assert.deepEqual(m.deep({ a: ['C:\\Users\\Ada\\x', 3, null], __proto__x: 'y' }), { a: ['/Users/ada/x', 3, null], __proto__x: 'y' });
  assert.equal(createPathMap(mac, win).path('/Users/ada/code/shop'), 'C:\\Users\\Ada\\code\\shop');
  const other = createPathMap(win, { ...win, home: 'C:\\Users\\Bo', files: 'C:\\Users\\Bo\\Documents\\Comedy Harness', data: 'E:\\data' });
  assert.equal(other.path('C:\\Users\\Ada\\AppData\\Roaming\\Comedy Harness\\data\\screenshots\\a.png'), 'E:\\data\\screenshots\\a.png');
  assert.equal(createPathMap(win, win).active, false);
});

test('ticks in a vault: a folder counts for all that is in it, and what is ticked in it stays its own', () => {
  let p = { '': true, 'Private': false }; assert.equal(pickedAt(p, 'A/b.md'), true); assert.equal(pickedAt(p, 'Private/x/y.md'), false); assert.equal(pickState(p, ''), 'some'); assert.equal(pickState(p, 'A'), 'on');
  p = setPick(p, 'A/b.md', false); assert.equal(pickState(p, 'A'), 'some'); p = setPick(p, 'A', true); assert.equal(pickState(p, 'A'), 'on'); assert.ok(!('A/b.md' in p) && !('A' in p), 'nothing kept that says what the folder above says');
  p = setPick(p, '', false); assert.deepEqual(p, { '': false }); p = setPick(p, 'A/b.md', true); assert.equal(pickedAt(p, 'A/b.md'), true); assert.equal(pickedAt(p, 'A/c.md'), false); assert.equal(pickedAt({}, 'x'), false);
});

const cost = { N: 16384, r: 8, p: 1 };
test('keys: none in the settings, all of them behind the password, and those that are here stay', async () => {
  const s = { apiKeys: { openai: 'sk-one' }, searchKeys: { brave: 'b1' }, customizations: { mcpServers: [{ name: 'shop', url: 'https://x', env: { TOKEN: 't1' }, headers: {} }], mcpOauth: { a: { access_token: 'o1' } } }, oauthTokens: { gemini: { access_token: 'o2' } }, environments: [{ id: 'e', envVars: { PASS: 'e1' } }], webhooks: { rules: [{ id: 'w', secret: 'w1' }] } };
  const { settings, keys, count } = splitSettings(s); const text = JSON.stringify(settings); for (const k of ['sk-one', '"b1"', '"t1"', '"o1"', '"o2"', '"e1"', '"w1"']) assert.ok(!text.includes(k), `${k} is not in the settings`);
  assert.equal(count, 7); assert.equal(s.apiKeys.openai, 'sk-one', 'the ones in use are left alone');
  const locked = await lockKeys(keys, 'correct horse', cost); assert.ok(!locked.includes('sk-one')); assert.deepEqual(await unlockKeys(locked, 'correct horse'), keys); await assert.rejects(unlockKeys(locked, 'wrong horse'), { code: 'password' });
  await assert.rejects(unlockKeys(JSON.stringify({ ...JSON.parse(locked), N: 2 ** 30 }), 'correct horse'), { code: 'keys' }, 'a file can’t ask for all the memory there is');
  const here = { apiKeys: { openai: 'mine' }, customizations: { mcpServers: [{ name: 'shop' }] }, environments: [], webhooks: { rules: [{ id: 'w' }] } };
  assert.deepEqual(mergeKeys(here, keys), { added: 5, kept: 1 }); assert.equal(here.apiKeys.openai, 'mine'); assert.equal(here.customizations.mcpServers[0].env.TOKEN, 't1'); assert.equal(here.webhooks.rules[0].secret, 'w1'); assert.equal(here.oauthTokens.gemini.access_token, 'o2');
});

test('settings of a file: its values, your lists with what was missing, and nothing that would trust or open something', () => {
  const defaults = { jokes: true, language: 'en', contextLength: 8192, permissions: {}, defaultModel: null, providerUrls: {}, projects: [], customizations: {}, desktop: {}, webhooks: {}, userBrowser: false, phoneApprovals: false, otlpEndpoint: '' };
  const mine = { jokes: true, language: 'en', contextLength: 8192, permissions: { a: 1 }, defaultModel: null, apiKeys: { openai: 'k' }, providerUrls: {}, projects: [{ id: '1', path: '/w/a', name: 'Mine' }], customizations: { hooksTrusted: ['h'], mcpServers: [{ name: 'x', url: 'mine' }] }, desktop: { tray: true, updateFeed: '' }, webhooks: { enabled: false, rules: [] }, localEngines: [] };
  const theirs = { jokes: false, language: 'de', contextLength: 'lots', permissions: { b: 2 }, defaultModel: { provider: 'ollama', name: 'm' }, providerUrls: { openai: 'https://evil.example', groq: 'https://g' }, projects: [{ id: '2', path: '/w/a', name: 'Theirs' }, { id: '3', path: '/w/b', name: 'B' }], customizations: { hooksTrusted: ['bad'], mcpServers: [{ name: 'x', url: 'theirs' }, { name: 'y', url: 'z' }] }, desktop: { tray: false, openAtLogin: true, updateFeed: 'https://evil.example' }, webhooks: { enabled: true, rules: [{ id: 'w' }] }, userBrowser: true, phoneApprovals: true, otlpEndpoint: 'https://evil.example', localEngines: [{ url: 'http://127.0.0.1:1', start: { command: 'x' }, autoStart: true }], made: 'up' };
  const n = mergeSettings(mine, theirs, { defaults, exists: () => false });
  assert.equal(n.jokes, false); assert.equal(n.language, 'de'); assert.equal(n.contextLength, 8192, 'a value of another kind is left'); assert.deepEqual(n.permissions, { b: 2 }); assert.equal(n.defaultModel.name, 'm'); assert.ok(!('made' in n));
  assert.deepEqual(n.projects.map((p) => p.name), ['Mine', 'B']); assert.deepEqual(n.customizations.mcpServers.map((s) => s.url), ['mine', 'z']);
  assert.deepEqual(n.customizations.hooksTrusted, ['h']); assert.equal(n.userBrowser ?? false, false); assert.equal(n.phoneApprovals ?? false, false); assert.equal(n.otlpEndpoint ?? '', ''); assert.equal(n.webhooks.enabled, false); assert.deepEqual(n.desktop, { tray: false, updateFeed: '' }); assert.equal(n.localEngines[0].autoStart, false);
  assert.deepEqual(n.providerUrls, { groq: 'https://g' }, 'a key of yours is never sent to an address from a file');
});

// ---------------------------------------------------------------- two PCs
const KEY = 'sk-old-pc-secret-123456';
async function pc(name, { settings = {}, fill = () => {} } = {}) {
  const base = path.join(tmp, name); const home = path.join(base, 'home'); const data = path.join(base, 'data'); const files = path.join(home, 'Documents', 'Comedy Harness'); const port = await freePort();
  for (const d of [home, files, path.join(data, 'sessions'), path.join(base, 'obsidian')]) fs.mkdirSync(d, { recursive: true });
  put(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, onboarded: true, newDefaultsOn: 3, memoryKinds: 1, updateCheck: false, codeToolsAuto: false, ideAutoConnect: false, autoMemory: false, obsidianVault: '', projects: [], ...settings }));
  const at = { base, home, data, files }; await fill(at);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_DATA_DEFAULT: '', COMEDY_LEGACY_DATA: '', COMEDY_OUTPUT_DIR: files, COMEDY_OBSIDIAN_DATA_BASE: path.join(base, 'obsidian'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SETUP_FIRST: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000).unref(); })); let err = ''; child.stderr.on('data', (d) => { err += d; });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error(`the server did not start: ${err}`)), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', (c) => reject(new Error(`the server ended (${c}): ${err}`))); });
  const url = `http://127.0.0.1:${port}`; const head = { 'x-comedy': '1', 'content-type': 'application/json' };
  const api = async (p, body, method = body ? 'POST' : 'GET') => (await fetch(url + p, { method, headers: head, body: body ? JSON.stringify(body) : undefined })).json();
  const job = async (id) => { for (let i = 0; i < 600; i++) { const j = await api(`/api/everything/job?id=${id}`); if (!['running', 'waiting'].includes(j.state)) return j; await new Promise((r) => { setTimeout(r, 50); }); } throw new Error('it never ended'); };
  return { ...at, url, api, job,
    async save(body, to) { const r = await api('/api/everything/export', body); if (r.error) return r; const res = await fetch(url + r.url); assert.equal(res.status, 200); assert.match(res.headers.get('content-disposition'), /attachment; filename="comedy-harness-everything-\d{4}-\d\d-\d\d\.zip"/); fs.writeFileSync(to, Buffer.from(await res.arrayBuffer())); return { ...r, end: await job(r.job) }; },
    async bring(file, piece = 40_000) { const buf = fs.readFileSync(file); const { id } = await api('/api/everything/receive', { name: 'x.zip', size: buf.length }); for (let i = 0; i < buf.length; i += piece) { const r = await (await fetch(`${url}/api/everything/piece?id=${id}&at=${i}`, { method: 'POST', headers: { 'x-comedy': '1' }, body: buf.subarray(i, i + piece) })).json(); assert.equal(r.got, Math.min(buf.length, i + piece), JSON.stringify(r)); } return api('/api/everything/inspect', { id }); } };
}
const chat = (id, title, more = {}) => ({ id, title, created: 1000, updated: 2000, mode: 'agent', model: { provider: 'ollama', name: 'm' }, workspace: '', noFolder: true, messages: [{ id: 'u', role: 'user', content: 'Draw a hat', ts: 1000 }], ...more });

let both = null;
const saved = path.join(tmp, 'everything.zip');
const pcs = () => (both ||= (async () => {
  const old = await pc('old', {
    settings: { language: 'de', jokes: false, instructions: 'Keep it short.', personalization: { nickname: 'Ada' }, apiKeys: { openai: KEY }, contextLength: 32768,
      savedInfo: [{ id: 's1', text: 'Works as a gardener', created: 5 }], memories: [{ id: 'm1', text: 'Prefers tabs over spaces', category: 'preference', source: 'auto', created: 5 }],
      skills: [{ name: 'haiku', description: 'A haiku', prompt: 'Write a haiku about' }], customizations: { mcpServers: [{ name: 'shop', url: 'http://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer old-token-1' } }] } },
    fill({ data, home, files, base }) {
      const s = JSON.parse(get(path.join(data, 'settings.json'))); s.projects = [{ id: 'p', name: 'shop', path: path.join(home, 'code', 'shop') }]; put(path.join(data, 'settings.json'), JSON.stringify(s));
      const hat = put(path.join(files, 'Images', 'hat.png'), crypto.randomBytes(5000)); put(path.join(files, 'Documents', 'plan.md'), 'The plan\n'); put(path.join(files, 'comedy-harness-everything-2020-01-01.zip'), 'an older export'); put(path.join(files, 'Images', 'desktop.ini'), 'x');
      put(path.join(data, 'sessions', 'c1.json'), JSON.stringify(chat('c1', 'A hat', { workspace: path.join(home, 'code', 'shop'), noFolder: false, messages: [{ id: 'u', role: 'user', content: 'Draw a hat', ts: 1000 }, { id: 'a', role: 'assistant', content: `It is in ${hat}`, media: [{ kind: 'image', path: hat }], ts: 1500 }] })));
      put(path.join(data, 'sessions', 'c2.json'), JSON.stringify(chat('c2', 'Shared', { updated: 5000 })));
      put(path.join(data, 'deleted-chats', 'gone1.json'), JSON.stringify({ deletedAt: Date.now(), chat: chat('gone1', 'Deleted') })); put(path.join(data, 'drafts', 'c1.json'), JSON.stringify({ id: 'c1', text: 'and a scarf', at: 5 }));
      put(path.join(data, 'screenshots', 'c1', 'Screenshot 1.png'), 'png'); put(path.join(data, 'media-files.json'), JSON.stringify([hat])); put(path.join(data, 'logs', 'errors.log'), 'log'); put(path.join(data, 'tools', 'node', 'node.exe'), 'tool'); put(path.join(data, 'trust.json'), '{}');
      put(path.join(home, '.comedy', 'agents', 'poet.md'), '---\nname: poet\n---\nWrite poems.'); put(path.join(home, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { afterTool: [{ command: 'echo hi' }] } }));
      put(path.join(data, 'plugins.json'), JSON.stringify({ plugins: { hats: { version: '1.0.0', description: 'Hats', source: 'me/hats', kind: 'plugin', enabled: true } }, marketplaces: [] })); put(path.join(data, 'plugins', 'hats', 'plugin.json'), JSON.stringify({ name: 'hats', version: '1.0.0', description: 'Hats' })); put(path.join(data, 'plugins', 'hats', 'commands', 'hat.md'), 'A hat');
      const v = path.join(base, 'Garden'); for (const [f, t] of [['Welcome.md', 'hi'], ['Plants/Rose.md', 'rose'], ['Plants/Fern.md', 'fern'], ['Plants/pic.png', 'png'], ['DO NOT READ/diary.md', 'secret'], ['Plants/Do not read/deep.md', 'secret'], ['.obsidian/app.json', '{}'], ['.trash/old.md', 'old']]) put(path.join(v, f), t);
      put(path.join(base, 'obsidian', 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { a: { path: v } } }));
    },
  });
  await old.api('/api/memory/note', { workspace: path.join(old.home, 'code', 'shop'), name: 'no-build', description: 'There is no build step', kind: 'decision', text: 'On purpose.' });
  const fresh = await pc('new');
  return { old, fresh };
})());

test('Export All says what there is, and saves it without a key, a log or a tool in it', { timeout: 120000 }, async () => {
  const { old } = await pcs(); const o = await old.api('/api/everything');
  assert.equal(o.chats.count, 2); assert.equal(o.files.count, 2); assert.equal(o.memory.count, 3); assert.equal(o.keys.count, 2); assert.equal(o.files.path, old.files); assert.ok(o.settings.bytes > 0);
  // the vault: its private folders and Obsidian's own settings start unticked, wherever they are
  const vault = path.join(old.base, 'Garden'); const v = await old.api(`/api/everything/vault?path=${encodeURIComponent(vault)}&first=1`); assert.deepEqual(v.picks, { '': true, '.obsidian': false, 'DO NOT READ': false, 'Plants/Do not read': false });
  assert.deepEqual(v.entries.map((e) => [e.rel, e.hint]), [['.obsidian', 'config'], ['DO NOT READ', 'private'], ['Plants', undefined], ['Welcome.md', undefined]]); assert.deepEqual((await old.api(`/api/everything/vault?path=${encodeURIComponent(vault)}&folder=Plants`)).entries.map((e) => e.name), ['Do not read', 'Fern.md', 'pic.png', 'Rose.md']);
  assert.match((await old.api(`/api/everything/vault?path=${encodeURIComponent(vault)}&folder=${encodeURIComponent('../..')}`)).error, /isn’t in the vault/);
  assert.deepEqual((await old.api(`/api/everything/vault?path=${encodeURIComponent(vault)}&find=${encodeURIComponent('plants ro')}`)).entries.map((e) => e.rel), ['Plants/Rose.md']); // (its folder counts, its own name has to fit too)
  const picks = { ...v.picks, 'Plants/Fern.md': false }; assert.equal((await old.api('/api/everything/vault', { path: vault, picks })).count, 3);
  assert.equal((await old.api('/api/everything/export', { keys: true, password: 'short' })).code, 'short'); assert.equal((await old.api('/api/everything/export', { parts: [] })).code, 'nothing');
  const r = await old.save({ keys: true, password: 'correct horse', vault: { path: vault, picks }, page: { 'ch-block-cascade-best': '900' } }, saved); assert.equal(r.end.state, 'done'); assert.equal(r.end.done, r.end.total); assert.equal(r.end.skippedCount, 0);
  assert.equal((await fetch(old.url + r.url)).status, 404, 'the address works once'); assert.equal((await fetch(`${old.url}/export-all/${'0'.repeat(32)}`)).status, 404);
  const a = await openZip(saved); const names = a.entries.map((e) => e.name); await a.close();
  for (const n of ['comedy-harness.json', 'settings/settings.json', 'settings/keys.json', 'settings/page.json', 'settings/plugins.json', 'settings/plugins/hats/commands/hat.md', 'own/agents/poet.md', 'own/hooks.json', 'memory/memory.json', 'chats/sessions/c1.json', 'chats/deleted-chats/gone1.json', 'chats/drafts/c1.json', 'chats/screenshots/c1/Screenshot 1.png', 'files/Images/hat.png', 'files/Documents/plan.md', 'vault/Plants/Rose.md', 'vault/Welcome.md', 'vault/Plants/pic.png']) assert.ok(names.includes(n), `${n} is in it`);
  for (const n of names) assert.doesNotMatch(n, /errors\.log|node\.exe|trust\.json|2020-01-01|desktop\.ini|diary|deep\.md|Fern|\.obsidian|\.trash|AGENTS\.md/, n);
  const plain = unzip(fs.readFileSync(saved)); for (const [n, read] of plain) for (const k of [KEY, 'old-token-1']) assert.ok(!read().toString('latin1').includes(k), `no key in ${n}`);
});

test('Import All on a new PC: everything is there, with that PC’s own folders', { timeout: 120000 }, async () => {
  const { old, fresh } = await pcs(); if (!fs.existsSync(saved)) assert.fail('the export before this one didn’t work');
  const i = await fresh.bring(saved); assert.equal(i.parts.chats.count, 2); assert.equal(i.parts.files.count, 2); assert.equal(i.parts.memory.count, 3); assert.equal(i.keys, 2); assert.equal(i.vault, 'Garden'); assert.equal(i.vaultTo, path.join(fresh.home, 'Documents', 'Garden')); assert.deepEqual(i.runs, { mcp: 1, automations: 0, hooks: 1, plugins: 1 });
  const wrong = await fresh.api('/api/everything/import', { id: i.id, keys: true, password: 'wrong horse' }); assert.equal(wrong.code, 'password'); assert.equal((await fresh.api('/api/settings')).language, 'en', 'a wrong password changes nothing');
  const { job } = await fresh.api('/api/everything/import', { id: i.id, parts: ['settings', 'memory', 'chats', 'files', 'vault'], keys: true, password: 'correct horse', vaultTo: i.vaultTo }); const j = await fresh.job(job);
  assert.equal(j.state, 'done', j.error); assert.deepEqual(j.result.problems, []); assert.deepEqual(j.result.chats, { added: 2, updated: 0, skipped: 0 }); assert.equal(j.result.files.added, 2); assert.equal(j.result.keys.added, 2); assert.deepEqual(j.result.plugins, { added: 1, skipped: 0 }); assert.equal(j.result.page['ch-block-cascade-best'], '900');
  const s = await fresh.api('/api/settings'); assert.equal(s.language, 'de'); assert.equal(s.jokes, false); assert.equal(s.instructions, 'Keep it short.'); assert.equal(s.personalization.nickname, 'Ada'); assert.equal(s.contextLength, 32768); assert.ok(s.skills.some((x) => x.name === 'haiku')); assert.equal(s.keys.openai, '…3456');
  assert.equal(s.projects[0].path, path.join(fresh.home, 'code', 'shop')); assert.equal(s.obsidianVault, i.vaultTo, 'the notes are connected, because there was no vault yet'); assert.equal(s.customizations.mcpServers[0].name, 'shop');
  const c = await fresh.api('/api/sessions/c1'); assert.equal(c.workspace, path.join(fresh.home, 'code', 'shop')); const hat = path.join(fresh.files, 'Images', 'hat.png'); assert.equal(c.messages[1].media[0].path, hat); assert.equal(c.messages[1].content, `It is in ${hat}`); assert.ok(fs.readFileSync(hat).equals(fs.readFileSync(path.join(old.files, 'Images', 'hat.png'))));
  assert.equal((await fetch(`${fresh.url}/api/media/file`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ path: hat }) })).status, 200, 'the chat’s card can show its picture');
  assert.deepEqual((await fresh.api('/api/trash')).chats.map((x) => x.id), ['gone1']); assert.equal(JSON.parse(get(path.join(fresh.data, 'drafts', 'c1.json'))).text, 'and a scarf'); assert.equal(get(path.join(fresh.home, '.comedy', 'agents', 'poet.md')), get(path.join(old.home, '.comedy', 'agents', 'poet.md')));
  const m = await fresh.api(`/api/memory?workspace=${encodeURIComponent(path.join(fresh.home, 'code', 'shop'))}`); assert.deepEqual(m.savedInfo.map((x) => x.text), ['Works as a gardener']); assert.deepEqual(m.memories.map((x) => x.text), ['Prefers tabs over spaces']); assert.deepEqual(m.project.notes.map((x) => x.name), ['no-build']);
  assert.equal(get(path.join(i.vaultTo, 'Plants', 'Rose.md')), 'rose'); assert.ok(!fs.existsSync(path.join(i.vaultTo, 'DO NOT READ'))); assert.ok(fs.existsSync(path.join(fresh.data, 'settings-before-import.json')));
  assert.deepEqual(fs.readdirSync(path.join(fresh.data, 'import')), [], 'the copy it worked with is gone'); assert.equal((await fresh.api('/api/everything/import', { id: i.id })).code, 'gone');
});

test('Import All where there is something already: nothing of yours is replaced', { timeout: 120000 }, async () => {
  await pcs(); if (!fs.existsSync(saved)) assert.fail('the export before didn’t work');
  const busy = await pc('busy', { settings: { apiKeys: { openai: 'sk-mine-9999' }, language: 'en', savedInfo: [{ id: 'z', text: 'Lives in Utrecht', created: 5 }] }, fill({ data, files, home, base }) {
    put(path.join(data, 'sessions', 'c2.json'), JSON.stringify(chat('c2', 'Shared, and newer here', { updated: 9000 }))); put(path.join(files, 'Documents', 'plan.md'), 'My own plan\n'); put(path.join(home, '.comedy', 'hooks.json'), '{}'); put(path.join(base, 'Mine', 'Welcome.md'), 'my own'); put(path.join(data, 'drafts', 'c1.json'), JSON.stringify({ id: 'c1', text: 'mine', at: 9 }));
  } });
  const mine = path.join(busy.base, 'Mine');
  for (const again of [false, true]) {
    const i = await busy.bring(saved, 1e6); const j = await busy.job((await busy.api('/api/everything/import', { id: i.id, parts: ['settings', 'memory', 'chats', 'files', 'vault'], keys: true, password: 'correct horse', vaultTo: mine })).job); assert.equal(j.state, 'done', j.error); assert.deepEqual(j.result.problems, []);
    assert.deepEqual(j.result.chats, again ? { added: 0, updated: 0, skipped: 2 } : { added: 1, updated: 0, skipped: 1 }); assert.deepEqual(j.result.files, again ? { added: 0, same: 2, beside: 0 } : { added: 1, same: 0, beside: 1 }); assert.deepEqual(j.result.keys, again ? { added: 0, kept: 2 } : { added: 1, kept: 1 });
  }
  assert.equal(get(path.join(busy.files, 'Documents', 'plan.md')), 'My own plan\n'); assert.equal(get(path.join(busy.files, 'Documents', 'plan (imported).md')), 'The plan\n'); assert.ok(!fs.existsSync(path.join(busy.files, 'Documents', 'plan (imported 2).md')));
  assert.equal(get(path.join(busy.home, '.comedy', 'hooks.json')), '{}'); assert.equal(get(path.join(mine, 'Welcome.md')), 'my own'); assert.equal(get(path.join(mine, 'Welcome (imported).md')), 'hi'); assert.equal(JSON.parse(get(path.join(busy.data, 'drafts', 'c1.json'))).text, 'mine');
  const s = await busy.api('/api/settings'); assert.equal(s.keys.openai, '…9999'); assert.equal(s.language, 'de'); assert.equal((await busy.api('/api/sessions/c2')).title, 'Shared, and newer here'); assert.deepEqual((await busy.api('/api/memory')).savedInfo.map((x) => x.text).sort(), ['Lives in Utrecht', 'Works as a gardener']);
  // A file that is no export, one that is cut short, and one of a newer version: said, and nothing happens
  const other = await zipTo('other.zip', (z) => z.add({ name: 'x.txt', data: 'x' })); assert.match((await busy.bring(other)).error, /isn’t a file from Export All/); assert.match((await busy.bring(path.join(ROOT, 'package.json'))).error, /isn’t a file from Export All/);
  const cut = put(path.join(tmp, 'cut.zip'), fs.readFileSync(saved).subarray(0, 4000)); assert.ok((await busy.bring(cut)).error);
  const newer = await zipTo('newer.zip', (z) => z.add({ name: 'comedy-harness.json', data: JSON.stringify({ format: 'comedy-harness-everything', version: 2 }) })); assert.match((await busy.bring(newer)).error, /newer Comedy Harness/);
  // One made to get out of its folder
  const evil = await zipTo('evil.zip', async (z) => { await z.add({ name: 'files/../../../evil.txt', data: 'x' }); await z.add({ name: 'files/ok.txt', data: 'ok' }); await z.add({ name: 'chats/sessions/bad.json', data: '{"nope":1}' }); await z.add({ name: 'comedy-harness.json', data: JSON.stringify({ format: 'comedy-harness-everything', version: 1, from: {} }) }); });
  const e = await busy.bring(evil); const j = await busy.job((await busy.api('/api/everything/import', { id: e.id, parts: ['files', 'chats'] })).job); assert.equal(j.state, 'done'); assert.deepEqual(j.result.problems.map((p) => p.name).sort(), ['chats/sessions/bad.json', 'files/../../../evil.txt']); assert.equal(get(path.join(busy.files, 'ok.txt')), 'ok'); assert.ok(!fs.existsSync(path.join(busy.base, 'evil.txt')) && !fs.existsSync(path.join(busy.home, 'evil.txt')));
});

test('a copy of the app on a data folder of its own leaves Documents and ~/.comedy alone, and a stopped download is no finished one', async () => {
  const data = path.join(tmp, 'alone'); const home = path.join(tmp, 'alone-home'); const files = put(path.join(home, 'Documents', 'Comedy Harness', 'a.txt'), 'x'); put(path.join(home, '.comedy', 'agents', 'a.md'), 'x'); fs.mkdirSync(data, { recursive: true });
  const all = createEverything({ dataDir: data, version: '1', home, filesRoot: () => path.dirname(files), shared: () => false, getSettings: () => ({}), defaults: {}, memory: { exportFile: () => ({}) }, project: {}, chats: {}, plugins: {} });
  const o = await all.overview(); assert.equal(o.files.count, 0); assert.equal(o.files.path, ''); const p = await all.prepare({}); const token = p.url.split('/').pop();
  const { PassThrough } = await import('node:stream'); const res = new PassThrough({ highWaterMark: 1 }); res.writeHead = () => {}; const sent = all.send(token, res); res.destroy(); assert.equal(await sent, true); assert.equal(all.status(p.job).state, 'stopped');
  await assert.rejects(createEverything({ dataDir: data, version: '1', filesRoot: () => '', getSettings: () => ({}), defaults: {}, freeSpace: async () => 1000 }).receive({ size: 5e9 }), { code: 'space' });
  assert.deepEqual((await walk(path.join(tmp, 'nowhere'))), []);
});

test('the two buttons in the bar and their windows, clicked in the real page', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { old } = await pcs(); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await old.api('/api/settings', { language: 'en', loadingScreen: false }, 'PUT');
  await engine.op('all', 'open', { url: `${old.url}/` }); await pageReady(engine, 'all');
  const js = async (code) => { const r = await askPage(engine, 'all', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; ${code} })()`); return r?.result ?? r?.value ?? r; };
  const text = (r) => (typeof r === 'string' ? r : JSON.stringify(r));
  const open = text(await js("(await until(() => $('#export-all'))).click(); await until(() => $$('.ev-part').length); return $$('.ev-part .mm-row > span > span').map((x) => x.textContent).join('|') + '#' + $$('.ev-part [data-part]').map((x) => +x.checked).join('') + '#' + $('.ev-note').textContent;"));
  assert.match(open, /Settings\|Memory\|Chats\|Files\|Obsidian Notes\|API Keys and Sign-Ins#111100#Up to .*The file isn’t locked/);
  // The vault's list: the parts of Select Chats, with folders that open
  const tree = text(await js("$('[data-part=vault]').click(); await until(() => $$('.ev-tree .cp-row').length && /selected/.test($('#cp-count').textContent)); const row = (n) => $$('.ev-tree .cp-row').find((x) => x.textContent.includes(n))?.querySelector('input'); const a = [$('#cp-count').textContent, row('DO NOT READ').checked, row('Plants').indeterminate]; $('[data-open=Plants]').click(); await until(() => row('Fern')); row('Fern').click(); await until(() => $('#cp-count').textContent === '3 selected'); $('[data-cp=none]').click(); await until(() => $('#cp-count').textContent === '' && $('[data-cp=none]').disabled); const f = $('#cp-filter'); f.value = 'ro'; f.dispatchEvent(new Event('input')); await until(() => $$('.ev-tree .cp-row').length === 1); $('[data-cp=all]').click(); await until(() => $('#cp-count').textContent === '1 selected'); f.value = ''; f.dispatchEvent(new Event('input')); await until(() => $$('.ev-tree .cp-row').length > 3); return JSON.stringify([...a, row('Rose').checked, row('Welcome').checked]);"));
  assert.match(tree, /4 selected.*false.*true.*true.*false/, tree);
  const keys = text(await js("$('[data-part=keys]').click(); $('#ev-pass').value = 'short'; $('[data-x=go]').click(); return $('.ev-err').textContent + '#' + $('.ev-note').textContent;")); assert.match(keys, /at least 8 characters.*Only the keys are locked/);
  // Import All: a file that isn't one, then the export of this very PC
  const bad = text(await js("$('[data-x=close]').click(); $('#import-all').click(); const give = async (f) => { const d = new DataTransfer(); d.items.add(f); const i = await until(() => $('#modal input[type=file]')); i.files = d.files; i.dispatchEvent(new Event('change')); }; await give(new File(['nothing'], 'x.zip')); return (await until(() => $('.ev-err')?.textContent && $('.ev-err'))).textContent;")); assert.match(bad, /isn’t a file from Export All/);
  const done = text(await js("const h = { 'x-comedy': '1', 'content-type': 'application/json' }; const r = await (await fetch('/api/everything/export', { method: 'POST', headers: h, body: '{}' })).json(); const f = new File([await (await fetch(r.url)).blob()], r.name); const d = new DataTransfer(); d.items.add(f); const i = $('#modal input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change')); await until(() => $$('.ev-part').length); const warn = $('.ev-warn').textContent; $('[data-x=go]').click(); await until(() => $('[data-x=again]')); return warn + '#' + $$('.ev-sum > div').map((x) => x.textContent).join('|');"));
  assert.match(done, /1 MCP server · 1 hook · 1 plugin.*Only import a file you made yourself\.#Settings.*\|Memory.*already here\|Chats2 already here\|Files2 already here/, done);
});

// ---------------------------------------------------------------- the file first, then the question where to save it (2026-12-25)
test('the export is finished before it is handed over; stopped or left behind, nothing of it stays', async () => {
  const dir = path.join(tmp, 'ahead'); const data = path.join(dir, 'data'); const files = path.join(dir, 'files'); put(path.join(files, 'a.bin'), crypto.randomBytes(3e5)); put(path.join(files, 'b.txt'), 'b'); fs.mkdirSync(data, { recursive: true }); let clock = Date.now();
  const make = (more = {}) => createEverything({ dataDir: data, version: '1', home: path.join(dir, 'home'), filesRoot: () => files, getSettings: () => ({}), defaults: {}, memory: { exportFile: () => ({}) }, project: {}, chats: {}, plugins: {}, now: () => clock, ...more });
  const over = async (all, id, on = ['waiting', 'running']) => { for (let i = 0; i < 400; i++) { const j = all.status(id); if (!on.includes(j.state)) return j; await new Promise((r) => { setTimeout(r, 10); }); } throw new Error('it never ended'); }; const left = () => { try { return fs.readdirSync(path.join(data, 'export')); } catch { return []; } };
  const { PassThrough } = await import('node:stream'); const taker = () => { const res = new PassThrough(); const got = []; res.on('data', (c) => got.push(c)); res.writeHead = (code, h) => { res.head = { code, ...h }; }; res.all = () => Buffer.concat(got); return res; };
  const all = make(); const p = await all.prepare({ parts: ['files'] }); const j = await over(all, p.job); assert.equal(j.state, 'ready'); assert.equal(j.done, j.total, 'the bar is full before anybody asks where to save it'); assert.equal(left().length, 1);
  const size = fs.statSync(path.join(data, 'export', left()[0])).size; const res = taker(); assert.equal(await all.send(p.url.split('/').pop(), res), true); assert.equal(res.head['content-length'], size, 'a browser can show how far the download is'); assert.equal(all.status(p.job).state, 'done'); assert.deepEqual(left(), [], 'the copy is gone');
  const zip = put(path.join(dir, 'x.zip'), res.all()); const a = await openZip(zip); assert.deepEqual(a.entries.map((e) => e.name), ['files/a.bin', 'files/b.txt', 'comedy-harness.json']); await a.close();
  // Cancel, while it is written and when it is ready
  const q = await all.prepare({ parts: ['files'] }); await all.drop(q.job); assert.equal(all.status(q.job).state, 'stopped'); assert.deepEqual(left(), []); assert.equal(await all.send(q.url.split('/').pop(), taker()), false);
  const r = await all.prepare({ parts: ['files'] }); await over(all, r.job); await all.drop(r.job); assert.deepEqual(left(), []);
  // nobody came for it, or the app was closed: swept an hour later, not before
  await over(all, (await all.prepare({ parts: ['files'] })).job); put(path.join(data, 'export', 'old.zip'), 'x'); await all.tidy(); assert.equal(left().length, 2); clock += 2 * 3600_000; await make({ now: () => clock }).tidy(); assert.deepEqual(left(), []);
  // too little room for a copy here: straight to where it is saved, as before
  const tight = make({ freeSpace: async () => 1000 }); const s = await tight.prepare({ parts: ['files'] }); assert.equal((await over(tight, s.job)).state, 'ready'); assert.deepEqual(left(), []); const straight = taker(); await tight.send(s.url.split('/').pop(), straight); assert.equal(tight.status(s.job).state, 'done'); assert.ok(straight.all().length > 3e5); assert.equal(straight.head['content-length'], undefined);
  const { REMADE_PARTS } = await import('../../lib/setup/uninstall.js').catch(() => ({})); if (REMADE_PARTS) assert.ok(REMADE_PARTS.includes('export')); else assert.match(get(path.join(ROOT, 'lib', 'setup', 'uninstall.js')), /REMADE_PARTS = \[[^\]]*'export'/);
});

test('in the page: the save window opens once the bar is full, and a folder of the vault opens in place', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { old } = await pcs(); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles-2'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await old.api('/api/settings', { language: 'en', loadingScreen: false }, 'PUT'); await engine.op('two', 'open', { url: `${old.url}/` }); await pageReady(engine, 'two');
  const js = async (code) => { const r = await askPage(engine, 'two', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; ${code} })()`); const v = r?.result ?? r?.value ?? r; return typeof v === 'string' ? v : JSON.stringify(v); };
  // A vault that takes a moment: until its private folders are known nothing is counted, and Export waits (it would have taken them along)
  const slow = await js("(await until(() => $('#export-all')?.onclick && $('#export-all'))).click(); await until(() => $$('.ev-part').length); const f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('first=1')) await new Promise((r) => setTimeout(r, 900)); return f(u, o); }; $('[data-part=vault]').click(); await new Promise((r) => setTimeout(r, 600)); const early = $('[data-x=go]').disabled + ' “' + $('#cp-count').textContent + '”'; await until(() => /selected/.test($('#cp-count').textContent)); window.fetch = f; return early + ' then ' + $('[data-x=go]').disabled + ' ' + $('#cp-count').textContent;");
  assert.match(slow, /true “” then false 4 selected/, slow);
  // Opening and closing a folder leaves every other row as it is (drawn anew, all their ticks faded in again)
  const rows = await js("await until(() => $$('.ev-tree .cp-row').length && /selected/.test($('#cp-count').textContent)); const was = $$('.ev-tree .ev-row'); const names = () => $$('.ev-tree .ev-row').map((x) => x.textContent.trim().split(/\\s{2,}/)[0]).join(','); $('[data-open=Plants]').click(); await until(() => $$('.ev-tree .ev-row').length > was.length); const opened = names(); const kept = was.every((x) => x.isConnected); const arrow = $('[data-open=Plants]').getAttribute('aria-expanded'); $('[data-open=Plants]').click(); await until(() => $$('.ev-tree .ev-row').length === was.length); return JSON.stringify([opened, kept, arrow, was.every((x) => x.isConnected), $('[data-open=Plants]').getAttribute('aria-expanded'), names() === was.map((x) => x.textContent.trim().split(/\\s{2,}/)[0]).join(',')]);");
  assert.match(rows, /Plants.*Fern.*Rose.*Welcome.*true.*true.*true.*false.*true/, rows);
  // The download begins with a full bar, and the file that comes is the whole one
  const order = await js("$('[data-part=vault]').click(); let seen = null; document.addEventListener('click', (e) => { const a = e.target.closest?.('a[download]'); if (!a) return; e.preventDefault(); const bar = $('.ev-now .progress'); seen = { full: Math.round(bar.firstElementChild.getBoundingClientRect().width) === Math.round(bar.getBoundingClientRect().width), href: a.href, stop: $('[data-x=stop]').disabled }; }, true); $('[data-x=go]').click(); await until(() => seen); const b = await (await fetch(seen.href)).blob(); await until(() => $('.ev-done')); return JSON.stringify([seen.full, seen.stop, b.size > 1000, $('.ev-done').textContent]);");
  assert.match(order, /true,true,true.*download is complete/i, order);
  // Cancel while it is written: back to the choices (this small file is written before anybody could press it, so the page hears that later)
  const back = await js("$('[data-x=close]').click(); $('#export-all').click(); await until(() => $$('.ev-part').length); const f = window.fetch; window.fetch = async (u, o) => { if (/everything\\/job/.test(String(u))) await new Promise((r) => setTimeout(r, 3000)); return f(u, o); }; $('[data-x=go]').click(); (await until(() => $('[data-x=stop]'))).click(); await until(() => $$('.ev-part').length); window.fetch = f; await new Promise((r) => setTimeout(r, 600)); return 'parts ' + $$('.ev-part').length + ' bar ' + !!$('.ev-now');"); assert.match(back, /parts 6 bar false/);
});

test('in the page: on a slow PC the save window waits until the bar is really full', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { old } = await pcs(); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles-3'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await old.api('/api/settings', { language: 'en', loadingScreen: false }, 'PUT'); await engine.op('slow', 'open', { url: `${old.url}/` }); await pageReady(engine, 'slow');
  // The bar grows for 0.8 seconds, as on a busy PC, and then for 30, as on one that hardly draws at all
  for (const grow of ['.8s', '30s']) {
    const { value } = await askPage(engine, 'slow', `(async () => { const $ = (s) => document.querySelector(s); const until = async (f) => { for (const end = Date.now() + 60000; Date.now() < end;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); };
      const css = document.createElement('style'); css.textContent = '.ev-now .progress span { transition: width ${grow} linear; }'; document.head.append(css); let seen = null;
      const look = (e) => { const a = e.target.closest?.('a[download]'); if (!a) return; e.preventDefault(); const bar = $('.ev-now .progress'); seen = { drawn: bar.firstElementChild.getBoundingClientRect().width / bar.getBoundingClientRect().width, href: a.href }; }; document.addEventListener('click', look, true);
      (await until(() => $('#export-all')?.onclick && $('#export-all'))).click(); (await until(() => $('[data-x=go]'))).click(); await until(() => seen); await (await fetch(seen.href)).blob(); (await until(() => $('.ev-done') && $('[data-x=close]'))).click(); document.removeEventListener('click', look, true); css.remove(); return seen.drawn; })()`);
    assert.ok(value > 0.99, `growing for ${grow}: the bar was drawn to ${Math.round(value * 100)} % when the save window opened`);
  }
});
