// Roadmap steps 4 and 5, and hook parity: network outages kept apart from a busy provider (public/netretry.js), a
// reply cut off mid-stream going on from where it stopped, the server's proxy passing such a cut on instead of ending
// the reply as if it were complete, messages sent while the AI works (public/steering.js), and the same hook events
// fired by the app (public/app.js) and the terminal (cli.js). Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isNetworkError, netDelay, createNetRetry, waitForNet, resumeMessages, joinResumed, RESUME_NOTE, NET_BUDGET_MS } from '../../public/netretry.js';
import { steerNote, hasSteer, injectedPrefix, parseDelivery, DELIVERY_MODES } from '../../public/steering.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-netsteer-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
const err = (message, extra = {}) => Object.assign(new Error(message), extra);

test('network errors: outages are retried, answers from the server are not', () => {
  assert.equal(isNetworkError(err('fetch failed', { cause: { code: 'ENOTFOUND' } })), true);
  assert.equal(isNetworkError(err('x', { code: 'ECONNRESET' })), true);
  assert.equal(isNetworkError(Object.assign(new TypeError('network error'), {})), true, 'Chromium: a body read cut off');
  assert.equal(isNetworkError(Object.assign(new TypeError('Failed to fetch'), {})), true);
  assert.equal(isNetworkError(err('Could not reach api.example.com (the connection was cut)')), true, "the server's own netError text");
  assert.equal(isNetworkError(err('Could not reach api.example.com (no internet or DNS)')), true);
  assert.equal(isNetworkError(err('terminated')), true, 'undici: the stream ended mid-body');
  // connection refused: a VPN coming back for a cloud host, but a local model that is simply not running
  assert.equal(isNetworkError(err('Could not reach 127.0.0.1:11434 (nothing is listening there)')), true);
  assert.equal(isNetworkError(err('Could not reach 127.0.0.1:11434 (nothing is listening there)'), { local: true }), false);
  // not outages
  assert.equal(isNetworkError(err('401 Unauthorized', { status: 401 })), false);
  assert.equal(isNetworkError(err('rate limited', { status: 429, code: 'ECONNRESET' })), false, 'an HTTP answer wins over a code');
  assert.equal(isNetworkError(err('Invalid API key')), false);
  assert.equal(isNetworkError(Object.assign(err('Stopped'), { name: 'AbortError' })), false);
  assert.equal(isNetworkError(null), false);
});

test('network waits: jittered, doubling to a minute, one ten-minute budget a turn', () => {
  assert.equal(netDelay(0, { rand: () => 0 }), 1000); assert.equal(netDelay(0, { rand: () => 1 }), 2000);
  assert.equal(netDelay(3, { rand: () => 0.5 }), 12000);
  assert.equal(netDelay(20, { rand: () => 1 }), 60000, 'capped at a minute');
  const r = createNetRetry({ rand: () => 1 });
  assert.equal(r.next(err('Invalid API key')), null, 'not a network error: no wait');
  let total = 0; let n = 0;
  for (let w; (w = r.next(err('fetch failed', { cause: { code: 'ETIMEDOUT' } }))) != null; n++) total += w;
  assert.equal(total, NET_BUDGET_MS, 'the waits add up to the budget exactly');
  assert.ok(n > 10 && n < 20, `about a dozen tries in ten minutes (${n})`);
  assert.equal(r.attempts, n);
});

test('waiting for the network ends early once online, and Stop ends it at once', async () => {
  let asked = 0;
  const t0 = Date.now();
  await waitForNet(10000, { pollMs: 30, online: async () => ++asked >= 2 });
  assert.ok(Date.now() - t0 < 2000, 'back online: no full wait');
  const ac = new AbortController();
  const p = waitForNet(10000, { signal: ac.signal });
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(p, (e) => e.name === 'AbortError');
});

test('a cut-off reply goes on from where it stopped, without the repeated words', () => {
  const base = [{ role: 'system', content: 's' }, { role: 'user', content: 'Tell me about otters.' }];
  assert.equal(resumeMessages(base, '   '), base, 'nothing said yet: the same request again');
  const next = resumeMessages(base, 'Otters hold hands while they sleep so');
  assert.deepEqual(next.slice(-2), [{ role: 'assistant', content: 'Otters hold hands while they sleep so' }, { role: 'user', content: RESUME_NOTE }]);
  assert.equal(base.length, 2, 'the turn’s own messages are not changed');
  assert.equal(joinResumed('Otters hold hands while they sleep so', ' they do not drift apart.'), 'Otters hold hands while they sleep so they do not drift apart.');
  assert.equal(joinResumed('Otters hold hands while they sleep so', 'while they sleep so they do not drift apart.'), 'Otters hold hands while they sleep so they do not drift apart.', 'a repeated tail is trimmed');
  assert.equal(joinResumed('It is so.', 'so. And'), 'It is so.so. And', 'short overlaps (under 12 characters) are left: they are often real');
  assert.equal(joinResumed('', 'x'), 'x');
});

test('steering: /steer and /inject parsed; one note with what changes course and what only adds context', () => {
  assert.deepEqual(DELIVERY_MODES, ['steer', 'queue', 'inject']);
  assert.deepEqual(parseDelivery('/steer use tabs, not spaces'), { kind: 'steer', text: 'use tabs, not spaces' });
  assert.deepEqual(parseDelivery('  /INJECT the API is v2\nand paginated '), { kind: 'inject', text: 'the API is v2\nand paginated' });
  assert.deepEqual(parseDelivery('/steer'), { kind: 'steer', text: '' });
  assert.equal(parseDelivery('/steering wheel'), null);
  assert.equal(parseDelivery('please /steer'), null);
  const note = steerNote([{ kind: 'steer', text: 'Use tabs.' }, 'Skip the tests.', { kind: 'inject', text: 'The API is v2.' }]);
  assert.match(note, /^\[Mid-turn steering from the user: follow this from your next step on\]:\nUse tabs\.\n\nSkip the tests\./);
  assert.match(note, /\[More context from the user \(no change of plan asked; use it where it helps\)\]:\nThe API is v2\.$/);
  assert.equal(steerNote([{ kind: 'inject', text: 'only context' }]).includes('steering'), false);
  assert.equal(hasSteer([{ kind: 'inject', text: 'x' }]), false);
  assert.equal(hasSteer([{ kind: 'steer', text: ' ' }]), false);
  assert.equal(hasSteer(['go']), true);
  assert.equal(hasSteer(undefined), false);
  assert.equal(injectedPrefix([{ kind: 'inject', text: 'a' }, { kind: 'inject', text: 'b' }]), '[Context the user added earlier]:\na\n\nb\n\n');
  assert.equal(injectedPrefix([]), '');
});

test("the server's proxy passes a reply cut off upstream on as a cut, not as a finished reply", async () => {
  // A model host that starts a streamed reply, then loses the connection.
  const upstream = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write('{"message":{"role":"assistant","content":"Otters hold hands"},"done":false}\n');
      setTimeout(() => res.socket.destroy(), 80);
    });
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  closers.push(() => upstream.close());
  const port = await freePort();
  const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_OLLAMA_START: '1', USERPROFILE: home, HOME: home } });
  closers.push(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  for (const end = Date.now() + 20000; ;) {
    try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) break; } catch { /* not yet */ }
    if (Date.now() > end) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 120));
  }
  const put = await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ ollamaUrl: `http://127.0.0.1:${upstream.address().port}` }) });
  assert.equal(put.ok, true);
  const res = await fetch(`${base}/api/llm/ollama`, { method: 'POST', headers: H, body: JSON.stringify({ path: '/api/chat', payload: { model: 'm', messages: [] } }) });
  assert.equal(res.status, 200);
  let got = '';
  const read = (async () => { const dec = new TextDecoder(); for await (const chunk of res.body) got += dec.decode(chunk, { stream: true }); })();
  const e = await read.then(() => null, (x) => x);
  assert.match(got, /Otters hold hands/, 'the words before the cut still arrive');
  assert.ok(e, 'reading the reply fails instead of ending cleanly');
  assert.equal(isNetworkError(e), true, `the page sees an outage it retries (${e?.message} / ${e?.cause?.code || e?.cause?.message || ''})`);
});

test('hook parity: the app and the terminal fire the same hook events', () => {
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const pick = (src, re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))].sort();
  // The steps' own hooks (Stop, PostToolBatch) fire in the one turn loop both run (public/turnloop.js).
  const loop = fs.readFileSync(path.join(ROOT, 'public', 'turnloop.js'), 'utf8');
  const fromLoop = pick(loop, /host\.runHooks\(\s*'([A-Za-z]+)'/g);
  assert.match(cli, /runHooks: \(event, payload\) => cliHooks\(event,/, 'the CLI runs the loop\'s hooks');
  assert.match(app, /runHooks: \(event, payload\) => runHooksFor\(s, event, payload\)/, 'the app runs the loop\'s hooks');
  const fromCli = [...new Set([...pick(cli, /cliHook(?:s|Bg)\(\s*'([A-Za-z]+)'/g), ...fromLoop])].sort();
  const fromApp = [...new Set([...pick(app, /runHooksFor\([^,]+,\s*'([A-Za-z]+)'/g), ...fromLoop])].sort();
  assert.deepEqual(fromCli, fromApp);
  for (const ev of ['SessionEnd', 'PostToolBatch', 'SubagentStart', 'SubagentStop', 'Notification', 'PostCompact', 'CwdChanged', 'Elicitation', 'ElicitationResult']) assert.ok(fromCli.includes(ev), `the CLI fires ${ev}`);
  // SessionStart and UserPromptSubmit are fired from a loop over their names in both
  assert.match(cli, /\['SessionStart', 'UserPromptSubmit'\]/);
});

test('the CLI and the app use the shared steering and network modules', () => {
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  // Both run the one turn loop (public/turnloop.js), which keeps the network retry and the resumed reply.
  const loop = fs.readFileSync(path.join(ROOT, 'public', 'turnloop.js'), 'utf8');
  assert.match(loop, /from '\.\/netretry\.js'/);
  assert.match(loop, /createNetRetry\(/);
  assert.match(loop, /resumeMessages\(/);
  for (const src of [cli, app]) {
    assert.match(src, /(from|import\()\s*'\.?\/(public\/)?turnloop\.js'/);
    assert.match(src, /runTurnLoop\(host, /);
    assert.match(src, /from '\.?\/(public\/)?netretry\.js'/);
    assert.match(src, /from '\.?\/(public\/)?steering\.js'/);
    assert.match(src, /waitForNet\(/);
    assert.match(src, /steerNote\(/);
  }
  assert.match(cli, /'\/steer ', '\/inject '/, 'the terminal completes /steer and /inject');
  assert.match(app, /\['\/steer', /, 'the app lists /steer');
  assert.match(app, /e\.ctrlKey \|\| e\.metaKey\) && !e\.shiftKey && !e\.isComposing && state\.current && isRunning/, 'Ctrl+Enter steers a running turn');
});

test('the terminal: a reply the network cuts off goes on from where it stopped (mock Ollama)', { timeout: 90000 }, async () => {
  const home = path.join(tmp, 'cli-home'); const data = path.join(tmp, 'cli-data'); const ws = path.join(tmp, 'cli-ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  const bodies = [];
  // First call: half a sentence, then the connection is lost. Second call: the rest, starting with a repeated tail.
  const mock = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'mock-model' }] })); return; }
    if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: [] })); return; }
    if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body));
      res.setHeader('content-type', 'application/x-ndjson');
      const line = (o) => `${JSON.stringify(o)}\n`;
      if (bodies.length === 1) { res.write(line({ message: { role: 'assistant', content: 'Otters hold hands while they sleep' }, done: false })); setTimeout(() => res.socket.destroy(), 60); return; }
      res.end(line({ message: { role: 'assistant', content: 'while they sleep so they do not drift apart.' }, done: false }) + line({ done: true, prompt_eval_count: 10, eval_count: 10 }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${mock.address().port}` }));
  try {
    const out = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'tell me about otters', '--model', 'ollama:mock-model', '--mode', 'chat', '--perm', 'reads', '--no-save', '--max-turns', '3', '-C', ws], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '';
      child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { text += d; });
      const t = setTimeout(() => { child.kill(); resolve(`${text}\n[timeout]`); }, 60000);
      child.on('exit', () => { clearTimeout(t); resolve(text); });
    });
    assert.equal(bodies.length, 2, `one try again after the cut\n${out.slice(-1500)}`);
    assert.match(out, /connection dropped mid-reply/i);
    const second = bodies[1].messages;
    assert.equal(second.at(-2).role, 'assistant'); assert.equal(second.at(-2).content, 'Otters hold hands while they sleep', 'the words already said go back as the assistant’s');
    assert.equal(second.at(-1).content, RESUME_NOTE);
  } finally { mock.close(); }
});
