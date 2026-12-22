// The question at the end of a job that changed a repo: "Open a pull request for these changes?" Pure decisions
// and texts (the page and the CLI ask their own way); the answers are compared by option index/id, never by text,
// so the lead can translate every label. The texts a person sees are the exported constants below.
import { changedFiles, isJob } from './turnloop.js'; // (circular by design: both sides only call these at run time)

export const PR_QUESTION = 'Open a pull request for these changes?';
export const PR_PUSH_QUESTION = (n) => `Push these changes to pull request #${n}?`;
export const PR_OPT_OPEN = 'Open a pull request';
export const PR_OPT_PUSH = 'Push these changes';
export const PR_OPT_COMMIT = 'Only commit';
export const PR_OPT_LATER = 'Not Now';
export const PR_DESC_OPEN = 'Rename the branch if it needs a name, run the full test suite, commit, push and open the pull request.';
export const PR_DESC_PUSH = 'Run the full test suite, commit and push to the existing pull request.';
export const PR_DESC_COMMIT = 'Run the full test suite and commit on this branch; nothing is pushed.';
export const PR_DESC_LATER = 'Leave the changes as they are; nothing is committed or pushed.';

// The user's own message already asked for a PR (the model should just do it), or said no PR (never ask).
const PR_WANTED = /\b(?:open|create|make|submit|start|send|file|raise)\b[^.!?\n]{0,30}\b(?:a\s+|the\s+|an?\s+)?(?:pull request|pr|merge request|mr)\b|\b(?:pull request|merge request)\b[^.!?\n]{0,20}\b(?:please|now|too|as well)\b/i;
const PR_REFUSED = /\b(?:no|without|skip|don't open|do not open|dont open|no need for|don't want|do not want)\b[^.!?\n]{0,25}\b(?:a\s+|the\s+)?(?:pull request|pr|merge request|mr)\b|\b(?:tanpa|sin|sans|ohne|sem)\s+(?:pr|pull request|merge request)\b/i;

// After a job (agent/goal/boost, not a helper, not an automation) that changed files in a repo with a remote, on a
// branch that is not the default one. Once per turn is the caller's part (t.prAsked in public/turnloop.js).
export function prAskDue(c, log, info, asked) {
  if (!c || !isJob(c.mode) || c.helper || c.automation || !c.canTools) return false;
  if (!info?.isRepo || !info.remote || !info.branch || info.onDefault) return false;
  if (!changedFiles(log || []).length) return false;
  const t = String(asked ?? c.asked ?? '');
  return !PR_WANTED.test(t) && !PR_REFUSED.test(t);
}

// The spec for the existing ask_user card (public/turnend.js askSpec shape), with an id per option so the answer
// is compared by index/id, not by the (translatable) label. info.pr: the branch's open pull request, when it has one.
export function prQuestion(info = {}) {
  const n = Number(info?.pr?.number || info?.prNumber || 0);
  const first = n
    ? { id: 'pr', label: PR_OPT_PUSH, description: PR_DESC_PUSH, recommended: true }
    : { id: 'pr', label: PR_OPT_OPEN, description: PR_DESC_OPEN, recommended: true };
  return {
    question: n ? PR_PUSH_QUESTION(n) : PR_QUESTION,
    options: [first, { id: 'commit', label: PR_OPT_COMMIT, description: PR_DESC_COMMIT }, { id: 'later', label: PR_OPT_LATER, description: PR_DESC_LATER }],
    multi: false,
    rich: true,
  };
}

const styleLine = (info) => {
  const s = info?.style;
  if (!s?.count) return 'Name it whatever fits the change.';
  const how = [s.words && `${s.words} names`, s.prefix === true && `a prefix like ${s.prefixes?.[0] || 'feature'}/`, s.prefix === false && 'no prefix'].filter(Boolean).join(' with ');
  return `This repo's other branches use ${how}${s.examples?.length ? ` (like ${s.examples.join(', ')})` : ''}.`;
};

// The nudge for the model after the user's choice: 0/'pr' the whole way to the PR link, 1/'commit' the suite and
// the commit, 2/'later' nothing. info: branchInfo (lib/gitflow.js) plus suite ({ command }) when it is known.
export function prFollowUp(choice, info = {}) {
  const idx = typeof choice === 'number' ? choice : ['pr', 'commit', 'later'].indexOf(String(choice));
  if (idx !== 0 && idx !== 1) return '';
  const branch = info.branch || 'the current branch';
  const cmd = info.suite?.command || '';
  const steps = [];
  const rename = idx === 0 && info.auto && !info.named;
  if (rename) {
    steps.push(`Rename the branch with rename_branch first: "${branch}" was made by Comedy Harness and needs a proper name before a pull request. ${styleLine(info)}${info.suggestion ? ` Suggested name: ${info.suggestion}.` : ''}`);
  }
  steps.push(`Run the full test suite and make it pass: ${cmd ? `\`${cmd}\` with run_command` : "the project's full test suite with run_command (npm test, pytest, cargo test… whichever this project uses)"}. If it takes longer than a few minutes, start it with manage_task {"action":"start"} and wait for it with the sleep_timer tool.`);
  steps.push(`Commit the changes on ${rename ? 'the renamed branch' : branch}: git add the files that belong to this change, then git commit with a message in the repo's style.`);
  if (idx === 0) {
    steps.push(`Push the branch: git push -u origin ${rename ? '<the new branch name>' : branch}.`);
    steps.push('Create the pull request with github_prs action create (or forge_prs); the title and body say what changed, why, and how it was tested.');
    steps.push('Wait for the CI result with github_checks action wait (or forge_checks): it says what to do when a check did not pass.');
    steps.push('Give the user the pull request link and the CI result.');
  }
  const head = idx === 0 ? `SYSTEM: The user chose to open a pull request for the changes on branch ${branch}. Do these steps now, in order:` : `SYSTEM: The user chose to only commit the changes on branch ${branch} (no push, no pull request). Do these steps now, in order:`;
  return `${head}\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
}
