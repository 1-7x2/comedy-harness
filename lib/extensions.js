// Trusted Server Extension API (Step 31): loads ESM extensions from:
//   - ~/.comedy/extensions/*.mjs (or <name>/index.mjs)          user extensions (trusted)
//   - <project>/.comedy/extensions/*.mjs (or <name>/index.mjs)  project extensions (content-hash approved like hooks.json,
//                                                               plus workspace trust when lib/trust.js is present)
//   - enabled plugins' extensions/ folders                      plugin extensions (trusted while plugin is enabled)
//
// Each extension exports either:
//   export default function (api) { ... }
//   export default defineMod({ tools, commands, hooks, providers, virtualModels, panels, compaction, setup })
//   or named exports (tools, commands, hooks, providers, virtualModels, panels, compaction).
//
// Hot reload (/reload, POST /api/reload) disposes existing extensions, bumps the cache-busting query string on ESM
// imports, and re-imports everything without restarting the server or CLI.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { HOOK_EVENTS } from './hooks.js';

const TOOL_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const CMD_NAME_RE = /^[a-zA-Z0-9_:-]{1,64}$/;
const ID_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const MOD_MARK = Symbol.for('comedy.defineMod');

// Same content-hash approval key format as lib/hooks.js so project files re-prompt whenever edited.
export const extensionKeyOf = (file, raw) => `${path.resolve(file).toLowerCase()}#${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12)}`;

// Shorthand event aliases mapped onto HOOK_EVENTS.
const EVENT_ALIASES = {
  'tool:before': 'PreToolUse',
  'tool:after': 'PostToolUse',
  'tool:error': 'PostToolUseFailure',
  'turn:start': 'UserPromptSubmit',
  'turn:end': 'Stop',
  'session:start': 'SessionStart',
  'session:end': 'SessionEnd',
  'compact:before': 'PreCompact',
  'compact:after': 'PostCompact',
  beforeTool: 'PreToolUse',
  afterTool: 'PostToolUse',
  onPrompt: 'UserPromptSubmit',
  onStop: 'Stop',
};

export function normalizeEventName(ev) {
  const s = String(ev || '').trim();
  if (HOOK_EVENTS.includes(s)) return s;
  if (EVENT_ALIASES[s]) return EVENT_ALIASES[s];
  const lower = s.toLowerCase();
  const hit = HOOK_EVENTS.find((e) => e.toLowerCase() === lower);
  return hit || '';
}

export function normalizeMatcher(matcher) {
  let m = String(matcher || '');
  if (!m) return '';
  return m;
}

function matcherFits(matcher, toolName) {
  if (!matcher) return true;
  if (!toolName) return false;
  const m = normalizeMatcher(matcher);
  try { return new RegExp(`^(?:${m})$`, 'i').test(toolName); } catch { return m === toolName; }
}

// `defineMod({ ... })`: marks an extension's default export.
export function defineMod(spec) {
  if (typeof spec === 'function') return Object.assign(spec, { [MOD_MARK]: true });
  if (!spec || typeof spec !== 'object') throw new Error('defineMod expects an object or function.');
  return { ...spec, [MOD_MARK]: true };
}
if (typeof globalThis.defineMod !== 'function') {
  try { globalThis.defineMod = defineMod; } catch { /* read-only global */ }
}

// Guarded import of lib/trust.js (added concurrently by another helper for workspace trust).
// When lib/trust.js is not present yet, workspace trust does not block content-hash-approved project extensions.
let trustModPromise = null;
async function loadTrustModule() {
  if (!trustModPromise) {
    trustModPromise = import('./trust.js').catch(() => null);
  }
  return trustModPromise;
}

export async function checkWorkspaceTrust(ws, settings, trustCheck = null) {
  if (!ws) return { available: false, trusted: true };
  if (typeof trustCheck === 'function') {
    const r = await trustCheck(ws, settings);
    const ok = typeof r === 'boolean' ? r : !!(r && r.trusted);
    return { available: true, trusted: ok };
  }
  const mod = await loadTrustModule();
  if (!mod) return { available: false, trusted: true };
  const fn = mod.isTrusted || mod.isWorkspaceTrusted || mod.isTrustedWorkspace || mod.isPathTrusted || mod.workspaceTrusted || mod.checkTrust || mod.isFolderTrusted;
  if (typeof fn !== 'function') return { available: false, trusted: true };
  try {
    const r = await fn(path.resolve(ws), settings);
    const ok = typeof r === 'boolean' ? r : !!(r && (r.trusted === true || r.status === 'trusted'));
    return { available: true, trusted: ok };
  } catch {
    return { available: true, trusted: false };
  }
}

function scanExtDir(dir, source, out) {
  if (!dir || !fs.existsSync(dir)) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)); } catch { return; }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
    const full = path.join(dir, e.name);
    if (e.isFile() && /\.mjs$/i.test(e.name)) {
      const name = e.name.replace(/\.mjs$/i, '');
      if (ID_RE.test(name)) out.push({ name, file: full, dir, source, plugin: '' });
    } else if (e.isDirectory()) {
      const idx = path.join(full, 'index.mjs');
      if (ID_RE.test(e.name) && fs.existsSync(idx) && fs.statSync(idx).isFile()) {
        out.push({ name: e.name, file: idx, dir: full, source, plugin: '' });
      }
    }
  }
}

export async function discoverExtensions(ws, {
  home = os.homedir(),
  plugins = [],
  trusted = [],
  disabled = [],
  settings = null,
  trustCheck = null,
} = {}) {
  const rawList = [];
  scanExtDir(path.join(home, '.comedy', 'extensions'), 'user', rawList);
  for (const p of Array.isArray(plugins) ? plugins : []) {
    for (const ex of p?.parts?.extensions || []) {
      if (ex?.file && fs.existsSync(ex.file)) {
        rawList.push({ name: ex.name, file: ex.file, dir: path.dirname(ex.file), source: 'plugin', plugin: p.name || ex.plugin || '' });
      }
    }
  }
  const hasWs = !!(ws && fs.existsSync(ws));
  const wsTrust = hasWs ? await checkWorkspaceTrust(ws, settings, trustCheck) : { available: false, trusted: true };
  if (hasWs) scanExtDir(path.join(path.resolve(ws), '.comedy', 'extensions'), 'project', rawList);

  const trustedSet = new Set(Array.isArray(trusted) ? trusted : []);
  const disabledSet = new Set(Array.isArray(disabled) ? disabled : []);
  const seenFiles = new Set();
  const out = [];
  for (const item of rawList) {
    const abs = path.resolve(item.file);
    const fkey = abs.toLowerCase();
    if (seenFiles.has(fkey)) continue;
    seenFiles.add(fkey);
    let raw = '';
    let mtimeMs = 0;
    try {
      raw = fs.readFileSync(abs, 'utf8');
      mtimeMs = fs.statSync(abs).mtimeMs;
    } catch { continue; }
    const key = extensionKeyOf(abs, raw);
    const contentApproved = item.source !== 'project' || trustedSet.has(key);
    const workspaceOk = item.source !== 'project' || wsTrust.trusted;
    const isTrusted = contentApproved && workspaceOk;
    out.push({
      name: item.name,
      file: abs,
      dir: item.dir,
      source: item.source,
      plugin: item.plugin,
      key,
      mtimeMs,
      contentApproved,
      workspaceTrusted: workspaceOk,
      workspaceTrustActive: wsTrust.available,
      trusted: isTrusted,
      enabled: !disabledSet.has(item.name),
    });
  }
  return out;
}

function applyModSpec(spec, api) {
  if (!spec || typeof spec !== 'object') return;
  const regTools = (list) => {
    if (Array.isArray(list)) {
      for (const t of list) if (t && typeof t === 'object') api.registerTool({ ...t, run: t.run || t.execute || t.handler });
    } else if (list && typeof list === 'object') {
      for (const [name, t] of Object.entries(list)) {
        if (typeof t === 'function') api.registerTool({ name, description: name, parameters: { type: 'object', properties: {} }, run: t });
        else if (t && typeof t === 'object') api.registerTool({ name: t.name || name, ...t, run: t.run || t.execute || t.handler });
      }
    }
  };
  const regCommands = (list) => {
    if (Array.isArray(list)) {
      for (const c of list) if (c && typeof c === 'object') api.registerCommand({ ...c, run: c.run || c.handler || c.execute });
    } else if (list && typeof list === 'object') {
      for (const [name, c] of Object.entries(list)) {
        if (typeof c === 'function') api.registerCommand({ name, description: '', run: c });
        else if (c && typeof c === 'object') api.registerCommand({ name: c.name || name, ...c, run: c.run || c.handler || c.execute });
      }
    }
  };
  const regHooks = (hooksObj) => {
    if (!hooksObj || typeof hooksObj !== 'object') return;
    for (const [ev, entry] of Object.entries(hooksObj)) {
      const items = Array.isArray(entry) ? entry : [entry];
      for (const item of items) {
        if (typeof item === 'function') api.on(ev, item);
        else if (item && typeof item === 'object') {
          const fn = item.run || item.handler || item.fn;
          if (typeof fn === 'function') api.on(ev, fn, { matcher: item.matcher || '' });
        }
      }
    }
  };
  if (spec.tools) regTools(spec.tools);
  if (spec.commands) regCommands(spec.commands);
  if (spec.hooks) regHooks(spec.hooks);
  if (spec.$ && typeof spec.$ === 'object') regHooks(spec.$);
  if (Array.isArray(spec.providers)) for (const p of spec.providers) api.registerProvider(p);
  else if (spec.providers && typeof spec.providers === 'object') for (const [id, p] of Object.entries(spec.providers)) api.registerProvider({ id, ...p });
  if (Array.isArray(spec.virtualModels)) for (const v of spec.virtualModels) api.registerVirtualModel(v);
  else if (spec.virtualModels && typeof spec.virtualModels === 'object') for (const [id, v] of Object.entries(spec.virtualModels)) api.registerVirtualModel({ id, ...v });
  if (Array.isArray(spec.panels)) for (const p of spec.panels) api.registerPanel(p);
  else if (spec.panels && typeof spec.panels === 'object') for (const [id, p] of Object.entries(spec.panels)) api.registerPanel({ id, ...p });
  if (spec.compaction) api.registerCompaction(spec.compaction);
  if (typeof spec.dispose === 'function') api.onDispose(spec.dispose);
}

function emptyState() {
  return {
    extensions: [],
    tools: new Map(),
    commands: new Map(),
    providers: new Map(),
    virtualModels: new Map(),
    hooks: [],
    compactors: [],
    panels: new Map(),
    disposers: [],
  };
}

export function createExtensionManager({
  dataDir = '',
  home = () => os.homedir(),
  getSettings = () => ({}),
  getPlugins = () => [],
  channels = null,
  trustCheck = null,
  log = (msg) => console.error(`[extensions] ${msg}`),
} = {}) {
  const homeDir = () => (typeof home === 'function' ? home() : String(home || os.homedir()));
  let generation = 0;
  const states = new Map(); // wsKey -> { state, sig, gen }
  const inFlight = new Map(); // wsKey -> Promise<state>
  const wsKey = (ws) => (ws && fs.existsSync(ws) ? path.resolve(ws).toLowerCase() : '');

  async function disposeState(entry) {
    if (!entry?.state?.disposers?.length) return;
    for (const fn of entry.state.disposers) {
      try { await fn(); } catch (e) { log(`dispose error: ${e.message}`); }
    }
    entry.state.disposers.length = 0;
  }

  async function loadFor(ws, { force = false } = {}) {
    const key = wsKey(ws);
    if (!force && inFlight.has(key)) return inFlight.get(key);
    const task = (async () => {
      const settings = getSettings() || {};
      const cust = settings.customizations || {};
      const plugins = getPlugins() || [];
      const discovered = await discoverExtensions(ws, {
        home: homeDir(),
        plugins,
        trusted: cust.extensionsTrusted || [],
        disabled: cust.disabledExtensions || [],
        settings,
        trustCheck,
      });
      const sig = discovered.map((d) => `${d.key}:${d.trusted ? 1 : 0}:${d.enabled ? 1 : 0}`).join('|');
      const existing = states.get(key);
      if (!force && existing && existing.sig === sig && existing.gen === generation) return existing.state;

      if (existing) await disposeState(existing);
      if (force) generation++;

      const st = emptyState();
      const genNow = generation;

      for (const desc of discovered) {
        const record = {
          ...desc,
          loaded: false,
          error: '',
          counts: { tools: 0, commands: 0, providers: 0, virtualModels: 0, hooks: 0, compactors: 0, panels: 0 },
        };
        st.extensions.push(record);
        if (!desc.enabled || !desc.trusted) continue;

        // Stage registrations per extension so a failed load never leaves partial tools/hooks active.
        const staged = emptyState();

        const api = {
          extensionName: desc.name,
          extensionDir: desc.dir,
          source: desc.source,
          dataDir,
          workspace: ws || '',
          HOOK_EVENTS,
          defineMod,
          channels,
          log: (m) => log(`[${desc.name}] ${m}`),
          onDispose(fn) {
            if (typeof fn === 'function') staged.disposers.push(fn);
          },
          registerTool(def) {
            if (!def || typeof def !== 'object') throw new Error('registerTool requires an object.');
            const name = String(def.name || '').trim();
            if (!TOOL_NAME_RE.test(name)) throw new Error(`Invalid extension tool name "${name}".`);
            if (typeof def.run !== 'function') throw new Error(`Extension tool "${name}" requires a run(args, ctx) function.`);
            staged.tools.set(name, {
              name,
              description: String(def.description || name).slice(0, 2000),
              parameters: def.parameters && typeof def.parameters === 'object' ? def.parameters : { type: 'object', properties: {} },
              readOnly: !!def.readOnly,
              run: def.run,
              extension: desc.name,
              source: desc.source,
            });
            record.counts.tools++;
          },
          registerCommand(def) {
            if (!def || typeof def !== 'object') throw new Error('registerCommand requires an object.');
            const name = String(def.name || '').trim().replace(/^\/+/, '');
            if (!CMD_NAME_RE.test(name)) throw new Error(`Invalid extension command name "${name}".`);
            if (typeof def.run !== 'function') throw new Error(`Extension command "/${name}" requires a run(args, ctx) function.`);
            staged.commands.set(name, {
              name,
              description: String(def.description || '').slice(0, 300),
              run: def.run,
              extension: desc.name,
              source: desc.source,
            });
            record.counts.commands++;
          },
          registerProvider(def) {
            if (!def || typeof def !== 'object') throw new Error('registerProvider requires an object.');
            const id = String(def.id || '').trim().toLowerCase();
            if (!ID_RE.test(id)) throw new Error(`Invalid extension provider id "${id}".`);
            staged.providers.set(id, {
              id,
              name: String(def.name || id),
              wire: ['openai', 'anthropic', 'responses'].includes(def.wire) ? def.wire : 'openai',
              baseUrl: String(def.baseUrl || '').trim().replace(/\/+$/, ''),
              apiKey: typeof def.apiKey === 'string' ? def.apiKey : '',
              keyOptional: def.keyOptional !== false,
              auth: def.auth || 'bearer',
              headers: def.headers && typeof def.headers === 'object' ? def.headers : {},
              models: Array.isArray(def.models) ? def.models.map((m) => (typeof m === 'string' ? { id: m, name: m } : m)) : [],
              discover: def.discover === true,
              extension: desc.name,
            });
            record.counts.providers++;
          },
          registerVirtualModel(def) {
            if (!def || typeof def !== 'object') throw new Error('registerVirtualModel requires an object.');
            const id = String(def.id || '').trim();
            if (!id || !ID_RE.test(id)) throw new Error(`Invalid virtual model id "${id}".`);
            if (typeof def.resolve !== 'function') throw new Error(`Virtual model "${id}" requires a resolve(ctx) function.`);
            staged.virtualModels.set(id, {
              id,
              name: String(def.name || id),
              description: String(def.description || '').slice(0, 300),
              provider: String(def.provider || 'virtual'),
              resolve: def.resolve,
              extension: desc.name,
            });
            record.counts.virtualModels++;
          },
          on(event, fnOrMatcher, maybeFn) {
            const ev = normalizeEventName(event);
            if (!ev) throw new Error(`Unknown hook event "${event}".`);
            let fn = fnOrMatcher;
            let matcher = '';
            if (typeof fnOrMatcher === 'string' && typeof maybeFn === 'function') {
              matcher = fnOrMatcher;
              fn = maybeFn;
            } else if (typeof fnOrMatcher === 'function' && maybeFn && typeof maybeFn === 'object') {
              matcher = String(maybeFn.matcher || '');
            }
            if (typeof fn !== 'function') throw new Error(`api.on("${ev}", fn) requires a function.`);
            staged.hooks.push({ event: ev, matcher: normalizeMatcher(matcher), rawMatcher: matcher, fn, extension: desc.name, source: desc.source, file: desc.file, key: desc.key, trusted: true });
            record.counts.hooks++;
          },
          registerCompaction(fnOrSpec) {
            const fn = typeof fnOrSpec === 'function' ? fnOrSpec : fnOrSpec?.compact || fnOrSpec?.run;
            if (typeof fn !== 'function') throw new Error('registerCompaction requires a function or { compact } object.');
            staged.compactors.push({
              name: (typeof fnOrSpec === 'object' && fnOrSpec?.name) || desc.name,
              priority: Number(typeof fnOrSpec === 'object' ? fnOrSpec?.priority : 0) || 0,
              compact: fn,
              extension: desc.name,
            });
            record.counts.compactors++;
          },
          registerPanel(def) {
            if (!def || typeof def !== 'object') throw new Error('registerPanel requires an object.');
            const id = String(def.id || '').trim();
            if (!ID_RE.test(id)) throw new Error(`Invalid panel id "${id}".`);
            if (typeof def.html !== 'string' && typeof def.html !== 'function') throw new Error(`Panel "${id}" requires an html string or function.`);
            staged.panels.set(id, {
              id,
              title: String(def.title || id).slice(0, 120),
              html: def.html,
              icon: String(def.icon || '').slice(0, 40),
              badge: String(def.badge || '').slice(0, 40),
              order: Number(def.order) || 0,
              extension: desc.name,
              source: desc.source,
            });
            record.counts.panels++;
          },
        };
        // A short `$` helper attached to `api`.
        api.$ = {
          on: api.on,
          tool: api.registerTool,
          command: api.registerCommand,
          events: HOOK_EVENTS,
          env: process.env,
          normalizeMatcher,
        };

        try {
          const url = `${pathToFileURL(desc.file).href}?v=${genNow}-${Math.trunc(desc.mtimeMs)}`;
          const mod = await import(url);
          const entry = mod?.default;
          if (typeof entry === 'function') {
            const cleanup = await entry(api);
            if (typeof cleanup === 'function') api.onDispose(cleanup);
          } else if (entry && typeof entry === 'object') {
            applyModSpec(entry, api);
            if (typeof entry.setup === 'function') {
              const cleanup = await entry.setup(api);
              if (typeof cleanup === 'function') api.onDispose(cleanup);
            }
          } else {
            // Support named exports (tools, commands, hooks, providers, virtualModels, panels, compaction)
            applyModSpec(mod, api);
            if (typeof mod?.setup === 'function') {
              const cleanup = await mod.setup(api);
              if (typeof cleanup === 'function') api.onDispose(cleanup);
            }
          }
          for (const [k, v] of staged.tools) st.tools.set(k, v);
          for (const [k, v] of staged.commands) st.commands.set(k, v);
          for (const [k, v] of staged.providers) st.providers.set(k, v);
          for (const [k, v] of staged.virtualModels) st.virtualModels.set(k, v);
          for (const [k, v] of staged.panels) st.panels.set(k, v);
          st.hooks.push(...staged.hooks);
          st.compactors.push(...staged.compactors);
          st.compactors.sort((a, b) => b.priority - a.priority);
          st.disposers.push(...staged.disposers);
          record.loaded = true;
        } catch (e) {
          for (const fn of staged.disposers) { try { await fn(); } catch { /* rollback cleanup */ } }
          record.counts = { tools: 0, commands: 0, providers: 0, virtualModels: 0, hooks: 0, compactors: 0, panels: 0 };
          record.error = String(e?.message || e).slice(0, 400);
          log(`failed to load ${desc.name} (${desc.file}): ${record.error}`);
        }
      }

      states.set(key, { state: st, sig, gen: genNow });
      return st;
    })();
    inFlight.set(key, task);
    try { return await task; } finally { if (inFlight.get(key) === task) inFlight.delete(key); }
  }

  return {
    get generation() { return generation; },
    async ensureLoaded(ws = '') { return loadFor(ws, { force: false }); },
    async reload(ws = '') {
      // Dispose every cached workspace state and force a fresh generation so ESM cache-busts everywhere.
      for (const entry of states.values()) await disposeState(entry);
      states.clear();
      return loadFor(ws, { force: true });
    },
    async disposeAll() {
      for (const entry of states.values()) await disposeState(entry);
      states.clear();
    },
    async list(ws = '') {
      const st = await loadFor(ws);
      return st.extensions;
    },
    async summary(ws = '') {
      const st = await loadFor(ws);
      const panels = [...st.panels.values()]
        .sort((a, b) => a.order - b.order)
        .map((p) => ({
          id: p.id,
          title: p.title,
          icon: p.icon,
          badge: p.badge,
          order: p.order,
          extension: p.extension,
          source: p.source,
          html: typeof p.html === 'string' ? p.html : '',
          dynamic: typeof p.html === 'function',
        }));
      return {
        generation,
        extensions: st.extensions,
        tools: [...st.tools.values()].map(({ run, ...rest }) => rest),
        commands: [...st.commands.values()].map(({ run, ...rest }) => rest),
        providers: [...st.providers.values()].map(({ apiKey, ...rest }) => ({ ...rest, hasKey: !!apiKey })),
        virtualModels: [...st.virtualModels.values()].map(({ resolve, ...rest }) => rest),
        panels,
        hooks: st.hooks.map(({ fn, ...rest }) => rest),
        compactors: st.compactors.map(({ compact, ...rest }) => rest),
      };
    },
    async getTools(ws = '') {
      const st = await loadFor(ws);
      return [...st.tools.values()].map(({ run, ...rest }) => rest);
    },
    async getTool(name, ws = '') {
      const st = await loadFor(ws);
      return st.tools.get(String(name || '')) || null;
    },
    getToolSync(name, ws = '') {
      const hit = states.get(wsKey(ws)) || states.get('');
      return hit?.state?.tools?.get(String(name || '')) || null;
    },
    async runTool(name, args = {}, ws = '', ctx = {}) {
      const t = await this.getTool(name, ws);
      if (!t) throw new Error(`Unknown extension tool "${name}".`);
      return await t.run(args || {}, { workspace: ws || '', ...ctx });
    },
    async getCommands(ws = '') {
      const st = await loadFor(ws);
      return [...st.commands.values()].map(({ run, ...rest }) => rest);
    },
    async runCommand(name, args = '', ws = '', ctx = {}) {
      const clean = String(name || '').trim().replace(/^\/+/, '');
      const st = await loadFor(ws);
      const cmd = st.commands.get(clean);
      if (!cmd) return { found: false, ok: false, error: `Unknown extension command "/${clean}".` };
      try {
        const res = await cmd.run(String(args || ''), { workspace: ws || '', args: String(args || ''), ...ctx });
        if (typeof res === 'string') return { found: true, ok: true, prompt: res, extension: cmd.extension };
        if (res && typeof res === 'object') {
          return {
            found: true,
            ok: true,
            ...(typeof res.prompt === 'string' ? { prompt: res.prompt } : {}),
            ...(typeof res.reply === 'string' ? { reply: res.reply } : {}),
            ...(typeof res.text === 'string' && !res.reply && !res.prompt ? { reply: res.text } : {}),
            extension: cmd.extension,
          };
        }
        return { found: true, ok: true, reply: '', extension: cmd.extension };
      } catch (e) {
        return { found: true, ok: false, error: String(e?.message || e), extension: cmd.extension };
      }
    },
    async getProviders(ws = '') {
      const st = await loadFor(ws);
      return [...st.providers.values()];
    },
    getProviderSync(id, ws = '') {
      const hit = states.get(wsKey(ws)) || states.get('');
      return hit?.state?.providers?.get(String(id || '').toLowerCase()) || null;
    },
    async getProvider(id, ws = '') {
      const st = await loadFor(ws);
      return st.providers.get(String(id || '').toLowerCase()) || null;
    },
    async getVirtualModels(ws = '') {
      const st = await loadFor(ws);
      return [...st.virtualModels.values()].map(({ resolve, ...rest }) => rest);
    },
    async resolveVirtualModel(idOrRef, ctx = {}, ws = '') {
      const st = await loadFor(ws);
      const raw = String(idOrRef || '').trim();
      const id = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw;
      const vm = st.virtualModels.get(raw) || st.virtualModels.get(id);
      if (!vm) return null;
      const out = await vm.resolve({ workspace: ws || '', ...ctx });
      if (!out) return null;
      if (typeof out === 'string') {
        const i = out.indexOf(':');
        return i > 0 ? { provider: out.slice(0, i), name: out.slice(i + 1), ref: out, virtualModel: vm.id } : { provider: 'ollama', name: out, ref: `ollama:${out}`, virtualModel: vm.id };
      }
      if (typeof out === 'object' && out.name) {
        const provider = String(out.provider || 'ollama');
        return { ...out, provider, name: String(out.name), ref: `${provider}:${out.name}`, virtualModel: vm.id };
      }
      return null;
    },
    async getPanels(ws = '') {
      const st = await loadFor(ws);
      return [...st.panels.values()].sort((a, b) => a.order - b.order).map((p) => ({
        id: p.id, title: p.title, icon: p.icon, badge: p.badge, order: p.order,
        extension: p.extension, source: p.source, html: typeof p.html === 'string' ? p.html : '', dynamic: typeof p.html === 'function',
      }));
    },
    async renderPanel(id, ctx = {}, ws = '') {
      const st = await loadFor(ws);
      const p = st.panels.get(String(id || ''));
      if (!p) return null;
      const html = typeof p.html === 'function' ? String((await p.html({ workspace: ws || '', ...ctx })) ?? '') : p.html;
      return { id: p.id, title: p.title, icon: p.icon, badge: p.badge, extension: p.extension, html: html.slice(0, 500_000) };
    },
    getHooksSync(ws = '') {
      const hit = states.get(wsKey(ws)) || states.get('');
      return (hit?.state?.hooks || []).map(({ fn, ...rest }) => rest);
    },
    async getHooks(ws = '') {
      const st = await loadFor(ws);
      return st.hooks.map(({ fn, ...rest }) => rest);
    },
    async runHooks(event, input = {}, ws = '') {
      const ev = normalizeEventName(event);
      const res = { decision: '', reason: '', context: [], ran: 0, errors: [], updatedInput: null, updatedOutput: null, watchPaths: [] };
      if (!ev) return res;
      const st = await loadFor(ws);
      const matching = st.hooks.filter((h) => h.event === ev && matcherFits(h.matcher, input.tool_name));
      for (const h of matching) {
        res.ran++;
        try {
          const out = await h.fn({ ...input, event: ev, workspace: ws || input.workspace || '' }, { workspace: ws || '', extension: h.extension });
          if (out == null) continue;
          if (typeof out === 'string') {
            if (out.trim()) res.context.push(out.slice(0, 4000));
            continue;
          }
          if (typeof out === 'object') {
            const d = String(out.decision || '').toLowerCase();
            const why = String(out.reason || '').trim().slice(0, 2000);
            const note = (v) => { if (v) res.context.push(String(v).slice(0, 4000)); };
            note(out.additionalContext); note(out.context);
            if (out.updatedInput && typeof out.updatedInput === 'object') res.updatedInput = out.updatedInput;
            const updatedOut = out.updatedToolOutput ?? out.updatedOutput;
            if (updatedOut != null) res.updatedOutput = String(updatedOut).slice(0, 200000);
            if (Array.isArray(out.watchPaths)) res.watchPaths.push(...out.watchPaths.map(String).slice(0, 50));
            if (out.block) {
              res.decision = 'block';
              res.reason = String((typeof out.block === 'string' ? out.block : '') || why || 'blocked by extension').slice(0, 2000);
              res.by = `extension:${h.extension}`;
              break;
            }
            if (why) res.reason = why;
            if (d === 'block' || d === 'deny') { res.decision = 'block'; res.reason = why || 'blocked by extension'; res.by = `extension:${h.extension}`; break; }
            if (d === 'allow' && !res.decision) res.decision = 'allow';
            if (d === 'ask') res.decision = 'ask';
          }
        } catch (e) {
          res.errors.push(`extension:${h.extension}: ${String(e?.message || e).slice(0, 300)}`);
        }
      }
      return res;
    },
    async runCompaction(ctx = {}, ws = '') {
      const st = await loadFor(ws);
      for (const c of st.compactors) {
        try {
          const out = await c.compact({ workspace: ws || '', ...ctx });
          if (out == null) continue;
          if (typeof out === 'string') return { handled: true, summary: out, by: c.name, extension: c.extension };
          if (typeof out === 'object' && (typeof out.summary === 'string' || Array.isArray(out.messages))) {
            return { handled: true, ...out, by: c.name, extension: c.extension };
          }
        } catch (e) {
          log(`compactor "${c.name}" failed: ${e.message}`);
        }
      }
      return { handled: false };
    },
  };
}
