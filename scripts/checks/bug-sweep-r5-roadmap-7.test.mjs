// Regression checks for the 7 proven Tools Roadmap bugs fixed in Bug Sweep Round 5:
// T49 (follow-up search without subject), T50 (vague query resting all engines), T57 (web_fetch offset/limit on HTML/text),
// T59 (wrong file advice for unsaved remote binaries), T60 (JS-required notice when no browser available),
// T61 (run_code const/TDZ/fs poisoning, await auto-return, require/import help), T63 (browser/computer arg slips).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalSearch } from '../../lib/localsearch.js';
import { SOURCES } from '../../lib/searchsources.js';
import { searchFirstQuery } from '../../public/turnloop.js';
import { needsFacts } from '../../public/textrules.js';
import { readAnswer } from '../../lib/webread.js';
import { notText } from '../../lib/filekind.js';
import { zip } from '../../lib/zip.js';
import { createFindingTools } from '../../lib/tools/finding.js';
import { createCodeRunner } from '../../lib/coderun.js';
import * as ops from '../../lib/browserops.js';
import { repairToolCall } from '../../public/toolrepair.js';
import { CORE } from '../../public/coretools.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { stepsOf, onlyLooks } from '../../lib/computer/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r5-roadmap7-'));
const closers = [];
after(() => {
  for (const c of closers) { try { c(); } catch { /* ok */ } }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

// ------------------------------------------------------------------ T50
test('T50: a vague query where no engine matches does not rest all engines; one bad engine alongside a good one still rests', async () => {
  const bingRead = SOURCES.find((s) => s.id === 'bing').read;
  const rss = (list) => `<?xml version="1.0"?><rss><channel>${list.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link><description>${d}</description></item>`).join('')}</channel></rss>`;
  const GOOD = Array.from({ length: 5 }, (_, i) => [`Minecraft settings to lower CPU GPU usage ${i}`, `https://mc${i}.example.org/perf`, 'Lower CPU and GPU heat in Minecraft settings']);
  const JUNK = [['World War II history', 'https://a.example.com/1', 'Dates and events'], ['iPhone 16 review', 'https://b.example.com/2', 'Camera test'], ['Forum index', 'https://c.example.com/3', 'Topics']];
  const make = (id) => ({ id, name: id.toUpperCase(), weight: 1, pages: 1, ask: (q, n) => (n ? null : { url: `https://${id}.test/?q=${encodeURIComponent(q)}` }), read: bingRead });

  // 3-step sequence: good -> vague (all engines return junk) -> good
  const fetchAll = async (url) => {
    const q = new URL(url).searchParams.get('q') || '';
    return { status: 200, text: rss(/minecraft/i.test(q) ? GOOD : JUNK) };
  };
  const s = createLocalSearch({ fetch: fetchAll, sources: [make('one'), make('two')] });
  const r1 = await s.search('Minecraft settings to lower CPU GPU usage', { want: 5 });
  assert.ok(r1.results.length >= 5, 'step 1 finds results');
  const r2 = await s.search('and when did the second one come out', { want: 5 });
  assert.equal(r2.results.length, 0, 'step 2 finds nothing for vague query');
  assert.deepEqual(s.resting(), [], 'no engine is rested when none matched the vague query');
  const r3 = await s.search('Minecraft settings to lower CPU GPU usage', { want: 5 });
  assert.ok(r3.results.length >= 5, 'step 3 still finds results right after the vague query');

  // Isolation: when one engine returns good results and another returns junk, the bad one DOES rest.
  const fetchMixed = async (url) => {
    const h = new URL(url).hostname;
    return { status: 200, text: rss(h === 'one.test' ? GOOD : JUNK) };
  };
  const s2 = createLocalSearch({ fetch: fetchMixed, sources: [make('one'), make('two')] });
  const m = await s2.search('Minecraft settings to lower CPU GPU usage', { want: 5 });
  assert.ok(m.results.length >= 5);
  assert.deepEqual(s2.resting().map((x) => x.id), ['two'], 'the lone junk engine is still rested');
});

// ------------------------------------------------------------------ T49
test('T49: subjectless follow-up questions are not auto-searched verbatim without their subject', () => {
  for (const q of [
    'and when did the second one come out?',
    'how much does it cost?',
    "what's the weather there?",
    'who made it?',
    'when was it released?',
    'and what about the sequel?',
    'and what is its release date?',
  ]) {
    assert.equal(searchFirstQuery({ typed: q, hasSearchTool: true, prior: true }), '', `with tool: ${q}`);
    assert.equal(searchFirstQuery({ typed: q, hasSearchTool: false, prior: true }), '', `without tool: ${q}`);
  }
  assert.equal(needsFacts('and when did the second one come out?'), false);
  // Standalone or explicitly named follow-ups still search.
  assert.match(searchFirstQuery({ typed: 'and when did Hollow Knight Silksong come out?', hasSearchTool: true, prior: true }), /Hollow Knight Silksong/i);
  assert.equal(searchFirstQuery({ typed: 'Name 5 Silksong characters.', hasSearchTool: true, prior: true }), 'Silksong characters');
  assert.equal(searchFirstQuery({ typed: 'whats the weather like today', hasSearchTool: false, prior: false }), 'whats the weather like today');
  // Both web app and CLI pass prior conversation flag to searchFirstQuery.
  assert.match(fs.readFileSync(path.join(ROOT, 'public', 'autolookup.js'), 'utf8'), /searchFirstQuery\(\{[^}]*\bprior\b/);
  assert.match(fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8'), /searchFirstQuery\(\{[^}]*\bprior\b/);
});

// ------------------------------------------------------------------ T57
test('T57: web_fetch honors offset/limit on long HTML and plain text', async () => {
  const htmlParas = Array.from({ length: 900 }, (_, i) => `<p>HTML_LINE_${String(i + 1).padStart(4, '0')} ${'lorem ipsum dolor sit amet consectetur '.repeat(2)}</p>`).join('\n');
  const txtLines = Array.from({ length: 900 }, (_, i) => `PLAIN_LINE_${String(i + 1).padStart(4, '0')} ${'alpha beta gamma delta epsilon '.repeat(2)}`).join('\n');
  const site = http.createServer((req, res) => {
    if (req.url === '/long.html') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end(`<!doctype html><html><head><title>Long Manual</title></head><body><main>${htmlParas}<p>HTML_TAIL_END_900</p></main><a href="/more">More</a></body></html>`);
    }
    if (req.url === '/long.txt') {
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      return res.end(`${txtLines}\nPLAIN_TAIL_END_900`);
    }
    if (req.url === '/spa') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end('<!doctype html><html><head><title>SPA App</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><html><head><title>Tiny Static</title></head><body><p>Hello static page.</p></body></html>');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  closers.push(() => { site.closeAllConnections?.(); site.close(); });
  const base = `http://127.0.0.1:${site.address().port}`;

  const clip = (s, n = 40000) => (s.length <= n ? s : `${s.slice(0, n)}\n…[truncated]`);
  const tools = createFindingTools({
    blockedAddress: () => '',
    browserInteract: async () => ({ text: '', state: {} }),
    browserView: () => ({}),
    clip,
    DATA: tmp,
    findGuide: async () => '',
    findImages: async () => ({}),
    getBrowserState: () => ({}),
    keepWebFile: async () => '',
    localWs: () => true,
    renderedPageText: async () => null,
    resolveIn: (ws, p) => path.resolve(ws, p || '.'),
    showFetched: () => ({}),
    live: { settings: {}, tools: {} },
  });

  const prevBrowser = global.electronBrowser;
  global.electronBrowser = undefined;
  try {
    // T57: Long HTML page — first chunk gives an exact offset hint, continuing reaches the tail.
    const h1 = (await tools.web_fetch({ url: `${base}/long.html` }, tmp, {})).text;
    assert.match(h1, /HTML_LINE_0001/);
    assert.doesNotMatch(h1, /HTML_TAIL_END_900/);
    const hm = /offset (\d+)/.exec(h1);
    assert.ok(hm, `expected offset continuation hint, got tail: ${h1.slice(-240)}`);
    let next = Number(hm[1]);
    let reachedHtmlTail = false;
    for (let step = 0; step < 6 && next; step++) {
      const part = (await tools.web_fetch({ url: `${base}/long.html`, offset: next }, tmp, {})).text;
      assert.doesNotMatch(part, /HTML_LINE_0001/, 'offset must not repeat line 1');
      if (part.includes('HTML_TAIL_END_900')) { reachedHtmlTail = true; break; }
      const m = /offset (\d+)/.exec(part);
      next = m ? Number(m[1]) : 0;
    }
    assert.equal(reachedHtmlTail, true, 'continuing with offset reaches the end of a long HTML page');

    // T57: limit works on HTML too (each <p> renders with a blank separator line, so lines 10-12 hold HTML_LINE_0006).
    const hLim = (await tools.web_fetch({ url: `${base}/long.html`, offset: 10, limit: 3 }, tmp, {})).text;
    assert.match(hLim, /HTML_LINE_0006/);
    assert.match(hLim, /offset 13/);
    assert.doesNotMatch(hLim, /HTML_LINE_0001/);
    assert.doesNotMatch(hLim, /HTML_LINE_0020/);

    // T57: Long plain text — offset/limit works and reaches the tail.
    const t1 = (await tools.web_fetch({ url: `${base}/long.txt` }, tmp, {})).text;
    assert.match(t1, /PLAIN_LINE_0001/);
    assert.doesNotMatch(t1, /PLAIN_TAIL_END_900/);
    const tm = /offset (\d+)/.exec(t1);
    assert.ok(tm, `expected plain-text offset hint, got tail: ${t1.slice(-240)}`);
    const tTail = (await tools.web_fetch({ url: `${base}/long.txt`, offset: 895, limit: 20 }, tmp, {})).text;
    assert.match(tTail, /PLAIN_TAIL_END_900/);
    assert.doesNotMatch(tTail, /PLAIN_LINE_0001/);
  } finally {
    global.electronBrowser = prevBrowser;
  }
});

// ------------------------------------------------------------------ T60
test('T60: web_fetch explains JS-only pages when no browser is available, without false positives on static HTML', async () => {
  const site = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.url === '/spa') return res.end('<!doctype html><html><head><title>SPA App</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
    return res.end('<!doctype html><html><head><title>Tiny Static</title></head><body><p>Hello static page.</p></body></html>');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  closers.push(() => { site.closeAllConnections?.(); site.close(); });
  const base = `http://127.0.0.1:${site.address().port}`;
  const clip = (s, n = 40000) => (s.length <= n ? s : `${s.slice(0, n)}\n…[truncated]`);
  const tools = createFindingTools({
    blockedAddress: () => '',
    browserInteract: async () => ({ text: '', state: {} }),
    browserView: () => ({}),
    clip,
    DATA: tmp,
    findGuide: async () => '',
    findImages: async () => ({}),
    getBrowserState: () => ({}),
    keepWebFile: async () => '',
    localWs: () => true,
    renderedPageText: async () => null,
    resolveIn: (ws, p) => path.resolve(ws, p || '.'),
    showFetched: () => ({}),
    live: { settings: {}, tools: {} },
  });
  const prevBrowser = global.electronBrowser;
  global.electronBrowser = undefined;
  try {
    const spa = (await tools.web_fetch({ url: `${base}/spa` }, tmp, {})).text;
    assert.match(spa, /SPA App/);
    assert.match(spa, /JavaScript/i);
    assert.match(spa, /no browser/i);

    const stat = (await tools.web_fetch({ url: `${base}/static` }, tmp, {})).text;
    assert.match(stat, /Hello static page/);
    assert.doesNotMatch(stat, /JavaScript/i);
  } finally {
    global.electronBrowser = prevBrowser;
  }
});

// ------------------------------------------------------------------ T59 (wrong file advice only)
test('T59: remote unsaved archives, audio and video do not advise tar -tf or edit_media; local files still do', async () => {
  const zbuf = zip([{ name: 'a.txt', data: 'hello' }]);
  const mp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const mp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1]);

  const rz = await readAnswer({ url: 'https://example.org/data.zip', status: 200, type: 'application/zip', headers: new Headers(), buf: zbuf, cut: false });
  assert.equal(rz.keep, false);
  assert.match(rz.note, /not saved to disk/i);
  assert.doesNotMatch(rz.note, /tar -tf|run_command/);

  const ra = await readAnswer({ url: 'https://example.org/song.mp3', status: 200, type: 'audio/mpeg', headers: new Headers(), buf: mp3, cut: false });
  assert.equal(ra.keep, false);
  assert.match(ra.note, /not saved to disk/i);
  assert.doesNotMatch(ra.note, /edit_media/);

  const rv = await readAnswer({ url: 'https://example.org/clip.mp4', status: 200, type: 'video/mp4', headers: new Headers(), buf: mp4, cut: false });
  assert.equal(rv.keep, false);
  assert.match(rv.note, /not saved to disk/i);
  assert.doesNotMatch(rv.note, /edit_media/);

  // A cut or 404 image is not saved by keepWebFile either, so it must not advise look_at_image on a missing file.
  const rcut = await readAnswer({ url: 'https://example.org/big.png', status: 200, type: 'image/png', headers: new Headers(), buf: png, cut: true });
  assert.equal(rcut.keep, false);
  assert.match(rcut.note, /not saved to disk/i);
  assert.doesNotMatch(rcut.note, /look_at_image/);

  // Local notText advice stays unchanged.
  assert.match(notText('data.zip', zbuf), /tar -tf/);
  assert.match(notText('song.mp3', mp3), /edit_media/);
});

// ------------------------------------------------------------------ T61
test('T61: run_code recovers cleanly from const/require/import errors, protects fs, auto-returns await, and keeps vars on success', { timeout: 30000 }, async () => {
  const runner = createCodeRunner({ nodeBin: () => process.execPath });
  closers.push(() => runner.stopAll());
  const onCall = async (name, args) => {
    if (name === 'read_file') return `1: hello from ${args.path}`;
    throw new Error(`unexpected tool ${name}`);
  };
  const onSvc = async (op, a) => {
    if (op === 'fs' && a.op === 'ls') return ['servers', 'workspace', 'skills'];
    throw new Error(`unexpected svc ${op}`);
  };

  // 1) Failed const does not poison the identifier for subsequent runs.
  const f1 = await runner.run('s1', 'const x = missingVar;', { onCall, onSvc, timeout: 10000 });
  assert.equal(f1.ok, false);
  const ok1 = await runner.run('s1', 'const x = 42;\nx', { onCall, onSvc, timeout: 10000 });
  assert.equal(ok1.ok, true, ok1.error);
  assert.equal(ok1.value, '42');
  const ok1b = await runner.run('s1', 'x + 1', { onCall, onSvc, timeout: 10000 });
  assert.equal(ok1b.ok, true, ok1b.error);
  assert.equal(ok1b.value, '43', 'successful const persists across runs');
  const ok1c = await runner.run('s1', 'const x = 100;\nx', { onCall, onSvc, timeout: 10000 });
  assert.equal(ok1c.ok, true, ok1c.error);
  assert.equal(ok1c.value, '100', 're-declaring const in a later run succeeds');

  // 2) const fs = require('fs') gives actionable help and does NOT destroy sandbox.fs.
  const f2 = await runner.run('s1', "const fs = require('fs');", { onCall, onSvc, timeout: 10000 });
  assert.equal(f2.ok, false);
  assert.match(f2.error, /tools\.|built-in globals/i);
  const ok2 = await runner.run('s1', "await fs.ls('')", { onCall, onSvc, timeout: 10000 });
  assert.equal(ok2.ok, true, ok2.error);
  assert.match(ok2.value, /workspace/);

  // 3) import statement gives actionable help instead of bare SyntaxError.
  const f3 = await runner.run('s1', "import fs from 'node:fs';", { onCall, onSvc, timeout: 10000 });
  assert.equal(f3.ok, false);
  assert.match(f3.error, /tools\.|built-in globals/i);

  // 4) Last expression with await (no explicit return) returns its resolved value.
  const ok4 = await runner.run('s1', "await tools.read_file({ path: 'a.txt' })", { onCall, onSvc, timeout: 10000 });
  assert.equal(ok4.ok, true, ok4.error);
  assert.equal(ok4.value, '1: hello from a.txt');

  // 5) Failed implicit global assignment is rolled back, and typeof require stays 'undefined'.
  const f5 = await runner.run('s1', "tempLeak = 999; throw new Error('boom');", { onCall, onSvc, timeout: 10000 });
  assert.equal(f5.ok, false);
  const ok5 = await runner.run('s1', "typeof tempLeak + ' ' + typeof require + ' ' + typeof process + ' ' + typeof fetch", { onCall, onSvc, timeout: 10000 });
  assert.equal(ok5.ok, true, ok5.error);
  assert.equal(ok5.value, 'undefined undefined undefined undefined');
});

// ------------------------------------------------------------------ T63
test('T63: browserops and toolrepair handle CSS selector in ref, value in press, element in click, and open_application in computer', async () => {
  const calls = [];
  const cdp = {
    async send(method, params = {}) {
      calls.push({ method, params });
      if (method === 'Runtime.evaluate') return { result: { objectId: 'obj-btn' } };
      if (method === 'DOM.describeNode') return { node: { backendNodeId: 500 } };
      if (method === 'DOM.getContentQuads') return { quads: [[0, 0, 100, 0, 100, 20, 0, 20]] };
      return {};
    },
    on() { return () => {}; },
  };
  const refs = new Map([['e1', 101]]);

  // 1) CSS selector / text mistakenly put in ref resolves as target instead of lying "the page changed".
  const tSel = await ops.resolveTarget(cdp, { ref: '#startButton' }, refs);
  assert.equal(tSel.backendNodeId, 500);
  // Real stale snapshot ref still throws "the page changed".
  await assert.rejects(ops.resolveTarget(cdp, { ref: 'e99' }, refs), /the page changed: take a new snapshot/);
  // Direct resolveRef on a non-ref says what is really wrong (not "the page changed").
  assert.throws(() => ops.resolveRef(refs, '#startButton'), /not a snapshot ref/i);

  // 2) press accepts value: "Enter" (and text: "Enter").
  calls.length = 0;
  const kd = await ops.press(cdp, { value: 'Enter' }, refs);
  assert.equal(kd.key, 'Enter');
  assert.equal(calls.filter((c) => c.method === 'Input.dispatchKeyEvent').length, 2);

  // 3) resolveTarget accepts element: "Start", and repairToolCall maps element -> target with no ignored warning.
  const tEl = await ops.resolveTarget(cdp, { element: 'Start' }, refs);
  assert.equal(tEl.backendNodeId, 500);
  const defs = [
    { name: 'web_interact', parameters: CORE.web_interact.parameters },
    EXTRA_TOOL_DEFS.find((t) => t.name === 'computer'),
  ];
  const repClick = repairToolCall({ id: 'c1', name: 'web_interact', args: { action: 'click', element: 'Start' } }, defs);
  assert.equal(repClick.error, undefined);
  assert.equal(repClick.args.target, 'Start');
  assert.equal(repClick.ignored, undefined);

  const repPress = repairToolCall({ id: 'c2', name: 'web_interact', args: { action: 'press', value: 'Enter' } }, defs);
  assert.equal(repPress.error, undefined);
  assert.equal(repPress.args.key, 'Enter');

  // 4) computer with action: "open_application" normalizes to "open_app" in both toolrepair and lib/computer.
  const repComp = repairToolCall({ id: 'c3', name: 'computer', args: { action: 'open_application', text: 'Calculator' } }, defs);
  assert.equal(repComp.error, undefined);
  assert.equal(repComp.args.action, 'open_app');
  assert.equal(repComp.args.text, 'Calculator');

  const steps = stepsOf({ action: 'open_application', then: [{ action: 'open_application', text: 'Notepad' }] });
  assert.equal(steps.length, 1);
  assert.equal(onlyLooks({ action: 'open_application', text: 'Notepad' }), false);
});
