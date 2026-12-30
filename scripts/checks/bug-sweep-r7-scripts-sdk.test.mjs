import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

import { ComedyClient, readSdkToken } from '../../sdk/js/index.mjs';
import { checkFiles } from '../release/files.mjs';
import { parseNumstat, bigChange } from '../release/big-change.mjs';
import { nameIn } from '../guide/build.mjs';
import { renderCommandsPage } from '../docs/commands.mjs';
import { resolve as resolveFilmHook } from '../film-hooks.mjs';

const ROOT = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r7-scripts-'));
after(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* ok */ }
});

function findPython() {
  for (const cmd of ['python', 'python3', 'py']) {
    try {
      const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', timeout: 10000, windowsHide: true });
      if (r.status === 0 && /Python 3\./.test(`${r.stdout || ''}${r.stderr || ''}`)) return cmd;
    } catch { /* next */ }
  }
  return '';
}
const PY = findPython();

test('sdk/js: explicit tokenFile/dataDir overrides COMEDY_SDK_TOKEN, SSE keeps null/primitive/trailing-event, exportSession accepts MD', async () => {
  const dir = path.join(tmp, 'js-tok');
  fs.mkdirSync(dir, { recursive: true });
  const tokFile = path.join(dir, 'sdk-token');
  fs.writeFileSync(tokFile, 'explicit-file-token\n', 'utf8');

  const prev = process.env.COMEDY_SDK_TOKEN;
  process.env.COMEDY_SDK_TOKEN = 'env-token';
  try {
    assert.equal(readSdkToken({ tokenFile: tokFile }), 'explicit-file-token');
    assert.equal(readSdkToken({ dataDir: dir }), 'explicit-file-token');
    assert.equal(readSdkToken(), 'env-token');
  } finally {
    if (prev === undefined) delete process.env.COMEDY_SDK_TOKEN;
    else process.env.COMEDY_SDK_TOKEN = prev;
  }

  // Test SSE parsing with JSON null, primitive, and trailing chunk without final newline (with event:/id:).
  let lastAccept = '';
  const fakeFetch = async (url, init) => {
    lastAccept = init?.headers?.accept || '';
    if (url.endsWith('/events')) {
      const payload = 'event: ping\ndata: null\n\nevent: num\ndata: 42\n\nevent: tail\nid: 7\ndata: {"ok":true}';
      return new Response(new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(payload)); c.close(); },
      }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    if (url.includes('/export')) {
      return new Response('# Title\n', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.endsWith('/empty')) {
      return new Response('', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const client = new ComedyClient({ token: 't', fetchImpl: fakeFetch });
  const events = [];
  for await (const ev of client.streamEvents('s1')) events.push(ev);
  assert.deepEqual(events, [
    { type: 'ping', data: null },
    { type: 'num', data: 42 },
    { type: 'tail', seq: 7, ok: true },
  ]);

  const md = await client.exportSession('s1', { format: 'MD' });
  assert.equal(md, '# Title\n');
  assert.equal(lastAccept, 'text/markdown');

  const empty = await client._request('/empty');
  assert.deepEqual(empty, {});
});

test('sdk/python: explicit token_file/data_dir overrides env, empty JSON dict HTTP error does not stringify None, unicode SSE id does not crash', { skip: PY ? false : 'Python 3 not found' }, async () => {
  const dir = path.join(tmp, 'py-tok');
  fs.mkdirSync(dir, { recursive: true });
  const tokFile = path.join(dir, 'sdk-token');
  fs.writeFileSync(tokFile, 'py-explicit-token\n', 'utf8');

  const srv = http.createServer((req, res) => {
    if (req.url === '/api/sdk/info') {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end('{}');
      return;
    }
    if (req.url === '/api/sdk/sessions/s1/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      // U+00B2 superscript 2: "²".isdigit() is True in Python, but int("²") raises ValueError.
      res.end('event: note\nid: \u00b2\ndata: {"ok":true}\n\n');
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const pyCode = `
import os, sys
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'sdk', 'python'))})
from comedy_client import ComedyClient, ComedyError, read_sdk_token

assert read_sdk_token(token_file=${JSON.stringify(tokFile)}) == 'py-explicit-token'
assert read_sdk_token(data_dir=${JSON.stringify(dir)}) == 'py-explicit-token'
assert read_sdk_token() == 'py-env-token'

c = ComedyClient(base_url='http://127.0.0.1:${srv.address().port}', token='t')
try:
    c.info()
    raise AssertionError('expected ComedyError')
except ComedyError as e:
    assert str(e) != 'None', f'got literal None: {e!r}'
    assert e.status == 400

evs = list(c.stream_events('s1'))
assert evs == [{'type': 'note', 'ok': True}], evs
print('OK')
`;
    const child = spawn(PY, ['-c', pyCode], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, COMEDY_SDK_TOKEN: 'py-env-token', PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += String(d); });
    child.stderr.on('data', (d) => { stderr += String(d); });
    const status = await new Promise((resolve) => child.on('exit', resolve));
    assert.equal(status, 0, `Python checks failed:\n${stderr}\n${stdout}`);
    assert.match(stdout, /OK/);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('scripts/release/files: checkFiles rejects NaN/missing size and duplicate entries, and list rejects prototype platform', () => {
  const version = '1.0.5';
  const badSize = [{ name: 'comedy-harness-1.0.5-windows-x64.zip', size: Number.NaN, sha256: 'a'.repeat(64) }];
  const probs = checkFiles(version, badSize);
  assert.ok(probs.some((p) => /too small|invalid size/i.test(p)), `expected size error, got: ${probs.join('; ')}`);

  const dup = [
    { name: 'comedy-harness-1.0.5-windows-x64.zip', size: 120e6, sha256: 'a'.repeat(64) },
    { name: 'comedy-harness-1.0.5-windows-x64.zip', size: 120e6, sha256: 'b'.repeat(64) },
  ];
  const dupProbs = checkFiles(version, dup);
  assert.ok(dupProbs.some((p) => /duplicate/i.test(p)), `expected duplicate error, got: ${dupProbs.join('; ')}`);

  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release', 'files.mjs'), 'list', 'constructor', '1.0.5', path.join(tmp, 'out.json')], { encoding: 'utf8', windowsHide: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Unknown platform "constructor"/);
});

test('scripts/release/big-change: rename out of a folder ({sub => }/server.js) has no leading slash and counts as core app code', () => {
  const rows = parseNumstat('30\t5\t{sub => }/server.js\n');
  assert.equal(rows[0].file, 'server.js');
  const res = bigChange(rows);
  assert.equal(res.coreLines, 35);
  assert.equal(res.appFiles, 1);
  assert.equal(res.big, true);
});

test('scripts/guide & docs & film-hooks: guard Object.prototype keys instead of leaking functions', () => {
  assert.throws(() => nameIn('en', 'constructor'), /The app has no/);
  assert.throws(() => renderCommandsPage('constructor'), /No fixed docs copy/);
  let passedNext = false;
  const res = resolveFilmHook('/lib/constructor', {}, (spec) => { passedNext = true; return { url: spec }; });
  assert.equal(passedNext, true);
  assert.equal(res.url, '/lib/constructor');
});

test('workflows/triage: label-guard matches guarded labels case-insensitively', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'triage.yml'), 'utf8');
  assert.match(yml, /grep -qixF -- "\$ADDED" <<< "\$GUARDED"/);
});
