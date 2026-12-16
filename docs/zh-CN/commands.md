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

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 斜杠命令

这是 Comedy Harness 中所有 `/` 命令的完整列表，来自同一份共享清单：包括它们的其他名称、后面可以接什么，以及各自在哪里可用（应用、终端 CLI 或通过 ACP 连接的 IDE）。在消息框中输入 `/` 或在终端聊天中按 Tab 即可搜索并选择命令，也可以在聊天里运行 `/help`。关于 `!command`、shell 参数和聊天工具，请见[终端 CLI 与命令](cli.md)。

**本页内容：** [对话](#chats) · [Modes and models](#modes) · [代码](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [已保存的提示](#saved-prompts)

<a id="chats"></a>

## 对话

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | 开始新对话 |  | ✓ | ✓ | ✓ |
| `/compact` | 总结较早的消息以释放上下文。可补充要保留的内容：/compact &lt;重点&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | 基于本聊天的简短概要开启新聊天：/handoff &lt;下一个目标&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | 此聊天的各个分支：切换到某个分支，或带着摘要过去 |  | ✓ | ✓ |  |
| `/rewind` | 把 AI 的文件更改撤回到某条消息 |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | 关于此对话的旁支问题（不会加入对话） | your question（必填） | ✓ | ✓ | ✓ |
| `/steer` | AI 工作时：它会在下一步读取，不会停止 (Ctrl+Enter) | what to change（必填） | ✓ | ✓ |  |
| `/inject` | 给 AI 下一步或你下一条消息的上下文，不会单独占一个回合 | the context（必填） | ✓ | ✓ |  |
| `/recap` | 此对话的简短回顾：做了什么，还剩什么 |  | ✓ | ✓ | ✓ |
| `/context` | 上下文窗口里都有什么，逐项列出 |  | ✓ | ✓ | ✓ |
| `/cost` | 此聊天使用的 token（提供商报告时也显示费用） |  | ✓ | ✓ | ✓ |
| `/status` | 模型、模式、文件夹、分支、PR 监视和循环 |  | ✓ | ✓ | ✓ |
| `/insights` | 对话报告：活动、工具、模型、项目 | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | 重命名此对话：/rename 新名称 | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | 将此对话分支为新对话 |  | ✓ | ✓ |  |
| `/copy` | 复制最后一条回复 |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | 以 Markdown 下载此聊天 |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id（必填） |  | ✓ |  |
| `/help` | 显示命令 |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | 切换模式，也包括你自己的：/mode &lt;名称&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | 切换到计划模式 | what to plan | ✓ | ✓ | ✓ |
| `/agent` | 切换到代理模式 | what to do | ✓ | ✓ | ✓ |
| `/chat` | 切换到聊天模式（没有文件/命令工具） | your message | ✓ | ✓ | ✓ |
| `/goal` | 自主多步目标模式（提示可选） | the goal | ✓ | ✓ | ✓ |
| `/boost` | 高严谨深度推理的强化模式（提示可选） | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | 交互式架构/设计访谈，用来敲定决策 | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | 思考：/think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | 快速模式：设置中的快速模型，或关闭思考（再输入一次：恢复） |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | 管理本地 Ollama 模型 |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## 代码

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | 审查更改以查找缺陷 | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | 审计更改中的安全问题 | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | 审查近期更改的代码清晰度 | what to look at | ✓ | ✓ | ✓ |
| `/verify` | 端到端验证项目 | what to check | ✓ | ✓ | ✓ |
| `/e2e` | 端到端测试：/e2e 运行它们，/e2e 要测试的内容 会写一个 | what to test | ✓ | ✓ | ✓ |
| `/init` | 创建或更新项目说明文件 |  | ✓ | ✓ | ✓ |
| `/deep-research` | 深入研究一个问题：/deep-research 主题 | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything：检查应用、文件或页面（不带文字：打开 REA 标签页） | an app, file or page | ✓ | ✓ |  |
| `/ide` | 在 IDE / 资源管理器中打开当前项目 |  | ✓ |  |  |
| `/doctor` | 环境检查：工具、Git、GitHub 和环境 |  | ✓ | ✓ |  |
| `/env`, `/environments` | 环境：文件夹、worktree 和远程机器 |  | ✓ | ✓ |  |
| `/skill-doctor` | 检查每个技能：哪里有问题或值得注意 |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | 显示已更改的文件（“文件”标签） |  | ✓ | ✓ | ✓ |
| `/branch` | Git 分支：/branch 打开列表，/branch 名称 切换分支 | a branch | ✓ | ✓ |  |
| `/pr` | GitHub 拉取请求：/pr、/pr 12、/pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | 监视此分支的 PR 并自动修复失败的检查：/autofix-pr [编号] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | 更改工作文件夹 | a folder | ✓ | ✓ |  |
| `/add-dir` | 让此对话同时在另一个文件夹中工作：/add-dir [路径] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | 打开交互式浏览器面板或前往网址 | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address（必填） |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text（必填） |  | ✓ |  |
| `/terminal` | 在工作文件夹中打开终端（Terms 标签） |  | ✓ |  |  |
| `/ocr`, `/readtext` | 读取附加图片中的文字 |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | 附加图片的调色板 |  | ✓ | ✓ | ✓ |
| `/ratio` | 此聊天的图片和视频比例：/ratio 16:9、/ratio 9:16、/ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | 制作 PowerPoint：/ppt 主题 | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | 制作 Word 文档：/doc 主题 | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | 制作 Excel 表格：/sheet 记录什么 | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian 笔记：/note 主题、/note add "文字" to 笔记、/note link A and B、/note search 关键词 | the topic | ✓ | ✓ | ✓ |
| `/vault` | 选择你的 Obsidian 仓库（设置 → Obsidian） |  | ✓ | ✓ |  |
| `/learn` | 保存本次会话中可复用的经验或 SKILL.md | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | 把任务交给后台代理：它会独自完成（见“代理”标签） | the task（必填） | ✓ | ✓ |  |
| `/loop` | 定时重复提示：/loop 5m 提示内容、/loop list、/loop stop [ID\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | 安排一个重复执行的自动化 |  | ✓ | ✓ |  |
| `/workflow` | 运行已保存的工作流：/workflow 名称（不带名称则列出） | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | 添加或管理项目工作区 |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | 打开自定义（技能、规则、REA、MCP） |  | ✓ |  |  |
| `/reload-skills`, `/reload` | 重新加载技能和自定义 |  | ✓ | ✓ | ✓ |
| `/focus` | 专注模式开关（Alt+Shift+F） |  | ✓ |  |  |
| `/cli` | 在新窗口中打开终端 CLI（相同的聊天） |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | 精确计算器：/calc 15% of 240 | a sum, like 15% of 240（必填） | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | 掷骰子：/roll d20、/roll 2d6+3（不写类型 = 询问用哪种骰子） | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | 抛硬币：/flip、/flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | 与此聊天的模型下国际象棋：/chess、/chess black 5、/chess 3+2、/chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | 讲个笑话（不消耗 token） |  | ✓ | ✓ |  |
| `/j`, `/hj` | 说笑话：笑话和双关语助手会读取这条消息（消息中任意位置写 /j 或 /hj） | your joke（必填） | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## 已保存的提示

你自己保存的提示（在**自定义 → 技能**中添加）也可以用 `/name` 来运行，在应用和终端聊天中都一样。你在名称后面输入的任何内容都会追加到提示末尾，或者填入提示中 `$ARGUMENTS` 所在的位置。

---

← [终端 CLI 与命令](cli.md) · [所有页面](README.md) · [钩子、扩展与存储](extend.md) →
