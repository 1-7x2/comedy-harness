// The message box and around it: how old a chat is (months, then years), today's date only when an answer may need it, /j
// anywhere in a message, one pin for everything, models taken off "Recently used", Strata that starts when it is used,
// and roadmap 46 to 52 (dropped folders, ↑, copying pictures, cut text, scanned PDFs, corner messages, button words).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ageOf, monthsBetween, SHORT_UNIT } from '../../public/age.js';
import { findJokeTags } from '../../public/tonetag.js';
import { needsDate, smallTalk, dateNote } from '../../public/datenote.js';
import { cutText, cutNote, MAX_TEXT } from '../../public/cuttext.js';
import { createNotices, recentHtml, KEPT } from '../../public/notices.js';
import { pictureName } from '../../public/picacts.js';
import { buildAttachmentParts } from '../../public/wire.js';
import { jokeTag, readMessage } from '../../public/plugins/index.js';
import { createEngineWake, startsWithApp } from '../../lib/enginewake.js';
import { findFolder } from '../../lib/findfolder.js';
import { drawPages, scannedPdf, readDocument, countPages, NO_PAGES } from '../../lib/pdfpages.js';
import { usesStrata } from '../comedy-agent/strata.mjs';
import { installService } from '../comedy-agent/install-service.mjs';
import { saveConfig } from '../comedy-agent/config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-msgbox-')); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const WIN = process.platform === 'win32'; const DAY = 86400000;
const T = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[i]);

// ------------------------------------------------------------------ the messages
test('a chat is weeks old for less than a month, then months, then years', () => {
  const now = new Date(2026, 11, 17, 12).getTime(); const ago = (days) => ageOf(now - days * DAY, now).join(' ');
  assert.deepEqual([0, 0.5, 2, 9, 29].map(ago), ['0 minute', '12 hour', '2 day', '1 week', '4 week']);
  assert.deepEqual([30, 32, 63, 340, 364].map(ago), ['1 month', '1 month', '2 month', '11 month', '11 month']);
  assert.deepEqual([365, 366, 729, 800].map(ago), ['1 year', '1 year', '1 year', '2 year']);
  assert.equal(monthsBetween(new Date(2026, 10, 17, 13), new Date(2026, 11, 17, 12)), 0, 'an hour short of a month');
  assert.equal(monthsBetween(new Date(2026, 0, 31), new Date(2026, 2, 1)), 1); assert.equal(SHORT_UNIT.month, 'mo');
  assert.deepEqual(ageOf(now + 5000, now), [0, 'minute'], 'a clock that is a little off');
});

test('today’s date is left out of greetings and small talk, and says it is not from the user', () => {
  for (const t of ['hi', 'Hi!', 'hey Claude', 'how are you today?', 'thanks', 'ok', 'lol', 'hola, ¿qué tal?', 'oi, tudo bem?', 'Bonjour, ça va ?', 'привет, как дела?', 'Hallo, wie geht’s?', 'halo, apa kabar?', '你好', 'おはようございます', '안녕하세요', '👋']) {
    assert.equal(smallTalk(t), true, t); assert.equal(needsDate(t), false, t); assert.equal(needsDate(t, { chat: true }), false, t);
  }
  for (const t of ['tell me a joke', 'write a poem about cats', 'buatkan puisi tentang kucing']) { assert.equal(needsDate(t, { chat: true }), false, t); assert.equal(needsDate(t), true, 'work on files may need it'); }
  for (const t of ['what day is it?', 'who is the president of France?', 'how old is Tom Hanks', 'what is the latest Node version', '今天星期几？', 'hari ini hari apa', 'quel jour sommes-nous ?', 'wann ist Ostern?', '오늘 무슨 요일이야?', 'cats in 2026']) assert.equal(needsDate(t, { chat: true }), true, t);
  assert.match(dateNote(new Date(2026, 11, 17)), /^\[From Comedy Harness, not typed by the user: today is Thu Dec 17 2026\..*don't mention it/);
  const app = read('public/app.js'); assert.ok(!app.includes('[Today: ${'), 'not as if the user had typed it');
  assert.match(app, /s\.subagent \|\| s\.automation \|\| needsDate\(said, \{ chat: talk \}\)/);
});

test('/j counts anywhere in a message, also straight after a word, and never in a path, code or a command', () => {
  const yes = ['/j knock knock', 'why did the chicken cross the road /j', 'why did the chicken /j cross the road', 'tell me one (/hj)', 'lol /J.', 'my cat is a lawyer/j', 'my cat is a lawyer!/j', 'my cat is a lawyer 😂/j', '❤️/j', '猫は弁護士です/j', '/j猫は弁護士', 'мой кот юрист/j', 'ok /srs/j', 'he said “hi”/j', 'a\n/j\nb', 'where is my cat /j', 'type me a joke /j', 'find me a funny cat /j', 'open the door - it is the cat /j', 'cat walks into a bar/j', 'brew me a coffee /j'];
  const no = ['open C:/j/x.txt', 'the flag is `/j`', 'see /jobs', 'a/j b', '```\n/j\n```', 'src/j is a folder', 'i/j', 'x = lawyer/j', 'https://x.com/lawyer/j', 'robocopy a b /j', 'copy a.txt b.txt /j', 'dir /s /j', 'cd /j', 'ls -la /j', '$ sudo mkdir /j', 'find /j -name x', 'mount /dev/sda1 /j', 'cat -n /j', 'C:/j', 'arr[i]/j', '10/j', 'open /j.txt', '../j', 'users/ann/j'];
  for (const t of yes) assert.equal(jokeTag(t), true, t);
  for (const t of no) assert.equal(jokeTag(t), false, t);
  assert.deepEqual(findJokeTags('a lawyer/j and /hj'), [{ start: 8, end: 10, tag: 'j' }, { start: 15, end: 18, tag: 'hj' }]);
  assert.equal(readMessage('why did the chicken cross the road/j').turn?.kind, 'setup', 'read without its tag');
  assert.match(read('public/app.js'), /for \(const x of findJokeTags\(text\)\) out\.push\(\{ \.\.\.x, meaning: TONE_TAGS\[x\.tag\] \}\)/, 'the AI is told what the tag means wherever it stands');
});

// ------------------------------------------------------------------ the lists
test('one pin for everything that can be pinned', () => {
  const app = read('public/app.js'); const html = read('public/index.html'); const css = read('public/style.css');
  assert.ok(html.includes('id="i-pin"') && html.includes('id="i-pin-fill"'));
  assert.ok(!/id="i-star/.test(html) && !/ic\([^)]*star/.test(app) && !/★/.test(html));
  assert.equal((app.match(/pinIcon\(/g) || []).length, 4, 'two lists of chats, the button and the model menu');
  assert.match(read('public/envpane.js'), /env-pin-mark[^`]*/); assert.ok(read('public/envpane.js').includes("ic('pin-fill', 13)"));
  assert.match(css, /^\.ic\.pin \{ color: var\(--accent\); \}/m); assert.ok(!/\.ic\.pin \{[^}]*accent-2/.test(css), 'one colour');
});

test('a model can be taken off Recently used, or all of them', () => {
  const src = /function forgetRecent\(key\) \{[\s\S]*?\n\}/.exec(read('public/app.js'))[0]; const saved = []; let drawn = 0;
  const state = { settings: { recentModels: [{ provider: 'ollama', name: 'a' }, { provider: 'ollama', name: 'b' }] } };
  const forget = new Function('state', 'modelKey', 'api', 'toast', 'renderModelMenu', `${src}\nreturn forgetRecent;`)(state, (m) => `${m.provider}:${m.name}`, (p, o) => { saved.push(JSON.parse(o.body)); return Promise.resolve(); }, () => {}, () => { drawn++; });
  forget('ollama:a'); assert.deepEqual(saved.at(-1), { recentModels: [{ provider: 'ollama', name: 'b' }] });
  forget(''); assert.deepEqual(saved.at(-1), { recentModels: [] }); assert.equal(drawn, 2);
});

// ------------------------------------------------------------------ Strata
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const listens = (port) => new Promise((r) => { const s = net.connect({ host: '127.0.0.1', port }); s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); });
const until = async (f, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 150)); } };

test('Strata starts with the app only when that was ticked for it; other servers as before', () => {
  const cmd = { start: { command: 'x' } }; const strata = { kind: 'strata', start: { strata: 'p' } };
  const list = [{ ...cmd, autoStart: true }, cmd, { ...cmd, autoStart: false }, { ...strata, autoStart: true }, { ...strata, autoStart: true, withApp: true }, { ...strata, autoStart: false, withApp: true }];
  assert.deepEqual(list.map(startsWithApp), [true, true, false, false, true, false]);
  const file = path.join(tmp, 'models.json'); let refs = [{ provider: 'st', name: 'qwen4' }];
  const targets = () => [{ id: 'st', name: 'Strata · qwen4-35b', url: 'http://127.0.0.1:1', kind: 'strata', custom: true, start: { strata: 'p' } }, { id: 'lmstudio', custom: false }];
  const wake = () => createEngineWake({ file, targets, saved: (t) => t, refs: () => refs, ready: async () => true });
  assert.deepEqual(wake().asleep({ engines: [] }).map((e) => [e.id, e.models.map((m) => m.id)]), [['st', ['qwen4']]], 'before it ever ran: the models you used');
  refs = []; assert.equal(wake().asleep({ engines: [] })[0].models[0].id, 'qwen4-35b', 'or the one it was saved with');
  const w = wake(); w.remember({ engines: [{ id: 'st', models: [{ id: 'real', name: 'Real', ctx: 65536, vision: true }] }] });
  assert.equal(wake().asleep({ engines: [] })[0].models[0].ctx, 65536, 'kept for the next time');
  assert.deepEqual(w.asleep({ engines: [{ id: 'st' }] }), [], 'running: not asleep');
  assert.ok(!read('lib/enginewake.js').includes('unref'), 'a terminal command stays alive while it waits for the server');
});

test('a real server: saved Strata stays off when the app opens and starts when its model is used', { timeout: 120000 }, async () => {
  const port = await freePort(); const at = await freePort(); const data = path.join(tmp, 'data'); const bin = path.join(tmp, 'bin'); const home = path.join(tmp, 'home');
  for (const d of [data, bin, home]) fs.mkdirSync(d, { recursive: true });
  const js = path.join(bin, 'strata.mjs'); const calls = path.join(tmp, 'calls.txt'); fs.writeFileSync(calls, '');
  fs.writeFileSync(js, `import http from 'node:http'; import fs from 'node:fs'; import { spawn } from 'node:child_process';
const a = process.argv.slice(2);
if (a[0] === 'serve') {
  http.createServer((q, r) => {
    r.setHeader('content-type', 'application/json');
    if (q.url === '/quit') { r.end('{}'); setTimeout(() => process.exit(0), 30); return; }
    if (q.url === '/v1/models') return r.end(JSON.stringify({ object: 'list', data: [{ id: 'qwen4-test', object: 'model', owned_by: 'strata', status: { value: 'loaded' } }] }));
    if (q.method === 'POST') { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => r.end(JSON.stringify({ model: JSON.parse(b).model, choices: [{ message: { content: 'awake' } }] }))); return; }
    r.end('{"status":"ok","loaded":true}');
  }).listen(${at}, '127.0.0.1');
  setTimeout(() => process.exit(0), 110000).unref();
} else {
  fs.appendFileSync(${JSON.stringify(calls)}, a.join(' ') + '\\n');
  if (a[0] === 'runtime' && a[1] === 'start') spawn(process.execPath, [${JSON.stringify(js)}, 'serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
`);
  const cli = path.join(bin, WIN ? 'strata.cmd' : 'strata');
  fs.writeFileSync(cli, WIN ? `@"${process.execPath}" "${js}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`); if (!WIN) fs.chmodSync(cli, 0o755);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, localEngineScan: false, ollamaUrl: `http://127.0.0.1:${await freePort()}`,
    localEngines: [{ name: 'Strata · qwen4-test', url: `http://127.0.0.1:${at}`, kind: 'strata', start: { strata: 'launch-test' }, autoStart: true }] }));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), USERPROFILE: home, HOME: home, COMEDY_STRATA_CLI: cli };
  delete env.COMEDY_NO_OLLAMA_START; delete env.COMEDY_ENGINE_AUTO;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env });
  closers.push(() => fetch(`http://127.0.0.1:${at}/quit`).catch(() => {}), () => child.kill());
  const api = async (p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'x-comedy': '1', 'content-type': 'application/json' }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    return { status: r.status, ...(await r.json()) };
  };
  assert.ok(await until(async () => { try { return (await api('/api/info')).status === 200; } catch { return false; } }), 'the server came up');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(fs.readFileSync(calls, 'utf8'), '', 'opening the app did not start Strata'); assert.equal(await listens(at), false);
  const list = await api('/api/local-engines?force=1'); const [sleeping] = list.asleep;
  assert.deepEqual(sleeping.models.map((m) => m.id), ['qwen4-test'], 'its model can still be picked'); assert.equal(list.configured[0].autoStart, false, 'the box is not ticked');
  const r = await api('/api/llm/cloud', { provider: sleeping.id, payload: { model: 'an-older-name', messages: [] } });
  assert.equal(r.choices?.[0].message.content, 'awake', 'it started and answered'); assert.equal(r.model, 'qwen4-test', 'under the name it has there');
  assert.match(fs.readFileSync(calls, 'utf8'), /^runtime start --profile launch-test/);
  assert.deepEqual((await api('/api/local-engines?force=1')).asleep, []);
  assert.equal((await api('/api/local-engines/wake', { engine: sleeping.id })).started, false, 'already awake');
  const saved = () => JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).localEngines[0];
  await api('/api/local-engines/autostart', { engine: sleeping.id, on: true }); assert.equal(saved().withApp, true, 'ticked: it starts with the app again');
  await api('/api/local-engines/autostart', { engine: sleeping.id, on: false }); assert.equal(saved().withApp, undefined);
  // 46, in a browser: a dropped folder is found by its name and what is in it.
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(path.join(ws, 'Trip photos'), { recursive: true }); fs.writeFileSync(path.join(ws, 'Trip photos', 'sea.txt'), 'x');
  assert.deepEqual((await api('/api/fs/find-folder', { name: 'Trip photos', names: ['sea.txt'], workspace: ws })).paths, [path.resolve(ws, 'Trip photos')]);
});

test('update.bat leaves Strata alone when no ComedyAgent role uses it, and takes an older start away', () => {
  assert.equal(usesStrata({ models: { default: 'comedy:4b', reviewer: 'comedy:4b' } }), false);
  assert.equal(usesStrata({ models: { default: 'comedy:4b', fixer: 'strata/qwen4' } }), true);
  const home = path.join(tmp, 'agent'); const runnerDir = path.join(home, 'runner'); const cfg = path.join(home, '.comedy-agent', 'config.json');
  fs.mkdirSync(path.join(runnerDir, 'bin'), { recursive: true }); fs.mkdirSync(path.dirname(cfg), { recursive: true });
  fs.writeFileSync(path.join(runnerDir, '.runner'), JSON.stringify({ agentId: 7, agentName: 'comedy-agent-win', gitHubUrl: 'https://github.com/1-7x2/comedy-harness' }));
  fs.writeFileSync(path.join(runnerDir, 'bin', 'RunnerService.exe'), '');
  saveConfig({ strataProfile: 'p', strataStartOnBoot: true, runnerDir, models: { default: 'comedy:4b' } }, { configPath: cfg });
  const run = (had) => {
    const cmds = [];
    const exec = (f, a) => {
      const c = [f, ...a].join(' '); cmds.push(c);
      if (c.includes('Get-Service')) return '{"exists":true,"name":"actions.runner.x.y","status":"Running","startType":"Automatic"}';
      if (c.includes('Get-ScheduledTask')) return had ? '{"exists":true,"state":"Ready","atLogon":true}' : '{"exists":false,"state":""}';
      return c.includes('Runner.Listener') ? '0' : '';
    };
    return { cmds, res: installService({ configPath: cfg, platform: 'win32', env: {}, homeDir: home, exec, auto: true }) };
  };
  const made = (cmds) => cmds.some((c) => /(?<!Un)Register-ScheduledTask/.test(c));
  const a = run(true); assert.ok(a.res.ok && a.res.strata.removed, JSON.stringify(a.res.strata)); assert.ok(a.cmds.some((c) => /Unregister-ScheduledTask -TaskName 'ComedyAgent Strata'/.test(c))); assert.ok(!made(a.cmds), 'and none is made');
  const b = run(false); assert.ok(b.res.ok && b.res.strata.skipped); assert.ok(!made(b.cmds));
  assert.match(read('scripts/comedy-agent/app.mjs'), /if \(autoWakeStrata && usesStrata\(cfg\)/, 'nor does opening the ComedyAgent app');
});

// ------------------------------------------------------------------ attachments
test('46: a folder is found by its name and what is in it, only when there is one', async () => {
  const home = path.join(tmp, 'fh'); const mk = (p, files) => { fs.mkdirSync(path.join(home, p), { recursive: true }); for (const f of files) fs.writeFileSync(path.join(home, p, f), 'x'); };
  mk('Desktop/work/Photos', ['a.png', 'b.png']); mk('Documents/Photos', ['c.png']); mk('Downloads/Twins', ['t.txt']); mk('Documents/Twins', ['t.txt']); mk('Desktop/node_modules/Hidden', ['h.txt']);
  assert.deepEqual(await findFolder({ name: 'Photos', names: ['a.png'] }, { home }), [path.join(home, 'Desktop', 'work', 'Photos')]);
  assert.equal((await findFolder({ name: 'Twins', names: ['t.txt'] }, { home })).length, 2, 'two the same: you pick');
  for (const q of [{ name: 'Hidden', names: ['h.txt'] }, { name: '..', names: [] }, { name: 'a/b', names: [] }, { name: '', names: [] }]) assert.deepEqual(await findFolder(q, { home }), []);
  assert.match(read('public/app.js'), /main\.addEventListener\('drop', .*takeFiles\(e\.dataTransfer\)/);
  assert.match(read('electron/preload.cjs'), /pathOf: \(file\) => \{ try \{ return webUtils\.getPathForFile\(file\)/);
  assert.match(read('public/style.css'), /^#main > #drop-overlay \{ position: absolute;/m, 'over the whole chat, on the home page too');
});

test('47: ↑ in an empty box walks through what you sent, ↓ goes back', () => {
  const src = /let sentWalk = null;[\s\S]*?\nfunction walkSent\(input, step\) \{[\s\S]*?\n\}/.exec(read('public/app.js'))[0]; const nop = () => {};
  const u = (content, more) => ({ role: 'user', content, ...more });
  const messages = [u('first', { hidden: true, compacted: true }), { role: 'assistant', content: 'x' }, u('second'), u('second'), u('', { shell: { command: 'npm test' } }), u('secret', { hidden: true }), u('third')];
  const walk = new Function('state', 'clearGhost', 'autosize', 'updateComposer', 'keepDraft', `${src}\nreturn walkSent;`)({ current: { id: 'c', messages } }, nop, nop, nop, nop);
  const input = { value: '', selectionStart: 0, selectionEnd: 0 }; const seen = [];
  for (const s of [1, 1, 1, 1, 1, -1]) { assert.equal(walk(input, s), true); seen.push(input.value); }
  assert.deepEqual(seen, ['third', '!npm test', 'second', 'first', 'first', 'second']);
  input.value = 'second, changed'; assert.equal(walk(input, 1), false, 'a text you changed keeps the arrows');
  input.value = ''; assert.equal(walk(input, -1), false); walk(input, 1); walk(input, -1); assert.equal(input.value, '');
});

test('48: pictures get a fitting name, and the viewer and the right-click menu can copy and save them', () => {
  const names = [['rose.png', 'image/png'], ['rose.jpeg', 'image/png'], ['a/b:c', 'image/jpeg'], ['', 'image/webp'], ['v1.2 plan', 'image/svg+xml']].map((x) => pictureName(...x));
  assert.deepEqual(names, ['rose.png', 'rose.png', 'a b c.jpg', 'picture.webp', 'v1.2 plan.svg']);
  const v = read('public/annotate.js'); for (const w of ['copypic', 'savepic', 'link']) assert.ok(v.includes(`data-do="${w}"`) && v.includes(`what === '${w}'`), w);
  for (const w of ['Copy picture', 'Save picture', 'Copy link address']) assert.ok(read('public/app.js').includes(`label: '${w}'`), w);
});

test('49: a text that was cut says how much of it goes along', () => {
  const a = cutText('x'.repeat(300000)); assert.equal(a.cut, 300000); assert.ok(a.text.startsWith('x'.repeat(MAX_TEXT)) && a.text.endsWith('…[truncated]'));
  assert.equal(cutNote(a, T), 'cut: first 120k of 300k letters'); assert.deepEqual(cutText('short'), { text: 'short' }); assert.equal(cutNote({ text: 'short' }, T), '');
  assert.ok(!/slice\(0, MAX_TEXT\)/.test(read('public/app.js')), 'nothing is cut without a word');
});

// A PDF whose pages are only pictures: grey pages with a dark box.
function scanPdf(n) {
  const objs = [null, null]; const add = (b) => { objs.push(Buffer.isBuffer(b) ? b : Buffer.from(b)); return objs.length; }; const W = 300; const H = 400; const kids = [];
  for (let k = 0; k < n; k++) {
    const px = Buffer.alloc(W * H, 250); for (let y = 60; y < 200; y++) for (let x = 40; x < 60 + k * 10; x++) px[y * W + x] = 20;
    const z = zlib.deflateSync(px);
    const im = add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${z.length} >>\nstream\n`), z, Buffer.from('\nendstream')]));
    const body = 'q 300 0 0 400 0 0 cm /Im0 Do Q'; const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'); objs[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${n} >>`);
  const parts = [Buffer.from('%PDF-1.4\n')]; const at = []; let off = parts[0].length;
  objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); at.push(off); off += b.length; parts.push(b); });
  return Buffer.concat([...parts, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${off}\n%%EOF`)]);
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('50: a scanned PDF is read page by page, with the first pages as pictures', async () => {
  assert.equal(countPages(scanPdf(3)), 3); const dirOf = (a) => path.dirname(a.at(-1)); const calls = [];
  const gone = { missing: true, code: 1, out: '', err: '' }; const fine = { missing: false, code: 0, out: '', err: '' };
  const linux = async (cmd, a) => { if (cmd !== 'pdftoppm') return gone; for (const n of ['01', '02', '10']) fs.writeFileSync(path.join(dirOf(a), `p-${n}.png`), PNG); return fine; };
  const readPages = async (list) => list.map((p) => ({ text: p.name === 'page 2' ? '' : `words of ${p.name}` }));
  const r = await scannedPdf(scanPdf(12), { platform: 'linux', exec: linux, maxPages: 3, pictures: 2, readPages });
  assert.deepEqual(r.scan, { pages: 12, read: 3 }); assert.deepEqual(r.pictures.map((p) => p.page), [1, 2]);
  assert.match(r.text, /scan of 12 pages; the first 3 were read/); assert.match(r.text, /\[Page 1\]\nwords of page 1\n\n\[Page 10\]\nwords of page 10/);
  const mute = await scannedPdf(scanPdf(1), { platform: 'linux', exec: linux, readPages: async () => { throw new Error('needs Tesseract'); } });
  assert.ok(!mute.found && mute.pictures.length && /could not be read here \(needs Tesseract\)/.test(mute.text), 'no text reader: the pictures still go');
  await assert.rejects(scannedPdf(scanPdf(1), { platform: 'linux', exec: async () => gone }), { message: NO_PAGES });
  const gs = async (cmd, a) => { calls.push(cmd); if (cmd !== 'gs') return gone; fs.writeFileSync(path.join(path.dirname(a.find((x) => x.startsWith('-sOutputFile=')).slice(13)), 'p1.png'), PNG); return fine; };
  assert.equal((await drawPages(scanPdf(1), fs.mkdtempSync(path.join(tmp, 'gs-')), { platform: 'linux', exec: gs })).files.length, 1); assert.deepEqual(calls, ['pdftoppm', 'mutool', 'gs'], 'whichever is there');
  for (const [platform, said] of [['win32', 'The file is damaged'], ['darwin', 'it needs a password']]) await assert.rejects(scannedPdf(scanPdf(1), { platform, exec: async () => ({ code: 0, out: JSON.stringify({ error: said }), err: '' }) }), new RegExp(`could not be opened: ${said}`));
  const plain = Buffer.from('%PDF-1.4\n1 0 obj<</Length 40>>stream\nBT /F1 12 Tf (Plain words here) Tj ET\nendstream endobj');
  assert.deepEqual(await readDocument('a.pdf', plain), { text: 'Plain words here' }); await assert.rejects(readDocument('a.docx', Buffer.from('nope')));
});

test('50: this system draws the pages of a PDF by itself', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'draw-')); let r;
  try { r = await drawPages(scanPdf(3), dir, { max: 2 }); } catch (e) {
    assert.equal(process.platform, 'linux', `Windows and macOS draw pages without another program: ${e.message}`); assert.equal(e.message, NO_PAGES, 'a Linux without poppler, MuPDF or Ghostscript says what to install'); return;
  }
  assert.equal(r.count, 3); assert.deepEqual(r.files.map((f) => f.page), [1, 2]);
  const b = fs.readFileSync(r.files[0].path); const w = b.readUInt32BE(16); const h = b.readUInt32BE(20);
  assert.equal(b.subarray(1, 4).toString(), 'PNG'); assert.ok(h > w && h >= 800, `a tall page, big enough to read (${w} × ${h})`);
});

test('50: a model that sees gets the pages, others only the text', () => {
  const a = { kind: 'text', name: 'bill.pdf', text: '…', pages: [{ page: 1, mime: 'image/jpeg', data: 'AAAA' }, { page: 2, mime: 'image/jpeg', data: 'BBBB' }] }; const sees = { provider: 'x', name: 'm', caps: ['vision'], vision: 1 };
  const { parts } = buildAttachmentParts([a], sees);
  assert.deepEqual(parts.filter((p) => p.type === 'text').map((p) => p.text), ['[Page 1 of bill.pdf]', '[Page 2 of bill.pdf]']); assert.equal(parts.filter((p) => p.type === 'image_url').length, 2);
  for (const [m, o] of [[{ provider: 'x', name: 'm', caps: [] }], [sees, { recent: false }], [sees, { oldPics: true }]]) assert.equal(buildAttachmentParts([a], m, o).parts.length, 0);
});

// ------------------------------------------------------------------ corner messages and dialogs
test('51: a corner message waits for the mouse, can be closed, an error can be copied, and the last 20 are kept', async () => {
  const made = []; const was = globalThis.document;
  const element = () => {
    const b = { copy: {}, close: {}, undo: {} };
    const t = { b, attrs: {}, gone: false, innerHTML: '', firstChild: { textContent: '' }, setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.gone = true; },
      querySelector(s) { if (/copy/.test(s)) return /data-t="copy"/.test(this.innerHTML) ? b.copy : null; return /close/.test(s) ? b.close : b.undo; } };
    made.push(t); return t;
  };
  globalThis.document = { createElement: element };
  try {
    const copied = []; const esc = (s) => String(s);
    const n = createNotices({ box: () => ({ append() {} }), esc, T, ic: () => '', copy: async (t) => { copied.push(t); return true; } });
    const t = n.toast('went wrong', true); assert.equal(t.attrs.role, 'alert'); await t.b.copy.onclick(); assert.deepEqual(copied, ['went wrong']); t.b.close.onclick(); assert.equal(t.gone, true);
    assert.ok(!/data-t="copy"/.test(n.toast('fine').innerHTML), 'Copy is for errors'); assert.ok(t.onpointerenter && t.onpointerleave && t.onfocusin);
    let undone = 0; n.undoToast('Deleted “a”', async () => { undone++; }); await made.at(-1).b.undo.onclick(); assert.equal(undone, 1); assert.equal(made.at(-1).gone, true);
    for (let i = 0; i < 30; i++) n.toast(`m${i}`);
    assert.equal(n.recent().length, KEPT); assert.equal(n.recent()[0].text, 'm29');
    assert.match(recentHtml([{ text: 'x', bad: true, at: 1 }], { esc, T, time: () => '10:00' }), /notice-row bad.*10:00.*x/); assert.match(recentHtml([], { esc, T }), /No messages yet/);
    for (const x of made) x.onpointerenter?.(); // (no timers left behind)
  } finally { globalThis.document = was; }
});

test('52: the main button says what it does, and an empty search says so', () => {
  const app = read('public/app.js'); const words = [...app.matchAll(/await promptDialog\((.*)\);$/gm)].map((m) => /, '(\w+)'$/.exec(m[1])?.[1]);
  assert.deepEqual(words, ['Rename', 'Run', 'Send', 'Create', 'Create', 'Filter']);
  assert.ok(app.includes("T('No matching models.')") && read('public/gitpane.js').includes("T('No matching branches.')"));
});
