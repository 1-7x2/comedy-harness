// Unified workspace trust gate (Step 38).
// First time a folder is used, project-sourced things (.mcp.json servers, .comedy/hooks.json, project extensions,
// skill !`cmd` lines, .comedy/launch.json, project COMEDY.md/AGENTS.md rules) do not load until the user
// trusts the folder.
//
// States:
//   'trusted'    persisted in DATA/trust.json; project configs load (existing per-item approvals still apply)
//   'session'    in-memory only for this run; project configs load until restart
//   'restricted' read-only mode (no project configs loaded/executed, no file writes or commands in this folder)
//   'untrusted'  unknown folder not yet decided; no project configs loaded/executed, prompts user
//
// Compatibility migration: folders already in settings.projects or where the user already approved project items
// (hooksTrusted, extensionsTrusted, mcpTrusted matching .mcp.json) automatically count as trusted on migration.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { configKey, splitCommandLine, slugOf } from './mcpservers.js';
import { SHELL_LINE } from './skills.js';

export const TRUST_STATES = ['trusted', 'session', 'restricted', 'untrusted'];

export function normalizeTrustPath(ws) {
  if (!ws || typeof ws !== 'string') return '';
  const trimmed = ws.trim();
  if (!trimmed || /^(ssh|wsl|docker|devcontainer):\/\//i.test(trimmed)) return '';
  return path.resolve(trimmed).replace(/[\\/]+$/, '').toLowerCase();
}

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

// Compute the configKey hashes of any servers in <ws>/.mcp.json (mirrors lib/mcpservers.js) so existing
// settings.customizations.mcpTrusted approvals migrate seamlessly without re-prompting.
function workspaceMcpKeys(ws) {
  const file = path.join(ws, '.mcp.json');
  const raw = readJsonSafe(file);
  if (!raw || typeof raw !== 'object') return [];
  const named = raw.mcpServers || raw.servers || raw.mcp;
  const map = named || raw;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  const wsNorm = normalizeTrustPath(ws);
  const out = [];
  for (const [name, cfg] of Object.entries(map)) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
    const url = cfg.url || cfg.serverUrl || cfg.httpUrl || (/^(https?|wss?):\/\//i.test(String(cfg.command || '')) ? cfg.command : '');
    const type = String(cfg.type || cfg.transport || '').toLowerCase();
    let command = ''; let args = [];
    if (!url) {
      if (Array.isArray(cfg.args)) { command = String(cfg.command || ''); args = cfg.args.map(String); }
      else [command = '', ...args] = splitCommandLine(cfg.command || '');
    }
    const kind = url ? (/^wss?:\/\//i.test(url) || type === 'ws' || type === 'websocket' ? 'ws' : type === 'sse' || (!type && /\/sse\/?(\?|$)/i.test(url)) ? 'sse' : 'http') : 'stdio';
    const c = {
      source: 'workspace',
      ws: wsNorm,
      name: String(name),
      slug: slugOf(name),
      kind,
      command,
      args,
      url: url || '',
      env: cfg.env && typeof cfg.env === 'object' ? cfg.env : {},
      headers: cfg.headers && typeof cfg.headers === 'object' ? cfg.headers : {},
      cwd: cfg.cwd ? String(cfg.cwd) : '',
    };
    out.push({ name: c.name, key: configKey(c) });
  }
  return out;
}

// Extract project root from an approved file path key ("<absPath>#<sha1>").
function projectRootFromApprovalKey(entry) {
  const s = String(entry || '');
  const idx = s.lastIndexOf('#');
  const filePath = idx > 0 ? s.slice(0, idx) : s;
  if (!filePath) return '';
  const norm = filePath.replace(/\\/g, '/');
  for (const marker of ['/.comedy/', '/.agents/']) {
    const pos = norm.toLowerCase().indexOf(marker);
    if (pos > 0) return path.resolve(filePath.slice(0, pos));
  }
  return '';
}

// Inspect what project-sourced executable/config items exist in a folder (for UI Trust Dialog & CLI prompt).
export function inspectWorkspaceItems(ws) {
  const empty = { mcpServers: [], hooks: false, extensions: [], skillShellCommands: [], launchConfig: false, rules: [], any: false };
  if (!ws || /^(ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return empty;
  const root = path.resolve(String(ws));
  if (!fs.existsSync(root)) return empty;

  const mcpServers = workspaceMcpKeys(root).map((x) => x.name);
  const hooks = fs.existsSync(path.join(root, '.comedy', 'hooks.json'));
  const launchConfig = fs.existsSync(path.join(root, '.comedy', 'launch.json'));

  const extensions = [];
  const extDir = path.join(root, '.comedy', 'extensions');
  try {
    if (fs.existsSync(extDir)) {
      for (const e of fs.readdirSync(extDir, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
        if (e.isFile() && /\.mjs$/i.test(e.name)) extensions.push(e.name.replace(/\.mjs$/i, ''));
        else if (e.isDirectory() && fs.existsSync(path.join(extDir, e.name, 'index.mjs'))) extensions.push(e.name);
      }
    }
  } catch { /* unreadable */ }

  const skillShellCommands = [];
  for (const rel of ['.agents/skills', '.comedy/skills']) {
    const dir = path.join(root, rel);
    try {
      if (!fs.existsSync(dir)) continue;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const sf = path.join(dir, e.name, 'SKILL.md');
        if (!fs.existsSync(sf)) continue;
        const body = fs.readFileSync(sf, 'utf8');
        if (new RegExp(SHELL_LINE.source).test(body)) skillShellCommands.push(e.name);
      }
    } catch { /* skip */ }
  }

  const rules = [];
  for (const rel of ['COMEDY.md', 'AGENTS.md', '.comedy/COMEDY.md', 'COMEDY.local.md', 'AGENTS.local.md']) {
    if (fs.existsSync(path.join(root, rel))) rules.push(rel);
  }
  for (const rel of ['.agents/rules', '.comedy/rules']) {
    const dir = path.join(root, rel);
    try {
      if (!fs.existsSync(dir)) continue;
      const files = fs.readdirSync(dir).filter((f) => /\.md$/i.test(f));
      for (const f of files) rules.push(`${rel}/${f}`);
    } catch { /* skip */ }
  }

  const any = mcpServers.length > 0 || hooks || extensions.length > 0 || skillShellCommands.length > 0 || launchConfig || rules.length > 0;
  return { mcpServers, hooks, extensions, skillShellCommands, launchConfig, rules, any };
}

export function createTrustStore({ dataDir, getSettings = () => ({}) } = {}) {
  const file = dataDir ? path.join(dataDir, 'trust.json') : '';
  const sessionStates = new Map(); // normKey -> { path, state: 'session'|'restricted', updatedAt, source }
  let loaded = null; // { version, migrated, folders: { [normKey]: { path, state, updatedAt, source } } }
  // Read again when the app or a terminal wrote it: a folder restricted in one was trusted again after the next change in the other.
  let stamp = ''; const stampNow = () => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };

  function load() {
    const at = file ? stampNow() : ''; if (loaded && at === stamp) return loaded; stamp = at;
    const raw = file ? readJsonSafe(file) : null;
    const folders = {};
    if (raw?.folders && typeof raw.folders === 'object') {
      for (const [k, v] of Object.entries(raw.folders)) {
        if (!v || typeof v !== 'object') continue;
        if (!['trusted', 'restricted'].includes(v.state)) continue;
        const nk = normalizeTrustPath(v.path || k);
        if (nk) folders[nk] = { path: v.path || k, state: v.state, updatedAt: Number(v.updatedAt) || 0, source: String(v.source || 'user') };
      }
    }
    const revoked = {};
    if (raw?.revoked && typeof raw.revoked === 'object') {
      for (const [k, v] of Object.entries(raw.revoked)) {
        const nk = normalizeTrustPath(k);
        if (nk) revoked[nk] = Number(v) || 0;
      }
    }
    loaded = { version: 1, migrated: !!raw?.migrated, folders, ...(Object.keys(revoked).length ? { revoked } : {}) };
    return loaded;
  }

  function save() {
    if (!file) return;
    const data = loaded; // (what was just changed)
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, file); stamp = stampNow();
    } catch { /* read-only data dir */ }
  }

  function migrate(settings = getSettings()) {
    const data = load();
    if (!settings || typeof settings !== 'object') return false;
    let changed = false;
    const addMigrated = (folderPath, source) => {
      const k = normalizeTrustPath(folderPath);
      if (!k || data.folders[k] || data.revoked?.[k]) return;
      data.folders[k] = { path: path.resolve(String(folderPath)), state: 'trusted', updatedAt: Date.now(), source };
      changed = true;
    };
    for (const p of settings.projects || []) {
      if (p?.path) addMigrated(p.path, 'migrated-project');
    }
    for (const hk of settings.customizations?.hooksTrusted || []) {
      const root = projectRootFromApprovalKey(hk);
      if (root) addMigrated(root, 'migrated-hooks');
    }
    for (const ek of settings.customizations?.extensionsTrusted || []) {
      const root = projectRootFromApprovalKey(ek);
      if (root) addMigrated(root, 'migrated-extensions');
    }
    if (!data.migrated) {
      data.migrated = true;
      changed = true;
    }
    if (changed) save();
    return changed;
  }

  // Lazy migration check for a single folder (catches newly loaded settings, mcpTrusted hashes, or existing projects).
  function checkImplicitMigration(ws, settings) {
    const s = settings || getSettings();
    if (!s || typeof s !== 'object') return null;
    const key = normalizeTrustPath(ws);
    if (!key) return null;
    const data = load();
    if (data.folders[key]) return data.folders[key];
    if (data.revoked?.[key]) return null;

    // 1. In user's existing projects list?
    if ((s.projects || []).some((p) => p?.path && normalizeTrustPath(p.path) === key)) {
      data.folders[key] = { path: path.resolve(ws), state: 'trusted', updatedAt: Date.now(), source: 'migrated-project' };
      save();
      return data.folders[key];
    }

    // 2. Existing hook or extension hash approvals for this folder?
    for (const hk of s.customizations?.hooksTrusted || []) {
      const root = projectRootFromApprovalKey(hk);
      if (root && normalizeTrustPath(root) === key) {
        data.folders[key] = { path: path.resolve(ws), state: 'trusted', updatedAt: Date.now(), source: 'migrated-hooks' };
        save();
        return data.folders[key];
      }
    }
    for (const ek of s.customizations?.extensionsTrusted || []) {
      const root = projectRootFromApprovalKey(ek);
      if (root && normalizeTrustPath(root) === key) {
        data.folders[key] = { path: path.resolve(ws), state: 'trusted', updatedAt: Date.now(), source: 'migrated-extensions' };
        save();
        return data.folders[key];
      }
    }

    // 3. Existing .mcp.json server approval in settings.customizations.mcpTrusted?
    const mcpTrusted = new Set(s.customizations?.mcpTrusted || []);
    if (mcpTrusted.size && fs.existsSync(path.join(ws, '.mcp.json'))) {
      const keys = workspaceMcpKeys(ws);
      if (keys.some((x) => mcpTrusted.has(x.key))) {
        data.folders[key] = { path: path.resolve(ws), state: 'trusted', updatedAt: Date.now(), source: 'migrated-mcp' };
        save();
        return data.folders[key];
      }
    }
    return null;
  }

  function getState(ws, settings = null, { includeItems = true } = {}) {
    if (!ws || /^(ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) {
      return {
        workspace: String(ws || ''),
        state: 'trusted',
        trusted: true,
        restricted: false,
        needsPrompt: false,
        source: 'none',
        updatedAt: 0,
        items: includeItems ? inspectWorkspaceItems('') : undefined,
      };
    }
    const abs = path.resolve(String(ws));
    const key = normalizeTrustPath(abs);
    const data = load();
    if (!data.migrated) migrate(settings || getSettings());

    // Session state takes precedence for this run (e.g., temporary session trust or restricted session)
    let rec = sessionStates.get(key) || data.folders[key] || null;
    if (!rec) rec = checkImplicitMigration(abs, settings);

    const state = rec?.state || 'untrusted';
    return {
      workspace: abs,
      state,
      trusted: state === 'trusted' || state === 'session',
      restricted: state === 'restricted',
      needsPrompt: state === 'untrusted',
      source: rec?.source || '',
      updatedAt: rec?.updatedAt || 0,
      ...(includeItems ? { items: inspectWorkspaceItems(abs) } : {}),
    };
  }

  function isTrusted(ws, settings = null) {
    return getState(ws, settings, { includeItems: false }).trusted;
  }

  function isRestricted(ws, settings = null) {
    return getState(ws, settings, { includeItems: false }).restricted;
  }

  function setTrust(ws, state, { source = 'user', persistRestricted = true } = {}) {
    const abs = path.resolve(String(ws || ''));
    const key = normalizeTrustPath(abs);
    if (!key) throw new Error('A local workspace folder path is required.');
    const st = String(state || '').toLowerCase();
    if (!TRUST_STATES.includes(st)) throw new Error(`Invalid trust state "${state}". Use: trusted, session, restricted, or untrusted.`);
    const data = load();
    const now = Date.now();
    if (st === 'untrusted') {
      sessionStates.delete(key);
      delete data.folders[key];
      data.revoked = { ...(data.revoked || {}), [key]: now };
      save();
      return getState(abs);
    }
    if (st === 'session') {
      sessionStates.set(key, { path: abs, state: 'session', updatedAt: now, source });
      return getState(abs);
    }
    if (st === 'restricted' && !persistRestricted) {
      sessionStates.set(key, { path: abs, state: 'restricted', updatedAt: now, source });
      return getState(abs);
    }
    sessionStates.delete(key);
    if (data.revoked?.[key]) {
      delete data.revoked[key];
      if (!Object.keys(data.revoked).length) delete data.revoked;
    }
    data.folders[key] = { path: abs, state: st, updatedAt: now, source };
    save();
    return getState(abs);
  }

  function revoke(ws) {
    return setTrust(ws, 'untrusted');
  }

  function list() {
    const data = load();
    const out = new Map();
    for (const [k, v] of Object.entries(data.folders)) out.set(k, { ...v, persisted: true });
    for (const [k, v] of sessionStates.entries()) out.set(k, { ...v, persisted: false });
    return [...out.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function reload() {
    loaded = null;
    return load();
  }

  return { file, getState, isTrusted, isRestricted, setTrust, revoke, list, migrate, reload };
}

// Module-level default trust store (configured by server.js on startup; imported by lib/extensions.js).
let defaultStore = null;
export function configureTrust(opts = {}) {
  defaultStore = createTrustStore(opts);
  return defaultStore;
}
export function getDefaultTrustStore() {
  return defaultStore;
}
export function isTrusted(ws, settings = null) {
  if (!defaultStore) return true;
  return defaultStore.isTrusted(ws, settings);
}
export function isRestricted(ws, settings = null) {
  if (!defaultStore) return false;
  return defaultStore.isRestricted(ws, settings);
}
export function getTrustState(ws, settings = null) {
  if (!defaultStore) return { workspace: String(ws || ''), state: 'trusted', trusted: true, restricted: false, needsPrompt: false, source: 'unconfigured', updatedAt: 0 };
  return defaultStore.getState(ws, settings);
}
export function setTrust(ws, state, opts) {
  if (!defaultStore) throw new Error('Trust store is not configured.');
  return defaultStore.setTrust(ws, state, opts);
}
