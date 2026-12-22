---
name: verify
description: Prove a code change works end to end before saying it is done (tests and linters, start the app or dev server, exercise the exact changed flow in the browser or CLI, check console and server errors) and report the evidence honestly.
autoinvoke: true
---

# Verify

"Done" means you saw it work. Tests passing is the start, not the proof: run the real thing and exercise the
**exact flow that changed**.

## 1. Know what to prove

Write down, in one or two lines, the behavior the change should produce ("clicking Save with an empty title
shows an error and does not save"). Include one edge case. That is your checklist.

## 2. Static checks

- Run the project's tests: look in `package.json` scripts, `Makefile`, `pyproject.toml`, `Cargo.toml`, README.
- Run the linter / type checker if there is one (`npm run lint`, `tsc --noEmit`, `ruff check`, `go vet`).
- Read failures and fix the cause. Never weaken a test to get green (see honest-testing).

## 3. Run it for real

**Web app or site**
1. `preview_server` starts the dev server (`action: "list"` shows the configured and detected ones; it reuses a running
   one). Not there? Use `run_command`; it moves a server to the background and prints its address.
2. `web_interact` with `snapshot` to see the page structure, then drive the changed flow with `click` and
   `fill`. Take a `screenshot` when the change is visual.
3. After each step check `console` (errors, warnings) and `network` (failed or 4xx/5xx
   requests, wrong payloads). Check `preview_server` `action: "logs"` for server-side errors.
4. Check the result is really there: the new text, the saved record after a reload, the updated count.
   `evaluate` can read app state when the UI does not show it.

**API / server**: start it, then `web_fetch` or `run_command` `curl -s -i` each changed route, including one bad
input. Check status codes and response bodies, then the server log.

**CLI / script / library**: run the command with realistic input, check output and `[exit code]`; run one failing
case and check the error message. For a library, a 3-line script that imports and calls the changed function.

**Desktop / Electron**: start it with `run_command` and check its log; say plainly which parts you could not see.

## 4. Edge cases

Run at least one: empty input, invalid input, a reload, a second run (saved state), the error path. If the
change touched layout, `web_interact` `resize` to mobile and check nothing overflows.

## 5. Clean up

Stop servers you started (`preview_server` `action: "stop"`, or `manage_task` kill) unless the user wants to keep using them; then
tell them the address.

## 6. Report

```
Verified:
- npm test: 48 passed, 0 failed
- Started dev server at http://127.0.0.1:5173; filled the form with an empty title, clicked Save:
  "Title is required" shown, no POST sent (network), console clean.
Not verified:
- Email sending (needs SMTP credentials).
```

Only claim what you observed. If a check failed or could not run, say so with the error. Never write "should
work" in place of evidence.
