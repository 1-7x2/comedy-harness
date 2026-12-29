// The timer row above the message box while the AI sleeps (2026-12-15): "12m timer · 17s left", what it waits for, how
// far that is, and Wake now. The timer itself is a tool the server runs (lib/sleeper.js, GET /api/sleep); this only
// shows it, so it is back after a reload. Sending a message wakes the AI (app.js send): what it waits for may be done.
import { waitLabel } from '/waitplan.js';

const POLL_MS = 2500;
// Seconds count down; above two minutes the last part is dropped so the row does not flicker every second for nothing.
export const leftText = (ms) => waitLabel(Math.max(0, Math.ceil(ms / 1000) * 1000));
// Waiting for CI (lib/ciwait.js) shows in the same row. It has no end to count down to: how many checks are done.
const checksText = (T, t) => (t.progress?.total ? T('{0} of {1} checks done', t.progress.done, t.progress.total) : T('no check has started yet'));

// el: the row's place. ctx: { api, T, esc, ic, chat() -> the open chat's id ('' for none), asleep() -> is its turn in a
// sleep_timer call now, redraw() -> the status line in the chat }.
export function mountSleepBar(el, ctx) {
  const { T, esc, ic } = ctx;
  const st = { chat: '', timers: [], at: 0, busy: false, shown: '' };
  const now = () => st.timers.filter((t) => t.kind === 'ci' || t.until > Date.now() - 1500);

  async function poll() {
    if (st.busy) return;
    st.busy = true;
    const chat = ctx.chat();
    try {
      const r = await ctx.api(`/api/sleep?sessionId=${encodeURIComponent(chat)}`);
      if (chat === ctx.chat()) { st.chat = chat; st.timers = r?.timers || []; st.at = Date.now(); ctx.redraw(); }
    } catch { /* the server is busy: the countdown goes on from what is known */ } finally { st.busy = false; }
  }
  function draw() {
    const chat = ctx.chat();
    const on = !!chat && ctx.asleep();
    if (st.chat !== chat) { st.timers = []; st.at = 0; st.chat = chat; }
    if (!on) { st.timers = []; st.at = 0; el.classList.add('hidden'); if (st.shown) { el.innerHTML = ''; st.shown = ''; } return; }
    if (Date.now() - st.at > POLL_MS) poll();
    const list = now();
    el.classList.toggle('hidden', !list.length);
    const shape = list.map((t) => `${t.id}|${t.label}|${t.reason || ''}`).join('\n');
    if (shape !== st.shown) {
      st.shown = shape;
      el.innerHTML = list.map((t) => `<div class="sl-row" data-sleep="${esc(t.id)}">${ic('clock', 'sl-ico')}<b class="sl-name">${esc(t.kind === 'ci' ? T('Waiting for CI') : T('{0} timer', t.label || waitLabel(t.ms)))}</b><span class="sl-left"></span>${t.reason ? `<span class="sl-why notranslate" title="${esc(t.reason)}">${esc(t.reason)}</span>` : '<span class="sl-why"></span>'}<span class="sl-done"></span><button type="button" class="btn small" data-wake="${esc(t.id)}">${esc(T(t.kind === 'ci' ? 'Stop Waiting' : 'Wake Now'))}</button></div>`).join('');
    }
    for (const t of list) {
      const row = el.querySelector(`[data-sleep="${CSS.escape(t.id)}"]`); if (!row) continue;
      const left = t.until - Date.now();
      const text = t.kind === 'ci' ? `${checksText(T, t)} · ${waitLabel(Math.max(0, Date.now() - (t.startedAt || Date.now())))}` : left > 0 ? T('{0} left', leftText(left)) : T('waking up…');
      const l = row.querySelector('.sl-left'); if (l.textContent !== text) l.textContent = text;
      const pct = t.progress?.pct; const d = row.querySelector('.sl-done');
      const done = Number.isFinite(pct) ? T('{0}% done', Math.round(pct)) : '';
      if (d.textContent !== done) d.textContent = done;
    }
  }
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-wake]'); if (!b) return;
    b.disabled = true;
    const res = await wake(ctx.api, ctx.chat(), 'user', b.dataset.wake);
    if (!res && b.isConnected) b.disabled = false;
  });
  const timer = setInterval(draw, 500);
  return {
    draw,
    // The label of the timer running now, for the chat's status line ("Waiting for 12m timer").
    label: () => now()[0]?.label || '',
    checks: () => { const t = now().find((x) => x.kind === 'ci'); return t ? checksText(T, t) : ''; },
    stop: () => clearInterval(timer),
  };
}
export const wake = (api, sessionId, why, id) => api('/api/sleep/wake', { method: 'POST', body: JSON.stringify({ sessionId, why, ...(id ? { id } : {}) }) }).catch(() => null);
