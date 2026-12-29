// Decides whether a pull request is big enough to run the full test suite before it merges. build.yml's "big" job runs
// it on every pull request and exposes the answer as an output; the slow "tests" job then runs on the three systems
// when the event is not a pull request OR the pull request is big. Node built-ins only.
//
//   node scripts/release/big-change.mjs        (env GITHUB_EVENT_NAME, BASE, HEAD; writes big=true|false to GITHUB_OUTPUT)
//
// "Big" is any one of three rules, calibrated on the recent merges (git diff --numstat <merge>^1 <merge>):
//   * more than 350 changed lines of app code. Every big pull request except #113 changed at least 397 app-code lines
//     (#86 4459, #90 1027, #91 3322, #92 735, #93 397, #94 828, #95 642, #96 815, #105 1286, #106 883, #111 1726),
//     while the small ones stay far below (#100 205, #112 40, #114 16, #87 1). 350 sits in that gap.
//   * at least 25 changed lines in the core files together. #113 is small by line count (69 app lines) but rewires
//     update/install across server.js (27), public/app.js (14) and cli.js (3) = 44 core lines, the kind of change that
//     nearly let a bug through. The largest small fix touches only 13 core lines (#112, public/app.js), so 25 splits them.
//   * more than 15 app-code files. A wide change is risky even when each file barely moves; the big pull requests touch
//     19-38 app-code files, the small ones 4-14.
// App code is what ships and runs: server.js, cli.js, lib/, electron/, public/ (minus public/i18n/) and rust/*.rs. Tests, docs,
// translations, Comedy Agent and workflow files are not app code, so a docs-only, translation-only, Comedy Agent-only or
// one-small-fix pull request trips none of the rules and keeps skipping the slow job.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const CORE_FILES = ['server.js', 'public/app.js', 'cli.js', 'public/turnloop.js'];
export const LIMITS = { appLines: 350, coreLines: 25, appFiles: 15 };

// The files that ship and run. public/i18n/ is generated translation data, not app logic.
export function isAppCode(file) {
  const f = String(file || '').replace(/\\/g, '/');
  if (f.startsWith('public/i18n/')) return false;
  return f === 'server.js' || f === 'cli.js' || f.startsWith('lib/') || f.startsWith('electron/') || f.startsWith('public/') || /^rust\/.*\.rs$/.test(f);
}

// numstat writes the new name for a rename: "old => new" or "dir/{old => new}/file.js". Count it under its new name.
function newPath(raw) {
  const brace = /^(.*)\{(.*) => (.*)\}(.*)$/.exec(raw);
  if (brace) return `${brace[1]}${brace[3]}${brace[4]}`.replace(/\/{2,}/g, '/').replace(/^\/+/, '');
  const arrow = raw.split(' => ');
  return arrow.length === 2 ? arrow[1] : raw;
}

// "12\t3\tlib/a.js" lines -> { added, deleted, file }. Binary files show "-" and count as 0 lines but still a file.
export function parseNumstat(text) {
  const rows = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const tab1 = line.indexOf('\t');
    const tab2 = line.indexOf('\t', tab1 + 1);
    if (tab1 < 0 || tab2 < 0) continue;
    const added = line.slice(0, tab1);
    const deleted = line.slice(tab1 + 1, tab2);
    const file = newPath(line.slice(tab2 + 1).trim());
    if (!file) continue;
    rows.push({ added: added === '-' ? 0 : Number(added) || 0, deleted: deleted === '-' ? 0 : Number(deleted) || 0, file });
  }
  return rows;
}

// The decision, from numstat text (or already-parsed rows). Pure: no git, no environment, so the checks can feed it
// made-up diffs. reasons names every rule that fired, for the job log.
export function bigChange(input) {
  const rows = Array.isArray(input) ? input : parseNumstat(input);
  let appLines = 0; let appFiles = 0; let coreLines = 0;
  for (const r of rows) {
    const lines = r.added + r.deleted;
    if (isAppCode(r.file)) { appLines += lines; appFiles++; }
    if (CORE_FILES.includes(r.file)) coreLines += lines;
  }
  const reasons = [];
  if (appLines > LIMITS.appLines) reasons.push(`${appLines} app-code lines (over ${LIMITS.appLines})`);
  if (coreLines >= LIMITS.coreLines) reasons.push(`${coreLines} core-file lines (at least ${LIMITS.coreLines})`);
  if (appFiles > LIMITS.appFiles) reasons.push(`${appFiles} app-code files (over ${LIMITS.appFiles})`);
  return { big: reasons.length > 0, reasons, appLines, appFiles, coreLines, files: rows.length };
}

function main(env = process.env) {
  const event = env.GITHUB_EVENT_NAME || '';
  let text = '';
  if (event === 'pull_request') {
    const base = env.BASE || '';
    const head = env.HEAD || 'HEAD';
    if (!base) throw new Error('BASE (the pull request\'s base commit) is not set.');
    // Three dots: the changes from the merge base of base and head, i.e. what the pull request itself adds.
    text = execFileSync('git', ['diff', '--numstat', `${base}...${head}`], { cwd: ROOT, encoding: 'utf8', timeout: 60000, maxBuffer: 64e6 });
  }
  const r = bigChange(text);
  const big = event === 'pull_request' ? r.big : true; // on a merge or tag the full suite runs regardless
  console.log(event === 'pull_request'
    ? `Pull request: ${r.files} files, ${r.appLines} app-code lines, ${r.coreLines} core-file lines, ${r.appFiles} app-code files. ${big ? 'Big' : 'Small'}: ${r.reasons.join('; ') || 'under every limit'}.`
    : `Not a pull request (${event || 'local run'}): the full suite runs anyway.`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `big=${big}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
