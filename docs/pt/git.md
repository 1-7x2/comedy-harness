<p align="center">
  <a href="../zh-CN/git.md">中文（简体）</a> |
  <a href="../en/git.md">English</a> |
  <a href="../fr/git.md">Français</a> |
  <a href="../de/git.md">Deutsch</a> |
  <a href="../id/git.md">Bahasa Indonesia</a> |
  <a href="../ja/git.md">日本語</a> |
  <a href="../ko/git.md">한국어</a> |
  <a href="../pt/git.md">Português</a> |
  <a href="../ru/git.md">Русский</a> |
  <a href="../es/git.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Ambientes, Git e GitHub

Onde uma conversa trabalha (uma pasta local, uma worktree do Git, SSH ou WSL) e as ferramentas de Git e GitHub: branches, pull requests, problemas, Ações e Acompanhamento de PR.

**Conteúdo:** [Ambientes: Local, Git Worktree, SSH e WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git e GitHub: branches, pull requests, problemas, Ações e Acompanhamento de PR](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [O branch próprio da IA, os testes e os pull requests](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Ambientes: Local, Git Worktree, SSH e WSL

Lugares com nome em que a IA trabalha, cada um com as suas próprias variáveis e o seu script de configuração (`lib/environments.js`, `lib/wsl.js`). Eles ficam guardados no `settings.json`.

- **Quatro tipos.** **Local** (uma pasta no seu PC), **Git Worktree** (um repositório Git, com um branch base e um prefixo de branch, `comedy/` por padrão), **SSH** (host, usuário, porta, arquivo de chave e pasta remota, igual a uma pasta SSH: `ssh://user@host/path`) e **WSL** (uma distribuição e uma pasta do Linux: `wsl://<distro>/path`). Em uma pasta WSL, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` e `run_command` rodam dentro da distribuição pelo `wsl.exe`; as outras ferramentas precisam de uma pasta no Windows.
- **Encontrados para você.** O `discover` lista os aliases de host do `~/.ssh/config` (e dos arquivos que ele inclui com `Include`; só lidos, nunca alterados), as distribuições WSL instaladas (`wsl --list --verbose`, sem as que o Docker Desktop e o Rancher Desktop guardam para si) e o branch do Git da pasta, o branch padrão e o remoto.
- **Variáveis.** Pares `KEY=value` de um ambiente acompanham a conversa quando a pasta dela é a pasta desse ambiente: para o `run_command` no seu PC, no WSL e por SSH (lá como linhas `export` antes de cada comando), para os servidores de prévia e para o seu script de configuração. Os nomes só podem ter letras, dígitos e `_`. Comandos no Sandbox nunca as recebem.
- **Scripts de configuração.** Cada ambiente pode ter um; ele roda no ambiente (PowerShell no Windows, o shell por SSH e no WSL) e é interrompido após 5 minutos. Sem um, é usado o `.comedy/setup.ps1`, `.comedy/setup.cmd` ou `.comedy/setup.sh` da pasta.
- **Testar** confere se ele está pronto: a pasta existe (para uma worktree, um repositório com pelo menos um commit), ou `uname` e `pwd` respondem por SSH ou no WSL.
- Cada ambiente também guarda uma configuração de internet e uma permissão padrão (ambas “Igual às Configurações”, a menos que sejam mudadas). Elas são salvas com ele; a permissão padrão vira a permissão da conversa quando você escolhe o ambiente com **Usar Aqui** (abaixo); caso contrário, a permissão da própria conversa e as Configurações decidem o que a IA pode fazer.
- **Seguro por padrão.** Listar, descobrir e testar não perguntam (exceto em Perguntar sempre); criar, alterar ou excluir um ambiente, executar o seu script de configuração ou adicionar uma pasta pergunta antes, exceto no Turbo. No preset Sandbox, os comandos não rodam em pastas SSH nem WSL, já que lá não dá para mantê-los dentro da pasta. Se a imagem de um contêiner ainda não está no seu PC, você é perguntado antes de baixá-la, também no Turbo.
- **Pastas Extras.** O `manage_environment` com `add_dir` adiciona uma pasta à conversa, como **+ → Adicionar Pasta**: a IA pode lê-la sem perguntar a cada vez (gravar lá ainda pergunta).
- **Mais Pastas em um ambiente.** Um ambiente Local ou Git Worktree pode guardar até 20 pastas a mais além da principal (**Mais Pastas → Adicionar Pasta** ao editá-lo, ou `folders` no `manage_environment`). **Usar Aqui** adiciona todas à conversa, igual a **+ → Adicionar Pasta**.
- **Fixados.** **Fixar** no cartão de um ambiente o mantém no topo da lista de Ambientes (e do `manage_environment list`), marcado com um alfinete. Editá-lo mantém a fixação; **Desafixar** a remove.
- **No app:** o botão **Ambientes** da barra lateral, o chip **Ambientes** do compositor (ele mostra o ambiente da conversa e `+n` para pastas extras), **Ambientes…** no menu de pastas, no menu de checkout e no menu do título (clique com o botão direito no título da conversa ou no chip da pasta), ou `/env`. **Usar Aqui** aplica um à conversa: a pasta dele vira a pasta de trabalho da conversa, um ambiente Git Worktree define o modo de checkout Git Worktree (os outros, Checkout Local), e uma permissão padrão diferente de “Igual às Configurações” vira a permissão da conversa.
- **Também:** peça à IA (“add a WSL environment for Ubuntu in ~/app”), que usa o `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). CLI de terminal: `comedy env` os lista, `comedy env discover`, `comedy env test <name or id>`, e `/env` (`/env discover`) no REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git e GitHub: branches, pull requests, problemas, Ações e Acompanhamento de PR

A caixa Git do painel Arquivos e a janela do GitHub (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Tudo o que altera o GitHub, faz push ou joga trabalho fora pergunta antes.

- **GitHub CLI (`gh`) por padrão, opcional nas Configurações.** Por padrão (**Usar GitHub CLI (gh) por padrão** em **Configurações → Modelos e Chaves**), o Comedy Harness autentica as ferramentas do GitHub (`gh auth token`, mantido na memória e nunca exposto à página) e os comandos `git push` / `git pull` / `git clone` por HTTPS do GitHub (via `gh auth git-credential`, inclusive os comandos que a IA executa no `run_command`) por meio do GitHub CLI. Ele detecta o `gh` até nas pastas de instalação padrão do Windows, antes de o shell ser reiniciado. Se o `gh` ainda não estiver instalado ou conectado, o Comedy Harness mostra um tutorial de configuração copiável, específico do sistema operacional (no Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git` e `auth status`). O GitHub CLI é opcional: desligue-o em **Configurações → Modelos e Chaves** ou na janela do GitHub para usar um token de acesso pessoal (selado no seu PC), o `GITHUB_TOKEN` / `GH_TOKEN` ou as credenciais do próprio Git.
- **Branches.** O seletor de branch troca de branch (um branch que só existe no `origin` é baixado com checkout para acompanhá-lo), cria, exclui (excluir à força um trabalho não mesclado pergunta de novo) e mescla o branch padrão mais recente do `origin` no atual.
- **Preparar Tudo** e **Remover Tudo do Preparo** ao lado das duas listas (arquivos com conflito de mesclagem ficam de fora), e Ctrl+Enter na mensagem faz o commit. Enquanto o Git trabalha os botões esperam, então um segundo clique nunca faz dois commits.
- **Stashes**: salvar (inclusive arquivos não rastreados), ver o conteúdo arquivo por arquivo, **Aplicar** (trazer as alterações de volta e manter o stash), fazer pop e descartar. O menu de branches na caixa de mensagem tem pesquisa e **Todos os Branches…**.
- **Conflitos de Mesclagem**: uma barra lista os arquivos em conflito, com **Pedir à IA para Resolver** (manter o que os dois lados queriam, remover os marcadores, adicionar os arquivos ao stage) e **Cancelar Mesclagem**.
- **Notas de revisão no diff.** Deixe uma nota em qualquer linha do diff de um arquivo (“O que a IA deve mudar nesta linha?”); **Enviar à IA** envia todas como uma única revisão das suas alterações ainda sem commit.
- **A janela do GitHub, quatro abas:**
  - **Pull Requests**: listar, pesquisar e filtrar (os meus, revisão solicitada), criar, fazer checkout; detalhes com verificações, comentários, revisões e threads de revisão (resolva-os); mesclar (squash, merge ou rebase), mesclagem automática, rascunho ↔ pronto, aprovar, solicitar alterações ou comentar, comentários em linhas específicas.
  - **Problemas**: listar, ler, criar, comentar, fechar e reabrir.
  - **Ações**: execuções de workflow com seus jobs e etapas que falharam, o log do job (ou **Pedir à IA para Corrigir** com o log anexado), **Reexecutar Tarefas com Falha**.
  - **Repositórios**: os seus repositórios, com pesquisa, e **Clonar** (opcionalmente adicionado como um projeto).
- **O que a IA pode fazer lá sem clonar:** ler os arquivos, o código e os commits de um repositório (`github_code`), ver, escrever e publicar releases (`github_releases`), olhar o que está esperando por você (`github_inbox`) e criar ou bifurcar um repositório. `forge_code`, `forge_releases` e `forge_inbox` fazem o mesmo no GitLab, Gitea, Forgejo e Codeberg. No modo Plano, ela só olha.
- **A pílula de PR.** Quando o branch da conversa tem um pull request, a barra superior mostra uma pílula ao vivo: `#number`, um ponto de status (verificações passando, falhando ou em execução, mesclado, fechado) e, quando o pull request está sendo acompanhado, um olho (ou um raio com a Correção automática de CI ligada). Passe o mouse para ver o título e o status; clique nela para abrir esse pull request na janela do GitHub. Ela acompanha as trocas de branch e não aparece em pastas SSH ou WSL nem em janelas estreitas.
- **Acompanhamento de PR.** Nos detalhes de um pull request, **Acompanhar PR** o verifica a cada minuto enquanto o Comedy Harness está rodando (um pull request acompanhado por conversa); `/autofix-pr [number]` inicia um com a Correção automática de CI ligada. Quando as verificações falham, chegam novos comentários de revisão, o branch ganha conflitos de mesclagem, todas as verificações passam, ou o pull request é mesclado ou fechado, o acompanhamento registra isso e o app desktop mostra uma notificação. Enquanto um acompanhamento está ativo, o app recolhe esses eventos a cada 15 segundos. Um pull request mesclado ou fechado encerra o acompanhamento, e excluir a conversa também.
  - **Correção Automática de CI**: quando as verificações falham, chegam comentários de revisão ou surgem conflitos, o app envia sozinho um prompt de correção para a conversa acompanhada (na fila, se uma resposta ainda estiver em andamento): as verificações que falharam com o final do log do job que falhou, os comentários de revisão não resolvidos com arquivo e linha, ou o conflito a resolver, e a IA corrige, testa, faz commit e push. Sem a Correção automática, o evento é só um aviso. A IA também pode ler o acompanhamento com o `github_watch_pr` (`status`) e seguir o guia `autofix-pr`.
  - **Arquivamento Automático**: quando o pull request é mesclado ou fechado, a conversa é desafixada e marcada como arquivada (por enquanto ela continua na barra lateral; ainda não existe uma visualização de arquivadas).
- **As ferramentas da IA**, para todos os modelos:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, com `auto_fix` e `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  O repositório é o `origin` da pasta (ou `repository: "owner/repo"`). Ler nunca pergunta (exceto em Perguntar sempre). Tudo o que altera o GitHub, um clone ou um acompanhamento com `auto_fix` pergunta antes, exceto no Turbo. O guia `git-github` os explica.
- **CLI de terminal:** `comedy pr` (pull requests abertos; `comedy pr closed` ou `all`), `comedy pr status`, `comedy pr <number>`; no REPL `/pr`, `/branch` (lista, ou `/branch <name>` para trocar) e `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## O branch próprio da IA, os testes e os pull requests

O Comedy Harness faz todos os modelos cumprirem estas regras por código, no app e na CLI (`lib/gitflow.js`, `lib/testgate.js`):

- **Nunca no main.** Antes da primeira alteração da IA em um repositório que está no branch principal, ela recebe um branch novo, com nome tirado do seu pedido e no estilo dos seus outros branches. Alterações sem commit vão junto. Se outro branch estiver ativo, ela fica nele. Diga “trabalhe direto no main” e ela altera arquivos lá nesta conversa até você pedir um branch; “faça commit no main” vale só para aquela mensagem. Ou desligue a regra em **Configurações → Geral**.
- **Renomeie quando quiser.** O branch aparece na caixa de mensagem: clique para renomeá-lo ou trocar por outro. Antes de um push ou de um pull request, a própria IA precisa dar um nome adequado (`rename_branch`).
- **Primeiro todos os testes.** `git commit` e pull requests esperam até a suíte inteira (`npm test`, `pytest`, `cargo test`…) passar com exatamente este conteúdo. Um único arquivo de teste, ou uma execução anterior à última alteração, não conta. Se falhar por outro motivo, a IA pergunta a você, e “faça o commit mesmo assim” libera.
- **Depois ela pergunta.** Após um trabalho que mudou um repositório com remoto: abrir um pull request, só fazer commit ou agora não.
- **Depois ela espera a CI.** Após um push, um pull request ou uma mesclagem, a IA espera as verificações antes de terminar, sem que você peça, no GitHub, no GitLab e no Gitea. A linha acima da caixa de mensagem mostra quantas foram concluídas; **Parar de Esperar**, uma mensagem sua ou "não espere a CI" encerra a espera, e uma hora também. Uma verificação que falhou vem com o fim do log dela. Se uma verificação foi parada sem erro, por exemplo porque nenhuma máquina macOS apareceu, a IA olha a causa e a executa de novo uma vez. Se ela parar outra vez, ou se uma pessoa a parou, a resposta diz por que não há resultado, o que a IA fez e o que você pode fazer agora. Em um projeto sem CI ela não espera (`lib/ciwait.js`, `public/ciresult.js`).

Seus próprios commits e pushes nunca são bloqueados.

---

← [Plugins ocultos](plugins.md) · [Todas as páginas](README.md) · [Permissões e segurança](permissions.md) →
