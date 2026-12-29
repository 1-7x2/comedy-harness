// Does a command download something? Moved out of server.js: such a command asks first.
import fs from 'node:fs';
import path from 'node:path';
import { astIsDownload } from './shellast.js';

export function createDownloadCheck({ resolveIn }) {
  // Download confirmation detector (defense in depth on server + UI).
  // (Updates download too: npm update, git pull, pip install --upgrade, cargo update…)
  const DOWNLOAD_CMD_RE = /(\b(Invoke-WebRequest|iwr|wget|Start-BitsTransfer|bitsadmin)\b[^\n]*(\b-OutFile\b|\s-O\s|https?:\/\/)|\bcurl\b[^\n]*(\s-[a-zA-Z]*[oO]|\s--output\b|\s--remote-name\b)|\b(npm|pnpm|yarn|bun)\s+(install|i|add|update|upgrade|up|dlx|create)\b|\bnpx\s+\S+|\b(pip|pip3)\s+(install|download)\b|\bpython\s+-m\s+pip\s+install\b|\b(winget|choco|scoop)\s+install\b|\bollama\s+pull\b|\bgit\s+(clone|pull|fetch)\b|\bcargo\s+(install|update|fetch|add)\b|\bdotnet\s+(restore|add\s+package|tool\s+install)\b|\bgo\s+(get|install|mod\s+download)\b|\bflutter\s+pub\s+(get|upgrade)\b|\bcomposer\s+(install|update|require)\b|\bgem\s+install\b|\bconda\s+install\b)/i;
  // A script the command runs (update.bat, setup.ps1…) can download too, so its contents are checked as well.
  // (A "git pull" in a script whose folder is not a git repository can't fetch anything, so it doesn't count.)
  const SCRIPT_IN_CMD_RE = /"([^"]+\.(?:bat|cmd|ps1|sh))"|([^\s"'&|;()<>]+\.(?:bat|cmd|ps1|sh))\b/gi;
  // More ways to fetch a file or run code from the internet: PowerShell's Invoke-RestMethod (irm) and WebClient,
  // certutil and BITS, anything piped into a shell or iex ("irm https://x | iex", "curl -s https://x | sh"), and
  // installers fetched by a one-line node/python/deno program.
  const WEB_ADDR = String.raw`https?:\/\/(?!(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?::\d+)?(?:[\/\s'"]|$))`;
  const FETCH_MORE_RE = new RegExp([
    String.raw`\b(Invoke-RestMethod|irm)\b[^\n]*${WEB_ADDR}`,
    String.raw`\b(Net\.WebClient|System\.Net\.WebClient|WebClient\]|HttpClient)\b[^\n]*\b(Download(File|String|Data)(Async)?|GetAsync|GetByteArrayAsync|GetStreamAsync)\b`,
    String.raw`\bDownload(File|String|Data)(Async)?\s*\(`,
    String.raw`\bcertutil(\.exe)?\b[^\n]*-urlcache\b`,
    String.raw`\b(Invoke-WebRequest|iwr|Invoke-RestMethod|irm|curl|wget)\b[^\n|]*\|\s*(iex|Invoke-Expression|sh|bash|zsh|python3?|node|pwsh|powershell)\b`,
    String.raw`\b(iex|Invoke-Expression)\b[^\n]*\b(Invoke-WebRequest|iwr|Invoke-RestMethod|irm|DownloadString|curl|wget)\b`,
    String.raw`\b(node|deno|bun)\s+(-e|--eval|-p|--print)\b[^\n]*${WEB_ADDR}[^\n]*\b(writeFile|createWriteStream|pipe|exec|spawn|eval|Function|runInThisContext|runInNewContext|import)\b`,
    String.raw`\b(python3?|py)\s+-c\b[^\n]*\b(urlretrieve|urlopen|requests\.get|httpx\.get|pip)\b`,
    String.raw`\b(deno|bun)\s+(install|add|x)\b`,
    String.raw`\b(uv|uvx|pipx|poetry|pdm|rye)\s+(add|install|sync|run\s+--with|tool\s+install)\b|\buvx\s+\S+`,
    String.raw`\b(apt|apt-get|dnf|yum|pacman|brew|zypper|apk)\s+(install|add|upgrade|-S)\b`,
    String.raw`\b(Install-Module|Install-Package|Install-Script|Save-Module|Update-Module)\b`,
  ].join('|'), 'i');
  // A JavaScript or Python program the command runs: it counts when it installs packages or saves something it fetched
  // from the internet (an install script), not for every program that makes a web request.
  const PROGRAM_IN_CMD_RE = /\b(?:node|deno|bun|python3?|py)\s+(?:-\S+\s+)*"?([^\s"'&|;()<>]+\.(?:m?js|cjs|ts|py))"?/gi;
  const PROGRAM_DOWNLOADS_RE = new RegExp([
    String.raw`(['"\x60])\s*(npm|pnpm|yarn|bun)\s+(install|i|add)\b`,
    String.raw`(['"\x60])\s*(pip|pip3)\s+install\b`,
    String.raw`\burlretrieve\s*\(`,
    String.raw`\bsubprocess\.[a-z_]+\(\s*\[?\s*['"](pip|npm|winget|curl|wget)['"]`,
  ].join('|'), 'i');
  const PROGRAM_SAVES_FETCH = (body) => new RegExp(WEB_ADDR, 'i').test(body) && /\b(fetch|https?\.get|axios|got|request|urlopen|requests\.get|httpx)\b/.test(body)
    && /\b(writeFile(Sync)?|createWriteStream|open\([^)]*['"]wb['"]|\.write_bytes|shutil\.copyfileobj)\b/.test(body);
  function isDownloadCommand(cmd, ws, depth = 0) {
    const text = String(cmd || '');
    if (astIsDownload(text) || DOWNLOAD_CMD_RE.test(text) || FETCH_MORE_RE.test(text)) return true;
    if (depth > 1) return false;
    for (const m of text.matchAll(SCRIPT_IN_CMD_RE)) {
      let file;
      try { file = resolveIn(ws, (m[1] || m[2]).replace(/^\.[\\/]/, '')); } catch { continue; }
      let body = '';
      try { const st = fs.statSync(file); if (!st.isFile() || st.size > 400000) continue; body = fs.readFileSync(file, 'latin1'); } catch { continue; }
      if (!fs.existsSync(path.join(path.dirname(file), '.git'))) body = body.replace(/^.*\bgit\s+(pull|fetch)\b.*$/gim, '');
      if (isDownloadCommand(body, ws, depth + 1)) return true;
    }
    for (const m of text.matchAll(PROGRAM_IN_CMD_RE)) {
      let file;
      try { file = resolveIn(ws, m[1].replace(/^\.[\\/]/, '')); } catch { continue; }
      let body = '';
      try { const st = fs.statSync(file); if (!st.isFile() || st.size > 400000) continue; body = fs.readFileSync(file, 'utf8'); } catch { continue; }
      if (PROGRAM_DOWNLOADS_RE.test(body) || PROGRAM_SAVES_FETCH(body)) return true;
    }
    return false;
  }

  return { isDownloadCommand };
}
