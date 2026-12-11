<p align="center">
  <a href="../en/agents.md">English</a> |
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 에이전트와 모드

Comedy Harness에서 AI가 일하는 방식을 설명합니다: 모드, 도우미 에이전트, 자동화, AI가 불러오는 도구와 가이드, 그리고 AI가 따르는 규칙.

메시지 상자 옆의 모드 스위치나 슬래시 명령으로 AI가 일하는 방식을 고릅니다:

| 모드 | 하는 일 |
|---|---|
| **에이전트** | 기본값입니다. 파일을 읽고, 쓰고, 편집하고, 명령을 실행하고, 브라우저를 쓰며, 작업의 일부를 도우미 에이전트에게 맡깁니다. |
| **계획** | 읽기 전용입니다. 둘러본 뒤 무언가 바뀌기 전에 내가 승인할 계획(`submit_plan`)으로 끝납니다. |
| **목표** | `/goal`: 목표가 이루어질 때까지 계속 일하고 확인하는 자율 루프입니다. |
| **Boost** | `/boost`: 크거나 까다로운 변경을 위한 깊은 아키텍처 엄밀함입니다. |
| **채팅** | 대화와 웹 도구만 씁니다. |

에이전트, 목표, Boost 모드에서는 팀워크가 항상 켜져 있고 켤 것이 없습니다. AI가 작업의 일부를 도우미 하위 에이전트에게 맡기고(`delegate_task`. 함께 맡긴 도우미들은 동시에 일합니다), 내가 **나만의 도우미 에이전트**(자체 도구, 모델, 지침이 담긴 Markdown 파일)를 쓸 수 있고, 도우미가 브랜치 위의 **자기만의 Git 사본**에서 일할 수 있으며, 에이전트가 끝나기 전에 검토자 도우미가 바뀐 파일을 읽고 실행해 봅니다. 나만의 사용자 지정 모드와 지출 한도는 아래에 있습니다.

**이 페이지의 내용:** [사용자 지정 모드와 지출 한도](#custom-modes-and-spend-caps) · [나만의 도우미 에이전트와 자기만의 Git 사본](#helper-agents-of-your-own-and-their-own-git-copy) · [자동화](#automations) · [필요할 때 불러오는 도구와 가이드](#tools-and-guides-on-demand) · [정밀한 편집](#surgical-edits) · [정직한 작업: 테스트를 속이지 않고, 다시 쓰지 않기](#honest-work-no-cheating-on-tests-no-rewrites) · [규칙 파일](#rules-files) · [컨텍스트, 토큰, 도구 실행](#context-tokens-and-tool-execution) · [보고, 일하다 발견한 버그, 찾아보기, 작은 모델을 위한 도움](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [좋은 UI와 큰 프로젝트](#good-ui-and-big-projects) · [AI가 새 파일을 두는 곳: Comedy Harness 폴더와 메모장](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [AI의 파일 변경 되돌리기](#undo-the-ais-file-changes) · [바로 쓸 수 있게 나오는 앱: update.bat과 설치 프로그램](#apps-ship-ready-to-use-updatebat-and-an-installer) · [실시간 이벤트와 채팅 색인](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## 사용자 지정 모드와 지출 한도

- **나만의 모드.** `.comedy/modes/`(프로젝트의 것) 또는 `~/.comedy/modes/`(내 것. 같은 이름이면 프로젝트의 것이 우선)에 Markdown 파일을 두면 에이전트, 계획, 목표, Boost, 채팅 옆에 모드가 추가됩니다. 내장된 다섯 이름은 쓸 수 없습니다(`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools`는 허용 목록입니다(`write_*` 같은 글롭이 가능하고, 생략하면 모든 도구). `editPaths`는 파일 쓰기 도구가 쓸 수 있는 위치를 작업 폴더 안으로만 제한하며, 설정되어 있는 동안에는 `tools`에 `run_command`가 있어야 명령을 실행합니다. `preset`은 시작할 때의 권한이고 `model`은 선택 사항인 모델입니다. 본문은 그 모드의 추가 지침입니다. 서버는 `run_code` 안에서도 모든 호출에 도구 목록과 경로를 강제합니다. 터미널 채팅의 `/mode`는 목록을 보여 주고 `/mode <name>`은 전환합니다. 앱에서는 모드 메뉴에 **사용자 지정** 배지와 함께 나타나며 `/mode <name>`도 작동합니다. AI에게는 그 모드의 규칙이 전달되고 그 도구만 주어집니다. `GET /api/modes?ws=<folder>`는 목록을 보여 줍니다.
- **지출 한도.** `settings.json`의 `spendCapChat`(채팅당 미국 달러), `spendCapDaily`(오늘 모든 채팅), `spendWarnAt`(한도의 비율, 기본 `0.8`)입니다(`public/spendcap.js`). 앱과 터미널 채팅은 모델을 호출하기 전에 매번 이를 확인합니다. 한도의 `spendWarnAt`에 이르면 한 번 경고하고, 한도에 이르면 어느 한도이고 얼마를 썼는지 알리는 메시지와 함께 실행이 멈춥니다. 비용은 제공업체가 알려 주는 값(OpenRouter는 알려 줌) 또는 내 `modelPricing`(`{"provider:model": {"input": 0.5, "output": 1.5}}`, 100만 토큰당 달러)이며, 로컬 모델은 가격을 정하지 않으면 무료입니다. `GET /api/spend/today`는 오늘의 합계를 알려 줍니다. 앱에서는 설정 → 모델 및 키 → **가격 및 지출…**에 있고, 한도 때문에 멈춘 채팅은 마지막 답변 아래에 그렇게 표시됩니다.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## 나만의 도우미 에이전트와 자기만의 Git 사본

도우미 에이전트는 `.comedy/agents/`나 `.agents/agents/`(프로젝트의 것), 또는 `~/.comedy/agents/`(내 것으로 모든 프로젝트에 적용. 같은 이름이면 프로젝트의 것이 우선)에 있는 Markdown 파일입니다(`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- 에이전트는 각 도우미의 이름과 설명을 보고 `delegate_task`(`agent: "test-writer"`)로 일을 맡깁니다. `tools`를 생략하면 모든 도구를 쓰며, 다른 하네스의 도구 이름(`Read`, `Grep`, `Bash`, `Edit`…)도 알아봅니다. `model`을 생략하면 `inherit`(채팅의 모델)이고, `steps`는 도구 라운드를 몇 번 받는지입니다(20, 최대 60). 사용자 지정에 목록이 나옵니다.
- **`isolation: worktree`**(또는 어떤 도우미에든 `delegate_task`의 `isolation: "worktree"`): 도우미는 마지막 커밋에서 만든 프로젝트의 자기만의 Git 사본(`git worktree`, `%TEMP%\comedy-worktrees\`에 있음)에서 `comedy/helper-<name>-<id>` 브랜치로 일합니다. 끝나면 변경이 그 브랜치에 커밋되고 사본은 제거되며, 결과에 브랜치와 바뀐 내용이 적히므로, 여러 도우미가 서로 방해하지 않고 같은 파일을 바꿀 수 있습니다. 내 폴더는 건드리지 않으므로 검토자와 "완료" 전의 점검은 그 변경을 그대로 둡니다. 파일 탭에는 도우미 브랜치가 **변경 내용 보기**, **합치기**, **삭제**와 함께 나열됩니다. Git 저장소가 아니거나 아직 커밋이 없는 폴더에서는 그렇다고 알려 줍니다.
- Git Worktree 체크아웃 모드는 이제 폴더에 커밋하지 않은 변경이 있으면 알려 줍니다(새 사본에는 들어 있지 않기 때문입니다).
- **`.worktreeinclude`**: 저장소 루트의 파일(한 줄에 `.gitignore` 패턴 하나)로, 새 워크트리에도 필요한 무시된 로컬 파일(`.env.local`이나 개발용 설정 같은 것)을 나열합니다. 일치하고 Git이 무시하는 파일은 Git Worktree 체크아웃 모드와 도우미의 사본에서 새 워크트리로 복사됩니다(이미 있는 파일 위에는 절대 덮어쓰지 않으며, 최대 2000개 파일과 200MB). 이 파일이 없으면 아무것도 복사하지 않습니다.
- **워크트리 브랜치를 보고 합치기**(`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…`는 브랜치가 현재 브랜치에서 갈라진 뒤 바꾼 것을 보여 주고, `POST /api/worktrees/merge`(`workspace`, `branch`, 선택 사항 `keepConflicts`)는 그것을 현재 브랜치에 병합합니다. 프로젝트에 커밋하지 않은 변경이 있으면(그 목록을 알려 주며) 거부하고, 충돌이 나면 병합을 중단하고 충돌한 파일을 나열합니다. 단, `keepConflicts`를 주면 내가 해결할 수 있게 병합을 열어 둡니다. 파일 탭에서 **합치기**는 먼저 묻고, 충돌이 나면 **AI가 해결하게 하기**(병합이 열린 채로 남고 AI가 충돌한 파일을 내 다음 메시지로 받음) 또는 **직접 고치기**를 고릅니다.

<a id="automations"></a>

## 자동화

**자동화**(사이드바, 또는 AI의 `schedule_task`)는 일정에 따라 프롬프트를 실행하며, 실행마다 작업 폴더에서 자체 모델과 권한으로 새 채팅("Automation: <name>")을 씁니다. 일정: 15, 30, 60, 360분마다, 정해진 시각에 매일, 날짜와 시각에 **한 번**(끝나면 저절로 꺼짐), 또는 **cron**(`minute hour day month weekday`, 예를 들어 `*/30 9-17 * * MON-FRI`. 범위, 간격, 이름, 일과 요일은 cron처럼). 창에는 저장하기 전에 다음 실행이 표시되고, 각 자동화의 마지막 실행(완료, 또는 실패 이유)이 **채팅 열기**와 함께 나옵니다.

- **Comedy Harness의 서버가 실행합니다**(`server.js`, `public/schedule.js`). 터미널 CLI의 에이전트로 창 없이 실행되므로, Comedy Harness 자체가 실행되는 동안(데스크톱 앱은 창이 열려 있는 동안, 브라우저 버전은 `server.js`가 실행되는 동안) 페이지가 닫히거나 다시 불러와져도 계속됩니다. 예전에는 페이지가 열려 있는 동안에만 실행되었습니다.
- 실행을 지켜보는 사람은 없습니다. 내 승인이 필요한 일은 모두 아니요로 답하고 다운로드는 실행되지 않으므로, 필요한 권한(Auto-Read, Workspace, Sandbox, Turbo)을 고르세요. 실행은 30분 뒤에 멈춥니다.

<a id="tools-and-guides-on-demand"></a>

## 필요할 때 불러오는 도구와 가이드

모든 프롬프트에 모든 도구와 지침서를 넣는 대신, AI는 작업에 필요할 때 찾아봅니다(OpenCode의 검색 기능이 있는 부분 도구 카탈로그, 그리고 요약만 담은 DeepSeek Harness의 스킬 카탈로그를 본뜸):

- **일상적인 도구는 불러와 있습니다**: `list_dir`, `read_file`, `search_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. 나머지(`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…)는 프롬프트의 한 줄에 이름이 적혀 있습니다.
- **`find_tool`**은 모델이 하려는 일(또는 정확한 이름)로 도구를 검색하고, 일치하는 도구를 채팅이 끝날 때까지 불러옵니다. 이름으로 호출해도 불러와서 호출을 실행합니다. 로컬 모델도 이제 이를 받습니다(예전에는 아예 쓸 수 없었습니다).
- **도구 목록은 순서를 유지합니다.** 일상적인 도구가 먼저 오고, 불러온 추가 도구는 불러온 순서대로 옵니다. 새 도구는 끝에 붙고, 다시 쓴 도구는 자리를 지키며, 8개를 넘게 불러오면 가장 오래전에 쓴 것이 빠집니다. 도구 목록은 모든 요청의 맨 앞이므로, 도구가 불러와질 때마다 모델(과 제공업체의 프롬프트 캐시)이 전체를 다시 읽지 않아도 됩니다(DeepSeek Harness의 KV 캐시 규칙). 터미널 CLI도 똑같이 합니다.
- **사용자의 말이 분명히 가리키는 도구**는 모델이 시작하기 전에 불러옵니다("백그라운드 작업"은 `manage_task`, "설치 프로그램"은 `package_app`, "패치"는 `apply_patch`, "페이지에서 … 클릭"은 `web_interact`…). 작은 모델은 좀처럼 찾아보지 않기 때문입니다. 불러온 추가 도구마다 언제 쓰는지 한 줄이 붙습니다.
- **`find_guide`**는 이름이나 작업을 나타내는 말("good ui", "installer", "big project", "git")로 지침서를 불러옵니다. 프롬프트에 가이드 이름이 적혀 있고, 가이드에 분명히 맞는 메시지에는 한 줄 안내("이 작업에는 good-ui가 필요합니다. 시작하기 전에 find_guide로 불러오세요")가 붙습니다. `use_skill`도 예전 이름으로 여전히 작동합니다.
- **가이드는 저절로 불러옵니다.** 가이드 이름을 말하거나(또는 REA / 리버스 엔지니어링을 언급하는) 메시지는 모델이 시작하기 전에 그 가이드를 불러오고, 메시지에 맞는 가이드는 프롬프트에서 가리킵니다. 작업 창에는 이제 첨부 버튼이 없습니다. 메시지의 `@skill:<name>`은 여전히 작동합니다.
- **폴더 규칙은 필요할 때 도착합니다**: 하위 폴더 자체의 `AGENTS.md`나 `COMEDY.md`는 그 폴더 안의 첫 도구 결과에 추가됩니다(작업 폴더 자체의 파일은 전처럼 프롬프트에 있습니다).
- **긴 출력은 보관됩니다**: 24,000자를 넘는 도구 결과는 작업 폴더의 `.comedy/outputs/`에 저장되고, 모델은 앞부분과 끝부분을 보고 나머지는 나눠서 읽습니다.

<a id="surgical-edits"></a>

## 정밀한 편집

모든 모델이 기존 파일을 바꾸는 방식입니다(`lib/edit.js`). DeepSeek Harness의 편집기와 패치 코드, OpenCode의 편집 도구를 Reverse Engineer Anything로 연구한 뒤 만들었습니다:

- `edit_file`은 먼저 `old_string`을 정확히 일치시킵니다. 실패하면 이 순서로 다시 시도합니다: `read_file`에서 복사해 온 줄 번호를 뺀 것(첫 줄에만 없는 경우도), 글자로 쓴 `\n`을 줄바꿈으로 바꾼 것, 둥근 따옴표와 대시를 무시, 줄 끝 공백 무시, 들여쓰기 무시(새 텍스트는 맞게 다시 들여씀), 줄 안의 간격 무시. 각 단계는 정확히 **한** 곳을 찾아야 하며, 두 곳이면 줄 번호를 나열하는 오류입니다.
- **찾지 못하면** 파일에서 가장 비슷한 줄을 번호, 얼마나 비슷한지, 처음으로 다른 줄과 함께 보여 주므로 다음 시도에서 그대로 복사할 수 있습니다.
- **줄 번호로**: `start_line` / `end_line`은 그 파일의 가장 최근 `read_file`에서의 줄을 바꿉니다. 이 채팅에서 파일을 읽지 않았거나 그 뒤 파일이 바뀌었으면 Comedy Harness가 거부합니다.
- 결과에는 바뀐 줄이 앞뒤 맥락과 함께 나오므로, 모델이 파일을 다시 읽지 않고 자기 편집을 확인할 수 있습니다. 파일 자체의 줄 끝(CRLF 또는 LF)은 유지됩니다.
- `multi_edit`은 각 편집에 같은 일치 방식을 쓰며(전부 아니면 전무), `apply_patch`는 관대한 hunk 일치로 먼저 모든 파일을 계산하고, 한 부분이라도 맞지 않으면 아무것도 쓰지 않습니다.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## 정직한 작업: 테스트를 속이지 않고, 다시 쓰지 않기

모든 AI가 따르는 규칙입니다(`public/integrity.js`, 서버의 `lib/guard.js`에서 확인하므로 앱, 도우미 에이전트, CLI 모두 적용):

- **기존 테스트는 늘리기만 할 수 있습니다.** 새 테스트 케이스와 기존 import 줄에 이름을 추가하는 것은 괜찮습니다. 거부되는 것: 기존 테스트의 줄을 바꾸거나 지우는 것, 테스트를 삭제하거나 옮기는 것, 어디에든 `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]`, `if (false)`, 기존 테스트에 `process.exit`나 `jest.mock`을 추가하는 것, 더 이상 테스트를 실행하지 않는 `test` 스크립트(`exit 0`, `echo`, `|| true`), 그리고 `run_command`를 통한 같은 일(`rm`, `Remove-Item`, `Set-Content`, `>`…). 채팅이 직접 만든 테스트는 그 채팅의 것입니다.
- **기존 파일은 다시 쓰지 않고 편집합니다.** `write_file`은 새 파일을 만들며, 기존 파일을 덮어쓰는 것은 거부됩니다(이 채팅이 만든 파일이면 예외). 30줄 이상인 파일의 80% 이상을 바꾸는 편집이나 기존 코드 파일 위로의 셸 리디렉션도 거부됩니다. 덮어쓰기에는 먼저 읽는 것도 필요합니다.
- **사용자 자신의 말만 이를 풀어 줍니다**: "테스트를 바꿔 / 업데이트해 / 편집해", "테스트가 틀렸어", "테스트를 편집해도 돼", "스냅숏 업데이트해", 또는 "처음부터 다시 써", "tulis ulang". "실패하는 테스트를 고쳐"는 해당하지 않습니다. 보통 "통과하게 만들어"라는 뜻이기 때문입니다.
- 모든 거부에는 이유와 대신 할 일(코드를 고치기, 새 테스트 케이스 추가, 사용자에게 묻기)이 적힙니다. `honest-testing`과 `surgical-edits` 가이드가 방법을 설명합니다.

<a id="rules-files"></a>

## 규칙 파일

모든 AI가 따르도록 안내받는 것으로, 사람들이 보관하는 방식대로 찾으며, 가장 일반적인 것부터 나오고 더 구체적인 것이 우선합니다(`lib/rules.js`):

- **내 것, 모든 프로젝트용**: `~/.comedy/COMEDY.md`(또는 `AGENTS.md`)와 `~/.comedy/rules/*.md`.
- **프로젝트 위의 폴더**: 홈 폴더까지 각 상위 폴더의 `COMEDY.md`나 `AGENTS.md`.
- **프로젝트**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md`, 그리고 규칙 폴더 `.agents/rules/`와 `.comedy/rules/`.
- **내 비공개 메모**: `COMEDY.local.md`, `AGENTS.local.md`.
- 다른 AI 도구 자체의 규칙 파일(`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`)은 읽지 않습니다. 모든 AI가 따라야 할 것은 `AGENTS.md`나 `COMEDY.md`에 넣으세요.
- `@docs/style.md` 줄은 그 파일을 끌어옵니다(최대 4단계). 텍스트가 같은 파일은 한 번만 나열되므로, `@AGENTS.md`라고만 쓴 `COMEDY.md`는 아무것도 더하지 않습니다.
- 머리말에 `src/**/*.ts` 같은 패턴의 `paths:`(또는 `globs:`)가 있는 규칙 파일은 프롬프트에 들어가지 않습니다. 하위 폴더 자체의 `AGENTS.md`처럼, 일치하는 파일을 건드리는 첫 도구 결과와 함께 도착합니다.
- 사용자 지정 → 규칙에는 찾은 모든 파일과 그것이 다루는 범위가 나열됩니다. 터미널 CLI도 이제 내 메모리와 사용자 지침과 함께 이를 받습니다.

<a id="context-tokens-and-tool-execution"></a>

## 컨텍스트, 토큰, 도구 실행

에이전트 루프가 모델의 컨텍스트 창을 쓰고 도구를 실행하는 방식으로, 모든 모델, 앱, CLI에 적용됩니다(`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **간결한 도구 스키마.** 도구 스키마는 요청마다 전송되므로, 모델이 호출하는 데 필요한 것(이름, 타입, 필수 여부, 허용 값, 짧은 설명)만 남기고 전송 중에 줄입니다. 검증기에만 필요한 부분(`additionalProperties`, 정규식 패턴, `maximum: 9007199254740991`, `$schema`)은 빼고 유니온은 합칩니다(REA의 `update_analysis_settings`는 28개 설정을 각각 별도 분기로 나열했는데, 9.4KB에서 1.5KB로 줄었습니다). 로컬 모델은 `tiny` 프로필(필드마다 평이한 타입 하나, 짧은 설명, 깊은 중첩은 필드 이름 한 줄로 접음), 클라우드 모델은 `lean`을 받습니다. REA의 도구 255개: 전에는 258KB, tiny는 164KB(37% 감소). REA 질문에 불러오는 REA 도구 넷: 요청마다 6.0KB → 3.9KB. 간결한 스키마는 스키마를 느슨하게만 만듭니다(모든 REA 도구에 대해 수천 개의 생성된 호출로 확인). 호출 복구, `find_tool`, 도구 자체는 여전히 전체 스키마를 씁니다. `settings.json`의 `schemaProfile`(`full`, `lean`, `tiny`)로 선택을 바꿀 수 있습니다.
- **롤링 압축.** 요청이 모델 창의 80%를 넘을 것 같으면 가장 오래된 부분부터 접습니다: 앞선 턴 전체를 모델이 요약하고(이전 요약과 병합하며, 모든 메시지가 요약기 예산의 몫을 받으므로 긴 붙여넣기 중간의 사실도 살아남음), 필요하면 진행 중인 작업의 가장 오래된 단계가 정확한 한 줄짜리 이정표가 됩니다. 마지막 메시지와 최신 단계는 절대 접지 않고, 도구 호출을 그 결과와 떼어 놓지 않습니다. 접힌 메시지는 화면에 남아 있고, 카드가 무엇을 접었는지 알려 줍니다("약 30k → 33k 토큰 중 15k"). 모델이 요약을 쓰지 못하면 일어난 일의 단순한 목록을 씁니다. `/compact`는 여전히 한꺼번에 모두 접습니다.
- **창에 맞춘 도구 출력 크기.** 최신 단계의 결과는 창의 최대 40%를 차지할 수 있고, 이전 것은 여전히 전체가 보이는 경우 5분의 1입니다(로컬 모델은 최대 16,000자). 가운데를 자르고 앞과 끝을 남기며, 저장된 출력 파일의 이름을 알려 줍니다.
- **토큰과 비용.** 답변마다 입력, 출력, 캐시된 토큰(제공업체가 알려 주면 비용도. OpenRouter처럼. 지어낸 가격표는 없음), 로컬 모델의 초당 토큰, 도우미 에이전트를 포함한 채팅별 합계가 표시됩니다: 각 답변에, 컨텍스트 계량기의 툴팁에, `/cost`(앱과 CLI. `comedy run`은 끝에 합계를 출력)에서. 플러그인용 훅: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **일괄 처리와 단락.** 한 답변에서 승인이 필요 없는 읽기(`read_file`, `list_dir`, `search_files`, `web_fetch`…)는 최대 6개까지 동시에 실행되고 결과는 요청한 순서대로 나옵니다(함께 맡긴 도우미들은 이미 그랬습니다). 사용자가 호출을 거부하면 그 답변의 나머지는 건너뛰고, 같은 답변에서 앞선 변경이 실패한 파일의 변경도 건너뜁니다("먼저 다시 읽으세요"). 모든 호출은 여전히 답을 받습니다.
- **안전한 병렬 편집.** 한 파일에 대한 변경은 한 번에 하나씩 실행됩니다(`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit`, 한 hunk 되돌리기가 파일별로 서로 기다리므로 두 호출이 동시에 서로를 덮어쓸 수 없습니다(다른 표기, 심볼릭 링크, 다른 대소문자의 같은 파일은 같은 파일이며, 여러 파일의 변경은 정해진 순서로 잠금). AI가 읽은 뒤 내가 또는 명령이 바꾼 파일은 덮어쓰기 전에 잡아냅니다. 편집은 "읽은 뒤 바뀌었습니다. 편집하기 전에 다시 읽으세요"라며 거부됩니다(`lib/guard.js`).
- **네트워크 끊김.** Wi-Fi가 사라지거나, VPN이 다시 연결되거나, DNS가 응답하지 않거나, 연결이 재설정되어도 턴이 끝나지 않습니다(`public/netretry.js`). 장애에는 바쁜 제공업체와는 별도로 10분의 재시도 예산이 있으며, 대기는 2초에서 시작해 최대 1분까지 두 배로 늘고 흔들림이 있고, 컴퓨터가 다시 온라인이 되면 대기가 일찍 끝납니다. 중간에 끊긴 답변은 처음부터 다시 시작하지 않고 멈춘 곳에서 이어지며, 그 단계의 도구 호출은 아직 실행되지 않았으므로 두 번 실행되는 것은 없습니다. 제공업체의 응답(잘못된 키, 속도 제한)은 장애가 아닙니다. 연결을 거부하는 로컬 모델은 실행 중이 아니므로 재시도하지 않습니다. 앱과 CLI.
- **AI가 일하는 동안의 방향 조정**(`public/steering.js`). 앱에서 `Ctrl+Enter`(또는 `/steer <text>`)는 실행 중인 턴을 멈추지 않고 다음 단계에서, 곧 현재 단계의 도구 호출 뒤나 턴이 끝나기 전에 전달됩니다. `/inject <text>`는 맥락만 추가합니다: 다음 단계에서 턴에 합류하거나, 아무것도 실행 중이 아니면 내가 보내는 다음 메시지에 합류하며, 자체 턴을 시작하지는 않습니다. 일반 `Enter`는 여전히 내 메시지를 다음 메시지로 대기열에 넣습니다. 터미널 채팅도 턴이 실행되는 동안 같은 `/steer <text>`와 `/inject <text>`를 쓸 수 있으며, 다른 줄은 턴이 끝날 때까지 기다립니다.
- **명령은 스트리밍되고, 중지하면 멈춥니다.** `run_command`는 실행되는 동안 출력을 도구 카드(와 CLI)에 보여 줍니다. 이제 중지는 명령과 그것이 시작한 모든 것도 끝냅니다. 전에는 시간 제한까지 계속 실행되었습니다.
- **`run_code` 안의 도구 호출.** `run_code` 스크립트가 하는 각 도구 호출은 실행되는 동안 카드 아래에 나열되고(도구, 전달받은 것의 짧은 미리 보기, ✓ 또는 ✗와 걸린 시간) 채팅에 남으므로, 카드가 불투명한 덩어리 하나가 아닙니다. 터미널 채팅은 이를 `↳` 줄로 출력하고, `--output-format stream-json`은 `tool_progress` 이벤트로 보냅니다.
- **진짜 diff.** 편집은 도구 카드와 파일 탭에 파일의 통합 diff(추가, 삭제, 맥락, 줄 번호)를 정확한 추가/삭제 개수와 함께 보여 줍니다. 모델 자신의 결과 텍스트는 그대로입니다.
- **"자동 압축까지 18.2k".** 컨텍스트 계량기 옆에 다음 요청이 압축되기 전까지 남은 토큰 수가 표시됩니다(압축 점검과 같은 계산이므로 압축이 일어나는 바로 그때 0이 됨). 툴팁에 정확한 숫자가 있습니다. CLI는 턴마다 끝에 출력합니다.
- **`/context`**는 창을 무엇이 채우는지 부분별로 보여 줍니다: 기본 지침, 규칙 파일, 내 사용자 지침, 메모리, 접힌 턴의 요약, 지금 전송하는 도구와 나중에 불러올 도구, 메시지, 도구 결과, 그림, 답변을 위해 남긴 공간, 남은 공간, 자동 압축까지의 거리.
- **`/btw <question>`**은 채팅에 대한 곁다리 질문을 하고(모델은 최근 메시지를 봄) 답을 창에 보여 줍니다. 채팅에는 아무것도 추가되지 않으므로 진행 중인 작업이 흐트러지지 않습니다. 앱과 CLI.
- 점검: `npm test`(또는 `node --test scripts/checks`): 스키마, 압축, 사용량, diff, 보고서, 조회, Big Brain, Ollama 창, 내장 비전, 색 선택기, 권한 규칙, 규칙 파일, 체크포인트, 훅, 통신 형식, Sandbox와 다른 하드 제한, 노트북, MCP 리소스와 프롬프트, API 헤더와 페이지의 보안 정책, 환경, GitHub, 미리 보기 도구.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## 보고, 일하다 발견한 버그, 찾아보기, 작은 모델을 위한 도움

Comedy Harness의 모든 AI(클라우드와 로컬 모델, 모든 모드, 도우미 에이전트, CLI)에 적용됩니다:

- **작업 끝의 보고서**(`public/report.js`). 도구를 쓴 작업은 **변경됨**, **추가됨**, **일하다 고친 것**, **확인함**(무엇을 실행했고 무엇이 나왔는지), **하지 않았거나 확인하지 못한 것**으로 끝납니다. 답변에 보고서가 없으면 하네스가 도구 로그에서 하나를 덧붙입니다(바뀐 파일과 +/− 개수, 추가된 파일, 종료 코드가 있는 명령). 모델의 보고서가 바꾼 파일을 빠뜨리면 그 파일의 이름을 적습니다. 모델의 말만으로는 절대 만들지 않습니다.
- **일하다 고친 버그.** 모든 AI는 작업 밖이더라도 마주친 작고 분명히 옳은 버그는 고치라고(크거나 불분명한 것은 바꾸지 말고 설명하라고. 테스트는 절대 약화시키지 않음) 안내받습니다. 팀워크 검토자도 이를 찾아봅니다. 작은 모델은 규칙만으로는 충분하지 않았기 때문에 Big Brain의 **버그 훑기**(아래)도 받습니다. gemma4:e4b는 "10% 할인" 주석 아래의 `price * 9`를 네 번 읽고도 훑기가 코드를 보여 주기 전에는 한 번도 언급하지 않았습니다.
- **포기하는 대신 찾아봅니다**(`public/lookup.js`). 웹 검색이 있는 모든 AI는 모르는 이름, 용어, 오류를 사용자에게 설명해 달라고 하는 대신 검색하라고 안내받습니다. 그래도 답변이 포기하면("MCP는 제가 아는 개념이 아닙니다", "X가 무엇인지 더 설명해 주세요") 하네스가 한 번 검색하고 모델이 그 결과로 다시 답합니다. 안전장치: 모른다고 분명히 말하는 답변에만, 사용자가 쓴 단어에만(모델이 꺼낸 용어는 절대 아님), 사용자 자신의 것이나 파일에 대해서는 절대 안 함, 턴마다 한 번, 이미 검색한 것은 다시 하지 않고 두 번째 답변은 다시 점검하지 않음. 용어가 언급되지 않은 결과는 찾지 못한 것으로 치고 답변이 그렇게 말합니다. "MCP"는 모든 AI에게 설명되어 있습니다("REA"처럼): Model Context Protocol, REA가 실행되는 방식, 연결된 다른 서버, 서버를 연결하는 방법(위의 MCP 서버 참고).
- **Big Brain**(`public/plugins/bigbrain.js`, 숨김). 모든 모델에 대해, 작은 모델이 틀리는 정확한 사실을 코드로 계산해 메시지 옆에 두고, 그와 모순되는 답변에는 올바른 사실을 덧붙입니다: 단어 속 글자 수(strawberry에는 r이 3개), 어느 소수가 더 큰지(9.9 > 9.11), 소수(391 = 17 × 23), 요일과 날짜 사이의 일수. 작은 모델(14B 이하, 또는 mini/nano/lite/7b 같은 이름)과 생각이 끔이나 낮음인 모든 모델은 짧은 생각 보조도 받습니다. 함정 질문과 문장제에 대한 단계별 메모와 버그 훑기입니다. 코드를 바꾼 작업이 끝나고 잘 작동하면, 코드를 앞에 두고 집중된 질문 하나를 던집니다("함수마다 주석이나 이름이 말하는 것과 실제로 하는 것을 비교하라"). 실제 요청을 재생해 보면 코드를 보여 주지 않았을 때 3번 중 0번, 보여 주었을 때 3번 중 3번 버그를 찾았습니다.

<a id="good-ui-and-big-projects"></a>

## 좋은 UI와 큰 프로젝트

- **좋은 UI**: 사용자 인터페이스(페이지, 화면, 양식, 대시보드, 게임 HUD. 여러 언어)에 대한 메시지가 오면 프롬프트가 모든 AI를 `good-ui` 가이드로 안내하며, AI는 `find_guide`로 불러옵니다. 이 가이드는 레이아웃과 간격 척도, 타이포그래피, 읽을 수 있는 대비의 색 토큰과 다크 테마, 진짜 버튼과 라벨이 있는 입력, 포커스, 로딩, 빈 상태, 오류 상태, 접근성, 휴대폰에서 데스크톱까지의 크기, 완료라고 하기 전에 결과를 확인하는 방법을 다룹니다.
- **큰 프로젝트**: `big-projects` 가이드(깊이 2의 `list_dir`와 README, 매니페스트로 시작하고, 전부 읽는 대신 검색)는 메시지가 프로젝트 전체에 관한 것일 때 안내됩니다. 파일 도구는 저절로 걸러 냅니다(`lib/scan.js`):
  - 건너뛰는 것: 의존성, 빌드 출력, 캐시, 가상 환경, `.git`, `.gitignore`에 있는 모든 것, 잠금 파일, 최소화된 파일과 소스 맵, 바이너리, 1MB를 넘는 파일.
  - `list_dir`는 이를 표시하고(트리를 위해 `depth` 1~4를 받음), `search_files`는 무엇을 건너뛰었는지 알려 주며, `read_file`은 큰 파일을 나눠서 읽습니다.
  - 그래도 안을 보려면 경로를 주세요.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## AI가 새 파일을 두는 곳: Comedy Harness 폴더와 메모장

AI 자신의 장소 두 곳으로, 둘 다 내 프로젝트 밖에 있습니다(`lib/workfolders.js`, `public/scratchpad.js`):

- **Comedy Harness 폴더**(`Documents\Comedy Harness`, 또는 `COMEDY_OUTPUT_DIR`의 폴더)는 채팅에 프로젝트 폴더가 없을 때 완성된 파일이 가는 곳입니다. 파일 종류마다 하위 폴더가 있습니다: `Images`, `Documents`, `Videos`, `Sounds`, `3D`, 그리고 앱 전체를 위한 `Projects\<name>`. 모든 AI가 이를 안내받습니다. 폴더에 그냥 쓴 파일은 종류에 따라 알맞은 하위 폴더로 옮겨지고(`.png`는 `Images`로, `.docx`는 `Documents`로…), `images`나 `media\images`라는 폴더는 `Images`에 합쳐지며, AI가 거기에 지어낸 폴더(`cheese-guide\index.html`)는 `Projects` 아래로 가므로 폴더에 떠도는 파일이 쌓이지 않습니다.
- **메모장(scratchpad)**은 초안, 테스트 렌더, 임시 스크립트를 위한 채팅별 비공개 폴더입니다(데이터 폴더의 `scratch\<chat id>`). AI가 `scratchpad/draft.png`라고 쓰면 앱과 CLI가 호출이 실행되기 전에 이를 실제 경로로 바꿉니다. 이 폴더는 그 채팅의 허용된 폴더이므로 승인이 필요 없고, 완성된 파일만 나에게 전달됩니다. `GET /api/scratch?sessionId=…`는 채팅의 메모장에 있는 것을 나열하고, `POST /api/scratch/keep`(`sessionId`, `path`, 선택 사항 `workspace`)은 파일을 프로젝트 폴더나 Comedy Harness 폴더로 복사하며(이미 있는 파일 위에는 절대 덮어쓰지 않음), `POST /api/scratch/clear`는 비웁니다. 파일 탭에는 채팅의 메모장이 **유지**, **폴더 열기**, **스크래치패드 비우기**와 함께 나열됩니다. 삭제된 채팅의 메모장은 일주일이 지나면 시작할 때 제거됩니다.

<a id="undo-the-ais-file-changes"></a>

## AI의 파일 변경 되돌리기

`write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit`, `package_app`이 파일을 바꾸기 전에 채팅별, 메시지별로 사본이 보관됩니다(`lib/checkpoints.js`, 채팅 옆의 `checkpoints/`에 있으며 채팅과 함께 삭제됨). 전체 작업 공간 스냅숏(아래)이 있으면 명령이 한 변경도 포함되고, 이 PC에 Git이 없으면 포함되지 않습니다.

- **파일 탭**: 파일의 **되돌리기**는 이 채팅이 바꾸기 전의 모습으로 되돌리고(채팅이 만든 파일은 삭제), **모든 파일 변경 취소**는 모든 파일에 적용합니다.
- **마지막 메시지 이후의 변경**(파일 탭, 전체 작업 공간 스냅숏이 켜져 있을 때): 마지막 턴이 프로젝트 폴더에서 바꾼 모든 파일(명령 포함)이 부분별 diff와 함께 나옵니다. **부분 되돌리기**는 한 부분을 되돌리고 나머지는 둡니다. `/rewind`로도 이를 되돌릴 수 있습니다.
- **결과물**: 턴이 프로젝트 폴더의 파일을 바꿨으면 마지막 답변 아래의 카드가 그 파일들(추가, 변경, 삭제, 추가되고 삭제된 줄. AI가 넘겨준 파일은 표시됨)을 나열하며 **검토**를 누르면 파일 탭이 열립니다.
- **`/rewind`**(또는 `Alt+Shift+Z`, 또는 제목 메뉴의 **되감기…**)는 내 메시지를 최신 순으로, 각 턴에서 AI가 바꾼 파일과 함께 나열합니다. 하나를 고르고 어떻게 돌아갈지 정합니다:
  - **코드와 대화**: 파일이 그 메시지 이전 모습으로 돌아가고, 채팅도 거기로 돌아가며, 내 메시지는 다시 입력 상자에 대기합니다.
  - **코드만**: 파일이 돌아가고 메시지는 그대로입니다.
  - **대화만**: 채팅이 그 메시지로 돌아가고 파일은 그대로 있습니다.

  메시지 뒤에 있던 것은 다시 전환할 수 있는 분기로 남습니다(편집과 다시 시도 뒤처럼 ‹ ›). 그 뒤에 바뀐 파일이 없는 메시지에는 코드 모드를 쓸 수 없습니다. 이전 취소는 **이 취소 되돌리기**와 함께 나열됩니다. 내 메시지를 오른쪽 클릭 → **여기서부터 파일 변경 취소…**는 코드만과 같습니다.
- 이전 메시지를 **편집하거나 다시 시도**하면 파일도 되돌릴지 묻으므로, 새 답변이 옛 답변이 시작한 곳에서 시작합니다.
- 나중에 내가 또는 명령이 바꾼 파일은 덮어쓰기 전에 이름이 알려집니다. 취소하기 전의 상태도 함께 보관되므로("이전 취소 전") 취소를 되돌릴 수 있습니다. 파일 탭도 따라갑니다: 취소하면 파일이 목록에서 빠지고, 그 취소를 되돌리면 다시 올라옵니다.
- CLI: `/rewind`, 또는 `comedy rewind [chat]`.
- **전체 작업 공간 스냅숏**(`lib/snapshots.js`, 기본으로 켜짐. `settings.json`의 `"workspaceSnapshots": false`로 끔. PATH에 Git이 필요). 앱과 CLI는 각 턴의 시작과 끝을 표시하고, `run_command` 전후로 프로젝트 폴더를 스냅숏합니다. 그러면 턴에서 명령이 바꾼 것이 그 턴의 파일 사본에 합류하므로, **`/rewind`와 되돌리기는 파일 도구가 한 일뿐 아니라 명령이 바꾼 것도 되돌립니다.** 스냅숏은 데이터 폴더(`snapshots/`)의 별도 Git 저장소이며 프로젝트 자체의 `.git`에는 절대 만들지 않고, Git 저장소가 아닌 폴더에서도 작동합니다. `.gitignore`와 파일 도구와 같은 건너뛰기 목록(의존성, 빌드 출력, 바이너리)을 따르고, 2MB(바이너리는 256KB)를 넘는 파일은 건너뛰며, 채팅의 마지막 80턴을 보관합니다. 스냅숏을 찍기에 너무 느린 폴더(명령 하나에 4초 초과)는 턴 표시만 보관합니다.
  - `POST /api/snapshots/revert-hunk`는 파일 diff의 hunk 하나(`ws`, `file`, `hunkIndex` 또는 `hunkHeader`, 선택 사항 `sessionId`와 `turn`)를 되돌리고 나머지 변경은 그대로 둡니다. `hunkIndex`와 `hunkHeader`를 모두 주면 그 인덱스의 hunk가 여전히 그 헤더여야 하며(표시된 뒤 파일이 바뀌었을 수 있음), 아니면 아무것도 바뀌지 않습니다.
  - `GET /api/snapshots/net?sessionId=…&turn=…`은 턴의 순 diff를 줍니다: 몇 단계와 몇 번의 명령이 있었든, 턴 전체가 폴더에서 처음부터 끝까지 바꾼 것. `&live=1`은 턴의 시작을 지금의 폴더와 비교합니다(파일 탭이 이를 씁니다).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## 바로 쓸 수 있게 나오는 앱: update.bat과 설치 프로그램

Comedy Harness의 모든 AI(클라우드와 로컬 모델, 에이전트, 목표, Boost 모드, 도우미 에이전트, 터미널 CLI)는 만든 앱을 끝낼 때 앱 폴더에 두 가지를 둡니다:

- **`update.bat`**, 이름은 항상 이것입니다. 더블클릭하면 모든 것이 최신이 됩니다: 앱이 실행 중이면 닫고, `git pull`로 최신 코드를 가져오고(원격 브랜치가 있는 Git 저장소에서만), 의존성(npm, pip)을 업데이트하고, 앱을 다시 빌드하고, 설치 프로그램을 다시 빌드하고, 어디에 있는지 알려 주고 키를 기다립니다. `update.bat nopause`는 기다리지 않고 똑같이 합니다.
- **`installer\<App>-Setup-<version>.exe`**는 `update.bat`을 실행할 때마다 Windows에 포함된 IExpress로 다시 빌드됩니다(다운로드할 것 없음). 현재 사용자용으로 `%LOCALAPPDATA%\Programs\<App>`에 설치하며, 시작 메뉴와 바탕 화면 바로 가기, 제거할 수 있는 설정 > 앱 항목이 생깁니다. 코드 서명이 없으므로 처음에는 Windows가 "Windows에서 PC를 보호했습니다"라고 할 수 있습니다: 추가 정보 > 실행.

작동 방식:
- `public/textrules.js`의 규칙이 모든 모델에게 이를 하라고 알려 줍니다. 계획 모드에서는 계획이 이 단계로 끝나고, 채팅 모드에서는 답변에 `update.bat`이 들어 있거나 에이전트 모드를 제안합니다.
- `package_app` 도구는 검증된 템플릿에서 둘 다 씁니다(`lib/ship.js`). 일반 웹, Node, Electron, Python, .NET, Go, Rust 앱을 알아봅니다. `skills/`의 스킬 `update-and-installer`에 앱 종류별 세부 사항이 있습니다.
- `package_app`은 받은 것을 점검합니다: 작업 폴더 기준으로 쓴 경로(`pomo`에 있는 앱의 `pomo/index.html`)는 고치고, 없는 경로는 무엇이 잘못되었는지와 함께 거부하며, 명령의 주석이나 자리 표시자 줄은 뺍니다.
- 하네스의 점검은 메시지당 각각 최대 한 번입니다:
  - 에이전트가 새 앱을 만들었는데 `update.bat`이나 설치 프로그램 없이 멈췄습니다: 무엇이 빠졌는지와 함께 한 번 더 기회를 받습니다.
  - `package_app`을 호출했지만 `update.bat`을 실행하지 않아 아직 설치 파일이 없습니다: 실행할 한 번의 기회를 더 받습니다. `update.bat`이 실패했으면 고칠 기회를 한 번 더 받습니다.
  - "앱 만들어 줘"에 채팅에 코드로 답했거나, 파일을 만들었다고 했지만 쓴 것이 없습니다(작은 로컬 모델이 이렇게 합니다): 폴더의 실제 내용과 함께 한 번 더 기회를 받습니다.
  - 추가 기회로도 고쳐지지 않으면 답변 끝의 메모가 아직 빠진 것을 알려 주므로, 설치 프로그램이 없는데 "설치 프로그램을 만들었습니다"라는 말이 남지 않습니다.
- 다운로드 가드는 명령이 실행하는 스크립트 안을 들여다봅니다. `update.bat`이 패키지를 설치하거나 코드를 가져오면 실행하기 전에 먼저 묻습니다. `.bat`과 `.cmd` 파일은 `cmd`가 잘못 읽지 않도록 항상 Windows 줄 끝으로 저장됩니다.
- 앱이 아닌 것의 작은 편집, 일회성 스크립트, 라이브러리, 또는 "설치 프로그램은 필요 없어"라고 했을 때는 해당하지 않습니다. macOS와 Linux에서는 스크립트가 `update.sh`이며 설치용 `.exe`는 없습니다.

<a id="live-events-and-the-chat-index"></a>

## 실시간 이벤트와 채팅 색인

- **실시간 이벤트 스트림.** `GET /api/events`는 Comedy Harness가 하는 일을 모든 화면에 한꺼번에 알리는 Server-Sent Events 스트림입니다(`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn`, `workspace.merged`. 모든 `/api` 호출처럼 앱 자체의 헤더가 필요하므로 `fetch`로 읽으세요. `?since=<seq>`(또는 `Last-Event-ID`)는 마지막 500개 이벤트에서 놓친 것을 다시 보내고, 너무 오래되었으면 `bus.gap` 이벤트가 알려 줍니다. `?types=tool.start,tool.end`와 `?sessionId=<chat>`로 범위를 좁힙니다. 따라가지 못할 만큼 느린 클라이언트는 서버를 붙잡지 않도록 끊어 버립니다. `GET /api/events/stats`는 카운터, 폴더 감시기, 채팅 색인, 스냅숏이 켜져 있는지를 보여 줍니다.
- **채팅 검색.** 이전 채팅 찾기(`search_chats`, "지난번에 뭐 했지?")는 데이터 폴더의 SQLite 전문 검색 인덱스 `chat-index.sqlite`를 씁니다(`lib/chatindex.js`, Node 내장 `node:sqlite`). 채팅 파일이 유일한 진실의 원천이며, 인덱스는 거기서 다시 만들어지고 채팅이 저장된 몇 초 뒤에 업데이트됩니다. `node:sqlite`를 쓸 수 없는 곳에서는 검색이 예전 JSON 인덱스(`chat-index.json`)로 대체됩니다.

---

← [기능](features.md) · [전체 페이지](README.md) · [모델과 제공업체](models.md) →
