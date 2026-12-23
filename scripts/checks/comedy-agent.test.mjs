// Comprehensive unit and integration checks for Comedy Agent (local Ollama PR review, auto-fix, @comedy-agent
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
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  DEFAULT_OLLAMA_URL,
  DEFAULT_PORT,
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
  detectModelTier,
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
  filterNoiseFindings,
  prepare,
  analyze,
  review,
  post,
  runPr,
  codeQuotes,
  lineIsShown,
  earlierReviews,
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
  repairToolArgs,
  scoutRelevantFiles,
  addReaction,
  EDIT_NUDGE,
  runAutoFix,
  runRespond,
} from '../comedy-agent/fix-agent.mjs';
import { createAppServer, startApp } from '../comedy-agent/app.mjs';
import { runnerGuide, githubAppGuide } from '../comedy-agent/setup-runner.mjs';
import {
  buildManifest,
  manifestTargetUrl,
  renderManifestFormHtml,
  exchangeManifestCode,
  configureAppSecretsAndConfig,
  checkGitHubAppSecrets,
  createManifestFlowStore,
  runCreateAppServer,
} from '../comedy-agent/create-github-app.mjs';
import {
  findRunnerDir,
  readRunnerMetadata,
  windowsServiceName,
  syncRunnerEnv,
  buildWindowsServiceInstallScript,
  installService,
} from '../comedy-agent/install-service.mjs';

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

    assert.equal(DEFAULT_PORT, 17420);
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
  assert.match(pickedFallback.warning, /not on this PC/);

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
test('comedy-agent github-app-token: RS256 JWT signs cleanly and resolves comedy-agent[bot] identity', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const jwt = createAppJwt('12345', pem, 1700000000);
  const [h, p, sig] = jwt.split('.');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  assert.equal(verifier.verify(publicKey, Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')), true);
  assert.equal(JSON.parse(Buffer.from(p, 'base64url').toString('utf8')).iss, '12345');

  const fakeFetch = makeFakeOllamaFetch(({ path: ep, method }) => {
    if (ep === '/app') return { json: { slug: 'comedy-agent' } };
    if (ep === '/repos/1-7x2/comedy-harness/installation') return { json: { id: 99 } };
    if (method === 'POST' && ep === '/app/installations/99/access_tokens') return { json: { token: 'ghs_test_token', expires_at: '2026-12-14T00:00:00Z' } };
    if (ep === '/users/comedy-agent%5Bbot%5D') return { json: { id: 777777 } };
    return { status: 404, json: { message: 'not found' } };
  });

  const minted = await mintInstallationToken({ appId: '12345', privateKey: pem, repo: '1-7x2/comedy-harness', fetchImpl: fakeFetch });
  assert.equal(minted.token, 'ghs_test_token');
  assert.equal(minted.botLogin, 'comedy-agent[bot]');
  assert.equal(minted.botEmail, '777777+comedy-agent[bot]@users.noreply.github.com');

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
    assert.match(posted.summaryBody, /### Comedy Agent review/);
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
    assert.match(localRes.summaryBody, /Comedy Agent review/);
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
      botName: 'comedy-agent[bot]',
      botEmail: '41898282+github-actions[bot]@users.noreply.github.com',
      model: 'gemma4:e4b',
    });
    assert.match(msg, /Co-authored-by: 1_7x2 <353584637\+1-7x2@users\.noreply\.github\.com>/);
    assert.match(msg, /Co-authored-by: comedy-agent\[bot\]/);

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
    assert.match(commitMsg, /Co-authored-by: comedy-agent\[bot\]/);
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
    checkAppSecretsImpl: async () => ({ ok: true, configured: false, hasAppId: false, hasPrivateKey: false, botLogin: '', error: '' }),
    getServiceStatusImpl: async () => ({ platform: 'win32', runnerFound: true, runnerDir: 'C:\\actions-runner', installed: true, running: true, status: 'Running', serviceName: 'actions.runner.test' }),
    installServiceImpl: async () => ({ ok: true, installed: true, running: true, message: 'Service started' }),
    runPrImpl: async ({ onProgress }) => {
      onProgress?.({ phase: 'analyze', message: 'Checked 1 file' });
      return { ok: true, summaryBody: '### Comedy Agent review\n\nNothing to report.' };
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
    assert.match(sseText, /### Comedy Agent review/);

    // Setup endpoint reports appSecrets & service status; service install requires CSRF header
    const setupJson = await (await fetch(`${base}/api/setup`)).json();
    assert.equal(setupJson.ok, true);
    assert.equal(setupJson.appSecrets.configured, false);
    assert.equal(setupJson.service.running, true);
    assert.equal((await fetch(`${base}/api/service/install`, { method: 'POST' })).status, 403);
    const svcInstall = await (await fetch(`${base}/api/service/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
      body: '{}',
    })).json();
    assert.equal(svcInstall.ok, true);
    assert.equal(svcInstall.message, 'Service started');

    // 1-click GitHub App start page & invalid callback state handling
    const appStart = await fetch(`${base}/github-app/start?name=Comedy%20Agent`);
    assert.equal(appStart.status, 200);
    assert.match(await appStart.text(), /name="manifest"/);
    const badCb = await fetch(`${base}/github-app/callback?code=x&state=invalid`);
    assert.equal(badCb.status, 400);

    // startApp reuses an already-running Comedy Agent instance on EADDRINUSE and falls back if another server owns the port
    const openedUrls = [];
    const reused = await startApp({
      port,
      openBrowser: true,
      configPath: cfgPath,
      repoDir: ROOT,
      env: {},
      fetchImpl: fakeFetch,
      openWindowImpl: (u) => openedUrls.push(u),
    });
    assert.equal(reused.reused, true);
    assert.equal(reused.url, base);
    assert.deepEqual(openedUrls, [base]);

    const blocker = http.createServer((_req, res) => { res.writeHead(200); res.end('other'); });
    await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
    const blockerPort = blocker.address().port;
    const fallbackCfgPath = path.join(tmp, 'fallback-cfg.json');
    saveConfig({ port: blockerPort }, { configPath: fallbackCfgPath });
    let fallbackApp = null;
    try {
      fallbackApp = await startApp({
        openBrowser: true,
        configPath: fallbackCfgPath,
        repoDir: ROOT,
        env: {},
        fetchImpl: fakeFetch,
        openWindowImpl: (u) => openedUrls.push(u),
      });
      assert.equal(fallbackApp.reused, false);
      assert.notEqual(fallbackApp.port, blockerPort);
      assert.equal(openedUrls.at(-1), fallbackApp.url);
    } finally {
      if (fallbackApp?.server) await new Promise((r) => fallbackApp.server.close(r));
      await new Promise((r) => blocker.close(r));
    }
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

  // CLI help exits cleanly (including create-app and install-service)
  const help = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'comedy-agent', 'cli.mjs'), '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Comedy Agent/);
  assert.match(help.stdout, /create-app/);
  assert.match(help.stdout, /install-service/);
});

test('comedy-agent create-github-app: manifest, CSRF state, conversion, secret upload, and app routes', async () => {
  const tmp = mkTmp('ca-ghapp-');
  try {
    const manifest = buildManifest({
      name: 'Comedy Agent',
      repo: '1-7x2/comedy-harness',
      redirectUrl: 'http://127.0.0.1:17420/github-app/callback',
    });
    assert.equal(manifest.name, 'Comedy Agent');
    assert.equal(manifest.public, false);
    assert.equal(manifest.hook_attributes.active, false);
    assert.equal(manifest.default_permissions.contents, 'write');
    assert.equal(manifest.default_permissions.pull_requests, 'write');
    assert.equal(manifest.default_permissions.issues, 'write');
    assert.equal(manifest.default_permissions.checks, 'write');

    assert.equal(manifestTargetUrl({ state: 'abc' }), 'https://github.com/settings/apps/new?state=abc');
    assert.equal(manifestTargetUrl({ org: 'my-org', state: 'xyz' }), 'https://github.com/organizations/my-org/settings/apps/new?state=xyz');
    const formHtml = renderManifestFormHtml({ manifest, targetUrl: 'https://github.com/settings/apps/new?state=abc', repo: '1-7x2/comedy-harness', nonce: 'n123' });
    assert.match(formHtml, /name="manifest"/);
    assert.match(formHtml, /nonce="n123"/);

    // CSRF store single-use consumption
    const store = createManifestFlowStore();
    const st = store.issue({ repo: '1-7x2/comedy-harness', appName: 'Comedy Agent' });
    assert.equal(store.consume('wrong-state'), null);
    assert.equal(store.consume(st).repo, '1-7x2/comedy-harness');
    assert.equal(store.consume(st), null, 'state is single-use');

    const ghCalls = [];
    const mockGh = (args, opts = {}) => {
      ghCalls.push({ args, input: opts.input });
      if (args[0] === 'secret' && args[1] === 'list') {
        return JSON.stringify([{ name: 'COMEDY_AGENT_APP_ID' }, { name: 'COMEDY_AGENT_PRIVATE_KEY' }]);
      }
      if (args[0] === 'variable' && args[1] === 'get') return 'comedy-agent[bot]\n';
      return '';
    };
    const fakeFetch = makeFakeOllamaFetch(({ method, path: p }) => {
      if (method === 'POST' && p === '/app-manifests/code123/conversions') {
        return { json: { id: 987654, slug: 'comedy-agent', name: 'Comedy Agent', pem: '-----BEGIN RSA PRIVATE KEY-----\nFAKE\n-----END RSA PRIVATE KEY-----\n', html_url: 'https://github.com/apps/comedy-agent' } };
      }
      if (p === '/users/comedy-agent%5Bbot%5D') {
        return { json: { id: 222333, login: 'comedy-agent[bot]' } };
      }
      return { status: 404, json: { message: 'not found' } };
    });

    const appData = await exchangeManifestCode({ code: 'code123', fetchImpl: fakeFetch });
    const cfgPath = path.join(tmp, 'config.json');
    const configured = await configureAppSecretsAndConfig({
      appData,
      repo: '1-7x2/comedy-harness',
      configPath: cfgPath,
      ghExec: mockGh,
      fetchImpl: fakeFetch,
    });
    assert.equal(configured.secretsSaved, true);
    assert.equal(configured.botLogin, 'comedy-agent[bot]');
    assert.equal(configured.botEmail, '222333+comedy-agent[bot]@users.noreply.github.com');
    assert.equal(configured.installUrl, 'https://github.com/apps/comedy-agent/installations/new');
    assert.ok(ghCalls.some((c) => c.args.includes('COMEDY_AGENT_APP_ID') && c.args.includes('987654')));
    assert.ok(ghCalls.some((c) => c.args.includes('COMEDY_AGENT_PRIVATE_KEY') && /BEGIN RSA PRIVATE KEY/.test(c.input)));
    assert.ok(ghCalls.some((c) => c.args.includes('COMEDY_AGENT_BOT_LOGIN') && c.args.includes('comedy-agent[bot]')));
    const savedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(savedCfg.botName, 'comedy-agent[bot]');
    assert.equal(savedCfg.botEmail, '222333+comedy-agent[bot]@users.noreply.github.com');

    const status = checkGitHubAppSecrets({ repo: '1-7x2/comedy-harness', ghExec: mockGh });
    assert.equal(status.configured, true);
    assert.equal(status.botLogin, 'comedy-agent[bot]');

    // End-to-end 1-click loopback server roundtrip
    let readyUrl = '';
    const flowPromise = runCreateAppServer({
      repo: '1-7x2/comedy-harness',
      appName: 'Comedy Agent',
      openBrowser: false,
      configPath: path.join(tmp, 'config2.json'),
      fetchImpl: fakeFetch,
      ghExec: mockGh,
      onReady: ({ startUrl }) => { readyUrl = startUrl; },
    });
    while (!readyUrl) await new Promise((r) => setTimeout(r, 15));
    const startHtml = await (await fetch(readyUrl)).text();
    const stateMatch = /state=([0-9a-f]+)/.exec(startHtml);
    assert.ok(stateMatch, 'start page embeds CSRF state');
    const cbUrl = new URL(`/callback?code=code123&state=${stateMatch[1]}`, readyUrl).toString();
    const cbResp = await fetch(cbUrl);
    assert.equal(cbResp.status, 200);
    const cbHtml = await cbResp.text();
    assert.match(cbHtml, /Step 2: Install Comedy Agent/);
    const flowResult = await flowPromise;
    assert.equal(flowResult.botLogin, 'comedy-agent[bot]');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('comedy-agent install-service & update.bat: cross-OS dry-run, .env sync, and Windows update wiring', () => {
  const tmp = mkTmp('ca-svc-');
  try {
    const runnerDir = path.join(tmp, 'actions-runner');
    fs.mkdirSync(path.join(runnerDir, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(runnerDir, '.runner'), '\uFEFF' + JSON.stringify({
      agentId: 21,
      agentName: 'comedy-agent-win',
      gitHubUrl: 'https://github.com/1-7x2/comedy-harness',
    }));
    fs.writeFileSync(path.join(runnerDir, 'bin', 'RunnerService.exe'), '');
    fs.writeFileSync(path.join(runnerDir, 'svc.sh'), '#!/bin/sh\n');

    assert.equal(findRunnerDir({ runnerDir }), runnerDir);
    const meta = readRunnerMetadata(runnerDir);
    assert.equal(meta.agentName, 'comedy-agent-win');
    assert.equal(meta.repo, '1-7x2/comedy-harness');
    assert.equal(windowsServiceName(meta), 'actions.runner.1-7x2-comedy-harness.comedy-agent-win');

    const cfgPath = path.join(tmp, 'cfg', 'config.json');
    const sync1 = syncRunnerEnv({ runnerDir, configPath: cfgPath });
    assert.equal(sync1.updated, true);
    assert.match(fs.readFileSync(path.join(runnerDir, '.env'), 'utf8'), new RegExp(`COMEDY_AGENT_CONFIG=${path.resolve(cfgPath).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.equal(syncRunnerEnv({ runnerDir, configPath: cfgPath }).updated, false, 'idempotent second sync');

    const ps = buildWindowsServiceInstallScript({ serviceName: windowsServiceName(meta), displayName: 'GitHub Actions Runner', runnerDir });
    assert.match(ps, /New-Service/);
    assert.match(ps, /RunnerService\.exe/);
    assert.match(ps, /delayed-auto/);

    const noopExec = () => '{"exists":false,"name":"","status":"","startType":""}';
    const winDry = installService({ runnerDir, configPath: cfgPath, platform: 'win32', dryRun: true, exec: noopExec });
    assert.equal(winDry.ok, true);
    assert.equal(winDry.dryRun, true);
    assert.match(winDry.message, /actions\.runner\.1-7x2-comedy-harness\.comedy-agent-win/);

    const macDry = installService({ runnerDir, configPath: cfgPath, platform: 'darwin', dryRun: true, exec: () => '' });
    assert.equal(macDry.ok, true);
    assert.match(macDry.message, /svc\.sh install/);

    const linDry = installService({ runnerDir, configPath: cfgPath, platform: 'linux', dryRun: true, exec: () => '' });
    assert.equal(linDry.ok, true);
    assert.match(linDry.message, /svc\.sh install/);

    // Non-existent runner dir skips cleanly in --auto mode
    const missing = installService({ runnerDir: path.join(tmp, 'missing'), auto: true });
    assert.equal(missing.ok, true);
    assert.equal(missing.skipped, true);

    // update.bat calls install-service.mjs --auto cleanly; never mix CRLF/LF on any OS, pure CRLF on Windows
    const bat = fs.readFileSync(path.join(ROOT, 'update.bat'), 'utf8');
    assert.match(bat, /node "scripts\\comedy-agent\\install-service\.mjs" --auto/);
    const hasCrlf = bat.includes('\r\n');
    const hasBareLf = /(?<!\r)\n/.test(bat);
    assert.ok(!(hasCrlf && hasBareLf), 'update.bat does not mix CRLF and LF line endings');
    if (process.platform === 'win32') {
      assert.ok(!hasBareLf, 'update.bat keeps CRLF line endings on Windows');
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('comedy-agent repo integration: triage guard, issue form, CONTRIBUTING.md, and REVIEW.md', () => {
  const triage = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'triage.yml'), 'utf8');
  assert.match(triage, /comedy-agent\/implement/);
  const taskForm = fs.readFileSync(path.join(ROOT, '.github', 'ISSUE_TEMPLATE', 'comedy-agent-task.yml'), 'utf8');
  assert.match(taskForm, /name:\s*Comedy Agent task/);
  assert.match(taskForm, /labels:\s*\["comedy-agent\/implement"\]/);
  assert.equal(fs.existsSync(path.join(ROOT, '.github', 'ISSUE_TEMPLATE', 'claude-task.yml')), false);
  const contrib = fs.readFileSync(path.join(ROOT, 'CONTRIBUTING.md'), 'utf8');
  assert.match(contrib, /Comedy Agent review/);
  assert.match(contrib, /comedy-agent\/implement/);
  assert.match(contrib, /@comedy-agent/);
  const reviewDoc = fs.readFileSync(path.join(ROOT, 'REVIEW.md'), 'utf8');
  assert.match(reviewDoc, /Comedy Agent review/);
  assert.match(reviewDoc, /\.github\/workflows\/comedy-agent-review\.yml/);
});

test('comedy-agent 4B small-model tuning: tier detection, array/tool rescue, noise filter, forgiving edit_file, and scouting', async () => {
  const tmp = mkTmp('ca-4b-');
  try {
    // 1. Model tier detection (including gemma4:e4b small override)
    assert.equal(detectModelTier({ parameterSize: '4.2B' }, 'qwen3.5:4b').tier, 'small');
    assert.equal(detectModelTier({ parameterSize: '7.5B' }, 'gemma4:e4b').tier, 'small');
    assert.equal(detectModelTier({}, 'qwen2.5:3b').tier, 'small');
    assert.equal(detectModelTier({ parameterSize: '7.6B' }, 'qwen2.5-coder:7b').tier, 'medium');
    assert.equal(detectModelTier({ parameterSize: '26B' }, 'gemma4:26b').tier, 'large');
    assert.equal(detectModelTier({}, 'custom-model').tier, 'medium');

    // 2. Bare array extraction & expanded tool call rescue
    assert.deepEqual(extractJson('Here:\n[{"id":1,"verdict":"confirmed"}]'), [{ id: 1, verdict: 'confirmed' }]);
    assert.deepEqual(
      rescueTextToolCalls('call:edit_file{path:<escape>lib/a.js<escape>,old_string:<escape>foo<escape>,new_string:<escape>bar<escape>}', ['edit_file']),
      [{ name: 'edit_file', arguments: { path: 'lib/a.js', old_string: 'foo', new_string: 'bar' } }],
    );
    assert.deepEqual(
      rescueTextToolCalls('read_file(path="lib/a.js", start_line=1)', ['read_file']),
      [{ name: 'read_file', arguments: { path: 'lib/a.js', start_line: 1 } }],
    );
    assert.deepEqual(
      rescueTextToolCalls('{"tool_name":"grep","args":{"pattern":"foo"}}', ['grep']),
      [{ name: 'grep', arguments: { pattern: 'foo' } }],
    );
    assert.deepEqual(rescueTextToolCalls('{"files_read":["a.js"],"findings":[]}', ['read_file']), []);

    // 3. Noise filter drops non-PR files, past-EOF lines, bogus skip claims, and style nits while keeping real bugs
    putFile(tmp, 'lib/real.js', 'export function x() {\n  return 1;\n}\n');
    putFile(tmp, 'scripts/checks/real.test.mjs', 'import test from "node:test";\ntest("real", () => {});\n');
    const kept = filterNoiseFindings([
      { path: 'lib/nonexistent.js', line: 1, title: 'Hallucinated file', why: 'bad', severity: 'high' },
      { path: 'lib/real.js', line: 99, title: 'Past EOF', why: 'out of range', severity: 'high' },
      { path: 'scripts/checks/real.test.mjs', line: 2, title: 'Test was skipped', why: 'uses test.skip', severity: 'high' },
      { path: 'lib/real.js', line: 2, title: 'Consider renaming variable', why: 'nit: naming style readability', severity: 'low' },
      { path: 'lib/real.js', line: 2, title: 'Returns wrong status code', why: 'breaks caller contract on 404', severity: 'high' },
    ], { files: ['lib/real.js', 'scripts/checks/real.test.mjs'], cwd: tmp, deterministic: [] });
    assert.equal(kept.length, 1);
    assert.equal(kept[0].title, 'Returns wrong status code');

    // 4. repairToolArgs & scoutRelevantFiles
    assert.deepEqual(repairToolArgs('edit_file', { file_path: 'lib/real.js', old: 'a', new: 'b', start: '2', end: '3' }), {
      path: 'lib/real.js', old_string: 'a', new_string: 'b', start_line: 2, end_line: 3,
    });
    putFile(tmp, '.env', 'SECRET=123\n');
    const longFile = 'import { a } from "./a.js";\n' + Array.from({ length: 60 }, (_, i) => `// pad ${i + 1}`).join('\n') + '\nexport function targetNeedle() { return 42; }\n';
    putFile(tmp, 'lib/long.js', longFile);
    const scouted = scoutRelevantFiles(tmp, 'Fix bug in lib/real.js and update `targetNeedle()` in lib/long.js, never read .env or CLAUDE.md');
    assert.match(scouted, /lib\/real\.js/);
    assert.match(scouted, /scripts\/checks\/real\.test\.mjs/);
    assert.match(scouted, /import \{ a \} from "\.\/a\.js"/, 'long scouted file keeps top imports');
    assert.match(scouted, /export function targetNeedle\(\)/, 'long scouted file jumps to mentioned symbol');
    assert.doesNotMatch(scouted, /SECRET=123/);
    assert.ok(EDIT_NUDGE.includes('edit_file'));

    // 5. Reaction helper never throws even when gh errors
    const reactionCalls = [];
    const rOk = addReaction({ repo: 'o/r', issueNumber: 5, content: 'eyes', ghExec: (args, opts) => { reactionCalls.push({ args, input: opts?.input }); return '{}'; } });
    assert.equal(rOk.ok, true);
    assert.equal(reactionCalls.length, 1);
    assert.match(reactionCalls[0].args[1], /issues\/5\/reactions$/);
    const rErr = addReaction({ repo: 'o/r', issueNumber: 5, content: 'rocket', ghExec: () => { throw new Error('network'); } });
    assert.equal(rErr.ok, false);

    // 6. Forgiving edit_file (whitespace mismatch + line-range fallback) via runAutoFix
    const origin = path.join(tmp, 'origin.git');
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(origin);
    fs.mkdirSync(repo);
    initGitRepo(repo, { bareOrigin: origin });
    putFile(repo, 'lib/greet.js', 'export function greet(name) {\r\n    return "hi " + name;\r\n}\r\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'main']);
    gitRun(repo, ['push', '-q', '-u', 'origin', 'main']);
    gitRun(repo, ['checkout', '-q', '-b', 'fix-greet']);
    putFile(repo, 'lib/greet.js', 'export function greet(name) {\r\n    return "bye " + name;\r\n}\r\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'broken greet']);
    gitRun(repo, ['push', '-q', '-u', 'origin', 'fix-greet']);
    const headSha = gitRun(repo, ['rev-parse', 'HEAD']);

    const fixDir = path.join(tmp, 'fix-in');
    fs.mkdirSync(fixDir);
    fs.writeFileSync(path.join(fixDir, 'about.md'), '# Fix greet\n');
    fs.writeFileSync(path.join(fixDir, 'findings.jsonl'), JSON.stringify({ path: 'lib/greet.js', line: 2, title: 'wrong greeting', body: 'return "hello " + name', severity: 'high' }) + '\n');

    let turn = 0;
    const fake4bFetch = makeFakeOllamaFetch(({ path: p }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'qwen3.5:4b', size: 3.3e9, details: { parameter_size: '4.2B', context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'qwen3.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') {
        turn++;
        // Turn 1: small model plans without calling a tool -> triggers EDIT_NUDGE
        if (turn === 1) return { json: { model: 'qwen3.5:4b', message: { content: 'I will edit lib/greet.js to return hello.' } } };
        // Turn 2: small model uses aliased args & wrong indentation (2 spaces instead of 4)
        if (turn === 2) {
          return {
            json: {
              model: 'qwen3.5:4b',
              message: {
                content: '',
                tool_calls: [{ id: 'c1', function: { name: 'edit_file', arguments: { file_path: 'lib/greet.js', old: '  return "bye " + name;', new: '  return "hello " + name;' } } }],
              },
            },
          };
        }
        return { json: { model: 'qwen3.5:4b', message: { content: 'Fixed greeting in lib/greet.js.' } } };
      }
      return { status: 404, json: {} };
    });

    const fakeGh = (args) => {
      const url = args[1] || '';
      if (url.includes('/git/ref/heads/fix-greet')) return gitRun(origin, ['rev-parse', 'refs/heads/fix-greet']);
      return '{}';
    };

    const res = await runAutoFix({
      repoDir: repo,
      workDir: fixDir,
      repo: 'o/r',
      pr: 15,
      sha: headSha,
      branch: 'fix-greet',
      main: 'main',
      config: { models: { default: 'qwen3.5:4b' } },
      fetchImpl: fake4bFetch,
      ghExec: fakeGh,
    });
    assert.equal(res.ok, true, res.reason);
    assert.equal(res.pushed, true);
    assert.equal(turn, 3, 'nudge prompted edit on turn 2 and finished on turn 3');
    const updated = fs.readFileSync(path.join(repo, 'lib', 'greet.js'), 'utf8');
    assert.equal(updated, 'export function greet(name) {\r\n    return "hello " + name;\r\n}\r\n', 'CRLF preserved after fuzzy indentation edit');

    // 7. insert_after_line alias repair & implement-mode confused reaction when no change is made
    assert.deepEqual(repairToolArgs('edit_file', { file_path: 'lib/greet.js', old: '', new: '// hi', insert_after: '-1' }), {
      path: 'lib/greet.js', old_string: '', new_string: '// hi', insert_after_line: -1,
    });
    gitRun(repo, ['checkout', '-q', 'main']);
    const noopReactions = [];
    const noopGh = (args, opts = {}) => {
      const url = args[1] || '';
      const input = opts.input ? JSON.parse(opts.input) : null;
      if (url.includes('/reactions')) noopReactions.push(input?.content);
      if (url.includes('/collaborators/')) return JSON.stringify({ permission: 'write' });
      if (url.includes('/users/')) return JSON.stringify({ id: 1, login: 'maintainer', name: 'Maintainer' });
      return '{}';
    };
    const noopFetch = makeFakeOllamaFetch(({ path: p }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'qwen3.5:4b', size: 3.3e9, details: { parameter_size: '4.2B', context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'qwen3.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') return { json: { model: 'qwen3.5:4b', message: { content: 'No change needed: already handled.' } } };
      return { status: 404, json: {} };
    });
    const noopImpl = await runRespond({
      repoDir: repo,
      eventName: 'issues',
      action: 'labeled',
      repo: 'o/r',
      number: 88,
      isPr: false,
      title: 'Already done',
      body: 'Nothing to edit',
      actor: 'maintainer',
      author: 'maintainer',
      main: 'main',
      isImplementLabel: true,
      config: { models: { default: 'qwen3.5:4b' } },
      fetchImpl: noopFetch,
      ghExec: noopGh,
    });
    assert.equal(noopImpl.prUrl, '');
    assert.deepEqual(noopReactions, ['eyes', 'confused'], 'implement mode without a PR reacts confused instead of rocket');

    // 8. insert_after_line works end-to-end inside runRespond
    let insTurn = 0;
    const insGhCalls = [];
    const insGh = (args, opts = {}) => {
      const url = args[1] || '';
      const method = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET';
      const input = opts.input ? JSON.parse(opts.input) : null;
      insGhCalls.push({ method, url, input });
      if (url.includes('/collaborators/')) return JSON.stringify({ permission: 'write' });
      if (url.includes('/users/')) return JSON.stringify({ id: 1, login: 'maintainer', name: 'Maintainer' });
      if (method === 'POST' && url.endsWith('/pulls')) return JSON.stringify({ html_url: 'https://github.com/o/r/pull/101' });
      return '{}';
    };
    const insFetch = makeFakeOllamaFetch(({ path: p }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'qwen3.5:4b', size: 3.3e9, details: { parameter_size: '4.2B', context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'qwen3.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p === '/api/chat') {
        insTurn++;
        if (insTurn === 1) {
          return {
            json: {
              model: 'qwen3.5:4b',
              message: {
                content: '',
                tool_calls: [{ id: 'ins1', function: { name: 'edit_file', arguments: { path: 'lib/greet.js', old_string: '', insert_after_line: -1, new_string: 'export const GREET_OK = true;' } } }],
              },
            },
          };
        }
        return { json: { model: 'qwen3.5:4b', message: { content: 'Appended GREET_OK.' } } };
      }
      return { status: 404, json: {} };
    });
    const insRes = await runRespond({
      repoDir: repo,
      eventName: 'issues',
      action: 'labeled',
      repo: 'o/r',
      number: 89,
      isPr: false,
      title: 'Export GREET_OK',
      body: 'Append GREET_OK in lib/greet.js',
      actor: 'maintainer',
      author: 'maintainer',
      main: 'main',
      isImplementLabel: true,
      config: { models: { default: 'qwen3.5:4b' } },
      fetchImpl: insFetch,
      ghExec: insGh,
    });
    assert.equal(insRes.ok, true, insRes.reason);
    assert.equal(insRes.prUrl, 'https://github.com/o/r/pull/101');
    assert.deepEqual(insGhCalls.filter((c) => c.url.includes('/reactions')).map((c) => c.input?.content), ['eyes', 'rocket']);
    assert.match(gitRun(origin, ['show', `refs/heads/${insRes.branch}:lib/greet.js`]), /export const GREET_OK = true;/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('comedy-agent post & workflows: skip auto-fix on low LLM notes, disable checkout persist-credentials, and avoid about.md prompt confusion', () => {
  const tmp = mkTmp('ca-autofix-hygiene-');
  try {
    // 1. post() keeps low LLM notes in the PR summary without writing them to findings.jsonl or triggering auto-fix.
    const dir = path.join(tmp, 'run');
    fs.mkdirSync(path.join(dir, 'reviewers'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'patches'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ sha: 'a'.repeat(40), since: '' }));
    fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify([{ file: 'scripts/comedy-agent/launch.cmd', patch: 'patches/0.patch' }]));
    fs.writeFileSync(path.join(dir, 'patches', '0.patch'), '@@ -15,3 +15,4 @@\n if not "%CODE%"=="0" (\n+  if "%~1"=="" pause\n )\n');
    fs.writeFileSync(path.join(dir, 'reviewers', 'model.json'), JSON.stringify({ reviewer: 'model', answered: true, missing: [], findings: [] }));
    fs.writeFileSync(path.join(dir, 'verdicts.json'), JSON.stringify({
      confirmed: [
        { path: 'scripts/comedy-agent/launch.cmd', line: 16, title: 'low nitpick', why: 'style only', severity: 'low', by: ['model'], source: 'model' },
      ],
      leftOut: [],
      missing: [],
    }));
    const ghOut = path.join(tmp, 'gh-out-low.txt');
    const rLow = post(dir, {
      dryRun: true,
      env: { REPO: 'o/r', PR: '70', SHA: 'a'.repeat(40), REVIEWERS: 'model', GITHUB_OUTPUT: ghOut },
    });
    assert.equal(rLow.confirmed.length, 1);
    assert.equal(rLow.fixable.length, 0);
    assert.match(rLow.summaryBody, /low nitpick/);
    assert.equal(fs.readFileSync(path.join(dir, 'findings.jsonl'), 'utf8'), '');
    assert.match(fs.readFileSync(ghOut, 'utf8'), /^findings=0$/m);

    // High/medium findings on editable files ARE written for auto-fix; low notes and forbidden maintainer paths are not.
    fs.writeFileSync(path.join(dir, 'verdicts.json'), JSON.stringify({
      confirmed: [
        { path: 'scripts/comedy-agent/launch.cmd', line: 16, title: 'low nitpick', why: 'style only', severity: 'low', by: ['model'], source: 'model' },
        { path: '.github/workflows/build.yml', line: 10, title: 'workflow notice', why: 'maintainer review', severity: 'high', by: ['automated'], source: 'automated' },
        { path: 'scripts/comedy-agent/launch.cmd', line: 16, title: 'real bug', why: 'breaks launch', severity: 'medium', by: ['model'], source: 'model' },
        { path: 'scripts/comedy-agent/app.mjs', line: 5, title: 'syntax error', why: 'invalid js', severity: 'high', by: ['automated'], source: 'automated' },
      ],
      leftOut: [],
      missing: [],
    }));
    const ghOutMix = path.join(tmp, 'gh-out-mix.txt');
    const rMix = post(dir, {
      dryRun: true,
      env: { REPO: 'o/r', PR: '70', SHA: 'a'.repeat(40), REVIEWERS: 'model', GITHUB_OUTPUT: ghOutMix },
    });
    assert.equal(rMix.confirmed.length, 4);
    assert.equal(rMix.fixable.length, 2);
    assert.deepEqual(rMix.fixable.map((f) => f.title), ['real bug', 'syntax error']);
    assert.match(fs.readFileSync(ghOutMix, 'utf8'), /^findings=2$/m);

    // 2. Both push-capable workflows disable actions/checkout persist-credentials so git push authenticates as the App.
    const reviewWf = fs.readFileSync(path.join(ROOT, '.github/workflows/comedy-agent-review.yml'), 'utf8');
    const autoFixSection = reviewWf.slice(reviewWf.indexOf('\n  auto-fix:'));
    assert.match(autoFixSection, /persist-credentials:\s*false/);
    const agentWf = fs.readFileSync(path.join(ROOT, '.github/workflows/comedy-agent.yml'), 'utf8');
    assert.match(agentWf, /persist-credentials:\s*false/);

    // 3. Auto-fix prompt must not name "about.md" in the PR description heading (models otherwise create repo-root about.md).
    const fixAgentSrc = fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent/fix-agent.mjs'), 'utf8');
    assert.doesNotMatch(fixAgentSrc, /## The pull request \(about\.md/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('comedy-agent public wording & bot contributor fallback email', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const fakeFetchNoUser = makeFakeOllamaFetch(({ path: ep, method }) => {
    if (ep === '/app') return { json: { slug: 'comedy-agent' } };
    if (ep === '/repos/1-7x2/comedy-harness/installation') return { json: { id: 99 } };
    if (method === 'POST' && ep === '/app/installations/99/access_tokens') return { json: { token: 'ghs_test_token', expires_at: '2026-12-14T00:00:00Z' } };
    return { status: 500, json: { message: 'transient error' } };
  });
  const minted = await mintInstallationToken({ appId: '12345', privateKey: pem, repo: '1-7x2/comedy-harness', fetchImpl: fakeFetchNoUser });
  assert.equal(minted.botEmail, 'comedy-agent[bot]@users.noreply.github.com');

  const fixAgentSrc = fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent/fix-agent.mjs'), 'utf8');
  assert.doesNotMatch(fixAgentSrc, /on this PC's Ollama/i);
  assert.match(fixAgentSrc, /Opened by Comedy Agent with \\`.*\\`\$\{viaText\(/);
  assert.match(fixAgentSrc, /Comedy Agent auto-fix with \\`.*\\`\$\{viaText\(/);
  assert.match(formatCommitMessage({ summary: 'Test', body: '', botName: 'comedy-agent[bot]', botEmail: '368673012+comedy-agent[bot]@users.noreply.github.com', model: 'qwen3.5:4b' }), /Generated by comedy-agent\[bot\] with qwen3\.5:4b\./);

  const reviewSrc = fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent/review-engine.mjs'), 'utf8');
  assert.match(renderSummary({ sha: 'a'.repeat(40), files: ['lib/a.js'], reviewers: [1] }), /Reviewed by Comedy Agent and automated checks\./);
  assert.doesNotMatch(reviewSrc, /via Ollama/);
});

// ------------------------------------------------------------------------------------------------ runner under another account
test('comedy-agent: self-hosted jobs trust their own checkout when the runner runs as another account (dubious ownership)', () => {
  const yml = (f) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8').replace(/\r\n/g, '\n');
  const job = (text, name) => {
    const at = text.indexOf(`\n  ${name}:\n`);
    assert.ok(at >= 0, `job ${name}`);
    const rest = text.slice(at + 1);
    const end = rest.slice(1).search(/\n  [a-z][\w-]*:\n/);
    return end < 0 ? rest : rest.slice(0, end + 2);
  };
  const jobEnv = (text) => {
    const m = /\n {4}env:\n((?: {6}.*\n)+)/.exec(text);
    assert.ok(m, 'a job-level env');
    const env = {};
    for (const l of m[1].split('\n')) { const kv = /^ {6}([A-Z0-9_]+): (.*)$/.exec(l); if (kv) env[kv[1]] = kv[2].replace(/^'(.*)'$/, '$1'); }
    return env;
  };
  const autoFix = job(yml('comedy-agent-review.yml'), 'auto-fix');
  const agent = job(yml('comedy-agent.yml'), 'agent');
  for (const j of [autoFix, agent]) {
    assert.deepEqual(jobEnv(j), { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '${{ github.workspace }}' });
  }

  // The real step that loads the trusted scripts from main, run the way the Windows service (LocalSystem) runs it on a
  // work folder made by the user's account: git's own switch makes every repository look owned by somebody else.
  const block = /- name: Load trusted Comedy Agent scripts from main\n[\s\S]*?\n {8}run: \|\n((?: {10}.*\n|\n)+)/.exec(autoFix)?.[1];
  assert.ok(block, 'the load step');
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-agent-owner-')));
  try {
    const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
    const seed = path.join(tmp, 'seed');
    fs.mkdirSync(path.join(seed, 'scripts', 'comedy-agent'), { recursive: true });
    fs.writeFileSync(path.join(seed, 'scripts', 'comedy-agent', 'trusted.mjs'), 'export default 1;\n');
    git(seed, 'init', '-q', '-b', 'main');
    git(seed, 'add', '.');
    git(seed, 'commit', '-q', '-m', 'main');
    const origin = path.join(tmp, 'origin.git');
    const work = path.join(tmp, 'checkout');
    git(tmp, 'clone', '-q', '--bare', seed, origin);
    git(tmp, 'clone', '-q', origin, work);
    const script = path.join(tmp, 'load.cjs');
    fs.writeFileSync(script, block.split('\n').map((l) => l.slice(10)).join('\n'));
    // On GitHub the origin is https; here it is a folder, trusted on its own so only the checkout is in question.
    const globalCfg = path.join(tmp, 'gitconfig');
    fs.writeFileSync(globalCfg, `[safe]\n\tdirectory = ${origin.replace(/\\/g, '/')}\n`);
    const base = { ...process.env, GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GIT_CONFIG_GLOBAL: globalCfg, GIT_CONFIG_NOSYSTEM: '1', MAIN: 'main', WORK: path.join(tmp, 'work'), GITHUB_TOKEN: 'not-a-real-token' };
    for (const k of Object.keys(base)) if (/^GIT_CONFIG_(COUNT|KEY_|VALUE_)/.test(k)) delete base[k];
    const run = (env) => spawnSync(process.execPath, [script], { cwd: work, env, encoding: 'utf8' });

    const refused = run(base);
    assert.notEqual(refused.status, 0, 'without the job setting git refuses the checkout, as it did on the runner');
    assert.match(refused.stderr, /dubious ownership/);

    const jobVars = Object.fromEntries(Object.entries(jobEnv(autoFix)).map(([k, v]) => [k, v.replace('${{ github.workspace }}', work)]));
    const env = { ...base, ...jobVars };
    const loaded = run(env);
    assert.equal(loaded.status, 0, loaded.stderr);
    assert.equal(fs.readFileSync(path.join(tmp, 'work', 'scripts', 'trusted.mjs'), 'utf8'), 'export default 1;\n');
    // The later git commands of the job (the fix's branch, commit and push) are trusted the same way.
    const status = spawnSync('git', ['status', '--short'], { cwd: work, env, encoding: 'utf8' });
    assert.equal(status.status, 0, status.stderr);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ small-model second look
// PR #78: a 4B verifier confirmed that `seen.at` should be `seen.info`, auto-fix pushed it (NaN, the cache never hit),
// and the next run with the same model called the same claim wrong. A small model's "confirmed" now needs a second look
// at the exact line before auto-fix acts on it, and the summary keeps what the reviews before it confirmed.
test('comedy-agent small-model second look: auto-fix acts only on claims confirmed twice against their exact line, and earlier summaries stay', async () => {
  const tmp = mkTmp('ca-recheck-');
  try {
    // 1. The pure helpers: the code a claim quotes, and whether a copied line is really one of the shown lines.
    assert.deepEqual(codeQuotes('Uses `seen.at` but should use `seen.info`; `x` and `seen.at` again'), ['seen.at', 'seen.info']);
    const shownLines = [{ n: 1, text: 'export function fresh(seen) {' }, { n: 2, text: '  return Date.now() - seen.at < 60000;' }];
    assert.equal(lineIsShown('return Date.now() - seen.at < 60000;', shownLines), true);
    assert.equal(lineIsShown('    2 >>>   return Date.now() - seen.at < 60000;', shownLines), true, 'the number and marker in front are fine');
    assert.equal(lineIsShown('Date.now() - seen.at', shownLines), true, 'a long enough part of the line is fine');
    assert.equal(lineIsShown('return Date.now() - seen.info < 60000;', shownLines), false, 'a line that is not there');
    assert.equal(lineIsShown('', shownLines), false);
    assert.equal(lineIsShown('at', shownLines), false, 'too short to show the model looked');

    // 2. A hybrid review with qwen3.5:4b: three claims, all confirmed by the first check.
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    initGitRepo(repo);
    putFile(repo, 'CLAUDE.md', '# Rules\n');
    putFile(repo, 'REVIEW.md', '# Review rules\n');
    putFile(repo, 'lib/cache.js', 'export const fresh = () => true;\n');
    putFile(repo, 'lib/math.js', 'export const add = (a, b) => a + b;\n');
    putFile(repo, 'lib/greet.js', 'export const greet = (n) => n;\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'init']);
    gitRun(repo, ['checkout', '-q', '-b', 'cache-change']);
    putFile(repo, 'lib/cache.js', 'export function fresh(seen) {\n  return Date.now() - seen.at < 60000;\n}\n');
    putFile(repo, 'lib/math.js', 'export function add(a, b) {\n  return a - b;\n}\n');
    putFile(repo, 'lib/greet.js', 'export function greet(name) {\n  return "bye " + name;\n}\n');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'change']);

    const wrongClaim = 'fresh() should read `seen.info`, not `seen.at`';
    const realBug = 'add() subtracts instead of adding';
    const unsure = 'greet() says bye';
    const rechecks = [];
    let firstChecks = 0;
    const reply = (o) => ({ json: { model: 'qwen3.5:4b', message: { content: JSON.stringify(o) } } });
    const fetchImpl = makeFakeOllamaFetch(({ path: p, body }) => {
      if (p === '/api/version') return { json: { version: '0.40.22' } };
      if (p === '/api/tags') return { json: { models: [{ name: 'qwen3.5:4b', size: 3.3e9, details: { parameter_size: '4.2B', context_length: 32768 }, capabilities: ['completion', 'tools'] }] } };
      if (p === '/api/ps') return { json: { models: [] } };
      if (p === '/api/show') return { json: { model_info: { 'qwen3.context_length': 32768 }, capabilities: ['completion', 'tools'] } };
      if (p !== '/api/chat') return { status: 404, json: {} };
      const last = String(body.messages.at(-1).content);
      const numbers = [...last.matchAll(/## Number (\d+): (.*)/g)].map((m) => ({ id: Number(m[1]), title: m[2] }));
      if (body.format?.properties?.verdicts?.items?.required?.includes('line_text')) {
        // The second look: one claim at a time.
        assert.equal(numbers.length, 1, 'one claim per second look');
        const { id, title } = numbers[0];
        rechecks.push({ id, title, prompt: last });
        if (title === wrongClaim) return reply({ verdicts: [{ id, line_text: 'return Date.now() - seen.at < 60000;', verdict: 'wrong', reason: 'seen.at is when it was seen; seen.info is an object, so subtracting it gives NaN.' }] });
        if (title === realBug) return reply({ verdicts: [{ id, line_text: '  return a - b;', verdict: 'confirmed', reason: 'Line 2 returns a - b.' }] });
        // Confirmed, but the "copied" line is not in the file: the model didn't look, so it doesn't count.
        return reply({ verdicts: [{ id, line_text: 'return "hello " + name;', verdict: 'confirmed', reason: 'Looks wrong to me.' }] });
      }
      if (body.format?.required?.includes('verdicts')) {
        firstChecks++;
        return reply({ verdicts: numbers.map(({ id, title }) => ({ id, verdict: [wrongClaim, realBug, unsure].includes(title) ? 'confirmed' : 'minor', reason: 'The first check agrees.' })) });
      }
      return reply({
        files_read: ['lib/cache.js', 'lib/math.js', 'lib/greet.js'],
        findings: [
          { path: 'lib/cache.js', line: 2, title: wrongClaim, why: '`seen.at` is undefined; use `Date.now() - seen.info`.', severity: 'high' },
          { path: 'lib/math.js', line: 2, title: realBug, why: 'Line 2 returns `a - b`, so add(2, 3) is -1. Fix: `a + b`.', severity: 'high' },
          { path: 'lib/greet.js', line: 2, title: unsure, why: 'Line 2 returns "bye " + name; it should greet.', severity: 'medium' },
        ],
      });
    });
    const dir = path.join(tmp, 'work');
    prepare(dir, { localOnly: true, cwd: repo, main: 'main', env: {} });
    const res = await review(dir, { config: { reviewMode: 'hybrid', models: { default: 'qwen3.5:4b' } }, cwd: repo, env: {}, fetchImpl });
    assert.ok(firstChecks >= 1);
    assert.equal(res.meta.tiers.verifier, 'small');
    assert.deepEqual(rechecks.map((r) => r.title).sort(), [realBug, unsure, wrongClaim].sort(), 'every claim the small model confirmed got a second look, and only those');
    // The second look shows the exact line, and what the claim quotes looked up in the lines by the program.
    const cachePrompt = rechecks.find((r) => r.title === wrongClaim).prompt;
    assert.match(cachePrompt, />>>\s+return Date\.now\(\) - seen\.at < 60000;/);
    assert.match(cachePrompt, /- `seen\.at`: on line 2/);
    assert.match(cachePrompt, /- `seen\.info`: not in lines 1-3/);

    const model = (list) => list.filter((f) => !f.certain);
    const byTitle = (list, t) => list.find((f) => f.title === t);
    assert.equal(byTitle(res.verdicts.confirmed, realBug)?.rechecked, true, 'confirmed twice, the second time with its line copied');
    assert.equal(byTitle(res.verdicts.confirmed, unsure)?.rechecked, false, 'stays confirmed once: the copied line is not in the file');
    assert.match(byTitle(res.verdicts.confirmed, unsure).recheck, /didn't copy line 2/);
    assert.equal(byTitle(res.verdicts.confirmed, wrongClaim), undefined, 'the claim the second look disproved is not confirmed');
    const disputed = byTitle(res.verdicts.leftOut, wrongClaim);
    assert.equal(disputed?.verdict, 'disputed');
    assert.match(disputed.reason, /^The first check confirmed it \(The first check agrees\)\. The second look at line 2: seen\.at is when it was seen/);
    assert.deepEqual([res.meta.counts.rechecked, res.meta.counts.onceOnly, res.meta.counts.disputed], [1, 1, 1]);

    // 3. post(): only the claim confirmed twice goes to auto-fix; the other one is named in the summary for people.
    const ghOut = path.join(tmp, 'gh-out.txt');
    const posted = post(dir, { dryRun: true, botLogins: [], env: { GITHUB_OUTPUT: ghOut } });
    assert.deepEqual(model(posted.fixable).map((f) => f.title), [realBug]);
    assert.deepEqual(posted.heldBack.map((f) => f.title), [unsure]);
    const jsonl = fs.readFileSync(path.join(dir, 'findings.jsonl'), 'utf8');
    assert.match(jsonl, /add\(\) subtracts instead of adding/);
    assert.match(jsonl, /"checked":"twice"/);
    assert.doesNotMatch(jsonl, /seen\.info|says bye/);
    assert.match(fs.readFileSync(ghOut, 'utf8'), new RegExp(`^findings=${posted.fixable.length}$`, 'm'));
    assert.match(posted.summaryBody, /\*\*Auto-fix leaves out 1 of these:\*\* a small model confirmed it once/);
    assert.match(posted.summaryBody, /greet\(\) says bye/);
    assert.match(posted.summaryBody, /a second look at its line didn't confirm it/);

    // 4. The gate holds on its own: a small verifier's confirmed finding without a second look is never handed to
    // auto-fix, and auto-fix then has nothing to push (no model, no git, no GitHub needed to say so).
    const gate = path.join(tmp, 'gate');
    fs.mkdirSync(path.join(gate, 'reviewers'), { recursive: true });
    fs.mkdirSync(path.join(gate, 'patches'), { recursive: true });
    fs.writeFileSync(path.join(gate, 'meta.json'), JSON.stringify({ sha: 'a'.repeat(40), since: '' }));
    fs.writeFileSync(path.join(gate, 'files.json'), JSON.stringify([{ file: 'lib/routes/models.js', patch: 'patches/0.patch' }]));
    fs.writeFileSync(path.join(gate, 'patches', '0.patch'), '@@ -40,3 +40,3 @@\n const strataSeen = {};\n-  return Date.now() - strataSeen.when < 5000;\n+  return Date.now() - strataSeen.at < 5000;\n }\n');
    fs.writeFileSync(path.join(gate, 'reviewers', 'model.json'), JSON.stringify({ reviewer: 'model', answered: true, missing: [], findings: [] }));
    const onceConfirmed = { path: 'lib/routes/models.js', line: 41, title: 'strataSeen.at should be strataSeen.info', why: 'at is undefined', severity: 'high', by: ['model'], source: 'model', verdict: 'confirmed', reason: 'Looks right.' };
    fs.writeFileSync(path.join(gate, 'verdicts.json'), JSON.stringify({ confirmed: [onceConfirmed], leftOut: [], missing: [] }));
    const writeTier = (verifier) => fs.writeFileSync(path.join(gate, 'review-meta.json'), JSON.stringify({ mode: 'hybrid', models: { reviewer: 'm', verifier: 'm' }, tiers: { reviewer: verifier, verifier }, reviewers: ['model'], counts: {} }));
    writeTier('small');
    const held = post(gate, { dryRun: true, botLogins: [], env: { REPO: 'o/r', PR: '78', SHA: 'a'.repeat(40) } });
    assert.equal(held.fixable.length, 0, 'confirmed once by a small model: not for auto-fix');
    assert.equal(held.heldBack.length, 1);
    assert.equal(fs.readFileSync(path.join(gate, 'findings.jsonl'), 'utf8'), '');
    const noModel = () => { throw new Error('auto-fix must not ask a model when nothing was confirmed twice'); };
    const fix = await runAutoFix({ repoDir: repo, workDir: gate, repo: 'o/r', pr: 78, sha: 'a'.repeat(40), branch: 'model-servers', config: { models: { default: 'qwen3.5:4b' } }, fetchImpl: noModel, ghExec: noModel });
    assert.equal(fix.pushed, false);
    assert.match(fix.reason, /Nothing to fix/);
    // A bigger verifier's one verdict is enough, as before; a finding marked "not rechecked" never is.
    writeTier('large');
    assert.equal(post(gate, { dryRun: true, botLogins: [], env: { REPO: 'o/r', PR: '78', SHA: 'a'.repeat(40) } }).fixable.length, 1);
    fs.writeFileSync(path.join(gate, 'verdicts.json'), JSON.stringify({ confirmed: [{ ...onceConfirmed, rechecked: false }], leftOut: [], missing: [] }));
    assert.equal(post(gate, { dryRun: true, botLogins: [], env: { REPO: 'o/r', PR: '78', SHA: 'a'.repeat(40) } }).fixable.length, 0);
    fs.writeFileSync(path.join(gate, 'verdicts.json'), JSON.stringify({ confirmed: [{ ...onceConfirmed, rechecked: true }], leftOut: [], missing: [] }));
    writeTier('small');
    assert.equal(post(gate, { dryRun: true, botLogins: [], env: { REPO: 'o/r', PR: '78', SHA: 'a'.repeat(40) } }).fixable.length, 1, 'confirmed twice: auto-fix may act on it');

    // 5. Earlier summaries stay: what the last review confirmed and what auto-fix pushed are kept in the new summary,
    // from Comedy Agent's own comments only.
    const firstSha = `c8d82c7${'0'.repeat(33)}`;
    const fixSha = `39e72e4${'1'.repeat(33)}`;
    const oldSummary = renderSummary({ sha: firstSha, files: [{ file: 'lib/routes/models.js' }], reviewers: [{ id: 'model' }], confirmed: [onceConfirmed, { ...onceConfirmed, path: 'public/modelsources.js', line: 12, title: 'Strata profiles fail silently' }] });
    const bot = { login: 'comedyagent[bot]' };
    const comments = [
      { id: 701, user: bot, body: oldSummary },
      { id: 702, user: bot, body: `### Auto-fix\n\nChanged things.\n\nPushed ${fixSha}. The builds run again on it.` },
      { id: 703, user: { login: 'someone' }, body: `${MARK} sha=${'d'.repeat(40)} -->\n| Fake | \`x.js:1\` | high | x |\n### Auto-fix\nPushed ${'e'.repeat(40)}.` },
    ];
    const kept = earlierReviews(comments, { sha: 'a'.repeat(40) });
    assert.match(kept, /^<details><summary>Earlier reviews on this pull request \(1\); auto-fix pushed 1 commit<\/summary>/);
    assert.match(kept, /- Commit `c8d82c7`: 2 confirmed: \*\*strataSeen\.at should be strataSeen\.info\*\* \(`lib\/routes\/models\.js:41`\); \*\*Strata profiles fail silently\*\* \(`public\/modelsources\.js:12`\)\./);
    assert.match(kept, /Auto-fix pushed `39e72e4`/);
    assert.doesNotMatch(kept, /Fake|ddddddd|eeeeeee/, 'only Comedy Agent\'s own comments count');
    assert.doesNotMatch(kept, /sha=|This review is not complete/, 'nothing that lastReviewed() would read');
    assert.equal(earlierReviews([{ id: 1, user: bot, body: renderSummary({ sha: 'a'.repeat(40) }) }], { sha: 'a'.repeat(40) }), '', 'a rerun on the same commit with nothing before it keeps nothing');
    assert.equal(earlierReviews([]), '');

    // post() on GitHub (a gh stand-in): the new summary replaces the old one and keeps it; a later one keeps both.
    const stand = path.join(tmp, 'gh.mjs');
    const stateFile = path.join(tmp, 'gh-state.json');
    fs.writeFileSync(stand, `import fs from 'node:fs';
const s = JSON.parse(fs.readFileSync(process.env.GH_STATE, 'utf8'));
const a = process.argv.slice(2); const url = a[1];
const method = a.includes('--method') ? a[a.indexOf('--method') + 1] : 'GET';
const input = a.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : null;
s.calls.push({ method, url, input });
const list = (l) => process.stdout.write(l.map((x) => JSON.stringify(x)).join('\\n') + '\\n');
if (method === 'GET' && /\\/issues\\/\\d+\\/comments/.test(url)) list(s.issueComments);
else if (method === 'GET' && /\\/pulls\\/\\d+$/.test(url)) process.stdout.write(JSON.stringify(s.pr));
else if (method === 'PATCH') s.issueComments.find((c) => url.endsWith('/' + c.id)).body = input.body;
else if (method === 'POST' && /\\/issues\\/\\d+\\/comments$/.test(url)) s.issueComments.push({ id: 900, user: { login: 'comedyagent[bot]' }, body: input.body });
fs.writeFileSync(process.env.GH_STATE, JSON.stringify(s));
`);
    const secondSha = 'a'.repeat(40);
    fs.writeFileSync(stateFile, JSON.stringify({ calls: [], issueComments: comments, pr: { state: 'open', head: { sha: secondSha } } }));
    const ghEnv = { REVIEW_GH: stand, GH_STATE: stateFile, REPO: 'o/r', PR: '78', SHA: secondSha };
    const second = post(gate, { botLogins: [], env: ghEnv });
    assert.equal(second.posted, true);
    let state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(state.calls.some((c) => c.method === 'PATCH' && c.url.endsWith('/issues/comments/701')), 'the bot\'s own summary is updated, not the look-alike');
    const afterSecond = state.issueComments.find((c) => c.id === 701).body;
    assert.match(afterSecond, new RegExp(`^${MARK} sha=${secondSha} -->`));
    assert.match(afterSecond, /- Commit `c8d82c7`: 2 confirmed/);
    assert.equal(lastReviewed(state.issueComments), secondSha, 'the kept section doesn\'t confuse which commit was reviewed last');

    const thirdSha = 'b'.repeat(40);
    state.pr.head.sha = thirdSha;
    fs.writeFileSync(stateFile, JSON.stringify(state));
    post(gate, { botLogins: [], env: { ...ghEnv, SHA: thirdSha } });
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const afterThird = state.issueComments.find((c) => c.id === 701).body;
    assert.match(afterThird, /Earlier reviews on this pull request \(2\); auto-fix pushed 1 commit/);
    assert.ok(afterThird.indexOf('- Commit `aaaaaaa`: 1 confirmed') < afterThird.indexOf('- Commit `c8d82c7`: 2 confirmed'), 'newest first');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ the workflow's script folder
// PR #78 made strata.mjs import ../../lib/serverstart.js. The review workflow copies scripts/comedy-agent/ from main into
// one folder, where that path leads nowhere, so Comedy Agent review stopped in its input job on every pull request (#79).
test('comedy-agent scripts load from the one folder the review workflow copies them into, with or without lib/serverstart.js', async () => {
  const tmp = mkTmp('ca-flat-');
  try {
    const flat = (name, withShared) => {
      const dir = path.join(tmp, name, 'scripts');
      fs.cpSync(path.join(ROOT, 'scripts', 'comedy-agent'), dir, { recursive: true, filter: (p) => !/[\\/]node_modules([\\/]|$)/.test(p) });
      if (withShared) fs.copyFileSync(path.join(ROOT, 'lib', 'serverstart.js'), path.join(dir, 'serverstart.js'));
      return dir;
    };

    // 1. The scripts the jobs run import there, also without serverstart.js (a child process: its own module cache).
    const bare = flat('bare', false);
    const run = ['review-engine.mjs', 'fix-agent.mjs', 'github-app-token.mjs', 'strata.mjs'];
    const imported = spawnSync(process.execPath, ['--input-type=module', '-e', `for (const f of ${JSON.stringify(run)}) await import(new URL(f, ${JSON.stringify(pathToFileURL(bare + path.sep).href)}));`], { encoding: 'utf8', windowsHide: true });
    assert.equal(imported.status, 0, imported.stderr);

    // 2. Without serverstart.js, starting Strata says why it can't, instead of throwing. Nothing real is found or run:
    // COMEDY_STRATA_CLI points at nothing, and exec and launch throw.
    const conf = { models: { default: 'strata/test-model' }, strataUrl: 'http://127.0.0.1:9', strataAutoStart: true };
    const env = { COMEDY_STRATA_CLI: path.join(tmp, 'no-strata-here') };
    const offline = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
    const never = () => { throw new Error('nothing may run in this check'); };
    const opts = { env, platform: 'linux', fetchImpl: offline, exec: never, launchImpl: never, waitMs: 0, pollMs: 0 };
    const bareStrata = await import(pathToFileURL(path.join(bare, 'strata.mjs')).href);
    const missing = await bareStrata.ensureStrata(conf, opts);
    assert.equal(missing.needed, true);
    assert.equal(missing.started, false);
    assert.match(missing.error, /can't start it: lib\/serverstart\.js is neither next to .* nor in the repository's lib folder\.$/);
    assert.match((await bareStrata.prepareStrataStart(conf, { env, platform: 'linux', exec: never })).error, /lib\/serverstart\.js is neither next to/);

    // 3. With serverstart.js next to them, as the workflow puts it, the same calls get as far as looking for Strata.
    const withShared = flat('with', true);
    const sharedStrata = await import(pathToFileURL(path.join(withShared, 'strata.mjs')).href);
    const noCli = await sharedStrata.ensureStrata(conf, opts);
    assert.doesNotMatch(String(noCli.error), /serverstart/);
    assert.match(noCli.error, /can't start it\. Pick strata\/test-model again/);
    assert.match((await sharedStrata.prepareStrataStart(conf, { env, platform: 'linux', exec: never })).error, /command line \(strata\) was not found/);

    // 4. The workflow puts it there: the input job (which the review and post jobs take their scripts from) and the
    // auto-fix job both copy lib/serverstart.js from main next to the scripts.
    const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/comedy-agent-review.yml'), 'utf8');
    const inputJob = wf.slice(wf.indexOf('\n  input:'), wf.indexOf('\n  review:'));
    assert.match(inputJob, /git show "origin\/\$MAIN:lib\/serverstart\.js" > "\$WORK\/scripts\/serverstart\.js"/);
    assert.match(inputJob, /cp lib\/serverstart\.js "\$WORK\/scripts\/"/);
    const autoFixJob = wf.slice(wf.indexOf('\n  auto-fix:'));
    assert.match(autoFixJob, /`\$\{ref\}:lib\/serverstart\.js`/);
    assert.match(autoFixJob, /fs\.writeFileSync\(path\.join\(outDir, 'serverstart\.js'\), shared\)/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
