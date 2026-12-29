// Memories and keys that got lost (2026-12-28). The clean-up threw away "Uses VS Code for JavaScript" because of "Uses PyCharm for
// Python", and so did every message for the Memory Summary; an import pushed out the oldest memories; a clean-up with a model wrote
// over what was saved while it read; one long sign-in token left every key on a Mac in plain text. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { consolidateMemories, createMemoryConsolidator, detectContradiction, importMemoryFile } from '../../lib/memorystore.js';
import { createMemories } from '../../lib/memories.js';
import { clearSecretCache, seal, unseal } from '../../lib/secrets.js';
import { createProviderOAuth } from '../../lib/provideroauth.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-stays-'))); after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const day = 864e5; const at = Date.UTC(2026, 11, 28); const m = (id, text, ago = 1, more = {}) => ({ id, text, category: 'fact', source: 'you', created: at - ago * day, ...more });

test('two memories about different things both stay, and what really changed is replaced', async () => {
  for (const [a, b] of [['Uses VS Code for JavaScript', 'Uses PyCharm for Python'], ['Uses Windows 11 on the laptop', 'Runs Ubuntu on the home server'], ['Uses npm at work', 'Uses pnpm for the private website'], ['Lives in Berlin', 'Sister lives in Hamburg'], ['Prefers short answers', 'Wants detailed explanations for math homework'], ['Uses Node 20 at work', 'Uses Node 24 at home'], ['Uses tabs in Go', 'Uses 2 spaces in JavaScript'], ['Plays guitar on Sundays', 'Plays guitar without a pick'], ['Works on Linux drivers', 'Uses Windows 11']]) {
    assert.equal(detectContradiction({ text: a }, { text: b }), null, `${a} | ${b}`); const r = await consolidateMemories([m('a', a, 5), m('b', b)], { now: at }); assert.deepEqual(r.memories.map((x) => x.text).sort(), [a, b].sort());
  }
  for (const [a, b] of [['Uses Windows 10', 'Uses Windows 11'], ['Prefers npm', 'Prefers pnpm'], ['Lives in Berlin', 'Lives in Munich'], ['Name is Alice', 'Name is Bob'], ['Uses Windows 10 at work', 'Upgraded to Windows 11 at work'], ['Uses VS Code for Python', 'Uses PyCharm for Python'], ['Prefers tabs', 'Never use tabs'], ['Likes emojis', 'Prefers answers without emojis']]) assert.ok(detectContradiction({ text: a }, { text: b }), `${a} | ${b}`);
});

test('what is saved, changed or deleted while a model tidies up stays that way', async () => {
  const s = { memories: [m('a', 'Name is Sam', 5), m('b', 'Uses Windows 10', 4), m('c', 'Uses Windows 11', 3), m('d', 'Has a dog called Rex', 2), m('e', 'Plays chess')] };
  const c = createMemoryConsolidator({ getSettings: () => s, saveSettings: async () => {}, nowFn: () => at, complete: async () => {
    s.memories = [...s.memories.filter((x) => x.id !== 'e').map((x) => (x.id === 'd' ? { ...x, text: 'Has a cat called Rex' } : x)), m('n', 'Learns Spanish', 0)]; return '{"merge":[],"drop":[]}';
  } });
  await c.run({ apply: true, useModel: true }); assert.deepEqual(s.memories.map((x) => x.text).sort(), ['Has a cat called Rex', 'Learns Spanish', 'Name is Sam', 'Uses Windows 11']);
});

test('an import never pushes out what is there', async () => {
  const words = 'apple bridge candle desert engine forest guitar harbor island jungle kettle ladder magnet needle orange pencil quartz rocket saddle tunnel'.split(' '); const list = (n, tag) => Array.from({ length: n }, (_, i) => m(`${tag}${i}`, `${tag} ${words[i % 20]} ${words[Math.floor(i / 20)]}${i} thing${tag}${i}`));
  const s = { memories: list(190, 'mine') }; const { importMemoriesText } = createMemories({ getSettings: () => s, saveSettings: async () => {}, newId: () => Math.random().toString(36) }); const t = await importMemoriesText(JSON.stringify({ memories: list(30, 'theirs') }));
  assert.equal(s.memories.length, 200); assert.equal(s.memories.filter((x) => x.id.startsWith('mine')).length, 190); assert.deepEqual([t.added, t.skipped], [10, 20]);
  const r = importMemoryFile(JSON.stringify({ memories: list(30, 'theirs') }), list(200, 'mine')); assert.equal(r.memories.filter((x) => x.id.startsWith('mine')).length, 200); assert.equal(r.added, 0);
});

test('a long sign-in token goes into the key store of macOS and Linux', async () => {
  // Both stand-ins refuse what the real ones do: a line of more than 4096 letters, a secret of more than 8192.
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin); const store = path.join(tmp, 'store.json'); const put = (name, js) => { const f = path.join(bin, `${name}.mjs`); fs.writeFileSync(f, `import fs from 'node:fs'; const F = ${JSON.stringify(store)}; const db = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8')); } catch { return {}; } }; const a = process.argv.slice(2); const input = async () => { let s = ''; for await (const d of process.stdin) s += d; return s; }; ${js}`); if (process.platform === 'win32') fs.writeFileSync(path.join(bin, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "${f}" %*\r\n`); else fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${f}" "$@"\n`, { mode: 0o755 }); };
  put('security', `if (a[0] === '-i') { const line = (await input()).trimEnd(); if (line.length >= 4096) { console.error('unterminated'); process.exit(1); } const m = /-a (\\S+) -w (\\S+)/.exec(line); fs.writeFileSync(F, JSON.stringify({ ...db(), [m[1]]: m[2] })); } else { const v = db()[a[a.indexOf('-a') + 1]]; if (!v) process.exit(44); console.log(v); }`);
  put('secret-tool', `if (a[0] === 'store') { const v = await input(); if (v.length >= 8192) { console.error('secret is too long'); process.exit(1); } fs.writeFileSync(F, JSON.stringify({ ...db(), [a.at(-1)]: v })); } else { const v = db()[a.at(-1)]; if (!v) process.exit(1); process.stdout.write(v); }`);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, Path: undefined, COMEDY_PLAIN_KEYS: '' }; const token = `ü${'Ab9.'.repeat(2500)}end`;
  for (const platform of ['darwin', 'linux']) {
    clearSecretCache(); const sealed = await seal(['sk-short', token], { platform, env }); assert.ok(sealed.every((x) => !x.includes('sk-') && !x.includes('Ab9')), `${platform}: nothing in plain text`); clearSecretCache(); assert.deepEqual(await unseal(sealed, { platform, env }), ['sk-short', token], platform);
    clearSecretCache(); const all = JSON.parse(fs.readFileSync(store, 'utf8')); delete all[Object.keys(all).find((k) => /\.2$/.test(k))]; fs.writeFileSync(store, JSON.stringify(all)); assert.deepEqual(await unseal(sealed, { platform, env }), ['sk-short', null], 'half a token is none'); fs.rmSync(store);
  }
  clearSecretCache();
});

test('a sign-in with a code works with Google, too, which calls the address verification_url', async () => {
  const o = createProviderOAuth({ tokenStore: { get: () => null, set() {}, delete() {} }, configStore: { get: () => ({ clientId: 'x', tokenEndpoint: 'https://a.test/token', deviceAuthorizationEndpoint: 'https://a.test/device', flow: 'device' }) }, fetchImpl: async () => new Response(JSON.stringify({ device_code: 'd', user_code: 'AB-CD', verification_url: 'https://a.test/go', expires_in: 1800, interval: 5 })) });
  assert.equal((await o.start('google')).verification_uri, 'https://a.test/go');
});
