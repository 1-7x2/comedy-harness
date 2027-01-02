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

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# CLI de terminal e comandos

A CLI de terminal, todos os comandos de barra do app e do chat no terminal, e `!command`, tags, branches, handoff e exportação.

**Conteúdo:** [CLI de terminal](#terminal-cli) · [Comandos de barra](#slash-commands) · [`!command`, tags, branches, handoff e exportação](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## CLI de terminal

O `comedy` é o mesmo agente em um terminal, e agora bem mais parecido com o app:

- **Transmite** a resposta enquanto ela é escrita (primeiro “Thinking… 1.2k tokens”). **Esc ou Ctrl+C interrompe** a resposta e um comando em execução; sem nada em execução, Ctrl+C duas vezes sai.
- **Uma caixa de mensagem como a do aplicativo** (`lib/cli/messagebox.js`), no pé de uma tela limpa. **Enter** envia, **Shift+Enter** (ou Ctrl+J, ou `\` e Enter) faz uma linha nova, e as setas percorrem o seu texto e as suas mensagens anteriores. `/` e `@` abrem os menus, e **Tab** aceita a sugestão cinza. Um texto longo colado vira uma marca curta. **Ctrl+G** abre o texto no seu editor, **Shift+Tab** muda o modo, **Alt+P** as permissões.
- **Escreva enquanto a IA trabalha:** sua mensagem é lida depois do passo atual, e a resposta continua acima da caixa.
- **As conversas são salvas junto com as do app** (`sessions/`), então aparecem na barra lateral do app e qualquer um dos dois pode continuá-las: `comedy -c` continua a conversa mais recente da pasta, `comedy --resume [id]` escolhe uma, `comedy sessions` lista todas, `/resume <id>` troca de conversa.
- As **mesmas regras, memórias, instruções personalizadas, regras de permissão, hooks, Sandbox e checkpoints** do app, e as ferramentas do app: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (os ajudantes trabalham um de cada vez), dado, moeda, a calculadora, arquivos do Office e notas do Obsidian.
- `comedy "why do the tests fail?"` faz uma pergunta e continua no chat; `-p "<prompt>"` (ou `run`) responde e sai; `echo "…" | comedy run -` lê o prompt de um pipe; `--output-format json` (um objeto de resultado) ou `stream-json` (um evento por linha) para scripts; `--max-turns`, `--effort`, `--yes` (como o Turbo; os downloads ainda perguntam), `--perm sandbox`, `--no-save`. Opções desconhecidas geram um erro em vez de serem ignoradas.
- Seus prompts de barra salvos funcionam no REPL (`/review the parser`), assim como `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context` e `/btw <question>`.
- Novidades no REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy` e os comandos de guia `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. No shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. As ferramentas do GitHub, de Ambientes, de prévia e do desktop também funcionam no `run` e no REPL.
- Mais comandos no shell: `comedy trust [list|status|session|restrict|revoke] [path]` (quais pastas podem carregar a própria configuração), `comedy ci-init` (um workflow do GitHub para o `/comedy` em problemas e pull requests), `comedy sessions --archived`.
- Seus próprios agentes ajudantes e o `isolation: "worktree"` também funcionam no `delegate_task` da CLI. `--title "<name>"` dá um nome a uma nova conversa.
- A Anthropic e a API Responses agora funcionam na CLI (antes, os resultados das ferramentas de uma resposta voltavam como mensagens separadas, o que a Anthropic recusa).
- **Também o que a janela do app faz**: `comedy settings` mostra o que a janela de Configurações ajusta e muda isso (`comedy settings style concise`, ou `/settings` em uma conversa). `comedy export-all` e `comedy import-all <file>` (com `--vault`, também as notas do seu cofre do Obsidian) levam tudo para outro PC, e `comedy storage [clean]` e `comedy crash-log` fazem o que os botões fazem. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` e `comedy mcp add <name> <address>` mudam o que a barra lateral e **Personalizações** mudam. `/browser` lê uma página ou pesquisa na web, e `/chess` joga contra o seu modelo: uma partida iniciada no terminal pode continuar no app, e vice-versa.
- **Block Cascade enquanto espera**: pressione Ctrl+T enquanto uma resposta é escrita, ou digite `/block-cascade`. O jogo para quando a resposta está pronta ou a IA pergunta algo, e nada da resposta se perde. A janela precisa de 42 colunas e 23 linhas.
- `comedy upgrade` atualiza o próprio Comedy Harness (só quando o `main` no GitHub é mais novo e está todo verde; a pasta do código-fonte precisa estar no `main` sem nada pendente de commit). `comedy acp` o executa como um agente ACP para uma IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` conecta as IDEs do seu PC. `/offline` lista o que não funciona sem internet; o banner diz “offline” quando não há conexão.
- **Rastro de Raciocínio**: `/trace` mostra o que a IA pensou, fez e viu no último turno; `/trace save [file]` e `comedy run "…" --trace run.jsonl` gravam como JSON Lines.

<a id="slash-commands"></a>

## Comandos de barra

Para a tabela completa de cada comando, seus outros nomes e onde cada um funciona (app, terminal ou IDE), veja [Comandos de barra](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, e `!command` (veja [`!command`, tags, branches, handoff e exportação](#command-tags-branches-handoff-and-export))

Também no app:

- **Ambientes e configuração**: `/env` (Ambientes), `/doctor` (Verificação de Configuração), `/add-dir [path]` (outra pasta em que esta conversa pode trabalhar; sem caminho, você escolhe uma).
- **Git e GitHub**: `/pr` (a janela do GitHub; `/pr 12` abre o pull request #12, `/pr issues|actions|repos` abre outra aba), `/autofix-pr [number]` (acompanha o pull request deste branch, ou o #number, com a Correção automática de CI ligada), `/branch` (a caixa Git da aba Arquivos; `/branch <name>` troca de branch), `/diff` (a aba Arquivos).
- **A conversa**: `/fork` (esta conversa vira uma nova), `/focus` (liga ou desliga o modo foco), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (loops de sessão), `/copy` (a última resposta para a área de transferência), `/status` (modelo, modo e permissão, pasta e ambiente, branch, acompanhamento de PR, loops), `/rename …` (como `/title`), `/clear` (uma nova conversa, como `/new`), `/reload-skills` (lê de novo as habilidades e personalizações).
- **Guias**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` carregam esse guia e começam o trabalho. Citar um guia na sua mensagem (ou `@skill:code-review`) ainda o carrega sozinho.

No chat da CLI de terminal (REPL) também: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (a última resposta para a área de transferência) `/clear`, e um comando para cada novo guia: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Mais no chat do terminal: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (veja [`!command`, tags, branches, handoff e exportação](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, tags, branches, handoff e exportação

No app e no chat do terminal (o REPL); as rotas do servidor estão indicadas. Nada aqui muda a forma como uma conversa é salva: continuam sendo os mesmos arquivos em `sessions/`.

- **`!command`** executa um comando de shell por conta própria, sem chamar o modelo: `!git status`. Ele passa pelas mesmas proteções do `run_command` da IA (preset de permissão, lista de bloqueio, a Guarda de Downloads pergunta antes), mostra a saída e o código de saída e adiciona à conversa uma pequena nota `[Shell] $ …` (saída cortada em 4.000 caracteres), para que a próxima resposta da IA saiba o que você viu. No app, digite `!git status` na caixa de mensagem: a saída aparece como um cartão **Shell** na conversa (código de saída, tempo), e um comando sobre o qual a sua permissão pergunta recebe antes a aprovação de sempre (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** coloca uma etiqueta na conversa (`/tag -<name>` remove uma). **`/archive`** a oculta das listas de conversas sem excluí-la, **`/unarchive`** a traz de volta, e `comedy sessions --archived` lista as ocultas. `POST /api/sessions/tag`, `POST /api/sessions/archive` e `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export` ou `tag`) fazem o mesmo para o app; `GET /api/sessions?archived=1|0` filtra a lista. No app: clique com o botão direito em uma conversa → **Arquivar** ou **Tags…** (as tags aparecem como `#tag` na lista), **Mostrar Arquivados** abaixo da lista de conversas e **Selecionar Várias Conversas…** (filtre por título ou `#tag`) para arquivar, etiquetar, exportar ou excluir várias de uma vez. `comedy sessions --all` (ou `/sessions all`) lista todos os chats, não só os 25 mais novos.
- **Branches.** `/edit <prompt>` substitui a sua última mensagem e `/retry` pede de novo a última resposta; a versão anterior é mantida como um branch em vez de ser jogada fora. `/tree` lista os branches, `/tree <n>` muda para um deles e `/tree summarize <n>` faz o modelo resumir um branch e leva o resumo para aquele em que você está (`public/sessiontree.js`). No app, `/tree` abre os branches com **Mudar para o Branch** e **Resumir Neste Branch**, e Editar e Tentar de novo mantêm as versões anteriores como branches (‹ › na mensagem). Uma conversa com branches criados no terminal abre no seu branch atual e mantém os outros.
- **`/handoff <next goal>`** inicia uma nova conversa a partir desta: um rascunho focado (o que foi pedido, decisões importantes, arquivos alterados, comandos executados, etapas que falharam, onde parou, mais um breve resumo do modelo quando há um modelo ligado) é mostrado e, com o seu sim, vira a primeira mensagem de uma nova conversa ligada à antiga (`handoffFrom`). No app, o rascunho abre em uma janela para você editar, com um resumo do modelo (ligado por padrão; desmarque para pular a chamada ao modelo), e **Iniciar Nova Conversa** o envia.
- **`/compact <focus>`** condensa a conversa e diz o que manter: `/compact keep the API decisions`. No app e na CLI.
- **Exportação.** `GET /api/export?format=json|html|md` (adicione `&ids=<chat>,<chat>` para algumas conversas e `&sanitize=1` para ocultar antes segredos e caminhos pessoais) entrega o JSON importável, uma página HTML offline ou Markdown. No terminal, `/export-html [file] [--sanitize]` salva a conversa atual como essa página HTML (`lib/exporthtml.js`). No app, **⇅ Importar / Exportar → Exportar** tem um **Formato** (JSON, HTML ou Markdown) e **Ocultar segredos e caminhos pessoais** (marcado por padrão), e `/export html redact` (ou `md`, `json`) faz isso para a conversa aberta. **Importar** lê todos esses arquivos de volta: **⇅ Importar / Exportar → Importar**, `/import <file>` no terminal ou `comedy sessions import <file>` (`lib/chatimport.js`). Também aceita um rastro de raciocínio (`.jsonl`) e uma partida de xadrez (`.pgn`). Só o JSON tem tudo de uma conversa; dos outros arquivos volta o que eles mostram.

---

← [Permissões e segurança](permissions.md) · [Todas as páginas](README.md) · [Comandos de barra](commands.md) →
