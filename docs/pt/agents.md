<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Agentes e modos

Como a IA trabalha no Comedy Harness: seus modos, agentes ajudantes, automações, as ferramentas e guias que ela carrega e as regras sob as quais trabalha.

Escolha como a IA trabalha com o seletor de modo ao lado da caixa de mensagem, ou com um comando de barra:

| Modo | O que faz |
|---|---|
| **Agente** | O padrão. Lê, grava e edita arquivos, executa comandos, usa o navegador e passa partes do trabalho para agentes ajudantes. |
| **Plano** | Somente leitura. Ela explora e termina com um plano (`submit_plan`) para você aprovar antes que qualquer coisa mude. |
| **Meta** | `/goal`: um loop autônomo que continua trabalhando e conferindo até a meta ser atingida. |
| **Boost** | `/boost`: rigor arquitetural profundo para mudanças grandes ou delicadas. |
| **Chat** | Só conversa e ferramentas da web. |

O trabalho em equipe está sempre ativo nos modos Agente, Meta e Boost, sem nada para ligar: a IA passa partes de um trabalho a ajudantes (`delegate_task`; ajudantes distribuídos juntos trabalham ao mesmo tempo), você pode escrever **seus próprios agentes ajudantes** (arquivos Markdown com suas próprias ferramentas, modelo e instruções), um ajudante pode trabalhar em **sua própria cópia do Git** em um branch, e um ajudante revisor lê e executa os arquivos alterados antes de o agente terminar. Seus modos personalizados e limites de gasto estão abaixo.

**Conteúdo:** [Modos personalizados e limites de gasto](#custom-modes-and-spend-caps) · [Seus próprios agentes ajudantes e a cópia própria deles do Git](#helper-agents-of-your-own-and-their-own-git-copy) · [Automações](#automations) · [Ferramentas e guias sob demanda](#tools-and-guides-on-demand) · [Edições cirúrgicas](#surgical-edits) · [Trabalho honesto: sem trapacear nos testes, sem reescritas](#honest-work-no-cheating-on-tests-no-rewrites) · [Arquivos de regras](#rules-files) · [Contexto, tokens e execução de ferramentas](#context-tokens-and-tool-execution) · [Relatórios, bugs pelo caminho, consultas e ajuda para modelos pequenos](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [Boa interface e projetos grandes](#good-ui-and-big-projects) · [Onde a IA coloca arquivos novos: a pasta Comedy Harness e o seu bloco de rascunhos](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [O ciclo de raciocínio e seu rastro](#the-reasoning-loop-and-its-trace) · [Esperar com um temporizador](#waiting-with-a-timer) · [Desfazer as alterações de arquivos da IA](#undo-the-ais-file-changes) · [Apps já saem prontos para usar: update.bat e um instalador](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Eventos ao vivo e o índice de conversas](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Modos personalizados e limites de gasto

- **Seus próprios modos.** Um arquivo Markdown em `.comedy/modes/` (o do projeto) ou `~/.comedy/modes/` (o seu; o do projeto vence com o mesmo nome) adiciona um modo ao lado de Agente, Plano, Meta, Boost e Chat. Os cinco nomes integrados não podem ser reutilizados (`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` é a lista de permissões (globs como `write_*` funcionam; omita-o para todas as ferramentas). `editPaths` limita onde as ferramentas de escrita de arquivos podem gravar, só dentro da pasta de trabalho; enquanto está definido, os comandos só rodam se `tools` citar `run_command`. `preset` é a permissão com que ele começa e `model` é um modelo opcional. O corpo é a instrução extra do modo. O servidor aplica a lista de ferramentas e os caminhos a cada chamada, inclusive dentro do `run_code`. O `/mode` do chat do terminal os lista e `/mode <name>` troca. No app, eles aparecem no menu de modos com um selo **Personalizado**, e `/mode <name>` também funciona lá; a IA é informada das regras do modo e recebe apenas as ferramentas dele. `GET /api/modes?ws=<folder>` os lista.
- **Limites de Gasto.** `spendCapChat` (dólares americanos por conversa), `spendCapDaily` (todas as conversas de hoje) e `spendWarnAt` (uma fração de um limite, `0.8` por padrão) no `settings.json` (`public/spendcap.js`). Antes de cada chamada ao modelo, o app e o chat do terminal os conferem: ao chegar em `spendWarnAt` de um limite, avisa uma vez, e no limite a execução é interrompida com uma mensagem que diz qual limite e quanto foi gasto. O custo é o que o provedor informa (o OpenRouter informa) ou o seu `modelPricing` (`{"provider:model": {"input": 0.5, "output": 1.5}}`, dólares por 1 milhão de tokens); modelos locais são gratuitos, a menos que você lhes dê um preço. `GET /api/spend/today` dá o total de hoje. No app, eles ficam em Configurações → Modelos e Chaves → **Preços e Gastos…**, e uma conversa interrompida por um limite diz isso sob a última resposta.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Seus próprios agentes ajudantes e a cópia própria deles do Git

Um agente ajudante é um arquivo Markdown em `.comedy/agents/` ou `.agents/agents/` (o do projeto) ou `~/.comedy/agents/` (o seu, para todos os projetos; o do projeto vence com o mesmo nome) (`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- O agente vê o nome e a descrição de cada ajudante e lhe passa trabalho com o `delegate_task` (`agent: "test-writer"`). Omita `tools` para liberar todas; os nomes de ferramentas de outros harnesses (`Read`, `Grep`, `Bash`, `Edit`…) são entendidos. `model` é `inherit` (o modelo da conversa) quando omitido; `steps` é quantas rodadas de ferramentas ele recebe (20, até 60). As Personalizações os listam.
- **`isolation: worktree`** (ou o `isolation: "worktree"` do `delegate_task` para qualquer ajudante): o ajudante trabalha em uma cópia própria do projeto no Git (`git worktree`, em `%TEMP%\comedy-worktrees\`), feita a partir do último commit, em um branch `comedy/helper-<name>-<id>`. Quando ele termina, as alterações dele são gravadas em commit nesse branch e a cópia é removida; o resultado informa o branch e o que mudou, então vários ajudantes podem alterar os mesmos arquivos sem atrapalhar uns aos outros. A sua pasta não é tocada, então o revisor e as verificações antes do “pronto” deixam essas alterações em paz. A aba Arquivos lista os branches dos ajudantes com **Ver Diferenças**, **Mesclar** e **Excluir**. Uma pasta que não é um repositório Git (ou ainda não tem commit) avisa isso.
- O modo de checkout Git Worktree agora avisa quando a pasta tem alterações sem commit (elas não estão na nova cópia).
- **`.worktreeinclude`**: um arquivo na raiz do repositório (padrões do `.gitignore`, um por linha) que lista arquivos locais ignorados de que uma nova worktree também precisa, como `.env.local` ou uma configuração de desenvolvimento. Cada arquivo que casa e que o Git ignora é copiado para uma nova worktree, no modo de checkout Git Worktree e na cópia de um ajudante (nunca por cima de um arquivo que já esteja lá; no máximo 2000 arquivos e 200 MB). Sem o arquivo, nada é copiado.
- **Ver um branch de worktree e mesclá-lo** (`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…` mostra o que um branch alterou desde que saiu do atual, e `POST /api/worktrees/merge` (`workspace`, `branch`, opcionalmente `keepConflicts`) o mescla no branch atual. Ele se recusa enquanto o projeto tem alterações sem commit (e as lista) e, em caso de conflito, aborta a mesclagem e lista os arquivos em conflito, a menos que `keepConflicts` deixe a mesclagem aberta para você resolver. Na aba Arquivos, **Mesclar** pergunta antes; em um conflito você escolhe **Deixar a IA Resolver** (a mesclagem continua aberta e a IA recebe os arquivos em conflito como a sua próxima mensagem) ou **Corrigir Eu Mesmo**.

<a id="automations"></a>

## Automações

As **Automações** (barra lateral, ou o `schedule_task` da IA) executam um prompt em uma programação, cada execução em uma conversa nova (“Automation: <name>”) na sua pasta de trabalho, com o seu próprio modelo e permissão. Programações: a cada 15, 30, 60 ou 360 minutos; diariamente em um horário definido; **uma vez** em uma data e hora (ela se desliga depois); ou **cron** (`minute hour day month weekday`, como `*/30 9-17 * * MON-FRI`; intervalos, passos, nomes, e dia do mês ou da semana como o cron faz). A janela mostra a próxima execução antes de você salvar, e a última execução de cada automação (concluída, ou por que falhou) com **Abrir Conversa**. Uma automação cuja pasta foi movida ou excluída não é executada (antes, continuava em outra pasta); a janela avisa e deixa você escolher uma nova.

- **O servidor do Comedy Harness as executa** (`server.js`, `public/schedule.js`), com o agente da CLI de terminal e sem janela, então elas continuam rodando com a página fechada ou recarregada, enquanto o próprio Comedy Harness estiver rodando (o app desktop: enquanto a janela dele está aberta; a versão para navegador: enquanto o `server.js` roda). Antes, elas só rodavam com a página aberta.
- **Os lembretes** ficam na mesma janela: um texto e um horário, e aparece uma notificação, sem nenhuma IA. Veja [O próprio Comedy Harness](tools.md#comedy-harness-itself).
- Ninguém acompanha uma execução: tudo o que precisaria do seu OK recebe um não e os downloads nunca rodam, então escolha a permissão de que ela precisa (Leitura Automática, Espaço de Trabalho, Sandbox ou Turbo). Uma execução para no seu limite de tempo: 30 minutos, a menos que você escolha outro. O formulário também define os dias da semana, o modelo e o nível de pensamento, e diz o horário em palavras; **Duplicar** cria uma nova a partir de outra. Quando uma execução termina, uma notificação avisa e um clique abre a conversa dela.

<a id="tools-and-guides-on-demand"></a>

## Ferramentas e guias sob demanda

Em vez de pôr todas as ferramentas e todos os guias em cada prompt, cada IA os procura quando a sua tarefa precisa (o catálogo parcial de ferramentas com função de pesquisa do OpenCode e o catálogo de habilidades do DeepSeek Harness, que guarda só resumos):

- **As ferramentas do dia a dia são carregadas**: `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. As demais (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) são citadas em uma linha do prompt.
- **`find_tool`** as procura pelo que o modelo quer fazer (ou por nomes exatos) e carrega as encontradas para o resto da conversa. Chamar uma pelo nome também a carrega e executa a chamada. Os modelos locais também as recebem agora (antes eles as perdiam por completo). Sem palavras, ele lista todas as ferramentas em grupos: as integradas, REA, cada servidor MCP (também os de um plugin) e cada extensão, e diz quais não estão disponíveis agora e por quê. `all github`, ou `all` e o nome de um servidor, mostra um grupo com o que cada ferramenta faz.
- **A lista de ferramentas mantém a sua ordem.** As ferramentas do dia a dia vêm primeiro, depois as extras carregadas na ordem em que foram carregadas: uma nova vai para o fim, uma usada de novo mantém o seu lugar, e quando mais de 8 estão carregadas, sai a usada há mais tempo. A lista de ferramentas é o início de cada requisição, então o modelo (e o cache de prompt de um provedor) não relê tudo a cada vez que uma ferramenta é carregada (a regra do DeepSeek Harness para o seu cache KV). A CLI de terminal faz o mesmo.
- **As ferramentas que as palavras do usuário pedem com clareza** são carregadas antes de o modelo começar (“tarefa em segundo plano” carrega o `manage_task`, “instalador” o `package_app`, “patch” o `apply_patch`, “clique … na página” o `web_interact`…), porque modelos pequenos raramente vão procurar. Cada ferramenta extra carregada recebe uma linha dizendo quando usá-la.
- **`find_guide`** carrega um guia pelo nome ou por palavras da tarefa (“good ui”, “installer”, “big project”, “git”). O prompt cita os guias, e uma mensagem que combina claramente com um recebe uma indicação de uma linha (“This task calls for good-ui: load it with find_guide before you start”). O `use_skill` continua funcionando como o nome antigo.
- **Os guias são carregados sozinhos.** Uma mensagem que cita um guia (ou diz REA / reverse engineer) o tem carregado antes de o modelo começar, e os guias que combinam com uma mensagem são indicados no prompt. Não existe mais um botão de anexar no painel Tarefas; o `@skill:<name>` em uma mensagem continua funcionando.
- **As regras da pasta chegam quando necessário**: o `AGENTS.md` ou `COMEDY.md` próprio de uma subpasta é adicionado ao primeiro resultado de ferramenta dentro dessa pasta (o arquivo da própria pasta de trabalho está no prompt, como antes).
- **Saídas longas são guardadas**: um resultado de ferramenta com mais de 24.000 caracteres é salvo em `.comedy/outputs/` na pasta de trabalho, e o modelo vê o começo e o fim e lê o resto em partes.

<a id="surgical-edits"></a>

## Edições cirúrgicas

Como todo modelo altera arquivos existentes (`lib/edit.js`), depois de estudar o código do editor e de patches do DeepSeek Harness e a ferramenta de edição do OpenCode com o Reverse Engineer Anything:

- O `edit_file` casa o `old_string` exatamente primeiro. Se isso falhar, ele tenta de novo, em ordem: sem os números de linha copiados do `read_file` (também quando só a primeira linha não os tem), com `\n` escritos por extenso transformados em quebras de linha, ignorando aspas e travessões tipográficos, espaços no fim da linha, indentação (o novo texto é reindentado para se ajustar) e espaçamento dentro das linhas. Cada passada precisa encontrar exatamente **um** lugar; dois lugares são um erro que lista os números das linhas deles.
- **Não Encontrado** mostra as linhas mais próximas do arquivo, com números, o quanto se parecem e a primeira linha que difere, para que a próxima tentativa possa copiá-las.
- **Por número de linha**: `start_line` / `end_line` substituem linhas a partir do último `read_file` do arquivo. O Comedy Harness as recusa se o arquivo não foi lido nesta conversa ou mudou desde então.
- O resultado mostra as linhas alteradas com um pouco de contexto, para que o modelo confira a sua edição sem ler o arquivo de novo. As quebras de linha próprias do arquivo (CRLF ou LF) são mantidas.
- O `multi_edit` usa a mesma correspondência para cada edição (tudo ou nada). O `apply_patch` calcula todos os arquivos antes, com uma correspondência de trechos tolerante, e não grava nada se alguma parte não se encaixar.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Trabalho honesto: sem trapacear nos testes, sem reescritas

As regras sob as quais toda IA trabalha (`public/integrity.js`, conferidas no servidor em `lib/guard.js`, então o app, os agentes ajudantes e a CLI as recebem):

- **Testes existentes só podem crescer.** Novos casos de teste são permitidos, e adicionar um nome a uma linha de importação existente também. Recusado: alterar ou remover uma linha de um teste existente, excluir ou mover um teste, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` em qualquer lugar, `if (false)`, `process.exit` ou `jest.mock` adicionado a um teste existente, um script `test` que deixou de executar os testes (`exit 0`, `echo`, `|| true`), e o mesmo por meio do `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Os testes que a própria conversa criou são dela.
- **Arquivos existentes são editados, não reescritos.** O `write_file` cria arquivos novos; sobrescrever um existente é recusado (a menos que esta conversa o tenha criado), e também uma edição que substitui 80% ou mais de um arquivo de 30+ linhas, ou um redirecionamento de shell sobre um arquivo de código existente. Sobrescrever também exige uma leitura antes.
- **Só as palavras do próprio usuário as suspendem**: “mude / atualize / edite o teste”, “o teste está errado”, “você pode editar os testes”, “atualize os snapshots”, ou “reescreva do zero”, “tulis ulang”. “Corrija os testes que estão falhando” não conta: em geral significa “faça-os passar”.
- Toda recusa diz por quê e o que fazer em vez disso (corrigir o código, adicionar um novo caso de teste, perguntar ao usuário). Os guias `honest-testing` e `surgical-edits` explicam o método.

<a id="rules-files"></a>

## Arquivos de regras

O que toda IA é instruída a seguir, encontrado do jeito que as pessoas os guardam, do mais geral ao mais específico (um mais específico vence) (`lib/rules.js`):

- **Os seus, para todo projeto**: `~/.comedy/COMEDY.md` (ou `AGENTS.md`) e `~/.comedy/rules/*.md`.
- **Pastas acima do projeto**: `COMEDY.md` ou `AGENTS.md` em cada pasta pai, até a sua pasta pessoal.
- **O projeto**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md` e as pastas de regras `.agents/rules/` e `.comedy/rules/`.
- **Suas notas privadas**: `COMEDY.local.md`, `AGENTS.local.md`.
- Os arquivos de regras próprios de outras ferramentas de IA (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) não são regras aqui: coloque o que toda IA deve seguir em `AGENTS.md` ou `COMEDY.md`. Os que são Markdown ainda são lidos como contexto, como explicado abaixo.
- **Os arquivos Markdown do projeto são lidos primeiro** (`lib/projectdocs.js`). Antes que uma IA trabalhe em uma pasta, o próprio Comedy Harness lê os arquivos Markdown dela e entrega os que mais dizem: uma passagem de trabalho, `CLAUDE.md`, o README, um plano, notas. Quanto cabe depende do modelo; os demais só são citados, e a IA os abre quando a tarefa precisa. São contexto, não ordens. De uma pasta em que você ainda não confia só são dados os nomes, e uma pasta chamada `DO NOT READ` nunca é aberta.
- Uma linha `@docs/style.md` traz esse arquivo para dentro (até 4 níveis). Arquivos com o mesmo texto são listados uma só vez, então um `COMEDY.md` que só diz `@AGENTS.md` não acrescenta nada.
- Um arquivo de regras cujo front matter tem `paths:` (ou `globs:`) com padrões como `src/**/*.ts` não entra no prompt: ele vem com o primeiro resultado de ferramenta que toca um arquivo correspondente, como o `AGENTS.md` próprio de uma subpasta.
- Personalizações → Regras lista todos os arquivos encontrados e o que cada um cobre. A CLI de terminal agora também os recebe, com as suas memórias e instruções personalizadas.

<a id="context-tokens-and-tool-execution"></a>

## Contexto, tokens e execução de ferramentas

Como o loop do agente gasta a janela de contexto do modelo e executa as suas ferramentas, para todo modelo, no app e na CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Esquemas de ferramentas compactos.** Os esquemas das ferramentas vão com cada requisição, então são reduzidos na transmissão ao que um modelo precisa para fazer uma chamada: nomes, tipos, obrigatórios, valores permitidos, notas curtas. As partes só de validação (`additionalProperties`, padrões de regex, `maximum: 9007199254740991`, `$schema`) são descartadas e as uniões são fundidas (o `update_analysis_settings` do REA lista cada uma de 28 configurações como um ramo próprio: 9,4 KB, agora 1,5 KB). Os modelos locais recebem o perfil `tiny` (um tipo simples por campo, notas curtas, aninhamento profundo reduzido a uma linha de nomes de campos); os modelos na nuvem recebem o `lean`. As 255 ferramentas do REA: 258 KB como antes, 164 KB no tiny (37% a menos); as quatro ferramentas do REA carregadas para uma pergunta sobre o REA: de 6,0 KB para 3,9 KB por requisição. Um esquema compacto só afrouxa um esquema (conferido em milhares de chamadas geradas contra todas as ferramentas do REA); o reparo de chamadas, o `find_tool` e as próprias ferramentas ainda usam os esquemas completos. O `schemaProfile` (`full`, `lean`, `tiny`) no `settings.json` substitui a escolha.
- **Compactação progressiva.** Quando uma requisição passaria de 80% da janela do modelo, a parte mais antiga é condensada primeiro: turnos anteriores inteiros são resumidos pelo modelo (juntados ao resumo anterior; cada mensagem recebe a sua parte do orçamento do resumidor, então um fato no meio de um texto longo colado sobrevive) e, se for preciso, as etapas mais antigas da tarefa em andamento viram pistas exatas de uma linha. A última mensagem e as etapas mais novas nunca são condensadas, e uma chamada de ferramenta nunca é separada do seu resultado. As mensagens condensadas continuam na tela; um cartão diz o que foi condensado (“about 30k → 15k of 33k tokens”). Se o modelo não conseguir escrever um resumo, é usada uma lista simples do que aconteceu. O `/compact` ainda condensa tudo de uma vez.
- **A saída das ferramentas é dimensionada pela janela.** Os resultados da etapa mais recente podem ocupar até 40% da janela; os mais antigos ainda mostrados por inteiro, um quinto (modelos locais, no máximo 16.000 caracteres). O meio é cortado, o começo e o fim são mantidos, e um arquivo de saída salva é indicado pelo nome.
- **Tokens e custo.** Os tokens de entrada, de saída e em cache de cada resposta (e o custo, quando o provedor informa um, como o OpenRouter; não há lista de preços inventada), tokens por segundo para modelos locais, totais por conversa incluindo os agentes ajudantes: em cada resposta, na dica do medidor de contexto e com o `/cost` (app e CLI; o `comedy run` imprime o total no fim). Ganchos para plugins: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Execução em lote e atalhos.** As leituras em uma mesma resposta que não precisam de OK (`read_file`, `list_dir`, `search_files`, `web_fetch`…) rodam ao mesmo tempo, até 6, com os resultados na ordem pedida; os ajudantes distribuídos juntos já faziam isso. Quando o usuário nega uma chamada, o resto dessa resposta é pulado; uma alteração em um arquivo cuja alteração anterior na mesma resposta falhou também é pulada (“leia-o de novo primeiro”). Toda chamada ainda recebe uma resposta.
- **Edições paralelas seguras.** As alterações em um mesmo arquivo rodam uma de cada vez (`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` e a reversão de um trecho esperam umas pelas outras por arquivo, então duas chamadas ao mesmo tempo não podem se sobrescrever (o mesmo arquivo com outra grafia, um link simbólico ou uma caixa de letras diferente é o mesmo arquivo; alterações em vários arquivos os travam em uma ordem fixa). Um arquivo que você ou um comando alterou depois de a IA lê-lo é detectado antes de ser sobrescrito: a edição é recusada com “changed since you read it, read it again before editing” (`lib/guard.js`).
- **Quedas de rede.** Wi-Fi que sumiu, uma VPN reconectando, um DNS que não responde ou uma conexão reiniciada não encerram o turno (`public/netretry.js`). Uma queda recebe o seu próprio orçamento de novas tentativas de 10 minutos, à parte do de um provedor ocupado, com esperas que começam em 2 segundos, dobram até um minuto e têm variação aleatória; uma espera termina mais cedo quando o computador volta a ficar online. Uma resposta cortada no meio continua de onde parou em vez de recomeçar; nenhuma chamada de ferramenta dessa etapa foi executada ainda, então nada roda duas vezes. Uma resposta do provedor (uma chave errada, um limite de taxa) não é uma queda. Um modelo local que recusa a conexão não é tentado de novo, já que não está rodando. App e CLI.
- **Dirigir enquanto a IA trabalha** (`public/steering.js`). No app, `Ctrl+Enter` (ou `/steer <text>`) alcança o turno em andamento na sua próxima etapa, depois das chamadas de ferramentas da etapa atual ou antes de o turno terminar, sem interrompê-lo. O `/inject <text>` só acrescenta contexto: ele entra no turno na próxima etapa, ou na próxima mensagem que você enviar quando nada está rodando, e não inicia um turno por conta própria. O `Enter` simples faz o mesmo em um trabalho com etapas: a IA termina a etapa em que está, lê a sua mensagem e coloca o que for novo na lista de tarefas. Uma linha acima da caixa deixa você editá-la, retirá-la ou deixá-la esperar até a resposta terminar; **Configurações → Geral** faz todas as mensagens esperarem. Uma resposta simples, sem etapas, termina primeiro. Enquanto a IA faz uma pergunta, o que você digita é a sua resposta. O chat do terminal tem o mesmo `/steer <text>` e `/inject <text>` enquanto um turno roda, e o mesmo vale para qualquer outra linha digitada em um terminal durante um trabalho; comandos e linhas vindas de um pipe esperam o fim do turno.
- **Um plano que pode mudar** (`public/tasklist.js`). Em um trabalho com várias etapas, a IA mantém uma lista de tarefas com `todo_write`: você a vê embaixo da resposta e em **Tarefas**. Uma etapa que se mostra desnecessária sai da lista, ou continua nela como ignorada, com o motivo. Uma etapa ignorada não é trabalho pendente: a IA não é mandada de volta para ela, e ela não entra na conta. Igual no app, no terminal e nas IDEs.
- **Os comandos transmitem a saída, e Parar os interrompe.** O `run_command` mostra a sua saída no cartão da ferramenta (e na CLI) enquanto roda. Parar agora também encerra o comando e tudo o que ele iniciou; antes, ele continuava rodando até o tempo limite.
- **Chamadas de ferramentas dentro do `run_code`.** Cada chamada de ferramenta que um script do `run_code` faz é listada sob o cartão dele enquanto roda (a ferramenta, uma prévia curta do que recebeu, ✓ ou ✗ e quanto tempo levou) e fica com a conversa, então o cartão não é um bloco opaco. O chat do terminal as imprime como linhas `↳`, e `--output-format stream-json` as envia como eventos `tool_progress`.
- **Código que precisa da sua permissão.** Quando um script do `run_code` quer fazer algo que precisa ser perguntado, o cartão de sempre aparece embaixo dele, e o script espera a sua resposta. O que você permite para esta conversa vale também para o resto do script. Se você disser não, o script sabe o motivo e pode continuar sem isso.
- **Diffs de verdade.** As edições mostram um diff unificado do arquivo (adicionado, removido, contexto, números de linha) no cartão da ferramenta e na aba Arquivos, com contagens exatas de adicionado/removido. O texto de resultado do próprio modelo não muda.
- **“18.2k until auto-compact”.** Ao lado do medidor de contexto, quantos tokens restam antes de a próxima requisição ser compactada (a mesma soma que a verificação de compactação faz, então chega a 0 exatamente quando isso acontece). A dica tem os números exatos. A CLI o imprime depois de cada turno.
- **`/context`** mostra o que enche a janela, parte por parte: as instruções básicas, os arquivos de regras, as suas instruções personalizadas, as memórias, o resumo dos turnos condensados, as ferramentas enviadas agora e as carregadas depois, mensagens, resultados de ferramentas, imagens, o espaço reservado para a resposta, o que está livre e quanto falta para a compactação automática.
- **`/btw <question>`** faz uma pergunta lateral sobre a conversa (o modelo vê as últimas mensagens dela) e mostra a resposta em uma janela. Nada é adicionado à conversa, então o trabalho em andamento não é atrapalhado. App e CLI.
- Verificações: `npm test` (ou `node --test scripts/checks`): esquemas, compactação, uso, diffs, relatórios, consultas, Big Brain, janelas do Ollama, visão integrada, o seletor de cor, regras de permissão, arquivos de regras, checkpoints, hooks, formatos de transmissão, o Sandbox e outros limites rígidos, notebooks, recursos e prompts do MCP, o cabeçalho da API e a política de segurança da página, e Ambientes, GitHub e as ferramentas de prévia.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Relatórios, bugs pelo caminho, consultas e ajuda para modelos pequenos

Para toda IA do Comedy Harness (modelos na nuvem e locais, todos os modos, agentes ajudantes e a CLI):

- **Um relatório no fim de um trabalho** (`public/report.js`). Um trabalho que usou ferramentas termina com **Alterado**, **Adicionado**, **Corrigido pelo caminho**, **Verificado** (o que foi executado e o que mostrou) e **Não feito ou não verificado**. Quando uma resposta não tem relatório, o harness acrescenta um a partir do log de ferramentas (arquivos alterados com contagens +/−, arquivos adicionados, comandos com os seus códigos de saída); quando o relatório do modelo deixa de fora um arquivo que ele alterou, o arquivo é citado. Nunca só pela palavra do modelo.
- **Bugs corrigidos pelo caminho.** Toda IA é instruída a corrigir os bugs pequenos e claramente certos que encontrar, mesmo fora da sua tarefa (e a descrever os grandes ou pouco claros em vez de alterá-los; os testes nunca são enfraquecidos). O revisor do trabalho em equipe também os procura. Os modelos pequenos também recebem a **varredura de bugs** do Big Brain (abaixo), porque uma regra sozinha não bastava: o gemma4:e4b leu `price * 9` sob um comentário “10% off” quatro vezes e nunca o mencionou, até a varredura lhe mostrar o código.
- **Pesquisar em vez de desistir** (`public/lookup.js`). Toda IA com pesquisa na web é instruída a pesquisar um nome, termo ou erro que não conhece em vez de pedir ao usuário que o explique. Quando uma resposta ainda desiste (“MCP is not a concept I know”, “provide more context on what X is”), o harness pesquisa uma vez e o modelo responde de novo a partir dos resultados. Salvaguardas: só para uma resposta que diz claramente que não sabe; só para palavras que o usuário escreveu (nunca um termo que o modelo trouxe); nunca sobre coisas ou arquivos do próprio usuário; uma vez por turno, nunca para algo já pesquisado, e a segunda resposta não é conferida de novo; resultados que não mencionam o termo contam como nada encontrado, e a resposta então diz isso. O “MCP” é explicado a toda IA (como o “REA”): o Model Context Protocol, como o REA funciona, quais outros servidores estão conectados e como conectar um (veja Servidores MCP acima).
- **Big Brain** (`public/plugins/bigbrain.js`, oculto). Para todo modelo, fatos exatos que os modelos pequenos erram são calculados em código e colocados ao lado da mensagem, e uma resposta que os contradiz recebe o fato certo acrescentado: letras em uma palavra (strawberry tem 3 r), qual decimal é maior (9,9 > 9,11), números primos (391 = 17 × 23), dias da semana e dias entre datas. Os modelos pequenos (14B ou menos, ou nomes como mini/nano/lite/7b) e qualquer modelo com o raciocínio em Desligado ou Baixo também recebem uma breve ajuda de raciocínio, uma nota passo a passo para perguntas-armadilha e problemas de enunciado, e a varredura de bugs: quando um trabalho que alterou código termina e funciona, uma pergunta focada com o código diante dele (“para cada função, compare o que o comentário ou o nome dela diz com o que ela faz”). Reproduzindo a requisição real: 0 de 3 acharam o bug sem o código à vista, 3 de 3 com ele.

<a id="good-ui-and-big-projects"></a>

## Boa interface e projetos grandes

- **Boa interface**: em qualquer mensagem sobre uma interface de usuário (uma página, tela, formulário, painel, HUD de jogo, em vários idiomas), o prompt indica a toda IA o guia `good-ui`, que ela carrega com o `find_guide`. O guia cobre layout e uma escala de espaçamento, tipografia, tokens de cor com contraste legível e um tema escuro, botões de verdade e campos com rótulo, foco, estados de carregamento, vazio e erro, acessibilidade, tamanhos de celular a desktop e conferir o resultado antes de dar por concluído.
- **Projetos grandes**: o guia `big-projects` (comece com o `list_dir` em profundidade 2 e o README e o manifesto, depois pesquise em vez de ler tudo) é indicado quando uma mensagem trata de um projeto inteiro. As ferramentas de arquivos filtram sozinhas (`lib/scan.js`):
  - Ignorados: dependências, saída de compilação, caches, ambientes virtuais, `.git`, tudo o que está no `.gitignore`, lockfiles, arquivos minificados e source maps, binários e arquivos com mais de 1 MB.
  - O `list_dir` os marca (e aceita `depth` de 1 a 4 para uma árvore); o `search_files` diz o que ignorou; o `read_file` lê arquivos grandes em partes.
  - Para olhar dentro de um mesmo assim, informe o caminho dele.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Onde a IA coloca arquivos novos: a pasta Comedy Harness e o seu bloco de rascunhos

Dois lugares próprios da IA, ambos fora dos seus projetos (`lib/workfolders.js`, `public/scratchpad.js`):

- **A pasta Comedy Harness** (`Documents\Comedy Harness`, ou a pasta em `COMEDY_OUTPUT_DIR`) é para onde vão os arquivos prontos quando uma conversa não tem pasta de projeto. Ela tem uma subpasta para cada tipo de arquivo: `Images`, `Documents`, `Videos`, `Sounds`, `3D` e `Projects\<name>` para um app inteiro. Toda IA é informada disso. Um arquivo gravado solto na pasta é movido para a subpasta certa pelo seu tipo (`.png` para `Images`, `.docx` para `Documents`…), uma pasta chamada `images` ou `media\images` é incorporada a `Images`, e uma pasta que a IA inventou ali (`cheese-guide\index.html`) vai para `Projects`, para que a pasta não se encha de arquivos perdidos.
- **Capturas de Tela**: cada imagem que a IA tira da tela ou de uma página da web é salva em `Documents\Comedy Harness\Screenshots`, com a ferramenta, a hora e o site no nome. Elas ficam até você excluí-las, mesmo quando o chat é excluído.
- **O bloco de rascunhos** é uma pasta privada para cada conversa (`scratch\<chat id>` na pasta de dados) para rascunhos, renderizações de teste e scripts temporários. A IA grava `scratchpad/draft.png`, e o app e a CLI transformam isso no caminho real antes de a chamada rodar. A pasta é uma pasta permitida para essa conversa, então não precisa de aprovação, e só o arquivo final chega até você. `GET /api/scratch?sessionId=…` lista o que há no bloco de rascunhos de uma conversa, `POST /api/scratch/keep` (`sessionId`, `path`, opcionalmente `workspace`) copia um arquivo para a pasta do projeto ou para a pasta Comedy Harness (nunca por cima de um arquivo existente), e `POST /api/scratch/clear` o esvazia. A aba Arquivos lista o bloco de rascunhos de uma conversa com **Manter**, **Abrir Pasta** e **Limpar Bloco de Rascunhos**. O bloco de rascunhos de uma conversa excluída é removido na inicialização quando tem uma semana.

<a id="the-reasoning-loop-and-its-trace"></a>

## O ciclo de raciocínio e seu rastro

Todos os modelos trabalham no mesmo ciclo: pensar, agir, olhar o resultado, repetir e responder (`public/react.js`, `public/turnloop.js`).

- **Raciocínio e Pesquisa** é um só bloco no chat: os pensamentos, as pesquisas na web e as páginas lidas em sequência, cada passo com seu título e os sites usados. Fica aberto enquanto a IA trabalha nele e fecha quando a resposta começa; clique para abrir de novo.
- **Rastro**, abaixo de uma resposta, mostra todo o caminho passo a passo: o que a IA pensou, o que fez, o que voltou e quanto tempo cada parte levou. **Copiar** dá o texto e **Salvar** um arquivo `.jsonl`. Ele é lido do próprio chat, então chats antigos também têm rastro.
- **Modelos que não conseguem chamar ferramentas** também funcionam nos modos Agente, Meta e Boost: escrevem uma decisão por vez, e o Comedy Harness a executa com as mesmas permissões e verificações.
- **Acabaram os passos?** A IA ganha uma última resposta para dizer o que tem e o que falta, em vez de parar em silêncio. O mesmo acontece quando ela só repete chamadas que não mudam nada. Se todas as alterações em um arquivo falharam, a resposta diz isso, não importa o que o modelo afirme.
- CLI: `/trace`, `/trace save [file]` e `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Esperar com um temporizador

Quando a IA espera algo demorado (uma compilação, os testes, um download), ela define um temporizador e dorme em vez de verificar várias vezes (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **Ela estima o tempo.** O primeiro temporizador é quanto o mesmo comando levou antes, ou um minuto. Depois ela segue o progresso que o programa mostra: mais curto se for mais rápido que o esperado, mais longo se for mais lento, no máximo 30 minutos.
- **Ela acorda antes** quando a tarefa termina, quando aparece o texto que espera ou quando você envia uma mensagem.
- Uma linha acima da caixa de mensagem mostra o temporizador, o tempo restante e o progresso, com **Acordar Agora**.

<a id="undo-the-ais-file-changes"></a>

## Desfazer as alterações de arquivos da IA

Antes de o `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` ou `package_app` alterarem um arquivo, uma cópia é guardada, por conversa e por mensagem (`lib/checkpoints.js`, em `checkpoints/` ao lado das conversas; excluída junto com a conversa). Com os snapshots do espaço de trabalho inteiro (abaixo), as alterações feitas por comandos também são cobertas; sem o Git no seu PC, não são.

- **É só pedir**: diga à IA para desfazer o trabalho dela (“desfaça isso”, “volte como estava”) e ela desfaz (`undo_changes`): o último turno, o chat inteiro ou um arquivo, incluindo o que os comandos mudaram. Dá para desfazer o desfazer também. Ela pergunta antes se isso sobrescrever algo que você mudou depois (o Turbo nunca pergunta).
- **Aba Arquivos**: **Reverter** em um arquivo o devolve ao que era antes de esta conversa alterá-lo (um arquivo que a conversa criou é excluído); **Desfazer Todas as Alterações de Arquivos** faz isso com todos os arquivos.
- **Alterações Desde Sua Última Mensagem** (aba Arquivos, com os snapshots do espaço de trabalho inteiro ligados): todos os arquivos que o último turno alterou na pasta do projeto, comandos incluídos, cada um com o seu diff em partes. **Reverter Parte** devolve uma parte e deixa o resto; o `/rewind` também pode desfazer isso.
- **Entregáveis**: quando um turno alterou arquivos na pasta do projeto, um cartão sob a sua última resposta os lista (adicionados, alterados ou excluídos, linhas adicionadas e removidas; os arquivos que a IA entregou são marcados) com **Revisar**, que abre a aba Arquivos.
- **`/rewind`** (ou `Alt+Shift+Z`, ou **Voltar…** no menu do título) lista as suas mensagens, da mais nova para a mais antiga, com os arquivos que a IA alterou em cada turno. As mensagens que você enviou enquanto a IA trabalhava também estão na lista. Cada mensagem sua também tem um botão **Voltar** na conversa. Escolha uma e como voltar:
  - **Código e Conversa**: os arquivos voltam a como eram antes dessa mensagem, e a conversa volta a ela; a sua mensagem espera na caixa de novo. O que a IA pôs em andamento depois também volta: tarefas em segundo plano e ajudantes param, conversas que ela iniciou vão para Excluídas Recentemente, e o que ela agendou ou lembrou fica como antes. Você é consultado primeiro, com tudo em uma lista. O que já saiu, como um push ou um pull request, fica, e os commits do Git também.
  - **Só Código**: os arquivos voltam; as mensagens ficam.
  - **Só Conversa**: a conversa volta a essa mensagem; os arquivos ficam como estão.

  O que veio depois da mensagem é mantido como um branch para o qual você pode voltar (‹ ›, como depois de Editar e Tentar de novo). Os modos de código ficam desligados para uma mensagem depois da qual nenhum arquivo mudou. Os desfazimentos anteriores são listados com **Desfazer Este Desfazer**. Clicar com o botão direito em uma das suas mensagens → **Desfazer Alterações de Arquivos a Partir Daqui…** é o mesmo que Só código.
- **Editar ou tentar de novo** uma mensagem anterior pergunta se os arquivos também devem voltar, para que a nova resposta comece de onde a antiga começou.
- Um arquivo alterado depois por você ou por um comando é citado antes de ser sobrescrito. O estado anterior a um desfazimento também é guardado (“Antes de um desfazer anterior”), então um desfazimento pode ser desfeito. A aba Arquivos acompanha: um desfazimento tira os arquivos da lista dela, e desfazer esse desfazimento os recoloca nela.
- CLI: `/rewind`, ou `comedy rewind [chat]`.
- **Snapshots do espaço de trabalho inteiro** (`lib/snapshots.js`, ligados por padrão; `"workspaceSnapshots": false` no `settings.json` os desliga; exige o Git no PATH). O app e a CLI marcam o início e o fim de cada turno, e a pasta do projeto recebe um snapshot antes e depois de cada `run_command`. O que os comandos alteraram em um turno então se junta às cópias de arquivos desse turno, então **o `/rewind` e o Reverter também desfazem o que os comandos alteraram**, não só o que as ferramentas de arquivos fizeram. Os snapshots são um repositório Git separado na pasta de dados (`snapshots/`), nunca no `.git` do próprio projeto, e funcionam em pastas que não são repositórios Git. Eles seguem o `.gitignore` e a mesma lista de exclusão das ferramentas de arquivos (dependências, saída de compilação, binários), ignoram arquivos com mais de 2 MB (256 KB para binários) e guardam os últimos 80 turnos de uma conversa. Uma pasta lenta demais para um snapshot (mais de 4 segundos para um comando) guarda só as marcas dos turnos.
  - `POST /api/snapshots/revert-hunk` devolve um trecho do diff de um arquivo (`ws`, `file`, `hunkIndex` ou `hunkHeader`, opcionalmente `sessionId` e `turn`) e deixa o resto da alteração em paz. Se vierem `hunkIndex` e `hunkHeader` juntos, o trecho naquele índice ainda deve ter esse cabeçalho (o arquivo pode ter mudado desde que foi mostrado), ou nada muda.
  - `GET /api/snapshots/net?sessionId=…&turn=…` dá o diff líquido de um turno: o que o turno inteiro alterou na pasta, do início ao fim, quantas etapas e comandos tenham sido necessários. `&live=1` compara o início do turno com a pasta como está agora (a aba Arquivos usa isso).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Apps já saem prontos para usar: update.bat e um instalador

Toda IA do Comedy Harness (modelos na nuvem e locais, modos Agente, Meta e Boost, agentes ajudantes e a CLI de terminal) termina um app que constrói com duas coisas na pasta do app:

- **`update.bat`**, sempre com esse nome. Clique duas vezes e tudo fica atualizado: ele fecha o app se estiver rodando, obtém o código mais recente com `git pull` (só em um repositório git com um branch remoto), atualiza as dependências (npm, pip), recompila o app, recompila o instalador, diz onde ele está e espera uma tecla. `update.bat nopause` faz o mesmo sem a espera.
- **`installer\<App>-Setup-<version>.exe`**, recompilado a cada execução do `update.bat` com o IExpress, que faz parte do Windows (nada para baixar). Ele instala para o usuário atual em `%LOCALAPPDATA%\Programs\<App>`, com atalhos no menu Iniciar e na Área de Trabalho e uma entrada em Configurações > Aplicativos para desinstalá-lo. Ele não é assinado digitalmente, então o Windows pode dizer “O Windows protegeu o computador” na primeira vez: Mais informações > Executar assim mesmo.

Como funciona:
- Uma regra em `public/textrules.js` diz a todo modelo para fazer isso. No modo Plano, o plano termina com essa etapa; no modo Chat, a resposta inclui o `update.bat` ou oferece o modo Agente.
- A ferramenta `package_app` grava os dois a partir de um modelo testado (`lib/ship.js`). Ela reconhece apps web simples, Node, Electron, Python, .NET, Go e Rust. A habilidade `update-and-installer` (em `skills/`) tem os detalhes de cada tipo de app.
- O `package_app` confere o que recebe: caminhos escritos a partir da pasta de trabalho (`pomo/index.html` para o app em `pomo`) são corrigidos, um caminho que não existe é recusado com o que está errado, e linhas de comentário ou de marcador de posição são removidas dos comandos.
- Verificações do harness, no máximo uma vez cada por mensagem:
  - O agente criou um app novo mas parou sem o `update.bat` ou o instalador: ele recebe mais uma passada, com o que falta.
  - Ele chamou o `package_app` mas nunca executou o `update.bat`, então ainda não há um arquivo de instalação: recebe mais uma passada para executá-lo. Se o `update.bat` falhou, mais uma passada para consertá-lo.
  - Ele respondeu a “crie um app para mim” com código na conversa, ou disse que criou arquivos mas não gravou nenhum (modelos locais pequenos fazem isso): recebe mais uma passada com o conteúdo real da pasta.
  - Se a passada extra não resolver, uma nota no fim da resposta diz o que ainda falta, para que “criei o instalador” nunca prevaleça quando não há nenhum.
- A Guarda de Downloads olha dentro dos scripts que um comando executa. Quando o `update.bat` instala pacotes ou baixa código, executá-lo pergunta antes. Os arquivos `.bat` e `.cmd` são sempre salvos com quebras de linha do Windows, ou o `cmd` os lê errado.
- Não vale para pequenas edições em algo que não é um app, scripts avulsos, bibliotecas, ou quando você diz “sem instalador”. No macOS e no Linux o script é o `update.sh`, e não há `.exe` de instalação.

<a id="live-events-and-the-chat-index"></a>

## Eventos ao vivo e o índice de conversas

- **Fluxo de eventos ao vivo.** `GET /api/events` é um fluxo de Server-Sent Events do que o Comedy Harness está fazendo, para todas as superfícies de uma vez (`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn` e `workspace.merged`. Como toda chamada `/api`, ele precisa do cabeçalho próprio do app, então leia-o com `fetch`. `?since=<seq>` (ou `Last-Event-ID`) reproduz o que você perdeu dos últimos 500 eventos, e um evento `bus.gap` avisa quando isso é antigo demais. `?types=tool.start,tool.end` e `?sessionId=<chat>` o estreitam. Um cliente lento demais para acompanhar é descartado em vez de segurar o servidor. `GET /api/events/stats` mostra os contadores, o observador de pastas, o índice de conversas e se os snapshots estão ligados.
- **Pesquisa de conversas.** Encontrar uma conversa anterior (`search_chats`, “o que fizemos da última vez?”) usa um índice de texto completo em SQLite, o `chat-index.sqlite` na pasta de dados (`lib/chatindex.js`, o `node:sqlite` integrado do Node). Os arquivos das conversas continuam sendo a única fonte da verdade: o índice é reconstruído a partir deles e atualizado alguns segundos depois de uma conversa ser salva. Onde o `node:sqlite` não está disponível, a pesquisa recorre ao índice JSON mais antigo (`chat-index.json`).

---

← [Recursos](features.md) · [Todas as páginas](README.md) · [Modelos e provedores](models.md) →
