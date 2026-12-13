// Zero-dependency 1-click GitHub App Manifest creator for ComedyAgent[bot].
// Uses GitHub's official App Manifest flow:
//   1. Opens a local loopback page that POSTs the manifest JSON to github.com/settings/apps/new
//   2. User clicks "Create GitHub App" once in their browser
//   3. GitHub redirects back to 127.0.0.1 with a one-time ?code=...&state=...
//   4. Exchanges the code via POST /app-manifests/{code}/conversions
//   5. Saves COMEDY_AGENT_APP_ID + COMEDY_AGENT_PRIVATE_KEY to GitHub Secrets (stdin only — never written to disk),
//      saves COMEDY_AGENT_BOT_LOGIN to GitHub Variables, updates ~/.comedy-agent/config.json, and shows the Install button.
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BOT_EMAIL, saveConfig } from './config.mjs';
import { detectRepo } from './setup-runner.mjs';

export const DEFAULT_APP_NAME = 'ComedyAgent';
export const DEFAULT_APP_PERMISSIONS = Object.freeze({
  contents: 'write',
  pull_requests: 'write',
  issues: 'write',
  actions: 'read',
  metadata: 'read',
  checks: 'write',
});

const PENDING_TTL_MS = 15 * 60 * 1000;

export function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeAppName(raw, fallback = DEFAULT_APP_NAME) {
  const cleaned = String(raw || '').trim().replace(/[^A-Za-z0-9 _.-]/g, '').replace(/\s+/g, ' ').slice(0, 34).trim();
  return cleaned || fallback;
}

export function buildManifest({
  name = DEFAULT_APP_NAME,
  repo = '',
  redirectUrl,
  description = 'Local Ollama PR code reviewer, auto-fixer, and issue-to-PR bot for Comedy Harness.',
} = {}) {
  if (!redirectUrl || !/^https?:\/\//i.test(redirectUrl)) {
    throw new Error('buildManifest requires an http(s) redirectUrl.');
  }
  const cleanRepo = String(repo || '').trim();
  const repoUrl = cleanRepo && cleanRepo.includes('/')
    ? `https://github.com/${cleanRepo}`
    : 'https://github.com';
  return {
    name: sanitizeAppName(name),
    description: String(description).slice(0, 255),
    url: repoUrl,
    hook_attributes: {
      url: repoUrl,
      active: false,
    },
    redirect_url: redirectUrl,
    public: false,
    default_permissions: { ...DEFAULT_APP_PERMISSIONS },
    default_events: [],
  };
}

export function manifestTargetUrl({ org = '', state = '', githubBase = 'https://github.com' } = {}) {
  const base = String(githubBase || 'https://github.com').replace(/\/+$/, '');
  const cleanOrg = String(org || '').trim();
  const pathPart = cleanOrg
    ? `/organizations/${encodeURIComponent(cleanOrg)}/settings/apps/new`
    : '/settings/apps/new';
  const qs = state ? `?state=${encodeURIComponent(state)}` : '';
  return `${base}${pathPart}${qs}`;
}

export function renderManifestFormHtml({ manifest, targetUrl, repo = '', nonce = '' } = {}) {
  const manifestJson = JSON.stringify(manifest);
  const autoSubmit = nonce
    ? `<script nonce="${escHtml(nonce)}">window.addEventListener('DOMContentLoaded',function(){var f=document.getElementById('manifest-form');if(f)f.submit();});</script>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Create ComedyAgent GitHub App</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1f1f1f; color: #e2e2e2; font: 14px/1.55 "Segoe UI", system-ui, -apple-system, sans-serif; }
    .card { width: min(520px, 92vw); background: #262626; border: 1px solid rgba(255,255,255,.1); border-radius: 12px; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 19px; letter-spacing: -.01em; }
    p { margin: 0 0 14px; color: #a3a3a3; }
    code { font: 12.5px Consolas, ui-monospace, monospace; background: #171717; padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(255,255,255,.08); color: #e2e2e2; }
    .btn { display: inline-flex; align-items: center; justify-content: center; height: 38px; padding: 0 18px; border: 0; border-radius: 8px; background: #ed2553; color: #fff; font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: none; }
    .btn:hover { background: #f4678a; }
    .meta { margin: 14px 0 18px; padding: 12px; background: #171717; border: 1px solid rgba(255,255,255,.08); border-radius: 8px; font-size: 12.5px; color: #a3a3a3; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Register ${escHtml(manifest.name)}[bot] on GitHub</h1>
    <p>Redirecting you to GitHub with the pre-filled permissions for <code>${escHtml(repo || manifest.url)}</code>. Click <strong>Create GitHub App</strong> on the next screen and you will return here automatically.</p>
    <div class="meta">
      Permissions: Contents (write), Pull requests (write), Issues (write), Checks (write), Actions (read), Metadata (read). Webhooks disabled. Private app.
    </div>
    <form id="manifest-form" method="post" action="${escHtml(targetUrl)}">
      <input type="hidden" name="manifest" value="${escHtml(manifestJson)}">
      <button class="btn" type="submit">Continue to GitHub</button>
    </form>
  </div>
  ${autoSubmit}
</body>
</html>`;
}

export function renderResultHtml({ ok, title, message, result = null } = {}) {
  const details = result ? `
    <div class="meta">
      <div><strong>Bot identity:</strong> <code>${escHtml(result.botLogin)}</code></div>
      <div><strong>App ID:</strong> <code>${escHtml(result.appId)}</code></div>
      <div><strong>Commit email:</strong> <code>${escHtml(result.botEmail)}</code></div>
      <div><strong>Repository secrets:</strong> ${result.secretsSaved ? '<code>COMEDY_AGENT_APP_ID</code> &amp; <code>COMEDY_AGENT_PRIVATE_KEY</code> saved' : 'Not saved automatically (see warnings below)'}</div>
      ${result.botLoginVarSaved ? '<div><strong>Repository variable:</strong> <code>COMEDY_AGENT_BOT_LOGIN</code> saved</div>' : ''}
      ${result.configSaved ? `<div><strong>Local config updated:</strong> <code>${escHtml(result.configPath || '~/.comedy-agent/config.json')}</code></div>` : ''}
    </div>` : '';
  const warnings = result?.warnings?.length ? `
    <div class="warn">
      <strong>Notes:</strong>
      <ul>${result.warnings.map((w) => `<li>${escHtml(w)}</li>`).join('')}</ul>
    </div>` : '';
  const installBtn = result?.installUrl ? `
    <div class="actions">
      <a class="btn" href="${escHtml(result.installUrl)}">Step 2: Install ${escHtml(result.appName || result.slug)} on ${escHtml(result.repo || 'your repo')}</a>
    </div>
    <p class="hint">On the GitHub install screen, choose <strong>Only select repositories</strong>, pick <code>${escHtml(result.repo || 'your repository')}</code>, and click <strong>Install</strong>. After that, ComedyAgent comments, reviews, commits, and PRs run natively as <code>${escHtml(result.botLogin)}</code>.</p>` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1f1f1f; color: #e2e2e2; font: 14px/1.55 "Segoe UI", system-ui, -apple-system, sans-serif; }
    .card { width: min(560px, 92vw); background: #262626; border: 1px solid rgba(255,255,255,.1); border-radius: 12px; padding: 24px; }
    .pill { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 2px 8px; border-radius: 4px; margin-bottom: 10px; background: ${ok ? 'rgba(60,207,130,.15)' : 'rgba(255,90,106,.15)'}; color: ${ok ? '#3ccf82' : '#ff5a6a'}; border: 1px solid ${ok ? 'rgba(60,207,130,.35)' : 'rgba(255,90,106,.35)'}; }
    h1 { margin: 0 0 8px; font-size: 19px; }
    p { margin: 0 0 12px; color: #a3a3a3; }
    code { font: 12.5px Consolas, ui-monospace, monospace; background: #171717; padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(255,255,255,.08); color: #e2e2e2; }
    .meta { margin: 14px 0; padding: 12px 14px; background: #171717; border: 1px solid rgba(255,255,255,.08); border-radius: 8px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
    .warn { margin: 12px 0; padding: 10px 14px; background: rgba(255,90,106,.08); border: 1px solid rgba(255,90,106,.3); border-radius: 8px; font-size: 12.5px; color: #e2e2e2; }
    .warn ul { margin: 6px 0 0; padding-left: 18px; }
    .actions { margin: 18px 0 12px; }
    .btn { display: inline-flex; align-items: center; justify-content: center; height: 40px; padding: 0 18px; border: 0; border-radius: 8px; background: #ed2553; color: #fff; font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: none; }
    .btn:hover { background: #f4678a; }
    .hint { font-size: 12.5px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="pill">${ok ? 'App Registered' : 'Setup Failed'}</div>
    <h1>${escHtml(title)}</h1>
    <p>${escHtml(message)}</p>
    ${details}
    ${warnings}
    ${installBtn}
  </div>
</body>
</html>`;
}

export async function exchangeManifestCode({
  code,
  apiBase = 'https://api.github.com',
  fetchImpl = fetch,
} = {}) {
  const cleanCode = String(code || '').trim();
  if (!cleanCode) throw new Error('Missing GitHub manifest conversion code.');
  const base = String(apiBase || 'https://api.github.com').replace(/\/+$/, '');
  const url = `${base}/app-manifests/${encodeURIComponent(cleanCode)}/conversions`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'comedy-agent',
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`GitHub manifest conversion failed (${res.status}): ${json?.message || text.slice(0, 300)}`);
  }
  if (!json?.id || !json?.pem) {
    throw new Error('GitHub manifest conversion response is missing app id or private key.');
  }
  return json;
}

function defaultGhExec(args, { cwd = process.cwd(), input } = {}) {
  return execFileSync('gh', args, {
    cwd,
    encoding: 'utf8',
    input,
    stdio: [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    timeout: 30000,
  });
}

export async function lookupBotUser({
  slug,
  apiBase = 'https://api.github.com',
  fetchImpl = fetch,
} = {}) {
  const botLogin = `${String(slug || 'comedyagent').trim()}[bot]`;
  const base = String(apiBase || 'https://api.github.com').replace(/\/+$/, '');
  try {
    const res = await fetchImpl(`${base}/users/${encodeURIComponent(botLogin)}`, {
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'comedy-agent',
      },
    });
    if (!res.ok) return { botLogin, botId: 0, botEmail: DEFAULT_BOT_EMAIL };
    const data = await res.json();
    const botId = Number(data?.id) || 0;
    const botEmail = botId ? `${botId}+${botLogin}@users.noreply.github.com` : DEFAULT_BOT_EMAIL;
    return { botLogin, botId, botEmail };
  } catch {
    return { botLogin, botId: 0, botEmail: DEFAULT_BOT_EMAIL };
  }
}

export async function configureAppSecretsAndConfig({
  appData,
  repo = '',
  configPath,
  env = process.env,
  cwd = process.cwd(),
  apiBase = 'https://api.github.com',
  ghExec = defaultGhExec,
  fetchImpl = fetch,
  skipConfigSave = false,
} = {}) {
  if (!appData?.id || !appData?.pem) {
    throw new Error('configureAppSecretsAndConfig requires appData with id and pem.');
  }
  const appId = String(appData.id).trim();
  const slug = String(appData.slug || 'comedyagent').trim();
  const appName = String(appData.name || slug).trim();
  const cleanRepo = String(repo || '').trim();
  const warnings = [];

  const bot = await lookupBotUser({ slug, apiBase, fetchImpl });

  let secretsSaved = false;
  let botLoginVarSaved = false;
  if (cleanRepo) {
    try {
      ghExec(['secret', 'set', 'COMEDY_AGENT_APP_ID', '--repo', cleanRepo, '--body', appId], { cwd });
      ghExec(['secret', 'set', 'COMEDY_AGENT_PRIVATE_KEY', '--repo', cleanRepo], { cwd, input: String(appData.pem) });
      secretsSaved = true;
    } catch (err) {
      warnings.push(`Could not save repository secrets via gh CLI (${String(err?.stderr || err?.message || err).trim()}). Set COMEDY_AGENT_APP_ID=${appId} and COMEDY_AGENT_PRIVATE_KEY manually.`);
    }
    try {
      ghExec(['variable', 'set', 'COMEDY_AGENT_BOT_LOGIN', '--repo', cleanRepo, '--body', bot.botLogin], { cwd });
      botLoginVarSaved = true;
    } catch (err) {
      warnings.push(`Could not set COMEDY_AGENT_BOT_LOGIN repo variable (${String(err?.stderr || err?.message || err).trim()}).`);
    }
  } else {
    warnings.push('No GitHub repository detected; secrets were not uploaded.');
  }

  let configSaved = false;
  let savedConfigPath = '';
  if (!skipConfigSave) {
    try {
      const saved = saveConfig({ botName: bot.botLogin, botEmail: bot.botEmail }, { configPath, env });
      configSaved = true;
      savedConfigPath = saved.path;
    } catch (err) {
      warnings.push(`Could not update local config (${err?.message || err}).`);
    }
  }

  return {
    appId,
    slug,
    appName,
    repo: cleanRepo,
    botLogin: bot.botLogin,
    botId: bot.botId,
    botEmail: bot.botEmail,
    htmlUrl: String(appData.html_url || `https://github.com/apps/${slug}`),
    installUrl: `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`,
    secretsSaved,
    botLoginVarSaved,
    configSaved,
    configPath: savedConfigPath,
    warnings,
  };
}

export function checkGitHubAppSecrets({ repo = '', cwd = process.cwd(), ghExec = defaultGhExec } = {}) {
  const cleanRepo = String(repo || '').trim();
  if (!cleanRepo) {
    return { ok: false, configured: false, hasAppId: false, hasPrivateKey: false, botLogin: '', error: 'No GitHub repository detected.' };
  }
  try {
    const raw = ghExec(['secret', 'list', '--repo', cleanRepo, '--json', 'name'], { cwd });
    const list = JSON.parse(raw || '[]');
    const names = new Set((Array.isArray(list) ? list : []).map((s) => String(s?.name || '')));
    const hasAppId = names.has('COMEDY_AGENT_APP_ID');
    const hasPrivateKey = names.has('COMEDY_AGENT_PRIVATE_KEY');
    let botLogin = '';
    try {
      const vRaw = ghExec(['variable', 'get', 'COMEDY_AGENT_BOT_LOGIN', '--repo', cleanRepo], { cwd });
      botLogin = String(vRaw || '').trim();
    } catch { /* variable optional */ }
    return {
      ok: true,
      configured: hasAppId && hasPrivateKey,
      hasAppId,
      hasPrivateKey,
      botLogin,
      error: '',
    };
  } catch (err) {
    return {
      ok: false,
      configured: false,
      hasAppId: false,
      hasPrivateKey: false,
      botLogin: '',
      error: String(err?.stderr || err?.message || err).trim(),
    };
  }
}

export function createManifestFlowStore() {
  const pending = new Map();
  const prune = () => {
    const now = Date.now();
    for (const [k, v] of pending.entries()) {
      if (now - v.createdAt > PENDING_TTL_MS) pending.delete(k);
    }
  };
  return {
    issue({ repo = '', appName = DEFAULT_APP_NAME, org = '' } = {}) {
      prune();
      const state = crypto.randomBytes(24).toString('hex');
      pending.set(state, {
        repo: String(repo || '').trim(),
        appName: sanitizeAppName(appName),
        org: String(org || '').trim(),
        createdAt: Date.now(),
      });
      return state;
    },
    consume(state) {
      prune();
      const incoming = String(state || '');
      if (!incoming) return null;
      const incomingBuf = Buffer.from(incoming, 'utf8');
      for (const [key, entry] of pending.entries()) {
        const keyBuf = Buffer.from(key, 'utf8');
        if (keyBuf.length === incomingBuf.length && crypto.timingSafeEqual(keyBuf, incomingBuf)) {
          pending.delete(key);
          return entry;
        }
      }
      return null;
    },
    size() {
      prune();
      return pending.size;
    },
  };
}

export function openInDefaultBrowser(url) {
  const trySpawn = (cmd, args) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      return true;
    } catch {
      return false;
    }
  };
  if (process.platform === 'win32') return trySpawn('cmd.exe', ['/c', 'start', '', url]);
  if (process.platform === 'darwin') return trySpawn('open', [url]);
  return trySpawn('xdg-open', [url]);
}

export async function runCreateAppServer({
  repo = '',
  appName = DEFAULT_APP_NAME,
  org = '',
  port = 0,
  openBrowser = true,
  configPath,
  cwd = process.cwd(),
  env = process.env,
  apiBase = 'https://api.github.com',
  githubBase = 'https://github.com',
  fetchImpl = fetch,
  ghExec = defaultGhExec,
  timeoutMs = 10 * 60 * 1000,
  onReady = null,
} = {}) {
  const targetRepo = String(repo || detectRepo(cwd)).trim();
  const store = createManifestFlowStore();
  let finishResolve;
  let finishReject;
  const donePromise = new Promise((resolve, reject) => {
    finishResolve = resolve;
    finishReject = reject;
  });

  let actualPort = 0;
  let settled = false;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://127.0.0.1:${actualPort}`);
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/start')) {
        const state = store.issue({ repo: targetRepo, appName, org });
        const redirectUrl = `http://127.0.0.1:${actualPort}/callback`;
        const manifest = buildManifest({ name: appName, repo: targetRepo, redirectUrl });
        const targetUrl = manifestTargetUrl({ org, state, githubBase });
        const nonce = crypto.randomBytes(16).toString('base64');
        const html = renderManifestFormHtml({ manifest, targetUrl, repo: targetRepo, nonce });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action ${githubBase}; frame-ancestors 'none'`,
        });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/callback') {
        const state = url.searchParams.get('state') || '';
        const code = url.searchParams.get('code') || '';
        const entry = store.consume(state);
        if (!entry) {
          res.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(renderResultHtml({
            ok: false,
            title: 'Invalid or expired setup session',
            message: 'The GitHub callback state did not match an active setup request. Start the setup again.',
          }));
          return;
        }
        try {
          const appData = await exchangeManifestCode({ code, apiBase, fetchImpl });
          const result = await configureAppSecretsAndConfig({
            appData,
            repo: entry.repo,
            configPath,
            env,
            cwd,
            apiBase,
            ghExec,
            fetchImpl,
          });
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          res.end(renderResultHtml({
            ok: true,
            title: `${result.appName} is registered!`,
            message: `Secrets saved for ${result.repo || 'your repository'}. Click the button below to install ${result.botLogin} on your repository.`,
            result,
          }));
          if (!settled) {
            settled = true;
            setTimeout(() => server.close(), 300);
            finishResolve(result);
          }
        } catch (err) {
          res.writeHead(500, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(renderResultHtml({
            ok: false,
            title: 'Could not finish GitHub App registration',
            message: err?.message || String(err),
          }));
          if (!settled) {
            settled = true;
            setTimeout(() => server.close(), 300);
            finishReject(err);
          }
        }
        return;
      }

      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(err?.message || String(err));
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(port) || 0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const addr = server.address();
      actualPort = typeof addr === 'object' && addr ? addr.port : Number(port);
      resolve();
    });
  });

  const startUrl = `http://127.0.0.1:${actualPort}/start`;
  if (typeof onReady === 'function') onReady({ startUrl, port: actualPort, repo: targetRepo });
  if (openBrowser) openInDefaultBrowser(startUrl);

  const timer = timeoutMs > 0 ? setTimeout(() => {
    if (!settled) {
      settled = true;
      server.close();
      finishReject(new Error('Timed out waiting for GitHub App creation callback.'));
    }
  }, timeoutMs) : null;
  if (timer && typeof timer.unref === 'function') timer.unref();

  try {
    const result = await donePromise;
    return result;
  } finally {
    if (timer) clearTimeout(timer);
    try { server.close(); } catch { /* ignore */ }
  }
}

async function runCli(argv = process.argv.slice(2)) {
  let appName = DEFAULT_APP_NAME;
  let org = '';
  let repo = '';
  let port = 0;
  let noOpen = false;
  let statusOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name' && argv[i + 1]) appName = argv[++i];
    else if (a === '--org' && argv[i + 1]) org = argv[++i];
    else if (a === '--repo' && argv[i + 1]) repo = argv[++i];
    else if (a === '--port' && argv[i + 1]) port = Number(argv[++i]) || 0;
    else if (a === '--no-open') noOpen = true;
    else if (a === '--status') statusOnly = true;
  }
  const resolvedRepo = repo || detectRepo(process.cwd());
  if (statusOnly) {
    console.log(JSON.stringify({ repo: resolvedRepo, ...checkGitHubAppSecrets({ repo: resolvedRepo }) }, null, 2));
    return;
  }
  console.log(`Starting 1-click GitHub App registration for "${sanitizeAppName(appName)}" on ${resolvedRepo || '(no repo detected)'}...`);
  const result = await runCreateAppServer({
    repo: resolvedRepo,
    appName,
    org,
    port,
    openBrowser: !noOpen,
    onReady: ({ startUrl }) => {
      console.log(`Open in your browser (if it did not open automatically): ${startUrl}`);
      console.log('Waiting for GitHub callback after you click "Create GitHub App"...');
    },
  });
  console.log('');
  console.log(`Registered GitHub App: ${result.appName} (${result.botLogin}, App ID ${result.appId})`);
  console.log(`Commit email: ${result.botEmail}`);
  console.log(`Secrets saved: ${result.secretsSaved ? 'yes (COMEDY_AGENT_APP_ID, COMEDY_AGENT_PRIVATE_KEY)' : 'no'}`);
  if (result.warnings.length) {
    for (const w of result.warnings) console.warn(`Warning: ${w}`);
  }
  console.log(`Final step — install the app on ${result.repo || 'your repository'}:`);
  console.log(`  ${result.installUrl}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
