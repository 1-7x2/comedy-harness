// Checks for lib/rtk.js: which commands may be rewritten, the exit codes, the cache, and the real rtk when the PC
// has it. Run: node --test scripts/checks. Not packaged. No command is run: the rtk calls are injected, except the
// last test, which asks the installed rtk.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { findRtk, rtkStatus, rtkRewrite } from '../../lib/rtk.js';

const FAKE = path.join(path.sep, 'fake', 'rtk.exe');
const answer = (code, stdout = '') => async () => ({ code, stdout });

test('rtk: PowerShell aliases are never rewritten, even when rtk says it can', { skip: process.platform !== 'win32' }, async () => {
  let calls = 0;
  const run = async () => { calls++; return { code: 3, stdout: 'rtk ls -la' }; };
  for (const command of ['ls -la', 'cat package.json', 'curl https://example.com', 'dir', 'rm -rf build', 'echo hi']) {
    const r = await rtkRewrite(command, { rtkPath: FAKE, run });
    assert.equal(r.rewritten, false, command);
    assert.equal(r.command, command);
  }
  assert.equal(calls, 0, 'rtk was not asked about a command it cannot run');
});

test('rtk: only a real program as the first word is tried', async () => {
  let calls = 0;
  const run = async () => { calls++; return { code: 3, stdout: 'rtk something' }; };
  const missing = await rtkRewrite('definitely-not-a-command-here-xyz --flag', { rtkPath: FAKE, run });
  assert.equal(missing.rewritten, false);
  const expression = await rtkRewrite('$env:FOO = 1', { rtkPath: FAKE, run });
  assert.equal(expression.rewritten, false);
  const multiline = await rtkRewrite('git status\ngit log', { rtkPath: FAKE, run });
  assert.equal(multiline.rewritten, false);
  assert.equal(calls, 0);
  // A quoted full path to a real program is fine, spaces included.
  const quoted = `"${process.execPath}" --version`;
  const ok = await rtkRewrite(quoted, { rtkPath: FAKE, run });
  assert.equal(ok.rewritten, true);
  assert.equal(ok.command, 'rtk something');
  assert.equal(calls, 1);
});

test('rtk: exit codes 0 and 3 rewrite, 1 is "leave it", 2 is a deny, other codes and errors change nothing', async () => {
  const code3 = await rtkRewrite('git diff', { rtkPath: FAKE, run: answer(3, 'rtk git diff\n') });
  assert.deepEqual(code3, { command: 'rtk git diff', rewritten: true });
  const code0 = await rtkRewrite('git log', { rtkPath: FAKE, run: answer(0, 'rtk git log --oneline') });
  assert.deepEqual(code0, { command: 'rtk git log --oneline', rewritten: true });
  const code1 = await rtkRewrite('git stash', { rtkPath: FAKE, run: answer(1, 'rtk git stash') });
  assert.deepEqual(code1, { command: 'git stash', rewritten: false }, 'exit 1 is not a rewrite');
  const deny = await rtkRewrite('git push --force', { rtkPath: FAKE, run: answer(2, 'RTK blocked this command.') });
  assert.deepEqual(deny, { command: 'git push --force', rewritten: false, blocked: 'RTK blocked this command.' });
  const quietDeny = await rtkRewrite('git clean -fdx', { rtkPath: FAKE, run: answer(2, '') });
  assert.deepEqual(quietDeny, { command: 'git clean -fdx', rewritten: false }, 'a silent deny runs unchanged');
  const notRtk = await rtkRewrite('git show', { rtkPath: FAKE, run: answer(0, 'git show') });
  assert.equal(notRtk.rewritten, false, 'only output that starts with rtk is accepted');
  const broken = await rtkRewrite('git remote -v', { rtkPath: FAKE, run: async () => { throw new Error('nope'); } });
  assert.deepEqual(broken, { command: 'git remote -v', rewritten: false });
});

test('rtk: off, missing rtk, and a repeated command', async () => {
  let calls = 0;
  const run = async () => { calls++; return { code: 3, stdout: 'rtk git status' }; };
  assert.equal((await rtkRewrite('git status', { enabled: false, rtkPath: FAKE, run })).rewritten, false);
  assert.equal((await rtkRewrite('git status', { rtkPath: null, run })).rewritten, false);
  assert.equal(calls, 0);
  const first = await rtkRewrite('git status --short --branch', { rtkPath: FAKE, run });
  const second = await rtkRewrite('git status --short --branch', { rtkPath: FAKE, run });
  assert.deepEqual(first, second);
  assert.equal(calls, 1, 'the same command is answered from the cache');
});

test('rtk: the real rtk is found and answers rtkStatus', { skip: !findRtk() }, () => {
  const st = rtkStatus();
  assert.equal(st.found, true);
  assert.ok(st.path.toLowerCase().includes('rtk'));
  assert.match(st.version, /rtk/i);
});

test('rtk: the real rtk rewrites git status', { skip: !findRtk() }, async () => {
  const r = await rtkRewrite('git status', { enabled: true });
  assert.equal(r.rewritten, true);
  assert.match(r.command, /^rtk /);
});
