// macOS backend for the `computer` tool (roadmap Later 1): CoreGraphics and Accessibility, with nothing to install.
// The helper is a JXA script run by the system's own osascript (lib/computer/mac-helper.jxa); screenshots come from
// the system's own screencapture. The answers have the Windows helper's fields (lib/computer/backends/generic.js).
//
// Comedy Harness has to be allowed twice, once: System Settings → Privacy & Security → Accessibility (mouse, keys and
// the controls of other apps) and Screen Recording (screenshots and window titles). Until both are on, start() asks
// macOS to show its prompt, opens the right page of System Settings and says what to switch on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BACKEND_CONTRACT_VERSION, createUnsupportedOsError } from '../contract.js';
import { startHelper } from '../client.js';
import { createGenericHandle } from './generic.js';
import { decodePng } from '../imaging.js';
import { parseChord, MAC_KEYCODES, macFlags, keyName } from '../keys.js';

const HELPER = fileURLToPath(new URL('../mac-helper.jxa', import.meta.url));
const OSASCRIPT = '/usr/bin/osascript';
const SCREENCAPTURE = '/usr/sbin/screencapture';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PANES = { accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility', screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture' };

export function permissionMessage(p) {
  const missing = [!p.accessibility && 'Accessibility', !p.screen && 'Screen Recording'].filter(Boolean);
  if (!missing.length) return '';
  return `Comedy Harness needs macOS's permission to use this Mac: open System Settings → Privacy & Security → ${missing.join(' and ')}, switch Comedy Harness on${missing.length > 1 ? ' in both' : ''}, then try again (System Settings is open at that page now).`;
}

// The native part (generic.js asks it for screens, pixels, the pointer, mouse and keys, windows and controls).
export function createMacNative(h, { run = execFileP, tmpDir = os.tmpdir() } = {}) {
  let winCache = { at: 0, list: [] };
  const windowsNow = async (all = false) => {
    const r = await h.call('windows', { all });
    const fr = await h.call('frontmost').catch(() => null);
    const list = (r.windows || []).map((w, i) => ({ ...w, maximized: false, topmost: false, elevated: false, foreground: !!fr && w.pid === fr.pid && i === (r.windows || []).findIndex((x) => x.pid === fr.pid) }));
    winCache = { at: Date.now(), list };
    return list;
  };
  const winByHwnd = async (hwnd) => {
    const list = Date.now() - winCache.at < 1500 ? winCache.list : await windowsNow(true);
    const w = list.find((x) => String(x.hwnd) === String(hwnd)) || (await windowsNow(true)).find((x) => String(x.hwnd) === String(hwnd));
    if (!w) throw new Error(`Window not found: ${hwnd}`);
    return w;
  };
  const ev = (a) => h.call('mouse_event', a);
  const flagsOf = (mods) => macFlags(Array.isArray(mods) ? mods : String(mods || '').split(/[+, ]+/).filter(Boolean));
  async function glide(kind, from, to, ms, extra = {}) {
    const steps = Math.max(1, Math.round((Number(ms) || 0) / 12));
    for (let i = 1; i <= steps; i++) {
      await ev({ kind, x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps), ...extra });
      if (steps > 1) await sleep(12);
    }
  }
  async function pressMods(mods, down) {
    let flags = 0;
    const list = down ? mods : [...mods].reverse();
    for (const m of list) {
      if (down) flags |= macFlags([m]);
      await h.call('key_event', { keycode: MAC_KEYCODES[m], down, flags: down ? flags : 0 });
    }
  }
  return {
    id: 'darwin',
    pid: h.pid,
    async screens() { return (await h.call('screens')).screens || []; },
    // screencapture takes the region in points; on a Retina screen the picture has more pixels (imaging.js resizes).
    async grab(box) {
      const file = path.join(tmpDir, `comedy-cap-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`);
      try {
        await run(SCREENCAPTURE, ['-x', '-t', 'png', '-R', `${box.x},${box.y},${box.width},${box.height}`, file]);
        return decodePng(fs.readFileSync(file));
      } finally { fs.rm(file, { force: true }, () => {}); }
    },
    cursor: () => h.call('cursor'),
    async mouse(a) {
      const action = String(a.action || '').toLowerCase();
      const button = ['right', 'middle'].includes(a.button) ? a.button : 'left';
      const here = await h.call('cursor');
      const at = { x: a.x != null ? Math.round(Number(a.x)) : here.x, y: a.y != null ? Math.round(Number(a.y)) : here.y };
      const mods = (Array.isArray(a.modifiers) ? a.modifiers : String(a.modifiers || '').split(/[+, ]+/)).map(keyName).filter((m) => Object.hasOwn(MAC_KEYCODES, m));
      const flags = flagsOf(mods);
      if (action === 'move') { await glide('move', here, at, a.duration_ms); return {}; }
      if (action === 'scroll') {
        await ev({ kind: 'move', x: at.x, y: at.y });
        const n = Math.round(Number(a.amount) || 0); // + is down (or right), as on Windows
        await h.call('scroll', a.horizontal ? { dx: -n, dy: 0 } : { dx: 0, dy: -n });
        return {};
      }
      if (action === 'drag') {
        const to = { x: Math.round(Number(a.to_x ?? at.x)), y: Math.round(Number(a.to_y ?? at.y)) };
        await ev({ kind: 'move', ...at });
        await ev({ kind: 'down', button, ...at, clicks: 1 });
        await glide('drag', at, to, a.duration_ms ?? 300, { button });
        await ev({ kind: 'up', button, ...to, clicks: 1 });
        return {};
      }
      if (action === 'down' || action === 'up') { await ev({ kind: action, button, ...at, clicks: 1, flags }); return {}; }
      const clicks = action === 'double_click' ? 2 : action === 'triple_click' ? 3 : 1;
      if (action !== 'click' && clicks === 1) throw new Error(`Unknown mouse action ${a.action}`);
      await ev({ kind: 'move', ...at });
      if (mods.length) await pressMods(mods, true);
      for (let c = 1; c <= clicks; c++) { await ev({ kind: 'down', button, ...at, clicks: c, flags }); await ev({ kind: 'up', button, ...at, clicks: c, flags }); }
      if (mods.length) await pressMods(mods, false);
      return {};
    },
    async key(a) {
      const chords = (Array.isArray(a.keys) ? a.keys : [a.keys]).map((k) => String(k ?? '')).filter(Boolean);
      if (!chords.length) throw new Error('keys cannot be empty');
      const rep = Number(a.repeat); const repeat = Number.isFinite(rep) ? Math.min(1000, Math.max(1, Math.round(rep))) : 1; const hold = Math.max(0, Number(a.hold_ms) || 0);
      for (let r = 0; r < repeat; r++) {
        for (const chord of chords) {
          const { mods, key } = parseChord(chord);
          const code = Object.hasOwn(MAC_KEYCODES, key) ? MAC_KEYCODES[key] : null;
          if (code == null) { if ([...key].length === 1 && !mods.length) { await h.call('type', { text: key }); continue; } throw new Error(`Unknown key "${key}" in "${chord}"`); }
          const flags = macFlags(mods);
          await pressMods(mods, true);
          await h.call('key_event', { keycode: code, down: true, flags });
          if (hold) await sleep(hold);
          await h.call('key_event', { keycode: code, down: false, flags });
          await pressMods(mods, false);
        }
      }
      return {};
    },
    type: (a) => h.call('type', { text: String(a.text ?? ''), delay_ms: Number(a.delay_ms) || 0 }),
    windows: (all) => windowsNow(all),
    async foreground() {
      const list = await windowsNow(false);
      const w = list.find((x) => x.foreground);
      return w ? { ...w, className: '' } : { hwnd: 0, title: '', className: '', process: '', pid: 0, x: 0, y: 0, width: 0, height: 0, visible: false, minimized: false, maximized: false, foreground: false, topmost: false, elevated: false, z: -1 };
    },
    async window(a) {
      const w = await winByHwnd(a.hwnd);
      const op = String(a.op || '').toLowerCase();
      if (op === 'maximize') {
        const scr = (await h.call('screens')).screens || [];
        const cx = w.x + w.width / 2; const cy = w.y + w.height / 2;
        const sc = scr.find((s) => cx >= s.x && cx < s.x + s.width && cy >= s.y && cy < s.y + s.height) || scr[0];
        if (!sc?.workArea) throw new Error('No display found.');
        return h.call('window_op', { pid: w.pid, title: w.title, op: 'bounds', ...sc.workArea });
      }
      if (op === 'move') return h.call('window_op', { pid: w.pid, title: w.title, op: 'move', x: a.x, y: a.y });
      if (op === 'resize') return h.call('window_op', { pid: w.pid, title: w.title, op: 'resize', width: a.width, height: a.height });
      if (op === 'bounds' || op === 'set_bounds') return h.call('window_op', { pid: w.pid, title: w.title, op: 'bounds', x: a.x, y: a.y, width: a.width, height: a.height });
      return h.call('window_op', { pid: w.pid, title: w.title, op });
    },
    focusedElement: () => h.call('focused', {}, 8000),
    async elementTree(a) { const w = a.hwnd ? await winByHwnd(a.hwnd) : null; return h.call('tree', { ...(w ? { pid: w.pid, title: w.title } : {}), depth: a.depth, max: a.max, interactive_only: a.interactive_only, texts: a.texts, fresh: a.fresh }, 20000); },
    element: (a) => h.call('element', { ref: a.ref, action: a.action, value: a.value }, 15000),
    elementBox: (a) => h.call('box', { ref: a.ref, reveal: a.reveal }, 8000),
    async find(a) { const w = a.hwnd ? await winByHwnd(a.hwnd) : null; return h.call('find', { text: a.text, type: a.type, fresh: a.fresh, ...(w ? { pid: w.pid, title: w.title } : {}) }, 15000); },
    close: () => h.close(),
  };
}

function execFileP(cmd, args) {
  return new Promise((resolve, reject) => execFile(cmd, args, { windowsHide: true, timeout: 20000 }, (e, stdout, stderr) => (e ? reject(new Error(String(stderr || e.message).trim())) : resolve(stdout))));
}

export const darwinBackend = Object.freeze({
  id: 'darwin-cg',
  platform: 'darwin',
  name: 'macOS (CoreGraphics / Accessibility)',
  contractVersion: BACKEND_CONTRACT_VERSION,
  plannedApis: Object.freeze(['CoreGraphics', 'CGEvent', 'CGWindowList', 'System Events (Accessibility)', 'screencapture']),
  capabilities: Object.freeze({ capture: true, input: true, windows: true, accessibility: true, ocr: true, overlay: false, inputWatch: true }),
  isSupported({ platform = process.platform } = {}) {
    if (platform !== 'darwin') return { supported: false, reason: 'The macOS backend only runs on a Mac.' };
    if (!fs.existsSync(OSASCRIPT) || !fs.existsSync(SCREENCAPTURE)) return { supported: false, reason: 'This Mac has no osascript or screencapture.' };
    return { supported: true };
  },
  async start({ platform = process.platform, spawnImpl = spawn, openPane = (url) => execFile('/usr/bin/open', [url], () => {}) } = {}) {
    if (platform !== 'darwin') throw createUnsupportedOsError(platform, platform, 'The macOS backend requires macOS.');
    const sup = darwinBackend.isSupported({ platform });
    if (!sup.supported) throw createUnsupportedOsError('darwin', 'macOS', sup.reason);
    const h = await startHelper({ exe: OSASCRIPT, args: ['-l', 'JavaScript', HELPER], spawnImpl });
    try {
      let p = await h.call('perms', {}, 10000);
      if (!p.accessibility || !p.screen) {
        p = await h.call('request_perms', {}, 15000).catch(() => p);
        if (!p.accessibility || !p.screen) {
          openPane(PANES[!p.accessibility ? 'accessibility' : 'screen']);
          const e = new Error(permissionMessage(p));
          e.code = 'COMPUTER_PERMISSION';
          throw e;
        }
      }
    } catch (e) {
      try { await h.close(); } catch { /* gone */ }
      throw e;
    }
    return createGenericHandle(createMacNative(h), { os: 'macOS' });
  },
});

// screen_capture without the desktop app (lib/computer/look.js): a picture needs Screen Recording only, so
// Accessibility (the mouse and keys) is not asked for. Returns the native part (screens, grab, cursor); start and run
// are the helper's start and the command runner (the tests pass pretend ones).
export async function startMacLook({ start = startHelper, spawnImpl = spawn, run = execFileP, openPane = (url) => execFile('/usr/bin/open', [url], () => {}) } = {}) {
  const h = await start({ exe: OSASCRIPT, args: ['-l', 'JavaScript', HELPER], spawnImpl });
  try {
    let p = await h.call('perms', {}, 10000);
    if (!p.screen) p = await h.call('request_screen', {}, 15000).catch(() => p);
    if (!p.screen) {
      openPane(PANES.screen);
      const e = new Error(permissionMessage({ accessibility: true, screen: false }));
      e.code = 'COMPUTER_PERMISSION';
      throw e;
    }
  } catch (e) {
    try { await h.close(); } catch { /* gone */ }
    throw e;
  }
  return createMacNative(h, { run });
}

export default darwinBackend;
