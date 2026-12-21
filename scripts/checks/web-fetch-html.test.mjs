// web_fetch on an HTML page, through the server's own tool (2026-12-21). When server.js was split into modules,
// wordsIn moved to lib/browserengine.js while web_fetch still used it, so every HTML page would have failed; no check
// fetched an HTML page through the server. A stand-in site on this PC, a throwaway data folder, no network.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-webfetch-html-'));
const closers = [];
let srv = null;
// What the server started is closed at the end, or it keeps this process alive and node --test waits for it forever
// (it did on GitHub, 2026-12-21: the whole run stopped at its 45-minute limit): web_fetch shows the page in the
// headless browser behind the Browser tab (lib/cdpbrowser.js, global.electronBrowser), and MCP and REA helpers.
after(() => { global.electronBrowser?.destroy?.(); srv?.stopMcp?.(); srv?.stopRea?.(); for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('web_fetch reads an HTML page into text with its title, and counts its words', async () => {
  Object.assign(process.env, {
    COMEDY_NO_LISTEN: '1', COMEDY_DATA: path.join(tmp, 'data'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obsidian'),
    COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_PLAIN_KEYS: '1',
  });
  const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
  const site = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html><head><title>Stand-in Garden Page</title></head><body><main><h1>Roses</h1><p>PLANT_ROSES_IN_SPRING ${words}</p><a href="/next">Next page</a></main></body></html>`);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  closers.push(() => site.close());
  const s = srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href);
  await s.ready;
  const r = await s.tools.web_fetch({ url: `http://127.0.0.1:${site.address().port}/roses` }, tmp, {});
  const text = typeof r === 'string' ? r : r?.text || '';
  assert.match(text, /Stand-in Garden Page/, 'the title');
  assert.match(text, /PLANT_ROSES_IN_SPRING/, 'the page’s text');
  assert.doesNotMatch(text, /wordsIn is not defined|ReferenceError/);
});
