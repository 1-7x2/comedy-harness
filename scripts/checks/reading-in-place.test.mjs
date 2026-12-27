// Reading an answer while it is written (public/follow.js): your message stands at the top, the answer grows below it and
// nothing moves, in Comedy Harness and in Comedy Chat. And what models write differently from what they mean: a character
// spelled out in bytes ("<0xF0><0x9F><0x94><0x80>" is 🔀, public/leaks.js), and a tip box with everything in its title
// (public/markdown.js, lib/cli-ui.js). All of it was found on a phone on 2026-12-27. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { cleanLeaks, joinBytes, joinBytesIn } from '../../public/leaks.js';
import { askPage, sizePage } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const SHUFFLE = '<0xF0><0x9F><0x94><0x80>';
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-reading-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch { /* a moment longer */ } });

// ---- a pretend model: a long answer, word by word, with its headings in bytes
const LINES = ['rice', 'stock', 'onions', 'butter', 'wine', 'cheese', 'basil', 'lemon', 'garlic', 'bread', 'salt', 'pepper'].map((w, i) => `## ${i % 3 ? '' : `${SHUFFLE} `}${i + 1}. About ${w}\n\nFirst the ${w}, and then a little more of it, until it smells good. It takes ${i + 3} minutes, and nobody should walk away from the ${w} while it does.\n\n`);
const ANSWER = `${LINES.join('')}> [!tip] Rest it\n> Five minutes.\n\nA line.\n\n> [!note] And then\n> Eat it.\n\nTHE END`;
async function startModel() {
  const s = http.createServer(async (q, r) => {
    let sent = ''; for await (const c of q) sent += c; const ask = sent.includes('Ask me first') && !sent.includes('"role":"tool"'); if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"stand-in"}]}'); return; }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const words = ANSWER.split(/(?<= )/); const say = (delta, more = {}) => r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, ...more }] })}\n\n`);
    const next = () => { if (r.destroyed) return; if (words.length) { say({ content: words.splice(0, 2).join('') }); setTimeout(next, 12); } else { if (ask) say({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'ask_user', arguments: JSON.stringify({ question: 'Which rice?', options: ['Arborio', 'Carnaroli'] }) } }] }); say({}, { finish_reason: ask ? 'tool_calls' : 'stop' }); r.end('data: [DONE]\n\n'); } }; next();
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}/v1`;
}
function writeData(data, url) {
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: url }, extraModels: { openai: ['stand-in'] }, defaultModel: { provider: 'openai', name: 'stand-in' }, updateCheck: false, ghostSuggest: false, autoTitle: false, projectsSeeded: true, onboarded: true, loadingScreen: false }));
  fs.writeFileSync(path.join(data, 'sessions', 'oldchat12.json'), JSON.stringify({ id: 'oldchat12', title: 'An older chat', created: now - 9e7, updated: now - 9e7, mode: 'chat', messages: Array.from({ length: 12 }, (_, i) => ({ id: `o${i}`, role: i % 2 ? 'assistant' : 'user', content: i % 2 ? 'A few words. '.repeat(60) : `Question ${i}`, ts: now - 9e7, ...(i % 2 ? { model: { provider: 'openai', name: 'stand-in' } } : {}) })) }));
}
async function startPc(home) { // the app's own server, with nothing of the real one
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: path.join(home, 'data'), COMEDY_OUTPUT_DIR: path.join(home, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(home, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' } });
  closers.push(() => new Promise((r) => { p.once('exit', r); p.kill(); setTimeout(r, 5000); }));
  for (const end = Date.now() + 60000; Date.now() < end;) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return port; } catch { /* starting */ } await new Promise((r) => { setTimeout(r, 100); }); }
  throw new Error('the server didn’t start');
}

for (const [where, size] of [['Comedy Harness', { width: 1280, height: 800 }], ['Comedy Chat', { width: 412, height: 915 }]]) test(`${where}: the view stands still while an answer is written`, { timeout: 400000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const home = path.join(tmp, where.replace(' ', '-')); writeData(path.join(home, 'data'), await startModel()); let port;
  if (where === 'Comedy Chat') { const app = await serve({ home }); closers.push(() => app.close()); port = app.port; } else port = await startPc(home);
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, `profile-${size.width}`), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('s', 'open', { url: `http://127.0.0.1:${port}/` }); await sizePage(engine, 's', size);
  // at(): how far your last message is below the top of the view · where the view is · how far the view could go · is there something below it
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 85000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(30); } throw new Error('waited too long for ' + f); };
    const box = $('#messages'); const at = () => Math.round($$('.msg.user').at(-1).getBoundingClientRect().top - box.getBoundingClientRect().top); const taller = (n) => until(() => box.scrollHeight - box.clientHeight > box.scrollTop + n); const say = async (v) => { const i = $('#input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await pause(80); $('#send-btn').click(); }; const mine = (dy) => { box.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true })); box.scrollTop += dy; }; ${code} })()`, { ms: 100000 })).value;
  // (a hidden browser on a busy PC draws no picture for seconds: the page's own clock stands in for its frames)
  await js("await until(() => $('#open-settings')?.onclick && !$('#boot') && /stand-in/.test($('#model-label').textContent)); window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); return 1;");
  // Sent: your message is at the top, and it is still there when the answer is longer than the view
  const first = JSON.parse(await js("await say('A long answer, please'); await until(() => $$('.msg.assistant').length); await until(() => /About rice/.test(box.innerText)); const a = [at(), box.scrollTop]; await taller(250); const b = [at(), box.scrollTop]; await pause(400); return JSON.stringify({ a, b, c: [at(), box.scrollTop], more: $('#jump-latest').classList.contains('show') || (await taller(700), $('#jump-latest').classList.contains('show')), bytes: /0x/.test(box.innerText), emoji: box.innerText.includes('🔀 1. About rice') });"));
  assert.ok(first.a[0] >= 0 && first.a[0] <= 40, `your message stands at the top: ${first.a}`); assert.deepEqual(first.b, first.a, 'nothing moved'); assert.deepEqual(first.c, first.a, 'nothing moved'); assert.equal(first.more, true, 'the button to the latest message is there'); assert.deepEqual([first.bytes, first.emoji], [false, true], 'the emoji, not its bytes');
  // Jump to Latest goes along with the answer, until you scroll
  const jump = JSON.parse(await js("$('#jump-latest').click(); const end = () => box.scrollHeight - box.clientHeight - box.scrollTop; await until(() => box.scrollTop > 100 && end() < 60); const from = box.scrollTop; if (!/THE END/.test(box.innerText)) await until(() => box.scrollTop > from + 20 || /THE END/.test(box.innerText)); const a = end(); mine(-120); await pause(60); const stay = box.scrollTop; await pause(500); return JSON.stringify({ a, moved: Math.round(box.scrollTop - stay) });"));
  assert.ok(jump.a < 60, `at the latest line: ${jump.a}`); assert.equal(jump.moved, 0, 'your own scrolling lets go');
  // The next message goes to the top as well
  const second = JSON.parse(await js("await until(() => /THE END/.test(box.innerText) && !/^Stop/.test($('#send-btn').title)); await say('And another one'); await until(() => $$('.msg.assistant').length === 2 && /About rice/.test($$('.msg.assistant').at(-1).innerText)); const a = at(); await until(() => /THE END/.test($$('.msg.assistant').at(-1).innerText) && !/^Stop/.test($('#send-btn').title)); return JSON.stringify([a, at()]);"));
  assert.ok(second.every((x) => x >= 0 && x <= 40), `the second one, too: ${second}`);
  // A tip box starts on a whole row of the screen, wherever the lines above it end: else its letters and its icon stand a pixel apart (public/center.js)
  assert.deepEqual(JSON.parse(await js("await pause(500); return JSON.stringify($$('.callout').map((x) => { const y = x.getBoundingClientRect().top * devicePixelRatio; return Math.abs(y - Math.round(y)) < 0.05; }));")), [true, true, true, true], 'whole rows');
  // What a command answers comes into view, though the view stands still otherwise
  const cost = JSON.parse(await js("box.scrollTop = 0; await say('/cost'); await until(() => $$('.msg.assistant').length === 3); await pause(200); const r = $$('.msg').at(-1).getBoundingClientRect(); const b = box.getBoundingClientRect(); return JSON.stringify([r.top >= b.top - 1, r.bottom <= b.bottom + 1]);")); assert.deepEqual(cost, [true, true]);
  // A question of the AI waits for you: its card comes into view, or nobody would see it (Agent Mode, so on the PC)
  if (where === 'Comedy Harness') assert.deepEqual(JSON.parse(await js("await say('Ask me first'); await until(() => $('.ask-card') && /THE END/.test($$('.msg.assistant').at(-1).innerText)); const spot = () => { const r = $('.ask-card').getBoundingClientRect(); const b = box.getBoundingClientRect(); return [r.top >= b.top, r.bottom <= b.bottom]; }; for (let k = 0; k < 100 && spot().includes(false); k++) await pause(50); const seen = spot(); $('.ask-card .opts button').click(); await until(() => !/^Stop/.test($('#send-btn').title)); return JSON.stringify(seen);")), [true, true], 'the card that waits');
  // Settings → Context Length lights up its own number, and only its own numbers move it (the Web Search slider above has some, too)
  assert.equal(await js("$('#open-settings').click(); (await until(() => $('[data-tab=models]'))).click(); const r = await until(() => $('#s-ctx')); const own = r.closest('.ctx-slider'); const web = $('#s-web-results'); const lit = () => $$('.ctx-stops .on').map((x) => x.textContent).join() + '=' + r.value; const seen = []; r.value = '6'; r.dispatchEvent(new Event('input', { bubbles: true })); seen.push(lit()); r.value = '0'; r.dispatchEvent(new Event('input', { bubbles: true })); seen.push(lit()); $$('.ctx-stops span', own)[2].click(); seen.push(lit()); $$('.ctx-stops span', web)[4].click(); seen.push(lit()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); (window.__comedyBack || (() => 0))(); await pause(300); return seen.join(' ');"), '256k=6 4k=0 16k=2 16k=2');
  // Another chat opens at its latest message
  assert.ok(await js("$('.session-item[data-id=oldchat12]').click(); await until(() => /Question 10/.test(box.innerText)); await pause(200); return box.scrollTop > 300 && box.scrollHeight - box.clientHeight - box.scrollTop < 60;"), 'an older chat opens at its end');
});

test('a character spelled out in bytes becomes the character', () => {
  assert.equal(cleanLeaks(`## ${SHUFFLE} 3. Shuffle`), '## 🔀 3. Shuffle'); assert.equal(cleanLeaks('caf<0xC3><0xA9>, <0xE2><0x82><0xAC>5'), 'café, €5'); assert.equal(cleanLeaks('one<0x0A>two'), 'one\ntwo');
  assert.equal(cleanLeaks('half <0xF0><0x9F> one <0xFF>'), 'half  one ', 'bytes that are no character are nothing to read'); assert.equal(cleanLeaks('write `<0xF0><0x9F>` for it'), 'write `<0xF0><0x9F>` for it', 'inline code is about them');
  assert.equal(joinBytes(`\`\`\`\n${'<0xE2><0x94><0x80>'.repeat(3)} <0x0A>\n\`\`\``), '```\n─── <0x0A>\n```', 'a drawing in a code block; a byte alone stays there'); assert.equal(joinBytes('<0xC0><0x80><0xED><0xA0><0x80>'), '', 'what UTF-8 forbids'); assert.equal(joinBytes('a < b, 0x41 and <0'), 'a < b, 0x41 and <0');
  // While it is written, what is there of a character so far waits
  let seen = ''; for (let i = 1; i <= `Hi ${SHUFFLE}!`.length; i++) { const now = cleanLeaks(`Hi ${SHUFFLE}!`.slice(0, i), [], { hold: true }); assert.ok(!/[<x]|0/.test(now), now); assert.ok(now.startsWith(seen.trimEnd()), `${seen} -> ${now}`); seen = now; } assert.equal(seen, 'Hi 🔀!');
  // What a tool writes: whole characters only, everything else as it is
  assert.deepEqual(joinBytesIn({ path: 'a.md', content: `# ${SHUFFLE} <0x41>`, list: [1, null, { x: '<0xC3><0xA9>' }] }), { path: 'a.md', content: '# 🔀 <0x41>', list: [1, null, { x: 'é' }] });
  const loop = fs.readFileSync(path.join(ROOT, 'public/turnloop.js'), 'utf8'); const tidy = /function tidyAnswer[\s\S]*?\n\}/.exec(loop.replace(/\r\n/g, '\n'))[0]; const reply = { reasoning: `so ${SHUFFLE}`, content: `${SHUFFLE} done`, toolCalls: [{ args: { content: SHUFFLE } }, {}] };
  new Function('cleanLeaks', 'joinBytes', 'joinBytesIn', 'splitThink', 'cleanEcho', `${tidy}; return tidyAnswer;`)(cleanLeaks, joinBytes, joinBytesIn, (x) => ({ think: '', text: x }), (x) => x)(reply); assert.deepEqual(reply, { reasoning: 'so 🔀', content: '🔀 done', toolCalls: [{ args: { content: '🔀' } }, {}] });
});

test('a tip box looks the same however a model writes it', async () => {
  const ctx = { window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, console: { ...console, warn: () => {} }, setTimeout: () => 0, clearTimeout: () => {} }; vm.createContext(ctx); for (const f of ['vendor/richmd.js', 'markdown.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'), ctx);
  const box = (md) => { const h = ctx.window.renderMarkdown(md); return [/callout-title-text">(.*?)<\/span>(?:<\/span>)?<\/div>/s.exec(h)?.[1].replace(/<[^>]+>/g, ''), (/callout-body">(.*)<\/div><\/div>/s.exec(h)?.[1] || '').trim()]; };
  const same = ['Rest it', '<p>Five minutes.</p>']; assert.deepEqual(box('> [!tip] Rest it\n> Five minutes.'), same); assert.deepEqual(box('> [!tip] Rest it\n> > Five minutes.'), same, 'its text quoted once more'); assert.deepEqual(box('> [!tip] **Rest it:** Five minutes.'), same, 'all of it on one line'); assert.deepEqual(box(':::tip Rest it\n> Five minutes.\n:::'), same);
  const long = 'Remember that just stirring *isn’t* everything: you also have to let it rest until it is soft.'; assert.deepEqual(box(`> [!tip] ${long}`), ['Tip', `<p>${long.replace('*isn’t*', '<em>isn’t</em>')}</p>`]); assert.deepEqual(box('> [!tip] **Rest it**'), ['Rest it', ''], 'a short title alone stays one');
  assert.match(ctx.window.renderMarkdown('> [!note] A\n> > [!tip] B\n> > c'), /callout-body"><div class="callout"/, 'a box in a box stays one'); assert.match(ctx.window.renderMarkdown('> > two deep'), /<blockquote><blockquote>/, 'and so does a quote in a quote');
  // The terminal, the same
  const { renderMarkdown } = await import('../../lib/cli-ui.js'); const was = [process.env.FORCE_COLOR, process.env.NO_COLOR]; process.env.FORCE_COLOR = '1'; delete process.env.NO_COLOR;
  try { const plain = (md) => renderMarkdown(md, { cols: 200 }).replace(/\x1b\[[0-9;]*m/g, ''); if (plain('**x**') === 'x') { const want = '│ Rest it\n│ Five minutes.'; assert.equal(plain('> [!tip] Rest it\n> > Five minutes.'), want); assert.equal(plain('> [!tip] **Rest it:** Five minutes.'), want); assert.equal(plain('> [!tip] Rest it\n> Five minutes.'), want); assert.equal(plain('> [!note] A\n\n> > two deep'), '│ A\n\n│ > two deep'); } } finally { for (const [i, k] of ['FORCE_COLOR', 'NO_COLOR'].entries()) if (was[i] === undefined) delete process.env[k]; else process.env[k] = was[i]; }
});
