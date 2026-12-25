# Contributing to Comedy Harness

Thanks for helping. Comedy Harness is a local-first AI agent harness: everything should work on this PC first, and a feature built for Windows gets the closest thing on macOS and Linux too, so it feels the same on every OS.

## Issues

Open an issue with one of the forms:

- **Bug report**: what happened, what you expected, the steps, your OS, and the app's version or commit.
- **Feature request**: the problem first, then the idea.
- **Comedy Agent task**: for the maintainer. A small, well-scoped change that Comedy Agent turns into a pull request (see below).

Labels sort the issues. `area/...` says which part of the app it's about, `platform/...` which OS, and `status/...` or `needs info` where it stands. You don't need to set them yourself. Labels that make the automation act (`comedy-agent/implement`, `claude/implement`, `release/minor`, `release/major`, `no auto-fix`, `no review`, `spam`, `needs info`, `pending close`, `contributor`) can only be set by maintainers: the Triage workflow takes them off again when anyone else sets them, also when an issue form adds one.

Security problems go through the private form instead: see [SECURITY.md](SECURITY.md).

## Pull requests

1. Make a branch with a short kebab-case name that says what it's about (`sidebar-scroll-fix`, not `patch-1`).
2. Keep the change to what the issue asks for. No unrelated reformatting or renaming.
3. Run the checks below before you push.
4. Open the pull request and fill in the template. **Build setups** builds the setups for Windows, macOS and Linux (and runs the full test suite across all three systems on merges to `main` and on big pull requests), while **Comedy Agent review** starts immediately with fast deterministic checks, a review by a model and a second check of everything found. Its summary comment says what was confirmed and what was left out, and why. Both need to be green. A pull request from a fork waits for the maintainer first: they let its builds run, and start its review. On a branch of this repository, **auto-fix** then fixes what they found (see below).

### Checks

```bash
node --test scripts/checks          # every unit check
node scripts/i18n/build.mjs --check # the translation packs
node scripts/i18n/missing.mjs       # texts on screen that are not translated yet
node --check server.js              # a quick syntax check (any changed .js file)
```

A few loops are written in Rust and built into `public/fast.wasm`. You need Rust only to change something in `rust/`: see [rust/README.md](rust/README.md).

### Try your change

Package the app from your copy and open it from the `dist` folder: `npm ci`, then `npm run package` (Windows), `npm run package:mac` or `npm run package:linux`. It uses the same chats and settings as an installed Comedy Harness; set `COMEDY_DATA` to an empty folder to keep yours out of it.

### Rules that always apply

- **Every on-screen text is translated in the same change.** The app is in 10 languages: Chinese (Simplified), English, French, German, Indonesian, Japanese, Korean, Portuguese, Russian and Spanish. A new button, label, tooltip, toast or error goes at the end of `scripts/i18n/en.txt` with the next free number, with the same number in all nine other files in `scripts/i18n/`. Text written only for the models (prompts, tool descriptions) stays English. How a text is written (capitals, full stops, one word for one thing) is in `scripts/i18n/text-rules.md`, and `node scripts/i18n/style.mjs` checks it.
- **The README and docs come in the same 10 languages.** `README.md` and `docs/en/` are the English; `README.<code>.md` and `docs/<code>/` are the translations. Change them together. A new tool changes the number on the README's badge: `node scripts/docs/tools.mjs` writes it. `node --test scripts/checks/docs.test.mjs` checks that every language has the same pages, anchors, links and code.
- **The guide on the web shows the real app** ([1-7x2.github.io/comedy-harness](https://1-7x2.github.io/comedy-harness/), in `docs/guide/`). Changed something it shows or says? The words are in `scripts/guide/texts/`, one file per language: change them together, then `node scripts/guide/shots.mjs all` takes the pictures again and `node scripts/guide/build.mjs` makes the pages. What is merged into `main` is online a minute later.
- **Existing tests only grow.** Add new test cases; don't change, skip or delete existing ones to make something pass.
- **Edit files, don't rewrite them.** Small, surgical changes are easier to review.
- **Windows, macOS and Linux.** Something new on one OS needs its closest equivalent on the other two.

## Comedy Agent tasks: from an issue to a pull request

The repository runs **Comedy Agent** in GitHub Actions (`.github/workflows/comedy-agent.yml` and `.github/workflows/comedy-agent-review.yml`) with deterministic static checks and the models picked in its app: models on the runner's PC, or those of a provider you saved an API key for. Only people with write access to the repository can start it.

- **Switch which model reviews or fixes**: open the Comedy Agent app (`scripts/comedy-agent/launch.cmd` on Windows, `launch.command` on macOS, `launch.sh` on Linux, or `npm run agent:app` from the repo root) and click a model. Strata's are listed as `strata/<model>`, also while Strata is stopped.
- **Who can reach it**: the app answers only its own page on your PC (`127.0.0.1`), no other computer and no other website. The runner is your PC too, and this repository is public, so three things keep other people's jobs off it: GitHub runs nothing from a fork before the maintainer allows it (Settings → Actions → General, "Require approval for all external contributors"), the workflows never send a fork's pull request or a stranger's comment there by themselves, and a lock on the PC itself refuses such a job whatever its workflow says (`scripts/comedy-agent/job-gate.js`, set up by `npm run agent:service`; the app's **GitHub Setup** shows whether it is on). To review a pull request from a fork: **Actions** → **Comedy Agent review** → **Run workflow**, with its number.
- **Use a cloud model with your own API key**: in the app, **Settings** → **API Keys**, pick a provider (the same list as Comedy Harness, or your own OpenAI-style server), paste the key and press **Save & Check**; or run `node scripts/comedy-agent/cli.mjs keys add <provider>`, which asks for the key without showing it. Its models are then listed as `cloud/<provider>/<model>`. A cloud model only runs for the roles you set to it, and the code a review or fix reads is sent to that provider. Keys are in `~/.comedy-agent/keys.json`: on Windows encrypted for this PC, so the `LocalSystem` runner service can use them too; on macOS and Linux in a file only your account can read. A key is never put in the page, the logs, GitHub or the environment of the checks Comedy Agent runs. If the key is missing, a model on this PC does the work and the summary says so (`scripts/comedy-agent/keys.mjs`, `cloud.mjs`).
- **Strata background auto-start**: when you install or sync the self-hosted runner service (`npm run agent:service`, `update.bat`, the app's **Settings** or **GitHub Setup** tab, or `node scripts/comedy-agent/cli.mjs strata install-service`), Comedy Agent registers a hidden per-user background auto-start task for your saved Strata profile so Strata starts automatically after reboot without launching it by hand — a Scheduled Task (`Comedy Agent Strata`, `AtLogOn` + on-demand wake from the `LocalSystem` runner service) on Windows, a `LaunchAgent` (`com.comedy-agent.strata`) on macOS, or a `systemd --user` service (`comedy-agent-strata.service`, with XDG autostart fallback) on Linux. If Strata stops later, reviews and fixes still wake it automatically and wait for the model to load (`scripts/comedy-agent/strata.mjs`).
- **Give any model a username & manage every Comedy Agent setting in the app**: click **@ Username** (or click an existing `@username` badge) on any model card, use the **Model Usernames** section at the top of **Settings** (works for both online and offline Strata models), or run `node scripts/comedy-agent/cli.mjs username <model> <name>`. Reviews, comments, commits and pull requests on GitHub then show that name (like `comedy-4b`) instead of the model's full name; two models can't share a username, and clearing it restores the full name. **Settings** also exposes every Comedy Agent setting in one place: model server addresses, Strata profile, boot auto-start & wait timeout, review mode, auto-fix, reviewer repo tools, thinking mode, context window, temperature, request timeout, bot identity, GitHub variable sync/clear, Control App port, and custom runner folder (`~/.comedy-agent/config.json`).
- **Turn an issue into a pull request**: open a **Comedy Agent task** issue, or add the `comedy-agent/implement` label to any issue. Comedy Agent reads the issue, makes the change on an `issue-<number>-...` branch, runs the checks, and opens a pull request that closes the issue. The builds and the review then run on it like on any other pull request.
- **Ask for changes**: comment `@comedy-agent` and what you want on the pull request (or on a line of its diff). Comedy Agent pushes the fix to the same branch with `Co-authored-by` attribution.
- **Ask a question**: comment `@comedy-agent` on an issue or pull request.
- **Auto-fix** (on by default, in `.github/workflows/comedy-agent-review.yml`): when a build or a check fails, or the review confirms a problem, Comedy Agent fixes it on the pull request's branch and pushes, and the builds run again. With a small model (about 5B or less), a problem the model confirmed is only fixed after a second look at its exact line confirms it again; the summary names the ones it leaves for you. A comment says what it did, or why it changed nothing. It stops after three pushes in a row. Add the label `no auto-fix` to turn it off for a pull request, or switch **Auto-fix** off in the Comedy Agent app to turn it off everywhere. Both also stop one that is already working, and then nothing is pushed. Pull requests from forks are not touched.
- **No review at all**: add the label `no review`, and Comedy Agent leaves the pull request alone: no checks, no review, no auto-fix. Its check then shows as skipped, so it doesn't hold the pull request up. It works at any time: a review that is running stops, and one that failed no longer counts. Take the label off and it reviews again.

Comedy Agent follows [CLAUDE.md](CLAUDE.md), and the review also follows [REVIEW.md](REVIEW.md), both as they are on `main`, so a pull request can't loosen its own review. A good Comedy Agent task names the files or area to work in, what must not change, and how to tell it's done.

**Claude Code** (`.github/workflows/claude.yml`) also remains available for maintainers via `@claude` mentions and the `claude/implement` label (only **Claude Code Review** was replaced by **Comedy Agent review**).

## Releases

Every merge to `main` makes a release with all setups attached, under the next version number (1.0.4, then 1.0.5). Put the label `release/minor` or `release/major` on the pull request for a bigger jump. The release waits for the tests on Windows, macOS and Linux, and on a pull request the same job checks that everything a release needs gets built.

The GitHub Actions in `.github/workflows/` are pinned to exact commits. Dependabot opens one pull request a month with newer ones. An issue labelled `needs info` is closed after 14 quiet days, and a maintainer's `spam` label closes and locks an issue or pull request.

The full test suite runs across Windows, Linux and macOS on merges to `main`, tags, manual runs, and big pull requests (blocking any release if a new failure appears). A pull request counts as big when it changes a lot of app code, rewires the core files, or spans many app-code files (`scripts/release/big-change.mjs` decides; docs-only, translation-only, Comedy Agent-only and small-fix pull requests stay small). A manual run (`gh workflow run build.yml --ref <branch>`) shows its result on the branch's newest commit, and so on its pull request, as **Full checks**. Small pull requests run fast translation/syntax checks and **Comedy Agent review** immediately without waiting on the full Windows test matrix.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
