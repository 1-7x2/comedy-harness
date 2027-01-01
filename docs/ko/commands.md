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

**목차:** [채팅](#chats) · [모드와 모델](#modes) · [코드](#code) · [Git과 GitHub](#git) · [파일, 이미지, 문서](#files) · [노트와 메모리](#notes) · [알아서 실행](#auto) · [앱과 터미널](#app) · [숫자와 놀이](#fun) · [저장한 프롬프트](#saved-prompts)

<a id="chats"></a>

## 채팅

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | 새 채팅 시작 |  | ✓ | ✓ | ✓ |
| `/compact` | 이전 메시지를 요약해 컨텍스트를 비웁니다. 남길 내용을 덧붙일 수 있습니다: /compact &lt;중점&gt; | 남길 내용 | ✓ | ✓ | ✓ |
| `/handoff` | 이 채팅의 짧은 요약으로 새 채팅을 시작합니다: /handoff &lt;다음 목표&gt; | 다음 목표 | ✓ | ✓ | ✓ |
| `/tree` | 이 채팅의 브랜치: 하나로 전환하거나 요약을 가져갈 수 있습니다 | 터미널: 번호, 또는 summarize와 번호 | ✓ | ✓ |  |
| `/rewind` | AI의 파일 변경을 어떤 메시지까지 취소 | 터미널: 목록의 번호 | ✓ | ✓ | ✓ |
| `/retry` | 마지막 메시지에 다시 답합니다. 이전 답변은 분기로 남습니다 |  | ✓ | ✓ | ✓ |
| `/edit` | 마지막으로 보낸 메시지를 고쳐서 다시 보냅니다 | 새 글 | ✓ | ✓ |  |
| `/btw` | 이 채팅에 대한 곁가지 질문(추가되지 않음) | 질문 (필수) | ✓ | ✓ | ✓ |
| `/steer` | AI가 작업하는 동안: 다음 단계에서 읽으며 중지는 없습니다(Ctrl+Enter) | 바꿀 내용 (필수) | ✓ | ✓ |  |
| `/inject` | AI의 다음 단계 또는 다음 메시지를 위한 컨텍스트이며, 별도의 턴은 생기지 않습니다 | 배경 정보 (필수) | ✓ | ✓ |  |
| `/recap` | 이 채팅의 짧은 요약: 한 일과 남은 일 |  | ✓ | ✓ | ✓ |
| `/context` | 컨텍스트 창을 채운 것, 항목별로 |  | ✓ | ✓ | ✓ |
| `/cost` | 이 채팅에서 쓴 토큰(제공업체가 알려 주면 비용도) |  | ✓ | ✓ | ✓ |
| `/status` | 모델, 모드, 폴더, 브랜치, PR 지켜보기, 루프 |  | ✓ | ✓ | ✓ |
| `/insights` | 채팅 보고서: 활동, 도구, 모델, 프로젝트 | 일수, 예: 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | 이 채팅 이름 바꾸기: /rename 새 이름 | 새 이름 | ✓ | ✓ | ✓ |
| `/tag` | 이 채팅에 태그 달기: /tag work(/tag -work로 뗍니다) | 태그 | ✓ | ✓ |  |
| `/archive` | 이 채팅을 삭제하지 않고 목록에서 숨깁니다 |  | ✓ | ✓ |  |
| `/unarchive` | 보관한 채팅을 목록으로 되돌립니다 |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | 이 채팅을 고정하거나 고정 해제합니다 |  |  | ✓ |  |
| `/search` | 단어나 #태그로 채팅을 검색합니다: /search &lt;query&gt; | 단어 또는 #태그 (필수) |  | ✓ |  |
| `/delete` | 채팅을 최근 삭제된 항목으로 옮깁니다: /delete [id] |  |  | ✓ |  |
| `/fork` | 이 채팅을 새 채팅으로 포크 |  | ✓ | ✓ |  |
| `/copy` | 마지막 답변 복사 |  | ✓ | ✓ |  |
| `/export`, `/export-html` | 이 채팅을 파일로 저장: /export json(전체), /export md, /export html | json, md 또는 html · 터미널: json, md 또는 html과 파일 이름 | ✓ | ✓ | ✓ |
| `/md` | 이 채팅을 Markdown으로 다운로드 | 터미널: 파일 이름 | ✓ | ✓ |  |
| `/import` | 파일로 저장한 채팅 되살리기: JSON, HTML, Markdown, 추론 기록, 체스 기보 | 터미널: 파일 | ✓ | ✓ | ✓ |
| `/trace` | 마지막 답변이 나온 과정을 단계별로 봅니다 | 터미널: save와 파일 이름 | ✓ | ✓ |  |
| `/sessions` | 이 폴더의 채팅 목록 | all 입력 시 모든 채팅 |  | ✓ |  |
| `/resume` | 다른 채팅 이어가기: /resume &lt;id&gt; | 채팅의 id (필수) |  | ✓ |  |
| `/help` | 명령 보기 |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## 모드와 모델

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | 모드를 전환합니다(직접 만든 모드도): /mode &lt;이름&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | 계획 모드로 전환 | 계획할 내용 | ✓ | ✓ | ✓ |
| `/agent` | 에이전트 모드로 전환 | 할 일 | ✓ | ✓ | ✓ |
| `/chat` | 채팅 모드로 전환(파일 편집이나 명령 없음) | 메시지 | ✓ | ✓ | ✓ |
| `/goal` | 목표 모드로 전환: 목표를 이룰 때까지 단계별로 진행합니다 | 목표 | ✓ | ✓ | ✓ |
| `/boost` | 부스트 모드로 전환: 먼저 계획하고, 더 오래 생각하고, 자기 작업을 확인합니다 | 할 일 | ✓ | ✓ | ✓ |
| `/grill-me` | 모든 결정이 끝날 때까지 계획에 대한 질문에 답하기 | 주제 | ✓ | ✓ | ✓ |
| `/think`, `/effort` | 생각: /think off\|on\|low\|medium\|high | off, on, low, medium 또는 high | ✓ | ✓ | ✓ |
| `/fast` | 빠른 모드: 설정의 빠른 모델, 없으면 생각 끄기(다시 입력하면 원래대로) |  | ✓ | ✓ | ✓ |
| `/model` | 이 채팅에서 쓸 모델 고르기: /model &lt;name&gt; | 모델 이름 | ✓ | ✓ | ✓ |
| `/models` | 로컬 Ollama 모델 관리 |  | ✓ | ✓ |  |
| `/keys` | 저장된 API 키를 관리합니다: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | AI가 묻지 않고 해도 되는 일: /perm ask, reads, workspace, sandbox, auto, dontask 또는 turbo | ask, reads, workspace, sandbox, auto, dontask 또는 turbo | ✓ | ✓ | ✓ |
| `/style` | 답변을 쓰는 방식: /style concise, explanatory, learning 또는 default | concise, explanatory, learning 또는 default | ✓ | ✓ | ✓ |

<a id="code"></a>

## 코드

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | 변경 사항에 버그가 없는지 검토 | 살펴볼 곳 | ✓ | ✓ | ✓ |
| `/security-review` | 변경 사항의 보안 문제 감사 | 살펴볼 곳 | ✓ | ✓ | ✓ |
| `/simplify` | 최근 변경된 코드의 명확성 검토 | 살펴볼 곳 | ✓ | ✓ | ✓ |
| `/verify` | 프로젝트를 엔드투엔드로 검증 | 확인할 내용 | ✓ | ✓ | ✓ |
| `/e2e` | 엔드투엔드 테스트: /e2e는 실행, /e2e 테스트할 내용은 하나를 작성 | 테스트할 내용 | ✓ | ✓ | ✓ |
| `/init` | 프로젝트 지침 파일 만들기 또는 업데이트 |  | ✓ | ✓ | ✓ |
| `/deep-research` | 질문을 깊이 조사: /deep-research 주제 | 알아볼 질문 | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: 앱, 파일, 페이지 살펴보기(글자 없이: REA 탭) | 앱, 파일 또는 페이지 | ✓ | ✓ |  |
| `/ide` | 이 프로젝트를 편집기나 파일 관리자에서 열기 |  | ✓ | ✓ |  |
| `/doctor` | 도구, Git, GitHub, 환경 점검 |  | ✓ | ✓ |  |
| `/env`, `/environments` | 환경: 폴더, 워크트리, 원격 컴퓨터 | 터미널: discover | ✓ | ✓ |  |
| `/skill-doctor` | 모든 스킬 점검: 문제점이나 알아둘 점 |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | 얼마나 빠를까요? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | 명령, 주소 또는 model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git과 GitHub

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | 변경된 파일 보기(파일 탭) |  | ✓ | ✓ | ✓ |
| `/branch` | Git 브랜치: /branch는 목록 열기, /branch 이름은 전환 | 브랜치 | ✓ | ✓ |  |
| `/pr` | GitHub 풀 리퀘스트: /pr, /pr 12, /pr issues\|actions\|repos | 번호, 또는 issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | 이 브랜치의 PR을 지켜보고 실패한 검사를 자동으로 수정: /autofix-pr [번호] | 풀 리퀘스트 번호 | ✓ | ✓ | ✓ |

<a id="files"></a>

## 파일, 이미지, 문서

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | 작업 폴더 바꾸기 | 폴더 | ✓ | ✓ |  |
| `/add-dir` | 이 채팅에서 다른 폴더도 함께 작업: /add-dir [경로] | 폴더 | ✓ | ✓ |  |
| `/attach` | 다음 메시지에 파일 첨부: /attach &lt;file&gt; (/attach clear로 모두 뺍니다) | 파일 |  | ✓ |  |
| `/browser` | 브라우저 탭 열기 또는 주소로 이동 | 주소, 또는 검색할 말 | ✓ | ✓ |  |
| `/fetch` | 웹 페이지 읽기: /fetch &lt;address&gt; | 주소 (필수) |  | ✓ |  |
| `/click` | 마지막으로 읽은 페이지의 링크 열기: /click &lt;number or text&gt; | 번호 또는 글자 (필수) |  | ✓ |  |
| `/terminal` | 작업 폴더에서 터미널 열기(터미널 탭) |  | ✓ |  |  |
| `/ocr`, `/readtext` | 첨부한 이미지의 글자 읽기 | 터미널: 이미지 파일 | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | 첨부한 이미지의 색상 팔레트 | 터미널: 이미지 파일 | ✓ | ✓ | ✓ |
| `/ratio` | 이 채팅의 이미지 및 동영상 비율: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… 또는 default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | PowerPoint 만들기: /ppt 주제 | 주제 | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Word 문서 만들기: /doc 주제 | 주제 | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Excel 시트 만들기: /sheet 기록할 내용 | 기록할 내용 | ✓ | ✓ | ✓ |

<a id="notes"></a>

## 노트와 메모리

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian 노트: /note 주제, /note add "내용" to 노트, /note link A and B, /note search 단어 | 주제 | ✓ | ✓ | ✓ |
| `/vault` | Obsidian 보관소 선택(설정 → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | AI가 글을 쓰는 방식과 사용자를 부르는 이름 | 터미널: tone, nickname, pronouns, instructions…와 설정할 내용 | ✓ | ✓ |  |
| `/memory` | 다음 채팅까지 남는 것: /memory [summary\|chats\|project\|history] 또는 /memory add &lt;text&gt; | add와 기억할 내용 | ✓ | ✓ |  |
| `/learn` | 이 채팅에서 배운 점이나 스킬 저장 | 살펴볼 곳 | ✓ | ✓ | ✓ |

<a id="auto"></a>

## 알아서 실행

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | 백그라운드 에이전트에게 작업 맡기기: 혼자 작업합니다(에이전트 탭 참고) | 작업 (필수) | ✓ | ✓ |  |
| `/tasks` | 이 채팅에서 실행 중이거나 이전에 실행한 것과 그 출력(터미널 탭) | 터미널: ID, stop &lt;ID&gt; 또는 clear | ✓ | ✓ | ✓ |
| `/loop` | 프롬프트 반복: /loop 5m 프롬프트, /loop list, /loop stop [ID\|all] | 5m과 할 일 | ✓ | ✓ |  |
| `/schedule` | 반복 자동화 예약 |  | ✓ | ✓ |  |
| `/workflow` | 저장된 워크플로 실행: /workflow 이름(이름 없으면 목록) | 워크플로 이름 | ✓ | ✓ | ✓ |

<a id="app"></a>

## 앱과 터미널

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | 프로젝트 추가 또는 관리 |  | ✓ | ✓ |  |
| `/tools` | 이 채팅에서 AI가 가진 모든 도구와 여기서 쓸 수 없는 것 | 찾을 단어 | ✓ | ✓ |  |
| `/skills` | 쓸 수 있는 모든 스킬과 명령 |  | ✓ | ✓ |  |
| `/customizations` | 사용자 지정 열기(스킬, 규칙, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | 스킬 및 사용자 지정 다시 불러오기 |  | ✓ | ✓ | ✓ |
| `/focus` | 집중 모드 켜기/끄기(Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | 새 창에서 터미널 CLI 열기(같은 채팅) |  | ✓ |  |  |
| `/settings` | 설정을 열거나 찾기: /settings 웹 검색 | 찾는 것 · 터미널: 이름과 새 값 | ✓ | ✓ |  |
| `/offline` | 인터넷이 없으면 안 되는 것 |  | ✓ | ✓ |  |
| `/update` | 플러그인을 업데이트하고 MCP 서버를 다시 시작합니다 |  | ✓ | ✓ |  |
| `/login` | 내 OAuth 앱으로 제공업체에 로그인: /login &lt;provider&gt; | 제공업체 |  | ✓ |  |
| `/logout` | 제공업체에서 로그아웃: /logout &lt;provider&gt; | 제공업체 |  | ✓ |  |
| `/statusline` | 명령 출력의 첫 줄을 프롬프트 위에 표시: /statusline &lt;command&gt; (또는 off) | 명령, 또는 off |  | ✓ |  |
| `/vim` | 입력 줄에서 Vim 키 사용, 켜기 또는 끄기 |  |  | ✓ |  |
| `/exit`, `/quit` | 터미널 채팅 나가기 |  |  | ✓ |  |

<a id="fun"></a>

## 숫자와 놀이

| 명령 | 하는 일 | 뒤에 쓸 내용 | 앱 | 터미널 | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | 정확한 계산기: /calc 15% of 240 | 계산식, 예: 15% of 240 (필수) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | 주사위 굴리기: /roll d20, /roll 2d6+3(종류가 없으면 어떤 주사위인지 물어봄) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | 동전 던지기: /flip, /flip 5 | 몇 개 | ✓ | ✓ | ✓ |
| `/chess` | 이 채팅의 모델과 체스 두기: /chess, /chess black 5, /chess 3+2, /chess no timer | black, 난이도, 시계 | ✓ | ✓ |  |
| `/block-cascade` | Block Cascade(떨어지는 블록 게임) 하기, 답변이 작성되는 동안에도 가능 |  | ✓ | ✓ |  |
| `/joke` | 농담하기(추가 응답 모드가 아니면 토큰 안 씀) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | 농담: 농담·말장난 도우미가 이 메시지를 읽습니다(메시지 어디든 /j 또는 /hj) | 농담 (필수) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## 저장한 프롬프트

직접 저장한 프롬프트(**사용자 지정 → 스킬**에서 추가)도 앱과 터미널 채팅 모두에서 `/name`처럼 실행합니다. 이름 뒤에 입력한 내용은 프롬프트 끝에 붙거나, 프롬프트 안에 `$ARGUMENTS`가 있는 자리에 들어갑니다.

---

← [터미널 CLI와 명령](cli.md) · [전체 페이지](README.md) · [훅, 확장, 저장 공간](extend.md) →
