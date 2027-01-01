<p align="center">
  <a href="../zh-CN/git.md">中文（简体）</a> |
  <a href="../en/git.md">English</a> |
  <a href="../fr/git.md">Français</a> |
  <a href="../de/git.md">Deutsch</a> |
  <a href="../id/git.md">Bahasa Indonesia</a> |
  <a href="../ja/git.md">日本語</a> |
  <a href="../ko/git.md">한국어</a> |
  <a href="../pt/git.md">Português</a> |
  <a href="../ru/git.md">Русский</a> |
  <a href="../es/git.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 환경, Git, GitHub

채팅이 작업하는 곳(로컬 폴더, Git 워크트리, SSH, WSL)과 Git·GitHub 도구(브랜치, 풀 리퀘스트, 이슈, 액션, PR 지켜보기)를 설명합니다.

**목차:** [환경: 로컬, Git Worktree, SSH, WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git과 GitHub: 브랜치, 풀 리퀘스트, 이슈, 액션, PR 지켜보기](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [AI 전용 브랜치, 테스트, 풀 리퀘스트](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## 환경: 로컬, Git Worktree, SSH, WSL

AI가 일하는 이름 붙은 장소로, 각각 자체 변수와 설정 스크립트가 있습니다(`lib/environments.js`, `lib/wsl.js`). `settings.json`에 저장됩니다.

- **네 가지 종류.** **로컬**(내 PC의 폴더), **Git Worktree**(Git 저장소. 기준 브랜치와 브랜치 접두사가 있으며, 접두사 기본값은 `comedy/`), **SSH**(호스트, 사용자, 포트, 키 파일, 원격 폴더. SSH 폴더와 같습니다: `ssh://user@host/path`), **WSL**(배포판과 Linux 폴더: `wsl://<distro>/path`). WSL 폴더에서는 `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files`, `run_command`가 `wsl.exe`를 통해 배포판 안에서 실행되며, 다른 도구는 Windows에 있는 폴더가 필요합니다.
- **알아서 찾아 줍니다.** `discover`는 `~/.ssh/config`의 호스트 별칭(그 파일이 `Include`하는 파일도 포함하며, 읽기만 하고 절대 바꾸지 않습니다), 설치된 WSL 배포판(`wsl --list --verbose`, Docker Desktop과 Rancher Desktop 전용은 제외), 그리고 폴더의 Git 브랜치, 기본 브랜치, 리모트를 나열합니다.
- **변수.** 환경의 `KEY=value` 쌍은 채팅의 폴더가 그 환경의 폴더일 때 함께 전달됩니다. 내 PC의 `run_command`, WSL, SSH(이 경우 각 명령 앞에 `export` 줄로 붙음), 미리 보기 서버, 그리고 그 환경의 설정 스크립트에 전달됩니다. 이름은 영문자, 숫자, `_`만 쓸 수 있습니다. Sandbox 안에서 실행되는 명령은 이 변수를 받지 못합니다.
- **설정 스크립트.** 환경마다 하나씩 둘 수 있으며, 그 환경 안에서(Windows에서는 PowerShell, SSH와 WSL에서는 셸) 실행되고 5분 뒤에 멈춥니다. 없으면 폴더의 `.comedy/setup.ps1`, `.comedy/setup.cmd`, `.comedy/setup.sh`를 씁니다.
- **테스트**는 준비가 되었는지 확인합니다. 폴더가 있는지(워크트리라면 커밋이 하나 이상 있는 저장소인지), 또는 SSH나 WSL에서 `uname`과 `pwd`가 응답하는지 봅니다.
- 환경마다 인터넷 설정과 기본 권한도 저장됩니다(바꾸지 않으면 둘 다 "설정과 동일"). 기본 권한은 아래의 **여기서 사용**으로 환경을 고를 때 채팅의 권한이 되며, 그렇지 않으면 채팅 자체의 권한과 설정이 AI가 할 수 있는 일을 정합니다.
- **기본적으로 안전합니다.** 나열, 찾기, 테스트는 묻지 않습니다(매번 묻기일 때는 제외). 환경을 만들거나 바꾸거나 삭제하는 것, 설정 스크립트를 실행하는 것, 폴더를 추가하는 것은 Turbo가 아니면 먼저 묻습니다. Sandbox 프리셋에서는 SSH나 WSL 폴더에서 명령이 실행되지 않습니다. 그곳에서는 명령을 폴더 안에 가둘 수 없기 때문입니다. 컨테이너의 이미지가 아직 내 PC에 없으면 터보에서도 내려받기 전에 먼저 물어봅니다.
- **추가 폴더.** `manage_environment`의 `add_dir`은 **+ → 폴더 추가**처럼 채팅에 폴더를 추가합니다. AI는 그 폴더를 매번 묻지 않고 읽을 수 있습니다(쓰기는 여전히 묻습니다).
- **한 환경에 더 많은 폴더.** 로컬이나 Git Worktree 환경은 주 폴더 외에 최대 20개의 폴더를 더 가질 수 있습니다(환경을 편집할 때 **추가 폴더 → 폴더 추가**, 또는 `folders`를 `manage_environment`에서). **여기서 사용**은 그 폴더를 모두 채팅에 추가하며, **+ → 폴더 추가**와 같습니다.
- **고정.** 환경 카드의 **고정**은 그 환경을 환경 목록(과 `manage_environment list`)의 맨 위에 고정 표시와 함께 둡니다. 편집해도 고정은 유지되고, **고정 해제**로 뺄 수 있습니다.
- **앱에서:** 사이드바의 **환경** 버튼, 입력창의 **환경** 칩(채팅의 환경을 보여 주며, 추가 폴더가 있으면 `+n`), 폴더 메뉴, 체크아웃 메뉴, 제목 메뉴(채팅 제목이나 폴더 칩을 오른쪽 클릭)의 **환경…**, 또는 `/env`로 엽니다. **여기서 사용**은 환경 하나를 채팅에 적용합니다. 그 폴더가 채팅의 작업 폴더가 되고, Git Worktree 환경은 체크아웃 모드를 Git Worktree로 설정하며(다른 환경은 로컬 체크아웃), "설정과 동일"이 아닌 기본 권한은 채팅의 권한이 됩니다.
- **그 밖에:** AI에게 부탁해도 됩니다("~/app에 Ubuntu용 WSL 환경을 추가해 줘"). AI는 `manage_environment`(`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`)를 씁니다. 터미널 CLI에서는 `comedy env`가 목록을 보여 주고, `comedy env discover`, `comedy env test <name or id>`, 그리고 REPL의 `/env`(`/env discover`)가 있습니다.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git과 GitHub: 브랜치, 풀 리퀘스트, 이슈, 액션, PR 지켜보기

파일 창의 Git 상자와 GitHub 창입니다(`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). GitHub를 바꾸거나, 푸시하거나, 작업을 버리는 일은 먼저 묻습니다.

- **기본적으로 GitHub CLI(`gh`)를 사용하며, 설정에서 끌 수 있습니다.** 기본적으로(**설정 → 모델 및 키**의 **기본으로 GitHub CLI(gh) 사용**) Comedy Harness는 GitHub 도구의 인증(`gh auth token`은 메모리에만 두고 페이지에는 절대 노출하지 않습니다)과 GitHub HTTPS `git push` / `git pull` / `git clone`(`gh auth git-credential`을 통해, AI가 `run_command`로 실행하는 명령도 포함)을 GitHub CLI로 처리합니다. 셸을 다시 시작하기 전이라도 표준 Windows 설치 폴더에 있는 `gh`를 알아봅니다. `gh`가 아직 설치되지 않았거나 로그인되지 않았으면, Comedy Harness가 복사할 수 있는 OS별 설정 안내를 보여 줍니다(Windows에서는 `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git`, `auth status`). GitHub CLI는 선택 사항입니다. **설정 → 모델 및 키**나 GitHub 창에서 끄면 Personal Access Token(내 PC에 봉인되어 저장), `GITHUB_TOKEN` / `GH_TOKEN`, 또는 Git 자체의 자격 증명을 대신 쓸 수 있습니다.
- **브랜치.** 브랜치 전환기로 전환하고(`origin`에만 있는 브랜치는 따라가도록 체크아웃됩니다), 만들고, 삭제하고(병합되지 않은 작업을 강제로 삭제할 때는 다시 묻습니다), `origin`의 최신 기본 브랜치를 현재 브랜치로 병합해 올 수 있습니다.
- 두 목록 옆의 **모두 스테이지**와 **모두 스테이지 해제**(병합 충돌 중인 파일은 제외), 그리고 메시지 칸에서 Ctrl+Enter로 커밋. Git이 일하는 동안 버튼이 기다리므로 한 번 더 눌러도 두 번 커밋되지 않습니다.
- **스태시**: 저장(추적하지 않는 파일 포함), 파일별로 내용 보기, **적용**(변경 사항을 되살리고 스태시는 유지), 꺼내기(pop), 버리기(drop). 메시지 상자의 브랜치 메뉴에는 검색과 **모든 브랜치…**가 있습니다.
- **병합 충돌**: 표시줄에 충돌 중인 파일이 나열되며, **AI에게 해결 요청**(양쪽이 의도한 것을 모두 살리고, 표시를 지우고, 파일을 스테이징)과 **병합 중단**이 있습니다.
- **diff에 검토 메모 남기기.** 파일 diff의 아무 줄에나 메모를 남길 수 있습니다("AI가 이 줄을 어떻게 바꾸면 좋을까요?"). **AI에게 보내기**는 그 메모를 모두 커밋하지 않은 변경에 대한 하나의 검토로 보냅니다.
- **GitHub 창, 탭 4개:**
  - **풀 리퀘스트**: 목록, 검색, 필터(내 것, 검토 요청됨), 만들기, 체크아웃. 검사, 댓글, 검토, 검토 스레드(해결 처리 가능)가 담긴 상세 보기. 병합(스쿼시, 병합, 리베이스), 자동 병합, 초안 ↔ 준비 완료, 승인, 변경 요청 또는 댓글, 개별 줄에 대한 댓글.
  - **이슈**: 목록, 읽기, 만들기, 댓글, 닫기, 다시 열기.
  - **액션**: 작업과 실패한 단계가 담긴 워크플로 실행, 작업 로그(또는 로그를 첨부한 **AI에게 수정 요청**), **실패한 작업 다시 실행**.
  - **저장소**: 내 저장소(검색 가능)와 **복제**(원하면 프로젝트로 추가).
- **복제하지 않고 AI가 할 수 있는 일:** 저장소의 파일, 코드, 커밋 읽기(`github_code`), 릴리스 보기, 쓰기, 게시(`github_releases`), 당신을 기다리는 것 확인(`github_inbox`), 저장소 만들기와 포크. `forge_code`, `forge_releases`, `forge_inbox`는 GitLab, Gitea, Forgejo, Codeberg에서 같은 일을 합니다. 계획 모드에서는 보기만 합니다.
- **PR 배지.** 채팅의 브랜치에 풀 리퀘스트가 있으면 상단 표시줄에 실시간 배지가 나타납니다: `#number`, 상태 점(검사 통과, 실패, 실행 중, 병합됨, 닫힘), 그리고 풀 리퀘스트를 지켜보고 있으면 눈 아이콘(CI 자동 수정이 켜져 있으면 번개 아이콘). 마우스를 올리면 제목과 상태가 보이고, 클릭하면 GitHub 창에서 그 풀 리퀘스트가 열립니다. 브랜치를 전환하면 따라가며, SSH나 WSL 폴더, 좁은 창에서는 표시되지 않습니다.
- **PR 지켜보기.** 풀 리퀘스트 상세 보기의 **PR 지켜보기**는 Comedy Harness가 실행되는 동안 1분마다 검사합니다(채팅당 지켜보는 풀 리퀘스트는 하나). `/autofix-pr [number]`는 CI 자동 수정을 켠 채 시작합니다. 검사가 실패하거나, 새 검토 댓글이 달리거나, 브랜치에 병합 충돌이 생기거나, 모든 검사가 통과하거나, 풀 리퀘스트가 병합되거나 닫히면 지켜보기가 이를 기록하고 데스크톱 앱이 알림을 표시합니다. 지켜보기가 활성인 동안 앱은 이런 이벤트를 15초마다 가져옵니다. 풀 리퀘스트가 병합되거나 닫히면 지켜보기가 끝나며, 채팅을 삭제해도 끝납니다.
  - **CI 자동 수정**: 검사가 실패하거나, 검토 댓글이 달리거나, 충돌이 생기면 앱이 지켜보는 채팅에 수정 프롬프트를 알아서 보냅니다(답변이 아직 진행 중이면 대기열에 들어갑니다). 프롬프트에는 실패한 검사와 실패한 작업 로그의 끝부분, 파일과 줄이 있는 해결되지 않은 검토 댓글, 또는 해결할 충돌이 담기며, AI가 수정하고, 테스트하고, 커밋하고, 푸시합니다. 자동 수정이 없으면 이벤트는 알림일 뿐입니다. AI는 `github_watch_pr`(`status`)로 지켜보기를 읽고 `autofix-pr` 가이드를 따를 수도 있습니다.
  - **자동 보관**: 풀 리퀘스트가 병합되거나 닫히면 채팅의 고정이 풀리고 보관됨으로 표시됩니다(아직은 사이드바에 남아 있으며, 보관 보기는 아직 없습니다).
- **AI의 도구**, 모든 모델에서 쓸 수 있습니다:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, 그리고 `auto_fix`와 `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  저장소는 폴더의 `origin`입니다(또는 `repository: "owner/repo"`). 읽기는 묻지 않습니다(매번 묻기일 때는 제외). GitHub를 바꾸는 일, 복제, `auto_fix`가 있는 지켜보기는 Turbo가 아니면 먼저 묻습니다. 자세한 사용법은 `git-github` 가이드가 설명합니다.
- **터미널 CLI:** `comedy pr`(열린 풀 리퀘스트. `comedy pr closed` 또는 `all`), `comedy pr status`, `comedy pr <number>`. REPL에서는 `/pr`, `/branch`(목록, 또는 `/branch <name>`으로 전환), `/autofix-pr [number]`가 있습니다.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## AI 전용 브랜치, 테스트, 풀 리퀘스트

Comedy Harness는 앱과 CLI에서 모든 모델이 이 규칙을 지키도록 코드로 강제합니다(`lib/gitflow.js`, `lib/testgate.js`):

- **main에서는 작업하지 않습니다.** 저장소가 메인 브랜치에 있으면 AI는 첫 변경 전에 새 브랜치를 받습니다. 이름은 요청에서 따오며 다른 브랜치의 스타일을 따릅니다. 커밋하지 않은 변경도 함께 옮겨집니다. 다른 브랜치에 있다면 그대로 머뭅니다. "main에서 바로 작업해"라고 하면 브랜치를 요청할 때까지 이 채팅에서는 거기서 파일을 바꿉니다. "main에 커밋해"는 그 메시지에만 적용됩니다. **설정 → 일반**에서 규칙을 끌 수도 있습니다.
- **언제든 이름을 바꾸세요.** 브랜치는 메시지 상자에 표시됩니다. 클릭하면 이름을 바꾸거나 다른 브랜치로 전환할 수 있습니다. 푸시나 풀 리퀘스트 전에는 AI가 직접 알맞은 이름을 붙여야 합니다(`rename_branch`).
- **전체 테스트가 먼저입니다.** `git commit`과 풀 리퀘스트는 전체 테스트(`npm test`, `pytest`, `cargo test`…)가 정확히 이 내용으로 통과할 때까지 기다립니다. 테스트 파일 하나만 실행했거나 마지막 변경 전에 실행한 것은 인정되지 않습니다. 다른 이유로 실패하면 AI가 물어보며, "그래도 커밋해"라고 하면 통과됩니다.
- **그다음 물어봅니다.** 원격이 있는 저장소를 바꾼 작업이 끝나면 풀 리퀘스트를 열지, 커밋만 할지, 나중에 할지 묻습니다.
- **그다음 CI를 기다립니다.** 푸시, 풀 리퀘스트, 병합 뒤에 AI는 시키지 않아도 검사가 끝나기를 기다린 다음 마칩니다(GitHub, GitLab, Gitea). 메시지 상자 위의 줄에 몇 개가 끝났는지 표시됩니다. **그만 기다리기**, 직접 보낸 메시지, "CI를 기다리지 마"라는 말로 기다림이 끝나며, 한 시간이 지나도 끝납니다. 실패한 검사는 로그의 끝부분과 함께 옵니다. 오류 없이 중지된 검사(예: macOS 머신이 끝내 오지 않은 경우)는 AI가 원인을 살펴보고 한 번만 다시 실행합니다. 또 중지되거나 사람이 중지했다면, 결과가 없는 이유와 AI가 한 일, 지금 할 수 있는 일을 답변에서 알려 줍니다. CI가 없는 프로젝트에서는 기다리지 않습니다(`lib/ciwait.js`, `public/ciresult.js`).

직접 하는 커밋과 푸시는 절대 막지 않습니다.

---

← [숨은 플러그인](plugins.md) · [전체 페이지](README.md) · [권한과 안전](permissions.md) →
