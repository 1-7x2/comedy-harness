// Numbers about the chats, moved out of server.js: /insights, and what today's cloud calls cost.
import path from 'node:path';
import { usageCostUsd } from '../public/spendcap.js';

export function createInsights({ allSessions, effectivePricing }) {
  // ---- /insights: counts across the chats of the last N days (the app and the CLI show them as a report).
  async function chatInsights(days = 30) {
    const since = Date.now() - days * 86400000;
    const chats = (await allSessions()).filter((c) => (c.updated || c.created || 0) >= since);
    const count = (map, k, n = 1) => { if (k) map.set(k, (map.get(k) || 0) + n); };
    const tools = new Map(); const failed = new Map(); const models = new Map(); const projects = new Map(); const sources = new Map(); const days7 = new Map();
    let user = 0, replies = 0, tokens = 0, files = 0, cost = 0;
    for (const c of chats) {
      count(sources, c.source === 'cli' ? 'terminal' : c.source === 'automation' ? 'automation' : String(c.source || '').startsWith('import') ? 'imported' : 'app');
      count(projects, c.workspace ? path.basename(c.workspace) : '(no project)');
      files += (c.fileChanges || []).length;
      const results = new Map((c.messages || []).filter((x) => x.role === 'tool').map((x) => [x.toolCallId, x]));
      for (const x of c.messages || []) {
        if (x.role === 'user') { user++; const d = new Date(x.ts || c.created || 0); if (!Number.isNaN(d.getTime())) count(days7, d.toISOString().slice(0, 10)); }
        if (x.role !== 'assistant') continue;
        replies++;
        count(models, x.model?.name);
        if (x.usage) { tokens += (x.usage.prompt || 0) + (x.usage.completion || 0); cost += Number(x.usage.cost) || 0; }
        for (const t of x.toolCalls || []) { count(tools, t.name); const r = results.get(t.id); if (r && r.ok === false) count(failed, t.name); }
      }
    }
    const top = (map, n = 8) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
    return { days, chats: chats.length, userMessages: user, replies, tokens, cost, filesChanged: files, tools: top(tools, 12), failedTools: top(failed, 6), models: top(models), projects: top(projects), sources: top(sources), busiestDays: top(days7, 3), titles: chats.slice(0, 60).map((c) => c.title).filter(Boolean) };
  }

  // ---- spend caps (public/spendcap.js): what today's model calls cost across every chat, from the usage each
  // reply already keeps (the provider's own cost, or Settings' modelPricing). exclude: a chat the caller counts
  // itself (the CLI adds its own run's spend, so its saved replies are not counted twice).
  async function spendToday({ exclude = '', now = Date.now() } = {}) {
    const d = new Date(now); d.setHours(0, 0, 0, 0);
    const since = d.getTime();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const byChat = {}; let total = 0; const prices = effectivePricing();
    for (const c of await allSessions()) {
      if (c.id === exclude) continue;
      let sum = 0;
      for (const m of c.messages || []) {
        if (m.role !== 'assistant' || !m.usage || (m.ts || 0) < since) continue;
        sum += usageCostUsd(m.model, m.usage, prices);
      }
      if (sum > 0) { byChat[c.id] = sum; total += sum; }
    }
    return { day, total, byChat };
  }

  return { chatInsights, spendToday };
}
