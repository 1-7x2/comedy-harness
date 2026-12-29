// Spend caps (roadmap Step 12.2): per-chat and daily USD limits, shared by the page (app.js) and the terminal
// (cli.js). Pure: no DOM, no server. The numbers come from the usage every reply already keeps (public/context.js
// usageFrom/addUsage): the provider's own cost when it reports one (OpenRouter), else Settings' modelPricing
// { "provider:model": { input: $ per 1M tokens, output: $ per 1M } } — the same figure the CLI's --max-budget-usd
// counts with. Local (Ollama) models cost nothing unless a price is configured for them.
//
// Settings keys: spendCapChat, spendCapDaily (USD, 0/missing = off), spendWarnAt (fraction of a cap, default 0.8).
// spendStatus answers ok | warn | stop with the numbers, before the next model call: warn tells the user, stop
// pauses the loop (the CLI throws like --max-budget-usd; the page should stop the turn the same way).

export const SPEND_WARN_DEFAULT = 0.8;

// What one usage record cost in USD: { prompt, completion, cached?, cost? } (a single reply or a running total).
export function usageCostUsd(model, usage, pricing = {}) {
  if (!usage) return 0;
  if (typeof usage.cost === 'number') return Number.isFinite(usage.cost) ? Math.max(0, usage.cost) : 0;
  const fullKey = model ? `${model.provider}:${model.name}` : '';
  const p = (model && ((Object.hasOwn(pricing, fullKey) && pricing[fullKey]) || (Object.hasOwn(pricing, model.name) && pricing[model.name]))) || null;
  if (!p) return 0;
  const prompt = Math.max(0, Number(usage.prompt) || 0);
  const cached = Math.min(prompt, Math.max(0, Number(usage.cached) || 0));
  const inRate = Number(p.input) || 0;
  const outRate = Number(p.output) || 0;
  const numOr = (v, fb) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fb);
  const cacheReadRate = p.cacheRead != null ? numOr(p.cacheRead, inRate) : numOr(p.cache_read, inRate);
  const uncached = Math.max(0, prompt - cached);
  return (uncached * inRate + cached * cacheReadRate + (Number(usage.completion) || 0) * outRate) / 1e6;
}

// One cap's state: stop at or past the cap, warn at or past warnAt of it, ok below (cap 0: off).
export function capState(spent, cap, warnAt = SPEND_WARN_DEFAULT) {
  if (!(cap > 0)) return 'ok';
  if (spent >= cap) return 'stop';
  if (spent >= cap * warnAt) return 'warn';
  return 'ok';
}

// The whole picture before a model call. chatSpent: this chat's total (the CLI's CLI_RUN.spent, the page's
// s.usage cost); dailySpent: every chat's total today (GET /api/spend/today) plus this run's own spend.
export function spendStatus({ chatSpent = 0, dailySpent = 0, settings = {} } = {}) {
  const cap = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const warnAt = Math.min(1, Math.max(0.1, Number(settings.spendWarnAt) || SPEND_WARN_DEFAULT));
  const chat = { spent: chatSpent, cap: cap(settings.spendCapChat), state: capState(chatSpent, cap(settings.spendCapChat), warnAt) };
  const daily = { spent: dailySpent, cap: cap(settings.spendCapDaily), state: capState(dailySpent, cap(settings.spendCapDaily), warnAt) };
  const state = chat.state === 'stop' || daily.state === 'stop' ? 'stop' : chat.state === 'warn' || daily.state === 'warn' ? 'warn' : 'ok';
  return { state, warnAt, chat, daily, over: chat.state === 'stop' ? 'chat' : daily.state === 'stop' ? 'daily' : '' };
}

// A short line for the user (CLI output / the page's own text): what was crossed, and the numbers.
export function spendLine(status, say = (text, ...args) => text.replace(/\{(\d+)\}/g, (_, i) => args[i])) {
  const money = (n) => `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
  const part = (x, text) => (x.cap > 0 ? say(text, money(x.spent), money(x.cap)) : '');
  const bits = [part(status.chat, 'this chat {0} of {1}'), part(status.daily, 'today {0} of {1}')].filter(Boolean);
  return `${say(status.state === 'stop' ? 'Spend cap reached' : status.state === 'warn' ? 'Spend warning' : 'Spend')}: ${bits.join(' · ') || say('no caps set')}`;
}
