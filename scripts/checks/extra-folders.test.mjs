// A chat's extra folders (public/extrafolders.js) belong to the folder they were added to: the "+1" beside Environments, and
// what the AI may read, change with the folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { folderChanged, leaveEnvironment, settleFolders } from '../../public/extrafolders.js';

const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', '..', f), 'utf8').replace(/\r\n/g, '\n');
const go = (s, to) => { const from = s.workspace; s.workspace = to; folderChanged(s, from); return s; };

test('they stay behind when the chat goes to another folder or to none, and are there again when it comes back', () => {
  const s = { workspace: 'C:\\app', addedFolders: ['C:\\lib', 'D:\\by-hand'], envFolders: ['C:\\lib'] };
  go(s, 'C:\\none'); assert.deepEqual([s.addedFolders, s.envFolders], [[], []]); s.addedFolders.push('C:\\docs'); go(s, 'C:\\other'); assert.deepEqual(s.addedFolders, []);
  go(s, 'c:/app/'); assert.deepEqual([s.addedFolders, s.envFolders], [['C:\\lib', 'D:\\by-hand'], ['C:\\lib']], 'the same folder, however it is written'); go(s, 'C:\\none'); assert.deepEqual(s.addedFolders, ['C:\\docs']);
  const same = { workspace: '/a', addedFolders: ['/b'] }; go(same, '/a/'); assert.deepEqual(same, { workspace: '/a/', addedFolders: ['/b'] }, 'no other folder: nothing happens');
  const plain = go({ workspace: '/a' }, '/b'); assert.deepEqual(plain, { workspace: '/b', addedFolders: [], envFolders: [] }, 'nothing is kept for nothing');
});
test('leaving the environment in the same folder takes only its folders; an older chat that carried them along is put right', () => {
  const s = { workspace: '/a', addedFolders: ['/lib', '/mine'], envFolders: ['/lib'] }; leaveEnvironment(s); assert.deepEqual([s.addedFolders, s.envFolders], [['/mine'], []]);
  const old = { workspace: '/none', environmentWs: '/a', addedFolders: ['/lib'], envFolders: ['/lib'] }; settleFolders(old); assert.deepEqual(old.addedFolders, []); go(old, '/a'); assert.deepEqual(old.addedFolders, ['/lib']);
  const tree = { workspace: '/tree', worktree: { from: '/a' }, environmentWs: '/a', addedFolders: ['/lib'], envFolders: ['/lib'] }; settleFolders(tree); assert.deepEqual(tree.addedFolders, ['/lib'], 'a Git worktree of its own is still that folder');
});
test('every way you change a chat’s folder does it', () => {
  const app = read('public/app.js'); const menus = read('public/projectmenus.js');
  assert.equal(app.match(/folderChanged\((?:s|state\.current), from\)/g).length, 3, 'the folder window, the system’s picker, a project in the sidebar'); assert.equal(menus.match(/folderChanged\(s, from\)/g).length, 5, 'No Project, the menu, SSH, This PC, dragged to a project'); assert.match(app, /settleFolders\(s\);/);
  assert.match(read('cli.js'), /rec\.session\.workspace = workspace; folderChanged\(rec\.session, oldCwd\);/, '/folder in the terminal');
});
