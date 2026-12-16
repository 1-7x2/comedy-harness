<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.ja.md) · [すべてのページ](README.md)

# スラッシュコマンド

Comedy Harness のすべての `/` コマンドを、ひとつの共通リストからまとめています。別名、後ろに続けられる内容、それぞれが動く場所（アプリ、ターミナル CLI、ACP で接続した IDE）がわかります。メッセージ欄に `/` と入力するか、ターミナルチャットで Tab を押して検索・選択できるほか、チャット内で `/help` を実行して一覧を見ることもできます。`!command` やシェルのオプション、チャット用のツールについては[ターミナル CLI とコマンド](cli.md)をご覧ください。

**このページの内容：** [チャット](#chats) · [Modes and models](#modes) · [コード](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [保存したプロンプト](#saved-prompts)

<a id="chats"></a>

## チャット

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | 新しい会話を始める |  | ✓ | ✓ | ✓ |
| `/compact` | 古いメッセージを要約してコンテキストを空けます。残したい内容を追加できます: /compact &lt;注目点&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | このチャットの短い要約から新しいチャットを始めます: /handoff &lt;次の目標&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | このチャットのブランチ: 切り替えるか、要約を持ち越せます |  | ✓ | ✓ |  |
| `/rewind` | AI のファイル変更をあるメッセージまで元に戻す |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | このチャットについての横からの質問（追加されません） | your question（必須） | ✓ | ✓ | ✓ |
| `/steer` | AI の作業中: 次のステップで読まれ、停止はしません (Ctrl+Enter) | what to change（必須） | ✓ | ✓ |  |
| `/inject` | AI の次のステップ、または次のメッセージのためのコンテキスト（単独のターンは発生しません） | the context（必須） | ✓ | ✓ |  |
| `/recap` | このチャットの短いまとめ：済んだことと残っていること |  | ✓ | ✓ | ✓ |
| `/context` | コンテキストウィンドウの中身を項目ごとに |  | ✓ | ✓ | ✓ |
| `/cost` | このチャットで使ったトークン (プロバイダーが報告すれば料金も) |  | ✓ | ✓ | ✓ |
| `/status` | モデル、モード、フォルダー、ブランチ、PR 監視、ループ |  | ✓ | ✓ | ✓ |
| `/insights` | チャットのレポート：利用状況、ツール、モデル、プロジェクト | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | このチャットの名前を変更: /rename 新しい名前 | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | このチャットを新しいチャットにフォーク |  | ✓ | ✓ |  |
| `/copy` | 最後の回答をコピー |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | このチャットを Markdown でダウンロード |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id（必須） |  | ✓ |  |
| `/help` | コマンドを表示 |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | モードを切り替えます（自分のモードも）: /mode &lt;名前&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | プランモードに切り替え | what to plan | ✓ | ✓ | ✓ |
| `/agent` | エージェントモードに切り替え | what to do | ✓ | ✓ | ✓ |
| `/chat` | チャットモードに切り替え (ファイル/コマンドのツールなし) | your message | ✓ | ✓ | ✓ |
| `/goal` | 自律的な複数ステップのゴールモード (プロンプトは任意) | the goal | ✓ | ✓ | ✓ |
| `/boost` | 厳密で深い推論のブーストモード (プロンプトは任意) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | 設計判断を固めるための対話型アーキテクチャ/デザイン面談 | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | 思考: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | 高速モード：設定の高速モデル、なければ思考オフ（もう一度で元に戻す） |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | ローカルの Ollama モデルを管理 |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## コード

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | 変更にバグがないかレビュー | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | 変更のセキュリティ問題を監査 | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | 最近変更されたコードの分かりやすさをレビュー | what to look at | ✓ | ✓ | ✓ |
| `/verify` | プロジェクトをエンドツーエンドで検証 | what to check | ✓ | ✓ | ✓ |
| `/e2e` | エンドツーエンドテスト：/e2e で実行、/e2e テスト内容 で作成 | what to test | ✓ | ✓ | ✓ |
| `/init` | プロジェクト指示ファイルを作成または更新 |  | ✓ | ✓ | ✓ |
| `/deep-research` | 疑問を深く調査: /deep-research テーマ | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: アプリ、ファイル、ページを調べる (テキストなしなら REA タブ) | an app, file or page | ✓ | ✓ |  |
| `/ide` | 現在のプロジェクトを IDE / エクスプローラーで開く |  | ✓ |  |  |
| `/doctor` | セットアップ確認: ツール、Git、GitHub、環境 |  | ✓ | ✓ |  |
| `/env`, `/environments` | 環境: フォルダー、ワークツリー、リモートマシン |  | ✓ | ✓ |  |
| `/skill-doctor` | すべてのスキルを点検：問題点や知っておくこと |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | 変更されたファイルを表示（ファイルタブ） |  | ✓ | ✓ | ✓ |
| `/branch` | Git ブランチ: /branch で一覧を開き、/branch 名前 で切り替え | a branch | ✓ | ✓ |  |
| `/pr` | GitHub プルリクエスト: /pr、/pr 12、/pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | このブランチの PR を監視し、失敗したチェックを自動で修正: /autofix-pr [番号] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | 作業フォルダーを変更 | a folder | ✓ | ✓ |  |
| `/add-dir` | このチャットで別のフォルダーも扱う: /add-dir [パス] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | インタラクティブブラウザーのパネルを開く、または URL へ移動 | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address（必須） |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text（必須） |  | ✓ |  |
| `/terminal` | 作業フォルダーでターミナルを開く（Terms タブ） |  | ✓ |  |  |
| `/ocr`, `/readtext` | 添付画像の文字を読む |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | 添付画像のカラーパレット |  | ✓ | ✓ | ✓ |
| `/ratio` | このチャットの画像と動画の縦横比: /ratio 16:9、/ratio 9:16、/ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | PowerPoint を作成: /ppt テーマ | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Word 文書を作成: /doc テーマ | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Excel を作成: /sheet 記録する内容 | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian ノート: /note テーマ、/note add "文章" to ノート、/note link A and B、/note search 語句 | the topic | ✓ | ✓ | ✓ |
| `/vault` | Obsidian の保管庫を選ぶ (設定 → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | このセッションで得た再利用できる教訓や SKILL.md を保存 | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | バックグラウンドのエージェントに任せる：自分で作業します（エージェントタブで確認） | the task（必須） | ✓ | ✓ |  |
| `/loop` | プロンプトを繰り返す: /loop 5m プロンプト、/loop list、/loop stop [ID\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | 繰り返しのオートメーションを予約 |  | ✓ | ✓ |  |
| `/workflow` | 保存したワークフローを実行：/workflow 名前（名前なしで一覧） | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | プロジェクトのワークスペースを追加・管理 |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | カスタマイズを開く (スキル、ルール、REA、MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | スキルとカスタマイズを再読み込み |  | ✓ | ✓ | ✓ |
| `/focus` | 集中モードのオン・オフ（Alt+Shift+F） |  | ✓ |  |  |
| `/cli` | 新しいウィンドウでターミナル CLI を開く (同じチャット) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| コマンド | 内容 | 後ろに続けられること | アプリ | ターミナル | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | 正確な計算機: /calc 15% of 240 | a sum, like 15% of 240（必須） | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | サイコロを振る: /roll d20、/roll 2d6+3 (種類なしならどのサイコロか確認) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | コインを投げる: /flip、/flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | このチャットのモデルとチェス：/chess、/chess black 5、/chess 3+2、/chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | ジョークを言う (トークン消費なし) |  | ✓ | ✓ |  |
| `/j`, `/hj` | ジョーク: ジョーク・ダジャレ担当がこのメッセージを読みます（文中のどこかに /j または /hj） | your joke（必須） | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## 保存したプロンプト

自分で保存したプロンプト（**カスタマイズ → スキル**で追加）も、アプリとターミナルチャットの両方で `/name` として実行できます。名前の後ろに入力した内容はプロンプトの末尾に付け加えられるか、プロンプト内の `$ARGUMENTS` の位置に入ります。

---

← [ターミナル CLI とコマンド](cli.md) · [すべてのページ](README.md) · [フック、拡張機能、ストレージ](extend.md) →
