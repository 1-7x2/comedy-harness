// The number beside Tools in the side panel is there as soon as the row is seen. It was missing until the Tools window had been
// opened, or the chat's first message was sent: only those read the MCP servers' tools, and without them it would be wrong. What the
// user found on 2026-12-28. (On a phone, in the sidebar: comedy-chat-no-pc-things.test.mjs.) Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-toolsrow-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

test('the number beside Tools is there without opening the window, with the MCP servers’ tools in it', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const data = path.join(tmp, 'data'); const port = await freePort(); const now = Date.now(); const model = { provider: 'openai', name: 'stand-in' }; const folders = ['pantry', 'garden'].map((n) => path.join(tmp, n)); for (const d of [path.join(data, 'sessions'), ...folders]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', projectsSeeded: true, onboarded: true, updateCheck: false, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: 'http://127.0.0.1:9/v1' }, extraModels: { openai: ['stand-in'] }, lastModel: model,
    projects: folders.map((p, i) => ({ id: `p${i}`, name: path.basename(p), path: p })), customizations: { mcpServers: [{ name: 'pantry', command: process.execPath, args: [path.join(ROOT, 'scripts', 'checks', 'fixtures', 'mcp-pantry.mjs')] }] } }));
  for (const [i, ws] of folders.entries()) fs.writeFileSync(path.join(data, 'sessions', `s${i}abcdefgh.json`), JSON.stringify({ id: `s${i}abcdefgh`, title: `Chat about the ${path.basename(ws)}`, created: now, updated: now - i, model, mode: 'agent', permission: 'auto', workspace: ws, messages: [{ id: 'u', role: 'user', content: 'Hello', ts: now }, { id: 'a', role: 'assistant', content: `The ${path.basename(ws)}.`, toolCalls: [], model, ts: now }] }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  await new Promise((resolve, reject) => { const late = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(late); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exit ${c}`))); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('t', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 't');
  const js = async (code) => (await askPage(engine, 't', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const shown = (e) => !!e && e.getClientRects().length > 0; const until = async (f, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; ${code} })()`, { ms: 60000 })).value;
  for (const name of ['pantry', 'garden']) { // (each folder has servers of its own to read)
    const n = await js(`const chat = () => $$('.sess-title, .session-item, .s-title, .proj-chat').find((x) => /Chat about the ${name}/.test(x.textContent)); const head = () => $$('.proj-head').find((x) => x.textContent.includes('${name}')); await until(() => chat() || head()); if (!chat() && !head().parentElement.classList.contains('open')) head().click(); (await until(chat)).click(); await until(() => /The ${name}\\./.test($('#messages').innerText)); if (!shown($('#pp-tools'))) $('#toggle-panel').click(); await until(() => shown($('#pp-tools'))); return until(() => $('#pp-tools .pp-n')?.textContent);`);
    const w = await js("$('#pp-tools').click(); await until(() => $('#modal').dataset.page === 'tools' && $('#tv-list')?.children.length); const r = [$('#modal h2').textContent, /pantry[\\s\\S]*3 tools/.test($('#tv-list').innerText)]; $('#modal [data-x=close]').click(); return r;"); assert.deepEqual(w, [`Tools (${n})`, true], name);
  }
});
