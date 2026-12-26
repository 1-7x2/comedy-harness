// The app's own tooltips, moved out of public/app.js.

export function createTooltips({ tip }) {
  function tipTarget(node) {
    const t = node instanceof Element ? node.closest('[title], [data-tip]') : null;
    if (!t || !(t instanceof HTMLElement)) return null;
    if (t.hasAttribute('title')) {
      const v = t.getAttribute('title').trim();
      t.removeAttribute('title');
      if (v) {
        t.dataset.tip = v;
        if (!t.hasAttribute('aria-label') && !t.textContent.trim()) t.setAttribute('aria-label', v);
      } else delete t.dataset.tip;
    }
    return t.dataset.tip ? t : null;
  }
  function hideTip() {
    clearTimeout(tip.timer); clearInterval(tip.watch);
    if (tip.el?.classList.contains('show')) { tip.el.classList.remove('show'); tip.hiddenAt = Date.now(); }
    tip.target = null;
  }
  function showTip(t) {
    if (!tip.el) { tip.el = document.createElement('div'); tip.el.className = 'tip'; tip.el.setAttribute('role', 'tooltip'); document.body.append(tip.el); }
    const el = tip.el;
    el.textContent = t.dataset.tip;
    el.style.left = '0px'; el.style.top = '0px';
    el.classList.add('show');
    // Below the control, centred on it; above when there's no room, or inside [data-tip-up] (the Browser tab's head:
    // below it is the live page, which is drawn over everything). Snapped to whole screen pixels.
    const dpr = window.devicePixelRatio || 1, snap = (v) => Math.round(v * dpr) / dpr;
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const x = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6));
    let y = r.bottom + 6;
    if (y + h > innerHeight - 6 || (t.closest('[data-tip-up]') && r.top - h - 6 >= 6)) y = Math.max(6, r.top - h - 6);
    el.style.left = `${snap(x)}px`; el.style.top = `${snap(y)}px`;
    clearInterval(tip.watch);
    tip.watch = setInterval(() => { if (!t.isConnected || t.hasAttribute('title')) hideTip(); }, 250);
  }
  document.addEventListener('mouseover', (e) => {
    const t = tipTarget(e.target);
    if (t === tip.target) return;
    const warm = tip.el?.classList.contains('show') || Date.now() - tip.hiddenAt < 400;
    hideTip();
    if (!t) return;
    tip.target = t;
    tip.timer = setTimeout(() => { if (tip.target === t && t.isConnected) showTip(t); }, warm ? 40 : 550);
  }, true);

  return { hideTip };
}
