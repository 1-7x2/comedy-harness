// Waiting for CI (github_checks / forge_checks with action "wait", 2026-12-22). A turn that pushed, opened or merged a
// pull request waits here until every check of that commit is done, and gets the result with its cause
// (public/ciresult.js judges and words it). It ends early when the user writes, presses Stop Waiting or Stop, and it
// never waits for nothing: no check that starts, a job no machine takes, a service that doesn't answer.
//
// createCiWaiter({ hold }).wait(source, opts): hold comes from lib/sleeper.js (the row above the message box). A source
// is one commit at one service: githubSource / forgeSource below.
import fs from 'node:fs';
import path from 'node:path';
import { judgeCi, causeOf, ciText, ciNote } from '../public/ciresult.js';
import { gitCommandActs } from './gitflow.js';

const MIN = 60_000;
export const LIMITS = {
  max: 60 * MIN,       // one wait; a longer CI is reported as still running
  start: 45_000,       // how long a check may take to appear when the project has CI files
  startNoCi: 15_000,   // and when it has none (a service outside the project can still answer)
  queue: 20 * MIN,     // a job no machine took (GitHub ends its own ones after 15 minutes: those are "stopped")
  others: 10 * MIN,    // checks of other services that never answer, once everything else is done
  settle: 60_000,      // checks started less than this ago may be joined by more
  offline: 5 * MIN,    // the service doesn't answer
};
const every = (waited, slow) => (slow ? 4 * MIN : waited < 20_000 ? 5000 : waited < 5 * MIN ? 12_000 : waited < 20 * MIN ? 20_000 : 30_000);
const ended = (job) => job.status === 'completed';
const age = (iso, now) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.max(0, now - t) : 0; };

// What a reading says: how many checks are done, and which are not. A run with no job yet counts as one check.
export function ciTally(snap) {
  let done = 0; const open = [];
  for (const run of snap.runs) {
    const jobs = run.jobs || [];
    for (const job of jobs) if (ended(job)) { if (job.conclusion !== 'skipped') done++; } else open.push({ run, job });
    // (jobs that need another one are only listed once that one is done, so the run itself has the last word)
    const waitsForPerson = jobs.length && jobs.every(ended) && jobs.some((j) => j.conclusion === 'action_required');
    if (run.status !== 'completed' && !waitsForPerson && !jobs.some((j) => !ended(j))) open.push({ run, job: { name: run.name, url: run.url, status: run.status } });
    if (run.status === 'completed' && !jobs.length) done++;
  }
  const others = snap.others.filter((c) => c.pending);
  done += snap.others.length - others.length;
  return { done, open, others, total: done + open.length + others.length };
}

// The end of a job's log that says what failed: the lines before the last error, and test names from further up.
export function logTail(text, max = 3500) {
  const lines = String(text || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split(/\r?\n/).map((l) => l.replace(/^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, ''));
  let at = lines.findLastIndex((l) => /^##\[error\]/.test(l));
  if (at < 0) at = lines.length - 1;
  const near = lines.slice(Math.max(0, at - 45), at + 1);
  const marks = lines.slice(0, Math.max(0, at - 45)).filter((l) => /^\s*(?:not ok \d|✖ |✗ |FAIL(?:ED)?\b|--- FAIL|AssertionError|error(?:\[\w+\])?:)/i.test(l)).slice(-12);
  const out = [...marks, ...(marks.length ? ['…'] : []), ...near].map((l) => l.slice(0, 400)).join('\n').trim();
  return out.length > max ? `…${out.slice(-max)}` : out;
}

export function createCiWaiter({ hold, now = Date.now, limits = {} }) {
  const L = { ...LIMITS, ...limits };

  // opts: { sessionId, signal, tool, ask, started } — ask names what is waited for in the texts.
  async function wait(source, { sessionId = 'default', signal, tool = 'github_checks', ask = {} } = {}) {
    const began = now(); const waited = () => now() - began;
    const h = hold({ sessionId, kind: 'ci', reason: source.what || '', signal });
    let sha = source.sha; let snap = { runs: [], others: [] }; let badSince = 0; let quietSince = 0; let moves = 0;
    const say = (s, extra = {}) => ({
      text: ciText(s, { tool, ask, sha, waited: waited(), ...extra }),
      meta: { sleep: { why: 'ci', sleptMs: waited() }, ci: { outcome: s.outcome, sha, url: source.url || '' } },
    });
    try {
      for (;;) {
        let error = '';
        try { snap = await source.read(sha); badSince = 0; } catch (e) {
          if (signal?.aborted) return say({ outcome: 'user', done: 0, total: 0 });
          error = e?.message || String(e); badSince ||= now();
          // Signed out or no access does not get better by waiting; no answer at all may.
          if (/\b(?:401|403)\b|rate limit|sign in|not found/i.test(error) || now() - badSince >= L.offline) return say({ outcome: 'unreadable', error, url: source.url });
        }
        const n = ciTally(snap);
        h.progress({ done: n.done, total: n.total });
        const count = { done: n.done, total: n.total, url: source.url };
        if (!error) {
          if (!n.total) {
            if (waited() >= (source.hasCi === false ? L.startNoCi : L.start)) return say({ outcome: 'none', conflict: await Promise.resolve(source.conflict?.()).catch(() => false) });
          } else if (!n.open.length) {
            const young = snap.runs.some((r) => age(r.created, now()) < L.settle) && waited() < 10_000;
            quietSince ||= now();
            if (!young && (!n.others.length || now() - quietSince >= L.others)) {
              const s = await judged(source, snap);
              // Stopped for a newer commit: that one has the result.
              const next = s.outcome !== 'failed' && s.stopped.some((x) => x.why.kind === 'replaced') && moves < 5 ? await Promise.resolve(source.newest?.()).catch(() => '') : '';
              if (next && next !== sha) { sha = next; moves++; quietSince = 0; continue; }
              return say(s, { logs: await logsOf(source, s) });
            }
          } else {
            quietSince = 0;
            const stuck = n.open.every((x) => x.job.status === 'queued' && !x.job.runner && age(x.job.created, now()) >= L.queue);
            if (stuck || waited() >= L.max) {
              const s = await judged(source, snap);
              if (s.errors.length) return say({ ...s, outcome: 'failed' }, { logs: await logsOf(source, s) });
              if (stuck) return say({ outcome: 'queue', stopped: n.open.map((x) => ({ ...x, why: { kind: 'queue' } })), queuedMs: Math.max(...n.open.map((x) => age(x.job.created, now()))), labels: [...new Set(n.open.flatMap((x) => x.job.labels || []))].join(', ') });
              return say({ ...count, outcome: 'running', names: n.open.slice(0, 4).map((x) => x.job.name).join(', ') });
            }
          }
          if (waited() >= L.max) return say({ ...count, outcome: 'running', names: n.others.slice(0, 4).map((c) => c.name).join(', ') });
        }
        const woke = await h.sleep(every(waited(), source.slow));
        if (woke === 'message') return say({ ...count, outcome: 'message' });
        if (woke) return say({ ...count, outcome: 'user' });
      }
    } finally { h.close(); }
  }

  // The verdict, with the reasons that are written on the checks that did not pass.
  async function judged(source, snap) {
    const bad = snap.runs.flatMap((r) => (r.jobs || []).filter((j) => ended(j) && causeOf(j))).slice(0, 25);
    await Promise.all(bad.map(async (j) => { if (!j.notes) j.notes = await Promise.resolve(source.notes?.(j)).catch(() => null) || []; }));
    return judgeCi({ runs: snap.runs.map((r) => ({ ...r, jobs: (r.jobs || []).filter(ended) })).filter((r) => r.jobs.length || r.status === 'completed'), others: snap.others.filter((c) => !c.pending), canRerun: source.canRerun !== false });
  }
  const logsOf = async (source, s) => {
    if (s.outcome !== 'failed' && !s.errors?.length) return [];
    const out = [];
    for (const x of s.errors.filter((e) => e.job.id && e.job.steps !== 0).slice(0, 2)) {
      const text = await Promise.resolve(source.log?.(x.job)).catch(() => '');
      const tail = logTail(text); if (tail) out.push({ name: x.job.name, text: tail });
    }
    return out;
  };
  return { wait };
}

// ---------------------------------------------------------------- what is waited for
const FULL = /^[0-9a-f]{40}$/i;
const short = (sha) => String(sha || '').slice(0, 12);

// GitHub: a pull request (number), a commit or branch (ref), a run (run_id), or the commit the folder is at.
export async function githubSource({ github, gitx, repo, args = {}, cwd = '' }) {
  let sha = ''; let number = Number(args.number) || 0; let branch = String(args.branch || ''); let url = `https://github.com/${repo.owner}/${repo.repo}`; const ref = String(args.ref || '').trim();
  if (Number(args.run_id)) { const r = await github.runInfo(repo, args.run_id); sha = r.sha; branch = r.branch; url = r.url; }
  else if (ref) sha = FULL.test(ref) ? ref : await github.commitSha(repo, ref);
  else if (!number) {
    if (!cwd) throw new Error('Pass a pull request number, or ref (a commit or a branch).');
    const here = await gitx.headSha(cwd);
    if (!here) throw new Error('This folder has no commit yet. Pass a pull request number, or ref (a commit or a branch).');
    sha = await github.commitSha(repo, here).catch((e) => { throw /422|No commit found|Not found/i.test(e.message) ? new Error(`Commit ${short(here)} is not on GitHub yet: push it first, then wait.`) : e; });
    branch = (await gitx.status(cwd).catch(() => ({}))).branch || '';
  }
  if (number) { const pr = await github.prHead(repo, number); sha = pr.sha; branch = pr.branch; url = pr.url; }
  else if (!args.run_id) url += `/commit/${sha}/checks`;
  const pull = async () => (number ? github.prHead(repo, number) : branch ? github.forBranch(repo, branch, sha).then((p) => (p?.number ? github.prHead(repo, p.number) : null)) : null);
  const kept = new Map(); // the jobs of runs that are done: they don't change any more
  return {
    sha, url, what: `${repo.owner}/${repo.repo}${number ? ` #${number}` : branch ? ` ${branch}` : ''}`,
    hasCi: cwd ? hasCi(cwd) : null,
    slow: !(await github.hasToken().catch(() => true)),
    read: (at) => github.ciState(repo, at, kept),
    notes: (job) => github.jobNotes(repo, job.id),
    log: (job) => github.getJobLogs(repo, job.id, 400_000),
    newest: async () => (number ? (await github.prHead(repo, number)).sha : branch ? github.commitSha(repo, branch) : ''),
    conflict: async () => !!(await pull())?.conflict,
  };
}

// GitLab (pipelines) and Gitea/Forgejo (commit statuses): what their API can tell.
export async function forgeSource({ provider, gitx, repo, args = {}, cwd = '' }) {
  const number = Number(args.number) || 0; let sha = String(args.ref || '').trim(); let url = ''; let branch = String(args.branch || '');
  if (number) { const pr = await provider.getPr(repo, number); sha = pr.headSha || ''; url = pr.url || ''; branch = pr.head || ''; }
  else if (!sha && cwd) { sha = await gitx.headSha(cwd); branch = (await gitx.status(cwd).catch(() => ({}))).branch || ''; }
  if (!sha) throw new Error('Pass the number of the merge or pull request, or ref (a commit).');
  return {
    sha, url, what: `${repo.projectPath || `${repo.owner}/${repo.repo}`}${number ? ` ${provider.kind === 'gitlab' ? '!' : '#'}${number}` : branch ? ` ${branch}` : ''}`,
    hasCi: cwd ? hasCi(cwd) : null,
    canRerun: !!provider.rerunFailedJobs,
    read: (at) => provider.ciState(repo, at),
    log: (job) => provider.getJobLogs?.(repo, job.id, 400_000),
    newest: async () => (number ? (await provider.getPr(repo, number)).headSha : ''),
  };
}

// ---------------------------------------------------------------- after a command or a call
const CI_FILES = ['.gitlab-ci.yml', '.circleci/config.yml', 'azure-pipelines.yml', '.travis.yml', 'Jenkinsfile', '.drone.yml', '.woodpecker.yml', '.woodpecker', 'appveyor.yml', '.appveyor.yml', '.buildkite', 'bitbucket-pipelines.yml', '.cirrus.yml', '.semaphore', 'netlify.toml', 'vercel.json', 'codemagic.yaml'];
// Does this project have CI? (dir: a folder in the repository)
export function hasCi(dir) {
  for (let at = path.resolve(dir), i = 0; i < 30; i++) {
    if (fs.existsSync(path.join(at, '.git'))) {
      if (CI_FILES.some((f) => fs.existsSync(path.join(at, f)))) return true;
      return ['.github', '.gitea', '.forgejo'].some((d) => { try { return fs.readdirSync(path.join(at, d, 'workflows')).some((f) => /\.ya?ml$/i.test(f)); } catch { return false; } });
    }
    const up = path.dirname(at); if (up === at) return false; at = up;
  }
  return false;
}

const PUSHED = /^\s*(?:[0-9a-f]{7,}\.\.[0-9a-f]{7,}|\+ [0-9a-f]{7,}\.\.\.[0-9a-f]{7,}|\* \[new branch\])\s+\S.* -> /m;
// What a command that ran started CI on: the call that waits for it, as { tool, ask }, or null. output: what it
// printed; ok: it ended with exit code 0. detect(dir): the repository on its service, { kind, repo } or null.
export async function ciAfterCommand({ command, output = '', ok = false, cwd, detect, gitx }) {
  const text = String(output); const cmd = String(command || '');
  const acts = gitCommandActs(cmd).filter((a) => !a.dry);
  const pr = [...text.matchAll(/^\s*(https:\/\/[^\s/]+\/([^\s]+?)\/(?:-\/merge_requests|pull|pulls)\/(\d+))\s*$/gm)].at(-1);
  if (pr && acts.some((a) => a.kind === 'pr' || a.kind === 'mr')) return !hasCi(cwd) ? null : { tool: /\/pull\//.test(pr[1]) && /^https:\/\/github\.com\//.test(pr[1]) ? 'github_checks' : 'forge_checks', ask: { repository: pr[2], number: Number(pr[3]) } };
  const again = /\bgh(?:\.exe)?\s+run\s+rerun\s+(?:--?\S+\s+)*(\d{5,})/.exec(cmd);
  if (again && ok) return { tool: 'github_checks', ask: { ...(await repoAsk(detect, cwd)), run_id: Number(again[1]) } };
  if (ok && /\bgh(?:\.exe)?\s+pr\s+merge\b/.test(cmd) && !/\s--(?:auto|disable-auto)\b/.test(cmd) && hasCi(cwd)) {
    const at = await detect(cwd); const base = at?.repo && await gitx.git(cwd, ['rev-parse', '--abbrev-ref', 'origin/HEAD']).then((r) => (r.code === 0 ? r.out.trim().replace(/^origin\//, '') : 'main'));
    return at?.kind === 'github' ? { tool: 'github_checks', ask: { repository: `${at.repo.owner}/${at.repo.repo}`, ref: base } } : null;
  }
  const push = acts.findLast((a) => a.kind === 'push');
  if (!push || !(PUSHED.test(text) || (ok && !/Everything up-to-date/i.test(text))) || /\s(?:--delete|-d|--tags)\b/.test(cmd)) return null;
  const dir = push.dir ? path.resolve(cwd, push.dir) : cwd;
  if (!hasCi(dir)) return null;
  const at = await detect(dir); if (!at?.repo) return null;
  const name = push.refs?.at(-1); const local = name && name !== 'HEAD' ? await gitx.git(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${name}`]) : null;
  const sha = local?.code === 0 ? local.out.trim() : await gitx.headSha(dir); if (!sha) return null;
  const branch = name && name !== 'HEAD' ? name : (await gitx.status(dir).catch(() => ({}))).branch || '';
  const repository = at.repo.projectPath || `${at.repo.owner}/${at.repo.repo}`;
  return { tool: at.kind === 'github' ? 'github_checks' : 'forge_checks', ask: { repository, ref: at.kind === 'github' ? short(sha) : sha, ...(branch ? { branch } : {}) } };
}
const repoAsk = async (detect, cwd) => { const at = await detect(cwd).catch(() => null); return at?.repo ? { repository: `${at.repo.owner}/${at.repo.repo}` } : {}; };
export const noteFor = (x) => (x ? ciNote(x.tool, x.ask) : '');
