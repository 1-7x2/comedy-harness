// A test file that never ends can't hold up GitHub's run (scripts/checks/fixtures/still-running.mjs, scripts/ci-checks.mjs).
// On macOS one sat there with all its tests done, because a web server was still open. Run: node --test scripts/checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { failedChecks, failedFiles } from '../ci-checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WATCH = pathToFileURL(path.join(HERE, 'fixtures', 'still-running.mjs')).href;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-still-running-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

// Runs files the way ci-checks.mjs does, with a watchdog that waits only a moment.
function run(files, { end = 1, most = 600 } = {}) {
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(tmp, name), text);
  const { NODE_TEST_CONTEXT: _own, ...env } = process.env; // (this file runs in a test run itself)
  const child = spawn(process.execPath, ['--import', WATCH, '--test', '--test-reporter=spec', ...Object.keys(files)], { cwd: tmp, env: { ...env, COMEDY_TEST_END_SECONDS: String(end), COMEDY_TEST_FILE_SECONDS: String(most) }, windowsHide: true });
  let out = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
  const late = setTimeout(() => child.kill(), 40000);
  return new Promise((ok) => { child.on('close', (code) => { clearTimeout(late); ok({ code, out }); }); });
}
const open = "import test from 'node:test'; import http from 'node:http';\n";

test('all tests passed, but a server is still open: nobody waits for it, and that is no failure', { timeout: 60000 }, async () => {
  const { code, out } = await run({ 'open.test.mjs': `${open}test('fine', () => {}); http.createServer().listen(0, '127.0.0.1');` });
  assert.equal(code, 0, out);
  assert.match(out, /open\.test\.mjs didn’t end within 1 seconds after its last test, so nobody waits for it any longer\. Still open: .*TCPServerWrap/);
});
test('a clean-up step that fails skips the ones after it: the file ends, fails, and can run once more', { timeout: 60000 }, async () => {
  const { code, out } = await run({ 'skip.test.mjs': `${open}const s = http.createServer().listen(0, '127.0.0.1'); test.after(() => { throw new Error('the folder is not empty'); }); test.after(() => s.close()); test('fine', () => {});` });
  assert.equal(code, 1, out); assert.match(out, /skip\.test\.mjs didn’t end/);
  const [failed] = failedChecks(out); assert.match(failed, /skip\.test\.mjs$/); assert.match(failedFiles(out).get(failed), /skip\.test\.mjs$/, 'ci-checks knows which file to try again');
});
test('a test that failed stays failed', { timeout: 60000 }, async () => {
  const { code, out } = await run({ 'bad.test.mjs': `${open}http.createServer().listen(0, '127.0.0.1'); test('wrong', () => { throw new Error('no'); });` });
  assert.equal(code, 1, out); assert.ok(failedChecks(out).includes('wrong'), out);
});
test('one test that waits forever ends the file at its limit', { timeout: 60000 }, async () => {
  const { code, out } = await run({ 'forever.test.mjs': `${open}http.createServer().listen(0, '127.0.0.1'); test('waits', () => new Promise(() => {}));` }, { most: 2 });
  assert.equal(code, 1, out); assert.match(out, /forever\.test\.mjs was not done after 2 seconds/);
});
test('a file that takes its time and one that ends by itself are left alone', { timeout: 60000 }, async () => {
  const { code, out } = await run({ 'slow.test.mjs': `${open}test('three seconds', () => new Promise((r) => setTimeout(r, 3000)));`, 'quick.test.mjs': `${open}test('quick', () => {});` });
  assert.equal(code, 0, out); assert.doesNotMatch(out, /Still open/); assert.match(out, /pass 2/);
});
test('GitHub’s run uses it', () => {
  assert.match(fs.readFileSync(path.join(HERE, '..', 'ci-checks.mjs'), 'utf8'), /'--import', WATCH, '--test'/);
});
