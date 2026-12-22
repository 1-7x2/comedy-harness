// What makes the start and the messages quick keeps its promises: other programs answer in the background as they do at
// once (lib/ask.js), a page file is only sent again when it changed, the page comes before the saved keys are read and
// everything else after, a message's words mean what they always meant (public/plugins/intents.js), and the copy of the
// folder at a turn's start, which undo needs, is right although the turn no longer waits for it (lib/snapshots.js,
// afterTurnStart in server.js). Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-start-'));
const home = path.join(tmp, 'home'); fs.mkdirSync(path.join(home, '.comedy'), { recursive: true });
// Nothing here touches the real data, vault, IDEs or models.
Object.assign(process.env, { COMEDY_DATA: path.join(tmp, 'data'), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', USERPROFILE: home, HOME: home });
// macOS and Linux keep saved keys with a program of their own: a stand-in for it, first on the path, so the real key
// ring is never asked or changed. It takes a while to find a key, as the real one may.
if (process.platform !== 'win32') {
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin); const js = path.join(bin, 'keyring.mjs');
  fs.writeFileSync(js, `import fs from 'node:fs'; const args = process.argv.slice(2); const file = ${JSON.stringify(path.join(tmp, 'keyring.json'))};
const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }; const keep = (id, v) => fs.writeFileSync(file, JSON.stringify({ ...load(), [id]: v })); const next = (word) => args[args.indexOf(word) + 1];
let said = ''; for await (const d of process.stdin) said += d;
if (args[0] === '-i') { const [, id, v] = /-a (\\S+) -w (\\S+)/.exec(said); keep(id, v); } else if (args[0] === 'store') keep(next('account'), said.trim());
else if (args[0] === 'find-generic-password' || args[0] === 'lookup') { await new Promise((r) => setTimeout(r, 1500)); const v = load()[next(args[0] === 'lookup' ? 'account' : '-a')]; if (v) console.log(v); else process.exitCode = 1; } else process.exitCode = 1;
`);
  for (const name of ['security', 'secret-tool']) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
}
const { ask, askAll, answered } = await import('../../lib/ask.js'); const { seal } = await import('../../lib/secrets.js');
const hasGit = spawnSync('git', ['--version'], { windowsHide: true }).status === 0; const noGit = { skip: !hasGit && 'git is not on PATH' };
const children = []; let srv = null;
after(async () => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } srv?.stopMcp(); srv?.stopRea(); await new Promise((r) => setTimeout(r, 200)); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* busy */ } });
const node = (code) => ({ file: process.execPath, args: ['-e', code] });
const folder = (name, files) => { const dir = path.join(tmp, name); for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); } return dir; };
const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`part${i % 9}/file${i}.txt`, `file ${i}\n`.repeat(20)]));

test('other programs give the same answers in the background, and nothing stands still meanwhile', async () => {
  const look = () => [ask(node('console.log(1+1)')), ...askAll([node('setTimeout(()=>console.log(7),300)'), node('console.error(8);process.exit(3)')]), ask({ file: 'comedy-no-such-program' })].map((r) => [r.status, r.stdout.trim(), r.stderr.trim()]);
  const want = look(); assert.deepEqual(want, [[0, '2', ''], [0, '7', ''], [3, '', '8'], [null, '', '']]);
  let turns = 0; const beat = setInterval(() => turns++, 10); const got = await answered(look); clearInterval(beat);
  assert.deepEqual(got, want); assert.ok(turns > 10, `this process went on ${turns} times while they ran`);
  // The same question twice at the same time is asked once; the function's own errors come through; a late one is given up.
  const count = path.join(tmp, 'asked'); const once = () => ask(node(`require('fs').appendFileSync(${JSON.stringify(count)},'x')`)).status;
  assert.deepEqual(await Promise.all([answered(once), answered(once), answered(once)]), [0, 0, 0]); assert.equal(fs.readFileSync(count, 'utf8'), 'x');
  await assert.rejects(answered(() => { ask(node('')); throw new Error('its own'); }), /its own/);
  assert.equal(await answered(() => ask({ ...node('setTimeout(()=>{},20000)'), timeout: 300 }).status), null);
  // A function that keeps the stop to itself (try … catch) still gets the answer on its next round.
  assert.equal(await answered(() => { let v = 'none'; try { v = ask(node('console.log(5)')).stdout.trim(); } catch { /* left at none */ } return v; }), '5');
});

test('the page comes first, everything else once the saved keys are read; a page file is only sent again when it changed', async () => {
  const data = path.join(tmp, 'data-server'); fs.mkdirSync(data, { recursive: true }); const [sealed] = await seal(['sk-only-for-this-check-4321']);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ apiKeys: { openai: sealed } }));
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port) } }); children.push(child);
  let said = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said += d; });
  const at = `http://127.0.0.1:${port}`; const H = { 'x-comedy': '1', 'content-type': 'application/json' }; const get = async (p, headers = {}) => fetch(at + p, { headers: { ...H, ...headers } });
  let page = null; for (const end = Date.now() + 30000; !page && Date.now() < end;) { try { page = await get('/style.css'); } catch { await new Promise((r) => setTimeout(r, 15)); } }
  assert.equal(page?.status, 200, said); assert.doesNotMatch(said, /is live/, 'the page didn’t wait for the keys');
  assert.match(JSON.stringify((await (await get('/api/settings')).json()).keys), /4321"/, 'the first answer about the settings already knows the key itself, not its sealed form');
  // The first list of this PC's programs may still be on its way (pc=0 doesn't wait for it); without that it is there.
  assert.equal((await get('/api/info?pc=0')).status, 200); assert.ok((await (await get('/api/info')).json()).pc?.node);
  for (const f of ['/app.js', '/style.css', '/fast.wasm']) {
    const file = fs.readFileSync(path.join(ROOT, 'public', f)); const a = await get(f); const tag = a.headers.get('etag');
    assert.ok(file.equals(Buffer.from(await a.arrayBuffer())), f); assert.equal(a.headers.get('cache-control'), 'no-cache', f); assert.match(tag, /^"[\w-]{27}"$/, f);
    const b = await get(f, { 'if-none-match': tag }); assert.deepEqual([b.status, (await b.arrayBuffer()).byteLength, b.headers.get('etag')], [304, 0, tag], f);
    const c = await get(f, { 'if-none-match': '"an older one"' }); assert.deepEqual([c.status, (await c.arrayBuffer()).byteLength], [200, file.length], f);
  }
  const html = await get('/'); const text = await html.text(); assert.equal(html.headers.get('cache-control'), 'no-store'); assert.equal(html.headers.get('etag'), null); assert.ok(html.headers.get('content-security-policy'));
  // Going back to the page, the browser would take its files from its copies without asking: it is loaded again, before any of them.
  assert.ok(text.indexOf("type === 'back_forward') location.reload()") > 0 && text.indexOf("type === 'back_forward') location.reload()") < text.search(/<(?:link|script)[^>]*(?:href|src)=/), 'first in the page');
  assert.equal((await get('/vendor/katex.min.css')).headers.get('cache-control'), 'max-age=86400');

  // A turn starts: its copy is only asked for, and a tool that changes a file right after it still comes after it.
  if (!hasGit) return;
  const ws = folder('route', { ...many(80), 'first.txt': 'as it was\n' }); const turn = { chat: 'route-1', id: 'm1' }; const post = async (p, body) => (await fetch(at + p, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
  assert.deepEqual(await post('/api/snapshots/turn', { sessionId: 'route-1', ws, turn: 'm1', phase: 'start', wait: false }), { ok: true, started: true });
  const wrote = await post('/api/tools/edit_file', { args: { path: 'first.txt', old_string: 'as it was', new_string: 'changed' }, workspace: ws, sessionId: 'route-1', preset: 'all', confirmed: true, turn: { ...turn, asked: 'change first.txt' } }); assert.equal(fs.readFileSync(path.join(ws, 'first.txt'), 'utf8'), 'changed\n', JSON.stringify(wrote));
  assert.equal((await post('/api/snapshots/turn', { sessionId: 'route-1', ws, turn: 'm1', phase: 'end' })).ok, true);
  const net1 = await (await get('/api/snapshots/net?sessionId=route-1&turn=m1')).json(); assert.deepEqual(net1.files.map((f) => `${f.status} ${f.relPath}`), ['modified first.txt'], 'the copy has the file as it was');
});

test('settings from an older version are brought up to date in one step: who reads them meanwhile finds them whole', () => {
  const dir = path.join(tmp, 'data-old'); const file = path.join(dir, 'settings.json'); const report = path.join(tmp, 'seen.json'); fs.mkdirSync(dir);
  const old = JSON.stringify({ ollamaUrl: 'http://127.0.0.1:9', model: { provider: 'ollama', name: 'mine:latest' } });
  // Every writing leaves its file empty for a moment: what does another program find in settings.json just then? And with
  // inUse, Windows refuses to replace the file, as it does while another program has it open.
  const spy = (inUse) => `import fs from 'node:fs'; const { writeFileSync: write, renameSync: rename } = fs; const seen = []; const pause = new Int32Array(new SharedArrayBuffer(4));
fs.writeFileSync = (f, ...a) => { if (/settings\\.json/.test(f)) { write(f, '', a[1]); seen.push(fs.readFileSync(${JSON.stringify(file)}, 'utf8')); } return write(f, ...a); };
fs.renameSync = (a, b) => { const refused = ${inUse} && /settings\\.json$/.test(b); for (let i = 0; ; i++) try { if (refused) throw Object.assign(new Error('in use'), { code: 'EPERM' }); return rename(a, b); } catch (e) { if (refused || i > 60) throw e; Atomics.wait(pause, 0, 0, 25); } };
process.on('exit', () => write(${JSON.stringify(report)}, JSON.stringify(seen)));`;
  const start = (inUse) => {
    fs.writeFileSync(file, old); const r = ask({ file: process.execPath, args: ['--import', `data:text/javascript,${encodeURIComponent(spy(inUse))}`, path.join(ROOT, 'cli.js'), 'models', '--json'], timeout: 60000, env: { ...process.env, COMEDY_DATA: dir } });
    assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(fs.readFileSync(report, 'utf8')), [old]); assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], 'nothing is left beside it');
    return fs.readFileSync(file, 'utf8');
  };
  const now = JSON.parse(start(false)); assert.deepEqual([now.model.name, now.projectsSeeded], ['mine:latest', true]); if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'only you can read it');
  assert.equal(start(true), old, 'it stays as it was');
});

test('what can change a file waits for the copy at the turn’s start, and doesn’t run when Stop was pressed meanwhile', noGit, async (t) => {
  // A hook of the user's before every tool: an address here (a command starts so slowly that the copy would be done anyway).
  let copied = null; const calls = []; const hook = http.createServer((q, r) => { calls.push(copied); r.end('{}'); }); await new Promise((r) => hook.listen(0, '127.0.0.1', r)); t.after(() => hook.close());
  fs.writeFileSync(path.join(home, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ url: `http://127.0.0.1:${hook.address().port}/` }] } }));
  process.env.COMEDY_NO_LISTEN = '1'; srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href); await srv.ready; const { turnChanges } = await import('../../lib/snapshots.js');
  const changes = async (chat) => { assert.equal((await srv.snapshotTurn(chat, ws, 'm1', 'end')).skipped, false); return (await turnChanges(chat, 'm1')).map((c) => [path.basename(c.path), c.existed, String(c.before ?? '')]); };
  const ws = folder('gate', { ...many(60), 'a.txt': 'old' });
  srv.snapshotTurn('gate-1', ws, 'm1', 'start'); await srv.afterTurnStart(ws); fs.writeFileSync(path.join(ws, 'a.txt'), 'new'); assert.deepEqual(await changes('gate-1'), [['a.txt', true, 'old']]);
  // Another way to write the same folder is the same folder.
  srv.snapshotTurn('gate-2', ws, 'm1', 'start'); await srv.afterTurnStart(path.join(ws, 'part1', '..')); fs.writeFileSync(path.join(ws, 'a.txt'), 'newer'); assert.deepEqual(await changes('gate-2'), [['a.txt', true, 'new']]);
  // Commands (a guide's too: they go the same way) and hooks.
  srv.snapshotTurn('gate-3', ws, 'm1', 'start'); const ran = await srv.tools.run_command({ command: `node -e "require('fs').writeFileSync('b.txt','1')"` }, ws, { sessionId: 'gate-3', turn: { chat: 'gate-3', id: 'm1' }, preset: 'all' }); assert.ok(fs.existsSync(path.join(ws, 'b.txt')), JSON.stringify(ran)); assert.deepEqual(await changes('gate-3'), [['b.txt', false, '']]);
  fs.writeFileSync(path.join(ws, 'a.txt'), 'by the user'); copied = false; srv.snapshotTurn('gate-4', ws, 'm1', 'start').then(() => { copied = true; }); assert.equal((await srv.runHooks('PreToolUse', { session_id: 'gate-4', tool_name: 'read_file', tool_input: {} }, ws)).ran, 1); assert.deepEqual(calls, [true], 'the hook was called once, after the copy');
  // Stop.
  const ac = new AbortController(); const copy = srv.snapshotTurn('gate-5', ws, 'm1', 'start'); const late = srv.afterTurnStart(ws, ac.signal); ac.abort(); await assert.rejects(late, { name: 'AbortError' }); await copy;
  await srv.afterTurnStart(ws, ac.signal); await srv.afterTurnStart(''); // (no copy being taken: nothing to wait for)
});

test('a folder’s copy: the same as one made from nothing after every change, and without Git when nothing changed', noGit, async () => {
  const load = async (name, data) => { const m = await import(`../../lib/snapshots.js?${name}`); m.configureSnapshots({ dataDir: path.join(tmp, data) }); return m; };
  const ws = folder('copy', { 'a.txt': 'aaaa', 'b/b.txt': 'bbbb', 'b/deep/c.txt': 'cccc', '.gitignore': '*.log\n', 'x.log': 'left out' }); const at = (f) => path.join(ws, f); const app = await load('app', 'copies'); let n = 0;
  const right = async (what) => { const fresh = await load(`fresh${++n}`, `fresh-${n}`); const [a, b] = await Promise.all([app.captureSnapshot(ws), fresh.captureSnapshot(ws)]); assert.ok(a?.tree, what); assert.deepEqual([a.tree, a.count, a.skipped], [b.tree, b.count, b.skipped], what); return a.tree; };
  const withoutGit = async (m) => { const was = process.env.PATH; process.env.PATH = path.join(tmp, 'empty'); try { return (await m.captureSnapshot(ws))?.tree; } finally { process.env.PATH = was; } };
  const first = await right('the first one'); await new Promise((r) => setTimeout(r, 80)); assert.equal((await app.captureSnapshot(ws)).tree, first);
  assert.equal(await withoutGit(app), first, 'nothing changed: Git isn’t asked'); assert.equal(await withoutGit(await (async () => { const m = await load('second', 'copies'); m.gitAvailable(); return m; })()), first, 'nor by the terminal, or after a new start');
  const seen = new Set([first]); const changed = async (what) => { const t = await right(what); assert.ok(!seen.has(t), what); seen.add(t); };
  fs.writeFileSync(at('a.txt'), 'AAAA'); await changed('other letters, as many as before'); fs.writeFileSync(at('a.txt'), 'BBBB'); await changed('and at once again'); const quick = await withoutGit(app); assert.ok(quick === undefined || quick === [...seen].at(-1), 'changed a moment ago: Git is asked again, or it is this one, never an older one');
  fs.writeFileSync(at('new.txt'), 'new'); await changed('a new file'); fs.renameSync(at('new.txt'), at('b/new.txt')); await changed('moved'); fs.rmSync(at('b/deep/c.txt')); await changed('a file gone');
  fs.writeFileSync(at('.gitignore'), '*.log\nb/new.txt\n'); await changed('left out from now on'); fs.writeFileSync(at('.gitignore'), ''); await changed('nothing left out any more');
  // The clean-up of old data took the whole store away: the next copy makes it again.
  await new Promise((r) => setTimeout(r, 80)); const last = (await app.captureSnapshot(ws)).tree; const store = app.shadowDirFor(ws); fs.renameSync(store, `${store}-gone`); const again = await app.captureSnapshot(ws); assert.equal(again.tree, last); assert.equal(spawnSync('git', ['--git-dir', store, 'cat-file', '-t', again.tree], { encoding: 'utf8', windowsHide: true }).stdout.trim(), 'tree');
  const set = spawnSync('git', ['--git-dir', store, 'config', '--list'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } }).stdout; for (const line of ['core.bare=false', 'core.autocrlf=false', 'core.quotepath=false', 'core.longpaths=true', 'gc.auto=0']) assert.ok(set.split(/\r?\n/).includes(line), `${line} in\n${set}`);
});

test('a turn that can’t end in a question about a pull request ends without waiting for Git; the others ask it as before', async () => {
  // The page's files as copies whose addresses ("/prflow.js") lead to files.
  const from = path.join(ROOT, 'public'); const to = path.join(tmp, 'page'); const link = (p) => pathToFileURL(p.startsWith('/lib/') ? path.join(ROOT, p) : path.join(to, p)).href;
  for (const f of fs.readdirSync(from, { recursive: true }).filter((x) => /\.js$/.test(x) && !x.startsWith('vendor'))) { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.writeFileSync(path.join(to, f), fs.readFileSync(path.join(from, f), 'utf8').replace(/\bfrom '(\/[^']+\.js)'/g, (_, p) => `from '${link(p)}'`)); }
  const { createFinishCards } = await import(link('/finishcards.js')); const info = { isRepo: true, root: 'C:/repo', branch: 'add-feature', base: 'main', onDefault: false, pushed: false, remote: 'https://github.com/x/y.git' };
  let answer = null; let looks = 0; let drawn = 0; const s = { id: 'c1', workspace: 'C:/repo', mode: 'agent', model: {}, messages: [{ role: 'user', content: 'fix the bug' }] }; const run = { ac: new AbortController() }; const none = () => {};
  const { askAboutPr } = createFinishCards({ api: (p) => (p.startsWith('/api/git/branch-info') ? (looks++, new Promise((r) => { answer = r; })) : Promise.resolve({})), state: { current: s }, renderHeader: () => drawn++, lastUserMsg: () => s.messages[0], userWords: (m) => m.content, waitFor: async (_s, tc) => tc.args.options[1], uid: () => 'x', appendMessageEl: none, cardAnchor: none, esc: String, ic: none, previewOf: none, scheduleUpdate: none, touch: none });
  const wrote = [{ name: 'write_file', args: { path: 'a.txt' }, ok: true }]; const turn = () => new Promise((r) => setTimeout(r, 20));
  assert.equal(await askAboutPr(s, run, []), null, 'no file changed'); assert.equal(await askAboutPr({ ...s, mode: 'chat' }, run, wrote), null, 'Chat mode'); assert.equal(looks, 1); answer(info); await turn(); assert.equal(drawn, 1, 'the branch’s name follows');
  let ended = null; const asks = askAboutPr(s, run, wrote).then((r) => { ended = r || 'nothing'; }); await turn(); assert.equal(ended, null, 'it waits for the branch'); answer(info); await asks; assert.deepEqual([ended.choice, ended.info.branch, s.messages.at(-1).toolName], [1, 'add-feature', 'ask_user']);
  const main = askAboutPr(s, run, wrote); await turn(); answer({ ...info, onDefault: true }); assert.equal(await main, null, 'on main there is nothing to ask');
});

test('a message’s words are found as when every rule is tried on every message', async () => {
  // A copy of the file without the quick look before each rule, and with its word lists for the made-up messages.
  const file = path.join(ROOT, 'public', 'plugins', 'intents.js'); const src = fs.readFileSync(file, 'utf8'); const quick = 'return r.rough.test(text);'; assert.equal(src.split(quick).length, 2);
  const slow = path.join(tmp, 'intents-slow.mjs'); fs.writeFileSync(slow, `${src.replace(quick, 'return true;').replace(/from '(\.[^']+)'/g, (_, p) => `from '${pathToFileURL(path.resolve(path.dirname(file), p)).href}'`)}\nexport const WORDS = LEX;\n`);
  const [now, plain] = [await import(pathToFileURL(file).href), await import(pathToFileURL(slow).href)];
  let seed = 4321; const int = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 4294967296) * n); }; const pick = (l) => l[int(l.length)];
  // One way to write each word: the first of every choice, the endings left open filled in.
  const words = Object.values(plain.WORDS).flatMap((l) => Object.values(l).flatMap((w) => w.split('|'))).map((w) => w.replace(/\[([^\]])[^\]]*\]/g, '$1').replace(/[()?~\\]/g, '')).filter(Boolean); assert.ok(words.length > 900, `${words.length} words`);
  const extra = ['the', 'please', 'app.js', '2d6', 'x²', '…', '?', '！', '\n', 'İ', 'ß', 'fotos', '-', '(', '“']; let hits = 0;
  for (let i = 0; i < 1200; i++) {
    const text = Array.from({ length: 1 + int(6) }, () => { const w = int(5) ? pick(words) : pick(extra); return int(9) ? w : w.toUpperCase() + pick(['s', 'en', '']); }).join(pick([' ', ' ', '  ', '', ', ']));
    assert.deepEqual([now.intentText(text), now.intentLang(text)], [plain.intentText(text), plain.intentLang(text)], JSON.stringify(text)); if (now.intentLang(text)) hits++;
  }
  assert.ok(hits > 600, `${hits} messages had words of another language`);
});
