// The lock on this PC for its GitHub runner: the runner runs this before every job (ACTIONS_RUNNER_HOOK_JOB_STARTED in its
// .env, set up by install-service.mjs), and a job it ends with 1 never starts.
// The repository is public, and a pull request from someone's fork brings its own copy of the workflows with it. So
// nothing a workflow file says can keep such a job off this PC. This file can: it is on the PC, not in the pull request.
// The runner starts it with its own Node.js, from the folder of config.json. It has no import and no require, so it
// works in any folder, whatever a package.json above it says.
const env = process.env;

function refuse() {
  let event;
  try { event = JSON.parse(process.getBuiltinModule('node:fs').readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch (e) { return `what started it can't be read (${e.message})`; }
  const repo = String(env.GITHUB_REPOSITORY || '').toLowerCase();
  if (!repo) return 'it doesn\'t say which repository it is for';
  const pr = event?.pull_request;
  if (!pr) return /^pull_request/.test(env.GITHUB_EVENT_NAME || '') ? 'it doesn\'t say which pull request it is for' : '';
  const from = String(pr.head?.repo?.full_name || '').toLowerCase();
  return from === repo ? '' : `pull request #${pr.number} comes from ${from || 'a fork that is gone'}`;
}

const why = refuse();
if (why) {
  console.log(`::error::This job doesn't run on the maintainer's PC: ${why}. A maintainer can start the review of a fork by hand: Actions, Comedy Agent review, Run workflow.`);
  process.exitCode = 1;
} else console.log('This job comes from the repository itself.');
