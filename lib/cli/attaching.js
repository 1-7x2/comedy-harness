// Files a message names with "@" or brings along: pictures, sounds, videos and documents. Moved out of cli.js.
import { extractMentions, matching, chatText } from '../../public/mentions.js';
import { scanTree } from '../scan.js';
import fs from 'node:fs';
import path from 'node:path';
import { theme as C } from '../cli-ui.js';
import { VIDEO_EXT, videoMime, AUDIO_EXT, audioMime } from '../../public/wire.js';
import { readSoundFile, hearPcm, pictureDataUrl } from '../hearing.js';
import { readDocument } from '../pdfpages.js';
import { cutText, MAX_TEXT } from '../../public/cuttext.js';
import { keepOffice } from '../../public/attachedoffice.js';
import { pathTo } from '../../public/sessiontree.js';

export function createAttaching({ cliId, cliLimit, expandHome, localBase, srv, live }) {
  // Multimodal attachments for CLI (--attach <file>, REPL /attach <file>, and @mentions): images, folders, PDFs (their
  // text and scanned pages, through lib/extract.js), videos, sound files (measured into a Sound Sheet and a picture),
  // Office docs and text files.
  const hearAttachment = async (full, video) => {
    try {
      const pcm = await readSoundFile(full);
      const r = hearPcm(pcm);
      return { hearing: r.h, soundPic: pictureDataUrl(r.picture), path: full };
    } catch (e) { return { hearingError: e.message, path: full }; }
  };
  const CLI_IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  const loadCliAttachment = async (rawPath, { displayName = '' } = {}) => {
    const clean = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
    if (!clean) throw new Error('file path is required');
    const expanded = expandHome(clean);
    const full = path.isAbsolute(expanded) ? expanded : path.resolve(localBase(), expanded);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      const tree = await scanTree(full, { depth: 3, maxEntries: 300 });
      return { id: cliId(), kind: 'folder', name: path.basename(full) || full, path: full, text: tree.text, files: tree.files, skipped: tree.skipped };
    }
    if (!st.isFile()) throw new Error('not a file');
    const name = path.basename(full);
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (VIDEO_EXT.test(name)) {
      if (st.size > 200e6) throw new Error('video over 200 MB');
      const heard = await hearAttachment(full, true); // its sound track, when a decoder can read it
      return { id: cliId(), kind: 'video', name, mime: videoMime(name), size: st.size, ...(heard.hearing ? heard : {}) };
    }
    if (AUDIO_EXT.test(name)) {
      if (st.size > 200e6) throw new Error('sound over 200 MB');
      const heard = await hearAttachment(full, false);
      if (heard.hearingError) console.error(`${C.warn}Couldn’t measure ${name}: ${heard.hearingError}. The AI gets only its name.${C.reset}`);
      return { id: cliId(), kind: 'audio', name, mime: audioMime(name), size: st.size, ...(heard.hearing?.duration ? { duration: heard.hearing.duration } : {}), ...heard };
    }
    if (CLI_IMG_MIME[ext]) {
      if (st.size > 15e6) throw new Error('image over 15 MB');
      const buf = fs.readFileSync(full);
      return { id: cliId(), kind: 'image', name, mime: CLI_IMG_MIME[ext], data: buf.toString('base64') };
    }
    if (['docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods'].includes(ext)) {
      if (st.size > 60e6) throw new Error('document over 60 MB');
      const buf = fs.readFileSync(full);
      const { text } = await readDocument(name, buf); const a = { id: cliId(), kind: 'text', name, mime: 'application/octet-stream', ...cutText(text) };
      keepOffice(a, full); return a; // (create_pdf makes the PDF of the file itself: public/attachedoffice.js)
    }
    let isPdf = ext === 'pdf';
    if (!isPdf && st.size >= 5) {
      const fd = fs.openSync(full, 'r');
      try { const head = Buffer.alloc(5); fs.readSync(fd, head, 0, 5, 0); isPdf = head.toString('latin1') === '%PDF-'; } finally { fs.closeSync(fd); }
    }
    if (isPdf) {
      if (st.size > 60e6) throw new Error('PDF over 60 MB');
      const buf = fs.readFileSync(full);
      const doc = await readDocument(name, buf); // a scan: its pages read as pictures (lib/pdfpages.js)
      if (!doc.scan && !String(doc.text || '').trim()) throw new Error('no text to read in this PDF');
      return { id: cliId(), kind: 'text', name, mime: 'application/pdf', ...cutText(doc.text), ...(doc.scan ? { scan: doc.scan } : {}), ...(doc.pictures?.length ? { pages: doc.pictures } : {}) };
    }
    if (st.size > 2e6) throw new Error('file over 2 MB');
    const buf = fs.readFileSync(full);
    const text = buf.toString('utf8');
    if (/\u0000/.test(text.slice(0, 5000))) throw new Error('looks like a binary file');
    return { id: cliId(), kind: 'text', name: displayName || name, mime: 'text/plain', ...cutText(text) };
  };
  // Resolve "@" mentions in a terminal message (@file, @folder/, @"path with spaces", @skill:<name>, @rule:<name>,
  // @chat:<id or title>, @note:<title>) the same way public/app.js does (reusing public/mentions.js, lib/scan.js,
  // lib/obsidian.js). Anything that does not resolve stays in the message text and prints one short notice line.
  const resolveCliMentions = async (text, attachments, activeModel) => {
    const mentions = extractMentions(text);
    if (!mentions.length) return;
    const normPath = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
    const hasName = (n) => attachments.some((a) => a.name === n);
    const hasFolder = (p) => attachments.some((a) => a.kind === 'folder' && a.path && normPath(a.path) === normPath(p));
    const sayUnresolved = (raw, why) => console.log(`${C.dim}Couldn’t attach ${raw}: ${why} (kept as text)${C.reset}`);
    const seen = new Set();
    for (const m of mentions) {
      const dedupKey = `${m.kind}:${m.value.toLowerCase()}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const val = m.value;
      const needle = val.toLowerCase();
      if (m.kind === 'skill') {
        const list = live.cust.skills || [];
        const exact = list.find((k) => k.name.toLowerCase() === needle);
        const hits = exact ? [exact] : matching(list, needle, (k) => k.name);
        if (hits.length !== 1) { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} skills` : 'skill not found'); continue; }
        const k = hits[0];
        const name = `skill:${k.name}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(k.content || '') });
        continue;
      }
      if (m.kind === 'rule') {
        const list = live.cust.rules || [];
        const exact = list.find((r) => {
          const rn = String(r.name || '').toLowerCase();
          const base = path.basename(rn);
          return rn === needle || base === needle || base.replace(/\.md$/i, '') === needle;
        });
        const hits = exact ? [exact] : matching(list, needle, (r) => r.name);
        if (hits.length !== 1) { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} rules` : 'rule not found'); continue; }
        const r = hits[0];
        const name = `rule:${r.name}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(r.content || '') });
        continue;
      }
      if (m.kind === 'chat') {
        let chat = val !== live.rec?.id ? await srv.readSession(val).catch(() => null) : null;
        if (!chat) {
          const all = (await srv.allSessions()).filter((x) => !x.subagent && x.id !== live.rec?.id).sort((a, b) => (b.updated || 0) - (a.updated || 0));
          const byId = all.find((x) => x.id === val) || (val.length >= 4 ? (() => { const pref = all.filter((x) => x.id.startsWith(val)); return pref.length === 1 ? pref[0] : null; })() : null);
          if (byId) chat = byId;
          else {
            const exactTitle = all.find((x) => String(x.title || '').trim().toLowerCase() === needle);
            if (exactTitle) chat = exactTitle;
            else {
              const hits = matching(all, needle, (c) => c.title || '');
              if (hits.length === 1) chat = hits[0];
              else { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} chats` : 'chat not found'); continue; }
            }
          }
          if (chat) chat = (await srv.readSession(chat.id).catch(() => null)) || chat;
        }
        const activeChat = { ...chat, messages: pathTo(chat) };
        const room = Math.min(MAX_TEXT, Math.max(6000, cliLimit(activeModel)));
        const got = chatText(activeChat, room);
        const name = `chat:${chat.title || chat.id}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/plain', kind: 'text', ...cutText(got.text) });
        continue;
      }
      if (m.kind === 'note') {
        if (!srv.vaultFor(live.workspace)) { sayUnresolved(m.raw, 'no Obsidian vault connected'); continue; }
        try {
          const r = await srv.tools.note_read({ note: val }, live.workspace);
          const label = r?.meta?.note?.rel ? path.basename(r.meta.note.rel, '.md') : val;
          const body = String(r?.text || '').replace(/^[^\n]*\n\n/, '');
          const name = `note:${label}`;
          if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(`[The user's Obsidian note "${label}"]\n${body}`) });
        } catch (e) {
          sayUnresolved(m.raw, String(e?.message || 'note not found').split('.')[0]);
        }
        continue;
      }
      if (m.kind === 'terminal') { sayUnresolved(m.raw, 'terminal mentions need the app’s window'); continue; }
      if (m.kind === 'artifact') {
        const list = [...(live.rec?.session?.artifacts || [])].reverse();
        const exact = list.find((a) => String(a.title || '').toLowerCase() === needle);
        const hits = exact ? [exact] : matching(list, needle, (a) => a.title || '');
        if (hits.length !== 1) { sayUnresolved(m.raw, 'artifact not found'); continue; }
        const a = hits[0];
        const name = `artifact:${a.title}`;
        if (!hasName(name)) {
          const body = a.type === 'file'
            ? `[A ${a.fileType || 'file'} the AI made earlier in this chat: "${a.title}", saved at ${a.path}]\n${a.summary || ''}`
            : `[The artifact "${a.title}" (${a.type}${a.version > 1 ? `, version ${a.version}` : ''}) from this chat]\n${a.content || ''}`;
          attachments.push({ id: cliId(), name, mime: 'text/plain', kind: 'text', ...cutText(body) });
        }
        continue;
      }
      if (m.kind === 'image') continue; // @image refers to numbered pictures already in the chat
      // Default: file or folder path (relative to working folder, ~/…, or absolute).
      const candidates = [val, ...(m.altValue ? [m.altValue] : [])];
      let resolvedPath = ''; let displayRel = '';
      for (const cand of candidates) {
        const expanded = expandHome(cand);
        const full = path.isAbsolute(expanded) ? expanded : path.resolve(localBase(), expanded);
        try { fs.statSync(full); resolvedPath = full; displayRel = path.isAbsolute(expanded) ? path.basename(full) : cand.replace(/\\/g, '/').replace(/\/+$/, ''); break; } catch { /* try next */ }
      }
      if (!resolvedPath) { sayUnresolved(m.raw, 'file or folder not found'); continue; }
      try {
        const st = fs.statSync(resolvedPath);
        if (st.isDirectory()) {
          if (!hasFolder(resolvedPath)) attachments.push(await loadCliAttachment(resolvedPath));
        } else {
          if (!attachments.some((a) => a.from === resolvedPath || a.name === displayRel)) {
            const att = await loadCliAttachment(resolvedPath, { displayName: displayRel });
            att.from = resolvedPath;
            attachments.push(att);
          }
        }
      } catch (e) {
        sayUnresolved(m.raw, e.message);
      }
    }
  };

  return { loadCliAttachment, resolveCliMentions };
}
