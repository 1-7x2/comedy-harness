// Built-in GitHub, Environment, Preview Dev-Server, Desktop Utility & MCP Resource tools for Comedy Harness.
// Wired into server.js via `Object.assign(tools, builtinTools({ ... }))` so both the web/desktop app and CLI
// share the exact same server-side tool implementations and safety checks.
import fs from 'node:fs';
import { prCheckCounts, checksLine } from '../public/checks.js';
import path from 'node:path';
import os from 'node:os';
import * as gitx from './git.js';
import {
  normalizeEnvironment, discoverEnvironments, testEnvironment,
  runSetupScript, findEnvironmentForWorkspace, environmentProcessEnv,
} from './environments.js';
import { VIEWPORT_PRESETS, saveLaunchConfig } from './previewmcp.js';
import { readClipboard, writeClipboard, listWindows, openApplication } from './desktoptools.js';
import { githubSource, forgeSource, hasCi, noteFor } from './ciwait.js';
import { codeTool, createHostCode, inboxTool, readAddress, releaseTool } from './hostcode.js';
import { isProtected } from './sandbox.js';

const clip = (s, n = 40000) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n)}\n…[truncated ${t.length - n} characters]` : t;
};

// Labels as a list or as text ("bug, docs"). Nothing said: undefined, so they stay as they are. "none" takes all off.
export const labelList = (v) => { const l = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => String(x?.name ?? x).trim()).filter(Boolean); return l.length === 1 && /^none$/i.test(l[0]) ? [] : l.length ? l : undefined; };

// The address of a pull request or an issue has its number in it.
const withNumber = (args) => { const n = args.number ? 0 : readAddress(args.repository || args.url)?.number; return n ? { ...args, number: n } : args; };
async function resolveRepo(args, ws, resolveIn) {
  if (args.owner && args.repo) return { owner: String(args.owner).trim(), repo: String(args.repo).trim() };
  if (args.repository && String(args.repository).includes('/')) { // ("owner/repo", or the address of a page of it)
    const at = readAddress(args.repository); if (at?.host && at.host !== 'github.com') throw new Error(`${at.owner}/${at.repo} is on ${at.host}, not on GitHub: use the forge_… tools for it.`);
    if (at) return { owner: at.owner, repo: at.repo };
  }
  const cwd = resolveIn(ws, '.');
  const detected = await gitx.githubRepo(cwd);
  if (!detected) throw new Error('No GitHub repository detected for this folder. Pass owner and repo (or repository: "owner/repo").');
  return detected;
}

export function builtinTools({
  resolveIn,
  github,
  forge = null,
  prWatcher,
  previewMgr,
  browserInteract,
  getSettings,
  saveSettings,
  mcpServers,
  mcpCall,
  notifyDesktop,
  appHelper, // () => the computer helper's call function (lib/computer), for open_application
  windowHelper, // the same for list_windows, on a Mac and on Linux
  mayPull = null, // (image, { ws, ctx }) => may a container's missing image be downloaded? (lib/dockerimages.js)
  termsRecent = null, // (id, { lines, maxChars }) => the Terms pane's recent output (lib/terms.js), read-only
  ciWaiter = null, // lib/ciwait.js: waits until every check of a commit is done
  branchGate = null, // async ({ ws, turn, kind }) => '' or the refusal: an unnamed harness branch, the default branch, or the test gate (server.js, lib/gitflow.js + lib/testgate.js)
}) {
  // For github_code, github_releases and github_inbox (lib/hostcode.js). Anybody may read; whatever changes something, and the inbox,
  // needs the user's sign-in, and says how when it is missing.
  const onGitHub = () => createHostCode('github', (p, o = {}) => github.api(p, { requireCli: (!!o.method && o.method !== 'GET') || /notifications(?:\?|$)/.test(p), ...o }));
  async function onHost(args, ws, { any = false } = {}) {
    const t = await resolveForgeTarget(args, ws).catch((e) => { if (any && !args.repository && !args.forge && !args.remote_url) return { kind: 'github' }; throw e; }); if (t.kind === 'github') return { github: true };
    if (!t.repo && !any) throw new Error(`No ${t.kind} repository detected. Pass repository ("owner/repo" or its address).`); return { host: createHostCode(t.kind, t.provider.api), repo: t.repo, where: t.kind === 'gitlab' ? (t.host && t.host !== 'gitlab.com' ? `GitLab (${t.host})` : 'GitLab') : t.host || 'Forgejo' };
  }
  // The labels, the people and the reviewers of a pull request. -> what to add to the answer
  async function people(repo, n, args) {
    const labels = labelList(args.labels); const assignees = labelList(args.assignees); const reviewers = labelList(args.reviewers); if (!labels && !assignees && !reviewers?.length) return '';
    try { await github.setPeople(repo, n, { labels, assignees, reviewers }); return ` (${[labels && (labels.length ? `labels: ${labels.join(', ')}` : 'no labels'), assignees && (assignees.length ? `given to ${assignees.join(', ')}` : 'given to nobody'), reviewers?.length && `review asked from ${reviewers.join(', ')}`].filter(Boolean).join('; ')})`; } catch (e) { return ` (But the labels, people or reviewers could not be set: ${e.message})`; }
  }
  async function makeRepo(host, args, from) {
    if (from) { const r = await host.fork(from, { org: args.org }); return `Forked ${from.owner}/${from.repo}: ${r.name}\n${r.url}\nClone it with ${r.clone} (it can take a few seconds until everything is there).`; }
    const said = String(args.name || args.repository || '').trim().replace(/\.git$/i, ''); if (!said) throw new Error('name is required for action="create": what the new repository is called.'); const org = args.org || (said.includes('/') ? said.split('/').slice(0, -1).join('/') : ''); const isPrivate = args.private !== false;
    const r = await host.createRepo({ name: said.split('/').at(-1), org, about: args.description || '', isPrivate, readme: !!args.readme }); return `Created ${r.name} (${isPrivate ? 'private: only the user sees it' : 'public: everybody sees it'}).\n${r.url}\nPut a project there: git remote add origin ${r.clone}, then git push -u origin <branch>.`;
  }
  // A file that is published with a release: it has to be there, and a key or a .env is never sent.
  const fileToSend = (ws) => async (given) => {
    const full = resolveIn(ws, given); if (isProtected(full)) throw new Error(`${given} looks like a secret (keys, passwords, .env): it is not published.`); const s = await fs.promises.stat(full).catch(() => null); if (!s?.isFile()) throw new Error(`There is no file ${given}.`); if (s.size > 1.9 * 1024 ** 3) throw new Error(`${given} is too big to send from here (${(s.size / 1024 ** 3).toFixed(1)} GB).`);
    return { bytes: await fs.promises.readFile(full), name: path.basename(full) };
  };
  async function resolveForgeTarget(args = {}, ws) {
    if (!forge) throw new Error('Multi-forge manager is not configured.');
    const at = readAddress(args.repository); if (at?.host) args = { ...args, repository: `${at.owner}/${at.repo}`, remote_url: args.remote_url || `https://${at.host}/${at.owner}/${at.repo}` };
    const cwd = ws && fs.existsSync(ws) ? resolveIn(ws, '.') : '';
    const detected = await forge.detect(cwd, {
      url: args.remote_url || '',
      kind: args.forge || '',
      baseUrl: args.base_url || '',
    });
    if (!detected?.provider) {
      throw new Error('No supported Git forge remote (GitHub, GitLab, Gitea/Forgejo) detected for this folder. Pass remote_url or forge + repository.');
    }
    let repo = detected.repo;
    if (args.owner && args.repo) {
      const owner = String(args.owner).trim();
      const name = String(args.repo).trim();
      repo = { owner, repo: name, projectPath: `${owner}/${name}`, host: detected.host, kind: detected.kind };
    } else if (args.repository && String(args.repository).includes('/')) {
      const segs = String(args.repository).trim().replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
      if (segs.length >= 2) {
        const name = segs.at(-1);
        const owner = segs.slice(0, -1).join('/');
        repo = { owner, repo: name, projectPath: `${owner}/${name}`, host: detected.host, kind: detected.kind };
      }
    }
    return { ...detected, repo };
  }

  // The line under a call that started CI: what waits for the result (public/turnloop.js sees to it that a turn does).
  // Not in a project without CI; when the call was about another repository, nobody knows, and the wait finds out.
  const ciLine = (tool, repo, ask, ws, args = {}) => {
    if (!ciWaiter) return '';
    const elsewhere = (args.repository && String(args.repository).includes('/')) || (args.owner && args.repo);
    if (!elsewhere && ws && fs.existsSync(ws) && !hasCi(resolveIn(ws, '.'))) return '';
    return `\n${noteFor({ tool, ask: { repository: repo.projectPath || `${repo.owner}/${repo.repo}`, ...ask } })}`;
  };
  const waitArgs = (args) => ({
    ...(args.owner && args.repo ? { repository: `${args.owner}/${args.repo}` } : {}),
    ...Object.fromEntries(['repository', 'number', 'ref', 'branch', 'run_id', 'forge'].filter((k) => args[k]).map((k) => [k, args[k]])),
  });
  const folderOf = (ws) => (ws && fs.existsSync(ws) ? resolveIn(ws, '.') : '');

  return {
    // ---------------------------------------------------------------- GitHub PRs
    async github_prs(args = {}, ws, ctx) {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'status') {
        const auth = await github.authStatus();
        let repo = null; let branch = ''; let pr = null;
        if (ws && fs.existsSync(ws)) {
          const cwd = resolveIn(ws, '.');
          repo = await gitx.githubRepo(cwd);
          const st = await gitx.status(cwd);
          branch = st.branch || '';
          if (repo && branch) pr = await github.forBranch(repo, branch, await gitx.headSha(cwd)).catch(() => null);
        }
        return JSON.stringify({ auth, repo, branch, currentPr: pr }, null, 2);
      }
      const repo = await resolveRepo(args, ws, resolveIn);
      if (action === 'list') {
        const prs = await github.list(repo, args.state || 'open', { filter: args.filter || '', q: args.q || '' });
        if (!prs.length) return `No ${args.state || 'open'} pull requests in ${repo.owner}/${repo.repo}.`;
        return clip(`${repo.owner}/${repo.repo} pull requests (${prs.length}):\n` + prs.map((p) => `#${p.number} [${p.state}${p.draft ? ', draft' : ''}] ${p.title} (${p.head ? `${p.head} -> ${p.base}, ` : ''}by ${p.author}) ${p.url}`).join('\n'));
      }
      if (action === 'for_branch') {
        const cwd = resolveIn(ws, '.');
        const st = await gitx.status(cwd);
        const branch = args.branch || st.branch || '';
        const pr = await github.forBranch(repo, branch, await gitx.headSha(cwd));
        return pr ? JSON.stringify(pr, null, 2) : `No pull request found for branch "${branch}" in ${repo.owner}/${repo.repo}.`;
      }
      if (action === 'get') {
        if (!args.number) throw new Error('number is required for action="get".');
        const pr = await github.get(repo, args.number);
        const lines = [
          `PR #${pr.number}: ${pr.title}`,
          `State: ${pr.state}${pr.draft ? ' (draft)' : ''} | ${pr.head} -> ${pr.base} | Author: ${pr.author} | +${pr.additions} -${pr.deletions} (${pr.changedFiles} files)`,
          `Mergeable: ${pr.mergeable ?? 'unknown'} (${pr.mergeableState || 'n/a'}) | Review: ${pr.reviewDecision || 'none'} | Auto-merge: ${pr.autoMerge?.enabled ? `on (${pr.autoMerge.method})` : 'off'}`,
          `URL: ${pr.url}`,
        ];
        if (pr.checks.length) {
          lines.push('\nChecks:');
          for (const c of pr.checks) lines.push(`- ${c.name}: ${c.state}${c.details ? `: ${c.details}` : ''}`);
        }
        if (pr.body) lines.push(`\nDescription:\n${pr.body.slice(0, 4000)}`);
        if (pr.files.length) {
          lines.push(`\nFiles (${pr.files.length}):`);
          for (const f of pr.files.slice(0, 40)) lines.push(`- ${f.path} (${f.status}, +${f.additions}/-${f.deletions})`);
        }
        if (pr.reviewThreads?.length) {
          lines.push(`\nReview Threads (${pr.reviewThreads.length}):`);
          for (const t of pr.reviewThreads.slice(0, 20)) {
            lines.push(`- [${t.isResolved ? 'resolved' : 'unresolved'}] id=${t.id} ${t.path}:${t.line ?? '?'}`);
            for (const c of t.comments) lines.push(`    ${c.author} (id=${c.id}): ${c.body.slice(0, 300)}`);
          }
        }
        if (pr.comments.length) {
          lines.push(`\nComments (${pr.comments.length}):`);
          for (const c of pr.comments.slice(-15)) lines.push(`- ${c.author}: ${c.body.slice(0, 400)}`);
        }
        return clip(lines.join('\n'));
      }
      if (action === 'create') {
        if (!args.title) throw new Error('title is required for action="create".');
        if (branchGate) { const why = await branchGate({ ws, turn: ctx?.turn, kind: 'pr' }); if (why) throw new Error(why); }
        const cwd = resolveIn(ws, '.');
        const st = await gitx.status(cwd);
        const head = args.head || st.branch;
        if (!head) throw new Error('head branch could not be determined.');
        const base = args.base || await github.defaultBranch(repo);
        const r = await github.create(repo, { title: args.title, body: args.body || '', head, base, draft: !!args.draft });
        const extra = await people(repo, r.number, args);
        return `Created ${r.draft ? 'draft ' : ''}PR #${r.number}: ${r.url}${extra}${ciLine('github_checks', repo, { number: r.number }, ws, args)}`;
      }
      if (action === 'update') {
        if (!args.number) throw new Error('number is required for action="update".');
        await github.update(repo, args.number, { title: args.title, body: args.body, state: args.state, base: args.base, draft: typeof args.draft === 'boolean' ? args.draft : undefined });
        return `Updated PR #${args.number}.${await people(repo, args.number, args)}`;
      }
      if (action === 'merge') {
        if (!args.number) throw new Error('number is required for action="merge".');
        const r = await github.merge(repo, args.number, { method: args.method || 'squash', commitTitle: args.commit_title, commitMessage: args.commit_message, deleteBranch: !!args.delete_branch });
        return `Merged PR #${args.number} (${args.method || 'squash'}): ${r.message}${r.sha ? ` [${r.sha.slice(0, 7)}]${ciLine('github_checks', repo, { ref: r.sha.slice(0, 12) }, ws, args)}` : ''}`;
      }
      if (action === 'auto_merge') {
        if (!args.number) throw new Error('number is required for action="auto_merge".');
        const enabled = args.enabled !== false;
        const r = await github.setAutoMerge(repo, args.number, { enabled, method: args.method || 'SQUASH' });
        return `${r.enabled ? 'Enabled' : 'Disabled'} auto-merge on PR #${args.number}${r.enabled ? ` (${r.method})` : ''}.`;
      }
      if (action === 'comment') {
        if (!args.number || !args.body) throw new Error('number and body are required for action="comment".');
        const r = await github.comment(repo, args.number, args.body);
        return `Posted comment on PR #${args.number}: ${r.url}`;
      }
      if (action === 'review') {
        if (!args.number) throw new Error('number is required for action="review".');
        const r = await github.review(repo, args.number, { event: args.event || 'COMMENT', body: args.body || '', comments: Array.isArray(args.comments) ? args.comments : [] });
        return `Submitted PR #${args.number} review (${r.state}): ${r.url}`;
      }
      if (action === 'inline_comment') {
        if (!args.number || !args.body) throw new Error('number and body are required for action="inline_comment".');
        const r = await github.inlineComment(repo, args.number, { path: args.path, line: args.line, side: args.side, body: args.body, inReplyTo: args.in_reply_to });
        return `Posted inline review comment on PR #${args.number}: ${r.url}`;
      }
      if (action === 'resolve_thread') {
        if (!args.thread_id) throw new Error('thread_id is required for action="resolve_thread".');
        const r = await github.resolveThread(args.thread_id, args.resolved !== false);
        return `${r.isResolved ? 'Resolved' : 'Unresolved'} review thread ${r.id}.`;
      }
      if (action === 'checkout') {
        if (!args.number) throw new Error('number is required for action="checkout".');
        const branch = await gitx.checkoutPr(resolveIn(ws, '.'), args.number, { useGhCli: getSettings().githubUseCli !== false });
        return `Checked out PR #${args.number} as local branch ${branch}.`;
      }
      throw new Error(`Unknown github_prs action "${action}". Use status, list, for_branch, get, create, update, merge, auto_merge, comment, review, inline_comment, resolve_thread, or checkout.`);
    },

    // ---------------------------------------------------------------- a repository read from outside, its releases, what is waiting
    // (an address on another host: its own tools answer, whichever of the two was called)
    async github_code(args = {}, ws) { const at = readAddress(args.repository); if (at?.host && at.host !== 'github.com') return this.forge_code(args, ws); const a = at?.host ? { ...at, ...args } : args; return codeTool(onGitHub(), await resolveRepo(args, ws, resolveIn), a, { where: 'GitHub' }); },
    async github_releases(args = {}, ws) { const at = readAddress(args.repository); if (at?.host && at.host !== 'github.com') return this.forge_releases(args, ws); return releaseTool(onGitHub(), await resolveRepo(args, ws, resolveIn), at?.tag && !args.tag ? { ...args, tag: at.tag } : args, { readFile: fileToSend(ws) }); },
    async github_inbox(args = {}, ws) { return inboxTool(onGitHub(), args.repository ? await resolveRepo(args, ws, resolveIn) : null, args, { where: 'GitHub' }); },
    async forge_code(args = {}, ws) { const t = await onHost(args, ws); const at = readAddress(args.repository); return t.github ? this.github_code(args, ws) : codeTool(t.host, t.repo, at?.host ? { ...at, ...args } : args, { name: 'forge_code', where: t.where }); },
    async forge_releases(args = {}, ws) { const t = await onHost(args, ws); const at = readAddress(args.repository); return t.github ? this.github_releases(args, ws) : releaseTool(t.host, t.repo, at?.tag && !args.tag ? { ...args, tag: at.tag } : args, { name: 'forge_releases', readFile: fileToSend(ws) }); },
    async forge_inbox(args = {}, ws) { const t = await onHost(args, ws, { any: true }); return t.github ? this.github_inbox(args, ws) : inboxTool(t.host, args.repository ? t.repo : null, args, { name: 'forge_inbox', where: t.where }); },

    // ---------------------------------------------------------------- GitHub Issues
    async github_issues(args = {}, ws) {
      const repo = await resolveRepo(args, ws, resolveIn); args = withNumber(args);
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const items = await github.listIssues(repo, { state: args.state || 'open', labels: args.labels || '', q: args.q || '', limit: args.limit });
        if (!items.length) return `No ${args.state || 'open'} issues in ${repo.owner}/${repo.repo}.`;
        return clip(`${repo.owner}/${repo.repo} issues (${items.length}):\n` + items.map((i) => `#${i.number} [${i.state}] ${i.title}${i.labels.length ? ` (${i.labels.join(', ')})` : ''}, by ${i.author} ${i.url}`).join('\n'));
      }
      if (action === 'get') {
        if (!args.number) throw new Error('number is required for action="get".');
        const i = await github.getIssue(repo, args.number);
        const lines = [
          `Issue #${i.number}: ${i.title}`,
          `State: ${i.state} | Author: ${i.author}${i.labels.length ? ` | Labels: ${i.labels.join(', ')}` : ''}`,
          `URL: ${i.url}`,
          '',
          i.body || '(no description)',
        ];
        if (i.comments.length) {
          lines.push(`\nComments (${i.comments.length}):`);
          for (const c of i.comments) lines.push(`- ${c.author}: ${c.body.slice(0, 600)}`);
        }
        return clip(lines.join('\n'));
      }
      if (action === 'create') {
        if (!args.title) throw new Error('title is required for action="create".');
        const labels = labelList(args.labels) || [];
        const r = await github.createIssue(repo, { title: args.title, body: args.body || '', labels, assignees: labelList(args.assignees) || [] });
        return `Created issue #${r.number}: ${r.url}`;
      }
      if (action === 'update') {
        if (!args.number) throw new Error('number is required for action="update".');
        const r = await github.updateIssue(repo, args.number, { title: args.title, body: args.body, state: args.state, labels: labelList(args.labels) });
        if (args.assignees !== undefined) await github.setPeople(repo, args.number, { assignees: labelList(args.assignees) || [] });
        return `Updated issue #${r.number} (${r.state}): ${r.url}`;
      }
      if (action === 'comment') {
        if (!args.number || !args.body) throw new Error('number and body are required for action="comment".');
        const r = await github.commentIssue(repo, args.number, args.body);
        return `Commented on issue #${args.number}: ${r.url}`;
      }
      if (action === 'labels') { const list = await onGitHub().labels(repo); return list.length ? `Labels of ${repo.owner}/${repo.repo}:\n${list.map((l) => `- ${l.name}${l.about ? `: ${l.about}` : ''}`).join('\n')}` : 'This repository has no labels.'; }
      throw new Error(`Unknown github_issues action "${action}". Use list, get, create, update, comment, or labels.`);
    },

    // ---------------------------------------------------------------- GitHub CI Checks & Workflows
    async github_checks(args = {}, ws, ctx) {
      const repo = await resolveRepo(args, ws, resolveIn);
      const action = String(args.action || 'pr_checks').toLowerCase();
      if (action === 'pr_checks') {
        let num = Number(args.number) || 0;
        if (!num && ws && fs.existsSync(ws)) {
          const cwd = resolveIn(ws, '.');
          const st = await gitx.status(cwd);
          const found = await github.forBranch(repo, st.branch, await gitx.headSha(cwd));
          num = found?.number || 0;
        }
        if (!num) throw new Error('Pass a PR number, or switch to a branch with an open PR.');
        const pr = await github.get(repo, num);
        if (!pr.checks.length) return `PR #${num} has no CI check runs reported yet.`;
        return clip(`Checks for PR #${num} (${pr.head}): ${checksLine(prCheckCounts(pr.checks))}\n` + pr.checks.map((c) => `- [${c.state}] ${c.name}${c.details ? `: ${c.details}` : ''}${c.url ? ` (${c.url})` : ''}`).join('\n'));
      }
      if (action === 'workflows') {
        const wfs = await github.listWorkflows(repo);
        return wfs.length ? wfs.map((w) => `- ${w.name} (id=${w.id}, ${w.state}, ${w.path})`).join('\n') : 'No GitHub Actions workflows found.';
      }
      if (action === 'runs') {
        const runs = await github.listWorkflowRuns(repo, { branch: args.branch || '', status: args.status || '', limit: args.limit || 15 });
        return runs.length
          ? runs.map((r) => `- run_id=${r.id} [${r.conclusion || r.status}] ${r.name} on ${r.branch} (${r.sha}, ${r.event}) ${r.url}`).join('\n')
          : 'No workflow runs found.';
      }
      if (action === 'jobs') {
        if (!args.run_id) throw new Error('run_id is required for action="jobs".');
        const jobs = await github.getWorkflowJobs(repo, args.run_id);
        return jobs.length
          ? jobs.map((j) => `- job_id=${j.id} [${j.conclusion || j.status}] ${j.name}${j.steps.length ? ` (failed/active steps: ${j.steps.map((s) => s.name).join(', ')})` : ''}`).join('\n')
          : 'No jobs found for that run.';
      }
      if (action === 'job_logs') {
        if (!args.job_id) throw new Error('job_id is required for action="job_logs".');
        const text = await github.getJobLogs(repo, args.job_id);
        return clip(`Logs for job ${args.job_id}:\n${text}`, 26000);
      }
      // Waits until every check is done (lib/ciwait.js): a pull request, a commit or branch, a run, or this folder's commit.
      if (action === 'wait') {
        const source = await githubSource({ github, gitx, repo, args, cwd: folderOf(ws) });
        const chat = ctx?.sessionId || 'default';
        prWatcher?.waited?.(chat, source.sha); // watching with Auto-Fix CI on must not ask for the same failure again
        const out = await ciWaiter.wait(source, { sessionId: ctx?.sessionId, signal: ctx?.signal, tool: 'github_checks', ask: waitArgs(args) });
        prWatcher?.waited?.(chat, out.meta.ci.outcome === 'user' ? '' : out.meta.ci.sha);
        return out;
      }
      if (action === 'cancel') { if (!args.run_id) throw new Error('run_id is required for action="cancel" (from action runs).'); await onGitHub().cancelRun(repo, args.run_id); return `The run ${args.run_id} is being stopped.`; }
      if (action === 'rerun_failed') {
        if (!args.run_id) throw new Error('run_id is required for action="rerun_failed".');
        const before = await github.runInfo?.(repo, args.run_id).catch(() => null);
        await github.rerunFailedJobs(repo, args.run_id);
        // GitHub answers before the new attempt is there: waiting right now would read the old result again.
        for (let i = 0; before && i < 10; i++) {
          const r = await github.runInfo(repo, args.run_id).catch(() => null);
          if (!r || r.attempt > before.attempt || r.status !== 'completed') break;
          await new Promise((ok) => setTimeout(ok, 1500));
        }
        return `Triggered rerun of failed jobs for workflow run ${args.run_id}.${ciLine('github_checks', repo, { run_id: Number(args.run_id) }, '', args)}`;
      }
      if (action === 'trigger') {
        if (!args.workflow_id || !args.ref) throw new Error('workflow_id and ref are required for action="trigger".');
        await github.triggerWorkflow(repo, args.workflow_id, args.ref, args.inputs || {});
        if (ciWaiter) await new Promise((ok) => setTimeout(ok, 3000)); // GitHub lists the new run a moment later: a wait before that would read the old ones
        return `Triggered workflow ${args.workflow_id} on ${args.ref}.${ciLine('github_checks', repo, { ref: String(args.ref) }, '', args)}`;
      }
      throw new Error(`Unknown github_checks action "${action}". Use wait, pr_checks, workflows, runs, jobs, job_logs, rerun_failed, cancel, or trigger.`);
    },

    // ---------------------------------------------------------------- GitHub PR Watcher / Auto-Fix CI
    async github_watch_pr(args = {}, ws, ctx) {
      const chatId = ctx?.sessionId || 'default';
      const action = String(args.action || 'status').toLowerCase();
      if (action === 'status') {
        const w = prWatcher.get(chatId);
        return w ? JSON.stringify(w, null, 2) : 'No pull request is currently being watched in this chat.';
      }
      if (action === 'unwatch') {
        prWatcher.unwatch(chatId);
        return { text: 'Stopped watching the pull request for this chat.', meta: { prWatch: null } };
      }
      if (action === 'check_now') {
        const w = await prWatcher.checkNow(chatId);
        return w ? { text: JSON.stringify(w, null, 2), meta: { prWatch: w } } : 'No pull request is currently being watched in this chat.';
      }
      if (action === 'watch') {
        const repo = await resolveRepo(args, ws, resolveIn);
        let num = Number(args.number) || 0;
        if (!num && ws && fs.existsSync(ws)) {
          const cwd = resolveIn(ws, '.');
          const st = await gitx.status(cwd);
          const found = await github.forBranch(repo, st.branch, await gitx.headSha(cwd));
          num = found?.number || 0;
        }
        if (!num) throw new Error('Pass a PR number, or switch to a branch with an open PR.');
        const w = await prWatcher.watch({
          chatId,
          workspace: ws || '',
          repo,
          number: num,
          autoFix: !!args.auto_fix,
          autoArchive: !!args.auto_archive,
        });
        return {
          text: `Watching PR #${w.number} (${repo.owner}/${repo.repo}): state ${w.state}, checks: ${w.checks.overall} (${w.checks.passed} passed, ${w.checks.failed} failed, ${w.checks.pending} pending), auto-fix: ${w.autoFix ? 'on' : 'off'}, auto-archive: ${w.autoArchive ? 'on' : 'off'}.`,
          meta: { prWatch: w },
        };
      }
      throw new Error(`Unknown github_watch_pr action "${action}". Use watch, unwatch, status, or check_now.`);
    },

    // ---------------------------------------------------------------- GitHub Repos & Clone
    async github_repos(args = {}, ws) {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list' || action === 'search') {
        const repos = await github.listRepos({ q: args.q || '', limit: args.limit || 25 });
        return repos.length
          ? repos.map((r) => `- ${r.fullName}${r.private ? ' [private]' : ''} (${r.defaultBranch}) ${r.cloneUrl}${r.description ? `: ${r.description.slice(0, 100)}` : ''}`).join('\n')
          : 'No repositories found.';
      }
      if (action === 'clone') {
        const url = String(args.url || (args.repository ? `https://github.com/${args.repository}.git` : '')).trim();
        if (!url) throw new Error('url or repository ("owner/repo") is required for action="clone".');
        const name = path.basename(url.replace(/\.git$/i, '')) || 'repo';
        const dest = args.dest ? path.resolve(args.dest.startsWith('~') ? path.join(os.homedir(), args.dest.slice(1)) : args.dest) : path.join(ws && fs.existsSync(ws) ? path.dirname(ws) : path.join(os.homedir(), 'Documents'), name);
        const r = await gitx.cloneRepo(url, dest, { branch: args.branch || '', useGhCli: getSettings().githubUseCli !== false });
        return `Cloned ${url} into ${r.path}.`;
      }
      if (action === 'create' || action === 'fork') return makeRepo(onGitHub(), args, action === 'fork' ? await resolveRepo(args, ws, resolveIn) : null);
      throw new Error(`Unknown github_repos action "${action}". Use list, search, clone, create, or fork.`);
    },

    // ---------------------------------------------------------------- Multi-Forge tools (GitHub, GitLab, Gitea/Forgejo)
    async forge_prs(args = {}, ws, ctx) {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'status') {
        const st = forge ? await forge.status(ws && fs.existsSync(ws) ? resolveIn(ws, '.') : '') : null;
        return JSON.stringify(st || { detected: null }, null, 2);
      }
      const target = await resolveForgeTarget(args, ws);
      if (target.kind === 'github') return this.github_prs(args, ws, ctx);
      const { provider, repo, kind } = target;
      if (!repo) throw new Error(`No ${kind} repository detected. Pass repository ("owner/repo").`);
      const label = kind === 'gitlab' ? 'merge requests' : 'pull requests';
      const itemLabel = kind === 'gitlab' ? 'MR' : 'PR';
      if (action === 'list') {
        const prs = await provider.listPrs(repo, args.state || 'open', { filter: args.filter || '', q: args.q || '' });
        if (!prs.length) return `No ${args.state || 'open'} ${label} in ${repo.projectPath} (${kind}).`;
        return clip(`${repo.projectPath} (${kind}) ${label} (${prs.length}):\n` + prs.map((p) => `#${p.number} [${p.state}${p.draft ? ', draft' : ''}] ${p.title} (${p.head ? `${p.head} -> ${p.base}, ` : ''}by ${p.author}) ${p.url}`).join('\n'));
      }
      if (action === 'for_branch') {
        const cwd = resolveIn(ws, '.');
        const st = await gitx.status(cwd);
        const branch = args.branch || st.branch || '';
        const pr = await provider.forBranch(repo, branch, await gitx.headSha(cwd));
        return pr ? JSON.stringify(pr, null, 2) : `No ${itemLabel} found for branch "${branch}" in ${repo.projectPath}.`;
      }
      if (action === 'get') {
        if (!args.number) throw new Error('number is required for action="get".');
        const pr = await provider.getPr(repo, args.number);
        const lines = [
          `${itemLabel} #${pr.number} (${kind}): ${pr.title}`,
          `State: ${pr.state}${pr.draft ? ' (draft)' : ''} | ${pr.head} -> ${pr.base} | Author: ${pr.author}`,
          `URL: ${pr.url}`,
        ];
        if (pr.checks?.length) {
          lines.push('\nChecks:');
          for (const c of pr.checks) lines.push(`- ${c.name}: ${c.state}${c.details ? `: ${c.details}` : ''}`);
        }
        if (pr.body) lines.push(`\nDescription:\n${pr.body.slice(0, 4000)}`);
        if (pr.files?.length) {
          lines.push(`\nFiles (${pr.files.length}):`);
          for (const f of pr.files.slice(0, 40)) lines.push(`- ${f.path} (${f.status})`);
        }
        if (pr.comments?.length) {
          lines.push(`\nComments (${pr.comments.length}):`);
          for (const c of pr.comments.slice(-15)) lines.push(`- ${c.author}: ${c.body.slice(0, 400)}`);
        }
        return clip(lines.join('\n'));
      }
      if (action === 'create') {
        if (!args.title) throw new Error('title is required for action="create".');
        if (branchGate) { const why = await branchGate({ ws, turn: ctx?.turn, kind: 'pr' }); if (why) throw new Error(why); }
        const cwd = resolveIn(ws, '.');
        const st = await gitx.status(cwd);
        const head = args.head || st.branch;
        if (!head) throw new Error('head branch could not be determined.');
        const base = args.base || await provider.defaultBranch(repo);
        const r = await provider.createPr(repo, { title: args.title, body: args.body || '', head, base, draft: !!args.draft });
        return `Created ${r.draft ? 'draft ' : ''}${itemLabel} #${r.number}: ${r.url}${ciLine('forge_checks', repo, { number: r.number }, ws, args)}`;
      }
      if (action === 'update') {
        if (!args.number) throw new Error('number is required for action="update".');
        await provider.updatePr(repo, args.number, { title: args.title, body: args.body, state: args.state, base: args.base });
        return `Updated ${itemLabel} #${args.number}.`;
      }
      if (action === 'merge') {
        if (!args.number) throw new Error('number is required for action="merge".');
        const r = await provider.mergePr(repo, args.number, { method: args.method || 'squash', commitTitle: args.commit_title, commitMessage: args.commit_message, deleteBranch: !!args.delete_branch });
        return `Merged ${itemLabel} #${args.number}: ${r.message}`;
      }
      if (action === 'comment') {
        if (!args.number || !args.body) throw new Error('number and body are required for action="comment".');
        const r = await provider.commentPr(repo, args.number, args.body);
        return `Posted comment on ${itemLabel} #${args.number}${r.url ? `: ${r.url}` : '.'}`;
      }
      if (action === 'review') {
        if (!args.number) throw new Error('number is required for action="review".');
        const r = await provider.reviewPr(repo, args.number, { event: args.event || 'COMMENT', body: args.body || '' });
        return `Submitted ${itemLabel} #${args.number} review (${r.state}).`;
      }
      throw new Error(`Unknown forge_prs action "${action}".`);
    },

    async forge_issues(args = {}, ws) {
      const target = await resolveForgeTarget(args, ws);
      if (target.kind === 'github') return this.github_issues(args, ws);
      const { provider, repo, kind } = target;
      if (!repo) throw new Error(`No ${kind} repository detected. Pass repository ("owner/repo").`);
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        const items = await provider.listIssues(repo, { state: args.state || 'open', labels: args.labels || '', q: args.q || '', limit: args.limit });
        if (!items.length) return `No ${args.state || 'open'} issues in ${repo.projectPath} (${kind}).`;
        return clip(`${repo.projectPath} (${kind}) issues (${items.length}):\n` + items.map((i) => `#${i.number} [${i.state}] ${i.title}${i.labels.length ? ` (${i.labels.join(', ')})` : ''}, by ${i.author} ${i.url}`).join('\n'));
      }
      if (action === 'get') {
        if (!args.number) throw new Error('number is required for action="get".');
        const i = await provider.getIssue(repo, args.number);
        const lines = [`Issue #${i.number} (${kind}): ${i.title}`, `State: ${i.state} | Author: ${i.author}`, `URL: ${i.url}`, '', i.body || '(no description)'];
        if (i.comments?.length) {
          lines.push(`\nComments (${i.comments.length}):`);
          for (const c of i.comments) lines.push(`- ${c.author}: ${c.body.slice(0, 600)}`);
        }
        return clip(lines.join('\n'));
      }
      if (action === 'create') {
        if (!args.title) throw new Error('title is required for action="create".');
        const labels = labelList(args.labels) || [];
        const r = await provider.createIssue(repo, { title: args.title, body: args.body || '', labels });
        return `Created issue #${r.number}: ${r.url}`;
      }
      if (action === 'update') {
        if (!args.number) throw new Error('number is required for action="update".');
        const r = await provider.updateIssue(repo, args.number, { title: args.title, body: args.body, state: args.state, labels: labelList(args.labels) });
        return `Updated issue #${r.number} (${r.state}): ${r.url}`;
      }
      if (action === 'comment') {
        if (!args.number || !args.body) throw new Error('number and body are required for action="comment".');
        const r = await provider.commentIssue(repo, args.number, args.body);
        return `Commented on issue #${args.number}${r.url ? `: ${r.url}` : '.'}`;
      }
      if (action === 'labels') { const list = await createHostCode(kind, provider.api).labels(repo); return list.length ? `Labels of ${repo.owner}/${repo.repo}:\n${list.map((l) => `- ${l.name}${l.about ? `: ${l.about}` : ''}`).join('\n')}` : 'This repository has no labels.'; }
      throw new Error(`Unknown forge_issues action "${action}".`);
    },

    async forge_checks(args = {}, ws, ctx) {
      const target = await resolveForgeTarget(args, ws);
      if (target.kind === 'github') return this.github_checks(args, ws, ctx);
      const { provider, repo, kind } = target;
      if (!repo) throw new Error(`No ${kind} repository detected.`);
      const action = String(args.action || 'pr_checks').toLowerCase();
      if (action === 'pr_checks') {
        if (!args.number) throw new Error('number is required for action="pr_checks".');
        const checks = await provider.listChecks(repo, args.number);
        if (!checks.length) return `No CI checks reported for #${args.number} (${kind}).`;
        return clip(`Checks for #${args.number} (${kind}): ${checksLine(prCheckCounts(checks))}\n` + checks.map((c) => `- [${c.state}] ${c.name}${c.details ? `: ${c.details}` : ''}${c.url ? ` (${c.url})` : ''}`).join('\n'));
      }
      if (action === 'runs') {
        const runs = await provider.listWorkflowRuns(repo, { branch: args.branch || '', status: args.status || '', limit: args.limit || 15 });
        return runs.length
          ? runs.map((r) => `- id=${r.id} [${r.conclusion || r.status}] ${r.name} on ${r.branch} (${r.sha}) ${r.url}`).join('\n')
          : `No CI runs found on ${kind}.`;
      }
      if (action === 'wait') {
        if (!provider.ciState) throw new Error(`Waiting for CI is not possible on ${kind}.`);
        const source = await forgeSource({ provider, gitx, repo, args, cwd: folderOf(ws) });
        return ciWaiter.wait(source, { sessionId: ctx?.sessionId, signal: ctx?.signal, tool: 'forge_checks', ask: waitArgs(args) });
      }
      if (action === 'job_logs' && provider.getJobLogs) {
        if (!args.job_id) throw new Error('job_id is required for action="job_logs".');
        const text = String(await provider.getJobLogs(repo, args.job_id));
        return clip(`Logs for job ${args.job_id}:\n${text.length > 24000 ? `…[earlier log lines omitted]\n${text.slice(-24000)}` : text}`, 26000);
      }
      if (action === 'cancel' && createHostCode(kind, provider.api).cancelRun) { if (!args.run_id) throw new Error('run_id is required for action="cancel" (from action runs).'); await createHostCode(kind, provider.api).cancelRun(repo, args.run_id); return `The run ${args.run_id} is being stopped.`; }
      if (action === 'rerun_failed' && provider.rerunFailedJobs) {
        if (!args.run_id) throw new Error('run_id is required for action="rerun_failed".');
        await provider.rerunFailedJobs(repo, args.run_id);
        return `Triggered rerun of failed jobs for pipeline ${args.run_id}.${ciLine('forge_checks', repo, waitArgs({ ...args, run_id: 0 }), '', args)}`;
      }
      throw new Error(`Unknown forge_checks action "${action}" for ${kind}. Use ${['wait', 'pr_checks', 'runs', ...(provider.rerunFailedJobs ? ['job_logs', 'rerun_failed', 'cancel'] : [])].join(', ')}.`);
    },

    async forge_repos(args = {}, ws) {
      const target = await resolveForgeTarget(args, ws).catch(() => null);
      if (!target || target.kind === 'github') return this.github_repos(args, ws);
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list' || action === 'search') {
        const repos = await target.provider.listRepos({ q: args.q || '', limit: args.limit || 25 });
        return repos.length
          ? repos.map((r) => `- ${r.fullName}${r.private ? ' [private]' : ''} (${r.defaultBranch}) ${r.cloneUrl}${r.description ? `: ${r.description.slice(0, 100)}` : ''}`).join('\n')
          : 'No repositories found.';
      }
      if (action === 'clone') return this.github_repos(args, ws);
      if (action === 'create' || action === 'fork') return makeRepo(createHostCode(target.kind, target.provider.api), args, action === 'fork' ? target.repo : null);
      throw new Error(`Unknown forge_repos action "${action}". Use list, search, clone, create, or fork.`);
    },

    // ---------------------------------------------------------------- Environments Manager Tool
    async manage_environment(args = {}, ws, ctx) {
      const settings = getSettings();
      const action = String(args.action || 'list').toLowerCase();
      settings.environments ||= [];
      if (action === 'list') {
        const list = settings.environments.filter((e) => !e.archived).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)); // pinned first
        if (!list.length) return 'No saved environments yet. Use action="discover" to detect SSH hosts, WSL distros and Git info, or action="create" to add one.';
        return list.map((e) => `- ${e.id}: ${e.name} [${e.type}]${settings.defaultEnvironmentId === e.id ? ' (default)' : ''} -> ${e.workspace || '(no path)'}${e.setupScript ? ' · has setup script' : ''}${Object.keys(e.envVars || {}).length ? ` · ${Object.keys(e.envVars).length} env var(s)` : ''}`).join('\n');
      }
      if (action === 'get') {
        const e = settings.environments.find((x) => x.id === args.id || x.name.toLowerCase() === String(args.name || '').toLowerCase());
        if (!e) throw new Error('Environment not found.');
        return JSON.stringify(e, null, 2);
      }
      if (action === 'discover') {
        const d = await discoverEnvironments(ws || '');
        return JSON.stringify(d, null, 2);
      }
      if (action === 'create') {
        const env = normalizeEnvironment({
          name: args.name, type: args.type || 'local', workspace: args.workspace || ws || '',
          baseBranch: args.base_branch, branchPrefix: args.branch_prefix,
          setupScript: args.setup_script, envVars: args.env_vars,
          ssh: args.ssh, wsl: args.wsl, docker: args.docker,
          internetPolicy: args.internet_policy, defaultPermission: args.default_permission,
          folders: args.folders, pinned: args.pinned,
        });
        settings.environments.push(env);
        await saveSettings();
        return { text: `Created environment "${env.name}" (${env.id}, type: ${env.type}, workspace: ${env.workspace}).`, meta: { environmentsChanged: true, environment: env } };
      }
      if (action === 'update') {
        const idx = settings.environments.findIndex((x) => x.id === args.id || (args.name && x.name.toLowerCase() === String(args.name).toLowerCase()));
        if (idx < 0) throw new Error('Environment not found.');
        const updated = normalizeEnvironment({
          name: args.new_name ?? args.name, type: args.type, workspace: args.workspace,
          baseBranch: args.base_branch, branchPrefix: args.branch_prefix,
          setupScript: args.setup_script, envVars: args.env_vars,
          ssh: args.ssh, wsl: args.wsl, docker: args.docker,
          internetPolicy: args.internet_policy, defaultPermission: args.default_permission,
          archived: args.archived, folders: args.folders, pinned: args.pinned,
        }, settings.environments[idx]);
        settings.environments[idx] = updated;
        await saveSettings();
        return { text: `Updated environment "${updated.name}" (${updated.id}).`, meta: { environmentsChanged: true, environment: updated } };
      }
      if (action === 'delete') {
        const idx = settings.environments.findIndex((x) => x.id === args.id || (args.name && x.name.toLowerCase() === String(args.name).toLowerCase()));
        if (idx < 0) throw new Error('Environment not found.');
        const [removed] = settings.environments.splice(idx, 1);
        if (settings.defaultEnvironmentId === removed.id) settings.defaultEnvironmentId = '';
        await saveSettings();
        return { text: `Deleted environment "${removed.name}" (${removed.id}).`, meta: { environmentsChanged: true } };
      }
      if (action === 'set_default') {
        const e = settings.environments.find((x) => x.id === args.id || (args.name && x.name.toLowerCase() === String(args.name).toLowerCase()));
        if (!e && (args.id || args.name)) throw new Error('Environment not found.');
        settings.defaultEnvironmentId = e ? e.id : '';
        await saveSettings();
        return { text: e ? `Set default environment to "${e.name}".` : 'Cleared default environment.', meta: { environmentsChanged: true } };
      }
      if (action === 'test') {
        const e = args.id ? settings.environments.find((x) => x.id === args.id) : findEnvironmentForWorkspace(settings.environments, args.workspace || ws || '');
        if (!e) throw new Error('Environment not found. Pass id or save an environment for this workspace first.');
        const res = await testEnvironment(e);
        return `${res.ok ? 'OK' : 'FAILED'}: ${res.message}`;
      }
      if (action === 'run_setup') {
        const e = args.id ? settings.environments.find((x) => x.id === args.id) : findEnvironmentForWorkspace(settings.environments, ws || '');
        const res = await runSetupScript(e || { type: 'local', workspace: ws || '' }, ws || '', { onChunk: ctx?.onChunk, signal: ctx?.signal, mayPull: mayPull && ((image) => mayPull(image, { ws, ctx })) });
        return res.ran ? `Setup script exited with code ${res.code}:\n${clip(res.output, 20000)}` : res.output;
      }
      if (action === 'add_dir') {
        const dir = String(args.dir || args.path || '').trim();
        if (!dir) throw new Error('dir is required for action="add_dir".');
        const resolved = path.resolve(dir.startsWith('~') ? path.join(os.homedir(), dir.slice(1)) : dir);
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) throw new Error(`Folder does not exist: ${resolved}`);
        return { text: `Added extra workspace folder: ${resolved}`, meta: { addDir: resolved } };
      }
      throw new Error(`Unknown manage_environment action "${action}". Use list, get, discover, create, update, delete, test, run_setup, set_default, or add_dir.`);
    },

    // ---------------------------------------------------------------- Preview Dev-Server Tools (preview_*)
    // One name for the four below (public/toolchoice.js turns a call into the right one before the permission rules see
    // it; this is for a call that comes another way, from run_code or over HTTP).
    async preview_server(args = {}, ws, ctx) {
      const action = String(args.action || 'start').toLowerCase(); const fn = { start: this.preview_start, list: this.preview_list, logs: this.preview_logs, stop: this.preview_stop }[action];
      if (!fn) throw new Error('action is start, list, logs or stop.');
      return fn.call(this, args, ws, ctx);
    },

    async preview_list(_args = {}, ws) {
      const info = previewMgr.list(ws || '');
      const lines = [];
      lines.push(`Running preview servers (${info.servers.length}):`);
      for (const s of info.servers) lines.push(`- ${s.serverId}: ${s.name} [${s.status}] ${s.url} (port ${s.port}, ${s.errorCount} error log(s))`);
      if (info.configurations.length) {
        lines.push(`\nSaved launch configurations (${info.launchFile}):`);
        for (const c of info.configurations) lines.push(`- ${c.name}: ${c.runtimeExecutable} ${(c.runtimeArgs || []).join(' ')} (port ${c.port || 'auto'})`);
      } else if (info.detected.length) {
        lines.push('\nDetected dev server configurations (pass name to preview_server with action start):');
        for (const c of info.detected) lines.push(`- ${c.name}: ${c.runtimeExecutable} ${(c.runtimeArgs || []).join(' ')} (port ${c.port || 'auto'})`);
      } else {
        lines.push('\nNo .comedy/launch.json or detected dev server found in this folder.');
      }
      return lines.join('\n');
    },

    async preview_start(args = {}, ws, ctx) {
      if (!ws || !fs.existsSync(ws)) throw new Error('Pick a local project folder before starting a preview server.');
      const settings = getSettings();
      const activeEnv = findEnvironmentForWorkspace(settings.environments, ws);
      const envVars = environmentProcessEnv(activeEnv, { sandbox: false, baseEnv: {} });
      let customCfg = null;
      if (args.command) {
        customCfg = {
          name: args.name || 'dev-server',
          runtimeExecutable: String(args.command),
          runtimeArgs: Array.isArray(args.args) ? args.args.map(String) : [],
          port: Number(args.port) || 0,
          autoPort: !!args.auto_port || !args.port,
          cwd: args.cwd || '',
        };
        if (args.save) {
          const cur = previewMgr.list(ws).configurations;
          await saveLaunchConfig(ws, [...cur.filter((c) => c.name !== customCfg.name), customCfg]);
        }
      }
      const { reused, server } = await previewMgr.start({
        workspace: ws,
        chatId: ctx?.sessionId || 'default',
        name: args.name || '',
        config: customCfg,
        envVars,
      });
      // Automatically open the server URL in the shared Browser tab when running
      let browserState = null;
      if (server.status === 'running' && server.url) {
        try {
          const nav = await browserInteract({ action: 'navigate', url: server.url }, ctx?.sessionId || 'default', ctx);
          browserState = nav?.state || null;
        } catch { /* browser pane optional */ }
      }
      return {
        text: `${reused ? 'Reusing' : 'Started'} preview server "${server.name}" (serverId: ${server.serverId}). Status: ${server.status}, URL: ${server.url} (port ${server.port}). Check it with web_interact (snapshot, inspect, console, network, screenshot) and preview_server with action logs.`,
        meta: { previewServer: server, ...(browserState ? { browserState } : {}) },
      };
    },

    async preview_stop(args = {}) {
      if (!args.server_id && !args.serverId) throw new Error('server_id is required.');
      const id = String(args.server_id || args.serverId);
      const r = previewMgr.stop(id);
      if (!r.ok) throw new Error(r.error);
      return { text: `Stopped preview server ${id}.`, meta: { previewStopped: id } };
    },

    async preview_logs(args = {}) {
      const id = String(args.server_id || args.serverId || '');
      if (!id) throw new Error('server_id is required. preview_server with action list shows the running ones.');
      const r = previewMgr.getLogs(id, { level: args.level || 'all', search: args.search || '', lines: args.lines || 150 });
      if (!r.lines.length) return `Preview server ${id} (${r.status}, ${r.url}): no matching log lines.`;
      return clip(`Logs for ${id} (${r.status}, ${r.url}, ${r.lines.length} line(s)):\n` + r.lines.map((l) => `[${l.level}] ${l.text}`).join('\n'), 24000);
    },

    async preview_console_logs(_args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'console' }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_network(_args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'network' }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_snapshot(_args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'snapshot' }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_screenshot(args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'screenshot', full: !!args.full }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state, ...(res.state?.screenshot ? { image: res.state.screenshot } : {}) } };
    },

    async preview_click(args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'click', ref: args.ref, selector: args.selector, target: args.target || args.selector }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_fill(args = {}, _ws, ctx) {
      const res = await browserInteract({ action: 'fill', ref: args.ref, selector: args.selector, target: args.target || args.selector, value: args.value ?? args.text ?? '', submit: !!args.submit }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_eval(args = {}, _ws, ctx) {
      const js = String(args.js || args.code || args.expression || '');
      if (!js) throw new Error('js (or code) is required.');
      const res = await browserInteract({ action: 'evaluate', js }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_inspect(args = {}, _ws, ctx) {
      const sel = String(args.selector || '').trim();
      if (!sel) throw new Error('selector (a CSS selector, e.g. "button.primary" or "#header") is required.');
      const styles = Array.isArray(args.styles) && args.styles.length
        ? args.styles.map(String)
        : ['display', 'position', 'width', 'height', 'color', 'backgroundColor', 'fontSize', 'fontFamily', 'fontWeight', 'lineHeight', 'padding', 'margin', 'border', 'borderRadius', 'gap', 'justifyContent', 'alignItems', 'opacity', 'visibility'];
      const js = `(() => {
        const el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return { found: false, selector: ${JSON.stringify(sel)} };
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const picked = {};
        for (const k of ${JSON.stringify(styles)}) picked[k] = cs[k] ?? cs.getPropertyValue(k);
        return {
          found: true,
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          className: typeof el.className === 'string' ? el.className : '',
          text: (el.innerText || el.textContent || '').trim().slice(0, 400),
          rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
          styles: picked,
        };
      })()`;
      const res = await browserInteract({ action: 'evaluate', js }, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },

    async preview_resize(args = {}, _ws, ctx) {
      const preset = String(args.preset || '').toLowerCase();
      let width = Number(args.width) || 0;
      let height = Number(args.height) || 0;
      let mobile = !!args.mobile;
      const reset = preset === 'reset' || !!args.reset;
      if (preset && VIEWPORT_PRESETS[preset]) {
        width = VIEWPORT_PRESETS[preset].width;
        height = VIEWPORT_PRESETS[preset].height;
        mobile = preset === 'mobile';
      }
      if (!global.electronBrowser?.available?.()) {
        return `Viewport resize (${reset ? 'reset' : `${width}×${height}`}) requires the desktop app's Browser tab.`;
      }
      const r = await global.electronBrowser.op(ctx?.sessionId || 'default', 'resize', { width, height, mobile, reset }, { by: 'ai', signal: ctx?.signal });
      return { text: r.text, meta: { previewViewport: reset ? null : { width, height, mobile, preset } } };
    },

    // ---------------------------------------------------------------- Desktop Utility Tools
    async read_clipboard() {
      const r = await readClipboard();
      return r.text ? clip(`Clipboard text (${r.text.length} chars):\n${r.text}`, 30000) : '(Clipboard is empty or contains non-text data.)';
    },

    async write_clipboard(args = {}) {
      if (args.text === undefined || args.text === null) throw new Error('text is required.');
      const r = await writeClipboard(String(args.text));
      return `Copied ${r.length} character(s) to the clipboard.`;
    },

    async list_windows() {
      const wins = await listWindows({ helper: process.platform !== 'win32' && windowHelper ? await windowHelper() : null });
      if (!wins.length) return 'No visible windows found.';
      return clip(`Visible desktop windows (${wins.length}):\n` + wins.map((w) => `- [${w.process} pid=${w.pid}] "${w.title}" (${w.width}×${w.height} at ${w.x},${w.y})`).join('\n'));
    },

    // Read-only tail of a user terminal from the Terms pane (lib/terms.js). Never writes to or controls it.
    async read_terminal(args = {}) {
      if (!termsRecent) return 'Terminals are not available in this run.';
      const lines = Math.max(1, Math.min(500, Math.round(Number(args.lines)) || 80));
      const r = await termsRecent(String(args.terminal || args.id || '').trim(), { lines, maxChars: 16000 });
      if (r.notFound || r.empty) return r.error || 'No user terminals are currently open.';
      const head = `Terminal ${r.id} (${r.name})${r.exited ? `, exited with code ${r.code}` : ''}, last ${r.returnedLines} of ${r.totalLines} line(s):\n`;
      return clip(head + (r.text || '(no output yet)'), 20000);
    },

    async open_application(args = {}, ws, ctx = {}) {
      const target = String(args.target || args.path || args.app || args.name || args.application || '').trim();
      if (!target) throw new Error('target (application name, file path, or URL) is required.');
      // The computer helper lists and focuses windows, so an app that is already open comes to the front and a new
      // one is waited for. Without it (no C# compiler, another OS) apps still open.
      let helper = null;
      try { helper = appHelper ? await appHelper() : null; } catch { helper = null; }
      const r = await openApplication(target, { cwd: ws && fs.existsSync(ws) ? ws : undefined, helper, ifRunning: args.if_running, selfPids: [process.pid], signal: ctx.signal });
      const next = r.window ? ' To work in it (click, type, read it), use the computer tool: a screenshot first.' : '';
      return `${r.text || `Opened ${r.target}.`}${next}`;
    },

    async present_files(args = {}, ws) {
      const list = Array.isArray(args.files) ? args.files : (args.path ? [args.path] : []);
      if (!list.length) throw new Error('files (array of paths) is required.');
      const presented = [];
      for (const item of list.slice(0, 20)) {
        const raw = typeof item === 'string' ? item : item?.path;
        if (!raw) continue;
        const full = resolveIn(ws, raw);
        let size = 0; let exists = false;
        try { const st = fs.statSync(full); exists = true; size = st.size; } catch { /* missing */ }
        presented.push({
          path: full,
          name: (typeof item === 'object' && item?.label) || path.basename(full),
          exists,
          size,
        });
      }
      return {
        text: `${args.summary ? `${args.summary}\n` : ''}Presented ${presented.length} file(s):\n${presented.map((f) => `- ${f.name}: ${f.path}${f.exists ? ` (${f.size} B)` : ' (not found)'}`).join('\n')}`,
        meta: { presentedFiles: presented },
      };
    },

    async push_notification(args = {}) {
      const title = String(args.title || 'Comedy Harness').slice(0, 120);
      const body = String(args.body || args.message || '').slice(0, 400);
      if (!body) throw new Error('body (notification message) is required.');
      notifyDesktop?.(title, body);
      return { text: `Sent notification: ${title}: ${body}`, meta: { notification: { title, body } } };
    },

    // ---------------------------------------------------------------- Unified MCP Resources Tool
    async mcp_resources(args = {}, ws, ctx) {
      const settings = getSettings();
      const action = String(args.action || (args.uri ? 'read' : 'list')).toLowerCase();
      const servers = mcpServers(settings, ws);
      const targetServer = args.server ? servers.find((s) => s.name === args.server || s.slug === args.server) : null;
      if (args.server && !targetServer) throw new Error(`MCP server "${args.server}" not found.`);
      if (action === 'read') {
        if (!args.uri) throw new Error('uri is required for action="read".');
        const srv = targetServer || servers.find((s) => s.state === 'running');
        if (!srv) throw new Error('No connected MCP server found. Connect one first or specify server.');
        const toolName = `mcp_${srv.slug}_resources`;
        return await mcpCall(settings, ws, toolName, { action: 'read', uri: String(args.uri) }, { signal: ctx?.signal });
      }
      const candidates = targetServer ? [targetServer] : servers.filter((s) => s.state === 'running');
      if (!candidates.length) return 'No connected MCP servers with resources.';
      const out = [];
      for (const s of candidates) {
        try {
          const r = await mcpCall(settings, ws, `mcp_${s.slug}_resources`, {}, { signal: ctx?.signal });
          out.push(`### ${s.name}\n${typeof r === 'string' ? r : r?.text || JSON.stringify(r)}`);
        } catch { /* server may not expose resources */ }
      }
      return out.length ? clip(out.join('\n\n')) : 'Connected MCP servers expose no resources.';
    },
  };
}
