// Regression checks for Bug Sweep Round 2 — Group 8A (extract, pdftext, exporthtml, accessrules, trust, sdkapi, chatimport, webimages).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { unzip, decodeEntities, relsOf } from '../../lib/extract.js';
import { pdfParts } from '../../lib/pdftext.js';
import { exportHtml, exportMarkdown } from '../../lib/exporthtml.js';
import { createAccessRules } from '../../lib/accessrules.js';
import { createTrustStore } from '../../lib/trust.js';
import { createSdkApi, sessionToMarkdown } from '../../lib/sdkapi.js';
import { readChatFile } from '../../lib/chatimport.js';
import { formatFoundImages } from '../../lib/webimages.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-g8a-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('extract: handles truncated ZIP safely, guards decodeEntities code points, and tolerates malformed external rels', () => {
  const trunc = Buffer.alloc(24);
  trunc.writeUInt32LE(0x06054b50, 0);
  trunc.writeUInt16LE(1, 10);
  trunc.writeUInt32LE(22, 16); // points past end of buffer -> RangeError before fix
  assert.throws(() => unzip(trunc), /Not a valid ZIP/i);

  assert.equal(decodeEntities('ok &#9999999; &#xFFFFFF; &lt;a&gt;'), 'ok &#9999999; &#xFFFFFF; <a>');

  const relXml = '<Relationships><Relationship Id="rId1" Target="http://[::1" TargetMode="External"/><Relationship Id="rId2" Target="slides/slide1.xml"/></Relationships>';
  const rels = relsOf(() => relXml, 'ppt/presentation.xml');
  assert.equal(rels.get('rId2'), 'ppt/slides/slide1.xml');
});

test('pdftext: corrupt ObjStm with huge /N does not hang or freeze', () => {
  const payload = zlib.deflateSync(Buffer.from('10 0\n<< /Type /Catalog >>'));
  const pdf = Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /ObjStm /N 999999999 /First 5 /Filter /FlateDecode /Length ${payload.length} >>\nstream\n`),
    payload,
    Buffer.from('\nendstream\nendobj\n2 0 obj\n<< /Length 22 >>\nstream\nBT /F1 12 Tf (Hi) Tj ET\nendstream\nendobj\n'),
  ]);
  const t0 = Date.now();
  const out = pdfParts(pdf);
  assert.ok(Date.now() - t0 < 2000, 'corrupt /N must not freeze parsing');
  assert.match(out.parts[0].text, /Hi/);
});

test('exporthtml: sanitizeSvg blocks slash-separated event handlers and data:text/html; invalid updated date does not crash', () => {
  const session = {
    title: 'Test',
    updated: 'not-a-valid-date',
    messages: [{ role: 'assistant', content: '```mermaid\ngraph TD\nA-->B\n```' }],
  };
  const maliciousSvg = '<svg/onload=alert(1)><a href="data:text/html,<script>alert(1)</script>"><text>hi</text></a><iframe src="https://evil.test"></iframe></svg>';
  const html = exportHtml(session, { diagrams: { 'graph TD\nA-->B': maliciousSvg } });
  assert.ok(!/onload\s*=/i.test(html), `slash-separated onload survived sanitizeSvg: ${html}`);
  assert.ok(!/data:text\/html/i.test(html), 'data:text/html href survived sanitizeSvg');
  assert.ok(!/<iframe\b/i.test(html), 'iframe survived sanitizeSvg');

  const md = exportMarkdown(session);
  assert.match(md, /# Test/);
});

test('accessrules: blockedAddress catches IPv4-mapped IPv6 and AWS IPv6 metadata; webPolicy handles *.domain allowlist entries', () => {
  const ar = createAccessRules({
    commandPolicy: () => '',
    insideDir: () => true,
    normalizeInternet: (v) => v || 'on',
    policyFile: () => '',
    projectOf: () => null,
    protectedPatterns: () => [],
    resolveIn: (w, p) => path.resolve(w || tmp, p),
    ruleFor: () => null,
    trustStore: { isRestricted: () => false },
    live: { PORT: 3456, settings: { permissions: { internetAccess: 'allowlist', allowlistDomains: ['*.example.com', 'https://docs.test/path'] } }, flagRules: [] },
  });
  assert.ok(ar.blockedAddress('http://[::ffff:127.0.0.1]:3456/api/tool'), 'must block [::ffff:127.0.0.1]:PORT');
  assert.ok(ar.blockedAddress('http://[::ffff:0.0.0.0]:3456/api/tool'), 'must block [::ffff:0.0.0.0]:PORT');
  assert.ok(ar.blockedAddress('http://[::ffff:169.254.169.254]/latest/meta-data'), 'must block [::ffff:169.254.169.254]');
  assert.ok(ar.blockedAddress('http://[fd00:ec2::254]/latest/meta-data'), 'must block AWS IPv6 IMDS');
  assert.ok(ar.blockedAddress('http://metadata.goog/computeMetadata/v1/'), 'must block metadata.goog');
  assert.equal(ar.webPolicy('web_fetch', { url: 'https://sub.example.com/a' }, tmp), null, '*.example.com should allow sub.example.com');
  assert.equal(ar.webPolicy('web_fetch', { url: 'https://docs.test/x' }, tmp), null, 'https://docs.test/path should allow docs.test');
});

test('trust: revoking trust on a migrated settings.projects folder keeps it untrusted', () => {
  const proj = path.join(tmp, 'proj-trust');
  fs.mkdirSync(proj, { recursive: true });
  const settings = { projects: [{ path: proj }] };
  const store = createTrustStore({ dataDir: path.join(tmp, 'trust-data'), getSettings: () => settings });
  assert.equal(store.getState(proj, settings).state, 'trusted');
  const after = store.revoke(proj);
  assert.equal(after.state, 'untrusted', 'revoked project must not immediately re-migrate back to trusted');
  assert.equal(store.getState(proj, settings).state, 'untrusted');
});

test('sdkapi: handles malformed session id encoding, invalid created date, and concurrent prompt startup race', async () => {
  assert.doesNotThrow(() => sessionToMarkdown({ title: 'T', created: 'not-a-date', messages: [] }));
  const sent = [];
  const doc = { id: 'sess1', title: 'S', workspace: tmp, messages: [] };
  let spawns = 0;
  const api = createSdkApi({
    dataDir: path.join(tmp, 'sdk-data'),
    cliPath: path.join(tmp, 'fake-cli.mjs'),
    getSettings: () => ({}),
    allSessions: async () => [doc],
    readSession: async (id) => (id === 'sess1' ? doc : null),
    writeSession: async () => {},
    deleteSession: async () => {},
    summarize: (s) => s,
    newId: () => 'new1',
    listCheckpoints: async () => [],
    restoreCheckpoint: async () => ({}),
    send: (_res, code, body) => { sent.push({ code, body }); return true; },
    readBody: async () => ({ prompt: 'hello', stream: false }),
    writeToken: false,
    log: () => {},
    spawnImpl: () => {
      spawns++;
      const child = new EventEmitter();
      child.exitCode = null;
      child.signalCode = null;
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => { child.exitCode = 0; child.emit('exit', 0); };
      child.stdin.on('data', (chunk) => {
        for (const line of String(chunk).split('\n').filter(Boolean)) {
          const msg = JSON.parse(line);
          if (msg.type === 'user') {
            setTimeout(() => child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'turn', result: 'done' })}\n`), 20);
          }
        }
      });
      setTimeout(() => child.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess1' })}\n`), 60);
      return child;
    },
  });
  await api.handleRequest({ method: 'GET', headers: {} }, {}, new URL('http://127.0.0.1/api/sdk/sessions/%ZZ'));
  assert.equal(sent[0]?.code, 400);

  // Two concurrent prompts while child is still initializing: second must get 409, first must finish cleanly (no hang)
  const p1 = api.handleRequest({ method: 'POST', headers: {} }, {}, new URL('http://127.0.0.1/api/sdk/sessions/sess1/prompt'));
  const p2 = api.handleRequest({ method: 'POST', headers: {} }, {}, new URL('http://127.0.0.1/api/sdk/sessions/sess1/prompt'));
  await Promise.race([
    Promise.all([p1, p2]),
    new Promise((_, rej) => setTimeout(() => rej(new Error('concurrent prompt race hung')), 1500)),
  ]);
  const codes = sent.slice(1).map((x) => x.code).sort();
  assert.deepEqual(codes, [200, 409]);
  assert.equal(spawns, 1);
  api.stopAll();
});

test('chatimport: out-of-range numeric HTML entities do not crash readChatFile', () => {
  const html = '<!doctype html><html><body><article class="chat"><header><h1>T &#9999999;</h1><p class="meta"></p></header><section class="msg user"><div class="who">You</div><div class="bubble" data-md="hi &#xFFFFFF; &amp; ok">hi</div></section></article></body></html>';
  const r = readChatFile({ name: 'chat.html', text: html });
  assert.equal(r.sessions.length, 1);
  assert.match(r.sessions[0].messages[0].content, /&#xFFFFFF; & ok/);
});

test('webimages: formatFoundImages handles empty images array without throwing', () => {
  assert.doesNotThrow(() => formatFoundImages({ query: 'cats', count: 3, images: [] }));
});
