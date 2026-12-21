// Item 80: the shared Documents/Comedy Harness/Screenshots folder (keepShot) is its own clean-up category
// (savedScreenshots). server.js hands the folder in only when sharedFoldersMine() is true; with no folder given nothing
// is scanned and nothing is removed. Stands in for the folder with a temp folder; never touches the real Documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectStorage, runRetentionGC, createRetentionManager } from '../../lib/retention.js';

async function makeTempDir(prefix) {
  return fsp.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function touchWithMtime(filePath, content, mtimeMs) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, content);
  const t = new Date(mtimeMs);
  await fsp.utimes(filePath, t, t);
}

test('saved screenshots: sizes counted, old files removed on clean, new files kept, sub-folders tidied, the folder stays', async (t) => {
  const dir = await makeTempDir('ch-savshots-data-');
  const shots = await makeTempDir('ch-savshots-shots-');
  t.after(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
    await fsp.rm(shots, { recursive: true, force: true });
  });

  const now = Date.UTC(2026, 11, 6);
  const oldMs = now - 45 * 86400000; // 45 days old (> 30)
  const newMs = now - 5 * 86400000;  // 5 days old (< 30)

  const oldTop = path.join(shots, 'Screenshot 2026-01-01.png');
  const newTop = path.join(shots, 'Screenshot 2026-12-01.png');
  const oldNested = path.join(shots, 'Old Site', 'Screenshot 2026-01-02.png');
  const newNested = path.join(shots, 'Old Site', 'Screenshot 2026-12-02.png');
  const oldOnly = path.join(shots, 'Gone Site', 'Screenshot 2026-01-03.png');
  await touchWithMtime(oldTop, Buffer.alloc(1000, 1), oldMs);
  await touchWithMtime(newTop, Buffer.alloc(250, 2), newMs);
  await touchWithMtime(oldNested, Buffer.alloc(400, 3), oldMs);
  await touchWithMtime(newNested, Buffer.alloc(50, 4), newMs);
  await touchWithMtime(oldOnly, Buffer.alloc(30, 5), oldMs);

  // Nothing in the data folder: the category comes from the folder handed in.
  const usage = await inspectStorage({ dataDir: dir, workspaces: [], retentionDays: 30, now, savedScreenshotsDir: shots });
  assert.deepEqual(usage.categories.savedScreenshots, { bytes: 1730, files: 5, expiredBytes: 1430, expiredFiles: 3 });
  assert.equal(usage.totalBytes, 1730, 'the category counts in the total');
  assert.equal(usage.reclaimableFiles, 3);

  // Never (0 days): nothing is old.
  const never = await inspectStorage({ dataDir: dir, retentionDays: 0, now, savedScreenshotsDir: shots });
  assert.equal(never.categories.savedScreenshots.expiredFiles, 0);
  assert.equal(never.categories.savedScreenshots.files, 5);

  // Dry run: reports, removes nothing.
  const dry = await runRetentionGC({ dataDir: dir, retentionDays: 30, now, dryRun: true, savedScreenshotsDir: shots });
  assert.equal(dry.categories.savedScreenshots.expiredFiles, 3);
  assert.equal(dry.removedFiles, 3);
  assert.equal(fs.existsSync(oldTop), true);

  // Real clean via the manager, as server.js builds it.
  const mgr = createRetentionManager({
    dataDir: dir,
    getRetentionDays: () => 30,
    getWorkspaces: () => [],
    getSavedScreenshotsDir: () => shots,
    nowFn: () => now,
  });
  const cleaned = await mgr.clean();
  assert.equal(cleaned.ok, true);
  assert.equal(cleaned.removedFiles, 3);
  assert.equal(cleaned.errors.length, 0);
  assert.equal(cleaned.categories.savedScreenshots.removedFiles, 3);
  assert.equal(fs.existsSync(oldTop), false);
  assert.equal(fs.existsSync(oldNested), false);
  assert.equal(fs.existsSync(oldOnly), false);
  assert.equal(fs.existsSync(newTop), true, 'new files stay');
  assert.equal(fs.existsSync(newNested), true, 'new files in sub-folders stay');
  assert.equal(fs.existsSync(shots), true, 'the Screenshots folder itself stays');
  assert.equal(fs.existsSync(path.join(shots, 'Gone Site')), false, 'an emptied sub-folder goes');
  assert.equal(fs.existsSync(path.join(shots, 'Old Site')), true, 'a sub-folder with a fresh file stays');

  // Categories can be picked: asking only for savedScreenshots leaves the rest alone.
  const only = await runRetentionGC({ dataDir: dir, retentionDays: 30, now, categories: ['savedScreenshots'], savedScreenshotsDir: shots });
  assert.equal(only.removedFiles, 0);
  assert.equal(only.categories.savedScreenshots.files, 2);

  // Usage afterwards: only the two fresh files remain.
  const after = await mgr.usage();
  assert.deepEqual(after.categories.savedScreenshots, { bytes: 300, files: 2, expiredBytes: 0, expiredFiles: 0 });
  assert.equal(after.reclaimableFiles, 0);
});

test('saved screenshots: symlinks are never followed, counted or removed', async (t) => {
  const dir = await makeTempDir('ch-savshots-data-');
  const shots = await makeTempDir('ch-savshots-shots-');
  const outside = await makeTempDir('ch-savshots-outside-');
  t.after(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
    await fsp.rm(shots, { recursive: true, force: true });
    await fsp.rm(outside, { recursive: true, force: true });
  });

  const now = Date.UTC(2026, 11, 6);
  const oldMs = now - 45 * 86400000;
  const oldOutside = path.join(outside, 'keep me.png');
  await touchWithMtime(oldOutside, Buffer.alloc(5000, 7), oldMs);
  const oldTop = path.join(shots, 'Screenshot old.png');
  await touchWithMtime(oldTop, Buffer.alloc(10, 1), oldMs);

  // A linked folder and a linked file (a junction on Windows for the folder: no admin needed).
  let linkedDir = false;
  try {
    fs.symlinkSync(outside, path.join(shots, 'Linked'), process.platform === 'win32' ? 'junction' : 'dir');
    linkedDir = true;
  } catch { /* cannot make a link here */ }
  if (linkedDir) {
    const usage = await inspectStorage({ dataDir: dir, retentionDays: 30, now, savedScreenshotsDir: shots });
    assert.equal(usage.categories.savedScreenshots.files, 1, 'only the real file in the folder counts');
    assert.equal(usage.categories.savedScreenshots.bytes, 10);
    const cleaned = await runRetentionGC({ dataDir: dir, retentionDays: 30, now, savedScreenshotsDir: shots });
    assert.equal(cleaned.removedFiles, 1);
    assert.equal(fs.existsSync(oldTop), false);
    assert.equal(fs.existsSync(oldOutside), true, 'the file behind the link is untouched');
    assert.equal(fs.lstatSync(path.join(shots, 'Linked')).isSymbolicLink(), true, 'the link itself is left as it is');
  } else {
    // Still prove the old real file is the only thing removed.
    const cleaned = await runRetentionGC({ dataDir: dir, retentionDays: 30, now, savedScreenshotsDir: shots });
    assert.equal(cleaned.removedFiles, 1);
    assert.equal(fs.existsSync(oldOutside), true);
  }
});

test('saved screenshots: nothing is scanned or removed when no folder is passed (sharedFoldersMine false)', async (t) => {
  const dir = await makeTempDir('ch-savshots-data-');
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  const now = Date.UTC(2026, 11, 6);
  const oldMs = now - 45 * 86400000;
  // A real old screenshot sitting in the data folder's own screenshots category is not the saved category.
  await touchWithMtime(path.join(dir, 'screenshots', 'c1', 'old.png'), Buffer.alloc(20, 1), oldMs);

  const usage = await inspectStorage({ dataDir: dir, retentionDays: 30, now });
  assert.deepEqual(usage.categories.savedScreenshots, { bytes: 0, files: 0, expiredBytes: 0, expiredFiles: 0 });
  assert.equal(usage.categories.screenshots.files, 1);

  const direct = await runRetentionGC({ dataDir: dir, retentionDays: 30, now });
  assert.equal(direct.categories.savedScreenshots.removedFiles, 0);

  // A manager whose getter gives nothing back (server.js when sharedFoldersMine() is false): zero, and nothing removed.
  const mgr = createRetentionManager({
    dataDir: dir,
    getRetentionDays: () => 30,
    getWorkspaces: () => [],
    getSavedScreenshotsDir: () => '',
    nowFn: () => now,
  });
  const u = await mgr.usage();
  assert.deepEqual(u.categories.savedScreenshots, { bytes: 0, files: 0, expiredBytes: 0, expiredFiles: 0 });
  const cleaned = await mgr.clean();
  assert.equal(cleaned.categories.savedScreenshots.removedFiles, 0);
  assert.equal(cleaned.categories.savedScreenshots.files, 0);
  assert.equal(cleaned.categories.savedScreenshots.expiredFiles, 0);

  // A folder that does not exist is handled cleanly.
  const missing = await inspectStorage({ dataDir: dir, retentionDays: 30, now, savedScreenshotsDir: path.join(dir, 'nope') });
  assert.equal(missing.categories.savedScreenshots.files, 0);
});

test('server.js passes the shared Screenshots folder only when sharedFoldersMine() is true', () => {
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'server.js'), 'utf8');
  const i = src.indexOf('const retention = createRetentionManager({');
  assert.ok(i >= 0, 'the retention manager is built in server.js');
  const block = src.slice(i, src.indexOf('\n});', i));
  assert.match(block, /getSavedScreenshotsDir:\s*\(\)\s*=>\s*\(sharedFoldersMine\(\)\s*\?\s*path\.join\(outputRoot\(\),\s*SHOTS_FOLDER\)\s*:\s*''\)/);
});
