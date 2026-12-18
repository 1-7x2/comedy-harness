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

Como iniciar o Comedy Harness (app desktop, versão para navegador ou terminal), compilá-lo você mesmo, usar os instaladores e levar suas conversas para outro dispositivo.

**Nesta página:** [Iniciar](#start-it) · [A instalação e o desinstalador](#the-setup-and-the-uninstaller) · [Recompilar o app desktop](#rebuilding-the-desktop-app) · [Gerar e usar os instaladores](#building-and-using-the-installers) · [Mudar para outro dispositivo](#moving-to-another-device) · [Onde as coisas ficam](#where-things-live)

<a id="start-it"></a>

## Iniciar

**App desktop (Windows):** abra `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. A pasta `Comedy Harness-win32-x64` inteira é portátil: copie-a para qualquer lugar, ou para um pen drive, e fixe o `.exe` no menu Iniciar ou na barra de tarefas. Ela não precisa do Node.js.

**Um único inicializador:** clique duas vezes em **`Comedy Harness.cmd`**. Ele abre o app desktop quando ele já está compilado; caso contrário, abre a versão para navegador (`node server.js` em http://127.0.0.1:7777, que só precisa do Node.js 20+).

**CLI de terminal (integrada):** clique no botão `>_` na parte de baixo da barra lateral ou digite `/cli` para abri-la em uma janela própria, trabalhando com as mesmas conversas e configurações do app. A partir de um terminal: `"Comedy Harness.cmd" cli` para o chat interativo, ou qualquer comando da CLI, como `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links nos prompts:** cole um link junto com a sua pergunta (`https://site.org What is this?`) e o agente abre o link primeiro e responde com base na página, com qualquer modelo. Os links que você digita ficam vermelhos, como os links nas respostas, assim que se confirma que eles apontam para um site real.

**Atualização:** quando o GitHub tem uma versão publicada mais nova que a sua cópia e todas as verificações dela estão verdes, aparece um botão **Atualizar** à esquerda do modo foco (e o banner da CLI mostra `Update Now (run 'comedy upgrade' to update version)`). Mudanças no branch `main` que ainda não estão em uma versão publicada não mostram nada. O botão leva a pasta de código-fonte a essa versão, recompila o app desktop e o abre de novo. O `update.bat` sozinho atualiza os pacotes e recompila sem fazer pull; `update.bat pull` baixa primeiro o estado mais recente do `main`.

**Depois de atualizar**, o Comedy Harness abre de novo sozinho, no Windows, macOS e Linux. Se a atualização falhar, abre a versão que você tinha. Uma cópia instalada baixa a nova versão, verifica, coloca no lugar e abre de novo; uma cópia em que ele não pode gravar (um pacote do sistema, um AppImage), ou cuja pasta também contém outros arquivos, diz onde está o arquivo.

**Tela de carregamento:** enquanto o app abre, ele verifica se suas configurações, chats, modelos, ferramentas e conexão com a internet estão lá e funcionam. **Pular** (ou Esc) fecha na hora; desligue em **Configurações → Geral**.

O app desktop e o app para navegador mantêm pastas de conversas separadas (veja abaixo). Quando o app desktop inicia, ele incorpora as conversas da pasta `data/` da versão para navegador (as cópias mais novas prevalecem), então as conversas criadas em qualquer um dos dois aparecem no app. As conversas são salvas enquanto uma resposta ainda está chegando e de novo quando a janela fecha, então uma falha ou um fechamento repentino perde no máximo alguns segundos. Uma conversa que foi fechada no meio de uma resposta avisa isso quando você a abre de novo (“Esta resposta parou quando o Comedy Harness fechou. Envie “continue” para ela seguir.”).

<a id="the-setup-and-the-uninstaller"></a>

## A instalação e o desinstalador

A instalação do Windows, o app do macOS aberto da imagem de disco e, no Linux, o **Comedy Harness Setup** do arquivo compactado (ou o seu `install.sh`) abrem a mesma janela de instalação (`electron/setupmode.js`, `lib/setup/`). Ela pergunta o idioma e a pasta e depois mostra uma lista para marcar: **Ollama**, **Obsidian**, **Git** e **GitHub CLI**. Cada um vem do lançamento oficial do seu criador e é conferido com o SHA-256 que o GitHub lista para ele (no Windows, também a assinatura do editor) antes de rodar; o que já está no PC aparece marcado. As ferramentas próprias do Comedy Harness sempre vêm também, para a pasta de dados dele, para que nada falte depois: Node.js quando o PC não tem um novo o bastante, CodeGraph, RTK, e os servidores de linguagem e formatadores. O REA não está na lista: o app instala o REA sozinho na primeira vez que abre.

Depois vêm os guias do Ollama (iniciar, baixar um modelo, conversar com ele num terminal), do Obsidian (um cofre, pastas, notas, Markdown) e do GitHub (uma conta, `gh auth login`, `gh auth setup-git`, seu nome e e-mail), com os passos para Windows, macOS e Linux. **Configurações → Geral → Guia de configuração…** abre outro guia, dentro do app: como usar o Ollama, o Obsidian e o GitHub no Comedy Harness (onde clicar, e perguntas para testar que vão direto para a caixa de mensagem), com um botão **Instalar** para um programa que ainda não está no PC. Uma cópia sem instalação (um zip portátil, o `.deb`) mostra esse guia na primeira vez que abre. A instalação também pode colocar os comandos `comedy` e `gh` no seu terminal, e um app instalado guarda uma cópia simples do código na pasta de dados, para que o CLI do terminal e as conexões com IDEs funcionem sem a pasta do código-fonte.

**Desinstalar** (Aplicativos instalados, ou **Configurações → Geral → Desinstalar o Comedy Harness…**) abre a janela do desinstalador. Ela remove tudo o que o Comedy Harness colocou no PC: a pasta do app, o arquivo de instalação usado, os programas baixados, os caches, os atalhos e a entrada em Aplicativos instalados, o início com o login, os links `comedy://`, as conexões nos IDEs e navegadores e o comando `comedy`. O que não pode ser recuperado depois de apagado fica, a menos que você desmarque: suas conversas, suas configurações e chaves, os arquivos que a IA fez para você, suas próprias skills e regras em `~/.comedy` e o trabalho inacabado nas cópias de worktree do Git. Os programas que a instalação instalou (Ollama com seus modelos, Obsidian, Git) só saem se você marcar; seus cofres do Obsidian e seus projetos nunca são tocados. A pasta do próprio app some um instante depois que a janela fecha. A desinstalação silenciosa mantém tudo o que não pode ser recuperado: `"<dir>\Comedy Harness.exe" --uninstall --silent` (uma instalação mais antiga também tem `"<dir>\uninstall.cmd" /S`).

<a id="rebuilding-the-desktop-app"></a>

## Recompilar o app desktop

```bash
npm install
npm run icon
npm run package
```

O `npm install` baixa o Electron (cerca de 110 MB) e o Electron Packager. A versão para navegador não precisa de nenhum dos dois. Rode `npm run app` para iniciar o app desktop a partir do código-fonte sem empacotá-lo.

O `npm run package` também define os fuses do Electron do app (`scripts/fuses.mjs`: nada de rodar como Node puro, nada de `NODE_OPTIONS` nem flags de inspector, cookies criptografados, o app só a partir do seu `app.asar`). O `npm run package:linux` gera o app para Linux em qualquer PC. O `npm run package:mac` precisa de um Mac, ou de um Windows com o Modo de Desenvolvedor ou direitos de administrador (o app para macOS contém links simbólicos, que o Windows só deixa esses criarem).

<a id="building-and-using-the-installers"></a>

## Gerar e usar os instaladores

Cada sistema operacional tem um script de instalador independente e opcional em `scripts/installer/` que usa só ferramentas que já vêm com o sistema (sem baixar NSIS, WiX, Inno Setup ou `appimagetool`). Eles recebem uma pasta de app já empacotada (`--app <dir>`, `--out <dir>`) e nunca rodam o `electron-packager` por conta própria.

- **Windows:** `npm run installer` gera `dist/Comedy Harness Setup <version>.exe`: um pequeno programa de instalação com o ícone e a versão do app, compilado com o compilador C# que vem com o Windows (.NET Framework 4), seguido do app empacotado em um único zip. Ao abrir, ele descompacta o app numa pasta temporária por trás de uma janelinha com o ícone do app e abre dali a janela de instalação. Essa janela coloca o app sozinha em `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sem script e sem pedido de administrador), com um atalho no menu Iniciar (atalho na Área de Trabalho opcional) e uma entrada em **Aplicativos instalados**. Rodar uma instalação mais nova por cima de uma existente a atualiza no lugar, e cada início do app mantém a versão em Aplicativos instalados em dia, também depois de **Atualizar Agora**. Para execuções silenciosas ou por script: `"Comedy Harness Setup <version>.exe" /S` (onde estava instalado antes, senão na pasta padrão), com `/D=<dir>` e `/DESKTOP` ou `/NODESKTOP`; `/Q` também funciona. A desinstalação silenciosa é `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (rodado no macOS) gera `dist/Comedy Harness-<version>-x64.dmg` e `dist/Comedy Harness-<version>-arm64.dmg` com o `hdiutil`, contendo o `Comedy Harness.app` e um link para `/Applications`. Abra o `.dmg` e arraste o app para Aplicativos. O app e a imagem de disco mostram o ícone do app (`build/icon.icns`, criado pelo `npm run icon`); antes, o app do Mac tinha o ícone do Electron.
- **Linux:** `npm run installer:linux` (rodado no Linux) gera um `.deb` para Debian/Ubuntu (`dpkg-deb`: instala em `/opt/comedy-harness/`, inicializador `/usr/bin/comedy-harness` com core dumps desativados via `ulimit`, entrada `.desktop`, ícone hicolor e um script `postinst` que define o `chrome-sandbox` como `root:4755`) e um `.tar.gz` por usuário com `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, ícones — sem precisar de root; no Ubuntu 24.04+ veja a observação sobre o `chrome-sandbox` que o `install.sh` mostra). No `.tar.gz`, um clique duplo em **Comedy Harness Setup** abre a janela de instalação, sem terminal. O `.deb` traz dados AppStream (`/usr/share/metainfo`), assim o instalador de programas em que ele abre mostra o app com o nome e o ícone. Não é gerado um AppImage porque ele precisa baixar o `appimagetool`.
- **Atualizações:** as Releases do GitHub publicam tanto os arquivos `.zip` portáteis (que o atualizador automático integrado prefere) quanto os instaladores acima, junto com o `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Mudar para outro dispositivo

1. **⇅ Importar / Exportar → Exportar → Todas as conversas** salva `comedy-harness-export-YYYY-MM-DD.json`.
2. Copie esse arquivo para o outro dispositivo (USB, e-mail, armazenamento na nuvem…).
3. No outro dispositivo: **⇅ Importar / Exportar → Importar**, depois solte o arquivo ali.

Importar nunca apaga nada. Se uma conversa existe nos dois dispositivos, a cópia mais nova prevalece. Se a pasta de trabalho de uma conversa não existe no novo dispositivo, o chip da pasta fica amarelo; clique nele para escolher outra pasta.

<a id="where-things-live"></a>

## Onde as coisas ficam

- **App desktop:** `%APPDATA%\Comedy Harness\data\`
- **Versão para navegador:** `data/` ao lado do `server.js`

Cada pasta de dados contém:

- `sessions/*.json`: um arquivo por conversa (as do app e as da CLI de terminal)
- `checkpoints/<chat>/`: cópias dos arquivos antes de a IA alterá-los (para o Reverter e o `/rewind`)
- `settings.json`: configurações, incluindo suas chaves de API (elas ficam neste computador, criptografadas com a sua conta do Windows). Chaves únicas antigas do DeepSeek são movidas automaticamente para a nova lista de chaves

A janela do app desktop continua funcionando em outra porta se a 7778 estiver ocupada. As ferramentas de desenvolvedor dele abrem com F12, e Ctrl+R o recarrega.

Defina `COMEDY_DATA` para guardar os dados em outro lugar, ou `COMEDY_PORT` para mudar a porta.

---

[Todas as páginas](README.md) · [Recursos](features.md) →
