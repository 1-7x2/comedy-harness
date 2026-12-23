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

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 钩子、扩展与存储

扩展 Comedy Harness 的方式（钩子、扩展、Sidecar、Webhook 和频道），以及它如何让存储、耗时追踪和记忆保持整洁。

**本页内容：** [钩子](#hooks) · [扩展、Sidecar、Webhook 和频道](#extensions-sidecars-webhooks-and-channels) · [存储、追踪和记忆维护](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## 钩子

你自己的命令（或网址），在 AI 工作的各个节点运行，对应用和 CLI 中的每个 AI 都有效（`lib/hooks.js`）。`~/.comedy/hooks.json` 是你自己的；项目的 `.comedy/hooks.json` 只有在你于 自定义 → 规则 中允许之后才会运行，文件变化时会再次询问。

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

钩子会在它的标准输入上（或者作为 POST 正文）得到 JSON 形式的事件：`event`、`session_id`、`workspace`，以及适用时的 `tool_name`、`tool_input`、`tool_output` 或 `prompt`（同时也会设置 `COMEDY_EVENT`、`COMEDY_TOOL` 和 `COMEDY_FILE`）。**退出码 2** 会拦住它（工具调用，或者消息，消息会留在输入框里），并把它在 stderr 上打印的内容作为原因。stdout 上的 JSON 可以写 `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`；纯文本则是给 AI 的一条备注。`matcher` 是针对工具名称的正则表达式。命令的运行方式与 `run_command` 相同（PowerShell）。失败或超时的钩子不会拦住任何东西。

**事件**（`lib/hooks.js` 中的 `HOOK_EVENTS`）：`SessionStart`、`SessionEnd`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`PostToolUseFailure`、`PostToolBatch`、`PermissionRequest`、`PermissionDenied`、`Notification`、`Stop`、`StopFailure`、`SubagentStart`、`SubagentStop`、`PreCompact`、`PostCompact`、`WorktreeCreate`、`WorktreeRemove`、`FileChanged`、`CwdChanged`、`TaskCreated`、`TaskCompleted`、`Elicitation` 和 `ElicitationResult`。现在，终端 CLI 会触发与应用相同的事件，字段也相同（除了 `WorktreeCreate`、`WorktreeRemove` 和 `FileChanged`，这几个是服务器为应用的 worktree 和被监视的文件触发的）。`comedy run --output-format stream-json --include-hook-events` 会把每个运行过的钩子作为一个事件打印出来。

<a id="extensions-sidecars-webhooks-and-channels"></a>

## 扩展、Sidecar、Webhook 和频道

用你自己的代码给 Comedy Harness 添加功能的四种方式。每一种都会在这台电脑上运行代码，所以在你批准之前什么都不会启动，而且批准只针对那个确切的文件：文件一变就会再次询问。它们在浏览器版和桌面应用中都能用（路由在 `lib/extroutes.js` 中）。在应用中，自定义 → **扩展与 sidecar** 会列出扩展（开或关，项目自己的有 **信任**，以及它们的面板）、sidecar（**批准**、**启动**、**停止**、**重启**、**日志**）、频道中等你回答的问题，以及文件夹的 Git 平台，还有 **重新加载扩展**；设置 → 通用 → **Webhook…** 编辑监听器和它的规则，并显示最近的投递。

- **扩展**（`lib/extensions.js`）：`~/.comedy/extensions/` 中的 ESM 文件（`*.mjs` 或 `<name>/index.mjs`）、项目的 `.comedy/extensions/`（需要你同意，并且文件夹要受信任），或者已启用插件的 `extensions/` 文件夹。扩展导出 `tools`、`commands`、`hooks`、`providers`、`virtualModels`、`panels` 或 `compaction`（或 `defineMod({…})`）。终端聊天中的 `/reload`，或者 `POST /api/reload`，无需重启就能再次加载它们。`GET /api/extensions?workspace=…` 列出它们，`POST /api/extensions/trust`（`workspace`、`key`、`trust`）批准一个，`POST /api/extensions/toggle` 打开或关闭一个。
- **Sidecar**（`lib/sidecars.js`）：一个与应用并排保持运行的程序。`~/.comedy/sidecars/<name>/` 或已启用插件中的 `sidecar.json` 里有 `command`、`args`、`cwd`、`env`、`autoStart` 和 `restart`（崩溃的 sidecar 会在 1 秒后重新启动，间隔翻倍直到 60 秒，默认最多 10 次）。`GET /api/sidecars` 列出它们及其状态，`POST /api/sidecars/approve`、`start`、`stop` 和 `restart` 运行它们，`GET /api/sidecars/logs?name=…` 显示输出的最后 500 行。
- **入站 Webhook**（`lib/webhooks.js`）：一个单独的监听器，默认关闭。在 `settings.json` 中：`"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`；除非你修改 `host`，否则它只留在这台电脑上。一条规则有 `path`、它接受的 `events`（`*` 表示全部）、`secret` 和一个 `action`：`notify`（一条通知）、`automation`（运行你的某个自动化，`automationId`）或 `cli`（带你的 `prompt`、它的 `permission` 和 `model` 的无界面运行）。请求必须带有有效的 HMAC-SHA256 签名（GitHub 的 `X-Hub-Signature-256` 风格），除非规则写了 `allowUnsigned`。`GET /api/webhooks/deliveries` 显示最近 100 次投递。
- **频道**（`lib/channels.js`）：由插件、扩展或 sidecar 注册的聊天适配器（比如一个消息应用）可以接收消息、回复，并通过消息请你批准一次工具调用。`GET /api/channels` 列出它们以及等待回答的内容；`POST /api/channels/<id>/approval`（`id`、`decision`）来回答。
- **其他 Git 平台。** 除了 GitHub 工具之外，AI 还有 `forge_prs`、`forge_issues`、`forge_checks` 和 `forge_repos`，它们同样适用于 **GitLab**（已安装 `glab` 时用它，否则用设置中的令牌或 `GITLAB_TOKEN`）和 **Gitea / Forgejo**（设置中的令牌或 `GITEA_TOKEN` / `FORGEJO_TOKEN`），根据文件夹的 `git remote` 选择；自托管的主机放在 `forges` 设置中（`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`）。`GET /api/forge/status?workspace=…` 会说明文件夹在哪个主机上，以及你是否已登录（`lib/forge.js`）。`comedy ci-init` 会写出 `.github/workflows/comedy.yml`，这个工作流会在有人在议题或拉取请求上写下 `/comedy` 时，运行 Comedy Harness 终端代理（`--dry-run` 只打印，`--force` 覆盖，`--out`、`--trigger`、`--model`、`--perm` 和 `--max-turns` 可以修改它）；请在仓库的 Secrets 中添加 AI 提供商的密钥。

<a id="storage-traces-and-memory-upkeep"></a>

## 存储、追踪和记忆维护

- **存储与清理**（`lib/retention.js`）。`GET /api/storage` 显示 Comedy Harness 保存的、可以清理的内容，`POST /api/storage/clean`（`dryRun`、`categories`、`retentionDays`）把它们删除。只有早于 `retentionDays`（默认 30，在 `settings.json` 中；`0` 是“永不”：不按时间清除任何东西）的文件会被清除：`.comedy/outputs/` 中体积过大的工具输出、孤立的检查点副本、旧的快照数据、旧的 AI 截图和旧命令的输出。聊天和设置从不会被碰。服务器运行期间，清理也会每隔一段时间自动进行。在应用中：设置 → 通用 → **存储与追踪…**（保存了什么、保存多久：7 天到一年或永不，以及 **立即清理**，没有足够旧的东西可清除时，它会说明原因）。
- **耗时追踪**（`lib/telemetry.js`）。每一回合的各个步骤（模型加载、第一个令牌、生成、工具、钩子、压缩）都会作为 span 保存在数据文件夹的 `telemetry/<chat>.json` 中，密钥和令牌已被移除。`GET /api/telemetry?sessionId=…` 读取它们。除非你设置了 `otlpEndpoint`（一个 OTLP/HTTP JSON 收集器的地址），否则不会有任何东西离开这台电脑；默认它是空的。终端聊天会记录同样的 span，应用中的 `/insights` 末尾有一份聊天最近几回合的耗时瀑布图。这个端点在设置 → 通用 → **存储与追踪…** 中。
- **记忆整理（Auto-Dream）**（`lib/memorystore.js`）。`POST /api/memories/consolidate`（`dryRun`、`apply`、`useModel`、`staleDays`）会合并重复的记忆，在两条记忆矛盾时让较新的说法胜出，并清理旧的；用 `dryRun` 时它只做报告。`settings.json` 中的 `"memoryConsolidation"` 会在应用空闲时自动运行它（默认开启）。在应用的记忆窗口中：**空闲时整合（Auto-Dream）**，以及 **立即整合**，它在动手之前会显示将要改变什么。它只处理来自聊天：[已保存的信息和项目记忆](features.md#memory) 从不会被改写。
- **终端。** AI 的 `read_terminal` 工具会读取你在终端面板中打开的终端的末尾（只读，最多 500 行；`GET /api/terms/recent?id=…&lines=…`）。设置 `"persistentTerminals": true` 之后，shell 及其滚动缓冲区会保存在后台宿主中，服务器重启后仍然存在（设置 → 通用 → **应用重新加载时保持终端运行**）。在消息框中，`@terminal` 会附加一个终端最近的输出。
- **Auto Router 标签。** 使用 `router:auto` 时，终端聊天会打印它为某一回合选了哪个模型以及原因（`auto → <model>`），并把这个标签保留在它的状态行里。应用把它显示在模型按钮上。
- **没有 Git 的更新。** 对于没有源码文件夹的安装，`GET /api/self-update/plan` 可以改为提供一个 GitHub 版本：它会写明文件和它的大小，在 `POST /api/self-update/confirm`（`confirm: true`、`tag`）之前不会下载任何东西，下载的内容会在安装之前对照版本的 `SHA256SUMS` 进行检查。不匹配就会把它删除。在应用中，更新按钮会先询问，并写明文件和它的大小。
- **Sandbox 清理。** `POST /api/sandbox/cleanup`（`all: true`）会收回 Windows 沙箱用户为项目获得的文件夹权限（见上文的操作系统沙箱）：设置 → 权限 → **清理沙箱文件夹权限**。

---

← [斜杠命令](commands.md) · [所有页面](README.md) · [新功能与历史](changelog.md) →
