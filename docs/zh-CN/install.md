<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 安装与启动

如何安装并启动 Comedy Harness（桌面应用、浏览器版或终端），安装程序和卸载程序会做什么，以及如何把聊天迁移到另一台设备。

**目录：** [安装](#install-it) · [启动](#start-it) · [安装程序和卸载程序](#the-setup-and-the-uninstaller) · [构建和使用安装程序](#building-and-using-the-installers) · [Android 应用 Comedy Chat](#comedy-chat-the-android-app) · [迁移到另一台设备](#moving-to-another-device) · [文件存放位置](#where-things-live)

<a id="install-it"></a>

## 安装

**Windows**，在 PowerShell 中：

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** 和 **Linux**，在终端中：

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

它会下载最新版本的安装程序，用 SHA-256 校验后打开。想要最新版本时，随时再运行一次即可：聊天和设置都会保留。每个版本的文件（包括便携版）也在这里： [Releases](https://github.com/1-7x2/comedy-harness/releases/latest)

<a id="start-it"></a>

## 启动

**桌面应用：** 从“开始”菜单或桌面（Windows）、“应用程序”（macOS）或应用列表（Linux）打开 **Comedy Harness**。便携版 zip 不需要安装：解压到任何地方或 U 盘，然后打开其中的 `Comedy Harness.exe`。

**浏览器版：** 在终端中输入 `comedy serve`，然后打开 http://127.0.0.1:7777。它与应用使用同样的聊天和设置。如果 Windows 占着这个端口，它会使用空闲端口，并在终端中显示地址。

**终端 CLI（内置）：** 点击侧边栏底部的 `>_` 按钮或输入 `/cli`，即可在单独的窗口中打开它，它和应用使用同样的聊天与设置。在终端里：`comedy` 打开交互式聊天，也可以运行任意 CLI 命令，例如 `comedy run "prompt"`、`projects`、`skills`、`fetch <url>`、`rea <file>`、`serve`、`--help`。

**提示中的链接：** 把链接和问题一起粘贴（`https://site.org What is this?`），代理会先打开链接，再根据页面内容回答，任何模型都适用。你输入的链接一旦确认指向真实存在的网站，就会和回答里的链接一样变成红色。

**更新：** 当 GitHub 上有比你的副本更新的发布版本，而且它的每项检查都通过时，专注模式左侧会出现 **更新** 按钮（CLI 的横幅也会显示 `Update Now (run 'comedy upgrade' to update version)`）。`main` 分支上尚未发布的更改不会显示任何内容。

**更新之后**，Comedy Harness 会在 Windows、macOS 和 Linux 上自动重新打开。在应用重新打开之前，会有一个小窗口显示正在做什么。如果更新失败，会打开你原来的版本。已安装的版本会下载新版本、校验、替换并重新打开；如果它无法写入自己的位置（系统软件包、AppImage），或者所在文件夹里还有其他文件，会告诉你文件在哪里。

**从源代码文件夹更新：** 在 Windows 上，`update.bat` 会关闭 Comedy Harness，并用文件夹里的代码构建应用。请先运行 `git pull`，或者用 `update.bat pull` 一次完成两步。如果你的电脑上也安装了 Comedy Harness，已安装的版本也会换成新的构建，因此从开始菜单打开的是同一个版本。如果已安装的版本更新、正在运行，或者文件夹不在 `main` 分支上，已安装的版本会保持不变。在 macOS 和 Linux 上，请用 `npm run package:mac` 或 `npm run package:linux` 构建应用，然后运行 `node scripts/installer/installed.mjs` 来更新已安装的版本。

**加载画面：** 应用打开时，会检查设置、聊天、模型、工具和网络连接是否都在并能正常工作。**跳过**（或 Esc）会立即关闭它；可在 **设置 → 通用** 中关闭。

应用、终端和浏览器版共用一个聊天与设置文件夹（见下文），所以在其中一处创建的聊天也会出现在其他地方。回复仍在流式输出时聊天就会保存，窗口关闭时还会再保存一次，所以即使崩溃或突然关闭，最多也只会丢失几秒钟的内容。如果某个聊天是在回复中途被关闭的，再次打开时会有提示（“Comedy Harness 关闭时，这条回复中断了。发送‘继续’可让它接着往下说。”）。

<a id="the-setup-and-the-uninstaller"></a>

## 安装程序和卸载程序

Windows 安装程序、从磁盘映像打开的 macOS 应用，以及 Linux 压缩包里的 **Comedy Harness Setup**（或其中的 `install.sh`），都会打开同一个安装窗口（`electron/setupmode.js`、`lib/setup/`）。它先询问语言和安装文件夹，然后显示一个清单：**Ollama**、**Obsidian**、**Git** 和 **GitHub CLI**。每一项都来自其制作者的官方发布，并在运行前与 GitHub 列出的 SHA-256 核对（在 Windows 上还会核对发布者的签名）；电脑上已有的会标明。Comedy Harness 自己的工具也总会一起装进它的数据文件夹，以后不会缺东西：电脑上没有足够新的 Node.js 时会装 Node.js，还有 CodeGraph、RTK，以及语言服务器和格式化工具。REA 不在其中：应用第一次启动时会自己安装 REA。

接着是指南：Ollama（启动、下载模型、在终端里和它对话）、Obsidian（库、文件夹、笔记、Markdown）和 GitHub（账号、`gh auth login`、`gh auth setup-git`、你的名字和邮箱），分别给出 Windows、macOS 和 Linux 的步骤。**设置 → 通用 → 设置指南…** 会在应用内打开另一份指南：如何在 Comedy Harness 中使用 Ollama、Obsidian 和 GitHub（该点哪里，以及可以直接放进消息框试试的问题），对于电脑上还没有的程序还有 **安装** 按钮。没有经过安装程序的副本（便携 zip、`.deb`）会在第一次启动时显示这份指南。安装程序还可以把 `comedy` 和 `gh` 命令加入终端，安装好的应用会在数据文件夹里保留一份普通的代码副本，所以没有源代码文件夹时终端 CLI 和 IDE 连接也能用。

**卸载**（“已安装的应用”，或 **设置 → 通用 → 卸载 Comedy Harness…**）会打开卸载窗口。它会移除 Comedy Harness 放到电脑上的一切：应用文件夹、安装它用的安装文件、它下载的程序、缓存、快捷方式和“已安装的应用”条目、开机启动、`comedy://` 链接、它在 IDE 和浏览器中的连接，以及 `comedy` 命令。删除后无法找回的内容会保留，除非你取消勾选：你的聊天、设置和密钥、AI 为你做的文件、`~/.comedy` 里你自己的技能和规则，以及 Git 工作树副本中未完成的工作。安装程序安装的程序（Ollama 及其模型、Obsidian、Git）只有在你勾选时才会删除；你的 Obsidian 库和项目永远不会被动。应用自己的文件夹会在窗口关闭后片刻删除。静默卸载会保留所有无法找回的内容：`"<dir>\Comedy Harness.exe" --uninstall --silent`（较早的安装还有 `"<dir>\uninstall.cmd" /S`）。

<a id="building-and-using-the-installers"></a>

## 构建和使用安装程序

每个操作系统在 `scripts/installer/` 下都有一个可选的独立安装程序脚本，只使用操作系统自带的工具（不需要下载 NSIS、WiX、Inno Setup 或 `appimagetool`）。它们接收一个已经打包好的应用文件夹（`--app <dir>`、`--out <dir>`），自己从不运行 `electron-packager`。

- **Windows：** `npm run installer` 构建 `dist/comedy-harness-<version>-windows-x64.exe`：一个带有应用图标和版本的小安装程序，用 Windows 自带的 C# 编译器（.NET Framework 4）编译，后面接着打包好的应用（一个 zip）。打开后，它会在一个带应用图标的小窗口后面把应用解压到临时文件夹，再从那里打开安装窗口。安装窗口自己把应用放进 `%LOCALAPPDATA%\Programs\Comedy Harness`（`lib/setup/place.js`，不运行脚本，也不弹出管理员提示），并创建开始菜单快捷方式（桌面快捷方式可选）和 **已安装的应用** 中的条目。在已有安装上运行更新的安装程序会原地更新，应用每次启动都会让“已安装的应用”里的版本保持最新，**立即更新** 之后也是如此。静默或脚本运行：`"comedy-harness-<version>-windows-x64.exe" /S`（装到之前安装的位置，否则装到默认文件夹），可加 `/D=<dir>` 以及 `/DESKTOP` 或 `/NODESKTOP`；`/Q` 也可以。静默卸载是 `"<dir>\Comedy Harness.exe" --uninstall --silent`。
- **macOS：** `npm run installer:mac`（在 macOS 上运行）使用 `hdiutil` 构建 `dist/comedy-harness-<version>-macos-x64.dmg` 和 `dist/comedy-harness-<version>-macos-arm64.dmg`，其中包含 `Comedy Harness.app` 和一个指向 `/Applications` 的链接。打开 `.dmg`，把应用拖进“应用程序”文件夹即可。应用和磁盘映像都显示应用的图标（`build/icon.icns`，由 `npm run icon` 生成）；以前 Mac 应用用的是 Electron 自己的图标。
- **Linux：** `npm run installer:linux`（在 Linux 上运行）会构建一个 Debian/Ubuntu 的 `.deb`（`dpkg-deb`：安装到 `/opt/comedy-harness/`，`/usr/bin/comedy-harness` 启动器通过 `ulimit` 禁用核心转储，包含 `.desktop` 条目、hicolor 图标，以及一个把 `chrome-sandbox` 设为 `root:4755` 的 `postinst` 脚本），以及一个按用户安装的 `.tar.gz`，附带 `install.sh` / `uninstall.sh`（`~/.local/opt/comedy-harness`、`~/.local/bin`、`~/.local/share/applications`、图标，无需 root；在 Ubuntu 24.04+ 上请查看 `install.sh` 打印的 `chrome-sandbox` 说明）。在 `.tar.gz` 里双击 **Comedy Harness Setup** 即可打开安装窗口，无需终端。`.deb` 带有 AppStream 数据（`/usr/share/metainfo`），所以打开它的软件安装器会显示应用的名称和图标。不构建 AppImage，因为它需要下载 `appimagetool`。
- **更新：** GitHub Releases 会同时发布便携的 `.zip` 压缩包（内置的自动更新程序优先使用它们）和上面这些安装程序，并附带 `SHA256SUMS`。

<a id="comedy-chat-the-android-app"></a>

## Android 应用 Comedy Chat

Comedy Chat 是手机上的 Comedy Harness，只用于聊天（`android/`）。`android/README.md` 说明了如何构建以及它的工作原理。

- **如何获取：** 在手机上打开 [Releases](https://github.com/1-7x2/comedy-harness/releases/latest)，下载 `comedy-chat-<version>-android.apk`，然后打开该文件。它不是来自 Play 商店，所以 Android 会询问一次是否允许你的浏览器安装应用。需要 Android 8 或更高版本。有新版本时，应用顶部会显示 **更新**（`lib/phoneupdate.js`）：应用会下载并检查它，Android 询问你之后，新版本就会覆盖旧版本。第一次时，Android 还会询问是否允许 Comedy Chat 安装应用。你的聊天会保留。
- **包含什么：** 聊天模式，带在手机本身运行的网页搜索、网络图片、你附加的照片、视频（逐帧）和文件、AI 制作的 Word、Excel 和 PowerPoint 文件以及图片和声音、个性化、记忆、国际象棋以及其他聊天命令，支持同样的十种语言。需要电脑的功能不包含在内：文件夹、命令、电脑操控、浏览器、其他模式，以及制作视频和 3D。
- **模型：** 云端模型使用 API 密钥。Android 会把密钥锁在手机上，密钥只发送给对应的提供商。你电脑上的模型通过同一个 Wi-Fi 使用，无需密钥。
- **连接你的电脑：** 在电脑上开启 设置 → 权限 → **手机上的 Comedy Chat**（默认关闭，`lib/phonemodels.js`）。在手机上打开 设置 → **你的电脑**，点按 **查找我的电脑** 并输入 6 位代码，或用相机扫描二维码。之后手机只能使用电脑上的模型：没有文件，没有聊天，没有命令，也不能下载或删除模型。
- **在手机上更方便**（`public/phoneways.js`）：点按聊天名称可打开它的菜单，里面有 **在此聊天中查找** 和 **分享…**；侧边栏中聊天旁的 **⋮** 也一样。滑动可打开和关闭侧边栏。相机在 **+** 旁边，在任何其他应用中使用分享，可把文字、链接、图片和文件放进消息框。AI 制作的内容，卡片上有 **打开**、**另存为…** 和 **分享…**。
- **使用时：** 电脑必须开机，并打开 Comedy Harness。连接使用普通 HTTP：请在家里使用，不要在公共 Wi-Fi 上使用。你在使用其他应用时，回答会继续进行，完成后会有通知。
- **数据是分开的：** 聊天、记忆和设置只保存在手机上，移除应用会把它们删除。请先用 **全部导出** 把它们保存到一个文件中。**全部导入** 可以在另一部手机上或电脑上的 Comedy Harness 中打开该文件，电脑上的文件也可以在手机上打开。聊天中显示的文件双向都会一起带走。

<a id="moving-to-another-device"></a>

## 迁移到另一台设备

**一次带走全部：** 顶部栏的 **全部导出** 会保存一个文件 `comedy-harness-everything-YYYY-MM-DD.zip`，包含你的设置和个性化、记忆、聊天及其图片、`Documents\Comedy Harness`、插件，以及你自己的代理和钩子。如果需要，还可以带上 Obsidian 仓库中的笔记（由你选择）和用密码锁定的 API 密钥。在另一台设备上，不管是什么系统，用 **全部导入** 打开这个文件。

那里已有的内容不会被替换：同名文件会以“名称 (imported)”放在你的文件旁边。只有设置会采用文件中的值，之前的设置会以 `settings-before-import.json` 保留在数据文件夹中。下载的工具和模型、日志、用于撤销的副本、受信任的文件夹和已配对的手机不在文件中。只导入你自己制作的文件，因为其中可能包含会运行程序的内容（钩子、自动化、MCP 服务器）。

**只要聊天：**

1. **⇅ 导入 / 导出 → 导出 → 所有聊天** 会保存 `comedy-harness-export-YYYY-MM-DD.json`。
2. 把这个文件复制到另一台设备（U 盘、电子邮件、云盘……）。
3. 在另一台设备上：**⇅ 导入 / 导出 → 导入**，然后把文件拖进去。

导入从不删除任何内容。如果某个聊天在两台设备上都有，较新的副本优先。如果某个聊天的工作文件夹在新设备上不存在，文件夹标签会变成黄色；点击它即可选择另一个文件夹。保存为 HTML 或 Markdown 的聊天也可以用同样的方式导入。

<a id="where-things-live"></a>

## 文件存放位置

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

每个数据文件夹包含：

- `sessions/*.json`：每个聊天一个文件（包括应用和终端 CLI 的聊天）
- `checkpoints/<chat>/`：AI 修改文件之前的副本（用于还原和 `/rewind`）
- `settings.json`：设置，包括你的 API 密钥（它们只保存在本地，并用你的 Windows 账户加密）。旧版单独保存的 DeepSeek 密钥会自动移入新的密钥列表
- `logs/crash.log`：是什么让应用、终端或浏览器版崩溃，包括时间、版本、系统和代码中的位置。第一次崩溃时才会出现，密钥会被去掉，也不会发送任何内容。**设置 → 通用 → 显示崩溃日志**会打开它所在的文件夹。Comedy Agent 有自己的日志，在 `~/.comedy-agent/logs/`

如果 7778 端口被占用，桌面应用的窗口会换到另一个端口继续工作。按 F12 打开它的开发者工具，按 Ctrl+R 重新加载。

设置 `COMEDY_DATA` 可以把数据保存在别处，设置 `COMEDY_PORT` 可以更改端口。

---

[所有页面](README.md) · [功能](features.md) →
