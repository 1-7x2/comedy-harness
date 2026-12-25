<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 훅, 확장 프로그램, 저장 공간

Comedy Harness를 확장하는 방법(훅, 확장 프로그램, 사이드카, 웹훅, 채널)과, 저장 공간, 시간 추적, 메모리를 깔끔하게 유지하는 방법을 설명합니다.

**이 페이지의 내용:** [훅](#hooks) · [확장 프로그램, 사이드카, 웹훅, 채널](#extensions-sidecars-webhooks-and-channels) · [저장 공간, 추적, 메모리 관리](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## 훅

AI가 일하는 여러 지점에서 실행되는 내 명령(또는 웹 주소)으로, 앱과 CLI의 모든 AI에 적용됩니다(`lib/hooks.js`). `~/.comedy/hooks.json`은 내 것이고, 프로젝트의 `.comedy/hooks.json`은 사용자 지정 → 규칙에서 허용한 뒤에만 실행되며 파일이 바뀌면 다시 묻습니다.

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

훅은 이벤트를 표준 입력으로 JSON 형태로(또는 POST 본문으로) 받습니다: `event`, `session_id`, `workspace`, 그리고 해당할 때는 `tool_name`, `tool_input`, `tool_output` 또는 `prompt`(`COMEDY_EVENT`, `COMEDY_TOOL`, `COMEDY_FILE`도 설정됩니다). **종료 코드 2**는 동작(도구 호출, 또는 입력 상자에 그대로 남는 메시지)을 멈추며, stderr로 출력한 내용이 그 이유가 됩니다. stdout의 JSON은 `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`처럼 지시할 수 있고, 일반 텍스트는 AI에게 주는 메모입니다. `matcher`는 도구 이름에 대한 정규 표현식입니다. 명령은 `run_command`처럼(PowerShell로) 실행됩니다. 실패하거나 시간이 초과된 훅은 아무것도 멈추지 않습니다.

**이벤트**(`HOOK_EVENTS`, `lib/hooks.js`에 있음): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation`, `ElicitationResult`. 터미널 CLI도 이제 앱과 같은 이벤트를 같은 필드로 발생시킵니다(`WorktreeCreate`, `WorktreeRemove`, `FileChanged`만 빼고 전부이며, 이 셋은 앱의 워크트리와 감시하는 파일에 대해 서버가 발생시킵니다). `comedy run --output-format stream-json --include-hook-events`는 실행된 각 훅을 이벤트로 출력합니다.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## 확장 프로그램, 사이드카, 웹훅, 채널

내 코드로 Comedy Harness에 기능을 더하는 네 가지 방법입니다. 모두 이 PC에서 코드를 실행하므로 내가 승인하기 전에는 아무것도 시작되지 않으며, 승인은 정확히 그 파일에 대한 것입니다. 파일을 바꾸면 다시 묻습니다. 브라우저 버전과 데스크톱 앱에서 모두 작동합니다(경로는 `lib/extroutes.js`에 있습니다). 앱에서는 사용자 지정 → **확장 프로그램 및 사이드카**에 확장 프로그램(켜기/끄기, 프로젝트 자체 확장 프로그램의 **신뢰**, 확장 프로그램의 패널), 사이드카(**승인**, **시작**, **중지**, **다시 시작**, **로그**), 내 답을 기다리는 채널의 질문, 폴더의 Git 포지가 나열되고 **확장 프로그램 다시 불러오기**도 있습니다. 설정 → 일반 → **웹훅…**에서는 수신기와 그 규칙을 편집하고 최근 전달 내역을 볼 수 있습니다.

- **확장 프로그램**(`lib/extensions.js`): `~/.comedy/extensions/`의 ESM 파일(`*.mjs` 또는 `<name>/index.mjs`), 프로젝트의 `.comedy/extensions/`(내 승인과 신뢰한 폴더가 필요), 또는 켜 둔 플러그인의 `extensions/` 폴더에 있습니다. 확장 프로그램은 `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels`, `compaction`을 내보냅니다(또는 `defineMod({…})`). 터미널 채팅의 `/reload` 또는 `POST /api/reload`는 다시 시작하지 않고 확장 프로그램을 다시 불러옵니다. `GET /api/extensions?workspace=…`는 목록을 보여 주고, `POST /api/extensions/trust`(`workspace`, `key`, `trust`)는 하나를 승인하며, `POST /api/extensions/toggle`은 하나를 켜거나 끕니다.
- **사이드카**(`lib/sidecars.js`): 앱 옆에서 계속 실행해 두는 프로그램입니다. `sidecar.json`이 `~/.comedy/sidecars/<name>/`나 켜 둔 플러그인에 있으면 `command`, `args`, `cwd`, `env`, `autoStart`, `restart`를 적을 수 있습니다(비정상 종료한 사이드카는 1초 뒤에 다시 시작되고, 간격이 두 배씩 늘어 최대 60초까지, 기본값으로 최대 10번까지 시도합니다). `GET /api/sidecars`는 상태와 함께 목록을 보여 주고, `POST /api/sidecars/approve`, `start`, `stop`, `restart`로 실행을 제어하며, `GET /api/sidecars/logs?name=…`는 마지막 500줄의 출력을 보여 줍니다.
- **수신 웹훅**(`lib/webhooks.js`): 별도의 수신기이며 기본으로 꺼져 있습니다. `settings.json`에 `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`를 적습니다. `host`를 바꾸지 않으면 이 PC 안에서만 열려 있습니다. 규칙에는 `path`, 받아들일 `events`(전부는 `*`), `secret`, 그리고 `action`이 있습니다: `notify`(메모), `automation`(내 자동화 중 하나를 실행, `automationId`), `cli`(내 `prompt`, `permission`, `model`로 헤드리스 실행) 중 하나입니다. 규칙에 `allowUnsigned`가 없으면 요청에 유효한 HMAC-SHA256 서명(GitHub의 `X-Hub-Signature-256` 방식)이 있어야 합니다. `GET /api/webhooks/deliveries`는 최근 100건의 전달 내역을 보여 줍니다.
- **채널**(`lib/channels.js`): 플러그인, 확장 프로그램, 사이드카가 등록하는 채팅 어댑터(예를 들어 메신저 앱)로, 메시지를 받고, 답하고, 메시지로 도구 호출 승인을 요청할 수 있습니다. `GET /api/channels`는 채널과 답을 기다리는 것들을 나열하고, `POST /api/channels/<id>/approval`(`id`, `decision`)은 답을 보냅니다.
- **다른 Git 호스트.** GitHub 도구 외에도 AI에게는 `forge_prs`, `forge_issues`, `forge_checks`, `forge_repos`가 있으며, **GitLab**(설치되어 있으면 `glab`, 아니면 설정의 토큰이나 `GITLAB_TOKEN`)과 **Gitea / Forgejo**(설정의 토큰이나 `GITEA_TOKEN` / `FORGEJO_TOKEN`)에서도 작동합니다. 어느 쪽인지는 폴더의 `git remote`로 정하고, 자체 호스팅 서버는 `forges` 설정에 넣습니다(`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…`는 폴더가 어느 호스트에 있는지, 로그인되어 있는지 알려 줍니다(`lib/forge.js`). `comedy ci-init`는 누군가 이슈나 풀 리퀘스트에 `/comedy`라고 쓰면 Comedy Harness 터미널 에이전트를 실행하는 워크플로 `.github/workflows/comedy.yml`을 만듭니다(`--dry-run`은 출력만, `--force`는 덮어쓰기, `--out`, `--trigger`, `--model`, `--perm`, `--max-turns`로 바꿀 수 있습니다). 저장소의 Secrets에 AI 제공업체 키를 추가하세요.

<a id="storage-traces-and-memory-upkeep"></a>

## 저장 공간, 추적, 메모리 관리

- **저장 공간과 정리**(`lib/retention.js`). `GET /api/storage`는 Comedy Harness가 보관 중인 것 가운데 정리할 수 있는 것을 보여 주고, `POST /api/storage/clean`(`dryRun`, `categories`, `retentionDays`)은 그것을 지웁니다. `retentionDays`(`settings.json`에서 기본 30일, `0`은 안 함: 기간으로는 아무것도 지우지 않음)보다 오래된 파일만 지워집니다: `.comedy/outputs/`의 너무 큰 도구 출력, 고아가 된 체크포인트 사본, 오래된 스냅숏 데이터, 오래된 AI 스크린숏, 오래된 명령의 출력. 채팅과 설정은 절대 건드리지 않습니다. 서버가 켜져 있는 동안에는 가끔 저절로 정리도 실행됩니다. 앱에서는 설정 → 일반 → **저장소 및 트레이스…**에서 무엇을 보관하는지, 얼마나 오래 보관하는지(7일에서 1년, 또는 안 함), 그리고 **지금 정리**를 쓸 수 있으며, 지울 만큼 오래된 것이 없으면 그 이유를 알려 줍니다.
- **시간 추적**(`lib/telemetry.js`). 각 턴의 단계(모델 불러오기, 첫 토큰, 생성, 도구, 훅, 압축)는 키와 토큰을 제거한 채 데이터 폴더의 `telemetry/<chat>.json`에 스팬으로 보관됩니다. `GET /api/telemetry?sessionId=…`로 읽습니다. `otlpEndpoint`(OTLP/HTTP JSON 수집기 주소)를 설정하지 않는 한 이 PC 밖으로 나가는 것은 없으며, 기본값은 비어 있습니다. 터미널 채팅도 같은 스팬을 기록하고, 앱의 `/insights`는 마지막 몇 턴의 시간 폭포 그래프로 끝납니다. 엔드포인트는 설정 → 일반 → **저장소 및 트레이스…**에 있습니다.
- **메모리 정리(Auto-Dream)**(`lib/memorystore.js`). `POST /api/memories/consolidate`(`dryRun`, `apply`, `useModel`, `staleDays`)는 중복된 메모리를 합치고, 둘이 서로 어긋나면 더 새로운 쪽을 택하며, 오래된 것을 정리합니다. `dryRun`이면 보고만 합니다. `settings.json`의 `"memoryConsolidation"`은 앱이 유휴 상태일 때 이를 저절로 실행합니다(기본으로 켜져 있음). 앱의 메모리 창에는 **유휴 상태에서 통합(Auto-Dream)**과 **지금 통합**이 있고, 후자는 실행하기 전에 무엇이 바뀔지 보여 줍니다. 채팅에서만 다루며, [저장된 정보와 프로젝트 메모리](features.md#memory)는 절대 고쳐 쓰지 않습니다.
- **터미널.** AI의 `read_terminal` 도구는 터미널 창에 열어 둔 터미널의 끝부분을 읽습니다(읽기 전용, 최대 500줄, `GET /api/terms/recent?id=…&lines=…`). `"persistentTerminals": true`이면 셸과 그 스크롤백이 백그라운드 호스트에서 유지되어 서버를 다시 시작해도 살아남습니다(설정 → 일반 → **앱을 다시 불러와도 터미널 계속 실행**). 메시지 상자에서 `@terminal`은 터미널의 최근 출력을 첨부합니다.
- **Auto Router 레이블.** `router:auto`일 때 터미널 채팅은 한 턴에 어떤 모델을 골랐고 이유가 무엇인지 출력하고(`auto → <model>`) 그 레이블을 상태 줄에 유지합니다. 앱에서는 모델 버튼에 표시됩니다.
- **Git 없는 업데이트.** 소스 폴더가 없는 설치에서는 `GET /api/self-update/plan`이 대신 GitHub 릴리스를 제안할 수 있습니다. 파일 이름과 크기를 알려 주고, `POST /api/self-update/confirm`(`confirm: true`, `tag`)을 호출하기 전에는 아무것도 다운로드하지 않으며, 다운로드한 파일은 설치하기 전에 릴리스의 `SHA256SUMS`와 대조합니다. 일치하지 않으면 삭제합니다. 앱에서는 업데이트 버튼이 먼저 파일 이름과 크기를 알려 주며 묻습니다.
- **샌드박스 정리.** `POST /api/sandbox/cleanup`(`all: true`)은 Windows 샌드박스 사용자가 프로젝트용으로 받은 폴더 권한을 회수합니다(위의 OS 샌드박스 참고): 설정 → 권한 → **샌드박스 폴더 권한 정리**.

---

← [슬래시 명령](commands.md) · [전체 페이지](README.md) · [새로운 기능과 역사](changelog.md) →
