// Checks for finding Obsidian vaults when none is connected (lib/obsidian.js: only vaults the Obsidian app has, in
// its own vault list; the emergency search without REA) and for what counts as a plain request to make a note
// (public/notes.js asksForNote). Every folder is a throwaway one in the system temp folder: COMEDY_OBSIDIAN_DATA_BASE
// stands in for %APPDATA%, so the real vault list is never read. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'ch-vaults-'));
const data = path.join(root, '_data');
process.env.COMEDY_OBSIDIAN_DATA_BASE = data;
const ob = await import('../../lib/obsidian.js');
const { asksForNote, vaultLabels } = await import('../../public/notes.js');
const mk = async (p) => { const full = path.join(root, p); await fsp.mkdir(full, { recursive: true }); return full; };
const vaultList = async (app, file, paths) => { await fsp.mkdir(path.join(data, app), { recursive: true }); await fsp.writeFile(path.join(data, app, file), JSON.stringify({ vaults: Object.fromEntries(paths.map((p, i) => [`id${i}`, { path: p, ts: i }])) })); };
test.after(() => fsp.rm(root, { recursive: true, force: true }));

test('only vaults in Obsidian\'s own list count: a folder that just has .obsidian in it (a prototype) does not', async () => {
  const real = await mk('Docs/1_7x2 vault');
  await mk('Docs/1_7x2 vault/.obsidian');
  await mk('Docs/Prototype Vault/.obsidian'); // looks like a vault, but Obsidian doesn't have it
  const other = await mk('D-drive/Work'); // on "another drive", any name: listed, so it counts
  await vaultList('obsidian', 'obsidian.json', [real, other, path.join(root, 'deleted folder')]);
  const found = await ob.findVaults();
  assert.deepEqual(found.map((v) => v.name).sort(), ['1_7x2 vault', 'Work']);
  assert.equal(ob.vaultInfo(real).linked, true);
  assert.equal(ob.vaultInfo(path.join(root, 'Docs/Prototype Vault')).linked, false);
  assert.equal(ob.vaultInfo(path.join(root, 'Docs/Prototype Vault')).isVault, true);
});

test('the work edition\'s vault list counts too', async () => {
  const w = await mk('Company/Team Notes');
  await vaultList('obsidian-work', 'obsidian.json', [w]);
  assert.ok((await ob.findVaults()).some((v) => v.name === 'Team Notes'));
});

test('a vault at the top of a drive has no folder name: it goes by its path', () => {
  assert.equal(ob.vaultName('D:\\'), 'D:');
  assert.equal(ob.vaultName('C:\\x\\My Vault'), 'My Vault');
});

test('the emergency search (here without REA) finds a vault list Obsidian moved to another file, and nothing outside Obsidian\'s settings', async () => {
  await fsp.rm(path.join(data, 'obsidian', 'obsidian.json'));
  await fsp.rm(path.join(data, 'obsidian-work'), { recursive: true, force: true });
  assert.equal((await ob.findVaults()).length, 0);
  const moved = await mk('Elsewhere/Moved List Vault');
  await vaultList('obsidian', 'vault-registry.json', [moved]); // a future file name
  const r = await ob.reaVaultHunt({ fresh: true });
  assert.deepEqual(r.vaults.map((v) => v.name), ['Moved List Vault']);
  assert.ok(!r.vaults.some((v) => v.name === 'Prototype Vault'), 'folders are not searched');
  assert.ok((await ob.findVaults()).some((v) => v.name === 'Moved List Vault'), 'later lists include what the search found');
});

test('plain requests to make a note count when no vault is connected; look-alikes do not', () => {
  for (const t of ['create a note about tomatoes', 'Make a note', 'take notes on this video', 'save this as a note', 'Can you make me a quick note about sourdough?', 'note: buy milk', 'put this in my Obsidian vault'])
    assert.ok(asksForNote(t), t);
  for (const t of ['write a function and note the edge cases', 'I want a good note-taking app', 'Add a note to the README explaining setup', 'note that the API changed', 'what is a note in music?'])
    assert.ok(!asksForNote(t), t);
});

test('vault buttons: two vaults with one name show the folder they are in', () => {
  const l = vaultLabels([{ name: 'Notes', path: 'C:\\Users\\me\\Documents\\Notes' }, { name: 'Notes', path: 'D:\\Work\\Notes' }, { name: 'Diary', path: 'C:\\Diary' }]);
  assert.deepEqual(l.map((x) => x.label), ['Notes (Documents)', 'Notes (Work)', 'Diary']);
});
