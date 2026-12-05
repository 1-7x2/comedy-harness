// Virtual clock and deterministic PRNG installed before page scripts run in HTML video mode.
// setTimeout/setInterval are intentionally left real so framework/internal timers are unaffected;
// frame-driven HTML scenes should use requestAnimationFrame, Web Animations, CSS, or SVG SMIL.
(() => {
  if (window.__comedyClock) return;

  let seed = 0x12345678;
  Math.random = function seededRandom() {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const realRAF = window.requestAnimationFrame.bind(window);
  let virtualMs = 0;
  const baseEpoch = 1700000000000;
  let nextRafId = 1;
  const rafCallbacks = new Map();

  Object.defineProperty(performance, 'now', {
    value: () => virtualMs,
    configurable: true,
    writable: true,
  });
  Date.now = () => baseEpoch + virtualMs;

  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafCallbacks.delete(id);
  };

  const syncAnimations = (tSec) => {
    for (const anim of document.getAnimations()) {
      try {
        if (anim.playState !== 'paused') anim.pause();
        anim.currentTime = virtualMs;
      } catch {
        // Ignore animations whose timeline cannot be sought.
      }
    }
    for (const svg of document.querySelectorAll('svg')) {
      try {
        if (typeof svg.pauseAnimations === 'function') {
          svg.pauseAnimations();
          svg.setCurrentTime(tSec);
        }
      } catch {
        // Ignore non-animated or detached SVGs.
      }
    }
  };

  // Freeze CSS animations/transitions as soon as they start so load latency does not advance them.
  const freezeNow = () => syncAnimations(virtualMs / 1000);
  document.addEventListener('animationstart', freezeNow, true);
  document.addEventListener('transitionstart', freezeNow, true);
  document.addEventListener('DOMContentLoaded', freezeNow, true);

  async function advanceFrame(tSec) {
    virtualMs = tSec * 1000;
    syncAnimations(tSec);

    const batch = [...rafCallbacks.values()];
    rafCallbacks.clear();
    for (const cb of batch) {
      cb(virtualMs);
    }

    syncAnimations(tSec);
    // Two real animation frames ensure Chromium applies styles and commits a paint.
    await new Promise((res) => realRAF(() => realRAF(res)));
  }

  Object.defineProperty(window, '__comedyClock', {
    value: { advanceFrame, syncAnimations },
    enumerable: false,
  });
})();
