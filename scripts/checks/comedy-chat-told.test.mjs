// Everything the AI is told in Comedy Chat, and every tool it has there, tried for real. "So searching for leftovers before still doesn't
// fully remove all?" (the user on 2026-12-28): the earlier check read the screens, and the names of the tools. It didn't read their
// options, and didn't call them: the picture search always failed there, no picture over about 900 × 900 pixels could be opened for its colours, and a finished
// picture was answered with "sudo apt install imagemagick". Run: node --test scripts/checks/comedy-chat-told.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { encodePng } from '../../lib/media/png.js';
import { findBrowser } from '../../lib/shot.js';
import { CORE, PICTURE_FILES } from '../../public/coretools.js';
import { TOOL_HINTS } from '../../public/findtool.js';
import { PHONE_SAYS } from '../../public/phonetools.js';
import { askPage } from './fixtures/page-ready.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-told-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
// What a phone doesn't have. ("Comedy Harness on a PC" and "your PC" are meant that way: public/phone.js says what is made there.)
const LEFT = /sudo |\bapt install|ImageMagick|poppler|Tesseract|ffmpeg|Edge or Chrome|built-in browser|desktop app|this (?:computer|PC)\b|Documents\\|working folder|the workspace|\bscratchpad\b|find_guide|update\.bat|\binstaller\b|\.ico\b|outside Git|double-click|\bElectron\b/i;
const KNOWN = new Set([...Object.keys(CORE), ...Object.keys(PICTURE_FILES), ...Object.keys(TOOL_HINTS), 'web_interact', 'http_request', 'project_memory', 'memory_list', 'test_copy', 'create_3d', 'create_video', 'find_guide', 'run_command', 'read_file', 'write_file'].filter((n) => n.includes('_')));
const LATER = ['create_presentation', 'create_document', 'create_spreadsheet', 'create_image', 'create_sound']; // (told when a message asks for one, or called by name)

const RICE = encodePng({ width: 64, height: 48, data: Uint8Array.from({ length: 64 * 48 * 4 }, (_, i) => [200, 40, 60, 255][i % 4]), channels: 4 });
const NOISE = encodePng({ width: 1500, height: 1500, data: (() => { const d = new Uint8Array(1500 * 1500 * 4); let x = 7; for (let i = 0; i < d.length; i += 4) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = 190 + (x >> 16) % 40; d[i + 1] = 30 + (x >> 8) % 30; d[i + 2] = 50; d[i + 3] = 255; } return d; })(), channels: 4 }); // (a few MB, as a phone's photo is)

// ---- a pretend provider and a pretend PC with Ollama (what they are sent is kept; `next` is the tool they ask for), and a pretend internet
const sent = []; let next = null; let calls = 0; let answer = null;
const model = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; const json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; const pc = q.url.startsWith('/p/ollama');
  if (q.url.startsWith('/p/hello')) return json({ comedy: 1, name: 'MY-PC', proof: crypto.createHmac('sha256', crypto.createHash('sha256').update('T'.repeat(43)).digest('hex')).update(new URL(q.url, 'http://x').searchParams.get('n') || '').digest('hex') }); // (it is the PC this phone was paired with: lib/pclink.js)
  if (q.url.endsWith('/v1/models')) return json({ data: [{ id: 'gpt-4o' }, { id: 'blind-1' }] }); if (/\/api\/tags$/.test(q.url)) return json({ models: [{ name: 'pc-model:4b', size: 4e9, details: { parameter_size: '4B' }, capabilities: ['completion', 'tools'] }] }); if (!/chat/.test(q.url)) return json({ models: [], capabilities: ['completion', 'tools'], version: '0.9.0' });
  const j = JSON.parse(b || '{}'); if (!j.messages?.length) return json({ done: true }); sent.push({ ...j, pc }); const text = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((x) => x.text || `[${x.type}]`).join('\n'));
  if (pc) { if (j.stream === false) return json({ message: { role: 'assistant', content: 'Fine.' }, done: true }); r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.end(`${JSON.stringify({ message: { role: 'assistant', content: 'Fine.' }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })}\n`); return; }
  if (!j.stream) return json({ choices: [{ message: { role: 'assistant', content: 'Fine.' }, finish_reason: 'stop' }] }); r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`);
  if (next && j.tools?.length) { const [name, args] = next; next = null; ev({ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: `c${++calls}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] }); ev({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }); r.end('data: [DONE]\n\n'); return; }
  const at = j.messages.findIndex((m) => m.role === 'tool' && m.tool_call_id === `c${calls}`); if (at >= 0) answer ||= j.messages.slice(at).map(text).join('\n');
  ev({ choices: [{ index: 0, delta: { content: 'Fine.' } }] }); ev({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }); r.end('data: [DONE]\n\n');
});
const net = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); const json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (u.pathname === '/dns-query') return json({ Answer: [{ type: 1, data: '93.184.216.34' }] }); if (u.pathname === '/v1/images/') return json({ results: [1, 2, 3, 4].map((n) => ({ title: `Risotto in a bowl ${n}`, url: `https://pictures.example/rice${n}.png`, foreign_landing_url: `https://pictures.example/page${n}`, width: 640, height: 480, creator: 'Ada', license: 'by', license_version: '4.0' })) });
  const n = /^\/rice(\d)\.png$/.exec(u.pathname)?.[1]; if (n) { r.writeHead(200, { 'content-type': 'image/png' }); r.end(encodePng({ width: 640, height: 480, data: Uint8Array.from({ length: 640 * 480 * 4 }, (_, i) => [40 * n, 90, 60, 255][i % 4]), channels: 4 })); return; }
  r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Rice</title><p>Rice needs water.</p>');
});
const listen = (s) => new Promise((ok) => { s.listen(0, '127.0.0.1', () => { closers.push(() => { s.closeAllConnections(); s.close(); }); ok(s.address().port); }); });
const TOOLS = "const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(30); } throw new Error('waited too long for ' + f + ' ' + $('#messages')?.innerText.slice(-300)); }; const say = async (text) => { const i = $('#input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await pause(60); $('#send-btn').click(); await until(() => $$('.msg.assistant').length && !$('#send-btn').classList.contains('stop')); await pause(60); };";
let phoneP = null;
const phone = () => (phoneP ||= (async () => {
  const [mp, np] = [await listen(model), await listen(net)]; const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', onboarded: true, localEngineScan: false, updateCheck: false, modelsCatalogSync: false, ghostSuggest: false, autoTitle: false, autoMemory: false, ollamaUrl: `http://127.0.0.1:${mp}/p/ollama`, pcLink: { url: `http://127.0.0.1:${mp}`, name: 'MY-PC', id: 'x', token: 'T'.repeat(43) }, apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${mp}/v1` }, extraModels: { openai: ['gpt-4o', 'blind-1'] }, automations: [{ id: 'bell', remind: true, name: 'call mom', prompt: '', every: 'once', time: '09:00', cron: '', at: new Date(now - 3600e3).toISOString(), enabled: true, created: now - 7200e3, lastRun: now - 7200e3 }, { id: 'hourly', name: 'Look at the news', prompt: 'What is new?', every: '60', time: '09:00', cron: '', at: '', enabled: true, created: now - 9e6, lastRun: now - 9e6 }], lastModel: { provider: 'openai', name: 'gpt-4o' } }));
  fs.writeFileSync(path.join(data, 'sessions', 'earlier12345.json'), JSON.stringify({ id: 'earlier12345', title: 'Rice', created: now, updated: now, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'I cook risotto with Arborio rice', ts: now }, { id: 'a', role: 'assistant', content: 'Good choice.', ts: now }] }));
  const app = await serve({ home, env: { COMEDY_SEARCH_SOURCES: 'off' }, web: (u) => (/^(?:127\.|localhost)/.test(u.hostname) ? null : `http://127.0.0.1:${np}${u.pathname}${u.search}`) }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` }); await engine.op('p', 'resize', { width: 412, height: 893 }); const js = async (code) => (await askPage(engine, 'p', `(async () => { ${TOOLS} ${code} })()`, { ms: 90000 })).value; await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); return 1;");
  const use = (name) => js(`$('#model-btn').click(); const row = await until(() => $$('#model-menu .m-item[data-key]').find((x) => x.innerText.toLowerCase().includes(${JSON.stringify(name)}) || x.dataset.key.includes(${JSON.stringify(name)}))); row.click(); await pause(200); return 1;`);
  return { js, home, use };
})());

test('what is packed for the way to Android and back is unpacked at any size', async () => {
  const { fromBase64, toBase64 } = await import('../../android/web/node/buffer.js'); const big = new Uint8Array(9e6).map((_, i) => (i * 31) & 255); const back = fromBase64(toBase64(big)); assert.equal(back.length, big.length); assert.deepEqual([back[1], back[8999999]], [big[1], big[8999999]]);
  for (const [s, is] of [['aGk=', 'hi'], ['aGk', 'hi'], ['aGkx', 'hi1'], ['aGkxa', 'hi1'], ['a-_b', Buffer.from('a+/b', 'base64').toString('latin1')], ['', '']]) assert.equal(Buffer.from(fromBase64(s)).toString('latin1'), is, s);
});

test('what the AI is told on a phone, with a provider’s model and with one of the PC: only what is there', { timeout: 240000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; } const p = await phone(); const seen = new Map(); const wrong = new Set();
  for (const name of ['pc-model', 'gpt-4o']) {
    await p.use(name); for (const ask of ['Hello there', 'What can you do?', 'Show me what a capybara looks like', 'Make a Word document about rice', 'Make a presentation about rice', 'Make a table in Excel with prices', 'Draw a red balloon', 'Make a coin sound', 'Remember that I like tea', 'What did we talk about last week?', 'Write a small game in HTML', 'Open Notepad and take a screenshot', 'Make yourself a tool that counts words', 'How do I use the models of my PC in this app?', 'Remind me at 5 pm to call mom']) {
      sent.length = 0; await p.js(`$('#new-chat-top').click(); await pause(100); await say(${JSON.stringify(ask)}); return 1;`); const j = sent.find((x) => x.tools?.length) || sent[0]; assert.ok(j, `${name}: ${ask}`); assert.equal(!!j.pc, name === 'pc-model');
      if (/^Remind me/.test(ask)) assert.match(JSON.stringify(j.messages.at(-1)), /From Comedy Chat, .*you have no tool here that does this/, name); const offered = new Set((j.tools || []).map((x) => x.function.name)); const system = j.messages.filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'); for (const x of j.tools || []) seen.set(x.function.name, x.function);
      for (const [where, text] of [['system', system], ...(j.tools || []).map((x) => [x.function.name, `${x.function.description}\n${JSON.stringify(x.function.parameters)}`])]) {
        for (const line of text.split('\n')) { const hit = LEFT.exec(line); if (hit) wrong.add(`${where}: …${line.slice(Math.max(0, hit.index - 50), hit.index + 50)}…`); }
        for (const [n] of text.matchAll(/\b[a-z]+(?:_[a-z0-9]+)+\b/g)) if (KNOWN.has(n) && !offered.has(n) && !LATER.includes(n)) wrong.add(`${where} names ${n}, which isn’t there`);
      }
    }
  }
  assert.deepEqual([...wrong], []); assert.ok(LATER.every((n) => seen.has(n)), [...seen.keys()].join());
  // The phone's words really took the place of the PC's (a changed text of a tool shows up here)
  for (const [n, says] of Object.entries(PHONE_SAYS)) { const f = seen.get(n); assert.ok(f, n); for (const [was, is] of says.say || []) { assert.ok(!f.description.includes(was), `${n}: ${was}`); if (is) assert.ok(f.description.includes(is), `${n}: ${is}`); } for (const k of says.not || []) assert.ok(!(k in f.parameters.properties), `${n}: ${k}`); }
});

test('every tool a phone offers works there, and says nothing of a PC', { timeout: 240000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; } const p = await phone(); await p.use('gpt-4o'); const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle id="ball" cx="50" cy="50" r="40" fill="#ed2553"/></svg>'; const ball = '/phone/files/Images/ball.png';
  const list = [['web_search', { query: 'risotto in a bowl', type: 'images' }, /\[1\] Risotto in a bowl[\s\S]*Only you see them/], ['web_search', { query: 'rice zzz' }, /^No results for "rice zzz"/], ['web_fetch', { url: 'https://rice.example/' }, /Rice needs water/], ['find_images', { query: 'risotto in a bowl', count: 2 }, /web:risotto/], ['search_chats', { query: 'risotto' }, /Arborio/], ['read_chat', { chat: 'earlier12345' }, /Arborio/], ['read_chat_notes', {}, /notes/], ['remember', { text: 'Cooks with metric units' }, /Memory added/],
    ['roll_dice', { dice: '2d6' }, /Total/], ['flip_coin', {}, /Heads|Tails/], ['calculate', { expression: '17 * 23' }, /391/], ['create_image', { svg, name: 'ball' }, /Saved \/phone\/files\/Images\/ball\.png[\s\S]*1024 × 1024 px/], ['create_image', { source: ball, changes: [{ part: 'ball', set: { fill: '#00cc33' } }] }, /^Changed/], ['create_image', { html: '<div class="c"><h1>Rice</h1></div>', css: '.c{background:#fff;color:#c00;height:100vh;font:90px sans-serif}', name: 'card' }, /^Saved/], ['detect_palette', { image: ball }, /#00cc33|#0[01]c[bcd]3[234]/i],
    ['create_sound', { preset: 'coin' }, /coin\.wav/], ['create_sound', { say: 'Hello there', lang: 'en' }, /the phone's own voice/], ['create_sound', { list_presets: 'voices' }, /Voices on this phone/], ['create_document', { document: { title: 'Doc', content: '# Rice' } }, /Word document saved/], ['create_presentation', { deck: { title: 'P', slides: [{ layout: 'title', title: 'Rice' }] } }, /Presentation saved/], ['create_spreadsheet', { workbook: { title: 'S', sheets: [{ name: 'A', columns: [{ name: 'n' }], rows: [[1]] }] } }, /Excel workbook saved/], ['app_help', { question: 'How do I use the models of my PC?' }, /From the guide of Comedy Chat/]];
  const bad = []; for (const [name, args, right] of list) {
    next = [name, args]; answer = null; const screen = await p.js(`$('#new-chat-top').click(); await pause(100); await say('Please do it: a Word document, a picture, a sound'); return $('#messages').innerText;`); const own = String(answer).split('\n[')[0];
    if (!right.test(String(answer))) bad.push(`${name} ${JSON.stringify(args).slice(0, 60)}: ${String(answer).slice(0, 260)}`); const left = LEFT.exec(`${answer}\n${screen}`); if (left) bad.push(`${name} says “${left[0]}”`); if (/^(?:create|detect|remember)/.test(name) && /Comedy Harness/.test(own)) bad.push(`${name} says “Comedy Harness”`);
  }
  assert.deepEqual(bad, []); const has = new Set(list.map(([n]) => n)); const offered = await p.js("$('#sidebar').classList.add('open'); await until(() => $('#open-tools-nav .nav-n').textContent); $('#open-tools-nav').click(); await until(() => $('#modal').dataset.page === 'tools' && $('#tv-list')?.children.length); await pause(300); const names = $$('#tv-list code').map((x) => x.textContent); for (let i = 0; i < 6 && window.__comedyBack(); i++) await pause(120); $('#sidebar').classList.remove('open'); return names;");
  assert.deepEqual(offered.filter((n) => !has.has(n) && !['start_chess', 'make_tool', 'pick_color', 'look_at_image', 'view_chat_image', 'listen_to_sound', 'inspect_frame', 'scrub_clip', 'diff_frames'].includes(n)), [], 'a new tool on the phone is tried here, too'); // (chess: comedy-chat-no-pc-things; a tool it makes: comedy-chat-own-tools; the others with a picture, a sound and a video, below)
  // What a PC reminds of and runs by itself came along with Import All. It stays as it was, for the next Export All: a phone doesn't ring for it, and runs nothing.
  await p.js("for (const end = Date.now() + Math.max(0, 9000 - performance.now()); Date.now() < end;) await pause(200); return 1;"); const [bell, hourly] = JSON.parse(fs.readFileSync(path.join(p.home, 'data', 'settings.json'), 'utf8')).automations; assert.deepEqual([bell.enabled, bell.lastResult, hourly.enabled, hourly.lastResult], [true, undefined, true, undefined]);
});

test('a picture you attach, small or as big as a phone’s photo: its colours, a close look, and a report for a model that can’t see', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; } const p = await phone(); assert.ok(NOISE.length > 2e6, `${NOISE.length} bytes`);
  const attach = (b64, name, type, field = 'photo-input') => `$('#new-chat-top').click(); await pause(120); { const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bytes], '${name}', { type: '${type}' })); $('#${field}').files = dt.files; $('#${field}').dispatchEvent(new Event('change', { bubbles: true })); await until(() => $('.attach-chip') && !/…\\)/.test($('.attach-chip').innerText)); await pause(150); }`; /* (while it says “(reading…)”, nothing is sent) */
  const jpg = fs.readFileSync(path.join(HERE, 'fixtures', 'pictures', 'half.jpg')).toString('base64'); const bad = [];
  for (const [b64, name, type] of [[RICE.toString('base64'), 'rice.png', 'image/png'], [jpg, 'half.jpg', 'image/jpeg'], [NOISE.toString('base64'), 'photo.png', 'image/png']]) for (const [tool, right] of [['pick_color', /#[0-9a-f]{6}/i], ['look_at_image', /\d+ × \d+ px/], ['detect_palette', /#[0-9a-f]{6}/i]]) {
    await p.use('gpt-4o'); next = [tool, { image: name }]; answer = null; await p.js(`${attach(b64, name, type)} await say('Which exact colours are in this picture? Measure it with ${tool}'); return 1;`); if (!right.test(String(answer)) || /could not be opened|couldn’t be opened/.test(String(answer)) || LEFT.test(String(answer))) bad.push(`${name}, ${tool}: ${String(answer).slice(0, 240)}`);
  }
  await p.use('blind-1'); sent.length = 0; await p.js(`${attach(jpg, 'half.jpg', 'image/jpeg')} (await until(() => $('.attach-chip [data-vision]'))).click(); await until(() => $('.attach-chip [data-vision-off]')); await say('What is in this picture?'); return 1;`); const all = JSON.stringify(sent.at(-1)?.messages || []); if (!/half\.jpg/.test(all) || !/\d+ × \d+ px/.test(all) || LEFT.test(all)) bad.push(`the report: ${all.slice(-900)}`);
  // A sound, and a video drawn and recorded in the page itself
  await p.use('gpt-4o'); const n = 11025; const wav = Buffer.alloc(44 + n * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(22050, 24); wav.writeUInt32LE(44100, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40); for (let k = 0; k < n; k++) wav.writeInt16LE(Math.round(9000 * Math.sin((k * 2 * Math.PI * 440) / 22050)), 44 + k * 2);
  next = ['listen_to_sound', { sound: 'beep.wav' }]; answer = null; await p.js(`${attach(wav.toString('base64'), 'beep.wav', 'audio/wav', 'file-input')} await say('What does this sound like?'); return 1;`); if (!/44\d Hz|A4/.test(String(answer)) || LEFT.test(String(answer))) bad.push(`listen_to_sound: ${String(answer).slice(0, 300)}`);
  const film = await p.js("const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = c.getContext('2d'); const rec = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm' }); const parts = []; rec.ondataavailable = (e) => parts.push(e.data); rec.start(); for (let k = 0; k < 30; k++) { g.fillStyle = k < 15 ? '#cc2244' : '#22cc44'; g.fillRect(0, 0, 160, 120); g.fillStyle = '#fff'; g.fillRect(k * 4, 40, 20, 20); await pause(50); } await new Promise((ok) => { rec.onstop = ok; rec.stop(); }); const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let t = ''; for (let k = 0; k < u.length; k += 8192) t += String.fromCharCode(...u.subarray(k, k + 8192)); return btoa(t);");
  for (const [tool, args] of [['inspect_frame', { time: 0.3 }], ['scrub_clip', { from_time: 0.2, to_time: 0.8 }], ['diff_frames', { from_time: 0.2, to_time: 1.2 }]]) { next = [tool, args]; answer = null; await p.js(`${attach(film, 'ball.webm', 'video/webm', 'file-input')} await say('What happens in this video?'); return 1;`); if (answer === null || /not found|Error|couldn.t/i.test(String(answer).slice(0, 200)) || LEFT.test(String(answer))) bad.push(`${tool}: ${String(answer).slice(0, 300)}`); }
  assert.deepEqual(bad, []);
});
