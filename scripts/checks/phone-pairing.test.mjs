// Roadmap Later 1, step 3: approve from your phone, with no account. The QR maker (lib/qr.js), checked by reading its
// codes back with a separate decoder below (format bits, codeword order, Reed-Solomon syndromes, the text), and the
// phone bridge (lib/phone.js): one-time codes, keys kept only as hashes, Allow and Deny from the phone, reading only a
// chat that waits for an OK, tries limited. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { qrMatrix, qrSvg } from '../../lib/qr.js';
import { createPhoneBridge, lanAddresses } from '../../lib/phone.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-phone-'));
const stops = [];
after(async () => { for (const s of stops) await s(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

// ---- a separate QR reader (from the standard), to check the maker
const EXP = new Array(512); const LOG = new Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const BLOCKS_M = { 1: [10, [16]], 2: [16, [28]], 3: [26, [44]], 4: [18, [32, 32]], 5: [24, [43, 43]], 6: [16, [27, 27, 27, 27]], 7: [18, [31, 31, 31, 31]], 8: [22, [38, 38, 39, 39]], 9: [22, [36, 36, 36, 37, 37]], 10: [26, [43, 43, 43, 43, 44]] };
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
function readQr({ size, modules }) {
  const v = (size - 17) / 4;
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true; };
  for (const [ox, oy] of [[0, 0], [size - 8, 0], [0, size - 8]]) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) mark(ox + x, oy + y);
  for (let i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
  const al = ALIGN[v];
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === al.at(-1)) || (ax === al.at(-1) && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy); }
  for (let i = 0; i <= 8; i++) { mark(8, i); mark(i, 8); }
  for (let i = 0; i < 8; i++) { mark(size - 1 - i, 8); mark(8, size - 1 - i); }
  if (v >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { mark(size - 11 + j, i); mark(i, size - 11 + j); }
  // format: the first copy, bits 0..14
  const fb = []; for (let i = 0; i <= 5; i++) fb[i] = modules[i][8]; fb[6] = modules[7][8]; fb[7] = modules[8][8]; fb[8] = modules[8][7]; for (let i = 9; i < 15; i++) fb[i] = modules[8][14 - i];
  let f = 0; for (let i = 14; i >= 0; i--) f = (f << 1) | (fb[i] ? 1 : 0);
  const fmt = f ^ 0x5412; const level = fmt >>> 13; const mask = (fmt >>> 10) & 7;
  let rem = fmt >>> 10; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  assert.equal(((fmt >>> 10) << 10) | (rem & 0x3ff), fmt, 'the format bits are a valid BCH code word');
  assert.equal(level, 0, 'error correction level M');
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][mask];
  const bits = [];
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) { const y = upward ? size - 1 - k : k; for (const x of [right, right - 1]) if (!fn[y][x]) bits.push(modules[y][x] !== MASK(x, y)); }
    upward = !upward;
  }
  const [ecc, blocks] = BLOCKS_M[v];
  const words = []; for (let i = 0; i + 8 <= bits.length && words.length < blocks.reduce((a, b) => a + b, 0) + ecc * blocks.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
  // de-interleave and check each block's syndromes
  const dataB = blocks.map(() => []); const eccB = blocks.map(() => []); let k = 0;
  for (let i = 0; i < Math.max(...blocks); i++) blocks.forEach((n, b) => { if (i < n) dataB[b].push(words[k++]); });
  for (let i = 0; i < ecc; i++) blocks.forEach((_, b) => eccB[b].push(words[k++]));
  blocks.forEach((_, b) => {
    const cw = [...dataB[b], ...eccB[b]];
    for (let r = 0; r < ecc; r++) { let s = 0; for (const c of cw) s = gmul(s, EXP[r]) ^ c; assert.equal(s, 0, `block ${b}: syndrome ${r}`); }
  });
  const data = dataB.flat();
  const bitsOf = data.flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >>> (7 - i)) & 1));
  const take = (n) => bitsOf.splice(0, n).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(take(4), 0b0100, 'byte mode');
  const len = take(v <= 9 ? 8 : 16);
  return Buffer.from(Array.from({ length: len }, () => take(8))).toString('utf8');
}

test('QR codes: every version from 1 to 10 reads back to its text, with valid error correction', () => {
  const texts = ['HI', 'http://192.168.1.23:7780/p#K7Q2M9XW4RT8ZP3NBV6C5D1F', 'Ünïcödé ✓ 漢字', 'x'.repeat(60), 'y'.repeat(100), 'z'.repeat(150), 'w'.repeat(213)];
  const versions = new Set();
  for (const t of texts) {
    const m = qrMatrix(t);
    versions.add(m.version);
    assert.equal(m.size, 17 + 4 * m.version);
    assert.equal(readQr(m), t, `version ${m.version}`);
    for (const [x, y] of [[0, 0], [m.size - 7, 0], [0, m.size - 7]]) { assert.equal(m.modules[y][x], true); assert.equal(m.modules[y + 1][x + 1], false); assert.equal(m.modules[y + 3][x + 3], true); } // finders
  }
  assert.ok(versions.has(1) && versions.has(10) && [...versions].some((v) => v >= 7), [...versions].join());
  assert.throws(() => qrMatrix('q'.repeat(300)));
  assert.match(qrSvg('HI'), /^<svg[^>]+viewBox="0 0 29 29"/);
});

test('this PC\'s addresses: home Wi-Fi first, Tailscale marked, link-local and loopback left out', () => {
  const list = lanAddresses({ eth: [{ family: 'IPv4', address: '10.0.0.5', internal: false }], wifi: [{ family: 'IPv4', address: '192.168.1.23', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }], ts: [{ family: 'IPv4', address: '100.101.102.103', internal: false }], lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }], apipa: [{ family: 'IPv4', address: '169.254.3.4', internal: false }] });
  assert.deepEqual(list.map((a) => a.ip), ['192.168.1.23', '10.0.0.5', '100.101.102.103']);
  assert.equal(list[2].tailscale, true);
});

test('the phone bridge: a one-time code pairs a phone, which then allows or denies and reads only a waiting chat', async () => {
  const answers = [];
  const phone = createPhoneBridge({ dataDir: tmp, addresses: () => [{ ip: '127.0.0.1', rank: 0 }], readChat: async (id) => ({ title: 'Fix the build', messages: [{ role: 'user', content: 'run the tests' }, { role: 'tool', content: 'secret output' }, { role: 'assistant', content: 'Running npm test.' }] }), onAnswer: (a) => answers.push(a) });
  const port = 47800 + Math.floor(Math.random() * 1000);
  const st = await phone.start(port, '127.0.0.1');
  stops.push(() => phone.stop());
  assert.equal(st.on, true);
  const base = `http://127.0.0.1:${phone.port}`;
  const html = await (await fetch(`${base}/p`)).text();
  assert.match(html, /Pair this phone/); assert.match(html, /<script nonce="/);
  const csp = (await fetch(`${base}/p`)).headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/); assert.doesNotMatch(csp, /unsafe-inline/);
  const post = (p, b, tok = '') => fetch(`${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-comedy-phone': tok } : {}) }, body: JSON.stringify(b) });
  assert.equal((await post('/p/pair', { code: '000000' })).status, 403, 'no code made yet');
  const pairing = phone.newPairing().pairing;
  assert.match(pairing.code, /^\d{6}$/); assert.match(pairing.url, /^http:\/\/127\.0\.0\.1:\d+\/p#[A-Z2-9]{24}$/); assert.match(pairing.qr, /^<svg/);
  const wrong = pairing.code === '123456' ? '654321' : '123456';
  assert.equal((await post('/p/pair', { code: wrong })).status, 403);
  const ok = await (await post('/p/pair', { code: pairing.code, name: 'Pixel <script>' })).json();
  assert.ok(ok.token?.length > 30); assert.equal(ok.name, 'Pixel script');
  assert.equal((await post('/p/pair', { code: pairing.code })).status, 403, 'a code works once');
  const saved = fs.readFileSync(path.join(tmp, 'phones.json'), 'utf8');
  assert.ok(!saved.includes(ok.token), 'only a hash of the key is kept');
  assert.equal((await fetch(`${base}/p/asks`)).status, 401, 'no key, no requests');
  const get = (p) => fetch(`${base}${p}`, { headers: { 'x-comedy-phone': ok.token } });
  assert.deepEqual((await (await get('/p/asks')).json()).asks, []);
  assert.equal((await get('/p/chat/abc123')).status, 403, 'no chat to read while nothing waits');
  phone.addAsk({ id: 'abc123:call_1', sessionId: 'abc123', chatTitle: 'Fix the build', tool: 'run_command', summary: 'npm test' });
  const asks = (await (await get('/p/asks')).json()).asks;
  assert.deepEqual(asks.map((a) => [a.tool, a.summary]), [['run_command', 'npm test']]);
  const chat = await (await get('/p/chat/abc123')).json();
  assert.deepEqual(chat.messages.map((m) => m.role), ['user', 'assistant'], 'tool output stays on the PC');
  assert.equal((await post('/p/asks/abc123%3Acall_1', { decision: 'once' }, ok.token)).status, 200);
  assert.equal(phone.getAsk('abc123:call_1').answer, 'once'); assert.equal(answers[0].by, 'Pixel script');
  assert.equal((await post('/p/asks/abc123%3Acall_1', { decision: 'deny' }, ok.token)).status, 409, 'answered once');
  assert.equal((await get('/p/chat/abc123')).status, 403, 'answered: the chat is closed again');
  // Five wrong codes void a pairing; a removed phone is shut out.
  const p2 = phone.newPairing().pairing;
  const bad = p2.code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) await post('/p/pair', { code: bad });
  assert.equal((await post('/p/pair', { code: p2.code })).status, 403, 'void after five wrong tries');
  phone.removeDevice(phone.status().devices[0].id);
  assert.equal((await get('/p/asks')).status, 401);
  await phone.stop();
  assert.equal(phone.status().on, false);
});
