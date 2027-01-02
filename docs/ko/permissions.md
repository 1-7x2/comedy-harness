<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 권한과 안전

AI가 묻지 않고 할 수 있는 일, 서버의 하드 제한, Sandbox, 나만의 규칙, 프로젝트 폴더 신뢰하기, 그리고 데스크톱 앱 자체의 안전 장치를 설명합니다.

**목차:** [권한: 하드 제한, Sandbox, 나만의 규칙](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [프로젝트 폴더 신뢰하기](#trusting-a-project-folder) · [휴대폰에서 승인](#approve-from-your-phone) · [데스크톱 앱 안전](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## 권한: 하드 제한, Sandbox, 나만의 규칙

승인 카드는 도구가 실행되기 전에 물어봅니다. 아래 제한은 무엇을 요청하고 승인했든 서버에서 항상 적용되며, 앱, 도우미, 자동화, 터미널 탭, CLI 모두에 똑같이 적용됩니다(`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **Comedy Harness 안에서만 일어나는 일은 묻지 않습니다.** 내 PC에서 아무것도 바꾸지 않기 때문입니다. 브라우저 탭, 메모리, 자동화(삭제할 때만 묻습니다), 도우미, 닫힌 상자 안의 코드, 자체 폴더에 만드는 새 그림, 소리, 문서가 그렇습니다. **매번 묻기**는 그래도 묻습니다. 무엇을 골랐든 항상 묻는 것은 AI가 만든 도구, 웹사이트에서의 구매, 보내기, 삭제, 설정 변경, 채팅 삭제, 그리고 다운로드입니다. 권한, 샌드박스, 키, 서버 주소는 허락하더라도 AI가 바꾸지 않습니다.
- **권한 규칙**(권한 버튼 → 허용 목록 및 차단 목록, 전체 또는 프로젝트별)은 한 줄에 하나씩 씁니다: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)`(Turbo에서도 물어봄), `allow run_command(npm test)`(묻지 않고 실행), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. 패턴은 도구에 따라 명령, 파일 경로(프로젝트 기준 상대 경로 또는 전체 경로), 주소 또는 검색어와 비교합니다. 차단이 확인보다, 확인이 허용보다 우선하며, 다운로드는 여전히 물어보고, 허용 규칙이 Sandbox나 차단 목록을 풀어 주는 일은 없습니다.
- **명령 차단 목록은 항상 막습니다.** 승인했더라도 마찬가지이며, 구절 전체를 기준으로 일치시킵니다. 예를 들어 `format`은 `format D:`를 막지만 `git log --format`이나 `Format-Table`은 막지 않습니다.
- **이제 Sandbox가 진짜 샌드박스입니다**(예전에는 Workspace와 똑같이 동작했습니다). 작업 폴더 밖의 파일은 읽지도 쓰지도 못합니다(채팅에 추가한 폴더는 여전히 읽을 수 있습니다). 명령은 그 밖의 경로를 지정하거나(Windows와 설치된 프로그램은 괜찮습니다), `..`로 빠져나가거나, 홈 폴더에 접근하거나, 관리자 권한으로 실행하거나, 레지스트리, 서비스, 예약 작업, 방화벽, Windows Defender를 바꿀 수 없습니다. 또 Comedy Harness의 환경에 있는 API 키, 토큰, 비밀번호 없이 실행됩니다. 비밀 정보처럼 보이는 파일(`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example`과 공개 키는 괜찮습니다)은 이 프리셋에서 AI가 읽지도 쓰지도 못합니다. 다운로드 가드는 여전히 먼저 물어봅니다.
- **그 위에 운영 체제 자체의 샌드박스**도 있습니다(설정 → 권한 → 운영 체제 샌드박스, `lib/sandbox.js`). Windows에서 Sandbox 프리셋의 명령은 권한이 거의 없는 별도의 로컬 사용자 `ComedySandbox`로 실행됩니다. 이 사용자는 지정된 프로젝트 폴더에만 접근할 수 있고, 프로젝트의 비밀 파일은 접근이 거부되며, 내 파일은 읽을 수 없습니다. 이 사용자를 만들려면 관리자 권한이 한 번 필요하며(**설정(관리자)**: Windows의 UAC 창에 답합니다. 무작위로 만든 비밀번호는 DPAPI로 봉인됩니다), 이때 OS 샌드박스도 함께 켜집니다(**제거**하면 꺼집니다). 설정 아래의 안내문에 켜면 무엇이 바뀌는지 나와 있고, **테스트**는 그 안의 명령이 내 홈 폴더를 읽을 수 없는지 확인합니다. PowerShell에서는 프로젝트가 `ComedyWork:\` 드라이브로 보입니다(그 사용자로 실행되는 PowerShell은 프로젝트 위의 폴더, 곧 내 폴더를 볼 수 없습니다). Windows에서는 네트워크를 막지 않습니다. Linux에서는 bubblewrap입니다(시스템은 읽기 전용, 홈 폴더는 nvm이나 cargo 같은 툴체인만 빼고 숨김, 프로젝트만 쓰기 가능, 비밀 파일 숨김, 인터넷이 꺼져 있으면 네트워크 없음). macOS에서는 같은 프로필의 sandbox-exec입니다. 터미널에서는 `comedy sandbox install|uninstall|test`로 같은 일을 할 수 있습니다.
- **명령의 비밀 정보**는 Sandbox 프리셋이 아닐 때(설정 → 권한) 그대로 전달하거나(기본값), 가리거나(변수는 있지만 값은 자리 표시자), 제거할 수 있습니다. 가려 둔 값을 선택한 사이트에서 다시 바꿔 넣는 프록시는 일부러 넣지 않았습니다. HTTPS에서는 모든 프로그램이 신뢰하는 루트 인증서(시스템 변경)가 필요하고, Comedy Harness가 그 프로그램들의 모든 트래픽을 읽을 수 있게 되기 때문입니다.
- **인터넷 끔은 정말로 꺼집니다.** AI의 웹 도구에 적용되며(서버도 거부합니다), **일부 사이트**는 그 밖의 사이트를 물어봅니다.
- **AI의 웹 도구는 Comedy Harness 자체를 열지 않습니다**(Comedy Harness의 API는 명령을 실행하고 내 채팅을 담고 있기 때문입니다). 링크 로컬 주소나 클라우드 메타데이터 주소도 열지 않으며, 리디렉션을 거쳐도 마찬가지입니다. AI가 시작한 로컬 서버(`localhost:3000`)는 여전히 열립니다. 읽기를 포함한 모든 API 호출에는 앱 자체의 헤더가 필요하므로, 주소만 아는 페이지나 프로그램은 채팅을 읽을 수 없습니다.
- **더 많은 다운로드를 잡아냅니다.** `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, 셸로 파이프하는 모든 것(`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, 패키지를 설치하거나 가져온 것을 저장하는 `.js`/`.py`/`.sh` 스크립트가 해당됩니다.

<a id="trusting-a-project-folder"></a>

## 프로젝트 폴더 신뢰하기

폴더 자체의 설정(`.mcp.json` 서버, `.comedy/hooks.json`, 프로젝트 확장 프로그램, 스킬의 `!command` 줄, `.comedy/launch.json`, 프로젝트 규칙)은 내 PC에서 명령을 실행할 수 있으므로, 폴더를 신뢰하기 전에는 불러오지 않습니다(`lib/trust.js`). 프로젝트 목록에 있는 폴더, 또는 안의 항목을 이미 승인한 폴더는 신뢰한 것으로 칩니다.

- **네 가지 상태:** 신뢰함(데이터 폴더의 `trust.json`에 저장), 세션(다시 시작할 때까지), 제한됨(읽기 전용: 프로젝트 설정 없음, 그 폴더에서 파일 쓰기나 명령 실행 없음), 신뢰 안 함(아직 정하지 않음).
- **터미널 CLI:** 모르는 폴더를 처음 열면 폴더에 무엇이 있는지 나열하고 `[y]es permanently / [s]ession only / [r]estricted read-only`를 묻습니다. `--trust`는 미리 승인합니다. `comedy trust [path]`는 폴더를 신뢰하고, `comedy trust list`, `status`, `session`, `restrict`, `revoke`(각각 경로를 덧붙일 수 있음)로 목록을 관리합니다.
- **서버:** `GET /api/trust?workspace=<folder>`는 그 폴더가 `needsPrompt`인지 알려 주고, `POST /api/trust`(`workspace`, `state` 또는 `action: "revoke"`)는 상태를 정합니다.
- **앱:** 이런 폴더에서 첫 메시지를 보내면 **영구적으로 신뢰**, **앱을 닫을 때까지 신뢰**, **제한됨(읽기 전용)** 중에서 묻습니다. 설정 → 권한 → **신뢰한 폴더…**에 목록이 있고 **신뢰 취소**를 할 수 있습니다.
- **저장된 키.** `GET /api/keyring/status`는 이 시스템에서 키를 봉인할 수 있는지 알려 주며, 그렇지 않으면 `warning`이 들어 있습니다(예를 들어 `COMEDY_PLAIN_KEYS=1`이면 키가 `settings.json`에 평문으로 남습니다). 설정 → 모델 및 키에도 이 경고가 표시됩니다.

<a id="approve-from-your-phone"></a>

## 휴대폰에서 승인

기본값은 꺼짐입니다(설정 → 권한 → **휴대폰에서 승인**). 켜면 집 네트워크에 포트가 열립니다(`lib/phone.js`, `lib/phonealerts.js`). 계정이 필요 없고 인터넷을 거치지 않습니다.

- **한 번만 페어링:** QR 코드를 스캔하거나, 휴대폰에서 주소를 열고 6자리 코드를 입력하세요. 페이지가 열려 있는 동안 AI의 요청이 **허용**과 **거부** 버튼과 함께 표시되고, 요청이 온 채팅도 읽을 수 있습니다. AI가 묻는 질문은 앱에 남습니다. 같은 휴대폰을 다시 페어링해도 항목은 하나로 유지되고, 설정에서 이름을 바꿀 수 있으며, 휴대폰에서 **이 페어링 잊기**를 누르면 내 PC의 목록에서도 사라집니다.
- **알림(Android):** 브라우저는 집 네트워크에서 오는 알림을 표시할 수 없으므로, 무료 오픈 소스 앱 [ntfy](https://ntfy.sh)가 계정 없이 대신합니다. 휴대폰의 페이지에 두 단계가 있습니다. 앱을 설치한 다음 **ntfy 연결**을 누르세요. 그 뒤로 모든 요청은 **허용**과 **거부**가 있는 알림으로 내 PC에서 휴대폰으로 바로 오고, 어디서든 응답하면 사라집니다.
- **알림이 오지 않으면:** 설정에서 휴대폰마다 알림이 켜져 있는지 볼 수 있고, 휴대폰의 페이지에서 테스트 알림을 보낼 수 있습니다. ntfy가 백그라운드에서 실행되도록 허용하고(일부 휴대폰은 앱을 절전 상태로 만듭니다), 내 PC의 주소가 바뀌었다면 **ntfy 연결**을 다시 누르세요.
- **iPhone과 iPad**에서는 ntfy가 PC에서 바로 알림을 받을 수 없으므로, 페이지가 열려 있는 동안에만 요청이 보입니다.
- **같은 Wi-Fi에서만** 됩니다(Tailscale 같은 사설 네트워크 앱을 쓰는 경우는 예외). 연결은 일반 HTTP이므로 공용 Wi-Fi가 아닌 집에서 사용하세요.
- **휴대폰의 Comedy Chat**은 자체 코드를 쓰는 별도의 스위치입니다. [Android 앱](install.md#comedy-chat-the-android-app)이 내 PC의 모델을 쓸 수 있게 하며, 그 밖에는 아무것도 허용하지 않습니다. 둘 중 하나로 페어링한 휴대폰은 다른 하나를 할 수 없습니다.

<a id="desktop-app"></a>

## 데스크톱 앱 안전

- 페이지는 작은 preload 브리지(`electron/preload.cjs`: 창 버튼, 폴더 선택기)를 통해 창과 대화하며, 앱 자체의 페이지에서 온 것인지 확인합니다. 예전에는 페이지의 어떤 프레임이든 쓸 수 있는 콘솔 메시지를 보냈습니다.
- Content-Security-Policy: 스크립트는 Comedy Harness 자체에서만 불러오고, 다른 사이트에서 가져오거나 다른 사이트로 보내는 것은 없으며, 플러그인도 없습니다. HTML 결과물과 MCP Apps는 데스크톱 앱에서는 앱 자체의 `comedy-art://` 스킴(브라우저에서는 미리 보기 주소)에서 열리며, 자체의 엄격한 정책을 가진 별개의 출처입니다.
- AI를 위해 페이지를 여는 숨은 창은 자체 메모리 세션을 씁니다(앱의 저장소는 전혀 쓰지 않고, 닫으면 쿠키가 사라집니다). Comedy Harness의 주소는 열 수 없고, 카메라, 마이크, 위치 권한도 받지 못합니다.
- 데스크톱 앱에서는 **Windows 자체의 폴더 선택기**를 씁니다.
- **알림**: 창이 백그라운드에 있을 때 답변이 끝나거나 내 확인이 필요하면 알려 줍니다(설정 → 일반에서 끌 수 있습니다).
- AI가 시작한 백그라운드 작업(개발 서버, 감시 프로세스)은 Comedy Harness를 닫을 때 멈춥니다. 예전에는 계속 실행되면서 포트를 붙잡고 있었습니다.

---

← [환경, Git, GitHub](git.md) · [전체 페이지](README.md) · [터미널 CLI와 명령](cli.md) →
