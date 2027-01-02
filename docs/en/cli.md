<p align="center">
  <a href="../zh-CN/cli.md">中文（简体）</a> |
  <a href="../en/cli.md">English</a> |
  <a href="../fr/cli.md">Français</a> |
  <a href="../de/cli.md">Deutsch</a> |
  <a href="../id/cli.md">Bahasa Indonesia</a> |
  <a href="../ja/cli.md">日本語</a> |
  <a href="../ko/cli.md">한국어</a> |
  <a href="../pt/cli.md">Português</a> |
  <a href="../ru/cli.md">Русский</a> |
  <a href="../es/cli.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Terminal CLI and commands

The terminal CLI, every slash command in the app and the terminal chat, and `!command`, tags, branches, handoff and export.

**Contents:** [Terminal CLI](#terminal-cli) · [Slash commands](#slash-commands) · [`!command`, tags, branches, handoff and export](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## Terminal CLI

`comedy` is the same agent in a terminal, and now much closer to the app:

- **Streams** the reply as it is written ("Thinking… 1.2k tokens" first). **Esc or Ctrl+C stops** the answer and a running command; with nothing running, Ctrl+C twice quits.
- **A message box like the app’s** (`lib/cli/messagebox.js`), at the bottom of a clean screen. **Enter** sends, **Shift+Enter** (or Ctrl+J, or `\` and Enter) makes a new line, and the arrow keys go through your text and your earlier messages. `/` and `@` open their menus, and **Tab** takes the gray suggestion. A long paste becomes one short mark. **Ctrl+G** opens the text in your editor, **Shift+Tab** changes the mode, **Alt+P** the permissions.
- **Write while the AI works:** your message is read after its current step, and the answer goes on above the box.
- **Chats are saved with the app's** (`sessions/`), so they show in the app's sidebar and either one can carry on: `comedy -c` continues the newest chat in the folder, `comedy --resume [id]` picks one, `comedy sessions` lists them, `/resume <id>` switches.
- The **same rules, memories, custom instructions, permission rules, hooks, Sandbox and checkpoints** as the app, and the app's tools: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (helpers run one at a time), dice, coin, the calculator, Office files and Obsidian notes.
- `comedy "why do the tests fail?"` asks and stays in the chat; `-p "<prompt>"` (or `run`) answers and exits; `echo "…" | comedy run -` reads the prompt from a pipe; `--output-format json` (one result object) or `stream-json` (one event per line) for scripts; `--max-turns`, `--effort`, `--yes` (like Turbo; downloads still ask), `--perm sandbox`, `--no-save`. Unknown options are an error instead of being ignored.
- Your saved slash prompts work in the REPL (`/review the parser`), and `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- New in the REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, and the guide commands `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. From the shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. The GitHub, Environment, preview and desktop tools work in `run` and the REPL too.
- More commands from the shell: `comedy trust [list|status|session|restrict|revoke] [path]` (which folders may load their own setup), `comedy ci-init` (a GitHub workflow for `/comedy` on issues and pull requests), `comedy sessions --archived`.
- Your own helper agents and `isolation: "worktree"` work in the CLI's `delegate_task` too. `--title "<name>"` names a new chat.
- Anthropic and the Responses API now work in the CLI (tool results from one reply used to go back as separate messages, which Anthropic refuses).
- **What the app's window does, too**: `comedy settings` lists what the Settings window sets and changes it (`comedy settings style concise`, or `/settings` in a chat). `comedy export-all` and `comedy import-all <file>` (with `--vault` the notes of your Obsidian vault too) take everything to another PC, `comedy storage [clean]` and `comedy crash-log` do what the buttons do. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` and `comedy mcp add <name> <address>` change what the sidebar and **Customizations** change. `/browser` reads a page or searches the web, and `/chess` plays against your model: a game started in the terminal can go on in the app, and the other way round.
- **Block Cascade while you wait**: press Ctrl+T while a reply is being written, or type `/block-cascade`. The game stops when the reply is ready or the AI asks something, and nothing of the reply is lost. The window needs 42 columns and 23 lines.
- `comedy upgrade` updates Comedy Harness itself (only when `main` on GitHub is newer and all green; the source folder must be on `main` with nothing uncommitted). `comedy acp` runs it as an ACP agent for an IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` connects the IDEs on your PC. `/offline` lists what won't work without the internet; the banner says "offline" when there is none.
- **Reasoning Trace**: `/trace` shows what the AI thought, did and saw in the last turn; `/trace save [file]` and `comedy run "…" --trace run.jsonl` write it as JSON Lines.

<a id="slash-commands"></a>

## Slash commands

For the complete table of every command, its other names and where each works (app, terminal or IDE), see [Slash commands](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, and `!command` (see [`!command`, tags, branches, handoff and export](#command-tags-branches-handoff-and-export))

Also in the app:

- **Environments and setup**: `/env` (Environments), `/doctor` (Setup Check), `/add-dir [path]` (another folder this chat may work in; with no path, pick one).
- **Git and GitHub**: `/pr` (the GitHub window; `/pr 12` opens pull request #12, `/pr issues|actions|repos` another tab), `/autofix-pr [number]` (watch this branch's pull request, or #number, with Auto-fix CI on), `/branch` (the Files tab's Git box; `/branch <name>` switches), `/diff` (the Files tab).
- **The chat**: `/fork` (this chat into a new one), `/focus` (Focus mode on or off), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (session loops), `/copy` (the last reply to the clipboard), `/status` (model, mode and permission, folder and environment, branch, PR watch, loops), `/rename …` (like `/title`), `/clear` (a new chat, like `/new`), `/reload-skills` (read skills and customizations again).
- **Guides**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` load that guide and start the job. Naming a guide in your message (or `@skill:code-review`) still loads it by itself.

In the terminal CLI's chat (REPL) also: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (the last reply to the clipboard) `/clear`, and one command per new guide: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. More in the terminal chat: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (see [`!command`, tags, branches, handoff and export](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, tags, branches, handoff and export

In the app and the terminal chat (the REPL); the server's routes are named. Nothing here changes how a chat is saved: they are still the same files in `sessions/`.

- **`!command`** runs a shell command yourself, with no model call: `!git status`. It goes through the same guards as the AI's `run_command` (permission preset, denylist, Download Guard asks first), prints the output and the exit code, and adds a short `[Shell] $ …` note (output cut at 4,000 characters) to the chat so the AI's next reply knows what you saw. In the app, type `!git status` in the message box: the output shows as a **Shell** card in the chat (exit code, time), and a command your permission asks about gets the usual approval first (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** labels the chat (`/tag -<name>` removes one). **`/archive`** hides it from the chat lists without deleting it, **`/unarchive`** brings it back, and `comedy sessions --archived` lists the hidden ones. `POST /api/sessions/tag`, `POST /api/sessions/archive` and `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export` or `tag`) do the same for the app; `GET /api/sessions?archived=1|0` filters the list. In the app: right-click a chat → **Archive** or **Tags…** (tags show as `#tag` in the list), **Show Archived** below the chat list, and **Select Several Chats…** (filter by title or `#tag`) to archive, tag, export or delete several at once. `comedy sessions --all` (or `/sessions all`) lists every chat, not only the newest 25.
- **Branches.** `/edit <prompt>` replaces your last message and `/retry` asks the last reply again; the earlier version is kept as a branch instead of being thrown away. `/tree` lists the branches, `/tree <n>` switches to one, and `/tree summarize <n>` has the model summarize a branch and carries the summary into the one you are on (`public/sessiontree.js`). In the app, `/tree` opens the branches with **Switch to Branch** and **Summarize into This Branch**, and Edit and Retry keep earlier versions as branches (‹ › on the message). A chat with branches made in the terminal opens on its current branch and keeps the others.
- **`/handoff <next goal>`** starts a new chat from this one: a focused draft (what was asked, key decisions, files touched, commands run, failed steps, where it left off, plus a short model summary when a model is on) is shown, and on your yes it becomes the first message of a new chat linked to the old one (`handoffFrom`). In the app the draft opens in a window to edit, with a model summary (on by default; untick it to skip the model call), and **Start New Chat** sends it.
- **`/compact <focus>`** folds the chat and says what to keep: `/compact keep the API decisions`. App and CLI.
- **Export.** `GET /api/export?format=json|html|md` (add `&ids=<chat>,<chat>` for some chats, and `&sanitize=1` to redact secrets and personal paths first) gives the importable JSON, one offline HTML page, or Markdown. In the terminal, `/export-html [file] [--sanitize]` saves the current chat as that HTML page (`lib/exporthtml.js`). In the app, **⇅ Import / Export → Export** has a **Format** (JSON, HTML or Markdown) and **Redact secrets & personal paths** (ticked by default), and `/export html redact` (or `md`, `json`) does it for the open chat. **Import** reads all of these files back: **⇅ Import / Export → Import**, `/import <file>` in the terminal, or `comedy sessions import <file>` (`lib/chatimport.js`). It also takes a reasoning trace (`.jsonl`) and a chess game (`.pgn`). Only the JSON has everything in a chat; from the other files comes back what they show.

---

← [Permissions and safety](permissions.md) · [All pages](README.md) · [Slash commands](commands.md) →
