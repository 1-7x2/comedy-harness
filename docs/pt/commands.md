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

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Comandos de barra

Todos os comandos `/` do Comedy Harness, vindos de uma única lista compartilhada: seus outros nomes, o que pode vir depois e onde cada um funciona (no app, na CLI de terminal ou em uma IDE conectada via ACP). Digite `/` na caixa de mensagem ou pressione Tab no chat do terminal para procurar e escolher um, ou execute `/help` dentro de uma conversa. Veja [CLI de terminal e comandos](cli.md) para `!command`, opções do shell e ferramentas de conversa.

**Nesta página:** [Chats](#chats) · [Modes and models](#modes) · [Código](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Prompts salvos](#saved-prompts)

<a id="chats"></a>

## Chats

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Começar uma nova conversa |  | ✓ | ✓ | ✓ |
| `/compact` | Resume mensagens mais antigas para liberar contexto. Adicione o que manter: /compact &lt;foco&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Inicia um novo chat a partir de um resumo curto deste: /handoff &lt;próximo objetivo&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Os branches deste chat: mude para um deles ou leve um resumo junto |  | ✓ | ✓ |  |
| `/rewind` | Desfazer as alterações de arquivos da IA até uma mensagem |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Uma pergunta paralela sobre este chat (não é adicionada) | your question (obrigatório) | ✓ | ✓ | ✓ |
| `/steer` | Enquanto a IA trabalha: ela lê isto no próximo passo, sem Parar (Ctrl+Enter) | what to change (obrigatório) | ✓ | ✓ |  |
| `/inject` | Contexto para o próximo passo da IA, ou para sua próxima mensagem, sem um turno próprio | the context (obrigatório) | ✓ | ✓ |  |
| `/recap` | Um resumo curto deste chat: o que foi feito e o que falta |  | ✓ | ✓ | ✓ |
| `/context` | O que enche a janela de contexto, parte por parte |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens usados nesta conversa (e o custo, quando o provedor informa) |  | ✓ | ✓ | ✓ |
| `/status` | Modelo, modo, pasta, branch, acompanhamento de PR e loops |  | ✓ | ✓ | ✓ |
| `/insights` | Um relatório dos seus chats: atividade, ferramentas, modelos, projetos | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Renomear este chat: /rename Novo nome | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Ramificar este chat em um novo |  | ✓ | ✓ |  |
| `/copy` | Copiar a última resposta |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Baixar esta conversa como Markdown |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (obrigatório) |  | ✓ |  |
| `/help` | Mostrar comandos |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Muda de modo, inclusive os seus: /mode &lt;nome&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Mudar para o modo Plano | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Mudar para o modo Agente | what to do | ✓ | ✓ | ✓ |
| `/chat` | Mudar para o modo Chat (sem ferramentas de arquivo/comando) | your message | ✓ | ✓ | ✓ |
| `/goal` | Modo Meta autônomo de várias etapas (prompt opcional) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Modo Boost de raciocínio profundo e rigoroso (prompt opcional) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Entrevista interativa de arquitetura/design para resolver decisões | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Raciocínio: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Modo rápido: o modelo rápido das Configurações, ou raciocínio desligado (de novo: volta) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Gerenciar modelos locais do Ollama |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Código

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Revisar as alterações em busca de bugs | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Auditar as alterações em busca de problemas de segurança | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Revisar o código alterado recentemente para melhorar a clareza | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Verificar o projeto de ponta a ponta | what to check | ✓ | ✓ | ✓ |
| `/e2e` | Testes de ponta a ponta: /e2e executa, /e2e o que testar escreve um | what to test | ✓ | ✓ | ✓ |
| `/init` | Criar ou atualizar o arquivo de instruções do projeto |  | ✓ | ✓ | ✓ |
| `/deep-research` | Pesquisar um assunto a fundo: /deep-research tema | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: inspecionar um app, arquivo ou página (sem texto: a aba REA) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Abrir o projeto atual no IDE / Explorador |  | ✓ |  |  |
| `/doctor` | Verificação de configuração: ferramentas, Git, GitHub e ambientes |  | ✓ | ✓ |  |
| `/env`, `/environments` | Ambientes: pastas, worktrees e máquinas remotas |  | ✓ | ✓ |  |
| `/skill-doctor` | Verificar cada skill: o que está errado ou vale saber |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Mostrar os arquivos alterados (aba Arquivos) |  | ✓ | ✓ | ✓ |
| `/branch` | Branches do Git: /branch abre, /branch nome alterna | a branch | ✓ | ✓ |  |
| `/pr` | Pull requests do GitHub: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Acompanhar o PR deste branch e corrigir verificações que falham: /autofix-pr [número] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Trocar a pasta de trabalho | a folder | ✓ | ✓ |  |
| `/add-dir` | Permitir que este chat trabalhe em outra pasta também: /add-dir [caminho] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Abrir o painel do Navegador interativo ou ir para uma URL | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (obrigatório) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (obrigatório) |  | ✓ |  |
| `/terminal` | Abrir um terminal na pasta de trabalho (aba Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Ler o texto das imagens anexadas |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Paleta de cores das imagens anexadas |  | ✓ | ✓ | ✓ |
| `/ratio` | Formato de imagem e vídeo desta conversa: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Criar um PowerPoint: /ppt tema | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Criar um documento do Word: /doc tema | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Criar uma planilha do Excel: /sheet o que ela registra | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Nota do Obsidian: /note tema, /note add "texto" to Nota, /note link A and B, /note search palavra | the topic | ✓ | ✓ | ✓ |
| `/vault` | Escolher seu cofre do Obsidian (Configurações → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Salvar lições reutilizáveis ou um SKILL.md desta sessão | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Passar uma tarefa a um agente em segundo plano: ele trabalha sozinho (veja a aba Agentes) | the task (obrigatório) | ✓ | ✓ |  |
| `/loop` | Repetir um prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Agendar uma automação recorrente |  | ✓ | ✓ |  |
| `/workflow` | Executar um fluxo salvo: /workflow nome (sem nome: lista) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Adicionar ou gerenciar espaços de trabalho de projeto |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Abrir Personalizações (Habilidades, Regras, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recarregar habilidades e personalizações |  | ✓ | ✓ | ✓ |
| `/focus` | Ligar ou desligar o modo foco (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Abrir a CLI do terminal em uma nova janela (mesmas conversas) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculadora exata: /calc 15% de 240 | a sum, like 15% of 240 (obrigatório) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Rolar dados: /roll d20, /roll 2d6+3 (sem tipo = pergunta qual dado) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Jogar uma moeda: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Jogue xadrez contra o modelo deste chat: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Contar uma piada (sem gastar tokens) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Piada: o ajudante de piadas e trocadilhos lê esta mensagem (/j ou /hj em qualquer parte dela) | your joke (obrigatório) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts salvos

Os seus próprios prompts salvos (adicionados em **Personalizações → Habilidades**) também rodam como `/name`, tanto no app quanto no chat do terminal. Tudo o que você digitar depois do nome vai para o final do prompt, ou para o lugar onde `$ARGUMENTS` aparece nele.

---

← [CLI de terminal e comandos](cli.md) · [Todas as páginas](README.md) · [Hooks, extensões e armazenamento](extend.md) →
