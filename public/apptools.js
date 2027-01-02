// The tools that are about Comedy Harness itself (lib/tools/apptools.js): what a model reads about them, for the app, the terminal and Comedy
// Chat alike, and which calls the user is asked about. Short on purpose: a small model on a PC reads all of it before it answers.
const text = (description) => ({ type: 'string', description }); const yes = (description) => ({ type: 'boolean', description });
const tool = (name, hint, description, properties, required = []) => ({ name, hint, description, parameters: { type: 'object', properties, required } });
export const CHAT_ACTIONS = ['list', 'rename', 'tag', 'untag', 'pin', 'unpin', 'archive', 'unarchive', 'move', 'delete', 'restore'];

export const APP_TOOLS = [
  tool('app_help', 'how this app works: where to click, what a button or setting does', 'Look something up in the guide of Comedy Harness, the app you run in: where to click, what a button or a setting does, how to pair a phone, add a key, install or update it. Use it for every question about this app and answer with the names it gives. Not for other programs.', {
    question: text('What the user wants to know about the app') }, ['question']),
  tool('manage_chats', 'the user\'s chats: list, rename, tag, pin, archive, move into a project, delete', 'The user\'s own chats in Comedy Harness: list them, or rename, tag, pin, archive, delete one or several, or move them into a project. Before a delete the user is asked, and the chat waits 30 days in Recently Deleted (restore brings it back). To find what was said in a chat use search_chats.', {
    action: { type: 'string', enum: CHAT_ACTIONS }, chat: text('The chat: its name or id. Leave it out for this chat'), chats: { type: 'array', items: { type: 'string' }, description: 'Or several' }, title: text('rename: the new name'), tags: text('tag, untag: like "work, ideas"'), project: text('move: the name of a project, or "none"'),
    query: text('Instead of chat: every chat with these words in its name, tags or project'), older_than: { type: 'integer', description: 'Instead of chat: every chat not used for this many days' }, archived: yes('list: the archived ones'), deleted: yes('list: what is in Recently Deleted') }),
  tool('change_setting', 'see or change a setting of this app, or the model or effort of this chat', 'See or change a setting of Comedy Harness (language, number of web results, notifications, context length, output style, spending cap and more), or the model or the effort of this chat. The user is asked before a change. Without setting it lists them all. Permissions (Turbo and the others), the sandbox and keys are only the user\'s to change, in Settings.', {
    setting: text('Its name, like "maximum web results", "language", "model", or "effort" (how hard you think: "think harder" is effort high)'), value: text('The new value, like "20", "German" or "off"'), action: { type: 'string', enum: ['list', 'change', 'reset'], description: 'Default: change when there is a value' } }),
  tool('remind_me', 'remind the user of something at a time, with a notification; list and delete reminders', 'Remind the user of something: at that time a notification comes up, without an AI. It also lists, changes and deletes reminders. Work that an AI should do later is schedule_task.', {
    text: text('What to remind of, in the user\'s own words and language, like "call mom"'), when: text('Like "17:00", "tomorrow 9:00", "friday 15:00", "in 20 minutes" or "2027-01-31 08:30". Again and again: "every day 9:00", "weekdays 7:30" or "every monday 8:00"'),
    action: { type: 'string', enum: ['create', 'list', 'change', 'delete'], description: 'Default create' }, id: text('change, delete: which reminder, by its text or id') }),
  tool('system_info', 'this computer: memory, graphics card, free disk space, processor, battery, what uses the memory', 'What this computer is and how it is doing: system, processor, memory, graphics card, how full the disks are, the battery, and which programs use the most memory. Use this, not a command.', {
    about: text('Only a part of it: "memory", "disks", "graphics", "processor", "battery" or "programs"') }),
];
export const APP_TOOL_NAMES = APP_TOOLS.map((t) => t.name);
export const APP_TOOL_HINTS = Object.fromEntries(APP_TOOLS.map((t) => [t.name, t.hint]));
// (on a phone only the guide: Comedy Chat is for chatting, and the rest is about what a PC has)
export const PHONE_APP_TOOLS = ['app_help'];

const act = (args) => String(args?.action || '').toLowerCase();
// A call of these that only looks
export const appToolReads = (name, args) => (name === 'app_help' || name === 'system_info' ? true : name === 'manage_chats' ? ['', 'list', 'find', 'search', 'show', 'get'].includes(act(args)) && !args?.title : name === 'remind_me' ? ['list', 'show'].includes(act(args)) : name === 'change_setting' ? ['list', 'get', 'show'].includes(act(args)) || (!act(args) && (args?.value ?? args?.to ?? '') === '') : false);
const first = (a, keys) => { for (const k of keys) if (a[k] !== undefined && a[k] !== null && a[k] !== '') return a[k]; return undefined; };
const DAYS = { day: 1, week: 7, fortnight: 14, month: 30, year: 365 };
// "3 months" -> 90. A bare number is days.
const daysIn = (v) => { const m = /(\d+(?:[.,]\d+)?|\ba|\ban|\bone)?\s*(day|week|fortnight|month|year)s?/i.exec(String(v ?? '')); if (m) return Math.round((m[1] && /\d/.test(m[1]) ? Number(m[1].replace(',', '.')) : 1) * DAYS[m[2].toLowerCase()]); const n = Number(v); return Number.isFinite(n) ? n : v; };
// The names a model knows from elsewhere, put in their place: once in front of the call's repair (public/toolrepair.js), and again in the tool
// itself, which code can call too. "name" is the new title when a chat is renamed, and the chat itself when it is pinned.
const SPELLINGS = {
  app_help: [['question', ['query', 'topic', 'q', 'about', 'search', 'text']]],
  system_info: [['about', ['part', 'parts', 'section', 'what', 'info', 'type', 'component', 'query', 'category']]],
  change_setting: [['setting', ['name', 'key', 'option', 'id', 'setting_name', 'setting_id']], ['value', ['to', 'new_value', 'set_to', 'state', 'enabled']]],
  remind_me: [['text', ['message', 'what', 'about', 'title', 'reminder', 'note', 'task', 'content', 'description', 'subject']], ['every', ['repeat', 'recurrence', 'frequency', 'interval']]],
};
export function fitAppCall(name, given) {
  const a = { ...given }; const put = (to, from) => { if (a[to] !== undefined && a[to] !== null && a[to] !== '') { for (const k of from) delete a[k]; return; } const v = first(a, from); for (const k of from) delete a[k]; if (v !== undefined) a[to] = v; };
  if (name === 'remind_me' && ['change', 'delete', 'remove', 'cancel', 'edit'].includes(act(a))) put('id', ['reminder', 'reminder_id', 'name']);
  for (const [to, from] of SPELLINGS[name] || []) put(to, from);
  if (name === 'remind_me' && !a.when) { const day = first(a, ['date', 'day', 'due_date', 'at_date']); const time = first(a, ['at', 'time', 'datetime', 'due', 'due_at', 'date_time', 'remind_at']); const mins = first(a, ['minutes', 'in_minutes', 'delay_minutes']); const when = mins !== undefined && /^\d+$/.test(String(mins)) ? `in ${mins} minutes` : [day, time].filter((x) => x !== undefined).join(' '); if (when) a.when = when; for (const k of ['date', 'day', 'due_date', 'at_date', 'at', 'time', 'datetime', 'due', 'due_at', 'date_time', 'remind_at', 'minutes', 'in_minutes', 'delay_minutes']) delete a[k]; }
  if (name === 'manage_chats') {
    const renames = ['rename', 'title', 'name'].includes(act(a)) || (!act(a) && first(a, ['new_title', 'new_name', 'title']) !== undefined); if (renames) put('title', ['new_title', 'new_name', 'to', ...(a.title === undefined ? ['name'] : [])]); put('chat', ['chat_id', 'id', 'chat_name', 'conversation', 'conversation_id', ...(renames ? [] : ['name', 'title'])]); put('chats', ['chat_ids', 'ids', 'conversations']);
    put('tags', ['tag', 'labels', 'label']); put('project', ['project_name', 'to_project', 'folder', ...(act(a) === 'move' ? ['to'] : [])]); put('older_than', ['older_than_days', 'days', 'unused_for', 'inactive_days', 'age']); put('query', ['search', 'keywords', 'filter', 'contains']); if (a.older_than !== undefined) a.older_than = daysIn(a.older_than);
  }
  return a;
}
