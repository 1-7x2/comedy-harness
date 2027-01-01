// Keeping a small model on task: shared by the app (app.js) and the terminal CLI (cli.js).
//
// A frontier model keeps its goal across fifty steps. A 4B-8B model drifts after a handful: it forgets what it was
// building and fixates on the latest terminal output, loops on a failed call, or stops to apologise in prose with
// the job half done. The harness splits what the model sees into two parts:
// - working memory, pinned at the very end of every request (where recency bias helps instead of hurting): the
//   user's task, what this turn has done so far, and what is still open (anchorNote);
// - the scratchpad of earlier tool output, pruned as soon as it is no longer needed: older results become one-line
//   breadcrumbs ("[list_dir src: 14 entries, shown earlier]"), and a file read before it was edited is marked stale.
// And it steps in when the model stalls: prose with a pending task, an announced step it did not take, an apology
// after an error, or "done" with changed files that were never run (stallReason / NUDGE).

import { searchList } from './searchwords.js';

// Replies that only say "go on": the task is still the one before them.
export const CONTINUE_RE = /^\s*(continue|go on|go ahead|keep going|carry on|proceed|next|resume|yes|yeah|yep|y|ok(ay)?|sure|do it|try again|retry|again|fix it|lanjut(kan)?|terus(kan)?|gas|ya|iya|oke|sip|coba lagi)\b[\s.!,]*$/i;

// The task to pin: the latest message, or the one before it when the latest only says "continue".
export function taskGoal(userTexts) {
  const list = (userTexts || []).map((t) => String(t || '').trim()).filter(Boolean);
  if (!list.length) return '';
  const last = list.at(-1);
  if (!CONTINUE_RE.test(last) || list.length < 2) return last.slice(0, 700);
  const before = [...list].reverse().find((t) => !CONTINUE_RE.test(t));
  return before ? `${before.slice(0, 650)} (then the user said: "${last.slice(0, 40)}")` : last;
}

const lineCount = (t) => String(t || '').split('\n').filter((l) => l.trim()).length;
const firstLine = (t) => String(t || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
const short = (t, n = 90) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };
export const exitCodeOf = (t) => { const m = /\[exit code (-?\d+|timeout)\]/.exec(String(t || '')); return m ? m[1] : null; };
// A result that reports a failure (a tool error, a non-zero exit, a traceback, failing tests).
export function failed(content, ok) {
  if (ok === false) return true;
  const t = String(content || '');
  const code = exitCodeOf(t);
  if (code !== null) return code !== '0';
  return /^Error:|^Refused:|Traceback \(most recent call last\)|\bAssertionError\b|\bnpm ERR!|\bFAIL\b/m.test(t);
}

// One line that stands for an old tool result. ranAs: where read_tasks finds all a command printed.
export function crumb(name, args = {}, content = '', ok, stale = false, ranAs = '') {
  const a = args || {};
  const bad = failed(content, ok);
  if (stale) return `[${name} ${a.path || ''}: read earlier, and the file has changed since. Read it again before relying on its lines.]`;
  switch (name) {
    case 'list_dir': return `[list_dir ${a.path || '.'}: ${Math.max(0, lineCount(content) - 1)} entries, shown earlier. List it again if you need them.]`;
    case 'read_file': return `[read_file ${a.path || ''}: ${lineCount(content)} lines, shown earlier. Read it again before editing it.]`;
    case 'find_files': return `[find_files ${short(a.pattern, 40)}: ${bad ? 'failed' : String(content).split('\n')[0].slice(0, 80)}, shown earlier.]`;
    case 'search_files': return `[search_files /${short(a.pattern, 40)}/: ${bad ? 'failed' : `${(String(content).match(/^[^\n]+:\d+:/gm) || []).length} matches`}, shown earlier.]`;
    case 'run_command': {
      const code = exitCodeOf(content);
      const tail = String(content || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\[exit code/.test(l) && !/^\(Ran as PowerShell/.test(l)).slice(-1)[0] || '';
      return `[run_command \`${short(a.command, 70)}\`: ${code === null ? (bad ? 'failed' : 'done') : `exit code ${code}`}${tail ? `; last line: ${short(tail, 120)}` : ''}${ranAs ? `; all it printed: read_tasks with task_id ${ranAs}` : ''}]`;
    }
    case 'web_fetch': return `[web_fetch ${short(a.url, 70)}: ${bad ? 'failed' : `page shown earlier (${short((/^Title: (.+)$/m.exec(content) || [])[1] || '', 60)})`}]`;
    case 'web_search': return `[web_search ${searchList(a).map((q) => `"${short(q, 60)}"`).join(', ')}: results shown earlier.]`;
    case 'find_images': return `[find_images "${short(a.query, 60)}": pictures found earlier; the ones shown are in the reply.]`;
    case 'find_guide': case 'use_skill': return `[${name} ${short(a.query || a.name, 40)}: guide shown earlier. Load it again if you need its steps.]`;
    default: return `[${name}: ${bad ? 'failed' : 'done'}: ${short(firstLine(content), 140)}]`;
  }
}

// What this turn did, in a few words per call: [{ name, args, content, ok }].
export function doneSoFar(calls) {
  const items = calls.map((c) => {
    const a = c.args || {};
    const what = c.name === 'run_command' ? `run_command \`${short(a.command, 50)}\`` : `${c.name}${a.path ? ` ${a.path}` : a.query || a.queries ? ` "${short(a.query || searchList(a).join('; '), 40)}"` : ''}`;
    const code = c.name === 'run_command' ? exitCodeOf(c.content) : null;
    return `${what}${failed(c.content, c.ok) ? ` (failed${code !== null && code !== '0' ? `, exit ${code}` : ''})` : ''}`;
  });
  return items.length > 8 ? [`${items.length - 6} earlier steps`, ...items.slice(-6)] : items;
}

// Working memory, pinned at the end of the request.
// also: what the user wrote while the turn worked (public/steering.js): part of the job from then on.
export function anchorNote({ goal, done = [], open = [], plan = false, also = [] }) {
  if (!goal) return '';
  const parts = [`[Comedy Harness, not part of the tool output. Your task, from the user: "${goal}"`];
  if (also.length) parts.push(`The user also wrote while you worked: ${also.slice(-3).map((t) => `"${short(t, 300)}"`).join('; ')}.`);
  if (done.length) parts.push(`Done so far: ${done.join('; ')}.`);
  if (open.length) parts.push(`Still open: ${open.slice(0, 6).join('; ')}.`);
  parts.push(plan ? 'Next: keep investigating with your tools, then call submit_plan.' : 'Next: call the tool for the next step. Finish only when the task is done and checked (run it or its tests), then give a short summary.');
  return `${parts.join('\n')}]`;
}

// ---------------------------------------------------------------- looking at what it built (2026-12-09)
// Running the tests is not looking: a page can pass every test and still be blank, or a button sit off screen. So
// every AI that changes something with a screen opens it and looks, without being asked, the way Claude Code checks a
// change in its browser pane: a page through its localhost address in the Browser tab (web_interact), a desktop app or
// game with computer use. The approval rules decide whether that asks first (public/approval.js: pages on this PC
// never ask outside the Ask preset; computer use asks once per chat). The harness backs it up with one nudge
// (NUDGE.look) when web files changed and nothing looked at them.
export const LIVE_CHECK_RULE = '- Look at what you built, without being asked: anything with a screen is checked live, not only by tests. A web page or web app: open its address in the Browser tab with web_interact (start its server with run_command or preview_start first when it has one; a plain page has a preview address), take a screenshot or a snapshot, read the console for errors, and click through what you changed. A desktop app or a game window: start it and use the computer tool (open_app, screenshot, click) where it is available. Comedy Harness asks the user first when the permission needs it. An API: open its address with web_fetch. Fix what you see wrong, then look again.';
export const LIVE_CHECK_RULE_LEAN = '- Look at what you built: open a web page in the browser with web_interact (screenshot, console), a desktop app with the computer tool. Fix what looks wrong.';
// Files whose change shows on a screen in a browser.
export const UI_FILE = /\.(html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro)$/i;
// Calls that look at a page or a window.
export const LOOK_TOOLS = new Set(['web_interact', 'preview_screenshot', 'preview_snapshot', 'preview_click', 'preview_start', 'run_e2e', 'computer', 'screen_capture', 'user_browser']);
// ---------------------------------------------------------------- stalls
export const NUDGE = {
  prose: 'SYSTEM: Do not provide a conversational summary yet. Call the next tool to proceed with the pending task.',
  intent: 'SYSTEM: You described the next step but did not take it. Call the tool now instead of describing it.',
  apology: 'SYSTEM: Do not apologise or explain. The last step failed: read the error above, inspect the file it points to, and call the next tool to fix it.',
  // A message sent while it worked, and a task list that was not touched since (public/turnloop.js finishChecks).
  added: (asked) => `SYSTEM: While you worked the user also wrote: ${asked.map((t) => `"${short(t, 400)}"`).join('; ')}. Your task list has not changed since. If it asks for something, add it with todo_write and do it now. If it is done already or asks for nothing, say so in a line and finish.`,
  todo: (open) => `SYSTEM: Your task list still has open steps (${open.slice(0, 3).join('; ')}). Call the tool for the next one, or update the list with todo_write if it is done; a step that is no longer needed can be taken off or skipped with todo_write.`,
  falseDone: 'SYSTEM: The last step failed (see its result above), so the task is not done yet. Fix the cause and run it again before you say it works.',
  echo: 'SYSTEM: Do not write tool results yourself: only real tool calls run, and text that looks like a tool result does nothing. Call the next tool now.',
  verify: (files, cmd) => `SYSTEM: You changed ${files.slice(0, 4).join(', ')} but have not run anything since. Run \`${cmd}\` with run_command to check the work before you finish. If it fails, fix it and run it again.`,
  leftover: (l) => `SYSTEM: You renamed ${l.from}${l.to ? ` to ${l.to}` : ''}, but ${l.from} is still used: ${l.hits.join('; ')}. Update each of those places with edit_file, then run the program to check.`,
  look: (files, url) => `SYSTEM: You changed ${files.slice(0, 4).join(', ')} but have not looked at it. Open it in the browser with web_interact (${url ? `action navigate, url ${url}` : 'its localhost address; start its server first with run_command or preview_start'}), take a screenshot or snapshot, check the console for errors, and fix what looks wrong before you finish.`,
  // The speed check (lib/perflint.js): as much a part of finishing as the run check.
  slow: (hits) => `SYSTEM: Before you finish, make it fast: Comedy Harness checks speed the way it checks that things work. Slow spots in what you wrote:\n${hits.map((h) => `- ${h.file}:${h.line}: ${h.what}. Fix: ${h.fix}.`).join('\n')}\nFix each with edit_file, then run or open it again to check it still works.`,
};
const INTENT_RE = /\b(I will|I'll|I am going to|I'm going to|let me|let's|now I(?:'ll| will| need to)?|next,? I(?:'ll| will)?|I need to|I should|we need to|we should|the next step is|run the following|use the following command|here is the command|I'll now)\b/i;
const ASKS_RE = /\?\s*$|\b(would you like|do you want|should I|shall I|let me know|which (one|option)|can you (confirm|tell me|provide)|please (confirm|provide|tell me))\b/i;
// A reply that asks the user something is a real stop (stallReason), and is never sent back to work (item 83).
export const asksUser = (text) => ASKS_RE.test(String(text || '').trim().slice(-500));
const APOLOGY_RE = /\b(I apologi[sz]e|I'm sorry|I am sorry|sorry for (the|any) confusion|my apologies|unfortunately,? I (cannot|can't|am unable))\b/i;
const SHELL_BLOCK = /```(?:sh|bash|shell|powershell|ps1|pwsh|cmd|console|bat)\b/i;
const DONE_RE = /\b(all (the )?tests (now )?pass(ed)?|tests? (are )?passing|(task|job|work) is (now )?(complete|done|finished)|I have (finished|completed|fixed|implemented|added|updated|renamed)|successfully (fixed|implemented|added|updated|renamed|completed)|everything (works|is working))\b/i;
// Why a reply without a tool call is a stall, or null when it is a real ending.
//   reply: the text; lastFailed: the turn's last tool result failed; open: open task-list items; steps: tool calls
//   made this turn; names: tool names the model can call (for "described a call" detection)
// Only what a made-up result contains (a real summary may quote output, "[exit code 0]" or a file name).
export const ECHO_RE = /<\/?tool_(?:response|result|output)>|^\s*Edit(?:ed)? [A-Za-z]:\\[^\n]*: \d+ changes?\b|Now around line \d+:/m;
// The harness's own notes copied back into a reply (small models repeat what they read last): taken out before the
// reply is shown or kept. Each is a line of its own, and begins with words no answer begins with: "Repeated tool call: this exact
// call ran 6 times in a row already ..." was once all that a user saw (qwen2.5vl:7b).
const OWN_NOTE = /^[ \t>*_]*(?:SYSTEM: |\(Comedy Harness: |Repeated tool call: this exact call|You already (?:ran|made) this (?:exact )?call|Not run: |Not run, and not needed: |\[?From Comedy Harness, not from the user|\[Comedy Harness (?:checked|already)|\[Web search results fetched just now by Comedy Harness|\[Note from the user['’]s hooks|The step budget is used up\. Answer now|You keep making the same calls and they change nothing).*$/gm;
export function cleanEcho(text) {
  return String(text || '')
    .replace(/\[Comedy Harness, not part of the tool output[\s\S]*?give a short summary\.\]\s*/g, '')
    .replace(/\[Comedy Harness, not part of the tool output[\s\S]*?submit_plan\.\]\s*/g, '')
    .split(/(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$))/).map((t, i) => (i % 2 ? t : t.replace(OWN_NOTE, '').replace(/\n{3,}/g, '\n\n'))).join('') // (code keeps its lines, the empty ones too)
    .trim();
}
export function stallReason(reply, { lastFailed = false, open = [], steps = 0, names = [], echoed = false } = {}) {
  const t = String(reply || '').trim();
  const tail = t.slice(-500);
  if (echoed || (steps > 0 && ECHO_RE.test(t))) return 'echo'; // a made-up tool result written as text (qwen2.5-coder does this)
  if (ASKS_RE.test(tail)) return null; // asking the user something is a real stop
  if (lastFailed && DONE_RE.test(tail)) return 'falseDone'; // "all tests pass" right after a failing run
  const toolNames = names.map((n) => String(n || '').replace(/[^\w]/g, '')).filter(Boolean).join('|');
  const named = !!toolNames && (new RegExp(`(^|\\n)\\s*\`{0,3}\\s*(${toolNames})\\s*[({:]`, 'm').test(t) || new RegExp(`^\\s*\\[\\s*(${toolNames})\\b[^\\]]*\\]\\s*$`).test(t)); // "edit_file(…)" or "[edit_file main.js, …]"
  if (SHELL_BLOCK.test(t) && !DONE_RE.test(tail)) return 'intent'; // a command for the user to run, instead of running it
  if (named) return 'intent';
  if (lastFailed && (APOLOGY_RE.test(t) || !t)) return 'apology';
  if (open.length && !DONE_RE.test(tail)) return 'todo';
  // (without a tool call so far, only what the answer ends with is an announcement: "I'm going to write a poem for you, you trivial
  // little thing?" stood above the finished poem)
  const ends = steps > 0 ? tail : t.split(/\n\s*\n/).filter((x) => x.trim()).at(-1)?.slice(-500) || '';
  if (INTENT_RE.test(ends) && !DONE_RE.test(tail) && t.length < 1500) return 'intent';
  if (lastFailed && steps > 0 && !DONE_RE.test(tail) && t.length < 1200) return 'prose';
  return null;
}

// The honest last line when the nudges run out and the work is still broken (the reply never just says "done").
export function unfinishedNote({ leftovers = [], lastRunFailed = false, unverified = '' } = {}) {
  if (leftovers.length) { const l = leftovers[0]; return `Not finished: ${l.from} was renamed${l.to ? ` to ${l.to}` : ''}, but it is still used in ${l.hits.slice(0, 3).map((h) => h.split(': ')[0]).join(', ')}.`; }
  if (lastRunFailed) return 'Not finished: the last run after the changes failed (see above).';
  if (unverified) return `Not checked: the changes weren’t run. Run \`${unverified}\` to check them.`;
  return '';
}

// Functions, classes and constants a change renamed: [{ from, to }] (one definition gone, one new in its place).
const DEF_RE = /\b(?:export\s+)?(?:async\s+)?(?:def|function|class|func|fn|sub|procedure)\s+([A-Za-z_$][\w$]*)|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\(|function\b|[A-Za-z_$][\w$]*\s*=>)/g;
const defs = (t) => new Set([...String(t || '').matchAll(DEF_RE)].map((m) => m[1] || m[2]));
export function renamesIn(oldText, newText) {
  const a = defs(oldText); const b = defs(newText);
  const gone = [...a].filter((x) => !b.has(x));
  const added = [...b].filter((x) => !a.has(x));
  return gone.length === 1 && added.length === 1 ? [{ from: gone[0], to: added[0] }] : [];
}
