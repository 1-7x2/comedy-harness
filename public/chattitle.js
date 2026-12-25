// A chat's name from what is in it, without asking a model: the first words you wrote or, in a chat that only has the
// app's own answers, what those are (/joke: the joke's first sentence, /cost: "Cost", /status: "Status", a chess board:
// "Chess with …", !npm test: that). public/app.js gives every chat this name at once; the model writes a better one after
// its first answer. say: the app's translator. No DOM here.
// What a chat without a name is saved as, and what it was saved as before (older chats keep it; they all show as "New Chat").
export const NEW_CHAT = 'New Chat';
const UNNAMED = [NEW_CHAT, 'New Conversation', 'New chat'];
export const isUnnamed = (title) => UNNAMED.includes(title);
const MAX = 48;
const cut = (text) => { const all = [...text]; if (all.length <= MAX) return text; const part = all.slice(0, MAX).join(''); const at = part.lastIndexOf(' '); return `${(at > MAX * 0.6 ? part.slice(0, at) : part).replace(/[\s:,;.]+$/, '')}…`; };
const plain = (text) => text.replace(/[`*_#>|]+/g, '').replace(/\s+/g, ' ').trim();

// Your own message as you typed it: "/flip" or "/commit fix the login", not the sentence or the page of instructions it
// stands for (m.content, what the AI reads). Chats from before 2026-12-25 kept only the first 200 letters of a command.
export const ownText = (m) => { const typed = String(m?.typed || ''); return typed && typed.length !== 200 ? typed : String(m?.content || ''); };

export const firstAsked = (messages) => (messages || []).find((m) => m.role === 'user' && !m.shell);
export function titleFromMessages(messages, say = (x) => x) {
  const list = messages || []; const asked = firstAsked(list);
  if (asked) return cut(String(asked.typed || asked.content || asked.attachments?.[0]?.name || '').replace(/\s+/g, ' ').trim());
  for (const m of list) {
    if (m.kind === 'chess') { const who = m.chess?.opponent?.name; return who ? say('Chess with {0}', who) : say('Chess'); }
    if (m.shell?.command) return cut(`!${m.shell.command}`.replace(/\s+/g, ' '));
    if (m.role !== 'assistant' || !m.content) continue;
    if (m.model?.name === 'cost') return say('Cost');
    const line = String(m.content).split('\n').find((l) => plain(l)) || '';
    const heading = /^\s*(?:#+\s+(.+)|\*\*(.+?)\*\*)/.exec(line);
    const text = plain(heading ? heading[1] || heading[2] : /^.*?(?:[?!。？！]|\.(?=\s|$))/.exec(plain(line))?.[0] || line).replace(/\s*[:：.。]$/, '');
    if (text) return cut(text);
  }
  return '';
}
