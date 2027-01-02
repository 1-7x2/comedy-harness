// What a tool of the AI changed in the app itself, taken over by the window: a setting, the model or the effort of the chat, chats with another
// name, other tags or another place, and chats that went to Recently Deleted. The server has saved it (lib/tools/apptools.js) and says so in the
// answer's meta. The window holds its own copy of the settings and of every open chat, and would write the old ones back.
import { setLanguage } from './i18n.js';

export function createAppChanged({
  api, chatOf, countTrash, keepBootChoice, loadModels, moveChatOutOfProjects, moveChatToProject, noteModelPicked, patchChatMeta, refreshSessions,
  refreshUpdateButton, renderAll, renderHeader, renderModelButton, renderStatus, state, touch, trashChats, watchAutomations,
}) {
  async function settingsChanged(keys) {
    const before = state.settings.language || 'en'; state.settings = await api('/api/settings'); const now = state.settings.language || 'en';
    if (now !== before) { await setLanguage(now); renderAll(); renderStatus(); } else renderHeader();
    if (keys.some((k) => ['contextLength', 'localEngineScan', 'modelsCatalogSync'].includes(k))) await loadModels(); renderModelButton();
    if (keys.includes('updateCheck')) refreshUpdateButton(); if (keys.includes('loadingScreen')) keepBootChoice();
  }
  function chatSet(s, { model, think }) {
    const chat = (s.subagent && chatOf(s.id)) || s; if (model) { chat.model = { provider: model.provider, name: model.name }; delete chat.fastFrom; noteModelPicked(model); } if (think) chat.think = think;
    touch(chat, false, true); renderModelButton();
  }
  async function chatsChanged(list) {
    for (const { id, patch = {}, project } of list) {
      if (project !== undefined && state.loaded.has(id)) await (project ? moveChatToProject(id, project) : moveChatOutOfProjects(id));
      patchChatMeta(id, patch);
    }
    await refreshSessions(); countTrash(); if (list.some((c) => c.id === state.current?.id)) renderHeader();
  }
  async function chatsGone(ids) { await trashChats(ids); countTrash(); } // (an open one is closed, and nothing saves it again)
  return function appChanged(s, meta) {
    const all = [meta.settingsChanged && settingsChanged(meta.settingsChanged), meta.chatSet && chatSet(s, meta.chatSet), meta.chatsChanged && chatsChanged(meta.chatsChanged), meta.chatsGone?.length && chatsGone(meta.chatsGone), meta.reminders && watchAutomations()];
    return Promise.all(all).catch((e) => console.warn(`[app] ${e.message}`));
  };
}

// The question before a tool changes something that is the user's to say, or downloads a file: { title, body, yes }. e: what the server asks
// (askCard in server.js). One in every language of the app; setting names are the ones of the Settings window.
export function askWords(e, T, many) {
  const value = (v) => ({ on: T('On'), off: T('Off'), none: T('None') }[v] || T(String(v)));
  if (e.kind === 'setting') return { title: T('Change “{0}”?', T(e.name)), body: T('The AI wants to change this setting from {0} to {1}.', value(e.from), value(e.to)), yes: T('Yes, Change It') };
  if (e.kind === 'chats') { const list = e.names || [e.name]; return { title: many(list.length, 'Delete this chat?', 'Delete {0} chats?'), body: `${list.slice(0, 20).map((n) => `“${n}”`).join(', ')}${list.length > 20 ? ` ${T('…and {0} more', list.length - 20)}` : ''}. ${list.length === 1 ? T('It waits in Recently Deleted for 30 days, where you can bring it back.') : T('They wait in Recently Deleted for 30 days, where you can bring them back.')}`, yes: T('Yes, Delete') }; }
  if (e.kind === 'download') return { title: T('Download “{0}”?', e.name), body: [T('From {0}, {1}, into this folder: {2}', e.host, e.size || T('size not known'), e.folder), e.program ? T('It is a program. Say yes only if you trust this website.') : ''].filter(Boolean).join(' '), yes: T('Yes, Download It') };
  return null;
}
