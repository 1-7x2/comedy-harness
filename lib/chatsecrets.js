// Passwords and keys the user typed into the card of ask_secret. They live in memory, per chat, until the app closes:
// never in the chat, never on disk, and a model only ever hears that one is there. They reach the place that needs them
// as environment variables of the chat's commands, as {{NAME}} in http_request and manage_mcp, or in a .env file the
// user agreed to on the card.
const chats = new Map(); // chat -> Map(name -> value)
const NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
// Names that would change how programs on this PC run.
const RESERVED = /^(PATH|PATHEXT|HOME|USERPROFILE|TEMP|TMP|SHELL|COMSPEC|SYSTEMROOT|WINDIR|NODE_OPTIONS|NODE_PATH|LD_.*|DYLD_.*|PYTHONPATH|PYTHONSTARTUP|PSMODULEPATH|BASH_ENV|ENV|IFS|GIT_SSH.*|COMEDY_.*|ELECTRON_.*)$/;

export function secretName(v) {
  const n = String(v || '').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
  if (!NAME.test(n)) throw new Error('name is required: the name of the variable, like OPENAI_API_KEY.');
  if (RESERVED.test(n)) throw new Error(`${n} is a name the system uses. Take another one, like MY_${n}.`);
  return n;
}
// The chat a call belongs to: a helper's calls count for the chat that sent it.
export const chatOf = (ctx) => String(ctx?.turn?.chat || ctx?.sessionId || 'cli');
export const setSecret = (chat, name, value) => { const id = String(chat || 'cli'); if (!chats.has(id)) chats.set(id, new Map()); chats.get(id).set(name, String(value)); };
export const secretNames = (chat) => [...(chats.get(String(chat || 'cli')) || new Map()).keys()];
export const secretEnv = (chat) => Object.fromEntries(chats.get(String(chat || 'cli')) || []);
// The same for a program that WSL starts: Windows hands over only the variables named in WSLENV.
export function secretEnvWsl(chat, base = process.env) { const env = secretEnv(chat); const names = Object.keys(env); return names.length ? { ...env, WSLENV: [base.WSLENV, ...names.map((n) => `${n}/u`)].filter(Boolean).join(':') } : {}; }
export const dropSecrets = (chat) => chats.delete(String(chat || 'cli'));
export const moveSecrets = (from, to) => { const m = chats.get(String(from)); if (m) { chats.set(String(to), m); chats.delete(String(from)); } };

// {{NAME}} -> the value, in every text of an argument. A name nobody gave a value for is an error: sent as it stands, it
// would look like a wrong key.
export function fillSecrets(chat, value) {
  const have = chats.get(String(chat || 'cli')) || new Map();
  const fill = (v) => {
    if (typeof v === 'string') return v.replace(/\{\{\s*([A-Z][A-Z0-9_]{0,63})\s*\}\}/g, (all, n) => { if (!have.has(n)) throw new Error(`There is no {{${n}}} in this chat${have.size ? ` (there is ${[...have.keys()].map((k) => `{{${k}}}`).join(', ')})` : ''}. Ask the user for it with ask_secret first.`); return have.get(n); });
    if (Array.isArray(v)) return v.map(fill);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  };
  return fill(value);
}
// What a tool answers, without the values: a program may print the key it was given, and a file may hold it. In the
// plain form, and as base64 and in web addresses.
// (no chat given: those of every chat)
export function hideSecrets(chat, text) {
  let s = String(text ?? ''); if (!chats.size) return s; const have = chat ? chats.get(String(chat)) || [] : [...chats.values()].flatMap((m) => [...m]);
  for (const [name, v] of have) {
    if (v.length < 4) continue;
    for (const form of new Set([v, encodeURIComponent(v), Buffer.from(v).toString('base64'), JSON.stringify(v).slice(1, -1)])) if (form.length >= 4) s = s.split(form).join(`[${name}]`);
  }
  return s;
}
// NAME=value in the text of a .env file: the line is replaced when the name is there already.
export function putInEnvFile(text, name, value) {
  const quoted = /^[\w.\-/+:@=]*$/.test(value) ? value : (value.includes("'") || /[\r\n]/.test(value)) ? `"${value.replace(/[\\"$`]/g, '\\$&').replace(/\r/g, '\\r').replace(/\n/g, '\\n')}"` : `'${value}'`;
  const eol = text.includes('\r\n') ? '\r\n' : '\n'; const lines = text ? text.replace(/\r?\n$/, '').split(/\r?\n/) : []; const at = lines.findIndex((l) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(l));
  if (at >= 0) lines[at] = `${/^\s*export\s/.test(lines[at]) ? 'export ' : ''}${name}=${quoted}`; else lines.push(`${name}=${quoted}`);
  return `${lines.join(eol)}${eol}`;
}
