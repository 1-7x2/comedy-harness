// Notifications for "Approve from your phone" (lib/phonealerts.js, used by lib/phone.js): a stand-in for the ntfy
// Android app, asking for what the app asks for (v1.25.2: /<channel>/json, ?poll=1, /auth, /ws, and the POST of a
// notification's button), against a real phone bridge on this PC only. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createPhoneBridge } from '../../lib/phone.js';
import { channelOf } from '../../lib/phonealerts.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-alerts-'));
const stops = [];
after(async () => { for (const s of stops) await s(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

const until = async (fn, what, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) assert.fail(`waited too long for ${what}`); await new Promise((r) => setTimeout(r, 10)); } };

async function bridge(name) {
  const dataDir = path.join(tmp, name); fs.mkdirSync(dataDir, { recursive: true });
  const answers = [];
  const phone = createPhoneBridge({ dataDir, addresses: () => [{ ip: '127.0.0.1', rank: 0 }], onAnswer: (a) => answers.push(a) });
  await phone.start(48900 + Math.floor(Math.random() * 1000), '127.0.0.1');
  stops.push(() => phone.stop());
  const base = `http://127.0.0.1:${phone.port}`;
  const pair = async (who) => (await (await fetch(`${base}/p/pair`, { method: 'POST', body: JSON.stringify({ code: phone.newPairing().pairing.code, name: who }) })).json()).token;
  const page = async (token) => (await fetch(`${base}/p/asks`, { headers: { 'x-comedy-phone': token } })).json();
  return { dataDir, phone, base, answers, pair, page };
}
// The app's open connection: every line is a JSON message.
function listen(base, channel, since = 'none') {
  const got = []; const ac = new AbortController(); const st = { got, status: 0, closed: false, stop: () => ac.abort() };
  st.done = (async () => {
    try {
      const r = await fetch(`${base}/${channel}/json?since=${since}`, { signal: ac.signal }); st.status = r.status;
      let buf = ''; const dec = new TextDecoder();
      for await (const chunk of r.body) { buf += dec.decode(chunk, { stream: true }); for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) got.push(JSON.parse(buf.slice(0, i))); }
    } catch { /* closed */ }
    st.closed = true;
  })();
  stops.push(() => st.stop());
  return st;
}
const press = (a) => fetch(a.url, { method: a.method, headers: a.headers || {}, body: a.body });
const ask = (n, extra = {}) => ({ id: `chat1:call_${n}`, sessionId: 'chat1', chatTitle: 'run node --version', tool: 'run_command', summary: 'node --version', ...extra });

test('a paired phone gets a link for the app, and each request arrives as a notification with Allow and Deny', async () => {
  const { dataDir, phone, base, answers, pair, page } = await bridge('one');
  const token = await pair('Galaxy');
  const al = (await page(token)).alerts;
  const link = new URL(al.link.replace(/^ntfy:/, 'http:'));
  assert.equal(link.host, `127.0.0.1:${phone.port}`); assert.equal(link.searchParams.get('secure'), 'false', 'the app uses https unless told');
  const channel = link.pathname.slice(1);
  assert.match(channel, /^[-_A-Za-z0-9]{1,64}$/, 'a name the app accepts'); assert.equal(channel, channelOf(token));
  assert.equal(al.on, false); assert.equal(al.before, false); assert.equal(phone.status().devices[0].alerts, false);
  assert.ok(!fs.readFileSync(path.join(dataDir, 'phones.json'), 'utf8').includes(channel), 'only a hash of the channel is kept');

  assert.deepEqual(await (await fetch(`${base}/${channel}/auth`)).json(), { success: true });
  const app = listen(base, channel);
  await until(() => app.got.length, 'the open line');
  assert.equal(app.got[0].event, 'open'); assert.equal(phone.status().devices[0].alerts, true);
  assert.equal((await page(token)).alerts.on, true);

  phone.addAsk(ask(1));
  const m = await until(() => app.got.find((x) => x.event === 'message'), 'the notification');
  assert.equal(m.topic, channel); assert.equal(m.title, 'Comedy Harness needs your OK'); assert.equal(m.message, 'run node --version\nrun_command: node --version');
  assert.equal(m.priority, 4, 'pops up on the screen'); assert.equal(m.click, `${base}/p`); assert.equal(typeof m.time, 'number'); assert.ok(m.id && m.sequence_id === m.id);
  assert.deepEqual(m.actions.map((a) => [a.id, a.action, a.label, a.clear, a.method]), [['once', 'http', 'Allow', true, 'POST'], ['deny', 'http', 'Deny', true, 'POST']]);
  assert.equal((await press(m.actions[0])).status, 200);
  assert.equal(phone.getAsk('chat1:call_1').answer, 'once'); assert.equal(answers[0].by, 'Galaxy');
  const gone = await until(() => app.got.find((x) => x.event === 'message_clear'), 'the notification to be taken away');
  assert.equal(gone.sequence_id, m.id); assert.equal(gone.topic, channel);
  assert.equal((await press(m.actions[1])).status, 409, 'answered once');

  phone.addAsk(ask(2));
  const m2 = await until(() => app.got.find((x) => x.event === 'message' && x.id !== m.id), 'the second notification');
  assert.equal((await press(m2.actions[1])).status, 200); assert.equal(phone.getAsk('chat1:call_2').answer, 'deny');
});

test('two phones: both are told, with buttons of their own, and the answer of one clears the other', async () => {
  const { phone, base, answers, pair, page } = await bridge('two');
  const ta = await pair('A'); const tb = await pair('B'); await page(ta); await page(tb);
  const a = listen(base, channelOf(ta)); const b = listen(base, channelOf(tb));
  await until(() => a.got.length && b.got.length, 'both to be open');
  phone.addAsk(ask(1));
  const [ma, mb] = await until(() => { const l = [a, b].map((x) => x.got.find((y) => y.event === 'message')); return l.every(Boolean) && l; }, 'both notifications');
  assert.notEqual(ma.actions[0].url, mb.actions[0].url);
  assert.equal((await press(mb.actions[1])).status, 200); assert.equal(answers[0].by, 'B'); assert.equal(answers[0].answer, 'deny');
  assert.equal((await until(() => a.got.find((x) => x.event === 'message_clear'), 'A to be cleared')).sequence_id, ma.id);
  assert.equal((await press(ma.actions[0])).status, 409); assert.equal(answers.length, 1);
  // Answered in the app: gone from both.
  phone.addAsk(ask(2)); await until(() => a.got.filter((x) => x.event === 'message').length === 2, 'the next one');
  phone.removeAsk('chat1:call_2');
  await until(() => [a, b].every((x) => x.got.filter((y) => y.event === 'message_clear').length === 2), 'both to be cleared');
});

test('a phone that comes back gets what still waits, and what was answered meanwhile is taken away', async () => {
  const { phone, base, pair, page } = await bridge('three');
  const token = await pair('A'); await page(token); const ch = channelOf(token);
  const first = listen(base, ch);
  await until(() => first.got.length, 'the open line');
  phone.addAsk(ask(1)); phone.addAsk(ask(2, { summary: 'npm test' }));
  const [m1, m2] = await until(() => { const l = first.got.filter((x) => x.event === 'message'); return l.length === 2 && l; }, 'two notifications');
  first.stop(); await first.done;
  await until(() => !phone.status().devices[0].alerts, 'the phone to be gone');
  phone.removeAsk('chat1:call_1'); // answered in the app
  phone.addAsk(ask(3, { summary: 'git push' }));
  assert.equal((await press(m1.actions[0])).status, 409, 'its buttons stop working');
  const again = listen(base, ch, m2.id);
  await until(() => again.got.filter((x) => x.event === 'message').length === 2, 'what still waits');
  assert.equal(again.got.find((x) => x.event === 'message_clear').sequence_id, m1.id);
  const back = again.got.filter((x) => x.event === 'message');
  assert.equal(back[0].id, m2.id, 'the same id, so the app does not show it twice'); assert.deepEqual(back[0].actions, m2.actions); assert.match(back[1].message, /git push/);
  // The app's check in the background: the same list, then the end.
  const lines = (await (await fetch(`${base}/${ch}/json?poll=1&since=all`)).text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.id), back.map((l) => l.id));
});

test('the same request sent twice keeps its notification; a request of another id gets its own', async () => {
  const { phone, base, pair, page } = await bridge('four');
  const token = await pair('A'); await page(token);
  const app = listen(base, channelOf(token));
  await until(() => app.got.length, 'the open line');
  phone.addAsk(ask(1)); phone.addAsk(ask(1)); phone.addAsk(ask(2));
  await until(() => app.got.filter((x) => x.event === 'message').length === 3, 'the messages');
  assert.equal(new Set(app.got.filter((x) => x.event === 'message').map((x) => x.id)).size, 2);
});

test('only a paired phone listens: unknown names, removed phones and guessed keys get nothing', async () => {
  const { phone, base, pair, page } = await bridge('five');
  const token = await pair('A'); await page(token); const ch = channelOf(token);
  for (const p of [`/${channelOf('x')}/json`, '/comedy/json', `/${channelOf('x')}/auth`, `/${channelOf('x')}/json?poll=1`]) assert.equal((await fetch(base + p)).status, 403, p);
  assert.equal((await fetch(`${base}/${ch}`, { method: 'POST', body: 'hi' })).status, 404, 'nobody can send into a channel');
  assert.equal((await fetch(`${base}/p/do/${'A'.repeat(32)}`, { method: 'POST', body: '{"decision":"once"}' })).status, 409);
  // After pairing again the app joins the old and the new channel of this PC in one connection: the paired one works.
  const app = listen(base, `${channelOf('old')},${ch}`);
  await until(() => app.got.length, 'the open line');
  phone.addAsk(ask(1));
  const m = await until(() => app.got.find((x) => x.event === 'message'), 'the notification');
  assert.equal(m.topic, ch);
  assert.equal((await fetch(m.actions[0].url, { method: 'POST', body: '{"decision":"always"}' })).status, 409, 'only Allow and Deny');
  assert.equal(phone.getAsk('chat1:call_1').answer, null);
  phone.removeDevice(phone.status().devices[0].id);
  await app.done;
  assert.equal((await press(m.actions[0])).status, 409); assert.equal((await fetch(`${base}/${ch}/json`)).status, 403);
  assert.equal(phone.getAsk('chat1:call_1').answer, null);
});

test('a test notification, a restart, and switching the feature off with a phone still listening', async () => {
  const { dataDir, phone, base, pair, page } = await bridge('six');
  const token = await pair('A'); await page(token); const ch = channelOf(token);
  const send = async () => (await (await fetch(`${base}/p/test`, { method: 'POST', headers: { 'x-comedy-phone': token }, body: '{}' })).json()).ok;
  assert.equal((await fetch(`${base}/p/test`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal(await send(), false, 'no app listens yet');
  const app = listen(base, ch);
  await until(() => app.got.length, 'the open line');
  assert.equal(await send(), true);
  const m = await until(() => app.got.find((x) => x.event === 'message'), 'the test notification');
  assert.equal(m.title, 'Notifications work'); assert.equal(m.actions, undefined);
  assert.equal((await page(token)).alerts.before, true);
  const t0 = Date.now(); await phone.stop(); await app.done;
  assert.ok(Date.now() - t0 < 2000, 'an open connection does not hold it up');
  // Another run of the app reads the phones back: the same channel still works.
  const next = createPhoneBridge({ dataDir, addresses: () => [] });
  await next.start(48900 + Math.floor(Math.random() * 1000), '127.0.0.1'); stops.push(() => next.stop());
  assert.equal((await fetch(`http://127.0.0.1:${next.port}/${ch}/auth`)).status, 200);
});

test('an answered notification also leaves the app\'s list, after the app saved the button that worked', async () => {
  const { phone, base, pair, page } = await bridge('list');
  const token = await pair('A'); await page(token); const ch = channelOf(token);
  const app = listen(base, ch);
  await until(() => app.got.length, 'the open line');
  phone.addAsk(ask(1));
  const m = await until(() => app.got.find((x) => x.event === 'message'), 'the notification');
  assert.equal((await press(m.actions[0])).status, 200); const t0 = Date.now();
  const del = await until(() => app.got.find((x) => x.event === 'message_delete'), 'the message to be deleted');
  assert.equal(del.sequence_id, m.id); assert.equal(del.topic, ch);
  assert.ok(Date.now() - t0 > 1000, 'not at once: the app saves the message again when its button worked');
  // Answered while the phone was away: both at once when it is back, since no button is being pressed there.
  phone.addAsk(ask(2)); const m2 = await until(() => app.got.find((x) => x.event === 'message' && x.id !== m.id), 'the next one');
  app.stop(); await app.done; await until(() => !phone.status().devices[0].alerts, 'the phone to be gone');
  phone.removeAsk('chat1:call_2');
  const again = listen(base, ch);
  const gone = await until(() => { const l = again.got.filter((x) => x.sequence_id === m2.id); return l.length === 2 && l; }, 'both messages');
  assert.deepEqual(gone.map((x) => x.event), ['message_clear', 'message_delete']);
});

test('the same button pressed again is fine; the other one is refused', async () => {
  const { phone, base, answers, pair, page } = await bridge('again');
  const token = await pair('A'); await page(token);
  const app = listen(base, channelOf(token));
  await until(() => app.got.length, 'the open line');
  phone.addAsk(ask(1));
  const m = await until(() => app.got.find((x) => x.event === 'message'), 'the notification');
  assert.equal((await press(m.actions[0])).status, 200); assert.equal((await press(m.actions[0])).status, 200);
  phone.removeAsk('chat1:call_1'); // the app took the answer
  assert.equal((await press(m.actions[0])).status, 200, 'also later'); assert.equal((await press(m.actions[1])).status, 409);
  assert.equal(answers.length, 1, 'it counts once');
  phone.removeDevice(phone.status().devices[0].id);
  assert.equal((await press(m.actions[0])).status, 409, 'not from a phone that was removed');
});

test('the same over a WebSocket, with the app\'s pings answered', async () => {
  const { phone, base, pair, page } = await bridge('seven');
  const token = await pair('A'); await page(token); const ch = channelOf(token);
  const open = (name) => new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const r = http.get(`${base}/${name}/ws?since=none`, { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': key } });
    r.on('upgrade', (res, socket, head) => {
      assert.equal(res.headers['sec-websocket-accept'], crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64'));
      const frames = []; let buf = Buffer.from(head);
      const read = () => { for (;;) { if (buf.length < 2) return; let len = buf[1] & 127; let off = 2; if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } if (buf.length < off + len) return; frames.push({ op: buf[0] & 15, data: buf.subarray(off, off + len).toString('utf8') }); buf = buf.subarray(off + len); } };
      read(); socket.on('data', (d) => { buf = Buffer.concat([buf, d]); read(); }); socket.on('error', () => {});
      stops.push(() => socket.destroy());
      resolve({ socket, frames, texts: () => frames.filter((f) => f.op === 1).map((f) => JSON.parse(f.data)) });
    });
    r.on('response', (res) => { res.resume(); resolve({ status: res.statusCode }); }); r.on('error', reject);
  });
  const masked = (op, text) => { const d = Buffer.from(text); const mask = crypto.randomBytes(4); return Buffer.concat([Buffer.from([0x80 | op, 0x80 | d.length]), mask, d.map((b, i) => b ^ mask[i % 4])]); };
  assert.equal((await open(channelOf('x'))).status, 403);
  assert.equal((await open(`${ch}/x`)).status, 404);
  const ws = await open(ch);
  await until(() => ws.texts().length, 'the open message');
  phone.addAsk(ask(1, { summary: `echo ${'ü'.repeat(300)}` }));
  const m = await until(() => ws.texts().find((x) => x.event === 'message'), 'the notification');
  assert.match(m.message, /ü{300}$/);
  ws.socket.write(Buffer.concat([masked(9, 'one'), masked(9, 'two').subarray(0, 3)]));
  await until(() => ws.frames.some((f) => f.op === 10 && f.data === 'one'), 'the answer to a ping');
  assert.equal((await press(m.actions[0])).status, 200); assert.equal(phone.getAsk('chat1:call_1').answer, 'once');
  await until(() => ws.texts().some((x) => x.event === 'message_clear'), 'the notification to be taken away');
  ws.socket.destroy();
  await until(() => !phone.status().devices[0].alerts, 'the phone to be gone');
});

test('the phone\'s page: the two steps, the app\'s link and the store links, and no outside files', async () => {
  const { base } = await bridge('eight');
  const html = await (await fetch(`${base}/p`)).text();
  for (const s of ['Connect ntfy', 'https://play.google.com/store/apps/details?id=io.heckel.ntfy', 'https://f-droid.org/packages/io.heckel.ntfy/', 'On iPhone and iPad']) assert.ok(html.includes(s), s);
  const script = html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script), 'the page\'s script parses');
  assert.doesNotMatch(html, /<(?:script|link|img)[^>]+(?:src|href)="https?:/);
});
