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

[← Comedy Harness](../../README.ja.md) · [すべてのページ](README.md)

# インストールと起動

Comedy Harness のインストールと起動方法（デスクトップアプリ、ブラウザー版、ターミナル）、セットアップとアンインストーラーがすること、チャットを別のデバイスに移す方法です。

**目次：** [インストールする](#install-it) · [起動する](#start-it) · [セットアップとアンインストーラー](#the-setup-and-the-uninstaller) · [インストーラーのビルドと使い方](#building-and-using-the-installers) · [Android アプリ Comedy Chat](#comedy-chat-the-android-app) · [別のデバイスへ移る](#moving-to-another-device) · [データの置き場所](#where-things-live)

<a id="install-it"></a>

## インストールする

**Windows**（PowerShell）：

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** と **Linux**（ターミナル）：

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

最新リリースのセットアップをダウンロードし、SHA-256 で確認してから開きます。最新版が欲しいときは、いつでももう一度実行してください。チャットと設定はそのまま残ります。ポータブル版も含め、各リリースのファイルはこちらにもあります： [Releases](https://github.com/1-7x2/comedy-harness/releases/latest)

<a id="start-it"></a>

## 起動する

**デスクトップアプリ：** スタートメニューかデスクトップ（Windows）、「アプリケーション」（macOS）、アプリの一覧（Linux）から **Comedy Harness** を開きます。ポータブル版の zip にセットアップは不要です。好きな場所や USB メモリーに展開し、その中の `Comedy Harness.exe` を開きます。

**ブラウザー版：** ターミナルで `comedy serve` と入力し、http://127.0.0.1:7777 を開きます。アプリと同じチャットと設定で動きます。Windows がこのポートを押さえているときは、空いているポートを使い、アドレスをターミナルに表示します。

**ターミナル CLI（組み込み）：** サイドバー下部の `>_` ボタンをクリックするか `/cli` と入力すると、専用のウィンドウで開き、アプリと同じチャットと設定で動きます。ターミナルからは、対話型チャットなら `comedy`、あるいは `comedy run "prompt"`、`projects`、`skills`、`fetch <url>`、`rea <file>`、`serve`、`--help` など任意の CLI コマンドを使えます。

**プロンプト内のリンク：** 質問と一緒にリンクを貼り付けると（`https://site.org What is this?`）、エージェントがまずそのページを開き、ページの内容をもとに答えます。どのモデルでも使えます。入力したリンクは、実在するサイトを指していると確認されると、回答内のリンクと同じように赤くなります。

**更新：** GitHub にお使いのコピーより新しいリリースがあり、そのチェックがすべて成功していると、集中モードの左に **更新** ボタンが表示されます（CLI のバナーには `Update Now (run 'comedy upgrade' to update version)` と表示されます）。まだリリースに入っていない `main` ブランチの変更では、何も表示されません。

**更新のあと**、Comedy Harness は Windows、macOS、Linux で自動的にもう一度開きます。アプリがもう一度開くまで、小さなウィンドウが進み具合を知らせます。更新に失敗したときは、それまでのバージョンが開きます。インストール版は新しいリリースをダウンロードして確認し、置き換えてから開き直します。書き込めない場所にある場合（システムパッケージ、AppImage）や、フォルダーにほかのファイルも入っている場合は、ファイルの場所を知らせます。

**ソースフォルダーから：** Windows では、`update.bat` が Comedy Harness を閉じ、フォルダーのコードからアプリをビルドします。先に `git pull` を実行するか、`update.bat pull` で両方を行ってください。お使いの PC に Comedy Harness がインストールされている場合は、インストール版も新しいビルドに置き換わるので、スタートメニューからも同じバージョンが開きます。インストール版のほうが新しいとき、開いているとき、フォルダーが `main` 以外のブランチにあるときは、インストール版はそのまま残ります。macOS と Linux では、`npm run package:mac` または `npm run package:linux` でアプリをビルドし、続けて `node scripts/installer/installed.mjs` を実行するとインストール版が更新されます。

**読み込み画面:** アプリを開くとき、設定、チャット、モデル、ツール、インターネット接続がそろって動いているかを確認します。**スキップ**（または Esc）ですぐに閉じます。**設定 → 一般** でオフにできます。

アプリ、ターミナル、ブラウザー版は、チャットと設定のフォルダーをひとつ共有します（下記参照）。そのため、どれかで作ったチャットはほかでも表示されます。チャットは返答のストリーミング中にも、ウィンドウを閉じるときにも保存されるので、クラッシュや突然の終了で失われるのはせいぜい数秒分です。返答の途中で閉じられたチャットは、もう一度開いたときにそのことを伝えます（「Comedy Harness が閉じたため、この返答は止まりました。「続けて」と送ると再開します。」）。

<a id="the-setup-and-the-uninstaller"></a>

## セットアップとアンインストーラー

Windows のセットアップ、ディスクイメージから開いた macOS アプリ、Linux のアーカイブにある **Comedy Harness Setup**（またはその `install.sh`）は、同じセットアップのウィンドウを開きます（`electron/setupmode.js`、`lib/setup/`）。言語とフォルダーを聞いたあと、チェックリストを表示します：**Ollama**、**Obsidian**、**Git**、**GitHub CLI**。どれも作者の公式リリースから取得し、実行前に GitHub が示す SHA-256 で確認します（Windows では発行元の署名も）。PC にすでにあるものはそう表示します。Comedy Harness 自身のツールも必ずデータフォルダーに入れるので、あとで足りなくなりません：十分新しい Node.js がない PC には Node.js、それに CodeGraph、RTK、言語サーバーとフォーマッター。REA は含まれません。アプリが初めて起動したときに自分でインストールします。

続いて、Ollama（起動、モデルのダウンロード、ターミナルでの会話）、Obsidian（保管庫、フォルダー、ノート、Markdown）、GitHub（アカウント、`gh auth login`、`gh auth setup-git`、名前とメール）のガイドがあり、Windows、macOS、Linux それぞれの手順を示します。**設定 → 一般 → セットアップガイド…** では、アプリの中で別のガイドが開きます。Comedy Harness で Ollama、Obsidian、GitHub を使う方法（どこを押すか、そのままメッセージ欄に入る試せる質問）と、まだ PC にないプログラム用の **インストール** ボタンがあります。セットアップを通さなかったコピー（ポータブルの zip、`.deb`）は、初回起動時にこのガイドを表示します。セットアップは `comedy` と `gh` のコマンドをターミナルに追加することもでき、インストールしたアプリはデータフォルダーにコードのコピーを持つので、ソースフォルダーがなくてもターミナルの CLI と IDE との接続が使えます。

**アンインストール**（「インストールされているアプリ」、または **設定 → 一般 → Comedy Harness をアンインストール…**）でアンインストーラーのウィンドウが開きます。Comedy Harness が PC に置いたものをすべて削除します：アプリのフォルダー、インストールに使ったセットアップファイル、ダウンロードしたプログラム、キャッシュ、ショートカットと「インストールされているアプリ」の項目、ログイン時の起動、`comedy://` リンク、IDE とブラウザーでの接続、`comedy` コマンド。削除すると取り戻せないものは、チェックを外さない限り残します：チャット、設定とキー、AI が作ったファイル、`~/.comedy` にある自分のスキルとルール、Git ワークツリーのコピーにある未完成の作業。セットアップがインストールしたプログラム（Ollama とそのモデル、Obsidian、Git）は、チェックしたときだけ削除します。Obsidian の保管庫とプロジェクトには決して触れません。アプリ自身のフォルダーはウィンドウを閉じた少しあとに消えます。ウィンドウなしのアンインストールは、元に戻せないものをすべて残します：`"<dir>\Comedy Harness.exe" --uninstall --silent`（以前のインストールには `"<dir>\uninstall.cmd" /S` もあります）。

<a id="building-and-using-the-installers"></a>

## インストーラーのビルドと使い方

各 OS には `scripts/installer/` の下に任意で使える単体のインストーラースクリプトがあり、OS に最初から入っているツールだけを使います（NSIS、WiX、Inno Setup、`appimagetool` のダウンロードは不要）。スクリプトはパッケージ化済みのアプリフォルダーを受け取り（`--app <dir>`、`--out <dir>`）、自分で `electron-packager` を実行することはありません。

- **Windows：** `npm run installer` は `dist/comedy-harness-<version>-windows-x64.exe` をビルドします。アプリのアイコンとバージョンを持つ小さなセットアップ プログラムで、Windows に付属する C# コンパイラー（.NET Framework 4）でコンパイルされ、そのうしろにパッケージ済みのアプリが 1 つの zip として続きます。開くと、アプリのアイコンが付いた小さなウィンドウの裏でアプリを一時フォルダーに展開し、そこからセットアップのウィンドウを開きます。セットアップのウィンドウはアプリを自分で `%LOCALAPPDATA%\Programs\Comedy Harness` に置き（`lib/setup/place.js`、スクリプトなし、管理者の確認なし）、スタートメニューのショートカット（デスクトップのショートカットは任意）と **インストールされているアプリ** の項目を作ります。新しいセットアップを既存のインストールの上で実行するとその場で更新され、アプリは起動するたびに「インストールされているアプリ」のバージョンを最新に保ちます（**今すぐ更新** のあとも）。ウィンドウなしやスクリプトでの実行：`"comedy-harness-<version>-windows-x64.exe" /S`（以前インストールした場所、なければ既定のフォルダー）に `/D=<dir>` と `/DESKTOP` または `/NODESKTOP` を付けられます。`/Q` も使えます。ウィンドウなしのアンインストールは `"<dir>\Comedy Harness.exe" --uninstall --silent` です。
- **macOS：** `npm run installer:mac`（macOS 上で実行）は `hdiutil` で `dist/comedy-harness-<version>-macos-x64.dmg` と `dist/comedy-harness-<version>-macos-arm64.dmg` をビルドします。中身は `Comedy Harness.app` と `/Applications` へのリンクです。`.dmg` を開き、アプリをアプリケーションフォルダーにドラッグしてください。アプリとディスクイメージにはアプリのアイコンが付きます（`build/icon.icns`、`npm run icon` で作成）。以前の Mac アプリは Electron のアイコンでした。
- **Linux：** `npm run installer:linux`（Linux 上で実行）は、Debian/Ubuntu 用の `.deb`（`dpkg-deb`：`/opt/comedy-harness/` へのインストール、`ulimit` でコアダンプを無効にした `/usr/bin/comedy-harness` ランチャー、`.desktop` 項目、hicolor アイコン、`chrome-sandbox` を `root:4755` に設定する `postinst` スクリプト）と、`install.sh` / `uninstall.sh` 付きのユーザー単位の `.tar.gz`（`~/.local/opt/comedy-harness`、`~/.local/bin`、`~/.local/share/applications`、アイコン、root 不要。Ubuntu 24.04 以降では `install.sh` が表示する `chrome-sandbox` の注意を参照）をビルドします。`.tar.gz` では **Comedy Harness Setup** をダブルクリックするとセットアップのウィンドウが開きます（ターミナル不要）。`.deb` には AppStream のデータ（`/usr/share/metainfo`）が入っているので、開いたソフトウェアのインストーラーにアプリの名前とアイコンが表示されます。AppImage は `appimagetool` のダウンロードが必要なためビルドしません。
- **更新：** GitHub のリリースでは、ポータブル版の `.zip` アーカイブ（組み込みの自動アップデーターはこちらを優先します）と上記のインストーラーの両方を、`SHA256SUMS` と一緒に公開しています。

<a id="comedy-chat-the-android-app"></a>

## Android アプリ Comedy Chat

Comedy Chat は、チャット専用のスマートフォン版 Comedy Harness です（`android/`）。ビルドの方法としくみは `android/README.md` にあります。

- **入手方法：** スマートフォンで [Releases](https://github.com/1-7x2/comedy-harness/releases/latest) を開き、`comedy-chat-<version>-android.apk` をダウンロードして、そのファイルを開きます。Play ストアのアプリではないため、ブラウザーにアプリのインストールを許可するかどうかを Android が一度だけ尋ねます。Android 8 以降が必要です。新しい版が出ると、アプリの上に **更新** が表示されます（`lib/phoneupdate.js`）。押すとアプリがダウンロードして確認し、Android が確認したあと、古い版に上書きされます。初回は、Comedy Chat にアプリのインストールを許可するかどうかも Android が尋ねます。チャットは残ります。
- **できること：** スマートフォン自体で動くウェブ検索、ウェブの画像、添付した写真・動画（コマごと）・ファイル、AI が作る Word・Excel・PowerPoint のファイルや画像や音、パーソナライズ、メモリー、チェス、そのほかのチャット用コマンドが使えるチャットモード。言語は同じ 10 言語です。PC が必要なもの（フォルダー、コマンド、コンピューター操作、ブラウザー、ほかのモード、動画と 3D の作成）はありません。
- **モデル：** クラウドのモデルは API キーで使えます。キーは Android がスマートフォン内でロックし、そのプロバイダーにだけ送られます。PC のモデルは、同じ Wi-Fi ならキーなしで使えます。
- **PC を接続する：** PC で 設定 → 権限 → **スマートフォンの Comedy Chat** をオンにします（既定ではオフ、`lib/phonemodels.js`）。スマートフォンで 設定 → **あなたの PC** を開き、**PC を探す** をタップして 6 桁のコードを入力するか、カメラで QR コードを読み取ります。これでスマートフォンは PC のモデルだけを使えます。ファイル、チャット、コマンドは使えず、モデルのダウンロードや削除もできません。
- **スマートフォンで使いやすく**（`public/phoneways.js`）：チャットの名前をタップすると、**このチャット内を検索** や **共有…** のあるメニューが開きます。サイドバーのチャットの横にある **⋮** も同じです。スワイプでサイドバーが開き、閉じます。カメラは **+** の横にあり、ほかのアプリの「共有」から、テキスト、リンク、画像、ファイルをメッセージ欄に入れられます。AI が作ったもののカードには **開く**、**形式を選んで保存…**、**共有…** があります。
- **使っている間：** PC の電源が入っていて、Comedy Harness が開いている必要があります。接続は暗号化されない HTTP なので、公共の Wi-Fi ではなく自宅で使ってください。ほかのアプリを使っている間も回答は続き、終わると通知が届きます。
- **データは別々：** チャット、メモリー、設定はスマートフォンだけにあり、アプリを削除すると消えます。先に **すべてエクスポート** で 1 つのファイルに保存できます。**すべてインポート** で、そのファイルを別のスマートフォンや PC の Comedy Harness で開けます。PC のファイルをスマートフォンで開くこともできます。チャットに表示されるファイルは、どちらの向きでも一緒に移ります。

<a id="moving-to-another-device"></a>

## 別のデバイスへ移る

**すべてをまとめて：** 上のバーの **すべてエクスポート** で、1 つのファイル `comedy-harness-everything-YYYY-MM-DD.zip` が保存されます。設定とパーソナライズ、メモリー、チャットとその画像、`Documents\Comedy Harness`、プラグイン、自分で作ったエージェントとフックが入ります。必要なら、Obsidian の保管庫のノート（どれを入れるかは選べます）と、パスワードでロックした API キーも入れられます。別のデバイスでは、どのシステムでも **すべてインポート** でそのファイルを開きます。

そこにあるものは置き換えられません。同じ名前のファイルは「名前 (imported)」として横に置かれます。設定だけはファイルの値になり、前の設定のコピーが `settings-before-import.json` としてデータフォルダーに残ります。ダウンロードしたツールやモデル、ログ、元に戻すためのコピー、信頼したフォルダー、ペアリングしたスマートフォンはファイルに入りません。プログラムを実行するもの（フック、オートメーション、MCP サーバー）が含まれることがあるので、自分で作ったファイルだけをインポートしてください。

**チャットだけ：**

1. **⇅ インポート / エクスポート → エクスポート → すべてのチャット** で `comedy-harness-export-YYYY-MM-DD.json` が保存されます。
2. そのファイルを別のデバイスにコピーします（USB、メール、クラウドドライブなど）。
3. 別のデバイスで **⇅ インポート / エクスポート → インポート** を開き、ファイルをドロップします。

インポートで何かが削除されることはありません。同じチャットが両方のデバイスにある場合は、新しいほうが優先されます。チャットの作業フォルダーが新しいデバイスにない場合はフォルダーチップが黄色になります。クリックして別のフォルダーを選んでください。HTML や Markdown で保存したチャットも、同じようにインポートできます。

<a id="where-things-live"></a>

## データの置き場所

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

それぞれのデータフォルダーには次のものがあります：

- `sessions/*.json`：チャットごとに 1 ファイル（アプリのものもターミナル CLI のものも）
- `checkpoints/<chat>/`：AI が変更する前のファイルのコピー（「元に戻す」と `/rewind` で使います）
- `settings.json`：API キーを含む設定（キーはローカルに保存され、Windows アカウントで暗号化されます）。以前の単一の DeepSeek キーは自動的に新しいキーの一覧に移されます
- `logs/crash.log`：アプリ、ターミナル、ブラウザー版がクラッシュした原因（時刻、バージョン、システム、コードの場所つき）。最初のクラッシュのときに作られます。キーは取り除かれ、何も送信されません。**設定 → 一般 → クラッシュログを表示**でそのフォルダーが開きます。Comedy Agent のログは `~/.comedy-agent/logs/` にあります

デスクトップアプリのウィンドウは、7778 番ポートが使用中なら別のポートで動き続けます。開発者ツールは F12 で開き、Ctrl+R で再読み込みします。

データを別の場所に置くには `COMEDY_DATA` を、ポートを変えるには `COMEDY_PORT` を設定します。

---

[すべてのページ](README.md) · [機能](features.md) →
