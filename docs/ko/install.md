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

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 설치와 시작

Comedy Harness를 시작하는 방법(데스크톱 앱, 브라우저 버전, 터미널), 직접 빌드하기, 설치 프로그램 사용하기, 다른 기기로 채팅 옮기기를 설명합니다.

**이 페이지의 내용:** [시작하기](#start-it) · [설치 프로그램과 제거 프로그램](#the-setup-and-the-uninstaller) · [데스크톱 앱 다시 빌드하기](#rebuilding-the-desktop-app) · [설치 프로그램 빌드와 사용](#building-and-using-the-installers) · [다른 기기로 옮기기](#moving-to-another-device) · [파일이 저장되는 곳](#where-things-live)

<a id="start-it"></a>

## 시작하기

**데스크톱 앱(Windows):** `dist/Comedy Harness-win32-x64/Comedy Harness.exe`를 여세요. `Comedy Harness-win32-x64` 폴더 전체가 포터블입니다. 어디에든, USB 메모리에도 복사할 수 있고, `.exe`를 시작 메뉴나 작업 표시줄에 고정할 수 있습니다. Node.js는 필요 없습니다.

**런처 하나로:** **`Comedy Harness.cmd`**를 더블클릭하세요. 데스크톱 앱이 빌드되어 있으면 데스크톱 앱을, 아니면 브라우저 버전(http://127.0.0.1:7777 에서 실행되는 `node server.js`, Node.js 20 이상만 있으면 됨)을 엽니다.

**터미널 CLI(내장):** 사이드바 아래쪽의 `>_` 버튼을 누르거나 `/cli`를 입력하면 별도 창에서 열리며, 앱과 같은 채팅과 설정으로 작업합니다. 터미널에서는 대화형 채팅에 `"Comedy Harness.cmd" cli`를 쓰거나, `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help` 같은 CLI 명령을 쓰면 됩니다.

**프롬프트 속 링크:** 질문과 함께 링크를 붙여 넣으면(`https://site.org What is this?`) 어떤 모델이든 에이전트가 먼저 그 링크를 열고 페이지 내용을 바탕으로 답합니다. 입력한 링크가 실제 사이트를 가리키는 것으로 확인되면, 답변 속 링크처럼 빨간색으로 바뀝니다.

**업데이트:** GitHub에 지금 쓰는 사본보다 새로운 릴리스가 있고 그 릴리스의 검사가 모두 통과하면, 집중 모드 왼쪽에 **업데이트** 버튼이 나타납니다(CLI의 배너에는 `Update Now (run 'comedy upgrade' to update version)`가 표시됩니다). 아직 릴리스에 들어가지 않은 `main` 브랜치의 변경은 아무것도 표시하지 않습니다. 이 버튼은 소스 폴더를 그 릴리스로 맞추고, 데스크톱 앱을 다시 빌드한 뒤 다시 엽니다. `update.bat`만 실행하면 가져오기 없이 패키지를 새로 고치고 다시 빌드하며, `update.bat pull`은 먼저 `main`의 최신 상태를 가져옵니다.

**업데이트 후** Comedy Harness는 Windows, macOS, Linux에서 스스로 다시 열립니다. 업데이트가 실패하면 쓰던 버전이 대신 열립니다. 설치된 사본은 새 릴리스를 내려받아 확인하고 교체한 뒤 다시 열립니다. 쓸 수 없는 위치에 있는 사본(시스템 패키지, AppImage)이나 폴더에 다른 파일도 들어 있는 사본은 파일이 어디 있는지 알려 줍니다.

**로딩 화면:** 앱이 열리는 동안 설정, 채팅, 모델, 도구, 인터넷 연결이 모두 있고 작동하는지 확인합니다. **건너뛰기**(또는 Esc)를 누르면 바로 닫힙니다. **설정 → 일반**에서 끌 수 있습니다.

데스크톱 앱과 브라우저 앱은 채팅 폴더를 따로 씁니다(아래 참고). 데스크톱 앱이 시작될 때 브라우저 버전의 `data/` 폴더에 있는 채팅을 합쳐 오므로(더 새로운 사본이 우선), 어느 쪽에서 만든 채팅이든 앱에 나타납니다. 채팅은 답변이 아직 스트리밍되는 동안에도 저장되고 창이 닫힐 때 한 번 더 저장되므로, 충돌이나 갑작스러운 종료로 잃는 내용은 길어야 몇 초 분량입니다. 답변 도중에 닫힌 채팅은 다시 열 때 그 사실을 알려 줍니다("Comedy Harness가 닫히면서 이 답변이 중단되었습니다. “계속”이라고 보내면 이어서 진행합니다.").

<a id="the-setup-and-the-uninstaller"></a>

## 설치 프로그램과 제거 프로그램

Windows 설치 프로그램, 디스크 이미지에서 연 macOS 앱, Linux 압축 파일의 **Comedy Harness Setup**(또는 그 안의 `install.sh`)은 같은 설치 창을 엽니다(`electron/setupmode.js`, `lib/setup/`). 언어와 폴더를 물은 뒤 체크리스트를 보여 줍니다: **Ollama**, **Obsidian**, **Git**, **GitHub CLI**. 모두 제작자의 공식 릴리스에서 받고, 실행하기 전에 GitHub가 알려 주는 SHA-256으로 확인합니다(Windows에서는 게시자의 서명도). 이미 PC에 있는 것은 그렇게 표시합니다. Comedy Harness 자체 도구도 항상 데이터 폴더에 함께 설치되어 나중에 빠지는 것이 없습니다: 충분히 새로운 Node.js가 없는 PC에는 Node.js, 그리고 CodeGraph, RTK, 언어 서버와 포매터. REA는 들어 있지 않습니다. 앱이 처음 시작할 때 REA를 직접 설치합니다.

이어서 Ollama(시작, 모델 다운로드, 터미널에서 대화), Obsidian(보관함, 폴더, 노트, Markdown), GitHub(계정, `gh auth login`, `gh auth setup-git`, 이름과 이메일) 가이드가 Windows, macOS, Linux별 단계와 함께 나옵니다. **설정 → 일반 → 설정 가이드…**는 앱 안에서 다른 가이드를 엽니다. Comedy Harness에서 Ollama, Obsidian, GitHub를 쓰는 방법(어디를 누르는지, 메시지 입력란에 바로 들어가는 해 볼 질문)과, 아직 PC에 없는 프로그램을 위한 **설치** 버튼이 있습니다. 설치 프로그램을 거치지 않은 사본(포터블 zip, `.deb`)은 처음 시작할 때 이 가이드를 보여 줍니다. 설치 프로그램은 `comedy`와 `gh` 명령을 터미널에 추가할 수도 있으며, 설치된 앱은 데이터 폴더에 코드 사본을 두어 소스 폴더 없이도 터미널 CLI와 IDE 연결이 작동합니다.

**제거**(설치된 앱, 또는 **설정 → 일반 → Comedy Harness 제거…**)하면 제거 창이 열립니다. Comedy Harness가 PC에 둔 모든 것을 지웁니다: 앱 폴더, 설치에 쓴 설치 파일, 다운로드한 프로그램, 캐시, 바로 가기와 설치된 앱 항목, 로그인 시 시작, `comedy://` 링크, IDE와 브라우저의 연결, `comedy` 명령. 삭제하면 되돌릴 수 없는 것은 선택을 해제하지 않는 한 남깁니다: 채팅, 설정과 키, AI가 만들어 준 파일, `~/.comedy`에 있는 내 스킬과 규칙, Git 워크트리 사본에 있는 끝나지 않은 작업. 설치 프로그램이 설치한 프로그램(Ollama와 모델, Obsidian, Git)은 선택했을 때만 지웁니다. Obsidian 보관함과 프로젝트는 절대 건드리지 않습니다. 앱 자체 폴더는 창을 닫고 잠시 뒤에 사라집니다. 창 없는 제거는 되돌릴 수 없는 것을 모두 남깁니다: `"<dir>\Comedy Harness.exe" --uninstall --silent`(이전 설치에는 `"<dir>\uninstall.cmd" /S`도 있습니다).

<a id="rebuilding-the-desktop-app"></a>

## 데스크톱 앱 다시 빌드하기

```bash
npm install
npm run icon
npm run package
```

`npm install`은 Electron(약 110 MB)과 Electron Packager를 내려받습니다. 브라우저 버전에는 둘 다 필요 없습니다. 패키징하지 않고 소스에서 데스크톱 앱을 시작하려면 `npm run app`을 실행하세요.

`npm run package`는 앱의 Electron 퓨즈도 설정합니다(`scripts/fuses.mjs`: 일반 Node로 실행 불가, `NODE_OPTIONS`나 인스펙터 플래그 사용 불가, 쿠키 암호화, 앱은 자신의 `app.asar`에서만 실행). `npm run package:linux`는 어느 PC에서든 Linux 앱을 빌드합니다. `npm run package:mac`에는 Mac이 필요하거나, 개발자 모드 또는 관리자 권한이 있는 Windows가 필요합니다(macOS 앱에는 심볼릭 링크가 들어 있는데, Windows에서는 그런 경우에만 심볼릭 링크를 만들 수 있습니다).

<a id="building-and-using-the-installers"></a>

## 설치 프로그램 빌드와 사용

운영 체제마다 `scripts/installer/` 아래에 선택 사항인 독립 설치 프로그램 스크립트가 있으며, 운영 체제에 기본으로 들어 있는 도구만 씁니다(NSIS, WiX, Inno Setup, `appimagetool`을 내려받지 않음). 이 스크립트는 이미 패키징된 앱 폴더를 받아서(`--app <dir>`, `--out <dir>`) 작업하며, `electron-packager`를 직접 실행하지는 않습니다.

- **Windows:** `npm run installer`는 `dist/Comedy Harness Setup <version>.exe`를 빌드합니다. 앱 아이콘과 버전을 가진 작은 설치 프로그램으로, Windows에 들어 있는 C# 컴파일러(.NET Framework 4)로 컴파일되고, 그 뒤에 패키징된 앱이 zip 하나로 붙어 있습니다. 열면 앱 아이콘이 있는 작은 창 뒤에서 앱을 임시 폴더에 풀고, 거기서 설치 창을 엽니다. 설치 창이 직접 앱을 `%LOCALAPPDATA%\Programs\Comedy Harness`에 넣고(`lib/setup/place.js`, 스크립트 없음, 관리자 확인 없음), 시작 메뉴 바로 가기(바탕 화면 바로 가기는 선택)와 **설치된 앱** 항목을 만듭니다. 기존 설치 위에서 더 새 설치 프로그램을 실행하면 그 자리에서 업데이트되고, 앱은 시작할 때마다 설치된 앱의 버전을 최신으로 유지합니다(**지금 업데이트** 후에도). 창 없이 또는 스크립트로 실행하려면: `"Comedy Harness Setup <version>.exe" /S`(이전에 설치한 곳, 없으면 기본 폴더)에 `/D=<dir>`와 `/DESKTOP` 또는 `/NODESKTOP`을 붙입니다. `/Q`도 됩니다. 창 없는 제거는 `"<dir>\Comedy Harness.exe" --uninstall --silent`입니다.
- **macOS:** `npm run installer:mac`(macOS에서 실행)은 `hdiutil`로 `dist/Comedy Harness-<version>-x64.dmg`와 `dist/Comedy Harness-<version>-arm64.dmg`를 빌드하며, 여기에는 `Comedy Harness.app`과 `/Applications` 링크가 들어 있습니다. `.dmg`를 열고 앱을 응용 프로그램(Applications) 폴더로 끌어다 놓으세요. 앱과 디스크 이미지에는 앱 아이콘이 표시됩니다(`build/icon.icns`, `npm run icon`으로 만듦). 이전에는 Mac 앱에 Electron 아이콘이 있었습니다.
- **Linux:** `npm run installer:linux`(Linux에서 실행)는 Debian/Ubuntu용 `.deb`(`dpkg-deb`: `/opt/comedy-harness/`에 설치, `ulimit`로 코어 덤프를 끈 `/usr/bin/comedy-harness` 런처, `.desktop` 항목, hicolor 아이콘, `chrome-sandbox`를 `root:4755`로 설정하는 `postinst` 스크립트)와 `install.sh` / `uninstall.sh`가 든 사용자별 `.tar.gz`(`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, 아이콘 — root 권한 불필요; Ubuntu 24.04 이상에서는 `install.sh`가 출력하는 `chrome-sandbox` 안내를 보세요)를 빌드합니다. `.tar.gz`에서는 **Comedy Harness Setup**을 두 번 클릭하면 터미널 없이 설치 창이 열립니다. `.deb`에는 AppStream 데이터(`/usr/share/metainfo`)가 들어 있어, 열리는 소프트웨어 설치 프로그램에 앱의 이름과 아이콘이 표시됩니다. AppImage는 `appimagetool`을 내려받아야 하므로 빌드하지 않습니다.
- **업데이트:** GitHub Releases에는 포터블 `.zip` 압축 파일(내장 자동 업데이트 기능이 우선 사용)과 위의 설치 프로그램이 `SHA256SUMS`와 함께 올라갑니다.

<a id="moving-to-another-device"></a>

## 다른 기기로 옮기기

1. **⇅ 가져오기 / 내보내기 → 내보내기 → 모든 채팅**을 누르면 `comedy-harness-export-YYYY-MM-DD.json`이 저장됩니다.
2. 그 파일을 다른 기기로 복사합니다(USB, 이메일, 클라우드 드라이브 등).
3. 다른 기기에서 **⇅ 가져오기 / 내보내기 → 가져오기**를 누른 뒤 파일을 끌어다 놓습니다.

가져오기는 아무것도 지우지 않습니다. 같은 채팅이 두 기기에 모두 있으면 더 새로운 사본이 우선합니다. 채팅의 작업 폴더가 새 기기에 없으면 폴더 칩이 노란색으로 바뀌며, 클릭해서 다른 폴더를 고를 수 있습니다.

<a id="where-things-live"></a>

## 파일이 저장되는 곳

- **데스크톱 앱:** `%APPDATA%\Comedy Harness\data\`
- **브라우저 버전:** `server.js` 옆의 `data/`

각 데이터 폴더에는 다음이 들어 있습니다:

- `sessions/*.json`: 채팅마다 파일 하나(앱과 터미널 CLI의 채팅)
- `checkpoints/<chat>/`: AI가 바꾸기 전 파일의 사본(되돌리기와 `/rewind`용)
- `settings.json`: API 키를 포함한 설정(키는 이 컴퓨터에만 있으며 내 Windows 계정으로 암호화됩니다). 예전의 단일 DeepSeek 키는 새 키 목록으로 자동으로 옮겨집니다

데스크톱 앱 창은 7778 포트가 사용 중이면 다른 포트에서 계속 작동합니다. 개발자 도구는 F12로 열고, Ctrl+R로 새로 고칩니다.

데이터를 다른 곳에 두려면 `COMEDY_DATA`를, 포트를 바꾸려면 `COMEDY_PORT`를 설정하세요.

---

[전체 페이지](README.md) · [기능](features.md) →
