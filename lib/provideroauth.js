// Generic OAuth 2.0 PKCE (RFC 7636) and Device Authorization Grant (RFC 8628) helper for user-supplied
// provider OAuth configurations. Zero hardcoded third-party client IDs: works only with a client_id and
// endpoints that the user registers and supplies. Tokens live in the caller's store (DPAPI-sealed in settings.json).
import crypto from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const PENDING_TTL_MS = 15 * 60 * 1000;
export const REFRESH_MARGIN_MS = 60 * 1000;

export function generatePkce() {
  const verifier = b64url(crypto.randomBytes(48)); // 64 URL-safe chars (RFC 7636 requires 43..128)
  const challenge = b64url(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  return { verifier, challenge, method: 'S256' };
}

export function verifyPkce(verifier, challenge) {
  if (typeof verifier !== 'string' || typeof challenge !== 'string' || verifier.length < 43 || verifier.length > 128) {
    return false;
  }
  const computed = b64url(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(challenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateState() {
  return b64url(crypto.randomBytes(24));
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// Each address by the name of its field in the window Sign In to a Provider (public/modelsources.js).
const FIELDS = { tokenEndpoint: 'Token URL', authorizationEndpoint: 'Authorization URL (browser sign-in)', deviceAuthorizationEndpoint: 'Device Code URL (sign-in with a code)', revocationEndpoint: 'Revocation URL' };
function assertEndpointUrl(raw, field) {
  let u; const wrong = `“${FIELDS[field]}” needs an address that begins with https:// (http:// only for one on this PC).`;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error(wrong); }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) throw new Error(wrong);
  return u.href;
}

export function normalizeOAuthConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('OAuth config must be an object.');
  const clientId = String(raw.clientId || raw.client_id || '').trim();
  if (!clientId) throw new Error('Enter the Client ID of your OAuth app.');
  const tokenEndpoint = assertEndpointUrl(raw.tokenEndpoint || raw.token_endpoint, 'tokenEndpoint');
  const authRaw = raw.authorizationEndpoint || raw.authorization_endpoint || '';
  const deviceRaw = raw.deviceAuthorizationEndpoint || raw.device_authorization_endpoint || '';
  const revokeRaw = raw.revocationEndpoint || raw.revocation_endpoint || '';
  const authorizationEndpoint = authRaw ? assertEndpointUrl(authRaw, 'authorizationEndpoint') : '';
  const deviceAuthorizationEndpoint = deviceRaw ? assertEndpointUrl(deviceRaw, 'deviceAuthorizationEndpoint') : '';
  const revocationEndpoint = revokeRaw ? assertEndpointUrl(revokeRaw, 'revocationEndpoint') : '';
  const flow = raw.flow === 'device' || (!authorizationEndpoint && deviceAuthorizationEndpoint) ? 'device' : 'pkce';
  if (flow === 'pkce' && !authorizationEndpoint) {
    throw new Error('Fill in “Authorization URL” to sign in in the browser, or “Device Code URL” to sign in with a code.');
  }
  if (flow === 'device' && !deviceAuthorizationEndpoint) {
    throw new Error('Device-code OAuth config requires deviceAuthorizationEndpoint.');
  }
  const scopes = Array.isArray(raw.scopes)
    ? raw.scopes.map((s) => String(s).trim()).filter(Boolean)
    : String(raw.scope || raw.scopes || '').split(/\s+/).filter(Boolean);
  return {
    flow,
    clientId,
    clientSecret: String(raw.clientSecret || raw.client_secret || '').trim(),
    authorizationEndpoint,
    deviceAuthorizationEndpoint,
    tokenEndpoint,
    revocationEndpoint,
    scopes,
    audience: String(raw.audience || raw.resource || '').trim(),
    extraParams: raw.extraParams && typeof raw.extraParams === 'object' ? { ...raw.extraParams } : {},
  };
}

export function buildAuthorizationUrl(rawConfig, { redirectUri, state, challenge } = {}) {
  const cfg = normalizeOAuthConfig({ ...rawConfig, flow: 'pkce' });
  if (!redirectUri) throw new Error('redirectUri is required');
  if (!state) throw new Error('state is required');
  if (!challenge) throw new Error('challenge is required');
  const url = new URL(cfg.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);
  if (cfg.scopes.length) url.searchParams.set('scope', cfg.scopes.join(' '));
  if (cfg.audience) url.searchParams.set('audience', cfg.audience);
  for (const [k, v] of Object.entries(cfg.extraParams || {})) {
    if (v !== undefined && v !== null && !['response_type', 'client_id', 'code_challenge', 'code_challenge_method', 'state'].includes(k)) {
      url.searchParams.set(k, String(v));
    }
  }
  return url.href;
}

async function postForm(url, params, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
  }
  const r = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
  return { ok: r.ok, status: r.status, json, text };
}

function normalizeTokenResponse(j, prevRefresh = '', nowMs = Date.now()) {
  if (!j?.access_token) {
    const desc = j?.error_description ? `: ${j.error_description}` : '';
    throw new Error(`OAuth token endpoint did not return an access_token${j?.error ? ` (${j.error}${desc})` : ''}.`);
  }
  const expiresIn = Number(j.expires_in);
  return {
    access_token: String(j.access_token),
    refresh_token: String(j.refresh_token || prevRefresh || ''),
    token_type: String(j.token_type || 'Bearer'),
    scope: String(j.scope || ''),
    ...(j.id_token ? { id_token: String(j.id_token) } : {}),
    expires_at: Number.isFinite(expiresIn) && expiresIn > 0 ? nowMs + expiresIn * 1000 : 0,
    obtained_at: nowMs,
  };
}

function summarizeToken(tok) {
  if (!tok?.access_token) return { signedIn: false, expiresAt: 0, scope: '', hasRefresh: false };
  return {
    signedIn: true,
    expiresAt: Number(tok.expires_at || 0),
    obtainedAt: Number(tok.obtained_at || 0),
    scope: String(tok.scope || ''),
    tokenType: String(tok.token_type || 'Bearer'),
    hasRefresh: Boolean(tok.refresh_token),
  };
}

// Create a provider OAuth manager backed by a token store & config store:
//   tokenStore:  { get(providerId) -> token | null, set(providerId, token), delete(providerId) }
//   configStore: { get(providerId) -> config | null, set?(providerId, config), list?() -> { [id]: config } }
export function createProviderOAuth({
  tokenStore,
  configStore,
  redirectUri = () => 'http://127.0.0.1:7777/oauth/callback',
  nameOf = (id) => id, // the provider's name, for a message a person reads
  fetchImpl = fetch,
  now = () => Date.now(),
  sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Aborted'), { name: 'AbortError' })); }, { once: true });
  }),
} = {}) {
  const pendingPkce = new Map(); // state -> { providerId, config, verifier, challenge, state, redirectUri, createdAt }
  const pendingDevice = new Map(); // sessionId -> { providerId, config, device_code, user_code, verification_uri, verification_uri_complete, interval, expires_at }
  const inflightRefresh = new Map(); // providerId -> Promise<string>

  const sweepPending = () => {
    const t = now();
    for (const [k, p] of pendingPkce) if (t - p.createdAt > PENDING_TTL_MS) pendingPkce.delete(k);
    for (const [k, d] of pendingDevice) if (d.expires_at && t > d.expires_at) pendingDevice.delete(k);
  };

  const expired = (id) => `The sign-in to ${nameOf(id)} has expired. Sign in again: Settings → Models & Keys → Sign In to a Provider, or /login ${id} in the terminal.`;
  const getConfig = (providerId, override) => {
    const raw = override || configStore?.get?.(providerId);
    if (!raw) throw new Error(`No OAuth configuration for ${nameOf(providerId)} yet. Enter your OAuth app first: Settings → Models & Keys → Sign In to a Provider.`);
    return normalizeOAuthConfig(raw);
  };

  async function startPkce(providerId, { config: override, redirectUri: customRedirect } = {}) {
    sweepPending();
    const cfg = getConfig(providerId, override ? { ...override, flow: 'pkce' } : null);
    if (cfg.flow !== 'pkce') throw new Error(`Provider "${providerId}" is configured for device-code flow, not PKCE.`);
    const redir = customRedirect || (typeof redirectUri === 'function' ? redirectUri() : redirectUri);
    const { verifier, challenge } = generatePkce();
    const state = generateState();
    const url = buildAuthorizationUrl(cfg, { redirectUri: redir, state, challenge });
    pendingPkce.set(state, { providerId, config: cfg, verifier, challenge, state, redirectUri: redir, createdAt: now() });
    return { flow: 'pkce', providerId, url, state, redirectUri: redir };
  }

  function providerFor(state) {
    sweepPending();
    if (typeof state !== 'string' || !state) return '';
    const p = pendingPkce.get(state);
    return p && timingSafeEqualStr(p.state, state) ? p.providerId : '';
  }

  async function completePkce(state, code, { expectedProvider = '' } = {}) {
    sweepPending();
    if (typeof state !== 'string' || !state) throw new Error('This sign-in is too old. Start it again.');
    const entry = pendingPkce.get(state);
    if (!entry || !timingSafeEqualStr(entry.state, state)) {
      throw new Error('This sign-in is too old. Start it again.');
    }
    if (expectedProvider && entry.providerId !== expectedProvider) {
      throw new Error(`OAuth state belongs to "${entry.providerId}", not "${expectedProvider}".`);
    }
    // Consume state immediately (one-time use prevents replay).
    pendingPkce.delete(state);
    if (typeof code !== 'string' || !code.trim()) {
      throw new Error('The provider sent no sign-in code. Start the sign-in again.');
    }
    if (!verifyPkce(entry.verifier, entry.challenge)) {
      throw new Error('Internal PKCE verifier mismatch.');
    }
    const r = await postForm(entry.config.tokenEndpoint, {
      grant_type: 'authorization_code',
      code: code.trim(),
      redirect_uri: entry.redirectUri,
      client_id: entry.config.clientId,
      ...(entry.config.clientSecret ? { client_secret: entry.config.clientSecret } : {}),
      code_verifier: entry.verifier,
    }, { fetchImpl });
    if (!r.ok || !r.json?.access_token) {
      const err = r.json?.error_description || r.json?.error || `HTTP ${r.status}`;
      throw new Error(`Signing in to ${nameOf(entry.providerId)} didn’t work: ${err}`);
    }
    const token = normalizeTokenResponse(r.json, '', now());
    await tokenStore.set(entry.providerId, token);
    return { providerId: entry.providerId, status: summarizeToken(token) };
  }

  async function startDeviceFlow(providerId, { config: override } = {}) {
    sweepPending();
    const cfg = getConfig(providerId, override ? { ...override, flow: 'device' } : null);
    if (!cfg.deviceAuthorizationEndpoint) {
      throw new Error(`Provider "${providerId}" has no deviceAuthorizationEndpoint configured.`);
    }
    const r = await postForm(cfg.deviceAuthorizationEndpoint, {
      client_id: cfg.clientId,
      ...(cfg.scopes.length ? { scope: cfg.scopes.join(' ') } : {}),
      ...(cfg.audience ? { audience: cfg.audience } : {}),
    }, { fetchImpl });
    const j = r.json || {}; j.verification_uri ||= j.verification_url; // (Google calls it that)
    if (!r.ok || !j.device_code || !j.user_code || !j.verification_uri) {
      const err = j.error_description || j.error || `HTTP ${r.status}`;
      throw new Error(`Signing in to ${nameOf(providerId)} didn’t work: ${err}`);
    }
    const expiresIn = Math.max(60, Number(j.expires_in) || 900);
    const interval = Math.max(1, Number(j.interval) || 5);
    const sessionId = b64url(crypto.randomBytes(16));
    const entry = {
      sessionId,
      providerId,
      config: cfg,
      device_code: String(j.device_code),
      user_code: String(j.user_code),
      verification_uri: String(j.verification_uri),
      verification_uri_complete: String(j.verification_uri_complete || ''),
      interval,
      expires_in: expiresIn,
      expires_at: now() + expiresIn * 1000,
    };
    pendingDevice.set(sessionId, entry);
    return {
      flow: 'device',
      sessionId,
      providerId,
      user_code: entry.user_code,
      verification_uri: entry.verification_uri,
      verification_uri_complete: entry.verification_uri_complete,
      interval: entry.interval,
      expires_in: entry.expires_in,
    };
  }

  async function pollDeviceOnce(sessionId) {
    sweepPending();
    const entry = pendingDevice.get(sessionId);
    if (!entry) throw new Error('This sign-in is too old. Start it again.');
    if (entry.expires_at && now() > entry.expires_at) {
      pendingDevice.delete(sessionId);
      throw new Error('This sign-in is too old. Start it again.');
    }
    const r = await postForm(entry.config.tokenEndpoint, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: entry.device_code,
      client_id: entry.config.clientId,
      ...(entry.config.clientSecret ? { client_secret: entry.config.clientSecret } : {}),
    }, { fetchImpl });

    if (r.ok && r.json?.access_token) {
      pendingDevice.delete(sessionId);
      const token = normalizeTokenResponse(r.json, '', now());
      await tokenStore.set(entry.providerId, token);
      return { status: 'complete', providerId: entry.providerId, token: summarizeToken(token) };
    }
    const errCode = String(r.json?.error || '');
    if (errCode === 'authorization_pending') {
      return { status: 'pending', interval: entry.interval };
    }
    if (errCode === 'slow_down') {
      entry.interval = Math.min(entry.interval + 5, 60);
      return { status: 'slow_down', interval: entry.interval };
    }
    pendingDevice.delete(sessionId);
    const desc = r.json?.error_description ? `: ${r.json.error_description}` : '';
    throw new Error(`Signing in to ${nameOf(entry.providerId)} didn’t work: ${errCode || `HTTP ${r.status}`}${desc}`);
  }

  async function pollDeviceFlow(sessionId, { signal, maxAttempts = 200 } = {}) {
    for (let i = 0; i < maxAttempts; i++) {
      if (signal?.aborted) throw Object.assign(new Error('The sign-in was stopped.'), { name: 'AbortError' });
      const step = await pollDeviceOnce(sessionId);
      if (step.status === 'complete') return step;
      await sleep((step.interval || 5) * 1000, signal);
    }
    pendingDevice.delete(sessionId);
    throw new Error('The sign-in didn’t finish in time.');
  }

  async function start(providerId, opts = {}) {
    const cfg = getConfig(providerId, opts.config);
    return cfg.flow === 'device' ? startDeviceFlow(providerId, opts) : startPkce(providerId, opts);
  }

  async function refreshToken(providerId, { config: override } = {}) {
    if (inflightRefresh.has(providerId)) return inflightRefresh.get(providerId);
    const run = (async () => {
      const saved = await tokenStore.get(providerId);
      if (!saved?.refresh_token) {
        throw new Error(expired(providerId));
      }
      const cfg = getConfig(providerId, override);
      const r = await postForm(cfg.tokenEndpoint, {
        grant_type: 'refresh_token',
        refresh_token: saved.refresh_token,
        client_id: cfg.clientId,
        ...(cfg.clientSecret ? { client_secret: cfg.clientSecret } : {}),
      }, { fetchImpl });
      if (!r.ok || !r.json?.access_token) {
        const err = r.json?.error_description || r.json?.error || `HTTP ${r.status}`;
        throw new Error(`The sign-in to ${nameOf(providerId)} couldn’t be renewed (${err}). Sign in again: Settings → Models & Keys → Sign In to a Provider, or /login ${providerId} in the terminal.`);
      }
      const next = normalizeTokenResponse(r.json, saved.refresh_token, now());
      await tokenStore.set(providerId, next);
      return next.access_token;
    })().finally(() => inflightRefresh.delete(providerId));
    inflightRefresh.set(providerId, run);
    return run;
  }

  async function getAccessToken(providerId, { config: override, forceRefresh = false } = {}) {
    const saved = await tokenStore.get(providerId);
    if (!saved?.access_token) return '';
    const expiredOrSoon = saved.expires_at > 0 && saved.expires_at - now() < REFRESH_MARGIN_MS;
    if (!forceRefresh && !expiredOrSoon) return saved.access_token;
    if (saved.refresh_token) {
      return refreshToken(providerId, { config: override });
    }
    if (saved.expires_at > 0 && saved.expires_at <= now()) {
      throw new Error(expired(providerId));
    }
    return saved.access_token;
  }

  // Logout completely wipes all stored tokens and pending auth sessions for providerId.
  async function logout(providerId, { revoke = false } = {}) {
    const pid = String(providerId || '').trim();
    if (!pid) throw new Error('providerId is required');
    for (const [k, p] of pendingPkce) if (p.providerId === pid) pendingPkce.delete(k);
    for (const [k, d] of pendingDevice) if (d.providerId === pid) pendingDevice.delete(k);

    const saved = await tokenStore.get(pid);
    if (revoke && saved) {
      try {
        const cfg = configStore?.get?.(pid) ? normalizeOAuthConfig(configStore.get(pid)) : null;
        if (cfg?.revocationEndpoint) {
          const tok = saved.refresh_token || saved.access_token;
          if (tok) {
            await postForm(cfg.revocationEndpoint, {
              token: tok,
              client_id: cfg.clientId,
              ...(cfg.clientSecret ? { client_secret: cfg.clientSecret } : {}),
            }, { fetchImpl, timeoutMs: 8000 });
          }
        }
      } catch { /* best-effort remote revocation; local wipe always completes */ }
    }

    const hadToken = Boolean(saved?.access_token || saved?.refresh_token);
    await tokenStore.delete(pid);
    return { ok: true, providerId: pid, hadToken };
  }

  function status(providerId) {
    const tok = tokenStore.get(providerId);
    const rawCfg = configStore?.get?.(providerId);
    return {
      providerId,
      configured: Boolean(rawCfg?.clientId || rawCfg?.client_id),
      flow: rawCfg ? (rawCfg.flow === 'device' || (!rawCfg.authorizationEndpoint && !rawCfg.authorization_endpoint && (rawCfg.deviceAuthorizationEndpoint || rawCfg.device_authorization_endpoint)) ? 'device' : 'pkce') : '',
      clientIdHint: rawCfg?.clientId ? `…${String(rawCfg.clientId).slice(-6)}` : '',
      ...summarizeToken(tok),
    };
  }

  return {
    start,
    startPkce,
    completePkce,
    providerFor,
    startDeviceFlow,
    pollDeviceOnce,
    pollDeviceFlow,
    refreshToken,
    getAccessToken,
    logout,
    status,
  };
}
