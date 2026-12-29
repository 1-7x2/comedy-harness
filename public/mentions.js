// The "@" menu's logic (public/app.js draws it): what is being typed after an "@", what goes into the message when
// something is picked, and how much of another chat goes along with "@chat:". No browser or Node APIs here.

// The groups of the menu that can be asked for by name: "@skill:", "@note:"…
export const MENTION_KINDS = ['skill', 'rule', 'terminal', 'chat', 'note', 'artifact', 'image'];

// What is being typed after an "@" right before the caret: { q, start, quoted, spaced }, or null. start is where the
// "@" is. A name with spaces works in quotes (@"my file.txt) and without (@my file): spaced says that the words may
// as well be the rest of the sentence, so the menu only stays open while they still match something.
export function mentionAt(text, caret = String(text || '').length) {
  const before = String(text || '').slice(0, caret);
  const quoted = /(?:^|\s)@((?:[a-z]+:)?)"([^"\n]{0,200})$/.exec(before);
  if (quoted) return { q: quoted[1] + quoted[2], start: before.lastIndexOf('@', before.length - quoted[2].length - 1), quoted: true, spaced: false };
  const m = /(?:^|\s)@([^@"\n]{0,80})$/.exec(before);
  if (!m || /^\s/.test(m[1]) || /\s{2,}/.test(m[1])) return null;
  return { q: m[1], start: before.length - m[1].length - 1, quoted: false, spaced: /\s/.test(m[1]) };
}
// "skill:web" → { kind: 'skill', needle: 'web' }; "main.js" → { kind: '', needle: 'main.js' }
export function mentionKind(q) {
  const m = /^([a-z]+):(.*)$/i.exec(String(q || ''));
  const kind = m && MENTION_KINDS.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : '';
  return { kind, needle: (kind ? m[2] : String(q || '')).trim().toLowerCase() };
}
// What a picked thing looks like in the message: @src/app.js, @"My notes.txt", @note:"Garden plan".
export function mentionText(type, label) {
  const name = String(label || '').replace(/["\n\r]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  const shown = /\s/.test(name) ? `"${name}"` : name;
  return MENTION_KINDS.includes(type) ? `@${type}:${shown}` : `@${shown}`;
}
// The message with the picked thing in place of what was typed: { text, caret }.
export function putMention(text, caret, at, inserted) {
  const before = `${String(text).slice(0, at.start)}${inserted} `;
  const after = String(text).slice(caret).replace(/^"/, '').replace(/^ /, '');
  return { text: before + after, caret: before.length };
}

// Names that match, the closest first: the name itself, names that start with it, then the rest in their own order.
export function matching(list, needle, nameOf = (x) => x) {
  const n = String(needle || '').toLowerCase();
  if (!n) return [...list];
  const words = n.split(/\s+/);
  return list.map((x, i) => ({ x, i, name: String(nameOf(x) || '').toLowerCase() })).filter((o) => words.every((w) => o.name.includes(w)))
    .sort((a, b) => Number(b.name === n) - Number(a.name === n) || Number(b.name.startsWith(n)) - Number(a.name.startsWith(n)) || a.i - b.i).map((o) => o.x);
}

// Every "@" mention in a whole message (outside fenced code blocks and inline code), for the terminal CLI:
// @src/app.js, @"my docs/Shopping list.txt", @folder/, @skill:good-ui, @rule:COMEDY.md, @chat:"Trip plan", @note:Roses.
// Email addresses (me@example.com) and lone "@" are ignored. Returns [{ raw, kind, value, quoted, altValue }].
export function extractMentions(text) {
  const plain = String(text || '').replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  const out = [];
  const re = /(?:^|[\s([,])@((?:[a-z]+:)?(?:"[^"\n]{1,240}"|[^\s@"`]+))/gi;
  for (const m of plain.matchAll(re)) {
    const token = m[1];
    const km = /^([a-z]+):(.*)$/i.exec(token);
    const kind = km && MENTION_KINDS.includes(km[1].toLowerCase()) ? km[1].toLowerCase() : '';
    const body = kind ? km[2] : token;
    const quoted = body.length >= 2 && body.startsWith('"') && body.endsWith('"');
    let value = quoted ? body.slice(1, -1).trim() : body.replace(/[,;:!?)\]]+$/, '');
    if (!value || (!quoted && /^\.+$/.test(value))) continue;
    const altValue = !quoted && /\.+$/.test(value) ? value.replace(/\.+$/, '') : '';
    const raw = `@${kind ? `${kind}:` : ''}${quoted ? `"${value}"` : value}`;
    out.push({ raw, kind, value, quoted, altValue });
  }
  return out;
}

// ------------------------------------------------------------------ another chat
const WHO = { user: 'USER', assistant: 'ASSISTANT' };
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Another chat as text for this one, in at most `room` characters: all of it when it fits; else its summary (the one
// compaction wrote, or what the user asked for, message by message) and as many of its newest messages as fit, whole.
// Tool results stay out, as before: what they led to is in the answers. { text, shown, total, summary }
export function chatText(chat, room = 24000) {
  const said = (chat?.messages || []).filter((m) => Object.hasOwn(WHO, m.role) && !m.hidden && !m.harness && flat(m.content));
  const total = said.length;
  const line = (m) => `${WHO[m.role]}: ${String(m.content).trim()}${(m.attachments || []).length ? `\n(attached: ${m.attachments.map((a) => a.name).join(', ')})` : ''}`;
  const head = `[Another chat of the user, "${flat(chat?.title) || 'Untitled'}"${chat?.workspace ? `, about ${chat.workspace}` : ''}: ${total} message${total === 1 ? '' : 's'}`;
  const all = said.map(line).join('\n\n');
  if (all.length + head.length + 40 <= room) return { text: `${head}, all of them]\n\n${all}`, shown: total, total, summary: false };
  // A quarter of the room for what is left out, the rest for the newest messages.
  const part = Math.floor(room / 4);
  const kept = []; let used = head.length + part + 160;
  for (let i = said.length - 1; i >= 0; i--) {
    const t = line(said[i]);
    if (used + t.length + 2 > room) {
      if (!kept.length) kept.push(`${t.slice(0, Math.max(200, room - used - 40))}\n…[cut short]`);
      break;
    }
    kept.unshift(t); used += t.length + 2;
  }
  const left = said.slice(0, total - kept.length);
  let about = String(chat?.summary || '').trim();
  if (!about) { // never compacted: what the user asked for, shortened evenly
    const asked = left.filter((m) => m.role === 'user').map((m) => flat(m.content));
    const each = Math.max(40, Math.floor(part / Math.max(1, asked.length)) - 4);
    about = `What the user wrote in them:\n${asked.map((t) => `- ${t.length > each ? `${t.slice(0, each)}…` : t}`).join('\n')}`;
  }
  if (about.length > part) about = `${about.slice(0, part)}\n…[cut short]`;
  return { text: `${head}. The first ${left.length} as a summary, the newest ${kept.length} word for word]\n\n${about}\n\n[From here on, word for word]\n\n${kept.join('\n\n')}`, shown: kept.length, total, summary: true };
}
