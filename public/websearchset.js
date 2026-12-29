// Settings → Models & Keys → Web Search: how many web results an answer brings in. A slider with two handles, from 1 to 50,
// or Custom Numbers for any other number (public/searchlimits.js holds the rules, for the server and the terminal too).
import { CUSTOM_MOST, SLIDER, normalizeWebResults } from '/searchlimits.js';
import { t as T } from '/i18n.js';

const STOPS = [1, 10, 20, 30, 40, 50]; const far = (n) => (n - SLIDER.least) / (SLIDER.most - SLIDER.least); // 0 to 1
const spoken = ({ min, max }) => (min !== max ? T('At least {0} and at most {1} web results in each answer', min, max) : min === 1 ? T('1 web result in each answer') : T('{0} web results in each answer', min));

export function webSearchHtml(st, { esc, ic }) {
  const w = normalizeWebResults(st.webResults); const on = (n) => Math.min(SLIDER.most, n);
  const range = (id, n, name) => `<input type="range" id="${id}" min="${SLIDER.least}" max="${SLIDER.most}" step="1" value="${on(n)}" aria-label="${esc(T(name))}"${w.custom ? ' disabled' : ''}>`;
  const box = (id, n, name) => `<div><label for="${id}">${esc(T(name))}</label><input type="number" id="${id}" class="num" min="${SLIDER.least}" max="${CUSTOM_MOST}" step="1" value="${n}" inputmode="numeric"></div>`;
  return `<div class="field ctx-set web-set" id="s-web-results">
        ${ic('globe', 'ctx-ic')}
        <label class="ctx-title" for="s-web-min">${esc(T('Web Search'))}</label>
        <div class="ctx-desc" id="s-web-said" aria-live="polite">${esc(spoken(w))}</div>
        <div class="ctx-slider two-slider${w.custom ? ' off' : ''}" style="--a:${far(on(w.min))};--b:${far(on(w.max))}">
          <div class="two-track">${range('s-web-min', w.min, 'Minimum')}${range('s-web-max', w.max, 'Maximum')}</div>
          <div class="ctx-stops" style="--n:${SLIDER.most - SLIDER.least}" aria-hidden="true">${STOPS.map((n) => `<span class="notranslate" style="--i:${n - SLIDER.least}">${n}</span>`).join('')}</div>
        </div>
        <label class="check web-custom"><input type="checkbox" id="s-web-custom" ${w.custom ? 'checked' : ''}> <span>${esc(T('Custom Numbers'))} <span class="muted">${esc(T('Any number from 1 to {0}, without the slider.', CUSTOM_MOST))}</span></span></label>
        <div class="field-row web-nums${w.custom ? '' : ' hidden'}">${box('s-web-min-n', w.min, 'Minimum')}${box('s-web-max-n', w.max, 'Maximum')}</div>
        <div class="help">${esc(T('Runs on this PC, without a key and with nothing to install: it asks several search engines at once (DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and others), leaves out what doesn’t fit, and reads the best pages itself. Your search words go to these engines. More results take longer and use more of the model’s context window.'))}</div></div>`;
}

const nowIn = (el) => {
  const v = (id) => el.querySelector(`#${id}`); if (!v('s-web-min')) return null; const custom = v('s-web-custom').checked;
  return { custom, min: v(custom ? 's-web-min-n' : 's-web-min').value, max: v(custom ? 's-web-max-n' : 's-web-max').value };
};
// What Save writes: null when nothing was changed.
export function webSearchPatch(el, st) {
  const got = nowIn(el); if (!got) return null;
  const next = normalizeWebResults(got); return JSON.stringify(next) === JSON.stringify(normalizeWebResults(st.webResults)) ? null : next;
}

export function mountWebSearch(el, { toast }) {
  const root = el.querySelector('#s-web-results'); if (!root) return;
  const v = (id) => root.querySelector(`#${id}`); const slider = root.querySelector('.two-slider'); const track = root.querySelector('.two-track');
  const low = v('s-web-min'); const high = v('s-web-max'); const lowN = v('s-web-min-n'); const highN = v('s-web-max-n'); const custom = v('s-web-custom');
  const show = () => {
    slider.style.setProperty('--a', String(far(Number(low.value)))); slider.style.setProperty('--b', String(far(Number(high.value))));
    low.style.zIndex = Number(low.value) > (SLIDER.least + SLIDER.most) / 2 ? 2 : 1; high.style.zIndex = low.style.zIndex === '2' ? 1 : 2; // (both at one end: the one that can still move is on top)
    v('s-web-said').textContent = spoken(normalizeWebResults(nowIn(root)));
  };
  // One handle pushes the other along: the minimum is never above the maximum.
  low.addEventListener('input', () => { if (Number(low.value) > Number(high.value)) high.value = low.value; show(); });
  high.addEventListener('input', () => { if (Number(high.value) < Number(low.value)) low.value = high.value; show(); });
  // A press on the line moves the nearer handle there, and it can be dragged on.
  const at = (e) => { const r = track.getBoundingClientRect(); const t = low.offsetWidth ? 16 : 0; const span = r.width - t; if (!(span > 0)) return SLIDER.least; return Math.round(SLIDER.least + Math.max(0, Math.min(1, (e.clientX - r.left - t / 2) / span)) * (SLIDER.most - SLIDER.least)); };
  const put = (input, n) => { if (Number(input.value) === n) return; input.value = String(n); input.dispatchEvent(new Event('input', { bubbles: true })); };
  let held = null;
  track.addEventListener('pointerdown', (e) => {
    if (e.target !== track || custom.checked || e.button) return;
    const n = at(e); const a = Math.abs(n - Number(low.value)); const b = Math.abs(n - Number(high.value)); held = a < b || (a === b && n < Number(low.value)) ? low : high;
    try { track.setPointerCapture(e.pointerId); } catch {} put(held, n); held.focus({ preventScroll: true }); e.preventDefault();
  });
  track.addEventListener('pointermove', (e) => { if (held) put(held, at(e)); });
  for (const k of ['pointerup', 'pointercancel']) track.addEventListener(k, () => { held = null; });
  // Typed numbers: whole ones, from 1 on. What doesn't hold is put right when the box is left, and said.
  const settle = (box) => {
    const n = Number(box.value); const top = CUSTOM_MOST; const good = box.value.trim() && Number.isFinite(n) ? Math.min(top, Math.max(SLIDER.least, Math.round(n))) : Number((box === lowN ? low : high).value);
    if (box.value.trim() && n < SLIDER.least) toast(T('1 is the least. To stop searching, turn Web Search off.'), true); else if (n > top) toast(T('{0} is the most', top), true);
    box.value = String(good); if (Number(lowN.value) > Number(highN.value)) (box === lowN ? highN : lowN).value = box.value; show();
  };
  for (const box of [lowN, highN]) { box.addEventListener('change', () => settle(box)); box.addEventListener('input', show); }
  custom.addEventListener('change', () => {
    const on = custom.checked; slider.classList.toggle('off', on); root.querySelector('.web-nums').classList.toggle('hidden', !on); low.disabled = high.disabled = on;
    if (on) { lowN.value = low.value; highN.value = high.value; } else { low.value = String(Math.min(SLIDER.most, Number(lowN.value) || 1)); high.value = String(Math.min(SLIDER.most, Number(highN.value) || 1)); }
    show();
  });
  // The slider starts on a whole screen pixel, so a number stands exactly under its handle (style.css, two-slider).
  let ro = null;
  const snap = () => { if (!root.isConnected) { removeEventListener('resize', snap); ro?.disconnect(); return; } slider.style.marginLeft = ''; const d = devicePixelRatio || 1; const x = Math.round(slider.getBoundingClientRect().left * d * 64) / 64; slider.style.marginLeft = `${-(x - Math.floor(x)) / d}px`; };
  addEventListener('resize', snap); ro = new ResizeObserver(snap); ro.observe(root); document.querySelector('#modal')?.addEventListener('animationend', snap, { once: true }); setTimeout(snap, 250);
  show();
}
