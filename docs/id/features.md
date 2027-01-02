<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Fitur

Semua yang dilakukan Comedy Harness, sekilas, ditambah cara kerja obrolan, draf, dokumen, dan catatan Obsidian. Halaman lain berisi detailnya.

**Daftar isi:** [Apa yang dilakukannya](#what-it-does) · [Setiap obrolan berdiri sendiri](#every-conversation-is-its-own) · [Mencabangkan obrolan, dan mode fokus](#fork-a-chat-and-focus-mode) · [Personalisasi](#personalization) · [Memori](#memory) · [Membaca dokumen dan notebook](#reading-documents-and-notebooks) · [Catatan Obsidian](#obsidian-notes) · [Pintasan](#shortcuts)

<a id="what-it-does"></a>

## Apa yang dilakukannya

| Area | Fitur |
|---|---|
| Proyek & Ruang Kerja | Pohon **Proyek** dengan obrolan di dalamnya, tambah/filter cepat, **Tanpa Proyek** di bagian bawah menu folder (benar-benar tanpa apa pun: tanpa folder, tanpa path, ikon folder bercoret; obrolannya ada di bawah **Obrolan**, agen tidak punya file proyek dan tidak bisa menjalankan perintah, dan hanya membaca atau menulis file yang kamu sebut dengan path lengkapnya, sambil bertanya dulu), aturan & izin per proyek, kembali dan maju di antara obrolan yang tadi dibuka, **Mode Checkout** (**Checkout Lokal**, **Git Worktree**, **Git Branch**), **Buka IDE** sekali klik (Antigravity, VS Code, File Explorer), **Cabangkan Obrolan** (`/fork`, tombol **Cabangkan** di pesanmu, klik kanan sebuah pesan → **Cabangkan Obrolan dari Sini**, atau menu judul: salinan sampai titik itu, obrolan aslinya tetap seperti semula), **Mode Fokus** (`/focus`, tombol di bilah atas, atau `Alt+Shift+F`), **Lingkungan** (**Lokal**, **Git Worktree**, **SSH**, **WSL**; host dari `~/.ssh/config` dan distribusi WSL yang terpasang ditemukan untukmu; masing-masing dengan variabel dan skrip penyiapannya sendiri; dibuka dari tombol **Lingkungan** di bilah samping, chip Lingkungan di kotak pesan, menu folder, checkout, dan judul, atau `/env`; lihat [Lingkungan](git.md#environments-local-git-worktree-ssh-and-wsl)), dan **folder tambahan** untuk sebuah obrolan (**+ → Tambah Folder**, `/add-dir`, atau `add_dir` dari `manage_environment` milik AI) |
| Git & GitHub | Kotak Git di panel File: **pengalih cabang** (beralih, membuat, menghapus, menggabungkan cabang bawaan ke dalamnya), **stash**, **bilah konflik penggabungan** (Minta AI menyelesaikan, Batalkan penggabungan), **catatan tinjauan di baris diff** yang dikirim ke AI sebagai satu tinjauan. **Jendela GitHub, 4 tab**: Pull request (pemeriksaan, tinjauan, utas tinjauan, penggabungan, gabung otomatis, draf/siap), Isu, Tindakan (log job, jalankan ulang job yang gagal), Repositori (cari, clone). Memakai **GitHub CLI (`gh`) secara bawaan** untuk alat GitHub maupun `git push`/`pull` (dengan tutorial penyiapan langkah demi langkah bawaan saat `gh` belum disiapkan; opsional di **Pengaturan → Model & Kunci** untuk beralih ke token di Pengaturan, `GITHUB_TOKEN`, atau kredensial Git sendiri). **Pil PR** langsung di bilah atas (pull request cabang ini dengan titik status dan tanda pantau / perbaikan otomatis; klik untuk membuka PR itu di jendela GitHub). **Pemantauan PR** dengan sakelar **Perbaikan Otomatis CI** (prompt perbaikan beserta log yang gagal masuk ke obrolan dengan sendirinya) dan **Arsip Otomatis** (lihat [Git dan GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Izin di dekat obrolan | **Popover perisai 🛡️ langsung di bilah kotak pesan** (tidak perlu menggali Pengaturan): ganti preset (**Turbo**, **Ruang Kerja**, **Baca Otomatis**, **Tanya**, **Sandbox**), nyalakan/matikan **Penjaga Unduhan (selalu bertanya sebelum mengunduh)**, kebijakan file eksternal, daftar izin domain internet/browser, dan pengecualian per proyek |
| Sakelar & kotak centang | Setiap sakelar dan kotak centang bertanya sebelum berubah, jadi klik yang tidak sengaja tidak mengubah apa pun: di aplikasi, penyiapan, dan pencopot pemasangan. Centang yang hanya memilih isi daftar tidak ditanyakan |
| Kustomisasi & REA | Modal **Kustomisasi** terpadu dengan **Keahlian Markdown** (`SKILL.md` di `skills/`, `.agents/skills`, `.comedy/skills`, dan `~/.agents/skills`), **Keahlian Prompt Slash**, **Aturan Ruang Kerja & Kustom**, **Server MCP** (dijalankan dan terhubung: ditambahkan di sini, oleh AI dengan persetujuanmu, atau dari `.mcp.json` sebuah proyek setelah kamu mengizinkannya; lihat di bawah), **REA** (Reverse Engineer Anything) bawaan: semua alatnya, untuk setiap AI, dan **CodeGraph** bawaan: peta kode proyek yang bisa dicari AI dalam satu langkah, diindeks saat kamu memintanya (lihat di bawah) |
| Panel Bantu (6 Tab) | **Tugas** (rencana agen dengan cincin progres dan linimasa langkah: langkah yang sedang dikerjakan berputar sampai selesai, yang dilewati mendapat tanda silang; plus **Alat**, semua yang bisa dipakai AI di obrolan ini, dan setiap panduan yang bisa dipakai AI dan mana yang sedang dipakainya; AI memuatnya sendiri), **Artefak** (Markdown / pratinjau sandbox HTML / Mermaid), **Agen** (apa yang dikerjakan setiap pembantu, secara langsung), **Terminal** (yang sedang dan pernah berjalan di obrolan ini, masing-masing dengan hasil, lamanya, dan tombol untuk menghentikan, dan di sebelahnya terminalmu sendiri; lihat [Tugas latar belakang](tools.md#background-tasks-what-runs-and-ran-in-a-chat)), **File** (perubahan terlacak `+add/-del` + `git status` langsung), dan **Browser** (browser sungguhan dengan tab yang kamu pakai bersama AI, tampil langsung di panel pada aplikasi desktop: bilah alamat, kembali/maju/muat ulang, izin AI per situs, tampilan baca, serta strip dev-server dan viewport di bawah bilah alamat; lihat [tab Browser](tools.md#the-browser-tab-shared-with-the-ai)) |
| Alat Agen & Browser | `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `move_file`, `copy_file`, `delete_file`, `rename_symbol`, `batch_tools`, `run_command` (server atau aplikasi yang terus berjalan dipindahkan ke latar belakang begitu aktif, beserta alamatnya, supaya agen bisa membuka dan memeriksanya), `manage_task`, `read_tasks`, `package_app` (`update.bat` dan installer setup untuk aplikasi yang dibangunnya, lihat di bawah), `create_artifact`, `edit_document`, `create_pdf`, `edit_image`, `edit_media`, `read_database`, `http_request`, `ask_secret`, `find_tool` dan `find_guide` (memuat lebih banyak alat dan panduan saat dibutuhkan; `use_skill` adalah nama lamanya), `create_skill`, alat `rea_*` milik REA, `mcp_codegraph_explore` milik CodeGraph, alat `mcp_<server>_*` milik server MCP lain dan `manage_mcp` (menambah dan menghubungkan server MCP), `schedule_task`, `manage_automations`, `web_search`, `web_fetch`, **`web_interact`** (tab, snapshot halaman dengan ref elemen, klik/ketik/pilih/centang/tekan berdasarkan ref, tunggu, tangkapan layar, teks halaman, log konsol dan jaringan, dialog: di tab Browser yang kamu lihat, dan tangkapan layar dikirim ke model yang bisa melihat gambar), `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos` milik GitHub, `manage_environment`, dev server proyek dengan `preview_server`, loop sesi `cron_create` / `cron_list` / `cron_delete`, serta `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (lihat [Pratinjau dev-server](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Balasan yang bisa dipakai | Setiap model bisa menaruh antarmuka sungguhan di pesannya: peringkat dengan gambar dan lencana, tab, kolom, kartu, karusel, tabel yang bisa diurutkan, grafik, slider dengan hasil langsung, kuis, pilihan, dan formulir yang membalas. Minta melihat sesuatu ("tunjukkan katak pakai topi") dan ia mencari gambar asli di web yang cocok, masing-masing dengan halaman asalnya (lihat [Balasan dengan antarmuka dan gambar dari web](tools.md#replies-with-interface-and-web-pictures)) |
| Computer use & Media | **Computer use** untuk setiap AI: `computer` melihat layarmu, mengklik, mengetik, dan berpindah jendela di bawah bilah dengan **Jeda**, **Ambil Alih**, dan **Hentikan** (Esc), memeriksa UI dengan `zoom` dan `measure` yang presisi hingga piksel, dan memintamu memasukkan kata sandi dan CAPTCHA. **Studio media**: `create_image` (SVG atau HTML ke PNG, `.svg` sungguhan, atau `.ico` Windows), `create_sound` (48 efek, sekitar 190 instrumen yang dimodelkan dari fisikanya, langkah kaki dan benturan di 32 material, ruangan dan speaker sungguhan, lagu, kalimat yang diucapkan, atau modul suara untuk aplikasi) dan `create_video` (canvas atau HTML ke MP4, WebM, atau GIF dengan soundtrack; film dari bidikan 2D dan 3D dengan 75 transisi, 24 efek, dan kamera yang bisa berguncang, mengorbit, dan mengikuti), plus `create_3d` (adegan Three.js sebagai gambar, video, atau model `.glb`/`.stl`/`.obj`), ditampilkan, diputar, dan bisa diputar-putar di obrolan. Lihat [Computer use](tools.md#computer-use-the-ai-works-on-your-windows-desktop) dan [Studio media](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Mode | **Mode Agen**, **Mode Goal** (`/goal`, loop verifikasi otomatis), **Mode Boost** (`/boost`, ketelitian arsitektural yang mendalam), **Mode Rencana** (hanya-baca + `submit_plan`), dan **Mode Obrolan** (hanya mengobrol + alat web) |
| Sebutan | **Sebutan `@`** untuk `@file`, `@folder/`, `@image`, `@artifact:<name>`, `@note:<name>`, `@skill:<name>`, `@rule:<name>`, `@terminal`, dan `@chat:<name>`. Setiap grup menampilkan jumlahnya, dan **Tampilkan lagi** memunculkan sisanya |
| Format teks | Balasan bisa **tebal**, *miring*, ~~dicoret~~, bergaris bawah, disorot, <small>kecil</small>, atau berwarna, dengan H<sub>2</sub>O dan x<sup>2</sup>, tabel, daftar tugas, kotak, rumus, diagram, catatan kaki, spoiler, dan daftar definisi. Sama di aplikasi, di chat yang diekspor, dan semirip mungkin di terminal |
| Permainan & kalkulator | **Catur** melawan model obrolan (`/chess`), dengan ulasan permainan yang menilai setiap langkah dari Brilian sampai Blunder, menjelaskan alasannya, dan menggambar evaluasinya sebagai grafik yang bisa diklik. **Block Cascade**, permainan balok jatuh, sambil menunggu (**Main Block Cascade** di samping Hentikan, atau `/block-cascade`). **Kalkulator** yang tepat (`/calc`) dan dipakai semua model: hitungan yang bisa dikerjakannya tidak pernah dicari di web. |
| CLI terminal | Tertanam di aplikasi (tombol `>_` atau `/cli`), atau `comedy` di terminal: REPL interaktif + perintah non-interaktif `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>` (tinjauan pertama dengan REA), `mcp` (server MCP; `mcp connect <name>`), `codegraph [index|rebuild]` (indeks kode folder), `doctor` (pemeriksaan penyiapan), `env [list|discover|test <name>]` (Lingkungan), `pr [list|status|<number>]` (pull request), dan `serve`, dengan aturan konfirmasi Penjaga Unduhan yang sama |
| Nada internet | Memahami tag nada seperti `/s` (sarkasme), `/j` (bercanda), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` dan slang umum (ngl, fr, lowkey, no cap, 💀). Tag tampil sebagai petunjuk di pesanmu; switch shell seperti `del /s /q` dibiarkan apa adanya. `/j` dan `/hj` juga menyalakan pembantu lelucon dan plesetan (lihat [Plugin tersembunyi](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| Dari Ollama & Cloud | Model lokal, slider panjang konteks (`num_ctx`), upaya berpikir, lampiran gambar, lampiran suara yang diukur untuk setiap model, ekstraksi PDF / Word / PowerPoint / Excel / teks, seret-dan-lepas & tempel, pengelolaan model lokal, plus 36 penyedia cloud |
| Kerja Tim & Otomatisasi | Kerja tim selalu aktif di mode Agen, Goal, dan Boost: pembantu (`delegate_task`; pembantu yang dibagikan bersamaan bekerja pada saat yang sama), **agen pembantu buatanmu sendiri** (file Markdown dengan alat, model, dan instruksinya sendiri), pembantu bisa bekerja di **salinan Git-nya sendiri** pada sebuah cabang, dan pembantu peninjau membaca serta menjalankan file yang diubah sebelum agen selesai. Tidak ada yang perlu dinyalakan. **Otomatisasi** (`Automations` + `schedule_task`): setiap beberapa menit, harian, sekali pada tanggal dan jam tertentu, atau jadwal cron, dijalankan oleh server Comedy Harness sehingga tetap berjalan walau halamannya ditutup (lihat di bawah). **Loop sesi** (`/loop` atau `cron_create`): prompt yang sama lagi di obrolan ini setiap beberapa menit selama aplikasi terbuka. [Memori](#memory) dari satu obrolan ke obrolan berikutnya, dan lencana Keyakinan |
| Catatan Obsidian | Hubungkan vault-mu sekali (**Pengaturan → Obsidian**, atau per proyek). Lalu minta dengan kata-kata biasa atau dengan `/note`: membuat, menambah, memperbaiki, mengganti nama, memindahkan, menghapus, membaca, mencari, dan menghubungkan catatan, serta menampilkan daftar folder, dalam Markdown Obsidian asli. Berfungsi juga dengan model lokal kecil (lihat di bawah) |
| Tanpa login | **⇅ Impor / Ekspor**: satu/semua obrolan ke `.json` (kunci API tidak pernah diekspor), digabungkan saat impor, ekspor Markdown untuk satu obrolan. Yang diekspor sebagai HTML atau Markdown, jejak penalaran, dan permainan catur juga bisa diimpor. **Ekspor Semua** dan **Impor Semua** di bilah atas memindahkan semuanya sekaligus: pengaturan, memori, obrolan, file, dan kalau mau catatan Obsidian serta kunci API yang dikunci |

<a id="every-conversation-is-its-own"></a>

## Setiap obrolan berdiri sendiri

- **Model**: memilih model hanya mengubah obrolan yang sedang kamu buka. Obrolan lain tetap memakai modelnya sendiri, dan obrolan baru dimulai dengan model bawaan. Untuk mengganti model bawaan, buka menu model dan tekan **Pakai yang ini** di bawah *Obrolan baru*.
- **Yang kamu ketik**: setiap obrolan menyimpan teks dan lampirannya sendiri yang belum terkirim. Pindah obrolan dan kotak pesan menampilkan draf obrolan itu, atau kosong. Draf tetap ada setelah dimuat ulang; lampiran bertahan sampai aplikasi ditutup. Mengedit pesan lama menyimpan drafmu sementara dan mengembalikannya sesudahnya.
- **Obrolan Baru** dimulai dari awal: model bawaan, mode Agen, dan izin proyek. Hanya folder proyek yang diambil dari obrolan yang sedang kamu buka.
- **Tombol +** membuka menu: **Tambah File atau Foto** (pemilih file, seperti sebelumnya) dan **Tambah Folder**. Folder ikut terkirim bersama pesanmu sebagai daftar isinya, sedalam tiga tingkat, dengan folder hasil generate dan file besar ditandai alih-alih dicantumkan. AI boleh membaca file di folder yang kamu tambahkan tanpa bertanya setiap kali (menulis di sana tetap bertanya). Folder juga bisa dijatuhkan atau ditempel ke obrolan. PDF hasil pindaian dibaca halaman demi halaman (sampai 30 halaman, dan model yang bisa melihat gambar juga mendapat 8 halaman pertama; di Linux perlu `poppler-utils`), dan teks lebih dari 120.000 huruf dipotong, yang disebutkan di chip-nya.

<a id="fork-a-chat-and-focus-mode"></a>

## Mencabangkan obrolan, dan mode fokus

- **Cabangkan Obrolan**: `/fork` (seluruh obrolan), tombol **Cabangkan** di pesanmu, klik kanan sebuah pesan → **Cabangkan Obrolan dari Sini**, atau **Cabangkan Obrolan** di menu judul (klik kanan judul obrolan atau chip folder). Obrolan baru yang dinamai seperti obrolan lama dengan tambahan "(cabang)" akan terbuka, berisi pesan sampai titik itu (dari sebuah pesan: sampai akhir gilirannya) dan pengaturan obrolan: folder, lingkungan, mode checkout, model, mode, berpikir, izin, dan folder tambahan. Obrolan aslinya tetap seperti semula.
- **Mode Fokus**: `/focus`, tombol di bilah atas, atau `Alt+Shift+F`. Hanya obrolan dan kotak pesan: bilah samping, panel samping, tombol kembali, maju, cari, dan panel, pengukur konteks, dan pil PR menyingkir; judul obrolan dan tombol Fokus tetap ada. Aplikasi mengingat pilihan ini setelah dimulai ulang.

<a id="personalization"></a>

## Personalisasi

**Personalisasi** di bilah samping menentukan cara AI menulis kepadamu dan siapa kamu baginya.

- **Gaya dan Nada Dasar**: tujuh yang bawaan, atau milikmu sendiri dengan **Tambah Nada Buatanmu…**: sebuah nama, seperti "Blak-blakan", dan bagaimana bunyinya kalau kamu mau menjelaskan lebih.
- **Kehangatan**, **Antusiasme**, **Emoji**, **Judul dan Daftar**, dan **Jawaban Visual** menaikkan atau menurunkan satu hal.
- **Instruksi Kustom**, **Nama Panggilan**, **Kata Ganti**, **Pekerjaan**, dan **Lebih Lanjut Tentang Kamu**. Saat sebuah model menulis tentangmu, ia memakai nama panggilanmu dan they/them, sampai kamu mau yang lain: cukup "panggil aku Rafi" atau "my pronouns are she/her" di obrolan mana pun.

Ini bagian dari prompt sistem setiap model (`public/personalization.js`), dengan pengingat singkat di samping pesan terbarumu, jadi obrolan panjang tidak melunturkannya dan pemadatan tidak menghilangkan apa pun. Di terminal, `comedy personalization` dan `/about-me` melakukan hal yang sama.

Dengan **Mode Respons Ekstra**, sakelar tepat di bawah **Pakai di Obrolan**, model sungguhan menjawab semuanya, juga yang biasanya dijawab Comedy Harness sendiri: dadu, koin, hitungan, warna dan teks sebuah gambar, `/joke`. Comedy Harness tetap melempar dadu dan menghitung; model menulis jawaban di sekitar hasilnya, dan jawaban tanpa hasil yang tepat ditulis ulang. Sedikit lebih lama dan memakai token. Di terminal: `comedy personalization extra on`.

<a id="memory"></a>

## Memori

Yang disimpan dari satu obrolan ke obrolan berikutnya ada di tiga tempat terpisah, jadi kamu dan AI selalu bisa membedakan kata-katamu sendiri dari sesuatu yang ditangkapnya. **Memori** di bilah samping punya satu tab untuk masing-masing, dengan sakelar **Pakai di Obrolan** sendiri: kalau dimatikan, isinya tetap di PC-mu, tapi tidak ada obrolan yang menerimanya dan tidak ada yang ditambahkan.

| Memori | Isinya | Siapa yang menulisnya |
| --- | --- | --- |
| **Ringkasan Memori** | Siapa kamu, dalam satu halaman: tentang kamu, pekerjaan dan proyek, yang kamu minati, jawaban yang kamu suka, yang sedang terjadi | Setiap pesan yang mengatakan sesuatu yang bertahan tentangmu mengubahnya, satu baris demi satu baris (`public/memorysummary.js`). Yang kamu tulis di sana, atau kamu minta AI ingat, tetap kata demi kata. |
| **Dari Obrolan** | Hal-hal kecil: selera, orang, kebiasaan, tanggal | Dipelajari dari yang kamu katakan di obrolanmu, dan dirapikan sendiri. Yang terus muncul pindah ke Ringkasan Memori. Setiap obrolan mendapatkannya, dan tetap ada saat kamu menghapus obrolan asalnya. Matikan **Selalu Sertakan** pada sebuah memori, dan memori itu hanya dipakai saat cocok serta ikut hilang bersama obrolannya. |
| **Memori Proyek** | Catatan tentang satu folder atau repositori Git: keputusan, cara kerja, letak berbagai hal, pelajaran | AI saat bekerja di sana (`project_memory`), dan kamu. Semua worktree sebuah repositori memakainya bersama. Bentuknya file Markdown di folder data, bukan di repositorimu. |

Yang dikatakan di sebuah obrolan tetap ada di konteks obrolan itu sendiri, yang tetap bekerja walau ketiganya dimatikan.

- **Tanya saja.** "Apa yang kamu ingat tentangku?", "Apa kamu memakai sesuatu dari obrolan lain?" atau "Lupakan bahwa aku pakai yarn" bisa dipakai di obrolan mana pun.
- **Bilang saja.** Di bawah ringkasan kamu bisa menulis "Aku pindah ke Osaka" atau "Lupakan kucingku". Setiap perubahan dicocokkan dengan kata-katamu, dan **Urungkan** membatalkannya.
- **Tanyakan Kabarnya**: saat obrolan baru dimulai dengan sapaan, AI mungkin menanyakan sesuatu yang sedang terjadi, sekali untuk setiap hal.
- **Riwayat** mendaftar apa yang ditambahkan, diubah, dan dihapus dalam 30 hari terakhir, dan oleh siapa. **Kembalikan** membatalkan perubahan atau penghapusan.
- **Belajar dari Obrolan** (`lib/learnmemory.js`) hanya membaca kata-katamu sendiri, saat tidak ada yang berjalan, dengan model obrolanmu. Yang tampak seperti kata sandi, kunci, atau token tidak pernah disimpan.
- **Candaan tidak ikut masuk** (`public/joking.js`). Yang ditandai sebagai candaan atau sarkasme (“jk”, `/s`, `/j`, “cuma bercanda”, dalam sepuluh bahasa) tidak pernah menjadi memori. Untuk sisanya, model obrolanmu ditanya sekali lagi apakah kamu serius. Kalau kamu menulis “jk” tepat setelah sebuah pesan, yang ditambahkan pesan itu ditarik kembali.
- **Ekspor dan impor.** Menu di jendela Memori menyimpan Ringkasan Memori dan Dari Obrolan sebagai satu file dan catatan sebuah proyek sebagai file lain, dan membaca keduanya kembali.
- **Di terminal**, `comedy memory` dan `/memory` melakukan hal yang sama (`comedy memory help` mendaftar semuanya).

<a id="reading-documents-and-notebooks"></a>

## Membaca dokumen dan notebook

`read_file` membaca file PDF, Word, PowerPoint, dan Excel sebagai teksnya, dan notebook Jupyter sebagai sel bernomor beserta output-nya; `notebook_edit` mengganti, menyisipkan, atau menghapus satu sel. `edit_document` mengubah file Word, Excel, atau PowerPoint langsung di tempatnya (lihat [File, dokumen, dan data](tools.md#files-documents-and-data)).

<a id="obsidian-notes"></a>

## Catatan Obsidian

Pilih folder vault-mu sekali di **Pengaturan → Obsidian** (folder yang kamu buka di Obsidian; vault yang sudah dikenal Obsidian ditawarkan dengan satu klik). Sebuah proyek bisa punya vault sendiri di Pengaturan Proyek-nya. Jika belum ada vault yang diatur, permintaan catatan pertama akan menanyakannya, dan path folder yang ditulis di pesan langsung dipakai.

Lalu minta dengan kata-katamu sendiri, misalnya *Buat catatan tentang biang roti sourdough*, *Tambahkan “beli patok 2 meter” ke catatan Rencana Kebun-ku*, *Hubungkan Perawatan Tomat dan Rencana Kebun*, *Cari catatanku tentang kemangi*, *Ringkas catatan Rencana Kebun-ku*, *Simpan jawaban itu sebagai catatan Obsidian*. Atau pakai `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. Catatan harian hari ini juga bisa.

- **Markdown Obsidian asli**: frontmatter YAML (`tags`, `created`), sebuah `# Title`, bagian `##`, callout, `[[wikilinks]]` di bawah `## Related` (dua arah saat menghubungkan). Tautan hanya dibuat ke catatan yang memang ada.
- **Aman**: setiap path diperiksa agar tetap di dalam vault (tanpa `..`, tanpa `.obsidian`, tanpa tautan yang mengarah keluar), nama dibersihkan dari karakter yang tidak bisa diterima Windows atau tautan Obsidian, dan catatan yang sudah ada (nama yang sama di mana pun dalam vault) tidak pernah diganti: kamu akan ditanya apakah ingin menambahkannya, menyimpan keduanya (`Name 2`), atau menggantinya.
- **Setiap model**: model lokal kecil tidak perlu memanggil alat. Harness mengenali permintaannya, model hanya menulis teksnya (satu balasan JSON), dan aplikasi membangun serta menyimpan catatannya. Menghubungkan, mencari, dan menampilkan daftar folder sama sekali tidak butuh model. Model cloud yang punya alat mendapat alat `note_*` plus panduan singkat, hanya untuk pesan tentang catatan.
- **Kartu**: setiap hasil menampilkan kartu dengan **Buka di Obsidian** (tautan `obsidian://`) dan **Tampilkan di Folder**.
- **Mengubah catatan** (`note_edit`): *Di catatan Kebun, ganti Senin dengan Selasa*, *Ganti nama catatan Merawat Tomat menjadi Tomat*, *Hapus catatan Ide Lama*. Tautan di catatan lain mengikuti nama baru, catatan yang dihapus masuk ke tempat sampah vault itu sendiri, dan `undo_changes` membatalkannya. Semua model bisa melakukannya, juga model lokal kecil.
- Kode: `lib/obsidian.js` (server), `public/notes.js` (aturan maksud, panduan, kartu), `autoNotes` di `public/notesflow.js`, `skills/obsidian-notes/SKILL.md`.
- **Folder pribadi**: folder vault bernama **DO NOT READ** (atau *Don't read*, *Never open*, *Do not touch*…) tidak pernah ditampilkan, dicari, dibaca, atau ditulis oleh AI mana pun.

<a id="project-notes-automatic"></a>

### Catatan proyek (otomatis)

Dengan vault terhubung, setiap AI yang mengerjakan sebuah proyek mengenalnya, mirip Jarvis yang mengenal baju zirahnya. Tidak ada yang perlu dinyalakan:

- **Sebelum mulai**, Comedy Harness mencari folder proyek itu di vault. Pencarian berpatokan pada folder kerja (atau folder tempat proyek itu berada menurut catatannya), dan pada nama yang kamu berikan (*"aplikasiku yang bernama Calcy"*). Tanpa folder, atau di folder home-mu, ia juga memeriksa proyek yang disebut di pesan (*"perbaiki sidebar comedy harness"*) atau yang digambarkan (*"aplikasi alat FastAPI itu"*). Model mendapat ringkasan singkat: apa proyek itu, aturan di catatan **Working With Me**-nya, dan pekerjaan terbaru.
- **Setelah setiap pekerjaan** yang memakai alat pada proyek itu, harness menulis entri di catatan **Log YYYY-MM-DD** hari itu: apa yang kamu minta, apa yang dikerjakan, file yang diubah atau ditambahkan, perintah yang dijalankan, dan halaman yang diperiksa, semuanya diambil dari log alat. Aturan yang kamu sebutkan selama bekerja (*"UI-nya harus selalu gelap"*, *"jangan pakai emoji"*, *"jangan pernah sentuh tes"*) masuk ke **Working With Me** beserta tanggalnya, masing-masing hanya sekali, bersama model yang mengerjakannya.
- **Belum ada folder?** Folder dibuat di akhir pekerjaan pertama, di sebelah folder proyek lain yang sudah ada di vault (jika tidak ada, di tingkat teratas). Namanya diambil dari nama yang kamu berikan, nama proyek di Comedy Harness atau foldernya, atau nama paling sederhana untuk apa yang diminta (*Calculator Project* untuk aplikasi kalkulator, *Timer Project* untuk aplikasi timer). Folder itu mendapat **`<Name> - Project Context`** (apa proyek itu, dari README dan permintaan pertamamu; di mana letaknya; tautan ke log) dan **Working With Me**.
- **Rapikan kalau mau.** Folder proyek bisa punya subfolder `important` (yang dibaca lebih dulu: dua catatan tadi, daftar yang sudah selesai, aturanmu) dan subfolder `Logs` (riwayatnya). Comedy Harness menemukan catatannya di keduanya, memberi tahu AI di mana yang penting, dan menulis log hari itu ke `Logs`.
- Catatan yang sudah ada (ditulis olehmu atau AI lain) hanya ditambahi, tidak pernah ditulis ulang. Berfungsi di aplikasi, untuk setiap model dan mode, dan di CLI terminal.
- Kode: `lib/projectnotes.js` (sisi vault), `public/projectnotes.js` (aturan, nama, entri log), `loadProjectBrief` / `autoProjectLog` di `public/projectinfo.js`.

<a id="shortcuts"></a>

## Pintasan

Ctrl+N obrolan baru · Ctrl+K cari · Enter kirim · Shift+Enter baris baru · Esc hentikan / batal · Enter saat AI bekerja mengirim pesan yang dibacanya setelah langkah yang sedang dikerjakan · ↑ di kotak kosong mengambil kembali pesan terakhir di antrean, atau yang terakhir kamu kirim · Alt+Shift+F mode fokus · Alt+Shift+Z putar mundur · klik kanan judul obrolan atau chip folder: buka di VS Code / Antigravity / Explorer, salin path · Di Mac: ⌘ sebagai ganti Ctrl, serta ⌘[ dan ⌘] untuk mundur dan maju

**Tanpa mouse:** Tab masuk ke daftar obrolan sekali; ↑ dan ↓ untuk bergerak, Enter membuka, F2 mengganti nama, ← dan → menutup dan membuka proyek. Menu dibuka dengan Enter: ↑ ↓ atau huruf pertama untuk bergerak, Esc menutup. Tab tetap di dalam jendela pop-up, dan menutupnya membawamu kembali ke tempat semula. Menu “/” dan “@”, papan catur (panah dan Enter), dan baris diff (Enter menambah komentar) bekerja dengan cara yang sama dan dibacakan pembaca layar. Di pemutar suara dan video, ← dan → melompat 5 detik.

---

← [Memasang dan memulai](install.md) · [Semua halaman](README.md) · [Agen dan mode](agents.md) →
