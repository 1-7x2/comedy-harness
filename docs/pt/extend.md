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

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Hooks, extensões e armazenamento

Formas de estender o Comedy Harness (hooks, extensões, sidecars, webhooks e canais) e como ele mantém o armazenamento, os traces de tempo e a memória em ordem.

**Nesta página:** [Hooks](#hooks) · [Extensões, sidecars, webhooks e canais](#extensions-sidecars-webhooks-and-channels) · [Armazenamento, traces e manutenção da memória](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hooks

Comandos seus (ou endereços da web) que rodam em pontos do trabalho da IA, para toda IA do app e da CLI (`lib/hooks.js`). O `~/.comedy/hooks.json` é seu; o `.comedy/hooks.json` de um projeto só roda depois que você o permite em Personalizações → Regras, e pergunta de novo quando o arquivo muda.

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

Um hook recebe o evento como JSON na entrada padrão (ou como corpo de um POST): `event`, `session_id`, `workspace` e, onde se aplicam, `tool_name`, `tool_input`, `tool_output` ou `prompt` (`COMEDY_EVENT`, `COMEDY_TOOL` e `COMEDY_FILE` também são definidos). **O código de saída 2** o interrompe (a chamada da ferramenta, ou a mensagem, que continua na caixa), com o que ele imprimiu no stderr como motivo. O JSON na saída padrão pode dizer `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`; texto simples é uma nota para a IA. O `matcher` é uma expressão regular para o nome da ferramenta. Os comandos rodam como o `run_command` (PowerShell). Um hook que falha ou estoura o tempo não interrompe nada.

**Os eventos** (`HOOK_EVENTS` em `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` e `ElicitationResult`. A CLI de terminal agora dispara os mesmos eventos que o app, com os mesmos campos (todos, exceto `WorktreeCreate`, `WorktreeRemove` e `FileChanged`, que o servidor dispara para as worktrees e os arquivos monitorados do app). `comedy run --output-format stream-json --include-hook-events` imprime cada hook que rodou como um evento.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Extensões, sidecars, webhooks e canais

Quatro formas de acrescentar algo ao Comedy Harness com o seu próprio código. Cada uma executa código neste PC, então nada começa até você aprovar, e uma aprovação vale para aquele arquivo exato: se você mudar o arquivo, ele pergunta de novo. Funcionam na versão para navegador e no app desktop (as rotas estão em `lib/extroutes.js`). No app, Personalizações → **Extensões e Sidecars** lista as extensões (ligadas ou desligadas, **Confiar** para as do próprio projeto, seus painéis), os sidecars (**Aprovar**, **Iniciar**, **Parar**, **Reiniciar**, **Registros**), as perguntas dos canais que esperam por você e o servidor Git da pasta, com **Recarregar Extensões**; Configurações → Geral → **Webhooks…** edita o listener e suas regras e mostra as entregas recentes.

- **Extensões** (`lib/extensions.js`): arquivos ESM em `~/.comedy/extensions/` (`*.mjs` ou `<name>/index.mjs`), no `.comedy/extensions/` de um projeto (precisa do seu OK e de uma pasta confiável) ou na pasta `extensions/` de um plugin ativado. Uma extensão exporta `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` ou `compaction` (ou `defineMod({…})`). `/reload` no chat do terminal, ou `POST /api/reload`, as carrega de novo sem reiniciar. `GET /api/extensions?workspace=…` as lista, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) aprova uma e `POST /api/extensions/toggle` liga ou desliga uma.
- **Sidecars** (`lib/sidecars.js`): um programa mantido em execução ao lado do app. Um `sidecar.json` em `~/.comedy/sidecars/<name>/` ou em um plugin ativado tem `command`, `args`, `cwd`, `env`, `autoStart` e `restart` (um sidecar que travou é iniciado de novo após 1 segundo, dobrando o intervalo até 60, no máximo 10 vezes por padrão). `GET /api/sidecars` os lista com o seu estado, `POST /api/sidecars/approve`, `start`, `stop` e `restart` os controlam, e `GET /api/sidecars/logs?name=…` mostra as últimas 500 linhas de saída.
- **Webhooks de entrada** (`lib/webhooks.js`): um listener separado, desligado por padrão. No `settings.json`, `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; ele fica neste PC, a menos que você mude o `host`. Uma regra tem um `path`, os `events` que aceita (`*` para todos), um `secret` e uma `action`: `notify` (uma nota), `automation` (executa uma das suas Automações, `automationId`) ou `cli` (uma execução headless com o seu `prompt`, a sua `permission` e o seu `model`). Uma requisição precisa trazer uma assinatura HMAC-SHA256 válida (no estilo do `X-Hub-Signature-256` do GitHub), a menos que a regra diga `allowUnsigned`. `GET /api/webhooks/deliveries` mostra as últimas 100 entregas.
- **Canais** (`lib/channels.js`): adaptadores de chat que um plugin, uma extensão ou um sidecar registra (um app de mensagens, por exemplo) podem receber mensagens, responder e pedir que você aprove uma chamada de ferramenta por mensagem. `GET /api/channels` os lista e mostra o que espera por uma resposta; `POST /api/channels/<id>/approval` (`id`, `decision`) responde.
- **Outros servidores Git.** Além das ferramentas do GitHub, a IA tem `forge_prs`, `forge_issues`, `forge_checks` e `forge_repos`, que também funcionam com o **GitLab** (`glab` quando instalado, senão um token nas Configurações ou o `GITLAB_TOKEN`) e o **Gitea / Forgejo** (um token nas Configurações ou o `GITEA_TOKEN` / `FORGEJO_TOKEN`), escolhidos a partir do `git remote` da pasta; um servidor próprio vai na configuração `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` diz em qual servidor uma pasta está e se você está conectado (`lib/forge.js`). `comedy ci-init` grava o `.github/workflows/comedy.yml`, um workflow que executa o agente de terminal do Comedy Harness quando alguém escreve `/comedy` em um problema ou pull request (`--dry-run` o imprime, `--force` o sobrescreve, `--out`, `--trigger`, `--model`, `--perm` e `--max-turns` o alteram); adicione a chave de um provedor de IA nos Secrets do repositório.

<a id="storage-traces-and-memory-upkeep"></a>

## Armazenamento, traces e manutenção da memória

- **Armazenamento e limpeza** (`lib/retention.js`). `GET /api/storage` mostra o que o Comedy Harness guarda e pode ser limpo, e `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) o remove. Só saem os arquivos mais antigos que `retentionDays` (30 por padrão, no `settings.json`; `0` é Nunca: nada sai por idade): saídas de ferramentas grandes demais em `.comedy/outputs/`, cópias de checkpoint órfãs, dados antigos de snapshots, capturas de tela antigas da IA e o que comandos antigos mostraram. Conversas e configurações nunca são tocadas. Uma limpeza também roda sozinha de tempos em tempos enquanto o servidor está no ar. No app: Configurações → Geral → **Armazenamento e Traces…** (o que é guardado, por quanto tempo: de 7 dias a um ano ou Nunca, e **Limpar Agora**, que diz por quê quando não há nada antigo o bastante para remover).
- **Traces de tempo** (`lib/telemetry.js`). As etapas de cada turno (carregamento do modelo, primeiro token, geração, ferramentas, hooks, compactação) são guardadas como spans em `telemetry/<chat>.json` na pasta de dados, sem chaves nem tokens. `GET /api/telemetry?sessionId=…` as lê. Nada sai deste PC a menos que você defina `otlpEndpoint` (o endereço de um coletor JSON OTLP/HTTP); por padrão ele fica vazio. O chat do terminal registra os mesmos spans, e o `/insights` no app termina com uma cascata de tempos dos últimos turnos da conversa. O endpoint fica em Configurações → Geral → **Armazenamento e Traces…**.
- **Limpeza da memória (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) junta memórias duplicadas, deixa a afirmação mais nova valer quando duas discordam e remove as antigas; com `dryRun` ele só relata. O `"memoryConsolidation"` no `settings.json` o executa sozinho quando o app está ocioso (ligado por padrão). Na janela Memória do app: **Consolidar Quando Ocioso (Auto-Dream)** e **Consolidar Agora**, que mostra o que mudaria antes de mudar. Isso só mexe em Das Conversas: [Informações Salvas e Memória do Projeto](features.md#memory) nunca são reescritas.
- **Terminais.** A ferramenta `read_terminal` da IA lê o final de um terminal que você deixou aberto no painel Terminais (somente leitura, até 500 linhas; `GET /api/terms/recent?id=…&lines=…`). Com `"persistentTerminals": true`, os shells e o seu histórico de rolagem ficam em um host em segundo plano e sobrevivem a uma reinicialização do servidor (Configurações → Geral → **Manter os terminais rodando quando o app recarregar**). Na caixa de mensagem, `@terminal` anexa a saída recente de um terminal.
- **Rótulo do Auto Router.** Com `router:auto`, o chat do terminal imprime qual modelo escolheu para um turno e por quê (`auto → <model>`) e mantém esse rótulo na sua linha de status. O app o mostra no botão do modelo.
- **Atualizações sem o Git.** Em uma instalação sem pasta de código-fonte, `GET /api/self-update/plan` pode oferecer uma versão do GitHub: ele indica o arquivo e o seu tamanho, nada é baixado até o `POST /api/self-update/confirm` (`confirm: true`, `tag`), e o download é conferido com o `SHA256SUMS` da versão antes de ser instalado. Se não bater, ele é excluído. No app, o botão Atualizar pergunta antes, indicando o arquivo e o seu tamanho.
- **Limpeza da sandbox.** `POST /api/sandbox/cleanup` (`all: true`) retira as permissões de pasta que o usuário da sandbox do Windows recebeu para os projetos (veja a sandbox do sistema acima): Configurações → Permissões → **Limpar Permissões de Pastas da Sandbox**.

---

← [Comandos de barra](commands.md) · [Todas as páginas](README.md) · [Novidades e histórico](changelog.md) →
