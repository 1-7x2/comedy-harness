<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 기능

Comedy Harness가 하는 모든 일을 한눈에 보고, 채팅, 임시 저장 글, 문서, Obsidian 노트가 어떻게 작동하는지 알아봅니다. 자세한 내용은 다른 페이지에 있습니다.

**이 페이지의 내용:** [기능 한눈에 보기](#what-it-does) · [채팅마다 따로](#every-conversation-is-its-own) · [채팅 포크와 집중 모드](#fork-a-chat-and-focus-mode) · [메모리](#memory) · [문서와 노트북 읽기](#reading-documents-and-notebooks) · [Obsidian 노트](#obsidian-notes) · [단축키](#shortcuts)

<a id="what-it-does"></a>

## 기능 한눈에 보기

| 영역 | 기능 |
|---|---|
| 프로젝트와 작업 공간 | 채팅이 안에 들어 있는 **프로젝트** 트리, 빠른 추가/필터, 폴더 메뉴 맨 아래의 **프로젝트 없음**(정말로 아무것도 없음: 폴더도, 경로도 없고, 줄이 그어진 폴더 아이콘이 표시됩니다. 채팅은 **채팅** 아래에 놓이고, 에이전트는 프로젝트 파일도 명령도 없으며, 전체 경로로 지정한 파일만 먼저 물어본 뒤 읽거나 씁니다), 프로젝트별 규칙과 권한, 열었던 채팅 사이를 뒤로/앞으로 이동, **체크아웃 모드**(**로컬 체크아웃**, **Git Worktree**, **Git Branch**), 원클릭 **IDE 열기**(Antigravity, VS Code, 파일 탐색기), **채팅 포크**(`/fork`, 내 메시지의 **포크** 버튼, 메시지를 오른쪽 클릭 → **여기서 채팅 포크**, 또는 제목 메뉴: 그 지점까지의 사본이 만들어지고 원본은 그대로 남습니다), **집중 모드**(`/focus`, 상단 표시줄 버튼 또는 `Alt+Shift+F`), **환경**(**로컬**, **Git Worktree**, **SSH**, **WSL**; `~/.ssh/config`의 호스트와 설치된 WSL 배포판을 알아서 찾아 줍니다. 환경마다 자체 변수와 설정 스크립트가 있으며, 사이드바의 **환경** 버튼, 입력창의 환경 칩, 폴더·체크아웃·제목 메뉴, 또는 `/env`로 엽니다. [환경](git.md#environments-local-git-worktree-ssh-and-wsl) 참고), 그리고 채팅에 쓸 **추가 폴더**(**+ → 폴더 추가**, `/add-dir`, 또는 AI의 `manage_environment` `add_dir`) |
| Git과 GitHub | 파일 창의 Git 상자: **브랜치 전환기**(전환, 생성, 삭제, 기본 브랜치 병합해 오기), **스태시**, **병합 충돌 표시줄**(AI에게 해결 요청, 병합 중단), AI에게 하나의 검토로 보내지는 **diff 줄 검토 메모**. **GitHub 창, 탭 4개**: 풀 리퀘스트(검사, 검토, 검토 스레드, 병합, 자동 병합, 초안/준비 완료), 이슈, 액션(작업 로그, 실패한 작업 다시 실행), 저장소(검색, 복제). GitHub 도구와 `git push`/`pull` 모두에 **기본적으로 GitHub CLI(`gh`)를 사용**합니다(`gh`가 아직 설정되지 않았으면 내장된 단계별 설정 안내가 나옵니다. **설정 → 모델 및 키**에서 설정 토큰, `GITHUB_TOKEN`, 또는 Git 자체 자격 증명으로 대신 쓰도록 선택할 수 있습니다). 상단 표시줄의 실시간 **PR 배지**(현재 브랜치의 풀 리퀘스트를 상태 점과 지켜보기 / 자동 수정 표시와 함께 보여 주며, 클릭하면 GitHub 창에서 그 PR이 열립니다). **CI 자동 수정**(실패한 로그가 담긴 수정 프롬프트가 알아서 채팅에 들어감)과 **자동 보관** 스위치가 있는 **PR 지켜보기**([Git과 GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) 참고) |
| 채팅 옆의 권한 | **채팅 입력 표시줄 바로 위의 방패 🛡️ 팝오버**(설정을 뒤질 필요 없음): 프리셋 전환(**Turbo**, **작업 공간**, **자동 읽기**, **묻기**, **Sandbox**), **다운로드 가드(다운로드 전에 항상 확인)** 켜기/끄기, 외부 파일 정책, 인터넷/브라우저 도메인 허용 목록, 프로젝트별 재정의 |
| 사용자 지정과 REA | 하나로 합친 **사용자 지정** 창: **Markdown 스킬**(`skills/`, `.agents/skills`, `.comedy/skills`, `~/.agents/skills`에 있는 `SKILL.md`), **슬래시 프롬프트 스킬**, **작업 공간 및 사용자 규칙**, **MCP 서버**(시작되고 연결됨: 여기서 추가하거나, 내가 허락하면 AI가 추가하거나, 허용하면 프로젝트의 `.mcp.json`에서 추가. 아래 참고), 내장 **REA**(Reverse Engineer Anything): 모든 AI가 모든 도구를 사용, 그리고 내장 **CodeGraph**: AI가 한 번에 검색하는 프로젝트 코드 지도로, 요청할 때 인덱싱됩니다(아래 참고) |
| 보조 창(탭 6개) | **작업**(진행 링과 단계 타임라인이 있는 에이전트의 계획: 작업 중인 단계는 끝날 때까지 돌고, 건너뛴 단계에는 X가 표시됩니다. 이 채팅에서 AI가 쓸 수 있는 모든 것을 보여 주는 **도구**, 그리고 AI가 쓸 수 있는 모든 가이드와 지금 쓰고 있는 가이드. AI가 알아서 불러옵니다), **결과물**(Markdown / HTML 샌드박스 미리보기 / Mermaid), **에이전트**(각 도우미가 지금 하는 일), **터미널**(이 채팅에서 실행 중인 것과 이전에 실행한 것. 저마다 출력, 시간, 중지 버튼이 있고, 옆에는 직접 쓰는 터미널이 있습니다. [백그라운드 작업](tools.md#background-tasks-what-runs-and-ran-in-a-chat) 참고), **파일**(`+add/-del` 변경 추적 + 실시간 `git status`), **브라우저**(나와 AI가 함께 쓰는 탭 달린 실제 브라우저로, 데스크톱 앱에서는 창 안에서 바로 보입니다: 주소 표시줄, 뒤로/앞으로/새로 고침, 사이트별 AI 권한, 읽기 보기, 주소 표시줄 아래의 개발 서버 및 뷰포트 줄. [브라우저 탭](tools.md#the-browser-tab-shared-with-the-ai) 참고) |
| 에이전트 도구와 브라우저 | `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `move_file`, `copy_file`, `delete_file`, `rename_symbol`, `batch_tools`, `run_command`(계속 실행되는 서버나 앱은 일단 뜨면 주소와 함께 백그라운드로 옮겨지므로, 에이전트가 열어서 확인할 수 있습니다), `manage_task`, `read_tasks`, `package_app`(만든 앱의 `update.bat`과 설치 프로그램, 아래 참고), `create_artifact`, `edit_document`, `create_pdf`, `edit_image`, `edit_media`, `read_database`, `http_request`, `ask_secret`, `find_tool`과 `find_guide`(필요할 때 도구와 가이드를 더 불러옴. `use_skill`은 예전 이름), `create_skill`, REA의 `rea_*` 도구, CodeGraph의 `mcp_codegraph_explore`, 다른 MCP 서버의 `mcp_<server>_*` 도구와 `manage_mcp`(MCP 서버 추가 및 연결), `schedule_task`, `manage_automations`, `web_search`, `web_fetch`, **`web_interact`**(탭, 요소 참조가 담긴 페이지 스냅숏, 참조로 클릭/입력/선택/체크/키 누르기, 기다리기, 스크린숏, 페이지 텍스트, 콘솔 및 네트워크 로그, 대화 상자: 내가 보는 브라우저 탭에서 작동하며, 스크린숏은 이미지를 볼 수 있는 모델에 전달됩니다), GitHub의 `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, 프로젝트의 개발 서버용 `preview_server`, 세션 루프 `cron_create` / `cron_list` / `cron_delete`, 그리고 `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode`([개발 서버 미리보기](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides) 참고) |
| 직접 써 보는 답변 | 모든 모델이 메시지 안에 진짜 인터페이스를 넣을 수 있습니다: 이미지와 배지가 있는 순위, 탭, 열, 카드, 캐러셀, 정렬되는 표, 차트, 결과가 바로 바뀌는 슬라이더, 퀴즈, 답을 돌려주는 선택지와 양식. 무언가를 보여 달라고 하면("모자 쓴 개구리 보여줘") 웹에서 맞는 실제 이미지를 찾아 각각 원래 페이지와 함께 보여 줍니다([인터페이스가 있는 답변과 웹 이미지](tools.md#replies-with-interface-and-web-pictures) 참고) |
| 컴퓨터 사용과 미디어 | 모든 AI를 위한 **컴퓨터 사용**: `computer`가 화면을 보고, 클릭하고, 입력하고, 창을 전환하며, 이때 **일시 정지**, **직접 조작**, **중지**(Esc)가 있는 표시줄이 뜹니다. 픽셀 단위로 정확한 `zoom`과 `measure`로 UI를 확인하고, 비밀번호와 CAPTCHA는 나에게 요청합니다. **미디어 스튜디오**: `create_image`(SVG나 HTML을 PNG로, 진짜 `.svg`로, 또는 Windows `.ico`로), `create_sound`(효과음 48가지, 물리 법칙으로 모델링한 악기 약 190가지, 32가지 재질 위의 발소리와 충격음, 실제 방과 스피커, 노래, 말하는 대사, 또는 앱용 사운드 모듈), `create_video`(캔버스나 HTML을 사운드트랙이 있는 MP4, WebM, GIF로; 전환 효과 75가지, 효과 24가지, 흔들고 궤도를 돌고 따라가는 카메라로 2D와 3D 장면 영상 제작), 그리고 `create_3d`(Three.js 장면을 이미지, 동영상, 또는 `.glb`/`.stl`/`.obj` 모델로)가 있으며, 결과는 채팅 안에서 보여 주고, 재생하고, 돌려 볼 수 있습니다. [컴퓨터 사용](tools.md#computer-use-the-ai-works-on-your-windows-desktop)과 [미디어 스튜디오](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code)를 보세요. |
| 모드 | **에이전트**, **목표 모드**(`/goal` 자율 검증 루프), **부스트 모드**(`/boost` 깊고 엄격한 아키텍처 검토), **계획 모드**(읽기 전용 + `submit_plan`), **채팅 모드**(대화 + 웹 도구만) |
| 멘션 | **`@` 멘션**: `@file`, `@folder/`, `@image`, `@artifact:<name>`, `@note:<name>`, `@skill:<name>`, `@rule:<name>`, `@terminal`, `@chat:<name>`. 그룹마다 모두 몇 개인지 보이고, **더 보기**로 나머지를 봅니다 |
| 서식 | 답변에 **굵게**, *기울임*, ~~취소선~~, 밑줄, 강조, <small>작은 글씨</small>, 색 글씨를 쓸 수 있고 H<sub>2</sub>O와 x<sup>2</sup>, 표, 할 일 목록, 상자, 수식, 다이어그램, 각주, 스포일러, 정의 목록도 됩니다. 앱과 내보낸 채팅에서 똑같이 보이고, 터미널에서도 최대한 비슷하게 보입니다 |
| 게임과 계산기 | 채팅의 모델과 두는 **체스** (`/chess`). 대국 검토가 탁월함부터 대실수까지 모든 수를 평가하고, 이유를 말하고, 형세를 클릭할 수 있는 그래프로 그립니다. 기다리는 동안 하는 떨어지는 블록 게임 **Block Cascade**(중지 버튼 옆의 **Block Cascade 하기** 또는 `/block-cascade`). 모든 모델이 쓰는 정확한 **계산기** (`/calc`): 계산기가 풀 수 있는 계산은 웹에서 찾지 않습니다. |
| 터미널 CLI | 앱(`>_` 버튼 또는 `/cli`)에 내장, 터미널에서는 `comedy`: 대화형 REPL + 비대화형 `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>`(REA로 처음 살펴보기), `mcp`(MCP 서버; `mcp connect <name>`), `codegraph [index|rebuild]`(폴더의 코드 인덱스), `doctor`(설정 점검), `env [list|discover|test <name>]`(환경), `pr [list|status|<number>]`(풀 리퀘스트), `serve` — 모두 같은 다운로드 가드 확인 규칙을 따릅니다 |
| 인터넷 말투 | `/s`(비꼼), `/j`(농담), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` 같은 톤 태그와 흔한 슬랭(ngl, fr, lowkey, no cap, 💀)을 이해합니다. 태그는 내 메시지에 힌트로 표시되고, `del /s /q` 같은 셸 스위치는 건드리지 않습니다. `/j`와 `/hj`는 농담·말장난 도우미도 켭니다([숨은 플러그인](plugins.md#hidden-plugins-wordplay-and-jokes) 참고) |
| Ollama와 클라우드에서 | 로컬 모델, 컨텍스트 길이 슬라이더(`num_ctx`), 생각 노력 수준, 이미지 첨부, 모든 모델에서 측정되는 소리 첨부, PDF / Word / PowerPoint / Excel / 텍스트 추출, 끌어다 놓기와 붙여넣기, 로컬 모델 관리, 그리고 36개 클라우드 제공업체 |
| 팀워크와 자동화 | 에이전트, 목표, 부스트 모드에서는 팀워크가 항상 켜져 있습니다: 도우미(`delegate_task`; 함께 맡긴 도우미들은 동시에 일합니다), **나만의 도우미 에이전트**(자체 도구, 모델, 지침이 담긴 Markdown 파일), 브랜치 위의 **자기만의 Git 사본**에서 작업하는 도우미, 그리고 에이전트가 끝나기 전에 변경된 파일을 읽고 실행해 보는 검토자 도우미. 켤 것이 없습니다. **자동화**(`Automations` + `schedule_task`): 몇 분마다, 매일, 특정 날짜와 시각에 한 번, 또는 cron 일정으로 실행되며, Comedy Harness 서버가 실행하므로 페이지가 닫혀 있어도 계속 돌아갑니다(아래 참고). **세션 루프**(`/loop` 또는 `cron_create`): 앱이 열려 있는 동안 이 채팅에서 몇 분마다 같은 프롬프트를 다시 보냅니다. 한 채팅에서 다음 채팅으로 이어지는 [메모리](#memory)와 확신도 배지 |
| Obsidian 노트 | 보관함을 한 번만 연결하세요(**설정 → Obsidian**, 또는 프로젝트별로). 그다음 평범한 말이나 `/note`로 요청하면 됩니다: 실제 Obsidian Markdown으로 노트를 만들고, 내용을 덧붙이고, 읽고, 검색하고, 폴더를 나열하고, 노트를 연결합니다. 작은 로컬 모델에서도 작동합니다(아래 참고) |
| 로그인 없음 | **⇅ 가져오기 / 내보내기**: 채팅 하나 또는 전체를 `.json`으로(API 키는 절대 내보내지 않음), 가져올 때 병합, 채팅 하나를 Markdown으로 내보내기. HTML이나 Markdown으로 내보낸 것, 추론 추적, 체스 대국도 가져올 수 있습니다 |

<a id="every-conversation-is-its-own"></a>

## 채팅마다 따로

- **모델**: 모델을 고르면 지금 있는 채팅만 바뀝니다. 다른 채팅은 원래 모델을 유지하고, 새 채팅은 기본 모델로 시작합니다. 기본값을 바꾸려면 모델 메뉴를 열고 *새 채팅* 아래의 **이 모델 사용**을 누르세요.
- **입력 중인 내용**: 채팅마다 보내지 않은 글과 첨부 파일을 따로 보관합니다. 채팅을 바꾸면 입력란에 그 채팅의 임시 저장 글이 나타나거나, 아무것도 없으면 비어 있습니다. 임시 저장 글은 새로 고침해도 남고, 첨부 파일은 앱을 닫을 때까지 유지됩니다. 예전 메시지를 편집하면 쓰던 글을 잠시 치워 두었다가 편집이 끝나면 되돌려 놓습니다.
- **새 채팅**은 처음부터 시작합니다: 기본 모델, 에이전트 모드, 프로젝트의 권한. 지금 있던 채팅에서 가져오는 것은 프로젝트 폴더뿐입니다.
- **+ 버튼**은 메뉴를 엽니다: **파일 또는 사진 추가**(예전처럼 파일 선택기)와 **폴더 추가**. 폴더는 세 단계 깊이까지 안에 든 내용의 목록으로 메시지와 함께 전달되며, 생성된 폴더와 큰 파일은 나열하지 않고 표시만 합니다. AI는 추가한 폴더의 파일을 매번 묻지 않고 읽을 수 있습니다(그곳에 쓰는 것은 여전히 묻습니다). 폴더를 채팅에 끌어다 놓거나 붙여 넣을 수도 있습니다. 스캔한 PDF는 한 페이지씩 읽고(최대 30페이지, 이미지를 볼 수 있는 모델은 처음 8페이지도 받으며, Linux에서는 `poppler-utils`가 필요합니다), 120,000자가 넘는 글은 잘리며 칩에 그렇게 표시됩니다.

<a id="fork-a-chat-and-focus-mode"></a>

## 채팅 포크와 집중 모드

- **채팅 포크**: `/fork`(채팅 전체), 내 메시지의 **포크** 버튼, 메시지를 오른쪽 클릭 → **여기서 채팅 포크**, 또는 제목 메뉴의 **채팅 포크**(채팅 제목이나 폴더 칩을 오른쪽 클릭). 원래 채팅 이름에 "(fork)"가 붙은 새 채팅이 열리며, 그 지점까지의 메시지(메시지에서 포크하면 그 턴의 끝까지)와 채팅 설정이 함께 옵니다: 폴더, 환경, 체크아웃 모드, 모델, 모드, 생각, 권한, 추가 폴더. 원본은 그대로 남습니다.
- **집중 모드**: `/focus`, 상단 표시줄의 버튼, 또는 `Alt+Shift+F`. 채팅과 메시지 입력란만 남습니다: 사이드바, 사이드 창, 뒤로·앞으로·검색·패널 버튼, 컨텍스트 미터, PR 배지가 비켜나고, 채팅 제목과 집중 버튼은 남습니다. 앱을 다시 시작해도 이 상태를 기억합니다.

<a id="memory"></a>

## 메모리

한 채팅에서 다음 채팅으로 이어지는 내용은 서로 떨어진 세 곳에 있어서, 직접 쓴 말과 AI가 알아낸 것을 언제나 구분할 수 있습니다. 사이드바의 **메모리**에는 각각의 탭이 있고, 탭마다 **채팅에서 사용** 스위치가 있습니다. 끄면 내용은 PC에 그대로 남지만, 어떤 채팅에도 전달되지 않고 아무것도 추가되지 않습니다.

| 메모리 | 들어 있는 것 | 쓰는 쪽 |
| --- | --- | --- |
| **저장된 정보** | 모든 채팅이 알아야 할 것: 나에 대한 사실, 좋아하는 말투, 늘 지킬 규칙 | 직접 쓰거나, "…을 기억해 줘"라고 하면 AI가 씁니다. 쓴 그대로 남으며, 합쳐지거나 고쳐 쓰이지 않습니다. |
| **채팅에서** | 취향, 프로젝트, 자주 다시 찾는 주제 | 채팅에서 한 말에서 배우고, 저절로 정리됩니다. 모든 채팅에 포함되고, 배운 채팅을 삭제해도 남습니다. 메모리의 **항상 포함**을 끄면 맞을 때만 쓰이고, 해당 채팅과 함께 사라집니다. |
| **프로젝트 메모리** | 폴더 하나 또는 Git 저장소 하나에 대한 메모: 결정, 일하는 방식, 무엇이 어디에 있는지, 교훈 | 그곳에서 일하는 AI(`project_memory`)와 나. 저장소의 모든 워크트리가 함께 씁니다. 저장소가 아니라 데이터 폴더에 있는 Markdown 파일입니다. |

채팅에서 한 말은 그 채팅 자체의 컨텍스트에 남으며, 셋을 모두 꺼도 작동합니다.

- **그냥 물어보세요.** "나에 대해 뭘 기억하고 있어?", "다른 채팅의 내용을 썼어?", "내가 yarn을 쓴다는 건 잊어 줘"는 어떤 채팅에서나 됩니다.
- **기록**은 지난 30일 동안 추가, 변경, 삭제된 것과 누가 했는지를 보여 줍니다. **되돌리기**로 변경이나 삭제를 취소할 수 있습니다.
- **채팅에서 배우기**(`lib/learnmemory.js`)는 아무것도 실행되지 않을 때, 채팅의 모델로, 직접 쓴 말만 읽습니다. 비밀번호, 키, 토큰처럼 보이는 것은 절대 남기지 않습니다.
- **내보내기와 가져오기.** 메모리 창의 메뉴는 저장된 정보와 채팅에서를 한 파일로, 프로젝트의 메모를 다른 파일로 저장하고, 둘 다 다시 읽어 옵니다.
- **터미널에서는** `comedy memory`와 `/memory`가 같은 일을 합니다(`comedy memory help`가 모두 보여 줍니다).

<a id="reading-documents-and-notebooks"></a>

## 문서와 노트북 읽기

`read_file`은 PDF, Word, PowerPoint, Excel 파일을 텍스트로 읽고, Jupyter 노트북은 번호가 매겨진 셀과 그 출력으로 읽습니다. `notebook_edit`은 셀 하나를 바꾸거나, 끼워 넣거나, 지웁니다. `edit_document`는 Word, Excel, PowerPoint 파일을 그대로 두고 필요한 곳만 바꿉니다([파일, 문서, 데이터](tools.md#files-documents-and-data) 참고).

<a id="obsidian-notes"></a>

## Obsidian 노트

**설정 → Obsidian**에서 보관함 폴더를 한 번만 고르세요(Obsidian에서 연 폴더입니다. Obsidian이 이미 알고 있는 보관함은 클릭 한 번으로 고를 수 있게 제시됩니다). 프로젝트는 프로젝트 설정에서 자기만의 보관함을 가질 수 있습니다. 보관함이 설정되어 있지 않으면 첫 노트 요청 때 물어보며, 메시지에 적힌 폴더 경로는 그대로 사용합니다.

그다음 내 말로 요청하면 됩니다. 예를 들어 *사워도우 스타터에 대한 노트 만들어 줘*, *내 Garden Plan 노트에 "6 ft 지지대 사기" 추가해 줘*, *Tomato Care와 Garden Plan 연결해 줘*, *내 노트에서 바질 검색해 줘*, *내 Garden Plan 노트 요약해 줘*, *그 답을 Obsidian 노트로 저장해 줘*. 또는 `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`를 쓰세요. 오늘의 데일리 노트도 됩니다.

- **실제 Obsidian Markdown**: YAML 프런트매터(`tags`, `created`), `# Title`, `##` 섹션, 콜아웃, `## Related` 아래의 `[[wikilinks]]`(연결할 때는 양방향). 링크는 실제로 있는 노트에만 만듭니다.
- **안전**: 모든 경로가 보관함 안에 머무는지 확인하고(`..` 금지, `.obsidian` 금지, 밖으로 나가는 링크 금지), 이름에서 Windows나 Obsidian 링크가 받아들이지 못하는 문자를 지우며, 이미 있는 노트(보관함 어디에든 같은 이름이 있는 노트)는 절대 대체하지 않습니다. 대신 내용을 덧붙일지, 둘 다 남길지(`Name 2`), 대체할지 묻습니다.
- **모든 모델**: 작은 로컬 모델은 도구를 호출하지 않아도 됩니다. 하네스가 요청을 알아채면 모델은 글만 쓰고(JSON 답변 하나), 앱이 노트를 만들어 저장합니다. 연결, 검색, 폴더 나열에는 모델이 전혀 필요 없습니다. 도구를 쓰는 클라우드 모델은 노트에 관한 메시지일 때만 `note_*` 도구와 짧은 가이드를 받습니다.
- **카드**: 결과마다 **Obsidian에서 열기**(`obsidian://` 링크)와 **폴더에서 보기**가 있는 카드가 표시됩니다.
- 코드: `lib/obsidian.js`(서버), `public/notes.js`(의도 규칙, 가이드, 카드), `public/notesflow.js`의 `autoNotes`, `skills/obsidian-notes/SKILL.md`.
- **비공개 폴더**: 이름이 **DO NOT READ**(또는 *Don't read*, *Never open*, *Do not touch* 등)인 보관함 폴더는 어떤 AI도 나열하거나, 검색하거나, 읽거나, 쓰지 않습니다.

<a id="project-notes-automatic"></a>

### 프로젝트 노트(자동)

보관함이 연결되어 있으면, 프로젝트에서 일하는 모든 AI가 그 프로젝트를 압니다. Jarvis가 슈트를 아는 것과 비슷합니다. 켤 것이 없습니다:

- **시작하기 전에** Comedy Harness가 보관함에서 프로젝트 폴더를 찾습니다. 작업 폴더(또는 노트에 적힌 프로젝트 위치 폴더)와 내가 알려 준 이름(*"Calcy라는 내 앱"*)으로 찾습니다. 폴더가 없거나 홈 폴더일 때는 메시지가 이름을 대거나(*"comedy harness 사이드바 고쳐 줘"*) 설명하는(*"FastAPI 도구 앱"*) 프로젝트도 확인합니다. 모델은 짧은 요약을 받습니다: 프로젝트가 무엇인지, **Working With Me** 노트의 규칙, 그리고 최근 작업.
- **도구를 쓴 작업이 끝날 때마다** 하네스가 그날의 **Log YYYY-MM-DD** 노트에 항목을 씁니다: 내가 요청한 것, 한 일, 바뀌거나 추가된 파일, 실행한 명령, 확인한 페이지를 모두 도구 로그에서 가져와 적습니다. 작업하면서 말한 규칙(*"UI는 항상 어둡게 유지해"*, *"jangan pakai emoji"*, *"테스트는 절대 건드리지 마"*)은 날짜와 함께 **Working With Me**에 들어가며, 규칙마다 한 번씩만, 그 작업을 한 모델들과 함께 기록됩니다.
- **아직 폴더가 없나요?** 첫 작업이 끝날 때 보관함에 이미 있는 다른 프로젝트 폴더 옆에(없으면 맨 위에) 만들어집니다. 이름은 내가 알려 준 이름, Comedy Harness에서의 프로젝트 이름이나 폴더 이름, 또는 요청한 것을 가장 쉽게 나타내는 이름을 따릅니다(계산기 앱이면 *Calculator Project*, 타이머 앱이면 *Timer Project*). 여기에 **`<Name> - Project Context`**(README와 첫 요청을 바탕으로 한 프로젝트 설명, 위치, 로그 링크)와 **Working With Me**가 생깁니다.
- **원하면 정리하세요.** 프로젝트 폴더에는 하위 폴더 `important`(먼저 읽을 것: 이 두 노트, 완료 목록, 내 규칙)와 `Logs`(기록)를 둘 수 있습니다. Comedy Harness는 두 곳에서 노트를 찾고, 중요한 노트가 어디 있는지 AI에게 알려 주며, 그날의 로그를 `Logs`에 씁니다.
- 이미 있는 노트(내가 썼든 다른 AI가 썼든)에는 내용을 덧붙이기만 하고 절대 다시 쓰지 않습니다. 앱에서 모든 모델과 모드로, 그리고 터미널 CLI에서도 작동합니다.
- 코드: `lib/projectnotes.js`(보관함 쪽), `public/projectnotes.js`(규칙, 이름, 로그 항목), `public/projectinfo.js`의 `loadProjectBrief` / `autoProjectLog`.

<a id="shortcuts"></a>

## 단축키

Ctrl+N 새 채팅 · Ctrl+K 검색 · Enter 보내기 · Shift+Enter 줄 바꿈 · Esc 중지 / 취소 · AI가 일하는 중에 Enter를 누르면 메시지가 전달되고, AI는 지금 단계를 마친 뒤 읽음 · 빈 입력란에서 ↑를 누르면 마지막으로 대기열에 넣은 메시지나 마지막으로 보낸 내용을 다시 가져옴 · Alt+Shift+F 집중 모드 · Alt+Shift+Z 되감기 · 채팅 제목이나 폴더 칩을 오른쪽 클릭: VS Code / Antigravity / Explorer에서 열기, 경로 복사 · Mac에서는 Ctrl 대신 ⌘, 뒤로와 앞으로는 ⌘[ 와 ⌘]

**마우스 없이:** Tab 한 번이면 채팅 목록에 들어가고, ↑와 ↓로 이동, Enter로 열기, F2로 이름 바꾸기, ←와 →로 프로젝트를 닫고 엽니다. 메뉴는 Enter로 열고 ↑ ↓나 첫 글자로 이동하며 Esc로 닫습니다. Tab은 팝업 안에 머물고, 닫으면 있던 자리로 돌아갑니다. “/”와 “@” 메뉴, 체스판(방향키와 Enter), diff의 줄(Enter로 댓글 추가)도 똑같이 쓸 수 있고 화면 낭독기가 읽어 줍니다. 소리와 동영상 플레이어에서 ←와 →는 5초씩 이동합니다.

---

← [설치와 시작](install.md) · [전체 페이지](README.md) · [에이전트와 모드](agents.md) →
