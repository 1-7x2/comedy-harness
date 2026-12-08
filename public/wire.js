// The cloud wire formats, shared by the app and the CLI (they drifted apart before: the CLI sent one user message per
// tool result to Anthropic, which the API rejects when a reply called two tools, and knew no Responses API at all).
// The history is built in Chat Completions form; these turn it into the Anthropic Messages, OpenAI Responses and
// Gemini forms, add effort (thinking), multi-provider prompt caching, cache-warmer economics and multimodal blocks.
import { parseLooseJson } from './toolrepair.js';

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

// ---- multimodal capabilities & helpers (PDF visual blocks, audio attachments)
export const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;
const AUDIO_MIME_BY_EXT = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac', opus: 'audio/opus', webm: 'audio/webm' };
const AUDIO_FMT_BY_MIME = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/flac': 'flac', 'audio/aac': 'aac', 'audio/opus': 'opus', 'audio/webm': 'webm' };

export function audioFormat(mime = '', name = '') {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (AUDIO_FMT_BY_MIME[m]) return AUDIO_FMT_BY_MIME[m];
  const ext = String(name || '').toLowerCase().split('.').pop();
  return AUDIO_MIME_BY_EXT[ext] ? ext : 'mp3';
}
export function audioMime(name = '', format = '') {
  const f = String(format || '').toLowerCase() || String(name || '').toLowerCase().split('.').pop();
  return AUDIO_MIME_BY_EXT[f] || 'audio/mpeg';
}

export const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|mpe?g|3gp)$/i;
export const VIDEO_INLINE_MAX_BYTES = 20e6;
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
  return VIDEO_MIME_BY_EXT[ext] || 'video/mp4';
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

export function supportsNativePdf(model, wire = '') {
  if (!model) return false;
  if (model.pdf === true) return true;
  if (model.pdf === false) return false;
  const p = String(model.provider || '').toLowerCase();
  const n = String(model.name || '').toLowerCase();
  const w = String(wire || model.wire || '').toLowerCase();
  if (p === 'anthropic' || (w === 'anthropic' && /claude/.test(n))) {
    return !/claude-2|claude-instant|claude-3-haiku-20240307/.test(n);
  }
  if (p === 'google' || p === 'gemini' || w === 'gemini') {
    return /gemini-/.test(n);
  }
  if (w === 'responses') {
    if (p === 'openai' || p === 'azure') return /gpt-4o|gpt-4\.1|gpt-5|gpt-6|gpt-daybreak|o[134]/.test(n) && !/o3-mini/.test(n);
    return !!(model.caps?.includes('vision') || model.vision);
  }
  if (p === 'openai') {
    return /gpt-4o|gpt-4\.1|gpt-5|gpt-6|gpt-daybreak|o[134]/.test(n) && !/o3-mini/.test(n);
  }
  return false;
}

export function supportsNativeAudio(model, wire = '') {
  if (!model) return false;
  if (model.audio === true) return true;
  if (model.audio === false) return false;
  const p = String(model.provider || '').toLowerCase();
  const n = String(model.name || '').toLowerCase();
  const w = String(wire || model.wire || '').toLowerCase();
  if (p === 'google' || p === 'gemini' || w === 'gemini') return /gemini-/.test(n);
  if (p === 'openai' || p === 'azure') return /audio|realtime/.test(n);
  if (p === 'openrouter') return /google\/gemini-|openai\/.*(?:audio|realtime)/.test(n);
  if (p === 'mistral') return /voxtral/.test(n);
  return false;
}

export function supportsNativeVideo(model, wire = '') {
  if (!model) return false;
  if (model.video === true) return true;
  if (model.video === false) return false;
  const p = String(model.provider || '').toLowerCase();
  const n = String(model.name || '').toLowerCase();
  const w = String(wire || model.wire || '').toLowerCase();
  // Google Gemini native GenerateContent (inline_data up to 20 MB).
  if ((p === 'google' || p === 'gemini' || w === 'gemini') && !model.noGeminiNative) {
    return /gemini-/.test(n) && !/(?:^|[-/])(?:embedding|imagen|veo)|-image\b/.test(n);
  }
  // OpenRouter video_url (conservative: Gemini and Qwen-VL / Qwen-Omni families).
  if (p === 'openrouter') {
    if (/(?:^|~)google\/gemini-/.test(n) && !/(?:embedding|imagen|veo)|-image\b/.test(n)) return true;
    if (/(?:^|~)qwen\/qwen[\d.]*-(?:vl|omni)/.test(n)) return true;
    return false;
  }
  // DashScope / Alibaba OpenAI-compatible mode (Qwen-VL / Qwen-Omni / QVQ document video_url).
  if (p === 'dashscope' || p === 'alibaba' || p === 'alibaba-cn' || p === 'qwen' || p.startsWith('qwen-token-plan')) {
    return /qwen[\d.]*-(?:vl|omni)|qvq/.test(n);
  }
  return false;
}

export function hasNativePdfParts(messages) {
  return Array.isArray(messages) && messages.some((m) => Array.isArray(m?.content) && m.content.some((c) => c?.type === 'document' && c.data));
}

export function hasNativeAudioParts(messages) {
  return Array.isArray(messages) && messages.some((m) => Array.isArray(m?.content) && m.content.some((c) => c?.type === 'audio' && c.data));
}

export function hasNativeVideoParts(messages) {
  return Array.isArray(messages) && messages.some((m) => Array.isArray(m?.content) && m.content.some((c) => c?.type === 'video' && c.data));
}

// Pick the concrete wire for a request: OpenAI/Azure switches to Responses for native PDF input_file blocks;
// Google Gemini switches to native Gemini GenerateContent for native PDF/audio/video inline_data blocks.
export function resolveWire(model, messages = [], providerWire = '') {
  const base = String(providerWire || model?.wire || 'openai').toLowerCase();
  if (base === 'anthropic' || base === 'responses' || base === 'gemini') return base;
  const p = String(model?.provider || '').toLowerCase();
  if ((p === 'openai' || p === 'azure') && !model?.noResponses && hasNativePdfParts(messages)) return 'responses';
  if ((p === 'google' || p === 'gemini') && !model?.noGeminiNative && (hasNativePdfParts(messages) || hasNativeAudioParts(messages) || hasNativeVideoParts(messages))) return 'gemini';
  return base || 'openai';
}

// Build canonical multimodal parts & fallback text notes for PDF, audio and video attachments.
export function buildAttachmentParts(attachments = [], model = null, wire = '') {
  const parts = [];
  const textNotes = [];
  const pdfOk = supportsNativePdf(model, wire);
  const audioOk = supportsNativeAudio(model, wire);
  const videoOk = supportsNativeVideo(model, wire);
  const visionOk = supportsVision(model) || videoOk;
  for (const a of attachments || []) {
    if (!a) continue;
    if (a.kind === 'pdf') {
      if (a.data && pdfOk) {
        parts.push({ type: 'document', name: a.name || 'document.pdf', mime: a.mime || 'application/pdf', data: a.data });
      } else if (a.text) {
        textNotes.push(`<attachment name="${a.name || 'document.pdf'}">\n${a.text}\n</attachment>`);
      } else {
        textNotes.push(`<attachment name="${a.name || 'document.pdf'}">\n[No extractable text in this PDF. Switch to a model with native PDF support (Anthropic, Gemini, or OpenAI Responses) to view scanned pages or charts.]\n</attachment>`);
      }
    } else if (a.kind === 'audio') {
      if (a.data && audioOk) {
        const format = a.format || audioFormat(a.mime, a.name);
        parts.push({ type: 'audio', name: a.name || `audio.${format}`, mime: a.mime || audioMime(a.name, format), format, data: a.data });
      } else {
        textNotes.push(`<attachment name="${a.name || 'audio'}">\n[Audio attachment (${a.mime || audioMime(a.name, a.format)}), not supported by this model.]\n</attachment>`);
      }
    } else if (a.kind === 'video') {
      const name = a.name || 'video.mp4';
      const mime = videoMime(name, a.mime);
      const bytes = videoByteSize(a);
      const dur = Number(a.duration);
      const durAttr = Number.isFinite(dur) && dur > 0 ? ` duration="${dur.toFixed(1)}s"` : '';
      const frames = Array.isArray(a.frames) ? a.frames.filter((f) => f && f.data) : [];
      if (videoOk && a.data && bytes <= VIDEO_INLINE_MAX_BYTES) {
        const raw = String(a.data).replace(/^data:[^,]*,/, '');
        parts.push({ type: 'video', name, mime, data: raw });
      } else if (visionOk && frames.length) {
        for (const f of frames) {
          const url = String(f.data).startsWith('data:') ? f.data : `data:image/jpeg;base64,${f.data}`;
          parts.push({ type: 'image_url', image_url: { url } });
        }
        const times = frames.map((f) => `${Number(f.t || 0).toFixed(1)}s`).join(', ');
        const countWord = frames.length === 1 ? '1 still frame' : `${frames.length} still frames`;
        textNotes.push(`<attachment name="${name}" kind="video"${durAttr}>Shown as ${countWord} at ${times}; the sound track is not included.</attachment>`);
      } else {
        const details = [mime];
        if (Number.isFinite(dur) && dur > 0) details.push(`${dur.toFixed(1)}s`);
        if (bytes > 0) details.push(fmtSizeShort(bytes));
        const reason = !visionOk && !videoOk
          ? 'This model cannot see video or images.'
          : videoOk && bytes > VIDEO_INLINE_MAX_BYTES
            ? 'Over the 20 MB inline limit and no preview frames could be extracted.'
            : 'No preview frames could be extracted from this video.';
        textNotes.push(`<attachment name="${name}" kind="video"${durAttr}>\n[Video attachment (${details.join(', ')}). ${reason}]\n</attachment>`);
      }
    }
  }
  return { parts, textNotes };
}

// ---- prefix stabilization for prefix-cached providers (DeepSeek, Gemini, OpenAI, OpenRouter, Anthropic)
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
        if (c.type === 'document' && c.data) {
          return { type: 'document', source: { type: 'base64', media_type: c.mime || 'application/pdf', data: c.data }, ...(c.name ? { title: c.name } : {}) };
        }
        if (c.type === 'audio') return { type: 'text', text: `[audio: ${c.name || 'clip'}]` };
        if (c.type === 'video') return { type: 'text', text: `[video: ${c.name || 'clip'}]` };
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
          if (c.type === 'document' && c.data) {
            return { type: 'input_file', filename: c.name || 'document.pdf', file_data: `data:${c.mime || 'application/pdf'};base64,${c.data}` };
          }
          if (c.type === 'audio' && c.data) {
            return { type: 'input_audio', input_audio: { data: c.data, format: c.format || audioFormat(c.mime, c.name) } };
          }
          if (c.type === 'video') {
            return { type: 'input_text', text: `[video: ${c.name || 'clip'}]` };
          }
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

// Chat Completions history -> OpenAI Chat Completions wire (translates canonical document/audio parts).
export function toOpenAI(messages, model = null) {
  if (!Array.isArray(messages)) return messages;
  const isGemini = model?.provider === 'google' || model?.provider === 'gemini';
  return messages.map((m) => {
    if (m?.role !== 'user' || !Array.isArray(m.content)) return m;
    let changed = false;
    const content = m.content.map((c) => {
      if (c?.type === 'audio' && c.data) {
        changed = true;
        return { type: 'input_audio', input_audio: { data: c.data, format: c.format || audioFormat(c.mime, c.name) } };
      }
      if (c?.type === 'video' && c.data) {
        changed = true;
        const mime = videoMime(c.name, c.mime);
        const url = String(c.data).startsWith('data:') ? c.data : `data:${mime};base64,${c.data}`;
        return { type: 'video_url', video_url: { url } };
      }
      if (c?.type === 'document' && c.data) {
        changed = true;
        const dataUri = `data:${c.mime || 'application/pdf'};base64,${c.data}`;
        return isGemini
          ? { type: 'image_url', image_url: { url: dataUri } }
          : { type: 'file', file: { filename: c.name || 'document.pdf', file_data: dataUri } };
      }
      return c;
    });
    return changed ? { ...m, content } : m;
  });
}

// Strip JSON-Schema keywords Gemini's functionDeclarations reject.
function cleanGeminiSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(cleanGeminiSchema);
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === '$schema' || k === 'additionalProperties' || k === 'default' || k === '$id' || k === 'examples') continue;
    out[k] = cleanGeminiSchema(v);
  }
  return out;
}

// Chat Completions history -> Gemini GenerateContent wire (implicit-caching-friendly layout: static system_instruction
// first with volatile date lines moved out, plus inline_data blocks for PDF, audio and images).
export function toGemini(messages, tools = []) {
  const stable = stabilizePrefix(messages || []);
  let systemText = '';
  const contents = [];
  const callNames = new Map();
  const push = (role, parts) => {
    if (!parts.length) return;
    const last = contents.at(-1);
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  };
  for (const m of stable) {
    if (m.role === 'system') {
      const t = typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n');
      if (t) systemText += (systemText ? '\n\n' : '') + t;
      continue;
    }
    if (m.role === 'user') {
      const src = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      const parts = [];
      for (const c of src) {
        if (c.type === 'image_url') {
          const parsed = parseDataUrl(c.image_url?.url);
          if (parsed) parts.push({ inline_data: { mime_type: parsed.media, data: parsed.data } });
        } else if (c.type === 'document' && c.data) {
          parts.push({ inline_data: { mime_type: c.mime || 'application/pdf', data: c.data } });
        } else if (c.type === 'audio' && c.data) {
          parts.push({ inline_data: { mime_type: c.mime || audioMime(c.name, c.format), data: c.data } });
        } else if (c.type === 'video' && c.data) {
          parts.push({ inline_data: { mime_type: videoMime(c.name, c.mime), data: String(c.data).replace(/^data:[^,]*,/, '') } });
        } else if (c.text) {
          parts.push({ text: String(c.text) });
        }
      }
      for (const img of m.images || []) parts.push({ inline_data: { mime_type: 'image/png', data: img } });
      push('user', parts.length ? parts : [{ text: ' ' }]);
    } else if (m.role === 'assistant') {
      const parts = [];
      if (m.content) parts.push({ text: String(m.content) });
      for (const t of m.tool_calls || []) {
        const name = t.function?.name || 'tool';
        if (t.id) callNames.set(t.id, name);
        parts.push({ functionCall: { name, args: parseArgs(t.function?.arguments) } });
      }
      push('model', parts);
    } else if (m.role === 'tool') {
      const name = m.tool_name || callNames.get(m.tool_call_id) || 'tool';
      push('user', [{ functionResponse: { name, response: { output: String(m.content || '') } } }]);
    }
  }
  const out = { contents };
  if (systemText) out.system_instruction = { parts: [{ text: systemText }] };
  if (Array.isArray(tools) && tools.length) {
    const decls = tools.map((t) => {
      const fn = t?.function || t;
      if (!fn?.name) return null;
      const d = { name: fn.name, description: fn.description || '' };
      if (fn.parameters) d.parameters = cleanGeminiSchema(fn.parameters);
      return d;
    }).filter(Boolean);
    if (decls.length) out.tools = [{ functionDeclarations: decls }];
  }
  return out;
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

// ---- Multi-provider prompt caching
// 1. Anthropic direct: ephemeral cache_control on system prompt, last tool and last message block (up to 3 marks).
// 2. Anthropic models via OpenRouter: ephemeral cache_control passthrough on system prompt + last 1-2 messages.
// 3. OpenAI / Responses API: stable per-session prompt_cache_key.
// 4. Gemini / DeepSeek / prefix-cached providers: stabilizePrefix keeps the static system prefix byte-identical.
export function isOpenRouterAnthropic(model) {
  return model?.provider === 'openrouter' && /(?:^~?anthropic\/|\bclaude\b)/i.test(String(model?.name || ''));
}

export function promptCacheKey(sessionId, model = null) {
  const raw = String(sessionId || '').trim();
  if (!raw) return '';
  const clean = raw.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 48);
  const tag = model?.name ? `_${String(model.name).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 8)}` : '';
  return `comedy:${clean}${tag}`.slice(0, 64);
}

export function anthropicCache(payload, model, opts = {}) {
  if (model?.provider !== 'anthropic' || model.noCache || opts.noCache) return payload;
  const mark = { type: 'ephemeral' };
  if (typeof payload.system === 'string' && payload.system) payload.system = [{ type: 'text', text: payload.system, cache_control: mark }];
  if (Array.isArray(payload.tools) && payload.tools.length) payload.tools[payload.tools.length - 1] = { ...payload.tools[payload.tools.length - 1], cache_control: mark };
  const last = payload.messages?.at(-1);
  const block = Array.isArray(last?.content) ? last.content.at(-1) : null;
  if (block && ['text', 'tool_result', 'image', 'document'].includes(block.type)) last.content[last.content.length - 1] = { ...block, cache_control: mark };
  return payload;
}

function markOpenAIMessage(msg, mark) {
  if (!msg) return msg;
  if (typeof msg.content === 'string') {
    if (!msg.content) return msg;
    return { ...msg, content: [{ type: 'text', text: msg.content, cache_control: mark }] };
  }
  if (Array.isArray(msg.content) && msg.content.length) {
    const parts = msg.content.map((c) => (c && typeof c === 'object' ? { ...c } : c));
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i] && typeof parts[i] === 'object' && ['text', 'image_url'].includes(parts[i].type)) {
        parts[i] = { ...parts[i], cache_control: mark };
        return { ...msg, content: parts };
      }
    }
  }
  return msg;
}

export function openRouterAnthropicCache(payload, model, opts = {}) {
  if (!isOpenRouterAnthropic(model) || model?.noCache || opts.noCache) return payload;
  if (!Array.isArray(payload?.messages) || !payload.messages.length) return payload;
  const mark = { type: 'ephemeral' };
  const msgs = payload.messages.slice();
  // Mark system prompt
  let sysIdx = -1;
  for (let i = 0; i < msgs.length; i++) if (msgs[i]?.role === 'system') sysIdx = i;
  if (sysIdx >= 0) msgs[sysIdx] = markOpenAIMessage(msgs[sysIdx], mark);
  // Mark up to 2 recent non-system messages (total <= 3 breakpoints, within Anthropic's 4-mark limit).
  const candidates = [];
  for (let i = msgs.length - 1; i >= 0 && candidates.length < 2; i--) {
    const m = msgs[i];
    if (!m || m.role === 'system') continue;
    const hasContent = typeof m.content === 'string' ? m.content.length > 0 : Array.isArray(m.content) && m.content.length > 0;
    if (!hasContent) continue;
    if (m.role === 'user' || m.role === 'tool' || (m.role === 'assistant' && !m.tool_calls?.length)) candidates.push(i);
  }
  for (const idx of candidates) msgs[idx] = markOpenAIMessage(msgs[idx], mark);
  payload.messages = msgs;
  return payload;
}

export function applyPromptCache(wire, payload, model, opts = {}) {
  if (!payload || !model) return payload;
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
    return anthropicCache(payload, model, opts);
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
    if (!opts.noCache && !model.noCache && opts.sessionId) {
      const key = promptCacheKey(opts.sessionId, model);
      if (key) payload.prompt_cache_key = key;
    }
    return payload;
  }
  if (wire === 'gemini') {
    if (payload.system_instruction?.parts?.[0]?.text) {
      const { staticText, volatile } = extractVolatileLines(payload.system_instruction.parts[0].text);
      payload.system_instruction = { parts: [{ text: staticText }] };
      if (volatile.length && Array.isArray(payload.contents)) {
        const lastUser = [...payload.contents].reverse().find((c) => c?.role === 'user');
        if (lastUser && Array.isArray(lastUser.parts)) {
          const existing = lastUser.parts.map((p) => p?.text || '').join('\n');
          const missing = volatile.filter((line) => !existing.includes(line));
          if (missing.length) lastUser.parts.push({ text: missing.join('\n') });
        }
      }
    }
    return payload;
  }
  // OpenAI Chat Completions wire (OpenAI, OpenRouter, Gemini OpenAI-compat, DeepSeek, etc.)
  if (Array.isArray(payload.messages)) payload.messages = stabilizePrefix(payload.messages);
  if (opts.noCache || model.noCache) return payload;
  if (isOpenRouterAnthropic(model)) return openRouterAnthropicCache(payload, model, opts);
  if ((model.provider === 'openai' || model.provider === 'azure') && opts.sessionId) {
    const key = promptCacheKey(opts.sessionId, model);
    if (key) payload.prompt_cache_key = key;
  }
  return payload;
}

// Build a minimal keepalive request reusing the exact cached prefix to refresh TTL before expiry.
export function buildCacheWarmPayload(wire, model, messages = [], tools = [], opts = {}) {
  const keepalive = [...(messages || []), { role: 'user', content: '.' }];
  if (wire === 'anthropic') {
    const { system, messages: msgs } = toAnthropic(keepalive);
    const payload = { model: model.name, max_tokens: 1, stream: false, messages: msgs };
    if (system) payload.system = system;
    if (tools?.length) {
      payload.tools = tools.map((t) => {
        const fn = t?.function || t;
        return { name: fn.name, description: fn.description, input_schema: fn.parameters };
      });
    }
    applyPromptCache('anthropic', payload, model, opts);
    return { wire: 'anthropic', path: '/v1/messages', payload };
  }
  if (wire === 'responses') {
    const { instructions, input } = toResponses(keepalive);
    const payload = { model: model.name, input, max_output_tokens: 16, stream: false };
    if (instructions) payload.instructions = instructions;
    if (tools?.length) {
      payload.tools = tools.map((t) => {
        const fn = t?.function || t;
        return { type: 'function', name: fn.name, description: fn.description, parameters: fn.parameters };
      });
    }
    applyPromptCache('responses', payload, model, opts);
    return { wire: 'responses', path: '/responses', payload };
  }
  if (wire === 'gemini') {
    const payload = { ...toGemini(keepalive, tools), generationConfig: { maxOutputTokens: 1 } };
    applyPromptCache('gemini', payload, model, opts);
    return { wire: 'gemini', path: `/models/${encodeURIComponent(model.name)}:generateContent`, payload };
  }
  const payload = { model: model.name, messages: toOpenAI(keepalive, model), max_tokens: 1, stream: false };
  if (tools?.length) {
    payload.tools = tools.map((t) => (t?.type === 'function' ? t : { type: 'function', function: t }));
  }
  applyPromptCache('openai', payload, model, opts);
  return { wire: 'openai', path: '/chat/completions', payload };
}

export const isCacheError = (msg) => /cache_control|prompt_cache_key|cached_content|cachedContent/i.test(String(msg || ''));
export function stripCache(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  if (Array.isArray(payload.system)) payload.system = payload.system.map((b) => b.text).join('\n\n');
  for (const t of payload.tools || []) delete t.cache_control;
  for (const m of payload.messages || []) {
    if (Array.isArray(m.content)) {
      for (const b of m.content) if (b && typeof b === 'object') delete b.cache_control;
    }
  }
  delete payload.prompt_cache_key;
  delete payload.cached_content;
  delete payload.cachedContent;
  return payload;
}

// ---- Economics-aware Prompt Cache Warmer (settings.cacheWarmer, on by default)
// Only triggers a tiny keepalive before TTL expiry when expected cache-miss cost exceeds refresh cost.
export function cacheEconomics(model) {
  if (!model || !model.provider || model.provider === 'ollama') return null;
  const p = String(model.provider).toLowerCase();
  const n = String(model.name || '').toLowerCase();
  if (p === 'anthropic' || isOpenRouterAnthropic(model)) {
    return { family: 'anthropic', ttlMs: 300_000, leadMs: 45_000, readFactor: 0.1, writeFactor: 1.25, outputRatio: 5, minTokens: 2048, maxWarms: 2 };
  }
  if (p === 'deepseek' || (p === 'openrouter' && /deepseek/.test(n))) {
    return { family: 'deepseek', ttlMs: 300_000, leadMs: 45_000, readFactor: 0.1, writeFactor: 1.0, outputRatio: 2, minTokens: 2048, maxWarms: 2 };
  }
  if (p === 'openai' || p === 'azure' || model.wire === 'responses') {
    const readFactor = /gpt-5|gpt-6|o[134]/.test(n) ? 0.1 : /gpt-4\.1/.test(n) ? 0.25 : 0.5;
    return { family: 'openai', ttlMs: 300_000, leadMs: 45_000, readFactor, writeFactor: 1.0, outputRatio: 4, minTokens: 2048, maxWarms: 2 };
  }
  if (p === 'google' || p === 'gemini' || (p === 'openrouter' && /google\/gemini/.test(n))) {
    return { family: 'gemini', ttlMs: 300_000, leadMs: 45_000, readFactor: 0.25, writeFactor: 1.0, outputRatio: 4, minTokens: 4096, maxWarms: 2 };
  }
  return null;
}

export function shouldWarmCache({
  enabled = false,
  model = null,
  promptTokens = 0,
  cachedTokens = 0,
  idleMs = 0,
  warmCount = 0,
  nextTurnProbability = null,
  safetyMargin = 1.2,
  overheadTokens = 20,
  outputTokens = 4,
  economics = null,
} = {}) {
  const zero = { warm: false, expectedMissCost: 0, refreshCost: 0, expectedSavings: 0, waitMs: 0, pNextTurn: 0 };
  if (!enabled) return { ...zero, reason: 'disabled' };
  const econ = economics || cacheEconomics(model);
  if (!econ) return { ...zero, reason: 'unsupported_provider' };
  const maxWarms = econ.maxWarms ?? 2;
  if (warmCount >= maxWarms) return { ...zero, reason: 'max_warms' };
  const prefixTokens = Math.max(Number(promptTokens) || 0, Number(cachedTokens) || 0);
  if (prefixTokens < (econ.minTokens || 2048)) return { ...zero, reason: 'below_min_tokens' };
  if (idleMs >= econ.ttlMs) return { ...zero, reason: 'expired' };
  const warmAt = Math.max(0, econ.ttlMs - (econ.leadMs || 45_000));
  if (idleMs < warmAt) return { ...zero, reason: 'too_early', waitMs: warmAt - idleMs };
  const pNextTurn = typeof nextTurnProbability === 'number' && Number.isFinite(nextTurnProbability)
    ? Math.max(0, Math.min(1, nextTurnProbability))
    : Math.max(0.05, 0.7 * (0.5 ** warmCount));
  // Expected miss penalty avoided if user returns before expiry vs guaranteed refresh cost now (in input-token equivalents).
  const expectedMissCost = pNextTurn * prefixTokens * Math.max(0, econ.writeFactor - econ.readFactor);
  const refreshCost = prefixTokens * econ.readFactor + overheadTokens * econ.writeFactor + outputTokens * (econ.outputRatio || 4);
  const expectedSavings = expectedMissCost - refreshCost;
  const warm = expectedMissCost > refreshCost * safetyMargin;
  return { warm, reason: warm ? 'worth_it' : 'negative_ev', expectedMissCost, refreshCost, expectedSavings, waitMs: 0, pNextTurn };
}

export function createCacheWarmer({ isEnabled, onWarm, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const jobs = new Map(); // sessionId -> { timer, state }
  const cancel = (sessionId) => {
    const j = jobs.get(sessionId);
    if (!j) return;
    clearTimer(j.timer);
    jobs.delete(sessionId);
  };
  const cancelAll = () => { for (const id of [...jobs.keys()]) cancel(id); };
  const schedule = (sessionId, state) => {
    cancel(sessionId);
    if (!sessionId || !state?.model || !isEnabled?.()) return false;
    const econ = cacheEconomics(state.model);
    if (!econ) return false;
    const warmCount = state.warmCount || 0;
    const lastAt = state.lastAt || now();
    const idleMs = Math.max(0, now() - lastAt);
    // Pre-check whether warming at the warm boundary would even be worth it.
    const probe = shouldWarmCache({
      enabled: true, model: state.model, promptTokens: state.promptTokens || 0, cachedTokens: state.cachedTokens || 0,
      idleMs: Math.max(idleMs, econ.ttlMs - econ.leadMs), warmCount, economics: econ,
    });
    if (!probe.warm) return false;
    const delay = Math.max(100, (econ.ttlMs - econ.leadMs) - idleMs);
    const timer = setTimer(async () => {
      jobs.delete(sessionId);
      if (!isEnabled?.()) return;
      const decision = shouldWarmCache({
        enabled: true, model: state.model, promptTokens: state.promptTokens || 0, cachedTokens: state.cachedTokens || 0,
        idleMs: Math.max(0, now() - lastAt), warmCount, economics: econ,
      });
      if (!decision.warm) return;
      try {
        await onWarm?.(state, decision);
        schedule(sessionId, { ...state, lastAt: now(), warmCount: warmCount + 1 });
      } catch { /* keepalive is strictly best-effort */ }
    }, delay);
    timer?.unref?.();
    jobs.set(sessionId, { timer, state });
    return true;
  };
  return { schedule, cancel, cancelAll, activeCount: () => jobs.size };
}

// Server-sent events from a fetch Response (Node and the browser): each data line's JSON, until [DONE].
export async function* sseJson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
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
}
// NDJSON lines (Ollama's stream).
export async function* ndjson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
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
  if (buf.trim()) { try { yield JSON.parse(buf); } catch { /* skip */ } }
}
