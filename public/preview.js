// Checking a plain web page needs no web server in Comedy Harness: the harness serves the chat's folder itself
// (server.js startPreviewServer, at http://127.0.0.1:<port>/<token>/). Models used to reach for "npx http-server" or
// "python -m http.server" to look at an index.html they wrote: a download the user had to deny, and the check then
// counted as a failed run. Such a command is answered with the preview address instead of being run. Shared by the
// app (app.js) and the terminal CLI (cli.js); no browser or Node APIs here.

// A command whose only job is to serve a folder of static files.
export const STATIC_SERVER = /\b(?:npx|pnpm\s+dlx|yarn\s+dlx|bunx)\s+(?:(?:-y|--yes|-p\s+\S+)\s+)*(?:http-server|serve|live-server|lite-server|light-server|static-server|local-web-server|browser-sync|five-server|vite\s+preview)\b|\b(?:python3?|py)(?:\.exe)?\s+-m\s+(?:http\.server|SimpleHTTPServer)\b|\bphp\s+-S\s|\bruby\s+-run\s+-e\s+httpd\b|\bnpm\s+(?:i|install)\s+(?:-g\s+)?(?:http-server|serve|live-server|lite-server)\b|^\s*(?:http-server|live-server|lite-server|serve)(?:\s|$)/i;
export const isStaticServer = (cmd) => STATIC_SERVER.test(String(cmd || ''));

// What the model gets back instead of the command's output.
export function previewNote(url, page = 'index.html') {
  return `Not run, and not needed: Comedy Harness already serves this folder at ${url} (read only, nothing to download or install). To check the page, open ${url}${page} with web_interact (it shows the page and can take a screenshot) or web_fetch. Then carry on with the task.`;
}

// The line every agent prompt gets when its chat has a folder.
export function previewRule(url, lean = false) {
  return lean
    ? `- A plain web page (HTML, CSS, JS) needs no server and no download: open ${url}index.html (Comedy Harness serves this folder) with web_interact or web_fetch to check it.`
    : `- A plain web page (HTML, CSS and JavaScript without server code of its own) needs no web server and no download: Comedy Harness serves this folder at ${url}. Open ${url}index.html (or the page you made) with web_interact or web_fetch and check it shows what you built. Start a server with run_command only for a project that has its own server code.`;
}

// file:///C:/…/index.html inside the folder -> the same file at the preview address (web_fetch and web_interact
// open http addresses only). Anything else: null.
export function previewForFileUrl(fileUrl, folder, base) {
  const m = String(fileUrl || '').match(/^file:\/\/\/?([A-Za-z]:[\\/][^?#]*|\/[^?#]*)([?#][\s\S]*)?$/i);
  if (!m || !folder || !base) return null;
  let p; try { p = decodeURIComponent(m[1]); } catch { p = m[1]; }
  const suffix = m[2] || '';
  const clean = (x) => String(x).replace(/[\\/]+/g, '\\').replace(/\\+$/, '');
  const rootRaw = clean(folder); const fullRaw = clean(p);
  const root = rootRaw.toLowerCase(); const full = fullRaw.toLowerCase();
  if (full !== root && !full.startsWith(`${root}\\`)) return null;
  const rel = fullRaw.slice(rootRaw.length).replace(/^\\+/, '');
  const segs = rel ? rel.split('\\') : [];
  if (segs.includes('..')) return null;
  return `${base}${segs.map(encodeURIComponent).join('/')}${suffix}`;
}
