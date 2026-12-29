// The corner window while the AI uses the computer (lib/computer/index.js calls it through server.js, as `dock`).
// The Comedy Harness window the user was in becomes a small window in the bottom-right corner of the screen the AI
// works on: at its smallest size, on top of everything, and left out of every screenshot (Windows display affinity),
// so the user keeps an eye on the chat and answers approvals there while the AI sees and clicks what is behind it.
// A click the AI is about to make under it moves it to another corner first. back() puts it back as it was (maximised
// too). Every position from lib/computer is in physical pixels; Electron's own are in DIPs, so they are converted here.
// Electron is passed in (screen, hwndOf, canDock), so scripts/checks can drive this with a pretend one.

const MARGIN = 12; // DIPs between the window and the screen's edge (the taskbar is outside the work area already)
const AVOID_PAD = 16; // DIPs around the window that also count as "under it"

// Where a w×h window goes in a work area: the first corner (bottom right, bottom left, top right, top left) that none
// of the points fall in (with the pad around it). Null when every corner has one.
export function cornerFor(work, w, h, points = [], { margin = MARGIN, pad = AVOID_PAD } = {}) {
  const right = work.x + work.width - w - margin;
  const left = work.x + margin;
  const bottom = work.y + work.height - h - margin;
  const top = work.y + margin;
  for (const c of [{ x: right, y: bottom }, { x: left, y: bottom }, { x: right, y: top }, { x: left, y: top }]) {
    const r = { x: c.x, y: c.y, width: w, height: h };
    if (!points.some((p) => inside(r, p, pad))) return r;
  }
  return null;
}
export const inside = (r, p, pad = 0) => p.x >= r.x - pad && p.x < r.x + r.width + pad && p.y >= r.y - pad && p.y < r.y + r.height + pad;

export function createDock({ screen, windows, hwndOf, canDock = () => true, setTimeout: later = setTimeout }) {
  const held = new Map(); // window → how it was before (bounds, maximised, full screen, on top)
  const prune = () => { for (const x of [...held.keys()]) if (x.isDestroyed()) held.delete(x); };
  const find = (hwnd) => windows().find((w) => !w.isDestroyed() && canDock(w) && hwndOf(w) === Number(hwnd)) || null;
  const workOf = (physRect) => screen.getDisplayMatching(screen.screenToDipRect(null, physRect)).workArea;
  const size = (w) => { const [mw, mh] = w.getMinimumSize(); return { width: Math.max(320, mw || 420), height: Math.max(400, mh || 520) }; };
  const leaveFullScreen = (w) => new Promise((res) => {
    if (w.isDestroyed() || !w.isFullScreen()) { res(); return; }
    let settled = false;
    const done = () => { if (settled) return; settled = true; clearTimeout(t); w.off('leave-full-screen', done); w.off('closed', done); res(); };
    const t = later(done, 1200);
    w.once('leave-full-screen', done);
    w.once('closed', done);
    w.setFullScreen(false);
  });
  // Still small, the way it was docked (the user may have moved it or made it a little bigger)? A window the user
  // maximised, or made to cover much of the screen, is docked again.
  const stillDocked = (w, work) => {
    if (w.isMaximized() || w.isFullScreen()) return false;
    const b = w.getBounds();
    return b.width * b.height <= work.width * work.height * 0.4;
  };
  function place(w, work) {
    const s = size(w);
    const r = cornerFor(work, s.width, s.height) || { x: work.x, y: work.y };
    w.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: s.width, height: s.height });
  }

  return {
    // hwnd: a Comedy Harness window the helper listed; screen: the AI's screen (physical px). 'docked' when it became
    // the corner window now, 'kept' when it already is, null when this window is not one to dock (the caller minimises it).
    async away(hwnd, physScreen) {
      prune();
      const w = find(hwnd);
      if (!w) return null;
      if (!held.has(w) && held.size) return null; // one corner window at a time; any other window is minimised
      const work = workOf(physScreen);
      if (held.has(w)) {
        if (w.isMinimized() || stillDocked(w, work)) return 'kept';
      } else {
        held.set(w, { bounds: w.getNormalBounds(), maximized: w.isMaximized(), fullScreen: w.isFullScreen(), onTop: w.isAlwaysOnTop() });
      }
      await leaveFullScreen(w);
      if (w.isDestroyed()) { held.delete(w); return null; }
      if (w.isMaximized()) w.unmaximize();
      place(w, work);
      w.setAlwaysOnTop(true, 'floating');
      w.setContentProtection(true); // out of every screenshot from the next screen refresh on
      return 'docked';
    },
    // The AI is about to press, scroll or let go at these points (physical px): a corner window over any of them moves
    // to another corner of its screen first. True when it moved.
    async avoid(physPoints = []) {
      prune();
      const pts = physPoints.filter(Boolean).map((p) => screen.screenToDipPoint({ x: p.x, y: p.y }));
      let moved = false;
      for (const w of held.keys()) {
        if (w.isDestroyed() || !w.isVisible() || w.isMinimized()) continue;
        const b = w.getBounds();
        if (!pts.some((p) => inside(b, p, AVOID_PAD))) continue;
        const work = screen.getDisplayMatching(b).workArea;
        const r = cornerFor(work, b.width, b.height, pts);
        if (r) w.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: b.width, height: b.height });
        else w.minimize(); // a point in every corner (a drag across the screen): out of the way for now
        moved = true;
      }
      return moved;
    },
    // Back as it was: size, place, maximised or full screen, not on top, in screenshots again.
    async back(hwnd) {
      prune();
      const w = [...held.keys()].find((x) => !x.isDestroyed() && hwndOf(x) === Number(hwnd));
      if (!w) return false;
      const was = held.get(w);
      held.delete(w);
      w.setContentProtection(false);
      w.setAlwaysOnTop(was.onTop);
      if (w.isMinimized()) w.restore();
      if (w.isFullScreen() && !was.fullScreen) {
        await leaveFullScreen(w);
        if (w.isDestroyed()) return false;
      }
      if (w.isMaximized() && !was.maximized) w.unmaximize();
      w.setBounds(was.bounds);
      if (was.maximized) w.maximize();
      if (was.fullScreen) w.setFullScreen(true);
      return true;
    },
    // Something needs the user's OK: the corner window stays where it is, in view (shown again, without taking the
    // keyboard, if the user minimised it).
    show(hwnd) {
      prune();
      const w = [...held.keys()].find((x) => !x.isDestroyed() && hwndOf(x) === Number(hwnd));
      if (!w) return false;
      if (w.isMinimized() || !w.isVisible()) w.showInactive();
      w.setAlwaysOnTop(true, 'floating');
      return true;
    },
    // The user's own click, wheel or key went to Comedy Harness (the corner window, or the window that has the
    // keyboard): reading the chat or answering an approval there is not taking the computer back from the AI.
    owns(e = {}) {
      prune();
      const all = windows().filter((w) => !w.isDestroyed() && w.isVisible() && !w.isMinimized());
      if (e.kind === 'key') return all.some((w) => w.isFocused());
      const p = screen.screenToDipPoint({ x: Number(e.x) || 0, y: Number(e.y) || 0 });
      return all.some((w) => (held.has(w) || w.isFocused()) && inside(w.getBounds(), p));
    },
    docked: () => { prune(); return [...held.keys()].map((w) => hwndOf(w)); },
  };
}
