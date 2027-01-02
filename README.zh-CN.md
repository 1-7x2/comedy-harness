<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy Harness logo">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">一个本地优先的 AI 代理框架，支持 Ollama 和 36 个云端模型提供商。<br>无需登录，无需账号，没有云同步：你的聊天就是普通文件，可以导出和导入。</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/zh-CN/tools.md"><img alt="内置工具：140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### 安装

**Windows**，在 PowerShell 中：

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** 和 **Linux**，在终端中：

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

它会下载最新版本的安装程序，检查后打开。想要最新版本时，随时再运行一次即可。也可以从 [Releases](https://github.com/1-7x2/comedy-harness/releases/latest) 自己下载文件：

| 平台 | 下载 |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe`（安装程序）或 `comedy-harness-<version>-windows-x64.zip`（便携版） |
| macOS（Apple 芯片） | `comedy-harness-<version>-macos-arm64.dmg` 或 `comedy-harness-<version>-macos-arm64.zip` |
| macOS（Intel） | `comedy-harness-<version>-macos-x64.dmg` 或 `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`、`comedy-harness-<version>-linux-x64.tar.gz` 或 `comedy-harness-<version>-linux-x64.zip` |
| Android（Comedy Chat，只用于聊天） | `comedy-chat-<version>-android.apk` |

这些安装包还没有代码签名，所以第一次打开时，Windows 或 macOS 可能会给出警告。每个版本中的 `SHA256SUMS` 列出了所有文件的校验和。

安装程序还提供 Ollama、Obsidian、Git 和 GitHub CLI，装好 CodeGraph 和 RTK，并说明如何使用它们。详见[安装程序和卸载程序](docs/zh-CN/install.md#the-setup-and-the-uninstaller).

终端 CLI 也包含在内：在终端中输入 `comedy`。更多内容见 [安装与启动](docs/zh-CN/install.md)。

第一次来？[指南](https://1-7x2.github.io/comedy-harness/docs/guide/zh-CN/)会逐一介绍基本功能，每项都配有图片。

### 模型

通过 [Ollama](https://ollama.com) 使用本地模型（也可以使用 LM Studio、llama.cpp 或 vLLM），或者使用 36 个云端提供商，例如 DeepSeek、OpenAI、Anthropic、Google Gemini、OpenRouter、Groq、Mistral 和 xAI。密钥只保存在本地（在 Windows 上，用你的 Windows 账户加密保存）。详见 [模型与提供商](docs/zh-CN/models.md)。

### 代理

Comedy Harness 有五种模式，可以在消息框旁边切换：

- **代理**：默认模式，会读取、写入和编辑文件，运行命令，使用浏览器，并把工作交给助手代理
- **计划**：只读，先四处查看，最后给出一份计划供你批准
- **目标**：`/goal`，持续工作并检查，直到目标达成
- **强化**：`/boost`，为大型或棘手的改动提供深度的架构严谨性
- **聊天**：只聊天，外加网页工具

团队协作始终开启：助手会同时工作，你可以用 Markdown 编写自己的助手代理，助手可以在自己的 Git 副本中工作，审查助手会在代理完成之前检查已更改的文件。详见 [代理](docs/zh-CN/agents.md)。

### 它能做什么

- **内置工具**：[REA](docs/zh-CN/tools.md#rea-reverse-engineer-anything-built-in)（Reverse Engineer Anything）、[CodeGraph](docs/zh-CN/tools.md#codegraph-built-in-a-map-of-the-projects-code)、[MCP 服务器](docs/zh-CN/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects)、与 AI 共享的 [浏览器标签页](docs/zh-CN/tools.md#the-browser-tab-shared-with-the-ai)、每个模型都能再次读取的 [后台任务](docs/zh-CN/tools.md#background-tasks-what-runs-and-ran-in-a-chat)、[电脑操作](docs/zh-CN/tools.md#computer-use-the-ai-works-on-your-windows-desktop)，以及用于图片、声音、视频和 3D 的 [媒体工作室](docs/zh-CN/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code)
- **[它自己制作的工具](docs/zh-CN/tools.md#tools-an-ai-makes)**：当没有工具能做你需要的事时，AI 会自己做一个。每次使用都会先问你，每个模型都能使用并修理它
- **内置网页搜索**：[同时询问多个搜索引擎](docs/zh-CN/tools.md#web-search-more-providers)，无需密钥，也无需安装，每个回答带来多少条结果由你决定
- **直接让它处理应用本身的事**：[你的聊天、设置、提醒，或某个功能怎么用](docs/zh-CN/tools.md#comedy-harness-itself)，应用和终端里都可以
- **小事也做得精确**：[Word 转 PDF、在照片上写字、遮住人脸](docs/zh-CN/tools.md#files-documents-and-data)，[统计字数、密码和二维码](docs/zh-CN/tools.md#exact-answers)
- **隐藏插件**，对每个模型都有效：[内置视觉](docs/zh-CN/plugins.md#hidden-plugin-built-in-vision)、[取色器](docs/zh-CN/plugins.md#hidden-plugin-the-colour-picker)、[视频帧](docs/zh-CN/plugins.md#hidden-plugins-video-frames-and-picture-numbers)、[听觉](docs/zh-CN/plugins.md#hidden-plugin-hearing)，以及 [文字游戏和笑话](docs/zh-CN/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[个性化](docs/zh-CN/features.md#personalization)**：语气、自定义指令、你的昵称和人称代词，每个模型在每个聊天中都会遵守
- **记忆** 分为三部分，每部分都有自己的开关：[记忆摘要、来自聊天和项目记忆](docs/zh-CN/features.md#memory)
- **项目**：[本地、Git Worktree、SSH 和 WSL 环境](docs/zh-CN/git.md#environments-local-git-worktree-ssh-and-wsl)、带有拉取请求、议题、操作和 PR 监视的 [Git 和 GitHub](docs/zh-CN/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)，以及 [Obsidian 笔记](docs/zh-CN/features.md#obsidian-notes)
- **默认谨慎**：[先读项目的 Markdown 文件](docs/zh-CN/agents.md#rules-files)、[自己的分支、完整的测试套件、发起拉取请求前的询问，以及之后的 CI 结果](docs/zh-CN/git.md#the-ais-own-branch-tests-and-pull-requests)、[等待时的计时器](docs/zh-CN/agents.md#waiting-with-a-timer)，以及[每个回答的推理轨迹](docs/zh-CN/agents.md#the-reasoning-loop-and-its-trace)，适用于任何模型
- **安全**：[权限预设、硬性限制和 Sandbox](docs/zh-CN/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules)、[诚实工作规则](docs/zh-CN/agents.md#honest-work-no-cheating-on-tests-no-rewrites)（不在测试上作弊），以及 [撤销 AI 对文件的更改](docs/zh-CN/agents.md#undo-the-ais-file-changes)
- **等待的时候**：在应用和[终端](docs/zh-CN/cli.md#terminal-cli)中玩 [Block Cascade](docs/zh-CN/features.md#what-it-does)，或与你的模型下[国际象棋](docs/zh-CN/features.md#what-it-does)，并有完整的对局复盘
- **在手机上**：用于聊天的 Android 应用 [Comedy Chat](docs/zh-CN/install.md#comedy-chat-the-android-app)，使用 API 密钥或你自己电脑上的模型
- **随处可用**：桌面应用、浏览器版和 [终端 CLI](docs/zh-CN/cli.md#terminal-cli)，支持 10 种语言，可在 Windows、macOS 和 Linux 上使用

查看 [所有功能](docs/zh-CN/features.md#what-it-does)。

### 文档

| 页面 | 内容 |
| --- | --- |
| [图文指南](https://1-7x2.github.io/comedy-harness/docs/guide/zh-CN/) | 逐一介绍基本功能：消息、模型、开关、菜单、右键点击、权限 |
| [安装与启动](docs/zh-CN/install.md) | 安装、启动、安装程序和卸载程序、迁移到另一台设备 |
| [功能](docs/zh-CN/features.md) | 一览所有功能、聊天、文档、Obsidian 笔记、快捷键 |
| [代理与模式](docs/zh-CN/agents.md) | 模式、助手代理、自动化、按需加载的工具和指南、诚实工作规则 |
| [模型与提供商](docs/zh-CN/models.md) | 提供商、本地模型服务器、价格、小型模型的工具调用 |
| [内置工具](docs/zh-CN/tools.md) | REA、CodeGraph、MCP、浏览器标签页、电脑操作、媒体工作室等 |
| [隐藏插件](docs/zh-CN/plugins.md) | 视觉、取色器、视频帧、听觉、文字游戏和笑话 |
| [环境、Git 和 GitHub](docs/zh-CN/git.md) | 本地、Git Worktree、SSH、WSL、拉取请求、议题、操作、PR 监视 |
| [权限与安全](docs/zh-CN/permissions.md) | 预设、硬性限制、Sandbox、信任文件夹 |
| [终端 CLI 与命令](docs/zh-CN/cli.md) | CLI、斜杠命令、`!command`、交接和导出 |
| [斜杠命令](docs/zh-CN/commands.md) | 所有 `/` 命令，以及各自在哪里可用 |
| [钩子、扩展与存储](docs/zh-CN/extend.md) | 钩子、扩展、Webhook、频道、存储和追踪 |
| [新功能与历史](docs/zh-CN/changelog.md) | 最新几轮更新，以及它是如何构建的 |

### 参与贡献

欢迎在 [Issues](https://github.com/1-7x2/comedy-harness/issues) 中提交错误报告和想法。提交拉取请求之前，请先阅读 [贡献指南](CONTRIBUTING.md)。如需报告安全问题，请参阅 [安全政策](SECURITY.md)。

### 许可证

Comedy Harness 采用 [MIT 许可证](LICENSE)。`public/vendor/` 中捆绑的库保留各自的许可证，列在 [LICENSES.txt](public/vendor/LICENSES.txt) 中。
