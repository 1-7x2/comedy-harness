// The chats of a folder in the terminal: the list, finding one, and the step that comes next. Moved out of cli.js.
import { doctorSkills, fill as fillFinding } from '../skills.js';
import { theme as C } from '../cli-ui.js';
import { recapSentences } from '../../public/turnend.js';

export function createChatList({ CLI_TOOL_DEFS, cliAgo, srv, live }) {
  // The chats in a folder, newest first (the app's and the terminal's). Archived chats are hidden unless asked for
  // (comedy sessions --archived); resuming one by id still works.
  async function cliChatsIn(workspace, { archived = false } = {}) {
    const key = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    return (await srv.allSessions()).filter((s) => !s.subagent && !!s.archived === archived && key(s.workspace) === key(workspace) && (s.messages || []).some((m) => m.role === 'user'))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updated || 0) - (a.updated || 0));
  }

  // The next-step box at the end of a job: the recap, then the question with its answers (1 or 2 at the prompt).
  function cliNextStep(box) {
    const recap = box.by === 'harness' ? recapSentences(box).join(' ') : box.recap;
    const width = Math.max(40, Math.min(96, (process.stdout.columns || 80) - 6));
    const wrap = (t) => { const out = []; let cur = ''; for (const w of String(t).split(/\s+/)) { if ((cur + ' ' + w).trim().length > width) { out.push(cur); cur = w; } else cur = `${cur} ${w}`.trim(); } if (cur) out.push(cur); return out; };
    const lines = [...(recap ? wrap(recap).map((l) => `${box.by === 'harness' ? C.muted : C.text}${l}${C.reset}`) : [])];
    if (box.ask) lines.push(...wrap(box.ask).map((l) => `${C.bold}${C.text}${l}${C.reset}`), ...(box.actions || []).map((x, i) => `  ${C.accentSoft}${i + 1}.${C.reset} ${C.text}${x}${C.reset}${i === 0 ? ` ${C.dim}(recommended)${C.reset}` : ''}`));
    if (!lines.length) return;
    console.log(`\n${C.rule}\u256d\u2500${C.reset} ${C.dim}Next Step${C.reset}\n${lines.map((l) => `${C.rule}\u2502${C.reset} ${l}`).join('\n')}\n${C.rule}\u2570\u2500${C.reset}${box.ask && box.actions?.length ? ` ${C.dim}type 1${box.actions.length > 1 ? ' or 2' : ''} to answer${C.reset}` : ''}`);
    live.cliNextActions = box.ask ? [...(box.actions || [])] : [];
  }

  // The check-up of every skill here (lib/skills.js), the same as the app's /skill-doctor.
  function cliSkillDoctor(workspace) {
    const cust = srv.discoverCustomizations(workspace);
    const known = new Set([...Object.keys(srv.tools), ...CLI_TOOL_DEFS.map((t) => t.name)]);
    const findings = doctorSkills(cust.skills, cust.shadowed || [], { known: (t) => known.has(t) || /^(mcp|rea)_/.test(t), agents: (cust.agents || []).map((a) => a.name) });
    const color = { problem: C.bad, warning: C.warn, note: C.dim };
    console.log(`${C.bold}${C.accent}Skill Check-Up:${C.reset} ${cust.skills.length} skills, ${findings.length} findings (${findings.filter((f) => f.level === 'problem').length} problems)`);
    let last = '';
    for (const f of findings) {
      if (f.skill !== last) { console.log(`  ${C.accentSoft}${f.skill}${C.reset}`); last = f.skill; }
      console.log(`    ${color[f.level] || ''}${f.level}:${C.reset} ${fillFinding(f)}`);
    }
    if (!findings.length) console.log('  Every skill looks fine.');
  }

  // /sessions and comedy sessions: the chats in this folder (--archived: the archived ones instead).
  async function cliListChats(workspace, current, { archived = false, all = false } = {}) {
    const list = await cliChatsIn(workspace, { archived });
    if (!list.length) { console.log(archived ? 'No archived chats in this folder' : 'No chats in this folder yet'); return; }
    for (const s of all ? list : list.slice(0, 25)) console.log(`  ${s.id === current ? `${C.accent}*${C.reset}` : ' '} ${C.accentSoft}${s.id}${C.reset}  ${s.title || 'Chat'} ${C.dim}· ${cliAgo(s.updated || 0)} · ${(s.messages || []).filter((m) => m.role === 'user').length} messages${s.pinned ? ' · pinned' : ''}${s.source === 'cli' ? ' · terminal' : ''}${s.archived ? ' · archived' : ''}${(s.tags || []).length ? ` · tags: ${s.tags.join(', ')}` : ''}${C.reset}`);
    if (!all && list.length > 25) console.log(`${C.dim}The newest 25 of ${list.length}. All of them: ${current ? '/sessions all' : 'comedy sessions --all'}${C.reset}`);
    console.log(`${C.dim}Continue one with: comedy --resume <id>  (or /resume <id>)${C.reset}`);
  }
  // Shared chat management for `comedy sessions` and `/sessions`, `/search`, `/pin`, `/delete`.
  async function cliFindSession(ref, workspace) {
    const raw = String(ref || '').trim();
    if (!raw) return { session: null, error: 'A chat id is required.' };
    const exact = await srv.readSession(raw).catch(() => null);
    if (exact) return { session: exact };
    const all = (await srv.allSessions()).filter((s) => !s.subagent);
    const key = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const hits = all.filter((s) => s.id.startsWith(raw));
    if (hits.length === 1) return { session: hits[0] };
    const inWs = hits.filter((s) => key(s.workspace) === key(workspace));
    if (inWs.length === 1) return { session: inWs[0] };
    if (hits.length > 1) return { session: null, error: `More than one chat starts with “${raw}”: give a longer id.` };
    return { session: null, error: `No chat with id “${raw}”` };
  }

  return { cliChatsIn, cliFindSession, cliListChats, cliNextStep, cliSkillDoctor };
}
