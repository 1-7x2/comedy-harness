// Looking back at a chat's pictures (view_chat_image), shared by the page (public/app.js) and the CLI (cli.js). No
// browser or Node APIs.
//
// A model may lose sight of a picture: it was attached many messages ago and is no longer sent (older pictures go
// as a one-line note, Settings → General), the part of the chat it was in was compacted, or a tool's screenshot was
// replaced by a newer one. view_chat_image shows it again, as it was: a picture the user attached (Image 3, by number
// or name), or one a tool took or made in this chat (Shot 2: computer use, screen captures, the browser, create_image…).

export const VIEW_IMAGE_TOOL = 'view_chat_image';
export const VIEW_IMAGE_DESCRIPTION = 'See a picture from earlier in this chat again, as it was: one the user attached (by its number, "Image 3", or its file name) or one a tool took or made here ("Shot 2": screenshots, the browser, made pictures). Use it when a picture is no longer in front of you (an older message, a part of the chat that was summarized) or you need to look at it again before answering. image: the picture ("Image 3", "3", "Shot 2", a file name, or "last"). Leave image out to get the list of the chat\'s pictures.';
export const VIEW_IMAGE_PARAMS = {
  type: 'object',
  properties: { image: { type: 'string', description: 'Which picture: "Image 3", "3", "Shot 2", a file name, or "last". Leave out to list them.' } },
};

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
const clip = (t, n) => { const v = String(t || '').replace(/\s+/g, ' ').trim(); return v.length > n ? `${v.slice(0, n - 1)}…` : v; };

// Every picture of the chat, oldest first: { ref, kind: 'attached' | 'tool', n, name, mime, data, path, msg, tool, said }.
//   numbers: Map(attachment → its Image number) (public/plugins/imagetags.js numberImages). Attached pictures come
//   from every message the user sent, also folded or compacted ones; a tool's pictures are the files it saved
//   (media cards) or, while kept, the screenshot it answered with.
export function chatPictures(messages = [], numbers = new Map()) {
  const out = [];
  let shot = 0;
  const said = new Map(); // tool call id -> the tool's name
  const newest = [...(messages || [])].reverse().find((m) => m?.role === 'user');
  for (const m of messages || []) for (const tc of m?.toolCalls || []) said.set(tc.id, tc.name);
  for (const m of messages || []) {
    if (m?.role === 'user') {
      for (const a of m.attachments || []) {
        if (a?.kind !== 'image' || !a.data) continue;
        const n = numbers.get(a);
        if (!n) continue;
        out.push({ ref: `Image ${n}`, kind: 'attached', n, name: a.name || `image ${n}`, mime: a.mime || 'image/png', data: a.data, msg: m.id, now: m === newest, said: clip(m.memText ?? m.content, 80), a });
      }
    } else if (m?.role === 'tool') {
      const tool = m.toolName || said.get(m.toolCallId) || 'a tool';
      const files = (Array.isArray(m.media) ? m.media : []).filter((x) => x?.kind === 'image' && x.path && IMAGE_EXT.test(x.path) && !(m.media || []).some((o) => o !== x && o.preview === x.path));
      if (files.length) {
        for (const f of files) { shot += 1; out.push({ ref: `Shot ${shot}`, kind: 'tool', n: shot, name: f.name || String(f.path).split(/[\\/]/).pop(), path: f.path, ...(f.preview ? { copy: f.preview } : {}), msg: m.id, tool }); }
      } else if (/^data:image\//.test(String(m.shot || '')) && !m.soundShot) {
        shot += 1;
        const mm = /^data:([^;,]+)/.exec(m.shot);
        out.push({ ref: `Shot ${shot}`, kind: 'tool', n: shot, name: `${tool} screenshot`, mime: mm?.[1] || 'image/png', data: String(m.shot).replace(/^data:[^,]*,/, ''), msg: m.id, tool });
      }
    }
  }
  return out;
}

// Which picture "image" means: "Image 3", "3", "#3", "picture 3", "Shot 2", "screenshot 2", a file name, "last" or
// "last shot". null when none matches.
export function findPicture(list = [], wanted = '') {
  const w = String(wanted || '').trim().toLowerCase().replace(/^["'\s]+|["'\s]+$/g, '');
  if (!w || !list.length) return null;
  if (/^(last|latest|newest)( (image|picture|one))?$/.test(w)) return list.at(-1);
  if (/^(last|latest|newest) (shot|screenshot)$/.test(w)) return [...list].reverse().find((p) => p.kind === 'tool') || null;
  const shotNo = /^(?:shot|screenshot|screen ?shot|tool picture)\s*#?\s*(\d{1,4})$/.exec(w);
  if (shotNo) return list.find((p) => p.kind === 'tool' && p.n === Number(shotNo[1])) || null;
  const imgNo = /^(?:(?:image|img|picture|pic|photo)\s*)?#?\s*(\d{1,4})$/.exec(w);
  if (imgNo) return list.find((p) => p.kind === 'attached' && p.n === Number(imgNo[1])) || null;
  const base = (x) => String(x || '').toLowerCase().replace(/^.*[\\/]/, '');
  const noExt = (x) => base(x).replace(/\.[a-z0-9]+$/, '');
  return [...list].reverse().find((p) => base(p.name) === base(w) || noExt(p.name) === noExt(w) || (p.path && base(p.path) === base(w))) || null;
}

// The list the model gets when it leaves "image" out (or names one that is not there).
export function pictureListText(list = []) {
  if (!list.length) return 'There are no pictures in this chat yet.';
  const line = (p) => (p.kind === 'attached'
    ? `- ${p.ref}: ${p.name}, attached by the user${p.said ? ` with "${p.said}"` : ''}`
    : `- ${p.ref}: ${p.name}, from ${p.tool}`);
  return `Pictures in this chat, oldest first:\n${list.slice(-40).map(line).join('\n')}${list.length > 40 ? `\n(${list.length - 40} older ones not listed)` : ''}\nCall view_chat_image with one of these to see it.`;
}

// What stands in for a picture that is not sent again (older than the latest few messages).
export function oldPictureNote(n, name) {
  return `[Image ${n} (${name || 'image'}) was attached here. It is not sent again, to save room: call view_chat_image with image "Image ${n}" to see it.]`;
}

// The line shown on the tool's card and the note that comes with the picture.
export function viewedNote(p) {
  return p.kind === 'attached'
    ? `${p.ref} (${p.name}) from earlier in this chat, shown again by view_chat_image: the picture the user attached${p.said ? ` with "${p.said}"` : ''}`
    : `${p.ref} (${p.name}) from earlier in this chat, shown again by view_chat_image: the picture ${p.tool} took or made`;
}
