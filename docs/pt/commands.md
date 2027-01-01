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

**Conteúdo:** [Conversas](#chats) · [Modos e Modelos](#modes) · [Código](#code) · [Git e GitHub](#git) · [Arquivos, Imagens e Documentos](#files) · [Notas e Memória](#notes) · [Funciona Sozinho](#auto) · [App e Terminal](#app) · [Números e Diversão](#fun) · [Prompts Salvos](#saved-prompts)

<a id="chats"></a>

## Conversas

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Começar uma nova conversa |  | ✓ | ✓ | ✓ |
| `/compact` | Resume mensagens mais antigas para liberar contexto. Adicione o que manter: /compact &lt;foco&gt; | o que manter | ✓ | ✓ | ✓ |
| `/handoff` | Inicia uma nova conversa a partir de um resumo curto desta: /handoff &lt;próxima meta&gt; | a próxima meta | ✓ | ✓ | ✓ |
| `/tree` | Os branches desta conversa: mude para um deles ou leve um resumo junto | Terminal: um número, ou summarize e um número | ✓ | ✓ |  |
| `/rewind` | Desfazer as alterações de arquivos da IA até uma mensagem | Terminal: um número da lista | ✓ | ✓ | ✓ |
| `/retry` | Responder de novo à última mensagem. A resposta antiga fica como um ramo |  | ✓ | ✓ | ✓ |
| `/edit` | Mudar sua última mensagem e enviar de novo | o novo texto | ✓ | ✓ |  |
| `/btw` | Uma pergunta paralela sobre esta conversa (não é adicionada) | sua pergunta (obrigatório) | ✓ | ✓ | ✓ |
| `/steer` | Enquanto a IA trabalha: ela lê isto no próximo passo, sem Parar (Ctrl+Enter) | o que mudar (obrigatório) | ✓ | ✓ |  |
| `/inject` | Contexto para o próximo passo da IA, ou para sua próxima mensagem, sem um turno próprio | o contexto (obrigatório) | ✓ | ✓ |  |
| `/recap` | Um resumo curto desta conversa: o que foi feito e o que falta |  | ✓ | ✓ | ✓ |
| `/context` | O que enche a janela de contexto, parte por parte |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens usados nesta conversa (e o custo, quando o provedor informa) |  | ✓ | ✓ | ✓ |
| `/status` | Modelo, modo, pasta, branch, acompanhamento de PR e loops |  | ✓ | ✓ | ✓ |
| `/insights` | Um relatório das suas conversas: atividade, ferramentas, modelos, projetos | dias, como 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Renomear esta conversa: /rename Novo nome | o novo nome | ✓ | ✓ | ✓ |
| `/tag` | Marcar esta conversa: /tag work (/tag -work tira a marca) | uma tag | ✓ | ✓ |  |
| `/archive` | Esconder esta conversa das listas sem excluí-la |  | ✓ | ✓ |  |
| `/unarchive` | Trazer uma conversa arquivada de volta para as listas |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Fixar ou desafixar esta conversa |  |  | ✓ |  |
| `/search` | Pesquisar conversas por palavras ou #tag: /search &lt;query&gt; | palavras ou #tag (obrigatório) |  | ✓ |  |
| `/delete` | Mover uma conversa para Excluídos Recentemente: /delete [id] |  |  | ✓ |  |
| `/fork` | Ramificar esta conversa em uma nova |  | ✓ | ✓ |  |
| `/copy` | Copiar a última resposta |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Salvar esta conversa como arquivo: /export json (completa), /export md ou /export html | json, md ou html · Terminal: json, md ou html, e um nome de arquivo | ✓ | ✓ | ✓ |
| `/md` | Baixar esta conversa como Markdown | Terminal: um nome de arquivo | ✓ | ✓ |  |
| `/import` | Trazer de volta uma conversa salva como arquivo: JSON, HTML, Markdown, um registro de raciocínio ou uma partida de xadrez | Terminal: o arquivo | ✓ | ✓ | ✓ |
| `/trace` | Como a última resposta foi feita, passo a passo | Terminal: save e um nome de arquivo | ✓ | ✓ |  |
| `/sessions` | Listar as conversas desta pasta | all, para ver todas as conversas |  | ✓ |  |
| `/resume` | Continuar outra conversa: /resume &lt;id&gt; | o id da conversa (obrigatório) |  | ✓ |  |
| `/help` | Mostrar comandos |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modos e Modelos

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Muda de modo, inclusive os seus: /mode &lt;nome&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Mudar para o Modo Plano | o que planejar | ✓ | ✓ | ✓ |
| `/agent` | Mudar para o Modo Agente | o que fazer | ✓ | ✓ | ✓ |
| `/chat` | Mudar para o Modo Chat (sem editar arquivos nem executar comandos) | sua mensagem | ✓ | ✓ | ✓ |
| `/goal` | Mudar para o Modo Meta: trabalha passo a passo até concluir a meta | a meta | ✓ | ✓ | ✓ |
| `/boost` | Mudar para o Modo Boost: planeja primeiro, pensa por mais tempo e confere o próprio trabalho | o que fazer | ✓ | ✓ | ✓ |
| `/grill-me` | Responder a perguntas sobre seu plano até tomar todas as decisões | o assunto | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Raciocínio: /think off\|on\|low\|medium\|high | off, on, low, medium ou high | ✓ | ✓ | ✓ |
| `/fast` | Modo Rápido: o modelo rápido das Configurações, ou raciocínio desligado (de novo: volta) |  | ✓ | ✓ | ✓ |
| `/model` | Escolher o modelo desta conversa: /model &lt;name&gt; | o nome de um modelo | ✓ | ✓ | ✓ |
| `/models` | Gerenciar modelos locais do Ollama |  | ✓ | ✓ |  |
| `/keys` | Gerenciar as chaves de API salvas: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | O que a IA pode fazer sem perguntar: /perm ask, reads, workspace, sandbox, auto, dontask ou turbo | ask, reads, workspace, sandbox, auto, dontask ou turbo | ✓ | ✓ | ✓ |
| `/style` | Como as respostas são escritas: /style concise, explanatory, learning ou default | concise, explanatory, learning ou default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Código

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Revisar as alterações em busca de bugs | o que olhar | ✓ | ✓ | ✓ |
| `/security-review` | Auditar as alterações em busca de problemas de segurança | o que olhar | ✓ | ✓ | ✓ |
| `/simplify` | Revisar o código alterado recentemente para melhorar a clareza | o que olhar | ✓ | ✓ | ✓ |
| `/verify` | Verificar o projeto de ponta a ponta | o que verificar | ✓ | ✓ | ✓ |
| `/e2e` | Testes de ponta a ponta: /e2e executa, /e2e o que testar escreve um | o que testar | ✓ | ✓ | ✓ |
| `/init` | Criar ou atualizar o arquivo de instruções do projeto |  | ✓ | ✓ | ✓ |
| `/deep-research` | Pesquisar um assunto a fundo: /deep-research tema | a pergunta | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: inspecionar um app, arquivo ou página (sem texto: a aba REA) | um app, arquivo ou página | ✓ | ✓ |  |
| `/ide` | Abrir este projeto no seu editor ou gerenciador de arquivos |  | ✓ | ✓ |  |
| `/doctor` | Verificar suas ferramentas, Git, GitHub e ambientes |  | ✓ | ✓ |  |
| `/env`, `/environments` | Ambientes: pastas, worktrees e máquinas remotas | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Verificar cada habilidade: o que está errado ou vale saber |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | Qual é a velocidade? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | um comando, um endereço ou model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git e GitHub

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Mostrar os arquivos alterados (aba Arquivos) |  | ✓ | ✓ | ✓ |
| `/branch` | Branches do Git: /branch abre, /branch nome alterna | um branch | ✓ | ✓ |  |
| `/pr` | Pull requests do GitHub: /pr, /pr 12, /pr issues\|actions\|repos | um número, ou issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Acompanhar o PR deste branch e corrigir verificações que falham: /autofix-pr [número] | o número do pull request | ✓ | ✓ | ✓ |

<a id="files"></a>

## Arquivos, Imagens e Documentos

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Trocar a pasta de trabalho | uma pasta | ✓ | ✓ |  |
| `/add-dir` | Permitir que esta conversa trabalhe em outra pasta também: /add-dir [caminho] | uma pasta | ✓ | ✓ |  |
| `/attach` | Anexar um arquivo à sua próxima mensagem: /attach &lt;file&gt; (/attach clear tira todos) | um arquivo |  | ✓ |  |
| `/browser` | Abrir a aba Navegador ou ir para um endereço | um endereço, ou palavras para pesquisar | ✓ | ✓ |  |
| `/fetch` | Ler uma página da web: /fetch &lt;address&gt; | um endereço (obrigatório) |  | ✓ |  |
| `/click` | Abrir um link da última página lida: /click &lt;number or text&gt; | um número ou texto (obrigatório) |  | ✓ |  |
| `/terminal` | Abrir um terminal na pasta de trabalho (aba Terminais) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Ler o texto das imagens anexadas | Terminal: um arquivo de imagem | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Paleta de cores das imagens anexadas | Terminal: um arquivo de imagem | ✓ | ✓ | ✓ |
| `/ratio` | Formato de imagem e vídeo desta conversa: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… ou default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Criar um PowerPoint: /ppt tema | o tema | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Criar um documento do Word: /doc tema | o tema | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Criar uma planilha do Excel: /sheet o que ela registra | o que ela registra | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notas e Memória

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Nota do Obsidian: /note tema, /note add "texto" to Nota, /note link A and B, /note search palavra | o tema | ✓ | ✓ | ✓ |
| `/vault` | Escolher seu cofre do Obsidian (Configurações → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | Como a IA escreve para você e como chama você | Terminal: tone, nickname, pronouns, instructions… e o que definir | ✓ | ✓ |  |
| `/memory` | O que fica de uma conversa para a outra: /memory [summary\|chats\|project\|history], ou /memory add &lt;text&gt; | add, e o que lembrar | ✓ | ✓ |  |
| `/learn` | Salvar lições ou uma habilidade desta conversa | o que olhar | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Funciona Sozinho

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Passar uma tarefa a um agente em segundo plano: ele trabalha sozinho (veja a aba Agentes) | a tarefa (obrigatório) | ✓ | ✓ |  |
| `/tasks` | O que roda e rodou nesta conversa, e o que mostrou (aba Terminais) | Terminal: um id, stop &lt;id&gt; ou clear | ✓ | ✓ | ✓ |
| `/loop` | Repetir um prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m e o que fazer | ✓ | ✓ |  |
| `/schedule` | Agendar uma automação recorrente |  | ✓ | ✓ |  |
| `/workflow` | Executar um fluxo salvo: /workflow nome (sem nome: lista) | o nome de um fluxo | ✓ | ✓ | ✓ |

<a id="app"></a>

## App e Terminal

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Adicionar ou gerenciar projetos |  | ✓ | ✓ |  |
| `/tools` | Todas as ferramentas da IA nesta conversa, e quais ela não pode usar aqui | uma palavra para procurar | ✓ | ✓ |  |
| `/skills` | Todas as habilidades e comandos que você pode usar |  | ✓ | ✓ |  |
| `/customizations` | Abrir Personalizações (Habilidades, Regras, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recarregar habilidades e personalizações |  | ✓ | ✓ | ✓ |
| `/focus` | Ligar ou desligar o Modo Foco (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Abrir a CLI do terminal em uma nova janela (mesmas conversas) |  | ✓ |  |  |
| `/settings` | Abrir Configurações ou procurar uma: /settings pesquisa na web | o que você procura · Terminal: um nome e o novo valor | ✓ | ✓ |  |
| `/offline` | O que não funciona sem internet |  | ✓ | ✓ |  |
| `/update` | Atualizar os plugins e reiniciar os servidores MCP |  | ✓ | ✓ |  |
| `/login` | Entrar em um provedor com seu próprio app OAuth: /login &lt;provider&gt; | um provedor |  | ✓ |  |
| `/logout` | Sair de um provedor: /logout &lt;provider&gt; | um provedor |  | ✓ |  |
| `/statusline` | Mostrar a primeira linha de um comando acima do prompt: /statusline &lt;command&gt; (ou off) | um comando, ou off |  | ✓ |  |
| `/vim` | Teclas do Vim na linha de entrada, ligadas ou desligadas |  |  | ✓ |  |
| `/exit`, `/quit` | Sair da conversa do terminal |  |  | ✓ |  |

<a id="fun"></a>

## Números e Diversão

| Comando | O que faz | O que pode vir depois | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculadora exata: /calc 15% de 240 | uma conta, como 15% of 240 (obrigatório) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Rolar dados: /roll d20, /roll 2d6+3 (sem tipo = pergunta qual dado) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Jogar uma moeda: /flip, /flip 5 | quantas | ✓ | ✓ | ✓ |
| `/chess` | Jogue xadrez contra o modelo desta conversa: /chess, /chess black 5, /chess 3+2, /chess no timer | black, um nível, um relógio | ✓ | ✓ |  |
| `/block-cascade` | Jogue Block Cascade (blocos que caem), também enquanto uma resposta é escrita |  | ✓ | ✓ |  |
| `/joke` | Contar uma piada (sem gastar tokens, exceto no Modo Resposta Extra) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Piada: o ajudante de piadas e trocadilhos lê esta mensagem (/j ou /hj em qualquer parte dela) | sua piada (obrigatório) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts Salvos

Os seus próprios prompts salvos (adicionados em **Personalizações → Habilidades**) também rodam como `/name`, tanto no app quanto no chat do terminal. Tudo o que você digitar depois do nome vai para o final do prompt, ou para o lugar onde `$ARGUMENTS` aparece nele.

---

← [CLI de terminal e comandos](cli.md) · [Todas as páginas](README.md) · [Hooks, extensões e armazenamento](extend.md) →
