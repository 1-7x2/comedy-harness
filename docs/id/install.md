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

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Memasang dan memulai

Cara memasang dan memulai Comedy Harness (aplikasi desktop, versi browser, atau terminal), apa yang dilakukan penyiapan dan pencopot pemasangan, dan cara memindahkan obrolanmu ke perangkat lain.

**Daftar isi:** [Memasangnya](#install-it) · [Memulai](#start-it) · [Penyiapan dan pencopot pemasangan](#the-setup-and-the-uninstaller) · [Membangun dan memakai installer](#building-and-using-the-installers) · [Comedy Chat, aplikasi Android](#comedy-chat-the-android-app) · [Pindah ke perangkat lain](#moving-to-another-device) · [Letak semua data](#where-things-live)

<a id="install-it"></a>

## Memasangnya

**Windows**, di PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** dan **Linux**, di terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Perintah ini mengunduh setup dari rilis terbaru, memeriksanya dengan SHA-256-nya, lalu membukanya. Jalankan lagi kapan saja untuk mendapatkan versi terbaru: obrolan dan pengaturanmu tetap ada. File dari setiap rilis, termasuk yang portabel, juga ada di [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Memulai

**Aplikasi desktop:** buka **Comedy Harness** dari menu Start atau desktop (Windows), dari Applications (macOS), atau dari daftar aplikasimu (Linux). Zip portabel tidak perlu penyiapan: ekstrak di mana saja, atau ke USB stick, lalu buka `Comedy Harness.exe` di dalamnya.

**Versi browser:** ketik `comedy serve` di terminal lalu buka http://127.0.0.1:7777. Versi ini bekerja dengan obrolan dan pengaturan yang sama seperti aplikasi. Kalau Windows menahan port itu, versi ini memakai port yang bebas, dan terminal menampilkan alamatnya.

**CLI terminal (bawaan):** klik tombol `>_` di bagian bawah bilah samping atau ketik `/cli` untuk membukanya di jendelanya sendiri, dengan obrolan dan pengaturan yang sama seperti aplikasi. Dari terminal: `comedy` untuk obrolan interaktif, atau perintah CLI apa pun seperti `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Tautan di prompt:** tempel tautan bersama pertanyaanmu (`https://site.org What is this?`) dan agen membukanya dulu lalu menjawab berdasarkan halaman itu, dengan model apa pun. Tautan yang kamu ketik berubah merah, seperti tautan di jawaban, begitu dipastikan mengarah ke situs sungguhan.

**Memperbarui:** saat GitHub punya rilis yang lebih baru dari salinanmu dan semua pemeriksaannya hijau, tombol **Perbarui** muncul di sebelah kiri mode fokus (dan banner CLI menampilkan `Update Now (run 'comedy upgrade' to update version)`). Perubahan di cabang `main` yang belum masuk rilis tidak menampilkan apa-apa.

**Setelah pembaruan**, Comedy Harness terbuka lagi sendiri, di Windows, macOS, dan Linux. Sebuah jendela kecil menunjukkan apa yang sedang dikerjakan sampai aplikasi terbuka lagi. Jika pembaruan gagal, versi yang kamu punya yang dibuka. Salinan yang terpasang mengunduh rilis baru, memeriksanya, memasangnya, lalu terbuka lagi; salinan yang tidak bisa ditulisi (paket sistem, AppImage), atau yang foldernya juga berisi file lain, memberi tahu di mana filenya.

**Dari folder sumber:** di Windows, `update.bat` menutup Comedy Harness dan membangun aplikasi dari kode di folder itu. Jalankan `git pull` dulu, atau pakai `update.bat pull` untuk melakukan keduanya. Jika Comedy Harness juga terpasang di PC-mu, salinan yang terpasang ikut mendapat hasil build yang baru, jadi menu Start membuka versi yang sama. Salinan yang terpasang dibiarkan apa adanya jika lebih baru, jika sedang terbuka, atau jika foldernya ada di cabang selain `main`. Di macOS dan Linux, bangun aplikasinya dengan `npm run package:mac` atau `npm run package:linux`, lalu jalankan `node scripts/installer/installed.mjs` untuk memperbarui salinan yang terpasang.

**Layar pemuatan:** saat aplikasi dibuka, aplikasi memeriksa apakah pengaturan, chat, model, alat, dan koneksi internetmu ada dan berfungsi. **Lewati** (atau Esc) langsung menutupnya; matikan di **Pengaturan → Umum**.

Aplikasi, terminal, dan versi browser berbagi satu folder untuk obrolan dan pengaturan (lihat di bawah), jadi obrolan yang dibuat di salah satunya muncul di yang lain. Obrolan disimpan selagi balasan masih mengalir dan sekali lagi saat jendela ditutup, jadi crash atau penutupan mendadak paling banyak menghilangkan beberapa detik. Obrolan yang ditutup di tengah balasan akan memberi tahu saat kamu membukanya lagi ("Balasan ini berhenti saat Comedy Harness ditutup. Kirim “continue” agar dilanjutkan.").

<a id="the-setup-and-the-uninstaller"></a>

## Penyiapan dan pencopot pemasangan

Penyiapan Windows, aplikasi macOS yang dibuka dari image disk-nya, dan, di Linux, **Comedy Harness Setup** di dalam arsip (atau `install.sh` di sana) membuka jendela penyiapan yang sama (`electron/setupmode.js`, `lib/setup/`). Ia menanyakan bahasa dan foldernya, lalu menampilkan daftar centang: **Ollama**, **Obsidian**, **Git**, dan **GitHub CLI**. Masing-masing berasal dari rilis resmi pembuatnya dan dicek dengan SHA-256 yang dicantumkan GitHub (di Windows juga tanda tangan penerbitnya) sebelum dijalankan; yang sudah ada di PC ditandai begitu. Alat milik Comedy Harness sendiri selalu ikut dipasang di folder datanya, supaya nanti tidak ada yang kurang: Node.js bila PC belum punya yang cukup baru, CodeGraph, RTK, serta server bahasa dan pemformat. REA tidak termasuk: aplikasinya memasang REA sendiri saat pertama kali dibuka.

Setelah itu ada panduan untuk Ollama (menjalankannya, mengunduh model, mengobrol di terminal), Obsidian (vault, folder, catatan, Markdown), dan GitHub (akun, `gh auth login`, `gh auth setup-git`, nama dan email-mu), dengan langkah untuk Windows, macOS, dan Linux. **Pengaturan → Umum → Panduan Penyiapan…** membuka panduan lain, di dalam aplikasi: cara memakai Ollama, Obsidian, dan GitHub di Comedy Harness (apa yang diklik, dan pertanyaan untuk dicoba yang langsung masuk ke kotak pesan), dengan tombol **Pasang** untuk program yang belum ada di PC. Salinan yang tidak lewat penyiapan (zip portabel, `.deb`) menampilkan panduan itu saat pertama kali dibuka. Penyiapan juga bisa memasukkan perintah `comedy` dan `gh` ke terminalmu, dan aplikasi yang terpasang menyimpan salinan biasa kodenya di folder data, sehingga CLI terminal dan koneksi IDE tetap jalan tanpa folder sumber.

**Mencopot pemasangan** (Aplikasi terpasang, atau **Pengaturan → Umum → Copot Pemasangan Comedy Harness…**) membuka jendela pencopot pemasangan. Ia menghapus semua yang dipasang Comedy Harness di PC: folder aplikasi, file penyiapan yang dipakai untuk memasangnya, program yang diunduhnya, cache, pintasan dan entri Aplikasi terpasang, mulai saat masuk, tautan `comedy://`, koneksi di IDE dan browser, serta perintah `comedy`. Yang tidak bisa dikembalikan setelah dihapus tetap disimpan, kecuali kamu menghapus centangnya: obrolanmu, pengaturan dan kuncimu, file yang dibuat AI untukmu, keahlian dan aturanmu sendiri di `~/.comedy`, dan pekerjaan yang belum selesai di salinan worktree Git. Program yang dipasang penyiapan (Ollama dengan modelnya, Obsidian, Git) hanya dihapus bila kamu mencentangnya; vault Obsidian dan proyekmu tidak pernah disentuh. Folder aplikasi itu sendiri hilang sesaat setelah jendelanya ditutup. Pencopotan tanpa jendela menyimpan semua yang tidak bisa dikembalikan: `"<dir>\Comedy Harness.exe" --uninstall --silent` (pemasangan yang lebih lama juga punya `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Membangun dan memakai installer

Setiap OS punya skrip installer mandiri opsional di `scripts/installer/` yang hanya memakai alat bawaan OS itu (tanpa mengunduh NSIS, WiX, Inno Setup, atau `appimagetool`). Skrip ini mengambil folder aplikasi yang sudah dikemas (`--app <dir>`, `--out <dir>`) dan tidak pernah menjalankan `electron-packager` sendiri.

- **Windows:** `npm run installer` membangun `dist/comedy-harness-<version>-windows-x64.exe`: program penyiapan kecil dengan ikon dan versi aplikasi, dikompilasi dengan kompiler C# bawaan Windows (.NET Framework 4), dengan aplikasi yang sudah dipaketkan sebagai satu zip di belakangnya. Saat dibuka, ia membongkar aplikasi ke folder sementara di balik jendela kecil berikon aplikasi, lalu membuka jendela penyiapan dari sana. Jendela penyiapan itu sendiri yang menaruh aplikasi di `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, tanpa skrip, tanpa permintaan administrator), dengan pintasan di menu Start (pintasan Desktop opsional) dan entri di **Aplikasi terpasang**. Menjalankan penyiapan yang lebih baru di atas pemasangan yang ada akan memperbaruinya di tempat, dan setiap kali aplikasi dimulai, versi di Aplikasi terpasang ikut diperbarui, juga setelah **Perbarui Sekarang**. Untuk penyiapan tanpa jendela atau lewat skrip: `"comedy-harness-<version>-windows-x64.exe" /S` (ke tempat ia terpasang sebelumnya, atau folder bawaan), dengan `/D=<dir>` serta `/DESKTOP` atau `/NODESKTOP`; `/Q` juga bisa. Pencopotan tanpa jendela adalah `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (dijalankan di macOS) membangun `dist/comedy-harness-<version>-macos-x64.dmg` dan `dist/comedy-harness-<version>-macos-arm64.dmg` dengan `hdiutil`, berisi `Comedy Harness.app` dan tautan `/Applications`. Buka `.dmg` lalu seret aplikasinya ke Applications. Aplikasi dan image disk-nya menampilkan ikon aplikasi (`build/icon.icns`, dibuat oleh `npm run icon`); sebelumnya aplikasi Mac memakai ikon Electron.
- **Linux:** `npm run installer:linux` (dijalankan di Linux) membangun `.deb` untuk Debian/Ubuntu (`dpkg-deb`: memasang ke `/opt/comedy-harness/`, peluncur `/usr/bin/comedy-harness` dengan core dump dimatikan lewat `ulimit`, entri `.desktop`, ikon hicolor, dan skrip `postinst` yang mengatur `chrome-sandbox` ke `root:4755`) serta `.tar.gz` per pengguna dengan `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, ikon; tanpa perlu root; di Ubuntu 24.04+ lihat catatan `chrome-sandbox` yang dicetak oleh `install.sh`). Di `.tar.gz`, klik dua kali **Comedy Harness Setup** untuk membuka jendela penyiapan, tanpa terminal. `.deb` membawa data AppStream (`/usr/share/metainfo`), jadi penginstal perangkat lunak tempat ia dibuka menampilkan aplikasi dengan nama dan ikonnya. AppImage tidak dibangun karena butuh `appimagetool` yang harus diunduh.
- **Pembaruan:** GitHub Releases menerbitkan arsip `.zip` portabel (yang diutamakan oleh pembaru otomatis bawaan) sekaligus installer di atas, beserta `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, aplikasi Android

Comedy Chat adalah Comedy Harness di ponsel, khusus untuk mengobrol (`android/`). `android/README.md` menjelaskan cara membuatnya dan cara kerjanya.

- **Cara mendapatkannya:** di ponsel, buka [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), unduh `comedy-chat-<version>-android.apk`, lalu buka filenya. Android bertanya sekali apakah browsermu boleh memasang aplikasi, karena aplikasi ini tidak berasal dari Play Store. Butuh Android 8 atau yang lebih baru. Kalau ada versi baru, **Perbarui** muncul di bagian atas aplikasi (`lib/phoneupdate.js`): aplikasi mengunduh dan memeriksanya, Android bertanya kepadamu, lalu versi baru menimpa yang lama. Pertama kali, Android juga bertanya apakah Comedy Chat boleh memasang aplikasi. Obrolanmu tetap ada.
- **Isinya:** Mode Obrolan dengan pencarian web yang berjalan di ponsel itu sendiri, gambar dari web, foto, video (bingkai demi bingkai), dan file yang kamu lampirkan, file Word, Excel, dan PowerPoint, gambar, serta suara yang dibuat AI, Personalisasi, Memori, catur, dan perintah lain untuk obrolan, dalam sepuluh bahasa yang sama. Yang butuh PC tidak ada: folder, perintah, computer use, browser, mode lainnya, serta pembuatan video dan 3D.
- **Model:** model cloud bekerja dengan kunci API. Android mengunci kunci itu di ponsel, dan kunci hanya dikirim ke penyedia itu. Model di PC kamu bekerja lewat Wi-Fi yang sama, tanpa kunci.
- **Menghubungkan PC kamu:** di PC, aktifkan Pengaturan → Izin → **Comedy Chat di Ponselmu** (nonaktif secara bawaan, `lib/phonemodels.js`). Di ponsel, buka Pengaturan → **PC Kamu**, ketuk **Cari PC Saya**, lalu masukkan kode 6 angka, atau pindai kode QR dengan kamera. Setelah itu ponsel bisa memakai model di PC dan tidak ada yang lain: tanpa file, tanpa obrolan, tanpa perintah, dan ponsel tidak bisa mengunduh atau menghapus model.
- **Mudah di ponsel** (`public/phoneways.js`): ketuk nama obrolan untuk menunya, dengan **Cari di Obrolan Ini** dan **Bagikan…**, atau **⋮** di samping obrolan di bilah sisi. Usapan membuka dan menutup bilah sisi. Kamera ada di samping **+**, dan Bagikan di aplikasi lain menaruh teks, tautan, gambar, dan file ke kotak pesan. Yang dibuat AI punya **Buka**, **Simpan Sebagai…**, dan **Bagikan…** di kartunya.
- **Saat memakainya:** PC harus menyala dan Comedy Harness terbuka. Koneksinya HTTP biasa: pakai di rumah, jangan di Wi-Fi umum. Jawaban tetap berjalan saat kamu di aplikasi lain, dan notifikasi memberi tahu saat jawabannya selesai.
- **Datamu terpisah:** obrolan, memori, dan pengaturan hanya ada di ponsel, dan menghapus aplikasinya ikut menghapus semuanya. **Ekspor Semua** menyimpannya dulu dalam satu file. **Impor Semua** membuka file itu di ponsel lain atau di Comedy Harness di PC, dan file dari PC bisa dibuka di ponsel. File yang ditampilkan obrolanmu ikut ke kedua arah.

<a id="moving-to-another-device"></a>

## Pindah ke perangkat lain

**Semua sekaligus:** **Ekspor Semua** di bilah atas menyimpan satu file, `comedy-harness-everything-YYYY-MM-DD.zip`, berisi pengaturan dan Personalisasi, memori, obrolan beserta gambarnya, `Documents\Comedy Harness`, plugin, serta agen dan hook buatanmu. Kalau mau, catatan dari vault Obsidian (kamu pilih yang mana) dan kunci API yang dikunci dengan kata sandi juga ikut. Di perangkat lain, apa pun sistemnya, buka file itu dengan **Impor Semua**.

Yang sudah kamu punya di sana tidak diganti: file dengan nama yang sama ditaruh di samping milikmu sebagai “nama (imported)”. Hanya pengaturan yang memakai nilai dari file itu, dan salinan yang lama tetap ada di folder data sebagai `settings-before-import.json`. Alat dan model yang diunduh, log, salinan untuk urungkan, folder tepercaya, dan ponsel yang dipasangkan tidak ada di file. Impor hanya file yang kamu buat sendiri, karena isinya bisa menjalankan program (hook, otomatisasi, server MCP).

**Hanya obrolan:**

1. **⇅ Impor / Ekspor → Ekspor → Semua Obrolan** menyimpan `comedy-harness-export-YYYY-MM-DD.json`.
2. Salin file itu ke perangkat lain (USB, email, cloud drive…).
3. Di perangkat lain: **⇅ Impor / Ekspor → Impor**, lalu jatuhkan file itu ke sana.

Mengimpor tidak pernah menghapus apa pun. Jika sebuah obrolan ada di kedua perangkat, salinan yang lebih baru yang menang. Jika folder kerja sebuah obrolan tidak ada di perangkat baru, chip folder berubah kuning; klik untuk memilih folder lain. Obrolan yang disimpan sebagai HTML atau Markdown bisa diimpor dengan cara yang sama.

<a id="where-things-live"></a>

## Letak semua data

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Setiap folder data berisi:

- `sessions/*.json`: satu file per obrolan (milik aplikasi dan milik CLI terminal)
- `checkpoints/<chat>/`: salinan file sebelum AI mengubahnya (untuk Kembalikan dan `/rewind`)
- `settings.json`: pengaturan, termasuk kunci API-mu (disimpan secara lokal, dienkripsi dengan akun Windows-mu). Kunci DeepSeek tunggal yang lama dipindahkan ke daftar kunci baru secara otomatis
- `logs/crash.log`: apa yang membuat aplikasi, terminal, atau versi browser crash, dengan waktu, versi, sistem, dan tempatnya di kode. File ini muncul saat crash pertama, kunci dihapus darinya, dan tidak ada yang dikirim. **Pengaturan → Umum → Tampilkan Log Crash** membuka foldernya. Comedy Agent punya log sendiri di `~/.comedy-agent/logs/`

Jendela aplikasi desktop tetap berjalan di port lain jika 7778 sedang dipakai. Developer tools-nya terbuka dengan F12, dan Ctrl+R memuat ulang aplikasi.

Atur `COMEDY_DATA` untuk menyimpan data di tempat lain, atau `COMEDY_PORT` untuk mengganti port.

---

[Semua halaman](README.md) · [Fitur](features.md) →
