<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Features

Everything Comedy Harness does, at a glance, plus how chats, drafts, documents and Obsidian notes work. The other pages have the details.

**Contents:** [What it does](#what-it-does) · [Every chat is its own](#every-conversation-is-its-own) · [Fork a chat, and Focus mode](#fork-a-chat-and-focus-mode) · [Personalization](#personalization) · [Memory](#memory) · [Reading documents and notebooks](#reading-documents-and-notebooks) · [Obsidian notes](#obsidian-notes) · [Shortcuts](#shortcuts)

<a id="what-it-does"></a>

## What it does

| Area | Features |
|---|---|
| Projects & Workspace | **Projects** tree with nested chats, quick add/filter, **No Project** at the bottom of the folder menu (really none: no folder, no path, a crossed-out folder icon; the chat sits under **Chats**, the agent has no project files and no commands, and reads or writes only files you name by their full path, asking first), per-project rules & permissions, back and forward through the chats you had open, **Checkout Mode** (**Local Checkout**, **Git Worktree**, **Git Branch**), one-click **Open IDE** (Antigravity, VS Code, File Explorer), **Fork Chat** (`/fork`, the **Fork** button on your messages, right-click a message → **Fork Chat from Here**, or the title menu: a copy up to that point, the original stays as it was), **Focus Mode** (`/focus`, the top-bar button or `Alt+Shift+F`), **Environments** (**Local**, **Git Worktree**, **SSH**, **WSL**; hosts from `~/.ssh/config` and installed WSL distributions found for you; each with its own variables and setup script; opened from the sidebar's **Environments** button, the composer's Environments chip, the folder, checkout and title menus, or `/env`; see [Environments](git.md#environments-local-git-worktree-ssh-and-wsl)), and **extra folders** for a chat (**+ → Add Folder**, `/add-dir`, or the AI's `manage_environment` `add_dir`) |
| Git & GitHub | Files pane Git box: **branch switcher** (switch, create, delete, merge the default branch in), **stashes**, a **merge-conflict bar** (Ask AI to resolve, Abort merge), **review notes on diff lines** sent to the AI as one review. **GitHub window, 4 tabs**: Pull requests (checks, reviews, review threads, merge, auto-merge, draft/ready), Issues, Actions (job logs, rerun failed jobs), Repos (search, clone). Uses **GitHub CLI (`gh`) by default** for both GitHub tools and `git push`/`pull` (with a built-in step-by-step setup tutorial when `gh` isn't set up yet; optional in **Settings → Models & Keys** to fall back to a Settings token, `GITHUB_TOKEN`, or Git's own credentials). A live **PR pill** in the top bar (the branch's pull request with a status dot and a watch / auto-fix mark; click it for that PR in the GitHub window). **PR Watch** with **Auto-Fix CI** (a fix prompt with the failing log goes into the chat by itself) and **Auto-Archive** switches (see [Git and GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Permissions near chat | **Shield 🛡️ popover right on the chat composer bar** (no need to dig into Settings): switch presets (**Turbo**, **Workspace**, **Auto-Read**, **Ask**, **Sandbox**), toggle **Download Guard (always asks before downloading)**, external files policy, internet/browser domain allowlists, and per-project overrides |
| Toggles & checkboxes | Each one asks before it changes, so a stray click changes nothing: in the app, the setup and the uninstaller. Ticks that only pick things out of a list aren’t asked about |
| Customizations & REA | Unified **Customizations** modal with **Markdown Skills** (`SKILL.md` across `skills/`, `.agents/skills`, `.comedy/skills` and `~/.agents/skills`), **Slash Prompt Skills**, **Workspace & Custom Rules**, **MCP Servers** (started and connected: added here, by an AI with your OK, or from a project's `.mcp.json` once you allow it; see below), **REA** (Reverse Engineer Anything) built in: all of its tools, for every AI, and **CodeGraph** built in: a map of the project's code the AI searches in one step, indexed when you ask (see below) |
| Auxiliary Pane (6 Tabs) | **Tasks** (the agent's plan with a progress ring and step timeline: the step it is on turns until it is done, one it leaves out gets a cross, plus **Tools**, everything the AI can use in this chat, and every guide the AI can use and which ones it is using; the AI loads them by itself), **Artifacts** (Markdown / HTML sandbox preview / Mermaid), **Agents** (what each helper is doing, live), **Terms** (what runs and ran in this chat, each with its output, its time and a Stop button, and beside it your own terminals; see [Background tasks](tools.md#background-tasks-what-runs-and-ran-in-a-chat)), **Files** (`+add/-del` tracked changes + live `git status`), and **Browser** (a real browser with tabs that you and the AI share, live in the pane in the desktop app: address bar, back/forward/reload, per-site AI permission, reader view, a dev-server and viewport strip under the address bar; see [the Browser tab](tools.md#the-browser-tab-shared-with-the-ai)) |
| Agent Tools & Browser | `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `move_file`, `copy_file`, `delete_file`, `rename_symbol`, `batch_tools`, `run_command` (a server or app that keeps running moves to the background once it is up, with its address, so the agent can open it and check it), `manage_task`, `read_tasks`, `package_app` (`update.bat` and a setup installer for an app it built, see below), `create_artifact`, `edit_document`, `create_pdf`, `edit_image`, `edit_media`, `read_database`, `http_request`, `ask_secret`, `find_tool` and `find_guide` (load more tools and guides when needed; `use_skill` is the older name), `create_skill`, REA's `rea_*` tools, CodeGraph's `mcp_codegraph_explore`, other MCP servers' `mcp_<server>_*` tools and `manage_mcp` (add and connect MCP servers), `schedule_task`, `manage_automations`, `web_search`, `web_fetch`, **`web_interact`** (tabs, a page snapshot with element refs, click/type/select/check/press by ref, wait, screenshots, page text, console and network logs, dialogs: in the Browser tab you see, and screenshots go to models that can see images), GitHub's `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, the project's dev server with `preview_server`, session loops `cron_create` / `cron_list` / `cron_delete`, and `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (see [Dev-server preview](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Replies you can use | Every model can put real interface in its message: rankings with pictures and badges, tabs, columns, cards, carousels, tables you sort, charts, sliders with live results, quizzes, choices and forms that answer back. Ask to see something ("show me a frog wearing a hat") and it finds real pictures on the web that match, each with the page it is from (see [Replies with interface and web pictures](tools.md#replies-with-interface-and-web-pictures)) |
| Computer use & Media | **Computer use** for every AI: `computer` sees your screen, clicks, types and switches windows under a bar with **Pause**, **Take Over** and **Stop** (Esc), checks UI with pixel-exact `zoom` and `measure`, and asks you for passwords and CAPTCHAs. **Media studio**: `create_image` (SVG or HTML to PNG, a real `.svg`, or a Windows `.ico`), `create_sound` (48 effects, about 190 instruments modelled from their physics, footsteps and impacts on 32 materials, real rooms and speakers, songs, spoken lines, or a sound module for an app) and `create_video` (canvas or HTML to MP4, WebM or GIF with a soundtrack; films of 2D and 3D shots with 75 transitions, 24 effects and a camera that shakes, orbits and follows), plus `create_3d` (Three.js scenes as pictures, videos, or `.glb`/`.stl`/`.obj` models), shown, played and turned around in the chat. See [Computer use](tools.md#computer-use-the-ai-works-on-your-windows-desktop) and [Media studio](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modes | **Agent Mode**, **Goal Mode** (`/goal` autonomous verification loop), **Boost Mode** (`/boost` deep architectural rigor), **Plan Mode** (read-only + `submit_plan`), and **Chat Mode** (talking + web tools only) |
| Mentions | **`@` mentions** for `@file`, `@folder/`, `@image`, `@artifact:<name>`, `@note:<name>`, `@skill:<name>`, `@rule:<name>`, `@terminal`, and `@chat:<name>`. Every group shows how many there are, and **Show more** brings the rest |
| Formatting | Replies can be **bold**, *italic*, ~~struck out~~, underlined, highlighted, <small>small</small> or colored, with H<sub>2</sub>O and x<sup>2</sup>, tables, task lists, boxes, formulas, diagrams, footnotes, spoilers and definition lists. The same in the app, in an exported chat and, as close as it can, in the terminal |
| Games & calculator | **Chess** against the chat's model (`/chess`), with a game review that rates every move from Brilliant to Blunder, says why, and draws the evaluation as a graph you can click. **Block Cascade**, a game of falling blocks, while you wait (**Play Block Cascade** beside Stop, or `/block-cascade`). An exact **calculator** (`/calc`) that every model uses: a sum it can work out never goes to the web. |
| Terminal CLI | Built into the app (`>_` button or `/cli`), or `comedy` in a terminal: interactive REPL + non-interactive `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>` (a first look with REA), `mcp` (MCP servers; `mcp connect <name>`), `codegraph [index|rebuild]` (the folder's code index), `doctor` (setup check), `env [list|discover|test <name>]` (Environments), `pr [list|status|<number>]` (pull requests), and `serve`, sharing the same Download Guard confirmation rules |
| Internet tone | Understands tone tags like `/s` (sarcasm), `/j` (joking), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` and common slang (ngl, fr, lowkey, no cap, 💀). Tags show as hints in your messages; shell switches like `del /s /q` are left alone. `/j` and `/hj` also switch on the joke and pun helpers (see [Hidden plugins](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| From Ollama & Cloud | Local models, context-length slider (`num_ctx`), thinking effort, vision attachments, sound attachments measured for every model, PDF / Word / PowerPoint / Excel / text extraction, drag-and-drop & paste, local model management, plus 36 cloud providers |
| Teamwork & Automations | Teamwork is always on in Agent, Goal and Boost mode: helpers (`delegate_task`; helpers handed out together work at the same time), **your own helper agents** (Markdown files with their own tools, model and instructions), a helper can work in **its own Git copy** on a branch, and a reviewer helper reads and runs the changed files before the agent finishes. Nothing to switch on. **Automations** (`Automations` + `schedule_task`): every few minutes, daily, once at a date and time, or a cron schedule, run by Comedy Harness's server so they keep going while the page is closed (see below). **Session loops** (`/loop` or `cron_create`): the same prompt again in this chat every few minutes while the app is open. [Memory](#memory) from one chat to the next, and a Confidence badge |
| Obsidian notes | Connect your vault once (**Settings → Obsidian**, or per project). Then ask in plain words or with `/note`: create, add to, correct, rename, move, delete, read and search notes, link them and list folders, in real Obsidian Markdown. Works with small local models too (see below) |
| No sign-in | **⇅ Import / Export**: single/all chats to `.json` (API keys never exported), merge on import, single chat Markdown export. What was exported as HTML or Markdown, a reasoning trace and a chess game can be imported too. **Export All** and **Import All** in the top bar move everything at once: settings, memory, chats, files and, if you like, Obsidian notes and locked API keys |

<a id="every-conversation-is-its-own"></a>

## Every chat is its own

- **Model**: picking a model changes only the chat you are in. Other chats keep theirs, and new chats start with the default. To change the default, open the model menu and press **Use this one** under *New chats*.
- **What you type**: each chat keeps its own unsent text and attachments. Switch chats and the box shows that chat's draft, or nothing. Drafts survive a reload; attachments last until the app closes. Editing an old message parks your draft and brings it back after.
- **New Chats** start fresh: the default model, Agent mode and the project's permission. Only the project folder comes from the chat you were in.
- **The + button** opens a menu: **Add Files or Photos** (the file picker, as before) and **Add Folder**. A folder goes with your message as a listing of what is in it, three levels deep, with generated folders and big files marked rather than listed. The AI may read the files in a folder you added without asking each time (writing there still asks). A folder can also be dropped or pasted into the chat. A scanned PDF is read page by page (up to 30 pages, and a model that sees pictures gets the first 8 too; Linux needs `poppler-utils` for it), and a text over 120,000 letters is cut, which its chip says.

<a id="fork-a-chat-and-focus-mode"></a>

## Fork a chat, and Focus mode

- **Fork Chat**: `/fork` (the whole chat), the **Fork** button on your messages, right-click a message → **Fork Chat from Here**, or **Fork Chat** in the title menu (right-click the chat title or the folder chip). A new chat named after the old one with "(fork)" opens, with the messages up to that point (from a message: to the end of its turn) and the chat's setup: folder, environment, checkout mode, model, mode, thinking, permission and extra folders. The original stays as it was.
- **Focus Mode**: `/focus`, the button in the top bar, or `Alt+Shift+F`. Just the chat and the message box: the sidebar, the side pane, the back, forward, search and panel buttons, the context meter and the PR pill step aside; the chat title and the Focus button stay. The app remembers it after a restart.

<a id="personalization"></a>

## Personalization

**Personalization** in the sidebar says how the AI writes to you and who you are to it.

- **Base Style and Tone**: seven built-in ones, or a tone of your own with **Add Your Own Tone…**: a name, like "Blunt", and how it sounds if you want to say more.
- **Warmth**, **Enthusiasm**, **Emoji**, **Headings and Lists** and **Visual Answers** turn one thing up or down.
- **Custom Instructions**, **Nickname**, **Pronouns**, **Occupation** and **More About You**. When a model writes about you, it uses your nickname and they/them, until you want something else: "call me Rafi" or "my pronouns are she/her" in any chat is enough.

It is part of every model’s system prompt (`public/personalization.js`), with a short reminder beside your newest message, so a long chat doesn’t wear it off and compacting takes nothing away. In the terminal, `comedy personalization` and `/about-me` do the same.

**Extra Response Mode**, the toggle right below **Use in Chats**, has a real model answer everything, also what Comedy Harness otherwise answers by itself: dice, coins, math, the colors and the text of a picture, `/joke`. Comedy Harness still rolls the dice and works out the sums; the model writes the reply around the result, and one without the exact result is written again. It takes a little longer and uses tokens. In the terminal: `comedy personalization extra on`.

<a id="memory"></a>

## Memory

What is kept from one chat to the next is in three separate places, so you and the AI can always tell your own words from something it picked up. **Memory** in the sidebar has a tab for each, with its own **Use in Chats** switch: turned off, it stays on your PC, but no chat gets it and nothing is added.

| Memory | What is in it | Who writes it |
| --- | --- | --- |
| **Memory Summary** | Who you are, on one page: about you, work and projects, what you’re into, how you like answers, what is going on right now | Every message that says something lasting about you changes it, one line at a time (`public/memorysummary.js`). What you write there, or ask the AI to remember, stays word for word. |
| **From Chats** | The small things: tastes, people, habits, dates | It is learned from what you say in your chats, and tidied by itself. What keeps coming up moves to the Memory Summary. Every chat gets it, and it stays when you delete the chat it came from. Turn off **Always Include** for a memory, and it is used only when it fits and goes with its chats. |
| **Project Memory** | Notes about one folder or Git repository: decisions, ways of working, where things are, lessons | The AI while it works there (`project_memory`), and you. All worktrees of a repository share them. They are Markdown files in the data folder, not in your repository. |

What is said in a chat stays in that chat's own context, which works with all three turned off.

- **Just ask.** "What do you remember about me?", "Did you use something from another chat?" or "Forget that I use yarn" work in any chat.
- **Tell it.** Under the summary you can write "I moved to Osaka" or "Forget my cat". Each change is checked against your words, and **Undo** takes it back.
- **Ask How Things Went**: when a new chat begins with a hello, the AI may ask about something that was going on, once for each thing.
- **History** lists what was added, changed and deleted in the last 30 days, and by whom. **Put Back** undoes a change or a deletion.
- **Learn from Chats** (`lib/learnmemory.js`) reads only your own words, while nothing runs, with your chat's own model. What looks like a password, a key or a token is never kept.
- **Jokes stay out** (`public/joking.js`). What is marked as a joke or sarcasm (“jk”, `/s`, `/j`, “just kidding”, in ten languages) never becomes a memory. About the rest your chat’s model is asked once more whether you meant it. If you write “jk” right after a message, what it added is taken back.
- **Export and import.** The menu in the Memory window saves Memory Summary and From Chats as one file and a project's notes as another, and reads both back in.
- **In the terminal**, `comedy memory` and `/memory` do the same (`comedy memory help` lists it all).

<a id="reading-documents-and-notebooks"></a>

## Reading documents and notebooks

`read_file` reads PDF, Word, PowerPoint and Excel files as their text, and a Jupyter notebook as numbered cells with their outputs; `notebook_edit` replaces, inserts or deletes one cell. `edit_document` changes a Word, Excel or PowerPoint file in place (see [Files, documents and data](tools.md#files-documents-and-data)).

<a id="obsidian-notes"></a>

## Obsidian notes

Pick your vault folder once in **Settings → Obsidian** (the folder you opened in Obsidian; vaults Obsidian already knows are offered with one click). A project can have its own vault in its Project Settings. If no vault is set, the first note request asks for it, and a folder path written in the message is used directly.

Then ask in your own words, for example *Make a note about sourdough starters*, *Add "buy 6 ft stakes" to my Garden Plan note*, *Link Tomato Care and Garden Plan*, *Search my notes for basil*, *Summarize my Garden Plan note*, *Save that answer as an Obsidian note*. Or use `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. Today's daily note works too.

- **Real Obsidian Markdown**: YAML frontmatter (`tags`, `created`), a `# Title`, `##` sections, callouts, `[[wikilinks]]` under `## Related` (both ways when linking). Links are only made to notes that exist.
- **Safe**: every path is checked to stay inside the vault (no `..`, no `.obsidian`, no links leading out), names are cleaned of characters Windows or Obsidian links can't take, and an existing note (same name anywhere in the vault) is never replaced: you're asked to add to it, keep both (`Name 2`) or replace it.
- **Every model**: small local models don't have to call tools. The harness spots the request, the model writes only the text (one JSON reply), and the app builds and saves the note. Linking, searching and listing folders need no model at all. Cloud models with tools get the `note_*` tools plus a short guide, only for messages about notes.
- **Cards**: each result shows a card with **Open in Obsidian** (`obsidian://` link) and **Show in Folder**.
- **Change a note** (`note_edit`): *In my Garden note, replace Monday with Tuesday*, *Rename my note Tomato Care to Tomatoes*, *Delete the note Old Ideas*. Links in other notes follow a new name, a deleted note goes to the vault’s own trash, and `undo_changes` takes it back. Every model can do this, small local ones too.
- Code: `lib/obsidian.js` (server), `public/notes.js` (intent rules, guide, cards), `autoNotes` in `public/notesflow.js`, `skills/obsidian-notes/SKILL.md`.
- **Private folders**: a vault folder named **DO NOT READ** (or *Don't read*, *Never open*, *Do not touch*…) is never listed, searched, read or written by any AI.

<a id="project-notes-automatic"></a>

### Project notes (automatic)

With a vault connected, every AI that works on a project knows it, a bit like Jarvis knows the suit. Nothing to switch on:

- **Before it starts**, Comedy Harness looks for the project's folder in the vault. It goes by the working folder (or the folder its notes say the project lives in), and by a name you give (*"my app called Calcy"*). With no folder, or your home folder, it also checks for a project the message names (*"fix the comedy harness sidebar"*) or describes (*"the FastAPI tools app"*). The model gets a short brief: what the project is, the rules in its **Working With Me** note, and the latest work.
- **After each job** that used tools on the project, the harness writes an entry in that day's **Log YYYY-MM-DD** note: what you asked, what was done, the files changed or added, the commands run and the pages checked, all taken from the tool log. Rules you state while working (*"always keep the UI dark"*, *"jangan pakai emoji"*, *"never touch the tests"*) go into **Working With Me** with the date, each only once, along with the models that worked on it.
- **No folder yet?** It is made at the end of the first job, next to the other project folders already in the vault (else at the top). It's named after the name you gave, the project's name in Comedy Harness or its folder, or the plainest name for what was asked (*Calculator Project* for a calculator app, *Timer Project* for a timer app). It gets **`<Name> - Project Context`** (what it is, from the README and your first request; where it lives; links to the logs) and **Working With Me**.
- **Sort it if you like.** A project’s folder can have a subfolder `important` (what to read first: those two notes, a done list, your rules) and a subfolder `Logs` (the history). Comedy Harness finds its notes in both, tells the AI where the important ones are, and writes the day’s log to `Logs`.
- Notes that are already there (written by you or another AI) are only added to, never rewritten. Works in the app, for every model and mode, and in the terminal CLI.
- Code: `lib/projectnotes.js` (the vault side), `public/projectnotes.js` (rules, names, log entries), `loadProjectBrief` / `autoProjectLog` in `public/projectinfo.js`.

<a id="shortcuts"></a>

## Shortcuts

Ctrl+N new chat · Ctrl+K search · Enter send · Shift+Enter new line · Esc stop / cancel · Enter while the AI works sends it a message it reads after the step it is on · ↑ in an empty box takes the last queued one back, or what you sent last · Alt+Shift+F Focus mode · Alt+Shift+Z rewind · right-click the chat title or the folder chip: open in VS Code / Antigravity / Explorer, copy the path · On a Mac: ⌘ instead of Ctrl, and ⌘[ and ⌘] for back and forward

**Without a mouse:** Tab reaches the chat list once; ↑ and ↓ go through it, Enter opens, F2 renames, ← and → close and open a project. Menus open with Enter: ↑ ↓ or a first letter moves, Esc closes. Tab stays inside a pop-up, and closing it brings you back to where you were. The "/" and "@" menus, the chess board (arrows and Enter) and the lines of a diff (Enter adds a comment) work the same way and are read out by screen readers. In sound and video players ← and → jump 5 seconds.

---

← [Install and start](install.md) · [All pages](README.md) · [Agents and modes](agents.md) →
