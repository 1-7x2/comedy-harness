// Regression tests for Bug Sweep Round 2 — Group 4 (lsp, patch, guard, repomap, findfiles, scan, codetools, rea).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { lspTool, _forTests as lspInternal } from '../../lib/lsp.js';
import { parsePatch } from '../../lib/patch.js';
import { folderRules, commandProblem } from '../../lib/guard.js';
import { rankFiles } from '../../lib/repomap.js';
import { findHere } from '../../lib/findfiles.js';
import { gitignoreTest } from '../../lib/scan.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-bs2-g4-'));
test.after(async () => {
  for (const x of lspInternal.clients.values()) x.client.stop();
  lspInternal.clients.clear();
  await new Promise((r) => setTimeout(r, 600));
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('lsp: crashing language server wakes diagnosticsFor immediately and handles missing binary without uncaught error', async () => {
  const dir = path.join(tmp, 'lsp-crash');
  fs.mkdirSync(dir, { recursive: true });
  const srcFile = path.join(dir, 'a.js');
  fs.writeFileSync(srcFile, 'const x = 1;\n');
  const crashScript = path.join(dir, 'crash.mjs');
  fs.writeFileSync(crashScript, `
    let buf = Buffer.alloc(0);
    process.stdin.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const sep = buf.indexOf('\\r\\n\\r\\n');
        if (sep < 0) return;
        const len = Number(/content-length:\\s*(\\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1] || 0);
        if (buf.length < sep + 4 + len) return;
        const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
        buf = buf.subarray(sep + 4 + len);
        if (msg.method === 'initialize') {
          const res = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { capabilities: {} } });
          process.stdout.write('Content-Length: ' + Buffer.byteLength(res) + '\\r\\n\\r\\n' + res);
        } else if (msg.method === 'textDocument/didOpen') {
          setTimeout(() => process.exit(1), 20);
        }
      }
    });
  `);

  const c = new lspInternal.LspClient({ command: process.execPath, args: [crashScript], root: dir });
  await c.start();
  const { uri } = c.sync(srcFile, 'javascript');
  const t0 = Date.now();
  await assert.rejects(() => c.diagnosticsFor(uri, 3000), /stopped/i);
  assert.ok(Date.now() - t0 < 1000, `diagnosticsFor should reject promptly on server crash, took ${Date.now() - t0}ms`);

  // Missing executable must reject cleanly instead of emitting unhandled EventEmitter error
  const bad = new lspInternal.LspClient({ command: path.join(dir, 'definitely-missing-lsp-bin'), args: [], root: dir });
  await assert.rejects(() => bad.start(), /ENOENT|stopped/i);
});

test('lsp: workspace/symbol tolerates LSP 3.17 location objects without range', async () => {
  const dir = path.join(tmp, 'lsp-sym');
  fs.mkdirSync(dir, { recursive: true });
  const srcFile = path.join(dir, 'a.js');
  fs.writeFileSync(srcFile, 'export function Foo() {}\n');
  const symScript = path.join(dir, 'sym.mjs');
  fs.writeFileSync(symScript, `
    let buf = Buffer.alloc(0);
    process.stdin.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const sep = buf.indexOf('\\r\\n\\r\\n');
        if (sep < 0) return;
        const len = Number(/content-length:\\s*(\\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1] || 0);
        if (buf.length < sep + 4 + len) return;
        const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
        buf = buf.subarray(sep + 4 + len);
        if (msg.method === 'initialize') {
          const res = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { capabilities: { workspaceSymbolProvider: true } } });
          process.stdout.write('Content-Length: ' + Buffer.byteLength(res) + '\\r\\n\\r\\n' + res);
        } else if (msg.method === 'workspace/symbol') {
          const res = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: [{ name: 'Foo', kind: 12, location: { uri: ${JSON.stringify(pathToFileURL(srcFile).href)} } }] });
          process.stdout.write('Content-Length: ' + Buffer.byteLength(res) + '\\r\\n\\r\\n' + res);
        } else if (msg.method === 'shutdown') {
          const res = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: null });
          process.stdout.write('Content-Length: ' + Buffer.byteLength(res) + '\\r\\n\\r\\n' + res);
        } else if (msg.method === 'exit') {
          process.exit(0);
        }
      }
    });
  `);
  const out = await lspTool(dir, dir, { action: 'symbols', query: 'Foo', language: 'ts' }, {
    settingsLsp: { ts: { command: process.execPath, args: [symScript] } },
  });
  assert.match(out, /Foo \(function\) a\.js/);
});

test('scan: gitignoreTest matches zero-directory **/ patterns like **/*.log and src/**/tmp.js', () => {
  const dir = path.join(tmp, 'ig');
  fs.mkdirSync(path.join(dir, 'src', 'a'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.gitignore'), '**/*.log\nsrc/**/tmp.js\n');
  const ig = gitignoreTest(dir);
  assert.equal(ig('app.log', false), true);
  assert.equal(ig('a/b/app.log', false), true);
  assert.equal(ig('src/tmp.js', false), true);
  assert.equal(ig('src/a/tmp.js', false), true);
  assert.equal(ig('src/keep.js', false), false);
});

test('repomap: invalidates cache when file changes with identical byte size', async () => {
  const dir = path.join(tmp, 'rmap');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'main.js');
  fs.writeFileSync(f, 'export function helloWorld() { return 1; }\n');
  const r1 = await rankFiles(dir);
  assert.deepEqual(r1[0]?.defs.map((d) => d.name), ['helloWorld']);
  await new Promise((r) => setTimeout(r, 30));
  fs.writeFileSync(f, 'export function greetWorld() { return 1; }\n');
  const r2 = await rankFiles(dir);
  assert.deepEqual(r2[0]?.defs.map((d) => d.name), ['greetWorld']);
});

test('findfiles: handles filenames with bracket ranges like report-[2026-12].txt without throwing SyntaxError', async () => {
  const dir = path.join(tmp, 'ff');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'report-[2026-12].txt'), 'ok');
  const res = await findHere(dir, { pattern: 'report-[2026-12].txt' });
  assert.match(res, /report-\[2026-12\]\.txt/);
});

test('guard: blocks shell redirect to quoted path with spaces and finds folderRules regardless of Windows drive-letter case', () => {
  const dir = path.join(tmp, 'grd');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'my app.js'), 'const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'src', 'AGENTS.md'), 'Always keep it simple.\n');

  const prob = commandProblem({ id: 'g1', ws: dir, turn: {}, command: 'echo "x" > "src/my app.js"' });
  assert.ok(prob && /Refused/.test(prob), `expected refusal for quoted space path, got: ${prob}`);

  if (process.platform === 'win32') {
    const flipped = (dir[0] === dir[0].toUpperCase() ? dir[0].toLowerCase() : dir[0].toUpperCase()) + dir.slice(1);
    const rules = folderRules('g2', flipped, path.join(dir, 'src', 'my app.js'));
    assert.match(rules, /Always keep it simple/);
  }
});

test('patch: parsePatch keeps hunk lines starting with "*** " that are not patch directives', () => {
  const patch = '*** Begin Patch\n*** Update File: a.c\n@@\n/*\n*** important header\n*/\n-old\n+new\n*** End Patch';
  const ops = parsePatch(patch);
  assert.equal(ops.length, 1);
  assert.ok(ops[0].hunks.includes('*** important header'));
  assert.ok(ops[0].hunks.includes('+new'));
});
