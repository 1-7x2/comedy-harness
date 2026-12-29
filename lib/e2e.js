// End-to-end tests in plain words. A spec is a Markdown file in the project's .comedy/tests (name.test.md):
//
//   # Sign up works
//   base: http://localhost:5173        (where relative addresses go; or the run's base)
//   allow: fonts.googleapis.com        (hosts besides this PC the page may reach; none by default)
//   viewport: 390x844                  (optional)
//
//   - open /signup
//   - type "Ada" into "Your name"
//   - click "Send"
//   - see "Hello Ada"
//
// Lines starting with -, * or 1. are steps; other lines are notes. "## Name" starts another test in the same file.
// Each test runs in a fresh, private browser context of a headless Chrome or Edge (a throwaway profile, nothing of
// the user's), driven over the DevTools protocol. The network is fenced: requests to anything but this PC
// (localhost, 127.0.0.1, ::1) and the allow: hosts are refused and listed in the report. A failed step stops its
// test and saves a screenshot in .comedy/tests/results.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hiddenExe } from './hiddenbrowser.js';
import { ONE_PROCESS } from './shot.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unq = (s) => String(s || '').trim().replace(/^["“”'‘’](.*)["“”'‘’]$/s, '$1');
const slug = (s) => String(s || 'test').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'test';

// ---------------------------------------------------------------- specs
const STEPS = [
  [/^(?:open|go to|visit|navigate to|load)\s+(.+)$/i, (m) => ({ k: 'open', url: unq(m[1]) })],
  [/^(?:click|press the button|tap)(?:\s+on)?\s+(.+)$/i, (m) => ({ k: 'click', target: unq(m[1]) })],
  [/^type\s+(["“'‘].*?["”'’])\s+(?:into|in)\s+(.+)$/i, (m) => ({ k: 'type', text: unq(m[1]), field: unq(m[2]) })],
  [/^(?:fill(?: in)?|enter)\s+(.+?)\s+with\s+(["“'‘].*["”'’])$/i, (m) => ({ k: 'type', text: unq(m[2]), field: unq(m[1]) })],
  [/^(?:select|choose|pick)\s+(["“'‘].*?["”'’])\s+(?:in|from)\s+(.+)$/i, (m) => ({ k: 'select', option: unq(m[1]), field: unq(m[2]) })],
  [/^(check|tick|uncheck|untick)\s+(.+)$/i, (m) => ({ k: 'check', on: /^(check|tick)$/i.test(m[1]), field: unq(m[2]) })],
  [/^press\s+(.+)$/i, (m) => ({ k: 'press', key: unq(m[1]) })],
  [/^(?:expect\s+)?(?:the\s+)?(?:url|address)\s+(?:contains|has|includes|is|ends with)\s+(.+)$/i, (m) => ({ k: 'url', text: unq(m[1]) })],
  [/^(?:expect\s+)?(?:the\s+)?title\s+(?:contains|has|includes|is)\s+(.+)$/i, (m) => ({ k: 'title', text: unq(m[1]) })],
  [/^(?:(?:i |you |it )?(?:should not|shouldn't|must not|does not|doesn't) (?:see|show)|not see|don't see|do not see|expect no)\s+(?:the text\s+)?(.+)$/i, (m) => ({ k: 'notsee', text: unq(m[1]) })],
  [/^wait\s+for\s+(.+)$/i, (m) => ({ k: 'see', text: unq(m[1]), ms: 15000 })],
  [/^(?:(?:i |you |it )?(?:should|must) (?:see|show)|see|expect(?: to see)?|shows?)\s+(?:the text\s+)?(.+)$/i, (m) => ({ k: 'see', text: unq(m[1]), ms: 5000 })],
  [/^wait\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?)?$/i, (m) => ({ k: 'wait', ms: Math.min(Number(m[1]) * (/^s/i.test(m[2] || 'ms') && !/^ms|^milli/i.test(m[2] || '') ? 1000 : 1), 60000) })],
  [/^(?:take a |save a )?screenshot(?:\s+(?:as\s+)?(.+))?$/i, (m) => ({ k: 'shot', name: unq(m[1] || '') })],
  [/^(?:expect\s+)?(?:js|javascript)\s+(.+)$/i, (m) => ({ k: 'js', code: unq(m[1]) })],
];
export function parseStep(line) {
  const s = String(line).trim().replace(/[.;]$/, '');
  for (const [re, make] of STEPS) { const m = re.exec(s); if (m) return make(m); }
  return { k: 'unknown', text: s };
}

export function parseSpec(text, file = '') {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const head = { base: '', allow: [], viewport: null };
  let title = path.basename(file || 'test').replace(/\.test\.md$|\.md$/i, '');
  const tests = [];
  let cur = null;
  lines.forEach((raw, i) => {
    const l = raw.trim();
    let m;
    if ((m = /^#\s+(.+)$/.exec(l))) { title = m[1].trim(); return; }
    if ((m = /^##\s+(.+)$/.exec(l))) { cur = { name: m[1].trim(), steps: [] }; tests.push(cur); return; }
    if ((m = /^base\s*:\s*(\S+)/i.exec(l))) { head.base = m[1]; return; }
    if ((m = /^allow\s*:\s*(.+)$/i.exec(l))) { head.allow.push(...m[1].split(/[\s,]+/).map((h) => h.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean)); return; }
    if ((m = /^viewport\s*:\s*(\d+)\s*[x×]\s*(\d+)/i.exec(l))) { head.viewport = { width: Number(m[1]), height: Number(m[2]) }; return; }
    if ((m = /^(?:[-*+]|\d+[.)])\s+(.+)$/.exec(l))) {
      if (!cur) { cur = { name: title, steps: [] }; tests.push(cur); }
      cur.steps.push({ ...parseStep(m[1]), line: i + 1, src: m[1].trim() });
    }
  });
  return { title, file, ...head, tests: tests.filter((t) => t.steps.length) };
}

export function listSpecs(ws) {
  const dir = path.join(ws, '.comedy', 'tests');
  try { return fs.readdirSync(dir).filter((f) => /\.test\.md$/i.test(f)).sort().map((f) => path.join(dir, f)); } catch { return []; }
}

// ---------------------------------------------------------------- the browser
export function findBrowser() {
  if (process.env.COMEDY_E2E_BROWSER && fs.existsSync(process.env.COMEDY_E2E_BROWSER)) return process.env.COMEDY_E2E_BROWSER;
  const e = process.env;
  const list = process.platform === 'win32'
    ? [`${e.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`, `${e['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`, `${e.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
      `${e['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${e.PROGRAMFILES}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${e.PROGRAMFILES}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`, `${e.LOCALAPPDATA}\\Chromium\\Application\\chrome.exe`]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].map((c) => { const r = spawnSync('which', [c], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; });
  return list.find((p) => p && fs.existsSync(p)) || '';
}

// A small DevTools protocol client over the browser's own WebSocket (sessions flattened).
class Cdp {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.waiting = new Map(); this.listeners = new Set(); this.closed = false;
    const fail = (why) => {
      this.closed = true;
      for (const w of this.waiting.values()) w.rej(new Error(why));
      this.waiting.clear();
    };
    ws.addEventListener('message', (e) => this.onMessage(e));
    ws.addEventListener('close', () => fail('The browser closed unexpectedly.'));
    ws.addEventListener('error', () => fail('The browser connection failed.'));
  }
  static async open(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('Could not reach the browser.')), { once: true }); }); return new Cdp(ws); }
  onMessage(e) {
    let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')); } catch { return; }
    if (m.id && this.waiting.has(m.id)) { const w = this.waiting.get(m.id); this.waiting.delete(m.id); if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result || {}); return; }
    if (m.method) for (const fn of this.listeners) fn(m);
  }
  send(method, params = {}, sessionId) {
    if (this.closed) return Promise.reject(new Error('The browser closed unexpectedly.'));
    const id = ++this.seq; const msg = { id, method, params }; if (sessionId) msg.sessionId = sessionId;
    return new Promise((res, rej) => {
      this.waiting.set(id, { res, rej });
      try { this.ws.send(JSON.stringify(msg)); } catch (e) { this.waiting.delete(id); rej(e); }
    });
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  close() { this.closed = true; try { this.ws.close(); } catch { /* closed */ } }
}

async function launch({ browser, headed }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-e2e-'));
  const args = [`--user-data-dir=${profile}`, ONE_PROCESS, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--disable-default-apps', '--no-pings', '--disable-domain-reliability', '--dns-prefetch-disable', '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication',
    '--metrics-recording-only', '--password-store=basic', ...(headed ? [] : ['--headless=new', '--hide-scrollbars', '--mute-audio']), 'about:blank'];
  const child = spawn(headed ? browser : await hiddenExe(browser), args, { stdio: 'ignore', windowsHide: true });
  let port = 0;
  for (let i = 0; i < 100 && !port; i++) { await sleep(150); try { port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch { /* not yet */ } }
  const stop = async () => { try { child.kill(); } catch { /* gone */ } await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the browser still holds a file */ } };
  if (!port) { await stop(); throw new Error('The browser did not start (no DevTools port).'); }
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  return { cdp: await Cdp.open(v.webSocketDebuggerUrl), product: String(v.Browser || '').replace(/\/.*/, ''), stop };
}

const LOCAL = (h) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(h) || h.endsWith('.localhost');
const KEYS = { enter: ['Enter', 13, '\r'], tab: ['Tab', 9, ''], escape: ['Escape', 27, ''], esc: ['Escape', 27, ''], backspace: ['Backspace', 8, ''], delete: ['Delete', 46, ''], space: [' ', 32, ' '], arrowdown: ['ArrowDown', 40, ''], arrowup: ['ArrowUp', 38, ''], arrowleft: ['ArrowLeft', 37, ''], arrowright: ['ArrowRight', 39, ''], down: ['ArrowDown', 40, ''], up: ['ArrowUp', 38, ''], home: ['Home', 36, ''], end: ['End', 35, ''], pagedown: ['PageDown', 34, ''], pageup: ['PageUp', 33, ''] };

// Runs in the page: finds what a step names (visible text, label, placeholder, name; or css:selector).
const IN_PAGE = function (op, a) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const shown = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  const css = (t) => { try { return document.querySelector(String(t).replace(/^css:\s*/i, '')); } catch { return null; } };
  const clickable = (t) => {
    if (/^css:/i.test(t)) return css(t);
    const want = norm(t);
    const els = [...document.querySelectorAll('button, a, input[type=submit], input[type=button], input[type=reset], input[type=checkbox], input[type=radio], [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], summary, label, [onclick]')].filter(shown);
    const text = (e) => norm(e.innerText || e.value || e.getAttribute('aria-label') || e.title || e.getAttribute('alt'));
    return els.find((e) => text(e) === want) || els.find((e) => text(e).includes(want)) || null;
  };
  const field = (t) => {
    if (/^css:/i.test(t)) return css(t);
    const want = norm(t);
    const els = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select, [contenteditable=true], [contenteditable=""]')].filter(shown);
    const names = (e) => [...(e.labels ? [...e.labels].map((l) => l.innerText) : []), e.getAttribute('aria-label'), e.placeholder, e.name, e.id, e.title].map(norm).filter(Boolean);
    return els.find((e) => names(e).includes(want)) || els.find((e) => names(e).some((x) => x.includes(want))) || null;
  };
  if (op === 'click') { const el = clickable(a); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }
  if (op === 'focus') { const el = field(a); if (!el) return null; el.scrollIntoView({ block: 'center' }); el.focus(); if (typeof el.select === 'function') el.select(); else if (el.isContentEditable) getSelection().selectAllChildren(el); return { tag: el.tagName.toLowerCase() }; }
  if (op === 'select') { const el = field(a.field); if (!el || el.tagName !== 'SELECT') return null; const o = [...el.options].find((x) => norm(x.text) === norm(a.option) || norm(x.value) === norm(a.option)); if (!o) return { error: `no option "${a.option}"` }; el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true }; }
  if (op === 'check') { let el = field(a.field) || clickable(a.field); if (el && el.tagName === 'LABEL') el = el.control || el.querySelector('input'); if (!el || !('checked' in el)) return null; if (el.checked !== a.on) el.click(); return { ok: el.checked === a.on }; }
  if (op === 'text') return `${document.title}\n${document.body ? document.body.innerText : ''}`;
  return null;
};

async function runTest(spec, test, { cdp, base, outDir, onStep }) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  const blocked = []; const consoleErrors = []; let loads = 0; let loading = false;
  const allow = new Set(spec.allow || []);
  const off = cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      let host = ''; let proto = '';
      try {
        const u = new URL(m.params.request.url);
        proto = u.protocol;
        host = (proto === 'blob:' && u.origin && u.origin !== 'null' ? new URL(u.origin).hostname : u.hostname).toLowerCase();
      } catch { /* not a URL */ }
      const ok = proto === 'data:' || proto === 'about:' || LOCAL(host) || allow.has(host) || [...allow].some((h) => host.endsWith(`.${h}`));
      if (ok) S('Fetch.continueRequest', { requestId: m.params.requestId }).catch(() => {});
      else { if (blocked.length < 50 && !blocked.includes(m.params.request.url)) blocked.push(m.params.request.url); S('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {}); }
    }
    if (m.method === 'Page.loadEventFired') loads++;
    if (m.method === 'Page.frameStartedLoading') loading = true;
    if (m.method === 'Page.frameStoppedLoading') loading = false;
    if (m.method === 'Runtime.exceptionThrown' && consoleErrors.length < 20) consoleErrors.push(String(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || '').split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error' && consoleErrors.length < 20) consoleErrors.push(m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 300));
  });
  await S('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await S('Page.enable'); await S('Runtime.enable');
  const vp = spec.viewport || { width: 1280, height: 800 };
  await S('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 600 });
  const evalIn = async (op, a) => { const r = await S('Runtime.evaluate', { expression: `(${IN_PAGE})(${JSON.stringify(op)}, ${JSON.stringify(a)})`, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
  const settle = async (ms = 15000) => { const t0 = Date.now(); await sleep(250); while (loading && Date.now() - t0 < ms) await sleep(100); };
  const pageText = async () => String(await evalIn('text', null) || '').replace(/\s+/g, ' ').toLowerCase();
  const shot = async (name) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(outDir, { recursive: true }); const f = path.join(outDir, `${slug(test.name)}-${slug(name)}.png`); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
  const steps = [];
  let failed = null;
  const t0 = Date.now();
  try {
    for (const st of test.steps) {
      const s0 = Date.now();
      try {
        if (st.k === 'unknown') throw new Error(`I do not understand this step. Steps: open, click, type "…" into …, select "…" in …, check/uncheck, press, see, not see, wait for, url contains, title contains, wait, screenshot, js.`);
        if (st.k === 'open') {
          let url = st.url;
          if (!/^[a-z]+:/i.test(url)) { if (!base) throw new Error('A relative address needs a base: put "base: http://localhost:PORT" in the spec or give one to the run.'); url = new URL(url, base).href; }
          const before = loads;
          const r = await S('Page.navigate', { url });
          if (r.errorText) throw new Error(r.errorText === 'net::ERR_BLOCKED_BY_CLIENT' ? `${url} is outside the test's network fence (add its host with allow:).` : /CONNECTION_REFUSED/.test(r.errorText) ? `Nothing answers at ${url}: is the dev server running?` : `Could not open ${url}: ${r.errorText}`);
          for (let i = 0; i < 200 && loads === before; i++) await sleep(100);
        } else if (st.k === 'click') {
          const at = await evalIn('click', st.target);
          if (!at) throw new Error(`No button, link or other clickable thing "${st.target}" on the page.`);
          for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
          await settle();
        } else if (st.k === 'type') {
          const f = await evalIn('focus', st.field);
          if (!f) throw new Error(`No field "${st.field}" (by its label, placeholder or name) on the page.`);
          await S('Input.insertText', { text: st.text });
        } else if (st.k === 'select') {
          const r = await evalIn('select', { field: st.field, option: st.option });
          if (!r) throw new Error(`No list "${st.field}" on the page.`);
          if (r.error) throw new Error(r.error);
        } else if (st.k === 'check') {
          const r = await evalIn('check', { field: st.field, on: st.on });
          if (!r) throw new Error(`No checkbox "${st.field}" on the page.`);
        } else if (st.k === 'press') {
          const k = KEYS[st.key.toLowerCase().replace(/\s+/g, '')] || (st.key.length === 1 ? [st.key, st.key.toUpperCase().charCodeAt(0), st.key] : null);
          if (!k) throw new Error(`Unknown key "${st.key}".`);
          await S('Input.dispatchKeyEvent', { type: k[2] ? 'keyDown' : 'rawKeyDown', key: k[0], code: k[0].length === 1 ? `Key${k[0].toUpperCase()}` : k[0], windowsVirtualKeyCode: k[1], text: k[2] || undefined });
          await S('Input.dispatchKeyEvent', { type: 'keyUp', key: k[0], windowsVirtualKeyCode: k[1] });
          await settle();
        } else if (st.k === 'see') {
          const want = st.text.replace(/\s+/g, ' ').toLowerCase();
          let ok = false;
          for (const end = Date.now() + st.ms; !ok && Date.now() < end;) { ok = (await pageText()).includes(want); if (!ok) await sleep(200); }
          if (!ok) throw new Error(`"${st.text}" is not on the page.`);
        } else if (st.k === 'notsee') {
          await sleep(300);
          if ((await pageText()).includes(st.text.replace(/\s+/g, ' ').toLowerCase())) throw new Error(`"${st.text}" is on the page.`);
        } else if (st.k === 'url' || st.k === 'title') {
          let v = ''; const want = st.text.toLowerCase();
          for (const end = Date.now() + 5000; Date.now() < end;) { v = String((await S('Runtime.evaluate', { expression: st.k === 'url' ? 'location.href' : 'document.title', returnByValue: true })).result?.value || ''); if (v.toLowerCase().includes(want)) break; await sleep(200); }
          if (!v.toLowerCase().includes(want)) throw new Error(`The ${st.k} is "${v}".`);
        } else if (st.k === 'wait') await sleep(st.ms);
        else if (st.k === 'shot') st.file = await shot(st.name || `step-${st.line}`);
        else if (st.k === 'js') {
          const r = await S('Runtime.evaluate', { expression: st.code, returnByValue: true, awaitPromise: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || 'error');
          if (!r.result?.value) throw new Error(`It was ${JSON.stringify(r.result?.value ?? r.result?.description ?? null)}.`);
        }
        steps.push({ line: st.line, text: st.src, ok: true, ms: Date.now() - s0, file: st.file });
        onStep?.(test.name, st, true);
      } catch (e) {
        failed = { line: st.line, text: st.src, error: e.message };
        steps.push({ line: st.line, text: st.src, ok: false, ms: Date.now() - s0, error: e.message });
        onStep?.(test.name, st, false, e.message);
        try { failed.screenshot = await shot('failed'); } catch { /* no picture */ }
        break;
      }
    }
  } finally {
    off();
    await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  }
  return { name: test.name, ok: !failed, ms: Date.now() - t0, steps, failed, blocked, consoleErrors };
}

// Runs the specs (files) and returns { browser, results: [{ file, title, tests: [...] }] }.
export async function runSpecs(files, { base = '', headed = false, outDir, onStep } = {}) {
  const browser = findBrowser();
  if (!browser) throw new Error('End-to-end tests need Chrome, Edge, Brave or Chromium on this computer.');
  const { cdp, product, stop } = await launch({ browser, headed });
  const results = [];
  try {
    for (const file of files) {
      const spec = parseSpec(fs.readFileSync(file, 'utf8'), file);
      const tests = [];
      for (const t of spec.tests) tests.push(await runTest(spec, t, { cdp, base: spec.base || base, outDir: outDir || path.join(path.dirname(file), 'results'), onStep }));
      results.push({ file, title: spec.title, tests });
    }
  } finally { cdp.close(); await stop(); }
  return { browser: product || path.basename(browser), headed, results };
}

// The report, as the AI and the terminal read it.
export function reportText(run, rel = (f) => f) {
  const all = run.results.flatMap((r) => r.tests);
  const pass = all.filter((t) => t.ok).length;
  const out = [`End-to-end: ${all.length} test${all.length === 1 ? '' : 's'}, ${pass} passed, ${all.length - pass} failed (${run.browser}, ${run.headed ? 'with a window' : 'headless'}; network: this PC only, plus allow: hosts).`];
  for (const r of run.results) {
    for (const t of r.tests) {
      out.push(`${t.ok ? 'PASS' : 'FAIL'} ${t.name} (${rel(r.file)}, ${t.steps.length} step${t.steps.length === 1 ? '' : 's'}, ${(t.ms / 1000).toFixed(1)} s)`);
      if (t.failed) out.push(`  line ${t.failed.line} "${t.failed.text}": ${t.failed.error}${t.failed.screenshot ? `\n  screenshot: ${rel(t.failed.screenshot)}` : ''}`);
      for (const s of t.steps.filter((x) => x.file)) out.push(`  screenshot: ${rel(s.file)}`);
      if (t.blocked.length) out.push(`  blocked (outside the fence): ${t.blocked.slice(0, 8).join(', ')}${t.blocked.length > 8 ? ', …' : ''}`);
      if (t.consoleErrors.length) out.push(`  page errors: ${t.consoleErrors.slice(0, 5).join(' | ')}`);
    }
  }
  if (!all.length) out.push('No tests: write specs as .comedy/tests/<name>.test.md (see the e2e-tests guide).');
  return out.join('\n');
}
