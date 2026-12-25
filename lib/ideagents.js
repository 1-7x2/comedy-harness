// The connection to code editors: what is written, the test, and connecting by itself, moved out of server.js.
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { sourceRoot } from './selfupdate.js';
import { plainCli } from './setup/commands.js';
import { systemNode } from './lsp.js';
import { agentSpec as ideAgentBase, connectAll as ideConnectAll, detectIdes } from './ideconnect.js';

export function createIdeAgents({
  DATA, ROOT, live,
}) {
  // ---- IDE Connection (ACP, lib/acp.js + lib/ideconnect.js): what an IDE runs to talk to Comedy Harness. System Node
  // with the source folder's cli.js (the packaged app can't run as Node: its RunAsNode fuse is off), and --data so the
  // IDE's chats, settings and keys are this app's.
  function ideAgentSpec() {
    const src = sourceRoot(ROOT) || (!ROOT.includes('app.asar') ? ROOT : '');
    // An installed app has no source folder: its plain copy of the code (lib/setup/commands.js) does the same.
    const cli = src ? path.join(src, 'cli.js') : plainCli(DATA);
    if (!cli || !fs.existsSync(cli)) return { error: 'Connecting IDEs needs Comedy Harness’s source folder (with cli.js) on this PC.' };
    const node = systemNode();
    if (!node) return { error: 'Connecting IDEs needs Node.js on this PC (nodejs.org).' };
    const spec = ideAgentBase({ nodePath: node, cliPath: cli });
    spec.args.push('--data', DATA);
    return spec;
  }
  // Starts the agent the way an IDE would and asks it to initialize (the doctor's check).
  function ideSelfTest(timeout = 15000) {
    const spec = ideAgentSpec();
    if (spec.error) return Promise.resolve({ ok: false, error: spec.error });
    return new Promise((resolve) => {
      let out = ''; let done = false;
      const child = spawn(spec.command, spec.args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '', COMEDY_EMBEDDED: '', COMEDY_PORT: '' } });
      const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { child.stdin.end(); child.kill(); } catch { /* gone */ } resolve(r); };
      const timer = setTimeout(() => finish({ ok: false, error: 'it took longer than 15 seconds' }), timeout);
      child.on('error', (e) => finish({ ok: false, error: e.message }));
      child.on('exit', (code) => finish({ ok: false, error: `it stopped (exit code ${code})` }));
      child.stdout.on('data', (d) => {
        out += d;
        const line = out.split('\n').find((l) => l.includes('"id":1'));
        if (!line) return;
        try {
          const j = JSON.parse(line);
          if (j.error) finish({ ok: false, error: j.error.message });
          else finish({ ok: true, agent: j.result?.agentInfo?.title || 'Comedy Harness', protocolVersion: j.result?.protocolVersion });
        } catch (e) { finish({ ok: false, error: `its answer isn’t ACP (${e.message})` }); }
      });
      child.stdin.on('error', () => { /* it stopped: exit says so */ });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })}\n`);
    });
  }
  async function ideList() {
    const spec = ideAgentSpec();
    const targets = spec.error ? [] : (await detectIdes({ agent: spec })).filter((t) => t.detected);
    return { spec: spec.error ? { error: spec.error } : { command: spec.command, args: spec.args }, targets, autoConnect: live.settings.ideAutoConnect !== false };
  }
  // When the desktop app starts (setting on): every IDE found gets Comedy Harness, or its paths brought up to date.
  // VS Code-family editors without the ACP Client extension are left alone: installing it is a download, asked first.
  async function ideAutoConnect() {
    if (live.settings.ideAutoConnect === false || process.env.COMEDY_IDE_AUTO === '0') return;
    const spec = ideAgentSpec();
    if (spec.error) return;
    try {
      const r = await ideConnectAll(spec);
      const changed = r.filter((x) => x.changed).map((x) => x.name);
      if (changed.length) console.log(`  Connected to ${changed.join(', ')} (ACP).`);
    } catch (e) { console.error(`IDE Connection: ${e.message}`); }
  }

  return { ideList, ideAgentSpec, ideSelfTest, ideAutoConnect };
}
