// What a message set in motion besides the chat and its files: programs left running, what was remembered, what was scheduled.
// Rewind takes that back, too (public/rewind.js in the window, lib/cli/rewind.js in the terminal).
//   look({ chat, since, msgs })  what there is, for the question before: { tasks: [{ id, title, command }], memory: [text], automations: [{ id, name }] }
//   undo({ chat, since, msgs, automations })  does it. msgs: the ids of the messages that go. automations: ones the AI changed or deleted, as they were before.
// since: when the message was sent. Everything of this chat that is newer goes: a command that ended leaves the chat's list of what ran,
// one that still runs is stopped first. Nothing of another chat is touched. phone: Comedy Chat, which only has memory of all this. What
// else is there came from a PC (Import All), so it stays as it is.
export function createRewindWorld({ backgroundTasks, tasksOf, stopTask, forgetTask, memory, getSettings, saveAutomations, phone = false }) {
  const mine = (chat, since) => (phone ? [] : getSettings().automations || []).filter((a) => a.chat && a.chat === chat && a.created >= since);
  const own = (chat, since) => (phone ? [] : [...backgroundTasks.values()]).filter((t) => String(t.sessionId || '') === chat && t.createdAt >= since);
  const asked = ({ chat, since }) => { const c = String(chat || ''); const s = Number(since); if (!c || !(s > 0)) throw new Error('Which chat, and since when?'); return [c, s]; };
  const ids = (o) => (Array.isArray(o.msgs) ? o.msgs.map(String).slice(0, 5000) : null);
  return {
    async look(o) {
      const [chat, since] = asked(o); const running = own(chat, since).filter((t) => t.status === 'running');
      return { tasks: running.map((t) => ({ id: t.id, title: t.title || '', command: String(t.command || '').slice(0, 300) })), memory: await (await memory()).broughtSince({ chat, since, msgs: ids(o) }), automations: mine(chat, since).map((a) => ({ id: a.id, name: a.name })) };
    },
    async undo(o) {
      const [chat, since] = asked(o); const tasks = own(chat, since); let stopped = 0;
      for (const t of tasks) { if (t.status === 'running') { stopTask(t); stopped++; } }
      for (const end = Date.now() + 3000; Date.now() < end && tasks.some((t) => t.process && t.process.exitCode === null && t.process.signalCode === null);) await new Promise((r) => { setTimeout(r, 50); }); // (its files are put back next, and Windows keeps open ones)
      for (const t of phone ? [] : await tasksOf(chat)) if (t.createdAt >= since) await forgetTask(t);
      const { forgot } = await (await memory()).takeBack({ chat, since, msgs: ids(o) });
      const gone = new Set(mine(chat, since).map((a) => a.id)); const before = new Map((!phone && Array.isArray(o.automations) ? o.automations : []).filter((a) => a && typeof a.id === 'string' && !gone.has(a.id)).map((a) => [a.id, a]));
      if (gone.size || before.size) { const now = getSettings().automations || []; const list = now.filter((a) => !gone.has(a.id)).map((a) => before.get(a.id) || a); const have = new Set(list.map((a) => a.id)); await saveAutomations([...list, ...[...before.values()].filter((a) => !have.has(a.id))]); }
      return { stopped, forgot, automations: gone.size + before.size };
    },
  };
}
