// Sanitized sharing (--sanitize): strip API keys, tokens, .env secrets, emails and local user paths from a
// transcript before it leaves this PC. Pure functions over strings and over a session object (deep, no mutation).
// Over-redaction is fine; a leaked key is not.

export const REDACTED = '[REDACTED]';

// Common API key and token shapes (fake or real, they all go): the providers and services the app itself takes a key for, too.
// The crash log and the support bundle use the same list (hideKeys).
const KEY_RES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:gsk|hf|r8|fw|npm|csk|xai|nvapi|pplx|tvly|dop_v1|shpat|GOCSPX|gl(?:pat|dt|rt|cbt|ptt|ft|soat|oas|agent))[_-][A-Za-z0-9_-]{14,}/g, // Groq, Hugging Face, Replicate, Fireworks, npm, Cerebras, xAI, NVIDIA, Perplexity, Tavily, DigitalOcean, Shopify, Google, GitLab
  /\b[srp]k_(?:live|test)_[A-Za-z0-9]{10,}/g, // Stripe
  /\bya29\.[A-Za-z0-9_-]{16,}/g, // Google sign-in
  /\b\d{8,10}:[A-Za-z0-9_-]{35}(?![\w-])/g, // Telegram
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g, // Anthropic
  /\bsk-(?:proj-|svcacct-|live-|test-)?[A-Za-z0-9_-]{8,}/g, // OpenAI and lookalikes
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g, // GitHub: ghp_, gho_, ghu_, ghs_, ghr_
  /\bgithub_pat_[A-Za-z0-9_]{16,}/g, // GitHub fine-grained
  /\bxox[baprs]-[A-Za-z0-9-]{8,}/g, // Slack
  /\bA(?:KIA|SIA)[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_-]{30,}/g, // Google API key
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

// https://me:password@host, "Authorization: Basic …", and password=… or token: … in small letters (with a digit in it: "token: see below" is none).
const URL_LOGIN_RE = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)[^\s@/]+(?=@)/gi;
const AUTH_RE = /(\bauthorization["']?\s*[:=]\s*["']?(?:basic|token|bearer|apikey|digest)\s+)[^\s"',;]+/gi;
const NAMED_RE = /(\b(?:[\w-]*[_-])?(?:password|passwd|passphrase|secret|token|api[_-]?key)\s*[=:]\s*["']?|--(?:password|passwd|token|api-key|secret)\s+["']?)(?=[^\s"'`,;&|)]*\d)[^\s"'`,;&|)[\]]{6,}/gi;
export function hideKeys(text, mark = REDACTED) {
  let s = String(text ?? '');
  for (const re of KEY_RES) s = s.replace(re, mark);
  return s.replace(AUTH_RE, (_m, a) => a + mark).replace(BEARER_RE, `Bearer ${mark}`).replace(URL_LOGIN_RE, (_m, a) => a + mark).replace(NAMED_RE, (_m, a) => a + mark);
}

export function sanitizeText(text) {
  let s = hideKeys(text);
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
