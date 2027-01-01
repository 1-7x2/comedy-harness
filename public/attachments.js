// What is added to a message besides text, moved out of public/app.js: whole folders, the chips above the message box, and
// what the model can't use of it. Reading the files themselves is addFiles in public/app.js.
import { t as T, tr as trUi, num, dec, many, inBrackets } from '/i18n.js';
import { cutNote } from '/cuttext.js';
import { attachedRoom } from '/attachedtext.js';
import { VISION_TEXT, visionOn } from '/plugins/vision.js';
import { numberedFrames } from '/plugins/videoframes.js';
import { numberImages } from '/plugins/imagetags.js';

export function createAttachments({
  $, activeModel, addFiles, api, contextLimit, esc, fmtClock, hasCap, ic, keepDraft, mediaLen, pickFolderNative,
  scratchOf, state, toast, uid,
}) {
  // "Add Folder" in the + menu: the folder goes with your message as a list of what is in it (big generated folders
  // such as node_modules left out), and the AI may read the files in it for the rest of this chat without asking.
  async function addFolder() {
    const s = state.current; if (!s) return;
    const picked = await pickFolderNative(s.workspace, 'attach');
    if (picked === undefined) { toast('The folder picker isn’t available here. Type @ and pick a folder instead.', true); return; }
    if (!picked) return;
    await attachFolder(picked);
  }
  // What was dropped or pasted: files go along as files, a folder the way Add folder does it. (The list has to be read
  // before anything waits: the browser empties it.)
  function takeFiles(dt) {
    const files = []; const folders = [];
    for (const it of [...(dt?.items || [])]) {
      if (it.kind !== 'file') continue;
      const entry = it.webkitGetAsEntry?.(); const file = it.getAsFile();
      if (entry?.isDirectory) folders.push({ name: entry.name, entry, file }); else if (file) files.push(file);
    }
    if (!files.length && !folders.length) files.push(...(dt?.files || []));
    if (files.length) addFiles(files);
    (async () => { for (const f of folders) await addDroppedFolder(f); })().catch(() => {});
    return files.length + folders.length > 0;
  }
  // The desktop app knows where the folder is. A browser doesn't say, so the server looks for it on this PC by its name and
  // what is in it (lib/findfolder.js); not found, or more than one: you pick it.
  async function addDroppedFolder({ name, entry, file }) {
    const at = file ? window.comedyDesktop?.pathOf?.(file) : '';
    if (at) { await attachFolder(at); return; }
    const names = await new Promise((ok) => { const all = []; const r = entry.createReader(); const more = () => r.readEntries((l) => { if (!l.length || all.length >= 200) ok(all); else { all.push(...l.map((x) => x.name)); more(); } }, () => ok(all)); more(); });
    const found = await api('/api/fs/find-folder', { method: 'POST', body: JSON.stringify({ name, names, workspace: state.current?.workspace || '' }) }).catch(() => null);
    if (found?.paths?.length === 1) { await attachFolder(found.paths[0]); return; }
    toast(T('A browser doesn’t say where “{0}” is. Pick it in the window that opens.', name));
    await addFolder();
  }
  // A folder goes with the message as its listing (the + menu's Add folder, and @folder/ in the box).
  async function attachFolder(picked) {
    const list = state.attachments;
    if (list.some((x) => x.kind === 'folder' && x.path === picked)) return;
    const a = { id: uid(), kind: 'folder', name: picked.split(/[\\/]/).filter(Boolean).pop() || picked, path: picked, loading: true };
    list.push(a); if (list === state.attachments) renderAttachments(); keepDraft();
    try {
      const r = await api('/api/fs/tree', { method: 'POST', body: JSON.stringify({ path: picked }) });
      Object.assign(a, { text: r.text, files: r.files, skipped: r.skipped, loading: false });
    } catch (e) {
      if (list.includes(a)) list.splice(list.indexOf(a), 1);
      toast(T('Couldn’t add {0}: {1}', a.name, e.message), true);
    }
    if (list === state.attachments) renderAttachments();
  }
  // The measured sounds of this chat, in order (sound files and videos' sound tracks; the hidden hearing plugin), for
  // listen_to_sound: { name, kind, a }.
  const chatSounds = (s) => (s?.messages || []).filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.hearing && (a.kind === 'audio' || a.kind === 'video')).map((a) => ({ name: a.name, kind: a.kind === 'video' ? 'video' : 'sound', a })));
  // Pictures anywhere in this chat (attached ones, and ones waiting in the message box).
  const chatHasImages = (s) => !!s && (s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.kind === 'image')) || (s === state.current && state.attachments.some((a) => a.kind === 'image')));
  // Folders added to this chat with "Add Folder", /add-dir or its environment's other folders: the AI can read inside
  // them without being asked each time. (/add-dir and environment folders used to be counted on the chip but never
  // sent with the tool calls, so they didn't actually open anything.)
  const addedFolders = (s) => [...new Set([...(s.addedFolders || []), ...(scratchOf(s) ? [scratchOf(s)] : []), ...s.messages.filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.kind === 'folder' && a.path).map((a) => a.path))])];
  function inAddedFolder(s, p) {
    if (!p || typeof p !== 'string' || !/^([a-zA-Z]:[\\/]|[\\/])/.test(p) || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false;
    const norm = (x) => `${String(x).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`;
    return addedFolders(s).some((f) => norm(p).startsWith(norm(f)));
  }
  // Why the chosen model can't make full use of an attachment, or '' when it can.
  function attachmentWarning(a, model) {
    if (!model || a.loading) return '';
    if (a.kind === 'image') return hasCap(model, 'vision') ? '' : 'This model doesn’t support images.';
    if (a.kind === 'audio') return a.hearingError ? T('Not measured ({0}): the AI gets only its name', trUi(a.hearingError)) : '';
    if (a.kind === 'video') {
      if (hasCap(model, 'vision')) return '';
      return a.frames?.length ? 'This model doesn’t support images.' : '';
    }
    if (a.kind === 'text') {
      const tokens = Math.ceil((a.text || '').length / 3.5); // rough: a token is 3 to 4 characters
      const limit = contextLimit(model);
      if (a.scan && !a.scan.found && !hasCap(model, 'vision')) return T('No text was found in this scan, and this model can’t see pictures');
      if ((a.text || '').length > attachedRoom(limit)) return T('Too long to read at once (about {0}k of {1}k tokens): the AI gets the beginning and what fits your question, and looks up the rest', num(Math.round(tokens / 1000)), num(Math.round(limit / 1000)));
    }
    return '';
  }
  // A picture for a model that can't see: the warning, then the offer of the built-in vision (hidden plugin, plugins/vision.js).
  function visionChipNote(a) {
    const on = visionOn(a, state.current);
    return on
      ? `<div class="attach-warn seen">${esc(VISION_TEXT.cant)} ${esc(VISION_TEXT.on)} <button class="attach-act" data-vision-off="${esc(a.id)}">${esc(VISION_TEXT.off)}</button></div>`
      : `<div class="attach-warn">${esc(VISION_TEXT.cant)} <button class="attach-act" data-vision="${esc(a.id)}">${esc(VISION_TEXT.offer)}</button> ${esc(VISION_TEXT.caution)}</div>`;
  }
  function renderAttachments() {
    const model = activeModel();
    const nums = numberImages(state.current?.messages || [], state.attachments); // the number each picture will be sent with
    $('#attachments').innerHTML = state.attachments.map((a) => {
      const warn = attachmentWarning(a, model); const blind = warn && (a.kind === 'image' || a.kind === 'video');
      return `<div class="attach-chip ${a.loading ? 'loading' : ''}${warn ? (blind && visionOn(a, state.current) ? ' warn seen' : ' warn') : ''}" data-id="${esc(a.id)}"${warn && !blind ? ` title="${esc(warn)}"` : ''}>`
      + (blind ? visionChipNote(a) : warn ? `<div class="attach-warn">${esc(warn)}</div>` : '') + `<div class="attach-row">` + attachChipInner(a, nums.get(a)) + '</div></div>'; }).join('');
    keepDraft(); // whatever added or removed an attachment, the chat's draft follows
  }
  // A sound's length and loudness, as measured (the hearing plugin): " · 3:12 · -9.1 LUFS".
  const soundInfo = (a) => (a.hearing ? `${a.hearing.duration > 0 ? ` · ${fmtClock(mediaLen(a.hearing.duration))}` : ''}${a.hearing.loud?.integrated != null ? ` · ${dec(a.hearing.loud.integrated)} LUFS` : ''}` : '');
  // A video's frames, as the AI gets them (the video frames plugin): "62 frames".
  const framesInfo = (a) => (a.kind === 'video' && a.fps && a.frames?.length ? ` · ${many(numberedFrames(a).length, '1 frame', '{0} frames')}` : '');
  // What a text attachment says about itself: its size, or how much of it fits; and how many pages a scan has.
  const textInfo = (a) => `${a.scan ? ` · ${esc(many(a.scan.pages, '1 scanned page', '{0} scanned pages'))}${a.scan.read < a.scan.pages ? esc(inBrackets(T('the first {0} are read', num(a.scan.read)))) : ''}` : ''}${a.cut ? ` · <b class="cut-note">${esc(cutNote(a, T))}</b>` : ''}`;
  function attachChipInner(a, no = 0) {
    const info = a.loading ? (a.progress === 'sound' ? inBrackets(T('measuring the sound…')) : a.progress ? inBrackets(T('reading frames {0} of {1}…', a.progress[0], a.progress[1])) : ' (reading…)') : a.kind === 'audio' ? soundInfo(a) : a.part ? ` · ${esc(a.part)}` : a.kind === 'text' ? textInfo(a) || ` · ${dec((a.text || '').length / 1000)}k chars` : a.kind === 'folder' ? ` · ${a.files || 0} file${a.files === 1 ? '' : 's'}` : a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}${framesInfo(a)}` : '';
    return `
    ${a.kind === 'image' ? `<img src="data:${esc(a.mime)};base64,${esc(a.data)}" alt="">` : ic(a.kind === 'folder' ? 'folder' : a.kind === 'video' ? 'film' : a.kind === 'audio' ? 'music' : 'file')}
    ${a.kind === 'image' && no ? `<b class="img-no">${esc(T('Image {0}', no))}</b>` : ''}<span title="${esc(a.path || a.name)}" data-keep="title"><span class="notranslate">${esc(a.name)}</span>${info}</span>
    <button class="icon-btn" data-remove="${esc(a.id)}" title="Remove">${ic('x')}</button>`;
  }

  return {
    addedFolders, addFolder, attachFolder, chatHasImages, chatSounds, inAddedFolder, renderAttachments, soundInfo,
    takeFiles, textInfo,
  };
}
