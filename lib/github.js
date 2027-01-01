// GitHub integration for Comedy Harness (REST + GraphQL API on api.github.com).
// By default (useCli enabled), authenticates through GitHub CLI (`gh auth token`, cached in memory and never exposed
// to the UI) and guides the user through installing & signing into `gh` if it is not set up yet.
// GitHub CLI is optional: when turned off in Settings, falls back to (1) Settings PAT (sealed on disk),
// (2) GITHUB_TOKEN / GH_TOKEN env var, (3) authenticated `gh` CLI if present, or unauthenticated public reads.
// Supports pull requests (list/get/create/update/draft/merge/auto-merge/reviews/inline comments/resolve threads),
// CI check runs & GitHub Actions workflows/logs/rerun, issues (list/get/create/update/comment), and repo listing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ownBin } from './toolhome.js';
import { asText } from './cmdoutput.js';

const API = 'https://api.github.com';
const GH_OK_TTL = 5 * 60 * 1000;
const GH_MISS_TTL = 5 * 1000;
let ghCache = { at: 0, token: '', installed: false, authenticated: false, version: '', bin: '', onPath: false };

export function ghCandidatePaths(platform = process.platform) {
  if (platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return [
      path.join(pf, 'GitHub CLI', 'gh.exe'),
      path.join(pf86, 'GitHub CLI', 'gh.exe'),
      path.join(local, 'Programs', 'GitHub CLI', 'gh.exe'),
      path.join(local, 'Microsoft', 'WinGet', 'Links', 'gh.exe'),
      path.join(os.homedir(), 'scoop', 'shims', 'gh.exe'),
      ...(ownBin('gh') ? [ownBin('gh')] : []), // Comedy Harness's own (the setup's checklist, lib/codetools.js)
    ];
  }
  return [
    '/opt/homebrew/bin/gh',
    '/usr/local/bin/gh',
    '/usr/bin/gh',
    path.join(os.homedir(), '.local', 'bin', 'gh'),
    ...(ownBin('gh') ? [ownBin('gh')] : []),
  ];
}
// Look for gh again (after it was installed).
export function forgetGh() { ghCache = { ...ghCache, at: 0 }; }

function runGh(bin, args, timeout = 8000) {
  return new Promise((resolve) => {
    let ch;
    try { ch = spawn(bin, args, { windowsHide: true, env: process.env }); } catch (e) { resolve({ code: -1, out: '', err: e.message }); return; }
    let out = ''; let err = ''; let done = false;
    const finish = (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code: code ?? 1, out: out.trim(), err: err.trim() }); } };
    const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124); }, timeout);
    asText(ch);
    ch.stdout.on('data', (d) => { if (out.length < 32000) out += d; });
    ch.stderr.on('data', (d) => { if (err.length < 32000) err += d; });
    ch.on('error', (e) => finish(e.code === 'ENOENT' ? -2 : -1));
    ch.on('close', finish);
  });
}

export async function probeGhCli(force = false) {
  const now = Date.now();
  const ttl = ghCache.installed && ghCache.token ? GH_OK_TTL : GH_MISS_TTL;
  if (!force && ghCache.at && now - ghCache.at < ttl) return ghCache;

  let bin = 'gh';
  let onPath = true;
  let ver = await runGh('gh', ['--version'], 4000);
  if (ver.code !== 0) {
    onPath = false;
    bin = '';
    for (const cand of ghCandidatePaths()) {
      if (!fs.existsSync(cand)) continue;
      const r = await runGh(cand, ['--version'], 4000);
      if (r.code === 0) { bin = cand; ver = r; break; }
    }
  } else {
    // When `gh` is on PATH on Windows, also capture its concrete install path if it lives in a standard location
    // so git credential helper invocations still work even inside subshells with a minimal PATH.
    const known = ghCandidatePaths().find((p) => fs.existsSync(p));
    if (known) bin = known;
  }

  if (!bin || ver.code !== 0) {
    ghCache = { at: now, token: '', installed: false, authenticated: false, version: '', bin: '', onPath: false };
    return ghCache;
  }
  const version = (ver.out.match(/gh version ([\d.]+)/i) || [])[1] || ver.out.split('\n')[0] || '';
  const tok = await runGh(bin, ['auth', 'token'], 5000);
  const token = tok.code === 0 ? tok.out.trim() : '';
  ghCache = { at: now, token, installed: true, authenticated: !!token, version, bin, onPath };
  return ghCache;
}

export function clearGhCache() {
  ghCache = { at: 0, token: '', installed: false, authenticated: false, version: '', bin: '', onPath: false };
}

// Git credential helper string for `credential.https://github.com.helper` using `gh auth git-credential`.
export function ghCredentialHelper(bin = 'gh') {
  const raw = String(bin || 'gh').trim().replace(/\\/g, '/');
  if (!raw || raw === 'gh') return '!gh auth git-credential';
  return `!"${raw.replace(/"/g, '\\"')}" auth git-credential`;
}

// Per-invocation `git -c ...` flags so `git push`/`pull`/`fetch`/`clone` use GitHub CLI credentials automatically.
export function ghGitArgs(bin = 'gh') {
  return [
    '-c', 'credential.https://github.com.helper=',
    '-c', `credential.https://github.com.helper=${ghCredentialHelper(bin)}`,
  ];
}

// Return a copy of `env` with `dir` added to PATH/Path (preserving Windows key casing).
export function withDirOnPath(env, dir) {
  const out = { ...(env || {}) };
  if (!dir) return out;
  const pathKey = Object.keys(out).find((k) => k.toLowerCase() === 'path') || (process.platform === 'win32' ? 'Path' : 'PATH');
  const cur = String(out[pathKey] || '');
  const sep = process.platform === 'win32' ? ';' : ':';
  const norm = (s) => (process.platform === 'win32' ? s.toLowerCase().replace(/[\\/]+$/, '') : s.replace(/\/+$/, ''));
  const parts = cur.split(sep).filter(Boolean);
  if (!parts.some((p) => norm(p) === norm(dir))) out[pathKey] = cur ? `${cur}${sep}${dir}` : dir;
  return out;
}

// Inject `gh` into PATH (when installed outside PATH) and configure Git via GIT_CONFIG_COUNT so `git push`/`pull`
// inside LLM commands automatically authenticate through GitHub CLI without exposing tokens in environment variables.
export function ghGitEnv(baseEnv, bin = 'gh') {
  let out = { ...(baseEnv || {}) };
  if (bin && path.isAbsolute(bin)) out = withDirOnPath(out, path.dirname(bin));
  const existing = Number(out.GIT_CONFIG_COUNT) || 0;
  const n = Number.isInteger(existing) && existing >= 0 ? existing : 0;
  out.GIT_CONFIG_COUNT = String(n + 2);
  out[`GIT_CONFIG_KEY_${n}`] = 'credential.https://github.com.helper';
  out[`GIT_CONFIG_VALUE_${n}`] = '';
  out[`GIT_CONFIG_KEY_${n + 1}`] = 'credential.https://github.com.helper';
  out[`GIT_CONFIG_VALUE_${n + 1}`] = ghCredentialHelper(bin);
  return out;
}

// Structured, platform-specific setup tutorial for GitHub CLI (`gh`).
export function ghSetupGuide({
  platform = process.platform,
  installed = false,
  authenticated = false,
  version = '',
  bin = '',
  onPath = false,
} = {}) {
  const isWin = platform === 'win32';
  const isMac = platform === 'darwin';
  const winExe = bin && path.isAbsolute(bin) ? bin : 'C:\\Program Files\\GitHub CLI\\gh.exe';
  const ghCmd = isWin ? (onPath ? 'gh' : `& "${winExe}"`) : 'gh';
  const steps = [];
  if (!installed) {
    if (isWin) {
      steps.push({
        id: 'install',
        title: 'Install GitHub CLI in PowerShell',
        command: 'winget install --id GitHub.cli',
        note: 'Accept any Windows installer prompt. (Or download the installer from https://cli.github.com)',
      });
    } else if (isMac) {
      steps.push({
        id: 'install',
        title: 'Install GitHub CLI with Homebrew',
        command: 'brew install gh',
        note: 'Or download from https://cli.github.com',
      });
    } else {
      steps.push({
        id: 'install',
        title: 'Install GitHub CLI',
        command: 'sudo apt install gh',
        note: 'Use your distro package manager (apt, dnf, pacman) or see https://cli.github.com',
      });
    }
  }
  const loginCmd = isWin && (!installed || !onPath) ? `& "${winExe}" auth login` : `${ghCmd} auth login`;
  const gitCmd = isWin && (!installed || !onPath) ? `& "${winExe}" auth setup-git` : `${ghCmd} auth setup-git`;
  const statusCmd = isWin && (!installed || !onPath) ? `& "${winExe}" auth status` : `${ghCmd} auth status`;
  steps.push({
    id: 'login',
    title: 'Sign In to Your GitHub Account',
    command: loginCmd,
    note: isWin
      ? 'Works right away without restarting PowerShell. Pick GitHub.com → HTTPS → Yes (authenticate Git with your GitHub credentials) → Login with a web browser.'
      : 'Pick GitHub.com → HTTPS → Yes (authenticate Git with your GitHub credentials) → Login with a web browser.',
  });
  steps.push({
    id: 'setup-git',
    title: 'Connect Git for git push and git pull',
    command: gitCmd,
    note: 'Makes git push, git pull and git clone use your GitHub CLI login automatically (you can skip this if you already chose Yes during auth login).',
  });
  steps.push({
    id: 'verify',
    title: 'Verify that sign-in worked',
    command: statusCmd,
    note: 'Then click Re-check in Comedy Harness or run your command again.',
  });
  return {
    platform,
    installed: !!installed,
    authenticated: !!authenticated,
    version: String(version || ''),
    bin: String(bin || ''),
    onPath: !!onPath,
    title: authenticated ? 'GitHub CLI (gh) is ready' : installed ? 'Sign In to GitHub CLI (gh)' : 'Set Up GitHub CLI (gh)',
    summary: authenticated
      ? `GitHub CLI (gh${version ? ` ${version}` : ''}) is installed and signed in.`
      : installed
        ? `GitHub CLI (gh${version ? ` ${version}` : ''}) is installed, but not signed in yet.`
        : 'GitHub CLI (gh) is not installed yet. Comedy Harness uses it by default for GitHub tools and git push/pull.',
    steps,
    optionalNote: 'GitHub CLI is optional: to use a personal access token or Git’s own credentials instead, turn off "Use GitHub CLI (gh) by default" in Settings → Models & Keys (or in the GitHub window).',
  };
}

export function formatGhSetupGuide(guide, { heading = '' } = {}) {
  const g = guide || ghSetupGuide();
  const lines = [heading || g.summary, ''];
  lines.push('How to set up GitHub CLI:');
  g.steps.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.title}:`);
    lines.push(`   ${s.command}`);
    if (s.note) lines.push(`   (${s.note})`);
  });
  lines.push('', g.optionalNote);
  return lines.join('\n');
}

export function ghSetupRequiredError(gh = {}, { platform = process.platform, action = '' } = {}) {
  const guide = ghSetupGuide({
    platform,
    installed: !!gh.installed,
    authenticated: !!gh.token,
    version: gh.version || '',
    bin: gh.bin || '',
    onPath: !!gh.onPath,
  });
  const heading = action === 'git'
    ? (gh.installed
      ? 'GitHub CLI (gh) is installed, but not signed in yet. Sign in so git push/pull can authenticate with GitHub automatically.'
      : 'GitHub CLI (gh) is not set up yet. Install and sign in so git push/pull can authenticate with GitHub automatically.')
    : guide.summary;
  const err = new Error(formatGhSetupGuide(guide, { heading }));
  err.code = 'GH_CLI_SETUP_REQUIRED';
  err.ghSetup = guide;
  return err;
}

export function createGitHub(tokenOf, { useCli = null, probe = probeGhCli, platform = process.platform } = {}) {
  const cliEnabled = () => (typeof useCli === 'function' ? !!useCli() : false);

  const resolveToken = async ({ requireCli = true } = {}) => {
    if (cliEnabled()) {
      const gh = await probe();
      if (gh.token) return { token: gh.token, source: 'gh', gh };
      if (requireCli) throw ghSetupRequiredError(gh, { platform });
      return { token: '', source: 'none', gh };
    }
    const manual = String((await tokenOf()) || '').trim();
    if (manual) return { token: manual, source: 'pat' };
    const envTok = String(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
    if (envTok) return { token: envTok, source: 'env' };
    const gh = await probe();
    if (gh.token) return { token: gh.token, source: 'gh', gh };
    return { token: '', source: 'none', gh };
  };

  const call = async (urlPath, { method = 'GET', body, bytes, type = '', accept = '', rawText = false, timeout = 30000, requireCli = true } = {}) => {
    const { token } = await resolveToken({ requireCli });
    const r = await fetch(urlPath.startsWith('https://uploads.github.com/') ? urlPath : `${API}${urlPath}`, { // (the files of a release go to an address of their own)
      method,
      headers: {
        accept: accept || 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'comedy-harness',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(bytes ? { 'content-type': type || 'application/octet-stream' } : body ? { 'content-type': 'application/json' } : {}),
      },
      body: bytes || (body ? JSON.stringify(body) : undefined),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
    });
    if (rawText) {
      const txt = await r.text();
      if (!r.ok) throw new Error(`GitHub answered ${r.status}${txt ? `: ${txt.slice(0, 200)}` : ''}.`);
      return txt;
    }
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const left = r.headers.get('x-ratelimit-remaining');
      throw new Error(
        r.status === 403 && left === '0'
          ? 'GitHub rate limit reached (60/hr without a token): sign in with `gh auth login` or add a token in Settings.'
          : r.status === 401 && !token
            ? 'GitHub only answers this when the user is signed in: they run `gh auth login` in a terminal, or add a token in Settings. (401)'
          : r.status === 404
            ? (token ? 'Not found on GitHub (or your account/token cannot see it).' : 'Not found on GitHub: sign in with `gh auth login` or add a token for private repositories.')
            : `GitHub answered ${r.status}${j?.message ? `: ${j.message}` : ''}.`,
      );
    }
    return j;
  };

  const graphql = async (query, variables = {}) => {
    const { token } = await resolveToken();
    if (!token) throw new Error('GitHub authentication required (sign in with `gh auth login` or add a token).');
    const r = await fetch(`${API}/graphql`, {
      method: 'POST',
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'comedy-harness',
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || j?.errors?.length) {
      const msg = j?.errors?.map((e) => e.message).join('; ') || j?.message || `HTTP ${r.status}`;
      throw new Error(`GitHub GraphQL error: ${msg}`);
    }
    return j?.data || {};
  };

  const repoPath = ({ owner, repo }) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const encodeRef = (ref) => String(ref || '').split('/').map(encodeURIComponent).join('/');

  const fetchChecks = async (rp, sha) => {
    if (!sha) return [];
    try {
      const [runs, st] = await Promise.all([
        call(`${repoPath(rp)}/commits/${encodeURIComponent(sha)}/check-runs?per_page=50`),
        call(`${repoPath(rp)}/commits/${encodeURIComponent(sha)}/status`),
      ]);
      return [
        ...(runs.check_runs || []).map((c) => ({
          id: c.id,
          name: c.name,
          status: c.status,
          conclusion: c.conclusion,
          state: c.conclusion || c.status,
          url: c.html_url,
          details: c.output?.title || c.output?.summary?.slice(0, 200) || '',
        })),
        ...(st.statuses || []).map((s) => ({
          id: s.id,
          name: s.context,
          status: s.state,
          conclusion: s.state,
          state: s.state,
          url: s.target_url,
          details: s.description || '',
        })),
      ];
    } catch { return []; }
  };

  const fetchReviewThreads = async (rp, number) => {
    try {
      const data = await graphql(`
        query($owner: String!, $repo: String!, $number: Int!) {
          repository(owner: $owner, name: $repo) {
            pullRequest(number: $number) {
              id
              isDraft
              mergeStateStatus
              autoMergeRequest { mergeMethod enabledAt }
              reviewDecision
              reviewThreads(first: 60) {
                nodes {
                  id
                  isResolved
                  isOutdated
                  path
                  line
                  originalLine
                  comments(first: 20) {
                    nodes {
                      databaseId
                      author { login }
                      body
                      createdAt
                    }
                  }
                }
              }
            }
          }
        }
      `, { owner: rp.owner, repo: rp.repo, number: Number(number) });
      const pr = data?.repository?.pullRequest;
      if (!pr) return null;
      return {
        nodeId: pr.id,
        mergeStateStatus: pr.mergeStateStatus || '',
        reviewDecision: pr.reviewDecision || '',
        autoMerge: pr.autoMergeRequest ? { enabled: true, method: pr.autoMergeRequest.mergeMethod } : { enabled: false },
        threads: (pr.reviewThreads?.nodes || []).map((t) => ({
          id: t.id,
          isResolved: !!t.isResolved,
          isOutdated: !!t.isOutdated,
          path: t.path || '',
          line: t.line || t.originalLine || null,
          comments: (t.comments?.nodes || []).map((c) => ({
            id: c.databaseId,
            author: c.author?.login || '',
            body: c.body || '',
            when: c.createdAt || '',
          })),
        })),
      };
    } catch { return null; }
  };

  return {
    isCliEnabled: cliEnabled,
    // A plain REST call with whatever sign-in there is (gh or a token), for checks like lib/selfupdate.js.
    api: (urlPath, opts = {}) => call(urlPath, { requireCli: false, ...opts }),

    async authStatus(force = false) {
      const gh = await probe(force);
      const useCliNow = cliEnabled();
      const { token, source } = await resolveToken({ requireCli: false });
      let login = '';
      if (token) {
        try { login = (await call('/user', { requireCli: false })).login || ''; } catch { /* token may lack read:user */ }
      }
      return {
        authenticated: !!token,
        source,
        login,
        useCli: useCliNow,
        cliRequired: useCliNow && !gh.token,
        ghInstalled: !!gh.installed,
        ghAuthenticated: !!gh.token,
        ghVersion: gh.version || '',
        ghBin: gh.bin || '',
        ghOnPath: !!gh.onPath,
        setupGuide: ghSetupGuide({
          platform,
          installed: !!gh.installed,
          authenticated: !!gh.token,
          version: gh.version || '',
          bin: gh.bin || '',
          onPath: !!gh.onPath,
        }),
      };
    },

    async hasToken() {
      const { token } = await resolveToken({ requireCli: false });
      return !!token;
    },

    async list(rp, state = 'open', { filter = '', q = '' } = {}) {
      if (filter === 'review_requested' || filter === 'mine' || q) {
        const parts = [`repo:${rp.owner}/${rp.repo}`, 'is:pr'];
        if (state === 'open') parts.push('is:open');
        else if (state === 'closed') parts.push('is:closed');
        else if (state === 'merged') parts.push('is:merged');
        if (filter === 'review_requested') parts.push('review-requested:@me');
        if (filter === 'mine') parts.push('author:@me');
        if (q) parts.push(q);
        const res = await call(`/search/issues?q=${encodeURIComponent(parts.join(' '))}&per_page=30`);
        return (res.items || []).map((p) => ({
          number: p.number,
          title: p.title,
          author: p.user?.login || '',
          draft: !!p.draft,
          state: p.pull_request?.merged_at ? 'merged' : p.state,
          head: '',
          base: '',
          updated: p.updated_at,
          url: p.html_url,
          labels: (p.labels || []).map((l) => l.name),
        }));
      }
      const st = state === 'all' ? 'all' : (state === 'closed' || state === 'merged') ? 'closed' : 'open';
      const prs = await call(`${repoPath(rp)}/pulls?state=${st}&per_page=30`);
      const filtered = state === 'merged' ? prs.filter((p) => !!p.merged_at) : prs;
      return filtered.map((p) => ({
        number: p.number,
        title: p.title,
        author: p.user?.login || '',
        draft: !!p.draft,
        state: p.merged_at ? 'merged' : p.state,
        head: p.head?.ref || '',
        headSha: p.head?.sha || '',
        base: p.base?.ref || '',
        updated: p.updated_at,
        url: p.html_url,
        labels: (p.labels || []).map((l) => l.name),
      }));
    },

    async forBranch(rp, branch, sha = '') {
      if (!branch && !sha) return null;
      let prs = [];
      if (branch) {
        prs = await call(`${repoPath(rp)}/pulls?head=${encodeURIComponent(`${rp.owner}:${branch}`)}&state=all&per_page=30`);
      }
      if (!prs.length) {
        prs = await call(`${repoPath(rp)}/pulls?state=all&per_page=30&sort=updated&direction=desc`);
      }
      const match = prs.find((p) => (branch && p.head?.ref === branch && p.state === 'open'))
        || prs.find((p) => (sha && p.head?.sha === sha))
        || prs.find((p) => (branch && p.head?.ref === branch));
      if (!match) return null;
      const checks = await fetchChecks(rp, match.head?.sha);
      return {
        number: match.number,
        title: match.title,
        state: match.merged_at ? 'merged' : match.state,
        draft: !!match.draft,
        head: match.head?.ref || '',
        headSha: match.head?.sha || '',
        base: match.base?.ref || '',
        url: match.html_url,
        checks,
      };
    },

    // One PR's state and checks, without its files and comments (the project panel's rows).
    async brief(rp, n) {
      const p = await call(`${repoPath(rp)}/pulls/${Number(n)}`);
      const checks = p.head?.sha ? await fetchChecks(rp, p.head.sha).catch(() => []) : [];
      return { number: p.number, title: p.title, state: p.merged_at ? 'merged' : p.state, draft: !!p.draft, head: p.head?.ref || '', base: p.base?.ref || '', url: p.html_url, checks };
    },

    async get(rp, n) {
      const num = Number(n);
      const base = `${repoPath(rp)}/pulls/${num}`;
      const [p, files, reviewComments, comments, gql] = await Promise.all([
        call(base),
        call(`${base}/files?per_page=100`),
        call(`${base}/comments?per_page=100`),
        call(`${repoPath(rp)}/issues/${num}/comments?per_page=50`),
        fetchReviewThreads(rp, num),
      ]);
      const checks = await fetchChecks(rp, p.head?.sha);
      return {
        number: p.number,
        nodeId: gql?.nodeId || p.node_id || '',
        title: p.title,
        body: p.body || '',
        author: p.user?.login || '',
        state: p.merged ? 'merged' : p.state,
        draft: !!p.draft,
        head: p.head?.ref || '',
        headSha: p.head?.sha || '',
        base: p.base?.ref || '',
        mergeable: p.mergeable,
        mergeableState: p.mergeable_state || gql?.mergeStateStatus || '',
        reviewDecision: gql?.reviewDecision || '',
        autoMerge: gql?.autoMerge || { enabled: !!p.auto_merge, method: p.auto_merge?.merge_method || '' },
        additions: p.additions,
        deletions: p.deletions,
        changedFiles: p.changed_files,
        url: p.html_url,
        labels: (p.labels || []).map((l) => l.name),
        files: files.map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch || '' })),
        reviewComments: reviewComments.map((c) => ({ id: c.id, inReplyTo: c.in_reply_to_id || null, path: c.path, line: c.line || c.original_line, author: c.user?.login || '', body: c.body, when: c.created_at })),
        reviewThreads: gql?.threads || [],
        comments: comments.map((c) => ({ id: c.id, author: c.user?.login || '', body: c.body, when: c.created_at })),
        checks,
      };
    },

    comment(rp, n, body) {
      return call(`${repoPath(rp)}/issues/${Number(n)}/comments`, { method: 'POST', body: { body: String(body) } }).then((c) => ({ id: c.id, url: c.html_url }));
    },

    create(rp, { title, body, head, base, draft }) {
      return call(`${repoPath(rp)}/pulls`, {
        method: 'POST',
        body: { title: String(title), body: String(body || ''), head: String(head), base: String(base), draft: !!draft },
      }).then((p) => ({ number: p.number, url: p.html_url, draft: !!p.draft }));
    },

    async update(rp, n, { title, body, state, base, draft } = {}) {
      const num = Number(n);
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.body = String(body);
      if (state === 'open' || state === 'closed') patch.state = state;
      if (base !== undefined) patch.base = String(base);
      let pr = null;
      if (Object.keys(patch).length) pr = await call(`${repoPath(rp)}/pulls/${num}`, { method: 'PATCH', body: patch });
      if (typeof draft === 'boolean') {
        const nodeId = pr?.node_id || (await call(`${repoPath(rp)}/pulls/${num}`)).node_id;
        const mut = draft ? 'convertPullRequestToDraft' : 'markPullRequestReadyForReview';
        await graphql(`mutation($id: ID!) { ${mut}(input: { pullRequestId: $id }) { pullRequest { id isDraft } } }`, { id: nodeId });
      }
      return { number: num, ok: true };
    },

    async merge(rp, n, { method = 'squash', commitTitle, commitMessage, deleteBranch = false } = {}) {
      const num = Number(n);
      const merge_method = ['merge', 'squash', 'rebase'].includes(method) ? method : 'squash';
      let headRef = '';
      if (deleteBranch) {
        try { headRef = (await call(`${repoPath(rp)}/pulls/${num}`)).head?.ref || ''; } catch { /* ignore */ }
      }
      const res = await call(`${repoPath(rp)}/pulls/${num}/merge`, {
        method: 'PUT',
        body: {
          merge_method,
          ...(commitTitle ? { commit_title: String(commitTitle) } : {}),
          ...(commitMessage ? { commit_message: String(commitMessage) } : {}),
        },
      });
      if (deleteBranch && headRef && !['main', 'master'].includes(headRef)) {
        await call(`${repoPath(rp)}/git/refs/heads/${encodeRef(headRef)}`, { method: 'DELETE' }).catch(() => {});
      }
      return { merged: !!res.merged, sha: res.sha || '', message: res.message || 'Merged.' };
    },

    async setAutoMerge(rp, n, { enabled = true, method = 'SQUASH' } = {}) {
      const p = await call(`${repoPath(rp)}/pulls/${Number(n)}`);
      const id = p.node_id;
      const m = ['MERGE', 'SQUASH', 'REBASE'].includes(String(method).toUpperCase()) ? String(method).toUpperCase() : 'SQUASH';
      if (enabled) {
        await graphql(`mutation($id: ID!, $m: PullRequestMergeMethod!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: $m }) { pullRequest { id } } }`, { id, m });
      } else {
        await graphql(`mutation($id: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $id }) { pullRequest { id } } }`, { id });
      }
      return { enabled: !!enabled, method: m };
    },

    async review(rp, n, { event = 'COMMENT', body = '', comments = [] } = {}) {
      const ev = ['APPROVE', 'REQUEST_CHANGES', 'COMMENT'].includes(String(event).toUpperCase()) ? String(event).toUpperCase() : 'COMMENT';
      const payload = { event: ev, body: String(body || '') };
      if (Array.isArray(comments) && comments.length) {
        payload.comments = comments.map((c) => ({
          path: String(c.path),
          line: Number(c.line),
          side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
          body: String(c.body),
        }));
      }
      const r = await call(`${repoPath(rp)}/pulls/${Number(n)}/reviews`, { method: 'POST', body: payload });
      return { id: r.id, state: r.state, url: r.html_url };
    },

    async inlineComment(rp, n, { path: filePath, line, side = 'RIGHT', body, inReplyTo } = {}) {
      const num = Number(n);
      if (inReplyTo) {
        const r = await call(`${repoPath(rp)}/pulls/${num}/comments/${Number(inReplyTo)}/replies`, {
          method: 'POST',
          body: { body: String(body || '') },
        });
        return { id: r.id, url: r.html_url };
      }
      const pr = await call(`${repoPath(rp)}/pulls/${num}`);
      const r = await call(`${repoPath(rp)}/pulls/${num}/comments`, {
        method: 'POST',
        body: {
          body: String(body || ''),
          commit_id: pr.head?.sha,
          path: String(filePath),
          line: Number(line),
          side: side === 'LEFT' ? 'LEFT' : 'RIGHT',
        },
      });
      return { id: r.id, url: r.html_url };
    },

    async resolveThread(threadId, resolved = true) {
      const mut = resolved ? 'resolveReviewThread' : 'unresolveReviewThread';
      const data = await graphql(`mutation($id: ID!) { ${mut}(input: { threadId: $id }) { thread { id isResolved } } }`, { id: String(threadId) });
      return { id: threadId, isResolved: !!data?.[mut]?.thread?.isResolved };
    },

    // ---- Issues
    async listIssues(rp, { state = 'open', labels = '', q = '', limit = 30 } = {}) {
      const perPage = Math.min(Math.max(Number(limit) || 30, 1), 100);
      if (q) {
        const parts = [`repo:${rp.owner}/${rp.repo}`, 'is:issue'];
        if (state !== 'all') parts.push(`is:${state === 'closed' ? 'closed' : 'open'}`);
        if (labels) parts.push(`label:${labels}`);
        parts.push(q);
        const res = await call(`/search/issues?q=${encodeURIComponent(parts.join(' '))}&per_page=${perPage}`);
        return (res.items || []).map((i) => ({
          number: i.number, title: i.title, state: i.state, author: i.user?.login || '',
          labels: (i.labels || []).map((l) => l.name), assignees: (i.assignees || []).map((a) => a.login),
          comments: i.comments || 0, updated: i.updated_at, url: i.html_url,
        }));
      }
      const st = state === 'all' ? 'all' : state === 'closed' ? 'closed' : 'open';
      const lbl = labels ? `&labels=${encodeURIComponent(labels)}` : '';
      const items = await call(`${repoPath(rp)}/issues?state=${st}${lbl}&per_page=${perPage}`);
      return items.filter((i) => !i.pull_request).map((i) => ({
        number: i.number, title: i.title, state: i.state, author: i.user?.login || '',
        labels: (i.labels || []).map((l) => l.name), assignees: (i.assignees || []).map((a) => a.login),
        comments: i.comments || 0, updated: i.updated_at, url: i.html_url,
      }));
    },

    async getIssue(rp, n) {
      const num = Number(n);
      const [i, comments] = await Promise.all([
        call(`${repoPath(rp)}/issues/${num}`),
        call(`${repoPath(rp)}/issues/${num}/comments?per_page=50`),
      ]);
      return {
        number: i.number, title: i.title, body: i.body || '', state: i.state, author: i.user?.login || '',
        labels: (i.labels || []).map((l) => l.name), assignees: (i.assignees || []).map((a) => a.login),
        created: i.created_at, updated: i.updated_at, url: i.html_url,
        comments: comments.map((c) => ({ id: c.id, author: c.user?.login || '', body: c.body, when: c.created_at })),
      };
    },

    // (a pull request is an issue there, so this is also how one gets its labels)
    async setPeople(rp, n, { labels, assignees, reviewers } = {}) {
      if (labels || assignees) await call(`${repoPath(rp)}/issues/${Number(n)}`, { method: 'PATCH', body: { ...(labels ? { labels } : {}), ...(assignees ? { assignees } : {}) } });
      if (reviewers?.length) await call(`${repoPath(rp)}/pulls/${Number(n)}/requested_reviewers`, { method: 'POST', body: { reviewers } });
    },
    createIssue(rp, { title, body = '', labels = [], assignees = [] }) {
      return call(`${repoPath(rp)}/issues`, {
        method: 'POST',
        body: { title: String(title), body: String(body || ''), ...(labels.length ? { labels } : {}), ...(assignees.length ? { assignees } : {}) },
      }).then((i) => ({ number: i.number, url: i.html_url }));
    },

    updateIssue(rp, n, { title, body, state, labels } = {}) {
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.body = String(body);
      if (state === 'open' || state === 'closed') patch.state = state;
      if (Array.isArray(labels)) patch.labels = labels;
      return call(`${repoPath(rp)}/issues/${Number(n)}`, { method: 'PATCH', body: patch }).then((i) => ({ number: i.number, state: i.state, url: i.html_url }));
    },

    commentIssue(rp, n, body) {
      return call(`${repoPath(rp)}/issues/${Number(n)}/comments`, { method: 'POST', body: { body: String(body) } }).then((c) => ({ id: c.id, url: c.html_url }));
    },

    // ---- GitHub Actions / Workflows
    async listWorkflows(rp) {
      const r = await call(`${repoPath(rp)}/actions/workflows?per_page=50`);
      return (r.workflows || []).map((w) => ({ id: w.id, name: w.name, path: w.path, state: w.state, url: w.html_url }));
    },

    async listWorkflowRuns(rp, { branch = '', status = '', limit = 15 } = {}) {
      const qs = new URLSearchParams({ per_page: String(Math.min(Math.max(Number(limit) || 15, 1), 50)) });
      if (branch) qs.set('branch', branch);
      if (status) qs.set('status', status);
      const r = await call(`${repoPath(rp)}/actions/runs?${qs.toString()}`);
      return (r.workflow_runs || []).map((run) => ({
        id: run.id, name: run.name, event: run.event, branch: run.head_branch, sha: run.head_sha?.slice(0, 7) || '',
        status: run.status, conclusion: run.conclusion || '', created: run.created_at, updated: run.updated_at, url: run.html_url,
      }));
    },

    async getWorkflowJobs(rp, runId) {
      const r = await call(`${repoPath(rp)}/actions/runs/${Number(runId)}/jobs?per_page=50`);
      return (r.jobs || []).map((j) => ({
        id: j.id, name: j.name, status: j.status, conclusion: j.conclusion || '', url: j.html_url,
        steps: (j.steps || []).filter((s) => s.conclusion === 'failure' || s.status === 'in_progress').map((s) => ({ name: s.name, status: s.status, conclusion: s.conclusion })),
      }));
    },

    // ---- What waiting for CI reads (lib/ciwait.js)
    async commitSha(rp, ref) { return (await call(`${repoPath(rp)}/commits/${encodeRef(ref)}`)).sha; },

    async prHead(rp, n) {
      const p = await call(`${repoPath(rp)}/pulls/${Number(n)}`);
      return { sha: p.head?.sha || '', branch: p.head?.ref || '', url: p.html_url, conflict: p.mergeable_state === 'dirty' };
    },

    async runInfo(rp, runId) {
      const r = await call(`${repoPath(rp)}/actions/runs/${Number(runId)}`);
      return { sha: r.head_sha, branch: r.head_branch || '', url: r.html_url, attempt: r.run_attempt || 1, status: r.status };
    },

    // Everything that checks a commit: its newest Actions runs with their jobs, and the checks of other services.
    // kept: the jobs of runs that are done, so waiting asks for them once.
    async ciState(rp, sha, kept = new Map()) {
      const at = `${repoPath(rp)}/commits/${encodeURIComponent(sha)}`;
      const [all, checks, st] = await Promise.all([
        call(`${repoPath(rp)}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=100`).catch((e) => { if (/\b40[34]\b|not found/i.test(e.message)) return null; throw e; }), // (a token that may not see Actions)
        call(`${at}/check-runs?per_page=100`),
        call(`${at}/status?per_page=100`),
      ]);
      const newest = new Map(); // the same workflow can start again for one commit (a label, a second event): the last one counts
      for (const r of all?.workflow_runs || []) {
        if (['issue_comment', 'issues', 'pull_request_review', 'pull_request_review_comment', 'schedule'].includes(r.event)) continue; // (not about the commit)
        const key = `${r.workflow_id}|${r.event}|${r.head_branch}`; const had = newest.get(key);
        if (!had || r.id > had.id) newest.set(key, r);
      }
      const runs = await Promise.all([...newest.values()].map(async (r) => {
        const key = `${r.id}|${r.run_attempt}|${r.updated_at}`;
        let jobs = kept.get(key);
        if (!jobs) {
          jobs = ((await call(`${repoPath(rp)}/actions/runs/${r.id}/jobs?per_page=100`)).jobs || []).map((j) => ({
            id: j.id, name: j.name, url: j.html_url, labels: j.labels || [], runner: j.runner_name || '', steps: (j.steps || []).length,
            status: j.status === 'waiting' ? 'completed' : j.status, conclusion: j.status === 'waiting' ? 'action_required' : j.conclusion || '', // (waiting: for a person to approve it)
            failedStep: (j.steps || []).find((s) => s.conclusion === 'failure')?.name || '', created: j.created_at, ended: j.completed_at,
          }));
          if (r.status === 'completed') kept.set(key, jobs);
        }
        return { id: r.id, name: r.name || 'workflow', url: r.html_url, attempt: r.run_attempt || 1, status: r.status, conclusion: r.conclusion || '', created: r.run_started_at || r.created_at, jobs };
      }));
      return {
        runs,
        others: [
          ...(checks.check_runs || []).filter((c) => !all || c.app?.slug !== 'github-actions').map((c) => ({ name: c.name, state: c.conclusion || c.status, url: c.html_url, details: c.output?.title || '', pending: c.status !== 'completed' })),
          ...(st.statuses || []).map((s) => ({ name: s.context, state: s.state, url: s.target_url || '', details: s.description || '', pending: s.state === 'pending' })),
        ],
      };
    },

    // The reasons GitHub wrote on a job ("The run was canceled by @name.").
    async jobNotes(rp, jobId) {
      const r = await call(`${repoPath(rp)}/check-runs/${Number(jobId)}/annotations?per_page=30`);
      const list = Array.isArray(r) ? r : [];
      return ['failure', 'warning'].flatMap((level) => list.filter((a) => a.annotation_level === level)).map((a) => a.message || a.title || '');
    },

    async getJobLogs(rp, jobId, maxChars = 24000) {
      const text = await call(`${repoPath(rp)}/actions/jobs/${Number(jobId)}/logs`, { rawText: true, timeout: 45000 });
      return text.length > maxChars ? `…[earlier log lines omitted]\n${text.slice(-maxChars)}` : text;
    },

    async rerunFailedJobs(rp, runId) {
      await call(`${repoPath(rp)}/actions/runs/${Number(runId)}/rerun-failed-jobs`, { method: 'POST' });
      return { ok: true, runId: Number(runId) };
    },

    async triggerWorkflow(rp, workflowId, ref, inputs = {}) {
      await call(`${repoPath(rp)}/actions/workflows/${encodeURIComponent(workflowId)}/dispatches`, {
        method: 'POST',
        body: { ref: String(ref), inputs },
      });
      return { ok: true };
    },

    // ---- Repositories
    async listRepos({ q = '', limit = 30 } = {}) {
      const perPage = Math.min(Math.max(Number(limit) || 30, 1), 100);
      if (q) {
        const res = await call(`/search/repositories?q=${encodeURIComponent(q)}&per_page=${perPage}`);
        return (res.items || []).map((r) => ({ fullName: r.full_name, owner: r.owner?.login || '', name: r.name, private: !!r.private, defaultBranch: r.default_branch, description: r.description || '', cloneUrl: r.clone_url, url: r.html_url, updated: r.updated_at }));
      }
      const repos = await call(`/user/repos?sort=updated&per_page=${perPage}`);
      return repos.map((r) => ({ fullName: r.full_name, owner: r.owner?.login || '', name: r.name, private: !!r.private, defaultBranch: r.default_branch, description: r.description || '', cloneUrl: r.clone_url, url: r.html_url, updated: r.updated_at }));
    },

    defaultBranch(rp) { return call(repoPath(rp)).then((r) => r.default_branch); },
  };
}
