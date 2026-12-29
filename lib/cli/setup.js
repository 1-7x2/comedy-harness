// comedy upgrade and the setup of the IDEs, moved out of cli.js.
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { theme as C } from '../cli-ui.js';
import { fetchReleaseTags, releaseEnv, releasePullCommand } from '../selfupdate.js';

export function createCliSetup({
  askOn, srv,
}) {
  // comedy upgrade: the terminal's Update button. Says why when there's nothing to do (no newer release, its checks still
  // running or failed, offline, not on main), else asks, then brings the source folder to that release: update.bat pull in
  // this window (Windows), Git and npm install (macOS, Linux). Returns the exit code.
  async function cliUpgrade(opts) {
    const st = await srv.selfUpdateState({ force: true });
    const short = (c) => String(c || '').slice(0, 7);
    const n = st.remote?.behind || 0;
    const commits = n ? ` (${n} new commit${n === 1 ? '' : 's'})` : '';
    const name = st.remote?.tag || 'A newer release';
    if (st.state === 'off') { console.log('The update check is off (Settings → General → Check for Updates).'); return 0; }
    if (st.state === 'current') { console.log(`${C.ok}Up to date${C.reset} ${C.muted}(${short(st.local?.commit)}, GitHub has no newer release)${C.reset}`); return 0; }
    if (st.state === 'pending') { console.log(`${name} is out${commits}, but its checks haven’t all finished${st.checks?.waiting?.length ? ` (${st.checks.waiting.join(', ')})` : ''}. Try again in a few minutes.`); return 0; }
    if (st.state === 'failed') { console.log(`${C.bad}Not updating:${C.reset} ${name} is out${commits}, but a check failed (${(st.checks?.failed || []).join(', ')}).`); return 1; }
    if (st.state === 'diverged') { console.log(`This copy has commits that ${name} doesn’t, and ${name} has new ones too. Merge or rebase by hand.`); return 1; }
    if (st.state !== 'available') { console.log(`Couldn’t check for updates${st.reason === 'offline' ? ': there is no internet connection' : st.error ? `: ${st.error}` : ''}`); return 1; }
    if (st.mode === 'release' && st.plan) {
      const { tag, asset, sumsAsset } = st.plan;
      const mb = asset.size ? `${(asset.size / (1024 * 1024)).toFixed(1)} MB` : 'unknown size';
      console.log(`${C.bold}${C.accent}Release update ready:${C.reset} ${tag} (${short(st.remote?.commit)}), every check green.`);
      console.log(`  Asset: ${asset.name} (${mb}) · Checksums: ${sumsAsset.name}`);
      let ok = !!opts.yes;
      if (!ok) {
        if (!process.stdin.isTTY) { console.log('Run it with --yes to download and verify without asking.'); return 1; }
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        ok = await askOn(rl)(`Download and verify ${asset.name} (${mb}) from GitHub Releases? (y/N): `);
        rl.close();
      }
      if (!ok) { console.log('Not downloaded'); return 0; }
      try {
        const done = await srv.confirmReleaseUpdate({ confirm: true, tag });
        console.log(`${C.ok}Verified SHA-256${C.reset} (${done.sha256.slice(0, 16)}…)`);
        console.log(`Staged release file: ${done.file}`);
        return 0;
      } catch (e) { console.error(`${C.bad}Release update failed:${C.reset} ${e.message}`); return 1; }
    }
    console.log(`${C.bold}${C.accent}Update ready:${C.reset} ${name}${commits}, every check green.${st.remote.url ? ` What's new: ${st.remote.url}` : ''}`);
    if (st.blocker) { console.error(`${C.bad}Can’t update here:${C.reset} ${st.blockerText}`); return 1; }
    let ok = !!opts.yes;
    if (!ok) {
      if (!process.stdin.isTTY) { console.log('Run it with --yes to update without asking.'); return 1; }
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      ok = await askOn(rl)(`Update now? It closes the desktop app, gets ${name}, installs and rebuilds. (y/N): `);
      rl.close();
    }
    if (!ok) { console.log('Not updated'); return 0; }
    const src = st.local.source;
    const r = process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/c', 'update.bat', 'pull'], { cwd: src, stdio: 'inherit', env: { ...process.env, ...releaseEnv(st.remote) } })
      : spawnSync('sh', ['-c', releasePullCommand(st.remote)], { cwd: src, stdio: 'inherit' });
    if (r.status !== 0) return r.status || 1;
    await fetchReleaseTags(src); // (this copy's version is the newest release tag it has)
    if (process.platform !== 'win32') console.log(`Updated. Rebuild the desktop app with npm run package:${process.platform === 'darwin' ? 'mac' : 'linux'}.`);
    else console.log('Updated. Start the CLI again to use the new version.');
    return 0;
  }

  // comedy setup-ide: register Comedy Harness as an ACP agent in every IDE found on this PC (lib/ideconnect.js).
  //   --dry-run     show what would change, write nothing      --uninstall   take it out again
  //   --doctor      list what was found and start the agent once to check it answers
  // A VS Code-family editor needs the ACP Client extension first: that's a download, so it's named and asked.
  async function cliSetupIde(args, opts) {
    const { detectIdes, registerIde, unregisterIde, extensionInstallCommand } = await import('../ideconnect.js');
    const spec = srv.ideAgentSpec();
    if (spec.error) { console.error(spec.error); return 1; }
    const dry = args.includes('--dry-run');
    const remove = args.includes('--uninstall');
    const found = (await detectIdes({ agent: spec })).filter((t) => t.detected);
    if (!found.length) { console.log('No IDE that speaks ACP was found on this PC (Zed, JetBrains, Windsurf, VS Code family, Obsidian, T3 Code).'); return 0; }
    console.log(`${C.muted}Agent: ${spec.command} ${spec.args.join(' ')}${C.reset}`);
    if (args.includes('--doctor')) {
      for (const t of found) console.log(`  ${t.upToDate ? `${C.ok}●${C.reset}` : t.registered ? `${C.warn}●${C.reset}` : `${C.faint}○${C.reset}`} ${t.name}${t.registered ? (t.upToDate ? ' (connected)' : ' (connected to an older path)') : ''}${t.notes ? ` ${C.muted}· ${t.notes}${C.reset}` : ''}`);
      const r = await srv.ideSelfTest();
      console.log(r.ok ? `${C.ok}The agent answers:${C.reset} ${r.agent}, ACP version ${r.protocolVersion}.` : `${C.bad}The agent didn’t answer:${C.reset} ${r.error}`);
      return r.ok ? 0 : 1;
    }
    let failed = 0;
    for (const t of found) {
      if (!remove && t.needsExtension && !t.extensionInstalled) {
        const ext = extensionInstallCommand(t);
        if (!ext || dry) { console.log(`  ${C.faint}○${C.reset} ${t.name}: ${t.notes}`); continue; }
        const rl = !opts.yes && process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
        const ok = opts.yes ? false : rl ? await askOn(rl)(`${t.name} needs the “${t.needsExtension}” extension (a download from its marketplace, about 1 MB). Install it? (y/N): `) : false;
        rl?.close();
        if (!ok) { console.log(`  ${C.faint}○${C.reset} ${t.name}: skipped (needs the ${t.needsExtension} extension)`); continue; }
        const r = spawnSync(ext.command, ext.args, { stdio: 'inherit', shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(ext.command) });
        if (r.status !== 0) { console.log(`  ${C.bad}✗${C.reset} ${t.name}: the extension didn’t install`); failed++; continue; }
      }
      if (!t.configPath) { console.log(`  ${C.faint}○${C.reset} ${t.name}: ${t.notes}`); continue; }
      const r = remove ? await unregisterIde(t, spec, { dryRun: dry }) : await registerIde(t, spec, { dryRun: dry });
      if (!r.ok) failed++;
      console.log(`  ${r.ok ? (r.changed ? `${C.ok}✓${C.reset}` : `${C.faint}·${C.reset}`) : `${C.bad}✗${C.reset}`} ${t.name}: ${r.message}${r.ok && r.changed && !remove && t.notes ? ` ${C.muted}(${t.notes})${C.reset}` : ''}`);
    }
    return failed ? 1 : 0;
  }

  return { cliUpgrade, cliSetupIde };
}
