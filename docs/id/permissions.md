<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Izin dan keamanan

Apa yang boleh dilakukan AI tanpa bertanya, batas keras server, Sandbox, aturanmu sendiri, memercayai folder proyek, dan keamanan aplikasi desktop itu sendiri.

**Daftar isi:** [Izin: batas keras, Sandbox, dan aturanmu sendiri](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Memercayai folder proyek](#trusting-a-project-folder) · [Setujui dari ponselmu](#approve-from-your-phone) · [Keamanan aplikasi desktop](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Izin: batas keras, Sandbox, dan aturanmu sendiri

Kartu persetujuan bertanya sebelum sebuah alat berjalan; batas-batas ini berlaku apa pun yang diminta atau disetujui, di server, untuk aplikasi, pembantu, otomatisasi, tab Terminal, dan CLI sekaligus (`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **Yang tetap di dalam Comedy Harness tidak bertanya ke siapa pun**, karena tidak mengubah apa pun di PC-mu: tab Browser-nya, memorinya, otomatisasinya (hanya penghapusan yang bertanya), pembantu, kode di kotak tertutup, dan gambar, suara, atau dokumen baru di folder-nya sendiri. **Selalu Tanya** tetap bertanya. Yang selalu bertanya, apa pun pilihanmu: alat buatan AI, membeli, mengirim, atau menghapus di sebuah situs, mengubah pengaturan, menghapus obrolan, dan unduhan. Izin, sandbox, kunci, dan alamat server tidak pernah diubah oleh AI, bahkan dengan persetujuanmu.
- **Aturan Izin** (pil Izin → Daftar Izin & Daftar Tolak, untuk semuanya atau per proyek), satu per baris: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (bertanya bahkan di Turbo), `allow run_command(npm test)` (berjalan tanpa bertanya), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. Polanya dicocokkan dengan perintah, path file (relatif terhadap proyek, atau lengkap), alamat, atau pencarian, tergantung alatnya. Deny menang atas ask, ask atas allow; unduhan tetap bertanya, dan allow tidak pernah mencabut Sandbox atau daftar tolak.
- **Daftar tolak perintah selalu memblokir**, disetujui atau tidak, dan mencocokkan frasa utuh: `format` menghentikan `format D:` tetapi tidak `git log --format` atau `Format-Table`.
- **Sandbox sekarang sungguhan** (dulu perilakunya persis sama dengan Workspace). File di luar folder kerja tidak dibaca maupun ditulis (folder yang kamu tambahkan ke obrolan tetap bisa dibaca); perintah tidak boleh menyebut path di luarnya (Windows dan program terpasang tidak masalah), keluar dengan `..`, menjangkau folder home, berjalan sebagai administrator, atau mengubah registry, layanan, tugas terjadwal, firewall, atau Windows Defender; dan perintah berjalan tanpa kunci API, token, dan kata sandi yang ada di lingkungan Comedy Harness. File yang tampak seperti rahasia (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example` dan kunci publik tidak masalah) tidak dibaca maupun ditulis oleh AI pada preset ini. Penjaga Unduhan tetap bertanya.
- **Sandbox milik sistem operasi, di atasnya** (Pengaturan → Izin → Sandbox Sistem Operasi; `lib/sandbox.js`). Di Windows, perintah preset Sandbox berjalan sebagai pengguna lokal terpisah, `ComedySandbox`, dengan sedikit hak akses: ia hanya menjangkau folder proyek yang diberikan kepadanya, dilarang membuka file rahasia proyek, dan tidak bisa membaca file milikmu sendiri. Membuatnya butuh hak administrator satu kali (**Siapkan (administrator)**: kamu menjawab prompt UAC Windows; kata sandi acaknya dienkripsi dengan DPAPI), yang sekaligus menyalakan sandbox OS (Hapus mematikannya); sebuah pemberitahuan di bawah pengaturan menjelaskan apa yang berubah saat ia aktif, dan **Uji** memeriksa bahwa perintah di dalamnya tidak bisa membaca folder home-mu. Di PowerShell, proyek tampil sebagai drive `ComedyWork:\` (PowerShell, sebagai pengguna itu, tidak boleh melihat folder di atas proyek, yang adalah milikmu). Ia tidak memblokir jaringan di Windows. Di Linux ia memakai bubblewrap (sistem hanya-baca, folder home disembunyikan kecuali toolchain seperti nvm atau cargo, hanya proyek yang bisa ditulis, file rahasia disembunyikan, tanpa jaringan saat Internet Mati); di macOS memakai sandbox-exec dengan profil yang sama. `comedy sandbox install|uninstall|test` melakukan hal yang sama di terminal.
- **Rahasia dalam Perintah** di luar preset Sandbox (Pengaturan → Izin): diteruskan (bawaan), disamarkan (variabelnya ada, nilainya berupa placeholder), atau dihapus. Proxy yang menukar kembali nilai yang disamarkan untuk situs tertentu sengaja tidak disertakan: untuk HTTPS ia butuh sertifikat root yang dipercaya oleh setiap program (perubahan sistem), dan ia akan membuat Comedy Harness bisa membaca semua lalu lintas mereka.
- **Internet Mati benar-benar mati** untuk alat web milik AI (server juga menolaknya), dan **Sebagian Situs** bertanya untuk situs lain mana pun.
- **Alat web milik AI tidak pernah membuka Comedy Harness itu sendiri** (API-nya menjalankan perintah dan menyimpan obrolanmu), dan juga tidak alamat link-local atau cloud-metadata, termasuk lewat pengalihan. Server lokal yang dimulai AI (`localhost:3000`) tetap terbuka. Setiap panggilan API butuh header milik aplikasi sendiri, termasuk yang hanya membaca, sehingga halaman atau program yang hanya tahu alamatnya tidak bisa membaca obrolan.
- **Lebih banyak unduhan tertangkap**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, apa pun yang dialirkan ke shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, dan skrip `.js`/`.py`/`.sh` yang memasang paket atau menyimpan sesuatu yang diambilnya.

<a id="trusting-a-project-folder"></a>

## Memercayai folder proyek

Penyiapan milik sebuah folder (server `.mcp.json`, `.comedy/hooks.json`, ekstensi proyek, baris `!command` milik keahlian, `.comedy/launch.json`, aturan proyek) bisa menjalankan perintah di PC-mu, sehingga tidak dimuat sampai kamu memercayai folder itu (`lib/trust.js`). Folder di daftar Proyek-mu, atau folder yang itemnya sudah kamu setujui, dianggap tepercaya.

- **Empat status:** tepercaya (disimpan di `trust.json` dalam folder data), sesi (sampai dimulai ulang), dibatasi (hanya-baca: tanpa penyiapan proyek, tanpa penulisan file atau perintah di folder itu), dan tidak tepercaya (belum diputuskan).
- **CLI terminal:** saat pertama kali kamu membuka folder yang belum dikenal, CLI mendaftar isi folder itu dan bertanya `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` langsung menjawab ya. `comedy trust [path]` memercayai sebuah folder, dan `comedy trust list`, `status`, `session`, `restrict`, dan `revoke` (masing-masing dengan path opsional) mengelola daftarnya.
- **Server:** `GET /api/trust?workspace=<folder>` memberi tahu apakah folder itu `needsPrompt`, dan `POST /api/trust` (`workspace`, `state` atau `action: "revoke"`) mengaturnya.
- **Aplikasi:** pesan pertama di folder seperti itu akan bertanya: **Percayai Selamanya**, **Percayai Sampai Aplikasi Ditutup**, atau **Dibatasi (hanya-baca)**. Pengaturan → Izin → **Folder Tepercaya…** mendaftarkannya dengan **Cabut Kepercayaan**.
- **Kunci tersimpan.** `GET /api/keyring/status` memberi tahu apakah kunci bisa dienkripsi di sistem ini; jika tidak, ada `warning` (misalnya dengan `COMEDY_PLAIN_KEYS=1` kunci tetap berupa teks biasa di `settings.json`), yang ditampilkan Pengaturan → Model & Kunci.

<a id="approve-from-your-phone"></a>

## Setujui dari ponselmu

Mati secara bawaan (Pengaturan → Izin → **Setujui dari Ponselmu**); menyalakannya membuka sebuah port di jaringan rumahmu (`lib/phone.js`, `lib/phonealerts.js`). Tanpa akun, dan tidak ada yang lewat internet.

- **Pasangkan sekali:** pindai kode QR, atau buka alamatnya di ponsel dan ketik kode 6 digit. Halaman itu menampilkan permintaan AI dengan **Izinkan** dan **Tolak** selama terbuka, beserta obrolan asalnya. Pertanyaan AI kepadamu tetap di aplikasi. Memasangkan ponsel yang sama lagi tetap memakai satu entri, kamu bisa mengganti namanya di Pengaturan, dan **Lupakan Pasangan Ini** di ponsel juga menghapusnya dari daftar PC-mu.
- **Notifikasi (Android):** browser tidak bisa menampilkan notifikasi dari jaringan rumah, jadi aplikasi gratis dan sumber terbuka [ntfy](https://ntfy.sh) yang melakukannya, tanpa akun. Halaman di ponsel memuat dua langkahnya: pasang aplikasinya, lalu tekan **Hubungkan ntfy**. Sejak itu setiap permintaan menjadi notifikasi dengan **Izinkan** dan **Tolak**, dikirim langsung dari PC-mu ke ponsel, dan hilang begitu dijawab di mana pun.
- **Jika tidak ada yang masuk:** Pengaturan menunjukkan untuk setiap ponsel apakah notifikasinya aktif, dan halaman di ponsel bisa mengirim uji coba. Biarkan ntfy berjalan di latar belakang (beberapa ponsel menidurkan aplikasi), dan tekan **Hubungkan ntfy** lagi jika PC-mu mendapat alamat baru.
- **Di iPhone dan iPad** ntfy tidak bisa menerima notifikasi langsung dari PC, jadi permintaan hanya terlihat selama halaman itu terbuka.
- **Hanya di Wi-Fi yang sama**, kecuali kamu memakai aplikasi jaringan pribadi seperti Tailscale. Koneksinya HTTP biasa: pakai di rumah, bukan di Wi-Fi umum.
- **Comedy Chat di Ponselmu** adalah tombol tersendiri dengan kodenya sendiri: dengan ini [aplikasi Android](install.md#comedy-chat-the-android-app) bisa memakai model di PC-mu, dan tidak ada yang lain. Ponsel yang dipasangkan untuk salah satunya tidak bisa melakukan yang lain.

<a id="desktop-app"></a>

## Keamanan aplikasi desktop

- Halaman berbicara dengan jendela lewat jembatan preload kecil (`electron/preload.cjs`: tombol jendela, pemilih folder), yang diperiksa agar hanya berasal dari halaman milik aplikasi; sebelumnya, ia mengirim pesan konsol yang juga bisa ditulis oleh frame mana pun di halaman.
- Content-Security-Policy: skrip hanya dari Comedy Harness sendiri, tidak ada yang diambil dari atau dikirim ke situs lain, tanpa plugin. Artefak HTML dan MCP Apps dibuka dari skema `comedy-art://` milik aplikasi di aplikasi desktop (alamat pratinjau di browser), origin lain dengan kebijakan ketatnya sendiri.
- Jendela tersembunyi yang membuka halaman untuk AI punya sesi dalam memori sendiri (tanpa penyimpanan aplikasi, cookie hilang saat ditutup), tidak boleh membuka alamat Comedy Harness, dan tidak diberi kamera, mikrofon, atau lokasi.
- **Pemilih folder milik Windows** di aplikasi desktop.
- **Notifikasi**: saat balasan selesai atau butuh persetujuanmu sementara jendela ada di latar belakang (Pengaturan → Umum mematikannya).
- Tugas latar belakang yang dimulai AI (dev server, watcher) dihentikan saat Comedy Harness ditutup; dulu tugas itu tetap berjalan dan menahan port-nya.

---

← [Lingkungan, Git, dan GitHub](git.md) · [Semua halaman](README.md) · [CLI terminal dan perintah](cli.md) →
