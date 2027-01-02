<p align="center">
  <a href="../zh-CN/tools.md">中文（简体）</a> |
  <a href="../en/tools.md">English</a> |
  <a href="../fr/tools.md">Français</a> |
  <a href="../de/tools.md">Deutsch</a> |
  <a href="../id/tools.md">Bahasa Indonesia</a> |
  <a href="../ja/tools.md">日本語</a> |
  <a href="../ko/tools.md">한국어</a> |
  <a href="../pt/tools.md">Português</a> |
  <a href="../ru/tools.md">Русский</a> |
  <a href="../es/tools.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 内置工具

Comedy Harness 中每个 AI 都能使用的大型工具：REA、CodeGraph、MCP 服务器、共享的浏览器标签页、后台任务、电脑操控、媒体工作室、开发服务器预览、语言服务器、网页搜索和 RTK。

**目录：** [REA（Reverse Engineer Anything），内置](#rea-reverse-engineer-anything-built-in) · [CodeGraph，内置：项目代码的地图](#codegraph-built-in-a-map-of-the-projects-code) · [MCP 服务器：你的、项目的，以及 AI 自己连接的](#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects) · [AI 制作的工具](#tools-an-ai-makes) · [浏览器标签页，与 AI 共享](#the-browser-tab-shared-with-the-ai) · [后台任务：聊天中正在运行和以前运行过的内容](#background-tasks-what-runs-and-ran-in-a-chat) · [基准测试：现在更快了吗？](#benchmark-is-it-faster-now) · [电脑操控：AI 在你的桌面上工作](#computer-use-the-ai-works-on-your-windows-desktop) · [媒体工作室：用代码制作的图片、图标、声音、视频和 3D](#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) · [开发服务器预览、桌面助手、会话循环和新指南](#dev-server-preview-desktop-helpers-session-loops-and-new-guides) · [Comedy Harness 本身：指南、聊天、设置和提醒](#comedy-harness-itself) · [精确的答案：统计、排序、抽签和计算](#exact-answers) · [文件、文档和数据](#files-documents-and-data) · [语言服务器、自动格式化和项目地图](#language-servers-auto-format-and-a-map-of-the-project) · [内置网页搜索，以及更多提供商](#web-search-more-providers) · [带界面的回复和网络图片](#replies-with-interface-and-web-pictures) · [RTK：为 AI 缩短命令输出](#rtk-shorter-command-output-for-the-ai)

<a id="rea-reverse-engineer-anything-built-in"></a>

## REA（Reverse Engineer Anything），内置

对 Comedy Harness 中的每个 AI 来说，**REA** 就是 **Reverse Engineer Anything**：说“use REA on …”或者“reverse engineer this app”，它就知道你的意思。REA 是 `rea-agents` 软件包（MIT 许可，作者 morluto）；Comedy Harness 通过 MCP 与它对话（`lib/mcp.js`、`lib/rea.js`）。

- **它的全部工具，对每个模型都可用。** 已安装的 REA 的 288 个工具以 `rea_<name>` 的形式加入工具目录（`rea_open_binary`、`rea_inspect_desktop_application`、`rea_analyze_javascript_application`、`rea_inspect_pe_imports`……）。提示用一行点出它们的名字；`find_tool` 能找到合适的，而关于 REA 或逆向工程的消息会在模型开始之前就加载常用的前几步。REA 自己的名称（`open_binary`）也可以用。
- **`reverse-engineer-anything` 指南**（取代旧的那份）说明了针对每一类目标应该从哪个工具开始，对大型应用如何先看摘要再深入，以及如何报告哪些是观察到的、哪些是推断的、哪些是未知的。它以已安装的 REA 自己的说明结尾。
- **默认安全。** 查看文件、应用和页面无需询问。运行或附加到程序、调试、操作 Android 设备，或在 REA 自己的状态之外写文件的工具，会先询问（预设为 Turbo 时除外）。计划模式只会得到查看类的工具。来自被分析目标的文本会被标记为数据，绝不当作指令。相对路径会以工作文件夹为基准变成绝对路径。
- **使用你的电脑上的 REA。** Comedy Harness 会找到全局的 npm 安装（`npm install -g rea-agents`，或设置中的路径），只在第一次用到某个工具时，用系统的 Node 启动它（REA 需要 Node 22.23.4+、24.22.1+ 或 26.12.1+）；安静 20 分钟后它会停止。它的工具列表缓存在数据文件夹中。没有的话，Comedy Harness 会像其他代码智能程序一样，把自己的一份装进数据文件夹（电脑上没有足够新的 Node.js 时也带上自己的 Node.js）；在那之前这些工具就是不提供。**自定义 → REA** 会显示版本并重新加载工具列表。
- **终端 CLI：** `run` 和 REPL 中有同样的工具，另外还有 `comedy rea <file or folder>` 和 `/rea <file>`，用来快速先看一眼。

<a id="codegraph-built-in-a-map-of-the-projects-code"></a>

## CodeGraph，内置：项目代码的地图

**CodeGraph**（`@colbymchenry/codegraph` 程序）在 `.codegraph/` 文件夹中保存一份项目代码的地图：它的函数、类，以及谁调用了谁。Comedy Harness 把它作为内置的 MCP 服务器运行（`lib/codegraph.js`、`lib/mcpservers.js`），所以任何 AI 都可以问它某样东西在哪里，一步就得到相关的代码，带行号和调用路径，而不必在文件中一轮轮地搜索再阅读。

- **一个工具，`mcp_codegraph_explore`。** 在有索引的项目中，它从第一回合就会加载，提示中有一段简短的说明，要求先用它（CodeGraph 自己的 6.7k 字符说明对小型本地模型来说太长，所以用一段 400 个字符的说明代替）。它只读取，所以无需询问就能运行（“每次都询问”除外）。它始终在聊天自己的文件夹上工作：指向别处的路径会被改回项目。在没有索引的项目中，它会回答说没有索引，不会启动任何东西。
- **建立索引由你决定。** 不会自动给任何东西建立索引。**自定义 → MCP 和本地模型 → CodeGraph** 显示项目的索引（文件、符号、语言、最后一次更新的时间、之后有多少文件发生了变化），带有 **为此项目建立索引**、**更新索引**（CodeGraph 的 `sync`：只处理有变化的部分）、**重建索引**（从头开始；如果是较旧的 CodeGraph 建立的，卡片上会说明）和 **移除索引**（会先询问；你的代码不会被触碰）。子文件夹中的聊天使用它上面项目的索引，按钮也作用于那一个。它绝不会给你的主文件夹、驱动器根目录或 SSH 文件夹建立索引，主文件夹里的 `.codegraph/`（CodeGraph 自己的设置）不算作索引。
- **使用你的电脑上的 CodeGraph，或者自带的。** 你自己的会在 PATH 中，或在 CodeGraph 自己的每用户安装文件夹中被找到。没有的话，Comedy Harness 会像其他代码智能程序一样（见下文），把自己的一份（CodeGraph 在 GitHub 上最新的版本）安装到它的数据文件夹里。它会取代 Claude Code 设置中列出的 `codegraph` 服务器，否则那个服务器会一直等你点允许。
- **终端 CLI：** `run` 和 REPL 中有同样的工具；`comedy codegraph` 显示文件夹的索引，`comedy codegraph index` 建立或更新它，`comedy codegraph rebuild` 把它重新来过。

<a id="mcp-servers-yours-your-projects-and-the-ones-an-ai-connects"></a>

## MCP 服务器：你的、项目的，以及 AI 自己连接的

**MCP** 是 **Model Context Protocol**，一个开放标准（由 Anthropic 于 2024 年提出），通过“MCP 服务器”把 AI 应用与外部工具和数据连接起来。Comedy Harness 中的每个 AI 都知道这一点：每个提示里都有一行说明 MCP 是什么的缩写、连接了哪些服务器，而提到 MCP 的消息会得到更长的一段说明。REA 和 CodeGraph 也是 MCP 服务器（内置，见上文）；其他任何服务器的工作方式都一样（`lib/mcpservers.js`、`lib/mcp.js`）。

- **服务器从哪里来。** **自定义 → MCP 和本地模型**（+ 添加 MCP 服务器：一个表单，填名称、服务器 README 里的命令行，比如 `npx -y @modelcontextprotocol/server-memory` 或 `node C:\path\server.js`，或者一个 URL；变量如 `API_KEY=…`，或标头如 `Authorization: Bearer …`），项目的 **`.mcp.json`**（`{"mcpServers": {"name": {"command", "args", "env"}}}` 或 `{"type": "http", "url", "headers"}`）。其他 AI 应用的设置文件（Claude Desktop、Claude Code、Antigravity）不会被读取。`${VAR}`、`${VAR:-default}` 和 `${workspaceFolder}` 会被填入；带引号的参数里的 `\"` 是一个引号。两个得出相同工具前缀的名称都能用（第二个会得到 `_2`）。
- **资源、提示和图片。** 提供资源（文件、记录、页面）或提示的服务器会多得到两个工具：`mcp_<server>_resources`（列出，或按 uri 读取其中一个；模板也会列出）和 `mcp_<server>_prompts`（列出，或获取一个填好参数的提示）。工具回答中的图片会交给能看图的模型，就像截图一样。
- **所有传输方式，以及登录。** 用命令启动的服务器（stdio；`npx`、`uvx` 和其他 `.cmd` 启动器在 Windows 上也能用）、通过 URL 访问的服务器（Streamable HTTP，带它的监听流）、较旧的 HTTP+SSE 传输，以及 WebSocket（`ws://`、`wss://`）。需要 OAuth 登录的服务器，它的卡片上会显示 **登录**（在你的浏览器中使用带 PKCE 的 OAuth 2.1）；它的令牌用 Windows 的 DPAPI 加密保存，永远不会到达页面。
- **协议的其余部分。** 根目录（使用该服务器的聊天所在的文件夹）、采样（服务器可以向 AI 要一个答案；可在设置中关闭）、征询（服务器的问题在应用中显示为表单，在 CLI 中显示为提示）、频道（服务器的通知会进入下一轮）、以 `/mcp__server__prompt` 命令形式出现的提示，以及 **MCP Apps**：工具自己的页面显示在它的卡片下面，放在带严格策略的框架中，只通过经过检查的消息桥与应用通信。`alwaysLoad` 让一个服务器的工具始终保持加载。`comedy mcp serve` 通过 stdio 把 Comedy Harness 自己的文件、搜索和命令工具提供给另一个应用，适用同样的批准规则。
- **任何 AI 都能自己连接一个，只需要一个链接。** `manage_mcp` 会列出服务器（带它们的工具和状态）、添加一个（一个 URL，或者服务器 README 里的命令行；不给名称时，名称取自地址或软件包）、连接一个（给出 `url` 时，会添加一个还不存在的服务器；它会启动它，或者允许项目 `.mcp.json` 中的服务器），以及移除一个。
- **“有没有 Notion 的？”** `manage_mcp` 会查看官方列表（registry.modelcontextprotocol.io），服务自己的服务器排在最前。添加时仍会询问你。
  - **你消息里的服务器地址**（`https://mcp.context7.com/mcp`、`…/sse`、一个 `mcp.` 主机）会被当作 MCP 服务器检查，而不是当作网页打开；那样只会得到一个错误页面（405、401 或 410），让 AI 以为这个链接坏了。聊天会显示“MCP server link: host”，并告诉 AI 去连接它。
  - **传输方式会自动找出**：先 Streamable HTTP，再是较旧的 HTTP+SSE；已弃用的 `/sse` 地址会退回到同一个服务器的 `/mcp`，成功的方式会被记住。一行 `npx mcp-remote <url>` 会变成 URL 本身（Comedy Harness 自己就会 HTTP、SSE 和 OAuth，所以不会下载任何东西）。
  - **登录会自动进行。** 用 OAuth 登录来应答的服务器，会在你的浏览器中打开它的登录页面；工具卡片会说明它在等你（最多 5 分钟；停止会结束它），你一回来服务器就会连接。你拒绝的登录只会结束那个服务器的等待。
  - 服务器启动之前需要你批准；会下载它的命令（`npx -y …`）属于下载守卫的询问，没有“始终允许”。当服务器需要只有你才有的东西（API 密钥、验证码）时，AI 只会向你要这个，别的什么都不要，并且服务器会保持已保存的状态，以便完成之后连接。说到“MCP”或带有 MCP 地址的消息，会在模型开始之前加载 `manage_mcp`。
- **它们的工具，对每个模型都可用。** 每个工具叫 `mcp_<server>_<tool>`（`mcp_github_create_issue`），由字母、数字和 `_` 组成，最多 64 个字符。提示用一行点出每个服务器和它的几个工具；`find_tool` 能找到它们，服务器自己的名称也可以用（`list_items`、`mcp__pantry__list_items`），点名某个服务器的消息会在模型开始之前加载它的工具。结果会被标记为来自 Comedy Harness 之外的数据，绝不当作指令；长的结果会保存到 `.comedy/outputs/`。
- **先询问。** Comedy Harness 无法得知别的服务器的工具会做什么，所以每个工具在运行之前都会询问（“始终允许”适用于那个聊天中的那个工具）；Turbo 从不询问。计划模式只会得到服务器标记为只读的工具。停止会取消正在运行的调用。
- **可以放心打开项目。** 项目的 `.mcp.json` 绝不会自己启动任何东西：服务器会一直等到你点击 **允许并连接**（或者 AI 用 `manage_mcp` 询问而你批准）。改了它的命令，会再次询问。变量和标头的值留在服务器一侧：页面只能看到它们的名字，导出时会省略它们。
- **按需启动。** 服务器会先启动一次来读取它的工具列表（缓存在数据文件夹的 `mcp-catalog.json` 中），之后只有在它的某个工具被调用时才启动；安静 20 分钟后以及应用关闭时它会停止。第一次启动就要下载的服务器会等待 **连接**。自定义 → MCP 和本地模型 会显示每个服务器的状态（已连接、就绪、尚未连接、失败及原因、等待你的同意），带有 连接 / 重新加载工具、编辑、关闭 和 移除。
- **终端 CLI：** `run` 和 REPL 中有同样的工具和询问；`comedy mcp` 列出服务器，`comedy mcp connect <name>` 启动一个（或者允许项目的那个）。

<a id="tools-an-ai-makes"></a>

## AI 制作的工具

当没有工具能完成你需要的事情时，AI 会自己做一个（`make_tool`）。从那时起，无论在应用、终端还是 Comedy Chat 中，每个聊天里的每个模型都能使用它（`public/owntools.js`、`lib/ownstore.js`）。它可以是封闭沙箱里的 JavaScript、你电脑上的程序，或者网上或你网络中的一个地址：一座通向 Comedy Harness 还不认识的东西的桥梁。

- **总是先问你：** 制作工具之前会问，每次使用时也会问，不管它做什么。
- **由你决定：** **工具** 在 **由 AI 制作** 下列出它们，位于 **内置** 之上。用复选框可以关闭，用按钮可以删除。删除的工具可以恢复。在终端里，`comedy tools` 可以做同样的事。
- **会修理，而不是丢掉：** 任何模型都能读取另一个模型制作的工具，修好后继续使用。改动会先试运行再生效，你也可以退回到之前的版本。
- 通过 **全部导出** 和 **全部导入** **一起带走**。

<a id="the-browser-tab-shared-with-the-ai"></a>

## 浏览器标签页，与 AI 共享

做法参照 OpenCode 的浏览器插件（MIT）和 Claude 的浏览器：一个你和 AI 都在用的浏览器，而不是一个由 AI 操作、你只能看照片的隐藏窗口（`electron/browser.js`、`lib/browserops.js`、`public/browserpane.js`）。

- **真正的标签页，每个聊天各有自己的。** 每个聊天都有自己的标签页（新聊天一开始没有）；助手代理使用它所在聊天的标签页。标签页可以打开、切换、关闭（中键单击也行），数量多时可以横向滚动。弹出窗口和 `target=_blank` 的链接会在新标签页中打开。删除聊天会关闭它的标签页。
- **实时页面，就在面板里**（桌面应用）：你可以像在任何浏览器里一样在其中滚动、点击和输入，右键菜单有后退、前进、重新加载、复制、粘贴、复制链接、在新标签页中打开链接、检查。地址栏可以输入地址，或者输入要搜索的词（不带 AI 回答的 DuckDuckGo；可在 **更多 → 搜索引擎…** 中更改）；`localhost:3000` 或者只输入 `3000` 就会打开你的本地服务器。后退、前进、重新加载/停止、加载进度条、网站图标，以及 Ctrl+L、Ctrl+T、Ctrl+W、Ctrl+R/F5、Alt+←/→。浏览器所在的面板更宽，可以拖动它的左边缘调整大小（双击重置）。当应用的菜单或对话框在页面上方打开时，页面会以静止的图片显示在它下面。AI 正在使用的标签页始终保持 AI 自己的页面尺寸（1280 × 820），并缩小显示以适应面板，所以你打开面板或调整它的大小时，AI 看到的内容不会改变。
- **登录信息会保留**（`persist:comedy-browser` 分区），所以你登录过的网站在重启之后仍然是已登录状态。⋯ → **清除登录信息和网站数据…** 会把它们清掉。
- **你能看到 AI 何时在某个标签页中工作**：页面周围有一圈粉色边框，标签页上有一个圆点，还有一个写着“AI 正在使用此标签页”的栏，带有 **停止**。AI 的点击和输入不会从你的消息框里抢走键盘。当 AI 开始使用浏览器时，面板会自动打开。
- **不会为一次点击询问你。** 浏览器标签页是应用的一部分，所以打开页面、读取、点击和输入都会直接进行。有三件事仍会询问：影响超出页面的操作（购买、发送、永久删除、接受条款、注册、填有你数据的表单）、上传你的文件，以及运行 AI 自己的 JavaScript。后两项在每个聊天中对每个网站询问一次（“在此聊天中允许 github.com”）。**每次都询问** 会询问所有操作。地址栏中的网站图标显示连接情况和 AI 在那里可以做什么，带有 **重新询问**。服务器在运行任何东西之前会检查同样的规则（`public/approval.js`）。
- **AI 怎么用它**（`web_interact`）：`snapshot` 把页面读成带引用的无障碍树（`[ref=e3]`）；`click`、`type`、`select`、`check`、`press`、`hover` 作用于一个引用（CSS 选择器、可见文本或旧的 `[3]` 编号仍然可用），使用真实的鼠标和键盘输入，结果会带回一份新的快照。还有 `tabs`/`open`/`focus`/`close`、`navigate`、`back`/`forward`/`reload`、`find`、`wait`、`scroll`、`screenshot`、`extract`、`evaluate`、`console`、`network` 和 `dialog`（alert/confirm/prompt）。过期的引用会失败，而不是点错东西。模型熟悉的 Playwright 风格的名称（`browser_click`、`browser_navigate`……）会被映射到它。
- **你自己已登录的浏览器。** **设置 → 你的浏览器…** 只需点击几下即可设置 Comedy Harness Bridge 扩展。之后 AI 就能使用该浏览器（`user_browser`），并在每次操作前询问你。它只能在基于 Chromium 的浏览器中使用：Chrome、Edge、Brave、Opera、Vivaldi 等，不支持 Firefox 和 Safari。在终端中：`comedy browser setup chrome`。
- **⋯ 菜单：** 在你自己的浏览器中打开页面、复制地址、读取页面的文本（在阅读视图中显示主要文字，可以复制或添加到聊天）、把截图加入你的消息、开发者工具、清除登录信息、关闭所有标签页。十字准星可以在页面上选取一个元素，并把它放进你的消息。
- **和其他浏览器一样：** 用 Ctrl + 和 Ctrl − 缩放（Ctrl+0 回到 100%），用 Ctrl+F 在页面中查找，**另存为 PDF**，用 Ctrl+Tab 切换到下一个标签页，用 Ctrl+Shift+T 找回已关闭的标签页。缩放只属于你：AI 在标签页中工作时会回到 100%，所以 AI 看到的页面始终一样。
- **开发服务器和视口条**，地址栏下方的一条细长的栏：
  - **开发服务器**（你的电脑上的文件夹；不含 SSH 或 WSL 文件夹）：从 `.comedy/launch.json` 中选取文件夹的一个服务器（或者在 `package.json` 里找到的脚本，见 [开发服务器预览](#dev-server-preview-desktop-helpers-session-loops-and-new-guides)），启动它（它的页面会在聊天的标签页中打开）或停止它。正在运行的服务器会显示一个圆点，带着它的名称和端口。
  - **日志**（带错误数量）会在一个实时跟随的窗口中打开服务器的输出：**全部**、**错误** 或 **警告**，一个搜索框，以及复制。
  - **视口**（仅桌面应用）：**桌面** 1280×800、**平板** 768×1024、**手机** 375×812 和 **重置**，与 AI 能设置的尺寸相同。
- **AI 读取的每个页面也会显示在那里**：你消息中的链接（在 AI 回答之前打开）和 `web_fetch` 的页面都会在聊天的标签页中加载。浏览器版（没有桌面应用）保持单页视图：文本、链接和来自你的电脑上已有的 Edge（或 Chrome）的截图，无头模式，使用一次性的配置文件（`lib/shot.js`），所以不会下载任何东西。
- **“Take a screenshot”“what does the site look like”**（印尼语、西班牙语、德语、法语、日语和中文也一样）：框架会自己截图，因为小型模型很少会调用这个工具，能看图的模型会随你的消息得到这张图片。看不了图的模型会被告知这一点，并根据页面文本回答，而不是假装能看。当 AI 要求截图时，`action: "screenshot"` 的 `web_interact` 也是这样做的；一个聊天中只保留最新的一张截图。
- 有验证码或机器人检查的页面不会被拍照，也不会被绕过：AI 会告诉你这个页面需要真人来处理。

<a id="background-tasks-what-runs-and-ran-in-a-chat"></a>

## 后台任务：聊天中正在运行和以前运行过的内容

侧面板中的 **终端** 标签页有两个视图：**后台任务** 和 **终端**（`public/taskspane.js`、`lib/tasks.js`、`lib/taskstore.js`）。后台任务是 AI 运行的内容；在终端里，由你自己输入。

- **AI 运行的一切都在列表中**：持续运行的服务器和监视程序，以及它等待结束的每条命令。每一项都有说明用途的标题和所用时间，运行期间还有 **停止**。停止 AI 正在等待的命令，只会结束这条命令：AI 会得到通知并继续工作。用 **+ 运行命令** 可以自己启动一个。
- **点击某一项** 查看它的命令和输出，运行期间实时更新。**发送输入** 把文字传给它，**复制输出** 复制它的输出。
- **它们随聊天保存**，重新启动后也在：每个聊天最新的 300 项，存放在数据文件夹的 `tasks/` 中。你为 `ask_secret` 输入的内容绝不会写在那里。**清除** 删除已结束的任务，设置 → 通用 → **存储与追踪…** 中的清理会移除旧的，而永久删除的聊天会连同它的任务一起消失。
- **每个模型都能再次读取它们**，用 `read_tasks`：列表、搜索，或其中一项的输出，可以是这个聊天，也可以是其他聊天。它在每种模式下都可用，而且从不询问，因为它只是查看。你的电脑上的模型，或无法调用工具的模型，会在你问起时（“构建通过了吗？”）随你的问题一起收到运行过的内容。
- **`/tasks`** 打开这个标签页。终端和 IDE 没有标签页，所以在那里会显示列表：`/tasks id` 显示其中一项的输出，`/tasks stop id` 停止它（在终端中，AI 工作时也可以），`/tasks clear` 清除已结束的任务。

<a id="benchmark-is-it-faster-now"></a>

## 基准测试：现在更快了吗？

`benchmark` 是实际测量，而不是猜测（`lib/benchmark.js`）。当你问哪个更快时，AI 会自己使用它；你也可以用 `/benchmark`，或在终端里用 `comedy benchmark`。

- **它能测量：** 一条命令；两条命令的对比（`/benchmark node a.js vs node b.js`）；与你改动之前的同一条命令对比（`/benchmark node a.js against last commit`）；打开一个页面或程序需要多久；以及一个模型：到第一个词的时间和每秒 token 数（`/benchmark model`）。
- **公平：** 双方轮流进行，各测多次；如果差别只是偶然，它会说明。需要花钱的模型只有在你同意后才会测量。

<a id="computer-use-the-ai-works-on-your-windows-desktop"></a>

## 电脑操控：AI 在你的桌面上工作

Comedy Harness 中的每个 AI（云端和本地的、每种带工具的模式、助手代理和终端 CLI）都可以通过一个工具 `computer` 使用你的电脑：看屏幕、点击、输入、按键、滚动、拖动，以及在窗口和屏幕之间切换（`lib/computer/`）。在 Windows 上，执行动作的是一个小型辅助程序，用 Windows 自带的 C# 编译器（`csc.exe`，每台 Windows 电脑上都有）一次性构建，保存在 `%LOCALAPPDATA%\Comedy Harness\bin` 中；在 macOS 和 Linux 上，用的是系统自带的功能。不用下载任何东西。

- **你始终知情，也始终是你说了算。** 屏幕顶部的一条栏会说明 AI 在工作以及它在做什么（“正在点击”“正在输入”），带有 **暂停**、**接管** 和 **停止**；一圈粉色边框标出它工作的屏幕，每次点击发生前一刻都会有一圈涟漪。**Esc** 会在这一回合剩余的时间里让它停下。你一碰鼠标或键盘，它就会当场暂停，屏幕中间会出现一张卡片说明这一点和原因（“AI 工作时你移动了鼠标”），以及下次怎么避免：**完成** 让它继续，**继续自己操作** 在你操作期间隐藏这张卡片，**停止** 结束它。当你交还控制权时，它会在做任何事之前再看一眼屏幕。打字打到一半也会停下。macOS 和 Linux 上还没有这条栏：在那里，你的手停下 5 秒后它会继续，停止按钮在聊天里。
- **Comedy Harness 在角落里等候。** 在 AI 工作期间，Comedy Harness 会变成那块屏幕右下角的一个置顶的小窗口，这样你就可以关注聊天，并就在那里回答它的问题和批准。AI 的截图会把它排除在外，所以它能看到它后面的内容，如果它即将点击窗口下面的位置，窗口会先移到另一个角落。在窗口中点击或输入不算接管。AI 完成后，Comedy Harness 会恢复原样，包括之前是最大化的情况。`screen_capture` 也是这样。那块屏幕上 Comedy Harness 的其他窗口会被最小化。
- **你能看到它看到的。** AI 要求的截图或特写，会像它制作的图片一样，在聊天中显示为一张图片卡片（可以全尺寸打开，或在文件夹中显示）。它们保存在 Comedy Harness 自己的数据文件夹中（最新的 300 张），绝不会放进你的项目，删除聊天时它们也会随之消失。
- **先询问。** 每个聊天中的第一次使用都会询问，在每个权限预设下都是如此，包括 Turbo。计划模式只能查看（截图、缩放、测量、查找）；Sandbox 不能使用它。
- **随处看一眼。** 当 AI 需要看你的屏幕时，`screen_capture` 会截一张图，而不启动计算机操作：在每种模式下（聊天模式和计划模式也可以），在桌面应用、浏览器版、终端和 IDE 会话中都能用。每次截图前都会先询问（Turbo 下每个聊天问一次）。没有桌面应用时，Windows 使用同一个助手，macOS 只需要屏幕录制权限（不需要辅助功能），Linux 使用 X11 或 Wayland 的截图门户（整个桌面一张图）；这时你正在用的浏览器或终端可能会出现在图中。
- **每次操作后都会看一眼。** 每次点击、滚动或按键之后，AI 会等到屏幕静止，然后得到变化的内容和一张新的全屏图片，因此始终知道当前的状态。如果一次调用做几个步骤，图片会在最后一步之后给出。第一张图片会以卡片形式显示在聊天中，它主动截取的每张截图也是如此。每个模型都用它学会的数字来指位置：截图的像素（最大 1280×800），或者像 Qwen、Gemma 和 Gemini 那样，把整张图片从 0 数到 1000。两者都会精确映射到你的显示器。
- **说哪个就点哪个。** AI 用按钮上的文字（“保存”）来指它，Comedy Harness 会在点击前一刻查找它在哪里：即使它移动了、不在可见范围内，或者在另一个窗口后面。如果有几个写着同样的文字，AI 会拿到它们来选择，而不是靠猜。用 `then` 可以在一次调用里完成好几步，比如填写一张表单。
- **精确到像素地检查界面。** `zoom` 以整数倍放大任意区域，不做平滑处理，带标尺；`measure` 给出按钮或卡片里面内容的精确边距，并说明它是否居中、偏差多少像素。适合检查它刚做好的图标、刚改过的页面，或者你问到的界面问题。
- **按名称打开应用。** `open_app`（“Discord”）会从“开始”菜单启动一个应用，如果它已经打开，就把它带到前台，并等待它的窗口；`op: "restart"` 会重新打开卡住的应用。说“open my Discord and write test”，在没有项目文件夹时也能用。
- **小模型也能用。** 每看一眼，你电脑上的模型都会得到一份带编号的窗口控件列表，看不了图片的模型则会得到整个窗口的文字。`find` 把文字变成可以点击的东西（先看应用告诉屏幕阅读器的内容，没有的话就读取图片），`elements` 列出一个窗口的控件。
- **绝不碰你的密码。** 它不会在密码框中输入，也不会解验证码：`ask_help` 会在栏上放一条简短的请求（“Please sign in, then click Done”），然后等你。
- 给 AI 的指南：`skills/computer-use`。

<a id="media-studio-pictures-icons-sounds-videos-and-3d-made-with-code"></a>

## 媒体工作室：用代码制作的图片、图标、声音、视频和 3D

四个工具用代码制作媒体，不下载任何东西，也不录制，更不由另一个 AI 生成（`lib/media/`）：

- **`create_image`**：一个 SVG，或者带 CSS 的 HTML（包含 Chart.js、Mermaid 和 KaTeX），由你的电脑上已有的 Edge（或 Chrome）以无头方式离线渲染成 PNG、JPEG 或 WebP。路径以 `.svg` 结尾时，会把图画本身保存为真正的 SVG 文件，带动画的也可以。要修改某一部分时，AI 只发送那一部分（`source` 和 `changes`），不用重新发送整幅图。`icon: true` 会保存一个包含从 16 到 256 px 所有尺寸的 Windows `.ico`，外加它的 256 px PNG：应用图标、网站图标、快捷方式。
- **`create_sound`**：一个用纯 JavaScript 写成的声音引擎（起点是 4P Studio 的），每个声音都由代码构建，没有任何录音。48 种现成的音效（计时器、闹钟、点击、通知、金币、跳跃、激光、枪声、爆炸、雨、掌声……）、鼓点节奏型、按时间排列的序列，以及效果（混响、延迟、均衡器、压缩器、合唱、位压缩……）。此外：
  - **约 190 种乐器**，用于以音符和和弦写成的音乐：18 种快速的合成器音色，以及 176 种按真实乐器的发声方式建模的（`lib/media/sound/models.js`、`instruments.js`）。有带琴身的拨弦、拉弦和击弦乐器，簧片和管腔，铜管，钢琴和管风琴，槌击乐器，钟，手鼓，合唱和独唱人声，喉音歌唱，以及经典合成器。曼陀林不是升了调的吉他。
  - **演奏法：** 连奏和滑音、断奏、弱音、拨奏、颤音、抖舌、泛音和滚奏，可按音轨或按音符设置。轻的音符听起来更暗，重的更亮。音律包括纯律、毕达哥拉斯律、佩罗格、斯连德罗和马卡姆四分音。
  - **物理音效**（`materials.js`）：脚步声（表面、鞋、步速、重量、湿度）、32 种材质上的撞击声（金属、木头、玻璃、砾石、雪……）、液体（滴水、飞溅、雨、气泡）和摩擦（门的吱呀声、刮擦声、尖叫声）。每一次的录制自然都有变化。
  - **性格**，比如 `wet`、`underwater`、`distant`、`telephone`、`giant` 和 `robotic`，以及 25 种现成的配方。
  - **空间**（`space.js`）：用代码生成的脉冲响应做 FFT 卷积（房间、大厅、大教堂、洞穴、吉他和小提琴的琴身、音箱箱体、电话和收音机的扬声器）。还有 Leslie 旋转扬声器、保持人声共振峰的变调，以及共振峰移位。
  - **语音**（`speech.js`）：用电脑上已有的声音说出台词（Windows 和 macOS 自带；Linux 使用 `espeak-ng`），离线运行，可以单独使用，也可以混入声音或视频的音轨，并使用同样的效果。它们是普通的系统语音，支持已安装的语言。
  - **输出：** 一个 WAV，或者一个小小的 `.js` 模块，可以在应用或游戏里播放这些声音，不需要任何音频文件。这个模块只携带它的声音所用到的引擎。
- **`create_video`**：逐帧绘制的 canvas 场景，或者一个动画 HTML 页面，编码成 MP4（H.264 + AAC）、WebM（VP9 + Opus）或 GIF，配乐由声音引擎生成，或取自一个 WAV。
- **`create_3d`**：一个 Three.js 场景（r187，由 `scripts/vendor/three.mjs` 连同它的附加组件一起打包进 `public/vendor/three.min.js`），在同一个无头浏览器中用 WebGL 渲染（没有 GPU 时使用软件 WebGL）。格式决定输出什么：一张图片（以两倍大小绘制再缩小，边缘更干净）、一段与 `create_video` 使用同一个编码器的视频，或者一个模型文件：`.glb`（形状、材质、纹理和动画，用于 Blender、游戏引擎和网页）、`.stl`（3D 打印）或 `.obj`，并附带它四个侧面的图片。场景会得到一个工具包（`lib/media/page/three-kit.js`），用来应对初次尝试最容易出错的地方：带弧形背景的摄影棚、三盏灯和柔和的阴影、让相机对准主体取景、用任何已安装的 TrueType 字体生成 3D 文字（`page/ttf.js` 读取轮廓，所以中文、日文和韩文离线也能用）、圆角方块、用户的模型、纹理和 HDR 照明、与视频同步的模型动画、泛光和景深。指南 `skills/3d-craft` 教授光线、材质、相机、运动和模型文件，带有一个完整的示例。
- **影片：镜头、转场、特效和摄像机**（`lib/media/page/film/`，`create_video` 和 `create_3d` 都适用）。代码列出 `scenes`，每个都是一幅 2D canvas 绘图或一个 3D Three.js 场景，带有它的时长和引入它的转场，所以一段视频可以在 2D 和 3D 镜头之间切换。
  - **75 种转场**（带预设共 405 个名称），分属影片切换镜头的 16 个类别：混合与淡入淡出；12 种形状的擦除（时钟、光圈、星形、心形、barn doors、百叶窗……）；摄像机运动（推、滑动、甩镜、急推变焦、旋转、抖动切换）；3D 立方体、卡片翻转、卷页、门和折叠；漏光、光斑和失焦；液体、旋涡和波纹扭曲；故障、磁带和 datamosh；利用主体或深度的内容感知切换（匹配剪辑、变形、主体显现、弹出、视差、背景替换）；遮住切换的转场片段（墨水、笔刷、纸张燃烧、颜料滴落、撕纸、胶片片头、Polaroid、VHS、徽标片花）；碎裂、翻转的瓷砖、尘埃和布料；时间（缝隙扫描、回声、Droste 变焦、频闪）；模拟（流体、反应扩散、像素排序、元胞自动机）；绘制出来的风格（素描、半色调、抖动、ASCII）；版式和文字（分屏、穿过一个字母的变焦、胶片条、相机快门、应用窗口、浏览器标签页）；以及频率混合。
  - **24 种特效**，可用于整个视频或某一个场景，可以只作用于一个瞬间，也可以贯穿始终：闪光、淡入淡出、颗粒、暗角、宽银幕黑边、调色、泛光、色差、VHS、扫描线、故障冲击、回声拖影、色调分离等等。任何转场也可以当作特效使用。
  - **一套在 2D 和 3D 中表现相同的摄像机装置：** 沿关键帧运动并带缓动、受击时的震动、手持漂移、推近变焦、跟随主体（临界阻尼，所以绝不会过冲）、运动模糊，在 3D 中还有按角度、距离和高度的环绕。在 2D 中，震动和翻滚会放大到刚好让画面边缘不会露出来。
  - AI 拿回来的检查表会标出每个转场的中点、每个特效和每次摄像机冲击，`check_at` 可以添加时刻。`scripts/film-probe.mjs` 检查每一个转场（它从离场镜头开始，在入场镜头结束，中间有变化，而且绝不会破坏任何一个像素），并把它们绘制在一张表上。`scripts/film-catalog.mjs` 根据代码，把给 AI 看的完整列表写进 `skills/film-transitions`，`skills/film-craft` 教授如何剪辑一部影片。扩散变形（由 AI 把一个东西变成另一个）和照片级的 3D 捕捉（高斯泼溅）不在其中：一切都是在你的电脑上用代码绘制的。
- **AI 会检查自己的作品。** 图片会以图片的形式回到它手上，声音以同样的声音数据表和声音图片回来，就像附加的声音得到的那样（见下文，*隐藏插件：听觉*），视频以从头到尾的 9 帧回来，3D 模型从四个侧面回来，所以它能在宣布完成之前修正不对的地方。
- **在聊天中**，每个文件都有一张卡片：图片可以全尺寸打开，声音带着波形播放，视频原地播放（也可以全屏），3D 模型显示它的四个视图，**以 3D 查看** 会让模型本身转动（拖动旋转，滚动缩放），还有 **在文件夹中显示**。
- 文件放在你指定的位置（`assets/logo.png`、`build/icon.ico`），或者放在工作文件夹的 `media/` 中（没有的话就是 `Documents\Comedy Harness`）。工具给出名称的文件绝不会替换已有的文件；回退会像撤销其他更改一样撤销它们。
- **做得像成品，而不是初次尝试。** 要求制作图片、视频或 3D 时，会先加载一份制作指南（`skills/picture-craft`、`skills/video-craft`、`skills/3d-craft`）：图片是把各部分用数字表示的计划、调色板、一盏光、从后到前的图层、明暗和细节；视频是节拍、缓动、纵深、文字、站得住的结尾和卡在节拍上的声音；3D 是摄影棚灯光、带圆角的材质、取好景的相机和有分量感的运动，每一项都带有完整的示例。在 gemma4:e4b 上，“Generate image of a cat”从白页上的扁平形状，变成了有光有影的场景。
- 给 AI 的指南：`skills/media-studio`（工具如何工作）、`skills/picture-craft`、`skills/video-craft`、`skills/3d-craft`、`skills/film-craft`（镜头、转场和摄像机，在请求提到它们时随视频或 3D 指南一起加载）和 `skills/film-transitions`（每一种转场和特效及其选项）。

<a id="dev-server-preview-desktop-helpers-session-loops-and-new-guides"></a>

## 开发服务器预览、桌面助手、会话循环和新指南

**开发服务器**（`lib/previewmcp.js`），来自项目的 `.comedy/launch.json`：

```json
{ "version": "0.0.1", "configurations": [
  { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 },
  { "name": "api", "runtimeExecutable": "node", "runtimeArgs": ["server.js"], "autoPort": true, "cwd": "api", "env": { "DEBUG": "1" } }
] }
```

- 没有这个文件时，会提供 `package.json` 中的 `dev`、`start`、`serve` 和 `preview` 脚本（Vite 在 5173，Next 和 Nuxt 在 3000，Astro 在 4321），或者为 `index.html` 提供一个小型静态服务器。
- `preview_server` 按名称启动一个（或者 AI 给出的 `command`，用 `save: true` 保存在 `.comedy/launch.json` 中）。它最多等待端口 25 秒，复用已经在运行的服务器，并在聊天的浏览器标签页中打开它。`autoPort` 会选一个空闲端口并以 `PORT` 传入；环境的变量也会一并带上。
- 它还会读取服务器的输出（保留最后 800 行；用 `level: "error"` 或 `search` 来筛选），列出正在运行的服务器和配置，并可停止其中一个。
- **在浏览器标签页中**，AI 用 `web_interact` 查看页面：页面快照、按元素点击和输入、JavaScript、截图、控制台和网络日志、元素的盒模型和计算样式，以及 `resize`（仅桌面应用）：`mobile` 375×812、`tablet` 768×1024、`desktop` 1280×800、自定义尺寸，或者 `reset`。旧的 `preview_*` 名称仍然可用。
- 读取类工具从不询问。在预览上点击、填写和运行 JavaScript，只有在“每次都询问”下才会询问。
- 服务器会在它们的聊天被删除或 Comedy Harness 关闭时停止。`preview-dev` 指南有完整的工作流程。
- **手动操作：** 浏览器标签页地址栏下方的那一条可以启动和停止这些服务器、显示它们的日志并设置视口（见 [浏览器标签页](#the-browser-tab-shared-with-the-ai)）。

**桌面助手**（`lib/desktoptools.js`、`lib/builtintools.js`）：

- `read_clipboard` 和 `write_clipboard`（先询问）。
- `list_windows`：可见的窗口，带进程、标题、大小和位置。
- `open_application`：按“开始”菜单里显示的名称打开一个应用（“Discord”“Spotify”）、一个文件、一个文件夹或一个地址（先询问）。已经打开的应用会被带到前台，而不是再启动一次；`if_running: "restart"` 会关闭并重新打开它，`"new"` 会再开一个窗口。它不需要项目文件夹。在 Mac 上它在“应用程序”中查找；在 Linux 上在应用菜单中查找，在那里它能打开应用，但不能关闭应用。
- `present_files`：AI 交给你的每个文件，在它的工具调用下面都有一张卡片（它的名称和大小，或者 *未找到*），带有 **在文件夹中显示**。
- `push_notification`：一个耗时较长的工作完成时的桌面通知。
- `mcp_resources`：一次列出或读取所有已连接 MCP 服务器的资源。
- `list_agents`、`stop_agent`：为这个聊天运行的助手和后台代理，各自的进度，以及停止走错方向的助手。
- `enter_plan_mode` / `exit_plan_mode`：AI 把聊天切换到计划模式去四处查看，然后把它的计划展示给你，等你同意。
- 剪贴板、窗口、应用和通知工具在聊天模式中也能用。终端里也有所有这些工具。

**会话循环**（`/loop`，以及 AI 的 `cron_create`、`cron_list`、`cron_delete`）。`/loop 5m check the build`，或者让 AI “check the build every 5 minutes”，都会在这个聊天中建立一个循环：

- `/loop 5m prompt` 会立刻发送这个提示，之后每 5 分钟再发一次；`/loop list` 列出这个聊天的循环；`/loop stop <id>` 停止一个，`/loop stop` 或 `/loop stop all` 停止所有。
- 这个提示每隔 15 秒到 24 小时重新发送一次（默认 5 分钟），最多运行 20 次（最多 200 次）。
- 在另一个聊天显示在屏幕上时它也会继续，在上一条回复还在运行时会跳过一回合，并在应用重新加载或聊天消失时结束。
- 想要在窗口关闭时运行，请用自动化。仅限应用。

**环境检查**（`/doctor`，或应用中文件夹菜单和标题菜单里的 **环境检查…**；`comedy doctor`，或 CLI REPL 中的 `/doctor`）：Node.js、Git、GitHub 登录（令牌或 `gh`）、Ollama、`~/.ssh/config` 中的主机、WSL 发行版、CodeGraph、RTK 和操作系统沙箱，缺少什么时都会给出修复方法。

**八份新指南**（`skills/`，用 `find_guide` 或点名来加载，和其他指南一样）：

- `code-review`：diff、分支或拉取请求中真正的错误，每一个都带文件、行号、严重程度和修复方法；不编辑任何东西。
- `security-review`：只给分支或拉取请求中可被利用的发现，并附修复方法。
- `simplify`：对已更改代码做小而安全的清理，然后再次运行测试。
- `verify`：证明一项更改端到端地有效，并报告证据。
- `init-project`：写出或更新 `COMEDY.md`（或者已有的 `AGENTS.md`），说明如何构建、测试和查找东西。
- `preview-dev`：开发服务器，以及在手机、平板和桌面尺寸下的检查。
- `autofix-pr`：让拉取请求变绿：根据日志处理失败的检查、冲突和审查评论，修复并在本地检查。
- `deep-research`：跨多个来源的问题，经过交叉核对，带引用。

`git-github` 现在涵盖了内置的 GitHub 工具和 `manage_environment`。在 CLI REPL 中，每份新指南都有一个命令（见斜杠命令）。

<a id="comedy-harness-itself"></a>

## Comedy Harness 本身：指南、聊天、设置和提醒

平时要点击才能做的事，直接说就行。应用和终端里都可以，小型本地模型也能用。

- **自带的指南**（`app_help`）：“怎么配对我的手机？”会根据这份文档回答，用按钮的真实名称，并使用你的语言。Comedy Chat 里也有。
- **你的聊天**（`manage_chats`）：重命名、加标签、置顶、归档，或移到项目中，例如“把 30 天没用过的聊天都归档”。删除时每次都会列出聊天名称并询问，它们会在**最近删除**中保留 30 天。
- **设置**（`change_setting`）：“最多使用 20 条网页结果”，或者为此聊天换一个模型或思考强度。每次都会询问，并显示原来的值和新的值。权限、沙盒、密钥和服务器地址不能这样更改，因为网站可能会试图说服 AI 去做。
- **提醒**（`remind_me`）：“下午 5 点提醒我给妈妈打电话”。到时会弹出通知，不使用 AI。它们列在**自动化**中，你也可以在那里新建、更改和删除，在终端里则用 `comedy schedule`。Comedy Harness 必须正在运行。在 Windows 上，**为自动化唤醒电脑**会为此启动它。错过的提醒会在下次启动时出现。
- **你的电脑**（`system_info`）：内存、显卡、可用磁盘空间、电池，以及哪些程序占用内存最多。

<a id="exact-answers"></a>

## 精确的答案：统计、排序、抽签和计算

模型数数时靠猜。这些事由 Comedy Harness 自己来做：聊天模式和代理模式、应用和终端里都可以，小型本地模型也行。Comedy Chat 里也有。

- **统计**（`count_and_sort`）：“这段文字有多少个词？”统计词、文字、字符、句子和行，你附加的文本文件也可以。
- **排序、打乱和抽签**（`count_and_sort`）：给列表排序、去掉重复、打乱顺序，或从中抽出名字或数字。抽签的是电脑，不是模型。
- **只有你能看到的密码**（`make_password`）：密码、密码短语或 PIN 码。它藏在卡片上的圆点后面，卡片上有**显示**和**复制**。AI 拿不到它，它也不会随聊天保存。
- **二维码**（`make_qr`）：用于网址、文字，或让客人扫一扫就能连接的 Wi-Fi。
- **用代码计算**（`calculate_with_code`）：“掷两个骰子 10 万次，有多少次是 12？”AI 写一小段代码，在封闭的盒子里运行：没有文件，没有网络，也没有其他工具。它可以读取你附加的文本文件，比如 CSV 表格。

<a id="files-documents-and-data"></a>

## 文件、文档和数据

这些工具在应用和终端 CLI 中的用法相同。会更改文件的工具遵循与写入文件相同的规则（聊天的权限、沙箱、路径规则），`undo_changes` 可以撤销它们的更改。

- **移动、复制和删除**（`move_file`、`copy_file`、`delete_file`）：任何类型的文件和整个文件夹。绝不会覆盖任何内容，删除的内容会进入回收站。
- **ZIP 文件**（`zip_files`）：查看里面有什么，全部或部分解压，或制作一个。不会覆盖任何文件，会跑到文件夹之外的名称会被略过。
- **下载文件**（`download_file`）：会先询问，并显示名称、网站和大小。不会覆盖任何文件，不会留下下载到一半的文件，并像浏览器一样标记为来自网络。
- **在文档里搜索**（`search_files`）：也包括 PDF、Word、Excel 和 PowerPoint 文件。结果会注明页码、工作表或幻灯片，读过的文字会被记住，所以第二次搜索很快。
- **在代码中重命名**（`rename_symbol`）：用项目的语言服务器，在真正用到的每一处重命名函数、类或变量。
- **修改文档**（`edit_document`）：Word、PowerPoint 或 Excel 文件的文字、段落、表格行、幻灯片和单元格。文件中的其他内容保持不变。
- **生成 PDF**（`create_pdf`）：来源可以是 Word、Excel 或 PowerPoint 文件、Markdown 文件、网页、成果、图片，或 AI 写的文字。装有 Word、Excel、PowerPoint 或 LibreOffice 之一时，由它来生成。没有的话，Comedy Harness 会自己排版，表格、图片、图表和幻灯片都在，并告诉你细节可能不一样。附加到聊天里的文件也可以。
- **修改图片**（`edit_image`）：在上面写字，遮住人脸、车牌或名字，把几张图片拼成一张，裁剪、旋转、翻转、调整大小，转换为 PNG、JPEG 或 WebP，或缩小文件。会另存为新文件，其中被遮住的内容无法恢复。在 Windows 和 macOS 上，不联网就能找到人脸。在 Linux 上，请说明人脸的位置。
- **过旧和不安全的软件包**（`check_packages`）：问“我的软件包安全吗？”，它会读取项目的软件包文件（JavaScript、Python、Rust、Go、Ruby、PHP、.NET、Java、Dart 和 Elixir），告诉你哪些软件包有已知安全漏洞、哪个版本修复了它，以及哪些已经过旧。它会查询 OSV.dev 和公共注册表，只发送公开软件包的名称和版本。不会安装或更改任何东西。
- **修改音频和视频**（`edit_media`）：剪切、合并、转换、缩小、提取声音或某一帧。这需要 FFmpeg：如果电脑上没有，下载前会先问你。
- **查看数据库**（`read_database`）：SQLite 文件的表，或一条 `SELECT` 的结果。它从不写入。
- **试用 API**（`http_request`）：任何方法、请求头和 JSON，以及完整的响应。每个网站询问一次；Turbo 模式下，以及从你自己电脑上的服务器读取时，不会询问。
- **索取密码或密钥**（`ask_secret`）：你在隐藏的输入框中输入，AI 永远看不到。在你关闭应用之前，聊天的命令会以变量形式得到它；如果你同意，它也会写入项目的 `.env` 文件。
- **管理自动化**（`manage_automations`）：在聊天中提出要求，即可查看、修改、暂停、运行或删除。
- **很长的附件**（`read_attachment`、`public/attachedtext.js`）：文件比模型一次能读的更长时，也不会以错误告终。模型会得到开头以及与你的问题相关的部分，例如第 200 页，其余部分由它自己查找或阅读。

<a id="language-servers-auto-format-and-a-map-of-the-project"></a>

## 语言服务器、自动格式化和项目地图

AI 用来理解和整理代码的东西，对每个模型、应用和 CLI 都适用。

- **内置**（`lib/codetools.js`，设置 → 通用 → **代码智能…**）。那里列出的每个语言服务器、格式化工具、CodeGraph 和 RTK，只要你的电脑上缺少，就会在应用窗口打开几秒钟之后安装（`"codeToolsAuto"`，默认开启），或者用 **安装缺少的**（终端中是 `comedy lsp install`）。这个请求是窗口发出的，所以像测试套件那样自己启动的服务器，永远不会下载任何东西。你自己安装的程序会原样使用。Comedy Harness 自己的副本放在数据文件夹中：npm 的那些（TypeScript、pyright、HTML/CSS/JSON 服务器、Prettier、Biome、oxfmt）放在 `data/lsp`，而 rust-analyzer、clangd、Ruff、CodeGraph 和 RTK（它们在 GitHub 上最新的版本，GitHub 列出 SHA-256 时会据此校验）、clang-format（它的 PyPI wheel）和 jdtls（Eclipse 的构建）放在 `data/tools/<name>`。gopls 用 `go install` 构建，csharp-ls 用 `dotnet tool install` 构建。**它们运行所需：** 当某个语言服务器需要 Go、.NET SDK 或 Java 21+，而电脑上没有时，这些也会装上，放在 `data/tools/go`、`data/tools/dotnet` 和 `data/tools/java`：来自 go.dev 的 Go 最新稳定版、csharp-ls 最新版本所对应的 .NET SDK（来自微软的构建，用 SHA-512 校验），以及来自 Eclipse Temurin 的最新长期支持版 Java 运行时。它们体积不小（Go 约需下载 80 MB，.NET SDK 约 340 MB，Java 约 60 MB），而且只供 Comedy Harness 使用：不会往你的 PATH 里添加任何东西。关闭的语言服务器什么都不需要，所以它的工具链也不会下载。gopls 会在你 PATH 里的 Go 之后找到我们的 Go，csharp-ls 会得到 `DOTNET_ROOT`，jdtls 在你的 Java 是 21 或更新时用你的 Java 运行。使用我们的 Go 时，gopls 构建过程填充的模块和构建缓存会留在数据文件夹里，之后会被删除。它们运行期间保存的东西也留在 `data/tools` 中：在你没有 Go 的情况下，模块、构建和 gopls 缓存会放到 `data/tools/go-cache`。我们的 .NET SDK 首次运行产生的文件放到 `data/tools/dotnet-home`，并且告诉它第一次运行时不要把 `~/.dotnet/tools` 加入你的 PATH，也不要创建 HTTPS 开发证书（`DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=0`、`DOTNET_GENERATE_ASPNET_CERTIFICATE=false`）。在你没有 SDK 的情况下，NuGet 的缓存放到 `data/tools/dotnet-cache`。仍然会落到你用户文件夹里的，是每个 Go 和 .NET 安装都会写到那里的东西：Go 的使用计数器（在本地模式下留在你的电脑上，绝不会发送）、gopls 的小型导入索引，以及 NuGet 默认的 `NuGet.Config`。gofmt 和 `dotnet format` 随那套 Go 和 .NET SDK 一起提供；rustfmt 随 Rust 提供。安装失败的会在 6 小时后重试。顶栏中的 **更新** 按钮（圆形箭头）会把它们全部更新，连同你的 MCP 服务器和插件：Comedy Harness 自己副本的新版本（先是 Go、.NET SDK 和 Java；只有当 Go 模块代理或 NuGet 有更新的版本时，才会重新构建 gopls 和 csharp-ls），你的 CodeGraph 用 `codegraph upgrade`，winget 安装的 RTK 用 `winget upgrade`。`comedy lsp` 列出它们，`comedy lsp install` 安装缺少的。

- **语言服务器**（`lib/lsp.js`，`lsp` 工具）。内置的注册表涵盖 TypeScript/JavaScript、Python、Rust、Go、C/C++、C#、Java、HTML、CSS 和 JSON。PATH 中已有的服务器（`typescript-language-server`、`pyright`、`rust-analyzer`、`gopls`、`clangd`、`csharp-ls`、`jdtls`、`vscode-*-language-server` 系列……）会被找到并使用；否则使用 Comedy Harness 自己的副本。rustup 提供的 `rust-analyzer` 替身（即使 Rust 的那一部分没有安装，也在 `~/.cargo/bin` 中）只有在真的能运行时才算数。
  - **更多服务器：** `lspServers` 设置，或者项目的 `.comedy/lsp.json`，可以添加你自己的，或者修改内置的（项目中的条目优先）。每个条目有 `command`、它的 `args` 和它负责的文件 `extensions`；`false`（或 `"disabled": true`）会关闭一个服务器：
    ```json
    { "servers": { "lua": { "command": "lua-language-server", "args": [], "extensions": [".lua"], "languageId": "lua" },
                   "css": false } }
    ```
  - **更改之后的错误。** 文件被更改之后，正在运行的语言服务器为它报告的错误和警告会被添加到工具结果中（`[LSP diagnostics: …]`），所以 AI 能立刻看到一个坏掉的导入。对服务器就在你的电脑上的文件的第一次更改，会在后台启动那个服务器，所以之后的更改回来时就带着它的错误。`settings.json` 中的 `"editDiagnostics": false` 会关闭这一功能。
- **自动格式化**（`lib/formatter.js`）。更改过的文件由项目自己的格式化工具格式化（`settings.json` 中的 `"autoFormat"`，默认开启）：安装在项目 `node_modules` 中的 Prettier、Biome 或 oxfmt，或者你的电脑上的 `gofmt`、`rustfmt`、Ruff、`clang-format` 或 `dotnet format`，否则就用 Comedy Harness 自己的 Prettier、Biome、oxfmt、Ruff 或 clang-format。只有项目有它的配置时才会用某个格式化工具（`biome.json`、Prettier 配置、`go.mod`、`Cargo.toml`、`.clang-format`、`ruff.toml`……），而且绝不会通过 `npx` 运行。项目可以自己说了算，并且优先：`.comedy/settings.local.json` 中写 `{ "autoFormat": true }`（或 `false`）。工具结果会说明格式化了什么，格式化之后 `/rewind` 仍然有效。在 Sandbox 预设下，格式化工具在项目文件夹内运行，限制与命令相同。
- **`repo_map`** 为 AI 没见过的项目勾勒出轮廓：用得最多的文件（按有多少其他文件用到它们所定义的名称来排名），连同每个文件定义的函数、类和类型及其行号，只用几千个字符（`lib/repomap.js`，不用解析器，不用下载）。`focus` 接受任务中的词，把与它们有关的文件提到前面。它用于 CodeGraph 没有建立索引的文件夹；在一个陌生的大文件夹里先用它，然后用 `read_file` 读它指出的部分。它适用于你的电脑上的文件夹，不适用于 SSH 或 WSL 文件夹。
- **查找文件和在文件中搜索**（`lib/findfiles.js`、`lib/searchfiles.js`）：`find_files` 按名称、名称的一部分或模式（`*.test.js`、`src/**/*.ts`）查找文件或文件夹，最新的在前，并显示大小和日期。`search_files` 在文件内容中搜索，可以显示匹配处前后的行（`context`）、区分大小写（`case_sensitive`）、只给出文件名或数量（`output`）、跨多行匹配（`multiline`），并从后面的匹配继续（`offset`）。两者都会说明省略了什么，也适用于 SSH、WSL 和 Docker 文件夹。
- **结构化搜索**：带 `mode: "ast"` 的 `search_files` 在安装了 ast-grep（`sg`）时，用它来匹配代码的形状：`$NAME` 代表一个节点，`$$$` 代表任意数量，就像 `console.log($$$)` 中那样。没有 `sg` 时，模式会按文本逐行匹配，结果里会这样说明。ast-grep 绝不会被下载。

<a id="web-search-more-providers"></a>

## 内置网页搜索，以及更多提供商

`web_search` 不需要密钥、账号，也不需要安装任何东西。它是一个会询问其他搜索引擎的搜索引擎，和 SearXNG 类似，但它是 Comedy Harness 的一部分，在 Windows、macOS 和 Linux 上都一样（SearXNG 需要 Python，在 Windows 上还需要 WSL）。一个问题会同时发给 DuckDuckGo、Bing、Yahoo Japan、Seznam、Mwmbl 和 Right Dao，也会发给 Wikipedia，合适时还会发给 Naver 或 Bing News。程序在你的 PC 上运行；你的搜索词会像在浏览器中一样发送给这些引擎。

- **只要相关的。** 有些引擎会给它不信任的程序返回一份完全无关的列表，甚至是成人网站。所以一份列表必须整体上与问题相关，其中的内容才会被采用；返回这种列表、拒绝请求或要求机器人验证的引擎，会先放一段时间不去打扰。机器人验证绝不会被绕过。
- **它会读网页。** 最好的网页会立即打开，模型得到的是回答问题的段落，而不是一行摘要。这部分用 Rust 编写（`rust/pages.rs`）。只会打开公开网页；选择**仅允许的网站**时，只打开这些网站。
- **只查一个网站，只看新的**（`site`、`since`）：“只在 nodejs.org 上搜索”或“这周发生了什么”。其他网站或更早的页面会被去掉，知道日期的结果会注明时间。
- **向页面提问**（`web_fetch` 加 `question`）：页面很长时，模型得到的是能回答问题的部分，而不只是开头。一次最多可以读六个页面。
- **从知道答案的地方获取准确答案**（`lib/exactplaces.js`、`lib/exactnow.js`）：程序的最新版本来自 endoflife.date 或 npm，天气来自 Open-Meteo，汇率来自欧洲中央银行（通过 Frankfurter）。只有在问到这类问题时才会查询，不需要密钥，发送的只有程序、地点或货币的名称。
- **只询问你是不是机器人的页面：** AI 会被告知它什么都没读到，而不会把那个页面当成答案。Stack Overflow 上的问题和 npm 上的包会通过两者为程序开放的途径读取（`lib/robotcheck.js`）。
- **多少条结果。** **设置 → 模型和密钥 → 网页搜索** 有一个带两个手柄的滑块，从 1 到 50：每次搜索至少带来最少的数量，一个回答的所有搜索加起来最多不超过最多的数量。**自定义数量** 可填 500 以内的任意数字。不能为 0；若不想再搜索，请关闭网页搜索。它适用于所有模型，在应用、终端（`comedy settings web-min 5`、`comedy settings web-max 20`）和你的 IDE 中都有效。如果网上相关的内容更少，得到的结果也会更少。
- **你自己的提供商。** 会先询问其中一个，不足的部分由内置搜索补上：**SearXNG**（`settings.json` 中的 `searxngUrl`：你自己实例的地址，需要开启 JSON 输出），然后是 Tavily、Brave、**Exa**、**Kagi**（一个 Bot 令牌）和 **Perplexity**。它们的密钥放在 `searchKeys` 中（`exa`、`kagi`、`perplexity`，与 `tavily` 和 `brave` 相同），和其他密钥一样会被密封，并且绝不会导出。

代码在 `lib/localsearch.js`、`lib/searchsources.js`、`lib/passages.js` 和 `lib/searchproviders.js` 中。

<a id="replies-with-interface-and-web-pictures"></a>

## 带界面的回复和网络图片

**消息里的界面**（`public/genui.js`、`public/genuiview.js`、`interactive-replies` 指南）。任何模型，包括本地模型，都可以在回复中放入一个 `ui` 围栏代码块：一小段 JSON 描述，由 Comedy Harness 用自己的风格绘制。不需要调用工具，模型写的任何内容都不会被执行：代码块里没有 HTML，也没有脚本，只有下面这些部件。

- **用来阅读：** 排名、表格（点击表头即可排序，普通 Markdown 表格也可以）、分栏、网格、卡片、标签页、折叠面板、轮播、步骤、时间线、数字、进度条、柱状图和折线图。
- **用来尝试：** 通过公式实时改变结果的滑块、数字、菜单和开关（贷款计算器、跟随滑块变化的图表），以及当场判分的测验。
- **用来回答：** 选项、按钮和表单。你选择的内容会作为你的下一条消息公开发送；如果正在写回复，就排队等待。把指针移到按钮上，就能看到它会发送什么。
- 你的设置会随聊天一起保存。终端、IDE、复制，以及导出为 Word、PDF、Markdown 和 HTML 时，得到的是同样内容的纯文本。小模型写得不规范的 JSON 会被修复；谁都读不懂的代码块会按原样显示。

**网络图片**（`find_images`、`lib/webimages.js`）。AI 描述图片应该展示什么；Comedy Harness 先询问你自己的搜索来源（SearXNG、Brave），再用内置浏览器的必应图片搜索（严格的安全搜索），然后是 Openverse 和 Wikimedia Commons，只保留标题、页面或文件名与描述相符的结果。能看图的模型会先看过候选图片再选择。如果没有合适的，它会直接说明，而不是随便放一张图。

- 每张图片都显示所属网站，并链接到来源页面；自由许可的图片会注明作者和许可证。
- 图片由 Comedy Harness 下载并从你的电脑显示，因此回复无法让应用访问它自己选定的地址。你的电脑或你网络中的地址会被拒绝，只保留真正的图片文件。
- 当你想看某样东西时，小型本地模型和没有工具的模型会直接拿到已经找好的图片，应用的所有语言都适用。

<a id="rtk-shorter-command-output-for-the-ai"></a>

## RTK：为 AI 缩短命令输出

RTK（Rust Token Killer）是一个运行命令并把输出压缩后交回的程序（`git status`、测试运行、构建、长的列表），这样 AI 读取的令牌就更少。它不是 MCP 服务器，所以在这里它是一个 **内置插件**（`lib/rtk.js`）：**自定义 → 插件** 会列出它，带有开关和它迄今为止节省了多少（`rtk gain`）。

- 当你的电脑上有 RTK 时（winget 和 cargo 的文件夹也算），`run_command` 会针对每个命令询问 `rtk rewrite`。它认识的命令会以 `rtk …` 的形式运行，结果里会这样说明：`(Ran through RTK: rtk git status)`。你的批准和安全检查评判的是 AI 所写的命令本身。
- 只有真正的程序才会被改写：PowerShell 自己的别名和 cmdlet（`ls`、`cat`、`curl`……）不是程序，RTK 运行不了它们。其他 shell（Git Bash、cmd、WSL）和 Sandbox 预设按输入的原样运行命令。
- 没有 RTK 时，Comedy Harness 会连同其他代码智能程序一起安装它自己的一份（RTK 在 GitHub 上最新的版本）。出现任何问题（超时、错误）时，命令会原样运行。
- `comedy rtk` 显示它的状态，`comedy rtk on|off` 把它打开或关闭。

---

← [模型与提供商](models.md) · [所有页面](README.md) · [隐藏插件](plugins.md) →
