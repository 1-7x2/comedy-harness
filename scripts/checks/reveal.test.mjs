// Checks for opening files and folders in the computer's file manager (lib/reveal.js). The Windows check is the
// one that users saw fail: Explorer fell back to Documents because "/select,C:\..." arrived as a single argument.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { localPath, revealArgs, openArgs } from '../../lib/reveal.js';

test('reveal: a Windows path is normalized, and /select, is its own argument', { skip: process.platform !== 'win32' }, () => {
  const r = revealArgs('C:/Users/Ada/My Folder/test file.zip', { select: true, isDir: false });
  assert.equal(r.cmd, 'explorer.exe');
  assert.deepEqual(r.args, ['/select,', 'C:\\Users\\Ada\\My Folder\\test file.zip']);
  assert.equal(r.path, 'C:\\Users\\Ada\\My Folder\\test file.zip');
  // A folder opens; select does not apply.
  assert.deepEqual(revealArgs('C:/Users/Ada/My Folder', { select: true, isDir: true }).args, ['C:\\Users\\Ada\\My Folder']);
  // Doubled separators and the \\?\ prefix Explorer does not take are normalized away.
  assert.equal(localPath('C:\\Users\\\\Ada\\..\\Ada\\x.zip'), 'C:\\Users\\Ada\\x.zip');
  assert.equal(localPath('\\\\?\\C:\\Users\\Ada\\x.zip'), 'C:\\Users\\Ada\\x.zip');
  // A file address is a path too.
  assert.equal(localPath('file:///C:/Users/Ada/x.zip'), 'C:\\Users\\Ada\\x.zip');
  // The long-path form of a network share loses its prefix too.
  assert.equal(localPath('\\\\?\\UNC\\box\\share\\x.zip'), '\\\\box\\share\\x.zip');
  // A network share is allowed.
  assert.equal(revealArgs('\\\\box\\share\\x.zip').args[1], '\\\\box\\share\\x.zip');
  // Nothing that is not a full local path.
  assert.throws(() => localPath('notes\\x.zip'), /full path/);
  assert.throws(() => localPath('https://example.com/x.zip'), /full path/);
  assert.throws(() => localPath(''), /path is required/);
  // Opening with the default program is the file itself, not a /select.
  assert.deepEqual(openArgs('C:/Users/Ada/x.zip').args, ['C:\\Users\\Ada\\x.zip']);
});

test('reveal: macOS and Linux show the folder, or the file itself', { skip: process.platform === 'win32' }, () => {
  const darwin = process.platform === 'darwin';
  const r = revealArgs('/Users/Ada/My Folder/test file.zip', { select: true, isDir: false });
  assert.equal(r.cmd, darwin ? 'open' : 'xdg-open');
  assert.deepEqual(r.args, darwin ? ['-R', '/Users/Ada/My Folder/test file.zip'] : ['/Users/Ada/My Folder']);
  assert.deepEqual(revealArgs('/Users/Ada/My Folder', { select: true, isDir: true }).args, ['/Users/Ada/My Folder']);
  assert.equal(localPath('/Users/Ada/../Ada/x.zip'), '/Users/Ada/x.zip');
  assert.throws(() => localPath(path.join('Users', 'x.zip')), /full path/);
});
