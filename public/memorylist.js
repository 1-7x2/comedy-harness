// The memory window's list: searched, filtered by kind and by where a memory counts, each with the day it was saved.
import { fold } from './chatsearch.js';
import { isCoreMemory } from './memory.js';

const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
// The projects that have memories of their own, as saved (one per folder).
export const memoryProjects = (list) => [...new Map((list || []).filter((m) => m.project).map((m) => [norm(m.project), m.project])).values()];
// Which memories the filters leave: their places in the list. where: '' everything, 'every' only those for every chat, or a project's folder.
export function filterMemories(list, { q = '', kind = '', where = '' } = {}) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return (list || []).map((m, i) => ({ m, i })).filter(({ m }) => (!kind || m.category === kind)
    && (!where || (where === 'every' ? !m.project : norm(m.project) === norm(where)))
    && words.every((w) => fold(`${m.text} ${m.category} ${m.topic || ''} ${m.project || ''}`).includes(w)))
    .sort((a, b) => Number(b.m.updated || b.m.created || 0) - Number(a.m.updated || a.m.created || 0)).map((x) => x.i);
}
// "Always Include": what the app saves starts with it on, until the user turns it off. An entry that says nothing about
// it (from another program) counts when it is a name or a standing rule.
export const alwaysIncluded = (m) => isCoreMemory({ ...m, muted: false });
export const toggleAlways = (m) => ({ ...m, core: !alwaysIncluded(m) });
