<p align="center">
  <a href="../zh-CN/git.md">中文（简体）</a> |
  <a href="../en/git.md">English</a> |
  <a href="../fr/git.md">Français</a> |
  <a href="../de/git.md">Deutsch</a> |
  <a href="../id/git.md">Bahasa Indonesia</a> |
  <a href="../ja/git.md">日本語</a> |
  <a href="../ko/git.md">한국어</a> |
  <a href="../pt/git.md">Português</a> |
  <a href="../ru/git.md">Русский</a> |
  <a href="../es/git.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Environments, Git and GitHub

Where a chat works (a local folder, a Git worktree, SSH or WSL), and the Git and GitHub tools: branches, pull requests, issues, Actions and PR Watch.

**Contents:** [Environments: Local, Git Worktree, SSH and WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git and GitHub: branches, pull requests, issues, Actions and PR Watch](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [The AI's own branch, tests and pull requests](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Environments: Local, Git Worktree, SSH and WSL

Named places the AI works in, each with its own variables and setup script (`lib/environments.js`, `lib/wsl.js`). They are kept in `settings.json`.

- **Four kinds.** **Local** (a folder on your PC), **Git Worktree** (a Git repository, with a base branch and a branch prefix, `comedy/` by default), **SSH** (host, user, port, key file and remote folder, the same as an SSH folder: `ssh://user@host/path`) and **WSL** (a distribution and a Linux folder: `wsl://<distro>/path`). In a WSL folder, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` and `run_command` run inside the distribution through `wsl.exe`; other tools need a folder on Windows.
- **Found for you.** `discover` lists the host aliases in `~/.ssh/config` (and the files it `Include`s; only read, never changed), the installed WSL distributions (`wsl --list --verbose`, without the ones Docker Desktop and Rancher Desktop keep for themselves), and the folder's Git branch, default branch and remote.
- **Variables.** `KEY=value` pairs for an environment go along when the chat's folder is that environment's folder: to `run_command` on your PC, in WSL and over SSH (there as `export` lines in front of each command), to preview servers, and to its setup script. Names must be letters, digits and `_`. Sandboxed commands never get them.
- **Setup scripts.** Each environment can have one; it runs in the environment (PowerShell on Windows, the shell over SSH and in WSL) and stops after 5 minutes. Without one, `.comedy/setup.ps1`, `.comedy/setup.cmd` or `.comedy/setup.sh` in the folder is used.
- **Test** checks that it is ready: the folder exists (for a worktree, a repository with at least one commit), or `uname` and `pwd` answer over SSH or in WSL.
- Each environment also keeps an internet setting and a default permission (both "Same as Settings" unless changed). They are saved with it; the default permission becomes the chat's permission when you pick the environment with **Use Here** (below), and otherwise the chat's own permission and Settings decide what the AI may do.
- **Safe by default.** Listing, discovering and testing don't ask (except in Ask every time); creating, changing or deleting an environment, running its setup script, or adding a folder asks first, except in Turbo. In the Sandbox preset commands don't run in SSH or WSL folders, since they can't be kept inside the folder there. A container whose image isn’t on your PC yet asks before it is downloaded, in Turbo, too.
- **Extra Folders.** `manage_environment` with `add_dir` adds a folder to the chat, like **+ → Add Folder**: the AI may read it without asking each time (writing there still asks).
- **More Folders in one environment.** A Local or Git Worktree environment can keep up to 20 more folders besides its main one (**More Folders → Add Folder** when editing it, or `folders` in `manage_environment`). **Use Here** adds them all to the chat, the same as **+ → Add Folder**.
- **Pins.** **Pin** on an environment's card keeps it at the very top of the Environments list (and of `manage_environment list`), marked with a pin. Editing it keeps the pin; **Unpin** takes it off.
- **In the app:** the sidebar's **Environments** button, the **Environments** chip on the composer (it shows the chat's environment, and `+n` for extra folders), **Environments…** in the folder menu, the checkout menu and the title menu (right-click the chat title or the folder chip), or `/env`. **Use Here** applies one to the chat: its folder becomes the chat's working folder, a Git Worktree environment sets the Git Worktree checkout mode (the others Local Checkout), and a default permission other than "Same as Settings" becomes the chat's permission.
- **Also:** ask the AI ("add a WSL environment for Ubuntu in ~/app"), which uses `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). Terminal CLI: `comedy env` lists them, `comedy env discover`, `comedy env test <name or id>`, and `/env` (`/env discover`) in the REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git and GitHub: branches, pull requests, issues, Actions and PR Watch

The Files pane's Git box and the GitHub window (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Anything that changes GitHub, pushes, or throws work away asks first.

- **GitHub CLI (`gh`) by default, optional in Settings.** By default (**Use GitHub CLI (gh) by default** in **Settings → Models & Keys**), Comedy Harness authenticates GitHub tools (`gh auth token`, kept in memory and never exposed to the page) and GitHub HTTPS `git push` / `git pull` / `git clone` (via `gh auth git-credential`, including commands run by the AI in `run_command`) through GitHub CLI. It detects `gh` even in standard Windows install folders before a shell restart. If `gh` is not installed or signed in yet, Comedy Harness displays a copyable, OS-specific setup tutorial (on Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git`, and `auth status`). GitHub CLI is optional: turn it off in **Settings → Models & Keys** or in the GitHub window to use a personal access token (sealed on your PC), `GITHUB_TOKEN` / `GH_TOKEN`, or Git's own credentials instead.
- **Branches.** The branch switcher switches (a branch that is only on `origin` is checked out to follow it), creates, deletes (force-deleting unmerged work asks again) and merges the latest default branch from `origin` into the current one.
- **Stage All** and **Unstage All** beside the two lists (files in a merge conflict are left out), and Ctrl+Enter in the message commits. While Git works the buttons wait, so a second click never commits twice.
- **Stashes**: save (untracked files too), look inside file by file, **Apply** (bring the changes back and keep the stash), pop and drop. The branch menu at the message box has a search and **All Branches…**.
- **Merge Conflicts**: a bar lists the files in conflict, with **Ask AI to Resolve** (keep what both sides meant, remove the markers, stage the files) and **Abort Merge**.
- **Review notes on the diff.** Leave a note on any line of a file's diff ("What should the AI change on this line?"); **Send to AI** sends them all as one review of your uncommitted changes.
- **The GitHub window, four tabs:**
  - **Pull Requests**: list, search and filter (mine, review requested), create, check out; details with checks, comments, reviews and review threads (resolve them); merge (squash, merge or rebase), auto-merge, draft ↔ ready, approve, request changes or comment, comments on single lines.
  - **Issues**: list, read, create, comment, close and reopen.
  - **Actions**: workflow runs with their jobs and failed steps, the job log (or **Ask AI to Fix** with the log attached), **Rerun Failed Jobs**.
  - **Repos**: your repositories, searchable, and **Clone** (optionally added as a project).
- **What the AI can do there without cloning:** read the files, code and commits of a repository (`github_code`), see, write and publish releases (`github_releases`), look at what is waiting for you (`github_inbox`), and make or fork a repository. `forge_code`, `forge_releases` and `forge_inbox` do the same on GitLab, Gitea, Forgejo and Codeberg. In Plan Mode it only looks.
- **The PR pill.** When the chat's branch has a pull request, the top bar shows a live pill: `#number`, a status dot (checks passing, failing or running, merged, closed) and, when the pull request is watched, an eye (or a bolt with Auto-fix CI on). Hover for its title and status; click it to open that pull request in the GitHub window. It follows branch switches, and is not shown for SSH or WSL folders or in narrow windows.
- **PR Watch.** In a pull request's details, **Watch PR** checks it every minute while Comedy Harness runs (one watched pull request per chat); `/autofix-pr [number]` starts one with Auto-fix CI on. When checks fail, new review comments arrive, the branch gets merge conflicts, all checks pass, or the pull request is merged or closed, the watch records it and the desktop app shows a notification. While a watch is active the app picks up these events every 15 seconds. A merged or closed pull request ends the watch, and so does deleting the chat.
  - **Auto-Fix CI**: when checks fail, review comments arrive or conflicts appear, the app sends a fix prompt into the watched chat by itself (queued if a reply is still running): the failing checks with the end of the failing job's log, the unresolved review comments with file and line, or the conflict to resolve, and the AI fixes, tests, commits and pushes. Without Auto-fix the event is only a notice. The AI can also read the watch with `github_watch_pr` (`status`) and follow the `autofix-pr` guide.
  - **Auto-Archive**: when the pull request is merged or closed, the chat is unpinned and marked archived (it stays in the sidebar for now; there is no archive view yet).
- **The AI's tools**, for every model:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, with `auto_fix` and `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  The repository is the folder's `origin` (or `repository: "owner/repo"`). Reading never asks (except in Ask every time). Anything that changes GitHub, a clone, or a watch with `auto_fix` asks first, except in Turbo. The `git-github` guide explains them.
- **Terminal CLI:** `comedy pr` (open pull requests; `comedy pr closed` or `all`), `comedy pr status`, `comedy pr <number>`; in the REPL `/pr`, `/branch` (list, or `/branch <name>` to switch) and `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## The AI's own branch, tests and pull requests

Comedy Harness holds every model to these rules in code, in the app and the CLI (`lib/gitflow.js`, `lib/testgate.js`):

- **Never on main.** Before the AI's first change in a repository that is on its main branch, it gets a new branch, named from your request in the style of your other branches. Uncommitted changes come along. If another branch is checked out, it stays there. Say "work directly on main" and it changes files there in this chat until you ask for a branch; "commit it to main" counts for that message only. Or turn the rule off in **Settings → General**.
- **Rename it any time.** The branch shows in the message box: click it to rename it or to switch to another one. Before a push or a pull request, the AI has to give it a fitting name itself (`rename_branch`).
- **The full test suite first.** `git commit` and pull requests wait until the whole suite (`npm test`, `pytest`, `cargo test`…) has passed on exactly this content. A single test file, or a run from before the last change, doesn't count. When it fails for another reason, the AI asks you, and "commit anyway" lets it through.
- **Then it asks you.** After a job that changed a repository with a remote: open a pull request, only commit, or not now.
- **Then it waits for CI.** After a push, a pull request or a merge, the AI waits for the checks before it finishes, without being asked, on GitHub, GitLab and Gitea. The row above the message box says how many are done; **Stop Waiting**, a message from you or "don't wait for CI" ends the wait, and so does an hour. A failed check comes with the end of its log. When a check was stopped without an error, for example because no macOS machine ever came, the AI looks at the cause and runs it again once. If it stops again, or a person stopped it, the answer says why there is no result, what the AI did and what you can do now. A project without CI isn't waited for (`lib/ciwait.js`, `public/ciresult.js`).

Your own commits and pushes are never held back.

---

← [Hidden plugins](plugins.md) · [All pages](README.md) · [Permissions and safety](permissions.md) →
