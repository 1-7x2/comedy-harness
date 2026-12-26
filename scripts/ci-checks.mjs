// Runs every check (node --test scripts/checks) on GitHub's machines and decides whether the run passed, like
// OpenCode's quarantine list. The checks were written on a real Windows PC, and some of them fail on GitHub's machines
// for reasons outside the code: 8.3 short paths (RUNNER~1), tools the machine already has, ports that are taken, a
// system that isn't Windows. Those are listed in scripts/checks/ci-known-failures.txt, one per system. A failure that
// is not on that list is run once more on its own (a check that only lost a race with the others passes then); one that
// fails again fails the run. A listed check that passes is reported, so the list can only get shorter.
// The whole suite must still pass on a developer's PC (CLAUDE.md): this only decides what GitHub's run means.
//   node scripts/ci-checks.mjs <windows|linux|macos>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIST = path.join(ROOT, 'scripts', 'checks', 'ci-known-failures.txt');
// Ends a file that would never end by itself, so one of them can't hold up the run for 45 minutes.
const WATCH = pathToFileURL(path.join(ROOT, 'scripts', 'checks', 'fixtures', 'still-running.mjs')).href;

// The names of the failed checks, from the spec reporter's summary at the end ("✖ failing tests:").
export function failedChecks(output) {
  const at = String(output).lastIndexOf('✖ failing tests:');
  if (at < 0) return [];
  return [...new Set(String(output).slice(at).split(/\r?\n/).map((l) => /^✖ (.+?)(?: \([\d.]+m?s\))?$/.exec(l)?.[1]).filter((n) => n && n !== 'failing tests:'))];
}
// Each failed check's file ("test at scripts\\checks\\x.test.mjs:12:1" comes just before its name in the summary).
export function failedFiles(output) {
  const at = String(output).lastIndexOf('✖ failing tests:');
  const files = new Map(); let file = '';
  for (const l of String(output).slice(Math.max(0, at)).split(/\r?\n/)) {
    const f = /^test at (.+?\.test\.mjs):\d+:\d+$/.exec(l.trim())?.[1];
    if (f) { file = (/^file:\/\//.test(f) ? path.relative(ROOT, fileURLToPath(f)) : f).replace(/\\/g, '/'); continue; }
    const n = /^✖ (.+?)(?: \([\d.]+m?s\))?$/.exec(l)?.[1];
    if (n && n !== 'failing tests:' && file) files.set(n, file);
  }
  return files;
}
// After the new failures ran once more on their own: those that passed then are flaky, the rest still fail. A rerun
// that ended badly without its summary (a crash, a file that didn't load) proves nothing, so all of them still fail.
export function afterRerun(unknown, where, again) {
  const still = failedChecks(again.out);
  if (again.code !== 0 && !still.length) return { flaky: [], unknown };
  const flaky = unknown.filter((n) => where.get(n) && !still.includes(n));
  return { flaky, unknown: unknown.filter((n) => !flaky.includes(n)) };
}
export function knownFor(text, os) {
  return String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => /^([a-z]+): (.+)$/.exec(l)).filter((m) => m && m[1] === os).map((m) => m[2]);
}
export function judge(failed, known) {
  return { unknown: failed.filter((n) => !known.includes(n)), fixed: known.filter((n) => !failed.includes(n)) };
}

function run(args) {
  let out = '';
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', WATCH, '--test', ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    const add = (d) => { out += d; process.stdout.write(d); };
    child.stdout.on('data', add); child.stderr.on('data', add);
    child.on('close', (code) => resolve({ code, out }));
  });
}
async function main(os) {
  if (!['windows', 'linux', 'macos'].includes(os)) throw new Error('Usage: ci-checks.mjs <windows|linux|macos>');
  const { code, out } = await run(['--test-concurrency=4', 'scripts/checks']);
  const failed = failedChecks(out);
  let { unknown, fixed } = judge(failed, knownFor(fs.readFileSync(LIST, 'utf8'), os));
  // The new failures once more, file by file, on their own.
  let flaky = [];
  if (unknown.length) {
    const where = failedFiles(out);
    const files = [...new Set(unknown.map((n) => where.get(n)).filter(Boolean))];
    if (files.length) {
      console.log(`\n--- once more on their own: ${files.join(', ')}\n`);
      const again = await run(['--test-concurrency=1', ...files]);
      ({ flaky, unknown } = afterRerun(unknown, where, again));
    }
  }
  const lines = [`### Checks on ${os}`, '', `${failed.length} failed, ${failed.length - unknown.length - flaky.length} of them known to fail on GitHub's machines.`];
  if (flaky.length) lines.push('', '**Failed with the others, passed on their own** (not stopping the run):', ...flaky.map((n) => `- ${n}`));
  if (unknown.length) lines.push('', '**New failures (these stop the run):**', ...unknown.map((n) => `- ${n}`));
  if (fixed.length) lines.push('', '**Known failures that passed this time** (they can come off scripts/checks/ci-known-failures.txt):', ...fixed.map((n) => `- ${n}`));
  const summary = lines.join('\n');
  console.log(`\n${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  for (const n of unknown) console.log(`::error::${os}: ${n}`);
  if (code !== 0 && !failed.length) { console.log('::error::The checks stopped before their summary; see the output above.'); process.exit(1); }
  process.exit(unknown.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
}
