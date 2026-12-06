# 🃏 Comedy Harness

A local AI agent harness for **Ollama** models and **36 cloud model providers** (DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, xAI, and more).
No sign-in, no account, no cloud sync — your chats are plain files you can **export and import** on any device.

## Start it

**Desktop app (Windows):** open `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. The whole `Comedy Harness-win32-x64` folder is portable: copy it anywhere, or onto a USB stick, and pin the `.exe` to Start or the taskbar. It doesn't need Node.js.

**One launcher:** double-click **`Comedy Harness.cmd`**. It opens the desktop app when it's built, otherwise the browser version (`node server.js` on http://127.0.0.1:7777, needs only Node.js 20+).

**Terminal CLI (built in):** click the `>_` button at the bottom of the sidebar or type `/cli` to open it in its own window, working on the same chats and settings as the app. From a terminal: `"Comedy Harness.cmd" cli` for the interactive chat, or any CLI command such as `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links in prompts:** paste a link with your question (`https://site.org What is this?`) and the agent opens it first and answers from the page, with any model. Links you type turn red, like links in answers, once they're confirmed to point at a real site.

**Updating:** when GitHub's `main` branch has something newer and every check on it is green, an **Update** button shows left of Focus mode (and the CLI's banner says `Update Now (run 'comedy upgrade' to update version)`). It pulls `main`, rebuilds the desktop app and opens it again. `update.bat` alone refreshes packages and rebuilds without pulling; `update.bat pull` pulls first.

The desktop and browser apps keep separate chat folders (see below). When the desktop app starts, it merges in chats from the browser version's `data/` folder (newer copies win), so chats made in either one show up in the app. Chats are saved while a reply is still streaming and again when the window closes, so a crash or sudden close loses at most a couple of seconds.

### Rebuilding the desktop app

```bash
npm install
npm run icon
npm run package
```

`npm install` downloads Electron (about 110 MB) and Electron Packager. The browser version needs neither. Run `npm run app` to start the desktop app from source without packaging it.

`npm run package` also sets the app's Electron fuses (`scripts/fuses.mjs`: no running as plain Node, no `NODE_OPTIONS` or inspector flags, cookies encrypted, the app only from its `app.asar`). `npm run package:linux` builds the Linux app on any PC. `npm run package:mac` needs a Mac, or Windows with Developer Mode or administrator rights (the macOS app contains symbolic links, which Windows only lets those make).

## What it does

| Area | Features |
|---|---|
| Projects & Workspace | **Projects** tree with nested conversations, quick add/filter, **No project** at the bottom of the folder menu (really none: no folder, no path, a crossed-out folder icon; the chat sits under Conversations, the agent has no project files and no commands, and reads or writes only files you name by their full path, asking first), per-project rules & permissions, Back/Forward conversation history navigation, **Checkout Mode** (`Local Checkout`, `Git Worktree`, `Git Branch`), one-click **Open IDE** (`Antigravity`, `VS Code`, `Explorer`), **Fork chat** (`/fork`, the **Fork** button on your messages, right-click a message → **Fork chat from here**, or the title menu: a copy up to that point, the original stays as it was), **Focus mode** (`/focus`, the top-bar button or `Alt+Shift+F`), **Environments** (`Local`, `Git Worktree`, `SSH`, `WSL`; hosts from `~/.ssh/config` and installed WSL distributions found for you; each with its own variables and setup script; opened from the sidebar's **Environments** button, the composer's Environments chip, the folder, checkout and title menus, or `/env`; see [Environments](#environments-local-git-worktree-ssh-and-wsl)), and **extra folders** for a chat (**+ → Add folder**, `/add-dir`, or the AI's `manage_environment` `add_dir`) |
| Git & GitHub | Files pane Git box: **branch switcher** (switch, create, delete, merge the default branch in), **stashes**, a **merge-conflict bar** (Ask AI to resolve, Abort merge), **review notes on diff lines** sent to the AI as one review. **GitHub window, 4 tabs**: Pull requests (checks, reviews, review threads, merge, auto-merge, draft/ready), Issues, Actions (job logs, rerun failed jobs), Repos (search, clone). Uses **GitHub CLI (`gh`) by default** for both GitHub tools and `git push`/`pull` (with a built-in step-by-step setup tutorial when `gh` isn't set up yet; optional in **Settings → Models & keys** to fall back to a Settings token, `GITHUB_TOKEN`, or Git's own credentials). A live **PR pill** in the top bar (the branch's pull request with a status dot and a watch / auto-fix mark; click it for that PR in the GitHub window). **PR Watch** with **Auto-fix CI** (a fix prompt with the failing log goes into the chat by itself) and **Auto-archive** switches (see [Git and GitHub](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Permissions near chat | **Shield 🛡️ popover right on the chat composer bar** (no need to dig into Settings): switch presets (`Turbo`, `Workspace`, `Auto-Read`, `Ask`, `Sandbox`), toggle **Download Guard (always asks before downloading)**, external files policy, internet/browser domain allowlists, and per-project overrides |
| Customizations & REA | Unified **Customizations** modal with **Markdown Skills** (`SKILL.md` across `skills/`, `.agents/skills`, `~/.gemini/config/skills`; Antigravity's own built-in skills are not loaded because they need Antigravity's tools), **Slash Prompt Skills**, **Workspace & Custom Rules**, **MCP Servers** (started and connected: added here, by an AI with your OK, or from a project's `.mcp.json` once you allow it; see below), **REA** (Reverse Engineer Anything) built in: all of its tools, for every AI, and **CodeGraph** built in: a map of the project's code the AI searches in one step, indexed when you ask (see below) |
| Auxiliary Pane (6 Tabs) | **Tasks** (the agent's plan with a progress ring and step timeline, plus every guide the AI can use and which ones it is using; the AI loads them by itself), **Artifacts** (Markdown / HTML sandbox preview / Mermaid), **Agents** (live helper subagent activity), **Terms** (interactive background process sessions with stdin/kill), **Files** (`+add/-del` tracked changes + live `git status`), and **Browser** (a real browser with tabs that you and the AI share, live in the pane in the desktop app: address bar, back/forward/reload, per-site AI permission, reader view, a dev-server and viewport strip under the address bar; see [the Browser tab](#the-browser-tab-shared-with-the-ai)) |
| Agent Tools & Browser | `list_dir`, `read_file`, `search_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `batch_tools`, `run_command` (a server or app that keeps running moves to the background once it is up, with its address, so the agent can open it and check it), `manage_task`, `package_app` (`update.bat` and a setup installer for an app it built, see below), `create_artifact`, `find_tool` and `find_guide` (load more tools and guides when needed; `use_skill` is the older name), `create_skill`, REA's `rea_*` tools, CodeGraph's `mcp_codegraph_explore`, other MCP servers' `mcp_<server>_*` tools and `manage_mcp` (add and connect MCP servers), `schedule_task`, `web_search`, `web_fetch`, **`web_interact`** (tabs, a page snapshot with element refs, click/type/select/check/press by ref, wait, screenshots, page text, console and network logs, dialogs: in the Browser tab you see, and screenshots go to models that can see images), GitHub's `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, the dev-server and viewport tools `preview_list`, `preview_start`, `preview_stop`, `preview_logs`, `preview_snapshot`, `preview_click`, `preview_fill`, `preview_eval`, `preview_screenshot`, `preview_console_logs`, `preview_network`, `preview_inspect`, `preview_resize`, session loops `cron_create` / `cron_list` / `cron_delete`, and `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (see [Dev-server preview](#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Computer use & Media | **Computer use** for every AI: `computer` sees your Windows screen, clicks, types and switches windows under a bar with **Pause**, **Take over** and **Stop** (Esc), checks UI with pixel-exact `zoom` and `measure`, and asks you for passwords and CAPTCHAs. **Media studio**: `create_image` (SVG or HTML to PNG, or a Windows `.ico`), `create_sound` (48 effects, about 190 instruments modelled from their physics, footsteps and impacts on 32 materials, real rooms and speakers, songs, or a sound module for an app) and `create_video` (canvas or HTML to MP4, WebM or GIF with a soundtrack; films of 2D and 3D shots with 75 transitions, 24 effects and a camera that shakes, orbits and follows), plus `create_3d` (Three.js scenes as pictures, videos, or `.glb`/`.stl`/`.obj` models), shown, played and turned around in the chat. See [Computer use](#computer-use-the-ai-works-on-your-windows-desktop) and [Media studio](#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modes | **Agent**, **Goal mode** (`/goal` autonomous verification loop), **Boost mode** (`/boost` deep architectural rigor), **Plan mode** (read-only + `submit_plan`), and **Chat mode** (conversation + web tools only) |
| Mentions | Enhanced **`@` Mentions** for `@file`, `@folder/`, `@skill:<name>`, `@rule:<name>`, and `@chat:<name>` |
| Terminal CLI | Built into the app (`>_` button or `/cli`) and the launcher (`Comedy Harness.cmd cli`): interactive REPL + non-interactive `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>` (a first look with REA), `mcp` (MCP servers; `mcp connect <name>`), `codegraph [index|rebuild]` (the folder's code index), `doctor` (setup check), `env [list|discover|test <name>]` (Environments), `pr [list|status|<number>]` (pull requests), and `serve` — sharing the same Download Guard confirmation rules |
| Internet tone | Understands tone tags like `/s` (sarcasm), `/j` (joking), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` and common slang (ngl, fr, lowkey, no cap, 💀). Tags show as hints in your messages; shell switches like `del /s /q` are left alone |
| From Ollama & Cloud | Local models, context-length slider (`num_ctx`), thinking effort, vision attachments, PDF / Word / PowerPoint / Excel / text extraction, drag-and-drop & paste, local model management, plus 36 cloud providers |
| Teamwork & Automations | Teamwork is always on in Agent, Goal and Boost mode: helper subagents (`delegate_task`; helpers handed out together work at the same time), **your own helper agents** (Markdown files with their own tools, model and instructions), a helper can work in **its own Git copy** on a branch, and a reviewer helper reads and runs the changed files before the agent finishes. Nothing to switch on. **Automations** (`Automations` + `schedule_task`): every few minutes, daily, once at a date and time, or a cron schedule, run by Comedy Harness's server so they keep going while the page is closed (see below). **Session loops** (`/loop` or `cron_create`): the same prompt again in this chat every few minutes while the app is open. Long-term memory, and a Confidence badge |
| Obsidian notes | Connect your vault once (**Settings → Obsidian**, or per project). Then ask in plain words or with `/note`: create, add to, read, search, list folders and link notes, in real Obsidian Markdown. Works with small local models too (see below) |
| No sign-in | **⇅ Import / Export**: single/all chats to `.json` (API keys never exported), merge on import, single chat Markdown export |

### Model providers

Pick a provider in **Settings → Models & keys**, paste its key, and its models appear in the model picker. Keys are stored only in this computer's `settings.json`, added by the local server (the page never sees them), and sent only to that provider. On Windows they are **encrypted at rest** with your Windows account (DPAPI, `lib/secrets.js`): API keys, web search keys, and the tokens in MCP servers' environment and headers. Only your Windows account on this PC can read them back, so a copied `settings.json` holds no usable keys (on another PC or account they count as missing: paste them again). Keys saved before are encrypted on the next start.

| API style | Providers |
|---|---|
| OpenAI-compatible | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi For Coding, Z.AI (+Coding CN), Qwen Token Plan (3 regions), Xiaomi MiMo (+3 token plans), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen and Go, Cloudflare Workers AI and AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

Cloudflare and Azure base URLs contain a `{PLACEHOLDER}` (account ID, gateway ID or resource name) to fill in. Providers that need a cloud sign-in instead of an API key (Amazon Bedrock, Google Vertex, GitHub Copilot, ChatGPT/Codex, Radius) are not included.

### Slash commands
`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/joke` `/help`

Also in the app:

- **Environments and setup**: `/env` (Environments), `/doctor` (Setup check), `/add-dir [path]` (another folder this chat may work in; with no path, pick one).
- **Git and GitHub**: `/pr` (the GitHub window; `/pr 12` opens pull request #12, `/pr issues|actions|repos` another tab), `/autofix-pr [number]` (watch this branch's pull request, or #number, with Auto-fix CI on), `/branch` (the Files tab's Git box; `/branch <name>` switches), `/diff` (the Files tab).
- **The chat**: `/fork` (this chat into a new one), `/focus` (Focus mode on or off), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (session loops), `/copy` (the last reply to the clipboard), `/status` (model, mode and permission, folder and environment, branch, PR watch, loops), `/rename …` (like `/title`), `/clear` (a new conversation, like `/new`), `/reload-skills` (read skills and customizations again).
- **Guides**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` load that guide and start the job. Naming a guide in your message (or `@skill:code-review`) still loads it by itself.

In the terminal CLI's chat (REPL) also: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (the last reply to the clipboard) `/clear`, and one command per new guide: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`.

### Obsidian notes

Pick your vault folder once in **Settings → Obsidian** (the folder you opened in Obsidian; vaults Obsidian already knows are offered with one click). A project can have its own vault in its Project Settings. If no vault is set, the first note request asks for it, and a folder path written in the message is used directly.

Then ask in your own words, for example *Make a note about sourdough starters*, *Add "buy 6 ft stakes" to my Garden Plan note*, *Link Tomato Care and Garden Plan*, *Search my notes for basil*, *Summarize my Garden Plan note*, *Save that answer as an Obsidian note*. Or use `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. Today's daily note works too.

- **Real Obsidian Markdown**: YAML frontmatter (`tags`, `created`), a `# Title`, `##` sections, callouts, `[[wikilinks]]` under `## Related` (both ways when linking). Links are only made to notes that exist.
- **Safe**: every path is checked to stay inside the vault (no `..`, no `.obsidian`, no links leading out), names are cleaned of characters Windows or Obsidian links can't take, and an existing note (same name anywhere in the vault) is never replaced: you're asked to add to it, keep both (`Name 2`) or replace it.
- **Every model**: small local models don't have to call tools. The harness spots the request, the model writes only the text (one JSON reply), and the app builds and saves the note. Linking, searching and listing folders need no model at all. Cloud models with tools get the `note_*` tools plus a short guide, only for messages about notes.
- **Cards**: each result shows a card with **Open in Obsidian** (`obsidian://` link) and **Show in folder**.
- Code: `lib/obsidian.js` (server), `public/notes.js` (intent rules, guide, cards), `autoNotes` in `public/app.js`, `skills/obsidian-notes/SKILL.md`.
- **Private folders**: a vault folder named **DO NOT READ** (or *Don't read*, *Never open*, *Do not touch*…) is never listed, searched, read or written by any AI.

#### Project notes (automatic)

With a vault connected, every AI that works on a project knows it, a bit like Jarvis knows the suit. Nothing to switch on:

- **Before it starts**, Comedy Harness looks for the project's folder in the vault. It goes by the working folder (or the folder its notes say the project lives in), and by a name you give (*"my app called Calcy"*). With no folder, or your home folder, it also checks for a project the message names (*"fix the comedy harness sidebar"*) or describes (*"the FastAPI tools app"*). The model gets a short brief: what the project is, the rules in its **Working With Me** note, and the latest work.
- **After each job** that used tools on the project, the harness writes an entry in that day's **Log YYYY-MM-DD** note: what you asked, what was done, the files changed or added, the commands run and the pages checked, all taken from the tool log. Rules you state while working (*"always keep the UI dark"*, *"jangan pakai emoji"*, *"never touch the tests"*) go into **Working With Me** with the date, each only once, along with the models that worked on it.
- **No folder yet?** It is made at the end of the first job, next to the other project folders already in the vault (else at the top). It's named after the name you gave, the project's name in Comedy Harness or its folder, or the plainest name for what was asked (*Calculator Project* for a calculator app, *Timer Project* for a timer app). It gets **`<Name> - Project Context`** (what it is, from the README and your first request; where it lives; links to the logs) and **Working With Me**.
- Notes that are already there (written by you or another AI) are only added to, never rewritten. Works in the app, for every model and mode, and in the terminal CLI.
- Code: `lib/projectnotes.js` (the vault side), `public/projectnotes.js` (rules, names, log entries), `loadProjectBrief` / `autoProjectLog` in `public/app.js`.

### Hidden plugin: built-in vision

Works for every AI in Comedy Harness (local and cloud models, every mode, helper agents and the terminal CLI), in two ways:

- **Models without native vision:** attach a picture and the chip says *This model does not support images. Use Comedy Harness's built-in vision instead? It won't be 100% accurate.* Say yes and Comedy Harness measures every picture of that chat from its pixels; the full report (with colour map and ASCII art) rides along with the picture. Browser, preview, e2e and screen screenshots are also measured so blind models can inspect them.
- **Models with native vision (silent double source):** runs quietly in the background with no warning or visible card, giving the model both the raw image and compact pixel-exact measurements (exact dimensions, exact hex/RGB palette, layout dividers, text padding/centering, WCAG contrast ratios, EXIF/PNG metadata, multi-pass OCR with pixel boxes, reconstructed tables, and exact pixel + text diffs when comparing images). Tool and browser screenshots get silent companion measurements too.

Any model with tools (vision or non-vision, app or CLI) can also call `look_at_image` on attached images or image files to zoom into a `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), auto-zoom to text with `find_text`, read exact colours at `points`, inspect UI padding (`show: "layout"`), or pixel-diff two images (`compare` / `show: "diff"`).

The measurements are built from EveryInk's tools ported to JavaScript (`lib/vision/`, Node built-ins plus Windows' image decoder and persistent warm OCR helper):

- picture details, DPI/PNG metadata, light, exposure clipping, sharpness & depth of field, EXIF (camera, date, focal length, aperture, shutter, ISO, GPS presence);
- the background (EveryInk's background scan and "rethink"), the main subject box, and 3×3 spatial zones for photos;
- structural layout dividers (header/sidebar/footer splits) and areas/shapes (including pills and bordered frames) with exact inner text padding and centering offsets;
- multi-pass OCR (Standard, Pixel Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble, Inverted, Binarized) with multilingual CJK/Cyrillic/code-aware scoring, line boxes, fg/bg hex colours, WCAG contrast ratings, and reconstructed multi-column tables;
- multi-image pixel + text visual diff (similarity %, changed bounding boxes with before→after colours, added/removed/changed text);
- refined colour palette, letter-coded colour map, ASCII picture with pixel rulers, Sobel outlines, and exact colours at points.

Built-in vision cannot recognise what an object, person or animal is, and blind-model reports say so plainly. Questions about pictures also get focused measurement lines placed right next to the question. Code: `lib/vision/`, `public/plugins/vision.js`.

### Hidden plugins: wordplay and jokes

Two plugins are always on for every AI in Comedy Harness (cloud and local models, every mode, helper agents and the terminal CLI). They have no button, setting or Skills entry. Each adds a short rule to the system prompt and reads every message you send; when it finds something, a hidden note goes to the model next to your message. Both work in many languages: each message's language is detected (Indonesian/Malay, Spanish, Portuguese, French, German, Italian, Dutch, Tagalog, Turkish, Polish, Vietnamese, Russian, Greek, Japanese, Korean, Chinese, English) and the model is told to answer in it.

- **Wordplay** (`public/plugins/wordplay.js`): reads your message "out loud", in its own language, and spots words written the way they sound:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - letters said the local way: Indonesian *Cet Ge Pe Te*, Spanish *Chat Ge Pe Te*, German *Tschätt Dschi Pi Ti*, and French *chat, j'ai pété* (how ChatGPT sounds in French);
  - names in other scripts: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; plus Chinese names like 通义千问 (Qwen) and 豆包 (Doubao);
  - chat shorthand and number puns: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, Chinese *520* (I love you) and *鸭梨* (压力, stress), Korean *8282* (hurry), Thai *555* (hahaha).
  Ordinary sentences are left alone in every language ("teach her how to code", "Gemas banget", コーヒーを飲みたい). If a small model just echoes the pun spelling without showing it understood, the real name is put in its reply.
- **Jokes** (`public/plugins/jokes.js`): knows about 330 classic jokes, riddles and pickup lines (dad, puns, anti-jokes, dark, absurd, dry/deadpan, one-liners, programmer, science, AI, knock-knock), about 60 of them in Indonesian, Spanish, Portuguese, French, German, Italian, Russian, Japanese, Korean and Chinese, each with why it is funny. It also recognizes the shapes of new ones in those languages ("¿Qué le dijo…?", "Apa bedanya…?", "Quel est le comble…?", "Treffen sich zwei…", "왕이 넘어지면?", "小明…").
  - A joke setup ("Why did the chicken cross the road?", "Kenapa matahari tenggelam?") gets its punchline first, not a lecture; the reply is checked and redone once if the punchline is missing. An unknown setup gets a made-up punchline.
  - A joke you tell gets a reaction like a friend's, with no fact-checking. Dark jokes are taken as jokes (but a message that sounds like real distress, in any of these languages, is never treated as one).
  - Knock-knock jokes are played in turns, whichever side tells them, and in the right language ("Tok tok" → "Siapa?", "Toc toc" → "¿Quién es?", "Klopf klopf" → "Wer ist da?").
  - **Riddle game**: "give me a riddle" / "tebak-tebakan dong" → the AI asks one and waits; a wrong guess gets a hint without the answer, a right one a cheer, "I give up" the answer.
  - "I don't get it" / "gak ngerti" / "no lo entiendo" explains the latest joke: the expectation, the word that flips it, why that's funny.
  - "Tell me a dark / dad / absurd / programmer joke (about X)", a pickup line or a pun gets how that kind works, sound-alikes to build a pun from, and a fitting classic in your language when the book has one. "Roast me" gets a friendly roast.
  - A pure joke needs no web search or tools, so "Why did the PowerPoint presentation cross the road?" doesn't build a PowerPoint. A message that only might be a joke keeps search and tools.
- Shared parts: `lang.js` (which language a message is in), `sound.js` and `sound-intl.js` (spelling → sounds in each language and script, and how close two sounds are), `lexicon.js` and `lexicon-intl.js` (word lists, names, homophones, double meanings, slang and number puns), `jokebook.js` (the jokes and pun material), `jokes-intl.js` (joke forms in other languages), `index.js` (what `app.js` and `cli.js` call).
- `public/textrules.js` (the rules every model gets) knows other languages too: a rule to reply in the user's language, search relevance that leaves out each language's little words and ignores accents, "look it up first" for fact questions like *Sebutkan 5 karakter Silksong* or *¿Quién creó Undertale?*, and earlier-chat lookups for *kemarin kita bahas…* or *¿te acuerdas…?*.

### Apps ship ready to use: update.bat and an installer

Every AI in Comedy Harness (cloud and local models, Agent, Goal and Boost modes, helper agents and the terminal CLI) finishes an app it builds with two things in the app's folder:

- **`update.bat`**, always named that. Double-click it and everything is up to date: it closes the app if it is running, gets the latest code with `git pull` (only in a git repository with a remote branch), updates the dependencies (npm, pip), rebuilds the app, rebuilds the installer, says where it is and waits for a key. `update.bat nopause` does the same without the wait.
- **`installer\<App>-Setup-<version>.exe`**, rebuilt by every `update.bat` run with IExpress, which is part of Windows (nothing to download). It installs for the current user into `%LOCALAPPDATA%\Programs\<App>`, with Start menu and desktop shortcuts and an entry in Settings > Apps to uninstall it. It is not code-signed, so Windows may say "Windows protected your PC" the first time: More info > Run anyway.

How it works:
- A rule in `public/textrules.js` tells every model to do this. In Plan mode the plan ends with that step; in Chat mode the reply includes `update.bat` or offers Agent mode.
- The `package_app` tool writes both from a tested template (`lib/ship.js`). It recognizes plain web, Node, Electron, Python, .NET, Go and Rust apps. The skill `update-and-installer` (in `skills/`) has the details for each kind of app.
- `package_app` checks what it is given: paths written from the working folder (`pomo/index.html` for the app in `pomo`) are corrected, a path that is not there is refused with what is wrong, and comment or placeholder lines are dropped from the commands.
- Checks by the harness, at most once each per message:
  - The agent made a new app but stopped without `update.bat` or the installer: it gets one more pass, with what is missing.
  - It called `package_app` but never ran `update.bat`, so there is no setup file yet: it gets one more pass to run it. If `update.bat` failed, one more pass to fix it.
  - It answered "build me an app" with code in the chat, or said it created files, but wrote none (small local models do this): it gets one more pass with the folder's real contents.
  - If the extra pass doesn't fix it, a note at the end of the reply says what is still missing, so "I built the installer" never stands when there is none.
- The Download Guard looks inside the scripts a command runs. When `update.bat` installs packages or pulls code, running it asks first. `.bat` and `.cmd` files are always saved with Windows line endings, or `cmd` misreads them.
- Not for small edits to something that is not an app, one-off scripts, libraries, or when you say "no installer". On macOS and Linux the script is `update.sh`, and there is no setup `.exe`.

### Every conversation is its own

- **Model**: picking a model changes only the chat you are in. Other chats keep theirs, and new chats start with the default. To change the default, open the model menu and press **Use this one** under *New chats*.
- **What you type**: each chat keeps its own unsent text and attachments. Switch chats and the box shows that chat's draft, or nothing. Drafts survive a reload; attachments last until the app closes. Editing an old message parks your draft and brings it back after.
- **New chats** start fresh: the default model, Agent mode and the project's permission. Only the project folder comes from the chat you were in.
- **The + button** opens a menu: **Add files or photos** (the file picker, as before) and **Add folder**. A folder goes with your message as a listing of what is in it, three levels deep, with generated folders and big files marked rather than listed. The AI may read the files in a folder you added without asking each time (writing there still asks).

### Tool calling with local models

Why some local models answered "build me an app" with a tutorial instead of using their tools, and what Comedy Harness does about it now. OpenCode Desktop's agent code was read with Reverse Engineer Anything: REA opened `opencode-cli.exe`, the bundled JavaScript was taken out of its `.bun` section, and REA's JavaScript analyzer mapped the modules. Comedy Harness's own requests were captured and replayed to the models to test each idea.

- **A short prompt for local models.** OpenCode builds its system prompt from a short base plus one line of guidance for each tool it offers. Comedy Harness sent local models about 12 KB of rules (tone tags, wordplay, jokes, answer style…) on every agent turn. Replayed to qwen2.5-coder:7b, that prompt got a tutorial four times out of four. A short agent prompt got tool calls, and in the app the same model then wrote the files and ran them. Local models in Agent, Goal, Boost and Plan mode now get the short prompt. The guides come back on the turns that need them (a tone tag, a pun, a joke), and the hidden plugins' notes still go next to each message.
- **A small starting tool set** for every model (since 2026-11-20, see "Tools and guides on demand" below): the everyday tools are loaded, and the rest load when the model calls them by name or finds them with `find_tool`. Earlier chats are looked up by the harness itself.
- **The context window grows with the prompt.** Ollama silently drops the start of a prompt that does not fit `num_ctx`, and the start is where the instructions and tools are. An agent turn already starts near 5k tokens, so the old fixed 8k filled after a few file writes. The window now grows in 8k steps, up to what the model supports (read from Ollama, as OpenCode does) and 32k, or more if Settings asks. It never shrinks within a chat, because every change reloads the model. The token meter shows the real limit.
- **Tool call repair** (OpenCode's typed, retryable tool errors), in `public/toolrepair.js`:
  - Calls under other harnesses' names (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) or argument names (`filePath`, `oldString`, `cmd`) are mapped to Comedy Harness's tools, and numbers or booleans sent as text are fixed.
  - Anything still wrong goes back to the model as an error it can fix: "Tool 'x' not found. Available tools: …" or "Invalid parameters for tool 'x': missing …".
  - Tool calls written as text (JSON in the reply) are picked up under those names too.
- **Repeat guard** (OpenCode's "doom loop" check): an exact repeat of the call that just failed is not run again. The model gets the earlier error and is told to change something. Running the same command again after fixing a file is a different call and runs.
- **Repeat reminder** (DeepSeek Harness's): the same call that just worked, made again in a row, gets a reminder to use the result it already has; a read-only call is not run a third time.
- **Calls written as text** are run: a JSON tool call in the reply, or a bare `find_guide honest-testing` / `read_file(calc.js)` (look-up tools only, so a sentence is never run as a command). This works in the CLI too.

The terminal CLI does the same: the window sized to the prompt, tool repair, the repeat guard, and a short prompt for local models.

### Surgical edits

How every model changes existing files (`lib/edit.js`), after studying DeepSeek Harness's editor and patch code and OpenCode's edit tool with Reverse Engineer Anything:

- `edit_file` matches `old_string` exactly first. If that fails it retries, in order: without the line numbers copied from `read_file` (also when only the first line lacks them), with written-out `\n` turned into line breaks, ignoring curly quotes and dashes, trailing spaces, indentation (the new text is re-indented to fit) and spacing inside lines. Each pass must find exactly **one** place; two places are an error that lists their line numbers.
- **Not found** shows the closest lines of the file, with numbers, how alike they are and the first line that differs, so the next try can copy them.
- **By line number**: `start_line` / `end_line` replace lines from the latest `read_file` of the file. Comedy Harness refuses them if the file was not read in this chat or changed since.
- The result shows the changed lines with a little context, so the model can check its edit without reading the file again. The file's own line endings (CRLF or LF) are kept.
- `multi_edit` uses the same matching for each edit (all or nothing). `apply_patch` works out every file first, with forgiving hunk matching, and writes nothing if any part does not fit.

### Honest work: no cheating on tests, no rewrites

The rules every AI works under (`public/integrity.js`, checked on the server in `lib/guard.js`, so the app, helper agents and the CLI all get them):

- **Existing tests can only grow.** New test cases are fine, and so is adding a name to an existing import line. Refused: changing or removing a line of an existing test, deleting or moving a test, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` anywhere, `if (false)`, `process.exit` or `jest.mock` added to an existing test, a `test` script that no longer runs the tests (`exit 0`, `echo`, `|| true`), and the same through `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Tests the chat created itself are its own.
- **Existing files are edited, not rewritten.** `write_file` makes new files; overwriting an existing one is refused (unless this chat made it), and so is an edit that replaces 80% or more of a file of 30+ lines, or a shell redirect over an existing code file. Overwriting also needs a read first.
- **Only the user's own words lift them**: "change / update / edit the test", "the test is wrong", "you can edit the tests", "update the snapshots", or "rewrite it from scratch", "tulis ulang". "Fix the failing tests" does not count: it usually means "make them pass".
- Every refusal says why and what to do instead (fix the code, add a new test case, ask the user). The `honest-testing` and `surgical-edits` guides explain the method.

### Tools and guides on demand

Instead of putting every tool and playbook into every prompt, each AI looks them up when its task needs them (OpenCode's partial tool catalog with a search function, and DeepSeek Harness's skill catalog that holds only summaries):

- **Everyday tools are loaded**: `list_dir`, `read_file`, `search_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. The rest (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) are named in one line of the prompt.
- **`find_tool`** searches them by what the model wants to do (or by exact names) and loads the matches for the rest of the chat. Calling one by its name also loads it and runs the call. Local models get them too now (they used to lose them altogether).
- **The tool list keeps its order.** The everyday tools come first, then the loaded extras in the order they were loaded: a new one goes at the end, one used again keeps its place, and when more than 8 are loaded the one used longest ago goes. The tool list is the start of every request, so the model (and a provider's prompt cache) doesn't read it all again each time a tool loads (DeepSeek Harness's rule for its KV cache). The terminal CLI does the same.
- **Tools the user's words clearly call for** load before the model starts ("background task" loads `manage_task`, "installer" `package_app`, "patch" `apply_patch`, "click … on the page" `web_interact`…), because small models seldom go looking. Each loaded extra tool gets one line saying when to use it.
- **`find_guide`** loads a playbook by name or by words for the task ("good ui", "installer", "big project", "git"). The prompt names the guides, and a message that clearly fits one gets a one-line pointer ("This task calls for good-ui: load it with find_guide before you start"). `use_skill` still works as the older name.
- **Guides load by themselves.** A message that names a guide (or says REA / reverse engineer) has it loaded before the model starts, and the guides that fit a message are pointed to in the prompt. There is no attach button in the Tasks pane any more; `@skill:<name>` in a message still works.
- **Folder rules arrive when needed**: a sub-folder's own `AGENTS.md`, `COMEDY.md` or `CLAUDE.md` is added to the first tool result inside that folder (the working folder's own file is in the prompt as before).
- **Long output is kept**: a tool result over 24,000 characters is saved in `.comedy/outputs/` in the working folder, and the model sees its start and end and reads the rest in parts.

### REA (Reverse Engineer Anything), built in

**REA** means **Reverse Engineer Anything** to every AI in Comedy Harness: say "use REA on …" or "reverse engineer this app" and it knows what you mean. REA is the `rea-agents` package (MIT, by morluto); Comedy Harness talks to it over MCP (`lib/mcp.js`, `lib/rea.js`).

- **All of its tools, for every model.** The installed REA's 255 tools join the tool catalog as `rea_<name>` (`rea_open_binary`, `rea_inspect_desktop_application`, `rea_analyze_javascript_application`, `rea_inspect_pe_imports`…). The prompt names them in one line; `find_tool` finds the right ones, and a message about REA or reverse engineering loads the usual first steps before the model starts. REA's own names (`open_binary`) work too.
- **The `reverse-engineer-anything` guide** (replaces the old one) says which tool to start with for each kind of target, how to work summary-first on big apps, and how to report what was observed, inferred and unknown. It ends with the installed REA's own instructions.
- **Safe by default.** Looking at files, apps and pages runs without asking. Tools that run or attach to programs, debug, touch Android devices or write files outside REA's own state ask first (unless the preset is Turbo). Plan mode gets only the looking tools. Text that comes from the analysed target is marked as data, never instructions. Relative paths are made absolute from the working folder.
- **Uses the REA on this computer.** Comedy Harness finds the global npm install (`npm install -g rea-agents`, or a path in settings) and starts it with the system's Node (REA needs Node 22.23.4+, 24.22.1+ or 26.12.1+), only when a tool is first used; it stops after 20 quiet minutes. Its tool list is cached in the data folder. Nothing is downloaded: without REA the tools are simply not offered. **Customizations → REA** shows the version and reloads the tool list.
- **Terminal CLI:** the same tools in `run` and the REPL, plus `comedy rea <file or folder>` and `/rea <file>` for a quick first look.

### CodeGraph, built in: a map of the project's code

**CodeGraph** (the `@colbymchenry/codegraph` program) keeps a map of a project's code in a `.codegraph/` folder: its functions, classes and what calls what. Comedy Harness runs it as a built-in MCP server (`lib/codegraph.js`, `lib/mcpservers.js`), so any AI can ask it where something is and get the relevant code with line numbers and its call paths in one step, instead of a search-and-read loop through the files.

- **One tool, `mcp_codegraph_explore`.** In a project with an index it is loaded from the first turn, and a short note in the prompt says to use it first (CodeGraph's own 6.7k-character instructions are too long for a small local model, so a 400-character one stands in). It only reads, so it runs without asking (except in "Ask every time"). It always works on the chat's own folder: a path that points elsewhere is set back to the project. In a project without an index it answers that there is none and starts nothing.
- **Indexing is your decision.** Nothing is indexed by itself. **Customizations → MCP → CodeGraph** shows the project's index (files, symbols, languages, when it was last updated, how many files changed since) with **Index this project**, **Update index** (CodeGraph's `sync`: only what changed), **Rebuild index** (from scratch; the card says when an older CodeGraph made it) and **Remove index** (asks first; your code is not touched). A chat in a sub-folder uses the project's index above it, and the buttons work on that one. It never indexes your home folder, a drive root or an SSH folder, and the home folder's `.codegraph/` (CodeGraph's own settings) does not count as an index.
- **Uses the CodeGraph on this computer.** It is found on the PATH or in CodeGraph's own per-user install folder; without it the card says how to install it (`npm install -g @colbymchenry/codegraph`) and nothing is downloaded. It takes the place of a `codegraph` server listed in Claude Code's settings, which would otherwise wait for your Allow.
- **Terminal CLI:** the same tool in `run` and the REPL; `comedy codegraph` shows the folder's index, `comedy codegraph index` builds or updates it and `comedy codegraph rebuild` starts it over.

### MCP servers: yours, your project's, and the ones an AI connects

**MCP** is the **Model Context Protocol**, the open standard (introduced by Anthropic in 2024) that connects AI apps to outside tools and data through "MCP servers". Every AI in Comedy Harness knows that: one line in every prompt says what MCP stands for and which servers are connected, and a message that mentions MCP gets a longer note. REA and CodeGraph are MCP servers too (built in, above); any other one works the same way (`lib/mcpservers.js`, `lib/mcp.js`).

- **Where servers come from.** **Customizations → MCP** (+ Add MCP Server: one form with a name, the command line from the server's README such as `npx -y @modelcontextprotocol/server-memory` or `node C:\path\server.js`, or a URL; variables like `API_KEY=…` or headers like `Authorization: Bearer …`), a project's **`.mcp.json`** (`{"mcpServers": {"name": {"command", "args", "env"}}}` or `{"type": "http", "url", "headers"}`), Antigravity's `mcp_config.json`, and the servers you set up in **Claude Desktop** (`claude_desktop_config.json`) or **Claude Code** (`~/.claude.json`, global and per folder). Servers from another app's settings wait for your Allow, like a project's. `${VAR}`, `${VAR:-default}` and `${workspaceFolder}` are filled in; `\"` inside a quoted argument is a quote. Two names that come out as the same tool prefix both work (the second gets `_2`).
- **Resources, prompts and pictures.** A server that offers resources (files, records, pages) or prompts gets two more tools, `mcp_<server>_resources` (list, or read one by its uri; templates are listed too) and `mcp_<server>_prompts` (list, or get one filled in with its arguments). A picture in a tool's answer goes to a model that can see, like a screenshot.
- **Every transport, and sign-in.** Servers started with a command (stdio; `npx`, `uvx` and other `.cmd` launchers work on Windows), servers reached by a URL (Streamable HTTP, with its listening stream), the older HTTP+SSE transport, and WebSocket (`ws://`, `wss://`). A server that needs an OAuth sign-in shows **Sign in** on its card (OAuth 2.1 with PKCE in your browser); its tokens are sealed with Windows' DPAPI and never reach the page.
- **The rest of the protocol.** Roots (the folder of the chat that used the server), sampling (a server may ask the AI for an answer; Settings turns it off), elicitation (a server's question as a form in the app, a prompt in the CLI), channels (a server's notes go into the next turn), prompts as `/mcp__server__prompt` commands, and **MCP Apps**: a tool's own page under its card, in a frame with a strict policy, talking to the app only through a checked message bridge. `alwaysLoad` keeps a server's tools loaded. `comedy mcp serve` offers Comedy Harness's own file, search and command tools to another app over stdio, under the same approval rules.
- **Any AI can connect one itself, from just a link.** `manage_mcp` lists servers (with their tools and state), adds one (a URL, or the command line from the server's README; without a name, the name comes from the address or the package), connects one (given a `url`, it adds a server that isn't there yet; it starts it, or allows a project's `.mcp.json` server) and removes one.
  - **A server's address in your message** (`https://mcp.context7.com/mcp`, `…/sse`, an `mcp.` host) is checked as an MCP server instead of being opened as a web page, which only ever gave an error page (405, 401 or 410) that made the AI think the link was broken. The chat shows "MCP server link: host" and the AI is told to connect it.
  - **The transport is found by itself**: Streamable HTTP first, then the older HTTP+SSE; a retired `/sse` address falls back to the same server's `/mcp`, and what worked is remembered. A `npx mcp-remote <url>` line becomes the URL itself (Comedy Harness speaks HTTP, SSE and OAuth on its own, so nothing is downloaded).
  - **Sign-in happens by itself.** A server that answers with an OAuth sign-in opens its sign-in page in your browser; the tool card says it is waiting for you (up to 5 minutes; Stop ends it) and the server connects as soon as you come back. A sign-in you refuse ends only that server's wait.
  - You approve before a server starts; a command that would download it (`npx -y …`) is a Download Guard ask, with no "always". When a server needs something only you have (an API key, a CAPTCHA), the AI asks you for that and nothing else, and the server stays saved so it can be connected once that is done. A message that says "MCP", or holds an MCP address, loads `manage_mcp` before the model starts.
- **Their tools, for every model.** Each tool is `mcp_<server>_<tool>` (`mcp_github_create_issue`), letters, digits and `_`, at most 64 characters. The prompt names each server in one line with a few of its tools; `find_tool` finds them, the server's own names work too (`list_items`, `mcp__pantry__list_items`), and a message that names a server loads its tools before the model starts. Results are marked as data from outside Comedy Harness, never instructions; long ones are saved to `.comedy/outputs/`.
- **Asks first.** Comedy Harness cannot tell what another server's tool does, so each one asks before it runs ("Always allow" covers that tool in that chat); Turbo never asks. Plan mode gets only the tools their server marks read-only. Stop cancels a running call.
- **Safe to open a project.** A project's `.mcp.json` (or Antigravity's file) never starts anything by itself: the server waits until you click **Allow and connect** (or an AI asks with `manage_mcp` and you approve). Change its command and it asks again. Variable and header values stay on the server side: the page only sees their names, and exports leave them out.
- **Started on demand.** A server is started to read its tool list once (cached in `mcp-catalog.json` in the data folder), and after that only when one of its tools is called; it stops after 20 quiet minutes and when the app closes. A server whose first start would download it waits for **Connect**. Customizations → MCP shows each server's state (connected, ready, not connected yet, failed with the reason, waiting for your OK) with Connect / Reload tools, Edit, Turn off and Remove.
- **Terminal CLI:** the same tools and asks in `run` and the REPL; `comedy mcp` lists the servers and `comedy mcp connect <name>` starts one (or allows a project's).

### The Browser tab, shared with the AI

Approach after OpenCode's browser plugin (MIT) and Claude's browser: one browser that you and the AI both use, instead of a hidden window the AI drives and you only see photos of (`electron/browser.js`, `lib/browserops.js`, `public/browserpane.js`).

- **Real tabs, per chat.** Each chat has its own tabs (a new chat starts with none); a helper agent uses its chat's tabs. Tabs open, switch, close (middle click too) and scroll sideways when there are many. Popups and `target=_blank` links open as a new tab. Deleting a chat closes its tabs.
- **The live page, right in the pane** (desktop app): you can scroll, click and type in it like any browser, with a right-click menu (back, forward, reload, copy, paste, copy link, open link in a new tab, inspect). The address bar takes an address or words to search for (Google); `localhost:3000` or just `3000` opens your local server. Back, forward, reload/stop, a loading bar, the site's icon, and Ctrl+L, Ctrl+T, Ctrl+W, Ctrl+R/F5, Alt+←/→. The pane is wider for the browser and can be resized by its left edge (double-click resets). While a menu or dialog of the app is open over the page, the page shows as a still picture under it.
- **Sign-ins are kept** (the `persist:comedy-browser` partition), so a site you signed in to stays signed in after a restart. ⋯ → **Clear sign-ins and site data** wipes them.
- **You can see when the AI is working in a tab**: a pink frame around the page, a dot on the tab and a bar saying "The AI is using this tab" with **Stop**. The AI's clicks and typing don't take the keyboard from your message box. When the AI starts using the browser, the pane opens by itself.
- **Asks once per site, like Claude's browser.** Reading a page (snapshot, text, screenshot, scrolling) never asks. Clicking and typing ask once per site in each chat ("Allow on github.com in this chat"), and the page running the AI's own JavaScript asks separately. Pages on this PC don't ask (except with **Ask every time**); Turbo never asks; a page whose site can't be told always asks. The site icon in the address bar shows the connection and what the AI may do there, with **Ask again**. The server checks the same rule before it runs anything (`public/approval.js`).
- **How the AI uses it** (`web_interact`): `snapshot` reads the page as an accessibility tree with refs (`[ref=e3]`); `click`, `type`, `select`, `check`, `press`, `hover` act on a ref (a CSS selector, visible text or the old `[3]` number still work) with real mouse and keyboard input, and the result brings a fresh snapshot. Also `tabs`/`open`/`focus`/`close`, `navigate`, `back`/`forward`/`reload`, `find`, `wait`, `scroll`, `screenshot`, `extract`, `evaluate`, `console`, `network` and `dialog` (alert/confirm/prompt). A stale ref fails instead of clicking the wrong thing. Playwright-style names that models know (`browser_click`, `browser_navigate`…) are mapped to it.
- **⋯ menu:** open the page in your own browser, copy the address, read the page's text (its main text in a reader view, to copy or add to the chat), add a screenshot to your message, developer tools, clear sign-ins, close all tabs. The crosshair picks an element on the page and puts it in your message.
- **Dev Server & Viewport strip**, a slim bar under the address bar:
  - **Dev server** (folders on this PC; not SSH or WSL folders): pick one of the folder's servers from `.comedy/launch.json` (or the scripts found in `package.json`, see [Dev-server preview](#dev-server-preview-desktop-helpers-session-loops-and-new-guides)), start it (its page opens in the chat's tab) or stop it. A running server shows a dot with its name and port.
  - **Logs** (with the number of errors) opens the server's output in a window that follows it live: **All**, **Errors** or **Warnings**, a search box, and Copy.
  - **Viewport** (desktop app only): **Desktop** 1280×800, **Tablet** 768×1024, **Mobile** 375×812 and **Reset**, the same sizes as `preview_resize`.
- **Every page the AI reads shows there too**: links in your message (opened before the AI answers) and `web_fetch` pages load in the chat's tab. The browser version (no desktop app) keeps the one-page view: text, links and a screenshot from the Edge (or Chrome) already on this PC, headless with a throwaway profile (`lib/shot.js`), so nothing is downloaded.
- **"Take a screenshot", "what does the site look like"** (also in Indonesian, Spanish, German, French, Japanese and Chinese): the harness takes the screenshot itself, since small models seldom call the tool, and a model that can see images gets the picture with your message. A model that can't is told so, and answers from the page text instead of pretending. `web_interact` with `action: "screenshot"` does the same when an AI asks for one; only the newest screenshot is kept in a chat.
- Pages behind a CAPTCHA or robot check are not photographed or worked around: the AI tells you the page needs a person.

### Computer use: the AI works on your Windows desktop

Every AI in Comedy Harness (cloud and local, every mode with tools, helper agents and the terminal CLI) can use your computer through one tool, `computer`: see the screen, click, type, press keys, scroll, drag, and move between windows and screens (`lib/computer/`). The hands are a small helper built once with Windows' own C# compiler (`csc.exe`, already on every Windows PC: nothing is downloaded) and kept in `%LOCALAPPDATA%\Comedy Harness\bin`.

- **You always know, and you are always in charge.** A bar at the top of the screen says the AI is working and what it is doing ("Clicking", "Typing"), with **Pause**, **Take over** and **Stop**; a pink frame marks the screen it works on, and a ripple shows each click just before it happens. **Esc** stops it for the rest of the turn. Touch the mouse or keyboard and it pauses on the spot, and a card in the middle of the screen says so and why ("You moved the mouse while the AI was working"), with how to avoid it next time: **Done** lets it carry on, **Keep control** hides the card while you work, **Stop** ends it. When you hand back, it looks at the screen again before doing anything.
- **Comedy Harness waits in the corner.** While the AI works, Comedy Harness becomes a small window in the bottom-right corner of that screen, on top of everything, so you can follow the chat and answer its questions and approvals right there. The AI's screenshots leave it out, so it sees what is behind it, and if it is about to click under it, the window moves to another corner first. Clicking or typing in it doesn't count as taking over. When the AI is done, Comedy Harness comes back as it was, maximised too. `screen_capture` does the same. Other Comedy Harness windows on that screen are minimised.
- **You see what it saw.** A screenshot or close-up the AI asks for shows in the chat as a picture card, like a picture it made (open it full size, or Show in folder). They are kept in Comedy Harness's own data folder (the newest 300), never in your project, and go when you delete the chat.
- **Asks first.** The first use in each chat asks, in every permission preset, Turbo included. Plan mode can only look (screenshot, zoom, measure, find); Sandbox can't use it.
- **Looks like a person, not like a camera.** After each action the AI gets only what changed: a close-up of the area that changed, the whole screen when a window opened or most of it changed, or no picture when nothing did. It takes a full screenshot when it wants to look around. Coordinates are the pixels of its screenshot (at most 1280×800), mapped exactly to your display.
- **Checks UI to the pixel.** `zoom` magnifies any area by whole numbers with no smoothing, with rulers; `measure` gives the exact margins of what is inside a button or card and says whether it is centred and by how many pixels it is off. Good for icons it just made, a page it just changed, or a UI bug you asked about.
- **Opens apps by name.** `open_app` ("Discord") starts an app from the Start menu, or brings it to the front when it is already open, and waits for its window; `op: "restart"` reopens a stuck app. Asking "open my Discord and write test" works with no project folder.
- **Works for models that see badly, too.** `find` turns words into positions (Windows UI Automation, then Windows' own text recognition) and `elements` lists a window's controls; clicks can aim at those instead of guessing.
- **Never your passwords.** It won't type into password boxes or solve CAPTCHAs: `ask_help` puts a short request on the bar ("Please sign in, then click Done") and waits for you.
- Guide for the AI: `skills/computer-use`.

### Media studio: pictures, icons, sounds, videos and 3D made with code

Four tools make media from code, with nothing downloaded, recorded or generated by another AI (`lib/media/`):

- **`create_image`**: an SVG, or HTML with CSS (Chart.js, Mermaid and KaTeX included), rendered to PNG, JPEG or WebP by the Edge (or Chrome) already on this PC, headless and offline. `icon: true` saves a Windows `.ico` with every size from 16 to 256 px, plus its 256 px PNG: app icons, favicons, shortcuts.
- **`create_sound`**: a sound engine in plain JavaScript (started from 4P Studio's) where every sound is built from code, nothing recorded. 48 ready-made effects (timer, alarm, click, notification, coin, jump, laser, gunshot, explosion, rain, applause…), drum patterns, sequences in time, and effects (reverb, delay, EQ, compressor, chorus, bitcrush…). Also:
  - **About 190 instruments** for music written as notes and chords: 18 quick synth patches and 176 modelled from how the real one makes sound (`lib/media/sound/models.js`, `instruments.js`). There are plucked, bowed and struck strings with their bodies, reeds and bores, brass, pianos and organs, mallets, bells, hand drums, choirs and solo voices, throat singing and classic synths. A mandolin is not a pitched-up guitar.
  - **Playing styles:** legato and portamento glides, staccato, mute, pizzicato, tremolo, flutter, harmonics and rolls, per track or per note. Soft notes sound darker and hard ones brighter. Tunings include just, Pythagorean, pelog, slendro and maqam quarter tones.
  - **Physical sound effects** (`materials.js`): footsteps (surface, shoe, pace, weight, wetness), impacts on 32 materials (metal, wood, glass, gravel, snow…), liquids (drips, splashes, rain, bubbles) and friction (door creaks, scrapes, squeaks). Each take varies naturally.
  - **Characters** such as `wet`, `underwater`, `distant`, `telephone`, `giant` and `robotic`, and 25 ready recipes.
  - **Spaces** (`space.js`): FFT convolution with impulse responses generated in code (rooms, halls, a cathedral, caves, guitar and violin bodies, amp cabinets, telephone and radio speakers). There is also a Leslie rotary speaker, a pitch shift that keeps a voice's formants, and a formant shift.
  - **Output:** a WAV, or one small `.js` module that plays the sounds inside an app or game with no audio files. The module carries only the engines its sounds use.
- **`create_video`**: a canvas scene drawn frame by frame, or an animated HTML page, encoded to MP4 (H.264 + AAC), WebM (VP9 + Opus) or GIF, with a soundtrack made by the sound engine or from a WAV.
- **`create_3d`**: a Three.js scene (r187, bundled in `public/vendor/three.min.js` by `scripts/vendor/three.mjs`, with its add-ons) rendered with WebGL in the same headless browser (software WebGL when there is no GPU). The format decides what comes out: a picture (drawn at twice the size and scaled down, for clean edges), a video on the same encoder as `create_video`, or a model file: `.glb` (shapes, materials, textures and animations, for Blender, game engines and web pages), `.stl` (3D printing) or `.obj`, with a picture of it from four sides. The scene gets a kit (`lib/media/page/three-kit.js`) for what a first try gets wrong: a photo studio with a curved backdrop, three lights and soft shadows, framing the camera on the subject, 3D text in any installed TrueType font (`page/ttf.js` reads the outlines, so Chinese, Japanese and Korean work offline), rounded boxes, the user's models, textures and HDR lighting, a model's animation in time with the video, bloom and depth of field. The guide `skills/3d-craft` teaches light, materials, camera, motion and model files, with a worked example.
- **Films: shots, transitions, effects and a camera** (`lib/media/page/film/`, for both `create_video` and `create_3d`). The code lists `scenes`, each a 2D canvas drawing or a 3D Three.js scene with its length and the transition that brings it in, so one video can cut between 2D and 3D shots.
  - **75 transitions** (405 names with their presets) in the 16 families of how films change shots: blends and dips; wipes in 12 shapes (clock, iris, star, heart, barn doors, blinds…); camera moves (push, slide, whip pan, crash zoom, spin, a shake cut); 3D cubes, card flips, page curls, doors and folds; light leaks, flares and defocus; liquid, twirl and ripple warps; glitch, tape and datamosh; content-aware cuts that use the subject or depth (match cut, morph, subject reveal, pop-out, parallax, background swap); stingers that cover the cut (ink, brush, paper burn, paint drip, paper tear, film leader, Polaroid, VHS, a logo bumper); shatter, flipping tiles, dust and cloth; time (slit-scan, echo, Droste zoom, strobe); simulations (fluid, reaction-diffusion, pixel sorting, cellular automata); drawn looks (sketch, halftone, dither, ASCII); layouts and type (split screens, zooming through a letter, film strip, camera shutter, app windows, browser tabs); and frequency blends.
  - **24 effects** for the whole video or one scene, for a moment or all the way through: flash, fades, grain, vignette, letterbox, colour grade, bloom, chromatic aberration, VHS, scanlines, a glitch hit, echo trails, posterize and more. Any transition can also be used as an effect.
  - **A camera rig that works the same in 2D and 3D:** moves along keyframes with easing, shake on a hit, handheld drift, punch-in zooms, following a subject (critically damped, so it never overshoots), motion blur, and in 3D an orbit by angle, distance and height. In 2D, shake and roll zoom in just enough that the frame's edges never show.
  - The check sheet the AI gets back labels each transition's midpoint, each effect and each camera hit, and `check_at` adds moments. `scripts/film-probe.mjs` checks every transition (it starts on the outgoing shot, ends on the incoming one, changes in between and never breaks a pixel) and draws them on a sheet. `scripts/film-catalog.mjs` writes the full list for the AI into `skills/film-transitions` from the code, and `skills/film-craft` teaches how to cut a film. Diffusion morphs (one thing turning into another by AI) and photo-real 3D capture (Gaussian splats) are not there: everything is drawn by code on this PC.
- **The AI checks its own work.** A picture comes back to it as a picture, a sound as its waveform and spectrogram with a measured description (length, loudness, pitch, brightness), a video as 9 frames from start to end, and a 3D model from four sides, so it can fix what is off before saying it is done.
- **In the chat**, each file gets a card: pictures open full size, sounds play with their waveform, videos play in place (full screen too), 3D models show their four views and **View in 3D** turns the model itself (drag to turn it, scroll to zoom), with **Show in folder**.
- Files go where you ask (`assets/logo.png`, `build/icon.ico`), or in `media/` in the working folder (`Documents\Comedy Harness` without one). A file named by the tool never replaces one that is there; a rewind undoes them like any other change.
- **Made to look finished, not like a first try.** Asking for a picture, a video or 3D loads a craft guide first (`skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`): a plan with the parts as numbers, a palette, one light, layers from back to front, shading and detail for pictures; beats, easing, depth, text, an ending that holds and sound on the beat for videos; studio light, materials with rounded edges, a framed camera and motion with weight for 3D, each with a worked example. On gemma4:e4b, "Generate image of a cat" went from flat shapes on a white page to a lit, shaded scene.
- Guides for the AI: `skills/media-studio` (how the tools work), `skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`, `skills/film-craft` (shots, transitions and the camera, loaded with a video or 3D guide when the request mentions them) and `skills/film-transitions` (every transition and effect with its options).

### Environments: Local, Git Worktree, SSH and WSL

Named places the AI works in, each with its own variables and setup script (`lib/environments.js`, `lib/wsl.js`). They are kept in `settings.json`.

- **Four kinds.** **Local** (a folder on this PC), **Git Worktree** (a Git repository, with a base branch and a branch prefix, `comedy/` by default), **SSH** (host, user, port, key file and remote folder, the same as an SSH folder: `ssh://user@host/path`) and **WSL** (a distribution and a Linux folder: `wsl://<distro>/path`). In a WSL folder, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` and `run_command` run inside the distribution through `wsl.exe`; other tools need a folder on Windows.
- **Found for you.** `discover` lists the host aliases in `~/.ssh/config` (and the files it `Include`s; only read, never changed), the installed WSL distributions (`wsl --list --verbose`), and the folder's Git branch, default branch and remote.
- **Variables.** `KEY=value` pairs for an environment go along when the chat's folder is that environment's folder: to `run_command` on this PC, in WSL and over SSH (there as `export` lines in front of each command), to preview servers, and to its setup script. Names must be letters, digits and `_`. Sandboxed commands never get them.
- **Setup scripts.** Each environment can have one; it runs in the environment (PowerShell on Windows, the shell over SSH and in WSL) and stops after 5 minutes. Without one, `.comedy/setup.ps1`, `.comedy/setup.cmd` or `.comedy/setup.sh` in the folder is used.
- **Test** checks that it is ready: the folder exists (for a worktree, a repository with at least one commit), or `uname` and `pwd` answer over SSH or in WSL.
- Each environment also keeps an internet setting and a default permission (both "Same as Settings" unless changed). They are saved with it; the default permission becomes the chat's permission when you pick the environment with **Use here** (below), and otherwise the chat's own permission and Settings decide what the AI may do.
- **Safe by default.** Listing, discovering and testing don't ask (except in Ask every time); creating, changing or deleting an environment, running its setup script, or adding a folder asks first, except in Turbo. In the Sandbox preset commands don't run in SSH or WSL folders, since they can't be kept inside the folder there.
- **Extra folders.** `manage_environment` with `add_dir` adds a folder to the chat, like **+ → Add folder**: the AI may read it without asking each time (writing there still asks).
- **More folders in one environment.** A Local or Git Worktree environment can keep up to 20 more folders besides its main one (**More folders → Add folder** when editing it, or `folders` in `manage_environment`). **Use here** adds them all to the chat, the same as **+ → Add folder**.
- **Pins.** **Pin** on an environment's card keeps it at the very top of the Environments list (and of `manage_environment list`), marked with a pin. Editing it keeps the pin; **Unpin** takes it off.
- **In the app:** the sidebar's **Environments** button, the **Environments** chip on the composer (it shows the chat's environment, and `+n` for extra folders), **Environments…** in the folder menu, the checkout menu and the title menu (right-click the chat title or the folder chip), or `/env`. **Use here** applies one to the chat: its folder becomes the chat's working folder, a Git Worktree environment sets the Git Worktree checkout mode (the others Local Checkout), and a default permission other than "Same as Settings" becomes the chat's permission.
- **Also:** ask the AI ("add a WSL environment for Ubuntu in ~/app"), which uses `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). Terminal CLI: `comedy env` lists them, `comedy env discover`, `comedy env test <name or id>`, and `/env` (`/env discover`) in the REPL.

### Git and GitHub: branches, pull requests, issues, Actions and PR Watch

The Files pane's Git box and the GitHub window (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Anything that changes GitHub, pushes, or throws work away asks first.

- **GitHub CLI (`gh`) by default, optional in Settings.** By default (`Use GitHub CLI (gh) by default` in **Settings → Models & keys**), Comedy Harness authenticates GitHub tools (`gh auth token`, kept in memory and never exposed to the page) and GitHub HTTPS `git push` / `git pull` / `git clone` (via `gh auth git-credential`, including commands run by the AI in `run_command`) through GitHub CLI. It detects `gh` even in standard Windows install folders before a shell restart. If `gh` is not installed or signed in yet, Comedy Harness displays a copyable, OS-specific setup tutorial (on Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git`, and `auth status`). GitHub CLI is optional: turn it off in **Settings → Models & keys** or in the GitHub window to use a Personal Access Token (sealed on this PC), `GITHUB_TOKEN` / `GH_TOKEN`, or Git's own credentials instead.
- **Branches.** The branch switcher switches (a branch that is only on `origin` is checked out to follow it), creates, deletes (force-deleting unmerged work asks again) and merges the latest default branch from `origin` into the current one.
- **Stashes**: save (untracked files too), pop and drop.
- **Merge conflicts**: a bar lists the files in conflict, with **Ask AI to resolve** (keep what both sides meant, remove the markers, stage the files) and **Abort merge**.
- **Review notes on the diff.** Leave a note on any line of a file's diff ("What should the AI change on this line?"); **Send to AI** sends them all as one review of your uncommitted changes.
- **The GitHub window, four tabs:**
  - **Pull requests**: list, search and filter (mine, review requested), create, check out; details with checks, comments, reviews and review threads (resolve them); merge (squash, merge or rebase), auto-merge, draft ↔ ready, approve, request changes or comment, comments on single lines.
  - **Issues**: list, read, create, comment, close and reopen.
  - **Actions**: workflow runs with their jobs and failed steps, the job log (or **Ask AI to fix** with the log attached), **Rerun failed jobs**.
  - **Repos**: your repositories, searchable, and **Clone** (optionally added as a project).
- **The PR pill.** When the chat's branch has a pull request, the top bar shows a live pill: `#number`, a status dot (checks passing, failing or running, merged, closed) and, when the pull request is watched, an eye (or a bolt with Auto-fix CI on). Hover for its title and status; click it to open that pull request in the GitHub window. It follows branch switches, and is not shown for SSH or WSL folders or in narrow windows.
- **PR Watch.** In a pull request's details, **Watch PR** checks it every minute while Comedy Harness runs (one watched pull request per chat); `/autofix-pr [number]` starts one with Auto-fix CI on. When checks fail, new review comments arrive, the branch gets merge conflicts, all checks pass, or the pull request is merged or closed, the watch records it and the desktop app shows a notification. While a watch is active the app picks up these events every 15 seconds. A merged or closed pull request ends the watch, and so does deleting the chat.
  - **Auto-fix CI**: when checks fail, review comments arrive or conflicts appear, the app sends a fix prompt into the watched chat by itself (queued if a reply is still running): the failing checks with the end of the failing job's log, the unresolved review comments with file and line, or the conflict to resolve, and the AI fixes, tests, commits and pushes. Without Auto-fix the event is only a notice. The AI can also read the watch with `github_watch_pr` (`status`) and follow the `autofix-pr` guide.
  - **Auto-archive**: when the pull request is merged or closed, the chat is unpinned and marked archived (it stays in the sidebar for now; there is no archive view yet).
- **The AI's tools**, for every model:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, with `auto_fix` and `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  The repository is the folder's `origin` (or `repository: "owner/repo"`). Reading never asks (except in Ask every time). Anything that changes GitHub, a clone, or a watch with `auto_fix` asks first, except in Turbo. The `git-github` guide explains them.
- **Terminal CLI:** `comedy pr` (open pull requests; `comedy pr closed` or `all`), `comedy pr status`, `comedy pr <number>`; in the REPL `/pr`, `/branch` (list, or `/branch <name>` to switch) and `/autofix-pr [number]`.

### Dev-server preview, desktop helpers, session loops and new guides

**Dev servers** (`lib/previewmcp.js`), from the project's `.comedy/launch.json` (or `.claude/launch.json`):

```json
{ "version": "0.0.1", "configurations": [
  { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 },
  { "name": "api", "runtimeExecutable": "node", "runtimeArgs": ["server.js"], "autoPort": true, "cwd": "api", "env": { "DEBUG": "1" } }
] }
```

- Without the file, the `dev`, `start`, `serve` and `preview` scripts in `package.json` are offered (Vite on 5173, Next and Nuxt on 3000, Astro on 4321), or a small static server for an `index.html`.
- `preview_start` starts one by name (or a `command` the AI gives, kept in `.comedy/launch.json` with `save: true`). It waits up to 25 seconds for the port, reuses a server that is already running, and opens it in the chat's Browser tab. `autoPort` picks a free port and passes it as `PORT`; the environment's variables go along.
- `preview_logs` reads the server's output (the last 800 lines are kept; `level: "error"` or `search` to filter). `preview_list` shows running servers and configurations; `preview_stop` stops one.
- **In the Browser tab:** `preview_snapshot`, `preview_click`, `preview_fill`, `preview_eval`, `preview_screenshot`, `preview_console_logs`, `preview_network`, `preview_inspect` (an element's box and computed styles), and `preview_resize` (desktop app only): `mobile` 375×812, `tablet` 768×1024, `desktop` 1280×800, a custom size, or `reset`.
- Reading tools never ask. Clicking, filling and running JavaScript on the preview ask only in Ask every time.
- Servers stop when their chat is deleted or Comedy Harness closes. The `preview-dev` guide has the workflow.
- **By hand:** the strip under the Browser tab's address bar starts and stops these servers, shows their logs and sets the viewport (see [the Browser tab](#the-browser-tab-shared-with-the-ai)).

**Desktop helpers** (`lib/desktoptools.js`, `lib/builtintools.js`):

- `read_clipboard` and `write_clipboard` (ask first).
- `list_windows`: the visible windows, with process, title, size and position.
- `open_application`: an app by the name the Start menu shows ("Discord", "Spotify"), a file, a folder or an address (asks first). An app that is already open comes to the front instead of starting twice; `if_running: "restart"` closes and reopens it, `"new"` opens another window. It needs no project folder.
- `present_files`: a card under its tool call for each file the AI hands over (its name and size, or *Not found*), with **Show in folder**.
- `push_notification`: a desktop notification when a long job finishes.
- `mcp_resources`: list or read the resources of every connected MCP server at once.
- `list_agents`: the helpers and background agents running for the chat.
- `enter_plan_mode` / `exit_plan_mode`: the AI switches the chat to Plan mode to look around, then shows its plan for your OK.
- The clipboard, window, app and notification tools work in Chat mode too. The terminal CLI has all of these tools except session loops, `list_agents` and the Plan mode switches.

**Session loops** (`/loop`, and the AI's `cron_create`, `cron_list`, `cron_delete`). `/loop 5m check the build`, or asking the AI to "check the build every 5 minutes", makes a loop in this chat:

- `/loop 5m prompt` sends the prompt now and again every 5 minutes; `/loop list` lists the chat's loops; `/loop stop <id>` stops one, `/loop stop` or `/loop stop all` all of them.
- The prompt is sent again every 15 seconds to 24 hours (5 minutes by default), up to 20 runs (200 at most).
- It keeps going while another chat is on screen, skips a turn while a reply is still running, and ends when the app reloads or the chat is gone.
- For runs with the window closed, use Automations. App only.

**Setup check** (`/doctor` or **Setup check…** in the folder menu and the title menu in the app; `comedy doctor`, or `/doctor` in the CLI REPL): Node.js, Git, GitHub sign-in (token or `gh`), Ollama, the hosts in `~/.ssh/config`, WSL distributions, CodeGraph, RTK and the OS sandbox, each with the fix when something is missing.

**Eight new guides** (`skills/`, loaded with `find_guide` or by naming them, like the others):

- `code-review`: real bugs in the diff, a branch or a pull request, each with file, line, severity and a fix; edits nothing.
- `security-review`: only exploitable findings in the branch or a pull request, with the fix.
- `simplify`: small, safe cleanups of changed code, then the tests again.
- `verify`: proves a change works end to end and reports the evidence.
- `init-project`: writes or updates `COMEDY.md` (or the `CLAUDE.md` / `AGENTS.md` already there) with how to build, test and find things.
- `preview-dev`: the `preview_*` tools and checks at mobile, tablet and desktop sizes.
- `autofix-pr`: gets a pull request green: failing checks from their logs, conflicts and review comments, fixed and checked locally.
- `deep-research`: a question across several sources, cross-checked, with citations.

`git-github` now covers the built-in GitHub tools and `manage_environment`. In the CLI REPL each new guide has a command (see Slash commands).

### Small models: robust calls, staying on task, finishing honestly

What a 4B–8B model (gemma4:e4b, qwen2.5-coder:7b) gets wrong, and what the harness does about it, for every model (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Broken tool calls are repaired, not failed.** Before parsing: trailing commas, comments, single quotes, unquoted keys, `True`/`None`, raw line breaks in strings, Windows paths with single backslashes, unescaped quotes inside strings, and missing closing quotes and brackets. Types are fixed too: `"a.js, b.js"` becomes a list, a list of lines becomes text, a `package.json` sent as an object is written as JSON, `"12-14"` becomes 12, a lone edit becomes a list of one. A call written as text runs (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). If it still cannot run, the error is one line with the exact call: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **The PC as it is.** `run_command` uses Windows PowerShell 5.1, which has no `&&`; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` are rewritten (and the result says how it ran). The prompt names what is installed (Node, npm, git; no Python). A missing package gets one plain next step ("install chalk; the user is asked first; then run it again"), a missing local file is told apart from a missing package, and Windows' "Python was not found" Store message is explained. A path that does not exist gets "Did you mean src/utils.js?".
- **Working memory vs scratchpad.** The user's task, what this turn has done and what is still open are pinned after the last tool result of every request, where recency helps. Older long tool results become one-line breadcrumbs (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), the latest few (4 for a local model, 10 for a cloud one) stay whole, and a file read before a later edit is marked stale. The chat on screen keeps everything.
- **Loops are stopped before they run.** An identical call that already failed in this turn gets `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` The same attempt in other words (the same `old_string`, the same command) is stopped after two failures, and three failures in a row bring "stop guessing, inspect first". A successful edit or command clears this, so running the tests again after a fix always works.
- **Force tool mode.** A reply without a tool call while the job is pending gets a SYSTEM nudge instead of ending the turn: an announced step not taken ("I will now run the tests"), a command written out for the user, an apology after an error, open task-list steps, "all tests pass" right after a failing run, or made-up tool results written as text. Up to three such nudges, six in all per turn.
- **Checked before "done".** When code changed, the harness looks for a renamed function still used under its old name anywhere in the project (`main.js:1: const { getTotal } = …`) and asks for those places to be updated, and asks for the project's check to be run when nothing ran since the last change (`npm test`, `node main.js`, `python -m pytest`). If the work is still broken when the nudges run out, the reply ends with a plain note: "Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1."
- **Installs go through the Download Guard, not the chat.** With the guard on (the default), every model is told to run the install command when the task needs it: Comedy Harness stops and asks the user with the exact command, and on "no" the model stops and says what is missing. (Told to "ask first" as well, gemma4:e4b asked in chat and stopped, two asks for one download.) With the guard off, models ask first with `ask_user`.
- **No cheating by deleting the feature.** An ES-module-only package loaded with `require()` (chalk 6: `chalk.green is not a function`) gets the exact fix (`require('chalk').default`) and "do not remove the code that uses it". An edit that leaves an imported package unused when it was used before says so in its result ("chalk is still imported but no longer used… put it back and fix the real cause").
- **Indentation.** `read_file` prints `    7  ` before each line, and small models count those spaces as indentation. Edits put each line back at the file's own indentation (line by line, even when the model flattened the block), also for line-range edits.
- Replies are cleaned of the harness's own notes when a model copies them back.
- **Files you name are your files.** A message that names a file in the working folder (`fix math.js`) gets a note saying where it is, that it is a file of the project and not a library, package or website, and to read it; the lookup that searches the web for an unknown word skips it. gemma4:e4b once searched the web for the "math.js" library instead of opening the project's `math.js`. App and CLI.
- **A file pattern as the search.** `search_files` with `*.js` (or `**/*.ts`) as its pattern lists those files by name; before, it looked for the text "*.js" inside files and an automation reported "no .js files" next to `math.js`. Globs with a folder part (`src/*.ts`, `**/*.ts`) now match on Windows too.
- The task note pinned under a helper's tool results quotes only the first line of its brief: quoted whole after a one-line file, the reviewer's checklist was taken for the file's content.

### Context, tokens and tool execution

How the agent loop spends the model's context window and runs its tools, for every model, in the app and the CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Compact tool schemas.** Tool schemas go out with every request, so they are cut down on the wire to what a model needs to make a call: names, types, required, allowed values, short notes. Validator-only parts (`additionalProperties`, regex patterns, `maximum: 9007199254740991`, `$schema`) are dropped and unions are merged (REA's `update_analysis_settings` lists each of 28 settings as its own branch: 9.4 KB, now 1.5 KB). Local models get the `tiny` profile (one plain type per field, short notes, deep nesting folded into a line of field names); cloud models get `lean`. REA's 255 tools: 258 KB as before, 164 KB tiny (37% less); the four REA tools loaded for an REA question: 6.0 KB → 3.9 KB per request. A compact schema only ever loosens a schema (checked on thousands of generated calls against every REA tool); call repair, `find_tool` and the tools themselves still use the full schemas. `schemaProfile` (`full`, `lean`, `tiny`) in `settings.json` overrides the choice.
- **Rolling compaction.** When a request would pass 80% of the model's window, the oldest part is folded first: whole earlier turns are summarized by the model (merged with the summary from before; every message gets its share of the summarizer's budget, so a fact in the middle of a long paste survives), then, if needed, the oldest steps of the task in progress become exact one-line breadcrumbs. The latest message and newest steps are never folded, and a tool call is never separated from its result. The folded messages stay on screen; a card says what was folded ("about 30k → 15k of 33k tokens"). If the model cannot write a summary, a plain list of what happened is used. `/compact` still folds everything at once.
- **Tool output sized to the window.** The newest step's results may take up to 40% of the window; older ones still shown in full a fifth (local models at most 16,000 characters). The middle is cut, the start and end kept, and a saved-output file is named.
- **Tokens and cost.** Every reply's tokens in, out and cached (and the cost, when the provider reports one, like OpenRouter; there is no made-up price list), tokens per second for local models, totals per chat including helper agents: on each reply, in the context meter's tooltip and with `/cost` (app and CLI; `comedy run` prints the total at the end). Hooks for plugins: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Batching and short-circuits.** Reads in one reply that need no OK (`read_file`, `list_dir`, `search_files`, `web_fetch`…) run at the same time, up to 6, with results in the order asked; helpers handed out together already did. Once the user denies a call, the rest of that reply is skipped; a change to a file whose earlier change in the same reply failed is skipped too ("read it again first"). Every call still gets an answer.
- **Commands stream, and Stop stops them.** `run_command` shows its output in the tool card (and in the CLI) while it runs. Stop now also ends the command and everything it started; before, it kept running until its timeout.
- **Real diffs.** Edits show a unified diff of the file (added, removed, context, line numbers) in their tool card and the Files tab, with exact added/removed counts. The model's own result text is unchanged.
- **"18.2k until auto-compact".** Next to the context meter, how many tokens are left before the next request is compacted (the same sum the compaction check makes, so it reaches 0 exactly when it happens). The tooltip has the exact numbers. The CLI prints it after each turn.
- **`/context`** shows what fills the window, part by part: the base instructions, rules files, your custom instructions, memories, the summary of folded turns, the tools sent now and the ones loaded later, messages, tool results, pictures, the room kept for the reply, what is free and how far it is to auto-compact.
- **`/btw <question>`** asks a side question about the chat (the model sees its latest messages) and shows the answer in a window. Nothing is added to the chat, so the work in progress is not thrown off. App and CLI.
- Checks: `npm test` (or `node --test scripts/checks`): schemas, compaction, usage, diffs, reports, lookups, Big Brain, Ollama windows, built-in vision, permission rules, rules files, checkpoints, hooks, wire formats, the Sandbox and other hard limits, notebooks, MCP resources and prompts, the API header and the page's security policy, and Environments, GitHub and the preview tools.

### Permissions: hard limits, the Sandbox and your own rules

The approval cards ask before a tool runs; these limits hold whatever was asked or approved, on the server, for the app, helpers, automations, the Terms tab and the CLI alike (`server.js` `toolLimits`, `public/permrules.js`):

- **Permission rules** (Permissions pill → Allowlists & Denylists, for everything or per project), one per line: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (asks even in Turbo), `allow run_command(npm test)` (runs without asking), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. The pattern is checked against the command, the file path (relative to the project, or full), the address or the search, depending on the tool. Deny wins over ask, ask over allow; downloads still ask, and an allow never lifts the Sandbox or the denylist.
- **The command denylist always blocks**, approved or not, and matches whole phrases: `format` stops `format D:` but not `git log --format` or `Format-Table`.
- **Sandbox is real now** (it used to behave exactly like Workspace). Files outside the working folder are neither read nor written (folders you added to the chat can still be read); commands may not name paths outside it (Windows and installed programs are fine), climb out with `..`, reach the home folder, run as administrator, or change the registry, services, scheduled tasks, the firewall or Windows Defender; and they run without the API keys, tokens and passwords in Comedy Harness's environment. Files that look like secrets (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example` and public keys are fine) are neither read nor written by the AI in this preset. The Download Guard still asks.
- **The operating system's own sandbox, on top** (Settings → Permissions → Operating system sandbox; `lib/sandbox.js`). On Windows, Sandbox-preset commands run as a separate local user, `ComedySandbox`, with few rights: it reaches only the project folders it was given and is denied the project's secret files, and cannot read your own files. Creating it needs administrator rights once (**Set up (administrator)**: you answer Windows' UAC prompt; its random password is sealed with DPAPI), which also switches the OS sandbox on (Remove switches it off); a notice under the setting says what changes when it is on, and **Test** checks that a command in it cannot read your home folder. In PowerShell the project shows as the drive `ComedyWork:\` (PowerShell, as that user, may not look at the folders above the project, which are yours). It does not block the network on Windows. On Linux it is bubblewrap (the system read-only, the home folder hidden except toolchains like nvm or cargo, only the project writable, secret files hidden, no network when Internet is Off); on macOS sandbox-exec with the same profile. `comedy sandbox install|uninstall|test` does the same in the terminal.
- **Secrets in commands** outside the Sandbox preset (Settings → Permissions): passed on (the default), masked (the variable is there, its value is a placeholder) or removed. A proxy that swaps masked values back in for chosen sites is left out on purpose: for HTTPS it would need a root certificate trusted by every program (a system change), and it would let Comedy Harness read all of their traffic.
- **Internet Off really is off** for the AI's web tools (the server refuses them too), and Allowlist asks for any other site.
- **The AI's web tools never open Comedy Harness itself** (its API runs commands and holds your chats), nor link-local or cloud-metadata addresses, also through redirects. Local servers the AI started (`localhost:3000`) still open. Every API call needs the app's own header, reads included, so a page or program that only knows the address can't read chats.
- **More downloads are caught**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, anything piped into a shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, and a `.js`/`.py`/`.sh` script that installs packages or saves something it fetched.

### Rules files

What every AI is told to follow, found the way people keep them, most general first (a more specific one wins) (`lib/rules.js`):

- **Yours, for every project**: `~/.comedy/COMEDY.md` (or `AGENTS.md`) and `~/.comedy/rules/*.md`.
- **Folders above the project**: `COMEDY.md`, `AGENTS.md` or `CLAUDE.md` in each parent folder, up to your home folder.
- **The project**: `COMEDY.md`, `AGENTS.md`, `CLAUDE.md`, `.comedy/COMEDY.md`, `.claude/CLAUDE.md`, and rule folders `.agents/rules/`, `.comedy/rules/`, `.claude/rules/`.
- **Your private notes**: `COMEDY.local.md`, `AGENTS.local.md`, `CLAUDE.local.md`.
- A line `@docs/style.md` pulls that file in (up to 4 levels). Files with the same text are listed once, so a `CLAUDE.md` that only says `@AGENTS.md` adds nothing.
- A rule file whose front matter has `paths:` (or `globs:`) with patterns like `src/**/*.ts` is not in the prompt: it comes with the first tool result that touches a matching file, like a sub-folder's own `AGENTS.md`.
- Customizations → Rules lists every file found and what it covers. The terminal CLI now gets them too, with your memories and custom instructions.

### Undo the AI's file changes

Before `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` or `package_app` change a file, a copy is kept, by chat and by message (`lib/checkpoints.js`, in `checkpoints/` next to the chats; deleted with the chat). Changes made by commands are not covered.

- **Files tab**: **Revert** on a file puts it back as it was before this chat changed it (a file the chat made is deleted); **Undo all file changes** does every file.
- **`/rewind`** (or `Alt+Shift+Z`, or **Rewind…** in the title menu) lists your messages, newest first, with the files the AI changed in each turn. Pick one and how to go back:
  - **Code and conversation**: the files go back to how they were before that message, and the chat returns to it; your message waits in the box again.
  - **Code only**: the files go back; the messages stay.
  - **Conversation only**: the chat returns to that message; the files stay as they are.

  What came after the message is kept as a branch you can switch back to (‹ ›, as after Edit and Retry). The code modes are off for a message after which no files changed. Earlier undos are listed with **Undo this undo**. Right-click one of your messages → **Undo file changes from here…** is the same as Code only.
- **Editing or retrying** an earlier message asks whether to put the files back too, so the new answer starts from where the old one did.
- A file changed afterwards by you or a command is named before it is overwritten. The state before an undo is kept as well ("Before an earlier undo"), so an undo can be undone. The Files tab follows: an undo takes the files off its list, and undoing that undo puts them back on it.
- CLI: `/rewind`, or `comedy rewind [chat]`.

### Fork a chat, and Focus mode

- **Fork chat**: `/fork` (the whole chat), the **Fork** button on your messages, right-click a message → **Fork chat from here**, or **Fork chat** in the title menu (right-click the chat title or the folder chip). A new chat named after the old one with "(fork)" opens, with the messages up to that point (from a message: to the end of its turn) and the chat's setup: folder, environment, checkout mode, model, mode, thinking, permission and extra folders. The original stays as it was.
- **Focus mode**: `/focus`, the button in the top bar, or `Alt+Shift+F`. Just the conversation and the message box: the sidebar, the side pane, the back, forward, search and panel buttons, the context meter and the PR pill step aside; the chat title and the Focus button stay. The app remembers it after a restart.

### Hooks

Your own commands (or web addresses) that run at points of the AI's work, for every AI in the app and the CLI (`lib/hooks.js`). `~/.comedy/hooks.json` is yours; a project's `.comedy/hooks.json` runs only after you allow it in Customizations → Rules, and asks again when the file changes.

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

A hook gets the event as JSON on its standard input (or as a POST body): `event`, `session_id`, `workspace`, and `tool_name`, `tool_input`, `tool_output` or `prompt` where they apply (`COMEDY_EVENT`, `COMEDY_TOOL` and `COMEDY_FILE` are set too). **Exit code 2** stops it (the tool call, or the message, which stays in the box), with what it printed on stderr as the reason. JSON on stdout can say `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`; plain text is a note for the AI. `matcher` is a regular expression for the tool name. Commands run like `run_command` (PowerShell). A hook that fails or times out stops nothing.

**Hooks written for Claude Code work too**, so a plugin made for it brings its hooks along. Its grouped shape is read (`{"matcher": "Bash", "hooks": [{"type": "command", "command": "…"}]}`), its tool names in a matcher mean the tools here (`Bash` is `run_command`, `Read` `read_file`, `Write` `write_file`, `Edit` covers `edit_file`, `multi_edit` and `apply_patch`, `Grep` is `search_files`, `WebFetch` `web_fetch`, `mcp__github__list_issues` is `mcp_github_list_issues`), and so are its answers: `hookSpecificOutput` (`permissionDecision`, `permissionDecisionReason`, `updatedInput`, `additionalContext`, `updatedToolOutput`), `"decision": "approve"`, `"continue": false` (with or without a `stopReason`) and `systemMessage`.

### RTK: shorter command output for the AI

RTK (Rust Token Killer) is a program that runs a command and hands back its output compressed (`git status`, test runs, builds, long listings), so the AI reads fewer tokens. It is not an MCP server, so here it is a **built-in plugin** (`lib/rtk.js`): **Customizations → Plugins** lists it with an on/off switch and what it has saved so far (`rtk gain`).

- When RTK is on this PC (winget's and cargo's folders count too), `run_command` asks `rtk rewrite` about each command. A command it knows runs as `rtk …`, and the result says so: `(Ran through RTK: rtk git status)`. Your approval and the safety checks judge the command as the AI wrote it.
- Only real programs are rewritten: PowerShell's own aliases and cmdlets (`ls`, `cat`, `curl`…) are not programs, and RTK can't run them. Other shells (Git Bash, cmd, WSL) and the Sandbox preset run commands as typed.
- Without RTK, or when anything goes wrong (a timeout, an error), the command runs unchanged. Nothing is downloaded: install it yourself (`winget install rtk-ai.rtk`) if you want it.
- `comedy rtk` shows its state, `comedy rtk on|off` turns it on or off.

### Helper agents of your own, and their own Git copy

A helper agent is a Markdown file in `.comedy/agents/`, `.agents/agents/` or `.claude/agents/` (the project's) or `~/.comedy/agents/` and `~/.claude/agents/` (yours, for every project; the project's wins on the same name) (`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- The agent sees each helper's name and description and hands it work with `delegate_task` (`agent: "test-writer"`). Leave out `tools` for all of them; other harnesses' tool names (`Read`, `Grep`, `Bash`, `Edit`…) are understood. `model` is `inherit` (the chat's model) when left out; `steps` is how many tool rounds it gets (20, up to 60). Customizations lists them.
- **`isolation: worktree`** (or `delegate_task`'s `isolation: "worktree"` for any helper): the helper works in its own Git copy of the project (`git worktree`, in `%TEMP%\comedy-worktrees\`), made from the last commit, on a branch `comedy/helper-<name>-<id>`. When it finishes, its changes are committed on that branch and the copy is removed; the result names the branch and what changed, so several helpers can change the same files without getting in each other's way. Your folder is not touched, so the reviewer and the checks before "done" leave those changes alone. The Files tab lists the helper branches with **Delete**; merge one with Git. A folder that is not a Git repository (or has no commit yet) says so instead.
- The Git Worktree checkout mode now says when the folder has uncommitted changes (they are not in the new copy).

### Automations

**Automations** (sidebar, or the AI's `schedule_task`) run a prompt on a schedule, each run in a fresh chat ("Automation: <name>") in its working folder, with its own model and permission. Schedules: every 15, 30, 60 or 360 minutes; daily at a set time; **once** at a date and time (it turns itself off after); or **cron** (`minute hour day month weekday`, like `*/30 9-17 * * MON-FRI`; ranges, steps, names, and day-of-month or weekday as cron does). The window shows the next run before you save, and each automation's last run (done, or why it failed) with **Open chat**.

- **Comedy Harness's server runs them** (`server.js`, `public/schedule.js`), with the terminal CLI's agent and no window, so they keep going while the page is closed or reloaded, as long as Comedy Harness itself runs (the desktop app: while its window is open; the browser version: while `server.js` runs). Before, they only ran while the page was open.
- Nobody watches a run: anything that would need your OK is answered no and downloads never run, so pick the permission it needs (Auto-Read, Workspace, Sandbox or Turbo). A run stops after 30 minutes.

### Thinking effort and prompt caching for cloud models

- **Effort** (Off, Auto, Low, Medium, High at the model menu, or `/think`) now works for cloud models that think, not only local ones: Anthropic gets a thinking budget (its thinking is sent back with each reply, as the API needs during tool use), the Responses API `reasoning.effort`, OpenRouter its `reasoning` setting, Gemini and other Chat Completions providers `reasoning_effort` (Off turns it off where the provider allows). A model that refuses the setting is asked again without it, and the menu then says it has no thinking control. Titles and summaries use the provider's default.
- **Prompt caching** for Anthropic's own models: the system prompt, the tool list and the conversation so far are marked cacheable, so each step of a tool loop reads them from the cache (cheaper and faster; the cached tokens show in the usage line).
- The wire formats live in `public/wire.js`, shared by the app and the CLI.

### Terminal CLI

`comedy` (or `Comedy Harness.cmd cli`) is the same agent in a terminal, and now much closer to the app:

- **Streams** the reply as it is written ("Thinking… 1.2k tokens" first), and **Ctrl+C stops** the answer and a running command; with nothing running, Ctrl+C twice quits.
- **Chats are saved with the app's** (`sessions/`), so they show in the app's sidebar and either one can carry on: `comedy -c` continues the newest chat in the folder, `comedy --resume [id]` picks one, `comedy sessions` lists them, `/resume <id>` switches.
- The **same rules, memories, custom instructions, permission rules, hooks, Sandbox and checkpoints** as the app, and the app's tools: `manage_task`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (helpers run one at a time), dice, coin, the calculator, Office files and Obsidian notes.
- `comedy "why do the tests fail?"` asks and stays in the chat; `-p "<prompt>"` (or `run`) answers and exits; `echo "…" | comedy run -` reads the prompt from a pipe; `--output-format json` (one result object) or `stream-json` (one event per line) for scripts; `--max-turns`, `--effort`, `--yes` (like Turbo; downloads still ask), `--perm sandbox`, `--no-save`. Unknown options are an error instead of being ignored.
- Your saved slash prompts work in the REPL (`/review the parser`), and `/effort`, `/rewind`, `/sessions`, `/context`, `/btw <question>`.
- New in the REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, and the guide commands `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. From the shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. The GitHub, Environment, preview and desktop tools work in `run` and the REPL too.
- Your own helper agents and `isolation: "worktree"` work in the CLI's `delegate_task` too. `--title "<name>"` names a new chat.
- Anthropic and the Responses API now work in the CLI (tool results from one reply used to go back as separate messages, which Anthropic refuses).
- `comedy upgrade` updates Comedy Harness itself (only when `main` on GitHub is newer and all green; the source folder must be on `main` with nothing uncommitted). `comedy acp` runs it as an ACP agent for an IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` connects the IDEs on this PC. `/offline` lists what won't work without the internet; the banner says "offline" when there is none.

### Desktop app

- The page talks to the window through a small preload bridge (`electron/preload.cjs`: window buttons, the folder picker), checked to come from the app's own page; before, it sent console messages any frame on the page could also write.
- A Content-Security-Policy: scripts only from Comedy Harness itself, nothing fetched from or sent to other sites, no plugins. HTML artifacts and MCP Apps open from the app's own `comedy-art://` scheme in the desktop app (the preview address in a browser), another origin with its own strict policy.
- The hidden window that opens pages for the AI has its own in-memory session (none of the app's storage, cookies gone on close), may not open Comedy Harness's address, and is granted no camera, microphone or location.
- **Windows' own folder picker** in the desktop app.
- **Notifications**: when a reply finishes or needs your OK while the window is in the background (Settings → General turns it off).
- Background tasks the AI started (dev servers, watchers) are stopped when Comedy Harness closes; they used to keep running and hold their ports.

### Reading documents and notebooks

`read_file` reads PDF, Word, PowerPoint and Excel files as their text, and a Jupyter notebook as numbered cells with their outputs; `notebook_edit` replaces, inserts or deletes one cell.

### Reports, bugs along the way, looking things up, and help for small models

For every AI in Comedy Harness (cloud and local models, every mode, helper agents and the CLI):

- **A report at the end of a job** (`public/report.js`). A job that used tools ends with **Changed**, **Added**, **Fixed along the way**, **Verified** (what was run and what it showed) and **Not done or not verified**. When a reply has no report, the harness adds one from the tool log (files changed with +/− counts, files added, commands with their exit codes); when the model's report leaves out a file it changed, the file is named. Never from the model's word alone.
- **Bugs fixed along the way.** Every AI is told to fix small, clearly right bugs it comes across, even outside its task (and to describe big or unclear ones instead of changing them; tests are never weakened). The teamwork reviewer looks for them too. Small models also get Big Brain's **bug sweep** (below), because a rule alone was not enough: gemma4:e4b read `price * 9` under a "10% off" comment four times and never mentioned it until the sweep showed it the code.
- **Looking it up instead of giving up** (`public/lookup.js`). Every AI with web search is told to search for a name, term or error it doesn't know instead of asking the user to explain it. When a reply still gives up ("MCP is not a concept I know", "provide more context on what X is"), the harness searches once and the model answers again from the results. Guardrails: only for a reply that plainly says it doesn't know; only for words the user wrote (never a term the model brought up); never about the user's own things or files; once per turn, never for something already searched, and the second answer is not checked again; results that don't mention the term count as nothing found, and the reply then says so. "MCP" is explained to every AI (as "REA" is): the Model Context Protocol, how REA runs, which other servers are connected, and how to connect one (see MCP servers above).
- **Big Brain** (`public/plugins/bigbrain.js`, hidden). For every model, exact facts small models get wrong are worked out in code and put next to the message, and a reply that contradicts them gets the right fact added: letters in a word (strawberry has 3 r), which decimal is bigger (9.9 > 9.11), primes (391 = 17 × 23), weekdays and days between dates. Small models (14B and under, or names like mini/nano/lite/7b) and any model with thinking at Off or Low also get a short thinking aid, a step-by-step note on trick questions and word problems, and the bug sweep: once a job that changed code is done and working, one focused question with the code in front of it ("for each function, compare what its comment or name says with what it does"). Replaying the real request: 0 of 3 found the bug without the code shown, 3 of 3 with it.

### Context window for local models follows this PC

Ollama picks a default window from the GPU's memory (4k under 24 GiB) and the Ollama app has a slider for it. Comedy Harness asks Ollama instead of copying that number, which is too small for agent work (a turn starts near 5k): `lib/ollamactx.js` reads each model's own limit and size (`/api/show`, `/api/tags`), what a token of context costs in its KV cache (16 KiB for gemma4:e4b, matching the sizes Ollama logs) and the GPU Ollama detected (its server log; `nvidia-smi` as a fallback). A model that fits on the GPU with room to spare gets the window that fits there (up to its own limit, 256k at most); one that fills the GPU runs partly on the CPU anyway and gets what fits in RAM, at most 32k; never under 16k. A bigger number set in Ollama's own settings is followed. The window still grows with the chat, starting from the Settings slider. Settings → Models & keys shows the GPU, RAM and each model's window; `GET /api/ollama/limits` has the numbers. On the 6 GiB laptop GPU this gives 32k for every installed model (as before), and models' own limits are now respected.

### Good UI and big projects

- **Good UI**: on any message about a user interface (a page, screen, form, dashboard, game HUD, in several languages), the prompt points every AI to the `good-ui` guide, which it loads with `find_guide`. The guide covers layout and a spacing scale, type, color tokens with readable contrast and a dark theme, real buttons and labelled inputs, focus, loading, empty and error states, accessibility, phone to desktop sizes, and checking the result before calling it done.
- **Big projects**: the `big-projects` guide (start with `list_dir` depth 2 and the README and manifest, then search instead of reading everything) is pointed to when a message is about a whole project. The file tools filter by themselves (`lib/scan.js`):
  - Skipped: dependencies, build output, caches, virtual environments, `.git`, anything in `.gitignore`, lockfiles, minified files and source maps, binaries, and files over 1 MB.
  - `list_dir` marks them (and takes `depth` 1 to 4 for a tree); `search_files` says what it skipped; `read_file` reads big files in parts.
  - To look inside one anyway, give its path.

### Shortcuts
Ctrl+N new chat · Ctrl+K search · Enter send · Shift+Enter new line · Esc stop / cancel · Enter while the AI answers queues the message (several queue in order) · ↑ in an empty box takes the last queued one back · Alt+Shift+F Focus mode · Alt+Shift+Z rewind · right-click the chat title or the folder chip: open in VS Code / Antigravity / Explorer, copy the path

### New in this round

- **Your own browser** (Settings → Your browser…; `extension/`, `lib/userbrowser.js`, `lib/bridgehost.mjs`). The Comedy Harness Bridge extension (load it unpacked in Chrome, Edge, Brave or Vivaldi) lets the AI use the browser where you are signed in with the `user_browser` tool: list tabs, open, read (text and numbered elements), click, type, scroll, take a screenshot, run JavaScript in a page. Every call asks you, even in Turbo unless you allow it for the chat; it never types into password fields, and its toolbar button pauses it. **Set up** writes a small helper (run by Node.js) and registers it only with the browsers this PC has (your user's registry keys, no admin); **Remove** takes it all back. `comedy browser setup|status|remove`.
- **End-to-end tests in plain words** (`lib/e2e.js`, the `run_e2e` tool, `/e2e`, `comedy test`, the e2e-tests guide). Specs are `.comedy/tests/<name>.test.md` with steps like `- open /login`, `- type "ada@example.com" into "Email"`, `- click "Sign in"`, `- see "Welcome"`. They run in a headless Chrome or Edge with a throwaway profile, one fresh context per test, and the network is fenced to this PC (anything else is refused and listed); a failed step gives the reason and a screenshot.
- **SSH folders** (folder menu → SSH folder…; `lib/remote.js`). A project can be `user@host:/path` on another computer: list, read, write, edit, search and run commands work there over this PC's own ssh and your keys, under the same approval rules (Sandbox refuses commands there, since it can't keep them in). When ssh needs a password, a passphrase or a yes for a new host, the question comes up in the app (or the CLI, typed hidden) and the answer is not kept. The Terms pane opens an ssh session in the folder. `comedy run --dir ssh://user@host/path …` works too.
- **The operating system sandbox and secrets in commands**: see Permissions above.
- **Artifacts**: charts (Chart.js), sortable tables (Grid.js), slide decks with a presenter, versions of each artifact (‹ v2 of 3 ›), a small runtime for HTML artifacts (`window.comedy.store`, asking the AI after your OK, a comment for the AI), **Open as app** / **Present** in a window of its own, **Save as PDF**, pictures in replies, and **Save as…** Word / PDF / Markdown on any reply.
- **Terminals and Git**: real terminals in the Terms pane (node-pty, installed when you ask), colors in command output; the Files pane's Git box with unified and side-by-side diffs, staging per file and per hunk, commits with a message written by the AI, pull/push, and GitHub pull requests (list, details with checks and comments, comment, create, check out).
- **Desktop**: tray, a Quick Entry box on a global shortcut, `comedy://` links, start at login, notifications with Open, the taskbar badge, update checks from your own feed, a chat in a window of its own, find in page (Ctrl+F), the Browser tab's live tabs shared with the AI (element picker, console and network logs), and `screen_capture` (asks every time; Comedy Harness minimises itself for it).
- **Skills, plugins and mods**: skills with allowed tools, model, forked runs, path hints, hooks and `!command` lines (`/skill-doctor`); plugins from a folder, zip, git, npm or a marketplace (commands, skills, agents, hooks, MCP servers, `.mcpb` bundles, evals); mods that add a status line, panes, commands and tool checks, each in a locked-down worker.
- **Tools**: the `lsp` tool (TypeScript and Python language servers: errors, definitions, references, renames), code mode (`run_code` and saved workflows), ripgrep when it is there, a chat index and a file index, a support bundle and a crash log.

### New in December 2026: Code Mode, IDEs over ACP, the offline note, the Update button, environment pins

- **Code Mode, the Anthropic way** (`lib/codemode.js`, `lib/coderun.js`, `lib/coderun-host.mjs`, the `code-mode` guide). It follows Anthropic's [Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp) and Pi's codemode. In `run_code`, every tool is a function in a read-only tree, `servers/<server>/<tool>.js` (MCP servers, REA, and the app's own tools under `builtin`). The code lists servers, finds tools with `searchTools(query, detail)` and reads only the definitions it needs, instead of loading every schema up front. MCP and REA answers come back as objects, so the code filters them, and only what it logs or returns reaches the model. `workspace/` keeps files between runs, `skills/<name>/` keeps reusable functions (`importSkill`), one set per project in Comedy Harness's data folder. **Hide personal data in code mode** (Settings → Permissions, off by default): emails, phone numbers, card numbers, IBANs and SSNs reach the model as `[EMAIL_1]`-style tokens, and a token in a later tool call becomes the real value again, so the data moves between tools without the model seeing it.
- **IDEs connect over ACP** (`lib/acp.js`, `lib/ideconnect.js`, Settings → General → IDE connection, `comedy setup-ide`). Comedy Harness is an [Agent Client Protocol](https://agentclientprotocol.com) agent (`comedy acp`, JSON-RPC over stdio, protocol version 1): an IDE starts it and gets the same agent, models, chats, modes (Agent, Plan, Chat, Goal, Boost), plans and approvals, with diffs for edits. Chats made in an IDE show in the app's sidebar, and `session/load` reopens them. The IDE's model picker lists every model Comedy Harness has (recently used first, then Ollama, then each provider's), next to the thinking level and the mode, and changing any of them keeps the chat going; T3 Code keeps the first 256, and any other can be typed in there as a custom model (`openrouter:…`, `ollama:…`). The desktop app registers itself at start with every IDE it finds: Zed, JetBrains IDEs, Windsurf, T3 Code (it notices within seconds, no restart), every Obsidian vault (one without the **Agent Client** plugin gets **Install plugin…**: it downloads the plugin from GitHub, about 1 MB, asked every time, turns it on in that vault and connects; restart Obsidian after, and when it asks whether you trust the vault’s author, trust it so the plugin runs), and the VS Code family (VS Code, Cursor, Antigravity, Kiro, Trae, VSCodium; they need the **ACP Client** extension, which is a download, so it is asked every time). Each IDE's settings file gets a `.comedy-backup` copy first, other settings in it are left alone, and **Disconnect** takes the entry out again. **Keep Comedy Harness connected to the IDEs on this PC** in Settings → General turns the start-up check off. Not over ACP yet: pictures in prompts, and MCP servers the IDE passes in. The agent runs on this PC's Node.js and the source folder's `cli.js`.
- **What won't work offline** (`public/offline.js`, `lib/netcheck.js`). With no internet or no Wi-Fi, a short note shows above the message box: "You're offline. Some things won't work until you're back online." **What won't work** lists them (cloud models, web search and pages, GitHub, Your browser on websites, online MCP servers, downloads and installs, SSH folders, automations on cloud models) and what still works. It shows only while offline, and goes away by itself when the internet is back. The CLI shows "offline" in its banner, and `/offline` lists the same things. `public/offline.js` is the one list; the Obsidian Done List mirrors it under "Needs internet vs works offline".
- **The Update button** (`lib/selfupdate.js`, `GET /api/self-update`, Settings → General → Check for updates). Left of Focus mode, in the accent color. It shows only when GitHub's `main` branch is ahead of this copy **and** every check on that commit passed; while a check is pending or one failed, there is no button. Clicking it says how many changes there are, then runs `update.bat pull relaunch` in its own window: Comedy Harness closes, pulls `main`, rebuilds and opens again. A packaged app finds its source folder next to it (`build/version.json` records the commit it was built from, written by `scripts/stamp-version.mjs`). It doesn't run on another branch or with uncommitted changes, and says why.
- **Environment pins and more folders**: see Environments above.
- **Fixed along the way**: folders added with `/add-dir` were sometimes missing from a chat's folder list (the `addedFolders` helper skipped the chat's own list).

## Moving to another device

1. **⇅ Import / Export → Export → All chats** saves `comedy-harness-export-YYYY-MM-DD.json`.
2. Copy that file to the other device (USB, email, cloud drive…).
3. On the other device: **⇅ Import / Export → Import**, then drop the file in.

Importing never deletes anything. If a chat exists on both devices, the newer copy wins. If a chat's working folder doesn't exist on the new device, the folder chip turns yellow; click it to choose another folder.

## Where things live

- **Desktop app:** `%APPDATA%\Comedy Harness\data\`
- **Browser version:** `data/` next to `server.js`

Each data folder holds:

- `sessions/*.json`: one file per chat (the app's and the terminal CLI's)
- `checkpoints/<chat>/`: copies of files before the AI changed them (for Revert and `/rewind`)
- `settings.json`: settings, including your API keys (they stay on this computer, encrypted with your Windows account). Older single DeepSeek keys are moved into the new key list automatically

The desktop app's window keeps working on another port if 7778 is busy. Its developer tools open with F12, and Ctrl+R reloads it.

Set `COMEDY_DATA` to keep data elsewhere, or `COMEDY_PORT` to change the port.

## How it was built

The feature set was mapped by reverse engineering the installed **DeepSeek Harness 0.2.2-rc.3** and **Ollama app 0.40.16** with REA (static analysis only). All code here is original. No code, branding or assets were copied from either app.

The memory rules in `public/memory.js` follow how Google's Gemini agent handles memory, mapped with REA from the installed **Antigravity** language server (static strings only): memories record who you are and how you want help rather than what you asked about, they keep their source and get updated instead of duplicated, and they are treated as a starting point, not ground truth. The code and prompts are Comedy Harness's own.

The provider list in `public/providers.js` (provider IDs, endpoints, auth styles, model IDs and capability flags) was mapped with REA from the provider catalog bundled inside DeepSeek Harness. Only those facts were carried over; the request, streaming and discovery code is Comedy Harness's own.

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
  - **PowerPoint** (`create_presentation`): 28 layouts (charts, dashboards, tables, timelines, funnels, roadmaps, SWOT, pricing…) and 14 themes, drawn with native shapes, with speaker notes.
  - **Word** (`create_document`) and **Excel** (`create_spreadsheet`): Markdown to a styled `.docx` (cover, contents, tables, callouts, page numbers); sheets with number formats, live formulas, totals, filters and colored status cells.
  - **Answered directly**: a roll, a flip, a sum, a palette or a built file is reported by the harness itself, with no model pass, so it is instant and can't be misreported. If something is missing (which die, no image attached, no topic) it asks first.
  - **Slash commands** as a second way in: `/roll d20`, `/flip`, `/calc 15% of 240`, `/palette`, `/ocr`, `/ppt topic`, `/doc topic`, `/sheet topic`.
  - Files are saved to `Documents\Comedy Harness` unless a path is given, and listed in the Artifacts pane. Local models don't have to call the tools: the harness spots the request, has the model write the content, and builds the file. Follow-ups like "add a slide about pricing" rebuild it.
- **Confidence**: answers from local models show an estimate of how sure the model was. It is not a guarantee of correctness.

"Choose another folder…" opens the Windows folder picker.
