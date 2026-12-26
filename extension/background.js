// Comedy Harness Bridge: the app's way into this browser. It talks only to the app's native messaging host
// (com.comedy.harness, set up from the app's Settings → Desktop), which passes the app's requests on; the app asks
// the user before each one. Pausing in the toolbar popup refuses every request until resumed.
// Requests: { id, action, args }; answers: { id, ok, value } or { id, ok: false, error }.
// The popup's Open app goes through the same host ({ type: 'open' }), which brings the app up. Pausing does not stop
// it: the user clicks it themselves.
const HOST = 'com.comedy.harness';
let port = null;
let retry = 1000;
let lastAction = '';

const badge = (text, color) => { chrome.action.setBadgeText({ text }); if (color) chrome.action.setBadgeBackgroundColor({ color }); };
const paused = async () => !!(await chrome.storage.local.get('paused')).paused;

function connect() {
  if (port) return;
  let p;
  try { p = chrome.runtime.connectNative(HOST); } catch { port = null; later(); return; }
  port = p;
  p.onMessage.addListener((m) => {
    if (m?.type === 'open') { const w = calls.get(m.rid); if (w) { calls.delete(m.rid); w(m); } return; }
    // A newer copy of this extension is on disk (the app was updated): reload into it, once per version.
    if (m?.type === 'reload') { chrome.storage.local.get('reloadedFor').then((x) => { if (x.reloadedFor === m.version) return; chrome.storage.local.set({ reloadedFor: m.version }).then(() => chrome.runtime.reload()); }); return; }
    handle(m).then((r) => { try { p.postMessage(r); } catch { /* the host went away */ } });
  });
  p.onDisconnect.addListener(() => {
    if (/host not found/i.test(chrome.runtime.lastError?.message || '')) leaveIfRemoved();
    if (port === p) {
      port = null;
      // Calls waiting on this port will never get an answer now: tell Open app at once (offline) and clear their
      // timers, instead of leaving the button disabled until the 15 s timeout runs out.
      for (const w of calls.values()) w({ ok: false, error: 'offline' });
      calls.clear();
    }
    badge('', null);
    chrome.storage.session.set({ connected: false });
    later();
  });
  try {
    p.postMessage({ type: 'hello', version: chrome.runtime.getManifest().version, browser: navigator.userAgent, brands: (navigator.userAgentData?.brands || []).map((b) => b.brand) });
    chrome.storage.session.set({ connected: true });
    retry = 1000;
  } catch { port = null; later(); }
}
// Your Browser was removed (in the app or the terminal, or the app was uninstalled): the helper isn't registered any more,
// and this extension's own folder is gone. A browser that is open would keep it in its list, doing nothing, until it is
// restarted, so the extension uninstalls itself. (A browser that was closed finds no folder and drops it by itself.)
async function leaveIfRemoved() {
  const there = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then((r) => r.ok, () => false);
  if (!there) await chrome.management.uninstallSelf().catch(() => { /* one that an administrator keeps stays */ });
}
function later() { setTimeout(connect, retry); retry = Math.min(retry * 2, 60000); }
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);
chrome.alarms.create('bridge', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => connect());
// The popup's Open app, through the host (lib/bridgehost.mjs openApp): { type: 'open', rid } and its answer. The
// browser version of the app has no window of its own: its page opens here, in its own tab when one is open already.
const calls = new Map();
let rid = 0;
function openApp() {
  return new Promise((resolve) => {
    if (!port) { resolve({ ok: false, error: 'offline' }); return; }
    const id = `o${++rid}`;
    const timer = setTimeout(() => { calls.delete(id); resolve({ ok: false, error: 'timeout' }); }, 15000);
    calls.set(id, (m) => { clearTimeout(timer); resolve(m); });
    try { port.postMessage({ type: 'open', rid: id }); } catch (e) { clearTimeout(timer); calls.delete(id); resolve({ ok: false, error: String(e?.message || e) }); }
  }).then(async (r) => {
    if (r.ok && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(r.url || '')) {
      const [t] = await chrome.tabs.query({ url: `${r.url}*` });
      if (t) { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } else await chrome.tabs.create({ url: r.url });
    }
    return { ok: !!r.ok, error: r.error || '' };
  });
}
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m?.type === 'open') { if (!port) connect(); openApp().then(reply); return true; }
  if (m?.type === 'status') { chrome.storage.local.get('paused').then((p) => reply({ connected: !!port, paused: !!p.paused, lastAction })); return true; }
  if (m?.type === 'pause') { chrome.storage.local.set({ paused: !!m.paused }).then(() => reply(true)); return true; }
  return false;
});
connect();

async function handle(m) {
  if (!m || m.id == null) return { id: null, ok: false, error: 'bad request' };
  if (await paused()) return { id: m.id, ok: false, error: 'The user paused Comedy Harness Bridge in the browser.' };
  lastAction = `${m.action} ${new Date().toLocaleTimeString()}`;
  badge('AI', '#e84a5f');
  try { return { id: m.id, ok: true, value: await run(String(m.action || ''), m.args || {}) }; }
  catch (e) { return { id: m.id, ok: false, error: String(e?.message || e) }; }
  finally { badge('', null); }
}

async function tabOf(args) {
  if (args.tab != null && args.tab !== '') return chrome.tabs.get(Number(args.tab));
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) throw new Error('There is no open tab.');
  return t;
}
const brief = (t) => ({ tab: t.id, title: t.title || '', url: t.url || '', active: !!t.active });
// A tab's next finished load (or the time limit).
function loaded(tabId, ms = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(timer); chrome.tabs.onUpdated.removeListener(on); chrome.tabs.get(tabId).then((t) => resolve(brief(t)), () => resolve({ tab: tabId })); };
    const on = (id, info) => { if (id === tabId && info.status === 'complete') end(); };
    const timer = setTimeout(end, ms);
    chrome.tabs.onUpdated.addListener(on);
  });
}
const okUrl = (u) => { const s = String(u || ''); if (!/^https?:\/\//i.test(s)) throw new Error('Only http and https addresses.'); return s; };
async function inPage(tabId, func, args = []) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  if (r?.result?.error) throw new Error(r.result.error);
  if (r?.result == null) throw new Error('It did not work on this page.'); // (an error in the page comes back as nothing)
  return r.result;
}

async function run(action, args) {
  if (action === 'tabs') return (await chrome.tabs.query({})).slice(0, 100).map(brief);
  if (action === 'open') { const t = await chrome.tabs.create({ url: okUrl(args.url), active: args.active !== false }); return loaded(t.id); }
  if (action === 'navigate') { const t = await tabOf(args); const wait = loaded(t.id); await chrome.tabs.update(t.id, { url: okUrl(args.url) }); return wait; }
  if (action === 'back') {
    // The page goes back itself: tabs.goBack passes over every page that was left without a click of the user's own, so
    // after the AI's clicks it finds none. It is for pages that scripts can't reach.
    const t = await tabOf(args); const wait = loaded(t.id, 8000);
    let none = false;
    await inPage(t.id, () => { if (history.length < 2) return { none: true }; history.back(); return {}; }).then((r) => { none = !!r.none; }, () => chrome.tabs.goBack(t.id));
    if (none) throw new Error('There is no page to go back to in this tab.');
    return wait;
  }
  if (action === 'close') { const t = await tabOf(args); await chrome.tabs.remove(t.id); return { closed: t.id }; }
  if (action === 'read') { const t = await tabOf(args); return { tab: t.id, ...(await inPage(t.id, readPage, [Math.min(Number(args.max) || 12000, 40000)])) }; }
  if (action === 'click' || action === 'type') {
    const t = await tabOf(args);
    const r = await inPage(t.id, actOn, [action, { index: args.index ?? null, selector: args.selector || '', text: args.target_text || '' }, String(args.text ?? ''), !!args.submit]);
    await new Promise((res) => setTimeout(res, 600));
    const now = await chrome.tabs.get(t.id);
    if (now.status === 'loading') return { ...r, page: await loaded(t.id, 15000) };
    return { ...r, page: brief(now) };
  }
  if (action === 'scroll') { const t = await tabOf(args); return inPage(t.id, (dy) => { window.scrollBy(0, dy); return { y: Math.round(scrollY), height: document.documentElement.scrollHeight }; }, [Number(args.amount) || 600]); }
  if (action === 'screenshot') {
    const t = await tabOf(args);
    await chrome.tabs.update(t.id, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
    await new Promise((res) => setTimeout(res, 300));
    return { tab: t.id, image: await chrome.tabs.captureVisibleTab(t.windowId, { format: 'jpeg', quality: 70 }) };
  }
  if (action === 'eval') {
    const t = await tabOf(args);
    const target = { tabId: t.id };
    await chrome.debugger.attach(target, '1.3');
    try {
      const r = await chrome.debugger.sendCommand(target, 'Runtime.evaluate', { expression: String(args.code || ''), returnByValue: true, awaitPromise: true, timeout: 10000 });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'error');
      const v = r.result?.value;
      return { value: v === undefined ? (r.result?.description || r.result?.type) : v };
    } finally { await chrome.debugger.detach(target).catch(() => {}); }
  }
  throw new Error(`Unknown action "${action}". Actions: tabs, open, navigate, back, read, click, type, scroll, screenshot, eval, close.`);
}

// --- these two run inside the page
function readPage(max) {
  const shown = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  document.querySelectorAll('[data-comedy-i]').forEach((e) => e.removeAttribute('data-comedy-i'));
  const els = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [contenteditable=""], [contenteditable=true], summary')].filter(shown).slice(0, 300);
  const lines = els.map((el, i) => {
    el.setAttribute('data-comedy-i', String(i));
    const tag = el.tagName.toLowerCase();
    const type = tag === 'input' ? `:${el.type}` : '';
    const val = tag === 'input' && ['submit', 'button', 'reset'].includes(el.type) ? el.value : '';
    const label = (el.getAttribute('aria-label') || el.innerText || val || el.placeholder || el.title || el.name || el.getAttribute('href') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `[${i}] ${tag}${type} ${label}`;
  });
  return { title: document.title, url: location.href, text: (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').slice(0, max), elements: lines.join('\n') };
}
function actOn(kind, t, text, submit) {
  const typable = (e) => e.isContentEditable || ['TEXTAREA', 'SELECT'].includes(e.tagName) || (e.tagName === 'INPUT' && !/^(?:button|submit|reset|image|checkbox|radio|file|hidden)$/.test(e.type));
  const field = (e) => (kind === 'type' && e?.tagName === 'LABEL' && e.control) || e; // the words beside a field mean the field
  let el = null;
  if (t.index != null) el = document.querySelector(`[data-comedy-i="${Number(t.index)}"]`);
  else if (t.selector) { try { el = document.querySelector(t.selector); } catch { return { error: 'That is not a valid CSS selector.' }; } }
  else if (t.text) { const want = String(t.text).toLowerCase(); const all = [...document.querySelectorAll('a, button, input, textarea, select, [role=button], [role=link], [role=tab], label, summary, [contenteditable=""], [contenteditable=true]')].filter((e) => [e.innerText, e.value, e.getAttribute('aria-label'), e.placeholder].some((x) => String(x || '').trim().toLowerCase().includes(want))); el = (kind === 'type' && all.map(field).find(typable)) || all[0]; }
  el = field(el);
  if (!el) return { error: 'No such element on the page (read the page again for fresh numbers).' };
  const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.innerText || el.placeholder || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 60)}"`;
  el.scrollIntoView({ block: 'center' });
  if (kind === 'click') { el.click(); return { done: `clicked ${name}` }; }
  // (with "show password" on, a password field is an ordinary one: its name still says what it is)
  if (el.type === 'password' || (el.tagName === 'INPUT' && /passw(?:or)?d|pwd/i.test(`${el.autocomplete} ${el.name} ${el.id}`))) return { error: 'Passwords are typed by the user, not by the AI.' };
  if (!typable(el)) return { error: `${name} is not a field to type into.` };
  el.focus();
  if (el.tagName === 'SELECT') {
    const all = [...el.options]; const want = text.trim().toLowerCase();
    const hit = all.find((o) => o.value === text) || all.find((o) => o.text.trim().toLowerCase() === want) || (want && all.find((o) => o.text.toLowerCase().includes(want)));
    if (!hit) return { error: `There is no such choice. The choices: ${all.slice(0, 60).map((o) => o.text.trim()).join(', ')}` };
    el.selectedIndex = all.indexOf(hit);
    for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  } else if (el.isContentEditable) { el.textContent = text; el.dispatchEvent(new InputEvent('input', { bubbles: true })); }
  else {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (submit) {
    if (el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
    else for (const type of ['keydown', 'keyup']) el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  }
  return { done: `typed into ${name}${submit ? ' and sent it' : ''}` };
}
