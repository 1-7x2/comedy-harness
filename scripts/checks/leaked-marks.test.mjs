// What models and their servers leak: the marks of their chat formats, thoughts in marks of their own, letters spelled the way
// their vocabulary does, and the source marks of cloud apps (public/leaks.js). None of it may show, be copied, name a chat or
// reach an IDE, in Comedy Harness, in Comedy Chat and in the terminal. After the user asked "are you sure every leaked stuff is
// fixed" on 2026-12-27: it wasn't, 29 of these 36 still came through. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { cleanAnswer, cleanLeaks, leakStream, restOf, splitThink } from '../../public/leaks.js';
import { brainFix } from '../../public/plugins/bigbrain.js';
import { cleanEcho } from '../../public/steer.js';
import { tidyAnswer } from '../../public/turnloop.js';
import { finishPictures } from '../../public/webpics.js';
import { askPage, sizePage } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const NAMES = ['web_search']; const B = '<0xF0><0x9F><0x94><0x80>';
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-leaks-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch { /* a moment longer */ } });

// Who leaks it, what comes in, what is to be read
const LEAKS = [
  ['bytes (Llama, Gemma, Mistral)', '<0xF0><0x9F><0x94><0x80> 3. Shuffle', '🔀 3. Shuffle'],
  ['ChatML, end', 'Rice is ready.<|im_end|>', 'Rice is ready.'],
  ['ChatML, a header', '<|im_start|>assistant\nRice is ready.', 'Rice is ready.'],
  ['ChatML, on into the next turn', 'Rice is ready.<|im_end|>\n<|im_start|>assistant\nAnd salt.', 'Rice is ready.\nAnd salt.'],
  ['Llama 3, a header', '<|start_header_id|>assistant<|end_header_id|>\n\nRice is ready.<|eot_id|>', 'Rice is ready.'],
  ['Llama 2', '<s>[INST] <<SYS>>Be kind<</SYS>> [/INST] Rice is ready.</s>', 'Be kind  Rice is ready.'],
  ['Gemma 3', '<start_of_turn>model\nRice is ready.<end_of_turn>', 'Rice is ready.'],
  ['Gemma 4, turns', '<|turn>model\nRice is ready.<turn|>', 'Rice is ready.'],
  ['Gemma 4, thinking', '<|channel>thought\nI think of rice.<channel|>Rice is ready.', 'Rice is ready.'],
  ['Gemma 4, an empty thought', '<|channel>thought\n<channel|>Rice is ready.', 'Rice is ready.'],
  ['Gemma 4, quotes', 'It is <|"|>done<|"|>.', 'It is "done".'],
  ['gpt-oss, channels', '<|channel|>analysis<|message|>I think of rice.<|end|><|start|>assistant<|channel|>final<|message|>Rice is ready.<|return|>', 'Rice is ready.'],
  ['gpt-oss, the last channel only', '<|start|>assistant<|channel|>final<|message|>Rice is ready.', 'Rice is ready.'],
  ['Cohere, in capitals', '<|START_RESPONSE|>Rice is ready.<|END_RESPONSE|><|END_OF_TURN_TOKEN|>', 'Rice is ready.'],
  ['Cohere, thinking', '<|START_THINKING|>I think of rice.<|END_THINKING|>Rice is ready.', 'Rice is ready.'],
  ['Granite', '<|start_of_role|>assistant<|end_of_role|>Rice is ready.<|end_of_text|>', 'Rice is ready.'],
  ['DeepSeek', '<｜Assistant｜>Rice is ready.<｜end▁of▁sentence｜>', 'Rice is ready.'],
  ['Mistral, thinking', '[THINK]I think of rice.[/THINK]Rice is ready.', 'Rice is ready.'],
  ['Kimi, thinking', '◁think▷I think of rice.◁/think▷Rice is ready.', 'Rice is ready.'],
  ['Seed, thinking', '<seed:think>I think of rice.</seed:think>Rice is ready.', 'Rice is ready.'],
  ['think tags', '<think>I think of rice.</think>\nRice is ready.', 'Rice is ready.'],
  ['think tags, twice', '<think>One.</think>Rice is ready.<think>Two.</think>', 'Rice is ready.'],
  ['think, only its end', 'I think of rice.</think>Rice is ready.', 'Rice is ready.'],
  ['GLM, a box', 'The answer is <|begin_of_box|>42<|end_of_box|>.', 'The answer is 42.'],
  ['Nemotron', 'Rice is ready.<SPECIAL_12>', 'Rice is ready.'],
  ['Gemma, unused', 'Rice<unused62> is ready.', 'Rice is ready.'],
  ['BERT marks', 'Rice is ready.[PAD][PAD]', 'Rice is ready.'],
  ['words with SentencePiece spaces', '▁Rice▁is▁ready.', 'Rice is ready.'],
  ['words with GPT spaces', 'RiceĠisĠready.ĊĊNextĠline', 'Rice is ready.\n\nNext line'],
  ['GPT letters', 'It’s ðŁĺĬ, itâĢĻs rice.', 'It’s 😊, it’s rice.'],
  ['OpenAI, a source', 'Rice is ready【4†source】.', 'Rice is ready.'],
  ['OpenAI, private marks', 'Rice is ready \uE200cite\uE202turn0search1\uE201.', 'Rice is ready.'],
  ['OpenAI, contentReference', 'Rice is ready :contentReference[oaicite:0]{index=0}.', 'Rice is ready.'],
  ['Gemini, a source', '[cite_start]Rice is ready.[cite: 1, 2]', 'Rice is ready.'],
  ['a made-up tool tag', 'Look:\n<web_search_result>\nrice.png\n</web_search_result>\nDone.', 'Look:\n\nDone.'],
  ['a namespace tag', 'Done.</minimax:tool_call>', 'Done.'],
];
// What has to stay as it is
const KEEP = ['Use `<|im_end|>` to end a turn.', '```\n<|im_start|>assistant\n<0x0A>\n[PAD]\n```', 'a < b and c | d > e', 'Wrap it in <b>bold</b> or <s>struck</s>.', 'See [1] and [INST-2].', 'The chart ▁▂▃▅▇ goes up.', 'Ġ is a Maltese letter: Ġgantija, and Ċ as in ċavetta.', 'x = [cite] y', 'An assistant helps.', 'The model\nworks.', '【重要】请看这里', 'if (a <| b) and f |> g', '| a | b |\n|---|---|\n| <x | y> |'];

const tidy = (s, o) => cleanLeaks(splitThink(s).text, NAMES, o).trim();
test('every known leak goes, and what only looks like one stays', () => {
  for (const [who, src, want] of LEAKS) { assert.equal(tidy(src), want, who); assert.equal(cleanAnswer(src, NAMES).trim(), want, `${who}, asked on the side`); }
  for (const t of KEEP) assert.equal(cleanLeaks(t, NAMES), t); for (const t of KEEP) assert.equal(splitThink(t).text, t);
  assert.equal(cleanLeaks('A.\n```\na\n\n\n\nb  \n```\nB.<|im_end|>'), 'A.\n```\na\n\n\n\nb  \n```\nB.', 'code keeps its empty lines');
  for (const t of ['Çıkış kapısı', 'Église', 'Łódź, żółć, Ġużeppi', 'château, voilà, pâté', 'Þórður']) assert.equal(cleanLeaks(t), t, 'words of real languages'); assert.equal(cleanLeaks('Itâ€™s ready ðŸ˜Š.'), 'It’s ready 😊.');
  assert.deepEqual(splitThink('<think>One.</think>Rice is ready.<think>Two.</think>'), { think: 'One.\n\nTwo.', text: 'Rice is ready.', open: false }); assert.equal(splitThink('The tags <think> and </think> hold a thought.').text, 'The tags <think> and </think> hold a thought.');
  assert.equal(splitThink('<|channel>thought\nI think of rice.<channel|>Rice is ready.').think, 'I think of rice.');
});

test('while it is written, no half of a mark shows; words handed on as they come lose nothing', () => {
  for (const [who, src, want] of LEAKS) {
    if (/only its end/.test(who)) continue; // (that it was a thought shows only when it is over)
    const flat = (s) => s.replace(/\s+/g, ' ').trim(); for (let i = 1; i < src.length; i++) { const now = flat(tidy(src.slice(0, i), { hold: true })); assert.ok(flat(want).startsWith(now), `${who}: “${now}” at ${JSON.stringify(src.slice(0, i))}`); }
    for (const size of [1, 4, 9]) { let out = ''; const s = leakStream((x) => { out += x; }, NAMES); for (let i = 0; i < src.length; i += size) s.push(src.slice(i, i + size)); s.end(); assert.equal(flat(out), flat(want), `${who}, in pieces of ${size}`); }
  }
  for (const t of [...KEEP, 'Line one  \nline two, café: 5 [1]. See [Rice](https://x.y) and x < y.']) for (const size of [1, 5]) { let out = ''; const s = leakStream((x) => { out += x; }, NAMES); for (let i = 0; i < t.length; i += size) s.push(t.slice(i, i + size)); s.end(); assert.equal(out, t); }
  assert.equal(restOf('Rice is ready ', 'Rice is ready.'), '.'); assert.equal(restOf('A  \nB', 'A\nB, C'), ', C'); assert.equal(restOf('Rice', 'Bread'), null);
});

test('a turn puts it all together: thoughts apart, an empty one too, a stopped answer, and code as it was', () => {
  const r = { role: 'assistant', reasoning: `Hm ${B}<|im_end|>`, content: '<|channel>thought\nI taste it.<channel|>Rice.<turn|>', toolCalls: [] }; tidyAnswer(r); assert.deepEqual([r.reasoning, r.content], ['Hm 🔀\n\nI taste it.', 'Rice.']);
  const empty = { content: '<|channel>thought\n<channel|>Rice.' }; tidyAnswer(empty); assert.equal(empty.content, 'Rice.'); assert.match(fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8'), /current\.stopped = true; tidyAnswer\(current\);/, 'stopped half way: what is there is cleaned');
  const code = 'Here:\n\n```py\ndef a():\n    pass\n\n\ndef b():\n    pass\n```\n\nDone.'; const whole = { content: code }; tidyAnswer(whole); assert.equal(whole.content, code, 'two empty lines between functions stay two'); assert.equal(cleanEcho(code), code); assert.equal(brainFix('Two functions, please', code), code); assert.equal(finishPictures(code, []), code);
});

// ---- a pretend model that leaks everywhere: in its thoughts, its answer, the chat's name and an answer on the side
const THOUGHT = `${B} I weigh it.<|im_end|>`; const ANSWER = `<|channel>thought\nI taste it.<channel|><|im_start|>assistant\n## ${B} 1. Rice\n\nIt is ready【4†source】 [cite: 1, 2], say the <|"|>cooks<|"|>.<unused62> ItâĢĻs \`<|im_end|>\` in code.\n\n\`\`\`text\n<|im_end|>\n\n\n[PAD]\n\`\`\`\n\nTHE END<|im_end|><|endoftext|>`;
const CARD = 'Here:\n\n![a frog](https://pictures.invalid/a-green-frog.png)\n\n```ui\n[{"type":"text","text":"Rice for two"},{"type":"slider","id":"n","label":"People","min":1,"max":9,"value":2}]\n```\n\nCARD DONE';
const LEFT = /<\||\|>|0x[0-9A-F]|†|\bcite|unused|assistant|thought\b|â|<\/?s>|\bPAD\b/; // (outside of code)
async function startModel() {
  const s = http.createServer(async (q, r) => {
    let sent = ''; for await (const c of q) sent += c; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"stand-in"}]}'); return; }
    const side = /side question/.test(sent); const name = /short chat titles/.test(sent); const text = name ? `<think>Hm.</think>${B} Rice for Two<|im_end|>` : side ? `<|start_header_id|>assistant<|end_header_id|>\n\nOn the side ${B}【1†source】.<|eot_id|>` : /Show a card/.test(sent) ? CARD : ANSWER;
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const say = (delta, more = {}) => r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, ...more }] })}\n\n`); if (!side && !name) for (const p of THOUGHT.match(/[\s\S]{1,7}/g)) say({ reasoning_content: p });
    const parts = text.match(/[\s\S]{1,5}/gu); const next = () => { if (r.destroyed) return; if (parts.length) { say({ content: parts.shift() }); setTimeout(next, 8); } else { say({}, { finish_reason: 'stop' }); r.end('data: [DONE]\n\n'); } }; next();
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}/v1`;
}
const settingsFor = (url) => ({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: url }, extraModels: { openai: ['stand-in'] }, defaultModel: { provider: 'openai', name: 'stand-in' }, updateCheck: false, ghostSuggest: false, autoTitle: true, projectsSeeded: true, onboarded: true, loadingScreen: false, obsidianVault: '' });
const ENV = (home) => ({ ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: path.join(home, 'data'), COMEDY_OUTPUT_DIR: path.join(home, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(home, 'obs'), COMEDY_PLAIN_KEYS: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' });
async function startPc(home) {
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...ENV(home), COMEDY_PORT: String(port) } }); closers.push(() => new Promise((r) => { p.once('exit', r); p.kill(); setTimeout(r, 5000); }));
  for (const end = Date.now() + 60000; Date.now() < end;) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return port; } catch { /* starting */ } await new Promise((r) => { setTimeout(r, 100); }); } throw new Error('the server didn’t start');
}

// Once with animations and once without: a system set to "no animations" gets the words as they come, without the typewriter, and that way
// half a mark flashed up. (GitHub's Windows and Mac machines are set so, which is how it was found.)
for (const [where, size] of [['Comedy Harness', { width: 1280, height: 800 }], ['Comedy Chat', { width: 412, height: 915 }]]) for (const still of [false, true]) test(`${where}${still ? ', animations off' : ''}: nothing leaks into an answer, its thoughts, the chat’s name, /btw, Copy or an old chat`, { timeout: 400000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const home = path.join(tmp, where.replace(' ', '-') + (still ? '-still' : '')); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now(); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settingsFor(await startModel())));
  // a chat saved before any of this was known, with every leak as an answer, and one in its name
  fs.writeFileSync(path.join(data, 'sessions', 'oldchat12.json'), JSON.stringify({ id: 'oldchat12', title: `Old ${B} chat`, created: now - 9e7, updated: now - 9e7, mode: 'chat', messages: LEAKS.flatMap(([who, src], i) => [{ id: `q${i}`, role: 'user', content: who, ts: now - 9e7 }, { id: `a${i}`, role: 'assistant', content: src, ts: now - 9e7, model: { provider: 'openai', name: 'stand-in' } }]) }));
  let port; if (where === 'Comedy Chat') { const app = await serve({ home }); closers.push(() => app.close()); port = app.port; } else port = await startPc(home);
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, `profile-${size.width}-${still}`), launchTimeoutMs: 40000, spawnImpl: (exe, args, o) => spawn(exe, [`--force-prefers-${still ? '' : 'no-'}reduced-motion`, ...args], o) }); closers.push(() => engine.destroy()); await engine.op('s', 'open', { url: `http://127.0.0.1:${port}/` }); await sizePage(engine, 's', size);
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 85000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(30); } throw new Error('waited too long for ' + f); };
    const words = (e) => { const c = e.cloneNode(true); for (const x of c.querySelectorAll('pre, code, .code-wrap, .meta')) x.remove(); return c.textContent; }; const say = async (v) => { const i = $('#input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await pause(80); $('#send-btn').click(); }; const LEFT = ${LEFT}; ${code} })()`, { ms: 100000 })).value;
  await js("await until(() => $('#open-settings')?.onclick && !$('#boot') && /stand-in/.test($('#model-label').textContent)); window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); if (matchMedia('(prefers-reduced-motion: reduce)').matches !== " + still + ") throw new Error('the browser does not take the setting for animations'); window.copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { copied.push(x); }, write: async (l) => { for (const i of l) copied.push(await (await i.getType('text/plain')).text()); } } }); return 1;");
  // Written live: looked at after every change, so also what would only flash up
  const live = JSON.parse(await js("window.flashes = new Set(); new MutationObserver(() => { for (const m of $$('.msg.assistant')) { const w = words(m); const x = LEFT.exec(w); if (x) flashes.add(w.slice(Math.max(0, x.index - 20), x.index + 30)); } }).observe($('#messages'), { childList: true, subtree: true, characterData: true }); await say('Is it ready?'); await until(() => /THE END/.test($('#messages').innerText) && !/^Stop/.test($('#send-btn').title)); await pause(300); const m = $$('.msg.assistant').at(-1); return JSON.stringify({ flashes: [...flashes], text: words($('.md.body', m) || m).replace(/\\s+/g, ' ').trim(), code: $('pre', m).textContent });"));
  assert.deepEqual(live.flashes, [], 'not even for a moment'); assert.match(live.text, /🔀 1\. Rice ?It is ready, say the "cooks"\. It’s {1,2}in code\. ?THE END/); assert.match(live.code, /<\|im_end\|>\n\n\n\[PAD\]/, 'code is about them: it stays');
  assert.equal(await js("$$('.msg.assistant .meta [data-act=copy], .msg.assistant [data-act=copy]').at(-1).click(); await until(() => copied.length); return copied[0].replace(/`[^`]*`/g, '').match(LEFT)?.[0] || copied[0].includes('🔀 1. Rice');"), true, 'Copy');
  assert.equal(await js("return until(() => /Rice for Two/.test($('#chat-title').textContent) && $('#chat-title').textContent.trim());"), 'Rice for Two', 'the chat’s name');
  // A picture still being named and a card still being written: never their raw text
  const card = JSON.parse(await js("window.raw = new Set(); new MutationObserver(() => { const x = /!\\[|\"(?:type|min|id)\"/.exec($$('.msg.assistant').at(-1).textContent); if (x) raw.add($$('.msg.assistant').at(-1).textContent.slice(Math.max(0, x.index - 10), x.index + 30)); }).observe($('#messages'), { childList: true, subtree: true, characterData: true }); await say('Show a card'); await until(() => /CARD DONE/.test($('#messages').innerText) && !/^Stop/.test($('#send-btn').title)); await until(() => $('.gu[data-gu]')); return JSON.stringify({ raw: [...raw], card: $('.gu[data-gu]').textContent });"));
  assert.deepEqual(card.raw, [], 'half a card or picture'); assert.match(card.card, /Rice for two/);
  assert.equal(await js("await say('/btw Who cooks?'); return until(() => /On the side/.test($('#btw-answer')?.textContent) && $('#btw-answer').textContent.trim());"), 'On the side 🔀.', '/btw'); await js("$('#modal [data-x=close]').click(); await pause(200); return 1;");
  // The old chat: its name in the list, every answer, and what Copy gives
  const old = JSON.parse(await js("const row = $('.session-item[data-id=oldchat12]'); const name = $('.s-title', row).textContent; row.click(); await until(() => $$('.msg.assistant').length === " + LEAKS.length + "); await pause(400); copied.length = 0; const seen = $$('.msg.assistant').map((m) => ($('.md.body', m) || m).textContent.replace(/\\s+/g, ' ').trim()); for (const b of $$('.msg.assistant [data-act=copy]')) { b.click(); await pause(15); } return JSON.stringify({ name, title: $('#chat-title').textContent, seen, copied: copied.map((x) => x.replace(/\\s+/g, ' ').trim()) });"));
  assert.match(old.name, /^Old 🔀 chat/); assert.equal(old.title, 'Old 🔀 chat'); const want = LEAKS.map(([, , w]) => w.replace(/\s+/g, ' ')); assert.deepEqual(old.copied, want, 'copied'); for (const [i, w] of want.entries()) assert.equal(old.seen[i].replace(/\s/g, ''), w.replace(/\s/g, ''), LEAKS[i][0]); // (a new line is a <br>: no space in the text)
});

test('the terminal: a finished answer, and what an IDE or a script gets word by word', { timeout: 200000 }, async () => {
  const home = path.join(tmp, 'cli'); const ws = path.join(home, 'ws'); fs.mkdirSync(path.join(home, 'data'), { recursive: true }); fs.mkdirSync(ws, { recursive: true }); fs.writeFileSync(path.join(home, 'data', 'settings.json'), JSON.stringify(settingsFor(await startModel())));
  const run = (...args) => new Promise((ok) => { const p = spawn(process.execPath, ['cli.js', 'run', 'Is it ready?', '--model', 'openai:stand-in', '--max-turns', '1', '--no-save', '-C', ws, ...args], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: ENV(home) }); let out = ''; let err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); const late = setTimeout(() => p.kill(), 90000); p.on('exit', () => { clearTimeout(late); ok({ out, err }); }); });
  const bare = (s) => s.replace(/```[\s\S]*?```|`[^`]*`/g, '').replace(/\s+/g, ' ').trim(); const want = /^## 🔀 1\. Rice It is ready, say the "cooks"\. It’s in code\. THE END$/;
  const [plain, ide] = await Promise.all([run('--output-format', 'json'), run('--output-format', 'stream-json', '--include-partial-messages')]);
  assert.match(bare(JSON.parse(plain.out.trim().split('\n').at(-1)).result || ''), want, plain.err.slice(-400));
  const lines = ide.out.trim().split('\n').map((l) => JSON.parse(l)); const of = (type) => lines.filter((l) => l.type === 'stream_event' && l.event.type === type).map((l) => l.event.text); assert.ok(of('text_delta').length > 5, 'word by word'); assert.match(bare(of('text_delta').join('')), want); assert.match(of('text_delta').join(''), /<\|im_end\|>\n\n\n\[PAD\]/); assert.equal(of('thinking_delta').join('').trim(), '🔀 I weigh it.');
});
