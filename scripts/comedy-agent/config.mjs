// Shared configuration for Comedy Agent (the pull request reviewer, auto-fixer, mention bot, and Model Switcher app).
// Stored per-machine at ~/.comedy-agent/config.json (override with COMEDY_AGENT_CONFIG) so switching a model in the
// Control App immediately applies to runs of the CLI and to self-hosted GitHub Actions runs on the same PC without editing
// repository files. Node built-ins only.
import fs from 'node:fs';
import { knownLanguage } from './language.mjs'; // (self-contained: the GitHub jobs run this folder alone)
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
// Strata (a model server of its own, OpenAI-style): its models are listed beside Ollama's as "strata/<model>".
export const DEFAULT_STRATA_URL = 'http://127.0.0.1:8080';
export const STRATA_PREFIX = 'strata/';
// A cloud model, asked with an API key saved in the app (keys.mjs, cloud.mjs): "cloud/<provider>/<model>".
export const CLOUD_PREFIX = 'cloud/';
export const DEFAULT_BOT_NAME = 'comedy-agent[bot]';
export const DEFAULT_BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';
export const DEFAULT_MENTION = '@comedy-agent';
export const DEFAULT_PORT = 17420;
// The app was called ComedyAgent, and comedyagent[bot] on GitHub, until 2026-12-23. Settings saved before that are read
// with the new names, so nobody has to change them by hand. Any other name is somebody's own and stays.
const OLD_BOT_NAME = /^comedyagent\[bot\]$/i;
const OLD_BOT_EMAIL = /^(\d+\+)?comedyagent\[bot\](?=@users\.noreply\.github\.com$)/i;
const OLD_MENTION = /^@comedyagent$/i;

export const VALID_REVIEW_MODES = ['hybrid', 'deep', 'automated'];
export const VALID_THINKING_MODES = ['auto', 'on', 'off'];
export const VALID_REVIEW_TOOLS = ['auto', 'on', 'off'];
export const DEFAULT_STRATA_WAIT_MS = 10 * 60 * 1000;

export const DEFAULT_CONFIG = Object.freeze({
  ollamaUrl: DEFAULT_OLLAMA_URL,
  strataUrl: DEFAULT_STRATA_URL,
  // Start Strata when a review needs a Strata model and it isn't running (strata.mjs), with this saved profile
  // ('' = the profile that serves strataUrl's port).
  strataAutoStart: true,
  // Also start Strata automatically in the background at sign-in after reboot, configured by the
  // Comedy Agent service installer (Windows Scheduled Task AtLogOn, macOS LaunchAgent, Linux systemd --user).
  strataStartOnBoot: true,
  strataProfile: '',
  strataWaitMs: DEFAULT_STRATA_WAIT_MS,
  // A username per model ({ "qwen3.5:4b": "comedy-4b" }): what GitHub shows instead of the model's full name. Two
  // models never share one.
  usernames: Object.freeze({}),
  models: Object.freeze({
    default: '',
    reviewer: '',
    verifier: '',
    fixer: '',
  }),
  // What is known about the cloud models the roles use (context, what they can do, the provider's name), so a job on
  // GitHub needs no list of providers. The API keys are in keys.json next to this file, never in here.
  cloudModels: Object.freeze({}),
  reviewMode: 'hybrid',
  reviewTools: 'auto',
  thinking: 'auto',
  autoFix: true,
  numCtx: 0,
  temperature: 0.1,
  timeoutMs: 300000,
  botName: DEFAULT_BOT_NAME,
  botEmail: DEFAULT_BOT_EMAIL,
  mentionHandle: DEFAULT_MENTION,
  port: DEFAULT_PORT,
  runnerDir: '',
  // The app's language ('' = Comedy Harness's, else this PC's; language.mjs).
  language: '',
});

let tmpCounter = 0;

export function defaultConfigPath(env = process.env) {
  const custom = String(env.COMEDY_AGENT_CONFIG || '').trim();
  if (custom) return path.resolve(custom);
  return path.join(os.homedir(), '.comedy-agent', 'config.json');
}

// What stops Comedy Agent goes to logs/crash.log beside its settings, written like the app's own crash log. (Comedy Agent also runs
// without the rest of Comedy Harness around it; then there is none.)
export async function crashLog(part) {
  try {
    const log = await import(new URL('../../lib/crashlog.js', import.meta.url)); log.watchCrashes({ dir: path.join(path.dirname(defaultConfigPath()), 'logs'), part }); return log.noteCrash;
  } catch { return () => ''; }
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

// ------------------------------------------------------------------------------------------------ model usernames
// A username: letters, digits, ".", "_" and "-", starting with a letter or digit, up to 39 characters (like
// "comedy-4b" or "comedymini"). An "@" in front is dropped.
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/;
export function cleanUsername(v) {
  const s = String(v ?? '').trim().replace(/^@/, '');
  return USERNAME_RE.test(s) ? s : '';
}
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// The usernames kept: valid ones only, and the first model to have a name keeps it (case doesn't matter).
export function cleanUsernames(raw) {
  const out = {};
  const taken = new Set();
  for (const [model, name] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 200)) {
    const m = cleanModelName(model); const u = cleanUsername(name);
    if (!m || BAD_KEYS.has(m) || !u || taken.has(u.toLowerCase())) continue;
    taken.add(u.toLowerCase()); out[m] = u;
  }
  return out;
}
// The other model that already has this username ('' when it is free).
export function usernameOwner(usernames, model, name) {
  const want = String(name || '').toLowerCase();
  if (!want) return '';
  return Object.entries(usernames || {}).find(([m, u]) => m !== model && String(u).toLowerCase() === want)?.[0] || '';
}
// What GitHub shows for a model: its username, else its full name.
export function displayModel(config, model) {
  const m = String(model || '');
  const map = config?.usernames;
  return (m && map && Object.hasOwn(map, m) && map[m]) || m;
}
// The model a username (or a model name) stands for: lets COMEDY_AGENT_MODEL=comedy-4b pick qwen3.5:4b.
export function modelForName(config, name) {
  const want = String(name || '').trim();
  if (!want) return '';
  const hit = Object.entries(config?.usernames || {}).find(([, u]) => u.toLowerCase() === want.replace(/^@/, '').toLowerCase());
  return hit ? hit[0] : want;
}
// Which server runs a model ("Strata", "Ollama" or a cloud provider's name).
export const isStrataModel = (model) => String(model || '').startsWith(STRATA_PREFIX);
export const isCloudModel = (model) => String(model || '').startsWith(CLOUD_PREFIX);
export function cloudParts(model) {
  const m = /^cloud\/([a-z0-9][a-z0-9-]{0,60})\/(\S+)$/.exec(String(model || ''));
  return m ? { provider: m[1], model: m[2] } : null;
}
export function modelServer(model, config = null) {
  if (isCloudModel(model)) {
    const cm = config?.cloudModels;
    return (cm && Object.hasOwn(cm, model) && cm[model]?.provider) || cloudParts(model)?.provider || 'the cloud';
  }
  return isStrataModel(model) ? 'Strata' : 'Ollama';
}
// The same for "via ..." on GitHub: Strata or the provider, and '' for the main model server, which is the usual case.
export const viaName = (model, config = null) => { const server = modelServer(model, config); return server === 'Ollama' ? '' : server; };
function cleanCloudModels(raw, used) {
  const out = {};
  for (const [name, v] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (!cloudParts(name) || !used.includes(name) || !v || typeof v !== 'object') continue;
    out[name] = {
      provider: String(v.provider || cloudParts(name).provider).replace(/[\r\n`<>]+/g, ' ').trim().slice(0, 80),
      contextLength: Math.round(parseNum(v.contextLength, 0, 0, 100000000)), maxOut: Math.round(parseNum(v.maxOut, 0, 0, 10000000)),
      capabilities: (Array.isArray(v.capabilities) ? v.capabilities : []).filter((c) => /^[a-z]{1,20}$/.test(c)).slice(0, 10),
      ...(v.echo ? { echo: true } : {}),
    };
  }
  return out;
}
// Every model name in a text (a warning, a progress line) replaced by its username, longest names first.
export function hideModelNames(config, text) {
  let t = String(text ?? '');
  for (const [m, u] of Object.entries(config?.usernames || {}).sort((a, b) => b[0].length - a[0].length)) if (m && u) t = t.split(m).join(u);
  return t;
}
// Why something didn't work, for a comment or a job on GitHub. Whoever reads it there isn't at the PC the bot runs on, so what the
// app and the terminal call "this PC" is the runner. Only for the bot's own reasons: what a finding quotes from the code stays.
export const forGitHub = (text) => String(text ?? '').replace(/\bthis PC\b/g, 'the runner').replace(/\bThis PC\b/g, 'The runner');

function cleanServerUrl(raw, fallback) {
  if (raw === '' || raw === null) return '';
  if (raw === undefined) return fallback;
  try { return normalizeOllamaUrl(raw); } catch { return fallback; }
}

function parseReviewTools(v, fallback = DEFAULT_CONFIG.reviewTools) {
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  const s = String(v ?? '').trim().toLowerCase();
  if (VALID_REVIEW_TOOLS.includes(s)) return s;
  if (['1', 'true', 'yes'].includes(s)) return 'on';
  if (['0', 'false', 'no'].includes(s)) return 'off';
  return fallback;
}

function cleanRunnerDir(v) {
  return String(v ?? '').replace(/[\r\n\0]+/g, '').trim().slice(0, 500);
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
  const reviewTools = parseReviewTools(src.reviewTools, DEFAULT_CONFIG.reviewTools);
  const thinking = VALID_THINKING_MODES.includes(src.thinking) ? src.thinking : DEFAULT_CONFIG.thinking;
  const mentionRaw = String(src.mentionHandle || DEFAULT_MENTION).trim();
  const mentionHandle = mentionRaw ? (mentionRaw.startsWith('@') ? mentionRaw : `@${mentionRaw}`) : DEFAULT_MENTION;
  const models = { default: cleanModelName(m.default), reviewer: cleanModelName(m.reviewer), verifier: cleanModelName(m.verifier), fixer: cleanModelName(m.fixer) };
  return {
    ollamaUrl,
    strataUrl: cleanServerUrl(src.strataUrl, DEFAULT_STRATA_URL),
    strataAutoStart: parseBool(src.strataAutoStart, DEFAULT_CONFIG.strataAutoStart),
    strataStartOnBoot: parseBool(src.strataStartOnBoot, DEFAULT_CONFIG.strataStartOnBoot),
    strataProfile: /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(String(src.strataProfile || '').trim()) ? String(src.strataProfile).trim() : '',
    strataWaitMs: Math.round(parseNum(src.strataWaitMs, DEFAULT_CONFIG.strataWaitMs, 10000, 3600000)),
    usernames: cleanUsernames(src.usernames),
    models,
    cloudModels: cleanCloudModels(src.cloudModels, Object.values(models)),
    reviewMode,
    reviewTools,
    thinking,
    autoFix: parseBool(src.autoFix, DEFAULT_CONFIG.autoFix),
    numCtx: Math.round(parseNum(src.numCtx, DEFAULT_CONFIG.numCtx, 0, 1048576)),
    temperature: parseNum(src.temperature, DEFAULT_CONFIG.temperature, 0, 2),
    timeoutMs: Math.round(parseNum(src.timeoutMs, DEFAULT_CONFIG.timeoutMs, 5000, 3600000)),
    botName: String(src.botName || DEFAULT_BOT_NAME).trim().slice(0, 120).replace(OLD_BOT_NAME, DEFAULT_BOT_NAME) || DEFAULT_BOT_NAME,
    botEmail: String(src.botEmail || DEFAULT_BOT_EMAIL).trim().slice(0, 200).replace(OLD_BOT_EMAIL, `$1${DEFAULT_BOT_NAME}`) || DEFAULT_BOT_EMAIL,
    mentionHandle: mentionHandle.slice(0, 80).replace(OLD_MENTION, DEFAULT_MENTION),
    port: Math.round(parseNum(src.port, DEFAULT_PORT, 1024, 65535)),
    runnerDir: cleanRunnerDir(src.runnerDir),
    language: knownLanguage(src.language),
  };
}

export function readFileConfig({ configPath, env = process.env } = {}) {
  const file = configPath ? path.resolve(configPath) : defaultConfigPath(env);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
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
  if (env.COMEDY_AGENT_STRATA_URL !== undefined) base.strataUrl = cleanServerUrl(env.COMEDY_AGENT_STRATA_URL.trim(), base.strataUrl);
  if (env.COMEDY_AGENT_STRATA_AUTO_START !== undefined && env.COMEDY_AGENT_STRATA_AUTO_START !== '') {
    base.strataAutoStart = parseBool(env.COMEDY_AGENT_STRATA_AUTO_START, base.strataAutoStart);
  }
  if (env.COMEDY_AGENT_STRATA_START_ON_BOOT !== undefined && env.COMEDY_AGENT_STRATA_START_ON_BOOT !== '') {
    base.strataStartOnBoot = parseBool(env.COMEDY_AGENT_STRATA_START_ON_BOOT, base.strataStartOnBoot);
  }
  if (env.COMEDY_AGENT_STRATA_PROFILE?.trim() && /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(env.COMEDY_AGENT_STRATA_PROFILE.trim())) {
    base.strataProfile = env.COMEDY_AGENT_STRATA_PROFILE.trim();
  }
  if (env.COMEDY_AGENT_STRATA_WAIT_MS !== undefined && env.COMEDY_AGENT_STRATA_WAIT_MS !== '') {
    base.strataWaitMs = Math.round(parseNum(env.COMEDY_AGENT_STRATA_WAIT_MS, base.strataWaitMs, 10000, 3600000));
  }
  const envDefaultModel = env.COMEDY_AGENT_MODEL || env.LLM_MODEL || '';
  if (envDefaultModel.trim()) base.models.default = cleanModelName(envDefaultModel);
  if (env.COMEDY_AGENT_REVIEWER_MODEL?.trim()) base.models.reviewer = cleanModelName(env.COMEDY_AGENT_REVIEWER_MODEL);
  if (env.COMEDY_AGENT_VERIFIER_MODEL?.trim()) base.models.verifier = cleanModelName(env.COMEDY_AGENT_VERIFIER_MODEL);
  if (env.COMEDY_AGENT_FIXER_MODEL?.trim()) base.models.fixer = cleanModelName(env.COMEDY_AGENT_FIXER_MODEL);
  if (VALID_REVIEW_MODES.includes(env.COMEDY_AGENT_REVIEW_MODE)) base.reviewMode = env.COMEDY_AGENT_REVIEW_MODE;
  if (env.COMEDY_AGENT_REVIEW_TOOLS !== undefined && env.COMEDY_AGENT_REVIEW_TOOLS !== '') {
    base.reviewTools = parseReviewTools(env.COMEDY_AGENT_REVIEW_TOOLS, base.reviewTools);
  }
  if (VALID_THINKING_MODES.includes(env.COMEDY_AGENT_THINKING)) base.thinking = env.COMEDY_AGENT_THINKING;
  if (env.COMEDY_AGENT_AUTO_FIX !== undefined && env.COMEDY_AGENT_AUTO_FIX !== '') {
    base.autoFix = parseBool(env.COMEDY_AGENT_AUTO_FIX, base.autoFix);
  }
  if (env.COMEDY_AGENT_NUM_CTX !== undefined && env.COMEDY_AGENT_NUM_CTX !== '') {
    base.numCtx = Math.round(parseNum(env.COMEDY_AGENT_NUM_CTX, base.numCtx, 0, 1048576));
  }
  if (env.COMEDY_AGENT_TEMPERATURE !== undefined && env.COMEDY_AGENT_TEMPERATURE !== '') {
    base.temperature = parseNum(env.COMEDY_AGENT_TEMPERATURE, base.temperature, 0, 2);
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
  if (env.COMEDY_AGENT_RUNNER_DIR !== undefined && env.COMEDY_AGENT_RUNNER_DIR.trim()) {
    base.runnerDir = cleanRunnerDir(env.COMEDY_AGENT_RUNNER_DIR);
  }
  return base;
}

export function saveConfig(patch = {}, { configPath, env = process.env } = {}) {
  const file = configPath ? path.resolve(configPath) : defaultConfigPath(env);
  const prev = readFileConfig({ configPath: file, env });
  // Usernames: { model: 'name' } sets one, { model: '' } takes it away. A name that isn't valid, or that another model
  // already has, is refused in words (nothing is saved).
  const usernames = { ...prev.usernames };
  if (patch.usernames && typeof patch.usernames === 'object') {
    for (const [model, raw] of Object.entries(patch.usernames)) {
      const m = cleanModelName(model);
      if (!m || BAD_KEYS.has(m)) continue;
      const wanted = String(raw ?? '').trim().replace(/^@/, '');
      if (!wanted) { delete usernames[m]; continue; }
      const name = cleanUsername(wanted);
      if (!name) throw new Error(`"${wanted.slice(0, 60)}" can't be a username: use letters, digits, ".", "_" or "-" (up to 39, starting with a letter or digit).`);
      const owner = usernameOwner(usernames, m, name);
      if (owner) throw new Error(`"${name}" is already the username of ${owner}. Two models can't share a username.`);
      usernames[m] = name;
    }
  }
  const merged = sanitizeConfig({
    ...prev,
    ...patch,
    usernames,
    models: {
      ...prev.models,
      ...(patch.models && typeof patch.models === 'object' ? patch.models : {}),
    },
    cloudModels: { ...prev.cloudModels, ...(patch.cloudModels && typeof patch.cloudModels === 'object' ? patch.cloudModels : {}) },
  });
  // Validate explicit ollamaUrl updates strictly so invalid URLs raise an error to callers/UI.
  if (patch.ollamaUrl !== undefined) {
    merged.ollamaUrl = normalizeOllamaUrl(patch.ollamaUrl);
  }
  if (patch.strataUrl !== undefined && String(patch.strataUrl).trim()) merged.strataUrl = normalizeOllamaUrl(patch.strataUrl);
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

export function resetConfig({ configPath, env = process.env, keepIdentity = false, keepUsernames = false } = {}) {
  const file = configPath ? path.resolve(configPath) : defaultConfigPath(env);
  const prev = readFileConfig({ configPath: file, env });
  const fresh = sanitizeConfig({
    ...DEFAULT_CONFIG,
    ...(keepIdentity ? { botName: prev.botName, botEmail: prev.botEmail, mentionHandle: prev.mentionHandle } : {}),
    ...(keepUsernames ? { usernames: prev.usernames } : {}),
  });
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(fresh, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* best-effort cleanup */ }
    throw err;
  }
  return { config: fresh, path: file };
}
