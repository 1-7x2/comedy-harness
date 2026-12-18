The goal is basically making harness that have everything that Claude Code or other harness have/can do. The main point of the harness is local first, could change later/soon if i change my mind. And err when making something Windows related basically also do it/do the closest thing possible in macOS & Linux version, so it feels like no difference for each OS. When creating a PR rename the branch naming style to fit the other existing one. And when a new feature or when something is added but not mentioned change the repo page/labels/README/markdown files/releases so it's up to date, do the opposite when something is removed where it's basically will not be mentioned/or be deleted. Create logs on ComedyAgent folder inside vault/notes after changing something.

## Rules for every change

- Before committing, run the checks for what you changed (`node --test scripts/checks/<name>.test.mjs`), `node scripts/i18n/build.mjs --check`, and `node --check` on changed `.js` files. Run the whole suite (`node --test scripts/checks`, about 8 minutes) before opening a pull request.
- Every text a person sees on screen is translated in the same change: add it to the end of `scripts/i18n/en.txt` with the next free number, add the same number to the nine other `scripts/i18n/*.txt` files, then run `node scripts/i18n/build.mjs`. Text only the models read (prompts, tool descriptions) stays English.
- Every text on screen follows `scripts/i18n/text-rules.md`, in every language: Title Case for names and buttons, sentence case for text that talks or explains. Check it with `node scripts/i18n/style.mjs`.
- `README.md` and `docs/en/` have translations in `README.<code>.md` and `docs/<code>/` for the same 10 languages. Change every language together; `node --test scripts/checks/docs.test.mjs` checks them.
- Existing tests only grow: never change, skip or delete an existing test to make something pass.
- Keep the change to what the task asks for. Don't reformat or rename unrelated code.
