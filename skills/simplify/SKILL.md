---
name: simplify
description: Clean up recently changed code (duplicated logic, dead code, needless abstractions, deep nesting, avoidable performance waste) with small, safe edit_file changes, then re-run the tests to prove behavior is unchanged.
autoinvoke: true
---

# Simplify

Make the recent change smaller and clearer **without changing what it does**. This is a quality pass, not a bug
hunt (use the code-review guide for that) and not a rewrite.

## 1. Pick the scope

- `run_command` `git diff --stat` and `git diff` (plus `git diff main...HEAD` on a branch) to see what changed.
- Only touch code in that diff, and code it duplicates elsewhere. Leave untouched files alone.
- Run the tests **first** (`npm test`, `pytest`, `go test ./...`, whatever the project uses) and note the
  result. If they already fail, say so and do not "simplify" on top of a red suite without asking.

## 2. Look for

| Smell | Simpler form |
|---|---|
| Same 3+ lines in several places | one small helper, or reuse an existing one (`search_files` first) |
| Code that cannot run: after `return`, unused variables, imports, params, functions | delete it |
| Commented-out old code | delete it (git keeps history) |
| A class, wrapper or factory used once that only forwards calls | inline it |
| `if` inside `if` inside `if` | early returns / guard clauses |
| `if (x) return true; else return false;` | `return x;` |
| Long `if/else if` chains on one value | a lookup table or `switch` |
| Manual loops rebuilding what the standard library does | `map`, `filter`, `some`, `Object.entries`, `Set` |
| Work repeated inside a loop (same regex compiled, same file read, same query) | hoist it out once |
| `await` in a loop over independent items | `Promise.all` (only if order and rate limits allow) |
| Re-implementing a helper the project already has | call the existing one |

## 3. Rules for each edit

- One idea per edit, with `edit_file` (or `multi_edit` for several spots in one file). Follow the
  surgical-edits guide: copy `old_string` exactly, keep the file's style.
- Do not change public names, exported APIs, file formats, error messages other code matches on, or log text
  tests look for.
- Do not change behavior on edge cases: `null`, empty input, error paths, ordering, async timing. If a cleanup
  might, skip it and mention it instead.
- Do not add dependencies. Do not reformat whole files. Do not touch tests (honest-testing applies).
- Prefer deleting code to adding code. If a "simplification" makes the diff bigger, it probably is not one.

## 4. Verify

1. Re-run the same test command and compare with step 1: same passes, no new failures.
2. Run the linter or type checker if the project has one (`npm run lint`, `tsc --noEmit`, `ruff`).
3. If something breaks, undo that one edit rather than patching around it.
4. With no tests at all, keep edits extra small and run the changed code once (see run-and-verify).

## 5. Report

A short list of what you simplified, each with file and line ("src/api.js:30-58: merged two copies of the
retry loop into `withRetry`"), lines removed vs. added, and the test result before and after. List anything
you deliberately left alone and why.
