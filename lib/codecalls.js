// Code mode's own tools (lib/coderun.js), moved out of server.js: what its code may call, and the call itself.
import { reaCall } from './rea.js';
import { mcpTools, mcpCall } from './mcpservers.js';
import { BUILTIN_CODE_TOOLS, buildCatalog, namedArgs, resolveServerTool } from './codemode.js';
import { modeToolProblem } from './modes.js';
import { hideSecrets } from './chatsecrets.js';
import { asksEachTime, oneCallOnly } from '../public/approval.js';
import { fromOutside } from '../public/filetools.js';

const MOST = 32 * 1024 * 1024;

export function createCodeTools({
  codePrivacy, envToolFor, hintsFor, reaToolList, serverApproval, serverApprovalInfo, toolLimits, live,
}) {
  // The app's own tools code may call (lib/codemode.js BUILTIN_SIGS), plus every REA (rea_*) and MCP (mcp_*) tool.
  const CODE_TOOLS = new Set(BUILTIN_CODE_TOOLS);
  const codeToolOk = (n) => (CODE_TOOLS.has(n) && !!live.tools[n]) || n.startsWith('rea_') || (n.startsWith('mcp_') && n !== 'mcp_resources');
  // The servers/ tree code sees (lib/codemode.js), per folder for a minute: built-in tools, REA's and every connected
  // MCP server's. MCP servers that aren't running are not started for it (their last tool list is used).
  const codeCatalogs = new Map(); // ws -> { at, cat }
  async function codeCatalog(ws) {
    const k = String(ws || '').toLowerCase(); const hit = codeCatalogs.get(k);
    if (hit && Date.now() - hit.at < 60000) return hit.cat;
    const [rea, mcp] = await Promise.all([
      reaToolList().catch(() => null),
      mcpTools(live.settings, ws || '', { wait: 4000 }).then((r) => r.servers.filter((s) => s.trusted !== false && !s.disabled)).catch(() => []),
    ]);
    const cat = buildCatalog({ builtins: [...CODE_TOOLS].filter((n) => live.tools[n]), rea: rea?.found ? rea : null, mcp });
    codeCatalogs.set(k, { at: Date.now(), cat });
    return cat;
  }

  // name: a tool's full name, or "server/tool" from servers.<server>.<tool>(…). Returns text, or { output, value } with
  // the parsed JSON for MCP and REA answers, so the code can filter them before anything reaches the model.
  // A tool call inside run_code, in a few words for its line under the card: the path, command, pattern… it was given.
  function nestedPreview(a) {
    if (a == null) return '';
    if (typeof a !== 'object') return String(a).replace(/\s+/g, ' ').slice(0, 120);
    const v = a.path || a.command || a.pattern || a.query || a.url || a.file || a.action || a.name || '';
    let s = typeof v === 'string' && v ? v : '';
    if (!s) { try { s = JSON.stringify(a); } catch { s = ''; } }
    return s.replace(/\s+/g, ' ').slice(0, 120);
  }
  // A call that needs the user's OK asks for it, and the code waits (roadmap item T62). Before, the whole run failed, and the AI began again without
  // code. The rules are the chat's own: one question at a time, "always" holds for the chat, a no for the rest of the run. In the window the
  // question is the usual card, right under the code, in the terminal the usual box (ctx.askInChat); an IDE asks through ctx.confirm.
  // -> true, false, or { no: why the safety check of the Auto permission says no to this one }
  function mayRun(name, args, ws, ctx, why, check, opts) {
    const said = ctx.said ||= { yes: new Set(), no: new Set(), line: Promise.resolve() }; const { key, download } = serverApprovalInfo(name, args, ws, opts);
    const each = download || !!why || oneCallOnly(name, args) || asksEachTime(name, opts.preset) || key.endsWith('@?'); // (a yes says nothing about the next one)
    const answer = said.line.then(async () => {
      if (said.no.has(key)) return false; if (!each && said.yes.has(key)) return true; if (ctx.signal?.aborted) return false;
      const how = ctx.askInChat ? await ctx.askInChat({ name, args, key, each, why, download, check }) : await ctx.confirm({ question: `The code wants to use ${name}: ${nestedPreview(args) || 'no arguments'}${why ? ` (${why})` : ''}`, tool: name, input: args });
      if (how?.no) return how; if (how === 'always' && !each) said.yes.add(key); if (!how) said.no.add(key); return !!how;
    });
    said.line = answer.catch(() => {}); return ctx.asked ? ctx.asked(() => answer) : answer; // (asked: the code's clock stands still)
  }
  async function codeTool(name, args, ws, ctx) {
    if (name.includes('/')) { const [server, tool] = name.split('/'); name = resolveServerTool(await codeCatalog(ws), server, tool); } args = fromOutside(name, namedArgs(name, args));
    if (!codeToolOk(name)) throw new Error(`${name} cannot be called from run_code. It can call: ${[...CODE_TOOLS].filter((n) => live.tools[n]).join(', ')}, and every rea_* and mcp_* tool (searchTools() finds them).`);
    const priv = codePrivacy.get(String(ctx?.sessionId || 'cli'));
    if (priv) args = priv.untokenize(args || {});
    const lim = toolLimits(name, args || {}, ws, { preset: ctx?.preset, addedFolders: ctx?.addedFolders });
    if (lim?.refuse) throw new Error(lim.refuse);
    const modeWhy = modeToolProblem(name, args || {}, ws, ctx?.mode); // a custom mode's limits hold inside run_code too
    if (modeWhy) throw new Error(modeWhy);
    // A run the user approved may call the MCP and REA tools its code names (shown on the approval card); files and
    // commands keep the chat's own rules, and nothing that downloads (lim.ask) runs without its own OK.
    const runGranted = ctx?.codeGrants?.has(name) && (name.startsWith('mcp_') || name.startsWith('rea_'));
    const opts = { preset: ctx?.preset || 'reads', addedFolders: ctx?.addedFolders, mode: 'agent', grants: ctx?.grants || [], sessionId: ctx?.sessionId };
    const decision = serverApproval(name, args || {}, ws, opts); let confirmed = false;
    if (lim?.ask || (decision !== 'run' && !(runGranted && decision !== 'deny'))) {
      // ("Don't Ask" says no by itself, and where nobody can be asked the AI hears what to do instead)
      if (decision === 'deny' || ctx?.preset === 'dontask' || !(ctx?.askInChat || ctx?.confirm) || ctx.nobody?.()) throw new Error(`${name} needs the user's OK in this chat, and nobody can be asked from code here: call ${name} directly instead${name.startsWith('mcp_') || name.startsWith('rea_') ? ', or call it by name in the code so the approval of the whole run covers it' : ''}.`);
      const ok = await mayRun(name, args || {}, ws, ctx, lim?.ask || '', decision === 'check' && !lim?.ask, opts); if (ok?.no) throw new Error(`${ok.no} Do it another way, or tell the user.`);
      if (!ok) throw Object.assign(new Error(`${name} did not run: the user declined it. Don't try it again in this answer; go on without it, or tell the user what is missing.`), { refused: true });
      confirmed = true; // (the same word a card's yes gives a direct call)
    }
    if (confirmed) ctx = { ...ctx, confirmed: true, approved: true }; const envFn = envToolFor(name, ws, ctx);
    const r = name.startsWith('rea_') ? await reaCall(name.slice(4), args || {}, ws, live.settings, undefined, String(ctx?.sessionId || '').slice(0, 80))
      : name.startsWith('mcp_') ? await mcpCall(live.settings, ws, name, args || {}, { signal: ctx?.signal })
        : envFn ? await envFn(args || {}, { ...ctx, forCode: true }) : await live.tools[name](args || {}, ws, { ...ctx, forCode: true });
    let text = typeof r === 'string' ? r : r?.text ?? JSON.stringify(r);
    // All of it, too: cut to what an AI reads, with a note in the middle, it gave wrong counts and broken JSON. What the folder's rules and guides
    // say about a file it touched is for the AI, so that goes to the end of the run's output (ctx.hints).
    if (!name.startsWith('mcp_') && !name.startsWith('rea_')) { const hint = hintsFor(name, args || {}, ws, ctx?.sessionId || 'cli'); if (hint) ctx?.hints?.add(hint.trim()); text = hideSecrets(null, text); return text.length > MOST ? `${text.slice(0, MOST)}\n…[cut: this answer is larger than 32 MB]` : text; }
    // MCP/REA: the whole answer for the code (no spill to a file), as data when it is JSON. Their "from outside" mark
    // goes on the run's output instead (run_code below).
    text = String(text).replace(/^\[From the MCP server "([^"]+)"[^\n]*\]\n?/, (_, s) => { ctx?.mcpSeen?.add(s); return ''; });
    if (text.length > 8 * 1024 * 1024) text = text.slice(0, 8 * 1024 * 1024);
    const t = text.trim();
    if (/^[[{]/.test(t)) { try { return { output: text, value: JSON.parse(t) }; } catch { /* text */ } }
    return text;
  }

  return { codeCatalog, codeTool, nestedPreview };
}
