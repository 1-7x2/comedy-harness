// Pictures and video frames made ready for a model, and what a message says about its files. Moved out of public/app.js.
import { langInfo } from '/i18n.js';
import { crumb, taskGoal, anchorNote, doneSoFar } from '/steer.js';
import { visionAttachmentText, noVisionText, visionDiffText } from '/plugins/vision.js';
import {
  sheetBudget, videoFramesOn, sheetPlan, SHEET_SIDE, SHEET_GAP, SHEET_LABEL, tileTime, tileLabel,
} from '/plugins/videoframes.js';
import { imagesListNote } from '/plugins/imagetags.js';
import { soundSheet } from '/plugins/hearing.js';
import { buildAttachmentParts } from '/wire.js';
import { openSteps } from '/tasklist.js';
import { attachedTexts } from '/attachedtext.js';

export function createModelPictures({
  contextLimit, hasCap, HIDDEN_NOTES_FOR, sentMeanwhile, state, userWords,
}) {
  // ------------------------------------------------------------------ pictures and video frames for the model
  // The hidden picture numbers plugin (public/plugins/imagetags.js) and the video frames plugin (videoframes.js).
  // Contact sheets are drawn in the page before each request (prepareVideoSheets) and kept here, not in the chat:
  // key: video, how many sheets this model gets for it, and its frame count.
  const sheetCache = new Map();
  const sheetKey = (a, allowed) => `${a.id || a.name}|${allowed}|${(a.frames || []).length}`;
  // What buildAttachmentParts needs for one message (recent: one of the latest few user messages).
  function mediaOpts(model, recent, numbers) {
    const allowed = sheetBudget(contextLimit(model), { recent });
    return {
      numbers,
      // Settings → General: pictures more than 6 messages back go as a note; view_chat_image shows one again.
      oldPics: !recent && state.settings.oldPicsOnRequest !== false && hasCap(model, 'tools') && !state.current?.subagent,
      videoFrames: videoFramesOn(state.settings),
      perPicture: model?.provider !== 'ollama', // Ollama's pictures can't have text between them
      sheetsAllowed: allowed,
      sheets: (a) => sheetCache.get(sheetKey(a, allowed)) || null,
    };
  }
  // Which user messages are "recent" (they get every frame that fits; older ones one sheet): the same ones buildMessages
  // gives hidden notes to.
  function recentUsers(s) {
    const users = s.messages.filter((m) => m.role === 'user' && !m.hidden);
    return new Set(users.slice(-HIDDEN_NOTES_FOR));
  }
  // Draw the contact sheets this model will get for the chat's videos (a few ms a sheet; kept while the app is open).
  async function prepareVideoSheets(s, model) {
    if (!videoFramesOn(state.settings) || !hasCap(model, 'vision')) return;
    const recent = recentUsers(s);
    for (const m of s.messages) {
      if (m.role !== 'user' || m.hidden) continue;
      for (const a of m.attachments || []) {
        if (a?.kind !== 'video' || !a.fps || !(a.frames || []).some((f) => f?.data)) continue;
        const allowed = sheetBudget(contextLimit(model), { recent: recent.has(m) });
        const key = sheetKey(a, allowed);
        if (sheetCache.has(key)) { const v = sheetCache.get(key); sheetCache.delete(key); sheetCache.set(key, v); continue; }
        try {
          const plan = sheetPlan(a, allowed);
          const images = [];
          for (const page of plan.pages) images.push(await drawSheet(a, page, plan.grid));
          sheetCache.set(key, { plan, images });
        } catch (e) { console.warn('Could not draw the video sheets:', e); }
        while (sheetCache.size > 24) sheetCache.delete(sheetCache.keys().next().value);
      }
    }
  }
  const loadPic = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('frame did not load')); img.src = src; }); // (not img.decode(): it never settles in a hidden window)
  // One sheet: the frames side by side on a dark ground, each with its tag and time on a black strip under it.
  // The video tools (runVideoTool) draw theirs with it too: a tile can bring its own tag (label) and right-hand text
  // (right), and opts can make the sheet bigger (side), set the JPEG quality, and draw over each tile (overlay).
  async function drawSheet(a, page, [cols, rows], { side = SHEET_SIDE, quality = 0.82, overlay = null } = {}) {
    if (!page.length) return '';
    const pics = await Promise.all(page.map((f) => loadPic(`data:${f.mime || 'image/jpeg'};base64,${String(f.data).replace(/^data:[^,]*,/, '')}`)));
    const fw = pics[0].naturalWidth || 512; const fh = pics[0].naturalHeight || 288;
    const usedRows = Math.min(rows, Math.ceil(page.length / cols));
    const usedCols = page.length < cols ? page.length : cols;
    let tw = fw; let th = fh;
    const fit = Math.min(1, (side - (cols + 1) * SHEET_GAP) / (cols * fw), (side - (rows + 1) * SHEET_GAP - rows * SHEET_LABEL) / (rows * fh));
    tw = Math.max(1, Math.floor(fw * fit)); th = Math.max(1, Math.floor(fh * fit));
    const canvas = document.createElement('canvas');
    canvas.width = usedCols * tw + (usedCols + 1) * SHEET_GAP;
    canvas.height = usedRows * (th + SHEET_LABEL) + (usedRows + 1) * SHEET_GAP;
    const g = canvas.getContext('2d');
    if (!g) return '';
    g.fillStyle = '#3c3c3c'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.font = 'bold 14px "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
    g.textBaseline = 'middle';
    const clip = (text, maxW) => { if (g.measureText(text).width <= maxW) return text; let s = text; while (s.length > 4 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1); return `${s}…`; };
    page.forEach((f, i) => {
      const x = SHEET_GAP + (i % cols) * (tw + SHEET_GAP);
      const y = SHEET_GAP + Math.floor(i / cols) * (th + SHEET_LABEL + SHEET_GAP);
      g.drawImage(pics[i], x, y, tw, th);
      g.fillStyle = '#000'; g.fillRect(x, y + th, tw, SHEET_LABEL);
      g.fillStyle = '#fff';
      const time = f.right ?? tileTime(f.t); const timeW = g.measureText(time).width;
      g.textAlign = 'right'; g.fillText(time, x + tw - 6, y + th + SHEET_LABEL / 2);
      g.textAlign = 'left';
      // The tag keeps its end ("#12 frame"); a long file name gives way first.
      const name = String(a.name || 'video.mp4');
      const tag = f.label || tileLabel(name, f); const room = tw - timeW - 18;
      const tail = tag.startsWith(name) ? tag.slice(name.length) : '';
      const label = g.measureText(tag).width <= room || !tail ? tag : `${clip(name, Math.max(24, room - g.measureText(tail).width))}${tail}`;
      g.fillText(clip(label, room), x + 6, y + th + SHEET_LABEL / 2);
      if (overlay) { g.save(); overlay(g, i, x, y, tw, th); g.restore(); }
    });
    return String(canvas.toDataURL('image/jpeg', quality)).split(',')[1];
  }

  // recent: one of the latest few user messages, which carry the whole built-in vision report of their pictures.
  // media: mediaOpts for this message (the chat's picture numbers and the video sheets); without it, as before.
  function attachmentText(m, model, recent = true, media = null) {
    let text = m.content || '';
    const nativeVision = hasCap(model, 'vision');
    const skipParts = new Set();
    const texts = new Map(attachedTexts(m, contextLimit(model), { canRead: hasCap(model, 'tools'), ask: userWords(m) || m.content })); // (a long one: what fits, public/attachedtext.js)
    for (const a of m.attachments || []) {
      if (a.kind === 'text') text += `\n\n<attachment name="${a.name}">\n${texts.get(a) ?? a.text}\n</attachment>`;
      if (a.kind === 'image') {
        if (!nativeVision) text += a.sight ? visionAttachmentText(a, { full: recent, canLook: hasCap(model, 'tools'), native: false }) : noVisionText(a);
        else if (a.sightCompanion || a.sight) text += visionAttachmentText(a, { full: recent, canLook: hasCap(model, 'tools'), native: true });
      }
      if (a.kind === 'video' && !nativeVision && a.sight) {
        skipParts.add(a);
        const dur = Number(a.duration);
        const durAttr = Number.isFinite(dur) && dur > 0 ? ` duration="${dur.toFixed(1)}s"` : '';
        const body = recent
          ? `[Video “${a.name}” attached; ${a.hearing ? 'its sound track is measured in the Sound Sheet that follows' : 'the sound track is not included'}. This model can’t see images or video, so Comedy Harness’s built-in vision inspected ${a.frames?.length || 'its'} still frame(s):\n${a.sight}\n]`
          : `[Video “${a.name}” attached earlier; built-in vision summary: ${a.sightSummary || 'see the earlier report'}.]`;
        text += `\n\n<attachment name="${a.name}" kind="video"${durAttr}>\n${body}\n</attachment>`;
        if (a.hearing) text += `\n\n${soundSheet(a.name, a.hearing, { kind: 'video', full: recent, canListen: hasCap(model, 'tools') })}`;
      }
      if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${texts.get(a) ?? ''}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir, find_files and search_files, using full paths.]`;
    }
    if (media?.numbers && !media.oldPics) { const list = imagesListNote(m.attachments, media.numbers); if (list) text += `\n\n${list}`; }
    const { textNotes } = buildAttachmentParts((m.attachments || []).filter((a) => !skipParts.has(a)), model, { ...(media || {}), recent, canListen: hasCap(model, 'tools') });
    for (const note of textNotes) text += `\n\n${note}`;
    if (recent && m.imageDiff) text += visionDiffText(m.imageDiff, { native: nativeVision });
    if (m.hookNote) text += `\n\n[Note from the user's hooks, for this message:\n${m.hookNote}]`; // (lib/hooks.js: UserPromptSubmit, SessionStart)
    if (m.localNote) text += `\n\n${m.localNote}`; // files in the working folder the message names (server.js namedFiles)
    if (m.said && m.said !== 'en') text += `\n\n[Comedy Harness wrote this request in English from a command the user typed. The user's language is ${langInfo(m.said).ai}: answer, and write any file or note, in ${langInfo(m.said).ai}.]`;
    return text;
  }

  // A message with a note added at its end (text, or a list of parts).
  function withNote(msg, note) {
    if (!msg) return msg;
    if (Array.isArray(msg.content)) return { ...msg, content: [...msg.content, { type: 'text', text: note }] };
    return { ...msg, content: `${msg.content || ''}\n\n${note}` };
  }

  // Which tool results the model sees in full: the latest few (4 for a local model, 10 for a cloud one) and any
  // short one. Older long results become breadcrumbs, and a file read before a later edit is marked stale. The chat
  // on screen keeps everything; only what is sent to the model is pruned.
  const WRITES_PATH = new Set(['write_file', 'edit_file', 'multi_edit', 'edit_document', 'delete_file', 'move_file']);
  function toolResultsShown(s, model, msgs) {
    const local = model?.provider === 'ollama';
    const keep = local ? 4 : 10;
    const small = local ? 400 : 1500;
    const calls = new Map(); // id -> { name, args, order }
    let order = 0;
    for (const m of msgs) for (const t of m.toolCalls || []) calls.set(t.id, { name: t.name, args: t.args || {}, order: order++ });
    const results = msgs.filter((m) => m.role === 'tool' && calls.has(m.toolCallId));
    const recent = new Set(results.slice(-keep).map((m) => m.toolCallId));
    const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
    const editedAfter = (path, at) => { const p = norm(path); if (!p) return false; return [...calls.values()].some((c) => c.order > at && ((WRITES_PATH.has(c.name) && norm(c.args.path) === p) || (c.name === 'apply_patch' && String(c.args.patch || '').toLowerCase().includes(p)))); };
    const shown = new Map();
    for (const r of results) {
      const c = calls.get(r.toolCallId);
      const content = String(r.content ?? '');
      if (c.name === 'read_file' && editedAfter(c.args.path, c.order)) { shown.set(r.toolCallId, crumb(c.name, c.args, content, r.ok, true)); continue; }
      if (recent.has(r.toolCallId) || content.length <= small || r.studio) continue;
      if (/^SYSTEM:|Comedy Harness check:/m.test(content)) continue; // the harness's own notes stay readable
      shown.set(r.toolCallId, crumb(c.name, c.args, content, r.ok, false, hasCap(model, 'tools') ? r.ranAs : ''));
    }
    return shown;
  }

  // The anchor for this turn, once it has tool results (agent work in progress).
  function turnAnchor(s, msgs) {
    if (s.mode === 'chat') return '';
    if (msgs.map((m) => m.role).lastIndexOf('user') < 0) return '';
    // Steps folded by compaction (hidden) still count as done: the anchor reads the whole turn, not only what is sent.
    const all = s.messages.filter((m) => m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
    const after = all.slice(all.map((m) => m.role).lastIndexOf('user') + 1);
    const ids = new Map(after.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
    const calls = after.flatMap((m) => (m.toolCalls || []).filter((t) => ids.has(t.id) && !t.harness).map((t) => ({ name: t.name, args: t.args, content: ids.get(t.id).content, ok: ids.get(t.id).ok })));
    if (!calls.length) return '';
    const words = all.filter((m) => m.role === 'user').map((m) => userWords(m));
    // A helper's brief can be a long checklist (the reviewer's): quoted whole after a 10-byte file, gemma4 took it for
    // the file's content. Its first line keeps it on task; the whole brief is its first message anyway.
    const goal = s.subagent ? (String(words[0] || '').split('\n').map((l) => l.trim()).find(Boolean) || '').slice(0, 200) : taskGoal(words);
    const open = openSteps(s.todos || []).map((t) => t.content);
    return anchorNote({ goal, done: doneSoFar(calls), open, plan: s.mode === 'plan', also: s.subagent ? [] : sentMeanwhile(s) });
  }

  return {
    attachmentText, drawSheet, mediaOpts, prepareVideoSheets, toolResultsShown, turnAnchor, withNote,
  };
}
