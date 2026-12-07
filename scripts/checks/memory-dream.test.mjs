// Step 24: Structured memory store, lossless migration, BM25 retrieval, and Auto-Dream consolidation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  topicForMemory,
  projectSlug,
  rankMemoriesBM25,
  selectMemoriesForPrompt,
  formatMemoriesPrompt,
} from '../../public/memory.js';
import {
  createMemoryStore,
  migrateMemoryStore,
  exportMemoryFile,
  importMemoryFile,
  consolidateMemories,
  createMemoryConsolidator,
} from '../../lib/memorystore.js';

async function makeTempDir(prefix = 'ch-mem-') {
  return fsp.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('structured topics and lossless migration from flat settings.memories', async (t) => {
  const dir = await makeTempDir();
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  const store = createMemoryStore(dir);
  assert.equal(store.exists(), false);

  const legacy = [
    { id: 'm1', text: 'Name is Budi', category: 'fact', source: 'you', created: 1000 },
    { id: 'm2', text: 'Always reply concisely without filler', category: 'rule', source: 'you', created: 2000 },
    { id: 'm3', text: 'Windows EBUSY rename error workaround: retry atomic rename with backoff', category: 'note', source: 'agent', created: 3000 },
    { id: 'm4', text: 'Uses Vite and Vitest in this repo', category: 'project', source: 'you', created: 4000, project: 'C:\\Work\\My Cool App' },
    { id: 'm5', text: 'Paused preference kept intact', category: 'preference', source: 'you', created: 5000, muted: true },
  ];

  const mig = await migrateMemoryStore(store, legacy);
  assert.equal(mig.migrated, true);
  assert.equal(mig.count, 5);
  assert.equal(store.exists(), true);

  // Scoped topic files + compact index + MEMORY.md created
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'index.json')), true);
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'MEMORY.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'user.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'preferences.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'debugging-lessons.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'memory', 'project', 'my-cool-app.md')), true);

  const idxMd = await fsp.readFile(path.join(dir, 'memory', 'MEMORY.md'), 'utf8');
  assert.match(idxMd, /user\.md/);
  assert.match(idxMd, /preferences\.md/);
  assert.match(idxMd, /debugging-lessons\.md/);
  assert.match(idxMd, /project\/my-cool-app\.md/);

  // Second migration call is a no-op
  const mig2 = await migrateMemoryStore(store, legacy);
  assert.equal(mig2.migrated, false);

  // Lossless reconstruction via loadAll()
  const reloaded = await store.loadAll();
  assert.equal(reloaded.length, 5);
  const byId = new Map(reloaded.map((m) => [m.id, m]));
  assert.equal(byId.get('m1').text, 'Name is Budi');
  assert.equal(byId.get('m1').topic, 'user');
  assert.equal(byId.get('m2').topic, 'preferences');
  assert.equal(byId.get('m3').topic, 'debugging-lessons');
  assert.equal(byId.get('m4').topic, 'project/my-cool-app');
  assert.equal(byId.get('m4').project, 'C:\\Work\\My Cool App');
  assert.equal(byId.get('m5').muted, true);

  // Compatible v1 export / import round-trip
  const exported = exportMemoryFile(reloaded);
  assert.equal(exported.format, 'comedy-harness-memory');
  assert.equal(exported.version, 1);
  assert.equal(exported.memories.length, 5);

  const imported = importMemoryFile(JSON.stringify(exported), []);
  assert.equal(imported.added, 5);
  assert.equal(imported.memories.length, 5);
  assert.equal(imported.memories.find((x) => x.text === 'Uses Vite and Vitest in this repo').project, 'C:\\Work\\My Cool App');

  // Re-importing the exact same export skips duplicates
  const reimported = importMemoryFile(exported, imported.memories);
  assert.equal(reimported.added, 0);
  assert.equal(reimported.skipped, 5);

  assert.equal(projectSlug('C:\\Users\\dev\\Comedy Harness\\'), 'comedy-harness');
  assert.equal(topicForMemory({ text: 'Fix race condition in watcher', category: 'note' }), 'debugging-lessons');
});

test('BM25 retrieval injects top-K relevant memories + small core with smaller prompt footprint', () => {
  const memories = [
    { id: 'c1', text: 'Name is Alex', category: 'fact', source: 'you', created: 1000 },
    { id: 'c2', text: 'Always keep explanations concise', category: 'rule', source: 'you', created: 1100 },
    { id: 'm1', text: 'Uses PostgreSQL 16 with pgvector for embeddings', category: 'fact', source: 'you', created: 2000 },
    { id: 'm2', text: 'Prefers Rust and Cargo for CLI tools', category: 'preference', source: 'you', created: 2100 },
    { id: 'm3', text: 'Loves pour-over Ethiopian coffee beans', category: 'fact', source: 'you', created: 2200 },
    { id: 'm4', text: 'Plays competitive chess on Lichess', category: 'fact', source: 'you', created: 2300 },
    { id: 'm5', text: 'Uses Blender 4.2 for low-poly 3D modeling', category: 'fact', source: 'you', created: 2400 },
    { id: 'm6', text: 'Kubernetes cluster runs on k3s with Traefik ingress', category: 'fact', source: 'you', created: 2500 },
    { id: 'm7', text: 'Debugging lesson: SQLite WAL checkpoint lock contention under concurrent writers', category: 'note', source: 'agent', created: 2600 },
    { id: 'm8', text: 'Gardening hobby growing heirloom tomatoes indoors', category: 'fact', source: 'you', created: 2700 },
    { id: 'm9', text: 'Builds mechanical keyboards with tactile switches', category: 'fact', source: 'you', created: 2800 },
    { id: 'm10', text: 'Uses ffmpeg with libx265 for lossless screencasts', category: 'fact', source: 'you', created: 2900 },
    { id: 'p1', text: 'SQLite migration scripts live under db/migrations in this repo', category: 'project', source: 'you', created: 3000, project: 'C:\\repo\\alpha' },
    { id: 'p2', text: 'Secret beta repo note must not leak into alpha', category: 'project', source: 'you', created: 3100, project: 'C:\\repo\\beta' },
  ];

  const allPrompt = memories.map((x) => `- ${x.text}`).join('\n');
  const pick = selectMemoriesForPrompt(memories, 'How do I fix SQLite WAL lock contention during db migrations?', {
    workspace: 'C:\\repo\\alpha',
    topK: 3,
    coreLimit: 2,
    maxTotal: 5,
  });

  // Core always included
  assert.ok(pick.core.some((m) => m.id === 'c1'));
  assert.ok(pick.core.some((m) => m.id === 'c2'));
  // Relevant SQLite / migration memories ranked into retrieved
  const ids = pick.selected.map((m) => m.id);
  assert.ok(ids.includes('m7'), 'expected SQLite WAL debugging lesson in top-K');
  assert.ok(ids.includes('p1'), 'expected matching project migration memory in top-K');
  // Unrelated memories and other project excluded
  assert.ok(!ids.includes('p2'), 'other project memory must not leak');
  assert.ok(!ids.includes('m8'), 'unrelated tomato memory should not be selected');
  assert.ok(pick.omitted > 0);

  const compactPrompt = formatMemoriesPrompt(pick.items, { omitted: pick.omitted });
  assert.ok(compactPrompt.length < allPrompt.length, `expected smaller prompt footprint (${compactPrompt.length} < ${allPrompt.length})`);

  // No-project chat must not receive project-scoped memories
  const noProj = rankMemoriesBM25(memories, 'SQLite migrations', { workspace: '' });
  assert.ok(!noProj.selected.some((m) => m.project));
});

test('Auto-Dream deterministic consolidation merges duplicates, resolves contradictions (newer wins), prunes stale', async () => {
  const now = Date.UTC(2026, 11, 6);
  const oldTs = now - 120 * 86400000;
  const recentTs = now - 2 * 86400000;

  const seeded = [
    // Exact & near duplicates
    { id: 'd1', text: 'The user prefers TypeScript over JavaScript', category: 'preference', source: 'auto', created: oldTs },
    { id: 'd2', text: 'Prefers TypeScript over JavaScript.', category: 'preference', source: 'you', created: recentTs },
    // Slot contradiction: Windows 10 vs Windows 11 (newer wins)
    { id: 'c1', text: 'Uses Windows 10', category: 'fact', source: 'you', created: oldTs },
    { id: 'c2', text: 'Uses Windows 11', category: 'fact', source: 'you', created: recentTs },
    // Polarity contradiction: tabs vs never tabs (newer wins)
    { id: 'c3', text: 'Prefers tabs for indentation', category: 'preference', source: 'you', created: oldTs },
    { id: 'c4', text: 'Never use tabs for indentation', category: 'rule', source: 'you', created: recentTs },
    // Explicit switch contradiction
    { id: 'c5', text: 'Uses npm for JS packages', category: 'fact', source: 'you', created: oldTs },
    { id: 'c6', text: 'Switched from npm to pnpm', category: 'fact', source: 'you', created: recentTs },
    // Stale temporary auto-memory (older than 90d)
    { id: 's1', text: 'Currently debugging login redirect timeout today', category: 'note', source: 'auto', created: oldTs },
    // Expired explicit entry
    { id: 's2', text: 'Temporary sprint reminder', category: 'note', source: 'you', created: oldTs, expiresAt: now - 1000 },
    // Muted entry stays untouched
    { id: 'u1', text: 'Uses Windows 10', category: 'fact', source: 'you', created: oldTs, muted: true },
    // Unrelated valid memory stays untouched
    { id: 'k1', text: 'Name is Marisol', category: 'fact', source: 'you', created: oldTs },
  ];

  const beforeFootprint = seeded.filter((m) => !m.muted).map((m) => m.text).join('\n').length;
  const res = await consolidateMemories(seeded, { now, staleDays: 90, useModel: false });

  assert.equal(res.changed, true);
  assert.ok(res.afterCount < res.beforeCount);
  assert.ok(res.merges.length >= 1, 'should merge TypeScript duplicate');
  assert.ok(res.contradictions.length >= 3, 'should resolve OS, polarity, and switch contradictions');
  assert.equal(res.pruned.length, 2, 'should prune stale auto-memory and expired entry');

  const liveTexts = res.memories.filter((m) => !m.muted).map((m) => m.text);
  assert.ok(liveTexts.includes('Uses Windows 11'));
  assert.ok(!liveTexts.includes('Uses Windows 10'));
  assert.ok(liveTexts.includes('Never use tabs for indentation'));
  assert.ok(!liveTexts.includes('Prefers tabs for indentation'));
  assert.ok(liveTexts.includes('Switched from npm to pnpm'));
  assert.ok(!liveTexts.includes('Uses npm for JS packages'));
  assert.ok(liveTexts.includes('Name is Marisol'));
  assert.equal(res.memories.filter((m) => m.muted).length, 1);

  const afterFootprint = liveTexts.join('\n').length;
  assert.ok(afterFootprint < beforeFootprint, 'consolidated prompt footprint must shrink');
});

test('Auto-Dream optional model pass strictly enforces vetMemory gate so small models cannot invent facts', async () => {
  const now = Date.UTC(2026, 11, 6);
  const seeded = [
    { id: 'm1', text: 'Works as a frontend engineer building React dashboards', category: 'fact', source: 'you', created: now - 5000 },
    { id: 'm2', text: 'Builds React dashboards for analytics team', category: 'fact', source: 'auto', created: now - 4000 },
    { id: 'm3', text: 'Name is Sam', category: 'fact', source: 'you', created: now - 3000 },
    { id: 'm4', text: 'Uses VS Code with Vim keybindings for coding', category: 'preference', source: 'you', created: now - 2000 },
    { id: 'm5', text: 'Writes Rust microservices on backend servers', category: 'fact', source: 'auto', created: now - 1000 },
  ];

  // Mock small model proposes:
  // 1) a valid grounded merge of [1, 2],
  // 2) a hallucinated merge of [4, 5] inventing "Neovim" and "Tokyo",
  // 3) an uncorroborated drop of [3] ("Name is Sam").
  const mockModel = async () => JSON.stringify({
    merge: [
      { items: [1, 2], text: 'Frontend engineer building React dashboards for analytics' },
      { items: [4, 5], text: 'Uses Neovim in Tokyo with VS Code' },
    ],
    drop: [
      { item: 3, why: 'random hallucinated drop' },
    ],
  });

  const res = await consolidateMemories(seeded, {
    now,
    useModel: true,
    complete: mockModel,
  });

  assert.equal(res.usedModel, true);
  const texts = res.memories.map((m) => m.text);
  // Valid merge accepted
  assert.ok(texts.includes('Frontend engineer building React dashboards for analytics'));
  // Hallucinated facts rejected by vetMemory
  assert.ok(!texts.some((t) => /Neovim|Tokyo/.test(t)), 'invented facts must never be saved');
  assert.ok(res.rejectedByVet.some((r) => /Neovim|Tokyo/.test(r.text)));
  // Uncorroborated drop of Name is Sam refused
  assert.ok(texts.includes('Name is Sam'));
  assert.ok(res.rejectedByVet.some((r) => r.text === 'Name is Sam'));
});

test('Auto-Dream idle scheduler respects the memoryConsolidation setting (on by default, can be turned off)', async (t) => {
  const dir = await makeTempDir();
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  const store = createMemoryStore(dir);
  let clock = 1_000_000;
  let savedCount = 0;
  const settings = {
    memoryConsolidation: false,
    memories: [
      { id: 'a1', text: 'Uses Windows 10', category: 'fact', source: 'you', created: 1000 },
      { id: 'a2', text: 'Uses Windows 11', category: 'fact', source: 'you', created: 2000 },
    ],
  };

  const dream = createMemoryConsolidator({
    store,
    getSettings: () => settings,
    saveSettings: async () => { savedCount++; },
    idleMs: 10_000,
    minGapMs: 60_000,
    nowFn: () => clock,
  });

  // Turned off -> skipped
  clock += 30_000;
  assert.deepEqual(await dream.tick(), { skipped: 'disabled' });
  assert.equal(settings.memories.length, 2);

  // Enabled, but recent activity -> busy
  settings.memoryConsolidation = true;
  dream.noteActivity();
  clock += 5_000;
  assert.deepEqual(await dream.tick(), { skipped: 'busy' });

  // Enabled + idle -> consolidates & syncs store
  clock += 20_000;
  const r = await dream.tick();
  assert.equal(r.ok, true);
  assert.equal(r.changed, true);
  assert.equal(settings.memories.length, 1);
  assert.equal(settings.memories[0].text, 'Uses Windows 11');
  assert.equal(savedCount, 1);
  assert.equal(store.exists(), true);
});
