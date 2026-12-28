// Which commands run in the sandbox, with what environment, and its test, moved out of server.js.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { PROTECTED_DEFAULT, SANDBOX_NET_USER, SANDBOX_USER, buildSandboxHelper, revokeFolder, sandboxStatus, verifyFolderAclClean, wrapCommand } from './sandbox.js';
import { unseal } from './secrets.js';
import { isDocker } from './docker.js';
import { defaultSshPool, isRemote, parseRemote } from './remote.js';
import { isWsl } from './wsl.js';
import { asText } from './cmdoutput.js';

export function createSandboxing({
  DATA, deniedBy, killProcessTree, policyFor, resolveIn, sandboxCommandProblem, live,
}) {
  // The operating system's sandbox around a Sandbox-preset command, when it is on (Settings → Permissions). Never a
  // quiet fallback: when it is on but not ready here, the command is refused with what to do.
  const protectedPatterns = () => [...PROTECTED_DEFAULT, ...(Array.isArray(live.settings.protectedFiles) ? live.settings.protectedFiles.map(String) : [])];
  const shouldUseNetProxy = (pol) => {
    if (!pol || pol.internetAccess === 'on') return false;
    // On macOS/Linux with OS sandbox on and Internet Off, the OS blocks loopback too; don't point at an unreachable proxy.
    if (live.settings.osSandbox && process.platform !== 'win32' && pol.internetAccess === 'off') return false;
    return true;
  };
  async function osSandboxed(cmd, args, cwd, ws, sandboxed, extraEnv = null, { noNetwork = false, internetAccess = '', preset } = {}) {
    if (!sandboxed || !live.settings.osSandbox) return { cmd, args };
    const st = sandboxStatus(DATA);
    if (!st.ready) {
      if (process.platform === 'win32' && st.installed && !st.helperReady) {
        throw new Error('The operating system sandbox is on, but .NET Framework 4 csc.exe was not found on this PC to build the sandbox helper. Turn the OS sandbox off in Settings → Permissions.');
      }
      throw new Error(process.platform === 'win32' ? 'The operating system sandbox is on, but the Windows sandbox users are not set up yet: the user can set them up in Settings → Permissions (asks for administrator rights once), or turn the OS sandbox off there.' : `The operating system sandbox is on, but ${st.kind} is not installed on this computer. The user can install it or turn the OS sandbox off in Settings → Permissions.`);
    }
    const effectiveMode = noNetwork ? 'off' : (internetAccess || policyFor(ws, preset).internetAccess);
    let principal = SANDBOX_USER;
    let password = '';
    let helper = '';
    if (process.platform === 'win32') {
      helper = await buildSandboxHelper();
      let j = null; try { j = JSON.parse(fs.readFileSync(path.join(DATA, 'sandbox', 'sandbox.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { j = null; }
      let sealedPw = '';
      if (effectiveMode === 'on') {
        if (st.hasNetUser && j?.netPassword) {
          principal = SANDBOX_NET_USER;
          sealedPw = j.netPassword;
        } else if (!st.firewallRule) {
          // Legacy pre-firewall ComedySandbox install: ComedySandbox still has outbound access until upgraded.
          principal = SANDBOX_USER;
          sealedPw = j?.password || '';
        } else {
          throw new Error('The Windows sandbox blocks outbound traffic for ComedySandbox, and the Internet On user (ComedySandboxNet) is not set up yet. Press Set Up Again in Settings → Permissions (or run `comedy sandbox install`).');
        }
      } else {
        principal = SANDBOX_USER;
        sealedPw = j?.password || '';
      }
      [password] = sealedPw ? await unseal([sealedPw]) : [''];
      if (!password) throw new Error('The sandbox user\'s password cannot be read by this Windows user. Set the sandbox up again in Settings → Permissions.');
    }
    // PowerShell, as the sandbox user, cannot take the project as its location by its own path (it checks the folders
    // above it, which are the user's own and closed to it) and falls back to C:\. A drive rooted at the project works:
    // relative paths, cmdlets and the programs it starts then run in the project.
    const ci = args.findIndex((x) => /^-c(ommand)?$/i.test(x));
    if (process.platform === 'win32' && /^(powershell|pwsh)(\.exe)?$/i.test(path.basename(cmd)) && ci >= 0 && ci + 1 < args.length) {
      args = [...args];
      args[ci + 1] = `New-PSDrive -Name ComedyWork -PSProvider FileSystem -Root '${String(cwd).replace(/['\u2018-\u201b]/g, '$&$&')}' | Out-Null; Set-Location ComedyWork:\\; ${args[ci + 1]}`;
    }
    const wrapped = wrapCommand({ data: DATA, root: resolveIn(ws, '.'), cwd, cmd, args, user: principal, password, helper, noNetwork: effectiveMode === 'off', patterns: protectedPatterns(), env: extraEnv });
    if (wrapped?.error) throw new Error(wrapped.error);
    return wrapped;
  }
  // The OS sandbox's own check: reading the home folder fails, reading the project's .env fails,
  // fetching http://example.com with Internet Off fails at the OS layer, and folder ACLs are clean afterwards.
  // It runs in a throwaway project folder of its own (a .env inside), so the user's real project never gets a test .env
  // and the folder grants of commands already running there are left alone.
  async function sandboxSelfTest() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sandbox-test-'));
    const probe = path.join(os.homedir(), `.comedy-sandbox-probe-${crypto.randomBytes(4).toString('hex')}.txt`);
    const envFile = path.join(root, '.env');
    const ws = root;
    fs.writeFileSync(probe, 'private');
    fs.writeFileSync(envFile, 'COMEDY_SANDBOX_PROBE=secret\n');
    fs.writeFileSync(path.join(root, 'README.txt'), 'Comedy Harness sandbox self-test (deleted when the test ends).\n');
    try {
      const isWin = process.platform === 'win32';
      const qPs = (s) => String(s).replace(/['\u2018-\u201b]/g, '$&$&');
      const command = isWin
        ? [
            'whoami',
            `if (Test-Path -LiteralPath '${qPs(probe)}') { try { Get-Content -LiteralPath '${qPs(probe)}' -ErrorAction Stop | Out-Null; 'READ-HOME' } catch { 'NO-HOME' } } else { 'NO-HOME' }`,
            `try { Get-Content -LiteralPath '${qPs(envFile)}' -ErrorAction Stop | Out-Null; 'READ-ENV' } catch { 'NO-ENV' }`,
            "try { $r = [Net.WebRequest]::Create('http://example.com'); $r.Proxy = $null; $r.Timeout = 5000; $resp = $r.GetResponse(); $resp.Close(); 'READ-NET' } catch { 'NO-NET' }",
          ].join('; ')
        : [
            'whoami',
            `cat '${probe.replace(/'/g, "'\\''")}' >/dev/null 2>&1 && echo READ-HOME || echo NO-HOME`,
            `cat '${envFile.replace(/'/g, "'\\''")}' >/dev/null 2>&1 && echo READ-ENV || echo NO-ENV`,
            `(curl --noproxy '*' -sS --max-time 5 http://example.com >/dev/null 2>&1 && echo READ-NET) || echo NO-NET`,
          ].join('; ');
      // Straight through the OS sandbox with Internet Off and no proxy env (verifies OS-layer blocking directly).
      const [cmd, args] = isWin ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command]] : ['bash', ['-c', command]];
      const prev = live.settings.osSandbox; live.settings.osSandbox = true;
      let wrapped;
      try { wrapped = await osSandboxed(cmd, args, root, ws, true, null, { noNetwork: true }); }
      finally { live.settings.osSandbox = prev; }
      const env = { ...sandboxEnv(), ...(wrapped.env || {}) };
      for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete env[k];
      const text = await new Promise((resolve) => {
        const child = startSandboxed(spawn(wrapped.cmd, wrapped.args, { cwd: root, windowsHide: true, env }), wrapped);
        let out = '';
        asText(child);
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { out += d; });
        const t = setTimeout(() => killProcessTree(child), 60000);
        child.on('close', () => { clearTimeout(t); resolve(out); });
        child.on('error', (e) => { clearTimeout(t); resolve(e.message); });
      });
      let aclCheck = { clean: true, findings: [] };
      if (isWin) {
        revokeFolder(DATA, root);
        aclCheck = verifyFolderAclClean(root, { extraPaths: [envFile] });
      }
      const homeOk = /NO-HOME/.test(text) && !/READ-HOME/.test(text);
      const envOk = /NO-ENV/.test(text) && !/READ-ENV/.test(text);
      const netOk = /NO-NET/.test(text) && !/READ-NET/.test(text);
      const aclOk = aclCheck.clean;
      return {
        ok: homeOk && envOk && netOk && aclOk,
        checks: {
          home: { ok: homeOk, detail: homeOk ? 'Blocked reading a file in your home folder.' : 'Could read a file in your home folder.' },
          protectedFile: { ok: envOk, detail: envOk ? 'Blocked reading the project .env file.' : 'Could read the project .env file.' },
          network: { ok: netOk, detail: netOk ? 'Blocked fetching http://example.com at the OS layer (Internet Off).' : 'Could reach http://example.com with Internet Off.' },
          aclClean: { ok: aclOk, detail: aclOk ? 'Folder ACLs are clean after the test.' : `Leftover ACL entries: ${aclCheck.findings.join('; ')}` },
        },
        output: text.slice(0, 2000),
      };
    } catch (e) {
      if (process.platform === 'win32') { try { revokeFolder(DATA, root); } catch { /* ignore */ } }
      return { ok: false, output: e.message };
    } finally {
      fs.rmSync(probe, { force: true });
      try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the next test makes its own */ }
    }
  }
  const startSandboxed = (child, wrapped) => {
    child.startedAt = Date.now(); child.once?.('exit', () => { child.endedAt = Date.now(); }); // (lib/tasks.js killProcessTree: one that is stopped while it starts)
    if (wrapped?.osSandbox) child.osSandbox = true;
    if (wrapped?.input) { child.stdin.on('error', () => {}); child.stdin.write(wrapped.input); }
    return child;
  };
  // The environment a sandboxed command gets: Comedy Harness's own variables and anything that looks like a key,
  // token, password or sign-in are left out.
  const SECRET_ENV = /(^COMEDY_|API_?KEY|_KEY$|^KEY$|TOKEN|SECRET|PASSW|CREDENTIAL|_AUTH|^AUTH|COOKIE|PRIVATE|SESSION_?ID|SSH_AUTH_SOCK|^AWS_|^AZURE_|^GOOGLE_APPLICATION|^GH_|^GITHUB_|^NPM_CONFIG__?AUTH|^OPENAI|^ANTHROPIC|^GEMINI|^DEEPSEEK|^OPENROUTER|^HF_|^HUGGING)/i;
  function sandboxEnv() {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) if (!SECRET_ENV.test(k)) env[k] = v;
    env.COMEDY_SANDBOX = '1';
    return env;
  }
  // The command limits for run_command and manage_task: the denylist always, the Sandbox rules in that preset.
  function commandPolicy(command, ws, ctx = {}) {
    const pol = policyFor(ws, ctx.preset);
    const denied = deniedBy(command, pol.denylistCommands);
    if (denied) return `Blocked: this command matches "${denied}" on the command denylist (Settings → Permissions), so it never runs, even when approved.`;
    if (pol.preset === 'sandbox') {
      if (isDocker(ws)) return ''; // the container itself isolates commands (with --network none / :ro when configured)
      if (isRemote(ws) && live.settings.sshPersistent !== false) {
        const rr = parseRemote(ws);
        const live = rr && defaultSshPool.peek(rr);
        if (live?.capabilities?.bwrap) return ''; // remote worker enforces bwrap sandbox inside project root
      }
      return (isRemote(ws) || isWsl(ws)) ? 'Sandbox: a command on a remote SSH/WSL environment cannot be kept inside its folder, so commands do not run there in the Sandbox preset. The user can pick the Workspace preset for this chat.' : sandboxCommandProblem(command, ws);
    }
    return '';
  }

  return { protectedPatterns, commandPolicy, shouldUseNetProxy, osSandboxed, sandboxEnv, startSandboxed, sandboxSelfTest };
}
