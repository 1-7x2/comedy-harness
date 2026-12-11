// The setup's tutorials (public/setup.js shows them): Ollama, Obsidian and GitHub, each in steps, with the commands for
// Windows, macOS and Linux and small drawn pictures of what the screen shows. Every sentence is one string of
// scripts/i18n/en.txt, so it is translated as a whole; commands, keys and names are not translated.
//   step: { title, text: [..], cmd: string | { win, mac, linux }, keys: [[keys, what]], answers: [[question, answer]],
//           pic, act: [{ open | link | models }], only: 'win' | 'mac' | 'linux' }
// Keys: "Mod" is Ctrl on Windows and Linux, ⌘ on a Mac.

export const GUIDES = {
  ollama: {
    name: 'Ollama',
    lead: 'Ollama runs AI models on this PC, free and without sending your chats anywhere. Comedy Harness uses it for every local model.',
    status: 'ollama',
    steps: [
      { title: 'Start Ollama', only: 'win', text: ['Ollama starts by itself after it is installed and waits in the tray, at the bottom right next to the clock. If it isn\'t there, open the Start menu, type Ollama and press Enter.', 'Comedy Harness also starts Ollama by itself whenever it isn\'t running, so most of the time there is nothing to do.'], act: [{ open: 'ollama', label: 'Start Ollama' }] },
      { title: 'Start Ollama', only: 'mac', text: ['Open Ollama from Applications. A small llama appears in the menu bar at the top of the screen. The first time, Ollama asks to install its command line tool: say yes, so the commands below work in Terminal.', 'Comedy Harness also starts Ollama by itself whenever it isn\'t running, so most of the time there is nothing to do.'], act: [{ open: 'ollama', label: 'Start Ollama' }] },
      { title: 'Start Ollama', only: 'linux', text: ['The installer set Ollama up as a service that starts with the PC. To see whether it runs, or to start it by hand when it doesn\'t:'], cmd: { linux: 'systemctl status ollama\nollama serve' }, act: [{ open: 'ollama', label: 'Start Ollama' }] },
      { title: 'Open a terminal', text: { win: 'Press the Windows key, type Terminal and press Enter. (Windows 10: type PowerShell instead.)', mac: 'Press ⌘ Space, type Terminal and press Return.', linux: 'Press Ctrl+Alt+T, or find Terminal among your apps.' }, act: [{ open: 'terminal', label: 'Open a terminal' }],
        pic: 'terminal' },
      { title: 'Check that Ollama answers', text: ['Type this and press Enter. It prints the version when Ollama is ready.'], cmd: 'ollama --version' },
      { title: 'Download a model', text: ['A model is the AI itself. gemma4:e4b is a good first one: it uses tools well in Agent mode and needs about 6 GB. The smaller ones suit a PC with less memory.', 'Download one here, or type the command in the terminal:'], cmd: 'ollama pull gemma4:e4b', act: [{ models: true }] },
      { title: 'Talk to it in the terminal', text: ['Type a message and press Enter. /bye ends the chat.'], cmd: 'ollama run gemma4:e4b', pic: 'ollama-run' },
      { title: 'See and remove models', keys: [['ollama list', 'the models on this PC'], ['ollama ps', 'the ones loaded right now'], ['ollama rm gemma3:4b', 'remove one you no longer need']] },
      { title: 'Use it in Comedy Harness', text: ['Pick the model in the model menu next to the message box. Models you download in Comedy Harness itself show up there too.'] },
    ],
  },
  obsidian: {
    name: 'Obsidian',
    lead: 'Obsidian keeps your notes as plain Markdown files in a folder on your PC, called a vault. When you connect it, every AI in Comedy Harness can write notes there for you.',
    steps: [
      { title: 'Open Obsidian', text: ['The first time, it shows a start screen with a few ways to begin.'], act: [{ open: 'obsidian', label: 'Open Obsidian' }] },
      { title: 'Make a vault', text: ['Next to Create new vault, press Create. Give the vault a name, pick where its folder goes (Documents is a good place), and press Create again.'], pic: 'vaults' },
      { title: 'Make a folder', text: ['In the file list on the left, press the New folder button at the top (or right-click the list and choose New folder), then type its name and press Enter.'], pic: 'folder' },
      { title: 'Make a note', text: ['Press the New note button next to it, or {0}. Type a name at the top, then write below it. Obsidian saves as you type.'], textKeys: ['Mod+N'], pic: 'note' },
      { title: 'Write in Markdown', text: ['A few signs are enough to start:'],
        keys: [['# Heading', 'a heading'], ['- item', 'a list'], ['- [ ] task', 'a check box'], ['**bold** *italic*', 'bold and italic'], ['[[Another note]]', 'a link to a note (it is made when you open it)'], ['#tag', 'a tag, to find notes that belong together']] },
      { title: 'Find your way', keys: [['Mod+O', 'open a note by its name'], ['Mod+Shift+F', 'search in every note'], ['Mod+P', 'every command Obsidian has'], ['Mod+Click', 'open a link in a new tab']] },
      { title: 'Connect it to Comedy Harness', text: ['In Comedy Harness, open Settings → Obsidian and pick the vault\'s folder (Comedy Harness lists the vaults Obsidian knows). Then ask any AI to "make a note about…" and it lands in your vault. A folder named DO NOT READ is never opened.'] },
    ],
  },
  github: {
    name: 'GitHub',
    lead: 'With Git and GitHub CLI, Comedy Harness and you can keep the history of a project, share it on GitHub, and work with pull requests, issues and checks.',
    status: 'gh',
    steps: [
      { title: 'Make a GitHub account', text: ['It is free. Skip this when you have one.'], act: [{ link: 'https://github.com/signup', label: 'Open github.com/signup' }] },
      { title: 'Open a terminal', text: { win: 'Press the Windows key, type Terminal and press Enter. A terminal that was already open before the setup doesn\'t know the new commands yet: open a new one.', mac: 'Press ⌘ Space, type Terminal and press Return.', linux: 'Press Ctrl+Alt+T, or find Terminal among your apps.' }, act: [{ open: 'terminal', label: 'Open a terminal' }] },
      { title: 'Sign in to GitHub', text: ['Type this and press Enter, then answer its questions with the arrow keys and Enter:'], cmd: 'gh auth login',
        answers: [['Where do you use GitHub?', 'GitHub.com'], ['Preferred protocol for Git operations?', 'HTTPS'], ['Authenticate Git with your GitHub credentials?', 'Yes'], ['How would you like to authenticate?', 'Login with a web browser']],
        after: 'It shows a one-time code. Press Enter, and paste the code on the GitHub page that opens. Then press Authorize.', pic: 'device' },
      { title: 'Let Git use the sign-in', cmd: 'gh auth setup-git' },
      { title: 'Tell Git who you are', text: ['Git writes this name and email into every change you save. Use the email of your GitHub account, or the private one GitHub gives you in its email settings.'], cmd: 'git config --global user.name "Your Name"\ngit config --global user.email "you@example.com"' },
      { title: 'Check it', text: ['It names your account when you are signed in.'], cmd: 'gh auth status' },
      { title: 'A few things to try', keys: [['gh repo create my-project --private --clone', 'a new private repository, copied to this PC'], ['gh repo clone owner/name', 'a copy of an existing one'], ['gh pr create', 'a pull request from the branch you are on'], ['gh issue list', 'the open issues']] },
      { title: 'Use it in Comedy Harness', text: ['The Git tab, pull requests and PR Watch use this sign-in, so there is nothing else to set up.'] },
    ],
  },
};
