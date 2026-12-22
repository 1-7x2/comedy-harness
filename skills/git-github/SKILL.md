---
name: git-github
description: Work with git and GitHub safely (git through run_command; the built-in github_prs, github_issues, github_checks, github_watch_pr and github_repos tools, or the gh CLI, for pull requests, issues and CI; rename_branch to name the branch the harness made; manage_environment for worktrees), asking before anything that changes a remote.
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

Each tool's own description lists its exact actions. By default, Comedy Harness uses **GitHub CLI (`gh`)** for both the `github_*` tools and `git push` / `git pull` / `git clone` against GitHub (it automatically injects `gh auth git-credential`). If `gh` is not installed or not signed in, stop and give the user the setup tutorial for their OS — never ask for or type a token:

- **Windows (PowerShell):**
  1. `winget install --id GitHub.cli`
  2. `& "C:\Program Files\GitHub CLI\gh.exe" auth login` (choose GitHub.com → HTTPS → Yes → Login with a web browser; the full path works immediately without restarting PowerShell)
  3. `& "C:\Program Files\GitHub CLI\gh.exe" auth setup-git`
  4. `& "C:\Program Files\GitHub CLI\gh.exe" auth status`
- **macOS:** `brew install gh`, then `gh auth login` and `gh auth setup-git`.
- **Linux:** `sudo apt install gh` (or your package manager / https://cli.github.com), then `gh auth login` and `gh auth setup-git`.

Mention that GitHub CLI is **optional**: if the user prefers a Personal Access Token or Git's own credentials, they can turn off **Use GitHub CLI (`gh`) by default** in **Settings → Models & Keys** (or in the GitHub window). For a risky branch experiment, a worktree environment keeps the user's checkout untouched.

## Look first

- `git status` and `git diff` (and `git diff --staged`) before any commit.
- `git log --oneline -15` to see recent history and the commit message style.
- `git branch --show-current` and `git remote -v` to know where you are.
- For GitHub, check `github_prs` (`action: "status"`) or `gh auth status` once. If GitHub CLI is missing or not signed in, stop and show the OS setup tutorial above (and note it is optional in Settings → Models & Keys): never ask for or type a token.

## Safe by default

Do these freely: status, diff, log, show, blame, branch listing, reading PRs, issues, checks and job logs (`github_*` read actions, `gh issue list/view`, `gh pr list/view/diff`, `gh run list/view`), and `github_watch_pr`.

**Ask the user first** (with `ask_user`) before anything that changes history or a remote, and say exactly what will happen:
- `git push` (any kind; when the user's own message asked for this push, that is the yes: don't ask again), and never `--force` unless they say the word;
- `git commit --amend`, `git rebase`, `git reset --hard`, `git clean`, deleting branches;
- creating, merging or closing PRs and issues, posting comments or reviews, re-running workflows (`github_*` write actions, `gh pr create/merge/close`, `gh issue create/close/comment`, `gh release`).

`git clone`, `git pull` and `git fetch` download code, so Download Guard asks the user first: that is expected.

## Branches (the harness enforces this in code)

- When you change files in a repository that is on its default branch (main/master…), Comedy Harness makes a new
  branch for you before the first write, named from the user's words in the repo's own branch style. The tool result
  says so (`meta.branch`). You do not need to make the branch yourself; uncommitted changes come along.
- Before a push or a pull request, a branch the harness made must be renamed with `rename_branch` to a proper name
  in the repo's style. Call `rename_branch` without `name` to see the current branch, the repo's style with
  examples, and a suggestion. `git push`, `gh pr create`, `glab mr create` and `github_prs`/`forge_prs` create are
  refused until it is named. Renaming a pushed branch needs the user's OK (the old name stays on the remote, and an
  open PR for it closes on GitHub).
- Opening a PR from the default branch, and pushing the default branch, are refused unless the user's own words
  allowed it ("commit it to main", "no new branch").
- **When the user tells you to work on main, do it.** "Make the changes on main directly", "work on main" or "no new
  branch" (in any language) holds for the whole chat, until they ask for a branch: change files, commit and push on
  main itself, make no branch and no pull request, and don't ask again whether main is fine. "Commit it to main" or
  "push it to main" is a yes for that message. If a work branch was made before, `git switch main` first, and merge
  it in when its work belongs on main. The tests still have to pass before a commit, and main is never force-pushed.
- At the end of a job that changed a repo with a remote, the user is asked whether to open a pull request; their
  choice comes back as the next instruction. Follow it exactly.

## Commits

- Commit only when the user asked for it. Stage only the files that belong to the change (`git add path/to/file`), not `git add -A` blindly.
- Run the FULL test suite first and make it pass (`npm test`, `pytest`, `cargo test`… whatever the project uses).
  Comedy Harness refuses `git commit` and PR creation until a full green run covers the current tree; a narrowed run
  (one file, `-k`, `--grep`) does not count. A long suite: start it with `manage_task` and wait with `sleep_timer`.
  If failures are not from your work, ask the user with `ask_user` whether to commit anyway.
- Message: a summary line under 72 characters in the repository's style, a blank line, then what changed and why.
- Never commit secrets (`.env`, keys, tokens). If one is in the diff, stop and tell the user.

## Pull requests

After pushing the branch (with the user's OK), create it with `github_prs` (or `gh pr create --title "…" --body "…" --base main`). The body says what changed, why, and how it was tested. Share the PR link from the result. To review one, use the code-review or security-review guide; to get a red PR green, use autofix-pr.

## When something fails

Read the exact error. Failing CI: `github_checks` shows the failed job's log. Merge conflicts: show the conflicting files and ask how to resolve them rather than picking a side silently. Authentication errors: give the user the GitHub CLI setup tutorial (`winget install --id GitHub.cli` and `& "C:\Program Files\GitHub CLI\gh.exe" auth login` on Windows, or `gh auth login` on macOS/Linux) and remind them GitHub CLI can also be turned off in Settings → Models & Keys.
