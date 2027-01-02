<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Permissões e segurança

O que a IA pode fazer sem perguntar, os limites rígidos do servidor, o Sandbox, suas próprias regras, confiar em uma pasta de projeto e a segurança própria do app desktop.

**Conteúdo:** [Permissões: limites rígidos, o Sandbox e suas próprias regras](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Confiar em uma pasta de projeto](#trusting-a-project-folder) · [Aprovar pelo seu celular](#approve-from-your-phone) · [Segurança do app desktop](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Permissões: limites rígidos, o Sandbox e suas próprias regras

Os cartões de aprovação perguntam antes de uma ferramenta rodar; estes limites valem seja qual for o pedido ou a aprovação, no servidor, tanto para o app quanto para os ajudantes, as automações, a aba Terminais e a CLI (`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **O que fica dentro do Comedy Harness não pergunta a ninguém**, porque não muda nada no seu PC: a aba Navegador, a memória, as automações (só excluir uma pergunta), os ajudantes, o código na caixa fechada e uma imagem, um som ou um documento novo na própria pasta. **Perguntar Sempre** pergunta mesmo assim. O que sempre pergunta, seja qual for a sua escolha: uma ferramenta feita por uma IA, comprar, enviar ou excluir em um site, alterar uma configuração, excluir uma conversa, e downloads. Permissões, o sandbox, chaves e endereços de servidores nunca são alterados pela IA, nem com o seu OK.
- **Regras de Permissão** (botão Permissões → Listas de Permitidos e Bloqueados, para tudo ou por projeto), uma por linha: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (pergunta mesmo no Turbo), `allow run_command(npm test)` (roda sem perguntar), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. O padrão é comparado com o comando, o caminho do arquivo (relativo ao projeto, ou completo), o endereço ou a pesquisa, conforme a ferramenta. Deny vence ask, e ask vence allow; os downloads ainda perguntam, e um allow nunca suspende o Sandbox nem a lista de bloqueio.
- **A lista de bloqueio de comandos sempre bloqueia**, aprovado ou não, e compara frases inteiras: `format` bloqueia `format D:`, mas não `git log --format` nem `Format-Table`.
- **O Sandbox agora é de verdade** (antes ele se comportava exatamente como o Workspace). Arquivos fora da pasta de trabalho não são lidos nem gravados (as pastas que você adicionou à conversa ainda podem ser lidas); os comandos não podem citar caminhos fora dela (o Windows e os programas instalados não contam), sair dela com `..`, alcançar a pasta pessoal, rodar como administrador, nem alterar o registro, os serviços, as tarefas agendadas, o firewall ou o Windows Defender; e rodam sem as chaves de API, tokens e senhas do ambiente do Comedy Harness. Arquivos que parecem segredos (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example` e chaves públicas não contam) não são lidos nem gravados pela IA neste preset. A Guarda de Downloads continua perguntando.
- **O próprio sandbox do sistema operacional, por cima** (Configurações → Permissões → Sandbox do Sistema Operacional; `lib/sandbox.js`). No Windows, os comandos do preset Sandbox rodam como um usuário local separado, o `ComedySandbox`, com poucos direitos: ele só alcança as pastas de projeto que recebeu, tem acesso negado aos arquivos secretos do projeto e não consegue ler os seus próprios arquivos. Criá-lo exige direitos de administrador uma vez (**Configurar (administrador)**: você responde ao aviso do UAC do Windows; a senha aleatória dele é selada com o DPAPI), o que também liga o sandbox do SO (Remover o desliga); um aviso sob a configuração diz o que muda quando ele está ligado, e **Testar** confere que um comando dentro dele não consegue ler a sua pasta pessoal. No PowerShell, o projeto aparece como a unidade `ComedyWork:\` (o PowerShell, como esse usuário, não pode olhar as pastas acima do projeto, que são suas). Ele não bloqueia a rede no Windows. No Linux é o bubblewrap (o sistema somente leitura, a pasta pessoal oculta, exceto ferramentas como nvm ou cargo, só o projeto gravável, arquivos secretos ocultos, sem rede quando a Internet está desligada); no macOS, o sandbox-exec com o mesmo perfil. `comedy sandbox install|uninstall|test` faz o mesmo no terminal.
- **Segredos nos Comandos** fora do preset Sandbox (Configurações → Permissões): repassados (o padrão), mascarados (a variável existe, mas o valor é um marcador) ou removidos. Um proxy que troca de volta os valores mascarados em sites escolhidos ficou de fora de propósito: para HTTPS ele precisaria de um certificado raiz confiável para todos os programas (uma mudança no sistema) e deixaria o Comedy Harness ler todo o tráfego deles.
- **Internet desligada é desligada de verdade** para as ferramentas da web da IA (o servidor também as recusa), e **Alguns Sites** pergunta sobre qualquer outro site.
- **As ferramentas da web da IA nunca abrem o próprio Comedy Harness** (a API dele executa comandos e guarda as suas conversas), nem endereços link-local ou de metadados de nuvem, também por redirecionamentos. Os servidores locais que a IA iniciou (`localhost:3000`) ainda abrem. Toda chamada à API precisa do cabeçalho próprio do app, inclusive as de leitura, então uma página ou programa que só conhece o endereço não consegue ler as conversas.
- **Mais downloads são detectados**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, qualquer coisa enviada por pipe para um shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, e um script `.js`/`.py`/`.sh` que instala pacotes ou salva algo que baixou.

<a id="trusting-a-project-folder"></a>

## Confiar em uma pasta de projeto

A configuração própria de uma pasta (servidores do `.mcp.json`, `.comedy/hooks.json`, extensões do projeto, linhas `!command` de uma habilidade, `.comedy/launch.json`, regras do projeto) pode executar comandos no seu PC, então ela não é carregada até você confiar na pasta (`lib/trust.js`). Uma pasta da sua lista de Projetos, ou uma cujos itens você já aprovou, conta como confiável.

- **Quatro estados:** confiável (guardado no `trust.json` na pasta de dados), de sessão (até reiniciar), restrita (somente leitura: sem configuração do projeto, sem gravação de arquivos nem comandos nessa pasta) e não confiável (ainda não decidido).
- **CLI de terminal:** na primeira vez que você abre uma pasta desconhecida, ela lista o que a pasta contém e pergunta `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` já diz sim de antemão. `comedy trust [path]` confia em uma pasta, e `comedy trust list`, `status`, `session`, `restrict` e `revoke` (cada um com um caminho opcional) administram a lista.
- **Servidor:** `GET /api/trust?workspace=<folder>` diz se a pasta `needsPrompt`, e `POST /api/trust` (`workspace`, `state` ou `action: "revoke"`) a define.
- **App:** a primeira mensagem em uma pasta assim pergunta: **Confiar Permanentemente**, **Confiar Até o App Fechar** ou **Restrita (somente leitura)**. Configurações → Permissões → **Pastas Confiáveis…** as lista com **Revogar Confiança**.
- **Chaves salvas.** `GET /api/keyring/status` diz se as chaves podem ser seladas neste sistema; se não, traz um `warning` (por exemplo, com `COMEDY_PLAIN_KEYS=1` as chaves ficam em texto simples no `settings.json`), que Configurações → Modelos e Chaves mostra.

<a id="approve-from-your-phone"></a>

## Aprovar pelo seu celular

Desligado por padrão (Configurações → Permissões → **Aprovar pelo Seu Celular**); ativá-lo abre uma porta na sua rede doméstica (`lib/phone.js`, `lib/phonealerts.js`). Sem conta, e nada passa pela internet.

- **Pareie uma vez:** leia o código QR, ou abra o endereço no celular e digite o código de 6 dígitos. Enquanto está aberta, a página mostra os pedidos da IA com **Permitir** e **Negar**, e o chat de onde eles vêm. As perguntas que a IA faz a você ficam no app. Parear o mesmo celular de novo mantém uma única entrada, você pode renomeá-lo nas Configurações, e **Esquecer Este Pareamento** no celular também o tira da lista do seu PC.
- **Notificações (Android):** um navegador não consegue mostrar notificações de uma rede doméstica, então o app gratuito e de código aberto [ntfy](https://ntfy.sh) faz isso, sem conta. A página do celular traz os dois passos: instale-o e toque em **Conectar o ntfy**. A partir daí, cada pedido é uma notificação com **Permitir** e **Negar**, enviada direto do seu PC para o celular, e some assim que é respondida em qualquer lugar.
- **Se nenhuma chegar:** as Configurações mostram, para cada celular, se as notificações estão ativadas, e a página do celular pode enviar uma de teste. Deixe o ntfy rodar em segundo plano (alguns celulares colocam apps para dormir) e toque em **Conectar o ntfy** de novo se o seu PC ganhou um endereço novo.
- **No iPhone e no iPad**, o ntfy não consegue receber notificações direto de um PC, então os pedidos só aparecem enquanto a página está aberta.
- **Só na mesma Wi-Fi**, a menos que você use um app de rede privada como o Tailscale. A conexão é HTTP simples: use em casa, não em Wi-Fi pública.
- **Comedy Chat no Seu Celular** é um botão à parte, com códigos próprios: ele deixa o [aplicativo de Android](install.md#comedy-chat-the-android-app) usar os modelos do seu PC, e mais nada. Um celular pareado para uma das duas coisas não consegue fazer a outra.

<a id="desktop-app"></a>

## Segurança do app desktop

- A página conversa com a janela por uma pequena ponte de preload (`electron/preload.cjs`: botões da janela, o seletor de pastas), verificada para vir da própria página do app; antes, ela enviava mensagens de console em que qualquer frame da página também podia escrever.
- Uma Content-Security-Policy: scripts só do próprio Comedy Harness, nada buscado de outros sites nem enviado a eles, sem plugins. Os artefatos HTML e os MCP Apps abrem a partir do esquema `comedy-art://` do próprio app no app desktop (o endereço de prévia em um navegador), outra origem com a sua própria política rígida.
- A janela oculta que abre páginas para a IA tem a sua própria sessão em memória (nada do armazenamento do app, cookies excluídos ao fechar), não pode abrir o endereço do Comedy Harness e não recebe câmera, microfone nem localização.
- **O seletor de pastas do próprio Windows** no app desktop.
- **Notificações**: quando uma resposta termina ou precisa do seu OK enquanto a janela está em segundo plano (Configurações → Geral desliga isso).
- As tarefas em segundo plano que a IA iniciou (servidores de desenvolvimento, watchers) são encerradas quando o Comedy Harness fecha; antes, elas continuavam rodando e prendendo as portas.

---

← [Ambientes, Git e GitHub](git.md) · [Todas as páginas](README.md) · [CLI de terminal e comandos](cli.md) →
