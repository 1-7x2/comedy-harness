// The computer tool's backend handle for macOS and Linux (roadmap Later 1). It answers the same commands, with the
// same fields, as the Windows helper (lib/computer/helper.cs), on top of a few things each OS's native part does:
//
//   native.screens()                         [{ index, name, primary, x, y, width, height, workArea, scale }]
//   native.grab({ x, y, width, height })     { width, height, rgba } (the region's pixels; finer on a Retina screen)
//   native.cursor()                          { x, y }
//   native.mouse(args) / key(args) / type(args)
//   native.windows(all) / foreground() / window(args)   (optional: Wayland has no window list)
//   native.focusedElement() / elementTree(args) / element(args) / find(args)  (optional: the accessibility tree)
//   native.close()
//
// The pictures (scaling, grid, marks, rulers, the grey copy) are drawn in Node (lib/computer/imaging.js). There is
// no on-screen bar or frame on these systems yet (overlay commands answer and do nothing); "watch" notices the user's
// hand on the mouse by the pointer moving where the AI did not move it.
import { processCapture } from '../imaging.js';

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
        else { const s = (await native.screens())[0]; box = { x: s.x, y: s.y, width: s.width, height: s.height }; }
        const raw = await native.grab(box);
        const cursor = await native.cursor().catch(() => null);
        return processCapture(raw, args, { src: box, cursor });
      }
      case 'cursor': return native.cursor();
      case 'mouse': {
        mine(Math.max(450, (Number(args.duration_ms) || 0) + 450));
        const r = await native.mouse(args);
        selfAt = { x: Math.round(Number(args.to_x ?? args.x)), y: Math.round(Number(args.to_y ?? args.y)) };
        if (Number.isFinite(selfAt.x)) last = selfAt;
        mine();
        return r || {};
      }
      case 'key': mine(800); return (await native.key(args)) || {};
      case 'type': mine(Math.max(800, String(args.text || '').length * 40)); return (await native.type(args)) || {};
      case 'windows': return { windows: await need('windows', 'The window list')(!!args.all) };
      case 'foreground': return need('foreground', 'The front window')();
      case 'window': return (await need('window', 'Moving and focusing windows')(args)) || {};
      case 'focused_element': return need('focusedElement', 'The keyboard focus')();
      case 'element_tree': return need('elementTree', 'The accessibility tree')(args);
      case 'element': return need('element', 'Acting on an element')(args);
      case 'element_at': return need('elementAt', 'The element under a point')(args);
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
    return () => set.delete(fn);
  }
  async function close() {
    if (!alive) return;
    alive = false;
    clearInterval(watchTimer); watchTimer = null;
    try { await native.close?.(); } catch { /* gone */ }
  }
  return { call, on, close, pid: native.pid || process.pid, get alive() { return alive; } };
}
