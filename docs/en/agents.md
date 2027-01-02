<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Agents and modes

How the AI works in Comedy Harness: its modes, helper agents, automations, the tools and guides it loads, and the rules it works under.

Pick how the AI works with the mode switch next to the message box, or with a slash command:

| Mode | What it does |
|---|---|
| **Agent** | The default. Reads, writes and edits files, runs commands, uses the browser and hands parts of the job to helper agents. |
| **Plan** | Read-only. It looks around and ends with a plan (`submit_plan`) for you to approve before anything changes. |
| **Goal** | `/goal`: an autonomous loop that keeps working and checking until the goal is met. |
| **Boost** | `/boost`: deep architectural rigor for big or tricky changes. |
| **Chat** | Talking and web tools only. |

Teamwork is always on in Agent, Goal and Boost mode, with nothing to switch on: the AI hands parts of a job to helpers (`delegate_task`; helpers handed out together work at the same time), you can write **your own helper agents** (Markdown files with their own tools, model and instructions), a helper can work in **its own Git copy** on a branch, and a reviewer helper reads and runs the changed files before the agent finishes. Your own custom modes and spend caps are below.

**Contents:** [Custom modes and spend caps](#custom-modes-and-spend-caps) · [Helper agents of your own, and their own Git copy](#helper-agents-of-your-own-and-their-own-git-copy) · [Automations](#automations) · [Tools and guides on demand](#tools-and-guides-on-demand) · [Surgical edits](#surgical-edits) · [Honest work: no cheating on tests, no rewrites](#honest-work-no-cheating-on-tests-no-rewrites) · [Rules files](#rules-files) · [Context, tokens and tool execution](#context-tokens-and-tool-execution) · [Reports, bugs along the way, looking things up, and help for small models](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [Good UI and big projects](#good-ui-and-big-projects) · [Where the AI puts new files: the Comedy Harness folder and its scratchpad](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [The reasoning loop and its trace](#the-reasoning-loop-and-its-trace) · [Waiting with a timer](#waiting-with-a-timer) · [Undo the AI's file changes](#undo-the-ais-file-changes) · [Apps ship ready to use: update.bat and an installer](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Live events and the chat index](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Custom modes and spend caps

- **Your own modes.** A Markdown file in `.comedy/modes/` (the project's) or `~/.comedy/modes/` (yours; the project's wins on the same name) adds a mode next to Agent, Plan, Goal, Boost and Chat. The five built-in names can't be reused (`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` is the allow-list (globs like `write_*` work; leave it out for every tool). `editPaths` limits where the file-writing tools may write, inside the working folder only; while it is set, commands run only if `tools` names `run_command`. `preset` is the permission it starts with and `model` an optional model. The body is the mode's extra instruction. The server enforces the tool list and paths on every call, also inside `run_code`. The terminal chat's `/mode` lists them and `/mode <name>` switches. In the app they are in the mode menu with a **Custom** badge, and `/mode <name>` works there too; the AI is told the mode's rules and gets only its tools. `GET /api/modes?ws=<folder>` lists them.
- **Spend Caps.** `spendCapChat` (US dollars per chat), `spendCapDaily` (all chats today) and `spendWarnAt` (a fraction of a cap, `0.8` by default) in `settings.json` (`public/spendcap.js`). Before each model call the app and the terminal chat check them: at `spendWarnAt` of a cap it warns once, and at the cap the run stops with a message saying which cap and how much was spent. Cost is what the provider reports (OpenRouter does), or your `modelPricing` (`{"provider:model": {"input": 0.5, "output": 1.5}}`, dollars per 1M tokens); local models are free unless you price them. `GET /api/spend/today` gives today's total. In the app they are in Settings → Models & Keys → **Prices & Spending…**, and a chat stopped by a cap says so under its last reply.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Helper agents of your own, and their own Git copy

A helper agent is a Markdown file in `.comedy/agents/` or `.agents/agents/` (the project's) or `~/.comedy/agents/` (yours, for every project; the project's wins on the same name) (`lib/agents.js`):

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
- **`isolation: worktree`** (or `delegate_task`'s `isolation: "worktree"` for any helper): the helper works in its own Git copy of the project (`git worktree`, in `%TEMP%\comedy-worktrees\`), made from the last commit, on a branch `comedy/helper-<name>-<id>`. When it finishes, its changes are committed on that branch and the copy is removed; the result names the branch and what changed, so several helpers can change the same files without getting in each other's way. Your folder is not touched, so the reviewer and the checks before "done" leave those changes alone. The Files tab lists the helper branches with **View Diff**, **Merge** and **Delete**. A folder that is not a Git repository (or has no commit yet) says so instead.
- The Git Worktree checkout mode now says when the folder has uncommitted changes (they are not in the new copy).
- **`.worktreeinclude`**: a file at the repository root (`.gitignore` patterns, one per line) that lists ignored local files a new worktree needs too, like `.env.local` or a dev config. Each file that matches and that Git ignores is copied into a new worktree, for the Git Worktree checkout mode and for a helper's copy (never over a file that is already there; at most 2000 files and 200 MB). Nothing is copied without the file.
- **Look at a worktree branch and merge it** (`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…` shows what a branch changed since it left the current one, and `POST /api/worktrees/merge` (`workspace`, `branch`, optionally `keepConflicts`) merges it into the current branch. It refuses while the project has uncommitted changes (it lists them), and on a conflict it aborts the merge and lists the conflicting files, unless `keepConflicts` leaves the merge open for you to resolve. In the Files tab, **Merge** asks first; on a conflict you choose **Let the AI Resolve Them** (the merge stays open and the AI gets the conflicting files as your next message) or **Fix Them Myself**.

<a id="automations"></a>

## Automations

**Automations** (sidebar, or the AI's `schedule_task`) run a prompt on a schedule, each run in a fresh chat ("Automation: <name>") in its working folder, with its own model and permission. Schedules: every 15, 30, 60 or 360 minutes; daily at a set time; **once** at a date and time (it turns itself off after); or **cron** (`minute hour day month weekday`, like `*/30 9-17 * * MON-FRI`; ranges, steps, names, and day-of-month or weekday as cron does). The window shows the next run before you save, and each automation's last run (done, or why it failed) with **Open Chat**. An automation whose folder was moved or deleted does not run (before, it went on in another folder); the window says so and lets you pick a new one.

- **Comedy Harness's server runs them** (`server.js`, `public/schedule.js`), with the terminal CLI's agent and no window, so they keep going while the page is closed or reloaded, as long as Comedy Harness itself runs (the desktop app: while its window is open; the browser version: while `server.js` runs). Before, they only ran while the page was open.
- **Reminders** stand in the same window: a text and a time, and a notification comes up, without an AI. See [Comedy Harness itself](tools.md#comedy-harness-itself).
- Nobody watches a run: anything that would need your OK is answered no and downloads never run, so pick the permission it needs (Auto-Read, Workspace, Sandbox or Turbo). A run stops at its time limit: 30 minutes, unless you pick another. The form also sets the days of the week, the model and the thinking level, says the schedule in words, and **Duplicate** starts a new one from an old one. When a run is done, a notification says so and a click opens its chat.

<a id="tools-and-guides-on-demand"></a>

## Tools and guides on demand

Instead of putting every tool and playbook into every prompt, each AI looks them up when its task needs them (OpenCode's partial tool catalog with a search function, and DeepSeek Harness's skill catalog that holds only summaries):

- **Everyday tools are loaded**: `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. The rest (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) are named in one line of the prompt.
- **`find_tool`** searches them by what the model wants to do (or by exact names) and loads the matches for the rest of the chat. Calling one by its name also loads it and runs the call. Local models get them too now (they used to lose them altogether). With no words it lists every tool there is, in groups: the built-in ones, REA, each MCP server (a plugin's too) and each extension, and says what isn't available now and why. `all github`, or `all` and a server's name, gives one group with what each tool does.
- **The tool list keeps its order.** The everyday tools come first, then the loaded extras in the order they were loaded: a new one goes at the end, one used again keeps its place, and when more than 8 are loaded the one used longest ago goes. The tool list is the start of every request, so the model (and a provider's prompt cache) doesn't read it all again each time a tool loads (DeepSeek Harness's rule for its KV cache). The terminal CLI does the same.
- **Tools the user's words clearly call for** load before the model starts ("background task" loads `manage_task`, "installer" `package_app`, "patch" `apply_patch`, "click … on the page" `web_interact`…), because small models seldom go looking. Each loaded extra tool gets one line saying when to use it.
- **`find_guide`** loads a playbook by name or by words for the task ("good ui", "installer", "big project", "git"). The prompt names the guides, and a message that clearly fits one gets a one-line pointer ("This task calls for good-ui: load it with find_guide before you start"). `use_skill` still works as the older name.
- **Guides load by themselves.** A message that names a guide (or says REA / reverse engineer) has it loaded before the model starts, and the guides that fit a message are pointed to in the prompt. There is no attach button in the Tasks pane any more; `@skill:<name>` in a message still works.
- **Folder rules arrive when needed**: a sub-folder's own `AGENTS.md` or `COMEDY.md` is added to the first tool result inside that folder (the working folder's own file is in the prompt as before).
- **Long output is kept**: a tool result over 24,000 characters is saved in `.comedy/outputs/` in the working folder, and the model sees its start and end and reads the rest in parts.

<a id="surgical-edits"></a>

## Surgical edits

How every model changes existing files (`lib/edit.js`), after studying DeepSeek Harness's editor and patch code and OpenCode's edit tool with Reverse Engineer Anything:

- `edit_file` matches `old_string` exactly first. If that fails it retries, in order: without the line numbers copied from `read_file` (also when only the first line lacks them), with written-out `\n` turned into line breaks, ignoring curly quotes and dashes, trailing spaces, indentation (the new text is re-indented to fit) and spacing inside lines. Each pass must find exactly **one** place; two places are an error that lists their line numbers.
- **Not Found** shows the closest lines of the file, with numbers, how alike they are and the first line that differs, so the next try can copy them.
- **By line number**: `start_line` / `end_line` replace lines from the latest `read_file` of the file. Comedy Harness refuses them if the file was not read in this chat or changed since.
- The result shows the changed lines with a little context, so the model can check its edit without reading the file again. The file's own line endings (CRLF or LF) are kept.
- `multi_edit` uses the same matching for each edit (all or nothing). `apply_patch` works out every file first, with forgiving hunk matching, and writes nothing if any part does not fit.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Honest work: no cheating on tests, no rewrites

The rules every AI works under (`public/integrity.js`, checked on the server in `lib/guard.js`, so the app, helper agents and the CLI all get them):

- **Existing tests can only grow.** New test cases are fine, and so is adding a name to an existing import line. Refused: changing or removing a line of an existing test, deleting or moving a test, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` anywhere, `if (false)`, `process.exit` or `jest.mock` added to an existing test, a `test` script that no longer runs the tests (`exit 0`, `echo`, `|| true`), and the same through `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Tests the chat created itself are its own.
- **Existing files are edited, not rewritten.** `write_file` makes new files; overwriting an existing one is refused (unless this chat made it), and so is an edit that replaces 80% or more of a file of 30+ lines, or a shell redirect over an existing code file. Overwriting also needs a read first.
- **Only the user's own words lift them**: "change / update / edit the test", "the test is wrong", "you can edit the tests", "update the snapshots", or "rewrite it from scratch", "tulis ulang". "Fix the failing tests" does not count: it usually means "make them pass".
- Every refusal says why and what to do instead (fix the code, add a new test case, ask the user). The `honest-testing` and `surgical-edits` guides explain the method.

<a id="rules-files"></a>

## Rules files

What every AI is told to follow, found the way people keep them, most general first (a more specific one wins) (`lib/rules.js`):

- **Yours, for every project**: `~/.comedy/COMEDY.md` (or `AGENTS.md`) and `~/.comedy/rules/*.md`.
- **Folders above the project**: `COMEDY.md` or `AGENTS.md` in each parent folder, up to your home folder.
- **The project**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md`, and rule folders `.agents/rules/` and `.comedy/rules/`.
- **Your private notes**: `COMEDY.local.md`, `AGENTS.local.md`.
- Other AI tools' own rules files (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) are not rules here: put what every AI should follow in `AGENTS.md` or `COMEDY.md`. The Markdown ones are still read as background, as below.
- **The project's Markdown files are read first** (`lib/projectdocs.js`). Before an AI works on a folder, Comedy Harness reads its Markdown files itself and hands over the ones that say the most: a hand-off, `CLAUDE.md`, the README, a plan, notes. How much fits depends on the model; the rest are named, and the AI opens them when the task needs them. They are background, not orders. Of a folder you haven't trusted yet, only the names are given, and a folder called `DO NOT READ` is never opened.
- A line `@docs/style.md` pulls that file in (up to 4 levels). Files with the same text are listed once, so a `COMEDY.md` that only says `@AGENTS.md` adds nothing.
- A rule file whose front matter has `paths:` (or `globs:`) with patterns like `src/**/*.ts` is not in the prompt: it comes with the first tool result that touches a matching file, like a sub-folder's own `AGENTS.md`.
- Customizations → Rules lists every file found and what it covers. The terminal CLI now gets them too, with your memories and custom instructions.

<a id="context-tokens-and-tool-execution"></a>

## Context, tokens and tool execution

How the agent loop spends the model's context window and runs its tools, for every model, in the app and the CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Compact tool schemas.** Tool schemas go out with every request, so they are cut down on the wire to what a model needs to make a call: names, types, required, allowed values, short notes. Validator-only parts (`additionalProperties`, regex patterns, `maximum: 9007199254740991`, `$schema`) are dropped and unions are merged (REA's `update_analysis_settings` lists each of 28 settings as its own branch: 9.4 KB, now 1.5 KB). Local models get the `tiny` profile (one plain type per field, short notes, deep nesting folded into a line of field names); cloud models get `lean`. REA's 255 tools: 258 KB as before, 164 KB tiny (37% less); the four REA tools loaded for an REA question: 6.0 KB → 3.9 KB per request. A compact schema only ever loosens a schema (checked on thousands of generated calls against every REA tool); call repair, `find_tool` and the tools themselves still use the full schemas. `schemaProfile` (`full`, `lean`, `tiny`) in `settings.json` overrides the choice.
- **Rolling compaction.** When a request would pass 80% of the model's window, the oldest part is folded first: whole earlier turns are summarized by the model (merged with the summary from before; every message gets its share of the summarizer's budget, so a fact in the middle of a long paste survives), then, if needed, the oldest steps of the task in progress become exact one-line breadcrumbs. The latest message and newest steps are never folded, and a tool call is never separated from its result. The folded messages stay on screen; a card says what was folded ("about 30k → 15k of 33k tokens"). If the model cannot write a summary, a plain list of what happened is used. `/compact` still folds everything at once.
- **Tool output sized to the window.** The newest step's results may take up to 40% of the window; older ones still shown in full a fifth (local models at most 16,000 characters). The middle is cut, the start and end kept, and a saved-output file is named.
- **Tokens and cost.** Every reply's tokens in, out and cached (and the cost, when the provider reports one, like OpenRouter; there is no made-up price list), tokens per second for local models, totals per chat including helper agents: on each reply, in the context meter's tooltip and with `/cost` (app and CLI; `comedy run` prints the total at the end). Hooks for plugins: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Batching and short-circuits.** Reads in one reply that need no OK (`read_file`, `list_dir`, `search_files`, `web_fetch`…) run at the same time, up to 6, with results in the order asked; helpers handed out together already did. Once the user denies a call, the rest of that reply is skipped; a change to a file whose earlier change in the same reply failed is skipped too ("read it again first"). Every call still gets an answer.
- **Safe parallel edits.** Changes to one file run one at a time (`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` and a one-hunk revert wait for each other per file, so two calls at once can't overwrite each other (the same file under another spelling, a symlink or a different letter case is the same file; changes to several files lock them in a fixed order). A file you or a command changed after the AI read it is caught before it is overwritten: the edit is refused with "changed since you read it, read it again before editing" (`lib/guard.js`).
- **Network drops.** Wi-Fi gone, a VPN reconnecting, DNS that doesn't answer or a reset connection don't end the turn (`public/netretry.js`). An outage gets its own retry budget of 10 minutes, apart from a busy provider's, with waits that start at 2 seconds, double up to a minute and are jittered; a wait ends early once the computer is online again. A reply cut off in the middle continues from where it stopped instead of starting again; no tool call of that step has run yet, so nothing runs twice. An answer from the provider (a wrong key, a rate limit) is not an outage. A local model that refuses the connection is not retried, since it is not running. App and CLI.
- **Steering while the AI works** (`public/steering.js`). In the app, `Ctrl+Enter` (or `/steer <text>`) reaches the running turn at its next step, after the current step's tool calls or before the turn would end, without stopping it. `/inject <text>` adds context only: it joins the turn at its next step, or the next message you send when nothing is running, and starts no turn of its own. Plain `Enter` does the same for a job with steps: the AI finishes the step it is on, reads your message, and puts something new on its task list. A row above the box lets you edit it, take it back or let it wait until the reply is done; **Settings → General** makes every message wait. A plain answer without steps ends first. While the AI asks a question, what you type is your answer. The terminal chat has the same `/steer <text>` and `/inject <text>` while a turn runs, and so does any other line typed at a terminal while a job runs; commands and piped lines wait for the turn to end.
- **A plan that can change** (`public/tasklist.js`). For a job with several steps the AI keeps a task list with `todo_write`: you see it under its answer and in **Tasks**. A step that turns out not to be needed comes off the list, or stays on it as skipped, with the reason. A skipped step is not open work: the AI is not sent back to it, and it is left out of the count. The same in the app, the terminal and IDEs.
- **Commands stream, and Stop stops them.** `run_command` shows its output in the tool card (and in the CLI) while it runs. Stop now also ends the command and everything it started; before, it kept running until its timeout.
- **Tool calls inside `run_code`.** Each tool call a `run_code` script makes is listed under its card while it runs (the tool, a short preview of what it was given, ✓ or ✗ and how long it took) and stays with the chat, so the card is not one opaque block. The terminal chat prints them as `↳` lines, and `--output-format stream-json` sends them as `tool_progress` events.
- **Code that needs your OK.** When a `run_code` script wants to do something that asks you, the usual card comes up under it, and the script waits for your answer. What you allow for this chat counts for the rest of the script, too. When you say no, the script hears why and can go on without it.
- **Real diffs.** Edits show a unified diff of the file (added, removed, context, line numbers) in their tool card and the Files tab, with exact added/removed counts. The model's own result text is unchanged.
- **"18.2k until auto-compact".** Next to the context meter, how many tokens are left before the next request is compacted (the same sum the compaction check makes, so it reaches 0 exactly when it happens). The tooltip has the exact numbers. The CLI prints it after each turn.
- **`/context`** shows what fills the window, part by part: the base instructions, rules files, your custom instructions, memories, the summary of folded turns, the tools sent now and the ones loaded later, messages, tool results, pictures, the room kept for the reply, what is free and how far it is to auto-compact.
- **`/btw <question>`** asks a side question about the chat (the model sees its latest messages) and shows the answer in a window. Nothing is added to the chat, so the work in progress is not thrown off. App and CLI.
- Checks: `npm test` (or `node --test scripts/checks`): schemas, compaction, usage, diffs, reports, lookups, Big Brain, Ollama windows, built-in vision, the color picker, permission rules, rules files, checkpoints, hooks, wire formats, the Sandbox and other hard limits, notebooks, MCP resources and prompts, the API header and the page's security policy, and Environments, GitHub and the preview tools.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Reports, bugs along the way, looking things up, and help for small models

For every AI in Comedy Harness (cloud and local models, every mode, helper agents and the CLI):

- **A report at the end of a job** (`public/report.js`). A job that used tools ends with **Changed**, **Added**, **Fixed along the way**, **Verified** (what was run and what it showed) and **Not done or not verified**. When a reply has no report, the harness adds one from the tool log (files changed with +/− counts, files added, commands with their exit codes); when the model's report leaves out a file it changed, the file is named. Never from the model's word alone.
- **Bugs fixed along the way.** Every AI is told to fix small, clearly right bugs it comes across, even outside its task (and to describe big or unclear ones instead of changing them; tests are never weakened). The teamwork reviewer looks for them too. Small models also get Big Brain's **bug sweep** (below), because a rule alone was not enough: gemma4:e4b read `price * 9` under a "10% off" comment four times and never mentioned it until the sweep showed it the code.
- **Looking it up instead of giving up** (`public/lookup.js`). Every AI with web search is told to search for a name, term or error it doesn't know instead of asking the user to explain it. When a reply still gives up ("MCP is not a concept I know", "provide more context on what X is"), the harness searches once and the model answers again from the results. Guardrails: only for a reply that plainly says it doesn't know; only for words the user wrote (never a term the model brought up); never about the user's own things or files; once per turn, never for something already searched, and the second answer is not checked again; results that don't mention the term count as nothing found, and the reply then says so. "MCP" is explained to every AI (as "REA" is): the Model Context Protocol, how REA runs, which other servers are connected, and how to connect one (see MCP servers above).
- **Big Brain** (`public/plugins/bigbrain.js`, hidden). For every model, exact facts small models get wrong are worked out in code and put next to the message, and a reply that contradicts them gets the right fact added: letters in a word (strawberry has 3 r), which decimal is bigger (9.9 > 9.11), primes (391 = 17 × 23), weekdays and days between dates. Small models (14B and under, or names like mini/nano/lite/7b) and any model with thinking at Off or Low also get a short thinking aid, a step-by-step note on trick questions and word problems, and the bug sweep: once a job that changed code is done and working, one focused question with the code in front of it ("for each function, compare what its comment or name says with what it does"). Replaying the real request: 0 of 3 found the bug without the code shown, 3 of 3 with it.

<a id="good-ui-and-big-projects"></a>

## Good UI and big projects

- **Good UI**: on any message about a user interface (a page, screen, form, dashboard, game HUD, in several languages), the prompt points every AI to the `good-ui` guide, which it loads with `find_guide`. The guide covers layout and a spacing scale, type, color tokens with readable contrast and a dark theme, real buttons and labelled inputs, focus, loading, empty and error states, accessibility, phone to desktop sizes, and checking the result before calling it done.
- **Big projects**: the `big-projects` guide (start with `list_dir` depth 2 and the README and manifest, then search instead of reading everything) is pointed to when a message is about a whole project. The file tools filter by themselves (`lib/scan.js`):
  - Skipped: dependencies, build output, caches, virtual environments, `.git`, anything in `.gitignore`, lockfiles, minified files and source maps, binaries, and files over 1 MB.
  - `list_dir` marks them (and takes `depth` 1 to 4 for a tree); `search_files` says what it skipped; `read_file` reads big files in parts.
  - To look inside one anyway, give its path.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Where the AI puts new files: the Comedy Harness folder and its scratchpad

Two places of the AI's own, both outside your projects (`lib/workfolders.js`, `public/scratchpad.js`):

- **The Comedy Harness folder** (`Documents\Comedy Harness`, or the folder in `COMEDY_OUTPUT_DIR`) is where finished files go when a chat has no project folder. It has one subfolder per kind of file: `Images`, `Documents`, `Videos`, `Sounds`, `3D`, and `Projects\<name>` for a whole app. Every AI is told this. A file written loose in the folder is moved into the right subfolder by its type (`.png` into `Images`, `.docx` into `Documents`…), a folder named `images` or `media\images` is folded into `Images`, and a folder the AI made up there (`cheese-guide\index.html`) goes under `Projects`, so the folder doesn't fill up with strays.
- **Screenshots**: every picture the AI takes of the screen or of a web page is saved in `Documents\Comedy Harness\Screenshots`, named by what took it, when, and the site. They stay until you delete them, also when their chat is deleted.
- **The scratchpad** is a private folder for each chat (`scratch\<chat id>` in the data folder) for drafts, test renders and temporary scripts. The AI writes `scratchpad/draft.png`, and the app and the CLI turn that into the real path before the call runs. The folder is an allowed folder for that chat, so it needs no approval, and only the finished file goes to you. `GET /api/scratch?sessionId=…` lists what is in a chat's scratchpad, `POST /api/scratch/keep` (`sessionId`, `path`, optionally `workspace`) copies a file to the project folder or the Comedy Harness folder (never over an existing file), and `POST /api/scratch/clear` empties it. The Files tab lists a chat's scratchpad with **Keep**, **Open Folder** and **Clear Scratchpad**. The scratchpad of a deleted chat is removed at start-up once it is a week old.

<a id="the-reasoning-loop-and-its-trace"></a>

## The reasoning loop and its trace

Every model works in the same loop: think, act, look at the result, repeat, then answer (`public/react.js`, `public/turnloop.js`).

- **Thinking and Search** is one block in the chat: thoughts, web searches and the pages read that follow each other, each step with its title and the sites it used. It is open while the AI works on it and closes when the answer begins; click it to open it again.
- **Trace** under an answer shows the whole way there, step by step: what the AI thought, what it did, what came back, and how long each part took. **Copy** gives it as text, **Save** as a `.jsonl` file. It is read from the chat itself, so older chats have traces too.
- **Models that can't call tools** work in Agent, Goal and Boost mode as well: they write one decision at a time, and Comedy Harness runs it under the same permissions and checks.
- **Out of steps?** The AI gets one last reply to say what it has and what is not done, instead of stopping silently. The same happens when it only repeats calls that change nothing. If every change to a file failed, the answer says so, whatever the model claims.
- CLI: `/trace`, `/trace save [file]`, and `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Waiting with a timer

When the AI waits for something long (a build, a test suite, a download), it sets a timer and sleeps instead of checking again and again (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **It estimates the time.** The first timer is how long the same command took before, or one minute. After that it follows the progress the program prints: shorter when it goes faster than expected, longer when it goes slower, at most 30 minutes.
- **It wakes up early** when the task ends, when the text it waits for appears, or when you send a message.
- A row above the message box shows the timer, the time left and the progress, with **Wake Now**.

<a id="undo-the-ais-file-changes"></a>

## Undo the AI's file changes

Before `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` or `package_app` change a file, a copy is kept, by chat and by message (`lib/checkpoints.js`, in `checkpoints/` next to the chats; deleted with the chat). With whole-workspace snapshots (below) the changes made by commands are covered too; without Git on your PC they are not.

- **Just ask**: tell the AI to undo its work ("undo that", "put it back the way it was") and it does (`undo_changes`): the last turn, everything in this chat or one file, what commands changed included. An undo can be undone too. It asks first when that would overwrite something you changed since (Turbo never asks).
- **Files Tab**: **Revert** on a file puts it back as it was before this chat changed it (a file the chat made is deleted); **Undo All File Changes** does every file.
- **Changes Since Your Last Message** (Files tab, with whole-workspace snapshots on): every file the last turn changed in the project folder, commands included, each with its diff in parts. **Revert Part** puts one part back and leaves the rest; `/rewind` can undo that too.
- **Deliverables**: when a turn changed files in the project folder, a card under its last reply lists them (added, changed or deleted, lines added and removed; the files the AI handed over are marked) with **Review**, which opens the Files tab.
- **`/rewind`** (or `Alt+Shift+Z`, or **Rewind…** in the title menu) lists your messages, newest first, with the files the AI changed in each turn. Messages you sent while the AI worked are in the list, too. Every message of yours also has a **Rewind** button in the chat. Pick one and how to go back:
  - **Code and Chat**: the files go back to how they were before that message, and the chat returns to it; your message waits in the box again. What the AI set in motion after it goes back, too: background tasks and helpers are stopped, chats it started go to Recently Deleted, and what it scheduled or remembered is as it was. You are asked first, with all of it in a list. What already went out, like a push or a pull request, stays, and so do Git commits.
  - **Code Only**: the files go back; the messages stay.
  - **Chat Only**: the chat returns to that message; the files stay as they are.

  What came after the message is kept as a branch you can switch back to (‹ ›, as after Edit and Retry). The code modes are off for a message after which no files changed. Earlier undos are listed with **Undo This Undo**. Right-click one of your messages → **Undo File Changes from Here…** is the same as Code only.
- **Editing or retrying** an earlier message asks whether to put the files back too, so the new answer starts from where the old one did.
- A file changed afterwards by you or a command is named before it is overwritten. The state before an undo is kept as well ("Before an earlier undo"), so an undo can be undone. The Files tab follows: an undo takes the files off its list, and undoing that undo puts them back on it.
- CLI: `/rewind`, or `comedy rewind [chat]`.
- **Whole-workspace snapshots** (`lib/snapshots.js`, on by default; `"workspaceSnapshots": false` in `settings.json` turns them off; needs Git on the PATH). The app and the CLI mark the start and end of each turn, and the project folder is snapshotted before and after each `run_command`. What commands changed in a turn then joins that turn's file copies, so **`/rewind` and Revert also undo what commands changed**, not only what the file tools did. The snapshots are a separate Git store in the data folder (`snapshots/`), never in the project's own `.git`, and they work in folders that are not Git repositories. They follow `.gitignore` and the same skip list as the file tools (dependencies, build output, binaries), skip files over 2 MB (256 KB for binaries) and keep the last 80 turns of a chat. A folder too slow to snapshot (over 4 seconds for one command) keeps only the turn marks.
  - `POST /api/snapshots/revert-hunk` puts back one hunk of a file's diff (`ws`, `file`, `hunkIndex` or `hunkHeader`, optionally `sessionId` and `turn`) and leaves the rest of the change alone. Given both `hunkIndex` and `hunkHeader`, the hunk at that index must still have that header (the file may have changed since it was shown), or nothing changes.
  - `GET /api/snapshots/net?sessionId=…&turn=…` gives a turn's net diff: what the whole turn changed in the folder, start to end, however many steps and commands it took. `&live=1` compares the turn's start with the folder as it is now (the Files tab uses this).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Apps ship ready to use: update.bat and an installer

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

<a id="live-events-and-the-chat-index"></a>

## Live events and the chat index

- **Live event stream.** `GET /api/events` is a Server-Sent Events stream of what Comedy Harness is doing, for every surface at once (`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn` and `workspace.merged`. Like every `/api` call it needs the app's own header, so read it with `fetch`. `?since=<seq>` (or `Last-Event-ID`) replays what you missed from the last 500 events, and a `bus.gap` event says when that is too old. `?types=tool.start,tool.end` and `?sessionId=<chat>` narrow it. A client too slow to keep up is dropped instead of holding the server up. `GET /api/events/stats` shows the counters, the folder watcher, the chat index and whether snapshots are on.
- **Chat search.** Finding an earlier chat (`search_chats`, "what did we do last time?") uses a SQLite full-text index, `chat-index.sqlite` in the data folder (`lib/chatindex.js`, Node's built-in `node:sqlite`). The chat files stay the only source of truth: the index is rebuilt from them and updated a few seconds after a chat is saved. Where `node:sqlite` isn't available, search falls back to the older JSON index (`chat-index.json`).

---

← [Features](features.md) · [All pages](README.md) · [Models and providers](models.md) →
