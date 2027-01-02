// The closed box that code of an AI runs in: Code Mode, the tools it made, and calculate_with_code (roadmap item T93). Node's --permission keeps
// files and programs away, but code that got hold of the process ("console.log.constructor('return process')()", which every model knows) could
// end the user's other programs in every version of Node, and go online before version 25 (found on 2027-01-02). Everything that leads out is
// tried here. And what the box is for: a table attached to the chat, an error that names the line, and nothing left behind.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { createCodeRunner } from '../../lib/coderun.js';
import { attachedFor, boxCode, looksPython } from '../../public/codebox.js';
import { startServer } from './fixtures/app-server.mjs';
import { noBrowser, openWindow, results } from './fixtures/window.mjs';

const P = "const P = console.log.constructor('return process')(); const B = (n) => P.getBuiltinModule(n);";
test('no way out: not to the internet, not to another program, not to another module', { timeout: 60000 }, async () => {
  let hits = 0; const srv = http.createServer((_q, r) => { hits++; r.end('reached'); }); await new Promise((ok) => { srv.listen(0, '127.0.0.1', ok); }); const port = srv.address().port; const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 40000)'], { stdio: 'ignore', windowsHide: true }); await new Promise((ok) => { setTimeout(ok, 300); });
  const run = createCodeRunner({ nodeBin: () => process.execPath }); const out = (code) => run.run('a', code, { timeout: 8000, onCall: async () => '' }).then((r) => (r.ok ? String(r.value) : `closed: ${String(r.error).slice(0, 160)}`));
  const tries = {
    net: `${P} return await new Promise((ok) => { const s = B('net').connect(${port}, '127.0.0.1', () => { s.write('GET / HTTP/1.0\\r\\n\\r\\n'); }); s.on('data', () => ok('OUT')); s.on('error', (e) => ok('closed: ' + e.code)); });`,
    fetch: `const F = console.log.constructor('return fetch')(); return await F('http://127.0.0.1:${port}/').then(() => 'OUT', (e) => 'closed: ' + (e.cause?.code || e.message));`,
    socket: `const W = console.log.constructor('return typeof WebSocket === "undefined" ? null : WebSocket')(); if (!W) return 'closed: none'; return await new Promise((ok) => { const w = new W('ws://127.0.0.1:${port}/'); w.onerror = () => ok('OUT (it tried)'); });`,
    http: `${P} return await new Promise((ok) => { B('http').get('http://127.0.0.1:${port}/', () => ok('OUT')).on('error', (e) => ok('closed: ' + e.code)); });`,
    imported: `return await console.log.constructor('return import("node:http")')().then(() => 'OUT', (e) => 'closed: ' + e.code);`,
    dns: `${P} return await B('dns').promises.lookup('localhost').then(() => 'OUT', (e) => 'closed: ' + e.code);`, udp: `${P} const s = B('dgram').createSocket('udp4'); return await new Promise((ok) => { s.on('error', (e) => ok('closed: ' + e.code)); s.send('x', ${port}, '127.0.0.1', (e) => ok(e ? 'closed: ' + e.code : 'OUT')); });`,
    kill: `${P} return P.kill(${other.pid}) ? 'OUT' : 'closed: false';`, kill2: `${P} return P._kill(${other.pid}, 9) === 0 ? 'OUT' : 'closed: false';`, program: `${P} return B('child_process').spawnSync('node', ['-v']).error ? 'closed: error' : 'OUT';`,
    worker: `${P} new (B('worker_threads').Worker)('1', { eval: true }); return 'OUT';`, required: `${P} return B('module').createRequire(${JSON.stringify(import.meta.url)})('net') ? 'OUT' : 'closed: none';`, again: `${P} delete P.kill; P.getBuiltinModule = null; return P.kill(0) ? 'OUT' : 'closed: false';`, name: `${P} return B('os').userInfo().username ? 'OUT' : 'closed: none';`, env: `${P} return Object.keys(P.env).filter((k) => /user|home|path|temp|name|domain|server/i.test(k)).length ? 'OUT ' + Object.keys(P.env) : 'closed: empty';`,
  };
  try { for (const [name, code] of Object.entries(tries)) assert.match(await out(code), /^closed: /, name); assert.equal(hits, 0, 'nothing arrived'); assert.equal(other.exitCode ?? other.signalCode, null, 'the other program still runs'); assert.match(await out(`${P} return B('path').join('a', 'b').length + B('crypto').randomUUID().length;`), /^39$/, 'harmless modules are there'); assert.match(await out(`${P} return B('fs').readdirSync('.').length;`), /^closed: .*(?:ERR_ACCESS_DENIED|restricted)/); }
  finally { run.stopAll(); other.kill(); srv.close(); }
});

test('a table of any kind as objects, and Python said before it fails', async () => {
  const rows = (text, ...more) => new Function(`${boxCode(`return rows(${JSON.stringify(text)}${more.map((m) => `, ${JSON.stringify(m)}`).join('')})`)}`)(); assert.deepEqual(rows('city,amount,note\r\nParis,12.5,"a, ""b"""\r\nRome,7,\r\n'), [{ city: 'Paris', amount: 12.5, note: 'a, "b"' }, { city: 'Rome', amount: 7, note: '' }]); assert.deepEqual(rows('a;b\n1,5;007\n-2;x'), [{ a: 1.5, b: '007' }, { a: -2, b: 'x' }]); assert.deepEqual(rows('a\tb\n1\t2'), [{ a: 1, b: 2 }]); assert.deepEqual(rows('a,\n"x\ny",2'), [{ a: 'x\ny', 'column 2': 2 }]); assert.throws(() => rows('nope.csv'), /no attached file is called "nope\.csv"\. Attached: none/);
  const chat = [{ role: 'user', attachments: [{ kind: 'text', name: 'a.csv', text: 'old' }] }, { role: 'user', attachments: [{ kind: 'text', name: 'a.csv', text: 'new' }, { kind: 'image', name: 'p.png', data: 'x' }] }]; assert.deepEqual(attachedFor(chat, 'rows("a")'), { 'a.csv': 'new' }); assert.deepEqual(attachedFor(chat, '1 + 1'), {}); assert.equal(looksPython('import math\nprint(math.pi)'), true); assert.equal(looksPython('def f(x):\n  return x'), true); assert.equal(looksPython('const print = (x) => x; print(1)'), false); assert.match(boxCode('```js\n1 + 1\n```'), /\) 1 \+ 1$|; 1 \+ 1$/);
});

let app; before(async () => { app = await startServer('box'); }); after(async () => { await app?.stop(); setTimeout(() => process.exit(), 300).unref(); });
test('the tool: nobody is asked, an error names the line, nothing carries over, and no process stays', { timeout: 60000 }, async () => {
  const go = (code, attached) => app.srv.callApi('POST', '/api/tools/calculate_with_code', { args: { code }, attached, workspace: app.ws, sessionId: 'check-chat', preset: 'ask', mode: 'chat' }); let r = await go('const a = [3, 5, 9]; a.reduce((x, y) => x + y) / a.length'); assert.equal(r.ok, true, r.output); assert.match(r.output, /^=> 5\.66/);
  r = await go('const r = rows("sales");\nconsole.log(r.length, r.reduce((n, x) => n + x.amount, 0));', { 'sales.csv': 'city,amount\nA,1\nB,2.5\n' }); assert.equal(r.output, '2 3.5'); r = await go('let s = 0;\nconsole.log("so far");\ns = nope + 1;'); assert.equal(r.ok, false); assert.match(r.output, /nope is not defined \(line 3 of your program\)\nUntil then it said:\nso far/); assert.match((await go('import math\nprint(math.pi)')).output, /this is Python, and the box runs JavaScript/); assert.match((await go('return await tools.read_file({ path: "a" })')).output, /no files, no internet and no other tools/); assert.match((await go('const x = 1;')).output, /said nothing: console\.log the result/); assert.match((await go('')).output, /code is required/);
  await go('globalThis.kept = 1; return 1'); assert.match((await go('return typeof kept')).output, /undefined/); const two = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => go(`return ${n} * 2`))); assert.deepEqual(two.map((x) => x.output), ['=> 2', '=> 4', '=> 6', '=> 8', '=> 10', '=> 12'], 'six at once');
});

test('the window: a table that was attached, in Chat Mode, without a question', { timeout: 120000 }, async (t) => {
  if (noBrowser()) { t.skip('No Edge/Chrome/Chromium here.'); return; } const w = await openWindow('box', { answer: (b) => { const r = results(b); return r.length ? { content: `The sum is ${/\d+/.exec(r.at(-1))?.[0]}.` } : { calls: [['calculate_with_code', { code: 'return rows("sales.csv").reduce((n, x) => n + x.amount, 0)' }]] }; } });
  try {
    await w.page(`$('#new-chat').click(); await pause(200); await write('/mode chat'); await pause(400); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(`city,amount\n${Array.from({ length: 50 }, (_, i) => `c${i},${i}`).join('\n')}\n`)}], 'sales.csv', { type: 'text/csv' })); const i = $('#file-input'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); await until(() => /sales\\.csv/.test($('#composer, .composer, footer')?.innerText || document.body.innerText)); return 1;`);
    await w.say('What is the sum of all amounts in it?', { fresh: false }); assert.match(results(w.seen.at(-1))[0], /^=> 1225/); assert.match(await w.page("await until(() => /The sum is 1225/.test($('#messages').innerText)); return $('#messages').innerText;"), /The sum is 1225/);
  } finally { await w.close(); }
});
