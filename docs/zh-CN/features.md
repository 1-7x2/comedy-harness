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

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 功能

Comedy Harness 能做的一切一览，以及聊天、草稿、文档和 Obsidian 笔记是如何运作的。详细内容见其他页面。

**目录：** [它能做什么](#what-it-does) · [每个聊天都是独立的](#every-conversation-is-its-own) · [创建对话分支与专注模式](#fork-a-chat-and-focus-mode) · [个性化](#personalization) · [记忆](#memory) · [阅读文档和笔记本](#reading-documents-and-notebooks) · [Obsidian 笔记](#obsidian-notes) · [快捷键](#shortcuts)

<a id="what-it-does"></a>

## 它能做什么

| 领域 | 功能 |
|---|---|
| 项目与工作区 | **项目** 树，聊天就在里面，可快速添加/筛选；文件夹菜单底部的 **无项目**（真的什么都没有：没有文件夹，没有路径，图标是一个划掉的文件夹；聊天位于“聊天”下，代理没有项目文件，也不能运行命令，只会读写你用完整路径指名的文件，而且会先询问）；按项目设置的规则和权限；在打开过的聊天之间后退/前进；**检出模式**（**本地检出**、**Git Worktree**、**Git Branch**）；一键 **打开 IDE**（Antigravity、VS Code、文件资源管理器）；**创建聊天分支**（`/fork`、你的消息上的 **创建分支** 按钮、右键单击消息 → **从这里创建聊天分支**，或者标题菜单：复制到该位置为止的内容，原对话保持不变）；**专注模式**（`/focus`、顶栏按钮或 `Alt+Shift+F`）；**环境**（**本地**、**Git Worktree**、**SSH**、**WSL**；会自动为你找到 `~/.ssh/config` 中的主机和已安装的 WSL 发行版；每个环境都有自己的变量和初始化脚本；可从侧边栏的 **环境** 按钮、输入框的“环境”标签、文件夹菜单、检出菜单和标题菜单，或 `/env` 打开；见 [环境](git.md#environments-local-git-worktree-ssh-and-wsl)）；以及聊天的 **额外文件夹**（**+ → 添加文件夹**、`/add-dir`，或 AI 的 `manage_environment` `add_dir`） |
| Git 和 GitHub | 文件面板中的 Git 区域：**分支切换器**（切换、创建、删除分支，以及把默认分支合并进来）、**储藏**、**合并冲突栏**（让 AI 解决、中止合并）、**差异行上的审查备注**（作为一次审查发给 AI）。**GitHub 窗口，4 个标签页**：拉取请求（检查、审查、审查讨论串、合并、自动合并、草稿/就绪）、议题、操作（作业日志、重新运行失败的作业）、仓库（搜索、克隆）。GitHub 工具和 `git push`/`pull` **默认都使用 GitHub CLI（`gh`）**（`gh` 尚未设置时有内置的分步设置教程；也可以在 **设置 → 模型和密钥** 中选择回退到设置里的令牌、`GITHUB_TOKEN` 或 Git 自己的凭据）。顶栏中实时显示的 **PR 标签**（当前分支的拉取请求，带状态点和监视/自动修复标记；点击它即可在 GitHub 窗口中查看该 PR）。**PR 监视**，带 **自动修复 CI**（包含失败日志的修复提示会自动进入聊天）和 **自动归档** 开关（见 [Git 和 GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)） |
| 聊天旁的权限 | **聊天输入栏上就有盾牌 🛡️ 弹出面板**（无需深入设置）：切换预设（**Turbo**、**工作区**、**自动读取**、**询问**、**Sandbox**），开关 **下载守卫（下载前始终询问）**，外部文件策略，互联网/浏览器域名允许列表，以及按项目的覆盖设置 |
| 开关和复选框 | 每一个在更改前都会询问，误点不会改变任何东西：应用、安装程序和卸载程序中都是如此。只用来从列表中挑选内容的勾选不会询问 |
| 自定义与 REA | 统一的 **自定义** 窗口，包括 **Markdown 技能**（`SKILL.md`，来自 `skills/`、`.agents/skills`、`.comedy/skills` 和 `~/.agents/skills`）、**斜杠提示技能**、**工作区与自定义规则**、**MCP 服务器**（会被启动并连接：可在这里添加，可由 AI 在你同意后添加，也可在你允许后从项目的 `.mcp.json` 添加；见下文），内置 **REA**（Reverse Engineer Anything）：它的全部工具，每个 AI 都能用；以及内置 **CodeGraph**：AI 一步就能搜索的项目代码地图，在你要求时建立索引（见下文） |
| 辅助面板（6 个标签页） | **任务**（代理的计划，带进度环和步骤时间线：正在进行的步骤会一直转动，直到完成，跳过的步骤显示叉号；还有 **工具**，即 AI 在此聊天中能用的一切，以及 AI 可以使用的所有指南和它正在使用的指南；AI 会自己加载它们）、**产物**（Markdown / HTML 沙箱预览 / Mermaid）、**代理**（每个助手正在做什么，实时显示）、**终端**（此聊天中正在运行和以前运行过的内容，每一项都有输出、所用时间和停止按钮，旁边是你自己的终端；见 [后台任务](tools.md#background-tasks-what-runs-and-ran-in-a-chat)）、**文件**（`+add/-del` 已跟踪的更改 + 实时 `git status`），以及 **浏览器**（一个带标签页的真实浏览器，由你和 AI 共享，在桌面应用中直接显示在面板里：地址栏、后退/前进/重新加载、按网站设置的 AI 权限、阅读视图，以及地址栏下方的开发服务器和视口条；见 [浏览器标签页](tools.md#the-browser-tab-shared-with-the-ai)） |
| 代理工具与浏览器 | `list_dir`、`read_file`、`search_files`、`find_files`、`write_file`、`edit_file`、`multi_edit`、`apply_patch`、`move_file`、`copy_file`、`delete_file`、`rename_symbol`、`batch_tools`、`run_command`（启动后会持续运行的服务器或应用，一旦就绪就会转到后台，并给出它的地址，方便代理打开并检查）、`manage_task`、`read_tasks`、`package_app`（为它构建的应用生成 `update.bat` 和安装程序，见下文）、`create_artifact`、`edit_document`、`create_pdf`、`edit_image`、`edit_media`、`read_database`、`http_request`、`ask_secret`、`find_tool` 和 `find_guide`（需要时加载更多工具和指南；`use_skill` 是旧名称）、`create_skill`、REA 的 `rea_*` 工具、CodeGraph 的 `mcp_codegraph_explore`、其他 MCP 服务器的 `mcp_<server>_*` 工具和 `manage_mcp`（添加并连接 MCP 服务器）、`schedule_task`、`manage_automations`、`web_search`、`web_fetch`、**`web_interact`**（标签页、带元素引用的页面快照、按引用点击/输入/选择/勾选/按键、等待、截图、页面文本、控制台和网络日志、对话框：都在你能看到的浏览器标签页中进行，截图会发给能看图的模型）、GitHub 的 `github_prs`、`github_issues`、`github_checks`、`github_watch_pr`、`github_repos`、`manage_environment`、项目的开发服务器工具 `preview_server`，会话循环 `cron_create` / `cron_list` / `cron_delete`，以及 `read_clipboard`、`write_clipboard`、`list_windows`、`open_application`、`present_files`、`push_notification`、`mcp_resources`、`list_agents`、`enter_plan_mode` / `exit_plan_mode`（见 [开发服务器预览](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)） |
| 可以直接使用的回复 | 任何模型都能在消息里放入真正的界面：带图片和徽章的排名、标签页、分栏、卡片、轮播、可排序的表格、图表、实时出结果的滑块、测验，以及会回传答案的选项和表单。想看什么就说（“给我看一只戴帽子的青蛙”），它会在网上找到相符的真实图片，每张都附上来源页面（见[带界面的回复和网络图片](tools.md#replies-with-interface-and-web-pictures)） |
| 电脑操作与媒体 | 每个 AI 都能使用 **电脑操作**：`computer` 能看到你的屏幕，可以点击、输入和切换窗口，屏幕上会有一条带 **暂停**、**接管** 和 **停止**（Esc）的栏；它用像素级精确的 `zoom` 和 `measure` 检查界面，遇到密码和验证码（CAPTCHA）时会请你来处理。**媒体工作室**：`create_image`（SVG 或 HTML 转 PNG，生成真正的 `.svg` 或 Windows `.ico`）、`create_sound`（48 种音效，约 190 种按物理原理建模的乐器，32 种材质上的脚步声和撞击声，真实的房间和扬声器，歌曲，说出的台词，或者为应用生成的声音模块）和 `create_video`（canvas 或 HTML 转 MP4、WebM 或 GIF，可配音轨；由 2D 和 3D 镜头组成的影片，有 75 种转场、24 种特效，以及会抖动、环绕和跟随的摄像机），还有 `create_3d`（Three.js 场景，可输出为图片、视频或 `.glb`/`.stl`/`.obj` 模型），都可以在聊天中展示、播放和旋转查看。见 [电脑操作](tools.md#computer-use-the-ai-works-on-your-windows-desktop) 和 [媒体工作室](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code)。 |
| 模式 | **代理模式**、**目标模式**（`/goal` 自主验证循环）、**强化模式**（`/boost` 深度的架构严谨性）、**计划模式**（只读 + `submit_plan`）和 **聊天模式**（只聊天 + 网页工具） |
| 提及 | **`@` 提及**：`@file`、`@folder/`、`@image`、`@artifact:<name>`、`@note:<name>`、`@skill:<name>`、`@rule:<name>`、`@terminal` 和 `@chat:<name>`。每一组都显示总数，**显示更多**会列出其余的 |
| 格式 | 回答可以使用**粗体**、*斜体*、~~删除线~~、下划线、高亮、<small>小字</small>或彩色文字，还有 H<sub>2</sub>O 和 x<sup>2</sup>、表格、任务列表、提示框、公式、图表、脚注、剧透和定义列表。应用和导出的对话中效果相同，终端也尽量做到一样 |
| 游戏与计算器 | 与聊天的模型下**国际象棋** (`/chess`)，对局复盘会给每一步评级，从绝妙到严重失误，说明原因，并把局势评估画成可以点击的曲线图。等待时玩下落方块游戏 **Block Cascade**（停止按钮旁的**玩 Block Cascade**，或 `/block-cascade`）。每个模型都会用的精确**计算器** (`/calc`)：它能算出来的题目不会再去网上搜索。 |
| 终端 CLI | 内置于应用（`>_` 按钮或 `/cli`），或在终端中输入 `comedy`：交互式 REPL + 非交互式的 `run`、`projects`、`skills`、`fetch`、`rea <file or app folder>`（用 REA 先看一眼）、`mcp`（MCP 服务器；`mcp connect <name>`）、`codegraph [index|rebuild]`（文件夹的代码索引）、`doctor`（检查设置）、`env [list|discover|test <name>]`（环境）、`pr [list|status|<number>]`（拉取请求）和 `serve`，共用同一套下载守卫确认规则 |
| 网络语气 | 能理解 `/s`（讽刺）、`/j`（开玩笑）、`/hj`、`/srs`、`/lh`、`/gen`、`/nm` 这类语气标签，以及常见俚语（ngl, fr, lowkey, no cap, 💀）。标签会在你的消息中显示为提示；像 `del /s /q` 这样的命令行开关则不受影响。`/j` 和 `/hj` 还会开启笑话和双关助手（见 [隐藏插件](plugins.md#hidden-plugins-wordplay-and-jokes)） |
| 来自 Ollama 和云端 | 本地模型、上下文长度滑块（`num_ctx`）、思考强度、图片附件、对每个模型都会进行测量的声音附件、PDF / Word / PowerPoint / Excel / 文本提取、拖放和粘贴、本地模型管理，外加 36 个云端提供商 |
| 团队协作与自动化 | 在代理、目标和强化模式中，团队协作始终开启：助手（`delegate_task`；一起分派出去的助手会同时工作）、**你自己的助手代理**（带有自己的工具、模型和说明的 Markdown 文件）、助手可以在某个分支上的 **自己的 Git 副本** 中工作，审查助手会在代理完成之前阅读并运行已更改的文件。无需开启任何东西。**自动化**（`Automations` + `schedule_task`）：每隔几分钟、每天、在某个日期和时间运行一次，或者按 cron 计划运行，由 Comedy Harness 的服务器执行，所以页面关闭后也会继续（见下文）。**会话循环**（`/loop` 或 `cron_create`）：在应用打开期间，每隔几分钟在当前聊天中再次发送同一个提示。还有从一个聊天延续到下一个聊天的 [记忆](#memory) 和可信度徽章 |
| Obsidian 笔记 | 只需连接一次你的仓库（**设置 → Obsidian**，或按项目设置）。之后用日常语言或 `/note` 提出请求：创建、追加、修正、重命名、移动、删除、阅读、搜索和链接笔记，以及列出文件夹，使用真正的 Obsidian Markdown。小型本地模型也能用（见下文） |
| 无需登录 | **⇅ 导入 / 导出**：把单个/所有聊天导出为 `.json`（从不导出 API 密钥），导入时合并，单个聊天可导出为 Markdown。导出为 HTML 或 Markdown 的内容、推理轨迹和国际象棋对局也可以导入。顶部栏的 **全部导出** 和 **全部导入** 可以一次搬走全部：设置、记忆、聊天、文件，如果需要，还有 Obsidian 笔记和锁定的 API 密钥 |

<a id="every-conversation-is-its-own"></a>

## 每个聊天都是独立的

- **模型**：选择模型只会改变你当前所在的聊天。其他聊天保留各自的模型，新聊天则以默认模型开始。要更改默认模型，打开模型菜单，在 *新聊天* 下按 **用这个**。
- **你输入的内容**：每个聊天都保留自己未发送的文字和附件。切换聊天后，输入框会显示那个聊天的草稿，或者什么也不显示。草稿在重新加载后依然保留；附件则保留到应用关闭为止。编辑旧消息时，你的草稿会先暂存起来，编辑完再放回去。
- **新聊天** 从头开始：默认模型、代理模式和项目的权限。只有项目文件夹会沿用你之前所在的聊天。
- **+ 按钮** 会打开一个菜单：**添加文件或照片**（文件选择器，和以前一样）和 **添加文件夹**。文件夹会以内容清单的形式随消息一起发送，深入三层，生成的文件夹和大文件只做标记而不列出。AI 可以读取你添加的文件夹中的文件，无需每次询问（在那里写入仍会询问）。也可以把文件夹拖入或粘贴到对话中。扫描版 PDF 会逐页读取（最多 30 页，能看图的模型还会得到前 8 页的图片；Linux 上需要 `poppler-utils`），超过 120,000 个字符的文本会被截断，并在标签上说明。

<a id="fork-a-chat-and-focus-mode"></a>

## 创建对话分支与专注模式

- **创建聊天分支**：`/fork`（整个聊天）、你的消息上的 **创建分支** 按钮、右键单击消息 → **从这里创建聊天分支**，或标题菜单中的 **创建聊天分支**（右键单击聊天标题或文件夹标签）。随后会打开一个以原聊天命名、带有“(fork)”字样的新聊天，其中包含到该位置为止的消息（从某条消息创建时：到这条消息所在轮次的结尾为止）以及聊天的设置：文件夹、环境、检出模式、模型、模式、思考、权限和额外文件夹。原聊天保持不变。
- **专注模式**：`/focus`、顶栏中的按钮，或 `Alt+Shift+F`。只保留聊天和消息框：侧边栏、侧面板、后退、前进、搜索和面板按钮、上下文用量表以及 PR 标签都会让开；聊天标题和专注按钮保留。应用重启后仍会记住这个状态。

<a id="personalization"></a>

## 个性化

侧边栏的**个性化**决定 AI 如何给你写回复，以及你对它来说是谁。

- **基本风格和语气**：七种内置的，或用**添加你自己的语气…**添加自己的：一个名称，例如“直率”，想多说一点的话再写上听起来怎么样。
- **热情度**、**活力**、**表情符号**、**标题和列表**以及**可视化回答**各自调高或调低一件事。
- **自定义指令**、**昵称**、**人称代词**、**职业**和**更多关于你的信息**。模型写到你时会使用你的昵称和 they/them，直到你想换别的：在任何聊天中说“叫我拉菲”或“my pronouns are she/her”就够了。

它是每个模型系统提示词（`public/personalization.js`）的一部分，并在你最新的消息旁附上简短提醒，所以聊天再长也不会淡忘，压缩也不会丢掉任何内容。在终端中，`comedy personalization` 和 `/about-me` 也能做同样的事。

打开 **在聊天中使用** 正下方的开关 **额外回复模式** 后，所有内容都由真正的模型回答，包括平时由 Comedy Harness 自己回答的：掷骰子、抛硬币、计算、图片的颜色和文字、`/joke`。掷骰子和计算仍由 Comedy Harness 完成；模型围绕结果写出回答，如果回答里没有准确的结果，就会重写。这样会稍慢一些，并会消耗 token。在终端中：`comedy personalization extra on`。

<a id="memory"></a>

## 记忆

从一个聊天保留到下一个聊天的内容放在三个分开的地方，这样你和 AI 总能分清哪些是你自己说的话，哪些是它自己记下的。侧边栏的 **记忆** 为每一种提供一个标签页，各有自己的 **在聊天中使用** 开关：关闭后，内容仍留在你的电脑上，但没有聊天会得到它，也不会再添加任何内容。

| 记忆 | 里面有什么 | 由谁写 |
| --- | --- | --- |
| **记忆摘要** | 用一页说明你是谁：关于你、工作和项目、你的兴趣、你喜欢的回答方式、眼下正在发生的事 | 每条说到你长期情况的消息都会更改它，一次一行（`public/memorysummary.js`）。你写在那里的内容，或让 AI 记住的内容，会一字不差地保留。 |
| **来自聊天** | 小事：喜好、人物、习惯、日期 | 从你在聊天中说的话里学到，并自动整理。反复出现的内容会移到“记忆摘要”。每个聊天都会用到，删除它所来自的聊天后也会保留。对某条记忆关闭**始终包含**后，它只在合适时使用，并随所属聊天一起消失。 |
| **项目记忆** | 关于一个文件夹或 Git 仓库的笔记：决定、工作方式、东西在哪里、经验教训 | 在那里工作的 AI（`project_memory`），以及你。同一仓库的所有工作树共用它们。它们是数据文件夹中的 Markdown 文件，不在你的仓库里。 |

在聊天中说的话留在该聊天自己的上下文里，即使三种都关闭，它也照常工作。

- **直接问就行。** “你记得关于我的什么？”、“你用了其他聊天里的内容吗？”或“忘掉我用 yarn 这件事”，在任何聊天中都可以。
- **告诉它。** 在摘要下方可以写“我搬到大阪了”或“忘掉我的猫”。每次更改都会与你的原话核对，也可以用**撤销**收回。
- **问问近况**：新聊天以问候开头时，AI 可能会问起之前正在发生的事，每件事只问一次。
- **历史** 列出过去 30 天内添加、更改和删除了什么，以及是谁做的。**恢复** 可以撤销一次更改或删除。
- **从聊天中学习**（`lib/learnmemory.js`）只在没有任何内容运行时，用你聊天的模型读取你自己说的话。看起来像密码、密钥或令牌的内容绝不会保留。
- **玩笑不会进入记忆**（`public/joking.js`）。标明是玩笑或讽刺的内容（“jk”、`/s`、`/j`、“开玩笑的”等，支持十种语言）绝不会成为记忆。其余内容会再问一次聊天所用的模型：你是不是认真的。在一条消息之后紧接着写“jk”，那条消息添加的内容就会撤回。
- **导出和导入。** 记忆窗口中的菜单把记忆摘要和来自聊天存为一个文件，把项目的笔记存为另一个文件，也能把两者读回来。
- **在终端中**，`comedy memory` 和 `/memory` 也能做同样的事（`comedy memory help` 会列出全部）。

<a id="reading-documents-and-notebooks"></a>

## 阅读文档和笔记本

`read_file` 会把 PDF、Word、PowerPoint 和 Excel 文件读成文本，把 Jupyter 笔记本读成带输出的编号单元格；`notebook_edit` 可以替换、插入或删除一个单元格。`edit_document` 可直接修改 Word、Excel 或 PowerPoint 文件（参见 [文件、文档和数据](tools.md#files-documents-and-data)）。

<a id="obsidian-notes"></a>

## Obsidian 笔记

在 **设置 → Obsidian** 中选一次你的仓库文件夹（也就是你在 Obsidian 中打开的那个文件夹；Obsidian 已知的仓库会列出来，一键即可选择）。项目可以在它的项目设置中使用自己的仓库。如果还没有设置仓库，第一次请求笔记时会询问你，消息中写明的文件夹路径会被直接使用。

然后用你自己的话提出请求，例如 *写一篇关于酸面团酵头的笔记*、*把“买 6 英尺的支架”加到我的“花园计划”笔记里*、*把“番茄养护”和“花园计划”链接起来*、*在我的笔记里搜索罗勒*、*总结我的“花园计划”笔记*、*把这个回答保存为 Obsidian 笔记*。也可以使用 `/note topic`、`/note add "text" to Note`、`/note link A and B`、`/note search word`。今天的日记也可以用。

- **真正的 Obsidian Markdown**：YAML 前置元数据（`tags`、`created`）、一个 `# Title`、若干 `##` 小节、标注框（callout），以及 `## Related` 下的 `[[wikilinks]]`（链接时双向添加）。只会链接到已存在的笔记。
- **安全**：每个路径都会经过检查，确保留在仓库之内（不允许 `..`，不允许 `.obsidian`，不允许指向外部的链接），名称中 Windows 或 Obsidian 链接无法接受的字符会被清除，而且已有的笔记（仓库中任何位置的同名笔记）永远不会被替换：会询问你是追加内容、两者都保留（`Name 2`），还是替换它。
- **每个模型都能用**：小型本地模型不必调用工具。Comedy Harness 会识别出请求，模型只负责写文字（一个 JSON 回复），由应用来生成并保存笔记。链接、搜索和列出文件夹完全不需要模型。带工具的云端模型会获得 `note_*` 工具和一份简短指南，但仅限于与笔记有关的消息。
- **卡片**：每个结果都会显示一张卡片，上面有 **在 Obsidian 中打开**（`obsidian://` 链接）和 **在文件夹中显示**。
- **修改笔记**（`note_edit`）：*在我的“花园”笔记里把星期一改成星期二*、*把我的笔记“番茄养护”重命名为“番茄”*、*删除笔记“旧想法”*。其他笔记里的链接会跟着新名称走，删除的笔记会进入仓库自己的回收站，`undo_changes` 可以恢复。每个模型都能做到，小型本地模型也可以。
- 代码：`lib/obsidian.js`（服务器）、`public/notes.js`（意图规则、指南、卡片）、`public/notesflow.js` 中的 `autoNotes`、`skills/obsidian-notes/SKILL.md`。
- **私密文件夹**：名为 **DO NOT READ**（或 *Don't read*、*Never open*、*Do not touch*……）的仓库文件夹，任何 AI 都不会列出、搜索、读取或写入。

<a id="project-notes-automatic"></a>

### 项目笔记（自动）

连接仓库之后，每个在项目上工作的 AI 都会了解这个项目，有点像贾维斯了解钢铁侠的战衣。无需开启任何东西：

- **开始之前**，Comedy Harness 会在仓库中寻找这个项目的文件夹。它依据工作文件夹（或者项目笔记中写明的项目所在文件夹），以及你给出的名字（*“我那个叫 Calcy 的应用”*）。如果没有文件夹，或者工作文件夹就是你的主文件夹，它还会查找消息中点名的项目（*“修一下 comedy harness 的侧边栏”*）或描述的项目（*“那个 FastAPI 工具应用”*）。模型会收到一份简短的介绍：项目是什么、项目的 **Working With Me** 笔记中的规则，以及最近的工作。
- **每次工作结束后**，只要这次工作在项目上用到了工具，Comedy Harness 就会在当天的 **Log YYYY-MM-DD** 笔记中写一条记录：你要求了什么、做了什么、更改或添加了哪些文件、运行了哪些命令、检查了哪些页面，全部取自工具日志。你在工作时说出的规则（*“界面始终保持深色”*、*“jangan pakai emoji”*、*“永远不要动测试”*）会连同日期写入 **Working With Me**，每条只写一次，并附上参与这个项目的模型。
- **还没有文件夹？** 它会在第一次工作结束时创建，位置挨着仓库中已有的其他项目文件夹（如果没有，就放在最上层）。文件夹会以你给出的名字、项目在 Comedy Harness 中的名称或其文件夹命名，或者用最直白地描述所做之事的名字（计算器应用叫 *Calculator Project*，计时器应用叫 *Timer Project*）。里面会有 **`<Name> - Project Context`**（项目是什么，取自 README 和你的第一个请求；它在哪里；指向日志的链接）和 **Working With Me**。
- **想整理也可以。** 项目文件夹可以有一个子文件夹 `important`（要先读的内容：这两份笔记、完成清单、你的规则）和一个子文件夹 `Logs`（历史记录）。Comedy Harness 会在两处找到它的笔记，告诉 AI 重要的笔记在哪里，并把当天的日志写到 `Logs`。
- 已有的笔记（无论是你写的还是其他 AI 写的）只会被追加内容，从不会被重写。在应用中对每个模型和模式都有效，在终端 CLI 中也一样。
- 代码：`lib/projectnotes.js`（仓库这一侧）、`public/projectnotes.js`（规则、名称、日志条目）、`public/projectinfo.js` 中的 `loadProjectBrief` / `autoProjectLog`。

<a id="shortcuts"></a>

## 快捷键

Ctrl+N 新聊天 · Ctrl+K 搜索 · Enter 发送 · Shift+Enter 换行 · Esc 停止/取消 · AI 工作时按 Enter 会给它发消息，它完成当前步骤后读取· 在空输入框中按 ↑ 取回最后一条排队的消息，或你上次发送的内容 · Alt+Shift+F 专注模式 · Alt+Shift+Z 回退 · 右键单击聊天标题或文件夹标签：在 VS Code / Antigravity / 资源管理器中打开，复制路径 · 在 Mac 上：用 ⌘ 代替 Ctrl，⌘[ 和 ⌘] 为后退和前进

**不用鼠标：** 按一次 Tab 进入聊天列表；↑ 和 ↓ 上下移动，Enter 打开，F2 重命名，← 和 → 收起和展开项目。菜单用 Enter 打开：用 ↑ ↓ 或首字母移动，Esc 关闭。Tab 会留在弹出窗口内，关闭后会回到原来的位置。“/”和“@”菜单、棋盘（方向键和 Enter）以及差异中的行（Enter 添加评论）也是这样操作，屏幕阅读器会读出来。在声音和视频播放器中，← 和 → 跳转 5 秒。

---

← [安装与启动](install.md) · [所有页面](README.md) · [代理与模式](agents.md) →
