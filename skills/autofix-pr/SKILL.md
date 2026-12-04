---
name: autofix-pr
description: Get a GitHub pull request green - diagnose failing CI checks from job logs, resolve merge conflicts, and address review comments with minimal fixes, verified locally, then commit, push and reply (github_prs, github_checks, github_watch_pr).
autoinvoke: true
---

# Autofix a pull request

Fix what blocks the PR, nothing more. Every fix is small, reproduced first, and verified before it is pushed.

## 1. Get the state

1. `github_prs` for the PR: branch names, mergeable state, changed files, review comments and threads.
2. `github_checks` for its CI checks. For each failed one, read the **failed job's log**: find the first real
   error, not the last line (later errors are often fallout).
3. Locally: `git status` (must be clean; if not, ask before touching it), `git fetch`, then check out the PR's
   head branch and `git pull` so you work on exactly what CI ran.

Make a short `todo_write` list: one item per failing check, conflict and unresolved comment.

## 2. Failing checks

1. Classify: **test failure**, **lint/format/type error**, **build error**, **flaky / infrastructure**
   (network timeout, runner out of disk, cancelled).
2. Reproduce locally with the same command the workflow runs (read `.github/workflows/*.yml`). Same Node /
   Python version if it matters.
3. Fix the cause in the code under test. Follow honest-testing: never skip, delete or weaken a test to pass CI.
   If the test itself is wrong, say why and ask.
4. Lint / format failures: run the project's formatter on **only the changed files**.
5. Flaky or infrastructure only: do not change code. Say so, and offer to re-run the failed jobs.
6. Run the failing command again locally, then the full test suite.

## 3. Merge conflicts

1. `git fetch origin` then `git merge origin/<base>` (a merge needs no force-push; rebase only if the repo
   clearly uses rebase and the user agrees).
2. For each conflicted file, read both sides and the base branch's recent commits for that file. Keep both
   intents; do not just pick "ours" or "theirs".
3. If the intents truly clash (both changed the same behavior differently), stop and ask with `ask_user`.
4. No conflict markers left (`search_files` for `<<<<<<<`), then build and test.

## 4. Review comments

For each unresolved comment:
- Read the comment and the code at its line. Make the requested change if it is correct and in scope.
- If you disagree, or it asks for a larger redesign, do not change code: draft a short reply explaining why
  and let the user decide.
- Keep a note of what changed for each comment (file:line and commit).

## 5. Commit, push, reply

- Stage only the files you fixed. One focused commit per kind of fix, message like
  `Fix flaky date parsing in invoice test` (match the repo's style).
- Push to the PR's own branch. **Never** force-push, never push to `main` / the base branch, and ask first if
  the branch belongs to someone else (a fork) or the user did not ask you to push.
- Reply to each addressed review comment with `github_prs`: what changed and the commit (`Fixed in a1b2c3d:
  now returns early on empty input`). Do not resolve threads where you only replied with a disagreement.

## 6. Watch

`github_watch_pr` to follow the new CI run. When checks finish, read any new failures and go back to step 2.
Stop after two rounds on the same failure and report instead of guessing.

## Report

Per item: the problem, the root cause, the fix (file:line, commit), and the local and CI result. List anything
left for the user: disputed comments, flaky jobs, conflicts that needed a decision.
