// The tools that change files and data (lib/tools/, public/filetools.js): move, copy and delete with the Recycle Bin and
// undo, rename a name everywhere, change an Office file, look into a database, change a picture, sound or video, make a
// PDF, send a request, and a key the user types into a card. And when they ask: the rules of the app and of the server.
// With the real server in this process (fixtures/app-server.mjs). Run: node --test scripts/checks/file-tools.test.mjs.
// Not packaged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { buildDocx } from '../../lib/office/docx.js';
import { buildPptx } from '../../lib/office/pptx.js';
import { unzip } from '../../lib/extract.js';
import { findBrowser } from '../../lib/shot.js';
import { cropBox, picturePlan } from '../../lib/tools/editimage.js';
import { clock, seconds } from '../../lib/tools/editmedia.js';
import { readInfo } from '../../lib/media/ffmpeg.js';
import { buildRequest } from '../../lib/tools/httprequest.js';
import { sqlProblem } from '../../lib/tools/database.js';
import { applyEdits } from '../../lib/tools/rename.js';
import { dropSecrets, fillSecrets, hideSecrets, putInEnvFile, secretEnvWsl, secretName, setSecret } from '../../lib/chatsecrets.js';
import { trashInfo } from '../../lib/recyclebin.js';
import { paperOf } from '../../lib/pagepdf.js';
import { ROOT, startServer } from './fixtures/app-server.mjs';

const app = await startServer('files', { settings: { lspServers: { ren: { command: process.execPath, args: [path.join(ROOT, 'scripts', 'checks', 'fixtures', 'rename-lsp.mjs')], extensions: ['.ren'] } } } });
const { srv, ws, tmp, trash, ctx, text, file, has } = app; after(() => app.stop());
const run = async (name, args, c = ctx()) => srv.tools[name](args, ws, c); const T = async (...a) => text(await run(...a)); const R = (p) => fs.readFileSync(file(p), 'utf8');

test('move, copy and delete: files and folders, nothing written over, and undo puts all of it back', async () => {
  file('a.txt', 'hello\n'); file('dir/one.txt', '1'); file('dir/deep/two.bin', Buffer.from([0, 1, 2, 255])); file('dir2/x', 'x'); const c = ctx();
  const m = await run('move_file', { path: 'a.txt', to: 'dir' }, c); assert.match(m.text, /^Moved a\.txt \(6 bytes\) to dir\/a\.txt/); assert.equal(R('dir/a.txt'), 'hello\n'); assert.equal(has('a.txt'), false); assert.deepEqual(m.meta.fileChanges.map((f) => f.status), ['deleted', 'added']);
  assert.match(await T('copy_file', { path: 'dir', to: 'copy' }, c), /a folder with 3 files/); assert.ok(fs.readFileSync(file('copy/deep/two.bin')).equals(Buffer.from([0, 1, 2, 255])));
  await assert.rejects(run('move_file', { path: 'dir/a.txt', to: 'copy/a.txt' }, c), /already there, and nothing is written over/); await assert.rejects(run('copy_file', { path: 'dir', to: 'dir/inside' }, c), /can't go into itself/);
  assert.match(await T('delete_file', { path: 'copy' }, c), /undo_changes puts it back/); assert.equal(has('copy'), false); assert.ok(fs.readdirSync(trash).some((n) => n.startsWith('copy')), 'it is in the bin');
  await run('undo_changes', { scope: 'turn' }, c).catch(async () => { for (let i = 0; i < 3; i++) await run('undo_changes', {}, c); }); for (let i = 0; i < 3 && !has('a.txt'); i++) await run('undo_changes', {}, c).catch(() => {});
  assert.equal(R('a.txt'), 'hello\n'); assert.equal(has('dir/a.txt'), false); assert.equal(has('copy'), false);
});

test('what is never deleted or moved, and what asks for one name', async () => {
  for (const [p, re] of [['.', /working folder itself/], ['..', /holds it/], [path.parse(ws).root, /whole drive/], ['.git', /Git history/], [process.env.COMEDY_DATA, /own data/]]) { if (p === '.git') file('.git/HEAD', 'x'); await assert.rejects(run('delete_file', { path: p }), re, p); }
  await assert.rejects(run('delete_file', { path: '*.txt' }), /wildcard/); await assert.rejects(run('delete_file', { path: 'nope.txt' }), /does not exist/); fs.rmSync(file('.git'), { recursive: true });
  assert.match(trashInfo('/home/me/My File.txt', new Date(2026, 11, 22, 9, 5, 0)), /^\[Trash Info\]\nPath=\/home\/me\/My%20File\.txt\nDeletionDate=2026-12-22T09:05:00\n$/);
});

test('an existing test is not lost by moving or deleting it', async () => {
  file('sum.test.js', "import test from 'node:test';\ntest('adds', () => {});\n"); const c = { ...ctx(), turn: { chat: 'check-chat', id: 'tt', asked: 'make the build pass' } };
  await assert.rejects(run('delete_file', { path: 'sum.test.js' }, c), /test/i); assert.ok(has('sum.test.js'));
});

test('rename a name everywhere it is used, not where it is only written, with undo', async () => {
  file('one.ren', "function total(a) { return a; }\nshow(total(1), 'total');\n"); file('two.ren', 'total(2); // the total\r\nsubtotal(3);\r\n'); const c = ctx();
  const r = await run('rename_symbol', { path: 'one.ren', symbol: 'total', new_name: 'sum' }, c); assert.match(r.text, /^Renamed total to sum: 3 places in 2 files\./); assert.match(r.text, /total is still written in/);
  assert.equal(R('one.ren'), "function sum(a) { return a; }\nshow(sum(1), 'total');\n"); assert.equal(R('two.ren'), 'sum(2); // the total\r\nsubtotal(3);\r\n');
  await run('undo_changes', {}, c); assert.match(R('one.ren'), /function total/); assert.match(R('two.ren'), /^total\(2\)/);
  await assert.rejects(run('rename_symbol', { path: 'one.ren', symbol: 'total', new_name: '2nd' }), /is not a name/); assert.throws(() => applyEdits('other(1)', [{ start: { line: 0, character: 0 }, end: { line: 0, character: 5 }, text: 'x' }], 'total'), /changed since/);
});

test('Word, Excel and PowerPoint files: one place changes, everything else stays byte for byte', async () => {
  const word = buildDocx({ title: 'Plan', content: '# Start\n\nHello Bob.\n\n| a | b |\n|---|---|\n| 1 | 2 |' }).buffer; file('p.docx', word); const before = unzip(word);
  assert.match(await T('edit_document', { path: 'p.docx' }), /Hello Bob/); await run('edit_document', { path: 'p.docx', changes: [{ find: 'Bob', replace: 'Ann & Co' }, { table: 1, row: ['3', '4'] }] });
  const t = await T('read_file', { path: 'p.docx' }); assert.match(t, /Hello Ann & Co\./); assert.match(t, /3[^\n]*4/); const now = unzip(fs.readFileSync(file('p.docx')));
  assert.deepEqual([...now.keys()].sort(), [...before.keys()].sort()); for (const [n, get] of before) if (n !== 'word/document.xml') assert.ok(get().equals(now.get(n)()), n);
  file('b.xlsx', buildXlsx({ title: 'T', sheets: [{ name: 'One', columns: [{ name: 'City' }, { name: 'Count', type: 'integer' }], rows: [['Oslo', 3]] }] }).buffer);
  const r = await run('edit_document', { path: 'b.xlsx', changes: [{ row: ['Kyiv', 5] }, { find: 'Oslo', replace: 'Bergen' }] }); assert.equal(r.meta.studio.changed, true); const x = await T('read_file', { path: 'b.xlsx' }); assert.match(x, /Bergen.*3/); assert.match(x, /Kyiv.*5/);
  file('d.pptx', buildPptx({ title: 'Deck', slides: [{ title: 'First', bullets: ['one'] }, { title: 'Second', bullets: ['two'] }] }).buffer); await run('edit_document', { path: 'd.pptx', changes: [{ find: 'Second', replace: 'Last' }] }); assert.match(await T('read_file', { path: 'd.pptx' }), /Last/);
  const old = fs.readFileSync(file('p.docx')); await assert.rejects(run('edit_document', { path: 'p.docx', changes: [{ find: 'Ann', replace: 'x' }, { paragraph: 999, text: 'x' }] }), /Change 2 of 2 does not fit \(nothing was changed\)/); assert.ok(fs.readFileSync(file('p.docx')).equals(old));
  file('~$p.docx', 'lock'); await assert.rejects(run('edit_document', { path: 'p.docx', changes: [{ find: 'Ann', replace: 'x' }] }), /is open in Word/); file('note.txt', 'a'); await assert.rejects(run('edit_document', { path: 'note.txt', changes: [{ find: 'a', replace: 'b' }] }), /changes Word, Excel and PowerPoint files/);
});

test('a database: its tables, a question, and no way to change it', async () => {
  const db = new DatabaseSync(file('shop.db')); db.exec("create table people(id integer primary key, name text, photo blob); insert into people(name, photo) values ('Ann', x'0102'), ('Bo', null)"); db.close(); const before = fs.readFileSync(file('shop.db'));
  assert.match(await T('read_database', { path: 'shop.db' }), /1 table[\s\S]*people \(table, 2 rows\): id/); assert.match(await T('read_database', { path: 'shop.db', sql: 'select name, photo from people order by id' }), /\| Ann \| <2 bytes> \|\n\| Bo \| NULL \|/); assert.match(await T('read_database', { path: 'shop.db', table: 'people', limit: 1 }), /there are more/);
  for (const sql of ['delete from people', 'select 1; drop table people', 'with x as (select 1) delete from people', 'attach "y" as y', 'pragma journal_mode = wal', 'vacuum']) assert.ok(sqlProblem(sql), sql); for (const sql of ["select 'a; delete from b'", 'pragma table_info(people)', 'with x as (select 1) select * from x']) assert.equal(sqlProblem(sql), '', sql);
  await assert.rejects(run('read_database', { path: 'shop.db', sql: 'select nope from people' }), /only the path to see the tables/); file('note.txt', 'a'); await assert.rejects(run('read_database', { path: 'note.txt' }), /not an SQLite database/); assert.ok(fs.readFileSync(file('shop.db')).equals(before));
});

test('a picture: what is cut out and how big it gets', () => {
  assert.deepEqual(cropBox('square', 400, 200), { x: 100, y: 0, width: 200, height: 200 }); assert.deepEqual(cropBox('16:9', 1600, 1600), { x: 0, y: 350, width: 1600, height: 900 }); assert.deepEqual(cropBox({ x: '25%', y: 0, width: '50%', height: 50 }, 400, 200), { x: 100, y: 0, width: 200, height: 50 });
  assert.throws(() => cropBox({ x: 500, y: 0 }, 400, 200), /outside the picture, which is 400×200/); assert.throws(() => cropBox('nice', 400, 200), /is not clear/);
  const p = picturePlan({ width: 100 }, 400, 200); assert.equal(p.height, 50); assert.deepEqual([picturePlan({ rotate: 90 }, 400, 200).width, picturePlan({ rotate: '-90°' }, 400, 200).turn], [200, 270]); assert.throws(() => picturePlan({ rotate: 'left' }, 4, 2), /not a number of degrees/);
});

test('sound and video: the words for a time, what FFmpeg says about a file, and a question before the download', async () => {
  assert.equal(seconds('1:23', 'start'), 83); assert.equal(seconds('1m 20s', 'x'), 80); assert.equal(seconds('00:01:23.5', 'x'), 83.5); assert.equal(seconds('', 'x'), null); assert.throws(() => seconds('soon', 'start'), /start "soon" is not a time/); assert.equal(clock(83.5), '1:23.5');
  const i = readInfo('  Duration: 00:01:05.50, start: 0.0, bitrate: 900 kb/s\n  Stream #0:0(und): Video: h264 (High), yuv420p, 1280x720, 800 kb/s, 30 fps\n  Stream #0:1(und): Audio: aac (LC), 48000 Hz, stereo, fltp, 128 kb/s'); assert.equal(i.seconds, 65.5); assert.deepEqual([i.video.width, i.video.height], [1280, 720]); assert.ok(i.audio);
  const was = process.env.COMEDY_FFMPEG; process.env.COMEDY_FFMPEG = ''; try { for (const preset of ['ask', 'sandbox', 'reads', 'all']) assert.equal(srv.serverApproval('edit_media', { action: 'info', source: 'a.mp3' }, ws, { preset }), 'ask', `${preset}: a download always asks`); } finally { process.env.COMEDY_FFMPEG = was; }
});
test('sound and video with a stand-in FFmpeg: a new file next to the old one', { skip: process.platform === 'win32' && 'needs a shell script as a program' }, async () => {
  const bin = path.join(tmp, 'ffmpeg'); fs.writeFileSync(bin, '#!/bin/sh\necho "  Duration: 00:00:10.00, bitrate: 100 kb/s" >&2\necho "  Stream #0:0: Audio: mp3, 44100 Hz, stereo, fltp, 128 kb/s" >&2\nfor a in "$@"; do before="$last"; last="$a"; done\n[ "$before" = "-i" ] || echo new > "$last" # (after -i it is the file to read)\nexit 0\n', { mode: 0o755 });
  file('song.mp3', 'x'); const was = process.env.COMEDY_FFMPEG; process.env.COMEDY_FFMPEG = bin; try { await run('edit_media', { action: 'cut', source: 'song.mp3', start: 2, end: 5 }); } finally { process.env.COMEDY_FFMPEG = was; } assert.equal(R('song.mp3'), 'x'); assert.ok(has('song-cut.mp3'));
});

test('a PDF of a Markdown file, and its text read back; the paper', { skip: !findBrowser() && 'no Edge or Chrome here' }, async () => {
  file('doc.md', '# Report\n\nHello **world** and 日本\n'); const r = await run('create_pdf', { source: 'doc.md' }); assert.match(r.text, /doc\.pdf\n1 page/); assert.equal(r.meta.studio.type, 'pdf'); assert.match(await T('read_file', { path: 'doc.pdf' }), /Hello world/); assert.deepEqual([paperOf({ page_size: 'letter' }).paperWidth, paperOf({}).paperWidth], [8.5, 8.27]);
});

test('a request: the address, the data one way, and what comes back', async () => {
  const q = buildRequest({ url: 'localhost:3000/a', json: { a: 1 }, query: { b: ['1', '2'] }, headers: { Host: 'evil', 'X-A': '1\r\nY: 2' } }); assert.deepEqual([q.method, q.url, q.body], ['POST', 'http://localhost:3000/a?b=1&b=2', '{"a":1}']); assert.equal(q.headers.Host, undefined); assert.doesNotMatch(q.headers['X-A'], /[\r\n]/); assert.equal(buildRequest({ url: 'example.com' }).url, 'https://example.com/');
  for (const [a, re] of [[{ url: 'x.com', json: 1, body: 'a' }, /one way/], [{ url: 'x.com', method: 'GET', body: 'a' }, /has no body/], [{ url: 'file:///etc/passwd' }, /Only http/], [{ url: 'x.com', method: 'BREW' }, /not one of/]]) assert.throws(() => buildRequest(a), re);
  const web = http.createServer((q2, a) => { let b = ''; q2.on('data', (d) => { b += d; }); q2.on('end', () => { a.writeHead(q2.url === '/no' ? 404 : 201, { 'content-type': 'application/json', 'set-cookie': 'secret=1' }); a.end(JSON.stringify({ got: b, auth: q2.headers.authorization })); }); }); await new Promise((r) => web.listen(0, '127.0.0.1', r)); const base = `127.0.0.1:${web.address().port}`;
  try {
    const c = ctx(); setSecret('check-chat', 'API_KEY', 's3cret-value'); const t = await T('http_request', { url: `${base}/x`, json: { a: 1 }, headers: { Authorization: 'Bearer {{API_KEY}}' } }, c); assert.match(t, /^HTTP 201 Created \(POST http/); assert.match(t, /\\"a\\":1/); assert.doesNotMatch(t, /set-cookie/);
    assert.doesNotMatch(hideSecrets(null, t), /s3cret-value/); assert.match(hideSecrets(null, t), /Bearer \[API_KEY\]/); assert.match(await T('http_request', { url: `${base}/no` }, c), /^HTTP 404 Not Found/); await assert.rejects(run('http_request', { url: `${base}/x`, headers: { a: '{{NOPE}}' } }, c), /There is no \{\{NOPE\}\} in this chat.*ask_secret/);
  } finally { dropSecrets('check-chat'); web.close(); web.closeAllConnections?.(); }
});

test('a key the user types: the card, the .env file, the commands, and nothing of it in an answer', async () => {
  const c = ctx(); file('.env', 'OLD=1\n'); const p = run('ask_secret', { name: 'my api key', why: 'To try the API', url: 'https://example.com/keys', save_to: '.env' }, c); let e; for (let i = 0; i < 60 && !e; i++) { await new Promise((r) => setTimeout(r, 50)); [e] = srv.pendingElicitations(); }
  assert.deepEqual([e.kind, e.name, e.file, e.url, e.schema.properties.value.format], ['secret', 'MY_API_KEY', '.env', 'https://example.com/keys', 'password']); srv.answerElicitation(e.id, { action: 'accept', content: { value: "p4ss $w'ord" } });
  const t = text(await p); assert.match(t, /The user gave MY_API_KEY\. You can't see it/); assert.doesNotMatch(t, /p4ss/); assert.equal(R('.env'), 'OLD=1\nMY_API_KEY="p4ss \\$w\'ord"\n');
  const out = await T('run_command', { command: 'node -e "console.log(process.env.MY_API_KEY.length, process.env.MY_API_KEY)"' }, c); assert.match(out, /11 /); assert.doesNotMatch(hideSecrets(null, out), /p4ss/);
  assert.doesNotMatch(await T('run_command', { command: 'node -e "console.log(process.env.MY_API_KEY)"' }, { ...ctx(), sessionId: 'other', turn: { chat: 'other', id: 'o1', asked: '' } }), /p4ss/, 'another chat does not have it');
  const no = run('ask_secret', { name: 'X_KEY', why: 'because' }, c); e = null; for (let i = 0; i < 60 && !e; i++) { await new Promise((r) => setTimeout(r, 50)); [e] = srv.pendingElicitations(); } srv.answerElicitation(e.id, { action: 'decline' }); assert.match(text(await no), /did not give X_KEY \(they said no\).*Do not ask them to paste/); dropSecrets('check-chat');
  await assert.rejects(run('ask_secret', { name: 'k', why: 'x', save_to: 'notes.txt' }, c), /has to be a \.env file/); await assert.rejects(run('ask_secret', { name: 'k', why: 'x', save_to: '../.env' }, c), /inside the working folder/);
  assert.equal(secretName(' open-ai key '), 'OPEN_AI_KEY'); assert.throws(() => secretName('path'), /name the system uses/); assert.equal(putInEnvFile('A=1\r\nexport B=2\r\n', 'B', 'x y'), "A=1\r\nexport B='x y'\r\n"); setSecret('w', 'K', 'v123'); assert.equal(secretEnvWsl('w', { WSLENV: 'Z' }).WSLENV, 'Z:K/u'); assert.deepEqual(fillSecrets('w', { a: ['{{K}}', '{{ K }}'], b: '{{k}}' }), { a: ['v123', 'v123'], b: '{{k}}' }); dropSecrets('w');
});

test('when they ask, and what the Sandbox and an own rule refuse', () => {
  const ask = (n, a, preset) => srv.serverApproval(n, a, ws, { preset }); const away = path.join(tmp, 'elsewhere.txt');
  for (const n of ['move_file', 'copy_file', 'delete_file']) { const a = { path: 'a.txt', to: 'b.txt' }; assert.equal(ask(n, a, 'ask'), 'ask', n); assert.equal(ask(n, { ...a, path: away }, 'reads'), 'ask', `${n}: outside the folder`); }
  assert.equal(ask('read_database', { path: 'shop.db' }, 'reads'), 'run'); assert.equal(ask('http_request', { url: 'https://example.com', json: {} }, 'reads'), 'ask'); assert.equal(ask('manage_automations', { action: 'list' }, 'reads'), 'run'); assert.equal(ask('manage_automations', { action: 'delete', id: 'x' }, 'reads'), 'ask');
  const lim = (n, a) => srv.toolLimits(n, a, ws, { preset: 'sandbox' }); for (const [n, a] of [['move_file', { path: 'a.txt', to: away }], ['move_file', { path: 'a.txt', destination: away }], ['copy_file', { path: away, to: 'x' }], ['delete_file', { path: away }], ['edit_image', { image: away }], ['edit_media', { files: [away], action: 'cut' }], ['read_database', { path: away }], ['create_pdf', { file: away }], ['copy_file', { path: '.env', to: 'x.txt' }], ['monitor', { path: away, until: 'x' }]]) assert.match(lim(n, a)?.refuse || '', /^Sandbox: /, `${n} ${JSON.stringify(a)}`);
  assert.equal(lim('move_file', { path: 'a.txt', to: 'b.txt' }), null);
});
