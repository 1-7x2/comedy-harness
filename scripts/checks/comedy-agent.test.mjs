// Comprehensive unit and integration checks for ComedyAgent (local Ollama PR review, auto-fix, @ComedyAgent
// mentions, deterministic static analyzers, GitHub App token minter, Model Switcher app, CLI, and workflows).
// Hermetic: uses temp directories, temp git repos, a mocked Ollama fetch/HTTP server, and a gh stand-in.
// Never touches the user's real ~/.comedy-agent config, real Ollama, or real GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_OLLAMA_URL,
  normalizeOllamaUrl,
  loadConfig,
  saveConfig,
  sanitizeConfig,
} from '../comedy-agent/config.mjs';
import {
  checkHealth,
  listModels,
  showModel,
  pickModel,
  extractJson,
  rescueTextToolCalls,
  chat,
} from '../comedy-agent/ollama.mjs';
import {
  createAppJwt,
  mintInstallationToken,
  resolveAuth,
} from '../comedy-agent/github-app-token.mjs';
import {
  parseAddedLines,
  parseRemovedLines,
  runDeterministicAnalyzers,
  extractContext,
} from '../comedy-agent/analyzers.mjs';
import {
  MARK,
  splitDiff,
  filesToReview,
  noteLine,
  readReviewer,
  mergeFindings,
  readVerdicts,
  renderSummary,
  renderNote,
  lastReviewed,
  earlierNotes,
  isBotAuthor,
  prepare,
  analyze,
  review,
  post,
  runPr,
} from '../comedy-agent/review-engine.mjs';
import {
  isSafeBranchName,
  isForbiddenEditPath,
  slugifyIssueBranch,
  isMentioned,
  formatCommitMessage,
  checkAutoFixEligibility,
  checkCollaboratorPermission,
  checkTestTampering,
  parseEvent,
  runAutoFix,
  runRespond,
} from '../comedy-agent/fix-agent.mjs';
import { createAppServer } from '../comedy-agent/app.mjs';
import { runnerGuide, githubAppGuide } from '../comedy-agent/setup-runner.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function mkTmp(prefix = 'ch-ca-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeFakeOllamaFetch(handler) {
  return async (url, opts = {}) => {
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    const reply = await handler({ method: opts.method || 'GET', path: u.pathname, body, headers: opts.headers || {} });
    const status = reply?.status ?? 200;
    const payload = reply?.json !== undefined ? JSON.stringify(reply.json) : (reply?.text ?? '{}');
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => payload,
      json: async () => JSON.parse(payload),
    };
  };
}

function gitRun(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return (r.stdout || '').trim();
}

function initGitRepo(dir, { bareOrigin } = {}) {
  gitRun(dir, ['init', '-q', '-b', 'main']);
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) {
    gitRun(dir, ['config', k, v]);
  }
  if (bareOrigin) {
    gitRun(bareOrigin, ['init', '-q', '--bare', '-b', 'main']);
    gitRun(dir, ['remote', 'add', 'origin', bareOrigin]);
  }
}

function putFile(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

// ------------------------------------------------------------------------------------------------ config.mjs
test('comedy-agent config: URL normalization, env overrides, and atomic persistence', () => {
  const tmp = mkTmp('ca-cfg-');
  try {
    assert.equal(normalizeOllamaUrl(''), DEFAULT_OLLAMA_URL);
    assert.equal(normalizeOllamaUrl('localhost:11434/v1/chat/completions'), 'http://localhost:11434');
    assert.equal(normalizeOllamaUrl('http://127.0.0.1:11434/api/chat/'), 'http://127.0.0.1:11434');
    assert.throws(() => normalizeOllamaUrl('file:///etc/passwd'), /http:\/\/ or https:\/\//);

    const cfgPath = path.join(tmp, 'config.json');
    const saved = saveConfig({
      ollamaUrl: 'http://127.0.0.1:11434/v1',
      models: { default: 'gemma4:e4b', verifier: 'gemma4:12b' },
      reviewMode: 'deep',
      thinking: 'off',
      autoFix: false,
    }, { configPath: cfgPath });
    assert.equal(saved.config.ollamaUrl, 'http://127.0.0.1:11434');
    assert.equal(saved.config.models.default, 'gemma4:e4b');
    assert.equal(saved.config.models.verifier, 'gemma4:12b');
    assert.equal(saved.config.reviewMode, 'deep');
    assert.equal(saved.config.autoFix, false);

    // Env overrides take precedence without mutating disk file
    const loaded = loadConfig({
      configPath: cfgPath,
      env: { COMEDY_AGENT_MODEL: 'qwen2.5-coder:7b', COMEDY_AGENT_REVIEW_MODE: 'automated', COMEDY_AGENT_AUTO_FIX: 'true' },
    });
    assert.equal(loaded.models.default, 'qwen2.5-coder:7b');
    assert.equal(loaded.reviewMode, 'automated');
    assert.equal(loaded.autoFix, true);
    assert.equal(loadConfig({ configPath: cfgPath, env: {} }).models.default, 'gemma4:e4b');

    const bad = sanitizeConfig({ reviewMode: 'invalid', thinking: 'bogus', port: 12 });
    assert.equal(bad.reviewMode, 'hybrid');
    assert.equal(bad.thinking, 'auto');
    assert.equal(bad.port, 1024);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ ollama.mjs
test('comedy-agent ollama: model discovery, pickModel fallback, JSON/tool rescue, and 400 retries', async () => {
  const modelsPayload = {
    models: [
      { name: 'qwen2.5-coder:7b', size: 4.7e9, details: { family: 'qwen2', parameter_size: '7.6B', quantization_level: 'Q4_K_M', context_length: 32768 }, capabilities: ['completion', 'tools'] },
      { name: 'gemma4:e4b', size: 6.5e9, details: { family: 'gemma4', parameter_size: '7.5B', quantization_level: 'Q4_K_M', context_length: 131072 }, capabilities: ['completion', 'tools', 'thinking', 'vision'] },
    ],
  };
  let chatAttempts = 0;
  const fakeFetch = makeFakeOllamaFetch(({ path: p, body }) => {
    if (p === '/api/version') return { json: { version: '0.40.22' } };
    if (p === '/api/tags') return { json: modelsPayload };
    if (p === '/api/ps') return { json: { models: [{ name: 'gemma4:e4b', size_vram: 6.1e9 }] } };
    if (p === '/api/show') return { json: { model_info: { 'gemma4.context_length': 131072 }, capabilities: ['completion', 'tools', 'thinking'], details: { family: 'gemma4' } } };
    if (p === '/api/chat') {
      chatAttempts++;
      if (chatAttempts === 1 && body.think !== undefined) return { status: 400, json: { error: 'model does not support think' } };
      return { json: { model: body.model, message: { content: '<think>checking</think>```json\n{"files_read":["a.js"],"findings":[]}\n```' }, prompt_eval_count: 120, eval_count: 25 } };
    }
    return { status: 404, json: { error: 'not found' } };
  });

  const health = await checkHealth('http://127.0.0.1:11434', { fetchImpl: fakeFetch });
  assert.equal(health.ok, true);
  assert.equal(health.version, '0.40.22');

  const models = await listModels('http://127.0.0.1:11434', { fetchImpl: fakeFetch });
  assert.deepEqual(models.map((m) => m.name), ['gemma4:e4b', 'qwen2.5-coder:7b']);
  assert.equal(models[0].loaded, true);
  assert.equal(models[1].loaded, false);

  const shown = await showModel('http://127.0.0.1:11434', 'gemma4:e4b', { fetchImpl: fakeFetch });
  assert.equal(shown.contextLength, 131072);

  const pickedExact = pickModel({ config: { models: { default: 'gemma4:e4b', reviewer: 'qwen2.5-coder:7b' } }, role: 'reviewer', models });
  assert.equal(pickedExact.model, 'qwen2.5-coder:7b');
  assert.equal(pickedExact.fallbackUsed, false);

  const pickedFallback = pickModel({ config: { models: { default: 'deleted-model:1b' } }, role: 'reviewer', models });
  assert.equal(pickedFallback.fallbackUsed, true);
  assert.match(pickedFallback.warning, /not installed on Ollama/);

  const resp = await chat({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'gemma4:e4b',
    messages: [{ role: 'user', content: 'review' }],
    schema: { type: 'object' },
    think: 'on',
    fetchImpl: fakeFetch,
  });
  assert.equal(chatAttempts, 2, 'retried cleanly without think after HTTP 400');
  assert.deepEqual(extractJson(resp.content), { files_read: ['a.js'], findings: [] });

  const rescued = rescueTextToolCalls('I will read it:\n```json\n{"name":"read_file","arguments":{"path":"lib/a.js"}}\n```', ['read_file', 'grep']);
  assert.deepEqual(rescued, [{ name: 'read_file', arguments: { path: 'lib/a.js' } }]);
});

// ------------------------------------------------------------------------------------------------ github-app-token.mjs
test('comedy-agent github-app-token: RS256 JWT signs cleanly and resolves ComedyAgent[bot] identity', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const jwt = createAppJwt('12345', pem, 1700000000);
  const [h, p, sig] = jwt.split('.');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  assert.equal(verifier.verify(publicKey, Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')), true);
  assert.equal(JSON.parse(Buffer.from(p, 'base64url').toString('utf8')).iss, '12345');

  const fakeFetch = makeFakeOllamaFetch(({ path: ep, method }) => {
    if (ep === '/app') return { json: { slug: 'comedyagent' } };
    if (ep === '/repos/1-7x2/comedy-harness/installation') return { json: { id: 99 } };
    if (method === 'POST' && ep === '/app/installations/99/access_tokens') return { json: { token: 'ghs_test_token', expires_at: '2026-12-14T00:00:00Z' } };
    if (ep === '/users/comedyagent%5Bbot%5D') return { json: { id: 777777 } };
    return { status: 404, json: { message: 'not found' } };
  });

  const minted = await mintInstallationToken({ appId: '12345', privateKey: pem, repo: '1-7x2/comedy-harness', fetchImpl: fakeFetch });
  assert.equal(minted.token, 'ghs_test_token');
  assert.equal(minted.botLogin, 'comedyagent[bot]');
  assert.equal(minted.botEmail, '777777+comedyagent[bot]@users.noreply.github.com');

  const fallback = await resolveAuth({ env: { GITHUB_TOKEN: 'ghs_default' }, fetchImpl: fakeFetch });
  assert.equal(fallback.source, 'github-token');
  assert.equal(fallback.token, 'ghs_default');
});

// ------------------------------------------------------------------------------------------------ analyzers.mjs
test('comedy-agent analyzers: all 8 deterministic checks and cross-file caller extraction', () => {
  const tmp = mkTmp('ca-ana-');
  try {
    putFile(tmp, 'lib/bad-syntax.js', 'export function broken( {\n  return 1;\n}\n');
    putFile(tmp, 'lib/caller.js', 'import { riskyRun } from "./sec.js";\nexport function go(x) { return riskyRun(x); }\n');
    putFile(tmp, 'lib/sec.js', [
      'export function riskyRun(x) {',
      '  server.listen(8080, "0.0.0.0");',
      '  const winOnly = process.platform === "win32";',
      '  try { doWork(); } catch (e) {}',
      '  if (x === NaN) return 0;',
      '  return fs.readdirSync(".");',
      '}',
    ].join('\n') + '\n');

    const files = [
      {
        path: 'lib/bad-syntax.js',
        patch: 'diff --git a/lib/bad-syntax.js b/lib/bad-syntax.js\n--- /dev/null\n+++ b/lib/bad-syntax.js\n@@ -0,0 +1,3 @@\n+export function broken( {\n+  return 1;\n+}\n',
      },
      {
        path: 'lib/sec.js',
        patch: [
          'diff --git a/lib/sec.js b/lib/sec.js',
          '--- /dev/null',
          '+++ b/lib/sec.js',
          '@@ -0,0 +1,7 @@',
          '+export function riskyRun(x) {',
          '+  server.listen(8080, "0.0.0.0");',
          '+  const winOnly = process.platform === "win32";',
          '+  try { doWork(); } catch (e) {}',
          '+  if (x === NaN) return 0;',
          '+  return fs.readdirSync(".");',
          '+}',
        ].join('\n') + '\n',
      },
      {
        path: '.github/workflows/bad.yml',
        patch: [
          'diff --git a/.github/workflows/bad.yml b/.github/workflows/bad.yml',
          '--- /dev/null',
          '+++ b/.github/workflows/bad.yml',
          '@@ -0,0 +1,8 @@',
          '+on: pull_request_target',
          '+jobs:',
          '+  j:',
          '+    steps:',
          '+      - uses: actions/checkout@v4',
          '+        with: { ref: ${{ github.event.pull_request.head.sha }} }',
          '+      - run: |',
          '+          echo "${{ github.event.pull_request.title }}"',
        ].join('\n') + '\n',
      },
      {
        path: 'scripts/checks/sample.test.mjs',
        patch: [
          'diff --git a/scripts/checks/sample.test.mjs b/scripts/checks/sample.test.mjs',
          '--- a/scripts/checks/sample.test.mjs',
          '+++ b/scripts/checks/sample.test.mjs',
          '@@ -1,2 +1,2 @@',
          '-test("works", () => { assert.equal(1, 1); });',
          '+test.skip("works", () => { const r = Math.random(); });',
        ].join('\n') + '\n',
      },
      {
        path: 'README.md',
        patch: 'diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1,2 @@\n # Title\n+New feature\n',
      },
    ];

    const added = parseAddedLines(files[1].patch);
    assert.equal(added.length, 7);
    assert.equal(added[1].line, 2);
    assert.equal(parseRemovedLines(files[3].patch)[0].line, 1);

    const res = runDeterministicAnalyzers({ files, allFiles: files.map((f) => f.path), repoDir: tmp });
    const certainIds = new Set(res.certain.map((f) => f.ruleId));
    const heuristicIds = new Set(res.heuristic.map((f) => f.ruleId));
    assert.ok(certainIds.has('syntax-check'), 'caught JS syntax error');
    assert.ok(certainIds.has('security-static'), 'caught 0.0.0.0 bind');
    assert.ok(certainIds.has('rules-ci-watch'), 'caught unpinned action, pull_request_target checkout, script injection');
    assert.ok(certainIds.has('i18n-docs-parity'), 'caught README.md missing 9 translations');
    assert.ok(certainIds.has('test-integrity'), 'caught test.skip');
    assert.ok(certainIds.has('errors-and-cleanup'), 'caught === NaN');
    assert.ok(heuristicIds.has('os-parity'), 'caught Windows-only branch');
    assert.ok(heuristicIds.has('determinism'), 'caught unsorted readdirSync & Math.random in test');
    assert.ok(res.certain.some((f) => /script injection/i.test(f.title)));
    assert.ok(res.certain.some((f) => /Unpinned GitHub Action/i.test(f.title)));

    const ctx = extractContext({ files: [files[1]], repoDir: tmp });
    assert.deepEqual(ctx['lib/sec.js'].symbols, ['riskyRun']);
    assert.equal(ctx['lib/sec.js'].callers.length, 1);
    assert.equal(ctx['lib/sec.js'].callers[0].path, 'lib/caller.js');
    assert.equal(ctx['lib/sec.js'].callers[0].line, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ review-engine.mjs
test('comedy-agent review-engine: prepare, automated/hybrid/deep review, inline notes, and dry-run', async () => {
  const tmp = mkTmp('ca-rev-');
  try {
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    initGitRepo(repo);
    putFile(repo, 'lib/math.js', 'export function add(a, b) {\n  return a + b;\n}\n');
    putFile(repo, 'REVIEW.md', '# Main rules\n');
    putFile(repo, 'CLAUDE.md', '# Main CLAUDE\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'init']);
    gitRun(repo, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

    gitRun(repo, ['checkout', '-q', '-b', 'fix-math']);
    putFile(repo, 'lib/math.js', 'export function add(a, b) {\n  if (a === NaN) return 0;\n  return a - b;\n}\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'buggy add']);
    const sha = gitRun(repo, ['rev-parse', 'HEAD']);

    // Stand-in gh script
    const stand = path.join(tmp, 'gh.mjs');
    const stateFile = path.join(tmp, 'gh-state.json');
    fs.writeFileSync(stand, `import fs from 'node:fs';
const s = JSON.parse(fs.readFileSync(process.env.GH_STATE, 'utf8'));
const a = process.argv.slice(2); const url = a[1];
const method = a.includes('--method') ? a[a.indexOf('--method') + 1] : 'GET';
const input = a.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : null;
s.calls.push({ method, url, input });
const save = () => fs.writeFileSync(process.env.GH_STATE, JSON.stringify(s));
const list = (l) => process.stdout.write(l.map((x) => JSON.stringify(x)).join('\\n') + '\\n');
if (method === 'GET' && /\\/issues\\/\\d+\\/comments/.test(url)) list(s.issueComments);
else if (method === 'GET' && /\\/pulls\\/\\d+\\/comments/.test(url)) list(s.reviewComments);
else if (method === 'GET' && /\\/pulls\\/\\d+$/.test(url)) process.stdout.write(JSON.stringify(s.pr));
else if (method === 'PATCH') s.issueComments.find((c) => url.endsWith('/' + c.id)).body = input.body;
else if (method === 'POST' && /\\/issues\\/\\d+\\/comments$/.test(url)) s.issueComments.push({ id: 501, user: { login: 'comedyagent[bot]' }, body: input.body });
save();
`);
    fs.writeFileSync(stateFile, JSON.stringify({
      calls: [],
      issueComments: [],
      reviewComments: [],
      pr: { state: 'open', title: 'Change add', body: 'Updates add', head: { sha }, base: { ref: 'main', repo: { default_branch: 'main' } } },
    }));

    const env = { ...process.env, REVIEW_GH: stand, GH_STATE: stateFile, REPO: 'o/r', PR: '12', SHA: sha, MAIN: 'main', BASE: 'main' };

    // 1. Automated mode (0 LLM calls)
    const dirAuto = path.join(tmp, 'work-auto');
    prepare(dirAuto, { env, cwd: repo });
    await analyze(dirAuto, { cwd: repo });
    const autoRes = await review(dirAuto, { config: { reviewMode: 'automated' }, cwd: repo, env });
    assert.equal(autoRes.meta.llmCalls, 0);
    assert.ok(autoRes.verdicts.confirmed.some((f) => f.ruleId === 'errors-and-cleanup'), 'certain === NaN auto-confirmed');

    // 2. Hybrid mode with mocked Ollama reviewer + verifier
    const fakeFetch = makeFakeOllamaFetch(({ path: p, body }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'gemma4:e4b', size: 6e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'gemma4.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') {
        const isVerifier = body.format?.required?.includes('verdicts');
        if (isVerifier) {
          const ids = [...String(body.messages.at(-1).content).matchAll(/## Number (\d+):/g)].map((m) => Number(m[1]));
          return {
            json: {
              model: 'gemma4:e4b',
              message: {
                content: JSON.stringify({
                  verdicts: ids.map((id) => ({ id, verdict: id === 2 ? 'confirmed' : 'minor', reason: 'Verified in lib/math.js' })),
                }),
              },
            },
          };
        }
        return {
          json: {
            model: 'gemma4:e4b',
            message: {
              content: JSON.stringify({
                files_read: ['lib/math.js'],
                findings: [{ path: 'lib/math.js', line: 3, title: 'add subtracts instead of adding', why: 'return a - b breaks add(2, 3)', severity: 'high' }],
              }),
            },
          },
        };
      }
      return { status: 404, json: {} };
    });

    const dirHybrid = path.join(tmp, 'work-hybrid');
    prepare(dirHybrid, { env, cwd: repo });
    const hybRes = await review(dirHybrid, {
      config: { reviewMode: 'hybrid', models: { default: 'gemma4:e4b' } },
      cwd: repo,
      env,
      fetchImpl: fakeFetch,
    });
    assert.ok(hybRes.verdicts.confirmed.length >= 2, 'both certain automated finding and LLM finding confirmed');

    const posted = post(dirHybrid, { env, cwd: repo, dryRun: false });
    assert.equal(posted.problems.length, 0);
    assert.match(posted.summaryBody, /^<!-- comedy-agent-review sha=/);
    assert.match(posted.summaryBody, /### ComedyAgent Review/);
    assert.match(posted.summaryBody, /add subtracts instead of adding/);
    assert.ok(posted.inlineNotes.length >= 1);

    const ghState = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(ghState.calls.some((c) => c.method === 'POST' && c.url.endsWith('/reviews')), 'inline notes posted via /reviews');
    assert.ok(ghState.calls.some((c) => c.method === 'POST' && c.url.endsWith('/issues/12/comments')), 'summary comment posted');
    assert.equal(isBotAuthor('comedyagent[bot]'), true);
    assert.equal(lastReviewed(ghState.issueComments), sha, 'recognizes comedyagent[bot] summary marker');
    assert.equal(earlierNotes([{ user: { login: 'comedyagent[bot]' }, path: 'lib/math.js', line: 3, body: renderNote(posted.confirmed[0]) }]).length, 1);

    // 3. Local-only dry-run via runPr
    const localRes = await runPr({
      cwd: repo,
      config: { reviewMode: 'automated' },
      dryRun: true,
      localOnly: true,
      main: 'main',
      env: {},
    });
    assert.equal(localRes.ok, true);
    assert.equal(localRes.posted, false);
    assert.match(localRes.summaryBody, /ComedyAgent Review/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ fix-agent.mjs
test('comedy-agent fix-agent: guardrails, test tampering, commit attribution, auto-fix push, and implement PR', async () => {
  const tmp = mkTmp('ca-fix-');
  try {
    // Pure guardrails
    assert.equal(isSafeBranchName('fix-login', 'main'), true);
    assert.equal(isSafeBranchName('main', 'main'), false);
    assert.equal(isSafeBranchName('-bad', 'main'), false);
    assert.equal(isSafeBranchName('a..b', 'main'), false);
    assert.equal(isForbiddenEditPath('.github/workflows/build.yml', tmp), true);
    assert.equal(isForbiddenEditPath('CLAUDE.md', tmp), true);
    assert.equal(isForbiddenEditPath('REVIEW.md', tmp), true);
    assert.equal(isForbiddenEditPath('../escape.js', tmp), true);
    assert.equal(isForbiddenEditPath('lib/math.js', tmp), false);
    assert.equal(slugifyIssueBranch(42, 'Fix Crash on Empty Input!'), 'issue-42-fix-crash-on-empty-input');
    assert.equal(isMentioned('Hey @ComedyAgent please check this'), true);
    assert.equal(isMentioned('In code: `@ComedyAgent`'), false);
    assert.equal(isMentioned('```\n@ComedyAgent\n```'), false);
    assert.equal(isMentioned('> @ComedyAgent quoted'), false);

    const msg = formatCommitMessage({
      summary: 'Fix addition',
      body: 'Changed - to +.',
      requesterName: '1_7x2',
      requesterEmail: '353584637+1-7x2@users.noreply.github.com',
      botName: 'ComedyAgent[bot]',
      botEmail: '41898282+github-actions[bot]@users.noreply.github.com',
      model: 'gemma4:e4b',
    });
    assert.match(msg, /Co-authored-by: 1_7x2 <353584637\+1-7x2@users\.noreply\.github\.com>/);
    assert.match(msg, /Co-authored-by: ComedyAgent\[bot\]/);

    // Collaborator & auto-fix eligibility checks
    const mockGh = (args) => {
      const url = args[1] || '';
      const jq = args.includes('--jq') ? args[args.indexOf('--jq') + 1] : '';
      if (url.includes('/collaborators/maintainer/permission')) return JSON.stringify({ permission: 'write' });
      if (url.includes('/collaborators/stranger/permission')) return JSON.stringify({ permission: 'read' });
      if (url.endsWith('/pulls/5')) return JSON.stringify({ state: 'open', head: { sha: 'a'.repeat(40), ref: 'feat-x' } });
      if (url.includes('/contents/.github/workflows/')) return jq === '.sha' ? 'same' : JSON.stringify({ sha: 'same' });
      if (url.endsWith('/issues/5/labels')) return jq === '.[].name' ? 'no-auto-fix\n' : JSON.stringify([{ name: 'no-auto-fix' }]);
      return '{}';
    };
    assert.equal(checkCollaboratorPermission({ repo: 'o/r', actor: 'maintainer', ghExec: mockGh }).ok, true);
    assert.equal(checkCollaboratorPermission({ repo: 'o/r', actor: 'stranger', ghExec: mockGh }).ok, false);
    assert.equal(checkCollaboratorPermission({ repo: 'o/r', actor: 'github-actions[bot]', ghExec: mockGh }).ok, false);
    assert.equal(checkAutoFixEligibility({ repo: 'o/r', pr: 5, sha: 'a'.repeat(40), branch: 'feat-x', isFork: true, ghExec: mockGh }).ok, false);
    assert.match(checkAutoFixEligibility({ repo: 'o/r', pr: 5, sha: 'a'.repeat(40), branch: 'feat-x', ghExec: mockGh }).reason, /no-auto-fix/);

    const ev = parseEvent('issues', { action: 'labeled', label: { name: 'comedy-agent/implement' }, issue: { number: 7, title: 'Do thing', body: 'desc', user: { login: 'maintainer' } }, sender: { login: 'maintainer' } });
    assert.equal(ev.shouldRun, true);
    assert.equal(ev.isImplementLabel, true);

    // Live git repo + bare origin for auto-fix end-to-end
    const origin = path.join(tmp, 'origin.git');
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(origin);
    fs.mkdirSync(repo);
    initGitRepo(repo, { bareOrigin: origin });
    putFile(repo, 'lib/sum.js', 'export const sum = (a, b) => a + b;\n');
    putFile(repo, 'scripts/checks/sum.test.mjs', 'import test from "node:test";\nimport assert from "node:assert/strict";\nimport { sum } from "../../lib/sum.js";\ntest("sum adds", () => { assert.equal(sum(2, 3), 5); });\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'main']);
    gitRun(repo, ['push', '-q', '-u', 'origin', 'main']);

    gitRun(repo, ['checkout', '-q', '-b', 'fix-sum']);
    putFile(repo, 'lib/sum.js', 'export const sum = (a, b) => a - b;\n');
    gitRun(repo, ['add', 'lib/sum.js']);
    gitRun(repo, ['commit', '-q', '-m', 'broken sum']);
    gitRun(repo, ['push', '-q', '-u', 'origin', 'fix-sum']);
    const headSha = gitRun(repo, ['rev-parse', 'HEAD']);

    // Tamper detector catches .skip( but allows conditional platform skips
    putFile(repo, 'scripts/checks/sum.test.mjs', 'import test from "node:test";\ntest("cond", { skip: process.platform !== "win32" }, () => {});\n');
    assert.equal(checkTestTampering(repo, ['scripts/checks/sum.test.mjs']).ok, false, 'net loss of assertions flagged');
    gitRun(repo, ['checkout', 'HEAD', '--', 'scripts/checks/sum.test.mjs']);

    const fixDir = path.join(tmp, 'fix-in');
    fs.mkdirSync(fixDir);
    fs.writeFileSync(path.join(fixDir, 'about.md'), '# Fix sum\n');
    fs.writeFileSync(path.join(fixDir, 'findings.jsonl'), JSON.stringify({ path: 'lib/sum.js', line: 1, title: 'sum subtracts', body: 'Use a + b instead of a - b', severity: 'high' }) + '\n');

    let turn = 0;
    const fakeFixFetch = makeFakeOllamaFetch(({ path: p }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'gemma4:e4b', size: 6e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'gemma4.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') {
        turn++;
        if (turn === 1) {
          return {
            json: {
              model: 'gemma4:e4b',
              message: {
                content: '',
                tool_calls: [{ id: 'c1', function: { name: 'edit_file', arguments: { path: 'lib/sum.js', old_string: 'a - b', new_string: 'a + b' } } }],
              },
            },
          };
        }
        return { json: { model: 'gemma4:e4b', message: { content: 'Fixed `lib/sum.js` so `sum` adds `a + b`.' } } };
      }
      return { status: 404, json: {} };
    });

    const ghCalls = [];
    const fakeGh = (args, opts = {}) => {
      const url = args[1] || '';
      const method = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET';
      const input = opts.input ? JSON.parse(opts.input) : null;
      ghCalls.push({ method, url, input });
      if (url.includes('/git/ref/heads/fix-sum')) return gitRun(origin, ['rev-parse', 'refs/heads/fix-sum']);
      if (url.includes('/collaborators/')) return JSON.stringify({ permission: 'write' });
      if (url.includes('/users/')) return JSON.stringify({ id: 101, login: 'maintainer', name: 'Maintainer' });
      if (method === 'POST' && url.endsWith('/pulls')) return JSON.stringify({ html_url: 'https://github.com/o/r/pull/99' });
      return '{}';
    };

    const res = await runAutoFix({
      repoDir: repo,
      workDir: fixDir,
      repo: 'o/r',
      pr: 8,
      sha: headSha,
      branch: 'fix-sum',
      main: 'main',
      config: { models: { default: 'gemma4:e4b' } },
      requesterName: '1_7x2',
      requesterEmail: '353584637+1-7x2@users.noreply.github.com',
      fetchImpl: fakeFixFetch,
      ghExec: fakeGh,
    });
    assert.equal(res.ok, true, res.reason);
    assert.equal(res.pushed, true);
    assert.deepEqual(res.changedFiles, ['lib/sum.js']);
    assert.equal(gitRun(origin, ['rev-parse', 'refs/heads/fix-sum']), res.sha);
    const commitMsg = gitRun(origin, ['log', '-1', '--format=%B', 'refs/heads/fix-sum']);
    assert.match(commitMsg, /Co-authored-by: 1_7x2/);
    assert.match(commitMsg, /Co-authored-by: ComedyAgent\[bot\]/);
    assert.ok(ghCalls.some((c) => c.method === 'POST' && c.url.endsWith('/issues/8/comments') && /### Auto-fix/.test(c.input.body)));

    // Issue-to-PR implement flow
    gitRun(repo, ['checkout', '-q', 'main']);
    let implTurn = 0;
    const fakeImplFetch = makeFakeOllamaFetch(({ path: p }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'gemma4:e4b', size: 6e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'gemma4.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') {
        implTurn++;
        if (implTurn === 1) {
          return {
            json: {
              model: 'gemma4:e4b',
              message: {
                content: '',
                tool_calls: [{ id: 'i1', function: { name: 'write_file', arguments: { path: 'lib/mul.js', content: 'export const mul = (a, b) => a * b;\n' } } }],
              },
            },
          };
        }
        return { json: { model: 'gemma4:e4b', message: { content: 'Added `lib/mul.js`.' } } };
      }
      return { status: 404, json: {} };
    });
    const impl = await runRespond({
      repoDir: repo,
      eventName: 'issues',
      action: 'labeled',
      repo: 'o/r',
      number: 77,
      isPr: false,
      title: 'Add multiply helper',
      body: 'Create lib/mul.js',
      actor: 'maintainer',
      author: 'maintainer',
      main: 'main',
      isImplementLabel: true,
      config: { models: { default: 'gemma4:e4b' } },
      fetchImpl: fakeImplFetch,
      ghExec: fakeGh,
    });
    assert.equal(impl.ok, true, impl.reason);
    assert.equal(impl.branch, 'issue-77-add-multiply-helper');
    assert.equal(impl.prUrl, 'https://github.com/o/r/pull/99');
    assert.ok(ghCalls.some((c) => c.method === 'POST' && c.url.endsWith('/pulls') && /Closes #77/.test(c.input.body)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ app.mjs
test('comedy-agent app: loopback-only CSRF/Origin/Host guards, model switching, and SSE review stream', async () => {
  const tmp = mkTmp('ca-app-');
  const cfgPath = path.join(tmp, 'config.json');
  const fakeFetch = makeFakeOllamaFetch(({ path: p }) => {
    if (p === '/api/version') return { json: { version: '0.40.22' } };
    if (p === '/api/tags') {
      return {
        json: {
          models: [
            { name: 'gemma4:e4b', size: 6.1e9, details: { parameter_size: '7.5B', quantization_level: 'Q4_K_M', context_length: 131072 }, capabilities: ['completion', 'tools'] },
            { name: 'qwen3.5:4b', size: 3.3e9, details: { parameter_size: '4.2B', quantization_level: 'Q4_K_M', context_length: 262144 }, capabilities: ['completion', 'tools', 'thinking'] },
          ],
        },
      };
    }
    if (p === '/api/ps') return { json: { models: [{ name: 'gemma4:e4b', size_vram: 6e9 }] } };
    return { status: 404, json: {} };
  });

  const { server } = createAppServer({
    configPath: cfgPath,
    repoDir: ROOT,
    env: {},
    fetchImpl: fakeFetch,
    listPrsImpl: async () => ({ ok: true, prs: [{ number: 64, title: 'Watcher fix', state: 'MERGED' }], error: '' }),
    listRunnersImpl: async () => ({ ok: true, runners: [], error: '' }),
    runPrImpl: async ({ onProgress }) => {
      onProgress?.({ phase: 'analyze', message: 'Checked 1 file' });
      return { ok: true, summaryBody: '### ComedyAgent Review\n\nNothing to report.' };
    },
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);

    // Cross-origin request blocked
    const evilOrigin = await fetch(`${base}/api/state`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evilOrigin.status, 403);

    // Bad Host header blocked (raw http.request)
    const badHostStatus = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/state', headers: { Host: 'evil.example:17420' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(badHostStatus, 403);

    // POST without X-Comedy-Agent blocked
    const noCsrf = await fetch(`${base}/api/select-model`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'default', model: 'qwen3.5:4b' }),
    });
    assert.equal(noCsrf.status, 403);

    // Model not installed on Ollama rejected
    const missingModel = await fetch(`${base}/api/select-model`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: JSON.stringify({ role: 'default', model: 'nonexistent:7b' }),
    });
    assert.equal(missingModel.status, 400);

    // Installed model switches & persists
    const switched = await (await fetch(`${base}/api/select-model`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: JSON.stringify({ role: 'reviewer', model: 'qwen3.5:4b' }),
    })).json();
    assert.equal(switched.ok, true);
    assert.equal(switched.model, 'qwen3.5:4b');
    assert.equal(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).models.reviewer, 'qwen3.5:4b');

    // Update review mode & reject invalid mode
    assert.equal((await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: JSON.stringify({ reviewMode: 'not-a-mode' }),
    })).status, 400);
    const modeOk = await (await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: JSON.stringify({ reviewMode: 'deep', autoFix: false }),
    })).json();
    assert.equal(modeOk.config.reviewMode, 'deep');
    assert.equal(modeOk.config.autoFix, false);

    // Dry-run SSE review stream
    const runResp = await fetch(`${base}/api/review/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: JSON.stringify({ localOnly: true, postToGithub: false }),
    });
    assert.equal(runResp.status, 202);
    const sseText = await (await fetch(`${base}/api/review/stream`)).text();
    assert.match(sseText, /Checked 1 file/);
    assert.match(sseText, /### ComedyAgent Review/);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ workflows, launchers, CLI
test('comedy-agent workflows, cross-OS launchers, runner guides, and CLI help', () => {
  for (const wf of ['comedy-agent-review.yml', 'comedy-agent.yml']) {
    const text = fs.readFileSync(path.join(ROOT, '.github', 'workflows', wf), 'utf8').replace(/\r\n/g, '\n');
    for (const line of text.split('\n').filter((l) => /^\s*(- )?uses:/.test(l))) {
      assert.match(line, /uses: [\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${wf}: ${line.trim()}`);
    }
    // No untrusted PR/issue text interpolated directly into shell run commands
    assert.doesNotMatch(text, /\$\{\{\s*github\.event\.(?:issue|pull_request|comment|review)\.(?:title|body)\s*\}\}/);
    assert.match(text, /runs-on:\s*\[self-hosted,\s*comedy-agent\]/);
  }
  const mentionWf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'comedy-agent.yml'), 'utf8');
  assert.match(mentionWf, /!endsWith\(github\.actor, '\[bot\]'\)/, 'prevents bot reply loops');

  // All 3 OS launchers exist and perform zero downloads
  for (const f of ['launch.cmd', 'launch.command', 'launch.sh']) {
    const body = fs.readFileSync(path.join(ROOT, 'scripts', 'comedy-agent', f), 'utf8');
    assert.match(body, /app\.mjs/);
    assert.doesNotMatch(body, /curl|wget|npm install|Invoke-WebRequest/i);
  }
  // Runner guides cover Windows, macOS, and Linux
  for (const osName of ['windows', 'macos', 'linux']) {
    const g = runnerGuide({ repo: '1-7x2/comedy-harness', platform: osName });
    assert.equal(g.platform, osName);
    assert.ok(g.steps.some((s) => s.includes('comedy-agent')));
  }
  assert.match(githubAppGuide({ repo: '1-7x2/comedy-harness' }).steps.join('\n'), /COMEDY_AGENT_APP_ID/);

  // CLI help exits cleanly
  const help = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'comedy-agent', 'cli.mjs'), '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /ComedyAgent/);
});

test('comedy-agent repo integration: triage guard, issue form, CONTRIBUTING.md, and REVIEW.md', () => {
  const triage = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'triage.yml'), 'utf8');
  assert.match(triage, /comedy-agent\/implement/);
  const taskForm = fs.readFileSync(path.join(ROOT, '.github', 'ISSUE_TEMPLATE', 'comedy-agent-task.yml'), 'utf8');
  assert.match(taskForm, /name:\s*ComedyAgent task/);
  assert.match(taskForm, /labels:\s*\["comedy-agent\/implement"\]/);
  assert.equal(fs.existsSync(path.join(ROOT, '.github', 'ISSUE_TEMPLATE', 'claude-task.yml')), false);
  const contrib = fs.readFileSync(path.join(ROOT, 'CONTRIBUTING.md'), 'utf8');
  assert.match(contrib, /ComedyAgent Review/);
  assert.match(contrib, /comedy-agent\/implement/);
  assert.match(contrib, /@ComedyAgent/);
  const reviewDoc = fs.readFileSync(path.join(ROOT, 'REVIEW.md'), 'utf8');
  assert.match(reviewDoc, /ComedyAgent Review/);
  assert.match(reviewDoc, /\.github\/workflows\/comedy-agent-review\.yml/);
});
