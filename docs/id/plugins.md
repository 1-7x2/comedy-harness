<p align="center">
  <a href="../zh-CN/plugins.md">中文（简体）</a> |
  <a href="../en/plugins.md">English</a> |
  <a href="../fr/plugins.md">Français</a> |
  <a href="../de/plugins.md">Deutsch</a> |
  <a href="../id/plugins.md">Bahasa Indonesia</a> |
  <a href="../ja/plugins.md">日本語</a> |
  <a href="../ko/plugins.md">한국어</a> |
  <a href="../pt/plugins.md">Português</a> |
  <a href="../ru/plugins.md">Русский</a> |
  <a href="../es/plugins.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Plugin tersembunyi

Plugin tanpa tombol atau pengaturan yang bekerja untuk setiap model: penglihatan bawaan, pemilih warna, frame video, melihat video lebih dekat, pendengaran, serta permainan kata dan lelucon.

**Di halaman ini:** [Plugin tersembunyi: penglihatan bawaan](#hidden-plugin-built-in-vision) · [Plugin tersembunyi: pemilih warna](#hidden-plugin-the-colour-picker) · [Plugin tersembunyi: frame video dan nomor gambar](#hidden-plugins-video-frames-and-picture-numbers) · [Plugin tersembunyi: melihat video lebih dekat](#hidden-plugin-looking-closer-at-a-video) · [Plugin tersembunyi: pendengaran](#hidden-plugin-hearing) · [Plugin tersembunyi: permainan kata dan lelucon](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Plugin tersembunyi: penglihatan bawaan

Berfungsi untuk setiap AI di Comedy Harness (model lokal dan cloud, setiap mode, agen pembantu, dan CLI terminal), dengan dua cara:

- **Model tanpa penglihatan bawaan:** lampirkan gambar dan chip-nya berkata *Model ini tidak mendukung gambar. Pakai penglihatan bawaan Comedy Harness sebagai gantinya? Hasilnya tidak akan 100% akurat.* Jawab ya dan Comedy Harness mengukur setiap gambar di obrolan itu dari pikselnya; laporan lengkapnya (dengan gambar warna: satu huruf per titik yang menyebut warnanya, `R` merah, `B` biru, `D` hitam, `W` putih…) ikut bersama gambar. Tangkapan layar browser, pratinjau, e2e, dan layar juga diukur supaya model buta bisa memeriksanya.
- **Model dengan penglihatan bawaan (sumber ganda yang senyap):** berjalan diam-diam di latar belakang tanpa peringatan atau kartu yang terlihat, memberi model gambar mentah sekaligus pengukuran ringkas yang presisi hingga piksel (dimensi eksak, palet hex/RGB eksak, pemisah tata letak, padding/pemusatan teks, rasio kontras WCAG, metadata EXIF/PNG, OCR multi-lintasan dengan kotak piksel, tabel yang direkonstruksi, dan diff piksel + teks eksak saat membandingkan gambar). Tangkapan layar alat dan browser juga mendapat pengukuran pendamping yang senyap.

Model mana pun dengan alat (berpenglihatan atau tidak, aplikasi atau CLI) juga bisa memanggil `look_at_image` pada gambar atau file gambar terlampir untuk memperbesar sebuah `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), memperbesar otomatis ke teks dengan `find_text`, membaca warna eksak pada `points`, memeriksa padding UI (`show: "layout"`), atau membandingkan piksel dua gambar (`compare` / `show: "diff"`).

Pengukurannya dibangun dari alat EveryInk yang dialihkan ke JavaScript (`lib/vision/`, bawaan Node ditambah dekoder gambar Windows dan helper OCR hangat yang persisten):

- detail gambar, metadata DPI/PNG, cahaya, pemotongan eksposur, ketajaman & kedalaman bidang, EXIF (kamera, tanggal, panjang fokus, apertur, rana, ISO, keberadaan GPS);
- latar belakang (pemindaian latar belakang EveryInk dan "rethink"), kotak subjek utama, dan zona spasial 3×3 untuk foto;
- pemisah tata letak struktural (pembagian header/sidebar/footer) serta area/bentuk (termasuk pil dan bingkai berborder) dengan padding teks bagian dalam dan offset pemusatan yang eksak;
- OCR multi-lintasan (Standard, Pixel Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble, Inverted, Binarized) dengan penilaian multibahasa yang sadar CJK/Sirilik/kode, kotak baris, warna hex fg/bg, peringkat kontras WCAG, dan tabel multi-kolom yang direkonstruksi;
- diff visual piksel + teks multi-gambar (kemiripan %, kotak pembatas yang berubah dengan warna sebelum→sesudah, teks yang ditambah/dihapus/diubah);
- palet warna yang disempurnakan, gambar warna (di bawah), gambar kecerahan ASCII bila diminta (`show: "ascii"`), kontur Sobel, semuanya dengan penggaris piksel, dan warna eksak pada titik (milik pemilih warna, di bawah).

**Gambar warna** (2026-12-09, gagasan pengguna): setiap huruf menyebut warna titiknya sendiri: `R` merah, `O` oranye, `Y` kuning, `G` hijau, `T` teal/sian, `B` biru, `P` ungu, `M` merah muda/magenta, `C` cokelat (chocolate, karena `B` adalah biru), `W` putih, `S` abu-abu (silver, slate), `D` hitam (dark). Huruf kecil adalah warna yang sama dengan nuansa lebih gelap (`b` biru dongker, `r` merah tua, `s` abu-abu tua, `w` abu-abu muda). Detail yang digambar di atas latar (teks, garis) menang atas titiknya saat menutupi 12% darinya, jadi teks hitam di atas putih terbaca `WDWDW`. Legenda memberi hex masing-masing huruf di gambar itu. *Yang diterima model sebagai gambar* pada kartu menampilkan huruf-huruf di atas warnanya.

Penglihatan bawaan tidak bisa mengenali apa sebuah objek, orang, atau hewan itu, dan laporan untuk model buta menyatakannya dengan jelas. Pertanyaan tentang gambar juga mendapat baris pengukuran terfokus yang ditempatkan tepat di sebelah pertanyaannya. Kode: `lib/vision/`, `public/plugins/vision.js`. Pembaca teksnya milik Windows atau Apple sendiri; di Linux Tesseract, setelah kamu memasangnya (`sudo apt install tesseract-ocr`). Di Linux, terminal dan versi browser membuka file JPEG dan WebP dengan ImageMagick, GTK, atau ffmpeg, mana yang ada.

<a id="hidden-plugin-the-colour-picker"></a>

## Plugin tersembunyi: pemilih warna

Tidak ada model yang menebak warna dengan mata: `pick_color` (setiap model, aplikasi dan CLI, `lib/vision/pick.js`) membaca warna dari piksel, HEX dan RGB lebih dulu dan setiap format lain dengan `formats: "all"` (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, desimal, 0x, ARGB Android/Flutter, SwiftUI, UIKit, Unity, xterm-256 dan true colour, nama CSS terdekat, kontras WCAG). Berikan `points` ("x,y; x,y"), `find_text` (warna sebuah teks dan apa yang ada di bawahnya), sebuah `region`, atau tidak sama sekali untuk peran warna gambar: latar belakang, permukaan, hingga tiga aksen, teks, apa yang digambar di atas aksen, gradien, dan variabel CSS siap pakai.

Kompresi dibersihkan, karena JPEG mengubah satu warna menjadi banyak:
- sebuah titik diukur pada area rata tempatnya berada (magic wand dari titik itu, tidak pernah melintasi tepi), bukan satu piksel; jawabannya menyebut apa yang ada di bawahnya: satu warna eksak, noise (berapa nuansa, seberapa berjauhan), gradien (ke arah mana), detail tipis (goresannya, bahkan dari titik di tepinya yang anti-alias) atau tepi (sisi tempatnya berada, dan sisi lainnya);
- warna gambar hanya menghitung piksel rata, setiap area yang dicat diukur sendiri (sebuah halaman dan kartu yang berjarak dua langkah tetap dua warna); gradien dan detail tipis ditemukan terpisah dari campuran;
- JPEG menggeser seluruh area rata satu atau dua langkah (terukur: 2 pada kualitas 70, 3 pada 35); tabel kuantisasi file sendiri menyebut seberapa jauh, dan warna desain (palet Tailwind, nama CSS, putih dan hitam murni) hanya diambil dalam jarak itu, dengan nilai terukurnya di sebelahnya. Pada gambar uji dengan kualitas 70, latar belakang, kartu, tombol, kuning, dan gradien kembali sebagai warna aslinya yang eksak;
- teks tipis di JPEG mempertahankan kecerahannya tetapi kehilangan rona untuk selamanya (di bawah pembulatan file sendiri), dan jawabannya menyebutnya.

Pesan yang membuat sesuatu dengan warna sebuah gambar ("buat UI dengan warna gambar ini", "buatkan website pakai warna gambar ini", "この画像の色で作って"; 10 bahasa) atau meminta kode warna mendapat warna yang dipilih sebelum model mulai, dalam catatan tersembunyi di sebelahnya, sehingga model yang tidak pernah memanggil alat pun memakainya. Kode: `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Plugin tersembunyi: frame video dan nomor gambar

- **Frame video** (Pengaturan → Umum → *Tampilkan video ke AI frame demi frame*, aktif secara bawaan): video terlampir menjadi frame-frame-nya, 5 per detik (satu setiap 0,2 detik, paling banyak 300; video yang lebih panjang disebar sepanjang durasinya). Frame yang tampak sama dengan frame yang disimpan sebelumnya dikirim sekali, dan tag-nya menyebut nomor frame mana yang diwakilinya. Sebelum setiap permintaan, frame ditata di beberapa lembar kontak (2×2 sampai 4×4, grid lain untuk video tinggi dan sangat lebar), tag setiap frame (`clip.mp4 #12 frame`) dan waktunya ditulis di bawahnya, jadi semenit video hanya beberapa gambar. Berapa lembar yang diterima model mengikuti jendela konteksnya; bila tidak semua frame muat, ia mendapat frame kunci (pertama, terakhir, satu per 5 detik, perubahan terbesar). Di obrolan, **N frame** di bawah video membuka setiap frame beserta tag-nya. Bila dimatikan, video memberi 8 frame diam seperti sebelumnya. Trek suaranya diukur oleh plugin pendengaran (di bawah).
- **Nomor gambar**: gambar diberi nomor menurut urutan kamu melampirkannya di obrolan (**Gambar 1**, **Gambar 2**…), ditampilkan di bawah setiap gambar dan dikirim ke model setelah masing-masing. *"Lakukan seperti gambar 1, sekarang jadi seperti gambar 2"*, *"pakai gambar 4-9"*, *"gambar terakhir"*, *"frame 12"* dan *"frame 10-20"* dibaca dalam 10 bahasa aplikasi, dan catatan tersembunyi menyebut gambar atau frame mana yang dimaksud (atau bahwa salah satunya tidak ada). Sebuah gambar mempertahankan nomornya selamanya.

Keduanya berfungsi untuk setiap model yang bisa melihat gambar, lokal dan cloud; Ollama, yang tidak bisa menaruh teks di antara gambar, mendapat catatan yang mendaftarkannya berurutan. CLI terminal juga menomori gambar tetapi tidak bisa membaca frame video (tidak ada browser di sana). Kode: `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Plugin tersembunyi: melihat video lebih dekat

Lima frame per detik cukup untuk mengikuti apa yang terjadi, tetapi tidak untuk membaca stack trace di sudut atau melihat apa yang terjadi di antara dua frame. Selama sebuah obrolan punya video, AI mendapat tiga alat yang membaca video itu lagi, di halaman aplikasi, dari file-nya sendiri:

- **`inspect_frame`**: satu frame dalam ukuran penuh (video besar paling banyak 2048 px), lewat tag-nya (`frame: 12`) atau sebuah waktu, atau sebuah wilayahnya (`x 900-1280, y 620-720`, `top right quarter`, persentase), diperbesar hingga 4× agar teks kecil bisa dibaca.
- **`scrub_clip`**: rentang pendek pada 6 sampai 30 frame per detik dalam satu lembar, setiap petak dengan tag-nya (`clip.mp4 #11 frame`, atau `clip.mp4 after #11` di antaranya) dan waktunya (`0:02.15`) di bawahnya. Rentang yang terlalu panjang untuk lajunya dipotong, dan jawabannya menyebut di mana.
- **`diff_frames`**: apa yang berubah di antara dua frame (atau wilayah yang sama dari keduanya), diukur dengan perbandingan penglihatan bawaan: seberapa banyak berubah, area yang berubah dari yang terbesar dengan warna sebelum dan sesudahnya, dalam piksel video itu sendiri, dan di Windows teks yang berubah (hanya di tempat piksel berubah, jadi baris kecil yang terbaca dua cara tidak dilaporkan sebagai perubahan). Model yang bisa melihat mendapat dua frame berdampingan dengan area yang berubah diberi garis tepi dan nomor.

Model yang tidak bisa melihat mendapat laporan terukur penglihatan bawaan sebagai ganti gambar (wilayah diperbesar dulu, sehingga pembaca teksnya benar membaca teks kecil), dan tanpa `scrub_clip`. Video disimpan saat dilampirkan, di penyimpanan plugin pendengaran (`DATA/sounds`, paling banyak 200 MB per file dan 2 GB seluruhnya, yang terlama tidak dipakai keluar lebih dulu): dengan trek suaranya bila itu diukur, atau sendirian bila tidak ada. Obrolan dari sebelumnya, atau video yang sudah dihapus, tetap punya alatnya: alat itu menyatakan dengan jelas bahwa aslinya sudah hilang dan video harus dilampirkan lagi. CLI terminal tidak punya browser, jadi di sana alatnya menyatakan butuh aplikasi. Kode: `public/plugins/videotools.js` (rencana, teks, definisi alat), `public/app.js` (`runVideoTool`), `lib/videotools.js` (route perbandingan), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Plugin tersembunyi: pendengaran

Tidak ada model di sini yang mendengar suara, dan Comedy Harness tidak memakai input audio milik penyedia mana pun, jadi setiap model mendapat hal yang sama: suara yang diubah menjadi pengukuran yang bisa dibacanya dan gambar yang bisa dilihatnya. Lampirkan suara (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF dan sisanya, hingga 15 menit dan 200 MB) dan chip-nya menampilkan panjang dan kerasnya. Trek suara video diukur dengan cara yang sama, setelah frame-nya.

- **Lembar Suara** (teks, untuk setiap model): panjang, kanal, dan sample rate; kekerasan menurut standar siaran (LUFS terintegrasi BS.1770, rentang kekerasan, momen terkeras, true peak); clipping beserta waktunya; bagian sepi, jeda, pembuka, dan ekor; stereo (seberapa mirip kedua sisi, apa yang hilang di mono, bagian yang berlawanan fase); di mana energi berada dari sub-bass hingga udara dibandingkan dengan noise merah muda; ketukan (BPM beserta seberapa yakin, onset); nada dasar; melodi (garis nada utama sebagai not beserta waktunya, seberapa meleset penalaannya); dan linimasa singkat bagian-bagiannya, masing-masing dengan kekerasan, kecerahan, dan not utamanya. Ketukan dan nada dasar menyebut seberapa yakin mereka, dan bila tidak yakin lembar itu menyebutnya (*tidak ada ketukan tetap*, *tidak dinilai*) alih-alih menebak.
- **Gambar Suara** (untuk model yang bisa melihat gambar): satu gambar berlabel dengan bentuk gelombang yang clipping-nya ditandai merah, spektrogram pada sumbu frekuensi musikal (log) dengan garis nada digambar di atasnya, dan kekerasan sepanjang waktu terhadap tanda -14 dan -23 LUFS. **Gambar Suara** di bawah suara yang terkirim membukanya.
- **`listen_to_sound`**: mendengarkan lebih dekat sebuah bagian (`start`, `end` dalam detik), sebuah pita (`low_hz`, `high_hz`, mis. hanya bass atau hanya rentang suara manusia), atau menaruh dua suara berdampingan (`compare_with`). Ia mendapat lembar baru hanya untuk bagian itu, dan di aplikasi gambarnya juga. Berfungsi di aplikasi dan CLI terminal.
- **Yang tidak bisa dilakukannya**: ia tidak mengubah ucapan menjadi teks atau menyebut apa yang membuat suara (anjing, gitar, suara manusia); keduanya butuh unduhan model, dan lembarnya menyatakannya dengan jelas.
- **Di Mana ia mendekode**: aplikasi mendekode di halaman (Web Audio) dan mengukur di worker latar belakang; file asli disimpan untuk `listen_to_sound` (`DATA/sounds`, paling banyak 2 GB, yang terlama keluar lebih dulu), dan milik video terlampir untuk alat video (di atas). CLI terminal membaca WAV sendiri dan format lain dengan ffmpeg (`COMEDY_FFMPEG`), atau `afconvert` di macOS.

`create_sound` memeriksa hasil renderannya sendiri dengan Lembar Suara dan gambar yang sama. Kode: `public/hearing/` (pengukuran, gambar, worker, sisi halaman), `public/plugins/hearing.js` (lembar, alat, dan aturan), `lib/hearing.js` (sisi Node: WAV, ffmpeg, penyimpanan suara).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Plugin tersembunyi: permainan kata dan lelucon

Dua plugin membantu soal lelucon dan plesetan yang mirip bunyi, untuk setiap AI di Comedy Harness (model cloud dan lokal, setiap mode, agen pembantu, dan CLI terminal). Keduanya tanpa tombol, pengaturan, atau entri Keahlian. Keduanya **mati sampai kamu memberi tag pada pesan**: tulis `/j` (bercanda) atau `/hj` (setengah bercanda) sebagai kata tersendiri, seperti `why did the chicken cross the road /j`. Kode dalam backtick atau blok kode tidak dihitung sebagai tag. Tanpa tag, kata-katamu dibaca apa adanya, sehingga pesan biasa tidak pernah dianggap plesetan, dan AI tidak menjawabnya seperti lelucon bapak-bapak. AI juga bisa meminta bantuan yang sama sendiri saat ia melihat lelucon: ia memuat panduan bawaan `skills/jokes-and-wordplay` dengan `find_guide`. Big Brain (di bawah) bukan bagian dari ini dan tetap membaca setiap pesan. Pada pesan bertag, setiap plugin menambahkan aturan singkat ke system prompt dan membaca pesannya; bila menemukan sesuatu, catatan tersembunyi dikirim ke model di sebelah pesanmu. Keduanya bekerja di banyak bahasa: bahasa tiap pesan dideteksi (Indonesia/Melayu, Spanyol, Portugis, Prancis, Jerman, Italia, Belanda, Tagalog, Turki, Polandia, Vietnam, Rusia, Yunani, Jepang, Korea, Mandarin, Inggris) dan model diminta menjawab dalam bahasa itu.

- **Permainan kata** (`public/plugins/wordplay.js`): membaca pesanmu "dengan lantang", dalam bahasanya sendiri, dan mengenali kata yang ditulis seperti bunyinya:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - huruf yang dilafalkan menurut cara setempat: Indonesia *Cet Ge Pe Te*, Spanyol *Chat Ge Pe Te*, Jerman *Tschätt Dschi Pi Ti*, dan Prancis *chat, j'ai pété* (bunyi ChatGPT dalam bahasa Prancis);
  - nama dalam aksara lain: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; ditambah nama Mandarin seperti 通义千问 (Qwen) dan 豆包 (Doubao);
  - singkatan obrolan dan plesetan angka: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, *520* Mandarin (aku cinta kamu) dan *鸭梨* (压力, stres), *8282* Korea (cepat), *555* Thai (hahaha).
  Kalimat biasa dibiarkan di setiap bahasa ("teach her how to code", "Gemas banget", コーヒーを飲みたい). Jika model kecil hanya menggemakan ejaan plesetan tanpa menunjukkan ia mengerti, nama aslinya dimasukkan ke balasannya.
- **Lelucon** (`public/plugins/jokes.js`): mengenal sekitar 330 lelucon klasik, teka-teki, dan rayuan (bapak-bapak, plesetan, anti-lelucon, gelap, absurd, datar/deadpan, satu kalimat, programmer, sains, AI, knock-knock), sekitar 60 di antaranya dalam bahasa Indonesia, Spanyol, Portugis, Prancis, Jerman, Italia, Rusia, Jepang, Korea, dan Mandarin, masing-masing dengan alasan mengapa lucu. Ia juga mengenali bentuk lelucon baru di bahasa-bahasa itu ("¿Qué le dijo…?", "Apa bedanya…?", "Quel est le comble…?", "Treffen sich zwei…", "왕이 넘어지면?", "小明…").
  - Pembuka lelucon ("Kenapa ayam menyeberang jalan?", "Kenapa matahari tenggelam?") mendapat punchline-nya lebih dulu, bukan ceramah; balasannya diperiksa dan diulang sekali jika punchline-nya tidak ada. Pembuka yang tidak dikenal mendapat punchline karangan.
  - Lelucon yang kamu ceritakan mendapat reaksi seperti dari seorang teman, tanpa pengecekan fakta. Lelucon gelap dianggap lelucon (tetapi pesan yang terdengar seperti kesusahan sungguhan, dalam bahasa mana pun di antaranya, tidak pernah dianggap sebagai lelucon).
  - Lelucon knock-knock dimainkan bergiliran, siapa pun yang menceritakannya, dan dalam bahasa yang benar ("Tok tok" → "Siapa?", "Toc toc" → "¿Quién es?", "Klopf klopf" → "Wer ist da?").
  - **Permainan teka-teki**: "beri aku teka-teki" / "tebak-tebakan dong" → AI mengajukan satu dan menunggu; tebakan salah mendapat petunjuk tanpa jawabannya, yang benar mendapat sorakan, "aku menyerah" mendapat jawabannya.
  - "Aku tidak paham" / "gak ngerti" / "no lo entiendo" menjelaskan lelucon terakhir: ekspektasinya, kata yang membaliknya, mengapa itu lucu.
  - "Ceritakan lelucon gelap / bapak-bapak / absurd / programmer (tentang X)", rayuan, atau plesetan mendapat cara kerja jenis itu, kata-kata semirip bunyi untuk menyusun plesetan, dan lelucon klasik yang cocok dalam bahasamu bila bukunya punya. "Roast aku" mendapat roast yang bersahabat.
  - Lelucon murni tidak butuh pencarian web atau alat, jadi "Kenapa presentasi PowerPoint menyeberang jalan?" tidak membuat PowerPoint. Pesan yang hanya mungkin lelucon tetap mendapat pencarian dan alat.
- Bagian bersama: `lang.js` (pesan memakai bahasa apa), `sound.js` dan `sound-intl.js` (ejaan → bunyi di setiap bahasa dan aksara, dan seberapa dekat dua bunyi), `lexicon.js` dan `lexicon-intl.js` (daftar kata, nama, homofon, makna ganda, slang, dan plesetan angka), `jokebook.js` (lelucon dan bahan plesetan), `jokes-intl.js` (bentuk lelucon di bahasa lain), `index.js` (yang dipanggil `app.js` dan `cli.js`).
- `public/textrules.js` (aturan yang diterima setiap model) juga mengenal bahasa lain: aturan untuk membalas dalam bahasa pengguna, relevansi pencarian yang membuang kata-kata kecil tiap bahasa dan mengabaikan aksen, "cari dulu" untuk pertanyaan fakta seperti *Sebutkan 5 karakter Silksong* atau *¿Quién creó Undertale?*, dan pencarian obrolan sebelumnya untuk *kemarin kita bahas…* atau *¿te acuerdas…?*.

---

← [Alat bawaan](tools.md) · [Semua halaman](README.md) · [Lingkungan, Git, dan GitHub](git.md) →
