// What doesn't work without the internet (2026-12-05). The app shows this list in its offline notice, and the
// terminal CLI prints it, only while there's no internet connection or no Wi-Fi.
//
// Keep it in step with the "Needs internet / Works offline" section of the Obsidian "Comedy Harness - Done List":
// when a feature starts or stops needing the internet, change both. Every name and note here is on screen, so each
// one is in scripts/i18n/en.txt and the nine other languages too.
// Shared by the page and the CLI (no DOM at import time).

export const NEEDS_INTERNET = [
  { id: 'cloud-models', name: 'Cloud Models', note: 'The 36 cloud providers, provider sign-ins and Ollama’s cloud models. Models on this PC keep working.' },
  { id: 'web', name: 'Web search and web pages', note: 'Web search, finding pictures on the web, reading pages, the Browser tab on websites, and looking facts up before answering.' },
  { id: 'github', name: 'GitHub', note: 'Pull requests, issues, checks, PR watch, git push and pull, and the update check.' },
  { id: 'git-hosts', name: 'GitLab, Gitea and Forgejo', note: 'Pull requests, issues and checks there, unless the server is on your local network.' },
  { id: 'user-browser', name: 'Your browser on websites', note: 'The extension still connects, but websites won’t load.' },
  { id: 'mcp', name: 'Online MCP servers and sign-ins', note: 'Servers reached over the web and their sign-ins. MCP servers on this PC, REA and CodeGraph keep working.' },
  { id: 'downloads', name: 'Downloads and installs', note: 'Ollama model downloads, plugin installs and updates, language servers, and packages the AI installs.' },
  { id: 'ssh', name: 'SSH folders and environments', note: 'Unless the other computer is on your local network.' },
  { id: 'automations', name: 'Automations on cloud models', note: 'They run again when you’re back online. Ones on a local model keep running.' },
  { id: 'extra-response', name: 'Extra Response Mode on cloud models', note: 'Dice, math and the other quick answers then come from that model too. With a model on this PC they keep working.' },
  { id: 'models-catalog', name: 'Model Details from models.dev', note: 'Refreshing prices and context sizes. The last saved copy keeps working.' },
  { id: 'webhooks', name: 'Webhooks and Chat Apps', note: 'Services and messaging apps on the internet can’t reach Comedy Harness. Ones on this PC or your local network still can.' },
  { id: 'guide', name: 'Guide pages', note: 'The guide in the sidebar is on the web. The Setup Guide in Settings works offline.' },
];

// The short version for the notice's first line and the CLI.
export const OFFLINE_HEADLINE = 'You’re offline. Some things won’t work until you’re back online.';

export const WORKS_OFFLINE = [
  'Models on this PC (Ollama, LM Studio, llama.cpp, vLLM)',
  'Files, commands, search and code mode',
  'Dice, math, chess and Block Cascade',
  'Pictures, sounds, videos, 3D and Office files',
  'Reading text in pictures and built-in vision',
  'Obsidian notes, memories and your chats',
  'REA, CodeGraph and code intelligence',
  'Computer use, local previews and tests',
  'IDE Connection (ACP)',
  'Approve from your phone on the same Wi-Fi',
];

// For the CLI: plain lines, English.
export function offlineLines() {
  return [OFFLINE_HEADLINE, ...NEEDS_INTERNET.map((f) => `  - ${f.name}: ${f.note}`)];
}
