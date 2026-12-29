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
//     what changed, with a picture of the whole screen as it is then (everyLook, which the app turns on: after a click, a
//     scroll or a key the model always sees where it stands). Without it the picture is only what helps: a close-up of
//     the changed area, the whole screen when much changed or a window opened, or none when nothing changed;
//   - each model points in the numbers it learned (public/pointing.js): the picture's pixels, or 0 to 1000 across its
//     newest picture. A model on this PC also gets the controls as a numbered list with every look, and one that cannot
//     see gets only that list, with the texts between the controls (lists.js);
//   - zoom (any area, up to 4× with pixel-exact magnification) and measure (exact margins of what is inside an area, in
//     physical pixels) for checking centring, alignment and small UI bugs;
//   - find and elements read the UI as text (UI Automation, with Windows' text recognition as the fallback), so models
//     that cannot see images can still work, and every model can click by element instead of by guess. A control is looked
//     up again right before it is used: it may have moved, gone out of view, or have something in front of it;
//   - one call can do several actions (then), and typing, keys and drags stop in the middle when the user takes over;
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
import { quote as q, stateOf, isPage, controlLine, listOf, learn, newIn, turned, changedLine, itChanged, matchWords, saysWell } from './lists.js';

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
const ONE_LINE = 50; // a box higher than this is for more than one line (at 100%: Windows gives heights in physical pixels)
const HANDS_OFF_MS = 5000; // where there is no bar to click Done on (macOS, Linux), the AI goes on when the user's hands have been still this long

// Actions that only look. Approvals let these through where the others ask (public/approval.js has the same list).
export const COMPUTER_READ_ACTIONS = new Set(['screenshot', 'zoom', 'measure', 'find', 'elements', 'windows', 'screens', 'cursor_position', 'wait', 'done']);
const MOST_STEPS = 20; // in one call (then)
export const COMPUTER_ACTIONS = ['screenshot', 'zoom', 'measure', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'move', 'drag', 'scroll', 'type', 'key', 'wait', 'find', 'elements', 'element', 'windows', 'focus_window', 'window', 'open_app', 'screens', 'cursor_position', 'ask_help', 'done'];
const ACTION_ALIASES = { open_application: 'open_app', openapplication: 'open_app', openapp: 'open_app', launch_app: 'open_app', launch_application: 'open_app', start_app: 'open_app' };
export const normalizeAction = (a) => { const k = String(a || '').trim().toLowerCase().replace(/[\s-]+/g, '_'); return Object.hasOwn(ACTION_ALIASES, k) ? ACTION_ALIASES[k] : k; };

// ---- pure helpers (tested in scripts/checks/computer.test.mjs)

// How physical pixels map to screen units on one display.
export function unitScale(width, height) {
  const w = Number.isFinite(Number(width)) && Number(width) > 0 ? Number(width) : 1;
  const h = Number.isFinite(Number(height)) && Number(height) > 0 ? Number(height) : 1;
  const s = Math.min(1, UNIT_MAX_W / w, UNIT_MAX_H / h);
  return { s, W: Math.max(1, Math.round(w * s)), H: Math.max(1, Math.round(h * s)) };
}
// A point in screen units -> physical desktop pixels (the centre of the physical pixels that unit covers).
export function toPhys(screen, s, x, y) {
  const scale = Number.isFinite(s) && s > 0 ? s : 1;
  const sw = Math.max(1, Number(screen.width) || 1);
  const sh = Math.max(1, Number(screen.height) || 1);
  const px = Math.min(sw - 1, Math.max(0, Math.floor((x + 0.5) / scale)));
  const py = Math.min(sh - 1, Math.max(0, Math.floor((y + 0.5) / scale)));
  return { x: screen.x + px, y: screen.y + py };
}
export const toUnits = (screen, s, px, py) => ({ x: Math.round((px - screen.x) * s), y: Math.round((py - screen.y) * s) });

const parseNum = (x) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN);

// [x, y], "x, y", {x, y} -> {x, y} or null.
export function parsePoint(v) {
  if (v == null || v === '') return null;
  let a = v;
  if (typeof v === 'string') a = v.split(/[\s,]+/).filter(Boolean).map(Number);
  else if (!Array.isArray(v) && typeof v === 'object') a = [v.x, v.y];
  if (!Array.isArray(a) || a.length < 2) return null;
  const x = parseNum(a[0]); const y = parseNum(a[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
// [x, y, width, height], "x,y,w,h", {x, y, width, height} -> a rectangle or null.
export function parseRegion(v) {
  if (v == null || v === '') return null;
  let a = v;
  if (typeof v === 'string') a = v.split(/[\s,]+/).filter(Boolean).map(Number);
  else if (!Array.isArray(v) && typeof v === 'object') a = [v.x, v.y, v.width ?? v.w, v.height ?? v.h];
  if (!Array.isArray(a) || a.length < 4) return null;
  const [x, y, w, h] = a.slice(0, 4).map(parseNum);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  return { x, y, width: w, height: h };
}
// "ctrl+s", "ctrl+a backspace", ["alt+tab"] -> chords for the helper.
export function parseKeys(v) {
  const list = Array.isArray(v) ? v.map(String) : String(v ?? '').replace(/\s*\+\s*/g, '+').trim().split(/\s+/);
  return list.map((k) => k.trim().toLowerCase().replace(/\s*\+\s*/g, '+')).filter(Boolean);
}

// More actions in the same call (then): a list, or the JSON text of one, as some models write it.
export function stepsOf(args, out = [], seen = new Set()) {
  if (args && typeof args === 'object') seen.add(args);
  let v = args?.then;
  if (v == null || v === '') return out;
  if (typeof v === 'string') try { v = JSON.parse(v); } catch { v = ['']; }
  for (const step of Array.isArray(v) ? v : [v]) {
    if (!step || typeof step !== 'object' || !step.action) throw new Error('then needs a list of actions, like [{"action": "type", "text": "hello"}, {"action": "key", "text": "enter"}].');
    if (seen.has(step)) throw new Error('then cannot repeat the same step in a cycle.');
    if (!COMPUTER_ACTIONS.includes(normalizeAction(step.action))) throw new Error(`Unknown action "${step.action}" in then. Actions: ${COMPUTER_ACTIONS.join(', ')}.`);
    out.push(step);
    if (out.length > MOST_STEPS) throw new Error(`then takes ${MOST_STEPS} actions at most.`);
    stepsOf(step, out, seen);
  }
  return out;
}
// Whether a call only looks, with everything in then. Plan mode lets those through.
export const onlyLooks = (args) => [args, ...stepsOf(args)].every((a) => COMPUTER_READ_ACTIONS.has(normalizeAction(a?.action)));
// 12, "12" and "[12]" -> 12
const refNumber = (v) => Number(String(v ?? '').replace(/[^\d]/g, '') || NaN);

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
  if (!(w > 0 && h > 0) || !g || g.length < w * h) return { bg: 0, empty: true };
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
const fmt = (n) => String(Math.round(n));
// A turn is the user's message the AI is answering (the app and the CLI pass { id, ... }).
const turnKey = (t) => (t && typeof t === 'object' ? String(t.id || '') : String(t || ''));

// ---- the controller

// t: the app's translator (server.js serverT), for the bar. notify(title, body): a desktop notification. selfPids: the
// processes whose windows are Comedy Harness's own (the Electron app), moved out of the way while the AI works.
// dock: the desktop app's corner window (electron/dock.js): the Comedy Harness window in the way becomes a small window
// in a corner, on top and left out of screenshots, instead of being minimised. start: how the helper is started (the
// tests pass a pretend one).
export function createComputer({ t = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i)] ?? '')), notify = () => {}, selfPids = [process.pid], dock = null, everyLook = false, start = null, backend = null, platform = process.platform, handsOffMs = HANDS_OFF_MS } = {}) {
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
  const labels = () => ({ pause: t('Pause'), takeover: t('Take Over'), stop: t('Stop'), resume: t('Resume'), done: t('Done'), keep: t('Keep Control') });
  // The notice in the middle of the screen when the user's own hands paused the AI: what did it, and how not to.
  const NOTICE_CAUSE = {
    move: 'You moved the mouse while the AI was working.',
    click: 'You clicked while the AI was working.',
    wheel: 'You scrolled while the AI was working.',
    key: 'You pressed a key while the AI was working.',
  };
  const noticeWords = (cause) => ({
    title: t('The AI is paused'),
    cause: t(Object.hasOwn(NOTICE_CAUSE, cause) ? NOTICE_CAUSE[cause] : NOTICE_CAUSE.move),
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
    sess.noBar = r?.shown === false;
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
    if (st !== 'active' && sess.busy) quiet(call('cancel')); // the rest of a text is not typed into what the user does now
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
  // Without a bar nobody could give the computer back.
  let handsOff = null;
  function waitHandsOff(s) {
    clearTimeout(handsOff);
    handsOff = setTimeout(() => { if (sess === s && s.state === 'takeover' && s.why === 'input') setState('active'); }, handsOffMs);
    handsOff.unref?.();
  }
  function onUserInput(e) {
    if (sess?.noBar && !sess.ended && sess.state === 'takeover') { waitHandsOff(sess); return; }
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
    if (sess.noBar) waitHandsOff(sess);
  }
  function stop(why) {
    if (!sess || sess.ended) return;
    sess.state = 'stopped'; sess.stopWhy = why;
    if (sess.busy) quiet(call('cancel'));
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
      sess = { chatId, turn, state: 'active', status: '', screens, idx: 0, screen: null, s: 1, W: 0, H: 0, hidden: [], waiting: false, refs: new Map(), words: new Map(), nextWord: 9001, known: new Map(), sees: true, lists: false, local: false, asked: 'px', points: 'px', busy: false, bar: null, excluded: true, hover: false, graceUntil: 0, moved: {}, userHad: false, cause: '', notice: false, noticeKept: false, helpMsg: '', lastUse: Date.now(), ended: false };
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
    idleTimer.unref?.();
    return sess;
  }
  function useScreen(s, idx) {
    if (idx != null && (!Number.isInteger(idx) || idx < 0 || idx >= s.screens.length)) throw new Error(`There is no screen ${idx}. Screens: 0 to ${s.screens.length - 1}.`);
    const i = Math.max(0, Math.min(s.screens.length - 1, idx | 0));
    s.idx = i;
    s.screen = s.screens[i];
    s.view = s.screen; // what the model's newest picture shows, for one that counts from 0 to 1000 on it
    Object.assign(s, unitScale(s.screen.width, s.screen.height));
    s.tw = THUMB_W; s.th = Math.max(1, Math.round(THUMB_W * Math.max(1, s.screen.height) / Math.max(1, s.screen.width)));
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
    clearTimeout(handsOff); handsOff = null;
    wake();
    await quiet(call('watch', { on: false }));
    await quiet(call('overlay_frame', { on: false }));
    await quiet(call('overlay_hide'));
    await bringBack(s);
    emitState();
  }
  async function setStatus(s, text) { s.status = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 90); await showBar(); }

  // ---- how the model looks and points
  // Every call says what its model can do (sightOf in public/pointing.js): whether it sees pictures, how it counts on
  // them, and whether it runs on this PC.
  function forModel(s, sight) {
    s.sees = sight?.sees !== false;
    s.local = sight?.local === true;
    s.lists = !s.sees || s.local;
    const points = sight?.points === '1000' ? '1000' : 'px';
    if (points !== s.asked) { s.asked = points; s.points = points; }
  }
  // Whether positions go into the texts: only for a model that counts pixels, and those are its screen units.
  const inPixels = (s) => s.sees && s.points !== '1000';
  const outside = (s, p) => new Error(inPixels(s)
    ? `(${p.x}, ${p.y}) is outside the screen, which is ${s.W}×${s.H} screen units (the pixels of your full-screen screenshot).`
    : `(${p.x}, ${p.y}) is outside the picture: coordinates go from 0 to 1000 in both directions.`);
  // A point as the model gave it -> { units, phys, said }. A point that only makes sense in the other way of counting
  // shows how this model really counts, so its numbers are read that way from then on.
  function placeOn(s, p) {
    const said = `(${p.x}, ${p.y})`;
    if (p.x < 0 || p.y < 0) throw outside(s, p);
    if (p.x <= 1 && p.y <= 1 && (p.x % 1 || p.y % 1)) { // some models count from 0 to 1
      const v = s.points === '1000' ? s.view : s.screen;
      const phys = { x: v.x + Math.min(v.width - 1, Math.floor(p.x * v.width)), y: v.y + Math.min(v.height - 1, Math.floor(p.y * v.height)) };
      return { units: toUnits(s.screen, s.s, phys.x, phys.y), phys, said };
    }
    if (s.points !== '1000' && (p.y >= s.H || p.x >= s.W) && p.y <= 1000 && p.x <= 1000) { s.points = '1000'; s.view = s.screen; s.note = 'Your numbers count from 0 to 1000 across the picture, not its pixels, so they are read that way from now on.'; }
    else if (s.points === '1000' && (p.x > 1000 || p.y > 1000) && p.x < s.W && p.y < s.H) { s.points = 'px'; s.note = `Your numbers are the pixels of the ${s.W}×${s.H} picture, so they are read that way from now on.`; }
    if (s.points !== '1000') {
      if (p.x >= s.W || p.y >= s.H) throw outside(s, p);
      return { units: p, phys: toPhys(s.screen, s.s, p.x, p.y), said };
    }
    if (p.x > 1000 || p.y > 1000) throw outside(s, p);
    const v = s.view;
    const phys = { x: v.x + Math.min(v.width - 1, Math.floor((p.x * v.width) / 1000)), y: v.y + Math.min(v.height - 1, Math.floor((p.y * v.height) / 1000)) };
    return { units: toUnits(s.screen, s.s, phys.x, phys.y), phys, said };
  }
  // The region of a call in physical pixels, or null.
  function areaOf(s, args) {
    const r = parseRegion(args.region);
    if (!r) return null;
    if (s.points !== '1000') return unitsRectToPhys(s, r);
    // These models often give a box as its two corners. One that would end outside the picture was meant so.
    if ((r.x + r.width > 1000 || r.y + r.height > 1000) && r.width > r.x && r.height > r.y) { r.width -= r.x; r.height -= r.y; }
    const v = s.view; const kx = v.width / 1000; const ky = v.height / 1000;
    return clampRect({ x: v.x + Math.floor(r.x * kx), y: v.y + Math.floor(r.y * ky), width: Math.ceil(r.width * kx), height: Math.ceil(r.height * ky) }, s.screen);
  }

  // ---- seeing
  // The helper itself waits until the screen is still, and keeps its last look for the picture (settle in picture.cs): a
  // click takes 1.2 s that way from the call to the answer, 2.1 s with three looks and a picture taken one by one. Null
  // where the helper cannot, or where the bar would be in the way.
  async function still(s, args, ms) {
    if (s.still === false || s.excluded === false) return null;
    const r = await quiet(call('settle', { ...box(s.screen), thumb: { width: s.tw, height: s.th }, ...args }, ms));
    if (!r?.thumb) { s.still = false; return null; }
    return { ...r, thumb: Buffer.from(r.thumb, 'base64') };
  }
  // Before an action: how the screen looks, small and grey, and which window is in front.
  async function lookBefore(s) {
    const [now, fg] = await Promise.all([still(s, { before: true }), quiet(call('foreground', {}, 3000))]);
    return { thumb: now?.thumb || await thumb(s), fg };
  }
  async function thumb(s) {
    const r = await capture({ ...box(s.screen), maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: s.tw, height: s.th } });
    return r.thumb ? Buffer.from(r.thumb, 'base64') : null;
  }
  // Waits until the screen is still (or maxMs), then returns the last look. nothingMs: how long an app gets to answer
  // when nothing has moved yet.
  async function settle(s, signal, { minMs = 90, maxMs = 1500, nothingMs = 700 } = {}) {
    const r = await still(s, { min_ms: Math.min(60, minMs), max_ms: maxMs, nothing_ms: Math.min(nothingMs, maxMs) }, maxMs + 8000);
    if (signal?.aborted) throw new Error('stopped');
    if (r) return { thumb: r.thumb, settled: r.settled !== false, kept: true };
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

  // The whole screen in screen units. grid: labelled lines every 100 units; marks: points to mark; last: the picture of
  // the look settle ended with.
  async function fullShot(s, { grid = false, marks = [], last = false } = {}) {
    const r = await capture({
      ...box(s.screen), maxWidth: s.W, maxHeight: s.H,
      format: 'png', cursor: true, grid: grid && s.points !== '1000' ? 100 : 0, marks: physMarks(s, marks), ...(last ? { last: true } : {}),
    });
    s.view = s.screen;
    return { image: `data:image/png;base64,${r.data}`, width: r.width, height: r.height, cursor: r.cursor };
  }
  const physMarks = (s, marks) => (marks || []).map((m, i) => {
    const p = parsePoint(m.point || m); if (!p) return null;
    return { ...placeOn(s, p).phys, kind: 'cross', label: String(m.label ?? i + 1) };
  }).filter(Boolean);
  // A close-up of a physical area, magnified up to maxUp× with hard pixel edges, with rulers in screen units.
  async function closeUp(s, pr, { maxUp = 4, marks = [], ruler = s.points !== '1000', last = false } = {}) {
    // Magnified only by whole numbers (2×, 3×...), so every physical pixel becomes an even square.
    let up = Math.max(0.1, Math.min(maxUp, UNIT_MAX_W / pr.width, UNIT_MAX_H / pr.height));
    if (up > 1) up = Math.floor(up);
    const unitsPerPx = s.s / up;
    const u = toUnits(s.screen, s.s, pr.x, pr.y);
    const r = await capture({
      ...box(pr), scale: up, upscale: up > 1, maxWidth: Math.round(pr.width * up), maxHeight: Math.round(pr.height * up),
      format: 'png', cursor: false, marks: physMarks(s, marks), ...(last ? { last: true } : {}), // the pointer would hide what is under it
      ...(ruler ? { ruler: { x: (pr.x - s.screen.x) * s.s, y: (pr.y - s.screen.y) * s.s, unit: unitsPerPx, step: rulerStep(unitsPerPx) } } : {}),
    });
    // With rulers the picture has a band on the top and left (r.ruler: their sizes) around the screen's pixels.
    const band = r.ruler || { left: 0, top: 0 };
    const w = r.width - (band.left || 0); const h = r.height - (band.top || 0);
    s.view = box(pr);
    return { image: `data:image/png;base64,${r.data}`, width: w, height: h, up: w / pr.width, units: { x: u.x, y: u.y, width: Math.round(pr.width * s.s), height: Math.round(pr.height * s.s) }, ruler: !!r.ruler };
  }
  function closeUpText(s, c, pr) {
    if (!inPixels(s)) return `Close-up of ${pr.width}×${pr.height} physical px. Coordinates now go from 0 to 1000 across this picture, until you get one of the whole screen.`;
    const mag = c.up >= 1.05 ? `magnified ${c.up.toFixed(c.up % 1 ? 1 : 0)}× (each physical pixel is ${c.up.toFixed(c.up % 1 ? 1 : 0)} image pixels wide)` : 'at full detail';
    return `Close-up of screen area ${rect(c.units)} (${pr.width}×${pr.height} physical px), ${mag}. ${c.ruler ? 'The rulers on the top and left edges are in screen units: use those numbers to click.' : `A point (px, py) in this picture is screen (${c.units.x} + px×${(c.units.width / c.width).toFixed(3)}, ${c.units.y} + py×${(c.units.height / c.height).toFixed(3)}).`}`;
  }

  const WRITES = new Set(['Edit', 'ComboBox', 'Document', 'Spinner']);
  async function where(s) {
    const [fg, foc] = await Promise.all([quiet(call('foreground', {}, 3000)), quiet(call('focused_element', {}, 3000))]);
    let front = ''; let focus = '';
    if (fg?.hwnd && !selfPids.includes(fg.pid)) s.lastFg = fg.hwnd; // keys go back here after Comedy Harness steps aside
    if (fg?.hwnd) front = `Front window: ${q(fg.title || '(no title)')} (${fg.process || 'unknown app'})${fg.elevated ? ', running as administrator, so clicks and keys cannot reach it: ask the user to do this part (ask_help)' : ''}.`;
    const el = foc?.element;
    const writes = WRITES.has(el?.type); // only there it matters what it holds
    if (el && (el.name || el.type)) focus = `Keyboard focus: ${el.type || 'element'} ${el.name ? q(el.name) : ''}${el.password ? ' (a password box)' : ''}${writes && el.value != null && !el.password ? ` holding ${q(String(el.value).slice(0, 80))}` : ''}.`;
    return { text: [front, focus].filter(Boolean).join(' '), front, focus: writes ? focus : '', fg, focused: el || null };
  }

  // ---- the screen as text (lists.js)
  // Control numbers start at 1 in every session.
  const firstList = (s) => (s.numbered ? {} : (s.numbered = true, { fresh: true }));
  function keepRef(s, e) {
    if (e.ref == null) return;
    s.refs.set(Number(e.ref), e);
    if (s.refs.size > 3000) s.refs.delete(s.refs.keys().next().value);
  }
  // The controls in view in a window (the front one, with the menus open over it); for a model that cannot see, the
  // texts between them too.
  async function readControls(s, { hwnd, max = 400 } = {}) {
    const r = await quiet(call('element_tree', { ...(hwnd ? { hwnd } : {}), interactive_only: true, texts: !s.sees, max, depth: 60, skip_pids: selfPids, ...firstList(s) }, 12000));
    const items = (r?.elements || []).filter((e) => e.width > 0 && e.height > 0 && !e.offscreen);
    for (const e of items) if (e.usable !== false) keepRef(s, e);
    return { items, window: r?.window || null, more: !!r?.more, cut: !!r?.truncated, warning: r?.warning || '' };
  }
  // Text in the picture, for what an app draws without describing it: read by Windows itself (words.cs), elsewhere by
  // lib/vision, which takes seconds (slow). -> lines { text, x, y, width, height, words } in physical pixels.
  async function readLines(s, pr, { scale = 1.5, invert = false, slow = true } = {}) {
    if (s.reads !== false && s.excluded !== false) {
      const r = await quiet(call('text', { ...box(pr), scale, invert }, 15000));
      if (Array.isArray(r?.lines)) return r.lines;
      s.reads = false;
    }
    if (!slow || invert) return [];
    const { readText } = await import('../vision/ocr.js');
    const cap = await capture({ ...box(pr), maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: pr.width, height: pr.height } }, 20000);
    const g = Buffer.from(cap.thumb, 'base64');
    const data = new Uint8ClampedArray(pr.width * pr.height * 4);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { data[j] = data[j + 1] = data[j + 2] = g[i]; data[j + 3] = 255; }
    const [res] = await readText([{ name: 'screen', img: { w: pr.width, h: pr.height, data } }]);
    return (res?.lines || []).map((ln) => {
      const text = String(ln.text || ''); const one = ln.w / Math.max(1, text.length);
      const words = [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], x: pr.x + ln.x + m.index * one, y: pr.y + ln.y, width: m[0].length * one, height: ln.h }));
      return { text, x: pr.x + ln.x, y: pr.y + ln.y, width: ln.w, height: ln.h, words };
    });
  }
  // Words get a number to click too, from 9001 on. The same words at the same place keep theirs.
  function wordRef(s, w) {
    const r = { type: 'words', name: w.text, x: Math.round(w.x), y: Math.round(w.y), width: Math.round(w.width), height: Math.round(w.height) };
    for (const [ref, old] of s.words) if (old.name === r.name && Math.abs(old.x - r.x) < 6 && Math.abs(old.y - r.y) < 6) { s.words.set(ref, { ...r, ref }); return ref; }
    const ref = s.nextWord++;
    s.words.set(ref, { ...r, ref });
    if (s.words.size > 1000) s.words.delete(s.words.keys().next().value);
    return ref;
  }
  function wordLine(s, w) {
    const ref = wordRef(s, w); const c = toUnits(s.screen, s.s, w.x + w.width / 2, w.y + w.height / 2);
    return `[${ref}] words ${q(w.text)}${inPixels(s) ? ` at (${c.x}, ${c.y})` : ''}${w.line && w.line !== w.text ? `, in the line ${q(w.line)}` : ''}`;
  }
  // The list a look comes with. An app that draws everything itself (a game, a canvas) has no controls to list: then
  // the words in its picture (s.thin: the list does not tell what is there, so the model needs the picture).
  const LIST_HEAD = 'Controls you can use (ref in brackets):';
  const TEXT_HEAD = 'What is on it, from top to bottom (a number in brackets is a ref to use; the rest is text):';
  async function listText(s, got = null) {
    const r = got || await readControls(s);
    s.known = learn(r.items);
    s.thin = true;
    const place = (e) => (e.nowhere ? null : { x: (e.x + e.width / 2 - s.screen.x) / s.screen.width, y: (e.y + e.height / 2 - s.screen.y) / s.screen.height });
    const room = s.sees ? {} : s.local ? { count: 100, chars: 3600 } : { count: 300, chars: 12000 };
    const { lines, left } = listOf(r.items, { ...room, placeOf: place });
    const w = r.window;
    if (r.items.filter((e) => e.usable !== false && !isPage(e)).length < 4 && (!w || w.width * w.height > 250000)) {
      const area = w && w.width > 0 && !w.minimized && onScreen(w, s.screen) ? clampRect(w, s.screen) : box(s.screen);
      const words = (await quiet(readLines(s, area, { slow: !s.sees }))) || [];
      if (words.length > lines.length) return ['Words on the screen (ref in brackets):', ...words.slice(0, s.sees ? 40 : 80).map((x) => wordLine(s, x))].join('\n');
    }
    if (!lines.length) return r.warning || 'This window does not say which controls it has.';
    s.thin = false;
    const more = left ? `(${left} more: name one as target to use it.)` : r.more ? '(More is out of view: scroll, or name it as target.)' : '';
    return [s.sees ? LIST_HEAD : TEXT_HEAD, ...lines, more].filter(Boolean).join('\n');
  }
  // After an action: the controls that came and the ones that say something else now, or the whole list when most of it
  // is new. own: what became of the control that was used (known by its number, or by its name where that is not told).
  async function whatChanged(s, whole, used) {
    const r = await readControls(s);
    if (!r.items.length) return { text: s.sees ? '' : await listText(s, r), own: '' };
    const { fresh, changed, all } = newIn(s.known, r.items);
    // No list had it yet when a model starts with a click, or when the step before opened its window: then what it said
    // when it was looked up, right before the action, tells whether it changed.
    const same = (e) => (used.ref != null ? e.ref === used.ref : e.type === used.type && e.name === used.name);
    const mine = used && (changed.find(same) || fresh.find((e) => e.usable !== false && same(e) && turned(used, e))); const own = mine ? itChanged(mine) : '';
    s.did = mine?.toggle ? { ref: mine.ref, now: itChanged(mine) } : null;
    if (whole || !s.known.size || fresh.length > Math.max(12, all * 0.6)) return { text: await listText(s, r), own };
    for (const [k, v] of learn(r.items)) s.known.set(k, v);
    const lines = changed.filter((e) => e !== mine).slice(0, 12).map(changedLine);
    if (fresh.length) { const n = listOf(fresh, { count: 40, chars: 2000 }); lines.push('New on the screen:', ...n.lines, ...(n.left ? [`(${n.left} more: name one as target to use it.)`] : [])); }
    return { text: lines.join('\n'), own };
  }
  // The whole screen as this model gets it: the window in front, the list, and the picture. A model on this PC takes 3 to
  // 9 seconds to look at one, so without everyLook it gets it when it asks (card) or when the list does not tell enough.
  async function wholeLook(s, head, { card = false, ...o } = {}) {
    let f = card || (s.sees && (!s.lists || everyLook)) ? await fullShot(s, o) : null;
    const info = await where(s);
    s.front = info.front;
    const list = s.lists ? await listText(s) : '';
    if (!f && s.sees && s.thin) f = await fullShot(s, o);
    return { f, info, text: [typeof head === 'function' ? head(f) : head, info.text, list].filter(Boolean).join('\n'), ...(f ? { meta: { image: f.image } } : {}) };
  }
  const unitsLine = (s) => (inPixels(s) ? ` (${s.W}×${s.H} screen units)` : '');

  // After an action: what changed, with the picture that shows it best. more: other actions follow in the same call, so
  // nobody looks at this one.
  // used: the control that was clicked or typed in.
  async function afterAction(s, before, signal, mode = 'auto', { more = false, used = null, ...opts } = {}) {
    const { thumb: after, settled, kept } = await settle(s, signal, opts);
    // The places that changed (a lone pixel or two is a blinking caret). The one at or nearest the action is what it
    // did; others (a clock, another app redrawing) are only named.
    const clusters = changeClusters(before.thumb, after, s.tw, s.th).filter((c) => c.n > 2);
    if (more) return { lines: clusters.length ? [] : ['Nothing on the screen changed.'], image: null, nothing: !clusters.length };
    if (everyLook) mode = 'full';
    const info = await where(s);
    const fgChanged = !!(before.fg && info.fg && before.fg.hwnd !== info.fg.hwnd);
    const nothing = !clusters.length && !fgChanged;
    const lines = [];
    let image = null;
    const moved = fgChanged ? await follow(s, info.fg) : '';
    if (moved) { const l = await wholeLook(s, moved); return { lines: [l.text], image: l.meta?.image || null, nothing: false }; }
    if (s.lists) { // the outcome first, and nothing that the model knows already
      // Nothing happened, and it has not seen what is there, or it is the second time in a row: then it needs the list.
      s.idle = nothing ? (s.idle || 0) + 1 : 0;
      const n = nothing ? { text: !s.known.size || s.idle === 2 ? await listText(s) : '', own: '' } : await whatChanged(s, fgChanged, used);
      if (nothing) lines.push(settled ? 'Nothing on the screen changed.' : 'The screen is still moving (an animation or loading).');
      else if (!n.own && !n.text) lines.push(`The screen changed${settled ? '' : ', and it is still moving'}.`);
      if (info.front && info.front !== s.front) lines.push(info.front);
      if (info.focus && !n.own) lines.push(info.focus);
      s.front = info.front;
      if (n.text) lines.push(n.text);
      if (s.sees && (!nothing || everyLook) && (mode === 'full' || (mode === 'auto' && ((!n.own && !n.text) || s.thin)))) image = (await fullShot(s, { last: kept })).image;
      return { lines, image, nothing, own: n.own };
    }
    const covered = clusters.reduce((a, c) => a + c.box.width * c.box.height, 0) / (s.tw * s.th);
    if (nothing) lines.push(settled ? 'Nothing on the screen changed.' : 'The screen is still moving (an animation or loading).');
    else if (!inPixels(s)) { // a model that counts from 0 to 1000 always does so on the whole screen
      lines.push(`${fgChanged ? 'A different window is in front now' : 'The screen changed'}${settled ? '' : ', and it is still moving'}.`);
      if (mode === 'auto') mode = 'full';
    } else {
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
        const c = await closeUp(s, r, { maxUp: 2, last: kept });
        image = c.image;
        lines.push(`The picture is a close-up of the changed area. ${closeUpText(s, c, r)}`);
      }
    }
    if (mode === 'full') { const f = await fullShot(s, { last: kept }); image = f.image; lines.push(`The picture is the whole screen${unitsLine(s)}.`); }
    if (info.text) lines.push(info.text);
    return { lines, image, nothing };
  }

  // ---- acting
  function point(s, args, key = 'coordinate') {
    const p = parsePoint(args[key] ?? (key === 'coordinate' ? (args.x != null ? [args.x, args.y] : null) : null));
    return p ? placeOn(s, p) : null;
  }
  const pointOf = (s, el, x, y) => { const phys = { x: Math.round(x ?? el.x + el.width / 2), y: Math.round(y ?? el.y + el.height / 2) }; return { units: toUnits(s.screen, s.s, phys.x, phys.y), phys, el }; };
  const called = (s, el) => `${s.lists && el.ref != null ? `[${el.ref}] ` : ''}${el.type === 'words' ? 'the words' : el.type || 'element'} ${q(el.name || el.help)}`;
  const BUTTONS = new Set(['Button', 'Hyperlink', 'MenuItem', 'TabItem', 'CheckBox', 'RadioButton', 'ComboBox', 'SplitButton', 'Edit', 'ListItem', 'TreeItem', 'DataItem', 'Slider']);

  // Where a control is right now (element_box in the helper). It may have moved since it was listed, be out of view (then
  // it is scrolled into it), be gone, or have something in front of it.
  async function refPoint(s, ref, { again = false } = {}) {
    const n = refNumber(ref);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`There is no element ${ref} (or it has no box). Run find or elements again for fresh refs.`);
    const word = s.words.get(n);
    if (word) return pointOf(s, word);
    const known = s.refs.get(n);
    let r = await quiet(call('element_box', { ref: n, reveal: true }, 8000));
    if (!r?.element && !r?.gone) { // no helper that looks again: where it was when it was listed
      if (!(known?.width > 0)) throw new Error(`There is no element ${ref} (or it has no box). Run find or elements again for fresh refs.`);
      return pointOf(s, known);
    }
    if (r.element?.offscreen && r.hwnd && (await quiet(call('windows')))?.windows?.find((w) => w.hwnd === r.hwnd)?.minimized) {
      await quiet(call('window', { hwnd: r.hwnd, op: 'restore' }));
      await sleep(250);
      r = (await quiet(call('element_box', { ref: n, reveal: true }, 8000))) || r;
    }
    const el = r.element;
    if (!(el?.width > 0 && el.height > 0)) {
      // An app that drew its list again gives the same control a new number.
      const name = String(known?.name || known?.help || '');
      const same = name && !again ? (await findOnScreen(s, name, { type: known.type, ocr: false })).items.filter((m) => m.score >= 95 && !m.e.offscreen) : [];
      if (same.length === 1) return refPoint(s, same[0].ref, { again: true });
      throw new Error(`${known ? called(s, known) : `Element ${n}`} is not on the screen any more.${s.lists ? '' : ' Look again before you go on.'}`);
    }
    const now = { ...known, ...el, ref: n };
    keepRef(s, now);
    if (el.nowhere) return { el: now, nowhere: true }; // Wayland: no app says where its controls are (atspi.js)
    if (el.offscreen) throw new Error(`${called(s, now)} is out of view, and its app cannot bring it into view by itself. Scroll to it first.`);
    let front = r.covered;
    if (front?.kind === 'window' && !selfPids.includes(front.pid) && r.hwnd) {
      await quiet(call('window', { hwnd: r.hwnd, op: 'focus' }));
      await sleep(200);
      r = (await quiet(call('element_box', { ref: n, reveal: true }, 8000))) || r;
      front = r.covered;
      if (front?.kind === 'window' && !selfPids.includes(front.pid)) throw new Error(`${called(s, now)} is behind the window ${q(front.title)} (${front.process || 'unknown app'}), which stays in front. Move or close that one first.`);
    }
    if (front?.kind === 'element' && front.name && BUTTONS.has(front.type)) throw new Error(`Not done: ${front.type} ${q(front.name)} is in front of ${called(s, now)}. Deal with what is in front first.`);
    return pointOf(s, now, r.x, r.y);
  }

  // The one control that says these words. Several: the model gets them with their numbers and chooses.
  async function byWords(s, want, { typing = false, window } = {}) {
    // (a small model names a window with everything it does, and not always right: then it is looked for everywhere)
    const win = window == null || window === '' ? null : await findWindow(window).catch(() => null);
    const r = await findOnScreen(s, want, { window: win?.hwnd, max: 12 });
    let items = r.items;
    if (!items.length) {
      const short = `Nothing on the screen says ${q(want)}. Use the words exactly as they are on the control, or look again.`;
      throw Object.assign(new Error(`${short}${s.lists ? `\n${await listText(s)}` : ''}`), { short });
    }
    if (typing) { const boxes = items.filter((m) => m.e && WRITES.has(m.e.type) && !m.e.readonly); if (boxes.length) items = boxes; }
    const best = items[0];
    let like = items.filter((m) => m.score >= best.score - 4 && !!m.e?.offscreen === !!best.e?.offscreen);
    const controls = like.filter((m) => m.e && m.e.type !== 'Text'); // rather the button than a sentence with its name
    if (controls.length) like = controls;
    if (like.length === 1) return refPoint(s, like[0].ref);
    if (like.length > 1) throw new Error(`${like.length} things say ${q(want)}. Which one? Use its ref:\n${like.slice(0, 8).map((m) => m.line).join('\n')}`);
    return refPoint(s, best.ref);
  }
  // Where an action goes: a number, the words on a control (target; for a click, text says the same), or a position.
  async function place(s, args, { words = null, typing = false } = {}) {
    if (args.ref != null && args.ref !== '') return refPoint(s, args.ref);
    const want = String(args.target ?? '').trim();
    const p = point(s, args);
    if (want) try { return await byWords(s, want, { typing, window: args.window }); } catch (e) { if (!p) throw e; }
    if (p) return p;
    const said = String(words ?? '').trim();
    return said ? byWords(s, said, { typing, window: args.window }) : null;
  }
  // What needs a position on the screen, for a control whose place nobody tells.
  const placed = (p) => { if (p?.nowhere) throw new Error('This desktop does not tell where a control is on the screen: it can be clicked and typed in by its words. For this, look at the screen and give a position.'); return p; };
  // Where a drag ends: a position, or a control by its number ([12]) or its words.
  async function placeTo(s, to) {
    if (to == null || to === '') return null;
    const p = parsePoint(to);
    if (p) return placeOn(s, p);
    const one = Array.isArray(to) ? to[0] : to;
    return /^\[?\d+\]?$/.test(String(one).trim()) ? refPoint(s, one) : byWords(s, String(one));
  }
  // What there is to use at a point. A click that misses a control by a few pixels goes to the control: a model that
  // counts to 1000 is about 2 px off at best.
  const NEAR_PX = 8;
  async function under(s, p) {
    const el = (await quiet(call('element_at', { ...p.phys, near: NEAR_PX, limit_ms: 400, ...firstList(s) }, 3000)))?.element;
    if (!el || el.usable === false) return { ...p, bare: !!el };
    if (isPage(el)) return p;
    keepRef(s, el);
    if (!el.off_by) return { ...p, el };
    const inside = (v, from, size) => { const edge = Math.min(4, size >> 1); return Math.max(from + edge, Math.min(from + size - 1 - edge, v)); };
    return { ...pointOf(s, el, inside(p.phys.x, el.x, el.width), inside(p.phys.y, el.y, el.height)), said: p.said, off: el.off_by };
  }
  // The ring that shows the user where the AI is about to click. meanwhile: what is done while it shows.
  async function aim(s, phys, kind, extra = {}, meanwhile = null) {
    await quiet(call('overlay_avoid', phys));
    // the corner window moves to another corner when the AI is about to press, scroll or let go under it
    if (await dockDo('avoid', [phys, extra.to_x != null ? { x: extra.to_x, y: extra.to_y } : null])) await sleep(150);
    await quiet(call('overlay_ripple', { ...phys, kind: 'aim', ...extra }));
    const t0 = Date.now();
    const got = meanwhile ? await meanwhile() : null;
    await sleep(Math.max(0, (kind === 'move' ? 120 : 230) - (Date.now() - t0)));
    return got;
  }

  // The AI's own mouse and keys. They stop in the middle when the user takes over, or stops the chat.
  async function input(s, cmd, a, ms, signal) {
    const cut = (got) => Object.assign(new Error('The user took over the computer.'), { cut: { cmd, ...got } });
    if (s.state !== 'active') throw cut({}); // while the ring was showing
    const onAbort = () => quiet(call('cancel'));
    signal?.addEventListener?.('abort', onAbort, { once: true });
    s.busy = true;
    try {
      const r = await call(cmd, a, ms);
      if (signal?.aborted) throw new Error('stopped');
      if (r?.stopped) throw cut(r);
      return r;
    } finally { s.busy = false; signal?.removeEventListener?.('abort', onAbort); }
  }

  // Works on another display from here on. Comedy Harness steps aside there, and comes back on the one it leaves.
  async function useOther(s, idx) {
    useScreen(s, idx);
    await bringBack(s);
    await quiet(call('overlay_frame', { on: true, x: s.screen.x + 8, y: s.screen.y + 8 }));
  }
  // An app may open on the display it was on last time.
  async function follow(s, w) {
    if (!w?.hwnd || w.minimized || !(w.width > 0) || onScreen(w, s.screen) || selfPids.includes(w.pid)) return '';
    const i = s.screens.findIndex((sc) => onScreen(w, sc));
    if (i < 0) return '';
    await useOther(s, i);
    await getOutOfTheWay(s);
    return `${q(w.title || w.process)} is on screen ${i}, which you use from now on (screen switches).`;
  }

  const ACTION_STATUS = {
    click: 'Clicking', double_click: 'Double-clicking', triple_click: 'Triple-clicking', right_click: 'Right-clicking', middle_click: 'Clicking',
    move: 'Moving the mouse', drag: 'Dragging', scroll: 'Scrolling', type: 'Typing', key: 'Pressing keys', wait: 'Waiting',
    screenshot: 'Looking at the screen', zoom: 'Looking closely', measure: 'Measuring', find: 'Searching the screen', elements: 'Reading the window',
    element: 'Using a control', windows: 'Looking at the windows', focus_window: 'Switching windows', window: 'Arranging a window', open_app: 'Opening an app', screens: 'Looking at the screens', cursor_position: 'Looking at the screen',
  };

  const DONE = 'Done with the computer: the bar is gone and Comedy Harness is back on screen.';
  // meta.first: the first picture since the AI began with the computer, whichever step it came with, so the user gets it as
  // a card. A model that cannot see gets none by itself, so one is taken for the user after its first action.
  async function run(args = {}, ctx = {}) {
    const out = await runCall(args, ctx); const s = sess; if (!s || s.ended || s.pictured) return out;
    if (everyLook && !s.sees && !out.meta?.image && !COMPUTER_READ_ACTIONS.has(normalizeAction(args.action))) { const f = await quiet(fullShot(s, { last: true })); if (f) out.meta = { ...out.meta, image: f.image }; }
    if (out.meta?.image) { s.pictured = true; out.meta.first = true; }
    return out;
  }
  async function runCall(args, ctx) {
    const action = normalizeAction(args.action);
    if (!COMPUTER_ACTIONS.includes(action)) throw new Error(`Unknown action "${args.action}". Actions: ${COMPUTER_ACTIONS.join(', ')}.`);
    const steps = stepsOf(args);
    const signal = ctx.signal;
    if (action === 'done') {
      if (sess && !sess.ended && sess.chatId === String(ctx.sessionId || 'cli')) { await end(sess); return { text: DONE }; }
      return { text: 'Computer use was not running.' };
    }
    const s = await begin(ctx, args);
    forModel(s, ctx.sight);
    // The user answered (or skipped) the OK it was waiting for: from here their hands on the mouse take over again,
    // after a moment to let go of it.
    if (s.waiting) { s.waiting = false; s.graceUntil = Math.max(s.graceUntil, Date.now() + GRACE_MS); }
    if (args.screen != null && args.screen !== '' && Number(args.screen) !== s.idx) await useOther(s, Number(args.screen));
    await setStatus(s, args.status || t(ACTION_STATUS[action] || 'Working'));
    const waited = await gate(s, signal);
    await getOutOfTheWay(s); // (after the gate: never while the user has the computer)
    if (waited?.tookOver && !COMPUTER_READ_ACTIONS.has(action) && action !== 'ask_help') return handedBack(s, waited);
    const note = waited ? `(You were paused for ${Math.round(waited.waited / 1000)} s.) ` : '';
    try {
      const out = steps.length ? await several(s, [args, ...steps], signal) : await act(s, action, args, signal);
      if (note) out.text = note + out.text;
      if (s.note) { out.text += `\n${s.note}`; s.note = ''; }
      return out;
    } catch (e) {
      if (!e.cut) throw e;
      const w = (await gate(s, signal)) || { waited: 0, how: '' }; // (it throws when the user stopped it)
      await getOutOfTheWay(s);
      return handedBack(s, w, e.cut);
    } finally {
      s.lastUse = Date.now();
      if (!s.ended && s.state === 'active') setStatus(s, t('Thinking'));
    }
  }

  // The user had the screen: anything the AI planned from its last look may be wrong now, so it looks again first.
  // cut: it was in the middle of something ({ part, done } say how far it got).
  async function handedBack(s, waited, cut = {}) {
    const l = await wholeLook(s, `${cut.done?.length ? `${numbered(cut.done)}\n` : ''}${cut.part ? 'Stopped in the middle' : 'Not done'}: the user took over the computer${waited.how ? ` (${waited.how})` : ''} for ${Math.round(waited.waited / 1000)} s and then handed it back.${cut.part ? ` ${cut.part}` : ''} The screen may have changed, so here it is again${unitsLine(s)}. Check it, then act again.`);
    return { text: l.text, ...(l.meta ? { meta: l.meta } : {}) };
  }

  // The actions of one call (then), one after the other. Only the last one is looked at. One that does not work ends it
  // there: the model hears how far it got and sees the screen.
  const numbered = (list) => list.map((x, i) => `${i + 1}. ${x}`).join('\n');
  async function several(s, steps, signal) {
    const done = [];
    for (const [i, step] of steps.entries()) {
      const action = normalizeAction(step.action);
      try {
        if (i) {
          const waited = await gate(s, signal);
          if (waited?.tookOver) throw Object.assign(new Error('The user took over the computer.'), { cut: {} });
          await getOutOfTheWay(s);
          await setStatus(s, step.status || t(ACTION_STATUS[action] || 'Working'));
        }
        if (action === 'done') { await end(s); return { text: numbered([...done, DONE]) }; }
        const out = await act(s, action, step, signal, { more: i < steps.length - 1 });
        done.push(out.text);
        if (i === steps.length - 1) return { ...out, text: numbered(done) };
      } catch (e) {
        if (e.cut) { e.cut.done = done; throw e; }
        if (!i || signal?.aborted || s.ended || s.state === 'stopped') throw e;
        const left = steps.length - i - 1;
        const l = await wholeLook(s, `${numbered([...done, `Not done: ${e.short || e.message}`])}\n${left ? `The ${left === 1 ? 'action' : `${left} actions`} after it ${left === 1 ? 'was' : 'were'} not done either. ` : ''}Here is the screen now${unitsLine(s)}.`);
        return { text: l.text, ...(l.meta ? { meta: l.meta } : {}) };
      }
    }
    return { text: numbered(done) };
  }

  // Scrolls until the words are in view: at once where the app can bring a control into view, else step by step.
  async function scrollTo(s, want, p, dir, signal) {
    const inView = (r) => r.items.find((m) => !m.e || (!m.e.offscreen && !m.e.covered));
    let r = await findOnScreen(s, want, { max: 5 });
    if (inView(r)) return { hit: inView(r), turns: 0 };
    if (r.where === 'out of view') { const got = await refPoint(s, r.items[0].ref).catch(() => null); if (got) return { hit: { line: elementLine(s, { ...got.el, offscreen: false }) }, turns: 1 }; }
    const n = dir === 'up' || dir === 'left' ? -5 : 5;
    for (let turns = 1; turns <= 25; turns++) {
      if (await gate(s, signal)) throw new Error('The user took over while it was scrolling. Look again before you go on.');
      const before = await lookBefore(s);
      await input(s, 'mouse', { action: 'scroll', x: p.phys.x, y: p.phys.y, amount: n, horizontal: dir === 'left' || dir === 'right' }, 20000, signal);
      const { thumb: after } = await settle(s, signal, { minMs: 60, maxMs: 900, nothingMs: 350 });
      if (diffThumbs(before.thumb, after, s.tw, s.th).n <= 2) return { turns: turns - 1, end: true };
      r = await findOnScreen(s, want, { max: 5 });
      if (inView(r)) return { hit: inView(r), turns };
    }
    return { turns: 25 };
  }

  async function act(s, action, args, signal, { more = false } = {}) {
    const shotMode = ['none', 'full', 'auto'].includes(String(args.screenshot || '').toLowerCase()) ? String(args.screenshot).toLowerCase() : 'auto';
    if (action !== 'click') s.did = null;
    const lookAfter = (before, opts) => afterAction(s, before, signal, shotMode, { ...opts, more });
    const doAndLook = async (fn, opts) => {
      const before = await lookBefore(s);
      const res = await fn();
      return { res, look: await lookAfter(before, opts) };
    };
    const result = (head, look) => ({ text: [look.own ? `${head} ${look.own}` : head, ...look.lines].filter(Boolean).join('\n'), ...(look.image ? { meta: { image: look.image } } : {}) });
    const shown = (l) => ({ text: l.text, ...(l.meta ? { meta: l.meta } : {}) });
    const needs = (what) => new Error(`${what} needs target (the words on the control), ${s.sees ? 'ref or coordinate: [x, y]' : 'or ref: its number in the list'}.`);
    // "at (x, y)" for what was used; a model that has the list hears its number and name instead.
    const spot = (p) => (inPixels(s) && !p.nowhere ? ` at (${fmt(p.units.x)}, ${fmt(p.units.y)})${p.el ? ` on ${called(s, p.el)}` : ''}` : p.el ? ` ${called(s, p.el)}` : ` at ${p.said}`);
    // The area of a ref, a target or a region, in physical pixels.
    const areaFor = async (what, pad) => {
      const p = (args.ref != null && args.ref !== '') || args.target ? await place(s, { ref: args.ref, target: args.target, window: args.window }) : null;
      if (placed(p)) return { pr: clampRect({ x: p.el.x - pad, y: p.el.y - pad, width: p.el.width + pad * 2, height: p.el.height + pad * 2 }, s.screen), el: p.el };
      const pr = areaOf(s, args);
      if (!pr) throw new Error(`${what} needs region: [x, y, width, height]${inPixels(s) ? ' in screen units' : ''}${what === 'measure' ? ' around the thing to check (a button, a card, an icon box)' : ''}, or target or ref: a control.`);
      return { pr };
    };

    switch (action) {
      case 'screenshot': {
        // (card: a model that cannot see gets the text, and the user the picture in the chat)
        return shown(await wholeLook(s, (f) => {
          const which = s.screens.length > 1 ? ` of screen ${s.idx} (there are ${s.screens.length}: pass screen to switch)` : '';
          if (!inPixels(s)) return `Screenshot${which || ' of the whole screen'}.`;
          const cur = f.cursor ? toUnits(s.screen, s.s, f.cursor.x, f.cursor.y) : null;
          return `Screenshot${which}: ${s.screen.width}×${s.screen.height} physical px, shown at ${f.width}×${f.height}. Coordinates are screen units: the pixels of this picture.${args.grid ? ' The grid lines are every 100 screen units.' : ''}${cur ? ` The mouse is at (${cur.x}, ${cur.y}).` : ''}`;
        }, { grid: !!args.grid, marks: args.marks, card: true }));
      }
      case 'zoom': {
        const { pr, el } = await areaFor('zoom', 12);
        const c = await closeUp(s, pr, { maxUp: Math.max(1, Math.min(8, Number(args.scale) || 4)), marks: args.marks });
        if (s.sees) return { text: closeUpText(s, c, pr), meta: { image: c.image } };
        const says = (await readLines(s, pr, { scale: 2.5 })).map((x) => x.text);
        return { text: `${el ? `${called(s, el)}${stateOf(el).length ? `, ${stateOf(el).join(', ')}` : ''}. ` : ''}${says.length ? `The text there:\n${says.join('\n')}` : 'There is no text there.'}`, meta: { image: c.image } };
      }
      case 'measure': {
        const { pr, el } = await areaFor('measure', 0);
        const what = el ? `${el.type || 'element'} ${q(el.name)}` : '';
        if (pr.width * pr.height > 2400 * 1400) throw new Error('That area is too big to measure. Measure one control or card at a time.');
        const r = await capture({ ...box(pr), maxWidth: 8, maxHeight: 8, format: 'jpeg', quality: 1, cursor: false, thumb: { width: pr.width, height: pr.height } });
        const g = Buffer.from(r.thumb, 'base64');
        const mi = measureInside(g, pr.width, pr.height);
        const m = mi.inner && !mi.inner.empty ? mi.inner : mi.outer;
        const head = `Measured ${what || 'the area'}${inPixels(s) ? ` ${rect(physRectToUnits(s, pr))} in screen units =` : ':'} ${pr.width}×${pr.height} physical px at (${pr.x}, ${pr.y}). Numbers below are physical pixels (exact).`;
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
        let p = await place(s, args, { words: args.text });
        if (!p) throw needs(action);
        if (p.nowhere && action === 'click' && !args.modifiers) { // pressed by its app, without the mouse
          const { look } = await doAndLook(() => call('element', { ref: p.el.ref, action: 'invoke' }, 15000), { used: p.el });
          return result(`Clicked${spot(p)}.`, look);
        }
        placed(p);
        // A small model often clicks a switch again that its last click has just switched.
        const did = s.did; s.did = null;
        if (did && s.local && action === 'click' && p.el?.ref === did.ref) return { text: `Not clicked again: your last click did it already. ${called(s, p.el)}: ${did.now} Click it once more only to switch it back.` };
        const button = action === 'right_click' ? 'right' : action === 'middle_click' ? 'middle' : String(args.button || 'left');
        const mouseAction = action === 'double_click' ? 'double_click' : action === 'triple_click' ? 'triple_click' : 'click';
        const mods = args.modifiers ? parseKeys(args.modifiers).flatMap((k) => k.split('+')) : [];
        const before = await aim(s, p.phys, '', {}, async () => { const b = await lookBefore(s); if (!p.el) p = await under(s, p); return b; });
        await input(s, 'mouse', { action: mouseAction, x: p.phys.x, y: p.phys.y, button, modifiers: mods }, 20000, signal);
        quiet(call('overlay_ripple', { ...p.phys, kind: action === 'double_click' ? 'double' : button === 'right' ? 'right' : 'click' }));
        const look = await lookAfter(before, { at: p.phys, used: p.el });
        if (look.nothing && p.bare) look.lines.push('There is no control at that point.');
        const verb = { click: 'Clicked', double_click: 'Double-clicked', triple_click: 'Triple-clicked', right_click: 'Right-clicked', middle_click: 'Middle-clicked' }[action];
        return result(`${verb}${mods.length ? ` with ${mods.join('+')}` : ''}${spot(p)}${p.off ? ` (your point was ${p.off} px beside it)` : ''}.`, look);
      }
      case 'move': {
        const p = placed(await place(s, args, { words: args.text }));
        if (!p) throw needs('move');
        const before = await aim(s, p.phys, 'move', {}, () => lookBefore(s));
        await input(s, 'mouse', { action: 'move', x: p.phys.x, y: p.phys.y, duration_ms: 120 }, 20000, signal);
        return result(`Moved the mouse${inPixels(s) ? ` to (${fmt(p.units.x)}, ${fmt(p.units.y)})` : ` to${spot(p).replace(/^ at/, '')}`}.`, await lookAfter(before, { maxMs: 900, at: p.phys }));
      }
      case 'drag': {
        const a = placed(await place(s, args));
        const b = placed(await placeTo(s, args.to));
        if (!a || !b) throw new Error(`drag needs where to press (target, ref${s.sees ? ' or coordinate' : ''}) and to: where to let go (${s.sees ? '[x, y] or ' : ''}[ref]).`);
        const before = await aim(s, a.phys, 'drag', { to_x: b.phys.x, to_y: b.phys.y }, () => lookBefore(s));
        await input(s, 'mouse', { action: 'drag', x: a.phys.x, y: a.phys.y, to_x: b.phys.x, to_y: b.phys.y, duration_ms: Math.max(150, Math.min(3000, Number(args.duration_ms) || 450)), button: String(args.button || 'left') }, 15000, signal);
        quiet(call('overlay_ripple', { ...b.phys, kind: 'click' }));
        const look = await lookAfter(before, { at: b.phys });
        return result(inPixels(s) ? `Dragged from (${fmt(a.units.x)}, ${fmt(a.units.y)}) to (${fmt(b.units.x)}, ${fmt(b.units.y)}).` : `Dragged from${spot(a).replace(/^ at/, '')} to${spot(b).replace(/^ at/, '')}.`, look);
      }
      case 'scroll': {
        let p = placed(await place(s, args));
        if (!p) { // the middle of the window in front
          const fg = await quiet(call('foreground', {}, 3000));
          const w = fg?.width > 0 && !fg.minimized && onScreen(fg, s.screen) ? clampRect(fg, s.screen) : s.screen;
          p = pointOf(s, w); p = { units: p.units, phys: p.phys, said: 'the middle' };
        }
        const dir = String(args.direction || 'down').toLowerCase();
        if (!['up', 'down', 'left', 'right'].includes(dir)) throw new Error('direction is up, down, left or right.');
        const n = Math.max(1, Math.min(30, Number(args.amount) || 3));
        const want = String(args.text || '').trim();
        const before = await aim(s, p.phys, 'move', {}, () => lookBefore(s));
        if (want) {
          const r = await scrollTo(s, want, p, dir, signal);
          const look = await lookAfter(before, { nothingMs: 0 });
          return result(r.hit ? `${r.turns ? `Scrolled until ${q(want)} was in view` : `${q(want)} is in view already`}: ${r.hit.line}` : `${q(want)} did not come up: scrolled ${dir}${r.end ? ' to the end' : ' a long way'}.`, look);
        }
        await input(s, 'mouse', { action: 'scroll', x: p.phys.x, y: p.phys.y, amount: dir === 'up' || dir === 'left' ? -n : n, horizontal: dir === 'left' || dir === 'right' }, 20000, signal);
        quiet(call('overlay_ripple', { ...p.phys, kind: dir === 'up' ? 'scroll_up' : 'scroll_down' }));
        const look = await lookAfter(before, { at: p.phys });
        return result(`Scrolled ${dir} ${n} notch${n === 1 ? '' : 'es'}${inPixels(s) ? ` at (${fmt(p.units.x)}, ${fmt(p.units.y)})` : ''}.${look.nothing ? ' That is the end, or nothing scrolls there.' : ''}`, look);
      }
      case 'type': {
        const text = String(args.text ?? '');
        if (!text) throw new Error('type needs text.');
        if (text.length > 20000) throw new Error('That is too much text to type (20,000 characters at most). Paste it another way, or type it in parts.');
        const p = await place(s, args, { typing: true });
        if (p?.nowhere) await call('element', { ref: p.el.ref, action: 'focus' }, 15000);
        else if (p) {
          await aim(s, p.phys);
          await input(s, 'mouse', { action: 'click', x: p.phys.x, y: p.phys.y }, 20000, signal);
          quiet(call('overlay_ripple', { ...p.phys, kind: 'click' }));
          await sleep(120, signal);
        }
        const foc = await quiet(call('focused_element', {}, 3000));
        if (foc?.element?.password) throw new Error('The focused box is a password box. Do not type passwords: use action ask_help to ask the user to type it, then continue.');
        // A one-line box that is named is filled: what it holds makes way, or the click would have put the new text in the
        // middle of it. A document is written into where it was clicked.
        const held = p?.el && ['Edit', 'ComboBox'].includes(foc?.element?.type) && !(foc.element.height > ONE_LINE * (platform === 'win32' ? s.screen.scale || 1 : 1)) ? String(foc.element.value || '') : '';
        const fills = held.trim() !== '' && !held.includes('\n');
        if (fills) await input(s, 'key', { keys: [platform === 'darwin' ? 'cmd+a' : 'ctrl+a'], repeat: 1 }, 20000, signal);
        const typing = () => input(s, 'type', { text, delay_ms: Math.max(0, Math.min(200, Number(args.delay_ms) || 0)) }, 30000 + text.length * 30, signal)
          .catch((e) => { if (e.cut?.typed) e.cut.part = `${e.cut.typed} of the ${text.length} characters were typed.`; throw e; });
        const { look } = await doAndLook(typing, { used: foc?.element || p?.el, maxMs: 1000, at: foc?.element?.width > 0 ? { x: foc.element.x + foc.element.width / 2, y: foc.element.y + foc.element.height / 2 } : null });
        if (look.nothing) look.lines.push('No box may have the keyboard: name the box to type in as target.');
        return result(`Typed ${text.length} character${text.length === 1 ? '' : 's'}${foc?.element?.name ? ` into ${foc.element.type || 'element'} ${q(foc.element.name)}` : ''}${fills ? `, in place of ${q(held, 60)}` : ''}.`, look);
      }
      case 'key': {
        const keys = parseKeys(args.text ?? args.keys);
        if (!keys.length) throw new Error('key needs text: the keys to press, like "enter", "ctrl+s", "alt+tab" or "ctrl+a backspace" (a space between keys pressed one after another).');
        const repeat = Math.max(1, Math.min(50, Number(args.repeat) || 1));
        const pressing = () => input(s, 'key', { keys, repeat }, 20000, signal).catch((e) => { if (e.cut?.pressed) e.cut.part = `${e.cut.pressed} of the ${keys.length * repeat} keys were pressed.`; throw e; });
        const { look } = await doAndLook(pressing);
        return result(`Pressed ${keys.join(', then ')}${repeat > 1 ? ` ${repeat} times` : ''}.`, look);
      }
      case 'wait': {
        const before = await lookBefore(s);
        const want = String(args.text || args.target || '').trim();
        const gone = String(args.op || '').toLowerCase() === 'gone'; // until the words have left the screen
        const secs = Math.max(0.2, Math.min(60, Number(args.seconds) || (want ? 15 : 2)));
        const t0 = Date.now();
        if (want) {
          let hit = null;
          while (Date.now() - t0 < secs * 1000) {
            await gate(s, signal);
            hit = (await findOnScreen(s, want, { max: 5 })).items.find((m) => !m.e || (!m.e.offscreen && !m.e.covered)) || null;
            if (!!hit !== gone) break;
            await sleep(400, signal);
          }
          const look = await lookAfter(before, { minMs: 0, maxMs: 600, nothingMs: 0 });
          const took = ((Date.now() - t0) / 1000).toFixed(1);
          if (gone) return result(hit ? `${q(want)} is still on the screen after ${secs} s: ${hit.line}` : `${q(want)} is gone after ${took} s.`, look);
          return result(hit ? `${q(want)} is on the screen after ${took} s: ${hit.line}` : `${q(want)} did not show up in ${secs} s.`, look);
        }
        await sleep(secs * 1000, signal);
        return result(`Waited ${secs} s.`, await lookAfter(before, { minMs: 0, maxMs: 1500, nothingMs: 0 }));
      }
      case 'find': {
        const want = String(args.text || args.target || '').trim(); // (small models say it either way)
        if (!want) return act(s, 'elements', args, signal); // without words: everything there is
        const r = await findOnScreen(s, want, { type: args.type, window: args.window, ocr: args.ocr !== false, max: 15 });
        if (!r.items.length) return { text: `Found nothing that says ${q(want)} on screen ${s.idx}.${r.note ? ` ${r.note}` : ''} Try other words, a screenshot, or elements.` };
        const at = r.where === 'out of view' ? ', all out of view in the window: clicking one scrolls to it' : r.where === 'other windows' ? ', in other windows' : '';
        return { text: `Found ${r.items.length} match${r.items.length === 1 ? '' : 'es'} for ${q(want)} (${r.how}${at}). ${inPixels(s) ? 'Positions are the middle of each, in screen units; click one by ref or by coordinate' : 'Click one by its ref, the number in brackets'}.\n${r.items.map((m) => m.line).join('\n')}${r.note ? `\n${r.note}` : ''}` };
      }
      case 'elements': {
        const win = args.window != null ? await findWindow(args.window) : null;
        if (s.lists && args.all !== true) {
          const r = await readControls(s, { hwnd: win?.hwnd });
          return { text: `${r.window?.title ? `In ${q(r.window.title)}. ` : ''}${await listText(s, r)}` };
        }
        const r = await call('element_tree', { ...(win ? { hwnd: win.hwnd } : {}), interactive_only: args.all !== true, depth: 60, max: Math.max(20, Math.min(400, Number(args.max) || 150)), skip_pids: selfPids, ...firstList(s) }, 20000);
        const lines = (r.elements || []).filter((e) => !isPage(e)).map((e) => elementLine(s, e)).filter(Boolean);
        return { text: `${r.window?.title ? `Controls in ${q(r.window.title)}` : 'Controls in the front window'} (${lines.length}${r.truncated ? ', more not shown: pass max or window' : r.more ? ', and more out of view: scroll, or find them by their words' : ''}).${inPixels(s) ? ' Positions are the middle of each, in screen units.' : ''} ref works with every action that needs a place.\n${lines.join('\n') || '(none: this app does not describe its controls. Use screenshot and zoom, or find: it reads the words on the screen.)'}${r.warning ? `\n${r.warning}` : ''}` };
      }
      case 'element': {
        const op = String(args.op || 'invoke').toLowerCase();
        const ref = args.ref != null && args.ref !== '' ? refNumber(args.ref) : args.target ? (await byWords(s, String(args.target), { window: args.window })).el.ref : NaN;
        if (!Number.isFinite(ref)) throw new Error('element needs target or ref (from a list or find) and op: invoke, toggle, expand, collapse, select, set_value, focus or scroll_into_view.');
        if (s.words.has(ref)) throw new Error('These are words read from the picture, no control: click them instead.');
        if (op === 'set_value') {
          const info = await call('element', { ref, action: 'focus' }).catch(() => null);
          if (info?.element?.password) throw new Error('That is a password box. Do not fill passwords: use action ask_help to ask the user to type it.');
        }
        const { res, look } = await doAndLook(async () => {
          const r = await call('element', { ref, action: op, value: String(args.text ?? '') }, 15000);
          const el = r.element;
          if (el?.width > 0) quiet(call('overlay_ripple', { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2), kind: 'click' }));
          return r;
        });
        const el = res?.element;
        return result(`Did ${op} on ${el ? `${el.type || 'element'} ${q(el.name)}` : `element ${ref}`}${el?.toggle ? ` (now ${el.toggle})` : ''}${el?.expanded != null ? ` (now ${el.expanded ? 'expanded' : 'collapsed'})` : ''}.`, look);
      }
      case 'windows': {
        const r = await call('windows');
        const list = (r.windows || []).filter((w) => w.title && w.visible);
        const cornered = new Set((await dockDo('docked')) || []);
        const at = (w) => (w.minimized ? ' minimised' : inPixels(s) ? ` at ${rect(physRectToUnits(s, w))}` : s.screens.length > 1 ? ` on screen ${Math.max(0, s.screens.findIndex((sc) => onScreen(w, sc)))}` : '');
        return { text: `Open windows (front first).${inPixels(s) ? ` Boxes are in screen units of screen ${s.idx}; "off this screen" ones are on another screen.` : ''}\n${list.slice(0, 60).map((w) => `- ${q(w.title)} (${w.process})${at(w)}${w.foreground ? ', in front' : ''}${selfPids.includes(w.pid) ? (cornered.has(Number(w.hwnd)) ? ', Comedy Harness itself in a corner (on top for the user, but left out of your screenshots; it moves aside when you click under it)' : ', Comedy Harness itself') : ''}${w.elevated ? ', administrator' : ''} hwnd ${w.hwnd}`).join('\n')}` };
      }
      case 'focus_window': {
        const win = await findWindow(args.window ?? args.text ?? args.target);
        if (selfPids.includes(win.pid)) throw new Error('That is Comedy Harness itself. It stays out of the way while you use the computer.');
        const { res, look } = await doAndLook(async () => {
          if (win.minimized) await call('window', { hwnd: win.hwnd, op: 'restore' });
          return call('window', { hwnd: win.hwnd, op: 'focus' });
        }, { maxMs: 1200 });
        return result(res?.focused === false ? `${q(win.title)} did not come to the front: the system kept the window that is there. Click on it, or minimise the one in front (window, op: minimize).` : `Brought ${q(win.title)} to the front.`, look);
      }
      case 'window': {
        const win = await findWindow(args.window ?? args.text);
        const op = String(args.op || '').toLowerCase();
        if (!['minimize', 'maximize', 'restore', 'close', 'move', 'resize'].includes(op)) throw new Error('window needs op: minimize, maximize, restore, close, move (with coordinate) or resize (with region).');
        if (selfPids.includes(win.pid)) throw new Error('That is Comedy Harness itself: leave it alone.');
        const extra = {};
        if (op === 'move') { const p = point(s, args); if (!p) throw new Error('move needs coordinate: the new top-left corner in screen units.'); Object.assign(extra, p.phys); }
        if (op === 'resize') { const pr = areaOf(s, args); if (!pr) throw new Error('resize needs region: [x, y, width, height].'); Object.assign(extra, pr); }
        const { look } = await doAndLook(() => call('window', { hwnd: win.hwnd, op, ...extra }), { maxMs: 1200 });
        return result(`Did ${op} on ${q(win.title)}.`, look);
      }
      case 'open_app': {
        // An app by its name (the way the Start menu finds it), a file or a web address. An app that is already open
        // comes to the front; op restart closes and opens it again, op new opens another window (lib/apps.js).
        const want = String(args.text || args.target || args.window || args.app || args.app_name || args.application || '').trim();
        if (!want) throw new Error('open_app needs text: the app\'s name as the Start menu shows it ("Discord", "Calculator"), a file path or a web address.');
        const { openApplication } = await import('../desktoptools.js');
        const op = String(args.op || 'focus').toLowerCase();
        const r = await openApplication(want, { helper: call, ifRunning: ['restart', 'new'].includes(op) ? op : 'focus', selfPids, signal });
        const { kept } = await settle(s, signal, r.started ? { minMs: 400, maxMs: 3000 } : { minMs: 250, nothingMs: 250 }); // let the window draw before looking
        const other = await follow(s, await quiet(call('foreground', {}, 3000)));
        const head = `${r.text || `Opened ${want}.`}${other ? `\n${other}` : ''}`;
        return more ? { text: head } : shown(await wholeLook(s, `${head}\nHere is the screen now${unitsLine(s)}.`, { last: kept && !other }));
      }
      case 'screens': {
        s.screens = await screensNow();
        if (args.screen != null && args.screen !== '') useScreen(s, Number(args.screen));
        return { text: `Screens (you work on one at a time; pass screen: N to switch):\n${s.screens.map((sc, i) => { const u = unitScale(sc.width, sc.height); return `- screen ${i}${sc.primary ? ' (main)' : ''}: ${sc.width}×${sc.height} physical px at ${Math.round((sc.scale || 1) * 100)}% scaling${inPixels(s) ? `, ${u.W}×${u.H} screen units` : ''}${i === s.idx ? ' — the one you are using' : ''}`; }).join('\n')}` };
      }
      case 'cursor_position': {
        const c = await call('cursor');
        const u = toUnits(s.screen, s.s, c.x, c.y);
        return { text: inPixels(s) ? `The mouse is at (${u.x}, ${u.y}) in screen units.` : `The mouse is at (${fmt((u.x * 1000) / s.W)}, ${fmt((u.y * 1000) / s.H)}), counted from 0 to 1000 on the whole screen.` };
      }
      case 'ask_help': {
        const msg = String(args.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (s.noBar) throw new Error('This system has no bar to ask the user on. Ask in the chat with ask_user instead: it waits for their answer. Then take a screenshot and go on.');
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
        const said = `The user clicked Done after ${Math.round((Date.now() - t0) / 1000)} s.`;
        return more ? { text: said } : shown(await wholeLook(s, `${said} Here is the screen now${unitsLine(s)}: check it worked before you go on.`));
      }
      default: throw new Error(`Unknown action ${action}.`);
    }
  }

  // One control for the model, with its position when that says something to it. hidden: also one that is out of view.
  function elementLine(s, e, { hidden = false } = {}) {
    if (!(e.width > 0 && e.height > 0) || (e.offscreen && !hidden)) return null;
    keepRef(s, e);
    const win = e.window ? `in the window ${q(e.window)}${e.covered ? ', behind another one' : ''}` : '';
    if (!inPixels(s)) return controlLine(e, { words: win });
    const c = toUnits(s.screen, s.s, e.x + e.width / 2, e.y + e.height / 2);
    const off = c.x < 0 || c.y < 0 || c.x >= s.W || c.y >= s.H;
    const bits = [e.in ? `in ${q(e.in)}` : '', win, ...stateOf(e)].filter(Boolean);
    return `[${e.ref}] ${e.type || 'element'} ${q(e.name || e.help)}${e.offscreen ? ' (out of view)' : e.nowhere ? '' : ` at (${c.x}, ${c.y}) ${Math.round(e.width * s.s)}×${Math.round(e.height * s.s)}${off ? ' (off this screen)' : ''}`}${bits.length ? `, ${bits.join(', ')}` : ''}`;
  }

  async function findWindow(w) {
    if (w == null || w === '') throw new Error('Say which window: window: part of its title, its app name, or its hwnd from windows.');
    const r = await call('windows');
    const list = (r.windows || []).filter((x) => x.title);
    const n = Number(w);
    if (Number.isFinite(n) && n > 0) { const hit = list.find((x) => Number(x.hwnd) === n); if (hit) return hit; }
    const want = String(w).toLowerCase();
    const hit = list.find((x) => x.title.toLowerCase() === want) || list.find((x) => x.title.toLowerCase().includes(want)) || list.find((x) => String(x.process || '').toLowerCase().replace(/\.exe$/, '') === want.replace(/\.exe$/, ''));
    if (!hit) {
      const open = [...new Set(list.filter((x) => x.visible && !selfPids.includes(x.pid)).map((x) => q(x.title)))].slice(0, 8);
      throw new Error(`No open window matches ${q(w)}. ${open.length ? `Open: ${open.join(', ')}.` : 'Use windows to see them.'}`);
    }
    return hit;
  }

  // Text on the screen: UI Automation first (exact, with refs), then text recognition on the screen picture. The helper
  // looks at what is in view in the front window, then at what is out of view there, then in the other windows (where).
  async function findOnScreen(s, want, { type, window, ocr = true, max = 15 } = {}) {
    const win = window != null && window !== '' ? await findWindow(window) : null;
    const r = (await quiet(call('find', { text: want, ...(type ? { type: String(type) } : {}), ...(win ? { hwnd: win.hwnd } : { others: true }), skip_pids: selfPids, max: Math.max(20, max), ...firstList(s) }, 15000))) || {};
    const items = (r.elements || []).filter((e) => !isPage(e)).map((e) => ({ e, ref: Number(e.ref), score: e.score ?? saysWell(e.name || e.value, want), line: elementLine(s, e, { hidden: r.where === 'out of view' }) })).filter((m, i, all) => m.line && !(m.e.type === 'Text' && all.some((o) => o.e.type !== 'Text' && o.e.name === m.e.name && Math.abs(o.e.y + o.e.height / 2 - m.e.y - m.e.height / 2) < 24))).slice(0, max); // (a label beside its own control is one thing)
    const behind = r.where === 'other windows';
    if (!ocr || (items.length && !behind)) return { items, how: 'UI Automation', where: r.where, note: r.warning || '' };
    // Nothing in the front window describes itself so: it may draw its own words. Light words on a dark ground are read
    // better the other way round, and small ones when they are larger.
    const pr = win && !win.minimized ? clampRect(win, s.screen) : box(s.screen);
    let words = matchWords(await readLines(s, pr), want);
    if (!words.length) words = matchWords(await readLines(s, pr, { scale: 2, invert: true }), want);
    const read = words.slice(0, max).map((w) => ({ ref: wordRef(s, w), score: w.score, line: wordLine(s, w) }));
    if (!read.length) return { items, how: 'UI Automation', where: r.where, note: r.warning || '' };
    return { items: [...read, ...items].slice(0, max), how: 'text recognition on the screen picture', note: 'Text recognition can misread small or stylised text: zoom to check before an important click.' };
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
      if (!scr.length) throw new Error('No display found.');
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
    async close() { clearTimeout(idleTimer); clearTimeout(handsOff); handsOff = null; if (sess && !sess.ended) await end(sess); try { helper?.close(); } catch { /* ignore */ } helper = null; },
  };
}
