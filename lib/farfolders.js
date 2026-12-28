// Folders that are not on this PC itself, moved out of server.js: SSH, WSL and containers.
import path from 'node:path';
import { secretEnv, chatOf, secretEnvWsl } from './chatsecrets.js';
import { planEdit } from './edit.js';
import { observe, freshness, markCreated, unseen } from './guard.js';
import { systemNode } from './lsp.js';
import { createAskpass, isRemote, REMOTE_TOOLS, parseRemote, sshRun, defaultSshPool, remoteTools } from './remote.js';
import { isWsl, WSL_TOOLS, parseWsl, wslRun, wslTools } from './wsl.js';
import { isDocker, DOCKER_TOOLS, parseDocker, safeContainerEnv, dockerRun, dockerTools } from './docker.js';
import { findEnvironmentForWorkspace } from './environments.js';

export function createFarFolders({ clip, DATA, elicitations, mayPull = null, newId, policyFor, recordCommand, ROOT, live }) {
  // SSH projects (lib/remote.js): ssh's questions (a password, a passphrase, trusting a new host) are asked like an
  // MCP server's question (the app's form, the CLI's prompt); the answer goes to ssh only.
  const sshAskpass = createAskpass({
    dir: path.join(DATA, 'ssh'), node: systemNode(), helper: path.join(ROOT, 'lib', 'sshaskpass.mjs'),
    ask: (prompt) => new Promise((resolve) => {
      const id = newId();
      const yesNo = /\(yes\/no/i.test(prompt);
      const answer = yesNo ? { type: 'string', title: 'Answer', enum: ['yes', 'no'] } : { type: 'string', title: 'Answer', format: 'password' };
      elicitations.set(id, { id, server: 'SSH', workspace: '', message: prompt, schema: { type: 'object', properties: { answer }, required: ['answer'] }, mode: 'form', url: '', at: Date.now(), resolve: (r) => resolve(r?.action === 'accept' ? String(r.content?.answer ?? '') : null) });
      setTimeout(() => { const e = elicitations.get(id); if (e) { elicitations.delete(id); resolve(null); } }, 5 * 60000);
    }),
  });
  // A tool as the CLI runs it: on an SSH, WSL, or Docker/DevContainer project, the environment's own tool.
  function envToolFor(name, ws, ctx) {
    const f = envToolOf(name, ws, ctx);
    return f && name === 'run_command' ? (a, c) => recordCommand((args, _ws, ctx2) => f(args, ctx2))(a, ws, c) : f; // (on the list of what ran, like a command here)
  }
  function envToolOf(name, ws, ctx) {
    const sandboxed = ctx?.preset === 'sandbox';
    if (isRemote(ws) && REMOTE_TOOLS.has(name)) return remoteFor(ws, sandboxed, secretEnv(chatOf(ctx)))?.[name] || null;
    if (isWsl(ws) && WSL_TOOLS.has(name)) return wslFor(ws, sandboxed, secretEnvWsl(chatOf(ctx)))?.[name] || null;
    if (isDocker(ws) && DOCKER_TOOLS.has(name)) return dockerFor(ws, sandboxed, ctx)?.[name] || null;
    return null;
  }

  // secrets: what the user typed for this chat (ask_secret); its commands get them, in a container never.
  function remoteFor(ws, sandboxed = false, secrets = {}) {
    const r = parseRemote(ws);
    if (!r) return null;
    const activeEnv = sandboxed ? null : findEnvironmentForWorkspace(live.settings.environments, ws);
    const envVars = activeEnv?.envVars || {};
    const run = async (script, opts = {}) => { const env = await sshAskpass.env().catch(() => null); return sshRun(r, script, { ...opts, envVars: { ...envVars, ...opts.envVars }, askpass: env ? { env } : null }); };
    const worker = live.settings.sshPersistent !== false
      ? async () => { const env = await sshAskpass.env().catch(() => null); return defaultSshPool.get(r, { envVars, askpass: env ? { env } : null }); }
      : null;
    return remoteTools(r, { run, worker, sandbox: sandboxed, secrets, planEdit, observe, freshness, markCreated, unseen, clip });
  }
  function wslFor(ws, sandboxed = false, secrets = {}) {
    const r = parseWsl(ws);
    if (!r) return null;
    const activeEnv = sandboxed ? null : findEnvironmentForWorkspace(live.settings.environments, ws);
    const run = (script, opts = {}) => wslRun(r, script, { ...opts, envVars: activeEnv?.envVars || {} });
    return wslTools(r, { run, secrets, planEdit, observe, freshness, markCreated, unseen, clip });
  }
  function dockerFor(ws, sandboxed = false, ctx = null) {
    const r = parseDocker(ws);
    if (!r) return null;
    const activeEnv = findEnvironmentForWorkspace(live.settings.environments, ws);
    const dSpec = activeEnv?.docker || {};
    const netOff = activeEnv?.internetPolicy === 'off' || policyFor(ws).internetAccess === 'off';
    const spec = {
      ...dSpec,
      scheme: r.scheme,
      container: dSpec.container || r.container,
      workspaceFolder: dSpec.workspaceFolder || r.root || '/workspace',
      root: r.root || dSpec.workspaceFolder || '/workspace',
      readOnly: !!dSpec.readOnly,
      network: netOff ? 'none' : (dSpec.network || 'default'),
    };
    const envVars = sandboxed ? {} : safeContainerEnv(activeEnv?.envVars || {});
    const run = (script, opts = {}) => dockerRun(spec, script, { ...opts, envVars: { ...envVars, ...(opts.envVars || {}) }, autoEnsure: !!spec.image, mayPull: mayPull && ((image) => mayPull(image, { ws, ctx })) });
    return dockerTools(spec, { run, planEdit, observe, freshness, markCreated, unseen, clip });
  }

  return { envToolFor, sshAskpass };
}
