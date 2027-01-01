// A newer Comedy Chat. The browser downloaded it, and its tab kept the file's address: each time the browser was opened again, or another
// tab, it asked to download the file once more, long after the update (the user on 2027-01-01). Now the app gets it, once, and hands it to Android.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage } from './fixtures/page-ready.mjs';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-phone-update-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the hidden browser still holds its folder on a busy PC */ } });

// GitHub's releases, played here: the newest one, its checksums, and the app's file
function releases() {
  const say = { tag: 'v9.8.7', wrong: false }; const asked = []; const fileOf = (v) => Buffer.concat([Buffer.from(`PK-${v}-`), Buffer.alloc(300000, v.length)]);
  const server = http.createServer((q, r) => {
    const u = q.url; asked.push(`${q.method} ${u}`); if (u === '/releases/latest') { r.writeHead(302, { location: `http://127.0.0.1/1-7x2/comedy-harness/releases/tag/${say.tag}` }); r.end(); return; }
    const m = /^\/releases\/download\/(v[\d.]+)\/(.+)$/.exec(u); if (!m) { r.writeHead(404); r.end(); return; } if (q.method === 'HEAD') { r.writeHead(302, { location: '/cdn' }); r.end(); return; }
    const body = fileOf(m[1]); if (m[2] === 'SHA256SUMS') { r.end(`${crypto.createHash('sha256').update(say.wrong ? 'another file' : body).digest('hex')}  comedy-chat-${m[1].slice(1)}-android.apk\n`); return; } r.writeHead(200, { 'content-length': body.length }); r.end(body);
  });
  return { say, asked, server, fileOf };
}

test('Update downloads the new version once, in the app, and Android gets it; no browser tab keeps its address', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { say, asked, server, fileOf } = releases(); await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); }); closers.push(() => { server.closeAllConnections(); server.close(); }); const home = path.join(tmp, 'phone'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9' }));
  const app = await serve({ home, env: { COMEDY_RELEASES: `http://127.0.0.1:${server.address().port}/releases` } }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('u', 'open', { url: `http://127.0.0.1:${app.port}/` });
  const js = async (code) => (await askPage(engine, 'u', `(async () => { const $ = (s, e = document) => e.querySelector(s); const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; const b = () => { const x = $('#update-btn'); return x?.getClientRects().length && !x.disabled ? x : null; }; const asks = () => { const m = $('#modal'); return m?.getClientRects().length && /^Update to /.test(m.innerText) ? m : null; }; const press = async (label) => { (await until(b)).click(); const m = await until(asks); const said = m.innerText; [...m.querySelectorAll('button')].find((x) => x.innerText.trim() === label).click(); await until(() => !asks()); await until(b); return said; }; ${code} })()`)).value;
  const given = () => app.phone.handed.filter((x) => x.how === 'open').map((x) => `${x.name} ${x.size}`); const gets = () => asked.filter((x) => x.startsWith('GET /releases/download')).map((x) => x.split('/').pop());
  await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); window.__went = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { e.preventDefault(); window.__went.push(a.href); } }, true); await until(b); return 1;");

  assert.match(await js("return press('Download');"), /gets the new version from GitHub[\s\S]*Android installs it over this one[\s\S]*Your chats stay/); const name = 'comedy-chat-9.8.7-android.apk';
  assert.deepEqual(given(), [`${name} ${fileOf('v9.8.7').length}`], 'Android has the whole file'); assert.deepEqual(gets(), ['SHA256SUMS', name]); assert.deepEqual(await js('return window.__went;'), [], 'nothing was opened in a browser');
  // Android asked, and the answer was "not now": the next time the file is here already
  assert.match(await js("return press('Install');"), /downloaded already/); assert.equal(given().length, 2); assert.deepEqual(gets(), ['SHA256SUMS', name], 'not downloaded a second time');
  // A newer one came out meanwhile: that one, and the old file goes
  say.tag = 'v9.8.8'; assert.match(await js("return press('Download');"), /^Update to 9\.8\.8\?/); assert.match(given().at(-1), /^comedy-chat-9\.8\.8-/); assert.deepEqual(fs.readdirSync(path.join(home, 'tmp', 'share', 'update')), ['comedy-chat-9.8.8-android.apk']);
  // A file that isn't what the release says is not handed over: the browser gets it then, as before
  say.tag = 'v9.8.9'; say.wrong = true; await js("return press('Download');"); assert.equal(given().length, 3); assert.match((await js('return window.__went;')).join(), /\/download\/v9\.8\.9\/comedy-chat-9\.8\.9-android\.apk$/); assert.deepEqual(fs.readdirSync(path.join(home, 'tmp', 'share', 'update')), []);
});

test('Android is told the app’s language at the start and when it changes, and may install a file the app gives it', { timeout: 150000 }, async (t) => {
  const java = fs.readFileSync(path.join(ROOT, 'android/java/comedy/harness/chat/MainActivity.java'), 'utf8'); const manifest = fs.readFileSync(path.join(ROOT, 'android/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.permission\.REQUEST_INSTALL_PACKAGES/); assert.match(manifest, /configChanges="[^"]*\blocale\b[^"]*\blayoutDirection\b/, 'a new language must not start the page anew'); assert.match(java, /setApplicationLocales\(/);
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const home = path.join(tmp, 'phone-lang'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify({ language: 'de', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', updateCheck: false })); const app = await serve({ home }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile-lang'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('l', 'open', { url: `http://127.0.0.1:${app.port}/` });
  const js = async (code) => (await askPage(engine, 'l', `(async () => { const $ = (s, e = document) => e.querySelector(s); const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; ${code} })()`)).value; const told = () => app.phone.handed.filter((x) => x.how === 'language').map((x) => x.lang);
  await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); return 1;"); const end = Date.now() + 20000; while (!told().length && Date.now() < end) await new Promise((r) => { setTimeout(r, 50); }); assert.deepEqual(told(), ['de']);
  await js("$('#open-settings').click(); (await until(() => $('#s-lang'))).click(); (await until(() => $('.lp-item[data-lang=id]'))).click(); await until(() => document.documentElement.lang === 'id'); return 1;"); const late = Date.now() + 20000; while (told().length < 2 && Date.now() < late) await new Promise((r) => { setTimeout(r, 50); }); assert.deepEqual(told(), ['de', 'id'], 'once at the start, and once more when it changes');
});
