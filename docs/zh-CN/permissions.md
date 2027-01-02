<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 权限与安全

AI 无需询问就能做什么、服务器的硬性限制、Sandbox、你自己的规则、信任项目文件夹，以及桌面应用自身的安全措施。

**目录：** [权限：硬性限制、Sandbox 和你自己的规则](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [信任项目文件夹](#trusting-a-project-folder) · [用手机批准](#approve-from-your-phone) · [桌面应用的安全](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## 权限：硬性限制、Sandbox 和你自己的规则

批准卡片会在工具运行之前询问；而无论被请求了什么、批准了什么，这些限制都在服务器上生效，对应用、助手、自动化、终端标签页和 CLI 一视同仁（`lib/accessrules.js` 的 `toolLimits`、`public/permrules.js`）：

- **只发生在 Comedy Harness 内部的事不会询问任何人**，因为它不会改变你电脑上的任何东西：它的浏览器标签页、记忆、自动化（只有删除会询问）、助手、封闭盒子里的代码，以及在它自己文件夹里新建的图片、声音或文档。**每次都询问** 仍会询问。无论你选了什么，总会询问的是：AI 制作的工具，在网站上购买、发送或删除，更改设置，删除聊天，以及下载。权限、沙盒、密钥和服务器地址，即使你同意，AI 也绝不会更改。
- **权限规则**（权限标签 → 允许列表和拒绝列表，对所有项目或按项目设置），每行一条：`deny read_file(**/.env)`、`deny edit_file(src/legacy/**)`、`ask run_command(git push*)`（即使在 Turbo 中也会询问）、`allow run_command(npm test)`（无需询问就运行）、`deny web_fetch(domain:example.com)`、`ask mcp_github_*`。根据工具的不同，模式会与命令、文件路径（相对于项目，或完整路径）、地址或搜索内容进行比对。拒绝优先于询问，询问优先于允许；下载仍然会询问，允许也绝不会解除 Sandbox 或拒绝列表。
- **命令拒绝列表始终会拦截**，不管是否批准，并且按完整短语匹配：`format` 会拦住 `format D:`，但不会拦住 `git log --format` 或 `Format-Table`。
- **Sandbox 现在是真的了**（以前它的表现和 Workspace 完全一样）。工作文件夹之外的文件既不能读也不能写（你添加到聊天中的文件夹仍然可以读取）；命令不得指名它之外的路径（Windows 和已安装的程序没问题）、不得用 `..` 爬出去、不得触及主文件夹、不得以管理员身份运行，也不得更改注册表、服务、计划任务、防火墙或 Windows Defender；而且它们运行时没有 Comedy Harness 环境中的 API 密钥、令牌和密码。看起来像机密的文件（`.env`、`*.pem`、`*.key`、`id_rsa`、`credentials.json`……；`.env.example` 和公钥没问题），在这个预设下 AI 既不能读也不能写。下载守卫仍然会询问。
- **操作系统自己的沙箱，叠加在上面**（设置 → 权限 → 操作系统沙箱；`lib/sandbox.js`）。在 Windows 上，Sandbox 预设的命令以一个单独的本地用户 `ComedySandbox` 运行，它的权限很少：只能访问分配给它的项目文件夹，被拒绝访问项目的机密文件，也无法读取你自己的文件。创建它需要一次管理员权限（**设置（管理员）**：你要回答 Windows 的 UAC 提示；它的随机密码用 DPAPI 加密保存），这也会打开操作系统沙箱（移除会把它关掉）；设置下面的一段说明会告诉你它开启时有什么变化，**测试** 会检查其中的命令无法读取你的主目录。在 PowerShell 中，项目显示为驱动器 `ComedyWork:\`（以那个用户身份运行的 PowerShell 可能看不到项目上面的文件夹，那些是你的）。它在 Windows 上不会阻断网络。在 Linux 上是 bubblewrap（系统只读，主文件夹被隐藏，只有 nvm 或 cargo 这样的工具链除外，只有项目可写，机密文件被隐藏，互联网关闭时没有网络）；在 macOS 上是使用相同配置的 sandbox-exec。`comedy sandbox install|uninstall|test` 在终端中做同样的事。
- **命令中的机密**，在 Sandbox 预设之外（设置 → 权限）：原样传递（默认）、被遮盖（变量还在，它的值是占位符）或被移除。把被遮盖的值替换回来、供选定网站使用的代理被有意排除在外：对 HTTPS 来说，它需要一个被所有程序信任的根证书（一项系统更改），并且会让 Comedy Harness 能读取它们的所有流量。
- **互联网关闭就是真的关闭**，对 AI 的网页工具而言（服务器也会拒绝它们），而 **部分网站** 会对任何其他网站询问。
- **AI 的网页工具永远不会打开 Comedy Harness 本身**（它的 API 会运行命令，并保存着你的聊天），也不会打开链路本地地址或云元数据地址，经过重定向也一样。AI 启动的本地服务器（`localhost:3000`）仍然可以打开。每个 API 调用都需要应用自己的标头，读取也不例外，所以只知道地址的页面或程序读不了聊天。
- **更多的下载会被发现**：`irm`/`Invoke-RestMethod`、`WebClient.DownloadFile`、`certutil -urlcache`、任何通过管道传给 shell 的内容（`curl … | sh`、`irm … | iex`）、`uvx`/`pipx`/`Install-Module`，以及安装软件包或保存它获取到的内容的 `.js`/`.py`/`.sh` 脚本。

<a id="trusting-a-project-folder"></a>

## 信任项目文件夹

文件夹自己的设置（`.mcp.json` 服务器、`.comedy/hooks.json`、项目扩展、技能中的 `!command` 行、`.comedy/launch.json`、项目规则）可以在你的电脑上运行命令，所以在你信任这个文件夹之前，它们不会加载（`lib/trust.js`）。在你的项目列表中的文件夹，或者其中的项目你已经批准过的文件夹，都算作受信任。

- **四种状态：** 受信任（保存在数据文件夹的 `trust.json` 中）、本次会话（直到重启）、受限（只读：没有项目设置，在那个文件夹里不能写文件或运行命令）和不受信任（尚未决定）。
- **终端 CLI：** 第一次打开未知的文件夹时，它会列出文件夹里有什么，并询问 `[y]es permanently / [s]ession only / [r]estricted read-only`。`--trust` 会事先回答是。`comedy trust [path]` 信任一个文件夹，`comedy trust list`、`status`、`session`、`restrict` 和 `revoke`（每个都可以带一个可选的路径）管理这份列表。
- **服务器：** `GET /api/trust?workspace=<folder>` 会说明文件夹是否 `needsPrompt`，`POST /api/trust`（`workspace`、`state` 或 `action: "revoke"`）用来设置它。
- **应用：** 这样的文件夹中的第一条消息会询问：**永久信任**、**信任到应用关闭为止** 或 **受限（只读）**。设置 → 权限 → **受信任的文件夹…** 会列出它们，带有 **撤销信任**。
- **保存的密钥。** `GET /api/keyring/status` 会说明这个系统上能否加密保存密钥；如果不能，它会带一个 `warning`（例如使用 `COMEDY_PLAIN_KEYS=1` 时，密钥会以明文保存在 `settings.json` 中），设置 → 模型和密钥 会把它显示出来。

<a id="approve-from-your-phone"></a>

## 用手机批准

默认关闭（设置 → 权限 → **用手机批准**）；开启后会在你的家庭网络上打开一个端口（`lib/phone.js`、`lib/phonealerts.js`）。无需账号，也不经过互联网。

- **只需配对一次**：扫描二维码，或在手机上打开该地址并输入 6 位代码。页面打开时会显示 AI 的请求以及**允许**和**拒绝**，还能阅读请求所在的聊天。AI 向你提出的问题仍留在应用里。再次配对同一部手机时仍然只有一个条目，你可以在设置里给它改名；在手机上点**忘记此配对**，也会把它从你的电脑的列表中移除。
- **通知（Android）**：浏览器无法显示来自家庭网络的通知，所以由免费的开源应用 [ntfy](https://ntfy.sh) 来完成，无需账号。手机页面上有两个步骤：安装它，然后点**连接 ntfy**。此后每个请求都会变成带有**允许**和**拒绝**的通知，从你的电脑直接发到手机，并在任何一处回答后消失。
- **如果收不到**：设置里会显示每部手机的通知是否开启，手机页面也能发送测试通知。请允许 ntfy 在后台运行（有些手机会让应用休眠）；如果你的电脑的地址变了，请再点一次**连接 ntfy**。
- **在 iPhone 和 iPad 上**，ntfy 无法直接接收来自电脑的通知，所以只有在页面打开时才能看到请求。
- **仅限同一 Wi-Fi**，除非你使用 Tailscale 之类的私有网络应用。连接是普通 HTTP：请在家中使用，不要在公共 Wi-Fi 上使用。
- **手机上的 Comedy Chat** 是一个单独的开关，有自己的代码：它让 [Android 应用](install.md#comedy-chat-the-android-app) 使用你的电脑上的模型，除此之外什么都不允许。为其中一项配对的手机不能使用另一项。

<a id="desktop-app"></a>

## 桌面应用的安全

- 页面通过一个小型的预加载桥与窗口通信（`electron/preload.cjs`：窗口按钮、文件夹选择器），并检查它来自应用自己的页面；以前它发送的控制台消息，页面上的任何框架也可以写入。
- 内容安全策略：脚本只来自 Comedy Harness 本身，不从其他网站获取任何东西，也不向其他网站发送任何东西，没有插件。HTML 产物和 MCP Apps 在桌面应用中从应用自己的 `comedy-art://` 协议打开（在浏览器中是预览地址），这是另一个带有自己严格策略的源。
- 为 AI 打开页面的隐藏窗口有自己的内存会话（不使用应用的任何存储，关闭时 Cookie 即消失），不能打开 Comedy Harness 的地址，也不会被授予摄像头、麦克风或位置权限。
- 桌面应用中使用 **Windows 自己的文件夹选择器**。
- **通知**：当回复完成或需要你同意，而窗口在后台时（设置 → 通用 可以关闭）。
- AI 启动的后台任务（开发服务器、监视器）会在 Comedy Harness 关闭时停止；以前它们会继续运行并占着端口。

---

← [环境、Git 和 GitHub](git.md) · [所有页面](README.md) · [终端 CLI 与命令](cli.md) →
