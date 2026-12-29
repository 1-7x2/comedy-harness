// The provider check (roadmap Step 20): one real two-step turn per cloud provider, sent the way every chat sends it,
// to see that the provider's wire works end to end. Shared by the app (Settings → Models & Keys → Check Providers,
// through the page's own stream readers) and the CLI (`comedy providers check`, through the CLI's), so both of
// Comedy Harness's readers are checked against the real thing.
//
// Step 1 asks for a tool call (get_weather for Paris): the text and the call must stream, the call's arguments must
// parse, and usage must come back. Step 2 sends the tool's result with the same long start of the prompt: the answer
// must use it, and a provider that caches the start of a prompt by itself reports cached tokens there. The thinking
// setting goes along as the chat would send it; a provider that refuses it is asked again without (and that shows).
// It costs a few thousand tokens per provider.

export const CHECK_TOOL = Object.freeze({
  name: 'get_weather',
  description: 'Get the current weather for a city.',
  parameters: { type: 'object', properties: { city: { type: 'string', description: 'The city, for example Paris' } }, required: ['city'] },
});
export const CHECK_RESULT = 'Sunny, 21 °C, light wind from the west.';

// A long start that never changes (about 1,600 tokens): providers that cache by themselves (OpenAI, Gemini, DeepSeek,
// OpenRouter's upstreams) only cache a start at least ~1,024 tokens long.
const FILLER = Array.from({ length: 60 }, (_, i) => `Rule ${i + 1}: answer the provider check briefly, in plain words, and keep to the facts the tools return (check line ${i + 1} of 60).`).join('\n');
export const CHECK_SYSTEM = `You are the Comedy Harness provider check. When asked about the weather, call the get_weather tool once, then answer in one short sentence from its result.\n\n${FILLER}`;
export const CHECK_ASK = 'What is the weather in Paris right now? Use the get_weather tool.';

// The messages of each step, in the Chat Completions shape both readers start from (public/wire.js turns them into
// Anthropic's or the Responses API's).
// thinking: the signed thinking blocks of step 1 (Anthropic), sent back with its tool call as every chat does.
export function checkMessages(step, call = null, thinking = null) {
  const start = [{ role: 'system', content: CHECK_SYSTEM }, { role: 'user', content: CHECK_ASK }];
  if (step === 1 || !call) return start;
  return [...start,
    { role: 'assistant', content: '', tool_calls: [{ id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args || {}) } }], ...(thinking?.length ? { thinking_blocks: thinking } : {}) },
    { role: 'tool', tool_call_id: call.id, name: call.name, content: CHECK_RESULT }];
}

// A cheap model of the provider to check with: one the user named, else a small one from its list.
export function pickCheckModel(provider, models = []) {
  const ids = models.map((m) => (typeof m === 'string' ? m : m?.id || m?.name)).filter(Boolean);
  const small = ids.find((x) => /(mini|nano|flash|haiku|small|lite|instant|air)/i.test(x) && !/(pro|preview|image|audio|tts|realtime|embed)/i.test(x));
  return small || ids.find((x) => !/(pro|image|audio|tts|realtime|embed)/i.test(x)) || ids[0] || '';
}

// What each step brought back, judged. A step: { text, pieces, reasoning, toolCalls, usage, stopReason, effortDropped,
// ms, error }. Cached tokens and cost are reported, not required (not every provider caches by itself or has a price).
export function judgeCheck({ provider, model, first = null, second = null, error = '', cost = null } = {}) {
  const rows = [];
  // tpl + args: the detail as the app translates it (T(tpl, ...args)); detail: the same in English (the CLI, JSON).
  const add = (key, ok, tpl, ...args) => rows.push({ key, ok, tpl, args, detail: fill(tpl, args) });
  if (error && !first) { add('reply', false, '{0}', error); return { provider, model, ok: false, rows }; }
  const call = first?.toolCalls?.[0];
  add('stream', !!first && ((first.pieces || 0) > 1 || !!call), 'Streamed pieces: {0}', first?.pieces || 0);
  if (call) add('toolCall', call.name === CHECK_TOOL.name && /paris/i.test(String(call.args?.city || '')), '{0}', `${call.name}(${JSON.stringify(call.args || {})})`);
  else add('toolCall', false, 'No tool call');
  const u1 = first?.usage;
  if (u1) add('usage', u1.prompt > 0 && u1.completion > 0, 'Tokens: {0} in, {1} out', u1.prompt, u1.completion);
  else add('usage', false, 'No usage reported');
  if (second) add('answer', !second.error && /21|sunny/i.test(String(second.text || '')), '{0}', String(second.error || second.text || '').slice(0, 160));
  else add('answer', false, 'Not reached');
  const cached = Number(second?.usage?.cached) || 0;
  if (cached) add('cached', null, 'Cached tokens on the second step: {0}', cached); else add('cached', null, 'None reported');
  if (first?.effortDropped) add('thinking', null, 'The thinking setting was refused: sent again without it');
  else if (first?.reasoning) add('thinking', null, 'Thinking: {0} characters', String(first.reasoning).length);
  else add('thinking', null, 'No thinking text');
  if (typeof cost === 'number' && cost > 0) add('cost', null, '{0}', `$${cost < 0.01 ? cost.toFixed(5) : cost.toFixed(4)}`); else add('cost', null, 'No price known');
  return { provider, model, ok: rows.filter((r) => r.ok !== null).every((r) => r.ok), rows };
}
const fill = (tpl, args) => String(tpl).replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));

export const CHECK_LABELS = Object.freeze({ reply: 'Reply', stream: 'Streaming', toolCall: 'Tool Call', usage: 'Usage', answer: 'Answer from the Tool Result', cached: 'Cached Tokens', thinking: 'Reasoning', cost: 'Cost' });

// Plain text, for the CLI.
export function checkReportText(results) {
  const out = [];
  for (const r of results) {
    out.push(`${r.ok ? 'PASS' : 'FAIL'}  ${r.provider}:${r.model}`);
    for (const row of r.rows) out.push(`  ${row.ok === null ? '·' : row.ok ? '✓' : '✗'} ${Object.hasOwn(CHECK_LABELS, row.key) ? CHECK_LABELS[row.key] : row.key}: ${row.detail}`);
  }
  const bad = results.filter((r) => !r.ok).length;
  out.push(results.length ? `${results.length - bad} of ${results.length} providers passed.` : 'No cloud provider has a key yet: add one in Settings → Models & Keys.');
  return out.join('\n');
}
