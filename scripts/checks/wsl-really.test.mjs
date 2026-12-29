// WSL, tried with a real Linux in it for the first time (2026-12-28). "wsl.exe -- command" hands the line to the shell of that
// Linux first, and it fills in every $ too early: "for f in *; do echo $f; done" printed empty lines, and variables of an
// environment never arrived. A folder with a space in its name could not be opened, the terminal of ~ started in /, and Setup
// Check said that nothing is installed on a PC where Docker Desktop uses WSL.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as wsl from '../../lib/wsl.js';
import { parseRemote, toRemoteUrl } from '../../lib/remote.js';
import { parseDocker, toDockerUrl } from '../../lib/docker.js';
import { normalizeEnvironment } from '../../lib/environments.js';
import { runDoctor } from '../../lib/desktoptools.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const list = (...rows) => ({ code: 0, stdout: ['  NAME              STATE           VERSION', ...rows, ''].join('\r\n'), stderr: '' });

test('a command starts in the Linux as it is written: no shell in between that reads its $ first', () => {
  const run = wsl.startedDirectly({ cmd: 'wsl.exe', args: ['-d', 'Ubuntu', '--cd', 'C:\\x', '--', 'bash', '-lc', 'for f in a b; do echo $f; done'], label: 'WSL' });
  assert.deepEqual(run, { cmd: 'wsl.exe', args: ['-d', 'Ubuntu', '--cd', 'C:\\x', '-e', 'bash', '-lc', 'for f in a b; do echo $f; done'], label: 'WSL' });
  assert.deepEqual(wsl.startedDirectly({ args: ['--', 'git', 'log', '--', 'a'] }).args, ['-e', 'git', 'log', '--', 'a'], 'a "--" of the command itself stays');
  assert.match(read('lib/wsl.js'), /spawn\('wsl\.exe', \['-d', distro, '-e', 'sh', '-lc', full\]/);
  assert.match(read('server.js'), /return startedDirectly\(\{ cmd: 'wsl\.exe'/);
  for (const f of ['server.js', 'lib/wsl.js', 'lib/environments.js', 'lib/routes/running.js']) for (const l of read(f).split('\n')) if (/'wsl\.exe'/.test(l) && /'--',/.test(l)) assert.match(l, /startedDirectly\(/, `${f}: ${l.trim()}`);
});

test('the terminal of a WSL project opens in its folder, also in one below ~', () => {
  const start = (url) => wsl.wslTerminal(wsl.parseWsl(url));
  assert.deepEqual(start('wsl://Ubuntu').args, ['-d', 'Ubuntu', '-e', 'sh', '-c', 'cd; cd "$HOME"; exec "${SHELL:-sh}" -l']);
  assert.match(start('wsl://Ubuntu/~/my app').args.at(-1), /^cd; cd "\$HOME"\/'my app'; exec /);
  assert.match(start("wsl://Ubuntu/srv/it's").pipeArgs.at(-1), /^cd; cd '\/srv\/it'\\''s'; exec sh -s$/);
});

test('a folder with a space in its name works in WSL, over SSH and in a container', () => {
  assert.deepEqual(wsl.parseWsl(wsl.toWslUrl('Ubuntu', '/home/me/my project')), { distro: 'Ubuntu', root: '/home/me/my project' });
  assert.equal(parseRemote('ssh://me@box/srv/my project').root, '/srv/my project');
  assert.equal(parseRemote('ssh://me@box/srv/my%20project').root, '/srv/my project');
  assert.equal(parseRemote(toRemoteUrl('me@box:/srv/my project')).root, '/srv/my project');
  assert.equal(toRemoteUrl('note: a sentence'), '', 'a sentence is no address');
  assert.equal(parseDocker(toDockerUrl({ container: 'c1', workspaceFolder: '/my work' })).root, '/my work');
  for (const [type, more, parse] of [['wsl', { wsl: { distro: 'Ubuntu', remotePath: '~/my project' } }, wsl.parseWsl], ['ssh', { ssh: { host: 'box', remotePath: '~/my project' } }, parseRemote]]) {
    assert.equal(parse(normalizeEnvironment({ type, name: 'x', ...more }).workspace)?.root, '/~/my project', type);
  }
});

test('WSL that only Docker Desktop uses is there, and it is said what is missing', async () => {
  const docker = wsl.readWslList(list('* docker-desktop    Stopped         2'));
  assert.deepEqual([docker.installed, docker.available, docker.distros, docker.owner], [true, false, [], 'Docker Desktop']);
  assert.match(docker.error, /the one Docker Desktop keeps for itself\. .*`wsl --install Ubuntu`/);
  assert.equal(wsl.readWslList(list('  rancher-desktop    Running         2')).owner, 'Rancher Desktop');
  const both = wsl.readWslList(list('* docker-desktop    Stopped         2', '  Ubuntu            Running         2'));
  assert.deepEqual([both.available, both.owner, both.error, both.distros.map((d) => d.name)], [true, '', '', ['Ubuntu']]);
  const none = wsl.readWslList({ code: 4294967295, stdout: "Windows Subsystem for Linux has no installed distributions.\r\nYou can resolve this by installing a distribution with the instructions below:\r\n\r\nUse 'wsl.exe --list --online' to list available distributions\r\nand 'wsl.exe --install <Distro>' to install.\r\n", stderr: '' });
  assert.deepEqual([none.installed, none.error], [true, 'No WSL distributions are installed.'], 'WSL without a Linux is not "not installed"');
  const off = wsl.readWslList({ code: 1, stdout: "The Windows Subsystem for Linux is not installed. You can install by running 'wsl.exe --install'.\r\n", stderr: '' });
  assert.deepEqual([off.installed, off.error], [false, 'WSL isn’t installed on this PC.']);
  if (process.platform !== 'win32') return;
  const row = async (w) => (await runDoctor({ ollamaUrl: 'http://127.0.0.1:1', wsl: w })).checks.find((c) => c.id === 'wsl');
  assert.deepEqual(await row(docker), { id: 'wsl', name: 'WSL', status: 'ok', detail: 'Installed, used by Docker Desktop', fix: docker.error });
  assert.deepEqual([(await row(both)).status, (await row(both)).detail], ['ok', '1 distribution: Ubuntu']);
  assert.deepEqual([(await row(off)).status, (await row(off)).detail], ['info', 'WSL isn’t installed on this PC.']);
});

// The list of WSL systems never showed in the Environments window: a helper in there had the name of the question "is this
// Windows?" (hasWsl), hid it, and broke the window once a WSL environment was saved.
test('a name of another file is not taken by something else in the function that uses both', () => {
  const env = read('public/envpane.js'); assert.match(env, /import \{[^}]*\bhasWsl\b[^}]*\} from '\.\/os\.js'/); assert.doesNotMatch(env, /\b(?:const|let|function)\s+hasWsl\b/);
  for (const call of env.matchAll(/\bhasWsl\(([^)]*)\)/g)) assert.equal(call[1], 'ctx.platform', call[0]);
});
