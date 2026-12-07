// Checks for Step 35: Multi-Forge Code Host Abstraction (lib/forge.js — GitHub, GitLab, Gitea/Forgejo),
// remote URL matching, PR/MR listing against local mock HTTP servers, github_* aliases, and `comedy ci-init`.
// Run: node --test scripts/checks/forge.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseRemoteUrl,
  createGitLabForge,
  createGiteaForge,
  createGitHubForge,
  createForgeManager,
  renderCiWorkflow,
  writeCiWorkflow,
} from '../../lib/forge.js';
import { createGitHub } from '../../lib/github.js';
import { approvalDecision } from '../../public/approval.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-forge-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

function startMockHttp(handler) {
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try { body = bodyStr ? JSON.parse(bodyStr) : null; } catch { /* ignore */ }
      handler(req, res, body);
    });
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      resolve({
        port: srv.address().port,
        baseUrl: `http://127.0.0.1:${srv.address().port}`,
        close: () => new Promise((r) => srv.close(r)),
      });
    });
  });
}

function makeGitRepo(name, remoteUrl) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['remote', 'add', 'origin', remoteUrl], { cwd: dir, stdio: 'ignore' });
  return dir;
}

test('forge: remote URL parsing matches GitHub, GitLab (with subgroups), Gitea/Forgejo and custom hosts', () => {
  const gh1 = parseRemoteUrl('https://github.com/octocat/hello-world.git');
  assert.equal(gh1.kind, 'github');
  assert.equal(gh1.owner, 'octocat');
  assert.equal(gh1.repo, 'hello-world');

  const gh2 = parseRemoteUrl('git@github.com:octocat/hello-world.git');
  assert.equal(gh2.kind, 'github');
  assert.equal(gh2.projectPath, 'octocat/hello-world');

  const gl1 = parseRemoteUrl('https://gitlab.com/org/team/sub/service.git');
  assert.equal(gl1.kind, 'gitlab');
  assert.equal(gl1.owner, 'org/team/sub');
  assert.equal(gl1.repo, 'service');
  assert.equal(gl1.projectPath, 'org/team/sub/service');

  const gl2 = parseRemoteUrl('git@gitlab.company.internal:platform/api.git');
  assert.equal(gl2.kind, 'gitlab');
  assert.equal(gl2.host, 'gitlab.company.internal');
  assert.equal(gl2.owner, 'platform');
  assert.equal(gl2.repo, 'api');

  const gt1 = parseRemoteUrl('https://codeberg.org/forgeuser/myrepo.git');
  assert.equal(gt1.kind, 'gitea');
  assert.equal(gt1.owner, 'forgeuser');
  assert.equal(gt1.repo, 'myrepo');

  const gt2 = parseRemoteUrl('ssh://git@forgejo.example.org:2222/team/tool.git');
  assert.equal(gt2.kind, 'gitea');
  assert.equal(gt2.owner, 'team');
  assert.equal(gt2.repo, 'tool');

  // Custom self-hosted host mapped via settings.forges
  const custom = parseRemoteUrl('https://git.mycorp.local/dev/core.git', [
    { host: 'git.mycorp.local', kind: 'gitea', baseUrl: 'https://git.mycorp.local' },
  ]);
  assert.equal(custom.kind, 'gitea');
  assert.equal(custom.owner, 'dev');
  assert.equal(custom.repo, 'core');

  assert.equal(parseRemoteUrl('not-a-url'), null);
});

test('forge: GitLab provider lists MRs, gets MR details, lists issues and checks against mock HTTP server', async () => {
  const seenHeaders = [];
  const mock = await startMockHttp((req, res) => {
    seenHeaders.push(req.headers['private-token']);
    const u = new URL(req.url, 'http://127.0.0.1');
    const json = (obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

    if (u.pathname === '/api/v4/user') return json({ username: 'gl-tester' });
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/merge_requests') {
      return json([{
        iid: 17,
        title: 'Add OAuth support',
        author: { username: 'dana' },
        draft: false,
        state: 'opened',
        source_branch: 'feat/oauth',
        target_branch: 'main',
        sha: 'abc1234',
        updated_at: '2026-12-06T00:00:00Z',
        web_url: `${mock.baseUrl}/org/sub/app/-/merge_requests/17`,
        labels: ['auth'],
      }]);
    }
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/merge_requests/17') {
      return json({
        iid: 17, title: 'Add OAuth support', description: 'Implements PKCE', author: { username: 'dana' },
        state: 'opened', source_branch: 'feat/oauth', target_branch: 'main', sha: 'abc1234',
        merge_status: 'can_be_merged', web_url: `${mock.baseUrl}/org/sub/app/-/merge_requests/17`, labels: ['auth'],
      });
    }
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/merge_requests/17/changes') {
      return json({ changes: [{ new_path: 'src/auth.js', new_file: true, diff: '+export const ok = true;' }] });
    }
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/merge_requests/17/notes') {
      return json([{ id: 9, system: false, author: { username: 'rev' }, body: 'LGTM', created_at: '2026-12-06T01:00:00Z' }]);
    }
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/merge_requests/17/pipelines') {
      return json([{ id: 501, status: 'success', ref: 'feat/oauth', web_url: `${mock.baseUrl}/pipelines/501` }]);
    }
    if (u.pathname === '/api/v4/projects/org%2Fsub%2Fapp/issues') {
      return json([{ iid: 3, title: 'Login redirect fails', state: 'opened', author: { username: 'eve' }, labels: ['bug'], assignees: [], user_notes_count: 1, updated_at: '2026-12-06T00:00:00Z', web_url: `${mock.baseUrl}/issues/3` }]);
    }
    res.writeHead(404);
    res.end(JSON.stringify({ message: `not found: ${u.pathname}` }));
  });

  try {
    const gl = createGitLabForge({
      baseUrl: mock.baseUrl,
      tokenOf: async () => 'glpat-mock-token',
      useCli: () => false,
    });
    const rp = { owner: 'org/sub', repo: 'app', projectPath: 'org/sub/app' };

    const auth = await gl.authStatus();
    assert.equal(auth.authenticated, true);
    assert.equal(auth.login, 'gl-tester');

    const mrs = await gl.listPrs(rp, 'open');
    assert.equal(mrs.length, 1);
    assert.equal(mrs[0].number, 17);
    assert.equal(mrs[0].state, 'open');
    assert.equal(mrs[0].forge, 'gitlab');
    assert.equal(mrs[0].head, 'feat/oauth');

    const detail = await gl.getPr(rp, 17);
    assert.equal(detail.files[0].path, 'src/auth.js');
    assert.equal(detail.comments[0].body, 'LGTM');
    assert.equal(detail.checks[0].conclusion, 'success');

    const issues = await gl.listIssues(rp);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].number, 3);
    assert.equal(issues[0].state, 'open');

    assert.ok(seenHeaders.every((h) => h === 'glpat-mock-token'));
  } finally {
    await mock.close();
  }
});

test('forge: Gitea/Forgejo provider and createForgeManager auto-detection from git remote', async () => {
  const seenAuth = [];
  const mock = await startMockHttp((req, res) => {
    seenAuth.push(req.headers.authorization);
    const u = new URL(req.url, 'http://127.0.0.1');
    const json = (obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

    if (u.pathname === '/api/v1/user') return json({ login: 'gitea-user' });
    if (u.pathname === '/api/v1/repos/team/widget/pulls') {
      return json([{
        number: 5,
        title: 'Refactor parser',
        user: { login: 'dev1' },
        state: 'open',
        merged: false,
        head: { ref: 'refactor', sha: 'deadbeef' },
        base: { ref: 'main' },
        updated_at: '2026-12-06T00:00:00Z',
        html_url: `${mock.baseUrl}/team/widget/pulls/5`,
        labels: [{ name: 'cleanup' }],
      }]);
    }
    if (u.pathname === '/api/v1/repos/team/widget/commits/deadbeef/statuses') {
      return json([{ id: 1, context: 'ci/tests', status: 'success', description: 'all green', target_url: '' }]);
    }
    res.writeHead(404);
    res.end(JSON.stringify({ message: `not found: ${u.pathname}` }));
  });

  try {
    const repoDir = makeGitRepo('gitea-repo', `${mock.baseUrl}/team/widget.git`);
    const host = `127.0.0.1:${mock.port}`;
    const fakeGh = createGitHub(async () => '', { useCli: () => false });
    const mgr = createForgeManager({
      github: fakeGh,
      getSettings: () => ({
        forges: [{ host, kind: 'gitea', baseUrl: mock.baseUrl }],
        searchKeys: { gitea: 'gt-secret-token' },
      }),
    });

    const detected = await mgr.detect(repoDir);
    assert.ok(detected);
    assert.equal(detected.kind, 'gitea');
    assert.equal(detected.repo.owner, 'team');
    assert.equal(detected.repo.repo, 'widget');

    const prs = await detected.provider.listPrs(detected.repo, 'open');
    assert.equal(prs.length, 1);
    assert.equal(prs[0].number, 5);
    assert.equal(prs[0].forge, 'gitea');

    const byBranch = await detected.provider.forBranch(detected.repo, 'refactor');
    assert.equal(byBranch.number, 5);
    assert.equal(byBranch.checks[0].name, 'ci/tests');
    assert.ok(seenAuth.every((h) => h === 'token gt-secret-token'));

    // GitHub wrapper preserves ForgeProvider interface too
    const ghWrap = createGitHubForge(fakeGh);
    assert.equal(ghWrap.kind, 'github');
    assert.equal(typeof ghWrap.listPrs, 'function');

    // Approval rules treat forge_* read/write identically to github_*
    const ctx = { preset: 'reads', inside: () => true, grants: [] };
    assert.equal(approvalDecision({ name: 'forge_prs', args: { action: 'list' } }, ctx), 'run');
    assert.equal(approvalDecision({ name: 'forge_prs', args: { action: 'merge' } }, ctx), 'ask');
    assert.equal(approvalDecision({ name: 'github_prs', args: { action: 'list' } }, ctx), 'run');
    assert.equal(approvalDecision({ name: 'github_prs', args: { action: 'merge' } }, ctx), 'ask');
  } finally {
    await mock.close();
  }
});

test('forge: comedy ci-init dry-run prints documented workflow without writing; real write creates file safely', async () => {
  const repoDir = makeGitRepo('ci-repo', 'https://github.com/acme/demo.git');
  const dataDir = path.join(tmp, 'ci-data');

  // 1. CLI dry-run prints YAML and writes NOTHING
  const cliRun = spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), 'ci-init', '--dry-run', '-C', repoDir], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, COMEDY_DATA: dataDir, COMEDY_LSP_AUTO: '0', COMEDY_NO_OLLAMA_START: '1' },
  });
  assert.equal(cliRun.status, 0, `stderr=${cliRun.stderr}`);
  assert.match(cliRun.stdout, /name:\s*Comedy Harness Responder/);
  assert.match(cliRun.stdout, /\/comedy/);
  assert.match(cliRun.stdout, /run "\$PROMPT" --output-format json/);
  assert.equal(fs.existsSync(path.join(repoDir, '.github', 'workflows', 'comedy.yml')), false);

  // 2. Direct write creates .github/workflows/comedy.yml and refuses overwrite without --force
  const wf = renderCiWorkflow({ trigger: '/comedy', model: 'anthropic:claude-sonnet-4-5' });
  assert.match(wf, /--model "anthropic:claude-sonnet-4-5"/);

  const w1 = await writeCiWorkflow(repoDir, { dryRun: false });
  assert.equal(w1.written, true);
  assert.equal(fs.existsSync(w1.path), true);
  await assert.rejects(() => writeCiWorkflow(repoDir, { dryRun: false }), /already exists/);
  const w2 = await writeCiWorkflow(repoDir, { dryRun: false, force: true, trigger: '/bot' });
  assert.equal(w2.written, true);
  assert.match(fs.readFileSync(w2.path, 'utf8'), /\/bot/);
});
