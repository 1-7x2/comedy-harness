// What works in the app's window works in the terminal: its settings (lib/cli/settings.js), Export All, Import All,
// storage and the crash log (lib/cli/data.js), projects, skills and MCP servers, chess (lib/cli/chess.js), web pages and
// searches. What only the window has is written down with a reason in public/toolparity.js.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from '../../public/commands.js';
import { APP_ONLY_COMMANDS, APP_ONLY_SETTINGS } from '../../public/toolparity.js';
import { SETTINGS, manageSettings, settingKeys } from '../../lib/cli/settings.js';
import { boardLines, playChess, reviewGame, reviewLines } from '../../lib/cli/chess.js';
import { manageServers } from '../../lib/cli/servers.js';
import * as G from '../../public/chess/game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cli-like-app-'));
test.after(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
// One command of the terminal, on a data folder of its own. Nothing goes online, nothing of this PC is touched.
function comedy(name, args, { input = '', env = {} } = {}) {
  const base = path.join(tmp, name); const data = path.join(base, 'data'); fs.mkdirSync(data, { recursive: true }); const file = path.join(data, 'settings.json');
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify({ projectsSeeded: true, projects: [], localEngineScan: false }));
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args], { cwd: base, windowsHide: true, env: { ...process.env, NO_COLOR: '1', COMEDY_DATA: data, COMEDY_LEGACY_DATA: path.join(base, 'none'), COMEDY_OUTPUT_DIR: path.join(base, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(base, 'obsidian'), COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off', ...env } });
    let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; }); const late = setTimeout(() => child.kill(), 60000);
    child.stdin.on('error', () => {}); Promise.resolve(input).then((x) => child.stdin.end(x)); // (input: what is typed, or a promise of it)
    child.on('close', (code) => { clearTimeout(late); resolve({ code, out: out.trim(), settings: () => JSON.parse(fs.readFileSync(file, 'utf8')), base, data }); });
  });
}

test('every command of the app works in the terminal, or has a reason why not', () => {
  const only = COMMANDS.filter((c) => !c.in.includes('t')).map((c) => c.c).sort(); assert.deepEqual(only, Object.keys(APP_ONLY_COMMANDS).sort(), 'bring it to the terminal, or write why not in APP_ONLY_COMMANDS (public/toolparity.js)');
  for (const [c, why] of Object.entries({ ...APP_ONLY_COMMANDS, ...APP_ONLY_SETTINGS })) assert.ok(why.length >= 20, `${c}: say why`);
  for (const c of ['/chess', '/browser', '/settings']) assert.ok(COMMANDS.find((x) => x.c === c).in.includes('t'), c);
});

test('every setting of the Settings window can be changed in the terminal, or has a reason why not', () => {
  const app = read('public/app.js'); const keys = settingKeys(); const known = (k) => keys.has(k) || APP_ONLY_SETTINGS[k];
  const reset = app.slice(app.indexOf('const RESETTABLE = {'), app.indexOf('};', app.indexOf('const RESETTABLE = {'))); const lists = [...reset.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]); assert.ok(lists.length > 20);
  for (const k of lists) assert.ok(known(k), `${k}: add it to lib/cli/settings.js`);
  const save = app.slice(app.indexOf('async function saveSettingsFrom('), app.indexOf("const draw = () =>", app.indexOf('async function saveSettingsFrom('))); const saved = new Set([...save.matchAll(/patch\.([a-zA-Z]+) = /g)].map((m) => m[1])); assert.ok(saved.has('webResults') && saved.size > 8);
  for (const k of saved) assert.ok(known(k) || ['searchKeys', 'permissions', 'permissionPreset', 'osSandbox', 'obsidianVault'].includes(k) || keys.has(`permissions.${k}`), `${k}: add it to lib/cli/settings.js (the ones in this list have a command of their own)`);
  const ids = SETTINGS.flatMap(([, l]) => l.map((x) => x.id)); assert.equal(new Set(ids).size, ids.length); const defaults = read('server.js').split('const DEFAULT_SETTINGS = {')[1].split('\n};')[0];
  for (const k of keys) assert.match(defaults, new RegExp(`\\b${k.split('.').pop()}:`), `${k} is a setting of the app`);
});

test('settings: shown, found, changed, refused with what they can be, put back', async () => {
  const defaults = { webResults: { min: 5, max: 50, custom: false }, outputStyle: '', permissions: { askBeforeDownload: true } }; const srv = { settings: structuredClone(defaults), sent: [] };
  srv.callApi = async (m, p, body) => { if (m === 'GET') return structuredClone(defaults); srv.sent.push(body); for (const [k, v] of Object.entries(body)) srv.settings[k] = k === 'permissions' ? { ...srv.settings.permissions, ...v } : v; return srv.settings; };
  const go = async (...a) => { let said = ''; const opts = typeof a.at(-1) === 'object' ? a.pop() : {}; const r = await manageSettings(srv, a, { say: (p) => { said += p; }, sayErr: (m) => { said += m; }, ...opts }); return { ok: r.ok, said }; };
  assert.match((await go()).said, /web-min\s+Minimum Web Results per Answer\s+5/); assert.match((await go('answer')).said, /^Web\n.*web-min.*\n.*web-max/); assert.match((await go('style')).said, /Can be: default, concise/);
  assert.equal((await go('web-max', '20')).said, 'Maximum Web Results per Answer → 20'); await go('web-min', '30'); assert.deepEqual(srv.settings.webResults, { min: 30, max: 30, custom: false }, 'the maximum goes along');
  await go('web-max', '120'); assert.deepEqual(srv.settings.webResults, { min: 30, max: 120, custom: true }); for (const v of ['0', '-3', '501', 'many', '2.5']) assert.equal((await go('web-min', v)).ok, false, v); assert.equal(srv.settings.webResults.min, 30);
  await go('reset', 'web-max'); assert.deepEqual(srv.settings.webResults, { min: 30, max: 50, custom: false }, 'the minimum stays'); await go('style', 'Concise'); assert.equal(srv.settings.outputStyle, 'concise'); await go('style', 'default'); assert.equal(srv.settings.outputStyle, '');
  assert.equal((await go('style', 'loud')).ok, false); assert.equal((await go('nothing-like-it')).ok, false);
  // Without the guard, things are downloaded unasked: that one is asked about.
  srv.sent.length = 0; assert.equal((await go('download-guard', 'off')).said, 'Nothing changed'); assert.equal((await go('download-guard', 'off', { ask: async () => false })).said, 'Nothing changed'); assert.equal(srv.sent.length, 0); await go('download-guard', 'off', { ask: async () => true }); assert.equal(srv.settings.permissions.askBeforeDownload, false);
});

// The ones that start the real terminal, beside each other: each on a data folder of its own.
describe('for real', { concurrency: 3 }, () => {
test('comedy help and the new commands, for real', async () => {
  const fixture = path.join(ROOT, 'scripts', 'checks', 'fixtures', 'mcp-pantry.mjs'); fs.mkdirSync(path.join(tmp, 'a project'), { recursive: true });
  await Promise.all([
    (async () => { const r = await comedy('help', ['help']); assert.equal(r.code, 0); for (const w of ['settings [name]', 'export-all', 'import-all', 'storage', 'crash-log', 'mcp add']) assert.ok(r.out.includes(w), w); assert.match((await comedy('help', ['version'])).out, /^comedy-harness \d/); })(),
    (async () => { let r = await comedy('set', ['settings', 'web-max', '20']); assert.equal(r.code, 0, r.out); assert.deepEqual(r.settings().webResults, { min: 5, max: 20, custom: false }); r = await comedy('set', ['settings', 'web-min', '0']); assert.equal(r.code, 1); assert.match(r.out, /never 0/); assert.match((await comedy('set', ['crash-log'])).out, /no crash log yet/); assert.match((await comedy('set', ['storage'])).out, /Together/); })(),
    (async () => { let r = await comedy('proj', ['projects', 'add', path.join(tmp, 'a project'), 'Mine']); assert.equal(r.code, 0, r.out); assert.deepEqual(r.settings().projects.map((p) => p.name), ['Mine']); r = await comedy('proj', ['projects', 'rename', 'Mine', 'Yours']); assert.equal(r.settings().projects[0].name, 'Yours'); r = await comedy('proj', ['projects', 'remove', 'yours']); assert.deepEqual(r.settings().projects, []); assert.ok(fs.existsSync(path.join(tmp, 'a project'))); assert.equal((await comedy('proj', ['projects', 'remove', 'gone'])).code, 1); })(),
    (async () => { let r = await comedy('mcp', ['mcp', 'add', 'pantry', 'node', fixture]); assert.equal(r.code, 0, r.out); const s = r.settings().customizations.mcpServers[0]; assert.equal(s.name, 'pantry'); assert.equal(s.command, /\s/.test(fixture) ? `node "${fixture}"` : `node ${fixture}`); r = await comedy('mcp', ['mcp', 'off', 'pantry']); assert.equal(r.settings().customizations.mcpServers[0].disabled, true); r = await comedy('mcp', ['mcp', 'remove', 'pantry']); assert.deepEqual(r.settings().customizations.mcpServers, []); r = await comedy('mcp', ['skills', 'off', 'good-ui']); assert.ok(r.settings().customizations.disabledSkills.includes('good-ui'), r.out); })(),
    (async () => { let r = await comedy('auto', ['schedule', 'add', 'mon, thu at 17:30', 'What is new?']); assert.equal(r.code, 0, r.out); assert.match(r.out, /Added “What is new\?”: every Monday, Thursday at 17:30, next /); const [it] = r.settings().automations; assert.deepEqual([it.every, it.enabled, it.permission, it.prompt], ['cron', true, 'reads', 'What is new?']); r = await comedy('auto', ['schedule', 'add', 'sometimes', 'x']); assert.equal(r.code, 1); assert.match(r.out, /isn’t a time I know/); r = await comedy('auto', ['schedule', 'add', '2020-01-01T09:00', 'x']); assert.equal(r.code, 1, 'in the past'); assert.equal(r.settings().automations.length, 1); })(),
    (async () => { let r = await comedy('env', ['env', 'add', 'Work', path.join(tmp, 'a project')]); assert.equal(r.code, 0, r.out); assert.deepEqual([r.settings().environments[0].name, r.settings().environments[0].type], ['Work', 'local']); r = await comedy('env', ['env', 'add', 'Far', 'ssh://me@example.org:2222/home/me/app']); const far = r.settings().environments[1]; assert.deepEqual([far.type, far.ssh.host, far.ssh.user, far.ssh.port, far.ssh.remotePath], ['ssh', 'example.org', 'me', 2222, '/home/me/app']); r = await comedy('env', ['env', 'default', 'work']); assert.equal(r.settings().defaultEnvironmentId, r.settings().environments[0].id); r = await comedy('env', ['env', 'remove', 'Work']); assert.deepEqual(r.settings().environments.map((x) => x.name), ['Far']); assert.equal(r.settings().defaultEnvironmentId, ''); assert.equal((await comedy('env', ['env', 'add', 'Gone', path.join(tmp, 'no such folder')])).code, 1); })(),
    // "help me …" is a message to the AI, not the help. (No model here: that is what it says then.)
    (async () => { fs.mkdirSync(path.join(tmp, 'words', 'data'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'words', 'data', 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], localEngineScan: false, ollamaUrl: 'http://127.0.0.1:1' })); const r = await comedy('words', ['help', 'me', 'write', 'a', 'letter', '-p']); assert.doesNotMatch(r.out, /Usage\n/); assert.match(r.out, /[Mm]odel/); assert.match((await comedy('words', ['help', 'settings'])).out, /settings \[name\]/); })(),
  ]);
});

test('Export All in one place, Import All in another; the keys only with a password', async () => {
  const chat = { id: 'chat-1', title: 'Tomatoes', created: 1, updated: 2, messages: [{ id: 'm1', role: 'user', content: 'Hello', ts: 1 }] }; const from = path.join(tmp, 'from', 'data', 'sessions'); fs.mkdirSync(from, { recursive: true }); fs.writeFileSync(path.join(from, 'chat-1.json'), JSON.stringify(chat));
  await comedy('from', ['settings', 'style', 'concise']); let r = await comedy('from', ['export-all', tmp]); assert.equal(r.code, 0, r.out); const file = /Saved (.+?\.zip) \(/.exec(r.out)[1]; assert.ok(fs.statSync(file).size > 200);
  assert.match((await comedy('from', ['export-all', tmp])).out, /\(2\)\.zip/, 'a file that is there stays'); r = await comedy('from', ['export-all', tmp, '--keys'], { env: { COMEDY_EXPORT_PASSWORD: 'short' } }); assert.equal(r.code, 1); assert.match(r.out, /at least 8/); assert.equal((await comedy('from', ['export-all', tmp, '--only', 'pictures'])).code, 1);
  r = await comedy('to', ['import-all', file], { input: 'n\n' }); assert.match(r.out, /Nothing was imported/); assert.ok(!fs.existsSync(path.join(r.data, 'sessions', 'chat-1.json')));
  r = await comedy('to', ['import-all', file, '-y']); assert.equal(r.code, 0, r.out); assert.match(r.out, /Imported/); assert.equal(JSON.parse(fs.readFileSync(path.join(r.data, 'sessions', 'chat-1.json'), 'utf8')).title, 'Tomatoes'); assert.equal(r.settings().outputStyle, 'concise');
  r = await comedy('to', ['import-all', path.join(tmp, 'nope.zip')]); assert.equal(r.code, 1); assert.match(r.out, /There is no file/);
});

test('your own prompts, a project’s settings and an automation are changed in the terminal as in the app’s windows', async () => {
  const dir = path.join(tmp, 'a project'); fs.mkdirSync(dir, { recursive: true });
  await Promise.all([
    (async () => {
      const go = (...a) => comedy('prompts', ['prompts', ...a]); let r = await go('add', '/Standup', 'What did I do yesterday?', 'Morning notes'); assert.equal(r.code, 0, r.out); const mine = () => r.settings().skills.find((x) => x.name === 'standup'); assert.deepEqual(mine(), { name: 'standup', description: 'Morning notes', prompt: 'What did I do yesterday?' });
      await Promise.all([[['add', 'chess', 'x'], /built-in command/], [['add', 'standup', 'x'], /already/], [['add', 'no spaces', 'x'], /letters, numbers or dashes/], [['add', 'empty'], /Usage/], [['show', 'gone'], /no prompt/]].map(async ([bad, why]) => { const b = await go(...bad); assert.equal(b.code, 1, bad.join(' ')); assert.match(b.out, why); }));
      r = await go('change', 'standup', 'prompt', 'And today: $ARGUMENTS'); assert.equal(mine().prompt, 'And today: $ARGUMENTS'); r = await go('change', 'standup', 'name', 'daily'); assert.ok(!mine() && r.settings().skills.some((x) => x.name === 'daily')); assert.match((await go()).out, /\/daily\s+Morning notes/);
      r = await comedy('prompts', ['prompts', 'delete', 'daily'], { input: 'n\n' }); assert.ok(r.settings().skills.some((x) => x.name === 'daily')); r = await go('delete', 'daily', '-y'); assert.ok(!r.settings().skills.some((x) => x.name === 'daily'));
    })(),
    (async () => {
      let r = await comedy('pset', ['projects', 'add', dir, 'Mine']); const go = (...a) => comedy('pset', ['projects', ...a]); for (const [k, v] of [['command', 'npm test'], ['rules', 'Never touch prod'], ['checkout', 'worktree'], ['vault', dir]]) { r = await go('set', 'mine', k, v); assert.equal(r.code, 0, r.out); }
      const [p] = r.settings().projects; assert.deepEqual([p.startupCommand, p.rules, p.checkoutMode, p.vault], ['npm test', 'Never touch prod', 'worktree', dir]); assert.match((await go('show', 'Mine')).out, /command\s+npm test/);
      r = await go('set', 'Mine', 'rules', 'none'); assert.equal(r.settings().projects[0].rules, ''); await Promise.all([['checkout', 'sideways'], ['folder', path.join(tmp, 'gone')], ['folder', 'none'], ['color', 'red'], ['rules']].map(async (bad) => { assert.equal((await go('set', 'Mine', ...bad)).code, 1, bad.join(' ')); })); assert.equal(r.settings().projects[0].path, dir);
    })(),
    (async () => {
      let r = await comedy('achange', ['schedule', 'add', 'daily at 9:00', 'Say hello']); const { id } = r.settings().automations[0]; const go = (...a) => comedy('achange', ['schedule', 'change', ...a]); const now = () => r.settings().automations[0];
      for (const [k, v] of [['when', 'mon at 7:30'], ['folder', dir], ['model', 'ollama:gemma4:e4b'], ['thinking', 'low'], ['permission', 'turbo'], ['limit', '45'], ['prompt', 'Say goodbye'], ['name', 'Evening']]) { r = await go(id, k, v); assert.equal(r.code, 0, r.out); }
      assert.deepEqual([now().cron, now().workspace, now().model, now().think, now().permission, now().limitMin, now().prompt, now().name], ['30 7 * * 1', dir, { provider: 'ollama', name: 'gemma4:e4b' }, 'low', 'all', 45, 'Say goodbye', 'Evening']); assert.match((await comedy('achange', ['schedule', 'show', 'Evening'])).out, /when\s+every Monday at 07:30/);
      await Promise.all([['when', 'sometimes'], ['folder', path.join(tmp, 'gone')], ['model', 'nothing'], ['permission', 'everything'], ['limit', '0'], ['limit', '900'], ['shape', 'round']].map(async ([k, v]) => { assert.equal((await go('Evening', k, v)).code, 1, `${k} ${v}`); })); r = await go('Evening', 'model', 'default'); assert.equal(now().model, null); assert.equal(now().cron, '30 7 * * 1');
    })(),
  ]);
});

test('Export All takes the notes of a vault along, but no folder that no AI may read', async () => {
  const vault = path.join(tmp, 'My Vault'); const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(vault, f)), { recursive: true }); fs.writeFileSync(path.join(vault, f), text); };
  put('.obsidian/app.json', '{}'); put('Garden.md', '# Tomatoes'); put('Trips/Rome.md', '# Rome'); put('DO NOT READ/diary.md', 'secret words');
  let r = await comedy('vfrom', ['export-all', tmp, '--vault']); assert.equal(r.code, 1); assert.match(r.out, /No Obsidian vault is connected/); r = await comedy('vfrom', ['export-all', path.join(tmp, 'notes.zip'), '--only', 'memory', `--vault=${vault}`]); assert.equal(r.code, 0, r.out); assert.match(r.out, /the notes of My Vault/);
  assert.ok(!fs.readFileSync(path.join(tmp, 'notes.zip')).includes('diary')); const to = path.join(tmp, 'New Vault'); r = await comedy('vto', ['import-all', path.join(tmp, 'notes.zip'), '--vault-to', to, '-y']); assert.equal(r.code, 0, r.out); assert.match(r.out, /Obsidian notes\s+2 · .* · into /);
  assert.equal(fs.readFileSync(path.join(to, 'Trips', 'Rome.md'), 'utf8'), '# Rome'); assert.ok(!fs.existsSync(path.join(to, 'DO NOT READ')) && !fs.existsSync(path.join(to, '.obsidian')));
});

test('a saved model server is started from the terminal, kept while it is wanted, and stopped', async () => {
  const file = path.join(tmp, 'a server.mjs'); fs.writeFileSync(file, "import http from 'node:http';\nhttp.createServer((q, r) => { if (q.url !== '/v1/models') { r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ object: 'list', data: [{ id: 'little', object: 'model' }] })); }).listen(Number(process.argv[2]), '127.0.0.1');\nsetTimeout(() => process.exit(), 90000); // (a check that fails leaves nothing behind)\n");
  const port = await new Promise((done) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); }); const url = `http://127.0.0.1:${port}`; const answers = () => fetch(`${url}/v1/models`).then((x) => x.ok, () => false); const go = (args, o) => comedy('server', ['models', ...args], o);
  let r = await go(['servers', 'add', 'Little', url, `"${process.execPath}" "${file}" ${port}`]); assert.equal(r.code, 0, r.out); assert.deepEqual([r.settings().localEngines[0].name, r.settings().localEngines[0].autoStart], ['Little', false]); assert.equal((await go(['servers', 'add', 'Far', 'http://example.org:80'])).code, 1, 'only this PC'); assert.match((await go(['servers'])).out, /Little · not running/); assert.equal((await go(['start', 'nobody'])).code, 1);
  // Another Comedy Harness is open (this check): it takes the server over, and the command ends.
  const users = path.join(r.data, 'engines.json'); fs.writeFileSync(users, JSON.stringify({ users: [{ pid: process.pid, at: Date.now() }], engines: [] })); r = await go(['start', 'little']); assert.equal(r.code, 0, r.out); assert.match(r.out, /Little is running: .*It stops when Comedy Harness closes/); assert.equal(await answers(), true); assert.match((await go(['servers'])).out, /Little · running/);
  assert.match((await go(['start', 'Little'])).out, /running already/); r = await go(['stop', 'Little']); assert.equal(r.code, 0, r.out); for (let i = 0; i < 40 && await answers(); i++) await new Promise((ok) => setTimeout(ok, 100)); assert.equal(await answers(), false);
  // Alone, it stays until Enter, and the server goes with it.
  fs.rmSync(users, { force: true }); let up = false; const later = (async () => { for (let i = 0; i < 300 && !up; i++) { up = await answers(); await new Promise((ok) => setTimeout(ok, 100)); } await new Promise((ok) => setTimeout(ok, 2500)); return '\n'; })(); r = await go(['start', 'Little'], { input: later }); assert.equal(up, true); assert.match(r.out, /Enter or Ctrl\+C stops it/); assert.match(r.out, /Stopped Little/); for (let i = 0; i < 60 && await answers(); i++) await new Promise((ok) => setTimeout(ok, 100)); assert.equal(await answers(), false);
});

});

test('why a server didn’t stop is said with its name', async () => {
  const said = []; const srv = { settings: {}, callApi: async (m, p) => (p.endsWith('/stop') ? { ok: false, error: '{1} runs {0}. Stop it there.', by: 'LM Studio' } : { engines: [{ id: 'little', name: 'Little', url: 'http://127.0.0.1:1' }], configured: [] }) };
  const r = await manageServers(srv, ['stop', 'little'], { sayErr: (x) => { said.push(x); } }); assert.equal(r.ok, false); assert.deepEqual(said, ['LM Studio runs Little. Stop it there.']);
});

test('chess in the terminal: the app’s game, played by typing, kept in the chat and gone on with', async () => {
  const lines = []; let game = null; const run = (typed, more = {}) => playChess({ pick: { color: 'w', time: '0' }, opponent: { provider: 'x', name: 'Stand-in' }, name: 'Stand-in', ask: async () => typed.shift() ?? 'close', askModel: async () => `Nice.\nMOVE: ${answers.shift()}`, keep: (g) => { game = g; }, out: (l) => lines.push(l), ...more });
  const answers = ['e5', 'Nc6', 'Nf6']; await run(['nonsense', 'e4', 'Bc4', 'moves', 'hint', 'undo', 'Qh5', 'close']); assert.deepEqual(game.sans, ['e4', 'e5', 'Qh5', 'Nf6']); assert.equal(game.phase, 'play'); assert.equal(game.paused, true); assert.equal(game.takebacks, 1);
  assert.ok(lines.some((l) => /isn’t legal/.test(l)) && lines.some((l) => /Try \S+/.test(l)) && lines.some((l) => /Qxf7\+|Nf3/.test(l)));
  // It goes on where it was, to its end.
  answers.push('Nc6', 'g6'); await run(['Bc4', 'Qxf7#'], { game: JSON.parse(JSON.stringify(game)) }); assert.equal(game.phase, 'over'); assert.deepEqual(game.result, { winner: 'w', reason: 'checkmate' }); assert.ok(lines.some((l) => /You won by checkmate/.test(l)));
  const w = boardLines(game, { color: false }); assert.equal(w[0], ' 8  r . b q k b . r'); assert.equal(w.at(-1), '    a b c d e f g h'); game.user = 'b'; assert.equal(boardLines(game, { color: false })[0].slice(0, 3), ' 1 '); game.user = 'w'; assert.match(boardLines(game, { color: true })[0], /\x1b\[48;2;/);
  const r = await reviewGame(game); assert.equal(r.plies.length, game.sans.length); const said = reviewLines(game, r, 'Stand-in').join('\n'); assert.match(said, /Accuracy/); assert.match(said, /Qxf7#\s+(Best|Brilliant|Great)/);
  // A model that sends nothing: the game waits, it isn't lost.
  await run(['e4'], { askModel: async () => { throw new Error('offline'); } }); assert.equal(game.paused, true); assert.ok(lines.some((l) => /No move came from the model: offline/.test(l)));
  assert.deepEqual(G.chessPick('black 5', {}, true), { color: 'b', time: '5|0' }); assert.deepEqual(G.chessPick('3+2 random', {}, true), { color: 'random', time: '3|2' }); assert.equal(G.chessPick('no timer', {}, true).time, '0');
});
