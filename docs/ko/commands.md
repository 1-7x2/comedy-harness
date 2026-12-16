<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 슬래시 명령

Comedy Harness의 모든 `/` 명령을 하나의 공통 목록에서 정리했습니다. 다른 이름, 뒤에 이어 쓸 수 있는 내용, 그리고 어디에서 작동하는지(앱, 터미널 CLI, ACP로 연결된 IDE)를 한눈에 볼 수 있습니다. 메시지 상자에 `/`를 입력하거나 터미널 채팅에서 Tab을 눌러 검색하고 고를 수 있으며, 채팅 안에서 `/help`를 실행해도 목록이 나옵니다. `!command`, 셸 옵션, 채팅 도구는 [터미널 CLI와 명령](cli.md)에서 볼 수 있습니다.

**이 페이지의 내용:** [채팅](#chats) · [Modes and models](#modes) · [코드](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [저장한 프롬프트](#saved-prompts)

<a id="chats"></a>

## 채팅

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | 새 대화 시작 |  | ✓ | ✓ | ✓ |
| `/compact` | 이전 메시지를 요약해 컨텍스트를 비웁니다. 남길 내용을 덧붙일 수 있습니다: /compact &lt;중점&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | 이 채팅의 짧은 요약으로 새 채팅을 시작합니다: /handoff &lt;다음 목표&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | 이 채팅의 브랜치: 하나로 전환하거나 요약을 가져갈 수 있습니다 |  | ✓ | ✓ |  |
| `/rewind` | AI의 파일 변경을 어떤 메시지까지 취소 |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | 이 채팅에 대한 곁가지 질문(추가되지 않음) | your question (필수) | ✓ | ✓ | ✓ |
| `/steer` | AI가 작업하는 동안: 다음 단계에서 읽으며 중지는 없습니다 (Ctrl+Enter) | what to change (필수) | ✓ | ✓ |  |
| `/inject` | AI의 다음 단계 또는 다음 메시지를 위한 컨텍스트이며, 별도의 턴은 생기지 않습니다 | the context (필수) | ✓ | ✓ |  |
| `/recap` | 이 채팅의 짧은 요약: 한 일과 남은 일 |  | ✓ | ✓ | ✓ |
| `/context` | 컨텍스트 창을 채운 것, 항목별로 |  | ✓ | ✓ | ✓ |
| `/cost` | 이 채팅에서 쓴 토큰 (제공업체가 알려 주면 비용도) |  | ✓ | ✓ | ✓ |
| `/status` | 모델, 모드, 폴더, 브랜치, PR 지켜보기, 루프 |  | ✓ | ✓ | ✓ |
| `/insights` | 채팅 보고서: 활동, 도구, 모델, 프로젝트 | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | 이 채팅 이름 바꾸기: /rename 새 이름 | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | 이 채팅을 새 채팅으로 포크 |  | ✓ | ✓ |  |
| `/copy` | 마지막 답변 복사 |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | 이 채팅을 Markdown으로 다운로드 |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (필수) |  | ✓ |  |
| `/help` | 명령 보기 |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | 모드를 전환합니다(직접 만든 모드도): /mode &lt;이름&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | 계획 모드로 전환 | what to plan | ✓ | ✓ | ✓ |
| `/agent` | 에이전트 모드로 전환 | what to do | ✓ | ✓ | ✓ |
| `/chat` | 채팅 모드로 전환 (파일/명령 도구 없음) | your message | ✓ | ✓ | ✓ |
| `/goal` | 자율 다단계 목표 모드 (프롬프트는 선택) | the goal | ✓ | ✓ | ✓ |
| `/boost` | 엄격하고 깊이 추론하는 부스트 모드 (프롬프트는 선택) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | 결정을 정리하는 대화형 아키텍처/디자인 인터뷰 | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | 생각: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | 빠른 모드: 설정의 빠른 모델, 없으면 생각 끄기(다시 입력하면 원래대로) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | 로컬 Ollama 모델 관리 |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## 코드

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | 변경 사항에 버그가 없는지 검토 | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | 변경 사항의 보안 문제 감사 | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | 최근 변경된 코드의 명확성 검토 | what to look at | ✓ | ✓ | ✓ |
| `/verify` | 프로젝트를 엔드투엔드로 검증 | what to check | ✓ | ✓ | ✓ |
| `/e2e` | 엔드투엔드 테스트: /e2e는 실행, /e2e 테스트할 내용은 하나를 작성 | what to test | ✓ | ✓ | ✓ |
| `/init` | 프로젝트 지침 파일 만들기 또는 업데이트 |  | ✓ | ✓ | ✓ |
| `/deep-research` | 질문을 깊이 조사: /deep-research 주제 | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: 앱, 파일, 페이지 살펴보기 (글자 없이: REA 탭) | an app, file or page | ✓ | ✓ |  |
| `/ide` | 현재 프로젝트를 IDE / 탐색기에서 열기 |  | ✓ |  |  |
| `/doctor` | 설정 점검: 도구, Git, GitHub, 환경 |  | ✓ | ✓ |  |
| `/env`, `/environments` | 환경: 폴더, 워크트리, 원격 컴퓨터 |  | ✓ | ✓ |  |
| `/skill-doctor` | 모든 스킬 점검: 문제점이나 알아둘 점 |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | 변경된 파일 보기(파일 탭) |  | ✓ | ✓ | ✓ |
| `/branch` | Git 브랜치: /branch는 목록 열기, /branch 이름은 전환 | a branch | ✓ | ✓ |  |
| `/pr` | GitHub 풀 리퀘스트: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | 이 브랜치의 PR을 지켜보고 실패한 검사를 자동으로 수정: /autofix-pr [번호] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | 작업 폴더 바꾸기 | a folder | ✓ | ✓ |  |
| `/add-dir` | 이 채팅에서 다른 폴더도 함께 작업: /add-dir [경로] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | 대화형 브라우저 창 열기 또는 URL로 이동 | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (필수) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (필수) |  | ✓ |  |
| `/terminal` | 작업 폴더에서 터미널 열기(Terms 탭) |  | ✓ |  |  |
| `/ocr`, `/readtext` | 첨부한 이미지의 글자 읽기 |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | 첨부한 이미지의 색상 팔레트 |  | ✓ | ✓ | ✓ |
| `/ratio` | 이 채팅의 이미지 및 동영상 비율: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | PowerPoint 만들기: /ppt 주제 | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Word 문서 만들기: /doc 주제 | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Excel 시트 만들기: /sheet 기록할 내용 | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian 노트: /note 주제, /note add "내용" to 노트, /note link A and B, /note search 단어 | the topic | ✓ | ✓ | ✓ |
| `/vault` | Obsidian 보관소 선택 (설정 → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | 이번 세션에서 재사용할 교훈이나 SKILL.md 저장 | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | 백그라운드 에이전트에게 작업 맡기기: 혼자 작업합니다(에이전트 탭 참고) | the task (필수) | ✓ | ✓ |  |
| `/loop` | 프롬프트 반복: /loop 5m 프롬프트, /loop list, /loop stop [ID\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | 반복 자동화 예약 |  | ✓ | ✓ |  |
| `/workflow` | 저장된 워크플로 실행: /workflow 이름(이름 없으면 목록) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | 프로젝트 작업 공간 추가 또는 관리 |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | 사용자 지정 열기 (스킬, 규칙, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | 스킬 및 사용자 지정 다시 불러오기 |  | ✓ | ✓ | ✓ |
| `/focus` | 집중 모드 켜기/끄기(Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | 새 창에서 터미널 CLI 열기 (같은 채팅) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | 정확한 계산기: /calc 15% of 240 | a sum, like 15% of 240 (필수) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | 주사위 굴리기: /roll d20, /roll 2d6+3 (종류가 없으면 어떤 주사위인지 물어봄) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | 동전 던지기: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | 이 채팅의 모델과 체스 두기: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | 농담하기 (토큰 안 씀) |  | ✓ | ✓ |  |
| `/j`, `/hj` | 농담: 농담·말장난 도우미가 이 메시지를 읽습니다 (메시지 어디든 /j 또는 /hj) | your joke (필수) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## 저장한 프롬프트

직접 저장한 프롬프트(**사용자 지정 → 스킬**에서 추가)도 앱과 터미널 채팅 모두에서 `/name`처럼 실행합니다. 이름 뒤에 입력한 내용은 프롬프트 끝에 붙거나, 프롬프트 안에 `$ARGUMENTS`가 있는 자리에 들어갑니다.

---

← [터미널 CLI와 명령](cli.md) · [전체 페이지](README.md) · [훅, 확장, 저장 공간](extend.md) →
