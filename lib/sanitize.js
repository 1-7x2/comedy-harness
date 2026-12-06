// Sanitized sharing (--sanitize): strip API keys, tokens, .env secrets, emails and local user paths from a
// transcript before it leaves this PC. Pure functions over strings and over a session object (deep, no mutation).
// Over-redaction is fine; a leaked key is not.

export const REDACTED = '[REDACTED]';

// Common API key and token shapes (fake or real, they all go).
const KEY_RES = [
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g, // Anthropic
  /\bsk-(?:proj-|svcacct-|live-|test-)?[A-Za-z0-9_-]{8,}/g, // OpenAI and lookalikes
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g, // GitHub: ghp_, gho_, ghu_, ghs_, ghr_
  /\bgithub_pat_[A-Za-z0-9_]{16,}/g, // GitHub fine-grained
  /\bxox[baprs]-[A-Za-z0-9-]{8,}/g, // Slack
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API key
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
];
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
// A name that says "secret": API_KEY, DB_PASSWORD, AUTH_TOKEN, apiKey, clientSecret... (MONKEY is not one).
const secretName = (name) => ENV_SECRET_RE.test(String(name).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase());
const ENV_SECRET_RE = /(^|_)(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIALS?|AUTH|PRIVATE)(_|$)/;
// .env-style assignments: NAME=value, NAME="value with spaces", NAME='value'.
const ENV_RE = /(^|[\s;&|"'`(,])([A-Z][A-Z0-9_]*)[ \t]*=[ \t]*("[^"\n]*"|'[^'\n]*'|[^\s;&|"'`(),]+)/g;
// JSON-style assignments: "apiKey": "..." (tool args in a transcript).
const JSON_SECRET_RE = /"([^"\n]+)"\s*:\s*"[^"\n]*"/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Local user paths: C:\Users\<name>, /Users/<name>, /home/<name> (also JSON-escaped backslashes) -> ~
const WIN_HOME_RE = /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'<>:|]+/g;
const NIX_HOME_RE = /\/(?:Users|home)\/[^/\s"'<>:|]+/g;

export function sanitizeText(text) {
  let s = String(text ?? '');
  for (const re of KEY_RES) s = s.replace(re, REDACTED);
  s = s.replace(BEARER_RE, `Bearer ${REDACTED}`);
  s = s.replace(JSON_SECRET_RE, (m, name) => (secretName(name) ? `"${name}":"${REDACTED}"` : m));
  s = s.replace(ENV_RE, (m, pre, name) => (secretName(name) ? `${pre}${name}=${REDACTED}` : m));
  s = s.replace(EMAIL_RE, '[EMAIL]');
  s = s.replace(WIN_HOME_RE, '~');
  s = s.replace(NIX_HOME_RE, '~');
  return s;
}

// A whole session (or export bundle), deep: every string sanitized, secret-looking keys redacted outright.
// The input is never changed; numbers, booleans and null pass through.
export function sanitizeSession(value) {
  if (typeof value === 'string') return sanitizeText(value);
  if (Array.isArray(value)) return value.map(sanitizeSession);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = typeof v === 'string' && v && secretName(k) ? REDACTED : sanitizeSession(v);
    return out;
  }
  return value;
}
