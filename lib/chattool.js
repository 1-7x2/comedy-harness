// manage_chats (roadmap item T69): the AI tidies up the user's chats: a name, tags, the pin, the archive, a project, and Recently Deleted.
// Before, "rename this chat" brought the tools that rename code, branches and files. Everything but deleting can be put back the same way, so
// it runs like the app's own clicks. Deleting asks in every permission preset, Turbo too, with the names of the chats in the question, and the
// chats wait 30 days in Recently Deleted.
import { folderChanged } from '../public/extrafolders.js';
import { isUnnamed } from '../public/chattitle.js';
import { KEEP_DAYS } from './trash.js';

const DAY = 864e5; const MOST = 200; const SHOWN = 40;
const ACTIONS = ['list', 'rename', 'tag', 'untag', 'pin', 'unpin', 'archive', 'unarchive', 'move', 'delete', 'restore'];
const SAME = { find: 'list', search: 'list', show: 'list', get: 'list', title: 'rename', name: 'rename', add_tag: 'tag', tags: 'tag', remove_tag: 'untag', remove: 'delete', trash: 'delete', undelete: 'restore', project: 'move', move_to_project: 'move' };
const low = (t) => String(t ?? '').normalize('NFC').trim().toLowerCase();
const listOf = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).flatMap((x) => (typeof x === 'object' ? [x?.id ?? x?.title ?? ''] : [x])).map((x) => String(x).trim()).filter(Boolean);
const tagList = (v) => listOf(v).flatMap((t) => t.split(/[,\n]+/)).map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
const nameOf = (c) => (isUnnamed(c.title) ? 'New Chat' : String(c.title || 'Untitled'));
const ago = (ms) => { const d = Math.floor(ms / DAY); const h = Math.floor(ms / 36e5); return d > 60 ? `${Math.round(d / 30)} months ago` : d > 1 ? `${d} days ago` : d === 1 ? 'yesterday' : h > 1 ? `${h} hours ago` : h === 1 ? 'an hour ago' : 'just now'; };
const TELL = '\n(Tell the user in one sentence what was done.)'; // (a small model stops without a word after a call like this)
const many = (n) => `${n} chat${n === 1 ? '' : 's'}`;

// chats(): every chat of the user, as summarize() in lib/chatstore.js gives them. change(id, fn): the saved chat, changed and written. tags(list):
// as the app keeps them. projects(): [{ id, name, path }]. projectOf(folder): the project of a folder. put, back, gone: Recently Deleted.
// card: the question in the window; in the terminal and in an IDE ctx.confirm asks.
export function createChatTool({ chats, change, tags: clean, projects, projectOf, put, back, gone, card, now = Date.now }) {
  const projectName = (c) => (c.noProject || !c.workspace ? '' : projectOf(c.workspace)?.name || '');
  // (its id only when another chat has the same name: a small model read every id out to the user)
  const line = (c, here, twins) => `- "${nameOf(c)}"${twins.has(low(nameOf(c))) ? ` (id ${c.id})` : ''}: ${ago(now() - (c.updated || 0))}, ${c.messageCount || 0} message${c.messageCount === 1 ? '' : 's'}${[c.id === here && 'this chat', c.pinned && 'pinned', c.archived && 'archived', c.tags?.length && `tags: ${c.tags.join(', ')}`, projectName(c) && `project: ${projectName(c)}`].filter(Boolean).map((x) => `; ${x}`).join('')}`;
  // One chat by its id, its name, or some words of its name. several: [] when more than one fits.
  function one(ref, all, here) {
    const want = low(ref).replace(/^[“"'#]+|[”"']+$/g, ''); if (/^(?:this|this chat|current|current chat|the current chat|here|active)$/.test(want)) return { hit: all.find((c) => c.id === here), isHere: true };
    const byId = all.find((c) => low(c.id) === want) || (want.length >= 6 ? all.filter((c) => low(c.id).startsWith(want)) : []).find((_, i, l) => l.length === 1); if (byId) return { hit: byId };
    for (const fits of [all.filter((c) => low(nameOf(c)) === want), all.filter((c) => low(nameOf(c)).includes(want)), all.filter((c) => want.split(/\s+/).every((w) => low(nameOf(c)).includes(w)))]) if (fits.length) { const others = fits.filter((c) => c.id !== here); const left = others.length ? others : fits; return left.length === 1 ? { hit: left[0] } : { several: left }; } // (a new chat is called like its first message: "delete my chat about pizza" fits itself)
    return {};
  }
  // Several fit: their names, and the id only where a name is there twice
  const which = (list) => { const names = list.map((c) => low(nameOf(c))); const twice = names.some((n, i) => names.indexOf(n) !== i); return `${list.slice(0, 8).map((c) => `"${nameOf(c)}"${twice ? ` (id ${c.id})` : ''}`).join(', ')}${list.length > 8 ? ', …' : ''}. Take the one the user means by its full name${twice ? ' or id' : ''}, or ask them which one, by name.`; };
  const filters = (a) => ({ words: low(a.query).split(/\s+/).filter(Boolean), days: Number(a.older_than) || 0, tag: low(a.with_tag).replace(/^#/, ''), archived: a.archived === true || a.archived === 'true' });
  function filtered(all, f) { return all.filter((c) => (!f.words.length || f.words.every((w) => `${low(nameOf(c))} ${(c.tags || []).map(low).join(' ')} ${low(projectName(c))}`.includes(w))) && (!f.days || now() - (c.updated || 0) >= f.days * DAY) && (!f.tag || (c.tags || []).some((t) => low(t) === f.tag))); }

  async function asked(list, ctx) {
    if (ctx?.preset === 'dontask') return false; const names = list.map(nameOf); const some = names.slice(0, 12).map((n) => `“${n}”`).join(', ') + (names.length > 12 ? ` and ${names.length - 12} more` : '');
    if (ctx?.confirm) return !!(await ctx.confirm({ question: `Move ${list.length === 1 ? 'this chat' : `these ${list.length} chats`} to Recently Deleted: ${some}?`, tool: 'manage_chats', input: { action: 'delete', chats: names }, reason: 'DELETING CHATS' }));
    return (await card({ kind: 'chats', name: names[0], names, why: String(names.length), schema: { type: 'object', properties: {} }, signal: ctx?.signal }))?.action === 'accept';
  }

  async function manage_chats(args = {}, _ws, ctx) {
    // (qwen3.5:4b left the action out: what the rest of the call says is taken, and without that it is only the list)
    const said = low(args.action || (args.title ? 'rename' : args.tags ? 'tag' : args.project ? 'move' : 'list')); if (!args.action && said === 'list' && !args.query && typeof args.chat === 'string') args = { ...args, query: args.chat }; const action = ACTIONS.includes(said) ? said : SAME[said]; if (!action) throw new Error(`action "${args.action}" is not one of ${ACTIONS.join(', ')}.`);
    const here = ctx?.sessionId || ''; const refs = [...listOf(args.chats), ...listOf(args.chat)]; if (args.query && !refs.length && ['rename', 'tag', 'move'].includes(action) && [args.title, tagList(args.tags).join(' '), args.project].some((x) => x && low(x) === low(args.query).replace(/^#/, ''))) args = { ...args, query: '' }; const f = filters(args); // (the new tag written down twice: it doesn't say which chats)
    if (action === 'restore' || (action === 'list' && (args.deleted === true || args.deleted === 'true'))) {
      const bin = await gone(); if (action === 'list') return { text: bin.length ? `${many(bin.length)} in Recently Deleted, kept for ${KEEP_DAYS} days:\n${bin.slice(0, SHOWN).map((c) => `- "${nameOf(c)}", deleted ${ago(now() - c.deletedAt)}`).join('\n')}` : 'Recently Deleted is empty.' };
      if (!refs.length) throw new Error('chat is required: the name or id of a chat in Recently Deleted (action list with deleted true shows them).');
      const done = []; for (const ref of refs) { const { hit, several } = one(ref, bin, ''); if (!hit) throw new Error(several ? `"${ref}" fits ${many(several.length)} there: ${which(several)}` : `There is no chat "${ref}" in Recently Deleted.`); done.push(await back(hit.id)); }
      return { text: `Back in the list: ${done.map((c) => `"${nameOf(c)}"`).join(', ')}.`, meta: { chatsChanged: done.map((c) => ({ id: c.id, patch: {} })) } };
    }
    const all = (await chats()).sort((a, b) => (b.updated || 0) - (a.updated || 0)); const seen = new Set(); const twins = new Set(); for (const c of all) { const n = low(nameOf(c)); if (seen.has(n)) twins.add(n); seen.add(n); }
    if (action === 'list') {
      const shown = filtered(all, f).filter((c) => (f.archived ? c.archived : f.words.length || f.tag ? true : !c.archived)); const away = all.filter((c) => c.archived).length;
      const head = `${many(shown.length)}${f.archived ? ' in the archive' : ''}${f.words.length ? ` with "${args.query}" in the name, a tag or the project` : ''}${f.days ? `, not used for ${f.days} days or longer` : ''}${shown.length > SHOWN ? `, the newest ${SHOWN} are shown` : ''}`;
      return { text: shown.length ? `${head}:\n${shown.slice(0, SHOWN).map((c) => line(c, here, twins)).join('\n')}${!f.archived && !f.words.length && away ? `\n${many(away)} more in the archive (archived true shows them).` : ''}` : `${head}.${f.words.length ? ' search_chats looks into what was said in them.' : ''}` };
    }
    // Which ones: named ones, all that fit the words or the age, or this chat.
    const byFilter = !refs.length || refs.every((r) => /^(?:all|all chats|every|everything|\*)$/i.test(r)); const narrowed = f.words.length || f.days || f.tag; let picked = []; let kept = 0;
    if (byFilter && (narrowed || refs.length)) {
      if (action === 'rename') throw new Error('rename needs one chat: give its name or id in chat.');
      const wanted = filtered(all, f).filter((c) => (action === 'unarchive' || f.archived ? c.archived : !c.archived)); // (the archive is out of sight: what is in there is only touched when it is asked for)
      const sweeping = ['archive', 'delete'].includes(action);
      picked = sweeping ? wanted.filter((c) => c.id !== here && !c.pinned) : wanted; kept = wanted.length - picked.length; if (!picked.length) return { text: `No chat fits.${kept ? ' This chat and pinned ones are left alone unless you name them.' : ''} Nothing changed.` };
    } else if (refs.length) {
      for (const ref of refs) { const { hit, several, isHere } = one(ref, all, here); if (!hit) throw new Error(several ? `"${ref}" fits ${many(several.length)}: ${which(several)} Nothing changed.` : isHere ? 'This chat is not saved yet. Nothing changed.' : `There is no chat "${ref}". action list shows them, and search_chats finds one by what was said in it. Nothing changed.`); if (!picked.includes(hit)) picked.push(hit); }
    } else { const me = all.find((c) => c.id === here); if (!me) throw new Error('chat is required: the name or id of a chat (action list shows them).'); picked = [me]; }
    if (picked.length > MOST) throw new Error(`That would be ${many(picked.length)}, and one call does at most ${MOST}. Narrow it with query or older_than. Nothing changed.`);
    const names = `${picked.slice(0, 12).map((c) => `"${nameOf(c)}"`).join(', ')}${picked.length > 12 ? ` and ${picked.length - 12} more` : ''}`; const left = kept ? ' This chat and pinned ones were left alone.' : '';

    if (action === 'delete') {
      if (picked.some((c) => c.id === here)) throw new Error('This is the chat you are working in, so it can\'t be deleted from here. Tell the user: a right click on it in the list on the left, then Delete (terminal: comedy sessions delete). Nothing was deleted.');
      if (!(await asked(picked, ctx))) throw Object.assign(new Error(`Nothing was deleted: the user declined it, or nobody was there to say yes. Don't try again in this answer.`), { refused: true });
      const done = []; const bad = []; for (const c of picked) { try { if (await put(c.id)) done.push(c.id); else bad.push(nameOf(c)); } catch (e) { bad.push(`${nameOf(c)} (${e.message})`); } }
      return { text: `${done.length ? `Moved ${many(done.length)} to Recently Deleted: ${names}. ${done.length > 1 ? 'They stay' : 'It stays'} there for ${KEEP_DAYS} days, and the user can bring ${done.length > 1 ? 'them' : 'it'} back from there.` : ''}${bad.length ? ` Not deleted: ${bad.join(', ')}.` : ''}${left}`.trim() + TELL, meta: { chatsGone: done } };
    }
    let does; let what; let pid;
    if (action === 'rename') {
      if (picked.length > 1) throw new Error('rename takes one chat at a time.'); const title = String(args.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!title) throw new Error('title is required: the new name of the chat.');
      if (title === picked[0].title) return { text: `The chat is called "${title}" already. Nothing changed.` }; does = (s) => { s.title = title; }; what = `Renamed "${nameOf(picked[0])}" to "${title}".`;
    } else if (action === 'tag' || action === 'untag') {
      const list = tagList(args.tags); if (action === 'tag' && !list.length) throw new Error('tags is required: one or more, like "work, ideas".'); const off = new Set(list.map(low));
      does = action === 'tag' ? (s) => { s.tags = clean([...(s.tags || []), ...list]); } : (s) => { s.tags = list.length ? (s.tags || []).filter((t) => !off.has(low(t))) : []; };
      what = action === 'tag' ? `Tagged ${names} with ${list.map((t) => `#${t}`).join(' ')}.` : `Took ${list.length ? list.map((t) => `#${t}`).join(' ') : 'all tags'} off ${names}.`;
    } else if (action === 'pin' || action === 'unpin') { const on = action === 'pin'; does = (s) => { s.pinned = on; if (on) s.archived = false; }; what = `${on ? 'Pinned' : 'Unpinned'} ${names}.`; } else if (action === 'archive' || action === 'unarchive') {
      const on = action === 'archive'; does = (s) => { s.archived = on; if (on) { s.pinned = false; s.archivedAt = now(); } }; what = on ? `Archived ${picked.length > 1 ? `${many(picked.length)}: ` : ''}${names}. ${picked.length > 1 ? 'They stay' : 'It stays'} for good: the list on the left leaves ${picked.length > 1 ? 'them' : 'it'} out, and Show Archived there shows ${picked.length > 1 ? 'them' : 'it'}.` : `Took ${names} out of the archive.`;
    } else {
      const want = low(args.project); if (!want) throw new Error('project is required: the name of a project, or "none" to take the chat out of its project.'); const list = projects();
      if (/^(?:none|no project|no|chats|out|-)$/.test(want)) { does = (s) => { s.noProject = true; }; pid = ''; what = `Moved ${names} out of its project, to Chats.`; } else {
        const fits = [list.filter((p) => low(p.id) === want || low(p.name) === want || low(p.path) === want), list.filter((p) => low(p.name).includes(want))].find((l) => l.length) || [];
        if (fits.length !== 1) throw new Error(fits.length ? `"${args.project}" fits ${fits.length} projects: ${fits.map((p) => p.name).join(', ')}. Nothing changed.` : `There is no project "${args.project}".${list.length ? ` There are: ${list.map((p) => p.name).join(', ')}.` : ' There are none yet: the user makes one with New Project (terminal: comedy projects add).'} Nothing changed.`);
        const [p] = fits; pid = p.id; does = (s) => { const from = s.workspace; s.workspace = p.path; delete s.noProject; delete s.noFolder; folderChanged(s, from); }; what = `Moved ${names} into the project ${p.name}. ${picked.length > 1 ? 'They work' : 'It works'} in its folder now: ${p.path}`;
      }
    }
    const changed = []; const bad = [];
    for (const c of picked) { try { const s = await change(c.id, does); if (!s) { bad.push(nameOf(c)); continue; } changed.push({ id: c.id, patch: action === 'rename' ? { title: s.title } : action === 'move' ? {} : { tags: s.tags || [], pinned: !!s.pinned, archived: !!s.archived }, ...(pid !== undefined ? { project: pid } : {}) }); } catch (e) { bad.push(`${nameOf(c)} (${e.message})`); } }
    if (!changed.length) throw new Error(`Nothing changed: ${bad.join(', ')} could not be read.`);
    return { text: `${what}${bad.length ? ` Not changed: ${bad.join(', ')}.` : ''}${left}${TELL}`, meta: { chatsChanged: changed } };
  }
  return { manage_chats };
}
