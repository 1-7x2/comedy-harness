// Multi-Forge Code Host Abstraction & Headless CI Template (Step 35).
// Unified ForgeProvider interface for:
//   - GitHub (wraps lib/github.js: `gh` CLI / REST / GraphQL)
//   - GitLab (`glab` CLI if installed, else REST v4 with token from Settings or GITLAB_TOKEN/GL_TOKEN)
//   - Gitea / Forgejo (REST v1 with token from Settings or GITEA_TOKEN/FORGEJO_TOKEN)
// Auto-matched from `git remote` URLs (and user-configured self-hosted forges in settings.forges).
// Also generates the documented `.github/workflows/comedy.yml` template for `comedy ci-init`.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { remoteUrl as gitRemoteUrl } from './git.js';
import { asText } from './cmdoutput.js';

const GLAB_OK_TTL = 5 * 60 * 1000;
const GLAB_MISS_TTL = 5 * 1000;
const glabCache = new Map(); // host -> { at, installed, authenticated, token, version, bin }

function runBin(bin, args, timeout = 6000) {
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

export async function probeGlabCli(force = false, host = 'gitlab.com') {
  const h = String(host || 'gitlab.com').toLowerCase();
  const cached = glabCache.get(h);
  const now = Date.now();
  if (!force && cached && now - cached.at < (cached.installed && cached.token ? GLAB_OK_TTL : GLAB_MISS_TTL)) {
    return cached;
  }
  const ver = await runBin('glab', ['--version'], 4000);
  if (ver.code !== 0) {
    const miss = { at: now, installed: false, authenticated: false, token: '', version: '', bin: '' };
    glabCache.set(h, miss);
    return miss;
  }
  const version = (ver.out.match(/glab version ([\d.]+)/i) || [])[1] || ver.out.split(/\r?\n/)[0] || '';
  let token = '';
  const tokCfg = await runBin('glab', ['config', 'get', 'token', '--host', h], 5000);
  if (tokCfg.code === 0 && tokCfg.out && !/^not found/i.test(tokCfg.out)) {
    token = tokCfg.out.split(/\r?\n/)[0].trim();
  }
  if (!token) {
    const st = await runBin('glab', ['auth', 'status', '-t', '--hostname', h], 5000);
    const m = /Token:\s*(\S+)/i.exec(`${st.out}\n${st.err}`);
    if (m && m[1] && !/^\*+$/.test(m[1])) token = m[1].trim();
  }
  const entry = { at: now, installed: true, authenticated: !!token, token, version, bin: 'glab' };
  glabCache.set(h, entry);
  return entry;
}

export function clearGlabCache() {
  glabCache.clear();
}

function normalizeConfiguredHosts(configured = []) {
  const out = [];
  if (Array.isArray(configured)) {
    for (const item of configured) {
      if (item && typeof item === 'object' && item.host) {
        out.push({
          host: String(item.host).trim().toLowerCase(),
          kind: String(item.kind || item.type || '').trim().toLowerCase(),
          baseUrl: String(item.baseUrl || item.url || '').trim().replace(/\/+$/, ''),
          tokenKey: String(item.tokenKey || '').trim(),
        });
      }
    }
  } else if (configured && typeof configured === 'object') {
    for (const [host, val] of Object.entries(configured)) {
      if (!val || typeof val !== 'object') continue;
      out.push({
        host: String(host).trim().toLowerCase(),
        kind: String(val.kind || val.type || '').trim().toLowerCase(),
        baseUrl: String(val.baseUrl || val.url || '').trim().replace(/\/+$/, ''),
        tokenKey: String(val.tokenKey || '').trim(),
      });
    }
  }
  return out;
}

export function classifyForgeHost(host, configuredHosts = []) {
  const h = String(host || '').trim().toLowerCase();
  const hostNoPort = h.replace(/:\d+$/, '');
  const custom = normalizeConfiguredHosts(configuredHosts).find(
    (c) => c.host === h || c.host === hostNoPort,
  );
  if (custom && ['github', 'gitlab', 'gitea', 'forgejo'].includes(custom.kind)) {
    return {
      kind: custom.kind === 'forgejo' ? 'gitea' : custom.kind,
      baseUrl: custom.baseUrl || '',
      tokenKey: custom.tokenKey || '',
    };
  }
  if (hostNoPort === 'github.com' || hostNoPort.endsWith('.github.com') || /^github\./.test(hostNoPort)) {
    return { kind: 'github', baseUrl: hostNoPort === 'github.com' ? 'https://api.github.com' : `https://${h}/api/v3`, tokenKey: '' };
  }
  if (hostNoPort === 'gitlab.com' || hostNoPort.endsWith('.gitlab.com') || /^gitlab\./.test(hostNoPort)) {
    return { kind: 'gitlab', baseUrl: `https://${h}`, tokenKey: '' };
  }
  if (
    hostNoPort === 'codeberg.org'
    || hostNoPort === 'gitea.com'
    || hostNoPort.endsWith('.gitea.com')
    || /^gitea\./.test(hostNoPort)
    || /^forgejo\./.test(hostNoPort)
  ) {
    return { kind: 'gitea', baseUrl: `https://${h}`, tokenKey: '' };
  }
  return { kind: 'unknown', baseUrl: `https://${h}`, tokenKey: '' };
}

// Parse any git remote URL (HTTPS, HTTP, SSH, SCP-style git@host:path) into a normalized forge descriptor.
export function parseRemoteUrl(rawUrl, configuredHosts = []) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;

  let protocol = 'https:';
  let host = '';
  let pathname = '';

  if (/^(https?|ssh|git):\/\//i.test(s)) {
    let u;
    try { u = new URL(s); } catch { return null; }
    protocol = u.protocol.toLowerCase();
    host = u.host.toLowerCase();
    // The port of an ssh address is SSH's, not the one its web address answers on (GitLab in Docker: ssh://git@host:2222/…).
    if (protocol === 'ssh:' || protocol === 'git:') { const name = u.hostname.toLowerCase(); const mine = normalizeConfiguredHosts(configuredHosts); if (!mine.some((c) => c.host === host)) host = mine.find((c) => c.host.replace(/:\d+$/, '') === name)?.host || name; }
    pathname = u.pathname || '';
  } else {
    // SCP-style SSH URL: git@host:owner/repo.git (or host:group/sub/repo.git)
    const scp = /^(?:[^@\s/]+@)?([A-Za-z0-9.-]+(?::\d+)?):([^:\s].*)$/.exec(s);
    if (!scp) return null;
    host = scp[1].toLowerCase();
    pathname = `/${scp[2]}`;
  }

  host = { 'ssh.github.com': 'github.com', 'www.github.com': 'github.com', 'altssh.gitlab.com': 'gitlab.com', 'www.gitlab.com': 'gitlab.com' }[host] || host;
  const cleanPath = pathname.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/i, '');
  const segs = cleanPath.split('/').filter(Boolean);
  if (segs.length < 2) return null;

  const repo = segs.at(-1);
  const owner = segs.slice(0, -1).join('/');
  const projectPath = `${owner}/${repo}`;
  const classified = classifyForgeHost(host, configuredHosts);
  const defaultOrigin = `${protocol === 'http:' ? 'http:' : 'https:'}//${host}`;
  const baseUrl = classified.baseUrl || defaultOrigin;

  return {
    kind: classified.kind,
    host,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    tokenKey: classified.tokenKey || '',
    owner,
    repo,
    projectPath,
    rawUrl: s,
  };
}

// ---- GitHub ForgeProvider wrapper (delegates to existing lib/github.js)
export function createGitHubForge(github) {
  return {
    kind: 'github',
    raw: github,
    api: (p, o) => github.api(p, o),
    authStatus: (force = false) => github.authStatus(force),
    hasToken: () => github.hasToken(),
    listPrs: async (rp, state = 'open', opts = {}) => (await github.list(rp, state, opts)).map((p) => ({ ...p, forge: 'github' })),
    forBranch: async (rp, branch, sha = '') => {
      const pr = await github.forBranch(rp, branch, sha);
      return pr ? { ...pr, forge: 'github' } : null;
    },
    getPr: async (rp, n) => ({ ...(await github.get(rp, n)), forge: 'github' }),
    createPr: (rp, opts) => github.create(rp, opts),
    updatePr: (rp, n, opts) => github.update(rp, n, opts),
    mergePr: (rp, n, opts) => github.merge(rp, n, opts),
    commentPr: (rp, n, body) => github.comment(rp, n, body),
    reviewPr: (rp, n, opts) => github.review(rp, n, opts),
    inlineComment: (rp, n, opts) => github.inlineComment(rp, n, opts),
    resolveThread: (id, resolved = true) => github.resolveThread(id, resolved),
    setAutoMerge: (rp, n, opts) => github.setAutoMerge(rp, n, opts),
    listIssues: (rp, opts = {}) => github.listIssues(rp, opts),
    getIssue: (rp, n) => github.getIssue(rp, n),
    createIssue: (rp, opts) => github.createIssue(rp, opts),
    updateIssue: (rp, n, opts) => github.updateIssue(rp, n, opts),
    commentIssue: (rp, n, body) => github.commentIssue(rp, n, body),
    listChecks: async (rp, n) => (await github.get(rp, n)).checks || [],
    listWorkflows: (rp) => github.listWorkflows(rp),
    listWorkflowRuns: (rp, opts = {}) => github.listWorkflowRuns(rp, opts),
    getWorkflowJobs: (rp, runId) => github.getWorkflowJobs(rp, runId),
    getJobLogs: (rp, jobId, maxChars) => github.getJobLogs(rp, jobId, maxChars),
    rerunFailedJobs: (rp, runId) => github.rerunFailedJobs(rp, runId),
    triggerWorkflow: (rp, workflowId, ref, inputs) => github.triggerWorkflow(rp, workflowId, ref, inputs),
    listRepos: (opts = {}) => github.listRepos(opts),
    defaultBranch: (rp) => github.defaultBranch(rp),
  };
}

// ---- GitLab ForgeProvider (`glab` CLI if present, else REST v4 with token from Settings or env)
export function createGitLabForge({
  baseUrl = 'https://gitlab.com',
  host = '',
  tokenOf = async () => '',
  useCli = () => true,
  probe = probeGlabCli,
  fetchImpl = globalThis.fetch,
} = {}) {
  const origin = String(baseUrl || 'https://gitlab.com').replace(/\/+$/, '');
  const apiBase = /\/api\/v4$/i.test(origin) ? origin : `${origin}/api/v4`;
  const hostName = host || (() => { try { return new URL(origin).host.toLowerCase(); } catch { return 'gitlab.com'; } })();

  async function resolveToken() {
    const cliOn = typeof useCli === 'function' ? !!useCli() : !!useCli;
    if (cliOn) {
      const gl = await probe(false, hostName).catch(() => ({ installed: false, token: '' }));
      if (gl?.token) return { token: gl.token, source: 'glab', gl };
    }
    const manual = String((await tokenOf(hostName)) || '').trim();
    if (manual) return { token: manual, source: 'pat' };
    const envTok = String(process.env.GITLAB_TOKEN || process.env.GL_TOKEN || '').trim();
    if (envTok) return { token: envTok, source: 'env' };
    if (!cliOn) {
      const gl = await probe(false, hostName).catch(() => ({ installed: false, token: '' }));
      if (gl?.token) return { token: gl.token, source: 'glab', gl };
    }
    return { token: '', source: 'none' };
  }

  async function call(urlPath, { method = 'GET', body, bytes, type = '', rawText = false, timeout = 30000 } = {}) {
    const { token } = await resolveToken();
    const r = await fetchImpl(`${apiBase}${urlPath}`, {
      method,
      headers: {
        accept: rawText ? 'text/plain' : 'application/json',
        'user-agent': 'comedy-harness',
        ...(token ? { 'private-token': token } : {}),
        ...(bytes ? { 'content-type': type || 'application/octet-stream' } : body ? { 'content-type': 'application/json' } : {}),
      },
      body: bytes || (body ? JSON.stringify(body) : undefined),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
    });
    if (rawText && r.ok) return r.text();
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = r.status === 401 && !token ? `it only answers this when the user is signed in: they add a token for ${hostName} in Settings` : j?.message || j?.error || `HTTP ${r.status}`;
      throw new Error(`GitLab answered ${r.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    }
    return j;
  }

  const projId = (rp) => encodeURIComponent(rp.projectPath || `${rp.owner}/${rp.repo}`);
  const mapMrState = (st) => (st === 'opened' ? 'open' : st || 'open');
  const toGlMrState = (st) => (st === 'open' ? 'opened' : st === 'closed' ? 'closed' : st === 'merged' ? 'merged' : 'all');

  const normMr = (p) => ({
    number: p.iid ?? p.number,
    title: p.title || '',
    author: p.author?.username || p.author?.name || '',
    draft: !!(p.draft || p.work_in_progress),
    state: mapMrState(p.state),
    head: p.source_branch || '',
    headSha: p.sha || p.diff_refs?.head_sha || '',
    base: p.target_branch || '',
    updated: p.updated_at || '',
    url: p.web_url || '',
    labels: Array.isArray(p.labels) ? p.labels : [],
    forge: 'gitlab',
  });

  const normPipelineCheck = (pl) => ({
    id: pl.id,
    name: pl.name || `pipeline #${pl.id}`,
    status: pl.status,
    conclusion: pl.status === 'success' ? 'success' : pl.status === 'failed' ? 'failure' : pl.status,
    state: pl.status === 'failed' ? 'failure' : pl.status,
    url: pl.web_url || '',
    details: pl.ref || '',
  });

  return {
    kind: 'gitlab',
    baseUrl: origin,
    api: Object.assign((p, o) => call(p, o), { address: (p) => `${apiBase}${p}` }), // for lib/hostcode.js
    async authStatus(force = false) {
      const gl = await probe(force, hostName).catch(() => ({ installed: false, authenticated: false, token: '', version: '' }));
      const { token, source } = await resolveToken();
      let login = '';
      if (token) {
        try { login = (await call('/user'))?.username || ''; } catch { /* token may lack read_user */ }
      }
      return {
        forge: 'gitlab',
        host: hostName,
        authenticated: !!token,
        source,
        login,
        glabInstalled: !!gl.installed,
        glabAuthenticated: !!gl.token,
        glabVersion: gl.version || '',
      };
    },
    async hasToken() {
      return !!(await resolveToken()).token;
    },
    async listPrs(rp, state = 'open', { filter = '', q = '' } = {}) {
      const qs = new URLSearchParams({ state: toGlMrState(state), per_page: '30' });
      if (filter === 'mine') qs.set('scope', 'created_by_me');
      if (filter === 'review_requested') qs.set('scope', 'assigned_to_me');
      if (q) qs.set('search', q);
      const items = await call(`/projects/${projId(rp)}/merge_requests?${qs.toString()}`);
      return (Array.isArray(items) ? items : []).map(normMr);
    },
    async forBranch(rp, branch, sha = '') {
      if (!branch && !sha) return null;
      const qs = new URLSearchParams({ state: 'all', per_page: '20' });
      if (branch) qs.set('source_branch', branch);
      const items = await call(`/projects/${projId(rp)}/merge_requests?${qs.toString()}`);
      const list = Array.isArray(items) ? items : [];
      const hit = list.find((p) => p.state === 'opened' && (!branch || p.source_branch === branch))
        || list.find((p) => sha && p.sha === sha)
        || list[0];
      if (!hit) return null;
      const checks = await this.listChecks(rp, hit.iid).catch(() => []);
      return { ...normMr(hit), checks };
    },
    async getPr(rp, n) {
      const iid = Number(n);
      const [p, changes, notes, pipelines] = await Promise.all([
        call(`/projects/${projId(rp)}/merge_requests/${iid}`),
        call(`/projects/${projId(rp)}/merge_requests/${iid}/changes`).catch(() => ({ changes: [] })),
        call(`/projects/${projId(rp)}/merge_requests/${iid}/notes?per_page=50`).catch(() => []),
        call(`/projects/${projId(rp)}/merge_requests/${iid}/pipelines?per_page=10`).catch(() => []),
      ]);
      const files = (changes?.changes || []).map((c) => ({
        path: c.new_path || c.old_path || '',
        status: c.new_file ? 'added' : c.deleted_file ? 'removed' : c.renamed_file ? 'renamed' : 'modified',
        additions: 0,
        deletions: 0,
        patch: c.diff || '',
      }));
      return {
        ...normMr(p),
        body: p.description || '',
        mergeable: p.merge_status === 'can_be_merged' ? true : p.has_conflicts ? false : null,
        mergeableState: p.detailed_merge_status || p.merge_status || '',
        reviewDecision: '',
        autoMerge: { enabled: !!p.merge_when_pipeline_succeeds, method: '' },
        additions: 0,
        deletions: 0,
        changedFiles: files.length,
        files,
        reviewComments: [],
        reviewThreads: [],
        comments: (Array.isArray(notes) ? notes : []).filter((c) => !c.system).map((c) => ({
          id: c.id, author: c.author?.username || '', body: c.body || '', when: c.created_at || '',
        })),
        checks: (Array.isArray(pipelines) ? pipelines : []).slice(0, 5).map(normPipelineCheck),
      };
    },
    async createPr(rp, { title, body = '', head, base, draft = false }) {
      const finalTitle = draft && !/^draft:/i.test(String(title)) ? `Draft: ${title}` : String(title);
      const p = await call(`/projects/${projId(rp)}/merge_requests`, {
        method: 'POST',
        body: { title: finalTitle, description: String(body || ''), source_branch: String(head), target_branch: String(base) },
      });
      return { number: p.iid, url: p.web_url, draft: !!(p.draft || draft) };
    },
    async updatePr(rp, n, { title, body, state, base } = {}) {
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.description = String(body);
      if (state === 'closed') patch.state_event = 'close';
      if (state === 'open') patch.state_event = 'reopen';
      if (base !== undefined) patch.target_branch = String(base);
      await call(`/projects/${projId(rp)}/merge_requests/${Number(n)}`, { method: 'PUT', body: patch });
      return { number: Number(n), ok: true };
    },
    async mergePr(rp, n, { method = 'squash', commitMessage, deleteBranch = false } = {}) {
      const r = await call(`/projects/${projId(rp)}/merge_requests/${Number(n)}/merge`, {
        method: 'PUT',
        body: {
          squash: method === 'squash',
          should_remove_source_branch: !!deleteBranch,
          ...(commitMessage ? { merge_commit_message: String(commitMessage) } : {}),
        },
      });
      return { merged: r.state === 'merged', sha: r.merge_commit_sha || '', message: r.state === 'merged' ? 'Merged.' : (r.merge_error || 'Merge requested.') };
    },
    async commentPr(rp, n, body) {
      const c = await call(`/projects/${projId(rp)}/merge_requests/${Number(n)}/notes`, { method: 'POST', body: { body: String(body) } });
      return { id: c.id, url: '' };
    },
    async reviewPr(rp, n, { event = 'COMMENT', body = '' } = {}) {
      const ev = String(event || 'COMMENT').toUpperCase();
      if (ev === 'APPROVE') {
        await call(`/projects/${projId(rp)}/merge_requests/${Number(n)}/approve`, { method: 'POST' });
      }
      if (body) await this.commentPr(rp, n, body);
      return { id: Number(n), state: ev, url: '' };
    },
    async listIssues(rp, { state = 'open', labels = '', q = '', limit = 30 } = {}) {
      const qs = new URLSearchParams({
        state: state === 'open' ? 'opened' : state === 'closed' ? 'closed' : 'all',
        per_page: String(Math.min(Math.max(Number(limit) || 30, 1), 100)),
      });
      if (labels) qs.set('labels', labels);
      if (q) qs.set('search', q);
      const items = await call(`/projects/${projId(rp)}/issues?${qs.toString()}`);
      return (Array.isArray(items) ? items : []).map((i) => ({
        number: i.iid, title: i.title, state: i.state === 'opened' ? 'open' : i.state,
        author: i.author?.username || '', labels: i.labels || [],
        assignees: (i.assignees || []).map((a) => a.username),
        comments: i.user_notes_count || 0, updated: i.updated_at || '', url: i.web_url || '',
      }));
    },
    async getIssue(rp, n) {
      const iid = Number(n);
      const [i, notes] = await Promise.all([
        call(`/projects/${projId(rp)}/issues/${iid}`),
        call(`/projects/${projId(rp)}/issues/${iid}/notes?per_page=50`).catch(() => []),
      ]);
      return {
        number: i.iid, title: i.title, body: i.description || '', state: i.state === 'opened' ? 'open' : i.state,
        author: i.author?.username || '', labels: i.labels || [],
        assignees: (i.assignees || []).map((a) => a.username),
        created: i.created_at || '', updated: i.updated_at || '', url: i.web_url || '',
        comments: (Array.isArray(notes) ? notes : []).filter((c) => !c.system).map((c) => ({
          id: c.id, author: c.author?.username || '', body: c.body || '', when: c.created_at || '',
        })),
      };
    },
    async createIssue(rp, { title, body = '', labels = [] }) {
      const i = await call(`/projects/${projId(rp)}/issues`, {
        method: 'POST',
        body: { title: String(title), description: String(body || ''), ...(labels.length ? { labels: labels.join(',') } : {}) },
      });
      return { number: i.iid, url: i.web_url || '' };
    },
    async updateIssue(rp, n, { title, body, state, labels } = {}) {
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.description = String(body);
      if (state === 'closed') patch.state_event = 'close';
      if (state === 'open') patch.state_event = 'reopen';
      if (Array.isArray(labels)) patch.labels = labels.join(',');
      const i = await call(`/projects/${projId(rp)}/issues/${Number(n)}`, { method: 'PUT', body: patch });
      return { number: i.iid, state: i.state === 'opened' ? 'open' : i.state, url: i.web_url || '' };
    },
    async commentIssue(rp, n, body) {
      const c = await call(`/projects/${projId(rp)}/issues/${Number(n)}/notes`, { method: 'POST', body: { body: String(body) } });
      return { id: c.id, url: '' };
    },
    async listChecks(rp, n) {
      const pipelines = await call(`/projects/${projId(rp)}/merge_requests/${Number(n)}/pipelines?per_page=10`);
      return (Array.isArray(pipelines) ? pipelines : []).map(normPipelineCheck);
    },
    // What waiting for CI reads (lib/ciwait.js): the newest pipeline of each kind on a commit, with its jobs in
    // GitHub's words. A job that was run again is listed once per try: the last try counts, their number is the attempt.
    async ciState(rp, sha) {
      const all = await call(`/projects/${projId(rp)}/pipelines?sha=${encodeURIComponent(sha)}&per_page=50`);
      const newest = new Map();
      for (const pl of Array.isArray(all) ? all : []) { const key = `${pl.source}|${pl.ref}`; if (!(newest.get(key)?.id > pl.id)) newest.set(key, pl); }
      const over = { success: 'success', failed: 'failure', canceled: 'cancelled', skipped: 'skipped', manual: 'manual' };
      const runs = await Promise.all([...newest.values()].map(async (pl) => {
        const tries = new Map();
        for (const j of await call(`/projects/${projId(rp)}/pipelines/${pl.id}/jobs?include_retried=true&per_page=100`) || []) tries.set(j.name, [...(tries.get(j.name) || []), j]);
        const jobs = [...tries.values()].map((list) => list.sort((a, b) => b.id - a.id)[0]).map((j) => ({
          id: j.id, name: j.name, url: j.web_url || '', labels: j.tag_list || [], runner: j.runner?.description || '', steps: j.started_at ? 1 : 0, failedStep: '',
          status: over[j.status] ? 'completed' : j.status === 'pending' ? 'queued' : j.status === 'running' ? 'in_progress' : 'waiting',
          conclusion: j.status === 'failed' && j.allow_failure ? 'neutral' : over[j.status] || '', notes: j.failure_reason && j.failure_reason !== 'script_failure' ? [j.failure_reason] : [], created: j.created_at, ended: j.finished_at,
        }));
        return { id: pl.id, name: `Pipeline #${pl.id}`, url: pl.web_url || '', attempt: Math.max(1, ...[...tries.values()].map((l) => l.length)), status: over[pl.status] ? 'completed' : pl.status, conclusion: over[pl.status] || '', created: pl.created_at, jobs };
      }));
      return { runs, others: [] };
    },
    getJobLogs: (rp, jobId) => call(`/projects/${projId(rp)}/jobs/${Number(jobId)}/trace`, { rawText: true, timeout: 45000 }),
    async rerunFailedJobs(rp, pipelineId) {
      await call(`/projects/${projId(rp)}/pipelines/${Number(pipelineId)}/retry`, { method: 'POST' });
      return { ok: true, runId: Number(pipelineId) };
    },
    async listWorkflowRuns(rp, { branch = '', status = '', limit = 15 } = {}) {
      const qs = new URLSearchParams({ per_page: String(Math.min(Math.max(Number(limit) || 15, 1), 50)) });
      if (branch) qs.set('ref', branch);
      if (status) qs.set('status', status);
      const items = await call(`/projects/${projId(rp)}/pipelines?${qs.toString()}`);
      return (Array.isArray(items) ? items : []).map((pl) => ({
        id: pl.id, name: `Pipeline #${pl.id}`, event: pl.source || 'push', branch: pl.ref || '',
        sha: String(pl.sha || '').slice(0, 7), status: pl.status, conclusion: pl.status === 'failed' ? 'failure' : pl.status,
        created: pl.created_at || '', updated: pl.updated_at || '', url: pl.web_url || '',
      }));
    },
    async listRepos({ q = '', limit = 30 } = {}) {
      const qs = new URLSearchParams({ membership: 'true', order_by: 'updated_at', per_page: String(Math.min(Math.max(Number(limit) || 30, 1), 100)) });
      if (q) qs.set('search', q);
      const items = await call(`/projects?${qs.toString()}`);
      return (Array.isArray(items) ? items : []).map((r) => ({
        fullName: r.path_with_namespace, owner: r.namespace?.full_path || '', name: r.path || r.name,
        private: r.visibility !== 'public', defaultBranch: r.default_branch || 'main',
        description: r.description || '', cloneUrl: r.http_url_to_repo || '', url: r.web_url || '', updated: r.last_activity_at || '',
      }));
    },
    async defaultBranch(rp) {
      const r = await call(`/projects/${projId(rp)}`);
      return r?.default_branch || 'main';
    },
  };
}

// ---- Gitea / Forgejo ForgeProvider (REST v1)
export function createGiteaForge({
  baseUrl = 'https://codeberg.org',
  host = '',
  tokenOf = async () => '',
  fetchImpl = globalThis.fetch,
} = {}) {
  const origin = String(baseUrl || 'https://codeberg.org').replace(/\/+$/, '');
  const apiBase = /\/api\/v1$/i.test(origin) ? origin : `${origin}/api/v1`;
  const hostName = host || (() => { try { return new URL(origin).host.toLowerCase(); } catch { return 'codeberg.org'; } })();

  async function resolveToken() {
    const manual = String((await tokenOf(hostName)) || '').trim();
    if (manual) return { token: manual, source: 'pat' };
    const envTok = String(process.env.GITEA_TOKEN || process.env.FORGEJO_TOKEN || '').trim();
    if (envTok) return { token: envTok, source: 'env' };
    return { token: '', source: 'none' };
  }

  async function call(urlPath, { method = 'GET', body, form, rawText = false, timeout = 30000 } = {}) {
    const { token } = await resolveToken();
    const r = await fetchImpl(`${apiBase}${urlPath}`, {
      method,
      headers: {
        accept: rawText ? 'text/plain' : 'application/json',
        'user-agent': 'comedy-harness',
        ...(token ? { authorization: `token ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: form || (body ? JSON.stringify(body) : undefined),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
    });
    if (rawText && r.ok) return r.text();
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      throw new Error(`Gitea/Forgejo answered ${r.status}${r.status === 401 && !token ? ': it only answers this when the user is signed in: they add a token for it in Settings' : j?.message ? `: ${j.message}` : ''}.`);
    }
    return j;
  }

  const repoPath = (rp) => `/repos/${encodeURIComponent(rp.owner)}/${encodeURIComponent(rp.repo)}`;
  const normPr = (p) => ({
    number: p.number,
    title: p.title || '',
    author: p.user?.login || p.user?.username || '',
    draft: !!(p.draft || /^wip:/i.test(p.title || '')),
    state: p.merged ? 'merged' : (p.state || 'open'),
    head: p.head?.ref || '',
    headSha: p.head?.sha || '',
    base: p.base?.ref || '',
    updated: p.updated_at || '',
    url: p.html_url || p.url || '',
    labels: (p.labels || []).map((l) => l.name),
    forge: 'gitea',
  });

  const fetchStatuses = async (rp, sha) => {
    if (!sha) return [];
    const items = await call(`${repoPath(rp)}/commits/${encodeURIComponent(sha)}/statuses`).catch(() => []);
    return (Array.isArray(items) ? items : []).map((s) => ({
      id: s.id, name: s.context || 'status', status: s.status || s.state,
      conclusion: s.status || s.state, state: s.status || s.state,
      url: s.target_url || '', details: s.description || '',
    }));
  };

  return {
    kind: 'gitea',
    baseUrl: origin,
    api: (p, o) => call(p, o), // for lib/hostcode.js
    async authStatus() {
      const { token, source } = await resolveToken();
      let login = '';
      if (token) {
        try { const u = await call('/user'); login = u?.login || u?.username || ''; } catch { /* ignore */ }
      }
      return { forge: 'gitea', host: hostName, authenticated: !!token, source, login };
    },
    async hasToken() {
      return !!(await resolveToken()).token;
    },
    async listPrs(rp, state = 'open', { q = '' } = {}) {
      const st = state === 'all' ? 'all' : state === 'closed' ? 'closed' : 'open';
      const items = await call(`${repoPath(rp)}/pulls?state=${st}&limit=30`);
      const list = (Array.isArray(items) ? items : []).map(normPr);
      if (!q) return list;
      const needle = q.toLowerCase();
      return list.filter((p) => p.title.toLowerCase().includes(needle) || p.head.toLowerCase().includes(needle));
    },
    async forBranch(rp, branch, sha = '') {
      if (!branch && !sha) return null;
      let fallback = null;
      for (let page = 1; page <= 10; page++) {
        const items = await call(`${repoPath(rp)}/pulls?state=all&limit=50&page=${page}`);
        const prs = (Array.isArray(items) ? items : []).map(normPr);
        const openHit = prs.find((p) => branch && p.head === branch && p.state === 'open');
        if (openHit) return { ...openHit, checks: await fetchStatuses(rp, openHit.headSha) };
        fallback ||= prs.find((p) => sha && p.headSha === sha) || prs.find((p) => branch && p.head === branch) || null;
        if (prs.length < 50) break;
      }
      if (!fallback) return null;
      const checks = await fetchStatuses(rp, fallback.headSha);
      return { ...fallback, checks };
    },
    async getPr(rp, n) {
      const num = Number(n);
      const [p, files, comments] = await Promise.all([
        call(`${repoPath(rp)}/pulls/${num}`),
        call(`${repoPath(rp)}/pulls/${num}/files`).catch(() => []),
        call(`${repoPath(rp)}/issues/${num}/comments`).catch(() => []),
      ]);
      const checks = await fetchStatuses(rp, p.head?.sha);
      return {
        ...normPr(p),
        body: p.body || '',
        mergeable: p.mergeable ?? null,
        mergeableState: p.mergeable ? 'clean' : 'unknown',
        reviewDecision: '',
        autoMerge: { enabled: false, method: '' },
        additions: p.additions || 0,
        deletions: p.deletions || 0,
        changedFiles: p.changed_files || (Array.isArray(files) ? files.length : 0),
        files: (Array.isArray(files) ? files : []).map((f) => ({
          path: f.filename || '', status: f.status || 'modified', additions: f.additions || 0, deletions: f.deletions || 0, patch: f.patch || '',
        })),
        reviewComments: [],
        reviewThreads: [],
        comments: (Array.isArray(comments) ? comments : []).map((c) => ({
          id: c.id, author: c.user?.login || c.user?.username || '', body: c.body || '', when: c.created_at || '',
        })),
        checks,
      };
    },
    async createPr(rp, { title, body = '', head, base, draft = false }) {
      const finalTitle = draft && !/^wip:/i.test(String(title)) ? `WIP: ${title}` : String(title);
      const p = await call(`${repoPath(rp)}/pulls`, {
        method: 'POST',
        body: { title: finalTitle, body: String(body || ''), head: String(head), base: String(base) },
      });
      return { number: p.number, url: p.html_url || '', draft: !!draft };
    },
    async updatePr(rp, n, { title, body, state, base } = {}) {
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.body = String(body);
      if (state === 'open' || state === 'closed') patch.state = state;
      if (base !== undefined) patch.base = String(base);
      await call(`${repoPath(rp)}/pulls/${Number(n)}`, { method: 'PATCH', body: patch });
      return { number: Number(n), ok: true };
    },
    async mergePr(rp, n, { method = 'squash', commitTitle, commitMessage, deleteBranch = false } = {}) {
      const Do = ['merge', 'squash', 'rebase'].includes(method) ? method : 'squash';
      await call(`${repoPath(rp)}/pulls/${Number(n)}/merge`, {
        method: 'POST',
        body: {
          Do,
          delete_branch_after_merge: !!deleteBranch,
          ...(commitTitle ? { merge_title_field: String(commitTitle) } : {}),
          ...(commitMessage ? { merge_message_field: String(commitMessage) } : {}),
        },
      });
      return { merged: true, sha: '', message: 'Merged.' };
    },
    async commentPr(rp, n, body) {
      const c = await call(`${repoPath(rp)}/issues/${Number(n)}/comments`, { method: 'POST', body: { body: String(body) } });
      return { id: c.id, url: c.html_url || '' };
    },
    async reviewPr(rp, n, { event = 'COMMENT', body = '' } = {}) {
      const ev = ['APPROVE', 'REQUEST_CHANGES', 'COMMENT'].includes(String(event).toUpperCase()) ? String(event).toUpperCase() : 'COMMENT';
      const r = await call(`${repoPath(rp)}/pulls/${Number(n)}/reviews`, { method: 'POST', body: { event: ev, body: String(body || '') } });
      return { id: r.id, state: r.state || ev, url: r.html_url || '' };
    },
    async listIssues(rp, { state = 'open', labels = '', q = '', limit = 30 } = {}) {
      const qs = new URLSearchParams({
        type: 'issues',
        state: state === 'all' ? 'all' : state === 'closed' ? 'closed' : 'open',
        limit: String(Math.min(Math.max(Number(limit) || 30, 1), 100)),
      });
      if (labels) qs.set('labels', labels);
      if (q) qs.set('q', q);
      const items = await call(`${repoPath(rp)}/issues?${qs.toString()}`);
      return (Array.isArray(items) ? items : []).filter((i) => !i.pull_request).map((i) => ({
        number: i.number, title: i.title, state: i.state, author: i.user?.login || i.user?.username || '',
        labels: (i.labels || []).map((l) => l.name), assignees: (i.assignees || []).map((a) => a.login || a.username),
        comments: i.comments || 0, updated: i.updated_at || '', url: i.html_url || '',
      }));
    },
    async getIssue(rp, n) {
      const num = Number(n);
      const [i, comments] = await Promise.all([
        call(`${repoPath(rp)}/issues/${num}`),
        call(`${repoPath(rp)}/issues/${num}/comments`).catch(() => []),
      ]);
      return {
        number: i.number, title: i.title, body: i.body || '', state: i.state, author: i.user?.login || i.user?.username || '',
        labels: (i.labels || []).map((l) => l.name), assignees: (i.assignees || []).map((a) => a.login || a.username),
        created: i.created_at || '', updated: i.updated_at || '', url: i.html_url || '',
        comments: (Array.isArray(comments) ? comments : []).map((c) => ({
          id: c.id, author: c.user?.login || c.user?.username || '', body: c.body || '', when: c.created_at || '',
        })),
      };
    },
    // Gitea and Forgejo take the numbers of labels, not their names.
    async labelIds(rp, names) {
      const org = String(repoPath(rp)).split('/')[2]; const have = [...(await call(`${repoPath(rp)}/labels?limit=100`).catch(() => null) || []), ...(await call(`/orgs/${org}/labels?limit=100`).catch(() => null) || [])];
      const find = (n) => have.find((l) => l.name.toLowerCase() === n.toLowerCase()); const none = names.filter((n) => !find(n));
      if (none.length) throw new Error(`There is no label ${none.map((n) => `"${n}"`).join(' or ')} in this repository. It has: ${have.map((l) => l.name).join(', ') || 'none yet'}.`);
      return names.map((n) => find(n).id);
    },
    async createIssue(rp, { title, body = '', labels = [] }) {
      const ids = labels.length ? await this.labelIds(rp, labels) : [];
      const i = await call(`${repoPath(rp)}/issues`, { method: 'POST', body: { title: String(title), body: String(body || ''), ...(ids.length ? { labels: ids } : {}) } });
      return { number: i.number, url: i.html_url || '' };
    },
    async updateIssue(rp, n, { title, body, state, labels } = {}) {
      if (Array.isArray(labels)) await call(`${repoPath(rp)}/issues/${Number(n)}/labels`, { method: 'PUT', body: { labels: await this.labelIds(rp, labels) } });
      const patch = {};
      if (title !== undefined) patch.title = String(title);
      if (body !== undefined) patch.body = String(body);
      if (state === 'open' || state === 'closed') patch.state = state;
      const i = await call(`${repoPath(rp)}/issues/${Number(n)}`, { method: 'PATCH', body: patch });
      return { number: i.number, state: i.state, url: i.html_url || '' };
    },
    async commentIssue(rp, n, body) {
      const c = await call(`${repoPath(rp)}/issues/${Number(n)}/comments`, { method: 'POST', body: { body: String(body) } });
      return { id: c.id, url: c.html_url || '' };
    },
    async listChecks(rp, n) {
      const p = await call(`${repoPath(rp)}/pulls/${Number(n)}`);
      return fetchStatuses(rp, p.head?.sha);
    },
    async listWorkflowRuns() {
      return [];
    },
    // What waiting for CI reads (lib/ciwait.js): the last status of each check on the commit. (Their list is newest first.)
    async ciState(rp, sha) {
      const seen = new Set();
      const others = (await fetchStatuses(rp, sha)).filter((c) => !seen.has(c.name) && seen.add(c.name)).map((c) => ({
        name: c.name, url: c.url, details: c.details, pending: c.state === 'pending',
        state: c.state === 'warning' ? 'neutral' : /cancell?ed/i.test(c.details) ? 'cancelled' : c.state,
      }));
      return { runs: [], others };
    },
    async listRepos({ q = '', limit = 30 } = {}) {
      const lim = Math.min(Math.max(Number(limit) || 30, 1), 100);
      const items = q
        ? ((await call(`/repos/search?q=${encodeURIComponent(q)}&limit=${lim}`))?.data || [])
        : (await call(`/user/repos?limit=${lim}`));
      return (Array.isArray(items) ? items : []).map((r) => ({
        fullName: r.full_name, owner: r.owner?.login || r.owner?.username || '', name: r.name,
        private: !!r.private, defaultBranch: r.default_branch || 'main',
        description: r.description || '', cloneUrl: r.clone_url || '', url: r.html_url || '', updated: r.updated_at || '',
      }));
    },
    async defaultBranch(rp) {
      const r = await call(repoPath(rp));
      return r?.default_branch || 'main';
    },
  };
}

// ---- Unified Forge Manager (auto-matches remote URL -> provider)
export function createForgeManager({
  github,
  getSettings = () => ({}),
  remoteUrlFn = gitRemoteUrl,
  probeGlab = probeGlabCli,
  fetchImpl = globalThis.fetch,
} = {}) {
  const ghForge = github ? createGitHubForge(github) : null;

  function tokenFor(kind, host, tokenKey = '') {
    const s = getSettings() || {};
    const sk = s.searchKeys || {};
    if (tokenKey && sk[tokenKey]) return sk[tokenKey];
    if (host && sk[`forge:${host}`]) return sk[`forge:${host}`];
    if (host && sk[`forge:${host.replace(/:\d+$/, '')}`]) return sk[`forge:${host.replace(/:\d+$/, '')}`];
    if (kind === 'gitlab') return sk.gitlab || '';
    if (kind === 'gitea') return sk.gitea || sk.forgejo || '';
    if (kind === 'github') return sk.github || '';
    return '';
  }

  function providerFor(kind, { baseUrl = '', host = '', tokenKey = '' } = {}) {
    const k = String(kind || 'github').toLowerCase();
    if (k === 'github') {
      if (!ghForge) throw new Error('GitHub provider is not initialized.');
      return ghForge;
    }
    if (k === 'gitlab') {
      return createGitLabForge({
        baseUrl: baseUrl || 'https://gitlab.com',
        host: host || 'gitlab.com',
        tokenOf: (h) => tokenFor('gitlab', h, tokenKey),
        useCli: () => getSettings()?.gitlabUseCli !== false,
        probe: probeGlab,
        fetchImpl,
      });
    }
    if (k === 'gitea' || k === 'forgejo') {
      return createGiteaForge({
        baseUrl: baseUrl || 'https://codeberg.org',
        host: host || 'codeberg.org',
        tokenOf: (h) => tokenFor('gitea', h, tokenKey),
        fetchImpl,
      });
    }
    throw new Error(`Unsupported forge "${kind}". Supported: github, gitlab, gitea.`);
  }

  return {
    parseRemote(url) {
      return parseRemoteUrl(url, getSettings()?.forges || []);
    },
    providerFor,
    async detect(cwd, { remote = 'origin', url = '', kind = '', baseUrl = '', host = '' } = {}) {
      const raw = url || (cwd && fs.existsSync(cwd) ? await remoteUrlFn(cwd, remote).catch(() => '') : '');
      const parsed = raw ? this.parseRemote(raw) : null;
      const finalKind = (kind || parsed?.kind || '').toLowerCase();
      if (!finalKind || finalKind === 'unknown') return null;
      const finalBase = baseUrl || parsed?.baseUrl || '';
      const finalHost = host || parsed?.host || '';
      const provider = providerFor(finalKind, { baseUrl: finalBase, host: finalHost, tokenKey: parsed?.tokenKey || '' });
      const repo = parsed ? { owner: parsed.owner, repo: parsed.repo, projectPath: parsed.projectPath, host: parsed.host, kind: finalKind } : null;
      return { kind: finalKind, host: finalHost, baseUrl: finalBase, remoteUrl: raw, repo, provider };
    },
    async status(cwd) {
      const detected = cwd ? await this.detect(cwd).catch(() => null) : null;
      const auth = detected?.provider ? await detected.provider.authStatus().catch((e) => ({ error: e.message })) : null;
      return {
        detected: detected ? { kind: detected.kind, host: detected.host, baseUrl: detected.baseUrl, repo: detected.repo, remoteUrl: detected.remoteUrl } : null,
        auth,
      };
    },
  };
}

// ---- Headless CI GitHub Actions workflow template (`comedy ci-init`)
export function renderCiWorkflow({
  trigger = '/comedy',
  model = '',
  nodeVersion = '22',
  perm = 'workspace',
  maxTurns = 20,
  allowedAssociations = ['OWNER', 'MEMBER', 'COLLABORATOR'],
} = {}) {
  const trig = String(trigger || '/comedy').trim() || '/comedy';
  const trigEsc = trig.replace(/'/g, "''");
  const modelFlag = model ? ` --model "${String(model).replace(/"/g, '\\"')}"` : '';
  const permSafe = ['ask', 'reads', 'workspace', 'sandbox', 'dontask'].includes(perm) ? perm : 'workspace';
  const turns = Math.min(Math.max(Number(maxTurns) || 20, 1), 50);
  const assocExpr = allowedAssociations
    .map((a) => `(github.event.comment.author_association || github.event.issue.author_association) == '${a}'`)
    .join(' || ');

  return `# Comedy Harness Headless CI Responder (generated by \`comedy ci-init\`)
#
# Mentions of \`${trig}\` (or \`@comedy\`) on an Issue or Pull Request run Comedy Harness
# headless in GitHub Actions and post the reply back to the thread.
#
# Required repository secrets (configure at least one AI provider key):
#   - ANTHROPIC_API_KEY   (Anthropic Claude)
#   - OPENAI_API_KEY      (OpenAI)
#   - GEMINI_API_KEY      (Google Gemini)
#   - OPENROUTER_API_KEY  (OpenRouter)
#
# Optional repository variable:
#   - COMEDY_MODEL        (e.g. "anthropic:claude-sonnet-4-5" or "openai:gpt-5")
#   - COMEDY_CLI_PATH     (path to cli.js if vendored in the repo; defaults to \`comedy\` on PATH)

name: Comedy Harness Responder

on:
  issue_comment:
    types: [created]
  pull_request_review_comment:
    types: [created]
  issues:
    types: [opened]

permissions:
  contents: write
  issues: write
  pull-requests: write

concurrency:
  group: comedy-\${{ github.event.issue.number || github.event.pull_request.number || github.run_id }}
  cancel-in-progress: false

jobs:
  comedy:
    name: Run Comedy Harness
    runs-on: ubuntu-latest
    if: >-
      (
        contains(github.event.comment.body || github.event.issue.body || '', '${trigEsc}') ||
        contains(github.event.comment.body || github.event.issue.body || '', '@comedy')
      ) && (
        ${assocExpr}
      )

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Checkout PR branch when triggered on a pull request
        if: \${{ github.event.issue.pull_request != null || github.event.pull_request != null }}
        env:
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          PR_NUMBER: \${{ github.event.issue.number || github.event.pull_request.number }}
        run: |
          gh pr checkout "$PR_NUMBER"

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '${String(nodeVersion || '22')}'

      - name: Run Comedy Harness headless
        id: comedy
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          GEMINI_API_KEY: \${{ secrets.GEMINI_API_KEY }}
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
          COMEDY_MODEL: \${{ vars.COMEDY_MODEL }}
          COMEDY_CLI_PATH: \${{ vars.COMEDY_CLI_PATH }}
          COMEDY_EVENT_TITLE: \${{ github.event.issue.title || github.event.pull_request.title }}
          COMEDY_EVENT_BODY: \${{ github.event.comment.body || github.event.issue.body }}
          COMEDY_ITEM_NUMBER: \${{ github.event.issue.number || github.event.pull_request.number }}
        run: |
          PROMPT="You were mentioned on #\${COMEDY_ITEM_NUMBER} (\${COMEDY_EVENT_TITLE}).
          Request:
          \${COMEDY_EVENT_BODY}

          Inspect the repository, perform the requested triage/review/fix, verify tests if you edit code, and give a concise Markdown summary."
          CMD="comedy"
          if [ -n "$COMEDY_CLI_PATH" ]; then
            CMD="node $COMEDY_CLI_PATH"
          fi
          MODEL_ARG=""
          if [ -n "$COMEDY_MODEL" ]; then
            MODEL_ARG="--model $COMEDY_MODEL"
          fi
          $CMD run "$PROMPT" --output-format json --perm ${permSafe} --max-turns ${turns}${modelFlag} $MODEL_ARG > comedy-result.json
          node -e "
            const fs = require('fs');
            const raw = fs.readFileSync('comedy-result.json', 'utf8').trim().split(/\\r?\\n/).pop() || '{}';
            const j = JSON.parse(raw);
            fs.writeFileSync('comedy-reply.md', j.result || j.error || 'Comedy Harness finished with no output.');
          "

      - name: Post response comment
        if: always() && hashFiles('comedy-reply.md') != ''
        env:
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          ITEM_NUMBER: \${{ github.event.issue.number || github.event.pull_request.number }}
        run: |
          gh issue comment "$ITEM_NUMBER" --body-file comedy-reply.md
`;
}

export async function writeCiWorkflow(cwd, {
  dryRun = false,
  force = false,
  outPath = '.github/workflows/comedy.yml',
  ...opts
} = {}) {
  const root = path.resolve(cwd || '.');
  const dest = path.resolve(root, outPath);
  if (!dest.startsWith(root + path.sep) && dest !== root) {
    throw new Error('Workflow path must stay inside the repository folder.');
  }
  const content = renderCiWorkflow(opts);
  if (dryRun) {
    return { written: false, dryRun: true, path: dest, relPath: path.relative(root, dest).replace(/\\/g, '/'), content };
  }
  if (fs.existsSync(dest) && !force) {
    throw new Error(`${path.relative(root, dest)} already exists. Pass --force to overwrite, or --dry-run to preview.`);
  }
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.writeFile(dest, content, 'utf8');
  return { written: true, dryRun: false, path: dest, relPath: path.relative(root, dest).replace(/\\/g, '/'), content };
}
