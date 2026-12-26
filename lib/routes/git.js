// Git, GitHub and PR watcher routes, moved out of server.js (lib/routes/):
//   /api/git/*                Git pane operations, branches, stashes, PRs, issues, Actions (lib/git.js, lib/github.js),
//                             and where the repository is hosted (host)
//   /api/github/status        GitHub auth & CLI status
//   /api/github/cli/install|login  GitHub CLI install and device login (lib/ghlogin.js)
//   /api/github/watch*        GitHub PR watcher (lib/prwatch.js)
import path from 'node:path';
import os from 'node:os';
import * as gitx from '../git.js';
import { branchInfo, renameBranch } from '../gitflow.js';
import { suiteOf } from '../testgate.js';
import { filesDiff } from '../projectpanel.js';
import { probeGhCli, clearGhCache } from '../github.js';
import { startGhLogin, stopGhLogin, ghLoginStatus } from '../ghlogin.js';

export function createGitRoutes({ send, readBody, resolveIn, getSettings, github, serverLlm, installGhCli, prWatcher, codeHost }) {
  return async function handleGitRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (!p.startsWith('/api/git/') && !p.startsWith('/api/github/')) return false;
    const settings = getSettings();

    // Where the project's repository is hosted, for the Git tools a chat is given (public/toolchoice.js). It has to be in
    // this file: everything under /api/git/ ends here (the project panel's file had it, and the chats only got a 404).
    if (p === '/api/git/host' && m === 'GET') return send(res, 200, { host: await codeHost(url.searchParams.get('workspace') || '') });

    // ---- Git Status
    // ---- Git in the Files pane (lib/git.js). Throwing changes away and pushing are confirmed in the app first.
    if (p.startsWith('/api/git/')) {
      const b = m === 'GET' ? Object.fromEntries(url.searchParams) : await readBody(req);
      if (!b.workspace) return send(res, 400, { error: 'workspace is required' });
      const cwd = resolveIn(b.workspace, '.');
      const op = p.slice('/api/git/'.length);
      try {
        if (op === 'status') return send(res, 200, { ...(await gitx.status(cwd)), github: await gitx.githubRepo(cwd) });
        if (op === 'diff') return send(res, 200, await gitx.fileDiff(cwd, b.file, { staged: b.staged === true || b.staged === 'true', untracked: b.untracked === true || b.untracked === 'true' }));
        if (op === 'hunk' && m === 'POST') { if (!['stage', 'unstage', 'discard'].includes(b.action)) throw new Error('action: stage, unstage or discard'); await gitx.applyHunk(cwd, b.file, b.index, b.action); return send(res, 200, { ok: true }); }
        if (op === 'stage' && m === 'POST') { await gitx.stageFile(cwd, b.file); return send(res, 200, { ok: true }); }
        if (op === 'unstage' && m === 'POST') { await gitx.unstageFile(cwd, b.file); return send(res, 200, { ok: true }); }
        if (op === 'stage-all' && m === 'POST') { await gitx.stageAll(cwd); return send(res, 200, { ok: true }); }
        if (op === 'unstage-all' && m === 'POST') { await gitx.unstageAll(cwd); return send(res, 200, { ok: true }); }
        if (op === 'discard' && m === 'POST') { await gitx.discardFile(cwd, b.file, { untracked: !!b.untracked }); return send(res, 200, { ok: true }); }
        if (op === 'commit' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.commit(cwd, b.message) });
        if (op === 'commit-files' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.commitFiles(cwd, b.files, b.message) });
        if (op === 'log') return send(res, 200, { commits: await gitx.log(cwd, b.n) });
        const ghOpts = { useGhCli: settings.githubUseCli !== false };
        if (op === 'pull' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.pull(cwd, ghOpts) });
        if (op === 'push' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.push(cwd, ghOpts) });
        if (op === 'checkout-pr' && m === 'POST') return send(res, 200, { ok: true, branch: await gitx.checkoutPr(cwd, b.number, ghOpts) });
        // Branch, merge-base, conflict & stash operations
        if (op === 'branches') return send(res, 200, await gitx.branches(cwd));
        // The branch the AI's work is on (lib/gitflow.js): its style, whether the harness made it, and the suite command.
        if (op === 'branch-info') return send(res, 200, { ...(await branchInfo(cwd)), suite: await suiteOf(cwd).catch(() => null) });
        // The user's own rename: a name that only misses the STYLE is allowed with force; invalid or existing never is.
        if (op === 'rename-branch' && m === 'POST') return send(res, 200, { ok: true, ...(await renameBranch(cwd, { from: b.from || '', to: b.to || '', force: b.force === true })) });
        if (op === 'switch-branch' && m === 'POST') return send(res, 200, { ok: true, branch: await gitx.switchBranch(cwd, b.branch) });
        if (op === 'create-branch' && m === 'POST') return send(res, 200, { ok: true, branch: await gitx.createBranch(cwd, b.branch, b.base || '') });
        if (op === 'delete-branch' && m === 'POST') return send(res, 200, { ok: true, branch: await gitx.deleteBranch(cwd, b.branch, { force: !!b.force }) });
        if (op === 'merge-base' && m === 'POST') return send(res, 200, await gitx.mergeBase(cwd, b.base || '', ghOpts));
        if (op === 'abort-merge' && m === 'POST') return send(res, 200, { ok: await gitx.abortMerge(cwd) });
        if (op === 'conflicts') return send(res, 200, { conflicts: await gitx.conflicts(cwd) });
        if (op === 'stashes') return send(res, 200, { stashes: await gitx.stashList(cwd) });
        if (op === 'stash-push' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.stashPush(cwd, { message: b.message || '', includeUntracked: b.includeUntracked !== false }) });
        if (op === 'stash-show') return send(res, 200, await gitx.stashShow(cwd, b.index || 0, { hash: b.hash || '' }));
        if (op === 'stash-pop' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.stashPop(cwd, b.index || 0, b.hash || '') });
        if (op === 'stash-apply' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.stashApply(cwd, b.index || 0, b.hash || '') });
        if (op === 'stash-drop' && m === 'POST') return send(res, 200, { ok: true, output: await gitx.stashDrop(cwd, b.index || 0, b.hash || '') });
        if (op === 'clone' && m === 'POST') {
          const dest = b.dest ? path.resolve(b.dest.startsWith('~') ? path.join(os.homedir(), b.dest.slice(1)) : b.dest) : path.join(os.homedir(), 'Documents', path.basename(String(b.url || 'repo').replace(/\.git$/i, '')));
          return send(res, 200, { ok: true, ...(await gitx.cloneRepo(b.url, dest, { branch: b.branch || '', ...ghOpts })) });
        }
        if (op === 'repos') return send(res, 200, { repos: await github.listRepos({ q: b.q || '', limit: b.limit || 30 }), auth: await github.authStatus() });
        // A commit message for what is staged, written by the model you used last.
        if (op === 'message' && m === 'POST') {
          // (files: the ones the project panel's commit dialog has ticked, staged or not)
          const diff = (Array.isArray(b.files) ? await filesDiff(cwd, b.files) : await gitx.stagedDiff(cwd)).slice(0, 24000);
          if (!diff.trim()) throw new Error(Array.isArray(b.files) ? 'Those files have no changes.' : 'Nothing is staged yet.');
          const text = await serverLlm(b.model || '', [{ role: 'system', content: 'You write git commit messages. Reply with only the message: a subject line of at most 72 characters in the imperative mood, then (only if it helps) a blank line and a few short lines on what changed and why. No quotes, no code fences.' }, { role: 'user', content: diff }], { maxTokens: 400, timeout: 120000 });
          return send(res, 200, { message: String(text).replace(/^```\w*\n?|\n?```$/g, '').trim() });
        }
        // Pull requests, issues & Actions (the origin remote's GitHub repository).
        const repo = await gitx.githubRepo(cwd);
        if (op === 'github-status') {
          const refresh = b.refresh === '1' || b.refresh === 'true';
          const auth = await github.authStatus(refresh);
          const st = await gitx.status(cwd);
          const currentPr = repo && st.branch && !auth.cliRequired ? await github.forBranch(repo, st.branch, await gitx.headSha(cwd)).catch(() => null) : null;
          return send(res, 200, { auth, repo, branch: st.branch || '', currentPr });
        }
        if ((op.startsWith('prs') || op.startsWith('issues') || op.startsWith('actions')) && !repo) throw new Error('This project has no GitHub origin remote.');
        if (op === 'prs') return send(res, 200, { repo, prs: await github.list(repo, b.state, { filter: b.filter || '', q: b.q || '' }), token: await github.hasToken() });
        if (op === 'prs/branch') {
          const st = await gitx.status(cwd);
          const pr = st.branch ? await github.forBranch(repo, st.branch, await gitx.headSha(cwd)) : null;
          return send(res, 200, { repo, branch: st.branch || '', pr });
        }
        if (op === 'prs/get') return send(res, 200, { repo, pr: await github.get(repo, b.number) });
        if (op === 'prs/brief') {
          const nums = [...new Set(String(b.numbers || '').split(',').map(Number).filter((n) => n > 0))].slice(0, 12);
          const prs = (await Promise.all(nums.map((n) => github.brief(repo, n).catch(() => null)))).filter(Boolean);
          return send(res, 200, { repo, prs });
        }
        if (op === 'prs/comment' && m === 'POST') return send(res, 200, await github.comment(repo, b.number, String(b.body || '').slice(0, 60000)));
        if (op === 'prs/create' && m === 'POST') {
          const st = await gitx.status(cwd);
          const base = b.base || await github.defaultBranch(repo);
          return send(res, 200, await github.create(repo, { title: b.title, body: b.body, head: b.head || st.branch, base, draft: !!b.draft }));
        }
        if (op === 'prs/update' && m === 'POST') return send(res, 200, await github.update(repo, b.number, { title: b.title, body: b.body, state: b.state, base: b.base, draft: typeof b.draft === 'boolean' ? b.draft : undefined }));
        if (op === 'prs/merge' && m === 'POST') return send(res, 200, await github.merge(repo, b.number, { method: b.method || 'squash', commitTitle: b.commitTitle, commitMessage: b.commitMessage, deleteBranch: !!b.deleteBranch }));
        if (op === 'prs/auto-merge' && m === 'POST') return send(res, 200, await github.setAutoMerge(repo, b.number, { enabled: b.enabled !== false, method: b.method || 'SQUASH' }));
        if (op === 'prs/review' && m === 'POST') return send(res, 200, await github.review(repo, b.number, { event: b.event || 'COMMENT', body: b.body || '', comments: Array.isArray(b.comments) ? b.comments : [] }));
        if (op === 'prs/inline-comment' && m === 'POST') return send(res, 200, await github.inlineComment(repo, b.number, { path: b.path, line: b.line, side: b.side, body: b.body, inReplyTo: b.inReplyTo }));
        if (op === 'prs/resolve-thread' && m === 'POST') return send(res, 200, await github.resolveThread(b.threadId, b.resolved !== false));
        if (op === 'issues') return send(res, 200, { repo, issues: await github.listIssues(repo, { state: b.state || 'open', labels: b.labels || '', q: b.q || '', limit: b.limit || 30 }), token: await github.hasToken() });
        if (op === 'issues/get') return send(res, 200, { repo, issue: await github.getIssue(repo, b.number) });
        if (op === 'issues/create' && m === 'POST') return send(res, 200, await github.createIssue(repo, { title: b.title, body: b.body, labels: b.labels || [], assignees: b.assignees || [] }));
        if (op === 'issues/update' && m === 'POST') return send(res, 200, await github.updateIssue(repo, b.number, { title: b.title, body: b.body, state: b.state, labels: b.labels }));
        if (op === 'issues/comment' && m === 'POST') return send(res, 200, await github.commentIssue(repo, b.number, String(b.body || '').slice(0, 60000)));
        if (op === 'actions/workflows') return send(res, 200, { repo, workflows: await github.listWorkflows(repo) });
        if (op === 'actions/runs') return send(res, 200, { repo, runs: await github.listWorkflowRuns(repo, { branch: b.branch || '', status: b.status || '', limit: b.limit || 15 }) });
        if (op === 'actions/jobs') return send(res, 200, { repo, jobs: await github.getWorkflowJobs(repo, b.runId) });
        if (op === 'actions/job-logs') return send(res, 200, { repo, logs: await github.getJobLogs(repo, b.jobId) });
        if (op === 'actions/rerun' && m === 'POST') return send(res, 200, await github.rerunFailedJobs(repo, b.runId));
        if (op === 'actions/trigger' && m === 'POST') return send(res, 200, await github.triggerWorkflow(repo, b.workflowId, b.ref, b.inputs || {}));
        return send(res, 404, { error: 'unknown git action' });
      } catch (e) { return send(res, 200, { error: e.message, ...(e.code ? { code: e.code } : {}), ...(e.ghSetup ? { ghSetup: e.ghSetup } : {}) }); }
    }

    // ---- GitHub auth & CLI status (no workspace required — used by Settings & Setup guide)
    if (p === '/api/github/status' && m === 'GET') {
      const refresh = url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
      try { return send(res, 200, { auth: await github.authStatus(refresh) }); }
      catch (e) { return send(res, 200, { error: e.message }); }
    }

    // Installing GitHub CLI and signing in to it from a chat (public/toolcalls.js askGitHubCli). Only the page asks for these,
    // after the user said yes; models can't reach them. Its own copy, from its GitHub release (lib/codetools.js); the
    // sign-in is gh's own, with a code the user enters at github.com (lib/ghlogin.js).
    if (p === '/api/github/cli/install' && m === 'POST') {
      const r = await installGhCli();
      return send(res, 200, r);
    }
    if (p === '/api/github/cli/login') {
      if (m === 'GET') return send(res, 200, ghLoginStatus());
      if (m === 'DELETE') { stopGhLogin(); return send(res, 200, { ok: true }); }
      if (m === 'POST') {
        const gh = await probeGhCli(true);
        if (gh.token) return send(res, 200, { status: 'done', code: '', url: '', error: '' });
        if (!gh.bin) return send(res, 200, { status: 'failed', code: '', url: '', error: 'GitHub CLI (gh) isn’t installed yet.' });
        return send(res, 200, await startGhLogin({ bin: gh.bin, onDone: () => clearGhCache() }));
      }
    }

    // ---- GitHub PR Watcher API (Auto-Fix CI & Auto-Archive)
    if (p === '/api/github/watch' && m === 'GET') {
      const chatId = url.searchParams.get('chat') || '';
      return send(res, 200, chatId ? { watch: prWatcher.get(chatId) } : { watches: prWatcher.list() });
    }
    if (p === '/api/github/watch' && m === 'POST') {
      const b = await readBody(req);
      try {
        const cwd = b.workspace ? resolveIn(b.workspace, '.') : '';
        const repo = b.repo || (cwd ? await gitx.githubRepo(cwd) : null);
        if (!repo) return send(res, 400, { error: 'No GitHub repository found for this folder' });
        let num = Number(b.number) || 0;
        if (!num && cwd) {
          const st = await gitx.status(cwd);
          const found = await github.forBranch(repo, st.branch, await gitx.headSha(cwd));
          num = found?.number || 0;
        }
        if (!num) return send(res, 400, { error: 'No pull request found for this branch' });
        const w = await prWatcher.watch({ chatId: b.chatId || 'default', workspace: b.workspace || '', repo, number: num, autoFix: !!b.autoFix, autoArchive: !!b.autoArchive });
        return send(res, 200, { ok: true, watch: w });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/github/watch/check' && m === 'POST') {
      const { chatId } = await readBody(req);
      return send(res, 200, { watch: await prWatcher.checkNow(chatId || 'default') });
    }
    if (p === '/api/github/watch/ack' && m === 'POST') {
      const { chatId, upToId } = await readBody(req);
      return send(res, 200, prWatcher.ackEvents(chatId || 'default', upToId || ''));
    }
    const wm = p.match(/^\/api\/github\/watch\/([^/]+)$/);
    if (wm && m === 'DELETE') {
      return send(res, 200, prWatcher.unwatch(decodeURIComponent(wm[1])));
    }
    return false;
  };
}
