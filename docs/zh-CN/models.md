<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 模型与提供商

本地 Ollama 模型、这台电脑上的其他模型服务器、36 个云端提供商、价格、思考强度，以及 Comedy Harness 为了让小型本地模型也能使用工具所做的工作。

**本页内容：** [模型提供商](#model-providers) · [模型服务器与价格](#model-servers-and-prices) · [云端模型的思考强度](#thinking-effort-for-cloud-models) · [本地模型的上下文窗口会跟随这台电脑](#context-window-for-local-models-follows-this-pc) · [本地模型的工具调用](#tool-calling-with-local-models) · [小型模型：稳健的调用、不跑题、诚实地收尾](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## 模型提供商

在 **设置 → 模型和密钥** 中选择一个提供商，粘贴它的密钥，它的模型就会出现在模型选择器里。密钥只保存在这台电脑的 `settings.json` 中，由本地服务器添加（页面永远看不到它们），并且只会发送给那个提供商。在 Windows 上，它们会用你的 Windows 账户 **加密保存**（DPAPI，`lib/secrets.js`）：API 密钥、网页搜索密钥，以及 MCP 服务器的环境变量和标头中的令牌。只有这台电脑上你的 Windows 账户才能把它们读回来，所以复制出去的 `settings.json` 里没有任何可用的密钥（在另一台电脑或另一个账户上，它们会被视为缺失：请重新粘贴）。之前保存的密钥会在下次启动时被加密。保存密钥之前会先向提供商确认（`lib/keycheck.js`），在这里和使用 `comedy keys add` 时都一样：被拒绝的密钥不会保存。这不会运行任何模型，也不会产生费用。没有网络时密钥会保存下来，应用会说明无法检查。NVIDIA 和 OpenCode Go 要到真正发出请求时才会查看密钥，所以在那里，错误的密钥要到第一次聊天时才会发现。

| API 类型 | 提供商 |
|---|---|
| 兼容 OpenAI | DeepSeek、OpenAI、Google Gemini、xAI、Mistral、Groq、OpenRouter、Together、Fireworks、Cerebras、Hugging Face、NVIDIA、Moonshot（+CN）、Kimi for Coding、Z.AI（+Coding CN）、Qwen Token Plan（3 个区域）、Xiaomi MiMo（+3 个 Token Plan）、Ant Ling、Baseten、Vercel AI Gateway、OpenCode Zen 和 Go、Cloudflare Workers AI 和 AI Gateway、Azure OpenAI、自定义 |
| Anthropic Messages | Anthropic（Claude）、MiniMax（+CN） |
| OpenAI Responses | Meta（Llama） |

Cloudflare 和 Azure 的基础 URL 中有一个需要填写的 `{PLACEHOLDER}`（账号 ID、网关 ID 或资源名称）。只能在它们自家应用中登录的订阅（GitHub Copilot、ChatGPT/Codex、Radius）不包括在内。

**模型菜单** 顶部有一个 **最近使用** 分组：最近回答过你的 5 个模型（仅仅选择不算；`settings.json` 中的 `recentModels`）。当需要滚动浏览的模型超过 6 个时才显示，筛选时会隐藏，所以搜索结果中每个模型只出现一次。**Auto Router**（`router:auto`，CLI 中为 `--model router:auto`）会根据每一轮的需要选择模型：图片或视频、工具和编程、消息长度、简短的问题，以及你离线时的本地 Ollama 模型；一轮中后续的工具调用会留在开启这一轮的模型上。你自己的规则放在 `virtualModels` 中（`lib/router.js`）。模型按钮会显示 Auto 把上一轮发给了谁（`→ <model>`），它的提示会说明原因。最近使用的模型旁边的 x 会把它移出列表，**清除**会清空列表。每个未固定的模型都有一个普通的图钉按钮，像聊天一样，指针移到它那一行时就会出现：点击它会把模型固定在顶部（`pinnedModels`），右键点击也可以。**已置顶** 下的实心图钉会取消固定。每次打开菜单时，各个窗口都会重新读取这两个列表，所以在另一个窗口用过的模型也会出现在这里。

<a id="model-servers-and-prices"></a>

## 模型服务器与价格

全都在 设置 → 模型和密钥 中。这里没有任何东西会自行下载。

- **这台电脑上的模型服务器**（`lib/localengines.js`，**这台电脑上的模型服务器…**）。除了 Ollama，LM Studio（端口 1234）、llama.cpp 的 `llama-server` 和 `llama serve` 路由器（8080、9931）以及 vLLM（8000）都能在它们常用的端口上被找到，**添加服务器** 则可以按地址添加这台电脑上任何其他兼容 OpenAI 的服务器。只会尝试这台电脑自己的地址（127.0.0.1、localhost、::1）；不会扫描网络上的任何东西。它们的模型会连同上下文窗口和能力显示在模型菜单中，服务器支持时，**加载** / **卸载** 可用。`GET /api/local-engines`、`POST /api/local-engines/load` 和 `/unload`。也会找到 Strata，**这台电脑上的 Strata** 会列出可添加的已保存配置。勾选了 **打开 Comedy Harness 时启动** 的服务器，会像 Ollama 一样在应用打开且其端口无人应答时自动启动，并在应用关闭后 5 秒内停止（只停止 Comedy Harness 启动的，包括 Ollama；你自己启动的服务器保持不变）：Strata 通过 `strata runtime start --profile <profile>`，LM Studio 通过 `lms server start`，其他服务器则用启动它的命令（或添加时输入的启动命令）（`lib/serverstart.js`）。**停止** 会结束正在运行或仍在启动的服务器，并释放它占用的内存：Strata 和 LM Studio 使用它们自己的命令（LM Studio 的窗口保持打开），其他服务器则结束其端口上的程序以及它启动的一切。位于 Docker、WSL 中或 SSH 另一端的服务器不会被动，应用会告诉你在哪里停止它（`lib/serverstop.js`、`POST /api/local-engines/stop`）。每个服务器以运行它的应用命名（Strata、Jan、KoboldCpp、LM Studio 等），根据其端口上的程序以及启动该程序的程序识别，内部的引擎（llama.cpp、vLLM）显示在名称下方（`lib/serverapps.js`）。在终端中，`comedy models servers` 可列出和保存它们，`comedy models start <name>` 启动已保存的服务器并让它一直运行，直到你按下 Enter（或只要应用开着），`comedy models stop <name>` 则停止它。
- **登录提供商**（`lib/provideroauth.js`，**登录提供商…**；终端聊天中是 `/login` 和 `/logout`）。适用于提供 OAuth 登录（代替 API 密钥，或与之并存）的提供商。Comedy Harness 没有自己的 OAuth 应用：你需要在提供商那里注册一个，并填入它的客户端 ID、地址和作用域。登录在你的浏览器中完成（PKCE），或者用一个你在提供商页面上输入的代码完成；令牌会加密保存在 `settings.json` 中，并自动续期。
- **价格与支出…**（`lib/modelcatalog.js`）。**从 models.dev 保持模型信息最新**（默认开启；应用在启动时会请求它，所以单独的服务器绝不会为此联网）最多每天一次，从 models.dev 读取上下文窗口、每百万令牌的价格和新模型，并保存在 `models-catalog.json` 中；这个版本内置的列表是后备，离线时也一样，而你自己的 `modelPricing` 优先。当提供商不报告费用时，`/cost` 会用这些价格做估算。支出上限也在同一个窗口里。

<a id="thinking-effort-for-cloud-models"></a>

## 云端模型的思考强度

- **思考强度**（模型菜单中的关、自动、低、中、高，或 `/think`）现在对会思考的云端模型也有效，而不只是本地模型：Anthropic 得到一个思考预算（它的思考内容会随每条回复送回去，这是 API 在使用工具期间所要求的），Responses API 用 `reasoning.effort`，OpenRouter 用它的 `reasoning` 设置，Gemini 和其他 Chat Completions 提供商用 `reasoning_effort`（关闭会在提供商允许的地方把思考关掉）。拒绝这个设置的模型会在不带它的情况下被重新询问，然后菜单会说明它没有思考控制。标题和摘要使用提供商的默认值。
- 传输格式在 `public/wire.js` 中，应用和 CLI 共用。

<a id="context-window-for-local-models-follows-this-pc"></a>

## 本地模型的上下文窗口会跟随这台电脑

Ollama 会根据 GPU 的内存选一个默认窗口（低于 24 GiB 时为 4k），Ollama 应用里有一个滑块可以调整它。Comedy Harness 是去问 Ollama，而不是照抄这个数字，因为它对代理工作来说太小了（一轮开始时就接近 5k）：`lib/ollamactx.js` 会读取每个模型自己的上限和大小（`/api/show`、`/api/tags`）、上下文中每个令牌在它的 KV 缓存里占多少（gemma4:e4b 是 16 KiB，与 Ollama 记录的大小一致），以及 Ollama 检测到的 GPU（它的服务器日志；`nvidia-smi` 作为后备）。能放进 GPU 并且还有富余的模型，会得到能放得下的窗口（最高到它自己的上限，最大 256k）；占满 GPU 的模型本来就会部分跑在 CPU 上，会得到内存能放下的大小，最大 32k；永远不会低于 16k。在 Ollama 自己的设置中设置了更大的数字时，会遵循它。窗口仍然会随着聊天增长，起点是设置中的滑块。设置 → 模型和密钥 会显示 GPU、内存和每个模型的窗口；`GET /api/ollama/limits` 有这些数字。在 6 GiB 的笔记本 GPU 上，这会给每个已安装的模型 32k（和以前一样），并且现在会遵守各个模型自己的上限。

<a id="tool-calling-with-local-models"></a>

## 本地模型的工具调用

为什么有些本地模型在被要求“build me an app”时，回答的是一份教程，而不是使用它们的工具，以及 Comedy Harness 现在对此做了什么。我们用 Reverse Engineer Anything 阅读了 OpenCode Desktop 的代理代码：REA 打开了 `opencode-cli.exe`，从它的 `.bun` 段中取出了打包的 JavaScript，并用 REA 的 JavaScript 分析器绘出了各个模块。我们还捕获了 Comedy Harness 自己的请求，并把它们重放给这些模型，以测试每一个想法。

- **给本地模型的简短提示。** OpenCode 的系统提示由一段简短的基础内容，加上它提供的每个工具各一行指导构成。Comedy Harness 过去在每个代理回合都会给本地模型发送大约 12 KB 的规则（语气标签、文字游戏、笑话、回答风格……）。把它重放给 qwen2.5-coder:7b，四次里有四次得到的是教程。换成简短的代理提示就得到了工具调用，在应用中，同一个模型随后写出了文件并运行了它们。现在，代理、目标、强化和计划模式中的本地模型使用这份简短的提示。需要这些指南的回合（语气标签、双关、笑话）它们会回来，隐藏插件的说明仍然放在每条消息旁边。
- **给每个模型的小型初始工具集**（自 2026-11-20 起，见下文“按需加载的工具和指南”）：日常工具直接加载，其余的在模型按名称调用它们或用 `find_tool` 找到它们时加载。较早的聊天由框架自己去查。
- **上下文窗口随提示增长。** 当提示超出 `num_ctx` 时，Ollama 会悄悄丢掉提示的开头，而开头正是说明和工具所在的地方。一个代理回合一开始就接近 5k 令牌，所以以前固定的 8k 在写几个文件之后就满了。现在窗口以 8k 为步长增长，直到模型支持的上限（像 OpenCode 一样从 Ollama 读取）和 32k，或者设置要求的更多。它在一个聊天中永远不会缩小，因为每次改变都会重新加载模型。令牌用量表显示的是真实的上限。
- **工具调用修复**（OpenCode 的带类型、可重试的工具错误），在 `public/toolrepair.js` 中：
  - 使用其他框架的名称（`bash`、`read`、`write`、`edit`、`grep`、`ls`……）或参数名（`filePath`、`oldString`、`cmd`）的调用，会被映射到 Comedy Harness 的工具，以文本形式发送的数字或布尔值也会被修正。
  - 仍然不对的内容会作为模型可以修正的错误送回去：“Tool 'x' not found. Available tools: …”或“Invalid parameters for tool 'x': missing …”。
  - 以文本形式写出的工具调用（回复里的 JSON）也会用这些名称识别出来。
- **重复防护**（OpenCode 的“doom loop”检查）：与刚刚失败的调用完全相同的重复调用不会再运行。模型会得到之前的错误，并被告知要改变点什么。修复了某个文件之后再次运行同一个命令是另一次调用，会运行。
- **重复提醒**（DeepSeek Harness 的）：刚刚成功的同一个调用，连续再次发起时，会得到一条提醒，让它使用已有的结果；只读调用不会运行第三次。
- **以文本形式写出的调用** 会被运行：回复里的 JSON 工具调用，或者单独的 `find_guide honest-testing` / `read_file(calc.js)`（仅限查询类工具，所以一句话绝不会被当作命令运行）。这在 CLI 中同样有效。

终端 CLI 做的事情相同：按提示调整的窗口、工具修复、重复防护，以及给本地模型的简短提示。

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## 小型模型：稳健的调用、不跑题、诚实地收尾

4B–8B 的模型（gemma4:e4b、qwen2.5-coder:7b）会在哪里出错，以及框架针对每个模型做了什么（`public/toolrepair.js`、`public/steer.js`、`lib/shellfix.js`）：

- **损坏的工具调用会被修复，而不是失败。** 在解析之前：结尾的逗号、注释、单引号、没有加引号的键、`True`/`None`、字符串中的原始换行、只有单个反斜杠的 Windows 路径、字符串内未转义的引号，以及缺失的结尾引号和括号。类型也会被修正：`"a.js, b.js"` 变成列表，一列行变成文本，作为对象发送的 `package.json` 会写成 JSON，`"12-14"` 变成 12，单独的一处编辑变成只有一项的列表。以文本形式写出的调用会运行（JSON、`find_guide good-ui`、`[read_file utils.js]`、``run_command `node main.js` ``）。如果仍然无法运行，错误是带有确切调用的一行：`Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`。
- **电脑的实际情况。** `run_command` 使用没有 `&&` 的 Windows PowerShell 5.1；`&&`、`||`、`ls -la`、`rm -rf`、`mkdir -p`、`touch`、`export X=1`、`X=1 cmd`、`2>/dev/null`、`| head`、`| grep` 都会被改写（结果会说明它是怎么运行的）。提示会点明装了什么（Node、npm、git；没有 Python）。缺少软件包时，会得到一个明确的下一步（“install chalk; the user is asked first; then run it again”），缺少本地文件和缺少软件包会被区分开，Windows 的“Python was not found”应用商店提示也会得到解释。不存在的路径会得到“Did you mean src/utils.js?”。
- **工作记忆与草稿区。** 用户的任务、这一轮已经做了什么、还有什么没做，会固定放在每个请求最后一个工具结果之后，因为近的位置更有帮助。较早的长工具结果变成单行路标（`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`），最近的几个（本地模型 4 个，云端模型 10 个）保持完整，在之后的编辑之前读取的文件会被标记为过期。屏幕上的聊天保留所有内容。
- **循环在运行之前就被拦住。** 在这一轮中已经失败过的完全相同的调用，会得到 `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` 换种说法的同一次尝试（同样的 `old_string`、同样的命令）在失败两次之后就会被拦住，连续三次失败会得到“stop guessing, inspect first”。一次成功的编辑或命令会清除这一状态，所以修复之后再次运行测试总是可以的。
- **换一种方法。** 每个 AI 都被告知：当某种做法在认真尝试之后仍然失败或结果不对（一再出现的错误，或者检查后发现不对的结果）时，就停止重复它，换成更可靠的做法，并用一行说明原因。例如，SVG 渐变或滤镜渲染不出来的图片，会用 HTML/CSS 重做。这条规则的简短版本会发给小型本地模型（`public/textrules.js` 中的 `SWITCH_RULE`）。应用和 CLI。
- **强制使用工具模式。** 在工作尚未完成时，没有工具调用的回复会得到一条 SYSTEM 提示，而不是结束这一轮：宣布了却没有执行的步骤（“I will now run the tests”）、写给用户看的命令、出错后的道歉、任务列表中未完成的步骤、刚失败的运行之后的“all tests pass”，或者以文本形式写出的编造的工具结果。这样的提示最多三次，每一轮总共六次。
- **在“完成”之前检查。** 当代码有更改时，框架会查找项目中是否还有被改名的函数仍在用旧名称（`main.js:1: const { getTotal } = …`），并要求更新这些地方；自上次更改以来什么都没运行过时，会要求运行项目的检查（`npm test`、`node main.js`、`python -m pytest`）。如果提示用完之后工作仍然有问题，回复会以一条朴素的说明结尾：“Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1.”
- **安装通过下载守卫，而不是聊天。** 守卫开启时（默认），每个模型都被告知在任务需要时直接运行安装命令：Comedy Harness 会停下来，带着确切的命令询问用户，如果回答“否”，模型就停下并说明缺了什么。（当它同时也被告知要“先问一下”时，gemma4:e4b 会在聊天里问一次然后停下，同一次下载问了两遍。）守卫关闭时，模型用 `ask_user` 先问。
- **不会靠删掉功能来作弊。** 一个只支持 ES 模块的软件包被 `require()` 加载（chalk 6：`chalk.green is not a function`），会得到确切的修复方法（`require('chalk').default`），以及“do not remove the code that uses it”。如果一次编辑让以前用到的导入软件包变得没人使用，它的结果里会这样说明（“chalk is still imported but no longer used… put it back and fix the real cause”）。
- **缩进。** `read_file` 在每一行前面打印 `    7  `，小型模型会把这些空格当作缩进。编辑会让每一行回到文件自己的缩进（逐行处理，即使模型把整块代码拍平了），按行范围的编辑也一样。
- 当模型把框架自己的说明原样抄回来时，回复会被清理掉这些说明。
- **你点名的文件就是你的文件。** 点名了工作文件夹中某个文件的消息（`fix math.js`），会得到一条说明，写明它在哪里、它是项目里的一个文件而不是库、软件包或网站，并让它去读；用来在网上搜索未知词语的查询会跳过它。gemma4:e4b 曾经去网上搜索名为“math.js”的库，而不是打开项目里的 `math.js`。应用和 CLI。
- **把文件模式当作搜索内容。** 以 `*.js`（或 `**/*.ts`）作为模式的 `search_files` 会按名称列出这些文件；以前它会在文件里查找文本“*.js”，有一个自动化在 `math.js` 旁边报告了“no .js files”。带有文件夹部分的通配符（`src/*.ts`、`**/*.ts`）现在在 Windows 上也能匹配了。
- 固定在助手工具结果下面的任务说明只引用它简报的第一行：在一个只有一行的文件之后整段引用时，审查助手的检查清单曾被当成了这个文件的内容。

---

← [代理与模式](agents.md) · [所有页面](README.md) · [内置工具](tools.md) →
