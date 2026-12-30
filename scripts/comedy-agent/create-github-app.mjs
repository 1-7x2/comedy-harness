// Zero-dependency 1-click GitHub App Manifest creator for comedy-agent[bot].
// Uses GitHub's official App Manifest flow:
//   1. Opens a page on this PC (127.0.0.1) that POSTs the manifest JSON to github.com/settings/apps/new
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
import { DEFAULT_BOT_EMAIL, loadConfig, saveConfig } from './config.mjs';
import { knownLanguage, translator, uiLanguage } from './language.mjs';
import { detectRepo } from './setup-runner.mjs';

export const DEFAULT_APP_NAME = 'Comedy Agent';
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

// The bot's login GitHub makes from an app's name: "Comedy Agent" becomes comedy-agent[bot].
export const botLoginOf = (name) => `${String(name || DEFAULT_APP_NAME).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '') || 'comedy-agent'}[bot]`;

export function buildManifest({
  name = DEFAULT_APP_NAME,
  repo = '',
  redirectUrl,
  description = 'Reviews pull requests, fixes what it finds and turns issues into pull requests for Comedy Harness.',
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

// A text of these pages in the page's language, with its {0}, {1}… filled by markup made here (already escaped).
const pageText = (t, text, ...parts) => escHtml(t(text)).replace(/\{(\d+)\}/g, (m, i) => parts[i] ?? m);
// GitHub's own names on its pages, which are in English: kept as GitHub writes them.
const gh = (name) => `<strong class="notranslate">${escHtml(name)}</strong>`;
const PERMISSIONS = 'Contents (write), Pull requests (write), Issues (write), Checks (write), Actions (read), Metadata (read)';

export function renderManifestFormHtml({ manifest, targetUrl, repo = '', nonce = '', lang = 'en' } = {}) {
  const t = translator(lang);
  const manifestJson = JSON.stringify(manifest);
  const autoSubmit = nonce
    ? `<script nonce="${escHtml(nonce)}">window.addEventListener('DOMContentLoaded',function(){var f=document.getElementById('manifest-form');if(f)f.submit();});</script>`
    : '';
  return `<!doctype html>
<html lang="${escHtml(knownLanguage(lang) || 'en')}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageText(t, 'Create the Comedy Agent GitHub App')}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1f1f1f; color: #e2e2e2; font: 14px/1.55 "Segoe UI", system-ui, -apple-system, sans-serif; }
    .card { width: min(520px, 92vw); background: #262626; border: 1px solid rgba(255,255,255,.1); padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 19px; letter-spacing: -.01em; }
    p { margin: 0 0 14px; color: #a3a3a3; }
    code { font: 12.5px Consolas, ui-monospace, monospace; background: #171717; padding: 2px 6px; border: 1px solid rgba(255,255,255,.08); color: #e2e2e2; }
    .btn { display: inline-flex; align-items: center; justify-content: center; height: 38px; padding: 0 18px; border: 0; background: #c3c3c3; color: #1a1a1a; font-family: inherit; font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: none; }
    .btn:hover { background: #dcdcdc; }
    .btn:focus-visible { outline: 2px solid #c3c3c3; outline-offset: 2px; }
    .meta { margin: 14px 0 18px; padding: 12px; background: #171717; border: 1px solid rgba(255,255,255,.08); font-size: 12.5px; color: #a3a3a3; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${pageText(t, 'Register {0} on GitHub', `<span class="notranslate">${escHtml(botLoginOf(manifest.name))}</span>`)}</h1>
    <p>${pageText(t, 'GitHub opens with the permissions for {0} filled in. Click {1} there, and GitHub sends you back here.', `<code class="notranslate">${escHtml(repo || manifest.url)}</code>`, gh('Create GitHub App'))}</p>
    <div class="meta">
      ${pageText(t, 'Permissions: {0}. No webhooks, and only its owner can install it.', `<span class="notranslate">${escHtml(PERMISSIONS)}</span>`)}
    </div>
    <form id="manifest-form" method="post" action="${escHtml(targetUrl)}">
      <input type="hidden" name="manifest" value="${escHtml(manifestJson)}">
      <button class="btn" type="submit">${pageText(t, 'Continue to GitHub')}</button>
    </form>
  </div>
  ${autoSubmit}
</body>
</html>`;
}

// title and message: already in the page's language (the caller's t), or an error as it came.
export function renderResultHtml({ ok, title, message, result = null, lang = 'en' } = {}) {
  const t = translator(lang);
  const code = (v) => `<code class="notranslate">${escHtml(v)}</code>`;
  const row = (label, value) => `<div><strong>${pageText(t, label)}:</strong> ${value}</div>`;
  const details = result ? `
    <div class="meta">
      ${row('Bot Account', code(result.botLogin))}
      ${row('App ID', code(result.appId))}
      ${row('Commit Email', code(result.botEmail))}
      ${row('Repository Secrets', result.secretsSaved ? pageText(t, '{0} and {1} are saved', code('COMEDY_AGENT_APP_ID'), code('COMEDY_AGENT_PRIVATE_KEY')) : pageText(t, 'Not saved: see the notes below'))}
      ${result.botLoginVarSaved ? row('Repository Variable', pageText(t, '{0} is saved', code('COMEDY_AGENT_BOT_LOGIN'))) : ''}
      ${result.configSaved ? row('Settings', pageText(t, 'Saved in {0}', code(result.configPath || '~/.comedy-agent/config.json'))) : ''}
    </div>` : '';
  // A note made here has its text and values (warningTexts); one from elsewhere is shown as it came.
  const notes = result?.warningTexts?.length ? result.warningTexts.map((w) => pageText(t, w.text, ...w.values.map(code))) : (result?.warnings || []).map((w) => escHtml(w));
  const warnings = notes.length ? `
    <div class="warn">
      <strong>${pageText(t, 'Notes')}:</strong>
      <ul>${notes.map((w) => `<li>${w}</li>`).join('')}</ul>
    </div>` : '';
  const safeInstallUrl = result?.installUrl && /^https?:\/\//i.test(String(result.installUrl).trim()) ? String(result.installUrl).trim() : '';
  const installBtn = safeInstallUrl ? `
    <div class="actions">
      <a class="btn" href="${escHtml(safeInstallUrl)}">${pageText(t, 'Step 2: Install {0} on {1}', escHtml(result.appName || result.slug), result.repo ? escHtml(result.repo) : pageText(t, 'your repository'))}</a>
    </div>
    <p class="hint">${pageText(t, 'On GitHub’s install page, choose {0}, pick {1} and click {2}. After that, Comedy Agent’s comments, reviews, commits and pull requests come from {3}.', gh('Only select repositories'), result.repo ? code(result.repo) : pageText(t, 'your repository'), gh('Install'), code(result.botLogin))}</p>` : '';

  return `<!doctype html>
<html lang="${escHtml(knownLanguage(lang) || 'en')}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1f1f1f; color: #e2e2e2; font: 14px/1.55 "Segoe UI", system-ui, -apple-system, sans-serif; }
    .card { width: min(560px, 92vw); background: #262626; border: 1px solid rgba(255,255,255,.1); padding: 24px; }
    .pill { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 2px 8px; margin-bottom: 10px; background: ${ok ? 'rgba(60,207,130,.15)' : 'none'}; color: ${ok ? '#3ccf82' : '#c3c3c3'}; border: 1px ${ok ? 'solid rgba(60,207,130,.35)' : 'dashed #c3c3c3'}; }
    h1 { margin: 0 0 8px; font-size: 19px; }
    p { margin: 0 0 12px; color: #a3a3a3; }
    code { font: 12.5px Consolas, ui-monospace, monospace; background: #171717; padding: 2px 6px; border: 1px solid rgba(255,255,255,.08); color: #e2e2e2; }
    .meta { margin: 14px 0; padding: 12px 14px; background: #171717; border: 1px solid rgba(255,255,255,.08); display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
    .warn { margin: 12px 0; padding: 10px 14px; background: rgba(195,195,195,.08); border: 1px dashed #c3c3c3; font-size: 12.5px; color: #e2e2e2; }
    .warn ul { margin: 6px 0 0; padding-left: 18px; }
    .actions { margin: 18px 0 12px; }
    .btn { display: inline-flex; align-items: center; justify-content: center; height: 40px; padding: 0 18px; border: 0; background: #c3c3c3; color: #1a1a1a; font-family: inherit; font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: none; }
    .btn:hover { background: #dcdcdc; }
    .btn:focus-visible { outline: 2px solid #c3c3c3; outline-offset: 2px; }
    .hint { font-size: 12.5px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="pill">${pageText(t, ok ? 'App Registered' : 'Setup Failed')}</div>
    <h1>${escHtml(title)}</h1>
    <p>${escHtml(message)}</p>
    ${details}
    ${warnings}
    ${installBtn}
  </div>
</body>
</html>`;
}

// What the result page says once the app is made: only what is true (the secrets may not be saved).
export function resultMessage(t, result) {
  return [result.secretsSaved && t('The secrets are saved in {0}.', result.repo), t('Install {0} with the button below.', result.botLogin)].filter(Boolean).join(' ');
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
  const botLogin = `${String(slug || 'comedy-agent').trim()}[bot]`;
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
  const slug = String(appData.slug || 'comedy-agent').trim();
  const appName = String(appData.name || slug).trim();
  const cleanRepo = String(repo || '').trim();
  const warnings = [];
  const warningTexts = []; // the same notes as text and values, so the page can show them in its language
  const warn = (text, ...values) => { warningTexts.push({ text, values }); warnings.push(text.replace(/\{(\d+)\}/g, (m, i) => values[i] ?? m)); };
  const why = (err) => String(err?.stderr || err?.message || err).trim();

  const bot = await lookupBotUser({ slug, apiBase, fetchImpl });

  let secretsSaved = false;
  let botLoginVarSaved = false;
  if (cleanRepo) {
    try {
      ghExec(['secret', 'set', 'COMEDY_AGENT_APP_ID', '--repo', cleanRepo, '--body', appId], { cwd });
      ghExec(['secret', 'set', 'COMEDY_AGENT_PRIVATE_KEY', '--repo', cleanRepo], { cwd, input: String(appData.pem) });
      secretsSaved = true;
    } catch (err) {
      warn('The repository secrets couldn’t be saved with the GitHub CLI ({0}). Set {1} and {2} yourself.', why(err), `COMEDY_AGENT_APP_ID=${appId}`, 'COMEDY_AGENT_PRIVATE_KEY');
    }
    try {
      ghExec(['variable', 'set', 'COMEDY_AGENT_BOT_LOGIN', '--repo', cleanRepo, '--body', bot.botLogin], { cwd });
      botLoginVarSaved = true;
    } catch (err) {
      warn('The repository variable {0} couldn’t be set ({1}).', 'COMEDY_AGENT_BOT_LOGIN', why(err));
    }
  } else {
    warn('No GitHub repository was found, so the secrets weren’t saved on GitHub.');
  }

  let configSaved = false;
  let savedConfigPath = '';
  if (!skipConfigSave) {
    try {
      const saved = saveConfig({ botName: bot.botLogin, botEmail: bot.botEmail }, { configPath, env });
      configSaved = true;
      savedConfigPath = saved.path;
    } catch (err) {
      warn('The settings file on this PC couldn’t be updated ({0}).', String(err?.message || err));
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
    warningTexts,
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
  if (!/^https?:\/\//i.test(String(url || ''))) return false;
  if (process.platform === 'win32') return trySpawn('cmd.exe', ['/d', '/c', 'start', '', String(url).replace(/&/g, '^&')]);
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
  lang = '',
} = {}) {
  const targetRepo = String(repo || detectRepo(cwd)).trim();
  // The pages' language: a code, or 'auto' for the app's (language.mjs uiLanguage: Settings, else Comedy Harness's,
  // else this PC's). Nothing given: English.
  let pageLang = knownLanguage(lang) || 'en';
  if (lang === 'auto') { try { pageLang = uiLanguage(loadConfig({ configPath, env }), { env }).code; } catch { pageLang = 'en'; } }
  const t = translator(pageLang);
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
        let formOrigin = 'https://github.com';
        try {
          const u = new URL(githubBase);
          if (u.protocol === 'https:' || u.protocol === 'http:') formOrigin = u.origin;
        } catch { /* fall back to https://github.com */ }
        const targetUrl = manifestTargetUrl({ org, state, githubBase: formOrigin });
        const nonce = crypto.randomBytes(16).toString('base64');
        const html = renderManifestFormHtml({ manifest, targetUrl, repo: targetRepo, nonce, lang: pageLang });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action ${formOrigin}; frame-ancestors 'none'`,
        });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/callback') {
        const state = url.searchParams.get('state') || '';
        const code = url.searchParams.get('code') || '';
        const entry = store.consume(state);
        if (!entry) {
          res.writeHead(400, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          res.end(renderResultHtml({
            ok: false,
            title: t('This setup isn’t open anymore'),
            message: t('GitHub came back for a setup this PC isn’t waiting for. Start the setup again.'),
            lang: pageLang,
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
            title: t('{0} is registered', result.appName),
            message: resultMessage(t, result),
            result,
            lang: pageLang,
          }));
          if (!settled) {
            settled = true;
            setTimeout(() => server.close(), 300);
            finishResolve(result);
          }
        } catch (err) {
          res.writeHead(500, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          });
          res.end(renderResultHtml({
            ok: false,
            title: t('Couldn’t finish making the GitHub App'),
            message: err?.message || String(err),
            lang: pageLang,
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
    lang: 'auto', // the pages in the app's language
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
