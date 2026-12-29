// The computer tool's backend handle for macOS and Linux (roadmap Later 1). It answers the same commands, with the
// same fields, as the Windows helper (lib/computer/helper.cs), on top of a few things each OS's native part does:
//
//   native.screens()                         [{ index, name, primary, x, y, width, height, workArea, scale }]
//   native.grab({ x, y, width, height })     { width, height, rgba } (the region's pixels; finer on a Retina screen)
//   native.cursor()                          { x, y }
//   native.mouse(args) / key(args) / type(args)
//   native.windows(all) / foreground() / window(args)   (optional: Wayland has no window list)
//   native.focusedElement() / elementTree(args) / element(args) / find(args)  (optional: the accessibility tree)
//   native.elementBox(args) / elementAt(args)  (optional: where a control is now, and what is at a point)
//   native.flashes  each picture is seen on the screen (Wayland's portal: some desktops flash or play a sound)
//   native.close()
//
// The pictures (scaling, grid, marks, rulers, the grey copy) are drawn in Node (lib/computer/imaging.js). There is
// no on-screen bar or frame on these systems yet (overlay commands answer and do nothing); "watch" notices the user's
// hand on the mouse by the pointer moving where the AI did not move it. "settle" waits until the screen is still and
// keeps the last look for the picture, and "cancel" stops a text in the middle, both as on Windows (picture.cs).
import { processCapture, crop, grayThumb } from '../imaging.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIFFERENT = 18; // the same as diffThumbs in lib/computer/index.js
const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > DIFFERENT) n++; return n; };
const AT_ONCE = 24; // letters typed before it looks whether the user took over

export function unsupported(what, os) {
  const e = new Error(`${what} is not available on ${os} yet: use a screenshot and click by position.`);
  e.code = 'COMPUTER_UNSUPPORTED_COMMAND';
  return e;
}

export function createGenericHandle(native, { os = 'this system', pollMs = 150, now = () => Date.now() } = {}) {
  const listeners = new Map();
  let alive = true;
  let watchTimer = null;
  let last = null; // the pointer at the last poll
  let selfUntil = 0; // the AI's own mouse and keys: the pointer moving now is not the user's
  let selfAt = null;
  const emit = (event, payload) => {
    for (const fn of [...(listeners.get(event) || [])]) { try { fn(payload); } catch { /* keep going */ } }
    for (const fn of [...(listeners.get('*') || [])]) { try { fn({ event, ...payload }); } catch { /* keep going */ } }
  };
  const mine = (ms = 450) => { selfUntil = now() + ms; };
  let stops = 0; // how often the input was cancelled
  let before = null; // the last look before an action, small and grey
  let kept = null; // the last look after it: { raw, box, at }

  // How the screen looks before an action (args.before), or once it has been still for quiet_ms after one. While
  // nothing has moved yet it waits nothing_ms, since an app may need a moment to answer.
  async function settle(a) {
    const box = { x: Math.round(Number(a.x) || 0), y: Math.round(Number(a.y) || 0), width: Math.max(1, Math.round(Number(a.width) || 1)), height: Math.max(1, Math.round(Number(a.height) || 1)) };
    const tw = Math.max(1, Math.round(Number(a.thumb?.width) || 320));
    const th = Math.max(1, Math.round(Number(a.thumb?.height) || 180));
    const look = async () => { const raw = await native.grab(box); return { raw, box, at: now(), gray: grayThumb(raw, tw, th) }; };
    if (a.before) { before = (await look()).gray; return { thumb: before.toString('base64') }; }
    const { min_ms: min = 60, quiet_ms: quiet = 160, nothing_ms: nothing = 700, max_ms: max = 1500 } = a;
    const t0 = now();
    // (a desktop that shows each picture it gives, native.flashes, is asked for one, after a fixed wait)
    await sleep(native.flashes ? Math.max(min, Math.min(nothing, max)) : min);
    let cur = await look();
    let moved = before?.length === cur.gray.length && changed(before, cur.gray) > 2;
    let since = now(); let settled = false; let looks = 1;
    while (!native.flashes) {
      const at = now();
      if (at - since >= quiet && (moved || at - t0 >= nothing)) { settled = true; break; }
      if (at - t0 >= max) break;
      await sleep(35);
      const next = await look();
      looks++;
      if (changed(cur.gray, next.gray) > 2) { moved = true; since = now(); }
      cur = next;
    }
    kept = cur;
    return { thumb: cur.gray.toString('base64'), settled, moved, looks, ms: now() - t0 };
  }
  // A part of the last look, when it is fresh and shows it (its pixels may be finer than the box, as on a Retina screen).
  function fromLast(box) {
    const k = kept; kept = null;
    if (!k || !(k.box.width > 0 && k.box.height > 0) || now() - k.at > 2000 || box.x < k.box.x || box.y < k.box.y || box.x + box.width > k.box.x + k.box.width || box.y + box.height > k.box.y + k.box.height) return null;
    const fine = k.raw.width / k.box.width;
    const px = (v) => Math.round(v * fine);
    return box.width === k.box.width && box.height === k.box.height ? k.raw : crop(k.raw, px(box.x - k.box.x), px(box.y - k.box.y), px(box.width), px(box.height));
  }

  async function poll() {
    if (!alive || !watchTimer) return;
    try {
      const c = await native.cursor();
      if (last && (c.x !== last.x || c.y !== last.y) && now() > selfUntil && !(selfAt && c.x === selfAt.x && c.y === selfAt.y)) {
        emit('user_input', { kind: 'mouse', button: 'move', x: c.x, y: c.y });
      }
      last = c;
    } catch { /* the next poll tries again */ }
  }

  const need = (fn, what) => { if (typeof native[fn] !== 'function') throw unsupported(what, os); return native[fn].bind(native); };

  async function run(cmd, args) {
    switch (cmd) {
      case 'hello': return { os, backend: native.id || '' };
      case 'ping': return {};
      case 'screens': {
        const screens = await native.screens();
        if (!screens.length) return { screens: [], virtual: { x: 0, y: 0, width: 0, height: 0 } };
        const xs = screens.map((s) => s.x); const ys = screens.map((s) => s.y);
        const x = Math.min(...xs); const y = Math.min(...ys);
        const r = Math.max(...screens.map((s) => s.x + s.width)); const b = Math.max(...screens.map((s) => s.y + s.height));
        return { screens, virtual: { x, y, width: r - x, height: b - y } };
      }
      case 'capture': {
        let box;
        if (args.window != null && args.window !== '') {
          const list = await need('windows', 'Capturing one window')(true);
          const w = list.find((x) => String(x.hwnd) === String(args.window));
          if (!w) throw new Error(`Window not found: ${args.window}`);
          if (w.minimized) throw new Error('Cannot capture a minimized window');
          box = { x: w.x, y: w.y, width: w.width, height: w.height };
        } else if (Number(args.width) > 0 && Number(args.height) > 0) box = { x: Math.round(Number(args.x) || 0), y: Math.round(Number(args.y) || 0), width: Math.round(Number(args.width)), height: Math.round(Number(args.height)) };
        else { const s = (await native.screens())[0]; if (!s) throw new Error('No display found.'); box = { x: s.x, y: s.y, width: s.width, height: s.height }; }
        const raw = (args.last === true && fromLast(box)) || await native.grab(box);
        const cursor = await native.cursor().catch(() => null);
        return processCapture(raw, args, { src: box, cursor });
      }
      case 'settle': return settle(args);
      case 'cancel': stops++; return {};
      case 'cursor': return native.cursor();
      case 'mouse': {
        mine(Math.max(450, (Number(args.duration_ms) || 0) + 450));
        const r = await native.mouse(args);
        const nx = Math.round(Number(args.to_x ?? args.x));
        const ny = Math.round(Number(args.to_y ?? args.y));
        if (Number.isFinite(nx) && Number.isFinite(ny)) { selfAt = { x: nx, y: ny }; last = selfAt; }
        mine();
        return r || {};
      }
      case 'key': {
        const was = stops; const rep = Number(args.repeat); const times = Number.isFinite(rep) ? Math.min(1000, Math.max(1, Math.round(rep))) : 1; const each = Array.isArray(args.keys) ? args.keys.length : 1;
        if (times === 1) { mine(800); await native.key(args); return { pressed: each }; }
        for (let i = 0; i < times; i++) {
          if (stops !== was) return { pressed: i * each, stopped: true };
          mine(800);
          await native.key({ ...args, repeat: 1 });
        }
        return { pressed: times * each };
      }
      case 'type': { // in short parts, so that it stops soon after the user takes over
        const was = stops; const letters = [...String(args.text ?? '')]; let typed = 0;
        for (let i = 0; i < letters.length; i += AT_ONCE) {
          if (stops !== was) return { typed, stopped: true };
          const text = letters.slice(i, i + AT_ONCE).join('');
          mine(Math.max(800, text.length * 40));
          await native.type({ ...args, text });
          typed += text.length;
        }
        return { typed };
      }
      case 'windows': return { windows: await need('windows', 'The window list')(!!args.all) };
      case 'foreground': return need('foreground', 'The front window')();
      case 'window': return (await need('window', 'Moving and focusing windows')(args)) || {};
      case 'focused_element': return need('focusedElement', 'The keyboard focus')();
      case 'element_tree': return need('elementTree', 'The accessibility tree')(args);
      case 'element': return need('element', 'Acting on an element')(args);
      case 'element_at': return need('elementAt', 'The element under a point')(args);
      case 'element_box': return need('elementBox', 'Looking at a control again')(args);
      case 'find': return need('find', 'Finding an element by its text')(args);
      case 'watch':
        if (args.on) { if (!watchTimer) { last = null; watchTimer = setInterval(poll, pollMs); watchTimer.unref?.(); } }
        else { clearInterval(watchTimer); watchTimer = null; }
        return { on: !!watchTimer };
      case 'quit': setImmediate(() => close()); return {};
      default:
        if (cmd.startsWith('overlay_')) return { shown: false }; // no bar or frame on this system yet
        throw new Error(`Unknown command: ${cmd}`);
    }
  }

  function call(cmd, args = {}, timeoutMs = 20000) {
    if (!alive) return Promise.reject(new Error('Computer helper is not running'));
    let t;
    const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`Computer helper command "${cmd}" timed out after ${timeoutMs}ms`)), timeoutMs); t.unref?.(); });
    return Promise.race([run(String(cmd), args || {}), timeout]).finally(() => clearTimeout(t));
  }
  function on(event, fn) {
    let set = listeners.get(event); if (!set) { set = new Set(); listeners.set(event, set); }
    set.add(fn);
    return () => { set.delete(fn); if (set.size === 0) listeners.delete(event); };
  }
  async function close() {
    if (!alive) return;
    alive = false;
    clearInterval(watchTimer); watchTimer = null;
    try { await native.close?.(); } catch { /* gone */ }
  }
  return { call, on, close, pid: native.pid || process.pid, get alive() { return alive; } };
}
