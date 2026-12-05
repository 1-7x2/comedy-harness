// Checks for pinned environments and their extra folders (2026-12-05): pins stay through edits, only local and
// worktree environments keep more folders (absolute, once each, never the main folder), and the AI's
// manage_environment tool lists pinned ones first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEnvironment } from '../../lib/environments.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';

test('more folders: absolute paths only, once each, not the main folder, local and worktree only', () => {
  const e = normalizeEnvironment({ name: 'App', type: 'local', workspace: 'C:\\proj\\app', folders: ['C:\\proj\\lib', 'C:\\proj\\lib', 'relative\\x', '\\\\server\\share', 'C:\\proj\\app', 'D:/docs', ''] });
  assert.deepEqual(e.folders, ['C:\\proj\\lib', '\\\\server\\share', 'D:/docs']);
  const wt = normalizeEnvironment({ name: 'Repo', type: 'worktree', workspace: '/home/me/repo', folders: ['/home/me/shared'] });
  assert.deepEqual(wt.folders, ['/home/me/shared']);
  const ssh = normalizeEnvironment({ name: 'Box', type: 'ssh', ssh: { host: 'box' }, folders: ['C:\\proj\\lib'] });
  assert.deepEqual(ssh.folders, [], 'a remote environment has one folder');
  const many = normalizeEnvironment({ name: 'M', type: 'local', workspace: 'C:\\a', folders: Array.from({ length: 30 }, (_, i) => `C:\\f${i}`) });
  assert.equal(many.folders.length, 20);
});

test('pins: kept through other edits, changed only when asked', () => {
  const e = normalizeEnvironment({ name: 'App', type: 'local', workspace: 'C:\\app', folders: ['C:\\lib'], pinned: true });
  assert.equal(e.pinned, true);
  const renamed = normalizeEnvironment({ name: 'App 2' }, e);
  assert.equal(renamed.pinned, true, 'an edit without "pinned" keeps the pin');
  assert.deepEqual(renamed.folders, ['C:\\lib'], 'and the folders');
  assert.equal(normalizeEnvironment({ pinned: false }, renamed).pinned, false);
  assert.equal(normalizeEnvironment({ name: 'New', type: 'local', workspace: 'C:\\n' }).pinned, false);
});

test('the AI can set folders and pins with manage_environment', () => {
  const def = EXTRA_TOOL_DEFS.find((t) => t.name === 'manage_environment');
  assert.equal(def.parameters.properties.folders.type, 'array');
  assert.equal(def.parameters.properties.pinned.type, 'boolean');
});
