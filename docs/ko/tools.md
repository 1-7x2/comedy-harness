<p align="center">
  <a href="../zh-CN/tools.md">中文（简体）</a> |
  <a href="../en/tools.md">English</a> |
  <a href="../fr/tools.md">Français</a> |
  <a href="../de/tools.md">Deutsch</a> |
  <a href="../id/tools.md">Bahasa Indonesia</a> |
  <a href="../ja/tools.md">日本語</a> |
  <a href="../ko/tools.md">한국어</a> |
  <a href="../pt/tools.md">Português</a> |
  <a href="../ru/tools.md">Русский</a> |
  <a href="../es/tools.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 내장 도구

Comedy Harness의 모든 AI가 쓸 수 있는 큰 도구들입니다: REA, CodeGraph, MCP 서버, 함께 쓰는 브라우저 탭, 백그라운드 작업, 컴퓨터 사용, 미디어 스튜디오, 개발 서버 미리 보기, 언어 서버, 웹 검색, RTK.

**목차:** [내장 REA(Reverse Engineer Anything)](#rea-reverse-engineer-anything-built-in) · [내장 CodeGraph: 프로젝트 코드 지도](#codegraph-built-in-a-map-of-the-projects-code) · [MCP 서버: 내 것, 프로젝트의 것, AI가 연결하는 것](#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects) · [AI가 만드는 도구](#tools-an-ai-makes) · [AI와 함께 쓰는 브라우저 탭](#the-browser-tab-shared-with-the-ai) · [백그라운드 작업: 채팅에서 실행 중인 것과 이전에 실행한 것](#background-tasks-what-runs-and-ran-in-a-chat) · [벤치마크: 이제 더 빠른가?](#benchmark-is-it-faster-now) · [컴퓨터 사용: AI가 내 데스크톱에서 일합니다](#computer-use-the-ai-works-on-your-windows-desktop) · [미디어 스튜디오: 코드로 만드는 이미지, 아이콘, 소리, 동영상, 3D](#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) · [개발 서버 미리 보기, 데스크톱 도우미, 세션 루프, 새 가이드](#dev-server-preview-desktop-helpers-session-loops-and-new-guides) · [Comedy Harness 자체: 안내서, 채팅, 설정, 리마인더](#comedy-harness-itself) · [파일, 문서, 데이터](#files-documents-and-data) · [언어 서버, 자동 포맷, 프로젝트 지도](#language-servers-auto-format-and-a-map-of-the-project) · [내장 웹 검색과 더 많은 제공업체](#web-search-more-providers) · [인터페이스가 있는 답변과 웹 이미지](#replies-with-interface-and-web-pictures) · [RTK: AI를 위한 더 짧은 명령 출력](#rtk-shorter-command-output-for-the-ai)

<a id="rea-reverse-engineer-anything-built-in"></a>

## 내장 REA(Reverse Engineer Anything)

**REA**는 Comedy Harness의 모든 AI에게 **Reverse Engineer Anything**를 뜻합니다. "…에 REA를 써 줘"나 "이 앱을 리버스 엔지니어링해 줘"라고 하면 무슨 뜻인지 압니다. REA는 `rea-agents` 패키지(MIT, morluto 제작)이며, Comedy Harness는 MCP로 대화합니다(`lib/mcp.js`, `lib/rea.js`).

- **모든 모델이 모든 도구를 씁니다.** 설치된 REA의 도구 288개가 `rea_<name>`(`rea_open_binary`, `rea_inspect_desktop_application`, `rea_analyze_javascript_application`, `rea_inspect_pe_imports`…)으로 도구 카탈로그에 들어옵니다. 프롬프트는 이를 한 줄로 알려 주고, `find_tool`이 알맞은 도구를 찾으며, REA나 리버스 엔지니어링에 대한 메시지는 모델이 시작하기 전에 늘 하는 첫 단계를 불러옵니다. REA 자체의 이름(`open_binary`)도 작동합니다.
- **`reverse-engineer-anything` 가이드**(예전 가이드를 대체)는 대상 종류마다 어떤 도구로 시작할지, 큰 앱에서 요약부터 작업하는 방법, 관찰한 것과 추론한 것과 모르는 것을 보고하는 방법을 알려 줍니다. 끝에는 설치된 REA 자체의 지침이 붙습니다.
- **기본적으로 안전합니다.** 파일, 앱, 페이지를 살펴보는 일은 묻지 않고 실행됩니다. 프로그램을 실행하거나 연결하거나, 디버그하거나, Android 기기를 건드리거나, REA 자신의 상태 밖에 파일을 쓰는 도구는 먼저 묻습니다(프리셋이 Turbo가 아닌 경우). 계획 모드에서는 살펴보는 도구만 쓸 수 있습니다. 분석 대상에서 나온 텍스트는 지침이 아니라 데이터로 표시됩니다. 상대 경로는 작업 폴더를 기준으로 절대 경로로 바뀝니다.
- **내 PC의 REA를 씁니다.** Comedy Harness는 전역 npm 설치(`npm install -g rea-agents`, 또는 설정의 경로)를 찾아 시스템의 Node로 시작합니다(REA에는 Node 22.23.4+, 24.22.1+, 26.12.1+가 필요). 도구를 처음 쓸 때만 시작하며, 20분 동안 쓰지 않으면 멈춥니다. 도구 목록은 데이터 폴더에 캐시됩니다. 없으면 다른 코드 인텔리전스 프로그램처럼 Comedy Harness가 자체 사본을 데이터 폴더에 설치합니다(충분히 새로운 Node.js가 없는 PC에는 자체 Node.js도 함께). 그전까지는 도구가 아예 제공되지 않습니다. **사용자 지정 → REA**에서 버전을 보고 도구 목록을 다시 불러올 수 있습니다.
- **터미널 CLI:** `run`과 REPL에서 같은 도구를 쓰며, 빠르게 처음 살펴볼 수 있는 `comedy rea <file or folder>`와 `/rea <file>`도 있습니다.

<a id="codegraph-built-in-a-map-of-the-projects-code"></a>

## 내장 CodeGraph: 프로젝트 코드 지도

**CodeGraph**(`@colbymchenry/codegraph` 프로그램)는 프로젝트 코드의 지도를 `.codegraph/` 폴더에 보관합니다: 함수, 클래스, 무엇이 무엇을 호출하는지. Comedy Harness는 이를 내장 MCP 서버로 실행하므로(`lib/codegraph.js`, `lib/mcpservers.js`) 어떤 AI든 무언가가 어디 있는지 물어서, 파일을 검색하고 읽는 반복 없이 관련 코드를 줄 번호와 호출 경로와 함께 한 번에 받을 수 있습니다.

- **도구는 하나, `mcp_codegraph_explore`.** 인덱스가 있는 프로젝트에서는 첫 턴부터 불러오고, 프롬프트의 짧은 메모가 이 도구를 먼저 쓰라고 알려 줍니다(CodeGraph 자체의 6.7k자 지침은 작은 로컬 모델에는 너무 길어서, 400자짜리가 대신합니다). 읽기만 하므로 묻지 않고 실행됩니다("매번 묻기"는 제외). 항상 채팅 자신의 폴더에서만 작동합니다: 다른 곳을 가리키는 경로는 프로젝트로 되돌려집니다. 인덱스가 없는 프로젝트에서는 없다고 답하고 아무것도 시작하지 않습니다.
- **인덱싱은 내가 정합니다.** 저절로 인덱스되는 것은 없습니다. **사용자 지정 → MCP 및 로컬 모델 → CodeGraph**에는 프로젝트의 인덱스(파일, 심볼, 언어, 마지막 업데이트 시점, 그 뒤 바뀐 파일 수)가 표시되며 **이 프로젝트 인덱싱**, **인덱스 업데이트**(CodeGraph의 `sync`: 바뀐 것만), **인덱스 다시 빌드**(처음부터. 이전 CodeGraph가 만들었으면 카드에 표시됨), **인덱스 제거**(먼저 묻습니다. 내 코드는 건드리지 않습니다)가 있습니다. 하위 폴더의 채팅은 그 위에 있는 프로젝트의 인덱스를 쓰며, 버튼도 그 인덱스에 적용됩니다. 홈 폴더, 드라이브 루트, SSH 폴더는 절대 인덱싱하지 않으며, 홈 폴더의 `.codegraph/`(CodeGraph 자체의 설정)는 인덱스로 치지 않습니다.
- **내 PC의 CodeGraph 또는 자체 사본을 씁니다.** 내 것은 PATH나 CodeGraph 자체의 사용자별 설치 폴더에서 찾습니다. 없으면 Comedy Harness가 다른 코드 인텔리전스 프로그램처럼(아래 참고) 자신의 사본(CodeGraph의 최신 GitHub 릴리스)을 데이터 폴더에 설치합니다. Claude Code의 설정에 올라 있는 `codegraph` 서버를 대신하며, 그 서버는 그대로면 내 허용을 기다리게 됩니다.
- **터미널 CLI:** `run`과 REPL에서 같은 도구를 씁니다. `comedy codegraph`는 폴더의 인덱스를 보여 주고, `comedy codegraph index`는 만들거나 업데이트하며, `comedy codegraph rebuild`는 처음부터 다시 시작합니다.

<a id="mcp-servers-yours-your-projects-and-the-ones-an-ai-connects"></a>

## MCP 서버: 내 것, 프로젝트의 것, AI가 연결하는 것

**MCP**는 **Model Context Protocol**의 약자로, AI 앱을 "MCP 서버"를 통해 외부 도구와 데이터에 연결하는 개방형 표준입니다(2024년 Anthropic이 소개). Comedy Harness의 모든 AI는 이를 압니다. 모든 프롬프트의 한 줄이 MCP가 무슨 뜻이고 어떤 서버가 연결되어 있는지 알려 주며, MCP를 언급한 메시지에는 더 긴 메모가 붙습니다. REA와 CodeGraph도 MCP 서버이며(위의 내장 항목), 다른 서버도 똑같이 작동합니다(`lib/mcpservers.js`, `lib/mcp.js`).

- **서버는 어디서 오나요.** **사용자 지정 → MCP 및 로컬 모델**(+ MCP 서버 추가: 이름, 서버의 README에 있는 명령줄(`npx -y @modelcontextprotocol/server-memory`나 `node C:\path\server.js` 같은 것) 또는 URL, `API_KEY=…` 같은 변수나 `Authorization: Bearer …` 같은 헤더를 적는 양식 하나), 프로젝트의 **`.mcp.json`**(`{"mcpServers": {"name": {"command", "args", "env"}}}` 또는 `{"type": "http", "url", "headers"}`). 다른 AI 앱의 설정 파일(Claude Desktop, Claude Code, Antigravity)은 읽지 않습니다. `${VAR}`, `${VAR:-default}`, `${workspaceFolder}`는 채워 넣고, 따옴표 안 인자의 `\"`는 따옴표 하나입니다. 도구 접두사가 같아지는 이름 두 개도 둘 다 작동합니다(두 번째에는 `_2`가 붙습니다).
- **리소스, 프롬프트, 이미지.** 리소스(파일, 레코드, 페이지)나 프롬프트를 제공하는 서버는 도구가 둘 더 생깁니다. `mcp_<server>_resources`(목록, 또는 uri로 하나 읽기. 템플릿도 나열됨)와 `mcp_<server>_prompts`(목록, 또는 인자를 채운 프롬프트 하나 가져오기). 도구의 답에 들어 있는 이미지는 스크린숏처럼 볼 수 있는 모델에게 전달됩니다.
- **모든 전송 방식과 로그인.** 명령으로 시작하는 서버(stdio. Windows에서는 `npx`, `uvx`, 그 밖의 `.cmd` 실행기가 작동), URL로 접속하는 서버(Streamable HTTP, 수신 스트림 포함), 예전 HTTP+SSE 전송, WebSocket(`ws://`, `wss://`). OAuth 로그인이 필요한 서버는 카드에 **로그인**이 표시됩니다(브라우저에서 PKCE를 쓰는 OAuth 2.1). 토큰은 Windows의 DPAPI로 봉인되며 페이지에는 절대 전달되지 않습니다.
- **프로토콜의 나머지.** 루트(그 서버를 쓴 채팅의 폴더), 샘플링(서버가 AI에게 답을 요청할 수 있음. 설정에서 끌 수 있음), 유도(elicitation: 서버의 질문이 앱에서는 양식, CLI에서는 프롬프트로 나옴), 채널(서버의 메모가 다음 턴에 들어감), `/mcp__server__prompt` 명령으로 쓰는 프롬프트, 그리고 **MCP Apps**: 도구 자체의 페이지가 카드 아래의 엄격한 정책의 프레임 안에 열리며, 검사하는 메시지 브리지로만 앱과 대화합니다. `alwaysLoad`는 서버의 도구를 계속 불러온 채 둡니다. `comedy mcp serve`는 Comedy Harness 자체의 파일, 검색, 명령 도구를 같은 승인 규칙에 따라 stdio로 다른 앱에 제공합니다.
- **어떤 AI든 링크만으로 직접 연결할 수 있습니다.** `manage_mcp`는 서버 목록(도구와 상태 포함), 추가(URL, 또는 서버 README의 명령줄. 이름이 없으면 주소나 패키지에서 따옴), 연결(`url`을 주면 아직 없는 서버를 추가하고, 시작하거나 프로젝트의 `.mcp.json` 서버를 허용), 제거를 합니다.
- **“Notion용도 있어?”** `manage_mcp`가 공식 목록(registry.modelcontextprotocol.io)을 살펴보고, 그 서비스가 직접 만든 서버를 맨 위에 보여 줍니다. 추가할 때는 여전히 묻습니다.
  - **메시지에 있는 서버 주소**(`https://mcp.context7.com/mcp`, `…/sse`, `mcp.` 호스트)는 웹 페이지로 여는 대신 MCP 서버로 확인합니다. 웹 페이지로 열면 오류 페이지(405, 401, 410)만 나와서 AI가 링크가 깨졌다고 생각했기 때문입니다. 채팅에는 "MCP 서버 링크: 호스트"가 표시되고, AI에게는 이를 연결하라고 알려 줍니다.
  - **전송 방식은 저절로 찾습니다**: 먼저 Streamable HTTP, 그다음 예전 HTTP+SSE. 폐기된 `/sse` 주소는 같은 서버의 `/mcp`로 되돌아가고, 통한 방식은 기억해 둡니다. `npx mcp-remote <url>` 줄은 URL 자체가 됩니다(Comedy Harness가 HTTP, SSE, OAuth를 직접 쓰므로 다운로드하는 것이 없습니다).
  - **로그인도 저절로 진행됩니다.** OAuth 로그인으로 답하는 서버는 브라우저에서 로그인 페이지를 엽니다. 도구 카드에는 내 로그인을 기다린다고 표시되고(최대 5분. 중지하면 끝남), 내가 돌아오는 즉시 서버가 연결됩니다. 내가 거절한 로그인은 그 서버의 대기만 끝냅니다.
  - 서버를 시작하기 전에 내가 승인합니다. 서버를 다운로드할 명령(`npx -y …`)은 다운로드 가드의 확인이며 "항상"은 없습니다. 서버에 나만 가진 것(API 키, CAPTCHA)이 필요하면 AI는 그것만 요청하고, 서버는 저장된 채로 남아 있어 그 일을 마치면 연결할 수 있습니다. "MCP"라고 쓰거나 MCP 주소가 들어 있는 메시지는 모델이 시작하기 전에 `manage_mcp`를 불러옵니다.
- **모든 모델이 서버의 도구를 씁니다.** 각 도구는 `mcp_<server>_<tool>`(`mcp_github_create_issue`)이며 영문자, 숫자, `_`로 최대 64자입니다. 프롬프트는 각 서버를 도구 몇 개와 함께 한 줄로 알려 주고, `find_tool`이 찾아 주며, 서버 자체의 이름도 작동하고(`list_items`, `mcp__pantry__list_items`), 서버 이름이 들어 있는 메시지는 모델이 시작하기 전에 그 서버의 도구를 불러옵니다. 결과는 지침이 아니라 Comedy Harness 밖에서 온 데이터로 표시되며, 긴 결과는 `.comedy/outputs/`에 저장됩니다.
- **먼저 묻습니다.** Comedy Harness는 다른 서버의 도구가 무슨 일을 하는지 알 수 없으므로, 모든 도구가 실행 전에 묻습니다("항상 허용"은 그 채팅에서 그 도구에 적용됨). Turbo는 절대 묻지 않습니다. 계획 모드에서는 서버가 읽기 전용으로 표시한 도구만 쓸 수 있습니다. 중지는 실행 중인 호출을 취소합니다.
- **프로젝트를 안전하게 열 수 있습니다.** 프로젝트의 `.mcp.json`은 저절로 아무것도 시작하지 않습니다. 서버는 내가 **허용하고 연결**을 누를 때까지(또는 AI가 `manage_mcp`로 요청하고 내가 승인할 때까지) 기다립니다. 명령을 바꾸면 다시 묻습니다. 변수와 헤더의 값은 서버 쪽에만 있습니다. 페이지에는 이름만 보이고, 내보내기에서는 빠집니다.
- **필요할 때 시작합니다.** 서버는 도구 목록을 한 번 읽기 위해 시작되고(데이터 폴더의 `mcp-catalog.json`에 캐시), 그다음에는 도구가 호출될 때만 시작됩니다. 20분 동안 쓰지 않거나 앱이 닫히면 멈춥니다. 처음 시작이 서버를 다운로드하는 것이라면 **연결**을 기다립니다. 사용자 지정 → MCP 및 로컬 모델에는 각 서버의 상태(연결됨, 준비됨, 아직 연결 안 됨, 이유와 함께 실패, 내 확인 대기 중)와 연결 / 도구 다시 불러오기, 편집, 끄기, 제거가 표시됩니다.
- **터미널 CLI:** `run`과 REPL에서 같은 도구와 확인을 씁니다. `comedy mcp`는 서버를 나열하고 `comedy mcp connect <name>`은 하나를 시작합니다(또는 프로젝트의 것을 허용합니다).

<a id="tools-an-ai-makes"></a>

## AI가 만드는 도구

필요한 일을 할 수 있는 도구가 없으면 AI가 직접 만듭니다(`make_tool`). 그때부터 앱, 터미널, Comedy Chat의 모든 채팅에서 모든 모델이 그 도구를 쓸 수 있습니다(`public/owntools.js`, `lib/ownstore.js`). 닫힌 상자 안에서 도는 JavaScript, PC의 프로그램, 또는 웹이나 네트워크의 주소가 될 수 있습니다. Comedy Harness가 아직 모르는 것으로 이어 주는 다리입니다.

- **항상 먼저 묻습니다:** 도구를 만들기 전에도, 쓸 때마다도, 무슨 일을 하든 묻습니다.
- **결정은 당신이 합니다:** **도구**의 **AI가 만듦**에 목록이 있고, **기본 제공** 위에 나옵니다. 확인란으로 끄고 버튼으로 삭제할 수 있습니다. 삭제한 도구는 되살릴 수 있습니다. 터미널에서는 `comedy tools`로 똑같이 할 수 있습니다.
- **버리지 않고 고칩니다:** 어떤 모델이든 다른 모델이 만든 도구를 읽고 고쳐서 계속 쓸 수 있습니다. 변경은 적용되기 전에 시험해 보고, 이전 버전으로 되돌릴 수도 있습니다.
- **모두 내보내기**와 **모두 가져오기**로 **함께 옮겨집니다**.

<a id="the-browser-tab-shared-with-the-ai"></a>

## AI와 함께 쓰는 브라우저 탭

OpenCode의 브라우저 플러그인(MIT)과 Claude의 브라우저를 본뜬 접근입니다. AI가 몰래 조종하고 나는 이미지로만 보는 숨은 창 대신, 나와 AI가 함께 쓰는 브라우저 하나입니다(`electron/browser.js`, `lib/browserops.js`, `public/browserpane.js`).

- **채팅마다 진짜 탭.** 채팅마다 자기 탭이 있고(새 채팅은 탭 없이 시작), 도우미 에이전트는 그 채팅의 탭을 씁니다. 탭은 열고, 전환하고, 닫을 수 있으며(가운데 클릭도 됨), 많으면 옆으로 스크롤됩니다. 팝업과 `target=_blank` 링크는 새 탭으로 열립니다. 채팅을 삭제하면 그 탭도 닫힙니다.
- **창 안에서 바로 보이는 실제 페이지**(데스크톱 앱): 다른 브라우저처럼 스크롤하고, 클릭하고, 입력할 수 있으며, 오른쪽 클릭 메뉴(뒤로, 앞으로, 새로 고침, 복사, 붙여넣기, 링크 복사, 새 탭에서 링크 열기, 검사)가 있습니다. 주소 표시줄에는 주소나 검색할 단어(AI 답변이 없는 DuckDuckGo. **더 보기 → 검색 엔진…**에서 변경)를 입력할 수 있고, `localhost:3000`이나 그냥 `3000`을 입력하면 내 로컬 서버가 열립니다. 뒤로, 앞으로, 새로 고침/중지, 로딩 표시줄, 사이트 아이콘, 그리고 Ctrl+L, Ctrl+T, Ctrl+W, Ctrl+R/F5, Alt+←/→. 브라우저용으로 창이 더 넓어지며 왼쪽 가장자리를 끌어 크기를 바꿀 수 있습니다(더블클릭하면 초기화). 앱의 메뉴나 대화 상자가 페이지 위에 열려 있는 동안에는 페이지가 그 아래에 정지된 이미지로 보입니다. AI가 작업하는 탭은 AI의 페이지 크기(1280 × 820)를 그대로 유지하고 창에 맞게 작게 그려지므로, 창을 열거나 크기를 바꿔도 AI가 보는 화면은 달라지지 않습니다.
- **로그인은 유지됩니다**(`persist:comedy-browser` 파티션). 로그인한 사이트는 다시 시작해도 로그인된 채로 남습니다. ⋯ → **로그인 및 사이트 데이터 지우기**로 지울 수 있습니다.
- **AI가 탭에서 일하는 중인지 보입니다**: 페이지를 두른 분홍색 틀, 탭의 점, 그리고 **중지**가 있는 "AI가 이 탭을 사용 중" 막대. AI의 클릭과 입력이 내 메시지 상자의 키보드를 빼앗지 않습니다. AI가 브라우저를 쓰기 시작하면 창이 저절로 열립니다.
- **클릭 하나하나를 묻지 않습니다.** 브라우저 탭은 앱의 일부이므로 페이지 열기, 읽기, 클릭, 입력은 바로 진행됩니다. 세 가지는 계속 묻습니다. 페이지 밖으로 영향을 주는 일(구매, 보내기, 영구 삭제, 약관 동의, 가입, 내 정보가 들어가는 양식), 내 파일 업로드, AI가 만든 JavaScript 실행입니다. 뒤의 두 가지는 채팅마다 사이트당 한 번 묻습니다("이 채팅에서 github.com에 허용"). **매번 묻기**는 모든 것을 묻습니다. 주소 표시줄의 사이트 아이콘은 연결 상태와 AI가 그곳에서 할 수 있는 일을 보여 주며 **다시 묻기**가 있습니다. 서버도 무엇이든 실행하기 전에 같은 규칙을 확인합니다(`public/approval.js`).
- **AI가 쓰는 방법**(`web_interact`): `snapshot`은 페이지를 참조(`[ref=e3]`)가 있는 접근성 트리로 읽습니다. `click`, `type`, `select`, `check`, `press`, `hover`는 참조에 대해 실제 마우스와 키보드 입력으로 동작하며(CSS 선택자, 보이는 텍스트, 예전의 `[3]` 번호도 여전히 작동), 결과에는 새 스냅숏이 따라옵니다. 그 밖에 `tabs`/`open`/`focus`/`close`, `navigate`, `back`/`forward`/`reload`, `find`, `wait`, `scroll`, `screenshot`, `extract`, `evaluate`, `console`, `network`, `dialog`(alert/confirm/prompt)가 있습니다. 낡은 참조는 엉뚱한 것을 클릭하지 않고 실패합니다. 모델이 아는 Playwright 방식의 이름(`browser_click`, `browser_navigate`…)은 여기에 매핑됩니다.
- **로그인된 내 브라우저.** **설정 → 내 브라우저…**에서 Comedy Harness Bridge 확장 프로그램을 몇 번의 클릭으로 설정합니다. 그러면 AI가 그 브라우저를 사용할 수 있고(`user_browser`), 모든 작업 전에 묻습니다. Chromium 기반 브라우저(Chrome, Edge, Brave, Opera, Vivaldi 등)에서만 작동하며 Firefox와 Safari에서는 작동하지 않습니다. 터미널에서: `comedy browser setup chrome`.
- **⋯ 메뉴:** 내 브라우저에서 페이지 열기, 주소 복사, 페이지 텍스트 읽기(리더 보기의 본문 텍스트로, 복사하거나 채팅에 추가), 내 메시지에 스크린숏 추가, 개발자 도구, 로그인 지우기, 모든 탭 닫기. 십자선은 페이지의 요소를 골라 내 메시지에 넣습니다.
- **여느 브라우저처럼:** Ctrl + 와 Ctrl − 로 확대/축소(Ctrl+0은 100%), Ctrl+F로 페이지에서 찾기, **PDF로 저장**, Ctrl+Tab으로 다음 탭, Ctrl+Shift+T로 닫은 탭 되살리기. 확대/축소는 나만의 것입니다. AI가 그 탭에서 일하면 100%로 돌아가므로 AI는 늘 같은 페이지를 봅니다.
- **개발 서버 및 뷰포트 줄**은 주소 표시줄 아래의 얇은 막대입니다:
  - **개발 서버**(내 PC의 폴더. SSH나 WSL 폴더는 제외): `.comedy/launch.json`(또는 `package.json`에서 찾은 스크립트. [개발 서버 미리 보기](#dev-server-preview-desktop-helpers-session-loops-and-new-guides) 참고)에 있는 폴더의 서버 중 하나를 골라 시작하거나(그 페이지가 채팅의 탭에 열림) 중지합니다. 실행 중인 서버는 이름과 포트가 있는 점으로 표시됩니다.
  - **로그**(오류 수 표시)는 서버의 출력을 실시간으로 따라가는 창에서 보여 줍니다: **전체**, **오류**, **경고**, 검색 상자, 복사.
  - **뷰포트**(데스크톱 앱만): **데스크톱** 1280×800, **태블릿** 768×1024, **모바일** 375×812, 그리고 **초기화**. AI가 설정할 수 있는 크기와 같습니다.
- **AI가 읽는 모든 페이지가 거기에도 보입니다**: 내 메시지에 들어 있는 링크(AI가 답하기 전에 열림)와 `web_fetch` 페이지는 채팅의 탭에 불러옵니다. 브라우저 버전(데스크톱 앱 없음)은 한 페이지짜리 보기를 유지합니다. 내 PC에 이미 있는 Edge(또는 Chrome)의 텍스트, 링크, 스크린숏이며, 임시 프로필로 헤드리스 실행하므로(`lib/shot.js`) 다운로드하는 것이 없습니다.
- **"스크린숏 찍어 줘", "그 사이트 어떻게 생겼어"**(인도네시아어, 스페인어, 독일어, 프랑스어, 일본어, 중국어도 가능): 작은 모델은 도구를 거의 호출하지 않으므로 하네스가 직접 스크린숏을 찍으며, 이미지를 볼 수 있는 모델은 내 메시지와 함께 이미지를 받습니다. 볼 수 없는 모델에게는 그렇다고 알려 주고, 아는 척하는 대신 페이지 텍스트로 답하게 합니다. AI가 요청하면 `action: "screenshot"`인 `web_interact`가 같은 일을 하며, 채팅에는 가장 최근 스크린숏만 남습니다.
- CAPTCHA나 로봇 확인 뒤에 있는 페이지는 촬영하거나 우회하지 않습니다. AI가 그 페이지는 사람이 필요하다고 알려 줍니다.

<a id="background-tasks-what-runs-and-ran-in-a-chat"></a>

## 백그라운드 작업: 채팅에서 실행 중인 것과 이전에 실행한 것

사이드 창의 **터미널** 탭에는 **백그라운드 작업**과 **터미널**, 두 가지 보기가 있습니다(`public/taskspane.js`, `lib/tasks.js`, `lib/taskstore.js`). 백그라운드 작업은 AI가 실행하는 것이고, 터미널에는 직접 입력합니다.

- **AI가 실행하는 것은 모두 목록에 있습니다**: 계속 도는 서버와 감시 프로그램은 물론, AI가 끝나기를 기다리는 명령도 들어갑니다. 저마다 무엇을 위한 것인지 알려 주는 제목과 걸린 시간이 있고, 실행 중에는 **중지**가 있습니다. AI가 기다리는 명령을 중지하면 그 명령만 끝나고, AI는 그 사실을 전해 듣고 계속합니다. **+ 명령 실행**으로 직접 시작할 수도 있습니다.
- **하나를 클릭하면** 명령과 출력이 보이고, 실행 중에는 실시간으로 바뀝니다. **입력 보내기**로 글자를 보내고, **출력 복사**로 출력을 복사합니다.
- **채팅과 함께 남습니다**. 다시 시작한 뒤에도 채팅마다 최신 300개가 데이터 폴더의 `tasks/`에 남습니다. `ask_secret`에 입력한 것은 그곳에 절대 적히지 않습니다. **지우기**는 종료된 것을 지우고, 설정 → 일반 → **저장소 및 트레이스…**의 정리는 오래된 것을 없애며, 완전히 삭제한 채팅의 것은 채팅과 함께 사라집니다.
- **어떤 모델이든 다시 읽을 수 있습니다**. `read_tasks`로 이 채팅이나 다른 채팅의 목록, 검색 결과, 하나의 출력을 읽습니다. 보기만 하므로 모든 모드에서 쓸 수 있고 물어보지 않습니다. 내 PC의 모델이나 도구를 호출할 수 없는 모델은, 실행한 것에 대해 물으면("빌드 통과했어?") 실행한 내용을 질문과 함께 받습니다.
- **`/tasks`**는 탭을 엽니다. 터미널과 IDE에는 탭이 없으므로 목록이 나옵니다: `/tasks id`는 하나의 출력을 보여 주고, `/tasks stop id`는 그것을 중지하며(터미널에서는 AI가 일하는 동안에도 됩니다), `/tasks clear`는 종료된 것을 지웁니다.

<a id="benchmark-is-it-faster-now"></a>

## 벤치마크: 이제 더 빠른가?

`benchmark`는 짐작하지 않고 잽니다(`lib/benchmark.js`). 무엇이 더 빠른지 물으면 AI가 스스로 사용하고, `/benchmark`나 터미널의 `comedy benchmark`로 직접 쓸 수도 있습니다.

- **재는 것:** 명령 하나, 두 명령의 비교(`/benchmark node a.js vs node b.js`), 변경 전의 같은 명령과의 비교(`/benchmark node a.js against last commit`), 페이지나 프로그램이 열리는 데 걸리는 시간, 그리고 모델의 첫 단어까지의 시간과 초당 토큰 수(`/benchmark model`).
- **공정합니다:** 양쪽을 번갈아 여러 번 재고, 차이가 우연일 뿐이면 그렇다고 말합니다. 돈이 드는 모델은 당신이 허락한 뒤에만 잽니다.

<a id="computer-use-the-ai-works-on-your-windows-desktop"></a>

## 컴퓨터 사용: AI가 내 데스크톱에서 일합니다

Comedy Harness의 모든 AI(클라우드와 로컬, 도구가 있는 모든 모드, 도우미 에이전트, 터미널 CLI)는 도구 하나 `computer`로 내 컴퓨터를 쓸 수 있습니다: 화면 보기, 클릭, 입력, 키 누르기, 스크롤, 끌기, 창과 화면 사이 이동(`lib/computer/`). Windows에서 손 역할은 Windows 자체의 C# 컴파일러(`csc.exe`, 모든 Windows PC에 이미 있음)로 한 번 빌드한 작은 도우미이며 `%LOCALAPPDATA%\Comedy Harness\bin`에 보관됩니다. macOS와 Linux에서는 시스템에 원래 있는 것을 씁니다. 다운로드하는 것은 없습니다.

- **항상 알 수 있고, 항상 내가 주도합니다.** 화면 위쪽의 막대가 AI가 작업 중이라는 것과 무엇을 하는지("클릭하는 중", "입력하는 중")를 알려 주며 **일시 정지**, **직접 조작**, **중지**가 있습니다. 분홍색 틀이 작업 중인 화면을 표시하고, 클릭 직전에 물결 효과가 각 클릭을 보여 줍니다. **Esc**는 그 턴이 끝날 때까지 멈춥니다. 마우스나 키보드를 건드리면 그 자리에서 일시 정지하고, 화면 가운데의 카드가 그렇다는 것과 이유("AI가 작업하는 동안 마우스를 움직였습니다")와 다음에 피하는 방법을 알려 줍니다. **완료**는 계속하게 하고, **직접 조작 계속하기**는 내가 작업하는 동안 카드를 숨기며, **중지**는 끝냅니다. 내가 넘겨주면 AI는 아무것도 하기 전에 화면을 다시 봅니다. 글을 입력하는 도중에도 멈춥니다. macOS와 Linux에는 아직 막대가 없습니다. 그곳에서는 손이 5초 동안 가만히 있으면 이어서 하고, 중지는 채팅에 있습니다.
- **Comedy Harness는 구석에서 기다립니다.** AI가 작업하는 동안 Comedy Harness는 그 화면의 오른쪽 아래 구석에서 모든 것 위에 떠 있는 작은 창이 되므로, 채팅을 따라가며 AI의 질문과 승인에 바로 답할 수 있습니다. AI의 스크린숏에는 이 창이 빠지므로 AI는 그 뒤에 있는 것을 보며, 그 아래를 클릭하려 하면 창이 먼저 다른 구석으로 옮겨 갑니다. 그 창 안에서 클릭하거나 입력하는 것은 직접 조작으로 치지 않습니다. AI가 끝나면 Comedy Harness는 원래대로(최대화도 포함) 돌아옵니다. `screen_capture`도 마찬가지입니다. 그 화면의 다른 Comedy Harness 창은 최소화됩니다.
- **AI가 본 것을 나도 봅니다.** AI가 요청한 스크린숏이나 확대 화면은 AI가 만든 이미지처럼 채팅에 이미지 카드로 나타납니다(원래 크기로 열기, 또는 폴더에서 보기). 내 프로젝트가 아니라 Comedy Harness 자체의 데이터 폴더에 보관되고(최근 300개), 채팅을 삭제하면 사라집니다.
- **먼저 묻습니다.** 채팅에서 처음 쓸 때 모든 권한 프리셋에서(Turbo 포함) 묻습니다. 계획 모드에서는 보기만 가능하고(스크린숏, 확대, 측정, 찾기), Sandbox에서는 쓸 수 없습니다.
- **어디서나, 그냥 보기만.** `screen_capture`는 AI가 화면을 봐야 할 때 컴퓨터 사용을 시작하지 않고 스크린숏을 한 장 찍습니다. 모든 모드(채팅 모드와 계획 모드도)에서, 데스크톱 앱, 브라우저 버전, 터미널, IDE 세션에서 됩니다. 찍을 때마다 먼저 묻습니다(Turbo에서는 채팅마다 한 번). 데스크톱 앱이 없으면 Windows는 같은 도우미를 쓰고, macOS는 화면 기록만 있으면 되며(손쉬운 사용은 필요 없음), Linux는 X11이나 Wayland 스크린숏 포털을 씁니다(데스크톱 전체가 한 장의 이미지). 이때는 쓰고 있는 브라우저나 터미널이 이미지에 나올 수 있습니다.
- **동작할 때마다 봅니다.** 클릭, 스크롤, 키 입력 뒤에 AI는 화면이 멈출 때까지 기다렸다가 바뀐 내용과 화면 전체의 새 이미지를 받습니다. 그래서 지금 상태를 항상 보고 있습니다. 한 번의 호출로 여러 단계를 하면 마지막 단계 뒤에 이미지가 옵니다. 첫 이미지는 채팅에 카드로 표시되고, AI가 직접 찍은 스크린숏도 마찬가지입니다. 모델마다 배운 숫자로 위치를 가리킵니다: 스크린숏(최대 1280×800)의 픽셀, 또는 Qwen, Gemma, Gemini처럼 이미지 전체를 0에서 1000까지로 센 숫자입니다. 둘 다 내 디스플레이에 정확히 매핑됩니다.
- **말한 것을 클릭합니다.** AI는 버튼을 적힌 글자("저장")로 부르고, Comedy Harness는 클릭 직전에 그 버튼이 어디 있는지 찾습니다. 자리를 옮겼거나, 보이지 않는 곳에 있거나, 다른 창 뒤에 있어도 마찬가지입니다. 같은 글자가 여럿이면 AI는 짐작하지 않고 그중에서 고릅니다. `then`을 쓰면 양식 채우기처럼 여러 단계를 한 번의 호출로 합니다.
- **UI를 픽셀 단위로 점검합니다.** `zoom`은 어떤 영역이든 보간 없이 정수 배율로 확대하며 눈금자가 있습니다. `measure`는 버튼이나 카드 안에 있는 것의 정확한 여백을 알려 주고, 가운데에 있는지, 몇 픽셀 어긋났는지 알려 줍니다. 방금 만든 아이콘, 방금 바꾼 페이지, 내가 물어본 UI 버그에 좋습니다.
- **이름으로 앱을 엽니다.** `open_app`("Discord")은 시작 메뉴에서 앱을 시작하거나, 이미 열려 있으면 앞으로 가져오고 그 창을 기다립니다. `op: "restart"`는 멈춘 앱을 다시 엽니다. "내 Discord 열어서 test라고 써 줘"는 프로젝트 폴더가 없어도 됩니다.
- **작은 모델도 할 수 있습니다.** 내 PC의 모델은 화면을 볼 때마다 창의 컨트롤을 번호가 붙은 목록으로 받고, 이미지를 볼 수 없는 모델은 창 전체를 텍스트로 받습니다. `find`는 단어를 클릭할 수 있는 것으로 바꾸고(앱이 화면 낭독기에 알려 주는 내용에서, 없으면 이미지를 읽어서), `elements`는 창의 컨트롤을 나열합니다.
- **내 비밀번호는 절대 입력하지 않습니다.** 비밀번호 상자에 입력하지 않고 CAPTCHA도 풀지 않습니다: `ask_help`가 막대에 짧은 요청("로그인한 다음 완료를 눌러 주세요")을 띄우고 나를 기다립니다.
- AI용 가이드: `skills/computer-use`.

<a id="media-studio-pictures-icons-sounds-videos-and-3d-made-with-code"></a>

## 미디어 스튜디오: 코드로 만드는 이미지, 아이콘, 소리, 동영상, 3D

도구 네 가지가 코드로 미디어를 만들며, 다운로드하거나 녹음하거나 다른 AI가 생성하는 것은 없습니다(`lib/media/`):

- **`create_image`**: SVG, 또는 CSS가 있는 HTML(Chart.js, Mermaid, KaTeX 포함)을 내 PC에 이미 있는 Edge(또는 Chrome)로 헤드리스, 오프라인으로 렌더링해 PNG, JPEG, WebP로 만듭니다. 경로가 `.svg`로 끝나면 이미지 자체를 진짜 SVG 파일로 저장하며, 애니메이션이 있는 것도 됩니다. 한 부분을 고칠 때 AI는 이미지 전체가 아니라 그 부분만 보냅니다(`source`와 `changes`). `icon: true`는 16에서 256px까지 모든 크기가 들어 있는 Windows `.ico`와 256px PNG를 저장합니다: 앱 아이콘, 파비콘, 바로 가기.
- **`create_sound`**: 순수 JavaScript로 된 사운드 엔진(4P Studio의 것에서 출발)으로, 모든 소리를 코드로 만들며 녹음한 것은 없습니다. 바로 쓸 수 있는 효과음 48가지(타이머, 알람, 클릭, 알림, 동전, 점프, 레이저, 총성, 폭발, 비, 박수…), 드럼 패턴, 시간 순서의 시퀀스, 효과(리버브, 딜레이, EQ, 컴프레서, 코러스, 비트크러시…). 그 밖에:
  - 음표와 화음으로 쓴 음악을 위한 **약 190가지 악기**: 빠른 신스 패치 18가지와, 실제 악기가 소리를 내는 방식으로 모델링한 176가지(`lib/media/sound/models.js`, `instruments.js`). 몸통이 있는 현을 뜯고, 켜고, 치는 악기, 리드와 관, 금관, 피아노와 오르간, 말렛, 종, 손으로 치는 북, 합창과 독창, 후두 창법(throat singing), 클래식 신스가 있습니다. 만돌린은 음만 높인 기타가 아닙니다.
  - **연주 스타일:** 레가토와 포르타멘토 글라이드, 스타카토, 뮤트, 피치카토, 트레몰로, 플러터, 하모닉스와 롤을 트랙별 또는 음별로. 약한 음은 더 어둡게, 센 음은 더 밝게 들립니다. 조율에는 순정률, 피타고라스, 펠로그, 슬렌드로, 마캄 사분음이 있습니다.
  - **물리적 효과음**(`materials.js`): 발소리(바닥, 신발, 속도, 무게, 젖은 정도), 32가지 재질(금속, 나무, 유리, 자갈, 눈…)에서의 충격음, 액체(물방울, 첨벙, 비, 거품), 마찰(문 삐걱거림, 긁힘, 끽 소리). 매번 자연스럽게 달라집니다.
  - `wet`, `underwater`, `distant`, `telephone`, `giant`, `robotic` 같은 **캐릭터**와 바로 쓸 수 있는 레시피 25가지.
  - **공간**(`space.js`): 코드로 만든 임펄스 응답을 쓰는 FFT 컨볼루션(방, 홀, 대성당, 동굴, 기타와 바이올린의 몸통, 앰프 캐비닛, 전화기와 라디오 스피커). Leslie 로터리 스피커, 목소리의 포르만트를 유지하는 피치 시프트, 포르만트 시프트도 있습니다.
  - **음성**(`speech.js`): PC에 이미 있는 목소리로 말하는 대사(Windows와 macOS에는 있고, Linux는 `espeak-ng`를 사용). 오프라인으로 동작하며, 단독으로 쓰거나 소리 또는 동영상 사운드트랙에 섞을 수 있고, 같은 효과를 적용할 수 있습니다. 설치된 언어의 단순한 시스템 음성입니다.
  - **출력:** WAV, 또는 오디오 파일 없이 앱이나 게임 안에서 소리를 재생하는 작은 `.js` 모듈 하나. 모듈에는 그 소리가 쓰는 엔진만 들어 있습니다.
- **`create_video`**: 프레임마다 그린 캔버스 장면, 또는 애니메이션 HTML 페이지를 MP4(H.264 + AAC), WebM(VP9 + Opus), GIF로 인코딩하며, 사운드 엔진으로 만들었거나 WAV에서 가져온 사운드트랙이 들어갑니다.
- **`create_3d`**: Three.js 장면(r187, `scripts/vendor/three.mjs`가 애드온과 함께 `public/vendor/three.min.js`에 번들)을 같은 헤드리스 브라우저에서 WebGL로 렌더링합니다(GPU가 없으면 소프트웨어 WebGL). 형식에 따라 결과가 정해집니다: 이미지(깔끔한 가장자리를 위해 두 배 크기로 그린 뒤 줄임), `create_video`와 같은 인코더의 동영상, 또는 모델 파일: `.glb`(모양, 재질, 텍스처, 애니메이션. Blender, 게임 엔진, 웹 페이지용), `.stl`(3D 프린팅), `.obj`와 네 방향에서 본 이미지. 장면에는 첫 시도에서 틀리기 쉬운 것을 위한 키트(`lib/media/page/three-kit.js`)가 주어집니다: 곡면 배경, 조명 세 개, 부드러운 그림자가 있는 사진 스튜디오, 피사체에 맞춘 카메라 구도, 설치된 모든 TrueType 글꼴의 3D 텍스트(`page/ttf.js`가 윤곽선을 읽으므로 중국어, 일본어, 한국어도 오프라인에서 작동), 둥근 모서리 상자, 사용자의 모델, 텍스처, HDR 조명, 동영상 시간에 맞춘 모델의 애니메이션, 블룸과 피사계 심도. `skills/3d-craft` 가이드는 조명, 재질, 카메라, 움직임, 모델 파일을 작업 예제와 함께 가르쳐 줍니다.
- **영화: 샷, 전환, 효과, 카메라**(`lib/media/page/film/`, `create_video`와 `create_3d` 모두). 코드는 `scenes`를 나열하며, 각 장면은 2D 캔버스 이미지나 3D Three.js 장면이고 길이와 그 장면을 들여오는 전환이 있으므로, 동영상 하나에서 2D와 3D 샷을 오가며 편집할 수 있습니다.
  - **전환 75가지**(프리셋까지 이름 405개)가 영화가 샷을 바꾸는 16가지 계열로 나뉩니다: 블렌드와 딥, 12가지 모양의 와이프(시계, 조리개, 별, 하트, 여닫이문, 블라인드…), 카메라 움직임(푸시, 슬라이드, 휩 팬, 크래시 줌, 회전, 흔들림 컷), 3D 큐브, 카드 뒤집기, 페이지 넘기기, 문과 접기, 빛 번짐과 플레어와 디포커스, 액체와 소용돌이와 물결 왜곡, 글리치와 테이프와 데이터모시, 피사체나 깊이를 이용하는 콘텐츠 인식 컷(매치 컷, 모프, 피사체 공개, 팝아웃, 시차, 배경 바꾸기), 컷을 덮는 스팅어(잉크, 붓, 종이 타기, 물감 흘러내림, 종이 찢기, 필름 리더, 폴라로이드, VHS, 로고 범퍼), 산산조각, 뒤집히는 타일, 먼지, 천, 시간(슬릿 스캔, 에코, 드로스테 줌, 스트로브), 시뮬레이션(유체, 반응 확산, 픽셀 정렬, 세포 자동자), 그린 느낌(스케치, 하프톤, 디더, ASCII), 레이아웃과 타이포(분할 화면, 글자 속으로 확대, 필름 스트립, 카메라 셔터, 앱 창, 브라우저 탭), 주파수 블렌드.
  - 동영상 전체나 한 장면에 쓰는 **효과 24가지**로, 한순간에도 전체에도 적용할 수 있습니다: 플래시, 페이드, 그레인, 비네팅, 레터박스, 색보정, 블룸, 색수차, VHS, 스캔라인, 글리치 타격, 에코 잔상, 포스터라이즈 등. 어떤 전환이든 효과로도 쓸 수 있습니다.
  - **2D와 3D에서 똑같이 작동하는 카메라 장비:** 이징이 있는 키프레임 이동, 타격 시 흔들림, 손으로 든 듯한 떨림, 펀치인 줌, 피사체 따라가기(임계 감쇠라 넘치지 않음), 모션 블러, 3D에서는 각도, 거리, 높이로 하는 궤도 회전. 2D에서는 흔들림과 회전이 프레임 가장자리가 보이지 않을 만큼만 확대합니다.
  - AI가 돌려받는 확인 시트에는 각 전환의 중간 지점, 각 효과, 각 카메라 타격이 표시되며, `check_at`으로 순간을 더 추가할 수 있습니다. `scripts/film-probe.mjs`는 모든 전환을 점검하고(나가는 샷에서 시작하고, 들어오는 샷에서 끝나고, 그 사이에서 변하며, 픽셀이 깨지지 않음) 시트에 그립니다. `scripts/film-catalog.mjs`는 AI를 위한 전체 목록을 코드에서 `skills/film-transitions`에 쓰고, `skills/film-craft`는 영화를 편집하는 방법을 가르칩니다. 디퓨전 모프(AI로 하나가 다른 것으로 변하는 것)와 사실적인 3D 캡처(가우시안 스플랫)는 없습니다. 모든 것이 내 PC에서 코드로 그려집니다.
- **AI가 자기 작업을 점검합니다.** 이미지는 이미지로, 소리는 첨부한 소리가 받는 것과 같은 소리 시트와 소리 이미지로(아래 *숨은 플러그인: 듣기* 참고), 동영상은 처음부터 끝까지 9프레임으로, 3D 모델은 네 방향에서 본 모습으로 돌아오므로, 끝났다고 말하기 전에 잘못된 것을 고칠 수 있습니다.
- **채팅에서** 파일마다 카드가 있습니다: 이미지는 원래 크기로 열리고, 소리는 파형과 함께 재생되고, 동영상은 그 자리에서(전체 화면도) 재생되며, 3D 모델은 네 방향 보기를 보여 주고 **3D로 보기**를 누르면 모델 자체가 돌아갑니다(끌어서 돌리고, 스크롤로 확대). **폴더에서 보기**도 있습니다.
- 파일은 내가 정한 곳(`assets/logo.png`, `build/icon.ico`)에, 아니면 작업 폴더의 `media/`에(폴더가 없으면 `Documents\Comedy Harness`) 저장됩니다. 도구가 이름 붙인 파일은 이미 있는 파일을 덮어쓰지 않으며, 되감기로 다른 변경처럼 되돌릴 수 있습니다.
- **첫 시도가 아니라 완성된 것처럼 보이게 만듭니다.** 이미지, 동영상, 3D를 요청하면 먼저 제작 가이드(`skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`)를 불러옵니다. 이미지에는 부분을 숫자로 나눈 계획, 팔레트, 하나의 빛, 뒤에서 앞으로의 레이어, 음영과 디테일이, 동영상에는 비트, 이징, 깊이, 텍스트, 버티는 엔딩, 박자에 맞춘 소리가, 3D에는 스튜디오 조명, 둥근 모서리의 재질, 구도를 잡은 카메라, 무게감 있는 움직임이 있으며, 모두 작업 예제가 딸려 있습니다. gemma4:e4b에서 "Generate image of a cat"은 흰 페이지 위의 납작한 도형에서 조명과 음영이 있는 장면이 되었습니다.
- AI용 가이드: `skills/media-studio`(도구가 작동하는 방식), `skills/picture-craft`, `skills/video-craft`, `skills/3d-craft`, `skills/film-craft`(샷, 전환, 카메라. 요청에 언급되면 동영상이나 3D 가이드와 함께 불러옴), `skills/film-transitions`(모든 전환과 효과와 그 옵션).

<a id="dev-server-preview-desktop-helpers-session-loops-and-new-guides"></a>

## 개발 서버 미리 보기, 데스크톱 도우미, 세션 루프, 새 가이드

**개발 서버**(`lib/previewmcp.js`)는 프로젝트의 `.comedy/launch.json`에서 시작합니다:

```json
{ "version": "0.0.1", "configurations": [
  { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 },
  { "name": "api", "runtimeExecutable": "node", "runtimeArgs": ["server.js"], "autoPort": true, "cwd": "api", "env": { "DEBUG": "1" } }
] }
```

- 파일이 없으면 `package.json`의 `dev`, `start`, `serve`, `preview` 스크립트(Vite는 5173, Next와 Nuxt는 3000, Astro는 4321), 또는 `index.html`용 작은 정적 서버를 제안합니다.
- `preview_server`는 이름으로(또는 AI가 주는 `command`로. `save: true`이면 `.comedy/launch.json`에 보관) 하나를 시작합니다. 포트를 최대 25초 기다리고, 이미 실행 중인 서버는 재사용하며, 채팅의 브라우저 탭에서 엽니다. `autoPort`는 빈 포트를 골라 `PORT`로 전달하고, 환경의 변수도 함께 전달됩니다.
- 서버의 출력도 읽고(마지막 800줄 보관. `level: "error"`나 `search`로 거르기), 실행 중인 서버와 구성을 보여 주며, 하나를 멈출 수도 있습니다.
- **브라우저 탭에서** AI는 `web_interact`로 페이지를 봅니다. 페이지 스냅샷, 요소별 클릭과 입력, JavaScript, 스크린샷, 콘솔과 네트워크 로그, 요소의 상자와 계산된 스타일, 그리고 `resize`(데스크톱 앱만): `mobile` 375×812, `tablet` 768×1024, `desktop` 1280×800, 사용자 지정 크기, 또는 `reset`. 이전 `preview_*` 이름도 계속 쓸 수 있습니다.
- 읽기 도구는 묻지 않습니다. 미리 보기에서 클릭, 입력, JavaScript 실행은 매번 묻기일 때만 묻습니다.
- 서버는 채팅을 삭제하거나 Comedy Harness를 닫으면 멈춥니다. 작업 순서는 `preview-dev` 가이드에 있습니다.
- **직접:** 브라우저 탭의 주소 표시줄 아래 줄에서 이 서버들을 시작하고 멈추고, 로그를 보고, 뷰포트를 정할 수 있습니다([브라우저 탭](#the-browser-tab-shared-with-the-ai) 참고).

**데스크톱 도우미**(`lib/desktoptools.js`, `lib/builtintools.js`):

- `read_clipboard`와 `write_clipboard`(먼저 묻습니다).
- `list_windows`: 보이는 창을 프로세스, 제목, 크기, 위치와 함께 보여 줍니다.
- `open_application`: 시작 메뉴에 표시되는 이름("Discord", "Spotify")의 앱, 파일, 폴더, 주소(먼저 묻습니다). 이미 열려 있는 앱은 두 번 시작하지 않고 앞으로 가져옵니다. `if_running: "restart"`는 닫았다가 다시 열고, `"new"`는 다른 창을 엽니다. 프로젝트 폴더가 필요 없습니다. Mac에서는 응용 프로그램 폴더에서, Linux에서는 앱 메뉴에서 찾습니다. Linux에서는 앱을 열 수 있지만 닫을 수는 없습니다.
- `present_files`: AI가 넘겨주는 파일마다 도구 호출 아래에 카드(이름과 크기, 또는 *찾을 수 없음*)가 나타나며 **폴더에서 보기**가 있습니다.
- `push_notification`: 긴 작업이 끝나면 데스크톱 알림을 보냅니다.
- `mcp_resources`: 연결된 모든 MCP 서버의 리소스를 한꺼번에 나열하거나 읽습니다.
- `list_agents`: 이 채팅에서 실행 중인 도우미와 백그라운드 에이전트.
- `enter_plan_mode` / `exit_plan_mode`: AI가 채팅을 계획 모드로 바꿔 살펴본 뒤, 계획을 보여 주고 내 승인을 받습니다.
- 클립보드, 창, 앱, 알림 도구는 채팅 모드에서도 작동합니다. 터미널 CLI에는 세션 루프, `list_agents`, 계획 모드 전환을 뺀 이 모든 도구가 있습니다.

**세션 루프**(`/loop`, 그리고 AI의 `cron_create`, `cron_list`, `cron_delete`). `/loop 5m check the build`, 또는 AI에게 "5분마다 빌드를 확인해 줘"라고 부탁하면 이 채팅에 루프가 만들어집니다:

- `/loop 5m prompt`는 프롬프트를 지금 보내고 5분마다 다시 보냅니다. `/loop list`는 채팅의 루프를 나열하고, `/loop stop <id>`는 하나를, `/loop stop`이나 `/loop stop all`은 모두를 멈춥니다.
- 프롬프트는 15초에서 24시간(기본 5분) 간격으로 다시 보내지며, 최대 20회(많아야 200회)입니다.
- 다른 채팅이 화면에 있어도 계속되고, 답변이 아직 진행 중이면 그 턴을 건너뛰며, 앱을 다시 불러오거나 채팅이 없어지면 끝납니다.
- 창을 닫아 둔 채로 실행하려면 자동화를 쓰세요. 앱에서만 됩니다.

**설정 점검**(앱에서는 `/doctor` 또는 폴더 메뉴와 제목 메뉴의 **설정 점검…**, `comedy doctor`, CLI REPL의 `/doctor`): Node.js, Git, GitHub 로그인(토큰 또는 `gh`), Ollama, `~/.ssh/config`의 호스트, WSL 배포판, CodeGraph, RTK, OS 샌드박스를 확인하고, 빠진 것이 있으면 해결 방법을 알려 줍니다.

**새 가이드 여덟 가지**(`skills/`, 다른 가이드처럼 `find_guide`나 이름을 말해서 불러옴):

- `code-review`: diff, 브랜치, 풀 리퀘스트의 진짜 버그를 파일, 줄, 심각도, 수정 방법과 함께 알려 줍니다. 아무것도 편집하지 않습니다.
- `security-review`: 브랜치나 풀 리퀘스트에서 악용 가능한 문제만 수정 방법과 함께 알려 줍니다.
- `simplify`: 바뀐 코드를 작고 안전하게 정리한 뒤 테스트를 다시 실행합니다.
- `verify`: 변경이 처음부터 끝까지 작동하는지 증명하고 증거를 보고합니다.
- `init-project`: 빌드, 테스트, 찾는 방법을 담은 `COMEDY.md`(또는 이미 있는 `AGENTS.md`)를 쓰거나 업데이트합니다.
- `preview-dev`: 개발 서버와 모바일, 태블릿, 데스크톱 크기에서의 점검.
- `autofix-pr`: 풀 리퀘스트를 통과시킵니다. 실패한 검사는 로그를 보고, 충돌과 검토 댓글은 고치고 로컬에서 확인합니다.
- `deep-research`: 여러 출처를 가로지르는 질문을 교차 검증하고 인용과 함께 정리합니다.

`git-github`는 이제 내장 GitHub 도구와 `manage_environment`도 다룹니다. CLI REPL에서는 새 가이드마다 명령이 있습니다(슬래시 명령 참고).

<a id="comedy-harness-itself"></a>

## Comedy Harness 자체: 안내서, 채팅, 설정, 리마인더

평소에 클릭하던 일을 말로 부탁하세요. 앱과 터미널에서 모두 되고, 작은 로컬 모델에서도 됩니다.

- **앱 자체 안내서** (`app_help`): “휴대폰은 어떻게 페어링하나요?”에 이 문서를 바탕으로, 실제 버튼 이름과 내 언어로 답합니다. Comedy Chat에도 있습니다.
- **채팅** (`manage_chats`): 이름 바꾸기, 태그 달기, 고정, 보관, 프로젝트로 옮기기를 할 수 있습니다. 예를 들어 “30일 동안 쓰지 않은 채팅을 모두 보관해 줘”. 삭제는 매번 채팅 이름을 보여 주며 묻고, 채팅은 **최근 삭제된 항목**에 30일 동안 남아 있습니다.
- **설정** (`change_setting`): “웹 결과는 최대 20개만 써 줘”, 또는 이 채팅의 모델이나 노력 수준 변경입니다. 매번 묻고 이전 값과 새 값을 보여 줍니다. 권한, 샌드박스, 키, 서버 주소는 이 방법으로 바꿀 수 없습니다. 웹사이트가 AI를 꾀려 할 수 있기 때문입니다.
- **리마인더** (`remind_me`): “오후 5시에 엄마한테 전화하라고 알려 줘”. 그때 알림이 뜨고 AI는 쓰지 않습니다. 목록은 **자동화**에 있고, 거기서 만들고 바꾸고 삭제할 수도 있습니다. 터미널에서는 `comedy schedule`입니다. Comedy Harness가 실행 중이어야 합니다. Windows에서는 **자동화를 위해 PC 깨우기**가 이를 위해 앱을 시작합니다. 놓친 리마인더는 다음에 시작할 때 뜹니다.
- **내 컴퓨터** (`system_info`): 메모리, 그래픽 카드, 남은 디스크 공간, 배터리, 그리고 메모리를 가장 많이 쓰는 프로그램을 알려 줍니다.

<a id="files-documents-and-data"></a>

## 파일, 문서, 데이터

이 도구들은 앱과 터미널 CLI에서 똑같이 작동합니다. 파일을 바꾸는 도구는 파일 쓰기와 같은 규칙(채팅의 권한, 샌드박스, 경로 규칙)을 따르며, `undo_changes`로 변경을 되돌릴 수 있습니다.

- **이동, 복사, 삭제**(`move_file`, `copy_file`, `delete_file`): 모든 종류의 파일과 폴더 전체. 덮어쓰는 일은 없고, 삭제한 것은 휴지통으로 갑니다.
- **ZIP 파일** (`zip_files`): 안에 무엇이 있는지 보고, 전체나 일부의 압축을 풀고, 새로 만듭니다. 덮어쓰지 않으며, 폴더 밖으로 나가게 될 이름은 제외합니다.
- **파일 다운로드** (`download_file`): 이름, 웹사이트, 크기를 보여 주며 먼저 묻습니다. 덮어쓰지 않고, 받다 만 파일이 남지 않으며, 브라우저처럼 웹에서 온 파일이라고 표시됩니다.
- **문서 안 검색** (`search_files`): PDF, Word, Excel, PowerPoint 파일도 찾습니다. 결과에 페이지, 시트, 슬라이드가 나오고, 읽은 글은 기억되어 두 번째 검색은 빠릅니다.
- **코드에서 이름 바꾸기**(`rename_symbol`): 함수, 클래스, 변수를 실제로 쓰이는 모든 곳에서 프로젝트의 언어 서버로 바꿉니다.
- **문서 변경**(`edit_document`): Word, PowerPoint, Excel 파일의 글, 단락, 표의 행, 슬라이드, 셀. 파일의 나머지는 그대로 남습니다.
- **PDF 만들기**(`create_pdf`): Markdown 파일, 웹 페이지, 결과물, 이미지, 또는 AI가 쓴 글로 만듭니다.
- **이미지 변경**(`edit_image`): 자르기, 회전, 뒤집기, 크기 조절, PNG, JPEG, WebP로 변환, 파일 용량 줄이기. 새 파일로 저장됩니다.
- **소리와 동영상 변경**(`edit_media`): 자르기, 이어 붙이기, 변환, 용량 줄이기, 소리나 한 프레임 꺼내기. FFmpeg이 필요하며, PC에 없으면 다운로드하기 전에 물어봅니다.
- **데이터베이스 살펴보기**(`read_database`): SQLite 파일의 테이블, 또는 `SELECT` 하나의 결과. 절대 쓰지 않습니다.
- **API 시험하기**(`http_request`): 모든 메서드, 헤더, JSON과 응답 전체. Turbo이거나 내 PC의 서버에서 읽을 때를 빼고는 웹사이트마다 한 번 물어봅니다.
- **비밀번호나 키 요청**(`ask_secret`): 가려진 칸에 입력하므로 AI는 절대 볼 수 없습니다. 앱을 닫을 때까지 채팅의 명령이 변수로 받으며, 동의하면 프로젝트의 `.env` 파일에도 저장됩니다.
- **자동화 관리**(`manage_automations`): 채팅에서 부탁해 보고, 바꾸고, 멈추고, 실행하고, 삭제합니다.
- **긴 첨부 파일** (`read_attachment`, `public/attachedtext.js`): 모델이 한 번에 읽을 수 있는 길이보다 긴 파일도 오류로 끝나지 않습니다. 모델은 시작 부분과 질문에 해당하는 부분(예: 200쪽)을 받고, 나머지는 스스로 찾거나 읽습니다.

<a id="language-servers-auto-format-and-a-map-of-the-project"></a>

## 언어 서버, 자동 포맷, 프로젝트 지도

AI가 코드를 이해하고 다듬는 데 쓰는 것들로, 모든 모델과 앱, CLI에 적용됩니다.

- **내장**(`lib/codetools.js`, 설정 → 일반 → **코드 인텔리전스…**). 거기에 나열된 모든 언어 서버, 포매터, CodeGraph, RTK는 PC에 없으면 앱 창이 열리고 몇 초 뒤에 설치됩니다(`"codeToolsAuto"`, 기본으로 켜져 있음). 또는 **없는 것 설치**(터미널에서는 `comedy lsp install`)로 설치합니다. 설치는 창이 요청하므로, 테스트 스위트의 서버처럼 저절로 시작된 서버는 아무것도 다운로드하지 않습니다. 내가 직접 설치한 프로그램은 그대로 씁니다. Comedy Harness 자체의 사본은 데이터 폴더에 들어갑니다. npm 계열(TypeScript, pyright, HTML/CSS/JSON 서버, Prettier, Biome, oxfmt)은 `data/lsp`에, rust-analyzer, clangd, Ruff, CodeGraph, RTK(최신 GitHub 릴리스이며, GitHub에 SHA-256이 있으면 대조함), clang-format(PyPI 휠), jdtls(Eclipse 빌드)는 `data/tools/<name>`에 들어갑니다. gopls는 `go install`로, csharp-ls는 `dotnet tool install`로 빌드합니다. **실행에 필요한 것:** 언어 서버가 Go, .NET SDK, Java 21+를 필요로 하는데 PC에 없으면 그것도 함께 `data/tools/go`, `data/tools/dotnet`, `data/tools/java`에 설치됩니다. go.dev의 최신 안정 Go 릴리스, csharp-ls 최신 릴리스가 기준으로 삼는 .NET SDK(Microsoft 빌드이며 SHA-512 대조), Eclipse Temurin의 최신 장기 지원 Java 런타임입니다. 용량이 크며(다운로드는 Go 약 80 MB, .NET SDK 약 340 MB, Java 약 60 MB), Comedy Harness만 사용합니다. PATH에는 아무것도 추가되지 않습니다. 꺼 둔 언어 서버는 아무것도 필요하지 않으므로 그 툴체인은 다운로드하지 않습니다. gopls는 PATH에 있는 내 Go 다음으로 우리 Go를 찾고, csharp-ls는 `DOTNET_ROOT`를 받으며, jdtls는 내 Java가 21 이상이면 그것으로 실행됩니다. 우리 Go를 쓰면 gopls의 빌드가 채우는 모듈과 빌드 캐시는 데이터 폴더에 남았다가 나중에 지워집니다. 실행되는 동안 그것들이 보관하는 것도 `data/tools`에 있습니다. 내 Go가 없으면 모듈, 빌드, gopls 캐시는 `data/tools/go-cache`로 갑니다. 우리 .NET SDK의 첫 실행 파일은 `data/tools/dotnet-home`으로 가며, 첫 실행에서는 `~/.dotnet/tools`를 PATH에 추가하지 말고 HTTPS 개발 인증서도 만들지 말라고 지시합니다(`DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=0`, `DOTNET_GENERATE_ASPNET_CERTIFICATE=false`). 내 SDK가 없으면 NuGet 캐시는 `data/tools/dotnet-cache`로 갑니다. 그래도 내 사용자 폴더에 남는 것은 Go와 .NET 설치가 항상 거기에 쓰는 것들입니다: Go의 사용 카운터(로컬 모드에서는 PC에 남고 전송되지 않음), gopls의 작은 import 인덱스, NuGet의 기본 `NuGet.Config`. gofmt와 `dotnet format`은 그 Go와 .NET SDK에 포함되어 있고, rustfmt는 Rust에 포함되어 있습니다. 실패한 설치는 6시간 뒤에 다시 시도합니다. 상단 표시줄(둥근 화살표)의 **업데이트** 버튼은 이것들을 모두 최신으로 만들며 MCP 서버와 플러그인도 함께 업데이트합니다: Comedy Harness 자체 사본의 새 릴리스(Go, .NET SDK, Java 먼저. gopls와 csharp-ls는 Go 모듈 프록시나 NuGet에 더 새 버전이 있을 때만 다시 빌드), 내 CodeGraph는 `codegraph upgrade`, winget으로 설치한 RTK는 `winget upgrade`. `comedy lsp`는 목록을 보여 주고, `comedy lsp install`은 빠진 것을 설치합니다.

- **언어 서버**(`lib/lsp.js`, `lsp` 도구). 내장 레지스트리가 TypeScript/JavaScript, Python, Rust, Go, C/C++, C#, Java, HTML, CSS, JSON을 다룹니다. 이미 PATH에 있는 서버(`typescript-language-server`, `pyright`, `rust-analyzer`, `gopls`, `clangd`, `csharp-ls`, `jdtls`, `vscode-*-language-server` 계열…)는 찾아서 쓰고, 없으면 Comedy Harness 자체 사본을 씁니다. rustup이 `rust-analyzer` 대신 두는 것(Rust의 해당 부분이 설치되지 않았어도 `~/.cargo/bin`에 있음)은 실제로 실행될 때만 인정합니다.
  - **더 많은 서버:** `lspServers` 설정이나 프로젝트의 `.comedy/lsp.json`으로 내 서버를 추가하거나 내장 서버를 바꿀 수 있습니다(프로젝트의 항목이 우선). 항목마다 `command`, `args`, 담당하는 파일 `extensions`가 있고, `false`(또는 `"disabled": true`)는 서버를 끕니다:
    ```json
    { "servers": { "lua": { "command": "lua-language-server", "args": [], "extensions": [".lua"], "languageId": "lua" },
                   "css": false } }
    ```
  - **변경 뒤의 오류.** 파일이 바뀐 뒤 실행 중인 언어 서버가 그 파일에 대해 보고하는 오류와 경고가 도구 결과에 붙으므로(`[LSP diagnostics: …]`) AI가 깨진 import를 바로 압니다. 내 PC에 서버가 있는 파일을 처음 바꾸면 그 서버를 백그라운드에서 시작하므로, 그 뒤의 변경은 오류와 함께 돌아옵니다. `settings.json`의 `"editDiagnostics": false`로 끌 수 있습니다.
- **자동 포맷**(`lib/formatter.js`). 바뀐 파일은 프로젝트 자체의 포매터로 포맷됩니다(`settings.json`의 `"autoFormat"`, 기본으로 켜짐): 프로젝트의 `node_modules`에 설치된 Prettier, Biome, oxfmt, 또는 내 PC의 `gofmt`, `rustfmt`, Ruff, `clang-format`, `dotnet format`, 그것도 없으면 Comedy Harness 자체의 Prettier, Biome, oxfmt, Ruff, clang-format. 프로젝트에 그 설정(`biome.json`, Prettier 설정, `go.mod`, `Cargo.toml`, `.clang-format`, `ruff.toml`…)이 있을 때만 포매터를 쓰며, `npx`로는 절대 실행하지 않습니다. 프로젝트가 직접 정할 수 있고 그것이 우선합니다: `.comedy/settings.local.json`에 `{ "autoFormat": true }`(또는 `false`). 도구 결과에 무엇이 포맷되었는지 나오며, 포맷한 뒤에도 `/rewind`가 작동합니다. Sandbox 프리셋에서는 명령과 같은 제한을 둔 채 프로젝트 폴더 안에서 포매터가 실행됩니다.
- **`repo_map`**은 AI가 아직 보지 못한 프로젝트의 윤곽을 보여 줍니다: 가장 많이 쓰이는 파일(그 파일이 정의한 이름을 다른 파일이 얼마나 쓰는지로 순위를 매김)과 각 파일이 정의하는 함수, 클래스, 타입과 줄 번호를 몇천 자로 보여 줍니다(`lib/repomap.js`, 파서도 다운로드도 없음). `focus`에 작업에서 뽑은 단어를 주면 그에 관한 파일이 위로 올라옵니다. CodeGraph가 인덱스하지 않은 폴더용이며, 크고 낯선 폴더에서 먼저 쓰고 가리키는 부분을 `read_file`로 읽으세요. 내 PC의 폴더에서 작동하며 SSH나 WSL 폴더에서는 안 됩니다.
- **파일 찾기와 파일 안 검색** (`lib/findfiles.js`, `lib/searchfiles.js`): `find_files`는 이름, 이름의 일부, 패턴(`*.test.js`, `src/**/*.ts`)으로 파일이나 폴더를 찾아 최신순으로 크기와 날짜와 함께 보여 줍니다. `search_files`는 파일 안을 검색하며 앞뒤 줄 표시(`context`), 대소문자 구분(`case_sensitive`), 이름만 또는 개수만(`output`), 여러 줄에 걸친 검색(`multiline`), 이어서 보기(`offset`)를 지원합니다. 둘 다 빠뜨린 것을 알려 주고 SSH, WSL, Docker 폴더에서도 작동합니다.
- **구조 검색**: `mode: "ast"`인 `search_files`는 ast-grep(`sg`)이 설치되어 있으면 코드의 모양으로 일치시킵니다. `console.log($$$)`처럼 `$NAME`은 노드 하나, `$$$`는 임의의 개수를 뜻합니다. `sg`가 없으면 패턴을 줄 단위 텍스트로 일치시키며 결과에 그렇게 적힙니다. ast-grep은 절대 다운로드하지 않습니다.

<a id="web-search-more-providers"></a>

## 내장 웹 검색과 더 많은 제공업체

`web_search`에는 키도, 계정도, 설치도 필요 없습니다. SearXNG처럼 다른 검색 엔진에 묻는 검색 엔진이지만, Comedy Harness의 일부이고 Windows, macOS, Linux에서 똑같습니다(SearXNG에는 Python이, Windows에서는 WSL도 필요합니다). 질문 하나가 DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl, Right Dao에 동시에 가고, Wikipedia에도, 맞는 경우 Naver나 Bing News에도 갑니다. 프로그램은 내 PC에서 실행됩니다. 검색어는 브라우저에서처럼 이 엔진들로 전송됩니다.

- **맞는 것만.** 어떤 엔진은 믿지 않는 프로그램에 전혀 다른 주제의 목록을, 심지어 성인 사이트까지 보냅니다. 그래서 목록 전체가 질문에 관한 것이어야 그중 한 줄이라도 쓰입니다. 그런 목록을 보내거나, 거부하거나, 로봇 확인을 요구하는 엔진은 한동안 그대로 둡니다. 로봇 확인은 절대 우회하지 않습니다.
- **페이지를 읽습니다.** 가장 좋은 페이지는 바로 열리고, 모델은 한 줄 대신 질문에 답하는 문단을 받습니다. 이 부분은 Rust로 작성되었습니다(`rust/pages.rs`). 공개된 페이지만 열리며, **허용한 사이트만**이면 그 사이트만 열립니다.
- **한 웹사이트만, 새로운 것만** (`site`, `since`): “nodejs.org에서만 검색해 줘”나 “이번 주에 무슨 일이 있었어?”. 다른 사이트나 그 이전의 페이지는 빠지고, 날짜를 아는 결과에는 언제 것인지 나옵니다.
- **페이지에 질문하기** (`web_fetch`와 `question`): 긴 페이지에서 모델은 앞부분만이 아니라 질문에 답하는 부분을 받습니다. 한 번에 6페이지까지 읽을 수 있습니다.
- **정확한 답은 그것을 아는 곳에서** (`lib/exactplaces.js`, `lib/exactnow.js`): 프로그램의 최신 버전은 endoflife.date나 npm에서, 날씨는 Open-Meteo에서, 환율은 유럽중앙은행(Frankfurter를 통해)에서 가져옵니다. 그런 질문일 때만 키 없이 물어보며, 프로그램, 장소, 통화의 이름만 보냅니다.
- **로봇인지만 묻는 페이지:** AI는 그 페이지를 답으로 여기지 않고, 아무것도 읽지 못했다는 것을 알게 됩니다. Stack Overflow의 질문과 npm의 패키지는 두 곳이 프로그램을 위해 열어 둔 방법으로 읽습니다(`lib/robotcheck.js`).
- **결과 개수.** **설정 → 모델 및 키 → 웹 검색**에 1에서 50까지, 손잡이가 두 개인 슬라이더가 있습니다. 검색마다 적어도 최소 개수를 가져오고, 답변 하나의 모든 검색을 합쳐 최대 개수까지 가져옵니다. **직접 정한 개수**는 500까지 아무 숫자나 받습니다. 0은 안 됩니다. 검색을 멈추려면 웹 검색을 끄세요. 앱, 터미널(`comedy settings web-min 5`, `comedy settings web-max 20`), IDE에서 모든 모델에 적용됩니다. 웹에 맞는 것이 더 적으면 더 적게 받습니다.
- **내 제공업체.** 이 중 하나에 먼저 묻고, 모자란 만큼을 내장 검색이 채웁니다: **SearXNG**(`settings.json`의 `searxngUrl`: JSON 출력을 켠 내 인스턴스의 주소), 그다음 Tavily, Brave, **Exa**, **Kagi**(Bot 토큰), **Perplexity**. 키는 `searchKeys`(`tavily`, `brave`처럼 `exa`, `kagi`, `perplexity`)에 들어가고, 다른 키처럼 봉인되며 절대 내보내지 않습니다.

코드는 `lib/localsearch.js`, `lib/searchsources.js`, `lib/passages.js`, `lib/searchproviders.js`에 있습니다.

<a id="replies-with-interface-and-web-pictures"></a>

## 인터페이스가 있는 답변과 웹 이미지

**메시지 안의 인터페이스**(`public/genui.js`, `public/genuiview.js`, `interactive-replies` 가이드). 로컬 모델을 포함해 어떤 모델이든 답변에 `ui` 펜스 블록을 넣을 수 있습니다. 작은 JSON 설명을 Comedy Harness가 자체 스타일로 그립니다. 도구 호출이 필요 없고, 모델이 쓴 것은 아무것도 실행되지 않습니다. 블록에는 HTML도 스크립트도 없고 아래 부품만 있습니다.

- **읽는 것:** 순위, 표(머리글을 클릭하면 정렬되며 일반 Markdown 표에서도 됩니다), 열, 격자, 카드, 탭, 아코디언, 캐러셀, 단계, 연표, 수치, 진행률 막대, 막대 차트와 꺾은선 차트.
- **해 보는 것:** 수식으로 결과를 바로 바꾸는 슬라이더, 숫자, 메뉴, 스위치(대출 계산기, 슬라이더를 따라가는 차트)와 바로 채점되는 퀴즈.
- **답하는 것:** 선택지, 버튼, 양식. 고른 내용은 다음 메시지로 보이게 전송되고, 답변을 쓰는 중이면 차례를 기다립니다. 버튼이 보내는 내용은 포인터를 올리면 표시됩니다.
- 설정한 값은 대화와 함께 저장됩니다. 터미널, IDE, 복사, Word·PDF·Markdown·HTML 내보내기에는 같은 내용이 일반 텍스트로 들어갑니다. 작은 모델의 어설픈 JSON은 고쳐지고, 아무도 읽을 수 없는 블록은 쓰인 그대로 표시됩니다.

**웹 이미지**(`find_images`, `lib/webimages.js`). AI가 이미지에 무엇이 보여야 하는지 설명하면, Comedy Harness가 먼저 사용자의 검색 소스(SearXNG, Brave), 다음으로 내장 브라우저의 Bing 이미지(엄격한 세이프서치), 그다음 Openverse와 Wikimedia Commons에 묻고, 제목, 페이지, 파일 이름이 설명과 맞는 결과만 남깁니다. 볼 수 있는 모델은 후보를 본 뒤 고릅니다. 맞는 것이 없으면 아무 이미지나 보여 주지 않고 없다고 말합니다.

- 모든 이미지에 사이트가 표시되고 원래 페이지로 연결됩니다. 자유 이용 이미지에는 작가와 라이선스가 표시됩니다.
- 이미지는 Comedy Harness가 다운로드해 내 PC에서 보여 주므로, 답변이 앱에게 마음대로 고른 주소를 부르게 할 수 없습니다. 내 PC나 네트워크의 주소는 거부되고, 진짜 이미지 파일만 보관됩니다.
- 작은 로컬 모델과 도구가 없는 모델은 무언가를 보여 달라고 할 때 미리 찾은 이미지를 받습니다. 앱의 모든 언어에서 됩니다.

<a id="rtk-shorter-command-output-for-the-ai"></a>

## RTK: AI를 위한 더 짧은 명령 출력

RTK(Rust Token Killer)는 명령을 실행하고 출력을 압축해서 돌려주는 프로그램(`git status`, 테스트 실행, 빌드, 긴 목록)으로, AI가 읽는 토큰이 줄어듭니다. MCP 서버가 아니므로 여기서는 **내장 플러그인**(`lib/rtk.js`)입니다: **사용자 지정 → 플러그인**에 켜기/끄기 스위치와 지금까지 절약한 양(`rtk gain`)과 함께 나열됩니다.

- RTK가 내 PC에 있으면(winget과 cargo의 폴더도 인정) `run_command`는 명령마다 `rtk rewrite`에 물어봅니다. 아는 명령은 `rtk …`로 실행되고 결과에 그렇게 적힙니다: `(Ran through RTK: rtk git status)`. 내 승인과 안전 점검은 AI가 쓴 그대로의 명령을 판단합니다.
- 진짜 프로그램만 다시 씁니다: PowerShell 자체의 별칭과 cmdlet(`ls`, `cat`, `curl`…)은 프로그램이 아니라서 RTK가 실행할 수 없습니다. 다른 셸(Git Bash, cmd, WSL)과 Sandbox 프리셋은 입력한 그대로 명령을 실행합니다.
- RTK가 없으면 Comedy Harness가 다른 코드 인텔리전스 프로그램과 함께 자신의 사본(RTK의 최신 GitHub 릴리스)을 설치합니다. 무언가 잘못되면(시간 초과, 오류) 명령은 바뀌지 않은 채 실행됩니다.
- `comedy rtk`는 상태를 보여 주고, `comedy rtk on|off`는 켜고 끕니다.

---

← [모델과 제공업체](models.md) · [전체 페이지](README.md) · [숨은 플러그인](plugins.md) →
