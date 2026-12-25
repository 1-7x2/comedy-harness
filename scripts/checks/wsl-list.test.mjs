// The Linux systems on this PC (lib/wsl.js). Docker Desktop's own small Linux counted as one: "wsl" was offered as a shell and
// every command in it came back empty, because it has no bash.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWslList, decodeWslOutput } from '../../lib/wsl.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const list = (...rows) => ['  NAME              STATE           VERSION', ...rows, ''].join('\r\n');

test('a real Linux is listed, the one Docker Desktop or Rancher Desktop keeps for itself is not', () => {
  assert.deepEqual(parseWslList(list('* docker-desktop    Stopped         2')), []);
  assert.deepEqual(parseWslList(list('* docker-desktop         Running         2', '  docker-desktop-data    Stopped         2', '  rancher-desktop        Stopped         2')), []);
  assert.deepEqual(parseWslList(list('* docker-desktop    Stopped         2', '  Ubuntu            Running         2')), [{ name: 'Ubuntu', state: 'Running', version: 2, isDefault: false }]);
  assert.deepEqual(parseWslList(list('  Debian            Stopped         1', '* Ubuntu-24.04      Running         2')).map((d) => [d.name, d.version, d.isDefault]), [['Debian', 1, false], ['Ubuntu-24.04', 2, true]]);
  assert.deepEqual(parseWslList(''), []);
  // The way wsl.exe writes it: two bytes a letter.
  assert.deepEqual(parseWslList(decodeWslOutput(Buffer.from(list('* Ubuntu            Running         2'), 'utf16le'))).map((d) => d.name), ['Ubuntu']);
});

test('a command for WSL names the Linux it runs in, so it never lands in the one of Docker', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(server, /cmd: 'wsl\.exe', args: \['-d', wslName, '--cd', cwd, '--', 'bash', '-lc', command\]/);
  assert.match(server, /found\.find\(\(d\) => d\.isDefault\) \|\| found\[0\]/);
});
