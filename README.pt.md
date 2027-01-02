<p align="center">
  <img src="build/icon.png" width="112" alt="Logo do Comedy Harness">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Um harness de agentes de IA local em primeiro lugar, para o Ollama e 36 provedores de modelos na nuvem.<br>Sem login, sem conta, sem sincronização na nuvem: suas conversas são arquivos simples que você pode exportar e importar.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Versão mais recente" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Status do build" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/pt/tools.md"><img alt="Ferramentas integradas: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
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

### Instalação

**Windows**, no PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** e **Linux**, em um terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

O comando baixa o instalador da versão mais nova, confere e abre. Rode de novo quando quiser para ter a versão mais nova. Ou baixe você mesmo um arquivo em [Releases](https://github.com/1-7x2/comedy-harness/releases/latest):

| Plataforma | Download |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (instalador) ou `comedy-harness-<version>-windows-x64.zip` (portátil) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` ou `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` ou `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` ou `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, só para conversas) | `comedy-chat-<version>-android.apk` |

Os instaladores ainda não têm assinatura de código, então o Windows ou o macOS podem mostrar um aviso na primeira vez que você abrir um deles. O `SHA256SUMS` de cada release lista o checksum de todos os arquivos.

A instalação também oferece Ollama, Obsidian, Git e GitHub CLI, deixa CodeGraph e RTK prontos e mostra como usá-los. Mais em [A instalação e o desinstalador](docs/pt/install.md#the-setup-and-the-uninstaller).

A CLI de terminal vem junto: digite `comedy` em um terminal. Mais detalhes em [Instalar e iniciar](docs/pt/install.md).

É a sua primeira vez aqui? O [guia](https://1-7x2.github.io/comedy-harness/docs/guide/pt/) mostra o básico, com uma imagem para cada coisa.

### Modelos

Modelos locais pelo [Ollama](https://ollama.com) (e pelo LM Studio, llama.cpp ou vLLM), ou 36 provedores na nuvem, como DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral e xAI. As chaves ficam salvas localmente (no Windows, protegidas com a sua conta do Windows). Saiba mais sobre [modelos e provedores](docs/pt/models.md).

### Agentes

O Comedy Harness tem cinco modos, que você alterna ao lado da caixa de mensagem:

- **Agente** - o padrão: lê, escreve e edita arquivos, executa comandos, usa o navegador e passa trabalho para agentes ajudantes
- **Plano** - somente leitura: explora o projeto e termina com um plano para você aprovar
- **Meta** - `/goal`: continua trabalhando e verificando até a meta ser alcançada
- **Boost** - `/boost`: rigor arquitetural profundo para mudanças grandes ou complicadas
- **Chat** - só conversa e ferramentas da web

O trabalho em equipe está sempre ativo: os ajudantes trabalham ao mesmo tempo, você pode escrever seus próprios agentes ajudantes em Markdown, um ajudante pode trabalhar na sua própria cópia do Git, e um ajudante revisor verifica os arquivos alterados antes de o agente terminar. Saiba mais sobre [agentes](docs/pt/agents.md).

### O que ele faz

- **Ferramentas integradas**: [REA](docs/pt/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/pt/tools.md#codegraph-built-in-a-map-of-the-projects-code), [servidores MCP](docs/pt/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), uma [aba Navegador](docs/pt/tools.md#the-browser-tab-shared-with-the-ai) que você compartilha com a IA, [tarefas em segundo plano](docs/pt/tools.md#background-tasks-what-runs-and-ran-in-a-chat) que qualquer modelo pode ler de novo, [uso do computador](docs/pt/tools.md#computer-use-the-ai-works-on-your-windows-desktop) e um [estúdio de mídia](docs/pt/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) para imagens, sons, vídeos e 3D
- **[Ferramentas que ela mesma faz](docs/pt/tools.md#tools-an-ai-makes)**: quando nenhuma faz o que você precisa, a IA faz uma. Ela pergunta a você a cada uso, e qualquer modelo pode usá-la e consertá-la
- **Pesquisa na web integrada**: [vários buscadores ao mesmo tempo](docs/pt/tools.md#web-search-more-providers), sem chave e sem nada para instalar, e você escolhe quantos resultados uma resposta traz
- **Peça sobre o próprio app**: [suas conversas, uma configuração, um lembrete ou como algo funciona](docs/pt/tools.md#comedy-harness-itself), no app e no terminal
- **Tarefas pequenas, feitas com exatidão**: [Word para PDF, texto em uma foto, rostos escondidos](docs/pt/tools.md#files-documents-and-data), [palavras contadas, senhas e códigos QR](docs/pt/tools.md#exact-answers)
- **Plugins ocultos** para todos os modelos: [visão integrada](docs/pt/plugins.md#hidden-plugin-built-in-vision), [o seletor de cor](docs/pt/plugins.md#hidden-plugin-the-colour-picker), [quadros de vídeo](docs/pt/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [audição](docs/pt/plugins.md#hidden-plugin-hearing) e [trocadilhos e piadas](docs/pt/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Toque Pessoal](docs/pt/features.md#personalization)**: tom, instruções personalizadas, seu apelido e seus pronomes, seguidos por cada modelo em toda conversa
- **Memória** em três partes, cada uma com seu interruptor: [Resumo da Memória, Das Conversas e Memória do Projeto](docs/pt/features.md#memory)
- **Projetos**: [ambientes Local, Git Worktree, SSH e WSL](docs/pt/git.md#environments-local-git-worktree-ssh-and-wsl), [Git e GitHub](docs/pt/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) com pull requests, problemas, Ações e Acompanhamento de PR, e [notas do Obsidian](docs/pt/features.md#obsidian-notes)
- **Cuidadosa por padrão**: [os arquivos Markdown do projeto lidos primeiro](docs/pt/agents.md#rules-files), [seu próprio branch, todos os testes, uma pergunta antes de um pull request e o resultado da CI depois](docs/pt/git.md#the-ais-own-branch-tests-and-pull-requests), [um temporizador enquanto espera](docs/pt/agents.md#waiting-with-a-timer) e [um rastro de raciocínio em cada resposta](docs/pt/agents.md#the-reasoning-loop-and-its-trace), com qualquer modelo
- **Segurança**: [presets de permissão, limites rígidos e o Sandbox](docs/pt/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [regras de trabalho honesto](docs/pt/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (sem trapacear nos testes) e [desfazer as alterações de arquivos da IA](docs/pt/agents.md#undo-the-ais-file-changes)
- **Enquanto você espera**: [Block Cascade](docs/pt/features.md#what-it-does) no app e no [terminal](docs/pt/cli.md#terminal-cli), e [xadrez](docs/pt/features.md#what-it-does) contra o seu modelo com uma revisão completa da partida
- **No seu celular**: [Comedy Chat](docs/pt/install.md#comedy-chat-the-android-app), o aplicativo de Android para conversas, com uma chave de API ou os modelos do seu próprio PC
- **Em todo lugar**: o app desktop, a versão para navegador e a [CLI de terminal](docs/pt/cli.md#terminal-cli), em 10 idiomas, no Windows, macOS e Linux

Veja [todos os recursos](docs/pt/features.md#what-it-does).

### Documentação

| Página | O que tem nela |
| --- | --- |
| [Guia com imagens](https://1-7x2.github.io/comedy-harness/docs/guide/pt/) | O básico, uma coisa de cada vez: mensagens, modelos, interruptores, menus, clique com o botão direito, permissões |
| [Instalar e iniciar](docs/pt/install.md) | Instalar, iniciar, a instalação e o desinstalador, mudar para outro dispositivo |
| [Recursos](docs/pt/features.md) | Tudo num relance, conversas, documentos, notas do Obsidian, atalhos |
| [Agentes e modos](docs/pt/agents.md) | Modos, agentes ajudantes, automações, ferramentas e guias sob demanda, regras de trabalho honesto |
| [Modelos e provedores](docs/pt/models.md) | Provedores, servidores de modelos locais, preços, chamada de ferramentas com modelos pequenos |
| [Ferramentas integradas](docs/pt/tools.md) | REA, CodeGraph, MCP, a aba Navegador, uso do computador, o estúdio de mídia e mais |
| [Plugins ocultos](docs/pt/plugins.md) | Visão, seletor de cor, quadros de vídeo, audição, trocadilhos e piadas |
| [Ambientes, Git e GitHub](docs/pt/git.md) | Local, Git Worktree, SSH, WSL, pull requests, problemas, Ações, Acompanhamento de PR |
| [Permissões e segurança](docs/pt/permissions.md) | Presets, limites rígidos, o Sandbox, confiar em uma pasta |
| [CLI de terminal e comandos](docs/pt/cli.md) | A CLI, comandos de barra, `!command`, handoff e exportação |
| [Comandos de barra](docs/pt/commands.md) | Todos os comandos `/` e onde cada um funciona |
| [Hooks, extensões e armazenamento](docs/pt/extend.md) | Hooks, extensões, webhooks, canais, armazenamento e traces |
| [Novidades e histórico](docs/pt/changelog.md) | As rodadas mais recentes, como ele foi construído |

### Contribuindo

Relatos de bugs e ideias são bem-vindos em [Issues](https://github.com/1-7x2/comedy-harness/issues). Antes de abrir um pull request, leia o [guia de contribuição](CONTRIBUTING.md). Para relatar um problema de segurança, veja a [política de segurança](SECURITY.md).

### Licença

O Comedy Harness tem [licença MIT](LICENSE). As bibliotecas incluídas em `public/vendor/` mantêm suas próprias licenças, listadas em [LICENSES.txt](public/vendor/LICENSES.txt).
