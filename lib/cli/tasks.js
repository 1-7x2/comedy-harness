// /tasks in the terminal and in an IDE, where there is no Terms tab: what runs and ran in this chat, what one of them
// printed, Stop, and Clear. The list is the tab's own (lib/tasks.js), so it is the same everywhere.
import { stripAnsi, theme as C } from '../cli-ui.js';

const FIRST = 20; // in the list; "/tasks all" shows every one
const PRINTED = 8000; // characters of what one printed; "/tasks <id> all" shows all that is kept

const oneLine = (s, max) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const inCode = (s) => (s.includes('`') ? s : `\`${s}\``);
// What it printed, as a screen shows it: no colors or other codes, and a line that was written over (a progress bar) as
// it ended.
export const asShown = (s) => stripAnsi(s).replace(/\r+\n/g, '\n').replace(/[^\n]*\r/g, '').replace(/[^\n\t\P{Cc}]/gu, '').trimEnd();
// A Markdown code block around any text: its fence is longer than every row of ` in it.
const block = (text, lang = '') => { const f = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1))); return `${f}${lang}\n${text}\n${f}`; };

// arg: nothing (the newest), all, an id (and "all" for everything it printed), stop (and an id), clear.
export async function tasksCommand(arg, { srv, chat, workspace, cliAgo, say, sayMd, sayErr }) {
  const [first = '', second = ''] = String(arg || '').trim().split(/\s+/); const word = first.toLowerCase(); const all = second.toLowerCase() === 'all';
  const went = (t) => `${srv.taskWent(t)}${t.status === 'running' ? '' : `, ${cliAgo(t.completedAt || t.createdAt)}`}`;
  const none = (id) => sayErr(`There is no task “${id.slice(0, 80)}” here: /tasks lists them`);

  if (!word || word === 'all') {
    const rows = await srv.tasksOf(chat); if (!rows.length) return say('Nothing has run in this chat yet');
    const shown = word ? rows : rows.slice(0, FIRST); const older = rows.length - shown.length;
    const lines = shown.map((t) => `- \`${t.id}\` · ${went(t)} · ${t.title ? `${oneLine(t.title, 80)}: ` : ''}${inCode(oneLine(t.command, 100))}`);
    return sayMd(`**Background Tasks in This Chat**\n\n${lines.join('\n')}\n\n${older ? `${older} older: /tasks all\n\n` : ''}What one printed: /tasks id. Stop one: /tasks stop id. Clear the finished ones: /tasks clear.`);
  }

  if (word === 'stop') {
    if (second && !all) {
      const t = await srv.taskOf(second, chat); if (!t) return none(second);
      if (t.status !== 'running') return say(`It had already ended: ${srv.taskWent(t)}`);
      if (!t.here) return sayErr('It runs in another window of Comedy Harness, so it can only be stopped there');
      await srv.runManageTask({ action: 'kill', task_id: t.id }, workspace, chat); return say(`Stopped “${oneLine(t.title || t.command, 60)}”`);
    }
    const n = (await srv.tasksOf(chat)).filter((t) => t.status === 'running' && t.here).length; if (!n) return say('No task to stop');
    await srv.runManageTask({ action: 'kill_all' }, workspace, chat); return say(n === 1 ? 'Stopped 1 task' : `Stopped ${n} tasks`);
  }

  if (word === 'clear') {
    const n = (await srv.tasksOf(chat)).filter((t) => t.status !== 'running').length; if (!n) return say('No finished task to clear');
    await srv.runManageTask({ action: 'clear' }, workspace, chat); return say(`Cleared ${n === 1 ? '1 finished task' : `${n} finished tasks`}, with what ${n === 1 ? 'it' : 'they'} printed`);
  }

  const t = await srv.taskOf(first, chat); if (!t) return none(first);
  const text = asShown(t.output); let from = all ? 0 : Math.max(0, text.length - PRINTED); if (from) from = text.indexOf('\n', from) + 1 || from; // (from where a line starts)
  const printed = text.slice(from) || (t.status === 'running' ? 'It hasn’t printed anything yet' : 'It printed nothing');
  const notes = [
    from ? `${from.toLocaleString('en-US')} earlier characters: /tasks ${t.id} all` : t.dropped ? `Its first ${t.dropped.toLocaleString('en-US')} characters are no longer kept` : '',
    t.status === 'running' && t.here ? `Stop it: /tasks stop ${t.id}` : '',
  ].filter(Boolean).join('\n');
  const title = oneLine(t.title || t.id, 140); const command = String(t.command || '').trim();
  return say(
    `**${title}** · ${went(t)}\n\n${block(command, 'sh')}\n\n${text ? block(printed) : printed}${notes ? `\n\n${notes}` : ''}`,
    `${C.bold}${C.accent}${title}${C.reset} ${C.muted}· ${went(t)}${C.reset}\n${C.accentSoft}$ ${command}${C.reset}\n\n${text ? printed : `${C.muted}${printed}${C.reset}`}${notes ? `\n\n${C.dim}${notes}${C.reset}` : ''}`,
  );
}
