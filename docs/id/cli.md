<p align="center">
  <a href="../zh-CN/cli.md">中文（简体）</a> |
  <a href="../en/cli.md">English</a> |
  <a href="../fr/cli.md">Français</a> |
  <a href="../de/cli.md">Deutsch</a> |
  <a href="../id/cli.md">Bahasa Indonesia</a> |
  <a href="../ja/cli.md">日本語</a> |
  <a href="../ko/cli.md">한국어</a> |
  <a href="../pt/cli.md">Português</a> |
  <a href="../ru/cli.md">Русский</a> |
  <a href="../es/cli.md">Español</a>
</p>

[← Comedy Harness](../../README.id.md) · [Semua halaman](README.md)

# CLI terminal dan perintah

CLI terminal, setiap perintah slash di aplikasi dan obrolan terminal, serta `!command`, tag, cabang, serah terima, dan ekspor.

**Daftar isi:** [CLI terminal](#terminal-cli) · [Perintah slash](#slash-commands) · [`!command`, tag, cabang, serah terima, dan ekspor](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## CLI terminal

`comedy` adalah agen yang sama di terminal, dan kini jauh lebih dekat dengan aplikasi:

- **Mengalirkan** balasan saat ditulis ("Thinking… 1.2k tokens" lebih dulu). **Esc atau Ctrl+C menghentikan** jawaban serta perintah yang sedang berjalan; jika tidak ada yang berjalan, Ctrl+C dua kali untuk keluar.
- **Kotak pesan seperti di aplikasi** (`lib/cli/messagebox.js`), di bagian bawah layar yang bersih. **Enter** mengirim, **Shift+Enter** (atau Ctrl+J, atau `\` lalu Enter) membuat baris baru, dan tombol panah menelusuri teksmu serta pesan-pesanmu sebelumnya. `/` dan `@` membuka menunya, dan **Tab** mengambil saran abu-abu. Tempelan yang panjang menjadi satu tanda pendek. **Ctrl+G** membuka teks di editormu, **Shift+Tab** mengganti mode, **Alt+P** mengganti izin.
- **Menulislah selagi AI bekerja:** pesanmu dibaca setelah langkah yang sedang berjalan, dan jawabannya berlanjut di atas kotak.
- **Obrolan disimpan bersama obrolan aplikasi** (`sessions/`), jadi muncul di bilah samping aplikasi dan keduanya bisa melanjutkan: `comedy -c` melanjutkan obrolan terbaru di folder itu, `comedy --resume [id]` memilih salah satu, `comedy sessions` mendaftarkannya, `/resume <id>` berpindah.
- **Aturan, memori, instruksi kustom, aturan izin, hook, Sandbox, dan checkpoint yang sama** dengan aplikasi, serta alat-alat aplikasi: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (pembantu berjalan satu per satu), dadu, koin, kalkulator, file Office, dan catatan Obsidian.
- `comedy "why do the tests fail?"` bertanya dan tetap di obrolan; `-p "<prompt>"` (atau `run`) menjawab lalu keluar; `echo "…" | comedy run -` membaca prompt dari pipe; `--output-format json` (satu objek hasil) atau `stream-json` (satu peristiwa per baris) untuk skrip; `--max-turns`, `--effort`, `--yes` (seperti Turbo; unduhan tetap bertanya), `--perm sandbox`, `--no-save`. Opsi yang tidak dikenal menjadi error, bukan diabaikan.
- Prompt slash yang kamu simpan berfungsi di REPL (`/review the parser`), begitu juga `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- Baru di REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, dan perintah panduan `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. Dari shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. Alat GitHub, Lingkungan, pratinjau, dan desktop juga berfungsi di `run` dan REPL.
- Perintah lain dari shell: `comedy trust [list|status|session|restrict|revoke] [path]` (folder mana yang boleh memuat penyiapannya sendiri), `comedy ci-init` (workflow GitHub untuk `/comedy` di isu dan pull request), `comedy sessions --archived`.
- Agen pembantu buatanmu sendiri dan `isolation: "worktree"` juga berfungsi di `delegate_task` milik CLI. `--title "<name>"` memberi nama obrolan baru.
- Anthropic dan Responses API kini berfungsi di CLI (hasil alat dari satu balasan dulu dikirim kembali sebagai pesan terpisah, yang ditolak Anthropic).
- **Juga yang dilakukan jendela aplikasi**: `comedy settings` menampilkan apa yang diatur jendela Pengaturan dan mengubahnya (`comedy settings style concise`, atau `/settings` di obrolan). `comedy export-all` dan `comedy import-all <file>` (dengan `--vault` juga catatan vault Obsidian-mu) membawa semuanya ke PC lain, `comedy storage [clean]` dan `comedy crash-log` melakukan yang dilakukan tombolnya. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` dan `comedy mcp add <name> <address>` mengubah yang diubah bilah samping dan **Kustomisasi**. `/browser` membaca halaman atau mencari di web, dan `/chess` bermain melawan modelmu: permainan yang dimulai di terminal bisa dilanjutkan di aplikasi, dan sebaliknya.
- **Block Cascade sambil menunggu**: tekan Ctrl+T saat balasan sedang ditulis, atau ketik `/block-cascade`. Permainan berhenti saat balasannya siap atau AI bertanya, dan tidak ada bagian balasan yang hilang. Jendelanya butuh 42 kolom dan 23 baris.
- `comedy upgrade` memperbarui Comedy Harness sendiri (hanya jika `main` di GitHub lebih baru dan semuanya hijau; folder sumber harus berada di `main` tanpa perubahan yang belum di-commit). `comedy acp` menjalankannya sebagai agen ACP untuk sebuah IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` menghubungkan IDE di PC-mu. `/offline` mendaftar apa yang tidak akan berfungsi tanpa internet; banner menampilkan "offline" saat tidak ada internet.
- **Jejak Penalaran**: `/trace` menampilkan apa yang dipikirkan, dilakukan, dan dilihat AI di giliran terakhir; `/trace save [file]` dan `comedy run "…" --trace run.jsonl` menulisnya sebagai JSON Lines.

<a id="slash-commands"></a>

## Perintah slash

Untuk tabel lengkap setiap perintah, nama lainnya, dan di mana masing-masing berfungsi (aplikasi, terminal, atau IDE), lihat [Perintah slash](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, dan `!command` (lihat [`!command`, tag, cabang, serah terima, dan ekspor](#command-tags-branches-handoff-and-export))

Juga di aplikasi:

- **Lingkungan dan penyiapan**: `/env` (Lingkungan), `/doctor` (Pemeriksaan Penyiapan), `/add-dir [path]` (folder lain tempat obrolan ini boleh bekerja; tanpa path, pilih satu).
- **Git dan GitHub**: `/pr` (jendela GitHub; `/pr 12` membuka pull request #12, `/pr issues|actions|repos` tab lain), `/autofix-pr [number]` (memantau pull request cabang ini, atau #number, dengan Perbaikan otomatis CI aktif), `/branch` (kotak Git di tab File; `/branch <name>` berpindah), `/diff` (tab File).
- **Obrolan**: `/fork` (obrolan ini menjadi obrolan baru), `/focus` (mode Fokus nyala atau mati), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (loop sesi), `/copy` (balasan terakhir ke clipboard), `/status` (model, mode dan izin, folder dan lingkungan, cabang, pantauan PR, loop), `/rename …` (seperti `/title`), `/clear` (obrolan baru, seperti `/new`), `/reload-skills` (membaca ulang keahlian dan kustomisasi).
- **Panduan**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` memuat panduan itu dan memulai pekerjaannya. Menyebut nama panduan di pesanmu (atau `@skill:code-review`) tetap memuatnya sendiri.

Di obrolan CLI terminal (REPL) juga: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (balasan terakhir ke clipboard) `/clear`, dan satu perintah untuk setiap panduan baru: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Lebih banyak di obrolan terminal: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (lihat [`!command`, tag, cabang, serah terima, dan ekspor](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, tag, cabang, serah terima, dan ekspor

Di aplikasi dan obrolan terminal (REPL); route server disebutkan namanya. Tidak ada di sini yang mengubah cara obrolan disimpan: tetap file yang sama di `sessions/`.

- **`!command`** menjalankan perintah shell sendiri, tanpa panggilan model: `!git status`. Ia melewati penjaga yang sama dengan `run_command` milik AI (preset izin, daftar tolak, Penjaga Unduhan bertanya lebih dulu), mencetak output dan kode keluarnya, dan menambahkan catatan singkat `[Shell] $ …` (output dipotong pada 4.000 karakter) ke obrolan sehingga balasan AI berikutnya tahu apa yang kamu lihat. Di aplikasi, ketik `!git status` di kotak pesan: output tampil sebagai kartu **Shell** di obrolan (kode keluar, waktu), dan perintah yang izinmu pertanyakan mendapat persetujuan biasa lebih dulu (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** memberi tag pada obrolan (`/tag -<name>` menghapus satu). **`/archive`** menyembunyikannya dari daftar obrolan tanpa menghapus, **`/unarchive`** mengembalikannya, dan `comedy sessions --archived` mendaftar yang tersembunyi. `POST /api/sessions/tag`, `POST /api/sessions/archive`, dan `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export`, atau `tag`) melakukan hal yang sama untuk aplikasi; `GET /api/sessions?archived=1|0` memfilter daftarnya. Di aplikasi: klik kanan sebuah obrolan → **Arsipkan** atau **Tag…** (tag tampil sebagai `#tag` di daftar), **Tampilkan Arsip** di bawah daftar obrolan, dan **Pilih Beberapa Obrolan…** (filter berdasarkan judul atau `#tag`) untuk mengarsipkan, memberi tag, mengekspor, atau menghapus beberapa sekaligus. `comedy sessions --all` (atau `/sessions all`) menampilkan semua obrolan, bukan hanya 25 yang terbaru.
- **Cabang.** `/edit <prompt>` mengganti pesan terakhirmu dan `/retry` menanyakan ulang balasan terakhir; versi sebelumnya disimpan sebagai cabang, bukan dibuang. `/tree` mendaftar cabang, `/tree <n>` berpindah ke salah satunya, dan `/tree summarize <n>` meminta model meringkas sebuah cabang dan membawa ringkasannya ke cabang yang sedang kamu pakai (`public/sessiontree.js`). Di aplikasi, `/tree` membuka cabang-cabang dengan **Pindah ke Cabang** dan **Ringkas ke Cabang Ini**, dan Edit serta Coba lagi menyimpan versi sebelumnya sebagai cabang (‹ › pada pesan). Obrolan dengan cabang yang dibuat di terminal terbuka pada cabang saat ini dan menyimpan yang lain.
- **`/handoff <next goal>`** memulai obrolan baru dari obrolan ini: draf terfokus (apa yang diminta, keputusan penting, file yang disentuh, perintah yang dijalankan, langkah yang gagal, di mana pekerjaan terhenti, plus ringkasan singkat dari model saat model aktif) ditampilkan, dan setelah kamu menjawab ya, draf itu menjadi pesan pertama obrolan baru yang terhubung ke yang lama (`handoffFrom`). Di aplikasi draf terbuka di jendela untuk diedit, dengan ringkasan model (aktif secara bawaan; hapus centangnya untuk melewati panggilan model), dan **Mulai Obrolan Baru** mengirimkannya.
- **`/compact <focus>`** melipat obrolan dan menyebut apa yang harus dipertahankan: `/compact keep the API decisions`. Aplikasi dan CLI.
- **Ekspor.** `GET /api/export?format=json|html|md` (tambahkan `&ids=<chat>,<chat>` untuk beberapa obrolan, dan `&sanitize=1` untuk lebih dulu menyembunyikan rahasia dan path pribadi) menghasilkan JSON yang bisa diimpor, satu halaman HTML offline, atau Markdown. Di terminal, `/export-html [file] [--sanitize]` menyimpan obrolan saat ini sebagai halaman HTML itu (`lib/exporthtml.js`). Di aplikasi, **⇅ Impor / Ekspor → Ekspor** punya **Format** (JSON, HTML, atau Markdown) dan **Sembunyikan rahasia & jalur pribadi** (dicentang secara bawaan), dan `/export html redact` (atau `md`, `json`) melakukannya untuk obrolan yang terbuka. **Impor** membaca semua file ini kembali: **⇅ Impor / Ekspor → Impor**, `/import <file>` di terminal, atau `comedy sessions import <file>` (`lib/chatimport.js`). Jejak penalaran (`.jsonl`) dan permainan catur (`.pgn`) juga bisa. Hanya JSON yang berisi seluruh isi obrolan; dari file lain yang kembali adalah yang ditampilkannya.

---

← [Izin dan keamanan](permissions.md) · [Semua halaman](README.md) · [Perintah slash](commands.md) →
