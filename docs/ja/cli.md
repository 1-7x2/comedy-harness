<p align="center">
  <a href="../zh-CN/cli.md">中文（简体）</a> |
  <a href="../en/cli.md">English</a> |
  <a href="../fr/cli.md">Français</a> |
  <a href="../de/cli.md">Deutsch</a> |
  <a href="../id/cli.md">Bahasa Indonesia</a> |
  <a href="../ja/cli.md">日本語</a> |
  <a href="../ko/cli.md">한국어</a> |
  <a href="../pt/cli.md">Português</a> |
  <a href="../ru/cli.md">Русский</a> |
  <a href="../es/cli.md">Español</a>
</p>

[← Comedy Harness](../../README.ja.md) · [すべてのページ](README.md)

# ターミナル CLI とコマンド

ターミナル CLI、アプリとターミナルチャットのすべてのスラッシュコマンド、そして `!command`、タグ、ブランチ、引き継ぎ、エクスポートです。

**目次：** [ターミナル CLI](#terminal-cli) · [スラッシュコマンド](#slash-commands) · [`!command`、タグ、ブランチ、引き継ぎ、エクスポート](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## ターミナル CLI

`comedy`は、ターミナルで動く同じエージェントで、いまではアプリにずっと近づいています：

- 返信を書かれるそばから**ストリーミング**します（最初に「Thinking… 1.2k tokens」）。**Esc か Ctrl+C で**回答と実行中のコマンドが**止まります**。何も実行されていないときに Ctrl+C を 2 回押すと終了します。
- **アプリと同じようなメッセージボックス**（`lib/cli/messagebox.js`）が、きれいな画面の一番下にあります。**Enter** で送信、**Shift+Enter**（または Ctrl+J、または `\` と Enter）で改行、矢印キーで文章と以前のメッセージの中を移動できます。`/` と `@` でメニューが開き、**Tab** で灰色の候補を使えます。長い貼り付けは短い印になります。**Ctrl+G** は文章をエディターで開き、**Shift+Tab** はモード、**Alt+P** は権限を切り替えます。
- **AI の作業中にも書けます：** メッセージは今の手順が終わると読まれ、回答はボックスの上で続きます。
- **チャットはアプリのものと同じ場所に保存される**（`sessions/`）ので、アプリのサイドバーに表示され、どちらからでも続けられます：`comedy -c` はフォルダー内の最新のチャットを続け、`comedy --resume [id]` はひとつを選び、`comedy sessions` は一覧し、`/resume <id>` は切り替えます。
- アプリと**同じルール、メモリー、カスタム指示、権限ルール、フック、Sandbox、チェックポイント**、そしてアプリのツール：`manage_task`、`read_tasks`、`notebook_edit`、`create_artifact`、`create_skill`、`todo_write`、`ask_user`、`remember`、`search_chats`、`delegate_task`（ヘルパーは 1 つずつ実行されます）、サイコロ、コイン、電卓、Office ファイル、Obsidian ノート。
- `comedy "why do the tests fail?"` は、質問して、チャットにとどまります。`-p "<prompt>"`（または `run`）は、回答して終了します。`echo "…" | comedy run -` は、パイプからプロンプトを読みます。スクリプト向けに `--output-format json`（結果オブジェクトがひとつ）または `stream-json`（1 行にイベントがひとつ）。`--max-turns`、`--effort`、`--yes`（Turbo のようなもの。ダウンロードは引き続き確認します）、`--perm sandbox`、`--no-save`。未知のオプションは、無視されずにエラーになります。
- 保存したスラッシュプロンプトが REPL で使えます（`/review the parser`）。また `/effort`、`/rewind`、`/sessions`、`/tasks`、`/context`、`/btw <question>` も使えます。
- REPL の新機能：`/doctor`、`/env`、`/pr`、`/branch`、`/copy`、そしてガイドのコマンド `/code-review`、`/security-review`、`/simplify`、`/verify`、`/init`、`/autofix-pr`、`/deep-research`。シェルからは：`comedy doctor`、`comedy env [list|discover|test <name>]`、`comedy pr [list|status|<number>]`。GitHub、環境、プレビュー、デスクトップのツールは、`run` と REPL でも動作します。
- シェルからのそのほかのコマンド：`comedy trust [list|status|session|restrict|revoke] [path]`（どのフォルダーが自分のセットアップを読み込んでよいか）、`comedy ci-init`（イシューとプルリクエストでの `/comedy` 用の GitHub ワークフロー）、`comedy sessions --archived`。
- 独自のヘルパーエージェントと `isolation: "worktree"` は、CLI の `delegate_task` でも動作します。`--title "<name>"` は、新しいチャットに名前を付けます。
- Anthropic と Responses API が CLI で動作するようになりました（以前は、ひとつの返信からのツール結果が別々のメッセージとして返され、Anthropic はそれを拒否していました）。
- **アプリのウィンドウでできることも**：`comedy settings` は設定ウィンドウの項目を一覧し、変更します（`comedy settings style concise`、チャットでは `/settings`）。`comedy export-all` と `comedy import-all <file>`（`--vault` を付けると Obsidian の保管庫のノートも） はすべてを別の PC に移し、`comedy storage [clean]` と `comedy crash-log` はボタンと同じことをします。`comedy projects add <folder>`、`comedy projects set <name> command "npm test"`、`comedy prompts add <name> "<prompt>"`、`comedy env add <name> <folder>`、`comedy schedule add "daily at 9:00" "<prompt>"`、`comedy schedule change <name> when "mon at 7:30"`、`comedy schedule remind "17:00" "call mom"`、`comedy skills off <name>`、`comedy mcp add <name> <address>` は、サイドバーと**カスタマイズ**で変えられるものを変えます。`/browser` はページを読むかウェブを検索し、`/chess` はモデルと対局します。ターミナルで始めた対局はアプリで続けられ、その逆もできます。
- **待っている間に Block Cascade**：返信が書かれている間に Ctrl+T を押すか、`/block-cascade` と入力します。返信ができたときや AI が質問したときはゲームが止まり、返信の内容は失われません。ウィンドウには 42 桁と 23 行が必要です。
- `comedy upgrade` は Comedy Harness 自体を更新します（GitHub の `main` が新しく、かつすべてのチェックが成功しているときだけ。ソースフォルダーは `main` にあり、コミットされていないものがない必要があります）。`comedy acp` は、IDE 向けの ACP エージェントとして実行します。`comedy setup-ide [--dry-run|--uninstall|--doctor]` は、お使いの PC の IDE を接続します。`/offline` は、インターネットがないと使えないものを一覧し、ネットがないときは、バナーに「offline」と表示されます。
- **推論トレース**: `/trace` は直前のターンで AI が考え、行い、見たことを表示します。`/trace save [file]` と `comedy run "…" --trace run.jsonl` は JSON Lines として書き出します。

<a id="slash-commands"></a>

## スラッシュコマンド

すべてのコマンド、別名、動作する場所（アプリ、ターミナル、IDE）の完全な一覧は[スラッシュコマンド](commands.md)をご覧ください。

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`、そして `!command`（[`!command`、タグ、ブランチ、引き継ぎ、エクスポート](#command-tags-branches-handoff-and-export)を参照）

アプリにはさらに：

- **環境とセットアップ**：`/env`（環境）、`/doctor`（セットアップ確認）、`/add-dir [path]`（このチャットが作業してよい別のフォルダー。パスがなければ、選びます）。
- **Git と GitHub**：`/pr`（GitHub ウィンドウ。`/pr 12` はプルリクエスト #12 を開き、`/pr issues|actions|repos` は別のタブ）、`/autofix-pr [number]`（このブランチのプルリクエスト、または #number を、CI を自動修正をオンにして監視）、`/branch`（ファイルタブの Git ボックス。`/branch <name>` で切り替え）、`/diff`（ファイルタブ）。
- **チャット**：`/fork`（このチャットを新しいチャットに）、`/focus`（集中モードのオンとオフ）、`/loop 5m prompt`、`/loop list`、`/loop stop [id|all]`（セッションループ）、`/copy`（最後の返信をクリップボードへ）、`/status`（モデル、モードと権限、フォルダーと環境、ブランチ、PR 監視、ループ）、`/rename …`（`/title` と同じ）、`/clear`（`/new` と同じく新しいチャット）、`/reload-skills`（スキルとカスタマイズを再読み込み）。
- **ガイド**：`/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` は、そのガイドを読み込んで作業を始めます。メッセージ内でガイドの名前を挙げる（または `@skill:code-review`）と、今までどおり自動で読み込まれます。

ターミナル CLI のチャット（REPL）にはさらに：`/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy`（最後の返信をクリップボードへ）`/clear`、そして新しいガイドごとにコマンドがひとつ：`/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`。ターミナルチャットのそのほかのコマンド：`!command`、`/tag`、`/archive`、`/unarchive`、`/tree`、`/edit`、`/retry`、`/handoff <goal>`、`/export-html`、`/compact <focus>`、`/steer`、`/inject`、`/mode`（[`!command`、タグ、ブランチ、引き継ぎ、エクスポート](#command-tags-branches-handoff-and-export)を参照）。

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`、タグ、ブランチ、引き継ぎ、エクスポート

アプリとターミナルチャット（REPL）で使えます。サーバーのルートも示します。ここにあるどれも、チャットの保存の仕方は変えません：今までどおり、`sessions/` の同じファイルです。

- **`!command`** は、モデルを呼び出さずに、あなた自身がシェルコマンドを実行します：`!git status`。AI の `run_command` と同じガードを通り（権限プリセット、拒否リスト、ダウンロードガードは先に確認します）、出力と終了コードを表示し、短い `[Shell] $ …` のメモ（出力は 4,000 文字で切られます）をチャットに追加するので、AI の次の返信は、あなたが何を見たかを知っています。アプリでは、メッセージ欄に `!git status` と入力します：出力は、チャットに**シェル**カード（終了コード、時間）として表示され、あなたの権限が確認を求めるコマンドには、通常の承認が先に入ります（`POST /api/shell-escape`：`sessionId`、`ws`、`command`）。
- **`/tag <name>`** は、チャットにラベルを付けます（`/tag -<name>` で、ひとつ削除）。**`/archive`** は、削除せずにチャット一覧から隠し、**`/unarchive`** は戻し、`comedy sessions --archived` は隠したものを一覧します。`POST /api/sessions/tag`、`POST /api/sessions/archive`、`POST /api/sessions/bulk`（`ids`、`action`：`archive`、`unarchive`、`delete`、`export`、`tag`）は、アプリ向けに同じことをします。`GET /api/sessions?archived=1|0` は、一覧を絞り込みます。アプリでは：チャットを右クリック → **アーカイブ**または**タグ…**（タグは一覧で `#tag` として表示されます）、チャット一覧の下の**アーカイブを表示**、そして**複数のチャットを選択…**（タイトルまたは `#tag` で絞り込み）で、複数のチャットをまとめてアーカイブ、タグ付け、エクスポート、削除できます。`comedy sessions --all`（または `/sessions all`）は、新しい 25 件だけでなくすべてのチャットを表示します。
- **ブランチ。** `/edit <prompt>` は最後のメッセージを置き換え、`/retry` は最後の返信をもう一度求めます。以前のバージョンは、捨てられずに、ブランチとして保持されます。`/tree` はブランチを一覧し、`/tree <n>` はひとつに切り替え、`/tree summarize <n>` は、モデルにブランチを要約させ、その要約を、いま開いているブランチに持ち込みます（`public/sessiontree.js`）。アプリでは、`/tree` がブランチを、**ブランチに切り替え**と**このブランチに要約する**とともに開き、編集と再試行は、以前のバージョンをブランチとして保持します（メッセージの ‹ ›）。ターミナルで作られたブランチを持つチャットは、現在のブランチで開き、ほかのブランチも保持されます。
- **`/handoff <next goal>`** は、このチャットから新しいチャットを始めます：焦点を絞った下書き（依頼されたこと、主要な決定、触れたファイル、実行したコマンド、失敗した手順、どこまで進んだか、そしてモデルがオンなら短いモデルの要約）が表示され、あなたが「はい」と答えると、古いチャットにリンクされた（`handoffFrom`）新しいチャットの最初のメッセージになります。アプリでは、下書きが、編集できるウィンドウで開き、モデルの要約が付きます（既定でオン。チェックを外すと、モデルの呼び出しをスキップします）。**新しいチャットを開始**で送信されます。
- **`/compact <focus>`** は、チャットを畳み、何を残すかを伝えます：`/compact keep the API decisions`。アプリと CLI が対象です。
- **エクスポート。** `GET /api/export?format=json|html|md`（一部のチャットには `&ids=<chat>,<chat>` を、先にシークレットと個人のパスを伏せるには `&sanitize=1` を追加）は、インポートできる JSON、オフラインで開ける HTML ページ 1 枚、または Markdown を返します。ターミナルでは、`/export-html [file] [--sanitize]` が、現在のチャットをその HTML ページとして保存します（`lib/exporthtml.js`）。アプリでは、**⇅ インポート / エクスポート → エクスポート**に**形式**（JSON、HTML、Markdown）と**秘密情報と個人のパスを伏せる**（既定でオン）があり、`/export html redact`（または `md`、`json`）は、開いているチャットに対して同じことをします。**インポート**は、これらのファイルをすべて読み戻します：**⇅ インポート / エクスポート → インポート**、ターミナルの `/import <file>`、または `comedy sessions import <file>`（`lib/chatimport.js`）。推論トレース（`.jsonl`）とチェスの対局（`.pgn`）も使えます。チャットのすべてが入っているのは JSON だけで、ほかのファイルからは、そこに表示されている内容が戻ります。

---

← [権限と安全](permissions.md) · [すべてのページ](README.md) · [スラッシュコマンド](commands.md) →
