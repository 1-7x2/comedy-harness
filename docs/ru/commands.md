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

[← Comedy Harness](../../README.ru.md) · [Все страницы](README.md)

# Слэш-команды

Все команды `/` в Comedy Harness из одного общего списка: их другие имена, что можно написать после команды и где каждая работает (в приложении, терминальном CLI или IDE через ACP). Наберите `/` в поле сообщения или нажмите Tab в терминальном чате, чтобы найти и выбрать команду, либо выполните `/help` прямо в чате. Про `!command`, флаги оболочки и инструменты чата читайте на странице [Терминальный CLI и команды](cli.md).

**На этой странице:** [Чаты](#chats) · [Modes and models](#modes) · [Код](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Сохранённые запросы](#saved-prompts)

<a id="chats"></a>

## Чаты

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Начать новую беседу |  | ✓ | ✓ | ✓ |
| `/compact` | Сжать старые сообщения, чтобы освободить контекст. Добавьте, что сохранить: /compact &lt;фокус&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Начать новый чат с краткой сводки этого: /handoff &lt;следующая цель&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Ветки этого чата: переключитесь на одну или перенесите сводку |  | ✓ | ✓ |  |
| `/rewind` | Отменить изменения файлов ИИ до какого-то сообщения |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Побочный вопрос об этом чате (не добавляется в него) | your question (обязательно) | ✓ | ✓ | ✓ |
| `/steer` | Пока ИИ работает: он прочитает это на следующем шаге, без остановки (Ctrl+Enter) | what to change (обязательно) | ✓ | ✓ |  |
| `/inject` | Контекст для следующего шага ИИ или для вашего следующего сообщения, без собственного хода | the context (обязательно) | ✓ | ✓ |  |
| `/recap` | Короткий итог этого чата: что сделано и что осталось |  | ✓ | ✓ | ✓ |
| `/context` | Чем заполнено окно контекста, по частям |  | ✓ | ✓ | ✓ |
| `/cost` | Токены, использованные в этом чате (и стоимость, если провайдер её сообщает) |  | ✓ | ✓ | ✓ |
| `/status` | Модель, режим, папка, ветка, отслеживание PR и циклы |  | ✓ | ✓ | ✓ |
| `/insights` | Отчёт о ваших чатах: активность, инструменты, модели, проекты | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Переименовать этот чат: /rename Новое название | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Ответвить этот чат в новый |  | ✓ | ✓ |  |
| `/copy` | Скопировать последний ответ |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Скачать этот чат в формате Markdown |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (обязательно) |  | ✓ |  |
| `/help` | Показать команды |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Сменить режим, в том числе свои: /mode &lt;имя&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Переключиться в режим плана | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Переключиться в режим агента | what to do | ✓ | ✓ | ✓ |
| `/chat` | Переключиться в режим чата (без инструментов файлов/команд) | your message | ✓ | ✓ | ✓ |
| `/goal` | Автономный многошаговый режим цели (запрос необязателен) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Режим буст с глубоким и строгим рассуждением (запрос необязателен) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Интерактивное интервью по архитектуре/дизайну для принятия решений | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Размышление: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Быстрый режим: быстрая модель из настроек или без размышлений (ещё раз: обратно) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Управление локальными моделями Ollama |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Код

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Проверить изменения на ошибки | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Проверить изменения на проблемы безопасности | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Проверить недавно изменённый код на понятность | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Проверить проект целиком | what to check | ✓ | ✓ | ✓ |
| `/e2e` | Сквозные тесты: /e2e запускает их, /e2e что проверить — пишет новый | what to test | ✓ | ✓ | ✓ |
| `/init` | Создать или обновить файл инструкций проекта |  | ✓ | ✓ | ✓ |
| `/deep-research` | Глубоко изучить вопрос: /deep-research тема | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: исследовать приложение, файл или страницу (без текста — вкладка REA) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Открыть текущий проект в IDE / проводнике |  | ✓ |  |  |
| `/doctor` | Проверка настройки: инструменты, Git, GitHub и окружения |  | ✓ | ✓ |  |
| `/env`, `/environments` | Окружения: папки, worktree и удалённые машины |  | ✓ | ✓ |  |
| `/skill-doctor` | Проверить все навыки: что не так и что стоит знать |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Показать изменённые файлы (вкладка «Файлы») |  | ✓ | ✓ | ✓ |
| `/branch` | Ветки Git: /branch открывает их, /branch имя переключает | a branch | ✓ | ✓ |  |
| `/pr` | Пул-реквесты GitHub: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Отслеживать PR этой ветки и автоматически исправлять упавшие проверки: /autofix-pr [номер] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Сменить рабочую папку | a folder | ✓ | ✓ |  |
| `/add-dir` | Разрешить этому чату работать ещё и в другой папке: /add-dir [путь] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Открыть панель интерактивного браузера или перейти по URL | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (обязательно) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (обязательно) |  | ✓ |  |
| `/terminal` | Открыть терминал в рабочей папке (вкладка Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Прочитать текст на прикреплённых изображениях |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Цветовая палитра прикреплённых изображений |  | ✓ | ✓ | ✓ |
| `/ratio` | Формат изображений и видео в этом чате: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Создать PowerPoint: /ppt тема | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Создать документ Word: /doc тема | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Создать таблицу Excel: /sheet что учитывать | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Заметка Obsidian: /note тема, /note add "текст" to Заметка, /note link A and B, /note search слово | the topic | ✓ | ✓ | ✓ |
| `/vault` | Выбрать хранилище Obsidian (Настройки → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Сохранить полезные уроки или SKILL.md из этой сессии | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Передать задачу фоновому агенту: он работает сам (см. вкладку «Агенты») | the task (обязательно) | ✓ | ✓ |  |
| `/loop` | Повторять запрос: /loop 5m запрос, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Запланировать повторяющуюся автоматизацию |  | ✓ | ✓ |  |
| `/workflow` | Запустить сохранённый сценарий: /workflow имя (без имени — список) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Добавить проекты или управлять ими |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Открыть настройку (навыки, правила, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Перезагрузить навыки и настройки |  | ✓ | ✓ | ✓ |
| `/focus` | Включить или выключить режим фокуса (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Открыть терминальный CLI в новом окне (те же чаты) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Команда | Что делает | Что может следовать | Приложение | Терминал | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Точный калькулятор: /calc 15% of 240 | a sum, like 15% of 240 (обязательно) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Бросить кубики: /roll d20, /roll 2d6+3 (без типа — спросит, какой кубик) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Подбросить монетку: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Шахматы против модели этого чата: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Рассказать шутку (без траты токенов) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Шутки: помощник по шуткам и каламбурам прочитает это сообщение (/j или /hj в любом месте) | your joke (обязательно) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Сохранённые запросы

Ваши собственные сохранённые запросы (добавляются в разделе **Настройка → Навыки**) тоже запускаются как `/name` — и в приложении, и в терминальном чате. Всё, что вы напишете после имени, добавляется в конец запроса или подставляется туда, где в нём стоит `$ARGUMENTS`.

---

← [Терминальный CLI и команды](cli.md) · [Все страницы](README.md) · [Хуки, расширения и хранилище](extend.md) →
