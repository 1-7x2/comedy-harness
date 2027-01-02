<p align="center">
  <img src="build/icon.png" width="112" alt="Логотип Comedy Harness">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Среда для ИИ-агентов, которая в первую очередь работает локально: для Ollama и 36 облачных провайдеров моделей.<br>Без входа, без аккаунта, без облачной синхронизации: ваши чаты хранятся как обычные файлы, которые можно экспортировать и импортировать.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Последний релиз" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Статус сборки" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="Лицензия MIT" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/ru/tools.md"><img alt="Встроенные инструменты: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### Установка

**Windows**, в PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** и **Linux**, в терминале:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Команда скачивает установщик самого нового релиза, проверяет его и открывает. Запускайте её снова в любое время, чтобы получить новую версию. Или скачайте файл сами из [Releases](https://github.com/1-7x2/comedy-harness/releases/latest):

| Платформа | Что скачать |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (установщик) или `comedy-harness-<version>-windows-x64.zip` (портативная версия) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` или `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` или `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` или `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, только для чатов) | `comedy-chat-<version>-android.apk` |

Установщики пока не подписаны, поэтому при первом запуске Windows или macOS может показать предупреждение. Файл `SHA256SUMS` в каждом релизе содержит контрольные суммы всех файлов.

Мастер установки также предлагает Ollama, Obsidian, Git и GitHub CLI, ставит CodeGraph и RTK и показывает, как ими пользоваться. Подробнее: [Установка и удаление](docs/ru/install.md#the-setup-and-the-uninstaller).

Терминальный CLI идёт в комплекте: введите `comedy` в терминале. Подробнее в разделе [Установка и запуск](docs/ru/install.md).

Вы здесь впервые? [Руководство](https://1-7x2.github.io/comedy-harness/docs/guide/ru/) показывает основы, и к каждой есть картинка.

### Модели

Локальные модели через [Ollama](https://ollama.com) (а также LM Studio, llama.cpp или vLLM) или 36 облачных провайдеров, например DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral и xAI. Ключи хранятся локально (в Windows они зашифрованы привязкой к вашей учётной записи Windows). Подробнее о [моделях и провайдерах](docs/ru/models.md).

### Агенты

В Comedy Harness пять режимов, которые переключаются рядом с полем сообщения:

- **Агент**: режим по умолчанию: читает, пишет и правит файлы, запускает команды, пользуется браузером и передаёт работу агентам-помощникам
- **План**: только чтение: изучает обстановку и в конце предлагает план на ваше одобрение
- **Цель** (`/goal`): продолжает работать и проверять, пока цель не достигнута
- **Буст** (`/boost`): глубокая архитектурная строгость для больших или сложных изменений
- **Чат**: только общение и веб-инструменты

Командная работа включена всегда: помощники работают одновременно, вы можете писать собственных агентов-помощников в Markdown, помощник может работать в своей копии Git, а агент-рецензент проверяет изменённые файлы, прежде чем агент закончит. Подробнее об [агентах](docs/ru/agents.md).

### Что он умеет

- **Встроенные Инструменты**: [REA](docs/ru/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/ru/tools.md#codegraph-built-in-a-map-of-the-projects-code), [MCP-серверы](docs/ru/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), [вкладка «Браузер»](docs/ru/tools.md#the-browser-tab-shared-with-the-ai), общая с ИИ, [фоновые задачи](docs/ru/tools.md#background-tasks-what-runs-and-ran-in-a-chat), которые может перечитать любая модель, [управление компьютером](docs/ru/tools.md#computer-use-the-ai-works-on-your-windows-desktop) и [медиастудия](docs/ru/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) для картинок, звуков, видео и 3D
- **[Инструменты, которые он делает сам](docs/ru/tools.md#tools-an-ai-makes)**: если ни один не умеет того, что вам нужно, ИИ сделает новый. Он спрашивает вас при каждом использовании, и любая модель может им пользоваться и чинить его
- **Встроенный веб-поиск**: [сразу несколько поисковых систем](docs/ru/tools.md#web-search-more-providers), без ключа и без установки, и вы сами решаете, сколько результатов приносит один ответ
- **Спрашивайте о самом приложении**: [ваши чаты, настройка, напоминание или как что-то работает](docs/ru/tools.md#comedy-harness-itself), в приложении и в терминале
- **Небольшие дела, сделанные точно**: [Word в PDF, текст на фото, скрытые лица](docs/ru/tools.md#files-documents-and-data), [подсчитанные слова, пароли и QR-коды](docs/ru/tools.md#exact-answers)
- **Скрытые плагины** для любой модели: [встроенное зрение](docs/ru/plugins.md#hidden-plugin-built-in-vision), [пипетка цвета](docs/ru/plugins.md#hidden-plugin-the-colour-picker), [кадры видео](docs/ru/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [слух](docs/ru/plugins.md#hidden-plugin-hearing) и [игра слов и шутки](docs/ru/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Персонализация](docs/ru/features.md#personalization)**: тон, пользовательские инструкции, ваше прозвище и местоимения, которых каждая модель держится в каждом чате
- **Память** из трёх частей, у каждой свой переключатель: [«Сводка Памяти», «Из Чатов» и «Память Проекта»](docs/ru/features.md#memory)
- **Проекты**: [окружения «Локально», Git Worktree, SSH и WSL](docs/ru/git.md#environments-local-git-worktree-ssh-and-wsl), [Git и GitHub](docs/ru/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) с пул-реквестами, задачами, Действиями и Отслеживанием PR, а также [заметки Obsidian](docs/ru/features.md#obsidian-notes)
- **Осторожность по умолчанию**: [сначала читаются файлы Markdown проекта](docs/ru/agents.md#rules-files), [своя ветка, весь набор тестов, вопрос перед пул-реквестом и результат CI после него](docs/ru/git.md#the-ais-own-branch-tests-and-pull-requests), [таймер на время ожидания](docs/ru/agents.md#waiting-with-a-timer) и [ход рассуждений у каждого ответа](docs/ru/agents.md#the-reasoning-loop-and-its-trace), с любой моделью
- **Безопасность**: [пресеты разрешений, жёсткие ограничения и Sandbox](docs/ru/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [правила честной работы](docs/ru/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (никакого жульничества с тестами) и [отмена изменений файлов, сделанных ИИ](docs/ru/agents.md#undo-the-ais-file-changes)
- **Пока вы ждёте**: [Block Cascade](docs/ru/features.md#what-it-does) в приложении и в [терминале](docs/ru/cli.md#terminal-cli) и [шахматы](docs/ru/features.md#what-it-does) против вашей модели с полным разбором партии
- **На телефоне**: [Comedy Chat](docs/ru/install.md#comedy-chat-the-android-app), приложение для Android, только для чатов, с API-ключом или моделями на вашем ПК
- **Везде**: настольное приложение, браузерная версия и [терминальный CLI](docs/ru/cli.md#terminal-cli), на 10 языках, в Windows, macOS и Linux

Смотрите [все возможности](docs/ru/features.md#what-it-does).

### Документация

| Страница | Что на ней |
| --- | --- |
| [Руководство с картинками](https://1-7x2.github.io/comedy-harness/docs/guide/ru/) | Основы по порядку: сообщения, модели, переключатели, меню, правая кнопка мыши, разрешения |
| [Установка и запуск](docs/ru/install.md) | Установка, запуск, мастер установки и удаление, переезд на другое устройство |
| [Возможности](docs/ru/features.md) | Всё с первого взгляда, чаты, документы, заметки Obsidian, сочетания клавиш |
| [Агенты и режимы](docs/ru/agents.md) | Режимы, агенты-помощники, автоматизации, инструменты и руководства по требованию, правила честной работы |
| [Модели и провайдеры](docs/ru/models.md) | Провайдеры, локальные серверы моделей, цены, вызов инструментов маленькими моделями |
| [Встроенные инструменты](docs/ru/tools.md) | REA, CodeGraph, MCP, вкладка «Браузер», управление компьютером, медиастудия и многое другое |
| [Скрытые плагины](docs/ru/plugins.md) | Зрение, пипетка цвета, кадры видео, слух, игра слов и шутки |
| [Окружения, Git и GitHub](docs/ru/git.md) | Локально, Git Worktree, SSH, WSL, пул-реквесты, задачи, Действия, Отслеживание PR |
| [Разрешения и безопасность](docs/ru/permissions.md) | Пресеты, жёсткие ограничения, Sandbox, доверие к папке |
| [Терминальный CLI и команды](docs/ru/cli.md) | CLI, слэш-команды, `!command`, передача и экспорт |
| [Слэш-команды](docs/ru/commands.md) | Все команды `/` и где каждая работает |
| [Хуки, расширения и хранилище](docs/ru/extend.md) | Хуки, расширения, вебхуки, каналы, хранилище и трассы |
| [Что нового и история](docs/ru/changelog.md) | Самые новые раунды, как всё создавалось |

### Участие в разработке

Сообщения об ошибках и идеи приветствуются в [Issues](https://github.com/1-7x2/comedy-harness/issues). Прежде чем открывать пул-реквест, прочитайте [руководство для участников](CONTRIBUTING.md). Чтобы сообщить о проблеме безопасности, смотрите [политику безопасности](SECURITY.md).

### Лицензия

Comedy Harness распространяется по [лицензии MIT](LICENSE). Библиотеки в `public/vendor/` сохраняют собственные лицензии, перечисленные в [LICENSES.txt](public/vendor/LICENSES.txt).
