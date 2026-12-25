// Adding an MCP server (what a model or the page asks for becomes a config), signing in to one, and the list of them in
// words, moved out of server.js.
import os from 'node:os';
import { reaStatus } from './rea.js';
import { mcpAuthInfo } from './mcpservers.js';
import { mcpServers as listMcpServers, mcpConnect, parseEnvText, parseHeaderText, needsPerson, slugOf, mcpRemoteFromCommand } from './mcpservers.js';

export function createMcpConfig({
  getSettings, isDownloadCommand, mcpCatalogTool, mcpOAuth, openInUserBrowser, waitOAuthCallback,
}) {
  // A server that answered 401 with OAuth: start the sign-in, open the user's own browser, and wait for the callback
  // (up to 5 minutes; the user's Stop aborts it) before connecting. Returns the connected text, or null when there is
  // no OAuth sign-in to start (the caller falls back to asking the user for a key). A timeout throws with the sign-in
  // URL in the message, so the AI can hand it to the user; the server stays saved either way.
  async function mcpOAuthConnect(name, ws, ctx, e) {
    const info = mcpAuthInfo(getSettings(), ws, name);
    if (!info) return null;
    let signUrl = '';
    try { signUrl = await mcpOAuth.start(info.key, info.url, info.resourceMetadata || e?.resourceMetadata || ''); } catch { return null; }
    openInUserBrowser(signUrl);
    ctx?.onChunk?.(`Sign in to "${name}" in your browser (waiting up to 5 minutes): ${signUrl}\n`);
    try { await waitOAuthCallback(info.key, ctx?.signal); }
    catch (w) {
      if (w?.name === 'AbortError') throw w;
      throw new Error(`The sign-in to "${name}" did not finish${w?.timedOut ? ' within 5 minutes' : `: ${w.message}`}. The server is saved in Customizations → MCP & Local Models. Give the user this sign-in link: ${signUrl} — once they have signed in, run manage_mcp {"action":"connect","name":"${name}"}.`);
    }
    return mcpConnectedText(await mcpConnect(getSettings(), ws, name), ws);
  }
  // A server from manage_mcp's or the page's arguments: a command line (or command + args), or a URL, with variables
  // and headers given as objects or as "KEY=value" lines.
  function mcpConfigFromArgs(a = {}) {
    const obj = (v, parse = parseEnvText) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [String(k), String(x)])) : typeof v === 'string' ? parse(v) : {});
    let url = String(a.url || (/^(https?|wss?):\/\//i.test(String(a.command || '')) ? a.command : '') || '').trim();
    const args = Array.isArray(a.args) ? a.args.map(String) : typeof a.args === 'string' && a.args.trim() ? [a.args] : [];
    const quote = (x) => (/[\s"]/.test(x) ? `"${x.replace(/"/g, '')}"` : x);
    const line = [String(a.command || '').trim(), ...args.map(quote)].filter(Boolean).join(' ');
    // mcp-remote is a bridge other harnesses need; Comedy Harness speaks Streamable HTTP, SSE and OAuth itself, so
    // keep the address and headers it was given and run nothing (no download).
    const remote = url ? null : mcpRemoteFromCommand(line);
    if (remote) url = remote.url;
    const out = {};
    // The transport when the address does not say ("sse" for the older HTTP+SSE), and the MCP flags.
    if (url && ['sse', 'http', 'ws'].includes(String(a.type || '').toLowerCase())) out.type = String(a.type).toLowerCase();
    if (a.alwaysLoad) out.alwaysLoad = true;
    if (a.channel) out.channel = true;
    if (url) out.url = url;
    else out.command = line;
    const env = obj(a.env); const headers = { ...(remote?.headers || {}), ...obj(a.headers, parseHeaderText) };
    if (Object.keys(env).length) out.env = env;
    if (Object.keys(headers).length) out.headers = headers;
    if (a.cwd) out.cwd = String(a.cwd);
    return out;
  }
  // Would this manage_mcp call download something? Adding a server started with npx/uvx-style commands, or connecting
  // one of those that never ran here (its tool list is not known yet), does on its first start.
  function mcpWouldDownload(args = {}, ws) {
    const action = String(args.action || 'list').toLowerCase();
    if (action === 'add') { const c = mcpConfigFromArgs(args); return !!c.command && isDownloadCommand(c.command, os.homedir()); }
    if (['connect', 'reload', 'restart'].includes(action)) {
      const st = listMcpServers(getSettings(), ws).find((x) => x.name === args.name || x.slug === slugOf(args.name || ''));
      return !!st?.downloads && !st.tools;
    }
    return false;
  }
  const MCP_STATE = { running: 'connected', ready: 'ready (starts when used)', 'not-started': 'not started yet', 'not-connected': 'not connected yet (its first start may download it: the user connects it in Customizations → MCP & Local Models, or you run manage_mcp connect and the user approves)', starting: 'starting', failed: 'failed', off: 'turned off by the user', 'needs-ok': "waiting for the user's OK (manage_mcp connect asks for it)", unsupported: 'uses the old HTTP+SSE transport, which is not supported' };
  function mcpListText(ws) {
    const list = listMcpServers(getSettings(), ws);
    const rea = reaStatus(getSettings());
    const lines = list.map((s) => `- ${s.name} (${s.source === 'workspace' ? "this project’s .mcp.json" : s.addedBy === 'ai' ? 'added by an AI' : 'added by the user'}; ${s.kind === 'stdio' ? `command: ${s.command}` : `url: ${s.command}`}): ${MCP_STATE[s.state] || s.state}${s.tools ? `, ${s.tools.length} tools: ${s.tools.slice(0, 12).map((t) => t.name).join(', ')}${s.tools.length > 12 ? ', …' : ''}` : ''}${s.error ? `. Last error: ${s.error.slice(0, 300)}${needsPerson(s.error) ? ` ${needsPerson(s.error)}` : ''}` : ''}`);
    return `MCP servers (Model Context Protocol) in Comedy Harness:\n- rea (built in, Reverse Engineer Anything): ${rea.found ? `${rea.tools || 'its'} tools as rea_*` : 'not installed'}\n${lines.join('\n') || '(no other server yet)'}\n\nTools of a connected server are mcp_<server>_<tool>: call one by name, or find it with find_tool. To add a server: manage_mcp with action add and its url (a name is optional, derived from the address) or command (the command line from the server's README). A server that signs in with OAuth opens the user's browser automatically.`;
  }
  function mcpConnectedText(st, ws) {
    const tools = (st.tools || []);
    const sig = (t) => {
      const c = mcpCatalogTool(ws, t.name);
      const props = c?.inputSchema?.properties || {};
      const req = c?.inputSchema?.required || [];
      return `${t.name}({${Object.entries(props).map(([k, v]) => `${k}${req.includes(k) ? '' : '?'}: ${v?.type || 'any'}`).join(', ')}})${c?.description ? `: ${String(c.description).replace(/\s+/g, ' ').slice(0, 160)}` : ''}`;
    };
    return { text: `Connected the MCP server "${st.name}"${st.version ? ` (version ${st.version})` : ''}: ${tools.length} tools, ready now. Call them by name:\n${tools.slice(0, 30).map((t) => `- ${sig(t)}`).join('\n')}${tools.length > 30 ? `\n…and ${tools.length - 30} more (find_tool finds them).` : ''}`, meta: { mcp: { changed: true, name: st.name, tools: tools.map((t) => t.name) } } };
  }

  return { mcpConfigFromArgs, mcpConnectedText, mcpListText, mcpOAuthConnect, mcpWouldDownload };
}
