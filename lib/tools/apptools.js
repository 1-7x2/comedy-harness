// The tools that are about Comedy Harness itself (roadmap items T67 to T70): its own guide, the user's chats, a setting, and reminders. Put
// together for server.js, which says how chats and settings are kept. system_info (T102) says what this computer is.
import path from 'node:path';
import { fitAppCall } from '../../public/apptools.js';
import { createAppHelp } from '../apphelp.js';
import { createChatTool } from '../chattool.js';
import { systemInfo } from '../pcinfo.js';
import { createReminders } from '../reminders.js';
import { createSettingTool } from '../settingtool.js';

// live.settings: the ones in use. api: the window's own routes, so that a setting follows the rules of the Settings window. store: the chats
// (lib/chatstore.js). tell(title, body, chat): a notification. say: the app's translator. terminal: this is one, so a running app goes first.
export function createAppTools({ root, dataDir, phone, terminal, live, api, newId, store, projectOf, modelCatalog, askCard, saveSettings, takeSettings, tell, say, language, moved = () => {}, rang = () => {} }) {
  const wake = async () => { await saveSettings(); moved(); };
  const reminders = createReminders({
    list: () => live.settings.automations || [], save: async (list) => { live.settings.automations = list; await wake(); }, take: takeSettings, newId, claims: path.join(dataDir, 'running'), slow: terminal ? 4000 : 0, rang,
    ring: async ({ text, chat, was }) => { await tell(say('Reminder'), was ? `${text} (${say('it was for {0}', was.toLocaleString(language(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))})` : text, chat); },
  });
  const { manage_chats } = createChatTool({
    chats: async () => (await store.allSessions()).filter((s) => !s.subagent).map(store.summarize), card: askCard, tags: store.cleanTags, projects: () => live.settings.projects || [], projectOf,
    change: async (id, fn) => { const s = await store.readSession(id); if (!s) return null; fn(s); await store.writeSession(s); return s; }, put: store.trashSession, back: store.restoreSession, gone: store.listTrash,
  });
  const { change_setting } = createSettingTool({ settings: () => live.settings, put: (patch) => api('PUT', '/api/settings', patch), defaults: () => api('GET', '/api/settings/defaults'), models: async () => (await modelCatalog({ timeout: 4000 })).models, chat: (id) => store.readSession(String(id || ''), { light: true }), card: askCard });
  const app_help = createAppHelp({ root, language: () => live.settings.language || 'en', phone });
  // (code can call them as well, past the window's repair of a call: the same names fit there)
  const all = { app_help, manage_chats, change_setting, remind_me: reminders.remind_me, system_info: async (args) => ({ text: await systemInfo(args) }) };
  const fitted = Object.fromEntries(Object.entries(all).map(([name, run]) => [name, (args, ws, ctx) => run(fitAppCall(name, args || {}), ws, ctx)]));
  return { reminders, appTools: phone ? { app_help: fitted.app_help } : fitted };
}
