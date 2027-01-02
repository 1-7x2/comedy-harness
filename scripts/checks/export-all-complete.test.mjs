// Export All and Import All stay complete: every setting, every file in the data folder and everything the page keeps is taken
// along, or stands here with the reason why not. A new one fails this check until somebody decides. After the user asked on
// 2026-12-27 whether the two are out of date: the functions code mode keeps, the chess board's sound and settings written by hand
// into settings.json were missing, and a marketplace came without its list. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-complete-')));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
Object.assign(process.env, { COMEDY_DATA: path.join(tmp, 'data'), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_NO_LISTEN: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off' });
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'); const filesOf = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (/^(vendor|i18n)$/.test(e.name) ? [] : filesOf(`${dir}/${e.name}`)) : /\.js$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const { mergeSettings, splitSettings, createEverything } = await import('../../lib/everything.js'); const { codeHome, listCodeSkills, saveCodeSkill, storeGet, storeSet } = await import('../../lib/codemode.js');

test('every setting arrives, or stands here with the reason why not', async () => {
  const srv = await import('../../server.js'); await srv.ready; const defaults = await srv.callApi('GET', '/api/settings/defaults'); assert.ok(Object.keys(defaults).length > 90);
  const LEFT_OUT = {
    'the part Memory brings it': ['savedInfo', 'memories'], 'comes with the keys, when you ask for them': ['providerOAuth', 'oauthTokens'],
    'about this PC, its programs and who may reach it': ['userBrowser', 'osSandbox', 'otlpEndpoint', 'phoneApprovals', 'phoneModels', 'phonePort', 'pcLink', 'persistentTerminals', 'ideAutoConnect'],
  };
  const out = new Set(Object.values(LEFT_OUT).flat()); const item = { id: 'x', name: 'x', url: 'http://127.0.0.1:9', path: path.join(tmp, 'x'), host: 'x.test', provider: 'x', text: 'x' };
  const OWN = { providerUrls: { x: 'http://127.0.0.1:9/v1' }, desktop: { ...defaults.desktop, tray: !defaults.desktop?.tray }, webhooks: { rules: [item] }, customizations: { ...defaults.customizations, disabledSkills: ['x'] }, defaultEnvironmentId: 'x', environments: [item] };
  const missing = []; const needless = [];
  for (const [k, d] of Object.entries(defaults)) {
    const other = k in OWN ? OWN[k] : typeof d === 'boolean' ? !d : typeof d === 'number' ? d + 1 : typeof d === 'string' ? `${d}x` : Array.isArray(d) ? [item] : { ...d, x: { a: 1 } };
    const { settings } = splitSettings({ ...defaults, ...(k === 'defaultEnvironmentId' ? { environments: [item] } : {}), [k]: other }); const got = mergeSettings(structuredClone(defaults), settings, { defaults, exists: () => true });
    const came = JSON.stringify(got[k]) !== JSON.stringify(d); if (!came && !out.has(k)) missing.push(k); if (came && out.has(k)) needless.push(k);
  }
  assert.deepEqual(missing, [], 'changed on one PC, not there on the other'); assert.deepEqual(needless, [], 'they arrive: take them off the list');
  const hand = mergeSettings(structuredClone(defaults), { workspaceSnapshots: false, rulesExcludes: ['old/**'], claudeMdExcludes: 'no list' }, { defaults }); assert.equal(hand.workspaceSnapshots, false, 'written by hand into settings.json (docs/en/agents.md)'); assert.deepEqual(hand.rulesExcludes, ['old/**']); assert.ok(!('claudeMdExcludes' in hand));
});

test('every file and folder in the data folder is taken along, or stands here with the reason why not', () => {
  const TAKEN = ['settings.json', 'plugins.json', 'plugins', 'codemode', 'own-tools', 'memory', 'project-memory', 'sessions', 'deleted-chats', 'drafts', 'tasks', 'screenshots', 'sounds', 'media-files.json'];
  const LEFT_OUT = {
    'downloaded or made again by itself': ['tools', 'lsp', 'bin', 'coderun', 'support', 'browser-extension', 'browser-bridge', 'browser-bridge.json', 'rea-catalog.json', 'mcp-catalog.json', 'models-catalog.json', 'acp-models.json', 'web-images', 'recall-vectors.json', 'chat-index.sqlite', 'chat-index.json', 'engines.json', 'version.json', 'marketplaces', 'workfolders.json'],
    'a phone’s photos, which go along in their chats (lib/chatphotos.js)': ['chat-photos'], 'the words of documents on this PC, read again when they are searched (lib/searchdocs.js)': ['doc-text'],
    'about a run on this PC, or about the files on it': ['running', 'runtime', 'guard', 'pty', 'pty-host.json', 'sdk-token', 'ssh', 'waits.json', 'gitflow.json', 'testgate.json', 'checkpoints', 'snapshots', 'scratch', 'updates', 'self-update.json', 'sandbox', 'export', 'import', 'setup.json', 'computer-portal.json', 'bg'],
    'how fast this PC was': ['benchmarks.json'], 'a log': ['logs', 'telemetry', 'approvals.jsonl'], 'what this PC decided about itself': ['trust.json', 'phones.json'], 'a copy from before a change': ['settings-before-import.json'],
  };
  const known = new Set([...TAKEN, ...Object.values(LEFT_OUT).flat()]); const found = new Map();
  for (const f of ['server.js', 'cli.js', ...filesOf('lib')]) for (const m of read(f).matchAll(/path\.join\((?:DATA|dataDir), '([^']+)'/g)) if (!known.has(m[1])) found.set(m[1], f);
  assert.deepEqual([...found], [], 'a new file in the data folder: take it along in lib/everything.js, or say here why not');
  const src = read('lib/everything.js'); for (const n of TAKEN.filter((x) => x !== 'settings.json')) assert.ok(src.includes(`'${n}'`), n);
});

test('everything the page keeps by itself is taken along, or stands here with the reason why not', () => {
  const LEFT_OUT = {
    'a copy of a setting, for the first moment': ['ch-boot', 'ch-lang'], 'the drafts are in the chats': ['comedy-drafts'], 'which texts have no translation yet, for who works on them': ['ch-i18n-missing'], 'about this window now': ['ch.focusMode', 'ch.notifyAsked', 'comedy-aux-seen', 'comedy.reloadChat'],
  };
  const taken = [...(/const BEST = '([^']+)'; const PAGE_KEYS = \[BEST, ([^\]]+)\]/.exec(read('public/everythingwindow.js')) || []).slice(1).join(',').replace(/'/g, '').split(',')].map((x) => x.trim()); assert.ok(taken.length >= 5, String(taken));
  const known = new Set([...taken, ...Object.values(LEFT_OUT).flat()]); const found = new Set();
  for (const f of filesOf('public')) { const t = read(f); for (const m of t.matchAll(/(?:local|session)Storage\??\.(?:get|set)Item\((?:'([^']+)'|([A-Z][A-Z_]*))/g)) { const key = m[1] || new RegExp(`\\b${m[2]} = '([^']+)'`).exec(t)?.[1]; if (key && !known.has(key)) found.add(`${key} (${f})`); } }
  assert.deepEqual([...found], [], 'a new one: add it to PAGE_KEYS in public/everythingwindow.js, or say here why not');
});

test('what Comedy Chat keeps in Android’s own storage is taken along, or stands here with the reason why not', () => {
  const LEFT_OUT = { 'what this phone was asked already: whether it may show notifications': ['asked'], 'when this phone had to start the app anew, and the words for that question': ['starts'], 'the key that locks the API keys, which never leaves the phone (they go along behind a password)': ['comedy-keys'] };
  const known = new Set(Object.values(LEFT_OUT).flat()); const found = new Set(); const seen = new Set(); const dir = path.join(ROOT, 'android/java/comedy/harness/chat');
  for (const f of fs.readdirSync(dir)) { const t = fs.readFileSync(path.join(dir, f), 'utf8'); for (const m of t.matchAll(/getSharedPreferences\(\s*"([^"]+)"|openOrCreateDatabase\(\s*"([^"]+)"|\bString NAME = "([^"]+)"/g)) { const k = m[1] || m[2] || m[3]; seen.add(k); if (!known.has(k)) found.add(`${k} (${f})`); } }
  assert.ok(seen.size >= 2, [...seen].join()); assert.deepEqual([...found], [], 'a new one: hand it to the page, so that Export All takes it along, or say here why not');
});

test('what code mode keeps for a project comes along, to that project’s place on the other PC', async () => {
  const pc = (name) => {
    const dir = path.join(tmp, name); const dataDir = path.join(dir, 'data'); const home = path.join(dir, 'home'); fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(home, { recursive: true }); let settings = {}; const markets = [];
    const e = createEverything({ dataDir, version: '1.0.0', home, filesRoot: () => path.join(dir, 'files'), shared: () => false, getSettings: () => settings, defaults: {}, replaceSettings: async (s) => { settings = s; }, saveSettings: async () => {},
      chats: { allSessions: async () => [], importBundle: async () => ({}) }, memory: { exportFile: () => ({ savedInfo: [], memories: [] }), mergeLists: async () => ({}) }, project: { importNotes: async () => ({}) }, plugins: { list: () => [], marketplaces: () => markets, addMarket: (m) => markets.push(m) } });
    return { e, dataDir, home, project: path.join(home, 'shop') };
  };
  const a = pc('one'); const b = pc('two'); const mine = codeHome(a.dataDir, a.project); saveCodeSkill(mine, { name: 'save-as-csv', code: 'export const csv = (r) => r.join(",");', description: 'Rows as CSV' }); storeSet(mine, 'last', 42); fs.writeFileSync(path.join(mine, 'workspace', 'prices.json'), '[1]'); fs.writeFileSync(path.join(mine, 'workspace', 'output-2026-12-27T01-02-03-000Z.txt'), 'the long text of one run');
  saveCodeSkill(codeHome(a.dataDir, ''), { name: 'anywhere', code: 'export const x = 1;' }); const theirs = codeHome(b.dataDir, b.project); saveCodeSkill(theirs, { name: 'their-own', code: 'export const y = 1;' });
  const { url, job } = await a.e.prepare({ parts: ['settings'] }); const zip = path.join(tmp, 'all.zip'); const out = fs.createWriteStream(zip); out.writeHead = () => out; assert.ok(await a.e.send(url.split('/').pop(), out)); assert.equal(a.e.status(job).state, 'done');
  const { id } = await b.e.receive({ size: fs.statSync(zip).size }); await b.e.piece(id, 0, fs.createReadStream(zip)); const run = await b.e.start({ id, parts: ['settings'] }); let j; for (let i = 0; i < 400; i++) { j = b.e.status(run.job); if (j.state !== 'running') break; await new Promise((r) => { setTimeout(r, 25); }); }
  assert.equal(j.state, 'done', j.error); assert.deepEqual(j.result.problems, []);
  assert.deepEqual(listCodeSkills(theirs, '', '').map((s) => s.name).sort(), ['save-as-csv', 'their-own']); assert.equal(storeGet(theirs, 'last'), 42); assert.deepEqual(fs.readdirSync(path.join(theirs, 'workspace')).sort(), ['.store.json', 'prices.json'], 'without the long texts of single runs'); assert.equal(fs.readFileSync(path.join(theirs, 'project.txt'), 'utf8'), b.project);
  assert.deepEqual(listCodeSkills(codeHome(b.dataDir, ''), '', '').map((s) => s.name), ['anywhere']);
});

test('a marketplace that came without its list says so, in the window and in the terminal', async () => {
  const srv = await import('../../server.js'); await srv.ready; srv.pluginReg.addMarket({ name: 'hats', source: 'me/hats' });
  assert.deepEqual(await srv.callApi('GET', '/api/plugins/market?name=hats'), { missing: true, source: 'me/hats' }, 'its address, so that the window can get it');
  assert.match(read('public/pluginsui.js'), /if \(r\.missing\) \{ const got = await addMarketplace\(r\.source\); if \(got\) await browseMarketplace\(got, ws\); return; \}/); assert.match(read('lib/cli/plugins.js'), /if \(!mk\.dir \|\| !fs\.existsSync\(mk\.dir\)\)/);
});
