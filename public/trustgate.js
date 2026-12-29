// Whether a folder’s own hooks and servers may run, asked once, moved out of public/app.js.
import { t as T, semicolon } from '/i18n.js';

export function createTrustGate({
  api, closeModal, esc, isNoProject, loadMcpTools, openModal, state, toast, wsKey,
}) {
  // Workspace trust (lib/trust.js): a folder with its own hooks, MCP servers, extensions, skills that run commands or
  // a launch configuration asks once before any of them can run. Instructions alone (AGENTS.md…) do not ask.
  // The server keeps the answer: permanently, until the app closes, or Restricted (no writes, no commands).
  const trustAsked = new Set();
  async function trustGate(s) {
    if (s.subagent || isNoProject(s) || !s.workspace || /^(ssh|wsl|docker|devcontainer):\/\//i.test(s.workspace)) return; // (the shared Comedy Harness folder is the app's own)
    const k = wsKey(s.workspace);
    if (trustAsked.has(k)) return;
    trustAsked.add(k);
    const st = await api(`/api/trust?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null);
    if (!st) { trustAsked.delete(k); return; }
    const it = st.items || {};
    const parts = [it.mcpServers?.length && T('MCP servers: {0}', it.mcpServers.join(', ')), it.hooks && T('hooks (.comedy/hooks.json)'), it.extensions?.length && T('extensions: {0}', it.extensions.join(', ')),
      it.skillShellCommands?.length && T('skills that run commands: {0}', it.skillShellCommands.join(', ')), it.launchConfig && T('a launch configuration')].filter(Boolean);
    if (!st.needsPrompt || !parts.length) return;
    const choice = await new Promise((resolve) => {
      openModal(`<h2>${esc(T('Trust this project folder?'))}</h2>
      <p class="sub notranslate" style="overflow-wrap:anywhere">${esc(s.workspace)}</p>
      <p>${esc(T('This folder contains project settings that can run commands on this PC: {0}. Only trust folders you trust.', parts.join(semicolon())))}</p>
      <div class="help">${esc(T('Restricted (read-only): the AI can read the folder, but it can’t change files or run commands there, and none of the folder’s own settings start.'))}</div>
      <div class="modal-actions"><button class="btn" data-t="restricted">${esc(T('Restricted (read-only)'))}</button><div class="spacer"></div><button class="btn" data-t="session">${esc(T('Trust Until the App Closes'))}</button><button class="btn primary" data-t="trusted">${esc(T('Trust Permanently'))}</button></div>`, (el) => {
        el.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { closeModal(); resolve(b.dataset.t); });
      }, { onClose: () => resolve('') });
    });
    if (!choice) { trustAsked.delete(k); return false; } // closed without an answer: nothing is sent, and it asks again next time
    const body = choice === 'restricted' ? { workspace: s.workspace, state: 'restricted', persist: false } : { workspace: s.workspace, state: choice };
    const r = await api('/api/trust', { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ error: e.message }));
    if (r.error) { trustAsked.delete(k); toast(r.error, true); }
    else if (choice !== 'restricted') { state.custWs = null; loadMcpTools(s.workspace, { wait: 0 }).catch(() => {}); } // its skills, rules and MCP servers load now
  }

  return { trustGate };
}
