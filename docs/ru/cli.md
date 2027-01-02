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

[← Comedy Harness](../../README.ru.md) · [Все страницы](README.md)

# Терминальный CLI и команды

Терминальный CLI, все слэш-команды приложения и терминального чата, а также `!command`, теги, ветки, передача и экспорт.

**Содержание:** [Терминальный CLI](#terminal-cli) · [Слэш-команды](#slash-commands) · [`!command`, теги, ветки, передача и экспорт](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## Терминальный CLI

`comedy`: тот же агент в терминале, теперь гораздо ближе к приложению:

- **Выводит ответ потоком** по мере написания (сначала «Thinking… 1.2k tokens»). **Esc или Ctrl+C останавливает** ответ и выполняющуюся команду; если ничего не выполняется, двойное Ctrl+C завершает работу.
- **Поле сообщения, как в приложении** (`lib/cli/messagebox.js`), внизу чистого экрана. **Enter** отправляет, **Shift+Enter** (или Ctrl+J, или `\` и Enter) начинает новую строку, а стрелки ходят по тексту и по прежним сообщениям. `/` и `@` открывают свои меню, а **Tab** принимает серую подсказку. Длинная вставка превращается в короткую метку. **Ctrl+G** открывает текст в вашем редакторе, **Shift+Tab** меняет режим, **Alt+P** разрешения.
- **Пишите, пока ИИ работает:** ваше сообщение будет прочитано после текущего шага, а ответ продолжается над полем.
- **Чаты сохраняются вместе с чатами приложения** (`sessions/`), так что они видны на боковой панели приложения, и продолжить можно из любого: `comedy -c` продолжает самый новый чат в папке, `comedy --resume [id]` выбирает один, `comedy sessions` перечисляет их, `/resume <id>` переключает.
- **Те же правила, воспоминания, свои инструкции, правила разрешений, хуки, Sandbox и контрольные точки**, что и в приложении, и инструменты приложения: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (помощники работают по одному), кости, монета, калькулятор, файлы Office и заметки Obsidian.
- `comedy "why do the tests fail?"` задаёт вопрос и остаётся в чате; `-p "<prompt>"` (или `run`) отвечает и выходит; `echo "…" | comedy run -` читает запрос из канала; `--output-format json` (один объект результата) или `stream-json` (одно событие на строку) для скриптов; `--max-turns`, `--effort`, `--yes` (как Turbo; загрузки по-прежнему спрашивают), `--perm sandbox`, `--no-save`. Неизвестный параметр вызывает ошибку, а не пропускается молча.
- Ваши сохранённые слэш-запросы работают в REPL (`/review the parser`), как и `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- Новое в REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy` и команды руководств `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. Из оболочки: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. Инструменты GitHub, Окружений, предпросмотра и рабочего стола работают и в `run`, и в REPL.
- Ещё команды из оболочки: `comedy trust [list|status|session|restrict|revoke] [path]` (какие папки могут загружать собственную настройку), `comedy ci-init` (рабочий процесс GitHub для `/comedy` в задачах и пул-реквестах), `comedy sessions --archived`.
- Ваши собственные агенты-помощники и `isolation: "worktree"` работают и в `delegate_task` CLI. `--title "<name>"` называет новый чат.
- Anthropic и Responses API теперь работают в CLI (результаты инструментов из одного ответа раньше возвращались отдельными сообщениями, что Anthropic отвергает).
- **И то, что умеет окно приложения**: `comedy settings` показывает, что настраивает окно настроек, и меняет это (`comedy settings style concise` или `/settings` в чате). `comedy export-all` и `comedy import-all <file>` (с `--vault` и заметки вашего хранилища Obsidian) переносят всё на другой ПК, `comedy storage [clean]` и `comedy crash-log` делают то же, что и кнопки. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` и `comedy mcp add <name> <address>` меняют то, что меняют боковая панель и **Настройка**. `/browser` читает страницу или ищет в интернете, а `/chess` играет против вашей модели: партию, начатую в терминале, можно продолжить в приложении, и наоборот.
- **Block Cascade, пока вы ждёте**: нажмите Ctrl+T, пока пишется ответ, или введите `/block-cascade`. Игра останавливается, когда ответ готов или ИИ о чём-то спрашивает, и из ответа ничего не теряется. Окну нужно 42 столбца и 23 строки.
- `comedy upgrade` обновляет сам Comedy Harness (только когда `main` на GitHub новее и всё зелёное; папка с исходниками должна быть на `main` без незафиксированных изменений). `comedy acp` запускает его как агента ACP для IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` подключает IDE на вашем ПК. `/offline` перечисляет то, что не будет работать без интернета; баннер пишет «offline», когда его нет.
- **Ход Рассуждений**: `/trace` показывает, что ИИ думал, делал и видел в последнем ходе; `/trace save [file]` и `comedy run "…" --trace run.jsonl` записывают его в формате JSON Lines.

<a id="slash-commands"></a>

## Слэш-команды

Полную таблицу всех команд, их других имён и того, где каждая работает (приложение, терминал или IDE), смотрите на странице [Слэш-команды](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …` и `!command` (см. [`!command`, теги, ветки, передача и экспорт](#command-tags-branches-handoff-and-export))

Ещё в приложении:

- **Окружения и настройка**: `/env` (Окружения), `/doctor` (Проверка Настройки), `/add-dir [path]` (ещё одна папка, в которой может работать этот чат; без пути вы выбираете сами).
- **Git и GitHub**: `/pr` (окно GitHub; `/pr 12` открывает пул-реквест #12, `/pr issues|actions|repos` открывает другую вкладку), `/autofix-pr [number]` (наблюдать за пул-реквестом этой ветки или #number с включённым Автоисправлением CI), `/branch` (блок Git на вкладке «Файлы»; `/branch <name>` переключает), `/diff` (вкладка «Файлы»).
- **Чат**: `/fork` (этот чат в новый), `/focus` (режим фокуса включить или выключить), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (циклы сеанса), `/copy` (последний ответ в буфер обмена), `/status` (модель, режим и разрешение, папка и окружение, ветка, отслеживание PR, циклы), `/rename …` (как `/title`), `/clear` (новый чат, как `/new`), `/reload-skills` (перечитать навыки и настройку).
- **Руководства**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` загружают это руководство и запускают работу. Название руководства в вашем сообщении (или `@skill:code-review`) по-прежнему загружает его само.

В чате терминального CLI (REPL) есть также: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (последний ответ в буфер обмена) `/clear` и по одной команде на каждое новое руководство: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Ещё в терминальном чате: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (см. [`!command`, теги, ветки, передача и экспорт](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, теги, ветки, передача и экспорт

В приложении и в терминальном чате (REPL); маршруты сервера названы. Ничто из этого не меняет способ сохранения чата: это по-прежнему те же файлы в `sessions/`.

- **`!command`** сам запускает команду оболочки, без обращения к модели: `!git status`. Она проходит через те же проверки, что и `run_command` ИИ (пресет разрешений, список запретов, Защита Загрузок спрашивает первой), печатает вывод и код завершения и добавляет в чат короткую заметку `[Shell] $ …` (вывод обрезается на 4000 символах), чтобы следующий ответ ИИ знал, что вы видели. В приложении наберите `!git status` в поле сообщения: вывод показывается в чате карточкой **Shell** (код завершения, время), а команда, о которой спрашивают ваши разрешения, сначала получает обычное одобрение (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** помечает чат ярлыком (`/tag -<name>` убирает один). **`/archive`** скрывает его из списков чатов, не удаляя, **`/unarchive`** возвращает, а `comedy sessions --archived` перечисляет скрытые. `POST /api/sessions/tag`, `POST /api/sessions/archive` и `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export` или `tag`) делают то же самое для приложения; `GET /api/sessions?archived=1|0` фильтрует список. В приложении: правый щелчок по чату → **В Архив** или **Теги…** (теги показываются в списке как `#tag`), **Показать Архив** под списком чатов и **Выбрать Несколько Чатов…** (фильтр по заголовку или `#tag`), чтобы заархивировать, пометить, экспортировать или удалить сразу несколько. `comedy sessions --all` (или `/sessions all`) показывает все чаты, а не только 25 последних.
- **Ветки.** `/edit <prompt>` заменяет ваше последнее сообщение, а `/retry` задаёт вопрос для последнего ответа заново; прежняя версия сохраняется как ветка, а не выбрасывается. `/tree` перечисляет ветки, `/tree <n>` переключает на одну, а `/tree summarize <n>` просит модель пересказать ветку и переносит пересказ в ту, на которой вы находитесь (`public/sessiontree.js`). В приложении `/tree` открывает ветки с кнопками **Переключиться на Ветку** и **Перенести Сводку в Эту Ветку**, а «Изменить» и «Повторить» сохраняют прежние версии как ветки (‹ › у сообщения). Чат с ветками, созданными в терминале, открывается на своей текущей ветке и сохраняет остальные.
- **`/handoff <next goal>`** начинает новый чат на основе этого: показывается сфокусированный черновик (о чём просили, ключевые решения, затронутые файлы, выполненные команды, неудавшиеся шаги, на чём остановились, а также краткий пересказ модели, если модель включена), и по вашему «да» он становится первым сообщением нового чата, связанного со старым (`handoffFrom`). В приложении черновик открывается в окне для правки, с пересказом модели (включён по умолчанию; снимите галочку, чтобы пропустить обращение к модели), а **Начать Новый Чат** отправляет его.
- **`/compact <focus>`** сворачивает чат и говорит, что сохранить: `/compact keep the API decisions`. Приложение и CLI.
- **Экспорт.** `GET /api/export?format=json|html|md` (добавьте `&ids=<chat>,<chat>` для нескольких чатов и `&sanitize=1`, чтобы сначала скрыть секреты и личные пути) отдаёт JSON для импорта, одну автономную страницу HTML или Markdown. В терминале `/export-html [file] [--sanitize]` сохраняет текущий чат как такую страницу HTML (`lib/exporthtml.js`). В приложении **⇅ Импорт / экспорт → Экспорт** предлагает **Формат** (JSON, HTML или Markdown) и **Скрыть секреты и личные пути** (по умолчанию отмечено), а `/export html redact` (или `md`, `json`) делает это для открытого чата. **Импорт** читает все эти файлы обратно: **⇅ Импорт / экспорт → Импорт**, `/import <file>` в терминале или `comedy sessions import <file>` (`lib/chatimport.js`). Подходят и ход рассуждений (`.jsonl`), и шахматная партия (`.pgn`). Всё содержимое чата есть только в JSON; из других файлов возвращается то, что в них показано.

---

← [Разрешения и безопасность](permissions.md) · [Все страницы](README.md) · [Слэш-команды](commands.md) →
