<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# Perintah slash

Setiap perintah `/` di Comedy Harness, dari satu daftar bersama: nama lainnya, apa yang bisa mengikutinya, dan di mana masing-masing berfungsi (aplikasi, CLI terminal, atau IDE lewat ACP). Ketik `/` di kotak pesan atau tekan Tab di obrolan terminal untuk mencari dan memilihnya, atau jalankan `/help` di dalam obrolan. Lihat [CLI terminal dan perintah](cli.md) untuk `!command`, opsi shell, dan alat obrolan.

**Daftar isi:** [Obrolan](#chats) · [Mode dan Model](#modes) · [Kode](#code) · [Git dan GitHub](#git) · [File, Gambar, dan Dokumen](#files) · [Catatan dan Memori](#notes) · [Jalan Sendiri](#auto) · [Aplikasi dan Terminal](#app) · [Angka dan Hiburan](#fun) · [Prompt Tersimpan](#saved-prompts)

<a id="chats"></a>

## Obrolan

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Mulai obrolan baru |  | ✓ | ✓ | ✓ |
| `/compact` | Ringkas pesan lama untuk membebaskan konteks. Tambahkan apa yang dipertahankan: /compact &lt;fokus&gt; | apa yang disimpan | ✓ | ✓ | ✓ |
| `/handoff` | Mulai obrolan baru dari ringkasan singkat obrolan ini: /handoff &lt;tujuan berikutnya&gt; | tujuan berikutnya | ✓ | ✓ | ✓ |
| `/tree` | Cabang obrolan ini: pindah ke salah satunya, atau bawa ringkasan | Terminal: nomor, atau summarize dan nomor | ✓ | ✓ |  |
| `/rewind` | Batalkan perubahan file AI sampai ke sebuah pesan | Terminal: nomor dari daftar | ✓ | ✓ | ✓ |
| `/retry` | Jawab pesan terakhir sekali lagi. Jawaban lama tetap ada sebagai cabang |  | ✓ | ✓ | ✓ |
| `/edit` | Ubah pesan terakhirmu lalu kirim lagi | teks barunya | ✓ | ✓ |  |
| `/btw` | Pertanyaan sampingan tentang obrolan ini (tidak ditambahkan) | pertanyaanmu (wajib) | ✓ | ✓ | ✓ |
| `/steer` | Saat AI bekerja: ia membacanya di langkah berikutnya, tanpa Berhenti (Ctrl+Enter) | apa yang diubah (wajib) | ✓ | ✓ |  |
| `/inject` | Konteks untuk langkah AI berikutnya, atau pesan berikutnya, tanpa giliran sendiri | konteksnya (wajib) | ✓ | ✓ |  |
| `/recap` | Ringkasan singkat obrolan ini: apa yang sudah dan belum dikerjakan |  | ✓ | ✓ | ✓ |
| `/context` | Apa yang mengisi jendela konteks, per bagian |  | ✓ | ✓ | ✓ |
| `/cost` | Token yang dipakai di obrolan ini (dan biayanya, jika penyedia melaporkannya) |  | ✓ | ✓ | ✓ |
| `/status` | Model, mode, folder, cabang, pemantauan PR, dan loop |  | ✓ | ✓ | ✓ |
| `/insights` | Laporan tentang obrolanmu: aktivitas, alat, model, proyek | jumlah hari, misalnya 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Ganti nama obrolan ini: /rename Nama baru | nama barunya | ✓ | ✓ | ✓ |
| `/tag` | Beri tag pada obrolan ini: /tag work (/tag -work menghapusnya) | sebuah tag | ✓ | ✓ |  |
| `/archive` | Sembunyikan obrolan ini dari daftar tanpa menghapusnya |  | ✓ | ✓ |  |
| `/unarchive` | Kembalikan obrolan yang diarsipkan ke daftar |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Sematkan atau lepas sematan obrolan ini |  |  | ✓ |  |
| `/search` | Cari obrolan dengan kata atau #tag: /search &lt;query&gt; | kata atau #tag (wajib) |  | ✓ |  |
| `/delete` | Pindahkan obrolan ke Baru Dihapus: /delete [id] |  |  | ✓ |  |
| `/fork` | Cabangkan obrolan ini menjadi obrolan baru |  | ✓ | ✓ |  |
| `/copy` | Salin balasan terakhir |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Simpan obrolan ini sebagai file: /export json (seluruhnya), /export md, atau /export html | json, md, atau html · Terminal: json, md, atau html, dan nama file | ✓ | ✓ | ✓ |
| `/md` | Unduh obrolan ini sebagai Markdown | Terminal: nama file | ✓ | ✓ |  |
| `/import` | Kembalikan obrolan yang disimpan sebagai file: JSON, HTML, Markdown, jejak penalaran, atau permainan catur | Terminal: filenya | ✓ | ✓ | ✓ |
| `/trace` | Bagaimana jawaban terakhir didapat, langkah demi langkah | Terminal: save dan nama file | ✓ | ✓ |  |
| `/sessions` | Tampilkan daftar obrolan di folder ini | all, untuk semua obrolan |  | ✓ |  |
| `/resume` | Lanjutkan obrolan lain: /resume &lt;id&gt; | id obrolannya (wajib) |  | ✓ |  |
| `/help` | Tampilkan perintah |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Mode dan Model

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Ganti mode, termasuk mode milikmu: /mode &lt;nama&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Beralih ke Mode Rencana | apa yang direncanakan | ✓ | ✓ | ✓ |
| `/agent` | Beralih ke Mode Agen | apa yang dikerjakan | ✓ | ✓ | ✓ |
| `/chat` | Beralih ke Mode Obrolan (tanpa edit file atau perintah) | pesanmu | ✓ | ✓ | ✓ |
| `/goal` | Beralih ke Mode Goal: bekerja langkah demi langkah sampai tujuannya selesai | tujuannya | ✓ | ✓ | ✓ |
| `/boost` | Beralih ke Mode Boost: merencanakan dulu, berpikir lebih lama, dan memeriksa pekerjaannya sendiri | apa yang dikerjakan | ✓ | ✓ | ✓ |
| `/grill-me` | Jawab pertanyaan tentang rencanamu sampai semua keputusan diambil | temanya | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Berpikir: /think off\|on\|low\|medium\|high | off, on, low, medium, atau high | ✓ | ✓ | ✓ |
| `/fast` | Mode Cepat: model cepat dari Pengaturan, atau berpikir dimatikan (sekali lagi: kembali) |  | ✓ | ✓ | ✓ |
| `/model` | Pilih model untuk obrolan ini: /model &lt;name&gt; | nama model | ✓ | ✓ | ✓ |
| `/models` | Kelola model Ollama lokal |  | ✓ | ✓ |  |
| `/keys` | Kelola kunci API yang tersimpan: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | Apa yang boleh dilakukan AI tanpa bertanya: /perm ask, reads, workspace, sandbox, auto, dontask, atau turbo | ask, reads, workspace, sandbox, auto, dontask, atau turbo | ✓ | ✓ | ✓ |
| `/style` | Cara jawaban ditulis: /style concise, explanatory, learning, atau default | concise, explanatory, learning, atau default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Kode

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Tinjau perubahan untuk mencari bug | apa yang dilihat | ✓ | ✓ | ✓ |
| `/security-review` | Audit perubahan untuk mencari masalah keamanan | apa yang dilihat | ✓ | ✓ | ✓ |
| `/simplify` | Tinjau kode yang baru diubah agar lebih jelas | apa yang dilihat | ✓ | ✓ | ✓ |
| `/verify` | Verifikasi proyek secara menyeluruh | apa yang diperiksa | ✓ | ✓ | ✓ |
| `/e2e` | Tes end-to-end: /e2e menjalankannya, /e2e apa yang diuji menulis satu | apa yang diuji | ✓ | ✓ | ✓ |
| `/init` | Buat atau perbarui file instruksi proyek |  | ✓ | ✓ | ✓ |
| `/deep-research` | Teliti pertanyaan secara mendalam: /deep-research topik | pertanyaannya | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: periksa aplikasi, file, atau halaman (tanpa teks: tab REA) | aplikasi, file, atau halaman | ✓ | ✓ |  |
| `/ide` | Buka proyek ini di editor atau pengelola file |  | ✓ | ✓ |  |
| `/doctor` | Periksa alat, Git, GitHub, dan lingkunganmu |  | ✓ | ✓ |  |
| `/env`, `/environments` | Lingkungan: folder, worktree, dan komputer jarak jauh | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Periksa setiap keahlian: yang salah atau perlu diketahui |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | Secepat apa? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | perintah, alamat, atau model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git dan GitHub

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Tampilkan file yang berubah (tab File) |  | ✓ | ✓ | ✓ |
| `/branch` | Cabang Git: /branch membukanya, /branch nama beralih | sebuah cabang | ✓ | ✓ |  |
| `/pr` | Pull request GitHub: /pr, /pr 12, /pr issues\|actions\|repos | nomor, atau issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Pantau PR cabang ini dan perbaiki otomatis pemeriksaan yang gagal: /autofix-pr [nomor] | nomor pull request | ✓ | ✓ | ✓ |

<a id="files"></a>

## File, Gambar, dan Dokumen

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Ganti folder kerja | sebuah folder | ✓ | ✓ |  |
| `/add-dir` | Izinkan obrolan ini bekerja di folder lain juga: /add-dir [jalur] | sebuah folder | ✓ | ✓ |  |
| `/attach` | Lampirkan file ke pesan berikutnya: /attach &lt;file&gt; (/attach clear menghapus semuanya) | sebuah file |  | ✓ |  |
| `/browser` | Buka tab Browser, atau buka sebuah alamat | alamat, atau kata yang dicari | ✓ | ✓ |  |
| `/fetch` | Baca halaman web: /fetch &lt;address&gt; | sebuah alamat (wajib) |  | ✓ |  |
| `/click` | Buka tautan dari halaman yang terakhir dibaca: /click &lt;number or text&gt; | nomor atau teks (wajib) |  | ✓ |  |
| `/terminal` | Buka terminal di folder kerja (tab Terminal) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Baca teks di gambar yang dilampirkan | Terminal: file gambar | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Palet warna dari gambar yang dilampirkan | Terminal: file gambar | ✓ | ✓ | ✓ |
| `/ratio` | Bentuk gambar dan video untuk obrolan ini: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… atau default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Buat PowerPoint: /ppt topik | topiknya | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Buat dokumen Word: /doc topik | topiknya | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Buat spreadsheet Excel: /sheet apa yang dicatat | apa yang dicatat | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Catatan dan Memori

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Catatan Obsidian: /note topik, /note add "teks" to Catatan, /note link A and B, /note search kata | topiknya | ✓ | ✓ | ✓ |
| `/vault` | Pilih vault Obsidian-mu (Pengaturan → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | Cara AI menulis kepadamu dan memanggilmu | Terminal: tone, nickname, pronouns, instructions… dan isinya | ✓ | ✓ |  |
| `/memory` | Yang disimpan dari satu obrolan ke obrolan berikutnya: /memory [summary\|chats\|project\|history], atau /memory add &lt;text&gt; | add, dan apa yang harus diingat | ✓ | ✓ |  |
| `/learn` | Simpan pelajaran atau keahlian dari obrolan ini | apa yang dilihat | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Jalan Sendiri

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Serahkan tugas ke agen latar belakang: ia bekerja sendiri (lihat tab Agen) | tugasnya (wajib) | ✓ | ✓ |  |
| `/tasks` | Yang sedang dan pernah dijalankan di obrolan ini, beserta hasilnya (tab Terminal) | Terminal: sebuah id, stop &lt;id&gt; atau clear | ✓ | ✓ | ✓ |
| `/loop` | Ulangi prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m dan apa yang dikerjakan | ✓ | ✓ |  |
| `/schedule` | Jadwalkan otomatisasi berulang |  | ✓ | ✓ |  |
| `/workflow` | Jalankan workflow tersimpan: /workflow nama (tanpa nama: daftar) | nama workflow | ✓ | ✓ | ✓ |

<a id="app"></a>

## Aplikasi dan Terminal

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Tambah atau kelola proyek |  | ✓ | ✓ |  |
| `/tools` | Semua alat AI di obrolan ini, dan mana yang tidak bisa dipakai di sini | kata yang dicari | ✓ | ✓ |  |
| `/skills` | Semua keahlian dan perintah yang bisa kamu pakai |  | ✓ | ✓ |  |
| `/customizations` | Buka Kustomisasi (Keahlian, Aturan, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Muat ulang keahlian dan kustomisasi |  | ✓ | ✓ | ✓ |
| `/focus` | Aktifkan atau matikan Mode Fokus (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Buka CLI terminal di jendela baru (obrolan yang sama) |  | ✓ |  |  |
| `/settings` | Buka Pengaturan, atau cari salah satunya: /settings pencarian web | yang kamu cari · Terminal: sebuah nama, dan nilai barunya | ✓ | ✓ |  |
| `/offline` | Apa yang tidak jalan tanpa internet |  | ✓ | ✓ |  |
| `/update` | Perbarui plugin dan mulai ulang server MCP |  | ✓ | ✓ |  |
| `/login` | Masuk ke penyedia dengan aplikasi OAuth milikmu: /login &lt;provider&gt; | sebuah penyedia |  | ✓ |  |
| `/logout` | Keluar dari penyedia: /logout &lt;provider&gt; | sebuah penyedia |  | ✓ |  |
| `/statusline` | Tampilkan baris pertama sebuah perintah di atas prompt: /statusline &lt;command&gt; (atau off) | sebuah perintah, atau off |  | ✓ |  |
| `/vim` | Tombol Vim di baris input, nyala atau mati |  |  | ✓ |  |
| `/exit`, `/quit` | Keluar dari obrolan terminal |  |  | ✓ |  |

<a id="fun"></a>

## Angka dan Hiburan

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Kalkulator persis: /calc 15% dari 240 | hitungan, misalnya 15% of 240 (wajib) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Lempar dadu: /roll d20, /roll 2d6+3 (tanpa jenis = ditanya dadu mana) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lempar koin: /flip, /flip 5 | berapa kali | ✓ | ✓ | ✓ |
| `/chess` | Main catur melawan model obrolan ini: /chess, /chess black 5, /chess 3+2, /chess no timer | black, tingkat, jam | ✓ | ✓ |  |
| `/block-cascade` | Main Block Cascade (balok jatuh), juga saat balasan sedang ditulis |  | ✓ | ✓ |  |
| `/joke` | Ceritakan lelucon (tanpa memakai token, kecuali di Mode Respons Ekstra) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Melawak: pembantu lelucon dan plesetan membaca pesan ini (/j atau /hj di mana saja di dalamnya) | leluconmu (wajib) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompt Tersimpan

Prompt tersimpan buatanmu sendiri (ditambahkan di **Kustomisasi → Keahlian**) juga dijalankan sebagai `/name`, baik di aplikasi maupun di obrolan terminal. Apa pun yang kamu ketik setelah namanya akan ditambahkan ke akhir prompt, atau diletakkan di tempat `$ARGUMENTS` berada di dalamnya.

---

← [CLI terminal dan perintah](cli.md) · [Semua halaman](README.md) · [Hook, ekstensi, dan penyimpanan](extend.md) →
