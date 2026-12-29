// The download bar (2026-12-07): what Comedy Harness downloads, unpacks or installs right now, above the message box.
// The server keeps the list (lib/downloads.js) and a line for each start, step and end in logs/downloads.log. A
// download that failed, or that never finished because the app closed or stopped responding while it ran, stays on
// the bar until its ✕, with "View Log" next to it: that is where to look when the app froze or closed.
//
// While something runs, the page waits on the server for the next change (a long poll); with nothing running it asks
// every few seconds instead, so the bar doesn't hold one of the browser's few connections to the server all the time.
import { t as T, tr, dec, byteUnit } from '/i18n.js';

// Every word here is on screen: each one is in scripts/i18n/en.txt and the nine other languages.
const STEP = { download: 'Downloading', verify: 'Checking', unpack: 'Unpacking', install: 'Installing', build: 'Building', update: 'Updating' };
const KIND = { 'code-tools': 'Code Intelligence', plugin: 'Plugin', mcp: 'MCP Server', model: 'Model', update: 'App Update', obsidian: 'Obsidian', ide: 'IDE Connection' };
const SHOW_DONE_MS = 6000; // a finished or stopped download stays this long, then goes by itself
const ROWS = 3; // more than this: "+N more"
const IDLE_MS = 3000;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function size(n) {
  n = Number(n) || 0;
  if (n >= 1024 ** 3) return `${dec(n / 1024 ** 3, 2)} ${byteUnit('GB')}`;
  if (n >= 1024 ** 2) return `${dec(n / 1024 ** 2, n >= 100 * 1024 ** 2 ? 0 : 1)} ${byteUnit('MB')}`;
  return `${Math.max(1, Math.round(n / 1024))} ${byteUnit('KB')}`;
}

// What one row says: [what it is and where it's at, how much has come].
export function describe(e) {
  const kindLabel = Object.hasOwn(KIND, e.kind) ? KIND[e.kind] : '';
  const kind = kindLabel && kindLabel !== e.name ? T(kindLabel) : '';
  const stepLabel = (k) => (Object.hasOwn(STEP, k) ? STEP[k] : 'Downloading');
  const where = e.state === 'running' ? T(stepLabel(e.step))
    : e.state === 'done' ? T('Done')
      : e.state === 'stopped' ? T('Stopped')
        : e.state === 'failed' ? T('Failed')
          : `${T('Didn’t finish last time')} · ${T(stepLabel(e.wasStep))}`;
  const what = kind ? `${kind} · ${where}` : where;
  let amount = '';
  if (e.state === 'running' && e.received > 0) {
    amount = e.total > 0 ? T('{0} of {1}', size(e.received), size(e.total)) : size(e.received);
    if (e.rate > 0 && e.step === 'download') amount += ` · ${size(e.rate)}/s`;
  }
  return { what, amount };
}

// Which entries the bar shows now: what runs, what failed or didn't finish (until its ✕), and what finished in the
// last few seconds.
export function shownEntries(st, at = Date.now(), hidden = new Set()) {
  const recent = (st?.recent || []).filter((e) => !hidden.has(e.id) && (e.state === 'failed' || e.state === 'interrupted' || at - (e.finishedAt || 0) < SHOW_DONE_MS));
  return [...(st?.active || []), ...recent];
}

function rowHtml(e) {
  const { what, amount } = describe(e);
  const running = e.state === 'running';
  const pct = running && e.step === 'download' && e.total > 0 ? Math.min(100, (e.received / e.total) * 100) : null;
  const stuck = e.state === 'failed' || e.state === 'interrupted';
  const tip = e.state === 'interrupted' ? T('Comedy Harness closed or stopped responding before this finished. The log has the details.') : tr(e.error || '');
  return `<div class="dl-row ${esc(e.state)}" data-id="${esc(e.id)}"${tip ? ` title="${esc(tip)}"` : ''}>`
    + '<span class="dl-dot" aria-hidden="true"></span>'
    + `<span class="dl-name notranslate">${esc(e.name)}</span>`
    + `<span class="dl-what">${esc(what)}</span>`
    + (amount ? `<span class="dl-size">${esc(amount)}</span>` : '')
    + (e.state === 'failed' && e.error ? `<span class="dl-err notranslate">${esc(tr(e.error))}</span>` : '<span class="dl-grow"></span>')
    + (stuck ? `<button class="dl-btn" type="button" data-dl="log">${esc(T('View Log'))}</button>`
      + `<button class="icon-btn dl-x" type="button" data-dl="x" title="${esc(T('Hide'))}" aria-label="${esc(T('Hide'))}"><svg class="ic"><use href="#i-x"/></svg></button>` : '')
    + (running ? `<span class="dl-line${pct == null ? ' busy' : ''}" aria-hidden="true"><i${pct == null ? '' : ` style="width:${pct.toFixed(1)}%"`}></i></span>` : '')
    + '</div>';
}

// The bar in el (#downloads-bar). api(path, opts): the page's fetch helper. onError(message): a toast.
export function mountDownloads(el, { api, onError = () => {} } = {}) {
  if (!el || el.dataset.mounted) return { poke() {} };
  el.dataset.mounted = '1';
  let st = null;
  let open = false; // "+N more" pressed
  const hidden = new Set(); // ✕ pressed here (the server forgets them too)
  let fadeTimer = null;
  const drawn = new WeakMap(); // row -> the HTML it was drawn from
  let wake = null;

  function render() {
    clearTimeout(fadeTimer);
    const at = Date.now();
    const list = shownEntries(st, at, hidden);
    el.classList.toggle('hidden', !list.length);
    if (!list.length) { el.innerHTML = ''; return; }
    const shown = open ? list : list.slice(0, ROWS);
    const more = list.length - shown.length;
    // Only the rows that changed are drawn again: a download's progress redraws its row up to 4 times a second, and
    // drawing them all again replaced the ✕ and "View Log" of the others between a press and its release (the click
    // was lost).
    const want = [...shown.map((e) => [`row:${e.id}`, rowHtml(e)]),
      ...(more > 0 ? [['more', `<button class="dl-btn dl-more" type="button" data-dl="more">${esc(T('+{0} more', more))}</button>`]]
        : open && list.length > ROWS ? [['more', `<button class="dl-btn dl-more" type="button" data-dl="less">${esc(T('Show Less'))}</button>`]] : [])];
    const have = new Map([...el.children].map((n) => [n.dataset.key, n]));
    let prev = null;
    for (const [key, html] of want) {
      let node = have.get(key);
      have.delete(key);
      if (!node || drawn.get(node) !== html) {
        const t = document.createElement('template');
        t.innerHTML = html;
        const fresh = t.content.firstElementChild;
        fresh.dataset.key = key;
        drawn.set(fresh, html);
        if (node) node.replaceWith(fresh);
        node = fresh;
      }
      const at2 = prev ? prev.nextElementSibling : el.firstElementChild;
      if (at2 !== node) el.insertBefore(node, at2);
      prev = node;
    }
    for (const n of have.values()) n.remove();
    // A finished one goes by itself: draw again when the first of them is due.
    const due = list.filter((e) => e.state === 'done' || e.state === 'stopped').map((e) => SHOW_DONE_MS - (at - (e.finishedAt || 0)));
    if (due.length) fadeTimer = setTimeout(render, Math.max(50, Math.min(...due) + 20));
  }

  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest?.('[data-dl]');
    if (!b) return;
    const id = b.closest('.dl-row')?.dataset.id;
    if (b.dataset.dl === 'more' || b.dataset.dl === 'less') { open = b.dataset.dl === 'more'; render(); return; }
    if (b.dataset.dl === 'x' && id) {
      hidden.add(id); render();
      api('/api/downloads/dismiss', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
      return;
    }
    if (b.dataset.dl === 'log') {
      try { await api('/api/downloads/log', { method: 'POST', body: '{}' }); } catch (e) { onError(e.message); }
    }
  });

  const sleep = (ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); wake = () => { clearTimeout(t); resolve(); }; });
  (async function poll() {
    for (;;) {
      let wait = IDLE_MS;
      try {
        // Something running: wait on the server for its next change. Nothing: a quick look.
        const r = await api(st?.active?.length ? `/api/downloads?since=${st.version}` : '/api/downloads');
        const changed = !st || r.version !== st.version;
        st = r;
        if (changed) render();
        wait = st?.active?.length ? 0 : document.hidden ? IDLE_MS * 4 : IDLE_MS;
      } catch { wait = IDLE_MS * 2; } // the server is busy or starting again
      if (wait) await sleep(wait);
    }
  })();

  // poke(): look now (the page just started a download), instead of at the next quick look.
  return { poke() { wake?.(); } };
}
