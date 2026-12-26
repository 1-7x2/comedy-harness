<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Model dan penyedia

Model Ollama lokal, server model lain di PC ini, 36 penyedia cloud, harga, upaya berpikir, dan apa yang dilakukan Comedy Harness agar model lokal kecil bisa memakai alat.

**Di halaman ini:** [Penyedia model](#model-providers) · [Server model dan harga](#model-servers-and-prices) · [Upaya berpikir untuk model cloud](#thinking-effort-for-cloud-models) · [Jendela konteks model lokal mengikuti PC ini](#context-window-for-local-models-follows-this-pc) · [Pemanggilan alat dengan model lokal](#tool-calling-with-local-models) · [Model kecil: panggilan yang tangguh, tetap pada tugas, menyelesaikan dengan jujur](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Penyedia model

Pilih penyedia di **Pengaturan → Model & Kunci**, tempel kuncinya, dan modelnya muncul di pemilih model. Kunci hanya disimpan di `settings.json` PC ini, ditambahkan oleh server lokal (halaman tidak pernah melihatnya), dan hanya dikirim ke penyedia itu. Di Windows kunci **dienkripsi saat disimpan** dengan akun Windows-mu (DPAPI, `lib/secrets.js`): kunci API, kunci pencarian web, dan token di environment dan header server MCP. Hanya akun Windows-mu di PC ini yang bisa membacanya kembali, jadi `settings.json` yang disalin tidak berisi kunci yang bisa dipakai (di PC atau akun lain kunci dianggap hilang: tempel lagi). Kunci yang disimpan sebelumnya dienkripsi pada saat mulai berikutnya. Sebelum kunci disimpan, penyedianya ditanya dulu (`lib/keycheck.js`), di sini dan dengan `comedy keys add`: kalau ditolak, kunci tidak disimpan. Tidak ada model yang dijalankan dan tidak ada biaya. Tanpa internet kunci tetap disimpan, dan aplikasi mengatakan bahwa kunci tidak bisa diperiksa. NVIDIA dan OpenCode Go baru melihat kunci saat ada permintaan sungguhan, jadi di sana kunci yang salah baru ketahuan di obrolan pertama.

| Gaya API | Penyedia |
|---|---|
| Kompatibel dengan OpenAI | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi for Coding, Z.AI (+Coding CN), Qwen Token Plan (3 wilayah), Xiaomi MiMo (+3 paket token), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen dan Go, Cloudflare Workers AI dan AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

URL dasar Cloudflare dan Azure berisi `{PLACEHOLDER}` (ID akun, ID gateway, atau nama resource) yang harus diisi. Langganan yang hanya bisa dimasuki aplikasinya sendiri (GitHub Copilot, ChatGPT/Codex, Radius) tidak disertakan.

**Menu model** punya grup **Baru Dipakai** di bagian atas: 5 model terakhir yang menjawabmu (hanya memilihnya tidak dihitung; `recentModels` di `settings.json`). Grup ini tampil begitu ada lebih dari 6 model untuk digulir, dan bersembunyi saat kamu memfilter, sehingga pencarian mendaftar tiap model sekali saja. **Auto Router** (`router:auto`, `--model router:auto` di CLI) memilih model untuk setiap giliran menurut kebutuhan giliran itu: gambar atau video, alat dan coding, panjang pesan, pertanyaan singkat, dan model Ollama lokal saat kamu offline; panggilan alat lanjutan dalam satu giliran tetap pada model yang memulainya. Aturanmu sendiri masuk ke `virtualModels` (`lib/router.js`). Tombol model menampilkan ke mana Auto mengirim giliran terakhir (`→ <model>`), dan tooltip-nya menjelaskan alasannya. Tanda x di samping model yang terakhir dipakai menghapusnya dari daftar, dan **Hapus** mengosongkan daftar. Setiap model yang belum disematkan punya tombol pin biasa, yang muncul saat penunjuk berada di barisnya, seperti pada obrolan: tombol itu menyematkan model di atas (`pinnedModels`), sama seperti klik kanan. Pin penuh di bawah **Disematkan** melepas sematannya. Setiap jendela membaca ulang kedua daftar saat menu dibuka, jadi model yang dipakai di jendela lain juga ada di sana.

<a id="model-servers-and-prices"></a>

## Server model dan harga

Semuanya di Pengaturan → Model & Kunci. Tidak ada di sini yang mengunduh apa pun dengan sendirinya.

- **Server Model di PC Ini** (`lib/localengines.js`, **Server Model di PC Ini…**). Selain Ollama, LM Studio (port 1234), `llama-server` dan router `llama serve` milik llama.cpp (8080, 9931), serta vLLM (8000) ditemukan di port biasanya, dan **Tambah Server** menerima server kompatibel OpenAI lain di PC ini lewat alamatnya. Hanya alamat milik PC ini sendiri (127.0.0.1, localhost, ::1) yang dicoba; tidak ada yang dipindai di jaringan. Model mereka tampil di menu model dengan jendela konteks dan kemampuannya, dan **Muat** / **Keluarkan** berfungsi di tempat server menyediakannya. `GET /api/local-engines`, `POST /api/local-engines/load` dan `/unload`. Strata juga dikenali, dan **Strata di PC Ini** menampilkan profil tersimpannya untuk ditambahkan. Server dengan **Jalankan saat Comedy Harness dibuka** yang dicentang berjalan sendiri saat aplikasi dibuka dan tidak ada yang menjawab di port-nya, seperti Ollama, dan berhenti dalam 5 detik saat aplikasi ditutup (hanya yang dijalankan Comedy Harness, termasuk Ollama; server yang kamu jalankan sendiri tetap hidup): Strata lewat `strata runtime start --profile <profile>`, LM Studio lewat `lms server start`, server lain lewat perintah yang memulainya (atau perintah mulai yang diketik saat menambahkannya) (`lib/serverstart.js`). **Hentikan** mengakhiri server yang berjalan atau masih mulai, dan memorinya kosong lagi: Strata dan LM Studio lewat perintahnya sendiri (jendela LM Studio tetap terbuka), server lain dengan mengakhiri program di port-nya beserta semua yang dijalankannya. Server di Docker, di WSL, atau di balik SSH dibiarkan, dan aplikasi mengatakan di mana menghentikannya (`lib/serverstop.js`, `POST /api/local-engines/stop`). Setiap server diberi nama aplikasi yang menjalankannya (Strata, Jan, KoboldCpp, LM Studio…), dikenali dari program di port-nya dan program yang memulainya; mesin di dalamnya (llama.cpp, vLLM) tampil di bawah nama (`lib/serverapps.js`). Di terminal, `comedy models servers` menampilkan dan menyimpannya, `comedy models start <name>` menjalankan yang tersimpan dan membiarkannya berjalan sampai kamu menekan Enter (atau selama aplikasi terbuka), dan `comedy models stop <name>` menghentikannya.
- **Masuk ke Penyedia** (`lib/provideroauth.js`, **Masuk ke Penyedia…**; `/login` dan `/logout` di obrolan terminal). Untuk penyedia yang menawarkan masuk lewat OAuth sebagai ganti (atau selain) kunci API. Comedy Harness tidak punya aplikasi OAuth sendiri: kamu mendaftarkannya pada penyedia dan memasukkan client ID, alamat, dan scope-nya. Proses masuk terjadi di browsermu (PKCE) atau dengan kode yang kamu ketik di halaman penyedia; token dienkripsi di `settings.json` dan diperbarui sendiri.
- **Harga & Pengeluaran…** (`lib/modelcatalog.js`). **Jaga detail model tetap segar dari models.dev** (aktif secara bawaan; aplikasi memintanya saat mulai, jadi server sendirian tidak pernah online untuk itu) membaca jendela konteks, harga per juta token, dan model baru dari models.dev paling banyak sekali sehari dan menyimpannya di `models-catalog.json`; daftar yang tertanam di versi ini adalah cadangan, juga saat offline, dan `modelPricing` milikmu sendiri menang. `/cost` memakai harga ini untuk perkiraan saat penyedia tidak melaporkan biayanya. Jendela yang sama berisi batas pengeluaran.

<a id="thinking-effort-for-cloud-models"></a>

## Upaya berpikir untuk model cloud

- **Upaya** (Mati, Otomatis, Rendah, Sedang, Tinggi di menu model, atau `/think`) kini berfungsi untuk model cloud yang berpikir, bukan hanya yang lokal: Anthropic mendapat anggaran berpikir (pikirannya dikirim kembali bersama setiap balasan, seperti yang dibutuhkan API saat memakai alat), Responses API mendapat `reasoning.effort`, OpenRouter pengaturan `reasoning`-nya, Gemini dan penyedia Chat Completions lain mendapat `reasoning_effort` (Mati mematikannya di tempat penyedia mengizinkan). Model yang menolak pengaturan itu ditanya lagi tanpanya, dan menu lalu menyebut bahwa ia tidak punya kontrol berpikir. Judul dan ringkasan memakai bawaan penyedia.
- Format kawatnya ada di `public/wire.js`, dipakai bersama oleh aplikasi dan CLI.

<a id="context-window-for-local-models-follows-this-pc"></a>

## Jendela konteks model lokal mengikuti PC ini

Ollama memilih jendela bawaan dari memori GPU (4k di bawah 24 GiB) dan aplikasi Ollama punya slider untuknya. Comedy Harness bertanya kepada Ollama alih-alih menyalin angka itu, yang terlalu kecil untuk kerja agen (sebuah giliran dimulai di sekitar 5k): `lib/ollamactx.js` membaca batas dan ukuran tiap model sendiri (`/api/show`, `/api/tags`), berapa biaya satu token konteks di KV cache-nya (16 KiB untuk gemma4:e4b, sesuai ukuran yang dicatat Ollama) dan GPU yang terdeteksi Ollama (log servernya; `nvidia-smi` sebagai cadangan). Model yang muat di GPU dengan ruang tersisa mendapat jendela yang muat di sana (hingga batasnya sendiri, paling banyak 256k); yang memenuhi GPU tetap berjalan sebagian di CPU dan mendapat apa yang muat di RAM, paling banyak 32k; tidak pernah di bawah 16k. Angka yang lebih besar yang diatur di pengaturan Ollama sendiri diikuti. Jendela tetap tumbuh bersama obrolan, dimulai dari slider Pengaturan. Pengaturan → Model & Kunci menampilkan GPU, RAM, dan jendela tiap model; `GET /api/ollama/limits` berisi angkanya. Di GPU laptop 6 GiB ini memberi 32k untuk setiap model terpasang (seperti sebelumnya), dan batas masing-masing model kini dihormati.

<a id="tool-calling-with-local-models"></a>

## Pemanggilan alat dengan model lokal

Mengapa sebagian model lokal menjawab "buatkan aku aplikasi" dengan tutorial alih-alih memakai alatnya, dan apa yang kini dilakukan Comedy Harness. Kode agen OpenCode Desktop dibaca dengan Reverse Engineer Anything: REA membuka `opencode-cli.exe`, JavaScript yang tergabung diambil dari bagian `.bun`-nya, dan penganalisis JavaScript milik REA memetakan modulnya. Permintaan Comedy Harness sendiri direkam dan diputar ulang ke model untuk menguji setiap gagasan.

- **Prompt pendek untuk model lokal.** OpenCode membangun system prompt-nya dari dasar pendek ditambah satu baris panduan untuk setiap alat yang ditawarkannya. Comedy Harness mengirim sekitar 12 KB aturan (tag nada, permainan kata, lelucon, gaya jawaban…) ke model lokal di setiap giliran agen. Diputar ulang ke qwen2.5-coder:7b, prompt itu menghasilkan tutorial empat kali dari empat. Prompt agen yang pendek menghasilkan panggilan alat, dan di aplikasi model yang sama kemudian menulis file dan menjalankannya. Model lokal di mode Agen, Goal, Boost, dan Rencana kini mendapat prompt pendek. Panduannya kembali pada giliran yang membutuhkannya (tag nada, plesetan, lelucon), dan catatan plugin tersembunyi tetap menyertai setiap pesan.
- **Set alat awal yang kecil** untuk setiap model (sejak 2026-11-20, lihat "Alat dan panduan sesuai kebutuhan" di bawah): alat sehari-hari dimuat, dan sisanya dimuat saat model memanggilnya dengan nama atau menemukannya dengan `find_tool`. Obrolan sebelumnya dicari oleh harness sendiri.
- **Jendela konteks tumbuh bersama prompt.** Ollama diam-diam membuang awal prompt yang tidak muat di `num_ctx`, dan awalnya adalah tempat instruksi dan alat berada. Giliran agen sudah dimulai di sekitar 5k token, jadi 8k tetap yang lama penuh setelah beberapa penulisan file. Jendela kini tumbuh dalam langkah 8k, hingga yang didukung model (dibaca dari Ollama, seperti OpenCode) dan 32k, atau lebih jika Pengaturan memintanya. Ia tidak pernah menyusut dalam satu obrolan, karena setiap perubahan memuat ulang model. Pengukur token menampilkan batas sebenarnya.
- **Perbaikan panggilan alat** (kesalahan alat bertipe dan bisa dicoba ulang milik OpenCode), di `public/toolrepair.js`:
  - Panggilan dengan nama harness lain (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) atau nama argumen (`filePath`, `oldString`, `cmd`) dipetakan ke alat Comedy Harness, dan angka atau boolean yang dikirim sebagai teks diperbaiki.
  - Apa pun yang masih salah dikembalikan ke model sebagai error yang bisa diperbaikinya: "Tool 'x' not found. Available tools: …" atau "Invalid parameters for tool 'x': missing …".
  - Panggilan alat yang ditulis sebagai teks (JSON di balasan) juga ditangkap dengan nama-nama itu.
- **Penjaga pengulangan** (pemeriksaan "doom loop" milik OpenCode): pengulangan persis dari panggilan yang baru saja gagal tidak dijalankan lagi. Model mendapat error sebelumnya dan diminta mengubah sesuatu. Menjalankan perintah yang sama lagi setelah memperbaiki file adalah panggilan yang berbeda dan dijalankan.
- **Pengingat pengulangan** (milik DeepSeek Harness): panggilan yang sama yang baru saja berhasil, dibuat lagi berturut-turut, mendapat pengingat untuk memakai hasil yang sudah dimilikinya; panggilan hanya-baca tidak dijalankan untuk ketiga kalinya.
- **Panggilan yang ditulis sebagai teks** dijalankan: panggilan alat JSON di balasan, atau `find_guide honest-testing` / `read_file(calc.js)` polos (hanya alat pencarian, sehingga kalimat tidak pernah dijalankan sebagai perintah). Ini juga berfungsi di CLI.

CLI terminal melakukan hal yang sama: jendela yang disesuaikan dengan prompt, perbaikan panggilan alat, penjaga pengulangan, dan prompt pendek untuk model lokal.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Model kecil: panggilan yang tangguh, tetap pada tugas, menyelesaikan dengan jujur

Apa yang salah pada model 4B–8B (gemma4:e4b, qwen2.5-coder:7b), dan apa yang dilakukan harness tentangnya, untuk setiap model (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Panggilan Alat yang rusak diperbaiki, bukan digagalkan.** Sebelum diurai: koma di akhir, komentar, tanda kutip tunggal, kunci tanpa kutip, `True`/`None`, pemisah baris mentah dalam string, path Windows dengan backslash tunggal, tanda kutip tak ter-escape di dalam string, serta tanda kutip dan kurung penutup yang hilang. Tipe juga diperbaiki: `"a.js, b.js"` menjadi daftar, daftar baris menjadi teks, `package.json` yang dikirim sebagai objek ditulis sebagai JSON, `"12-14"` menjadi 12, satu edit tunggal menjadi daftar berisi satu. Panggilan yang ditulis sebagai teks dijalankan (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). Jika tetap tidak bisa dijalankan, error-nya satu baris dengan panggilan persisnya: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **PC apa adanya.** `run_command` memakai Windows PowerShell 5.1, yang tidak punya `&&`; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` ditulis ulang (dan hasilnya menyebut bagaimana ia dijalankan). Prompt menyebut apa yang terpasang (Node, npm, git; tanpa Python). Paket yang hilang mendapat satu langkah berikutnya yang jelas ("pasang chalk; pengguna ditanya lebih dulu; lalu jalankan lagi"), file lokal yang hilang dibedakan dari paket yang hilang, dan pesan Store "Python was not found" milik Windows dijelaskan. Path yang tidak ada mendapat "Did you mean src/utils.js?".
- **Memori kerja vs buku catatan.** Tugas pengguna, apa yang sudah dilakukan giliran ini, dan apa yang masih terbuka disematkan setelah hasil alat terakhir dari setiap permintaan, tempat kedekatan membantu. Hasil alat panjang yang lebih lama menjadi remah satu baris (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), beberapa yang terbaru (4 untuk model lokal, 10 untuk model cloud) tetap utuh, dan file yang dibaca sebelum edit berikutnya ditandai usang. Obrolan di layar menyimpan semuanya.
- **Loop dihentikan sebelum berjalan.** Panggilan identik yang sudah gagal di giliran ini mendapat `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` Percobaan yang sama dengan kata lain (`old_string` yang sama, perintah yang sama) dihentikan setelah dua kegagalan, dan tiga kegagalan berturut-turut memunculkan "stop guessing, inspect first". Edit atau perintah yang berhasil menghapus ini, jadi menjalankan tes lagi setelah perbaikan selalu bisa.
- **Ganti pendekatan.** Setiap AI diberi tahu bahwa saat suatu cara masih gagal atau hasilnya salah setelah dicoba dengan layak (error yang terus muncul, atau hasil yang diperiksanya dan ternyata salah), ia berhenti mengulanginya, beralih ke cara yang lebih andal, dan menyebut alasannya dalam satu baris. Gambar yang gradien atau filter SVG-nya tidak dirender dibuat ulang di HTML/CSS, misalnya. Versi singkat aturan ini dikirim ke model lokal kecil (`SWITCH_RULE` di `public/textrules.js`). Aplikasi dan CLI.
- **Mode alat paksa.** Balasan tanpa panggilan alat selagi pekerjaan masih tertunda mendapat dorongan SYSTEM alih-alih mengakhiri giliran: langkah yang diumumkan tetapi tidak diambil ("Saya akan menjalankan tes sekarang"), perintah yang dituliskan untuk pengguna, permintaan maaf setelah error, langkah daftar tugas yang masih terbuka, "semua tes lolos" tepat setelah proses yang gagal, atau hasil alat karangan yang ditulis sebagai teks. Hingga tiga dorongan seperti itu, enam secara keseluruhan per giliran.
- **Diperiksa sebelum "selesai".** Saat kode berubah, harness mencari fungsi yang diganti nama tetapi masih dipakai dengan nama lamanya di mana pun dalam proyek (`main.js:1: const { getTotal } = …`) dan meminta tempat-tempat itu diperbarui, serta meminta pemeriksaan proyek dijalankan bila tidak ada yang berjalan sejak perubahan terakhir (`npm test`, `node main.js`, `python -m pytest`). Jika pekerjaan masih rusak saat dorongan habis, balasan diakhiri dengan catatan polos: "Belum selesai: getTotal diganti namanya menjadi computeTotal, tetapi masih dipakai di main.js:1."
- **Pemasangan melewati Penjaga Unduhan, bukan obrolan.** Dengan penjaga aktif (bawaan), setiap model diminta menjalankan perintah pemasangan saat tugas membutuhkannya: Comedy Harness berhenti dan bertanya kepada pengguna dengan perintah persisnya, dan bila dijawab "tidak" model berhenti dan menyebut apa yang kurang. (Saat juga diminta "bertanya dulu", gemma4:e4b bertanya di obrolan lalu berhenti, dua pertanyaan untuk satu unduhan.) Dengan penjaga mati, model bertanya lebih dulu dengan `ask_user`.
- **Tidak curang dengan menghapus fiturnya.** Paket khusus ES-module yang dimuat dengan `require()` (chalk 6: `chalk.green is not a function`) mendapat perbaikan persisnya (`require('chalk').default`) dan "jangan hapus kode yang memakainya". Edit yang menyisakan paket impor tak terpakai padahal sebelumnya dipakai menyebutkannya di hasilnya ("chalk masih diimpor tetapi tidak lagi dipakai… kembalikan dan perbaiki penyebab sebenarnya").
- **Indentasi.** `read_file` mencetak `    7  ` sebelum setiap baris, dan model kecil menghitung spasi itu sebagai indentasi. Edit mengembalikan setiap baris ke indentasi milik file sendiri (baris demi baris, bahkan saat model meratakan bloknya), juga untuk edit rentang baris.
- Balasan dibersihkan dari catatan milik harness sendiri saat model menyalinnya kembali.
- **File yang kamu sebut adalah file-mu.** Pesan yang menyebut file di folder kerja (`fix math.js`) mendapat catatan yang menyebut di mana letaknya, bahwa itu file proyek dan bukan pustaka, paket, atau situs web, dan agar dibaca; pencarian yang mencari kata asing di web melewatinya. gemma4:e4b pernah mencari pustaka "math.js" di web alih-alih membuka `math.js` milik proyek. Aplikasi dan CLI.
- **Pola file sebagai pencarian.** `search_files` dengan `*.js` (atau `**/*.ts`) sebagai polanya mendaftar file-file itu berdasarkan nama; sebelumnya, ia mencari teks "*.js" di dalam file dan sebuah otomatisasi melaporkan "tidak ada file .js" di sebelah `math.js`. Glob dengan bagian folder (`src/*.ts`, `**/*.ts`) kini cocok juga di Windows.
- Catatan tugas yang disematkan di bawah hasil alat milik pembantu hanya mengutip baris pertama arahannya: dikutip utuh setelah file satu baris, daftar periksa peninjau dikira isi file.

---

← [Agen dan mode](agents.md) · [Semua halaman](README.md) · [Alat bawaan](tools.md) →
