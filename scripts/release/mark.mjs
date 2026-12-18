// Puts the state of a manual run of .github/workflows/build.yml on its commit, as a commit status. GitHub shows no mark
// on a commit for a run that was started by hand, so without this nobody sees on main's newest commit (the release's
// version commit, whose checks are started by hand) or on a pull request whether its full checks passed.
//
//   node scripts/release/mark.mjs start     "running", with a link to the run
//   node scripts/release/mark.mjs result    what came out, from the jobs before it (env NEEDS: GitHub's toJSON(needs))
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CONTEXT = 'Full checks';
const BAD = new Set(['failure', 'timed_out', 'startup_failure']);

// needs: { job: { result } }. jobs: the run's jobs as GitHub lists them, only for the names of those that failed (a job
// that runs on three systems is one entry in needs). Passed only when every job passed: a skipped one checked nothing.
// GitHub stops a job it finds no machine for (Macs run out now and then); that one has no runner, and nothing failed.
export function markFor(needs = {}, jobs = []) {
  const results = Object.entries(needs).map(([name, n]) => [name, n?.result || '']);
  if (results.length && results.every(([, r]) => r === 'success')) return { state: 'success', description: 'Every check passed on Windows, macOS and Linux' };
  const failed = results.filter(([, r]) => r === 'failure').map(([name]) => name);
  const names = (which) => jobs.filter(which).map((j) => String(j.name || '')).filter(Boolean);
  if (!failed.length) {
    const waited = names((j) => j?.conclusion === 'cancelled' && !j.runner_id); const stopped = names((j) => j?.conclusion === 'cancelled' && j.runner_id);
    return { state: 'error', description: (waited.length && !stopped.length ? `Nothing failed, but GitHub had no machine free for ${waited.join(', ')}` : 'Stopped before every check had run').slice(0, 140) };
  }
  const named = names((j) => BAD.has(j?.conclusion));
  return { state: 'failure', description: `Failed: ${(named.length ? named : failed).join(', ')}`.slice(0, 140) }; // GitHub takes 140 characters
}

function main(step, env = process.env) {
  if (!['start', 'result'].includes(step)) throw new Error('Usage: mark.mjs start|result');
  const { REPO, SHA, RUN_ID, SERVER = 'https://github.com' } = env;
  const gh = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', timeout: 60000 });
  let mark = { state: 'pending', description: 'Running on Windows, macOS and Linux' };
  if (step === 'result') {
    let jobs = [];
    try { jobs = JSON.parse(gh(`repos/${REPO}/actions/runs/${RUN_ID}/jobs?per_page=100`)).jobs || []; } catch (e) { console.log(`::notice::The names of the jobs could not be read: ${String(e.message || e).slice(0, 200)}`); }
    mark = markFor(JSON.parse(env.NEEDS || '{}'), jobs);
  }
  gh('--method', 'POST', `repos/${REPO}/statuses/${SHA}`, '-f', `state=${mark.state}`, '-f', `context=${CONTEXT}`, '-f', `description=${mark.description}`, '-f', `target_url=${SERVER}/${REPO}/actions/runs/${RUN_ID}`, '--silent');
  console.log(`${CONTEXT} on ${SHA}: ${mark.state}. ${mark.description}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv[2]); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
