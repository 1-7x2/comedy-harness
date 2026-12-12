# Contributing to Comedy Harness

Thanks for helping. Comedy Harness is a local-first AI agent harness: everything should work on this PC first, and a feature built for Windows gets the closest thing on macOS and Linux too, so it feels the same on every OS.

## Issues

Open an issue with one of the forms:

- **Bug report**: what happened, what you expected, the steps, your OS, and the app's version or commit.
- **Feature request**: the problem first, then the idea.
- **Claude task**: for the maintainer. A small, well-scoped change that Claude turns into a pull request by itself (see below).

Labels sort the issues. `area/...` says which part of the app it's about, `platform/...` which OS, and `status/...` or `needs info` where it stands. You don't need to set them yourself. Labels that make the automation act (`claude/implement`, `release/minor`, `release/major`, `no-auto-fix`, `spam`, `needs info`, `pending close`, `contributor`) can only be set by maintainers: the Triage workflow takes them off again when anyone else sets them, also when an issue form adds one.

Security problems go through the private form instead: see [SECURITY.md](SECURITY.md).

## Pull requests

1. Make a branch with a short kebab-case name that says what it's about (`sidebar-scroll-fix`, not `patch-1`).
2. Keep the change to what the issue asks for. No unrelated reformatting or renaming.
3. Run the checks below before you push.
4. Open the pull request and fill in the template. **Build setups** runs every check (on Windows) and builds the setups for Windows, macOS and Linux, and **Claude Code Review** reviews the change once that passes: four reviewers with their own subjects, then a second check of everything they found. Its summary comment says what was confirmed and what was left out, and why. Both need to be green. On a branch of this repository, **auto-fix** then fixes what they found (see below).

### Checks

```bash
node --test scripts/checks          # every unit check
node scripts/i18n/build.mjs --check # the translation packs
node --check server.js              # a quick syntax check (any changed .js file)
```

### Rules that always apply

- **Every on-screen text is translated in the same change.** The app is in 10 languages: Chinese (Simplified), English, French, German, Indonesian, Japanese, Korean, Portuguese, Russian and Spanish. A new button, label, tooltip, toast or error goes at the end of `scripts/i18n/en.txt` with the next free number, with the same number in all nine other files in `scripts/i18n/`. Text written only for the models (prompts, tool descriptions) stays English.
- **The README and docs come in the same 10 languages.** `README.md` and `docs/en/` are the English; `README.<code>.md` and `docs/<code>/` are the translations. Change them together. `node --test scripts/checks/docs.test.mjs` checks that every language has the same pages, anchors, links and code.
- **Existing tests only grow.** Add new test cases; don't change, skip or delete existing ones to make something pass.
- **Edit files, don't rewrite them.** Small, surgical changes are easier to review.
- **Windows, macOS and Linux.** Something new on one OS needs its closest equivalent on the other two.

## Claude tasks: from an issue to a pull request

The repository runs Claude Code in GitHub Actions (`.github/workflows/claude.yml`). Only people with write access to the repository can start it.

- **Turn an issue into a pull request**: open a **Claude task** issue, or add the `claude/implement` label to any issue. Claude reads the issue, makes the change on an `issue-<number>-...` branch, runs the checks, and opens a pull request that closes the issue. The builds and the review then run on it like on any other pull request.
- **Ask for changes**: comment `@claude` and what you want on the pull request (or on a line of its diff). Claude pushes the fix to the same branch.
- **Ask a question**: comment `@claude` on an issue or pull request.
- **Auto-fix** (on by default, in `.github/workflows/claude-code-review.yml`): when a build or a check fails, or the review confirms a problem, Claude fixes it on the pull request's branch and pushes, and the builds run again. A comment says what it did, or why it changed nothing. It stops after three pushes in a row. Add the label `no-auto-fix` to turn it off for a pull request. Pull requests from forks are not touched.

Claude follows [CLAUDE.md](CLAUDE.md), and the review also follows [REVIEW.md](REVIEW.md), both as they are on `main`, so a pull request can't loosen its own review. A good Claude task names the files or area to work in, what must not change, and how to tell it's done.

## Releases

Every merge to `main` makes a release with all setups attached, under the next version number (1.0.4, then 1.0.5). Put the label `release/minor` or `release/major` on the pull request for a bigger jump. The release waits for the tests on Windows, macOS and Linux, and on a pull request the same job checks that everything a release needs gets built.

The GitHub Actions in `.github/workflows/` are pinned to exact commits. Dependabot opens one pull request a month with newer ones. An issue labelled `needs info` is closed after 14 quiet days, and a maintainer's `spam` label closes and locks an issue or pull request.

The checks were written on Windows, so Windows runs them on every pull request and a failure there stops the merge and the release. Linux and macOS run them after a merge and list what fails there in the run summary.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
