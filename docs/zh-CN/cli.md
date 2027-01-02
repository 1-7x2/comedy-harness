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

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 终端 CLI 与命令

终端 CLI、应用和终端聊天中的所有斜杠命令，以及 `!command`、标签、分支、交接和导出。

**目录：** [终端 CLI](#terminal-cli) · [斜杠命令](#slash-commands) · [`!command`、标签、分支、交接和导出](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## 终端 CLI

`comedy`就是终端里的同一个代理，现在和应用接近得多了：

- 回复在写出来的同时就 **流式显示**（先是“Thinking… 1.2k tokens”）。**Esc 或 Ctrl+C 会停止** 回答和正在运行的命令；没有任何东西在运行时，连按两次 Ctrl+C 退出。
- **像应用里一样的消息框**（`lib/cli/messagebox.js`），位于干净屏幕的底部。**Enter** 发送，**Shift+Enter**（或 Ctrl+J，或 `\` 加 Enter）换行，方向键可以在你的文字和以前的消息之间移动。`/` 和 `@` 会打开各自的菜单，**Tab** 采用灰色的建议。粘贴的长文本会变成一个短标记。**Ctrl+G** 在你的编辑器里打开文字，**Shift+Tab** 切换模式，**Alt+P** 切换权限。
- **AI 工作时也可以输入：** 你的消息会在它当前这一步之后被读取，回答会在消息框上方继续。
- **聊天与应用的一起保存**（`sessions/`），所以它们会显示在应用的侧边栏中，两边都可以继续：`comedy -c` 继续该文件夹中最新的聊天，`comedy --resume [id]` 选择一个，`comedy sessions` 列出它们，`/resume <id>` 切换。
- 与应用 **相同的规则、记忆、自定义说明、权限规则、钩子、Sandbox 和检查点**，以及应用的工具：`manage_task`、`read_tasks`、`notebook_edit`、`create_artifact`、`create_skill`、`todo_write`、`ask_user`、`remember`、`search_chats`、`delegate_task`（助手一次运行一个）、骰子、抛硬币、计算器、Office 文件和 Obsidian 笔记。
- `comedy "why do the tests fail?"` 提问并留在聊天中；`-p "<prompt>"`（或 `run`）回答之后退出；`echo "…" | comedy run -` 从管道读取提示；`--output-format json`（一个结果对象）或 `stream-json`（每行一个事件）供脚本使用；还有 `--max-turns`、`--effort`、`--yes`（类似 Turbo；下载仍然会询问）、`--perm sandbox`、`--no-save`。未知的选项会报错，而不是被忽略。
- 你保存的斜杠提示在 REPL 中也能用（`/review the parser`），还有 `/effort`、`/rewind`、`/sessions`、`/tasks`、`/context`、`/btw <question>`。
- REPL 中的新增内容：`/doctor`、`/env`、`/pr`、`/branch`、`/copy`，以及指南命令 `/code-review`、`/security-review`、`/simplify`、`/verify`、`/init`、`/autofix-pr`、`/deep-research`。在 shell 中：`comedy doctor`、`comedy env [list|discover|test <name>]`、`comedy pr [list|status|<number>]`。GitHub、环境、预览和桌面工具在 `run` 和 REPL 中也能用。
- 来自 shell 的更多命令：`comedy trust [list|status|session|restrict|revoke] [path]`（哪些文件夹可以加载自己的设置）、`comedy ci-init`（一个用于在议题和拉取请求上使用 `/comedy` 的 GitHub 工作流）、`comedy sessions --archived`。
- 你自己的助手代理和 `isolation: "worktree"` 在 CLI 的 `delegate_task` 中也能用。`--title "<name>"` 给新聊天命名。
- Anthropic 和 Responses API 现在可以在 CLI 中使用了（以前，一条回复中的工具结果会作为单独的消息送回去，而 Anthropic 会拒绝这样做）。
- **应用窗口能做的，这里也能做**：`comedy settings` 列出设置窗口里的各项并可更改（`comedy settings style concise`，或在聊天中用 `/settings`）。`comedy export-all` 和 `comedy import-all <file>`（加上 `--vault` 还会包含 Obsidian 库中的笔记） 把所有内容带到另一台 PC，`comedy storage [clean]` 和 `comedy crash-log` 与对应按钮的作用相同。`comedy projects add <folder>`、`comedy projects set <name> command "npm test"`、`comedy prompts add <name> "<prompt>"`、`comedy env add <name> <folder>`、`comedy schedule add "daily at 9:00" "<prompt>"`、`comedy schedule change <name> when "mon at 7:30"`、`comedy schedule remind "17:00" "call mom"`、`comedy skills off <name>` 和 `comedy mcp add <name> <address>` 可更改侧边栏和**自定义**中的内容。`/browser` 读取网页或搜索网络，`/chess` 与你的模型对弈：在终端开始的对局可以在应用中继续，反之亦然。
- **等待时玩 Block Cascade**：在写回复时按 Ctrl+T，或输入 `/block-cascade`。回复就绪或 AI 提问时游戏会停下，回复的内容不会丢失。窗口需要 42 列、23 行。
- `comedy upgrade` 更新 Comedy Harness 本身（只有当 GitHub 上的 `main` 更新、并且全部通过检查时；源码文件夹必须在 `main` 上，并且没有未提交的内容）。`comedy acp` 把它作为 ACP 代理运行，供 IDE 使用；`comedy setup-ide [--dry-run|--uninstall|--doctor]` 连接你的电脑上的 IDE。`/offline` 会列出没有互联网就无法使用的内容；没有互联网时，横幅会显示“offline”。
- **推理轨迹**：`/trace` 显示 AI 在上一轮想了什么、做了什么、看到了什么；`/trace save [file]` 和 `comedy run "…" --trace run.jsonl` 将其写成 JSON Lines。

<a id="slash-commands"></a>

## 斜杠命令

要查看包含所有命令、其他名称以及各自可用位置（应用、终端或 IDE）的完整表格，请见[斜杠命令](commands.md)。

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`，以及 `!command`（见 [`!command`、标签、分支、交接和导出](#command-tags-branches-handoff-and-export)）

应用中还有：

- **环境与设置**：`/env`（环境）、`/doctor`（环境检查）、`/add-dir [path]`（这个聊天可以工作的另一个文件夹；不带路径时，会让你选择一个）。
- **Git 和 GitHub**：`/pr`（GitHub 窗口；`/pr 12` 打开拉取请求 #12，`/pr issues|actions|repos` 打开另一个标签页）、`/autofix-pr [number]`（在开启自动修复 CI 的情况下，监视这个分支的拉取请求，或者 #number）、`/branch`（“文件”标签页的 Git 区域；`/branch <name>` 切换）、`/diff`（“文件”标签页）。
- **聊天**：`/fork`（把这个聊天变成一个新聊天）、`/focus`（开启或关闭专注模式）、`/loop 5m prompt`、`/loop list`、`/loop stop [id|all]`（会话循环）、`/copy`（把最后一条回复复制到剪贴板）、`/status`（模型、模式和权限、文件夹和环境、分支、PR 监视、循环）、`/rename …`（与 `/title` 一样）、`/clear`（新的聊天，与 `/new` 一样）、`/reload-skills`（重新读取技能和自定义内容）。
- **指南**：`/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` 会加载那份指南并开始工作。在消息中点名一份指南（或者 `@skill:code-review`）仍然会自动加载它。

终端 CLI 的聊天（REPL）中还有：`/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy`（把最后一条回复复制到剪贴板）`/clear`，以及每份新指南各有一个命令：`/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`。终端聊天中的更多命令：`!command`、`/tag`、`/archive`、`/unarchive`、`/tree`、`/edit`、`/retry`、`/handoff <goal>`、`/export-html`、`/compact <focus>`、`/steer`、`/inject`、`/mode`（见 [`!command`、标签、分支、交接和导出](#command-tags-branches-handoff-and-export)）。

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`、标签、分支、交接和导出

在应用和终端聊天（REPL）中；这里点出了服务器的路由。这里的任何内容都不会改变聊天的保存方式：它们仍然是 `sessions/` 中的同样的文件。

- **`!command`** 由你自己运行一条 shell 命令，不调用模型：`!git status`。它要经过与 AI 的 `run_command` 相同的防护（权限预设、拒绝列表，下载守卫会先询问），打印输出和退出码，并往聊天里添加一条简短的 `[Shell] $ …` 备注（输出在 4,000 个字符处截断），这样 AI 的下一条回复就知道你看到了什么。在应用中，在消息框里输入 `!git status`：输出会在聊天中显示为一张 **Shell** 卡片（退出码、耗时），而你的权限会询问的命令，会先得到常规的批准（`POST /api/shell-escape`：`sessionId`、`ws`、`command`）。
- **`/tag <name>`** 给聊天加标签（`/tag -<name>` 去掉一个）。**`/archive`** 把它从聊天列表中隐藏起来而不删除，**`/unarchive`** 把它找回来，`comedy sessions --archived` 列出被隐藏的。`POST /api/sessions/tag`、`POST /api/sessions/archive` 和 `POST /api/sessions/bulk`（`ids`、`action`：`archive`、`unarchive`、`delete`、`export` 或 `tag`）在应用中做同样的事；`GET /api/sessions?archived=1|0` 筛选列表。在应用中：右键单击一个聊天 → **归档** 或 **标签…**（标签在列表中显示为 `#tag`），聊天列表下方的 **显示已归档**，以及 **选择多个聊天…**（按标题或 `#tag` 筛选），可以一次归档、加标签、导出或删除多个聊天。`comedy sessions --all`（或 `/sessions all`）列出所有聊天，而不只是最新的 25 个。
- **分支。** `/edit <prompt>` 替换你最后一条消息，`/retry` 把最后一条回复再问一遍；较早的版本会保留为一个分支，而不是被丢弃。`/tree` 列出分支，`/tree <n>` 切换到某一个，`/tree summarize <n>` 让模型总结一个分支，并把摘要带入你所在的那一个（`public/sessiontree.js`）。在应用中，`/tree` 打开这些分支，带有 **切换到分支** 和 **总结到此分支**，编辑和重试会把较早的版本保留为分支（消息上的 ‹ ›）。在终端里创建了分支的聊天，会在它当前的分支上打开，并保留其他分支。
- **`/handoff <next goal>`** 从这个聊天开始一个新聊天：会显示一份重点突出的草稿（被要求做什么、关键决定、触及的文件、运行过的命令、失败的步骤、停在哪里，以及有模型时附上一段简短的模型摘要），你说是之后，它就成为与旧聊天关联的新聊天的第一条消息（`handoffFrom`）。在应用中，这份草稿会在一个窗口中打开供你编辑，带有模型摘要（默认开启；取消勾选可以跳过模型调用），**开始新聊天** 会把它发出去。
- **`/compact <focus>`** 折叠聊天并说明要保留什么：`/compact keep the API decisions`。应用和 CLI 都适用。
- **导出。** `GET /api/export?format=json|html|md`（用 `&ids=<chat>,<chat>` 导出部分聊天，用 `&sanitize=1` 先遮盖机密和个人路径）给出可导入的 JSON、一个离线的 HTML 页面，或者 Markdown。在终端中，`/export-html [file] [--sanitize]` 把当前聊天保存为那个 HTML 页面（`lib/exporthtml.js`）。在应用中，**⇅ 导入 / 导出 → 导出** 有一个 **格式**（JSON、HTML 或 Markdown）和 **遮盖机密和个人路径**（默认勾选），`/export html redact`（或 `md`、`json`）会对当前打开的聊天执行它。**导入** 会把这些文件都读回来：**⇅ 导入 / 导出 → 导入**、终端中的 `/import <file>`，或 `comedy sessions import <file>`（`lib/chatimport.js`）。推理轨迹（`.jsonl`）和国际象棋对局（`.pgn`）也可以。只有 JSON 包含聊天的全部内容；从其他文件中恢复的是它们所显示的内容。

---

← [权限与安全](permissions.md) · [所有页面](README.md) · [斜杠命令](commands.md) →
