// Paths a tool gets, moved out of server.js: does it need an open folder, does it name a folder, is a link's target real?
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns';
import { callFiles } from '../public/filetools.js';
import { MEDIA_TOOLS } from './media/index.js';

// "notes:today.docx" is no file of this name on Windows, but a hidden part of an empty file "notes". qwen3.5:4b saved a whole Word document that
// way, "Done!" was the answer, and the folder showed 0 bytes (2027-01-02). -> what to say about it, '' for a path that is fine.
export function hiddenName(full, platform = process.platform) {
  if (platform !== 'win32') return ''; const rest = String(full).replace(/^(?:\\\\[?.]\\)?[A-Za-z]:/, ''); const name = rest.split(/[\\/]/).find((x) => x.includes(':')); if (!name || /^(?:https?|file):$/i.test(name)) return '';
  return `"${name}" can't be a name on Windows, because of the ":" in it. Nothing was done. ${/:\d+(?::\d+)?$/.test(name) ? 'For a line of a file, give the path alone.' : 'Use another name, or a "\\" if a folder was meant.'}`;
}

export function createPathGuard({ isFullPath, NO_FOLDER }) {
  const NEEDS_FOLDER = new Set(['run_command', 'package_app', 'apply_patch', 'create_artifact', 'rename_symbol']);
  const PATH_ARG = /(^|_)(path|paths|directory|dir|file|files|folder|cwd|image|input|output|snapshot|bundle|database|archive|apk|binary|target)$/i;
  function noFolderProblem(toolName, args = {}) {
    if (toolName.startsWith('note_')) return ''; // Obsidian note paths are inside the vault, not a working folder
    if (toolName.startsWith('mcp_') || toolName === 'manage_mcp') return ''; // an MCP server reads its arguments its own way
    if (MEDIA_TOOLS.has(toolName)) return ''; // with no folder, pictures, sounds and videos go in Documents\Comedy Harness
    // An app's name ("Discord") is not a path, and the computer works on the whole desktop: neither needs a folder.
    // (gemma4:e4b's open_application(Discord) was refused here as "a relative path", and it then told the user apps
    // need a project folder.)
    if (toolName === 'open_application' || toolName === 'computer') return '';
    if (['http_request', 'manage_automations'].includes(toolName)) return ''; // (a "path" in the data of a request is not a file here)
    const own = callFiles(toolName, args)?.read.concat(callFiles(toolName, args).write).find((x) => !isFullPath(x));
    if (own) return `${NO_FOLDER}, so the relative path "${own}" points nowhere. Use a full path (like C:\\Users\\name\\file.txt), or tell the user to pick a project folder in the folder menu.`;
    if (NEEDS_FOLDER.has(toolName) || (toolName === 'manage_task' && args.action === 'start')) {
      return `${NO_FOLDER}, so there is nowhere to ${toolName === 'run_command' || toolName === 'manage_task' ? 'run commands' : 'build or change project files'}. Tell the user this needs a project: they can pick a folder in the folder menu.`;
    }
    if (toolName === 'batch_tools') {
      for (const c of Array.isArray(args.calls) ? args.calls : []) { const why = noFolderProblem(c?.tool || c?.name || '', c?.args || c?.arguments || {}); if (why) return why; }
      return '';
    }
    if ((['list_dir', 'search_files', 'find_files', 'repo_map'].includes(toolName) || (toolName === 'check_packages' && !args.package)) && !args.path) return `${NO_FOLDER}: give the full path of the folder to ${toolName === 'list_dir' ? 'list' : toolName === 'repo_map' ? 'map' : toolName === 'check_packages' ? 'check' : 'search'} (like C:\\Users\\name\\Documents).`;
    const bad = (v, key) => {
      if (Array.isArray(v)) return v.some((x) => bad(x, key));
      if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => bad(x, k));
      if (typeof v !== 'string' || !PATH_ARG.test(key) || !v.trim()) return false;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) || isFullPath(v)) return false; // a web address or a full path
      return toolName.startsWith('rea_') ? /[\\/.]/.test(v) : true; // REA: a plain word is a name, not a path
    };
    if (bad(args, '')) return `${NO_FOLDER}, so a relative path points nowhere. Use a full path (like C:\\Users\\name\\file.txt), or tell the user to pick a project folder in the folder menu.`;
    return '';
  }

  // A path written with nothing in it that names a folder, not a file: it ends in a slash, or it has no extension and
  // is not a dotfile or a well-known extensionless file (Makefile, Dockerfile, LICENSE…).
  const EXTENSIONLESS = /^(makefile|gnumakefile|dockerfile|containerfile|license|licence|readme|changelog|authors|contributors|codeowners|procfile|gemfile|rakefile|jenkinsfile|vagrantfile|brewfile|justfile|caddyfile|notice|copying|version)$/i;
  function looksLikeFolder(p, file) {
    if (/[\\/]$/.test(String(p))) return true;
    const name = path.basename(file);
    return !path.extname(name) && !name.startsWith('.') && !EXTENSIONLESS.test(name) && !fs.existsSync(file);
  }
  // Makes the folder a new file goes in. An empty file standing where that folder should be (left by a model that
  // "created the folder" by writing nothing to its name) is turned into the folder; a real file there is an error
  // that says so, instead of a bare EEXIST.
  async function mkdirFor(file) {
    const dir = path.dirname(file);
    try { await fsp.mkdir(dir, { recursive: true }); return; } catch (e) { if (!['EEXIST', 'ENOTDIR'].includes(e.code)) throw e; }
    for (let d = dir; d !== path.dirname(d); d = path.dirname(d)) {
      let st;
      try { st = await fsp.stat(d); } catch { continue; } // not there yet: look further up
      if (st.isDirectory()) break;
      if (st.size > 0) throw new Error(`${d} is a file, so ${path.basename(file)} cannot go inside it. Use another folder name.`);
      await fsp.unlink(d);
      break;
    }
    await fsp.mkdir(dir, { recursive: true });
  }

  // A file glob as a regex for a relative path: * and ? stay inside one name, ** crosses folders ("**/" also matches
  // none, so **/*.js finds a.js too), and / matches either slash (Windows paths are relative with backslashes).
  // A link is "real" when its host name resolves in DNS. Answers are cached for 10 minutes.
  const linkCache = new Map();
  async function linkIsReal(raw) {
    let host;
    try { host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase(); } catch { return false; }
    if (host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return true;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host) && !/^xn--/.test(host)) return false;
    const hit = linkCache.get(host);
    if (hit && Date.now() - hit.at < 600000) return hit.ok;
    const ok = await Promise.race([
      dns.promises.lookup(host).then(() => true, () => false),
      new Promise((r) => setTimeout(() => r(null), 4000)),
    ]);
    if (ok !== null) linkCache.set(host, { ok, at: Date.now() });
    return ok ?? false;
  }

  return { linkIsReal, looksLikeFolder, mkdirFor, noFolderProblem };
}
