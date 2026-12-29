// The pictures of the guide (docs/guide/<language>/*.webp): the real app, photographed in every language.
//   node scripts/guide/shots.mjs              every language (about 2 minutes)
//   node scripts/guide/shots.mjs en,de menu   some languages, some pictures
// It starts the app on throwaway data with made-up chats and a pretend model, and a hidden Edge or Chrome. Nothing of yours is
// in a picture, and nothing is downloaded. Afterwards: node scripts/guide/build.mjs (the pages need the pictures' sizes).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, ONE_PROCESS } from '../../lib/shot.js';
import { LANGS } from '../../public/i18n.js';
import { textsOf } from './texts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [wantLangs = '', wantShots = ''] = process.argv.slice(2);
const codes = LANGS.map((l) => l.code).filter((c) => !wantLangs || wantLangs === 'all' || wantLangs.split(',').includes(c)); const only = wantShots ? wantShots.split(',') : null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-guide-')); const SIZE = { width: 1280, height: 800 }; const SCALE = 1.5; const QUALITY = 84;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// ---- a pretend Ollama with a few models; asked to write something to a file, it wants to, once (for the card that asks)
const MODELS = [['gemma4:e4b', 6.1e9, '8B', ['completion', 'tools', 'vision', 'thinking']], ['qwen3:8b', 5.2e9, '8B', ['completion', 'tools', 'thinking']], ['llama3.2:3b', 2e9, '3.2B', ['completion', 'tools']]].map(([name, size, params, capabilities]) => ({ name, model: name, size, digest: name, modified_at: '2026-12-01T10:00:00Z', details: { family: name.split(/[\d:.]/)[0], parameter_size: params }, capabilities }));
const pretend = http.createServer(async (req, res) => {
  const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; let raw = ''; for await (const c of req) raw += c; const body = raw ? JSON.parse(raw) : {}; const m = MODELS.find((x) => x.name === (body.model || body.name)) || MODELS[0];
  if (req.url === '/api/version') return json({ version: '0.99.0' }); if (req.url === '/api/tags') return json({ models: MODELS }); if (req.url === '/api/ps') return json({ models: [] });
  if (req.url === '/api/show') return json({ capabilities: m.capabilities, details: m.details, model_info: { 'general.architecture': 'm', 'm.context_length': 131072 } }); if (req.url !== '/api/chat' || !body.messages?.length) return json({ done: true });
  res.writeHead(200, { 'content-type': 'application/x-ndjson' }); const asks = !body.messages.some((x) => x.role === 'tool') && /Write this to the file (\S+): ([^\n"\\]+)/.exec(String(body.messages.at(-1).content || ''));
  res.end(`${JSON.stringify({ model: m.name, message: { role: 'assistant', content: '', ...(asks ? { tool_calls: [{ function: { name: 'write_file', arguments: { path: asks[1], content: `${asks[2].split(' | ').map((x) => `- ${x}`).join('\n')}\n` } } }] } : {}) }, done: false })}\n${JSON.stringify({ model: m.name, message: { role: 'assistant', content: asks ? '' : 'OK' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 9 })}\n`);
});
await new Promise((r) => pretend.listen(0, '127.0.0.1', r));

// ---- a page of the hidden browser: { js, click, hover, shot }
async function openPage(port) {
  let list = []; for (let i = 0; i < 200 && !list.length; i++) { try { list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((x) => x.type === 'page'); } catch { /* it is starting */ } if (!list.length) await pause(100); }
  const ws = new WebSocket(list[0].webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); /* (“Leave site?”) */ const w = waiting.get(d.id); if (!w) return; waiting.delete(d.id); if (d.error) w[1](new Error(d.error.message)); else w[0](d.result); };
  const send = (method, params = {}) => new Promise((ok, no) => { const n = ++id; const late = setTimeout(() => { waiting.delete(n); no(new Error(`the browser didn’t answer (${method})`)); }, 30000); const end = (f) => (x) => { clearTimeout(late); f(x); }; waiting.set(n, [end(ok), end(no)]); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: SCALE, mobile: false }); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const js = async (code) => {
    const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(30); } throw new Error('waited too long for ' + f); }; const type = (v) => { const f = $('#input'); f.focus(); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); }; ${code} })()` });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  };
  const middle = (sel) => js(`const r = (await until(() => $(${JSON.stringify(sel)}))).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`);
  const mouse = (type, p, button, clickCount) => send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button, clickCount });
  const hover = async (sel) => { const p = typeof sel === 'string' ? await middle(sel) : sel; await mouse('mouseMoved', { x: p.x - 3, y: p.y }, 'none', 0); await mouse('mouseMoved', p, 'none', 0); return p; };
  const click = async (sel, button = 'left') => { const p = await hover(sel); await mouse('mousePressed', p, button, 1); await mouse('mouseReleased', p, button, 1); return p; };
  return { send, js, hover, click, close: () => ws.close() };
}

// Nothing of this PC may be in a picture: its folders, its name and the user's are written over on the page, and a picture that
// still shows one of them is not saved.
const PRIVATE = [...new Set([os.hostname(), os.userInfo().username, path.basename(os.homedir())])].filter((x) => x.length > 2);
function hideOnPage(dirs, names) {
  const plain = (n) => new RegExp(n.replace(/[^\p{L}\p{N}]/gu, '\\$&'), 'gi');
  const clean = (x) => { for (const d of dirs) for (const s of [d, d.replaceAll('\\', '/')]) x = x.replaceAll(s, 'C:\\Projects'); for (const n of names) x = x.replace(plain(n), 'my-pc'); return x; };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = texts.nextNode());) { const x = clean(n.data); if (x !== n.data) n.data = x; }
  const fields = [...document.querySelectorAll('input, textarea')]; for (const f of fields) { const x = clean(f.value); if (x !== f.value) f.value = x; }
  const all = [document.body.innerText, ...fields.map((f) => f.value)].join(' '); return names.some((n) => plain(n).test(all)) || /[A-Z]:.Users\b/i.test(all);
}
async function hide(p, dir) {
  const left = await p.js('const left = (' + hideOnPage + ')(' + JSON.stringify([...new Set([dir, fs.realpathSync.native(dir)])]) + ', ' + JSON.stringify(PRIVATE) + '); await pause(200); return left;');
  if (left) throw new Error('something of this PC is still on the page');
}

// ---- the pictures. p: the page, t: the texts. Each gives the part of the window to photograph. (Not before it has stopped moving:
// on a busy PC a window was still coming in.)
const box = (p, sels, pad = 16) => p.js(`await until(() => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))); const all = ${JSON.stringify([].concat(sels))}.flatMap((s) => $$(s)).filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); const pad = ${JSON.stringify([].concat(pad))}; const [t, r = t, b = t, l = r] = pad; const x = Math.max(0, Math.min(...all.map((q) => q.left)) - l), y = Math.max(0, Math.min(...all.map((q) => q.top)) - t); return { x, y, width: Math.min(innerWidth, Math.max(...all.map((q) => q.right)) + r) - x, height: Math.min(innerHeight, Math.max(...all.map((q) => q.bottom)) + b) - y };`);
// The mouse as it looks on Windows, since a photo of a page has none.
const pointer = (p, at) => p.js(`const d = document.createElement('div'); d.className = 'guide-mark'; d.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;left:${at.x}px;top:${at.y}px'; d.innerHTML = '<svg width="20" height="28" viewBox="0 0 20 28" style="display:block"><path d="M1 1v20l5-4.6 3.2 7.6 3.6-1.5-3.2-7.5H17z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>'; document.body.append(d); return 1;`);
const number = (p, n, sel, [dx, dy] = [0, 0]) => p.js(`const r = $(${JSON.stringify(sel)}).getBoundingClientRect(); const d = document.createElement('div'); d.className = 'guide-mark'; d.style.cssText = 'position:fixed;z-index:9999;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#ed2553;color:#fff;font:700 15px/1 var(--font);box-shadow:0 0 0 3px rgba(31,31,31,.9);left:' + Math.round(r.left + ${dx}) + 'px;top:' + Math.round(r.top + ${dy}) + 'px'; d.textContent = ${n}; document.body.append(d); return 1;`);
const openChat = (p, id) => p.js(`const e = await until(() => $('.session-item[data-id="${id}"], [data-open-id="${id}"]')); e.click(); await until(() => $('#messages .msg')); await pause(500); return 1;`);
const wait = (p, ms) => p.js(`await pause(${ms}); return 1;`);
const SHOTS = {
  window: async (p) => { await openChat(p, 'g1'); for (const [n, sel, at] of [[1, '#new-chat', [196, -6]], [2, '#session-list', [196, 26]], [3, '#input', [380, 2]], [4, '#mode-btn', [-13, -18]], [5, '#toggle-panel', [-30, 16]]]) await number(p, n, sel, at); await wait(p, 300); return { x: 0, y: 0, ...SIZE }; },
  send: async (p, t) => { await p.js(`type(${JSON.stringify(t['demo.typed'])}); await pause(300); return 1;`); return box(p, '.composer', [14, 14, 6]); },
  model: async (p) => { await p.click('#model-btn'); await p.js("await until(() => !$('#model-menu').classList.contains('hidden')); await pause(500); return 1;"); return box(p, ['#model-menu', '#model-btn'], [14, 60, 10, 24]); },
  menu: async (p) => { await p.click('#mode-btn'); await p.js("await until(() => $('#pop')); await pause(400); return 1;"); return box(p, ['#pop', '#mode-btn'], [14, 60]); },
  toggle: async (p) => { await p.js("$('#open-personalization').click(); await until(() => $('#pz-extra')); document.activeElement?.blur(); await pause(500); return 1;"); return box(p, ['.pz-on', '.pz-extra'], [12, 24]); },
  'toggle-ask': async (p) => { await p.js("$('#open-personalization').click(); await until(() => $('#pz-extra')); await pause(400); return 1;"); await p.click('#pz-extra'); await p.js("await until(() => $('.sure')); await pause(400); return 1;"); return box(p, '.sure > div', 14); },
  checkbox: async (p) => { await p.js("$('#open-settings').click(); await until(() => $('#s-title')); document.activeElement?.blur(); $('#s-title').closest('label').scrollIntoView({ block: 'center' }); await pause(500); const rows = $$('#modal label:has(> input[type=checkbox])'); const at = rows.indexOf($('#s-title').closest('label')); rows.slice(Math.max(0, at - 1), at + 2).forEach((e) => { e.dataset.guide = '1'; }); return 1;"); return box(p, '[data-guide]', [10, 24, 6]); },
  right: async (p) => { const at = await p.click('.session-item[data-id="g2"]', 'right'); await p.js("await until(() => $('#pop')); await pause(400); return 1;"); await pointer(p, at); const b = await box(p, ['.session-item', '#pop'], [44, 16, 14, 12]); return { ...b, x: 0 }; },
  hover: async (p) => { const at = await p.hover('#perm-btn'); await p.js("await until(() => $('.tip')); await pause(700); return 1;"); await pointer(p, at); const b = await box(p, ['#perm-btn', '#send-btn', '.tip'], [44, 34, 10, 200]); return b; },
  'hover-message': async (p) => { await openChat(p, 'g1'); const at = await p.hover('#messages .msg.user .bubble'); await wait(p, 500); await pointer(p, at); const b = await box(p, ['#messages .msg.user .bubble', '#messages .msg.user .meta'], [16, 24, 12, 90]); return b; },
  allow: async (p) => { await p.click('#perm-btn'); await p.js("await until(() => $('#pop')); await pause(400); return 1;"); return box(p, ['#pop', '#perm-btn'], [14, 60, 14, 110]); },
  files: async (p) => { await p.click('#attach-btn'); await wait(p, 600); return box(p, ['#attach-menu', '#attach-btn'], [14, 60, 14, 24]); },
  slash: async (p) => { await p.js("type('/'); await until(() => $('#slash-menu .item, #slash-menu > *')); await pause(500); return 1;"); return box(p, ['#slash-menu', '.composer'], [14, 14, 6]); },
  folder: async (p) => { await p.click('#workspace-chip'); await p.js("await until(() => $('#pop')); await pause(400); return 1;"); return box(p, ['#pop', '#workspace-chip'], [14, 60]); },
  find: async (p, t) => { await p.js(`const s = $('#search'); s.focus(); s.value = ${JSON.stringify(t['demo.word'])}; s.dispatchEvent(new Event('input', { bubbles: true })); await pause(1200); return 1;`); return p.js("const s = $('#search').getBoundingClientRect(); const r = $('#session-list').getBoundingClientRect(); return { x: 0, y: s.top - 16, width: $('.sidebar, #sidebar').getBoundingClientRect().width, height: Math.max(150, r.bottom - s.top + 32) };"); },
  panel: async (p) => { await openChat(p, 'g1'); await p.js("$('#toggle-panel').click(); await until(() => $('#side-panel').getClientRects().length); await pause(900); return 1;"); return { x: 274, y: 0, width: 1006, height: 560 }; },
  settings: async (p) => { await p.js("$('#open-settings').click(); await until(() => $('#s-title')); document.activeElement?.blur(); await pause(500); return 1;"); return p.js("const m = $('#modal').getBoundingClientRect(); const b = $('#s-lang').getBoundingClientRect(); return { x: m.left - 12, y: m.top - 12, width: m.width + 24, height: b.bottom - m.top + 18 };"); },
  // The AI wrote a file, and all of it is about to go back. (In the second project: the last picture writes the same file.)
  rewind: async (p, t) => {
    await p.js("$$('.proj-head')[1].click(); await pause(500); return 1;"); await p.js(`type(${JSON.stringify(`Write this to the file ${t['demo.file']}: ${t['demo.list']}`)}); await pause(200); $('#send-btn').click(); (await until(() => $('[data-approve=once]'))).click(); await until(() => !$('[data-approve=once]') && !$('#send-btn').classList.contains('stop')); await pause(900); return 1;`);
    await p.hover('#messages .msg.user .bubble'); await wait(p, 300); await p.click('#messages .msg.user [data-act=rewind]'); await p.js("await until(() => $('.sure-list')); document.activeElement?.blur(); $('#messages').style.visibility = 'hidden'; await pause(400); return 1;"); return box(p, '.sure > div', 14);
  },
  // (the last one: its chat goes on waiting for an answer)
  'allow-ask': async (p, t) => { await p.js("$('.proj-head').click(); await pause(500); return 1;"); await p.js(`type(${JSON.stringify(`Write this to the file ${t['demo.file']}: ${t['demo.list']}`)}); await pause(200); return 1;`); await p.js(" $('#send-btn').click(); await until(() => $('[data-approve=once]')); await pause(700); return 1;"); return box(p, ['.approval, .approve, .a-card', '[data-approve=once]', '[data-approve=deny]'], [16, 24, 12]); },
};

async function photograph(code, browserPort, page) {
  const t = textsOf(code); const dir = path.join(TMP, code); const data = path.join(dir, 'data'); const home = path.join(dir, 'home'); const out = path.join(ROOT, 'docs', 'guide', code); const port = await freePort(); const now = Date.now();
  for (const d of [path.join(data, 'sessions'), home, path.join(dir, 'obsidian'), out, path.join(dir, 'garden-app'), path.join(dir, 'recipes')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${pretend.address().port}`, language: code, loadingScreen: false, projectsSeeded: true, onboarded: true, newDefaultsOn: 3, memoryKinds: 1, updateCheck: false, codeToolsAuto: false, ideAutoConnect: false, obsidianVault: '', webSearch: true, autoTitle: true, ghostSuggest: false, jokes: false, lastModel: { provider: 'ollama', name: 'gemma4:e4b' }, projects: ['garden-app', 'recipes'].map((name) => ({ id: name, name, path: path.join(dir, name) })) }));
  const chat = (id, title, ago, more = {}) => fs.writeFileSync(path.join(data, 'sessions', `${id}.json`), JSON.stringify({ id, title, created: now - ago - 9e5, updated: now - ago, mode: 'agent', permission: 'reads', model: { provider: 'ollama', name: 'gemma4:e4b' }, workspace: '', noFolder: true, noProject: true, messages: [{ id: `${id}u`, role: 'user', content: t['demo.ask'], ts: now - ago - 6e4 }, { id: `${id}a`, role: 'assistant', content: t['demo.answer'], toolCalls: [], model: { provider: 'ollama', name: 'gemma4:e4b' }, ts: now - ago }], ...more }));
  chat('g1', t['demo.chat4'], 6e4, { todos: [{ content: t['demo.step1'], status: 'completed' }, { content: t['demo.step2'], status: 'in_progress' }, { content: t['demo.step3'], status: 'pending' }] }); chat('g2', t['demo.chat2'], 12e4); chat('g3', t['demo.chat3'], 18e4); chat('g4', t['demo.chat1'], 9e6, { pinned: true });
  const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_DATA_DEFAULT: '', COMEDY_LEGACY_DATA: '', COMEDY_OUTPUT_DIR: path.join(home, 'Documents'), COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'obsidian'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SETUP_FIRST: '0' }, stdio: 'ignore', windowsHide: true });
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* starting */ } await pause(100); }
    for (const [name, take] of Object.entries(SHOTS)) {
      if (only && !only.includes(name)) continue;
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 60, button: 'none' }); await page.send('Page.navigate', { url: `http://127.0.0.1:${port}/` }); await pause(300);
      await page.js("await until(() => document.readyState === 'complete' && $('#open-settings')?.onclick && !$('#boot') && $$('.session-item, [data-open-id]').length); await document.fonts.ready; await pause(400); $('#new-chat').click(); await until(() => !$('#messages .msg')); type(''); await pause(400); return 1;");
      try {
        const clip = await take(page, t); await hide(page, dir); const r = await page.send('Page.captureScreenshot', { format: 'webp', quality: QUALITY, clip: { ...clip, scale: 1 } });
        fs.writeFileSync(path.join(out, `${name}.webp`), Buffer.from(r.data, 'base64'));
      } catch (e) { process.exitCode = 1; console.error(`${code} ${name}: ${e.message.split('\n')[0]}`); }
    }
    console.log(`${code}: done`);
  } catch (e) { process.exitCode = 1; console.error(`${code}: ${e.message}`); }
  finally { await new Promise((r) => { server.on('exit', r); server.kill(); setTimeout(r, 3000).unref(); }); }
}
// Three at a time, each with a browser of its own.
const found = findBrowser(); if (!found) { console.error('No Edge, Chrome or Chromium found.'); process.exit(1); }
const todo = [...codes];
await Promise.all(Array.from({ length: Math.min(3, todo.length) }, async (_, i) => {
  const port = await freePort(); const child = spawn(found.path || found, ['--headless=new', ONE_PROCESS, `--force-device-scale-factor=${SCALE}`, `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(TMP, `browser${i}`)}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', `--window-size=${SIZE.width},${SIZE.height}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  try { const page = await openPage(port); for (let c; (c = todo.shift());) await photograph(c, port, page); page.close(); } finally { child.kill(); }
}));
pretend.closeAllConnections(); pretend.close(); await pause(500); try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the browser holds a file a moment longer */ }
