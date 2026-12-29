// GitHub drops a job when no machine is free for it within 15 minutes ("The job was not acquired by Runner of type
// hosted"). It is nearly always a Mac. The run then counts as failed and the release is skipped, though nothing is wrong,
// and somebody had to press "Re-run failed jobs": after pull request #142 five times in a row, two hours for one release.
// This starts such jobs again. A test that really failed is never started again: that one has to be read.
//
//   node scripts/release/dropped-jobs.mjs <run>     (env GH_TOKEN, REPO; restart-dropped.yml runs it, from main)
//
// A run can't be started again while it is still going, so the last job of build.yml and of setup-live.yml (the two that use a
// Mac) only calls restart-dropped.yml, and this waits until that run has ended. It never fails itself: its run belongs to main's newest commit, and the app's Update
// button waits until every check there is green. Node built-ins only.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const WORKFLOWS = ['build.yml', 'setup-live.yml']; // each has the job "dropped" at its end
const fileOf = (run) => /^\.github\/workflows\/([\w.-]+)(?:@|$)/.exec(String(run?.path || ''))?.[1] || '';
export const MAX_TRIES = 12; // about three hours of waiting for a machine
const FINE = new Set(['success', 'skipped', 'neutral']);

// It ended without ever having had a machine: no runner and not one step.
export const isDropped = (job) => ['cancelled', 'failure'].includes(job?.conclusion) && !job.runner_id && !job.steps?.length;

// run and jobs as GitHub's API gives them. newest: the number of the newest run of the same branch and event. open: for a
// pull request, whether it is still open at this commit. -> { restart, why }
export function decide({ run, jobs = [], newest, open = true }) {
  const no = (why) => ({ restart: false, why });
  if (!WORKFLOWS.includes(fileOf(run))) return no(`This isn’t a run of ${WORKFLOWS.join(' or ')}.`);
  if (run.status !== 'completed') return no('The run hasn’t ended.');
  if (FINE.has(run.conclusion)) return no('Nothing failed.');
  if (run.conclusion === 'cancelled') return no('The run was stopped, by somebody or by a newer push.'); // (its waiting jobs look dropped, too)
  const dropped = jobs.filter(isDropped); const failed = jobs.filter((j) => !FINE.has(j.conclusion) && !isDropped(j));
  if (!dropped.length) return no('No job was dropped.');
  if (failed.length) return no(`Failed by itself, so it has to be read: ${failed.map((j) => j.name).join(', ')}.`);
  // Starting an old run again would stop the newer one of a pull request, and on main release older code under a newer number.
  if (Number(newest) !== Number(run.id)) return no('There is a newer run.');
  if (!open) return no('The pull request is closed, or has newer commits.');
  if (run.run_attempt >= MAX_TRIES) return no(`GitHub had no machine ${run.run_attempt} times. Press “Re-run failed jobs” when it has some again.`);
  return { restart: true, why: `GitHub had no machine for ${dropped.map((j) => j.name).join(' and ')}: started again (try ${run.run_attempt + 1} of ${MAX_TRIES}).` };
}

// api(method, path) -> the answer as JSON
export async function restartDropped(id, { api, repo, pause = 5000, waits = 60 }) {
  const at = `repos/${repo}/actions`;
  let run = await api('GET', `${at}/runs/${id}`);
  for (let i = 0; run.status !== 'completed' && i < waits; i++) { await new Promise((r) => { setTimeout(r, pause); }); run = await api('GET', `${at}/runs/${id}`); }
  if (!WORKFLOWS.includes(fileOf(run))) return decide({ run });
  const { jobs } = await api('GET', `${at}/runs/${id}/jobs?per_page=100`);
  const list = await api('GET', `${at}/workflows/${fileOf(run)}/runs?branch=${encodeURIComponent(run.head_branch)}&event=${run.event}&per_page=1`);
  const open = run.event !== 'pull_request' || (await api('GET', `repos/${repo}/commits/${run.head_sha}/pulls`)).some((p) => p.state === 'open' && p.head?.sha === run.head_sha);
  const said = decide({ run, jobs, newest: list.workflow_runs?.[0]?.id, open });
  if (said.restart) await api('POST', `${at}/runs/${id}/rerun-failed-jobs`);
  return said;
}

function github({ token, base }) {
  return async (method, path) => {
    const r = await fetch(`${base}/${path}`, { method, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28', 'user-agent': 'restart-dropped' }, signal: AbortSignal.timeout(30000) });
    const text = await r.text(); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : {};
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GH_TOKEN: token = '', REPO: repo = '', GITHUB_API_URL: base = 'https://api.github.com', GITHUB_STEP_SUMMARY: summary } = process.env; const id = String(process.argv[2] || '');
  let line;
  try {
    if (!/^\d+$/.test(id) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('which run? (its number, and REPO=owner/name)');
    line = `Run ${id}: ${(await restartDropped(id, { api: github({ token, base }), repo, pause: Number(process.env.PAUSE_MS) || 5000 })).why}`;
  } catch (e) { line = `Run ${id} was not started again: ${e.message}`; console.log(`::warning::${line.replace(/\s+/g, ' ')}`); }
  console.log(line); if (summary) fs.appendFileSync(summary, `${line}\n`);
}
