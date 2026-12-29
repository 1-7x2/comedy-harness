// Structured long-term memory store, lossless migration, and Auto-Dream consolidation (Step 24).
//
// Layout inside <data>/memory/:
//   index.json                 compact metadata index (topics + entries, fast to read)
//   MEMORY.md                  human-readable index pointing to scoped topic notes
//   user.md                    facts about the user
//   preferences.md             preferences & standing rules
//   debugging-lessons.md       reusable debugging lessons & gotchas
//   project/<slug>.md          project-scoped memories
//
// Legacy flat `settings.memories` arrays migrate losslessly on first sync and stay 100% compatible with
// comedy-harness-memory v1 JSON import/export.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { cleanAnswer } from '../public/leaks.js';
import {
  MEM_CATS,
  keepChats,
  memTokens,
  memSimilar,
  vetMemory,
  sameProjectScope,
  topicForMemory,
  normalizeMemoryEntry,
  rankMemoriesBM25,
  VALID_TOPIC_RE,
} from '../public/memory.js';

export const MEMORY_STORE_VERSION = 1;
export const MEMORY_EXPORT_FORMAT = 'comedy-harness-memory';

const META_COMMENT_RE = /^<!--\s*ch-mem\s+(\{[\s\S]*?\})\s*-->$/;
const hashOf = (s) => crypto.createHash('sha1').update(String(s || '')).digest('hex').slice(0, 12);
const makeMemId = () => `m_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;

async function atomicWrite(file, content) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, content, 'utf8');
  await fsp.rename(tmp, file);
}

function topicRelFile(topic) {
  const t = VALID_TOPIC_RE.test(String(topic || '')) ? String(topic) : 'user';
  return `${t}.md`;
}

function renderTopicMarkdown(topic, entries) {
  const title = topic.startsWith('project/')
    ? `Project Memory (${topic.slice('project/'.length)})`
    : topic === 'preferences'
      ? 'Preferences & Rules'
      : topic === 'debugging-lessons'
        ? 'Debugging Lessons'
        : 'User Facts';
  const lines = [`# ${title}`, ''];
  for (const e of entries) {
    const { text, ...meta } = e;
    lines.push(`<!-- ch-mem ${JSON.stringify(meta)} -->`);
    lines.push(`- ${text}`);
  }
  lines.push('');
  return lines.join('\n');
}

function parseTopicMarkdown(markdown, topic) {
  const lines = String(markdown || '').split(/\r?\n/);
  const out = [];
  let pendingMeta = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const cm = META_COMMENT_RE.exec(line);
    if (cm) {
      try { pendingMeta = JSON.parse(cm[1]); } catch { pendingMeta = null; }
      continue;
    }
    if (line.startsWith('- ')) {
      const text = line.slice(2).trim();
      if (!text) { pendingMeta = null; continue; }
      const entry = normalizeMemoryEntry({
        id: pendingMeta?.id || makeMemId(),
        category: pendingMeta?.category || 'note',
        source: pendingMeta?.source || 'you',
        created: pendingMeta?.created || Date.now(),
        ...(pendingMeta || {}),
        text,
        topic: pendingMeta?.topic || topic,
      });
      if (entry) out.push(entry);
      pendingMeta = null;
    }
  }
  return out;
}

function renderIndexMarkdown(topics) {
  const lines = ['# Comedy Harness Memory Index', ''];
  const names = Object.keys(topics).sort((a, b) => {
    const order = ['user', 'preferences', 'debugging-lessons'];
    const ia = order.indexOf(a); const ib = order.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });
  if (!names.length) {
    lines.push('_No memories stored yet._', '');
    return lines.join('\n');
  }
  for (const name of names) {
    const t = topics[name];
    lines.push(`- [${name}](${t.file}) — ${t.count} note${t.count === 1 ? '' : 's'}${t.project ? ` (${t.project})` : ''}`);
  }
  lines.push('');
  return lines.join('\n');
}

// ------------------------------------------------------------------ structured disk store
export function createMemoryStore(dataDir) {
  const root = path.join(dataDir, 'memory');
  const indexFile = path.join(root, 'index.json');
  const indexMd = path.join(root, 'MEMORY.md');

  function topicPath(topic) {
    const rel = topicRelFile(topic);
    const full = path.resolve(root, rel);
    if (!full.startsWith(path.resolve(root))) throw new Error(`Invalid memory topic: ${topic}`);
    return full;
  }

  async function readIndex() {
    try {
      const parsed = JSON.parse(await fsp.readFile(indexFile, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* not migrated yet */ }
    return { version: MEMORY_STORE_VERSION, updated: 0, topics: {}, entries: [] };
  }

  async function readTopic(topic) {
    if (!VALID_TOPIC_RE.test(String(topic || ''))) throw new Error(`Invalid memory topic: ${topic}`);
    try {
      const md = await fsp.readFile(topicPath(topic), 'utf8');
      return { topic, file: topicRelFile(topic), markdown: md, entries: parseTopicMarkdown(md, topic) };
    } catch {
      return { topic, file: topicRelFile(topic), markdown: '', entries: [] };
    }
  }

  // Losslessly migrates/syncs a flat settings.memories array into index.json + MEMORY.md + scoped topic files.
  async function syncFromList(memories = []) {
    const list = (Array.isArray(memories) ? memories : [])
      .map((m) => normalizeMemoryEntry(m))
      .filter((m) => m && m.text.length > 0)
      .map((m) => (m.id ? m : { ...m, id: makeMemId() }));

    const byTopic = new Map();
    for (const m of list) {
      const t = topicForMemory(m);
      m.topic = t;
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(m);
    }

    await fsp.mkdir(root, { recursive: true });
    const prevIndex = await readIndex();
    const prevTopics = new Set(Object.keys(prevIndex.topics || {}));

    const topics = {};
    for (const [topic, entries] of byTopic.entries()) {
      const file = topicRelFile(topic);
      const latest = entries.reduce((mx, e) => Math.max(mx, Number(e.updated || e.created || 0)), 0);
      const proj = entries.find((e) => e.project)?.project || '';
      topics[topic] = {
        file,
        count: entries.length,
        updated: latest,
        ...(proj ? { project: proj } : {}),
      };
      await atomicWrite(topicPath(topic), renderTopicMarkdown(topic, entries));
      prevTopics.delete(topic);
    }

    // Remove topic files that are now empty.
    for (const oldTopic of prevTopics) {
      try { await fsp.rm(topicPath(oldTopic), { force: true }); } catch { /* ignore */ }
    }

    const index = {
      version: MEMORY_STORE_VERSION,
      updated: Date.now(),
      topics,
      entries: list.map((m) => ({
        id: m.id,
        topic: m.topic,
        category: m.category,
        source: m.source || 'you',
        created: m.created || 0,
        ...(m.updated ? { updated: m.updated } : {}),
        ...(m.muted ? { muted: true } : {}),
        ...(m.core !== undefined ? { core: m.core } : {}),
        ...(m.project ? { project: m.project } : {}),
        hash: hashOf(`${m.topic}|${m.project || ''}|${m.text}`),
        snippet: m.text.slice(0, 120),
      })),
    };

    await atomicWrite(indexFile, JSON.stringify(index, null, 2));
    await atomicWrite(indexMd, renderIndexMarkdown(topics));
    return { count: list.length, topics: Object.keys(topics), index, memories: list };
  }

  // Reconstructs the full list of memory entries from the topic notes on disk. Returns null if store does not exist yet.
  async function loadAll() {
    if (!fs.existsSync(indexFile)) return null;
    const idx = await readIndex();
    const all = [];
    const seen = new Set();
    for (const topic of Object.keys(idx.topics || {})) {
      const { entries } = await readTopic(topic);
      for (const e of entries) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        all.push(e);
      }
    }
    return all;
  }

  function exists() {
    return fs.existsSync(indexFile);
  }

  return {
    root,
    indexFile,
    indexMd,
    exists,
    readIndex,
    readTopic,
    syncFromList,
    loadAll,
    retrieve: (memories, query, opts) => rankMemoriesBM25(memories, query, opts),
  };
}

// ------------------------------------------------------------------ compatible import / export
export function exportMemoryFile(memories = []) {
  const list = (Array.isArray(memories) ? memories : []).map((m) => {
    const n = normalizeMemoryEntry(m);
    if (!n) return null;
    return {
      text: n.text,
      category: n.category,
      source: n.source || 'you',
      created: n.created || Date.now(),
      ...(n.updated ? { updated: n.updated } : {}),
      ...(n.muted ? { muted: true } : {}),
      ...(n.project ? { project: n.project } : {}),
      ...(n.topic ? { topic: n.topic } : {}),
      ...(n.core !== undefined ? { core: n.core } : {}),
    };
  }).filter(Boolean);
  return {
    format: MEMORY_EXPORT_FORMAT,
    version: 1,
    exported: new Date().toISOString(),
    memories: list,
  };
}

export function importMemoryFile(raw, existing = []) {
  let items;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      items = Array.isArray(j) ? j : Array.isArray(j?.memories) ? j.memories : Array.isArray(j?.settings?.memories) ? j.settings.memories : null;
      if (!items) throw new Error('this file has no memories in it');
    } catch (e) {
      if (/^\s*[[{]/.test(raw)) throw e.message.includes('no memories') ? e : new Error('the file isn’t valid JSON');
      items = raw.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && !l.startsWith('#'));
    }
  } else if (raw && typeof raw === 'object') {
    items = Array.isArray(raw) ? raw : Array.isArray(raw.memories) ? raw.memories : Array.isArray(raw.settings?.memories) ? raw.settings.memories : null;
  }
  if (!Array.isArray(items)) throw new Error('this file has no memories in it');

  const list = (Array.isArray(existing) ? existing : []).map((x) => normalizeMemoryEntry(x)).filter(Boolean);
  const totals = { added: 0, updated: 0, skipped: 0 };
  for (const it of items.slice(0, 500)) {
    const text = String(typeof it === 'string' ? it : it?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (text.length < 4 || !vetMemory({ text }, { source: 'you', gate: { explicit: true } }).ok) { totals.skipped++; continue; }
    const project = typeof it === 'object' && it?.project ? String(it.project) : '';
    const at = list.findIndex((x) => memSimilar(x.text, text) >= 0.75 && sameProjectScope(x.project, project));
    const category = MEM_CATS.includes(it?.category) ? it.category : 'note';
    const topic = typeof it === 'object' && it?.topic ? it.topic : undefined;
    const core = typeof it === 'object' && typeof it?.core === 'boolean' ? it.core : undefined;
    if (at < 0 && list.length >= 200) { totals.skipped++; continue; } // (full: what is there already stays)
    if (at < 0) {
      const entry = normalizeMemoryEntry({
        id: makeMemId(),
        text,
        category,
        source: ['you', 'agent', 'auto'].includes(it?.source) ? it.source : 'you',
        created: Number(it?.created) || Date.now(),
        muted: !!it?.muted,
        ...(project ? { project } : {}),
        ...(topic ? { topic } : {}),
        ...(core !== undefined ? { core } : {}),
      });
      list.push(entry);
      totals.added++;
    } else if (list[at].text !== text && Number(it?.updated || it?.created || 0) > Number(list[at].updated || list[at].created || 0)) {
      list[at] = normalizeMemoryEntry({
        ...list[at],
        text,
        category,
        updated: Number(it.updated || it.created),
        ...(topic ? { topic } : {}),
        ...(core !== undefined ? { core } : {}),
      });
      totals.updated++;
    } else {
      totals.skipped++;
    }
  }
  return { memories: list.slice(-200), ...totals };
}

// ------------------------------------------------------------------ Auto-Dream consolidation
const NEG_POLARITY_RE = /\b(?:never|don'?t|do not|no longer|stopped using|avoid|dislike|hate|without|not use|not prefer|off)\b/i;
const POS_POLARITY_RE = /\b(?:always|prefer|prefers|use|uses|using|like|likes|love|loves|enable|enabled|on)\b/i;
const POLARITY_WORDS = new Set(['never', 'dont', 'do', 'not', 'no', 'longer', 'stop', 'stopped', 'avoid', 'dislike', 'hate', 'without', 'always', 'prefer', 'use', 'like', 'love', 'enable', 'enabled', 'on', 'off']);
const STALE_AUTO_RE = /\b(?:working on|currently|right now|today|this week|this sprint|temporarily|for now|debugging|investigating|trying to fix)\b/i;

function normalizeTextForConsolidation(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[-*•]+\s*/, '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
  // Trim redundant "The user ..." lead-in while preserving exact facts.
  const stripped = s.replace(/^the\s+user\s+/i, '');
  if (stripped !== s && stripped.length >= 4) {
    s = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }
  s = s.replace(/[.!?]{2,}$/g, '.');
  return s.slice(0, 400);
}

function canonicalKey(text) {
  return String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function polarityOf(text) {
  const neg = NEG_POLARITY_RE.test(text);
  const pos = POS_POLARITY_RE.test(text);
  if (neg) return -1;
  if (pos) return 1;
  return 0;
}

function subjectTokens(text) {
  const toks = memTokens(text);
  const out = new Set();
  for (const w of toks) if (!POLARITY_WORDS.has(w)) out.add(w);
  return out;
}

function tokenOverlapRatio(A, B) {
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / Math.min(A.size, B.size);
}

function tokenJaccard(A, B) {
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
}

// Extracts single-valued attribute slots so conflicting statements (e.g., Windows 10 vs Windows 11, tabs vs spaces,
// Name is Alice vs Name is Bob, switched from Python to Rust) are detected deterministically.
function extractSlots(text) {
  const s = String(text || '');
  const slots = new Map(); const said = new Map(); // said: the words it was read from

  const nameM = /^(?:my\s+)?name\s+is\s+([A-Za-z0-9 _.'-]{2,40})|^call\s+me\s+([A-Za-z0-9 _.'-]{2,40})/i.exec(s);
  if (nameM) { said.set('name', nameM[0]); slots.set('name', (nameM[1] || nameM[2]).trim().toLowerCase().replace(/[.!,;]+$/, '')); }

  const osM = /\b(?:uses?|runs?|on|switched to|upgraded to|moved to)\s+(windows(?:\s*\d+)?|macos(?:\s*[\d.]+)?|mac\s*os(?:\s*[\d.]+)?|ubuntu(?:\s*[\d.]+)?|linux|fedora(?:\s*\d+)?|debian(?:\s*\d+)?|arch\s*linux)\b/i.exec(s);
  if (osM) { said.set('os', osM[0]); slots.set('os', osM[1].toLowerCase().replace(/\s+/g, ' ')); }

  const edM = /\b(?:uses?|prefers?|editor\s+is|ide\s+is|switched to|moved to)\s+(vs\s*code|vscode|neovim|nvim|vim|emacs|cursor|windsurf|zed|sublime(?:\s*text)?|intellij|webstorm|pycharm|xcode)\b/i.exec(s);
  if (edM) { said.set('editor', edM[0]); slots.set('editor', edM[1].toLowerCase().replace(/vs\s*code/, 'vscode').replace(/\bnvim\b/, 'neovim')); }

  const indM = /\b(?:uses?|prefers?)\s+(tabs|spaces|2\s*spaces|4\s*spaces)\b/i.exec(s);
  if (indM && !NEG_POLARITY_RE.test(s)) { said.set('indent', indM[0]); slots.set('indent', indM[1].toLowerCase().replace(/\s+/g, ' ')); }

  const pkgM = /\b(?:uses?|prefers?|switched to)\s+(npm|pnpm|yarn|bun)\b/i.exec(s);
  if (pkgM && !NEG_POLARITY_RE.test(s)) { said.set('pkgmgr', pkgM[0]); slots.set('pkgmgr', pkgM[1].toLowerCase()); }

  const tzM = /\b(?:time ?zone\s+is|in\s+timezone|tz\s+is)\s+([A-Za-z0-9_/+:-]{2,32})/i.exec(s);
  if (tzM) { said.set('timezone', tzM[0]); slots.set('timezone', tzM[1].toLowerCase()); }

  const locM = /\b(?:lives?\s+in|based\s+in|located\s+in)\s+([A-Za-z][A-Za-z\s,-]{1,35})/i.exec(s);
  if (locM) { said.set('location', locM[0]); slots.set('location', locM[1].trim().toLowerCase().replace(/[.!,;]+$/, '')); }

  const themeM = /\b(?:prefers?|uses?)\s+(dark|light)\s+(?:mode|theme)\b/i.exec(s);
  if (themeM && !NEG_POLARITY_RE.test(s)) { said.set('theme', themeM[0]); slots.set('theme', themeM[1].toLowerCase()); }

  const lenM = /\b(?:prefers?|wants?)\s+(short|concise|brief|terse|detailed|long|verbose)\s+(?:answers?|repl(?:y|ies)|responses?|explanations?)\b/i.exec(s);
  if (lenM) {
    const w = lenM[1].toLowerCase(); said.set('reply_length', lenM[0]);
    slots.set('reply_length', ['short', 'concise', 'brief', 'terse'].includes(w) ? 'short' : 'detailed');
  }

  const verRe = /\b(?:uses?|runs?|upgraded to|on|version)\s+(node(?:\.js)?|python|rust|go|java|php|ruby|ubuntu|windows|macos|react|next\.?js|vue|angular|typescript)\s+v?(\d+(?:\.\d+)*)\b/gi;
  let vm;
  while ((vm = verRe.exec(s)) !== null) {
    const tool = vm[1].toLowerCase().replace(/\.js$/, '');
    slots.set(`version:${tool}`, vm[2]); said.set(`version:${tool}`, vm[0]);
  }

  const swM = /\b(?:switched|moved|migrated)\s+from\s+([\w.+#-]+)\s+to\s+([\w.+#-]+)/i.exec(s);
  const switchedFrom = swM ? swM[1].toLowerCase() : '';
  return { slots, said, switchedFrom };
}

// What a statement says besides the value itself: "on the laptop", "for Python", whose it is. Two that are about different things are
// both true ("Uses npm at work" and "Uses pnpm for the private website"), and the older one was thrown away.
const NO_DETAIL = new Set('now currently recently today last week month year since always main mainly mostly computer pc machine operating system os version editor ide indentation indent code cod coding mode theme answer answers reply replies response responses explanation explanations package manager timezone time zone called'.split(' ').map((w) => [...memTokens(w)][0]).filter(Boolean));
const detailsOf = (text, said) => new Set([...subjectTokens(String(text).replace(said, ' '))].filter((w) => !NO_DETAIL.has(w) && !/^\d+$/.test(w)));
const sameThing = (a, b) => (!a.size && !b.size) || [...a].some((w) => b.has(w));
// "Plays guitar without a pick" doesn't say no to the guitar, only to the pick.
const onlyWithout = (text, other) => { const m = /\bwithout\s+(.+)$/i.exec(text); return !!m && !NEG_POLARITY_RE.test(text.slice(0, m.index)) && ![...subjectTokens(m[1])].some((w) => subjectTokens(other).has(w)); };

export function detectContradiction(older, newer) {
  if (!sameProjectScope(older.project, newer.project)) return null;
  const aText = older.text; const bText = newer.text;
  const aPol = polarityOf(aText); const bPol = polarityOf(bText);

  // 1. Direct polarity flip on the same subject ("Prefers tabs" vs "Never use tabs").
  if (aPol !== 0 && bPol !== 0 && aPol !== bPol) {
    const aSub = subjectTokens(aText); const bSub = subjectTokens(bText);
    const ratio = tokenOverlapRatio(aSub, bSub);
    if (ratio >= 0.6 && aSub.size >= 1 && bSub.size >= 1 && !onlyWithout(aText, bText) && !onlyWithout(bText, aText)) {
      return 'polarity contradiction (newer statement wins)';
    }
  }

  // 2. Exclusive slot conflict ("Uses Windows 10" vs "Uses Windows 11", "Prefers npm" vs "Prefers pnpm").
  const aInfo = extractSlots(aText);
  const bInfo = extractSlots(bText);
  for (const [slot, valA] of aInfo.slots.entries()) {
    const valB = bInfo.slots.get(slot);
    if (valB !== undefined && valB !== valA && sameThing(detailsOf(aText, aInfo.said.get(slot)), detailsOf(bText, bInfo.said.get(slot)))) {
      return `conflicting ${slot}: "${valA}" superseded by "${valB}"`;
    }
  }

  // 3. Explicit "switched from X to Y" supersedes an older statement using/preferring X.
  if (bInfo.switchedFrom && bInfo.switchedFrom.length >= 2) {
    const oldLow = aText.toLowerCase();
    const esc = bInfo.switchedFrom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(oldLow) && !NEG_POLARITY_RE.test(aText) && !/\bswitched\s+from\b/i.test(oldLow)) {
      return `superseded by switch from ${bInfo.switchedFrom}`;
    }
  }

  return null;
}

function isNearDuplicate(a, b) {
  if (!sameProjectScope(a.project, b.project)) return false;
  if (canonicalKey(a.text) === canonicalKey(b.text)) return true;
  // Never merge opposite polarities as duplicates; let contradiction resolution handle them.
  const pa = polarityOf(a.text); const pb = polarityOf(b.text);
  if (pa !== 0 && pb !== 0 && pa !== pb) return false;
  // Never merge conflicting slots as duplicates.
  if (detectContradiction(a, b)) return false;
  if (memSimilar(a.text, b.text) >= 0.78) return true;
  const ta = memTokens(a.text); const tb = memTokens(b.text);
  if (ta.size >= 2 && tb.size >= 2 && tokenJaccard(ta, tb) >= 0.75) return true;
  return false;
}

const tsOf = (m) => Number(m.updated || m.created || 0);

const DREAM_MODEL_PROMPT = `You consolidate an AI assistant's long-term memories about its user.
Each line has a number, its topic, and its text.
Find ONLY:
1. Duplicate or redundant memories in the SAME scope that should be merged into one short factual sentence (use ONLY facts literally present in the source memories; NEVER invent new facts, names, tools, or preferences).
2. Older memories clearly contradicted or superseded by a newer memory (newer statement wins).
Leave distinct memories untouched. Reply with JSON ONLY:
{"merge": [{"items": [1, 2], "text": "merged short fact"}], "drop": [{"item": 3, "why": "short reason"}]}
Return {"merge": [], "drop": []} when nothing needs consolidation.`;

// Runs Auto-Dream memory consolidation:
//   Phase 1 (deterministic, always runs): normalize, merge duplicates, resolve contradictions (newer wins), prune stale.
//   Phase 2 (optional, only when useModel: true + complete fn provided): model proposals strictly gated by vetMemory().
export async function consolidateMemories(memories = [], {
  now = Date.now(),
  staleDays = 90,
  maxMemories = 200,
  useModel = false,
  complete = null,
  recentUserStatements = [],
  dryRun = false,
} = {}) {
  const input = (Array.isArray(memories) ? memories : []).filter((m) => m && typeof m === 'object');
  const beforeCount = input.length;

  // Separate muted memories (untouched) from live memories.
  const muted = input.filter((m) => m.muted).map((m) => normalizeMemoryEntry({ ...m }));
  let live = input
    .filter((m) => !m.muted)
    .map((m) => {
      const normText = normalizeTextForConsolidation(m.text);
      return normalizeMemoryEntry({ ...m, id: m.id || makeMemId(), text: normText });
    })
    .filter((m) => m && m.text.length >= 4);

  const merges = [];
  const contradictions = [];
  const pruned = [];
  const rejectedByVet = [];

  // 1. Prune explicitly expired or stale auto-captured temporary notes.
  const staleCutoff = now - Math.max(1, Number(staleDays) || 90) * 86400000;
  const keptAfterPrune = [];
  for (const m of live) {
    if (m.expiresAt && Number(m.expiresAt) <= now) {
      pruned.push({ id: m.id, text: m.text, why: 'expired' });
      continue;
    }
    if (m.stale === true) {
      pruned.push({ id: m.id, text: m.text, why: 'out of date' });
      continue;
    }
    if (m.source === 'auto' && tsOf(m) > 0 && tsOf(m) < staleCutoff && STALE_AUTO_RE.test(m.text)) {
      pruned.push({ id: m.id, text: m.text, why: `about something you were doing over ${staleDays} days ago` });
      continue;
    }
    keptAfterPrune.push(m);
  }
  live = keptAfterPrune;

  // Sort oldest -> newest so newer entries deterministically supersede older ones.
  live.sort((a, b) => tsOf(a) - tsOf(b));

  // 2. Deterministic duplicate & near-duplicate merging (preserving newer wording + earliest created).
  const deduped = [];
  for (const cand of live) {
    const matchIdx = deduped.findIndex((prev) => isNearDuplicate(prev, cand));
    if (matchIdx < 0) {
      deduped.push(cand);
      continue;
    }
    const prev = deduped[matchIdx];
    const newer = tsOf(cand) >= tsOf(prev) ? cand : prev;
    const older = newer === cand ? prev : cand;
    // Choose the cleaner/more informative text when timestamps are equal; otherwise newer wins.
    const chosenText = tsOf(cand) === tsOf(prev)
      ? (cand.source === 'you' && prev.source !== 'you' ? cand.text : prev.source === 'you' && cand.source !== 'you' ? prev.text : cand.text.length >= prev.text.length ? cand.text : prev.text)
      : newer.text;
    const merged = normalizeMemoryEntry({
      ...newer,
      id: prev.id,
      text: chosenText,
      source: prev.source === 'you' || cand.source === 'you' ? 'you' : newer.source,
      created: Math.min(Number(prev.created || now), Number(cand.created || now)),
      updated: Math.max(tsOf(prev), tsOf(cand), now),
      ...(prev.core === true || cand.core === true ? { core: true } : {}),
      consolidated: true,
    });
    keepChats(merged, [prev, cand]);
    deduped[matchIdx] = merged;
    merges.push({
      ids: [prev.id, cand.id],
      from: [older.text, newer.text],
      text: merged.text,
      by: 'deterministic',
    });
  }
  live = deduped;

  // 3. Deterministic contradiction resolution (newer user statement wins).
  const droppedIds = new Set();
  for (let i = 0; i < live.length; i++) {
    if (droppedIds.has(live[i].id)) continue;
    for (let j = i + 1; j < live.length; j++) {
      if (droppedIds.has(live[j].id)) continue;
      // live is sorted oldest -> newest, so live[j] is newer (or equal timestamp, later in list).
      const reason = detectContradiction(live[i], live[j]);
      if (reason) {
        droppedIds.add(live[i].id);
        contradictions.push({
          droppedId: live[i].id,
          droppedText: live[i].text,
          keptId: live[j].id,
          keptText: live[j].text,
          why: reason,
          by: 'deterministic',
        });
        break;
      }
    }
  }
  live = live.filter((m) => !droppedIds.has(m.id));

  // 4. Optional model pass: strictly gated by vetMemory() so small models can NEVER invent facts.
  let usedModel = false;
  if (useModel && typeof complete === 'function' && live.length >= 2) {
    usedModel = true;
    const lines = live.map((m, idx) => `${idx + 1}. [${m.topic}${m.project ? `, project ${m.project}` : ''}] (${new Date(tsOf(m) || now).toISOString().slice(0, 10)}) ${m.text}`).join('\n');
    const recentBlock = Array.isArray(recentUserStatements) && recentUserStatements.length
      ? `\n\nRecent user statements (newer than older memories):\n${recentUserStatements.slice(-20).map((s) => `- ${String(s).slice(0, 240)}`).join('\n')}`
      : '';
    let rawReply = '';
    try {
      rawReply = await complete([
        { role: 'system', content: DREAM_MODEL_PROMPT },
        { role: 'user', content: `${lines}${recentBlock}` },
      ]);
    } catch { rawReply = ''; }

    let parsed = null;
    try {
      const cleaned = cleanAnswer(rawReply).replace(/```(?:json)?/g, '');
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
    } catch { parsed = null; }

    if (parsed && typeof parsed === 'object') {
      const usedIdx = new Set();
      const validNum = (n) => Number.isInteger(n) && n >= 1 && n <= live.length;
      const modelDropIds = new Set();
      const modelReplacements = new Map(); // keepId -> updatedEntry

      for (const g of Array.isArray(parsed.merge) ? parsed.merge : []) {
        const items = [...new Set((g?.items || []).map(Number))].filter(validNum);
        const text = normalizeTextForConsolidation(g?.text || '');
        if (items.length < 2 || !text || items.some((n) => usedIdx.has(n))) continue;
        const sources = items.map((n) => live[n - 1]);
        // Never merge across different project scopes.
        if (new Set(sources.map((s) => String(s.project || '').toLowerCase())).size > 1) {
          rejectedByVet.push({ text, reason: 'cross-project merge refused' });
          continue;
        }
        // Vet strictly against the exact source memories (plus recent user statements) through vetMemory()!
        const sourceTexts = sources.map((s) => s.text);
        const recent = (recentUserStatements || []).map(String);
        const evidencePool = [...sourceTexts, ...recent].join('. ');
        const gate = {
          ok: true,
          explicit: false,
          forget: false,
          english: true,
          parts: [
            { text: evidencePool, kind: 'fact' },
            ...sourceTexts.map((t) => ({ text: t, kind: 'fact' })),
            ...recent.map((t) => ({ text: t, kind: 'fact' })),
          ],
        };
        const v = vetMemory({ text, category: g.category || sources.at(-1).category }, { userText: evidencePool, gate, source: 'auto' });
        if (!v.ok) {
          rejectedByVet.push({ text, reason: v.reason });
          continue;
        }
        items.forEach((n) => usedIdx.add(n));
        const newest = sources.reduce((a, b) => (tsOf(b) >= tsOf(a) ? b : a));
        const keeper = sources[0];
        const updated = normalizeMemoryEntry({
          ...newest,
          id: keeper.id,
          text: v.text,
          category: v.category,
          source: sources.some((s) => s.source === 'you') ? 'you' : newest.source,
          created: Math.min(...sources.map((s) => Number(s.created || now))),
          updated: now,
          consolidated: true,
        });
        keepChats(updated, sources);
        modelReplacements.set(keeper.id, updated);
        for (const s of sources.slice(1)) modelDropIds.add(s.id);
        merges.push({ ids: sources.map((s) => s.id), from: sourceTexts, text: v.text, by: 'model' });
      }

      for (const d of Array.isArray(parsed.drop) ? parsed.drop : []) {
        const n = Number(d?.item);
        if (!validNum(n) || usedIdx.has(n)) continue;
        const target = live[n - 1];
        const targetToks = memTokens(target.text);
        const hasNewerEvidence = live.some((other, idx) => idx !== n - 1 && tsOf(other) >= tsOf(target)
          && sameProjectScope(other.project, target.project)
          && [...targetToks].some((w) => memTokens(other.text).has(w)))
          || (Array.isArray(recentUserStatements) && recentUserStatements.some((st) => [...targetToks].some((w) => memTokens(String(st)).has(w))));
        const isStaleNote = target.source === 'auto' && STALE_AUTO_RE.test(target.text);
        if (!hasNewerEvidence && !isStaleNote) {
          rejectedByVet.push({ text: target.text, reason: 'model drop refused: no corroborating newer statement' });
          continue;
        }
        usedIdx.add(n);
        modelDropIds.add(target.id);
        contradictions.push({
          droppedId: target.id,
          droppedText: target.text,
          keptId: null,
          keptText: '',
          why: String(d?.why || 'pruned by model consolidation').slice(0, 200),
          by: 'model',
        });
      }

      live = live
        .filter((m) => !modelDropIds.has(m.id))
        .map((m) => modelReplacements.get(m.id) || m);
    }
  }

  // 5. Enforce maxMemories cap (prune oldest non-core auto entries first).
  const combined = [...live, ...muted];
  if (combined.length > maxMemories) {
    const excess = combined.length - maxMemories;
    const removable = live
      .filter((m) => !m.core)
      .sort((a, b) => {
        const sa = a.source === 'auto' ? 0 : a.source === 'agent' ? 1 : 2;
        const sb = b.source === 'auto' ? 0 : b.source === 'agent' ? 1 : 2;
        if (sa !== sb) return sa - sb;
        return tsOf(a) - tsOf(b);
      })
      .slice(0, excess);
    const dropSet = new Set(removable.map((m) => m.id));
    for (const m of removable) pruned.push({ id: m.id, text: m.text, why: 'more memories than there is room for' });
    live = live.filter((m) => !dropSet.has(m.id));
  }

  const finalList = [...live, ...muted];
  return {
    dryRun,
    beforeCount,
    afterCount: finalList.length,
    changed: merges.length > 0 || contradictions.length > 0 || pruned.length > 0,
    merges,
    contradictions,
    pruned,
    rejectedByVet,
    usedModel,
    memories: finalList,
  };
}

// Lossless one-time migration from legacy flat settings.memories into <data>/memory/ topic files.
export async function migrateMemoryStore(store, memories = []) {
  if (!store) return { migrated: false, count: 0 };
  const list = Array.isArray(memories) ? memories : [];
  if (!list.length) return { migrated: false, count: 0 };
  if (store.exists()) return { migrated: false, count: list.length };
  const res = await store.syncFromList(list);
  return { migrated: true, count: res.count, topics: res.topics };
}

// Background idle-time Auto-Dream scheduler (settings.memoryConsolidation, on by default).
export function createMemoryConsolidator({
  store,
  getSettings,
  saveSettings,
  complete = null,
  getRecentUserStatements = null,
  intervalMs = 10 * 60 * 1000,
  idleMs = 15 * 60 * 1000,
  minGapMs = 6 * 60 * 60 * 1000,
  nowFn = () => Date.now(),
} = {}) {
  let lastActivityAt = nowFn();
  let timer = null;
  let running = false;
  let lastResult = null;

  function noteActivity() {
    lastActivityAt = nowFn();
  }

  async function run({
    apply = false,
    dryRun = false,
    useModel = false,
    model = '',
    staleDays = 90,
    now = nowFn(),
  } = {}) {
    if (running) return { ok: false, skipped: 'already_running' };
    running = true;
    try {
      const s = getSettings?.() || {};
      const current = Array.isArray(s.memories) ? s.memories : []; const was = current.map((x) => ({ ...x }));
      const recent = typeof getRecentUserStatements === 'function'
        ? await Promise.resolve(getRecentUserStatements()).catch(() => [])
        : [];
      const modelFn = useModel && typeof complete === 'function'
        ? (msgs) => complete(msgs, model)
        : null;
      const result = await consolidateMemories(current, {
        now,
        staleDays,
        useModel: Boolean(useModel && modelFn),
        complete: modelFn,
        recentUserStatements: Array.isArray(recent) ? recent : [],
        dryRun: dryRun || !apply,
      });
      if (apply && !dryRun) {
        // (a model takes its time: what was saved, changed or deleted while it read stays that way)
        const here = s.memories || []; const before = new Map(was.map((x) => [x.id, JSON.stringify(x)])); const there = new Set(here.map((x) => x.id)); const newer = here.filter((x) => before.get(x.id) !== JSON.stringify(x)); const own = new Set(newer.map((x) => x.id));
        if (result.changed) s.memories = [...result.memories.filter((x) => !own.has(x.id) && (there.has(x.id) || !before.has(x.id))), ...newer];
        s.memoryConsolidationAt = now;
        if (typeof saveSettings === 'function') await saveSettings();
        if (store) await store.syncFromList(s.memories || []);
      }
      lastResult = { at: now, apply: Boolean(apply && !dryRun), ...result };
      return { ok: true, ...result };
    } finally {
      running = false;
    }
  }

  async function tick() {
    const s = getSettings?.() || {};
    if (!s.memoryConsolidation || s.memChats === false) return { skipped: 'disabled' };
    const now = nowFn();
    if (now - lastActivityAt < idleMs) return { skipped: 'busy' };
    if (now - Number(s.memoryConsolidationAt || 0) < minGapMs) return { skipped: 'recent' };
    if (!Array.isArray(s.memories) || s.memories.length < 2) return { skipped: 'too_few' };
    return run({ apply: true, useModel: false, now });
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => { tick().catch(() => {}); }, Math.max(50, intervalMs));
    timer.unref?.();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  return {
    noteActivity,
    run,
    tick,
    start,
    stop,
    status: () => {
      const s = getSettings?.() || {};
      return {
        enabled: !!s.memoryConsolidation,
        lastConsolidatedAt: Number(s.memoryConsolidationAt || 0),
        lastActivityAt,
        running,
        lastResult: lastResult ? {
          at: lastResult.at,
          beforeCount: lastResult.beforeCount,
          afterCount: lastResult.afterCount,
          changed: lastResult.changed,
          merges: lastResult.merges.length,
          contradictions: lastResult.contradictions.length,
          pruned: lastResult.pruned.length,
          rejectedByVet: lastResult.rejectedByVet.length,
          usedModel: lastResult.usedModel,
        } : null,
      };
    },
  };
}
