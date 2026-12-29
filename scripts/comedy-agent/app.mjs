// Comedy Agent Model Switcher & Control App: an HTTP server only this PC can reach (127.0.0.1), with zero external
// dependencies. It answers its own page and nothing else: no other address, no other website open in your browser.
// Opens as a native-feeling dark desktop window (Edge/Chrome --app mode on Windows/macOS/Linux) with zero downloads.
// Lets you scroll the models on this PC (Strata's as strata/<model>) and those of cloud providers with a saved API key
// (as cloud/<provider>/<model>), click to switch Reviewer/Verifier/Fixer models, give a model a username (what GitHub shows instead of its full name; never two models with one name), run live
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
  resetConfig,
  crashLog,
  defaultConfigPath,
  normalizeOllamaUrl,
  isStrataModel,
  isCloudModel,
  cloudParts,
  STRATA_PREFIX,
  VALID_REVIEW_MODES,
  VALID_THINKING_MODES,
  VALID_REVIEW_TOOLS,
} from './config.mjs';
import { checkHealth, listModels, listStrataModels, pickModel, matchInstalledModel } from './ollama.mjs';
import { addProviderKey, allCloudModels, cloudModelByName, cloudModelInfo, providerChoices, removeProviderKey } from './cloud.mjs';
import { keyProtection, keysPath, listConnections } from './keys.mjs';
import {
  prepareStrataStart,
  strataTaskExists,
  neededStrataModel,
  strataMayBeUsed,
  listStrataProfiles,
  getStrataBackgroundStatusAsync,
  installStrataBackgroundService,
  removeStrataBackgroundService,
  wakeStrata,
  stopStrata,
} from './strata.mjs';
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
  resultMessage,
} from './create-github-app.mjs';
import { getServiceStatus, installService } from './install-service.mjs';
import { uiLanguage, languageChoices, translatorFile, translator } from './language.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(HERE, 'ui');
const CENTER_JS = path.join(HERE, '..', '..', 'public', 'center.js'); // Comedy Harness's own: text and icons in the middle of their boxes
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

// Another website open in your browser can send simple requests here without an Origin (a link, a picture, a form that only
// reads). The browser says where such a request comes from: only this app's own page counts ("none": typed, or the app's
// window opening). A program without the header isn't a website. GitHub's own way back (/github-app/callback) has a
// one-time code instead.
const fromAnotherSite = (req) => ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'] || '').toLowerCase());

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
  if (!repo) return { ok: false, prs: [], error: 'No GitHub repository found' };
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
  if (!repo) throw new Error('No GitHub repository found');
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

function clearRepoVariables({ repo, cwd }) {
  if (!repo) throw new Error('No GitHub repository found');
  const removed = [];
  for (const name of ['COMEDY_AGENT_MODEL', 'COMEDY_AGENT_REVIEW_MODE']) {
    try {
      execFileSync('gh', ['variable', 'delete', name, '--repo', repo], {
        cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      });
      removed.push(name);
    } catch { /* variable may not exist */ }
  }
  return removed;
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
  clearVarsImpl = null,
  checkAppSecretsImpl = null,
  getServiceStatusImpl = null,
  installServiceImpl = null,
  prepareStrataImpl = null, // (checks: a stand-in for setting up Strata's start, strata.mjs)
  strataTaskImpl = null,
  listStrataProfilesImpl = null,
  getStrataBgImpl = null,
  installStrataBgImpl = null,
  removeStrataBgImpl = null,
  wakeStrataImpl = null,
  stopStrataImpl = null,
  ghExec = undefined,
  apiBase = 'https://api.github.com',
  githubBase = 'https://github.com',
} = {}) {
  let boundPort = 0;
  let activeJob = null;
  let strataProfilesCache = null;
  const manifestStore = createManifestFlowStore();

  // This folder's repository, as GitHub answers it: asked once, because that takes a second or more, and the page waits for it.
  let repoName = ''; const getRepo = () => (repoName ||= detectRepo(repoDir));
  const fullEnv = () => ({ ...process.env, ...env });
  const getStrataProfilesCached = async (force = false) => {
    if (!force && strataProfilesCache && Date.now() - strataProfilesCache.at < 60000) {
      return strataProfilesCache.data;
    }
    const data = listStrataProfilesImpl
      ? await listStrataProfilesImpl()
      : await listStrataProfiles({ env: fullEnv() });
    strataProfilesCache = { at: Date.now(), data };
    return data;
  };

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
      if ((pathname.startsWith('/api/') || pathname === '/github-app/start') && fromAnotherSite(req)) {
        return sendJson(res, 403, { ok: false, error: 'Requests from another website are blocked' });
      }

      // Require custom header on state-changing API requests (CSRF defense)
      if (pathname.startsWith('/api/') && method !== 'GET' && method !== 'HEAD') {
        if (req.headers['x-comedy-agent'] !== '1') {
          return sendJson(res, 403, { ok: false, error: 'Missing X-Comedy-Agent header' });
        }
      }

      // ---- 1-Click GitHub App Manifest flow routes (the two pages in the app's language, as the app has it now)
      const pageLang = () => uiLanguage(loadConfig({ configPath, env }), { env: fullEnv() }).code;
      if (method === 'GET' && pathname === '/github-app/start') {
        const repo = getRepo();
        const appName = sanitizeAppName(url.searchParams.get('name') || DEFAULT_APP_NAME);
        const org = String(url.searchParams.get('org') || '').trim();
        const state = manifestStore.issue({ repo, appName, org });
        const redirectUrl = `http://127.0.0.1:${boundPort}/github-app/callback`;
        const manifest = buildManifest({ name: appName, repo, redirectUrl });
        const targetUrl = manifestTargetUrl({ org, state, githubBase });
        const nonce = crypto.randomBytes(16).toString('base64');
        const html = renderManifestFormHtml({ manifest, targetUrl, repo, nonce, lang: pageLang() });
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
          const t = translator(pageLang());
          return res.end(renderResultHtml({
            ok: false,
            title: t('This setup isn’t open anymore'),
            message: t('GitHub came back for a setup this PC isn’t waiting for. Start it again on the GitHub Setup tab.'),
            lang: pageLang(),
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
          const t = translator(pageLang());
          return res.end(renderResultHtml({
            ok: true,
            title: t('{0} is registered', result.appName),
            message: resultMessage(t, result),
            result,
            lang: pageLang(),
          }));
        } catch (err) {
          res.writeHead(500, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          return res.end(renderResultHtml({
            ok: false,
            title: translator(pageLang())('Couldn’t finish making the GitHub App'),
            message: err?.message || String(err),
            lang: pageLang(),
          }));
        }
      }

      // ---- Static UI files
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        }
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        // Comedy Harness's translator and its dictionaries (language.mjs), else the app's own files.
        const shared = rel === 'center.js' ? CENTER_JS : translatorFile(rel);
        const resolved = shared || path.resolve(UI_DIR, rel);
        if (!shared && !resolved.startsWith(UI_DIR + path.sep) && resolved !== UI_DIR) {
          res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Forbidden');
        }
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Not found');
        }
        const ext = path.extname(resolved).toLowerCase();
        // The page says which language it is in: what the servers answer (/api/state) can take seconds, and it was English until then.
        const body = rel === 'index.html' ? fs.readFileSync(resolved, 'utf8').replace('<html lang="en"', `<html lang="${pageLang()}"`) : fs.readFileSync(resolved);
        res.writeHead(200, {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-store',
          'content-security-policy': CSP,
          'x-content-type-options': 'nosniff',
        });
        return res.end(method === 'HEAD' ? undefined : body);
      }

      // ---- API routes
      // Ollama's models, then Strata's (strata/<model>) when a Strata server answers at its address, then those of the
      // providers with a saved API key (cloud/<provider>/<model>).
      const keyOpts = { env, configPath, fetchImpl };
      const allModels = async (config, ollamaUrl = config.ollamaUrl, { refresh = false } = {}) => {
        const [health, strata, cloud] = await Promise.all([checkHealth(ollamaUrl, { fetchImpl }), listStrataModels(config.strataUrl, { fetchImpl }), allCloudModels({ ...keyOpts, refresh })]);
        const own = health.ok ? await listModels(ollamaUrl, { fetchImpl }).catch(() => []) : [];
        return { health, strata: { ok: strata.length > 0, url: config.strataUrl, count: strata.length }, cloud: cloud.providers, models: [...own, ...strata, ...cloud.models] };
      };
      // "It's me": answered at once, for a second start that wants to know who has the port (probeExistingApp).
      if (method === 'GET' && pathname === '/api/hello') return sendJson(res, 200, { ok: true, app: 'Comedy Agent' });
      if (method === 'GET' && pathname === '/api/state') {
        const config = loadConfig({ configPath, env });
        const { health, strata, cloud, models } = await allModels(config, undefined, { refresh: url.searchParams.get('refresh') === '1' });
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
          cloud,
          models,
          resolved,
          repo: getRepo(),
          platform: process.platform,
          jobRunning: Boolean(activeJob && !activeJob.done),
          language: uiLanguage(config, { env: fullEnv() }),
          languages: languageChoices(),
        });
      }

      if (method === 'GET' && pathname === '/api/models') {
        const config = loadConfig({ configPath, env });
        let targetUrl = config.ollamaUrl;
        if (url.searchParams.get('ollamaUrl')) {
          try { targetUrl = normalizeOllamaUrl(url.searchParams.get('ollamaUrl')); }
          catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        }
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
        // Non-empty model selection must exist on this PC (or match a saved Strata profile while Strata is stopped)
        if (model) {
          const { health, models: installed } = await allModels(config);
          let matched = matchInstalledModel(model, installed);
          let offlineProfile = null;
          if (!matched && isStrataModel(model) && config.strataUrl) {
            const profInfo = await getStrataProfilesCached(false);
            const targetName = model.slice(STRATA_PREFIX.length);
            const portOfUrl = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };
            const wantPort = portOfUrl(config.strataUrl);
            const matches = (profInfo?.profiles || []).filter((p) => p.model === targetName || `${STRATA_PREFIX}${p.model}` === model);
            offlineProfile = matches.find((p) => wantPort && portOfUrl(p.url) === wantPort) || matches[0] || null;
            if (offlineProfile) {
              matched = { name: `${STRATA_PREFIX}${offlineProfile.model}`, server: 'strata', offline: true };
            }
          }
          if (!matched && isCloudModel(model)) {
            matched = cloudModelByName(model, keyOpts);
            if (!matched) return sendJson(res, 400, { ok: false, error: `Save an API key for ${cloudParts(model)?.provider || 'its provider'} first (Settings → API Keys).` });
          }
          if (!matched) {
            if (!health.ok && !installed.length) {
              return sendJson(res, 503, { ok: false, error: `The model server doesn’t answer at ${config.ollamaUrl}: ${health.error}` });
            }
            return sendJson(res, 400, {
              ok: false,
              error: `The model “${model}” isn’t on this PC. What is here: ${installed.filter((m) => m.server !== 'cloud').map((m) => m.name).join(', ') || '-'}`,
            });
          }
          const initialPatch = { models: { [role]: matched.name }, ...(matched.server === 'cloud' ? { cloudModels: { [matched.name]: cloudModelInfo(matched) } } : {}) };
          if (offlineProfile?.id && !config.strataProfile) initialPatch.strataProfile = offlineProfile.id;
          let saved = saveConfig(initialPatch, { configPath, env });
          // A Strata model: set up how a review starts Strata when it isn't running (the profile, and on Windows the
          // Scheduled Task the runner service uses to start it as you).
          let strataStart;
          if (matched.server === 'strata' && saved.config.strataAutoStart !== false) {
            strataStart = await (prepareStrataImpl ? prepareStrataImpl(saved.config) : prepareStrataStart(saved.config, { env: fullEnv() }));
            if (strataStart?.profile && strataStart.profile !== saved.config.strataProfile) saved = saveConfig({ strataProfile: strataStart.profile }, { configPath, env });
          }
          let strataWoke;
          if (matched.offline && body.wake === true && saved.config.strataAutoStart !== false) {
            strataWoke = wakeStrataImpl
              ? await wakeStrataImpl(saved.config)
              : await wakeStrata(saved.config, { env: fullEnv(), fetchImpl });
          }
          return sendJson(res, 200, {
            ok: true,
            role,
            model: matched.name,
            config: saved.config,
            configPath: saved.path,
            ...(strataStart ? { strataStart } : {}),
            ...(strataWoke ? { strataWoke } : {}),
          });
        }
        const saved = saveConfig({ models: { [role]: '' } }, { configPath, env });
        return sendJson(res, 200, { ok: true, role, model: '', config: saved.config, configPath: saved.path });
      }

      if (method === 'POST' && pathname === '/api/config') {
        const body = await readJsonBody(req);
        const patch = {};
        if (body.ollamaUrl !== undefined) {
          try { patch.ollamaUrl = normalizeOllamaUrl(body.ollamaUrl); }
          catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        }
        if (body.strataUrl !== undefined) {
          try { patch.strataUrl = String(body.strataUrl).trim() ? normalizeOllamaUrl(body.strataUrl) : ''; }
          catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        }
        if (body.strataAutoStart !== undefined) patch.strataAutoStart = Boolean(body.strataAutoStart);
        if (body.strataStartOnBoot !== undefined) patch.strataStartOnBoot = Boolean(body.strataStartOnBoot);
        if (body.strataProfile !== undefined) {
          const p = String(body.strataProfile ?? '').trim();
          if (p && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(p)) {
            return sendJson(res, 400, { ok: false, error: `Invalid Strata profile name "${p}"` });
          }
          patch.strataProfile = p;
        }
        if (body.strataWaitMs !== undefined) {
          const w = Number(body.strataWaitMs);
          if (!Number.isFinite(w) || w < 10000 || w > 3600000) {
            return sendJson(res, 400, { ok: false, error: 'strataWaitMs must be between 10000 and 3600000 ms (10s - 60m)' });
          }
          patch.strataWaitMs = Math.round(w);
        }
        if (body.reviewMode !== undefined) {
          if (!VALID_REVIEW_MODES.includes(body.reviewMode)) {
            return sendJson(res, 400, { ok: false, error: `Invalid reviewMode "${body.reviewMode}"` });
          }
          patch.reviewMode = body.reviewMode;
        }
        if (body.reviewTools !== undefined) {
          if (!VALID_REVIEW_TOOLS.includes(body.reviewTools)) {
            return sendJson(res, 400, { ok: false, error: `Invalid reviewTools "${body.reviewTools}"` });
          }
          patch.reviewTools = body.reviewTools;
        }
        if (body.thinking !== undefined) {
          if (!VALID_THINKING_MODES.includes(body.thinking)) {
            return sendJson(res, 400, { ok: false, error: `Invalid thinking mode "${body.thinking}"` });
          }
          patch.thinking = body.thinking;
        }
        if (body.autoFix !== undefined) patch.autoFix = Boolean(body.autoFix);
        if (body.numCtx !== undefined) patch.numCtx = Number(body.numCtx) || 0;
        if (body.temperature !== undefined) {
          const t = Number(body.temperature);
          if (!Number.isFinite(t) || t < 0 || t > 2) {
            return sendJson(res, 400, { ok: false, error: 'temperature must be between 0 and 2' });
          }
          patch.temperature = t;
        }
        if (body.timeoutMs !== undefined) {
          const ms = Number(body.timeoutMs);
          if (!Number.isFinite(ms) || ms < 5000 || ms > 3600000) {
            return sendJson(res, 400, { ok: false, error: 'timeoutMs must be between 5000 and 3600000 ms' });
          }
          patch.timeoutMs = Math.round(ms);
        }
        if (body.botName !== undefined) patch.botName = String(body.botName);
        if (body.botEmail !== undefined) patch.botEmail = String(body.botEmail);
        if (body.mentionHandle !== undefined) patch.mentionHandle = String(body.mentionHandle);
        if (body.port !== undefined) {
          const portNum = Number(body.port);
          if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
            return sendJson(res, 400, { ok: false, error: 'port must be an integer between 1024 and 65535' });
          }
          patch.port = portNum;
        }
        if (body.runnerDir !== undefined) patch.runnerDir = String(body.runnerDir ?? '').trim();
        if (body.language !== undefined) patch.language = String(body.language ?? '').trim();
        if (body.models && typeof body.models === 'object') patch.models = body.models;
        if (body.usernames && typeof body.usernames === 'object') patch.usernames = body.usernames;
        let saved;
        try { saved = saveConfig(patch, { configPath, env }); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        let strataBackground;
        if (body.syncStrataBackground === true && saved.config.strataUrl) {
          if (saved.config.strataStartOnBoot || saved.config.strataAutoStart) {
            strataBackground = installStrataBgImpl
              ? await installStrataBgImpl(saved.config, { startNow: false })
              : await installStrataBackgroundService(saved.config, { env: fullEnv(), fetchImpl, startNow: false });
            if (strataBackground?.ok && strataBackground.profile && strataBackground.profile !== saved.config.strataProfile) {
              saved = saveConfig({ strataProfile: strataBackground.profile }, { configPath, env });
            }
          } else {
            strataBackground = removeStrataBgImpl
              ? await removeStrataBgImpl()
              : removeStrataBackgroundService({ env: fullEnv() });
          }
        }
        return sendJson(res, 200, {
          ok: true,
          config: saved.config,
          configPath: saved.path,
          ...(strataBackground ? { strataBackground } : {}),
        });
      }

      if (method === 'POST' && pathname === '/api/config/reset') {
        const body = await readJsonBody(req);
        const resCfg = resetConfig({
          configPath,
          env,
          keepIdentity: Boolean(body.keepIdentity),
          keepUsernames: Boolean(body.keepUsernames),
        });
        return sendJson(res, 200, { ok: true, config: resCfg.config, configPath: resCfg.path });
      }

      // Strata background status, profile discovery, test, wake, stop, and OS auto-start registration.
      if (method === 'GET' && pathname === '/api/strata/status') {
        const config = loadConfig({ configPath, env });
        const force = url.searchParams.get('refresh') === '1';
        const [liveModels, profInfo] = await Promise.all([
          listStrataModels(config.strataUrl, { fetchImpl }),
          getStrataProfilesCached(force),
        ]);
        const background = getStrataBgImpl
          ? await getStrataBgImpl(config)
          : await getStrataBackgroundStatusAsync(config, { env: fullEnv() });
        return sendJson(res, 200, {
          ok: true,
          url: config.strataUrl,
          running: liveModels.length > 0,
          liveModels,
          cliFound: Boolean(profInfo?.cliFound),
          profiles: profInfo?.profiles || [],
          profileError: profInfo?.error || '',
          background,
          config: {
            strataAutoStart: config.strataAutoStart,
            strataStartOnBoot: config.strataStartOnBoot,
            strataProfile: config.strataProfile,
            strataWaitMs: config.strataWaitMs,
          },
        });
      }

      if (method === 'POST' && pathname === '/api/strata/test') {
        const body = await readJsonBody(req);
        const config = loadConfig({ configPath, env });
        let target = config.strataUrl;
        if (body.strataUrl !== undefined) {
          try { target = String(body.strataUrl).trim() ? normalizeOllamaUrl(body.strataUrl) : ''; }
          catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        }
        if (!target) return sendJson(res, 400, { ok: false, error: 'Type Strata’s address first.' });
        const models = await listStrataModels(target, { fetchImpl });
        return sendJson(res, 200, {
          ok: true,
          running: models.length > 0,
          url: target,
          count: models.length,
          models,
        });
      }

      if (method === 'POST' && pathname === '/api/strata/wake') {
        const body = await readJsonBody(req);
        let config = loadConfig({ configPath, env });
        if (typeof body.profile === 'string' && body.profile.trim()) {
          const p = body.profile.trim();
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(p)) {
            return sendJson(res, 400, { ok: false, error: `Invalid Strata profile name "${p}"` });
          }
          config = saveConfig({ strataProfile: p }, { configPath, env }).config;
        }
        const woke = wakeStrataImpl
          ? await wakeStrataImpl(config)
          : await wakeStrata(config, { env: fullEnv(), fetchImpl });
        return sendJson(res, woke.ok ? 200 : 500, { ...woke, ok: Boolean(woke.ok), config });
      }

      if (method === 'POST' && pathname === '/api/strata/stop') {
        const body = await readJsonBody(req);
        const config = loadConfig({ configPath, env });
        let eff = config;
        if (typeof body.profile === 'string' && body.profile.trim()) {
          const p = body.profile.trim();
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(p)) {
            return sendJson(res, 400, { ok: false, error: `Invalid Strata profile name "${p}"` });
          }
          eff = { ...config, strataProfile: p };
        }
        const stopped = stopStrataImpl
          ? await stopStrataImpl(eff)
          : await stopStrata(eff, { env: fullEnv() });
        return sendJson(res, stopped.ok ? 200 : 500, { ...stopped, ok: Boolean(stopped.ok) });
      }

      if (method === 'POST' && pathname === '/api/strata/background') {
        const body = await readJsonBody(req);
        const action = String(body.action || 'install').toLowerCase();
        strataProfilesCache = null;
        if (action === 'remove') {
          const removed = removeStrataBgImpl
            ? await removeStrataBgImpl()
            : removeStrataBackgroundService({ env: fullEnv() });
          const saved = body.updateConfig === false
            ? { config: loadConfig({ configPath, env }), path: configPath ? path.resolve(configPath) : defaultConfigPath(env) }
            : saveConfig({ strataStartOnBoot: false }, { configPath, env });
          const background = getStrataBgImpl
            ? await getStrataBgImpl(saved.config)
            : await getStrataBackgroundStatusAsync(saved.config, { env: fullEnv() });
          return sendJson(res, 200, { ...removed, ok: Boolean(removed.ok), background, config: saved.config });
        }
        const patch = {};
        if (body.profile !== undefined) {
          const p = String(body.profile ?? '').trim();
          if (p && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(p)) {
            return sendJson(res, 400, { ok: false, error: `Invalid Strata profile name "${p}"` });
          }
          patch.strataProfile = p;
        }
        if (body.startOnBoot !== undefined) patch.strataStartOnBoot = Boolean(body.startOnBoot);
        if (body.autoStart !== undefined) patch.strataAutoStart = Boolean(body.autoStart);
        let saved = Object.keys(patch).length
          ? saveConfig(patch, { configPath, env })
          : { config: loadConfig({ configPath, env }), path: configPath ? path.resolve(configPath) : defaultConfigPath(env) };
        const resBg = installStrataBgImpl
          ? await installStrataBgImpl(saved.config, { startNow: Boolean(body.startNow) })
          : await installStrataBackgroundService(saved.config, { env: fullEnv(), fetchImpl, startNow: Boolean(body.startNow) });
        if (resBg?.ok && resBg.profile && resBg.profile !== saved.config.strataProfile) {
          saved = saveConfig({ strataProfile: resBg.profile }, { configPath, env });
        }
        const background = getStrataBgImpl
          ? await getStrataBgImpl(saved.config)
          : await getStrataBackgroundStatusAsync(saved.config, { env: fullEnv() });
        return sendJson(res, resBg.ok ? 200 : 500, { ...resBg, ok: Boolean(resBg.ok), background, config: saved.config });
      }

      // API keys of cloud providers (keys.mjs). A key comes in here and never goes out: the page gets its last four
      // characters.
      if (method === 'GET' && pathname === '/api/keys') {
        return sendJson(res, 200, { ok: true, providers: await providerChoices(), saved: listConnections(keysPath(keyOpts)), protection: keyProtection() });
      }
      if (method === 'POST' && pathname === '/api/keys') {
        const body = await readJsonBody(req);
        const added = await addProviderKey({ provider: String(body.provider || ''), key: String(body.key || ''), baseUrl: String(body.baseUrl || '') }, keyOpts);
        return sendJson(res, added.ok ? 200 : 400, added);
      }
      if (method === 'POST' && pathname === '/api/keys/remove') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, { ok: true, ...removeProviderKey(String(body.provider || ''), keyOpts) });
      }

      // A model's username: what GitHub shows instead of its full name. '' takes it away. Two models never share one.
      if (method === 'POST' && pathname === '/api/username') {
        const body = await readJsonBody(req);
        const model = String(body.model ?? '').trim();
        if (!model) return sendJson(res, 400, { ok: false, error: 'Which model? (model is missing)' });
        let saved;
        try { saved = saveConfig({ usernames: { [model]: String(body.username ?? '') } }, { configPath, env }); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        const u = Object.hasOwn(saved.config.usernames, model) ? saved.config.usernames[model] : '';
        return sendJson(res, 200, { ok: true, model, username: u, config: saved.config, configPath: saved.path });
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
        const body = await readJsonBody(req);
        const config = loadConfig({ configPath, env });
        const repo = getRepo();
        if (body.clear === true) {
          const removed = clearVarsImpl
            ? await clearVarsImpl({ repo })
            : clearRepoVariables({ repo, cwd: repoDir });
          return sendJson(res, 200, { ok: true, repo, cleared: true, removed });
        }
        const { models } = await allModels(config);
        const picked = pickModel({ config, role: 'reviewer', models });
        const modelToSync = picked.model || config.models.default || config.models.reviewer;
        if (!modelToSync) {
          return sendJson(res, 400, { ok: false, error: 'Pick a model first.' });
        }
        const updated = syncVarsImpl
          ? await syncVarsImpl({ repo, model: modelToSync, reviewMode: config.reviewMode })
          : syncRepoVariables({ repo, model: modelToSync, reviewMode: config.reviewMode, cwd: repoDir });
        return sendJson(res, 200, { ok: true, repo, updated });
      }

      if (method === 'POST' && pathname === '/api/review/run') {
        if (activeJob && !activeJob.done) {
          return sendJson(res, 409, { ok: false, error: 'A review is running already.' });
        }
        const body = await readJsonBody(req);
        const rawPr = body.pr;
        let pr = 0;
        if (rawPr !== undefined && rawPr !== null && rawPr !== '' && rawPr !== 0) {
          pr = Number(rawPr);
          if (!Number.isInteger(pr) || pr <= 0) {
            return sendJson(res, 400, { ok: false, error: 'Invalid pull request number' });
          }
        }
        const localOnly = !pr || Boolean(body.localOnly);
        const dryRun = body.postToGithub === true ? false : true;
        if (!dryRun && localOnly) {
          return sendJson(res, 400, { ok: false, error: 'Changes in a folder have no pull request to post to: pick a pull request first.' });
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
          for (const listener of [...job.listeners]) {
            try { listener(entry); } catch { job.listeners.delete(listener); }
          }
        };

        (async () => {
          try {
            let runner = runPrImpl;
            if (!runner) {
              const mod = await import('./review-engine.mjs');
              runner = mod.runPr;
            }
            const repo = getRepo();
            emit({ phase: 'start', message: localOnly ? 'Reviewing the changes in this folder…' : `Starting review for PR #${pr}...` });
            const result = await runner({
              repo,
              pr: localOnly ? undefined : pr,
              cwd: repoDir,
              config,
              dryRun,
              localOnly,
              env: configPath ? { ...env, COMEDY_AGENT_CONFIG: path.resolve(configPath) } : env, // (where the API keys are too)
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
            for (const listener of [...job.listeners]) {
              try { listener(null); } catch { /* ignore */ }
            }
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
          if (res.writableEnded || res.destroyed) {
            activeJob?.listeners.delete(writeEvt);
            return;
          }
          try {
            if (!entry) {
              res.end();
              return;
            }
            res.write(`data: ${JSON.stringify(entry)}\n\n`);
          } catch {
            activeJob?.listeners.delete(writeEvt);
          }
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
  if (!/^https?:\/\//i.test(String(url || ''))) return false;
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
    return trySpawn('cmd.exe', ['/d', '/c', 'start', '', String(url).replace(/&/g, '^&')], { hideWindow: true });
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

// Is the program that has this port Comedy Agent itself? /api/hello answers at once. /api/state is for one that was started
// before an update and doesn't know /api/hello yet: it looks up every model server first, which can take longer than the
// 1.5 seconds it used to get, and then a second app opened beside the first (or the start ended with an error).
async function probeExistingApp(port, fetchImpl = fetch) {
  const ask = async (at, isIt) => {
    const res = await fetchImpl(`http://127.0.0.1:${port}${at}`, { signal: AbortSignal.timeout(5000) });
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (data?.ok !== true || !isIt(data)) throw new Error('another program');
  };
  return Promise.any([ask('/api/hello', (d) => /^Comedy ?Agent$/.test(d.app)), ask('/api/state', (d) => typeof d.configPath === 'string')]).then(() => true, () => false);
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

// Taken by another program, or in a block of ports Windows keeps for itself (Hyper-V, WSL and Docker take those).
const notFree = (e) => e?.code === 'EADDRINUSE' || e?.code === 'EACCES';

export async function startApp({
  port,
  openBrowser = true,
  autoWakeStrata = false,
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
    if (!notFree(err) || targetPort === 0) throw err;
    // If Comedy Agent is already running on this port, open a window to the existing instance cleanly.
    if (await probeExistingApp(targetPort, probeFetchImpl)) {
      const url = `http://127.0.0.1:${targetPort}`;
      console.log(`Comedy Agent Model Switcher is already running at ${url}`);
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
        if (!notFree(e)) throw e;
      }
    }
    if (!bound) await listenOnPort(server, 0);
  }

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : targetPort;
  const url = `http://127.0.0.1:${actualPort}`;
  await waitForLoopbackReady(actualPort, probeFetchImpl);
  console.log(`Comedy Agent Model Switcher running at ${url}`);
  console.log(`Config: ${configPath ? path.resolve(configPath) : defaultConfigPath(env)}`);
  if (autoWakeStrata && cfg.strataUrl && cfg.strataAutoStart !== false && cfg.strataStartOnBoot !== false
    && strataMayBeUsed(cfg) && env.COMEDY_ENGINE_AUTO !== '0' && env.COMEDY_NO_OLLAMA_START !== '1') {
    wakeStrata(cfg, { env, fetchImpl }).catch(() => {});
  }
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
  const note = await crashLog('Comedy Agent’s window');
  startApp({ port, openBrowser: !noOpen, autoWakeStrata: true }).catch((err) => {
    note('it couldn’t start', err);
    console.error(`Failed to start Comedy Agent app: ${err.message || err}`);
    process.exit(1);
  });
}
