// Virtual model auto-router (pure ESM, zero Node dependencies: importable by both the app page and the CLI).
// Dispatches each user turn to a physical (provider, model, effort) based on simple signals:
// attachments needing vision/PDF/audio, tool-heavy coding words, message length, quick questions (public/quickask.js),
// offline fallback to local Ollama models, and user-configurable rules in settings.virtualModels.
// Tool-call follow-ups and retries within the same turn stay sticky to the physical model that began the turn.
import { quickAsk, quickMath } from '../public/quickask.js';
import { supportsNativePdf, supportsNativeAudio, supportsNativeVideo } from '../public/wire.js';

export const VIRTUAL_PROVIDER = 'router';
export const DEFAULT_VIRTUAL_MODEL = {
  id: 'auto',
  provider: VIRTUAL_PROVIDER,
  name: 'auto',
  label: 'Auto Router',
  virtual: true,
  caps: ['completion', 'tools', 'vision', 'thinking'],
  ctx: 200000,
  description: 'Picks a model per turn by task, vision, tools and offline state',
};

const CODING_WORDS_RE = /\b(?:code|codebase|repo|repository|refactor|debug|bug|fix|implement|architect|architecture|compile|build|test|tests|unit test|pytest|jest|vitest|typescript|javascript|python|rust|golang|c\+\+|sql|postgres|sqlite|regex|api|endpoint|schema|migration|docker|git|diff|merge|rebase|stack ?trace|exception|traceback|crash|lint|typecheck|benchmark|optimiz(?:e|ation)|deploy|ci\/cd|function|class|module|package\.json|dockerfile|webpack|vite|electron)\b/gi;
const CODE_SYNTAX_RE = /```|\b[\w./-]+\.(?:js|mjs|cjs|ts|tsx|jsx|py|rs|go|java|kt|cs|cpp|c|h|rb|php|sql|sh|ps1|json|yaml|yml|toml|html|css)\b|(?:=>|===|!==|\bconst\s+\w+|\bfunction\s+\w+|\bdef\s+\w+|\bclass\s+\w+)/i;
const VISION_ASK_RE = /\b(?:image|picture|photo|screenshot|diagram|chart|graph|slide|ui|layout|color|pixel|look at|what(?:'s| is) in (?:this|the) (?:image|pic|photo|screenshot))\b/i;

const FAST_NAME_RE = /(?:haiku|flash|mini|nano|lite|instant|small|spark|turbo|fast|\b(?:1|2|3|4|7|8)b\b|e[24]b)/i;
const STRONG_NAME_RE = /(?:opus|sonnet|gpt-5(?:\.[1-9]|-pro)?\b|gpt-6|codex|\bo[134](?:-pro)?\b|deepseek-v4-pro|deepseek-reasoner|kimi-k[23]|devstral|codestral|coder|large|max|ultra|grok-4|gemini-[23]\.?[0-9]*-pro|pro\b)/i;
const CODING_SPECIALIST_RE = /(?:codex|coder|codestral|devstral|sonnet|opus|deepseek|kimi-k2\.7-code|gpt-5\.[2-9]|gpt-6)/i;
const BALANCED_NAME_RE = /(?:sonnet|gpt-5|gpt-4\.1|gpt-4o|gemini-2\.5-flash|gemini-3.*flash|deepseek|kimi|glm-5|qwen3)/i;
const VALID_EFFORTS = new Set(['off', 'on', 'low', 'medium', 'high']);

export function isVirtualModel(ref) {
  if (!ref) return false;
  if (typeof ref === 'string') return /^router:/i.test(ref.trim());
  return ref.provider === VIRTUAL_PROVIDER || ref.virtual === true;
}

export function parseVirtualRef(ref) {
  if (!ref) return '';
  if (typeof ref === 'string') {
    const s = ref.trim();
    return /^router:/i.test(s) ? s.slice(7).trim() || 'auto' : '';
  }
  return ref.provider === VIRTUAL_PROVIDER ? String(ref.name || ref.id || 'auto').trim() : '';
}

export function virtualModelsFromSettings(settings = {}) {
  const map = settings?.virtualModels && typeof settings.virtualModels === 'object' ? settings.virtualModels : {};
  const list = [{
    ...DEFAULT_VIRTUAL_MODEL,
    ...(map.auto && typeof map.auto === 'object' && typeof map.auto.label === 'string' && map.auto.label.trim()
      ? { label: map.auto.label.trim() } : {}),
  }];
  for (const [id, cfg] of Object.entries(map)) {
    const clean = String(id || '').trim();
    if (!clean || clean === 'auto' || !cfg || typeof cfg !== 'object') continue;
    list.push({
      id: clean,
      provider: VIRTUAL_PROVIDER,
      name: clean,
      label: typeof cfg.label === 'string' && cfg.label.trim() ? cfg.label.trim() : `Router: ${clean}`,
      virtual: true,
      caps: ['completion', 'tools', 'vision', 'thinking'],
      ctx: 200000,
      description: typeof cfg.description === 'string' ? cfg.description : 'Custom virtual router model',
    });
  }
  return list;
}

export function classifyTurn({ text = '', attachments = [], mode = 'agent', hasHistoryImages = false } = {}) {
  const s = String(text || '').trim();
  const list = Array.isArray(attachments) ? attachments : [];
  const hasImage = list.some((a) => a?.kind === 'image');
  const needsPdf = list.some((a) => a?.kind === 'pdf');
  const needsAudio = list.some((a) => a?.kind === 'audio');
  const needsVideo = list.some((a) => a?.kind === 'video');
  const needsVision = hasImage || (hasHistoryImages && VISION_ASK_RE.test(s));
  const needsTools = mode !== 'chat';

  const codeMatches = s ? (s.match(CODING_WORDS_RE) || []).length : 0;
  const hasCodeSyntax = CODE_SYNTAX_RE.test(s);
  const codingScore = codeMatches + (hasCodeSyntax ? 2 : 0) + (mode === 'goal' || mode === 'boost' ? 2 : mode === 'plan' ? 1 : 0);
  const isCoding = codingScore >= 2 || (hasCodeSyntax && mode !== 'chat');

  const wordCount = s ? s.split(/\s+/).filter(Boolean).length : 0;
  const isLong = s.length >= 1200 || wordCount >= 200;

  const isQuick = !list.length && !hasImage && !needsPdf && !needsAudio && !needsVideo && !isCoding && !isLong
    && mode !== 'goal' && mode !== 'boost' && mode !== 'plan'
    && (quickAsk(s, { attachments: list.length }) || quickMath(s, { attachments: list.length }));

  let tier = 'default';
  if (needsVideo) tier = 'video';
  else if (needsAudio) tier = 'audio';
  else if (needsPdf) tier = 'pdf';
  else if (needsVision) tier = 'vision';
  else if (isQuick) tier = 'quick';
  else if (isCoding) tier = 'coding';
  else if (isLong) tier = 'long';

  return {
    needsVision,
    needsPdf,
    needsAudio,
    needsVideo,
    needsTools,
    isQuick,
    isCoding,
    isLong,
    codingScore,
    length: s.length,
    tier,
  };
}

const isLocalModel = (m) => !!m && (m.provider === 'ollama' || m.local === true);
const hasVisionCap = (m) => !!m && (m.vision === 1 || m.vision === true || (Array.isArray(m.caps) && m.caps.includes('vision')));
const hasToolsCap = (m) => !!m && m.tools !== false && ((Array.isArray(m.caps) && m.caps.includes('tools')) || m.provider !== 'ollama');

function parseTargetSpec(spec) {
  if (!spec) return null;
  if (typeof spec === 'string') {
    const raw = spec.trim();
    if (!raw) return null;
    const i = raw.indexOf(':');
    return i > 0 ? { provider: raw.slice(0, i), name: raw.slice(i + 1), effort: '' } : { provider: '', name: raw, effort: '' };
  }
  if (typeof spec === 'object') {
    const effort = VALID_EFFORTS.has(String(spec.effort || '')) ? String(spec.effort) : '';
    if (typeof spec.model === 'string') {
      const parsed = parseTargetSpec(spec.model);
      return parsed ? { ...parsed, effort: effort || parsed.effort } : null;
    }
    if (spec.provider && spec.name) return { provider: String(spec.provider), name: String(spec.name), effort };
    if (spec.name) return { provider: '', name: String(spec.name), effort };
  }
  return null;
}

function findCandidate(pool, spec) {
  const target = parseTargetSpec(spec);
  if (!target) return null;
  const hit = pool.find((m) => (target.provider ? m.provider === target.provider && m.name === target.name : m.name === target.name))
    || pool.find((m) => (target.provider ? m.provider === target.provider && m.name.toLowerCase() === target.name.toLowerCase() : m.name.toLowerCase() === target.name.toLowerCase()));
  return hit ? { model: hit, effort: target.effort } : null;
}

function ruleMatches(when, { signals, text, mode, online }) {
  if (!when || typeof when !== 'object') return false;
  if (typeof when.offline === 'boolean' && when.offline !== !online) return false;
  if (when.mode) {
    const modes = Array.isArray(when.mode) ? when.mode : [when.mode];
    if (!modes.includes(mode)) return false;
  }
  if (typeof when.hasImage === 'boolean' && when.hasImage !== signals.needsVision) return false;
  if (typeof when.vision === 'boolean' && when.vision !== signals.needsVision) return false;
  if (typeof when.hasPdf === 'boolean' && when.hasPdf !== signals.needsPdf) return false;
  if (typeof when.pdf === 'boolean' && when.pdf !== signals.needsPdf) return false;
  if (typeof when.hasAudio === 'boolean' && when.hasAudio !== signals.needsAudio) return false;
  if (typeof when.audio === 'boolean' && when.audio !== signals.needsAudio) return false;
  if (typeof when.hasVideo === 'boolean' && when.hasVideo !== signals.needsVideo) return false;
  if (typeof when.video === 'boolean' && when.video !== signals.needsVideo) return false;
  if (typeof when.quick === 'boolean' && when.quick !== signals.isQuick) return false;
  if (typeof when.coding === 'boolean' && when.coding !== signals.isCoding) return false;
  if (typeof when.long === 'boolean' && when.long !== signals.isLong) return false;
  if (typeof when.minLength === 'number' && signals.length < when.minLength) return false;
  if (typeof when.maxLength === 'number' && signals.length > when.maxLength) return false;
  if (typeof when.regex === 'string' && when.regex.trim() && when.regex.length <= 200) {
    try {
      if (!new RegExp(when.regex, 'i').test(String(text || ''))) return false;
    } catch { return false; }
  }
  return true;
}

export function scoreCandidate(m, signals, { online = true, mode = 'agent' } = {}) {
  let score = 0;
  const name = String(m?.name || '');
  const fast = FAST_NAME_RE.test(name);
  const strong = STRONG_NAME_RE.test(name) && !fast;
  const balanced = BALANCED_NAME_RE.test(name);
  const local = isLocalModel(m);

  if (signals.needsVideo) {
    if (supportsNativeVideo(m)) score += 120;
    else if (hasVisionCap(m)) score += 60;
    else score -= 30;
  }
  if (signals.needsAudio) score += supportsNativeAudio(m) ? 120 : -20;
  if (signals.needsPdf) {
    if (supportsNativePdf(m)) score += 120;
    else if (hasVisionCap(m)) score += 30;
  }
  if (signals.needsVision) score += hasVisionCap(m) ? 110 : -40;
  if (signals.needsTools) score += hasToolsCap(m) ? 35 : -35;

  if (signals.isQuick) {
    if (fast) score += 55;
    else if (strong) score -= 25;
    if (local) score += 8; // local model answers quick prompts fast and free when available
  } else if (signals.isCoding || mode === 'goal' || mode === 'boost') {
    if (strong) score += 55;
    if (CODING_SPECIALIST_RE.test(name)) score += 25;
    if (fast && !CODING_SPECIALIST_RE.test(name)) score -= 15;
    if ((m.ctx || 0) >= 128000) score += 10;
    if (online && !local) score += 10;
  } else if (signals.isLong) {
    if ((m.ctx || 0) >= 200000) score += 45;
    else if ((m.ctx || 0) >= 100000) score += 25;
    if (strong) score += 20;
    if (online && !local) score += 8;
  } else {
    if (balanced) score += 30;
    if (fast) score += 12;
    if (online && !local) score += 5;
  }
  return score;
}

function defaultEffortFor(signals, mode) {
  if (signals.isQuick) return 'off';
  if (mode === 'boost' || mode === 'goal') return 'high';
  if (signals.isCoding) return signals.codingScore >= 4 ? 'high' : 'medium';
  if (signals.isLong || signals.needsPdf) return 'medium';
  return 'on';
}

export function routeTurn({
  virtualModel = DEFAULT_VIRTUAL_MODEL,
  text = '',
  attachments = [],
  mode = 'agent',
  hasHistoryImages = false,
  candidates = [],
  online = true,
  settings = {},
  sticky = null,
} = {}) {
  const virtualId = parseVirtualRef(virtualModel) || 'auto';
  const virtualRef = `${VIRTUAL_PROVIDER}:${virtualId}`;

  // Tool-call follow-ups and retries stay sticky to the physical model that started the turn.
  if (sticky && sticky.provider && sticky.name) {
    return { ...sticky, sticky: true, virtual: sticky.virtual || virtualRef };
  }

  const physical = (Array.isArray(candidates) ? candidates : []).filter((m) => m && m.provider && m.name && !isVirtualModel(m));
  if (!physical.length) return null;

  const locals = physical.filter(isLocalModel);
  const offlineFallback = !online && locals.length > 0;
  const pool = offlineFallback ? locals : (!online ? [] : physical);
  if (!pool.length) return null;

  const signals = classifyTurn({ text, attachments, mode, hasHistoryImages });
  const cfg = settings?.virtualModels && typeof settings.virtualModels[virtualId] === 'object' ? settings.virtualModels[virtualId] : {};
  const fallbackEffort = defaultEffortFor(signals, mode);

  const finish = (model, effort, reason) => ({
    provider: model.provider,
    name: model.name,
    model,
    effort: VALID_EFFORTS.has(effort) ? effort : fallbackEffort,
    reason,
    signals,
    virtual: virtualRef,
    offlineFallback,
    sticky: false,
  });

  // 1. Ordered user rules in settings.virtualModels.<id>.rules
  if (Array.isArray(cfg.rules)) {
    for (const rule of cfg.rules) {
      if (!rule || typeof rule !== 'object') continue;
      if (!ruleMatches(rule.when, { signals, text, mode, online })) continue;
      const found = findCandidate(pool, rule.model || rule);
      if (found) return finish(found.model, rule.effort || found.effort, String(rule.reason || 'rule'));
    }
  }

  // 2. Named slots in settings.virtualModels.<id>
  const slotOrder = [];
  if (offlineFallback) slotOrder.push(['offline', 'offline fallback']);
  if (signals.needsVideo) slotOrder.push(['video', 'video']);
  if (signals.needsAudio) slotOrder.push(['audio', 'audio']);
  if (signals.needsPdf) slotOrder.push(['pdf', 'pdf']);
  if (signals.needsVision) slotOrder.push(['vision', 'vision']);
  if (signals.isQuick) slotOrder.push(['fast', 'quick question'], ['quick', 'quick question']);
  if (signals.isCoding) slotOrder.push(['coding', 'coding']);
  if (signals.isLong) slotOrder.push(['long', 'long message']);
  if (signals.tier === 'default') slotOrder.push(['default', 'default']);

  for (const [slot, label] of slotOrder) {
    if (!cfg[slot]) continue;
    const found = findCandidate(pool, cfg[slot]);
    if (found) return finish(found.model, found.effort, offlineFallback && slot !== 'offline' ? `offline · ${label}` : label);
  }

  // 3. Heuristic scoring over the available pool
  let best = pool[0];
  let bestScore = -Infinity;
  for (const m of pool) {
    const sc = scoreCandidate(m, signals, { online, mode });
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  const reasonMap = {
    video: 'video attachment',
    audio: 'audio attachment',
    pdf: 'pdf attachment',
    vision: 'vision attachment',
    quick: 'quick question',
    coding: 'coding task',
    long: 'long prompt',
    default: 'balanced',
  };
  const baseReason = reasonMap[signals.tier] || 'balanced';
  const reason = offlineFallback ? `offline (${baseReason})` : baseReason;

  // If tier is default and user configured a default slot that wasn't tried (none here, already tried above),
  // otherwise return the best heuristic match.
  return finish(best, fallbackEffort, reason);
}

// Sticky per-turn router state: locks the first physical model picked for a user turn until reset().
export function createTurnRouter() {
  let active = null;
  return {
    resolve(args) {
      if (active) return { ...active, sticky: true };
      const picked = routeTurn(args);
      if (picked) active = picked;
      return picked;
    },
    current() { return active; },
    reset() { active = null; },
  };
}

export function formatRoutedLabel(routed) {
  if (!routed?.name) return '';
  const head = parseVirtualRef(routed.virtual) || 'auto';
  return `${head} \u2192 ${routed.name}`;
}
