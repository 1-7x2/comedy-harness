<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Slash commands

Every `/` command in Comedy Harness, from one shared list: its other names, what can follow it, and where it works (the app, the terminal CLI, or an IDE over ACP). Type `/` in the message box or press Tab in the terminal chat to search and pick one, or run `/help` inside a chat. See [Terminal CLI and commands](cli.md) for `!command`, shell flags and chat tools.

**Contents:** [Chats](#chats) · [Modes and Models](#modes) · [Code](#code) · [Git and GitHub](#git) · [Files, Pictures and Documents](#files) · [Notes and Memory](#notes) · [Works by Itself](#auto) · [App and Terminal](#app) · [Numbers and Fun](#fun) · [Saved Prompts](#saved-prompts)

<a id="chats"></a>

## Chats

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Start a new chat |  | ✓ | ✓ | ✓ |
| `/compact` | Summarize older messages to free up context. Add what to keep: /compact &lt;focus&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Start a new chat from a short brief of this one: /handoff &lt;next goal&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | The branches of this chat: switch to one, or carry a summary over | Terminal: a number, or summarize and a number | ✓ | ✓ |  |
| `/rewind` | Undo the AI’s file changes back to a message | Terminal: a number from the list | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | A side question about this chat (not added to it) | your question (required) | ✓ | ✓ | ✓ |
| `/steer` | While the AI works: it reads this at its next step, no Stop (Ctrl+Enter) | what to change (required) | ✓ | ✓ |  |
| `/inject` | Context for the AI’s next step, or your next message, without a turn of its own | the context (required) | ✓ | ✓ |  |
| `/recap` | A short recap of this chat: what was done and what is left |  | ✓ | ✓ | ✓ |
| `/context` | What fills the context window, part by part |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens used in this chat (and the cost, when the provider reports it) |  | ✓ | ✓ | ✓ |
| `/status` | Model, mode, folder, branch, PR watch and loops |  | ✓ | ✓ | ✓ |
| `/insights` | A report on your chats: activity, tools, models, projects | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Rename this chat: /rename New name | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Pin or unpin this chat |  |  | ✓ |  |
| `/search` | Search chats by words or #tag: /search &lt;query&gt; | words or #tag (required) |  | ✓ |  |
| `/delete` | Move a chat to Recently Deleted: /delete [id] |  |  | ✓ |  |
| `/fork` | Fork this chat into a new one |  | ✓ | ✓ |  |
| `/copy` | Copy the last reply |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (all of it), /export md or /export html | json, md or html · Terminal: json, md or html, and a file name | ✓ | ✓ | ✓ |
| `/md` | Download this chat as Markdown | Terminal: a file name | ✓ | ✓ |  |
| `/import` | Bring back a chat saved as a file: JSON, HTML, Markdown, a trace or a chess game | Terminal: the file | ✓ | ✓ | ✓ |
| `/trace` | How the last answer was worked out, step by step | Terminal: save, and a file name | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder | all, for every chat |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (required) |  | ✓ |  |
| `/help` | Show commands |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and Models

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Switch mode, your own ones too: /mode &lt;name&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Switch to Plan Mode | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Switch to Agent Mode | what to do | ✓ | ✓ | ✓ |
| `/chat` | Switch to Chat Mode (no file edits or commands) | your message | ✓ | ✓ | ✓ |
| `/goal` | Switch to Goal Mode: it works step by step until the goal is done | the goal | ✓ | ✓ | ✓ |
| `/boost` | Switch to Boost Mode: it plans first, thinks longer and checks its own work | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Answer questions about your plan until every decision is made | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Thinking: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Fast Mode: the fast model from Settings, or thinking off (again: back) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Manage local Ollama models |  | ✓ | ✓ |  |
| `/keys` | Manage saved API keys: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Code

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Review the changes for bugs | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Audit the changes for security problems | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Review recently changed code for clarity | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Verify the project end to end | what to check | ✓ | ✓ | ✓ |
| `/e2e` | End-to-end tests: /e2e runs them, /e2e what to test writes one | what to test | ✓ | ✓ | ✓ |
| `/init` | Create or update the project instructions file |  | ✓ | ✓ | ✓ |
| `/deep-research` | Research a question in depth: /deep-research topic | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: inspect an app, file or page (no text: the REA tab) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Open this project in your editor or file manager |  | ✓ | ✓ |  |
| `/doctor` | Check your tools, Git, GitHub and environments |  | ✓ | ✓ |  |
| `/env`, `/environments` | Environments: folders, worktrees and remote machines | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Check every skill: what is wrong or worth knowing |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | How fast is it? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | a command, an address or model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git and GitHub

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Show the changed files (Files tab) |  | ✓ | ✓ | ✓ |
| `/branch` | Git branches: /branch opens them, /branch name switches | a branch | ✓ | ✓ |  |
| `/pr` | GitHub pull requests: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Watch this branch’s PR and fix failing checks by itself: /autofix-pr [number] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, Pictures and Documents

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Change the working folder | a folder | ✓ | ✓ |  |
| `/add-dir` | Let this chat work in another folder too: /add-dir [path] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Open the Browser tab, or go to an address | an address, or words to search for | ✓ | ✓ |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (required) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (required) |  | ✓ |  |
| `/terminal` | Open a terminal in the working folder (Terms tab) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Read the text in the attached images | Terminal: a picture file | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Color palette of the attached images | Terminal: a picture file | ✓ | ✓ | ✓ |
| `/ratio` | Picture and video shape for this chat: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Build a PowerPoint: /ppt topic | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Build a Word document: /doc topic | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Build an Excel spreadsheet: /sheet what it tracks | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and Memory

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian note: /note topic, /note add "text" to Note, /note link A and B, /note search word | the topic | ✓ | ✓ | ✓ |
| `/vault` | Choose your Obsidian vault (Settings → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | How the AI writes to you and what it calls you | Terminal: tone, nickname, pronouns, instructions… and what to set | ✓ | ✓ |  |
| `/memory` | What is kept from one chat to the next: /memory [summary\|chats\|project\|history], or /memory add &lt;text&gt; | add, and what to remember | ✓ | ✓ |  |
| `/learn` | Save lessons or a skill from this chat | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by Itself

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Hand a task to a background agent: it works on its own (see the Agents tab) | the task (required) | ✓ | ✓ |  |
| `/tasks` | What runs and ran in this chat, and what it printed (Terms tab) | Terminal: an id, stop &lt;id&gt; or clear | ✓ | ✓ | ✓ |
| `/loop` | Repeat a prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ | ✓ |  |
| `/schedule` | Schedule a recurring automation |  | ✓ | ✓ |  |
| `/workflow` | Run a saved workflow: /workflow name (no name: list them) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and Terminal

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Add or manage projects |  | ✓ | ✓ |  |
| `/tools` | Every tool the AI has in this chat, and which it can’t use here | a word to look for | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Open Customizations (Skills, Rules, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Reload skills and customizations |  | ✓ | ✓ | ✓ |
| `/focus` | Focus Mode on or off (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Open the terminal CLI in a new window (same chats) |  | ✓ |  |  |
| `/settings` | Open Settings, or look for one: /settings web search | what you look for · Terminal: a name, and its new value | ✓ | ✓ |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and Fun

| Command | What it does | What can follow | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Exact calculator: /calc 15% of 240 | a sum, like 15% of 240 (required) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Roll dice: /roll d20, /roll 2d6+3 (no type = asks which die) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Flip a coin: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Play chess against this chat’s model: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ | ✓ |  |
| `/block-cascade` | Play Block Cascade (falling blocks), also while a reply is being written |  | ✓ | ✓ |  |
| `/joke` | Tell a joke (no tokens spent, except in Extra Response Mode) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Joking: the joke and pun helper reads this message (/j or /hj anywhere in it) | your joke (required) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Saved Prompts

Your own saved prompts (added under **Customizations → Skills**) run as `/name` too, in both the app and the terminal chat. Anything you type after the name is added to the end of the prompt, or placed where `$ARGUMENTS` stands in it.

---

← [Terminal CLI and commands](cli.md) · [All pages](README.md) · [Hooks, extensions and storage](extend.md) →
