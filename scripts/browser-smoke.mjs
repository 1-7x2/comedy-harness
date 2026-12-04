// A real Electron smoke test for the browser engine (electron/browser.js + lib/browserops.js). Run it with:
//   "node_modules\electron\dist\electron.exe" scripts\browser-smoke.mjs
// It serves a local test page (links, buttons, a React-style controlled input, a <select>, a checkbox, a long page,
// a confirm() dialog, a console.log, a fetch, a target=_blank link), drives EVERY op through the engine on a hidden
// window and a throwaway partition, prints PASS/FAIL per op, and exits 0 only when all pass. Not packaged.
import { app, BrowserWindow } from 'electron';
import http from 'node:http';
import { setupBrowser } from '../electron/browser.js';

app.disableHardwareAcceleration();

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Smoke Test Page</title></head><body>
<h1>Smoke Test</h1>
<p id="intro">A page for exercising the browser engine.</p>
<a id="link2" href="/page2">Go to page two</a>
<a id="popup" href="/popup" target="_blank">Open popup</a>
<button id="btn" onclick="document.getElementById('out').textContent='clicked'">Press me</button>
<button id="dlg" onclick="setTimeout(function(){ window.__confirmed = confirm('Proceed?'); document.getElementById('dialog-result').textContent=String(window.__confirmed); },0)">Confirm</button>
<input id="controlled" placeholder="Type here">
<div id="mirror"></div>
<select id="country"><option value="us">United States</option><option value="id">Indonesia</option><option value="jp">Japan</option></select>
<input type="checkbox" id="remember">
<div id="out"></div>
<div id="dialog-result"></div>
<div style="height:4000px">spacer</div>
<div id="bottom">The bottom of the page.</div>
<script>
  console.log('hello from the smoke page');
  fetch('/ping').catch(function(){});
  window.__lastKey = null;
  addEventListener('keydown', function(e){ window.__lastKey = e.key; });
  var state = '';
  var input = document.getElementById('controlled');
  var mirror = document.getElementById('mirror');
  input.addEventListener('input', function(){ state = input.value; mirror.textContent = state; });
  setInterval(function(){ if (input.value !== state) input.value = state; }, 50);
</script>
</body></html>`;

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (u === '/ping') { res.setHeader('content-type', 'text/plain'); return res.end('pong'); }
  if (u === '/page2') return res.end('<!doctype html><title>Page Two</title><h1>Page Two</h1><a href="/">Back home</a>');
  if (u === '/popup') return res.end('<!doctype html><title>Popup</title><h1>Popup Page</h1>');
  res.end(PAGE);
});

let failures = 0;
const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
async function check(name, fn) {
  try { await fn(); console.log(`PASS ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}: ${e?.message || e}`); }
}

const chat = 'smoke';
let engine; let base;
const op = (name, args = {}, opts = {}) => engine.op(chat, name, args, { by: 'ai', ...opts });
const ev = async (js) => (await op('evaluate', { js })).text;
const activeTab = () => engine.state(chat).tabs.find((t) => t.id === engine.state(chat).active);
const refOf = (snap, role, name) => {
  const m = snap.match(new RegExp(`${role} "${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" \\[ref=(e\\d+)\\]`));
  assert(m, `no ${role} "${name}" ref in snapshot`);
  return m[1];
};

const appWindows = new Set();

async function run() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  global.electronBrowserBlocked = () => ''; // the smoke page is a local server the engine may open
  engine = setupBrowser({ appWindows, partition: 'comedy-smoke-throwaway' });

  await check('open + navigate', async () => {
    const r = await op('open', { url: `${base}/` });
    assert(r.ok && r.tab === 't1', 'open did not create t1');
    assert(r.snapshot && r.snapshot.includes('heading "Smoke Test"'), 'snapshot missing heading');
    assert(activeTab().url === `${base}/`, `url is ${activeTab().url}`);
  });

  let snap;
  await check('snapshot + refs', async () => {
    const r = await op('snapshot');
    snap = r.snapshot;
    assert(snap.includes('link "Go to page two" [ref='), 'link ref missing');
    assert(snap.includes('textbox "Type here" [ref='), 'textbox ref missing (placeholder name)');
    assert(snap.includes('button "Press me" [ref='), 'button ref missing');
    assert(snap.includes('checkbox "Remember me"') || snap.includes('checkbox ""'), 'checkbox missing');
  });

  await check('find', async () => {
    const r = await op('find', { query: 'press me' });
    assert(r.text.includes('button "Press me"'), 'find did not match the button');
  });

  await check('click by ref (real mouse)', async () => {
    const ref = refOf(snap, 'button', 'Press me');
    await op('click', { ref });
    assert((await ev(`document.getElementById('out').textContent`)).includes('clicked'), 'button click did not run');
  });

  await check('click by CSS selector', async () => {
    await op('navigate', { url: `${base}/` });
    await op('click', { target: '#btn' });
    assert((await ev(`document.getElementById('out').textContent`)).includes('clicked'), 'CSS click failed');
  });

  await check('click by visible text', async () => {
    await op('navigate', { url: `${base}/` });
    await op('click', { target: 'Press me' });
    assert((await ev(`document.getElementById('out').textContent`)).includes('clicked'), 'text click failed');
  });

  await check('legacy "[n]" target uses ONE numbering', async () => {
    await op('navigate', { url: `${base}/` });
    const s = (await op('snapshot')).snapshot;
    // The third interactive ref is the "Press me" button (link, link, button…), not a link-then-button index.
    const third = s.match(/- (?:link|button|textbox|combobox|checkbox)[^\n]*\[ref=e3\]/)[0];
    assert(third.includes('button "Press me"'), `e3 is not the button: ${third}`);
    await op('click', { target: '[3]' });
    assert((await ev(`document.getElementById('out').textContent`)).includes('clicked'), '[3] click failed');
  });

  await check('type into a React-style controlled input', async () => {
    await op('navigate', { url: `${base}/` });
    await op('type', { target: '#controlled', text: 'hello react' });
    await new Promise((r) => setTimeout(r, 120)); // let the controlled input's revert tick run
    assert((await ev(`document.getElementById('controlled').value`)).includes('hello react'), 'input value not kept');
    assert((await ev(`document.getElementById('mirror').textContent`)).includes('hello react'), 'input event never fired (React would ignore it)');
  });

  await check('press keys', async () => {
    await op('press', { key: 'ArrowDown' });
    assert((await ev(`window.__lastKey`)).includes('ArrowDown'), 'ArrowDown not received');
    await op('press', { key: 'Enter' });
    assert((await ev(`window.__lastKey`)).includes('Enter'), 'Enter not received');
    await op('press', { key: 'Control+A' });
    assert((await ev(`window.__lastKey`)).includes('a'), 'Control+A not received');
  });

  await check('select', async () => {
    await op('select', { target: '#country', value: 'id' });
    assert((await ev(`document.getElementById('country').value`)).includes('id'), 'select value not set');
    await op('select', { target: '#country', label: 'Japan' });
    assert((await ev(`document.getElementById('country').value`)).includes('jp'), 'select by label failed');
  });

  await check('check', async () => {
    await op('check', { target: '#remember', checked: true });
    assert((await ev(`document.getElementById('remember').checked`)).includes('true'), 'checkbox not checked');
    await op('check', { target: '#remember', checked: false });
    assert((await ev(`document.getElementById('remember').checked`)).includes('false'), 'checkbox not unchecked');
  });

  await check('scroll', async () => {
    await op('scroll', { direction: 'down', amount: 1200 });
    assert((await ev(`window.scrollY > 0`)).includes('true'), 'page did not scroll');
    await op('scroll', { target: '#bottom' });
    assert((await ev(`window.scrollY > 1000`)).includes('true'), 'scroll into view failed');
  });

  await check('wait', async () => {
    const r = await op('wait', { selector: '#bottom', timeout_ms: 3000 });
    assert(r.text.includes('found'), 'wait selector not met');
    const ms = await op('wait', { ms: 60 });
    assert(ms.text.includes('60 ms'), 'wait ms failed');
    const missing = await op('wait', { text: 'never appears xyz', timeout_ms: 200 });
    assert(missing.text.includes('not found'), 'wait timeout should report not found');
  });

  await check('hover', async () => {
    const r = await op('hover', { target: '#btn' });
    assert(r.ok, 'hover failed');
  });

  await check('screenshot (viewport + full)', async () => {
    const r = await op('screenshot');
    assert(r.screenshot && r.screenshot.startsWith('data:image/jpeg;base64,'), 'no JPEG data URL');
    const full = await op('screenshot', { full: true });
    assert(full.screenshot && full.screenshot.length > r.screenshot.length, 'full page shot not larger');
  });

  await check('extract', async () => {
    const r = await op('extract');
    assert(r.text.includes('A page for exercising the browser engine.'), 'extract missing main text');
  });

  await check('evaluate', async () => {
    const r = await op('evaluate', { js: '6 * 7' });
    assert(r.text.includes('42'), 'evaluate result wrong');
  });

  await check('console log captured', async () => {
    await op('navigate', { url: `${base}/` });
    await new Promise((r) => setTimeout(r, 300));
    const r = await op('console');
    assert(r.text.includes('hello from the smoke page'), 'console.log not captured');
  });

  await check('network log captured', async () => {
    const r = await op('network');
    assert(r.text.includes('/ping'), 'fetch request not captured');
  });

  await check('dialog (confirm)', async () => {
    await op('navigate', { url: `${base}/` });
    const clicked = await op('click', { target: '#dlg' });
    assert(/dialog is open/i.test(clicked.text), `click did not report the dialog: ${clicked.text}`);
    await op('dialog', { accept: true });
    await new Promise((r) => setTimeout(r, 100));
    assert((await ev(`window.__confirmed === true`)).includes('true'), 'confirm was not accepted');
  });

  await check('stale ref fails closed', async () => {
    await op('navigate', { url: `${base}/` });
    const s = (await op('snapshot')).snapshot;
    const ref = refOf(s, 'button', 'Press me');
    await op('navigate', { url: `${base}/page2` }); // refs expire on navigation
    let threw = false;
    try { await op('click', { ref }); } catch { threw = true; }
    assert(threw, 'a stale ref should error after navigation');
  });

  await check('tabs: open / focus / close', async () => {
    await op('navigate', { url: `${base}/` });
    const opened = await op('open', { url: `${base}/page2` });
    assert(opened.tab === 't2', 'second tab not t2');
    assert(engine.state(chat).tabs.length === 2, 'expected 2 tabs');
    await op('focus', { tab: 't1' });
    assert(engine.state(chat).active === 't1', 'focus did not switch active');
    await op('close', { tab: 't2' });
    assert(engine.state(chat).tabs.length === 1, 'close did not remove the tab');
  });

  await check('popup opens a new tab in the same chat', async () => {
    await op('navigate', { url: `${base}/` });
    const before = engine.state(chat).tabs.length;
    await op('click', { target: '#popup' });
    await new Promise((r) => setTimeout(r, 500));
    assert(engine.state(chat).tabs.length === before + 1, 'target=_blank did not open a new tab');
    const popup = engine.state(chat).tabs.find((t) => t.url.includes('/popup'));
    assert(popup, 'popup tab not at /popup');
    await op('close', { tab: popup.id });
  });

  await check('back / forward / reload / stop', async () => {
    await op('focus', { tab: 't1' });
    await op('navigate', { url: `${base}/` });
    await op('navigate', { url: `${base}/page2` });
    await op('back');
    assert(activeTab().url === `${base}/`, `back landed on ${activeTab().url}`);
    await op('forward');
    assert(activeTab().url === `${base}/page2`, 'forward failed');
    await op('reload');
    assert(activeTab().url === `${base}/page2`, 'reload changed url');
    const stopped = await op('stop');
    assert(stopped.ok, 'stop failed');
  });

  await check('driving flag set during an AI op', async () => {
    await op('navigate', { url: `${base}/` });
    assert(activeTab().driving === true, 'driving not true right after an AI op');
  });

  await check('clearData (user op)', async () => {
    const r = await engine.op(chat, 'clearData', {}, { by: 'user' });
    assert(r.ok, 'clearData failed');
    let threw = false;
    try { await op('clearData'); } catch { threw = true; }
    assert(threw, 'clearData must be user-only');
  });

  await check('legacyState keeps the old browserView shape + chatId/tab/tabs', async () => {
    await op('navigate', { url: `${base}/` });
    const ls = await engine.legacyState(chat);
    assert(ls.engine === 'electron' && ls.chatId === chat && ls.tab === 't1', 'legacyState identity wrong');
    assert(Array.isArray(ls.links) && Array.isArray(ls.inputs) && Array.isArray(ls.buttons) && Array.isArray(ls.tabs), 'legacy arrays missing');
    assert(typeof ls.text === 'string' && ls.url === `${base}/`, 'legacy text/url wrong');
    assert(ls.links.some((l) => l.href.includes('/page2')), 'legacy links not populated');
  });

  await check('compat shim electronBrowserInteract', async () => {
    const r = await global.electronBrowserInteract('navigate', { url: `${base}/` }, chat);
    assert(r.engine === 'electron' && r.url === `${base}/`, 'shim navigate shape wrong');
    assert(Array.isArray(r.links) && Array.isArray(r.buttons), 'shim missing legacy arrays');
    const logs = global.electronBrowserLogs('console', chat);
    assert(Array.isArray(logs), 'shim logs not an array');
  });

  await check('frame() returns a JPEG buffer', async () => {
    const buf = await engine.frame(chat, '');
    assert(Buffer.isBuffer(buf) && buf[0] === 0xff && buf[1] === 0xd8, 'frame is not a JPEG');
  });

  await check('input() forwards a click', async () => {
    await op('navigate', { url: `${base}/` });
    const r = await engine.input(chat, '', { type: 'click', x: 5, y: 5 });
    assert(r.ok, 'input click failed');
  });

  await check('typing in a tab shown in the app leaves the keyboard with the app', async () => {
    // An "app" window parked off screen like the host, so the test never takes the keyboard from the person.
    const win = new BrowserWindow({ width: 900, height: 700, x: -32000, y: -32000, show: false, skipTaskbar: true, webPreferences: { sandbox: true } });
    appWindows.add(win);
    await win.loadURL('data:text/html,<textarea id=box autofocus></textarea>');
    win.showInactive();
    win.webContents.focus();
    await op('navigate', { url: `${base}/` });
    assert(engine.placeView(win, chat, { x: 0, y: 100, width: 900, height: 600 }), 'placeView failed');
    const before = win.webContents.isFocused();
    await op('type', { target: '#controlled', text: 'shown tab' });
    assert((await ev(`document.getElementById('controlled').value`)).includes('shown tab'), 'typing into a shown tab failed');
    if (before) assert(win.webContents.isFocused(), 'the AI took the keyboard from the app');
    else console.log('  (note: an inactive window held no focus here, so only the typing part was checked)');
    engine.releaseWindow(win); appWindows.delete(win); win.destroy();
  });

  await check("dropChat closes a deleted chat's tabs", async () => {
    await engine.op('gone-chat', 'open', { url: `${base}/` });
    assert(engine.state('gone-chat').tabs.length === 1, 'no tab to drop');
    engine.dropChat('gone-chat');
    assert(engine.state('gone-chat').tabs.length === 0, 'tabs survived dropChat');
  });

  engine.destroy();
  server.close();
  console.log(failures ? `\nSMOKE FAILED (${failures} failing)` : '\nSMOKE OK (all ops passed)');
  app.quit();
  process.exit(failures ? 1 : 0);
}

app.whenReady().then(run).catch((e) => { console.error('SMOKE ERROR', e); process.exit(1); });
