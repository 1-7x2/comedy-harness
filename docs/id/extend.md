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

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Hook, ekstensi, dan penyimpanan

Cara memperluas Comedy Harness (hook, ekstensi, sidecar, webhook, dan saluran) dan cara ia menjaga penyimpanan, jejak waktu, dan memori tetap rapi.

**Di halaman ini:** [Hook](#hooks) · [Ekstensi, sidecar, webhook, dan saluran](#extensions-sidecars-webhooks-and-channels) · [Penyimpanan, jejak, dan perawatan memori](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hook

Perintah milikmu sendiri (atau alamat web) yang berjalan pada titik-titik kerja AI, untuk setiap AI di aplikasi dan CLI (`lib/hooks.js`). `~/.comedy/hooks.json` adalah milikmu; `.comedy/hooks.json` milik sebuah proyek hanya berjalan setelah kamu mengizinkannya di Kustomisasi → Aturan, dan bertanya lagi saat file itu berubah.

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

Sebuah hook menerima peristiwanya sebagai JSON di standard input-nya (atau sebagai isi POST): `event`, `session_id`, `workspace`, dan `tool_name`, `tool_input`, `tool_output` atau `prompt` jika berlaku (`COMEDY_EVENT`, `COMEDY_TOOL`, dan `COMEDY_FILE` juga diatur). **Kode keluar 2** menghentikannya (panggilan alat, atau pesan, yang tetap berada di kotak), dengan apa yang dicetaknya di stderr sebagai alasannya. JSON di stdout bisa berisi `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`; teks biasa menjadi catatan untuk AI. `matcher` adalah ekspresi reguler untuk nama alat. Perintah berjalan seperti `run_command` (PowerShell). Hook yang gagal atau kehabisan waktu tidak menghentikan apa pun.

**Peristiwanya** (`HOOK_EVENTS` di `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` dan `ElicitationResult`. CLI terminal kini memicu peristiwa yang sama dengan aplikasi, dengan field yang sama (semuanya kecuali `WorktreeCreate`, `WorktreeRemove`, dan `FileChanged`, yang dipicu server untuk worktree dan file yang dipantau milik aplikasi). `comedy run --output-format stream-json --include-hook-events` mencetak setiap hook yang berjalan sebagai peristiwa.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Ekstensi, sidecar, webhook, dan saluran

Empat cara menambahkan sesuatu ke Comedy Harness dengan kodemu sendiri. Masing-masing menjalankan kode di PC ini, jadi tidak ada yang mulai sampai kamu menyetujuinya, dan persetujuan berlaku untuk file persis itu: ubah filenya dan ia bertanya lagi. Semuanya berfungsi di versi browser dan aplikasi desktop (route-nya ada di `lib/extroutes.js`). Di aplikasi, Kustomisasi → **Ekstensi & Sidecar** mendaftar ekstensi (nyala atau mati, **Percayai** untuk milik proyek sendiri, panelnya), sidecar (**Setujui**, **Mulai**, **Hentikan**, **Mulai Ulang**, **Log**), pertanyaan saluran yang menunggumu, dan forge Git folder itu, dengan **Muat Ulang Ekstensi**; Pengaturan → Umum → **Webhook…** mengedit listener beserta aturannya dan menampilkan pengiriman terbaru.

- **Ekstensi** (`lib/extensions.js`): file ESM di `~/.comedy/extensions/` (`*.mjs` atau `<name>/index.mjs`), `.comedy/extensions/` milik sebuah proyek (butuh persetujuanmu dan folder tepercaya), atau folder `extensions/` milik plugin yang aktif. Sebuah ekstensi mengekspor `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels`, atau `compaction` (atau `defineMod({…})`). `/reload` di obrolan terminal, atau `POST /api/reload`, memuatnya lagi tanpa memulai ulang. `GET /api/extensions?workspace=…` mendaftarkannya, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) menyetujui satu, dan `POST /api/extensions/toggle` menyalakan atau mematikan satu.
- **Sidecar** (`lib/sidecars.js`): program yang dijaga tetap berjalan di samping aplikasi. Sebuah `sidecar.json` di `~/.comedy/sidecars/<name>/` atau di plugin yang aktif berisi `command`, `args`, `cwd`, `env`, `autoStart`, dan `restart` (sidecar yang crash dimulai lagi setelah 1 detik, dua kali lipat setiap kali hingga 60, paling banyak 10 kali secara bawaan). `GET /api/sidecars` mendaftarkannya beserta statusnya, `POST /api/sidecars/approve`, `start`, `stop`, dan `restart` menjalankannya, dan `GET /api/sidecars/logs?name=…` menampilkan 500 baris output terakhir.
- **Webhook masuk** (`lib/webhooks.js`): listener terpisah, mati secara bawaan. Di `settings.json`, `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; ia tetap di PC ini kecuali kamu mengubah `host`. Sebuah aturan punya `path`, `events` yang diterimanya (`*` untuk semua), `secret`, dan `action`: `notify` (sebuah catatan), `automation` (menjalankan salah satu Otomatisasimu, `automationId`) atau `cli` (proses headless dengan `prompt`-mu, `permission` dan `model`-nya). Sebuah permintaan harus membawa tanda tangan HMAC-SHA256 yang valid (gaya `X-Hub-Signature-256` milik GitHub) kecuali aturannya menyebut `allowUnsigned`. `GET /api/webhooks/deliveries` menampilkan 100 pengiriman terakhir.
- **Saluran** (`lib/channels.js`): adapter obrolan yang didaftarkan sebuah plugin, ekstensi, atau sidecar (misalnya aplikasi pesan) bisa menerima pesan, membalas, dan memintamu menyetujui panggilan alat lewat pesan. `GET /api/channels` mendaftarkannya dan apa yang menunggu jawaban; `POST /api/channels/<id>/approval` (`id`, `decision`) menjawab.
- **Host Git lain.** Selain alat GitHub, AI punya `forge_prs`, `forge_issues`, `forge_checks`, dan `forge_repos`, yang juga bekerja dengan **GitLab** (`glab` jika terpasang, jika tidak token di Pengaturan atau `GITLAB_TOKEN`) dan **Gitea / Forgejo** (token di Pengaturan atau `GITEA_TOKEN` / `FORGEJO_TOKEN`), dipilih dari `git remote` folder itu; host milik sendiri dimasukkan ke pengaturan `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` memberi tahu di host mana sebuah folder berada dan apakah kamu sudah masuk (`lib/forge.js`). `comedy ci-init` menulis `.github/workflows/comedy.yml`, workflow yang menjalankan agen terminal Comedy Harness saat seseorang menulis `/comedy` di isu atau pull request (`--dry-run` mencetaknya, `--force` menimpa, `--out`, `--trigger`, `--model`, `--perm`, dan `--max-turns` mengubahnya); tambahkan kunci penyedia AI di Secrets repositori.

<a id="storage-traces-and-memory-upkeep"></a>

## Penyimpanan, jejak, dan perawatan memori

- **Penyimpanan dan pembersihan** (`lib/retention.js`). `GET /api/storage` menampilkan apa yang disimpan Comedy Harness yang bisa dibersihkan, dan `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) menghapusnya. Hanya file yang lebih tua dari `retentionDays` (30 secara bawaan, di `settings.json`; `0` berarti Tidak pernah: tidak ada yang dihapus berdasarkan umur) yang dihapus: output alat yang terlalu besar di `.comedy/outputs/`, salinan checkpoint yatim, data snapshot lama, tangkapan layar AI lama, dan hasil perintah lama. Obrolan dan pengaturan tidak pernah disentuh. Pembersihan juga berjalan sendiri sesekali selama server aktif. Di aplikasi: Pengaturan → Umum → **Penyimpanan & Trace…** (apa yang disimpan, berapa lama: 7 hari sampai setahun atau Tidak pernah, dan **Bersihkan Sekarang**, yang menyebut alasannya jika tidak ada yang cukup lama untuk dihapus).
- **Jejak waktu** (`lib/telemetry.js`). Langkah-langkah setiap giliran (memuat model, token pertama, pembangkitan, alat, hook, pemadatan) disimpan sebagai span di `telemetry/<chat>.json` dalam folder data, dengan kunci dan token dihapus. `GET /api/telemetry?sessionId=…` membacanya. Tidak ada yang keluar dari PC ini kecuali kamu mengatur `otlpEndpoint` (alamat kolektor OTLP/HTTP JSON); secara bawaan kosong. Obrolan terminal merekam span yang sama, dan `/insights` di aplikasi diakhiri dengan air terjun waktu untuk giliran terakhir obrolan. Endpoint-nya ada di Pengaturan → Umum → **Penyimpanan & Trace…**.
- **Pembersihan memori (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) menggabungkan memori duplikat, membiarkan pernyataan yang lebih baru menang saat dua pernyataan bertentangan, dan memangkas yang lama; dengan `dryRun` ia hanya melaporkan. `"memoryConsolidation"` di `settings.json` menjalankannya sendiri saat aplikasi menganggur (aktif secara bawaan). Di jendela Memori aplikasi: **Gabungkan Saat Menganggur (Auto-Dream)**, dan **Gabungkan Sekarang**, yang menampilkan apa yang akan berubah sebelum melakukannya. Ini hanya menyentuh Dari Obrolan: [Info Tersimpan dan Memori Proyek](features.md#memory) tidak pernah ditulis ulang.
- **Terminal.** Alat `read_terminal` milik AI membaca bagian akhir terminal yang kamu buka di panel Terminal (hanya-baca, hingga 500 baris; `GET /api/terms/recent?id=…&lines=…`). Dengan `"persistentTerminals": true`, shell beserta scrollback-nya hidup di host latar belakang dan bertahan saat server dimulai ulang (Pengaturan → Umum → **Biarkan terminal tetap berjalan saat aplikasi dimuat ulang**). Di kotak pesan, `@terminal` melampirkan output terbaru sebuah terminal.
- **Label Auto Router.** Dengan `router:auto`, obrolan terminal mencetak model mana yang dipilihnya untuk sebuah giliran dan alasannya (`auto → <model>`) dan menyimpan label itu di baris statusnya. Aplikasi menampilkannya di tombol model.
- **Pembaruan tanpa Git.** Untuk pemasangan tanpa folder sumber, `GET /api/self-update/plan` bisa menawarkan rilis GitHub sebagai gantinya: ia menyebut file dan ukurannya, tidak ada yang diunduh sampai `POST /api/self-update/confirm` (`confirm: true`, `tag`), dan unduhan diperiksa terhadap `SHA256SUMS` rilis sebelum dipasang. Ketidakcocokan menghapusnya. Di aplikasi, tombol Perbarui bertanya dulu, dengan menyebut file dan ukurannya.
- **Pembersihan sandbox.** `POST /api/sandbox/cleanup` (`all: true`) mengambil kembali izin folder yang diberikan kepada pengguna sandbox Windows untuk proyek (lihat sandbox OS di atas): Pengaturan → Izin → **Bersihkan Izin Folder Sandbox**.

---

← [Perintah slash](commands.md) · [Semua halaman](README.md) · [Yang baru dan riwayat](changelog.md) →
