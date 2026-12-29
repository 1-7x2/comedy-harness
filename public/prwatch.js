// PR topbar pill and GitHub PR watch poller, moved out of public/app.js.
import { prCheckCounts } from '/checks.js';
import { t as T } from '/i18n.js';

export function prChecks(pr) {
  const FAIL = new Set(['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
  const PASS = new Set(['success', 'completed', 'neutral', 'skipped']);
  let failed = 0, pending = 0, passed = 0;
  for (const c of pr?.checks || []) {
    const st = String(c.state || c.conclusion || c.status || '').toLowerCase();
    if (FAIL.has(st)) failed++; else if (PASS.has(st)) passed++; else pending++;
  }
  return { failed, pending, passed, overall: failed ? 'fail' : pending ? 'pending' : passed ? 'pass' : 'none' };
}

export function prEventText(type, n, names = []) {
  if (type === 'checks_failed' && names.length) return T('PR #{0}: checks failed: {1}', n, names.join(', '));
  return type === 'checks_failed' ? T('PR #{0}: checks failed', n) : type === 'conflicts' ? T('PR #{0} has merge conflicts.', n) : T('PR #{0} has new review comments.', n);
}

export function prFixPrompt(ev, n) {
  const lines = [];
  if (ev.type === 'checks_failed') {
    lines.push(`The CI checks on pull request #${n} failed${ev.failedNames?.length ? `: ${ev.failedNames.join(', ')}` : ''}.`);
    lines.push('Use github_checks to read the failing jobs, find the cause, fix it in this branch, run the relevant tests, then commit and push the fix.');
    if (ev.failedLog) lines.push('', 'Failed log (tail):', '```', String(ev.failedLog).slice(-6000), '```');
  } else if (ev.type === 'conflicts') {
    lines.push(`Pull request #${n} has merge conflicts with its base branch.`);
    lines.push('Bring in the base branch, resolve the conflicts carefully (keep both sides\' intent), run the tests, then commit and push.');
  } else {
    lines.push(`Pull request #${n} has new unresolved review comments.`);
    lines.push('Address each one in the code (or explain why not), run the tests, then commit and push. Reply on the PR when done.');
    for (const c of (ev.unresolvedComments || []).slice(0, 20)) lines.push(`- ${c.path ? `${c.path}${c.line ? `:${c.line}` : ''} ` : ''}${c.author ? `(${c.author}) ` : ''}${String(c.body || '').replace(/\s+/g, ' ').slice(0, 600)}`);
  }
  if (ev.message && !lines.includes(ev.message)) lines.push('', ev.message);
  return lines.join('\n');
}

export function createPrWatch({ api, $, esc, ic, getState, normWs, toast, ensureLoaded, sendPromptTo, archiveChat }) {
  // ---- The PR pill (topbar): the pull request for this chat's branch, its checks and whether it is watched.
  const prCache = new Map(); // normWs(ws) -> { at, branch, pr, repo }
  const PR_TTL = 30000;
  let prPillTimer = 0;
  function schedulePrPill(force = false) {
    clearTimeout(prPillTimer);
    prPillTimer = setTimeout(() => refreshPrPill(getState().current, force), force ? 0 : 400);
  }
  // Called by the Files tab after it reads git status: a new branch means the cached PR is someone else's.
  function notePrBranch(ws, branch) {
    const c = prCache.get(normWs(ws));
    if (c && branch && c.branch && c.branch !== branch) { prCache.delete(normWs(ws)); schedulePrPill(); }
  }
  let pillSeq = 0;
  async function refreshPrPill(s, force = false) {
    const seq = ++pillSeq;
    const state = getState();
    const pill = $('#pr-pill'); if (!pill) return;
    const hide = () => { pill.classList.add('hidden'); pill.innerHTML = ''; pill.dataset.number = ''; };
    const ws = s && !s.noFolder ? s.workspace : '';
    if (!ws || /^(ssh|wsl|docker|devcontainer):/i.test(ws)) { hide(); return; }
    const key = normWs(ws);
    let c = prCache.get(key);
    if (force || !c || Date.now() - c.at > PR_TTL) {
      try {
        const r = await api(`/api/git/prs/branch?workspace=${encodeURIComponent(ws)}`);
        c = { at: Date.now(), branch: r?.branch || r?.pr?.head || '', pr: r?.error ? null : r?.pr || null, repo: r?.repo || null };
      } catch { c = { at: Date.now(), branch: '', pr: null, repo: null }; }
      if (seq !== pillSeq) return;
      prCache.set(key, c);
    }
    if (seq !== pillSeq || state.current?.id !== s.id) return; // switched chats while it loaded
    const watch = (state.prWatches || new Map()).get(s.id) || null;
    const pr = c.pr || (watch?.active && normWs(watch.workspace) === key ? { number: watch.number, title: watch.title, state: watch.state, checks: [] } : null);
    if (!pr?.number) { hide(); return; }
    const merged = pr.state === 'merged' || pr.merged;
    const sum = c.pr ? prChecks(c.pr) : { overall: watch?.checks?.overall || 'none' };
    const tone = merged ? 'merged' : pr.state === 'closed' ? 'closed' : sum.overall === 'fail' ? 'bad' : sum.overall === 'pass' ? 'ok' : 'wait';
    const statusText = merged ? T('Merged') : pr.state === 'closed' ? T('Closed') : sum.overall === 'fail' ? T('Checks Failing') : sum.overall === 'pass' ? T('Checks Passing') : sum.overall === 'pending' ? T('Checks Running') : T('No Checks');
    const watched = !!(watch?.active && watch.number === pr.number);
    pill.dataset.number = pr.number;
    pill.className = `pr-pill tone-${tone}${watched ? ' watched' : ''}`;
    pill.innerHTML = `${ic('git-pr')}<span class="pr-num notranslate">#${esc(pr.number)}</span><span class="pr-dot"></span>${watched ? `<span class="pr-watch">${ic(watch.autoFix ? 'zap' : 'eye')}</span>` : ''}`;
    const counts = c.pr?.checks?.length ? prCheckCounts(c.pr.checks) : null;
    pill.title = `${T('Pull Request #{0}', pr.number)}${pr.title ? ` · ${pr.title}` : ''}\n${statusText}${counts ? ` · ${T('{0} passing', counts.passed)} · ${T('{0} failing', counts.failed)} · ${T('{0} pending', counts.pending)}` : ''}${watched ? `\n${watch.autoFix ? T('Watched: auto-fix is on') : T('Watched')}` : ''}`;
    pill.setAttribute('data-keep', 'title data-tip');
  }

  // ---- PR watches (lib/prwatch.js): the server polls GitHub; the page follows the events while any watch is active.
  async function loadPrWatches() {
    const state = getState();
    try {
      const r = await api('/api/github/watch');
      state.prWatches = new Map((r?.watches || []).filter((w) => w?.chatId && w.active !== false).map((w) => [w.chatId, w]));
    } catch { state.prWatches ||= new Map(); }
    syncPrPoller();
  }
  function syncWatchState(chatId, w) {
    if (!chatId) return;
    const state = getState();
    state.prWatches ||= new Map();
    if (w && w.active !== false) state.prWatches.set(chatId, w);
    else state.prWatches.delete(chatId);
    syncPrPoller();
    if (state.current?.id === chatId) schedulePrPill(true);
  }
  let prPoller = 0, prPolling = false;
  function syncPrPoller() {
    const any = (getState().prWatches?.size || 0) > 0;
    if (any && !prPoller) prPoller = setInterval(pollPrWatches, 15000);
    else if (!any && prPoller) { clearInterval(prPoller); prPoller = 0; }
  }
  async function pollPrWatches() {
    const state = getState();
    if (prPolling || !state.prWatches?.size) return;
    prPolling = true;
    try {
      for (const [chatId, old] of [...state.prWatches]) {
        let r;
        try { r = await api(`/api/github/watch?chat=${encodeURIComponent(chatId)}`); } catch { continue; }
        const w = r?.watch || null;
        if (!w || w.active === false) {
          // The server drops a watch once its PR is merged or closed: find out which, then tidy up.
          state.prWatches.delete(chatId);
          await prFinished(chatId, old);
          continue;
        }
        state.prWatches.set(chatId, w);
        const events = (w.events || []).filter((e) => e?.id);
        if (events.length) {
          const upToId = events[events.length - 1].id; // the server keeps them in order and drops up to this one
          await api('/api/github/watch/ack', { method: 'POST', body: JSON.stringify({ chatId, upToId }) }).catch(() => {});
          for (const ev of events) await handlePrEvent(chatId, w, ev);
        }
        if (state.current?.id === chatId) schedulePrPill(true);
      }
    } finally { prPolling = false; syncPrPoller(); }
  }
  async function prFinished(chatId, old) {
    if (!old?.number) return;
    let st = '';
    if (old.workspace) {
      try { const r = await api(`/api/git/prs/get?workspace=${encodeURIComponent(old.workspace)}&number=${encodeURIComponent(old.number)}`); st = r?.pr?.merged ? 'merged' : r?.pr?.state || ''; } catch { /* unknown */ }
    }
    if (getState().current?.id === chatId) schedulePrPill(true);
    // Still open (unwatched from another window) or unknown: nothing to report.
    if (st !== 'merged' && st !== 'closed') return;
    await handlePrEvent(chatId, old, { type: st, number: old.number, autoArchive: old.autoArchive });
  }
  const prReported = new Set(); // "chat:number" already reported as merged or closed
  // One event from a watched PR: failing checks, new review comments or conflicts start a fix turn when auto-fix is
  // on (queued behind a running reply); merged and closed say so and, with auto-archive, tidy the chat away.
  async function handlePrEvent(chatId, w, ev) {
    const n = ev.number || w?.number;
    if (['checks_failed', 'review_comments', 'conflicts'].includes(ev.type)) {
      const autoFix = ev.autoFix ?? w?.autoFix;
      if (!autoFix) { toast(prEventText(ev.type, n, ev.failedNames), ev.type !== 'review_comments'); return; }
      const s = await ensureLoaded(chatId);
      if (!s) return;
      sendPromptTo(s, prFixPrompt(ev, n));
      toast(T('Auto-fix triggered for PR #{0}', n));
      return;
    }
    if (ev.type === 'checks_passed') { toast(T('PR #{0}: all checks passed', n)); return; }
    if (ev.type === 'merged' || ev.type === 'closed') {
      if (prReported.has(`${chatId}:${n}`)) return;
      prReported.add(`${chatId}:${n}`);
      toast(ev.type === 'merged' ? T('PR #{0} merged', n) : T('PR #{0} closed', n));
      if (ev.autoArchive ?? w?.autoArchive) await Promise.resolve(archiveChat(chatId)).catch(() => {});
    }
  }

  return { prCache, schedulePrPill, notePrBranch, refreshPrPill, loadPrWatches, syncWatchState };
}
