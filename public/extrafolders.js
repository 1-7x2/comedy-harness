// A chat's extra folders: what /add-dir added, its environment's other folders and what the AI was allowed to add. The AI
// reads in them without asking, and "+1" beside Environments counts them.
// They belong to the folder the chat worked in when they were added. The chat goes to another folder, or to none: they stay
// behind, for the badge and for the AI. It comes back: they are there again. Kept in the chat as extraOf, by folder.
// No DOM, no Node APIs.
const key = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();

// Called after s.workspace changed. from: the folder before.
export function folderChanged(s, from) {
  const was = key(from); const is = key(s.workspace); if (was === is) return;
  const kept = { ...(s.extraOf || {}) };
  if (s.addedFolders?.length) kept[was] = { added: s.addedFolders, env: s.envFolders || [] }; else delete kept[was];
  const back = Object.hasOwn(kept, is) ? kept[is] : null; delete kept[is];
  s.addedFolders = back?.added || []; s.envFolders = back?.env || [];
  if (Object.keys(kept).length) s.extraOf = kept; else delete s.extraOf;
}
// The chat leaves its environment and stays in the folder: only the environment's folders go.
export function leaveEnvironment(s) {
  const env = new Set((s.envFolders || []).map(key)); if (!env.size) return;
  s.addedFolders = (s.addedFolders || []).filter((f) => !env.has(key(f))); s.envFolders = [];
}
// A chat from before 2026-12-25 that had left its environment's folder and still carried the environment's others along.
// (In a Git worktree of its own it has not left: enter_worktree.)
export function settleFolders(s) {
  if (s.envFolders?.length && s.environmentWs && !s.worktree && key(s.environmentWs) !== key(s.workspace)) folderChanged(s, s.environmentWs);
}
