// The loading screen (2026-12-15): while Comedy Harness opens it says what is loaded and whether it works, and goes
// away by itself once everything is. Skip (or Esc) closes it at any time; what still loads goes on behind it.
//
// The markup is in index.html, so it is there from the first paint; this module is its own <script>, before app.js,
// so Skip works while the app itself is still being read. Two sources fill the rows: the page's own loading
// (app.js: bootPart) and the server's checks (GET /api/startup, lib/startup.js). A row is done when both are.
//
// Not shown: after a reload, in a window opened for one chat, and when it is switched off in Settings → General
// (html.no-boot, set by the small script in index.html before anything is drawn).
import { t as T, num } from '/i18n.js';

// Each row: the page's parts and the server's checks that have to end before it is ticked off.
export const ROWS = {
  app: { parts: ['app'], checks: [] },
  data: { parts: [], checks: ['data', 'settings'] },
  chats: { parts: ['chats'], checks: ['chats'] },
  models: { parts: ['models'], checks: ['models'] },
  tools: { parts: ['tools'], checks: ['tools'] },
  internet: { parts: [], checks: ['internet'] },
};
const RANK = { skip: 0, ok: 0, warn: 1, fail: 2 };
const LIMIT_MS = 20000;  // a row that still waits then says so, and no longer holds the screen
const n = (v) => Number(v) || 0;

// What a check found, in a few words beside its row. tr: T(), or plain English in the tests.
export function checkText(c, tr = T) {
  const d = c?.data || {};
  switch (`${c?.id}:${c?.code}`) {
    case 'data:ok': case 'settings:ok': return tr('Saved on this PC');
    case 'data:readonly': return tr('The data folder can’t be written to');
    case 'data:lowspace': return tr('Only {0} MB free on the disk', n(d.freeMb));
    case 'settings:fresh': return tr('First start: default settings');
    case 'settings:broken': return tr('The settings file was damaged: defaults are used');
    case 'chats:ok': return n(d.count) === 1 ? tr('1 chat') : tr('{0} chats', num(n(d.count)));
    case 'chats:none': return tr('No chats yet');
    case 'chats:unreadable': return n(d.count) === 1 ? tr('1 chat can’t be read') : tr('{0} chats can’t be read', n(d.count));
    case 'models:ok': {
      const parts = [n(d.ollama) + n(d.local) && tr('{0} on this PC', n(d.ollama) + n(d.local)), n(d.cloud) && (n(d.cloud) === 1 ? tr('1 cloud provider') : tr('{0} cloud providers', n(d.cloud)))].filter(Boolean);
      return parts.join(' · ');
    }
    case 'models:starting': return tr('The model server is starting');
    case 'models:nomodel': return tr('No model yet: add one in Settings');
    case 'tools:ok': return n(d.mcp) ? (n(d.mcp) === 1 ? tr('Git and 1 MCP server') : tr('Git and {0} MCP servers', n(d.mcp))) : tr('Git found');
    case 'tools:nogit': return tr('Git wasn’t found');
    case 'internet:ok': return tr('Online');
    case 'internet:offline': return tr('Offline: local models still work');
    case 'internet:skip': return tr('Turned Off');
    default: return c?.state === 'skip' ? '' : c?.code === 'slow' ? tr('Taking longer than usual') : '';
  }
}

// The state of the whole screen: what each row shows, and whether it is over.
export function createBoot({ rows = ROWS } = {}) {
  const parts = new Map(); const checks = new Map();
  let serverDone = false; let late = false;
  const row = (id) => {
    const def = rows[id];
    const got = def.checks.map((k) => checks.get(k));
    const mine = def.parts.map((k) => parts.get(k));
    const waiting = mine.some((x) => !x) || (!serverDone && got.some((x) => !x));
    const all = [...mine, ...got].filter(Boolean);
    const rankOf = (s) => (Object.hasOwn(RANK, s) ? RANK[s] : 0);
    const worst = all.reduce((a, b) => (rankOf(b.state) > rankOf(a?.state) || !a ? b : a), null);
    if (worst && rankOf(worst.state) === 2) return { id, state: 'fail', from: worst };
    if (waiting) return late ? { id, state: 'warn', from: { state: 'warn', code: 'slow' } } : { id, state: 'wait', from: null };
    if (worst && rankOf(worst.state)) return { id, state: worst.state, from: worst };
    return { id, state: 'ok', from: got.find((x) => x?.id === id) || got.find(Boolean) || mine[0] || null };
  };
  const list = () => Object.keys(rows).map(row);
  return {
    part(id, state = 'ok', text = '') { parts.set(id, { id, state, text }); },
    check(c) { if (c?.id) checks.set(c.id, c); },
    serverDone() { serverDone = true; },
    late() { late = true; },
    rows: list,
    get done() { return list().every((r) => r.state !== 'wait'); },
    get ended() { return list().filter((r) => r.state !== 'wait').length; },
    get worst() { const s = list().map((r) => r.state); return s.includes('fail') ? 'fail' : s.includes('warn') ? 'warn' : 'ok'; },
  };
}

// ---------------------------------------------------------------- on the page
// Comedy Chat on a phone has no Tools row (Git and MCP servers): a phone has neither, so it could only ever warn. phone.css hides it.
export const rowsFor = (phone) => (phone ? Object.fromEntries(Object.entries(ROWS).filter(([id]) => id !== 'tools')) : ROWS);
const shown = rowsFor(!!globalThis.document?.documentElement?.classList?.contains('phone'));
const boot = createBoot({ rows: shown });
const el = typeof document !== 'undefined' ? document.getElementById('boot') : null;
let open = !!el && !document.documentElement.classList.contains('no-boot');
let closing = 0;
let left;
// Settles once the loading screen is gone (at once where there is none): what opens by itself waits for it (app.js).
export const bootGone = new Promise((r) => { left = r; });
if (!open) left();
const mark = { ok: 'tick', warn: 'alert', fail: 'x' };

function draw() {
  if (!open) return;
  for (const r of boot.rows()) {
    const li = el.querySelector(`[data-boot="${r.id}"]`); if (!li) continue;
    const text = r.from?.text || checkText(r.from);
    if (li.dataset.state !== r.state) {
      li.dataset.state = r.state;
      const mk = Object.hasOwn(mark, r.state) ? mark[r.state] : '';
      li.querySelector('.boot-mark').innerHTML = mk ? `<svg class="ic" aria-hidden="true"><use href="#i-${mk}"/></svg>` : '';
    }
    const info = li.querySelector('.boot-info');
    if (info.textContent !== text) info.textContent = text;
  }
  const total = Object.keys(shown).length;
  el.querySelector('#boot-fill').style.transform = `scaleX(${boot.ended / total})`;
  if (!boot.done || closing) return;
  const worst = boot.worst;
  el.querySelector('#boot-say').textContent = worst === 'ok' ? T('Ready') : worst === 'warn' ? T('Ready. See the note above.') : T('Something needs your attention');
  // Something broken stays on screen until it was read; a note a moment longer than "Ready".
  if (worst === 'fail') { el.querySelector('#boot-skip').textContent = T('Continue Anyway'); return; }
  closing = setTimeout(closeBoot, worst === 'warn' ? 1600 : 420);
}
export function closeBoot() {
  if (!open) return;
  open = false;
  clearTimeout(closing);
  el.classList.add('gone');
  const hadFocus = el.contains(document.activeElement);
  setTimeout(() => { el.remove(); left(); }, 260);
  if (hadFocus) document.getElementById('input')?.focus();
}
export const bootOpen = () => open;
// One of the page's own parts is in (app.js): 'app', 'chats', 'models', 'tools'.
export function bootPart(id, state, text) { boot.part(id, state, text); draw(); }

// The server's checks, each as it ends. An older server without the route, or one that went away: the page's own
// parts are all there is to wait for.
async function readChecks() {
  const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), LIMIT_MS);
  try {
    const r = await fetch('/api/startup?stream=1', { headers: { 'x-comedy': '1' }, signal: ac.signal });
    if (!r.ok || !r.body) return;
    const dec = new TextDecoder(); let buf = '';
    for await (const bytes of r.body) {
      buf += dec.decode(bytes, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) { try { const m = JSON.parse(line); if (m.type === 'check') { boot.check(m); draw(); } } catch { /* half a line */ } }
      if (!open) { ac.abort(); return; }
    }
    buf += dec.decode();
    if (buf.trim()) { try { const m = JSON.parse(buf); if (m.type === 'check') { boot.check(m); draw(); } } catch { /* trailing partial */ } }
  } catch { /* said by the rows that stay without an answer */ } finally { clearTimeout(timer); boot.serverDone(); draw(); }
}
if (el && !open) el.remove();
if (open) {
  el.querySelector('#boot-skip').addEventListener('click', closeBoot);
  // Esc is Skip, unless the cursor is already somewhere in the app behind it (Find, a menu): then it belongs there.
  document.addEventListener('keydown', (e) => {
    const at = document.activeElement;
    if (!open || e.key !== 'Escape' || (at && at !== document.body && at.id !== 'input' && !el.contains(at))) return;
    e.preventDefault(); e.stopPropagation(); closeBoot();
  }, true);
  setTimeout(() => { boot.late(); draw(); }, LIMIT_MS);
  readChecks();
}
