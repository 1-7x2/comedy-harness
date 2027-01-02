// What the tools may touch, moved out of server.js: the permission presets, the rules of this PC and of a folder, and what
// they say about a path, a web page or a command.
import fs from 'node:fs';
import path from 'node:path';
import { callFiles, addressOf, harmlessRequest, changesFiles } from '../public/filetools.js';
import { benchCalls } from '../public/benchtool.js';
import { urlsOf } from '../public/weburls.js';
import { isRemote, parseRemote, remoteInside } from './remote.js';
import { isWsl, parseWsl, wslInside } from './wsl.js';
import { isDocker, parseDocker, dockerInside } from './docker.js';
import { isProtected } from './sandbox.js';
import { fileDenied, parseRules } from '../public/permrules.js';
import { PRESETS as APPROVAL_PRESETS } from '../public/approval.js';
import { astDeniedBy, astSandboxProblem, unixSystemDirs, UNIX_PROGRAM_DIRS } from './shellast.js';
import { normalizeHost, isLoopbackHost, hostMatchesAllowlist } from './netproxy.js';

export function createAccessRules({
  commandPolicy, insideDir, normalizeInternet, policyFile, projectOf, protectedPatterns, resolveIn, ruleFor, trustStore,
  live,
}) {
  // The page and the CLI ask the user before a tool runs. These are the limits that hold whatever was asked or
  // approved, for every way in (the app, helpers, automations, the CLI, the Terms tab): the command denylist, an
  // Internet policy of Off or Allowlist, and the Sandbox preset. The preset comes with the call (the chat's own), or
  // from the project and Settings.
  const PERMISSION_PRESETS = new Set(APPROVAL_PRESETS); // ask, reads, workspace, sandbox, all, dontask, auto (public/approval.js)
  // Permission rules (public/permrules.js), from every scope. Deny wins over ask, ask over allow, whatever the scope:
  //   managed  policy.json in the managed folder (%ProgramData%\Comedy Harness): your organization's; with
  //            "allowManagedRulesOnly" the others are ignored, "disableTurbo" turns the Turbo preset off,
  //            "denylistCommands" add to the denylist
  //   user     Settings → Permissions → Rules
  //   project  the project's rules (Projects)
  //   local    <project>/.comedy/settings.local.json { "permissions": { "rules": [...] } }: yours, kept out of git
  //   flag     the CLI's --allow / --ask / --deny for one run
  const readJsonCached = (() => { const cache = new Map(); return (file) => {
    let st; try { st = fs.statSync(file); } catch { cache.delete(file); return null; }
    const hit = cache.get(file);
    if (hit && hit.mtime === st.mtimeMs) return hit.value;
    let value = null; try { value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { value = null; }
    cache.set(file, { mtime: st.mtimeMs, value });
    return value;
  }; })();

  function managedPolicy() {
    const j = readJsonCached(policyFile());
    const p = j?.permissions || {};
    const list = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
    return { file: j ? policyFile() : '', rules: list(p.rules).filter((l) => parseRules([l]).length), allowManagedRulesOnly: !!p.allowManagedRulesOnly, disableTurbo: !!p.disableTurbo, denylistCommands: list(p.denylistCommands), defaultPreset: PERMISSION_PRESETS.has(p.defaultPreset) ? p.defaultPreset : '' };
  }
  function localRules(ws) {
    if (!ws || isRemote(ws) || isWsl(ws) || isDocker(ws)) return []; // an SSH/WSL/container project's .comedy/settings.local.json is on the other side
    const j = readJsonCached(path.join(resolveIn(ws, '.'), '.comedy', 'settings.local.json'));
    const list = Array.isArray(j?.permissions?.rules) ? j.permissions.rules.map(String) : [];
    return list.filter((l) => parseRules([l]).length);
  }

  function rulesFor(ws) {
    const pol = managedPolicy();
    if (pol.allowManagedRulesOnly) return [...pol.rules, ...live.flagRules.filter((r) => !/^\s*allow\b/i.test(r))];
    return [...pol.rules, ...(live.settings.permissions?.rules || []), ...(projectOf(ws)?.permissions?.rules || []), ...localRules(ws), ...live.flagRules];
  }

  function policyFor(ws, preset) {
    const gp = live.settings.permissions || {};
    const pp = projectOf(ws)?.permissions || {};
    const mp = managedPolicy();
    let chosen = preset || pp.toolApproval || gp.toolApproval || live.settings.permissionPreset || mp.defaultPreset || 'reads';
    if (chosen === 'all' && mp.disableTurbo) chosen = 'workspace'; // the managed policy turns Turbo off
    return {
      preset: chosen,
      internetAccess: normalizeInternet(pp.internetAccess || gp.internetAccess),
      allowlistDomains: pp.allowlistDomains || gp.allowlistDomains || [],
      denylistCommands: [...mp.denylistCommands, ...(gp.denylistCommands || []), ...(pp.denylistCommands || [])].filter((d) => String(d || '').trim()),
    };
  }
  // A denylist entry matches as a whole phrase: "format" stops "format D:", not "git log --format" or Format-Table;
  // "rm -rf /" stops the root, not "rm -rf ./build".
  const deniedBy = (command, list) => {
    const astHit = astDeniedBy(command, list);
    if (astHit) return astHit;
    const cmd = String(command || '').toLowerCase();
    return list.find((d) => {
      const e = String(d).trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[\\s;&|({"'\`])${e}(?=$|[\\s;&|)}."'\`])`).test(cmd);
    }) || '';
  };
  // Sandbox: the AI's commands stay in the working folder. No paths outside it (other than Windows and installed
  // programs), no climbing out with "..", no running as administrator, no changes to the registry, services, firewall,
  // scheduled tasks or Windows Defender. They also run without the keys and tokens in Comedy Harness's environment
  // (sandboxEnv). It is Comedy Harness's own rules, not an operating-system sandbox, and the Download Guard still asks.
  const SANDBOX_SYSTEM_DIRS = () => process.platform !== 'win32' ? unixSystemDirs(process.getuid?.() === 0) : [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432, process.env.ProgramData && path.join(process.env.ProgramData, 'chocolatey')].filter(Boolean).map((d) => path.resolve(d));
  const SANDBOX_REFUSE = [
    [/\b(runas|sudo|gsudo)\b|-Verb\s+['"]?RunAs\b/i, 'run as administrator'],
    [/\breg(\.exe)?\s+(add|delete|import|load|restore|copy)\b|\b(Set|New|Remove|Rename)-Item(Property)?\b[^\n]*\b(HK(LM|CU|CR|U|CC)|Registry::)/i, 'change the registry'],
    [/\b(schtasks(\.exe)?\s+\/(create|change|delete)|Register-ScheduledTask|Unregister-ScheduledTask)\b/i, 'change scheduled tasks'],
    [/\b(sc(\.exe)?\s+(create|config|delete|stop)|New-Service|Set-Service|Remove-Service|Stop-Service)\b/i, 'change Windows services'],
    [/\b(netsh|bcdedit|diskpart|Set-MpPreference|Add-MpPreference|New-NetFirewallRule|Set-NetFirewallProfile|Set-ExecutionPolicy|Disable-ComputerRestore|vssadmin)\b/i, 'change system settings'],
    [/\b(Stop-Computer|Restart-Computer|shutdown(\.exe)?\s+\/[srh])\b/i, 'shut the PC down'],
  ];
  const ABS_PATH_RE = /(?:^|[\s"'=(,;|&>])((?:[A-Za-z]:[\\/]|\\\\)[^\s"'|&;<>)]*)/g;
  const HOME_REF_RE = /(\$env:(USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP|OneDrive|PUBLIC|ALLUSERSPROFILE)|%(USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP|OneDrive|PUBLIC)%|\$HOME\b|\$\{HOME\}|(^|[\s"'=(])~[\\/]|\[Environment\]::GetFolderPath)/i;

  function sandboxCommandProblem(command, ws) {
    const text = String(command || '');
    if (!ws) return 'Sandbox: this chat has no working folder, so there is nowhere for a command to run.';
    const root = resolveIn(ws, '.');
    const system = SANDBOX_SYSTEM_DIRS();
    const astProblem = astSandboxProblem(text, { root, systemDirs: system, programDirs: process.platform === 'win32' ? [] : UNIX_PROGRAM_DIRS, insideDir, platform: process.platform });
    if (astProblem) return astProblem;
    for (const [re, what] of SANDBOX_REFUSE) if (re.test(text)) return `Sandbox: commands may not ${what}. This chat uses the Sandbox permission preset, which keeps every command inside the working folder. Tell the user, or ask them to pick another preset if they want this.`;
    if (HOME_REF_RE.test(text)) return 'Sandbox: commands may not reach the home folder or other places outside the working folder. Use paths inside the working folder.';
    if (/(^|[\s"'\\/=(])\.\.([\\/]|$|\s|["'])/.test(text)) return 'Sandbox: commands may not use ".." to leave the working folder. Use paths inside it.';
    // Quoted paths first (they may have spaces: "C:\Program Files\nodejs\node.exe"), then the rest of the command.
    const quoted = [...text.matchAll(/(["'])((?:[A-Za-z]:[\\/]|\\\\)[^"']*)\1/g)].map((m) => m[2]);
    const rest = text.replace(/(["'])((?:[A-Za-z]:[\\/]|\\\\)[^"']*)\1/g, ' ');
    for (const raw of [...quoted, ...[...rest.matchAll(ABS_PATH_RE)].map((m) => m[1])]) {
      const p = raw.replace(/[\\/]+$/, '') || raw;
      if (insideDir(root, p) || system.some((d) => insideDir(d, p))) continue;
      return `Sandbox: ${p} is outside the working folder (${root}), and commands in this chat stay inside it. Use a path inside the working folder.`;
    }
    return '';
  }

  // (The tools for files and data say themselves which files a call reads and writes: public/filetools.js callFiles.)
  const FILE_WRITE_TOOLS = new Set(['write_file', 'edit_file', 'multi_edit', 'package_app', 'notebook_edit']);
  const FILE_READ_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'repo_map', 'check_packages', 'look_at_image', 'pick_color', 'read_image_text', 'detect_palette', 'monitor']);
  const patchPaths = (patch) => [...String(patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)].map((m) => (m[1] || m[2] || m[3]).trim()).filter((p) => p !== '/dev/null');
  function pathPolicy(toolName, args, ws, ctx = {}) {
    if (policyFor(ws, ctx.preset).preset !== 'sandbox' || !ws) return '';
    const own = callFiles(toolName, args);
    const away = (inside, where) => { const p = own && [...own.read, ...own.write].find((x) => !inside(x)); return p ? `Sandbox: ${p} is outside ${where}. This chat uses the Sandbox permission preset, so files there are only read and changed inside it.` : ''; };
    const remote = parseRemote(ws);
    if (remote) {
      if (own) return away((x) => remoteInside(remote, x), `the SSH project's folder (${remote.root})`);
      const p = args?.path || '.';
      if ((FILE_WRITE_TOOLS.has(toolName) || FILE_READ_TOOLS.has(toolName)) && !remoteInside(remote, p)) {
        return `Sandbox: ${p} is outside the SSH project's folder (${remote.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.`;
      }
      if (toolName === 'apply_patch') {
        for (const m of String(args?.patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)) {
          const fp = (m[1] || m[2] || m[3]).trim();
          if (!remoteInside(remote, fp)) return `Sandbox: ${fp} is outside the SSH project's folder (${remote.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.`;
        }
      }
      return '';
    }
    const wsl = parseWsl(ws);
    if (wsl) {
      if (own) return away((x) => wslInside(wsl, x), `the WSL environment's folder (${wsl.root})`);
      const p = args?.path || '.';
      const outside = toolName === 'apply_patch' ? patchPaths(args?.patch).find((fp) => !wslInside(wsl, fp)) : '';
      if (outside) return `Sandbox: ${outside} is outside the WSL environment's folder (${wsl.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.`;
      return (FILE_WRITE_TOOLS.has(toolName) || FILE_READ_TOOLS.has(toolName)) && !wslInside(wsl, p) ? `Sandbox: ${p} is outside the WSL environment's folder (${wsl.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.` : '';
    }
    const docker = parseDocker(ws);
    if (docker) {
      if (own) return away((x) => dockerInside(docker, x), `the container's workspace folder (${docker.root})`);
      const p = args?.path || '.';
      if ((FILE_WRITE_TOOLS.has(toolName) || FILE_READ_TOOLS.has(toolName)) && !dockerInside(docker, p)) {
        return `Sandbox: ${p} is outside the container's workspace folder (${docker.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.`;
      }
      if (toolName === 'apply_patch') {
        for (const m of String(args?.patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)) {
          const fp = (m[1] || m[2] || m[3]).trim();
          if (!dockerInside(docker, fp)) return `Sandbox: ${fp} is outside the container's workspace folder (${docker.root}). This chat uses the Sandbox permission preset, so files there are only read and changed inside it.`;
        }
      }
      return '';
    }
    const root = resolveIn(ws, '.');
    const added = (Array.isArray(ctx.addedFolders) ? ctx.addedFolders : []).map(String);
    const check = (p, write) => {
      if (!p) return '';
      if (isProtected(p, protectedPatterns())) return `Sandbox: ${p} looks like a secret (keys, passwords, .env). In the Sandbox preset the AI does not read or change such files; tell the user if the task needs it.`;
      const full = resolveIn(ws, String(p));
      if (insideDir(root, full)) return '';
      if (!write && added.some((f) => insideDir(f, full))) return '';
      return `Sandbox: ${full} is outside the working folder (${root}). This chat uses the Sandbox permission preset, so ${write ? 'files are only changed' : 'files are only read'} inside it${write ? '' : ' and in folders the user added to the chat'}. Tell the user if the task needs that file.`;
    };
    if (own) { for (const [list, write] of [[own.read, false], [own.write, true]]) for (const p of list) { const why = toolName === 'ask_secret' ? '' : check(p, write); if (why) return why; } return ''; } // (ask_secret writes only a .env in the folder, and the user reads its name on the card)
    if (FILE_WRITE_TOOLS.has(toolName)) return check(args?.path || args?.folder || '.', true);
    if (FILE_READ_TOOLS.has(toolName)) return check(args?.path || args?.image || '.', false);
    if (toolName === 'create_image' && args?.source) return check(args.source, !args.path); // the drawing it changes or reads
    if (toolName === 'apply_patch') {
      for (const m of String(args?.patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)) {
        const why = check((m[1] || m[2] || m[3]).trim(), true);
        if (why) return why;
      }
    }
    if (toolName === 'batch_tools') for (const c of Array.isArray(args?.calls) ? args.calls : []) { const why = pathPolicy(c?.tool || c?.name || '', c?.args || c?.arguments || {}, ws, ctx); if (why) return why; }
    return '';
  }
  // The Internet policy for the AI's web tools: Off refuses them; Allowlist lets the listed sites through and asks
  // about the rest (the page asks; a call that was not approved is answered with needsConfirmation).
  function webPolicy(toolName, args, ws, ctx = {}) {
    const address = addressOf(toolName, args); // http_request, and create_pdf of a web page
    if (!address && !['web_fetch', 'web_interact', 'web_search', 'find_images', 'check_packages'].includes(toolName)) return null;
    if (address && harmlessRequest({ url: address })) return null; // the project's own server on this PC
    const pol = policyFor(ws, ctx.preset);
    if (toolName === 'find_images' && pol.internetAccess === 'allowlist' && !ctx.confirmed) return { ask: 'Pictures are downloaded from the sites they are on, which are not on the allowlisted domains.' };
    if (pol.internetAccess === 'off' || (live.settings.webSearch === false && ['web_search', 'find_images'].includes(toolName))) return { refuse: 'The internet is turned off for this chat (Settings → Permissions → Internet / Browser Policy), so web tools do not run. Tell the user.' };
    const urls = toolName === 'web_interact' ? [args?.action === 'wait' ? '' : args?.url] : toolName === 'web_fetch' ? urlsOf(args) : [toolName === 'check_packages' ? 'https://api.osv.dev' : address];
    if (pol.internetAccess === 'allowlist' && !ctx.confirmed) for (const url of urls.filter(Boolean)) {
      let host = '';
      try { host = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase(); } catch { /* checked below */ }
      if (!host || !hostMatchesAllowlist(host, pol.allowlistDomains)) return { ask: `${host || url} is not on the allowlisted domains.` };
    }
    return null;
  }
  // All of them for one call, the app's tool route and the CLI alike: { refuse } (never runs), { ask } (only with the
  // user's OK), or null. Permission rules (Settings → Permissions → Rules) come first.
  function toolLimits(toolName, args, ws, limits = {}) {
    // A benchmark runs commands, asks a website or opens a program: each is held to the rules of what it is.
    if (toolName === 'benchmark') { let ask = null; for (const c of benchCalls(args)) { const l = c.name === 'paid' ? null : toolLimits(c.name, c.args, ws, limits); if (l?.refuse) return l; ask ||= l; } const own = ruleFor(toolName, args, ws); if (own?.decision === 'deny') return { refuse: `Blocked by the permission rule ${own.rule} (Settings → Permissions → Rules), so it never runs, even when approved. Tell the user.` }; return ask || (own?.decision === 'ask' && !limits.confirmed ? { ask: `The permission rule ${own.rule} says to ask the user first.` } : null); }
    const isCommand = toolName === 'run_command' || (toolName === 'manage_task' && args?.action === 'start') || (toolName === 'monitor' && args?.command);
    if (ws && trustStore.isRestricted(ws, live.settings) && (isCommand || FILE_WRITE_TOOLS.has(toolName) || toolName === 'apply_patch' || changesFiles(toolName, args))) {
      return { refuse: 'Restricted mode: this project folder is open read-only. Trust the folder to allow edits and commands.' };
    }
    const found = ruleFor(toolName, args, ws);
    const rule = found?.decision === 'deny' ? found : fileDenied(rulesFor(ws), toolName, args, ws && !isRemote(ws) && !isWsl(ws) && !isDocker(ws) ? resolveIn(ws, '.') : '') || found;
    if (rule?.decision === 'deny') return { refuse: `Blocked by the permission rule ${rule.rule} (Settings → Permissions → Rules), so it never runs, even when approved. Tell the user.` };
    const hard = (isCommand ? commandPolicy(args?.command, ws, limits) : '') || pathPolicy(toolName, args, ws, limits);
    if (hard) return { refuse: hard };
    const web = webPolicy(toolName, args, ws, limits);
    if (web?.refuse) return { refuse: web.refuse };
    if (web?.ask) return { ask: `${web.ask} The user has to allow it first.` };
    if (rule?.decision === 'ask' && !limits.confirmed) return { ask: `The permission rule ${rule.rule} says to ask the user first.` };
    return null;
  }

  // Addresses the AI's web tools never open, whatever the policy: Comedy Harness's own server (its API runs commands
  // and holds the chats) and link-local or cloud-metadata addresses. Local servers the agent started itself
  // (localhost:3000…) still open, and so does the read-only preview server.
  function blockedAddress(rawUrl) {
    let u; try { u = new URL(rawUrl); } catch { return ''; }
    const host = normalizeHost(u.hostname);
    const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
    if (isLoopbackHost(host) && port === live.PORT) return `${u.host} is Comedy Harness itself: its own address is never opened by the AI's web tools. To check a page you built, use the address its server printed, or the preview address.`;
    if (/^169\.254\./.test(host) || /^fe[89ab][0-9a-f]:/i.test(host) || host === 'fd00:ec2::254' || host === 'metadata.google.internal' || host === 'metadata.goog' || host === '100.100.100.200') return `${u.host} is a link-local or cloud-metadata address, which the AI's web tools never open.`;
    return '';
  }

  return {
    blockedAddress, deniedBy, localRules, managedPolicy, PERMISSION_PRESETS, policyFor, readJsonCached, rulesFor,
    sandboxCommandProblem, toolLimits, webPolicy,
  };
}
