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

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 터미널 CLI와 명령

터미널 CLI, 앱과 터미널 채팅의 모든 슬래시 명령, 그리고 `!command`, 태그, 브랜치, 인계, 내보내기를 설명합니다.

**목차:** [터미널 CLI](#terminal-cli) · [슬래시 명령](#slash-commands) · [`!command`, 태그, 브랜치, 인계, 내보내기](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## 터미널 CLI

`comedy`는 터미널에서 쓰는 같은 에이전트이며, 이제 앱과 훨씬 비슷해졌습니다:

- 답변을 쓰는 대로 **스트리밍**합니다(먼저 "Thinking… 1.2k tokens"가 나옵니다). **Esc나 Ctrl+C로** 답변과 실행 중인 명령을 **멈춥니다**. 실행 중인 것이 없을 때 Ctrl+C를 두 번 누르면 종료됩니다.
- **앱과 같은 메시지 상자** (`lib/cli/messagebox.js`)가 깨끗한 화면 맨 아래에 있습니다. **Enter**로 보내고, **Shift+Enter**(또는 Ctrl+J, 또는 `\`와 Enter)로 줄을 바꾸며, 화살표 키로 글과 이전 메시지를 오갈 수 있습니다. `/`와 `@`는 메뉴를 열고, **Tab**은 회색 제안을 받아들입니다. 길게 붙여넣은 글은 짧은 표시 하나가 됩니다. **Ctrl+G**는 글을 편집기에서 열고, **Shift+Tab**은 모드를, **Alt+P**는 권한을 바꿉니다.
- **AI가 일하는 동안에도 쓸 수 있습니다:** 메시지는 지금 단계가 끝나면 읽히고, 답변은 상자 위에서 계속됩니다.
- **채팅은 앱과 같은 곳에 저장되므로**(`sessions/`) 앱의 사이드바에도 보이고, 어느 쪽에서든 이어서 할 수 있습니다. `comedy -c`는 폴더에서 가장 최근 채팅을 이어가고, `comedy --resume [id]`는 하나를 골라 이어가며, `comedy sessions`는 목록을 보여 주고, `/resume <id>`는 채팅을 전환합니다.
- 앱과 **같은 규칙, 메모리, 사용자 지침, 권한 규칙, 훅, Sandbox, 체크포인트**를 쓰고, 앱의 도구도 그대로 씁니다: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task`(도우미는 한 번에 하나씩 실행), 주사위, 동전 던지기, 계산기, Office 파일, Obsidian 노트.
- `comedy "why do the tests fail?"`는 질문하고 그 채팅에 남아 있습니다. `-p "<prompt>"`(또는 `run`)는 답하고 종료합니다. `echo "…" | comedy run -`은 파이프에서 프롬프트를 읽습니다. 스크립트용으로는 `--output-format json`(결과 객체 하나) 또는 `stream-json`(한 줄에 이벤트 하나)이 있고, 그 밖에 `--max-turns`, `--effort`, `--yes`(Turbo와 비슷하지만 다운로드는 여전히 물어봄), `--perm sandbox`, `--no-save`가 있습니다. 알 수 없는 옵션은 무시하지 않고 오류로 처리합니다.
- 저장해 둔 슬래시 프롬프트는 REPL에서도 작동하며(`/review the parser`), `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`도 쓸 수 있습니다.
- REPL의 새 기능: `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, 그리고 가이드 명령 `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. 셸에서는 `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`를 씁니다. GitHub, 환경, 미리 보기, 데스크톱 도구도 `run`과 REPL에서 작동합니다.
- 셸에서 쓸 수 있는 명령이 더 있습니다: `comedy trust [list|status|session|restrict|revoke] [path]`(어느 폴더가 자체 설정을 불러올 수 있는지), `comedy ci-init`(이슈와 풀 리퀘스트에서 `/comedy`를 쓰기 위한 GitHub 워크플로), `comedy sessions --archived`.
- 나만의 도우미 에이전트와 `isolation: "worktree"`는 CLI의 `delegate_task`에서도 작동합니다. `--title "<name>"`은 새 채팅의 이름을 정합니다.
- Anthropic과 Responses API가 이제 CLI에서도 작동합니다(한 답변의 도구 결과가 예전에는 별도 메시지로 돌아갔는데, Anthropic은 이를 거부합니다).
- **앱 창이 하는 일도**: `comedy settings`는 설정 창의 항목을 보여 주고 바꿉니다(`comedy settings style concise`, 채팅에서는 `/settings`). `comedy export-all`과 `comedy import-all <file>` (`--vault`를 붙이면 Obsidian 보관함의 노트도)은 모든 것을 다른 PC로 옮기고, `comedy storage [clean]`과 `comedy crash-log`는 버튼이 하는 일을 합니다. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>`, `comedy mcp add <name> <address>`는 사이드바와 **사용자 지정**에서 바꾸는 것을 바꿉니다. `/browser`는 페이지를 읽거나 웹을 검색하고, `/chess`는 내 모델과 둡니다. 터미널에서 시작한 게임을 앱에서 이어 갈 수 있고, 그 반대도 됩니다.
- **기다리는 동안 Block Cascade**: 답변이 작성되는 동안 Ctrl+T를 누르거나 `/block-cascade`를 입력하세요. 답변이 준비되거나 AI가 질문하면 게임이 멈추고, 답변 내용은 사라지지 않습니다. 창은 42열, 23줄이 필요합니다.
- `comedy upgrade`는 Comedy Harness 자체를 업데이트합니다(GitHub의 `main`이 더 새롭고 모두 통과일 때만이며, 소스 폴더는 `main`에 있고 커밋하지 않은 변경이 없어야 합니다). `comedy acp`는 IDE용 ACP 에이전트로 실행하고, `comedy setup-ide [--dry-run|--uninstall|--doctor]`는 내 PC의 IDE를 연결합니다. `/offline`은 인터넷이 없으면 작동하지 않는 것을 나열하며, 인터넷이 없으면 배너에 "offline"이라고 표시됩니다.
- **추론 추적**: `/trace`는 마지막 차례에 AI가 생각하고, 실행하고, 확인한 내용을 보여 줍니다. `/trace save [file]`와 `comedy run "…" --trace run.jsonl`은 이를 JSON Lines로 저장합니다.

<a id="slash-commands"></a>

## 슬래시 명령

모든 명령과 다른 이름, 어디에서 작동하는지(앱, 터미널, IDE)를 정리한 전체 표는 [슬래시 명령](commands.md)에서 볼 수 있습니다.

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, 그리고 `!command`([`!command`, 태그, 브랜치, 인계, 내보내기](#command-tags-branches-handoff-and-export) 참고)

앱에는 이런 명령도 있습니다:

- **환경과 설정**: `/env`(환경), `/doctor`(설정 점검), `/add-dir [path]`(이 채팅이 작업할 수 있는 다른 폴더. 경로를 생략하면 직접 고릅니다).
- **Git과 GitHub**: `/pr`(GitHub 창. `/pr 12`는 풀 리퀘스트 #12를 열고, `/pr issues|actions|repos`는 다른 탭을 엽니다), `/autofix-pr [number]`(이 브랜치의 풀 리퀘스트 또는 #number를 CI 자동 수정을 켠 채 지켜봄), `/branch`(파일 탭의 Git 상자. `/branch <name>`은 브랜치를 전환), `/diff`(파일 탭).
- **채팅**: `/fork`(이 채팅을 새 채팅으로 만듦), `/focus`(집중 모드 켜기/끄기), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]`(세션 루프), `/copy`(마지막 답변을 클립보드로), `/status`(모델, 모드와 권한, 폴더와 환경, 브랜치, PR 지켜보기, 루프), `/rename …`(`/title`과 같음), `/clear`(새 채팅, `/new`와 같음), `/reload-skills`(스킬과 사용자 지정을 다시 읽음).
- **가이드**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>`은 해당 가이드를 불러와 작업을 시작합니다. 메시지에 가이드 이름을 적거나 `@skill:code-review`를 써도 알아서 불러옵니다.

터미널 CLI의 채팅(REPL)에는 이런 명령도 있습니다: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy`(마지막 답변을 클립보드로) `/clear`, 그리고 새 가이드마다 하나씩 있는 명령 `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. 터미널 채팅에는 `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode`도 있습니다([`!command`, 태그, 브랜치, 인계, 내보내기](#command-tags-branches-handoff-and-export) 참고).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, 태그, 브랜치, 인계, 내보내기

앱과 터미널 채팅(REPL)에서 쓸 수 있으며, 서버의 경로 이름도 적어 두었습니다. 여기 있는 어느 것도 채팅이 저장되는 방식을 바꾸지 않습니다. 여전히 `sessions/`의 같은 파일입니다.

- **`!command`**는 모델 호출 없이 셸 명령을 직접 실행합니다: `!git status`. AI의 `run_command`와 같은 보호 장치(권한 프리셋, 차단 목록, 다운로드 가드의 사전 확인)를 거치고, 출력과 종료 코드를 보여 주며, AI의 다음 답변이 내가 본 것을 알 수 있도록 짧은 `[Shell] $ …` 메모(출력은 4,000자에서 잘림)를 채팅에 추가합니다. 앱에서는 메시지 상자에 `!git status`를 입력하면 출력이 채팅에 **셸** 카드(종료 코드, 시간)로 나타나며, 내 권한 설정에서 물어보는 명령은 평소처럼 먼저 승인을 받습니다(`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`**은 채팅에 태그를 붙입니다(`/tag -<name>`은 하나를 제거). **`/archive`**는 삭제하지 않고 채팅 목록에서 숨기고, **`/unarchive`**는 되돌리며, `comedy sessions --archived`는 숨긴 것들을 나열합니다. `POST /api/sessions/tag`, `POST /api/sessions/archive`, `POST /api/sessions/bulk`(`ids`, `action`: `archive`, `unarchive`, `delete`, `export`, `tag`)는 앱에서 같은 일을 하고, `GET /api/sessions?archived=1|0`은 목록을 거릅니다. 앱에서는 채팅을 오른쪽 클릭 → **보관** 또는 **태그…**(태그는 목록에 `#tag`로 표시됩니다), 채팅 목록 아래의 **보관된 채팅 보기**, 그리고 **채팅 여러 개 선택…**(제목이나 `#tag`로 거르기)으로 여러 채팅을 한꺼번에 보관, 태그, 내보내기, 삭제할 수 있습니다. `comedy sessions --all`(또는 `/sessions all`)은 최신 25개뿐 아니라 모든 채팅을 나열합니다.
- **브랜치.** `/edit <prompt>`는 마지막 메시지를 바꾸고 `/retry`는 마지막 답변을 다시 요청합니다. 이전 버전은 버려지지 않고 브랜치로 남습니다. `/tree`는 브랜치를 나열하고, `/tree <n>`은 하나로 전환하며, `/tree summarize <n>`은 모델이 브랜치를 요약하게 해서 그 요약을 지금 있는 브랜치로 가져옵니다(`public/sessiontree.js`). 앱에서는 `/tree`가 브랜치를 열어 **브랜치로 전환**과 **이 브랜치로 요약**을 제공하고, 편집과 다시 시도는 이전 버전을 브랜치로 남깁니다(메시지의 ‹ ›). 터미널에서 만든 브랜치가 있는 채팅은 현재 브랜치로 열리고 나머지는 그대로 남아 있습니다.
- **`/handoff <next goal>`**은 이 채팅에서 새 채팅을 시작합니다. 초점을 맞춘 초안(요청한 내용, 주요 결정, 건드린 파일, 실행한 명령, 실패한 단계, 어디까지 했는지, 그리고 모델이 켜져 있으면 짧은 모델 요약)이 표시되고, 내가 승인하면 옛 채팅과 연결된 새 채팅의 첫 메시지가 됩니다(`handoffFrom`). 앱에서는 초안이 편집용 창에 열리고 모델 요약이 함께 나오며(기본으로 켜져 있고, 체크를 풀면 모델 호출을 건너뜁니다), **새 채팅 시작**으로 보냅니다.
- **`/compact <focus>`**는 채팅을 접으면서 무엇을 남길지 알려 줍니다: `/compact keep the API decisions`. 앱과 CLI에서 쓸 수 있습니다.
- **내보내기.** `GET /api/export?format=json|html|md`(일부 채팅만 내보내려면 `&ids=<chat>,<chat>`, 먼저 비밀 정보와 개인 경로를 가리려면 `&sanitize=1`을 덧붙임)는 가져올 수 있는 JSON, 오프라인용 HTML 페이지 하나, 또는 Markdown을 만듭니다. 터미널에서는 `/export-html [file] [--sanitize]`가 현재 채팅을 그 HTML 페이지로 저장합니다(`lib/exporthtml.js`). 앱에서는 **⇅ 가져오기 / 내보내기 → 내보내기**에 **형식**(JSON, HTML, Markdown)과 **비밀 정보 및 개인 경로 가리기**(기본으로 체크됨)가 있고, `/export html redact`(또는 `md`, `json`)는 열려 있는 채팅에 대해 같은 일을 합니다. **가져오기**는 이 파일들을 모두 다시 읽어 옵니다: **⇅ 가져오기 / 내보내기 → 가져오기**, 터미널의 `/import <file>`, 또는 `comedy sessions import <file>`(`lib/chatimport.js`). 추론 추적(`.jsonl`)과 체스 대국(`.pgn`)도 됩니다. 채팅의 모든 내용은 JSON에만 있으며, 다른 파일에서는 그 파일이 보여 주는 내용이 돌아옵니다.

---

← [권한과 안전](permissions.md) · [전체 페이지](README.md) · [슬래시 명령](commands.md) →
