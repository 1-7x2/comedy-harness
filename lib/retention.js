// Unified data retention garbage collector and storage usage reporting (Step 40).
//
// Prunes ONLY expired files (older than retentionDays, default 30) across:
//   1. <workspace>/.comedy/outputs/        spill files from oversized tool outputs
//   2. <data>/checkpoints/<chat>/blobs/    orphaned checkpoint blobs (+ orphaned checkpoint dirs)
//   3. <data>/snapshots/                   old snapshot packs & expired snapshot turn metadata (handles absence)
//   4. <data>/screenshots/<chat>/          stale AI screenshots
//   5. <Documents>/Comedy Harness/Screenshots/  old copies the AI saved for the user (only when server.js passes the
//      folder, which it does only when sharedFoldersMine() is true: a throwaway data folder never touches it)
//   6. <data>/tasks/<chat>/                what commands and background tasks printed (lib/taskstore.js)
//
// Never follows symlinks, never touches DATA/sessions or settings.json, and handles missing dirs cleanly.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_RETENTION_DAYS = 30;
const DAY_MS = 86400000;

// 0 (or "never") keeps old files for good: nothing is removed by age. Empty or nonsense falls back to the default.
export function normalizeRetentionDays(v, fallback = DEFAULT_RETENTION_DAYS) {
  if (v === 0 || v === '0' || String(v).trim().toLowerCase() === 'never') return 0;
  const n = Number(v);
  if (v === null || v === '' || !Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(3650, Math.max(1, Math.round(n)));
}

// Files last changed before this are old. With Never nothing is.
const cutoffFor = (now, days) => (days > 0 ? now - days * DAY_MS : -Infinity);

function isLocalDir(p) {
  if (!p || typeof p !== 'string') return false;
  if (/^(?:ssh|wsl|docker):\/\//i.test(p.trim())) return false;
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

async function safeLstat(p) {
  try {
    return await fsp.lstat(p);
  } catch {
    return null;
  }
}

async function safeReaddir(dir) {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function removeEmptyDirs(dir, stopAt) {
  const normStop = path.resolve(stopAt);
  let cur = path.resolve(dir);
  while (cur !== normStop && cur.startsWith(normStop + path.sep)) {
    const entries = await safeReaddir(cur);
    if (entries.length > 0) break;
    try { await fsp.rmdir(cur); } catch { break; }
    cur = path.dirname(cur);
  }
}

async function measureDir(dir) {
  let bytes = 0;
  let files = 0;
  const st = await safeLstat(dir);
  if (!st || !st.isDirectory() || st.isSymbolicLink()) return { bytes: 0, files: 0 };

  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    const entries = await safeReaddir(cur);
    for (const e of entries) {
      const full = path.join(cur, e.name);
      const est = await safeLstat(full);
      if (!est || est.isSymbolicLink()) continue;
      if (est.isDirectory()) stack.push(full);
      else if (est.isFile()) { bytes += est.size; files++; }
    }
  }
  return { bytes, files };
}

function emptyCat() {
  return { bytes: 0, files: 0, expiredBytes: 0, expiredFiles: 0, removedFiles: 0, freedBytes: 0 };
}

// 1. Expired <workspace>/.comedy/outputs/* spill files
async function scanOutputs(workspaces, { cutoff, clean, errors }) {
  const cat = emptyCat();
  const seen = new Set();
  for (const rawWs of workspaces || []) {
    if (!isLocalDir(rawWs)) continue;
    const ws = path.resolve(rawWs);
    const key = ws.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const outDir = path.join(ws, '.comedy', 'outputs');
    const st = await safeLstat(outDir);
    if (!st || !st.isDirectory() || st.isSymbolicLink()) continue;

    const stack = [outDir];
    while (stack.length) {
      const cur = stack.pop();
      const entries = await safeReaddir(cur);
      for (const e of entries) {
        const full = path.join(cur, e.name);
        const est = await safeLstat(full);
        if (!est || est.isSymbolicLink()) continue;
        if (est.isDirectory()) { stack.push(full); continue; }
        if (!est.isFile()) continue;
        cat.bytes += est.size;
        cat.files++;
        if (est.mtimeMs < cutoff) {
          cat.expiredBytes += est.size;
          cat.expiredFiles++;
          if (clean) {
            try {
              await fsp.rm(full, { force: true });
              cat.removedFiles++;
              cat.freedBytes += est.size;
              await removeEmptyDirs(path.dirname(full), outDir);
            } catch (err) {
              errors.push({ category: 'outputs', path: full, error: err.message });
            }
          }
        }
      }
    }
  }
  return cat;
}

// 2. Orphaned checkpoint blobs under DATA/checkpoints/<chat>/blobs/
async function scanCheckpoints(dataDir, { cutoff, clean, errors }) {
  const cat = emptyCat();
  const cpRoot = path.join(dataDir, 'checkpoints');
  const sessionsDir = path.join(dataDir, 'sessions');
  const rootSt = await safeLstat(cpRoot);
  if (!rootSt || !rootSt.isDirectory() || rootSt.isSymbolicLink()) return cat;

  const liveSessions = new Set( // (a chat in Recently deleted still has its copies: it can come back)
    [...(await safeReaddir(sessionsDir)), ...(await safeReaddir(path.join(dataDir, 'deleted-chats')))]
      .filter((e) => e.isFile() && e.name.endsWith('.json'))
      .map((e) => e.name.slice(0, -5)),
  );
  const hasSessionsDir = (await safeLstat(sessionsDir))?.isDirectory() || false;

  const chatEntries = await safeReaddir(cpRoot);
  for (const ce of chatEntries) {
    const chatPath = path.join(cpRoot, ce.name);
    const cst = await safeLstat(chatPath);
    if (!cst || !cst.isDirectory() || cst.isSymbolicLink()) continue;

    const sessionAlive = !hasSessionsDir || liveSessions.has(ce.name);
    const items = await safeReaddir(chatPath);
    const referencedBlobs = new Set();
    const turnFiles = [];

    for (const it of items) {
      const full = path.join(chatPath, it.name);
      const ist = await safeLstat(full);
      if (!ist || ist.isSymbolicLink()) continue;
      if (ist.isFile() && it.name.endsWith('.json')) {
        cat.bytes += ist.size;
        cat.files++;
        turnFiles.push({ full, size: ist.size, mtimeMs: ist.mtimeMs });
        if (sessionAlive) {
          try {
            const parsed = JSON.parse(await fsp.readFile(full, 'utf8'));
            for (const f of Object.values(parsed?.files || {})) {
              if (f && typeof f.blob === 'string' && f.blob) referencedBlobs.add(f.blob);
            }
          } catch { /* corrupt json references nothing */ }
        }
      }
    }

    // Remove expired turn files for sessions that no longer exist
    if (!sessionAlive) {
      for (const tf of turnFiles) {
        if (tf.mtimeMs < cutoff) {
          cat.expiredBytes += tf.size;
          cat.expiredFiles++;
          if (clean) {
            try {
              await fsp.rm(tf.full, { force: true });
              cat.removedFiles++;
              cat.freedBytes += tf.size;
            } catch (err) {
              errors.push({ category: 'checkpoints', path: tf.full, error: err.message });
            }
          }
        }
      }
    }

    // Inspect blobs/ directory for unreferenced (orphaned) blobs older than retention window
    const blobsDir = path.join(chatPath, 'blobs');
    const bst = await safeLstat(blobsDir);
    if (bst && bst.isDirectory() && !bst.isSymbolicLink()) {
      for (const be of await safeReaddir(blobsDir)) {
        const bfull = path.join(blobsDir, be.name);
        const best = await safeLstat(bfull);
        if (!best || !best.isFile() || best.isSymbolicLink()) continue;
        cat.bytes += best.size;
        cat.files++;
        const isOrphan = !referencedBlobs.has(be.name);
        if (isOrphan && best.mtimeMs < cutoff) {
          cat.expiredBytes += best.size;
          cat.expiredFiles++;
          if (clean) {
            try {
              await fsp.rm(bfull, { force: true });
              cat.removedFiles++;
              cat.freedBytes += best.size;
            } catch (err) {
              errors.push({ category: 'checkpoints', path: bfull, error: err.message });
            }
          }
        }
      }
      if (clean) await removeEmptyDirs(blobsDir, cpRoot);
    }
    if (clean) await removeEmptyDirs(chatPath, cpRoot);
  }
  return cat;
}

// 3. Old snapshot packs & expired snapshot metadata under DATA/snapshots/ (handles absence gracefully)
async function scanSnapshots(dataDir, { cutoff, clean, errors }) {
  const cat = emptyCat();
  const snapRoot = path.join(dataDir, 'snapshots');
  const rootSt = await safeLstat(snapRoot);
  if (!rootSt || !rootSt.isDirectory() || rootSt.isSymbolicLink()) return cat;

  const topEntries = await safeReaddir(snapRoot);
  for (const te of topEntries) {
    const full = path.join(snapRoot, te.name);
    const tst = await safeLstat(full);
    if (!tst || tst.isSymbolicLink()) continue;

    // Case A: top-level pack / archive file directly inside DATA/snapshots/
    if (tst.isFile()) {
      cat.bytes += tst.size;
      cat.files++;
      if (tst.mtimeMs < cutoff) {
        cat.expiredBytes += tst.size;
        cat.expiredFiles++;
        if (clean) {
          try {
            await fsp.rm(full, { force: true });
            cat.removedFiles++;
            cat.freedBytes += tst.size;
          } catch (err) {
            errors.push({ category: 'snapshots', path: full, error: err.message });
          }
        }
      }
      continue;
    }

    if (!tst.isDirectory()) continue;

    // Case B: DATA/snapshots/sessions/<sessionId>/<turn>.json
    if (te.name === 'sessions') {
      const stack = [full];
      while (stack.length) {
        const cur = stack.pop();
        for (const e of await safeReaddir(cur)) {
          const ef = path.join(cur, e.name);
          const est = await safeLstat(ef);
          if (!est || est.isSymbolicLink()) continue;
          if (est.isDirectory()) { stack.push(ef); continue; }
          if (!est.isFile()) continue;
          cat.bytes += est.size;
          cat.files++;
          if (est.mtimeMs < cutoff) {
            cat.expiredBytes += est.size;
            cat.expiredFiles++;
            if (clean) {
              try {
                await fsp.rm(ef, { force: true });
                cat.removedFiles++;
                cat.freedBytes += est.size;
                await removeEmptyDirs(path.dirname(ef), snapRoot);
              } catch (err) {
                errors.push({ category: 'snapshots', path: ef, error: err.message });
              }
            }
          }
        }
      }
      continue;
    }

    // Case C: Shadow Git repo DATA/snapshots/<workspace-hash>/ (or pack subdir)
    const filesInRepo = [];
    let newestMtime = 0;
    const stack = [full];
    while (stack.length) {
      const cur = stack.pop();
      for (const e of await safeReaddir(cur)) {
        const ef = path.join(cur, e.name);
        const est = await safeLstat(ef);
        if (!est || est.isSymbolicLink()) continue;
        if (est.isDirectory()) { stack.push(ef); continue; }
        if (!est.isFile()) continue;
        cat.bytes += est.size;
        cat.files++;
        if (est.mtimeMs > newestMtime) newestMtime = est.mtimeMs;
        filesInRepo.push({ full: ef, size: est.size, mtimeMs: est.mtimeMs, rel: path.relative(full, ef).replace(/\\/g, '/') });
      }
    }

    if (filesInRepo.length > 0 && newestMtime < cutoff) {
      // Entire shadow repo is older than retention window -> prune all files in it
      for (const f of filesInRepo) {
        cat.expiredBytes += f.size;
        cat.expiredFiles++;
      }
      if (clean) {
        try {
          await fsp.rm(full, { recursive: true, force: true });
          cat.removedFiles += filesInRepo.length;
          cat.freedBytes += filesInRepo.reduce((s, f) => s + f.size, 0);
        } catch (err) {
          errors.push({ category: 'snapshots', path: full, error: err.message });
        }
      }
    } else {
      // Active repo: only prune individual expired pack files inside objects/pack/
      for (const f of filesInRepo) {
        const isPack = /(?:^|\/)objects\/pack\/[^/]+\.(?:pack|idx|rev|bitmap)$/i.test(f.rel) || /\.(?:pack|idx)$/i.test(f.rel);
        if (isPack && f.mtimeMs < cutoff) {
          cat.expiredBytes += f.size;
          cat.expiredFiles++;
          if (clean) {
            try {
              await fsp.rm(f.full, { force: true });
              cat.removedFiles++;
              cat.freedBytes += f.size;
            } catch (err) {
              errors.push({ category: 'snapshots', path: f.full, error: err.message });
            }
          }
        }
      }
    }
  }
  return cat;
}

// 4. Stale screenshots under DATA/screenshots/<chat>/
const scanScreenshots = (dataDir, opts) => scanOldFiles(path.join(dataDir, 'screenshots'), 'screenshots', opts);
// 6. What ran in each chat and what it printed, under DATA/tasks/<chat>/. A task that still runs is written again at least
// twice a minute, so it is never old.
const scanTasks = (dataDir, opts) => scanOldFiles(path.join(dataDir, 'tasks'), 'tasks', opts);
async function scanOldFiles(shotRoot, category, { cutoff, clean, errors }) {
  const cat = emptyCat();
  const rootSt = await safeLstat(shotRoot);
  if (!rootSt || !rootSt.isDirectory() || rootSt.isSymbolicLink()) return cat;

  const stack = [shotRoot];
  while (stack.length) {
    const cur = stack.pop();
    for (const e of await safeReaddir(cur)) {
      const full = path.join(cur, e.name);
      const est = await safeLstat(full);
      if (!est || est.isSymbolicLink()) continue;
      if (est.isDirectory()) { stack.push(full); continue; }
      if (!est.isFile()) continue;
      cat.bytes += est.size;
      cat.files++;
      if (est.mtimeMs < cutoff) {
        cat.expiredBytes += est.size;
        cat.expiredFiles++;
        if (clean) {
          try {
            await fsp.rm(full, { force: true });
            cat.removedFiles++;
            cat.freedBytes += est.size;
            await removeEmptyDirs(path.dirname(full), shotRoot);
          } catch (err) {
            errors.push({ category, path: full, error: err.message });
          }
        }
      }
    }
  }
  return cat;
}

// 5. Stale pictures under Documents/Comedy Harness/Screenshots/ (the copies keepScreenshot makes for the user).
// The folder is shared and outside the data folder, so nothing is scanned unless server.js hands a path in (it passes
// one only when sharedFoldersMine() is true). Sub-folders it leaves empty go; the Screenshots folder itself stays.
async function scanSavedScreenshots(folder, { cutoff, clean, errors }) {
  const cat = emptyCat();
  if (!folder || typeof folder !== 'string') return cat;
  const shotRoot = path.resolve(folder);
  const rootSt = await safeLstat(shotRoot);
  if (!rootSt || !rootSt.isDirectory() || rootSt.isSymbolicLink()) return cat;

  const stack = [shotRoot];
  while (stack.length) {
    const cur = stack.pop();
    for (const e of await safeReaddir(cur)) {
      const full = path.join(cur, e.name);
      const est = await safeLstat(full);
      if (!est || est.isSymbolicLink()) continue;
      if (est.isDirectory()) { stack.push(full); continue; }
      if (!est.isFile()) continue;
      cat.bytes += est.size;
      cat.files++;
      if (est.mtimeMs < cutoff) {
        cat.expiredBytes += est.size;
        cat.expiredFiles++;
        if (clean) {
          try {
            await fsp.rm(full, { force: true });
            cat.removedFiles++;
            cat.freedBytes += est.size;
            await removeEmptyDirs(path.dirname(full), shotRoot);
          } catch (err) {
            errors.push({ category: 'savedScreenshots', path: full, error: err.message });
          }
        }
      }
    }
  }
  return cat;
}

export async function inspectStorage({
  dataDir,
  workspaces = [],
  retentionDays = DEFAULT_RETENTION_DAYS,
  now = Date.now(),
  savedScreenshotsDir = '',
} = {}) {
  const days = normalizeRetentionDays(retentionDays);
  const cutoff = cutoffFor(now, days);
  const errors = [];
  const [outputs, checkpoints, snapshots, screenshots, savedScreenshots, tasks, sessions, telemetry] = await Promise.all([
    scanOutputs(workspaces, { cutoff, clean: false, errors }),
    scanCheckpoints(dataDir, { cutoff, clean: false, errors }),
    scanSnapshots(dataDir, { cutoff, clean: false, errors }),
    scanScreenshots(dataDir, { cutoff, clean: false, errors }),
    scanSavedScreenshots(savedScreenshotsDir, { cutoff, clean: false, errors }),
    scanTasks(dataDir, { cutoff, clean: false, errors }),
    Promise.all(['sessions', 'chat-photos'].map((d) => measureDir(path.join(dataDir, d)))).then(([a, b]) => ({ ...a, bytes: a.bytes + b.bytes, files: a.files + b.files })),
    measureDir(path.join(dataDir, 'telemetry')),
  ]);

  const managed = [outputs, checkpoints, snapshots, screenshots, savedScreenshots, tasks];
  const totalBytes = managed.reduce((s, c) => s + c.bytes, 0) + sessions.bytes + telemetry.bytes;
  const totalFiles = managed.reduce((s, c) => s + c.files, 0) + sessions.files + telemetry.files;
  const reclaimableBytes = managed.reduce((s, c) => s + c.expiredBytes, 0);
  const reclaimableFiles = managed.reduce((s, c) => s + c.expiredFiles, 0);

  return {
    retentionDays: days,
    totalBytes,
    totalFiles,
    reclaimableBytes,
    reclaimableFiles,
    categories: {
      outputs: { bytes: outputs.bytes, files: outputs.files, expiredBytes: outputs.expiredBytes, expiredFiles: outputs.expiredFiles },
      checkpoints: { bytes: checkpoints.bytes, files: checkpoints.files, expiredBytes: checkpoints.expiredBytes, expiredFiles: checkpoints.expiredFiles },
      snapshots: { bytes: snapshots.bytes, files: snapshots.files, expiredBytes: snapshots.expiredBytes, expiredFiles: snapshots.expiredFiles },
      screenshots: { bytes: screenshots.bytes, files: screenshots.files, expiredBytes: screenshots.expiredBytes, expiredFiles: screenshots.expiredFiles },
      savedScreenshots: { bytes: savedScreenshots.bytes, files: savedScreenshots.files, expiredBytes: savedScreenshots.expiredBytes, expiredFiles: savedScreenshots.expiredFiles },
      tasks: { bytes: tasks.bytes, files: tasks.files, expiredBytes: tasks.expiredBytes, expiredFiles: tasks.expiredFiles },
      sessions,
      telemetry,
    },
  };
}

export async function runRetentionGC({
  dataDir,
  workspaces = [],
  retentionDays = DEFAULT_RETENTION_DAYS,
  now = Date.now(),
  dryRun = false,
  categories = null,
  savedScreenshotsDir = '',
} = {}) {
  const days = normalizeRetentionDays(retentionDays);
  const cutoff = cutoffFor(now, days);
  const errors = [];
  const allow = Array.isArray(categories) && categories.length
    ? new Set(categories.map((c) => String(c).toLowerCase()))
    : new Set(['outputs', 'checkpoints', 'snapshots', 'screenshots', 'savedscreenshots', 'tasks']);
  const doClean = !dryRun;

  const results = {
    outputs: allow.has('outputs') ? await scanOutputs(workspaces, { cutoff, clean: doClean, errors }) : emptyCat(),
    checkpoints: allow.has('checkpoints') ? await scanCheckpoints(dataDir, { cutoff, clean: doClean, errors }) : emptyCat(),
    snapshots: allow.has('snapshots') ? await scanSnapshots(dataDir, { cutoff, clean: doClean, errors }) : emptyCat(),
    screenshots: allow.has('screenshots') ? await scanScreenshots(dataDir, { cutoff, clean: doClean, errors }) : emptyCat(),
    savedScreenshots: allow.has('savedscreenshots') ? await scanSavedScreenshots(savedScreenshotsDir, { cutoff, clean: doClean, errors }) : emptyCat(),
    tasks: allow.has('tasks') ? await scanTasks(dataDir, { cutoff, clean: doClean, errors }) : emptyCat(),
  };

  const list = Object.values(results);
  const removedFiles = dryRun
    ? list.reduce((s, c) => s + c.expiredFiles, 0)
    : list.reduce((s, c) => s + c.removedFiles, 0);
  const freedBytes = dryRun
    ? list.reduce((s, c) => s + c.expiredBytes, 0)
    : list.reduce((s, c) => s + c.freedBytes, 0);

  return {
    ok: true,
    dryRun: !!dryRun,
    retentionDays: days,
    cutoff,
    removedFiles,
    freedBytes,
    categories: results,
    errors,
  };
}

export function createRetentionManager({
  dataDir,
  getRetentionDays = () => DEFAULT_RETENTION_DAYS,
  getWorkspaces = async () => [],
  getSavedScreenshotsDir = () => '',
  intervalMs = 6 * 60 * 60 * 1000,
  nowFn = () => Date.now(),
} = {}) {
  let timer = null;
  let running = false;
  let lastCleanAt = 0;
  let lastClean = null;

  async function resolveWorkspaces() {
    try {
      const ws = await Promise.resolve(getWorkspaces());
      return Array.isArray(ws) ? ws : [];
    } catch {
      return [];
    }
  }

  // The shared Screenshots folder, or '' (nothing scanned): server.js hands it over only when the folders are its own.
  async function resolveSavedScreenshotsDir() {
    try {
      const dir = await Promise.resolve(getSavedScreenshotsDir());
      return typeof dir === 'string' ? dir : '';
    } catch {
      return '';
    }
  }

  async function usage({ retentionDays, now = nowFn() } = {}) {
    const days = normalizeRetentionDays(retentionDays ?? getRetentionDays());
    const workspaces = await resolveWorkspaces();
    const savedScreenshotsDir = await resolveSavedScreenshotsDir();
    const info = await inspectStorage({ dataDir, workspaces, retentionDays: days, now, savedScreenshotsDir });
    return {
      ...info,
      lastCleanAt,
      lastClean,
    };
  }

  async function clean({ retentionDays, dryRun = false, categories = null, now = nowFn() } = {}) {
    if (running) return { ok: false, skipped: 'already_running' };
    running = true;
    try {
      const days = normalizeRetentionDays(retentionDays ?? getRetentionDays());
      const workspaces = await resolveWorkspaces();
      const savedScreenshotsDir = await resolveSavedScreenshotsDir();
      const res = await runRetentionGC({ dataDir, workspaces, retentionDays: days, now, dryRun, categories, savedScreenshotsDir });
      if (!dryRun) {
        lastCleanAt = now;
        lastClean = {
          at: now,
          retentionDays: days,
          removedFiles: res.removedFiles,
          freedBytes: res.freedBytes,
        };
      }
      const storage = await inspectStorage({ dataDir, workspaces, retentionDays: days, now, savedScreenshotsDir });
      return { ...res, storage };
    } finally {
      running = false;
    }
  }

  function start({ initialDelayMs = 60_000 } = {}) {
    if (timer) return;
    if (initialDelayMs > 0) {
      const t0 = setTimeout(() => { clean().catch(() => {}); }, initialDelayMs);
      t0.unref?.();
    }
    timer = setInterval(() => { clean().catch(() => {}); }, Math.max(1000, intervalMs));
    timer.unref?.();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  return {
    usage,
    clean,
    start,
    stop,
  };
}
