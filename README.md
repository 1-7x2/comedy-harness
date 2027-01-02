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
<p align="center">A local-first AI agent harness for Ollama and 36 cloud model providers.<br>No sign-in, no account, no cloud sync: your chats are plain files you can export and import.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/en/tools.md"><img alt="Built-in tools: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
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

### Installation

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** and **Linux**, in a terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

It downloads the setup of the newest release, checks it and opens it. Run it again any time to get the newest version. Or download a file yourself from [Releases](https://github.com/1-7x2/comedy-harness/releases/latest):

| Platform | Download |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (installer) or `comedy-harness-<version>-windows-x64.zip` (portable) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` or `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` or `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` or `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, for chats only) | `comedy-chat-<version>-android.apk` |

The setups aren't code-signed yet, so Windows or macOS may warn you the first time you open one. `SHA256SUMS` in each release lists every file's checksum.

The setup also offers Ollama, Obsidian, Git and GitHub CLI, puts CodeGraph and RTK in place, and shows how to use them. More in [The setup and the uninstaller](docs/en/install.md#the-setup-and-the-uninstaller).

The terminal CLI comes with it: type `comedy` in a terminal. More in [Install and start](docs/en/install.md).

First time here? The [guide](https://1-7x2.github.io/comedy-harness/docs/guide/en/) shows the basics, with a picture for each.

### Models

Local models through [Ollama](https://ollama.com) (and LM Studio, llama.cpp or vLLM), or 36 cloud providers such as DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral and xAI. Keys are stored locally (on Windows, sealed with your Windows account). Learn more about [models and providers](docs/en/models.md).

### Agents

Comedy Harness has five modes you switch between next to the message box:

- **Agent** - the default: reads, writes and edits files, runs commands, uses the browser and hands work to helper agents
- **Plan** - read-only: looks around and ends with a plan for you to approve
- **Goal** - `/goal`: keeps working and checking until the goal is met
- **Boost** - `/boost`: deep architectural rigor for big or tricky changes
- **Chat** - talking and web tools only

Teamwork is always on: helpers work at the same time, you can write your own helper agents in Markdown, a helper can work in its own Git copy, and a reviewer helper checks the changed files before the agent finishes. Learn more about [agents](docs/en/agents.md).

### What it does

- **Built-in tools**: [REA](docs/en/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/en/tools.md#codegraph-built-in-a-map-of-the-projects-code), [MCP servers](docs/en/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), a [Browser tab](docs/en/tools.md#the-browser-tab-shared-with-the-ai) you share with the AI, [background tasks](docs/en/tools.md#background-tasks-what-runs-and-ran-in-a-chat) every model can read again, [computer use](docs/en/tools.md#computer-use-the-ai-works-on-your-windows-desktop) and a [media studio](docs/en/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) for pictures, sounds, videos and 3D
- **[Tools it makes itself](docs/en/tools.md#tools-an-ai-makes)**: when none can do what you need, the AI makes one. It asks you at every use, and every model can use and repair it
- **Built-in web search**: [several search engines at once](docs/en/tools.md#web-search-more-providers), no key and nothing to install, and you choose how many results an answer brings in
- **Ask for the app itself**: [your chats, a setting, a reminder, or how something works](docs/en/tools.md#comedy-harness-itself), in the app and in the terminal
- **Small jobs, done exactly**: [Word to PDF, text on a photo, hidden faces](docs/en/tools.md#files-documents-and-data), [counted words, passwords and QR codes](docs/en/tools.md#exact-answers)
- **Hidden plugins** for every model: [built-in vision](docs/en/plugins.md#hidden-plugin-built-in-vision), [the color picker](docs/en/plugins.md#hidden-plugin-the-colour-picker), [video frames](docs/en/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [hearing](docs/en/plugins.md#hidden-plugin-hearing) and [wordplay and jokes](docs/en/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Personalization](docs/en/features.md#personalization)**: tone, custom instructions, your nickname and pronouns, kept by every model in every chat
- **Memory** in three parts, each with its own switch: [Memory Summary, From Chats and Project Memory](docs/en/features.md#memory)
- **Projects**: [Local, Git Worktree, SSH and WSL environments](docs/en/git.md#environments-local-git-worktree-ssh-and-wsl), [Git and GitHub](docs/en/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) with pull requests, issues, Actions and PR Watch, and [Obsidian notes](docs/en/features.md#obsidian-notes)
- **Careful by default**: [the project's Markdown files read first](docs/en/agents.md#rules-files), [its own branch, the full test suite, a question before a pull request and the CI result after it](docs/en/git.md#the-ais-own-branch-tests-and-pull-requests), [a timer while it waits](docs/en/agents.md#waiting-with-a-timer), and [a reasoning trace for every answer](docs/en/agents.md#the-reasoning-loop-and-its-trace), with any model
- **Safety**: [permission presets, hard limits and the Sandbox](docs/en/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [honest work rules](docs/en/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (no cheating on tests) and [undo for the AI's file changes](docs/en/agents.md#undo-the-ais-file-changes)
- **While you wait**: [Block Cascade](docs/en/features.md#what-it-does) in the app and the [terminal](docs/en/cli.md#terminal-cli), and [chess](docs/en/features.md#what-it-does) against your model with a full game review
- **On your phone**: [Comedy Chat](docs/en/install.md#comedy-chat-the-android-app), the Android app for chats, with an API key or the models on your own PC
- **Everywhere**: the desktop app, the browser version and the [terminal CLI](docs/en/cli.md#terminal-cli), in 10 languages, on Windows, macOS and Linux

See [all features](docs/en/features.md#what-it-does).

### Documentation

| Page | What is in it |
| --- | --- |
| [Guide with pictures](https://1-7x2.github.io/comedy-harness/docs/guide/en/) | The basics, one at a time: messages, models, toggles, menus, right-click, permissions |
| [Install and start](docs/en/install.md) | Install it, start it, the setup and the uninstaller, moving to another device |
| [Features](docs/en/features.md) | Everything at a glance, chats, documents, Obsidian notes, shortcuts |
| [Agents and modes](docs/en/agents.md) | Modes, helper agents, automations, tools and guides on demand, honest work rules |
| [Models and providers](docs/en/models.md) | Providers, local model servers, prices, tool calling with small models |
| [Built-in tools](docs/en/tools.md) | REA, CodeGraph, MCP, the Browser tab, computer use, the media studio and more |
| [Hidden plugins](docs/en/plugins.md) | Vision, color picker, video frames, hearing, wordplay and jokes |
| [Environments, Git and GitHub](docs/en/git.md) | Local, Git Worktree, SSH, WSL, pull requests, issues, Actions, PR Watch |
| [Permissions and safety](docs/en/permissions.md) | Presets, hard limits, the Sandbox, trusting a folder |
| [Terminal CLI and commands](docs/en/cli.md) | The CLI, slash commands, `!command`, handoff and export |
| [Slash commands](docs/en/commands.md) | Every `/` command, and where it works |
| [Hooks, extensions and storage](docs/en/extend.md) | Hooks, extensions, webhooks, channels, storage and traces |
| [What's new and history](docs/en/changelog.md) | The newest rounds, how it was built |

### Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/1-7x2/comedy-harness/issues). Before you open a pull request, read the [contributing guide](CONTRIBUTING.md). To report a security problem, see the [security policy](SECURITY.md).

### License

Comedy Harness is [MIT licensed](LICENSE). The libraries bundled in `public/vendor/` keep their own licenses, listed in [LICENSES.txt](public/vendor/LICENSES.txt).
