<p align="center">
  <a href="../zh-CN/changelog.md">中文（简体）</a> |
  <a href="../en/changelog.md">English</a> |
  <a href="../fr/changelog.md">Français</a> |
  <a href="../de/changelog.md">Deutsch</a> |
  <a href="../id/changelog.md">Bahasa Indonesia</a> |
  <a href="../ja/changelog.md">日本語</a> |
  <a href="../ko/changelog.md">한국어</a> |
  <a href="../pt/changelog.md">Português</a> |
  <a href="../ru/changelog.md">Русский</a> |
  <a href="../es/changelog.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 새로운 기능과 역사

최신 기능 라운드, Comedy Harness가 만들어진 과정, 그리고 Local AI Studio에서 가져온 것들을 정리했습니다.

**이 페이지의 내용:** [2026년 12월의 새 기능: 코드 모드, ACP로 연결하는 IDE, 오프라인 안내, 업데이트 버튼, 환경 고정](#new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins) · [이번 라운드의 새 기능](#new-in-this-round) · [만들어진 과정](#how-it-was-built) · [Local AI Studio에서](#from-local-ai-studio)

<a id="new-in-december-2026-code-mode-ides-over-acp-the-offline-note-the-update-button-environment-pins"></a>

## 2026년 12월의 새 기능: 코드 모드, ACP로 연결하는 IDE, 오프라인 안내, 업데이트 버튼, 환경 고정

- **Anthropic 방식의 코드 모드**(`lib/codemode.js`, `lib/coderun.js`, `lib/coderun-host.mjs`, `code-mode` 가이드). Anthropic의 [Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp)와 Pi의 codemode를 따릅니다. `run_code`에서는 모든 도구가 읽기 전용 트리 `servers/<server>/<tool>.js`의 함수입니다(MCP 서버, REA, 그리고 `builtin` 아래의 앱 자체 도구). 코드는 서버를 나열하고, `searchTools(query, detail)`로 도구를 찾고, 모든 스키마를 미리 불러오는 대신 필요한 정의만 읽습니다. MCP와 REA의 답은 객체로 돌아오므로 코드가 걸러 낼 수 있고, 로그로 남기거나 반환한 것만 모델에 전달됩니다. `workspace/`는 실행 사이에 파일을 보관하고, `skills/<name>/`는 재사용할 함수를 보관하며(`importSkill`), 둘 다 Comedy Harness의 데이터 폴더에 프로젝트마다 하나씩 있습니다. **코드 모드에서 개인 정보 숨기기**(설정 → 권한, 기본으로 꺼짐): 이메일, 전화번호, 카드 번호, IBAN, SSN이 `[EMAIL_1]` 같은 토큰으로 모델에 전달되고, 이후 도구 호출에 들어간 토큰은 다시 실제 값으로 바뀌므로, 모델이 데이터를 보지 못한 채 도구 사이에서 데이터가 오갑니다.
- **ACP로 IDE에 연결**(`lib/acp.js`, `lib/ideconnect.js`, 설정 → 일반 → IDE 연결, `comedy setup-ide`). Comedy Harness는 [Agent Client Protocol](https://agentclientprotocol.com) 에이전트입니다(`comedy acp`, stdio 위의 JSON-RPC, 프로토콜 버전 1). IDE가 이를 시작하면 같은 에이전트, 모델, 채팅, 모드(에이전트, 계획, 채팅, 목표, Boost), 계획과 승인을 쓰며, 편집에는 diff가 붙습니다. IDE에서 만든 채팅은 앱의 사이드바에도 나타나고, `session/load`로 다시 열 수 있습니다. IDE의 모델 선택기에는 Comedy Harness에 있는 모든 모델(최근 사용한 것 먼저, 그다음 Ollama, 그다음 각 제공업체의 모델)이 생각 수준과 모드 옆에 나열되며, 어느 것을 바꿔도 채팅은 이어집니다. T3 Code는 처음 256개만 보여 주며, 나머지는 사용자 지정 모델로 직접 입력할 수 있습니다(`openrouter:…`, `ollama:…`). 데스크톱 앱은 시작할 때 찾아낸 모든 IDE에 자신을 등록합니다: Zed, JetBrains IDE, Windsurf, T3 Code(몇 초 안에 알아차리며 다시 시작할 필요가 없습니다), 모든 Obsidian 보관함(**Agent Client** 플러그인이 없는 보관함에는 **플러그인 설치…**가 표시됩니다. GitHub에서 플러그인(약 1MB)을 다운로드하며 매번 묻고, 그 보관함에서 켜고 연결합니다. 그 뒤에 Obsidian을 다시 시작하고, 보관함 제작자를 신뢰하는지 물으면 플러그인이 실행되도록 신뢰하세요), 그리고 VS Code 계열(VS Code, Cursor, Antigravity, Kiro, Trae, VSCodium. **ACP Client** 확장이 필요한데 이는 다운로드이므로 매번 묻습니다). 각 IDE의 설정 파일은 먼저 `.comedy-backup` 사본을 만들고, 그 안의 다른 설정은 건드리지 않으며, **연결 해제**를 누르면 항목을 다시 뺍니다. 설정 → 일반의 **이 PC의 IDE와 Comedy Harness를 계속 연결해 두기**는 시작 시 점검을 끕니다. 아직 ACP로 되지 않는 것: 프롬프트 속 그림, 그리고 IDE가 넘겨주는 MCP 서버. 에이전트는 이 PC의 Node.js와 소스 폴더의 `cli.js`로 실행됩니다.
- **오프라인에서 작동하지 않는 것**(`public/offline.js`, `lib/netcheck.js`). 인터넷이나 Wi-Fi가 없으면 메시지 상자 위에 짧은 안내가 나타납니다: "오프라인 상태입니다. 다시 온라인이 될 때까지 일부 기능이 작동하지 않습니다." **작동하지 않는 기능**은 그 목록(클라우드 모델, 웹 검색과 페이지, GitHub, 웹사이트에서의 내 브라우저, 온라인 MCP 서버, 다운로드와 설치, SSH 폴더, 클라우드 모델을 쓰는 자동화)과 여전히 되는 것을 보여 줍니다. 오프라인일 때만 나타나고, 인터넷이 돌아오면 저절로 사라집니다. CLI는 배너에 "offline"을 표시하고, `/offline`이 같은 목록을 보여 줍니다. 목록은 `public/offline.js` 하나뿐이며, Obsidian의 완료 목록이 "Needs internet vs works offline" 아래에 이를 그대로 반영합니다.
- **업데이트 버튼**(`lib/selfupdate.js`, `GET /api/self-update`, 설정 → 일반 → 업데이트 확인). 집중 모드 왼쪽에 강조색으로 표시됩니다. GitHub에 이 사본보다 새로운 릴리스가 있고 **그리고** 그 릴리스의 모든 검사가 통과했을 때만 나타나며, 아직 릴리스되지 않은 `main`의 변경이거나 검사가 진행 중이거나 실패했으면 버튼이 없습니다. 누르면 변경이 몇 건인지 알려 준 뒤 별도 창에서 `update.bat pull relaunch`를 실행합니다: Comedy Harness가 닫히고, 그 릴리스를 가져오고, 다시 빌드한 뒤 다시 열립니다. 패키지로 설치한 앱은 옆에 있는 소스 폴더를 찾습니다(`build/version.json`이 빌드한 커밋을 기록하며, `scripts/stamp-version.mjs`가 씁니다). 다른 브랜치에서나 커밋하지 않은 변경이 있으면 실행되지 않으며 그 이유를 알려 줍니다.
- **환경 고정과 추가 폴더**: 위의 환경을 참고하세요.
- **내 모델과 체스**(`public/chess/`, `public/chessview.js`). `/chess`를 입력하거나 아무 모델에게나 대국을 청하면 채팅에 체스판이 열립니다. 시간(시간 제한 없음, 불릿, 블리츠, 래피드. 기본 10분)과 백·흑·무작위를 고른 뒤, 기물을 클릭하거나 끌어서 채팅의 모델과 둡니다. Comedy Harness가 공식 규칙(체크, 캐슬링, 앙파상, 프로모션, 모든 무승부)을 지키므로 모델은 반칙 수를 두거나 판에 없는 승리를 주장할 수 없습니다. 모델은 내 수를 기다리고, 살살 해 달라고 하지 않는 한 이기려고 둡니다. 체스 이야기를 하면 모델이 한 번만 체스판을 제안합니다. **대국 종료**로 멈추고, 무르기, 힌트, 재대결, PGN 기보도 있습니다.
- **체스 소리, 미끄러지는 기물, 대국 리뷰**(`public/chess/sound.js`, `public/chess/review.js`). 모든 수에 소리가 있습니다(착수, 잡기, 캐슬링, 체크, 프로모션, 대국 시작과 끝, 시간 부족). 소리 파일 없이 그 자리에서 만들며, 스피커 버튼으로 끌 수 있습니다. 기물은 순간 이동하지 않고 칸까지 미끄러져 갑니다. 대국이 끝나면 **대국 리뷰**가 열립니다. 대국을 한 수씩 다시 보여 주고(화살표 키나 재생), 내장 엔진이 각 수를 평가하며(최선, 훌륭함, 좋음, 정석, 부정확, 실수, 대실수), 더 나은 수를 화살표로, 양쪽의 정확도와 평가 막대를 보여 줍니다. 봇의 말풍선은 이제 판 위에서 사실인 것만 말합니다. 체크와 잡기에는 스스로 반응하고, 판과 맞지 않는 모델의 말은 버립니다. 체크는 킹 아래의 빛으로 보입니다.
- **주사위, 동전, 체스가 도구로**(`roll_dice`, `flip_coin`, `start_chess`). 언제 부를지는 모델이 정하므로, 굴린 뒤 “다시”나 “한 번 더”라고 하면 같은 주사위를 다시 굴립니다. 작은 모델에서는 harness가 직접 합니다.
- **브라우저에서 앱 열기**(`extension/popup.js`, `lib/bridgehost.mjs`). Comedy Harness Bridge 확장 프로그램의 버튼 → **앱 열기**를 누르면 Comedy Harness가 앞으로 나오고, 닫혀 있으면 마지막으로 실행된 곳에서 시작하며, 브라우저 버전이면 그 페이지를 엽니다. 설정 → 내 브라우저…에서 몇 번의 클릭으로 설정합니다. **Chrome에서 설정**(또는 Edge, Brave, Vivaldi)이 폴더를 복사하고 그 브라우저의 확장 프로그램 페이지를 열며, 확장 프로그램이 연결되면 대화 상자가 초록색이 됩니다. 앱을 업데이트하면 확장 프로그램이 스스로 다시 로드됩니다.
- **앱과 함께 시작하는 모델 서버와 Strata**(`lib/serverstart.js`). **이 PC의 모델 서버**에서 **Comedy Harness를 열 때 시작**을 켜면 저장한 서버가 Ollama처럼 앱을 열 때 자동으로 시작됩니다. Strata는 `strata runtime start --profile <profile>`, 다른 서버는 시작했던 명령으로 시작합니다. Strata는 Strata로 인식되고, 저장된 프로필을 추가할 수 있습니다. ComedyAgent에서는 Strata 모델이 Ollama 모델 옆에 `strata/<model>`로 표시되고, 모델에 사용자 이름(`comedy-4b` 등)을 붙이면 GitHub에 전체 이름 대신 그 이름이 표시됩니다. 각 서버는 실행하는 앱 이름(Strata, Jan, KoboldCpp 등)으로 표시되고, 엔진(llama.cpp)은 이름 아래에 표시됩니다. 리뷰에 Strata 모델이 필요한데 Strata가 실행 중이 아니면 ComedyAgent가 시작하고 모델을 기다립니다(`scripts/comedy-agent/strata.mjs`).
- **이 PC의 모든 모델 서버에서 쓰기 속도**(`public/context.js`의 `speedMeter`). 답변 아래의 tok/s가 이제 이 PC의 모든 서버에서 같은 숫자입니다. 프롬프트를 읽는 시간은 빼고 모델이 1초에 쓰는 토큰 수로, Ollama 답변이 보여 주는 것과 같습니다. Strata와 llama.cpp는 직접 이 값을 줍니다(`predicted_per_second`, `prompt_per_second`는 쓰지 않음). LM Studio, vLLM 등 다른 서버는 첫 단어부터 마지막 단어까지 시간을 잽니다. 전에는 Ollama 답변만 속도를 보여 줬습니다.
- **모든 모드에서, 어디서나 화면 보기**(`lib/computer/look.js`). AI는 무언가를 봐야 할 때마다 컴퓨터 사용을 시작하지 않고 `screen_capture`로 평범한 스크린숏을 찍을 수 있습니다. 채팅 모드와 계획 모드에서도, 데스크톱 앱뿐 아니라 브라우저 버전, 터미널, IDE 세션에서도 됩니다. 찍을 때마다 먼저 묻고(Turbo에서는 채팅마다 한 번), IDE는 여기에 '항상 허용'을 내놓지 않습니다. 데스크톱 앱이 없으면 macOS는 화면 기록만 있으면 되고, Linux는 X11이나 Wayland 스크린숏 포털을 씁니다.
- **ComedyAgent: 재부팅 후 Strata가 백그라운드에서 자동 시작, 간편한 모델 사용자 이름, 그리고 앱 안의 모든 설정**(`scripts/comedy-agent/strata.mjs`, `install-service.mjs`, `app.mjs`, `ui/`). ComedyAgent 러너 서비스를 설치하거나 동기화하면 이제 Ollama처럼 재부팅 후 Strata가 조용히 백그라운드에서 자동으로 시작되도록 등록합니다. Windows에서는 예약 작업(`ComedyAgent Strata`, 로그인 시 및 Windows 서비스의 요청 시 깨우기), macOS에서는 LaunchAgent, Linux에서는 `systemd --user` 유닛(XDG 자동 시작 대체 포함)입니다. ComedyAgent 앱은 Strata가 멈춰 있어도 저장된 Strata 프로필을 보여 주고, **설정**에 전용 **모델 사용자 이름** 구역과 모든 카드에 눈에 띄는 **@ 사용자 이름** 컨트롤을 추가하며, ComedyAgent의 모든 설정(Strata 프로필, 부팅 시 자동 시작, 시작 시간 제한, 검토 모드, 검토자 저장소 도구, 자동 수정, 생각, 컨텍스트 창, 온도, 요청 시간 제한, 봇 신원, 앱 포트, 러너 디렉터리)을 **설정**에 넣습니다. 2026-12-18부터는 역할 중 하나가 Strata 모델을 쓰거나 모델을 스스로 고를 때만 그렇게 합니다. 모든 역할이 Ollama나 클라우드 모델을 쓰면 앱은 열릴 때 Strata를 깨우지 않고, 다음 설치에서 작업을 없앱니다.
- **ComedyAgent: 클라우드 모델용 API 키**(`scripts/comedy-agent/keys.mjs`, `cloud.mjs`). Comedy Harness처럼 이제 ComedyAgent 앱도 API 키를 받습니다. **Settings**의 **API Keys**에서 36개 제공업체(OpenAI, Anthropic, Google, OpenRouter, DeepSeek 또는 직접 운영하는 서버) 중 하나를 고르고 키를 붙여 넣으면 저장하기 전에 확인합니다. 그러면 그 제공업체의 모델이 `cloud/<provider>/<model>` 형태로 **Models**에 Ollama와 Strata 모델 옆에 나타나며, 검토, 두 번째 확인, 자동 수정에 쓸 수 있습니다. 클라우드 모델은 직접 고를 때만 실행되고 저절로 쓰이지 않으며, 검토가 읽는 코드가 그 제공업체로 전송된다는 점을 앱이 먼저 알려 줍니다. 키는 내 PC의 `keys.json`에 남습니다(Windows에서는 암호화, macOS와 Linux에서는 나만 읽을 수 있는 파일). 페이지, 로그, GitHub에는 키가 절대 전달되지 않습니다. 키가 없으면 내 PC의 모델이 검토하고 요약에 그렇게 적습니다. 터미널에서는 `node scripts/comedy-agent/cli.mjs keys add <provider>`.
- **"/"와 "@" 메뉴가 모든 것을 찾습니다**(`public/commands.js`, `public/mentions.js`). "/"는 모든 명령을 그룹별로 보여 주고 자주 쓰는 것을 맨 위에 둡니다. 하는 일로도 찾고("picture"로 `/ocr`), 다른 이름으로도 찾습니다(`/slides`는 `/ppt`). 다음에 쓸 내용을 회색으로 알려 주며(`/calc`), 잘못 입력하면 AI에게 보내지 않고 "혹시 …인가요?"라고 묻습니다. **스킬** 페이지에도 같은 명령이 있고 검색할 수 있습니다. "@"는 종류마다 몇 개인지와 **더 보기**를 보여 주고, 공백이 있는 이름도 되며, 그림, PDF, Office 파일을 + 버튼처럼 첨부합니다. Obsidian 노트, 아티팩트, 이 채팅의 그림도 고를 수 있습니다. `@chat:`은 채팅 전체를, 다 들어가지 않으면 들어가는 만큼과 나머지 요약을 가져오고, 얼마나 가져왔는지 표시합니다. 저장한 프롬프트는 `$ARGUMENTS`로 내 글을 원하는 자리에 넣을 수 있습니다.
- **앱, 터미널, IDE에서 같은 명령**(`public/commands.js`, `cli.js`, `lib/acp.js`). 셋 모두 하나의 목록을 읽습니다. 터미널에는 `/rename`, `/fork`, `/export`, `/status`, `/note`, `/bg`, `/plan`, `/goal` 등이, 앱에는 `/perm`, `/style`, `/tag`, `/archive`, `/retry`, `/edit`, `/trace`, `/model`이 생겼습니다. IDE에서는 명령이 글로 AI에게 가지 않고 실제로 실행됩니다. 모든 명령은 [슬래시 명령](commands.md)에 있습니다.
- **답변에서 모든 서식 사용** (`public/markdown.js`, `public/emoji.js`, `lib/cli-ui.js`, `lib/exporthtml.js`). 앱에 새로 추가: 각주(`[^1]`), `H~2~O`, `x^2^`, `++underlined++`, 작은 줄(`-# a side note`), 스포일러(`||hidden||`), 정의 목록, 줄임말, `:emoji:` 이름, `:::tip` 상자, 같은 답변의 제목으로 가는 링크, HTML로 쓴 색, 크기, 가운데 정렬, 표. "3~5일, 6~8일"에 더 이상 취소선이 그어지지 않습니다. 터미널은 이제 표, 상자, 할 일 목록을 그리고, 코드에 깨진 색상 코드가 나오지 않습니다. 내보낸 채팅은 앱과 똑같이 보입니다. AI는 무엇을 쓸 수 있는지 알고 있습니다.
- **파일 찾기, 더 나은 검색, 전체 도구 목록** (`lib/findfiles.js`, `lib/searchfiles.js`, `public/toollist.js`). AI는 폴더를 하나씩 나열하는 대신 `find_files`로 이름으로 파일을 찾습니다. `search_files`는 앞뒤 줄, 개수, 이름만, 대소문자 구분, 여러 줄 패턴을 지원하고 빠뜨린 것을 항상 알려 줍니다. 전에는 한 파일에서 50건이 되면 아무 말 없이 멈췄습니다. 그리고 "어떤 도구가 있어?"라고 물으면 모든 모델이 `find_tool`로 한 번에 전부 나열할 수 있습니다. 기본 도구, REA, MCP 서버, 플러그인, 확장 프로그램과 함께 연결되지 않은 것과 그 이유도 나옵니다.
- **어디서나 내 언어로** (`public/i18n.js`, `public/filename.js`, `public/chess/figures.js`, `scripts/i18n/missing.mjs`). `/cost`와 `/joke`가 앱의 언어로 답하고, `/joke`는 농담집을 사용합니다. 반쯤 영어였던 문장이 모두 번역되었고 숫자, 시간, Git 날짜, "파일 1개"가 언어를 따릅니다. 저장한 채팅이나 아티팩트는 어떤 문자든 제목이 그대로 파일 이름이 됩니다. 체스 수는 영어 글자 대신 작은 기물(♞f3)로 보이고, 복사한 기보는 글자를 유지합니다. 번역되지 않은 텍스트는 검사가 찾아냅니다.
- **명령으로 시작한 채팅에도 이름, "오프라인"은 정말일 때만** (`public/chattitle.js`, `lib/netcheck.js`). `/joke`, `/cost`, `/chess` 같은 명령으로 시작한 채팅은 모델에 묻지 않고 바로 이름을 얻습니다. "오프라인입니다"는 세 번 연속 실패해야 나타나고, 인터넷이 돌아오면 몇 초 안에 사라집니다. 체스 수에서 폰에도 기물이 보입니다(♟e4).
- **Mac과 Linux에서도 내 집처럼** (`public/keys.js`, `public/os.js`, `lib/appsunix.js`, `lib/vision/unix.js`, `lib/folderpick.js`, `lib/autostart.js`). Mac에서는 ⌘가 Windows의 Ctrl 역할을 하고, 메뉴 막대와 Mac의 창 버튼, 알림의 열기와 닫기가 있습니다. 두 시스템 모두에서 이름으로 앱 열기, 브라우저 버전의 시스템 폴더 창, JPEG와 WebP 그림, 그림 속 글자 읽기, 그리고 그 시스템의 말과 경로와 설치 명령을 쓸 수 있습니다. Linux에서는 "로그인 시 시작"이 작동합니다.
- **모델은 체스 한 수에 20초를 씁니다** (`public/chess/turn.js`). 마지막 10초는 점 옆에 보입니다. 시간이 끝나면 모델을 멈추고 수만 한 번 더 묻습니다. 8초 안에 답이 없으면 Comedy Harness의 작은 엔진이 두고, 그 수에 이유가 표시됩니다. 모델을 불러오는 시간은 세지 않습니다.
- **채팅 찾기와 정리** (`public/chatsearch.js`, `lib/trash.js`, `public/morelist.js`). 검색은 단어 순서와 상관없이 찾고, `"words together"`와 `#tag`도 쓸 수 있으며, 찾은 채팅 수를 알려 주고, 클릭하면 그 메시지로 가서 단어를 밝혀 줍니다. 태그를 클릭할 수 있습니다. 삭제한 채팅은 **최근 삭제된 항목**에서 30일 동안 기다리며 되돌릴 수 있습니다. 오래된 채팅은 월별로 나열되고, 긴 목록은 몇 개가 더 있는지 알려 주고 보여 주며, 별표는 모델을 모델 메뉴 맨 위에 두고, 내보낼 채팅을 고를 때 필터와 모두 선택과 개수가 있습니다.
- **메시지 입력란, 그림, 작은 개선** (`lib/pdfpages.js`, `lib/findfolder.js`, `public/picacts.js`, `public/notices.js`, `public/datenote.js`, `public/tonetag.js`). 폴더를 채팅에 끌어다 놓거나 붙여 넣을 수 있습니다. 빈 입력란에서 ↑를 누르면 마지막으로 보낸 내용이 돌아옵니다. 스캔한 PDF는 한 페이지씩 읽고, 그림을 볼 수 있는 모델은 처음 몇 페이지도 받습니다. 너무 긴 글은 얼마나 함께 보내는지 알려 줍니다. 그림은 복사하고 저장할 수 있고, 링크는 복사할 수 있습니다. 구석의 메시지는 마우스가 올라가 있는 동안 기다리고 닫을 수 있으며, 최근 20개는 설정에 있습니다. `/j`는 메시지 어디에 있어도 통하고, AI는 답에 필요할 수 있을 때만 오늘 날짜를 받으며, 채팅의 나이는 몇 주 다음에 개월로 이어지고, 고정한 것은 모두 같은 핀을 쓰며, 모델을 **최근 사용**에서 뺄 수 있습니다.
- **모델 메뉴**(`public/ctxtext.js`). **최근 사용**에는 고르기만 한 모델이 아니라 실제로 답한 모델이 나옵니다. 핀은 **고정됨** 그룹에만 보이며, 어떤 모델이든 마우스 오른쪽 버튼으로 클릭하면 고정됩니다. 핀과 x는 버튼 한가운데에 있고, 컨텍스트 창은 어디서나 같은 방식으로 적힙니다: 128K ctx, 1M ctx.
- **모든 시스템에서 앱 아이콘이 있는 설치 프로그램**(`scripts/installer/windows.mjs`, `lib/setup/place.js`, `lib/setup/page.js`, `scripts/installer/icns.mjs`). 릴리스의 설치 창이 비어 있었습니다. 2026-12-16부터 페이지가 파일 두 개를 더 불러오는데, 창이 그 파일을 통과시키지 않았기 때문입니다. 이제 페이지가 import하는 모든 파일을 제공합니다. Windows 설치 프로그램은 PowerShell 스크립트를 실행하던 IExpress 패키지 대신 앱 아이콘이 있는 작은 프로그램이 되었고, 앱이 직접 제자리에 들어갑니다. Mac 앱과 디스크 이미지에는 앱 아이콘이 붙고(이전에는 Electron 아이콘), Linux 압축 파일에는 두 번 클릭하는 **Comedy Harness Setup**이 있습니다. 소스에서 실행한 복사본(`git clone` 후 `node server.js` 또는 `npm run app`)은 1.0.0 대신 최신 릴리스 번호를 보여 주고, **지금 업데이트** 후에는 설치된 앱에도 새 버전이 표시됩니다.
- **계속 응답하는 설치 프로그램과 앱 사용 가이드** (`lib/setup/toolsapart.js`, `lib/setup/toolsworker.js`, `public/useguides.js`, `lib/recentmodels.js`, `scripts/release/set-version.mjs`). 설치 창이 더 이상 '응답 없음'이 되지 않습니다. 코드 도구 단계는 자체 프로세스에서 실행되고, `comedy` 명령은 창을 기다리게 하지 않고 PATH에 들어갑니다. 설치 창과 Windows의 작은 시작 창은 포인터가 있는 화면 가운데에 열립니다. REA는 설치 목록에서 빠졌습니다. 앱이 직접 설치합니다. 앱 안의 가이드가 새로워져, 그곳에서 Ollama, Obsidian, GitHub를 쓰는 방법과 해 볼 질문을 보여 줍니다. 제거 버튼은 선명한 빨간색이고, 열려 있는 Comedy Harness를 먼저 닫습니다. 최근 사용한 모델은 처음 답한 모델부터 보이고, 모든 창에서 같은 목록입니다. 모델마다 고정 버튼이 있습니다. 최근 삭제한 채팅은 사이드바 맨 위에 있습니다. 릴리스마다 `package.json`에 번호가 들어가므로, 클론에서 `npm run app`을 실행하면 그 번호가 나옵니다.
- **작업에 합류하는 메시지와 찾을 수 있는 설정**(`public/steering.js`, `lib/ghlogin.js`, `public/settingsfind.js`, `public/modelpick.js`, `public/memorylist.js`, `public/toolsview.js`, `public/schedule.js`). AI가 일하는 동안 보낸 메시지는 지금 단계가 끝난 뒤에 읽고, 새로운 것은 작업 목록에 들어갑니다. AI가 질문하는 동안 입력한 것은 그 답이 되며, 질문은 IDE에도 전달됩니다. GitHub CLI가 필요한 단계는 설치할지 묻고 코드로 로그인하며, Obsidian 없이 노트를 쓰려 하면 Mac, Linux, 터미널에서도 묻습니다. 설정에 검색창이 생겼고, 빠른 모델과 대체 모델은 목록에서 고르며, 공급자마다 따로 확인할 수 있고, 도움말 풍선과 `/help`는 내가 정한 단축키를 보여 줍니다. `/tools`는 AI가 가진 모든 도구와 일부를 쓸 수 없는 이유를 보여 줍니다. 메모리는 검색하고, 거르고, 항상 포함할 수 있습니다. 자동화는 고른 요일에 자체 모델, 생각 수준, 시간 제한으로 실행되며, 끝나면 알림이 뜹니다. 채팅에서 태그를 뺄 수 있고, 목록에서 채팅을 포크할 수 있으며, 보관함은 **최근 삭제된 항목** 위에 있고 그곳에는 **모두 복원**이 있습니다.
- **클릭이 줄어든 Git, 더 풍부한 브라우저 탭, 마우스 없이 쓰는 앱**(`public/bykeys.js`, `public/gitpane.js`, `public/branchchip.js`, `public/browserpane.js`, `lib/browserops.js`). 모두 스테이지와 모두 스테이지 해제, Ctrl+Enter 커밋, 들여다보고 적용할 수 있는 스태시, 브랜치 메뉴의 검색. 브라우저 탭에는 확대/축소, 페이지에서 찾기, PDF로 저장, 닫은 탭 되살리기가 있습니다. 플레이어에는 음소거와 속도가 있습니다. 채팅 목록, 메뉴, 팝업, 체스판, 줄 댓글을 키보드와 화면 낭독기로 쓸 수 있습니다.
- **이 PC의 모델 서버: 모든 로컬 엔진을 안정적으로 시작** (`lib/serverstart.js`, `lib/localengines.js`, `lib/routes/models.js`, `public/modelsources.js`, `public/app.js`). Strata, LM Studio, llama.cpp, vLLM 또는 어떤 사용자 지정 로컬 서버에서든 **시작**을 누르면(또는 실행할 때 자동으로 시작하면) 이제 Windows에서 숨겨진 셸을 통해 곧바로 실행됩니다(따옴표가 있는 경로, `.cmd` 심, 복합 명령, stderr 로그를 `start /b` 뒤에 버리지 않고 그대로 유지). `127.0.0.1`/`localhost` 전반에서 시작을 추적하므로 반복해서 눌러도 두 번 실행되지 않고, HTTP `503` 가중치 로딩 응답을 시작 중으로 처리하며, 곧바로 `not running (ECONNREFUSED)`를 내놓는 대신 경과 초 또는 실제 실행 오류와 함께 **시작 중…** 상태를 실시간으로 보여 주고, 서버가 준비되면 모델 선택기를 자동으로 새로 고칩니다.
- **브랜치, 타이머, 추적, 로딩 화면** (`public/react.js`, `lib/sleeper.js`, `lib/gitflow.js`, `lib/testgate.js`, `lib/undochanges.js`, `lib/startup.js`). AI는 main 대신 새 브랜치에서 작업하고, 커밋 전에 전체 테스트를 실행하며, 풀 리퀘스트를 원하는지 묻습니다. 말하면 자기 작업을 되돌리고, 무언가를 기다리는 동안에는 타이머를 맞추고 잠듭니다. 도구를 호출하지 못하는 모델을 포함해 모든 답변에 추론 추적이 있습니다. 앱은 열릴 때 로딩 화면을 보여 주고, 업데이트 후 스스로 다시 열립니다.
- **생각과 검색을 한 블록으로, 더 안정된 브라우저** (`public/thoughtline.js`, `public/leaks.js`, `public/searchengines.js`, `lib/enginestop.js`, `lib/workfolders.js`). 생각, 웹 검색, 읽은 페이지가 채팅에서 하나의 단계 목록이 되었고, 추적도 같은 모습입니다. 스크롤한 페이지의 스크린샷 위에 더 이상 빈 공간이 생기지 않으며, 브라우저 탭이 열려 있든 아니든 AI는 모든 페이지를 1280 × 820으로 봅니다. 그림을 열면 화살표(또는 ←, →)로 다음과 이전 그림으로 넘어가고, 모든 스크린샷은 `Documents\Comedy Harness\Screenshots`에 보관됩니다. 브라우저 탭은 AI 답변이 없는 DuckDuckGo로 검색합니다(**더 보기 → 검색 엔진…**에서 변경). `<web_interact_screenshot>` 같은 지어낸 태그는 답변에서 제거됩니다. Comedy Harness가 시작한 엔진(Ollama, Strata, LM Studio, 저장한 서버)은 앱을 닫은 뒤 5초 안에 멈춥니다.
- **내 언어의 숫자, 더는 잃어버리지 않는 작업** (`public/numbers.js`, `public/calclang.js`, `lib/phone.js`, `lib/artifactkit.js`). 계산기는 `1.500 + 2.000`을 사용하는 언어의 뜻대로 읽고, 두 가지로 읽힐 수 있는 숫자는 어떻게 읽었는지 알려 줍니다. 모든 모델이 계산기를 바로 쓸 수 있고 계산 때문에 웹을 검색하지 않습니다. 모든 대화 상자는 Esc로 닫히며 입력한 내용을 버리기 전에 묻습니다. 삭제한 저장된 프롬프트, 메모리, 규칙은 **되돌리기**로 되돌릴 수 있고, `/goal` 같은 명령은 파일을 첨부해도 작동합니다. 아티팩트와 메모리는 어떤 문자로도 작동하고, 자동화는 자기 폴더가 아닌 곳에서 실행되지 않으며, 페어링한 휴대폰은 읽기 쉬운 이름으로 한 번만 표시되고, 터미널은 중국어, 일본어, 한국어 글자를 가지런히 맞춥니다.
- **그러는 김에 고친 것**: `/add-dir`로 추가한 폴더가 채팅의 폴더 목록에서 가끔 빠지던 문제(`addedFolders` 도우미가 채팅 자체의 목록을 건너뛰었습니다).

<a id="new-in-this-round"></a>

## 이번 라운드의 새 기능

- **내 브라우저**(설정 → 내 브라우저…, `extension/`, `lib/userbrowser.js`, `lib/bridgehost.mjs`). Comedy Harness Bridge 확장(Chrome, Edge, Brave, Vivaldi에서 압축 해제된 확장으로 불러옵니다)을 쓰면 AI가 `user_browser` 도구로 내가 로그인해 둔 브라우저를 쓸 수 있습니다: 탭 나열, 열기, 읽기(텍스트와 번호가 붙은 요소), 클릭, 입력, 스크롤, 스크린숏, 페이지에서 JavaScript 실행. 모든 호출은 매번 나에게 묻고, Turbo에서도 그 채팅에 대해 허용하지 않으면 묻습니다. 비밀번호 필드에는 절대 입력하지 않으며, 도구 모음 버튼으로 일시 중지할 수 있습니다. **설정**은 작은 도우미(Node.js로 실행)를 쓰고 이 PC에 있는 브라우저에만 등록합니다(내 사용자의 레지스트리 키이며 관리자 권한 없음). **제거**는 모두 되돌립니다. `comedy browser setup|status|remove`.
- **쉬운 말로 쓰는 엔드투엔드 테스트**(`lib/e2e.js`, `run_e2e` 도구, `/e2e`, `comedy test`, e2e-tests 가이드). 명세는 `.comedy/tests/<name>.test.md`이며 `- open /login`, `- type "ada@example.com" into "Email"`, `- click "Sign in"`, `- see "Welcome"` 같은 단계로 이루어집니다. 임시 프로필의 헤드리스 Chrome이나 Edge에서 실행하고, 테스트마다 새 컨텍스트를 쓰며, 네트워크는 이 PC 안으로 제한됩니다(그 밖의 것은 거부되고 목록으로 나옵니다). 실패한 단계는 이유와 스크린숏을 줍니다.
- **SSH 폴더**(폴더 메뉴 → SSH 폴더…, `lib/remote.js`). 프로젝트는 다른 컴퓨터의 `user@host:/path`일 수 있습니다. 이 PC의 ssh와 내 키로 목록, 읽기, 쓰기, 편집, 검색, 명령 실행이 그곳에서 작동하며, 같은 승인 규칙을 따릅니다(Sandbox는 그곳에서 명령을 가둘 수 없으므로 거부합니다). ssh가 비밀번호, 암호 문구, 새 호스트에 대한 예를 요구하면 앱(또는 CLI. 입력이 숨겨집니다)에서 질문이 나오고, 답은 저장되지 않습니다. 터미널 창은 그 폴더에서 ssh 세션을 엽니다. `comedy run --dir ssh://user@host/path …`도 작동합니다.
- **운영 체제 샌드박스와 명령 안의 비밀 정보**: 위의 권한을 참고하세요.
- **결과물**: 차트(Chart.js), 정렬할 수 있는 표(Grid.js), 발표자 모드가 있는 슬라이드 덱, 결과물마다의 버전(‹ v2 of 3 ›), HTML 결과물용 작은 런타임(`window.comedy.store`, 내가 확인한 뒤 AI에게 묻기, AI에게 남기는 댓글), 별도 창에서의 **앱으로 열기** / **발표**, **PDF로 저장**, 답변 속 그림, 그리고 모든 답변을 Word / PDF / Markdown으로 저장하는 **다른 형식으로 저장…**.
- **터미널과 Git**: 터미널 창의 진짜 터미널(node-pty, 요청하면 설치), 명령 출력의 색상. 파일 창의 Git 상자에는 통합 및 좌우 나란히 diff, 파일별과 hunk별 스테이징, AI가 메시지를 쓰는 커밋, pull/push, GitHub 풀 리퀘스트(목록, 검사와 댓글이 있는 상세 보기, 댓글, 만들기, 체크아웃)가 있습니다.
- **데스크톱**: 트레이, 전역 단축키로 여는 빠른 입력 상자, `comedy://` 링크, 로그인 시 시작, 열기가 있는 알림, 작업 표시줄 배지, 내 피드를 통한 업데이트 확인, 별도 창의 채팅, 페이지 내 찾기(Ctrl+F), AI와 함께 쓰는 브라우저 탭의 실시간 탭(요소 선택기, 콘솔 및 네트워크 로그), 그리고 `screen_capture`(매번 묻고, 이때 Comedy Harness는 스스로 최소화됩니다).
- **스킬, 플러그인, 모드**: 허용 도구, 모델, 포크 실행, 경로 힌트, 훅, `!command` 줄이 있는 스킬(`/skill-doctor`). 폴더, zip, git, npm, 마켓플레이스에서 가져오는 플러그인(명령, 스킬, 에이전트, 훅, MCP 서버, `.mcpb` 번들, 평가). 상태 표시줄, 창, 명령, 도구 점검을 더하는 모드로, 각각 잠긴 워커에서 실행됩니다.
- **도구**: `lsp` 도구(TypeScript와 Python 언어 서버: 오류, 정의, 참조, 이름 바꾸기), 코드 모드(`run_code`와 저장된 워크플로), 있으면 ripgrep, 채팅 색인과 파일 색인, 지원 번들과 충돌 로그.

<a id="how-it-was-built"></a>

## 만들어진 과정

기능 목록은 설치된 **DeepSeek Harness 0.2.2-rc.3**과 **Ollama 앱 0.40.16**을 REA로 리버스 엔지니어링해서 파악했습니다(정적 분석만). 여기 있는 코드는 모두 직접 만든 것입니다. 어느 앱에서도 코드, 브랜드, 에셋을 가져오지 않았습니다.

`public/memory.js`의 메모리 규칙은 Google의 Gemini 에이전트가 메모리를 다루는 방식을 따릅니다. 설치된 **Antigravity** 언어 서버에서 REA로 파악했습니다(정적 문자열만). 메모리는 내가 무엇을 물었는지가 아니라 내가 누구이고 어떤 도움을 원하는지를 기록하고, 출처를 보관하며, 중복되는 대신 갱신되고, 확정된 사실이 아니라 출발점으로 다뤄집니다. 코드와 프롬프트는 Comedy Harness 자체의 것입니다.

`public/providers.js`의 제공업체 목록(제공업체 ID, 엔드포인트, 인증 방식, 모델 ID, 기능 플래그)은 DeepSeek Harness에 번들된 제공업체 카탈로그에서 REA로 파악했습니다. 그 사실만 가져왔으며, 요청, 스트리밍, 탐색 코드는 Comedy Harness 자체의 것입니다.

<a id="from-local-ai-studio"></a>

## Local AI Studio에서

create-tools-studio의 Local AI Studio 플러그인에서 가져와 Comedy Harness에 맞게 다시 쓴 것들입니다:

- **메모리**: 채팅을 넘나들며 나에 대해 기억해 두는 것입니다. 직접 추가하거나, 에이전트에게 "…를 기억해 줘"라고 하거나, 자동 메모리를 켤 수 있습니다. 메모리는 설정 내보내기에 포함됩니다. 오래 가는 것만 보관합니다: 내가 말한 나 자신에 대한 사실, 선호, 상시 규칙("항상…", "지금부터…"), 정정. 질문, 검색, 일회성 작업은 절대 저장하지 않습니다. 자동 메모리는 모델에 무언가 묻기 전에 코드에서 먼저 그런 것들을 걸러 내고, 모델이 제안한 메모리가 내가 실제로 한 말과 맞는지 확인합니다(`public/memory.js`).
  메모리 패널에는 자체 **가져오기**와 **내보내기** 버튼이 있습니다: 메모리만 담은 작은 `comedy-harness-memory-YYYY-MM-DD.json` 파일입니다. 가져오기는 병합합니다(아무것도 지우지 않고, 중복은 건너뛰고, 비밀 정보는 거부합니다). 전체 내보내기 파일이나 한 줄에 메모리 하나인 일반 텍스트 목록도 받아들입니다.
- **이전 채팅**: 이전 대화를 언급하면("지난번에 무슨 얘기 했지?", "며칠 전에 만든 스크립트") Comedy Harness가 이전 채팅을 훑어서 맞는 부분을 모델에 넘깁니다. 도구를 쓸 수 있는 모델은 `search_chats`를 직접 호출할 수도 있고, 내가 요청하면 찾은 것을 `remember`로 저장할 수 있습니다.
- **웹 검색**: 에이전트는 페이지를 가져오기 전에 웹을 검색할 수 있습니다(DuckDuckGo, 그다음 Wikipedia, 그다음 팬 위키). 결과는 내 질문과 대조해서, 단어 하나만 겹치는 것은 버립니다(개가 왜 귀여운지 물었는데 "2 Stupid Dogs"라는 만화가 나오는 일은 더 이상 없습니다). 일부 인터넷 제공업체는 DuckDuckGo의 주소를 차단 페이지로 돌립니다(그러면 브라우저는 Secure DNS를 쓰므로 DuckDuckGo가 잘 열리는데도 검색은 SSL 오류로 실패합니다). Comedy Harness는 이를 알아차리고 그 주소를 Secure DNS(DNS over HTTPS)로도 조회합니다. 모든 검색 소스가 마찬가지입니다: Wikipedia, 팬 위키, 내 키를 쓰는 Tavily와 Brave API도 그래서, API 주소가 막힌 곳에서도 키가 계속 작동합니다. 막힌 주소는 각각 기억해 두므로 이후 검색은 곧바로 Secure DNS로 갑니다. DuckDuckGo가 연속 검색이 많아 로봇 확인으로 답하면 10분간 중단되고, 그동안은 Wikipedia와 팬 위키가 답합니다. 설정에서 무료 Tavily나 Brave 키를 쓰면 이를 피할 수 있습니다.
- **사실은 추측하지 않고 찾아봅니다**: 이름이 있는 대상에 대한 사실 질문("Silksong 캐릭터 5명 알려 줘", "Undertale 누가 만들었어?")에는 어떤 모델이든 Comedy Harness가 먼저 검색하고, 가장 좋은 글에서 맞는 부분(줄거리와 등장인물, 출시 등)을 읽습니다. 답변 속 이름 목록은 찾아낸 것과 대조하며, 지어낸 이름이 있으면 답변을 한 번 다시 만들고, 그래도 확인되지 않은 것은 답변 아래에 표시합니다.
- **모든 모델이 받는 규칙**(`public/textrules.js`): 오타, 잘못된 문법, 빠진 맥락이 있어도 사용자의 의도를 읽는다. 절대 거짓말하거나 지어내지 않는다(농담과 허구는 요청했거나 뻔할 때만). 사실이 그렇다면 "모르겠습니다"라고 말한다. 물어본 것에만 답한다.
- **첨부 경고**: 고른 모델이 파일을 온전히 쓸 수 없을 때 파일 칩이 이유와 함께 빨갛게 바뀝니다: 비전이 없는 모델에 이미지, 또는 모델의 컨텍스트보다 긴 텍스트 파일.
- **글쓰기 효과**: 생각 텍스트도 답변처럼 한 글자씩 타이핑되고, 메시지에서 강조 표시한 텍스트는 그 메시지가 아직 쓰이는 동안에도 강조된 채 유지됩니다.
- **이름**: 모든 모델은 이름을 내가 쓴 방식과 출처의 표기대로 적도록 안내받으며, 나뉜 이름은 답변 뒤에 다시 붙여 줍니다(내가 Deltarune이라고 썼으면 "Delta Rune"이 "Deltarune"이 됩니다).
- **스튜디오 도구**(AI 자신의 도구: 버튼도, 사이드바 항목도 없고, 결과는 채팅에 카드로 나타납니다). 코드: `lib/studio.js`, `lib/office/`, `public/studio.js`, `public/calc.js`.
  - **주사위와 동전**(`roll_dice`, `flip_coin`): 운영 체제의 진짜 난수. `d20`, `2d6+3`, `4d6kh3`, 이점 / 불이점, `d100`.
  - **스마트 계산기**(`calculate`): 정확한 분수, 백분율, 거듭제곱, 제곱근, 팩토리얼, 단위 변환, 평균, 소수, 일차 및 이차 방정식. 메시지 속 수식은 모델이 답하기 전에 풀어 둡니다. 숫자를 사용하는 언어의 방식대로 읽고 쓰며(인도네시아어에서 `1.500 + 2.000`은 3500), 계산에 붙는 간단한 말을 10개 언어로 이해합니다(`15% dari 240`, `5 km ke mil`).
  - **색상 팔레트**(`detect_palette`): EveryInk의 "그림에서 색상 팔레트"(미디언 컷을 다듬어, 그림에 없는 섞인 색이 나오지 않게 하거나, 가장 많이 쓰인 정확한 색), 2~32가지 색과 비율, 분위기 태그가 나오며, CSS 변수, JSON, GIMP 팔레트로 복사할 수 있습니다. 코드: `lib/vision/colors.js`.
  - **이미지 속 글자**(`read_image_text`): EveryInk의 "이미지를 텍스트로" 엔진: Windows의 오프라인 텍스트 인식을 정리된 여러 사본(Standard, Pixel Font Boost, Colour-Channel Dark Mode, Scribble & Cursive, Inverted, Binarization)에 연쇄적으로 돌려 각각 점수를 매기고, 위치에 따라 줄 단위로 병합합니다. 모델이 이미지를 볼 수 없을 때나 이미지에 뭐라고 쓰여 있는지 물을 때 저절로 실행됩니다. 코드: `lib/vision/ocr.js`.
  - **내장 비전**(`look_at_image`, 숨은 플러그인): 아래를 참고하세요.
  - **색 선택기**(`pick_color`, 숨은 플러그인): 지점의 정확한 색, 글자의 색, 또는 그림의 색 역할을 압축 노이즈를 걷어 내고 알려 줍니다. 아래를 참고하세요.
  - **PowerPoint**(`create_presentation`): 레이아웃 28가지(차트, 대시보드, 표, 타임라인, 깔때기, 로드맵, SWOT, 가격표…)와 테마 14가지, 네이티브 도형으로 그리고, 발표자 노트가 있습니다.
  - **Word**(`create_document`)와 **Excel**(`create_spreadsheet`): Markdown을 스타일이 있는 `.docx`로(표지, 목차, 표, 콜아웃, 쪽 번호). 숫자 서식, 실시간 수식, 합계, 필터, 색이 있는 상태 셀이 있는 시트.
  - **바로 답하기**: 주사위, 동전, 계산, 팔레트, 만든 파일은 모델을 거치지 않고 하네스가 직접 보고하므로 즉시 나오고 잘못 전달될 수 없습니다. 빠진 것(어느 주사위인지, 첨부한 이미지가 없음, 주제가 없음)이 있으면 먼저 묻습니다.
  - **슬래시 명령**이라는 두 번째 입구: `/roll d20`, `/flip`, `/calc 15% of 240`, `/palette`, `/ocr`, `/ppt topic`, `/doc topic`, `/sheet topic`.
  - 경로를 주지 않으면 파일은 `Documents\Comedy Harness`에 저장되고 결과물 창에 나열됩니다. 로컬 모델이 도구를 호출할 필요는 없습니다. 하네스가 요청을 알아보고, 모델이 내용을 쓰게 하고, 파일을 만듭니다. "가격 슬라이드 추가해 줘" 같은 후속 요청은 파일을 다시 만듭니다.
- **확신도**: 로컬 모델의 답변에는 모델이 얼마나 확신했는지 추정치가 표시됩니다. 정확성을 보장하는 것은 아닙니다.

"다른 폴더 고르기…"는 Windows 폴더 선택기를 엽니다.

---

← [훅, 확장, 저장 공간](extend.md) · [전체 페이지](README.md)
