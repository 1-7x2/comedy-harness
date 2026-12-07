// Checks for Step 26: Persistent multiplexed SSH JSON-RPC worker (lib/sshworker.js + lib/remote.js).
// Runs with a fake `ssh` (.mjs) that launches the streamed Node worker locally (zero POSIX sh needed on Windows).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  REMOTE_TOOLS, parseRemote, remoteTools, createSshWorker, createSshWorkerPool, buildWorkerBootstrap,
} from '../../lib/remote.js';
import { planEdit, applyHunks } from '../../lib/edit.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sshworker-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ } });

// Build a fake `ssh` script (.mjs, invoked via Node by sshworker.js / sshRun) that:
// - Logs every invocation to count spawns (proving multiplexing uses 1 ssh channel for N calls).
// - Extracts the `node -e "..."` bootstrap loader and spawns `process.execPath -e <loader>` in `projDir`.
function makeFakeSsh(projDir, { failHandshake = false } = {}) {
  const dir = path.join(tmp, `ssh-${Math.random().toString(36).slice(2, 7)}`);
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, 'fake-ssh.mjs');
  const countFile = path.join(dir, 'spawns.txt');
  fs.writeFileSync(script, `
import fs from 'node:fs';
import { spawn } from 'node:child_process';

fs.appendFileSync(${JSON.stringify(countFile)}, '1\\n');
const argv = process.argv.slice(2);
const remoteCmd = argv[argv.length - 1] || '';

if (${JSON.stringify(failHandshake)}) {
  process.stderr.write('restricted shell: worker disabled\\n');
  process.exit(1);
}

const m = /exec node -e "([^"]+)"/.exec(remoteCmd);
if (!m) {
  process.stderr.write('unexpected remote command: ' + remoteCmd + '\\n');
  process.exit(2);
}
// Unescape \\n back to literal backslash-n for node -e (the same transformation POSIX sh double quotes do).
const loader = m[1];
process.stdout.write('COMEDY_READY node\\n');
const child = spawn(process.execPath, ['-e', loader], {
  cwd: ${JSON.stringify(projDir)},
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
});
process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);
child.on('close', (code) => process.exit(code ?? 0));
`, 'utf8');
  const spawns = () => (fs.existsSync(countFile) ? fs.readFileSync(countFile, 'utf8').trim().split(/\r?\n/).filter(Boolean).length : 0);
  return { script, spawns };
}

test('sshworker: handshake, 20 multiplexed calls over a single ssh spawn, and full tool parity including apply_patch & search', async () => {
  const proj = path.join(tmp, 'proj-1');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'app.js'), 'export const greeting = "hello";\nexport const count = 1;\n', 'utf8');
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo Project\nUses persistent SSH worker.\n', 'utf8');

  const fake = makeFakeSsh(proj);
  const pool = createSshWorkerPool({ idleTimeout: 60000 });
  const r = parseRemote('ssh://dev@remote.example/srv/proj-1');
  assert.ok(REMOTE_TOOLS.has('apply_patch'));
  assert.match(buildWorkerBootstrap(r, { envVars: { FOO: 'bar' } }), /COMEDY_READY node/);

  try {
    const seen = new Map();
    const tools = remoteTools(r, {
      run: () => { throw new Error('per-call ssh fallback should not have been used'); },
      worker: () => pool.get(r, { ssh: fake.script }),
      planEdit,
      applyHunks,
      observe: (_id, k, v) => seen.set(k, v),
      freshness: (_id, k, v) => (seen.get(k) === v ? 'fresh' : seen.has(k) ? 'stale' : 'unread'),
      markCreated: () => {},
      clip: (x) => x,
    });

    // Fire 20 concurrent read_file + search_files calls -> must reuse ONE ssh process!
    const batch = [];
    for (let i = 0; i < 10; i++) {
      batch.push(tools.read_file({ path: 'src/app.js' }));
      batch.push(tools.search_files({ pattern: 'greeting', glob: '*.js' }));
    }
    const results = await Promise.all(batch);
    assert.equal(results.length, 20);
    assert.match(results[0], /export const greeting = "hello";/);
    assert.match(results[1], /src\/app\.js:1:export const greeting/);
    assert.equal(fake.spawns(), 1, 'all 20 concurrent calls must multiplex over 1 ssh process');

    // Verify handshake capabilities
    const live = pool.peek(r, { ssh: fake.script });
    assert.ok(live && live.alive);
    assert.equal(live.runtime, 'node');
    assert.equal(live.capabilities.read, true);
    assert.equal(live.capabilities.search, true);
    assert.equal(live.capabilities.exec, true);
    assert.equal(live.capabilities.stat, true);

    // list_dir, write_file, edit_file, multi_edit
    assert.match(await tools.list_dir({ path: '.', depth: 2 }), /src\/app\.js/);
    await tools.write_file({ path: 'src/notes.txt', content: 'line1\nline2\n' });
    await tools.edit_file({ path: 'src/app.js', old_string: '"hello"', new_string: '"bonjour"' });
    await tools.multi_edit({ path: 'src/notes.txt', edits: [{ old_string: 'line1', new_string: 'ONE' }, { old_string: 'line2', new_string: 'TWO' }] });
    assert.equal(fs.readFileSync(path.join(proj, 'src', 'notes.txt'), 'utf8'), 'ONE\nTWO\n');

    // Remote apply_patch: update, add, move, delete
    const patchRes = await tools.apply_patch({
      patch: [
        '*** Begin Patch',
        '*** Update File: src/app.js',
        '@@',
        '-export const count = 1;',
        '+export const count = 42;',
        '*** Add File: src/extra.js',
        '+export const extra = true;',
        '*** Update File: src/notes.txt',
        '*** Move to: src/renamed.txt',
        '@@',
        '-ONE',
        '+FIRST',
        ' TWO',
        '*** Delete File: README.md',
        '*** End Patch',
      ].join('\n'),
    });
    assert.match(patchRes, /Applied patch on remote\.example/);
    assert.match(fs.readFileSync(path.join(proj, 'src', 'app.js'), 'utf8'), /count = 42/);
    assert.equal(fs.readFileSync(path.join(proj, 'src', 'extra.js'), 'utf8'), 'export const extra = true;');
    assert.equal(fs.existsSync(path.join(proj, 'src', 'notes.txt')), false);
    assert.equal(fs.readFileSync(path.join(proj, 'src', 'renamed.txt'), 'utf8'), 'FIRST\nTWO\n');
    assert.equal(fs.existsSync(path.join(proj, 'README.md')), false);

    // Remote search after patch
    assert.match(await tools.search_files({ pattern: 'count = 42' }), /src\/app\.js:2:export const count = 42/);

    // Remote run_command with streaming onChunk
    const chunks = [];
    const cmdOut = await tools.run_command({ command: 'echo hello-from-worker' }, { onChunk: (t) => chunks.push(t) });
    assert.match(cmdOut, /exit code 0/);
    assert.match(cmdOut, /hello-from-worker/);
    assert.ok(chunks.join('').includes('hello-from-worker'));

    // Still only 1 ssh process spawned for the entire session!
    assert.equal(fake.spawns(), 1);
  } finally {
    pool.closeAll();
  }
});

test('sshworker: per-request timeout cancels slow exec without disrupting concurrent multiplexed requests', async () => {
  const proj = path.join(tmp, 'proj-timeout');
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, 'ok.txt'), 'still-alive\n', 'utf8');
  const fake = makeFakeSsh(proj);
  const r = parseRemote('ssh://dev@remote.example/srv/proj-timeout');
  const w = createSshWorker(r, { ssh: fake.script });
  try {
    await w.ready;
    const slow = w.call('exec', { command: `"${process.execPath}" -e "setTimeout(function(){console.log(1)}, 10000)"` }, { timeout: 250 });
    const fast = w.call('read', { path: 'ok.txt' }, { timeout: 5000 });
    const fastRes = await fast;
    assert.equal(fastRes.content, 'still-alive\n');
    await assert.rejects(slow, /timed out/i);
    // Worker stays healthy for subsequent calls!
    const ping = await w.call('ping');
    assert.equal(ping.ok, true);
  } finally {
    w.close();
  }
});

test('sshworker: automatic fallback to per-call sshRun when persistent worker handshake fails', async () => {
  const proj = path.join(tmp, 'proj-fallback');
  fs.mkdirSync(proj, { recursive: true });
  const badFake = makeFakeSsh(proj, { failHandshake: true });
  const pool = createSshWorkerPool({ failureCooldownMs: 60000 });
  const r = parseRemote('ssh://dev@legacy.example/srv/app');

  let fallbackCalls = 0;
  try {
    const tools = remoteTools(r, {
      worker: () => pool.get(r, { ssh: badFake.script }),
      run: async (script) => {
        fallbackCalls++;
        if (script.includes('cat --')) return { code: 0, stdout: Buffer.from('from-fallback\n'), stderr: '', cut: false };
        return { code: 0, stdout: Buffer.from('ok\n'), stderr: '', cut: false };
      },
      planEdit,
      applyHunks,
      observe: () => {},
      freshness: () => 'fresh',
      markCreated: () => {},
      clip: (x) => x,
    });

    const out1 = await tools.read_file({ path: 'a.txt' });
    assert.match(out1, /from-fallback/);
    const out2 = await tools.read_file({ path: 'b.txt' });
    assert.match(out2, /from-fallback/);
    assert.equal(fallbackCalls, 2);
    // Cooldown prevented re-spawning the failing worker on the second call
    assert.equal(badFake.spawns(), 1);
  } finally {
    pool.closeAll();
  }
});
