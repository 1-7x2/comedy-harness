// "No" is the end of it. A small model read "Denied by user ... or try another way", and asked for the same file five more times, each
// time a little different (gemma4:e4b, 2027-01-02). What it is told now says to stop, and the third time nobody is asked any more.
// Shared by the page (public/toolpermit.js) and the terminal (cli.js). Pure: no browser or Node APIs.
const NO_RE = /^(?:Error: )?(?:Denied by user\b|The user (?:denied|declined)\b|Not run: the user denied this\b)/i;
// What a call is about: the file it changes, the program with what it should do ("npm install"), or the website.
function about(c) {
  const a = c.args || {}; if (c.name === 'run_command') return `run ${String(a.command || '').trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase()}`;
  if (a.url) { try { return `${c.name} ${new URL(String(a.url)).host}`; } catch { /* no address */ } }
  const p = a.path || a.file || ''; return p ? `file ${String(p).replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()}` : c.name;
}
// calls: this answer's, [{ name, args, content }]. -> how often the user said no to the same thing in it.
export const timesNo = (calls, tc) => (calls || []).filter((c) => NO_RE.test(String(c.content || '')) && about(c) === about(tc)).length;
// The calls of the answer that is being written, from a chat's messages.
export function callsOf(messages) {
  const list = messages || []; const turn = list.slice(list.findLastIndex((m) => m.role === 'user') + 1); const said = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m.content]));
  return turn.flatMap((m) => m.toolCalls || []).map((c) => ({ name: c.name, args: c.args, content: said.get(c.id) || '' }));
}
export function noText({ download = false, times = 0, nobody = false } = {}) {
  if (nobody) return 'Denied by user: nobody is there to be asked in this run, so what needs the user\'s OK is not done. Do not try it another way. Say in one or two sentences what is not done because it needs their OK.';
  if (times >= 2) return `Not run: the user denied this ${times} times in this answer already, so they are not asked again. Stop trying. Tell them in one or two sentences what is not done, and ask what they would like instead.`;
  if (download) return 'Denied by user. Do not ask for this again; tell the user what is missing or try another way that needs no download.';
  return 'Denied by user. It was not done. Stop here: do not try the same thing another way and do not ask for it again. Tell the user in one or two sentences what is not done, and ask what they would like instead.';
}
