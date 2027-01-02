<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy Harness 로고">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Ollama와 36개 클라우드 모델 제공업체를 위한 로컬 우선 AI 에이전트 하네스입니다.<br>로그인도, 계정도, 클라우드 동기화도 없습니다. 채팅은 내보내고 가져올 수 있는 일반 파일입니다.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="최신 릴리스" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="빌드 상태" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT 라이선스" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/ko/tools.md"><img alt="내장 도구: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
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

### 설치

**Windows**(PowerShell):

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS**와 **Linux**(터미널):

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

최신 릴리스의 설치 파일을 받아 확인한 뒤 엽니다. 최신 버전이 필요할 때 언제든 다시 실행하세요. [Releases](https://github.com/1-7x2/comedy-harness/releases/latest)에서 파일을 직접 받을 수도 있습니다:

| 플랫폼 | 다운로드 |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe`(설치 프로그램) 또는 `comedy-harness-<version>-windows-x64.zip`(포터블) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` 또는 `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` 또는 `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` 또는 `comedy-harness-<version>-linux-x64.zip` |
| Android(Comedy Chat, 채팅 전용) | `comedy-chat-<version>-android.apk` |

설치 파일에는 아직 코드 서명이 없어서, 처음 열 때 Windows나 macOS가 경고를 표시할 수 있습니다. 각 릴리스의 `SHA256SUMS`에 모든 파일의 체크섬이 나와 있습니다.

설치 프로그램은 Ollama, Obsidian, Git, GitHub CLI도 제공하고, CodeGraph와 RTK를 갖추며, 사용 방법도 보여 줍니다. 자세한 내용은 [설치 프로그램과 제거 프로그램](docs/ko/install.md#the-setup-and-the-uninstaller).

터미널 CLI도 함께 들어 있습니다. 터미널에서 `comedy`를 입력하세요. 자세한 내용은 [설치와 시작](docs/ko/install.md)을 보세요.

처음이신가요? [가이드](https://1-7x2.github.io/comedy-harness/docs/guide/ko/)에서 기본 기능을 하나씩 이미지와 함께 볼 수 있습니다.

### 모델

[Ollama](https://ollama.com)를 통한 로컬 모델(LM Studio, llama.cpp, vLLM도 가능), 또는 DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, xAI 같은 36개 클라우드 제공업체를 쓸 수 있습니다. 키는 로컬에만 저장됩니다(Windows에서는 내 Windows 계정으로 봉인됩니다). [모델과 제공업체](docs/ko/models.md)에 대해 더 알아보세요.

### 에이전트

Comedy Harness에는 메시지 입력란 옆에서 전환하는 다섯 가지 모드가 있습니다:

- **에이전트** - 기본 모드: 파일을 읽고, 쓰고, 편집하고, 명령을 실행하고, 브라우저를 사용하고, 도우미 에이전트에게 작업을 맡깁니다
- **계획** - 읽기 전용: 이것저것 살펴본 뒤 승인할 계획을 내놓습니다
- **목표** - `/goal`: 목표를 이룰 때까지 계속 작업하고 확인합니다
- **부스트** - `/boost`: 크거나 까다로운 변경을 위한 깊고 엄격한 아키텍처 검토
- **채팅** - 대화와 웹 도구만 사용합니다

팀워크는 항상 켜져 있습니다. 도우미가 동시에 일하고, Markdown으로 나만의 도우미 에이전트를 만들 수 있으며, 도우미는 자기만의 Git 사본에서 작업할 수 있고, 에이전트가 끝나기 전에 검토자 도우미가 변경된 파일을 확인합니다. [에이전트](docs/ko/agents.md)에 대해 더 알아보세요.

### 기능

- **내장 도구**: [REA](docs/ko/tools.md#rea-reverse-engineer-anything-built-in)(Reverse Engineer Anything), [CodeGraph](docs/ko/tools.md#codegraph-built-in-a-map-of-the-projects-code), [MCP 서버](docs/ko/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), AI와 함께 쓰는 [브라우저 탭](docs/ko/tools.md#the-browser-tab-shared-with-the-ai), 어떤 모델이든 다시 읽을 수 있는 [백그라운드 작업](docs/ko/tools.md#background-tasks-what-runs-and-ran-in-a-chat), [컴퓨터 사용](docs/ko/tools.md#computer-use-the-ai-works-on-your-windows-desktop), 그리고 이미지, 소리, 동영상, 3D를 위한 [미디어 스튜디오](docs/ko/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code)
- **[스스로 만드는 도구](docs/ko/tools.md#tools-an-ai-makes)**: 필요한 일을 할 도구가 없으면 AI가 만듭니다. 쓸 때마다 먼저 묻고, 모든 모델이 쓰고 고칠 수 있습니다
- **내장 웹 검색**: [여러 검색 엔진에 동시에](docs/ko/tools.md#web-search-more-providers) 묻습니다. 키도 설치도 필요 없고, 답변 하나에 결과를 몇 개 가져올지 고를 수 있습니다
- **앱 자체에 대해 부탁하기**: [채팅, 설정, 리마인더, 사용 방법](docs/ko/tools.md#comedy-harness-itself)을 앱과 터미널에서
- **작은 일을 정확하게**: [Word를 PDF로, 사진에 글자 쓰기, 얼굴 가리기](docs/ko/tools.md#files-documents-and-data), [단어 수, 비밀번호, QR 코드](docs/ko/tools.md#exact-answers)
- 모든 모델에서 작동하는 **숨은 플러그인**: [내장 비전](docs/ko/plugins.md#hidden-plugin-built-in-vision), [색 선택기](docs/ko/plugins.md#hidden-plugin-the-colour-picker), [동영상 프레임](docs/ko/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [듣기](docs/ko/plugins.md#hidden-plugin-hearing), [말장난과 농담](docs/ko/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[개인 맞춤](docs/ko/features.md#personalization)**: 말투, 사용자 지정 지침, 별명과 대명사를 모든 모델이 모든 채팅에서 지킵니다
- 각각 스위치가 있는 세 부분의 **메모리**: [메모리 요약, 채팅에서, 프로젝트 메모리](docs/ko/features.md#memory)
- **프로젝트**: [로컬, Git Worktree, SSH, WSL 환경](docs/ko/git.md#environments-local-git-worktree-ssh-and-wsl), 풀 리퀘스트, 이슈, 액션, PR 지켜보기를 갖춘 [Git과 GitHub](docs/ko/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch), 그리고 [Obsidian 노트](docs/ko/features.md#obsidian-notes)
- **기본적으로 신중함**: [프로젝트의 Markdown 파일을 먼저 읽기](docs/ko/agents.md#rules-files), [전용 브랜치, 전체 테스트, 풀 리퀘스트 전 질문과 그 뒤의 CI 결과](docs/ko/git.md#the-ais-own-branch-tests-and-pull-requests), [기다리는 동안의 타이머](docs/ko/agents.md#waiting-with-a-timer), [모든 답변의 추론 추적](docs/ko/agents.md#the-reasoning-loop-and-its-trace). 어떤 모델이든 같습니다
- **안전**: [권한 프리셋, 하드 제한, Sandbox](docs/ko/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [정직한 작업 규칙](docs/ko/agents.md#honest-work-no-cheating-on-tests-no-rewrites)(테스트 속이기 금지), [AI의 파일 변경 되돌리기](docs/ko/agents.md#undo-the-ais-file-changes)
- **기다리는 동안**: 앱과 [터미널](docs/ko/cli.md#terminal-cli)에서 하는 [Block Cascade](docs/ko/features.md#what-it-does), 그리고 내 모델과 두는 [체스](docs/ko/features.md#what-it-does)와 전체 대국 검토
- **휴대폰에서**: 채팅용 Android 앱 [Comedy Chat](docs/ko/install.md#comedy-chat-the-android-app), API 키나 내 PC의 모델로 사용
- **어디서나**: 데스크톱 앱, 브라우저 버전, [터미널 CLI](docs/ko/cli.md#terminal-cli)에서, 10개 언어로, Windows, macOS, Linux에서 사용할 수 있습니다

[전체 기능](docs/ko/features.md#what-it-does)을 보세요.

### 문서

| 페이지 | 내용 |
| --- | --- |
| [이미지로 보는 가이드](https://1-7x2.github.io/comedy-harness/docs/guide/ko/) | 기본 기능을 하나씩: 메시지, 모델, 토글, 메뉴, 마우스 오른쪽 버튼, 권한 |
| [설치와 시작](docs/ko/install.md) | 설치, 시작, 설치 프로그램과 제거 프로그램, 다른 기기로 옮기기 |
| [기능](docs/ko/features.md) | 한눈에 보는 전체 기능, 채팅, 문서, Obsidian 노트, 단축키 |
| [에이전트와 모드](docs/ko/agents.md) | 모드, 도우미 에이전트, 자동화, 필요할 때 불러오는 도구와 가이드, 정직한 작업 규칙 |
| [모델과 제공업체](docs/ko/models.md) | 제공업체, 로컬 모델 서버, 가격, 작은 모델의 도구 호출 |
| [내장 도구](docs/ko/tools.md) | REA, CodeGraph, MCP, 브라우저 탭, 컴퓨터 사용, 미디어 스튜디오 등 |
| [숨은 플러그인](docs/ko/plugins.md) | 비전, 색 선택기, 동영상 프레임, 듣기, 말장난과 농담 |
| [환경, Git, GitHub](docs/ko/git.md) | 로컬, Git Worktree, SSH, WSL, 풀 리퀘스트, 이슈, 액션, PR 지켜보기 |
| [권한과 안전](docs/ko/permissions.md) | 프리셋, 하드 제한, Sandbox, 폴더 신뢰하기 |
| [터미널 CLI와 명령](docs/ko/cli.md) | CLI, 슬래시 명령, `!command`, 인계와 내보내기 |
| [슬래시 명령](docs/ko/commands.md) | 모든 `/` 명령과 쓸 수 있는 곳 |
| [훅, 확장 프로그램, 저장 공간](docs/ko/extend.md) | 훅, 확장 프로그램, 웹훅, 채널, 저장 공간과 추적 |
| [새로운 기능과 역사](docs/ko/changelog.md) | 최신 라운드, 만들어진 과정 |

### 기여하기

버그 보고와 아이디어는 [Issues](https://github.com/1-7x2/comedy-harness/issues)에서 환영합니다. 풀 리퀘스트를 열기 전에 [기여 가이드](CONTRIBUTING.md)를 읽어 주세요. 보안 문제를 보고하려면 [보안 정책](SECURITY.md)을 보세요.

### 라이선스

Comedy Harness는 [MIT 라이선스](LICENSE)를 따릅니다. `public/vendor/`에 포함된 라이브러리는 각자의 라이선스를 따르며, [LICENSES.txt](public/vendor/LICENSES.txt)에 정리되어 있습니다.
