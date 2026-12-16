// Finding files by name (lib/findfiles.js), the search inside files (lib/searchfiles.js: with ripgrep and without, here
// and on remote folders), and the list of every tool a model has (public/toollist.js, find_tool with no words).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findHere, nameMatcher } from '../../lib/findfiles.js';
import { searchHere } from '../../lib/searchfiles.js';
import { wslTools } from '../../lib/wsl.js';
import { dockerTools } from '../../lib/docker.js';
import { remoteTools, parseRemote } from '../../lib/remote.js';
import { toolListing, listAsked, groupOf, moreLike } from '../../public/toollist.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { studioToolDefs } from '../../public/studio.js';
import { NOTE_TOOL_DEFS } from '../../public/notes.js';
import { VIDEO_TOOL_DEFS } from '../../public/plugins/videotools.js';
import { needsApproval } from '../../public/approval.js';
import { repairToolCall, TOOL_ALIASES, wordsNeedTool } from '../../public/toolrepair.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-find-')); const proj = path.join(tmp, 'project');
test.after(async () => { for (let i = 0; i < 20; i++) { try { fs.rmSync(tmp, { recursive: true, force: true }); return; } catch { await new Promise((r) => setTimeout(r, 300)); } } });
const put = (rel, text, at) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); if (at) fs.utimesSync(f, at, at); };
put('src/user-service.ts', 'import a\nexport class UserService {\n  login() {\n    return a;\n  }\n}\n', 1.70e9);
put('src/user.test.js', 'login\nLogin\nLOGIN\n', 1.75e9); put('src/deep/er/app.test.js', 'x', 1.72e9); put('docs/My Notes.md', 'login here\n', 1.71e9);
put('.gitignore', '.env\nlogs/\n'); put('.env', 'KEY=login'); put('logs/a.log', 'login'); put('node_modules/p/index.js', 'login'); put('.github/workflows/build.yml', 'on: push', 1.69e9);
put('big.txt', Array.from({ length: 120 }, (_, i) => `row ${i} hit`).join('\n')); put('src/a-1-b.js', 'one\nTwo hit\nthree\n', 1.73e9);
const names = (out) => out.split('\n').filter((l) => l && !/^\(|^…|:$/.test(l)).map((l) => l.replace(/  \(.*/, ''));

test('files by name: a part of one, patterns, several, folders, newest first, pages', async () => {
  assert.deepEqual(names(await findHere(proj, { pattern: '*.test.js' })), ['src/user.test.js', 'src/deep/er/app.test.js'], 'newest first');
  assert.deepEqual(names(await findHere(proj, { pattern: 'user', sort: 'name' })), ['src/user-service.ts', 'src/user.test.js']);
  assert.deepEqual(names(await findHere(proj, { pattern: 'src/**/*.{js,ts}', sort: 'name' })), ['src/a-1-b.js', 'src/deep/er/app.test.js', 'src/user-service.ts', 'src/user.test.js']);
  assert.deepEqual(names(await findHere(proj, { pattern: '*.md, *.yml' })), ['docs/My Notes.md', '.github/workflows/build.yml'], 'dot folders count too');
  assert.deepEqual(names(await findHere(proj, { pattern: 'DEEP', type: 'folder' })), ['src/deep/']);
  assert.match(await findHere(proj, { pattern: 'my notes' }), /docs\/My Notes\.md {2}\(11 B, \d{4}-\d\d-\d\d \d\d:\d\d\)/);
  const one = await findHere(proj, { pattern: '*.js', limit: 2, sort: 'name' }); assert.match(one, /^3 files named .*, by name:/); assert.match(one, /1 to 2 of 3\. The next ones: offset 2/);
  assert.deepEqual(names(await findHere(proj, { pattern: '*.js', limit: 2, offset: 2, sort: 'name' })), ['src/user.test.js']);
  assert.ok(nameMatcher('src/[ab]*.js').test('src/a-1-b.js') && !nameMatcher('src/*.js').test('src/deep/er/app.test.js') && nameMatcher('a(1).txt').test('x/a(1).txt'));
});

test('files by name: what is left out is said, an ignored file is still found, a near name is offered', async () => {
  const all = await findHere(proj, { pattern: '*.js' }); assert.doesNotMatch(all, /^node_modules/m); assert.match(all, /Not opened: .*node_modules/);
  assert.match(await findHere(proj, { pattern: '.env' }), /^\.env {2}\(.*in \.gitignore\)$/m);
  assert.deepEqual(names(await findHere(path.join(proj, 'node_modules'), { pattern: 'index.js' })), ['p/index.js'], 'by its path, it is looked into');
  assert.match(await findHere(proj, { pattern: 'userservice' }), /No file named userservice .*Close to it:\nsrc\/user-service\.ts/s);
  await assert.rejects(findHere(proj, {}), /pattern is required/); await assert.rejects(findHere(path.join(proj, 'big.txt'), { pattern: 'x' }), /is a file/);
});

test('the shorter lists are in order too, whatever order the system gives a folder in', async () => {
  const dir = path.join(tmp, 'order'); fs.mkdirSync(dir); for (const n of ['c', 'a', 'e', 'b', 'd']) fs.writeFileSync(path.join(dir, `${n}-note.js`), 'x');
  const real = fsp.readdir; fsp.readdir = async (...a) => { const l = await real(...a); return [3, 0, 4, 2, 1].map((i) => l[i]).filter(Boolean); }; // (shuffled, as Linux may)
  try {
    const order = (out) => (out.match(/^\w-note\.js/gm) || []).map((x) => x[0]).join('');
    const near = await findHere(dir, { pattern: 'notejs' }); assert.match(near, /Close to it:/); assert.equal(order(near), 'abcde');
    assert.equal(order(await searchHere(dir, { pattern: '*.js' })), 'abcde', 'a file-name pattern given to the search'); assert.equal(order(await searchHere(dir, { pattern: 'note' })), 'abcde', 'files with that in their name');
  } finally { fsp.readdir = real; }
});

const rgHere = () => { const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['rg']); const p = r.status === 0 ? String(r.stdout).split(/\r?\n/)[0].trim() : ''; if (p) return p; const base = path.join(process.env.LOCALAPPDATA || 'x', 'Programs'); for (const n of fs.existsSync(base) ? fs.readdirSync(base) : []) for (const m of ['node_modules', 'node_modules.asar.unpacked']) { const f = path.join(base, n, 'resources', 'app', m, '@vscode', 'ripgrep', 'bin', 'rg.exe'); if (fs.existsSync(f)) return f; } return ''; };
const engines = [['built in', {}], ...(rgHere() ? [['ripgrep', { rg: rgHere() }]] : [])];
for (const [engine, opt] of engines) test(`search inside files (${engine}): lines around, exact capitals, names, counts, several lines, pages`, async () => {
  const s = (a, p = proj) => searchHere(p, a, opt).then((x) => x.replace(/\n\((?:Skipped|Not searched)[^\n]*/, ''));
  assert.equal(await s({ pattern: 'login' }), 'docs/My Notes.md:1: login here\nsrc/user-service.ts:3: login() {\nsrc/user.test.js:1: login\nsrc/user.test.js:2: Login\nsrc/user.test.js:3: LOGIN', 'not .env, logs and node_modules');
  assert.equal(await s({ pattern: 'login', case_sensitive: true, glob: '*.js' }), 'src/user.test.js:1: login');
  assert.equal(await s({ pattern: 'login', glob: '*.js, *.ts, !*.test.js' }), 'src/user-service.ts:3: login() {');
  assert.equal(await s({ pattern: 'login', output: 'files_with_matches' }), '5 matches in 3 files:\ndocs/My Notes.md\nsrc/user-service.ts\nsrc/user.test.js');
  assert.equal(await s({ pattern: 'login', output: 'count' }), '5 matches in 3 files:\nsrc/user.test.js: 3\ndocs/My Notes.md: 1\nsrc/user-service.ts: 1');
  assert.equal(await s({ pattern: 'return a|import', context: 1 }), 'src/user-service.ts:1: import a\nsrc/user-service.ts-2- export class UserService {\nsrc/user-service.ts-3-   login() {\nsrc/user-service.ts:4:     return a;\nsrc/user-service.ts-5-   }');
  assert.match(await s({ pattern: 'a;|import', context: 1, glob: '*.ts' }), /^src\/user-service\.ts:1: import a/);
  assert.match(await s({ pattern: 'Two|row 7 ', context: 1 }), /big\.txt-9- row 8 hit\n--\nsrc\/a-1-b\.js-1- one/, 'blocks are apart');
  assert.equal(await s({ pattern: 'Service \\{\\n\\s+login', multiline: true }), 'src/user-service.ts:2: export class UserService {\nsrc/user-service.ts:3:   login() {');
  const page = await s({ pattern: 'row', limit: 3 }); assert.match(page, /big\.txt:3: row 2 hit\n…\(matches 1 to 3 of 50, in 1 file\. The next ones: offset 3/); assert.match(page, /Left out: 70 in big\.txt/, 'what one file has more is said');
  assert.match(await s({ pattern: 'row', limit: 3, offset: 3 }), /^big\.txt:4: row 3 hit/);
  assert.equal((await s({ pattern: 'row' }, path.join(proj, 'big.txt'))).split('\n').length, 120, 'one file: all of it');
  assert.match(await s({ pattern: '(?<=return )a' }), /^src\/user-service\.ts:4:/, 'a pattern ripgrep cannot read');
  assert.match(await s({ pattern: 'login(' }), /^src\/user-service\.ts:3: login\(\) \{$/, 'not a regular expression: as it is written');
  assert.match(await s({ pattern: 'user-service' }), /^No matches .*\nFiles with that in their name .*\nsrc\/user-service\.ts$/);
  assert.match(await searchHere(path.join(proj, 'logs'), { pattern: 'login' }, opt), /^a\.log:1: login/, 'an ignored folder, by its path');
  assert.match(await searchHere(proj, { pattern: 'zzz' }, opt), /^No matches for \/zzz\/ in .*\n\((?:Skipped|Not searched)/);
});

const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/sh';
test('the same on SSH, WSL and Docker folders (stand-ins that run the scripts here)', { skip: !fs.existsSync(BASH) && 'no shell here' }, async () => {
  const unix = process.platform === 'win32' ? `/${proj.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}` : proj;
  const run = async (s) => { const r = spawnSync(BASH, ['-c', s]); return { code: r.status, stdout: r.stdout, stderr: String(r.stderr), cut: false }; };
  const h = { run, clip: (x) => x, planEdit: () => ({}), observe() {}, freshness: () => 'fresh', markCreated() {} };
  const all = { wsl: wslTools({ distro: 'U', root: unix }, h), docker: dockerTools({ container: 'c', root: unix, workspaceFolder: unix }, h), ssh: remoteTools(parseRemote(`ssh://t@host${unix}`), h) };
  for (const [k, t] of Object.entries(all)) {
    assert.deepEqual(names(await t.find_files({ pattern: '*.test.js' })), ['src/user.test.js', 'src/deep/er/app.test.js'], `${k}: newest first`);
    assert.deepEqual(names(await t.find_files({ pattern: 'deep', type: 'folder' })), ['src/deep/'], k);
    assert.match(await t.find_files({ pattern: 'userservice' }), /Close to it:\nsrc\/user-service\.ts/, k);
    assert.equal((await t.search_files({ pattern: 'two', context: 1 })), 'src/a-1-b.js-1-one\nsrc/a-1-b.js:2:Two hit\nsrc/a-1-b.js-3-three', `${k}: a name with -1- in it`);
    assert.doesNotMatch(await t.search_files({ pattern: 'two', case_sensitive: true }), /Two hit/, k);
    assert.match(await t.search_files({ pattern: 'login', output: 'count', glob: '*.js' }), /^3 matches in 1 file:\nsrc\/user\.test\.js: 3$/, k);
    assert.match(await t.search_files({ pattern: 'row', limit: 2, offset: 2 }), /^big\.txt:3:row 2 hit\nbig\.txt:4:row 3 hit\n…\(matches 3 to 4 of 50/, k);
  }
});

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8'); const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
const inApp = (() => { const a = app.indexOf('const TOOL_DEFS = {'); return [...app.slice(a, app.indexOf('\n};', a)).matchAll(/^ {2}([a-z_0-9]+): \{/gm)].map((m) => m[1]); })();
test('every tool of the app has its group in the list', () => {
  const all = [...inApp, ...EXTRA_TOOL_DEFS.map((t) => t.name), ...Object.keys(studioToolDefs({})), ...Object.keys(NOTE_TOOL_DEFS), ...Object.keys(VIDEO_TOOL_DEFS), 'listen_to_sound', 'view_chat_image', 'find_images'];
  assert.ok(all.length > 90 && all.includes('find_files')); assert.deepEqual(all.filter((n) => groupOf(n) === 'other'), [], 'add a new tool to TOOL_GROUPS in public/toollist.js');
});

const T = (name, description, more = {}) => ({ name, description, ...more });
const mcp = (name, plugin = '') => ({ source: { kind: 'mcp', name, plugin } });
const SOME = [T('read_file', 'Read a text file. More.', { loaded: true }), T('write_file', 'Create a file.'), T('github_prs', 'x', { hint: 'GitHub PRs' }), T('github_issues', 'Issues.'), T('mcp_docs_get', 'docs (MCP server): Gets a page. More.', mcp('docs')), ...Array.from({ length: 45 }, (_, i) => T(`mcp_big_t${i}`, `big (MCP server): number ${i}.`, mcp('big', 'garden-kit'))), T('water_plants', 'Waters them.', { source: { kind: 'extension', name: 'garden' } }), T('rea_adb_screen', 'A picture of an Android screen.', { source: { kind: 'rea' } }), T('rea_open_binary', 'Opens a program.', { source: { kind: 'rea' } })];
test('the whole list: built in, then plugins, MCP servers, extensions and REA, and what is not there with why', () => {
  const out = toolListing({ tools: SOME, servers: [{ name: 'linear', state: 'needs-auth' }, { name: 'broken', plugin: 'garden-kit', state: 'failed', error: 'spawn x ENOENT' }], off: [T('user_browser', '', { why: 'not set up' }), T('computer', '', { why: 'not in Plan mode' })] });
  assert.match(out, /^You have 53 tools: 4 built in, and 49 from /); assert.match(out, /- read_file \(ready\): Read a text file\n- write_file: Create a file/); assert.match(out, /- github_prs: GitHub PRs\n/);
  assert.match(out, /MCP server "docs" \(1\)\n- mcp_docs_get: Gets a page/); assert.match(out, /MCP server "big" \(from the plugin "garden-kit"\) \(45\): mcp_big_t0, .*find_tool with "all big"/); assert.match(out, /Extension "garden" \(1\)\n- water_plants/); assert.match(out, /REA, Reverse Engineer Anything .*\(2\)\n- rea_adb_screen/);
  assert.match(out, /MCP server "linear": no tools now, the user has to sign in first/); assert.match(out, /"broken" \(from the plugin "garden-kit"\): no tools now, it did not start \(spawn x ENOENT\)/); assert.match(out, /Not available in this chat right now: user_browser \(not set up\); computer \(not in Plan mode\)/);
  const lean = toolListing({ tools: SOME, lean: true }); assert.ok(lean.length < out.length); for (const n of ['read_file', 'github_prs', 'mcp_docs_get', 'water_plants', 'rea_adb_screen']) assert.ok(lean.includes(n), n);
});

test('one part of it: a group, a server, a plugin, REA with a word; anything else stays a search', () => {
  const ask = (q) => toolListing({ tools: SOME, servers: [{ name: 'linear', state: 'off' }], ask: listAsked(q) });
  assert.match(ask('all github'), /^GitHub and other code hosts: 2 tools\n- github_prs.*\n- github_issues/); assert.equal((ask('all big').match(/^- /gm) || []).length, 45); assert.equal((ask('all garden-kit').match(/^- /gm) || []).length, 45);
  assert.match(ask('list all rea android tools'), /1 of 2 tools\n- rea_adb_screen/); assert.match(ask('all linear'), /^MCP server "linear": no tools now, turned off by the user/); assert.equal(ask('all fish'), '');
  for (const q of ['', undefined, 'all', 'list', 'list tools', 'what tools do you have?', 'show me all tools', 'List all available tools.', 'which tools are there']) assert.equal(listAsked(q), '', String(q));
  for (const q of ['make an installer', 'list running processes', 'what is in this folder', 'select:lsp', 'apply_patch, lsp', 'run a server in the background']) assert.equal(listAsked(q), null, q);
  assert.match(moreLike(['mcp_big_t3'], SOME), /45 tools in this group: find_tool with "all big"/); assert.equal(moreLike(['water_plants'], SOME), '');
});

test('other names and arguments for them are understood, and only reading is free', () => {
  for (const n of ['glob', 'find', 'file_search']) assert.equal(TOOL_ALIASES[n], 'find_files'); for (const n of ['grep', 'rg', 'codebase_search']) assert.equal(TOOL_ALIASES[n], 'search_files'); assert.equal(TOOL_ALIASES.list_tools, 'find_tool');
  const defs = ['find_files', 'search_files', 'find_tool'].map((name) => { const i = app.indexOf(`\n  ${name}: {`); const line = app.slice(i + 1, app.indexOf('\n', i + 1)); return { name, ...new Function(`return ({${line}}).${name}`)() }; });
  const fix = (name, args) => repairToolCall({ id: '1', name, args }, defs); const ok = (r, name, args) => { assert.equal(r.error, undefined, r.error); assert.equal(r.name, name); assert.deepEqual(r.args, args); };
  ok(fix('Glob', { pattern: '*.js', path: 'src' }), 'find_files', { pattern: '*.js', path: 'src' }); ok(fix('Grep', { pattern: 'x', '-C': 3, output_mode: 'files_with_matches', head_limit: 5 }), 'search_files', { pattern: 'x', context: 3, output: 'files_with_matches', limit: 5 }); ok(fix('list_tools', {}), 'find_tool', {});
  assert.equal(needsApproval({ name: 'find_files', args: { pattern: 'x' } }, { preset: 'reads', grants: [], inside: () => true }), false); assert.ok(wordsNeedTool('what tools do you have?') && !wordsNeedTool('tell me a joke'));
  for (const s of [app, cli]) assert.match(s, /toolListing\(\{/);
});

test('in a real run the model gets its whole list, with an MCP server and one that does not start, and finds a file', { timeout: 120000 }, async () => {
  const rea = path.join(tmp, 'fake-rea'); fs.mkdirSync(path.join(rea, 'scripts'), { recursive: true }); fs.writeFileSync(path.join(rea, 'package.json'), JSON.stringify({ name: 'rea-agents', version: '0.0.1-test' }));
  const server = (tools) => `import readline from 'node:readline'; readline.createInterface({ input: process.stdin }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } if (m.id === undefined) return; const result = m.method === 'initialize' ? { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 's', version: '1' } } : m.method === 'tools/list' ? { tools: ${JSON.stringify(tools)} } : {}; process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n'); });`;
  fs.writeFileSync(path.join(rea, 'scripts', 'rea.mjs'), server([{ name: 'open_binary', description: 'Opens a program.', inputSchema: { type: 'object', properties: {} } }])); const file = path.join(tmp, 'plants.mjs'); fs.writeFileSync(file, server([{ name: 'water', description: 'Waters the plants.', inputSchema: { type: 'object', properties: {} } }]));
  const said = []; const steps = [{ name: 'find_tool', arguments: {} }, { name: 'find_files', arguments: { pattern: '*.test.js' } }, { name: 'find_tool', arguments: { query: 'all plants' } }];
  const ollama = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const j = b ? JSON.parse(b) : {}; const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/api/tags') return send({ models: [{ name: 'fake:1b', model: 'fake:1b' }] }); if (req.url === '/api/show') return send({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 32768 } }); if (req.url !== '/api/chat') return send({});
    const results = (j.messages || []).filter((m) => m.role === 'tool'); said.push(j); const step = j.tools?.length ? steps[results.length] : null;
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(`${JSON.stringify({ message: { role: 'assistant', content: step ? '' : 'Done.', ...(step ? { tool_calls: [{ function: step }] } : {}) }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true })}\n`);
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  try {
    const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, updateCheck: false, modelsCatalogSync: false, autoTitle: false, customizations: { mcpServers: [{ name: 'plants', command: process.execPath, args: [file] }, { name: 'nothere', command: path.join(tmp, 'no-such-program'), args: [] }] } }));
    const env = { ...process.env, COMEDY_DATA: data, HOME: tmp, USERPROFILE: tmp, REA_AGENTS_DIR: rea, COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_NO_REVEAL: '1', COMEDY_CODEGRAPH_BIN: '', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Fix the code in the project: look at which tools you have first', '--model', 'ollama:fake:1b', '--perm', 'reads'], { cwd: proj, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
    await new Promise((r) => { const t = setTimeout(() => { child.kill(); r(); }, 100000); child.on('exit', () => { clearTimeout(t); r(); }); });
    const got = said.map((j) => (j.messages || []).filter((m) => m.role === 'tool').map((m) => String(m.content))).reduce((a, b) => (b.length > a.length ? b : a), []); assert.ok(got.length >= 3, `${got.length} results\n${log.slice(-1500)}`);
    assert.match(got[0], /You have \d+ tools: \d+ built in, and \d+ from /, got[0].slice(0, 400)); assert.match(got[0], /MCP server "plants" \(1\): mcp_plants_water/); assert.match(got[0], /REA, Reverse Engineer Anything .*rea_open_binary/); assert.match(got[0], /MCP server "nothere": no tools now/); assert.match(got[0], /Files \(\d+\): .*find_files/);
    assert.match(got[1], /2 files named \*\.test\.js .*newest first:\nsrc\/user\.test\.js/); assert.match(got[2], /MCP server "plants": 1 tool\n- mcp_plants_water: Waters the plants/);
  } finally { ollama.close(); ollama.closeAllConnections?.(); }
});
