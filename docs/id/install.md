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

Cara memulai Comedy Harness (aplikasi desktop, versi browser, atau terminal), membangunnya sendiri, memakai installer, dan memindahkan obrolanmu ke perangkat lain.

**Di halaman ini:** [Memulai](#start-it) · [Penyiapan dan pencopot pemasangan](#the-setup-and-the-uninstaller) · [Membangun ulang aplikasi desktop](#rebuilding-the-desktop-app) · [Membangun dan memakai installer](#building-and-using-the-installers) · [Pindah ke perangkat lain](#moving-to-another-device) · [Letak semua data](#where-things-live)

<a id="start-it"></a>

## Memulai

**Aplikasi desktop (Windows):** buka `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. Seluruh folder `Comedy Harness-win32-x64` bersifat portabel: salin ke mana saja, atau ke USB stick, lalu sematkan `.exe` ke Start atau taskbar. Aplikasi ini tidak butuh Node.js.

**Satu peluncur:** klik dua kali **`Comedy Harness.cmd`**. Peluncur ini membuka aplikasi desktop jika sudah dibangun, dan jika belum, membuka versi browser (`node server.js` di http://127.0.0.1:7777, hanya butuh Node.js 20+).

**CLI terminal (bawaan):** klik tombol `>_` di bagian bawah bilah samping atau ketik `/cli` untuk membukanya di jendelanya sendiri, dengan obrolan dan pengaturan yang sama seperti aplikasi. Dari terminal: `"Comedy Harness.cmd" cli` untuk obrolan interaktif, atau perintah CLI apa pun seperti `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Tautan di prompt:** tempel tautan bersama pertanyaanmu (`https://site.org What is this?`) dan agen membukanya dulu lalu menjawab berdasarkan halaman itu, dengan model apa pun. Tautan yang kamu ketik berubah merah, seperti tautan di jawaban, begitu dipastikan mengarah ke situs sungguhan.

**Memperbarui:** saat GitHub punya rilis yang lebih baru dari salinanmu dan semua pemeriksaannya hijau, tombol **Perbarui** muncul di sebelah kiri mode fokus (dan banner CLI menampilkan `Update Now (run 'comedy upgrade' to update version)`). Perubahan di cabang `main` yang belum masuk rilis tidak menampilkan apa-apa. Tombol itu membawa folder sumber ke rilis tersebut, membangun ulang aplikasi desktop, lalu membukanya lagi. `update.bat` saja menyegarkan paket dan membangun ulang tanpa menarik; `update.bat pull` mengambil dulu ujung `main`.

**Setelah pembaruan**, Comedy Harness terbuka lagi sendiri, di Windows, macOS, dan Linux. Jika pembaruan gagal, versi yang kamu punya yang dibuka. Salinan yang terpasang mengunduh rilis baru, memeriksanya, memasangnya, lalu terbuka lagi; salinan yang tidak bisa ditulisi (paket sistem, AppImage), atau yang foldernya juga berisi berkas lain, memberi tahu di mana berkasnya.

**Layar pemuatan:** saat aplikasi dibuka, aplikasi memeriksa apakah pengaturan, chat, model, alat, dan koneksi internetmu ada dan berfungsi. **Lewati** (atau Esc) langsung menutupnya; matikan di **Pengaturan → Umum**.

Aplikasi desktop dan versi browser menyimpan obrolan di folder yang terpisah (lihat di bawah). Saat aplikasi desktop dimulai, aplikasi itu menggabungkan obrolan dari folder `data/` milik versi browser (salinan yang lebih baru menang), sehingga obrolan yang dibuat di salah satunya muncul di aplikasi. Obrolan disimpan selagi balasan masih mengalir dan sekali lagi saat jendela ditutup, jadi crash atau penutupan mendadak paling banyak menghilangkan beberapa detik. Obrolan yang ditutup di tengah balasan akan memberi tahu saat kamu membukanya lagi ("Balasan ini berhenti saat Comedy Harness ditutup. Kirim “continue” agar dilanjutkan.").

<a id="the-setup-and-the-uninstaller"></a>

## Penyiapan dan pencopot pemasangan

Penyiapan Windows, aplikasi macOS yang dibuka dari image disk-nya, dan, di Linux, **Comedy Harness Setup** di dalam arsip (atau `install.sh` di sana) membuka jendela penyiapan yang sama (`electron/setupmode.js`, `lib/setup/`). Ia menanyakan bahasa dan foldernya, lalu menampilkan daftar centang: **Ollama**, **Obsidian**, **Git**, dan **GitHub CLI**. Masing-masing berasal dari rilis resmi pembuatnya dan dicek dengan SHA-256 yang dicantumkan GitHub (di Windows juga tanda tangan penerbitnya) sebelum dijalankan; yang sudah ada di PC ditandai begitu. Alat milik Comedy Harness sendiri selalu ikut dipasang di folder datanya, supaya nanti tidak ada yang kurang: Node.js bila PC belum punya yang cukup baru, CodeGraph, RTK, serta server bahasa dan pemformat. REA tidak termasuk: aplikasinya memasang REA sendiri saat pertama kali dibuka.

Setelah itu ada panduan untuk Ollama (menjalankannya, mengunduh model, mengobrol di terminal), Obsidian (vault, folder, catatan, Markdown), dan GitHub (akun, `gh auth login`, `gh auth setup-git`, nama dan email-mu), dengan langkah untuk Windows, macOS, dan Linux. **Pengaturan → Umum → Panduan penyiapan…** membuka panduan lain, di dalam aplikasi: cara memakai Ollama, Obsidian, dan GitHub di Comedy Harness (apa yang diklik, dan pertanyaan untuk dicoba yang langsung masuk ke kotak pesan), dengan tombol **Pasang** untuk program yang belum ada di PC. Salinan yang tidak lewat penyiapan (zip portabel, `.deb`) menampilkan panduan itu saat pertama kali dibuka. Penyiapan juga bisa memasukkan perintah `comedy` dan `gh` ke terminalmu, dan aplikasi yang terpasang menyimpan salinan biasa kodenya di folder data, sehingga CLI terminal dan koneksi IDE tetap jalan tanpa folder sumber.

**Mencopot pemasangan** (Aplikasi terpasang, atau **Pengaturan → Umum → Copot Pemasangan Comedy Harness…**) membuka jendela pencopot pemasangan. Ia menghapus semua yang dipasang Comedy Harness di PC: folder aplikasi, file penyiapan yang dipakai untuk memasangnya, program yang diunduhnya, cache, pintasan dan entri Aplikasi terpasang, mulai saat masuk, tautan `comedy://`, koneksi di IDE dan browser, serta perintah `comedy`. Yang tidak bisa dikembalikan setelah dihapus tetap disimpan, kecuali kamu menghapus centangnya: obrolanmu, pengaturan dan kuncimu, file yang dibuat AI untukmu, skill dan aturanmu sendiri di `~/.comedy`, dan pekerjaan yang belum selesai di salinan worktree Git. Program yang dipasang penyiapan (Ollama dengan modelnya, Obsidian, Git) hanya dihapus bila kamu mencentangnya; vault Obsidian dan proyekmu tidak pernah disentuh. Folder aplikasi itu sendiri hilang sesaat setelah jendelanya ditutup. Pencopotan tanpa jendela menyimpan semua yang tidak bisa dikembalikan: `"<dir>\Comedy Harness.exe" --uninstall --silent` (pemasangan yang lebih lama juga punya `"<dir>\uninstall.cmd" /S`).

<a id="rebuilding-the-desktop-app"></a>

## Membangun ulang aplikasi desktop

```bash
npm install
npm run icon
npm run package
```

`npm install` mengunduh Electron (sekitar 110 MB) dan Electron Packager. Versi browser tidak butuh keduanya. Jalankan `npm run app` untuk memulai aplikasi desktop dari kode sumber tanpa mengemasnya.

`npm run package` juga mengatur Electron fuses aplikasi (`scripts/fuses.mjs`: tidak bisa dijalankan sebagai Node biasa, tanpa `NODE_OPTIONS` atau flag inspector, cookie terenkripsi, aplikasi hanya dari `app.asar` miliknya). `npm run package:linux` membangun aplikasi Linux di PC mana pun. `npm run package:mac` butuh Mac, atau Windows dengan Developer Mode atau hak administrator (aplikasi macOS berisi symbolic link, dan Windows hanya mengizinkan keduanya membuatnya).

<a id="building-and-using-the-installers"></a>

## Membangun dan memakai installer

Setiap OS punya skrip installer mandiri opsional di `scripts/installer/` yang hanya memakai alat bawaan OS itu (tanpa mengunduh NSIS, WiX, Inno Setup, atau `appimagetool`). Skrip ini mengambil folder aplikasi yang sudah dikemas (`--app <dir>`, `--out <dir>`) dan tidak pernah menjalankan `electron-packager` sendiri.

- **Windows:** `npm run installer` membangun `dist/Comedy Harness Setup <version>.exe`: program penyiapan kecil dengan ikon dan versi aplikasi, dikompilasi dengan kompiler C# bawaan Windows (.NET Framework 4), dengan aplikasi yang sudah dipaketkan sebagai satu zip di belakangnya. Saat dibuka, ia membongkar aplikasi ke folder sementara di balik jendela kecil berikon aplikasi, lalu membuka jendela penyiapan dari sana. Jendela penyiapan itu sendiri yang menaruh aplikasi di `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, tanpa skrip, tanpa permintaan administrator), dengan pintasan di menu Start (pintasan Desktop opsional) dan entri di **Aplikasi terpasang**. Menjalankan penyiapan yang lebih baru di atas pemasangan yang ada akan memperbaruinya di tempat, dan setiap kali aplikasi dimulai, versi di Aplikasi terpasang ikut diperbarui, juga setelah **Perbarui Sekarang**. Untuk penyiapan tanpa jendela atau lewat skrip: `"Comedy Harness Setup <version>.exe" /S` (ke tempat ia terpasang sebelumnya, atau folder bawaan), dengan `/D=<dir>` serta `/DESKTOP` atau `/NODESKTOP`; `/Q` juga bisa. Pencopotan tanpa jendela adalah `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (dijalankan di macOS) membangun `dist/Comedy Harness-<version>-x64.dmg` dan `dist/Comedy Harness-<version>-arm64.dmg` dengan `hdiutil`, berisi `Comedy Harness.app` dan tautan `/Applications`. Buka `.dmg` lalu seret aplikasinya ke Applications. Aplikasi dan image disk-nya menampilkan ikon aplikasi (`build/icon.icns`, dibuat oleh `npm run icon`); sebelumnya aplikasi Mac memakai ikon Electron.
- **Linux:** `npm run installer:linux` (dijalankan di Linux) membangun `.deb` untuk Debian/Ubuntu (`dpkg-deb`: memasang ke `/opt/comedy-harness/`, peluncur `/usr/bin/comedy-harness` dengan core dump dimatikan lewat `ulimit`, entri `.desktop`, ikon hicolor, dan skrip `postinst` yang mengatur `chrome-sandbox` ke `root:4755`) serta `.tar.gz` per pengguna dengan `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, ikon — tanpa perlu root; di Ubuntu 24.04+ lihat catatan `chrome-sandbox` yang dicetak oleh `install.sh`). Di `.tar.gz`, klik dua kali **Comedy Harness Setup** untuk membuka jendela penyiapan, tanpa terminal. `.deb` membawa data AppStream (`/usr/share/metainfo`), jadi penginstal perangkat lunak tempat ia dibuka menampilkan aplikasi dengan nama dan ikonnya. AppImage tidak dibangun karena butuh `appimagetool` yang harus diunduh.
- **Pembaruan:** GitHub Releases menerbitkan arsip `.zip` portabel (yang diutamakan oleh pembaru otomatis bawaan) sekaligus installer di atas, beserta `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Pindah ke perangkat lain

1. **⇅ Impor / Ekspor → Ekspor → Semua obrolan** menyimpan `comedy-harness-export-YYYY-MM-DD.json`.
2. Salin file itu ke perangkat lain (USB, email, cloud drive…).
3. Di perangkat lain: **⇅ Impor / Ekspor → Impor**, lalu jatuhkan file itu ke sana.

Mengimpor tidak pernah menghapus apa pun. Jika sebuah obrolan ada di kedua perangkat, salinan yang lebih baru yang menang. Jika folder kerja sebuah obrolan tidak ada di perangkat baru, chip folder berubah kuning; klik untuk memilih folder lain.

<a id="where-things-live"></a>

## Letak semua data

- **Aplikasi desktop:** `%APPDATA%\Comedy Harness\data\`
- **Versi browser:** `data/` di sebelah `server.js`

Setiap folder data berisi:

- `sessions/*.json`: satu file per obrolan (milik aplikasi dan milik CLI terminal)
- `checkpoints/<chat>/`: salinan file sebelum AI mengubahnya (untuk Kembalikan dan `/rewind`)
- `settings.json`: pengaturan, termasuk kunci API-mu (kunci tetap di komputer ini, dienkripsi dengan akun Windows-mu). Kunci DeepSeek tunggal yang lama dipindahkan ke daftar kunci baru secara otomatis

Jendela aplikasi desktop tetap berjalan di port lain jika 7778 sedang dipakai. Developer tools-nya terbuka dengan F12, dan Ctrl+R memuat ulang aplikasi.

Atur `COMEDY_DATA` untuk menyimpan data di tempat lain, atau `COMEDY_PORT` untuk mengganti port.

---

[Semua halaman](README.md) · [Fitur](features.md) →
