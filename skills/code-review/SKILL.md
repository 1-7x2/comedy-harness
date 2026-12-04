---
name: code-review
description: Review the current git diff, a branch, or a GitHub pull request for real bugs (logic errors, edge cases, race conditions, missing error handling, regressions) and report each with file, line, severity and a concrete fix, without editing anything.
autoinvoke: true
---

# Code review

Find the bugs that would hurt the user in production. A review is a report: **do not edit files** unless the user
asks you to apply the fixes afterwards.

## 1. Get the change

| Target | How |
|---|---|
| Uncommitted work | `run_command` `git status`, `git diff`, `git diff --staged` |
| A branch | `git diff main...my-branch` (three dots: only what the branch added); `git log --oneline main..my-branch` |
| A GitHub pull request | `github_prs` to read the PR, its changed files, diff and existing review comments (fallback: `gh pr diff 123`) |

If the diff is empty, say so and stop. If it is huge, list the files and review the riskiest first (core logic,
data handling, concurrency, auth), not generated files, lockfiles or snapshots.

## 2. Read around every hunk

A diff alone hides bugs. For each changed function:
- `read_file` the whole function plus its callers (`search_files` for the name) and the types it uses.
- Ask what the code assumed **before** the change and whether every caller still holds.
- Read the tests that cover it, if any. Note behavior with no test.

## 3. Hunt for these

- **Logic**: wrong condition or operator, inverted check, off-by-one, wrong variable, missing `return`/`break`/`await`.
- **Edge cases**: empty list or string, `null`/`undefined`, zero, negative, very large, unicode, duplicate keys,
  missing file, first run with no saved data.
- **Errors**: a promise that can reject with no handler, a `catch` that swallows the error, a resource (file,
  socket, process, timer, listener) not closed on the error path, partial writes.
- **Concurrency**: two requests racing on shared state, check-then-act, stale reads, missing locks, unawaited
  async work, events firing after teardown.
- **Regressions**: a renamed or removed field still used elsewhere, a changed default, a changed function
  signature with old callers, behavior other code depended on.
- **Contracts**: API responses, file formats, config keys, CLI flags that existing users rely on.
- **Platform**: Windows paths and line endings, case-sensitive file systems, shell quoting.

## 4. Verify before reporting

Every finding needs a concrete failing scenario: "with input X, line N does Y, so Z happens". If you cannot
build one, drop it or mark it as a question. When it is cheap, prove it: run the tests, or a one-line
`run_command` that triggers the bug. No style nitpicks, no "consider adding tests" filler.

## 5. Report

Most severe first. For each finding:

```
[high] src/cart.js:42 — total is computed before the discount is applied
Scenario: a cart with a 10% coupon charges full price.
Fix: move applyDiscount(items) above the sum on line 40.
```

Severity: **high** = wrong results, data loss, crash or security hole on a normal path; **medium** = breaks on
an edge case or error path; **low** = minor, unlikely or cosmetic-but-wrong.

End with one line: how many findings, and what you checked or could not check (for example "tests not run: no
test script"). If nothing real was found, say that plainly instead of inventing findings. Offer to apply the
fixes; for a PR, ask before posting review comments with `github_prs`.
