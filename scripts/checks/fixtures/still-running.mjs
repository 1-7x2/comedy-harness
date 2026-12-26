// Doesn't let GitHub's run wait for a test file that is done but doesn't end, and says what was still open.
// scripts/ci-checks.mjs loads it before every test file. Without it one web server that stayed open held up the whole run
// until GitHub's limit of 45 minutes (mcp-full on macOS, 2026-12-26: its clean-up failed at deleting a folder, so the step
// that closes the server never came). Node's own --test-timeout doesn't help: it ends a test, not a file whose tests are
// all done. Nothing is called a failure here that wasn't one: a file whose tests all passed still passes, one where
// something failed fails (and runs once more). Only a file that is in the middle of its tests after 10 minutes fails.
import path from 'node:path';
import { after } from 'node:test';

const seconds = (name, normal) => Number(process.env[name]) || normal;
const AFTER_LAST = seconds('COMEDY_TEST_END_SECONDS', 60); // this long after the last test of a file
const AT_MOST = seconds('COMEDY_TEST_FILE_SECONDS', 600); // and no file at all takes longer than this (the slowest needs about 4 minutes)

// Only in the test file itself, not in programs it starts, which get the same start options.
if (/\.test\.mjs$/.test(process.argv[1] || '')) {
  const file = path.basename(process.argv[1]); let done = false;
  const stop = (why, code) => {
    const open = [...new Set(process.getActiveResourcesInfo())].join(', ');
    process.stderr.write(`${file} ${why}. Still open: ${open || 'nothing Node knows of'}.\n`, () => process.exit(code));
  };
  // (unref: a timer alone doesn't keep a file running that is done)
  setTimeout(() => { if (!done) stop(`was not done after ${AT_MOST} seconds, so it was stopped`, 1); }, AT_MOST * 1000).unref();
  after(() => { done = true; setTimeout(() => stop(`didn’t end within ${AFTER_LAST} seconds after its last test, so nobody waits for it any longer`, process.exitCode), AFTER_LAST * 1000).unref(); });
}
