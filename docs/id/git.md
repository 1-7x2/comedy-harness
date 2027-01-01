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

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Lingkungan, Git, dan GitHub

Di mana sebuah obrolan bekerja (folder lokal, Git worktree, SSH, atau WSL), dan alat Git dan GitHub: cabang, pull request, isu, Tindakan, dan Pemantauan PR.

**Daftar isi:** [Lingkungan: Lokal, Git Worktree, SSH, dan WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git dan GitHub: cabang, pull request, isu, Tindakan, dan Pemantauan PR](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [Cabang AI sendiri, tes, dan pull request](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Lingkungan: Lokal, Git Worktree, SSH, dan WSL

Tempat bernama tempat AI bekerja, masing-masing dengan variabel dan skrip penyiapannya sendiri (`lib/environments.js`, `lib/wsl.js`). Semuanya disimpan di `settings.json`.

- **Empat jenis.** **Lokal** (folder di PC-mu), **Git Worktree** (repositori Git, dengan cabang dasar dan awalan cabang, secara bawaan `comedy/`), **SSH** (host, pengguna, port, file kunci, dan folder jarak jauh, sama seperti folder SSH: `ssh://user@host/path`) dan **WSL** (sebuah distribusi dan folder Linux: `wsl://<distro>/path`). Di folder WSL, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files`, dan `run_command` berjalan di dalam distribusi lewat `wsl.exe`; alat lain butuh folder di Windows.
- **Ditemukan untukmu.** `discover` mendaftar alias host di `~/.ssh/config` (dan file yang di-`Include`-nya; hanya dibaca, tidak pernah diubah), distribusi WSL yang terpasang (`wsl --list --verbose`, tanpa milik Docker Desktop dan Rancher Desktop sendiri), serta cabang Git folder itu, cabang bawaan, dan remote-nya.
- **Variabel.** Pasangan `KEY=value` untuk sebuah lingkungan ikut serta saat folder obrolan adalah folder lingkungan itu: ke `run_command` di PC-mu, di WSL dan lewat SSH (di sana sebagai baris `export` di depan setiap perintah), ke server pratinjau, dan ke skrip penyiapannya. Nama harus berupa huruf, angka, dan `_`. Perintah di Sandbox tidak pernah menerimanya.
- **Skrip Penyiapan.** Setiap lingkungan bisa punya satu; ia berjalan di lingkungan itu (PowerShell di Windows, shell lewat SSH dan di WSL) dan berhenti setelah 5 menit. Tanpa skrip itu, `.comedy/setup.ps1`, `.comedy/setup.cmd`, atau `.comedy/setup.sh` di folder itulah yang dipakai.
- **Uji** memeriksa bahwa ia siap: folder ada (untuk worktree, repositori dengan setidaknya satu commit), atau `uname` dan `pwd` menjawab lewat SSH atau di WSL.
- Setiap lingkungan juga menyimpan pengaturan internet dan izin bawaan (keduanya "Sama Seperti Pengaturan" kecuali diubah). Keduanya disimpan bersamanya; izin bawaan menjadi izin obrolan saat kamu memilih lingkungan itu dengan **Pakai di Sini** (di bawah), dan jika tidak, izin obrolan itu sendiri dan Pengaturan yang menentukan apa yang boleh dilakukan AI.
- **Aman secara bawaan.** Mendaftar, menemukan, dan menguji tidak bertanya (kecuali di Selalu tanya); membuat, mengubah, atau menghapus lingkungan, menjalankan skrip penyiapannya, atau menambah folder bertanya lebih dulu, kecuali di Turbo. Pada preset Sandbox perintah tidak berjalan di folder SSH atau WSL, karena di sana perintah tidak bisa ditahan di dalam folder. Kalau image sebuah container belum ada di PC-mu, kamu ditanya sebelum diunduh, juga di Turbo.
- **Folder Tambahan.** `manage_environment` dengan `add_dir` menambahkan folder ke obrolan, seperti **+ → Tambah Folder**: AI boleh membacanya tanpa bertanya setiap kali (menulis di sana tetap bertanya).
- **Lebih banyak folder dalam satu lingkungan.** Lingkungan Lokal atau Git Worktree bisa menyimpan hingga 20 folder lagi selain folder utamanya (**Folder Lainnya → Tambah Folder** saat mengeditnya, atau `folders` di `manage_environment`). **Pakai di Sini** menambahkan semuanya ke obrolan, sama seperti **+ → Tambah Folder**.
- **Sematan.** **Sematkan** pada kartu sebuah lingkungan menahannya di paling atas daftar Lingkungan (dan `manage_environment list`), ditandai dengan pin. Mengeditnya mempertahankan sematan; **Lepas Sematan** menghapusnya.
- **Di aplikasi:** tombol **Lingkungan** di bilah samping, chip **Lingkungan** di kotak pesan (menampilkan lingkungan obrolan, dan `+n` untuk folder tambahan), **Lingkungan…** di menu folder, menu checkout, dan menu judul (klik kanan judul obrolan atau chip folder), atau `/env`. **Pakai di Sini** menerapkan satu lingkungan ke obrolan: foldernya menjadi folder kerja obrolan, lingkungan Git Worktree mengatur mode checkout Git Worktree (yang lain Checkout Lokal), dan izin bawaan selain "Sama Seperti Pengaturan" menjadi izin obrolan.
- **Juga:** minta AI ("tambahkan lingkungan WSL untuk Ubuntu di ~/app"), yang memakai `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). CLI terminal: `comedy env` mendaftarkannya, `comedy env discover`, `comedy env test <name or id>`, dan `/env` (`/env discover`) di REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git dan GitHub: cabang, pull request, isu, Tindakan, dan Pemantauan PR

Kotak Git di panel File dan jendela GitHub (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Apa pun yang mengubah GitHub, melakukan push, atau membuang pekerjaan akan bertanya lebih dulu.

- **GitHub CLI (`gh`) secara bawaan, opsional di Pengaturan.** Secara bawaan (**Gunakan GitHub CLI (gh) secara bawaan** di **Pengaturan → Model & Kunci**), Comedy Harness mengautentikasi alat GitHub (`gh auth token`, disimpan di memori dan tidak pernah diperlihatkan ke halaman) serta `git push` / `git pull` / `git clone` HTTPS GitHub (lewat `gh auth git-credential`, termasuk perintah yang dijalankan AI di `run_command`) melalui GitHub CLI. Ia mendeteksi `gh` bahkan di folder pemasangan standar Windows sebelum shell dimulai ulang. Jika `gh` belum terpasang atau belum masuk, Comedy Harness menampilkan tutorial penyiapan khusus OS yang bisa disalin (di Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git`, dan `auth status`). GitHub CLI bersifat opsional: matikan di **Pengaturan → Model & Kunci** atau di jendela GitHub untuk memakai personal access token (dienkripsi di PC-mu), `GITHUB_TOKEN` / `GH_TOKEN`, atau kredensial Git sendiri.
- **Cabang.** Pengalih cabang beralih (cabang yang hanya ada di `origin` di-checkout untuk mengikutinya), membuat, menghapus (menghapus paksa pekerjaan yang belum digabung bertanya lagi), dan menggabungkan cabang bawaan terbaru dari `origin` ke cabang saat ini.
- **Stage Semua** dan **Batalkan Semua Stage** di samping kedua daftar (file yang sedang konflik penggabungan tidak diikutkan), dan Ctrl+Enter di pesan langsung meng-commit. Selama Git bekerja tombolnya menunggu, jadi klik kedua tidak pernah membuat commit ganda.
- **Daftar Stash**: simpan (termasuk file yang belum dilacak), lihat isinya per file, **Terapkan** (kembalikan perubahan dan simpan stash-nya), pop, dan drop. Menu cabang di kotak pesan punya pencarian dan **Semua Cabang…**.
- **Konflik Penggabungan**: sebuah bilah mendaftar file yang berkonflik, dengan **Minta AI Menyelesaikan** (pertahankan maksud kedua sisi, hapus penanda, stage file-nya) dan **Batalkan Penggabungan**.
- **Catatan tinjauan di diff.** Tinggalkan catatan di baris mana pun pada diff sebuah file ("Apa yang harus AI ubah di baris ini?"); **Kirim ke AI** mengirim semuanya sebagai satu tinjauan atas perubahanmu yang belum di-commit.
- **Jendela GitHub, empat tab:**
  - **Pull Request**: daftar, cari, dan filter (milikku, diminta meninjau), buat, checkout; detail dengan pemeriksaan, komentar, tinjauan, dan utas tinjauan (selesaikan); gabungkan (squash, merge, atau rebase), gabung otomatis, draf ↔ siap, setujui, minta perubahan atau beri komentar, komentar pada baris tunggal.
  - **Isu**: daftar, baca, buat, beri komentar, tutup, dan buka kembali.
  - **Tindakan**: workflow run beserta job dan langkah yang gagal, log job (atau **Minta AI Perbaiki** dengan log terlampir), **Jalankan Ulang Tugas Gagal**.
  - **Repositori**: repositorimu, bisa dicari, dan **Kloning** (opsional ditambahkan sebagai proyek).
- **Yang bisa dilakukan AI di sana tanpa clone:** membaca file, kode, dan commit sebuah repositori (`github_code`), melihat, menulis, dan menerbitkan rilis (`github_releases`), melihat apa yang menunggumu (`github_inbox`), serta membuat atau mem-fork repositori. `forge_code`, `forge_releases`, dan `forge_inbox` melakukan hal yang sama di GitLab, Gitea, Forgejo, dan Codeberg. Di Mode Rencana, AI hanya melihat.
- **Pil PR.** Saat cabang obrolan punya pull request, bilah atas menampilkan pil langsung: `#number`, titik status (pemeriksaan lolos, gagal, atau berjalan, merged, ditutup) dan, saat pull request dipantau, sebuah mata (atau petir saat Perbaikan otomatis CI aktif). Arahkan kursor untuk judul dan statusnya; klik untuk membuka pull request itu di jendela GitHub. Pil ini mengikuti perpindahan cabang, dan tidak ditampilkan untuk folder SSH atau WSL atau di jendela sempit.
- **Pemantauan PR.** Di detail sebuah pull request, **Pantau PR** memeriksanya setiap menit selama Comedy Harness berjalan (satu pull request yang dipantau per obrolan); `/autofix-pr [number]` memulainya dengan Perbaikan otomatis CI aktif. Saat pemeriksaan gagal, komentar tinjauan baru masuk, cabang mendapat konflik penggabungan, semua pemeriksaan lolos, atau pull request digabung atau ditutup, pemantauan mencatatnya dan aplikasi desktop menampilkan notifikasi. Selama pemantauan aktif, aplikasi mengambil peristiwa ini setiap 15 detik. Pull request yang digabung atau ditutup mengakhiri pemantauan, begitu juga menghapus obrolan.
  - **Perbaikan Otomatis CI**: saat pemeriksaan gagal, komentar tinjauan masuk, atau konflik muncul, aplikasi mengirim prompt perbaikan ke obrolan yang dipantau dengan sendirinya (diantrekan jika balasan masih berjalan): pemeriksaan yang gagal beserta bagian akhir log job yang gagal, komentar tinjauan yang belum selesai beserta file dan barisnya, atau konflik yang harus diselesaikan, dan AI memperbaiki, menguji, commit, dan push. Tanpa Perbaikan otomatis, peristiwa itu hanya pemberitahuan. AI juga bisa membaca pemantauan dengan `github_watch_pr` (`status`) dan mengikuti panduan `autofix-pr`.
  - **Arsip Otomatis**: saat pull request digabung atau ditutup, sematan obrolan dilepas dan obrolan ditandai terarsip (untuk sekarang ia tetap ada di bilah samping; belum ada tampilan arsip).
- **Alat AI**, untuk setiap model:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, dengan `auto_fix` dan `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  Repositorinya adalah `origin` milik folder itu (atau `repository: "owner/repo"`). Membaca tidak pernah bertanya (kecuali di Selalu tanya). Apa pun yang mengubah GitHub, kloning, atau pemantauan dengan `auto_fix` bertanya lebih dulu, kecuali di Turbo. Panduan `git-github` menjelaskannya.
- **CLI terminal:** `comedy pr` (pull request terbuka; `comedy pr closed` atau `all`), `comedy pr status`, `comedy pr <number>`; di REPL `/pr`, `/branch` (daftar, atau `/branch <name>` untuk berpindah) dan `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## Cabang AI sendiri, tes, dan pull request

Comedy Harness menegakkan aturan ini untuk setiap model lewat kode, di aplikasi dan CLI (`lib/gitflow.js`, `lib/testgate.js`):

- **Tidak Pernah di main.** Sebelum perubahan pertama AI di repositori yang sedang di cabang utamanya, AI mendapat cabang baru, dinamai dari permintaanmu dengan gaya cabangmu yang lain. Perubahan yang belum di-commit ikut terbawa. Jika cabang lain sedang aktif, AI tetap di situ. Katakan “kerjakan langsung di main” dan AI mengubah file di sana dalam obrolan ini sampai kamu meminta cabang; “commit ke main” hanya berlaku untuk pesan itu. Atau matikan aturannya di **Pengaturan → Umum**.
- **Ganti namanya kapan saja.** Cabang terlihat di kotak pesan: klik untuk mengganti namanya atau berpindah ke cabang lain. Sebelum push atau pull request, AI sendiri harus memberinya nama yang cocok (`rename_branch`).
- **Semua tes dulu.** `git commit` dan pull request menunggu sampai seluruh rangkaian tes (`npm test`, `pytest`, `cargo test`…) lulus dengan isi yang persis ini. Satu file tes saja, atau tes yang dijalankan sebelum perubahan terakhir, tidak dihitung. Jika gagal karena sebab lain, AI bertanya kepadamu, dan “tetap commit” meloloskannya.
- **Lalu AI bertanya.** Setelah pekerjaan yang mengubah repositori dengan remote: buka pull request, commit saja, atau nanti.
- **Lalu AI menunggu CI.** Setelah push, pull request, atau penggabungan, AI menunggu pemeriksaannya sebelum selesai, tanpa diminta, di GitHub, GitLab, dan Gitea. Baris di atas kotak pesan menunjukkan berapa yang selesai; **Berhenti Menunggu**, pesan darimu, atau "jangan tunggu CI" mengakhiri penantian, begitu juga satu jam. Pemeriksaan yang gagal datang bersama akhir log-nya. Kalau pemeriksaan dihentikan tanpa kesalahan, misalnya karena mesin macOS tidak pernah datang, AI melihat penyebabnya dan menjalankannya lagi satu kali. Kalau berhenti lagi, atau dihentikan oleh seseorang, jawabannya mengatakan mengapa tidak ada hasil, apa yang sudah dilakukan AI, dan apa yang bisa kamu lakukan. Proyek tanpa CI tidak ditunggu (`lib/ciwait.js`, `public/ciresult.js`).

Commit dan push milikmu sendiri tidak pernah ditahan.

---

← [Plugin tersembunyi](plugins.md) · [Semua halaman](README.md) · [Izin dan keamanan](permissions.md) →
