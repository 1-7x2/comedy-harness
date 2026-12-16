<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Recursos

Tudo o que o Comedy Harness faz, num relance, e também como funcionam as conversas, os rascunhos, os documentos e as notas do Obsidian. As outras páginas trazem os detalhes.

**Nesta página:** [O que ele faz](#what-it-does) · [Cada conversa é independente](#every-conversation-is-its-own) · [Ramificar uma conversa e o modo foco](#fork-a-chat-and-focus-mode) · [Ler documentos e notebooks](#reading-documents-and-notebooks) · [Notas do Obsidian](#obsidian-notes) · [Atalhos](#shortcuts)

<a id="what-it-does"></a>

## O que ele faz

| Área | Recursos |
|---|---|
| Projetos e espaço de trabalho | Árvore de **Projetos** com conversas aninhadas, adicionar/filtrar rapidamente, **Sem projeto** no fim do menu de pastas (realmente nenhum: sem pasta, sem caminho, um ícone de pasta riscado; a conversa fica em Conversas, o agente não tem arquivos de projeto nem comandos, e só lê ou escreve arquivos que você indica pelo caminho completo, perguntando antes), regras e permissões por projeto, navegação Voltar/Avançar pelo histórico de conversas, **Modo de checkout** (`Local Checkout`, `Git Worktree`, `Git Branch`), **Abrir IDE** com um clique (`Antigravity`, `VS Code`, `Explorer`), **Ramificar chat** (`/fork`, o botão **Ramificar** nas suas mensagens, clique com o botão direito em uma mensagem → **Copiar o chat a partir daqui**, ou o menu do título: uma cópia até aquele ponto, e a original fica como estava), **Modo foco** (`/focus`, o botão da barra superior ou `Alt+Shift+F`), **Ambientes** (`Local`, `Git Worktree`, `SSH`, `WSL`; hosts do `~/.ssh/config` e distribuições WSL instaladas são encontrados para você; cada um com suas próprias variáveis e script de configuração; abertos pelo botão **Ambientes** da barra lateral, pelo chip Ambientes do compositor, pelos menus de pasta, de checkout e do título, ou por `/env`; veja [Ambientes](git.md#environments-local-git-worktree-ssh-and-wsl)), e **pastas extras** para uma conversa (**+ → Adicionar pasta**, `/add-dir`, ou o `add_dir` do `manage_environment` da IA) |
| Git e GitHub | Caixa Git do painel Arquivos: **seletor de branch** (trocar, criar, excluir, fazer merge do branch padrão), **stashes**, uma **barra de conflitos de merge** (Pedir à IA para resolver, Cancelar mesclagem), **notas de revisão em linhas do diff** enviadas à IA como uma única revisão. **Janela do GitHub, 4 abas**: Pull requests (verificações, revisões, threads de revisão, merge, merge automático, rascunho/pronto), Problemas, Ações (logs dos jobs, reexecutar jobs com falha), Repositórios (pesquisar, clonar). Usa a **GitHub CLI (`gh`) por padrão** tanto para as ferramentas do GitHub quanto para `git push`/`pull` (com um tutorial de configuração passo a passo integrado quando o `gh` ainda não está configurado; opcional em **Configurações → Modelos e chaves** para recorrer a um token das Configurações, ao `GITHUB_TOKEN` ou às credenciais do próprio Git). Uma **pílula de PR** ao vivo na barra superior (o pull request do branch, com um ponto de status e uma marca de acompanhamento / correção automática; clique nela para ver esse PR na janela do GitHub). **Acompanhamento de PR** com as chaves **Correção automática de CI** (um prompt de correção com o log que falhou vai para a conversa sozinho) e **Arquivamento automático** (veja [Git e GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Permissões junto à conversa | **Popover do escudo 🛡️ direto na barra do compositor da conversa** (sem precisar procurar nas Configurações): troque de preset (`Turbo`, `Workspace`, `Auto-Read`, `Ask`, `Sandbox`), ligue ou desligue a **Guarda de downloads (sempre pergunta antes de baixar)**, a política de arquivos externos, as listas de domínios permitidos da internet/navegador e as exceções por projeto |
| Personalizações e REA | Modal unificado de **Personalizações** com **Habilidades em Markdown** (`SKILL.md` em `skills/`, `.agents/skills`, `.comedy/skills` e `~/.agents/skills`), **Habilidades de prompt de barra**, **Regras do espaço de trabalho e personalizadas**, **Servidores MCP** (iniciados e conectados: adicionados aqui, por uma IA com o seu OK, ou a partir do `.mcp.json` de um projeto depois que você permitir; veja abaixo), **REA** (Reverse Engineer Anything) integrado: todas as suas ferramentas, para toda IA, e **CodeGraph** integrado: um mapa do código do projeto que a IA pesquisa em um passo, indexado quando você pede (veja abaixo) |
| Painel auxiliar (6 abas) | **Tarefas** (o plano do agente com um anel de progresso e uma linha do tempo das etapas, e também todos os guias que a IA pode usar e quais ela está usando; a IA os carrega sozinha), **Artefatos** (prévia em sandbox de Markdown / HTML / Mermaid), **Agentes** (atividade ao vivo dos subagentes auxiliares), **Terminais** (sessões interativas de processos em segundo plano com stdin/encerrar), **Arquivos** (alterações rastreadas `+add/-del` + `git status` ao vivo) e **Navegador** (um navegador de verdade com abas que você e a IA compartilham, ao vivo no painel do app desktop: barra de endereço, voltar/avançar/recarregar, permissão da IA por site, modo de leitura, uma faixa de servidor de desenvolvimento e área de visualização abaixo da barra de endereço; veja [a aba Navegador](tools.md#the-browser-tab-shared-with-the-ai)) |
| Ferramentas do agente e navegador | `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `batch_tools`, `run_command` (um servidor ou app que continua rodando vai para o segundo plano assim que sobe, com o seu endereço, para o agente poder abri-lo e verificá-lo), `manage_task`, `package_app` (`update.bat` e um instalador de setup para um app que ele construiu, veja abaixo), `create_artifact`, `find_tool` e `find_guide` (carregam mais ferramentas e guias quando necessário; `use_skill` é o nome antigo), `create_skill`, as ferramentas `rea_*` do REA, o `mcp_codegraph_explore` do CodeGraph, as ferramentas `mcp_<server>_*` de outros servidores MCP e o `manage_mcp` (adicionar e conectar servidores MCP), `schedule_task`, `web_search`, `web_fetch`, **`web_interact`** (abas, um snapshot da página com referências aos elementos, clicar/digitar/selecionar/marcar/pressionar por referência, esperar, capturas de tela, texto da página, logs do console e da rede, diálogos: na aba Navegador que você vê, e as capturas de tela vão para os modelos que enxergam imagens), as ferramentas do GitHub `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, as ferramentas de servidor de desenvolvimento e área de visualização `preview_list`, `preview_start`, `preview_stop`, `preview_logs`, `preview_snapshot`, `preview_click`, `preview_fill`, `preview_eval`, `preview_screenshot`, `preview_console_logs`, `preview_network`, `preview_inspect`, `preview_resize`, os loops de sessão `cron_create` / `cron_list` / `cron_delete`, e `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (veja [Prévia do servidor de desenvolvimento](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Respostas para usar | Qualquer modelo pode colocar uma interface de verdade na mensagem: rankings com imagens e selos, abas, colunas, cartões, carrosséis, tabelas que você ordena, gráficos, controles deslizantes com resultado ao vivo, quizzes, opções e formulários que respondem. Peça para ver algo ("me mostra um sapo de chapéu") e ele encontra na web imagens reais que combinam, cada uma com a página de onde veio (veja [Respostas com interface e imagens da web](tools.md#replies-with-interface-and-web-pictures)) |
| Uso do computador e mídia | **Uso do computador** para toda IA: o `computer` vê a sua tela do Windows, clica, digita e troca de janela sob uma barra com **Pausar**, **Assumir o controle** e **Parar** (Esc), confere a interface com `zoom` e `measure` precisos ao pixel e pede a você senhas e CAPTCHAs. **Estúdio de mídia**: `create_image` (SVG ou HTML para PNG, um `.svg` de verdade, ou um `.ico` do Windows), `create_sound` (48 efeitos, cerca de 190 instrumentos modelados a partir da sua física, passos e impactos em 32 materiais, salas e alto-falantes reais, músicas, frases faladas, ou um módulo de som para um app) e `create_video` (canvas ou HTML para MP4, WebM ou GIF com trilha sonora; filmes de tomadas 2D e 3D com 75 transições, 24 efeitos e uma câmera que treme, orbita e segue), além do `create_3d` (cenas do Three.js como imagens, vídeos ou modelos `.glb`/`.stl`/`.obj`), mostrados, tocados e girados na conversa. Veja [Uso do computador](tools.md#computer-use-the-ai-works-on-your-windows-desktop) e [Estúdio de mídia](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modos | **Agente**, **Modo Meta** (`/goal`, loop de verificação autônomo), **Modo Boost** (`/boost`, rigor arquitetural profundo), **Modo Plano** (somente leitura + `submit_plan`) e **Modo Chat** (conversa + só ferramentas da web) |
| Menções | **Menções com `@`** para `@file`, `@folder/`, `@image`, `@artifact:<name>`, `@note:<name>`, `@skill:<name>`, `@rule:<name>`, `@terminal` e `@chat:<name>`. Cada grupo mostra quantos existem, e **Mostrar mais** traz o resto |
| Formatação | As respostas podem ter **negrito**, *itálico*, ~~riscado~~, sublinhado, destaque, texto <small>pequeno</small> ou colorido, com H<sub>2</sub>O e x<sup>2</sup>, tabelas, listas de tarefas, caixas, fórmulas, diagramas, notas de rodapé, spoilers e listas de definições. Igual no app, em um chat exportado e, o mais perto possível, no terminal |
| CLI de terminal | Integrada ao app (botão `>_` ou `/cli`) e ao inicializador (`Comedy Harness.cmd cli`): REPL interativo + `run` não interativo, `projects`, `skills`, `fetch`, `rea <file or app folder>` (uma primeira olhada com o REA), `mcp` (servidores MCP; `mcp connect <name>`), `codegraph [index|rebuild]` (o índice de código da pasta), `doctor` (verificação de configuração), `env [list|discover|test <name>]` (Ambientes), `pr [list|status|<number>]` (pull requests) e `serve` — compartilhando as mesmas regras de confirmação da Guarda de downloads |
| Tom da internet | Entende tags de tom como `/s` (sarcasmo), `/j` (brincadeira), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` e gírias comuns (ngl, fr, lowkey, no cap, 💀). As tags aparecem como dicas nas suas mensagens; opções de shell como `del /s /q` não são mexidas. `/j` e `/hj` também ligam os auxiliares de piadas e trocadilhos (veja [Plugins ocultos](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| Do Ollama e da nuvem | Modelos locais, controle deslizante do tamanho do contexto (`num_ctx`), esforço de raciocínio, anexos de imagem, anexos de som medidos para todos os modelos, extração de texto de PDF / Word / PowerPoint / Excel / texto, arrastar e soltar e colar, gerenciamento de modelos locais, além de 36 provedores na nuvem |
| Trabalho em equipe e automações | O trabalho em equipe está sempre ativo nos modos Agente, Meta e Boost: subagentes auxiliares (`delegate_task`; auxiliares distribuídos juntos trabalham ao mesmo tempo), **seus próprios agentes auxiliares** (arquivos Markdown com suas próprias ferramentas, modelo e instruções), um auxiliar pode trabalhar na **sua própria cópia do Git** em um branch, e um auxiliar revisor lê e executa os arquivos alterados antes de o agente terminar. Nada para ligar. **Automações** (`Automations` + `schedule_task`): a cada poucos minutos, diariamente, uma vez numa data e hora, ou numa programação cron, executadas pelo servidor do Comedy Harness, então continuam rodando com a página fechada (veja abaixo). **Loops de sessão** (`/loop` ou `cron_create`): o mesmo prompt de novo nesta conversa a cada poucos minutos, enquanto o app está aberto. Memória de longo prazo e um selo de Confiança |
| Notas do Obsidian | Conecte seu cofre uma vez (**Configurações → Obsidian**, ou por projeto). Depois peça em palavras simples ou com `/note`: criar, acrescentar, ler, pesquisar, listar pastas e ligar notas, em Markdown real do Obsidian. Funciona também com modelos locais pequenos (veja abaixo) |
| Sem login | **⇅ Importar / Exportar**: uma/todas as conversas para `.json` (chaves de API nunca são exportadas), mesclagem na importação, exportação de uma conversa em Markdown |

<a id="every-conversation-is-its-own"></a>

## Cada conversa é independente

- **Modelo**: escolher um modelo muda só a conversa em que você está. As outras conversas mantêm o delas, e as novas conversas começam com o padrão. Para mudar o padrão, abra o menu de modelos e clique em **Usar este** em *Novas conversas*.
- **O que você digita**: cada conversa guarda seu próprio texto não enviado e seus anexos. Troque de conversa e a caixa mostra o rascunho daquela conversa, ou nada. Os rascunhos sobrevivem a um recarregamento; os anexos duram até o app fechar. Editar uma mensagem antiga guarda seu rascunho de lado e o traz de volta depois.
- **Novas conversas** começam do zero: o modelo padrão, o modo Agente e a permissão do projeto. Só a pasta do projeto vem da conversa em que você estava.
- **O botão +** abre um menu: **Adicionar arquivos ou fotos** (o seletor de arquivos, como antes) e **Adicionar pasta**. Uma pasta vai junto com a sua mensagem como uma listagem do que tem nela, três níveis de profundidade, com pastas geradas e arquivos grandes marcados em vez de listados. A IA pode ler os arquivos de uma pasta que você adicionou sem perguntar toda vez (escrever ali ainda pergunta).

<a id="fork-a-chat-and-focus-mode"></a>

## Ramificar uma conversa e o modo foco

- **Ramificar chat**: `/fork` (a conversa inteira), o botão **Ramificar** nas suas mensagens, clique com o botão direito em uma mensagem → **Copiar o chat a partir daqui**, ou **Ramificar chat** no menu do título (clique com o botão direito no título da conversa ou no chip da pasta). Abre uma nova conversa com o nome da antiga seguido de “(cópia)”, com as mensagens até aquele ponto (a partir de uma mensagem: até o fim do turno dela) e a configuração da conversa: pasta, ambiente, modo de checkout, modelo, modo, raciocínio, permissão e pastas extras. A original fica como estava.
- **Modo foco**: `/focus`, o botão na barra superior, ou `Alt+Shift+F`. Só a conversa e a caixa de mensagem: a barra lateral, o painel lateral, os botões de voltar, avançar, pesquisar e painel, o medidor de contexto e a pílula de PR saem de cena; o título da conversa e o botão do modo foco ficam. O app se lembra dele depois de reiniciar.

<a id="reading-documents-and-notebooks"></a>

## Ler documentos e notebooks

O `read_file` lê arquivos PDF, Word, PowerPoint e Excel como texto, e um notebook Jupyter como células numeradas com suas saídas; o `notebook_edit` substitui, insere ou exclui uma célula.

<a id="obsidian-notes"></a>

## Notas do Obsidian

Escolha a pasta do seu cofre uma vez em **Configurações → Obsidian** (a pasta que você abriu no Obsidian; os cofres que o Obsidian já conhece aparecem para escolher com um clique). Um projeto pode ter seu próprio cofre nas Configurações do projeto. Se nenhum cofre estiver definido, o primeiro pedido de nota pergunta qual é, e um caminho de pasta escrito na mensagem é usado diretamente.

Depois é só pedir com as suas palavras, por exemplo *Crie uma nota sobre fermento natural*, *Adicione “comprar estacas de 1,80 m” à minha nota Plano da Horta*, *Ligue Cuidados com o Tomate e Plano da Horta*, *Pesquise manjericão nas minhas notas*, *Resuma minha nota Plano da Horta*, *Salve essa resposta como uma nota do Obsidian*. Ou use `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. A nota diária de hoje também funciona.

- **Markdown real do Obsidian**: frontmatter YAML (`tags`, `created`), um `# Title`, seções `##`, callouts, `[[wikilinks]]` em `## Related` (nos dois sentidos ao ligar). Só são criados links para notas que existem.
- **Seguro**: todo caminho é verificado para continuar dentro do cofre (sem `..`, sem `.obsidian`, sem links que levem para fora), os nomes são limpos de caracteres que o Windows ou os links do Obsidian não aceitam, e uma nota existente (mesmo nome em qualquer lugar do cofre) nunca é substituída: você é perguntado se quer acrescentar a ela, manter as duas (`Name 2`) ou substituí-la.
- **Todos os modelos**: modelos locais pequenos não precisam chamar ferramentas. O harness reconhece o pedido, o modelo escreve só o texto (uma resposta JSON) e o app monta e salva a nota. Ligar, pesquisar e listar pastas não precisam de modelo nenhum. Modelos na nuvem com ferramentas recebem as ferramentas `note_*` e um guia curto, só para mensagens sobre notas.
- **Cartões**: cada resultado mostra um cartão com **Abrir no Obsidian** (link `obsidian://`) e **Mostrar na pasta**.
- Código: `lib/obsidian.js` (servidor), `public/notes.js` (regras de intenção, guia, cartões), `autoNotes` em `public/app.js`, `skills/obsidian-notes/SKILL.md`.
- **Pastas privadas**: uma pasta do cofre chamada **DO NOT READ** (ou *Don't read*, *Never open*, *Do not touch*…) nunca é listada, pesquisada, lida nem escrita por nenhuma IA.

<a id="project-notes-automatic"></a>

### Notas de projeto (automáticas)

Com um cofre conectado, toda IA que trabalha em um projeto o conhece, mais ou menos como o Jarvis conhece a armadura. Nada para ligar:

- **Antes de começar**, o Comedy Harness procura a pasta do projeto no cofre. Ele se guia pela pasta de trabalho (ou pela pasta onde as notas dizem que o projeto fica) e por um nome que você der (*“meu app chamado Calcy”*). Sem pasta, ou com a sua pasta pessoal, ele também procura um projeto que a mensagem cite pelo nome (*“arrume a barra lateral do comedy harness”*) ou descreva (*“o app de ferramentas em FastAPI”*). O modelo recebe um resumo curto: o que é o projeto, as regras da nota **Working With Me** e o trabalho mais recente.
- **Depois de cada tarefa** que usou ferramentas no projeto, o harness escreve uma entrada na nota **Log YYYY-MM-DD** daquele dia: o que você pediu, o que foi feito, os arquivos alterados ou adicionados, os comandos executados e as páginas verificadas, tudo tirado do registro das ferramentas. As regras que você diz enquanto trabalha (*“sempre mantenha a interface escura”*, *“jangan pakai emoji”*, *“nunca mexa nos testes”*) vão para **Working With Me** com a data, cada uma só uma vez, junto com os modelos que trabalharam nela.
- **Ainda não tem pasta?** Ela é criada no fim da primeira tarefa, ao lado das outras pastas de projeto que já estão no cofre (senão, no nível mais alto). Ela recebe o nome que você deu, o nome do projeto no Comedy Harness ou o nome da pasta dele, ou o nome mais simples para o que foi pedido (*Calculator Project* para um app de calculadora, *Timer Project* para um app de timer). Ela ganha **`<Name> - Project Context`** (o que é, a partir do README e do seu primeiro pedido; onde fica; links para os logs) e **Working With Me**.
- Notas que já existem (escritas por você ou por outra IA) só recebem acréscimos, nunca são reescritas. Funciona no app, com todos os modelos e modos, e na CLI de terminal.
- Código: `lib/projectnotes.js` (o lado do cofre), `public/projectnotes.js` (regras, nomes, entradas de log), `loadProjectBrief` / `autoProjectLog` em `public/app.js`.

<a id="shortcuts"></a>

## Atalhos

Ctrl+N nova conversa · Ctrl+K pesquisar · Enter enviar · Shift+Enter nova linha · Esc parar / cancelar · Enter enquanto a IA responde coloca a mensagem na fila (várias entram na fila em ordem) · ↑ numa caixa vazia traz de volta a última da fila · Alt+Shift+F modo foco · Alt+Shift+Z voltar · clique com o botão direito no título da conversa ou no chip da pasta: abrir no VS Code / Antigravity / Explorer, copiar o caminho · No Mac: ⌘ em vez de Ctrl, e ⌘[ e ⌘] para voltar e avançar

---

← [Instalar e iniciar](install.md) · [Todas as páginas](README.md) · [Agentes e modos](agents.md) →
