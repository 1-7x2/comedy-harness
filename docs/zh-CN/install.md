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

如何启动 Comedy Harness（桌面应用、浏览器版或终端），如何自己构建、使用安装程序，以及如何把聊天迁移到另一台设备。

**本页内容：** [启动](#start-it) · [安装程序和卸载程序](#the-setup-and-the-uninstaller) · [重新构建桌面应用](#rebuilding-the-desktop-app) · [构建和使用安装程序](#building-and-using-the-installers) · [迁移到另一台设备](#moving-to-another-device) · [文件存放位置](#where-things-live)

<a id="start-it"></a>

## 启动

**桌面应用（Windows）：** 打开 `dist/Comedy Harness-win32-x64/Comedy Harness.exe`。整个 `Comedy Harness-win32-x64` 文件夹都是便携的：可以复制到任何地方，或拷到 U 盘上，再把 `.exe` 固定到“开始”菜单或任务栏。它不需要 Node.js。

**一个启动器：** 双击 **`Comedy Harness.cmd`**。如果桌面应用已经构建好，它会打开桌面应用，否则打开浏览器版（`node server.js`，地址为 http://127.0.0.1:7777，只需要 Node.js 20+）。

**终端 CLI（内置）：** 点击侧边栏底部的 `>_` 按钮或输入 `/cli`，即可在单独的窗口中打开它，它和应用使用同样的聊天与设置。在终端里：`"Comedy Harness.cmd" cli` 打开交互式聊天，也可以运行任意 CLI 命令，例如 `"Comedy Harness.cmd" run "prompt"`、`projects`、`skills`、`fetch <url>`、`rea <file>`、`serve`、`--help`。

**提示中的链接：** 把链接和问题一起粘贴（`https://site.org What is this?`），代理会先打开链接，再根据页面内容回答，任何模型都适用。你输入的链接一旦确认指向真实存在的网站，就会和回答里的链接一样变成红色。

**更新：** 当 GitHub 上有比您的副本更新的发布版本，而且它的每项检查都通过时，专注模式左侧会出现 **更新** 按钮（CLI 的横幅也会显示 `Update Now (run 'comedy upgrade' to update version)`）。`main` 分支上尚未发布的更改不会显示任何内容。这个按钮会把源码文件夹更新到该发布版本，重新构建桌面应用，然后重新打开。单独运行 `update.bat` 会刷新软件包并重新构建，但不拉取；`update.bat pull` 会先获取 `main` 的最新状态。

**更新之后**，Comedy Harness 会在 Windows、macOS 和 Linux 上自动重新打开。如果更新失败，会打开你原来的版本。已安装的版本会下载新版本、校验、替换并重新打开；如果它无法写入自己的位置（系统软件包、AppImage），或者所在文件夹里还有其他文件，会告诉你文件在哪里。

**加载画面：** 应用打开时，会检查设置、聊天、模型、工具和网络连接是否都在并能正常工作。**跳过**（或 Esc）会立即关闭它；可在 **设置 → 通用** 中关闭。

桌面应用和浏览器版各自使用独立的聊天文件夹（见下文）。桌面应用启动时，会把浏览器版 `data/` 文件夹中的聊天合并进来（较新的副本优先），所以在任意一边创建的聊天都会出现在应用中。回复仍在流式输出时聊天就会保存，窗口关闭时还会再保存一次，所以即使崩溃或突然关闭，最多也只会丢失几秒钟的内容。如果某个聊天是在回复中途被关闭的，再次打开时会有提示（“Comedy Harness 关闭时，这条回复中断了。发送‘继续’可让它接着往下说。”）。

<a id="the-setup-and-the-uninstaller"></a>

## 安装程序和卸载程序

Windows 安装程序、从磁盘映像打开的 macOS 应用，以及 Linux 压缩包里的 **Comedy Harness Setup**（或其中的 `install.sh`），都会打开同一个安装窗口（`electron/setupmode.js`、`lib/setup/`）。它先询问语言和安装文件夹，然后显示一个清单：**Ollama**、**Obsidian**、**Git** 和 **GitHub CLI**。每一项都来自其制作者的官方发布，并在运行前与 GitHub 列出的 SHA-256 核对（在 Windows 上还会核对发布者的签名）；电脑上已有的会标明。Comedy Harness 自己的工具也总会一起装进它的数据文件夹，以后不会缺东西：电脑上没有足够新的 Node.js 时会装 Node.js，还有 CodeGraph、RTK，以及语言服务器和格式化工具。REA 不在其中：应用第一次启动时会自己安装 REA。

接着是指南：Ollama（启动、下载模型、在终端里和它对话）、Obsidian（库、文件夹、笔记、Markdown）和 GitHub（账户、`gh auth login`、`gh auth setup-git`、你的名字和邮箱），分别给出 Windows、macOS 和 Linux 的步骤。**设置 → 通用 → 设置指南…** 会在应用内打开另一份指南：如何在 Comedy Harness 中使用 Ollama、Obsidian 和 GitHub（该点哪里，以及可以直接放进消息框试试的问题），对于电脑上还没有的程序还有 **安装** 按钮。没有经过安装程序的副本（便携 zip、`.deb`）会在第一次启动时显示这份指南。安装程序还可以把 `comedy` 和 `gh` 命令加入终端，安装好的应用会在数据文件夹里保留一份普通的代码副本，所以没有源代码文件夹时终端 CLI 和 IDE 连接也能用。

**卸载**（“已安装的应用”，或 **设置 → 通用 → 卸载 Comedy Harness…**）会打开卸载窗口。它会移除 Comedy Harness 放到电脑上的一切：应用文件夹、安装它用的安装文件、它下载的程序、缓存、快捷方式和“已安装的应用”条目、开机启动、`comedy://` 链接、它在 IDE 和浏览器中的连接，以及 `comedy` 命令。删除后无法找回的内容会保留，除非你取消勾选：你的聊天、设置和密钥、AI 为你做的文件、`~/.comedy` 里你自己的技能和规则，以及 Git 工作树副本中未完成的工作。安装程序安装的程序（Ollama 及其模型、Obsidian、Git）只有在你勾选时才会删除；你的 Obsidian 库和项目永远不会被动。应用自己的文件夹会在窗口关闭后片刻删除。静默卸载会保留所有无法找回的内容：`"<dir>\Comedy Harness.exe" --uninstall --silent`（较早的安装还有 `"<dir>\uninstall.cmd" /S`）。

<a id="rebuilding-the-desktop-app"></a>

## 重新构建桌面应用

```bash
npm install
npm run icon
npm run package
```

`npm install` 会下载 Electron（约 110 MB）和 Electron Packager。浏览器版两者都不需要。运行 `npm run app` 可以直接从源码启动桌面应用，无需打包。

`npm run package` 还会设置应用的 Electron fuses（`scripts/fuses.mjs`：不能作为普通 Node 运行，不接受 `NODE_OPTIONS` 或调试器（inspector）参数，Cookie 加密，应用只能从自己的 `app.asar` 加载）。`npm run package:linux` 可以在任何电脑上构建 Linux 应用。`npm run package:mac` 需要 Mac，或者开启了开发者模式或拥有管理员权限的 Windows（macOS 应用包含符号链接，而 Windows 只允许这两种情况创建符号链接）。

<a id="building-and-using-the-installers"></a>

## 构建和使用安装程序

每个操作系统在 `scripts/installer/` 下都有一个可选的独立安装程序脚本，只使用操作系统自带的工具（不需要下载 NSIS、WiX、Inno Setup 或 `appimagetool`）。它们接收一个已经打包好的应用文件夹（`--app <dir>`、`--out <dir>`），自己从不运行 `electron-packager`。

- **Windows：** `npm run installer` 构建 `dist/Comedy Harness Setup <version>.exe`：一个带有应用图标和版本的小安装程序，用 Windows 自带的 C# 编译器（.NET Framework 4）编译，后面接着打包好的应用（一个 zip）。打开后，它会在一个带应用图标的小窗口后面把应用解压到临时文件夹，再从那里打开安装窗口。安装窗口自己把应用放进 `%LOCALAPPDATA%\Programs\Comedy Harness`（`lib/setup/place.js`，不运行脚本，也不弹出管理员提示），并创建开始菜单快捷方式（桌面快捷方式可选）和 **已安装的应用** 中的条目。在已有安装上运行更新的安装程序会原地更新，应用每次启动都会让“已安装的应用”里的版本保持最新，**立即更新** 之后也是如此。静默或脚本运行：`"Comedy Harness Setup <version>.exe" /S`（装到之前安装的位置，否则装到默认文件夹），可加 `/D=<dir>` 以及 `/DESKTOP` 或 `/NODESKTOP`；`/Q` 也可以。静默卸载是 `"<dir>\Comedy Harness.exe" --uninstall --silent`。
- **macOS：** `npm run installer:mac`（在 macOS 上运行）使用 `hdiutil` 构建 `dist/Comedy Harness-<version>-x64.dmg` 和 `dist/Comedy Harness-<version>-arm64.dmg`，其中包含 `Comedy Harness.app` 和一个指向 `/Applications` 的链接。打开 `.dmg`，把应用拖进“应用程序”文件夹即可。应用和磁盘映像都显示应用的图标（`build/icon.icns`，由 `npm run icon` 生成）；以前 Mac 应用用的是 Electron 自己的图标。
- **Linux：** `npm run installer:linux`（在 Linux 上运行）会构建一个 Debian/Ubuntu 的 `.deb`（`dpkg-deb`：安装到 `/opt/comedy-harness/`，`/usr/bin/comedy-harness` 启动器通过 `ulimit` 禁用核心转储，包含 `.desktop` 条目、hicolor 图标，以及一个把 `chrome-sandbox` 设为 `root:4755` 的 `postinst` 脚本），以及一个按用户安装的 `.tar.gz`，附带 `install.sh` / `uninstall.sh`（`~/.local/opt/comedy-harness`、`~/.local/bin`、`~/.local/share/applications`、图标——无需 root；在 Ubuntu 24.04+ 上请查看 `install.sh` 打印的 `chrome-sandbox` 说明）。在 `.tar.gz` 里双击 **Comedy Harness Setup** 即可打开安装窗口，无需终端。`.deb` 带有 AppStream 数据（`/usr/share/metainfo`），所以打开它的软件安装器会显示应用的名称和图标。不构建 AppImage，因为它需要下载 `appimagetool`。
- **更新：** GitHub Releases 会同时发布便携的 `.zip` 压缩包（内置的自动更新程序优先使用它们）和上面这些安装程序，并附带 `SHA256SUMS`。

<a id="moving-to-another-device"></a>

## 迁移到另一台设备

1. **⇅ 导入 / 导出 → 导出 → 所有聊天** 会保存 `comedy-harness-export-YYYY-MM-DD.json`。
2. 把这个文件复制到另一台设备（U 盘、电子邮件、云盘……）。
3. 在另一台设备上：**⇅ 导入 / 导出 → 导入**，然后把文件拖进去。

导入从不删除任何内容。如果某个聊天在两台设备上都有，较新的副本优先。如果某个聊天的工作文件夹在新设备上不存在，文件夹标签会变成黄色；点击它即可选择另一个文件夹。

<a id="where-things-live"></a>

## 文件存放位置

- **桌面应用：** `%APPDATA%\Comedy Harness\data\`
- **浏览器版：** `server.js` 旁边的 `data/`

每个数据文件夹包含：

- `sessions/*.json`：每个聊天一个文件（包括应用和终端 CLI 的聊天）
- `checkpoints/<chat>/`：AI 修改文件之前的副本（用于还原和 `/rewind`）
- `settings.json`：设置，包括你的 API 密钥（它们只保存在这台电脑上，并用你的 Windows 账户加密）。旧版单独保存的 DeepSeek 密钥会自动移入新的密钥列表

如果 7778 端口被占用，桌面应用的窗口会换到另一个端口继续工作。按 F12 打开它的开发者工具，按 Ctrl+R 重新加载。

设置 `COMEDY_DATA` 可以把数据保存在别处，设置 `COMEDY_PORT` 可以更改端口。

---

[所有页面](README.md) · [功能](features.md) →
