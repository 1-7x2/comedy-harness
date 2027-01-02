<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Agen dan mode

Cara AI bekerja di Comedy Harness: mode-modenya, agen pembantu, otomatisasi, alat dan panduan yang dimuatnya, serta aturan yang dipatuhinya.

Pilih cara kerja AI dengan sakelar mode di sebelah kotak pesan, atau dengan perintah slash:

| Mode | Fungsinya |
|---|---|
| **Agen** | Bawaan. Membaca, menulis, dan mengedit file, menjalankan perintah, memakai browser, dan menyerahkan sebagian pekerjaan ke agen pembantu. |
| **Rencana** | Hanya-baca. Melihat-lihat dulu dan diakhiri dengan rencana (`submit_plan`) untuk kamu setujui sebelum ada yang berubah. |
| **Goal** | `/goal`: loop otomatis yang terus bekerja dan memeriksa sampai tujuannya tercapai. |
| **Boost** | `/boost`: ketelitian arsitektural yang mendalam untuk perubahan besar atau rumit. |
| **Obrolan** | Hanya mengobrol dan alat web. |

Kerja tim selalu aktif di mode Agen, Goal, dan Boost, tanpa perlu menyalakan apa pun: AI menyerahkan sebagian pekerjaan ke pembantu (`delegate_task`; pembantu yang dibagikan bersamaan bekerja pada saat yang sama), kamu bisa menulis **agen pembantumu sendiri** (file Markdown dengan alat, model, dan instruksinya sendiri), pembantu bisa bekerja di **salinan Git-nya sendiri** pada sebuah cabang, dan pembantu peninjau membaca serta menjalankan file yang diubah sebelum agen selesai. Mode kustom dan batas pengeluaranmu sendiri ada di bawah.

**Daftar isi:** [Mode kustom dan batas pengeluaran](#custom-modes-and-spend-caps) · [Agen pembantu buatanmu sendiri, dan salinan Git-nya](#helper-agents-of-your-own-and-their-own-git-copy) · [Otomatisasi](#automations) · [Alat dan panduan sesuai kebutuhan](#tools-and-guides-on-demand) · [Edit presisi](#surgical-edits) · [Kerja jujur: tidak curang di tes, tidak menulis ulang](#honest-work-no-cheating-on-tests-no-rewrites) · [File aturan](#rules-files) · [Konteks, token, dan eksekusi alat](#context-tokens-and-tool-execution) · [Laporan, bug di sepanjang jalan, mencari tahu, dan bantuan untuk model kecil](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [UI yang bagus dan proyek besar](#good-ui-and-big-projects) · [Di mana AI menaruh file baru: folder Comedy Harness dan papan drafnya](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [Siklus penalaran dan jejaknya](#the-reasoning-loop-and-its-trace) · [Menunggu dengan pengatur waktu](#waiting-with-a-timer) · [Urungkan perubahan file oleh AI](#undo-the-ais-file-changes) · [Aplikasi dikirim siap pakai: update.bat dan installer](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Peristiwa langsung dan indeks obrolan](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Mode kustom dan batas pengeluaran

- **Mode buatanmu sendiri.** File Markdown di `.comedy/modes/` (milik proyek) atau `~/.comedy/modes/` (milikmu; milik proyek menang pada nama yang sama) menambahkan mode di sebelah Agen, Rencana, Goal, Boost, dan Obrolan. Lima nama bawaan tidak bisa dipakai ulang (`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` adalah daftar yang diizinkan (glob seperti `write_*` berfungsi; hilangkan untuk semua alat). `editPaths` membatasi di mana alat penulis file boleh menulis, hanya di dalam folder kerja; selama diatur, perintah hanya berjalan jika `tools` menyebut `run_command`. `preset` adalah izin awalnya dan `model` adalah model opsional. Isi file adalah instruksi tambahan mode itu. Server memberlakukan daftar alat dan path pada setiap panggilan, juga di dalam `run_code`. `/mode` di obrolan terminal mendaftarkannya dan `/mode <name>` berpindah. Di aplikasi, mode itu ada di menu mode dengan lencana **Kustom**, dan `/mode <name>` juga berfungsi di sana; AI diberi tahu aturan mode itu dan hanya mendapat alatnya. `GET /api/modes?ws=<folder>` mendaftarkannya.
- **Batas Pengeluaran.** `spendCapChat` (dolar AS per obrolan), `spendCapDaily` (semua obrolan hari ini), dan `spendWarnAt` (pecahan dari batas, `0.8` secara bawaan) di `settings.json` (`public/spendcap.js`). Sebelum setiap panggilan model, aplikasi dan obrolan terminal memeriksanya: pada `spendWarnAt` dari sebuah batas ia memperingatkan sekali, dan pada batasnya proses berhenti dengan pesan yang menyebut batas mana dan berapa yang sudah dihabiskan. Biaya adalah yang dilaporkan penyedia (OpenRouter melakukannya), atau `modelPricing` milikmu (`{"provider:model": {"input": 0.5, "output": 1.5}}`, dolar per 1 juta token); model lokal gratis kecuali kamu memberinya harga. `GET /api/spend/today` memberi total hari ini. Di aplikasi, semuanya ada di Pengaturan → Model & Kunci → **Harga & Pengeluaran…**, dan obrolan yang dihentikan oleh batas menyebutnya di bawah balasan terakhirnya.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Agen pembantu buatanmu sendiri, dan salinan Git-nya

Agen pembantu adalah file Markdown di `.comedy/agents/` atau `.agents/agents/` (milik proyek) atau `~/.comedy/agents/` (milikmu, untuk setiap proyek; milik proyek menang pada nama yang sama) (`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- Agen melihat nama dan deskripsi setiap pembantu dan menyerahkan pekerjaan kepadanya dengan `delegate_task` (`agent: "test-writer"`). Hilangkan `tools` untuk semua alat; nama alat harness lain (`Read`, `Grep`, `Bash`, `Edit`…) dipahami. `model` adalah `inherit` (model obrolan) bila dihilangkan; `steps` adalah berapa putaran alat yang didapatnya (20, hingga 60). Kustomisasi mendaftarkannya.
- **`isolation: worktree`** (atau `isolation: "worktree"` milik `delegate_task` untuk pembantu mana pun): pembantu bekerja di salinan Git proyek miliknya sendiri (`git worktree`, di `%TEMP%\comedy-worktrees\`), dibuat dari commit terakhir, pada cabang `comedy/helper-<name>-<id>`. Saat selesai, perubahannya di-commit di cabang itu dan salinannya dihapus; hasilnya menyebut cabang dan apa yang berubah, sehingga beberapa pembantu bisa mengubah file yang sama tanpa saling mengganggu. Foldermu tidak disentuh, jadi peninjau dan pemeriksaan sebelum "selesai" membiarkan perubahan itu. Tab File mendaftarkan cabang pembantu dengan **Lihat Perbedaan**, **Gabungkan**, dan **Hapus**. Folder yang bukan repositori Git (atau belum punya commit) menyatakan itu sebagai gantinya.
- Mode checkout Git Worktree kini menyebut saat folder punya perubahan yang belum di-commit (perubahan itu tidak ada di salinan baru).
- **`.worktreeinclude`**: file di akar repositori (pola `.gitignore`, satu per baris) yang mendaftar file lokal yang diabaikan yang juga dibutuhkan worktree baru, seperti `.env.local` atau konfigurasi dev. Setiap file yang cocok dan diabaikan Git disalin ke worktree baru, untuk mode checkout Git Worktree dan untuk salinan milik pembantu (tidak pernah menimpa file yang sudah ada; paling banyak 2000 file dan 200 MB). Tidak ada yang disalin tanpa file itu.
- **Lihat cabang worktree dan gabungkan** (`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…` menampilkan apa yang diubah sebuah cabang sejak meninggalkan cabang saat ini, dan `POST /api/worktrees/merge` (`workspace`, `branch`, opsional `keepConflicts`) menggabungkannya ke cabang saat ini. Ia menolak selama proyek punya perubahan yang belum di-commit (dan mendaftarkannya), dan saat konflik ia membatalkan penggabungan dan mendaftarkan file yang berkonflik, kecuali `keepConflicts` membiarkan penggabungan terbuka agar kamu selesaikan. Di tab File, **Gabungkan** bertanya dulu; saat konflik kamu memilih **Biar AI yang Menyelesaikan** (penggabungan tetap terbuka dan AI menerima file yang berkonflik sebagai pesan berikutmu) atau **Perbaiki Sendiri**.

<a id="automations"></a>

## Otomatisasi

**Otomatisasi** (bilah samping, atau `schedule_task` milik AI) menjalankan prompt sesuai jadwal, setiap proses di obrolan baru ("Automation: <name>") di folder kerjanya, dengan model dan izinnya sendiri. Jadwal: setiap 15, 30, 60, atau 360 menit; harian pada waktu tertentu; **sekali** pada tanggal dan jam tertentu (mematikan dirinya setelahnya); atau **cron** (`minute hour day month weekday`, seperti `*/30 9-17 * * MON-FRI`; rentang, langkah, nama, serta hari dalam bulan atau pekan seperti cron). Jendela menampilkan proses berikutnya sebelum kamu menyimpan, dan proses terakhir tiap otomatisasi (selesai, atau mengapa gagal) dengan **Buka Obrolan**. Otomatisasi yang foldernya dipindah atau dihapus tidak berjalan (dulu tetap jalan di folder lain); jendelanya memberi tahu dan kamu bisa memilih folder baru.

- **Server Comedy Harness yang menjalankannya** (`server.js`, `public/schedule.js`), dengan agen CLI terminal dan tanpa jendela, sehingga terus berjalan saat halaman ditutup atau dimuat ulang, selama Comedy Harness sendiri berjalan (aplikasi desktop: selama jendelanya terbuka; versi browser: selama `server.js` berjalan). Sebelumnya, otomatisasi hanya berjalan selama halaman terbuka.
- **Pengingat** ada di jendela yang sama: sebuah teks dan waktu, lalu muncul notifikasi, tanpa AI. Lihat [Comedy Harness itu sendiri](tools.md#comedy-harness-itself).
- Tidak ada yang mengawasi sebuah proses: apa pun yang butuh persetujuanmu dijawab tidak dan unduhan tidak pernah berjalan, jadi pilih izin yang dibutuhkannya (Baca Otomatis, Ruang Kerja, Sandbox, atau Turbo). Sebuah proses berhenti pada batas waktunya: 30 menit, kecuali kamu memilih yang lain. Formulirnya juga mengatur hari, model, dan tingkat berpikir, serta menyebut jadwalnya dengan kata-kata; **Duplikat** membuat yang baru dari yang lama. Saat sebuah proses selesai, notifikasi memberi tahu dan satu klik membuka obrolannya.

<a id="tools-and-guides-on-demand"></a>

## Alat dan panduan sesuai kebutuhan

Alih-alih memasukkan setiap alat dan playbook ke setiap prompt, setiap AI mencarinya saat tugasnya membutuhkan (katalog alat parsial milik OpenCode dengan fungsi pencarian, dan katalog keahlian milik DeepSeek Harness yang hanya menyimpan ringkasan):

- **Alat sehari-hari dimuat**: `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. Sisanya (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) disebut dalam satu baris prompt.
- **`find_tool`** mencarinya menurut apa yang ingin dilakukan model (atau menurut nama persis) dan memuat yang cocok selama sisa obrolan. Memanggil satu dengan namanya juga memuatnya dan menjalankan panggilan itu. Model lokal kini mendapatkannya juga (dulu mereka kehilangannya sama sekali). Tanpa kata, alat ini menampilkan semua alat dalam grup: yang bawaan, REA, setiap server MCP (juga dari plugin), dan setiap ekstensi, serta memberi tahu apa yang sedang tidak tersedia dan alasannya. `all github`, atau `all` dan nama server, menampilkan satu grup beserta kegunaan tiap alat.
- **Daftar alat menjaga urutannya.** Alat sehari-hari datang lebih dulu, lalu alat tambahan yang dimuat sesuai urutan pemuatan: yang baru ditaruh di akhir, yang dipakai lagi tetap di tempatnya, dan bila lebih dari 8 yang dimuat, yang paling lama tidak dipakai keluar. Daftar alat adalah awal setiap permintaan, jadi model (dan cache prompt penyedia) tidak membacanya ulang seluruhnya setiap kali sebuah alat dimuat (aturan DeepSeek Harness untuk KV cache-nya). CLI terminal melakukan hal yang sama.
- **Alat yang jelas dituntut kata-kata pengguna** dimuat sebelum model mulai ("tugas latar belakang" memuat `manage_task`, "installer" `package_app`, "patch" `apply_patch`, "klik … di halaman" `web_interact`…), karena model kecil jarang mencarinya sendiri. Setiap alat tambahan yang dimuat mendapat satu baris yang menyebut kapan memakainya.
- **`find_guide`** memuat playbook menurut nama atau kata-kata untuk tugasnya ("good ui", "installer", "big project", "git"). Prompt menyebut nama panduannya, dan pesan yang jelas cocok dengan satu panduan mendapat petunjuk satu baris ("This task calls for good-ui: load it with find_guide before you start"). `use_skill` tetap berfungsi sebagai nama lamanya.
- **Panduan dimuat sendiri.** Pesan yang menyebut sebuah panduan (atau berkata REA / reverse engineer) membuatnya dimuat sebelum model mulai, dan panduan yang cocok dengan sebuah pesan ditunjuk di prompt. Tidak ada lagi tombol lampirkan di panel Tugas; `@skill:<name>` di pesan tetap berfungsi.
- **Aturan folder datang saat dibutuhkan**: `AGENTS.md` atau `COMEDY.md` milik sub-folder ditambahkan ke hasil alat pertama di dalam folder itu (file milik folder kerja sendiri ada di prompt seperti sebelumnya).
- **Output panjang disimpan**: hasil alat di atas 24.000 karakter disimpan di `.comedy/outputs/` pada folder kerja, dan model melihat awal dan akhirnya lalu membaca sisanya sebagian demi sebagian.

<a id="surgical-edits"></a>

## Edit presisi

Cara setiap model mengubah file yang sudah ada (`lib/edit.js`), setelah mempelajari kode editor dan patch DeepSeek Harness serta alat edit OpenCode dengan Reverse Engineer Anything:

- `edit_file` mencocokkan `old_string` secara persis lebih dulu. Jika gagal, ia mencoba lagi, berurutan: tanpa nomor baris yang tersalin dari `read_file` (juga saat hanya baris pertama yang tidak punya), dengan `\n` yang tertulis diubah menjadi pemisah baris, mengabaikan tanda kutip dan tanda hubung melengkung, spasi di akhir, indentasi (teks baru diindentasi ulang agar pas) dan spasi di dalam baris. Setiap lintasan harus menemukan tepat **satu** tempat; dua tempat adalah error yang mendaftarkan nomor barisnya.
- **Tidak Ditemukan** menampilkan baris file yang paling dekat, dengan nomor, seberapa mirip, dan baris pertama yang berbeda, sehingga percobaan berikutnya bisa menyalinnya.
- **Menurut nomor baris**: `start_line` / `end_line` mengganti baris dari `read_file` terbaru atas file itu. Comedy Harness menolaknya jika file tidak dibaca di obrolan ini atau berubah sejak itu.
- Hasilnya menampilkan baris yang berubah dengan sedikit konteks, sehingga model bisa memeriksa editnya tanpa membaca file lagi. Akhir baris file sendiri (CRLF atau LF) dipertahankan.
- `multi_edit` memakai pencocokan yang sama untuk setiap edit (semua atau tidak sama sekali). `apply_patch` menghitung setiap file lebih dulu, dengan pencocokan hunk yang toleran, dan tidak menulis apa pun jika ada bagian yang tidak cocok.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Kerja jujur: tidak curang di tes, tidak menulis ulang

Aturan yang dipatuhi setiap AI (`public/integrity.js`, diperiksa di server dalam `lib/guard.js`, sehingga aplikasi, agen pembantu, dan CLI semuanya mendapatkannya):

- **Tes yang ada hanya boleh bertambah.** Kasus tes baru tidak masalah, begitu juga menambahkan nama ke baris impor yang sudah ada. Ditolak: mengubah atau menghapus baris tes yang ada, menghapus atau memindahkan tes, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` di mana pun, `if (false)`, `process.exit` atau `jest.mock` yang ditambahkan ke tes yang ada, skrip `test` yang tidak lagi menjalankan tes (`exit 0`, `echo`, `|| true`), dan hal yang sama lewat `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Tes yang dibuat obrolan itu sendiri adalah miliknya.
- **File yang ada diedit, bukan ditulis ulang.** `write_file` membuat file baru; menimpa file yang sudah ada ditolak (kecuali obrolan ini yang membuatnya), begitu juga edit yang mengganti 80% atau lebih dari file berisi 30+ baris, atau pengalihan shell ke file kode yang sudah ada. Menimpa juga butuh pembacaan lebih dulu.
- **Hanya kata-kata pengguna sendiri yang mencabutnya**: "ubah / perbarui / edit tesnya", "tesnya salah", "kamu boleh mengedit tesnya", "perbarui snapshot-nya", atau "tulis ulang dari nol", "tulis ulang". "Perbaiki tes yang gagal" tidak dihitung: biasanya itu berarti "buat mereka lolos".
- Setiap penolakan menyebut alasannya dan apa yang harus dilakukan sebagai gantinya (perbaiki kodenya, tambah kasus tes baru, tanya pengguna). Panduan `honest-testing` dan `surgical-edits` menjelaskan metodenya.

<a id="rules-files"></a>

## File aturan

Apa yang diminta untuk diikuti setiap AI, ditemukan dengan cara orang menyimpannya, dari yang paling umum dulu (yang lebih spesifik menang) (`lib/rules.js`):

- **Milikmu, untuk setiap proyek**: `~/.comedy/COMEDY.md` (atau `AGENTS.md`) dan `~/.comedy/rules/*.md`.
- **Folder di atas proyek**: `COMEDY.md` atau `AGENTS.md` di setiap folder induk, hingga folder home-mu.
- **Proyek**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md`, dan folder aturan `.agents/rules/` dan `.comedy/rules/`.
- **Catatan pribadimu**: `COMEDY.local.md`, `AGENTS.local.md`.
- File aturan milik alat AI lain (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) bukan aturan di sini: taruh apa yang harus diikuti setiap AI di `AGENTS.md` atau `COMEDY.md`. Yang berupa Markdown tetap dibaca sebagai latar belakang, seperti di bawah.
- **File Markdown proyek dibaca lebih dulu** (`lib/projectdocs.js`). Sebelum AI bekerja di sebuah folder, Comedy Harness sendiri membaca file Markdown-nya dan menyerahkan yang paling banyak menjelaskan: catatan serah terima, `CLAUDE.md`, README, rencana, catatan. Seberapa banyak yang muat tergantung modelnya; sisanya hanya disebut namanya, dan AI membukanya saat tugasnya butuh. Isinya latar belakang, bukan perintah. Dari folder yang belum kamu percayai hanya namanya yang diberikan, dan folder bernama `DO NOT READ` tidak pernah dibuka.
- Baris `@docs/style.md` menarik file itu masuk (hingga 4 tingkat). File dengan teks yang sama didaftar sekali, jadi `COMEDY.md` yang hanya berisi `@AGENTS.md` tidak menambah apa pun.
- File aturan yang front matter-nya punya `paths:` (atau `globs:`) dengan pola seperti `src/**/*.ts` tidak ada di prompt: ia datang bersama hasil alat pertama yang menyentuh file yang cocok, seperti `AGENTS.md` milik sub-folder.
- Kustomisasi → Aturan mendaftarkan setiap file yang ditemukan dan apa yang dicakupnya. CLI terminal kini juga mendapatkannya, bersama memori dan instruksi kustommu.

<a id="context-tokens-and-tool-execution"></a>

## Konteks, token, dan eksekusi alat

Bagaimana loop agen menghabiskan jendela konteks model dan menjalankan alatnya, untuk setiap model, di aplikasi dan CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Skema alat yang ringkas.** Skema alat dikirim bersama setiap permintaan, jadi dipangkas di kawat menjadi apa yang dibutuhkan model untuk membuat panggilan: nama, tipe, wajib, nilai yang diizinkan, catatan singkat. Bagian yang hanya untuk validator (`additionalProperties`, pola regex, `maximum: 9007199254740991`, `$schema`) dibuang dan union digabung (`update_analysis_settings` milik REA mendaftar masing-masing dari 28 pengaturan sebagai cabangnya sendiri: 9,4 KB, kini 1,5 KB). Model lokal mendapat profil `tiny` (satu tipe polos per field, catatan singkat, penumpukan dalam dilipat menjadi satu baris nama field); model cloud mendapat `lean`. 255 alat REA: 258 KB seperti sebelumnya, 164 KB tiny (37% lebih sedikit); empat alat REA yang dimuat untuk pertanyaan REA: 6,0 KB → 3,9 KB per permintaan. Skema ringkas hanya pernah melonggarkan skema (diperiksa pada ribuan panggilan yang dihasilkan terhadap setiap alat REA); perbaikan panggilan, `find_tool`, dan alat-alat itu sendiri tetap memakai skema penuh. `schemaProfile` (`full`, `lean`, `tiny`) di `settings.json` menimpa pilihannya.
- **Pemadatan bergulir.** Saat permintaan akan melewati 80% jendela model, bagian terlama dilipat lebih dulu: giliran-giliran sebelumnya yang utuh diringkas oleh model (digabung dengan ringkasan sebelumnya; setiap pesan mendapat bagian dari anggaran peringkas, sehingga fakta di tengah tempelan panjang tetap bertahan), lalu, bila perlu, langkah-langkah terlama dari tugas yang sedang berjalan menjadi remah satu baris yang eksak. Pesan terbaru dan langkah terbaru tidak pernah dilipat, dan panggilan alat tidak pernah dipisahkan dari hasilnya. Pesan yang dilipat tetap tampil di layar; sebuah kartu menyebut apa yang dilipat ("sekitar 30k → 15k dari 33k token"). Jika model tidak bisa menulis ringkasan, daftar polos tentang apa yang terjadi dipakai. `/compact` tetap melipat semuanya sekaligus.
- **Output alat disesuaikan dengan jendela.** Hasil langkah terbaru boleh memakai hingga 40% jendela; yang lebih lama tetap ditampilkan penuh seperlima (model lokal paling banyak 16.000 karakter). Bagian tengah dipotong, awal dan akhir dipertahankan, dan file output tersimpan disebut namanya.
- **Token dan biaya.** Token masuk, keluar, dan ter-cache dari setiap balasan (dan biayanya, bila penyedia melaporkannya, seperti OpenRouter; tidak ada daftar harga karangan), token per detik untuk model lokal, total per obrolan termasuk agen pembantu: pada setiap balasan, di tooltip pengukur konteks dan dengan `/cost` (aplikasi dan CLI; `comedy run` mencetak totalnya di akhir). Hook untuk plugin: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Pengelompokan dan jalan pintas.** Pembacaan dalam satu balasan yang tidak butuh persetujuan (`read_file`, `list_dir`, `search_files`, `web_fetch`…) berjalan bersamaan, hingga 6, dengan hasil sesuai urutan yang diminta; pembantu yang dibagikan bersamaan sudah begitu. Begitu pengguna menolak sebuah panggilan, sisa balasan itu dilewati; perubahan pada file yang perubahan sebelumnya dalam balasan yang sama gagal juga dilewati ("baca lagi dulu"). Setiap panggilan tetap mendapat jawaban.
- **Edit paralel yang aman.** Perubahan pada satu file berjalan satu per satu (`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit`, dan pengembalian satu hunk saling menunggu per file, sehingga dua panggilan sekaligus tidak bisa saling menimpa (file yang sama dengan ejaan lain, symlink, atau huruf besar-kecil berbeda adalah file yang sama; perubahan pada beberapa file mengunci file-file itu dalam urutan tetap). File yang kamu atau sebuah perintah ubah setelah AI membacanya tertangkap sebelum ditimpa: edit ditolak dengan "changed since you read it, read it again before editing" (`lib/guard.js`).
- **Jaringan putus.** Wi-Fi hilang, VPN menyambung ulang, DNS yang tidak menjawab, atau koneksi yang direset tidak mengakhiri giliran (`public/netretry.js`). Gangguan mendapat anggaran coba ulang sendiri selama 10 menit, terpisah dari penyedia yang sibuk, dengan jeda yang dimulai dari 2 detik, berlipat ganda hingga semenit dan diberi jitter; jeda berakhir lebih awal begitu komputer online lagi. Balasan yang terputus di tengah dilanjutkan dari tempatnya berhenti alih-alih mulai lagi; tidak ada panggilan alat dari langkah itu yang sudah berjalan, jadi tidak ada yang berjalan dua kali. Jawaban dari penyedia (kunci salah, batas laju) bukan gangguan. Model lokal yang menolak koneksi tidak dicoba ulang, karena ia tidak berjalan. Aplikasi dan CLI.
- **Mengarahkan saat AI bekerja** (`public/steering.js`). Di aplikasi, `Ctrl+Enter` (atau `/steer <text>`) menjangkau giliran yang sedang berjalan pada langkah berikutnya, setelah panggilan alat langkah saat ini atau sebelum giliran berakhir, tanpa menghentikannya. `/inject <text>` hanya menambah konteks: ia bergabung ke giliran pada langkah berikutnya, atau pesan berikutnya yang kamu kirim bila tidak ada yang berjalan, dan tidak memulai giliran sendiri. `Enter` biasa melakukan hal yang sama untuk pekerjaan dengan beberapa langkah: AI menyelesaikan langkah yang sedang dikerjakan, membaca pesanmu, dan memasukkan hal baru ke daftar tugasnya. Baris di atas kotak memungkinkanmu mengeditnya, menariknya kembali, atau membiarkannya menunggu sampai balasan selesai; **Pengaturan → Umum** membuat semua pesan menunggu. Jawaban biasa tanpa langkah selesai lebih dulu. Saat AI bertanya, yang kamu ketik adalah jawabanmu. Obrolan terminal punya `/steer <text>` dan `/inject <text>` yang sama saat giliran berjalan, begitu juga baris lain yang diketik di terminal saat pekerjaan berjalan; perintah dan baris dari pipa menunggu sampai giliran berakhir.
- **Rencana yang bisa berubah** (`public/tasklist.js`). Untuk pekerjaan dengan beberapa langkah, AI membuat daftar tugas dengan `todo_write`: kamu melihatnya di bawah jawabannya dan di **Tugas**. Langkah yang ternyata tidak diperlukan keluar dari daftar, atau tetap ada sebagai dilewati, dengan alasannya. Langkah yang dilewati bukan pekerjaan yang masih terbuka: AI tidak disuruh kembali ke sana, dan ia tidak ikut dihitung. Sama di aplikasi, terminal, dan IDE.
- **Perintah mengalir, dan Hentikan menghentikannya.** `run_command` menampilkan outputnya di kartu alat (dan di CLI) selama berjalan. Hentikan kini juga mengakhiri perintah dan semua yang dimulainya; sebelumnya, ia terus berjalan sampai batas waktunya.
- **Panggilan Alat di dalam `run_code`.** Setiap panggilan alat yang dibuat skrip `run_code` didaftar di bawah kartunya selama berjalan (alatnya, pratinjau singkat apa yang diberikan kepadanya, ✓ atau ✗ dan berapa lama) dan tetap bersama obrolan, jadi kartunya bukan satu blok buram. Obrolan terminal mencetaknya sebagai baris `↳`, dan `--output-format stream-json` mengirimnya sebagai peristiwa `tool_progress`.
- **Kode yang perlu izinmu.** Saat skrip `run_code` ingin melakukan sesuatu yang harus ditanyakan, kartu yang biasa muncul di bawahnya, dan skripnya menunggu jawabanmu. Yang kamu izinkan untuk obrolan ini juga berlaku untuk sisa skripnya. Kalau kamu menolak, skripnya tahu alasannya dan bisa lanjut tanpa itu.
- **Diff sungguhan.** Edit menampilkan diff terpadu file (ditambah, dihapus, konteks, nomor baris) di kartu alatnya dan tab File, dengan jumlah tambah/hapus yang eksak. Teks hasil milik model sendiri tidak berubah.
- **"18.2k until auto-compact".** Di sebelah pengukur konteks, berapa token yang tersisa sebelum permintaan berikutnya dipadatkan (jumlah yang sama dengan yang dihitung pemeriksaan pemadatan, sehingga tepat mencapai 0 saat itu terjadi). Tooltip-nya berisi angka eksaknya. CLI mencetaknya setelah setiap giliran.
- **`/context`** menampilkan apa yang mengisi jendela, bagian demi bagian: instruksi dasar, file aturan, instruksi kustommu, memori, ringkasan giliran yang dilipat, alat yang dikirim sekarang dan yang dimuat belakangan, pesan, hasil alat, gambar, ruang yang disisakan untuk balasan, apa yang bebas dan seberapa jauh ke pemadatan otomatis.
- **`/btw <question>`** mengajukan pertanyaan sampingan tentang obrolan (model melihat pesan-pesan terbarunya) dan menampilkan jawabannya di jendela. Tidak ada yang ditambahkan ke obrolan, jadi pekerjaan yang sedang berjalan tidak terganggu. Aplikasi dan CLI.
- Pemeriksaan: `npm test` (atau `node --test scripts/checks`): skema, pemadatan, penggunaan, diff, laporan, pencarian, Big Brain, jendela Ollama, penglihatan bawaan, pemilih warna, aturan izin, file aturan, checkpoint, hook, format kawat, Sandbox dan batas keras lainnya, notebook, resource dan prompt MCP, header API dan kebijakan keamanan halaman, serta Lingkungan, GitHub, dan alat pratinjau.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Laporan, bug di sepanjang jalan, mencari tahu, dan bantuan untuk model kecil

Untuk setiap AI di Comedy Harness (model cloud dan lokal, setiap mode, agen pembantu, dan CLI):

- **Laporan di akhir pekerjaan** (`public/report.js`). Pekerjaan yang memakai alat diakhiri dengan **Diubah**, **Ditambahkan**, **Diperbaiki sekalian**, **Diverifikasi** (apa yang dijalankan dan apa yang ditunjukkannya) dan **Belum Selesai atau belum diverifikasi**. Bila balasan tidak punya laporan, harness menambahkannya dari log alat (file yang diubah dengan jumlah +/−, file yang ditambahkan, perintah beserta kode keluarnya); bila laporan model melewatkan file yang diubahnya, file itu disebut namanya. Tidak pernah hanya dari kata-kata model.
- **Bug yang diperbaiki di sepanjang jalan.** Setiap AI diminta memperbaiki bug kecil yang jelas benar yang ditemuinya, bahkan di luar tugasnya (dan menjelaskan yang besar atau tidak jelas alih-alih mengubahnya; tes tidak pernah dilemahkan). Peninjau kerja tim juga mencarinya. Model kecil juga mendapat **penyisiran bug** milik Big Brain (di bawah), karena aturan saja tidak cukup: gemma4:e4b membaca `price * 9` di bawah komentar "diskon 10%" empat kali dan tidak pernah menyebutnya sampai penyisiran menunjukkan kodenya.
- **Mencari tahu alih-alih menyerah** (`public/lookup.js`). Setiap AI dengan pencarian web diminta mencari nama, istilah, atau error yang tidak dikenalnya alih-alih meminta pengguna menjelaskan. Bila balasan tetap menyerah ("MCP is not a concept I know", "provide more context on what X is"), harness mencari sekali dan model menjawab lagi dari hasilnya. Pagar pengaman: hanya untuk balasan yang jelas-jelas menyatakan tidak tahu; hanya untuk kata yang ditulis pengguna (tidak pernah istilah yang dimunculkan model); tidak pernah tentang hal atau file milik pengguna sendiri; sekali per giliran, tidak pernah untuk sesuatu yang sudah dicari, dan jawaban kedua tidak diperiksa lagi; hasil yang tidak menyebut istilahnya dianggap tidak ditemukan, dan balasan lalu menyatakannya. "MCP" dijelaskan ke setiap AI (seperti "REA"): Model Context Protocol, cara REA berjalan, server lain mana yang terhubung, dan cara menghubungkan satu (lihat server MCP di atas).
- **Big Brain** (`public/plugins/bigbrain.js`, tersembunyi). Untuk setiap model, fakta eksak yang salah dijawab model kecil dihitung di kode dan ditaruh di sebelah pesan, dan balasan yang bertentangan dengannya mendapat fakta yang benar ditambahkan: huruf dalam sebuah kata (strawberry punya 3 r), desimal mana yang lebih besar (9,9 > 9,11), bilangan prima (391 = 17 × 23), hari dalam pekan dan jumlah hari antar tanggal. Model kecil (14B ke bawah, atau bernama seperti mini/nano/lite/7b) dan model mana pun dengan berpikir di Mati atau Rendah juga mendapat bantuan berpikir singkat, catatan langkah demi langkah untuk pertanyaan jebakan dan soal cerita, dan penyisiran bug: begitu pekerjaan yang mengubah kode selesai dan berfungsi, satu pertanyaan terfokus dengan kode di depannya ("untuk setiap fungsi, bandingkan apa kata komentar atau namanya dengan apa yang dilakukannya"). Memutar ulang permintaan nyata: 0 dari 3 menemukan bug tanpa kode ditampilkan, 3 dari 3 dengan kode.

<a id="good-ui-and-big-projects"></a>

## UI yang bagus dan proyek besar

- **UI yang bagus**: pada pesan apa pun tentang antarmuka pengguna (halaman, layar, formulir, dasbor, HUD game, di beberapa bahasa), prompt mengarahkan setiap AI ke panduan `good-ui`, yang dimuatnya dengan `find_guide`. Panduan itu mencakup tata letak dan skala spasi, tipografi, token warna dengan kontras yang terbaca dan tema gelap, tombol sungguhan dan input berlabel, fokus, keadaan memuat, kosong, dan error, aksesibilitas, ukuran dari ponsel hingga desktop, dan memeriksa hasilnya sebelum menyebutnya selesai.
- **Proyek besar**: panduan `big-projects` (mulai dengan `list_dir` kedalaman 2 dan README serta manifes, lalu cari alih-alih membaca semuanya) ditunjuk saat pesan tentang seluruh proyek. Alat file memfilter sendiri (`lib/scan.js`):
  - Dilewati: dependensi, output build, cache, lingkungan virtual, `.git`, apa pun di `.gitignore`, lockfile, file yang diminifikasi dan source map, biner, dan file di atas 1 MB.
  - `list_dir` menandainya (dan menerima `depth` 1 sampai 4 untuk pohon); `search_files` menyebut apa yang dilewatinya; `read_file` membaca file besar sebagian demi sebagian.
  - Untuk tetap melihat ke dalam salah satunya, berikan path-nya.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Di mana AI menaruh file baru: folder Comedy Harness dan papan drafnya

Dua tempat milik AI sendiri, keduanya di luar proyekmu (`lib/workfolders.js`, `public/scratchpad.js`):

- **Folder Comedy Harness** (`Documents\Comedy Harness`, atau folder di `COMEDY_OUTPUT_DIR`) adalah tempat file jadi disimpan saat obrolan tidak punya folder proyek. Ia punya satu subfolder per jenis file: `Images`, `Documents`, `Videos`, `Sounds`, `3D`, dan `Projects\<name>` untuk seluruh aplikasi. Setiap AI diberi tahu hal ini. File yang ditulis lepas di folder itu dipindahkan ke subfolder yang tepat menurut jenisnya (`.png` ke `Images`, `.docx` ke `Documents`…), folder bernama `images` atau `media\images` dilebur ke `Images`, dan folder yang dikarang AI di sana (`cheese-guide\index.html`) masuk ke `Projects`, sehingga folder itu tidak dipenuhi file nyasar.
- **Tangkapan Layar**: setiap gambar layar atau halaman web yang diambil AI disimpan di `Documents\Comedy Harness\Screenshots`, dinamai menurut alat, waktu, dan situsnya. Gambar tetap ada sampai kamu menghapusnya, juga saat chatnya dihapus.
- **Papan Draf** adalah folder pribadi untuk setiap obrolan (`scratch\<chat id>` di folder data) untuk draf, render uji, dan skrip sementara. AI menulis `scratchpad/draft.png`, dan aplikasi serta CLI mengubahnya menjadi path sebenarnya sebelum panggilan berjalan. Folder itu adalah folder yang diizinkan untuk obrolan itu, jadi tidak butuh persetujuan, dan hanya file jadi yang sampai kepadamu. `GET /api/scratch?sessionId=…` mendaftar isi papan draf sebuah obrolan, `POST /api/scratch/keep` (`sessionId`, `path`, opsional `workspace`) menyalin file ke folder proyek atau folder Comedy Harness (tidak pernah menimpa file yang sudah ada), dan `POST /api/scratch/clear` mengosongkannya. Tab File mendaftar papan draf sebuah obrolan dengan **Pertahankan**, **Buka Folder**, dan **Kosongkan Papan Draf**. Papan draf obrolan yang dihapus dibuang saat mulai begitu berumur sepekan.

<a id="the-reasoning-loop-and-its-trace"></a>

## Siklus penalaran dan jejaknya

Setiap model bekerja dalam siklus yang sama: berpikir, bertindak, melihat hasilnya, mengulang, lalu menjawab (`public/react.js`, `public/turnloop.js`).

- **Berpikir dan Mencari** adalah satu blok di chat: pikiran, pencarian web, dan halaman yang dibaca secara berurutan, tiap langkah dengan judul dan situs yang dipakai. Blok ini terbuka selama AI mengerjakannya dan tertutup saat jawaban dimulai; klik untuk membukanya lagi.
- **Jejak** di bawah jawaban menunjukkan seluruh jalannya, langkah demi langkah: apa yang dipikirkan AI, apa yang dilakukannya, apa hasilnya, dan berapa lama tiap bagiannya. **Salin** memberikannya sebagai teks, **Simpan** sebagai file `.jsonl`. Jejak dibaca dari chat itu sendiri, jadi chat lama juga punya.
- **Model yang tidak bisa memanggil alat** juga bekerja di mode Agen, Goal, dan Boost: model menulis satu keputusan setiap kali, dan Comedy Harness menjalankannya dengan izin dan pemeriksaan yang sama.
- **Langkahnya habis?** AI mendapat satu balasan terakhir untuk mengatakan apa yang sudah dan belum selesai, bukan berhenti diam-diam. Hal yang sama terjadi saat AI hanya mengulang panggilan yang tidak mengubah apa pun. Jika semua perubahan pada sebuah file gagal, jawabannya mengatakan itu, apa pun klaim modelnya.
- CLI: `/trace`, `/trace save [file]`, dan `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Menunggu dengan pengatur waktu

Saat AI menunggu sesuatu yang lama (build, rangkaian tes, unduhan), AI memasang pengatur waktu dan tidur, bukan memeriksa berulang kali (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **AI memperkirakan waktunya.** Pengatur waktu pertama adalah lama perintah yang sama sebelumnya, atau satu menit. Setelah itu AI mengikuti kemajuan yang ditampilkan program: lebih pendek jika lebih cepat dari perkiraan, lebih panjang jika lebih lambat, paling lama 30 menit.
- **AI bangun lebih awal** saat tugas selesai, saat teks yang ditunggu muncul, atau saat kamu mengirim pesan.
- Baris di atas kotak pesan menampilkan pengatur waktu, sisa waktu, dan kemajuannya, dengan **Bangunkan Sekarang**.

<a id="undo-the-ais-file-changes"></a>

## Urungkan perubahan file oleh AI

Sebelum `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit`, atau `package_app` mengubah file, salinan disimpan, per obrolan dan per pesan (`lib/checkpoints.js`, di `checkpoints/` di sebelah obrolan; dihapus bersama obrolan). Dengan snapshot seluruh ruang kerja (di bawah), perubahan yang dibuat perintah juga tercakup; tanpa Git di PC-mu tidak.

- **Tinggal minta**: suruh AI membatalkan pekerjaannya (“batalkan itu”, “kembalikan seperti semula”) dan AI melakukannya (`undo_changes`): giliran terakhir, seluruh chat, atau satu file, termasuk yang diubah oleh perintah. Pembatalan juga bisa dibatalkan. AI bertanya dulu jika itu akan menimpa sesuatu yang kamu ubah setelahnya (Turbo tidak pernah bertanya).
- **Tab File**: **Kembalikan** pada sebuah file mengembalikannya seperti sebelum obrolan ini mengubahnya (file yang dibuat obrolan dihapus); **Batalkan Semua Perubahan File** melakukannya untuk setiap file.
- **Perubahan Sejak Pesan Terakhirmu** (tab File, dengan snapshot seluruh ruang kerja aktif): setiap file yang diubah giliran terakhir di folder proyek, termasuk oleh perintah, masing-masing dengan diff-nya per bagian. **Kembalikan Bagian** mengembalikan satu bagian dan membiarkan sisanya; `/rewind` juga bisa membatalkannya.
- **Hasil Akhir**: saat sebuah giliran mengubah file di folder proyek, kartu di bawah balasan terakhirnya mendaftarkannya (ditambah, diubah, atau dihapus, baris yang ditambah dan dihapus; file yang diserahkan AI ditandai) dengan **Tinjau**, yang membuka tab File.
- **`/rewind`** (atau `Alt+Shift+Z`, atau **Putar Balik…** di menu judul) mendaftar pesan-pesanmu, yang terbaru lebih dulu, dengan file yang diubah AI di setiap giliran. Pesan yang kamu kirim saat AI bekerja juga ada di daftar. Setiap pesanmu juga punya tombol **Putar Balik** di obrolan. Pilih satu dan cara kembali:
  - **Kode dan Obrolan**: file kembali seperti sebelum pesan itu, dan obrolan kembali ke sana; pesanmu menunggu lagi di kotak. Yang digerakkan AI setelahnya ikut kembali: tugas latar belakang dan pembantu dihentikan, obrolan yang dimulainya masuk ke Baru Dihapus, dan yang dijadwalkan atau diingatnya seperti semula. Kamu ditanya dulu, dengan semuanya dalam daftar. Yang sudah terkirim, seperti push atau pull request, tetap ada, begitu juga commit Git.
  - **Hanya Kode**: file kembali; pesan tetap.
  - **Hanya Obrolan**: obrolan kembali ke pesan itu; file tetap seperti adanya.

  Apa yang datang setelah pesan itu disimpan sebagai cabang yang bisa kamu pindahi kembali (‹ ›, seperti setelah Edit dan Coba lagi). Mode kode mati untuk pesan yang setelahnya tidak ada file yang berubah. Pembatalan sebelumnya didaftar dengan **Urungkan Pembatalan Ini**. Klik kanan salah satu pesanmu → **Batalkan Perubahan File dari Sini…** sama dengan Hanya kode.
- **Mengedit atau mencoba lagi** pesan sebelumnya menanyakan apakah file juga dikembalikan, supaya jawaban baru mulai dari tempat jawaban lama mulai.
- File yang diubah belakangan oleh kamu atau sebuah perintah disebut namanya sebelum ditimpa. Keadaan sebelum pembatalan juga disimpan (“Sebelum pembatalan sebelumnya”), jadi pembatalan bisa dibatalkan. Tab File mengikuti: pembatalan mengeluarkan file dari daftarnya, dan membatalkan pembatalan itu mengembalikannya ke sana.
- CLI: `/rewind`, atau `comedy rewind [chat]`.
- **Snapshot seluruh ruang kerja** (`lib/snapshots.js`, aktif secara bawaan; `"workspaceSnapshots": false` di `settings.json` mematikannya; butuh Git di PATH). Aplikasi dan CLI menandai awal dan akhir setiap giliran, dan folder proyek di-snapshot sebelum dan sesudah setiap `run_command`. Apa yang diubah perintah dalam sebuah giliran lalu bergabung dengan salinan file giliran itu, sehingga **`/rewind` dan Kembalikan juga membatalkan apa yang diubah perintah**, bukan hanya apa yang dilakukan alat file. Snapshot adalah penyimpanan Git terpisah di folder data (`snapshots/`), tidak pernah di `.git` milik proyek sendiri, dan bekerja di folder yang bukan repositori Git. Mereka mengikuti `.gitignore` dan daftar lewati yang sama dengan alat file (dependensi, output build, biner), melewati file di atas 2 MB (256 KB untuk biner) dan menyimpan 80 giliran terakhir sebuah obrolan. Folder yang terlalu lambat di-snapshot (lebih dari 4 detik untuk satu perintah) hanya menyimpan tanda giliran.
  - `POST /api/snapshots/revert-hunk` mengembalikan satu hunk dari diff sebuah file (`ws`, `file`, `hunkIndex` atau `hunkHeader`, opsional `sessionId` dan `turn`) dan membiarkan sisa perubahan. Jika `hunkIndex` dan `hunkHeader` keduanya diberikan, hunk pada indeks itu harus masih memiliki header tersebut (file mungkin berubah sejak ditampilkan), atau tidak ada yang berubah.
  - `GET /api/snapshots/net?sessionId=…&turn=…` memberi diff bersih sebuah giliran: apa yang diubah seluruh giliran di folder, dari awal ke akhir, berapa pun langkah dan perintahnya. `&live=1` membandingkan awal giliran dengan folder seperti sekarang (tab File memakai ini).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Aplikasi dikirim siap pakai: update.bat dan installer

Setiap AI di Comedy Harness (model cloud dan lokal, mode Agen, Goal, dan Boost, agen pembantu, dan CLI terminal) menyelesaikan aplikasi yang dibangunnya dengan dua hal di folder aplikasi:

- **`update.bat`**, selalu bernama itu. Klik dua kali dan semuanya terbarui: ia menutup aplikasi bila sedang berjalan, mengambil kode terbaru dengan `git pull` (hanya di repositori git dengan cabang remote), memperbarui dependensi (npm, pip), membangun ulang aplikasi, membangun ulang installer, menyebut di mana letaknya, dan menunggu sebuah tombol. `update.bat nopause` melakukan hal yang sama tanpa menunggu.
- **`installer\<App>-Setup-<version>.exe`**, dibangun ulang oleh setiap proses `update.bat` dengan IExpress, yang merupakan bagian dari Windows (tidak ada yang perlu diunduh). Ia memasang untuk pengguna saat ini ke `%LOCALAPPDATA%\Programs\<App>`, dengan pintasan Start menu dan desktop serta entri di Settings > Apps untuk mencopotnya. Ia tidak ditandatangani kode, jadi Windows mungkin berkata "Windows protected your PC" pertama kali: More info > Run anyway.

Cara kerjanya:
- Aturan di `public/textrules.js` meminta setiap model melakukan ini. Di mode Rencana, rencana diakhiri dengan langkah itu; di mode Obrolan, balasan menyertakan `update.bat` atau menawarkan mode Agen.
- Alat `package_app` menulis keduanya dari templat yang teruji (`lib/ship.js`). Ia mengenali aplikasi web polos, Node, Electron, Python, .NET, Go, dan Rust. Keahlian `update-and-installer` (di `skills/`) berisi detail untuk setiap jenis aplikasi.
- `package_app` memeriksa apa yang diberikan kepadanya: path yang ditulis dari folder kerja (`pomo/index.html` untuk aplikasi di `pomo`) dikoreksi, path yang tidak ada ditolak dengan apa yang salah, dan baris komentar atau placeholder dibuang dari perintah.
- Pemeriksaan oleh harness, paling banyak sekali masing-masing per pesan:
  - Agen membuat aplikasi baru tetapi berhenti tanpa `update.bat` atau installer: ia mendapat satu lintasan lagi, dengan apa yang kurang.
  - Ia memanggil `package_app` tetapi tidak pernah menjalankan `update.bat`, jadi belum ada file setup: ia mendapat satu lintasan lagi untuk menjalankannya. Jika `update.bat` gagal, satu lintasan lagi untuk memperbaikinya.
  - Ia menjawab "buatkan aku aplikasi" dengan kode di obrolan, atau berkata ia membuat file, padahal tidak menulis satu pun (model lokal kecil melakukan ini): ia mendapat satu lintasan lagi dengan isi folder yang sebenarnya.
  - Jika lintasan tambahan tidak memperbaikinya, catatan di akhir balasan menyebut apa yang masih kurang, sehingga "Saya sudah membuat installer" tidak pernah berdiri saat tidak ada.
- Penjaga Unduhan melihat ke dalam skrip yang dijalankan sebuah perintah. Bila `update.bat` memasang paket atau menarik kode, menjalankannya bertanya dulu. File `.bat` dan `.cmd` selalu disimpan dengan akhir baris Windows, atau `cmd` salah membacanya.
- Bukan untuk edit kecil pada sesuatu yang bukan aplikasi, skrip sekali pakai, pustaka, atau saat kamu berkata "tanpa installer". Di macOS dan Linux skripnya adalah `update.sh`, dan tidak ada `.exe` setup.

<a id="live-events-and-the-chat-index"></a>

## Peristiwa langsung dan indeks obrolan

- **Aliran peristiwa langsung.** `GET /api/events` adalah aliran Server-Sent Events tentang apa yang dilakukan Comedy Harness, untuk setiap permukaan sekaligus (`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn`, dan `workspace.merged`. Seperti setiap panggilan `/api`, ia butuh header milik aplikasi sendiri, jadi bacalah dengan `fetch`. `?since=<seq>` (atau `Last-Event-ID`) memutar ulang apa yang terlewat dari 500 peristiwa terakhir, dan peristiwa `bus.gap` menyebut bila itu terlalu lama. `?types=tool.start,tool.end` dan `?sessionId=<chat>` mempersempitnya. Klien yang terlalu lambat mengikuti dilepas alih-alih menahan server. `GET /api/events/stats` menampilkan penghitung, pemantau folder, indeks obrolan, dan apakah snapshot aktif.
- **Pencarian obrolan.** Menemukan obrolan sebelumnya (`search_chats`, "apa yang kita kerjakan terakhir kali?") memakai indeks teks lengkap SQLite, `chat-index.sqlite` di folder data (`lib/chatindex.js`, `node:sqlite` bawaan Node). File obrolan tetap satu-satunya sumber kebenaran: indeks dibangun ulang darinya dan diperbarui beberapa detik setelah obrolan disimpan. Di tempat `node:sqlite` tidak tersedia, pencarian kembali ke indeks JSON yang lebih lama (`chat-index.json`).

---

← [Fitur](features.md) · [Semua halaman](README.md) · [Model dan penyedia](models.md) →
