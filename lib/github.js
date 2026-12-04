// GitHub pull requests for the Files pane, through GitHub's web API: the list, one request with its files, checks
// and comments, and (with a token) commenting and opening one. Public repositories work without a token (GitHub
// allows 60 requests an hour then); a token (Settings, kept sealed, or GITHUB_TOKEN) is needed for private ones and
// for anything that writes. Nothing is sent anywhere but api.github.com.
const API = 'https://api.github.com';

export function createGitHub(tokenOf) {
  const call = async (path, { method = 'GET', body } = {}) => {
    const token = await tokenOf();
    const r = await fetch(`${API}${path}`, { method, headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'comedy-harness', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const left = r.headers.get('x-ratelimit-remaining');
      throw new Error(r.status === 403 && left === '0' ? 'GitHub allows 60 requests an hour without a token: add one in Settings → GitHub.' : r.status === 404 ? (token ? 'Not found on GitHub (or the token cannot see it).' : 'Not found on GitHub: a private repository needs a token (Settings → GitHub).') : `GitHub answered ${r.status}${j?.message ? `: ${j.message}` : ''}.`);
    }
    return j;
  };
  const repoPath = ({ owner, repo }) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  return {
    async list(rp, state = 'open') {
      const prs = await call(`${repoPath(rp)}/pulls?state=${state === 'closed' ? 'closed' : 'open'}&per_page=30`);
      return prs.map((p) => ({ number: p.number, title: p.title, author: p.user?.login || '', draft: !!p.draft, head: p.head?.ref, base: p.base?.ref, updated: p.updated_at, url: p.html_url }));
    },
    async get(rp, n) {
      const base = `${repoPath(rp)}/pulls/${Number(n)}`;
      const [p, files, reviews, comments] = await Promise.all([call(base), call(`${base}/files?per_page=100`), call(`${base}/comments?per_page=100`), call(`${repoPath(rp)}/issues/${Number(n)}/comments?per_page=50`)]);
      let checks = [];
      try {
        const [runs, st] = await Promise.all([call(`${repoPath(rp)}/commits/${p.head.sha}/check-runs?per_page=50`), call(`${repoPath(rp)}/commits/${p.head.sha}/status`)]);
        checks = [...(runs.check_runs || []).map((c) => ({ name: c.name, state: c.conclusion || c.status, url: c.html_url })), ...(st.statuses || []).map((s) => ({ name: s.context, state: s.state, url: s.target_url }))];
      } catch { /* no checks */ }
      return {
        number: p.number, title: p.title, body: p.body || '', author: p.user?.login || '', state: p.merged ? 'merged' : p.state, draft: !!p.draft, head: p.head?.ref, base: p.base?.ref,
        mergeable: p.mergeable, additions: p.additions, deletions: p.deletions, url: p.html_url,
        files: files.map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch || '' })),
        reviewComments: reviews.map((c) => ({ path: c.path, line: c.line || c.original_line, author: c.user?.login || '', body: c.body })),
        comments: comments.map((c) => ({ author: c.user?.login || '', body: c.body, when: c.created_at })),
        checks,
      };
    },
    comment(rp, n, body) { return call(`${repoPath(rp)}/issues/${Number(n)}/comments`, { method: 'POST', body: { body: String(body) } }).then((c) => ({ url: c.html_url })); },
    create(rp, { title, body, head, base, draft }) { return call(`${repoPath(rp)}/pulls`, { method: 'POST', body: { title: String(title), body: String(body || ''), head: String(head), base: String(base), draft: !!draft } }).then((p) => ({ number: p.number, url: p.html_url })); },
    defaultBranch(rp) { return call(repoPath(rp)).then((r) => r.default_branch); },
  };
}
