// One short, non-streaming model call made by the server itself: for "prompt" and "agent" hooks (lib/hooks.js),
// memory clean-ups, chat insights and other work that happens with no page open. Ollama or any cloud provider in
// Settings, through the same wire formats the app and the CLI use (public/wire.js). No tools, thinking off where
// the model allows it.
import { toAnthropic, toResponses } from '../public/wire.js';
import { PROVIDER_MAP } from '../public/providers.js';
import { isLocalEngineId } from './localengines.js';
import { traceFetch } from './telemetry.js';

// "ollama:gemma4:e4b", "openai:gpt-5", "local-strata-x:qwen4" → { provider, name }. A name whose first part is not a
// provider ("gemma4:e4b", "qwen2.5-coder:7b") is an Ollama model with its tag.
export function parseModelRef(ref) {
  const s = String(ref || '').trim();
  if (!s) return null;
  const i = s.indexOf(':');
  const head = i > 0 ? s.slice(0, i) : '';
  if (head === 'ollama') return { provider: 'ollama', name: s.slice(i + 1) };
  if (head && (PROVIDER_MAP[head] || isLocalEngineId(head))) return { provider: head, name: s.slice(i + 1) };
  return { provider: 'ollama', name: s };
}

// srv: { settings, cloudTarget, providerHeaders }. model: { provider, name } (or a ref string). Returns the text.
export async function llmComplete(srv, model, messages, { json = false, signal, timeout = 90000, maxTokens = 2048 } = {}) {
  const m = typeof model === 'string' ? parseModelRef(model) : model;
  if (!m?.name) throw new Error('No model for this request.');
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
  const doFetch = srv?.fetch || traceFetch;
  if (m.provider === 'ollama') {
    const body = { model: m.name, messages, stream: false, think: false, keep_alive: '30m', options: { num_ctx: 16384 }, ...(json ? { format: 'json' } : {}) };
    let r = await doFetch(`${String(srv.settings.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: sig });
    if (r.status === 400 && body.think === false) { delete body.think; r = await doFetch(`${String(srv.settings.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: sig }); } // a model with no thinking switch
    if (!r.ok) throw new Error(`Ollama: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    return (await r.json()).message?.content || '';
  }
  const t = srv.cloudTarget(m.provider);
  if (t.error) throw new Error(t.error);
  const wire = t.p.wire || 'openai';
  const post = async (sub, payload) => {
    const base = wire === 'anthropic' ? t.base.replace(/\/v1$/, '') : t.base;
    const r = await (t.fetch || doFetch)(`${base}${sub}`, { method: 'POST', headers: srv.providerHeaders(t.p, t.key), body: JSON.stringify(payload), signal: sig }); // (t.fetch: a cloud account or a sign-in that refreshes)
    if (!r.ok) throw new Error(`${m.provider}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  if (wire === 'anthropic') {
    const { system, messages: msgs } = toAnthropic(messages);
    const j = await post('/v1/messages', { model: m.name, max_tokens: maxTokens, messages: msgs, ...(system ? { system } : {}) });
    return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  }
  if (wire === 'responses') {
    const { instructions, input } = toResponses(messages);
    const j = await post('/responses', { model: m.name, input, ...(instructions ? { instructions } : {}) });
    return j.output_text || (j.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  }
  const j = await post('/chat/completions', { model: m.name, messages, stream: false, ...(json ? { response_format: { type: 'json_object' } } : {}) });
  return j.choices?.[0]?.message?.content || '';
}
