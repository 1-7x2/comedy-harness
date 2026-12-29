// The context window as a budget: shared by the app (app.js) and the terminal CLI (cli.js).
//
// - Estimates: what a request will cost before it is sent (providers only say afterwards).
// - Observation fitting: one tool result never takes more than its share of the model's window. The middle of a
//   long output is cut for what is sent; the chat on screen keeps all of it.
// - Rolling compaction: when a request would pass ~80% of the window, the oldest part of the conversation is folded
//   into a summary and the request is built again. Whole earlier turns go first (written up by the model, merged with
//   the summary from before); only then the oldest steps of the task in progress (as exact one-line breadcrumbs, no
//   model call). The user's latest message and the newest steps are never folded, and a tool call is never separated
//   from its result.
// - Usage: tokens in, out and cached, and cost when the provider reports one, per reply, per turn and per chat, with
//   hooks for anything that wants to follow along.
import { crumb } from './steer.js';

export const CHARS_PER_TOKEN = 3; // code and JSON run denser than prose; the same rate ollamaCtx sizes Ollama's window with
// An image costs a model a few hundred to about 1,500 tokens, not its base64 length (a 100 KB screenshot read as text
// was 33k "tokens" and made the next request look past the compaction line).
export const IMAGE_TOKENS = 800;
export const DOC_TOKENS = 2000;
export const AUDIO_TOKENS = 1000;
export const VIDEO_TOKENS = 4000;
const isImageData = (v) => typeof v === 'string' && (v.startsWith('data:image/') || (v.length > 2000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v.slice(0, 2000))));
export const estimateTokens = (x) => {
  if (typeof x === 'string') return Math.ceil(x.length / CHARS_PER_TOKEN);
  let images = 0; let docs = 0; let audio = 0; let videos = 0;
  const json = JSON.stringify(x ?? '', function (k, v) {
    if (k === 'images' && Array.isArray(v) && v.length && v.every(isImageData)) { images += v.length; return undefined; } // Ollama
    if (typeof v === 'string' && v.startsWith('data:image/')) { images += 1; return ''; } // image_url, input_image
    if (typeof v === 'string' && v.startsWith('data:application/pdf;base64,')) { docs += 1; return ''; } // input_file, file_data
    if (typeof v === 'string' && v.startsWith('data:audio/')) { audio += 1; return ''; }
    if (typeof v === 'string' && v.startsWith('data:video/')) { videos += 1; return ''; } // video_url
    if (k === 'data' && typeof v === 'string' && v.length > 500) {
      const parentType = this?.type || this?.mime || this?.media_type || this?.mime_type || '';
      if (parentType === 'document' || /pdf/i.test(String(parentType))) { docs += 1; return ''; }
      if (parentType === 'audio' || /audio/i.test(String(parentType)) || this?.format) { audio += 1; return ''; }
      if (parentType === 'video' || /video/i.test(String(parentType))) { videos += 1; return ''; }
      if (/image/i.test(String(parentType))) { images += 1; return ''; }
    }
    return v;
  }) || '';
  return Math.ceil(json.length / CHARS_PER_TOKEN) + images * IMAGE_TOKENS + docs * DOC_TOKENS + audio * AUDIO_TOKENS + videos * VIDEO_TOKENS;
};
// The same in characters, to size Ollama's window with (num_ctx). Counted by the length of its data, a screenshot of 27 KB
// asked for 12,000 tokens more than it needs: Ollama then loaded the model again in the middle of a task, 30 s each time.
export const windowChars = (...parts) => parts.reduce((n, x) => n + (x?.length ? estimateTokens(x) * CHARS_PER_TOKEN : 0), 0);
export const COMPACT_AT = 0.8; // compact when a request would use more than this share of the window
export const COMPACT_TO = 0.55; // and fold until it is about this full
// API models compact at 400k tokens (2026-12-09), on by default: a model with a 1M window would otherwise grow to 800k
// before compacting, and every request sends the whole chat again, so each message costs more on an API bill (and
// answers slow down). Local models are not billed per token: they keep their own window. Settings → Models & Keys →
// Prices & Spending turns it off (apiCompact400k: false), with a warning about the bill.
export const API_COMPACT_TOKENS = 400000;
// The window compaction counts from: the model's own, or a smaller one whose 80% mark is 400k (so it folds back to
// about 275k), for an API model with the setting on.
export const compactWindow = (limit, { api = false, on = true } = {}) => (api && on && (limit || 0) * COMPACT_AT > API_COMPACT_TOKENS ? Math.round(API_COMPACT_TOKENS / COMPACT_AT) : (limit || 0));

// ---------------------------------------------------------------- the countdown ("18.2k until auto-compact")
// What the next request will cost, the same sum the compaction check makes: the messages, the tools on the wire
// and room for the reply. `wireTools` is what is really sent (compacted schemas), not the full definitions.
export const replyRoom = (model) => (model?.provider === 'ollama' ? 4096 : Math.min(model?.maxOut || 8192, 16384));
export const requestNeed = (model, messages, wireTools) => estimateTokens(messages) + (wireTools?.length ? estimateTokens(wireTools) : 0) + replyRoom(model);
// Tokens left before the next request would be compacted (0: the next one will be).
export const untilCompact = (need, limit) => Math.max(0, Math.floor((limit || 0) * COMPACT_AT) - Math.max(0, need || 0));
export const tokensShort = (n) => (n >= 9950 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.max(0, Math.round(n))));
export const countdownText = (left) => `${tokensShort(left)} until auto-compact`;

// ---------------------------------------------------------------- observation fitting
// How many characters one tool result may take. The results of the newest step (what the model just asked for and is
// about to read) get up to 40% of the window: cutting the middle out of an import table or a test report makes the
// model answer from half the facts (gemma4:e4b left out ntdll.dll when a 14,000-character REA result was cut to
// 10,000). Older results still shown in full get a fifth, at most 16,000 characters for a local model (40,000 for a
// cloud one). Truly long output is saved to a file by the server (finishToolOutput) before it gets here.
export function resultBudget(model, limit, { latest = false } = {}) {
  const chars = (limit || 8192) * CHARS_PER_TOKEN;
  const cap = model?.provider === 'ollama' ? 16000 : 40000;
  if (latest) return Math.max(6000, Math.min(cap * 2, Math.floor(chars * 0.4)));
  return Math.max(4000, Math.min(cap, Math.floor(chars * 0.2)));
}
// A long result as its start and end, with the cut marked. A saved-output note ("The full output … is saved in …",
// from the server's spill) is kept, since it says where the rest is.
const SPILL_NOTE = /…\[[\d,.]+ characters not shown\. The full output[^\]]*\]…/;
export function fitText(text, max) {
  const t = String(text ?? '');
  if (!max || t.length <= max) return t;
  const spill = SPILL_NOTE.exec(t)?.[0] || '';
  const body = spill ? t.replace(spill, '') : t;
  const room = Math.max(1000, max - spill.length - 200);
  const head = body.slice(0, Math.floor(room * 0.7));
  const tail = body.slice(body.length - Math.floor(room * 0.3));
  const cut = body.length - head.length - tail.length;
  return `${head}\n\n…[${cut.toLocaleString('en-US')} characters cut from the middle so this fits the model's context window. ${spill ? spill.replace(/^…\[|\]…$/g, '') : 'Run it again with a narrower request (a path, a pattern, offset and limit) if you need that part.'}]…\n\n${tail}`;
}

// ---------------------------------------------------------------- rolling compaction
// items: the conversation as the model would get it, oldest first, one entry per message:
//   { role: 'user' | 'assistant' | 'tool', calls?: [tool call ids] (assistant), callId? (tool), tokens, harness? }
//   harness: a note from Comedy Harness sent as a user message (the CLI's SYSTEM nudges); it belongs to the step before it.
// over: how many tokens to free. Returns { fold: [indices], phase: 'turns' | 'steps' | null, freed }.
export function planCompaction(items, over, { keepSteps = 4 } = {}) {
  const fold = new Set();
  let freed = 0;
  const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1;
  if (lastUser < 0 || over <= 0) return { fold: [], phase: null, freed: 0 };
  // 1. Whole earlier turns, oldest first (a turn runs from one user message to the next, so calls stay with results).
  const starts = items.map((m, i) => (m.role === 'user' && !m.harness && i < lastUser ? i : -1)).filter((i) => i >= 0);
  if (starts[0] > 0) starts.unshift(0); // anything before the first user message goes with the first turn
  let phase = null;
  for (let k = 0; k < starts.length && freed < over; k++) {
    const end = k + 1 < starts.length ? starts[k + 1] : lastUser;
    for (let i = starts[k]; i < end; i++) { fold.add(i); freed += items[i].tokens || 0; }
    phase = 'turns';
  }
  // 2. Still too big: the oldest steps of the task in progress (a step: an assistant message, its tool results, and
  // any harness note after them). The newest keepSteps steps stay.
  if (freed < over) {
    const steps = [];
    for (let i = lastUser + 1; i < items.length; i++) {
      const m = items[i];
      if (m.role === 'assistant') steps.push([i]);
      else if (steps.length) steps.at(-1).push(i);
    }
    const foldable = steps.slice(0, Math.max(0, steps.length - keepSteps));
    for (const st of foldable) {
      if (freed >= over) break;
      const ids = new Set(items[st[0]].calls || []);
      // A result whose call is in this step goes with it; one that is not (should not happen) stays, and so does its step.
      if (st.slice(1).some((i) => items[i].role === 'tool' && items[i].callId && !ids.has(items[i].callId))) break;
      for (const i of st) { fold.add(i); freed += items[i].tokens || 0; }
      phase = phase || 'steps';
      if (phase === 'turns') phase = 'turns+steps';
    }
  }
  return { fold: [...fold].sort((a, b) => a - b), phase, freed };
}

// The oldest steps of the task in progress, as exact breadcrumbs: [{ name, args, content, ok }] -> lines.
export function stepCrumbs(calls) {
  return calls.map((c, i) => `${i + 1}. ${crumb(c.name, c.args || {}, c.content || '', c.ok).replace(/^\[|\]$/g, '').replace(/,? ?shown earlier\.?/g, '').replace(/ (List|Read|Load) it again[^.]*\./, '').trim()}`);
}

// The headings match the chat's notes file (public/chatnotes.js), so a summary and the notes read the same way.
export const SUMMARY_PROMPT = 'Summarize this conversation so the work can go on in a fresh context window without losing anything the user asked for. Call the user “the user” and “they”, never he or she. Write short bullet points under these headings, in this order, and leave out a heading with nothing under it: Goal (what the user wants to get done overall, and the task in progress); What the user wants (every instruction, requirement and preference they gave that still applies, in their own words where the wording matters: always/never rules, names, sizes, styles, things to avoid); Decisions (what was chosen and why); Where things are (paths touched and what changed, commands run and how they ended, links); State and next steps (what works, what is still broken, open errors, what comes next). Keep names, paths, numbers and error messages exactly as written. A requirement from the earlier summary stays unless the user dropped or changed it. Only what is in the conversation: nothing made up. At most 350 words.';

// Optional /compact <focus> instruction appended to SUMMARY_PROMPT without bloating the base prompt.
export function summaryPrompt(focus = '') {
  const f = String(focus || '').trim().slice(0, 600);
  return f ? `${SUMMARY_PROMPT}\n\nFocus and preserve in particular: ${f}` : SUMMARY_PROMPT;
}

// Detect provider context-length-exceeded errors (OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Ollama/llama.cpp, vLLM).
const RATE_LIMIT_RE = /rate.?limit|too many requests|tokens per minute|\btpm\b|\brpm\b|quota.*(?:exceeded|reached)|insufficient_quota/i;
const OUTPUT_CAP_ONLY_RE = /\bmax_tokens\b\s*[:=]\s*\d+\s*>\s*\d+/i;
const OVERFLOW_CODE_RE = /^(?:context_length_exceeded|context_window_exceeded|model_context_window_exceeded|string_above_max_length|prompt_too_long)$/i;
const OVERFLOW_MSG_RE = /context[_ -]?length[_ -]?exceeded|maximum context length|context window.*(?:exceed|full|limit|too long|overflow)|exceeds? (?:the )?(?:model'?s? )?(?:maximum )?(?:context(?: length| window| size)?|token limit|n_ctx|num_ctx|maximum number of tokens)|prompt(?: is)? too long|input(?: is)? too long|input (?:length|token count).*(?:exceed|too long|limit)|too many (?:input )?tokens|reduce the length of the messages|token (?:count|limit).*(?:exceed|maximum)|maximum (?:input )?token|kv cache.*(?:full|exhausted)|num_ctx.*(?:exceed|small|insufficient)|n_ctx.*(?:exceed|small|insufficient)|request too large.*tokens?/i;

export function isContextOverflowError(err) {
  if (!err) return false;
  const status = Number(err?.status || err?.statusCode || 0);
  if (status === 429 || status === 529) return false;
  const code = String(err?.code || err?.type || err?.error?.code || err?.error?.type || '').trim();
  if (OVERFLOW_CODE_RE.test(code)) return true;
  const msg = typeof err === 'string' ? err : String(err?.message || err?.error?.message || '');
  if (!msg || RATE_LIMIT_RE.test(msg)) return false;
  if (OUTPUT_CAP_ONLY_RE.test(msg) && !/context|prompt|input/i.test(msg)) return false;
  return OVERFLOW_MSG_RE.test(msg);
}

// Detect a truncated reply (stop_reason/finish_reason/done_reason: length / max_tokens) when no tool call was made.
export function isTruncatedResponse(stopReason, toolCalls = []) {
  if (Array.isArray(toolCalls) && toolCalls.length > 0) return false;
  const r = String(stopReason || '').trim().toLowerCase();
  return r === 'length' || r === 'max_tokens' || r === 'max_output_tokens' || r === 'model_context_window_exceeded';
}

// Aggressive compaction plan used when a provider rejects with overflow or truncates due to length.
export function planOverflowCompaction(items, { keepSteps = 2 } = {}) {
  const total = (items || []).reduce((n, m) => n + (m?.tokens || 0), 0);
  const target = Math.max(1, Math.ceil(total * 0.5));
  for (const ks of [keepSteps, Math.min(keepSteps, 1), 0]) {
    const plan = planCompaction(items, target, { keepSteps: ks });
    if (plan.fold.length) return plan;
  }
  return { fold: [], phase: null, freed: 0 };
}

// The text a summarizer reads: [{ role, text, tools: [{ name, args, content, ok }] }]. When it is more than maxChars,
// every message gets its share (its start and end, the middle cut), so no message (and no fact in a long paste)
// drops out entirely just for being early or long.
export function transcriptText(turns, maxChars = 60000) {
  const out = [];
  for (const t of turns) {
    if (t.role === 'user') out.push(`USER: ${String(t.text || '')}`);
    else if (t.role === 'assistant') {
      const calls = (t.tools || []).map((c) => `\n  ${crumb(c.name, c.args || {}, c.content || '', c.ok)}`).join('');
      out.push(`ASSISTANT: ${String(t.text || '')}${calls}`);
    }
  }
  const total = out.reduce((a, p) => a + p.length + 2, 0);
  if (total <= maxChars) return out.join('\n\n');
  const ratio = maxChars / total;
  return out.map((p) => fitText(p, Math.max(1200, Math.floor(p.length * ratio)))).join('\n\n');
}
// How much transcript a summary call may read: about 60% of the window (the rest is the prompt and the summary),
// at most 120,000 characters.
export const summaryBudget = (limit) => Math.min(120000, Math.floor((limit || 8192) * CHARS_PER_TOKEN * 0.6));
// When no model summary can be had (the call failed, or it came back empty): the same turns, briefly, without a model.
export function digestText(turns) {
  const lines = [];
  for (const t of turns) {
    if (t.role === 'user') lines.push(`- The user asked: ${String(t.text || '').replace(/\s+/g, ' ').trim().slice(0, 220)}`);
    else if (t.role === 'assistant') {
      for (const c of t.tools || []) lines.push(`  - ${crumb(c.name, c.args || {}, c.content || '', c.ok).replace(/^\[|\]$/g, '')}`);
      const said = String(t.text || '').replace(/\s+/g, ' ').trim();
      if (said) lines.push(`- Answered: ${said.slice(0, 260)}${said.length > 260 ? '…' : ''}`);
    }
  }
  return lines.slice(-60).join('\n');
}
// A summary from the model, cleaned (thinking tags, a heading it added) and checked: a summary longer than what it
// summarizes, or none at all, is not used.
export function cleanSummary(text, sourceChars) {
  const t = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^#+\s*summary\s*\n/i, '').trim();
  if (t.length < 20 || (sourceChars && t.length > Math.max(4000, sourceChars))) return '';
  return t;
}
// The summary kept for the chat: the newest part last, and never longer than maxChars. The start holds the goal and
// what the user asked for, so it stays (up to 45% of the room) and the oldest details after it give way first.
// Cutting from the start, as before, dropped the goal first once a long task had folded enough steps.
export function mergeSummary(previous, added, maxChars = 6000) {
  const parts = [previous, added].map((x) => String(x || '').trim()).filter(Boolean);
  const all = parts.join('\n\n');
  if (all.length <= maxChars) return all;
  let head = all.slice(0, Math.floor(maxChars * 0.45));
  const nl = head.lastIndexOf('\n');
  if (nl > head.length * 0.5) head = head.slice(0, nl);
  let tail = all.slice(all.length - (maxChars - head.length - 3));
  const cut = tail.indexOf('\n');
  if (cut >= 0 && cut < tail.length * 0.3) tail = tail.slice(cut + 1);
  return `${head}\n…\n${tail}`;
}

// ---------------------------------------------------------------- usage
// One reply's usage from a provider's own report, in one shape: { prompt, completion, cached, cost?, ms?, tps? }.
// cost only when the provider says what it charged (OpenRouter does); Comedy Harness has no price list to guess with.
export function usageFrom(wire, u) {
  if (!u || typeof u !== 'object') return null;
  const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  if (wire === 'ollama') {
    const out = { prompt: n(u.prompt_eval_count), completion: n(u.eval_count), cached: 0 };
    if (u.total_duration) { const tot = n(u.total_duration); if (tot > 0) out.ms = Math.round(tot / 1e6); }
    const dur = n(u.eval_duration); const cnt = n(u.eval_count);
    if (dur > 0 && cnt > 0) out.tps = Math.round((cnt / (dur / 1e9)) * 10) / 10;
    return out;
  }
  if (wire === 'anthropic') {
    const cached = n(u.cache_read_input_tokens);
    return { prompt: n(u.input_tokens) + cached + n(u.cache_creation_input_tokens), completion: n(u.output_tokens), cached };
  }
  if (wire === 'responses') return { prompt: n(u.input_tokens), completion: n(u.output_tokens), cached: n(u.input_tokens_details?.cached_tokens ?? u.cached_tokens) };
  const out = { prompt: n(u.prompt_tokens), completion: n(u.completion_tokens), cached: n(u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? u.cache_read_input_tokens ?? u.cached_tokens ?? u.cachedContentTokenCount ?? u.cached_content_token_count) };
  if (typeof u.cost === 'number') out.cost = u.cost;
  return out;
}
// A reply's speed (tps) is its writing speed: the tokens the model wrote per second, not counting the time it spent
// reading the prompt. Ollama says so itself (eval_count / eval_duration, above). The other servers on this PC speak
// the OpenAI wire, and speedMeter() works the same number out from their streamed chunks:
// - their own timing first: llama.cpp, and the apps that run it (Strata, llamafile, Jan…), send timings with
//   predicted_per_second (or predicted_n and predicted_ms) next to prompt_per_second, which is the prompt's reading
//   speed and never the one shown; LM Studio's own API sends stats.tokens_per_second.
// - else timed here: the tokens written after the first one, over the time from the first token to the last. The
//   wait before the first token is the prompt being read, so it is left out.
// measure: false (a reply read again from where the server kept it, so its chunks come all at once) uses only the
// server's own timing.
const SPEED_MIN_MS = 100; // a shorter run of tokens (or a reply that came in one piece) gives no number
const round1 = (x) => Math.round(x * 10) / 10;
export function serverDecodeRate(j) {
  const t = j?.timings;
  if (t && typeof t === 'object') {
    const pps = Number(t.predicted_per_second);
    if (Number.isFinite(pps) && pps > 0) return pps;
    const n = Number(t.predicted_n); const ms = Number(t.predicted_ms);
    if (Number.isFinite(n) && Number.isFinite(ms) && n > 0 && ms > 0) return n / (ms / 1000);
  }
  const s = Number(j?.stats?.tokens_per_second);
  return Number.isFinite(s) && s > 0 ? s : 0;
}
const wroteSomething = (d) => !!d && (['content', 'reasoning_content', 'reasoning', 'reasoning_text'].some((f) => typeof d[f] === 'string' && d[f] !== '')
  || (Array.isArray(d.tool_calls) && d.tool_calls.length > 0));
export function speedMeter({ now = () => performance.now(), measure = true } = {}) {
  let first = 0; let last = 0; let pieces = 0; let own = 0;
  return {
    // Every streamed chunk, as it comes.
    chunk(j) {
      const r = serverDecodeRate(j);
      if (r) own = r;
      if (measure && wroteSomething(j?.choices?.[0]?.delta)) { const at = now(); if (!pieces) first = at; last = at; pieces += 1; }
    },
    // The speed in tokens per second (one decimal), or 0 when there is none to show. completion: the reply's token
    // count from the server's usage; without it, each chunk with words in it counts as one token.
    tps(completion = 0) {
      if (own) return round1(own);
      const n = Number(completion) > 0 ? Number(completion) : pieces;
      const ms = last - first;
      if (pieces < 2 || n < 2 || ms < SPEED_MIN_MS) return 0;
      return round1((n - 1) / (ms / 1000));
    },
  };
}
// Running totals: { prompt, completion, cached, calls, cost? }.
export function addUsage(total, u) {
  const t = { prompt: 0, completion: 0, cached: 0, calls: 0, ...(total || {}) };
  if (!u) return t;
  t.prompt += u.prompt || 0; t.completion += u.completion || 0; t.cached += u.cached || 0; t.calls += 1;
  if (typeof u.cost === 'number') t.cost = (t.cost || 0) + u.cost;
  return t;
}
// Per-physical-model usage totals (for /cost when virtual routing or model switches are used).
export function addModelUsage(byModel, model, u) {
  const map = { ...(byModel || {}) };
  if (!u || !model?.name) return map;
  const key = model.provider ? `${model.provider}:${model.name}` : String(model.name);
  map[key] = addUsage(Object.hasOwn(map, key) ? map[key] : null, u);
  return map;
}
const k = (x) => (x >= 10000 ? `${(x / 1000).toFixed(0)}k` : x >= 1000 ? `${(x / 1000).toFixed(1)}k` : String(x || 0));
export function usageLine(t) {
  if (!t || !t.calls) return 'nothing used yet';
  return `${k(t.prompt)} in${t.cached ? ` (${k(t.cached)} cached)` : ''} · ${k(t.completion)} out · ${t.calls} model call${t.calls === 1 ? '' : 's'}${typeof t.cost === 'number' ? ` · $${t.cost < 0.01 ? t.cost.toFixed(4) : t.cost.toFixed(2)}` : ''}`;
}

// Hooks: on(event, fn) returns a function that removes it; emit(event, data) calls every listener, and one that throws
// never stops the agent. Events: turn:start, usage, tool:start, tool:end, compact, turn:end.
export function createHooks() {
  const map = new Map();
  return {
    on(event, fn) { const set = map.get(event) || new Set(); set.add(fn); map.set(event, set); return () => set.delete(fn); },
    emit(event, data) { for (const fn of map.get(event) || []) { try { fn(data); } catch { /* a listener's problem */ } } },
  };
}
