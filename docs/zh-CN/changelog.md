<p align="center">
  <a href="../zh-CN/changelog.md">中文（简体）</a> |
  <a href="../en/changelog.md">English</a> |
  <a href="../fr/changelog.md">Français</a> |
  <a href="../de/changelog.md">Deutsch</a> |
  <a href="../id/changelog.md">Bahasa Indonesia</a> |
  <a href="../ja/changelog.md">日本語</a> |
  <a href="../ko/changelog.md">한국어</a> |
  <a href="../pt/changelog.md">Português</a> |
  <a href="../ru/changelog.md">Русский</a> |
  <a href="../es/changelog.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 新功能与历史

最新几轮的功能、Comedy Harness 是如何构建的，以及从 Local AI Studio 继承过来的内容。

**目录：** [2027 年 1 月新增：AI 制作的工具、终端里的消息框、基准测试、长文件](#new-in-january-2027) · [2026 年 12 月的新功能：代码模式、通过 ACP 连接 IDE、离线提示、更新按钮、环境置顶](#new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins) · [更早的新功能](#earlier-additions) · [它是如何构建的](#how-it-was-built) · [来自 Local AI Studio](#from-local-ai-studio)

<a id="new-in-january-2027"></a>

## 2027 年 1 月新增：AI 制作的工具、终端里的消息框、基准测试、长文件

- **Word、Excel 和 PowerPoint 转 PDF**（`lib/officepdf.js`、`lib/officehtml.js`、`lib/slidehtml.js`）：有 Word、Excel、PowerPoint 或 LibreOffice 之一时，由它生成 PDF。没有的话，Comedy Harness 自己排版。附加到聊天里的文件也可以。见[文件、文档和数据](tools.md#files-documents-and-data)。
- **照片**（`lib/tools/picturemarks.js`、`lib/vision/faces.js`）：在照片上写字，遮住人脸、车牌或名字，把几张拼在一起，并把你自己的照片放进 AI 画的图里。
- **精确的答案**（`public/exactly.js`、`lib/tools/small.js`、`public/codebox.js`）：字数是数出来的，列表是排出来的，不是猜的。还有只有你能看到的密码、二维码，以及用一小段代码计算。见[精确的答案](tools.md#exact-answers)。
- **过旧和不安全的软件包**（`lib/packagefiles.js`、`lib/packageholes.js`）：项目中哪些软件包过旧或有已知安全漏洞，哪个版本修复了它，支持十种编程语言。
- **代码会等你同意**（`lib/codecalls.js`）：`run_code` 里需要你许可的脚本会显示平常的卡片并等待，而不是失败。AI 还可以停止它启动的助手，或说明其进度（`public/helpers.js`）。
- **修复：** 一个写错的公式不再让整个 Excel 文件打不开（`lib/sheetformulas.js`，已用 Excel 本身核对）。XLOOKUP、TEXTJOIN 等较新的函数在 AI 生成的文件里能用了，整列的公式会使用各行自己的单元格。“把这个 Word 文件做成 PDF”不再生成新的 Word 文件。封闭盒子里的代码无论在哪个 Node 版本上都不能结束其他程序或联网，第五个聊天运行代码也不再中断第一个聊天的代码。倾斜照片上的文字能在正确的位置找到。像“1 / 36 = 2.78%”这样正确的回答不再被“更正”，给 AI 的隐藏提示也不会再出现在回答的末尾。AI 在终端里生成的 Excel 文件现在行列正确：以前那里没有告诉小模型这种文件是什么样子。在 Windows 上，带“:”的文件名不再把整个文件藏进一个空文件里（`lib/pathguard.js`）。读取 Mac 上浏览器生成的 PDF 时，同一行的词不再被拆开（`lib/pdftext.js`）。
- **直接让它处理应用本身的事**（`lib/tools/apptools.js`）：重命名、归档或删除聊天，更改设置，设置不需要 AI 的提醒，或者询问 Comedy Harness 里某个功能怎么用：AI 会在应用自己的指南里查找。见 [Comedy Harness 本身](tools.md#comedy-harness-itself)。
- **网页搜索更进一步**（`public/searchnarrow.js`、`public/weburls.js`）：只查一个网站，只看新的，页面是什么时候的，向很长的页面提问，一次最多读六个页面。搜索文件时也会查看 PDF、Word、Excel 和 PowerPoint 里的内容（`lib/searchdocs.js`）。
- **ZIP 文件、下载和笔记**（`lib/tools/zipfiles.js`、`lib/tools/download.js`、`lib/noteedit.js`）：查看、解压或制作 ZIP 文件，经你同意后下载文件，以及在 Obsidian 中修正、重命名、移动或删除笔记。AI 还会在官方列表中查找 MCP 服务器（`lib/mcpregistry.js`），并查看你的电脑配置（`lib/pcinfo.js`）。
- **AI 知道现在几点**（`public/clocknote.js`），其他城市的时间也知道，不需要联网。
- **已修复：** AI 的通知现在真的会出现在桌面上。带照片的长聊天不再拖慢手机（`lib/chatphotos.js`）。`docker compose up` 和 `docker build` 在下载镜像前只问一次（`lib/dockerneeds.js`）。终端里更改的设置会在 30 秒内传到正在运行的应用。如果小模型只是说自己给聊天改了名或设了提醒，就必须真的去做，否则应用会在回答下方写明还没有完成（`public/onlysaid.js`）。查找合适工具时，73 件日常事以前只能找到 30 件，现在十种语言都能全部找到。**设置 → 你的浏览器** 中的 **在 Chrome 中设置**（或其他浏览器）会等待启动较慢的浏览器，不再在 12 秒后放弃（`lib/extensionspage.js`）。
- **AI 会制作自己的工具**（`public/owntools.js`、`lib/ownstore.js`）：当没有工具能做你需要的事时，它会做一个，每个模型都能使用并修理它。每次使用都会先问你。请看 [AI 制作的工具](tools.md#tools-an-ai-makes)。
- **终端有了消息框**（`lib/cli/messagebox.js`）：Shift+Enter 换行，`/` 和 `@` 有菜单，会给出建议，AI 工作时也可以输入。`comedy` 会从干净的屏幕开始。请看 [终端 CLI](cli.md#terminal-cli)。
- **基准测试**（`lib/benchmark.js`、`/benchmark`）：哪条命令更快、改动前后的差别、页面打开需要多久，以及模型每秒写多少个 token。请看 [基准测试](tools.md#benchmark-is-it-faster-now)。
- **网页搜索会找你真正想问的**（`public/searchwords.js`、`lib/exactplaces.js`、`lib/exactnow.js`）：AI 会用自己的话从多个角度搜索，而不是照抄你的句子，接着问的问题也知道指的是什么。版本、天气和汇率来自准确知道它们的地方。
- **长文件和大表格**（`public/attachedtext.js`、`lib/readlines.js`）：很长的附件会被搜索，而不是以错误告终；在大文件里计数的代码能看到整个文件。
- **GitHub、GitLab、Gitea 和 Forgejo**：AI 无需克隆就能读取仓库、撰写 Release，并查看有什么在等你处理（`lib/hostcode.js`）。请看 [Git 和 GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)。
- **更少的询问**（`public/approval.js`）：只在 Comedy Harness 内部进行的事，例如内置浏览器、记忆和助手，不再询问。在网站上购买、发送或删除东西仍会询问。
- **Comedy Chat 只用一种语言，也只更新一次**（`lib/phoneupdate.js`、`MainActivity.java`）：Android 在应用里显示的文字会跟随你选择的语言；新版本在应用内下载，所以浏览器标签页不会再次询问。
- **已修复：模型在回答里留下的东西**（`public/leaks.js`、`public/steer.js`）：孤零零的 `>`、只给模型看的备注、空的报告。聊天模式开始时只用三分之一的 token，所以小模型能记住更多。像“截个图”或“5 分钟后提醒我”这样的简短要求，在每种语言里都能得到所需的工具。不支持工具的模型在终端的聊天模式里也能回答。耗时太久的网站可以再问一次。
- **在部分 Mac 上已修复**（`lib/hiddenbrowser.js`）：在那里，链接也会在你看得见的地方打开。macOS 会自行给磁盘类型编号，而 Comedy Harness 只认识常见的那个编号。编号不同时，链接仍可能在隐藏的浏览器里打开，屏幕上什么也不会出现。

<a id="new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins"></a>

## 2026 年 12 月的新功能：代码模式、通过 ACP 连接 IDE、离线提示、更新按钮、环境置顶

- **已修复：设置检查说 WSL 里没有 Linux**（`lib/wsl.js`、`lib/desktoptools.js`、`lib/remote.js`）。如果唯一的一个是 Docker Desktop 留给自己用的 Linux，现在会如实说明，并告诉你怎样安装自己的。此外，WSL 里的命令会丢掉每个 `$`，名称里有空格的文件夹在 WSL、SSH 和容器里都打不开，搜索 `*.{js,ts}` 或 `\d` 也什么都找不到。
- **已修复：应用和终端会互相覆盖**（`lib/settingskeeper.js`、`lib/chatstore.js`）。在一边保存的密钥、自动化或设置，另一边再保存时就没了；在两边都打开的聊天里写的内容也一样。现在全都保留。有错误的 `settings.json` 会保存为 `settings-unreadable.json`；以前它会被默认设置取代，密钥、记忆和自动化就都没了。
- **已修复：撤销和放弃更改可能会丢失文件**（`lib/snapshots.js`、`lib/git.js`、`lib/worktrees.js`）。撤销会用 Git LFS 指针覆盖真正的文件，改变 Windows 的换行符，并在 `.gitignore` 更改后删除更早的文件。放弃 `app/[id]/page.js` 时，`app/i/page.js` 也会被放弃。助手在自己的副本里自行提交的内容会丢失。
- **更安全：只运行你允许的内容**（`public/approval.js`、`public/permrules.js`、`public/classify.js`、`lib/sanitize.js`、`lib/phone.js`）。`git status; anything` 会不经询问就运行，`deny edit_file(…)` 这样的规则挡不住其他工具，手机上只显示长命令的开头。现在，凡是会清空驱动器或主文件夹的命令，无论怎么写，Auto 都会拒绝。分享的聊天、崩溃日志和支持文件包会隐藏所有提供商的密钥。
- **已修复：为 bash 写的命令在 Windows 上效果相同**（`lib/shellfix.js`、`lib/terms.js`、`lib/previewmcp.js`）。`grep -v` 显示的正好相反，`rm -rf dist 2>/dev/null` 什么也没删除，`2>&1` 把成功变成失败，`>` 写出的文件其他程序读不了。开发服务器可以用 `npm` 启动，在 `::1` 上也能找到，并随终端一起结束。
- **已修复：记忆会保留，搜索适用于所有语言**（`lib/memorystore.js`、`public/textrules.js`、`lib/obsidian.js`、`public/recalldates.js`）。整理时，两条讲不同事情的记忆会被丢掉一条。在 Obsidian 仓库里，带 ü、é 或 ñ 的词和所有韩语内容都找不到；AI 也找不到以前用韩语、日语、中文、俄语或泰语进行的聊天。“从周二”现在表示从那天起的每一天。
- **已修复：开头带有不可见标记的文件也能读取**（`lib/mcpservers.js`、`lib/mcp.js`、`lib/forge.js`、`lib/office/pptx.js`、`lib/secrets.js`、`cli.js`）。记事本和 PowerShell 会加上这个标记，于是 MCP 服务器、钩子、技能和代理会不声不响地消失。此外：重新启动的 MCP 服务器无需重启应用即可继续使用，能连接使用自己 SSH 端口的 GitLab 或 Gitea 服务器，第一张幻灯片会保留要点，较长的登录令牌在 Mac 上也会加密，终端在首次启动后也能关闭。
- **Docker 下载镜像前会先询问**（`lib/dockerimages.js`、`lib/docker.js`、`lib/remote.js`）。以前缺少镜像时，环境的容器或 AI 的 `docker run` 会一声不响地下载。现在和其他下载一样，会先问你，在终端和代码编辑器里也一样。同时修复：通过 SSH、在 WSL 或容器里的聊天会说文件夹不存在，它的自动化从不运行，终端还会在错误的文件夹里继续聊天。
- **已修复：应用还在启动时你开始做的事会保留下来**（`public/app.js`）。在加载画面点了**跳过**之后，或在较慢的电脑上，全部加载完时起始页会盖在上面：刚发出的消息像是不见了，打开的聊天又关上了，输入的文字也被清空。Comedy Chat 也一样。
- **已修复：更新按钮会获取最新版本**（`public/app.js`）。找到的更新会记住半小时，而 Comedy Chat 提供的就是那一个：1.0.67 已经发布，1.0.65 却只拿到 1.0.66，所以要更新两次。现在按下按钮时会再问一次，Comedy Harness 早就这样做了，按钮的提示也会显示新的版本号。
- **已修复：在 Windows 上，“停止”不会再结束别的程序**（`lib/tasks.js`）。Windows 会把已结束程序的编号给新的程序。当命令的 shell 已经不在时，“停止”或关闭应用可能会结束当时占用这个编号的程序。现在只按编号停止仍在运行的程序。
- **已修复：大照片不再拖住回答**（`public/chatkeeping.js`、`public/photosonce.js`）。AI 写作时，聊天每 2 秒保存一次，连同照片一起。较慢的手机或电脑保存一次所需的时间更长，于是保存任务堆积起来：回答被挡在后面停住不动，结尾也很晚才保存。现在一次只保存一个，保存花的时间长，间隔也会更长。照片也只会向应用的服务器发送一次，而不是每次保存、每次查看、每次提问都发送：一个回答只需 6 MB，而不是 79 MB。Comedy Chat 也一样。
- **已修复：两个程序可以同时拍摄网页**（`lib/shot.js`）。以前应用和终端在同一时刻拍摄时，后一个只会得到错误提示，而没有图片。现在两者都能得到图片。
- **Comedy Chat 能做的更多了，而且更像手机应用**（`public/phoneways.js`、`lib/media/renderphone.js`、`android/`）。AI 可以在那里制作 Word、Excel 和 PowerPoint 文件、图片和声音，还能用手机自带的声音说一句话，每个都有 **打开**、**另存为…** 和 **分享…**。它可以更仔细地查看视频的某一帧。你在使用其他应用时，回答会继续进行，完成后会有通知。相机在 **+** 旁边，其他应用的分享可以把内容带进来，点按聊天名称会打开菜单，滑动会打开侧边栏。AI 正在写的时候，圆形按钮会发送你输入的内容。
- **已修复：Comedy Chat 有时无法加载，只有强行停止才有用**（`android/java/…/Net.java`、`public/app.js`）。有的地址接受连接后却一直不说话，比如正在休眠的电脑，它会拖住应用自己的文件，启动时也要等它 20 秒以上。现在应用不再等待没有回应的地址就会打开，它们的模型到了再取，在电脑上也一样。如果启动仍然卡住，或者你回来时页面没有反应，应用会自己重新启动。
- **在 Comedy Chat 中修复，Comedy Harness 也一并修复**（`public/style.css`、`public/phone.js`、`lib/routes/files.js`）：在图片上做标记的工具栏能放进手机屏幕和窄窗口，所有工具在一行，**保存** 在下面。**检查提供商**、**在此聊天中查找** 和菜单里的长名称也都放得下。**另存为… → Word 文档** 又能用了。在手机上，消息里有链接时不再弹出电脑版的侧面板，应用在各处都自称 Comedy Chat，AI 也不再听说只有电脑才有的工具。
- **全部导出和全部导入会在手机和电脑之间带上聊天中显示的文件**（`lib/everything.js`）。导入电脑上的文件后，手机会得到聊天中显示的 Word 文件、图片和声音，可以直接打开、保存和分享。电脑文件夹里的其他内容留在电脑上。如果这里已经有同名文件，聊天现在会显示它自己的那个，而不是另一个。来自手机、macOS 或 Linux 的聊天，在 Windows 上也能重新找到文件。
- **你的每条消息下都有回退，而且会撤回一切**（`public/rewindall.js`、`public/rewind.js`、`lib/rewindworld.js`）：聊天、文件，以及 AI 在这条消息之后启动的内容。后台任务和助手会停止，它启动的聊天会移到“最近删除”，它安排或记住的内容恢复原样。会先用列表列出全部内容，让你选择 **是** 或 **不**。AI 仍在工作时也可以使用，消息会连同它的文件和引用一起回到输入框。你在 AI 工作时发送的消息现在也有 **复制**、**引用**、**编辑** 和 **创建分支**。`/rewind` 也是如此，终端中也一样。
- **别人的聊天文件不能再允许工具**（`lib/chatstore.js`）：导入时会去掉其中关于已允许工具的内容。“全部导入”会保留你自己的。
- **刚安装后使用“全部导入”会丢失图片**（`lib/everything.js`）：应用刚安装时会整理一次自己的文件夹，把刚导入的内容移走，聊天就找不到它们了。现在会先整理。另外，没有项目时制作的图片、声音或视频会直接放进 `Images`、`Sounds` 或 `Videos`，而不是 `media` 文件夹（`lib/media/index.js`）。
- **Comedy Chat 能自己打开图片、在网上找图片，并且只告诉 AI 手机上有的功能**（`public/phonetools.js`、`lib/vision/unix.js`）：调色板、取色器以及给看不到图片的模型的说明，之前在手机上遇到大于约 900 × 900 像素的图片就会失败；搜索图片总是失败；回退也不会撤回 AI 制作的文件。没有网络时，列表也只显示手机上有的内容。
- **没有网络时，Comedy Chat 有自己的提示**（`public/phoneoffline.js`）：说明哪些功能仍可使用，并有一个打开 Android 网络设置的按钮。以 `!` 开头的消息在那里就是普通消息，来自电脑的聊天也不再显示手机上无法使用的按钮，例如批准计划。
- **已修复**：**工具** 旁边的数字会立即显示，不必先打开它的窗口；Comedy Chat 现在也有 **工具**，位于 **斜杠技能** 上方（`public/toolswindow.js`）。在手机上，消息下方的按钮不再需要鼠标才会出现。AI 工作时，**编辑** 和 **创建分支** 会隐藏：那时发送的修改会作为新消息发给 AI，而下一条会替换旧消息。当消息前面有应用自己的一行时，切换消息版本的按钮也不再消失。
- **Comedy Chat 的修复，Comedy Harness 也一并修复**（`lib/selfupdates.js`、`public/style.css`）：新版本发布后大约一分钟，就会出现 **更新**。以前“没有新内容”会被记住半小时，即使你关闭应用再重新打开也一样；在电脑上，它在重新启动后有效五分钟。此外，消息框会留在键盘上方。以前在开始画面上它被键盘挡住，在电脑的矮窗口中则看不见。
- **macOS 和 Linux 的修复**（`lib/media/unixfonts.js`、`lib/worktrees.js`）：3D 文字能找到已安装的字体，对于只有 Windows 才有的字体，会使用相似的字体。**Sandbox** 权限允许命令使用 `/dev/null` 和已安装的程序。在 Linux 上，结构搜索不再把系统自带的 `sg` 当成 ast-grep，MP4 视频有声音了，旧的 `images` 文件夹会并入 `Images`。在所有系统上，通过链接打开项目时，助手会在正确的文件夹中工作；即使数据文件夹位于链接之后，`run_code` 也能启动。
- **修复**：视频不会再以空白的状态交给你（`lib/media/renderhost.js`）。以前，如果在制作视频或图片时浏览器的图形部分停止工作（例如在非常繁忙的电脑上），文件虽然有全部的帧，但上面什么都没有；现在会重新制作。在使用 Apple 自研芯片的 Mac 上，C 和 C++ 也有了语言服务器（`lib/codetools.js`），AI 在页面字段中输入的内容会替换原有的内容（`lib/browserops.js`）。
- **在 Mac 上，链接会在你看得见的地方打开**（`lib/hiddenbrowser.js`）。Comedy Harness 用一个隐藏的浏览器制作图片、视频和 PDF。如果它比你的浏览器先启动，macOS 就会把本该给你的浏览器的一切都交给它：链接、对浏览器图标的点击、**你的浏览器** 中的 **设置**。这时屏幕上什么也不会出现。现在，隐藏的浏览器算作一个单独的应用。
- **繁忙电脑上的语音**（`lib/media/sound/speech.js`）：电脑自带的语音现在有两分钟的启动时间，而不是半分钟。在 macOS 和 Linux 上，语音启动太慢时，也不再说成“没有语音”。
- **全部导出和全部导入重新完整了**（`lib/everything.js`）：代码模式为项目保存的内容、棋盘声音的设置，以及手动写入 `settings.json` 的设置都会一起带走。随文件而来的插件市场会提示获取其列表，而不是显示错误。在 Comedy Chat 中，这两个窗口使用与电脑上相同的名称，并省略手机上没有的内容（`public/phone.js`）。
- **AI 书写时你可以安心阅读**（`public/follow.js`）。你的消息会移到顶部，回答在它下方增长，页面停留在你阅读的位置，Comedy Harness 和 Comedy Chat 都是如此。**跳到最新消息** 会跟随回答，直到你滚动为止。模型用字节写出的字符，例如 `<0xF0><0x9F><0x94><0x80>`，会显示为它本来的样子：🔀（`public/leaks.js`）。无论模型怎么写，提示框的外观都一样；较长的模型名称在模型菜单中独占一行，不再被截断。
- **回答中不再出现模型内部的标记**（`public/leaks.js`）：`<|im_start|>assistant` 或 Gemma 4 的 `<|turn>` 之类的聊天标记、用自有标记写的思考、`Ġ` 和 `âĢĻ` 之类的字符，以及 `【4†source】` 之类的来源标记，都已从回答、思考、聊天名称、摘要、`/btw`、复制内容和旧聊天中消失，窗口、Comedy Chat、终端和你的 IDE 中都是如此。代码中的空行保持模型所写的样子。Comedy Chat 侧边栏中 **记忆** 下方的 **斜杠技能** 会显示所有可用的命令。
- **Comedy Chat 不再有电脑的残留**（`public/phone.js`、`MainActivity.java`）。**+** 提供 **照片和视频**（使用 Android 自带的照片选择器）和 **文件**。选中文字时只有一个工具条，即 Android 自己的，**就此提问** 就在复制旁边。按键名称、文件夹、编辑器等电脑用语已从菜单和文字中消失，十种语言都是如此。
- **修复**：**设置 → 模型和密钥** 中的 **上下文长度** 会高亮你选择的数字（`public/sliders.js`）。以前在 256k 时变白的是 4k，而点击上方 **网页搜索** 滑块的数字也会改变上下文长度。此外，在 Comedy Chat 中，**全部导入** 从电脑项目带来的聊天现在与其他聊天一起显示在列表中。
- **Comedy Chat 在真实手机上使用第一天之后的修复**（`android/java/comedy/harness/chat/Knock.java`、`lib/pclink.js`、`public/phone.css`）：**查找我的电脑** 大约一秒就能找到电脑。以前它会逐个询问 Wi-Fi 中每个地址的名称，电脑的回答排在所有空地址后面；现在 Android 会同时尝试所有地址。较长的模型名称、聊天名称、提示以及 **/** 菜单中的说明都能完整显示，十种语言都是如此。搜索按钮会打开侧边栏，让你看到正在输入的内容；在侧边栏已关闭的电脑上也一样。带箭头的字段中的文字现在居中。加载画面中不再有 **工具**，帮助和游戏说明的是手指操作，而不是按键。
- **Android 应用 Comedy Chat 的第一个版本**（`android/`、`lib/phonemodels.js`、`lib/pclink.js`、`public/phone.js`）。手机上的 Comedy Harness，只用于聊天，支持同样的十种语言：聊天模式，带网页搜索、文件、个性化和记忆。云端模型使用由 Android 锁定的 API 密钥，你电脑上的模型通过同一个 Wi-Fi 使用：在 **设置 → 权限** 中开启 **手机上的 Comedy Chat**，然后用代码或相机配对。聊天留在手机上，**全部导出** 和 **全部导入** 可以把它们带到另一部手机或电脑上，再带回来。每个发布版本中都有它：`comedy-chat-<version>-android.apk`；有新版本时，应用会显示 **更新**。参见 [Android 应用 Comedy Chat](install.md#comedy-chat-the-android-app)。
- **修复**：如果在即将下载代码工具时连接中断（例如电脑刚从睡眠中恢复），应用会立即再试一次（`lib/codetools.js`）。以前要等六个小时。
- **修复**：**设置 → 模型和密钥** 中的 **你的提供商** 只保留真正的密钥（`lib/keycheck.js`）。以前，只要保存设置时表单里正显示着 **Custom**，它就会以“无密钥”被添加，**移除** 之后还会再出现。现在保存密钥之前会先询问提供商：被拒绝的密钥不会保存，在应用中和使用 `comedy keys add` 时都一样。**全部导出** 会等进度条真正画满之后才询问保存位置，在较慢的电脑上也是如此。另外，**代理** 这个模式现在叫 **代理模式**，与其他四个一致。
- **修复**：你最后打开的窗口或标签页会保持不变（`public/windowturn.js`）。以前，如果前一个加载较慢，它会晚一步出现并盖住新的那个：例如记忆盖住设置，或者在 **自定义** 中跳回前一个标签页。另外，打开 **全部导出** 时后台不再出错（`public/everythingwindow.js`）。
- **“设置”会直接打开扩展页面，适用于所有基于 Chromium 的浏览器**（`lib/extensionspage.js`, `lib/addressbar.cs`，扩展 1.2.3）。**设置 → 你的浏览器** 中的 **在 Chrome 中设置** 现在会到达那个页面。以前浏览器只显示一个新标签页，因为浏览器不接受由程序传来的这个地址。使用 Wayland 的 Linux 不允许一个程序在另一个程序中输入：在那里，应用会显示该地址并提供 **复制**。Opera 和 Opera GX 有自己的按钮，电脑上找到的其他基于 Chromium 的浏览器也有。Firefox 和 Safari 无法使用，窗口中也写明了这一点。在终端中，`comedy browser setup chrome` 可以做同样的事。另外，已连接的 Brave 或 Opera GX 会显示自己的名字，而不是“Chrome”或“Opera”。
- **移除时扩展也会一起消失**（扩展 1.2.2）。现在，在 **设置 → 你的浏览器** 中点击 **移除**、使用 `comedy browser remove` 或卸载程序后，Comedy Harness Bridge 会自动从浏览器的扩展页面消失：浏览器打开时只需几秒，否则在它下次启动时。以前，打开着的浏览器会把它留在列表中，但它什么也不做。另外，应用更新期间一直打开的浏览器无需重启就会加载新扩展。
- **在你的 PC 上运行的网页搜索**（`lib/localsearch.js`、`rust/pages.rs`）。无需密钥、账号，也无需安装，在 Windows、macOS 和 Linux 上都一样：它同时询问多个搜索引擎，丢弃与问题无关的列表，并自己阅读最好的网页。一个带两个手柄的滑块决定每个回答带来多少条结果，从 1 到 50，用**自定义数量**则可填 500 以内的任意数字。参见[内置网页搜索](tools.md#web-search-more-providers)。
- **应用能做的，终端也能做**（`lib/cli/`）。`comedy settings`、`comedy export-all`、`comedy import-all`、`comedy storage`、`comedy crash-log`、添加和移除项目与 MCP 服务器、`/browser` 和 `/chess`。`comedy help` 现在会显示帮助；以前“help”这个词会被发给模型。只有应用窗口能做的事，连同原因都写在 `public/toolparity.js` 中。参见[终端 CLI](cli.md#terminal-cli)。
- **修复**：浏览器打开时，在 **设置 → 你的浏览器** 中点击 **移除**。窗口仍然显示“已连接”，**移除** 按钮却不见了，下次启动时又会全部重新设置。现在浏览器会立即断开，并保持移除状态；应用运行时，`comedy browser remove` 也是如此。另外，通过 **设置** 中的搜索打开的设置项会以更亮的粉色亮起，并带有边框，一眼就能看到。
- **你的浏览器** 现在也会照它说的去做（扩展 1.2.1，更新后浏览器会自动加载）：连接了两个浏览器时，AI 会一直使用同一个，不再来回切换；已关闭的浏览器不再显示为已连接。在网页中，按标签填写字段、按显示的文字在列表中选择以及返回上一页都能正常工作。密码框即使正在显示密码，AI 也不会填写。终端和 IDE 也可以使用已连接到运行中应用的浏览器。
- **额外回复模式**（`public/extraresponse.js`）。有些内容由 Comedy Harness 自己回答：掷骰子、抛硬币、计算、图片的颜色和文字、它保存的笔记。打开 **个性化** 中 **在聊天中使用** 正下方的这个开关后，这些回答也由你的模型来写。需要精确的部分仍由 Comedy Harness 完成，并会检查回答里是否有这个结果。在你打开之前，它是关闭的。参见[个性化](features.md#personalization)。
- **国际象棋复盘中的“刁钻”**（`public/chess/review.js`）。紫色的 !? 表示这步棋不是最佳着法，但弃掉了什么或威胁着什么，对方必须应对正确。它排在“妙着”和最佳着法之间，复盘会显示最佳着法和正确的应对。以前复盘过的对局会重新评价。
- **图文指南**（`docs/guide/`、`scripts/guide/`）。逐一介绍[基本功能](https://1-7x2.github.io/comedy-harness/docs/guide/zh-CN/)：开关、菜单、右键点击、权限等，共有十种语言，图片也是该语言的应用界面。侧边栏里的 **指南** 和安装程序的最后一页都可以打开它。
- **修复**：附加文件夹会留在添加时所在的文件夹。选择另一个文件夹或 **无项目** 后，**环境** 旁边的“+1”就会消失，AI 也不再读取那里；切换回来，它们又会出现。另外，以短暂缩放动画打开的窗口（例如确认提问中的 **是**）里的按钮现在正好居中。打开模型菜单后立即点击，也不会再失效。
- **每个开关和复选框之前都会询问**（`public/suretoggle.js`）。“确定要关闭此项吗？”：所有开关都用同一个问题，应用、安装程序和卸载程序中都一样。只用来从列表中挑选内容的勾选（例如要导出的聊天）不会询问。
- **记忆只记你认真说的话**（`public/joking.js`）。玩笑、讽刺和夸张的说法不会进入记忆：能以十种语言理解“jk”、`/s`、`/j` 等标记，没有标记的内容在保存前会再问一次。下一条消息写“jk”，就会撤回上一条消息添加的内容。参见 [记忆](features.md#memory)。
- **AI 每次操作后都会查看屏幕** （`lib/computer/index.js`）。每次点击、滚动或按键之后，它都会得到一张新的全屏图片，因此始终知道当前的状态。它拍下的第一张图片会以卡片形式显示在聊天中，无论来自哪一步。
- **技能不再显示状态**（`public/app.js`）。侧边面板的列表只显示每个技能的名称和用途，不再标出是否使用过。
- **已修复**：AI 使用电脑时屏幕不再闪烁；**全部导出** 会先写完文件，再询问保存位置；在 Obsidian 笔记列表中打开文件夹时，不再重画整个列表；切换标签页时，**设置** 后面的页面不再重新加载；**全部导入** 中的警告图标与文字对齐。
- **全部导出和全部导入**（`lib/everything.js`、`lib/ziparchive.js`、`public/everythingwindow.js`）。顶部栏的两个按钮把 Comedy Harness 在你的电脑 上的所有内容放进一个 ZIP 文件，再在另一台 PC 上恢复，系统不同也可以：设置、个性化、记忆、聊天、`Documents\Comedy Harness`、插件、你自己的代理和钩子。如果需要，Obsidian 仓库中的笔记和 API 密钥（用密码锁定）也可以一起带走。路径会改成新 PC 的路径，那里已有的内容不会被替换。
- **所有下载文件的命名方式一致**（`scripts/installer/common.mjs`）：在 Windows、macOS 和 Linux 上都是 `comedy-harness-<version>-<system>-<processor>.<type>`。已安装的副本照常找到更新，一行命令安装也认识旧名称。
- **记忆中不再消失的按钮**（`public/memorywindow.js`）。**根据我的聊天撰写** 用过一次后就消失了。现在它会保留，**更多** 菜单中暂时不能用的项目显示为灰色，而不是消失。
- **卸载程序能找到全部内容**（`lib/setup/uninstall.js`）。不保留 **聊天** 时，现在也会删除最近删除、命令输出的内容和你附加的声音；在 Windows 上还会删除 Comedy Harness 为自己构建的小程序。
- **个性化**（`public/personalization.js`）。位于自定义和记忆之间的独立窗口：基本语气或你自己的语气，热情度、活力、表情符号、标题和可视化回答的调节，自定义指令，你的昵称、人称代词和职业。它是每个模型系统提示词的一部分，并在你最新的消息旁再说一次，让模型在长聊天中也能遵守。问候用的名字现在就是你的昵称。请看[个性化](features.md#personalization)。
- **每条消息都让它更好的记忆摘要**（`public/memorysummary.js`）。“已保存的信息”现在是一页关于你是谁的内容。每条消息之后，聊天的模型说出有什么新内容，应用先与你自己的话核对，再更改一行。喜好和人物之类的小事进入**来自聊天**，反复出现的内容会移到上面。请看[记忆](features.md#memory)。
- **重新看过十种语言的所有文本**（`scripts/i18n/`、`public/toolabout.js`、`public/toolwords.js`）。每个工具和技能都用一句简单的话说明自己做什么，显示 AI 此刻在做什么的那一行，在每种语言里都通顺。同一样东西只有一个名称，应用里和这些指南里都一样；符号、空格和按键名称都符合你的语言和键盘。以前仍显示英文的内容也已翻译：错误、登录、环境检查、MCP 服务器、交接草稿、计算器卡片和 Comedy Agent 的窗口。约 1,400 条文本至少在一种语言里读起来更好，约 900 条是新增的，新的检查会让它保持这样。
- **用你写的语言回答**（`public/plugins/intents.js`）。“Create a presentation about cheese”曾得到法语回答，关于“the USA”的文档曾写成西班牙语，因为其中有个词在两种语言里都有。现在不会了。另外，你输入的命令（例如 `/ppt`）会按你输入的样子留在聊天里。
- **从聊天中学到的内容会进入每个聊天**（`lib/memorycenter.js`、`lib/learnmemory.js`）。在 **来自聊天** 中，**始终包含** 从一开始就是打开的，你已有的记忆也一样；你关闭过的仍保持关闭。打开它的记忆，在你删除它所来自的聊天后也会保留。**记忆** 中的图钉现在是粉色的。见 [记忆](features.md#memory)。
- **“在编辑器中打开”会打开确实存在的编辑器**（`lib/openide.js`、`lib/wsl.js`）。在 Windows 上，应用可能会说 VS Code 或 Antigravity IDE 已打开，实际上什么也没发生。现在它会打开已安装的编辑器，或者显示文件夹。只有存在可用来工作的 Linux 时才会提供 WSL：以前如果只有 Docker Desktop 自带的那个，每条命令都返回空结果。
- **即使 Windows 占着端口也能启动**（`server.js`、`lib/phone.js`、`scripts/comedy-agent/app.mjs`）。Windows 会为 Hyper-V、WSL 和 Docker 成块地保留端口。以前 Comedy Harness 的端口落在其中时就无法启动；现在它会使用空闲端口，手机用的页面和 Comedy Agent 也一样。
- **每个系统上都有崩溃日志**（`lib/crashlog.js`）。在 Windows、macOS 和 Linux 上，Comedy Harness 崩溃的原因都会连同时间、版本和系统一起记下来：应用和它的窗口、终端和浏览器版、安装程序以及 Comedy Agent。**设置 → 通用 → 显示崩溃日志**会显示这个文件，不会发送任何内容。另外，像钩子或 `ssh` 这样提前结束的程序，不会再让 Comedy Harness 停止或中断。
- **修复**：GitLab、Gitea 和 Forgejo 上的项目会得到各自的 Git 工具，而不是 GitHub 的；模型开始一局国际象棋时不再需要你批准；计算器能理解更多问法，正确书写单位，并说明算式哪里有问题；“Throw the pieces away”不再抛硬币；文本不会被翻译两次；圆圈或标签里的数字无论在哪里都在正中；一行里的小图标和 AI 提问中的圆圈与文字对齐；**设置指南** 后面的整个窗口都会变模糊，和其他对话框一样；安装程序和卸载程序中已完成的步骤使用与最后一页相同的对勾。
- **电脑操控更快、更准** (`lib/computer/`, `public/pointing.js`)。AI 用按钮上的文字来指它，Comedy Harness 会在点击前一刻查找它在哪里，即使它移动了、不在可见范围内，或者在另一个窗口后面。每个动作都会等到屏幕静止，再说明改变了什么；好几步可以放在一次调用里，你接管时，打字打到一半也会停下。macOS 和 Linux 在各自系统允许的范围内也是一样。见 [电脑操控](tools.md#computer-use-the-ai-works-on-your-windows-desktop)。
- **小模型也能操控电脑**。你电脑上的模型会得到一份带编号的窗口控件列表，并用它学会的数字来指位置；以前，Qwen 3.5 和 Gemma 4 按位置进行的每次点击都落在按钮旁边。看不了图片的模型会得到窗口的文字。截图也不会再让 Ollama 在任务中途重新加载模型。如果模型写出的工具调用无法读取，会让它再写一次，而不是让回答就此结束。
- 侧边栏列表上方的 **聊天** 从一开始就是粉色，按下时会变成白色。
- **可以回看的后台任务**（`public/taskspane.js`、`lib/taskstore.js`）。**终端** 标签页列出 AI 在聊天中现在和以前运行的一切：标题、所用时间、停止按钮和输出。重新启动后它们仍随聊天保留，每个模型都能用 `read_tasks` 再次读取，包括你的电脑上的小模型。`/tasks` 打开这个标签页，在终端和 IDE 中则显示列表。见 [后台任务](tools.md#background-tasks-what-runs-and-ran-in-a-chat)。
- **Comedy Agent，中间有空格**（`scripts/comedy-agent/`）。GitHub 机器人和它的审查现在在各处都叫 Comedy Agent 和 Comedy Agent review，账号是 `comedy-agent`，用 `@comedy-agent` 呼叫它。用旧名称设置的内容照常可用。
- **一些小改进**：点击侧边栏列表上方的 **聊天** 会打开“选择聊天”；记忆有了新图标；关闭应用时，AI 正在等待的命令也会结束；在 Windows 上，刚启动就被停止的程序不再独自继续运行；十种语言中约 45 条文本现在与其他文本写法一致。
- **记忆分为三部分**（`public/memorykinds.js`、`lib/memorycenter.js`、`lib/projectmemory.js`）。已保存的信息逐字保留你写下的内容；来自聊天是从你的聊天中学到的；项目记忆是 AI 关于一个文件夹或仓库的笔记。每一种都有自己的标签页、开关和提示中的位置，所以 AI 知道哪个是哪个。关于某一个项目的记忆已移到该项目的笔记中。过去 30 天的历史可以恢复一次更改，你也可以在任何聊天中询问记住了什么。见 [记忆](features.md#memory)。
- **导出的内容可以再导入**（`lib/chatimport.js`）：保存为 JSON、HTML 或 Markdown 的聊天、推理轨迹、国际象棋对局、记忆和项目笔记。见 [`!command`、标签、分支、交接和导出](cli.md#command-tags-branches-handoff-and-export)。
- **计划显示得更多**（`public/projectpanel.js`）：AI 正在处理的步骤会一直转动，直到完成，跳过的步骤显示叉号。
- **工具有了自己的窗口**（`public/toolswindow.js`）：AI 在此聊天中能用的一切不再放在自定义中，而是在 **此聊天的运行位置** 下方的 **工具** 一行。`/tools` 也能打开它。
- **Comedy Harness 打开更快**（`lib/ask.js`、`lib/secrets.js`、`electron/main.js`）。页面不再等待其他程序（Python、npm、Git、REA）或你保存的密钥，页面文件只在有变化时才重新发送。在测量用的电脑上，应用就绪所需的时间约为原来的一半。`comedy run` 也启动得更快。更新改动你的设置时，同一时刻启动的终端或 IDE 不会再读到空的设置。
- **消息更早发出**（`lib/snapshots.js`、`public/plugins/intents.js`、`lib/gitflow.js`）。`/rewind` 所需的文件夹副本，会在模型已经开始阅读你的消息时制作，没有变化的文件夹不会再次复制。任何可能修改文件的操作（工具、命令、钩子）都会等待这份副本，所以回退仍然会恢复全部内容。回答结束后，你的下一条消息也不再等待向 Git 查询分支。
- **国际象棋和图片，部分用 Rust 编写**（`rust/`、`public/fast.wasm`、`lib/fast.js`）。国际象棋引擎的搜索和逐像素的循环现在用 Rust 编写：Windows、macOS 和 Linux 共用一个小文件。对局复盘只需约五分之一的时间，页面不再因为提示而停顿，内置视觉读取照片的速度约为原来的四倍。结果完全相同；在无法运行这个文件的地方，仍由 JavaScript 完成。
- **搜索、项目轮廓和失败的编辑更快**（`lib/searchfiles.js`、`lib/repomap.js`、`lib/edit.js`）。搜索项目、生成项目轮廓（`repo_map`），以及在编辑不匹配后查找最接近的行，只需约三分之一的时间，结果相同。
- **用于文件、文档和数据的新工具**（`public/filetools.js`、`lib/tools/`）：移动、复制和删除（进入回收站），在整个代码中重命名，修改 Word、Excel 和 PowerPoint 文件，制作 PDF，修改图片、音频和视频，查看 SQLite 文件，试用 API，在看不到内容的情况下索取密码，以及管理自动化。参见 [文件、文档和数据](tools.md#files-documents-and-data)。
- **正确读取文件和响应**：长文件和长命令输出分段读取，旧版 Word 和 Excel 文件、LibreOffice 文件、PDF 的各页，以及各种编码的网页都能读取。即使行的位置变了，补丁也能应用，并会准确说明哪里不匹配。
- **在 SSH、WSL 和 Docker 中也一样**：读取、搜索、监视和停止命令，与在你的电脑上一样可用。
- **你说了就在 main 上工作**（`public/mainbranch.js`）：说“直接在 main 上工作”，AI 就能在这个聊天里更改那里的文件；在此之前，它仍会像以前一样新建自己的分支。
- **两个工具合为一个**（`public/toolchoice.js`）：AI 看到的是 `preview_server`、`web_interact` 和一套 Git 托管工具，而不是好几个几乎相同的工具。旧名称仍然可用。
- **先读项目的 Markdown** (`lib/projectdocs.js`)。任何模型开始处理一个文件夹之前，Comedy Harness 都会读取交接说明、`CLAUDE.md`、README、计划和笔记并交给它，模型放得下多少就给多少。聊天中会显示读了哪些文件。
- **等待时玩 Block Cascade** (`public/blockcascade/`, `lib/blockcascade-cli.js`)。写回复时，停止按钮旁会出现**玩 Block Cascade**；在终端中按 Ctrl+T。回复就绪或 AI 需要你时游戏会暂停，也可以随时用 `/block-cascade` 开始。拖动窗口的顶栏即可移动它。
- **AI 会自己等待 CI**（`lib/ciwait.js`、`public/ciresult.js`）。推送或发起拉取请求后，它会等待检查，读取失败检查的日志，并把没有错误却被停止的检查重新运行一次。如果仍然没有结果，回答会说明原因以及你可以做什么。
- **停止模型服务器**（`lib/serverstop.js`）。本地模型服务器列表中，每个正在运行或正在启动的服务器旁边都有 **停止** 按钮。
- **更好的国际象棋复盘** (`public/chess/search.js`, `public/chess/openings.js`)。新的评级：绝妙、妙着和错失。更强的引擎不再把制胜的弃子当成严重失误，每个失误都会说明原因，局势曲线图可以点击，还有 650+ 个开局名称，着法顺序不同也能认出来。
- **算术题不再上网** (`public/calc.js`)。计算器能回答的问题不会再去搜索。计算器新增：进制、反三角函数和双曲函数、高次方程和方程组、方差与标准差、角度，以及更多单位。
- **终端和应用说一样的话** (`scripts/i18n/terminal.mjs`)。`comedy` 输出的内容遵循和应用相同的文字规则（撇号 ’、“引号”、→、只用 (y/N) 一种问法、简短提示不带句号），并由一项检查守住。彩色终端里出现确认框时，不再中断这一轮。
- **终端能做应用能做的事**：消息中的 `@file`、`@folder/`、`@chat:` 和 `@note:`；用 **a** 在此聊天中始终允许某个工具（下载除外）；`/rewind` 可选代码和聊天、仅代码或仅聊天；你自己的浏览器、早先聊天的笔记和 Git 副本都可作为工具；`/keys`、`/models`、`/memory`、`/schedule`、`/search`、`/pin` 和 `/delete`；图片会送到能看图的模型。哪些工具只留在应用里以及原因，见 `public/toolparity.js`。
- **真正读取早先的聊天** (`read_chat`、`public/recalldates.js`、`lib/recallembed.js`)。AI 会在找到的那条消息处打开早先的聊天并读取前后内容，能用全部 10 种语言理解“上周二”或“这个月”，可以只在一个项目、一个标签或归档中查找，并一次搜索多种说法。如果 Ollama 里已有嵌入模型，还会按含义排序；不会为此下载任何东西。
- **小模型也能把活干完** (`public/turnloop.js`)。模型若在缺少你要求的测试、或从未运行修改的情况下停下，会被退回一次，并点明缺少的部分。回复末尾的提示使用你的语言。
- **Comedy Agent 使用你的语言，误报也更少** (`scripts/comedy-agent/language.mjs`、`review-engine.mjs`)。它的应用使用在“设置 → 语言”中选择的语言，否则用 Comedy Harness 的语言，再否则用你电脑的语言。它在说缺少某样东西之前会读完整个文件，只有原本就存在的测试才算被跳过，不在意无关紧要的顺序，并会丢弃会弄坏文件的修复，同时说明原因。
- **终端，补齐到底**：SKILL.md 自己的设置（允许和禁止的工具、模型、思考强度、在助手中运行、它的钩子）；`/loop` 和循环工具；聊天模式的工具；`enter_plan_mode` 和 `exit_plan_mode`；后台助手和 `list_agents`；自动选择模型时也包括本地模型服务器；把 MCP 服务器的提示当作 `/mcp__server__prompt` 使用；逐项的 `/context`；`/vault <path|name|off>`；`/ide`。工具截的屏会送到能看图的模型，`/resume` 会把聊天连同附件完整带回来。
- **Word 文件和幻灯片支持所有格式** (`lib/mdformat.js`)。删除线、下划线、高亮、小字、上标和下标、脚注以及对齐的表格列，在 Word 文件、PowerPoint 幻灯片和产物面板的幻灯片里都能用，读法和聊天消息一样。
- **Comedy Agent 的 GitHub App 页面也用你的语言**。它创建 GitHub App 时打开的两个页面使用应用的语言，保留 GitHub 自己的按钮名称，并且只在机密真的保存了时才说已保存。
- **小改进**：存储中列出“文档”中的截图；`/insights` 使用 Strata、llama.cpp 和 LM Studio 自己报告的用时；浏览器扩展里的“打开应用”在应用不在时会立即回答；大型拉取请求在合并前会运行全部测试。应用里的 `/context` 又能用了，应用里的 `list_agents` 会列出这个聊天的助手。
- **代码模式，Anthropic 的做法**（`lib/codemode.js`、`lib/coderun.js`、`lib/coderun-host.mjs`、`code-mode` 指南）。它遵循 Anthropic 的 [Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp) 和 Pi 的 codemode。在 `run_code` 中，每个工具都是只读目录树 `servers/<server>/<tool>.js` 里的一个函数（MCP 服务器、REA，以及应用自己的工具放在 `builtin` 下）。代码列出服务器，用 `searchTools(query, detail)` 查找工具，只读取它需要的定义，而不是预先加载每一个模式。MCP 和 REA 的回答以对象的形式返回，所以代码可以对它们进行筛选，只有它记录或返回的内容才会到达模型。`workspace/` 在多次运行之间保存文件，`skills/<name>/` 保存可复用的函数（`importSkill`），每个项目一套，位于 Comedy Harness 的数据文件夹中。**在代码模式中隐藏个人数据**（设置 → 权限，默认关闭）：电子邮件、电话号码、银行卡号、IBAN 和社会安全号码会以 `[EMAIL_1]` 这样的令牌形式送达模型，之后某次工具调用中的令牌会变回真实的值，所以数据可以在工具之间流动，而模型看不到它们。
- **IDE 通过 ACP 连接**（`lib/acp.js`、`lib/ideconnect.js`、设置 → 通用 → IDE 连接、`comedy setup-ide`）。Comedy Harness 是一个 [Agent Client Protocol](https://agentclientprotocol.com) 代理（`comedy acp`，基于 stdio 的 JSON-RPC，协议版本 1）：IDE 启动它，就得到同样的代理、模型、聊天、模式（代理、计划、聊天、目标、强化）、计划和批准，编辑还带有差异。在 IDE 中创建的聊天会显示在应用的侧边栏中，`session/load` 会重新打开它们。IDE 的模型选择器会列出 Comedy Harness 拥有的每个模型（最近使用的在前，然后是 Ollama，再是各个提供商的），旁边是思考级别和模式，更改其中任何一项，聊天都会继续；T3 Code 保留前 256 个，其他任何模型都可以在那里作为自定义模型输入（`openrouter:…`、`ollama:…`）。桌面应用在启动时会向它找到的每个 IDE 注册自己：Zed、JetBrains 系列 IDE、Windsurf、T3 Code（几秒内就会发现，无需重启）、每个 Obsidian 仓库（没有 **Agent Client** 插件的仓库会得到 **安装插件…**：它从 GitHub 下载插件，约 1 MB，每次都会询问，在那个仓库中启用它并连接；之后请重启 Obsidian，当它询问是否信任仓库作者时，请选择信任，插件才会运行），以及 VS Code 系列（VS Code、Cursor、Antigravity、Kiro、Trae、VSCodium；它们需要 **ACP Client** 扩展，那是一次下载，所以每次都会询问）。每个 IDE 的设置文件都会先得到一份 `.comedy-backup` 副本，其中的其他设置保持不动，**断开连接** 会再把条目取出来。设置 → 通用 中的 IDE 开关可以关闭启动时的检查。目前还不支持通过 ACP 传递：提示中的图片，以及 IDE 传入的 MCP 服务器。代理使用你的电脑上的 Node.js 和源码文件夹里的 `cli.js` 运行。
- **离线时无法使用的功能**（`public/offline.js`、`lib/netcheck.js`）。没有互联网或没有 Wi-Fi 时，消息框上方会显示一条简短的提示：“你已离线。在重新联网之前，有些功能无法使用。”**哪些功能不可用** 会列出它们（云端模型、网页搜索和页面、GitHub、网站上的你的浏览器、在线 MCP 服务器、下载和安装、SSH 文件夹、使用云端模型的自动化），以及哪些仍然可用。它只在离线时显示，互联网恢复后会自动消失。CLI 在它的横幅中显示“offline”，`/offline` 会列出同样的内容。`public/offline.js` 是唯一的清单；Obsidian 的完成清单在“Needs internet vs works offline”下与它保持一致。
- **更新按钮**（`lib/selfupdate.js`、`GET /api/self-update`、设置 → 通用 → 检查更新）。位于专注模式左边，用强调色显示。只有当 GitHub 上有比这份副本更新的发布版本，**并且** 该版本的每项检查都通过时才会显示；`main` 上尚未发布的更改、仍在运行或失败的检查都不会显示按钮。点击它会说明有多少项更改，然后在它自己的窗口里运行 `update.bat pull relaunch`：Comedy Harness 关闭，获取该发布版本，重新构建并再次打开。打包后的应用会在它旁边找到它的源码文件夹（`build/version.json` 记录了它由哪次提交构建，由 `scripts/stamp-version.mjs` 写入）。它不会在另一个分支上或有未提交更改时运行，并会说明原因。
- **环境置顶和更多文件夹**：见上文的环境。
- **与你的模型下国际象棋**（`public/chess/`、`public/chessview.js`）。输入 `/chess`，或者让任意模型陪你下一局：聊天里会出现一块棋盘。选择时间（不计时、子弹、闪电或快棋；默认 10 分钟）以及执白、执黑或随机，然后通过点击或拖动棋子与此聊天的模型对弈。Comedy Harness 严格执行正式规则（将军、王车易位、吃过路兵、升变、各种和棋），所以模型永远走不出非法着法，也不能宣称棋盘上没有发生的胜利；它会等你走棋，并全力取胜，除非你让它手下留情。当你聊到国际象棋时，模型只会提议一次开棋盘。**结束对局** 可停止对局；还有悔棋、提示、再来一局，以及 PGN 棋谱。
- **国际象棋音效、滑动的棋子和对局复盘**（`public/chess/sound.js`、`public/chess/review.js`）。每一步都有音效（走子、吃子、王车易位、将军、升变、对局开始和结束、时间不多），即时生成，不用音频文件；点扬声器按钮可关闭。棋子会滑到目标格，而不是瞬间跳过去。对局结束时会打开**对局复盘**：逐步重放整局（方向键或“播放”），内置引擎为每步打分（最佳、极佳、好棋、定式、不精确、失误、严重失误），用箭头标出更好的着法，并显示双方准确度和局面评估条。机器人的对话气泡只说棋盘上属实的内容：将军和吃子由它自己回应，与棋盘不符的模型发言会被丢弃。将军时王的下方会发光。
- **骰子、硬币和国际象棋都成了工具**（`roll_dice`、`flip_coin`、`start_chess`）。由模型决定何时调用，所以掷骰后说“再来”或“再来一次”会用同样的骰子再掷一次；小模型则由 harness 自己完成。
- **从浏览器打开应用**（`extension/popup.js`、`lib/bridgehost.mjs`）。点击 Comedy Harness Bridge 扩展的按钮 → **打开应用**，会把 Comedy Harness 带到前台；它关着时会从上次运行的位置启动它，浏览器版则打开它的页面。设置 → 你的浏览器… 几下点击即可完成设置：**在 Chrome 中设置**（或 Edge、Brave、Vivaldi）会复制文件夹并打开该浏览器的扩展页面，扩展连接后对话框会变绿。应用更新后，扩展会自动重新加载。
- **随应用启动的模型服务器，以及 Strata**（`lib/serverstart.js`）。在本地模型服务器列表中勾选 **打开 Comedy Harness 时启动**，已保存的服务器就会像 Ollama 一样在应用打开时自动启动：Strata 通过 `strata runtime start --profile <profile>`，其他服务器用启动它们的命令。Strata 会被识别为 Strata，其已保存的配置可以添加。在 Comedy Agent 中，Strata 的模型以 `strata/<model>` 显示在其他模型旁边，模型还可以有一个用户名（如 `comedy-4b`），GitHub 会显示该用户名而不是完整名称。每个服务器以运行它的应用命名（Strata、Jan、KoboldCpp 等），其引擎（llama.cpp）显示在名称下方。当审查需要 Strata 模型而 Strata 未运行时，Comedy Agent 会启动它并等待模型加载（`scripts/comedy-agent/strata.mjs`）。
- **你的电脑上每个模型服务器的写入速度**（`public/context.js` 中的 `speedMeter`）。回复下方的 tok/s 现在在你的电脑上的每个服务器上都是同一个数：模型每秒写出的 token 数，不计读取提示的时间，和 Ollama 的回复显示的一样。Strata 和 llama.cpp 自己给出这个数（`predicted_per_second`，绝不用 `prompt_per_second`）；LM Studio、vLLM 和其他服务器从第一个词到最后一个词计时。以前只有 Ollama 的回复会显示速度。
- **在每种模式下、随处看屏幕**（`lib/computer/look.js`）。AI 需要看东西时，随时可以用 `screen_capture` 截一张普通的截图，而不启动计算机操作：聊天模式和计划模式也可以，而且除了桌面应用，浏览器版、终端和 IDE 会话中也能用。每次截图前都会先询问（Turbo 下每个聊天问一次），IDE 也不会为它提供“始终允许”。没有桌面应用时，macOS 只需要屏幕录制权限，Linux 使用 X11 或 Wayland 的截图门户。
- **Comedy Agent：重启后 Strata 在后台自动启动、方便的模型用户名，以及应用中的每一项设置**（`scripts/comedy-agent/strata.mjs`、`install-service.mjs`、`app.mjs`、`ui/`）。安装或同步 Comedy Agent 运行器服务时，现在还会把 Strata 注册为重启后在后台静默启动：Windows 上是计划任务（`Comedy Agent Strata`，登录时触发，并可由 Windows 服务按需唤醒），macOS 上是 LaunchAgent，Linux 上是 `systemd --user` 单元（带 XDG 自启动作为回退）。Comedy Agent 应用即使在 Strata 停止时也会显示已保存的 Strata 配置，在 **设置** 中新增了专门的 **模型用户名** 区域，并在每张卡片上提供了醒目的 **@ 用户名** 控件，还把 Comedy Agent 的每一项设置（Strata 配置、开机自启、启动超时、审查模式、审查者的仓库工具、自动修复、思考、上下文窗口、温度、请求超时、机器人身份、应用端口和运行器目录）都放进了 **设置**。 自 2026-12-18 起，只有当某个角色使用 Strata 模型或自行选择模型时才会这样：如果没有角色使用 Strata 模型，应用打开时不会唤醒 Strata，下一次安装会移除该任务。
- **Comedy Agent：云端模型的 API 密钥**（`scripts/comedy-agent/keys.mjs`、`cloud.mjs`）。和 Comedy Harness 一样，Comedy Agent 应用现在可以使用 API 密钥：在 **Settings** 的 **API Keys** 中，从 36 家提供商（OpenAI、Anthropic、Google、OpenRouter、DeepSeek，或你自己的服务器）中选一家，粘贴密钥，保存前会先检查。该提供商的模型随后以 `cloud/<provider>/<model>` 的形式出现在 **Models** 中，与你电脑上的模型并列，可用于审查、二次检查和自动修复。云端模型只在你选择时运行，绝不会自行启用；应用会先说明，审查读取的代码会发送给该提供商。密钥保存在你电脑上的 `keys.json` 中（在 Windows 上加密，在 macOS 和 Linux 上是只有你能读取的文件）；页面、日志和 GitHub 都不会得到密钥。没有密钥时，由你电脑上的模型完成审查，摘要中会说明这一点。在终端中：`node scripts/comedy-agent/cli.mjs keys add <provider>`。
- **“/” 和 “@” 菜单能找到一切**（`public/commands.js`、`public/mentions.js`）。“/” 把所有命令分组显示，最常用的排在最前；可以按用途查找（“picture” 会找到 `/ocr`），也可以用别名（`/slides` 就是 `/ppt`）；用灰字提示后面该写什么（`/calc`）；打错时会问“你是不是想输入…？”，而不是把错字发给 AI。**技能**页面列出同样的命令，并且可以搜索。“@” 会显示每一类的总数和**显示更多**，支持带空格的名称，像 + 按钮一样附加图片、PDF 和 Office 文件，还能引用你的 Obsidian 笔记、产物和这个聊天中的图片。`@chat:` 会带上整个聊天，放不下时带上放得下的部分和其余内容的摘要，标签会说明带了多少。已保存的提示可以用 `$ARGUMENTS` 把你的话放到任何位置。
- **应用、终端和 IDE 使用相同的命令**（`public/commands.js`、`cli.js`、`lib/acp.js`）。三者读取同一份清单。终端新增了 `/rename`、`/fork`、`/export`、`/status`、`/note`、`/bg`、`/plan`、`/goal` 等命令；应用新增了 `/perm`、`/style`、`/tag`、`/archive`、`/retry`、`/edit`、`/trace` 和 `/model`。在 IDE 中，命令现在会真正执行，而不是当作文字发给 AI。所有命令都在[斜杠命令](commands.md)中。
- **回答支持各种格式**（`public/markdown.js`、`public/emoji.js`、`lib/cli-ui.js`、`lib/exporthtml.js`）。应用新增：脚注（`[^1]`）、`H~2~O`、`x^2^`、`++underlined++`、小字行（`-# a side note`）、剧透（`||hidden||`）、定义列表、缩写、`:emoji:` 名称、`:::tip` 提示框、跳到同一回答中标题的链接，以及用 HTML 写的颜色、字号、居中文字和表格。“3~5 天，然后 6~8 天”不再被划掉。终端现在会画出表格、提示框和任务列表，代码也不再出现损坏的颜色代码。导出的对话看起来和应用一样。AI 知道它能用哪些格式。
- **查找文件、更好的搜索和完整的工具列表**（`lib/findfiles.js`、`lib/searchfiles.js`、`public/toollist.js`）。AI 用 `find_files` 按名称查找文件，不必一个个文件夹地列出。`search_files` 可以显示匹配处前后的行、数量、仅文件名、区分大小写以及跨多行的模式，并且总会说明省略了什么；以前它在一个文件中找到 50 处后就停下，却不作说明。当被问到“你有哪些工具？”时，任何模型都能用 `find_tool` 一次列出全部：内置工具、REA、MCP 服务器、插件和扩展，以及哪些没有连接和原因。
- **处处使用你的语言**（`public/i18n.js`、`public/filename.js`、`public/chess/figures.js`、`scripts/i18n/missing.mjs`）。`/cost` 和 `/joke` 用应用的语言回答，`/joke` 使用笑话集。以前半句英文的句子现在完整了；数字、时间、Git 日期和“1 个文件”都遵循所选语言；保存的对话或产物以标题命名，任何文字都可以。国际象棋走法显示小棋子（♞f3）而不是英文字母，复制的棋谱仍保留字母。一项检查会找出所有未翻译的文字。
- **命令对话有了名称，只有真的离线才提示“离线”**（`public/chattitle.js`、`lib/netcheck.js`）。以 `/joke`、`/cost`、`/chess` 或其他命令开头的对话会立即得到名称，无需询问模型。“你已离线”需要连续三次尝试失败才会出现，网络恢复后几秒内消失。国际象棋走法中的兵也有了棋子图标（♟e4）。
- **在 Mac 和 Linux 上同样自在**（`public/keys.js`、`public/os.js`、`lib/appsunix.js`、`lib/vision/unix.js`、`lib/folderpick.js`、`lib/autostart.js`）。在 Mac 上，⌘ 的作用等同于 Windows 上的 Ctrl，并有菜单栏、Mac 自己的窗口按钮，通知上有“打开”和“关闭”。两个系统都支持：按名称打开应用、浏览器版使用系统自带的文件夹窗口、JPEG 和 WebP 图片、读取图片中的文字，以及该系统自己的用词、路径和安装命令。在 Linux 上，“登录时启动”可以用了。
- **模型每步棋有 20 秒**（`public/chess/turn.js`）。最后十秒会显示在圆点旁边。时间一到，模型会被停止，并再被问一次，只要一步棋；如果 8 秒内仍没有，就由 Comedy Harness 自带的小引擎走棋，并在该步上注明。加载模型的时间不计算在内。
- **查找和整理对话**（`public/chatsearch.js`、`lib/trash.js`、`public/morelist.js`）。搜索支持任意顺序的词、`"words together"` 和 `#tag`，会显示找到多少个对话，点击即可跳到那条消息并高亮这些词。标签可以点击。删除的对话会在**最近删除**中保留 30 天，可以恢复。较早的对话按月份列出，长列表会说明还有多少并可全部显示，星标可让模型固定在模型菜单顶部，选择要导出的对话时有筛选、全选和计数。
- **输入框、图片和小改进**（`lib/pdfpages.js`、`lib/findfolder.js`、`public/picacts.js`、`public/notices.js`、`public/datenote.js`、`public/tonetag.js`）。可以把文件夹拖入或粘贴到对话中。在空输入框中按 ↑ 会取回你上次发送的内容。扫描版 PDF 会逐页读取，能看图的模型还会得到前几页的图片。过长的文本会说明实际附上了多少。图片可以复制和保存，链接可以复制。角落里的提示在鼠标停留时不会消失，可以关闭，最近 20 条可在设置中查看。`/j` 在消息的任何位置都有效；只有回答可能用到时，AI 才会得到今天的日期；对话的时间在几周之后按月显示；所有固定的项目都用同一个图钉；模型可以从**最近使用**中移除。
- **模型菜单**（`public/ctxtext.js`）。**最近使用**列出真正回答过你的模型，而不是你只是选过的模型。图钉只在**已置顶**分组中显示：右键点击任意模型即可固定。图钉和 x 正好位于按钮正中，上下文窗口的写法处处一致：128K ctx、1M ctx。
- **每个系统上的安装都带有应用图标**（`scripts/installer/windows.mjs`、`lib/setup/place.js`、`lib/setup/page.js`、`scripts/installer/icns.mjs`）。发布版里的安装窗口是空白的：从 2026-12-16 起，它的页面多加载两个文件，而窗口没有放行。现在它会提供页面 import 的每个文件。Windows 安装程序改成了一个带应用图标的小程序，不再是运行 PowerShell 脚本的 IExpress 包，应用会自己放到位。Mac 应用和它的磁盘映像都有应用图标（以前是 Electron 的图标），Linux 压缩包里有可双击的 **Comedy Harness Setup**。从源码运行的副本（`git clone` 后 `node server.js` 或 `npm run app`）显示最新发布版的版本号，而不是 1.0.0；**立即更新** 之后，“已安装的应用”也会显示新版本。
- **不再无响应的安装程序，以及应用内的使用指南**（`lib/setup/toolsapart.js`、`lib/setup/toolsworker.js`、`public/useguides.js`、`lib/recentmodels.js`）。安装窗口不再显示“未响应”：代码工具这一步在自己的进程中运行，`comedy` 命令加入 PATH 时也不让窗口等待。安装窗口和 Windows 的小启动窗口会在指针所在屏幕的中间打开。REA 不再出现在安装列表中：应用会自己安装它。应用内的指南是新的：介绍如何在其中使用 Ollama、Obsidian 和 GitHub，并附有可以试试的问题。卸载按钮是醒目的红色，并会先关闭已打开的 Comedy Harness。最近使用的模型从第一个回答过的模型开始显示，所有窗口共用一个列表；每个模型都有固定按钮。最近删除的聊天位于侧边栏顶部。
- **能加入任务的消息，和找得到的设置**（`public/steering.js`、`lib/ghlogin.js`、`public/settingsfind.js`、`public/modelpick.js`、`public/memorylist.js`、`public/toolsview.js`、`public/schedule.js`）。在 AI 工作时发送的消息会在它完成当前步骤后读取，新的要求会加入任务列表。它提问时你输入的内容就是你的回答，问题也能到达 IDE。需要 GitHub CLI 的步骤会询问是否安装，并用一个代码登录；没有 Obsidian 时要写笔记，在 Mac、Linux 和终端里也会询问。设置有了搜索框，快速模型和备用模型从列表中选择，每个提供商都可以单独检查，提示和 `/help` 显示你自己的快捷键。`/tools` 列出 AI 拥有的所有工具，以及为什么有些不可用。记忆可以搜索、筛选并始终包含。自动化在你选的日子运行，有自己的模型、思考程度和时间限制，完成时会有通知。可以从聊天中移除标签，可以从列表中创建聊天分支，归档位于**最近删除**上方，那里还有**全部还原**。
- **更少点击的 Git、功能更全的浏览器标签页，以及不用鼠标的应用**（`public/bykeys.js`、`public/gitpane.js`、`public/branchchip.js`、`public/browserpane.js`、`lib/browserops.js`）。全部暂存和全部取消暂存，Ctrl+Enter 提交，可以查看和应用的储藏，以及分支菜单里的搜索。浏览器标签页有了缩放、页内查找、另存为 PDF，关闭的标签页也能找回。播放器有了静音和速度。聊天列表、菜单、弹出窗口、棋盘和行评论都能用键盘操作，并支持屏幕阅读器。
- **一条命令即可安装、更新时的小窗口，以及可以改变的计划**（`install.ps1`、`install.sh`、`lib/updatewindow.js`、`electron/updatewindow.js`、`public/tasklist.js`、`public/savefile.js`）。在终端中输入一行命令，就会下载最新的安装程序，检查后打开（[安装与启动](install.md#install-it)）。安装更新时，会有一个与应用外观一致的小窗口显示每一步，Windows、macOS 和 Linux 都一样；以前显示的是命令窗口。AI 可以从计划中去掉不再需要的步骤，或者跳过它并说明原因。只有真的保存、导出或复制了，通知才会这么说；关闭保存窗口时则什么也不说。**环境检查** 会在 CodeGraph 和其他工具真正所在的位置找到它们。应用内的指南只有便笺大小，**记忆** 的按钮排在一行，其余的放在 **更多** 中，安装程序和卸载程序也显示应用的标志。安装程序、指南、更新窗口和 Comedy Agent 应用中的文字和图标都精确地位于方框正中，精确到像素（`public/center.js`）。Obsidian 中的项目笔记可以整理到 `important` 和 `Logs` 中。
- **Comedy Agent：不审查的标签，以及你电脑上的锁**（`scripts/comedy-agent/job-gate.js`、`.github/workflows/comedy-agent-review.yml`、`.github/workflows/triage.yml`）。有了只有维护者才能添加的标签 `no review`，Comedy Agent 就不会碰这个拉取请求，它的检查也不会卡住它。来自复刻的拉取请求不会自己跑到运行 Comedy Agent 的电脑上，那台电脑上的锁也会拒绝这样的任务。Comedy Agent 应用只回应你电脑上它自己的页面。它有直角边框和浅灰色强调色，文字既适合使用 API 密钥的模型，也适合你电脑上的模型。
- **本地模型服务器：每个本地引擎都能可靠地启动**（`lib/serverstart.js`、`lib/localengines.js`、`lib/routes/models.js`、`public/modelsources.js`、`public/app.js`）。在 Strata、LM Studio、llama.cpp、vLLM 或任何自定义本地服务器上按 **启动**（或在启动时自动启动），现在在 Windows 上会直接通过隐藏的 shell 启动（保留带引号的路径、`.cmd` 包装脚本、复合命令和 stderr 日志，而不是把它们丢在 `start /b` 后面），并跨越 `127.0.0.1`/`localhost` 跟踪启动过程，所以反复点击不会再重复启动；把 HTTP `503` 的权重加载响应视为正在启动；显示带已用秒数的实时 **正在启动…** 状态或真实的启动错误，而不是立刻给出 `not running (ECONNREFUSED)`；服务器就绪后还会自动刷新模型选择器。
- **分支、计时器、轨迹和加载画面** (`public/react.js`, `lib/sleeper.js`, `lib/gitflow.js`, `lib/testgate.js`, `lib/undochanges.js`, `lib/startup.js`)。AI 在新分支上工作，而不是在 main 上；提交前运行完整测试套件，并询问你是否要发起拉取请求。你让它撤销时，它会撤销自己的工作；等待时，它会用计时器休眠。每个回答都有推理轨迹，不能调用工具的模型也一样。应用打开时显示加载画面，更新后会自动重新打开。
- **思考与搜索合为一个整块，浏览器也更稳定** (`public/thoughtline.js`, `public/leaks.js`, `public/searchengines.js`, `lib/enginestop.js`, `lib/workfolders.js`)。思考、网络搜索和读过的页面在聊天中成为一串步骤，轨迹也是同样的外观。滚动后的页面截图顶部不再有空白区域；无论浏览器标签页是否打开，AI 看到的每个页面都是 1280 × 820。图片打开后可以用箭头（或 ← 和 →）切换到下一张和上一张，每张截图都保存在 `Documents\Comedy Harness\Screenshots`。浏览器标签页使用不带 AI 回答的 DuckDuckGo 搜索（可在 **更多 → 搜索引擎…** 中更改）。像 `<web_interact_screenshot>` 这样编造的标签会从回答中去掉。由 Comedy Harness 启动的引擎（Ollama、Strata、LM Studio、任何已保存的服务器）会在它关闭后 5 秒内停止。
- **用你的语言写数字，不再丢失内容** (`public/numbers.js`, `public/calclang.js`, `lib/phone.js`, `lib/artifactkit.js`)。计算器按你所用语言的含义读取 `1.500 + 2.000`，遇到可能有两种意思的数字时会说明是怎么读的。每个模型手边都有计算器，绝不会为了一道算式去搜索网页。所有对话框都能用 Esc 关闭，并在丢弃你输入的内容之前先询问；删除的已保存提示、记忆或规则可以用**撤销**找回；`/goal` 这样的命令在附带文件时也能用。制品和记忆支持所有文字，自动化绝不会在别的文件夹里运行，已配对的手机只列出一次并有易读的名称，终端也能对齐中文、日文和韩文。
- **顺手修复**：用 `/add-dir` 添加的文件夹有时会缺失于聊天的文件夹列表（`addedFolders` 辅助函数跳过了聊天自己的列表）。

<a id="earlier-additions"></a>

## 更早的新功能

- **你自己的浏览器**（设置 → 你的浏览器…；`extension/`、`lib/userbrowser.js`、`lib/bridgehost.mjs`）。Comedy Harness Bridge 扩展（在 Chrome、Edge、Brave 或 Vivaldi 中以未打包方式加载）让 AI 能通过 `user_browser` 工具使用你已登录的那个浏览器：列出标签页、打开、读取（文本和带编号的元素）、点击、输入、滚动、截图、在页面中运行 JavaScript。每次调用都会询问你，即使在 Turbo 中也一样，除非你为这个聊天允许它；它绝不会在密码框中输入，工具栏按钮可以让它暂停。**设置** 会写出一个小型辅助程序（由 Node.js 运行），并且只为你的电脑上有的浏览器注册它（你的用户注册表项，不需要管理员权限）；**移除** 会把这一切收回。`comedy browser setup|status|remove`。
- **用大白话写的端到端测试**（`lib/e2e.js`、`run_e2e` 工具、`/e2e`、`comedy test`、e2e-tests 指南）。测试规格是 `.comedy/tests/<name>.test.md`，其中的步骤类似 `- open /login`、`- type "ada@example.com" into "Email"`、`- click "Sign in"`、`- see "Welcome"`。它们在无头的 Chrome 或 Edge 中运行，使用一次性的配置文件，每个测试一个全新的上下文，网络被限制在你的电脑上（其他任何地址都会被拒绝并列出）；失败的步骤会给出原因和一张截图。
- **SSH 文件夹**（文件夹菜单 → SSH 文件夹…；`lib/remote.js`）。项目可以是另一台电脑上的 `user@host:/path`：列出、读取、写入、编辑、搜索和运行命令都能通过你的电脑自己的 ssh 和你的密钥在那里工作，适用同样的批准规则（Sandbox 会拒绝在那里运行命令，因为它无法把命令限制住）。当 ssh 需要密码、口令短语，或者对新主机回答“是”时，问题会在应用中弹出（或者在 CLI 中，隐藏输入），答案不会被保存。终端面板会在该文件夹中打开一个 ssh 会话。`comedy run --dir ssh://user@host/path …` 也可以用。
- **操作系统沙箱和命令中的机密**：见上文的权限。
- **产物**：图表（Chart.js）、可排序的表格（Grid.js）、带演讲者视图的幻灯片、每个产物的版本（‹ v2 of 3 ›）、HTML 产物的小型运行时（`window.comedy.store`、经你同意后询问 AI、给 AI 的评论）、在单独窗口中 **作为应用打开** / **演示**、**另存为 PDF**、回复中的图片，以及对任意回复 **另存为…** Word / PDF / Markdown。
- **终端与 Git**：终端面板中的真实终端（node-pty，在你要求时安装）、命令输出中的颜色；文件面板的 Git 区域，带统一和并排的差异、按文件和按补丁块暂存、由 AI 写提交信息的提交、拉取/推送，以及 GitHub 拉取请求（列出、带检查和评论的详情、评论、创建、检出）。
- **桌面**：托盘、全局快捷键呼出的快速输入框、`comedy://` 链接、开机启动、带“打开”的通知、任务栏徽章、从你自己的源检查更新、在单独窗口中的聊天、页内查找（Ctrl+F）、与 AI 共享的浏览器标签页的实时标签（元素选取器、控制台和网络日志），以及 `screen_capture`（每次都询问；Comedy Harness 会为此把自己最小化）。
- **技能、插件和 mod**：带允许的工具、模型、分叉运行、路径提示、钩子和 `!command` 行的技能（`/skill-doctor`）；来自文件夹、zip、git、npm 或市场的插件（命令、技能、代理、钩子、MCP 服务器、`.mcpb` 包、评测）；添加状态栏、面板、命令和工具检查的 mod，每个都在被锁定的 worker 中运行。
- **工具**：`lsp` 工具（TypeScript 和 Python 语言服务器：错误、定义、引用、重命名）、代码模式（`run_code` 和已保存的工作流）、有 ripgrep 时就用它、聊天索引和文件索引、支持包和崩溃日志。

<a id="how-it-was-built"></a>

## 它是如何构建的

这套功能是通过用 REA 对已安装的 **DeepSeek Harness 0.2.2-rc.3** 和 **Ollama app 0.40.16** 做逆向工程（仅静态分析）绘制出来的。这里所有的代码都是原创的。没有从任何一个应用中复制代码、品牌或资源。

`public/memory.js` 中的记忆规则，遵循了 Google 的 Gemini 代理处理记忆的方式，这是用 REA 从已安装的 **Antigravity** 语言服务器中绘制出来的（仅静态字符串）：记忆记录的是你是谁、你希望得到怎样的帮助，而不是你问了什么；它们保留来源，被更新而不是重复；它们被当作起点，而不是事实依据。代码和提示都是 Comedy Harness 自己的。

`public/providers.js` 中的提供商列表（提供商 ID、端点、认证方式、模型 ID 和能力标志）是用 REA 从 DeepSeek Harness 内置的提供商目录中绘制出来的。只沿用了这些事实；请求、流式传输和发现的代码都是 Comedy Harness 自己的。

<a id="from-local-ai-studio"></a>

## 来自 Local AI Studio

这些来自 create-tools-studio 中的 Local AI Studio 插件，并为 Comedy Harness 重写过：

- **记忆**：跨聊天记住的关于你的事情。你可以自己添加，对代理说“remember that…”，或者打开自动记忆。记忆是你设置导出的一部分。只保留持久的内容：你陈述的关于自己的事实、偏好、长期规则（“always…”“from now on…”）和更正。问题、搜索和一次性的任务绝不会被保存。自动记忆会在询问模型之前，先用代码把这些过滤掉，然后检查模型建议的每条记忆是否与你实际说过的相符（`public/memory.js`）。
  记忆面板有自己的 **导入** 和 **导出** 按钮：一个小小的 `comedy-harness-memory-YYYY-MM-DD.json` 文件，里面只有你的记忆。导入是合并（不会移除任何东西，重复的会被跳过，机密会被拒绝），也接受完整的导出文件或每行一条记忆的纯文本列表。
- **较早的聊天**：当你提到之前的对话（“what did we talk about last time?”“the script we made the other day”）时，Comedy Harness 会翻查你较早的聊天，并把匹配的部分交给模型。带工具的模型也可以自己调用 `search_chats`，并在你要求时用 `remember` 保存它们找到的内容。
- **网页搜索**：代理可以在获取页面之前先搜索网页（先 DuckDuckGo，然后 Wikipedia，再是粉丝维基）。结果会与你的问题对照，只与问题共享一个词的结果会被丢弃（问狗为什么可爱，不会再带回一部叫“2 Stupid Dogs”的动画片）。有些网络服务商会把 DuckDuckGo 的地址重定向到一个拦截页面（搜索随后会因 SSL 错误而失败，尽管在你的浏览器里 DuckDuckGo 能正常打开，因为浏览器使用了安全 DNS）。Comedy Harness 会注意到这一点，并同样通过安全 DNS（DNS over HTTPS）查找这个地址。每个搜索来源都是如此：Wikipedia、粉丝维基，以及用你的密钥访问的 Tavily 和 Brave API，所以在 API 地址被拦截的地方，密钥仍然有效。每个被拦截的地址都会被记住，所以之后的搜索会立刻通过安全 DNS。如果 DuckDuckGo 在连续很多次搜索之后用机器人检查来应答，它会被暂停 10 分钟，期间由 Wikipedia 和粉丝维基来回答；在设置里添加一个免费的 Tavily 或 Brave 密钥可以避免这种情况。
- **事实是查出来的，不是猜出来的**：对于关于某个具名事物的事实性问题（“Name 5 Silksong characters”“Who made Undertale?”），Comedy Harness 会先搜索，任何模型都一样，并读取最佳文章中匹配的章节（剧情和角色、发行……）。答案中的名字列表随后会与找到的内容核对：编造的名字会让答案重做一次，仍然无法验证的内容会在答案下面标记出来。
- **每个模型都会得到的规则**（`public/textrules.js`）：尽管有错别字、糟糕的语法或缺失的上下文，也要读懂用户的意图；绝不撒谎或编造（笑话和虚构作品只在被要求或显而易见时才可以）；真相就是不知道时，就说“I don't know”；只回答被问到的。
- **附件警告**：当所选模型无法完全使用某个文件时，文件标签会变红并给出原因：没有视觉能力的模型上的图片，或者比模型上下文还长的文本文件。
- **书写效果**：思考的文字像回复一样逐字打出来，而你在消息中高亮选中的文字，在这条消息还在书写时会一直保持高亮。
- **名称**：每个模型都被告知，要按你和来源的拼写方式来拼写名称，被拆开的名称会在回复之后被拼回去（你写的是 Deltarune 时，“Delta Rune”会变成“Deltarune”）。
- **工作室工具**（AI 自己的工具：没有按钮，没有侧边栏入口；结果在聊天中显示为卡片）。代码：`lib/studio.js`、`lib/office/`、`public/studio.js`、`public/calc.js`。
  - **骰子和硬币**（`roll_dice`、`flip_coin`）：来自操作系统的真正随机数。`d20`、`2d6+3`、`4d6kh3`、优势 / 劣势、`d100`。
  - **智能计算器**（`calculate`）：精确的分数、百分比、乘方、根、阶乘、单位换算、平均数、质数、一次和二次方程。消息中的数学会在模型回答之前先算出来。它按你所用语言的写法读写数字（在印尼语里，`1.500 + 2.000` 等于 3500），并能听懂 10 种语言里围绕算式的简单说法（`15% dari 240`、`5 km ke mil`）。
  - **调色板**（`detect_palette`）：EveryInk 的“从图片取调色板”（它的中位切分，经过改进，不会出现图片里没有的混合色，或者取它最常用的精确颜色），2 到 32 种颜色，带占比和情绪标签，可以复制为 CSS 变量、JSON 或 GIMP 调色板。代码：`lib/vision/colors.js`。
  - **图片中的文字**（`read_image_text`）：EveryInk 的“图片转文字”引擎：把 Windows 的离线文字识别，对一连串清理过的副本（Standard、Pixel Font Boost、Colour-Channel Dark Mode、Scribble & Cursive、Inverted、Binarization）逐一运行并打分，再按位置逐行合并。当模型看不了图片，或者你问一张图片上写了什么时，它会自己运行。代码：`lib/vision/ocr.js`。
  - **内置视觉**（`look_at_image`，隐藏插件）：见下文。
  - **取色器**（`pick_color`，隐藏插件）：指定点的精确颜色、文字的颜色，或者图片的颜色角色，已清理掉压缩噪点；见下文。
  - **PowerPoint**（`create_presentation`）：28 种版式（图表、仪表板、表格、时间线、漏斗、路线图、SWOT、定价……）和 14 种主题，用原生形状绘制，带演讲者备注。
  - **Word**（`create_document`）和 **Excel**（`create_spreadsheet`）：把 Markdown 变成带样式的 `.docx`（封面、目录、表格、提示框、页码）；带数字格式、实时公式、合计、筛选器和彩色状态单元格的工作表。
  - **直接回答**：一次掷骰、一次抛硬币、一个算式、一份调色板或一个构建好的文件，由框架自己报告，不经过模型，所以是即时的，也不会被错误地转述。如果缺少什么（哪种骰子、没有附加图片、没有主题），它会先询问。
  - **斜杠命令** 作为第二种入口：`/roll d20`、`/flip`、`/calc 15% of 240`、`/palette`、`/ocr`、`/ppt topic`、`/doc topic`、`/sheet topic`。
  - 文件会保存到 `Documents\Comedy Harness`，除非给出了路径，并列在产物面板中。本地模型不必调用这些工具：框架会发现这个请求，让模型写出内容，再构建文件。像“add a slide about pricing”这样的后续请求会重新构建它。
- **可信度**：本地模型的回答会显示模型有多大把握的估计。它不是正确性的保证。

“选择其他文件夹…”会打开 Windows 的文件夹选择器。

---

← [钩子、扩展与存储](extend.md) · [所有页面](README.md)
