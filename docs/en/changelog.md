<p align="center">
  <a href="../zh-CN/changelog.md">中文（简体）</a> |
  <a href="../en/changelog.md">English</a> |
  <a href="../fr/changelog.md">Français</a> |
  <a href="../de/changelog.md">Deutsch</a> |
  <a href="../id/changelog.md">Bahasa Indonesia</a> |
  <a href="../ja/changelog.md">日本語</a> |
  <a href="../ko/changelog.md">한국어</a> |
  <a href="../pt/changelog.md">Português</a> |
  <a href="../ru/changelog.md">Русский</a> |
  <a href="../es/changelog.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# What's new and history

The newest rounds of features, how Comedy Harness was built, and what came over from Local AI Studio.

**On this page:** [New in December 2026: Code Mode, IDEs over ACP, the offline note, the Update button, environment pins](#new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins) · [New in this round](#new-in-this-round) · [How it was built](#how-it-was-built) · [From Local AI Studio](#from-local-ai-studio)

<a id="new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins"></a>

## New in December 2026: Code Mode, IDEs over ACP, the offline note, the Update button, environment pins

- **Code Mode, the Anthropic way** (`lib/codemode.js`, `lib/coderun.js`, `lib/coderun-host.mjs`, the `code-mode` guide). It follows Anthropic's [Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp) and Pi's codemode. In `run_code`, every tool is a function in a read-only tree, `servers/<server>/<tool>.js` (MCP servers, REA, and the app's own tools under `builtin`). The code lists servers, finds tools with `searchTools(query, detail)` and reads only the definitions it needs, instead of loading every schema up front. MCP and REA answers come back as objects, so the code filters them, and only what it logs or returns reaches the model. `workspace/` keeps files between runs, `skills/<name>/` keeps reusable functions (`importSkill`), one set per project in Comedy Harness's data folder. **Hide personal data in code mode** (Settings → Permissions, off by default): emails, phone numbers, card numbers, IBANs and SSNs reach the model as `[EMAIL_1]`-style tokens, and a token in a later tool call becomes the real value again, so the data moves between tools without the model seeing it.
- **IDEs connect over ACP** (`lib/acp.js`, `lib/ideconnect.js`, Settings → General → IDE connection, `comedy setup-ide`). Comedy Harness is an [Agent Client Protocol](https://agentclientprotocol.com) agent (`comedy acp`, JSON-RPC over stdio, protocol version 1): an IDE starts it and gets the same agent, models, chats, modes (Agent, Plan, Chat, Goal, Boost), plans and approvals, with diffs for edits. Chats made in an IDE show in the app's sidebar, and `session/load` reopens them. The IDE's model picker lists every model Comedy Harness has (recently used first, then Ollama, then each provider's), next to the thinking level and the mode, and changing any of them keeps the chat going; T3 Code keeps the first 256, and any other can be typed in there as a custom model (`openrouter:…`, `ollama:…`). The desktop app registers itself at start with every IDE it finds: Zed, JetBrains IDEs, Windsurf, T3 Code (it notices within seconds, no restart), every Obsidian vault (one without the **Agent Client** plugin gets **Install plugin…**: it downloads the plugin from GitHub, about 1 MB, asked every time, turns it on in that vault and connects; restart Obsidian after, and when it asks whether you trust the vault’s author, trust it so the plugin runs), and the VS Code family (VS Code, Cursor, Antigravity, Kiro, Trae, VSCodium; they need the **ACP Client** extension, which is a download, so it is asked every time). Each IDE's settings file gets a `.comedy-backup` copy first, other settings in it are left alone, and **Disconnect** takes the entry out again. **Keep Comedy Harness connected to the IDEs on this PC** in Settings → General turns the start-up check off. Not over ACP yet: pictures in prompts, and MCP servers the IDE passes in. The agent runs on this PC's Node.js and the source folder's `cli.js`.
- **What won't work offline** (`public/offline.js`, `lib/netcheck.js`). With no internet or no Wi-Fi, a short note shows above the message box: "You're offline. Some things won't work until you're back online." **What won't work** lists them (cloud models, web search and pages, GitHub, Your browser on websites, online MCP servers, downloads and installs, SSH folders, automations on cloud models) and what still works. It shows only while offline, and goes away by itself when the internet is back. The CLI shows "offline" in its banner, and `/offline` lists the same things. `public/offline.js` is the one list; the Obsidian Done List mirrors it under "Needs internet vs works offline".
- **The Update button** (`lib/selfupdate.js`, `GET /api/self-update`, Settings → General → Check for updates). Left of Focus mode, in the accent color. It shows only when GitHub has a newer release than this copy **and** every check on that release passed; changes on `main` that aren't released yet, a check that still runs or one that failed show no button. Clicking it says how many changes there are, then runs `update.bat pull relaunch` in its own window: Comedy Harness closes, gets that release, rebuilds and opens again. A packaged app finds its source folder next to it (`build/version.json` records the commit it was built from, written by `scripts/stamp-version.mjs`). It doesn't run on another branch or with uncommitted changes, and says why.
- **Environment pins and more folders**: see Environments above.
- **Chess against your model** (`public/chess/`, `public/chessview.js`). Type `/chess`, or ask any model for a game: a board opens in the chat. Pick a time (no timer, bullet, blitz or rapid; 10 minutes by default) and White, Black or random, then play the chat's model by clicking or dragging pieces. Comedy Harness keeps the official rules (check, castling, en passant, promotion, every kind of draw), so the model can never make an illegal move or claim a win that is not on the board; it waits for your move and plays to win unless you ask it to go easy. When you talk about chess, the model offers a board once. **End match** stops the game; Take back, Hint, Rematch and the game as PGN are there too.
- **Dice, coins and chess are tools** (`roll_dice`, `flip_coin`, `start_chess`). The model decides when to call them, so "again" or "one more" after a roll rolls the same dice again; with small models the harness does it by itself.
- **Open the app from your browser** (`extension/popup.js`, `lib/bridgehost.mjs`). The Comedy Harness Bridge extension's button → **Open app** brings Comedy Harness to the front, starts it where it last ran when it is closed, or opens the browser version's page. Settings → Your browser… sets it up in a few clicks: **Set up in Chrome** (or Edge, Brave, Vivaldi) copies the folder and opens that browser's extensions page, and the dialog turns green when the extension connects. After an app update the extension reloads itself.
- **Fixed along the way**: folders added with `/add-dir` were sometimes missing from a chat's folder list (the `addedFolders` helper skipped the chat's own list).

<a id="new-in-this-round"></a>

## New in this round

- **Your own browser** (Settings → Your browser…; `extension/`, `lib/userbrowser.js`, `lib/bridgehost.mjs`). The Comedy Harness Bridge extension (load it unpacked in Chrome, Edge, Brave or Vivaldi) lets the AI use the browser where you are signed in with the `user_browser` tool: list tabs, open, read (text and numbered elements), click, type, scroll, take a screenshot, run JavaScript in a page. Every call asks you, even in Turbo unless you allow it for the chat; it never types into password fields, and its toolbar button pauses it. **Set up** writes a small helper (run by Node.js) and registers it only with the browsers this PC has (your user's registry keys, no admin); **Remove** takes it all back. `comedy browser setup|status|remove`.
- **End-to-end tests in plain words** (`lib/e2e.js`, the `run_e2e` tool, `/e2e`, `comedy test`, the e2e-tests guide). Specs are `.comedy/tests/<name>.test.md` with steps like `- open /login`, `- type "ada@example.com" into "Email"`, `- click "Sign in"`, `- see "Welcome"`. They run in a headless Chrome or Edge with a throwaway profile, one fresh context per test, and the network is fenced to this PC (anything else is refused and listed); a failed step gives the reason and a screenshot.
- **SSH folders** (folder menu → SSH folder…; `lib/remote.js`). A project can be `user@host:/path` on another computer: list, read, write, edit, search and run commands work there over this PC's own ssh and your keys, under the same approval rules (Sandbox refuses commands there, since it can't keep them in). When ssh needs a password, a passphrase or a yes for a new host, the question comes up in the app (or the CLI, typed hidden) and the answer is not kept. The Terms pane opens an ssh session in the folder. `comedy run --dir ssh://user@host/path …` works too.
- **The operating system sandbox and secrets in commands**: see Permissions above.
- **Artifacts**: charts (Chart.js), sortable tables (Grid.js), slide decks with a presenter, versions of each artifact (‹ v2 of 3 ›), a small runtime for HTML artifacts (`window.comedy.store`, asking the AI after your OK, a comment for the AI), **Open as app** / **Present** in a window of its own, **Save as PDF**, pictures in replies, and **Save as…** Word / PDF / Markdown on any reply.
- **Terminals and Git**: real terminals in the Terms pane (node-pty, installed when you ask), colors in command output; the Files pane's Git box with unified and side-by-side diffs, staging per file and per hunk, commits with a message written by the AI, pull/push, and GitHub pull requests (list, details with checks and comments, comment, create, check out).
- **Desktop**: tray, a Quick Entry box on a global shortcut, `comedy://` links, start at login, notifications with Open, the taskbar badge, update checks from your own feed, a chat in a window of its own, find in page (Ctrl+F), the Browser tab's live tabs shared with the AI (element picker, console and network logs), and `screen_capture` (asks every time; Comedy Harness minimises itself for it).
- **Skills, plugins and mods**: skills with allowed tools, model, forked runs, path hints, hooks and `!command` lines (`/skill-doctor`); plugins from a folder, zip, git, npm or a marketplace (commands, skills, agents, hooks, MCP servers, `.mcpb` bundles, evals); mods that add a status line, panes, commands and tool checks, each in a locked-down worker.
- **Tools**: the `lsp` tool (TypeScript and Python language servers: errors, definitions, references, renames), code mode (`run_code` and saved workflows), ripgrep when it is there, a chat index and a file index, a support bundle and a crash log.

<a id="how-it-was-built"></a>

## How it was built

The feature set was mapped by reverse engineering the installed **DeepSeek Harness 0.2.2-rc.3** and **Ollama app 0.40.16** with REA (static analysis only). All code here is original. No code, branding or assets were copied from either app.

The memory rules in `public/memory.js` follow how Google's Gemini agent handles memory, mapped with REA from the installed **Antigravity** language server (static strings only): memories record who you are and how you want help rather than what you asked about, they keep their source and get updated instead of duplicated, and they are treated as a starting point, not ground truth. The code and prompts are Comedy Harness's own.

The provider list in `public/providers.js` (provider IDs, endpoints, auth styles, model IDs and capability flags) was mapped with REA from the provider catalog bundled inside DeepSeek Harness. Only those facts were carried over; the request, streaming and discovery code is Comedy Harness's own.

<a id="from-local-ai-studio"></a>

## From Local AI Studio

These came from the Local AI Studio plugin in create-tools-studio, rewritten for Comedy Harness:

- **Memory**: things remembered about you across chats. Add them yourself, tell the agent "remember that…", or turn on auto-memory. Memories are part of your settings export. Only lasting things are kept: facts you state about yourself, preferences, standing rules ("always…", "from now on…") and corrections. Questions, searches and one-off tasks are never saved. Auto-memory filters those out in code before it asks the model anything, then checks that each memory the model suggests matches what you actually said (`public/memory.js`).
  The Memory panel has its own **Import** and **Export** buttons: a small `comedy-harness-memory-YYYY-MM-DD.json` file with just your memories. Importing merges (nothing is removed, duplicates are skipped, secrets are refused) and also accepts a full export file or a plain text list, one memory per line.
- **Earlier chats**: when you refer to a previous conversation ("what did we talk about last time?", "the script we made the other day"), Comedy Harness looks through your earlier chats and hands the matching parts to the model. Models with tools can also call `search_chats` themselves, and save what they find with `remember` when you ask.
- **Web search**: the agent can search the web (DuckDuckGo, then Wikipedia, then fan wikis) before fetching a page. Results are checked against your question, and ones that only share a word with it are dropped (asking why dogs are cute no longer brings back a cartoon called "2 Stupid Dogs"). Some internet providers redirect DuckDuckGo's address to a block page (the search then fails with an SSL error although DuckDuckGo opens fine in your browser, which uses Secure DNS). Comedy Harness notices this and looks the address up over Secure DNS (DNS over HTTPS) too. The same goes for every search source: Wikipedia, fan wikis and the Tavily and Brave APIs with your keys, so a key still works where the API's address is blocked. Each blocked address is remembered, so later searches go through Secure DNS at once. If DuckDuckGo answers with a robot check after many searches in a row, it is paused for 10 minutes and Wikipedia and fan wikis answer meanwhile; a free Tavily or Brave key in Settings avoids that.
- **Facts are looked up, not guessed**: for a factual question about a named thing ("Name 5 Silksong characters", "Who made Undertale?") Comedy Harness searches first, with any model, and reads the matching sections of the best article (plot and characters, release…). A list of names in the answer is then checked against what was found: invented names get the answer redone once, and anything still unverified is flagged under the answer.
- **Rules every model gets** (`public/textrules.js`): read the user for intent despite typos, bad grammar or missing context; never lie or make things up (jokes and fiction only when asked or obvious); say "I don't know" when that is the truth; answer only what was asked.
- **Attachment warnings**: a file chip turns red with the reason when the chosen model can't use it fully: an image on a model without vision, or a text file longer than the model's context.
- **Writing effect**: the thinking text is typed out like the reply, and text you highlight in a message stays highlighted while that message is still being written.
- **Names**: every model is told to spell names the way you and the sources spell them, and a split name is put back together after the reply ("Delta Rune" becomes "Deltarune" when you wrote Deltarune).
- **Studio tools** (the AI's own tools: no buttons, no sidebar entry; results show as cards in the chat). Code: `lib/studio.js`, `lib/office/`, `public/studio.js`, `public/calc.js`.
  - **Dice and coins** (`roll_dice`, `flip_coin`): real randomness from the operating system. `d20`, `2d6+3`, `4d6kh3`, advantage / disadvantage, `d100`.
  - **Smart Calculator** (`calculate`, English only): exact fractions, percentages, powers, roots, factorials, unit conversions, averages, primes, linear and quadratic equations. Math in a message is worked out before the model answers.
  - **Color palettes** (`detect_palette`): EveryInk's "Colour palette from picture" (its median cut, refined so no colour is a blend that isn't in the picture, or its most used exact colours), 2 to 32 colours with shares and mood tags, copyable as CSS variables, JSON or a GIMP palette. Code: `lib/vision/colors.js`.
  - **Text in images** (`read_image_text`): EveryInk's "Image to text" engine: Windows' offline text recognition run through a cascade of cleaned-up copies (Standard, Pixel Font Boost, Colour-Channel Dark Mode, Scribble & Cursive, Inverted, Binarization), each scored, plus a line-by-line merge by position. Runs by itself when the model can't see images, or when you ask what an image says. Code: `lib/vision/ocr.js`.
  - **Built-in vision** (`look_at_image`, hidden plugin): see below.
  - **Colour picker** (`pick_color`, hidden plugin): exact colours at points, a text's colours, or a picture's colour roles, cleaned of compression noise; see below.
  - **PowerPoint** (`create_presentation`): 28 layouts (charts, dashboards, tables, timelines, funnels, roadmaps, SWOT, pricing…) and 14 themes, drawn with native shapes, with speaker notes.
  - **Word** (`create_document`) and **Excel** (`create_spreadsheet`): Markdown to a styled `.docx` (cover, contents, tables, callouts, page numbers); sheets with number formats, live formulas, totals, filters and colored status cells.
  - **Answered directly**: a roll, a flip, a sum, a palette or a built file is reported by the harness itself, with no model pass, so it is instant and can't be misreported. If something is missing (which die, no image attached, no topic) it asks first.
  - **Slash commands** as a second way in: `/roll d20`, `/flip`, `/calc 15% of 240`, `/palette`, `/ocr`, `/ppt topic`, `/doc topic`, `/sheet topic`.
  - Files are saved to `Documents\Comedy Harness` unless a path is given, and listed in the Artifacts pane. Local models don't have to call the tools: the harness spots the request, has the model write the content, and builds the file. Follow-ups like "add a slide about pricing" rebuild it.
- **Confidence**: answers from local models show an estimate of how sure the model was. It is not a guarantee of correctness.

"Choose another folder…" opens the Windows folder picker.

---

← [Hooks, extensions and storage](extend.md) · [All pages](README.md)
