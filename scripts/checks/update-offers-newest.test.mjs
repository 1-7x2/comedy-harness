// The Update button offers the newest version, not the one that was the newest when it last looked. A found update is remembered for
// half an hour, and Comedy Chat offered that one: on 1.0.65 it got 1.0.66 though 1.0.67 was out, so it took two updates (the user on
// 2026-12-28). Comedy Harness asked again when the button was pressed, but its label kept the old number.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-newest-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } });
const listen = async (on) => { const s = http.createServer(on); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return s.address().port; };
const browser = (name) => { const engine = createCdpBrowser({ profileRoot: path.join(tmp, name), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); return engine; };
const inPage = `const $ = (s, e = document) => e.querySelector(s); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); };
  const shown = () => { const b = $('#update-btn'); return b && b.getClientRects().length ? b : null; }; const asks = () => { const m = $('#modal'); return m && m.getClientRects().length && /^Update to /.test(m.innerText) ? m : null; };
  const click = (m, label) => [...m.querySelectorAll('button')].find((x) => x.innerText.trim() === label).click();`;
const pageOf = (engine, id) => async (code) => (await askPage(engine, id, `(async () => { ${inPage} ${code} })()`)).value;

test('Comedy Chat: a version that came out after the button was drawn is the one it gets', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  let newest = 'v9.0.1'; let up = true; const port = await listen((q, r) => { if (up === 'silent') return; if (!up) { q.socket.destroy(); return; } r.writeHead(302, { location: q.url.startsWith('/releases/download/') ? 'https://files.test/x' : `http://127.0.0.1/1-7x2/comedy-harness/releases/tag/${newest}` }); r.end(); });
  const home = path.join(tmp, 'phone'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9' }));
  const app = await serve({ home, env: { COMEDY_RELEASES: `http://127.0.0.1:${port}/releases` } }); closers.push(() => app.close()); const engine = browser('profile-phone'); await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` }); const js = pageOf(engine, 'p');
  await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); await until(shown); window.__went = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { e.preventDefault(); window.__went.push(a.href); } }, true); return 1;");
  assert.match(await js('return shown().title;'), /9\.0\.1/);
  newest = 'v9.0.2'; const press = "shown().click(); const m = await until(asks); const said = m.innerText.split('\\n')[0]; click(m, 'Download'); await until(() => window.__went.length); return said + ' | ' + window.__went.splice(0).join().replace(/^.*\\/download\\//, '') + ' | ' + shown().title;";
  assert.equal(await js(press), 'Update to 9.0.2? | v9.0.2/comedy-chat-9.0.2-android.apk | Comedy Chat 9.0.2 is ready on GitHub Releases');
  // GitHub can't be reached just now: what is known is offered, as before
  up = false; assert.match(await js(press), /^Update to 9\.0\.2\? \| v9\.0\.2\//);
  // And when it doesn't answer at all, the button doesn't seem dead for long
  up = 'silent'; const t0 = Date.now(); assert.match(await js(press.replace("until(asks)", "until(asks, 12000)")), /^Update to 9\.0\.2\?/); assert.ok(Date.now() - t0 < 12000, `${Date.now() - t0} ms`);
});

test('Comedy Harness: the same, and the button’s label says it too', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', projectsSeeded: true, onboarded: true, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', ollamaUrl: 'http://127.0.0.1:9', projects: [] }));
  const env = { ...process.env, COMEDY_PORT: '0', COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  const port = await new Promise((resolve, reject) => { let out = ''; const late = setTimeout(() => reject(new Error(`no server: ${out}`)), 60000); child.stdout.on('data', (d) => { out += d; const m = /127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(late); resolve(Number(m[1])); } }); });
  // Between the page and the app: the check for an update is played here, with an answer remembered until it is asked anew.
  let newest = '9.0.1'; let remembered = ''; const answer = (v) => ({ state: 'available', mode: 'release', remote: { tag: `v${v}`, version: v }, plan: { tag: `v${v}`, version: v, asset: { name: `comedy-harness-${v}-windows-x64.zip`, size: 1048576 }, sumsAsset: { name: 'SHA256SUMS' } } });
  const front = await listen((q, r) => {
    if (q.url.startsWith('/api/self-update')) { if (!remembered || q.url.includes('force=1')) remembered = newest; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(answer(remembered))); return; }
    const on = http.request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers: { ...q.headers, host: `127.0.0.1:${port}`, ...(q.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); on.on('error', () => r.destroy()); q.pipe(on);
  });
  const engine = browser('profile-pc'); await engine.op('c', 'open', { url: `http://127.0.0.1:${front}/` }); await pageReady(engine, 'c'); const js = pageOf(engine, 'c');
  await js('await until(shown); return 1;'); assert.match(await js('return shown().title;'), /9\.0\.1/);
  newest = '9.0.2'; assert.equal(await js("shown().click(); const m = await until(asks); const said = m.innerText.split('\\n')[0]; $('[data-x=no]', m).click(); await until(() => !asks()); return said + ' | ' + shown().title;"), 'Update to 9.0.2? | Comedy Harness 9.0.2 is ready on GitHub Releases');
});
