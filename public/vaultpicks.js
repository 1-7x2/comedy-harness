// Which notes and folders of an Obsidian vault go along in Export All: the window's tree (public/everythingwindow.js) and
// the server that copies them (lib/everything.js) ask the same question the same way.
// picks: { '': true, 'Private': false, 'Private/recipes.md': true }: what was ticked or unticked, by path in the vault.
// A file or folder is like the nearest one above it that is in there, so a new note in a ticked folder goes along too.
const up = (rel) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')));

export function pickedAt(picks, rel) {
  for (let at = String(rel || ''); ; at = up(at)) { if (picks && Object.hasOwn(picks, at) && typeof picks[at] === 'boolean') return picks[at]; if (!at) return false; }
}
const under = (dir, rel) => rel !== dir && (dir === '' || rel.startsWith(`${dir}/`));
// 'on', 'off', or 'some' when something below is the other way.
export function pickState(picks, rel) {
  const on = pickedAt(picks, rel);
  return Object.keys(picks || {}).some((k) => under(rel, k) && picks[k] !== on) ? 'some' : on ? 'on' : 'off';
}
// Ticking (or unticking) a folder does it for everything in it.
export function setPick(picks, rel, on) {
  const next = Object.fromEntries(Object.entries(picks || {}).filter(([k]) => k !== rel && !under(rel, k)));
  if (rel === '' || pickedAt(next, rel) !== on) next[rel] = on;
  return next;
}
// Only what a window can have sent: at most 5,000 paths, each inside the vault.
export const cleanPicks = (picks) => Object.fromEntries(Object.entries(picks && typeof picks === 'object' ? picks : {}).slice(0, 5000)
  .filter(([k, v]) => typeof v === 'boolean' && k.length < 1000 && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && !k.split(/[\\/]/).includes('..')));
