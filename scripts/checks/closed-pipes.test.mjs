// A program that ends before it has read what it is given: a hook that never looks at its input, ssh to a computer that
// doesn't answer, a container that has stopped. Its pipe then reports an error, and where nobody listens for it Node ends the
// browser and the terminal version, and Electron puts an error box over the desktop app. It takes more than fits into the pipe
// (about 64 KB): a big file that is written, a long text that is pasted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runHooks } from '../../lib/hooks.js';
import { sshRun } from '../../lib/remote.js';
import { runDockerCli } from '../../lib/docker.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const BIG = 'x'.repeat(3_000_000);
const folder = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-pipes-')); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); return d; };
// An error of a pipe comes a moment after the program has ended, and Node's test runner counts it as this test's failure.
const settled = () => new Promise((r) => setTimeout(r, 300));

test('a hook that doesn’t read its event', { timeout: 60000 }, async (t) => {
  const home = folder(t); fs.mkdirSync(path.join(home, '.comedy'));
  fs.writeFileSync(path.join(home, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { PostToolUse: [{ command: 'exit 0' }], PreToolUse: [{ command: 'exit 2' }] } }));
  const shellFor = (c) => (process.platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', c]] : ['/bin/sh', ['-c', c]]);
  const event = { tool_name: 'write_file', tool_input: { path: 'big.txt', content: BIG } };
  const after = await runHooks('PostToolUse', event, home, { home, shellFor }); assert.equal(after.ran, 1); assert.deepEqual(after.errors, []);
  assert.equal((await runHooks('PreToolUse', event, home, { home, shellFor })).decision, 'block', 'its answer still counts');
  await settled();
});

test('ssh and docker that stop at once while a big file is written: the answer is their error', { timeout: 60000 }, async (t) => {
  const dir = folder(t); const ssh = path.join(dir, 'ssh.mjs'), docker = path.join(dir, 'docker.mjs');
  fs.writeFileSync(ssh, `console.error('ssh: connect to host box port 22: Connection refused'); process.exit(255);`);
  fs.writeFileSync(docker, `console.error('Error response from daemon: container abc is not running'); process.exit(1);`);
  await assert.rejects(sshRun({ host: 'box', user: 'me', root: '/srv/app' }, 'cat > big.txt', { ssh, input: BIG }), /nothing answers on box/);
  const r = await runDockerCli(['exec', '-i', 'abc', 'sh', '-c', 'cat > big.txt'], { dockerBin: docker, input: BIG }); assert.equal(r.code, 1); assert.match(r.stderr, /is not running/);
  await settled();
});

// The rule for every place, the ones that can't be tried here too: whoever writes to a program it started listens for that error.
test('every place that writes to a program it started listens for a closed pipe', () => {
  const files = ['server.js', 'cli.js']; const walk = (d) => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const f = `${d}/${e.name}`; if (e.isDirectory()) { if (e.name !== 'node_modules') walk(f); } else if (/\.[cm]?js$/.test(e.name)) files.push(f); } };
  for (const d of ['lib', 'electron', 'scripts/comedy-agent']) walk(d);
  const silent = []; let places = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    // Where a program is started, up to the next one, and whether it has an input at all.
    const starts = [...src.matchAll(/(?<![.\w]|function )(?:spawn|spawnImpl|spawnFn|fallbackSpawn)\((?!\))/g)].map((m) => m.index).filter((at) => !/stdio: (?:'ignore'|\['ignore')/.test(src.slice(at, at + 700).split('\n').slice(0, 5).join('\n')));
    for (const m of src.matchAll(/([\w.]+)\??\.stdin\??\.(?:write\(|end\((?!\)))|\.pipe\((\w+)\.stdin\)/g)) {
      if (/^(?:process|worker)$/.test(m[1] || m[2])) continue; // this program's own input, and a thread
      places++; const above = starts.filter((at) => at < m.index).at(-1) ?? starts[0]; const end = starts.find((at) => at > Math.max(above, m.index)) ?? src.length;
      if (above === undefined || !/\.stdin\??\.on\('error'/.test(src.slice(above, end))) silent.push(`${f}:${src.slice(0, m.index).split('\n').length}`);
    }
  }
  assert.ok(places >= 35, `only ${places} places found: has the way programs are started changed?`);
  assert.deepEqual(silent, [], 'nobody listens here: a program that ends early would stop Comedy Harness');
});
