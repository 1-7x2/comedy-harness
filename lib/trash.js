// "Recently Deleted": a chat you delete waits 30 days in <data>/deleted-chats, one file each, and can come back. What was
// kept for it (copies of changed files, screenshots, its scratchpad) waits with it; drop(id) removes that for good.
// Nothing in here is listed, searched or read by a model: those only look at <data>/sessions.
import fsp from 'node:fs/promises';
import path from 'node:path';

const DAY = 864e5; export const KEEP_DAYS = 30;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
export function createTrash({ dir, drop, write, now = Date.now, days = KEEP_DAYS }) {
  const file = (id) => { if (!ID.test(String(id))) throw new Error('bad id'); return path.join(dir, `${id}.json`); };
  const read = async (id) => { try { const x = JSON.parse(await fsp.readFile(file(id), 'utf8')); return x?.chat?.id === id ? x : null; } catch { return null; } };
  async function ids() { try { return (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)); } catch { return []; } }
  return {
    ids,
    // The chat as it is; the caller takes it out of the list. Written whole first, so a full disk loses nothing.
    async put(chat) { await fsp.mkdir(dir, { recursive: true }); await write(file(chat.id), JSON.stringify({ deletedAt: now(), chat })); },
    // Newest first: { id, title, deletedAt, until, messages, workspace, tags }
    async list() {
      const all = await Promise.all((await ids()).map(read));
      return all.filter(Boolean).map(({ deletedAt, chat }) => ({ id: chat.id, title: chat.title || '', deletedAt, until: deletedAt + days * DAY, messages: (chat.messages || []).filter((m) => m.role !== 'tool').length, workspace: chat.workspace || '', tags: chat.tags || [] })).sort((a, b) => b.deletedAt - a.deletedAt);
    },
    // The chat, taken out of here by done() once it is back in the list.
    async take(id) { const x = await read(id); return x ? { chat: x.chat, done: () => fsp.rm(file(id), { force: true }) } : null; },
    async remove(id) { await fsp.rm(file(id), { force: true }); await drop(id); },
    // What waited long enough goes. A file that can't be read goes by its own date. -> how many
    async sweep() {
      let n = 0;
      for (const id of await ids()) {
        const x = await read(id); let at = x?.deletedAt; if (!at) { try { at = (await fsp.stat(file(id))).mtimeMs; } catch { continue; } }
        if (now() - at < days * DAY) continue;
        try { await this.remove(id); n++; } catch { /* in use: next time */ }
      }
      return n;
    },
  };
}
