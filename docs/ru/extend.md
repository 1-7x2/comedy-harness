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

[← Comedy Harness](../../README.ru.md) · [Все страницы](README.md)

# Хуки, расширения и хранилище

Способы расширить Comedy Harness (хуки, расширения, сайдкары, вебхуки и каналы) и то, как он поддерживает порядок в хранилище, трассах времени и памяти.

**Содержание:** [Хуки](#hooks) · [Расширения, сайдкары, вебхуки и каналы](#extensions-sidecars-webhooks-and-channels) · [Хранилище, трассы и уход за памятью](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Хуки

Ваши собственные команды (или веб-адреса), которые выполняются в определённые моменты работы ИИ, для любого ИИ в приложении и CLI (`lib/hooks.js`). `~/.comedy/hooks.json` ваш; `.comedy/hooks.json` проекта выполняется только после того, как вы разрешите его в «Настройка → Правила», и спрашивает снова при изменении файла.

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

Хук получает событие в виде JSON на стандартном вводе (или как тело POST): `event`, `session_id`, `workspace`, а также `tool_name`, `tool_input`, `tool_output` или `prompt`, где это применимо (`COMEDY_EVENT`, `COMEDY_TOOL` и `COMEDY_FILE` тоже заданы). **Код завершения 2** останавливает его (вызов инструмента или сообщение, которое остаётся в поле), причиной служит то, что он вывел в stderr. JSON на stdout может сказать `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`; простой текст становится заметкой для ИИ. `matcher`: регулярное выражение для имени инструмента. Команды выполняются как `run_command` (PowerShell). Хук, который упал или превысил время, ничего не останавливает.

**События** (`HOOK_EVENTS` в `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` и `ElicitationResult`. Терминальный CLI теперь вызывает те же события, что и приложение, с теми же полями (все, кроме `WorktreeCreate`, `WorktreeRemove` и `FileChanged`, которые сервер вызывает для worktree и наблюдаемых файлов приложения). `comedy run --output-format stream-json --include-hook-events` печатает каждый сработавший хук как событие.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Расширения, сайдкары, вебхуки и каналы

Четыре способа дополнить Comedy Harness своим кодом. Каждый запускает код на вашем ПК, поэтому ничто не стартует, пока вы не одобрите, а одобрение относится именно к этому файлу: измените файл, и он спросит снова. Они работают в браузерной версии и в настольном приложении (маршруты находятся в `lib/extroutes.js`). В приложении «Настройка → **Расширения и Сайдкары**» перечисляет расширения (включены или выключены, **Доверять** для собственных расширений проекта, их панели), сайдкары (**Одобрить**, **Запустить**, **Остановить**, **Перезапустить**, **Журнал**), вопросы каналов, ожидающие вас, и сервис Git папки, с кнопкой **Перезагрузить Расширения**; «Настройки → Общие → **Вебхуки…**» правит слушателя и его правила и показывает последние доставки.

- **Расширения** (`lib/extensions.js`): файлы ESM в `~/.comedy/extensions/` (`*.mjs` или `<name>/index.mjs`), в `.comedy/extensions/` проекта (нужны ваше согласие и доверенная папка) или в папке `extensions/` включённого плагина. Расширение экспортирует `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` или `compaction` (или `defineMod({…})`). `/reload` в терминальном чате или `POST /api/reload` загружает их заново без перезапуска. `GET /api/extensions?workspace=…` перечисляет их, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) одобряет одно, а `POST /api/extensions/toggle` включает или выключает одно.
- **Сайдкары** (`lib/sidecars.js`): программа, постоянно работающая рядом с приложением. В `sidecar.json` в `~/.comedy/sidecars/<name>/` или во включённом плагине заданы `command`, `args`, `cwd`, `env`, `autoStart` и `restart` (сайдкар после сбоя запускается снова через 1 секунду, с удвоением до 60, по умолчанию не более 10 раз). `GET /api/sidecars` перечисляет их с состоянием, `POST /api/sidecars/approve`, `start`, `stop` и `restart` управляют ими, а `GET /api/sidecars/logs?name=…` показывает последние 500 строк вывода.
- **Входящие вебхуки** (`lib/webhooks.js`): отдельный слушатель, по умолчанию выключен. В `settings.json`: `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; он остаётся на вашем ПК, пока вы не измените `host`. У правила есть `path`, принимаемые `events` (`*`: все), `secret` и `action`: `notify` (заметка), `automation` (запустить одну из ваших автоматизаций, `automationId`) или `cli` (безголовый запуск с вашим `prompt`, его `permission` и `model`). Запрос должен нести действительную подпись HMAC-SHA256 (в стиле `X-Hub-Signature-256` у GitHub), если только правило не говорит `allowUnsigned`. `GET /api/webhooks/deliveries` показывает последние 100 доставок.
- **Каналы** (`lib/channels.js`): адаптеры чатов, которые регистрирует плагин, расширение или сайдкар (скажем, мессенджер), могут получать сообщения, отвечать и просить вас одобрить вызов инструмента сообщением. `GET /api/channels` перечисляет их и то, что ждёт ответа; `POST /api/channels/<id>/approval` (`id`, `decision`) отвечает.
- **Другие хосты Git.** Помимо инструментов GitHub, у ИИ есть `forge_prs`, `forge_issues`, `forge_checks` и `forge_repos`, которые работают и с **GitLab** (`glab`, если установлен, иначе токен в настройках или `GITLAB_TOKEN`), и с **Gitea / Forgejo** (токен в настройках или `GITEA_TOKEN` / `FORGEJO_TOKEN`), выбираются по `git remote` папки; собственный хост добавляется в настройку `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` сообщает, на каком хосте находится папка и выполнен ли вход (`lib/forge.js`). `comedy ci-init` записывает `.github/workflows/comedy.yml`, рабочий процесс, который запускает терминального агента Comedy Harness, когда кто-то пишет `/comedy` в задаче или пул-реквесте (`--dry-run` печатает его, `--force` перезаписывает, `--out`, `--trigger`, `--model`, `--perm` и `--max-turns` меняют); добавьте ключ провайдера ИИ в Secrets репозитория.

<a id="storage-traces-and-memory-upkeep"></a>

## Хранилище, трассы и уход за памятью

- **Хранилище и очистка** (`lib/retention.js`). `GET /api/storage` показывает, что Comedy Harness хранит и что можно очистить, а `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) удаляет это. Уходят только файлы старше `retentionDays` (по умолчанию 30, в `settings.json`; `0` значит «никогда»: ничего не удаляется по возрасту): слишком большие выводы инструментов в `.comedy/outputs/`, осиротевшие копии контрольных точек, старые данные снимков, старые снимки экрана ИИ и вывод старых команд. Чаты и настройки никогда не затрагиваются. Очистка также запускается сама время от времени, пока сервер работает. В приложении: «Настройки → Общие → **Хранилище и Трассы…**» (что хранится, как долго: от 7 дней до года или «никогда», и **Очистить Сейчас**, который объясняет причину, если нет ничего достаточно старого для удаления).
- **Трассы времени** (`lib/telemetry.js`). Шаги каждого хода (загрузка модели, первый токен, генерация, инструменты, хуки, сжатие) сохраняются как интервалы в `telemetry/<chat>.json` в папке данных, без ключей и токенов. `GET /api/telemetry?sessionId=…` читает их. Ничто не покидает ваш ПК, пока вы не зададите `otlpEndpoint` (адрес сборщика OTLP/HTTP JSON); по умолчанию он пуст. Терминальный чат записывает те же интервалы, а `/insights` в приложении заканчивается каскадом времени последних ходов чата. Адрес находится в «Настройки → Общие → **Хранилище и Трассы…**».
- **Уход за памятью (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) объединяет дубли воспоминаний, оставляет более новое утверждение, когда два расходятся, и вычищает старые; с `dryRun` он только сообщает. `"memoryConsolidation"` в `settings.json` запускает это само, когда приложение простаивает (включено по умолчанию). В окне «Память» приложения: **Объединять в Простое (Auto-Dream)** и **Объединить Сейчас**, который сначала показывает, что изменится. Это касается только «Из Чатов»: [«Сохранённые Сведения» и «Память Проекта»](features.md#memory) никогда не переписываются.
- **Терминалы.** Инструмент ИИ `read_terminal` читает конец терминала, открытого у вас на панели «Терминалы» (только чтение, до 500 строк; `GET /api/terms/recent?id=…&lines=…`). С `"persistentTerminals": true` оболочки и их история прокрутки живут в фоновом хосте и переживают перезапуск сервера («Настройки → Общие → **Не закрывать терминалы при перезагрузке приложения**»). В поле сообщения `@terminal` прикрепляет недавний вывод терминала.
- **Метка Auto Router.** С `router:auto` терминальный чат печатает, какую модель он выбрал для хода и почему (`auto → <model>`), и сохраняет эту метку в строке состояния. Приложение показывает её на кнопке модели.
- **Обновления без Git.** Для установки без папки исходников `GET /api/self-update/plan` может предложить выпуск GitHub: он называет файл и его размер, ничего не скачивается, пока не будет `POST /api/self-update/confirm` (`confirm: true`, `tag`), а загрузка перед установкой сверяется с `SHA256SUMS` выпуска. При несовпадении она удаляется. В приложении кнопка «Обновить» сначала спрашивает, называя файл и его размер.
- **Очистка Sandbox.** `POST /api/sandbox/cleanup` (`all: true`) забирает обратно разрешения для папок, выданные пользователю песочницы Windows для проектов (см. песочницу ОС выше): «Настройки → Разрешения → **Очистить Разрешения Песочницы для Папок**».

---

← [Слэш-команды](commands.md) · [Все страницы](README.md) · [Что нового и история](changelog.md) →
