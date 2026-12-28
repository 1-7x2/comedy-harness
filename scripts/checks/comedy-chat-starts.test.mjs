// Comedy Chat starts, whatever the network and Android do. The user on 2026-12-28: "it sometimes doesn't load when the app was opened
// and must force stop for it to work". Addresses that take a connection and then say nothing (a PC that is asleep, a weak network) held
// the few threads the web view reads the app's own files with; the start waited for them, for 20 seconds and more; and when a start went
// wrong, nothing but a force stop helped. Run: node --test scripts/checks/comedy-chat-starts.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage } from './fixtures/page-ready.mjs';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); const java = (f) => read(`android/java/comedy/harness/chat/${f}.java`);
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-starts-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
// Somebody who takes every connection and never says a word
async function silent() { const held = new Set(); const s = net.createServer((c) => { held.add(c); c.on('error', () => {}); c.on('close', () => held.delete(c)); }); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { for (const c of held) c.destroy(); s.close(); }); return { url: `http://127.0.0.1:${s.address().port}`, held }; }

test('an address that says nothing holds up neither the start nor the app’s own files', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const nobody = await silent(); const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now(); const model = { provider: 'openai', name: 'found-by-asking' };
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, modelsCatalogSync: false, updateCheck: false, ghostSuggest: false, autoTitle: false, projectsSeeded: true, lastModel: model, apiKeys: { openai: 'sk-the-right-one-1234', groq: 'gsk-the-right-one-1234', mistral: 'sk-the-right-one-1234' }, providerUrls: { openai: `${nobody.url}/v1`, groq: `${nobody.url}/v1`, mistral: `${nobody.url}/v1` }, ollamaUrl: `${nobody.url}/p/ollama`, pcLink: { url: nobody.url, name: 'My PC', id: 'abc', token: 'pretend' } }));
  fs.writeFileSync(path.join(data, 'sessions', 'rice12345.json'), JSON.stringify({ id: 'rice12345', title: 'Rice', created: now, updated: now, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'Hello', ts: now }] }));
  const app = await serve({ home, env: { COMEDY_SEARCH_SOURCES: 'off' } }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('s', 'open', { url: `http://127.0.0.1:${app.port}/` }); const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s); const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); }; ${code} })()`, { ms: 80000 })).value;
  // From the moment the page has its server: the loading screen is gone long before anybody gave up on the silent ones (20 seconds)
  const took = await js("await until(() => window.__engineMs); const at = performance.now(); await until(() => !$('#boot') && document.querySelectorAll('.session-item').length); return Math.round(performance.now() - at);"); assert.ok(took < 14000, `${took} ms`); assert.ok(nobody.held.size > 2, 'they are still being waited for');
  assert.match(await js("await until(() => $('#model-label').textContent !== 'Pick a Model'); return $('#model-label').textContent;"), /found-by-asking/, 'with the model used last, though nobody has said yet that it exists');
  await new Promise((r) => { setTimeout(r, 500); }); assert.deepEqual(app.phone.handed.filter((x) => x.how === 'up'), [{ how: 'up', say: 'Comedy Chat doesn’t start. Starting it again usually helps, and your chats are safe.', again: 'Start Again', wait: 'Wait' }], 'Android hears that it is there');
  // Many at once, as in a web search: the app's own files still come. (A browser on a PC has six connections to an address, a web view about ten threads.)
  const own = await js(`const f = $('iframe').contentWindow; for (let i = 0; i < 24; i++) f.fetch('${nobody.url}/' + i).catch(() => {}); await pause(600); const at = performance.now(); const r = await Promise.race([fetch('/style.css', { cache: 'no-store' }).then((x) => x.status), pause(6000)]); return [r, Math.round(performance.now() - at)];`); assert.equal(own[0], 200, 'its own style sheet didn’t come'); assert.ok(nobody.held.size >= 24, `${nobody.held.size}`);
});

test('Android’s side: no connection waits in the web view, and a start that gets nowhere begins anew', () => {
  const n = java('Net'); const m = java('MainActivity'); for (const f of ['android/web/node/web.js', 'android/dev.mjs', 'android/web/page.js']) assert.doesNotMatch(read(f), /`\/__net\/|'\/__net\//, f); assert.doesNotMatch(m, /"\/__net\//);
  assert.match(n, /synchronized JSONObject read\(\)/); assert.doesNotMatch(/synchronized JSONObject read\(\)[\s\S]*?\n    \}/.exec(n)[0], /wait\(\)|sleep/, 'asked for what is new, it answers at once'); assert.match(java('Phone'), /void newPage\(\) \{[^}]*net\.stopAll\(\)/, 'a new page has no use for the old one’s');
  // The web view's process ended: the page's own web view and the one that prints both say that they know, or Android ends the app
  assert.equal([...m.matchAll(/onRenderProcessGone\(/g)].length, 2); assert.match(m, /if \(lost\) \{ recreate\(\); return; \}/);
  assert.match(m, /if \(!up\) \{ watch\.postDelayed\(this::stuck, START\); return; \}/); assert.match(m, /evaluateJavascript\("1", \(v\) -> said\[0\] = true\)/, 'and it looks whether the page still answers when you come back'); assert.match(m, /getLong\("at", 0\) > AGAIN\) \{ anew\(\); return; \}/, 'once by itself, then it asks');
  assert.match(read('android/web/engine.html'), /parent\.__comedyFailed/); assert.match(read('android/web/page.js'), /setTimeout\(\(\) => \{ if \(!window\.__engineMs\) own\('\/__failed'\)/);
});
