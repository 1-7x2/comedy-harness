// The model server's own timings for a reply, read from the end of what it streamed (roadmap item 82).
//
// Ollama's last NDJSON line has load_duration, prompt_eval_duration, eval_duration (nanoseconds) and
// prompt_eval_count, eval_count.
// The model servers on this PC that speak the OpenAI wire stream server-sent events (`data: {...}` lines):
// - llama.cpp, and the apps that run it (Strata, llamafile, Jan), end with `timings`: prompt_n, prompt_ms,
//   predicted_n, predicted_ms (and prompt_per_second, predicted_per_second, sometimes cache_n). The same field names
//   serverDecodeRate in public/context.js reads for the writing speed.
// - LM Studio ends with `stats`: tokens_per_second, time_to_first_token (seconds), generation_time (seconds), and
//   `usage` with prompt_tokens / completion_tokens.
// Any field a server does not send stays 0, so /insights keeps the time measured around the stream for it.

const pos = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

// Milliseconds: xxx_ms when given, else the count over xxx_per_second, else 0.
function msOf(ms, count, perSecond) {
  const m = pos(ms);
  if (m) return m;
  const n = pos(count);
  const p = pos(perSecond);
  return n && p ? (n / p) * 1000 : 0;
}

// tailText: the last few KB the server streamed (Ollama's NDJSON lines, or SSE `data:` lines; a plain JSON line per
// chunk also works). Returns the fields recordModelTiming takes; 0 means "not reported".
export function serverTimingsFromTail(tailText) {
  const out = { loadDurationNs: 0, promptEvalDurationNs: 0, evalDurationNs: 0, promptTokens: 0, completionTokens: 0 };
  const lines = String(tailText || '').split(/\r?\n/);
  // Backwards: the last chunk carries the timings, and an earlier chunk in the tail still fills fields a later one lacks.
  for (let i = lines.length - 1; i >= 0; i--) {
    let line = lines[i].trim();
    if (!line) continue;
    if (/^data:/i.test(line)) {
      line = line.slice(5).trim();
      if (!line || line === '[DONE]') continue;
    }
    let j = null;
    try { j = JSON.parse(line); } catch { continue; }
    if (!j || typeof j !== 'object') continue;

    // Ollama's final line (NS; the earlier chunks have done: false and none of these numbers)
    if (j.done || j.prompt_eval_duration != null || j.eval_duration != null || j.load_duration != null) {
      if (!out.loadDurationNs) out.loadDurationNs = pos(j.load_duration);
      if (!out.promptEvalDurationNs) out.promptEvalDurationNs = pos(j.prompt_eval_duration);
      if (!out.evalDurationNs) out.evalDurationNs = pos(j.eval_duration);
      if (!out.promptTokens) out.promptTokens = pos(j.prompt_eval_count);
      if (!out.completionTokens) out.completionTokens = pos(j.eval_count);
    }

    // llama.cpp and the apps that run it (Strata, llamafile, Jan)
    const t = j.timings;
    if (t && typeof t === 'object') {
      if (!out.promptTokens) out.promptTokens = pos(t.prompt_n);
      if (!out.promptEvalDurationNs) out.promptEvalDurationNs = Math.round(msOf(t.prompt_ms, t.prompt_n, t.prompt_per_second) * 1e6);
      if (!out.completionTokens) out.completionTokens = pos(t.predicted_n);
      if (!out.evalDurationNs) out.evalDurationNs = Math.round(msOf(t.predicted_ms, t.predicted_n, t.predicted_per_second) * 1e6);
    }

    // LM Studio's stats (seconds) and usage
    const s = j.stats;
    if (s && typeof s === 'object') {
      if (!out.promptEvalDurationNs) out.promptEvalDurationNs = Math.round(pos(s.time_to_first_token) * 1e9);
      if (!out.evalDurationNs) out.evalDurationNs = Math.round(pos(s.generation_time) * 1e9);
    }
    const u = j.usage;
    if (u && typeof u === 'object') {
      if (!out.promptTokens) out.promptTokens = pos(u.prompt_tokens);
      if (!out.completionTokens) out.completionTokens = pos(u.completion_tokens);
    }
  }
  return out;
}
