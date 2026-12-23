<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.ja.md) · [すべてのページ](README.md)

# フック、拡張機能、ストレージ

Comedy Harness を拡張する方法（フック、拡張機能、サイドカー、Webhook、チャンネル）と、ストレージ、タイミングのトレース、メモリーを整理しておく仕組みです。

**このページの内容：** [フック](#hooks) · [拡張機能、サイドカー、Webhook、チャンネル](#extensions-sidecars-webhooks-and-channels) · [ストレージ、トレース、メモリーの整理](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## フック

AI の作業の各時点で実行される、あなた自身のコマンド（またはウェブアドレス）です。アプリと CLI のすべての AI が対象です（`lib/hooks.js`）。`~/.comedy/hooks.json` はあなたのものです。プロジェクトの `.comedy/hooks.json` は、カスタマイズ → ルールで許可した後にだけ実行され、ファイルが変わると再び確認します。

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

フックは、イベントを標準入力の JSON（または POST の本文）として受け取ります：`event`、`session_id`、`workspace`、そして該当する場合は `tool_name`、`tool_input`、`tool_output`、`prompt` です（`COMEDY_EVENT`、`COMEDY_TOOL`、`COMEDY_FILE` も設定されます）。**終了コード 2** は、ツール呼び出しまたはメッセージ（入力欄に残ります）を止め、標準エラー出力に書かれた内容が理由になります。標準出力の JSON では `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}` と指定できます。プレーンテキストは AI へのメモになります。`matcher` は、ツール名に対する正規表現です。コマンドは `run_command`（PowerShell）と同じように実行されます。失敗したりタイムアウトしたりしたフックが、何かを止めることはありません。

**イベント**（`lib/hooks.js` の `HOOK_EVENTS`）：`SessionStart`、`SessionEnd`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`PostToolUseFailure`、`PostToolBatch`、`PermissionRequest`、`PermissionDenied`、`Notification`、`Stop`、`StopFailure`、`SubagentStart`、`SubagentStop`、`PreCompact`、`PostCompact`、`WorktreeCreate`、`WorktreeRemove`、`FileChanged`、`CwdChanged`、`TaskCreated`、`TaskCompleted`、`Elicitation`、`ElicitationResult`。ターミナル CLI は、アプリと同じイベントを同じフィールドで発生させるようになりました（`WorktreeCreate`、`WorktreeRemove`、`FileChanged` を除くすべて。これらは、アプリのワークツリーと監視対象のファイルについて、サーバーが発生させます）。`comedy run --output-format stream-json --include-hook-events` は、実行された各フックをイベントとして出力します。

<a id="extensions-sidecars-webhooks-and-channels"></a>

## 拡張機能、サイドカー、Webhook、チャンネル

自分のコードで Comedy Harness に機能を追加する 4 つの方法です。どれもこの PC でコードを実行するので、あなたが承認するまで何も始まらず、承認はそのファイルそのものに対するものです：ファイルを変更すると、再び確認します。ブラウザー版とデスクトップアプリで動作します（ルートは `lib/extroutes.js` にあります）。アプリでは、カスタマイズ → **拡張機能とサイドカー**に、拡張機能（オン / オフ、プロジェクト自身のものの**信頼する**、そのパネル）、サイドカー（**承認**、**開始**、**停止**、**再起動**、**ログ**）、あなたを待っているチャンネルからの質問、そしてフォルダーの Git フォージが、**拡張機能を再読み込み**とともに一覧されます。設定 → 一般 → **Webhook…** では、リスナーとそのルールを編集し、最近の配信を確認できます。

- **拡張機能**（`lib/extensions.js`）：`~/.comedy/extensions/`（`*.mjs` または `<name>/index.mjs`）、プロジェクトの `.comedy/extensions/`（あなたの OK と信頼済みフォルダーが必要）、または有効なプラグインの `extensions/` フォルダーにある ESM ファイルです。拡張機能は、`tools`、`commands`、`hooks`、`providers`、`virtualModels`、`panels`、`compaction`（または `defineMod({…})`）をエクスポートします。ターミナルチャットの `/reload`、または `POST /api/reload` で、再起動せずに再読み込みされます。`GET /api/extensions?workspace=…` は一覧を返し、`POST /api/extensions/trust`（`workspace`、`key`、`trust`）はひとつを承認し、`POST /api/extensions/toggle` はひとつをオンまたはオフにします。
- **サイドカー**（`lib/sidecars.js`）：アプリの隣で動かし続けるプログラムです。`~/.comedy/sidecars/<name>/` か有効なプラグインにある `sidecar.json` には、`command`、`args`、`cwd`、`env`、`autoStart`、`restart`（クラッシュしたサイドカーは 1 秒後に再起動し、最大 60 秒まで倍々に待ち、既定では最大 10 回）があります。`GET /api/sidecars` は状態付きで一覧を返し、`POST /api/sidecars/approve`、`start`、`stop`、`restart` がそれらを動かし、`GET /api/sidecars/logs?name=…` は出力の最後の 500 行を表示します。
- **受信 Webhook**（`lib/webhooks.js`）：独立したリスナーで、既定ではオフです。`settings.json` に `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}` と書きます。`host` を変えない限り、この PC の中にとどまります。ルールには、`path`、受け付ける `events`（すべてなら `*`）、`secret`、そして `action` があります：`notify`（メモ）、`automation`（あなたのオートメーションをひとつ実行します。`automationId`）、`cli`（あなたの `prompt`、その `permission` と `model` によるヘッドレス実行）。リクエストには、ルールが `allowUnsigned` と言っていない限り、有効な HMAC-SHA256 署名（GitHub の `X-Hub-Signature-256` 方式）が必要です。`GET /api/webhooks/deliveries` は、直近 100 件の配信を表示します。
- **チャンネル**（`lib/channels.js`）：プラグイン、拡張機能、サイドカーが登録するチャットアダプター（たとえばメッセージングアプリ）は、メッセージを受信し、返信し、メッセージでツール呼び出しの承認を求めることができます。`GET /api/channels` は、それらと回答待ちのものを一覧し、`POST /api/channels/<id>/approval`（`id`、`decision`）が答えます。
- **ほかの Git ホスト。** GitHub ツールのほかに、AI には `forge_prs`、`forge_issues`、`forge_checks`、`forge_repos` があり、**GitLab**（インストールされていれば `glab`、なければ設定のトークンか `GITLAB_TOKEN`）と **Gitea / Forgejo**（設定のトークンか `GITEA_TOKEN` / `FORGEJO_TOKEN`）でも動作します。どれを使うかは、フォルダーの `git remote` から選ばれ、セルフホストのホストは `forges` 設定に入れます（`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`）。`GET /api/forge/status?workspace=…` は、フォルダーがどのホストにあり、サインインしているかを返します（`lib/forge.js`）。`comedy ci-init` は `.github/workflows/comedy.yml` を書き出します。これは、イシューやプルリクエストで誰かが `/comedy` と書いたときに、Comedy Harness のターミナルエージェントを実行するワークフローです（`--dry-run` は出力のみ、`--force` は上書き、`--out`、`--trigger`、`--model`、`--perm`、`--max-turns` で変更できます）。リポジトリのシークレットに、AI プロバイダーのキーを追加してください。

<a id="storage-traces-and-memory-upkeep"></a>

## ストレージ、トレース、メモリーの整理

- **ストレージと整理**（`lib/retention.js`）。`GET /api/storage` は、Comedy Harness が保持していて整理できるものを表示し、`POST /api/storage/clean`（`dryRun`、`categories`、`retentionDays`）はそれを削除します。`retentionDays`（`settings.json` で既定は 30。`0` は「しない」で、期間による削除はなし）より古いファイルだけが対象です：`.comedy/outputs/` の大きすぎるツール出力、孤立したチェックポイントのコピー、古いスナップショットのデータ、古い AI のスクリーンショット、古いコマンドの出力。チャットと設定には、決して触れません。サーバーが動いている間は、整理も時々自動で実行されます。アプリでは：設定 → 一般 → **ストレージとトレース…**（何が保持されているか、保持期間：7 日から 1 年、または「しない」、そして**今すぐ整理**。削除できるほど古いものがないときは、その理由が表示されます）。
- **タイミングのトレース**（`lib/telemetry.js`）。各ターンのステップ（モデルの読み込み、最初のトークン、生成、ツール、フック、圧縮）は、キーとトークンを取り除いたスパンとして、データフォルダーの `telemetry/<chat>.json` に保存されます。`GET /api/telemetry?sessionId=…` で読めます。`otlpEndpoint`（OTLP/HTTP の JSON コレクターのアドレス）を設定しない限り、何もこの PC から出ていきません。既定では空です。ターミナルチャットも同じスパンを記録し、アプリの `/insights` は、チャットの直近のターンのタイミングのウォーターフォールで終わります。エンドポイントは、設定 → 一般 → **ストレージとトレース…**にあります。
- **メモリーの整理（Auto-Dream）**（`lib/memorystore.js`）。`POST /api/memories/consolidate`（`dryRun`、`apply`、`useModel`、`staleDays`）は、重複したメモリーを統合し、2 つが食い違うときは新しい記述を優先し、古いものを削除します。`dryRun` では、報告するだけです。`settings.json` の `"memoryConsolidation"` は、アプリがアイドル状態のときにこれを自動で実行します（既定でオン）。アプリのメモリーのウィンドウには：**アイドル中に統合（Auto-Dream）** と、実行前に何が変わるかを表示する**今すぐ整理**があります。対象はチャットからだけで、[保存した情報とプロジェクトメモリー](features.md#memory)が書き換えられることはありません。
- **ターミナル。** AI の `read_terminal` ツールは、ターミナルペインで開いているターミナルの末尾を読みます（読み取り専用、最大 500 行。`GET /api/terms/recent?id=…&lines=…`）。`"persistentTerminals": true` にすると、シェルとそのスクロールバックがバックグラウンドのホストで動き、サーバーを再起動しても残ります（設定 → 一般 → **アプリの再読み込み後もターミナルを動かし続ける**）。メッセージ欄の `@terminal` は、ターミナルの最近の出力を添付します。
- **Auto Router のラベル。** `router:auto` では、ターミナルチャットがターンのために選んだモデルとその理由（`auto → <model>`）を出力し、そのラベルをステータス行に保ちます。アプリでは、モデルボタンに表示されます。
- **Git なしの更新。** ソースフォルダーのないインストールでは、`GET /api/self-update/plan` が、代わりに GitHub のリリースを提案できます：ファイル名とサイズが示され、`POST /api/self-update/confirm`（`confirm: true`、`tag`）までは何もダウンロードされず、ダウンロードは、インストールの前にリリースの `SHA256SUMS` と照合されます。一致しなければ削除されます。アプリでは、更新ボタンが先に、ファイル名とサイズを示して確認します。
- **サンドボックスの整理。** `POST /api/sandbox/cleanup`（`all: true`）は、Windows のサンドボックスユーザーにプロジェクト用として与えられたフォルダー権限を取り戻します（上記の OS サンドボックスを参照）：設定 → 権限 → **サンドボックスのフォルダー権限を整理**。

---

← [スラッシュコマンド](commands.md) · [すべてのページ](README.md) · [新機能と開発の歴史](changelog.md) →
