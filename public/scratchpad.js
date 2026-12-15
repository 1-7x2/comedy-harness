// The AI's scratchpad and the Comedy Harness folder, the parts the page, the CLI and the server share (no browser or
// Node APIs here; lib/workfolders.js has the file-system side and the why).
// Models write "scratchpad/name.ext"; before a call runs, the page and the CLI turn that into the full path of the
// chat's own scratchpad folder (Documents\Comedy Harness\Scratchpad\<chat id>), an allowed folder for that chat's calls.

// Prompt lines (short: small local models pay for every word).
export const SCRATCH_RULE = 'Scratchpad: put drafts, test renders and temporary scripts in scratchpad/ (a private folder for this chat, e.g. scratchpad/draft.png), never in the user\'s folders. Only the finished file goes to the user.';
export const SCRATCH_RULE_LEAN = '- Drafts, test renders and temporary scripts go in scratchpad/ (private to this chat), not in the user\'s folders; only the finished file goes to the user.';
// With the folder's full path (2026-12-09, like Claude Code's own scratchpad rule): models used to tell the user
// "scratchpad/test.png", which nobody can find, and wrote temporary files into the system's temp folder. The full path
// also lets a script the model writes refer to the folder (only tool arguments are mapped). Risky tests go in a
// throwaway copy of the project (test_copy, lib/testcopy.js).
export const scratchRule = (dir, lean = false) => (!dir ? (lean ? SCRATCH_RULE_LEAN : SCRATCH_RULE) : lean
  ? `${SCRATCH_RULE_LEAN} Its full path is ${dir}: give the full path when you tell the user about a file there. Test anything risky in a throwaway copy (test_copy), not in the user's project.`
  : `${SCRATCH_RULE} Its full path is ${dir}: use it instead of the system's temp folder, and when you tell the user about a file in it, write its full path (they cannot find "scratchpad/…"). To try something that could break or delete things (a migration, a reset, deleting data, a test that writes files), make a throwaway copy of the project with test_copy and try it there.`);
// The folders are lib/workfolders.js's WORK_FOLDERS (and its AGENTS.md says the same to any other AI working there).
export const outputLine = (root) => `Comedy Harness folder (${root}): every finished file that has no project folder goes in one of its folders: Projects\\<name> (an app, game or site, all its files in it), Images, Spritesheets (sprite sheets, tile sets), Sounds, Videos, Documents (Office, PDF, text) or 3D. Pictures you take of the screen or a page are saved in its Screenshots folder by themselves. Drafts go in scratchpad/. Never make other folders there or leave files loose in it.`;

const safeId = (id) => String(id || '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80) || 'default';
const sepOf = (dir) => (String(dir).includes('\\') ? '\\' : '/');
export const scratchDirOf = (root, sessionId) => (root ? `${String(root).replace(/[\\/]+$/, '')}${sepOf(root)}${safeId(sessionId)}` : '');

// "scratchpad/x", "scratchpad\x", "./scratchpad/x" or "scratchpad" itself -> the full path in the chat's scratchpad.
const SCRATCH_PATH = /^(?:\.[\\/])?scratchpad(?:[\\/]+(.*))?$/i;
export function scratchPath(p, dir) {
  const m = SCRATCH_PATH.exec(String(p ?? '').trim());
  if (!m || !dir) return null;
  const rest = (m[1] || '').split(/[\\/]+/).filter((x) => x && x !== '.');
  if (rest.includes('..')) return null; // stays inside the scratchpad
  return [String(dir).replace(/[\\/]+$/, ''), ...rest].join(sepOf(dir));
}
// python scratchpad/test.py -> python "C:\...\scratch\<id>\test.py": a word that starts with scratchpad/ (quoted when
// the full path has spaces; a word already in quotes keeps its quotes).
export function commandScratch(command, dir) {
  return String(command).replace(/(^|[\s=(])(["']?)(?:\.[\\/])?scratchpad((?:[\\/][^\s"'|&;<>()]*)?)(["']?)(?=$|[\s|&;<>)])/gi, (all, pre, q1, rest, q2) => {
    const full = scratchPath(`scratchpad${rest || ''}`, dir);
    if (!full) return all;
    return `${pre}${q1 || q2 ? `${q1}${full}${q2}` : /\s/.test(full) ? `"${full}"` : full}`;
  });
}
const PATH_KEY = /(^|_)(path|paths|directory|dir|file|files|folder|cwd|image|input|output|target|source|dest|destination|compare)$/i;
// The arguments of one tool call with every scratchpad path made full: path-like keys, and scratchpad/... words in a
// command. Returns the same object when nothing changed.
export function mapScratch(args, dir) {
  if (!args || typeof args !== 'object' || !dir) return args;
  const walk = (v, key) => {
    if (Array.isArray(v)) { const out = v.map((x) => walk(x, key)); return out.some((x, i) => x !== v[i]) ? out : v; }
    if (v && typeof v === 'object') { let o = v; for (const [k, x] of Object.entries(v)) { const y = walk(x, k); if (y !== x) { if (o === v) o = { ...v }; o[k] = y; } } return o; }
    if (typeof v !== 'string') return v;
    if (PATH_KEY.test(key || '')) return scratchPath(v, dir) ?? v;
    if (key === 'command' && /scratchpad/i.test(v)) return commandScratch(v, dir);
    return v;
  };
  return walk(args, '');
}
// A full path back to "scratchpad/..." for a tool card (null when it is not in the scratchpad).
export function shortScratch(p, dir) {
  const d = String(dir || '').replace(/[\\/]+$/, '');
  const s = String(p || '');
  if (!d || s.length <= d.length || s.slice(0, d.length).toLowerCase() !== d.toLowerCase() || !/[\\/]/.test(s[d.length])) return null;
  return `scratchpad/${s.slice(d.length + 1).replace(/\\/g, '/')}`;
}
