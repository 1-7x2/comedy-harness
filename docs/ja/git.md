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

[← Comedy Harness](../../README.ja.md) · [すべてのページ](README.md)

# 環境、Git と GitHub

チャットがどこで作業するか（この PC、Git ワークツリー、SSH、WSL）と、Git と GitHub のツールです：ブランチ、プルリクエスト、イシュー、Actions、PR 監視。

**このページの内容：** [環境：ローカル、Git Worktree、SSH、WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git と GitHub：ブランチ、プルリクエスト、イシュー、Actions、PR 監視](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [AI 専用のブランチ、テスト、プルリクエスト](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## 環境：ローカル、Git Worktree、SSH、WSL

AI が作業する名前付きの場所で、それぞれに専用の変数とセットアップスクリプトがあります（`lib/environments.js`、`lib/wsl.js`）。`settings.json` に保存されます。

- **4 つの種類。** **ローカル**（この PC のフォルダー）、**Git Worktree**（Git リポジトリ。ベースブランチと、ブランチのプレフィックス（既定は `comedy/`）付き）、**SSH**（ホスト、ユーザー、ポート、鍵ファイル、リモートのフォルダー。SSH フォルダーと同じで、`ssh://user@host/path`）、そして **WSL**（ディストリビューションと Linux のフォルダー：`wsl://<distro>/path`）。WSL のフォルダーでは、`list_dir`、`read_file`、`write_file`、`edit_file`、`multi_edit`、`search_files`、`run_command` が、`wsl.exe` を通じてディストリビューション内で実行されます。そのほかのツールには、Windows のフォルダーが必要です。
- **自動で見つかります。** `discover` は、`~/.ssh/config`（とそれが `Include` するファイル。読み取りのみで、変更はしません）のホストエイリアス、インストールされている WSL ディストリビューション（`wsl --list --verbose`）、そしてフォルダーの Git ブランチ、デフォルトブランチ、リモートを一覧します。
- **変数。** 環境の `KEY=value` のペアは、チャットのフォルダーがその環境のフォルダーであるときに、一緒に渡されます：この PC での `run_command`、WSL と SSH 経由（そこでは各コマンドの前の `export` 行として）、プレビューサーバー、そしてそのセットアップスクリプトに。名前には、文字、数字、`_` が使えます。Sandbox のコマンドには、決して渡されません。
- **セットアップスクリプト。** 各環境にひとつ持たせることができます。環境内（Windows では PowerShell、SSH と WSL ではシェル）で実行され、5 分で停止します。なければ、フォルダー内の `.comedy/setup.ps1`、`.comedy/setup.cmd`、`.comedy/setup.sh` が使われます。
- **テスト**は、準備ができているかを確認します：フォルダーが存在する（ワークツリーの場合は、少なくとも 1 つのコミットがあるリポジトリ）、または SSH や WSL で `uname` と `pwd` が応答する。
- 各環境は、インターネットの設定と既定の権限も保持します（変更しない限り、どちらも「設定と同じ」）。これらは環境とともに保存されます：既定の権限は、**ここで使う**（下記）で環境を選んだときにチャットの権限になり、そうでなければ、チャット自身の権限と設定が、AI にできることを決めます。
- **既定で安全です。** 一覧、検出、テストは、確認しません（「毎回確認」の場合を除く）。環境の作成、変更、削除、そのセットアップスクリプトの実行、フォルダーの追加は、Turbo を除き、先に確認します。Sandbox プリセットでは、SSH や WSL のフォルダーでコマンドは実行されません。そこではフォルダーの中に閉じ込めておけないためです。
- **追加フォルダー。** `add_dir` を指定した `manage_environment` は、**＋ → フォルダーを追加**と同じように、チャットにフォルダーを追加します：AI は、毎回確認せずにそれを読めます（書き込みは引き続き確認が入ります）。
- **ひとつの環境に、さらに多くのフォルダーを。** ローカルまたは Git Worktree の環境は、メインのフォルダーのほかに、最大 20 のフォルダーを保持できます（編集時の**ほかのフォルダー → フォルダーを追加**、または `manage_environment` の `folders`）。**ここで使う**は、それらすべてを、**＋ → フォルダーを追加**と同じようにチャットに追加します。
- **ピン留め。** 環境のカードの**ピン留め**は、それを環境リスト（と `manage_environment list`）の一番上に、ピンの印付きで固定します。編集してもピン留めは保たれ、**ピン留めを外す**で外れます。
- **アプリでは：**サイドバーの**環境**ボタン、入力欄の**環境**チップ（チャットの環境と、追加フォルダーの `+n` を表示します）、フォルダーメニュー、チェックアウトメニュー、タイトルメニュー（チャットのタイトルかフォルダーチップを右クリック）の**環境…**、または `/env`。**ここで使う**は、ひとつをチャットに適用します：そのフォルダーがチャットの作業フォルダーになり、Git Worktree の環境は Git Worktree のチェックアウトモードを設定し（ほかは Local Checkout）、「設定と同じ」以外の既定の権限は、チャットの権限になります。
- **ほかには：**AI に頼むこと（「~/app に Ubuntu の WSL 環境を追加して」）もできます。AI は `manage_environment`（`list`、`get`、`discover`、`create`、`update`、`delete`、`test`、`run_setup`、`set_default`、`add_dir`）を使います。ターミナル CLI：`comedy env` は一覧を表示し、`comedy env discover`、`comedy env test <name or id>`、そして REPL の `/env`（`/env discover`）があります。

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git と GitHub：ブランチ、プルリクエスト、イシュー、Actions、PR 監視

ファイルペインの Git ボックスと GitHub ウィンドウです（`public/gitpane.js`、`lib/git.js`、`lib/github.js`、`lib/prwatch.js`）。GitHub を変更するもの、プッシュ、作業を捨てるものは、先に確認します。

- **既定では GitHub CLI（`gh`）。設定で任意。** 既定では（**設定 → モデルとキー**の `Use GitHub CLI (gh) by default`）、Comedy Harness は、GitHub ツール（`gh auth token`。メモリー内に保持され、ページに公開されることはありません）と、GitHub の HTTPS の `git push` / `git pull` / `git clone`（`gh auth git-credential` 経由。AI が `run_command` で実行したコマンドも含む）を、GitHub CLI を通じて認証します。シェルの再起動前でも、Windows の標準のインストールフォルダーにある `gh` を検出します。`gh` がまだインストールされていない、またはサインインしていない場合、Comedy Harness は、コピーできる、OS ごとのセットアップのチュートリアルを表示します（Windows では：`winget install --id GitHub.cli`、`& "C:\Program Files\GitHub CLI\gh.exe" auth login`、`auth setup-git`、`auth status`）。GitHub CLI は任意です：**設定 → モデルとキー**か GitHub ウィンドウでオフにすると、代わりに、パーソナルアクセストークン（この PC に封印されます）、`GITHUB_TOKEN` / `GH_TOKEN`、または Git 自身の認証情報が使われます。
- **ブランチ。** ブランチ切り替えは、切り替え（`origin` にしかないブランチは、それを追跡するようにチェックアウトされます）、作成、削除（マージされていない作業の強制削除は、再び確認します）、そして `origin` の最新のデフォルトブランチを現在のブランチにマージします。
- **スタッシュ**：保存（未追跡のファイルも）、pop、drop。
- **マージ競合：**バーに競合しているファイルが一覧され、**AI に解決を頼む**（双方の意図を残し、マーカーを取り除き、ファイルをステージします）と**マージを中止**があります。
- **差分へのレビューノート。** ファイルの差分の任意の行にノートを残せます（「この行を AI にどう変えてほしいですか？」）。**AI に送る**は、それらすべてを、コミットされていない変更に対するひとつのレビューとして送ります。
- **GitHub ウィンドウ（4 つのタブ）：**
  - **プルリクエスト**：一覧、検索、フィルター（自分の、レビュー依頼）、作成、チェックアウト。チェック、コメント、レビュー、レビュースレッド（解決できます）付きの詳細。マージ（スカッシュ、マージ、リベース）、自動マージ、ドラフト ↔ レビュー可能、承認、変更の依頼、コメント、個別の行へのコメント。
  - **イシュー**：一覧、読み取り、作成、コメント、クローズと再オープン。
  - **アクション**：ジョブと失敗したステップ付きのワークフローの実行、ジョブのログ（またはログを添付した**AI に修正を頼む**）、**失敗したジョブを再実行**。
  - **リポジトリ**：あなたのリポジトリ（検索できます）と**クローン**（任意でプロジェクトとして追加）。
- **PR ピル。** チャットのブランチにプルリクエストがあると、上部バーにライブのピルが表示されます：`#number`、状態ドット（チェックの成功、失敗、実行中、マージ済み、クローズ済み）、そしてプルリクエストが監視されているときは目のマーク（CI を自動修正がオンなら稲妻）。マウスを重ねるとタイトルと状態が表示され、クリックすると、そのプルリクエストが GitHub ウィンドウで開きます。ブランチの切り替えに追従し、SSH や WSL のフォルダーや、狭いウィンドウでは表示されません。
- **PR 監視。** プルリクエストの詳細で、**PR を監視**は、Comedy Harness が動いている間、1 分おきにそれを確認します（チャットごとに、監視できるプルリクエストはひとつ）。`/autofix-pr [number]` は、CI を自動修正をオンにして開始します。チェックが失敗したとき、新しいレビューコメントが届いたとき、ブランチにマージ競合が生じたとき、すべてのチェックが通ったとき、プルリクエストがマージまたはクローズされたとき、監視はそれを記録し、デスクトップアプリが通知を表示します。監視がアクティブな間、アプリはこれらのイベントを 15 秒おきに取得します。マージまたはクローズされたプルリクエストは監視を終了し、チャットの削除も同じです。
  - **CI を自動修正**：チェックが失敗する、レビューコメントが届く、競合が生じると、アプリは、監視しているチャットに、修正のプロンプトを自動で送ります（返信がまだ実行中なら、キューに入ります）：失敗したジョブのログの末尾付きの失敗したチェック、ファイルと行付きの未解決のレビューコメント、または解決すべき競合で、AI が修正、テスト、コミット、プッシュを行います。自動修正がなければ、イベントは通知にとどまります。AI は、`github_watch_pr`（`status`）で監視を読み取ることもでき、`autofix-pr` ガイドに従うこともできます。
  - **自動アーカイブ**：プルリクエストがマージまたはクローズされると、チャットのピン留めが外れ、アーカイブ済みの印が付きます（いまのところサイドバーには残ります。アーカイブのビューはまだありません）。
- **AI のツール**、すべてのモデル向け：
  - `github_prs`：`status`、`list`、`for_branch`、`get`、`create`、`update`、`merge`、`auto_merge`、`comment`、`review`、`inline_comment`、`resolve_thread`、`checkout`。
  - `github_issues`：`list`、`get`、`create`、`update`、`comment`。
  - `github_checks`：`pr_checks`、`workflows`、`runs`、`jobs`、`job_logs`、`rerun_failed`、`trigger`。
  - `github_watch_pr`：`watch`、`unwatch`、`status`、`check_now`、`auto_fix` と `auto_archive` 付き。
  - `github_repos`：`list`、`search`、`clone`。

  リポジトリは、フォルダーの `origin`（または `repository: "owner/repo"`）です。読み取りは確認しません（「毎回確認」の場合を除く）。GitHub を変更するもの、クローン、`auto_fix` 付きの監視は、Turbo を除き、先に確認します。`git-github` ガイドがそれらを説明しています。
- **ターミナル CLI：**`comedy pr`（オープンなプルリクエスト。`comedy pr closed` または `all`）、`comedy pr status`、`comedy pr <number>`。REPL では `/pr`、`/branch`（一覧、または `/branch <name>` で切り替え）、`/autofix-pr [number]`。

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## AI 専用のブランチ、テスト、プルリクエスト

Comedy Harness は、アプリでも CLI でも、すべてのモデルにこれらのルールをコードで守らせます（`lib/gitflow.js`、`lib/testgate.js`）。

- **main では作業しません。** リポジトリがメインブランチにあるとき、AI は最初の変更の前に新しいブランチを受け取ります。名前は依頼の内容から、ほかのブランチのスタイルに合わせて付けられます。コミットしていない変更も一緒に移ります。別のブランチにいる場合はそのままです。「main で直接作業して」と言えばそのメッセージだけ許可され、**設定 → 一般** でルールをオフにもできます。
- **いつでも名前を変えられます。** ブランチはメッセージ欄に表示され、クリックすると名前の変更や切り替えができます。プッシュやプルリクエストの前には、AI が自分でふさわしい名前を付けなければなりません（`rename_branch`）。
- **まずテスト一式。** `git commit` とプルリクエストは、テスト一式（`npm test`、`pytest`、`cargo test`…）がちょうど今の内容で合格するまで待ちます。1 つのテストファイルだけの実行や、最後の変更より前の実行は数えません。別の理由で失敗したときは AI が尋ね、「それでもコミットして」で通ります。
- **そのあと尋ねます。** リモートのあるリポジトリを変更した作業のあとに、プルリクエストを作成するか、コミットだけにするか、今はしないかを聞きます。

あなた自身のコミットやプッシュが止められることはありません。

---

← [隠しプラグイン](plugins.md) · [すべてのページ](README.md) · [権限と安全](permissions.md) →
