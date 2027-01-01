// The CI result (2026-12-22): after a push, a new pull request or a merge, a turn ends with what CI said, so nobody has
// to ask for it. This file only judges and words it: no network, no browser or Node APIs, shared by the page, the CLI
// and the server. lib/ciwait.js does the waiting (github_checks / forge_checks with action "wait"), public/turnloop.js
// sees to it that a turn doesn't end before it.
//
// A check that did not pass is not always an error. What GitHub really reports (runs of this repository):
//   no machine came   the job is "cancelled" after 15 minutes, with no runner and no steps, and the whole run "failure":
//                     "The job was not acquired by Runner of type hosted even after multiple attempts"
//   someone stopped it "The run was canceled by @name."
//   a newer run took its place "Canceling since a higher priority waiting request for … exists"
//   its time was up   "The job has exceeded the maximum execution time of 45m0s"
// The ones where nothing in the code can be wrong are run again once; what stops a second time is not waited for again.
import { waitLabel } from './waitplan.js';

// ---------------------------------------------------------------- one job
// Only GitHub's and GitLab's own sentences: what a test prints can be on a job too.
const REASONS = [
  ['billing', /recent account payments have failed|spending limit needs to be increased|ci_quota_exceeded/i],
  ['noRunner', /not acquired by Runner of type|no (?:enabled )?runners? (?:were )?online|stuck_or_timeout_failure|no_matching_runner/i],
  ['lostRunner', /runner(?::.{0,80})? (?:has )?lost communication with the server|runner has received a shutdown signal|runner_system_failure/i],
  ['service', /GitHub Actions has encountered an internal error|^api_failure$|scheduler_failure/i],
  ['person', /The run was cancell?ed by @?[^\s.]+/i],
  ['replaced', /higher priority waiting request|strategy configuration was cancell?ed because/i],
  ['timeLimit', /exceeded the maximum execution time|job_execution_timeout/i],
];
const FINE = new Set(['success', 'skipped', 'neutral', 'manual']);
// (GitLab's words beside GitHub's)
const STOPPED = new Set(['cancelled', 'canceled', 'stale']);
const secs = (a, b) => { if (!a || !b) return 0; const d = Date.parse(b) - Date.parse(a); return Number.isFinite(d) ? Math.max(0, Math.round(d / 1000)) : 0; };

// job: { name, status, conclusion, runner, steps: how many ran, failedStep, notes: [the reasons written on it], created, ended }.
// null: it passed (or was left out on purpose); else { kind, say }. kind 'error' is the only one that is about the code,
// 'follow' was stopped because of another job.
export function causeOf(job) {
  const end = String(job.conclusion || '').toLowerCase();
  if (FINE.has(end)) return null;
  const notes = (job.notes || []).map((n) => String(n || '').trim()).filter(Boolean);
  const hit = REASONS.map(([kind, re]) => ({ kind, say: notes.find((n) => re.test(n)) })).find((x) => x.say);
  const ran = !!job.failedStep || notes.some((n) => /^Process completed with exit code [1-9]/i.test(n));
  if (end === 'action_required') return { kind: 'approval', say: 'it waits until a person approves it' };
  if (end === 'timed_out') return { kind: 'timeLimit', say: hit?.say || 'its time limit was up' };
  if (!STOPPED.has(end)) {
    // A failure: the code's, unless it never got to run a step and the reason says why.
    if (hit && !ran && !['person', 'replaced'].includes(hit.kind)) return hit;
    if (hit?.kind === 'lostRunner') return hit;
    return { kind: 'error', say: notes[0] || '' };
  }
  if (hit) return hit;
  const noMachine = !job.runner && !job.steps;
  if (noMachine && secs(job.created, job.ended) >= 60) return { kind: 'noRunner', say: `no machine took it in ${waitLabel(secs(job.created, job.ended) * 1000)}` };
  if (noMachine) return { kind: 'follow', say: 'it needed a job that was stopped' };
  return { kind: 'unknown', say: notes[0] || 'no reason was given' };
}
// Nothing in the code can be behind these, so running it again once is worth it.
const AGAIN = new Set(['noRunner', 'lostRunner', 'service', 'unknown', 'timeLimit', 'replaced']);

// ---------------------------------------------------------------- all of them
// runs: [{ id, name, url, attempt, status, conclusion, jobs }], others: checks that are no runs [{ name, state, url,
// details }]. Everything that ended is judged. Returns { outcome, passed, total, errors, stopped }, each error and stop
// with its run: 'passed', 'failed' (an error), 'stopped' (no error; run it again) or 'unavailable' (it can't be had).
export function judgeCi({ runs = [], others = [], canRerun = true } = {}) {
  let passed = 0; let total = 0; const errors = []; const stopped = [];
  for (const run of runs) {
    const jobs = run.jobs || [];
    for (const job of jobs) {
      if (String(job.conclusion).toLowerCase() === 'skipped') continue; // (left out on purpose: no check)
      total++;
      const why = causeOf(job);
      if (!why) passed++;
      else if (why.kind === 'error') errors.push({ run, job, why });
      else stopped.push({ run, job, why });
    }
    // A run that ended badly with no job to blame: its workflow file could not be read, or it waits for an approval.
    if ((run.status && run.status !== 'completed') || jobs.some((j) => causeOf(j)) || FINE.has(String(run.conclusion || '').toLowerCase())) continue;
    const why = causeOf({ conclusion: run.conclusion, notes: run.notes, runner: jobs.length ? 'x' : '', steps: jobs.length });
    total++;
    if (!why) passed++;
    else (why.kind === 'error' ? errors : stopped).push({ run, job: { name: run.name, url: run.url }, why: why.kind === 'error' && !why.say ? { ...why, say: 'the run could not start: look at its workflow file' } : why });
  }
  for (const c of others) {
    total++;
    const st = String(c.state || '').toLowerCase();
    if (FINE.has(st)) passed++;
    else (STOPPED.has(st) ? stopped : errors).push({ run: null, job: { name: c.name, url: c.url }, why: { kind: STOPPED.has(st) ? 'unknown' : 'error', say: c.details || st } });
  }
  const main = stopped.filter((x) => x.why.kind !== 'follow');
  const list = main.length ? main : stopped;
  const outcome = errors.length ? 'failed' : !list.length ? 'passed'
    : canRerun && list.every((x) => x.run?.id && AGAIN.has(x.why.kind) && !(x.run.attempt > 1)) ? 'stopped' : 'unavailable';
  return { outcome, passed, total, errors, stopped: list };
}

// ---------------------------------------------------------------- the words
const short = (sha) => String(sha || '').slice(0, 7);
const WHAT = {
  noRunner: 'no machine came to run it', lostRunner: 'the machine that ran it was lost', service: 'the CI service itself had an error', person: 'a person stopped it',
  replaced: 'a newer run took its place', timeLimit: 'its time limit was up', billing: 'the account has a payment or spending limit problem', approval: 'a person has to approve it first',
  unknown: 'it was stopped', follow: 'it was stopped with the others', queue: 'it still waits for a machine',
};
const NEXT = {
  noRunner: 'run it again later with the link below (Re-run failed jobs), when machines are free again; githubstatus.com says when GitHub has a problem',
  lostRunner: 'run it again with the link below; a runner of their own has to be on and online',
  service: 'look at the CI service’s status page (githubstatus.com for GitHub) and run it again with the link below when it is well',
  person: 'run it again with the link below when they want the result',
  replaced: 'look at the newer run, or run this one again with the link below',
  timeLimit: 'look at the log for the step that took too long, then run it again with the link below or raise the limit in the workflow file',
  billing: 'fix the payment or the spending limit in the billing settings of the account, then run it again with the link below',
  approval: 'approve the run with the link below',
  unknown: 'open the link below, look at why it was stopped, and run it again',
  follow: 'run it again with the link below',
  queue: 'turn on the machine (the self-hosted runner) this job asks for; it starts by itself then',
};
const whatOf = (k) => (Object.hasOwn(WHAT, k) ? WHAT[k] : WHAT.unknown);
const nextOf = (k) => (Object.hasOwn(NEXT, k) ? NEXT[k] : NEXT.unknown);
const where = (x) => [x.job.id && `job_id ${x.job.id}`, x.run?.id && `run_id ${x.run.id}`, x.job.url || x.run?.url].filter(Boolean).join(', ');
const quoted = (s) => (s ? `: “${String(s).replace(/\s+/g, ' ').slice(0, 240)}”` : '');
const line = (x) => `- ${x.job.name}${x.job.failedStep ? `, step “${x.job.failedStep}”` : ''}${x.why.kind === 'error' ? ', failed' : `: ${whatOf(x.why.kind)}`}${quoted(x.why.say)} (${where(x)})`;
const names = (list) => [...new Set(list.map((x) => x.job.name))].slice(0, 6).join(', ');

export const CI_HEAD = 'CI result: ';
// What the model gets. s: judgeCi's answer, or { outcome: 'none' | 'running' | 'queue' | 'message' | 'user' | 'unreadable', … };
// waited: ms; tool: the tool's name; ask: the arguments that name what was waited for; logs: [{ name, text }].
export function ciText(s, { tool = 'github_checks', ask = {}, sha = '', waited = 0, logs = [] } = {}) {
  // on: which commit, and how long it took
  const on = `${sha ? ` on commit ${short(sha)}` : ''}${waited >= 1000 ? ` (waited ${waitLabel(waited)})` : ''}`;
  const call = (args) => `${tool} ${JSON.stringify(args)}`;
  const { repository } = ask; const repo = repository ? { repository } : {};
  const facts = (why, did, next, url) => `Do not wait or run it again. Finish your answer now, and tell the user in it, in their language:\n1. Why there is no CI result: ${why}.\n2. What you did: ${did}.\n3. What they should do now: ${next}.${url ? `\nLink: ${url}` : ''}`;
  if (s.outcome === 'passed') return `${CI_HEAD}PASSED${on}. ${s.total === 1 ? 'The only check' : `All ${s.total} checks`} passed. Say so in your answer.`;
  if (s.outcome === 'none') return `${CI_HEAD}NONE${on}. ${s.conflict ? 'The pull request has merge conflicts with its base branch, so its checks do not start. Resolve the conflicts, push, and wait again.' : 'No check started for this commit, so there is nothing to wait for.'}`;
  if (s.outcome === 'message') return `The user wrote a message, so the wait for CI stopped after ${waitLabel(waited)}. ${s.done} of ${s.total} checks are done so far. Read the message now and do what it says. Unless it says not to wait, wait again after that: ${call({ action: 'wait', ...ask })}.`;
  if (s.outcome === 'user') return `${CI_HEAD}NOT WAITED FOR. The user stopped the wait after ${waitLabel(waited)}, with ${s.done} of ${s.total} checks done. Do not wait again in this answer. Say that CI is still running${s.url ? ` (${s.url})` : ''}.`;
  if (s.outcome === 'failed') {
    const tails = logs.map((l) => `\nEnd of the log of ${l.name}:\n\`\`\`\n${l.text}\n\`\`\``).join('');
    return `${CI_HEAD}FAILED${on}. ${s.errors.length} of ${s.total} checks failed, ${s.passed} passed.
${s.errors.map(line).join('\n')}${s.stopped.length ? `\nStopped, not failed:\n${s.stopped.map(line).join('\n')}` : ''}${tails}
Find the cause first${s.errors?.[0]?.job?.id ? ` (more of a log: ${call({ action: 'job_logs', ...repo, job_id: s.errors[0].job.id })})` : ''}.
- Your changes caused it: fix it on this branch, run that test here, commit and push. Then wait for the new result.
- They did not (it fails without them too, or it only reports a job that was stopped): change no other code for it. Say in your answer what failed, why, and what the user can do.`;
  }
  const url = s.stopped?.[0]?.job.url || s.stopped?.[0]?.run?.url || s.url || '';
  if (s.outcome === 'stopped') {
    const ids = [...new Set(s.stopped.map((x) => x.run.id))];
    const slow = s.stopped.some((x) => x.why.kind === 'timeLimit');
    return `${CI_HEAD}STOPPED${on}, with no error in a check. ${s.passed} of ${s.total} checks passed.
${s.stopped.map(line).join('\n')}
Check that cause first${slow ? `: read the log of the one whose time was up (${call({ action: 'job_logs', ...repo, job_id: s.stopped.find((x) => x.why.kind === 'timeLimit').job.id || 0 })}). If your changes made it hang, fix that and push instead` : ''}. If it is not an error in the code, run it again, once: ${ids.map((id) => call({ action: 'rerun_failed', ...repo, run_id: id })).join(' and ')}. Then wait for the new result.`;
  }
  if (s.outcome === 'queue') return `${CI_HEAD}NOT AVAILABLE${on}.\n${facts(`${names(s.stopped)} has waited ${waitLabel(s.queuedMs)} for a machine${s.labels ? ` with the labels ${s.labels}` : ''}, and none came`, `waited ${waitLabel(waited)}; it was not run again, because it is still in the queue`, NEXT.queue, url)}`;
  if (s.outcome === 'running') return `${CI_HEAD}STILL RUNNING${on}. ${s.done} of ${s.total} checks are done.\n${facts(`CI is still running (${s.names || 'some checks'}) after ${waitLabel(waited)}`, `waited ${waitLabel(waited)}`, 'look at the link below when it is done, or ask you to look again', url)}`;
  if (s.outcome === 'unreadable') return `${CI_HEAD}NOT AVAILABLE${on}.\n${facts(`the checks could not be read (${String(s.error || '').slice(0, 300)})`, `tried for ${waitLabel(waited)}`, 'look at the checks on the website, and check the sign-in in Settings (or gh auth status)', url)}`;
  const stopped = s.stopped || [];
  const again = stopped.some((y) => y.run?.attempt > 1);
  const kinds = [...new Map(stopped.map((y) => [y.why.kind, y])).values()]; // one of each cause
  return `${CI_HEAD}NOT AVAILABLE${on}. ${s.passed} of ${s.total} checks passed.
${stopped.map(line).join('\n')}
${facts(`${names(stopped)} did not run to the end, and not because of an error in the code. ${kinds.map((y) => `${names(stopped.filter((z) => z.why.kind === y.why.kind))}: ${whatOf(y.why.kind)} (${String(y.why.say).slice(0, 160)})`).join('; ')}`, `waited for CI and looked at the cause${again ? `; it has been run again already (attempt ${Math.max(1, ...stopped.map((y) => y.run?.attempt || 1))}) and stopped again` : '; it was not run again, because that would not help'}`, kinds.map((y) => nextOf(y.why.kind)).slice(0, 2).join('; '), url)}`;
}

// ---------------------------------------------------------------- in a turn
export const isCiWait = (c) => (c?.name === 'github_checks' || c?.name === 'forge_checks') && String(c.args?.action || '').toLowerCase() === 'wait';
// The line under a push, a new pull request, a merge or a rerun: what to wait for, as the call that waits for it.
const MARK = /\[Comedy Harness: CI runs on this[^\n]*? call (github_checks|forge_checks) (\{[^\n]*?\})\. /g;
export const ciNote = (tool, ask) => `[Comedy Harness: CI runs on this. When your own changes are finished, call ${tool} ${JSON.stringify({ action: 'wait', ...ask })}. It waits for the result, so the user does not have to ask for it.]`;
const TASK_LOG = new Set(['manage_task', 'sleep_timer', 'monitor']); // they show a task's output, so the same line can come again
const MARKS = new Set(['run_command', 'github_prs', 'forge_prs', 'github_checks', 'forge_checks', ...TASK_LOG]);
function lastMark(log) {
  for (let i = log.length - 1; i >= 0; i--) {
    const c = log[i];
    if (c.pending || c.denied || !MARKS.has(c.name) || isCiWait(c)) continue;
    const m = [...String(c.content || '').matchAll(MARK)].at(-1); if (!m) continue;
    if (TASK_LOG.has(c.name) && log.slice(0, i).some((x) => String(x.content || '').includes(m[0]))) continue;
    try { const args = JSON.parse(m[2]); if (args.action === 'wait') return { at: i, call: { name: m[1], args } }; } catch { /* not ours */ }
  }
  return null;
}
// "Don't wait for CI", "no need to check the CI result", in the app's ten languages: a word for "not" and the word for
// waiting (at the end in Japanese and Korean) close to CI, in one part of a sentence. "Don't forget to wait" is no "not".
const FORGET = /\b(?:don['’]?t|do not|never) forget\b|nicht vergessen|vergiss(?: bitte)? nicht|no (?:te )?olvid\p{L}+|n['’]oubli\p{L}+ pas|jangan lupa|忘れ(?:ないで|ずに)|잊지\s*(?:마|말)\p{L}*|não (?:se )?esque\p{L}+|не забуд\p{L}+|(?:不要|别|別)忘(?:记|記|了)?/giu;
const NO_WAIT = /\b(?:don['’]?t|do not|no need to|without|never|stop|skip)\b[^.!?\n]{0,30}\b(?:wait(?:ing)?|check(?:ing)?|watch(?:ing)?)\b[^.!?\n]{0,30}\b(?:CI|checks|pipelines?|workflows?|(?:github )?actions)\b|\bskip (?:the )?CI\b/i;
const NO_WAIT_OTHER = (() => {
  const near = '[^.!?,;。！？、，\\n]{0,24}?'; const ci = '(?<![a-z\\d])CI(?![a-z\\d])'; const word = (x) => '(?<!\\p{L})(?:' + x + ')(?!\\p{L})';
  const pairs = [['nicht|ohne', 'warten?|abwarten|abzuwarten'], ['no|sin', 'esper(?:es|ar|e|en)'], ["n(?=['’])|ne|pas|sans", 'attend(?:s|ez|re)'], ['jangan|tidak|tak|gak|nggak|ga|tanpa|gausah', '(?:me)?n?unggu|tunggu'], ['não|nao|sem', 'esper(?:e|ar|es|em)'], ['не|без', 'жди|ждите|ждать|ожида(?:й|йте|ть|ния)']];
  const orders = pairs.flatMap(([no, wait]) => [[word(no), word(wait), ci], [word(no), ci, word(wait)], [ci, word(no), word(wait)]]);
  orders.push([word('warte|wartet|warten sie'), word('nicht'), ci], ['(?:不用|不要|不必|无需|不需要|别)', '等', ci], [ci, '(?:不用|不要|不必|无需|不需要|别)', '等']);
  for (const end of ['待(?:たない|たず|つ必要|たなく)', '기다(?:리지|릴\\s*필요)']) orders.push([ci, end]);
  return new RegExp(orders.map((o) => o.join(near)).join('|'), 'iu');
})();
export function noCiWait(text) { const t = String(text || '').replace(FORGET, ''); return NO_WAIT.test(t) || NO_WAIT_OTHER.test(t); }

// What a turn that is about to end still owes: { wait: call } (pushed, and nobody waited), { nudge } (stopped with no
// error, and not run again), { note: [text, …] } (it ends without a result, and the answer says nothing about it), or null.
// t.ciWaits and t.ciAgain keep the counts; said: the answer.
export function ciNext(log, t, { asked = '', said = '' } = {}) {
  const mark = lastMark(log); if (!mark || noCiWait(asked)) return null;
  if (log.some((c) => isCiWait(c) && String(c.content || '').startsWith(`${CI_HEAD}NOT WAITED`))) return null; // the user stopped a wait in this turn
  const at = log.findLastIndex((c, i) => i > mark.at && isCiWait(c) && !c.pending);
  if (at < 0) return (t.ciWaits || 0) < 8 ? { wait: mark.call } : null;
  const c = log[at]; const text = String(c.content || '');
  if (c.denied || (c.ok === false && !text.startsWith(CI_HEAD))) return null; // (said no to, or it could not look: its card says why)
  if (!text.startsWith(CI_HEAD)) return (t.ciWaits || 0) < 8 ? { wait: mark.call } : null; // the user wrote meanwhile
  const state = text.slice(CI_HEAD.length);
  if (/^STOPPED/.test(state) && !t.ciAgain && !log.slice(at + 1).some((x) => x.args?.action === 'rerun_failed')) {
    const calls = /run it again, once: (.+?)\. Then wait/.exec(state)?.[1] || '';
    return { nudge: `SYSTEM: CI was stopped without an error in a check, and it was not run again. Check the cause in the result above. If it is not an error in the code, call ${calls} now, then wait for the new result.` };
  }
  if (/^(?:PASSED|NONE|NOT WAITED)/.test(state) || /\bCI\b/.test(said)) return null;
  const url = /https?:\/\/[^\s),]+/.exec(state)?.[0] || '';
  return { note: [/^FAILED/.test(state) ? 'CI failed. See {0}' : /^STILL/.test(state) ? 'CI is still running. See {0}' : 'There is no CI result: it was stopped, and not by an error in the code. See {0}', url] };
}
