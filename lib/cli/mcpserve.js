// `comedy mcp serve`: Comedy Harness's own tools for other programs. Moved out of cli.js.
import readline from 'node:readline';
import { fromOutside } from '../../public/filetools.js';

export function createMcpServe({ CLI_TOOL_DEFS, realStdout, srv }) {
  // comedy mcp serve: Comedy Harness's own tools for another app, as an MCP server over stdio (one JSON-RPC message per
  // line). The same rules as everywhere (public/approval.js) under --perm: a call that would need an OK is
  // refused with the reason (there is no one to ask here), and the hard limits (the Sandbox, Download Guard) hold.
  const SERVE_TOOLS = ['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'run_command', 'web_fetch', 'web_search'];
  const SERVE_READ = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search']);
  async function mcpServe(workspace, perm) {
    const out = (msg) => realStdout(`${JSON.stringify(msg)}\n`);
    console.log = console.info = console.warn = (...a) => process.stderr.write(`${a.map(String).join(' ')}\n`); // stdout carries only the protocol
    const defs = CLI_TOOL_DEFS.filter((t) => SERVE_TOOLS.includes(t.name) && srv.tools[t.name]);
    const lines = readline.createInterface({ input: process.stdin });
    for await (const line of lines) {
      let msg; try { msg = JSON.parse(line); } catch { continue; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) continue;
      if (msg.id === undefined || msg.id === null) continue; // notifications need no answer
      const ok = (result) => out({ jsonrpc: '2.0', id: msg.id, result });
      const fail = (code, message) => out({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
      const text = (t, isError = false) => ok({ content: [{ type: 'text', text: String(t) }], ...(isError ? { isError: true } : {}) });
      if (msg.method === 'initialize') ok({ protocolVersion: msg.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'comedy-harness', version: srv.APP_VERSION }, instructions: `Comedy Harness's file, search and command tools, working in ${workspace}. Relative paths are in that folder.` });
      else if (msg.method === 'ping') ok({});
      else if (msg.method === 'tools/list') ok({ tools: defs.map((d) => ({ name: d.name, description: d.description, inputSchema: d.parameters, annotations: { readOnlyHint: SERVE_READ.has(d.name) } })) });
      else if (msg.method === 'tools/call') {
        const name = String(msg.params?.name || ''); const rawArgs = msg.params?.arguments;
        if (rawArgs !== undefined && (rawArgs === null || typeof rawArgs !== 'object' || Array.isArray(rawArgs))) { fail(-32602, 'Tool arguments must be an object'); continue; }
        const args = fromOutside(name, rawArgs || {});
        if (!defs.some((d) => d.name === name)) { fail(-32602, `Unknown tool ${name}`); continue; }
        const lim = srv.toolLimits(name, args, workspace, { preset: perm });
        const decision = srv.serverApproval(name, args, workspace, { preset: perm, hook: '', mode: 'agent' });
        if (lim?.refuse || lim?.ask || decision !== 'run') { text(`Not run: ${lim?.refuse || lim?.ask || `this call needs the user’s OK under the "${perm === 'all' ? 'turbo' : perm}" permission preset, and comedy mcp serve has no one to ask. Start it with --perm turbo, or allow it with a rule (--allow).`}`, true); continue; }
        try {
          const r = await srv.tools[name](args, workspace, { sessionId: 'mcp-serve', preset: perm });
          text(srv.finishToolOutput(name, args, typeof r === 'string' ? r : r?.text ?? JSON.stringify(r), workspace, 'mcp-serve'));
        } catch (e) { text(`Error: ${srv.toolError(name, args, e, workspace)}`, true); }
      } else fail(-32601, `${msg.method} is not supported`);
    }
    srv.stopMcp(); srv.stopRea();
    process.exit(0);
  }

  return { mcpServe };
}
