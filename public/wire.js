// The cloud wire formats, shared by the app and the CLI (they drifted apart before: the CLI sent one user message per
// tool result to Anthropic, which the API rejects when a reply called two tools, and knew no Responses API at all).
// The history is built in Chat Completions form; these turn it into the Anthropic Messages and OpenAI Responses forms,
// and add the effort (thinking) setting and Anthropic's prompt caching.
import { parseLooseJson } from './toolrepair.js';

// A tool call's arguments as an object: broken JSON is repaired (toolrepair.js); what cannot be read is kept as _raw.
export const parseArgs = (text) => {
  if (text && typeof text === 'object' && !Array.isArray(text)) return text;
  if (!String(text || '').trim()) return {};
  const v = parseLooseJson(String(text));
  return v && typeof v === 'object' && !Array.isArray(v) ? v : { _raw: text };
};
const rid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
export const toolUseId = (id) => String(id || rid()).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
function imageBlock(url) {
  const [, media, data] = String(url).match(/^data:([^;]+);base64,(.*)$/) || [];
  return media ? { type: 'image', source: { type: 'base64', media_type: media, data } } : { type: 'text', text: '[image]' };
}

// Chat Completions history -> Anthropic Messages. Messages in a row from the same side are merged (tool results
// and the user's next words go in one user message), and the first message is the user's.
// An assistant message may carry thinking_blocks (thinking with its signature, from an Anthropic reply): they go
// back first, as the API requires when thinking is on and that reply called tools.
export function toAnthropic(messages) {
  let system = ''; const out = [];
  const push = (role, blocks) => {
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'system') { system += (system ? '\n\n' : '') + (typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n')); continue; }
    if (m.role === 'user') {
      const parts = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      const blocks = parts.map((c) => (c.type === 'image_url' ? imageBlock(c.image_url.url) : { type: 'text', text: String(c.text || '').trim() })).filter((b) => b.type !== 'text' || b.text);
      for (const img of m.images || []) blocks.push(imageBlock(`data:image/png;base64,${img}`)); // (Ollama's form, from a CLI history)
      push('user', blocks.length ? blocks : [{ type: 'text', text: '(empty message)' }]);
    } else if (m.role === 'assistant') {
      const blocks = [...(Array.isArray(m.thinking_blocks) ? m.thinking_blocks : [])];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const t of m.tool_calls || []) blocks.push({ type: 'tool_use', id: toolUseId(t.id), name: t.function.name, input: parseArgs(t.function.arguments) });
      if (blocks.length) push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: toolUseId(m.tool_call_id), content: String(m.content || '') || '(no output)' }]);
    }
  }
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: [{ type: 'text', text: '(continuing the conversation)' }] });
  return { system, messages: out };
}

// Chat Completions history -> OpenAI Responses (instructions + input items).
export function toResponses(messages) {
  let instructions = ''; const input = [];
  for (const m of messages) {
    if (m.role === 'system') instructions += (instructions ? '\n\n' : '') + m.content;
    else if (m.role === 'user') {
      input.push({ role: 'user', content: Array.isArray(m.content)
        ? m.content.map((c) => (c.type === 'image_url' ? { type: 'input_image', image_url: c.image_url.url } : { type: 'input_text', text: c.text || '' }))
        : m.content || ' ' });
    } else if (m.role === 'assistant') {
      if (m.content) input.push({ role: 'assistant', content: m.content });
      for (const t of m.tool_calls || []) input.push({ type: 'function_call', call_id: t.id, name: t.function.name, arguments: typeof t.function.arguments === 'string' ? t.function.arguments || '{}' : JSON.stringify(t.function.arguments || {}) });
    } else if (m.role === 'tool') input.push({ type: 'function_call_output', call_id: m.tool_call_id, output: m.content || '' });
  }
  return { instructions, input };
}

// ---- effort (Settings and the model menu: Off, Auto, Low, Medium, High) for cloud models
// Auto sends nothing (the provider's default). Low / Medium / High: Anthropic gets a thinking budget, the Responses
// API reasoning.effort, OpenRouter its reasoning object, the rest of the Chat Completions providers reasoning_effort.
// Off: Anthropic's default is no thinking; OpenRouter and Gemini can turn it off; the others have no off switch.
// A provider that rejects the setting is asked again without it, and the model is remembered as not taking one
// (model.noEffort), so the menu says it has no thinking control.
export const EFFORT_BUDGET = { low: 2048, medium: 8192, high: 24576 };
export const EFFORT_LEVELS = ['low', 'medium', 'high'];
export function effortParams(wire, model, level) {
  const lv = String(level || 'on');
  if (!model || model.noEffort || lv === 'on') return {};
  const provider = String(model.provider || '');
  if (wire === 'anthropic') {
    if (!EFFORT_LEVELS.includes(lv)) return {};
    return { thinking: { type: 'enabled', budget_tokens: EFFORT_BUDGET[lv] } };
  }
  if (wire === 'responses') return EFFORT_LEVELS.includes(lv) ? { reasoning: { effort: lv } } : {};
  if (provider === 'openrouter') return lv === 'off' ? { reasoning: { enabled: false } } : EFFORT_LEVELS.includes(lv) ? { reasoning: { effort: lv } } : {};
  if (provider === 'deepseek') return {}; // deepseek-reasoner always thinks; deepseek-chat never does
  if (lv === 'off') return provider === 'gemini' ? { reasoning_effort: 'none' } : {};
  return EFFORT_LEVELS.includes(lv) ? { reasoning_effort: lv } : {};
}
// The error text of a provider that does not take the effort setting on this model.
export const isEffortError = (msg) => /reasoning|thinking|budget_tokens|effort|unrecognized|unknown (field|param|name)|extra (inputs|fields)|not (permitted|supported|allowed)|invalid.*(param|argument)/i.test(String(msg || ''));
// With thinking on, Anthropic wants room for the answer after the budget, and takes no temperature.
export function fitThinking(payload) {
  const b = payload.thinking?.budget_tokens;
  if (b && (payload.max_tokens || 0) <= b) payload.max_tokens = b + 4096;
  if (b) delete payload.temperature;
  return payload;
}

// ---- Anthropic prompt caching: the system prompt, the tool list and the conversation so far are marked as
// cacheable, so the next request in the same turn (every tool step) reads them from the cache at a tenth of the
// price and faster. Up to 4 marks are allowed; this uses 3. Only for Anthropic itself (other servers that speak its
// format may refuse the field); a refusal is retried without (noCache).
export function anthropicCache(payload, model) {
  if (model?.provider !== 'anthropic' || model.noCache) return payload;
  const mark = { type: 'ephemeral' };
  if (typeof payload.system === 'string' && payload.system) payload.system = [{ type: 'text', text: payload.system, cache_control: mark }];
  if (Array.isArray(payload.tools) && payload.tools.length) payload.tools[payload.tools.length - 1] = { ...payload.tools[payload.tools.length - 1], cache_control: mark };
  const last = payload.messages?.at(-1);
  const block = Array.isArray(last?.content) ? last.content.at(-1) : null;
  if (block && ['text', 'tool_result', 'image'].includes(block.type)) last.content[last.content.length - 1] = { ...block, cache_control: mark };
  return payload;
}
export const isCacheError = (msg) => /cache_control/i.test(String(msg || ''));
export function stripCache(payload) {
  if (Array.isArray(payload.system)) payload.system = payload.system.map((b) => b.text).join('\n\n');
  for (const t of payload.tools || []) delete t.cache_control;
  for (const m of payload.messages || []) for (const b of Array.isArray(m.content) ? m.content : []) delete b.cache_control;
  return payload;
}

// Server-sent events from a fetch Response (Node and the browser): each data line's JSON, until [DONE].
export async function* sseJson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try { yield JSON.parse(data); } catch { /* a keep-alive or a broken line */ }
    }
  }
}
// NDJSON lines (Ollama's stream).
export async function* ndjson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try { yield JSON.parse(line); } catch { /* skip */ }
    }
  }
  if (buf.trim()) { try { yield JSON.parse(buf); } catch { /* skip */ } }
}
