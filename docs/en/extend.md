<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Hooks, extensions and storage

Ways to extend Comedy Harness (hooks, extensions, sidecars, webhooks and channels) and how it keeps storage, timing traces and memory tidy.

**On this page:** [Hooks](#hooks) · [Extensions, sidecars, webhooks and channels](#extensions-sidecars-webhooks-and-channels) · [Storage, traces and memory upkeep](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hooks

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

**The events** (`HOOK_EVENTS` in `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` and `ElicitationResult`. The terminal CLI now fires the same events as the app, with the same fields (all of them except `WorktreeCreate`, `WorktreeRemove` and `FileChanged`, which the server fires for the app's worktrees and watched files). `comedy run --output-format stream-json --include-hook-events` prints each hook that ran as an event.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Extensions, sidecars, webhooks and channels

Four ways to add to Comedy Harness with your own code. Each runs code on this PC, so nothing starts until you approve it, and an approval is for that exact file: change the file and it asks again. They work in the browser version and the desktop app (the routes are in `lib/extroutes.js`). In the app, Customizations → **Extensions & Sidecars** lists the extensions (on or off, **Trust** for a project's own, their panels), the sidecars (**Approve**, **Start**, **Stop**, **Restart**, **Logs**), the channels' questions waiting for you and the folder's Git forge, with **Reload Extensions**; Settings → General → **Webhooks…** edits the listener and its rules and shows the recent deliveries.

- **Extensions** (`lib/extensions.js`): ESM files in `~/.comedy/extensions/` (`*.mjs` or `<name>/index.mjs`), a project's `.comedy/extensions/` (needs your OK and a trusted folder) or an enabled plugin's `extensions/` folder. An extension exports `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` or `compaction` (or `defineMod({…})`). `/reload` in the terminal chat, or `POST /api/reload`, loads them again without a restart. `GET /api/extensions?workspace=…` lists them, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) approves one and `POST /api/extensions/toggle` turns one on or off.
- **Sidecars** (`lib/sidecars.js`): a program kept running next to the app. A `sidecar.json` in `~/.comedy/sidecars/<name>/` or an enabled plugin has a `command`, `args`, `cwd`, `env`, `autoStart` and `restart` (a crashed sidecar is started again after 1 second, doubling up to 60, at most 10 times by default). `GET /api/sidecars` lists them with their state, `POST /api/sidecars/approve`, `start`, `stop` and `restart` run them, and `GET /api/sidecars/logs?name=…` shows the last 500 lines of output.
- **Inbound webhooks** (`lib/webhooks.js`): a separate listener, off by default. In `settings.json`, `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; it stays on this PC unless you change `host`. A rule has a `path`, the `events` it takes (`*` for all), a `secret`, and an `action`: `notify` (a note), `automation` (run one of your Automations, `automationId`) or `cli` (a headless run with your `prompt`, its `permission` and `model`). A request must carry a valid HMAC-SHA256 signature (GitHub's `X-Hub-Signature-256` style) unless the rule says `allowUnsigned`. `GET /api/webhooks/deliveries` shows the last 100 deliveries.
- **Channels** (`lib/channels.js`): chat adapters a plugin, extension or sidecar registers (a messaging app, say) can receive messages, reply, and ask you to approve a tool call by message. `GET /api/channels` lists them and what is waiting for an answer; `POST /api/channels/<id>/approval` (`id`, `decision`) answers.
- **Other Git hosts.** Besides the GitHub tools, the AI has `forge_prs`, `forge_issues`, `forge_checks` and `forge_repos`, which also work with **GitLab** (`glab` when installed, else a token in Settings or `GITLAB_TOKEN`) and **Gitea / Forgejo** (a token in Settings or `GITEA_TOKEN` / `FORGEJO_TOKEN`), picked from the folder's `git remote`; a self-hosted host goes in the `forges` setting (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` says which host a folder is on and whether you're signed in (`lib/forge.js`). `comedy ci-init` writes `.github/workflows/comedy.yml`, a workflow that runs the Comedy Harness terminal agent when someone writes `/comedy` on an issue or pull request (`--dry-run` prints it, `--force` overwrites, `--out`, `--trigger`, `--model`, `--perm` and `--max-turns` change it); add an AI provider key in the repository's Secrets.

<a id="storage-traces-and-memory-upkeep"></a>

## Storage, traces and memory upkeep

- **Storage and clean-up** (`lib/retention.js`). `GET /api/storage` shows what Comedy Harness keeps that can be cleaned, and `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) removes it. Only files older than `retentionDays` (30 by default, in `settings.json`; `0` is Never: nothing goes by age) go: oversized tool outputs in `.comedy/outputs/`, orphaned checkpoint copies, old snapshot data, old AI screenshots and what old commands printed. Chats and settings are never touched. A clean-up also runs by itself every so often while the server is up. In the app: Settings → General → **Storage & Traces…** (what is kept, how long: 7 days to a year or Never, and **Clean Now**, which says why when there is nothing old enough to remove).
- **Timing traces** (`lib/telemetry.js`). Each turn's steps (model load, first token, generation, tools, hooks, compaction) are kept as spans in `telemetry/<chat>.json` in the data folder, with keys and tokens removed. `GET /api/telemetry?sessionId=…` reads them. Nothing leaves this PC unless you set `otlpEndpoint` (an OTLP/HTTP JSON collector address); it is empty by default. The terminal chat records the same spans, and `/insights` in the app ends with a timing waterfall of the chat's last turns. The endpoint is in Settings → General → **Storage & Traces…**.
- **Memory clean-up (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) merges duplicate memories, lets the newer statement win when two disagree and prunes old ones; with `dryRun` it only reports. `"memoryConsolidation"` in `settings.json` runs it by itself when the app is idle (on by default). In the app's Memory window: **Consolidate While Idle (Auto-Dream)**, and **Consolidate Now**, which shows what would change before it does. It only touches From Chats: [Saved Info and Project Memory](features.md#memory) are never rewritten.
- **Terminals.** The AI's `read_terminal` tool reads the end of a terminal you have open in the Terms pane (read-only, up to 500 lines; `GET /api/terms/recent?id=…&lines=…`). With `"persistentTerminals": true` the shells and their scrollback live in a background host and survive a restart of the server (Settings → General → **Keep terminals running when the app reloads**). In the message box, `@terminal` attaches a terminal's recent output.
- **Auto Router label.** With `router:auto`, the terminal chat prints which model it picked for a turn and why (`auto → <model>`) and keeps that label in its status line. The app shows it on the model button.
- **Updates without Git.** For an install with no source folder, `GET /api/self-update/plan` can offer a GitHub release instead: it names the file and its size, nothing is downloaded until `POST /api/self-update/confirm` (`confirm: true`, `tag`), and the download is checked against the release's `SHA256SUMS` before it is installed. A mismatch deletes it. In the app, the Update button asks first, naming the file and its size.
- **Sandbox clean-up.** `POST /api/sandbox/cleanup` (`all: true`) takes back the folder permissions the Windows sandbox user was given for projects (see the OS sandbox above): Settings → Permissions → **Clean Up Sandbox Folder Permissions**.

---

← [Slash commands](commands.md) · [All pages](README.md) · [What's new and history](changelog.md) →
