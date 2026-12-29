// Sliders: the colored part of the track, and the one for the context length with its fixed stops. Moved out of
// public/app.js.

export function createSliders({ $ }) {
  // Range sliders: color the part of the track left of the thumb. --p is how far along the thumb is (0 to 1); the CSS
  // turns it into the thumb's centre, so the color ends exactly under the thumb.
  function paintRange(r) {
    const min = Number(r.min || 0), max = Number(r.max || 100), p = max > min ? (Number(r.value) - min) / (max - min) : 0;
    r.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
  }
  document.addEventListener('input', (e) => { if (e.target.matches?.('input[type=range]')) paintRange(e.target); });

  // Settings → Context Length snaps to Ollama's stops (its own settings page offers the same fixed list, 4k to 256k).
  // A saved value between stops (the old slider moved in 2k steps) shows on the nearest stop and is only replaced
  // when the slider is moved.
  const CTX_STOPS = [4096, 8192, 16384, 32768, 65536, 131072, 262144];
  const ctxStop = (n) => Math.max(0, Math.min(CTX_STOPS.length - 1, Math.round(Math.log2((Number(n) || 8192) / 4096))));
  const ctxLabel = (n) => `${Math.round(n / 1024)}k`;
  function mountCtxSlider(el) {
    const r = $('#s-ctx', el); if (!r) return;
    // Its own numbers only: the Web Search slider above has some, too (public/websearchset.js). Counted together, 256k lit up 4k,
    // and a click on one of theirs moved this slider.
    const stops = r.closest('.ctx-slider').querySelectorAll('.ctx-stops span');
    const show = () => {
      const i = Number(r.value);
      r.setAttribute('aria-valuetext', ctxLabel(CTX_STOPS[i] ?? CTX_STOPS[0]));
      stops.forEach((s, k) => s.classList.toggle('on', k === i));
      paintRange(r);
    };
    r.addEventListener('input', show);
    stops.forEach((s, k) => s.addEventListener('click', () => { r.value = String(k); show(); r.focus(); }));
    show();
    // Every stop on a whole screen pixel. Chromium rounds the thumb's position to the pixel grid (after truncating it
    // to its 1/64 layout grid) but places the labels at the exact fraction, so in a dialog that sits half a pixel off
    // the grid a label landed a pixel beside its thumb. Instead the slider starts on a whole pixel (moved left by the
    // fraction, under a pixel) and is trimmed so the distance between two stops is whole pixels too (at most
    // 5 px shorter than its column): then the thumb and its label are exactly where the layout puts them.
    const box = r.closest('.ctx-slider'), set = r.closest('.ctx-set');
    let ro = null;
    const snap = () => {
      if (!r.isConnected) { removeEventListener('resize', snap); ro?.disconnect(); return; }
      box.style.marginLeft = ''; box.style.width = '';
      const d = devicePixelRatio || 1, n = CTX_STOPS.length - 1;
      const full = parseFloat(getComputedStyle(box).width) * d; // the column, in screen pixels (not the rect: the dialog opens with a scale)
      const t = (parseFloat(getComputedStyle(r).getPropertyValue('--t')) || 16) * d;
      const left = Math.round(box.getBoundingClientRect().left * d * 64) / 64, f = left - Math.floor(left);
      const step = Math.floor((full + f - t) / n);
      if (!(step > 0)) return;
      box.style.marginLeft = `${-f / d}px`;
      box.style.width = `${(t + step * n) / d}px`;
    };
    addEventListener('resize', snap);
    ro = new ResizeObserver(snap); ro.observe(set);
    $('#modal')?.addEventListener('animationend', snap, { once: true });
    setTimeout(snap, 250);
  }

  return { CTX_STOPS, ctxLabel, ctxStop, mountCtxSlider, paintRange };
}
