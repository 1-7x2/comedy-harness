<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Instalar e iniciar

Como instalar e iniciar o Comedy Harness (app desktop, versão para navegador ou terminal), o que a instalação e o desinstalador fazem e como levar suas conversas para outro dispositivo.

**Conteúdo:** [Instalar](#install-it) · [Iniciar](#start-it) · [A instalação e o desinstalador](#the-setup-and-the-uninstaller) · [Gerar e usar os instaladores](#building-and-using-the-installers) · [Comedy Chat, o aplicativo de Android](#comedy-chat-the-android-app) · [Mudar para outro dispositivo](#moving-to-another-device) · [Onde as coisas ficam](#where-things-live)

<a id="install-it"></a>

## Instalar

**Windows**, no PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** e **Linux**, em um terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

O comando baixa o instalador da versão mais nova, confere com o SHA-256 dele e abre. Rode de novo quando quiser para ter a versão mais nova: suas conversas e configurações continuam. Os arquivos de cada versão, inclusive os portáteis, também estão em [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Iniciar

**App desktop:** abra o **Comedy Harness** no menu Iniciar ou na área de trabalho (Windows), em Aplicativos (macOS) ou na lista de apps (Linux). O zip portátil não precisa de instalação: descompacte onde quiser, ou em um pen drive, e abra o `Comedy Harness.exe` dentro dele.

**Versão para navegador:** digite `comedy serve` em um terminal e abra http://127.0.0.1:7777. Ela trabalha com as mesmas conversas e configurações do app. Se o Windows ficar com essa porta, ela usa uma livre, e o terminal mostra o endereço.

**CLI de terminal (integrada):** clique no botão `>_` na parte de baixo da barra lateral ou digite `/cli` para abri-la em uma janela própria, trabalhando com as mesmas conversas e configurações do app. A partir de um terminal: `comedy` para o chat interativo, ou qualquer comando da CLI, como `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links nos prompts:** cole um link junto com a sua pergunta (`https://site.org What is this?`) e o agente abre o link primeiro e responde com base na página, com qualquer modelo. Os links que você digita ficam vermelhos, como os links nas respostas, assim que se confirma que eles apontam para um site real.

**Atualização:** quando o GitHub tem uma versão publicada mais nova que a sua cópia e todas as verificações dela estão verdes, aparece um botão **Atualizar** à esquerda do modo foco (e o banner da CLI mostra `Update Now (run 'comedy upgrade' to update version)`). Mudanças no branch `main` que ainda não estão em uma versão publicada não mostram nada.

**Depois de atualizar**, o Comedy Harness abre de novo sozinho, no Windows, macOS e Linux. Uma janela pequena mostra o que está acontecendo até o app abrir de novo. Se a atualização falhar, abre a versão que você tinha. Uma cópia instalada baixa a nova versão, verifica, coloca no lugar e abre de novo; uma cópia em que ele não pode gravar (um pacote do sistema, um AppImage), ou cuja pasta também contém outros arquivos, diz onde está o arquivo.

**A partir da pasta do código:** no Windows, o `update.bat` fecha o Comedy Harness e compila o app com o código da pasta. Rode `git pull` antes, ou use `update.bat pull` para fazer as duas coisas. Se o Comedy Harness também estiver instalado no seu PC, a cópia instalada recebe a nova compilação também, e o menu Iniciar abre a mesma versão. A cópia instalada fica como está quando é mais nova, quando está aberta ou quando a pasta está em um branch que não é o `main`. No macOS e no Linux, compile o app com `npm run package:mac` ou `npm run package:linux` e depois rode `node scripts/installer/installed.mjs` para atualizar a cópia instalada.

**Tela de carregamento:** enquanto o app abre, ele verifica se suas configurações, chats, modelos, ferramentas e conexão com a internet estão lá e funcionam. **Pular** (ou Esc) fecha na hora; desligue em **Configurações → Geral**.

O app, o terminal e a versão para navegador compartilham uma pasta de conversas e configurações (veja abaixo), então uma conversa criada em um aparece nos outros. As conversas são salvas enquanto uma resposta ainda está chegando e de novo quando a janela fecha, então um travamento ou um fechamento repentino perde no máximo alguns segundos. Uma conversa que foi fechada no meio de uma resposta avisa isso quando você a abre de novo (“Esta resposta parou quando o Comedy Harness fechou. Envie “continue” para ela seguir.”).

<a id="the-setup-and-the-uninstaller"></a>

## A instalação e o desinstalador

A instalação do Windows, o app do macOS aberto da imagem de disco e, no Linux, o **Comedy Harness Setup** do arquivo compactado (ou o seu `install.sh`) abrem a mesma janela de instalação (`electron/setupmode.js`, `lib/setup/`). Ela pergunta o idioma e a pasta e depois mostra uma lista para marcar: **Ollama**, **Obsidian**, **Git** e **GitHub CLI**. Cada um vem do lançamento oficial do seu criador e é conferido com o SHA-256 que o GitHub lista para ele (no Windows, também a assinatura do editor) antes de rodar; o que já está no PC aparece marcado. As ferramentas próprias do Comedy Harness sempre vêm também, para a pasta de dados dele, para que nada falte depois: Node.js quando o PC não tem um novo o bastante, CodeGraph, RTK, e os servidores de linguagem e formatadores. O REA não está na lista: o app instala o REA sozinho na primeira vez que abre.

Depois vêm os guias do Ollama (iniciar, baixar um modelo, conversar com ele num terminal), do Obsidian (um cofre, pastas, notas, Markdown) e do GitHub (uma conta, `gh auth login`, `gh auth setup-git`, seu nome e e-mail), com os passos para Windows, macOS e Linux. **Configurações → Geral → Guia de Configuração…** abre outro guia, dentro do app: como usar o Ollama, o Obsidian e o GitHub no Comedy Harness (onde clicar, e perguntas para testar que vão direto para a caixa de mensagem), com um botão **Instalar** para um programa que ainda não está no PC. Uma cópia sem instalação (um zip portátil, o `.deb`) mostra esse guia na primeira vez que abre. A instalação também pode colocar os comandos `comedy` e `gh` no seu terminal, e um app instalado guarda uma cópia simples do código na pasta de dados, para que o CLI do terminal e as conexões com IDEs funcionem sem a pasta do código-fonte.

**Desinstalar** (Aplicativos instalados, ou **Configurações → Geral → Desinstalar o Comedy Harness…**) abre a janela do desinstalador. Ela remove tudo o que o Comedy Harness colocou no PC: a pasta do app, o arquivo de instalação usado, os programas baixados, os caches, os atalhos e a entrada em Aplicativos instalados, o início com o login, os links `comedy://`, as conexões nos IDEs e navegadores e o comando `comedy`. O que não pode ser recuperado depois de excluído fica, a menos que você desmarque: suas conversas, suas configurações e chaves, os arquivos que a IA fez para você, suas próprias habilidades e regras em `~/.comedy` e o trabalho inacabado nas cópias de worktree do Git. Os programas que a instalação instalou (Ollama com seus modelos, Obsidian, Git) só saem se você marcar; seus cofres do Obsidian e seus projetos nunca são tocados. A pasta do próprio app some um instante depois que a janela fecha. A desinstalação silenciosa mantém tudo o que não pode ser recuperado: `"<dir>\Comedy Harness.exe" --uninstall --silent` (uma instalação mais antiga também tem `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Gerar e usar os instaladores

Cada sistema operacional tem um script de instalador independente e opcional em `scripts/installer/` que usa só ferramentas que já vêm com o sistema (sem baixar NSIS, WiX, Inno Setup ou `appimagetool`). Eles recebem uma pasta de app já empacotada (`--app <dir>`, `--out <dir>`) e nunca rodam o `electron-packager` por conta própria.

- **Windows:** `npm run installer` gera `dist/comedy-harness-<version>-windows-x64.exe`: um pequeno programa de instalação com o ícone e a versão do app, compilado com o compilador C# que vem com o Windows (.NET Framework 4), seguido do app empacotado em um único zip. Ao abrir, ele descompacta o app numa pasta temporária por trás de uma janelinha com o ícone do app e abre dali a janela de instalação. Essa janela coloca o app sozinha em `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sem script e sem pedido de administrador), com um atalho no menu Iniciar (atalho na Área de Trabalho opcional) e uma entrada em **Aplicativos instalados**. Rodar uma instalação mais nova por cima de uma existente a atualiza no lugar, e cada início do app mantém a versão em Aplicativos instalados em dia, também depois de **Atualizar Agora**. Para execuções silenciosas ou por script: `"comedy-harness-<version>-windows-x64.exe" /S` (onde estava instalado antes, senão na pasta padrão), com `/D=<dir>` e `/DESKTOP` ou `/NODESKTOP`; `/Q` também funciona. A desinstalação silenciosa é `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (rodado no macOS) gera `dist/comedy-harness-<version>-macos-x64.dmg` e `dist/comedy-harness-<version>-macos-arm64.dmg` com o `hdiutil`, contendo o `Comedy Harness.app` e um link para `/Applications`. Abra o `.dmg` e arraste o app para Aplicativos. O app e a imagem de disco mostram o ícone do app (`build/icon.icns`, criado pelo `npm run icon`); antes, o app do Mac tinha o ícone do Electron.
- **Linux:** `npm run installer:linux` (rodado no Linux) gera um `.deb` para Debian/Ubuntu (`dpkg-deb`: instala em `/opt/comedy-harness/`, inicializador `/usr/bin/comedy-harness` com core dumps desligados via `ulimit`, entrada `.desktop`, ícone hicolor e um script `postinst` que define o `chrome-sandbox` como `root:4755`) e um `.tar.gz` por usuário com `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, ícones; sem precisar de root; no Ubuntu 24.04+ veja a observação sobre o `chrome-sandbox` que o `install.sh` mostra). No `.tar.gz`, um clique duplo em **Comedy Harness Setup** abre a janela de instalação, sem terminal. O `.deb` traz dados AppStream (`/usr/share/metainfo`), assim o instalador de programas em que ele abre mostra o app com o nome e o ícone. Não é gerado um AppImage porque ele precisa baixar o `appimagetool`.
- **Atualizações:** as Releases do GitHub publicam tanto os arquivos `.zip` portáteis (que o atualizador automático integrado prefere) quanto os instaladores acima, junto com o `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, o aplicativo de Android

O Comedy Chat é o Comedy Harness no celular, só para conversas (`android/`). `android/README.md` diz como ele é compilado e como funciona.

- **Como obter:** no celular, abra [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), baixe `comedy-chat-<version>-android.apk` e abra o arquivo. O Android pergunta uma vez se o seu navegador pode instalar aplicativos, porque este não vem da Play Store. É preciso ter Android 8 ou mais recente. Quando há uma versão nova, **Atualizar** aparece no alto do aplicativo (`lib/phoneupdate.js`): o aplicativo a baixa e verifica, o Android pergunta a você, e ela é instalada por cima da antiga. Na primeira vez, o Android também pergunta se o Comedy Chat pode instalar aplicativos. Suas conversas ficam.
- **O que ele tem:** o Modo Chat com uma pesquisa na web que roda no próprio celular, imagens da web, fotos, vídeos (quadro a quadro) e arquivos que você anexa, os arquivos do Word, Excel e PowerPoint, as imagens e os sons que a IA faz, Toque Pessoal, Memória, xadrez e os outros comandos para conversas, nos mesmos dez idiomas. O que precisa de um PC fica de fora: pastas, comandos, uso do computador, o navegador, os outros modos e a criação de vídeos e 3D.
- **Modelos:** os modelos na nuvem funcionam com uma chave de API. O Android bloqueia a chave no celular, e ela só é enviada para aquele provedor. Os modelos do seu PC funcionam pelo mesmo Wi-Fi, sem chave.
- **Conectar seu PC:** no PC, ligue Configurações → Permissões → **Comedy Chat no Seu Celular** (desligado por padrão, `lib/phonemodels.js`). No celular, abra Configurações → **Seu PC**, toque em **Encontrar Meu PC** e digite o código de 6 dígitos, ou escaneie o código QR com a câmera. O celular passa a usar os modelos do PC e mais nada: nem arquivos, nem conversas, nem comandos, e não consegue baixar nem excluir um modelo.
- **Fácil no celular** (`public/phoneways.js`): toque no nome de uma conversa para o menu dela, com **Procurar Nesta Conversa** e **Compartilhar…**, ou em **⋮** ao lado de uma conversa na barra lateral. Um deslize abre e fecha a barra lateral. A câmera fica ao lado do **+**, e Compartilhar em qualquer outro app coloca texto, links, imagens e arquivos na caixa de mensagem. O que a IA faz tem **Abrir**, **Salvar Como…** e **Compartilhar…** no cartão.
- **Durante o uso:** o PC precisa estar ligado, com o Comedy Harness aberto. A conexão é HTTP simples: use em casa, não em um Wi-Fi público. Uma resposta continua enquanto você está em outro app, e uma notificação avisa quando ela termina.
- **Seus dados ficam separados:** conversas, memória e configurações ficam só no celular, e remover o aplicativo exclui tudo. **Exportar Tudo** salva tudo antes em um arquivo. **Importar Tudo** abre esse arquivo em outro celular ou no Comedy Harness em um PC, e um arquivo do PC abre no celular. Os arquivos que suas conversas mostram vão junto nos dois sentidos.

<a id="moving-to-another-device"></a>

## Mudar para outro dispositivo

**Tudo de uma vez:** **Exportar Tudo**, na barra de cima, salva um só arquivo, `comedy-harness-everything-YYYY-MM-DD.zip`, com suas configurações e seu Toque Pessoal, a memória, as conversas com as imagens, `Documents\Comedy Harness`, os plugins e seus próprios agentes e hooks. Se quiser, vão junto notas de um cofre do Obsidian (você escolhe quais) e suas chaves de API, protegidas com uma senha. No outro dispositivo, seja qual for o sistema, abra o arquivo com **Importar Tudo**.

Nada do que você tem lá é substituído: um arquivo com o mesmo nome vai para o lado do seu como “nome (imported)”. Só as configurações assumem os valores do arquivo, e uma cópia das anteriores fica na pasta de dados como `settings-before-import.json`. Ferramentas e modelos baixados, registros, cópias para desfazer, pastas confiáveis e celulares pareados não estão no arquivo. Importe só um arquivo que você mesmo fez, porque ele pode trazer coisas que executam programas (hooks, automações, servidores MCP).

**Só as conversas:**

1. **⇅ Importar / Exportar → Exportar → Todas as Conversas** salva `comedy-harness-export-YYYY-MM-DD.json`.
2. Copie esse arquivo para o outro dispositivo (USB, e-mail, armazenamento na nuvem…).
3. No outro dispositivo: **⇅ Importar / Exportar → Importar**, depois solte o arquivo ali.

Importar nunca exclui nada. Se uma conversa existe nos dois dispositivos, a cópia mais nova prevalece. Se a pasta de trabalho de uma conversa não existe no novo dispositivo, o chip da pasta fica amarelo; clique nele para escolher outra pasta. Uma conversa salva como HTML ou Markdown pode ser importada do mesmo jeito.

<a id="where-things-live"></a>

## Onde as coisas ficam

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Cada pasta de dados contém:

- `sessions/*.json`: um arquivo por conversa (as do app e as da CLI de terminal)
- `checkpoints/<chat>/`: cópias dos arquivos antes de a IA alterá-los (para o Reverter e o `/rewind`)
- `settings.json`: configurações, incluindo suas chaves de API (salvas localmente, criptografadas com a sua conta do Windows). Chaves únicas antigas do DeepSeek são movidas automaticamente para a nova lista de chaves
- `logs/crash.log`: o que fez o app, o terminal ou a versão para navegador travar, com a hora, a versão, o sistema e o lugar no código. Aparece com o primeiro travamento, as chaves são retiradas e nada é enviado. **Configurações → Geral → Mostrar o Registro de Travamentos** abre a pasta dele. O Comedy Agent tem o seu em `~/.comedy-agent/logs/`

A janela do app desktop continua funcionando em outra porta se a 7778 estiver ocupada. As ferramentas de desenvolvedor dele abrem com F12, e Ctrl+R o recarrega.

Defina `COMEDY_DATA` para guardar os dados em outro lugar, ou `COMEDY_PORT` para mudar a porta.

---

[Todas as páginas](README.md) · [Recursos](features.md) →
