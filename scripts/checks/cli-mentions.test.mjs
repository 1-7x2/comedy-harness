// "@" mentions in the terminal CLI: @file, @folder/, @"paths with spaces", @skill:<name>, @rule:<name>,
// @chat:<id or title>, @note:<title>, plus unresolved mentions staying as text with one short line.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractMentions } from '../../public/mentions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-mentions-'));
const closers = [];
after(() => {
  for (const c of closers) { try { c(); } catch { /* closed */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});

const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
// Stand-in REA dir so tests never spawn a real rea-agents server.
const FAKE_REA = path.join(tmp, 'fake-rea');
fs.mkdirSync(path.join(FAKE_REA, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(FAKE_REA, 'package.json'), JSON.stringify({ name: 'rea-agents', version: '0.0.1-test' }));
fs.writeFileSync(path.join(FAKE_REA, 'scripts', 'rea.mjs'), `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.id === undefined) return;
  const result = m.method === 'initialize'
    ? { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'rea-standin', version: '0.0.1' } }
    : m.method === 'tools/list' ? { tools: [] } : {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');
});
`);

const quiet = {
  COMEDY_ENGINE_AUTO: '0',
  COMEDY_NO_OLLAMA_START: '1',
  COMEDY_ENGINE_APPS: '0',
  COMEDY_CODETOOLS_AUTO: '0',
  COMEDY_LSP_AUTO: '0',
  COMEDY_IDE_AUTO: '0',
  COMEDY_WAKE_TASK: '0',
  COMEDY_PLAIN_KEYS: '1',
  COMEDY_NO_REVEAL: '1',
  COMEDY_CODEGRAPH_BIN: '',
  REA_AGENTS_DIR: FAKE_REA,
};

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Minimal valid PDF containing readable text ("Hello PDF mention").
function minimalPdf(text) {
  const esc = String(text).replace(/[\\()]/g, '\\$&');
  const stream = `BT /F1 12 Tf 72 720 Td (${esc}) Tj ET`;
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream)} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) { offsets.push(Buffer.byteLength(out)); out += `${o}\n`; }
  const xrefAt = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function standInOllama() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'fake-vis:1b', capabilities: ['completion', 'tools', 'vision'] }] }));
      return;
    }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ capabilities: ['completion', 'tools', 'vision'], model_info: { 'general.context_length': 32768 } }));
        return;
      }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body);
      seen.push(b);
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message: { role: 'assistant', content: `OK#${seen.length}` }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}

test('extractMentions parses all mention kinds, quoted paths, and ignores emails and code blocks', () => {
  const txt = [
    'Check @src/app.js, @"my docs/Shopping list.txt" and @src/ please.',
    'Use @skill:good-ui @rule:COMEDY.md @chat:"Trip plan" @note:"Garden plan" and @note:Roses.',
    'Email me@example.com is ignored, as is `@ignored.js` and:',
    '```js',
    '// @not-a-mention',
    '```',
  ].join('\n');
  const found = extractMentions(txt);
  assert.deepEqual(
    found.map((m) => [m.kind, m.value, m.quoted]),
    [
      ['', 'src/app.js', false],
      ['', 'my docs/Shopping list.txt', true],
      ['', 'src/', false],
      ['skill', 'good-ui', false],
      ['rule', 'COMEDY.md', false],
      ['chat', 'Trip plan', true],
      ['note', 'Garden plan', true],
      ['note', 'Roses.', false],
    ],
  );
  assert.equal(found.at(-1).altValue, 'Roses');
});

test('terminal resolves @file, @folder/, quoted paths, pictures, PDFs, @skill:, @rule:, @chat:, @note: and reports unresolved ones', { timeout: 120000 }, async () => {
  const { seen, url } = await standInOllama();
  const home = dir('home');
  const data = dir('data');
  const ws = dir('ws');
  const obsBase = dir('obs');
  const vault = dir('vault');
  fs.mkdirSync(path.join(ws, 'src', 'node_modules'), { recursive: true });
  fs.mkdirSync(path.join(ws, 'my docs'), { recursive: true });
  fs.mkdirSync(path.join(ws, '.comedy', 'skills', 'demo-skill'), { recursive: true });
  fs.mkdirSync(path.join(vault, '.obsidian'), { recursive: true });
  fs.mkdirSync(path.join(vault, 'DO NOT READ'), { recursive: true });
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(obsBase, 'obsidian'), { recursive: true });

  fs.writeFileSync(path.join(ws, 'src', 'hello.txt'), 'HELLO_FROM_FILE_MENTION');
  fs.writeFileSync(path.join(ws, 'src', 'node_modules', 'dep.js'), 'SHOULD_BE_SKIPPED');
  fs.writeFileSync(path.join(ws, 'my docs', 'Shopping list.txt'), 'MILK_AND_EGGS_SPACE_PATH');
  fs.writeFileSync(path.join(ws, 'rose.png'), PNG_1X1);
  fs.writeFileSync(path.join(ws, 'brief.pdf'), minimalPdf('PDF_CONTENT_SECRET_42'));
  fs.writeFileSync(path.join(ws, 'COMEDY.md'), '# Project Rules\nRULE_BODY_MARKER_99\n');
  fs.writeFileSync(path.join(ws, '.comedy', 'skills', 'demo-skill', 'SKILL.md'), '---\nname: demo-skill\ndescription: Demo guide\n---\nSKILL_BODY_MARKER_77\n');

  fs.writeFileSync(path.join(vault, 'Garden plan.md'), '---\ntags: [garden]\n---\nPLANT_ROSES_NOTE_88\n');
  fs.writeFileSync(path.join(vault, 'DO NOT READ', 'Diary.md'), 'TOP_SECRET_DIARY_NEVER_ATTACH');
  fs.writeFileSync(path.join(obsBase, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { v1: { path: vault, ts: 1 } } }));

  // Two past chats: one short (fits whole), one huge (needs summary + newest messages).
  fs.writeFileSync(path.join(data, 'sessions', 'past-short.json'), JSON.stringify({
    id: 'past-short',
    title: 'Short Past Chat',
    workspace: ws,
    created: 100,
    updated: Date.now() - 60000,
    messages: [
      { id: 's1', role: 'user', content: 'PAST_CHAT_SHORT_Q' },
      { id: 's2', role: 'assistant', content: 'PAST_CHAT_SHORT_A' },
    ],
  }));
  fs.writeFileSync(path.join(data, 'sessions', 'past-big.json'), JSON.stringify({
    id: 'past-big',
    title: 'Big Trip Chat',
    workspace: ws,
    summary: 'BOOKED_HOTEL_IN_ROME_SUMMARY',
    created: 100,
    updated: Date.now() - 30000,
    messages: Array.from({ length: 160 }, (_, i) => ({
      id: `b${i}`,
      role: i % 2 ? 'assistant' : 'user',
      content: `trip-msg-${i} ${'lorem '.repeat(120)}`,
    })),
  }));

  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: url,
    permissionPreset: 'reads',
    aiBranches: false,
    projectsSeeded: true,
    webSearch: false,
    githubUseCli: false,
    localEngineScan: false,
    obsidianVault: vault,
  }));

  const env = {
    ...process.env,
    ...quiet,
    USERPROFILE: home,
    HOME: home,
    COMEDY_DATA: data,
    COMEDY_OUTPUT_DIR: dir('out'),
    COMEDY_OBSIDIAN_DATA_BASE: obsBase,
    COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'),
    COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
  };

  // Trust workspace so COMEDY.md rule is discovered, just like the app.
  const trust = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'trust', 'allow', ws], { env, windowsHide: true, stdio: 'ignore' });
  await new Promise((r) => trust.on('close', r));

  const prompt = [
    'Review @src/hello.txt @"my docs/Shopping list.txt" @src/ @rose.png @brief.pdf',
    '@skill:demo-skill @rule:COMEDY.md @chat:past-short @chat:"Big Trip Chat" @note:"Garden plan"',
    '@note:Diary @no-such-file.txt me@example.com',
  ].join(' ');

  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', prompt, '--model', 'ollama:fake-vis:1b', '--perm', 'reads', '-C', ws], {
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((r) => child.on('close', r));
  const plain = out.replace(/\x1b\[[\d;]*m/g, '');
  assert.equal(code, 0, plain.slice(-2000));
  assert.ok(seen.length >= 1, 'model received the turn');

  const userMsg = seen[0].messages.find((m) => m.role === 'user');
  const content = String(userMsg?.content || '');

  // All resolved mentions arrived in the user message payload.
  assert.match(content, /<attachment name="src\/hello\.txt">[\s\S]*HELLO_FROM_FILE_MENTION/, '@file attached');
  assert.match(content, /<attachment name="my docs\/Shopping list\.txt">[\s\S]*MILK_AND_EGGS_SPACE_PATH/, 'quoted path with spaces attached');
  assert.match(content, /<folder path="[^"]*src">[\s\S]*node_modules\/  \(dependencies, not listed\)[\s\S]*hello\.txt/, '@folder/ attached as filtered listing');
  assert.doesNotMatch(content, /SHOULD_BE_SKIPPED/, 'skipped folder contents excluded from @folder/ listing');
  assert.match(content, /<attachment name="brief\.pdf">[\s\S]*PDF_CONTENT_SECRET_42/, 'PDF text extracted and attached');
  assert.match(content, /<attachment name="skill:demo-skill">[\s\S]*SKILL_BODY_MARKER_77/, '@skill: attached');
  assert.match(content, /<attachment name="rule:COMEDY\.md">[\s\S]*RULE_BODY_MARKER_99/, '@rule: attached');
  assert.match(content, /<attachment name="chat:Short Past Chat">[\s\S]*PAST_CHAT_SHORT_Q[\s\S]*PAST_CHAT_SHORT_A/, '@chat:<id> attached whole');
  assert.match(content, /<attachment name="chat:Big Trip Chat">[\s\S]*BOOKED_HOTEL_IN_ROME_SUMMARY[\s\S]*trip-msg-159/, '@chat:<title> attached with summary + newest messages');
  assert.match(content, /<attachment name="note:Garden plan">[\s\S]*PLANT_ROSES_NOTE_88/, '@note: attached from vault');

  // Picture reached the vision-capable Ollama model as an image attachment.
  assert.ok(Array.isArray(userMsg?.images) && userMsg.images.includes(PNG_1X1.toString('base64')), '@rose.png attached as image bytes');

  // Private vault note stayed out, unresolved mention stayed in text, and terminal printed short notices.
  assert.doesNotMatch(content, /TOP_SECRET_DIARY_NEVER_ATTACH/, 'DO NOT READ vault folder never attached');
  assert.match(content, /@no-such-file\.txt/, 'unresolved mention stays as text');
  assert.match(plain, /Couldn’t attach @no-such-file\.txt:.*kept as text/, 'terminal prints one short line for unresolved file');
  assert.match(plain, /Couldn’t attach @note:Diary:.*kept as text/, 'terminal prints one short line for unresolved private note');
  assert.doesNotMatch(plain, /Couldn’t attach .*example\.com/, 'email address is never treated as a mention');
});
