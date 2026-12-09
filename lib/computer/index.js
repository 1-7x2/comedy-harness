// Computer use: any model in Comedy Harness (cloud or local, every mode that has tools, helpers and the CLI) sees and
// drives the user's desktop through one tool, `computer` (Windows: helper.cs; macOS and Linux: backends/darwin.js and
// backends/linux.js, roadmap Later 1).
//
// The hands are a small native helper (helper.cs + overlay.cs, built once with Windows' own C# compiler by build.js
// and spoken to over JSON lines by client.js). This file is the judgement around them:
//   - one session at a time (there is one mouse): the bar at the top of the screen says the AI is working, with Pause,
//     Take over and Stop; Esc stops; the user's own mouse or keyboard pauses the AI on the spot (a take-over);
//   - coordinates in "screen units": the pixels of the AI's full-screen screenshot (at most 1280×800), mapped to the
//     physical pixels of the display, so a model clicks exactly what it saw;
//   - after every action it waits until the screen settles and compares it with how it was, then shows the model only
//     what changed: a close-up of the changed area, the whole screen when much changed or a window opened, or no picture
//     when nothing changed (so models look exactly when it helps, like a person glancing at what their click did);
//   - zoom (any area, up to 4× with pixel-exact magnification) and measure (exact margins of what is inside an area, in
//     physical pixels) for checking centring, alignment and small UI bugs;
//   - find and elements read the UI as text (UI Automation, with Windows' text recognition as the fallback), so models
//     that cannot see images can still work, and every model can click by element instead of by guess;
//   - a ripple shows where the AI is about to click; Comedy Harness's own window becomes a small corner window while the
//     AI works (on top for the user, left out of the AI's screenshots, moving aside from its clicks; minimised without
//     the desktop app) and comes back as it was when the AI is done.
import {
  BACKEND_CONTRACT_VERSION,
  CORE_COMMANDS,
  OVERLAY_COMMANDS,
  REQUIRED_COMMANDS,
  BACKEND_EVENTS,
  CAPABILITY_KEYS,
  validateBackendAdapter,
  assertBackendAdapter,
  validateBackendHandle,
  assertBackendHandle,
  createUnsupportedOsError,
} from './contract.js';
import { getBackend, registerBackend, listBackends, backendStatus } from './backends/index.js';

export {
  BACKEND_CONTRACT_VERSION,
  CORE_COMMANDS,
  OVERLAY_COMMANDS,
  REQUIRED_COMMANDS,
  BACKEND_EVENTS,
  CAPABILITY_KEYS,
  validateBackendAdapter,
  assertBackendAdapter,
  validateBackendHandle,
  assertBackendHandle,
  createUnsupportedOsError,
  getBackend,
  registerBackend,
  listBackends,
  backendStatus,
};

export const UNIT_MAX_W = 1280;
export const UNIT_MAX_H = 800;
const THUMB_W = 320; // change detection works on a small grey copy of the screen (6 physical px per thumb px at 1080p)
const IDLE_END_MS = 3 * 60e3; // a session nobody used for this long gives the screen back
const PAUSE_MAX_MS = 10 * 60e3; // the longest an action waits for the user to resume
const HELP_MAX_MS = 15 * 60e3; // ...and for the user to finish what the AI asked for help with
const GRACE_MS = 1500; // after Resume / Done, the user's hand on the mouse is not a take-over yet

// Actions that only look. Approvals let these through where the others ask (public/approval.js has the same list).
export const COMPUTER_READ_ACTIONS = new Set(['screenshot', 'zoom', 'measure', 'find', 'elements', 'windows', 'screens', 'cursor_position', 'wait', 'done']);
export const COMPUTER_ACTIONS = ['screenshot', 'zoom', 'measure', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'move', 'drag', 'scroll', 'type', 'key', 'wait', 'find', 'elements', 'element', 'windows', 'focus_window', 'window', 'open_app', 'screens', 'cursor_position', 'ask_help', 'done'];

// ---- pure helpers (tested in scripts/checks/computer.test.mjs)

// How physical pixels map to screen units on one display.
export function unitScale(width, height) {
  const s = Math.min(1, UNIT_MAX_W / width, UNIT_MAX_H / height);
  return { s, W: Math.round(width * s), H: Math.round(height * s) };
}
// A point in screen units -> physical desktop pixels (the centre of the physical pixels that unit covers).
export function toPhys(screen, s, x, y) {
  const px = Math.min(screen.width - 1, Math.max(0, Math.floor((x + 0.5) / s)));
  const py = Math.min(screen.height - 1, Math.max(0, Math.floor((y + 0.5) / s)));
  return { x: screen.x + px, y: screen.y + py };
}
export const toUnits = (screen, s, px, py) => ({ x: Math.round((px - screen.x) * s), y: Math.round((py - screen.y) * s) });

// [x, y], "x, y", {x, y} -> {x, y} or null.
export function parsePoint(v) {
  if (v == null || v === '') return null;
  let a = v;
  if (typeof v === 'string') a = v.split(/[\s,]+/).filter(Boolean).map(Number);
  else if (!Array.isArray(v) && typeof v === 'object') a = [v.x, v.y];
  if (!Array.isArray(a) || a.length < 2) return null;
  const x = Number(a[0]); const y = Number(a[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
// [x, y, width, height], "x,y,w,h", {x, y, width, height} -> a rectangle or null.
export function parseRegion(v) {
  if (v == null || v === '') return null;
  let a = v;
  if (typeof v === 'string') a = v.split(/[\s,]+/).filter(Boolean).map(Number);
  else if (!Array.isArray(v) && typeof v === 'object') a = [v.x, v.y, v.width ?? v.w, v.height ?? v.h];
  if (!Array.isArray(a) || a.length < 4) return null;
  const [x, y, w, h] = a.map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  return { x, y, width: w, height: h };
}
// "ctrl+s", "ctrl+a backspace", ["alt+tab"] -> chords for the helper.
export function parseKeys(v) {
  const list = Array.isArray(v) ? v.map(String) : String(v ?? '').replace(/\s*\+\s*/g, '+').trim().split(/\s+/);
  return list.map((k) => k.trim().toLowerCase().replace(/\s*\+\s*/g, '+')).filter(Boolean);
}

// Where two grey thumbs differ: how many pixels and the box around them (thumb pixels).
export function diffThumbs(a, b, w, h, threshold = 18) {
  if (!a || !b || a.length !== b.length) return { n: w * h, box: { x: 0, y: 0, width: w, height: h }, all: true };
  let n = 0; let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const d = a[row + x] - b[row + x];
      if (d > threshold || d < -threshold) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return { n, box: n ? { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } : null };
}

// What sits inside an area of a grey picture: its background, the box around everything that is not background, the
// margins on each side and the separate parts along each axis (an icon and its label are two parts).
// corner: pixels this close to two edges at once are ignored (the rounded corners of a button's border).
export function measureGray(g, w, h, { threshold = 26, corner = 0 } = {}) {
  // The background is the commonest grey on the area's edge.
  const hist = new Uint32Array(256);
  const edge = (i) => { hist[g[i]]++; };
  for (let x = 0; x < w; x++) { edge(x); edge((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { edge(y * w); edge(y * w + w - 1); }
  let bg = 0; for (let v = 1; v < 256; v++) if (hist[v] > hist[bg]) bg = v;
  const cols = new Uint32Array(w); const rows = new Uint32Array(h);
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) {
    const yEdge = y < corner || y >= h - corner;
    for (let x = 0; x < w; x++) {
      if (yEdge && (x < corner || x >= w - corner)) continue;
      const d = g[y * w + x] - bg;
      if (d > threshold || d < -threshold) { cols[x]++; rows[y]++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) return { bg, empty: true };
  const runs = (arr, from, to, gap) => {
    const out = []; let s = -1; let lastOn = -1;
    for (let i = from; i <= to; i++) {
      if (arr[i]) { if (s < 0) s = i; lastOn = i; } else if (s >= 0 && i - lastOn >= gap) { out.push([s, lastOn]); s = -1; }
    }
    if (s >= 0) out.push([s, lastOn]);
    return out;
  };
  return {
    bg,
    box: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 },
    margins: { left: x0, right: w - 1 - x1, top: y0, bottom: h - 1 - y1 },
    // Positive: the content sits that many px right of / below the centre.
    offset: { x: ((x0) - (w - 1 - x1)) / 2, y: ((y0) - (h - 1 - y1)) / 2 },
    columns: runs(cols, x0, x1, 4).slice(0, 12),
    rows: runs(rows, y0, y1, 3).slice(0, 12),
  };
}

// measureGray, and when the area is a button or card whose own face fills it (its border at the area's edge), the
// content inside that face, with margins from the face's edges: the label of a button, the icon in a tile.
export function measureInside(g, w, h) {
  const outer = measureGray(g, w, h);
  if (outer.empty) return { outer };
  const m = outer.margins;
  if (Math.max(m.left, m.right, m.top, m.bottom) > 3 || outer.box.width < 12 || outer.box.height < 10) return { outer };
  const face = outer.box; const inset = 2;
  const ix = face.x + inset; const iy = face.y + inset; const iw = face.width - inset * 2; const ih = face.height - inset * 2;
  const sub = new Uint8Array(iw * ih);
  for (let y = 0; y < ih; y++) sub.set(g.subarray((iy + y) * w + ix, (iy + y) * w + ix + iw), y * iw);
  const inner = measureGray(sub, iw, ih, { corner: Math.min(6, iw >> 2, ih >> 2) });
  if (inner.empty) return { outer, face, inner };
  const box = { x: ix + inner.box.x, y: iy + inner.box.y, width: inner.box.width, height: inner.box.height };
  const margins = { left: box.x - face.x, right: face.x + face.width - box.x - box.width, top: box.y - face.y, bottom: face.y + face.height - box.y - box.height };
  return {
    outer,
    face,
    inner: {
      bg: inner.bg, box, margins,
      offset: { x: (margins.left - margins.right) / 2, y: (margins.top - margins.bottom) / 2 },
      columns: inner.columns.map(([a, b]) => [a + ix, b + ix]),
      rows: inner.rows.map(([a, b]) => [a + iy, b + iy]),
    },
  };
}

// The separate places two grey thumbs differ (pixels closer than `gap` belong together), biggest first. A click's
// own change is told apart from a clock ticking or another app redrawing somewhere else on the screen.
export function changeClusters(a, b, w, h, { threshold = 18, gap = 4 } = {}) {
  if (!a || !b || a.length !== b.length) return [{ n: w * h, box: { x: 0, y: 0, width: w, height: h } }];
  const m = new Uint8Array(w * h); let any = 0;
  for (let i = 0; i < m.length; i++) { const d = a[i] - b[i]; if (d > threshold || d < -threshold) { m[i] = 1; any++; } }
  if (!any) return [];
  // Grow every changed pixel by `gap` (rows, then columns), so near pixels touch; then label the touching groups.
  const hz = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) if (m[y * w + x]) last = x; else if (x - last <= gap) hz[y * w + x] = 1;
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) { last = x; hz[y * w + x] = 1; } else if (last - x <= gap) hz[y * w + x] = 1; }
  }
  const grown = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) if (hz[y * w + x]) { last = y; grown[y * w + x] = 1; } else if (y - last <= gap) grown[y * w + x] = 1;
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) if (hz[y * w + x]) last = y; else if (last - y <= gap) grown[y * w + x] = 1;
  }
  const label = new Int32Array(w * h).fill(-1);
  const out = [];
  const stack = [];
  for (let i = 0; i < grown.length; i++) {
    if (!grown[i] || label[i] >= 0) continue;
    const id = out.length; const c = { n: 0, x0: w, y0: h, x1: -1, y1: -1 };
    label[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop(); const x = j % w; const y = (j - x) / w;
      if (m[j]) { c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y; }
      if (x > 0 && grown[j - 1] && label[j - 1] < 0) { label[j - 1] = id; stack.push(j - 1); }
      if (x < w - 1 && grown[j + 1] && label[j + 1] < 0) { label[j + 1] = id; stack.push(j + 1); }
      if (y > 0 && grown[j - w] && label[j - w] < 0) { label[j - w] = id; stack.push(j - w); }
      if (y < h - 1 && grown[j + w] && label[j + w] < 0) { label[j + w] = id; stack.push(j + w); }
    }
    if (c.n) out.push(c);
  }
  return out.map((c) => ({ n: c.n, box: { x: c.x0, y: c.y0, width: c.x1 - c.x0 + 1, height: c.y1 - c.y0 + 1 } })).sort((p, q) => q.n - p.n);
}

// How far apart the ruler's ticks are, in screen units, for about one labelled tick per 90 output pixels.
export function rulerStep(unitsPerPx) {
  const want = unitsPerPx * 90;
  for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500]) if (s >= want) return s;
  return 1000;
}

const clampRect = (r, b) => {
  const x = Math.max(b.x, Math.min(r.x, b.x + b.width - 1)); const y = Math.max(b.y, Math.min(r.y, b.y + b.height - 1));
  const x2 = Math.min(b.x + b.width, Math.max(x + 1, r.x + r.width)); const y2 = Math.min(b.y + b.height, Math.max(y + 1, r.y + r.height));
  return { x, y, width: x2 - x, height: y2 - y };
};
const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal?.aborted) { rej(new Error('stopped')); return; }
  const tm = setTimeout(() => { signal?.removeEventListener?.('abort', ab); res(); }, ms);
  const ab = () => { clearTimeout(tm); rej(new Error('stopped')); };
  signal?.addEventListener?.('abort', ab, { once: true });
});
const q = (s) => `"${String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)}"`;
const fmt = (n) => String(Math.round(n));
// A turn is the user's message the AI is answering (the app and the CLI pass { id, ... }).
const turnKey = (t) => (t && typeof t === 'object' ? String(t.id || '') : String(t || ''));

// ---- the controller

// t: the app's translator (server.js serverT), for the bar. notify(title, body): a desktop notification. selfPids: the
// processes whose windows are Comedy Harness's own (the Electron app), moved out of the way while the AI works.
// dock: the desktop app's corner window (electron/dock.js): the Comedy Harness window in the way becomes a small window
// in a corner, on top and left out of screenshots, instead of being minimised. start: how the helper is started (the
// tests pass a pretend one).
export function createComputer({ t = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i)] ?? '')), notify = () => {}, selfPids = [process.pid], dock = null, start = null, backend = null, platform = process.platform } = {}) {
  let helper = null;
  let starting = null;
  let sess = null; // the one session that drives the mouse
  let idleTimer = null;
  const waiters = new Set();
  const stateListeners = new Set();
  const wake = () => { for (const w of [...waiters]) w(); };
  const emitState = () => { const st = publicState(); for (const fn of stateListeners) try { fn(st); } catch { /* ignore */ } };
  const publicState = () => (sess && !sess.ended ? { active: true, chatId: sess.chatId, state: sess.state, status: sess.status } : { active: false, state: sess?.state === 'stopped' ? 'stopped' : 'idle' });

  async function ensureHelper() {
    if (helper?.alive) return helper;
    if (starting) return starting;
    starting = (async () => {
      let h;
      if (backend) {
        assertBackendAdapter(backend);
        h = await backend.start({ platform });
      } else if (start) {
        h = await start();
      } else {
        const adapter = getBackend(platform);
        h = await adapter.start({ platform });
      }
      assertBackendHandle(h);
      h.on('bar', onBar);
      h.on('bar_hover', (e) => { if (!sess) return; sess.hover = !!e.on; if (!e.on) sess.graceUntil = Math.max(sess.graceUntil, Date.now() + 700); });
      h.on('user_input', onUserInput);
      h.on('user_escape', () => { if (sess && !sess.ended) stop('escape'); });
      helper = h;
      return h;
    })().finally(() => { starting = null; });
    return starting;
  }
  const call = async (cmd, args = {}, ms) => (await ensureHelper()).call(cmd, args, ms);
  const quiet = (p) => p.catch(() => null);
  const dockDo = (fn, ...a) => (typeof dock?.[fn] === 'function' ? quiet(Promise.resolve().then(() => dock[fn](...a))) : Promise.resolve(null));
  const box = (r) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  // Pictures never show the bar, the frame or a ripple: Windows keeps them out (display affinity). On a Windows too old
  // for that, they are hidden for the moment of the capture.
  async function capture(args, ms) {
    if (sess?.excluded !== false) return call('capture', args, ms);
    await quiet(call('overlay_capture_guard', { on: true }));
    try { return await call('capture', args, ms); } finally { await quiet(call('overlay_capture_guard', { on: false })); }
  }

  // ---- the bar and the user's hands
  const labels = () => ({ pause: t('Pause'), takeover: t('Take over'), stop: t('Stop'), resume: t('Resume'), done: t('Done'), keep: t('Keep control') });
  // The notice in the middle of the screen when the user's own hands paused the AI: what did it, and how not to.
  const NOTICE_CAUSE = {
    move: 'You moved the mouse while the AI was working.',
    click: 'You clicked while the AI was working.',
    wheel: 'You scrolled while the AI was working.',
    key: 'You pressed a key while the AI was working.',
  };
  const noticeWords = (cause) => ({
    title: t('The AI is paused'),
    cause: t(NOTICE_CAUSE[cause] || NOTICE_CAUSE.move),
    body: t('The AI stops whenever you use the mouse or keyboard, so you two never fight over the pointer. Next time, keep your hands off them until it finishes, or click Pause on the bar first.\nClick Done to let it carry on.'),
  });
  async function showBar() {
    if (!sess || sess.ended) return;
    const st = sess.state;
    const title = st === 'active' ? t('Comedy Harness is using your computer') : st === 'paused' ? t('Paused') : st === 'help' ? t('The AI needs your help') : t('You have control');
    const status = st === 'active' ? (sess.status || t('Working')) : st === 'paused' ? t('The AI waits. Click Resume when you are ready.') : st === 'help' ? '' : t('The AI waits. Click Done to hand control back.');
    const c = { x: sess.screen.x + (sess.screen.width >> 1), y: sess.screen.y + (sess.screen.height >> 1) };
    const r = await quiet(call('overlay_bar', { state: st, title, status, message: st === 'help' ? sess.helpMsg : '', labels: labels(), ...c }));
    if (r?.bar) sess.bar = r.bar;
    if (r && typeof r.excluded === 'boolean') sess.excluded = r.excluded;
    // Only when the mouse or keyboard paused it by accident (not Pause or Take over, which the user meant), and until
    // Done, Stop or Keep control. Decided on the state as it is now: another change may have come while the bar drew.
    const want = !!sess && !sess.ended && sess.state === 'takeover' && sess.why === 'input' && !sess.noticeKept;
    if (sess && !sess.ended && want !== !!sess.notice) {
      sess.notice = want;
      await quiet(call('overlay_notice', want ? { on: true, ...noticeWords(sess.cause), labels: labels(), ...c } : { on: false }));
    }
  }
  function setState(st, why) {
    if (!sess || sess.ended || sess.state === st) return;
    const was = sess.state;
    sess.state = st;
    if (st === 'takeover' || st === 'help') sess.userHad = true;
    if (st === 'active' && was !== 'active') { sess.graceUntil = Date.now() + GRACE_MS; sess.noticeKept = false; }
    if (why) sess.why = why;
    showBar(); wake(); emitState();
  }
  function onBar(e) {
    if (!sess || sess.ended) return;
    const a = e.action;
    if (a === 'pause') setState('paused', 'pause');
    else if (a === 'takeover') setState('takeover', 'takeover');
    else if (a === 'stop') stop('button');
    else if (a === 'resume' || a === 'done') setState('active');
    else if (a === 'keep') { sess.noticeKept = true; sess.notice = false; } // the notice hid itself; the bar keeps Done
  }
  function onUserInput(e) {
    if (!sess || sess.ended || sess.state !== 'active') return;
    // Answering an OK, or reading the chat in Comedy Harness's corner window, is not taking the computer back.
    if (sess.waiting) return;
    try { if (dock?.owns?.(e)) return; } catch { /* ignore */ }
    const now = Date.now();
    if (sess.hover || now < sess.graceUntil) return;
    const b = sess.bar;
    if (b?.visible && e.x >= b.x && e.x < b.x + b.width && e.y >= b.y && e.y < b.y + b.height) return;
    // A real click, wheel or key takes over at once; a moving hand only when it really moves (not a bumped desk).
    if (e.kind === 'mouse' && e.button === 'move') {
      const m = sess.moved;
      if (!m.at || now - m.at > 1000) { m.at = now; m.dist = 0; m.x = e.x; m.y = e.y; return; }
      m.dist += Math.hypot(e.x - m.x, e.y - m.y); m.x = e.x; m.y = e.y;
      if (m.dist < 90) return;
    }
    sess.cause = e.kind === 'key' ? 'key' : e.button === 'move' ? 'move' : e.button === 'wheel' ? 'wheel' : 'click';
    setState('takeover', 'input');
  }
  function stop(why) {
    if (!sess || sess.ended) return;
    sess.state = 'stopped'; sess.stopWhy = why;
    wake();
    end(sess);
  }

  // Waits while the user has the screen. Returns how long it waited and whether the user took over.
  async function gate(s, signal) {
    const t0 = Date.now();
    while (s.state === 'paused' || s.state === 'takeover' || s.state === 'help') {
      const left = PAUSE_MAX_MS - (Date.now() - t0);
      if (left <= 0) throw new Error('The user paused computer use and has not resumed for 10 minutes. Stop here and tell them where you got to.');
      await waitChange(signal, left);
    }
    if (s.state === 'stopped') throw stoppedError(s);
    if (s.ended) throw new Error('Computer use ended. Call the computer tool again to start over.');
    const waited = Date.now() - t0;
    const tookOver = s.userHad; s.userHad = false;
    const how = tookOver && s.why === 'input' ? { move: 'they moved the mouse', click: 'they clicked', wheel: 'they scrolled', key: 'they pressed a key' }[s.cause] || '' : '';
    return waited > 30 || tookOver ? { waited, tookOver, how } : null;
  }
  function waitChange(signal, ms) {
    return new Promise((res, rej) => {
      const done = () => { clearTimeout(tm); waiters.delete(done); signal?.removeEventListener?.('abort', ab); res(); };
      const ab = () => { clearTimeout(tm); waiters.delete(done); rej(new Error('stopped')); };
      const tm = setTimeout(done, Math.max(1, ms));
      waiters.add(done);
      if (signal?.aborted) ab(); else signal?.addEventListener?.('abort', ab, { once: true });
    });
  }
  const stoppedError = (s) => new Error(s.stopWhy === 'escape'
    ? 'The user pressed Esc and stopped computer use. Do not use the computer again in this turn; tell them what you did and what is left.'
    : 'The user clicked Stop and stopped computer use. Do not use the computer again in this turn; tell them what you did and what is left.');

  // ---- sessions
  async function screensNow() {
    const r = await call('screens');
    return (r.screens || []).map((sc) => ({ ...sc }));
  }
  async function begin(ctx, args) {
    const chatId = String(ctx?.sessionId || 'cli');
    const turn = turnKey(ctx?.turn);
    if (sess && !sess.ended && sess.chatId !== chatId && Date.now() - sess.lastUse < IDLE_END_MS) throw new Error('Another chat is using the computer right now. Try again when it is done.');
    if (sess && sess.chatId === chatId && sess.state === 'stopped' && !sess.cleared && (!turn || sess.turn === turn)) throw stoppedError(sess);
    if (!sess || sess.ended || sess.chatId !== chatId) {
      if (sess && !sess.ended) await end(sess);
      const screens = await screensNow();
      if (!screens.length) throw new Error('No display found.');
      sess = { chatId, turn, state: 'active', status: '', screens, idx: 0, screen: null, s: 1, W: 0, H: 0, hidden: [], waiting: false, refs: new Map(), bar: null, excluded: true, hover: false, graceUntil: 0, moved: {}, userHad: false, cause: '', notice: false, noticeKept: false, helpMsg: '', lastUse: Date.now(), ended: false };
      useScreen(sess, Number.isInteger(Number(args?.screen)) && args.screen !== '' && args.screen != null ? Number(args.screen) : 0);
      await getOutOfTheWay(sess);
      await quiet(call('overlay_frame', { on: true, x: sess.screen.x + 8, y: sess.screen.y + 8 }));
      await quiet(call('watch', { on: true }));
      sess.graceUntil = Date.now() + 600;
      emitState();
    }
    sess.turn = turn || sess.turn;
    sess.lastUse = Date.now();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (sess && !sess.ended && Date.now() - sess.lastUse >= IDLE_END_MS - 50) end(sess); }, IDLE_END_MS);
    return sess;
  }
  function useScreen(s, idx) {
    const i = Math.max(0, Math.min(s.screens.length - 1, idx | 0));
    if (idx != null && (idx < 0 || idx >= s.screens.length)) throw new Error(`There is no screen ${idx}. Screens: 0 to ${s.screens.length - 1}.`);
    s.idx = i;
    s.screen = s.screens[i];
    Object.assign(s, unitScale(s.screen.width, s.screen.height));
    s.tw = THUMB_W; s.th = Math.max(1, Math.round(THUMB_W * s.screen.height / s.screen.width));
  }
  // Comedy Harness's own windows on a screen step aside while the AI uses the computer, so it sees and clicks what is
  // behind them. With the desktop app's dock, the front one becomes the small corner window (on top of everything, left
  // out of every screenshot) and any others are minimised; without it, all are minimised. Returns what stepped aside
  // now, front first, as { hwnd, how: 'dock' | 'min' }; restoreSelf brings them back as they were (maximised too).
  const onScreen = (w, sc) => { const cx = w.x + w.width / 2; const cy = w.y + w.height / 2; return cx >= sc.x && cx < sc.x + sc.width && cy >= sc.y && cy < sc.y + sc.height; };
  async function stepAside(sc) {
    const r = await quiet(call('windows'));
    const done = [];
    for (const w of r?.windows || []) {
      if (!selfPids.includes(w.pid) || !w.visible || w.minimized || !onScreen(w, sc)) continue;
      const how = await dockDo('away', w.hwnd, box(sc));
      if (how === 'kept') continue; // already the corner window
      if (how === 'docked') { done.push({ hwnd: w.hwnd, how: 'dock' }); continue; }
      if (await quiet(call('window', { hwnd: w.hwnd, op: 'minimize' }))) done.push({ hwnd: w.hwnd, how: 'min' });
    }
    if (done.length) await sleep(250); // the minimise animation, and the screen refresh that leaves the corner window out
    return done;
  }
  const remember = (list, now) => { for (const e of now) if (!list.some((x) => x.hwnd === e.hwnd)) list.push(e); return list; };
  async function restoreSelf(list) {
    if (!list.length) return;
    for (const e of [...list].reverse()) {
      if (e.how === 'dock') await dockDo('back', e.hwnd);
      else await quiet(call('window', { hwnd: e.hwnd, op: 'restore' }));
    }
    await quiet(call('window', { hwnd: list[0].hwnd, op: 'focus' }));
  }
  // Something needs the user's OK: minimised windows come back (and the front one gets the keyboard); the corner
  // window stays in its corner, in view. Returns what is still aside.
  async function showForUser(list) {
    const keep = list.filter((e) => e.how === 'dock');
    for (const e of keep) await dockDo('show', e.hwnd);
    await restoreSelf(list.filter((e) => e.how !== 'dock'));
    return keep;
  }
  // The AI's keys never go to Comedy Harness (the corner window stays in front of everything, and the user may have
  // clicked it): when it has the keyboard, the window the AI last worked in gets it back, else the front one on its screen.
  async function keysAway(s) {
    const fg = await quiet(call('foreground', {}, 3000));
    if (!fg?.hwnd || !selfPids.includes(fg.pid)) return;
    if (s.lastFg && await quiet(call('window', { hwnd: s.lastFg, op: 'focus' }))) return;
    const r = await quiet(call('windows'));
    const to = (r?.windows || []).find((w) => !selfPids.includes(w.pid) && w.visible && !w.minimized && onScreen(w, s.screen));
    if (to) await quiet(call('window', { hwnd: to.hwnd, op: 'focus' }));
  }
  // Before every action, not only the first: Comedy Harness may be back on screen because it asked for an OK, or
  // because the user opened it.
  async function getOutOfTheWay(s) {
    remember(s.hidden, await stepAside(s.screen));
    await keysAway(s);
  }
  async function bringBack(s) { await restoreSelf(s.hidden.splice(0)); }
  // screen_capture outside a session: the windows it moved aside, by chat, until the turn ends.
  const peeked = new Map();
  async function givePeeksBack(chatId) {
    const keys = chatId ? [String(chatId)] : [...peeked.keys()];
    for (const k of keys) { const list = peeked.get(k) || []; peeked.delete(k); await restoreSelf(list); }
  }
  async function showPeeks(chatId) {
    const keys = chatId ? [String(chatId)] : [...peeked.keys()];
    for (const k of keys) {
      const left = await showForUser(peeked.get(k) || []);
      if (left.length) peeked.set(k, left); else peeked.delete(k);
    }
  }
  async function end(s) {
    if (!s || s.ended) return;
    s.ended = true;
    if (s.state !== 'stopped') s.state = 'ended';
    clearTimeout(idleTimer);
    wake();
    await quiet(call('watch', { on: false }));
    await quiet(call('overlay_frame', { on: false }));
    await quiet(call('overlay_hide'));
    await bringBack(s);
    emitState();
  }
  async function setStatus(s, text) { s.status = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 90); await showBar(); }

  // ---- seeing
  async function thumb(s) {
    const r = await capture({ ...box(s.screen), maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: s.tw, height: s.th } });
    return r.thumb ? Buffer.from(r.thumb, 'base64') : null;
  }
  // Waits until two looks in a row match (or maxMs), then returns the last look.
  async function settle(s, signal, { minMs = 90, maxMs = 1500 } = {}) {
    await sleep(minMs, signal);
    const t0 = Date.now();
    let prev = await thumb(s);
    while (Date.now() - t0 < maxMs) {
      await sleep(120, signal);
      const cur = await thumb(s);
      const d = diffThumbs(prev, cur, s.tw, s.th);
      prev = cur;
      if (d.n <= 2) return { thumb: cur, settled: true };
    }
    return { thumb: prev, settled: false };
  }
  const thumbBoxToPhys = (s, b) => {
    const k = s.screen.width / s.tw; const kh = s.screen.height / s.th;
    return { x: s.screen.x + Math.floor(b.x * k), y: s.screen.y + Math.floor(b.y * kh), width: Math.ceil(b.width * k), height: Math.ceil(b.height * kh) };
  };
  const physRectToUnits = (s, r) => {
    const a = toUnits(s.screen, s.s, r.x, r.y); const b = toUnits(s.screen, s.s, r.x + r.width, r.y + r.height);
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  };
  const unitsRectToPhys = (s, r) => {
    const x = s.screen.x + Math.floor(r.x / s.s); const y = s.screen.y + Math.floor(r.y / s.s);
    return clampRect({ x, y, width: Math.ceil(r.width / s.s), height: Math.ceil(r.height / s.s) }, s.screen);
  };
  const rect = (r) => `(${fmt(r.x)}, ${fmt(r.y)}) to (${fmt(r.x + r.width)}, ${fmt(r.y + r.height)})`;

  // The whole screen in screen units. grid: labelled lines every 100 units; marks: points to mark.
  async function fullShot(s, { grid = false, marks = [] } = {}) {
    const r = await capture({
      ...box(s.screen), maxWidth: s.W, maxHeight: s.H,
      format: 'png', cursor: true, grid: grid ? 100 : 0, marks: physMarks(s, marks), thumb: { width: s.tw, height: s.th },
    });
    s.last = r.thumb ? Buffer.from(r.thumb, 'base64') : s.last;
    return { image: `data:image/png;base64,${r.data}`, width: r.width, height: r.height, cursor: r.cursor };
  }
  const physMarks = (s, marks) => (marks || []).map((m, i) => {
    const p = parsePoint(m.point || m); if (!p) return null;
    const ph = toPhys(s.screen, s.s, p.x, p.y);
    return { x: ph.x, y: ph.y, kind: 'cross', label: String(m.label ?? i + 1) };
  }).filter(Boolean);
  // A close-up of a physical area, magnified up to maxUp× with hard pixel edges, with rulers in screen units.
  async function closeUp(s, pr, { maxUp = 4, marks = [], ruler = true } = {}) {
    // Magnified only by whole numbers (2×, 3×...), so every physical pixel becomes an even square.
    let up = Math.max(0.1, Math.min(maxUp, UNIT_MAX_W / pr.width, UNIT_MAX_H / pr.height));
    if (up > 1) up = Math.floor(up);
    const unitsPerPx = s.s / up;
    const u = toUnits(s.screen, s.s, pr.x, pr.y);
    const r = await capture({
      ...box(pr), scale: up, upscale: up > 1, maxWidth: Math.round(pr.width * up), maxHeight: Math.round(pr.height * up),
      format: 'png', cursor: false, marks: physMarks(s, marks), // the pointer would hide what is under it
      ...(ruler ? { ruler: { x: (pr.x - s.screen.x) * s.s, y: (pr.y - s.screen.y) * s.s, unit: unitsPerPx, step: rulerStep(unitsPerPx) } } : {}),
    });
    // With rulers the picture has a band on the top and left (r.ruler: their sizes) around the screen's pixels.
    const band = r.ruler || { left: 0, top: 0 };
    const w = r.width - (band.left || 0); const h = r.height - (band.top || 0);
    return { image: `data:image/png;base64,${r.data}`, width: w, height: h, up: w / pr.width, units: { x: u.x, y: u.y, width: Math.round(pr.width * s.s), height: Math.round(pr.height * s.s) }, ruler: !!r.ruler };
  }
  function closeUpText(c, pr) {
    const mag = c.up >= 1.05 ? `magnified ${c.up.toFixed(c.up % 1 ? 1 : 0)}× (each physical pixel is ${c.up.toFixed(c.up % 1 ? 1 : 0)} image pixels wide)` : 'at full detail';
    return `Close-up of screen area ${rect(c.units)} (${pr.width}×${pr.height} physical px), ${mag}. ${c.ruler ? 'The rulers on the top and left edges are in screen units: use those numbers to click.' : `A point (px, py) in this picture is screen (${c.units.x} + px×${(c.units.width / c.width).toFixed(3)}, ${c.units.y} + py×${(c.units.height / c.height).toFixed(3)}).`}`;
  }

  async function where(s) {
    const [fg, foc] = await Promise.all([quiet(call('foreground', {}, 3000)), quiet(call('focused_element', {}, 3000))]);
    const parts = [];
    if (fg?.hwnd && !selfPids.includes(fg.pid)) s.lastFg = fg.hwnd; // keys go back here after Comedy Harness steps aside
    if (fg?.hwnd) parts.push(`Front window: ${q(fg.title || '(no title)')} (${fg.process || 'unknown app'})${fg.elevated ? ', running as administrator, so clicks and keys cannot reach it' : ''}.`);
    const el = foc?.element;
    if (el && (el.name || el.type)) parts.push(`Keyboard focus: ${el.type || 'element'} ${el.name ? q(el.name) : ''}${el.password ? ' (a password box)' : ''}${el.value != null && !el.password ? ` holding ${q(String(el.value).slice(0, 80))}` : ''}.`);
    return { text: parts.join(' '), fg, focused: el || null };
  }

  // After an action: what changed, with the picture that shows it best.
  async function afterAction(s, before, beforeFg, signal, mode = 'auto', opts = {}) {
    const { thumb: after, settled } = await settle(s, signal, opts);
    s.last = after;
    // The places that changed (a lone pixel or two is a blinking caret). The one at or nearest the action is what it
    // did; others (a clock, another app redrawing) are only named.
    const clusters = changeClusters(before, after, s.tw, s.th).filter((c) => c.n > 2);
    const info = await where(s);
    const fgChanged = !!(beforeFg && info.fg && beforeFg.hwnd !== info.fg.hwnd);
    const lines = [];
    let image = null;
    const covered = clusters.reduce((a, c) => a + c.box.width * c.box.height, 0) / (s.tw * s.th);
    if (!clusters.length && !fgChanged) lines.push(settled ? 'Nothing on the screen changed.' : 'The screen is still moving (an animation or loading).');
    else {
      let main = clusters[0];
      if (opts.at && clusters.length > 1) {
        const tx = ((opts.at.x - s.screen.x) * s.tw) / s.screen.width; const ty = ((opts.at.y - s.screen.y) * s.th) / s.screen.height;
        const dist = (c) => Math.hypot(Math.max(c.box.x - tx, 0, tx - (c.box.x + c.box.width)), Math.max(c.box.y - ty, 0, ty - (c.box.y + c.box.height)));
        const near = clusters.filter((c) => dist(c) < 30).sort((p, q) => dist(p) - dist(q))[0];
        if (near) main = near;
      }
      const pr = main ? thumbBoxToPhys(s, main.box) : s.screen;
      const others = clusters.filter((c) => c !== main).slice(0, 3).map((c) => rect(physRectToUnits(s, thumbBoxToPhys(s, c.box))));
      lines.push(fgChanged ? 'A different window is in front now.' : `The screen changed in ${rect(physRectToUnits(s, pr))}${settled ? '' : ' and is still moving'}.${others.length ? ` Also changed: ${others.join('; ')}.` : ''}`);
      if (mode === 'auto' && (fgChanged || covered > 0.4 || !main)) mode = 'full';
      if (mode === 'auto') {
        const pad = 48;
        let r = { x: pr.x - pad, y: pr.y - pad, width: pr.width + pad * 2, height: pr.height + pad * 2 };
        const minW = Math.min(s.screen.width, 480); const minH = Math.min(s.screen.height, 270);
        if (r.width < minW) { r.x -= (minW - r.width) >> 1; r.width = minW; }
        if (r.height < minH) { r.y -= (minH - r.height) >> 1; r.height = minH; }
        r.x = Math.max(s.screen.x, Math.min(r.x, s.screen.x + s.screen.width - r.width));
        r.y = Math.max(s.screen.y, Math.min(r.y, s.screen.y + s.screen.height - r.height));
        r = clampRect(r, s.screen);
        const c = await closeUp(s, r, { maxUp: 2 });
        image = c.image;
        lines.push(`The picture is a close-up of the changed area. ${closeUpText(c, r)}`);
      }
    }
    if (mode === 'full') { const f = await fullShot(s); image = f.image; lines.push(`The picture is the whole screen (${s.W}×${s.H} screen units).`); }
    if (info.text) lines.push(info.text);
    return { lines, image };
  }

  // ---- acting
  function point(s, args, key = 'coordinate') {
    const p = parsePoint(args[key] ?? (key === 'coordinate' ? (args.x != null ? [args.x, args.y] : null) : null));
    if (!p) return null;
    if (p.x < 0 || p.y < 0 || p.x >= s.W || p.y >= s.H) throw new Error(`(${p.x}, ${p.y}) is outside the screen, which is ${s.W}×${s.H} screen units (the pixels of your full-screen screenshot).`);
    return { units: p, phys: toPhys(s.screen, s.s, p.x, p.y) };
  }
  // A point from an element ref (from find or elements): the middle of its box when it was listed.
  async function refPoint(s, ref) {
    const el = s.refs.get(Number(ref));
    if (!el || !(el.width > 0)) throw new Error(`There is no element ${ref} (or it has no box). Run find or elements again for fresh refs.`);
    const phys = { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2) };
    return { units: toUnits(s.screen, s.s, phys.x, phys.y), phys, el };
  }
  async function aim(s, phys, kind, extra = {}) {
    await quiet(call('overlay_avoid', phys));
    // the corner window moves to another corner when the AI is about to press, scroll or let go under it
    if (await dockDo('avoid', [phys, extra.to_x != null ? { x: extra.to_x, y: extra.to_y } : null])) await sleep(150);
    await quiet(call('overlay_ripple', { ...phys, kind: 'aim', ...extra }));
    await sleep(kind === 'move' ? 120 : 230);
  }

  const ACTION_STATUS = {
    click: 'Clicking', double_click: 'Double-clicking', triple_click: 'Triple-clicking', right_click: 'Right-clicking', middle_click: 'Clicking',
    move: 'Moving the mouse', drag: 'Dragging', scroll: 'Scrolling', type: 'Typing', key: 'Pressing keys', wait: 'Waiting',
    screenshot: 'Looking at the screen', zoom: 'Looking closely', measure: 'Measuring', find: 'Searching the screen', elements: 'Reading the window',
    element: 'Using a control', windows: 'Looking at the windows', focus_window: 'Switching windows', window: 'Arranging a window', open_app: 'Opening an app', screens: 'Looking at the screens', cursor_position: 'Looking at the screen',
  };

  async function run(args = {}, ctx = {}) {
    const action = String(args.action || '').trim().toLowerCase();
    if (!COMPUTER_ACTIONS.includes(action)) throw new Error(`Unknown action "${args.action}". Actions: ${COMPUTER_ACTIONS.join(', ')}.`);
    const signal = ctx.signal;
    if (action === 'done') {
      if (sess && !sess.ended && sess.chatId === String(ctx.sessionId || 'cli')) { await end(sess); return { text: 'Done with the computer: the bar is gone and Comedy Harness is back on screen.' }; }
      return { text: 'Computer use was not running.' };
    }
    const s = await begin(ctx, args);
    // The user answered (or skipped) the OK it was waiting for: from here their hands on the mouse take over again,
    // after a moment to let go of it.
    if (s.waiting) { s.waiting = false; s.graceUntil = Math.max(s.graceUntil, Date.now() + GRACE_MS); }
    if (args.screen != null && args.screen !== '' && Number(args.screen) !== s.idx) {
      useScreen(s, Number(args.screen));
      await bringBack(s);
      await quiet(call('overlay_frame', { on: true, x: s.screen.x + 8, y: s.screen.y + 8 }));
    }
    await setStatus(s, args.status || t(ACTION_STATUS[action] || 'Working'));
    const waited = await gate(s, signal);
    await getOutOfTheWay(s); // (after the gate: never while the user has the computer)
    // The user had the screen: anything the AI planned from its last look may be wrong now, so it looks again first.
    if (waited?.tookOver && !COMPUTER_READ_ACTIONS.has(action) && action !== 'ask_help') {
      const f = await fullShot(s);
      return { text: `Not done: the user took over the computer${waited.how ? ` (${waited.how})` : ''} for ${Math.round(waited.waited / 1000)} s and then handed it back. The screen may have changed, so here it is again (${s.W}×${s.H} screen units). Check it, then act again.\n${(await where(s)).text}`, meta: { image: f.image } };
    }
    const note = waited ? `(You were paused for ${Math.round(waited.waited / 1000)} s.) ` : '';
    try {
      const out = await act(s, action, args, signal);
      if (note) out.text = note + out.text;
      return out;
    } finally {
      s.lastUse = Date.now();
      if (!s.ended && s.state === 'active') setStatus(s, t('Thinking'));
    }
  }

  async function act(s, action, args, signal) {
    const shotMode = ['none', 'full', 'auto'].includes(String(args.screenshot || '').toLowerCase()) ? String(args.screenshot).toLowerCase() : 'auto';
    const doAndLook = async (fn, opts) => {
      const [before, beforeFg] = await Promise.all([thumb(s), quiet(call('foreground', {}, 3000))]);
      const res = await fn();
      const look = await afterAction(s, before, beforeFg, signal, shotMode, opts);
      return { res, look };
    };
    const result = (head, look) => ({ text: [head, ...look.lines].filter(Boolean).join('\n'), ...(look.image ? { meta: { image: look.image } } : {}) });

    switch (action) {
      case 'screenshot': {
        const f = await fullShot(s, { grid: !!args.grid, marks: args.marks });
        const info = await where(s);
        const cur = f.cursor ? toUnits(s.screen, s.s, f.cursor.x, f.cursor.y) : null;
        return {
          text: `Screenshot${s.screens.length > 1 ? ` of screen ${s.idx} (there are ${s.screens.length}: pass screen to switch)` : ''}: ${s.screen.width}×${s.screen.height} physical px, shown at ${f.width}×${f.height}. Coordinates are screen units: the pixels of this picture.${args.grid ? ' The grid lines are every 100 screen units.' : ''}${cur ? ` The mouse is at (${cur.x}, ${cur.y}).` : ''}\n${info.text}`,
          meta: { image: f.image },
        };
      }
      case 'zoom': {
        let pr;
        if (args.ref != null) { const p = await refPoint(s, args.ref); const pad = 12; pr = clampRect({ x: p.el.x - pad, y: p.el.y - pad, width: p.el.width + pad * 2, height: p.el.height + pad * 2 }, s.screen); }
        else {
          const r = parseRegion(args.region);
          if (!r) throw new Error('zoom needs region: [x, y, width, height] in screen units (or ref: an element from find/elements).');
          pr = unitsRectToPhys(s, r);
        }
        const c = await closeUp(s, pr, { maxUp: Math.max(1, Math.min(8, Number(args.scale) || 4)), marks: args.marks });
        return { text: closeUpText(c, pr), meta: { image: c.image } };
      }
      case 'measure': {
        let pr; let what = '';
        if (args.ref != null) { const p = await refPoint(s, args.ref); pr = clampRect({ x: p.el.x, y: p.el.y, width: p.el.width, height: p.el.height }, s.screen); what = `${p.el.type || 'element'} ${q(p.el.name)}`; }
        else {
          const r = parseRegion(args.region);
          if (!r) throw new Error('measure needs region: [x, y, width, height] in screen units around the thing to check (a button, a card, an icon box), or ref: an element from find/elements.');
          pr = unitsRectToPhys(s, r);
        }
        if (pr.width * pr.height > 2400 * 1400) throw new Error('That area is too big to measure. Measure one control or card at a time.');
        const r = await capture({ ...box(pr), maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: pr.width, height: pr.height } });
        const g = Buffer.from(r.thumb, 'base64');
        const mi = measureInside(g, pr.width, pr.height);
        const m = mi.inner && !mi.inner.empty ? mi.inner : mi.outer;
        const head = `Measured ${what || 'the area'} ${rect(physRectToUnits(s, pr))} in screen units = ${pr.width}×${pr.height} physical px at (${pr.x}, ${pr.y}). Numbers below are physical pixels (exact).`;
        if (mi.outer.empty) return { text: `${head}\nIt is one flat colour (grey level ${mi.outer.bg}): nothing inside it.` };
        const f = mi.face;
        const faceLine = f ? `\nIts own face or border fills the area: x ${f.x}–${f.x + f.width - 1}, y ${f.y}–${f.y + f.height - 1} (${f.width}×${f.height}). ${mi.inner.empty ? 'Inside the face there is nothing else.' : 'What is inside the face is measured from the face\'s edges:'}` : '';
        if (f && mi.inner.empty) return { text: `${head}${faceLine}` };
        const px = (v) => `${Math.abs(v).toFixed(Math.abs(v) % 1 ? 1 : 0)} px`;
        const offX = Math.abs(m.offset.x) < 0.75 ? 'centred horizontally' : `${px(m.offset.x)} ${m.offset.x > 0 ? 'right' : 'left'} of centre`;
        const offY = Math.abs(m.offset.y) < 0.75 ? 'centred vertically' : `${px(m.offset.y)} ${m.offset.y > 0 ? 'below' : 'above'} centre`;
        const cut = ['left', 'right', 'top', 'bottom'].filter((k) => m.margins[k] === 0);
        const parts = (runs, axis) => (runs.length > 1 ? `\n${runs.length} separate parts ${axis}: ${runs.map(([a, b]) => `${a}–${b}`).join(', ')} (gaps ${runs.slice(1).map(([a], i) => a - runs[i][1] - 1).join(', ')} px).` : '');
        return {
          text: `${head}${faceLine}\nBackground grey level ${m.bg}. Content box: x ${m.box.x}–${m.box.x + m.box.width - 1}, y ${m.box.y}–${m.box.y + m.box.height - 1} (${m.box.width}×${m.box.height}), relative to the area's top-left.\nMargins${f ? ' from the face' : ''}: left ${m.margins.left}, right ${m.margins.right}, top ${m.margins.top}, bottom ${m.margins.bottom}. So the content is ${offX} and ${offY}.${cut.length ? `
The content touches the ${cut.join(' and ')} edge${cut.length > 1 ? 's' : ''}: the area may cut something off, or the container's own border is inside it. Measure the container's exact box (ref) for true margins.` : ''}${parts(m.columns, 'side by side (x)')}${parts(m.rows, 'stacked (y)')}\n(Text has its own side bearings and descender space, so 1 px either way is normal for text; icons should be exact.)`,
        };
      }
      case 'click': case 'double_click': case 'triple_click': case 'right_click': case 'middle_click': {
        const p = args.ref != null ? await refPoint(s, args.ref) : point(s, args);
        if (!p) throw new Error(`${action} needs coordinate: [x, y] in screen units (or ref: an element from find/elements).`);
        const button = action === 'right_click' ? 'right' : action === 'middle_click' ? 'middle' : String(args.button || 'left');
        const mouseAction = action === 'double_click' ? 'double_click' : action === 'triple_click' ? 'triple_click' : 'click';
        const mods = args.modifiers ? parseKeys(args.modifiers).flatMap((k) => k.split('+')) : [];
        const { look } = await doAndLook(async () => {
          await aim(s, p.phys);
          await call('mouse', { action: mouseAction, x: p.phys.x, y: p.phys.y, button, modifiers: mods });
          quiet(call('overlay_ripple', { ...p.phys, kind: action === 'double_click' ? 'double' : button === 'right' ? 'right' : 'click' }));
        }, { at: p.phys });
        const verb = { click: 'Clicked', double_click: 'Double-clicked', triple_click: 'Triple-clicked', right_click: 'Right-clicked', middle_click: 'Middle-clicked' }[action];
        return result(`${verb}${mods.length ? ` with ${mods.join('+')}` : ''} at (${fmt(p.units.x)}, ${fmt(p.units.y)})${p.el ? ` on ${p.el.type || 'element'} ${q(p.el.name)}` : ''}.`, look);
      }
      case 'move': {
        const p = args.ref != null ? await refPoint(s, args.ref) : point(s, args);
        if (!p) throw new Error('move needs coordinate: [x, y] in screen units.');
        const { look } = await doAndLook(async () => { await aim(s, p.phys, 'move'); await call('mouse', { action: 'move', x: p.phys.x, y: p.phys.y, duration_ms: 120 }); }, { maxMs: 900, at: p.phys });
        return result(`Moved the mouse to (${fmt(p.units.x)}, ${fmt(p.units.y)}).`, look);
      }
      case 'drag': {
        const a = args.ref != null ? await refPoint(s, args.ref) : point(s, args);
        const b = point(s, args, 'to');
        if (!a || !b) throw new Error('drag needs coordinate: [x, y] (where to press) and to: [x, y] (where to let go), in screen units.');
        const { look } = await doAndLook(async () => {
          await aim(s, a.phys, 'drag', { to_x: b.phys.x, to_y: b.phys.y });
          await call('mouse', { action: 'drag', x: a.phys.x, y: a.phys.y, to_x: b.phys.x, to_y: b.phys.y, duration_ms: Math.max(150, Math.min(3000, Number(args.duration_ms) || 450)), button: String(args.button || 'left') }, 15000);
          quiet(call('overlay_ripple', { ...b.phys, kind: 'click' }));
        }, { at: b.phys });
        return result(`Dragged from (${fmt(a.units.x)}, ${fmt(a.units.y)}) to (${fmt(b.units.x)}, ${fmt(b.units.y)}).`, look);
      }
      case 'scroll': {
        const p = (args.ref != null ? await refPoint(s, args.ref) : point(s, args)) || { units: { x: s.W >> 1, y: s.H >> 1 }, phys: toPhys(s.screen, s.s, s.W >> 1, s.H >> 1) };
        const dir = String(args.direction || 'down').toLowerCase();
        if (!['up', 'down', 'left', 'right'].includes(dir)) throw new Error('direction is up, down, left or right.');
        const n = Math.max(1, Math.min(30, Number(args.amount) || 3));
        const { look } = await doAndLook(async () => {
          await aim(s, p.phys, 'move');
          await call('mouse', { action: 'scroll', x: p.phys.x, y: p.phys.y, amount: dir === 'up' || dir === 'left' ? -n : n, horizontal: dir === 'left' || dir === 'right' });
          quiet(call('overlay_ripple', { ...p.phys, kind: dir === 'up' ? 'scroll_up' : 'scroll_down' }));
        }, { at: p.phys });
        return result(`Scrolled ${dir} ${n} notch${n === 1 ? '' : 'es'} at (${fmt(p.units.x)}, ${fmt(p.units.y)}).`, look);
      }
      case 'type': {
        const text = String(args.text ?? '');
        if (!text) throw new Error('type needs text.');
        if (text.length > 20000) throw new Error('That is too much text to type (20,000 characters at most). Paste it another way, or type it in parts.');
        if (args.ref != null || parsePoint(args.coordinate)) {
          const p = args.ref != null ? await refPoint(s, args.ref) : point(s, args);
          await aim(s, p.phys);
          await call('mouse', { action: 'click', x: p.phys.x, y: p.phys.y });
          quiet(call('overlay_ripple', { ...p.phys, kind: 'click' }));
          await sleep(120, signal);
        }
        const foc = await quiet(call('focused_element', {}, 3000));
        if (foc?.element?.password) throw new Error('The focused box is a password box. Do not type passwords: use action ask_help to ask the user to type it, then continue.');
        const { look } = await doAndLook(() => call('type', { text, delay_ms: Math.max(0, Math.min(200, Number(args.delay_ms) || 0)) }, 30000 + text.length * 30), { maxMs: 1000, at: foc?.element?.width > 0 ? { x: foc.element.x + foc.element.width / 2, y: foc.element.y + foc.element.height / 2 } : null });
        return result(`Typed ${text.length} character${text.length === 1 ? '' : 's'}${foc?.element?.name ? ` into ${foc.element.type || 'element'} ${q(foc.element.name)}` : ''}.`, look);
      }
      case 'key': {
        const keys = parseKeys(args.text ?? args.keys);
        if (!keys.length) throw new Error('key needs text: the keys to press, like "enter", "ctrl+s", "alt+tab" or "ctrl+a backspace" (a space between keys pressed one after another).');
        const repeat = Math.max(1, Math.min(50, Number(args.repeat) || 1));
        const { look } = await doAndLook(() => call('key', { keys, repeat }, 20000));
        return result(`Pressed ${keys.join(', then ')}${repeat > 1 ? ` ${repeat} times` : ''}.`, look);
      }
      case 'wait': {
        const before = await thumb(s);
        const beforeFg = await quiet(call('foreground', {}, 3000));
        const want = String(args.text || '').trim();
        const secs = Math.max(0.2, Math.min(60, Number(args.seconds) || (want ? 15 : 2)));
        const t0 = Date.now();
        if (want) {
          let hit = null;
          while (!hit && Date.now() - t0 < secs * 1000) {
            await gate(s, signal);
            hit = (await findOnScreen(s, want, { ocr: true, max: 3 })).items[0] || null;
            if (!hit) await sleep(800, signal);
          }
          const look = await afterAction(s, before, beforeFg, signal, shotMode, { minMs: 0, maxMs: 600 });
          return result(hit ? `${q(want)} is on the screen after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${hit.line}` : `${q(want)} did not show up in ${secs} s.`, look);
        }
        await sleep(secs * 1000, signal);
        const look = await afterAction(s, before, beforeFg, signal, shotMode, { minMs: 0, maxMs: 1500 });
        return result(`Waited ${secs} s.`, look);
      }
      case 'find': {
        const want = String(args.text || '').trim();
        if (!want) throw new Error('find needs text: the words on the button, link, box or label to look for.');
        const r = await findOnScreen(s, want, { type: args.type, window: args.window, ocr: args.ocr !== false, max: 15 });
        if (!r.items.length) return { text: `Found nothing that says ${q(want)} on screen ${s.idx}.${r.note ? ` ${r.note}` : ''} Try other words, a screenshot, or elements.` };
        return { text: `Found ${r.items.length} match${r.items.length === 1 ? '' : 'es'} for ${q(want)} (${r.how}). Positions are the middle of each, in screen units; click one by coordinate${r.how === 'UI Automation' ? ' or by ref' : ''}.\n${r.items.map((m) => m.line).join('\n')}${r.note ? `\n${r.note}` : ''}` };
      }
      case 'elements': {
        const win = args.window != null ? await findWindow(args.window) : null;
        const r = await call('element_tree', { ...(win ? { hwnd: win.hwnd } : {}), interactive_only: args.all !== true, depth: 14, max: Math.max(20, Math.min(400, Number(args.max) || 150)) }, 20000);
        const lines = (r.elements || []).map((e) => elementLine(s, e)).filter(Boolean);
        return { text: `${r.window?.title ? `Controls in ${q(r.window.title)}` : 'Controls in the front window'} (${lines.length}${r.truncated ? ', more not shown: pass max or window' : ''}). Positions are the middle of each, in screen units. ref works with click, zoom, measure and element.\n${lines.join('\n') || '(none: this app does not describe its controls. Use screenshot and zoom, or find with ocr.)'}${r.warning ? `\n${r.warning}` : ''}` };
      }
      case 'element': {
        const op = String(args.op || 'invoke').toLowerCase();
        if (args.ref == null) throw new Error('element needs ref (from find or elements) and op: invoke, toggle, expand, collapse, select, set_value, focus or scroll_into_view.');
        if (op === 'set_value') {
          const info = await call('element', { ref: Number(args.ref), action: 'focus' }).catch(() => null);
          if (info?.element?.password) throw new Error('That is a password box. Do not fill passwords: use action ask_help to ask the user to type it.');
        }
        const { res, look } = await doAndLook(async () => {
          const r = await call('element', { ref: Number(args.ref), action: op, value: String(args.text ?? '') }, 15000);
          const el = r.element;
          if (el?.width > 0) quiet(call('overlay_ripple', { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2), kind: 'click' }));
          return r;
        });
        const el = res?.element;
        return result(`Did ${op} on ${el ? `${el.type || 'element'} ${q(el.name)}` : `element ${args.ref}`}${el?.toggle ? ` (now ${el.toggle})` : ''}${el?.expanded != null ? ` (now ${el.expanded ? 'expanded' : 'collapsed'})` : ''}.`, look);
      }
      case 'windows': {
        const r = await call('windows');
        const list = (r.windows || []).filter((w) => w.title && w.visible);
        const cornered = new Set((await dockDo('docked')) || []);
        return { text: `Open windows (front first). Boxes are in screen units of screen ${s.idx}; "off this screen" ones are on another screen.\n${list.slice(0, 60).map((w) => `- ${q(w.title)} (${w.process})${w.minimized ? ' minimised' : ` at ${rect(physRectToUnits(s, w))}`}${w.foreground ? ', in front' : ''}${selfPids.includes(w.pid) ? (cornered.has(Number(w.hwnd)) ? ', Comedy Harness itself in a corner (on top for the user, but left out of your screenshots; it moves aside when you click under it)' : ', Comedy Harness itself') : ''}${w.elevated ? ', administrator' : ''} hwnd ${w.hwnd}`).join('\n')}` };
      }
      case 'focus_window': {
        const win = await findWindow(args.window ?? args.text);
        if (selfPids.includes(win.pid)) throw new Error('That is Comedy Harness itself. It stays out of the way while you use the computer.');
        const { look } = await doAndLook(async () => {
          if (win.minimized) await call('window', { hwnd: win.hwnd, op: 'restore' });
          await call('window', { hwnd: win.hwnd, op: 'focus' });
        }, { maxMs: 1200 });
        return result(`Brought ${q(win.title)} to the front.`, look);
      }
      case 'window': {
        const win = await findWindow(args.window ?? args.text);
        const op = String(args.op || '').toLowerCase();
        if (!['minimize', 'maximize', 'restore', 'close', 'move', 'resize'].includes(op)) throw new Error('window needs op: minimize, maximize, restore, close, move (with coordinate) or resize (with region).');
        if (selfPids.includes(win.pid)) throw new Error('That is Comedy Harness itself: leave it alone.');
        const extra = {};
        if (op === 'move') { const p = point(s, args); if (!p) throw new Error('move needs coordinate: the new top-left corner in screen units.'); Object.assign(extra, p.phys); }
        if (op === 'resize') { const r = parseRegion(args.region); if (!r) throw new Error('resize needs region: [x, y, width, height] in screen units.'); const pr = unitsRectToPhys(s, r); Object.assign(extra, pr); }
        const { look } = await doAndLook(() => call('window', { hwnd: win.hwnd, op, ...extra }), { maxMs: 1200 });
        return result(`Did ${op} on ${q(win.title)}.`, look);
      }
      case 'open_app': {
        // An app by its name (the way the Start menu finds it), a file or a web address. An app that is already open
        // comes to the front; op restart closes and opens it again, op new opens another window (lib/apps.js).
        const want = String(args.text ?? args.window ?? '').trim();
        if (!want) throw new Error('open_app needs text: the app\'s name as the Start menu shows it ("Discord", "Calculator"), a file path or a web address.');
        const { openApplication } = await import('../desktoptools.js');
        const op = String(args.op || 'focus').toLowerCase();
        const r = await openApplication(want, { helper: call, ifRunning: ['restart', 'new'].includes(op) ? op : 'focus', selfPids, signal });
        await sleep(r.started ? 700 : 250); // let the window draw before looking
        const f = await fullShot(s);
        return { text: `${r.text || `Opened ${want}.`}\nHere is the screen now (${s.W}×${s.H} screen units).\n${(await where(s)).text}`, meta: { image: f.image } };
      }
      case 'screens': {
        s.screens = await screensNow();
        if (args.screen != null && args.screen !== '') useScreen(s, Number(args.screen));
        return { text: `Screens (you work on one at a time; pass screen: N to switch):\n${s.screens.map((sc, i) => { const u = unitScale(sc.width, sc.height); return `- screen ${i}${sc.primary ? ' (main)' : ''}: ${sc.width}×${sc.height} physical px at ${Math.round((sc.scale || 1) * 100)}% scaling, ${u.W}×${u.H} screen units${i === s.idx ? ' — the one you are using' : ''}`; }).join('\n')}` };
      }
      case 'cursor_position': {
        const c = await call('cursor');
        const u = toUnits(s.screen, s.s, c.x, c.y);
        return { text: `The mouse is at (${u.x}, ${u.y}) in screen units.` };
      }
      case 'ask_help': {
        const msg = String(args.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (!msg) throw new Error('ask_help needs text: what you need the user to do, in a short sentence (for example: "Please solve the CAPTCHA, then click Done.").');
        s.helpMsg = msg;
        setState('help', 'help');
        try { notify(t('The AI needs your help'), msg); } catch { /* ignore */ }
        const t0 = Date.now();
        while (s.state === 'help') {
          const left = HELP_MAX_MS - (Date.now() - t0);
          if (left <= 0) { setState('active'); throw new Error('The user did not answer for 15 minutes. Stop here and tell them what you needed.'); }
          await waitChange(signal, left);
        }
        if (s.state === 'stopped') throw stoppedError(s);
        s.userHad = false;
        const f = await fullShot(s);
        return { text: `The user clicked Done after ${Math.round((Date.now() - t0) / 1000)} s. Here is the screen now (${s.W}×${s.H} screen units): check it worked before you go on.\n${(await where(s)).text}`, meta: { image: f.image } };
      }
      default: throw new Error(`Unknown action ${action}.`);
    }
  }

  function elementLine(s, e) {
    if (!(e.width > 0 && e.height > 0) || e.offscreen) return null;
    if (e.ref != null) { s.refs.set(Number(e.ref), e); if (s.refs.size > 3000) s.refs.delete(s.refs.keys().next().value); }
    const c = toUnits(s.screen, s.s, e.x + e.width / 2, e.y + e.height / 2);
    const off = c.x < 0 || c.y < 0 || c.x >= s.W || c.y >= s.H;
    const bits = [];
    if (e.enabled === false) bits.push('disabled');
    if (e.focused) bits.push('focused');
    if (e.toggle) bits.push(e.toggle === 'on' ? 'checked' : e.toggle === 'off' ? 'unchecked' : 'mixed');
    if (e.expanded != null) bits.push(e.expanded ? 'expanded' : 'collapsed');
    if (e.selected) bits.push('selected');
    if (e.password) bits.push('password box');
    else if (e.value != null && e.value !== '') bits.push(`value ${q(String(e.value).slice(0, 60))}`);
    return `[${e.ref}] ${e.type || 'element'} ${q(e.name)} at (${c.x}, ${c.y}) ${Math.round(e.width * s.s)}×${Math.round(e.height * s.s)}${off ? ' (off this screen)' : ''}${bits.length ? `, ${bits.join(', ')}` : ''}`;
  }

  async function findWindow(w) {
    if (w == null || w === '') throw new Error('Say which window: window: part of its title, its app name, or its hwnd from windows.');
    const r = await call('windows');
    const list = (r.windows || []).filter((x) => x.title);
    const n = Number(w);
    if (Number.isFinite(n) && n > 0) { const hit = list.find((x) => Number(x.hwnd) === n); if (hit) return hit; }
    const want = String(w).toLowerCase();
    const hit = list.find((x) => x.title.toLowerCase() === want) || list.find((x) => x.title.toLowerCase().includes(want)) || list.find((x) => String(x.process || '').toLowerCase().replace(/\.exe$/, '') === want.replace(/\.exe$/, ''));
    if (!hit) throw new Error(`No open window matches ${q(w)}. Use windows to see them.`);
    return hit;
  }

  // Text on the screen: UI Automation first (exact, with refs), then Windows' text recognition on the screen picture.
  async function findOnScreen(s, want, { type, window, ocr = true, max = 15 } = {}) {
    const win = window != null && window !== '' ? await findWindow(window) : null;
    const r = await call('find', { text: want, ...(type ? { type: String(type) } : {}), ...(win ? { hwnd: win.hwnd } : {}) }, 15000).catch(() => null);
    const items = (r?.elements || []).map((e) => ({ e, line: elementLine(s, e) })).filter((m) => m.line).slice(0, max);
    if (items.length || !ocr) return { items, how: 'UI Automation', note: r?.warning || '' };
    const { readText } = await import('../vision/ocr.js');
    const pr = win && !win.minimized ? clampRect(win, s.screen) : box(s.screen);
    const cap = await capture({ ...pr, maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: pr.width, height: pr.height } }, 20000);
    const g = Buffer.from(cap.thumb, 'base64');
    const data = new Uint8ClampedArray(pr.width * pr.height * 4);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { data[j] = data[j + 1] = data[j + 2] = g[i]; data[j + 3] = 255; }
    const [res] = await readText([{ name: 'screen', img: { w: pr.width, h: pr.height, data } }]);
    const low = want.toLowerCase();
    const out = [];
    for (const ln of res?.lines || []) {
      const txt = String(ln.text || ''); const at = txt.toLowerCase().indexOf(low);
      if (at < 0) continue;
      const frac = (at + want.length / 2) / Math.max(1, txt.length);
      const c = toUnits(s.screen, s.s, pr.x + ln.x + ln.w * frac, pr.y + ln.y + ln.h / 2);
      out.push({ line: `- ${q(txt)} at (${c.x}, ${c.y}) (the middle of the words; the line is ${Math.round(ln.w * s.s)}×${Math.round(ln.h * s.s)})` });
      if (out.length >= max) break;
    }
    return { items: out, how: 'text recognition on the screen picture', note: out.length ? 'Text recognition can misread small or stylised text: zoom to check before an important click.' : '' };
  }

  return {
    run,
    state: publicState,
    onState(fn) { stateListeners.add(fn); return () => stateListeners.delete(fn); },
    // The turn ended or the page stopped: give the screen back.
    async release(chatId) {
      await givePeeksBack(chatId);
      if (!sess || (chatId && sess.chatId !== String(chatId))) return;
      sess.cleared = true; // a stop lasts until the turn ends
      if (!sess.ended) await end(sess);
    },
    // Something in this chat needs the user's eyes in Comedy Harness (an approval, a question): the corner window shows
    // it where it is; minimised windows come back. Nothing the user does meanwhile counts as taking over, and the AI's
    // next action moves Comedy Harness aside again.
    async surface(chatId) {
      await showPeeks(chatId);
      if (!sess || sess.ended || (chatId && sess.chatId !== String(chatId))) return;
      sess.hidden = await showForUser(sess.hidden);
      sess.waiting = true;
      await setStatus(sess, t('Waiting for your OK in Comedy Harness'));
    },
    // A plain screenshot (screen_capture). Comedy Harness's windows on that screen step aside first (the corner window,
    // or minimised), so the picture shows what is behind them; they come back when the turn ends (release).
    async screenshotOnly({ display = 0, chatId = '' } = {}) {
      const scr = await screensNow();
      const sc = scr[Math.max(0, Math.min(scr.length - 1, Number(display) || 0))];
      const hid = await stepAside(sc);
      if (hid.length) { const k = String(chatId || 'cli'); peeked.set(k, remember(peeked.get(k) || [], hid)); }
      const u = unitScale(sc.width, sc.height);
      const r = await call('capture', { ...box(sc), maxWidth: u.W, maxHeight: u.H, format: 'png', cursor: true });
      return { image: `data:image/png;base64,${r.data}`, width: r.width, height: r.height, displays: scr.length };
    },
    // The helper itself, for open_application (lib/apps.js): list and focus windows without a session or the bar.
    helperCall: (cmd, args, ms) => call(cmd, args, ms),
    backendInfo: () => (backend ? {
      platform: backend.platform,
      id: backend.id,
      name: backend.name,
      contractVersion: backend.contractVersion,
      ...backend.isSupported({ platform }),
      capabilities: { ...backend.capabilities },
    } : backendStatus(platform)),
    async close() { if (sess && !sess.ended) await end(sess); try { helper?.close(); } catch { /* ignore */ } helper = null; },
  };
}
