// Opt-in models.dev catalog sync and pricing merger.
// When settings.modelsCatalogSync is on (default off) and Internet policy allows, fetches https://models.dev/api.json
// at most once per 24 hours, caches normalized metadata to DATA/models-catalog.json, and merges context windows,
// max output tokens, pricing (input / output / cacheRead / cacheWrite per 1M tokens), and tool/vision/reasoning flags
// onto the bundled public/providers.js catalog. Offline use always falls back cleanly to the bundled catalog.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_CATALOG_URL = 'https://models.dev/api.json';
export const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // once a day

// Map models.dev provider keys to Comedy Harness provider IDs in public/providers.js.
export const MODELS_DEV_ALIASES = {
  'amazon-bedrock': 'bedrock',
  'google-vertex': 'vertex',
  'google-vertex-anthropic': 'vertex',
  togetherai: 'together',
  'fireworks-ai': 'fireworks',
  zhipuai: 'zai',
  'zai-coding-plan': 'zai',
  'kimi-for-coding': 'kimi-coding',
  vercel: 'vercel-ai-gateway',
  'meta-llama': 'meta',
};

function posNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function nonNegNum(v) {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function extractPricing(cost) {
  if (!cost || typeof cost !== 'object') return undefined;
  const input = nonNegNum(cost.input);
  const output = nonNegNum(cost.output);
  const cacheRead = nonNegNum(cost.cache_read ?? cost.cacheRead);
  const cacheWrite = nonNegNum(cost.cache_write ?? cost.cacheWrite);
  if (input === undefined && output === undefined && cacheRead === undefined && cacheWrite === undefined) return undefined;
  const out = {};
  if (input !== undefined) out.input = input;
  if (output !== undefined) out.output = output;
  if (cacheRead !== undefined) out.cacheRead = cacheRead;
  if (cacheWrite !== undefined) out.cacheWrite = cacheWrite;
  return out;
}

// Parse raw models.dev/api.json payload into normalized { providers: { [providerId]: { [modelId]: entry } } }.
export function parseModelsDev(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid models.dev catalog payload (expected JSON object).');
  }
  const providers = {};
  for (const [rawPid, pval] of Object.entries(raw)) {
    if (!pval || typeof pval !== 'object') continue;
    const targetPid = MODELS_DEV_ALIASES[rawPid] || rawPid;
    const rawModels = pval.models;
    if (!rawModels || typeof rawModels !== 'object') continue;
    const list = Array.isArray(rawModels)
      ? rawModels.map((m) => [m?.id, m])
      : Object.entries(rawModels);
    const bucket = (providers[targetPid] ||= {});
    for (const [key, m] of list) {
      if (!m || typeof m !== 'object') continue;
      const id = String(m.id || key || '').trim();
      if (!id) continue;
      const ctx = posNum(m.limit?.context ?? m.context_window ?? m.contextWindow ?? m.ctx);
      const maxOut = posNum(m.limit?.output ?? m.max_output ?? m.maxOut);
      const pricing = extractPricing(m.cost || m.pricing);
      const inputMods = Array.isArray(m.modalities?.input) ? m.modalities.input.map((x) => String(x).toLowerCase()) : null;
      const vision = inputMods
        ? inputMods.includes('image')
        : (typeof m.vision === 'boolean' ? m.vision : (typeof m.attachment === 'boolean' ? m.attachment : undefined));
      const tools = typeof m.tool_call === 'boolean' ? m.tool_call
        : typeof m.tools === 'boolean' ? m.tools : undefined;
      const think = typeof m.reasoning === 'boolean' ? m.reasoning
        : typeof m.think === 'boolean' ? m.think : undefined;
      const entry = { id };
      if (typeof m.name === 'string' && m.name.trim()) entry.name = m.name.trim();
      if (ctx !== undefined) entry.ctx = ctx;
      if (maxOut !== undefined) entry.maxOut = maxOut;
      if (pricing) entry.pricing = pricing;
      if (tools !== undefined) entry.tools = tools;
      if (vision !== undefined) entry.vision = vision;
      if (think !== undefined) entry.think = think;
      bucket[id] = { ...(bucket[id] || {}), ...entry };
    }
  }
  return { providers };
}

// Merge synced metadata into bundled public/providers.js without mutating the bundled catalog.
// Bundled providers and models always stay intact as the offline fallback.
export function mergeCatalog(bundledProviders, synced) {
  const syncedProviders = synced?.providers && typeof synced.providers === 'object' ? synced.providers : {};
  const pricing = {};
  let mergedModels = 0;

  const providers = (bundledProviders || []).map((p) => {
    const remoteMap = syncedProviders[p.id] || {};
    const seen = new Set();
    const models = (p.models || []).map((m) => {
      seen.add(m.id);
      const r = remoteMap[m.id];
      const next = { ...m };
      if (r) {
        mergedModels++;
        if (r.name && !next.name) next.name = r.name;
        if (r.ctx) next.ctx = r.ctx;
        if (r.maxOut) next.maxOut = r.maxOut;
        if (r.pricing) next.pricing = { ...r.pricing };
        if (typeof r.tools === 'boolean') next.tools = r.tools;
        if (typeof r.vision === 'boolean') next.vision = r.vision ? 1 : 0;
        if (typeof r.think === 'boolean') next.think = r.think ? 1 : 0;
      }
      if (next.pricing) pricing[`${p.id}:${next.id}`] = next.pricing;
      return next;
    });

    // Include synced models that are new since the bundled snapshot.
    for (const [id, r] of Object.entries(remoteMap)) {
      if (seen.has(id)) continue;
      seen.add(id);
      mergedModels++;
      const added = {
        id,
        ...(r.name ? { name: r.name } : {}),
        ...(r.ctx ? { ctx: r.ctx } : {}),
        ...(r.maxOut ? { maxOut: r.maxOut } : {}),
        ...(r.pricing ? { pricing: { ...r.pricing } } : {}),
        ...(typeof r.tools === 'boolean' ? { tools: r.tools } : {}),
        ...(typeof r.vision === 'boolean' ? { vision: r.vision ? 1 : 0 } : {}),
        ...(typeof r.think === 'boolean' ? { think: r.think ? 1 : 0 } : {}),
        fromSync: true,
      };
      if (added.pricing) pricing[`${p.id}:${id}`] = added.pricing;
      models.push(added);
    }
    return { ...p, models };
  });

  // Also index prices for any synced providers not listed in bundledProviders (e.g. custom/alias lookups).
  for (const [pid, map] of Object.entries(syncedProviders)) {
    if (!map || typeof map !== 'object') continue;
    for (const [mid, m] of Object.entries(map)) {
      if (m?.pricing && !pricing[`${pid}:${mid}`]) pricing[`${pid}:${mid}`] = { ...m.pricing };
    }
  }

  const providerMap = Object.fromEntries(providers.map((p) => [p.id, p]));
  return {
    providers,
    providerMap,
    pricing,
    synced: Boolean(synced?.fetchedAt),
    syncedAt: Number(synced?.fetchedAt || 0),
    source: synced?.source || '',
    mergedModels,
  };
}

// Compute USD cost for one usage object using per-1M-token pricing: { input, output, cacheRead?, cacheWrite? }.
// Provider-reported u.cost always takes precedence when present.
export function computeCost(u, price) {
  if (!u || typeof u !== 'object') return null;
  if (typeof u.cost === 'number' && Number.isFinite(u.cost)) return u.cost;
  if (!price || typeof price !== 'object') return null;
  const inRate = Number(price.input) || 0;
  const outRate = Number(price.output) || 0;
  const cacheReadRate = price.cacheRead != null ? Number(price.cacheRead)
    : (price.cache_read != null ? Number(price.cache_read) : inRate);
  const cacheWriteRate = price.cacheWrite != null ? Number(price.cacheWrite)
    : (price.cache_write != null ? Number(price.cache_write) : inRate);
  const cached = Math.max(0, Number(u.cached) || 0);
  const cacheWrite = Math.max(0, Number(u.cacheWrite ?? u.cache_write) || 0);
  const totalPrompt = Math.max(0, Number(u.prompt) || 0);
  const uncachedInput = Math.max(0, totalPrompt - cached - cacheWrite);
  const completion = Math.max(0, Number(u.completion) || 0);
  return (uncachedInput * inRate + cached * cacheReadRate + cacheWrite * cacheWriteRate + completion * outRate) / 1e6;
}

// Resolve pricing for (provider, modelName): user settings.modelPricing overrides merged catalog pricing.
export function lookupModelPricing(provider, modelName, { settings, pricingMap } = {}) {
  const prov = String(provider || '').trim();
  const name = String(modelName || '').trim();
  if (!name) return null;
  const manual = settings?.modelPricing || {};
  const fromManual = (prov && manual[`${prov}:${name}`]) || manual[name];
  if (fromManual && typeof fromManual === 'object') return fromManual;
  if (pricingMap && typeof pricingMap === 'object') {
    if (prov && pricingMap[`${prov}:${name}`]) return pricingMap[`${prov}:${name}`];
    // Vertex Anthropic models often carry @YYYYMMDD suffix, Bedrock models may carry region prefix (us.anthropic...).
    if (prov === 'vertex' && name.includes('@')) {
      const bare = name.split('@')[0];
      if (pricingMap[`vertex:${bare}`]) return pricingMap[`vertex:${bare}`];
      if (pricingMap[`anthropic:${bare}`]) return pricingMap[`anthropic:${bare}`];
    }
    if (prov === 'bedrock') {
      const stripped = name.replace(/^(us|eu|ap|global)\./i, '');
      if (pricingMap[`bedrock:${stripped}`]) return pricingMap[`bedrock:${stripped}`];
    }
  }
  return null;
}

// Check whether Internet policy allows fetching url.
export function checkCatalogInternetPolicy(url, permissions = {}) {
  const mode = permissions?.internetAccess || 'on';
  if (mode === 'off') {
    return { allowed: false, reason: 'Internet access is turned off in Settings → Permissions.' };
  }
  if (mode === 'allowlist') {
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch { return { allowed: false, reason: 'Invalid catalog URL.' }; }
    const domains = Array.isArray(permissions?.allowlistDomains) ? permissions.allowlistDomains : [];
    const ok = domains.some((d) => {
      const dom = String(d || '').toLowerCase().trim();
      return dom && (host === dom || host.endsWith(`.${dom}`));
    });
    if (!ok) return { allowed: false, reason: `${host} is not on the Internet allowlist (Settings → Permissions).` };
  }
  return { allowed: true };
}

async function atomicWriteJson(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  try {
    await fsp.rename(tmp, file);
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

// Persistent catalog store for server.js and tests.
export function createCatalogStore({
  dataDir,
  bundledProviders,
  url = process.env.COMEDY_MODELS_CATALOG_URL || DEFAULT_CATALOG_URL,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const cacheFile = path.join(dataDir, 'models-catalog.json');
  let cache = null;
  let merged = null;
  let inflight = null;

  function loadDiskCache() {
    if (cache) return cache;
    try {
      const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (raw && typeof raw === 'object' && raw.providers && typeof raw.providers === 'object') {
        cache = raw;
      }
    } catch { /* no cache yet or unreadable -> offline bundled fallback */ }
    return cache;
  }

  function current(syncEnabled = true) {
    const c = syncEnabled ? loadDiskCache() : null;
    if (!merged || merged._cacheRef !== c) {
      const m = mergeCatalog(bundledProviders, c);
      m._cacheRef = c;
      merged = m;
    }
    return merged;
  }

  function isStale() {
    const c = loadDiskCache();
    if (!c?.fetchedAt) return true;
    return now() - Number(c.fetchedAt) >= maxAgeMs;
  }

  async function refresh({ permissions, syncEnabled = true, force = false, timeoutMs = 15000 } = {}) {
    if (!syncEnabled && !force) {
      return { ok: false, skipped: true, error: 'models.dev catalog sync is turned off (enable modelsCatalogSync in Settings).', catalog: current(false) };
    }
    const pol = checkCatalogInternetPolicy(url, permissions);
    if (!pol.allowed) {
      return { ok: false, blocked: true, error: pol.reason, catalog: current(syncEnabled) };
    }
    if (!force && !isStale()) {
      return { ok: true, cached: true, catalog: current(true) };
    }
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const r = await fetchImpl(url, {
          headers: { accept: 'application/json', 'user-agent': 'comedy-harness' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${url}`);
        const raw = await r.json();
        const parsed = parseModelsDev(raw);
        const record = {
          source: url,
          fetchedAt: now(),
          providers: parsed.providers,
        };
        await atomicWriteJson(cacheFile, record);
        cache = record;
        merged = null;
        return { ok: true, refreshed: true, catalog: current(true) };
      } catch (e) {
        return { ok: false, error: String(e.cause?.code || e.message || e), catalog: current(syncEnabled) };
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  async function maybeSync({ permissions, syncEnabled = false, timeoutMs = 10000 } = {}) {
    if (!syncEnabled) return { ok: true, skipped: true, catalog: current(false) };
    if (!isStale()) return { ok: true, cached: true, catalog: current(true) };
    return refresh({ permissions, syncEnabled: true, force: false, timeoutMs });
  }

  function snapshot(syncEnabled = false) {
    const m = current(syncEnabled);
    return {
      syncEnabled: !!syncEnabled,
      synced: m.synced,
      syncedAt: m.syncedAt,
      stale: isStale(),
      source: m.source || url,
      mergedModels: m.mergedModels,
      providers: m.providers,
      pricing: m.pricing,
    };
  }

  return {
    cacheFile,
    current,
    isStale,
    refresh,
    maybeSync,
    snapshot,
    pricingFor(provider, modelName, settings) {
      const m = current(Boolean(settings?.modelsCatalogSync || loadDiskCache()));
      return lookupModelPricing(provider, modelName, { settings, pricingMap: m.pricing });
    },
  };
}
