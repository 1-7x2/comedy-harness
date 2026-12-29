// Signing in to an MCP server over HTTP that asks for it (OAuth 2.1 with PKCE, the way the MCP spec describes):
//   1. the server answers 401, naming its protected-resource metadata (RFC 9728), or the older way: its own origin
//      is the authorization server;
//   2. the authorization server's metadata (RFC 8414) gives the endpoints; Comedy Harness registers itself
//      (dynamic client registration, RFC 7591) when it may;
//   3. your browser opens the sign-in page; it comes back to http://127.0.0.1:<port>/oauth/callback with a code,
//      exchanged (with the PKCE verifier) for tokens; the refresh token renews them.
// Tokens are kept by the caller's store (server.js: settings, sealed with the other keys). Nothing is sent anywhere
// but to the server's own authorization server.
import crypto from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const getJson = async (url) => { const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`HTTP ${r.status} from ${url}`); return r.json(); };

// Where to sign in for a server: { issuer, authorization_endpoint, token_endpoint, registration_endpoint, scopes, resource }.
export async function discover(serverUrl, resourceMetadata = '') {
  const u = new URL(serverUrl);
  let prm = null;
  for (const url of [resourceMetadata, `${u.origin}/.well-known/oauth-protected-resource${u.pathname.replace(/\/$/, '')}`, `${u.origin}/.well-known/oauth-protected-resource`].filter(Boolean)) {
    try { prm = await getJson(url); break; } catch { /* the next place */ }
  }
  const issuer = prm?.authorization_servers?.[0] || u.origin;
  const iu = new URL(issuer);
  let meta = null;
  for (const url of [`${iu.origin}/.well-known/oauth-authorization-server${iu.pathname.replace(/\/$/, '')}`, `${iu.origin}/.well-known/oauth-authorization-server`, `${iu.origin}/.well-known/openid-configuration`]) {
    try { meta = await getJson(url); break; } catch { /* the next place */ }
  }
  meta ||= { authorization_endpoint: `${iu.origin}/authorize`, token_endpoint: `${iu.origin}/token`, registration_endpoint: `${iu.origin}/register` }; // the spec's defaults
  return { issuer, authorization_endpoint: meta.authorization_endpoint, token_endpoint: meta.token_endpoint, registration_endpoint: meta.registration_endpoint || '', scopes: prm?.scopes_supported || meta.scopes_supported || [], resource: prm?.resource || serverUrl };
}

export async function register(as, redirectUri) {
  if (!as.registration_endpoint) return null;
  const r = await fetch(as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ client_name: 'Comedy Harness', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`The sign-in server refused Comedy Harness (HTTP ${r.status}).`);
  const j = await r.json();
  return { client_id: j.client_id, client_secret: j.client_secret || '' };
}

// The sign-in page to open, and what to keep until the browser comes back.
export function authorizeUrl(as, client, redirectUri) {
  const verifier = b64url(crypto.randomBytes(48));
  const state = b64url(crypto.randomBytes(16));
  const url = new URL(as.authorization_endpoint);
  const q = { response_type: 'code', client_id: client.client_id, redirect_uri: redirectUri, code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', state, resource: as.resource };
  if (as.scopes?.length) q.scope = as.scopes.join(' ');
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  return { url: url.href, state, verifier };
}

async function tokenRequest(as, client, params) {
  const body = new URLSearchParams({ ...params, client_id: client.client_id, ...(client.client_secret ? { client_secret: client.client_secret } : {}), ...(as.resource ? { resource: as.resource } : {}) });
  const r = await fetch(as.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`The sign-in server answered ${r.status}${j.error ? `: ${j.error}${j.error_description ? ` (${j.error_description})` : ''}` : ''}.`);
  return { access_token: j.access_token, refresh_token: j.refresh_token || params.refresh_token || '', expires_at: j.expires_in ? Date.now() + Number(j.expires_in) * 1000 : 0, token_type: j.token_type || 'Bearer' };
}
export const exchangeCode = (as, client, code, verifier, redirectUri) => tokenRequest(as, client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri });
export const refresh = (as, client, refreshToken) => tokenRequest(as, client, { grant_type: 'refresh_token', refresh_token: refreshToken });

// One server's sign-in, over a store { get(key) → saved, set(key, saved) }. token(key) gives a valid access token
// (refreshed when it is about to end), or '' when there is none yet.
export function createOAuth(store, redirectUri) {
  const pending = new Map(); // state -> { key, as, client, verifier, at }
  const refreshing = new Map(); // key -> Promise<string>
  return {
    async start(key, serverUrl, resourceMetadata) {
      const saved = store.get(key) || {};
      const as = saved.as?.token_endpoint ? saved.as : await discover(serverUrl, resourceMetadata);
      const client = saved.client?.client_id ? saved.client : await register(as, redirectUri());
      if (!client?.client_id) throw new Error('This server has no way for Comedy Harness to register, and no client ID is set up for it.');
      store.set(key, { ...saved, as, client });
      const a = authorizeUrl(as, client, redirectUri());
      pending.set(a.state, { key, as, client, verifier: a.verifier, at: Date.now() });
      for (const [k, p] of pending) if (Date.now() - p.at > 15 * 60000) pending.delete(k);
      return a.url;
    },
    // The server a sign-in in progress belongs to (its state from the callback), without using it up: a sign-in the
    // user refused (error=access_denied) ends only that server's wait.
    keyFor: (state) => pending.get(state)?.key || '',
    async callback(state, code) {
      const p = pending.get(state);
      if (!p || Date.now() - p.at > 15 * 60000) {
        if (p) pending.delete(state);
        throw new Error('This sign-in is too old. Start it again.');
      }
      pending.delete(state);
      const tok = await exchangeCode(p.as, p.client, code, p.verifier, redirectUri());
      store.set(p.key, { ...(store.get(p.key) || {}), as: p.as, client: p.client, ...tok });
      return p.key;
    },
    async token(key) {
      const saved = store.get(key);
      if (!saved?.access_token) return '';
      if (saved.expires_at && saved.expires_at - Date.now() < 60000 && saved.refresh_token) {
        if (refreshing.has(key)) return refreshing.get(key);
        const task = (async () => {
          try {
            const tok = await refresh(saved.as, saved.client, saved.refresh_token);
            store.set(key, { ...(store.get(key) || saved), ...tok });
            return tok.access_token;
          } catch { return saved.access_token; }
        })();
        refreshing.set(key, task);
        try { return await task; } finally { if (refreshing.get(key) === task) refreshing.delete(key); }
      }
      return saved.access_token;
    },
    signOut(key) { const saved = store.get(key); if (saved) store.set(key, { as: saved.as, client: saved.client }); },
  };
}
