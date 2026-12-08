// Gemini explicit context caching (`cachedContents` on generativelanguage.googleapis.com/v1beta).
// Pure ES module (no Node built-ins): shared by the browser app (public/app.js), the CLI (cli.js), and tests.
//
// Lifecycle per session:
//   1. When a native Gemini / Google AI Studio request's static prefix (systemInstruction + tools + toolConfig +
//      optionally settled turns before the latest user message) meets the model family's explicit-cache minimum
//      and passes the economics gate (expected input-discount savings > storage cost * safety margin), create a
//      cache once via POST /v1beta/cachedContents and store `{ name, expireTime, prefixHash, model, tokens, cachedTurns }`
//      on the session so reloads and CLI resumes reuse it.
//   2. Subsequent requests send `cachedContent: name` in generateContent / streamGenerateContent and omit
//      `systemInstruction`, `tools`, `toolConfig`, and any leading turns already inside the cache.
//   3. When nearing expiry with the same prefixHash and model, extend TTL via PATCH ?updateMask=ttl when cheaper
//      than re-creating. When prefixHash or model changes, or the cache expired, re-create and best-effort DELETE
//      any replaced unexpired cache.
//   4. Any cache API error (400/403/404/429, quota, unsupported model, network) falls back silently to a normal
//      uncached request and puts the model in a temporary cooldown — never failing a turn.

// Documented Gemini explicit context-cache minimums (tokens) and conservative default pricing
// ($ per 1M tokens; storage in $ per 1M tokens per hour) per model family.
export const GEMINI_EXPLICIT_CACHE_TABLE = [
  { family: 'gemini-1.5',            match: /^gemini-1\.5-/i,                                 minTokens: 32768, inputPer1M: 1.25,  cacheReadPer1M: 0.3125,  storagePer1MPerHour: 4.50 },
  { family: 'gemini-2.0-flash-lite', match: /^gemini-2\.0-flash-lite/i,                       minTokens: 1024,  inputPer1M: 0.075, cacheReadPer1M: 0.01875, storagePer1MPerHour: 1.00 },
  { family: 'gemini-2.0-flash',      match: /^gemini-2\.0-/i,                                 minTokens: 1024,  inputPer1M: 0.10,  cacheReadPer1M: 0.025,   storagePer1MPerHour: 1.00 },
  { family: 'gemini-2.5-pro',        match: /^gemini-2\.5-pro/i,                              minTokens: 2048,  inputPer1M: 1.25,  cacheReadPer1M: 0.125,   storagePer1MPerHour: 4.50 },
  { family: 'gemini-2.5-flash-lite', match: /^gemini-2\.5-flash-lite/i,                       minTokens: 1024,  inputPer1M: 0.10,  cacheReadPer1M: 0.01,    storagePer1MPerHour: 1.00 },
  { family: 'gemini-2.5-flash',      match: /^gemini-2\.5-flash/i,                            minTokens: 1024,  inputPer1M: 0.30,  cacheReadPer1M: 0.03,    storagePer1MPerHour: 1.00 },
  { family: 'gemini-3+-pro',         match: /^gemini-(?:[3-9]|\d{2,})(?:\.\d+)?-pro/i,        minTokens: 4096,  inputPer1M: 2.00,  cacheReadPer1M: 0.20,    storagePer1MPerHour: 4.50 },
  { family: 'gemini-3+-flash-lite',  match: /^gemini-(?:[3-9]|\d{2,})(?:\.\d+)?-flash-lite/i, minTokens: 1024,  inputPer1M: 0.10,  cacheReadPer1M: 0.01,    storagePer1MPerHour: 1.00 },
  { family: 'gemini-3+-flash',       match: /^gemini-(?:[3-9]|\d{2,})(?:\.\d+)?-flash/i,      minTokens: 1024,  inputPer1M: 0.50,  cacheReadPer1M: 0.05,    storagePer1MPerHour: 1.00 },
  { family: 'gemini-flash-latest',   match: /^gemini-flash(?:-lite)?-latest/i,                minTokens: 1024,  inputPer1M: 0.30,  cacheReadPer1M: 0.03,    storagePer1MPerHour: 1.00 },
  { family: 'gemini-pro-latest',     match: /^gemini-pro-latest/i,                            minTokens: 4096,  inputPer1M: 1.25,  cacheReadPer1M: 0.125,   storagePer1MPerHour: 4.50 },
  { family: 'gemini-other',          match: /^gemini-/i,                                      minTokens: 4096,  inputPer1M: 1.25,  cacheReadPer1M: 0.125,   storagePer1MPerHour: 4.50 },
];

// Models under the Google provider that do not support explicit cachedContents.
const UNSUPPORTED_MODEL_RE = /(?:^gemma-|^deep-research|^imagen-|^veo-|^text-embedding|^gemini-embedding|-image(?:-|$)|-live(?:-|$)|-tts(?:-|$))/i;

export const DEFAULT_TTL_KNOWN_PRICE_SEC = 600;   // 10 min when catalog/settings prices are known
export const DEFAULT_TTL_UNKNOWN_PRICE_SEC = 300; // 5 min conservative default when prices are unknown
export const DEFAULT_RENEW_LEAD_MS = 90_000;      // extend via PATCH within 90 s of expiry
export const DEFAULT_EXPIRY_SAFETY_MS = 10_000;   // avoid sending a cache that expires in <= 10 s
export const DEFAULT_ERROR_COOLDOWN_MS = 15 * 60_000; // 15 min cooldown after 400/403/404/unsupported
export const DEFAULT_QUOTA_COOLDOWN_MS = 5 * 60_000;  // 5 min cooldown after 429/quota/transient error

export function normalizeGeminiModelId(name) {
  return String(name || '').trim().replace(/^models\//i, '');
}

export function geminiResourceModel(name) {
  const id = normalizeGeminiModelId(name);
  return id ? `models/${id}` : '';
}

// Look up the explicit-caching spec for a model, or null if unsupported (Ollama, local, Gemma, other providers).
export function geminiExplicitCacheSpec(model) {
  if (!model || typeof model !== 'object') return null;
  const p = String(model.provider || '').toLowerCase();
  if (!p || p === 'ollama' || p.startsWith('local')) return null;
  const w = String(model.wire || '').toLowerCase();
  if (p !== 'google' && p !== 'gemini' && w !== 'gemini') return null;
  const id = normalizeGeminiModelId(model.name || model.id);
  if (!id || UNSUPPORTED_MODEL_RE.test(id)) return null;
  for (const row of GEMINI_EXPLICIT_CACHE_TABLE) {
    if (row.match.test(id)) return row;
  }
  return null;
}

// True when the configured base URL targets Google AI Studio (or native Gemini wire / local test mock),
// and not a third-party OpenAI-only proxy.
export function isGoogleAiStudioBase(baseUrl = '', wire = '') {
  if (String(wire || '').toLowerCase() === 'gemini') return true;
  const u = String(baseUrl || '').trim();
  if (!u) return true;
  return /generativelanguage\.googleapis\.com|\/v1beta(?:\/openai)?\/?$|\/openai\/?$|^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(u);
}

// ---- Token estimation (≈ chars / 4 for text & tool schemas; bounded for inline binary blobs)
function estimatePartChars(part) {
  if (!part || typeof part !== 'object') return 0;
  let chars = 0;
  if (typeof part.text === 'string') chars += part.text.length;
  if (part.functionCall) chars += JSON.stringify(part.functionCall).length;
  if (part.functionResponse) chars += JSON.stringify(part.functionResponse).length;
  const blob = part.inlineData || part.inline_data;
  if (blob?.data) {
    const mime = String(blob.mimeType || blob.mime_type || '').toLowerCase();
    if (mime.startsWith('image/')) chars += 258 * 4;
    else chars += Math.min(2048 * 4, Math.max(256 * 4, Math.ceil(String(blob.data).length * 0.03)));
  }
  return chars;
}

export function estimateGeminiPrefixTokens({ systemInstruction, tools, toolConfig, contents } = {}) {
  let chars = 0;
  if (systemInstruction) {
    for (const p of systemInstruction.parts || []) chars += estimatePartChars(p);
  }
  if (Array.isArray(tools) && tools.length) chars += JSON.stringify(tools).length;
  if (toolConfig) chars += JSON.stringify(toolConfig).length;
  if (Array.isArray(contents)) {
    for (const c of contents) {
      for (const p of c?.parts || []) chars += estimatePartChars(p);
    }
  }
  return Math.ceil(chars / 4);
}

// ---- Synchronous pure-JS SHA-256 (works identically in browser ES modules and Node)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667; let h1 = 0xbb67ae85; let h2 = 0x3c6ef372; let h3 = 0xa54ff53a;
  let h4 = 0x510e527f; let h5 = 0x9b05688c; let h6 = 0x1f83d9ab; let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

function stableStringify(val) {
  if (val === null || val === undefined || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map((x) => (x === undefined ? 'null' : stableStringify(x))).join(',')}]`;
  const keys = Object.keys(val).sort();
  const pairs = [];
  for (const k of keys) {
    if (val[k] === undefined) continue;
    pairs.push(`${JSON.stringify(k)}:${stableStringify(val[k])}`);
  }
  return `{${pairs.join(',')}}`;
}

export function computeGeminiPrefixHash({ model = '', systemInstruction = null, tools = null, toolConfig = null, contents = null } = {}) {
  return sha256Hex(stableStringify({
    model: normalizeGeminiModelId(model),
    systemInstruction: systemInstruction || null,
    tools: Array.isArray(tools) && tools.length ? tools : null,
    toolConfig: toolConfig || null,
    contents: Array.isArray(contents) && contents.length ? contents : null,
  }));
}

// ---- Prefix extraction & payload builders
function cleanSystemInstruction(sys) {
  if (!sys || typeof sys !== 'object' || !Array.isArray(sys.parts)) return null;
  const parts = sys.parts.filter((p) => p && typeof p === 'object' && (
    (typeof p.text === 'string' && p.text.length > 0) || p.inlineData || p.inline_data
  ));
  return parts.length ? { ...sys, parts } : null;
}

export function extractGeminiPrefixParts(basePayload = {}) {
  const systemInstruction = cleanSystemInstruction(basePayload.systemInstruction || basePayload.system_instruction);
  const tools = Array.isArray(basePayload.tools) && basePayload.tools.length ? basePayload.tools : null;
  const toolConfig = basePayload.toolConfig || basePayload.tool_config || null;
  const contents = Array.isArray(basePayload.contents) ? basePayload.contents : [];
  let lastUserIdx = -1;
  for (let i = contents.length - 1; i >= 0; i--) {
    if (contents[i]?.role === 'user') { lastUserIdx = i; break; }
  }
  const settled = lastUserIdx > 0 ? contents.slice(0, lastUserIdx) : null;
  return { systemInstruction, tools, toolConfig, contents, lastUserIdx, settled };
}

// Split a Gemini generateContent payload into cached prefix vs uncached tail.
// If `existingCache` already matches the leading `existingCache.cachedTurns` turns + static header,
// keep that exact boundary so subsequent turns reuse the cache without re-creating.
export function splitGeminiPrefix(basePayload = {}, existingCache = null, modelId = '') {
  const { systemInstruction, tools, toolConfig, contents, lastUserIdx, settled } = extractGeminiPrefixParts(basePayload);
  if (!contents.length) return null;
  const normModel = normalizeGeminiModelId(modelId);

  if (
    existingCache
    && existingCache.name
    && existingCache.prefixHash
    && normalizeGeminiModelId(existingCache.model) === normModel
  ) {
    const k = Math.max(0, Math.floor(Number(existingCache.cachedTurns) || 0));
    if (k < contents.length) {
      const candidateContents = k > 0 ? contents.slice(0, k) : null;
      const hash = computeGeminiPrefixHash({
        model: normModel,
        systemInstruction,
        tools,
        toolConfig,
        contents: candidateContents,
      });
      if (hash === existingCache.prefixHash) {
        const estimatedTokens = Number(existingCache.tokens)
          || estimateGeminiPrefixTokens({ systemInstruction, tools, toolConfig, contents: candidateContents });
        return {
          matched: true,
          cachedTurns: k,
          prefixHash: hash,
          systemInstruction,
          tools,
          toolConfig,
          cachedContents: candidateContents,
          remainingContents: contents.slice(k),
          estimatedTokens,
        };
      }
    }
  }

  // Fresh prefix: static header + any settled turns strictly before the latest user message.
  const cachedContents = lastUserIdx > 0 && settled?.length ? settled : null;
  const cachedTurns = cachedContents ? cachedContents.length : 0;
  const remainingContents = contents.slice(cachedTurns);
  if (!remainingContents.length) return null;
  const prefixHash = computeGeminiPrefixHash({
    model: normModel,
    systemInstruction,
    tools,
    toolConfig,
    contents: cachedContents,
  });
  const estimatedTokens = estimateGeminiPrefixTokens({
    systemInstruction,
    tools,
    toolConfig,
    contents: cachedContents,
  });
  return {
    matched: false,
    cachedTurns,
    prefixHash,
    systemInstruction,
    tools,
    toolConfig,
    cachedContents,
    remainingContents,
    estimatedTokens,
  };
}

// Build the POST /v1beta/cachedContents request body.
export function buildGeminiCreateCachePayload({ model, systemInstruction, tools, toolConfig, contents, ttlSeconds = DEFAULT_TTL_UNKNOWN_PRICE_SEC } = {}) {
  const body = {
    model: geminiResourceModel(model),
    ttl: `${Math.max(60, Math.round(Number(ttlSeconds) || DEFAULT_TTL_UNKNOWN_PRICE_SEC))}s`,
  };
  if (systemInstruction) body.systemInstruction = systemInstruction;
  if (Array.isArray(tools) && tools.length) body.tools = tools;
  if (toolConfig) body.toolConfig = toolConfig;
  if (Array.isArray(contents) && contents.length) body.contents = contents;
  return body;
}

// Build a generateContent / streamGenerateContent payload that references `cachedContent`
// and OMITS systemInstruction, tools, toolConfig, and already-cached leading turns.
// Never mutates `basePayload` so uncached fallback stays lossless.
export function buildGeminiCachedGeneratePayload(basePayload = {}, cacheRecord, split = null) {
  const out = { ...basePayload };
  delete out.systemInstruction;
  delete out.system_instruction;
  delete out.tools;
  delete out.toolConfig;
  delete out.tool_config;
  out.cachedContent = cacheRecord.name;
  const k = Math.max(0, Math.floor(Number(cacheRecord.cachedTurns) || 0));
  out.contents = split?.remainingContents
    ? split.remainingContents
    : (Array.isArray(basePayload.contents) ? basePayload.contents.slice(k) : []);
  return out;
}

// ---- Economics gate (parallels shouldWarmCache in public/wire.js)
// Only creates or extends an explicit cache when:
//   expected savings = (inputPrice - cacheReadPrice) * (tokens / 1e6) * expectedFurtherRequests
// exceeds:
//   storageCost * safetyMargin  (plus writeCost on create, if any)
// When catalog/settings prices are unknown, falls back to conservative model-family defaults and a short 5-min TTL.
export function evaluateGeminiCacheEconomics({
  model = null,
  tokens = 0,
  price = null,
  ttlSeconds = null,
  expectedFurtherRequests = 3,
  safetyMargin = 1.2,
} = {}) {
  const baseZero = {
    allow: false,
    allowExtend: false,
    family: '',
    minTokens: 0,
    tokens: Math.max(0, Number(tokens) || 0),
    ttlSeconds: 0,
    ttlHours: 0,
    hasKnownPrice: false,
    inputPer1M: 0,
    cacheReadPer1M: 0,
    discountPer1M: 0,
    storagePer1MPerHour: 0,
    expectedFurtherRequests: Math.max(0, Number(expectedFurtherRequests) || 0),
    expectedSavingsUsd: 0,
    storageCostUsd: 0,
    writeCostUsd: 0,
    createCostUsd: 0,
    extendCostUsd: 0,
    netSavingsUsd: 0,
  };

  const spec = geminiExplicitCacheSpec(model);
  if (!spec) return { ...baseZero, reason: 'unsupported_model' };

  const tok = Math.max(0, Number(tokens) || 0);
  if (tok < spec.minTokens) return { ...baseZero, family: spec.family, minTokens: spec.minTokens, reason: 'below_min_tokens' };

  const hasKnownPrice = Boolean(price && typeof price === 'object' && Number.isFinite(Number(price.input)) && Number(price.input) > 0);
  const inputPer1M = hasKnownPrice ? Number(price.input) : spec.inputPer1M;
  const rawRead = price ? (price.cacheRead ?? price.cache_read) : undefined;
  const cacheReadPer1M = rawRead != null && Number.isFinite(Number(rawRead)) && Number(rawRead) >= 0
    ? Number(rawRead)
    : (hasKnownPrice ? inputPer1M * (spec.cacheReadPer1M / spec.inputPer1M) : spec.cacheReadPer1M);
  const rawWrite = price ? (price.cacheWrite ?? price.cache_write) : undefined;
  const cacheWritePer1M = rawWrite != null && Number.isFinite(Number(rawWrite)) && Number(rawWrite) >= 0 ? Number(rawWrite) : 0;
  const rawStorage = price ? (price.cacheStorage ?? price.cache_storage) : undefined;
  const storagePer1MPerHour = rawStorage != null && Number.isFinite(Number(rawStorage)) && Number(rawStorage) >= 0
    ? Number(rawStorage)
    : spec.storagePer1MPerHour;

  const discountPer1M = Math.max(0, inputPer1M - cacheReadPer1M);
  const expReqs = Math.max(0, Number(expectedFurtherRequests) || 0);
  if (discountPer1M <= 0) {
    return {
      ...baseZero,
      reason: 'no_discount',
      family: spec.family,
      minTokens: spec.minTokens,
      hasKnownPrice,
      inputPer1M,
      cacheReadPer1M,
      storagePer1MPerHour,
      expectedFurtherRequests: expReqs,
    };
  }

  const evalForTtl = (sec) => {
    const ttlHours = sec / 3600;
    const expectedSavingsUsd = (discountPer1M * tok / 1e6) * expReqs;
    const storageCostUsd = (storagePer1MPerHour * tok / 1e6) * ttlHours;
    const writeCostUsd = (cacheWritePer1M * tok / 1e6);
    const createCostUsd = storageCostUsd + writeCostUsd;
    const extendCostUsd = storageCostUsd;
    const allow = expectedSavingsUsd > createCostUsd * safetyMargin;
    const allowExtend = expectedSavingsUsd > extendCostUsd * safetyMargin && extendCostUsd <= createCostUsd;
    return {
      allow,
      allowExtend,
      reason: allow ? 'worth_it' : 'negative_ev',
      family: spec.family,
      minTokens: spec.minTokens,
      tokens: tok,
      ttlSeconds: sec,
      ttlHours,
      hasKnownPrice,
      inputPer1M,
      cacheReadPer1M,
      discountPer1M,
      storagePer1MPerHour,
      expectedFurtherRequests: expReqs,
      expectedSavingsUsd,
      storageCostUsd,
      writeCostUsd,
      createCostUsd,
      extendCostUsd,
      netSavingsUsd: expectedSavingsUsd - createCostUsd,
    };
  };

  if (ttlSeconds != null && Number.isFinite(Number(ttlSeconds)) && Number(ttlSeconds) > 0) {
    return evalForTtl(Math.max(60, Math.round(Number(ttlSeconds))));
  }

  // Known prices: prefer 10 min; fall back to 5 min if 10 min storage is too tight (e.g. Flash-Lite).
  // Unknown prices: keep TTL short (5 min) and renew on activity.
  if (hasKnownPrice) {
    const tenMin = evalForTtl(DEFAULT_TTL_KNOWN_PRICE_SEC);
    if (tenMin.allow) return tenMin;
  }
  return evalForTtl(DEFAULT_TTL_UNKNOWN_PRICE_SEC);
}

export function isGeminiCachedContentError(msg) {
  return /cachedContent|cached_content|CachedContent|cache.*expired|not found.*cached|system_?instruction.*cached|tools.*cached/i.test(String(msg || ''));
}

function errorMessageFromResponse(res) {
  if (!res) return 'Unknown cache error';
  const j = res.json;
  if (j && typeof j === 'object') {
    const m = j.error?.message || (typeof j.error === 'string' ? j.error : '');
    if (m) return String(m);
  }
  return String(res.text || `HTTP ${res.status || 0}`).slice(0, 300);
}

// ---- Stateful explicit-cache manager (cooldowns + create/reuse/extend/replace/fallback)
export function createGeminiCacheManager({
  now = () => Date.now(),
  errorCooldownMs = DEFAULT_ERROR_COOLDOWN_MS,
  quotaCooldownMs = DEFAULT_QUOTA_COOLDOWN_MS,
  renewLeadMs = DEFAULT_RENEW_LEAD_MS,
  expirySafetyMs = DEFAULT_EXPIRY_SAFETY_MS,
} = {}) {
  const cooldowns = new Map(); // "provider:model" -> untilMs

  const cooldownKey = (model) => `${String(model?.provider || 'google').toLowerCase()}:${normalizeGeminiModelId(model?.name || model?.id)}`;

  const isCoolingDown = (model) => {
    if (!model) return false;
    const key = cooldownKey(model);
    const until = cooldowns.get(key) || 0;
    if (!until) return false;
    if (until <= now()) { cooldowns.delete(key); return false; }
    return true;
  };

  const markUnsupported = (model, { status = 0, message = '' } = {}) => {
    if (!model) return;
    const isQuota = status === 429 || /quota|rate.?limit|resource_exhausted|too many/i.test(String(message || ''));
    const ms = isQuota ? quotaCooldownMs : errorCooldownMs;
    cooldowns.set(cooldownKey(model), now() + Math.max(0, ms));
  };

  const clearCooldown = (model) => {
    if (!model) cooldowns.clear();
    else cooldowns.delete(cooldownKey(model));
  };

  // Ensure a Gemini explicit cache is ready (reuse, PATCH-extend, create, or silently fall back).
  async function ensureCache({
    enabled = true,
    noCache = false,
    model = null,
    basePayload = null,
    session = null,
    price = null,
    baseUrl = '',
    wire = '',
    expectedFurtherRequests = 3,
    ttlSeconds = null,
    signal = null,
    request = null,
  } = {}) {
    if (!enabled || noCache || !session || !model || !basePayload || typeof request !== 'function') {
      return { cache: null, payload: basePayload, action: 'skipped', reason: !enabled ? 'disabled' : noCache ? 'no_cache' : 'no_session' };
    }
    if (model.noGeminiNative || model.noCache) {
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'model_opt_out' };
    }
    if (!isGoogleAiStudioBase(baseUrl, wire)) {
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'non_google_base' };
    }
    const spec = geminiExplicitCacheSpec(model);
    if (!spec) {
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'unsupported_model' };
    }
    if (isCoolingDown(model)) {
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'cooldown' };
    }

    const modelId = normalizeGeminiModelId(model.name || model.id);
    const existing = session.geminiCache && typeof session.geminiCache === 'object' && session.geminiCache.name
      ? session.geminiCache
      : null;

    const split = splitGeminiPrefix(basePayload, existing, modelId);
    if (!split || !split.remainingContents.length) {
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'empty_contents' };
    }

    const safeRequest = async (opts) => {
      try {
        const res = await request(opts);
        if (res && typeof res === 'object') return res;
        return { ok: false, status: 0, json: null, text: 'empty response' };
      } catch (e) {
        return { ok: false, status: 0, json: null, text: String(e?.message || e), aborted: Boolean(opts?.signal?.aborted || e?.name === 'AbortError') };
      }
    };

    const bestEffortDelete = async (oldCache) => {
      if (!oldCache?.name) return false;
      const exp = Date.parse(oldCache.expireTime || '');
      if (Number.isFinite(exp) && exp <= now()) return false;
      const cachePath = oldCache.name.startsWith('/') ? oldCache.name : `/${oldCache.name}`;
      const delSig = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(3000) : undefined;
      try {
        await safeRequest({ method: 'DELETE', path: cachePath, signal: delSig });
        return true;
      } catch {
        return false;
      }
    };

    // 1. Existing cache matches prefixHash & model.
    let abandoned = null;
    if (split.matched && existing) {
      const expMs = Date.parse(existing.expireTime || '');
      const remainingMs = Number.isFinite(expMs) ? expMs - now() : 0;

      if (remainingMs > renewLeadMs) {
        return {
          cache: existing,
          payload: buildGeminiCachedGeneratePayload(basePayload, existing, split),
          action: 'reuse',
          reason: 'hit',
        };
      }

      if (remainingMs > 0) {
        const econ = evaluateGeminiCacheEconomics({
          model,
          tokens: existing.tokens || split.estimatedTokens,
          price,
          ttlSeconds,
          expectedFurtherRequests,
        });
        if (econ.allowExtend) {
          const cachePath = existing.name.startsWith('/') ? existing.name : `/${existing.name}`;
          const res = await safeRequest({
            method: 'PATCH',
            path: `${cachePath}?updateMask=ttl`,
            body: { ttl: `${econ.ttlSeconds}s` },
            signal,
          });
          if (res.ok) {
            const updated = {
              ...existing,
              expireTime: res.json?.expireTime || new Date(now() + econ.ttlSeconds * 1000).toISOString(),
              tokens: Number(res.json?.usageMetadata?.totalTokenCount) || existing.tokens || split.estimatedTokens,
            };
            session.geminiCache = updated;
            return {
              cache: updated,
              payload: buildGeminiCachedGeneratePayload(basePayload, updated, split),
              action: 'extend',
              reason: 'extended',
              sessionDirty: true,
              econ,
            };
          }
          if (res.aborted) {
            return { cache: null, payload: basePayload, action: 'fallback', reason: 'aborted' };
          }
          if (res.status === 404) {
            // Cache expired early on server: clear and fall through to re-create.
            delete session.geminiCache;
          } else {
            const msg = errorMessageFromResponse(res);
            markUnsupported(model, { status: res.status, message: msg });
            return { cache: null, payload: basePayload, action: 'fallback', reason: 'extend_error', status: res.status, error: msg };
          }
        } else if (remainingMs > expirySafetyMs) {
          // Not economical to pay for another TTL extension, but still valid for this turn.
          return {
            cache: existing,
            payload: buildGeminiCachedGeneratePayload(basePayload, existing, split),
            action: 'reuse',
            reason: 'not_worth_extending',
            econ,
          };
        } else {
          delete session.geminiCache;
          return { cache: null, payload: basePayload, action: 'skipped', reason: econ.reason, sessionDirty: true, econ };
        }
      } else {
        // Already expired: clear and fall through to create a fresh cache.
        delete session.geminiCache;
      }
    } else if (existing) {
      // Prefix hash or model changed: existing cache is abandoned.
      abandoned = existing;
    }

    // 2. Create a new cache (fresh split includes any settled turns when recreating after expiry).
    const freshSplit = split.matched ? splitGeminiPrefix(basePayload, null, modelId) : split;
    if (!freshSplit || !freshSplit.remainingContents.length) {
      if (abandoned) {
        delete session.geminiCache;
        await bestEffortDelete(abandoned);
      }
      return { cache: null, payload: basePayload, action: 'skipped', reason: 'empty_contents', sessionDirty: Boolean(abandoned) };
    }

    const econ = evaluateGeminiCacheEconomics({
      model,
      tokens: freshSplit.estimatedTokens,
      price,
      ttlSeconds,
      expectedFurtherRequests,
    });
    if (!econ.allow) {
      let deletedOld = false;
      if (abandoned) {
        delete session.geminiCache;
        deletedOld = await bestEffortDelete(abandoned);
      }
      return {
        cache: null,
        payload: basePayload,
        action: 'skipped',
        reason: econ.reason,
        deletedOld,
        sessionDirty: Boolean(abandoned),
        econ,
      };
    }

    const createBody = buildGeminiCreateCachePayload({
      model: modelId,
      systemInstruction: freshSplit.systemInstruction,
      tools: freshSplit.tools,
      toolConfig: freshSplit.toolConfig,
      contents: freshSplit.cachedContents,
      ttlSeconds: econ.ttlSeconds,
    });
    const res = await safeRequest({ method: 'POST', path: '/cachedContents', body: createBody, signal });
    if (res.ok && res.json?.name) {
      const created = {
        name: String(res.json.name),
        expireTime: res.json.expireTime || new Date(now() + econ.ttlSeconds * 1000).toISOString(),
        prefixHash: freshSplit.prefixHash,
        model: modelId,
        tokens: Number(res.json.usageMetadata?.totalTokenCount) || freshSplit.estimatedTokens,
        cachedTurns: freshSplit.cachedTurns,
      };
      session.geminiCache = created;
      let deletedOld = false;
      if (abandoned && abandoned.name !== created.name) {
        deletedOld = await bestEffortDelete(abandoned);
      }
      return {
        cache: created,
        payload: buildGeminiCachedGeneratePayload(basePayload, created, freshSplit),
        action: existing ? 'recreate' : 'create',
        reason: 'created',
        deletedOld,
        sessionDirty: true,
        econ,
      };
    }

    if (res.aborted) {
      return { cache: null, payload: basePayload, action: 'fallback', reason: 'aborted' };
    }
    const msg = errorMessageFromResponse(res);
    markUnsupported(model, { status: res.status, message: msg });
    let deletedOld = false;
    if (abandoned) {
      delete session.geminiCache;
      deletedOld = await bestEffortDelete(abandoned);
    }
    return {
      cache: null,
      payload: basePayload,
      action: 'fallback',
      reason: 'create_error',
      status: res.status,
      error: msg,
      deletedOld,
      sessionDirty: Boolean(abandoned),
    };
  }

  // Handle a generateContent / streamGenerateContent error when `cachedContent` was sent.
  // Returns true if the caller should retry once with the uncached basePayload.
  function handleGenerateError({ model, session, error = '', status = 0 } = {}) {
    const msg = String(error?.message || error || '');
    const st = Number(status || error?.status) || 0;
    const looksLikeCacheErr = st === 404 || isGeminiCachedContentError(msg)
      || (st === 400 && /invalid_argument|cached|system_?instruction|tools/i.test(msg));
    if (!looksLikeCacheErr) return false;
    if (session && typeof session === 'object') delete session.geminiCache;
    // A plain 404 (expired cache) clears session.geminiCache without banning the model;
    // 400/403/429 puts the model in cooldown so subsequent turns don't repeat failing cache calls.
    if (st !== 404 || !/not found|expired/i.test(msg)) {
      markUnsupported(model, { status: st, message: msg });
    }
    return true;
  }

  return {
    ensureCache,
    handleGenerateError,
    isCoolingDown,
    markUnsupported,
    clearCooldown,
  };
}
