// Which tools a chat has: REA's, those of MCP servers and extensions, and the ones a model asks for when it needs them.
// Moved out of public/app.js.
import { TOOL_HINTS } from '/findtool.js';
import { reaDefs, mcpDefs } from '/toolrepair.js';
import { UNDO_RULE } from '/undo.js';
import { WRAP_RULE } from '/turnend.js';
import { ownDef } from '/owntools.js';
import { onPhone, phoneLater } from '/phone.js';
import { chatWaits } from '/toolparity.js';
import { phoneTool } from '/phonetools.js';

export function createToolLoad({
  api, codeHosts, EXT_TOOL_INFO, OWN_TOOLS, extByWs, heldTools, loadedHere, MCP_INFO, mcpByWs, mcpServersOf, REA_RISKY_SET, state,
  TOOL_DEFS, toolCatalog, turnUsed, wsKey, live,
}) {
  async function loadReaTools(refresh = false) {
    try {
      const r = await api(`/api/rea/tools${refresh ? '?refresh=1' : ''}`);
      for (const n of live.REA_NAMES) delete TOOL_DEFS[n];
      REA_RISKY_SET.clear();
      const defs = reaDefs(r.tools || []);
      for (const d of defs) { TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; if (d.risky) REA_RISKY_SET.add(d.name); }
      live.REA_NAMES = defs.map((d) => d.name);
      state.reaTools = live.REA_NAMES;
      return r;
    } catch { return null; }
  }

  // REA still installs in the background on a PC that had none: its tools join as soon as it is there. Half an hour of
  // waiting, and on a slow line as long as the install runs.
  function waitForRea(tries = 90) {
    setTimeout(async () => {
      const st = await api('/api/rea/status').catch(() => null);
      if (st?.found) { await loadReaTools(true); return; }
      if (tries <= 1 && !(await api('/api/lsp/status').catch(() => null))?.tools?.running) return;
      if (!live.REA_NAMES.length) waitForRea(Math.max(1, tries - 1));
    }, 20000);
  }

  async function loadMcpTools(ws, { refresh = false, wait = 25000 } = {}) {
    try {
      const r = await api(`/api/mcp/tools?workspace=${encodeURIComponent(ws || '')}&wait=${wait}${refresh ? '&refresh=1' : ''}`);
      const defs = mcpDefs(r.servers || []);
      for (const d of defs) { TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; MCP_INFO.set(d.name, { server: d.server, label: d.label, tool: d.tool, readOnly: d.readOnly, prefix: `mcp_${(r.servers || []).find((x) => x.name === d.server)?.slug || ''}` }); }
      // A server set up with "alwaysLoad": true has its tools loaded from the start (not found with find_tool first).
      const always = new Set(defs.filter((d) => (r.servers || []).find((x) => x.name === d.server)?.alwaysLoad).map((d) => d.name));
      mcpByWs.set(wsKey(ws), { at: Date.now(), names: defs.map((d) => d.name), servers: r.servers || [], always });
      return r;
    } catch { return null; }
  }

  async function loadExtensions(ws) {
    try {
      const r = await api(`/api/extensions?workspace=${encodeURIComponent(ws || '')}`);
      const k = wsKey(ws);
      const prev = extByWs.get(k);
      if (prev) for (const n of prev.tools) { delete TOOL_DEFS[n]; EXT_TOOL_INFO.delete(n); }
      const names = [];
      for (const t of r.tools || []) {
        if (!t?.name || Object.hasOwn(TOOL_DEFS, t.name)) continue;
        TOOL_DEFS[t.name] = { description: t.description || t.name, parameters: t.parameters || { type: 'object', properties: {} } };
        EXT_TOOL_INFO.set(t.name, { extension: t.extension, readOnly: !!t.readOnly });
        names.push(t.name);
      }
      extByWs.set(k, { at: Date.now(), tools: names, commands: r.commands || [], panels: r.panels || [], virtualModels: r.virtualModels || [], compactorsCount: (r.compactors || []).length });
      return r;
    } catch { return null; }
  }

  // The tools AIs made (public/owntools.js): the same for every chat. Another window or the terminal can make one, too, so the list is
  // asked for again with each turn.
  let ownAt = 0;
  async function loadOwn(now = false) {
    if (!now && Date.now() - ownAt < 3000) return; ownAt = Date.now();
    const r = await api('/api/own-tools').catch(() => null); if (!Array.isArray(r?.tools)) return;
    for (const n of OWN_TOOLS.keys()) delete TOOL_DEFS[n]; OWN_TOOLS.clear();
    for (const t of r.tools) { const d = ownDef(t); OWN_TOOLS.set(d.name, t); TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; }
  }

  async function ensureMcp(s) {
    await ensureCodeHost(s.workspace);
    const have = mcpByWs.get(wsKey(s.workspace));
    if (!have || Date.now() - have.at > 20000) await loadMcpTools(s.workspace, { wait: have ? 3000 : 8000 });
    const extHave = extByWs.get(wsKey(s.workspace));
    if (!extHave || Date.now() - extHave.at > 20000) await loadExtensions(s.workspace);
  }

  async function ensureCodeHost(ws) {
    const key = wsKey(ws); const have = codeHosts.get(key); if (have && Date.now() - have.at < 60000) return;
    const r = ws ? await api(`/api/git/host?workspace=${encodeURIComponent(ws)}`).catch(() => null) : null;
    codeHosts.set(key, { host: r ? r.host || '' : have?.host || '', at: Date.now() });
  }

  const MAX_ACTIVE = 8; // loaded extras kept per chat (oldest dropped first), so a long chat does not regrow the prompt

  // The order stays put from one request to the next: the everyday tools in catalog order, then the loaded extras in
  // the order they were loaded (a new one goes at the end). The tool list is the start of every prompt, so a tool
  // slotted into its middle made the model (and a provider's prompt cache) read everything after it again.
  // What a chat without find_tool keeps back: a phone what makes files, Chat Mode on a PC all but the everyday ones (toolparity.js).
  const waits = (s, all) => new Set(onPhone() ? phoneLater(s, all) : s.mode === 'chat' ? chatWaits(all, s.activeTools || []) : []);
  function toolsFor(s, model, skip, light, notes) {
    const every = toolCatalog(s, model, skip, light, notes); const held = heldTools(s, every); const all = every.filter((n) => !held.has(n));
    const def = (name) => ({ type: 'function', function: { name, ...phoneTool(name, TOOL_DEFS[name]) } });
    const lazy = s.mode !== 'chat' && !light && all.includes('find_tool');
    if (!lazy) { const wait = waits(s, all); return all.filter((n) => !wait.has(n)).map(def); }
    const extra = (s.activeTools || []).filter((n) => all.includes(n));
    const late = new Set(extra);
    return [...all.filter((n) => !late.has(n) && loadedHere(s, model, n)), ...extra].map(def);
  }

  // The catalog's tools that are not loaded yet. The older names of a pair come along marked old: a call to one runs, but
  // it is neither listed nor loaded.
  function laterTools(s, model, skip, light, notes) {
    const all = toolCatalog(s, model, skip, light, notes); const held = heldTools(s, all);
    const lazy = s.mode !== 'chat' && !light && all.includes('find_tool'); const wait = waits(s, all);
    return all.filter((n) => held.has(n) || wait.has(n) || (lazy && !loadedHere(s, model, n))).map((name) => ({ type: 'function', function: { name, ...phoneTool(name, TOOL_DEFS[name]), ...(held.has(name) ? { old: held.get(name) } : {}) } }));
  }

  // When each loaded extra was last used (chat -> Map name -> tick): the one used longest ago goes first when there
  // are too many. A tool that is used again keeps its place in the list (see toolsFor).
  const toolUse = new WeakMap();
  let toolTick = 0;
  function activateTools(s, names) {
    const act = (s.activeTools ||= []);
    const use = toolUse.get(s) || toolUse.set(s, new Map(act.map((n, i) => [n, i - act.length]))).get(s);
    for (const n of names) {
      if (!act.includes(n)) act.push(n);
      use.set(n, ++toolTick);
    }
    // The least recently used go first, but never one this turn used or just loaded: losing a tool in the middle of a
    // task broke the model's next call to it.
    const keep = new Set([...(turnUsed.get(s) || []), ...names]);
    while (act.length > MAX_ACTIVE) {
      let drop = -1;
      for (let i = 0; i < act.length; i++) if (!keep.has(act[i]) && (drop < 0 || (use.get(act[i]) ?? -1e9) < (use.get(act[drop]) ?? -1e9))) drop = i;
      if (drop < 0) break;
      use.delete(act[drop]);
      act.splice(drop, 1);
    }
  }
  // One line of guidance for each extra tool that is loaded (OpenCode adds guidance only for the tools offered).
  const TOOL_GUIDE = {
    wrap_up: WRAP_RULE,
    undo_changes: UNDO_RULE,
    mark_chapter: '- mark_chapter marks a new phase of a long job (Exploration, the fix, Verification): a divider the user can jump to. A few per long job, never for every step.',
    hand_off_task: '- hand_off_task: when the user asks about something unrelated while you work, move your job to its own chat (with your remaining plan) and answer them here.',
    run_code: '- run_code runs JavaScript that calls the tools (await tools.read_file({ path }) …, MCP tools as await servers.<server>.<tool>(…)) for jobs with many similar steps or big data: renaming across many files, collecting facts from many files, filtering a large MCP result. Log only what you need to see; find_guide code-mode has the details.',
    repo_map: '- repo_map outlines a project you have not seen: its most-used files and what each defines, with line numbers. Use it first in a big unfamiliar folder (focus: words of the task), then read_file the parts it points to.',
    lsp: '- lsp asks a language server about the code: diagnostics after you change a file, definition and references before you rename or change a function (symbol: its name), rename_preview to see every place a rename touches.',
    test_copy: '- test_copy makes a throwaway copy of the project (and a throwaway data folder) in your scratchpad: run anything that could break or delete things there, never in the user\'s project; the result says how.',
    manage_task: '- manage_task runs a program that keeps going (a loop, a watcher, a long job) in the background: action start with the command, then status to read its log, then kill to stop it. run_command waits for a program to finish.',
    read_tasks: '- read_tasks shows what ran before in this chat (from before a restart or with another model too) and what each printed. Use it when the user asks about an earlier command, build, test run or background task, or when you need output that is no longer in this conversation.',
    apply_patch: '- apply_patch changes several files, or far-apart parts of one file, in one call; each hunk needs context lines copied exactly from the file.',
    multi_edit: '- multi_edit makes several old_string edits to one file in one call (all or nothing).',
    package_app: '- package_app writes update.bat and the installer scripts for an app you built; then run update.bat with run_command, as its result shows.',
    web_interact: '- web_interact drives a real browser tab: snapshot to read the page and get element refs, then click/type/select/check/press by ref (each result returns a fresh snapshot). navigate opens URLs, tabs/open/focus/close manage tabs, wait/screenshot/zoom/drag/resize/extract/evaluate/console/network/dialog do the rest. Never bypass CAPTCHAs or type passwords the user did not give.',
    create_artifact: '- create_artifact shows an HTML page, a Mermaid diagram, a Markdown report, a chart (Chart.js JSON), a table (CSV or JSON rows) or slides (Markdown with --- between slides) in the Artifacts pane. placement "inline" puts a small widget (at most 450 px tall) right in the chat instead.',
    schedule_task: '- schedule_task sets up a prompt Comedy Harness runs on a schedule, or (this_chat) later in this chat. manage_automations lists and changes them.',
    batch_tools: '- batch_tools runs several reads (list_dir, read_file, search_files, find_files, web_fetch) at once.',
    remember: '- remember saves a lasting fact about the user (only what they said about themselves).',
    listen_to_sound: '- listen_to_sound measures an attached sound again (you can\'t hear it): one part (start/end in seconds), one band (low_hz/high_hz), or side by side with another sound (compare_with). Use it before you claim anything the Sound Sheet doesn\'t show.',
    look_at_image: '- look_at_image is Comedy Harness\'s pixel-exact vision tool: measures exact dimensions, hex/RGB colours, WCAG contrast, layout/margins/centering, tables, OCR text with boxes, and visual diffs (and colour map + ASCII for models without vision). Zoom in with region ("x,y,width,height", "x 300-400, y 200-228", "top half", "top 20%"), auto-zoom to text with find_text, sample exact colours with points ("x,y"), inspect UI padding with show "layout", or diff two images with compare / show "diff".',
    pick_color: '- pick_color reads exact colours from a picture\'s pixels (never guess a hex by eye): points "x,y; x,y" for the colour at each point (cleaned of JPEG noise: the flat area around it, not one pixel), find_text for a text\'s colour and what it sits on, or neither for the picture\'s colour roles (background, surfaces, accents, text, gradients) with CSS variables. formats "all" for every format (HSL, OKLCH, CMYK, SwiftUI, Flutter…).',
    open_application: '- open_application opens an app by the name the Start menu, Launchpad or app menu shows ("Discord", "Spotify", "Calculator"), a file or a web address. It needs no project folder. An app that is already open comes to the front; if_running "restart" closes and reopens it, "new" opens another window. To work in the app afterwards (type, click, read it), use the computer tool, screenshot first.',
    computer: '- computer works on the user\'s own desktop (Windows, macOS or Linux) and needs no project folder: open_app with text "Discord" opens the app or brings it to the front and shows the screen, then click (target: the words on it, or ref: its number), type and key. Every result tells what changed, and a model that sees pictures gets the whole screen as it is then; take a screenshot only to look around before you begin.',
    manage_mcp: '- manage_mcp sets up MCP servers yourself: list, find (one for a service, on the official list), add (just the URL from the server\'s README, or its command line; a name is optional), connect (a url adds a server that is not there yet), remove. A server that signs in with OAuth opens the user\'s browser automatically. Ask the user only for what needs a person (a key, a CAPTCHA).',
  };

  // REA's tools (288 in REA 7.2.0) are one entry here, not a name each: find_tool finds the right ones.
  // Other MCP servers' tools are one entry per server too, with a few of the tools' names.
  const catalogLine = (every) => {
    const later = every.filter((t) => !t.function.old);
    const rea = later.filter((t) => t.function.name.startsWith('rea_')).length;
    const mcp = new Map();
    for (const t of later) { const i = MCP_INFO.get(t.function.name); if (t.function.name.startsWith('mcp_') && i) (mcp.get(i.server) || mcp.set(i.server, []).get(i.server)).push(t.function.name); }
    const mcpLines = [...mcp].map(([server, list]) => {
      const common = MCP_INFO.get(list[0])?.prefix || 'mcp';
      return `${common || 'mcp'}_* (MCP server "${server}": ${list.length} tool${list.length === 1 ? '' : 's'}: ${list.slice(0, 6).map((n) => n.slice((common || '').length + 1)).join(', ')}${list.length > 6 ? ', …' : ''})`;
    });
    return [...later.filter((t) => !t.function.name.startsWith('rea_') && !(t.function.name.startsWith('mcp_') && MCP_INFO.has(t.function.name))).map((t) => `${t.function.name}${Object.hasOwn(TOOL_HINTS, t.function.name) && TOOL_HINTS[t.function.name] ? ` (${TOOL_HINTS[t.function.name]})` : ''}`),
      ...mcpLines,
      ...(rea ? [`rea_* (REA, Reverse Engineer Anything: ${rea} tools for apps, binaries, packages and web pages; find_tool finds the right ones)`] : [])].join(', ');
  };
  // Every tool this chat can use, for the list (public/toollist.js): what it is for, whether it is loaded, and where it
  // comes from. And the built-in ones it can't use now, with why.
  function toolItems(s, model, all, loaded) {
    const servers = mcpServersOf(s);
    return all.map((name) => { const m = MCP_INFO.get(name); const x = EXT_TOOL_INFO.get(name); return { name, description: Object.hasOwn(TOOL_DEFS, name) ? TOOL_DEFS[name]?.description || '' : '', hint: Object.hasOwn(TOOL_HINTS, name) ? TOOL_HINTS[name] : '', loaded: loaded.has(name),
      source: name.startsWith('rea_') ? { kind: 'rea' } : m ? { kind: 'mcp', name: m.server, plugin: servers.find((v) => v.name === m.server)?.plugin || '' } : x ? { kind: 'extension', name: x.extension } : OWN_TOOLS.has(name) ? { kind: 'own' } : undefined }; });
  }

  return {
    activateTools, catalogLine, ensureMcp, laterTools, loadExtensions, loadMcpTools, loadOwn, loadReaTools, TOOL_GUIDE, toolItems,
    toolsFor, waitForRea,
  };
}
