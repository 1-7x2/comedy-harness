// The chat a terminal run leaves behind for the app, and the earlier chats it can go on with, moved out of cli.js.
import { NEW_CHAT, isUnnamed } from '../../public/chattitle.js';
import { theme as C } from '../cli-ui.js';
import { steerNote } from '../../public/steering.js';
import { quotesNote } from '../../public/messagebox.js';
import { attachedTexts } from '../../public/attachedtext.js';

export function createCliRecorder({
  CLI_RUN, appendMessage, branchFrom, buildAttachmentParts, cliId, cliLimit, cliOllamaCaps, ensureIds, numberImages,
  pathTo, srv, supportsVision, switchTo, live,
}) {
  function cliRecorder({ workspace, model, mode, perm, noSave, from, title, automation, id }) {
    const s = from || {
      id: id || srv.newId(), title: title || NEW_CHAT, created: Date.now(), updated: Date.now(), source: automation ? 'automation' : 'cli', ...(automation ? { automation: true, automationId: automation } : {}),
      model: model ? { provider: model.provider, name: model.name } : null, mode, think: srv.settings.think || 'on', permission: perm,
      checkoutMode: 'local', workspace: workspace || '', messages: [], activeLeaf: null, todos: [], artifacts: [], fileChanges: [], subagentLogs: [], allowedTools: [], pinned: false,
      ...(workspace ? {} : { noFolder: true, noProject: true }),
    };
    ensureIds(s, { idGen: cliId });
    CLI_RUN.chatId = s.id; // the spend-cap scan excludes this chat: its own run's spend is counted once, live
    let timer = null; let base = from ? s.updated || 0 : undefined; // (what the app writes into the same chat meanwhile stays: writeSession in lib/chatstore.js)
    const save = async () => {
      clearTimeout(timer); timer = null;
      if (noSave || !s.messages.length) return;
      s.updated = Date.now();
      try { await srv.writeSession(s, { base }); base = s.updated; } catch (e) { console.error(`${C.dim}(couldn’t save this chat: ${e.message})${C.reset}`); }
    };
    const soon = () => { if (!timer) timer = setTimeout(save, 1500); };
    return {
      get id() { return s.id; },
      noSave: !!noSave,
      session: s,
      user(text, attachments = [], id = cliId()) {
        const recAtt = Array.isArray(attachments) && attachments.length ? { attachments: attachments.map(({ id: aid, name, mime, kind, format, size, duration, width, height, frames, text: atext, data, no, path: apath, hearing, soundPic, hearingError, pages, scan, cut, files, skipped, sight, sightCompanion, sightSummary }) => ({ id: aid, name, mime, kind, ...(no ? { no } : {}), ...(apath && (kind === 'folder' || hearing || hearingError) ? { path: apath } : {}), ...(hearing ? { hearing } : {}), ...(soundPic ? { soundPic } : {}), ...(sight ? { sight } : {}), ...(sightCompanion ? { sightCompanion } : {}), ...(sightSummary ? { sightSummary } : {}), ...(hearingError ? { hearingError } : {}), ...(format ? { format } : {}), ...(size != null ? { size } : {}), ...(duration != null ? { duration } : {}), ...(width != null ? { width } : {}), ...(height != null ? { height } : {}), ...(Array.isArray(frames) && frames.length ? { frames } : {}), ...(Array.isArray(pages) && pages.length ? { pages } : {}), ...(scan ? { scan } : {}), ...(cut ? { cut } : {}), ...(files != null ? { files } : {}), ...(Array.isArray(skipped) && skipped.length ? { skipped } : {}), ...(atext ? { text: atext } : {}), ...(data ? { data } : {}) })) } : {};
        appendMessage(s, { id, role: 'user', content: text, ...recAtt, ts: Date.now() }, { idGen: cliId });
        if (isUnnamed(s.title)) s.title = text.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Terminal chat';
        soon();
        return id;
      },
      assistant(reply, m, routedFrom = '') {
        const msg = appendMessage(s, { id: cliId(), role: 'assistant', content: reply.content || '', reasoning: reply.reasoning || '', toolCalls: (reply.toolCalls || []).map((t) => ({ id: t.id, name: t.name, args: t.args || {} })),
          model: m ? { provider: m.provider, name: m.name, ...(routedFrom ? { routedFrom } : {}) } : null, ts: Date.now(), ...(reply.usage ? { usage: reply.usage } : {}), ...(reply.thinkingBlocks?.length ? { thinkingBlocks: reply.thinkingBlocks } : {}) }, { idGen: cliId });
        soon();
        return msg;
      },
      drop(msg) { // a reply the harness set aside (public/turnloop.js): out of the saved chat again
        const i = msg ? s.messages.lastIndexOf(msg) : -1;
        if (i < 0) return;
        s.messages.splice(i, 1);
        if (s.activeLeaf === msg.id) s.activeLeaf = msg.parentId ?? null;
        soon();
      },
      tool(tc, content, ok, meta) {
        appendMessage(s, { id: cliId(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: String(content).slice(0, 20000), ok, ts: Date.now(), ...(meta?.shot ? { shot: meta.shot } : {}), ...(meta?.shotSight ? { shotSight: true } : {}), ...(meta?.ranAs ? { ranAs: meta.ranAs } : {}) }, { idGen: cliId }); // the newest screenshot stays in the chat (view_chat_image shows it again), as the app keeps it
        for (const fc of meta?.fileChanges || []) { const k = fc.relPath || fc.path; const i = s.fileChanges.findIndex((x) => (x.relPath || x.path) === k); if (i >= 0) s.fileChanges[i] = { ...fc, status: s.fileChanges[i].status === 'added' ? 'added' : fc.status }; else s.fileChanges.push(fc); }
        if (meta?.artifact) s.artifacts.push(meta.artifact);
        soon();
      },
      branchFrom(messageId, newMsg = null, bOpts = {}) {
        const r = branchFrom(s, messageId, newMsg, { ...bOpts, idGen: cliId });
        soon();
        return r;
      },
      switchTo(leaf) {
        const r = switchTo(s, leaf);
        if (r.ok) soon();
        return r;
      },
      todos(list) { s.todos = list; soon(); },
      // What was sent while the AI worked, where it was read (the app shows it as one of your messages).
      said(items) { // -> the id of the last one: from there on /rewind can go back to it (turn.mid)
        let last = null; for (const x of items) last = appendMessage(s, { id: cliId(), role: 'event', kind: 'steer', steer: typeof x === 'string' ? 'steer' : x.kind || 'steer', content: String(typeof x === 'string' ? x : x.text), from: 'terminal', ts: Date.now() }, { idGen: cliId });
        soon(); return last?.id;
      },
      save,
    };
  }
  // A saved chat (the app's or the terminal's) as the CLI's history: ONLY the active root->leaf path
  // goes to the model (public/sessiontree.js; backward compatible with old linear sessions).
  async function cliHistory(s, model) {
    const out = [];
    const local = model?.provider === 'ollama';
    const active = pathTo(s);
    const results = new Map(active.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
    // An earlier message keeps its attachments, as in the app (attachmentText + buildAttachmentParts): file text and
    // folder trees inline, pictures for a model that sees them, Sound Sheets. The latest few user messages carry full
    // media; older pictures go as a one-line note (Settings: older pictures on request), within the app's size limits.
    const providerInfo = srv.PROVIDER_MAP[model?.provider];
    const modelMeta = providerInfo?.models?.find((x) => x.id === model?.name);
    let capsModel = modelMeta && model?.vision === undefined && !model?.caps ? { ...model, ...(modelMeta.vision ? { vision: 1 } : {}) } : model;
    if (local && capsModel?.vision === undefined && !capsModel?.caps) capsModel = { ...capsModel, caps: await cliOllamaCaps(capsModel) };
    const visionOk = supportsVision(capsModel);
    const numbers = numberImages(active);
    const recentUsers = new Set(active.filter((m) => m.role === 'user' && !m.hidden).slice(-6)); // HIDDEN_NOTES_FOR in the app
    const oldPicsOn = srv.settings.oldPicsOnRequest !== false;
    for (const m of active) {
      if (m.role === 'event' && m.kind === 'steer' && m.from === 'terminal') out.push({ role: 'user', content: steerNote([{ kind: m.steer, text: m.content }]) }); // (the app keeps its own copy as a note)
      else if (m.role === 'user' && !m.hidden) {
        const atts = m.attachments || [];
        const recent = recentUsers.has(m);
        let text = [quotesNote(m.quotes), String(m.content || '')].filter(Boolean).join('\n');
        const texts = new Map(attachedTexts(m, cliLimit(capsModel), { canRead: true })); // (a long one: what fits, public/attachedtext.js)
        for (const a of atts) {
          if (a.kind === 'text') text += `\n\n<attachment name="${a.name}">\n${texts.get(a) ?? ''}\n</attachment>`;
          if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${texts.get(a) ?? ''}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir, find_files and search_files, using full paths.]`;
        }
        const oldPics = !recent && oldPicsOn && visionOk;
        const { parts: mediaParts, textNotes } = buildAttachmentParts(atts, capsModel, { numbers, recent, oldPics, videoFrames: srv.settings?.videoFrames !== false, perPicture: !local, canListen: true });
        for (const note of textNotes) text += `\n\n${note}`;
        const msg = { role: 'user', content: text };
        if (local) { // Ollama's pictures ride beside the text, not as parts between it
          const imgs = mediaParts.filter((p) => p?.type === 'image_url' && p.image_url?.url).map((p) => String(p.image_url.url).replace(/^data:[^,]*,/, ''));
          if (imgs.length) msg.images = imgs;
        } else if (mediaParts.length) {
          msg.content = [{ type: 'text', text: text || ' ' }, ...mediaParts];
        }
        out.push(msg);
      }
      else if (m.role === 'assistant' && !m.hidden) {
        const calls = (m.toolCalls || []).filter((t) => t?.name);
        if (!m.content && !calls.length) continue;
        const msg = { role: 'assistant', content: m.content || '' };
        if (calls.length) msg.tool_calls = local ? calls.map((t) => ({ function: { name: t.name, arguments: t.args || {} } })) : calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args || {}) } }));
        out.push(msg);
        for (const t of calls) {
          const r = results.get(t.id);
          const content = r ? `${String(r.content || '').slice(0, 2000)}${r.ranAs && String(r.content || '').length > 2000 ? `\n…[shortened; all it printed: read_tasks with task_id ${r.ranAs}]` : ''}` : 'Not run (stopped).';
          const tm = local ? { role: 'tool', content, tool_name: t.name } : { role: 'tool', tool_call_id: t.id, content };
          live.toolMeta.set(tm, { name: t.name, args: t.args || {}, ok: r?.ok !== false, order: -1, ...(r?.ranAs ? { ranAs: r.ranAs } : {}) });
          out.push(tm);
        }
      }
    }
    return out;
  }

  return { cliRecorder, cliHistory };
}
