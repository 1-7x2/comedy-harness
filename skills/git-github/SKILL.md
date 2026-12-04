---
name: git-github
description: Work with git and GitHub safely through run_command (status, diffs, branches, commits, the gh CLI for issues and pull requests), asking before anything that changes a remote.
autoinvoke: true
---

# Git and GitHub

Use `git` and the GitHub CLI `gh` through `run_command` in the working folder.

## Look first

- `git status` and `git diff` (and `git diff --staged`) before any commit.
- `git log --oneline -15` to see recent history and the commit message style.
- `git branch --show-current` and `git remote -v` to know where you are.
- For GitHub, check `gh auth status` once. If gh is missing or not signed in, say so and stop: never ask for or type a token.

## Safe by default

Do these freely: status, diff, log, show, blame, branch listing, `gh issue list/view`, `gh pr list/view/diff`, `gh run list/view`.

**Ask the user first** (with `ask_user`) before anything that changes history or a remote, and say exactly what will happen:
- `git push` (any kind), and never `--force` unless they say the word;
- `git commit --amend`, `git rebase`, `git reset --hard`, `git clean`, deleting branches;
- `gh pr create/merge/close`, `gh issue create/close/comment`, `gh release`.

`git clone`, `git pull` and `git fetch` download code, so Download Guard asks the user first: that is expected.

## Commits

- Commit only when the user asked for it. Stage only the files that belong to the change (`git add path/to/file`), not `git add -A` blindly.
- Message: a summary line under 72 characters in the repository's style, a blank line, then what changed and why.
- Never commit secrets (`.env`, keys, tokens). If one is in the diff, stop and tell the user.

## Pull requests

`gh pr create --title "…" --body "…" --base main` after pushing the branch (with the user's OK). The body says what changed, why, and how it was tested. Share the PR link from gh's output.

## When something fails

Read the exact error. Merge conflicts: show the conflicting files and ask how to resolve them rather than picking a side silently. Authentication errors: tell the user to run `gh auth login` themselves.
