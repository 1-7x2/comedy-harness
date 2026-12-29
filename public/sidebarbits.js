// Small parts of the sidebar: how old a chat is, what it used, the pinned and the archived ones, and which are running.
// Moved out of public/app.js.
import { ageOf, SHORT_UNIT } from '/age.js';
import { moreList } from '/morelist.js';
import { t as T, shortTime, inBrackets, many, num, ago } from '/i18n.js';

export function createSidebarBits({
  $, api, chatProject, ensureForkTicker, esc, ic, remoteWhere, renderSidebar, sessionItem, shortK, state, live,
}) {
  function rel(ts) {
    const [n, unit] = ageOf(ts); // weeks, then calendar months, then years (public/age.js)
    if (n < 1) return T('now');
    return shortTime(n, unit) || `${n}${SHORT_UNIT[unit]}`; // "5m", or the app's language's short form ("5 mnt", "5分")
  }

  // What a chat used, in the app's language (the terminal has usageLine, public/context.js).
  function usageWords(u) {
    if (!u?.calls) return T('nothing used yet');
    const digits = u.cost < 0.01 ? 4 : 2;
    return [`${T('{0} in', shortK(u.prompt || 0))}${u.cached ? inBrackets(T('{0} from the cache', shortK(u.cached))) : ''}`, T('{0} out', shortK(u.completion || 0)), many(u.calls, '1 model call', '{0} model calls'),
      ...(typeof u.cost === 'number' ? [`$${num(u.cost, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`] : [])].join(' · ');
  }
  // How long ago a reply came, in words, beside Retry ("just now", "5 minutes ago", "yesterday"). Kept current by a
  // timer below (every 30 s, only the visible labels).
  function agoText(ts) {
    if (!Number.isFinite(Number(ts))) return '';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 45) return T('just now');
    const [v, unit] = s < 3570 ? [Math.max(1, Math.round(s / 60)), 'minute'] : ageOf(Math.min(ts, Date.now() - 3600000));
    return ago(v, unit) || (unit === 'day' && v === 1 ? 'yesterday' : `${v} ${unit}${v === 1 ? '' : 's'} ago`); // the app's language: "5 menit yang lalu", "kemarin"
  }

  function renderPinned() {
    const el = $('#pinned-list'); if (!el) return;
    const pinned = state.sessions.filter((s) => s.pinned && !s.archived && !chatProject(s)); // project chats are pinned inside their project
    el.innerHTML = pinned.map((s) => sessionItem(s)).join('');
  }

  // The archive: above Recently deleted, closed. Open, its chats are right under it, newest first (a chat of a project says
  // which), and nowhere else in the lists.
  function renderArchive() {
    const el = $('#archive-slot'); if (!el) return;
    const list = state.sessions.filter((s) => s.archived).sort((a, b) => b.updated - a.updated);
    if (!list.length) state.showArchived = false;
    el.innerHTML = list.length ? `<button type="button" class="sb-archived" id="toggle-archived" aria-expanded="${!!state.showArchived}">${ic('box', 'inl')} ${esc(state.showArchived ? T('Hide Archived') : T('Show Archived ({0})', num(list.length)))}</button>${state.showArchived ? `<div class="arch-list">${moreList(list.map((s) => sessionItem(s, chatProject(s)?.name || '')), 8, 'archive')}</div>` : ''}` : '';
  }

  async function pollRunning() {
    if (document.hidden) return;
    let list;
    try { list = (await api('/api/running')).running || []; } catch { return; }
    const next = new Map(list.filter((e) => e?.id && !state.running.has(e.id)).map((e) => [e.id, e]));
    const key = (m) => [...m.keys()].sort().join(',');
    const changed = key(next) !== key(live.remoteRuns);
    live.remoteRuns = next;
    if (changed) { renderSidebar(); if (next.size) ensureForkTicker(); }
  }

  // A chat read from disk that runs nowhere now: whatever said "in progress" when it was saved stopped then (the app
  // closed or crashed). Statuses follow: a search or page still "opening", a !command still "running", a helper still
  // "running" in the Agents tab, a compaction that never finished. (Studio steps already hide themselves.)
  function settleStale(s) {
    if (!s || state.running.has(s.id) || live.remoteRuns.has(s.id)) return;
    s.messages = s.messages.filter((m) => !(m.role === 'event' && m.kind === 'compact' && m.pending)); // nothing was folded
    for (const m of s.messages) {
      if (m.role === 'event' && m.pending) delete m.pending;
      if (m.shell?.running) { m.shell.running = false; m.shell.error = 'Stopped when Comedy Harness closed.'; }
    }
    for (const l of s.subagentLogs || []) if (l.status === 'running') { l.status = 'stopped'; l.ok = false; }
  }

  function runDot(id) {
    if (state.running.has(id)) return `<span class="dot" title="${esc(T('Working…'))}"></span>`;
    const r = live.remoteRuns.get(id);
    return r ? `<span class="dot remote" title="${esc(remoteWhere(r))}"></span>` : '';
  }

  return {
    agoText, pollRunning, rel, renderArchive, renderPinned, runDot, settleStale, usageWords,
  };
}
