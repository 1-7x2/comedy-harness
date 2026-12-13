// Shared configuration for ComedyAgent (local Ollama PR reviewer, auto-fixer, mention bot, and Model Switcher app).
// Stored per-machine at ~/.comedy-agent/config.json (override with COMEDY_AGENT_CONFIG) so switching a model in the
// Control App immediately applies to local CLI runs and self-hosted GitHub Actions runs on the same PC without editing
// repository files. Node built-ins only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
export const DEFAULT_BOT_NAME = 'ComedyAgent[bot]';
export const DEFAULT_BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';
export const DEFAULT_MENTION = '@ComedyAgent';
export const DEFAULT_PORT = 17420;

export const VALID_REVIEW_MODES = ['hybrid', 'deep', 'automated'];
export const VALID_THINKING_MODES = ['auto', 'on', 'off'];

export const DEFAULT_CONFIG = Object.freeze({
  ollamaUrl: DEFAULT_OLLAMA_URL,
  models: Object.freeze({
    default: '',
    reviewer: '',
    verifier: '',
    fixer: '',
  }),
  reviewMode: 'hybrid',
  thinking: 'auto',
  autoFix: true,
  numCtx: 0,
  temperature: 0.1,
  timeoutMs: 300000,
  botName: DEFAULT_BOT_NAME,
  botEmail: DEFAULT_BOT_EMAIL,
  mentionHandle: DEFAULT_MENTION,
  port: DEFAULT_PORT,
});

let tmpCounter = 0;

export function defaultConfigPath(env = process.env) {
  const custom = String(env.COMEDY_AGENT_CONFIG || '').trim();
  if (custom) return path.resolve(custom);
  return path.join(os.homedir(), '.comedy-agent', 'config.json');
}

export function normalizeOllamaUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return DEFAULT_OLLAMA_URL;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) s = `http://${s}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error(`Invalid Ollama URL: ${raw}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error(`Ollama URL must use http:// or https:// (got ${u.protocol})`);
  }
  // Strip OpenAI-compatible or Ollama API suffixes if someone supplied LLM_BASE_URL like http://localhost:11434/v1/chat/completions
  let p = u.pathname.replace(/\/+$/, '');
  p = p.replace(/\/v1\/chat\/completions$/i, '')
    .replace(/\/v1\/models$/i, '')
    .replace(/\/v1$/i, '')
    .replace(/\/api\/chat$/i, '')
    .replace(/\/api\/tags$/i, '')
    .replace(/\/api$/i, '');
  u.pathname = p || '/';
  u.search = '';
  u.hash = '';
  return u.toString().replace(/\/+$/, '');
}

export function isExplicitOpenAICompatUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return false;
  return /\/v1(?:\/chat\/completions)?\/?$/i.test(s) && !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):11434\b/i.test(s);
}

function parseBool(v, fallback) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return fallback;
}

function parseNum(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanModelName(v) {
  return String(v ?? '').trim().slice(0, 200);
}

export function sanitizeConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const m = src.models && typeof src.models === 'object' ? src.models : {};
  let ollamaUrl = DEFAULT_OLLAMA_URL;
  try {
    ollamaUrl = normalizeOllamaUrl(src.ollamaUrl);
  } catch {
    ollamaUrl = DEFAULT_OLLAMA_URL;
  }
  const reviewMode = VALID_REVIEW_MODES.includes(src.reviewMode) ? src.reviewMode : DEFAULT_CONFIG.reviewMode;
  const thinking = VALID_THINKING_MODES.includes(src.thinking) ? src.thinking : DEFAULT_CONFIG.thinking;
  const mentionRaw = String(src.mentionHandle || DEFAULT_MENTION).trim();
  const mentionHandle = mentionRaw ? (mentionRaw.startsWith('@') ? mentionRaw : `@${mentionRaw}`) : DEFAULT_MENTION;
  return {
    ollamaUrl,
    models: {
      default: cleanModelName(m.default),
      reviewer: cleanModelName(m.reviewer),
      verifier: cleanModelName(m.verifier),
      fixer: cleanModelName(m.fixer),
    },
    reviewMode,
    thinking,
    autoFix: parseBool(src.autoFix, DEFAULT_CONFIG.autoFix),
    numCtx: Math.round(parseNum(src.numCtx, DEFAULT_CONFIG.numCtx, 0, 1048576)),
    temperature: parseNum(src.temperature, DEFAULT_CONFIG.temperature, 0, 2),
    timeoutMs: Math.round(parseNum(src.timeoutMs, DEFAULT_CONFIG.timeoutMs, 5000, 3600000)),
    botName: String(src.botName || DEFAULT_BOT_NAME).trim().slice(0, 120) || DEFAULT_BOT_NAME,
    botEmail: String(src.botEmail || DEFAULT_BOT_EMAIL).trim().slice(0, 200) || DEFAULT_BOT_EMAIL,
    mentionHandle: mentionHandle.slice(0, 80),
    port: Math.round(parseNum(src.port, DEFAULT_PORT, 1024, 65535)),
  };
}

export function readFileConfig({ configPath, env = process.env } = {}) {
  const file = configPath ? path.resolve(configPath) : defaultConfigPath(env);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return sanitizeConfig(parsed);
  } catch {
    return sanitizeConfig(DEFAULT_CONFIG);
  }
}

export function loadConfig({ configPath, env = process.env } = {}) {
  const base = readFileConfig({ configPath, env });
  const envUrl = env.COMEDY_AGENT_OLLAMA_URL || env.OLLAMA_HOST || env.LLM_BASE_URL || '';
  if (envUrl.trim()) {
    try { base.ollamaUrl = normalizeOllamaUrl(envUrl); } catch { /* keep saved URL */ }
  }
  const envDefaultModel = env.COMEDY_AGENT_MODEL || env.LLM_MODEL || '';
  if (envDefaultModel.trim()) base.models.default = cleanModelName(envDefaultModel);
  if (env.COMEDY_AGENT_REVIEWER_MODEL?.trim()) base.models.reviewer = cleanModelName(env.COMEDY_AGENT_REVIEWER_MODEL);
  if (env.COMEDY_AGENT_VERIFIER_MODEL?.trim()) base.models.verifier = cleanModelName(env.COMEDY_AGENT_VERIFIER_MODEL);
  if (env.COMEDY_AGENT_FIXER_MODEL?.trim()) base.models.fixer = cleanModelName(env.COMEDY_AGENT_FIXER_MODEL);
  if (VALID_REVIEW_MODES.includes(env.COMEDY_AGENT_REVIEW_MODE)) base.reviewMode = env.COMEDY_AGENT_REVIEW_MODE;
  if (VALID_THINKING_MODES.includes(env.COMEDY_AGENT_THINKING)) base.thinking = env.COMEDY_AGENT_THINKING;
  if (env.COMEDY_AGENT_AUTO_FIX !== undefined && env.COMEDY_AGENT_AUTO_FIX !== '') {
    base.autoFix = parseBool(env.COMEDY_AGENT_AUTO_FIX, base.autoFix);
  }
  if (env.COMEDY_AGENT_NUM_CTX !== undefined && env.COMEDY_AGENT_NUM_CTX !== '') {
    base.numCtx = Math.round(parseNum(env.COMEDY_AGENT_NUM_CTX, base.numCtx, 0, 1048576));
  }
  if (env.COMEDY_AGENT_TIMEOUT_MS !== undefined && env.COMEDY_AGENT_TIMEOUT_MS !== '') {
    base.timeoutMs = Math.round(parseNum(env.COMEDY_AGENT_TIMEOUT_MS, base.timeoutMs, 5000, 3600000));
  }
  const envBotName = env.COMEDY_AGENT_BOT_NAME || env.BOT_NAME || '';
  if (envBotName.trim()) base.botName = envBotName.trim().slice(0, 120);
  const envBotEmail = env.COMEDY_AGENT_BOT_EMAIL || env.BOT_EMAIL || '';
  if (envBotEmail.trim()) base.botEmail = envBotEmail.trim().slice(0, 200);
  if (env.COMEDY_AGENT_MENTION?.trim()) {
    const m = env.COMEDY_AGENT_MENTION.trim();
    base.mentionHandle = (m.startsWith('@') ? m : `@${m}`).slice(0, 80);
  }
  if (env.COMEDY_AGENT_PORT !== undefined && env.COMEDY_AGENT_PORT !== '') {
    base.port = Math.round(parseNum(env.COMEDY_AGENT_PORT, base.port, 1024, 65535));
  }
  return base;
}

export function saveConfig(patch = {}, { configPath, env = process.env } = {}) {
  const file = configPath ? path.resolve(configPath) : defaultConfigPath(env);
  const prev = readFileConfig({ configPath: file, env });
  const merged = sanitizeConfig({
    ...prev,
    ...patch,
    models: {
      ...prev.models,
      ...(patch.models && typeof patch.models === 'object' ? patch.models : {}),
    },
  });
  // Validate explicit ollamaUrl updates strictly so invalid URLs raise an error to callers/UI.
  if (patch.ollamaUrl !== undefined) {
    merged.ollamaUrl = normalizeOllamaUrl(patch.ollamaUrl);
  }
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* best-effort cleanup */ }
    throw err;
  }
  return { config: merged, path: file };
}
