// Pull request watcher with Auto-Fix CI and Auto-Archive support.
// Tracks one watched PR per chat, polls GitHub checks & review comments on an interval,
// emits structured events when checks fail/pass, review comments arrive, or the PR merges/closes.

const FAIL_STATES = new Set(['failure', 'error', 'timed_out', 'cancelled', 'action_required']);
const PENDING_STATES = new Set(['queued', 'in_progress', 'pending', 'waiting', 'requested']);
const PASS_STATES = new Set(['success', 'neutral', 'skipped', 'completed']);

export function summarizeChecks(checks = []) {
  if (!checks.length) return { overall: 'none', passed: 0, failed: 0, pending: 0, failedNames: [] };
  let passed = 0; let failed = 0; let pending = 0;
  const failedNames = [];
  for (const c of checks) {
    const s = String(c.state || c.conclusion || c.status || '').toLowerCase();
    if (FAIL_STATES.has(s)) { failed++; failedNames.push(c.name); }
    else if (PENDING_STATES.has(s)) pending++;
    else if (PASS_STATES.has(s)) passed++;
    else pending++;
  }
  const overall = failed > 0 ? 'fail' : pending > 0 ? 'pending' : 'pass';
  return { overall, passed, failed, pending, failedNames };
}

export function createPrWatcher(github, { intervalMs = 60000, onEvent = null } = {}) {
  const watches = new Map(); // chatId -> watch state
  let timer = null;

  function ensureTimer() {
    if (watches.size === 0 && timer) { clearInterval(timer); timer = null; return; }
    if (watches.size > 0 && !timer) {
      timer = setInterval(() => {
        for (const chatId of [...watches.keys()]) checkOne(chatId).catch(() => {});
      }, intervalMs);
      timer.unref?.();
    }
  }

  async function checkOne(chatId) {
    const w = watches.get(chatId);
    if (!w || w.checking) return w || null;
    w.checking = true;
    try {
      const pr = await github.get(w.repo, w.number);
      if (watches.get(chatId) !== w) return null;
      const summary = summarizeChecks(pr.checks);
      const unresolvedThreads = (pr.reviewThreads || []).filter((t) => !t.isResolved);
      const reviewCount = pr.reviewComments?.length || 0;
      const prevOverall = w.checks?.overall || '';
      const prevState = w.state;
      const prevReviewCount = w.reviewCount;
      const prevHeadSha = w.headSha;

      w.title = pr.title;
      w.state = pr.state;
      w.draft = !!pr.draft;
      w.head = pr.head;
      w.base = pr.base;
      w.headSha = pr.headSha;
      w.url = pr.url;
      w.mergeable = pr.mergeable;
      w.mergeableState = pr.mergeableState;
      w.autoMerge = !!pr.autoMerge?.enabled;
      w.checks = summary;
      w.checkItems = pr.checks;
      w.unresolvedThreads = unresolvedThreads.length;
      w.reviewCount = reviewCount;
      w.lastChecked = Date.now();
      w.lastError = '';

      // Detect meaningful transitions after initial poll
      if (w.initialized) {
        if (prevState === 'open' && (pr.state === 'merged' || pr.state === 'closed')) {
          const ev = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: pr.state === 'merged' ? 'merged' : 'closed',
            at: Date.now(),
            number: w.number,
            title: pr.title,
            autoArchive: !!w.autoArchive,
            message: `PR #${w.number} was ${pr.state}.`,
          };
          w.events.push(ev);
          onEvent?.(chatId, ev, w);
          watches.delete(chatId);
          ensureTimer();
          return { ...w, active: false };
        }

        const newlyFailed = summary.overall === 'fail' && (prevOverall !== 'fail' || prevHeadSha !== pr.headSha);
        const newComments = reviewCount > prevReviewCount;
        const hasConflicts = pr.mergeable === false && w.hadConflicts !== true;
        w.hadConflicts = pr.mergeable === false;

        if (newlyFailed || newComments || hasConflicts) {
          let failedLog = '';
          if (newlyFailed && w.autoFix) {
            try {
              const runs = await github.listWorkflowRuns(w.repo, { branch: pr.head, limit: 5 });
              const sha7 = String(pr.headSha || '').slice(0, 7);
              const failRun = (sha7 && runs.find((r) => r.conclusion === 'failure' && r.sha === sha7))
                || runs.find((r) => r.conclusion === 'failure');
              if (failRun) {
                const jobs = await github.getWorkflowJobs(w.repo, failRun.id);
                const failJob = jobs.find((j) => j.conclusion === 'failure');
                if (failJob) failedLog = (await github.getJobLogs(w.repo, failJob.id, 6000)).slice(-4000);
              }
            } catch { /* logs optional */ }
          }
          if (watches.get(chatId) !== w) return null;
          const reasons = [];
          if (newlyFailed) reasons.push(`Failing checks: ${summary.failedNames.join(', ')}`);
          if (newComments) reasons.push(`${reviewCount - prevReviewCount} new review comment(s)`); // (one line of the prompt the AI gets; what you see is prEventText in public/prwatch.js)
          if (hasConflicts) reasons.push('Merge conflicts with base branch');

          const ev = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: newlyFailed ? 'checks_failed' : hasConflicts ? 'conflicts' : 'review_comments',
            at: Date.now(),
            number: w.number,
            headSha: pr.headSha,
            autoFix: !!w.autoFix && !(newlyFailed && !newComments && !hasConflicts && w.waitedSha === pr.headSha), // (the turn that waited for this commit's CI has the result already)
            failedNames: summary.failedNames,
            failedLog,
            unresolvedComments: unresolvedThreads.slice(0, 8).map((t) => ({
              path: t.path,
              line: t.line,
              author: t.comments[0]?.author || '',
              body: t.comments.map((c) => `${c.author}: ${c.body}`).join('\n'),
            })),
            message: `PR #${w.number}: ${reasons.join('; ')}`,
          };
          w.events.push(ev);
          onEvent?.(chatId, ev, w);
        } else if (summary.overall === 'pass' && prevOverall === 'pending') {
          const ev = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: 'checks_passed',
            at: Date.now(),
            number: w.number,
            message: `All ${summary.passed} check(s) passed on PR #${w.number}.`,
          };
          w.events.push(ev);
          onEvent?.(chatId, ev, w);
        }
      }
      w.initialized = true;
    } catch (e) {
      w.lastError = e.message;
      w.lastChecked = Date.now();
    } finally {
      w.checking = false;
    }
    return snapshot(w);
  }

  function snapshot(w) {
    if (!w) return null;
    return {
      active: watches.has(w.chatId),
      chatId: w.chatId,
      workspace: w.workspace,
      repo: w.repo,
      number: w.number,
      title: w.title,
      state: w.state,
      draft: w.draft,
      head: w.head,
      base: w.base,
      headSha: w.headSha,
      url: w.url,
      mergeable: w.mergeable,
      mergeableState: w.mergeableState,
      autoFix: !!w.autoFix,
      autoArchive: !!w.autoArchive,
      autoMerge: !!w.autoMerge,
      checks: w.checks,
      checkItems: w.checkItems || [],
      unresolvedThreads: w.unresolvedThreads || 0,
      reviewCount: w.reviewCount || 0,
      lastChecked: w.lastChecked || 0,
      lastError: w.lastError || '',
      events: w.events.slice(-20),
    };
  }

  return {
    async watch({ chatId, workspace, repo, number, autoFix = false, autoArchive = false }) {
      const id = String(chatId || 'default');
      const existing = watches.get(id);
      const entry = existing && existing.number === Number(number) && existing.repo.owner === repo.owner && existing.repo.repo === repo.repo
        ? Object.assign(existing, { autoFix: !!autoFix, autoArchive: !!autoArchive })
        : {
          chatId: id, workspace: String(workspace || ''), repo, number: Number(number),
          title: '', state: 'open', draft: false, head: '', base: '', headSha: '', url: '',
          mergeable: null, mergeableState: '', autoFix: !!autoFix, autoArchive: !!autoArchive, autoMerge: false,
          checks: { overall: 'none', passed: 0, failed: 0, pending: 0, failedNames: [] },
          checkItems: [], unresolvedThreads: 0, reviewCount: 0, hadConflicts: false,
          initialized: false, checking: false, lastChecked: 0, lastError: '', events: [],
        };
      watches.set(id, entry);
      ensureTimer();
      return await checkOne(id);
    },
    unwatch(chatId) {
      const had = watches.delete(String(chatId || 'default'));
      ensureTimer();
      return { ok: true, wasWatching: had };
    },
    ackEvents(chatId, upToId = '') {
      const w = watches.get(String(chatId || 'default'));
      if (!w) return { ok: true };
      if (!upToId) w.events = [];
      else {
        const idx = w.events.findIndex((e) => e.id === upToId);
        if (idx >= 0) w.events = w.events.slice(idx + 1);
      }
      return { ok: true };
    },
    // The chat's turn waits for this commit's CI itself (lib/ciwait.js): a failure on it queues no second fix.
    waited(chatId, sha) { const w = watches.get(String(chatId || 'default')); if (w) w.waitedSha = sha; },
    get(chatId) { return snapshot(watches.get(String(chatId || 'default'))); },
    list() { return [...watches.values()].map(snapshot); },
    checkNow(chatId) { return checkOne(String(chatId || 'default')); },
    stopAll() { watches.clear(); ensureTimer(); },
  };
}
