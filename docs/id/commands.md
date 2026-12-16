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

**Di halaman ini:** [Chat](#chats) · [Modes and models](#modes) · [Kode](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Prompt tersimpan](#saved-prompts)

<a id="chats"></a>

## Chat

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Mulai percakapan baru |  | ✓ | ✓ | ✓ |
| `/compact` | Ringkas pesan lama untuk membebaskan konteks. Tambahkan apa yang dipertahankan: /compact &lt;fokus&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Mulai chat baru dari ringkasan singkat chat ini: /handoff &lt;tujuan berikutnya&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Branch chat ini: pindah ke salah satunya, atau bawa ringkasan |  | ✓ | ✓ |  |
| `/rewind` | Batalkan perubahan file AI sampai ke sebuah pesan |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Pertanyaan sampingan tentang chat ini (tidak ditambahkan) | your question (wajib) | ✓ | ✓ | ✓ |
| `/steer` | Saat AI bekerja: ia membacanya di langkah berikutnya, tanpa Berhenti (Ctrl+Enter) | what to change (wajib) | ✓ | ✓ |  |
| `/inject` | Konteks untuk langkah AI berikutnya, atau pesan berikutnya, tanpa giliran sendiri | the context (wajib) | ✓ | ✓ |  |
| `/recap` | Ringkasan singkat chat ini: apa yang sudah dan belum dikerjakan |  | ✓ | ✓ | ✓ |
| `/context` | Apa yang mengisi jendela konteks, per bagian |  | ✓ | ✓ | ✓ |
| `/cost` | Token yang dipakai di obrolan ini (dan biayanya, jika penyedia melaporkannya) |  | ✓ | ✓ | ✓ |
| `/status` | Model, mode, folder, cabang, pemantauan PR, dan loop |  | ✓ | ✓ | ✓ |
| `/insights` | Laporan tentang chat-mu: aktivitas, alat, model, proyek | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Ganti nama chat ini: /rename Nama baru | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Cabangkan chat ini menjadi chat baru |  | ✓ | ✓ |  |
| `/copy` | Salin balasan terakhir |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Unduh obrolan ini sebagai Markdown |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (wajib) |  | ✓ |  |
| `/help` | Tampilkan perintah |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Ganti mode, termasuk mode milikmu: /mode &lt;nama&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Beralih ke Mode Rencana | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Beralih ke mode Agen | what to do | ✓ | ✓ | ✓ |
| `/chat` | Beralih ke Mode Obrolan (tanpa alat file/perintah) | your message | ✓ | ✓ | ✓ |
| `/goal` | Mode Goal multi-langkah otomatis (prompt opsional) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Mode Boost penalaran mendalam yang teliti (prompt opsional) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Wawancara arsitektur/desain interaktif untuk memutuskan pilihan | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Berpikir: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Mode cepat: model cepat dari Pengaturan, atau berpikir dimatikan (sekali lagi: kembali) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Kelola model Ollama lokal |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Kode

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Tinjau perubahan untuk mencari bug | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Audit perubahan untuk mencari masalah keamanan | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Tinjau kode yang baru diubah agar lebih jelas | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Verifikasi proyek secara menyeluruh | what to check | ✓ | ✓ | ✓ |
| `/e2e` | Tes end-to-end: /e2e menjalankannya, /e2e apa yang diuji menulis satu | what to test | ✓ | ✓ | ✓ |
| `/init` | Buat atau perbarui file instruksi proyek |  | ✓ | ✓ | ✓ |
| `/deep-research` | Teliti pertanyaan secara mendalam: /deep-research topik | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: periksa aplikasi, file, atau halaman (tanpa teks: tab REA) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Buka Proyek saat ini di IDE / Explorer |  | ✓ |  |  |
| `/doctor` | Pemeriksaan penyiapan: alat, Git, GitHub, dan lingkungan |  | ✓ | ✓ |  |
| `/env`, `/environments` | Lingkungan: folder, worktree, dan komputer jarak jauh |  | ✓ | ✓ |  |
| `/skill-doctor` | Periksa setiap skill: yang salah atau perlu diketahui |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Tampilkan file yang berubah (tab File) |  | ✓ | ✓ | ✓ |
| `/branch` | Cabang Git: /branch membukanya, /branch nama beralih | a branch | ✓ | ✓ |  |
| `/pr` | Pull request GitHub: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Pantau PR cabang ini dan perbaiki otomatis pemeriksaan yang gagal: /autofix-pr [nomor] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Ganti folder kerja | a folder | ✓ | ✓ |  |
| `/add-dir` | Izinkan chat ini bekerja di folder lain juga: /add-dir [jalur] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Buka panel Browser Interaktif atau buka URL | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (wajib) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (wajib) |  | ✓ |  |
| `/terminal` | Buka terminal di folder kerja (tab Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Baca teks di gambar yang dilampirkan |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Palet warna dari gambar yang dilampirkan |  | ✓ | ✓ | ✓ |
| `/ratio` | Bentuk gambar dan video untuk obrolan ini: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Buat PowerPoint: /ppt topik | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Buat dokumen Word: /doc topik | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Buat spreadsheet Excel: /sheet apa yang dicatat | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Catatan Obsidian: /note topik, /note add "teks" to Catatan, /note link A and B, /note search kata | the topic | ✓ | ✓ | ✓ |
| `/vault` | Pilih vault Obsidian-mu (Pengaturan → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Simpan pelajaran yang bisa dipakai ulang atau SKILL.md dari sesi ini | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Serahkan tugas ke agen latar belakang: ia bekerja sendiri (lihat tab Agen) | the task (wajib) | ✓ | ✓ |  |
| `/loop` | Ulangi prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Jadwalkan otomatisasi berulang |  | ✓ | ✓ |  |
| `/workflow` | Jalankan workflow tersimpan: /workflow nama (tanpa nama: daftar) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Tambah atau kelola ruang kerja Proyek |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Buka Kustomisasi (Keahlian, Aturan, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Muat ulang keahlian dan kustomisasi |  | ✓ | ✓ | ✓ |
| `/focus` | Aktifkan atau matikan mode fokus (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Buka CLI terminal di jendela baru (obrolan yang sama) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Perintah | Fungsinya | Yang bisa mengikuti | Aplikasi | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Kalkulator persis: /calc 15% dari 240 | a sum, like 15% of 240 (wajib) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Lempar dadu: /roll d20, /roll 2d6+3 (tanpa jenis = ditanya dadu mana) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lempar koin: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Main catur melawan model chat ini: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Ceritakan lelucon (tanpa memakai token) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Melawak: pembantu lelucon dan plesetan membaca pesan ini (/j atau /hj di mana saja di dalamnya) | your joke (wajib) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompt tersimpan

Prompt tersimpan buatanmu sendiri (ditambahkan di **Kustomisasi → Keahlian**) juga dijalankan sebagai `/name`, baik di aplikasi maupun di obrolan terminal. Apa pun yang kamu ketik setelah namanya akan ditambahkan ke akhir prompt, atau diletakkan di tempat `$ARGUMENTS` berada di dalamnya.

---

← [CLI terminal dan perintah](cli.md) · [Semua halaman](README.md) · [Hook, ekstensi, dan penyimpanan](extend.md) →
