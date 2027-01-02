// Subcommands of the terminal that do one thing and end (comedy env, pr, trust, models, mcp …), moved out of cli.js.
import readline from 'node:readline';
import { listBg, bgLog, stopBg, removeBg, respawnBg, followBg } from '../bgagents.js';
import { setupBridge, removeBridge, bridgeInfo } from '../userbrowser.js';
import { allBrowsers, showExtensionsPage } from '../extensionspage.js';
import { sandboxStatus, installSandbox, uninstallSandbox, cleanupSandboxGrants, buildSandboxHelper } from '../sandbox.js';
import { runSpecs, reportText as e2eReport, listSpecs } from '../e2e.js';
import { systemNode } from '../lsp.js';
import { rtkStatus } from '../rtk.js';
import { codegraphStatus, codegraphIndex } from '../codegraph.js';
import { discoverEnvironments, testEnvironment } from '../environments.js';
import { providerDisplayName } from '../../public/providers.js';
import { writeCiWorkflow } from '../forge.js';
import { parseRemote } from '../remote.js';
import { parseWsl } from '../wsl.js';
import fs from 'node:fs';
import path from 'node:path';
import { theme as C } from '../cli-ui.js';
import { crashLog, exportAll, importAll, storage } from './data.js';
import { managePrompts } from './prompts.js';
import { ownToolsCommand } from './owntools.js';
import { BENCH_HELP, readBenchWords } from '../../public/benchtool.js';
import { SERVER_WORDS } from './servers.js';

export function createSubcommands({
  askOn, CLI_FILE, cliAgo, cliFmtBytes, cliManageOllama, cliReaLook, cliSkillDoctor, mcpServe, normalizePerm,
  rawArgs, realStdout, srv, askTextOn,
}) {
  return async function runSubcommand(cmd, opts, workspace) {
    // Questions of the commands below. A password isn't shown while it is typed.
    const asking = async (run) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); try { return await run(askOn(rl), (q) => askTextOn(rl, { pipe: true })(q, null, { silent: true, pipe: true })); } finally { rl.close(); } };
    if (['export-all', 'import-all', 'storage', 'crash-log'].includes(cmd)) {
      try {
        const o = { only: opts.only, keys: !!opts.keys, yes: !!opts.yes, vault: opts.vault, vaultTo: opts.vaultTo };
        if (cmd === 'crash-log') crashLog(srv);
        else await asking((ask, askSecret) => (cmd === 'export-all' ? exportAll : cmd === 'import-all' ? importAll : storage)(srv, opts.rest, { ...o, ask, askSecret }));
        process.exit(0);
      } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); process.exit(1); }
    }
    if (cmd === 'prompts') { // your own "/" commands
      try { await asking((ask) => managePrompts(srv, opts.rest, { ask, yes: !!opts.yes })); process.exit(0); } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); process.exit(1); }
    }
    // comedy projects [add <folder> [name] | show <name> | set <name> <what> <new> | rename <name> <new name> | remove <name>], as
    // in the app's sidebar and its Project Settings.
    if (cmd === 'projects' && opts.rest.length) {
      const [sub, ...rest] = opts.rest; const list = await srv.callApi('GET', '/api/projects');
      const isRemoteUri = (s) => /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(s || ''));
      const find = (n) => {
        const q = String(n || ''); const qLow = q.toLowerCase(); const qAbs = q && !isRemoteUri(q) ? path.resolve(q) : '';
        return list.find((p) => p.name.toLowerCase() === qLow || p.id === q || (p.path && (isRemoteUri(p.path) ? p.path === q : !!qAbs && path.resolve(p.path) === qAbs)));
      };
      try {
        if (sub === 'add' && rest[0]) { const target = isRemoteUri(rest[0]) ? rest[0] : path.resolve(rest[0]); const p = await srv.callApi('POST', '/api/projects', { path: target, name: rest.slice(1).join(' ') }); console.log(`Added ${p.name}  ${C.dim}${p.path}${C.reset}`); process.exit(0); }
        if ((sub === 'show' || sub === 'set') && rest[0]) {
          const p = find(rest[0]); if (!p) throw new Error(`There is no project “${rest[0]}”. comedy projects lists them.`);
          const FIELDS = { folder: 'path', checkout: 'checkoutMode', command: 'startupCommand', rules: 'rules', vault: 'vault' };
          if (sub === 'show') { console.log(`${C.bold}${p.name}${C.reset}`); for (const [k, f] of Object.entries(FIELDS)) console.log(`  ${C.accentSoft}${k.padEnd(10)}${C.reset}${p[f] || (k === 'checkout' ? 'local' : 'none')}`); process.exit(0); }
          const [, what = '', ...more] = rest; const said = more.join(' ').trim(); const v = said === 'none' ? '' : said; const f = FIELDS[what];
          if (!f || !said) throw new Error('Usage: comedy projects set <name> folder|checkout|command|rules|vault <new, or none>');
          if (what === 'checkout' && !['local', 'worktree', 'branch'].includes(v)) throw new Error('checkout can be: local, worktree or branch.');
          if ((what === 'folder' && !(v && isRemoteUri(v))) || (what === 'vault' && v)) {
            if (!(v && fs.existsSync(path.resolve(v)) && fs.statSync(path.resolve(v)).isDirectory())) throw new Error(`There is no folder ${v ? path.resolve(v) : '“none”'}.`);
          }
          await srv.callApi('PUT', `/api/projects/${encodeURIComponent(p.id)}`, { [f]: ['folder', 'vault'].includes(what) && v ? (what === 'folder' && isRemoteUri(v) ? v : path.resolve(v)) : v }); console.log(v ? `Changed the ${what} of ${p.name}` : `${p.name} has no ${what} now`); process.exit(0);
        }
        if (['rename', 'remove', 'rm', 'delete'].includes(sub) && rest[0]) {
          const p = find(rest[0]); if (!p) throw new Error(`There is no project “${rest[0]}”. comedy projects lists them.`);
          if (sub === 'rename') { const name = rest.slice(1).join(' ').trim(); if (!name) throw new Error('Usage: comedy projects rename <name> <new name>'); await srv.callApi('PUT', `/api/projects/${encodeURIComponent(p.id)}`, { name }); console.log(`${p.name} → ${name}`); }
          else { await srv.callApi('DELETE', `/api/projects/${encodeURIComponent(p.id)}`); console.log(`Removed ${p.name} from the projects. Its folder and its chats stay.`); }
          process.exit(0);
        }
        throw new Error('Usage: comedy projects [add <folder> [name] | show <name> | set <name> <what> <new> | rename <name> <new name> | remove <name>]');
      } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); process.exit(1); }
    }
    // comedy skills on|off <name>, as the switches in Customizations.
    if (cmd === 'skills' && ['on', 'off'].includes(opts.rest[0])) {
      const name = opts.rest.slice(1).join(' '); const k = srv.discoverCustomizations(workspace).skills.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!k) { console.error(`There is no skill “${name}”. comedy skills lists them.`); process.exit(1); }
      await srv.callApi('POST', '/api/customizations', { action: 'toggle_skill', name: k.name, enabled: opts.rest[0] === 'on', workspace }); console.log(`${k.name} is ${opts.rest[0]}`); process.exit(0);
    }
    if (cmd === 'skills' && opts.rest[0] === 'doctor') { cliSkillDoctor(workspace); return; }
    // Code intelligence (lib/codetools.js): every language server, formatter, CodeGraph and RTK (and the Go, .NET SDK and
    // Java they run on), and installing the missing ones.
    if (cmd === 'lsp') {
      const status = () => srv.codeToolsStatus(srv.DATA, { settingsLsp: srv.settings.lspServers });
      const line = (t) => (t.state === 'ready' ? `${[t.program, t.version].filter(Boolean).join(' ') || 'found'} (${t.where})`
        : t.state === 'needs' ? `needs ${t.needs}` : t.state === 'comes-with' ? `comes with ${t.comesWith}` : t.state === 'failed' ? `installing failed: ${t.error}` : t.state === 'off' ? 'off' : t.state === 'not-needed' ? 'not needed (no server above runs on it)' : 'not on this PC (comedy lsp install)');
      // Go, the .NET SDK and Java come after the rest, under their own heading: they are there for gopls, csharp-ls and jdtls.
      const list = () => { let head = false; for (const t of status().tools) { if (t.group === 'toolchain' && !head) { head = true; console.log('  What They Run On (downloaded only when a server above needs it):'); } console.log(`  ${head ? '  ' : ''}${t.label}: ${line(t)}`); } };
      if (opts.rest[0] === 'install') {
        const missing = status().tools.filter((t) => t.state === 'missing' || t.state === 'failed');
        if (!missing.length) { console.log('Nothing is missing.'); list(); process.exit(0); }
        if (!opts.yes && process.stdin.isTTY) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(`${C.warn}This downloads ${missing.map((t) => t.name).join(', ')} into Comedy Harness’s data folder. Continue? (y/N): ${C.reset}`); rl.close(); if (!ok) process.exit(0); }
        console.log('Installing…');
        const r = await srv.ensureCodeTools(srv.DATA, { settingsLsp: srv.settings.lspServers });
        for (const x of r.results) console.log(`  ${x.name}: ${x.ok ? `installed ${x.version || ''}`.trim() : `failed: ${x.error}`}`);
        process.exit(r.ok ? 0 : 1);
      }
      list();
      if (!status().node) console.log('  Language servers need Node.js on this PC.');
      process.exit(0);
    }
    if (cmd === 'rtk') {
      const sub = String(opts.rest[0] || '').toLowerCase();
      if (sub === 'on' || sub === 'off') {
        (srv.settings.customizations ||= {}).rtk = { enabled: sub === 'on' };
        await srv.saveSettings();
      } else if (sub && sub !== 'status') { console.log('Usage: comedy rtk [on|off]'); process.exit(2); }
      const st = rtkStatus();
      const on = srv.settings.customizations?.rtk?.enabled !== false;
      console.log(`RTK (Rust Token Killer): ${on ? 'on' : 'off'}${st.found ? ` · ${st.version || 'installed'}` : ' · not installed, so commands run unchanged'}`);
      if (on && st.found) console.log('  Commands that RTK knows run with their output compressed before the AI reads it.');
      process.exit(0);
    }
    if (cmd === 'codegraph') {
      const sub = String(opts.rest[0] || '').toLowerCase();
      if (sub && !['index', 'rebuild', 'status'].includes(sub)) { console.log('Usage: comedy codegraph [index|rebuild]'); process.exit(2); }
      const show = (st) => {
        console.log(`CodeGraph: ${st.found ? `installed${st.version ? ` (${st.version})` : ''}` : 'not installed'}`);
        if (!st.project) { console.log('  No project folder here'); return; }
        const p = st.project;
        console.log(`  ${p.root}: ${p.indexed ? `indexed · ${p.files} files, ${p.nodes} nodes${p.languages.length ? ` · ${p.languages.join(', ')}` : ''}` : 'not indexed (comedy codegraph index)'}`);
        if (p.indexed && p.pending) console.log(`  ${p.pending} changed file${p.pending === 1 ? '' : 's'} since the last index.`);
        if (p.indexed && p.reindexRecommended) console.log('  An older CodeGraph made this index: rebuild it with comedy codegraph rebuild.');
      };
      try {
        if (sub === 'index' || sub === 'rebuild') { console.log(`${sub === 'rebuild' ? 'Rebuilding' : 'Indexing'} ${workspace} with CodeGraph…`); show(await codegraphIndex(workspace, { rebuild: sub === 'rebuild' })); }
        else show(await codegraphStatus(workspace));
      } catch (e) { console.error(e.code === 'home' ? 'CodeGraph won’t index the home folder or a drive root.' : e.message); process.exit(1); }
      process.exit(0);
    }

    if (cmd === 'env') {
      const sub = String(opts.rest[0] || 'list').toLowerCase();
      if (sub === 'discover') {
        const d = await discoverEnvironments(workspace);
        console.log(`SSH config hosts (${d.sshHosts.length}): ${d.sshHosts.map((h) => h.alias).join(', ') || '(none)'}`);
        console.log(`WSL distros (${d.wsl.distros.length}): ${d.wsl.distros.map((x) => `${x.name} (${x.state})`).join(', ') || d.wsl.error || '(none)'}`);
        if (d.git) console.log(`Git repo: ${d.git.root} (branch: ${d.git.branch}, default: ${d.git.defaultBranch})`);
        process.exit(0);
      }
      if (sub === 'test' && opts.rest[1]) {
        const e = (srv.settings.environments || []).find((x) => x.id === opts.rest[1] || x.name.toLowerCase() === opts.rest[1].toLowerCase());
        if (!e) { console.error(`Environment “${opts.rest[1]}” not found`); process.exit(1); }
        const r = await testEnvironment(e);
        console.log(`${r.ok ? `${C.ok}OK${C.reset}` : `${C.bad}FAILED${C.reset}`}: ${r.message}`);
        process.exit(r.ok ? 0 : 1);
      }
      // comedy env add <name> <folder | ssh://user@host/path | wsl://distro/path>, remove <name>, default <name|none>
      if (['add', 'remove', 'rm', 'default'].includes(sub)) {
        try {
          const [, name = '', place = ''] = opts.rest; const all = srv.settings.environments || []; const it = all.find((x) => x.id === name || x.name.toLowerCase() === name.toLowerCase());
          if (sub === 'add') {
            if (!name || !place) throw new Error('Usage: comedy env add <name> <folder | ssh://user@host/path | wsl://distro/path>'); if (it) throw new Error(`There is an environment “${it.name}” already.`);
            const far = parseRemote(place); const linux = parseWsl(place); const folder = far || linux ? '' : path.resolve(place);
            if (folder) { let isDir = false; try { isDir = fs.statSync(folder).isDirectory(); } catch { /* missing */ } if (!isDir) throw new Error(`There is no folder ${folder}.`); }
            const r = await srv.callApi('POST', '/api/environments', { name, ...(far ? { type: 'ssh', workspace: place, ssh: { host: far.host, user: far.user, port: far.port, remotePath: far.root } } : linux ? { type: 'wsl', workspace: place, wsl: { distro: linux.distro, remotePath: linux.root } } : { type: 'local', workspace: folder }) });
            console.log(`Added ${r.environment.name} (${r.environment.type}): ${r.environment.workspace}. Try it with: comedy env test ${/\s/.test(name) ? `"${name}"` : name}`); process.exit(0);
          }
          if (sub === 'default' && (!name || name === 'none')) { await srv.callApi('POST', '/api/environments/default', { id: '' }); console.log('No default environment now'); process.exit(0); }
          if (!it) throw new Error(`There is no environment “${name}”. comedy env lists them.`);
          if (sub === 'default') { await srv.callApi('POST', '/api/environments/default', { id: it.id }); console.log(`${it.name} is the default environment now`); }
          else { await srv.callApi('DELETE', `/api/environments/${encodeURIComponent(it.id)}`); console.log(`Removed ${it.name}. Its folder stays.`); }
          process.exit(0);
        } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); process.exit(1); }
      }
      const list = (srv.settings.environments || []).filter((e) => !e.archived);
      if (!list.length) console.log('No saved environments yet. comedy env discover finds SSH hosts and WSL, comedy env add <name> <place> saves one.');
      for (const e of list) console.log(`  ${e.id}  [${e.type}]  ${e.name}${srv.settings.defaultEnvironmentId === e.id ? ' (default)' : ''}  ->  ${e.workspace}`);
      process.exit(0);
    }
    if (cmd === 'pr') {
      const sub = opts.rest[0] || 'list';
      try {
        const out = /^\d+$/.test(sub)
          ? await srv.tools.github_prs({ action: 'get', number: Number(sub) }, workspace)
          : sub === 'status'
            ? await srv.tools.github_prs({ action: 'status' }, workspace)
            : await srv.tools.github_prs({ action: 'list', state: ['open', 'closed', 'all'].includes(sub) ? sub : 'open' }, workspace);
        console.log(typeof out === 'string' ? out : out?.text || JSON.stringify(out, null, 2));
      } catch (e) { console.error(e.message); process.exit(1); }
      process.exit(0);
    }
    if (cmd === 'ci-init') {
      try {
        const r = await writeCiWorkflow(workspace, {
          dryRun: !!opts.dryRun,
          force: !!opts.force,
          outPath: opts.out || '.github/workflows/comedy.yml',
          trigger: opts.trigger || '/comedy',
          model: opts.model || '',
          perm: opts.perm || 'workspace',
          maxTurns: opts.maxTurns || 20,
        });
        if (r.dryRun) {
          console.log(`# Dry run, would write ${r.relPath}:\n`);
          process.stdout.write(r.content);
        } else {
          console.log(`Wrote ${r.relPath} (${r.path}).`);
          console.log('Add an AI provider secret (e.g. ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY) in repository Secrets, then mention /comedy on an issue or PR.');
        }
        process.exit(0);
      } catch (e) { console.error(e.message); process.exit(1); }
    }
    if (cmd === 'test') {
      const root = path.resolve(opts.dir || process.cwd()); // the folder you are in (or --dir)
      const pick = opts.rest.find((a) => !a.startsWith('--'));
      const at = (k) => { const i = rawArgs.indexOf(k); return i >= 0 ? rawArgs[i + 1] || '' : ''; };
      let files = listSpecs(root);
      if (pick) files = files.filter((f) => path.basename(f).toLowerCase().replace(/\.test\.md$/, '') === pick.toLowerCase().replace(/\.test\.md$/, ''));
      if (!files.length) { console.log(pick ? `No spec “${pick}” in ${path.join(root, '.comedy', 'tests')}` : `No specs in ${path.join(root, '.comedy', 'tests')} (name.test.md).`); process.exit(1); }
      try {
        const run = await runSpecs(files, { base: opts.base || at('--base'), headed: !!opts.headed || rawArgs.includes('--headed'), onStep: (t, s, ok) => process.stdout.write(ok ? `${C.ok}.${C.reset}` : `${C.bad}x${C.reset}`) });
        console.log(`\n${e2eReport(run, (f) => path.relative(root, f))}`);
        process.exit(run.results.flatMap((r) => r.tests).every((t) => t.ok) ? 0 : 1);
      } catch (e) { console.error(e.message); process.exit(1); }
    }
    if (cmd === 'sandbox') {
      const sub = opts.rest[0] || 'status';
      if (sub === 'install' || sub === 'uninstall') {
        if (process.platform !== 'win32') { console.log('Only Windows needs this step (Linux uses bubblewrap, macOS sandbox-exec).'); process.exit(0); }
        console.log('Windows asks for administrator rights now (its UAC prompt)…');
        const log = sub === 'install' ? await installSandbox(srv.DATA) : await uninstallSandbox(srv.DATA);
        if (sub === 'install' && log === 'ok') { await buildSandboxHelper().catch(() => {}); }
        if (sub === 'uninstall' || log === 'ok') { srv.settings.osSandbox = sub === 'install'; await srv.saveSettings(); } // set up = switched on
        console.log(log === 'ok'
          ? 'The Windows sandbox is ready and switched on for the Sandbox preset (Settings → Permissions turns it off). Outbound network access is blocked at the Windows Firewall layer when Internet is Off or Allowlist; Internet On runs as ComedySandboxNet. In PowerShell the project shows as the drive ComedyWork:\\.'
          : log === 'removed' ? 'Removed.' : log === 'cancelled' ? 'Cancelled' : `It didn’t work: ${log}`);
        process.exit(log === 'ok' || log === 'removed' ? 0 : 1);
      }
      if (sub === 'cleanup') {
        const r = cleanupSandboxGrants(srv.DATA, { forceAll: true });
        if (r.errors.length) { console.error(`Some folders couldn’t be cleaned: ${r.errors.join('; ')}`); process.exit(1); }
        console.log(r.cleaned.length ? `Removed sandbox ACL grants from ${r.cleaned.length} folder${r.cleaned.length === 1 ? '' : 's'}.` : 'No tracked sandbox folder grants to remove.');
        process.exit(0);
      }
      if (sub === 'test') {
        const r = await srv.sandboxSelfTest();
        if (r.checks) {
          for (const [k, v] of Object.entries(r.checks)) {
            console.log(`  ${v.ok ? '✓' : '✗'} ${k}: ${v.detail}`);
          }
        }
        console.log(r.ok ? 'The sandbox works: home folder, .env, and outbound network (Internet Off) are all blocked, and folder ACLs are clean.' : `The check failed:\n${r.output}`);
        process.exit(r.ok ? 0 : 1);
      }
      const st = sandboxStatus(srv.DATA);
      const netLabel = st.network ? 'OS network block active' : (process.platform === 'win32' && st.needsUpgrade ? 'OS firewall rule not set up yet (run comedy sandbox install)' : 'proxy-only network filter');
      console.log(`OS sandbox: ${srv.settings.osSandbox ? 'on' : 'off'} · ${st.kind}: ${st.ready ? `ready (${netLabel})` : process.platform === 'win32' ? 'not set up (comedy sandbox install)' : 'not installed'}${st.trackedGrants ? ` · ${st.trackedGrants} tracked grant(s)` : ''}`);
      process.exit(0);
    }
    if (cmd === 'browser') {
      const sub = opts.rest[0] || 'status';
      if (sub === 'setup') {
        // With a browser's name, like the app's "Set Up in Chrome": that browser opens on its extensions page, too.
        try {
          const browsers = allBrowsers(); const names = browsers.map((b) => b.name).join(', ');
          const want = opts.rest.slice(1).join(' ').trim();
          if (want && !browsers.some((b) => b.name.toLowerCase() === want.toLowerCase())) throw new Error(`${want} wasn’t found on this PC, or it isn’t based on Chromium. ${names ? `Found: ${names}.` : 'Your Browser works in Chrome, Edge, Brave, Opera, Vivaldi and others based on Chromium.'}`);
          const r = setupBridge({ data: srv.DATA, root: srv.ROOT, node: systemNode(), browsers });
          console.log(`Set up for ${r.registered.join(', ')}. Only browsers based on Chromium can use it, not Firefox or Safari.`);
          if (want) console.log(`Opening ${browsers.find((b) => b.name.toLowerCase() === want.toLowerCase()).name}…`); // (a browser's first start can take a while)
          const p = want ? await showExtensionsPage(want, { browsers }) : null;
          console.log(`${p?.shown ? `Now, on the page that opened in ${p.browser}` : `Now, in the browser’s extensions page (${p?.page || 'chrome://extensions or edge://extensions'})`}, turn on Developer mode, click “Load unpacked” and choose:\n  ${r.extensionDir}\nThen restart the browser. The app must be running for the AI to use it.`);
          if (!want && names) console.log(`To open that page from here: comedy browser setup <name> (${names})`);
          process.exit(0);
        }
        catch (e) { console.error(e.message); process.exit(1); }
      }
      if (sub === 'remove') {
        // The running app does it: it is the one the browser is connected to, and it has the settings open.
        let done = false;
        try { const port = JSON.parse(fs.readFileSync(path.join(srv.DATA, 'browser-bridge.json'), 'utf8')).port; done = (await fetch(`http://127.0.0.1:${port}/api/userbrowser/remove`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) })).ok; } catch { /* the app is not running */ }
        if (!done) { srv.settings.userBrowser = false; await srv.saveSettings(); await removeBridge({ data: srv.DATA }); }
        console.log('Removed. Remove the extension in the browser too if it is still there: it goes by itself, at the latest when the browser restarts.'); process.exit(0);
      }
      const info = bridgeInfo({ data: srv.DATA });
      let live = null;
      try { const port = JSON.parse(fs.readFileSync(path.join(srv.DATA, 'browser-bridge.json'), 'utf8')).port; live = await (await fetch(`http://127.0.0.1:${port}/api/userbrowser/status`, { headers: { 'x-comedy': '1' }, signal: AbortSignal.timeout(3000) })).json(); } catch { /* the app is not running */ }
      console.log(info.setup ? `Set up. Extension folder: ${info.extensionDir}` : 'Not set up (comedy browser setup)');
      console.log(live ? (live.connected ? `Connected: ${live.browsers.map((b) => b.browser).join(', ')}` : 'The app is running; no browser is connected.') : 'The app isn’t running (the AI uses your browser through the app).');
      process.exit(0);
    }

    if (cmd === 'trust') {
      const [sub = '', ...rest] = opts.rest;
      const subLow = sub.toLowerCase();
      if (subLow === 'list' || subLow === 'ls') {
        const list = srv.trustStore.list();
        if (!list.length) console.log('No trusted or restricted folders recorded yet.');
        for (const f of list) console.log(`  ${f.state.padEnd(10)} ${f.path}${f.source ? ` ${C.dim}(${f.source})${C.reset}` : ''}`);
        process.exit(0);
      }
      const target = ['status', 'allow', 'trusted', 'session', 'restrict', 'restricted', 'revoke', 'remove', 'untrust'].includes(subLow)
        ? (rest[0] ? path.resolve(rest[0]) : workspace)
        : (sub ? path.resolve(sub) : workspace);
      if (subLow === 'status') {
        const st = srv.getWorkspaceTrust(target);
        console.log(`${st.workspace}: ${st.state}${st.source ? ` (${st.source})` : ''}`);
        if (st.items?.any) {
          const parts = [
            st.items.mcpServers.length && `.mcp.json (${st.items.mcpServers.join(', ')})`,
            st.items.hooks && '.comedy/hooks.json',
            st.items.extensions.length && `extensions (${st.items.extensions.join(', ')})`,
            st.items.skillShellCommands.length && `skill !cmd (${st.items.skillShellCommands.join(', ')})`,
            st.items.launchConfig && '.comedy/launch.json',
            st.items.rules.length && `rules (${st.items.rules.join(', ')})`,
          ].filter(Boolean);
          console.log(`  Project items: ${parts.join(', ')}`);
        }
        process.exit(0);
      }
      const nextState = subLow === 'session' ? 'session'
        : (subLow === 'restrict' || subLow === 'restricted') ? 'restricted'
        : (subLow === 'revoke' || subLow === 'remove' || subLow === 'untrust') ? 'untrusted'
        : 'trusted';
      const r = srv.setWorkspaceTrust(target, nextState);
      console.log(`${r.workspace}: ${r.state}`);
      process.exit(0);
    }

    // comedy models [list | local | pull <name> | delete <name> | unload <name>] [--json]: every model this PC can use
    // now (Ollama's with size and loaded status, then local servers and cloud providers), plus Ollama model management.
    if (cmd === 'models') {
      const sub = String(opts.rest[0] || '').toLowerCase();
      if (['local', 'ollama', 'pull', 'download', 'delete', 'rm', 'remove', 'unload', ...SERVER_WORDS].includes(sub)) {
        const r = await cliManageOllama(opts.rest, { yes: !!opts.yes });
        process.exit(r.ok ? 0 : 1);
      }
      if (sub && sub !== 'list' && sub !== 'ls') {
        console.error('Usage: comedy models [list | local | pull <name> | delete <name> | unload <name> | servers | start <server> | stop <server>] [--json]');
        process.exit(1);
      }
      const cat = await srv.modelCatalog();
      if (opts.format === 'json') realStdout(`${JSON.stringify(cat)}\n`);
      else {
        let last = '';
        for (const m of cat.models) {
          if (m.providerName !== last) { last = m.providerName; console.log(`${C.bold}${last}${C.reset}`); }
          const ref = `${m.provider}:${m.name}`;
          const sizeStr = m.provider === 'ollama' && m.size ? cliFmtBytes(m.size) : '';
          const loadStr = m.provider === 'ollama' ? (m.loaded ? ` · ${C.ok}loaded${C.reset}` : ` · ${C.dim}not loaded${C.reset}`) : '';
          const extra = [m.info, sizeStr].filter(Boolean).join(' · ');
          console.log(`  ${ref === cat.current ? `${C.accent}●${C.reset}` : ' '} ${ref}${m.label && m.label !== m.name ? ` ${C.muted}(${m.label})${C.reset}` : ''}${extra ? ` ${C.muted}${extra}${C.reset}` : ''}${loadStr}`);
        }
        if (!cat.models.length) console.log('No models yet: start Ollama or add a cloud key (comedy keys add <provider>).');
        for (const [p, e] of Object.entries(cat.errors || {})) console.log(`${C.muted}${providerDisplayName(p, srv.PROVIDER_MAP)}: ${e}${C.reset}`);
      }
      process.exit(0);
    }

    if (cmd === 'tools') { // the tools AIs made (lib/cli/owntools.js)
      try { for (const l of await ownToolsCommand(srv.ownTools, opts.rest)) console.log(l); } catch (e) { console.error(e.message); process.exit(1); }
      process.exit(0);
    }
    if (cmd === 'benchmark' || cmd === 'bench') { // how fast is it (lib/benchmark.js)
      const args = readBenchWords(opts.rest, { ...opts.bench, model: opts.model }); if (!args) { console.log(BENCH_HELP); process.exit(0); } console.error(`${C.dim}Measuring…${C.reset}`);
      try { console.log(await srv.tools.benchmark(args, workspace, { sessionId: 'cli', preset: 'all' })); } catch (e) { console.error(e.message); process.exit(1); } process.exit(0);
    }
    if (cmd === 'skills') {
      const cust = srv.discoverCustomizations(workspace);
      console.log(`${C.bold}${C.accent}Markdown Skills (SKILL.md):${C.reset}`);
      for (const s of cust.skills) {
        const tag = s.enabled ? `${C.ok}enabled${C.reset}` : `${C.faint}disabled${C.reset}`;
        console.log(`  ${C.accentSoft}${s.name}${C.reset} [${s.source === 'builtin' ? 'built-in' : s.source}, ${tag}] ${C.muted}${s.description}${C.reset}`);
      }
      console.log(`\n${C.bold}${C.accent}Slash Prompt Skills:${C.reset}`);
      for (const s of cust.promptSkills) {
        console.log(`  ${C.accent}/${s.name}${C.reset}  ${C.muted}${s.description || ''}${C.reset}`);
      }
      return;
    }

    if (cmd === 'fetch') {
      const url = opts.rest[0];
      if (!url) { console.error('Usage: comedy fetch <url>'); process.exit(1); }
      const res = await srv.browserInteract({ action: 'navigate', url }, 'cli');
      console.log(res.text);
      return;
    }

    if (cmd === 'mcp' && opts.rest[0] === 'serve') {
      if (opts.rules?.length) srv.setFlagRules(opts.rules); // --allow / --ask / --deny for this server's calls
      return mcpServe(workspace, opts.yes ? 'all' : normalizePerm(opts.perm));
    }
    if (cmd === 'mcp') { // MCP servers: the list, or connect (start one now; for a project's .mcp.json server, allow it)
      const [sub, ...rest] = opts.rest;
      const name = rest.join(' ').trim();
      if (['connect', 'allow', 'start'].includes(sub) && name) {
        let ok = true;
        if (srv.mcpWouldDownload({ action: 'connect', name }, workspace) && srv.settings.permissions?.askBeforeDownload !== false) {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          ok = await askOn(rl)(`${C.bad}[DOWNLOAD DETECTED] Starting “${name}” may download it the first time. Connect? (y/N): ${C.reset}`);
          rl.close();
        }
        if (ok) { try { console.log((await srv.tools.manage_mcp({ action: 'connect', name }, workspace, { onChunk: (t) => process.stdout.write(t) })).text); } catch (e) { console.error(e.message); process.exitCode = 1; } }
      } else if (['add', 'remove', 'rm', 'on', 'off'].includes(sub)) {
        // comedy mcp add <name> <address or command line>, remove|on|off <name>: the servers of Customizations → MCP. An added
        // one starts with comedy mcp connect (which asks before anything is downloaded), or when a chat needs it.
        try {
          const [who, ...line] = rest; const mine = (srv.settings.customizations?.mcpServers || []).find((x) => x.name.toLowerCase() === String(who || '').toLowerCase());
          if (sub === 'add') {
            const what = (line.length > 1 ? line.map((x) => (/\s/.test(x) ? `"${x}"` : x)) : line).join(' ').trim(); // (a path with a space stays one word)
            if (!who || !what) throw new Error('Usage: comedy mcp add <name> <address or command line>'); if (mine) throw new Error(`There is an MCP server “${mine.name}” already.`);
            await srv.callApi('POST', '/api/customizations', { action: 'save_mcp', name: who, workspace, ...(/^https?:\/\//i.test(what) ? { url: what } : { command: what }) }); console.log(`Added ${who}. Start it now with: comedy mcp connect ${who}`);
          } else {
            if (!mine) throw new Error(`There is no MCP server “${who || ''}” added in Comedy Harness. comedy mcp lists them.`);
            if (sub === 'on' || sub === 'off') { await srv.callApi('POST', '/api/customizations', { action: 'toggle_mcp', name: mine.name, enabled: sub === 'on', workspace }); console.log(`${mine.name} is ${sub}`); }
            else { await srv.tools.manage_mcp({ action: 'remove', name: mine.name }, workspace); console.log(`Removed ${mine.name}`); }
          }
        } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); process.exitCode = 1; }
      } else console.log(await srv.tools.manage_mcp({ action: 'list' }, workspace));
      srv.stopMcp(); srv.stopRea();
      process.exit(process.exitCode || 0);
    }

    if (cmd === 'rea') {
      const file = opts.rest[0];
      if (!file) { console.error('Usage: comedy rea <file>'); process.exit(1); }
      try { console.log(await cliReaLook(file, workspace)); } catch (e) { console.error(e.message); process.exitCode = 1; }
      srv.stopRea(); srv.stopMcp();
      process.exit(process.exitCode || 0);
    }

    // comedy agents …: the background agents (lib/bgagents.js), the same list the app shows.
    if (cmd === 'agents') {
      const [sub = 'list', id = ''] = opts.rest;
      const finish = (wt, message) => srv.finishHelperWorktree({ ...wt, message });
      const self = CLI_FILE;
      try {
        if (sub === 'list' || sub === 'ls') {
          const list = await listBg(srv.DATA, { finish });
          if (!list.length) console.log('No background agents. Start one with: comedy run --bg "<prompt>"');
          for (const r of list) console.log(`${r.id}  ${r.status.padEnd(8)} ${cliAgo(r.started)}  ${r.title}${r.branch ? `  (branch ${r.branch})` : ''}${r.status !== 'running' && r.result ? `\n    ${C.dim}${r.result.split('\n')[0].slice(0, 120)}${C.reset}` : ''}`);
        } else if (sub === 'logs' || sub === 'log') console.log(bgLog(srv.DATA, id, 400) || '(nothing yet)');
        else if (sub === 'attach' || sub === 'follow') { for await (const line of followBg(srv.DATA, id)) console.log(line); }
        else if (sub === 'stop' || sub === 'kill') { stopBg(srv.DATA, id); console.log(`Stopped ${id}`); }
        else if (sub === 'rm' || sub === 'remove') { removeBg(srv.DATA, id); console.log(`Removed ${id}`); }
        else if (sub === 'respawn') { const r = await respawnBg(srv.DATA, id, { cli: self }); console.log(`Started again as ${r.id}`); }
        else console.log('Usage: comedy agents [list | logs <id> | attach <id> | stop <id> | respawn <id> | rm <id>]');
      } catch (e) { console.error(e.message); process.exitCode = 1; }
      srv.stopRea(); srv.stopMcp();
      process.exit(process.exitCode || 0);
    }
    return false;
  };
}
