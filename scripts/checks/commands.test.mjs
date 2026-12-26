// The "/" and "@" menus: one list of commands for the app, the terminal and IDEs (public/commands.js), finding one by
// its name, other names or what it does, what "@" understands and how much of a chat it brings (public/mentions.js),
// and the server's side of it. The last check drives the page in a hidden browser against a made-up project, vault
// and chats. No real data, no AI model. The terminal's and IDEs' side: cli-commands.test.mjs; the docs: commands-docs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMANDS, COMMAND_GROUPS, commandOf, commandsFor, describe, didYouMean, findCommand, groupCommands, isToneTag, namesOf, searchCommands } from '../../public/commands.js';
import { chatText, matching, mentionAt, mentionKind, mentionText, putMention } from '../../public/mentions.js';
import { readCatalog } from '../i18n/build.mjs';
import { findBrowser } from '../../lib/shot.js';
import { buildLaunchArgs, connectCdp } from '../../lib/cdpbrowser.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const names = (list) => list.map((x) => x.c);

test('the list: every name once, every group known, every text of it in the app\'s texts', () => {
  const all = COMMANDS.flatMap(namesOf);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no name twice');
  assert.ok(all.every((n) => /^\/[a-z0-9-]+$/.test(n)));
  const groups = COMMAND_GROUPS.map(([id]) => id);
  const texts = new Set(readCatalog().values());
  for (const x of COMMANDS) {
    assert.ok(groups.includes(x.g), `${x.c}: group ${x.g}`); assert.match(x.in, /^a?t?i?$/, x.c); assert.ok(x.in, x.c);
    for (const t of [x.d, x.next, x.nextT].filter(Boolean)) assert.ok(texts.has(t), `${x.c}: "${t}" is not in scripts/i18n/en.txt`);
    if (x.need) assert.ok(x.next, `${x.c} needs words, so it says which`);
  }
  for (const [, title] of COMMAND_GROUPS) assert.ok(texts.has(title), title);
  assert.equal(groupCommands(COMMANDS).reduce((n, g) => n + g.items.length, 0), COMMANDS.length);
  assert.equal(describe(findCommand('/ocr'), 'terminal').next, 'a picture file'); assert.equal(describe(findCommand('/ocr')).next, '');
});

test('the app does every command its menu shows, and knows none that is not in the list', () => {
  const body = app.slice(app.indexOf('async function runSlash(text)'), app.indexOf('let mentionSeq = 0;'));
  const cases = [...body.matchAll(/case '(\/[a-z0-9-]+)'/g)].map((m) => m[1]);
  const studio = /const m = String\(text \|\| ''\)\.match\(\/\^\\\/\(([a-z|]+)\)/.exec(app)[1].split('|').map((n) => `/${n}`);
  const done = new Set([...cases, ...studio, '/steer', '/inject', '/j', '/hj', '/reload']); // (steering.js, the joke plugin, extCommand)
  for (const x of commandsFor('app')) assert.ok(done.has(x.c), `${x.c} is in the menu but the app does nothing with it`);
  for (const n of [...cases, ...studio]) assert.ok(findCommand(n)?.in.includes('a'), `${n} works in the app but is not in public/commands.js`);
  assert.ok(cases.length > 60);
  // Whatever lists commands reads the list: no second one to keep up to date by hand.
  assert.doesNotMatch(app, /const SLASH\b|TOOL_SKILLS/);
});

test('finding a command: by its name, another name, a word of what it does in any language, and after a slip', () => {
  const a = commandsFor('app');
  assert.equal(names(searchCommands(a, 'ppt'))[0], '/ppt'); assert.deepEqual(names(searchCommands(a, '/slides')), ['/ppt'], 'another name');
  assert.deepEqual(names(searchCommands(a, 'picture')).slice(0, 2).sort(), ['/ocr', '/palette']);
  assert.equal(names(searchCommands(a, 'undo'))[0], '/rewind'); assert.equal(names(searchCommands(a, 'money'))[0], '/cost');
  assert.equal(names(searchCommands(a, 'gambar', { tr: (s) => (s === findCommand('/ocr').d ? 'Baca teks di gambar' : s) }))[0], '/ocr', 'in the language of the app');
  assert.equal(names(searchCommands(a, 'c', { used: { '/cost': 5 } }))[0], '/cost', 'the ones used most come first among equals');
  assert.equal(names(searchCommands(a, 'cost', { used: { '/copy': 50 } }))[0], '/cost', 'never before the name itself');
  assert.deepEqual(searchCommands(a, 'qqqq'), []); assert.equal(searchCommands(a, '').length, a.length);
  for (const [slip, want] of [['/hlep', '/help'], ['/exprot', '/export'], ['/cmopact', '/compact'], ['/retyr', '/retry'], ['/slide', '/ppt']]) assert.equal(names(didYouMean(slip, a))[0], want, slip);
  assert.deepEqual(didYouMean('/qqqqqq', a), []);
  assert.deepEqual(commandOf(' /calc 2+3 '), { name: '/calc', rest: '2+3' });
  // Chinese and Japanese have no spaces: a word of two characters is found anywhere in a description.
  assert.deepEqual(names(searchCommands([{ c: '/ocr', d: '读取附加图片中的文字' }, { c: '/new', d: '开始新对话' }], '图片')), ['/ocr']);
  assert.deepEqual(names(searchCommands([{ c: '/ocr', d: '添付した画像の文字を読み取る' }], '画像')), ['/ocr']);
  // A plugin's or an MCP server's command can have capitals.
  assert.equal(findCommand('/mcp__git__createissue', [{ c: '/mcp__git__CreateIssue' }])?.c, '/mcp__git__CreateIssue'); assert.equal(findCommand('/EXPORT-HTML').c, '/export');
  // Every tone tag the app explains is a word, never an unknown command.
  const tone = /const TONE_TAGS = \{([\s\S]*?)\n\};/.exec(app)[1]; const tags = [...tone.matchAll(/(?:^|[\s,])([a-z]+): '/g)].map((m) => m[1]);
  assert.ok(tags.length > 35); for (const t of tags) assert.ok(isToneTag(`/${t}`), `/${t}`); assert.equal(isToneTag('/compact'), false);
  for (const no of ['/etc/hosts is broken', '/README.md has a typo', '/2026 was good', '/ hello', 'see /calc', '']) assert.equal(commandOf(no), null, no);
});

test('"@": names with spaces, groups by name, and the message around the picked thing stays as it was', () => {
  const at = (t, c) => mentionAt(t, c);
  assert.deepEqual(at('see @src/ap'), { q: 'src/ap', start: 4, quoted: false, spaced: false });
  assert.deepEqual(at('@my fi'), { q: 'my fi', start: 0, quoted: false, spaced: true });
  assert.deepEqual(at('x @"my fi'), { q: 'my fi', start: 2, quoted: true, spaced: false });
  assert.deepEqual(at('@note:"gar').q, 'note:gar');
  for (const no of ['me@example.com', '@ x', '@a  b', 'plain']) assert.equal(at(no), null, no);
  assert.deepEqual(mentionKind('Skill:We'), { kind: 'skill', needle: 'we' }); assert.deepEqual(mentionKind('c:/x'), { kind: '', needle: 'c:/x' });
  assert.equal(mentionText('file', 'a.js'), '@a.js'); assert.equal(mentionText('file', 'my "a".txt'), '@"my a .txt"'); assert.equal(mentionText('chat', 'Trip plan'), '@chat:"Trip plan"');
  const t = 'see @my fi and go'; assert.deepEqual(putMention(t, 10, at(t, 10), '@"my file.txt"'), { text: 'see @"my file.txt" and go', caret: 19 });
  assert.deepEqual(matching(['b/my file', 'my file', 'other', 'a file of my own'], 'my file'), ['my file', 'b/my file', 'a file of my own']);
});

test('"@chat:" brings the whole chat when it fits, else its newest messages whole and a summary of the rest', () => {
  const msgs = (n, words) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i} ${'word '.repeat(words)}`.trim() }));
  const small = chatText({ title: 'Trip', messages: [...msgs(12, 200), { role: 'tool', content: 'a tool said this' }, { role: 'user', content: 'hidden', hidden: true }] }, 60000);
  assert.deepEqual([small.shown, small.total, small.summary], [12, 12, false]); assert.match(small.text, /m0 word/); assert.match(small.text, /m11 word/); assert.doesNotMatch(small.text, /a tool said|hidden/);
  assert.ok(small.text.length > 12 * 900, 'no message is cut (they were, at 600 letters)');
  for (const room of [3000, 12000, 40000]) {
    const big = chatText({ title: 'Trip', messages: msgs(120, 100) }, room);
    assert.ok(big.text.length <= room, `${big.text.length} of ${room}`); assert.equal(big.summary, true); assert.ok(big.shown >= 1 && big.shown < 120);
    assert.match(big.text, /m119 word/); assert.match(big.text, /What the user wrote in them:\n- m0/);
  }
  const kept = chatText({ title: 'Trip', summary: 'They booked a hotel in Rome.', messages: msgs(120, 100) }, 9000);
  assert.match(kept.text, /booked a hotel in Rome/); assert.doesNotMatch(kept.text, /What the user wrote/);
  const huge = chatText({ messages: [{ role: 'user', content: 'x'.repeat(50000) }] }, 6000);
  assert.ok(huge.text.length <= 6000); assert.equal(huge.shown, 1); assert.match(huge.text, /cut short/);
});

// ------------------------------------------------------------------ the server and the page
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-slash-'));
const ws = path.join(tmp, 'project'); const vault = path.join(tmp, 'Garden Vault');
let srv = null; let base = '';
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
test.before(async () => {
  for (const d of [path.join(ws, 'src'), path.join(ws, 'my docs'), path.join(vault, '.obsidian'), path.join(vault, 'DO NOT READ'), path.join(tmp, 'data/sessions'), path.join(tmp, 'obs/obsidian')]) fs.mkdirSync(d, { recursive: true });
  for (let i = 0; i < 46; i++) fs.writeFileSync(path.join(ws, 'src', `part-${i}.js`), 'x');
  for (let i = 0; i < 14; i++) { fs.mkdirSync(path.join(ws, `folder-${i}`)); fs.writeFileSync(path.join(ws, `folder-${i}`, 'a.txt'), 'x'); }
  fs.writeFileSync(path.join(ws, 'my docs', 'Shopping list.txt'), 'milk'); fs.writeFileSync(path.join(ws, 'rose.png'), PNG); fs.writeFileSync(path.join(tmp, 'secret.png'), PNG);
  for (const n of ['Garden plan', 'Roses', 'Roses and lilies', 'Seeds', 'Tools', 'Frost', 'Water']) fs.writeFileSync(path.join(vault, `${n}.md`), `---\ntags: [x]\n---\nAbout ${n}.`);
  fs.writeFileSync(path.join(vault, 'DO NOT READ', 'Diary.md'), 'private');
  fs.writeFileSync(path.join(tmp, 'obs/obsidian/obsidian.json'), JSON.stringify({ vaults: { a: { path: vault, ts: 1 } } }));
  for (let i = 0; i < 13; i++) fs.writeFileSync(path.join(tmp, 'data/sessions', `chat-${i}.json`), JSON.stringify({ id: `chat-${i}`, title: `Trip to city ${i}`, workspace: ws, created: 1, updated: Date.now() - i * 6e4, messages: Array.from({ length: i ? 2 : 400 }, (_, k) => ({ id: `c${i}-${k}`, role: k % 2 ? 'assistant' : 'user', content: `message ${k} ${'words '.repeat(i ? 2 : 80)}` })) }));
  fs.writeFileSync(path.join(tmp, 'data/settings.json'), JSON.stringify({ projectsSeeded: true, projects: [{ id: 'p', name: 'Garden', path: ws }], defaultWorkspace: ws, obsidianVault: vault, loadingScreen: false, updateCheck: false, modelsCatalogSync: false, autoTitle: false, ghostSuggest: false, ollamaUrl: 'http://127.0.0.1:9', skills: [{ name: 'standup', description: 'My daily note', prompt: 'Write $ARGUMENTS as a note.' }] }));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'data'), COMEDY_LEGACY_DATA: path.join(tmp, 'none'), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_PROJECTS_DIR: path.join(tmp, 'proj'), COMEDY_SCRATCH_DIR: path.join(tmp, 'scratch'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  for (let i = 0; i < 150; i++) { if (await fetch(base).then((r) => r.ok, () => false)) return; await sleep(200); }
  throw new Error('the server did not start');
});
test.after(async () => {
  if (srv && srv.exitCode === null) { const gone = new Promise((r) => { srv.once('exit', r); }); srv.kill(); await Promise.race([gone, sleep(5000)]); }
  // The browser and the server let go of their files a moment after they end; what is left then is in the temp folder.
  for (let i = 0; i < 20; i++) { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); return; } catch { await sleep(300); } }
});
const post = (url, body, headers = { 'x-comedy': '1' }) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('the server says how many there are, hands over as many as asked, and gives files as they are', async () => {
  const first = await (await post('/api/fs/files', { workspace: ws, q: '' })).json();
  assert.deepEqual([first.files.length, first.fileCount, first.folders.length, first.folderCount], [30, 62, 10, 16], 'as many as before without asking, and the number there is');
  const more = await (await post('/api/fs/files', { workspace: ws, q: 'part-', files: 40, folders: 3 })).json();
  assert.deepEqual([more.files.length, more.fileCount, more.folderCount], [40, 46, 0]);
  assert.deepEqual((await (await post('/api/fs/files', { workspace: ws, q: 'shopping li' })).json()).files, ['my docs/Shopping list.txt']);
  const raw = await post('/api/fs/bytes', { workspace: ws, path: 'rose.png' });
  assert.equal(raw.status, 200); assert.deepEqual(Buffer.from(await raw.arrayBuffer()), PNG);
  for (const p of ['../secret.png', path.join(tmp, 'secret.png'), 'nope.png', 'src']) assert.equal((await post('/api/fs/bytes', { workspace: ws, path: p })).status, 400, p);
  assert.equal((await post('/api/fs/bytes', { workspace: ws, path: 'rose.png' }, {})).status, 403, 'only for the app itself');
  // A working folder that is gone is never read as the home folder.
  const gone = path.join(tmp, 'gone'); assert.equal((await post('/api/fs/bytes', { workspace: gone, path: 'x.png' })).status, 400);
  assert.deepEqual(await (await post('/api/fs/files', { workspace: gone, q: '' })).json(), { files: [], folders: [], fileCount: 0, folderCount: 0 });
  const notes = await (await fetch(`${base}/api/obsidian/names?q=&limit=5`, { headers: { 'x-comedy': '1' } })).json();
  assert.deepEqual([notes.vault, notes.notes.length, notes.total], ['Garden Vault', 5, 7]);
  assert.equal((await (await fetch(`${base}/api/obsidian/names?q=diary`, { headers: { 'x-comedy': '1' } })).json()).total, 0, 'a DO NOT READ folder stays out');
});

test('the page: both menus, the grey hint, "did you mean", Show more, and what picking something attaches', { timeout: 180000, skip: !findBrowser() && 'no Edge or Chrome here' }, async () => {
  const found = findBrowser(); const profile = path.join(tmp, 'profile');
  const browser = spawn(typeof found === 'string' ? found : found.path || found.exe, buildLaunchArgs({ profileDir: profile, width: 1200, height: 850 }), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let cdp = null;
  try {
    const url = await new Promise((ok, no) => { let e = ''; browser.stderr.on('data', (d) => { e += d; const m = /ws:\/\/\S+/.exec(e); if (m) ok(m[0]); }); setTimeout(() => no(new Error('the browser did not start')), 60000).unref(); });
    cdp = connectCdp(url); await cdp.ready;
    const { targetInfos } = await cdp.send('Target.getTargets');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: targetInfos.find((x) => x.type === 'page').targetId, flatten: true });
    const errors = []; cdp.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails?.exception?.description || e.exceptionDetails?.text), sessionId);
    await cdp.send('Runtime.enable', {}, sessionId); await cdp.send('Page.enable', {}, sessionId);
    const ev = async (js) => { const r = await cdp.send('Runtime.evaluate', { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const until = async (js, what) => { for (let i = 0; i < 300; i++) { const v = await ev(`return ${js}`).catch(() => null); if (v) return v; await sleep(120); } throw new Error(`waited for ${what || js}; the box says ${JSON.stringify(await ev("return document.querySelector('#input')?.value").catch(() => null))}`); };
    const key = async (k, code) => { for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(type === 'keyDown' && k === 'Enter' ? { text: '\r' } : {}) }, sessionId); await sleep(120); };
    const type = async (text, byLetter) => { // the box emptied, then typed in like a person does
      await ev("const i=document.querySelector('#input'); i.focus(); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}))");
      for (const t of byLetter ? [...text] : [text]) { await cdp.send('Input.insertText', { text: t }, sessionId); if (byLetter) await sleep(70); }
      await sleep(350);
    };
    const open = "!document.querySelector('#slash-menu').classList.contains('hidden')";
    const rows = () => ev(`return ${open} ? [...document.querySelectorAll('#slash-menu .m-item')].map((x) => x.dataset.cmd || x.dataset.mval || (x.dataset.more ? 'more:' + x.dataset.more : 'send')) : null`);
    const box = () => ev("return document.querySelector('#input').value"); const hint = () => ev("return document.querySelector('#input-mirror .mhint')?.textContent || ''");
    const chips = () => ev("return [...document.querySelectorAll('#attachments .attach-chip')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim())");
    // What picking something with Enter or a click leaves in the box (a busy PC takes its time).
    const boxIs = async (want) => { await until(`document.querySelector('#input').value === ${JSON.stringify(want)}`, `"${want}" in the box`); };
    const count = (k) => ev(`return document.querySelectorAll('#slash-menu [data-mtype="${k}"]').length`);

    await cdp.send('Page.navigate', { url: base }, sessionId);
    await until("document.querySelector('#input') && document.querySelector('#model-label')?.textContent && !document.querySelector('#boot')?.offsetParent", 'the app');
    // Opening its first chat empties the box, and on a busy PC that comes later than the page itself.
    await until("document.querySelector('#starters').children.length", 'the first chat'); await sleep(2500);

    // "/": everything, in groups
    await type('/'); const all = await rows();
    for (const x of commandsFor('app')) assert.ok(all.includes(x.c), `${x.c} is in the menu`); assert.ok(all.includes('/standup'), 'saved prompts too');
    assert.ok(await ev("return document.querySelectorAll('#slash-menu .m-group').length") >= COMMAND_GROUPS.length);
    await type('/slides'); assert.deepEqual(await rows(), ['/ppt']);
    // One that needs more words waits in the box, with a hint that goes away as soon as you type
    await type('/calc'); await key('Enter', 13); await boxIs('/calc '); await until("document.querySelector('#input-mirror .mhint')"); assert.equal(await hint(), findCommand('/calc').next);
    await cdp.send('Input.insertText', { text: '2' }, sessionId); await boxIs('/calc 2'); await until("!document.querySelector('#input-mirror .mhint')", 'the hint to go away');
    await type('/standup'); await key('Enter', 13); await boxIs('/standup '); // a prompt with $ARGUMENTS in it waits for them
    // Unknown: nothing is sent, the likely ones are offered and keep what was typed after the name
    await type('/cmopact the plan'); await key('Enter', 13); await until(open, '"did you mean"'); assert.deepEqual(await rows(), ['/compact', 'send']); assert.equal(await box(), '/cmopact the plan');
    await key('Enter', 13); await boxIs('/compact the plan');
    await type('/vim'); await key('Enter', 13); await until(open, 'the note about /vim'); assert.deepEqual(await rows(), ['send'], 'a command of the terminal only');
    assert.equal(await ev("return document.querySelectorAll('#messages .msg').length"), 0, 'nothing was sent');
    // The MCP servers' prompts are read again every 30 seconds: an answer that comes late never closes the note
    await ev("window.realFetch = window.fetch; window.realNow = Date.now; window.late = 0; Date.now = () => window.realNow() + 60000; window.fetch = async (u, o) => { if (!String(u).includes('/api/mcp/prompts')) return window.realFetch(u, o); await new Promise((r) => setTimeout(r, 1500)); window.late++; return new Response(JSON.stringify({ prompts: [{ server: 'garden', name: 'plan', description: 'A plan' }] }), { headers: { 'content-type': 'application/json' } }); }");
    await type('/vim'); await key('Enter', 13); await until(open, 'the note about /vim again'); await until('window.late > 0', 'the late answer'); await sleep(300); assert.deepEqual(await rows(), ['send'], 'the note stays');
    await ev("window.fetch = window.realFetch; Date.now = window.realNow");

    // "@": every group with its number, five chats at a time
    await type('@'); await until(`${open} && document.querySelector('#slash-menu [data-mtype=chat]')`);
    assert.deepEqual([await count('chat'), await count('file'), await count('folder'), await count('note')], [5, 10, 5, 5]);
    for (const n of [10, 13]) { await ev("document.querySelector('#slash-menu [data-more=chat]').click()"); await until(`document.querySelectorAll('#slash-menu [data-mtype=chat]').length === ${n}`, `${n} chats`); }
    assert.equal(await ev("return document.querySelector('#slash-menu [data-more=chat]')"), null, 'no Show more when all are there');
    // A name with spaces, letter by letter; the sentence goes on after it without the menu
    await type('@shopping li', true); await until("document.querySelectorAll('#slash-menu .m-item').length === 1"); assert.deepEqual(await rows(), ['my docs/Shopping list.txt']); await key('Enter', 13); await until("document.querySelector('#attachments .attach-chip')");
    assert.equal(await box(), '@"my docs/Shopping list.txt" '); for (const c of 'and') { await cdp.send('Input.insertText', { text: c }, sessionId); await sleep(60); } await until(`!(${open})`, 'the menu to close'); assert.equal(await rows(), null);
    await type('@rose'); await until("document.querySelector('#slash-menu [data-mval=\"rose.png\"]')"); await ev("document.querySelector('#slash-menu [data-mval=\"rose.png\"]').click()"); await until("document.querySelector('#attachments .attach-chip img')", 'the picture');
    await type('@note:gard'); await until(`${open} && document.querySelector('#slash-menu [data-mtype=note]')`); await key('Enter', 13); await until("[...document.querySelectorAll('#attachments .attach-chip')].some((x) => /note:Garden plan/.test(x.innerText))", 'the note');
    await type('@chat:city 0'); await until(`${open} && document.querySelector('#slash-menu [data-mtype=chat]')`); await key('Enter', 13); await until("[...document.querySelectorAll('#attachments .attach-chip')].some((x) => /chat:Trip to city 0/.test(x.innerText))", 'the chat');
    assert.ok((await chips()).some((x) => /chat:Trip to city 0 · the newest \d+ of 400 messages, the rest summarized/.test(x)), JSON.stringify(await chips()));

    // What you write after a picked name is your sentence: it doesn't open the menu again, though a note is called that
    await type('@note:Roses'); await until(`${open} && document.querySelector('#slash-menu [data-mtype=note]')`); await ev("document.querySelector('#slash-menu [data-mval=\"Roses.md\"]').click()"); await boxIs('@note:Roses ');
    for (const c of 'and') { await cdp.send('Input.insertText', { text: c }, sessionId); await sleep(80); } await sleep(700); assert.equal(await rows(), null);
    // Asking for a kind and a space: the list stays
    await type('@skill:', true); await until(open, 'the list for @skill:'); await cdp.send('Input.insertText', { text: ' ' }, sessionId); await sleep(700); assert.ok(await rows());

    // The Skills page: the same list, with a search
    await type('/skills'); await key('Enter', 13); await until("document.querySelector('#sk-find')");
    const page = await ev("return [...document.querySelectorAll('#modal [data-sk]')].map((x) => x.dataset.sk)");
    for (const x of commandsFor('app')) assert.ok(page.includes(x.c), `${x.c} is on the Skills page`);
    await ev("const f=document.querySelector('#sk-find'); f.value='picture'; f.dispatchEvent(new Event('input',{bubbles:true}))");
    assert.deepEqual((await ev("return [...document.querySelectorAll('#modal [data-sk]:not(.hidden)')].map((x) => x.dataset.sk)")).sort(), ['/ocr', '/palette', '/ratio']);
    await ev("document.querySelector('#modal [data-x=new]').click()"); await until("document.querySelector('#k-prompt')");
    assert.equal(await ev("const b=document.querySelector('#k-prompt'); b.value='Translate to French'; b.selectionStart=b.selectionEnd=9; document.querySelector('#modal [data-x=args]').click(); return b.value"), 'Translate $ARGUMENTS to French');
    await ev("document.querySelector('#k-prompt').value=''; document.querySelector('#modal [data-x=back]').click()"); await until("document.querySelector('#modal [data-x=close]')"); await ev("document.querySelector('#modal [data-x=close]').click()");

    // Typing on and pressing Enter before the list has caught up is not a pick from the old list
    await type('@rose'); await until("document.querySelector('#slash-menu [data-mval=\"rose.png\"]')");
    await ev("const i=document.querySelector('#input'); i.setRangeText(' please fix', i.value.length, i.value.length, 'end'); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
    await sleep(300); assert.doesNotMatch(await box(), /rose\.png/);
    assert.deepEqual(errors, []);
  } finally { try { await cdp?.send('Browser.close'); } catch { /* closing */ } cdp?.close(); browser.kill(); await sleep(400); }
});
