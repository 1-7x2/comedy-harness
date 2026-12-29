// Linux backend for the `computer` tool (roadmap Later 1), with nothing to install.
//   X11 (older desktops, and any session with XDG_SESSION_TYPE=x11): the X protocol itself (lib/computer/x11.js):
//        screenshots, mouse and keys (XTEST), and the window list and window actions (EWMH).
//   Wayland (the default on new Ubuntu and Fedora): the desktop's portals over D-Bus (lib/computer/portal.js): the
//        user approves once in the system dialog; there is no window list on Wayland.
// Chosen by XDG_SESSION_TYPE (and WAYLAND_DISPLAY / DISPLAY). Both get the controls of other apps from AT-SPI
// (lib/computer/atspi.js) where the desktop has it; without it, find reads the screen's text and clicks go by position.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BACKEND_CONTRACT_VERSION, createUnsupportedOsError } from '../contract.js';
import { createGenericHandle } from './generic.js';
import { connectX11 } from '../x11.js';
import { connectBus } from '../dbus.js';
import { openControls } from '../atspi.js';
import { createPortalNative } from '../portal.js';
import { parseChord, x11Keysym, keyName } from '../keys.js';
import { crop } from '../imaging.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUTTON = { left: 1, middle: 2, right: 3 };

export function linuxSession(env = process.env) {
  const type = String(env.XDG_SESSION_TYPE || '').toLowerCase();
  if (type === 'x11' && env.DISPLAY) return 'x11';
  if (type === 'wayland' || (env.WAYLAND_DISPLAY && type !== 'x11')) return 'wayland';
  if (env.DISPLAY) return 'x11';
  return '';
}

// The X11 native part (generic.js asks it for screens, pixels, the pointer, mouse and keys, and windows).
export function createX11Native(x, { procName = (pid) => { try { return fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim(); } catch { return ''; } } } = {}) {
  const fake = (type, detail, px = 0, py = 0) => x.fakeInput(type, detail, px, py);
  const keyDown = async (sym, down) => { const k = await x.keyFor(sym); if (k.shift && down) await fake(2, (await x.keyFor(0xffe1)).code); await fake(down ? 2 : 3, k.code); if (k.shift && !down) await fake(3, (await x.keyFor(0xffe1)).code); };
  const moveTo = (px, py) => fake(6, 0, px, py);
  async function glide(from, to, ms) {
    const steps = Math.max(1, Math.round((Number(ms) || 0) / 12));
    for (let i = 1; i <= steps; i++) { await moveTo(Math.round(from.x + ((to.x - from.x) * i) / steps), Math.round(from.y + ((to.y - from.y) * i) / steps)); if (steps > 1) await sleep(12); }
    await x.sync();
  }
  async function windowInfo(w, active) {
    const utf = await x.getProperty(w, '_NET_WM_NAME', 'UTF8_STRING').catch(() => null);
    const title = utf ? utf.data.toString('utf8') : ((await x.getProperty(w, 'WM_NAME').catch(() => null))?.data.toString('latin1') || '');
    const pid = x.cardinals(await x.getProperty(w, '_NET_WM_PID', 'CARDINAL').catch(() => null))[0] || 0;
    const cls = (await x.getProperty(w, 'WM_CLASS', 'STRING').catch(() => null))?.data.toString('latin1').split('\0').filter(Boolean) || [];
    const state = x.cardinals(await x.getProperty(w, '_NET_WM_STATE', 'ATOM').catch(() => null));
    const [hidden, maxV, maxH] = await Promise.all(['_NET_WM_STATE_HIDDEN', '_NET_WM_STATE_MAXIMIZED_VERT', '_NET_WM_STATE_MAXIMIZED_HORZ'].map((a) => x.atom(a)));
    const g = await x.geometry(w).catch(() => ({ width: 0, height: 0 }));
    const at = await x.translate(w, 0, 0).catch(() => ({ x: 0, y: 0 }));
    return { hwnd: w, title, className: cls[1] || cls[0] || '', process: procName(pid) || cls[0] || '', pid, x: at.x, y: at.y, width: g.width, height: g.height,
      visible: !state.includes(hidden), minimized: state.includes(hidden), maximized: state.includes(maxV) && state.includes(maxH), foreground: w === active, topmost: false, elevated: false };
  }
  async function windowList() {
    let ids = x.cardinals(await x.getProperty(x.root, '_NET_CLIENT_LIST_STACKING', 'WINDOW').catch(() => null));
    if (!ids.length) ids = x.cardinals(await x.getProperty(x.root, '_NET_CLIENT_LIST', 'WINDOW').catch(() => null));
    const active = x.cardinals(await x.getProperty(x.root, '_NET_ACTIVE_WINDOW', 'WINDOW').catch(() => null))[0] || 0;
    const out = [];
    for (const w of ids.reverse()) out.push({ ...(await windowInfo(w, active)), z: out.length }); // front first
    return out;
  }
  return {
    id: 'x11',
    async screens() {
      const xs = await x.xineramaScreens().catch(() => []);
      const list = xs.length ? xs : [{ x: 0, y: 0, width: x.screen.width, height: x.screen.height }];
      const wa = x.cardinals(await x.getProperty(x.root, '_NET_WORKAREA', 'CARDINAL').catch(() => null)).slice(0, 4);
      return list.map((s, i) => ({ index: i, name: `Screen ${i + 1}`, primary: i === 0, ...s, workArea: wa.length === 4 && list.length === 1 ? { x: wa[0], y: wa[1], width: wa[2], height: wa[3] } : { ...s }, scale: 1 }));
    },
    // GetImage only reads inside the root window: a box partly outside is read where it overlaps and the rest is black.
    async grab(box) {
      const W = x.screen.width; const H = x.screen.height;
      const x0 = Math.max(0, box.x); const y0 = Math.max(0, box.y); const x1 = Math.min(W, box.x + box.width); const y1 = Math.min(H, box.y + box.height);
      if (x1 <= x0 || y1 <= y0) throw new Error('That part of the screen is outside the display.');
      const part = await x.getImage(x0, y0, x1 - x0, y1 - y0);
      if (x0 === box.x && y0 === box.y && part.width === box.width && part.height === box.height) return part;
      const out = { width: box.width, height: box.height, rgba: Buffer.alloc(box.width * box.height * 4) };
      for (let yy = 0; yy < part.height; yy++) part.rgba.copy(out.rgba, ((yy + y0 - box.y) * box.width + (x0 - box.x)) * 4, yy * part.width * 4, (yy + 1) * part.width * 4);
      return out;
    },
    cursor: () => x.queryPointer(),
    async mouse(a) {
      const action = String(a.action || '').toLowerCase();
      const b = Object.hasOwn(BUTTON, a.button) ? BUTTON[a.button] : 1;
      const here = await x.queryPointer();
      const at = { x: a.x != null ? Math.round(Number(a.x)) : here.x, y: a.y != null ? Math.round(Number(a.y)) : here.y };
      const mods = (Array.isArray(a.modifiers) ? a.modifiers : String(a.modifiers || '').split(/[+, ]+/)).map(keyName).filter(Boolean);
      if (action === 'move') { await glide(here, at, a.duration_ms); return {}; }
      if (action === 'scroll') {
        await moveTo(at.x, at.y);
        const n = Math.round(Number(a.amount) || 0); // + is down (or right), as on Windows
        const btn = a.horizontal ? (n > 0 ? 7 : 6) : (n > 0 ? 5 : 4);
        for (let i = 0; i < Math.abs(n); i++) { await fake(4, btn); await fake(5, btn); }
        await x.sync(); return {};
      }
      if (action === 'drag') {
        const to = { x: Math.round(Number(a.to_x ?? at.x)), y: Math.round(Number(a.to_y ?? at.y)) };
        await moveTo(at.x, at.y); await fake(4, b); await glide(at, to, a.duration_ms ?? 300); await fake(5, b); await x.sync();
        return {};
      }
      if (action === 'down' || action === 'up') { await moveTo(at.x, at.y); await fake(action === 'down' ? 4 : 5, b); await x.sync(); return {}; }
      const clicks = action === 'double_click' ? 2 : action === 'triple_click' ? 3 : action === 'click' ? 1 : 0;
      if (!clicks) throw new Error(`Unknown mouse action ${a.action}`);
      await moveTo(at.x, at.y);
      for (const m of mods) await keyDown(x11Keysym(m), true);
      for (let c = 0; c < clicks; c++) { await fake(4, b); await fake(5, b); }
      for (const m of [...mods].reverse()) await keyDown(x11Keysym(m), false);
      await x.sync();
      return {};
    },
    async key(a) {
      const chords = (Array.isArray(a.keys) ? a.keys : [a.keys]).map((k) => String(k ?? '')).filter(Boolean);
      if (!chords.length) throw new Error('keys cannot be empty');
      const rep = Number(a.repeat); const repeat = Number.isFinite(rep) ? Math.min(1000, Math.max(1, Math.round(rep))) : 1; const hold = Math.max(0, Number(a.hold_ms) || 0);
      for (let r = 0; r < repeat; r++) for (const chord of chords) {
        const { mods, key } = parseChord(chord);
        for (const m of mods) await keyDown(x11Keysym(m), true);
        const sym = x11Keysym(key);
        await keyDown(sym, true); if (hold) { await x.sync(); await sleep(hold); } await keyDown(sym, false);
        for (const m of [...mods].reverse()) await keyDown(x11Keysym(m), false);
      }
      await x.sync();
      return {};
    },
    async type(a) {
      const gap = Math.max(0, Number(a.delay_ms) || 0);
      for (const ch of String(a.text ?? '')) { const sym = ch === '\n' ? x11Keysym('enter') : ch === '\t' ? x11Keysym('tab') : x11Keysym(ch); await keyDown(sym, true); await keyDown(sym, false); if (gap) { await x.sync(); await sleep(gap); } }
      await x.sync();
      return {};
    },
    windows: () => windowList(),
    async foreground() {
      const active = x.cardinals(await x.getProperty(x.root, '_NET_ACTIVE_WINDOW', 'WINDOW').catch(() => null))[0] || 0;
      if (!active) return { hwnd: 0, title: '', className: '', process: '', pid: 0, x: 0, y: 0, width: 0, height: 0, visible: false, minimized: false, maximized: false, foreground: false, topmost: false, elevated: false, z: -1 };
      return { ...(await windowInfo(active, active)), z: 0 };
    },
    async window(a) {
      const w = Number(a.hwnd);
      const op = String(a.op || '').toLowerCase();
      if (op === 'focus' || op === 'restore') return x.sendClientMessage(w, '_NET_ACTIVE_WINDOW', [2, 0, 0]);
      if (op === 'minimize') return x.sendClientMessage(w, 'WM_CHANGE_STATE', [3]); // IconicState
      if (op === 'maximize') return x.sendClientMessage(w, '_NET_WM_STATE', [1, await x.atom('_NET_WM_STATE_MAXIMIZED_VERT'), await x.atom('_NET_WM_STATE_MAXIMIZED_HORZ'), 2]);
      if (op === 'close') return x.sendClientMessage(w, '_NET_CLOSE_WINDOW', [0, 2]);
      if (['move', 'resize', 'bounds', 'set_bounds'].includes(op)) {
        const has = { x: a.x != null && op !== 'resize', y: a.y != null && op !== 'resize', w: a.width != null && op !== 'move', h: a.height != null && op !== 'move' };
        const flags = (has.x ? 1 << 8 : 0) | (has.y ? 1 << 9 : 0) | (has.w ? 1 << 10 : 0) | (has.h ? 1 << 11 : 0) | (2 << 12);
        return x.sendClientMessage(w, '_NET_MOVERESIZE_WINDOW', [flags, Number(a.x) || 0, Number(a.y) || 0, Number(a.width) || 0, Number(a.height) || 0]);
      }
      throw new Error(`Unknown window op ${a.op}`);
    },
    close: () => x.close(),
  };
}

// The native part with the controls of other apps, when this desktop describes them. On Wayland they also say which window
// is in front, which nothing else does there.
const NO_WINDOW = { hwnd: 0, title: '', className: '', process: '', pid: 0, x: 0, y: 0, width: 0, height: 0, visible: false, minimized: false, maximized: false, foreground: false, topmost: false, elevated: false, z: -1 };
export async function withControls(native, { env = process.env, placed = true, open = openControls } = {}) {
  const c = await open({ address: env.DBUS_SESSION_BUS_ADDRESS, placed }).catch(() => null);
  if (!c) return native;
  const { close, frontWindow, ...controls } = c;
  return { ...native, ...controls, ...(native.foreground ? {} : { foreground: async () => (await frontWindow().catch(() => null)) || NO_WINDOW }), close: async () => { await close().catch(() => {}); return native.close(); } };
}

export const linuxBackend = Object.freeze({
  id: 'linux-x11-portal',
  platform: 'linux',
  name: 'Linux (X11 / Wayland portal)',
  contractVersion: BACKEND_CONTRACT_VERSION,
  plannedApis: Object.freeze(['X11 + XTEST + EWMH', 'xdg-desktop-portal (Screenshot, RemoteDesktop, ScreenCast)', 'AT-SPI2']),
  // (on Wayland there is no window list and no reading where the pointer is: those commands say so)
  capabilities: Object.freeze({ capture: true, input: true, windows: true, accessibility: true, ocr: true, overlay: false, inputWatch: true }),
  isSupported({ platform = process.platform, env = process.env } = {}) {
    if (platform !== 'linux') return { supported: false, reason: 'The Linux backend only runs on Linux.' };
    const s = linuxSession(env);
    if (!s) return { supported: false, reason: 'No desktop session found (neither DISPLAY nor WAYLAND_DISPLAY is set).' };
    return { supported: true, session: s };
  },
  async start({ platform = process.platform, env = process.env, dataDir = process.env.COMEDY_DATA || path.join(os.homedir(), '.comedy-harness') } = {}) {
    if (platform !== 'linux') throw createUnsupportedOsError(platform, platform, 'The Linux backend requires Linux.');
    const session = linuxSession(env);
    if (session === 'x11') {
      const x = await connectX11({ display: env.DISPLAY });
      try {
        if (!(await x.queryExtension('XTEST'))) throw new Error('This X server has no XTEST extension, so Comedy Harness cannot move the mouse or press keys on it.');
        return createGenericHandle(await withControls(createX11Native(x), { env }), { os: 'Linux (X11)' });
      } catch (e) { x.close(); throw e; }
    }
    if (session === 'wayland') {
      const bus = await connectBus({ address: env.DBUS_SESSION_BUS_ADDRESS });
      const native = createPortalNative(bus, { stateFile: path.join(dataDir, 'computer-portal.json') });
      try {
        await native.screens(); // starts the remote-desktop session now: the system dialog asks the user once
        return createGenericHandle(await withControls(native, { env, placed: false }), { os: 'Linux (Wayland)' });
      } catch (e) { await native.close().catch(() => {}); throw e; }
    }
    throw createUnsupportedOsError('linux', 'Linux', 'No desktop session found (neither DISPLAY nor WAYLAND_DISPLAY is set).');
  },
});

// screen_capture without the desktop app (lib/computer/look.js): only what a picture needs. X11: the X protocol
// (no XTEST, which only the mouse and keys need). Wayland: the Screenshot portal alone, with no remote-desktop session,
// so nothing asks to control the pointer; the desktop may ask the user the first time. connectX, connectDbus and
// portalFor are the connections (the tests pass pretend ones).
export async function startLinuxLook({ env = process.env, connectX = connectX11, connectDbus = connectBus, portalFor = (bus) => createPortalNative(bus) } = {}) {
  const session = linuxSession(env);
  if (session === 'x11') return createX11Native(await connectX({ display: env.DISPLAY }));
  if (session === 'wayland') return createWaylandLook(portalFor(await connectDbus({ address: env.DBUS_SESSION_BUS_ADDRESS })));
  throw createUnsupportedOsError('linux', 'Linux', 'No desktop session found (neither DISPLAY nor WAYLAND_DISPLAY is set).');
}
// Wayland gives one picture of the whole desktop (every screen) and does not say where each screen is without a
// screen-cast session, so the picture is one "screen". It is taken once and both questions are answered from it.
export function createWaylandLook(portal) {
  let img = null;
  const desktop = async () => (img ||= await portal.desktop());
  return {
    id: 'wayland-screenshot',
    async screens() {
      const i = await desktop();
      return [{ index: 0, name: 'Screen 1', primary: true, x: 0, y: 0, width: i.width, height: i.height, workArea: { x: 0, y: 0, width: i.width, height: i.height }, scale: 1 }];
    },
    async grab(box) {
      const i = await desktop();
      return box.x === 0 && box.y === 0 && box.width === i.width && box.height === i.height ? i : crop(i, box.x, box.y, box.width, box.height);
    },
    async cursor() { throw new Error('Wayland does not say where the pointer is.'); },
    close: () => portal.close(),
  };
}

export default linuxBackend;
