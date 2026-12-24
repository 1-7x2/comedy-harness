The goal is basically making harness that have everything that Claude Code or other harness have/can do. The main point of the harness is local first, could change later/soon if i change my mind. And err when making something Windows related basically also do it/do the closest thing possible in macOS & Linux version, so it feels like no difference for each OS. When creating a PR rename the branch naming style to fit the other existing one. And when a new feature or when something is added but not mentioned change the repo page/labels/README/markdown files/releases so it's up to date, do the opposite when something is removed where it's basically will not be mentioned/or be deleted. Create logs on Comedy Agent folder inside vault/notes after changing something.

## Rules for every change

- Before committing, run the checks for what you changed (`node --test scripts/checks/<name>.test.mjs`), `node scripts/i18n/build.mjs --check`, and `node --check` on changed `.js` files. Run the whole suite (`node --test scripts/checks`, about 8 minutes) before opening a pull request.
- Every text a person sees on screen is translated in the same change: add it to the end of `scripts/i18n/en.txt` with the next free number, add the same number to the nine other `scripts/i18n/*.txt` files, then run `node scripts/i18n/build.mjs`. Text only the models read (prompts, tool descriptions) stays English.
- **Read `scripts/i18n/text-rules.md` before you write or change a text on screen.** It explains how to decide, with examples: Title Case for names and buttons, sentence case for text that talks or explains, names with their own letters (CodeGraph, never codegraph), and only what is true. Check it with `node scripts/i18n/style.mjs`.
- Text and icons sit in the exact middle of their boxes, to the screen pixel at 125% scaling. Before any UI work, read "Exact centring on the screen-pixel grid" in `public/style.css`; measure with `scripts/pixel-audit/` (its README says how). A new page uses `public/center.js`.
- `README.md` and `docs/en/` have translations in `README.<code>.md` and `docs/<code>/` for the same 10 languages. Change every language together; `node --test scripts/checks/docs.test.mjs` checks them.
- Existing tests only grow: never change, skip or delete an existing test to make something pass.
- Always use labels on every PRs.
- Keep the change to what the task asks for. Don't reformat or rename unrelated code.
- Use Rust where it needs latency/latency matters.
- Remember Comedy Agent review are false positive, fact check it.

## The notes in the Obsidian vault

The project's folder there is `Claude, Gemini & Others Notes/Comedy Harness`.

- `important`: read this first. The project context, how the user likes to work, the text rules, the done list and the roadmap. Keep them up to date.
- `Logs`: one note per session, for looking something up. Write yours there when you are done.
- `Comedy Agent (GitHub bot)`: the logs about Comedy Agent.
- Never open a folder called `DO NOT READ`.
