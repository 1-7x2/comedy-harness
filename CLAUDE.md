# Comedy Harness

An AI agent harness that can do what Claude Code and the other harnesses can do: a desktop app, a browser version, a terminal (`comedy`) and Comedy Chat, an Android app for chats, for local models and cloud providers. **Local first** (that can change later). No accounts: whatever can be exported can be imported again.

- **Every system the same.** Something made for Windows gets the same on macOS and Linux, or the closest thing there is, so nobody notices a difference.
- **The app and the terminal the same.** What works in the window works in `cli.js` too. What only the window can do is listed with its reason in `public/toolparity.js`; `cli-like-app.test.mjs` and `tool-parity.test.mjs` look for it. The vault note `CLI` shows both side by side: keep it current.
- **A bug in Comedy Chat is a bug in Comedy Harness, too.** Both are the same page, so what breaks on the phone is probably broken in the window and the terminal as well, and the other way round. Look there and fix it in all of them, in the same pull request.
- **Comedy Chat shows nothing that only a PC has:** no key names, folders, editors, projects or other PC words. What differs on a phone is decided in `public/phone.js`, and what a PC does with keys and a mouse has its easy way in `public/phoneways.js`; `comedy-chat-no-pc-things.test.mjs` reads every screen, `comedy-chat-states.test.mjs` the states nobody opens (writing, errors, no internet, a chat from a PC), and `comedy-chat-told.test.mjs` all that the AI is told there, and calls every tool: a new one has its words for a phone in `public/phonetools.js`.
- **Every model the same.** A feature has to work with small local models (gemma4:e4b is the bar) and with every provider, not with one.
- **Every place that names a feature is up to date.** New: README, `docs/`, changelog, labels. Removed: it is gone from there too.

## Where things are

| | |
|---|---|
| `server.js`, `lib/`, `lib/routes/` | the local server and the agent's tools. It runs inside the desktop app, so nothing in it may stand still: no `spawnSync` for another program, use `lib/ask.js` |
| `public/` | the page (no build step), and what page, server and terminal share: `turnloop.js` (one turn), `commands.js` (every "/" command), `coretools.js` (what models read about a tool) |
| `cli.js`, `lib/cli/`, `lib/cli-ui.js` | the terminal. `callApi` in `server.js` calls the window's own routes from there, so both keep the same rules |
| `electron/` | the desktop shell |
| `android/`, `public/phone.js`, `public/phone.css` | Comedy Chat: the same `server.js` and `public/` inside an Android app (`android/README.md`). `node android/dev.mjs` plays the phone on a PC |
| `rust/` | the few loops where the calculating itself takes the time, built into `public/fast.wasm` (in the repository) |
| `lib/localsearch.js`, `lib/searchsources.js`, `lib/passages.js` | the built-in web search; `public/searchlimits.js` how many results an answer brings in |
| `scripts/checks/` | the tests. `scripts/i18n/` the texts. `scripts/comedy-agent/` the review bot |

No packages at runtime: Node's own modules only.

## Rules for every change

- **Do what was asked, no more.** Fix bugs you find on the way and say so; don't reformat, rename or restyle anything else.
- **Checks:** before a commit the ones for what you changed (`node --test scripts/checks/<name>.test.mjs`), `node scripts/i18n/build.mjs --check`, and `node --check` on changed `.js` files. Before a pull request the whole suite (`node --test scripts/checks`), quickest in three parts at once. For a small follow-up, ask whether to skip it and write that in the pull request.
- **Existing tests only grow:** never change, skip or delete one to make something pass. A new test has to fail on the code before.
- **A check that fails only on GitHub** is read and fixed: the reason stands in the log, and it is often a real bug of macOS or Linux. There is no list of checks that may fail there (there was one, and it hid 17 bugs).
- **Tests and trials never touch the real thing:** set `COMEDY_DATA`, `COMEDY_OUTPUT_DIR`, `COMEDY_OBSIDIAN_DATA_BASE`, `COMEDY_CODETOOLS_AUTO=0`, `COMEDY_LSP_AUTO=0`, `COMEDY_ENGINE_AUTO=0`, `COMEDY_BRIDGE_AUTO=0`, `COMEDY_IDE_AUTO=0` and `COMEDY_NO_REVEAL=1`; `COMEDY_SEARCH_SOURCES=off` keeps the web search offline. Ask before you download anything, with its name and size.
- **Every text a person sees is in ten languages, in the same change:** add it to the end of `scripts/i18n/en.txt` with the next free number and to the nine other files, then `node scripts/i18n/build.mjs` and `node scripts/i18n/style.mjs`. Read `scripts/i18n/text-rules.md` first. The terminal and what only models read stay English.
- **Docs too:** `README.md` and `docs/en/` have the same nine translations (`docs.test.mjs`). Whoever reads on GitHub or in the guide may not have the app yet: write “local” or “your PC” there, never “this PC” (`scripts/i18n/text-rules.md`, 6). `docs/*/commands.md` comes from `node scripts/docs/commands.mjs`. When a photographed screen looks different, take the guide's pictures again (`scripts/guide/shots.mjs`, then `build.mjs`).
- **Exact middle:** text and icons sit in the middle of their boxes, to the screen pixel at 125% scaling. Read "Exact centring on the screen-pixel grid" in `public/style.css` first, measure with `scripts/pixel-audit/`, and look at a real enlarged picture. A new page uses `public/center.js`.
- **Look:** dark gray and the pink-red accent. No yellow, blue or glow, no colored emoji in the app's own interface.
- **Rust where speed matters and measuring shows it wins** (`rust/README.md`): each function has a twin in JavaScript with the same answer to the last byte, and a change goes into both.
- **Export All and Import All belong to every new feature, in Comedy Harness and in Comedy Chat.** What it keeps (a setting, a file, something the page or Android keeps by itself) goes along in the same pull request, in all four directions: PC to PC, phone to phone, and between the two, so that what a chat shows is there on the other side. What stays behind stands with its reason in `export-all-complete.test.mjs`; `export-all-both-ways.test.mjs` tries the four directions. New words in the two windows need their phone version (`PHONE_WORDS` in `public/phone.js`).
- **A new file in the data folder** belongs in `lib/everything.js` (Export All) when it is the user's, and in `CHAT_PARTS` or `REMADE_PARTS` of `lib/setup/uninstall.js`. A new setting belongs in `lib/cli/settings.js`.
- **Whatever starts a browser** passes `ONE_PROCESS` (`lib/shot.js`), and a robot check is never worked around.

## Pull requests

- Rename the branch before the first push: short words with dashes for the topic, like `your-browser-remove-and-setting-highlight`. The title is a plain sentence that says what you get.
- Always set labels (`gh label list`). Add `no review` when you have run the whole suite and read the change again yourself.
- The user merges. Every merge makes a release by itself, so no version is raised by hand; only `extension/manifest.json` goes up when `extension/` changes.
- Comedy Agent's review is often wrong: check each finding in the code before you act on it. Auto-fix stays off unless the user turns it on.

## The notes in the Obsidian vault

The project's folder there is `Claude, Gemini & Others Notes/Comedy Harness`.

- `Important`: read this first. The project context, how the user likes to work, the text rules, the CLI note, known problems, the done list and the roadmap. Keep them up to date.
- `Logs`: one note per session. Write yours there when you are done, and add it to the top of `All Sessions, Newest First`.
- `Comedy Agent (GitHub bot)`: only what is about Comedy Agent.
- Never open a folder called `DO NOT READ`.
