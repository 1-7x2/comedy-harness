<p align="center">
  <a href="../zh-CN/tools.md">中文（简体）</a> |
  <a href="../en/tools.md">English</a> |
  <a href="../fr/tools.md">Français</a> |
  <a href="../de/tools.md">Deutsch</a> |
  <a href="../id/tools.md">Bahasa Indonesia</a> |
  <a href="../ja/tools.md">日本語</a> |
  <a href="../ko/tools.md">한국어</a> |
  <a href="../pt/tools.md">Português</a> |
  <a href="../ru/tools.md">Русский</a> |
  <a href="../es/tools.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Alat bawaan

Alat-alat besar yang bisa dipakai setiap AI di Comedy Harness: REA, CodeGraph, server MCP, tab Browser bersama, tugas latar belakang, computer use, studio media, pratinjau dev-server, server bahasa, pencarian web, dan RTK.

**Daftar isi:** [REA (Reverse Engineer Anything), bawaan](#rea-reverse-engineer-anything-built-in) · [CodeGraph, bawaan: peta kode proyek](#codegraph-built-in-a-map-of-the-projects-code) · [Server MCP: milikmu, milik proyekmu, dan yang dihubungkan AI](#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects) · [Alat yang dibuat AI](#tools-an-ai-makes) · [Tab Browser, dibagikan dengan AI](#the-browser-tab-shared-with-the-ai) · [Tugas latar belakang: yang sedang dan pernah berjalan di sebuah obrolan](#background-tasks-what-runs-and-ran-in-a-chat) · [Benchmark: apakah sekarang lebih cepat?](#benchmark-is-it-faster-now) · [Computer use: AI bekerja di desktopmu](#computer-use-the-ai-works-on-your-windows-desktop) · [Studio media: gambar, ikon, suara, video, dan 3D yang dibuat dengan kode](#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) · [Pratinjau dev-server, helper desktop, loop sesi, dan panduan baru](#dev-server-preview-desktop-helpers-session-loops-and-new-guides) · [Comedy Harness itu sendiri: panduannya, obrolanmu, pengaturan, dan pengingat](#comedy-harness-itself) · [Jawaban persis: dihitung, diurutkan, diundi, dan dikalkulasi](#exact-answers) · [File, dokumen, dan data](#files-documents-and-data) · [Server bahasa, format otomatis, dan peta proyek](#language-servers-auto-format-and-a-map-of-the-project) · [Pencarian web bawaan, dan lebih banyak penyedia](#web-search-more-providers) · [Balasan dengan antarmuka dan gambar dari web](#replies-with-interface-and-web-pictures) · [RTK: output perintah yang lebih pendek untuk AI](#rtk-shorter-command-output-for-the-ai)

<a id="rea-reverse-engineer-anything-built-in"></a>

## REA (Reverse Engineer Anything), bawaan

**REA** berarti **Reverse Engineer Anything** bagi setiap AI di Comedy Harness: katakan "pakai REA untuk …" atau "reverse engineer aplikasi ini" dan ia tahu maksudmu. REA adalah paket `rea-agents` (MIT, oleh morluto); Comedy Harness berbicara dengannya lewat MCP (`lib/mcp.js`, `lib/rea.js`).

- **Semua alatnya, untuk setiap model.** 288 alat REA yang terpasang bergabung ke katalog alat sebagai `rea_<name>` (`rea_open_binary`, `rea_inspect_desktop_application`, `rea_analyze_javascript_application`, `rea_inspect_pe_imports`…). Prompt menyebutnya dalam satu baris; `find_tool` menemukan yang tepat, dan pesan tentang REA atau reverse engineering memuat langkah-langkah awal yang biasa sebelum model mulai. Nama asli REA (`open_binary`) juga berfungsi.
- **Panduan `reverse-engineer-anything`** (menggantikan yang lama) menyebut alat mana yang dimulai untuk setiap jenis target, cara bekerja dengan ringkasan lebih dulu pada aplikasi besar, dan cara melaporkan apa yang diamati, disimpulkan, dan tidak diketahui. Ia diakhiri dengan instruksi milik REA yang terpasang.
- **Aman secara bawaan.** Melihat file, aplikasi, dan halaman berjalan tanpa bertanya. Alat yang menjalankan atau menempel ke program, men-debug, menyentuh perangkat Android, atau menulis file di luar state milik REA bertanya lebih dulu (kecuali presetnya Turbo). Mode Rencana hanya mendapat alat untuk melihat. Teks yang berasal dari target yang dianalisis ditandai sebagai data, tidak pernah instruksi. Path relatif dijadikan absolut dari folder kerja.
- **Memakai REA di PC-mu.** Comedy Harness menemukan pemasangan npm global (`npm install -g rea-agents`, atau path di pengaturan) dan memulainya dengan Node milik sistem (REA butuh Node 22.23.4+, 24.22.1+, atau 26.12.1+), hanya saat sebuah alat pertama kali dipakai; ia berhenti setelah 20 menit sepi. Daftar alatnya di-cache di folder data. Bila tidak ada, Comedy Harness memasang salinannya sendiri di folder datanya (dengan Node.js sendiri bila PC belum punya yang cukup baru), seperti program kecerdasan kode lainnya; sampai saat itu alatnya sekadar tidak ditawarkan. **Kustomisasi → REA** menampilkan versinya dan memuat ulang daftar alat.
- **CLI terminal:** alat yang sama di `run` dan REPL, ditambah `comedy rea <file or folder>` dan `/rea <file>` untuk tinjauan pertama yang cepat.

<a id="codegraph-built-in-a-map-of-the-projects-code"></a>

## CodeGraph, bawaan: peta kode proyek

**CodeGraph** (program `@colbymchenry/codegraph`) menyimpan peta kode sebuah proyek di folder `.codegraph/`: fungsi, kelas, dan siapa memanggil siapa. Comedy Harness menjalankannya sebagai server MCP bawaan (`lib/codegraph.js`, `lib/mcpservers.js`), sehingga AI mana pun bisa bertanya di mana sesuatu berada dan mendapat kode yang relevan beserta nomor baris dan jalur panggilannya dalam satu langkah, alih-alih loop cari-dan-baca lewat file.

- **Satu alat, `mcp_codegraph_explore`.** Di proyek yang punya indeks, ia dimuat sejak giliran pertama, dan catatan singkat di prompt meminta memakainya lebih dulu (instruksi milik CodeGraph sendiri yang 6,7 ribu karakter terlalu panjang untuk model lokal kecil, jadi yang 400 karakter menggantikannya). Ia hanya membaca, jadi berjalan tanpa bertanya (kecuali di "Selalu tanya"). Ia selalu bekerja di folder obrolan itu sendiri: path yang menunjuk ke tempat lain dikembalikan ke proyek. Di proyek tanpa indeks, ia menjawab bahwa tidak ada dan tidak memulai apa pun.
- **Pengindeksan adalah keputusanmu.** Tidak ada yang diindeks dengan sendirinya. **Kustomisasi → MCP & Model Lokal → CodeGraph** menampilkan indeks proyek (file, simbol, bahasa, kapan terakhir diperbarui, berapa file yang berubah sejak itu) dengan **Indeks Proyek Ini**, **Perbarui Indeks** (`sync` milik CodeGraph: hanya yang berubah), **Bangun Ulang Indeks** (dari awal; kartunya menyebut bila CodeGraph yang lebih lama membuatnya) dan **Hapus Indeks** (bertanya dulu; kodemu tidak disentuh). Obrolan di sub-folder memakai indeks proyek di atasnya, dan tombolnya bekerja pada indeks itu. Ia tidak pernah mengindeks folder home-mu, akar drive, atau folder SSH, dan `.codegraph/` milik folder home (pengaturan CodeGraph sendiri) tidak dihitung sebagai indeks.
- **Memakai CodeGraph di PC-mu, atau miliknya sendiri.** Milikmu ditemukan di PATH atau di folder pemasangan per-pengguna milik CodeGraph sendiri. Tanpa itu, Comedy Harness memasang salinannya sendiri (rilis GitHub terbaru CodeGraph) ke folder datanya, seperti program kecerdasan kode lainnya (lihat di bawah). Ia menggantikan server `codegraph` yang tercantum di pengaturan Claude Code, yang kalau tidak akan menunggu Izinkan darimu.
- **CLI terminal:** alat yang sama di `run` dan REPL; `comedy codegraph` menampilkan indeks folder itu, `comedy codegraph index` membangun atau memperbaruinya dan `comedy codegraph rebuild` memulai dari awal.

<a id="mcp-servers-yours-your-projects-and-the-ones-an-ai-connects"></a>

## Server MCP: milikmu, milik proyekmu, dan yang dihubungkan AI

**MCP** adalah **Model Context Protocol**, standar terbuka (diperkenalkan Anthropic pada 2024) yang menghubungkan aplikasi AI ke alat dan data di luar lewat "server MCP". Setiap AI di Comedy Harness tahu itu: satu baris di setiap prompt menyebut kepanjangan MCP dan server mana yang terhubung, dan pesan yang menyebut MCP mendapat catatan yang lebih panjang. REA dan CodeGraph juga server MCP (bawaan, di atas); yang lain bekerja dengan cara yang sama (`lib/mcpservers.js`, `lib/mcp.js`).

- **Dari mana server berasal.** **Kustomisasi → MCP & Model Lokal** (+ Tambah Server MCP: satu formulir dengan nama, baris perintah dari README server seperti `npx -y @modelcontextprotocol/server-memory` atau `node C:\path\server.js`, atau URL; variabel seperti `API_KEY=…` atau header seperti `Authorization: Bearer …`), **`.mcp.json`** milik proyek (`{"mcpServers": {"name": {"command", "args", "env"}}}` atau `{"type": "http", "url", "headers"}`). File pengaturan aplikasi AI lain (Claude Desktop, Claude Code, Antigravity) tidak dibaca. `${VAR}`, `${VAR:-default}`, dan `${workspaceFolder}` diisi; `\"` di dalam argumen berkutip adalah tanda kutip. Dua nama yang menghasilkan awalan alat yang sama keduanya berfungsi (yang kedua mendapat `_2`).
- **Resource, prompt, dan gambar.** Server yang menawarkan resource (file, rekaman, halaman) atau prompt mendapat dua alat tambahan, `mcp_<server>_resources` (mendaftar, atau membaca satu lewat uri-nya; templat juga didaftar) dan `mcp_<server>_prompts` (mendaftar, atau mengambil satu yang diisi dengan argumennya). Gambar di jawaban sebuah alat dikirim ke model yang bisa melihat, seperti tangkapan layar.
- **Setiap transport, dan masuk.** Server yang dimulai dengan perintah (stdio; `npx`, `uvx`, dan peluncur `.cmd` lain berfungsi di Windows), server yang dijangkau lewat URL (Streamable HTTP, dengan aliran pendengarnya), transport HTTP+SSE yang lebih lama, dan WebSocket (`ws://`, `wss://`). Server yang butuh masuk OAuth menampilkan **Masuk** di kartunya (OAuth 2.1 dengan PKCE di browsermu); tokennya dienkripsi dengan DPAPI Windows dan tidak pernah sampai ke halaman.
- **Sisa protokolnya.** Roots (folder obrolan yang memakai server), sampling (server boleh meminta jawaban AI; Pengaturan mematikannya), elicitation (pertanyaan server sebagai formulir di aplikasi, prompt di CLI), saluran (catatan server masuk ke giliran berikutnya), prompt sebagai perintah `/mcp__server__prompt`, dan **MCP Apps**: halaman milik sebuah alat di bawah kartunya, dalam frame dengan kebijakan ketat, berbicara dengan aplikasi hanya lewat jembatan pesan yang diperiksa. `alwaysLoad` menjaga alat sebuah server tetap dimuat. `comedy mcp serve` menawarkan alat file, pencarian, dan perintah milik Comedy Harness sendiri ke aplikasi lain lewat stdio, di bawah aturan persetujuan yang sama.
- **AI mana pun bisa menghubungkannya sendiri, hanya dari sebuah tautan.** `manage_mcp` mendaftar server (dengan alat dan statusnya), menambah satu (URL, atau baris perintah dari README server; tanpa nama, nama diambil dari alamat atau paketnya), menghubungkan satu (diberi `url`, ia menambahkan server yang belum ada; ia memulainya, atau mengizinkan server `.mcp.json` milik proyek) dan menghapus satu.
- **“Apakah ada untuk Notion?”** `manage_mcp` melihat daftar resminya (registry.modelcontextprotocol.io), dengan server dari layanan itu sendiri paling atas. Menambahkannya tetap bertanya kepadamu.
  - **Alamat server di pesanmu** (`https://mcp.context7.com/mcp`, `…/sse`, host `mcp.`) diperiksa sebagai server MCP alih-alih dibuka sebagai halaman web, yang hanya memberi halaman error (405, 401, atau 410) yang membuat AI mengira tautannya rusak. Obrolan menampilkan "MCP server link: host" dan AI diminta menghubungkannya.
  - **Transportnya ditemukan sendiri**: Streamable HTTP lebih dulu, lalu HTTP+SSE yang lebih lama; alamat `/sse` yang sudah dipensiunkan kembali ke `/mcp` server yang sama, dan apa yang berhasil diingat. Baris `npx mcp-remote <url>` menjadi URL-nya sendiri (Comedy Harness berbicara HTTP, SSE, dan OAuth sendiri, jadi tidak ada yang diunduh).
  - **Masuk terjadi sendiri.** Server yang menjawab dengan masuk OAuth membuka halaman masuknya di browsermu; kartu alat menyebut ia menunggumu (hingga 5 menit; Hentikan mengakhirinya) dan server terhubung begitu kamu kembali. Masuk yang kamu tolak hanya mengakhiri penantian server itu.
  - Kamu menyetujui sebelum server dimulai; perintah yang akan mengunduhnya (`npx -y …`) adalah pertanyaan Penjaga Unduhan, tanpa "selalu". Saat server butuh sesuatu yang hanya kamu miliki (kunci API, CAPTCHA), AI meminta hanya itu kepadamu dan tidak yang lain, dan server tetap tersimpan agar bisa dihubungkan setelah itu selesai. Pesan yang berkata "MCP", atau berisi alamat MCP, memuat `manage_mcp` sebelum model mulai.
- **Alat mereka, untuk setiap model.** Setiap alat adalah `mcp_<server>_<tool>` (`mcp_github_create_issue`), huruf, angka, dan `_`, paling banyak 64 karakter. Prompt menyebut setiap server dalam satu baris dengan beberapa alatnya; `find_tool` menemukannya, nama asli server juga berfungsi (`list_items`, `mcp__pantry__list_items`), dan pesan yang menyebut sebuah server memuat alatnya sebelum model mulai. Hasil ditandai sebagai data dari luar Comedy Harness, tidak pernah instruksi; yang panjang disimpan ke `.comedy/outputs/`.
- **Bertanya lebih dulu.** Comedy Harness tidak bisa tahu apa yang dilakukan alat server lain, jadi masing-masing bertanya sebelum berjalan ("Selalu izinkan" mencakup alat itu di obrolan itu); Turbo tidak pernah bertanya. Mode Rencana hanya mendapat alat yang ditandai hanya-baca oleh servernya. Hentikan membatalkan panggilan yang berjalan.
- **Aman untuk membuka proyek.** `.mcp.json` milik proyek tidak pernah memulai apa pun sendiri: server menunggu sampai kamu mengklik **Izinkan dan Hubungkan** (atau AI memintanya dengan `manage_mcp` dan kamu menyetujui). Ubah perintahnya dan ia bertanya lagi. Nilai variabel dan header tetap di sisi server: halaman hanya melihat namanya, dan ekspor menyisihkannya.
- **Dimulai sesuai permintaan.** Server dimulai untuk membaca daftar alatnya sekali (di-cache di `mcp-catalog.json` di folder data), dan setelah itu hanya saat salah satu alatnya dipanggil; ia berhenti setelah 20 menit sepi dan saat aplikasi ditutup. Server yang awal mulainya akan mengunduhnya menunggu **Hubungkan**. Kustomisasi → MCP & Model Lokal menampilkan status tiap server (terhubung, siap, belum terhubung, gagal beserta alasannya, menunggu persetujuanmu) dengan Hubungkan / Muat ulang alat, Edit, Matikan, dan Hapus.
- **CLI terminal:** alat dan pertanyaan yang sama di `run` dan REPL; `comedy mcp` mendaftar server dan `comedy mcp connect <name>` memulai satu (atau mengizinkan milik proyek).

<a id="tools-an-ai-makes"></a>

## Alat yang dibuat AI

Kalau tidak ada alat yang bisa melakukan yang kamu butuhkan, AI membuatnya (`make_tool`). Sejak itu semua model memilikinya, di setiap obrolan, di aplikasi, di terminal, dan di Comedy Chat (`public/owntools.js`, `lib/ownstore.js`). Bentuknya bisa JavaScript di dalam kotak tertutup, program di PC-mu, atau alamat di web atau di jaringanmu: jembatan ke sesuatu yang belum dikenal Comedy Harness.

- **Selalu bertanya kepadamu:** sebelum alat dibuat dan setiap kali dipakai, apa pun yang dilakukannya.
- **Kamu yang menentukan:** **Alat** menampilkannya di bawah **Dibuat oleh AI**, di atas **Bawaan**, dengan kotak centang untuk mematikannya dan tombol untuk menghapusnya. Yang terhapus bisa dikembalikan. Di terminal, `comedy tools` melakukan hal yang sama.
- **Diperbaiki, bukan dibuang:** model mana pun bisa membaca alat buatan model lain, memperbaikinya, lalu memakainya lagi. Perubahan dicoba dulu sebelum berlaku, dan kamu bisa kembali ke versi sebelumnya.
- **Ikut terbawa** dengan **Ekspor Semua** dan **Impor Semua**.

<a id="the-browser-tab-shared-with-the-ai"></a>

## Tab Browser, dibagikan dengan AI

Pendekatannya mengikuti plugin browser OpenCode (MIT) dan browser Claude: satu browser yang dipakai kamu dan AI bersama, alih-alih jendela tersembunyi yang dikendalikan AI dan hanya fotonya yang kamu lihat (`electron/browser.js`, `lib/browserops.js`, `public/browserpane.js`).

- **Tab sungguhan, per obrolan.** Setiap obrolan punya tab sendiri (obrolan baru dimulai tanpa tab); agen pembantu memakai tab obrolannya. Tab bisa dibuka, dipindah, ditutup (klik tengah juga) dan digulir ke samping bila banyak. Popup dan tautan `target=_blank` terbuka sebagai tab baru. Menghapus obrolan menutup tab-tabnya.
- **Halaman langsung, tepat di panel** (aplikasi desktop): kamu bisa menggulir, mengklik, dan mengetik di dalamnya seperti browser mana pun, dengan menu klik kanan (kembali, maju, muat ulang, salin, tempel, salin tautan, buka tautan di tab baru, inspeksi). Bilah alamat menerima alamat atau kata untuk dicari (DuckDuckGo tanpa jawaban AI; **Lainnya → Mesin Pencari…** mengubahnya); `localhost:3000` atau cukup `3000` membuka server lokalmu. Kembali, maju, muat ulang/berhenti, bilah pemuatan, ikon situs, dan Ctrl+L, Ctrl+T, Ctrl+W, Ctrl+R/F5, Alt+←/→. Panel lebih lebar untuk browser dan bisa diubah ukurannya dari tepi kirinya (klik dua kali mengatur ulang). Saat menu atau dialog aplikasi terbuka di atas halaman, halaman tampil sebagai gambar diam di bawahnya. Tab tempat AI bekerja tetap memakai ukuran halaman milik AI (1280 × 820) dan digambar lebih kecil agar muat di panel, jadi yang dilihat AI tidak berubah saat kamu membuka atau mengubah ukurannya.
- **Login tetap tersimpan** (partisi `persist:comedy-browser`), jadi situs yang sudah kamu masuki tetap masuk setelah dimulai ulang. ⋯ → **Hapus Login dan Data Situs…** menghapusnya.
- **Kamu bisa melihat saat AI bekerja di sebuah tab**: bingkai merah muda di sekeliling halaman, titik di tab, dan bilah bertuliskan "AI sedang memakai tab ini" dengan **Hentikan**. Klik dan ketikan AI tidak merebut keyboard dari kotak pesanmu. Saat AI mulai memakai browser, panel terbuka sendiri.
- **Tidak menanyaimu soal klik.** Tab Browser adalah bagian dari aplikasi, jadi membuka halaman, membaca, mengklik, dan mengetik langsung berjalan. Tiga hal masih bertanya: yang melampaui halaman itu (membeli, mengirim, menghapus permanen, menyetujui ketentuan, mendaftar, formulir berisi datamu), mengunggah salah satu file-mu, dan menjalankan JavaScript milik AI. Dua yang terakhir bertanya sekali per situs di setiap obrolan ("Izinkan di github.com pada obrolan ini"). **Selalu Tanya** menanyakan semuanya. Ikon situs di bilah alamat menampilkan koneksi dan apa yang boleh dilakukan AI di sana, dengan **Tanya Lagi**. Server memeriksa aturan yang sama sebelum menjalankan apa pun (`public/approval.js`).
- **Cara AI memakainya** (`web_interact`): `snapshot` membaca halaman sebagai pohon aksesibilitas dengan ref (`[ref=e3]`); `click`, `type`, `select`, `check`, `press`, `hover` bertindak pada sebuah ref (selektor CSS, teks yang terlihat, atau nomor lama `[3]` tetap berfungsi) dengan input mouse dan keyboard sungguhan, dan hasilnya membawa snapshot baru. Juga `tabs`/`open`/`focus`/`close`, `navigate`, `back`/`forward`/`reload`, `find`, `wait`, `scroll`, `screenshot`, `extract`, `evaluate`, `console`, `network`, dan `dialog` (alert/confirm/prompt). Ref yang usang gagal alih-alih mengklik hal yang salah. Nama bergaya Playwright yang dikenal model (`browser_click`, `browser_navigate`…) dipetakan ke sana.
- **Browser kamu sendiri, tempat kamu sudah masuk.** **Pengaturan → Browser Kamu…** menyiapkan ekstensi Comedy Harness Bridge dengan beberapa klik. Setelah itu AI bisa memakai browser itu (`user_browser`), dan ia bertanya sebelum setiap tindakan. Ini hanya berfungsi di browser berbasis Chromium: Chrome, Edge, Brave, Opera, Vivaldi, dan lainnya, tidak di Firefox atau Safari. Di terminal: `comedy browser setup chrome`.
- **Menu ⋯:** buka halaman di browsermu sendiri, salin alamat, baca teks halaman (teks utamanya dalam tampilan baca, untuk disalin atau ditambahkan ke obrolan), tambahkan tangkapan layar ke pesanmu, developer tools, hapus login, tutup semua tab. Crosshair memilih elemen di halaman dan memasukkannya ke pesanmu.
- **Seperti browser lain:** perbesar dengan Ctrl + dan Ctrl − (Ctrl+0 untuk 100%), cari di halaman dengan Ctrl+F, **Simpan sebagai PDF**, Ctrl+Tab untuk tab berikutnya, dan Ctrl+Shift+T untuk membuka lagi tab yang ditutup. Ukurannya hanya untukmu: saat AI bekerja di tab itu ukurannya kembali ke 100%, jadi AI selalu melihat halaman yang sama.
- **Strip Server Pengembangan & Area pandang**, bilah tipis di bawah bilah alamat:
  - **Server Pengembangan** (folder di PC-mu; bukan folder SSH atau WSL): pilih salah satu server folder itu dari `.comedy/launch.json` (atau skrip yang ditemukan di `package.json`, lihat [Pratinjau dev-server](#dev-server-preview-desktop-helpers-session-loops-and-new-guides)), mulai (halamannya terbuka di tab obrolan) atau hentikan. Server yang berjalan menampilkan titik dengan nama dan port-nya.
  - **Log** (dengan jumlah error) membuka output server di jendela yang mengikutinya secara langsung: **Semua**, **Kesalahan**, atau **Peringatan**, kotak pencarian, dan Salin.
  - **Area Pandang** (hanya aplikasi desktop): **Desktop** 1280×800, **Tablet** 768×1024, **Ponsel** 375×812 dan **Atur ulang**, ukuran yang sama dengan yang bisa diatur AI.
- **Setiap halaman yang dibaca AI juga tampil di sana**: tautan di pesanmu (dibuka sebelum AI menjawab) dan halaman `web_fetch` dimuat di tab obrolan. Versi browser (tanpa aplikasi desktop) mempertahankan tampilan satu halaman: teks, tautan, dan tangkapan layar dari Edge (atau Chrome) yang sudah ada di PC-mu, headless dengan profil sekali pakai (`lib/shot.js`), jadi tidak ada yang diunduh.
- **"Ambil tangkapan layar", "seperti apa tampilan situsnya"** (juga dalam bahasa Inggris, Spanyol, Jerman, Prancis, Jepang, dan Mandarin): harness mengambil tangkapan layar sendiri, karena model kecil jarang memanggil alatnya, dan model yang bisa melihat gambar mendapat gambarnya bersama pesanmu. Model yang tidak bisa diberi tahu begitu, dan menjawab dari teks halaman alih-alih berpura-pura. `web_interact` dengan `action: "screenshot"` melakukan hal yang sama saat AI memintanya; hanya tangkapan layar terbaru yang disimpan di obrolan.
- Halaman di balik CAPTCHA atau pemeriksaan robot tidak difoto atau disiasati: AI memberi tahu kamu bahwa halaman itu butuh manusia.

<a id="background-tasks-what-runs-and-ran-in-a-chat"></a>

## Tugas latar belakang: yang sedang dan pernah berjalan di sebuah obrolan

Tab **Terminal** di panel samping punya dua tampilan, **Tugas Latar Belakang** dan **Terminal** (`public/taskspane.js`, `lib/tasks.js`, `lib/taskstore.js`). Tugas latar belakang adalah yang dijalankan AI; di terminal, kamu sendiri yang mengetik.

- **Semua yang dijalankan AI ada di daftar**: server dan watcher yang terus berjalan, dan setiap perintah yang ditunggunya. Masing-masing punya judul yang menjelaskan gunanya, lamanya, dan **Hentikan** selama masih berjalan. Menghentikan perintah yang sedang ditunggu AI hanya mengakhiri perintah itu: AI diberi tahu lalu melanjutkan. Dengan **+ Jalankan Perintah** kamu bisa memulai satu sendiri.
- **Klik salah satunya** untuk melihat perintah dan hasilnya, langsung selama masih berjalan. **Kirim Input** mengetik ke dalamnya, **Salin Output** menyalin hasilnya.
- **Semuanya tetap bersama obrolannya**, juga setelah dimulai ulang: 300 yang terbaru dari setiap obrolan, di `tasks/` dalam folder data. Yang kamu ketik untuk `ask_secret` tidak pernah ditulis di sana. **Hapus** menghapus yang sudah selesai, pembersihan di Pengaturan → Umum → **Penyimpanan & Trace…** membuang yang lama, dan obrolan yang dihapus permanen membawa serta miliknya.
- **Setiap model bisa membacanya lagi** dengan `read_tasks`: daftarnya, pencarian, atau hasil salah satunya, di obrolan ini atau yang lain. Ini berfungsi di semua mode dan tidak pernah bertanya, karena hanya melihat. Model di PC-mu, atau yang tidak bisa memanggil alat, menerima apa yang pernah berjalan bersama pertanyaanmu saat kamu menanyakannya ("build-nya berhasil?").
- **`/tasks`** membuka tab itu. Terminal dan IDE tidak punya tab, jadi di sana daftarnya yang muncul: `/tasks id` menunjukkan hasil salah satunya, `/tasks stop id` menghentikannya (di terminal juga saat AI sedang bekerja), dan `/tasks clear` menghapus yang sudah selesai.

<a id="benchmark-is-it-faster-now"></a>

## Benchmark: apakah sekarang lebih cepat?

`benchmark` mengukur, bukan menebak (`lib/benchmark.js`). AI memakainya sendiri saat kamu bertanya mana yang lebih cepat; kamu bisa memakainya dengan `/benchmark` atau, di terminal, dengan `comedy benchmark`.

- **Yang diukur:** satu perintah; dua perintah yang dibandingkan (`/benchmark node a.js vs node b.js`); perintah yang sama sebelum perubahanmu (`/benchmark node a.js against last commit`); berapa lama halaman atau program terbuka; dan model: waktu sampai kata pertama dan token per detiknya (`/benchmark model`).
- **Adil:** kedua pihak bergantian, masing-masing beberapa kali, dan kalau selisihnya hanya kebetulan, itu dikatakan. Model yang berbayar diukur hanya setelah kamu setuju.

<a id="computer-use-the-ai-works-on-your-windows-desktop"></a>

## Computer use: AI bekerja di desktopmu

Setiap AI di Comedy Harness (cloud dan lokal, setiap mode dengan alat, agen pembantu, dan CLI terminal) bisa memakai komputermu lewat satu alat, `computer`: melihat layar, mengklik, mengetik, menekan tombol, menggulir, menyeret, dan berpindah antar jendela dan layar (`lib/computer/`). Di Windows, "tangannya" adalah helper kecil yang dibangun sekali dengan kompiler C# milik Windows sendiri (`csc.exe`, sudah ada di setiap PC Windows) dan disimpan di `%LOCALAPPDATA%\Comedy Harness\bin`; di macOS dan Linux, yang dipakai adalah apa yang sudah ada di sistemnya. Tidak ada yang diunduh.

- **Kamu selalu tahu, dan kamu selalu memegang kendali.** Bilah di atas layar menyebut AI sedang bekerja dan apa yang dilakukannya ("Mengklik", "Mengetik"), dengan **Jeda**, **Ambil Alih**, dan **Hentikan**; bingkai merah muda menandai layar tempatnya bekerja, dan riak menunjukkan setiap klik sesaat sebelum terjadi. **Esc** menghentikannya selama sisa giliran. Sentuh mouse atau keyboard dan ia berhenti seketika, dan kartu di tengah layar menyebut itu dan alasannya ("Kamu menggerakkan mouse saat AI bekerja"), beserta cara menghindarinya lain kali: **Selesai** membiarkannya melanjutkan, **Tetap Pegang Kendali** menyembunyikan kartu selagi kamu bekerja, **Hentikan** mengakhirinya. Saat kamu menyerahkan kembali, ia melihat layar lagi sebelum melakukan apa pun. Ia juga berhenti di tengah teks. Di macOS dan Linux belum ada bilah: di sana ia melanjutkan setelah tanganmu diam selama 5 detik, dan Hentikan ada di obrolan.
- **Comedy Harness menunggu di pojok.** Selagi AI bekerja, Comedy Harness menjadi jendela kecil di pojok kanan bawah layar itu, di atas segalanya, sehingga kamu bisa mengikuti obrolan dan menjawab pertanyaan serta persetujuannya di sana. Tangkapan layar AI tidak menyertakannya, jadi ia melihat apa yang ada di belakangnya, dan jika ia akan mengklik di bawahnya, jendela berpindah ke pojok lain lebih dulu. Mengklik atau mengetik di dalamnya tidak dihitung sebagai mengambil alih. Saat AI selesai, Comedy Harness kembali seperti semula, termasuk dimaksimalkan. `screen_capture` melakukan hal yang sama. Jendela Comedy Harness lain di layar itu diminimalkan.
- **Kamu melihat apa yang dilihatnya.** Tangkapan layar atau close-up yang diminta AI tampil di obrolan sebagai kartu gambar, seperti gambar yang dibuatnya (buka ukuran penuh, atau Tampilkan di folder). Disimpan di folder data milik Comedy Harness sendiri (300 terbaru), tidak pernah di proyekmu, dan hilang saat kamu menghapus obrolan.
- **Bertanya lebih dulu.** Pemakaian pertama di setiap obrolan bertanya, di setiap preset izin, termasuk Turbo. Mode Rencana hanya bisa melihat (tangkapan layar, zoom, ukur, cari); Sandbox tidak bisa memakainya.
- **Sekadar melihat, di mana saja.** `screen_capture` mengambil satu tangkapan layar tanpa memulai penggunaan komputer, saat AI perlu melihat layarmu: di setiap mode (termasuk mode Obrolan dan Rencana), di aplikasi desktop, versi browser, terminal, dan sesi IDE. Setiap tangkapan bertanya lebih dulu (di Turbo, sekali per obrolan). Tanpa aplikasi desktop, Windows memakai helper yang sama, macOS hanya butuh Perekaman Layar (bukan Aksesibilitas), dan Linux memakai X11 atau portal tangkapan layar Wayland (satu gambar seluruh desktop); browser atau terminal yang kamu pakai bisa ikut terlihat di gambar.
- **Melihat setelah setiap tindakan.** Setelah setiap klik, gulir, atau tombol, AI menunggu sampai layar diam, lalu mendapat apa yang berubah dan gambar baru seluruh layar, jadi ia selalu tahu posisinya. Kalau beberapa langkah dilakukan dalam satu panggilan, gambarnya datang setelah langkah terakhir. Gambar pertama ada di obrolan sebagai kartu, begitu juga setiap tangkapan layar yang dimintanya. Setiap model menunjuk dengan angka yang dipelajarinya: piksel tangkapan layarnya (paling banyak 1280×800), atau 0 sampai 1000 di sepanjang gambar, seperti Qwen, Gemma, dan Gemini. Keduanya dipetakan tepat ke layarmu.
- **Mengklik yang dimaksud.** AI menyebut tombol dengan kata-katanya ("Simpan"), dan Comedy Harness mencari letaknya tepat sebelum klik: juga saat tombol itu berpindah, di luar tampilan, atau ada di belakang jendela lain. Kalau ada beberapa yang bertulisan sama, AI mendapat semuanya untuk dipilih, bukan menebak. Dengan `then`, beberapa langkah berjalan dalam satu panggilan, seperti mengisi formulir.
- **Memeriksa UI hingga piksel.** `zoom` memperbesar area mana pun dengan bilangan bulat tanpa penghalusan, dengan penggaris; `measure` memberi margin eksak isi tombol atau kartu dan menyebut apakah ia terpusat dan berapa piksel melesetnya. Cocok untuk ikon yang baru dibuat, halaman yang baru diubah, atau bug UI yang kamu tanyakan.
- **Membuka aplikasi berdasarkan nama.** `open_app` ("Discord") memulai aplikasi dari Start menu, atau membawanya ke depan bila sudah terbuka, dan menunggu jendelanya; `op: "restart"` membuka ulang aplikasi yang macet. Meminta "buka Discord-ku dan tulis test" berfungsi tanpa folder proyek.
- **Model kecil juga bisa.** Setiap kali melihat, model di PC-mu mendapat kontrol jendela sebagai daftar bernomor, dan model yang tidak bisa melihat gambar mendapat seluruh jendela sebagai teks. `find` mengubah kata menjadi sesuatu yang bisa diklik (dari apa yang diberitahukan aplikasi ke pembaca layar, atau dengan membaca gambarnya), dan `elements` mendaftar kontrol sebuah jendela.
- **Tidak Pernah kata sandimu.** Ia tidak mengetik di kotak kata sandi atau menyelesaikan CAPTCHA: `ask_help` menaruh permintaan singkat di bilah ("Silakan masuk, lalu klik Selesai") dan menunggumu.
- Panduan untuk AI: `skills/computer-use`.

<a id="media-studio-pictures-icons-sounds-videos-and-3d-made-with-code"></a>

## Studio media: gambar, ikon, suara, video, dan 3D yang dibuat dengan kode

Empat alat membuat media dari kode, tanpa apa pun yang diunduh, direkam, atau dibuat oleh AI lain (`lib/media/`):

- **`create_image`**: SVG, atau HTML dengan CSS (Chart.js, Mermaid, dan KaTeX disertakan), dirender menjadi PNG, JPEG, atau WebP oleh Edge (atau Chrome) yang sudah ada di PC-mu, headless dan offline. Path yang berakhiran `.svg` menyimpan gambarnya sendiri sebagai file SVG sungguhan, termasuk yang beranimasi. Untuk memperbaiki satu bagian, AI hanya mengirim bagian itu (`source` dan `changes`), bukan seluruh gambar lagi. `icon: true` menyimpan `.ico` Windows dengan setiap ukuran dari 16 sampai 256 px, plus PNG 256 px-nya: ikon aplikasi, favicon, pintasan.
- **`create_sound`**: mesin suara dalam JavaScript polos (dimulai dari milik 4P Studio) tempat setiap suara dibangun dari kode, tanpa rekaman. 48 efek siap pakai (timer, alarm, klik, notifikasi, koin, lompat, laser, tembakan, ledakan, hujan, tepuk tangan…), pola drum, urutan dalam waktu, dan efek (reverb, delay, EQ, kompresor, chorus, bitcrush…). Juga:
  - **Sekitar 190 instrumen** untuk musik yang ditulis sebagai not dan akor: 18 patch synth cepat dan 176 yang dimodelkan dari cara instrumen aslinya menghasilkan bunyi (`lib/media/sound/models.js`, `instruments.js`). Ada dawai petik, gesek, dan pukul beserta badannya, reed dan lubang tiup, brass, piano dan organ, mallet, lonceng, drum tangan, paduan suara dan suara solo, throat singing, dan synth klasik. Mandolin bukan gitar yang dinaikkan nadanya.
  - **Gaya permainan:** legato dan glide portamento, staccato, mute, pizzicato, tremolo, flutter, harmonik dan roll, per track atau per not. Not lembut terdengar lebih gelap dan yang keras lebih cerah. Penalaan mencakup just, Pythagorean, pelog, slendro, dan nada seperempat maqam.
  - **Efek suara fisik** (`materials.js`): langkah kaki (permukaan, sepatu, tempo, bobot, kebasahan), benturan pada 32 material (logam, kayu, kaca, kerikil, salju…), cairan (tetesan, cipratan, hujan, gelembung) dan gesekan (derit pintu, goresan, cicitan). Setiap take bervariasi secara alami.
  - **Karakter** seperti `wet`, `underwater`, `distant`, `telephone`, `giant`, dan `robotic`, dan 25 resep siap pakai.
  - **Ruang** (`space.js`): konvolusi FFT dengan respons impuls yang dibangkitkan di kode (ruangan, aula, katedral, gua, badan gitar dan biola, kabinet amp, speaker telepon dan radio). Ada juga speaker rotari Leslie, pitch shift yang mempertahankan formant suara, dan formant shift.
  - **Ucapan** (`speech.js`): kalimat yang diucapkan dengan suara yang sudah ada di komputer (Windows dan macOS punya; Linux memakai `espeak-ng`), offline, berdiri sendiri atau dicampur ke dalam suara atau soundtrack video, dengan efek yang sama. Ini suara sistem biasa, dalam bahasa yang terpasang.
  - **Output:** WAV, atau satu modul `.js` kecil yang memutar suara di dalam aplikasi atau game tanpa file audio. Modul itu hanya membawa mesin yang dipakai suaranya.
- **`create_video`**: adegan canvas yang digambar frame demi frame, atau halaman HTML beranimasi, dienkode menjadi MP4 (H.264 + AAC), WebM (VP9 + Opus), atau GIF, dengan soundtrack yang dibuat mesin suara atau dari WAV.
- **`create_3d`**: adegan Three.js (r187, tergabung di `public/vendor/three.min.js` oleh `scripts/vendor/three.mjs`, dengan add-on-nya) dirender dengan WebGL di browser headless yang sama (WebGL perangkat lunak bila tidak ada GPU). Format menentukan apa yang keluar: gambar (digambar dua kali ukurannya dan diperkecil, untuk tepi yang bersih), video dengan encoder yang sama seperti `create_video`, atau file model: `.glb` (bentuk, material, tekstur, dan animasi, untuk Blender, game engine, dan halaman web), `.stl` (cetak 3D) atau `.obj`, dengan gambarnya dari empat sisi. Adegan mendapat kit (`lib/media/page/three-kit.js`) untuk hal-hal yang salah pada percobaan pertama: studio foto dengan latar melengkung, tiga lampu dan bayangan lembut, membingkai kamera pada subjek, teks 3D dalam font TrueType apa pun yang terpasang (`page/ttf.js` membaca outline-nya, jadi bahasa Mandarin, Jepang, dan Korea berfungsi offline), kotak membulat, model, tekstur, dan pencahayaan HDR milik pengguna, animasi model selaras dengan video, bloom, dan depth of field. Panduan `skills/3d-craft` mengajarkan cahaya, material, kamera, gerak, dan file model, dengan contoh yang dikerjakan.
- **Film: bidikan, transisi, efek, dan kamera** (`lib/media/page/film/`, untuk `create_video` maupun `create_3d`). Kode mendaftar `scenes`, masing-masing gambar canvas 2D atau adegan Three.js 3D dengan panjangnya dan transisi yang membawanya masuk, sehingga satu video bisa berpindah antara bidikan 2D dan 3D.
  - **75 transisi** (405 nama beserta preset-nya) dalam 16 keluarga cara film berganti bidikan: blend dan dip; wipe dalam 12 bentuk (jam, iris, bintang, hati, pintu lumbung, kerai…); gerakan kamera (push, slide, whip pan, crash zoom, spin, shake cut); kubus 3D, pembalikan kartu, lengkungan halaman, pintu, dan lipatan; light leak, flare, dan defocus; warp cairan, twirl, dan riak; glitch, pita, dan datamosh; potongan yang sadar konten dan memakai subjek atau kedalaman (match cut, morph, subject reveal, pop-out, parallax, ganti latar); stinger yang menutupi potongan (tinta, kuas, kertas terbakar, tetesan cat, kertas sobek, film leader, Polaroid, VHS, bumper logo); pecahan, ubin yang berbalik, debu, dan kain; waktu (slit-scan, gema, zoom Droste, strobo); simulasi (fluida, reaction-diffusion, pixel sorting, automata seluler); tampilan gambar tangan (sketsa, halftone, dither, ASCII); tata letak dan tipografi (layar terbagi, zoom menembus huruf, film strip, rana kamera, jendela aplikasi, tab browser); dan blend frekuensi.
  - **24 efek** untuk seluruh video atau satu adegan, untuk sesaat atau sepanjang waktu: flash, fade, grain, vignette, letterbox, color grade, bloom, aberasi kromatik, VHS, scanline, glitch hit, jejak gema, posterize, dan lainnya. Transisi mana pun juga bisa dipakai sebagai efek.
  - **Rig kamera yang bekerja sama di 2D dan 3D:** gerakan sepanjang keyframe dengan easing, guncangan saat benturan, drift genggam, zoom punch-in, mengikuti subjek (teredam kritis, jadi tidak pernah melampaui), motion blur, dan di 3D orbit menurut sudut, jarak, dan tinggi. Di 2D, guncangan dan roll memperbesar secukupnya agar tepi bingkai tidak pernah terlihat.
  - Lembar pemeriksaan yang diterima AI melabeli titik tengah setiap transisi, setiap efek, dan setiap benturan kamera, dan `check_at` menambah momen. `scripts/film-probe.mjs` memeriksa setiap transisi (dimulai pada bidikan keluar, berakhir pada bidikan masuk, berubah di antaranya, dan tidak pernah merusak satu piksel pun) dan menggambarnya di sebuah lembar. `scripts/film-catalog.mjs` menulis daftar lengkap untuk AI ke `skills/film-transitions` dari kode, dan `skills/film-craft` mengajarkan cara memotong film. Morph difusi (satu hal berubah menjadi yang lain oleh AI) dan penangkapan 3D fotorealistik (Gaussian splat) tidak ada: semuanya digambar oleh kode di PC-mu.
- **AI memeriksa pekerjaannya sendiri.** Gambar kembali kepadanya sebagai gambar, suara sebagai Lembar Suara dan gambar suara yang sama seperti yang didapat suara terlampir (di bawah, *Plugin tersembunyi: pendengaran*), video sebagai 9 frame dari awal sampai akhir, dan model 3D dari empat sisi, sehingga ia bisa memperbaiki yang janggal sebelum menyebutnya selesai.
- **Di obrolan**, setiap file mendapat kartu: gambar terbuka ukuran penuh, suara diputar dengan bentuk gelombangnya, video diputar di tempat (layar penuh juga), model 3D menampilkan empat tampilannya dan **Lihat dalam 3D** memutar modelnya sendiri (seret untuk memutar, gulir untuk zoom), dengan **Tampilkan di Folder**.
- File disimpan di tempat yang kamu minta (`assets/logo.png`, `build/icon.ico`), atau di `media/` pada folder kerja (`Documents\Comedy Harness` bila tanpa folder). File yang namanya ditentukan alat tidak pernah menggantikan yang sudah ada; rewind membatalkannya seperti perubahan lain.
- **Dibuat tampak jadi, bukan seperti percobaan pertama.** Meminta gambar, video, atau 3D memuat panduan keahlian lebih dulu (`skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`): rencana dengan bagian-bagian sebagai angka, palet, satu cahaya, lapisan dari belakang ke depan, pembayangan dan detail untuk gambar; ketukan, easing, kedalaman, teks, akhir yang menahan, dan suara pada ketukan untuk video; cahaya studio, material dengan tepi membulat, kamera yang dibingkai, dan gerak yang berbobot untuk 3D, masing-masing dengan contoh yang dikerjakan. Pada gemma4:e4b, "Generate image of a cat" berubah dari bentuk datar di halaman putih menjadi adegan yang disinari dan dibayangi.
- Panduan untuk AI: `skills/media-studio` (cara kerja alatnya), `skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`, `skills/film-craft` (bidikan, transisi, dan kamera, dimuat bersama panduan video atau 3D saat permintaan menyebutnya) dan `skills/film-transitions` (setiap transisi dan efek beserta opsinya).

<a id="dev-server-preview-desktop-helpers-session-loops-and-new-guides"></a>

## Pratinjau dev-server, helper desktop, loop sesi, dan panduan baru

**Dev server** (`lib/previewmcp.js`), dari `.comedy/launch.json` milik proyek:

```json
{ "version": "0.0.1", "configurations": [
  { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 },
  { "name": "api", "runtimeExecutable": "node", "runtimeArgs": ["server.js"], "autoPort": true, "cwd": "api", "env": { "DEBUG": "1" } }
] }
```

- Tanpa file itu, skrip `dev`, `start`, `serve`, dan `preview` di `package.json` ditawarkan (Vite di 5173, Next dan Nuxt di 3000, Astro di 4321), atau server statis kecil untuk `index.html`.
- `preview_server` memulai satu berdasarkan nama (atau `command` yang diberikan AI, disimpan di `.comedy/launch.json` dengan `save: true`). Ia menunggu hingga 25 detik untuk port, memakai ulang server yang sudah berjalan, dan membukanya di tab Browser obrolan. `autoPort` memilih port bebas dan meneruskannya sebagai `PORT`; variabel lingkungan ikut serta.
- Alat ini juga membaca output server (800 baris terakhir disimpan; `level: "error"` atau `search` untuk memfilter), menampilkan server yang berjalan dan konfigurasinya, dan menghentikan satu.
- **Di tab Browser** AI melihat halaman dengan `web_interact`: cuplikan halaman, klik dan ketikan per elemen, JavaScript, tangkapan layar, log konsol dan jaringan, kotak dan gaya terhitung sebuah elemen, dan `resize` (hanya aplikasi desktop): `mobile` 375×812, `tablet` 768×1024, `desktop` 1280×800, ukuran kustom, atau `reset`. Nama lama `preview_*` tetap berfungsi.
- Alat membaca tidak pernah bertanya. Mengklik, mengisi, dan menjalankan JavaScript pada pratinjau bertanya hanya di Selalu tanya.
- Server berhenti saat obrolannya dihapus atau Comedy Harness ditutup. Panduan `preview-dev` berisi workflow-nya.
- **Secara manual:** strip di bawah bilah alamat tab Browser memulai dan menghentikan server ini, menampilkan lognya, dan mengatur area pandang (lihat [tab Browser](#the-browser-tab-shared-with-the-ai)).

**Helper desktop** (`lib/desktoptools.js`, `lib/builtintools.js`):

- `read_clipboard` dan `write_clipboard` (bertanya dulu).
- `list_windows`: jendela yang terlihat, dengan proses, judul, ukuran, dan posisi.
- `open_application`: aplikasi dengan nama yang ditampilkan Start menu ("Discord", "Spotify"), file, folder, atau alamat (bertanya dulu). Aplikasi yang sudah terbuka dibawa ke depan alih-alih dimulai dua kali; `if_running: "restart"` menutup dan membukanya lagi, `"new"` membuka jendela lain. Tidak butuh folder proyek. Di Mac ia mencari di Applications; di Linux di menu aplikasi, tempat ia bisa membuka aplikasi tetapi tidak menutupnya.
- `present_files`: kartu di bawah panggilan alatnya untuk setiap file yang diserahkan AI (nama dan ukurannya, atau *Tidak ditemukan*), dengan **Tampilkan di Folder**.
- `push_notification`: notifikasi desktop saat pekerjaan panjang selesai.
- `mcp_resources`: mendaftar atau membaca resource dari setiap server MCP yang terhubung sekaligus.
- `list_agents`, `stop_agent`: pembantu dan agen latar belakang yang berjalan untuk obrolan dan sejauh mana kemajuannya, dan menghentikan yang salah arah.
- `enter_plan_mode` / `exit_plan_mode`: AI mengalihkan obrolan ke mode Rencana untuk melihat-lihat, lalu menampilkan rencananya untuk disetujui.
- Alat clipboard, jendela, aplikasi, dan notifikasi berfungsi juga di mode Obrolan. Terminal juga punya semua alat ini.

**Loop sesi** (`/loop`, serta `cron_create`, `cron_list`, `cron_delete` milik AI). `/loop 5m check the build`, atau meminta AI untuk "periksa build setiap 5 menit", membuat loop di obrolan ini:

- `/loop 5m prompt` mengirim prompt sekarang dan lagi setiap 5 menit; `/loop list` mendaftar loop obrolan; `/loop stop <id>` menghentikan satu, `/loop stop` atau `/loop stop all` semuanya.
- Prompt dikirim lagi setiap 15 detik sampai 24 jam (5 menit secara bawaan), hingga 20 kali (maksimum 200).
- Ia terus berjalan selagi obrolan lain ada di layar, melewati giliran saat balasan masih berjalan, dan berakhir saat aplikasi dimuat ulang atau obrolannya hilang.
- Untuk proses dengan jendela tertutup, pakai Otomatisasi. Hanya aplikasi.

**Pemeriksaan Penyiapan** (`/doctor` atau **Pemeriksaan Penyiapan…** di menu folder dan menu judul di aplikasi; `comedy doctor`, atau `/doctor` di REPL CLI): Node.js, Git, login GitHub (token atau `gh`), Ollama, host di `~/.ssh/config`, distribusi WSL, CodeGraph, RTK, dan sandbox OS, masing-masing dengan perbaikan bila ada yang kurang.

**Delapan panduan baru** (`skills/`, dimuat dengan `find_guide` atau dengan menyebut namanya, seperti yang lain):

- `code-review`: bug nyata di diff, cabang, atau pull request, masing-masing dengan file, baris, tingkat keparahan, dan perbaikan; tidak mengedit apa pun.
- `security-review`: hanya temuan yang bisa dieksploitasi di cabang atau pull request, beserta perbaikannya.
- `simplify`: pembersihan kecil yang aman pada kode yang berubah, lalu tes lagi.
- `verify`: membuktikan perubahan bekerja dari ujung ke ujung dan melaporkan buktinya.
- `init-project`: menulis atau memperbarui `COMEDY.md` (atau `AGENTS.md` yang sudah ada) berisi cara membangun, menguji, dan menemukan hal-hal.
- `preview-dev`: dev server dan pemeriksaan pada ukuran ponsel, tablet, dan desktop.
- `autofix-pr`: membuat pull request hijau: pemeriksaan yang gagal dari lognya, konflik, dan komentar tinjauan, diperbaiki dan diperiksa secara lokal.
- `deep-research`: pertanyaan lintas beberapa sumber, diperiksa silang, dengan kutipan.

`git-github` kini mencakup alat GitHub bawaan dan `manage_environment`. Di REPL CLI setiap panduan baru punya perintah (lihat Perintah slash).

<a id="comedy-harness-itself"></a>

## Comedy Harness itu sendiri: panduannya, obrolanmu, pengaturan, dan pengingat

Minta saja apa yang biasanya kamu klik. Ini berfungsi di aplikasi dan di terminal, juga dengan model lokal kecil.

- **Panduannya sendiri** (`app_help`): “Bagaimana cara memasangkan ponselku?” dijawab dari dokumentasi ini, dengan nama tombol yang sebenarnya dan dalam bahasamu. Comedy Chat juga punya ini.
- **Obrolanmu** (`manage_chats`): ganti nama, beri tag, sematkan, arsipkan, atau pindahkan ke proyek, misalnya “arsipkan semua obrolan yang tidak kupakai selama 30 hari”. Penghapusan selalu bertanya, dengan nama obrolannya, dan obrolan itu menunggu 30 hari di **Baru Dihapus**.
- **Pengaturan** (`change_setting`): “pakai paling banyak 20 hasil web”, atau model lain atau upaya lain untuk obrolan ini. Ini selalu bertanya dan menampilkan nilai lama dan nilai baru. Izin, sandbox, kunci, dan alamat server tidak bisa diubah dengan cara ini, karena sebuah situs bisa mencoba membujuk AI melakukannya.
- **Pengingat** (`remind_me`): “ingatkan aku jam 5 sore untuk menelepon ibu”. Saat itu muncul notifikasi, tanpa AI. Semuanya ada di **Otomatisasi**, tempat kamu juga membuat, mengubah, dan menghapusnya, dan di terminal dengan `comedy schedule`. Comedy Harness harus sedang berjalan. Di Windows, **Bangunkan PC untuk otomatisasi** membukanya untuk itu. Pengingat yang terlewat muncul saat dibuka lagi.
- **Komputermu** (`system_info`): memori, kartu grafis, ruang disk kosong, baterai, dan program yang paling banyak memakai memori.

<a id="exact-answers"></a>

## Jawaban persis: dihitung, diurutkan, diundi, dan dikalkulasi

Model menebak saat menghitung. Untuk tugas ini, Comedy Harness mengerjakannya sendiri: di mode Obrolan dan mode Agen, di aplikasi dan di terminal, juga dengan model lokal kecil. Comedy Chat juga memilikinya.

- **Menghitung** (`count_and_sort`): “berapa kata dalam teks ini?” Kata, huruf, karakter, kalimat, dan baris, juga dari file teks yang kamu lampirkan.
- **Mengurutkan, mengacak, dan mengundi** (`count_and_sort`): urutkan daftar, buang yang ganda, acak urutannya, atau undi nama atau angka darinya. Yang mengundi komputer, bukan model.
- **Kata sandi yang hanya kamu lihat** (`make_password`): kata sandi, frasa sandi, atau PIN. Ia menunggu di balik titik-titik di kartu dengan **Tampilkan** dan **Salin**. AI tidak menerimanya, dan tidak disimpan bersama obrolan.
- **Kode QR** (`make_qr`): untuk alamat web, teks, atau Wi-Fi yang bisa dimasuki tamumu dengan memindainya.
- **Menghitung dengan kode** (`calculate_with_code`): “lempar dua dadu 100.000 kali, seberapa sering hasilnya 12?” AI menulis program kecil, dan program itu berjalan di kotak tertutup: tanpa file, tanpa internet, tanpa alat lain. Ia bisa membaca file teks yang kamu lampirkan, misalnya tabel CSV.

<a id="files-documents-and-data"></a>

## File, dokumen, dan data

Alat-alat ini bekerja sama di aplikasi dan di CLI terminal. Alat yang mengubah file mengikuti aturan yang sama dengan menulis file (izin obrolan, Sandbox, aturan jalur), dan `undo_changes` membatalkan perubahannya.

- **Pindahkan, salin, dan hapus** (`move_file`, `copy_file`, `delete_file`): file dan seluruh folder jenis apa pun. Tidak ada yang pernah ditimpa, dan yang dihapus masuk ke Recycle Bin (Trash di macOS dan Linux).
- **File ZIP** (`zip_files`): lihat isinya, ekstrak semuanya atau sebagian, atau buat yang baru. Tidak ada yang ditimpa, dan nama yang akan keluar dari folder dilewati.
- **Mengunduh file** (`download_file`): kamu ditanya dulu, dengan nama, situs, dan ukurannya. Tidak ada yang ditimpa, tidak pernah tersisa file setengah jadi, dan file itu ditandai berasal dari web, seperti yang dilakukan browser.
- **Mencari di dalam dokumen** (`search_files`): juga di file PDF, Word, Excel, dan PowerPoint. Hasilnya menyebut halaman, sheet, atau slide, dan teksnya diingat, jadi pencarian kedua cepat.
- **Ganti nama di kode** (`rename_symbol`): fungsi, kelas, atau variabel di semua tempat yang benar-benar memakainya, dengan server bahasa proyek.
- **Ubah dokumen** (`edit_document`): teks, paragraf, baris tabel, slide, dan sel dari file Word, PowerPoint, atau Excel. Sisanya di file tetap seperti semula.
- **Buat PDF** (`create_pdf`): dari file Word, Excel, atau PowerPoint, file Markdown, halaman web, artefak, gambar, atau teks yang ditulis AI. Word, Excel, PowerPoint, atau LibreOffice yang membuatnya kalau salah satunya terpasang. Tanpa itu, Comedy Harness menata filenya sendiri, dengan tabel, gambar, grafik, dan slide-nya, dan memberi tahu bahwa detailnya bisa tampak berbeda. File yang kamu lampirkan ke obrolan juga bisa.
- **Ubah gambar** (`edit_image`): tulis di atasnya, samarkan wajah, pelat nomor, atau nama, gabungkan beberapa gambar, potong, putar, balik, ubah ukuran, ubah ke PNG, JPEG, atau WebP, atau perkecil filenya. Disimpan sebagai file baru, dan yang disamarkan di sana tidak bisa dikembalikan. Wajah ditemukan tanpa internet di Windows dan macOS. Di Linux, katakan letaknya.
- **Paket lama dan tidak aman** (`check_packages`): “apakah paketku aman?” membaca file paket sebuah proyek (JavaScript, Python, Rust, Go, Ruby, PHP, .NET, Java, Dart, dan Elixir) dan mengatakan paket mana yang punya celah keamanan yang sudah diketahui, versi mana yang memperbaikinya, dan mana yang sudah lama. Yang ditanya adalah OSV.dev dan registri publik, dan mereka hanya menerima nama dan versi paket publik. Tidak ada yang dipasang atau diubah.
- **Ubah suara dan video** (`edit_media`): potong, gabung, konversi, perkecil, ambil suaranya atau satu frame. Ini membutuhkan FFmpeg: kalau tidak ada di komputer, kamu ditanya sebelum diunduh.
- **Lihat isi database** (`read_database`): tabel sebuah file SQLite, atau jawaban satu `SELECT`. Alat ini tidak pernah menulis.
- **Coba API** (`http_request`): metode apa pun, header dan JSON, dan jawaban lengkapnya. Alat ini bertanya sekali per situs web, kecuali di Turbo dan saat membaca dari server di komputermu sendiri.
- **Minta kata sandi atau kunci** (`ask_secret`): kamu mengetiknya di kolom tersembunyi dan AI tidak pernah melihatnya. Perintah di obrolan mendapatkannya sebagai variabel sampai kamu menutup aplikasi; kalau kamu setuju, itu juga ditulis ke file `.env` proyek.
- **Kelola otomatisasi** (`manage_automations`): lihat, ubah, jeda, jalankan, atau hapus dengan memintanya di obrolan.
- **File lampiran yang panjang** (`read_attachment`, `public/attachedtext.js`): file yang lebih panjang dari yang bisa dibaca model sekaligus tidak berakhir dengan galat. Model mendapat bagian awalnya dan bagian yang kamu tanyakan, misalnya halaman 200, lalu mencari atau membaca sisanya sendiri.

<a id="language-servers-auto-format-and-a-map-of-the-project"></a>

## Server bahasa, format otomatis, dan peta proyek

Apa yang dipakai AI untuk memahami dan merapikan kode, untuk setiap model, aplikasi dan CLI.

- **Bawaan** (`lib/codetools.js`, Pengaturan → Umum → **Kecerdasan Kode…**). Setiap server bahasa, formatter, CodeGraph, dan RTK yang tercantum di sana dipasang saat PC belum punya, beberapa detik setelah jendela aplikasi terbuka (`"codeToolsAuto"`, aktif secara bawaan), atau dengan **Pasang yang Belum Ada** (`comedy lsp install` di terminal). Jendela itulah yang memintanya, jadi server yang dimulai sendiri, seperti milik rangkaian tes, tidak pernah mengunduh apa pun. Program yang kamu pasang sendiri dipakai apa adanya. Salinan milik Comedy Harness sendiri masuk ke folder data: yang npm (TypeScript, pyright, server HTML/CSS/JSON, Prettier, Biome, oxfmt) ke `data/lsp`, dan rust-analyzer, clangd, Ruff, CodeGraph, dan RTK (rilis GitHub terbaru mereka, diperiksa terhadap SHA-256-nya bila GitHub mencantumkan), clang-format (wheel PyPI-nya) dan jdtls (build Eclipse) ke `data/tools/<name>`. gopls dibangun dengan `go install` dan csharp-ls dengan `dotnet tool install`. **Tempat Mereka Berjalan:** saat server bahasa butuh Go, .NET SDK, atau Java 21+ dan PC belum punya, itu juga ikut dipasang, ke `data/tools/go`, `data/tools/dotnet`, dan `data/tools/java`: rilis stabil terbaru Go dari go.dev, .NET SDK yang menjadi dasar rilis terbaru csharp-ls (dari build Microsoft, diperiksa terhadap SHA-512-nya) dan runtime Java rilis jangka panjang terbaru dari Eclipse Temurin. Ukurannya besar (Go sekitar 80 MB untuk diunduh, .NET SDK sekitar 340 MB, Java sekitar 60 MB) dan hanya dipakai oleh Comedy Harness: tidak ada yang ditambahkan ke PATH-mu. Server bahasa yang dimatikan tidak butuh apa pun, jadi toolchain-nya tidak diunduh. gopls menemukan Go milik kami setelah milikmu di PATH-nya, csharp-ls mendapat `DOTNET_ROOT`, jdtls berjalan di Java milikmu bila versinya 21 atau lebih baru. Dengan Go milik kami, cache modul dan build yang diisi build gopls tetap di folder data dan dihapus sesudahnya. Selagi berjalan, apa yang mereka simpan juga tetap di `data/tools`: tanpa Go milikmu, cache modul, build, dan gopls masuk ke `data/tools/go-cache`. File run pertama .NET SDK milik kami masuk ke `data/tools/dotnet-home`, dan run pertamanya diminta tidak menambahkan `~/.dotnet/tools` ke PATH-mu dan tidak membuat sertifikat pengembangan HTTPS (`DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=0`, `DOTNET_GENERATE_ASPNET_CERTIFICATE=false`). Tanpa SDK milikmu, cache NuGet masuk ke `data/tools/dotnet-cache`. Yang tetap mendarat di folder penggunamu adalah yang ditulis setiap pemasangan Go dan .NET di sana: penghitung penggunaan Go (di mode lokal tetap di PC dan tidak pernah dikirim), indeks impor kecil milik gopls, dan `NuGet.Config` bawaan NuGet. gofmt dan `dotnet format` datang bersama Go dan .NET SDK itu; rustfmt datang bersama Rust. Pemasangan yang gagal dicoba lagi setelah 6 jam. Tombol **Perbarui** di bilah atas (panah bulat) memperbarui semuanya, bersama server MCP dan pluginmu: rilis yang lebih baru untuk salinan milik Comedy Harness sendiri (Go, .NET SDK, dan Java lebih dulu; gopls dan csharp-ls dibangun lagi hanya bila proxy modul Go atau NuGet punya yang lebih baru), `codegraph upgrade` untuk CodeGraph milikmu dan `winget upgrade` untuk RTK dari winget. `comedy lsp` mendaftarkannya, `comedy lsp install` memasang yang kurang.

- **Server Bahasa** (`lib/lsp.js`, alat `lsp`). Registri bawaan mencakup TypeScript/JavaScript, Python, Rust, Go, C/C++, C#, Java, HTML, CSS, dan JSON. Server yang sudah ada di PATH (`typescript-language-server`, `pyright`, `rust-analyzer`, `gopls`, `clangd`, `csharp-ls`, `jdtls`, keluarga `vscode-*-language-server`…) ditemukan dan dipakai; jika tidak, salinan milik Comedy Harness sendiri yang dipakai. Pengganti rustup untuk `rust-analyzer` (di `~/.cargo/bin` bahkan saat bagian Rust itu tidak terpasang) hanya dihitung bila benar-benar berjalan.
  - **Lebih banyak server:** pengaturan `lspServers`, atau `.comedy/lsp.json` milik proyek, menambahkan milikmu sendiri atau mengubah yang bawaan (entri proyek menang). Setiap entri punya `command`, `args`-nya, dan `extensions` file yang dilayaninya; `false` (atau `"disabled": true`) mematikan server:
    ```json
    { "servers": { "lua": { "command": "lua-language-server", "args": [], "extensions": [".lua"], "languageId": "lua" },
                   "css": false } }
    ```
  - **Error setelah perubahan.** Setelah file diubah, error dan peringatan yang dilaporkan server bahasa yang berjalan untuknya ditambahkan ke hasil alat (`[LSP diagnostics: …]`), sehingga AI langsung melihat impor yang rusak. Perubahan pertama pada file yang servernya ada di PC-mu memulai server itu di latar belakang, sehingga perubahan berikutnya kembali dengan errornya. `"editDiagnostics": false` di `settings.json` mematikan ini.
- **Format otomatis** (`lib/formatter.js`). File yang diubah diformat oleh formatter milik proyek sendiri (`"autoFormat"` di `settings.json`, aktif secara bawaan): Prettier, Biome, atau oxfmt yang terpasang di `node_modules` proyek, atau `gofmt`, `rustfmt`, Ruff, `clang-format`, atau `dotnet format` di PC-mu, jika tidak Prettier, Biome, oxfmt, Ruff, atau clang-format milik Comedy Harness sendiri. Formatter hanya dipakai bila proyek punya konfigurasinya (`biome.json`, konfigurasi Prettier, `go.mod`, `Cargo.toml`, `.clang-format`, `ruff.toml`…), dan tidak pernah dijalankan lewat `npx`. Proyek bisa menentukan sendiri, yang menang: `.comedy/settings.local.json` dengan `{ "autoFormat": true }` (atau `false`). Hasil alat menyebut apa yang diformat, dan `/rewind` tetap berfungsi setelah memformat. Pada preset Sandbox, formatter berjalan di dalam folder proyek dengan batas yang sama seperti perintah.
- **`repo_map`** menguraikan proyek yang belum dilihat AI: file yang paling banyak dipakai (diurutkan menurut berapa banyak file lain yang memakai nama yang didefinisikannya) dengan fungsi, kelas, dan tipe yang didefinisikan masing-masing beserta nomor barisnya, dalam beberapa ribu karakter (`lib/repomap.js`, tanpa parser, tanpa unduhan). `focus` menerima kata dari tugas untuk mengangkat file yang berkaitan dengannya. Ia untuk folder yang belum diindeks CodeGraph; pakai lebih dulu di folder besar yang tidak dikenal, lalu `read_file` bagian yang ditunjuknya. Ia bekerja pada folder di PC-mu, bukan folder SSH atau WSL.
- **Mencari file dan mencari di dalamnya** (`lib/findfiles.js`, `lib/searchfiles.js`): `find_files` mencari file atau folder dari nama, sebagian nama, atau pola (`*.test.js`, `src/**/*.ts`), yang terbaru lebih dulu, dengan ukuran dan tanggal. `search_files` mencari di dalam file dan bisa menampilkan baris di sekitarnya (`context`), membedakan huruf besar (`case_sensitive`), hanya memberi nama atau jumlah (`output`), mencocokkan beberapa baris (`multiline`), dan melanjutkan dari hasil berikutnya (`offset`). Keduanya memberi tahu apa yang dilewati, dan juga berfungsi di folder SSH, WSL, dan Docker.
- **Pencarian struktural**: `search_files` dengan `mode: "ast"` mencocokkan bentuk kode dengan ast-grep (`sg`) bila terpasang: `$NAME` mewakili satu node dan `$$$` sejumlah berapa pun, seperti di `console.log($$$)`. Tanpa `sg`, pola dicocokkan sebagai teks, baris demi baris, dan hasilnya menyebut itu. ast-grep tidak pernah diunduh.

<a id="web-search-more-providers"></a>

## Pencarian web bawaan, dan lebih banyak penyedia

`web_search` tidak butuh kunci, akun, atau pemasangan apa pun. Ini mesin pencari yang bertanya ke mesin pencari lain, seperti SearXNG, tetapi bagian dari Comedy Harness dan sama di Windows, macOS dan Linux (SearXNG butuh Python, dan di Windows juga WSL). Satu pertanyaan dikirim bersamaan ke DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl dan Right Dao, ke Wikipedia, dan bila cocok ke Naver atau Bing News. Programnya berjalan di PC-mu; kata pencarianmu dikirim ke mesin-mesin itu, seperti di browser.

- **Hanya yang cocok.** Beberapa mesin mengirim daftar tentang hal lain, bahkan situs dewasa, ke program yang tidak mereka percaya. Jadi sebuah daftar harus membahas pertanyaannya secara keseluruhan sebelum satu baris pun dihitung, dan mesin yang mengirim daftar seperti itu, menolak, atau meminta pemeriksaan robot dibiarkan dulu untuk sementara. Pemeriksaan robot tidak pernah diakali.
- **Ia membaca halamannya.** Yang terbaik langsung dibuka, dan model mendapat paragraf yang menjawab pertanyaan, bukan hanya satu baris. Bagian itu ditulis dalam Rust (`rust/pages.rs`). Hanya halaman publik yang dibuka, dan dengan **Hanya Situs yang Diizinkan** hanya situs-situs itu.
- **Hanya satu situs, hanya yang baru** (`site`, `since`): “cari hanya di nodejs.org” atau “apa yang terjadi minggu ini”. Halaman dari situs lain atau dari sebelumnya dibuang, dan hasilnya menyebut umurnya jika diketahui.
- **Bertanya kepada sebuah halaman** (`web_fetch` dengan `question`): dari halaman yang panjang, model mendapat bagian yang menjawabnya, bukan hanya awalnya. Sampai enam halaman bisa dibaca sekaligus.
- **Jawaban pasti dari yang mengetahuinya** (`lib/exactplaces.js`, `lib/exactnow.js`): versi terbaru sebuah program berasal dari endoflife.date atau npm, cuaca dari Open-Meteo, dan kurs dari Bank Sentral Eropa (lewat Frankfurter). Mereka hanya ditanya untuk pertanyaan seperti itu, tanpa kunci, dan tidak menerima apa pun selain nama program, tempat, atau mata uangnya.
- **Halaman yang hanya bertanya apakah kamu robot:** AI diberi tahu bahwa ia tidak membaca apa-apa, alih-alih menganggap halaman itu sebagai jawaban. Pertanyaan di Stack Overflow dan paket di npm dibaca lewat jalur yang keduanya buka untuk program (`lib/robotcheck.js`).
- **Berapa banyak hasil.** **Pengaturan → Model & Kunci → Pencarian Web** punya penggeser dengan dua pegangan, dari 1 sampai 50: setiap pencarian membawa paling sedikit angka minimum, dan semua pencarian dalam satu jawaban bersama-sama paling banyak angka maksimum. **Angka Sendiri** menerima angka berapa pun sampai 500. 0 tidak bisa; untuk berhenti mencari, matikan pencarian web. Ini berlaku untuk semua model, di aplikasi, di terminal (`comedy settings web-min 5`, `comedy settings web-max 20`) dan di IDE-mu. Kalau yang cocok di web lebih sedikit, kamu mendapat lebih sedikit.
- **Penyediamu sendiri.** Salah satu dari ini ditanya lebih dulu, dan pencarian bawaan melengkapi yang kurang: **SearXNG** (`searxngUrl` di `settings.json`: alamat instansmu sendiri, dengan output JSON dinyalakan), lalu Tavily, Brave, **Exa**, **Kagi** (token Bot) dan **Perplexity**. Kuncinya masuk ke `searchKeys` (`exa`, `kagi`, `perplexity`, seperti `tavily` dan `brave`), disegel seperti kunci lain dan tidak pernah diekspor.

Kode di `lib/localsearch.js`, `lib/searchsources.js`, `lib/passages.js` dan `lib/searchproviders.js`.

<a id="replies-with-interface-and-web-pictures"></a>

## Balasan dengan antarmuka dan gambar dari web

**Antarmuka di dalam pesan** (`public/genui.js`, `public/genuiview.js`, panduan `interactive-replies`). Model apa pun, termasuk yang lokal, bisa menaruh blok berpagar `ui` di balasannya: deskripsi JSON kecil yang digambar Comedy Harness dengan gayanya sendiri. Tidak perlu panggilan alat, dan tidak ada tulisan model yang dijalankan: di dalam blok tidak ada HTML dan tidak ada skrip, hanya bagian-bagian di bawah ini.

- **Untuk dibaca:** peringkat, tabel (klik judul kolom untuk mengurutkan, juga di tabel Markdown biasa), kolom, kisi, kartu, tab, akordeon, karusel, langkah, lini masa, angka, bilah kemajuan, grafik batang dan garis.
- **Untuk dicoba:** slider, angka, menu, dan sakelar yang menggerakkan hasil langsung lewat rumus (kalkulator pinjaman, grafik yang mengikuti slider), dan kuis yang langsung diperiksa.
- **Untuk menjawab:** pilihan, tombol, dan formulir. Yang kamu pilih terkirim sebagai pesanmu berikutnya, secara terbuka, dan menunggu giliran selama balasan masih ditulis. Yang dikirim sebuah tombol terlihat saat kamu mengarahkan penunjuk ke sana.
- Yang kamu atur disimpan bersama obrolan. Terminal, IDE, Salin, serta ekspor Word, PDF, Markdown, dan HTML mendapat isi yang sama sebagai teks biasa. JSON berantakan dari model kecil diperbaiki; blok yang tidak bisa dibaca ditampilkan apa adanya.

**Gambar dari web** (`find_images`, `lib/webimages.js`). AI menjelaskan apa yang harus terlihat di gambar; Comedy Harness bertanya ke sumber pencarianmu sendiri (SearXNG, Brave), lalu Bing Images di browser bawaan dengan pencarian aman ketat, lalu Openverse dan Wikimedia Commons, dan hanya menyimpan hasil yang judul, halaman, atau nama filenya sesuai dengan deskripsi. Model yang bisa melihat memeriksa kandidatnya sebelum memilih. Kalau tidak ada yang cocok, ia mengatakannya, bukan menampilkan gambar sembarangan.

- Setiap gambar menampilkan situsnya dan menautkan ke halaman asalnya; gambar bebas menyebut pembuat dan lisensinya.
- Gambar diunduh oleh Comedy Harness dan ditampilkan dari PC-mu, jadi sebuah jawaban tidak bisa membuat aplikasi memanggil alamat pilihannya sendiri. Alamat di PC-mu atau jaringanmu ditolak, dan hanya file yang benar-benar gambar yang disimpan.
- Model lokal kecil dan model tanpa alat mendapat gambar yang sudah dicarikan saat kamu minta melihat sesuatu, dalam semua bahasa aplikasi.

<a id="rtk-shorter-command-output-for-the-ai"></a>

## RTK: output perintah yang lebih pendek untuk AI

RTK (Rust Token Killer) adalah program yang menjalankan perintah dan mengembalikan outputnya yang dipadatkan (`git status`, proses tes, build, daftar panjang), sehingga AI membaca lebih sedikit token. Ia bukan server MCP, jadi di sini ia adalah **plugin bawaan** (`lib/rtk.js`): **Kustomisasi → Plugin** mendaftarkannya dengan sakelar nyala/mati dan apa yang sudah dihematnya sejauh ini (`rtk gain`).

- Saat RTK ada di PC-mu (folder winget dan cargo juga dihitung), `run_command` menanyakan `rtk rewrite` untuk setiap perintah. Perintah yang dikenalnya berjalan sebagai `rtk …`, dan hasilnya menyebut itu: `(Ran through RTK: rtk git status)`. Persetujuanmu dan pemeriksaan keamanan menilai perintah seperti yang ditulis AI.
- Hanya program sungguhan yang ditulis ulang: alias dan cmdlet PowerShell sendiri (`ls`, `cat`, `curl`…) bukan program, dan RTK tidak bisa menjalankannya. Shell lain (Git Bash, cmd, WSL) dan preset Sandbox menjalankan perintah seperti yang diketik.
- Tanpa RTK, Comedy Harness memasang salinannya sendiri (rilis GitHub terbaru RTK) bersama program kecerdasan kode lainnya. Bila ada yang salah (timeout, error), perintah berjalan tanpa diubah.
- `comedy rtk` menampilkan statusnya, `comedy rtk on|off` menyalakan atau mematikannya.

---

← [Model dan penyedia](models.md) · [Semua halaman](README.md) · [Plugin tersembunyi](plugins.md) →
