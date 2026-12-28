// Per-canonical-path async mutation queue: serializes file writes and edits (write_file, edit_file, multi_edit,
// apply_patch, notebook_edit, hunk reverts) so concurrent tool calls on the same file never clobber each other.
// Resolves symlinks (realpath, walking up to the nearest existing ancestor for not-yet-created files) and folds case
// on Windows so aliases of the same file share one queue. Multi-file operations acquire locks in sorted key order to
// avoid deadlocks.
import fs from 'node:fs';
import path from 'node:path';

const realpath = fs.realpathSync.native || fs.realpathSync;
const queues = new Map(); // canonical key -> tail Promise

export function canonicalPath(filePath, { platform = process.platform } = {}) {
  if (!filePath) return '';
  const raw = String(filePath).trim();
  if (!raw) return '';
  if (/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(raw)) return raw;
  const abs = path.resolve(raw);
  let resolved = abs;
  try {
    resolved = realpath(abs);
  } catch {
    // Target does not exist yet (e.g. write_file creating a new file): resolve the nearest existing ancestor.
    const tail = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) break;
      tail.push(path.basename(cur));
      cur = parent;
      try {
        resolved = path.join(realpath(cur), ...tail.reverse());
        break;
      } catch { /* keep walking up */ }
    }
  }
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function acquireOne(key) {
  const prev = queues.get(key) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  const tail = prev.catch(() => {}).then(() => mine);
  queues.set(key, tail);
  return prev.catch(() => {}).then(() => () => {
    release();
    if (queues.get(key) === tail) queues.delete(key);
  });
}

export async function withFileLock(filePath, fn) {
  const key = canonicalPath(filePath);
  if (!key) return fn();
  const release = await acquireOne(key);
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function withFileLocks(filePaths, fn) {
  const keys = [...new Set((filePaths || []).map((p) => canonicalPath(p)).filter(Boolean))].sort();
  if (!keys.length) return fn();
  const releases = [];
  try {
    for (const k of keys) releases.push(await acquireOne(k));
    return await fn();
  } finally {
    for (let i = releases.length - 1; i >= 0; i--) releases[i]();
  }
}

export function lockStats() {
  return { active: queues.size, keys: [...queues.keys()] };
}
