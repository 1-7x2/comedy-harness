// What was learned from the user's chats (From Chats, settings.memories), moved out of server.js: listing, adding,
// deleting, export and import, and "Tidy up" (a model finds the double and outdated ones; the user confirms). The other
// two kinds of memory, Memory Summary and Project Memory, are in lib/memorycenter.js and never tidied.
import path from 'node:path';
import { MEM_CATS, keepChats, vetMemory, memSimilar, sameProjectScope, topicForMemory } from '../public/memory.js';
import { filterMemories } from '../public/memorylist.js';

export function createMemories({ getSettings, newId, saveSettings, serverLlm }) {
  // Shared long-term memory management for the CLI and server: always saves through saveSettings() so memoryStore stays synced.
  const MEMORY_EXPORT_FORMAT = 'comedy-harness-memory';
  function listMemories({ q = '', kind = '', where = '' } = {}) {
    const list = getSettings().memories || [];
    return filterMemories(list, { q, kind, where }).map((i) => list[i]);
  }
  async function addMemoryItem({ text, category = 'note', source = 'you', project = '' } = {}) {
    const v = vetMemory({ text, category }, { source, gate: { explicit: true } });
    if (!v.ok) return { ok: false, error: v.reason };
    const list = [...(getSettings().memories || [])];
    const proj = project ? path.resolve(String(project)) : '';
    const at = list.findIndex((x) => memSimilar(x.text, v.text) >= 0.75 && sameProjectScope(x.project, proj));
    let entry;
    if (at >= 0) {
      entry = { ...list[at], text: v.text, category: v.category, updated: Date.now(), ...(proj ? { project: proj } : {}) };
      entry.topic = topicForMemory(entry);
      list[at] = entry;
    } else {
      entry = { id: newId(), text: v.text, category: v.category, source: ['you', 'agent', 'auto'].includes(source) ? source : 'you', created: Date.now(), ...(proj ? { project: proj } : {}) };
      entry.topic = topicForMemory(entry);
      list.push(entry);
    }
    getSettings().memories = list.slice(-200);
    await saveSettings();
    return { ok: true, action: at >= 0 ? 'updated' : 'added', entry };
  }
  async function deleteMemoryItem(id) {
    const list = getSettings().memories || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    const [removed] = list.splice(idx, 1);
    getSettings().memories = list;
    await saveSettings();
    return removed;
  }
  function exportMemoriesPayload() {
    const memories = (getSettings().memories || []).map(({ text, category, source, created, updated, muted, project, topic, core }) => ({
      text, category, source, created,
      ...(updated ? { updated } : {}),
      ...(muted ? { muted: true } : {}),
      ...(project ? { project } : {}),
      ...(topic ? { topic } : {}),
      ...(core !== undefined ? { core } : {}),
    }));
    return { format: MEMORY_EXPORT_FORMAT, version: 1, exported: new Date().toISOString(), memories };
  }
  async function importMemoriesText(raw, { by = 'import' } = {}) {
    let items;
    try {
      const j = JSON.parse(raw);
      items = Array.isArray(j) ? j : Array.isArray(j?.memories) ? j.memories : Array.isArray(j?.settings?.memories) ? j.settings.memories : null;
      if (!items) throw new Error('this file has no memories in it');
    } catch (e) {
      if (/^\s*[[{]/.test(String(raw || ''))) throw e.message.includes('no memories') ? e : new Error('the file isn’t valid JSON');
      items = String(raw || '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && !l.startsWith('#'));
    }
    const list = [...(getSettings().memories || [])];
    const totals = { added: 0, updated: 0, skipped: 0 };
    for (const it of items.slice(0, 500)) {
      const text = String(typeof it === 'string' ? it : it?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
      if (text.length < 4 || !vetMemory({ text }, { source: 'you', gate: { explicit: true } }).ok) { totals.skipped++; continue; }
      const project = typeof it === 'object' && it?.project ? String(it.project) : '';
      const at = list.findIndex((x) => memSimilar(x.text, text) >= 0.75 && sameProjectScope(x.project, project));
      const category = MEM_CATS.includes(it?.category) ? it.category : 'note';
      const topic = typeof it === 'object' && it?.topic ? it.topic : undefined;
      const core = typeof it === 'object' && typeof it?.core === 'boolean' ? it.core : at < 0 && !project ? true : undefined; // (Always Include starts on)
      if (at < 0 && list.length >= 200) { totals.skipped++; continue; } // (full: it took the place of the oldest ones, without a word)
      if (at < 0) {
        const entry = { id: newId(), text, category, source: ['you', 'agent', 'auto'].includes(it?.source) ? it.source : 'you', created: Number(it?.created) || Date.now(), muted: !!it?.muted, ...(project ? { project } : {}), ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}) };
        entry.topic = topicForMemory(entry);
        list.push(entry);
        totals.added++;
      } else if (list[at].text !== text && Number(it?.updated || it?.created) > Number(list[at].updated || list[at].created)) {
        list[at] = { ...list[at], text, category, ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}), updated: Number(it.updated || it.created) };
        list[at].topic = topicForMemory(list[at]);
        totals.updated++;
      } else {
        totals.skipped++;
      }
    }
    if (totals.added || totals.updated) {
      getSettings().memories = list.slice(-200);
      await saveSettings({ memoryBy: by });
    }
    return totals;
  }

  // ---- tidying memories: a model reads them all and proposes merges (the same thing said twice, or one replacing
  // another) and drops (out of date, or contradicted by a newer one). The page shows them to confirm; with
  // "memoryTidy" on they are applied once a day by themselves. Paused memories are left alone, and only memories
  // of the same project (or both for every project) are merged.
  const TIDY_PROMPT = 'You tidy an AI assistant\'s long-term memories about its user. Each line is one memory: a number, its kind and (when it has one) the project it is for, then the text. Find (1) memories that say the same thing, or where a newer one replaces an older one: merge them into one short sentence; (2) memories that are clearly out of date or contradicted by another: drop them. Change nothing else, and never invent facts. Answer with JSON only: {"merge": [{"items": [numbers], "text": "the merged memory"}], "drop": [{"item": number, "why": "short reason"}]}. Empty lists when there is nothing to tidy.';
  async function tidyMemories({ apply = false, model = '' } = {}) {
    const all = getSettings().memories || [];
    const live = all.map((m, i) => ({ m, n: i + 1 })).filter((x) => !x.m.muted);
    if (live.length < 3) return { merges: [], drops: [] };
    const lines = live.map(({ m, n }) => `${n}. [${m.category || 'note'}${m.project ? `, project ${path.basename(m.project)}` : ''}] ${m.text}`).join('\n');
    const text = await serverLlm(model, [{ role: 'system', content: TIDY_PROMPT }, { role: 'user', content: lines }], { json: true, timeout: 120000 });
    let j = null; try { j = JSON.parse(String(text).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { j = null; }
    const ok = (n) => Number.isInteger(n) && n >= 1 && n <= all.length && !all[n - 1].muted;
    const used = new Set();
    const merges = [];
    for (const g of Array.isArray(j?.merge) ? j.merge : []) {
      const items = [...new Set((g.items || []).map(Number))].filter(ok);
      const t = String(g.text || '').replace(/\s+/g, ' ').trim().slice(0, 400);
      if (items.length < 2 || !t || items.some((n) => used.has(n))) continue;
      if (new Set(items.map((n) => all[n - 1].project || '')).size > 1) continue; // one project's memory never joins another's
      items.forEach((n) => used.add(n));
      merges.push({ ids: items.map((n) => all[n - 1].id), from: items.map((n) => all[n - 1].text), text: t });
    }
    const drops = [];
    for (const d of Array.isArray(j?.drop) ? j.drop : []) {
      const n = Number(d.item);
      if (!ok(n) || used.has(n)) continue;
      used.add(n);
      drops.push({ id: all[n - 1].id, text: all[n - 1].text, why: String(d.why || '').slice(0, 200) });
    }
    if (apply && (merges.length || drops.length)) applyTidy({ merges, drops });
    return { merges, drops };
  }
  function applyTidy({ merges = [], drops = [] }) {
    let list = [...(getSettings().memories || [])];
    for (const g of merges) {
      const all = list.filter((x) => g.ids.includes(x.id)); const first = all[0];
      if (!first) continue;
      list = list.filter((x) => !g.ids.includes(x.id) || x === first);
      Object.assign(first, { text: g.text, updated: Date.now(), tidied: true }); keepChats(first, all);
    }
    const gone = new Set(drops.map((d) => d.id));
    getSettings().memories = list.filter((x) => !gone.has(x.id));
    getSettings().memoryTidyAt = Date.now();
    return saveSettings({ memoryBy: 'tidy' });
  }

  return {
    addMemoryItem, applyTidy, deleteMemoryItem, exportMemoriesPayload, importMemoriesText, listMemories, tidyMemories,
  };
}
