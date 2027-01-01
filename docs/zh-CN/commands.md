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

**目录：** [聊天](#chats) · [模式和模型](#modes) · [代码](#code) · [Git 和 GitHub](#git) · [文件、图片和文档](#files) · [笔记和记忆](#notes) · [自动运行](#auto) · [应用和终端](#app) · [数字和娱乐](#fun) · [已保存的提示](#saved-prompts)

<a id="chats"></a>

## 聊天

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | 开始新聊天 |  | ✓ | ✓ | ✓ |
| `/compact` | 总结较早的消息以释放上下文。可补充要保留的内容：/compact &lt;重点&gt; | 要保留的内容 | ✓ | ✓ | ✓ |
| `/handoff` | 基于本聊天的简短概要开启新聊天：/handoff &lt;下一个目标&gt; | 下一个目标 | ✓ | ✓ | ✓ |
| `/tree` | 此聊天的各个分支：切换到某个分支，或带着摘要过去 | 终端: 编号，或 summarize 加编号 | ✓ | ✓ |  |
| `/rewind` | 把 AI 的文件更改撤回到某条消息 | 终端: 列表中的编号 | ✓ | ✓ | ✓ |
| `/retry` | 重新回答最后一条消息。旧的回答会保留为分支 |  | ✓ | ✓ | ✓ |
| `/edit` | 修改你的最后一条消息并重新发送 | 新的文字 | ✓ | ✓ |  |
| `/btw` | 关于此聊天的旁支问题（不会加入聊天） | 你的问题（必填） | ✓ | ✓ | ✓ |
| `/steer` | AI 工作时：它会在下一步读取，不会停止（Ctrl+Enter） | 要改变什么（必填） | ✓ | ✓ |  |
| `/inject` | 给 AI 下一步或你下一条消息的上下文，不会单独占一个回合 | 背景信息（必填） | ✓ | ✓ |  |
| `/recap` | 此聊天的简短回顾：做了什么，还剩什么 |  | ✓ | ✓ | ✓ |
| `/context` | 上下文窗口里都有什么，逐项列出 |  | ✓ | ✓ | ✓ |
| `/cost` | 此聊天使用的 token（提供商报告时也显示费用） |  | ✓ | ✓ | ✓ |
| `/status` | 模型、模式、文件夹、分支、PR 监视和循环 |  | ✓ | ✓ | ✓ |
| `/insights` | 聊天报告：活动、工具、模型、项目 | 天数，例如 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | 重命名此聊天：/rename 新名称 | 新名称 | ✓ | ✓ | ✓ |
| `/tag` | 给这个聊天加标签：/tag work（/tag -work 会移除它） | 一个标签 | ✓ | ✓ |  |
| `/archive` | 把这个聊天从列表中隐藏，但不删除 |  | ✓ | ✓ |  |
| `/unarchive` | 把已归档的聊天放回列表 |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | 置顶或取消置顶此聊天 |  |  | ✓ |  |
| `/search` | 按词语或 #标签搜索聊天：/search &lt;query&gt; | 词语或 #标签（必填） |  | ✓ |  |
| `/delete` | 把聊天移到“最近删除”：/delete [id] |  |  | ✓ |  |
| `/fork` | 将此聊天分支为新聊天 |  | ✓ | ✓ |  |
| `/copy` | 复制最后一条回复 |  | ✓ | ✓ |  |
| `/export`, `/export-html` | 把这个聊天保存为文件：/export json（全部内容）、/export md 或 /export html | json、md 或 html · 终端: json、md 或 html，加文件名 | ✓ | ✓ | ✓ |
| `/md` | 以 Markdown 下载此聊天 | 终端: 文件名 | ✓ | ✓ |  |
| `/import` | 恢复保存为文件的聊天：JSON、HTML、Markdown、推理记录或国际象棋棋谱 | 终端: 文件 | ✓ | ✓ | ✓ |
| `/trace` | 最后一个回答是怎样一步步得出的 | 终端: save 加文件名 | ✓ | ✓ |  |
| `/sessions` | 列出这个文件夹中的聊天 | all 显示所有聊天 |  | ✓ |  |
| `/resume` | 继续另一个聊天：/resume &lt;id&gt; | 聊天的 id（必填） |  | ✓ |  |
| `/help` | 显示命令 |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## 模式和模型

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | 切换模式，也包括你自己的：/mode &lt;名称&gt; | agent、plan、goal、boost、chat… | ✓ | ✓ | ✓ |
| `/plan` | 切换到计划模式 | 要规划什么 | ✓ | ✓ | ✓ |
| `/agent` | 切换到代理模式 | 要做什么 | ✓ | ✓ | ✓ |
| `/chat` | 切换到聊天模式（不编辑文件也不运行命令） | 你的消息 | ✓ | ✓ | ✓ |
| `/goal` | 切换到目标模式：一步步工作，直到目标达成 | 目标 | ✓ | ✓ | ✓ |
| `/boost` | 切换到强化模式：先规划，思考更久，并检查自己的工作 | 要做什么 | ✓ | ✓ | ✓ |
| `/grill-me` | 回答关于你的计划的问题，直到所有决定都定下来 | 主题 | ✓ | ✓ | ✓ |
| `/think`, `/effort` | 思考：/think off\|on\|low\|medium\|high | off、on、low、medium 或 high | ✓ | ✓ | ✓ |
| `/fast` | 快速模式：设置中的快速模型，或关闭思考（再输入一次：恢复） |  | ✓ | ✓ | ✓ |
| `/model` | 选择这个聊天使用的模型：/model &lt;name&gt; | 模型名称 | ✓ | ✓ | ✓ |
| `/models` | 管理本地 Ollama 模型 |  | ✓ | ✓ |  |
| `/keys` | 管理已保存的 API 密钥：/keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | AI 无需询问就能做什么：/perm ask、reads、workspace、sandbox、auto、dontask 或 turbo | ask、reads、workspace、sandbox、auto、dontask 或 turbo | ✓ | ✓ | ✓ |
| `/style` | 回答的写法：/style concise、explanatory、learning 或 default | concise、explanatory、learning 或 default | ✓ | ✓ | ✓ |

<a id="code"></a>

## 代码

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | 审查更改以查找缺陷 | 要查看什么 | ✓ | ✓ | ✓ |
| `/security-review` | 审计更改中的安全问题 | 要查看什么 | ✓ | ✓ | ✓ |
| `/simplify` | 审查近期更改的代码清晰度 | 要查看什么 | ✓ | ✓ | ✓ |
| `/verify` | 端到端验证项目 | 要检查什么 | ✓ | ✓ | ✓ |
| `/e2e` | 端到端测试：/e2e 运行它们，/e2e 要测试的内容 会写一个 | 要测试什么 | ✓ | ✓ | ✓ |
| `/init` | 创建或更新项目说明文件 |  | ✓ | ✓ | ✓ |
| `/deep-research` | 深入研究一个问题：/deep-research 主题 | 要研究的问题 | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything：检查应用、文件或页面（不带文字：打开 REA 标签页） | 应用、文件或网页 | ✓ | ✓ |  |
| `/ide` | 在编辑器或文件管理器中打开此项目 |  | ✓ | ✓ |  |
| `/doctor` | 检查你的工具、Git、GitHub 和环境 |  | ✓ | ✓ |  |
| `/env`, `/environments` | 环境：文件夹、worktree 和远程机器 | 终端: discover | ✓ | ✓ |  |
| `/skill-doctor` | 检查每个技能：哪里有问题或值得注意 |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | 有多快？/benchmark node a.js vs node b.js、/benchmark model、/benchmark https://… | 命令、地址或 model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git 和 GitHub

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | 显示已更改的文件（“文件”标签页） |  | ✓ | ✓ | ✓ |
| `/branch` | Git 分支：/branch 打开列表，/branch 名称 切换分支 | 一个分支 | ✓ | ✓ |  |
| `/pr` | GitHub 拉取请求：/pr、/pr 12、/pr issues\|actions\|repos | 编号，或 issues、actions、repos | ✓ | ✓ |  |
| `/autofix-pr` | 监视此分支的 PR 并自动修复失败的检查：/autofix-pr [编号] | 拉取请求的编号 | ✓ | ✓ | ✓ |

<a id="files"></a>

## 文件、图片和文档

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | 更改工作文件夹 | 一个文件夹 | ✓ | ✓ |  |
| `/add-dir` | 让此聊天同时在另一个文件夹中工作：/add-dir [路径] | 一个文件夹 | ✓ | ✓ |  |
| `/attach` | 把文件附加到下一条消息：/attach &lt;file&gt;（/attach clear 会全部移除） | 一个文件 |  | ✓ |  |
| `/browser` | 打开“浏览器”标签页，或前往某个网址 | 网址，或要搜索的词 | ✓ | ✓ |  |
| `/fetch` | 读取网页：/fetch &lt;address&gt; | 一个网址（必填） |  | ✓ |  |
| `/click` | 打开刚读过的页面上的链接：/click &lt;number or text&gt; | 编号或文字（必填） |  | ✓ |  |
| `/terminal` | 在工作文件夹中打开终端（“终端”标签页） |  | ✓ |  |  |
| `/ocr`, `/readtext` | 读取附加图片中的文字 | 终端: 图片文件 | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | 附加图片的调色板 | 终端: 图片文件 | ✓ | ✓ | ✓ |
| `/ratio` | 此聊天的图片和视频比例：/ratio 16:9、/ratio 9:16、/ratio default | 16:9、9:16、1:1… 或 default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | 制作 PowerPoint：/ppt 主题 | 主题 | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | 制作 Word 文档：/doc 主题 | 主题 | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | 制作 Excel 表格：/sheet 记录什么 | 要记录什么 | ✓ | ✓ | ✓ |

<a id="notes"></a>

## 笔记和记忆

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian 笔记：/note 主题、/note add "文字" to 笔记、/note link A and B、/note search 关键词 | 主题 | ✓ | ✓ | ✓ |
| `/vault` | 选择你的 Obsidian 仓库（设置 → Obsidian） |  | ✓ | ✓ |  |
| `/about-me` | AI 如何给你写回复、如何称呼你 | 终端: tone、nickname、pronouns、instructions…以及要设置的内容 | ✓ | ✓ |  |
| `/memory` | 聊天之间会保留的内容：/memory [summary\|chats\|project\|history]，或 /memory add &lt;text&gt; | add，以及要记住的内容 | ✓ | ✓ |  |
| `/learn` | 保存这个聊天中的经验或技能 | 要查看什么 | ✓ | ✓ | ✓ |

<a id="auto"></a>

## 自动运行

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | 把任务交给后台代理：它会独自完成（见“代理”标签页） | 任务（必填） | ✓ | ✓ |  |
| `/tasks` | 此聊天中正在运行和以前运行过的内容及其输出（“终端”标签页） | 终端: 一个 id、stop &lt;id&gt; 或 clear | ✓ | ✓ | ✓ |
| `/loop` | 定时重复提示：/loop 5m 提示内容、/loop list、/loop stop [ID\|all] | 5m 和要做的事 | ✓ | ✓ |  |
| `/schedule` | 安排一个重复执行的自动化 |  | ✓ | ✓ |  |
| `/workflow` | 运行已保存的工作流：/workflow 名称（不带名称则列出） | 工作流名称 | ✓ | ✓ | ✓ |

<a id="app"></a>

## 应用和终端

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | 添加或管理项目 |  | ✓ | ✓ |  |
| `/tools` | AI 在此聊天中拥有的所有工具，以及哪些在此不可用 | 要查找的词 | ✓ | ✓ |  |
| `/skills` | 你可以使用的所有技能和命令 |  | ✓ | ✓ |  |
| `/customizations` | 打开自定义（技能、规则、REA、MCP） |  | ✓ |  |  |
| `/reload-skills`, `/reload` | 重新加载技能和自定义 |  | ✓ | ✓ | ✓ |
| `/focus` | 专注模式开关（Alt+Shift+F） |  | ✓ |  |  |
| `/cli` | 在新窗口中打开终端 CLI（相同的聊天） |  | ✓ |  |  |
| `/settings` | 打开设置，或查找某一项：/settings 网页搜索 | 你要找的内容 · 终端: 名称和它的新值 | ✓ | ✓ |  |
| `/offline` | 没有网络时哪些功能不可用 |  | ✓ | ✓ |  |
| `/update` | 更新插件并重启 MCP 服务器 |  | ✓ | ✓ |  |
| `/login` | 用你自己的 OAuth 应用登录提供商：/login &lt;provider&gt; | 一个提供商 |  | ✓ |  |
| `/logout` | 退出提供商：/logout &lt;provider&gt; | 一个提供商 |  | ✓ |  |
| `/statusline` | 在提示符上方显示某个命令输出的第一行：/statusline &lt;command&gt;（或 off） | 一个命令，或 off |  | ✓ |  |
| `/vim` | 在输入行使用 Vim 按键，开或关 |  |  | ✓ |  |
| `/exit`, `/quit` | 离开终端聊天 |  |  | ✓ |  |

<a id="fun"></a>

## 数字和娱乐

| 命令 | 用途 | 后面可接 | 应用 | 终端 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | 精确计算器：/calc 15% of 240 | 算式，例如 15% of 240（必填） | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | 掷骰子：/roll d20、/roll 2d6+3（不写类型 = 询问用哪种骰子） | d20、2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | 抛硬币：/flip、/flip 5 | 多少次 | ✓ | ✓ | ✓ |
| `/chess` | 与此聊天的模型下国际象棋：/chess、/chess black 5、/chess 3+2、/chess no timer | black、难度、计时 | ✓ | ✓ |  |
| `/block-cascade` | 玩 Block Cascade（下落方块游戏），正在写回复时也可以 |  | ✓ | ✓ |  |
| `/joke` | 讲个笑话（不消耗 token，额外回复模式除外） |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | 说笑话：笑话和双关语助手会读取这条消息（消息中任意位置写 /j 或 /hj） | 你的笑话（必填） | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## 已保存的提示

你自己保存的提示（在**自定义 → 技能**中添加）也可以用 `/name` 来运行，在应用和终端聊天中都一样。你在名称后面输入的任何内容都会追加到提示末尾，或者填入提示中 `$ARGUMENTS` 所在的位置。

---

← [终端 CLI 与命令](cli.md) · [所有页面](README.md) · [钩子、扩展与存储](extend.md) →
