// Questions in the terminal: yes or no, a line of text, a key that stays hidden, and what an MCP server asks. Moved out of
// cli.js.
import { findFfmpeg } from '../media/ffmpeg.js';
import path from 'node:path';
import { theme as C } from '../cli-ui.js';
import { matchRule } from '../../public/permrules.js';

export function createAsking({
  CLI_HARNESS, CLI_MCP, CLI_REA_RISKY, CLI_READ_ONLY, openInBrowser, srv, live,
}) {
  // A yes/no question on this readline (or y/a/N when info.allowAlways is set, returning 'always' for a/always).
  // When there is no input left to read (stdin was piped and has ended, or the window was closed), the answer is no:
  // a download or a change is never allowed without someone saying yes.
  function askOn(rl) {
    let closed = false;
    const waiting = new Set(); // questions still open when the input ends get no as well
    rl.on('close', () => { closed = true; live.cliAsking -= waiting.size; for (const r of waiting) r(false); waiting.clear(); });
    let hinted = false; const nobody = (info) => { if (!info?.tool || hinted) return 'no input to read: no'; hinted = true; return 'no input to read: no. --perm workspace lets it change files in its folder by itself'; };
    const ask = (q, signal, info = {}) => new Promise((resolve) => {
      if (closed) { console.log(`${q}${C.dim}(${nobody(info)})${C.reset}`); resolve(false); return; }
      if (signal?.aborted) { resolve(false); return; }
      waiting.add(resolve); live.cliAsking++;
      const done = (v) => { if (waiting.delete(resolve)) live.cliAsking--; resolve(v); };
      try {
        rl.question(q, signal ? { signal } : {}, (ans) => {
          const t = String(ans).trim();
          if (info?.allowAlways && /^a(lways)?$/i.test(t)) return done('always');
          done(/^y(es)?$/i.test(t));
        });
        signal?.addEventListener('abort', () => done(false), { once: true });
      } catch { done(false); }
    });
    return Object.assign(ask, { nobody: () => closed }); // (nobody: the input has ended, so no one can answer)
  }
  // A question with a free answer (ask_user, picking a chat), or '' when nobody can answer.
  // pipe: answers may come from piped input too (comedy rewind; ask_user waits only for a person at a terminal).
  function askTextOn(rl, { pipe = false } = {}) {
    let closed = false;
    rl.on('close', () => { closed = true; });
    // hidden: what is typed shows as * (a password ssh asks for); silent: nothing is echoed (API keys).
    return (q, signal, { hidden = false, silent = false, pipe: allowPipe = pipe } = {}) => new Promise((resolve) => {
      if (closed || signal?.aborted || (!allowPipe && !process.stdin.isTTY)) { resolve(''); return; }
      const orig = rl._writeToOutput;
      if ((hidden || silent) && typeof orig === 'function') rl._writeToOutput = (t) => orig.call(rl, t.startsWith(q) ? t : silent ? t.replace(/[^\r\n]/g, '') : t.replace(/[^\r\n]/g, '*'));
      let open = true; live.cliAsking++;
      const done = (v) => { if (open) { open = false; live.cliAsking--; } if (hidden || silent) rl._writeToOutput = orig; resolve(v); };
      try { rl.question(q, signal ? { signal } : {}, (ans) => done(String(ans || '').trim())); signal?.addEventListener('abort', () => done(''), { once: true }); } catch { done(''); }
    });
  }
  // Reads a secret line for standalone CLI commands: no echo on a TTY (works on Windows, macOS and Linux),
  // or the first line from stdin when piped.
  function readSecretLine(promptText) {
    if (!process.stdin.isTTY) {
      return new Promise((resolve) => {
        let data = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', (c) => { data += c; });
        process.stdin.on('end', () => resolve(String(data.split(/\r?\n/)[0] || '').trim()));
        process.stdin.resume();
      });
    }
    return new Promise((resolve) => {
      process.stdout.write(promptText);
      const wasRaw = !!process.stdin.isRaw;
      if (typeof process.stdin.setRawMode === 'function') process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding('utf8');
      let buf = '';
      const finish = (val) => {
        process.stdin.removeListener('data', onData);
        if (typeof process.stdin.setRawMode === 'function') process.stdin.setRawMode(wasRaw);
        process.stdin.pause();
        process.stdout.write('\n');
        resolve(val);
      };
      const onData = (chunk) => {
        for (const ch of String(chunk)) {
          if (ch === '\u0003') { finish(''); return; }
          if (ch === '\r' || ch === '\n') { finish(buf.trim()); return; }
          if (ch === '\u007f' || ch === '\b') { buf = buf.slice(0, -1); continue; }
          if (ch >= ' ') buf += ch;
        }
      };
      process.stdin.on('data', onData);
    });
  }

  // The permission rules (Settings → Permissions → Rules, and the project's), public/permrules.js.
  function cliRule(toolName, args, workspace) {
    const proj = srv.projectOf(workspace); // (as in the window: the project C:\code\app is not C:\code\app2)
    const rules = [...(srv.settings.permissions?.rules || []), ...(proj?.permissions?.rules || [])];
    return rules.length ? matchRule(rules, toolName, args || {}, workspace) : null;
  }
  function cliNeedsConfirm(perm, toolName, args, workspace) {
    // The workspace matters: "update.bat nopause" is looked up there, and the downloads inside it count too.
    if ((toolName === 'run_command' || (toolName === 'manage_task' && args?.action === 'start')) && srv.isDownloadCommand(args?.command, workspace) && srv.settings.permissions?.askBeforeDownload !== false) {
      return 'DOWNLOAD DETECTED';
    }
    if (toolName === 'edit_media' && !findFfmpeg() && srv.settings.permissions?.askBeforeDownload !== false) return 'DOWNLOAD DETECTED';
    if (CLI_HARNESS.has(toolName)) return false;
    if (toolName === 'screen_capture') return 'SEES YOUR SCREEN'; // (asked before every capture: public/approval.js)
    const rule = cliRule(toolName, args, workspace);
    if (rule?.decision === 'ask') return `RULE ${rule.rule}`;
    if (rule?.decision === 'allow') return false;
    if (toolName === 'manage_task' && ['list', 'status'].includes(String(args?.action || 'list'))) return perm === 'ask' ? 'READ' : false;
    if (toolName === 'notebook_edit' && (perm === 'workspace' || perm === 'sandbox')) return false;
    if (toolName === 'create_artifact' && (perm === 'workspace' || perm === 'sandbox')) return false;
    // manage_mcp: a server whose first start downloads it is a download; adding, connecting or removing one starts or
    // changes a program, so it asks like a command does.
    if (toolName === 'manage_mcp') {
      const action = String(args?.action || 'list');
      if (['list', 'find', 'search'].includes(action)) return perm === 'ask' ? 'READ' : false;
      if (srv.mcpWouldDownload(args, workspace) && srv.settings.permissions?.askBeforeDownload !== false) return 'DOWNLOAD DETECTED';
      return perm === 'all' ? false : 'STARTS A PROGRAM';
    }
    if (perm === 'all') return false;
    if (toolName === 'mcp_codegraph_explore') return perm === 'ask' ? 'READ' : false; // the built-in CodeGraph only reads its index (public/approval.js)
    if (CLI_MCP.has(toolName)) return `MCP TOOL from "${CLI_MCP.get(toolName).label}"`; // Comedy Harness cannot tell what it does
    if (CLI_READ_ONLY.has(toolName)) return perm === 'ask' ? 'READ' : false;
    // REA: looking at files and apps is like reading; running or attaching to programs, devices, writing files asks.
    if (toolName.startsWith('rea_')) return perm === 'ask' ? 'READ' : CLI_REA_RISKY.has(toolName) ? 'RUNS OR CHANGES THINGS' : false;
    if ((perm === 'workspace' || perm === 'sandbox') && ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(toolName)) return false;
    if ((perm === 'workspace' || perm === 'sandbox') && toolName === 'package_app') {
      const rel = path.relative(path.resolve(workspace), path.resolve(workspace, String(args?.folder || '.')));
      if (!rel.startsWith('..') && !path.isAbsolute(rel)) return false;
    }
    return 'WRITE/EXEC';
  }

  async function cliAskElicitation(e) {
    console.log(e.server === 'SSH' ? `\n${C.accent}ssh asks:${C.reset} ${C.text}${e.message}${C.reset}` : `\n${C.accent}The MCP server "${e.server}" asks:${C.reset} ${C.text}${e.message}${C.reset}`);
    if (e.mode === 'url') {
      console.log(`${C.dim}It wants you to open: ${e.url}${C.reset}`);
      const a = String(await live.cliAskText('Open it in your browser? (y = open, n = decline, empty = cancel) ')).trim().toLowerCase();
      if (a.startsWith('y')) { openInBrowser(e.url); return { action: 'accept', content: {} }; }
      return { action: a.startsWith('n') ? 'decline' : 'cancel' };
    }
    console.log(`${C.dim}(Leave a field with * empty to cancel; type !decline to decline.)${C.reset}`);
    const req = new Set(e.schema?.required || []); const content = {};
    for (const [k, p] of Object.entries(e.schema?.properties || {}).slice(0, 20)) {
      const choices = Array.isArray(p.enum) ? p.enum.map(String) : p.type === 'boolean' ? ['yes', 'no'] : null;
      const raw = String(await live.cliAskText(`  ${p.title || k}${req.has(k) ? ' *' : ''}${p.description ? ` (${p.description})` : ''}${choices ? ` [${choices.join('/')}]` : ''}: `, undefined, { hidden: p.format === 'password' })).trim();
      if (raw === '!decline') return { action: 'decline' };
      if (!raw) { if (req.has(k)) return { action: 'cancel' }; continue; }
      content[k] = p.type === 'boolean' ? /^(y|yes|true|1)$/i.test(raw) : p.type === 'integer' ? parseInt(raw, 10) : p.type === 'number' ? Number(raw) : raw;
    }
    return { action: 'accept', content };
  }

  return { askOn, askTextOn, cliAskElicitation, cliNeedsConfirm, readSecretLine };
}
