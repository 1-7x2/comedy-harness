// Whether a tool may run: what it is about to touch, the chat's permissions, and the question it asks. Moved out of
// public/app.js.
import { callFiles } from '/filetools.js';
import { matchRule } from '/permrules.js';
import { needsApproval as sharedNeeds, isWebAct, approvalDecision, DONTASK_DENIED } from '/approval.js';
import { browserSite, browserEngineOn, loadBrowserState } from '/browserpane.js';
import { classifyCall } from '/classify.js';
import { isBrowserAct, BROWSER_TOOLS, browserActRisk, refLabel, NEVER_TEXT } from '/safety.js';
import { callsOf, noText, timesNo } from '/saidno.js';

export function createToolPermit({
  activeModel, api, approveCall, askAboutCall, chatOf, CLIENT_TOOLS, complete, effectivePerm, grantsOf, inAddedFolder,
  isDownloadToolCall, MCP_INFO, modelInfo, permOf, projectForWs, REA_RISKY_SET, RUNS_HERE, state, turnFor, userWords, attachedHere, isNoProject = () => false,
  wsKey,
}) {
  function insideWorkspace(s, p) {
    if (!p || typeof p !== 'string' || p.startsWith('~') || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false;
    if (!/^([a-zA-Z]:[\\/]|[\\/])/.test(p)) return true; // relative paths resolve inside the working folder
    if (!s.workspace) return false; // No project: every full path is outside (and a relative one is refused by the server)
    const norm = (x) => `${String(x).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`;
    return norm(p).startsWith(norm(s.workspace));
  }
  // The paths in a REA call that are outside the working folder (and outside folders the user added to the chat).
  const REA_PATH_KEY = /(^|_)(path|paths|directory|dir|file|folder|input|output|snapshot|bundle|database|archive|apk|binary)$/i;
  function reaOutside(s, args, key = '') {
    if (typeof args === 'string') return REA_PATH_KEY.test(key) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(args) && !insideWorkspace(s, args) && !inAddedFolder(s, args);
    if (Array.isArray(args)) return args.some((x) => reaOutside(s, x, key));
    if (args && typeof args === 'object') return Object.entries(args).some(([k, v]) => reaOutside(s, v, k));
    return false;
  }

  function approvalContext(s, tc) {
    const eff = effectivePerm(s);
    return {
      preset: eff.preset, externalFiles: eff.externalFiles, internetAccess: eff.internetAccess, allowlistDomains: eff.allowlistDomains, allowlistCommands: eff.allowlistCommands,
      askBeforeDownload: eff.askBeforeDownload, rule: permRule(s, tc), grants: grantsOf(s), hook: tc.hookAllow ? 'allow' : tc.hookAsk ? 'ask' : '', mode: s.mode,
      download: isDownloadToolCall(tc), inside: (p) => insideWorkspace(s, p), inAdded: (p) => inAddedFolder(s, p), isMcp: (n) => MCP_INFO.has(n), reaRisky: (n) => REA_RISKY_SET.has(n), reaOutside: (a) => reaOutside(s, a),
      siteOf: (a) => browserSite((s.subagent ? chatOf(s.id) || s : s).id, a),
      webRisk: tc.mustAsk ? 'ask' : '', // a click that always needs a yes (public/safety.js browserActRisk)
      ownFolder: isNoProject(s), // (no project: what is made lands in Comedy Harness's own folder)
      // The user's own latest message asking for an undo is already a yes for undo_changes (public/approval.js).
      wantsUndo: turnFor(s).wantsUndo,
    };
  }
  // The permission rule for this call (public/permrules.js): Settings' rules and the project's.
  // The rules the page can't see in Settings (server.js rulesFor): the managed policy's and the project's local ones
  // (.comedy/settings.local.json), asked for at most every 30 seconds per folder.
  const extraPerms = new Map();
  function extraPermsFor(ws) {
    const k = wsKey(ws);
    const hit = extraPerms.get(k);
    if (!hit || Date.now() - hit.at > 30000) {
      extraPerms.set(k, { at: Date.now(), v: hit?.v || null });
      api(`/api/permissions/extra?workspace=${encodeURIComponent(ws || '')}`).then((v) => extraPerms.set(k, { at: Date.now(), v })).catch(() => {});
    }
    return extraPerms.get(k)?.v || null;
  }
  function permRule(s, tc) {
    const extra = extraPermsFor(s?.workspace);
    const rules = extra?.policy?.allowManagedRulesOnly ? [...(extra.policy.rules || [])]
      : [...(extra?.policy?.rules || []), ...(state.settings.permissions?.rules || []), ...(projectForWs(s?.workspace)?.permissions?.rules || []), ...(extra?.local?.rules || [])];
    return rules.length ? matchRule(rules, tc.name, tc.args || {}, s?.workspace || '') : null;
  }
  // Sandbox: a file outside the working folder (and outside folders added to the chat, for reading) is refused by the
  // server, so nobody is asked about it first.
  function sandboxOutside(s, tc) {
    if (permOf(s) !== 'sandbox') return false;
    const f = callFiles(tc.name, { ...tc.args, attached: attachedHere(s, tc) }); // (public/filetools.js)
    if (f && tc.name !== 'ask_secret') return f.write.some((p) => !insideWorkspace(s, p)) || f.read.some((p) => !insideWorkspace(s, p) && !inAddedFolder(s, p));
    const p = tc.args?.path || tc.args?.folder;
    if (!p || insideWorkspace(s, p)) return false;
    return !(['list_dir', 'read_file', 'search_files', 'find_files'].includes(tc.name) && inAddedFolder(s, p));
  }
  function needsApproval(s, tc) {
    if (CLIENT_TOOLS.has(tc.name) && !RUNS_HERE.has(tc.name)) return false;
    if (sandboxOutside(s, tc) && !isDownloadToolCall(tc)) return false; // the server refuses it, so nobody is asked
    return sharedNeeds({ name: tc.name, args: { ...tc.args, attached: attachedHere(s, tc) } }, approvalContext(s, tc));
  }

  // The Auto preset's safety check (public/classify.js), with the chat's model.
  async function autoCheck(s, tc, run) {
    const model = modelInfo(s.model) || activeModel();
    const last = [...s.messages].reverse().find((m) => m.role === 'user');
    return classifyCall({ name: tc.name, args: tc.args || {} }, { request: last ? userWords(last) : '', workspace: s.workspace, mode: s.mode },
      (messages) => complete(model, messages, { json: true, signal: run?.ac.signal }));
  }

  // May this call run? { refused } is the answer for the model; approval is the OK the server wants to see.
  async function gateCall(s, tc, run, asst) {
    const a = tc.args || {}; const here = RUNS_HERE.has(tc.name);
    const no = (output) => ({ refused: { ok: false, denied: true, output } });
    // A permission rule that denies this call (Settings → Permissions → Rules): it never runs, and nobody is asked.
    const rule = permRule(s, tc);
    if (rule?.decision === 'deny') return no(`Error: Blocked by the permission rule ${rule.rule} (Settings → Permissions → Rules), so it never runs, even when approved. Tell the user, or try another way.`);
    let approval = '';
    // Acting on a page asks once per site: which site is the tab's page now (browserpane.js asks the engine).
    if (isWebAct(tc.name, a) && browserEngineOn()) await loadBrowserState((s.subagent ? chatOf(s.id) || s : s).id);
    // Browser actions judged by what they do (public/safety.js), from the element's label in the page's latest reading:
    // a password, a card number, trading or a robot check on a real site never happen; sending, deleting for good,
    // accepting terms, buying, a new account or a form always wait for the user's yes, in every permission.
    if (isBrowserAct(tc.name, a)) {
      const owner = s.subagent ? chatOf(s.id) || s : s;
      const reads = [...(owner !== s ? owner.messages : []), ...s.messages].filter((x) => x.role === 'tool' && BROWSER_TOOLS.has(x.toolName)).slice(-8).map((x) => x.content);
      let host = '';
      try { host = tc.name === 'web_interact' ? String(browserSite(owner.id, a) || '') : ''; } catch { /* no page yet */ }
      const risk = browserActRisk(tc.name, a, refLabel(reads, a), host);
      if (risk.level === 'never') return no(NEVER_TEXT(risk));
      if (risk.level === 'ask') { tc.mustAsk = risk.kind; tc.mustAskLabel = String(risk.label || '').slice(0, 80); }
    }
    if (needsApproval(s, tc)) {
      let decision = approvalDecision({ name: tc.name, args: a }, approvalContext(s, tc));
      if (decision === 'deny') return no(`Error: ${DONTASK_DENIED}`);
      if (decision === 'check') { // Auto: the safety check first
        const v = await autoCheck(s, tc, run);
        tc.check = v;
        if (v.decision === 'deny') return no(`Error: ${v.reason} Do it another way, or tell the user.`);
        if (v.decision === 'allow') approval = here ? '' : await approveCall(s, tc, a, 'auto', 'auto');
        else decision = 'ask';
      }
      if (decision === 'ask') {
        const noes = timesNo(callsOf(s.messages), tc); if (noes >= 2) return no(noText({ times: noes })); // (they said it twice: public/saidno.js)
        const yes = await askAboutCall(s, tc, run, asst);
        if (!yes) return no(noText({ download: isDownloadToolCall(tc) }));
        approval = yes.approval;
      }
    }
    return { approval };
  }

  return { approvalContext, autoCheck, extraPermsFor, gateCall, needsApproval, permRule };
}
