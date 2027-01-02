<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy Harness のロゴ">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Ollama と 36 のクラウドモデルプロバイダーに対応した、ローカルファーストの AI エージェントハーネスです。<br>サインインもアカウントもクラウド同期も不要。チャットはエクスポートもインポートもできる普通のファイルです。</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="最新リリース" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="ビルドの状態" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT ライセンス" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/ja/tools.md"><img alt="組み込みツール：140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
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

### インストール

**Windows**（PowerShell）：

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** と **Linux**（ターミナル）：

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

最新リリースのセットアップをダウンロードし、確認してから開きます。最新版が欲しいときは、いつでももう一度実行してください。[リリース](https://github.com/1-7x2/comedy-harness/releases/latest)から自分でファイルをダウンロードすることもできます：

| プラットフォーム | ダウンロード |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe`（インストーラー）または `comedy-harness-<version>-windows-x64.zip`（ポータブル版） |
| macOS（Apple Silicon） | `comedy-harness-<version>-macos-arm64.dmg` または `comedy-harness-<version>-macos-arm64.zip` |
| macOS（Intel） | `comedy-harness-<version>-macos-x64.dmg` または `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`、`comedy-harness-<version>-linux-x64.tar.gz` または `comedy-harness-<version>-linux-x64.zip` |
| Android（Comedy Chat、チャット専用） | `comedy-chat-<version>-android.apk` |

セットアップはまだコード署名されていないため、初めて開くときに Windows や macOS が警告を出すことがあります。各リリースの `SHA256SUMS` に全ファイルのチェックサムが載っています。

セットアップでは Ollama、Obsidian、Git、GitHub CLI も選べ、CodeGraph と RTK を入れ、使い方も説明します。詳しくは [セットアップとアンインストーラー](docs/ja/install.md#the-setup-and-the-uninstaller).

ターミナル CLI も付いています。ターミナルで `comedy` と入力してください。詳しくは[インストールと起動](docs/ja/install.md)をご覧ください。

初めてですか？[ガイド](https://1-7x2.github.io/comedy-harness/docs/guide/ja/)では、基本を一つずつ画像つきで紹介しています。

### モデル

[Ollama](https://ollama.com)（および LM Studio、llama.cpp、vLLM）によるローカルモデル、または DeepSeek、OpenAI、Anthropic、Google Gemini、OpenRouter、Groq、Mistral、xAI など 36 のクラウドプロバイダーを使えます。キーはローカルに保存されます（Windows では Windows アカウントで封印されます）。詳しくは[モデルとプロバイダー](docs/ja/models.md)をご覧ください。

### エージェント

Comedy Harness には、メッセージ欄の横で切り替えられる 5 つのモードがあります：

- **エージェント** - 既定のモード。ファイルの読み取り・書き込み・編集、コマンドの実行、ブラウザーの操作を行い、作業をヘルパーエージェントに任せます
- **プラン** - 読み取り専用。周りを調べたうえで、承認してもらうためのプランを出して終わります
- **ゴール** - `/goal`：目標を達成するまで作業と確認を続けます
- **ブースト** - `/boost`：大きな変更や難しい変更のための、設計レベルの徹底した厳密さ
- **チャット** - 会話とウェブツールのみ

チームワークは常にオンです。ヘルパーが同時に作業し、自分のヘルパーエージェントを Markdown で書くことができ、ヘルパーは専用の Git コピーで作業でき、エージェントが終える前にレビュー担当のヘルパーが変更されたファイルを確認します。詳しくは[エージェント](docs/ja/agents.md)をご覧ください。

### できること

- **組み込みツール**：[REA](docs/ja/tools.md#rea-reverse-engineer-anything-built-in)（Reverse Engineer Anything）、[CodeGraph](docs/ja/tools.md#codegraph-built-in-a-map-of-the-projects-code)、[MCP サーバー](docs/ja/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects)、AI と共有する[ブラウザータブ](docs/ja/tools.md#the-browser-tab-shared-with-the-ai)、どのモデルも読み返せる[バックグラウンドタスク](docs/ja/tools.md#background-tasks-what-runs-and-ran-in-a-chat)、[コンピューター操作](docs/ja/tools.md#computer-use-the-ai-works-on-your-windows-desktop)、そして画像・サウンド・動画・3D のための[メディアスタジオ](docs/ja/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code)
- **[自分で作るツール](docs/ja/tools.md#tools-an-ai-makes)**：必要なことができるツールがなければ、AI が作ります。使うたびに確認し、どのモデルでも使ったり直したりできます
- **組み込みのウェブ検索**：[複数の検索エンジンに同時に](docs/ja/tools.md#web-search-more-providers)聞きます。キーもインストールも不要で、1 つの回答に使う結果の数を選べます
- **アプリのことも頼めます**：[チャット、設定、リマインダー、使い方](docs/ja/tools.md#comedy-harness-itself)を、アプリでもターミナルでも
- **小さな作業を正確に**：[Word を PDF に、写真に文字、顔を隠す](docs/ja/tools.md#files-documents-and-data)、[単語数、パスワード、QR コード](docs/ja/tools.md#exact-answers)
- **隠しプラグイン**（すべてのモデルで動作）：[内蔵ビジョン](docs/ja/plugins.md#hidden-plugin-built-in-vision)、[カラーピッカー](docs/ja/plugins.md#hidden-plugin-the-colour-picker)、[動画フレーム](docs/ja/plugins.md#hidden-plugins-video-frames-and-picture-numbers)、[聴覚](docs/ja/plugins.md#hidden-plugin-hearing)、[言葉遊びとジョーク](docs/ja/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[パーソナライズ](docs/ja/features.md#personalization)**：口調、カスタム指示、ニックネーム、代名詞。どのチャットでも、すべてのモデルが守ります
- 3 つに分かれ、それぞれにスイッチがある**メモリー**：[メモリーの要約、チャットから、プロジェクトメモリー](docs/ja/features.md#memory)
- **プロジェクト**：[ローカル、Git Worktree、SSH、WSL の環境](docs/ja/git.md#environments-local-git-worktree-ssh-and-wsl)、プルリクエスト・イシュー・アクション・PR 監視を備えた [Git と GitHub](docs/ja/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)、そして [Obsidian ノート](docs/ja/features.md#obsidian-notes)
- **最初から慎重**: [プロジェクトの Markdown ファイルを最初に読む](docs/ja/agents.md#rules-files)、[専用のブランチ、テスト一式、プルリクエスト前の質問、そのあとの CI の結果](docs/ja/git.md#the-ais-own-branch-tests-and-pull-requests)、[待つ間のタイマー](docs/ja/agents.md#waiting-with-a-timer)、[すべての回答の推論トレース](docs/ja/agents.md#the-reasoning-loop-and-its-trace)。どのモデルでも同じです
- **安全性**：[権限プリセット、ハードリミット、Sandbox](docs/ja/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules)、[誠実な作業ルール](docs/ja/agents.md#honest-work-no-cheating-on-tests-no-rewrites)（テストでのごまかし禁止）、[AI によるファイル変更の取り消し](docs/ja/agents.md#undo-the-ais-file-changes)
- **待っている間に**：アプリと[ターミナル](docs/ja/cli.md#terminal-cli)で [Block Cascade](docs/ja/features.md#what-it-does)、そしてあなたのモデルとの[チェス](docs/ja/features.md#what-it-does)。対局の振り返りも付いています
- **スマートフォンで**：チャット用の Android アプリ [Comedy Chat](docs/ja/install.md#comedy-chat-the-android-app)。API キー、または自分の PC のモデルで使えます
- **どこでも**：デスクトップアプリ、ブラウザー版、[ターミナル CLI](docs/ja/cli.md#terminal-cli) で、10 の言語に対応し、Windows・macOS・Linux で動きます

[すべての機能](docs/ja/features.md#what-it-does)をご覧ください。

### ドキュメント

| ページ | 内容 |
| --- | --- |
| [画像つきガイド](https://1-7x2.github.io/comedy-harness/docs/guide/ja/) | 基本を一つずつ：メッセージ、モデル、トグル、メニュー、右クリック、権限 |
| [インストールと起動](docs/ja/install.md) | インストール、起動、セットアップとアンインストーラー、別のデバイスへの移行 |
| [機能](docs/ja/features.md) | 全機能の概要、チャット、ドキュメント、Obsidian ノート、ショートカット |
| [エージェントとモード](docs/ja/agents.md) | モード、ヘルパーエージェント、オートメーション、必要なときに読み込むツールとガイド、誠実な作業ルール |
| [モデルとプロバイダー](docs/ja/models.md) | プロバイダー、ローカルのモデルサーバー、料金、小さなモデルでのツール呼び出し |
| [組み込みツール](docs/ja/tools.md) | REA、CodeGraph、MCP、ブラウザータブ、コンピューター操作、メディアスタジオなど |
| [隠しプラグイン](docs/ja/plugins.md) | ビジョン、カラーピッカー、動画フレーム、聴覚、言葉遊びとジョーク |
| [環境、Git と GitHub](docs/ja/git.md) | ローカル、Git Worktree、SSH、WSL、プルリクエスト、イシュー、アクション、PR 監視 |
| [権限と安全](docs/ja/permissions.md) | プリセット、ハードリミット、Sandbox、フォルダーの信頼 |
| [ターミナル CLI とコマンド](docs/ja/cli.md) | CLI、スラッシュコマンド、`!command`、引き継ぎとエクスポート |
| [スラッシュコマンド](docs/ja/commands.md) | すべての `/` コマンドと、使える場所 |
| [フック、拡張機能、ストレージ](docs/ja/extend.md) | フック、拡張機能、Webhook、チャンネル、ストレージとトレース |
| [新機能と開発の歴史](docs/ja/changelog.md) | 最新のラウンド、開発の経緯 |

### コントリビュート

バグ報告やアイデアは [Issues](https://github.com/1-7x2/comedy-harness/issues) で歓迎しています。プルリクエストを開く前に[コントリビューションガイド](CONTRIBUTING.md)をお読みください。セキュリティの問題を報告するには[セキュリティポリシー](SECURITY.md)をご覧ください。

### ライセンス

Comedy Harness は [MIT ライセンス](LICENSE)です。`public/vendor/` に同梱しているライブラリはそれぞれ独自のライセンスのままで、その一覧は [LICENSES.txt](public/vendor/LICENSES.txt) にあります。
