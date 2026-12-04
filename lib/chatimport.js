// Chats from other apps, as Comedy Harness chats: the conversations.json of a Claude.ai data export and of a
// ChatGPT data export (Settings → Data controls → Export). Text only: their files, pictures and tool runs are not
// in those files (a note says what was left out). They come in as No-project chats, in Chat mode.
const ms = (v) => { const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v || ''); return Number.isFinite(t) ? t : Date.now(); };

export function detectExport(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.conversations) ? raw.conversations : null;
  if (!list?.length) return '';
  if (list.some((c) => Array.isArray(c?.chat_messages))) return 'claude';
  if (list.some((c) => c?.mapping && typeof c.mapping === 'object')) return 'chatgpt';
  return '';
}
const base = (id, title, created, updated, source, app) => ({
  id, title: String(title || 'Imported chat').slice(0, 120), created, updated, source, importedFrom: app,
  model: { provider: 'imported', name: app }, mode: 'chat', workspace: '', noFolder: true, noProject: true,
  messages: [], todos: [], artifacts: [], fileChanges: [], subagentLogs: [], allowedTools: [], pinned: false,
});

export function fromClaudeAi(list, newId) {
  return list.filter((c) => Array.isArray(c?.chat_messages)).map((c) => {
    const s = base(newId(), c.name, ms(c.created_at), ms(c.updated_at || c.created_at), 'import-claude', 'Claude.ai');
    for (const m of c.chat_messages) {
      const text = String(m.text || (Array.isArray(m.content) ? m.content.filter((x) => x?.type === 'text').map((x) => x.text).join('\n\n') : '') || '').trim();
      const extra = [...(m.attachments || []), ...(m.files || [])].length;
      if (!text && !extra) continue;
      s.messages.push({ id: newId(), role: m.sender === 'human' ? 'user' : 'assistant', content: `${text}${extra ? `\n\n*(${extra} attachment${extra === 1 ? '' : 's'} not included in the export)*` : ''}`, ts: ms(m.created_at), ...(m.sender === 'human' ? {} : { model: { provider: 'imported', name: 'Claude.ai' }, toolCalls: [] }) });
    }
    return s;
  }).filter((s) => s.messages.length);
}

export function fromChatGpt(list, newId) {
  return list.filter((c) => c?.mapping).map((c) => {
    const s = base(newId(), c.title, ms(c.create_time), ms(c.update_time || c.create_time), 'import-chatgpt', 'ChatGPT');
    // The conversation as last shown: from current_node back to the root (other branches are left out).
    const chain = [];
    let node = c.current_node && c.mapping[c.current_node] ? c.current_node : Object.keys(c.mapping).find((k) => !(c.mapping[k].children || []).length);
    for (let guard = 0; node && c.mapping[node] && guard < 10000; guard++) { chain.unshift(c.mapping[node]); node = c.mapping[node].parent; }
    for (const n of chain) {
      const m = n.message;
      const role = m?.author?.role;
      if (!m || !['user', 'assistant'].includes(role) || m.metadata?.is_visually_hidden_from_conversation) continue;
      const parts = Array.isArray(m.content?.parts) ? m.content.parts : [];
      const text = parts.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('\n\n').trim();
      const pics = parts.filter((p) => p && typeof p === 'object' && /image/.test(p.content_type || '')).length;
      if (!text && !pics) continue;
      s.messages.push({ id: newId(), role, content: `${text}${pics ? `\n\n*(${pics} picture${pics === 1 ? '' : 's'} not included in the export)*` : ''}`, ts: ms(m.create_time || c.create_time), ...(role === 'assistant' ? { model: { provider: 'imported', name: m.metadata?.model_slug || 'ChatGPT' }, toolCalls: [] } : {}) });
    }
    return s;
  }).filter((s) => s.messages.length);
}

export function importOtherApp(raw, newId) {
  const kind = detectExport(raw);
  const list = Array.isArray(raw) ? raw : raw?.conversations || [];
  return kind === 'claude' ? fromClaudeAi(list, newId) : kind === 'chatgpt' ? fromChatGpt(list, newId) : null;
}
