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

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 代理与模式

AI 在 Comedy Harness 中如何工作：它的模式、助手代理、自动化、它加载的工具和指南，以及它遵守的规则。

用消息框旁边的模式开关，或者用斜杠命令，选择 AI 的工作方式：

| 模式 | 作用 |
|---|---|
| **代理** | 默认模式。读取、写入和编辑文件，运行命令，使用浏览器，并把部分工作交给助手代理。 |
| **计划** | 只读。它先四处查看，最后给出一份计划（`submit_plan`），经你批准后才会改动任何东西。 |
| **目标** | `/goal`：一个自主循环，持续工作并检查，直到目标达成。 |
| **强化** | `/boost`：为大型或棘手的改动提供深度的架构严谨性。 |
| **聊天** | 只聊天，外加网页工具。 |

在代理、目标和强化模式中，团队协作始终开启，无需打开任何开关：AI 会把工作的一部分交给助手（`delegate_task`；一起分派出去的助手会同时工作），你可以编写 **自己的助手代理**（带有自己的工具、模型和说明的 Markdown 文件），助手可以在分支上的 **自己的 Git 副本** 中工作，审查助手会在代理完成之前阅读并运行已更改的文件。你自己的自定义模式和支出上限见下文。

**目录：** [自定义模式与支出上限](#custom-modes-and-spend-caps) · [你自己的助手代理，以及它们自己的 Git 副本](#helper-agents-of-your-own-and-their-own-git-copy) · [自动化](#automations) · [按需加载的工具和指南](#tools-and-guides-on-demand) · [精准编辑](#surgical-edits) · [诚实工作：不在测试上作弊，不整体重写](#honest-work-no-cheating-on-tests-no-rewrites) · [规则文件](#rules-files) · [上下文、令牌与工具执行](#context-tokens-and-tool-execution) · [报告、顺手修复的错误、查资料，以及对小型模型的帮助](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [好的界面与大型项目](#good-ui-and-big-projects) · [AI 把新文件放在哪里：Comedy Harness 文件夹及其草稿区](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [推理循环及其轨迹](#the-reasoning-loop-and-its-trace) · [用计时器等待](#waiting-with-a-timer) · [撤销 AI 对文件的更改](#undo-the-ais-file-changes) · [应用开箱即用：update.bat 和安装程序](#apps-ship-ready-to-use-updatebat-and-an-installer) · [实时事件与对话索引](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## 自定义模式与支出上限

- **你自己的模式。** 在 `.comedy/modes/`（项目的）或 `~/.comedy/modes/`（你自己的；同名时项目的优先）中放一个 Markdown 文件，就会在代理、计划、目标、强化和聊天旁边增加一个模式。五个内置名称不能重复使用（`lib/modes.js`）：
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
  `tools` 是允许列表（`write_*` 这样的通配符可用；省略则表示所有工具）。`editPaths` 限制写文件的工具可以写到哪里，仅限工作文件夹内；设置之后，只有 `tools` 中列出了 `run_command`，命令才会运行。`preset` 是它起步时使用的权限，`model` 是可选的模型。正文是该模式的额外说明。服务器会在每次调用时强制执行工具列表和路径限制，`run_code` 内部也一样。终端聊天中的 `/mode` 会列出这些模式，`/mode <name>` 用来切换。在应用中，它们出现在模式菜单里，带有 **自定义** 徽章，`/mode <name>` 在那里同样可用；AI 会被告知该模式的规则，并且只拿到它的工具。`GET /api/modes?ws=<folder>` 会列出它们。
- **支出上限。** `settings.json` 中的 `spendCapChat`（每个聊天的美元上限）、`spendCapDaily`（今天所有聊天的上限）和 `spendWarnAt`（上限的比例，默认为 `0.8`）（`public/spendcap.js`）。每次调用模型之前，应用和终端聊天都会检查：达到上限的 `spendWarnAt` 时警告一次，达到上限时运行停止，并给出一条消息，说明是哪个上限、花了多少。费用以提供商报告的为准（OpenRouter 会报告），或者以你的 `modelPricing` 为准（`{"provider:model": {"input": 0.5, "output": 1.5}}`，单位为每 100 万令牌的美元数）；本地模型免费，除非你给它们定价。`GET /api/spend/today` 返回今天的总额。在应用中，它们位于 设置 → 模型和密钥 → **价格与支出…**，被上限停下的聊天会在最后一条回复下面说明这一点。

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## 你自己的助手代理，以及它们自己的 Git 副本

助手代理是放在 `.comedy/agents/` 或 `.agents/agents/`（项目的）或 `~/.comedy/agents/`（你自己的，对所有项目生效；同名时项目的优先）中的一个 Markdown 文件（`lib/agents.js`）：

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

- 代理能看到每个助手的名称和说明，并用 `delegate_task`（`agent: "test-writer"`）把工作交给它。省略 `tools` 表示所有工具；其他框架的工具名（`Read`、`Grep`、`Bash`、`Edit`……）也能识别。省略 `model` 时为 `inherit`（使用聊天的模型）；`steps` 是它能用的工具轮数（20，最多 60）。自定义窗口会列出它们。
- **`isolation: worktree`**（或者对任何助手使用 `delegate_task` 的 `isolation: "worktree"`）：助手在项目自己的 Git 副本中工作（`git worktree`，位于 `%TEMP%\comedy-worktrees\`），副本取自最近一次提交，在分支 `comedy/helper-<name>-<id>` 上。助手完成后，它的更改会提交到那个分支，副本被删除；结果会写明分支名和改了什么，所以多个助手可以修改同样的文件而不会互相妨碍。你的文件夹不会被触碰，因此审查助手和“完成”之前的检查不会碰这些更改。“文件”标签页会列出助手分支，带有 **查看差异**、**合并** 和 **删除**。如果文件夹不是 Git 仓库（或者还没有提交），会直接说明。
- 现在，Git Worktree 检出模式会在文件夹有未提交的更改时给出提示（这些更改不在新的副本里）。
- **`.worktreeinclude`**：仓库根目录下的一个文件（`.gitignore` 的模式，每行一个），列出新的 worktree 也需要的、被忽略的本地文件，比如 `.env.local` 或开发配置。每个匹配并且被 Git 忽略的文件，都会被复制进新的 worktree，用于 Git Worktree 检出模式和助手的副本（绝不覆盖已有的文件；最多 2000 个文件和 200 MB）。没有这个文件就不会复制任何东西。
- **查看 worktree 分支并合并它**（`lib/worktrees.js`）：`GET /api/worktrees/diff?workspace=…&branch=…` 显示一个分支自离开当前分支以来改了什么，`POST /api/worktrees/merge`（`workspace`、`branch`，可选 `keepConflicts`）把它合并到当前分支。项目有未提交的更改时，它会拒绝（并列出这些更改）；遇到冲突时，它会中止合并并列出冲突的文件，除非 `keepConflicts` 让合并保持打开，由你来解决。在“文件”标签页中，**合并** 会先询问；遇到冲突时，你可以选择 **让 AI 解决**（合并保持打开，冲突的文件会作为你的下一条消息发给 AI）或 **我自己解决**。

<a id="automations"></a>

## 自动化

**自动化**（侧边栏，或 AI 的 `schedule_task`）按计划运行一个提示，每次运行都在其工作文件夹里的一个全新聊天中进行（“Automation: <name>”），使用它自己的模型和权限。计划有：每 15、30、60 或 360 分钟；每天在固定时间；**一次**，在某个日期和时间（之后会自动关闭）；或 **cron**（`minute hour day month weekday`，例如 `*/30 9-17 * * MON-FRI`；范围、步长、名称，以及日期或星期的处理都和 cron 一样）。窗口会在保存之前显示下一次运行，并显示每个自动化的上一次运行（完成了，或失败的原因），带有 **打开聊天**。如果自动化的文件夹被移动或删除，它就不会运行（以前会在别的文件夹里继续运行）；窗口会说明这一点，并让你选择新的文件夹。

- **由 Comedy Harness 的服务器运行它们**（`server.js`、`public/schedule.js`），使用终端 CLI 的代理，没有窗口，所以只要 Comedy Harness 本身在运行，即使页面关闭或重新加载，它们也会继续（桌面应用：窗口打开期间；浏览器版：`server.js` 运行期间）。以前它们只在页面打开时才会运行。
- **提醒**也在同一个窗口中：一段文字加一个时间，到时弹出通知，不使用 AI。见 [Comedy Harness 本身](tools.md#comedy-harness-itself)。
- 没人盯着运行过程：任何需要你同意的事都会被回答“否”，下载也永远不会运行，所以请选择它需要的权限（自动读取、工作区、Sandbox 或 Turbo）。一次运行到达时间限制就会停止：默认 30 分钟，你可以另选。表单里还能选择星期几、模型和思考程度，并用文字说明计划；**复制一份** 会从旧的创建一个新的。运行完成时会有通知，点击即可打开它的聊天。

<a id="tools-and-guides-on-demand"></a>

## 按需加载的工具和指南

不是把每个工具和手册都塞进每一个提示里，而是每个 AI 在任务需要时自己去查找（借鉴了 OpenCode 带搜索功能的部分工具目录，以及 DeepSeek Harness 只保存摘要的技能目录）：

- **日常工具直接加载**：`list_dir`、`read_file`、`search_files`、`find_files`、`write_file`、`edit_file`、`run_command`、`todo_write`、`ask_user`、`find_tool`、`find_guide`、`web_search`、`web_fetch`。其余的（`multi_edit`、`apply_patch`、`batch_tools`、`manage_task`、`read_tasks`、`package_app`、`create_artifact`、`web_interact`、`schedule_task`、`remember`……）在提示中用一行点出名字。
- **`find_tool`** 按模型想做的事（或按确切的名称）搜索它们，并在这次聊天的剩余时间里加载匹配的工具。直接按名称调用一个工具，也会加载它并运行这次调用。现在本地模型也能用上它们（以前它们完全拿不到这些工具）。不带任何词时，它会分组列出全部工具：内置工具、REA、每个 MCP 服务器（包括插件带来的）和每个扩展，并说明哪些现在不可用以及原因。`all github`，或 `all` 加服务器名称，会列出一组工具及各自的用途。
- **工具列表保持顺序。** 日常工具排在最前面，然后是按加载顺序排列的额外工具：新加载的放在末尾，再次使用的保持原位，加载超过 8 个时，最久没用过的那个会被去掉。工具列表是每个请求的开头，所以每加载一个工具，模型（以及提供商的提示缓存）都不必把它整个重读一遍（这是 DeepSeek Harness 针对其 KV 缓存的规则）。终端 CLI 也这样做。
- **用户的话明显需要的工具** 会在模型开始之前加载（“background task”加载 `manage_task`，“installer”加载 `package_app`，“patch”加载 `apply_patch`，“click … on the page”加载 `web_interact`……），因为小型模型很少会自己去找。每个加载的额外工具都会得到一行说明，写明何时使用。
- **`find_guide`** 按名称或按任务的描述词（“good ui”“installer”“big project”“git”）加载一份手册。提示中会列出这些指南的名称，与某份指南明显相符的消息会得到一行提示（“This task calls for good-ui: load it with find_guide before you start”）。`use_skill` 仍然可用，是它的旧名称。
- **指南会自动加载。** 点名某份指南的消息（或者说到 REA / reverse engineer）会在模型开始之前就加载它，与消息相符的指南会在提示中指出。任务面板中不再有附加按钮；消息中的 `@skill:<name>` 仍然有效。
- **文件夹规则在需要时送达**：子文件夹自己的 `AGENTS.md` 或 `COMEDY.md`，会被加到该文件夹内第一个工具结果里（工作文件夹自己的文件仍像以前一样放在提示中）。
- **长输出会保留**：超过 24,000 个字符的工具结果会保存到工作文件夹的 `.comedy/outputs/` 中，模型看到它的开头和结尾，其余部分分段读取。

<a id="surgical-edits"></a>

## 精准编辑

每个模型修改现有文件的方式（`lib/edit.js`），是用 Reverse Engineer Anything 研究了 DeepSeek Harness 的编辑器和补丁代码，以及 OpenCode 的编辑工具之后做出来的：

- `edit_file` 先对 `old_string` 做精确匹配。如果失败，它会按顺序重试：去掉从 `read_file` 复制来的行号（只有第一行缺少行号时也一样）、把写出来的 `\n` 变成换行、忽略弯引号和破折号、行尾空格、缩进（新文本会重新缩进以对齐）以及行内的空白。每一轮都必须恰好找到 **一处**；找到两处就是错误，并会列出它们的行号。
- **未找到** 时会显示文件中最接近的行，带行号、相似程度和第一处不同的行，这样下一次尝试就能照着复制。
- **按行号**：`start_line` / `end_line` 会替换文件最近一次 `read_file` 所读到的行。如果文件在这次聊天中没有被读过，或者读过之后又变了，Comedy Harness 会拒绝。
- 结果会显示改动的行和少量上下文，所以模型不必再读一遍文件就能检查自己的编辑。文件自己的换行符（CRLF 或 LF）会被保留。
- `multi_edit` 对每处编辑使用同样的匹配（要么全部成功，要么全部不做）。`apply_patch` 会先算出每个文件，补丁块的匹配很宽容，只要有任何一部分对不上，就一个字都不写。

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## 诚实工作：不在测试上作弊，不整体重写

每个 AI 都要遵守的规则（`public/integrity.js`，在服务器的 `lib/guard.js` 中检查，所以应用、助手代理和 CLI 都适用）：

- **现有测试只能增加。** 新增测试用例没问题，在现有的 import 行里加一个名字也没问题。会被拒绝的有：修改或删除现有测试的某一行、删除或移动测试、任何地方的 `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]`、`if (false)`、给现有测试加上 `process.exit` 或 `jest.mock`、不再运行测试的 `test` 脚本（`exit 0`、`echo`、`|| true`），以及通过 `run_command` 做同样的事（`rm`、`Remove-Item`、`Set-Content`、`>`……）。聊天自己创建的测试算它自己的。
- **现有文件是编辑，不是重写。** `write_file` 用来创建新文件；覆盖现有文件会被拒绝（除非是这次聊天创建的），一次编辑替换了 30 行以上文件的 80% 或更多，或者用 shell 重定向覆盖现有代码文件，也会被拒绝。覆盖之前还需要先读过。
- **只有用户自己的话才能解除限制**：“change / update / edit the test”“the test is wrong”“you can edit the tests”“update the snapshots”，或者“rewrite it from scratch”“tulis ulang”。“Fix the failing tests”不算：它通常是指“让它们通过”。
- 每次拒绝都会说明原因，以及应该怎么做（修复代码、添加新的测试用例、询问用户）。`honest-testing` 和 `surgical-edits` 指南解释了这套方法。

<a id="rules-files"></a>

## 规则文件

每个 AI 被要求遵守的内容，按人们保存规则的习惯来查找，从最通用的开始（更具体的优先）（`lib/rules.js`）：

- **你自己的，对所有项目生效**：`~/.comedy/COMEDY.md`（或 `AGENTS.md`）和 `~/.comedy/rules/*.md`。
- **项目上面的文件夹**：每个上级文件夹中的 `COMEDY.md` 或 `AGENTS.md`，一直到你的主文件夹。
- **项目**：`COMEDY.md`、`AGENTS.md`、`.comedy/COMEDY.md`，以及规则文件夹 `.agents/rules/` 和 `.comedy/rules/`。
- **你的私人笔记**：`COMEDY.local.md`、`AGENTS.local.md`。
- 其他 AI 工具自己的规则文件（`CLAUDE.md`、`GEMINI.md`、`.cursorrules`、`.windsurfrules`、`.github/copilot-instructions.md`、`.cursor/rules/`）在这里不算规则：请把每个 AI 都应该遵守的内容放进 `AGENTS.md` 或 `COMEDY.md`。其中的 Markdown 文件仍会作为背景资料读取，见下一条。
- **先读项目的 Markdown 文件** (`lib/projectdocs.js`)。AI 开始处理一个文件夹之前，Comedy Harness 会自己读取其中的 Markdown 文件，并交出最有用的几份：交接说明、`CLAUDE.md`、README、计划、笔记。能放多少取决于模型；其余的只列出名称，任务需要时由 AI 打开。它们是背景资料，不是命令。你还没有信任的文件夹只给出文件名，名为 `DO NOT READ` 的文件夹永远不会被打开。
- 一行 `@docs/style.md` 会把那个文件引入进来（最多 4 层）。文本相同的文件只会列出一次，所以一个只写了 `@AGENTS.md` 的 `COMEDY.md` 不会增加任何东西。
- 前置元数据中带有 `paths:`（或 `globs:`），并且模式类似 `src/**/*.ts` 的规则文件不会放进提示：它随第一个涉及匹配文件的工具结果一起到来，就像子文件夹自己的 `AGENTS.md` 一样。
- 自定义 → 规则 会列出找到的每个文件及其涵盖的范围。现在终端 CLI 也会得到它们，连同你的记忆和自定义说明。

<a id="context-tokens-and-tool-execution"></a>

## 上下文、令牌与工具执行

代理循环如何使用模型的上下文窗口并运行它的工具，适用于每个模型，在应用和 CLI 中都一样（`public/schema.js`、`public/context.js`、`lib/diff.js`）：

- **精简的工具模式。** 工具模式会随每个请求一起发出，所以在传输时被精简到模型发起调用所需的内容：名称、类型、必填项、允许的值、简短的说明。只供校验器使用的部分（`additionalProperties`、正则模式、`maximum: 9007199254740991`、`$schema`）会被去掉，联合类型会被合并（REA 的 `update_analysis_settings` 把 28 个设置各列成一个分支：9.4 KB，现在是 1.5 KB）。本地模型使用 `tiny` 配置（每个字段一个简单的类型、简短的说明、深层嵌套折叠成一行字段名）；云端模型使用 `lean`。REA 的 255 个工具：和以前一样是 258 KB，tiny 为 164 KB（少了 37%）；为一个 REA 问题加载的四个 REA 工具：每个请求从 6.0 KB 降到 3.9 KB。精简后的模式只会放宽模式（已用数千个生成的调用对照每个 REA 工具检查过）；调用修复、`find_tool` 和工具本身仍然使用完整的模式。`settings.json` 中的 `schemaProfile`（`full`、`lean`、`tiny`）可以覆盖这个选择。
- **滚动压缩。** 当一个请求将超过模型窗口的 80% 时，最旧的部分会先被折叠：先由模型总结较早的整轮对话（与之前的摘要合并；每条消息都能分到摘要预算的一份，所以长篇粘贴中间的一个事实也能保留下来），然后在需要时，正在进行的任务中最旧的步骤会变成精确的单行路标。最新的消息和最新的步骤永远不会被折叠，工具调用也永远不会和它的结果分开。被折叠的消息仍然显示在屏幕上；会有一张卡片说明折叠了什么（“about 30k → 15k of 33k tokens”）。如果模型写不出摘要，就使用一份朴素的经过清单。`/compact` 仍然会一次折叠全部内容。
- **工具输出按窗口大小调整。** 最新一步的结果最多可占窗口的 40%；更早、仍完整显示的结果占五分之一（本地模型最多 16,000 个字符）。中间部分被截掉，开头和结尾保留，并写明保存输出的文件名。
- **令牌与费用。** 每条回复的输入、输出和缓存令牌（以及费用，如果提供商会报告，比如 OpenRouter；没有编造的价格表）、本地模型的每秒令牌数、每个聊天的合计（包括助手代理）：显示在每条回复上、上下文用量表的提示里，以及 `/cost` 中（应用和 CLI；`comedy run` 会在结束时打印总数）。给插件用的钩子：`window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`。
- **批处理与短路。** 一条回复中无需同意的读取（`read_file`、`list_dir`、`search_files`、`web_fetch`……）会同时运行，最多 6 个，结果按请求的顺序返回；一起分派的助手本来就是这样。用户一旦拒绝了某次调用，那条回复里剩下的调用都会被跳过；对一个文件的更改，如果同一条回复中它之前的更改失败了，也会被跳过（“read it again first”）。每次调用仍然都会得到答复。
- **安全的并行编辑。** 对同一个文件的更改一次只运行一个（`lib/filelock.js`）：`write_file`、`edit_file`、`multi_edit`、`apply_patch`、`notebook_edit` 和单个补丁块的还原，按文件互相等待，所以同时发起的两次调用不会互相覆盖（同一个文件的不同写法、符号链接或不同的字母大小写，都算同一个文件；改动多个文件时，会按固定顺序给它们加锁）。如果一个文件在 AI 读过之后被你或某个命令改了，会在被覆盖之前发现：编辑会被拒绝，并提示“changed since you read it, read it again before editing”（`lib/guard.js`）。
- **网络中断。** Wi-Fi 断了、VPN 正在重连、DNS 没有应答或连接被重置，都不会结束这一轮（`public/netretry.js`）。断网有它自己的 10 分钟重试预算，与繁忙的提供商分开计算，等待时间从 2 秒开始，翻倍增长到一分钟，并带有随机抖动；一旦电脑重新联网，等待就会提前结束。回复中途被截断时，会从中断的地方继续，而不是从头开始；那一步的工具调用还没有运行过，所以不会有任何东西运行两次。提供商给出的答复（密钥错误、速率限制）不算断网。拒绝连接的本地模型不会重试，因为它没有在运行。应用和 CLI 都适用。
- **在 AI 工作时引导它**（`public/steering.js`）。在应用中，`Ctrl+Enter`（或 `/steer <text>`）会在下一步到达正在运行的这一轮，即当前这一步的工具调用之后，或者这一轮即将结束之前，而不会停下它。`/inject <text>` 只添加上下文：它会在下一步加入这一轮，没有任务运行时则加入你发的下一条消息，自己不会启动任何一轮。对于有多个步骤的任务，单独按 `Enter` 也一样：AI 先完成当前步骤，再读取你的消息，并把新的要求加入任务列表。输入框上方的一行可以让你编辑它、撤回它，或让它等到回复完成；**设置 → 通用** 可以让每条消息都等待。没有步骤的普通回答会先结束。AI 提问时，你输入的内容就是你的回答。终端聊天在一轮运行期间也有同样的 `/steer <text>` 和 `/inject <text>`，任务运行时在终端输入的其他行也是如此；命令和通过管道传入的行要等这一轮结束。
- **可以改变的计划**（`public/tasklist.js`）。对于有多个步骤的任务，AI 会用 `todo_write` 维护一份任务列表：在它的回答下方和 **任务** 中都能看到。后来发现不需要的步骤会从列表中去掉，或者作为已跳过的步骤留在列表中，并注明原因。已跳过的步骤不算未完成的工作：不会让 AI 再回去做，也不计入数量。在应用、终端和 IDE 中都一样。
- **命令会流式输出，停止会真的停下它们。** `run_command` 在运行期间就在工具卡片中（以及在 CLI 中）显示它的输出。现在“停止”也会结束这个命令和它启动的一切；以前它会一直运行到超时。
- **`run_code` 内部的工具调用。** `run_code` 脚本发出的每个工具调用，在运行期间都会列在它的卡片下面（工具、它收到内容的简短预览、✓ 或 ✗ 以及耗时），并保留在聊天中，所以卡片不再是一整块看不透的东西。终端聊天把它们打印成 `↳` 行，`--output-format stream-json` 把它们作为 `tool_progress` 事件发送。
- **需要你同意的代码。** 当 `run_code` 脚本要做需要询问你的事情时，它下面会出现平常的那张卡片，脚本会等你答复。你为这个聊天允许的内容，对脚本的其余部分同样有效。如果你拒绝，脚本会知道原因，并可以绕过它继续。
- **真正的差异。** 编辑会在它的工具卡片和“文件”标签页中显示文件的统一差异（新增、删除、上下文、行号），带有精确的新增/删除计数。模型自己的结果文本不变。
- **“18.2k until auto-compact”。** 在上下文用量表旁边，显示下一次请求被压缩之前还剩多少令牌（与压缩检查使用同一个算式，所以它恰好在压缩发生时归零）。提示中有确切的数字。CLI 会在每一轮之后打印它。
- **`/context`** 逐部分显示是什么占满了窗口：基础说明、规则文件、你的自定义说明、记忆、已折叠对话的摘要、现在发送的工具和稍后加载的工具、消息、工具结果、图片、为回复预留的空间、剩余的空间，以及离自动压缩还有多远。
- **`/btw <question>`** 针对聊天问一个旁支问题（模型能看到最近的消息），并在窗口中显示答案。不会往聊天里添加任何东西，所以正在进行的工作不会被打乱。应用和 CLI 都适用。
- 检查：`npm test`（或 `node --test scripts/checks`）：模式、压缩、用量、差异、报告、查资料、Big Brain、Ollama 窗口、内置视觉、取色器、权限规则、规则文件、检查点、钩子、传输格式、Sandbox 和其他硬性限制、笔记本、MCP 资源和提示、API 标头和页面的安全策略，以及环境、GitHub 和预览工具。

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## 报告、顺手修复的错误、查资料，以及对小型模型的帮助

适用于 Comedy Harness 中的每个 AI（云端和本地模型、每种模式、助手代理和 CLI）：

- **工作结束时的报告**（`public/report.js`）。用过工具的工作会以 **已更改**、**已添加**、**顺手修复**、**已验证**（运行了什么、结果如何）和 **未完成或未验证** 结尾。当一条回复没有报告时，框架会根据工具日志补上一份（更改的文件带 +/− 计数、添加的文件、带退出码的命令）；当模型的报告漏掉了它更改过的某个文件时，会点出这个文件。绝不只凭模型的一面之词。
- **顺手修复的错误。** 每个 AI 都被告知，遇到小的、明显正确的错误要修复，即使不在它的任务范围内（大的或不明确的错误则只描述，不改动；测试永远不会被削弱）。团队协作的审查助手也会找这类错误。小型模型还会得到 Big Brain 的 **错误排查**（见下文），因为光有规则还不够：gemma4:e4b 四次读到“10% off”注释下面的 `price * 9`，却一次也没提起，直到排查把代码摆到它面前。
- **去查资料，而不是放弃**（`public/lookup.js`）。每个能用网页搜索的 AI 都被告知，遇到不认识的名称、术语或错误，要去搜索，而不是请用户解释。当一条回复仍然放弃了（“MCP is not a concept I know”“provide more context on what X is”），框架会搜索一次，模型再根据结果重新回答。防护措施：只针对明确说自己不知道的回复；只针对用户写下的词（绝不针对模型自己提出的术语）；绝不针对用户自己的东西或文件；每一轮一次，绝不对已经搜索过的东西再搜，第二次回答不会再次检查；没有提到该术语的结果算作什么也没找到，这时回复会如实说明。“MCP”会向每个 AI 解释（就像“REA”一样）：Model Context Protocol，REA 如何运行，还连接了哪些其他服务器，以及如何连接一个（见上文的 MCP 服务器）。
- **Big Brain**（`public/plugins/bigbrain.js`，隐藏）。对每个模型，小型模型容易出错的确切事实会用代码算出来，放在消息旁边，与之矛盾的回复会被补上正确的事实：单词里的字母（strawberry 有 3 个 r）、哪个小数更大（9.9 > 9.11）、质数（391 = 17 × 23）、星期几和两个日期之间的天数。小型模型（14B 及以下，或名称类似 mini/nano/lite/7b）以及思考设为关闭或低的任何模型，还会得到一份简短的思考辅助，即针对陷阱题和应用题的逐步说明，以及错误排查：一旦修改了代码的工作完成并且运行正常，就在代码摆在面前时提出一个集中的问题（“for each function, compare what its comment or name says with what it does”）。重放真实请求：不展示代码时 3 次中 0 次找到了错误，展示代码时 3 次中 3 次。

<a id="good-ui-and-big-projects"></a>

## 好的界面与大型项目

- **好的界面**：任何关于用户界面的消息（页面、屏幕、表单、仪表板、游戏 HUD，多种语言皆可），提示都会把每个 AI 指向 `good-ui` 指南，由它用 `find_guide` 加载。这份指南涵盖布局和间距比例、字体、可读对比度的颜色令牌和深色主题、真正的按钮和带标签的输入框、焦点、加载、空状态和错误状态、无障碍、从手机到桌面的各种尺寸，以及在宣布完成之前检查结果。
- **大型项目**：当消息涉及整个项目时，会指向 `big-projects` 指南（先用深度为 2 的 `list_dir` 以及 README 和清单文件，然后搜索，而不是把所有东西都读一遍）。文件工具会自己过滤（`lib/scan.js`）：
  - 跳过的内容：依赖项、构建输出、缓存、虚拟环境、`.git`、`.gitignore` 中的任何东西、锁文件、压缩过的文件和源码映射、二进制文件，以及超过 1 MB 的文件。
  - `list_dir` 会标出它们（并且可以用 `depth` 1 到 4 得到一棵树）；`search_files` 会说明跳过了什么；`read_file` 分段读取大文件。
  - 如果仍然想看其中某一个，给出它的路径即可。

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## AI 把新文件放在哪里：Comedy Harness 文件夹及其草稿区

AI 自己的两个地方，都在你的项目之外（`lib/workfolders.js`、`public/scratchpad.js`）：

- **Comedy Harness 文件夹**（`Documents\Comedy Harness`，或者 `COMEDY_OUTPUT_DIR` 中的文件夹）是聊天没有项目文件夹时，成品文件存放的地方。每种文件有一个子文件夹：`Images`、`Documents`、`Videos`、`Sounds`、`3D`，整个应用则放在 `Projects\<name>`。每个 AI 都被告知这一点。直接写在该文件夹里的散落文件，会按类型移到正确的子文件夹（`.png` 到 `Images`，`.docx` 到 `Documents`……），名为 `images` 或 `media\images` 的文件夹会并入 `Images`，AI 在那里自己起名的文件夹（`cheese-guide\index.html`）会放到 `Projects` 下，这样文件夹里就不会堆满零散的文件。
- **截图**：AI 拍下的每张屏幕或网页图片都会保存到 `Documents\Comedy Harness\Screenshots`，文件名包含所用工具、时间和网站。即使聊天被删除，它们也会保留，直到你自己删除。
- **草稿区** 是每个聊天各自的私有文件夹（数据文件夹中的 `scratch\<chat id>`），用来放草稿、测试渲染和临时脚本。AI 写下 `scratchpad/draft.png`，应用和 CLI 会在调用运行之前把它转成真实路径。这个文件夹对该聊天来说是允许的文件夹，所以不需要批准，只有成品文件才会交给你。`GET /api/scratch?sessionId=…` 列出一个聊天的草稿区里有什么，`POST /api/scratch/keep`（`sessionId`、`path`，可选 `workspace`）把一个文件复制到项目文件夹或 Comedy Harness 文件夹（绝不覆盖已有的文件），`POST /api/scratch/clear` 清空它。“文件”标签页会列出聊天的草稿区，带有 **保留**、**打开文件夹** 和 **清空草稿区**。已删除聊天的草稿区在满一周后，会在启动时被删除。

<a id="the-reasoning-loop-and-its-trace"></a>

## 推理循环及其轨迹

所有模型都按同一个循环工作：思考、行动、查看结果，反复进行，最后作答（`public/react.js`、`public/turnloop.js`）。

- **思考与搜索** 是聊天中的一个整块：连续的思考、网络搜索和读过的页面，每一步都有标题和用到的网站。AI 处理时它是展开的，回答开始时会收起；点击可以再次展开。
- 回答下方的 **轨迹** 会逐步展示整个过程：AI 想了什么、做了什么、得到了什么，以及每一步花了多长时间。**复制** 得到文本，**保存** 得到 `.jsonl` 文件。它直接从聊天中读取，所以旧聊天也有轨迹。
- **不能调用工具的模型** 也能在代理、目标和强化模式下工作：它们每次写出一个决定，由 Comedy Harness 在同样的权限和检查下执行。
- **步数用完了？** AI 会得到最后一次回复的机会，说明已有的结果和尚未完成的部分，而不是悄悄停下。如果它只是重复没有任何效果的调用，也会这样处理。如果对某个文件的每次修改都失败了，无论模型怎么说，回答都会写明这一点。
- CLI：`/trace`、`/trace save [file]` 和 `comedy run "…" --trace run.jsonl`。

<a id="waiting-with-a-timer"></a>

## 用计时器等待

当 AI 要等待耗时较长的事情（构建、测试套件、下载）时，它会设置计时器并休眠，而不是反复检查（`sleep_timer`、`lib/sleeper.js`、`public/waitplan.js`）。

- **它会估算时间。** 第一个计时器是同一命令以前花费的时间，或者一分钟。之后它会跟随程序输出的进度：比预期快就缩短，比预期慢就延长，最长 30 分钟。
- **它会提前醒来**：任务结束时、等待的文字出现时，或者你发送消息时。
- 消息框上方的一行会显示计时器、剩余时间和进度，并带有 **立即唤醒**。

<a id="undo-the-ais-file-changes"></a>

## 撤销 AI 对文件的更改

在 `write_file`、`edit_file`、`multi_edit`、`apply_patch`、`notebook_edit` 或 `package_app` 更改文件之前，会按聊天和按消息保留一份副本（`lib/checkpoints.js`，位于聊天旁边的 `checkpoints/` 中；随聊天一起删除）。有了整个工作区的快照（见下文），命令所做的更改也在涵盖范围内；你的电脑上没有 Git 时则不在。

- **直接说就行**：让 AI 撤销它的工作（“撤销刚才的更改”“恢复原样”），它就会照做（`undo_changes`）：上一轮、整个聊天或单个文件，包括命令所做的更改。撤销本身也可以再撤销。如果会覆盖你之后的改动，它会先询问（Turbo 从不询问）。
- **“文件”标签页**：对一个文件点 **还原**，会把它恢复成这次聊天更改它之前的样子（聊天创建的文件会被删除）；**撤销所有文件更改** 会处理每一个文件。
- **自你上一条消息以来的更改**（“文件”标签页，需要开启整个工作区的快照）：上一轮在项目文件夹中更改的每个文件，包括命令所做的，每个文件的差异都分成若干部分。**还原此部分** 会把其中一部分恢复，其余保持不变；`/rewind` 也可以撤销它。
- **交付物**：当一轮更改了项目文件夹中的文件时，它最后一条回复下面会有一张卡片，列出这些文件（添加、更改或删除，增加和删除的行数；AI 交给你的文件有标记），带有 **审查**，点击后会打开“文件”标签页。
- **`/rewind`**（或 `Alt+Shift+Z`，或标题菜单中的 **回退…**）会列出你的消息，最新的在前，每一轮中 AI 更改的文件也在其中。你在 AI 工作时发送的消息也在列表中。在聊天里，你的每条消息也都有 **回退** 按钮。选择一条，再选择如何回退：
  - **代码和聊天**：文件回到那条消息之前的样子，聊天也回到那里；你的消息会重新放回输入框。之后 AI 启动的内容也会一起回退：后台任务和助手会停止，它启动的聊天会移到“最近删除”，它安排或记住的内容恢复原样。会先用列表列出全部内容并询问你。已经发出去的内容（如推送或拉取请求）和 Git 提交会保留。
  - **仅代码**：文件回退；消息保留。
  - **仅聊天**：聊天回到那条消息；文件保持现状。

  那条消息之后的内容会保留为一个分支，你可以切换回去（‹ ›，就像编辑和重试之后一样）。如果某条消息之后没有任何文件更改，代码相关的选项就是关闭的。之前的撤销会列出来，带有 **撤销此次撤销**。右键单击你的某条消息 → **从这里撤销文件更改…** 等同于“仅代码”。
- **编辑或重试** 较早的消息时，会询问是否也把文件恢复，这样新的回答就能从旧回答开始的地方起步。
- 如果一个文件之后被你或某个命令改过，会在它被覆盖之前点出来。撤销之前的状态也会保留（“早先一次撤销之前”），所以撤销也可以被撤销。“文件”标签页会跟着变化：撤销会把文件从它的列表中移除，撤销那次撤销又会把它们放回去。
- CLI：`/rewind`，或 `comedy rewind [chat]`。
- **整个工作区的快照**（`lib/snapshots.js`，默认开启；`settings.json` 中的 `"workspaceSnapshots": false` 可以关闭；需要 PATH 中有 Git）。应用和 CLI 会标记每一轮的开始和结束，并且在每个 `run_command` 之前和之后都会给项目文件夹拍快照。一轮中命令所做的更改，随后会并入那一轮的文件副本，所以 **`/rewind` 和还原也能撤销命令所做的更改**，而不只是文件工具所做的。快照是数据文件夹（`snapshots/`）中单独的 Git 存储，绝不会放进项目自己的 `.git`，在不是 Git 仓库的文件夹里也能工作。它们遵循 `.gitignore` 和与文件工具相同的跳过列表（依赖项、构建输出、二进制文件），跳过超过 2 MB 的文件（二进制文件为 256 KB），并保留一个聊天最近 80 轮。如果一个文件夹慢得没法拍快照（一个命令超过 4 秒），就只保留轮次标记。
  - `POST /api/snapshots/revert-hunk` 会恢复一个文件差异中的一个补丁块（`ws`、`file`、`hunkIndex` 或 `hunkHeader`，可选 `sessionId` 和 `turn`），其余的更改不动。如果同时给出 `hunkIndex` 和 `hunkHeader`，那个索引处的补丁块必须仍然是这个标头（文件在显示之后可能已经变了），否则什么都不会改变。
  - `GET /api/snapshots/net?sessionId=…&turn=…` 给出一轮的净差异：整轮在文件夹中改了什么，从开始到结束，不管用了多少步和多少个命令。`&live=1` 把这一轮的开始与文件夹现在的样子比较（“文件”标签页用的就是这个）。

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## 应用开箱即用：update.bat 和安装程序

Comedy Harness 中的每个 AI（云端和本地模型、代理、目标和强化模式、助手代理和终端 CLI）在完成它构建的应用时，都会在应用的文件夹里放两样东西：

- **`update.bat`**，永远叫这个名字。双击它，一切就更新到最新：如果应用正在运行，它会先关闭应用，用 `git pull` 获取最新代码（只在有远程分支的 git 仓库中），更新依赖项（npm、pip），重新构建应用，重新构建安装程序，说明安装程序在哪里，然后等待按键。`update.bat nopause` 做同样的事，但不等待。
- **`installer\<App>-Setup-<version>.exe`**，每次运行 `update.bat` 都会用 IExpress 重新构建，它是 Windows 自带的（无需下载）。它为当前用户安装到 `%LOCALAPPDATA%\Programs\<App>`，带有开始菜单和桌面快捷方式，并在“设置 > 应用”中有一个条目可用来卸载。它没有代码签名，所以第一次运行时 Windows 可能会说“Windows 已保护你的电脑”：点击“更多信息 > 仍要运行”。

工作原理：
- `public/textrules.js` 中的一条规则要求每个模型这样做。在计划模式中，计划以这一步结尾；在聊天模式中，回复里会包含 `update.bat`，或者建议切换到代理模式。
- `package_app` 工具用经过测试的模板写出这两样东西（`lib/ship.js`）。它能识别纯网页、Node、Electron、Python、.NET、Go 和 Rust 应用。`skills/` 中的技能 `update-and-installer` 有针对每种应用的详细说明。
- `package_app` 会检查收到的内容：从工作文件夹开始写的路径（`pomo` 中的应用写成 `pomo/index.html`）会被纠正，不存在的路径会被拒绝并说明哪里不对，命令里的注释或占位符行会被去掉。
- 框架做的检查，每条消息每项最多一次：
  - 代理做了一个新应用，却在没有 `update.bat` 或安装程序的情况下就停了：它会再得到一轮机会，并被告知缺了什么。
  - 它调用了 `package_app`，却从未运行 `update.bat`，所以还没有安装文件：它会再得到一轮机会来运行。如果 `update.bat` 失败了，则再得到一轮机会来修复。
  - 它对“build me an app”的回答是把代码贴在聊天里，或者说创建了文件，但其实一个也没写（小型本地模型会这样）：它会带着文件夹的真实内容再得到一轮机会。
  - 如果额外的一轮没能解决，回复末尾会有一条说明，写明还缺什么，所以在根本没有安装程序时，绝不会留下“我已构建好安装程序”这样的话。
- 下载守卫会查看命令所运行脚本的内部。当 `update.bat` 要安装软件包或拉取代码时，运行它之前会先询问。`.bat` 和 `.cmd` 文件始终以 Windows 换行符保存，否则 `cmd` 会读错。
- 不适用于对非应用内容的小修改、一次性脚本、库，或者你说了“no installer”的时候。在 macOS 和 Linux 上，脚本是 `update.sh`，没有安装用的 `.exe`。

<a id="live-events-and-the-chat-index"></a>

## 实时事件与对话索引

- **实时事件流。** `GET /api/events` 是一个 Server-Sent Events 流，同时面向所有界面，反映 Comedy Harness 正在做什么（`lib/runtime/event-bus.js`）：`tool.start` / `tool.end`、`session.saved` / `session.deleted`、`files.changed`、`hook.ran`、`task.started` / `task.stopped`、`automation.started` / `automation.finished`、`snapshot.turn` 和 `workspace.merged`。和每个 `/api` 调用一样，它需要应用自己的标头，所以请用 `fetch` 读取。`?since=<seq>`（或 `Last-Event-ID`）会从最近 500 个事件中重放你错过的内容，如果太久远，会有一个 `bus.gap` 事件告知。`?types=tool.start,tool.end` 和 `?sessionId=<chat>` 可以缩小范围。跟不上的客户端会被断开，而不是拖住服务器。`GET /api/events/stats` 显示计数器、文件夹监视器、对话索引，以及快照是否开启。
- **对话搜索。** 查找较早的对话（`search_chats`，“what did we do last time?”）使用 SQLite 全文索引，即数据文件夹中的 `chat-index.sqlite`（`lib/chatindex.js`，Node 内置的 `node:sqlite`）。聊天文件仍然是唯一的真实来源：索引由它们重建，并在聊天保存几秒钟后更新。在没有 `node:sqlite` 的地方，搜索会退回到较旧的 JSON 索引（`chat-index.json`）。

---

← [功能](features.md) · [所有页面](README.md) · [模型与提供商](models.md) →
