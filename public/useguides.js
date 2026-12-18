// The guide inside the app (public/setup.js with ?in=app: the app's first start, and Settings → General → Setup
// guide): how to use Ollama, Obsidian and GitHub from Comedy Harness itself, where to click and what to ask. The
// setup's tutorials (public/setupguides.js) are about the programs on their own, in a terminal. Every sentence is one
// string of scripts/i18n/en.txt; names, commands and keys are not translated.
//   topic: { id, name, app (its id among the setup's programs: installed from here when it is missing), lead, steps }
//   step:  { title, text: [..], cmd, tries: [what to ask, put in the message box with a click], act: [..] }
//   act:   { settings: tab, label } opens that tab of the app's Settings; { models: true } the model downloads

export const USE_GUIDES = [
  {
    id: 'ollama',
    name: 'Ollama',
    app: 'ollama',
    lead: 'Local models run on this PC through Ollama: what you write never leaves it, and they cost nothing to use.',
    steps: [
      { title: 'Pick a local model', text: ['Open the model menu next to the message box. Your Ollama models are listed there with the others, and a new chat starts with the one you used last.'] },
      { title: 'Get more models', text: ['Download one here, or type /models in the message box: it lists the models on this PC, gets new ones from the Ollama library, and frees memory with Unload.'], act: [{ models: true }] },
      { title: 'Let it do the work', text: ['In Agent mode a model reads and changes files, runs commands and searches the web for you. Models that are good with tools, like gemma4:e4b, suit it best; a small one still answers well in Chat mode.'] },
      { title: 'Nothing to start or stop', text: ['Comedy Harness starts Ollama when a local model is needed. When you close the app, it stops Ollama again if it was the one that started it.'] },
    ],
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    app: 'obsidian',
    lead: 'Connect your Obsidian vault once, and every AI in Comedy Harness can write your notes, add to them and link them.',
    steps: [
      { title: 'Connect your vault', text: ['In Settings → Obsidian, pick the folder you opened in Obsidian. A project can also have a vault of its own, in its Project Settings.'], act: [{ settings: 'obsidian', label: 'Open Settings → Obsidian' }] },
      { title: 'Ask for a note', text: ['Ask in any chat in your own words, or start with /note. Name a folder, tags or notes to link when you want them.'],
        tries: ['Make a note about how to care for tomato plants', 'Add "buy 6 ft stakes" to my Garden Plan note', 'Link Tomato Care and Garden Plan'] },
      { title: 'Open what it wrote', text: ['Every note it writes gets a card in the chat with Open in Obsidian and Show in folder.'] },
      { title: 'Your notes stay yours', text: ['Nothing is written outside the vault, a note with the same name is never replaced without asking you, and a folder named DO NOT READ is never opened.'] },
    ],
  },
  {
    id: 'github',
    name: 'GitHub',
    app: 'gh',
    lead: 'With GitHub CLI signed in, the AI can keep your work on a branch, open pull requests and watch their checks.',
    steps: [
      { title: 'Sign in once', text: ['Settings → Models & keys says under GitHub whether GitHub CLI is signed in. If it isn\'t, type this once in a terminal and answer its questions:'], cmd: 'gh auth login', act: [{ settings: 'models', label: 'Open Settings → Models & keys' }] },
      { title: 'Work on a branch', text: ['In a Git project the AI works on a new branch instead of main, and gives it a fitting name before a pull request.'] },
      { title: 'Ask for a pull request', text: ['Ask in the chat: the AI saves the changes, sends them to GitHub and opens the pull request.'],
        tries: ['Open a pull request with these changes', 'Make a private GitHub repository for this project'] },
      { title: 'Let it watch the checks', text: ['Ask it to watch the pull request: it follows the checks and reviews, can fix a check that fails, and archives the chat once it is merged if you want.'],
        tries: ['Watch this pull request and fix the checks if they fail'] },
    ],
  },
];
