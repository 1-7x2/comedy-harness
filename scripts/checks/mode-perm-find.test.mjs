// Checks for mode button colors (Agent green, Plan white), permission pill colors (all selected presets match
// Workspace accent except Auto-Read which matches Recommended green), and Ctrl+F find bar typing/matching without
// focus loss or self-matching inside the search box. Run: node --test scripts/checks/mode-perm-find.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

class Cdp {
  constructor(ws) { this.ws = ws; this.seq = 0; this.waiting = new Map(); ws.addEventListener('message', (e) => this.onMsg(e)); }
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('CDP connect failed')), { once: true }); });
    return new Cdp(ws);
  }
  onMsg(e) {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8'));
    if (m.id && this.waiting.has(m.id)) {
      const w = this.waiting.get(m.id); this.waiting.delete(m.id);
      if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result || {});
    }
  }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((res, rej) => { this.waiting.set(id, { res, rej }); this.ws.send(JSON.stringify(msg)); });
  }
  close() { try { this.ws.close(); } catch { /* closed */ } }
}

test('CSS and HTML rules: Agent green, Plan white, permissions match Workspace except Auto-Read green', () => {
  const css = read('public/style.css');
  const html = read('public/index.html');
  const app = read('public/app.js');

  assert.match(css, /\.ctx-btn\[data-mode="agent"\]\s*\{\s*color:\s*var\(--ok\);/);
  assert.doesNotMatch(css, /\.ctx-btn\[data-mode="plan"\]\s*\{\s*color:\s*var\(--violet\)/);
  assert.doesNotMatch(css, /\.ctx-btn\[data-perm="all"\]/);

  assert.match(css, /\.perm-near-chat\[data-perm\]\s*\{[^}]*color:\s*var\(--accent\)/);
  assert.match(css, /\.perm-near-chat\[data-perm="reads"\]\s*\{[^}]*color:\s*var\(--ok\)/);
  assert.doesNotMatch(css, /\.perm-near-chat\[data-perm="(all|ask|sandbox)"\]/);

  assert.match(html, /<button[^>]*id="mode-btn"[^>]*data-mode="agent"[^>]*>/);
  assert.match(html, /<button[^>]*id="perm-btn"[^>]*data-perm="reads"[^>]*>/);

  assert.match(app, /PAGE_FIND_SKIP\s*=\s*'[^']*#find-bar/);
  assert.match(app, /window\.comedyFind\s*=\s*openFind/);
  assert.doesNotMatch(app, /window\.find\(/);
  assert.doesNotMatch(app, /desk\.find\(/);
});

test('live browser: mode colors, permission colors, and Ctrl+F typing without focus loss or self-match', { timeout: 60000, skip: !findBrowser() && 'no Edge or Chrome here' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-mpf-'));
  const port = await freePort();
  const data = path.join(tmp, 'data');
  const profile = path.join(tmp, 'profile');
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], permissionPreset: 'reads' }));
  fs.writeFileSync(path.join(data, 'sessions', 'chat-find-test.json'), JSON.stringify({
    id: 'chat-find-test',
    title: 'Find Check',
    mode: 'agent',
    updated: Date.now(),
    messages: [
      { id: 'm1', role: 'user', content: 'First pineapple mention here.' },
      { id: 'm2', role: 'assistant', content: 'Second pineapple mention right here.' },
    ],
  }));

  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env,
      COMEDY_PORT: String(port),
      COMEDY_DATA: data,
      COMEDY_OUTPUT_DIR: path.join(tmp, 'out'),
      COMEDY_SCRATCH_DIR: path.join(tmp, 'scratch'),
      COMEDY_NO_REVEAL: '1',
      COMEDY_LSP_AUTO: '0',
      COMEDY_CODETOOLS_AUTO: '0',
      COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'),
      COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'),
      COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let browser = null;
  let cdp = null;
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('server did not start')), 25000);
      srv.stdout.on('data', (b) => { if (/127\.0\.0\.1/.test(String(b))) { clearTimeout(t); resolve(); } });
      srv.once('exit', (code) => { clearTimeout(t); reject(new Error(`server exited (${code})`)); });
    });

    const exe = findBrowser();
    browser = spawn(exe, [
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-default-apps',
      '--mute-audio',
      '--window-size=1280,820',
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true });

    let dbgPort = 0;
    for (let i = 0; i < 80 && !dbgPort; i++) {
      await sleep(120);
      try { dbgPort = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch { /* starting */ }
    }
    assert.ok(dbgPort, 'headless browser started with DevTools port');

    const ver = await (await fetch(`http://127.0.0.1:${dbgPort}/json/version`)).json();
    cdp = await Cdp.open(ver.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: `http://127.0.0.1:${port}/` });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);

    const evalJs = async (expression) => {
      const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    const key = async (type, opts) => cdp.send('Input.dispatchKeyEvent', { type, ...opts }, sessionId);
    const typeText = async (str) => {
      for (const ch of str) {
        await key('keyDown', { key: ch, text: ch, unmodifiedText: ch });
        await key('keyUp', { key: ch });
      }
    };

    for (let i = 0; i < 600; i++) { // (up to a minute: a slow PC needs longer than 8 seconds until the page works)
      const ready = await evalJs(`typeof window.comedyFind === 'function' && !!document.querySelector('.session-item[data-id="chat-find-test"]')`);
      if (ready) break;
      await sleep(100);
    }

    // 1. Mode button colors: Agent matches Recommended green, Plan matches Goal/Boost white.
    const modeColors = await evalJs(`(() => {
      const probe = document.createElement('span');
      probe.className = 'pp-rec';
      document.body.appendChild(probe);
      const recColor = getComputedStyle(probe).color;
      const recBg = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const btn = document.querySelector('#mode-btn');
      const prev = btn.dataset.mode;
      const out = { recColor, recBg };
      for (const m of ['agent', 'plan', 'goal', 'boost']) {
        btn.dataset.mode = m;
        out[m] = getComputedStyle(btn).color;
      }
      btn.dataset.mode = prev;
      return out;
    })()`);
    assert.equal(modeColors.agent, modeColors.recColor, 'Agent mode matches Recommended green');
    assert.equal(modeColors.plan, modeColors.goal, 'Plan mode matches Goal white');
    assert.equal(modeColors.plan, modeColors.boost, 'Plan mode matches Boost white');
    assert.notEqual(modeColors.plan, modeColors.agent, 'Plan white differs from Agent green');

    // 2. Permission pill colors: every preset matches Workspace except Auto-Read (reads) which matches Recommended green.
    const permColors = await evalJs(`(() => {
      const btn = document.querySelector('#perm-btn');
      const prev = btn.dataset.perm;
      const prevTrans = btn.style.transition;
      btn.style.transition = 'none';
      const accentProbe = document.createElement('span');
      accentProbe.style.color = 'var(--accent)';
      document.body.appendChild(accentProbe);
      const accentColor = getComputedStyle(accentProbe).color;
      accentProbe.remove();
      const out = { accentColor };
      for (const p of ['workspace', 'all', 'ask', 'sandbox', 'auto', 'dontask', 'reads']) {
        btn.dataset.perm = p;
        const cs = getComputedStyle(btn);
        out[p] = { color: cs.color, border: cs.borderColor, bg: cs.backgroundColor };
      }
      btn.dataset.perm = prev;
      btn.style.transition = prevTrans;
      return out;
    })()`);
    assert.equal(permColors.workspace.color, permColors.accentColor, 'Workspace pill uses accent red');
    for (const p of ['all', 'ask', 'sandbox', 'auto', 'dontask']) {
      assert.deepEqual(permColors[p], permColors.workspace, `${p} permission pill matches Workspace`);
    }
    assert.equal(permColors.reads.color, modeColors.recColor, 'Auto-Read text color matches Recommended green');
    assert.notEqual(permColors.reads.color, permColors.workspace.color, 'Auto-Read differs from Workspace red');
    assert.notEqual(permColors.reads.bg, permColors.workspace.bg, 'Auto-Read bg differs from Workspace bg');

    // 3. Ctrl+F on empty home (Find in page): typing character by character keeps focus and never matches inside #find-q.
    await key('keyDown', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    await key('keyUp', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    const opened = await evalJs(`({ bar: !!document.querySelector('#find-bar'), isChat: document.querySelector('#find-bar')?.classList.contains('chat'), active: document.activeElement?.id })`);
    assert.equal(opened.bar, true);
    assert.equal(opened.isChat, false);
    assert.equal(opened.active, 'find-q');

    for (let i = 1; i <= 3; i++) {
      await typeText('e');
      const st = await evalJs(`(() => { const q = document.querySelector('#find-q'); return { active: document.activeElement?.id, val: q?.value, start: q?.selectionStart, end: q?.selectionEnd, cnt: document.querySelector('#find-n')?.textContent }; })()`);
      assert.equal(st.active, 'find-q', `focus stayed in #find-q after ${i} letter(s)`);
      assert.equal(st.val, 'e'.repeat(i), `value accumulated to ${'e'.repeat(i)}`);
      assert.equal(st.start, i);
      assert.equal(st.end, i);
      if (i === 3) assert.equal(st.cnt, 'No results', 'query inside #find-q must not match itself');
    }

    // Clear and type a word that exists on the page ("Agent") letter by letter.
    await evalJs(`(() => { const q = document.querySelector('#find-q'); q.value = ''; q.dispatchEvent(new Event('input')); q.focus(); })()`);
    await typeText('Agent');
    const foundPage = await evalJs(`(() => { const q = document.querySelector('#find-q'); return { active: document.activeElement?.id, val: q?.value, cnt: document.querySelector('#find-n')?.textContent, hl: window.CSS?.highlights?.get('chat-find')?.size || 0 }; })()`);
    assert.equal(foundPage.active, 'find-q');
    assert.equal(foundPage.val, 'Agent');
    assert.match(foundPage.cnt, /^1\/\d+$/);
    assert.ok(foundPage.hl >= 1);

    await key('keyDown', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await key('keyUp', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evalJs(`!!document.querySelector('#find-bar')`), false);
    assert.equal(await evalJs(`!!window.CSS?.highlights?.has('chat-find')`), false);

    // 4. Ctrl+F inside a modal (Settings): stays focused while typing and Esc closes find bar without closing modal.
    await evalJs(`document.querySelector('#open-settings').click()`);
    await sleep(150);
    await key('keyDown', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    await key('keyUp', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    await typeText('Language');
    const foundModal = await evalJs(`(() => ({ active: document.activeElement?.id, val: document.querySelector('#find-q')?.value, cnt: document.querySelector('#find-n')?.textContent }))()`);
    assert.equal(foundModal.active, 'find-q');
    assert.equal(foundModal.val, 'Language');
    assert.match(foundModal.cnt, /^1\/\d+$/);
    await key('keyDown', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await key('keyUp', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    const afterEsc = await evalJs(`({ bar: !!document.querySelector('#find-bar'), modalOpen: !document.querySelector('#modal-backdrop').classList.contains('hidden') })`);
    assert.equal(afterEsc.bar, false, 'Esc closed find bar');
    assert.equal(afterEsc.modalOpen, true, 'Esc in find bar left modal open');
    await evalJs(`document.querySelector('#modal-backdrop').click()`);
    for (let i = 0; i < 30; i++) {
      if (await evalJs(`document.querySelector('#modal-backdrop').classList.contains('hidden')`)) break;
      await sleep(50);
    }

    // Ctrl+F in the moment a dialog opens (it puts the cursor in its first field a little later): the find bar keeps what you type.
    const closeDialog = async () => { await evalJs(`document.querySelector('#modal-backdrop').click()`); for (let i = 0; i < 200 && !(await evalJs(`document.querySelector('#modal-backdrop').classList.contains('hidden')`)); i++) await sleep(50); }; // (Settings saves first)
    const at = `({ active: document.activeElement?.id, find: document.querySelector('#find-q')?.value, field: document.querySelector('#s-find')?.value, inDialog: !!document.activeElement?.closest('#modal') })`;
    await evalJs(`(() => { document.querySelector('#open-settings').click(); window.comedyFind(); })()`);
    await sleep(150); await typeText('abc');
    assert.deepEqual(await evalJs(at), { active: 'find-q', find: 'abc', field: '', inDialog: false });
    // The dialog drawn again (another tab) while you are in the find bar: still yours.
    await evalJs(`document.querySelector('#modal [data-tab="permissions"]').click()`);
    for (let i = 0; i < 40 && !(await evalJs(`!!document.querySelector('#modal [data-tab="permissions"].on')`)); i++) await sleep(50);
    await sleep(150); await typeText('d');
    assert.deepEqual(await evalJs(at), { active: 'find-q', find: 'abcd', field: '', inDialog: false });
    // A dialog opened with the cursor in the find bar takes it, as from anywhere else.
    await closeDialog();
    await evalJs(`(() => { document.querySelector('#find-q').focus(); document.querySelector('#open-settings').click(); })()`);
    for (let i = 0; i < 100 && (await evalJs(at)).active !== 's-find'; i++) await sleep(50); // (first the dialog itself has it, its field a little later)
    assert.deepEqual(await evalJs(`document.activeElement?.id`), 's-find');
    await evalJs(`document.querySelector('#find-bar [data-find=close]').click()`); await closeDialog();

    // 5. Ctrl+F in a chat with messages (Find in this chat): typing works and Enter/Shift+Enter step through matches.
    await evalJs(`document.querySelector('.session-item[data-id="chat-find-test"]').click()`);
    for (let i = 0; i < 300; i++) { // (a busy PC takes a while to draw a chat)
      if (await evalJs(`document.querySelectorAll('#messages .msg').length >= 2`)) break;
      await sleep(50);
    }
    await key('keyDown', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    await key('keyUp', { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 });
    await typeText('pineapple');
    const chatSt1 = await evalJs(`({ isChat: document.querySelector('#find-bar')?.classList.contains('chat'), active: document.activeElement?.id, val: document.querySelector('#find-q')?.value, cnt: document.querySelector('#find-n')?.textContent, msgs: document.querySelectorAll('#messages .msg').length, modalHidden: document.querySelector('#modal-backdrop').classList.contains('hidden') })`);
    assert.equal(chatSt1.isChat, true, `expected chat find bar, got ${JSON.stringify(chatSt1)}`);
    assert.equal(chatSt1.active, 'find-q');
    assert.equal(chatSt1.val, 'pineapple');
    assert.equal(chatSt1.cnt, '1/2');
    await key('keyDown', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await key('keyUp', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await evalJs(`document.querySelector('#find-n')?.textContent`), '2/2');
    await key('keyDown', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8 });
    await key('keyUp', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8 });
    assert.equal(await evalJs(`document.querySelector('#find-n')?.textContent`), '1/2');
  } finally {
    try { cdp?.close(); } catch { /* ignore */ }
    try { browser?.kill(); } catch { /* ignore */ }
    try { srv.kill(); } catch { /* ignore */ }
    await sleep(300);
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* held */ }
  }
});
