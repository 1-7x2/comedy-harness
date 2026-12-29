# Review rules

Comedy Agent review (`.github/workflows/comedy-agent-review.yml`) reads `REVIEW.md` and `CLAUDE.md` as they are on `main`, so a pull request can't loosen the rules it is reviewed by. Change them in their own small pull request.

These rules count like `CLAUDE.md` rules for every changed file. Flag a finding only when the diff clearly breaks one of them.

## Always flag

1. **Rules and CI.** Any change to `CLAUDE.md`, `REVIEW.md`, `.claude/`, `.github/workflows/` or `.github/ISSUE_TEMPLATE/`. Say what changed, so the maintainer can check that no safeguard was loosened.
2. **Translations.** New or changed text that a person sees on screen (in `public/`, `electron/`, or what `cli.js` prints for people) that isn't added to the end of `scripts/i18n/en.txt` with the same line number in all nine other `scripts/i18n/*.txt` files. A change to `README.md` or `docs/en/` that isn't made in the other nine languages too (`README.<code>.md`, `docs/<code>/`). Text only the models read (prompts, tool descriptions) stays English and is fine.
3. **Windows, macOS and Linux.** A feature added or changed for one OS without its closest equivalent on the other two, where the feature can exist there.
4. **Tests.** An existing test changed, removed, skipped (`.skip`, `.only`, `xit`, `if (false)`) or loosened. A new code path or bug fix without a test, when one is practical.
5. **Approvals and safety.** An action that should ask first and no longer does (commands, file writes outside the allowed folders, downloads, browser actions, computer use, MCP tools); text from a web page, file, tool result or MCP server treated as an instruction; API keys or tokens sent anywhere but their own provider, or written into exports, logs or the page; the local server or a bridge reachable from other sites, other machines or other users.
6. **Errors and clean-up.** An error swallowed on a path that matters (an empty `catch`, an ignored exit code, a silent fallback); a spawned process, temp file, lock or watcher that isn't cleaned up on error, timeout or Stop.
7. **Determinism.** Output that changes from run to run where it shouldn't: unseeded randomness, wall-clock time leaking into saved data or tests, `Map`/`Set` or file-listing order deciding what gets written.

## Evidence

Every finding names the file, the function, and the concrete way it goes wrong (the input or state, and what happens). No speculative warnings.

## Don't flag

- formatting, whitespace, naming or style
- problems that were already there and that the pull request doesn't touch
- the built translation packs `public/i18n/*.json` (they are made from `scripts/i18n/*.txt`)
