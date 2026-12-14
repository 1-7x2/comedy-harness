// ComedyAgent Model Switcher & Control App — local-only HTTP server (127.0.0.1) with zero external dependencies.
// Opens as a native-feeling dark desktop window (Edge/Chrome --app mode on Windows/macOS/Linux) with zero downloads.
// Lets you scroll installed Ollama models (and Strata's, as strata/<model>), click to switch Reviewer/Verifier/Fixer
// models, give a model a username (what GitHub shows instead of its full name; never two models with one name), run live
// dry-run or PR reviews, sync repo variables, and inspect self-hosted runner readiness.
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PORT,
  loadConfig,
  saveConfig,
  defaultConfigPath,
  normalizeOllamaUrl,
  VALID_REVIEW_MODES,
  VALID_THINKING_MODES,
} from './config.mjs';
import { checkHealth, listModels, listStrataModels, pickModel, matchInstalledModel } from './ollama.mjs';
import { prepareStrataStart, strataTaskExists, neededStrataModel } from './strata.mjs';
import { detectRepo, listRunners, runnerGuide, githubAppGuide } from './setup-runner.mjs';
import {
  DEFAULT_APP_NAME,
  buildManifest,
  manifestTargetUrl,
  renderManifestFormHtml,
  renderResultHtml,
  exchangeManifestCode,
  configureAppSecretsAndConfig,
  checkGitHubAppSecrets,
  createManifestFlowStore,
  sanitizeAppName,
} from './create-github-app.mjs';
import { getServiceStatus, installService } from './install-service.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(HERE, 'ui');
const MAX_BODY_BYTES = 128 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function isAllowedLoopbackHost(hostHeader, boundPort) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (!h) return false;
  return h === `127.0.0.1:${boundPort}` || h === `localhost:${boundPort}` || h === `[::1]:${boundPort}`;
}

function isAllowedOrigin(originHeader, boundPort) {
  if (!originHeader) return true;
  try {
    const u = new URL(originHeader);
    if (u.protocol !== 'http:') return false;
    const hostOk = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
    return hostOk && String(u.port || '80') === String(boundPort);
  } catch {
    return false;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
  });
  res.end(payload);
}

function listRecentPrs(repo, cwd) {
  if (!repo) return { ok: false, prs: [], error: 'No GitHub repository detected.' };
  try {
    const raw = execFileSync('gh', [
      'pr', 'list', '--repo', repo, '--state', 'all', '--limit', '20',
      '--json', 'number,title,state,headRefName,headRefOid,baseRefName,updatedAt,isDraft,url',
    ], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const list = JSON.parse(raw || '[]');
    return { ok: true, prs: Array.isArray(list) ? list : [], error: '' };
  } catch (err) {
    return { ok: false, prs: [], error: String(err.stderr || err.message || err).trim() };
  }
}

function syncRepoVariables({ repo, model, reviewMode, cwd }) {
  if (!repo) throw new Error('No GitHub repository detected.');
  const updated = [];
  if (model) {
    execFileSync('gh', ['variable', 'set', 'COMEDY_AGENT_MODEL', '--repo', repo, '--body', model], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    updated.push(`COMEDY_AGENT_MODEL=${model}`);
  }
  if (reviewMode && VALID_REVIEW_MODES.includes(reviewMode)) {
    execFileSync('gh', ['variable', 'set', 'COMEDY_AGENT_REVIEW_MODE', '--repo', repo, '--body', reviewMode], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    updated.push(`COMEDY_AGENT_REVIEW_MODE=${reviewMode}`);
  }
  return updated;
}

export function createAppServer({
  configPath,
  repoDir = process.cwd(),
  env = process.env,
  fetchImpl = fetch,
  runPrImpl = null,
  listPrsImpl = null,
  listRunnersImpl = null,
  syncVarsImpl = null,
  checkAppSecretsImpl = null,
  getServiceStatusImpl = null,
  installServiceImpl = null,
  prepareStrataImpl = null, // (checks: a stand-in for setting up Strata's start, strata.mjs)
  strataTaskImpl = null,
  ghExec = undefined,
  apiBase = 'https://api.github.com',
  githubBase = 'https://github.com',
} = {}) {
  let boundPort = 0;
  let activeJob = null;
  const manifestStore = createManifestFlowStore();

  const getRepo = () => detectRepo(repoDir);

  const server = http.createServer(async (req, res) => {
    try {
      if (!boundPort) {
        const addr = server.address();
        boundPort = typeof addr === 'object' && addr ? addr.port : 0;
      }
      if (!isAllowedLoopbackHost(req.headers.host, boundPort)) {
        return sendJson(res, 403, { ok: false, error: 'Forbidden host header' });
      }
      if (!isAllowedOrigin(req.headers.origin, boundPort)) {
        return sendJson(res, 403, { ok: false, error: 'Cross-origin requests are blocked' });
      }

      const url = new URL(req.url || '/', `http://127.0.0.1:${boundPort}`);
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();

      // Require custom header on state-changing API requests (CSRF defense)
      if (pathname.startsWith('/api/') && method !== 'GET' && method !== 'HEAD') {
        if (req.headers['x-comedy-agent'] !== '1') {
          return sendJson(res, 403, { ok: false, error: 'Missing X-Comedy-Agent header' });
        }
      }

      // ---- 1-Click GitHub App Manifest flow routes
      if (method === 'GET' && pathname === '/github-app/start') {
        const repo = getRepo();
        const appName = sanitizeAppName(url.searchParams.get('name') || DEFAULT_APP_NAME);
        const org = String(url.searchParams.get('org') || '').trim();
        const state = manifestStore.issue({ repo, appName, org });
        const redirectUrl = `http://127.0.0.1:${boundPort}/github-app/callback`;
        const manifest = buildManifest({ name: appName, repo, redirectUrl });
        const targetUrl = manifestTargetUrl({ org, state, githubBase });
        const nonce = crypto.randomBytes(16).toString('base64');
        const html = renderManifestFormHtml({ manifest, targetUrl, repo, nonce });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action ${githubBase}; frame-ancestors 'none'`,
          'x-content-type-options': 'nosniff',
        });
        return res.end(html);
      }

      if (method === 'GET' && pathname === '/github-app/callback') {
        const state = url.searchParams.get('state') || '';
        const code = url.searchParams.get('code') || '';
        const entry = manifestStore.consume(state);
        if (!entry) {
          res.writeHead(400, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          return res.end(renderResultHtml({
            ok: false,
            title: 'Invalid or expired setup session',
            message: 'The GitHub callback state did not match an active setup request. Start the setup again from the GitHub Setup tab.',
          }));
        }
        try {
          const appData = await exchangeManifestCode({ code, apiBase, fetchImpl });
          const result = await configureAppSecretsAndConfig({
            appData,
            repo: entry.repo,
            configPath,
            env,
            cwd: repoDir,
            apiBase,
            ghExec,
            fetchImpl,
          });
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          return res.end(renderResultHtml({
            ok: true,
            title: `${result.appName} is registered!`,
            message: `Repository secrets saved for ${result.repo || 'your repository'}. Click below to install ${result.botLogin}.`,
            result,
          }));
        } catch (err) {
          res.writeHead(500, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          return res.end(renderResultHtml({
            ok: false,
            title: 'Could not finish GitHub App registration',
            message: err?.message || String(err),
          }));
        }
      }

      // ---- Static UI files
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        }
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(UI_DIR, rel);
        if (!resolved.startsWith(UI_DIR + path.sep) && resolved !== UI_DIR) {
          res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Forbidden');
        }
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Not found');
        }
        const ext = path.extname(resolved).toLowerCase();
        const body = fs.readFileSync(resolved);
        res.writeHead(200, {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-store',
          'content-security-policy': CSP,
          'x-content-type-options': 'nosniff',
        });
        return res.end(method === 'HEAD' ? undefined : body);
      }

      // ---- API routes
      // Ollama's models, then Strata's (strata/<model>) when a Strata server answers at its address.
      const allModels = async (config, ollamaUrl = config.ollamaUrl) => {
        const [health, strata] = await Promise.all([checkHealth(ollamaUrl, { fetchImpl }), listStrataModels(config.strataUrl, { fetchImpl })]);
        const own = health.ok ? await listModels(ollamaUrl, { fetchImpl }).catch(() => []) : [];
        return { health, strata: { ok: strata.length > 0, url: config.strataUrl, count: strata.length }, models: [...own, ...strata] };
      };
      if (method === 'GET' && pathname === '/api/state') {
        const config = loadConfig({ configPath, env });
        const { health, strata, models } = await allModels(config);
        // How a review would start Strata, when a role uses a Strata model (strata.mjs).
        if (['reviewer', 'verifier', 'fixer'].some((r) => neededStrataModel(config, r))) {
          strata.start = { autoStart: config.strataAutoStart, profile: config.strataProfile, task: process.platform === 'win32' ? (strataTaskImpl ? strataTaskImpl() : strataTaskExists()) : null };
        }
        const resolved = {
          reviewer: pickModel({ config, role: 'reviewer', models }),
          verifier: pickModel({ config, role: 'verifier', models }),
          fixer: pickModel({ config, role: 'fixer', models, preferTools: true }),
        };
        return sendJson(res, 200, {
          ok: true,
          config,
          configPath: configPath ? path.resolve(configPath) : defaultConfigPath(env),
          ollama: health,
          strata,
          models,
          resolved,
          repo: getRepo(),
          platform: process.platform,
          jobRunning: Boolean(activeJob && !activeJob.done),
        });
      }

      if (method === 'GET' && pathname === '/api/models') {
        const config = loadConfig({ configPath, env });
        const targetUrl = url.searchParams.get('ollamaUrl') ? normalizeOllamaUrl(url.searchParams.get('ollamaUrl')) : config.ollamaUrl;
        const { health, strata, models } = await allModels(config, targetUrl);
        return sendJson(res, 200, { ok: true, ollama: health, strata, models });
      }

      if (method === 'POST' && pathname === '/api/select-model') {
        const body = await readJsonBody(req);
        const role = String(body.role || 'default');
        if (!['default', 'reviewer', 'verifier', 'fixer'].includes(role)) {
          return sendJson(res, 400, { ok: false, error: `Invalid role "${role}"` });
        }
        const model = String(body.model ?? '').trim();
        const config = loadConfig({ configPath, env });
        // Non-empty model selection must exist on Ollama or Strata (unless role override is being cleared back to default)
        if (model) {
          const { health, models: installed } = await allModels(config);
          if (!health.ok && !installed.length) {
            return sendJson(res, 503, { ok: false, error: `Ollama is offline at ${config.ollamaUrl}: ${health.error}` });
          }
          const matched = matchInstalledModel(model, installed);
          if (!matched) {
            return sendJson(res, 400, {
              ok: false,
              error: `Model "${model}" is not installed on Ollama${config.strataUrl ? ' or Strata' : ''}. Available: ${installed.map((m) => m.name).join(', ') || 'none'}`,
            });
          }
          let saved = saveConfig({ models: { [role]: matched.name } }, { configPath, env });
          // A Strata model: set up how a review starts Strata when it isn't running (the profile, and on Windows the
          // Scheduled Task the runner service uses to start it as you).
          let strataStart;
          if (matched.server === 'strata' && saved.config.strataAutoStart !== false) {
            strataStart = await (prepareStrataImpl ? prepareStrataImpl(saved.config) : prepareStrataStart(saved.config, { env: { ...process.env, ...env } }));
            if (strataStart?.profile && strataStart.profile !== saved.config.strataProfile) saved = saveConfig({ strataProfile: strataStart.profile }, { configPath, env });
          }
          return sendJson(res, 200, { ok: true, role, model: matched.name, config: saved.config, configPath: saved.path, ...(strataStart ? { strataStart } : {}) });
        }
        const saved = saveConfig({ models: { [role]: '' } }, { configPath, env });
        return sendJson(res, 200, { ok: true, role, model: '', config: saved.config, configPath: saved.path });
      }

      if (method === 'POST' && pathname === '/api/config') {
        const body = await readJsonBody(req);
        const patch = {};
        if (body.ollamaUrl !== undefined) patch.ollamaUrl = normalizeOllamaUrl(body.ollamaUrl);
        if (body.strataUrl !== undefined) patch.strataUrl = String(body.strataUrl).trim() ? normalizeOllamaUrl(body.strataUrl) : '';
        if (body.strataAutoStart !== undefined) patch.strataAutoStart = Boolean(body.strataAutoStart);
        if (body.reviewMode !== undefined) {
          if (!VALID_REVIEW_MODES.includes(body.reviewMode)) {
            return sendJson(res, 400, { ok: false, error: `Invalid reviewMode "${body.reviewMode}"` });
          }
          patch.reviewMode = body.reviewMode;
        }
        if (body.thinking !== undefined) {
          if (!VALID_THINKING_MODES.includes(body.thinking)) {
            return sendJson(res, 400, { ok: false, error: `Invalid thinking mode "${body.thinking}"` });
          }
          patch.thinking = body.thinking;
        }
        if (body.autoFix !== undefined) patch.autoFix = Boolean(body.autoFix);
        if (body.numCtx !== undefined) patch.numCtx = Number(body.numCtx) || 0;
        if (body.temperature !== undefined) patch.temperature = Number(body.temperature);
        if (body.timeoutMs !== undefined) patch.timeoutMs = Number(body.timeoutMs);
        if (body.botName !== undefined) patch.botName = String(body.botName);
        if (body.botEmail !== undefined) patch.botEmail = String(body.botEmail);
        if (body.mentionHandle !== undefined) patch.mentionHandle = String(body.mentionHandle);
        if (body.models && typeof body.models === 'object') patch.models = body.models;
        if (body.usernames && typeof body.usernames === 'object') patch.usernames = body.usernames;
        let saved;
        try { saved = saveConfig(patch, { configPath, env }); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        return sendJson(res, 200, { ok: true, config: saved.config, configPath: saved.path });
      }

      // A model's username: what GitHub shows instead of its full name. '' takes it away. Two models never share one.
      if (method === 'POST' && pathname === '/api/username') {
        const body = await readJsonBody(req);
        const model = String(body.model ?? '').trim();
        if (!model) return sendJson(res, 400, { ok: false, error: 'Which model? (model is missing)' });
        let saved;
        try { saved = saveConfig({ usernames: { [model]: String(body.username ?? '') } }, { configPath, env }); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        return sendJson(res, 200, { ok: true, model, username: saved.config.usernames[model] || '', config: saved.config, configPath: saved.path });
      }

      if (method === 'GET' && pathname === '/api/prs') {
        const repo = getRepo();
        const resPrs = listPrsImpl ? await listPrsImpl(repo) : listRecentPrs(repo, repoDir);
        return sendJson(res, 200, { ok: true, repo, ...resPrs });
      }

      if (method === 'GET' && pathname === '/api/setup') {
        const repo = getRepo() || 'OWNER/REPO';
        const runners = listRunnersImpl ? await listRunnersImpl(repo) : listRunners(repo, repoDir);
        const appSecrets = checkAppSecretsImpl
          ? await checkAppSecretsImpl(repo)
          : checkGitHubAppSecrets({ repo: repo === 'OWNER/REPO' ? '' : repo, cwd: repoDir, ghExec });
        const service = getServiceStatusImpl ? await getServiceStatusImpl() : getServiceStatus({ env });
        return sendJson(res, 200, {
          ok: true,
          repo,
          runners,
          appSecrets,
          service,
          guides: {
            windows: runnerGuide({ repo, platform: 'windows' }),
            macos: runnerGuide({ repo, platform: 'macos' }),
            linux: runnerGuide({ repo, platform: 'linux' }),
          },
          appGuide: githubAppGuide({ repo }),
        });
      }

      if (method === 'GET' && pathname === '/api/service/status') {
        const service = getServiceStatusImpl ? await getServiceStatusImpl() : getServiceStatus({ env });
        return sendJson(res, 200, { ok: true, service });
      }

      if (method === 'POST' && pathname === '/api/service/install') {
        const body = await readJsonBody(req);
        const runnerDir = typeof body.runnerDir === 'string' ? body.runnerDir.trim() : '';
        const resSvc = installServiceImpl
          ? await installServiceImpl({ runnerDir, configPath: configPath ? path.resolve(configPath) : defaultConfigPath(env) })
          : installService({
              runnerDir,
              configPath: configPath ? path.resolve(configPath) : defaultConfigPath(env),
              env,
              auto: false,
            });
        return sendJson(res, resSvc.ok ? 200 : 500, { ...resSvc, ok: Boolean(resSvc.ok) });
      }

      if (method === 'POST' && pathname === '/api/sync-github-vars') {
        const config = loadConfig({ configPath, env });
        const repo = getRepo();
        const { models } = await allModels(config);
        const picked = pickModel({ config, role: 'reviewer', models });
        const modelToSync = picked.model || config.models.default || config.models.reviewer;
        if (!modelToSync) {
          return sendJson(res, 400, { ok: false, error: 'Pick an Ollama model first before syncing to GitHub Variables.' });
        }
        const updated = syncVarsImpl
          ? await syncVarsImpl({ repo, model: modelToSync, reviewMode: config.reviewMode })
          : syncRepoVariables({ repo, model: modelToSync, reviewMode: config.reviewMode, cwd: repoDir });
        return sendJson(res, 200, { ok: true, repo, updated });
      }

      if (method === 'POST' && pathname === '/api/review/run') {
        if (activeJob && !activeJob.done) {
          return sendJson(res, 409, { ok: false, error: 'A review run is already in progress.' });
        }
        const body = await readJsonBody(req);
        const pr = body.pr ? Number(body.pr) : 0;
        const localOnly = !pr || Boolean(body.localOnly);
        const dryRun = body.postToGithub === true ? false : true;
        if (!dryRun && localOnly) {
          return sendJson(res, 400, { ok: false, error: 'Cannot post to GitHub in local diff mode; select a PR first.' });
        }
        const config = loadConfig({ configPath, env });
        const ac = new AbortController();
        const job = {
          id: `rev_${Date.now()}`,
          pr: localOnly ? null : pr,
          localOnly,
          dryRun,
          done: false,
          aborted: false,
          error: '',
          events: [],
          result: null,
          ac,
          listeners: new Set(),
        };
        activeJob = job;

        const emit = (evt) => {
          const entry = { ts: new Date().toISOString(), ...evt };
          job.events.push(entry);
          for (const listener of job.listeners) listener(entry);
        };

        (async () => {
          try {
            let runner = runPrImpl;
            if (!runner) {
              const mod = await import('./review-engine.mjs');
              runner = mod.runPr;
            }
            const repo = getRepo();
            emit({ phase: 'start', message: localOnly ? 'Starting local diff review...' : `Starting review for PR #${pr}...` });
            const result = await runner({
              repo,
              pr: localOnly ? undefined : pr,
              cwd: repoDir,
              config,
              dryRun,
              localOnly,
              env,
              fetchImpl,
              signal: ac.signal,
              onProgress: (p) => emit(p),
            });
            job.result = result;
            job.done = true;
            emit({ phase: 'done', message: 'Review complete.', result });
          } catch (err) {
            job.error = err?.message || String(err);
            job.done = true;
            emit({ phase: 'error', message: job.error });
          } finally {
            for (const listener of job.listeners) listener(null);
            job.listeners.clear();
          }
        })();

        return sendJson(res, 202, { ok: true, jobId: job.id });
      }

      if (method === 'POST' && pathname === '/api/review/stop') {
        if (activeJob && !activeJob.done) {
          activeJob.aborted = true;
          activeJob.ac.abort(new Error('Stopped by user'));
        }
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'GET' && pathname === '/api/review/stream') {
        if (!activeJob) {
          return sendJson(res, 404, { ok: false, error: 'No review job found.' });
        }
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'content-security-policy': CSP,
        });
        const writeEvt = (entry) => {
          if (!entry) {
            res.end();
            return;
          }
          res.write(`data: ${JSON.stringify(entry)}\n\n`);
        };
        for (const e of activeJob.events) writeEvt(e);
        if (activeJob.done) {
          res.end();
          return;
        }
        activeJob.listeners.add(writeEvt);
        req.on('close', () => {
          activeJob?.listeners.delete(writeEvt);
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/review/status') {
        if (!activeJob) return sendJson(res, 200, { ok: true, active: false });
        return sendJson(res, 200, {
          ok: true,
          active: true,
          id: activeJob.id,
          done: activeJob.done,
          error: activeJob.error,
          events: activeJob.events,
          result: activeJob.result,
        });
      }

      return sendJson(res, 404, { ok: false, error: 'Unknown API route' });
    } catch (err) {
      const status = Number(err?.status) || 500;
      if (!res.headersSent) {
        sendJson(res, status, { ok: false, error: err?.message || String(err) });
      } else {
        res.end();
      }
    }
  });

  const abortActive = () => {
    if (activeJob && !activeJob.done) {
      activeJob.ac.abort(new Error('Server closing'));
    }
  };
  server.on('close', abortActive);
  return { server, abortActive };
}

export function openAppWindow(url) {
  const trySpawn = (cmd, args, { hideWindow = false } = {}) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: hideWindow });
      child.on('error', () => {});
      child.unref();
      return true;
    } catch {
      return false;
    }
  };
  const appFlags = [`--app=${url}`, '--new-window', '--window-size=1140,760'];
  if (process.platform === 'win32') {
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const localAppData = process.env.LOCALAPPDATA || '';
    const browserPaths = [
      path.join(pf86, 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(pf, 'Microsoft\\Edge\\Application\\msedge.exe'),
      ...(localAppData ? [path.join(localAppData, 'Microsoft\\Edge\\Application\\msedge.exe')] : []),
      path.join(pf, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(pf86, 'Google\\Chrome\\Application\\chrome.exe'),
      ...(localAppData ? [path.join(localAppData, 'Google\\Chrome\\Application\\chrome.exe')] : []),
    ];
    // Never set windowsHide: true on GUI browsers — Windows passes SW_HIDE on cold start and hides the first window.
    for (const p of browserPaths) {
      if (fs.existsSync(p) && trySpawn(p, appFlags, { hideWindow: false })) return true;
    }
    return trySpawn('cmd.exe', ['/d', '/c', 'start', '', url], { hideWindow: true });
  }
  if (process.platform === 'darwin') {
    const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const edge = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
    if (fs.existsSync(edge) && trySpawn(edge, appFlags)) return true;
    if (fs.existsSync(chrome) && trySpawn(chrome, appFlags)) return true;
    return trySpawn('open', [url]);
  }
  for (const bin of ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser']) {
    if (trySpawn(bin, appFlags)) return true;
  }
  return trySpawn('xdg-open', [url]);
}

async function probeExistingApp(port, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data && data.ok === true && typeof data.configPath === 'string');
  } catch {
    return false;
  }
}

async function waitForLoopbackReady(port, fetchImpl = fetch) {
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetchImpl(`http://127.0.0.1:${port}/`, { method: 'HEAD', signal: AbortSignal.timeout(800) });
      if (res.ok) return true;
    } catch { /* retry briefly */ }
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}

function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const onErr = (err) => {
      server.removeListener('listening', onListen);
      reject(err);
    };
    const onListen = () => {
      server.removeListener('error', onErr);
      resolve();
    };
    server.once('error', onErr);
    server.once('listening', onListen);
    server.listen(port, '127.0.0.1');
  });
}

export async function startApp({
  port,
  openBrowser = true,
  configPath,
  repoDir = process.cwd(),
  env = process.env,
  fetchImpl = fetch,
  probeFetchImpl = fetch,
  openWindowImpl = openAppWindow,
} = {}) {
  const cfg = loadConfig({ configPath, env });
  const explicitPort = port !== undefined;
  const targetPort = explicitPort ? Number(port) : (cfg.port || DEFAULT_PORT);
  const { server } = createAppServer({ configPath, repoDir, env, fetchImpl });

  try {
    await listenOnPort(server, targetPort);
  } catch (err) {
    if (err?.code !== 'EADDRINUSE' || targetPort === 0) throw err;
    // If ComedyAgent is already running on this port, open a window to the existing instance cleanly.
    if (await probeExistingApp(targetPort, probeFetchImpl)) {
      const url = `http://127.0.0.1:${targetPort}`;
      console.log(`ComedyAgent Model Switcher is already running at ${url}`);
      if (openBrowser) openWindowImpl(url);
      return { server: null, url, port: targetPort, reused: true };
    }
    // Otherwise another process owns the default port: fall back to a nearby free port (unless caller pinned --port).
    if (explicitPort) throw err;
    let bound = false;
    for (let offset = 1; offset <= 10; offset++) {
      try {
        await listenOnPort(server, targetPort + offset);
        bound = true;
        break;
      } catch (e) {
        if (e?.code !== 'EADDRINUSE') throw e;
      }
    }
    if (!bound) await listenOnPort(server, 0);
  }

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : targetPort;
  const url = `http://127.0.0.1:${actualPort}`;
  await waitForLoopbackReady(actualPort, probeFetchImpl);
  console.log(`ComedyAgent Model Switcher running at ${url}`);
  console.log(`Config: ${configPath ? path.resolve(configPath) : defaultConfigPath(env)}`);
  if (openBrowser) openWindowImpl(url);

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  server.once('close', () => {
    process.removeListener('SIGINT', shutdown);
    process.removeListener('SIGTERM', shutdown);
  });
  return { server, url, port: actualPort, reused: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const noOpen = args.includes('--no-open');
  const portIdx = args.indexOf('--port');
  const port = portIdx >= 0 ? Number(args[portIdx + 1]) : undefined;
  startApp({ port, openBrowser: !noOpen }).catch((err) => {
    console.error(`Failed to start ComedyAgent app: ${err.message || err}`);
    process.exit(1);
  });
}
