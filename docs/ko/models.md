<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.ko.md) · [전체 페이지](README.md)

# 모델과 제공업체

로컬 Ollama 모델, 이 PC의 다른 모델 서버, 36개 클라우드 제공업체, 가격, 생각 노력 수준, 그리고 작은 로컬 모델도 도구를 쓸 수 있도록 Comedy Harness가 하는 일을 설명합니다.

**이 페이지의 내용:** [모델 제공업체](#model-providers) · [모델 서버와 가격](#model-servers-and-prices) · [클라우드 모델의 생각 노력 수준](#thinking-effort-for-cloud-models) · [로컬 모델의 컨텍스트 창은 이 PC에 맞춰집니다](#context-window-for-local-models-follows-this-pc) · [로컬 모델의 도구 호출](#tool-calling-with-local-models) · [작은 모델: 견고한 호출, 맡은 일에 집중하기, 정직하게 끝내기](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## 모델 제공업체

**설정 → 모델 및 키**에서 제공업체를 고르고 키를 붙여 넣으면, 그 모델이 모델 선택기에 나타납니다. 키는 이 PC의 `settings.json`에만 저장되고, 로컬 서버가 추가하며(페이지는 키를 전혀 보지 못합니다), 해당 제공업체에만 전송됩니다. Windows에서는 Windows 계정으로 **저장될 때 암호화**됩니다(DPAPI, `lib/secrets.js`). API 키, 웹 검색 키, MCP 서버의 환경 변수와 헤더에 들어 있는 토큰이 대상입니다. 이 PC의 내 Windows 계정만 다시 읽을 수 있으므로, 복사한 `settings.json`에는 쓸 수 있는 키가 없습니다(다른 PC나 계정에서는 키가 없는 것으로 취급되니 다시 붙여 넣으세요). 이전에 저장한 키는 다음 시작 때 암호화됩니다. 키를 저장하기 전에 제공업체에 그 키를 확인합니다(`lib/keycheck.js`). 여기에서도 `comedy keys add`에서도 거부된 키는 저장하지 않습니다. 모델을 실행하지 않으며 비용도 들지 않습니다. 인터넷이 없으면 키를 저장하고, 확인하지 못했다고 앱이 알려 줍니다. NVIDIA와 OpenCode Go는 실제 요청이 있기 전에는 키를 보지 않으므로, 잘못된 키는 첫 채팅에서야 드러납니다.

| API 방식 | 제공업체 |
|---|---|
| OpenAI 호환 | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot(+CN), Kimi for Coding, Z.AI(+Coding CN), Qwen Token Plan(3개 지역), Xiaomi MiMo(+토큰 플랜 3개), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen과 Go, Cloudflare Workers AI와 AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic(Claude), MiniMax(+CN) |
| OpenAI Responses | Meta(Llama) |

Cloudflare와 Azure의 기본 URL에는 채워 넣어야 하는 `{PLACEHOLDER}`(계정 ID, 게이트웨이 ID, 리소스 이름)가 들어 있습니다. 자사 앱으로만 로그인할 수 있는 구독(GitHub Copilot, ChatGPT/Codex, Radius)은 포함되지 않습니다.

**모델 메뉴** 맨 위에는 **최근 사용** 그룹이 있습니다. 마지막으로 답한 모델 5개입니다(고르기만 해서는 들어가지 않습니다. `settings.json`의 `recentModels`). 스크롤해서 볼 모델이 6개를 넘으면 표시되고, 필터링하는 동안은 숨겨져서 검색하면 모델이 한 번씩만 나옵니다. **Auto Router**(`router:auto`, CLI에서는 `--model router:auto`)는 턴마다 필요에 따라 모델을 고릅니다: 이미지나 동영상, 도구와 코딩, 메시지 길이, 간단한 질문, 그리고 오프라인일 때의 로컬 Ollama 모델. 한 턴 안의 후속 도구 호출은 그 턴을 시작한 모델에 그대로 머뭅니다. 나만의 규칙은 `virtualModels`에 넣습니다(`lib/router.js`). 모델 버튼에는 Auto가 마지막 턴을 어디로 보냈는지(`→ <model>`)가 표시되고, 툴팁에는 그 이유가 나옵니다. 최근 사용한 모델 옆의 x는 목록에서 빼고, **지우기**는 목록을 비웁니다. 고정하지 않은 모델에는 채팅처럼 포인터를 줄에 올리면 일반 핀 버튼이 나타나고, 누르면 모델이 맨 위에 고정됩니다(`pinnedModels`). 마우스 오른쪽 버튼으로 클릭해도 됩니다. **고정됨** 아래의 채워진 핀을 누르면 고정이 풀립니다. 메뉴를 열 때마다 각 창이 두 목록을 다시 읽으므로, 다른 창에서 쓴 모델도 여기에 나옵니다.

<a id="model-servers-and-prices"></a>

## 모델 서버와 가격

모두 설정 → 모델 및 키에 있습니다. 여기 있는 어느 것도 저절로 무언가를 다운로드하지 않습니다.

- **이 PC의 모델 서버**(`lib/localengines.js`, **이 PC의 모델 서버…**). Ollama 외에도 LM Studio(포트 1234), llama.cpp의 `llama-server`와 `llama serve` 라우터(8080, 9931), vLLM(8000)을 일반적인 포트에서 찾아내며, **서버 추가**로 이 PC의 다른 OpenAI 호환 서버를 주소로 추가할 수 있습니다. 이 PC 자신의 주소(127.0.0.1, localhost, ::1)만 시도하며, 네트워크에 있는 것은 스캔하지 않습니다. 이 서버들의 모델은 컨텍스트 창과 할 수 있는 일이 함께 모델 메뉴에 표시되고, 서버가 지원하면 **로드** / **내리기**도 작동합니다. `GET /api/local-engines`, `POST /api/local-engines/load`와 `/unload`. Strata도 찾으며, **이 PC의 Strata**에 추가할 수 있는 저장된 프로필이 표시됩니다. **Comedy Harness를 열 때 시작**을 켠 서버는 Ollama처럼 앱을 열 때 해당 포트에서 아무것도 응답하지 않으면 자동으로 시작되고, 앱을 닫으면 5초 안에 멈춥니다(Comedy Harness가 시작한 것만, Ollama 포함. 직접 시작한 서버는 그대로 둡니다). Strata는 `strata runtime start --profile <profile>`, LM Studio는 `lms server start`, 그 밖의 서버는 시작했던 명령(또는 추가할 때 입력한 시작 명령)으로 시작합니다(`lib/serverstart.js`). **중지**를 누르면 실행 중이거나 시작 중인 서버가 끝나고 메모리가 다시 비워집니다. Strata와 LM Studio는 자체 명령으로(LM Studio 창은 열린 채로 둡니다), 그 밖의 서버는 해당 포트의 프로그램과 그 프로그램이 시작한 모든 것을 종료해 멈춥니다. Docker나 WSL 안, SSH 너머의 서버는 건드리지 않으며, 어디에서 중지할지 앱이 알려 줍니다(`lib/serverstop.js`, `POST /api/local-engines/stop`). 각 서버는 해당 포트의 프로그램과 그것을 시작한 프로그램으로 찾은, 서버를 실행하는 앱의 이름(Strata, Jan, KoboldCpp, LM Studio 등)으로 표시되고, 안의 엔진(llama.cpp, vLLM)은 이름 아래에 표시됩니다(`lib/serverapps.js`). 터미널에서는 `comedy models servers`로 보고 저장하고, `comedy models start <name>`으로 저장한 서버를 시작해 Enter를 누를 때까지(또는 앱이 열려 있는 동안) 계속 실행하고, `comedy models stop <name>`으로 멈춥니다.
- **제공업체에 로그인**(`lib/provideroauth.js`, **제공업체에 로그인…**, 터미널 채팅의 `/login`과 `/logout`). API 키 대신(또는 함께) OAuth 로그인을 제공하는 제공업체를 위한 기능입니다. Comedy Harness에는 자체 OAuth 앱이 없습니다. 제공업체에 앱을 등록하고 그 클라이언트 ID, 주소, 스코프를 입력합니다. 로그인은 브라우저(PKCE) 또는 제공업체 페이지에 입력하는 코드로 하며, 토큰은 `settings.json`에 봉인되어 저장되고 저절로 갱신됩니다.
- **가격 및 지출…**(`lib/modelcatalog.js`). **models.dev에서 모델 정보를 최신으로 유지**(기본으로 켜져 있음. 앱이 시작할 때 요청하므로 서버만 단독으로 이 일 때문에 온라인에 접속하는 일은 없습니다)는 컨텍스트 창, 100만 토큰당 가격, 새 모델을 models.dev에서 하루에 최대 한 번 읽어 `models-catalog.json`에 보관합니다. 이 버전에 내장된 목록은 대체용이며 오프라인에서도 쓰이고, 내가 직접 정한 `modelPricing`이 우선합니다. 제공업체가 비용을 알려 주지 않을 때 `/cost`는 이 가격으로 추정합니다. 같은 창에 지출 한도도 있습니다.

<a id="thinking-effort-for-cloud-models"></a>

## 클라우드 모델의 생각 노력 수준

- **노력 수준**(모델 메뉴의 끔, 자동, 낮음, 중간, 높음, 또는 `/think`)은 이제 로컬 모델뿐 아니라 생각하는 클라우드 모델에서도 작동합니다. Anthropic에는 생각 예산이 전달되고(도구를 쓰는 동안 API가 요구하므로, 생각한 내용이 답변마다 함께 돌려보내집니다), Responses API에는 `reasoning.effort`, OpenRouter에는 `reasoning` 설정, Gemini와 다른 Chat Completions 제공업체에는 `reasoning_effort`가 전달됩니다(끔은 제공업체가 허용하는 곳에서 생각을 끕니다). 설정을 거부하는 모델에는 설정 없이 다시 요청하며, 그러면 메뉴에 그 모델은 생각 제어가 없다고 표시됩니다. 제목과 요약은 제공업체의 기본값을 씁니다.
- 통신 형식은 `public/wire.js`에 있으며, 앱과 CLI가 함께 씁니다.

<a id="context-window-for-local-models-follows-this-pc"></a>

## 로컬 모델의 컨텍스트 창은 이 PC에 맞춰집니다

Ollama는 GPU 메모리에서 기본 창을 고르고(24GiB 미만이면 4k) Ollama 앱에는 이를 조절하는 슬라이더가 있습니다. Comedy Harness는 그 숫자를 베끼지 않고 Ollama에 물어봅니다. 그 숫자는 에이전트 작업에는 너무 작기 때문입니다(한 턴이 5k 가까이에서 시작합니다). `lib/ollamactx.js`는 각 모델 자체의 한도와 크기(`/api/show`, `/api/tags`), 컨텍스트 토큰 하나가 KV 캐시에서 차지하는 비용(gemma4:e4b는 16KiB로, Ollama가 기록하는 크기와 일치), 그리고 Ollama가 감지한 GPU(서버 로그, 대체로 `nvidia-smi`)를 읽습니다. GPU에 여유 있게 들어가는 모델은 거기에 들어가는 창을 받고(모델 자체의 한도까지, 최대 256k), GPU를 가득 채우는 모델은 어차피 일부가 CPU에서 실행되므로 RAM에 들어가는 만큼, 최대 32k를 받으며, 16k 미만은 없습니다. Ollama 자체 설정에서 더 큰 값을 정했다면 그 값을 따릅니다. 창은 설정 슬라이더 값에서 시작하여 채팅이 길어짐에 따라 여전히 커집니다. 설정 → 모델 및 키에서 GPU, RAM, 각 모델의 창을 볼 수 있고, 숫자는 `GET /api/ollama/limits`에 있습니다. 6GiB 노트북 GPU에서는 설치된 모든 모델이 32k가 되며(전과 같습니다), 이제 모델 자체의 한도도 지켜집니다.

<a id="tool-calling-with-local-models"></a>

## 로컬 모델의 도구 호출

일부 로컬 모델은 "앱 만들어 줘"라는 요청에 도구를 쓰지 않고 튜토리얼로 답했습니다. 그 이유와, 이제 Comedy Harness가 이를 어떻게 다루는지 설명합니다. OpenCode Desktop의 에이전트 코드는 Reverse Engineer Anything로 읽었습니다. REA가 `opencode-cli.exe`를 열고, `.bun` 섹션에서 번들된 JavaScript를 꺼냈으며, REA의 JavaScript 분석기가 모듈을 지도로 그렸습니다. 아이디어마다 Comedy Harness 자체의 요청을 캡처해서 모델에 다시 재생하며 시험했습니다.

- **로컬 모델용 짧은 프롬프트.** OpenCode는 짧은 기본 프롬프트에 제공하는 도구마다 한 줄씩 안내를 더해 시스템 프롬프트를 만듭니다. Comedy Harness는 에이전트 턴마다 로컬 모델에게 약 12 KB의 규칙(톤 태그, 말장난, 농담, 답변 스타일…)을 보내고 있었습니다. 그 프롬프트를 qwen2.5-coder:7b에 재생하면 네 번 중 네 번 튜토리얼이 돌아왔습니다. 짧은 에이전트 프롬프트에서는 도구 호출이 나왔고, 앱에서는 같은 모델이 파일을 쓰고 실행까지 했습니다. 에이전트, 목표, 부스트, 계획 모드의 로컬 모델은 이제 짧은 프롬프트를 받습니다. 가이드는 필요한 턴(톤 태그, 말장난, 농담)에 다시 붙고, 숨은 플러그인의 메모도 여전히 메시지 옆에 갑니다.
- **작은 시작 도구 세트**가 모든 모델에 적용됩니다(2026-11-20부터. 아래 "필요할 때 불러오는 도구와 가이드" 참고): 일상적인 도구는 불러와 있고, 나머지는 모델이 이름으로 호출하거나 `find_tool`로 찾을 때 불러옵니다. 이전 채팅은 하네스가 직접 찾아봅니다.
- **컨텍스트 창이 프롬프트와 함께 커집니다.** Ollama는 `num_ctx`에 들어가지 않는 프롬프트의 앞부분을 말없이 버리는데, 그 앞부분에 지침과 도구가 있습니다. 에이전트 턴은 이미 5k 토큰 가까이에서 시작하므로, 예전의 고정 8k는 파일 몇 번 쓰면 꽉 찼습니다. 이제 창은 8k 단위로 커지며, 모델이 지원하는 한도(OpenCode처럼 Ollama에서 읽음)와 32k까지, 설정이 요구하면 그 이상으로도 커집니다. 바뀔 때마다 모델을 다시 불러오므로 한 채팅 안에서는 줄어들지 않습니다. 토큰 계량기에는 실제 한도가 표시됩니다.
- **도구 호출 복구**(OpenCode의 타입이 있는 재시도 가능 도구 오류), `public/toolrepair.js`에 있습니다:
  - 다른 하네스의 이름(`bash`, `read`, `write`, `edit`, `grep`, `ls`…)이나 인자 이름(`filePath`, `oldString`, `cmd`)으로 한 호출은 Comedy Harness의 도구로 매핑하고, 텍스트로 보낸 숫자나 불리언은 고칩니다.
  - 그래도 잘못된 것은 모델이 고칠 수 있는 오류로 돌려보냅니다: "Tool 'x' not found. Available tools: …" 또는 "Invalid parameters for tool 'x': missing …".
  - 텍스트로 쓴 도구 호출(답변 속 JSON)도 그 이름으로 인식합니다.
- **반복 방지**(OpenCode의 "둠 루프" 점검): 방금 실패한 호출과 똑같은 호출은 다시 실행하지 않습니다. 모델은 앞의 오류를 받고 무언가를 바꾸라는 안내를 받습니다. 파일을 고친 뒤 같은 명령을 다시 실행하는 것은 다른 호출이므로 실행됩니다.
- **반복 알림**(DeepSeek Harness의 것): 방금 성공한 호출을 연달아 다시 하면 이미 가진 결과를 쓰라는 알림을 받으며, 읽기 전용 호출은 세 번째로는 실행하지 않습니다.
- **텍스트로 쓴 호출**도 실행합니다: 답변 속 JSON 도구 호출, 또는 `find_guide honest-testing` / `read_file(calc.js)` 같은 단순한 형태(조회 도구만 해당하므로, 문장이 명령으로 실행되는 일은 절대 없습니다). CLI에서도 작동합니다.

터미널 CLI도 똑같이 합니다: 프롬프트에 맞춘 창 크기, 도구 호출 복구, 반복 방지, 로컬 모델용 짧은 프롬프트.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## 작은 모델: 견고한 호출, 맡은 일에 집중하기, 정직하게 끝내기

4B-8B 모델(gemma4:e4b, qwen2.5-coder:7b)이 무엇을 틀리는지, 그리고 하네스가 모든 모델을 위해 이를 어떻게 다루는지 설명합니다(`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **망가진 도구 호출은 실패 처리가 아니라 복구합니다.** 파싱하기 전에 다음을 고칩니다: 끝에 붙은 쉼표, 주석, 작은따옴표, 따옴표 없는 키, `True`/`None`, 문자열 안의 날 줄바꿈, 역슬래시 하나인 Windows 경로, 문자열 안의 이스케이프되지 않은 따옴표, 빠진 닫는 따옴표와 괄호. 타입도 고칩니다: `"a.js, b.js"`는 목록이 되고, 줄 목록은 텍스트가 되며, 객체로 보낸 `package.json`은 JSON으로 쓰이고, `"12-14"`는 12가 되고, 하나뿐인 편집은 하나짜리 목록이 됩니다. 텍스트로 쓴 호출도 실행됩니다(JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). 그래도 실행할 수 없으면, 오류는 정확한 호출이 담긴 한 줄입니다: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **PC 있는 그대로.** `run_command`는 `&&`가 없는 Windows PowerShell 5.1을 씁니다. `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep`은 다시 써서 실행합니다(결과에 어떻게 실행했는지 적힙니다). 프롬프트에는 설치된 것(Node, npm, git. Python은 없음)이 적혀 있습니다. 없는 패키지에는 쉬운 다음 단계가 하나 주어지고("chalk를 설치합니다. 사용자에게 먼저 묻습니다. 그다음 다시 실행합니다"), 없는 로컬 파일은 없는 패키지와 구별하며, Windows의 "Python was not found" 스토어 메시지는 설명해 줍니다. 존재하지 않는 경로에는 "Did you mean src/utils.js?"가 나옵니다.
- **작업 메모리와 메모장.** 사용자의 작업, 이번 턴에 한 일, 아직 남은 일은 최신성이 도움이 되도록 모든 요청의 마지막 도구 결과 뒤에 고정됩니다. 오래된 긴 도구 결과는 한 줄짜리 이정표(`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`)가 되고, 최근 몇 개(로컬 모델은 4개, 클라우드 모델은 10개)는 그대로 남으며, 나중에 수정하기 전에 읽은 파일은 낡은 것으로 표시됩니다. 화면의 채팅에는 모든 것이 남아 있습니다.
- **루프는 돌기 전에 멈춥니다.** 이번 턴에 이미 실패한 똑같은 호출에는 `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.`가 붙습니다. 같은 시도를 다른 말로 한 것(같은 `old_string`, 같은 명령)은 두 번 실패하면 멈추고, 연속 세 번 실패하면 "추측을 멈추고 먼저 살펴보라"가 나옵니다. 편집이나 명령이 성공하면 이것이 초기화되므로, 고친 뒤 테스트를 다시 실행하는 것은 언제나 됩니다.
- **접근 방식 바꾸기.** 모든 AI는 어떤 방법이 충분히 시도해도 여전히 실패하거나 잘못 나오면(계속 돌아오는 오류, 확인해 보니 틀린 결과) 그것을 반복하지 말고, 더 믿을 만한 방법으로 바꾸고 이유를 한 줄로 말하라고 안내받습니다. 예를 들어 SVG 그라데이션이나 필터가 렌더링되지 않는 이미지는 HTML/CSS로 다시 만듭니다. 이 규칙의 짧은 버전이 작은 로컬 모델에게 전달됩니다(`public/textrules.js`의 `SWITCH_RULE`). 앱과 CLI.
- **도구 사용 강제 모드.** 작업이 남아 있는데 도구 호출 없이 끝난 답변은 턴을 끝내는 대신 SYSTEM 알림을 받습니다: 알려 놓고 하지 않은 단계("이제 테스트를 실행하겠습니다"), 사용자에게 적어 준 명령, 오류 뒤의 사과, 열려 있는 작업 목록 단계, 실패한 실행 직후의 "모든 테스트 통과", 텍스트로 지어낸 도구 결과. 이런 알림은 최대 세 번, 턴마다 모두 합쳐 여섯 번까지입니다.
- **"완료" 전에 점검합니다.** 코드가 바뀌었으면 하네스는 이름이 바뀐 함수가 프로젝트 어딘가에서 옛 이름으로 아직 쓰이는지 찾아(`main.js:1: const { getTotal } = …`) 그곳을 고치게 하고, 마지막 변경 뒤 아무것도 실행되지 않았으면 프로젝트의 검사(`npm test`, `node main.js`, `python -m pytest`)를 실행하게 합니다. 알림을 다 썼는데도 작업이 여전히 망가져 있으면 답변은 분명한 메모로 끝납니다: "Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1."
- **설치는 채팅이 아니라 다운로드 가드를 거칩니다.** 가드가 켜져 있으면(기본값) 모든 모델은 작업에 필요할 때 설치 명령을 실행하라고 안내받습니다. 그러면 Comedy Harness가 멈추고 정확한 명령과 함께 사용자에게 묻고, "아니요"이면 모델은 멈추고 무엇이 없는지 말합니다. ("먼저 물어보라"는 안내까지 받았을 때 gemma4:e4b는 채팅에서 물어보고 멈췄는데, 다운로드 하나에 두 번 묻는 셈이었습니다.) 가드가 꺼져 있으면 모델은 `ask_user`로 먼저 묻습니다.
- **기능을 지워서 속이지 않기.** `require()`로 불러온 ES 모듈 전용 패키지(chalk 6: `chalk.green is not a function`)에는 정확한 해결책(`require('chalk').default`)과 "그것을 쓰는 코드를 지우지 말라"가 주어집니다. 전에는 쓰이던 불러온 패키지를 안 쓰게 만드는 편집은 결과에 그렇게 적힙니다("chalk is still imported but no longer used… put it back and fix the real cause").
- **들여쓰기.** `read_file`은 각 줄 앞에 `    7  `을 출력하는데, 작은 모델은 이 공백을 들여쓰기로 셉니다. 편집은 모델이 블록을 납작하게 만들었더라도 각 줄을 파일 자체의 들여쓰기로 되돌려 놓으며(줄 단위), 줄 범위 편집도 마찬가지입니다.
- 모델이 하네스 자체의 메모를 그대로 따라 쓰면 답변에서 그 메모를 지웁니다.
- **내가 이름을 말한 파일은 내 파일입니다.** 작업 폴더의 파일 이름이 들어 있는 메시지(`fix math.js`)에는 그 파일이 어디에 있는지, 라이브러리나 패키지나 웹사이트가 아니라 프로젝트의 파일이라는 것, 그리고 그 파일을 읽으라는 메모가 붙습니다. 모르는 단어를 웹에서 검색하는 조회는 이 경우 건너뜁니다. gemma4:e4b가 프로젝트의 `math.js`를 열지 않고 "math.js" 라이브러리를 웹에서 검색한 적이 있습니다. 앱과 CLI.
- **검색 대신 쓰는 파일 패턴.** 패턴이 `*.js`(또는 `**/*.ts`)인 `search_files`는 그 파일들을 이름으로 나열합니다. 전에는 파일 안에서 텍스트 "*.js"를 찾았고, 자동화가 `math.js`가 있는데도 ".js 파일 없음"이라고 보고했습니다. 폴더 부분이 있는 글롭(`src/*.ts`, `**/*.ts`)도 이제 Windows에서 일치합니다.
- 도우미의 도구 결과 아래에 고정되는 작업 메모는 지시문의 첫 줄만 인용합니다. 한 줄짜리 파일 뒤에 전체를 인용했더니 검토자의 체크리스트가 그 파일의 내용으로 오해되었기 때문입니다.

---

← [에이전트와 모드](agents.md) · [전체 페이지](README.md) · [내장 도구](tools.md) →
