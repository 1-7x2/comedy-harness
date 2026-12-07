// Step 40: Local turn telemetry spans, OTLP/HTTP JSON export, HTTP record/replay,
// and unified data retention GC.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTelemetryStore,
  formatTelemetryWaterfall,
  buildOtlpPayload,
  exportOtlp,
  createTraceRecorder,
  createTraceReplayer,
  traceFetch,
  resetTraceCache,
  flushTraceRecorders,
} from '../../lib/telemetry.js';
import {
  inspectStorage,
  runRetentionGC,
  createRetentionManager,
  normalizeRetentionDays,
} from '../../lib/retention.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPLAY_FIXTURE = path.resolve(THIS_DIR, '..', 'replay', 'ollama-sample.trace.jsonl');

async function makeTempDir(prefix = 'ch-tel-') {
  return fsp.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function touchWithMtime(filePath, content, mtimeMs) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, content);
  const t = new Date(mtimeMs);
  await fsp.utimes(filePath, t, t);
}

test('telemetry store records bounded per-session turn spans and builds timing waterfall', async (t) => {
  const dir = await makeTempDir();
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  const store = createTelemetryStore(dir, { maxSpansPerSession: 12 });
  const t0 = 1_700_000_000_000;
  const traceId = 'a'.repeat(32);

  store.recordSpan('sess-1', {
    traceId,
    turnId: 'turn-1',
    name: 'turn',
    kind: 'turn',
    startMs: t0,
    endMs: t0 + 950,
    attributes: { model: 'gemma4:e4b', secretToken: 'should-be-stripped', note: 'Bearer sk-secret1234567890' },
  });
  store.recordModelTiming('sess-1', {
    traceId,
    turnId: 'turn-1',
    model: 'gemma4:e4b',
    provider: 'ollama',
    startMs: t0 + 10,
    firstTokenMs: t0 + 210,
    endMs: t0 + 510,
    loadDurationNs: 120_000_000,
    evalDurationNs: 300_000_000,
    promptTokens: 120,
    completionTokens: 45,
  });
  store.recordSpan('sess-1', {
    traceId,
    turnId: 'turn-1',
    name: 'tool:read_file',
    kind: 'tool',
    startMs: t0 + 520,
    endMs: t0 + 700,
    attributes: { tool: 'read_file', ok: true },
  });
  store.recordSpan('sess-1', {
    traceId,
    turnId: 'turn-1',
    name: 'hook:PostToolUse',
    kind: 'hook',
    startMs: t0 + 710,
    endMs: t0 + 760,
    attributes: { event: 'PostToolUse' },
  });
  store.recordSpan('sess-1', {
    traceId,
    turnId: 'turn-1',
    name: 'compaction',
    kind: 'compaction',
    startMs: t0 + 770,
    endMs: t0 + 940,
    attributes: { beforeTokens: 6000, afterTokens: 2100 },
  });

  await store.flush();

  const data = store.getSession('sess-1');
  assert.equal(data.sessionId, 'sess-1');
  assert.equal(data.spans.length, 7); // turn + load + ttft + generate + tool + hook + compaction
  assert.equal(data.waterfall.length, 1);
  assert.equal(data.summary.toolCount, 1);
  assert.equal(data.summary.hookCount, 1);
  assert.equal(data.summary.compactionCount, 1);
  assert.equal(data.summary.avgLoadMs, 120);

  // Secrets scrubbed from attributes
  const turnSpan = data.spans.find((s) => s.kind === 'turn');
  assert.equal('secretToken' in turnSpan.attributes, false);
  assert.doesNotMatch(String(turnSpan.attributes.note || ''), /sk-secret/);

  // Text waterfall renders all span categories
  const wf = formatTelemetryWaterfall(data);
  assert.match(wf, /Turn 1/);
  assert.match(wf, /model\.load/);
  assert.match(wf, /model\.ttft/);
  assert.match(wf, /model\.generate/);
  assert.match(wf, /tool:read_file/);
  assert.match(wf, /hook:PostToolUse/);
  assert.match(wf, /compaction/);

  // Bounded cap per session enforced
  for (let i = 0; i < 20; i++) {
    store.recordSpan('sess-1', { turnId: `t-${i}`, name: `tool:step_${i}`, kind: 'tool', startMs: t0 + i * 10, endMs: t0 + i * 10 + 5 });
  }
  await store.flush();
  assert.equal(store.getSession('sess-1').spans.length, 12);

  // Reloading from disk works in a fresh store instance
  const store2 = createTelemetryStore(dir, { maxSpansPerSession: 12 });
  assert.equal(store2.getSession('sess-1').spans.length, 12);
});

test('OTLP/HTTP JSON export is disabled by default and sends valid payload to mock collector when configured', async (t) => {
  const dir = await makeTempDir();
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  // Default disabled: zero network calls
  const disabledRes = await exportOtlp('', [{ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'turn', kind: 'turn', startMs: 1000, endMs: 1100 }]);
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.skipped, 'disabled');

  const received = [];
  const collector = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      received.push({ method: req.method, url: req.url, contentType: req.headers['content-type'], body: JSON.parse(body) });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ partialSuccess: {} }));
    });
  });
  await new Promise((r) => collector.listen(0, '127.0.0.1', r));
  t.after(() => collector.close());

  const endpoint = `http://127.0.0.1:${collector.address().port}/v1/traces`;
  const store = createTelemetryStore(dir, { getOtlpEndpoint: () => endpoint });
  const span = store.startSpan('sess-otlp', { name: 'tool:search_files', kind: 'tool', turnId: 't1', attributes: { tool: 'search_files', count: 4 } });
  span.end({ status: 'ok' });
  await store.flush();

  assert.equal(received.length, 1);
  assert.equal(received[0].method, 'POST');
  assert.equal(received[0].url, '/v1/traces');
  assert.match(received[0].contentType, /application\/json/);
  const otlpSpans = received[0].body.resourceSpans[0].scopeSpans[0].spans;
  assert.equal(otlpSpans.length, 1);
  assert.equal(otlpSpans[0].name, 'tool:search_files');
  assert.ok(BigInt(otlpSpans[0].endTimeUnixNano) >= BigInt(otlpSpans[0].startTimeUnixNano));

  const built = buildOtlpPayload([store.getSession('sess-otlp').spans[0]]);
  assert.equal(built.resourceSpans[0].resource.attributes[0].key, 'service.name');
});

test('COMEDY_RECORD_TRACE records streams with keys redacted and COMEDY_REPLAY_TRACE replays deterministically offline', async (t) => {
  const dir = await makeTempDir();
  t.after(() => { resetTraceCache(); return fsp.rm(dir, { recursive: true, force: true }); });

  // 1. Live record against a local mock Ollama server
  const mockSrv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(`${JSON.stringify({ model: 'gemma4:e4b', message: { role: 'assistant', content: 'Chunk 1 ' }, done: false })}\n`);
      res.write(`${JSON.stringify({ model: 'gemma4:e4b', message: { role: 'assistant', content: 'Chunk 2' }, done: true, prompt_eval_count: 10, eval_count: 4 })}\n`);
      res.end();
    });
  });
  await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
  const mockPort = mockSrv.address().port;

  const traceFile = path.join(dir, 'recorded.trace.jsonl');
  const rec = createTraceRecorder(traceFile);
  const liveRes = await rec.fetch(`http://127.0.0.1:${mockPort}/api/chat?key=AIzaSySecretQueryParam12345678901234`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer sk-live-super-secret-token-99999',
      'x-api-key': 'sk-ant-api03-very-secret-key',
    },
    body: JSON.stringify({ model: 'gemma4:e4b', stream: true, messages: [{ role: 'user', content: 'Ping' }] }),
  });
  const liveText = await liveRes.text();
  await rec.flush();
  mockSrv.close(); // Server is completely shut down before replay!

  assert.match(liveText, /Chunk 1/);
  assert.match(liveText, /Chunk 2/);

  // Verify secrets are redacted on disk
  const rawTrace = await fsp.readFile(traceFile, 'utf8');
  assert.doesNotMatch(rawTrace, /sk-live-super-secret/);
  assert.doesNotMatch(rawTrace, /sk-ant-api03/);
  assert.doesNotMatch(rawTrace, /AIzaSySecretQueryParam/);
  assert.match(rawTrace, /\[REDACTED\]/);

  // 2. Replay recorded file offline (server is closed, different port!)
  const replayer = createTraceReplayer(traceFile);
  const replayRes = await replayer.fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gemma4:e4b', stream: true, messages: [{ role: 'user', content: 'Ping' }] }),
  });
  const replayText = await replayRes.text();
  assert.equal(replayText, liveText);
  assert.equal(replayer.remaining(), 0);

  // 3. Replay committed fixture via traceFetch + COMEDY_REPLAY_TRACE completely offline
  assert.equal(fs.existsSync(REPLAY_FIXTURE), true, 'recorded fixture must exist in scripts/replay/');
  resetTraceCache();
  const prevReplay = process.env.COMEDY_REPLAY_TRACE;
  process.env.COMEDY_REPLAY_TRACE = REPLAY_FIXTURE;
  try {
    const showRes = await traceFetch('http://127.0.0.1:11434/api/show', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'gemma4:e4b' }),
    });
    const showJson = await showRes.json();
    assert.deepEqual(showJson.capabilities, ['tools', 'thinking']);

    const chatRes = await traceFetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'gemma4:e4b', stream: true, messages: [{ role: 'user', content: 'Say hello' }] }),
    });
    const lines = (await chatRes.text()).trim().split('\n').map((l) => JSON.parse(l));
    const combined = lines.map((x) => x.message?.content || '').join('');
    assert.equal(combined, 'Hello from replay fixture!');
    assert.equal(lines.at(-1).done, true);
    assert.equal(lines.at(-1).load_duration, 120000000);
  } finally {
    if (prevReplay === undefined) delete process.env.COMEDY_REPLAY_TRACE;
    else process.env.COMEDY_REPLAY_TRACE = prevReplay;
    resetTraceCache();
    await flushTraceRecorders();
  }
});

test('retention GC removes ONLY expired outputs, orphaned checkpoint blobs, old snapshot packs, and stale screenshots', async (t) => {
  const dir = await makeTempDir('ch-ret-');
  const ws = await makeTempDir('ch-ws-');
  t.after(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
    await fsp.rm(ws, { recursive: true, force: true });
  });

  const now = Date.UTC(2026, 11, 6);
  const expiredMs = now - 45 * 86400000; // 45 days old (> 30d)
  const freshMs = now - 5 * 86400000;    // 5 days old (< 30d)

  // Live session file
  await touchWithMtime(path.join(dir, 'sessions', 'chat-live.json'), JSON.stringify({ id: 'chat-live', messages: [] }), expiredMs);

  // 1. Spill outputs
  const spillOld = path.join(ws, '.comedy', 'outputs', 'run_command-old.txt');
  const spillNew = path.join(ws, '.comedy', 'outputs', 'run_command-new.txt');
  await touchWithMtime(spillOld, 'old spill data', expiredMs);
  await touchWithMtime(spillNew, 'fresh spill data', freshMs);

  // 2. Checkpoint blobs: live referenced old blob (MUST KEEP), expired orphan blob (REMOVE), fresh orphan blob (MUST KEEP)
  const liveTurn = path.join(dir, 'checkpoints', 'chat-live', 't1.json');
  const blobReferencedOld = path.join(dir, 'checkpoints', 'chat-live', 'blobs', 'aaa111');
  const blobOrphanOld = path.join(dir, 'checkpoints', 'chat-live', 'blobs', 'bbb222');
  const blobOrphanFresh = path.join(dir, 'checkpoints', 'chat-live', 'blobs', 'ccc333');
  await touchWithMtime(liveTurn, JSON.stringify({ turn: 't1', at: expiredMs, files: { 'a.js': { existed: true, blob: 'aaa111' } } }), expiredMs);
  await touchWithMtime(blobReferencedOld, 'referenced old blob', expiredMs);
  await touchWithMtime(blobOrphanOld, 'expired orphan blob', expiredMs);
  await touchWithMtime(blobOrphanFresh, 'fresh orphan blob', freshMs);

  // 3. Screenshots: one stale, one fresh
  const shotOld = path.join(dir, 'screenshots', 'chat-live', 'old.png');
  const shotNew = path.join(dir, 'screenshots', 'chat-live', 'new.png');
  await touchWithMtime(shotOld, 'old png bytes', expiredMs);
  await touchWithMtime(shotNew, 'new png bytes', freshMs);

  // First test with DATA/snapshots ABSENT (must handle gracefully without error)
  const usageNoSnap = await inspectStorage({ dataDir: dir, workspaces: [ws], retentionDays: 30, now });
  assert.equal(usageNoSnap.categories.snapshots.files, 0);
  assert.equal(usageNoSnap.categories.outputs.expiredFiles, 1);
  assert.equal(usageNoSnap.categories.checkpoints.expiredFiles, 1);
  assert.equal(usageNoSnap.categories.screenshots.expiredFiles, 1);

  // Now create DATA/snapshots with:
  // - an active repo having one expired pack and one fresh pack
  // - a completely stale repo older than retentionDays
  // - expired and fresh snapshot turn metadata
  const snapPackOld = path.join(dir, 'snapshots', 'repo-active', 'objects', 'pack', 'pack-old.pack');
  const snapPackNew = path.join(dir, 'snapshots', 'repo-active', 'objects', 'pack', 'pack-new.pack');
  const snapStaleRepoFile = path.join(dir, 'snapshots', 'repo-stale', 'HEAD');
  const snapMetaOld = path.join(dir, 'snapshots', 'sessions', 'chat-live', 't-old.json');
  const snapMetaNew = path.join(dir, 'snapshots', 'sessions', 'chat-live', 't-new.json');
  await touchWithMtime(snapPackOld, 'expired git pack', expiredMs);
  await touchWithMtime(snapPackNew, 'fresh git pack', freshMs);
  await touchWithMtime(snapStaleRepoFile, 'ref: refs/heads/main\n', expiredMs);
  await touchWithMtime(snapMetaOld, '{}', expiredMs);
  await touchWithMtime(snapMetaNew, '{}', freshMs);

  // Never (0 days): nothing counts as old, so nothing would go and Clean now has nothing to do
  const never = await runRetentionGC({ dataDir: dir, workspaces: [ws], retentionDays: 0, now });
  assert.equal(never.retentionDays, 0);
  assert.equal(never.removedFiles, 0);
  assert.equal(fs.existsSync(spillOld), true);
  assert.equal((await inspectStorage({ dataDir: dir, workspaces: [ws], retentionDays: 0, now })).reclaimableFiles, 0);

  // Dry run reports expired count without deleting anything
  const dry = await runRetentionGC({ dataDir: dir, workspaces: [ws], retentionDays: 30, now, dryRun: true });
  assert.equal(dry.removedFiles, 6);
  assert.equal(fs.existsSync(spillOld), true);

  // Real clean via retention manager
  const mgr = createRetentionManager({
    dataDir: dir,
    getRetentionDays: () => 30,
    getWorkspaces: () => [ws],
    nowFn: () => now,
  });
  const res = await mgr.clean();
  assert.equal(res.ok, true);
  assert.equal(res.removedFiles, 6);
  assert.ok(res.freedBytes > 0);
  assert.equal(res.errors.length, 0);

  // Expired files REMOVED
  assert.equal(fs.existsSync(spillOld), false);
  assert.equal(fs.existsSync(blobOrphanOld), false);
  assert.equal(fs.existsSync(shotOld), false);
  assert.equal(fs.existsSync(snapPackOld), false);
  assert.equal(fs.existsSync(snapStaleRepoFile), false);
  assert.equal(fs.existsSync(snapMetaOld), false);

  // Fresh files & referenced checkpoint blobs & live sessions KEPT
  assert.equal(fs.existsSync(spillNew), true);
  assert.equal(fs.existsSync(blobReferencedOld), true);
  assert.equal(fs.existsSync(blobOrphanFresh), true);
  assert.equal(fs.existsSync(liveTurn), true);
  assert.equal(fs.existsSync(shotNew), true);
  assert.equal(fs.existsSync(snapPackNew), true);
  assert.equal(fs.existsSync(snapMetaNew), true);
  assert.equal(fs.existsSync(path.join(dir, 'sessions', 'chat-live.json')), true);

  // Storage readout afterwards shows 0 reclaimable files
  const after = await mgr.usage();
  assert.equal(after.reclaimableFiles, 0);
  assert.equal(after.lastCleanAt, now);
});

test('retention days: 0 and never mean keep for good; empty or nonsense falls back to 30', () => {
  assert.equal(normalizeRetentionDays(0), 0);
  assert.equal(normalizeRetentionDays('0'), 0);
  assert.equal(normalizeRetentionDays('never'), 0);
  assert.equal(normalizeRetentionDays(undefined), 30);
  assert.equal(normalizeRetentionDays(null), 30);
  assert.equal(normalizeRetentionDays(''), 30);
  assert.equal(normalizeRetentionDays(-5), 30);
  assert.equal(normalizeRetentionDays('abc'), 30);
  assert.equal(normalizeRetentionDays(7.4), 7);
  assert.equal(normalizeRetentionDays(99999), 3650);
});
