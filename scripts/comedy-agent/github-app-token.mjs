// Zero-dependency GitHub App installation token minter for comedy-agent[bot].
// When COMEDY_AGENT_APP_ID + COMEDY_AGENT_PRIVATE_KEY are set in GitHub Secrets, mints a scoped installation token
// so PR comments, inline reviews, commits, PR creation, and auto-fix pushes act as comedy-agent[bot] (and trigger
// downstream CI builds). When not set, falls back cleanly to COMEDY_AGENT_TOKEN or GITHUB_TOKEN.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BOT_EMAIL, DEFAULT_BOT_NAME } from './config.mjs';

function b64url(input) {
  return Buffer.from(input).toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function createAppJwt(appId, privateKeyPem, nowSec = Math.floor(Date.now() / 1000)) {
  if (!appId || !privateKeyPem) throw new Error('Both appId and privateKeyPem are required to create a GitHub App JWT.');
  if (!Number.isFinite(nowSec)) throw new Error('nowSec must be a finite Unix timestamp.');
  let pem = String(privateKeyPem);
  if (!pem.includes('\n') && pem.includes('\\n')) pem = pem.replace(/\\n/g, '\n');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    iat: Math.floor(nowSec) - 60,
    exp: Math.floor(nowSec) + 540,
    iss: String(appId).trim(),
  }));
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign(pem)
    .toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${signingInput}.${sig}`;
}

async function ghJson(url, { method = 'GET', token, body, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'comedy-agent',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`GitHub API ${method} ${url} failed (${res.status}): ${json?.message || text.slice(0, 300)}`);
  }
  return json;
}

export async function mintInstallationToken({
  appId,
  privateKey,
  repo,
  apiBase = 'https://api.github.com',
  fetchImpl = fetch,
} = {}) {
  const parts = String(repo || '').trim().split('/');
  const [owner, repoName] = parts;
  const SEG = /^[A-Za-z0-9_.-]+$/;
  if (parts.length !== 2 || !SEG.test(owner) || !SEG.test(repoName) || owner === '.' || owner === '..' || repoName === '.' || repoName === '..') {
    throw new Error(`Invalid repository "${repo}" (expected owner/name).`);
  }
  const jwt = createAppJwt(appId, privateKey);
  const base = apiBase.replace(/\/+$/, '');

  const [appInfo, installation] = await Promise.all([
    ghJson(`${base}/app`, { token: jwt, fetchImpl }),
    ghJson(`${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/installation`, { token: jwt, fetchImpl }),
  ]);

  if (!Number.isSafeInteger(Number(installation?.id)) || Number(installation.id) <= 0) {
    throw new Error('GitHub App installation response is missing a valid installation id.');
  }
  const tokenResp = await ghJson(`${base}/app/installations/${Number(installation.id)}/access_tokens`, {
    method: 'POST',
    token: jwt,
    body: { repositories: [repoName] },
    fetchImpl,
  });

  const slug = String(appInfo?.slug || 'comedy-agent').trim();
  const botLogin = `${slug}[bot]`;
  let botEmail = `${botLogin}@users.noreply.github.com`;
  try {
    const botUser = await ghJson(`${base}/users/${encodeURIComponent(botLogin)}`, { token: tokenResp.token, fetchImpl });
    if (botUser?.id) botEmail = `${botUser.id}+${botLogin}@users.noreply.github.com`;
  } catch {
    // Keep the app bot's own noreply address so commits still attribute to the bot instead of github-actions[bot].
  }

  return {
    token: tokenResp.token,
    expiresAt: String(tokenResp.expires_at || ''),
    botLogin,
    botName: botLogin,
    botEmail,
    source: 'github-app',
  };
}

export async function resolveAuth({ env = process.env, fetchImpl = fetch } = {}) {
  const appId = String(env.COMEDY_AGENT_APP_ID || '').trim();
  const privateKey = String(env.COMEDY_AGENT_PRIVATE_KEY || '').trim();
  const repo = String(env.REPO || env.GITHUB_REPOSITORY || '').trim();
  if (appId && privateKey && repo) {
    return mintInstallationToken({ appId, privateKey, repo, apiBase: env.GITHUB_API_URL || 'https://api.github.com', fetchImpl });
  }
  const pat = String(env.COMEDY_AGENT_TOKEN || '').trim();
  if (pat) {
    return {
      token: pat,
      expiresAt: '',
      botLogin: String(env.COMEDY_AGENT_BOT_NAME || DEFAULT_BOT_NAME).trim(),
      botName: String(env.COMEDY_AGENT_BOT_NAME || DEFAULT_BOT_NAME).trim(),
      botEmail: String(env.COMEDY_AGENT_BOT_EMAIL || DEFAULT_BOT_EMAIL).trim(),
      source: 'pat',
    };
  }
  return {
    token: String(env.GITHUB_TOKEN || env.GH_TOKEN || '').trim(),
    expiresAt: '',
    botLogin: 'github-actions[bot]',
    botName: String(env.COMEDY_AGENT_BOT_NAME || DEFAULT_BOT_NAME).trim(),
    botEmail: String(env.COMEDY_AGENT_BOT_EMAIL || DEFAULT_BOT_EMAIL).trim(),
    source: 'github-token',
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const singleLine = (v) => String(v ?? '').replace(/[\r\n]+/g, '');
  resolveAuth().then((auth) => {
    const token = singleLine(auth.token);
    if (token && auth.source !== 'github-token') {
      console.log(`::add-mask::${token}`);
    }
    const outFile = process.env.GITHUB_OUTPUT;
    if (outFile) {
      const lines = [
        `token=${token}`,
        `bot_login=${singleLine(auth.botLogin)}`,
        `bot_name=${singleLine(auth.botName)}`,
        `bot_email=${singleLine(auth.botEmail)}`,
        `source=${singleLine(auth.source)}`,
      ];
      fs.appendFileSync(outFile, lines.join('\n') + '\n');
    } else {
      console.log(JSON.stringify({ ...auth, token: token ? '[redacted]' : '' }, null, 2));
    }
  }).catch((err) => {
    console.error(`::error::${singleLine(err.message || err)}`);
    process.exit(1);
  });
}
