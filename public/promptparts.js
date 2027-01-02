// Parts of what a model is told: how to work in the folder, the download rules, notes of a mode, and the guides that fit
// a message. Moved out of public/app.js.
import { TOOL_TRIGGERS, mcpWanted, namedTools, REA_WORDS, craftGuidesFor } from '/toolrepair.js';
import { readMessage } from '/plugins/index.js';
import { VISION_WORDS, VISION_PRECISION_WORDS } from '/plugins/vision.js';
import { colorPickIntent } from '/plugins/colorpick.js';
import { intentText } from '/plugins/intents.js';
import { REACT_MORE } from '/react.js';
import { DOWNLOAD_FOLDER_RULE } from '/safety.js';
import { onPhone, PHONE_LATER } from '/phone.js';
import { officeIntent } from '/studio.js';
import { OFFICE_TOOL } from '/studioflow.js';
import { chatWants } from '/toolparity.js';

export function createPromptParts({
  api, appendMessageEl, buildRequest, chatHasImages, customMode, effectivePerm, hasCap, isNoProject, mcpServersOf,
  normWs, permOf, scheduleUpdate, skillsUsedIn, state, toolCatalog, touch, uid, userWords, useSkill,
}) {
  // Results of the built-in tools the harness ran for the latest message (dice, calculator, files it built...).
  function turnStudio(s) {
    const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
    return s.messages.slice(lastUser + 1).filter((m) => m.role === 'event' && m.kind === 'studio' && !m.pending && m.note).map((m) => m.note).join('\n\n');
  }

  function hiddenRead(s, m, weak = false) {
    const at = s.messages.indexOf(m);
    const history = s.messages.slice(0, at < 0 ? s.messages.length : at)
      .filter((x) => (x.role === 'user' || x.role === 'assistant') && !x.hidden && x.content)
      .map((x) => ({ role: x.role, content: x.role === 'user' ? userWords(x) : x.content, id: x.id }));
    return readMessage(userWords(m), { history, seed: m.id || '', weak });
  }

  // Downloads: with the Download Guard on (the default, even in Turbo), Comedy Harness itself stops and asks the user
  // before an install runs, with the exact command. Telling the model to ask first as well made it stop in chat
  // ("Would you like me to install chalk?") instead of running the install the guard asks about: two asks and a stalled
  // turn. With the guard switched off in Settings, the model asks first itself.
  function downloadRule(s, lean) {
    return `${downloadGuardRule(s, lean)}${lean ? '' : ` ${DOWNLOAD_FOLDER_RULE}`}`;
  }
  function downloadGuardRule(s, lean) {
    const guard = effectivePerm(s).askBeforeDownload !== false;
    if (guard) return `- ${lean ? '' : 'DOWNLOAD GUARD: '}Installing or downloading (npm install, pip install, winget, curl -o, iwr, git clone, ollama pull): when the task needs it, run the command. Comedy Harness stops and asks the user to approve it before anything downloads, so do not ask in chat first, and never try to get around it. If the user says no, stop and tell them what is missing.`;
    return `- ${lean ? '' : 'DOWNLOAD GUARD: '}Never download files or install packages or programs (npm install, pip install, winget, curl -o, iwr, git clone, ollama pull) without asking the user first with ask_user.`;
  }

  function folderLine(s, proj) {
    if (s.noFolder) return 'No working folder: this chat is in No project, so there are no project files. Answer, search the web and use the tools that need no folder. A file the user names by its full path (' + (state.info.platform === 'win32' ? 'C:\\...' : '/home/... or ~/...') + ') can be read or written (the user is asked first). Commands and building apps need a folder: if the task needs one, tell the user to pick a folder in the folder menu instead of trying. Opening apps, files and websites (open_application) and using the computer (computer) need no folder: do those.';
    if (isNoProject(s)) return `Working folder: ${s.workspace}, the shared Comedy Harness folder (this chat is in No project, so it is not a project). Run commands here. A finished file goes in the folder for its kind (Images, Documents, Sounds, Videos, 3D, Spritesheets), a temporary script in your scratchpad, and an app in its own folder in Projects. Never delete, move or tidy what is already in this folder.`;
    if (s.newProject && normWs(s.newProject.path) === normWs(s.workspace)) return `Working folder: ${s.workspace} (a new folder Comedy Harness made for this project, named "${s.newProject.name}"). When the project is done, tell the user its full path.`;
    return `Working folder: ${s.workspace}${proj ? ` (Project: ${proj.name})` : ''}.`;
  }

  // Teamwork, Goal, Boost and Plan mode notes (for both prompts).
  function modeNotes(s) {
    const p = [];
    // The project's own helper agents (lib/agents.js: .comedy/agents/*.md), by name and what they are for.
    const helpers = !s.subagent && ['agent', 'goal', 'boost'].includes(s.mode) && state.custWs === s.workspace ? state.customizations?.agents || [] : [];
    if (helpers.length) p.push(`Helper agents set up for this project (delegate_task with agent: their name): ${helpers.slice(0, 12).map((a) => `${a.name}${a.description ? ` (${a.description.slice(0, 120)})` : ''}`).join('; ')}.`);
    if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) p.push('Teamwork is on: for a large job with independent parts, give each part to its own helper with delegate_task, several in one reply so they work at the same time. Helpers start with no context, so write complete instructions. Do small jobs yourself. When you finish a job that changed files, a reviewer helper checks them; fix anything it reports.');
    if (s.mode === 'goal') p.push('GOAL MODE ACTIVE: Work autonomously end-to-end. Create a todo_write checklist, execute step by step, verify your work with commands/tests, and do not stop until every checklist item and user goal is verified complete (or genuinely blocked). A step that is no longer needed can be taken off or skipped with todo_write.');
    if (s.mode === 'boost') p.push('BOOST MODE ACTIVE: Apply deep architectural reasoning, inspect all edge cases first, run comprehensive verification checks, and audit your own diff/output rigorously before concluding.');
    const cmode = customMode(s);
    if (cmode) p.push(`CUSTOM MODE "${cmode.name}" ACTIVE${cmode.description ? `: ${cmode.description}` : ''}.${cmode.editPaths ? ` You may only change files matching: ${cmode.editPaths.join(', ')}.` : ''}${cmode.body ? `\n${cmode.body}` : ''}`);
    if (s.mode === 'plan') p.push('PLAN MODE: you may only investigate (read-only tools). Do not change anything. When you understand the task, call submit_plan once with a clear, numbered plan in Markdown, then stop.');
    return p;
  }
  // Tools the user's words clearly call for (TOOL_TRIGGERS in toolrepair.js) are loaded before the model starts.
  function triggeredTools(s, model, asked, run) {
    if (!asked || asked.length > 4000) return [];
    if (s.mode === 'chat') { // (what waits there: toolparity.js, phone.js)
      const en = intentText(asked); const kind = officeIntent(asked) || officeIntent(en); return chatWants(asked, en, toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn), onPhone() ? PHONE_LATER : undefined, kind && Object.hasOwn(OFFICE_TOOL, kind) ? OFFICE_TOOL[kind][0] : '');
    }
    const all = [...toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn), ...(hasCap(model, 'tools') ? [] : REACT_MORE)];
    const said = intentText(asked); // the same words in English, for a message in another language
    const want = TOOL_TRIGGERS.filter(([, re]) => re.test(asked) || re.test(said)).map(([n]) => n);
    want.push(...namedTools(asked, all)); { const kind = officeIntent(asked) || officeIntent(said); if (kind && Object.hasOwn(OFFICE_TOOL, kind)) want.push(OFFICE_TOOL[kind][0]); } // (an Excel file: a model that doesn't see the tool says it can't make one)
    if (buildRequest(s)) want.push('package_app');
    // A model asked about a picture (blind model on any picture question; vision model on precision/diff/zoom/measurement): built-in vision comes loaded.
    const hasPicRef = chatHasImages(s) || /\.(png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/i.test(asked);
    if (hasPicRef && ((!hasCap(model, 'vision') && (VISION_WORDS.test(asked) || VISION_WORDS.test(said))) || (hasCap(model, 'vision') && (VISION_PRECISION_WORDS.test(asked) || VISION_PRECISION_WORDS.test(said))))) want.push('look_at_image');
    if (hasPicRef && colorPickIntent(asked, said)) want.push('pick_color'); // the hidden colour picker (public/plugins/colorpick.js)
    want.push(...mcpWanted(asked, mcpServersOf(s).map((x) => ({ ...x, toolDefs: (x.toolDefs || []).filter((d) => all.includes(d.name)) }))));
    return want.filter((n) => all.includes(n));
  }
  // Guides the message clearly calls for: named in the prompt as a pointer, and the model loads them (find_guide).
  const GUIDE_HINTS = [
    ['big-projects', /\b(whole|entire|this|the|my)\s+(project|codebase|code ?base|repo|repository|monorepo)\b|\b(scan|explore|understand|map|audit|review|go through|look through)\b[^.!?\n]{0,30}\b(project|codebase|repo|folder)\b/i],
    ['honest-testing', /\b(tests?|failing|pytest|jest|vitest|mocha|unit ?tests?|test suite|spec)\b/i],
    ['git-github', /\b(git|commit|branch|merge|rebase|pull request|github|gh pr)\b/i],
    ['run-and-verify', /\b(server|localhost|api|endpoint|run it|start it|does it work|check (it|that it) works)\b/i],
    ['schedule-automation', /\b(every (day|morning|evening|hour|week)|schedule|daily|weekly|recurring|automation)\b/i],
    ['visual-artifacts', /\b(diagram|flowchart|mermaid|chart|visuali[sz]e|infographic)\b/i],
    ['e2e-tests', /\b(e2e|end[- ]to[- ]end|ui tests?|browser tests?|click[- ]through tests?|run_e2e)\b|\.test\.md\b/i],
    ['reverse-engineer-anything', REA_WORDS],
  ];
  function guideHints(s, asked, guides, uiTurn) {
    if (!asked || asked.length > 4000) return [];
    const have = new Set(guides);
    const loaded = skillsUsedIn(s); // already read in this chat: no need to point at it again
    const out = [...(turnGuides.get(s.id) || [])]; // what the server matched for this message (autoGuides)
    if (uiTurn) out.push('good-ui');
    if (buildRequest(s)) out.push('update-and-installer');
    const said = intentText(asked);
    for (const [name, re] of GUIDE_HINTS) if (re.test(asked) || re.test(said)) out.push(name);
    return [...new Set(out)].filter((n) => have.has(n) && !loaded.has(n)).slice(0, 3);
  }
  // Skills used without asking: every message is matched against the skills' names and descriptions. One the user
  // names ("grill me", "good-ui", "REA") is loaded right away, as a find_guide call the harness makes, so the AI reads
  // it for sure; a good match is pointed to in the prompt (guideHints) and the AI loads it when it gets there.
  const turnGuides = new Map(); // chat id -> guide names this message fits
  async function autoGuides(s, run) {
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const text = lastUser ? userWords(lastUser) : '';
    turnGuides.delete(s.id);
    if (!text.trim() || text.length > 4000) return;
    let r = null;
    try { r = await api('/api/guides/match', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, text }), signal: run.ac.signal }); } catch { return; }
    const matches = r?.matches || [];
    turnGuides.set(s.id, matches.filter((x) => x.explicit || x.score >= 6).map((x) => x.name));
    const load = matches.find((x) => x.explicit && !skillsUsedIn(s).has(x.name));
    if (load) await loadGuideNow(s, run, load.name, true);
  }
  // A picture, a video or 3D asked for: its craft guide (skills/picture-craft, video-craft, 3d-craft) comes loaded once per
  // chat, before the model starts, so even a small model draws like it has done it before. Also in light turns.
  async function autoCraftGuide(s, run) {
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const text = lastUser ? userWords(lastUser) : '';
    if (!text.trim() || text.length > 4000) return;
    for (const guide of craftGuidesFor(text, intentText(text))) if (!skillsUsedIn(s).has(guide)) await loadGuideNow(s, run, guide, false);
  }
  // The harness reads a guide for the AI: a find_guide call of its own, shown in the chat like the AI's. named: the user
  // named it (its model and thinking level apply too); otherwise a guide that is not there (turned off) is skipped.
  async function loadGuideNow(s, run, name, named) {
    const tc = { id: uid(), name: 'find_guide', args: { query: name } };
    let r = null; let out = '';
    try { r = await api('/api/tools/find_guide', { method: 'POST', body: JSON.stringify({ args: tc.args, workspace: s.workspace, sessionId: s.id, preset: permOf(s) }), signal: run.ac.signal }); } catch (e) { if (e.name === 'AbortError') throw e; out = `Error: ${e.message}`; }
    if (!named && !r?.meta?.skill) return;
    const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: s.model ? { ...s.model } : null, ts: Date.now(), auto: true };
    s.messages.push(asst);
    if (state.current?.id === s.id) appendMessageEl(s, asst);
    if (r) {
      try { if (r.meta?.skill) r = await useSkill(s, run, asst, r, named); out = String(r.output || ''); } catch (e) { if (e.name === 'AbortError') throw e; out = `Error: ${e.message}`; }
    }
    s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'find_guide', content: out, ok: !/^Error:/.test(out), ts: Date.now() });
    scheduleUpdate(s, asst); touch(s);
  }

  return {
    autoCraftGuide, autoGuides, downloadRule, folderLine, guideHints, hiddenRead, modeNotes, triggeredTools, turnStudio,
  };
}
