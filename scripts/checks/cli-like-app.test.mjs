// What works in the app's window works in the terminal: its settings (lib/cli/settings.js), Export All, Import All,
// storage and the crash log (lib/cli/data.js), projects, skills and MCP servers, chess (lib/cli/chess.js), web pages and
// searches. What only the window has is written down with a reason in public/toolparity.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from '../../public/commands.js';
import { APP_ONLY_COMMANDS, APP_ONLY_SETTINGS } from '../../public/toolparity.js';
import { SETTINGS, manageSettings, settingKeys } from '../../lib/cli/settings.js';
import { boardLines, playChess, reviewGame, reviewLines } from '../../lib/cli/chess.js';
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
    child.stdin.on('error', () => {}); child.stdin.end(input); child.on('close', (code) => { clearTimeout(late); resolve({ code, out: out.trim(), settings: () => JSON.parse(fs.readFileSync(file, 'utf8')), base, data }); });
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
