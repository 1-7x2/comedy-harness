// Next-message ghost suggestions: after a reply finishes, one small extra model call guesses what you will type next
// and the empty message box shows it in grey. Tab puts it in the box (it is never sent by itself); typing anything,
// switching chats or sending hides it.
// Settings (General): ghostSuggest (on by default) and ghostSuggestLocal (off by default, because on a local model it
// costs one more generation on your own GPU after every reply).

export const GHOST_SYSTEM = 'You guess the next message the user will type to their AI assistant in this chat. Reply with that message only, written as the user: one short line of at most 12 words, in the same language the user writes in. It must be the natural next step (try it, fix what failed, the follow-up question). No quotes, no labels, no explanation. If there is no clear next step, reply with NONE.';

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join(' ') : '');

// Is a suggestion wanted for this chat's model? Cloud models by default; local models (Ollama, Strata, LM Studio,
// llama.cpp, vLLM and any custom server on this PC) only when asked.
const isLocal = (m) => !!m && (m.local === true || m.provider === 'ollama' || /^(?:llamacpp(?:-router)?|lmstudio|vllm|local-)/.test(String(m.provider || '')));
export function ghostWanted(settings = {}, model = null) {
  if (!model || settings.ghostSuggest === false || globalThis.document?.documentElement?.classList.contains('phone')) return false; // (a phone has no Tab key to take it)
  if (isLocal(model)) return settings.ghostSuggestLocal === true;
  return true;
}

// The small request: the last thing the user said and the end of the reply, nothing else (cheap and quick).
export function ghostMessages(messages = []) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user' && !m.hidden && textOf(m.content).trim());
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant' && textOf(m.content).trim());
  if (!lastUser || !lastReply) return null;
  const u = textOf(lastUser.content).trim();
  const a = textOf(lastReply.content).trim();
  const said = `User: ${u.length > 1500 ? `${u.slice(0, 1500)}…` : u}\n\nAssistant: ${a.length > 3000 ? `…${a.slice(-3000)}` : a}`;
  return [{ role: 'system', content: GHOST_SYSTEM }, { role: 'user', content: `${said}\n\nThe user's next message:` }];
}

// Keep only a usable one-line message; '' when the model said nothing useful.
export function cleanGhost(raw, lastUser = '') {
  let s = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  s = s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  s = s.replace(/^(user|you|next message|the user's next message)\s*[:：]\s*/i, '').replace(/^[-*>•]\s+/, '');
  s = s.replace(/^["'“”‘’«»「」『』]+|["'“”‘’«»「」『』]+$/g, '').trim();
  if (!s || /^none\.?$/i.test(s) || /^n\/a$/i.test(s)) return '';
  if (s.length > 120 || s.split(/\s+/).length > 20) return '';
  if (/^(sure|certainly|of course|here(?:'s| is)|i (?:can|will|would|have|'ll|'ve)|as an ai)\b/i.test(s)) return ''; // the model answered instead of guessing
  if (lastUser && s.toLowerCase() === String(lastUser).trim().toLowerCase()) return ''; // the same message again
  return s;
}
