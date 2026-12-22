<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Modelos e provedores

Modelos locais do Ollama, outros servidores de modelos neste PC, 36 provedores na nuvem, preços, esforço de raciocínio e o que o Comedy Harness faz para que modelos locais pequenos consigam usar ferramentas.

**Nesta página:** [Provedores de modelos](#model-providers) · [Servidores de modelos e preços](#model-servers-and-prices) · [Esforço de raciocínio para modelos na nuvem](#thinking-effort-for-cloud-models) · [A janela de contexto dos modelos locais acompanha este PC](#context-window-for-local-models-follows-this-pc) · [Chamada de ferramentas com modelos locais](#tool-calling-with-local-models) · [Modelos pequenos: chamadas robustas, manter o foco, terminar com honestidade](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Provedores de modelos

Escolha um provedor em **Configurações → Modelos e Chaves**, cole a chave dele e os modelos aparecem no seletor de modelos. As chaves ficam guardadas só no `settings.json` deste computador, adicionadas pelo servidor local (a página nunca as vê), e são enviadas apenas a esse provedor. No Windows elas são **criptografadas em repouso** com a sua conta do Windows (DPAPI, `lib/secrets.js`): chaves de API, chaves de pesquisa na web e os tokens no ambiente e nos cabeçalhos dos servidores MCP. Só a sua conta do Windows neste PC consegue lê-las de volta, então um `settings.json` copiado não contém nenhuma chave utilizável (em outro PC ou conta elas contam como ausentes: cole-as de novo). As chaves salvas antes são criptografadas na próxima inicialização.

| Estilo de API | Provedores |
|---|---|
| Compatível com OpenAI | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi for Coding, Z.AI (+Coding CN), Qwen Token Plan (3 regiões), Xiaomi MiMo (+3 planos de tokens), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen e Go, Cloudflare Workers AI e AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

As URLs base da Cloudflare e do Azure contêm um `{PLACEHOLDER}` (ID da conta, ID do gateway ou nome do recurso) a preencher. Assinaturas em que só os apps próprios delas permitem entrar (GitHub Copilot, ChatGPT/Codex, Radius) não estão incluídas.

**O menu de modelos** tem um grupo **Usados Recentemente** no topo: os últimos 5 modelos que responderam a você (só escolher um não conta; `recentModels` no `settings.json`). Ele aparece quando há mais de 6 modelos para rolar e se oculta enquanto você filtra, para que uma pesquisa liste cada modelo uma só vez. Um **Auto Router** (`router:auto`, `--model router:auto` na CLI) escolhe um modelo para cada turno conforme o que o turno precisa: imagens ou vídeo, ferramentas e programação, tamanho da mensagem, perguntas rápidas e um modelo local do Ollama quando você está offline; as chamadas de ferramentas seguintes em um turno ficam no modelo que o começou. As suas próprias regras vão em `virtualModels` (`lib/router.js`). O botão do modelo mostra para onde o Auto enviou o último turno (`→ <model>`), e a sua dica diz por quê. O x ao lado de um modelo usado recentemente o tira da lista, e **Limpar** esvazia a lista. Todo modelo não fixado tem um botão de alfinete simples, que aparece quando o ponteiro está na linha dele, como numa conversa: ele fixa o modelo no topo (`pinnedModels`), assim como um clique com o botão direito. O alfinete cheio em **Fixado** desafixa o modelo. Cada janela lê as duas listas de novo quando o menu abre, então um modelo usado em outra janela também aparece.

<a id="model-servers-and-prices"></a>

## Servidores de modelos e preços

Tudo em Configurações → Modelos e Chaves. Nada aqui baixa nada por conta própria.

- **Servidores de Modelos Neste PC** (`lib/localengines.js`, **Servidores de Modelos Neste PC…**). Além do Ollama, o LM Studio (porta 1234), o `llama-server` e o roteador `llama serve` do llama.cpp (8080, 9931) e o vLLM (8000) são encontrados nas suas portas habituais, e **Adicionar um Servidor** aceita qualquer outro servidor compatível com a OpenAI neste PC, pelo seu endereço. Só os endereços do próprio PC (127.0.0.1, localhost, ::1) são testados; nada na rede é varrido. Os modelos deles aparecem no menu de modelos com a janela de contexto e o que sabem fazer, e **Carregar** / **Descarregar** funcionam onde o servidor os tem. `GET /api/local-engines`, `POST /api/local-engines/load` e `/unload`. O Strata também é encontrado, e **Strata Neste PC** lista os perfis salvos para adicionar. Um servidor com **Iniciar ao abrir o Comedy Harness** marcado inicia sozinho quando o app abre e nada responde na porta dele, como o Ollama, e para em até 5 segundos quando o app fecha (só o que o Comedy Harness iniciou, incluindo o Ollama; um servidor que você iniciou continua): o Strata com `strata runtime start --profile <profile>`, o LM Studio com `lms server start`, qualquer outro servidor com o comando que o iniciou (ou o comando de início digitado ao adicioná-lo) (`lib/serverstart.js`). **Parar** encerra um servidor que está em execução ou ainda iniciando, e a memória dele fica livre de novo: o Strata e o LM Studio pelos próprios comandos (a janela do LM Studio continua aberta), qualquer outro servidor encerrando o programa na porta dele com tudo o que ele iniciou. Um servidor no Docker, no WSL ou atrás de SSH não é tocado, e o app diz onde pará-lo (`lib/serverstop.js`, `POST /api/local-engines/stop`). Cada servidor leva o nome do app que o executa (Strata, Jan, KoboldCpp, LM Studio…), descoberto pelo programa na porta dele e pelos programas que o iniciaram; o motor dentro dele (llama.cpp, vLLM) aparece abaixo do nome (`lib/serverapps.js`).
- **Entrar em um Provedor** (`lib/provideroauth.js`, **Entrar em um Provedor…**; `/login` e `/logout` no chat do terminal). Para um provedor que oferece login por OAuth no lugar de (ou além de) uma chave de API. O Comedy Harness não tem um app OAuth próprio: você registra um no provedor e informa o ID do cliente, os endereços e os escopos dele. O login acontece no seu navegador (PKCE) ou com um código que você digita na página do provedor; os tokens são selados no `settings.json` e renovados sozinhos.
- **Preços e Gastos…** (`lib/modelcatalog.js`). **Manter os detalhes dos modelos atualizados pelo models.dev** (ligado por padrão; o app pede isso quando inicia, então um servidor sozinho nunca fica online por isso) lê janelas de contexto, preços por milhão de tokens e novos modelos do models.dev no máximo uma vez por dia e os guarda no `models-catalog.json`; a lista embutida nesta versão é o plano B, também offline, e o seu próprio `modelPricing` vence. O `/cost` usa esses preços para uma estimativa quando o provedor não informa o custo. A mesma janela tem os limites de gasto.

<a id="thinking-effort-for-cloud-models"></a>

## Esforço de raciocínio para modelos na nuvem

- **Esforço** (Desligado, Automático, Baixo, Médio, Alto no menu de modelos, ou `/think`) agora funciona para modelos na nuvem que raciocinam, não só para os locais: a Anthropic recebe um orçamento de raciocínio (o raciocínio dela é devolvido a cada resposta, como a API exige durante o uso de ferramentas), a API Responses recebe o `reasoning.effort`, o OpenRouter a sua configuração `reasoning`, e o Gemini e outros provedores de Chat Completions recebem `reasoning_effort` (Desligado o desliga onde o provedor permite). Um modelo que recusa a configuração é consultado de novo sem ela, e o menu então diz que ele não tem controle de raciocínio. Títulos e resumos usam o padrão do provedor.
- Os formatos de transmissão ficam em `public/wire.js`, compartilhado pelo app e pela CLI.

<a id="context-window-for-local-models-follows-this-pc"></a>

## A janela de contexto dos modelos locais acompanha este PC

O Ollama escolhe uma janela padrão a partir da memória da GPU (4k com menos de 24 GiB) e o app Ollama tem um controle deslizante para ela. O Comedy Harness pergunta ao Ollama em vez de copiar esse número, que é pequeno demais para o trabalho de agente (um turno começa perto de 5k): o `lib/ollamactx.js` lê o limite e o tamanho de cada modelo (`/api/show`, `/api/tags`), quanto custa um token de contexto no cache KV dele (16 KiB para o gemma4:e4b, de acordo com os tamanhos que o Ollama registra) e a GPU que o Ollama detectou (o log do servidor dele; `nvidia-smi` como alternativa). Um modelo que cabe na GPU com folga recebe a janela que cabe ali (até o limite dele, 256k no máximo); um que enche a GPU roda em parte na CPU de qualquer forma e recebe o que cabe na RAM, no máximo 32k; nunca abaixo de 16k. Um número maior definido nas configurações do próprio Ollama é respeitado. A janela continua crescendo com a conversa, a partir do controle deslizante das Configurações. Configurações → Modelos e Chaves mostra a GPU, a RAM e a janela de cada modelo; `GET /api/ollama/limits` tem os números. Na GPU de notebook de 6 GiB isso dá 32k para todos os modelos instalados (como antes), e os limites próprios dos modelos agora são respeitados.

<a id="tool-calling-with-local-models"></a>

## Chamada de ferramentas com modelos locais

Por que alguns modelos locais respondiam a “crie um app para mim” com um tutorial em vez de usar as suas ferramentas, e o que o Comedy Harness faz a respeito agora. O código do agente do OpenCode Desktop foi lido com o Reverse Engineer Anything: o REA abriu o `opencode-cli.exe`, o JavaScript embutido foi extraído da sua seção `.bun`, e o analisador de JavaScript do REA mapeou os módulos. As próprias requisições do Comedy Harness foram capturadas e reproduzidas nos modelos para testar cada ideia.

- **Um prompt curto para modelos locais.** O OpenCode monta o seu prompt de sistema com uma base curta mais uma linha de orientação para cada ferramenta que oferece. O Comedy Harness enviava aos modelos locais cerca de 12 KB de regras (tags de tom, trocadilhos, piadas, estilo de resposta…) a cada turno de agente. Reproduzido no qwen2.5-coder:7b, esse prompt rendeu um tutorial quatro vezes em quatro. Um prompt de agente curto rendeu chamadas de ferramentas e, no app, o mesmo modelo então escreveu os arquivos e os executou. Os modelos locais nos modos Agente, Meta, Boost e Plano agora recebem o prompt curto. Os guias voltam nos turnos que precisam deles (uma tag de tom, um trocadilho, uma piada), e as notas dos plugins ocultos continuam indo ao lado de cada mensagem.
- **Um pequeno conjunto inicial de ferramentas** para todo modelo (desde 2026-11-20, veja “Ferramentas e guias sob demanda” abaixo): as ferramentas do dia a dia são carregadas, e as demais são carregadas quando o modelo as chama pelo nome ou as encontra com o `find_tool`. As conversas anteriores são consultadas pelo próprio harness.
- **A janela de contexto cresce com o prompt.** O Ollama descarta em silêncio o início de um prompt que não cabe no `num_ctx`, e o início é onde ficam as instruções e as ferramentas. Um turno de agente já começa perto de 5k tokens, então os 8k fixos de antes se enchiam depois de algumas gravações de arquivos. A janela agora cresce em passos de 8k, até o que o modelo suporta (lido do Ollama, como o OpenCode faz) e 32k, ou mais se as Configurações pedirem. Ela nunca diminui dentro de uma conversa, porque cada mudança recarrega o modelo. O medidor de tokens mostra o limite real.
- **Reparo de chamadas de ferramentas** (os erros de ferramentas tipados e repetíveis do OpenCode), em `public/toolrepair.js`:
  - Chamadas com nomes de outros harnesses (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) ou nomes de argumentos (`filePath`, `oldString`, `cmd`) são mapeadas para as ferramentas do Comedy Harness, e números ou booleanos enviados como texto são corrigidos.
  - Tudo o que ainda estiver errado volta ao modelo como um erro que ele pode corrigir: “Tool 'x' not found. Available tools: …” ou “Invalid parameters for tool 'x': missing …”.
  - Chamadas de ferramentas escritas como texto (JSON na resposta) também são reconhecidas com esses nomes.
- **Proteção contra repetição** (a verificação de “doom loop” do OpenCode): uma repetição exata da chamada que acabou de falhar não é executada de novo. O modelo recebe o erro anterior e é instruído a mudar alguma coisa. Executar o mesmo comando de novo depois de corrigir um arquivo é uma chamada diferente e roda.
- **Lembrete de repetição** (o do DeepSeek Harness): a mesma chamada que acabou de funcionar, feita de novo em seguida, recebe um lembrete para usar o resultado que já tem; uma chamada somente leitura não é executada uma terceira vez.
- **Chamadas escritas como texto** são executadas: uma chamada de ferramenta em JSON na resposta, ou um simples `find_guide honest-testing` / `read_file(calc.js)` (só ferramentas de consulta, para que uma frase nunca seja executada como um comando). Isso funciona na CLI também.

A CLI de terminal faz o mesmo: a janela dimensionada pelo prompt, o reparo de ferramentas, a proteção contra repetição e um prompt curto para modelos locais.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Modelos pequenos: chamadas robustas, manter o foco, terminar com honestidade

O que um modelo de 4B–8B (gemma4:e4b, qwen2.5-coder:7b) erra, e o que o harness faz a respeito, para todo modelo (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Chamadas de ferramentas quebradas são reparadas, não rejeitadas.** Antes da análise: vírgulas sobrando, comentários, aspas simples, chaves sem aspas, `True`/`None`, quebras de linha cruas em strings, caminhos do Windows com barras invertidas simples, aspas sem escape dentro de strings e aspas e colchetes de fechamento ausentes. Os tipos também são corrigidos: `"a.js, b.js"` vira uma lista, uma lista de linhas vira texto, um `package.json` enviado como objeto é gravado como JSON, `"12-14"` vira 12, uma edição isolada vira uma lista de uma. Uma chamada escrita como texto é executada (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). Se ainda assim não puder rodar, o erro é de uma linha com a chamada exata: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **O PC como ele é.** O `run_command` usa o Windows PowerShell 5.1, que não tem `&&`; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` são reescritos (e o resultado diz como foi executado). O prompt diz o que está instalado (Node, npm, git; sem Python). Um pacote ausente recebe um próximo passo simples (“instale o chalk; o usuário é consultado antes; depois execute de novo”), um arquivo local ausente é distinguido de um pacote ausente, e a mensagem “Python was not found” da Loja do Windows é explicada. Um caminho que não existe recebe “Did you mean src/utils.js?”.
- **Memória de trabalho versus rascunho.** A tarefa do usuário, o que este turno já fez e o que ainda está em aberto ficam fixados depois do último resultado de ferramenta de cada requisição, onde a recência ajuda. Resultados antigos e longos de ferramentas viram pistas de uma linha (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), os últimos poucos (4 para um modelo local, 10 para um na nuvem) permanecem inteiros, e um arquivo lido antes de uma edição posterior é marcado como desatualizado. A conversa na tela guarda tudo.
- **Os loops são interrompidos antes de rodar.** Uma chamada idêntica que já falhou neste turno recebe `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` A mesma tentativa com outras palavras (o mesmo `old_string`, o mesmo comando) é interrompida depois de duas falhas, e três falhas seguidas trazem “pare de adivinhar, inspecione primeiro”. Uma edição ou um comando bem-sucedido zera isso, então executar os testes de novo depois de uma correção sempre funciona.
- **Mudar de abordagem.** Toda IA é instruída de que, quando um jeito de fazer algo ainda falha ou dá errado depois de uma tentativa justa (um erro que continua voltando, ou um resultado que ela conferiu e achou errado), ela para de repeti-lo, passa a um jeito mais confiável e diz o porquê em uma linha. Uma imagem cujos gradientes ou filtros SVG não são renderizados é refeita em HTML/CSS, por exemplo. Uma versão curta da regra vai para os modelos locais pequenos (`SWITCH_RULE` em `public/textrules.js`). App e CLI.
- **Modo de ferramenta forçado.** Uma resposta sem chamada de ferramenta enquanto o trabalho está pendente recebe um empurrão SYSTEM em vez de encerrar o turno: uma etapa anunciada e não executada (“agora vou executar os testes”), um comando escrito para o usuário, um pedido de desculpas depois de um erro, etapas abertas da lista de tarefas, “todos os testes passam” logo depois de uma execução que falhou, ou resultados de ferramentas inventados e escritos como texto. No máximo três desses empurrões, seis no total por turno.
- **Conferido antes de “pronto”.** Quando o código mudou, o harness procura uma função renomeada ainda usada com o nome antigo em qualquer lugar do projeto (`main.js:1: const { getTotal } = …`) e pede que esses lugares sejam atualizados, e pede que a verificação do projeto seja executada quando nada rodou desde a última alteração (`npm test`, `node main.js`, `python -m pytest`). Se o trabalho continuar quebrado quando os empurrões acabarem, a resposta termina com uma nota direta: “Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1.”
- **As instalações passam pela Guarda de downloads, não pela conversa.** Com a guarda ligada (o padrão), todo modelo é instruído a executar o comando de instalação quando a tarefa precisa: o Comedy Harness para e pergunta ao usuário com o comando exato, e, se a resposta for “não”, o modelo para e diz o que falta. (Instruído também a “perguntar antes”, o gemma4:e4b perguntou na conversa e parou, dois pedidos para um único download.) Com a guarda desligada, os modelos perguntam antes com o `ask_user`.
- **Sem trapacear apagando o recurso.** Um pacote só de módulo ES carregado com `require()` (chalk 6: `chalk.green is not a function`) recebe a correção exata (`require('chalk').default`) e “não remova o código que o usa”. Uma edição que deixa um pacote importado sem uso quando antes era usado diz isso no seu resultado (“chalk is still imported but no longer used… put it back and fix the real cause”).
- **Indentação.** O `read_file` imprime `    7  ` antes de cada linha, e modelos pequenos contam esses espaços como indentação. As edições devolvem cada linha à indentação própria do arquivo (linha por linha, mesmo quando o modelo achatou o bloco), também nas edições por intervalo de linhas.
- As respostas são limpas das próprias notas do harness quando um modelo as copia de volta.
- **Os arquivos que você cita são os seus arquivos.** Uma mensagem que cita um arquivo da pasta de trabalho (`fix math.js`) recebe uma nota dizendo onde ele está, que é um arquivo do projeto e não uma biblioteca, um pacote ou um site, e que deve ser lido; a busca que pesquisa na web uma palavra desconhecida o ignora. O gemma4:e4b uma vez pesquisou na web a biblioteca “math.js” em vez de abrir o `math.js` do projeto. App e CLI.
- **Um padrão de arquivo como pesquisa.** O `search_files` com `*.js` (ou `**/*.ts`) como padrão lista esses arquivos pelo nome; antes, ele procurava o texto “*.js” dentro dos arquivos e uma automação relatou “nenhum arquivo .js” ao lado de um `math.js`. Globs com uma parte de pasta (`src/*.ts`, `**/*.ts`) agora também casam no Windows.
- A nota da tarefa fixada sob os resultados de ferramentas de um auxiliar cita só a primeira linha do seu briefing: citado por inteiro depois de um arquivo de uma linha, o checklist do revisor era tomado pelo conteúdo do arquivo.

---

← [Agentes e modos](agents.md) · [Todas as páginas](README.md) · [Ferramentas integradas](tools.md) →
