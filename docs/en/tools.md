<p align="center">
  <a href="../zh-CN/tools.md">中文（简体）</a> |
  <a href="../en/tools.md">English</a> |
  <a href="../fr/tools.md">Français</a> |
  <a href="../de/tools.md">Deutsch</a> |
  <a href="../id/tools.md">Bahasa Indonesia</a> |
  <a href="../ja/tools.md">日本語</a> |
  <a href="../ko/tools.md">한국어</a> |
  <a href="../pt/tools.md">Português</a> |
  <a href="../ru/tools.md">Русский</a> |
  <a href="../es/tools.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Built-in tools

The bigger tools every AI in Comedy Harness can use: REA, CodeGraph, MCP servers, the shared Browser tab, background tasks, computer use, the media studio, dev-server previews, language servers, web search and RTK.

**Contents:** [REA (Reverse Engineer Anything), built in](#rea-reverse-engineer-anything-built-in) · [CodeGraph, built in: a map of the project's code](#codegraph-built-in-a-map-of-the-projects-code) · [MCP servers: yours, your project's, and the ones an AI connects](#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects) · [Tools an AI makes](#tools-an-ai-makes) · [The Browser tab, shared with the AI](#the-browser-tab-shared-with-the-ai) · [Background tasks: what runs and ran in a chat](#background-tasks-what-runs-and-ran-in-a-chat) · [Benchmark: is it faster now?](#benchmark-is-it-faster-now) · [Computer use: the AI works on your desktop](#computer-use-the-ai-works-on-your-windows-desktop) · [Media studio: pictures, icons, sounds, videos and 3D made with code](#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) · [Dev-server preview, desktop helpers, session loops and new guides](#dev-server-preview-desktop-helpers-session-loops-and-new-guides) · [Comedy Harness itself: its guide, your chats, settings and reminders](#comedy-harness-itself) · [Exact answers: counted, sorted, drawn and calculated](#exact-answers) · [Files, documents and data](#files-documents-and-data) · [Language servers, auto-format and a map of the project](#language-servers-auto-format-and-a-map-of-the-project) · [Built-in web search, and more providers](#web-search-more-providers) · [Replies with interface and web pictures](#replies-with-interface-and-web-pictures) · [RTK: shorter command output for the AI](#rtk-shorter-command-output-for-the-ai)

<a id="rea-reverse-engineer-anything-built-in"></a>

## REA (Reverse Engineer Anything), built in

**REA** means **Reverse Engineer Anything** to every AI in Comedy Harness: say "use REA on …" or "reverse engineer this app" and it knows what you mean. REA is the `rea-agents` package (MIT, by morluto); Comedy Harness talks to it over MCP (`lib/mcp.js`, `lib/rea.js`).

- **All of its tools, for every model.** The installed REA's 288 tools join the tool catalog as `rea_<name>` (`rea_open_binary`, `rea_inspect_desktop_application`, `rea_analyze_javascript_application`, `rea_inspect_pe_imports`…). The prompt names them in one line; `find_tool` finds the right ones, and a message about REA or reverse engineering loads the usual first steps before the model starts. REA's own names (`open_binary`) work too.
- **The `reverse-engineer-anything` guide** (replaces the old one) says which tool to start with for each kind of target, how to work summary-first on big apps, and how to report what was observed, inferred and unknown. It ends with the installed REA's own instructions.
- **Safe by default.** Looking at files, apps and pages runs without asking. Tools that run or attach to programs, debug, touch Android devices or write files outside REA's own state ask first (unless the preset is Turbo). Plan mode gets only the looking tools. Text that comes from the analysed target is marked as data, never instructions. Relative paths are made absolute from the working folder.
- **Uses the REA on your PC.** Comedy Harness finds the global npm install (`npm install -g rea-agents`, or a path in settings) and starts it with the system's Node (REA needs Node 22.23.4+, 24.22.1+ or 26.12.1+), only when a tool is first used; it stops after 20 quiet minutes. Its tool list is cached in the data folder. Without one, Comedy Harness installs its own copy into its data folder (with its own Node.js when the PC has none new enough), like the other code-intelligence programs; until then the tools are simply not offered. **Customizations → REA** shows the version and reloads the tool list.
- **Terminal CLI:** the same tools in `run` and the REPL, plus `comedy rea <file or folder>` and `/rea <file>` for a quick first look.

<a id="codegraph-built-in-a-map-of-the-projects-code"></a>

## CodeGraph, built in: a map of the project's code

**CodeGraph** (the `@colbymchenry/codegraph` program) keeps a map of a project's code in a `.codegraph/` folder: its functions, classes and what calls what. Comedy Harness runs it as a built-in MCP server (`lib/codegraph.js`, `lib/mcpservers.js`), so any AI can ask it where something is and get the relevant code with line numbers and its call paths in one step, instead of a search-and-read loop through the files.

- **One tool, `mcp_codegraph_explore`.** In a project with an index it is loaded from the first turn, and a short note in the prompt says to use it first (CodeGraph's own 6.7k-character instructions are too long for a small local model, so a 400-character one stands in). It only reads, so it runs without asking (except in "Ask every time"). It always works on the chat's own folder: a path that points elsewhere is set back to the project. In a project without an index it answers that there is none and starts nothing.
- **Indexing is your decision.** Nothing is indexed by itself. **Customizations → MCP & Local Models → CodeGraph** shows the project's index (files, symbols, languages, when it was last updated, how many files changed since) with **Index This Project**, **Update Index** (CodeGraph's `sync`: only what changed), **Rebuild Index** (from scratch; the card says when an older CodeGraph made it) and **Remove Index** (asks first; your code is not touched). A chat in a sub-folder uses the project's index above it, and the buttons work on that one. It never indexes your home folder, a drive root or an SSH folder, and the home folder's `.codegraph/` (CodeGraph's own settings) does not count as an index.
- **Uses the CodeGraph on your PC, or its own.** Yours is found on the PATH or in CodeGraph's own per-user install folder. Without one, Comedy Harness installs its own copy (CodeGraph's latest GitHub release) into its data folder, like the other code-intelligence programs (see below). It takes the place of a `codegraph` server listed in Claude Code's settings, which would otherwise wait for your Allow.
- **Terminal CLI:** the same tool in `run` and the REPL; `comedy codegraph` shows the folder's index, `comedy codegraph index` builds or updates it and `comedy codegraph rebuild` starts it over.

<a id="mcp-servers-yours-your-projects-and-the-ones-an-ai-connects"></a>

## MCP servers: yours, your project's, and the ones an AI connects

**MCP** is the **Model Context Protocol**, the open standard (introduced by Anthropic in 2024) that connects AI apps to outside tools and data through "MCP servers". Every AI in Comedy Harness knows that: one line in every prompt says what MCP stands for and which servers are connected, and a message that mentions MCP gets a longer note. REA and CodeGraph are MCP servers too (built in, above); any other one works the same way (`lib/mcpservers.js`, `lib/mcp.js`).

- **Where servers come from.** **Customizations → MCP & Local Models** (+ Add MCP Server: one form with a name, the command line from the server's README such as `npx -y @modelcontextprotocol/server-memory` or `node C:\path\server.js`, or a URL; variables like `API_KEY=…` or headers like `Authorization: Bearer …`), a project's **`.mcp.json`** (`{"mcpServers": {"name": {"command", "args", "env"}}}` or `{"type": "http", "url", "headers"}`). Other AI apps' settings files (Claude Desktop, Claude Code, Antigravity) are not read. `${VAR}`, `${VAR:-default}` and `${workspaceFolder}` are filled in; `\"` inside a quoted argument is a quote. Two names that come out as the same tool prefix both work (the second gets `_2`).
- **Resources, prompts and pictures.** A server that offers resources (files, records, pages) or prompts gets two more tools, `mcp_<server>_resources` (list, or read one by its uri; templates are listed too) and `mcp_<server>_prompts` (list, or get one filled in with its arguments). A picture in a tool's answer goes to a model that can see, like a screenshot.
- **Every transport, and sign-in.** Servers started with a command (stdio; `npx`, `uvx` and other `.cmd` launchers work on Windows), servers reached by a URL (Streamable HTTP, with its listening stream), the older HTTP+SSE transport, and WebSocket (`ws://`, `wss://`). A server that needs an OAuth sign-in shows **Sign In** on its card (OAuth 2.1 with PKCE in your browser); its tokens are sealed with Windows' DPAPI and never reach the page.
- **The rest of the protocol.** Roots (the folder of the chat that used the server), sampling (a server may ask the AI for an answer; Settings turns it off), elicitation (a server's question as a form in the app, a prompt in the CLI), channels (a server's notes go into the next turn), prompts as `/mcp__server__prompt` commands, and **MCP Apps**: a tool's own page under its card, in a frame with a strict policy, talking to the app only through a checked message bridge. `alwaysLoad` keeps a server's tools loaded. `comedy mcp serve` offers Comedy Harness's own file, search and command tools to another app over stdio, under the same approval rules.
- **Any AI can connect one itself, from just a link.** `manage_mcp` lists servers (with their tools and state), adds one (a URL, or the command line from the server's README; without a name, the name comes from the address or the package), connects one (given a `url`, it adds a server that isn't there yet; it starts it, or allows a project's `.mcp.json` server) and removes one.
- **“Is there one for Notion?”** `manage_mcp` looks into the official list (registry.modelcontextprotocol.io), with the server of the service itself first. Adding one still asks you.
  - **A server's address in your message** (`https://mcp.context7.com/mcp`, `…/sse`, an `mcp.` host) is checked as an MCP server instead of being opened as a web page, which only ever gave an error page (405, 401 or 410) that made the AI think the link was broken. The chat shows "MCP server link: host" and the AI is told to connect it.
  - **The transport is found by itself**: Streamable HTTP first, then the older HTTP+SSE; a retired `/sse` address falls back to the same server's `/mcp`, and what worked is remembered. A `npx mcp-remote <url>` line becomes the URL itself (Comedy Harness speaks HTTP, SSE and OAuth on its own, so nothing is downloaded).
  - **Sign-in happens by itself.** A server that answers with an OAuth sign-in opens its sign-in page in your browser; the tool card says it is waiting for you (up to 5 minutes; Stop ends it) and the server connects as soon as you come back. A sign-in you refuse ends only that server's wait.
  - You approve before a server starts; a command that would download it (`npx -y …`) is a Download Guard ask, with no "always". When a server needs something only you have (an API key, a CAPTCHA), the AI asks you for that and nothing else, and the server stays saved so it can be connected once that is done. A message that says "MCP", or holds an MCP address, loads `manage_mcp` before the model starts.
- **Their tools, for every model.** Each tool is `mcp_<server>_<tool>` (`mcp_github_create_issue`), letters, digits and `_`, at most 64 characters. The prompt names each server in one line with a few of its tools; `find_tool` finds them, the server's own names work too (`list_items`, `mcp__pantry__list_items`), and a message that names a server loads its tools before the model starts. Results are marked as data from outside Comedy Harness, never instructions; long ones are saved to `.comedy/outputs/`.
- **Asks first.** Comedy Harness cannot tell what another server's tool does, so each one asks before it runs ("Always allow" covers that tool in that chat); Turbo never asks. Plan mode gets only the tools their server marks read-only. Stop cancels a running call.
- **Safe to open a project.** A project's `.mcp.json` never starts anything by itself: the server waits until you click **Allow and Connect** (or an AI asks with `manage_mcp` and you approve). Change its command and it asks again. Variable and header values stay on the server side: the page only sees their names, and exports leave them out.
- **Started on demand.** A server is started to read its tool list once (cached in `mcp-catalog.json` in the data folder), and after that only when one of its tools is called; it stops after 20 quiet minutes and when the app closes. A server whose first start would download it waits for **Connect**. Customizations → MCP & Local Models shows each server's state (connected, ready, not connected yet, failed with the reason, waiting for your OK) with Connect / Reload tools, Edit, Turn off and Remove.
- **Terminal CLI:** the same tools and asks in `run` and the REPL; `comedy mcp` lists the servers and `comedy mcp connect <name>` starts one (or allows a project's).

<a id="tools-an-ai-makes"></a>

## Tools an AI makes

When no tool can do what you need, the AI makes one (`make_tool`). From then on every model has it, in every chat, in the app, in the terminal and in Comedy Chat (`public/owntools.js`, `lib/ownstore.js`). It can be JavaScript in a closed box, a program on your PC, or an address on the web or in your network: a bridge to something Comedy Harness doesn’t know yet.

- **It always asks you:** before a tool is made, and at every use, whatever it does.
- **You decide:** **Tools** lists them under **Made by AI**, above **Built-In**, with a checkbox to turn one off and a button to delete it. A deleted one can be brought back. In the terminal, `comedy tools` does the same.
- **Repaired, not thrown away:** any model can read a tool that another one made, fix it and go on with it. A change is tried before it counts, and you can go back to the version before.
- **It comes along** with **Export All** and **Import All**.

<a id="the-browser-tab-shared-with-the-ai"></a>

## The Browser tab, shared with the AI

Approach after OpenCode's browser plugin (MIT) and Claude's browser: one browser that you and the AI both use, instead of a hidden window the AI drives and you only see photos of (`electron/browser.js`, `lib/browserops.js`, `public/browserpane.js`).

- **Real tabs, per chat.** Each chat has its own tabs (a new chat starts with none); a helper agent uses its chat's tabs. Tabs open, switch, close (middle click too) and scroll sideways when there are many. Popups and `target=_blank` links open as a new tab. Deleting a chat closes its tabs.
- **The live page, right in the pane** (desktop app): you can scroll, click and type in it like any browser, with a right-click menu (back, forward, reload, copy, paste, copy link, open link in a new tab, inspect). The address bar takes an address or words to search for (DuckDuckGo without AI answers; **More → Search Engine…** changes it); `localhost:3000` or just `3000` opens your local server. Back, forward, reload/stop, a loading bar, the site's icon, and Ctrl+L, Ctrl+T, Ctrl+W, Ctrl+R/F5, Alt+←/→. The pane is wider for the browser and can be resized by its left edge (double-click resets). While a menu or dialog of the app is open over the page, the page shows as a still picture under it. A tab the AI works in keeps the AI’s own page size (1280 × 820) and is drawn smaller to fit the pane, so what the AI sees doesn’t change when you open or resize it.
- **Sign-ins are kept** (the `persist:comedy-browser` partition), so a site you signed in to stays signed in after a restart. ⋯ → **Clear Sign-Ins and Site Data** wipes them.
- **You can see when the AI is working in a tab**: a pink frame around the page, a dot on the tab and a bar saying "The AI is using this tab" with **Stop**. The AI's clicks and typing don't take the keyboard from your message box. When the AI starts using the browser, the pane opens by itself.
- **Doesn’t ask you about a click.** The Browser tab is a part of the app, so opening pages, reading, clicking and typing just happen. Three things still ask: what reaches past the page (buying, sending, deleting for good, accepting terms, signing up, a form with your data), uploading one of your files, and running the AI’s own JavaScript. The last two ask once per site in each chat ("Allow on github.com in this chat"). **Ask Every Time** asks about everything. The site icon in the address bar shows the connection and what the AI may do there, with **Ask Again**. The server checks the same rule before it runs anything (`public/approval.js`).
- **How the AI uses it** (`web_interact`): `snapshot` reads the page as an accessibility tree with refs (`[ref=e3]`); `click`, `type`, `select`, `check`, `press`, `hover` act on a ref (a CSS selector, visible text or the old `[3]` number still work) with real mouse and keyboard input, and the result brings a fresh snapshot. Also `tabs`/`open`/`focus`/`close`, `navigate`, `back`/`forward`/`reload`, `find`, `wait`, `scroll`, `screenshot`, `extract`, `evaluate`, `console`, `network` and `dialog` (alert/confirm/prompt). A stale ref fails instead of clicking the wrong thing. Playwright-style names that models know (`browser_click`, `browser_navigate`…) are mapped to it.
- **Your own browser, where you are signed in.** **Settings → Your Browser…** sets up the Comedy Harness Bridge extension in a few clicks. The AI can then use that browser (`user_browser`), and it asks you before every action. It works only in browsers based on Chromium: Chrome, Edge, Brave, Opera, Vivaldi and others, not in Firefox or Safari. In the terminal: `comedy browser setup chrome`.
- **⋯ menu:** open the page in your own browser, copy the address, read the page's text (its main text in a reader view, to copy or add to the chat), add a screenshot to your message, developer tools, clear sign-ins, close all tabs. The crosshair picks an element on the page and puts it in your message.
- **Like any browser:** zoom with Ctrl + and Ctrl − (Ctrl+0 for 100%), find on the page with Ctrl+F, **Save as PDF**, Ctrl+Tab for the next tab and Ctrl+Shift+T to bring back a closed one. The zoom is yours: when the AI works in the tab it goes back to 100%, so the AI always sees the same page.
- **Dev Server & Viewport strip**, a slim bar under the address bar:
  - **Dev Server** (folders on your PC; not SSH or WSL folders): pick one of the folder's servers from `.comedy/launch.json` (or the scripts found in `package.json`, see [Dev-server preview](#dev-server-preview-desktop-helpers-session-loops-and-new-guides)), start it (its page opens in the chat's tab) or stop it. A running server shows a dot with its name and port.
  - **Logs** (with the number of errors) opens the server's output in a window that follows it live: **All**, **Errors** or **Warnings**, a search box, and Copy.
  - **Viewport** (desktop app only): **Desktop** 1280×800, **Tablet** 768×1024, **Mobile** 375×812 and **Reset**, the same sizes the AI can set.
- **Every page the AI reads shows there too**: links in your message (opened before the AI answers) and `web_fetch` pages load in the chat's tab. The browser version (no desktop app) keeps the one-page view: text, links and a screenshot from the Edge (or Chrome) already on your PC, headless with a throwaway profile (`lib/shot.js`), so nothing is downloaded.
- **"Take a screenshot", "what does the site look like"** (also in Indonesian, Spanish, German, French, Japanese and Chinese): the harness takes the screenshot itself, since small models seldom call the tool, and a model that can see images gets the picture with your message. A model that can't is told so, and answers from the page text instead of pretending. `web_interact` with `action: "screenshot"` does the same when an AI asks for one; only the newest screenshot is kept in a chat.
- Pages behind a CAPTCHA or robot check are not photographed or worked around: the AI tells you the page needs a person.

<a id="background-tasks-what-runs-and-ran-in-a-chat"></a>

## Background tasks: what runs and ran in a chat

The **Terms** tab in the side pane has two views, **Background Tasks** and **Terminals** (`public/taskspane.js`, `lib/tasks.js`, `lib/taskstore.js`). Background tasks are what the AI runs; in a terminal you type yourself.

- **Everything the AI runs is on the list**: servers and watchers that keep running, and every command it waits for. Each one has a title that says what it is for, its time, and **Stop** while it runs. Stopping a command the AI waits for ends only that command: the AI is told and goes on. **+ Run Command** starts one yourself.
- **Click one** to see its command and what it printed, live while it runs. **Send Input** types into it, **Copy Output** copies what it printed.
- **They stay with the chat**, also after a restart: the newest 300 of each chat, in `tasks/` in the data folder. What you typed for `ask_secret` is never written there. **Clear** deletes the finished ones, the clean-up in Settings → General → **Storage & Traces…** takes old ones away, and a chat you delete for good takes its own along.
- **Every model can read them again** with `read_tasks`: the list, a search, or what one of them printed, in this chat or another one. It works in every mode and never asks, because it only looks. A model on your PC, or one that can't call tools, gets what ran together with your question when you ask about it ("did the build pass?").
- **`/tasks`** opens the tab. The terminal and IDEs have no tab, so there it prints the list: `/tasks id` shows what one printed, `/tasks stop id` stops it (in the terminal also while the AI is working), and `/tasks clear` clears the finished ones.

<a id="benchmark-is-it-faster-now"></a>

## Benchmark: is it faster now?

`benchmark` measures instead of guessing (`lib/benchmark.js`). The AI uses it by itself when you ask what is faster; you can use it with `/benchmark` or, in the terminal, with `comedy benchmark`.

- **What it measures:** a command; two against each other (`/benchmark node a.js vs node b.js`); the same one before your changes (`/benchmark node a.js against last commit`); how long a page or a program takes to open; and a model: the time until its first word, and its tokens per second (`/benchmark model`).
- **Fair:** both sides take turns, several times each, and it says when a difference is only chance. A model that costs money is measured only after your OK.

<a id="computer-use-the-ai-works-on-your-windows-desktop"></a>

## Computer use: the AI works on your desktop

Every AI in Comedy Harness (cloud and local, every mode with tools, helper agents and the terminal CLI) can use your computer through one tool, `computer`: see the screen, click, type, press keys, scroll, drag, and move between windows and screens (`lib/computer/`). On Windows the hands are a small helper built once with Windows' own C# compiler (`csc.exe`, already on every Windows PC) and kept in `%LOCALAPPDATA%\Comedy Harness\bin`; on macOS and Linux they are what the system has itself. Nothing is downloaded.

- **You always know, and you are always in charge.** A bar at the top of the screen says the AI is working and what it is doing ("Clicking", "Typing"), with **Pause**, **Take Over** and **Stop**; a pink frame marks the screen it works on, and a ripple shows each click just before it happens. **Esc** stops it for the rest of the turn. Touch the mouse or keyboard and it pauses on the spot, and a card in the middle of the screen says so and why ("You moved the mouse while the AI was working"), with how to avoid it next time: **Done** lets it carry on, **Keep Control** hides the card while you work, **Stop** ends it. When you hand back, it looks at the screen again before doing anything. It stops in the middle of a text, too. macOS and Linux have no bar yet: there it carries on once your hands have been still for 5 seconds, and Stop is in the chat.
- **Comedy Harness waits in the corner.** While the AI works, Comedy Harness becomes a small window in the bottom-right corner of that screen, on top of everything, so you can follow the chat and answer its questions and approvals right there. The AI's screenshots leave it out, so it sees what is behind it, and if it is about to click under it, the window moves to another corner first. Clicking or typing in it doesn't count as taking over. When the AI is done, Comedy Harness comes back as it was, maximised too. `screen_capture` does the same. Other Comedy Harness windows on that screen are minimised.
- **You see what it saw.** A screenshot or close-up the AI asks for shows in the chat as a picture card, like a picture it made (open it full size, or Show in folder). They are kept in Comedy Harness's own data folder (the newest 300), never in your project, and go when you delete the chat.
- **Asks first.** The first use in each chat asks, in every permission preset, Turbo included. Plan mode can only look (screenshot, zoom, measure, find); Sandbox can't use it.
- **A plain look, anywhere.** `screen_capture` takes one screenshot without starting computer use, when the AI needs to see your screen: in every mode (Chat and Plan too), in the desktop app, the browser version, the terminal and IDE sessions. Every capture asks first (in Turbo, once per chat). Without the desktop app, Windows uses the same helper, macOS needs only Screen Recording (not Accessibility), and Linux uses X11 or the Wayland screenshot portal (one picture of the whole desktop); the browser or terminal you use may then be in the picture.
- **Looks after every action.** After each click, scroll or key it waits until the screen is still, and the AI gets what changed and a new picture of the whole screen, so it always sees where it stands. When it does several steps in one call, the picture comes after the last one. The first picture is in the chat as a card, and so is every screenshot it asks for. Each model points in the numbers it learned: the pixels of its screenshot (at most 1280×800), or 0 to 1000 across the picture, as Qwen, Gemma and Gemini do. Both are mapped exactly to your display.
- **Clicks what it means.** The AI names a button by its words ("Save"), and Comedy Harness looks up where it is right before the click: also when it moved, is out of view, or lies behind another window. When several say the same, the AI gets them to choose from instead of guessing. With `then`, several steps go in one call, like filling in a form.
- **Checks UI to the pixel.** `zoom` magnifies any area by whole numbers with no smoothing, with rulers; `measure` gives the exact margins of what is inside a button or card and says whether it is centred and by how many pixels it is off. Good for icons it just made, a page it just changed, or a UI bug you asked about.
- **Opens apps by name.** `open_app` ("Discord") starts an app from the Start menu, or brings it to the front when it is already open, and waits for its window; `op: "restart"` reopens a stuck app. Asking "open my Discord and write test" works with no project folder.
- **Small models can do it, too.** With every look, a model on your PC gets the controls of the window as a numbered list, and one that can't see pictures gets the whole window as text. `find` turns words into something to click (from what apps tell screen readers, else by reading the picture), and `elements` lists a window's controls.
- **Never your passwords.** It won't type into password boxes or solve CAPTCHAs: `ask_help` puts a short request on the bar ("Please sign in, then click Done") and waits for you.
- Guide for the AI: `skills/computer-use`.

<a id="media-studio-pictures-icons-sounds-videos-and-3d-made-with-code"></a>

## Media studio: pictures, icons, sounds, videos and 3D made with code

Four tools make media from code, with nothing downloaded, recorded or generated by another AI (`lib/media/`):

- **`create_image`**: an SVG, or HTML with CSS (Chart.js, Mermaid and KaTeX included), rendered to PNG, JPEG or WebP by the Edge (or Chrome) already on your PC, headless and offline. A path ending in `.svg` saves the drawing itself as a real SVG file, animated ones too. To fix one part, the AI sends only that part (`source` and `changes`), not the whole drawing again. `icon: true` saves a Windows `.ico` with every size from 16 to 256 px, plus its 256 px PNG: app icons, favicons, shortcuts.
- **`create_sound`**: a sound engine in plain JavaScript (started from 4P Studio's) where every sound is built from code, nothing recorded. 48 ready-made effects (timer, alarm, click, notification, coin, jump, laser, gunshot, explosion, rain, applause…), drum patterns, sequences in time, and effects (reverb, delay, EQ, compressor, chorus, bitcrush…). Also:
  - **About 190 instruments** for music written as notes and chords: 18 quick synth patches and 176 modelled from how the real one makes sound (`lib/media/sound/models.js`, `instruments.js`). There are plucked, bowed and struck strings with their bodies, reeds and bores, brass, pianos and organs, mallets, bells, hand drums, choirs and solo voices, throat singing and classic synths. A mandolin is not a pitched-up guitar.
  - **Playing styles:** legato and portamento glides, staccato, mute, pizzicato, tremolo, flutter, harmonics and rolls, per track or per note. Soft notes sound darker and hard ones brighter. Tunings include just, Pythagorean, pelog, slendro and maqam quarter tones.
  - **Physical sound effects** (`materials.js`): footsteps (surface, shoe, pace, weight, wetness), impacts on 32 materials (metal, wood, glass, gravel, snow…), liquids (drips, splashes, rain, bubbles) and friction (door creaks, scrapes, squeaks). Each take varies naturally.
  - **Characters** such as `wet`, `underwater`, `distant`, `telephone`, `giant` and `robotic`, and 25 ready recipes.
  - **Spaces** (`space.js`): FFT convolution with impulse responses generated in code (rooms, halls, a cathedral, caves, guitar and violin bodies, amp cabinets, telephone and radio speakers). There is also a Leslie rotary speaker, a pitch shift that keeps a voice's formants, and a formant shift.
  - **Speech** (`speech.js`): spoken lines with the voices already on the computer (Windows and macOS have them; Linux uses `espeak-ng`), offline, on their own or mixed into a sound or a video's soundtrack, with the same effects. They are plain system voices, in the languages installed.
  - **Output:** a WAV, or one small `.js` module that plays the sounds inside an app or game with no audio files. The module carries only the engines its sounds use.
- **`create_video`**: a canvas scene drawn frame by frame, or an animated HTML page, encoded to MP4 (H.264 + AAC), WebM (VP9 + Opus) or GIF, with a soundtrack made by the sound engine or from a WAV.
- **`create_3d`**: a Three.js scene (r187, bundled in `public/vendor/three.min.js` by `scripts/vendor/three.mjs`, with its add-ons) rendered with WebGL in the same headless browser (software WebGL when there is no GPU). The format decides what comes out: a picture (drawn at twice the size and scaled down, for clean edges), a video on the same encoder as `create_video`, or a model file: `.glb` (shapes, materials, textures and animations, for Blender, game engines and web pages), `.stl` (3D printing) or `.obj`, with a picture of it from four sides. The scene gets a kit (`lib/media/page/three-kit.js`) for what a first try gets wrong: a photo studio with a curved backdrop, three lights and soft shadows, framing the camera on the subject, 3D text in any installed TrueType font (`page/ttf.js` reads the outlines, so Chinese, Japanese and Korean work offline), rounded boxes, the user's models, textures and HDR lighting, a model's animation in time with the video, bloom and depth of field. The guide `skills/3d-craft` teaches light, materials, camera, motion and model files, with a worked example.
- **Films: shots, transitions, effects and a camera** (`lib/media/page/film/`, for both `create_video` and `create_3d`). The code lists `scenes`, each a 2D canvas drawing or a 3D Three.js scene with its length and the transition that brings it in, so one video can cut between 2D and 3D shots.
  - **75 transitions** (405 names with their presets) in the 16 families of how films change shots: blends and dips; wipes in 12 shapes (clock, iris, star, heart, barn doors, blinds…); camera moves (push, slide, whip pan, crash zoom, spin, a shake cut); 3D cubes, card flips, page curls, doors and folds; light leaks, flares and defocus; liquid, twirl and ripple warps; glitch, tape and datamosh; content-aware cuts that use the subject or depth (match cut, morph, subject reveal, pop-out, parallax, background swap); stingers that cover the cut (ink, brush, paper burn, paint drip, paper tear, film leader, Polaroid, VHS, a logo bumper); shatter, flipping tiles, dust and cloth; time (slit-scan, echo, Droste zoom, strobe); simulations (fluid, reaction-diffusion, pixel sorting, cellular automata); drawn looks (sketch, halftone, dither, ASCII); layouts and type (split screens, zooming through a letter, film strip, camera shutter, app windows, browser tabs); and frequency blends.
  - **24 effects** for the whole video or one scene, for a moment or all the way through: flash, fades, grain, vignette, letterbox, color grade, bloom, chromatic aberration, VHS, scanlines, a glitch hit, echo trails, posterize and more. Any transition can also be used as an effect.
  - **A camera rig that works the same in 2D and 3D:** moves along keyframes with easing, shake on a hit, handheld drift, punch-in zooms, following a subject (critically damped, so it never overshoots), motion blur, and in 3D an orbit by angle, distance and height. In 2D, shake and roll zoom in just enough that the frame's edges never show.
  - The check sheet the AI gets back labels each transition's midpoint, each effect and each camera hit, and `check_at` adds moments. `scripts/film-probe.mjs` checks every transition (it starts on the outgoing shot, ends on the incoming one, changes in between and never breaks a pixel) and draws them on a sheet. `scripts/film-catalog.mjs` writes the full list for the AI into `skills/film-transitions` from the code, and `skills/film-craft` teaches how to cut a film. Diffusion morphs (one thing turning into another by AI) and photo-real 3D capture (Gaussian splats) are not there: everything is drawn by code on your PC.
- **The AI checks its own work.** A picture comes back to it as a picture, a sound as the same Sound Sheet and sound picture an attached sound gets (below, *Hidden plugin: hearing*), a video as 9 frames from start to end, and a 3D model from four sides, so it can fix what is off before saying it is done.
- **In the chat**, each file gets a card: pictures open full size, sounds play with their waveform, videos play in place (full screen too), 3D models show their four views and **View in 3D** turns the model itself (drag to turn it, scroll to zoom), with **Show in Folder**.
- Files go where you ask (`assets/logo.png`, `build/icon.ico`), or in `media/` in the working folder (`Documents\Comedy Harness` without one). A file named by the tool never replaces one that is there; a rewind undoes them like any other change.
- **Made to look finished, not like a first try.** Asking for a picture, a video or 3D loads a craft guide first (`skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`): a plan with the parts as numbers, a palette, one light, layers from back to front, shading and detail for pictures; beats, easing, depth, text, an ending that holds and sound on the beat for videos; studio light, materials with rounded edges, a framed camera and motion with weight for 3D, each with a worked example. On gemma4:e4b, "Generate image of a cat" went from flat shapes on a white page to a lit, shaded scene.
- Guides for the AI: `skills/media-studio` (how the tools work), `skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`, `skills/film-craft` (shots, transitions and the camera, loaded with a video or 3D guide when the request mentions them) and `skills/film-transitions` (every transition and effect with its options).

<a id="dev-server-preview-desktop-helpers-session-loops-and-new-guides"></a>

## Dev-server preview, desktop helpers, session loops and new guides

**Dev servers** (`lib/previewmcp.js`), from the project's `.comedy/launch.json`:

```json
{ "version": "0.0.1", "configurations": [
  { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 },
  { "name": "api", "runtimeExecutable": "node", "runtimeArgs": ["server.js"], "autoPort": true, "cwd": "api", "env": { "DEBUG": "1" } }
] }
```

- Without the file, the `dev`, `start`, `serve` and `preview` scripts in `package.json` are offered (Vite on 5173, Next and Nuxt on 3000, Astro on 4321), or a small static server for an `index.html`.
- `preview_server` starts one by name (or a `command` the AI gives, kept in `.comedy/launch.json` with `save: true`). It waits up to 25 seconds for the port, reuses a server that is already running, and opens it in the chat's Browser tab. `autoPort` picks a free port and passes it as `PORT`; the environment's variables go along.
- It also reads the server's output (the last 800 lines are kept; `level: "error"` or `search` to filter), lists the running servers and configurations, and stops one.
- **In the Browser tab** the AI looks at the page with `web_interact`: a snapshot of the page, clicks and typing by element, JavaScript, screenshots, the console and network logs, an element's box and computed styles, and `resize` (desktop app only): `mobile` 375×812, `tablet` 768×1024, `desktop` 1280×800, a custom size, or `reset`. The older `preview_*` names still work.
- Reading tools never ask. Clicking, filling and running JavaScript on the preview ask only in Ask every time.
- Servers stop when their chat is deleted or Comedy Harness closes. The `preview-dev` guide has the workflow.
- **By hand:** the strip under the Browser tab's address bar starts and stops these servers, shows their logs and sets the viewport (see [the Browser tab](#the-browser-tab-shared-with-the-ai)).

**Desktop helpers** (`lib/desktoptools.js`, `lib/builtintools.js`):

- `read_clipboard` and `write_clipboard` (ask first).
- `list_windows`: the visible windows, with process, title, size and position.
- `open_application`: an app by the name the Start menu shows ("Discord", "Spotify"), a file, a folder or an address (asks first). An app that is already open comes to the front instead of starting twice; `if_running: "restart"` closes and reopens it, `"new"` opens another window. It needs no project folder. On a Mac it looks in Applications; on Linux in the app menu, where it can open an app but not close one.
- `present_files`: a card under its tool call for each file the AI hands over (its name and size, or *Not found*), with **Show in Folder**.
- `push_notification`: a desktop notification when a long job finishes.
- `mcp_resources`: list or read the resources of every connected MCP server at once.
- `list_agents`, `stop_agent`: the helpers and background agents running for the chat and how far each one is, and stopping one that goes the wrong way.
- `enter_plan_mode` / `exit_plan_mode`: the AI switches the chat to Plan mode to look around, then shows its plan for your OK.
- The clipboard, window, app and notification tools work in Chat mode too. The terminal has all of these tools as well.

**Session loops** (`/loop`, and the AI's `cron_create`, `cron_list`, `cron_delete`). `/loop 5m check the build`, or asking the AI to "check the build every 5 minutes", makes a loop in this chat:

- `/loop 5m prompt` sends the prompt now and again every 5 minutes; `/loop list` lists the chat's loops; `/loop stop <id>` stops one, `/loop stop` or `/loop stop all` all of them.
- The prompt is sent again every 15 seconds to 24 hours (5 minutes by default), up to 20 runs (200 at most).
- It keeps going while another chat is on screen, skips a turn while a reply is still running, and ends when the app reloads or the chat is gone.
- For runs with the window closed, use Automations. App only.

**Setup Check** (`/doctor` or **Setup Check…** in the folder menu and the title menu in the app; `comedy doctor`, or `/doctor` in the CLI REPL): Node.js, Git, GitHub sign-in (token or `gh`), Ollama, the hosts in `~/.ssh/config`, WSL distributions, CodeGraph, RTK and the OS sandbox, each with the fix when something is missing.

**Eight new guides** (`skills/`, loaded with `find_guide` or by naming them, like the others):

- `code-review`: real bugs in the diff, a branch or a pull request, each with file, line, severity and a fix; edits nothing.
- `security-review`: only exploitable findings in the branch or a pull request, with the fix.
- `simplify`: small, safe cleanups of changed code, then the tests again.
- `verify`: proves a change works end to end and reports the evidence.
- `init-project`: writes or updates `COMEDY.md` (or the `AGENTS.md` already there) with how to build, test and find things.
- `preview-dev`: the dev server and checks at mobile, tablet and desktop sizes.
- `autofix-pr`: gets a pull request green: failing checks from their logs, conflicts and review comments, fixed and checked locally.
- `deep-research`: a question across several sources, cross-checked, with citations.

`git-github` now covers the built-in GitHub tools and `manage_environment`. In the CLI REPL each new guide has a command (see Slash commands).

<a id="comedy-harness-itself"></a>

## Comedy Harness itself: its guide, your chats, settings and reminders

Ask for what you would click otherwise. It works in the app and in the terminal, with small local models too.

- **Its own guide** (`app_help`): “How do I pair my phone?” is answered from this documentation, with the real names of the buttons, in your language. Comedy Chat has it, too.
- **Your Chats** (`manage_chats`): rename, tag, pin and archive them, or move them into a project, for example “archive all chats I didn’t use for 30 days”. Deleting asks every time, with the names of the chats, and they wait 30 days in **Recently Deleted**.
- **Settings** (`change_setting`): “use at most 20 web results”, or another model or effort for this chat. It asks every time and shows the old and the new value. Permissions, the sandbox, keys and server addresses can’t be changed this way, because a website could try to talk the AI into it.
- **Reminders** (`remind_me`): “remind me at 5 pm to call mom”. A notification comes up then, without an AI. They are listed under **Automations**, where you also make, change and delete them, and in the terminal with `comedy schedule`. Comedy Harness has to be running. On Windows, **Wake the PC for automations** starts it for them. A reminder it missed comes up at the next start.
- **Your computer** (`system_info`): memory, graphics card, free disk space, battery, and which programs use the most memory.

<a id="exact-answers"></a>

## Exact answers: counted, sorted, drawn and calculated

A model guesses when it counts. For these jobs, Comedy Harness does the work itself: in Chat mode and Agent mode, in the app and in the terminal, and with small local models, too. Comedy Chat has them as well.

- **Count** (`count_and_sort`): “how many words does this text have?” Words, letters, characters, sentences and lines, also of a text file you attached.
- **Sort, shuffle and draw** (`count_and_sort`): sort a list, take out doubles, put it in a random order, or draw names or numbers from it. The computer draws, not the model.
- **A password only you see** (`make_password`): a password, a passphrase or a PIN. It waits behind dots on a card with **Show** and **Copy**. The AI doesn’t get it, and it isn’t saved with the chat.
- **A QR code** (`make_qr`): for a web address, a text, or the Wi-Fi your guests join by scanning it.
- **Calculate with code** (`calculate_with_code`): “roll two dice 100,000 times, how often is it 12?” The AI writes a small program, and it runs in a closed box: no files, no internet, no other tools. It can read the text files you attached, a CSV table for example.

<a id="files-documents-and-data"></a>

## Files, documents and data

These tools work the same in the app and the terminal CLI. The tools that change files follow the same rules as writing a file (the permission of the chat, the Sandbox, rules for paths), and `undo_changes` takes their changes back.

- **Move, copy and delete** (`move_file`, `copy_file`, `delete_file`): files and whole folders of any kind. Nothing is ever written over, and what is deleted goes to the Recycle Bin (the Trash on macOS and Linux).
- **ZIP files** (`zip_files`): see what is in one, unpack all of it or a part, or make one. Nothing is written over, and a name that would lead out of the folder is left out.
- **Download a file** (`download_file`): you are asked first, with its name, website and size. Nothing is written over, half a file is never left behind, and it is marked as coming from the web, as a browser does it.
- **Search inside documents** (`search_files`): PDF, Word, Excel and PowerPoint files, too. A hit names its page, sheet or slide, and the text is remembered, so the second search is fast.
- **Rename in the code** (`rename_symbol`): a function, class or variable everywhere it is really used, with the project's language server.
- **Change a document** (`edit_document`): text, paragraphs, table rows, slides and cells of a Word, PowerPoint or Excel file. Everything else in the file stays as it was.
- **Make a PDF** (`create_pdf`): of a Word, Excel or PowerPoint file, a Markdown file, a web page, an artifact, a picture, or a text the AI writes. Word, Excel, PowerPoint or LibreOffice makes it when one of them is installed. Without them, Comedy Harness lays the file out itself, with its tables, pictures, charts and slides, and tells you that details can look different. A file you attached to the chat works, too.
- **Change a picture** (`edit_image`): write on it, hide faces, a number plate or a name, put several pictures together, crop, rotate, flip, resize, convert to PNG, JPEG or WebP, or make the file smaller. It is saved as a new file, and what was hidden there can’t be brought back. Faces are found without the internet on Windows and macOS. On Linux, say where they are.
- **Old and unsafe packages** (`check_packages`): “are my packages safe?” reads the package files of a project (JavaScript, Python, Rust, Go, Ruby, PHP, .NET, Java, Dart and Elixir) and says which packages have a known security hole, which version fixes it, and which are old. It asks OSV.dev and the public registries, and sends them only the names and versions of public packages. Nothing is installed or changed.
- **Change sound and video** (`edit_media`): cut, join, convert, make smaller, take out the sound or one frame. It needs FFmpeg: when it isn't on the computer, you are asked before it is downloaded.
- **Look into a database** (`read_database`): the tables of an SQLite file, or the answer to one `SELECT`. It never writes.
- **Try an API** (`http_request`): any method, headers and JSON, and the whole answer. It asks once per website, except in Turbo and for reading from a server on your own computer.
- **Ask for a password or a key** (`ask_secret`): you type it into a hidden field and the AI never sees it. The commands of the chat get it as a variable until you close the app; if you agree, it is also written into the project's `.env` file.
- **Manage automations** (`manage_automations`): see, change, pause, run or delete them by asking in the chat.
- **Long attached files** (`read_attachment`, `public/attachedtext.js`): a file longer than the model can read at once doesn’t end in an error. The model gets its beginning and the places your question is about, page 200 for example, and searches or reads the rest by itself.

<a id="language-servers-auto-format-and-a-map-of-the-project"></a>

## Language servers, auto-format and a map of the project

What the AI uses to understand and tidy code, for every model, app and CLI.

- **Built into the app** (`lib/codetools.js`, Settings → General → **Code Intelligence…**). Every language server, formatter, CodeGraph and RTK listed there is installed when the PC is missing it, a few seconds after the app's window opens (`"codeToolsAuto"`, on by default), or with **Install Missing** (`comedy lsp install` in a terminal). The window asks for it, so a server started on its own, like the test suite's, never downloads anything. A program you installed yourself is used as it is. Comedy Harness's own copies go into the data folder: the npm ones (TypeScript, pyright, the HTML/CSS/JSON servers, Prettier, Biome, oxfmt) into `data/lsp`, and rust-analyzer, clangd, Ruff, CodeGraph and RTK (their latest GitHub release, checked against its SHA-256 when GitHub lists one), clang-format (its PyPI wheel) and jdtls (Eclipse's build) into `data/tools/<name>`. gopls is built with `go install` and csharp-ls with `dotnet tool install`. **What They Run On:** when a language server needs Go, the .NET SDK or Java 21+ and the PC has none, that comes too, into `data/tools/go`, `data/tools/dotnet` and `data/tools/java`: Go's newest stable release from go.dev, the .NET SDK that csharp-ls's newest release is built for (from Microsoft's builds, checked against its SHA-512) and a Java runtime of the newest long-term release from Eclipse Temurin. They are large (Go about 80 MB to download, the .NET SDK about 340 MB, Java about 60 MB) and are used only by Comedy Harness: nothing is added to your PATH. A language server turned off needs nothing, so its toolchain is not downloaded. gopls finds our Go after yours on its PATH, csharp-ls gets `DOTNET_ROOT`, jdtls runs on your Java when it is 21 or newer. With our Go, the module and build caches gopls's build fills stay in the data folder and are removed afterwards. While they run, what they keep stays in `data/tools` too: with no Go of yours, the module, build and gopls caches go to `data/tools/go-cache`. Our .NET SDK's first-run files go to `data/tools/dotnet-home`, and its first run is told not to add `~/.dotnet/tools` to your PATH and not to make an HTTPS development certificate (`DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=0`, `DOTNET_GENERATE_ASPNET_CERTIFICATE=false`). With no SDK of yours, NuGet's caches go to `data/tools/dotnet-cache`. What still lands in your user folders is what every Go and .NET install writes there: Go's usage counters (in local mode they stay on the PC and are never sent), gopls's small import index, and NuGet's default `NuGet.Config`. gofmt and `dotnet format` come with that Go and .NET SDK; rustfmt comes with Rust. A failed install is tried again after 6 hours. The **Update** button in the top bar (the round arrows) brings them all up to date, with your MCP servers and plugins: newer releases for Comedy Harness's own copies (Go, the .NET SDK and Java first; gopls and csharp-ls are built again only when the Go module proxy or NuGet has a newer one), `codegraph upgrade` for your CodeGraph and `winget upgrade` for a winget RTK. `comedy lsp` lists them, `comedy lsp install` installs the missing ones.

- **Language Servers** (`lib/lsp.js`, the `lsp` tool). A built-in registry covers TypeScript/JavaScript, Python, Rust, Go, C/C++, C#, Java, HTML, CSS and JSON. A server that is already on the PATH (`typescript-language-server`, `pyright`, `rust-analyzer`, `gopls`, `clangd`, `csharp-ls`, `jdtls`, the `vscode-*-language-server` family…) is found and used; otherwise Comedy Harness's own copy is. rustup's stand-in for `rust-analyzer` (in `~/.cargo/bin` even when that part of Rust is not installed) only counts when it really runs.
  - **More servers:** the `lspServers` setting, or a project's `.comedy/lsp.json`, add your own or change a built-in one (the project's entry wins). Each entry has a `command`, its `args` and the file `extensions` it serves; `false` (or `"disabled": true`) turns a server off:
    ```json
    { "servers": { "lua": { "command": "lua-language-server", "args": [], "extensions": [".lua"], "languageId": "lua" },
                   "css": false } }
    ```
  - **Errors after a change.** After a file is changed, the errors and warnings a running language server reports for it are added to the tool result (`[LSP diagnostics: …]`), so the AI sees a broken import at once. The first change to a file whose server is on your PC starts that server in the background, so the changes after it come back with its errors. `"editDiagnostics": false` in `settings.json` turns this off.
- **Auto-format** (`lib/formatter.js`). A changed file is formatted by the project's own formatter (`"autoFormat"` in `settings.json`, on by default): Prettier, Biome or oxfmt installed in the project's `node_modules`, or `gofmt`, `rustfmt`, Ruff, `clang-format` or `dotnet format` on your PC, else Comedy Harness's own Prettier, Biome, oxfmt, Ruff or clang-format. A formatter is used only when the project has its config (`biome.json`, a Prettier config, `go.mod`, `Cargo.toml`, `.clang-format`, `ruff.toml`…), and it is never run through `npx`. A project can say its own, which wins: `.comedy/settings.local.json` with `{ "autoFormat": true }` (or `false`). The tool result says what was formatted, and `/rewind` still works after formatting. In the Sandbox preset the formatter runs inside the project folder with the same limits as commands.
- **`repo_map`** outlines a project the AI hasn't seen: the most-used files (ranked by how many other files use the names they define) with the functions, classes and types each defines and their line numbers, in a few thousand characters (`lib/repomap.js`, no parser, no download). `focus` takes words from the task to lift the files about them. It is for folders CodeGraph hasn't indexed; use it first in a big unfamiliar folder, then `read_file` the parts it points to. It works on a folder on your PC, not an SSH or WSL one.
- **Finding files and searching in them** (`lib/findfiles.js`, `lib/searchfiles.js`): `find_files` finds files or folders by a name, a part of one or a pattern (`*.test.js`, `src/**/*.ts`), newest first, with size and date. `search_files` searches inside files and can show the lines around a hit (`context`), want exact capitals (`case_sensitive`), give only names or counts (`output`), match over several lines (`multiline`) and go on from a later hit (`offset`). Both say what they left out, and work on SSH, WSL and Docker folders too.
- **Structural search**: `search_files` with `mode: "ast"` matches code shapes with ast-grep (`sg`) when it is installed: `$NAME` stands for one node and `$$$` for any number, as in `console.log($$$)`. Without `sg` the pattern is matched as text, line by line, and the result says so. ast-grep is never downloaded.

<a id="web-search-more-providers"></a>

## Built-in web search, and more providers

`web_search` needs no key, no account and nothing installed. It is a search engine that asks other search engines, like SearXNG, but part of Comedy Harness and the same on Windows, macOS and Linux (SearXNG needs Python, and on Windows also WSL). One question goes to DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and Right Dao at the same time, to Wikipedia, and to Naver or Bing News where it fits. The program runs on your PC; your search words go to these engines, as in a browser.

- **Only what fits.** Some engines send a program they don't trust a list about something else, even adult sites. So a list has to be about the question as a whole before one line of it counts, and an engine that sends such a list, refuses, or asks for a robot check is left alone for a while. A robot check is never worked around.
- **It reads the pages.** The best ones are opened right away, and the model gets the paragraphs that answer the question instead of one line. That part is written in Rust (`rust/pages.rs`). Only public pages are opened, and with **Allowed Sites Only** only those sites.
- **Only one website, only something new** (`site`, `since`): “search only nodejs.org”, or “what happened this week”. A page from another website or from before is left out, and a result says how old it is when that is known.
- **A question to a page** (`web_fetch` with `question`): of a long page the model gets the parts that answer it, not just the beginning. Up to six pages can be read at once.
- **Exact answers from where they are known** (`lib/exactplaces.js`, `lib/exactnow.js`): the newest version of a program comes from endoflife.date or npm, the weather from Open-Meteo, and an exchange rate from the European Central Bank (through Frankfurter). They are asked only for such a question, without a key, and get nothing but the name of the program, the place or the currency.
- **Pages that only ask whether you are a robot:** the AI is told that it read nothing, instead of taking that page for the answer. Questions on Stack Overflow and packages on npm are read through the way both keep open for programs (`lib/robotcheck.js`).
- **How many results.** **Settings → Models & Keys → Web Search** has a slider with two handles, from 1 to 50: every search brings at least the minimum, and all searches of one answer together bring at most the maximum. **Custom Numbers** takes any number up to 500. 0 is not possible; to stop searching, turn web search off. It holds for every model, in the app, in the terminal (`comedy settings web-min 5`, `comedy settings web-max 20`) and in your IDE. When the web has fewer that fit, you get fewer.
- **Your own providers.** One of these is asked first, and the built-in search fills up what is missing: **SearXNG** (`searxngUrl` in `settings.json`: your own instance's address, with JSON output turned on), then Tavily, Brave, **Exa**, **Kagi** (a Bot token) and **Perplexity**. Their keys go in `searchKeys` (`exa`, `kagi`, `perplexity`, like `tavily` and `brave`), are sealed like other keys and are never exported.

Code in `lib/localsearch.js`, `lib/searchsources.js`, `lib/passages.js` and `lib/searchproviders.js`.

<a id="replies-with-interface-and-web-pictures"></a>

## Replies with interface and web pictures

**Interface in a message** (`public/genui.js`, `public/genuiview.js`, the `interactive-replies` guide). Any model, local ones too, can put a fenced `ui` block in its reply: a small JSON description that Comedy Harness draws in its own look. No tool call is needed, and nothing a model writes runs: there is no HTML and no script in a block, only the parts below.

- **To read:** rankings, tables (click a heading to sort, also in plain Markdown tables), columns, grids, cards, tabs, accordions, carousels, steps, timelines, numbers, progress bars, bar and line charts.
- **To try:** sliders, numbers, menus and switches that drive live results through formulas (a loan calculator, a chart that follows a slider) and quizzes checked on the spot.
- **To answer:** choices, buttons and forms. What you pick goes out as your next message, in the open, and waits its turn while a reply is being written. What a button sends is shown when you point at it.
- What you set is kept with the chat. The terminal, IDEs, Copy, and the Word, PDF, Markdown and HTML exports get the same content as plain text. Sloppy JSON from small models is repaired; a block nobody can read shows as it was written.

**Pictures from the web** (`find_images`, `lib/webimages.js`). The AI describes what the picture should show; Comedy Harness asks your own search sources (SearXNG, Brave), then Bing Images in the built-in browser with strict safe search, then Openverse and Wikimedia Commons, and keeps only results whose title, page or file name is about the description. A model that can see looks at the candidates before it chooses. If nothing fits, it says so instead of showing a random picture.

- Every picture shows its site and links to the page it is from; free pictures name their author and license.
- Pictures are downloaded by Comedy Harness and shown from your PC, so an answer can't make the app call an address of its choosing. Addresses on your PC or your network are refused, and only real picture files are kept.
- Small local models and models without tools get the pictures found for them when you ask to see something, in any of the app's languages.

<a id="rtk-shorter-command-output-for-the-ai"></a>

## RTK: shorter command output for the AI

RTK (Rust Token Killer) is a program that runs a command and hands back its output compressed (`git status`, test runs, builds, long listings), so the AI reads fewer tokens. It is not an MCP server, so here it is a **built-in plugin** (`lib/rtk.js`): **Customizations → Plugins** lists it with an on/off switch and what it has saved so far (`rtk gain`).

- When RTK is on your PC (winget's and cargo's folders count too), `run_command` asks `rtk rewrite` about each command. A command it knows runs as `rtk …`, and the result says so: `(Ran through RTK: rtk git status)`. Your approval and the safety checks judge the command as the AI wrote it.
- Only real programs are rewritten: PowerShell's own aliases and cmdlets (`ls`, `cat`, `curl`…) are not programs, and RTK can't run them. Other shells (Git Bash, cmd, WSL) and the Sandbox preset run commands as typed.
- Without RTK, Comedy Harness installs its own copy (RTK's latest GitHub release) with the other code-intelligence programs. When anything goes wrong (a timeout, an error), the command runs unchanged.
- `comedy rtk` shows its state, `comedy rtk on|off` turns it on or off.

---

← [Models and providers](models.md) · [All pages](README.md) · [Hidden plugins](plugins.md) →
