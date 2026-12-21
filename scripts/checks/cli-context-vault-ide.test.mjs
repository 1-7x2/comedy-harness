// Terminal fixes (roadmap item 98): /context matches the app's contextReport rows, order and measurements (terminal
// colour bar and IDE markdown table), /vault <path|name|off> manages the Obsidian vault setting, and /ide opens the
// working folder through the server's openIde (dry-run under COMEDY_NO_REVEAL=1, so nothing is ever launched).
// Every run uses throwaway data/home/output/Obsidian folders and a stand-in Ollama; no network, no real user data.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { untilCompact, tokensShort } from '../../public/context.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-context-vault-ide-'));
const closers = [];
after(() => {
  for (const fn of closers) { try { fn(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };

// ---- the stand-in Ollama: tags/show/ps answer, every /api/chat body is kept, and the model replies with one line.
async function startStandInOllama() {
  const calls = [];
  const srv = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [{ name: 'fake:1b', model: 'fake:1b' }] }));
    }
    if (req.url === '/api/show') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ capabilities: ['completion', 'tools', 'thinking'], model_info: { 'general.context_length': 16384, 'general.parameter_count': 1000000000 } }));
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [] }));
    }
    if (req.url !== '/api/chat') { res.statusCode = 404; return res.end('{}'); }
    const j = body ? JSON.parse(body) : {};
    calls.push(j);
    const user = [...(j.messages || [])].reverse().find((m) => m.role === 'user')?.content;
    const text = typeof user === 'string' && user.includes('hello from') ? 'I hear you.' : `MOCK_REPLY#${calls.length}`;
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.write(`${JSON.stringify({ message: { role: 'assistant', content: text }, done: false })}\n`);
    res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 4 })}\n`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { url: `http://127.0.0.1:${srv.address().port}`, calls };
}

function makeFixture(name, url) {
  const base = dir(name);
  const fx = {
    base,
    home: dir(name, 'home'),
    data: dir(name, 'data'),
    ws: dir(name, 'ws'),
    out: dir(name, 'out'),
    obs: dir(name, 'obs'),
    appData: dir(name, 'appdata'),
    localAppData: dir(name, 'localappdata'),
  };
  fx.settings = path.join(fx.data, 'settings.json');
  writeSettings(fx, { ollamaUrl: url });
  return fx;
}

function writeSettings(fx, extra = {}) {
  const settings = {
    lastModel: { provider: 'ollama', name: 'fake:1b' },
    permissionPreset: 'turbo',
    webSearch: false,
    githubUseCli: false,
    permissions: { internetAccess: 'off' },
    projectsSeeded: true,
    localEngineScan: false,
    obsidianVault: '',
    ...extra,
  };
  fs.writeFileSync(fx.settings, JSON.stringify(settings));
  return settings;
}

function isolatedEnv(fx, extra = {}) {
  const minPath = [
    path.dirname(process.execPath),
    ...(process.platform === 'win32' ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : ['/usr/bin', '/bin']),
  ].join(path.delimiter);
  const env = {
    ...process.env,
    PATH: minPath,
    HOME: fx.home,
    USERPROFILE: fx.home,
    APPDATA: fx.appData,
    LOCALAPPDATA: fx.localAppData,
    XDG_CONFIG_HOME: path.join(fx.base, 'xdg-config'),
    XDG_DATA_HOME: path.join(fx.base, 'xdg-data'),
    COMEDY_DATA: fx.data,
    COMEDY_OUTPUT_DIR: fx.out,
    COMEDY_OBSIDIAN_DATA_BASE: fx.obs,
    COMEDY_ENGINE_AUTO: '0',
    COMEDY_CODETOOLS_AUTO: '0',
    COMEDY_LSP_AUTO: '0',
    COMEDY_IDE_AUTO: '0',
    COMEDY_WAKE_TASK: '0',
    COMEDY_NO_OLLAMA_START: '1',
    COMEDY_ENGINE_APPS: '0',
    COMEDY_NO_REVEAL: '1',
    COMEDY_PLAIN_KEYS: '1',
    COMEDY_CODEGRAPH_BIN: '',
    COMEDY_POLICY_FILE: path.join(fx.base, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(fx.base, 'nomanaged'),
    ...extra,
  };
  delete env.Path; // avoid a case-duplicate PATH on Windows
  return env;
}

const stripAnsi = (s) => String(s || '').replace(/\x1b\[[\d;]*m/g, '');

// A terminal chat session: lines go to stdin, then /exit. Returns raw + ANSI-stripped stdout and stderr.
function runChat(fx, lines, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '-C', fx.ws, '--model', 'ollama:fake:1b', '--no-save'], {
      cwd: ROOT,
      env: isolatedEnv(fx, extraEnv),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    closers.push(() => { try { child.kill(); } catch { /* gone */ } });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { child.kill(); const o = out, e = err; resolve({ code: -1, out: o, plain: stripAnsi(o), err: `${e}\n[timeout]` }); }, 60000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, plain: stripAnsi(out), all: stripAnsi(out + err), err }); });
    child.stdin.end(`${lines.join('\n')}\n/exit\n`);
  });
}

// An IDE stream-json session (cli.js run --input-format stream-json), as the editor extension drives it.
function spawnIdeStream(fx) {
  const child = spawn(process.execPath, [
    path.join(ROOT, 'cli.js'), 'run', '--input-format', 'stream-json', '--output-format', 'stream-json',
    '--perm', 'turbo', '--model', 'ollama:fake:1b', '-C', fx.ws,
  ], {
    cwd: ROOT,
    env: isolatedEnv(fx),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => { try { child.kill(); } catch { /* gone */ } });
  child.stderr.resume();
  const notJson = [];
  let waitTurn = null;
  let turnEvents = [];
  let initResolve = null;
  const initPromise = new Promise((r) => { initResolve = r; });
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try { ev = JSON.parse(line); } catch { notJson.push(line); return; }
    if (ev.type === 'system' && ev.subtype === 'init') { initResolve?.(ev); return; }
    turnEvents.push(ev);
    if (ev.type === 'result' && ev.subtype === 'turn' && waitTurn) {
      const done = waitTurn; waitTurn = null;
      const evs = turnEvents; turnEvents = [];
      done({ events: evs, result: ev, assistant: evs.filter((x) => x.type === 'assistant').map((x) => x.text).join('\n') });
    }
  });
  const sendTurn = (content) => new Promise((resolve, reject) => {
    turnEvents = [];
    const timer = setTimeout(() => { waitTurn = null; reject(new Error(`timeout waiting for turn: ${content}`)); }, 45000);
    waitTurn = (r) => { clearTimeout(timer); resolve(r); };
    child.stdin.write(`${JSON.stringify({ type: 'user', content })}\n`);
  });
  const close = () => new Promise((resolve) => {
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(); }, 5000);
    child.on('close', () => { clearTimeout(timer); resolve(); });
    try { child.stdin.end(); } catch { /* gone */ }
  });
  return { initPromise, sendTurn, close, notJson };
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const num = (s) => Number(String(s).replace(/,/g, ''));
const pctOf = (n, limit) => `${(Math.round((n / Math.max(1, limit)) * 1000) / 10).toLocaleString('en-US')}%`;
const rowName = (label) => label.replace(/ \(\d+\)$/, '').trim();

function parseTerminalContext(plain) {
  const lines = plain.split(/\r?\n/);
  const headIdx = lines.findIndex((l) => /^\s{2}Context for the next request with .+: about [\d,]+ of [\d,]+ tokens \([\d.]+%\)\.\s*$/.test(l));
  assert.ok(headIdx >= 0, `terminal /context header not found in:\n${plain.slice(-4000)}`);
  const hm = /^Context for the next request with (.+): about ([\d,]+) of ([\d,]+) tokens \(([\d.]+)%\)\.$/.exec(lines[headIdx].trim());
  assert.ok(hm, `bad terminal /context header: ${lines[headIdx]}`);
  assert.match(lines[headIdx + 1] || '', /^\s{2}Part\s+Tokens\s+Share\s*$/, 'column header');
  const rows = [];
  let free = null;
  let i = headIdx + 2;
  for (; i < lines.length; i++) {
    const m = /^\s{2}(.+?)\s{2,}([\d,]+)\s+([\d.]+)%\s*$/.exec(lines[i]);
    if (!m) break;
    const label = m[1].trim();
    if (label === 'Free') { free = { value: num(m[2]), pct: `${m[3]}%` }; continue; }
    rows.push({ label, value: num(m[2]), pct: `${m[3]}%` });
  }
  const tm = /^\s{2}Total \(estimate, about 3 characters a token\)\s+([\d,]+) of ([\d,]+)\s*$/.exec(lines[i] || '');
  assert.ok(tm, `terminal /context total line not found:\n${lines.slice(Math.max(0, i - 2), i + 4).join('\n')}`);
  const footerLine = lines.find((l) => /^\s{2}.*until auto-compact\. Estimates \(about 3 characters per token\); the provider counts exactly\. Older tool results are shortened to one-line notes, and compaction folds the oldest messages into the summary\.\s*$/.test(l));
  assert.ok(footerLine, 'terminal /context footer not found');
  assert.ok(free, 'terminal /context Free row not found');
  return {
    model: hm[1], used: num(hm[2]), limit: num(hm[3]), usedPct: `${hm[4]}%`,
    rows, free, totalUsed: num(tm[1]), totalLimit: num(tm[2]), footer: footerLine.trim(),
    beforeHeader: lines.slice(0, headIdx).join('\n'),
  };
}

function parseMarkdownContext(md) {
  assert.doesNotMatch(md, /\x1b/, 'IDE /context markdown must contain no ANSI');
  const lines = md.split('\n');
  const hm = /^\*\*Context for the next request\*\* with (.+): about ([\d,]+) of ([\d,]+) tokens \(([\d.]+)%\)\.$/.exec(lines[0] || '');
  assert.ok(hm, `bad IDE /context header: ${lines[0]}`);
  assert.equal(lines[1], '', 'blank line after header');
  assert.equal(lines[2], '| Part | Tokens | Share |');
  assert.equal(lines[3], '|---|---:|---:|');
  const rows = [];
  let free = null;
  let i = 4;
  for (; i < lines.length; i++) {
    const fm = /^\| \*\*Free\*\* \| \*\*([\d,]+)\*\* \| \*\*([\d.]+)%\*\* \|$/.exec(lines[i]);
    if (fm) { free = { value: num(fm[1]), pct: `${fm[2]}%` }; i++; break; }
    const m = /^\| (.+?) \| ([\d,]+) \| ([\d.]+)% \|$/.exec(lines[i]);
    if (!m) break;
    rows.push({ label: m[1], value: num(m[2]), pct: `${m[3]}%` });
  }
  assert.ok(free, `IDE /context Free row missing in:\n${md}`);
  assert.equal(lines[i], '', 'blank line before footer');
  const footer = lines[i + 1] || '';
  assert.ok(lines.slice(i + 2).every((l) => l === ''), 'no text after footer');
  return { model: hm[1], used: num(hm[2]), limit: num(hm[3]), usedPct: `${hm[4]}%`, rows, free, footer };
}

const CONTEXT_ROWS = ['Base Instructions', 'Project Rules and Instructions', 'Your Custom Instructions', 'Memories', 'Tools Ready', 'Tools to Load When Needed', 'Your Messages', 'AI Replies', 'Room Kept for the Reply'];

function checkContextMeasurements(report, contextRows) {
  assert.ok(report.limit > 0, 'limit');
  assert.equal(report.usedPct, pctOf(report.used, report.limit), 'header share');
  assert.deepEqual(report.rows.map((r) => rowName(r.label)), contextRows, 'row names and order match contextReport');
  for (const r of report.rows) assert.equal(r.pct, pctOf(r.value, report.limit), `share of ${r.label}`);
  assert.equal(report.free.pct, pctOf(report.free.value, report.limit), 'Free share');
  assert.equal(report.free.value, Math.max(0, report.limit - report.used), 'Free = limit - used');
  const summed = report.rows.reduce((a, r) => a + r.value, 0);
  assert.equal(summed, report.used, 'row token counts add up to used');
  const expectedFooter = `${tokensShort(untilCompact(report.used, report.limit))} until auto-compact. Estimates (about 3 characters per token); the provider counts exactly. Older tool results are shortened to one-line notes, and compaction folds the oldest messages into the summary.`;
  assert.equal(report.footer.replace(/^\s+/, ''), expectedFooter, 'footer countdown uses untilCompact/tokensShort');
  assert.ok(report.rows.some((r) => /^Tools Ready \(\d+\)$/.test(r.label)), 'Tools Ready count');
  assert.ok(report.rows.some((r) => /^Tools to Load When Needed \(\d+\)$/.test(r.label)), 'Tools to Load When Needed count');
  assert.ok(report.rows.some((r) => r.label === 'Your Messages (1)'), 'Your Messages (1)');
  assert.ok(report.rows.some((r) => r.label === 'AI Replies (1)'), 'AI Replies (1)');
  assert.ok(report.rows.some((r) => r.label === 'Memories (1)'), 'Memories (1)');
  for (const hidden of ['Summary of Compacted Messages', 'Kept Word for Word at Compaction', 'Tool Results (', 'Pictures (']) {
    assert.ok(!report.rows.some((r) => r.label.startsWith(hidden)), `${hidden} must be hidden while empty`);
  }
}

function contextSettings(url) {
  return {
    ollamaUrl: url,
    instructions: 'Keep answers short.',
    customizations: { customRules: [{ name: 'Tone', content: 'Use plain words.', enabled: true }] },
    memories: [{ id: 'm1', text: 'The user prefers short answers.', core: true }],
  };
}

test('terminal /context prints the app contextReport rows, order and measurements with the colour bar', { timeout: 120000 }, async () => {
  const ollama = await startStandInOllama();
  const fx = makeFixture('ctx-term', ollama.url);
  writeSettings(fx, { ...contextSettings(ollama.url), obsidianVault: '' });

  const r = await runChat(fx, ['hello from terminal', '/context']);
  assert.equal(r.code, 0, r.err);
  assert.ok(ollama.calls.length >= 1, 'the plain message reached the stand-in model');

  const report = parseTerminalContext(r.plain);
  assert.match(report.model, /fake:1b/, 'header names the model');
  assert.equal(report.totalUsed, report.used, 'Total line used');
  assert.equal(report.totalLimit, report.limit, 'Total line limit');
  checkContextMeasurements(report, CONTEXT_ROWS);

  const bar = /[\u2588\u2591]{28} \d+% \([\d.]+k? \/ [\d.]+k tokens\)/.exec(r.plain);
  assert.ok(bar, `context colour bar not found in:\n${r.plain.slice(0, 1500)}`);
  assert.ok(report.beforeHeader.includes(bar[0]), 'bar sits above the context table');
});

test('IDE /context returns the app contextReport markdown table and calls no model', { timeout: 120000 }, async () => {
  const ollama = await startStandInOllama();
  const fx = makeFixture('ctx-ide', ollama.url);
  writeSettings(fx, { ...contextSettings(ollama.url), obsidianVault: '' });

  const ide = spawnIdeStream(fx);
  await ide.initPromise;
  const r1 = await ide.sendTurn('hello from ide');
  assert.ok(r1.assistant.length > 0, 'plain turn answered');
  const afterTurn = ollama.calls.length;
  assert.ok(afterTurn >= 1, 'plain turn called the stand-in model');

  const r2 = await ide.sendTurn('/context');
  assert.equal(ollama.calls.length, afterTurn, '/context must not call the model');
  assert.equal(ide.notJson.length, 0, `stdout was not pure stream-json: ${ide.notJson.slice(0, 3).join('\n')}`);
  const report = parseMarkdownContext(r2.assistant);
  assert.match(report.model, /fake:1b/, 'markdown header names the model');
  assert.equal(report.rows.at(-1).label, 'Room Kept for the Reply');
  checkContextMeasurements(report, CONTEXT_ROWS);
  await ide.close();
});

test('/vault <path|name|off> resolves, refuses and persists the Obsidian vault setting', { timeout: 240000 }, async () => {
  const ollama = await startStandInOllama();
  const fx = makeFixture('vault', ollama.url);
  writeSettings(fx, { ollamaUrl: ollama.url, obsidianVault: '' });
  const ws = fx.ws;
  const mk = (p) => fs.mkdirSync(p, { recursive: true });
  const readSaved = () => JSON.parse(fs.readFileSync(fx.settings, 'utf8')).obsidianVault;

  // Vault folders: relative to the working folder, under ~, an absolute path, and one Obsidian knows by name.
  const relVault = path.join(ws, 'rel-vault'); mk(path.join(relVault, '.obsidian'));
  const tildeVault = path.join(fx.home, 'tilde-vault'); mk(path.join(tildeVault, '.obsidian'));
  const absVault = path.join(fx.base, 'abs-vault'); mk(path.join(absVault, '.obsidian'));
  const knownVault = path.join(fx.base, 'KnownVault'); mk(path.join(knownVault, '.obsidian'));
  const notVault = path.join(ws, 'not-a-vault'); mk(notVault);
  const filePath = path.join(ws, 'a-file.txt'); fs.writeFileSync(filePath, 'not a folder\n');
  const privateVault = path.join(ws, 'DO NOT READ', 'hidden-vault'); mk(path.join(privateVault, '.obsidian'));
  mk(path.join(fx.obs, 'obsidian'));
  fs.writeFileSync(path.join(fx.obs, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { k1: { path: knownVault, ts: 1 } } }));

  // 1. Refusals: none of them changes the saved setting.
  const bad = await runChat(fx, [
    '/vault',
    '/vault missing-vault',
    '/vault a-file.txt',
    '/vault not-a-vault',
    '/vault "DO NOT READ/hidden-vault"',
  ]);
  assert.equal(bad.code, 0, bad.err);
  assert.equal(ollama.calls.length, 0, '/vault never calls the model');
  const badOut = bad.all;
  assert.match(badOut, /No Obsidian vault is connected yet\./);
  assert.ok(badOut.includes(`Vaults found on this PC: KnownVault (${knownVault})`), 'known vault listed');
  assert.match(badOut, /Error: That folder no longer exists\./);
  assert.match(badOut, /Error: That is a file, not a folder\./);
  assert.ok(badOut.includes(`Error: That folder isn’t an Obsidian vault (no .obsidian folder): ${notVault}`), badOut.slice(-3000));
  assert.match(badOut, /Error: Comedy Harness never opens a folder called DO NOT READ: pick another one/);
  assert.ok(!badOut.includes('Connected Obsidian vault:'), 'refusals print no success line');
  assert.equal(readSaved(), '', 'refusals must not save the vault setting');

  // 2. Relative path from the working folder.
  let r = await runChat(fx, ['/vault rel-vault', '/vault']);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.all.includes(`Connected Obsidian vault: rel-vault (${relVault}) (not in Obsidian’s vault list yet).`), r.all.slice(-2000));
  assert.equal(readSaved(), relVault, 'relative vault saved to settings.json');

  // 3. ~ expands to the scratch home folder.
  r = await runChat(fx, ['/vault ~/tilde-vault']);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.all.includes(`Connected Obsidian vault: tilde-vault (${tildeVault})`), r.all.slice(-2000));
  assert.equal(readSaved(), tildeVault, '~/ vault saved to settings.json');

  // 4. A known vault by name, matching case-insensitively and without the "not linked" note.
  r = await runChat(fx, ['/vault knownvault', '/vault']);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.all.includes(`Connected Obsidian vault: KnownVault (${knownVault}). Change it in the app`), r.all.slice(-2000));
  assert.ok(!r.all.includes('not in Obsidian’s vault list yet'), 'linked vault has no not-linked note');
  assert.equal(readSaved(), knownVault, 'named vault saved to settings.json');

  // 5. An absolute path.
  r = await runChat(fx, ['/vault ' + absVault]);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.all.includes(`Connected Obsidian vault: abs-vault (${absVault})`), r.all.slice(-2000));
  assert.equal(readSaved(), absVault, 'absolute vault saved to settings.json');

  // 6. off clears and saves the setting; the next /vault shows the empty state again.
  r = await runChat(fx, ['/vault off', '/vault']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.all, /Obsidian vault disconnected/);
  assert.match(r.all, /No Obsidian vault is connected yet\./);
  assert.equal(readSaved(), '', 'off saves an empty vault setting');
  assert.equal(ollama.calls.length, 0, '/vault never calls the model');
});

test('/ide opens the working folder in dry-run without launching anything', { timeout: 120000 }, async () => {
  const ollama = await startStandInOllama();
  const fx = makeFixture('ide', ollama.url);
  writeSettings(fx, { ollamaUrl: ollama.url, obsidianVault: '' });

  // Without an editor on PATH (minimal test PATH) openIde reports the file manager.
  let r = await runChat(fx, ['/ide']);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.plain.includes(`Opened in explorer: ${path.resolve(fx.ws)}`), r.plain.slice(-2000));
  assert.equal(ollama.calls.length, 0, '/ide never calls the model');

  // With a fake `code` on PATH, findOnPath picks it, but COMEDY_NO_REVEAL=1 must keep it from ever starting.
  const binDir = path.join(fx.base, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const marker = path.join(fx.base, 'code-was-launched.txt');
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(binDir, 'code.cmd'), `@echo off\r\necho launched>"${marker}"\r\n`);
  } else {
    const codeBin = path.join(binDir, 'code');
    fs.writeFileSync(codeBin, `#!/bin/sh\necho launched > "${marker}"\n`);
    fs.chmodSync(codeBin, 0o755);
  }
  r = await runChat(fx, ['/ide'], { PATH: `${binDir}${path.delimiter}${isolatedEnv(fx).PATH}` });
  assert.equal(r.code, 0, r.err);
  assert.ok(r.plain.includes(`Opened in code: ${path.resolve(fx.ws)}`), r.plain.slice(-2000));
  assert.ok(!fs.existsSync(marker), 'dry-run /ide must not launch the editor');
  assert.equal(ollama.calls.length, 0, '/ide never calls the model');
});

// The app's own /context counted its memories with a name it never defined (mems), so the report threw.
test('the app’s context report counts the memories it picked', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const at = app.indexOf('async function contextReport(');
  const body = app.slice(at, at + app.slice(at).search(/\r?\n\}\r?\n/) + 3);
  assert.ok(at > 0 && body.length > 200);
  assert.match(body, /\[T\('Memories \(\{0\}\)', memPick\.items\.length\), parts\.memories\]/);
  assert.doesNotMatch(body, /\bmems\b/);
});
