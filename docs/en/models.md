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

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Models and providers

Local Ollama models, other model servers on this PC, 36 cloud providers, prices, thinking effort, and what Comedy Harness does so small local models can use tools.

**On this page:** [Model providers](#model-providers) · [Model servers and prices](#model-servers-and-prices) · [Thinking effort for cloud models](#thinking-effort-for-cloud-models) · [Context window for local models follows this PC](#context-window-for-local-models-follows-this-pc) · [Tool calling with local models](#tool-calling-with-local-models) · [Small models: robust calls, staying on task, finishing honestly](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Model providers

Pick a provider in **Settings → Models & Keys**, paste its key, and its models appear in the model picker. Keys are stored only in this PC's `settings.json`, added by the local server (the page never sees them), and sent only to that provider. On Windows they are **encrypted at rest** with your Windows account (DPAPI, `lib/secrets.js`): API keys, web search keys, and the tokens in MCP servers' environment and headers. Only your Windows account on this PC can read them back, so a copied `settings.json` holds no usable keys (on another PC or account they count as missing: paste them again). Keys saved before are encrypted on the next start. Before a key is saved, the provider is asked about it (`lib/keycheck.js`), here and with `comedy keys add`: one it refuses isn't saved. No model runs and nothing is spent. Without internet the key is saved, and the app says that it couldn't be checked. NVIDIA and OpenCode Go don't look at a key before a real request, so there a wrong one shows only in the first chat.

| API style | Providers |
|---|---|
| OpenAI-compatible | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi for Coding, Z.AI (+Coding CN), Qwen Token Plan (3 regions), Xiaomi MiMo (+3 token plans), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen and Go, Cloudflare Workers AI and AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

Cloudflare and Azure base URLs contain a `{PLACEHOLDER}` (account ID, gateway ID or resource name) to fill in. Subscriptions that only their own apps can sign in to (GitHub Copilot, ChatGPT/Codex, Radius) are not included.

**The model menu** has a **Recently Used** group at the top: the last 5 models that answered you (only picking one doesn’t put it there; `recentModels` in `settings.json`). It shows once there are more than 6 models to scroll through, and hides while you filter, so a search lists each model once. An **Auto Router** (`router:auto`, `--model router:auto` in the CLI) picks a model for each turn by what the turn needs: pictures or video, tools and coding, message length, quick questions, and a local Ollama model when you are offline; follow-up tool calls in a turn stay on the model that began it. Your own rules go in `virtualModels` (`lib/router.js`). The model button shows where Auto sent the last turn (`→ <model>`), and its tooltip says why. The x beside a recently used model takes it off the list, and **Clear** empties the list. Every model that isn’t pinned has a plain pin button, shown when the pointer is on its row, like a chat’s: it pins the model at the top (`pinnedModels`), as a right-click does. The filled pin under **Pinned** unpins it. Each window reads both lists again when the menu opens, so a model used in another window is there too.

<a id="model-servers-and-prices"></a>

## Model servers and prices

All in Settings → Models & Keys. Nothing here downloads anything by itself.

- **Model Servers on This PC** (`lib/localengines.js`, **Model Servers on This PC…**). Besides Ollama, LM Studio (port 1234), llama.cpp's `llama-server` and `llama serve` router (8080, 9931) and vLLM (8000) are found on their usual ports, and **Add a Server** takes any other OpenAI-compatible server on this PC by its address. Only this PC's own addresses (127.0.0.1, localhost, ::1) are tried; nothing on the network is scanned. Their models show in the model menu with their context window and what they can do, and **Load** / **Unload** work where the server has them. `GET /api/local-engines`, `POST /api/local-engines/load` and `/unload`. Strata is found too, and **Strata on This PC** lists its saved profiles to add. A server with **Start it when Comedy Harness opens** ticked starts by itself when the app opens and nothing answers on its port, like Ollama, and stops within 5 seconds when the app closes (only what Comedy Harness started, Ollama included; a server you started yourself stays): Strata through `strata runtime start --profile <profile>`, LM Studio through `lms server start`, any other server by the command that started it (or the start command typed when it was added) (`lib/serverstart.js`). **Stop** ends a server that runs or is still starting, and its memory is free again: Strata and LM Studio through their own commands (LM Studio's window stays open), any other server by ending the program on its port with everything it started. A server in Docker, in WSL or behind SSH is left alone, and the app says where to stop it (`lib/serverstop.js`, `POST /api/local-engines/stop`). Each server is named after the app that runs it (Strata, Jan, KoboldCpp, LM Studio…), found from the program on its port and the programs that started it, with the engine inside it (llama.cpp, vLLM) shown under the name (`lib/serverapps.js`). In the terminal, `comedy models servers` lists and saves them, `comedy models start <name>` starts a saved one and keeps it running until you press Enter (or as long as the app is open), and `comedy models stop <name>` stops it.
- **Sign In to a Provider** (`lib/provideroauth.js`, **Sign In to a Provider…**; `/login` and `/logout` in the terminal chat). For a provider that offers OAuth sign-in instead of (or besides) an API key. Comedy Harness has no OAuth app of its own: you register one with the provider and enter its client ID, addresses and scopes. Sign-in happens in your browser (PKCE) or with a code you type on the provider's page; the tokens are sealed in `settings.json` and renewed by themselves.
- **Prices & Spending…** (`lib/modelcatalog.js`). **Keep model details fresh from models.dev** (on by default; the app asks for it when it starts, so a server on its own never goes online for it) reads context windows, prices per million tokens and new models from models.dev at most once a day and keeps them in `models-catalog.json`; the list built into this version is the fallback, offline too, and your own `modelPricing` wins. `/cost` uses these prices for an estimate when the provider doesn't report the cost. The same window has the spend caps.

<a id="thinking-effort-for-cloud-models"></a>

## Thinking effort for cloud models

- **Effort** (Off, Auto, Low, Medium, High at the model menu, or `/think`) now works for cloud models that think, not only local ones: Anthropic gets a thinking budget (its thinking is sent back with each reply, as the API needs during tool use), the Responses API `reasoning.effort`, OpenRouter its `reasoning` setting, Gemini and other Chat Completions providers `reasoning_effort` (Off turns it off where the provider allows). A model that refuses the setting is asked again without it, and the menu then says it has no thinking control. Titles and summaries use the provider's default.
- The wire formats live in `public/wire.js`, shared by the app and the CLI.

<a id="context-window-for-local-models-follows-this-pc"></a>

## Context window for local models follows this PC

Ollama picks a default window from the GPU's memory (4k under 24 GiB) and the Ollama app has a slider for it. Comedy Harness asks Ollama instead of copying that number, which is too small for agent work (a turn starts near 5k): `lib/ollamactx.js` reads each model's own limit and size (`/api/show`, `/api/tags`), what a token of context costs in its KV cache (16 KiB for gemma4:e4b, matching the sizes Ollama logs) and the GPU Ollama detected (its server log; `nvidia-smi` as a fallback). A model that fits on the GPU with room to spare gets the window that fits there (up to its own limit, 256k at most); one that fills the GPU runs partly on the CPU anyway and gets what fits in RAM, at most 32k; never under 16k. A bigger number set in Ollama's own settings is followed. The window still grows with the chat, starting from the Settings slider. Settings → Models & Keys shows the GPU, RAM and each model's window; `GET /api/ollama/limits` has the numbers. On the 6 GiB laptop GPU this gives 32k for every installed model (as before), and models' own limits are now respected.

<a id="tool-calling-with-local-models"></a>

## Tool calling with local models

Why some local models answered "build me an app" with a tutorial instead of using their tools, and what Comedy Harness does about it now. OpenCode Desktop's agent code was read with Reverse Engineer Anything: REA opened `opencode-cli.exe`, the bundled JavaScript was taken out of its `.bun` section, and REA's JavaScript analyzer mapped the modules. Comedy Harness's own requests were captured and replayed to the models to test each idea.

- **A short prompt for local models.** OpenCode builds its system prompt from a short base plus one line of guidance for each tool it offers. Comedy Harness sent local models about 12 KB of rules (tone tags, wordplay, jokes, answer style…) on every agent turn. Replayed to qwen2.5-coder:7b, that prompt got a tutorial four times out of four. A short agent prompt got tool calls, and in the app the same model then wrote the files and ran them. Local models in Agent, Goal, Boost and Plan mode now get the short prompt. The guides come back on the turns that need them (a tone tag, a pun, a joke), and the hidden plugins' notes still go next to each message.
- **A small starting tool set** for every model (since 2026-11-20, see "Tools and guides on demand" below): the everyday tools are loaded, and the rest load when the model calls them by name or finds them with `find_tool`. Earlier chats are looked up by the harness itself.
- **The context window grows with the prompt.** Ollama silently drops the start of a prompt that does not fit `num_ctx`, and the start is where the instructions and tools are. An agent turn already starts near 5k tokens, so the old fixed 8k filled after a few file writes. The window now grows in 8k steps, up to what the model supports (read from Ollama, as OpenCode does) and 32k, or more if Settings asks. It never shrinks within a chat, because every change reloads the model. The token meter shows the real limit.
- **Tool Call repair** (OpenCode's typed, retryable tool errors), in `public/toolrepair.js`:
  - Calls under other harnesses' names (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) or argument names (`filePath`, `oldString`, `cmd`) are mapped to Comedy Harness's tools, and numbers or booleans sent as text are fixed.
  - Anything still wrong goes back to the model as an error it can fix: "Tool 'x' not found. Available tools: …" or "Invalid parameters for tool 'x': missing …".
  - Tool calls written as text (JSON in the reply) are picked up under those names too.
- **Repeat guard** (OpenCode's "doom loop" check): an exact repeat of the call that just failed is not run again. The model gets the earlier error and is told to change something. Running the same command again after fixing a file is a different call and runs.
- **Repeat reminder** (DeepSeek Harness's): the same call that just worked, made again in a row, gets a reminder to use the result it already has; a read-only call is not run a third time.
- **Calls written as text** are run: a JSON tool call in the reply, or a bare `find_guide honest-testing` / `read_file(calc.js)` (look-up tools only, so a sentence is never run as a command). This works in the CLI too.

The terminal CLI does the same: the window sized to the prompt, tool repair, the repeat guard, and a short prompt for local models.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Small models: robust calls, staying on task, finishing honestly

What a 4B–8B model (gemma4:e4b, qwen2.5-coder:7b) gets wrong, and what the harness does about it, for every model (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Broken tool calls are repaired, not failed.** Before parsing: trailing commas, comments, single quotes, unquoted keys, `True`/`None`, raw line breaks in strings, Windows paths with single backslashes, unescaped quotes inside strings, and missing closing quotes and brackets. Types are fixed too: `"a.js, b.js"` becomes a list, a list of lines becomes text, a `package.json` sent as an object is written as JSON, `"12-14"` becomes 12, a lone edit becomes a list of one. A call written as text runs (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). If it still cannot run, the error is one line with the exact call: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **The PC as it is.** `run_command` uses Windows PowerShell 5.1, which has no `&&`; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` are rewritten (and the result says how it ran). The prompt names what is installed (Node, npm, git; no Python). A missing package gets one plain next step ("install chalk; the user is asked first; then run it again"), a missing local file is told apart from a missing package, and Windows' "Python was not found" Store message is explained. A path that does not exist gets "Did you mean src/utils.js?".
- **Working memory vs scratchpad.** The user's task, what this turn has done and what is still open are pinned after the last tool result of every request, where recency helps. Older long tool results become one-line breadcrumbs (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), the latest few (4 for a local model, 10 for a cloud one) stay whole, and a file read before a later edit is marked stale. The chat on screen keeps everything.
- **Loops are stopped before they run.** An identical call that already failed in this turn gets `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` The same attempt in other words (the same `old_string`, the same command) is stopped after two failures, and three failures in a row bring "stop guessing, inspect first". A successful edit or command clears this, so running the tests again after a fix always works.
- **Switch approach.** Every AI is told that when a way of doing something still fails or comes out wrong after a fair try (an error that keeps coming back, or a result it checked and found wrong), it stops repeating it, switches to a more reliable way and says why in one line. A picture whose SVG gradients or filters don't render is redone in HTML/CSS, for example. A short version of the rule goes to small local models (`SWITCH_RULE` in `public/textrules.js`). App and CLI.
- **Force tool mode.** A reply without a tool call while the job is pending gets a SYSTEM nudge instead of ending the turn: an announced step not taken ("I will now run the tests"), a command written out for the user, an apology after an error, open task-list steps, "all tests pass" right after a failing run, or made-up tool results written as text. Up to three such nudges, six in all per turn.
- **Checked before "done".** When code changed, the harness looks for a renamed function still used under its old name anywhere in the project (`main.js:1: const { getTotal } = …`) and asks for those places to be updated, and asks for the project's check to be run when nothing ran since the last change (`npm test`, `node main.js`, `python -m pytest`). If the work is still broken when the nudges run out, the reply ends with a plain note: "Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1."
- **Installs go through the Download Guard, not the chat.** With the guard on (the default), every model is told to run the install command when the task needs it: Comedy Harness stops and asks the user with the exact command, and on "no" the model stops and says what is missing. (Told to "ask first" as well, gemma4:e4b asked in chat and stopped, two asks for one download.) With the guard off, models ask first with `ask_user`.
- **No cheating by deleting the feature.** An ES-module-only package loaded with `require()` (chalk 6: `chalk.green is not a function`) gets the exact fix (`require('chalk').default`) and "do not remove the code that uses it". An edit that leaves an imported package unused when it was used before says so in its result ("chalk is still imported but no longer used… put it back and fix the real cause").
- **Indentation.** `read_file` prints `    7  ` before each line, and small models count those spaces as indentation. Edits put each line back at the file's own indentation (line by line, even when the model flattened the block), also for line-range edits.
- Replies are cleaned of the harness's own notes when a model copies them back.
- **Files you name are your files.** A message that names a file in the working folder (`fix math.js`) gets a note saying where it is, that it is a file of the project and not a library, package or website, and to read it; the lookup that searches the web for an unknown word skips it. gemma4:e4b once searched the web for the "math.js" library instead of opening the project's `math.js`. App and CLI.
- **A file pattern as the search.** `search_files` with `*.js` (or `**/*.ts`) as its pattern lists those files by name; before, it looked for the text "*.js" inside files and an automation reported "no .js files" next to `math.js`. Globs with a folder part (`src/*.ts`, `**/*.ts`) now match on Windows too.
- The task note pinned under a helper's tool results quotes only the first line of its brief: quoted whole after a one-line file, the reviewer's checklist was taken for the file's content.

---

← [Agents and modes](agents.md) · [All pages](README.md) · [Built-in tools](tools.md) →
