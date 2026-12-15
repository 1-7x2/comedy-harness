// Undo and redo what this chat changed, for the undo_changes tool (app, CLI and server): the same per-turn file
// checkpoints /rewind uses (lib/checkpoints.js), plus what commands changed when workspace snapshots are on
// (server.js foldCommandChanges). Git history is only read: the files are written back, commits made since the turn
// started are named, and nothing is reset, rewritten or pushed.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { listCheckpoints, restore } from './checkpoints.js';
import { markStale } from './guard.js';

const lastUndo = new Map(); // chat -> the rewind checkpoint of its latest undo_changes undo (for action "redo")

const readText = async (file) => { try { return await fsp.readFile(file, 'utf8'); } catch { return ''; } };
const rel = (ws, p) => (ws ? path.relative(ws, p).split(path.sep).join('/') : p);
const listed = (xs) => xs.map((x) => `- ${x}`).join('\n');

function gitLog(ws) {
  return new Promise((resolve) => {
    execFile('git', ['log', '-n', '50', '--format=%h%x09%ct%x09%s'], { cwd: ws, timeout: 10000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve([]);
      resolve(String(stdout || '').split(/\r?\n/).filter(Boolean).map((line) => {
        const [id, at, ...rest] = line.split('\t');
        return { id, at: Number(at) * 1000, subject: rest.join('\t') };
      }).filter((c) => c.id && Number.isFinite(c.at)));
    });
  });
}
// Commits on the current branch made since the turn started (by commit time), newest first. [] when the folder is not
// a Git repository or Git is not there. Only reads: never resets, checks out or pushes.
export async function commitsSince(ws, sinceMs) {
  if (!ws || !Number.isFinite(sinceMs)) return [];
  return (await gitLog(ws)).filter((c) => c.at >= sinceMs - 2000).slice(0, 20);
}

// What this chat changed, turn by turn, for action "list": the ids undo_changes takes as scope, with the files.
export async function undoList({ chat, turn, ws = '', fold, commandsCovered = false } = {}) {
  if (fold) await fold();
  const all = await listCheckpoints(chat);
  const turns = all.filter((c) => c.kind !== 'rewind');
  const rewind = [...all].reverse().find((c) => c.kind === 'rewind' && c.by === 'undo_changes');
  const redo = rewind ? '\nThe last undo can be brought back with action "redo".' : '';
  if (!turns.length) return { text: `Nothing to undo: this chat has not changed any files.${redo}`, turns: [] };
  const now = turn && turns.find((c) => c.turn === turn);
  const lines = turns.map((c) => {
    const files = c.files.slice(0, 20).map((f) => rel(ws, f.path));
    return `- ${c.turn}${c.turn === turn ? ' (the turn running now)' : ''}: ${files.join(', ')}${c.files.length > 20 ? `, and ${c.files.length - 20} more` : ''}`;
  });
  return {
    text: `Turns of this chat that changed files (oldest first):\n${lines.join('\n')}\n\nWithout scope, undo_changes undoes the newest turn${now ? ' (the one running now, because it already changed files)' : ''}. scope "all" undoes every turn; a turn id from this list undoes that turn and the turns after it. file puts back only one file. A file someone changed since the AI wrote it is left alone unless force is true.${commandsCovered ? '\nChanges made by commands are included when workspace snapshots are on.' : ''}${redo}`,
    turns,
  };
}

// What each restored or deleted file looks like for the Files tab, in the same shape the file tools return.
async function fileChangesOf(r, ws, before, makeChange) {
  const done = new Set(r.restored || []);
  const out = [];
  for (const x of r.items) {
    if (x.action === 'skip-big' || !done.has(x.path)) continue;
    const status = x.action === 'delete' ? 'deleted' : x.existsNow ? 'modified' : 'added';
    const b = before.get(x.path) || '';
    const a = status === 'deleted' ? '' : await readText(x.path);
    out.push(makeChange ? makeChange(x.path, status, b, a) : {
      path: x.path, relPath: rel(ws, x.path), status, additions: 0, deletions: 0, preview: '', diff: false, timestamp: Date.now(),
    });
  }
  return out;
}

function resultText({ r, ws, scope, chosen, file, commits = [], redo = false, current = '' }) {
  const done = new Set(r.restored || []);
  const put = []; const del = []; const skipped = []; const failed = [];
  for (const x of r.items) {
    if (x.action === 'skip-big') { skipped.push(rel(ws, x.path)); continue; }
    if (!done.has(x.path)) { failed.push(rel(ws, x.path)); continue; }
    if (x.action === 'delete') del.push(rel(ws, x.path)); else put.push(rel(ws, x.path));
  }
  const lines = [redo ? 'Brought back the changes the last undo removed.'
    : file ? (scope === 'all' ? `Undid every change to ${rel(ws, file)}.` : `Undid ${chosen.turn} for ${rel(ws, file)}.`)
      : scope === 'all' ? 'Undid every turn of this chat that changed files.'
        : `Undid ${chosen.turn}${scope === 'last' ? (chosen.turn === current ? ' (the turn running now)' : ' (the newest turn that changed files)') : ' and the turns after it'}.`];
  if (put.length) lines.push(`${redo ? 'Brought back' : 'Put back'}: ${put.join(', ')}`);
  if (del.length) lines.push(redo
    ? `Deleted again (the AI had deleted ${del.length === 1 ? 'it' : 'them'}): ${del.join(', ')}`
    : `Deleted (the AI had created ${del.length === 1 ? 'it' : 'them'}): ${del.join(', ')}`);
  if (skipped.length) lines.push(`Skipped (too big to have a copy): ${skipped.join(', ')}`);
  if (failed.length) lines.push(`Could not put back: ${failed.join(', ')}`);
  if (commits.length) lines.push(`Commits on this branch since then: ${commits.map((c) => `${c.id} ${c.subject}`).join('; ')}. The files are back, but those commits still hold the old changes: make a new commit with the restored files, or use git revert <id> if the commit should be undone in history.`);
  lines.push(redo ? 'The files are as the AI left them.' : 'The files are as they were before. Action "redo" brings the changes back.');
  return lines.join('\n');
}

// Put back what this chat changed: the newest turn (the one running now if it changed files), every turn, or one turn
// id from action "list"; one file only with file. A file someone else changed since is left alone unless force.
export async function undoChanges({ chat, turn, ws = '', scope = 'last', file, force = false, fold, removeSnapshots, makeChange, turnStart } = {}) {
  if (!chat) return { text: 'This chat does not keep file changes, so there is nothing to undo.', meta: null, done: false };
  if (fold) await fold();
  const all = await listCheckpoints(chat);
  const turns = all.filter((c) => c.kind !== 'rewind');
  let chosen = null;
  if (scope === 'all') chosen = turns[0] || null;
  else if (scope === 'last') chosen = (turn && turns.find((c) => c.turn === turn)) || turns[turns.length - 1] || null;
  else chosen = turns.find((c) => c.turn === String(scope)) || null;
  if (!chosen) {
    return {
      text: scope === 'last' || scope === 'all'
        ? 'Nothing to undo: this chat has no file changes (or they were already undone).'
        : `No turn "${scope}" in this chat's file changes. Action "list" shows the turn ids.`,
      meta: null, done: false,
    };
  }
  let abs = '';
  if (file) {
    if (!ws && !path.isAbsolute(String(file))) return { text: 'This chat has no working folder, so a relative file points nowhere: give its full path, or leave file out.', meta: null, done: false };
    abs = path.resolve(ws || '.', String(file));
  }
  const from = scope === 'all' ? undefined : chosen.turn;
  const dry = await restore(chat, { turn: from, file: abs || undefined, dryRun: true });
  if (!dry.items.length) return { text: abs ? `Nothing to undo for ${rel(ws, abs)}: this chat did not change it${scope === 'last' || scope === 'all' ? '' : ` in ${chosen.turn}`}.` : 'Nothing to undo: those changes are already back.', meta: null, done: false };
  if (dry.items.every((x) => x.action === 'skip-big')) {
    return { text: `Nothing was undone: ${dry.items.map((x) => rel(ws, x.path)).join(', ')} ${dry.items.length === 1 ? 'is' : 'are'} too big to have a copy, so putting ${dry.items.length === 1 ? 'it' : 'them'} back would mean guessing what was there.`, meta: null, done: false };
  }
  const before = new Map();
  for (const x of dry.items) before.set(x.path, await readText(x.path));
  const conflicts = dry.items.filter((x) => x.changedSince && x.action !== 'skip-big');
  if (conflicts.length && !force) {
    return {
      text: `Nothing was undone: these files changed since the AI last wrote them, so they were left alone:\n${listed(conflicts.map((x) => rel(ws, x.path)))}\nAsk the user before overwriting their changes; then call undo_changes again with force: true (and the same scope${abs ? ' and file' : ''}).`,
      meta: null, done: false, conflicts: conflicts.map((x) => x.path),
    };
  }
  const since = (await turnStart?.(chosen.turn)) || chosen.at;
  const r = await restore(chat, { turn: from, file: abs || undefined, force: !!force, by: 'undo_changes' });
  if (!r.done) {
    const why = r.conflicts?.length ? `these files changed since the AI last wrote them: ${r.conflicts.map((x) => rel(ws, x.path)).join(', ')}. Ask the user, then call again with force: true.` : 'the files could not be put back.';
    return { text: `Nothing was undone: ${why}`, meta: null, done: false };
  }
  const changes = await fileChangesOf(r, ws, before, makeChange);
  for (const x of changes) markStale(x.path, { force: true });
  // The undone turns' snapshots go with their checkpoints, so what their commands did is not added back.
  if (!abs && removeSnapshots) {
    const at = turns.indexOf(chosen);
    const ids = at >= 0 ? turns.slice(at).map((c) => c.turn) : [];
    try { await removeSnapshots(ids); } catch { /* the files are back; the snapshots can stay */ }
  }
  if (r.undoId) lastUndo.set(chat, r.undoId);
  const commits = await commitsSince(ws, since);
  return { text: resultText({ r, ws, scope, chosen, file: abs, commits, current: turn }), meta: changes.length ? { fileChanges: changes } : null, done: true, undoId: r.undoId, files: r.restored || [] };
}

// Bring back what the last undo_changes undo removed, from the rewind checkpoint that undo kept (lib/checkpoints.js).
export async function redoChanges({ chat, ws = '', force = false, fold, makeChange } = {}) {
  if (!chat) return { text: 'Nothing to redo: this chat does not keep file changes.', meta: null, done: false };
  if (fold) await fold();
  const all = await listCheckpoints(chat);
  let id = lastUndo.get(chat) || '';
  if (!id || !all.some((c) => c.turn === id && c.kind === 'rewind')) id = [...all].reverse().find((c) => c.kind === 'rewind' && c.by === 'undo_changes')?.turn || '';
  const rec = all.find((c) => c.turn === id && c.kind === 'rewind');
  if (!rec) return { text: 'Nothing to redo: there is no undo to bring back (it was already brought back, or this chat has not undone anything).', meta: null, done: false };
  const dry = await restore(chat, { turn: rec.turn, dryRun: true });
  if (!dry.items.length) return { text: 'Nothing to redo: the undo left no files to bring back.', meta: null, done: false };
  if (dry.items.every((x) => x.action === 'skip-big')) {
    return { text: `Nothing was brought back: ${dry.items.map((x) => rel(ws, x.path)).join(', ')} ${dry.items.length === 1 ? 'is' : 'are'} too big to have a copy.`, meta: null, done: false };
  }
  const before = new Map();
  for (const x of dry.items) before.set(x.path, await readText(x.path));
  const conflicts = dry.items.filter((x) => x.changedSince && x.action !== 'skip-big');
  if (conflicts.length && !force) {
    return {
      text: `Nothing was brought back: these files changed since the undo, so they were left alone:\n${listed(conflicts.map((x) => rel(ws, x.path)))}\nAsk the user before overwriting their changes; then call redo again with force: true.`,
      meta: null, done: false, conflicts: conflicts.map((x) => x.path),
    };
  }
  // Not by "undo_changes": the record the redo keeps is the undone state, so a later redo must not take it for an undo.
  const r = await restore(chat, { turn: rec.turn, force: !!force });
  if (!r.done) return { text: 'Nothing was brought back: the files could not be restored.', meta: null, done: false };
  const changes = await fileChangesOf(r, ws, before, makeChange);
  for (const x of changes) markStale(x.path, { force: true });
  lastUndo.delete(chat);
  return { text: resultText({ r, ws, scope: 'redo', chosen: rec, redo: true }), meta: changes.length ? { fileChanges: changes } : null, done: true, files: r.restored || [] };
}
