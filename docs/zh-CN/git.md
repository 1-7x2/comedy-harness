<p align="center">
  <a href="../zh-CN/git.md">中文（简体）</a> |
  <a href="../en/git.md">English</a> |
  <a href="../fr/git.md">Français</a> |
  <a href="../de/git.md">Deutsch</a> |
  <a href="../id/git.md">Bahasa Indonesia</a> |
  <a href="../ja/git.md">日本語</a> |
  <a href="../ko/git.md">한국어</a> |
  <a href="../pt/git.md">Português</a> |
  <a href="../ru/git.md">Русский</a> |
  <a href="../es/git.md">Español</a>
</p>

[← Comedy Harness](../../README.zh-CN.md) · [所有页面](README.md)

# 环境、Git 和 GitHub

聊天在哪里工作（本地文件夹、Git worktree、SSH 或 WSL），以及 Git 和 GitHub 工具：分支、拉取请求、议题、操作和 PR 监视。

**目录：** [环境：本地、Git Worktree、SSH 和 WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git 和 GitHub：分支、拉取请求、议题、操作和 PR 监视](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [AI 自己的分支、测试和拉取请求](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## 环境：本地、Git Worktree、SSH 和 WSL

AI 工作的命名场所，每个都有自己的变量和初始化脚本（`lib/environments.js`、`lib/wsl.js`）。它们保存在 `settings.json` 中。

- **四种类型。** **本地**（你的电脑上的一个文件夹）、**Git Worktree**（一个 Git 仓库，带基础分支和分支前缀，默认是 `comedy/`）、**SSH**（主机、用户、端口、密钥文件和远程文件夹，与 SSH 文件夹相同：`ssh://user@host/path`）和 **WSL**（一个发行版和一个 Linux 文件夹：`wsl://<distro>/path`）。在 WSL 文件夹中，`list_dir`、`read_file`、`write_file`、`edit_file`、`multi_edit`、`search_files` 和 `run_command` 通过 `wsl.exe` 在发行版内部运行；其他工具需要 Windows 上的文件夹。
- **自动为你找到。** `discover` 会列出 `~/.ssh/config`（以及它 `Include` 的文件；只读取，绝不修改）中的主机别名、已安装的 WSL 发行版（`wsl --list --verbose`，不含 Docker Desktop 和 Rancher Desktop 自用的），以及文件夹的 Git 分支、默认分支和远程仓库。
- **变量。** 当聊天的文件夹就是某个环境的文件夹时，该环境的 `KEY=value` 键值对会随之而去：用于你的电脑上的 `run_command`、WSL 中和通过 SSH（在那里是每个命令前面的 `export` 行）、预览服务器，以及它的初始化脚本。名称只能由字母、数字和 `_` 组成。沙箱中的命令永远拿不到它们。
- **初始化脚本。** 每个环境可以有一个；它在环境中运行（Windows 上是 PowerShell，SSH 和 WSL 中是 shell），5 分钟后停止。没有的话，会使用文件夹中的 `.comedy/setup.ps1`、`.comedy/setup.cmd` 或 `.comedy/setup.sh`。
- **测试** 会检查它是否就绪：文件夹存在（对 worktree 来说，是至少有一次提交的仓库），或者 `uname` 和 `pwd` 在 SSH 或 WSL 中有应答。
- 每个环境还会保存一项互联网设置和一个默认权限（除非更改，两者都是“与设置相同”）。它们随环境一起保存；当你用 **在此使用**（见下文）选择环境时，默认权限会成为聊天的权限，否则由聊天自己的权限和设置决定 AI 可以做什么。
- **默认安全。** 列出、发现和测试不会询问（“每次都询问”除外）；创建、更改或删除环境、运行它的初始化脚本，或者添加文件夹，会先询问，Turbo 除外。在 Sandbox 预设下，命令不会在 SSH 或 WSL 文件夹中运行，因为在那里无法把它们限制在文件夹内。如果容器的镜像还不在你的电脑上，下载前会先询问，在 Turbo 下也一样。
- **额外文件夹。** 带 `add_dir` 的 `manage_environment` 会给聊天添加一个文件夹，就像 **+ → 添加文件夹**：AI 可以读取它而不必每次询问（在那里写入仍然会询问）。
- **一个环境中的更多文件夹。** 本地或 Git Worktree 环境除了主文件夹之外，还可以保留最多 20 个文件夹（编辑时用 **更多文件夹 → 添加文件夹**，或者 `manage_environment` 中的 `folders`）。**在此使用** 会把它们全部添加到聊天，与 **+ → 添加文件夹** 相同。
- **置顶。** 环境卡片上的 **置顶** 会把它固定在“环境”列表（以及 `manage_environment list`）的最顶部，并带有图钉标记。编辑它时置顶会保留；**取消置顶** 会取消。
- **在应用中：** 侧边栏的 **环境** 按钮、输入框上的 **环境** 标签（显示聊天的环境，额外的文件夹显示为 `+n`）、文件夹菜单、检出菜单和标题菜单（右键单击聊天标题或文件夹标签）中的 **环境…**，或者 `/env`。**在此使用** 会把一个环境应用到聊天：它的文件夹成为聊天的工作文件夹，Git Worktree 环境会设置 Git Worktree 检出模式（其他的是本地检出），而不是“与设置相同”的默认权限会成为聊天的权限。
- **此外：** 可以请 AI 来做（“add a WSL environment for Ubuntu in ~/app”），它会使用 `manage_environment`（`list`、`get`、`discover`、`create`、`update`、`delete`、`test`、`run_setup`、`set_default`、`add_dir`）。终端 CLI：`comedy env` 列出它们，`comedy env discover`、`comedy env test <name or id>`，以及 REPL 中的 `/env`（`/env discover`）。

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git 和 GitHub：分支、拉取请求、议题、操作和 PR 监视

文件面板中的 Git 区域和 GitHub 窗口（`public/gitpane.js`、`lib/git.js`、`lib/github.js`、`lib/prwatch.js`）。任何会更改 GitHub、推送或丢弃工作的操作，都会先询问。

- **默认使用 GitHub CLI（`gh`），可在设置中改为可选。** 默认情况下（**设置 → 模型和密钥** 中的 **默认使用 GitHub CLI（gh）**），Comedy Harness 通过 GitHub CLI 对 GitHub 工具（`gh auth token`，保存在内存中，绝不会暴露给页面）和 GitHub HTTPS 的 `git push` / `git pull` / `git clone`（通过 `gh auth git-credential`，包括 AI 在 `run_command` 中运行的命令）进行身份验证。它会在 shell 重启之前就检测到位于标准 Windows 安装文件夹中的 `gh`。如果 `gh` 尚未安装或登录，Comedy Harness 会显示一份可复制的、针对当前操作系统的设置教程（在 Windows 上：`winget install --id GitHub.cli`、`& "C:\Program Files\GitHub CLI\gh.exe" auth login`、`auth setup-git` 和 `auth status`）。GitHub CLI 是可选的：在 **设置 → 模型和密钥** 或 GitHub 窗口中把它关掉，就可以改用个人访问令牌（在你的电脑上加密保存）、`GITHUB_TOKEN` / `GH_TOKEN`，或者 Git 自己的凭据。
- **分支。** 分支切换器可以切换（只存在于 `origin` 上的分支会被检出并跟踪它）、创建、删除（强制删除未合并的工作会再次询问），以及把 `origin` 上最新的默认分支合并到当前分支。
- 两个列表旁边有 **全部暂存** 和 **全部取消暂存**（有合并冲突的文件不会包括在内），在提交信息里按 Ctrl+Enter 即可提交。Git 工作时按钮会等待，所以再点一次也不会提交两次。
- **储藏**：保存（包括未跟踪的文件）、逐个文件查看内容、**应用**（恢复更改并保留储藏）、弹出和丢弃。消息框处的分支菜单可以搜索，还有 **所有分支…**。
- **合并冲突**：一个栏会列出有冲突的文件，带有 **让 AI 解决**（保留双方的意图，删除标记，暂存文件）和 **中止合并**。
- **差异上的审查备注。** 在文件差异的任意一行上留下备注（“你希望 AI 如何修改这一行？”）；**发送给 AI** 会把它们作为对你未提交更改的一次审查，一并发出。
- **GitHub 窗口，四个标签页：**
  - **拉取请求**：列出、搜索和筛选（我的、请求我审查的）、创建、检出；详情中有检查、评论、审查和审查讨论串（可以解决它们）；合并（squash、merge 或 rebase）、自动合并、草稿 ↔ 就绪、批准、请求更改或评论，以及针对单行的评论。
  - **议题**：列出、阅读、创建、评论、关闭和重新打开。
  - **操作**：带作业和失败步骤的工作流运行、作业日志（或者 **让 AI 修复**，并附上日志）、**重新运行失败的作业**。
  - **仓库**：你的仓库，可搜索，以及 **克隆**（可选择添加为项目）。
- **AI 无需克隆就能在那里做的事：** 读取仓库的文件、代码和提交（`github_code`），查看、撰写和发布 Release（`github_releases`），查看有什么在等你处理（`github_inbox`），以及新建或 fork 仓库。`forge_code`、`forge_releases` 和 `forge_inbox` 在 GitLab、Gitea、Forgejo 和 Codeberg 上做同样的事。在计划模式下它只查看。
- **PR 标签。** 当聊天的分支有拉取请求时，顶栏会显示一个实时标签：`#number`、一个状态点（检查通过、失败或运行中、已合并、已关闭），以及当这个拉取请求被监视时，一只眼睛（开启了自动修复 CI 时是一道闪电）。悬停可以看到它的标题和状态；点击它会在 GitHub 窗口中打开那个拉取请求。它会随分支切换而变化，在 SSH 或 WSL 文件夹中以及窗口较窄时不显示。
- **PR 监视。** 在拉取请求的详情中，**监视 PR** 会在 Comedy Harness 运行期间每分钟检查一次（每个聊天监视一个拉取请求）；`/autofix-pr [number]` 会在开启自动修复 CI 的情况下开始一个。当检查失败、收到新的审查评论、分支出现合并冲突、所有检查通过，或者拉取请求被合并或关闭时，监视会记录下来，桌面应用会显示通知。监视处于活动状态时，应用每 15 秒获取一次这些事件。拉取请求被合并或关闭会结束监视，删除聊天也一样。
  - **自动修复 CI**：当检查失败、收到审查评论或出现冲突时，应用会自己向被监视的聊天发送一条修复提示（如果上一条回复仍在运行，就排队）：包含失败的检查和失败作业日志的末尾，带文件和行号的未解决审查评论，或者需要解决的冲突，AI 会修复、测试、提交并推送。没有自动修复时，这个事件只是一条通知。AI 也可以用 `github_watch_pr`（`status`）读取监视情况，并遵循 `autofix-pr` 指南。
  - **自动归档**：当拉取请求被合并或关闭时，聊天会取消置顶并标记为已归档（目前它仍然留在侧边栏里；还没有归档视图）。
- **AI 的工具**，对每个模型都可用：
  - `github_prs`：`status`、`list`、`for_branch`、`get`、`create`、`update`、`merge`、`auto_merge`、`comment`、`review`、`inline_comment`、`resolve_thread`、`checkout`。
  - `github_issues`：`list`、`get`、`create`、`update`、`comment`。
  - `github_checks`：`pr_checks`、`workflows`、`runs`、`jobs`、`job_logs`、`rerun_failed`、`trigger`、`wait`。
  - `github_watch_pr`：`watch`、`unwatch`、`status`、`check_now`，带有 `auto_fix` 和 `auto_archive`。
  - `github_repos`：`list`、`search`、`clone`。

  仓库就是文件夹的 `origin`（或者 `repository: "owner/repo"`）。读取从不询问（“每次都询问”除外）。任何会更改 GitHub 的操作、克隆，或者带 `auto_fix` 的监视，都会先询问，Turbo 除外。`git-github` 指南对它们有说明。
- **终端 CLI：** `comedy pr`（打开的拉取请求；`comedy pr closed` 或 `all`）、`comedy pr status`、`comedy pr <number>`；REPL 中有 `/pr`、`/branch`（列出，或 `/branch <name>` 切换）和 `/autofix-pr [number]`。

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## AI 自己的分支、测试和拉取请求

Comedy Harness 在应用和 CLI 中用代码约束所有模型遵守这些规则（`lib/gitflow.js`、`lib/testgate.js`）：

- **绝不直接改 main。** 当仓库处于主分支时，AI 在第一次更改之前会得到一个新分支，名称取自你的请求，并沿用你其他分支的风格。未提交的更改会一起带过去。如果检出的是其他分支，则留在那里。说“直接在 main 上工作”，AI 就会在这个聊天里直接改那里的文件，直到你要求新建分支；“提交到 main”只对那一条消息有效。也可以在 **设置 → 通用** 中关闭此规则。
- **随时可以重命名。** 分支显示在消息框中：点击即可重命名或切换到其他分支。在推送或发起拉取请求之前，AI 必须自己给它起一个合适的名字（`rename_branch`）。
- **先跑完整测试。** `git commit` 和拉取请求会等到整个测试套件（`npm test`、`pytest`、`cargo test`…）在当前内容上全部通过。只跑一个测试文件，或在最后一次更改之前跑的，都不算。如果因其他原因失败，AI 会询问你，“仍然提交”即可放行。
- **然后询问你。** 在更改了带远程仓库的项目之后：发起拉取请求、仅提交，或暂不处理。
- **之后等待 CI。** 推送、发起拉取请求或合并之后，AI 会自动等检查完成再结束，无需你开口，支持 GitHub、GitLab 和 Gitea。消息框上方的一行会显示已完成多少项；点击 **停止等待**、发送一条消息或说“不用等 CI”都会结束等待，满一小时也会结束。失败的检查会附上日志的末尾。如果检查在没有错误的情况下被停止，例如一直没有等到 macOS 机器，AI 会先查看原因，再重新运行一次。如果再次停止，或者是有人停止的，回答会说明为什么没有结果、AI 做了什么，以及你现在可以做什么。没有 CI 的项目不会等待（`lib/ciwait.js`、`public/ciresult.js`）。

你自己的提交和推送从不受限制。

---

← [隐藏插件](plugins.md) · [所有页面](README.md) · [权限与安全](permissions.md) →
