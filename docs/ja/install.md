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

Comedy Harness の起動方法（デスクトップアプリ、ブラウザー版、ターミナル）、自分でのビルド、インストーラーの使い方、チャットを別のデバイスに移す方法です。

**このページの内容：** [起動する](#start-it) · [セットアップとアンインストーラー](#the-setup-and-the-uninstaller) · [デスクトップアプリをビルドし直す](#rebuilding-the-desktop-app) · [インストーラーのビルドと使い方](#building-and-using-the-installers) · [別のデバイスへ移る](#moving-to-another-device) · [データの置き場所](#where-things-live)

<a id="start-it"></a>

## 起動する

**デスクトップアプリ（Windows）：** `dist/Comedy Harness-win32-x64/Comedy Harness.exe` を開きます。`Comedy Harness-win32-x64` フォルダー全体がポータブルです。どこにでも、USB メモリーにでもコピーでき、`.exe` をスタートやタスクバーにピン留めできます。Node.js は必要ありません。

**ひとつのランチャー：** **`Comedy Harness.cmd`** をダブルクリックします。デスクトップアプリがビルド済みならそれが開き、まだならブラウザー版が開きます（http://127.0.0.1:7777 で動く `node server.js`。必要なのは Node.js 20 以降だけです）。

**ターミナル CLI（組み込み）：** サイドバー下部の `>_` ボタンをクリックするか `/cli` と入力すると、専用のウィンドウで開き、アプリと同じチャットと設定で動きます。ターミナルからは、対話型チャットなら `"Comedy Harness.cmd" cli`、あるいは `"Comedy Harness.cmd" run "prompt"`、`projects`、`skills`、`fetch <url>`、`rea <file>`、`serve`、`--help` など任意の CLI コマンドを使えます。

**プロンプト内のリンク：** 質問と一緒にリンクを貼り付けると（`https://site.org What is this?`）、エージェントがまずそのページを開き、ページの内容をもとに答えます。どのモデルでも使えます。入力したリンクは、実在するサイトを指していると確認されると、回答内のリンクと同じように赤くなります。

**更新：** GitHub にお使いのコピーより新しいリリースがあり、そのチェックがすべて成功していると、集中モードの左に **更新** ボタンが表示されます（CLI のバナーには `Update Now (run 'comedy upgrade' to update version)` と表示されます）。まだリリースに入っていない `main` ブランチの変更では、何も表示されません。このボタンはソースフォルダーをそのリリースに合わせ、デスクトップアプリをビルドし直して、もう一度開きます。`update.bat` 単体では pull せずにパッケージの更新とビルドのやり直しだけを行い、`update.bat pull` は先に `main` の最新を取得します。

**更新のあと**、Comedy Harness は Windows、macOS、Linux で自動的にもう一度開きます。更新に失敗したときは、それまでのバージョンが開きます。インストール版は新しいリリースをダウンロードして確認し、置き換えてから開き直します。書き込めない場所にある場合（システムパッケージ、AppImage）や、フォルダーにほかのファイルも入っている場合は、ファイルの場所を知らせます。

**読み込み画面:** アプリを開くとき、設定、チャット、モデル、ツール、インターネット接続がそろって動いているかを確認します。**スキップ**（または Esc）ですぐに閉じます。**設定 → 一般** でオフにできます。

デスクトップアプリとブラウザー版はチャットのフォルダーが別々です（下記参照）。デスクトップアプリは起動時にブラウザー版の `data/` フォルダーからチャットを取り込む（新しいほうが優先されます）ので、どちらで作ったチャットもアプリに表示されます。チャットは返答のストリーミング中にも、ウィンドウを閉じるときにも保存されるので、クラッシュや突然の終了で失われるのはせいぜい数秒分です。返答の途中で閉じられたチャットは、もう一度開いたときにそのことを伝えます（「Comedy Harness が閉じたため、この返答は止まりました。「続けて」と送ると再開します。」）。

<a id="the-setup-and-the-uninstaller"></a>

## セットアップとアンインストーラー

Windows のセットアップ、ディスクイメージから開いた macOS アプリ、Linux のアーカイブにある **Comedy Harness Setup**（またはその `install.sh`）は、同じセットアップのウィンドウを開きます（`electron/setupmode.js`、`lib/setup/`）。言語とフォルダーを聞いたあと、チェックリストを表示します：**Ollama**、**Obsidian**、**Git**、**GitHub CLI**。どれも作者の公式リリースから取得し、実行前に GitHub が示す SHA-256 で確認します（Windows では発行元の署名も）。PC にすでにあるものはそう表示します。Comedy Harness 自身のツールも必ずデータフォルダーに入れるので、あとで足りなくなりません：十分新しい Node.js がない PC には Node.js、それに CodeGraph、RTK、言語サーバーとフォーマッター。REA は含まれません。アプリが初めて起動したときに自分でインストールします。

続いて、Ollama（起動、モデルのダウンロード、ターミナルでの会話）、Obsidian（保管庫、フォルダー、ノート、Markdown）、GitHub（アカウント、`gh auth login`、`gh auth setup-git`、名前とメール）のガイドがあり、Windows、macOS、Linux それぞれの手順を示します。**設定 → 一般 → セットアップガイド…** では、アプリの中で別のガイドが開きます。Comedy Harness で Ollama、Obsidian、GitHub を使う方法（どこを押すか、そのままメッセージ欄に入る試せる質問）と、まだ PC にないプログラム用の **インストール** ボタンがあります。セットアップを通さなかったコピー（ポータブルの zip、`.deb`）は、初回起動時にこのガイドを表示します。セットアップは `comedy` と `gh` のコマンドをターミナルに追加することもでき、インストールしたアプリはデータフォルダーにコードのコピーを持つので、ソースフォルダーがなくてもターミナルの CLI と IDE との接続が使えます。

**アンインストール**（「インストールされているアプリ」、または **設定 → 一般 → Comedy Harness をアンインストール…**）でアンインストーラーのウィンドウが開きます。Comedy Harness が PC に置いたものをすべて削除します：アプリのフォルダー、インストールに使ったセットアップファイル、ダウンロードしたプログラム、キャッシュ、ショートカットと「インストールされているアプリ」の項目、ログイン時の起動、`comedy://` リンク、IDE とブラウザーでの接続、`comedy` コマンド。削除すると取り戻せないものは、チェックを外さない限り残します：チャット、設定とキー、AI が作ったファイル、`~/.comedy` にある自分のスキルとルール、Git ワークツリーのコピーにある未完成の作業。セットアップがインストールしたプログラム（Ollama とそのモデル、Obsidian、Git）は、チェックしたときだけ削除します。Obsidian の保管庫とプロジェクトには決して触れません。アプリ自身のフォルダーはウィンドウを閉じた少しあとに消えます。ウィンドウなしのアンインストールは、元に戻せないものをすべて残します：`"<dir>\Comedy Harness.exe" --uninstall --silent`（以前のインストールには `"<dir>\uninstall.cmd" /S` もあります）。

<a id="rebuilding-the-desktop-app"></a>

## デスクトップアプリをビルドし直す

```bash
npm install
npm run icon
npm run package
```

`npm install` は Electron（約 110 MB）と Electron Packager をダウンロードします。ブラウザー版にはどちらも必要ありません。パッケージ化せずにソースからデスクトップアプリを起動するには `npm run app` を実行します。

`npm run package` はアプリの Electron fuses も設定します（`scripts/fuses.mjs`：素の Node としての実行不可、`NODE_OPTIONS` やインスペクターのフラグ不可、Cookie の暗号化、アプリは自身の `app.asar` からのみ）。`npm run package:linux` はどの PC でも Linux 版アプリをビルドできます。`npm run package:mac` には Mac、または開発者モードか管理者権限のある Windows が必要です（macOS 版アプリにはシンボリックリンクが含まれ、Windows ではそれらの条件でしか作れないためです）。

<a id="building-and-using-the-installers"></a>

## インストーラーのビルドと使い方

各 OS には `scripts/installer/` の下に任意で使える単体のインストーラースクリプトがあり、OS に最初から入っているツールだけを使います（NSIS、WiX、Inno Setup、`appimagetool` のダウンロードは不要）。スクリプトはパッケージ化済みのアプリフォルダーを受け取り（`--app <dir>`、`--out <dir>`）、自分で `electron-packager` を実行することはありません。

- **Windows：** `npm run installer` は `dist/Comedy Harness Setup <version>.exe` をビルドします。アプリのアイコンとバージョンを持つ小さなセットアップ プログラムで、Windows に付属する C# コンパイラー（.NET Framework 4）でコンパイルされ、そのうしろにパッケージ済みのアプリが 1 つの zip として続きます。開くと、アプリのアイコンが付いた小さなウィンドウの裏でアプリを一時フォルダーに展開し、そこからセットアップのウィンドウを開きます。セットアップのウィンドウはアプリを自分で `%LOCALAPPDATA%\Programs\Comedy Harness` に置き（`lib/setup/place.js`、スクリプトなし、管理者の確認なし）、スタートメニューのショートカット（デスクトップのショートカットは任意）と **インストールされているアプリ** の項目を作ります。新しいセットアップを既存のインストールの上で実行するとその場で更新され、アプリは起動するたびに「インストールされているアプリ」のバージョンを最新に保ちます（**今すぐ更新** のあとも）。ウィンドウなしやスクリプトでの実行：`"Comedy Harness Setup <version>.exe" /S`（以前インストールした場所、なければ既定のフォルダー）に `/D=<dir>` と `/DESKTOP` または `/NODESKTOP` を付けられます。`/Q` も使えます。ウィンドウなしのアンインストールは `"<dir>\Comedy Harness.exe" --uninstall --silent` です。
- **macOS：** `npm run installer:mac`（macOS 上で実行）は `hdiutil` で `dist/Comedy Harness-<version>-x64.dmg` と `dist/Comedy Harness-<version>-arm64.dmg` をビルドします。中身は `Comedy Harness.app` と `/Applications` へのリンクです。`.dmg` を開き、アプリをアプリケーションフォルダーにドラッグしてください。アプリとディスクイメージにはアプリのアイコンが付きます（`build/icon.icns`、`npm run icon` で作成）。以前の Mac アプリは Electron のアイコンでした。
- **Linux：** `npm run installer:linux`（Linux 上で実行）は、Debian/Ubuntu 用の `.deb`（`dpkg-deb`：`/opt/comedy-harness/` へのインストール、`ulimit` でコアダンプを無効にした `/usr/bin/comedy-harness` ランチャー、`.desktop` 項目、hicolor アイコン、`chrome-sandbox` を `root:4755` に設定する `postinst` スクリプト）と、`install.sh` / `uninstall.sh` 付きのユーザー単位の `.tar.gz`（`~/.local/opt/comedy-harness`、`~/.local/bin`、`~/.local/share/applications`、アイコン — root 不要。Ubuntu 24.04 以降では `install.sh` が表示する `chrome-sandbox` の注意を参照）をビルドします。`.tar.gz` では **Comedy Harness Setup** をダブルクリックするとセットアップのウィンドウが開きます（ターミナル不要）。`.deb` には AppStream のデータ（`/usr/share/metainfo`）が入っているので、開いたソフトウェアのインストーラーにアプリの名前とアイコンが表示されます。AppImage は `appimagetool` のダウンロードが必要なためビルドしません。
- **更新：** GitHub のリリースでは、ポータブル版の `.zip` アーカイブ（組み込みの自動アップデーターはこちらを優先します）と上記のインストーラーの両方を、`SHA256SUMS` と一緒に公開しています。

<a id="moving-to-another-device"></a>

## 別のデバイスへ移る

1. **⇅ インポート / エクスポート → エクスポート → すべてのチャット** で `comedy-harness-export-YYYY-MM-DD.json` が保存されます。
2. そのファイルを別のデバイスにコピーします（USB、メール、クラウドドライブなど）。
3. 別のデバイスで **⇅ インポート / エクスポート → インポート** を開き、ファイルをドロップします。

インポートで何かが削除されることはありません。同じチャットが両方のデバイスにある場合は、新しいほうが優先されます。チャットの作業フォルダーが新しいデバイスにない場合はフォルダーチップが黄色になります。クリックして別のフォルダーを選んでください。

<a id="where-things-live"></a>

## データの置き場所

- **デスクトップアプリ：** `%APPDATA%\Comedy Harness\data\`
- **ブラウザー版：** `server.js` の隣の `data/`

それぞれのデータフォルダーには次のものがあります：

- `sessions/*.json`：チャットごとに 1 ファイル（アプリのものもターミナル CLI のものも）
- `checkpoints/<chat>/`：AI が変更する前のファイルのコピー（「元に戻す」と `/rewind` で使います）
- `settings.json`：API キーを含む設定（キーはこのコンピューターから出ず、Windows アカウントで暗号化されます）。以前の単一の DeepSeek キーは自動的に新しいキーの一覧に移されます

デスクトップアプリのウィンドウは、7778 番ポートが使用中なら別のポートで動き続けます。開発者ツールは F12 で開き、Ctrl+R で再読み込みします。

データを別の場所に置くには `COMEDY_DATA` を、ポートを変えるには `COMEDY_PORT` を設定します。

---

[すべてのページ](README.md) · [機能](features.md) →
