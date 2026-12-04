---
name: git-github
description: Work with git and GitHub safely (git through run_command; the built-in github_prs, github_issues, github_checks, github_watch_pr and github_repos tools, or the gh CLI, for pull requests, issues and CI; manage_environment for worktrees), asking before anything that changes a remote.
autoinvoke: true
---

# Git and GitHub

Use `git` through `run_command` in the working folder. For GitHub, prefer the built-in tools below; fall back to
the GitHub CLI `gh` when they are not available.

## Built-in GitHub tools

| Tool | For |
|---|---|
| `github_prs` | list, view, diff, create, update, merge pull requests; read and reply to review comments |
| `github_issues` | list, view, create, update and comment on issues |
| `github_checks` | CI status of a PR or branch, workflow runs, the logs of a failed job, re-running failed jobs |
| `github_watch_pr` | watch one PR in this chat: get told when checks fail or pass, reviews arrive, or it merges |
| `github_repos` | find and list repositories you can access |
| `manage_environment` | list, pick or create a named environment: the local folder, an isolated git worktree, SSH or WSL |

Each tool's own description lists its exact actions. They use the GitHub token from Settings, `GITHUB_TOKEN` /
`GH_TOKEN`, or a signed-in `gh`; if none is set up, say so and stop (never ask for or type a token). For a risky branch experiment, a worktree environment keeps the user's
checkout untouched.

## Look first

- `git status` and `git diff` (and `git diff --staged`) before any commit.
- `git log --oneline -15` to see recent history and the commit message style.
- `git branch --show-current` and `git remote -v` to know where you are.
- For GitHub, check `gh auth status` once. If gh is missing or not signed in, say so and stop: never ask for or type a token.

## Safe by default

Do these freely: status, diff, log, show, blame, branch listing, reading PRs, issues, checks and job logs (`github_*` read actions, `gh issue list/view`, `gh pr list/view/diff`, `gh run list/view`), and `github_watch_pr`.

**Ask the user first** (with `ask_user`) before anything that changes history or a remote, and say exactly what will happen:
- `git push` (any kind), and never `--force` unless they say the word;
- `git commit --amend`, `git rebase`, `git reset --hard`, `git clean`, deleting branches;
- creating, merging or closing PRs and issues, posting comments or reviews, re-running workflows (`github_*` write actions, `gh pr create/merge/close`, `gh issue create/close/comment`, `gh release`).

`git clone`, `git pull` and `git fetch` download code, so Download Guard asks the user first: that is expected.

## Commits

- Commit only when the user asked for it. Stage only the files that belong to the change (`git add path/to/file`), not `git add -A` blindly.
- Message: a summary line under 72 characters in the repository's style, a blank line, then what changed and why.
- Never commit secrets (`.env`, keys, tokens). If one is in the diff, stop and tell the user.

## Pull requests

After pushing the branch (with the user's OK), create it with `github_prs` (or `gh pr create --title "…" --body "…" --base main`). The body says what changed, why, and how it was tested. Share the PR link from the result. To review one, use the code-review or security-review guide; to get a red PR green, use autofix-pr.

## When something fails

Read the exact error. Failing CI: `github_checks` shows the failed job's log. Merge conflicts: show the conflicting files and ask how to resolve them rather than picking a side silently. Authentication errors: tell the user to sign in to GitHub in Settings or run `gh auth login` themselves.
