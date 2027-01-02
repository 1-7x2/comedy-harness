<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy Harness logo">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Harness agen AI yang mengutamakan lokal untuk Ollama dan 36 penyedia model cloud.<br>Tanpa login, tanpa akun, tanpa sinkronisasi cloud: obrolanmu adalah file biasa yang bisa kamu ekspor dan impor.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/id/tools.md"><img alt="Alat bawaan: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### Pemasangan

**Windows**, di PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** dan **Linux**, di terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Perintah ini mengunduh setup dari rilis terbaru, memeriksanya, lalu membukanya. Jalankan lagi kapan saja untuk mendapatkan versi terbaru. Atau unduh sendiri sebuah file dari [Releases](https://github.com/1-7x2/comedy-harness/releases/latest):

| Platform | Unduhan |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (installer) atau `comedy-harness-<version>-windows-x64.zip` (portabel) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` atau `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` atau `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` atau `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, khusus untuk mengobrol) | `comedy-chat-<version>-android.apk` |

Setup ini belum ditandatangani kode, jadi Windows atau macOS mungkin memberi peringatan saat kamu membukanya pertama kali. `SHA256SUMS` di setiap rilis mencantumkan checksum tiap file.

Penyiapan juga menawarkan Ollama, Obsidian, Git, dan GitHub CLI, memasang CodeGraph dan RTK, serta menunjukkan cara memakainya. Selengkapnya di [Penyiapan dan pencopot pemasangan](docs/id/install.md#the-setup-and-the-uninstaller).

CLI terminal ikut disertakan: ketik `comedy` di terminal. Selengkapnya di [Memasang dan memulai](docs/id/install.md).

Baru pertama kali di sini? [Panduan](https://1-7x2.github.io/comedy-harness/docs/guide/id/) ini menunjukkan hal-hal dasar, masing-masing dengan gambar.

### Model

Model lokal lewat [Ollama](https://ollama.com) (serta LM Studio, llama.cpp, atau vLLM), atau 36 penyedia cloud seperti DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, dan xAI. Kunci disimpan secara lokal (di Windows, dienkripsi dengan akun Windows-mu). Pelajari lebih lanjut tentang [model dan penyedia](docs/id/models.md).

### Agen

Comedy Harness punya lima mode yang bisa kamu ganti di sebelah kotak pesan:

- **Agen** - bawaan: membaca, menulis, dan mengedit file, menjalankan perintah, memakai browser, dan menyerahkan pekerjaan ke agen pembantu
- **Rencana** - hanya-baca: melihat-lihat dulu dan diakhiri dengan rencana untuk kamu setujui
- **Goal** - `/goal`: terus bekerja dan memeriksa sampai tujuannya tercapai
- **Boost** - `/boost`: ketelitian arsitektural yang mendalam untuk perubahan besar atau rumit
- **Obrolan** - hanya mengobrol dan alat web

Kerja tim selalu aktif: pembantu bekerja pada saat yang sama, kamu bisa menulis agen pembantumu sendiri dalam Markdown, pembantu bisa bekerja di salinan Git-nya sendiri, dan pembantu peninjau memeriksa file yang diubah sebelum agen selesai. Pelajari lebih lanjut tentang [agen](docs/id/agents.md).

### Apa yang dilakukannya

- **Alat bawaan**: [REA](docs/id/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/id/tools.md#codegraph-built-in-a-map-of-the-projects-code), [server MCP](docs/id/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), [tab Browser](docs/id/tools.md#the-browser-tab-shared-with-the-ai) yang kamu pakai bersama AI, [tugas latar belakang](docs/id/tools.md#background-tasks-what-runs-and-ran-in-a-chat) yang bisa dibaca lagi oleh setiap model, [computer use](docs/id/tools.md#computer-use-the-ai-works-on-your-windows-desktop) dan [studio media](docs/id/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) untuk gambar, suara, video, dan 3D
- **[Alat yang dibuatnya sendiri](docs/id/tools.md#tools-an-ai-makes)**: kalau tidak ada yang bisa melakukan yang kamu butuhkan, AI membuatnya. Alat itu bertanya kepadamu setiap kali dipakai, dan semua model bisa memakai serta memperbaikinya
- **Pencarian web bawaan**: [beberapa mesin pencari sekaligus](docs/id/tools.md#web-search-more-providers), tanpa kunci dan tanpa memasang apa pun, dan kamu yang menentukan berapa hasil yang dibawa satu jawaban
- **Minta soal aplikasinya sendiri**: [obrolanmu, pengaturan, pengingat, atau cara kerja sesuatu](docs/id/tools.md#comedy-harness-itself), di aplikasi dan di terminal
- **Tugas kecil, dikerjakan dengan persis**: [Word ke PDF, teks di foto, wajah yang disamarkan](docs/id/tools.md#files-documents-and-data), [kata yang dihitung, kata sandi, dan kode QR](docs/id/tools.md#exact-answers)
- **Plugin tersembunyi** untuk setiap model: [penglihatan bawaan](docs/id/plugins.md#hidden-plugin-built-in-vision), [pemilih warna](docs/id/plugins.md#hidden-plugin-the-colour-picker), [frame video](docs/id/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [pendengaran](docs/id/plugins.md#hidden-plugin-hearing) dan [permainan kata dan lelucon](docs/id/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Personalisasi](docs/id/features.md#personalization)**: nada, instruksi kustom, nama panggilan dan kata gantimu, dipatuhi setiap model di setiap obrolan
- **Memori** dalam tiga bagian, masing-masing dengan sakelarnya sendiri: [Ringkasan Memori, Dari Obrolan, dan Memori Proyek](docs/id/features.md#memory)
- **Proyek**: [lingkungan Lokal, Git Worktree, SSH, dan WSL](docs/id/git.md#environments-local-git-worktree-ssh-and-wsl), [Git dan GitHub](docs/id/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) dengan pull request, isu, Tindakan, dan Pemantauan PR, serta [catatan Obsidian](docs/id/features.md#obsidian-notes)
- **Hati-hati sejak awal**: [file Markdown proyek dibaca lebih dulu](docs/id/agents.md#rules-files), [cabang sendiri, semua tes, pertanyaan sebelum pull request, dan hasil CI sesudahnya](docs/id/git.md#the-ais-own-branch-tests-and-pull-requests), [pengatur waktu selama menunggu](docs/id/agents.md#waiting-with-a-timer), dan [jejak penalaran untuk setiap jawaban](docs/id/agents.md#the-reasoning-loop-and-its-trace), dengan model apa pun
- **Keamanan**: [preset izin, batas keras, dan Sandbox](docs/id/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [aturan kerja jujur](docs/id/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (tidak curang di tes) dan [urung untuk perubahan file oleh AI](docs/id/agents.md#undo-the-ais-file-changes)
- **Sambil menunggu**: [Block Cascade](docs/id/features.md#what-it-does) di aplikasi dan [terminal](docs/id/cli.md#terminal-cli), serta [catur](docs/id/features.md#what-it-does) melawan modelmu dengan ulasan permainan yang lengkap
- **Di ponselmu**: [Comedy Chat](docs/id/install.md#comedy-chat-the-android-app), aplikasi Android untuk mengobrol, dengan kunci API atau model di PC kamu sendiri
- **Di Mana saja**: aplikasi desktop, versi browser, dan [CLI terminal](docs/id/cli.md#terminal-cli), dalam 10 bahasa, di Windows, macOS, dan Linux

Lihat [semua fitur](docs/id/features.md#what-it-does).

### Dokumentasi

| Halaman | Isinya |
| --- | --- |
| [Panduan bergambar](https://1-7x2.github.io/comedy-harness/docs/guide/id/) | Hal-hal dasar, satu per satu: pesan, model, sakelar, menu, klik kanan, izin |
| [Memasang dan memulai](docs/id/install.md) | Memasang, memulai, penyiapan dan pencopot pemasangan, pindah ke perangkat lain |
| [Fitur](docs/id/features.md) | Semuanya sekilas, obrolan, dokumen, catatan Obsidian, pintasan |
| [Agen dan mode](docs/id/agents.md) | Mode, agen pembantu, otomatisasi, alat dan panduan sesuai kebutuhan, aturan kerja jujur |
| [Model dan penyedia](docs/id/models.md) | Penyedia, server model lokal, harga, pemanggilan alat dengan model kecil |
| [Alat bawaan](docs/id/tools.md) | REA, CodeGraph, MCP, tab Browser, computer use, studio media, dan lainnya |
| [Plugin tersembunyi](docs/id/plugins.md) | Penglihatan, pemilih warna, frame video, pendengaran, permainan kata dan lelucon |
| [Lingkungan, Git, dan GitHub](docs/id/git.md) | Lokal, Git Worktree, SSH, WSL, pull request, isu, Tindakan, Pemantauan PR |
| [Izin dan keamanan](docs/id/permissions.md) | Preset, batas keras, Sandbox, memercayai sebuah folder |
| [CLI terminal dan perintah](docs/id/cli.md) | CLI, perintah slash, `!command`, handoff dan ekspor |
| [Perintah slash](docs/id/commands.md) | Semua perintah `/` dan di mana masing-masing berfungsi |
| [Hook, ekstensi, dan penyimpanan](docs/id/extend.md) | Hook, ekstensi, webhook, saluran, penyimpanan dan jejak |
| [Yang baru dan riwayat](docs/id/changelog.md) | Putaran terbaru, bagaimana ini dibangun |

### Berkontribusi

Laporan bug dan ide disambut di [Issues](https://github.com/1-7x2/comedy-harness/issues). Sebelum membuka pull request, baca [panduan kontribusi](CONTRIBUTING.md). Untuk melaporkan masalah keamanan, lihat [kebijakan keamanan](SECURITY.md).

### Lisensi

Comedy Harness berlisensi [MIT](LICENSE). Pustaka yang disertakan di `public/vendor/` tetap memakai lisensinya masing-masing, yang tercantum di [LICENSES.txt](public/vendor/LICENSES.txt).
