// The cloud wire formats, shared by the app and the CLI (they drifted apart before: the CLI sent one user message per
// tool result to Anthropic, which the API rejects when a reply called two tools, and knew no Responses API at all).
// The history is built in Chat Completions form; these turn it into the Anthropic Messages and OpenAI Responses
// forms, add effort (thinking), keep the prompt's start the same from turn to turn, and turn videos into still frames.
import { parseLooseJson } from './toolrepair.js';
import { OLD_VIDEO_FRAMES, numberedFrames, framesForModel, frameLabel, sheetLabel, numberRanges, videoFramesNote } from './plugins/videoframes.js';
import { imageTag } from './plugins/imagetags.js';
import { oldPictureNote } from './lookback.js';
import { soundSheet, soundSummary, soundUnreadNote, soundPictureLabel } from './plugins/hearing.js';

// A tool call's arguments as an object: broken JSON is repaired (toolrepair.js); what cannot be read is kept as _raw.
export const parseArgs = (text) => {
  if (text && typeof text === 'object' && !Array.isArray(text)) return text;
  if (!String(text || '').trim()) return {};
  const v = parseLooseJson(String(text));
  return v && typeof v === 'object' && !Array.isArray(v) ? v : { _raw: text };
};
const rid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
export const toolUseId = (id) => String(id || rid()).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
function parseDataUrl(url) {
  const [, media, data] = String(url || '').match(/^data:([^;]+);base64,(.*)$/) || [];
  return media ? { media, data } : null;
}
function imageBlock(url) {
  const parsed = parseDataUrl(url);
  return parsed ? { type: 'image', source: { type: 'base64', media_type: parsed.media, data: parsed.data } } : { type: 'text', text: '[image]' };
}

// ---- attachment helpers. A sound file goes as its Sound Sheet and a picture of it (no model here hears sound: the
// hidden hearing plugin measures it, public/plugins/hearing.js); a video goes as still frames.
export const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|flac|aac|opus|webm|weba|aif|aiff|wma)$/i;
const AUDIO_MIME_BY_EXT = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac', opus: 'audio/opus', webm: 'audio/webm', weba: 'audio/webm', aif: 'audio/aiff', aiff: 'audio/aiff', wma: 'audio/x-ms-wma' };
export function audioMime(name = '', mime = '') {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (m.startsWith('audio/')) return m;
  const ext = String(name || '').toLowerCase().split('.').pop();
  return Object.hasOwn(AUDIO_MIME_BY_EXT, ext) ? AUDIO_MIME_BY_EXT[ext] : 'audio/mpeg';
}
export const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|mpe?g|3gp)$/i;
const VIDEO_MIME_BY_EXT = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  '3gp': 'video/3gpp',
};

export function videoMime(name = '', mime = '') {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (m.startsWith('video/')) return m;
  const ext = String(name || '').toLowerCase().split('.').pop();
  return Object.hasOwn(VIDEO_MIME_BY_EXT, ext) ? VIDEO_MIME_BY_EXT[ext] : 'video/mp4';
}

export function videoFrameTimestamps(duration, maxFrames = 8) {
  const d = Number(duration);
  const cap = Math.max(1, Math.min(8, Math.floor(Number(maxFrames) || 8)));
  if (!Number.isFinite(d) || d <= 0) return [0];
  const count = d <= 0.5 ? 1 : Math.min(cap, Math.max(2, Math.round(d * 2)));
  if (count === 1) return [0];
  const step = d / count;
  const maxT = Math.max(0, d - 0.05);
  const out = [];
  for (let i = 0; i < count; i++) out.push(Math.min(maxT, Number((i * step).toFixed(3))));
  return out;
}

export function fitFrameSize(width, height, maxSide = 768) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { width: Math.round(w), height: Math.round(h) };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function base64Bytes(b64) {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '');
  if (!s) return 0;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((s.length * 3) / 4) - pad);
}

export function videoByteSize(a) {
  const declared = Number(a?.size) || 0;
  const actual = a?.data ? base64Bytes(a.data) : 0;
  return Math.max(declared, actual);
}

function fmtSizeShort(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${Math.max(1, Math.round(n / 1e3))} KB`;
  return `${n} B`;
}

export function supportsVision(model) {
  if (!model) return false;
  if (model.vision === false) return false;
  return !!(model.vision === true || model.vision === 1 || (Array.isArray(model.caps) && model.caps.includes('vision')));
}

// What attachments other than text and folders add to a message: pictures (each followed by its tag "[Image 3]",
// public/plugins/imagetags.js), a video's frames (public/plugins/videoframes.js: contact sheets with each frame's tag
// under it, or single frames each followed by its tag) for a model that sees pictures, with a note saying what they
// are, or a text note. Older versions also kept PDFs and sound files in chats: a PDF from one of those chats goes as
// its text, a sound file as a note.
//   opts.numbers: Map(picture → its number in the chat) (numberImages). Pictures with a number go here; without one,
//                 the caller adds pictures itself, untagged, as before.
//   opts.videoFrames: the video frames plugin is on (Settings → General). Off, a video gives up to 8 still frames.
//   opts.sheets(a): the contact sheets drawn for a video, { plan, images: [base64 JPEG] }, or null when they are not
//                 drawn (yet); then opts.sheetsAllowed key frames go one picture each.
//   opts.perPicture: a tag can follow each picture (false for Ollama: its pictures ride beside the text, so a note
//                 says what comes in which order).
//   opts.oldPics: an older message whose pictures are not sent again (Settings: older pictures on request): each goes
//                 as a one-line note instead, and the model looks again with view_chat_image (public/lookback.js).
//   opts.recent: one of the latest few user messages: a sound gets its whole Sound Sheet and its picture (older: a
//                 line). opts.canListen: the model can call listen_to_sound.
// Returns { parts, textNotes }: parts are image_url parts, with text parts for the tags between them.
export function buildAttachmentParts(attachments = [], model = null, opts = {}) {
  const { numbers = null, videoFrames = false, sheets = null, sheetsAllowed = OLD_VIDEO_FRAMES, perPicture = true, recent = true, canListen = false, oldPics = false } = opts;
  const parts = [];
  const textNotes = [];
  const order = []; // what each picture is, for the note that lists them when tags can't follow them
  const visionOk = supportsVision(model);
  const picture = (data, mime = 'image/jpeg') => parts.push({ type: 'image_url', image_url: { url: String(data).startsWith('data:') ? data : `data:${mime};base64,${data}` } });
  const tag = (text) => { if (perPicture) parts.push({ type: 'text', text }); };
  // A sound (a sound file, or a video's sound track) measured by the hearing plugin: its sheet, and its picture for a
  // model that sees.
  const sound = (a, name, kind) => {
    if (!recent) { textNotes.push(soundSummary(name, a.hearing, { kind, canListen })); return; }
    const pic = visionOk && /^data:image\//.test(String(a.soundPic || ''));
    if (pic) { picture(a.soundPic); tag(soundPictureLabel(name, kind)); order.push(`${name}: sound picture`); }
    textNotes.push(soundSheet(name, a.hearing, { kind, picture: pic, canListen }));
  };
  for (const a of attachments || []) {
    if (!a) continue;
    if (a.kind === 'image') {
      if (!numbers?.has(a) || !visionOk || !a.data) continue;
      if (oldPics) { textNotes.push(oldPictureNote(numbers.get(a), a.name)); continue; }
      picture(a.data, a.mime || 'image/png');
      tag(`[${imageTag(numbers.get(a))}]`);
      order.push(`${imageTag(numbers.get(a))} (${a.name || 'image'})`);
    } else if (a.kind === 'video' && visionOk && videoFrames && a.fps && numberedFrames(a).some((f) => f.data)) {
      // The video frames plugin: the sheets drawn for this model, or key frames one picture each until they are.
      const name = a.name || 'video.mp4';
      const drawn = sheets ? sheets(a) : null;
      if (drawn?.images?.length) {
        const { pages } = drawn.plan;
        drawn.images.forEach((b64, i) => {
          picture(b64);
          tag(sheetLabel(name, pages[i], i, pages.length));
          order.push(`${name} sheet ${i + 1}`);
        });
        textNotes.push(videoFramesNote(a, drawn.plan, { perPicture }));
      } else {
        const picked = framesForModel(a, Math.max(1, sheetsAllowed));
        for (const f of picked.frames) {
          picture(f.data);
          tag(frameLabel(name, f));
        }
        if (picked.frames.length) order.push(`${name} frames ${numberRanges(picked.frames.map((f) => f.n))}`);
        textNotes.push(videoFramesNote(a, picked, { perPicture }));
      }
      if (a.hearing) sound(a, name, 'video');
    } else if (a.kind === 'text' && a.pages?.length) {
      // A scanned PDF (lib/pdfpages.js): its text is in the message already; the pages go too, while the message is recent.
      if (!visionOk || oldPics || !recent) continue;
      const name = a.name || 'document.pdf';
      for (const p of a.pages) { picture(p.data, p.mime || 'image/jpeg'); tag(`[Page ${p.page} of ${name}]`); order.push(`page ${p.page} of ${name}`); }
    } else if (a.kind === 'pdf') {
      textNotes.push(`<attachment name="${a.name || 'document.pdf'}">\n${a.text || '[No text could be read from this PDF.]'}\n</attachment>`);
    } else if (a.kind === 'audio') {
      const name = a.name || 'sound';
      if (a.hearing) sound(a, name, 'sound');
      else textNotes.push(soundUnreadNote(name, a.hearingError || 'it was attached before Comedy Harness measured sounds'));
    } else if (a.kind === 'video') {
      const name = a.name || 'video.mp4';
      const mime = videoMime(name, a.mime);
      const bytes = videoByteSize(a);
      const dur = Number(a.duration);
      const durAttr = Number.isFinite(dur) && dur > 0 ? ` duration="${dur.toFixed(1)}s"` : '';
      // Up to 8 still frames: the plugin is off (a video read by it gives its 8 key frames), or the video is from before it.
      const frames = a.fps ? framesForModel(a, OLD_VIDEO_FRAMES).frames : Array.isArray(a.frames) ? a.frames.filter((f) => f && f.data) : [];
      if (visionOk && frames.length) {
        for (const f of frames) picture(f.data);
        order.push(`${name}: ${frames.length === 1 ? '1 still frame' : `${frames.length} still frames`}`);
        const times = frames.map((f) => `${Number(f.t || 0).toFixed(1)}s`).join(', ');
        const countWord = frames.length === 1 ? '1 still frame' : `${frames.length} still frames`;
        textNotes.push(`<attachment name="${name}" kind="video"${durAttr}>Shown as ${countWord} at ${times}; ${a.hearing ? 'its sound track is measured in the Sound Sheet that follows' : 'the sound track is not included'}.</attachment>`);
      } else {
        const details = [mime];
        if (Number.isFinite(dur) && dur > 0) details.push(`${dur.toFixed(1)}s`);
        if (bytes > 0) details.push(fmtSizeShort(bytes));
        const reason = !visionOk ? 'This model cannot see video or images.' : 'No preview frames could be extracted from this video.';
        textNotes.push(`<attachment name="${name}" kind="video"${durAttr}>\n[Video attachment (${details.join(', ')}). ${reason}]\n</attachment>`);
      }
      if (a.hearing) sound(a, name, 'video');
    }
  }
  // Ollama's pictures can't have text between them: say what each one is, in order (only when there is more than one
  // kind of thing, or tags would otherwise be missing).
  if (!perPicture && order.length && (order.length > 1 || numbers)) textNotes.push(`[The pictures with this message come in this order: ${order.join('; ')}.]`);
  return { parts, textNotes };
}

// ---- prefix stabilization: providers bill the repeated start of a prompt for less by themselves (DeepSeek, OpenAI,
// Gemini, and others) when it is byte-identical to the last request's.
// Moves volatile date/time lines (e.g. "Today: ...", "[Today: ...]", "Current date: ...") out of static system
// messages into the latest user message so the static system prefix stays byte-identical across turns and days.
const VOLATILE_LINE_RE = /^[ \t]*\[?[ \t]*(?:Today|Current date|Current time|Local time|Date)[ \t]*:[ \t]*[^\n\]]+\]?[ \t]*$/i;
const INLINE_TODAY_RE = /\[Today:[ \t]*[^\n\]]+\]/gi;

export function extractVolatileLines(systemText) {
  const src = String(systemText || '');
  if (!src) return { staticText: '', volatile: [] };
  const volatile = [];
  const kept = [];
  for (const line of src.split('\n')) {
    if (VOLATILE_LINE_RE.test(line)) {
      volatile.push(line.trim());
    } else if (INLINE_TODAY_RE.test(line)) {
      INLINE_TODAY_RE.lastIndex = 0;
      const stripped = line.replace(INLINE_TODAY_RE, (m) => { volatile.push(m.trim()); return ''; }).replace(/[ \t]{2,}/g, ' ').trimEnd();
      if (stripped.trim()) kept.push(stripped);
    } else {
      kept.push(line);
    }
  }
  const staticText = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { staticText, volatile };
}

export function stabilizePrefix(messages) {
  if (!Array.isArray(messages) || !messages.length) return messages;
  const volatile = [];
  let changed = false;
  const out = messages.map((m) => {
    if (m?.role !== 'system') return m;
    if (typeof m.content === 'string') {
      const { staticText, volatile: v } = extractVolatileLines(m.content);
      if (!v.length) return m;
      changed = true;
      volatile.push(...v);
      return { ...m, content: staticText };
    }
    if (Array.isArray(m.content)) {
      let partChanged = false;
      const nextParts = [];
      for (const c of m.content) {
        if (c?.type === 'text' && typeof c.text === 'string') {
          const { staticText, volatile: v } = extractVolatileLines(c.text);
          if (v.length) {
            partChanged = true;
            volatile.push(...v);
            if (staticText) nextParts.push({ ...c, text: staticText });
            continue;
          }
        }
        nextParts.push(c);
      }
      if (!partChanged) return m;
      changed = true;
      return { ...m, content: nextParts };
    }
    return m;
  });
  if (!changed || !volatile.length) return messages;
  const unique = [...new Set(volatile)];
  const suffix = unique.join('\n');
  let lastUser = -1;
  for (let i = out.length - 1; i >= 0; i--) if (out[i]?.role === 'user') { lastUser = i; break; }
  if (lastUser < 0) return out;
  const u = out[lastUser];
  if (typeof u.content === 'string') {
    const missing = unique.filter((line) => !u.content.includes(line));
    if (missing.length) out[lastUser] = { ...u, content: `${u.content}${u.content ? '\n\n' : ''}${missing.join('\n')}` };
  } else if (Array.isArray(u.content)) {
    const existingText = u.content.filter((c) => c?.type === 'text').map((c) => c.text || '').join('\n');
    const missing = unique.filter((line) => !existingText.includes(line));
    if (missing.length) {
      const parts = u.content.map((c) => ({ ...c }));
      const idx = parts.findIndex((c) => c.type === 'text');
      if (idx >= 0) parts[idx].text = `${parts[idx].text}${parts[idx].text ? '\n\n' : ''}${missing.join('\n')}`;
      else parts.unshift({ type: 'text', text: suffix });
      out[lastUser] = { ...u, content: parts };
    }
  }
  return out;
}

// Chat Completions history -> Anthropic Messages. Messages in a row from the same side are merged (tool results
// and the user's next words go in one user message), and the first message is the user's.
// An assistant message may carry thinking_blocks (thinking with its signature, from an Anthropic reply): they go
// back first, as the API requires when thinking is on and that reply called tools.
export function toAnthropic(messages) {
  let system = ''; const out = [];
  const push = (role, blocks) => {
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'system') { system += (system ? '\n\n' : '') + (typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n')); continue; }
    if (m.role === 'user') {
      const parts = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      const blocks = parts.map((c) => {
        if (c.type === 'image_url') return imageBlock(c.image_url.url);
        return { type: 'text', text: String(c.text || '').trim() };
      }).filter((b) => b.type !== 'text' || b.text);
      for (const img of m.images || []) blocks.push(imageBlock(`data:image/png;base64,${img}`)); // (Ollama's form, from a CLI history)
      push('user', blocks.length ? blocks : [{ type: 'text', text: '(empty message)' }]);
    } else if (m.role === 'assistant') {
      const blocks = [...(Array.isArray(m.thinking_blocks) ? m.thinking_blocks : [])];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const t of m.tool_calls || []) blocks.push({ type: 'tool_use', id: toolUseId(t.id), name: t.function.name, input: parseArgs(t.function.arguments) });
      if (blocks.length) push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: toolUseId(m.tool_call_id), content: String(m.content || '') || '(no output)' }]);
    }
  }
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: [{ type: 'text', text: '(continuing the conversation)' }] });
  return { system, messages: out };
}

// Chat Completions history -> OpenAI Responses (instructions + input items).
export function toResponses(messages) {
  let instructions = ''; const input = [];
  for (const m of messages) {
    if (m.role === 'system') instructions += (instructions ? '\n\n' : '') + (typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n'));
    else if (m.role === 'user') {
      if (Array.isArray(m.content)) {
        const items = m.content.map((c) => {
          if (c.type === 'image_url') return { type: 'input_image', image_url: c.image_url.url };
          return { type: 'input_text', text: c.text || '' };
        });
        input.push({ role: 'user', content: items });
      } else if (Array.isArray(m.images) && m.images.length) {
        input.push({ role: 'user', content: [{ type: 'input_text', text: m.content || ' ' }, ...m.images.map((img) => ({ type: 'input_image', image_url: `data:image/png;base64,${img}` }))] });
      } else {
        input.push({ role: 'user', content: m.content || ' ' });
      }
    } else if (m.role === 'assistant') {
      if (m.content) input.push({ role: 'assistant', content: m.content });
      for (const t of m.tool_calls || []) input.push({ type: 'function_call', call_id: t.id, name: t.function.name, arguments: typeof t.function.arguments === 'string' ? t.function.arguments || '{}' : JSON.stringify(t.function.arguments || {}) });
    } else if (m.role === 'tool') input.push({ type: 'function_call_output', call_id: m.tool_call_id, output: m.content || '' });
  }
  return { instructions, input };
}

// ---- effort (Settings and the model menu: Off, Auto, Low, Medium, High) for cloud models
// Auto sends nothing (the provider's default). Low / Medium / High: Anthropic gets a thinking budget, the Responses
// API reasoning.effort, OpenRouter its reasoning object, the rest of the Chat Completions providers reasoning_effort.
// Off: Anthropic's default is no thinking; OpenRouter and Gemini can turn it off; the others have no off switch.
// A provider that rejects the setting is asked again without it, and the model is remembered as not taking one
// (model.noEffort), so the menu says it has no thinking control.
export const EFFORT_BUDGET = { low: 2048, medium: 8192, high: 24576 };
export const EFFORT_LEVELS = ['low', 'medium', 'high'];
export function effortParams(wire, model, level) {
  const lv = String(level || 'on');
  if (!model || model.noEffort || lv === 'on') return {};
  const provider = String(model.provider || '');
  if (wire === 'anthropic') {
    if (!EFFORT_LEVELS.includes(lv)) return {};
    return { thinking: { type: 'enabled', budget_tokens: EFFORT_BUDGET[lv] } };
  }
  if (wire === 'responses') return EFFORT_LEVELS.includes(lv) ? { reasoning: { effort: lv } } : {};
  if (provider === 'openrouter') return lv === 'off' ? { reasoning: { enabled: false } } : EFFORT_LEVELS.includes(lv) ? { reasoning: { effort: lv } } : {};
  if (provider === 'deepseek') return {}; // deepseek-reasoner always thinks; deepseek-chat never does
  if (lv === 'off') return (provider === 'gemini' || provider === 'google') ? { reasoning_effort: 'none' } : {};
  return EFFORT_LEVELS.includes(lv) ? { reasoning_effort: lv } : {};
}
// The error text of a provider that does not take the effort setting on this model.
export const isEffortError = (msg) => /reasoning|thinking|budget_tokens|effort|unrecognized|unknown (field|param|name)|extra (inputs|fields)|not (permitted|supported|allowed)|invalid.*(param|argument)/i.test(String(msg || ''));
// With thinking on, Anthropic wants room for the answer after the budget, and takes no temperature.
export function fitThinking(payload) {
  const b = payload.thinking?.budget_tokens;
  if (b && (payload.max_tokens || 0) <= b) payload.max_tokens = b + 4096;
  if (b) delete payload.temperature;
  return payload;
}

// The start of the prompt kept the same from turn to turn (see stabilizePrefix): the date and time lines go from the
// system prompt (Anthropic's system, the Responses API's instructions, the Chat Completions system messages) to the
// latest user message.
export function stabilizePayload(wire, payload) {
  if (!payload) return payload;
  if (wire === 'anthropic') {
    if (typeof payload.system === 'string' && payload.system) {
      const { staticText, volatile } = extractVolatileLines(payload.system);
      if (volatile.length) {
        payload.system = staticText;
        const lastUser = [...(payload.messages || [])].reverse().find((m) => m?.role === 'user');
        if (lastUser && Array.isArray(lastUser.content)) {
          const existing = lastUser.content.filter((b) => b?.type === 'text').map((b) => b.text || '').join('\n');
          const missing = volatile.filter((line) => !existing.includes(line));
          if (missing.length) lastUser.content.push({ type: 'text', text: missing.join('\n') });
        }
      }
    }
    return payload;
  }
  if (wire === 'responses') {
    if (typeof payload.instructions === 'string' && payload.instructions) {
      const { staticText, volatile } = extractVolatileLines(payload.instructions);
      if (volatile.length) {
        payload.instructions = staticText;
        const lastUser = [...(payload.input || [])].reverse().find((x) => x?.role === 'user');
        if (lastUser) {
          if (typeof lastUser.content === 'string') {
            const missing = volatile.filter((line) => !lastUser.content.includes(line));
            if (missing.length) lastUser.content = `${lastUser.content}${lastUser.content ? '\n\n' : ''}${missing.join('\n')}`;
          } else if (Array.isArray(lastUser.content)) {
            const existing = lastUser.content.filter((c) => c?.type === 'input_text').map((c) => c.text || '').join('\n');
            const missing = volatile.filter((line) => !existing.includes(line));
            if (missing.length) lastUser.content.push({ type: 'input_text', text: missing.join('\n') });
          }
        }
      }
    }
    return payload;
  }
  if (Array.isArray(payload.messages)) payload.messages = stabilizePrefix(payload.messages);
  return payload;
}

// Server-sent events from a fetch Response (Node and the browser): each data line's JSON, until [DONE].
export async function* sseJson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        try { yield JSON.parse(data); } catch { /* a keep-alive or a broken line */ }
      }
    }
    const tail = (buf + dec.decode()).replace(/\r$/, '');
    if (tail.startsWith('data:')) {
      const data = tail.slice(5).trim();
      if (data && data !== '[DONE]') { try { yield JSON.parse(data); } catch { /* a keep-alive or a broken line */ } }
    }
  } finally { reader.releaseLock(); }
}
// NDJSON lines (Ollama's stream).
export async function* ndjson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        try { yield JSON.parse(line); } catch { /* skip */ }
      }
    }
    const tail = (buf + dec.decode()).trim();
    if (tail) { try { yield JSON.parse(tail); } catch { /* skip */ } }
  } finally { reader.releaseLock(); }
}
