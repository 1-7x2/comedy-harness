// A Word, Excel or PowerPoint file attached to the chat, for create_pdf (roadmap item T91): "make a PDF of it" has to make it of the file, and the
// AI only reads its text. The window remembers the file itself while it is open, the terminal where it is. Nothing of it is saved with the chat, so
// after a restart only the text is left, and create_pdf says so. Shared by the window, the terminal and the server.
export const OFFICE_FILE = /\.(?:docx?|docm|dotx|rtf|odt|xlsx?|xlsm|xlsb|ods|pptx?|pptm|ppsx|odp)$/i;
const kept = new Map(); // the id of an attachment -> the file (window), or its path (terminal)
export const keepOffice = (a, file) => { if (a?.id && OFFICE_FILE.test(a.name || '')) kept.set(a.id, file); };

// Is this the same text, typed again? (qwen3.5:4b was asked for a PDF of an attached Word file, and gave its text as Markdown: the PDF had lost the
// file's fonts, pictures and pages.) Counted word by word, so a summary or a translation is another text.
const wordsOf = (s) => String(s || '').replace(/<(style|script)\b[\s\S]*?<\/\1>|<[^>]*>/gi, ' ').replace(/&[a-z]+;/gi, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
// asked: the user only wanted the PDF, and no change. Then what a model adds ("a helpful total time") is its own idea, and the file counts all the same.
export function typedAgain(text, typed, asked = false) { const a = wordsOf(text); const b = wordsOf(typed); if (a.length < 4 || b.length > a.length * (asked ? 3 : 1.3)) return false; const left = new Map(); for (const w of a) left.set(w, (left.get(w) || 0) + 1); let both = 0; for (const w of b) { const n = left.get(w); if (n) { both++; left.set(w, n - 1); } } return both / (asked ? a.length : Math.max(a.length, b.length)) >= 0.85; }
const CHANGES = /(?<!\p{L})(?:add|append|insert|include|change|replace|translat\w*|short\w*|summar\w*|only|just the|without|except|bigger|smaller|rewrite|fix|correct\w*|improve|in (?:german|english|french|spanish)|übersetz\w*|kürz\w*|ohne|nur|ergänz\w*|füg\w*|änder\w*|korrigier\w*|traduc\w*|traduz\w*|tradui\w*|resum\w*|résum\w*|sin|solo|añad\w*|agreg\w*|cambi\w*|corri[gj]\w*|sans|seulement|ajout\w*|terjemah\w*|ringkas\w*|tanpa|hanya|tambah\w*|ubah\w*|perbaiki\w*|sem|apenas|adicion\w*|mud\w*|перевед\p{L}*|сократ\p{L}*|без|только|добав\p{L}*|измен\p{L}*|исправ\p{L}*)(?!\p{L})|翻訳|要約|だけ|なし|追加|変更|修正|번역|요약|없이|추가|변경|수정|翻译|总结|只|不要|添加|修改/iu;
export const plainWish = (said) => { const t = String(said || '').trim(); return !!t && t.length <= 160 && !/\n/.test(t) && !CHANGES.test(t); };

// The attached file a call names, the newest one when it names nothing at all, or the one whose text was typed again.
export function officeOf(args = {}, messages = []) {
  const given = String(args.source ?? args.file ?? '').trim(); if (/[\\/]|^https?:/i.test(given)) return null;
  const all = (messages || []).flatMap((m) => (m.role === 'user' ? m.attachments || [] : [])).filter((a) => OFFICE_FILE.test(a?.name || '')).reverse(); const typed = given ? '' : ['markdown', 'content', 'html', 'url'].map((k) => args[k]).find((t) => typeof t === 'string' && t.trim()); if (typed) { const asked = plainWish([...(messages || [])].reverse().find((m) => m.role === 'user')?.content); const a = all.find((x) => kept.has(x.id) && typedAgain(x.text, typed, asked)); return a ? { name: a.name, a } : null; }
  const low = given.toLowerCase(); const bare = (s) => s.toLowerCase().replace(/\.[^.]+$/, '');
  const a = given ? all.find((x) => x.name.toLowerCase() === low) || all.find((x) => bare(x.name) === bare(given)) || all.find((x) => headOf(x.text) === bare(given)) : all[0]; return a ? { name: given || a.name, a } : null;
}
// (models give the heading of a Word file as its name)
function headOf(text) { return String(text || '').split(/\r?\n/).find((l) => l.trim())?.replace(/^[#\s]+/, '').trim().toLowerCase() || ''; }
// -> { the name as the call says it: the file's data address, or its path in the terminal, or '' when only the text is left }. When it names none, the
// names of those that are attached with null, for the error.
export async function officeFor(args, messages, read) { const f = officeOf(args, messages); if (!f) { const last = [...(messages || [])].reverse().find((m) => m.role === 'user' && (m.attachments || []).some((a) => OFFICE_FILE.test(a?.name || ''))); return String(args.source ?? args.file ?? '').trim() && last ? Object.fromEntries(last.attachments.filter((a) => OFFICE_FILE.test(a?.name || '')).map((a) => [a.name, null])) : {}; } const file = kept.get(f.a.id); const data = typeof file === 'string' ? file : file ? await read(file) : ''; return { [f.name]: OFFICE_FILE.test(f.name) || typeof file === 'string' ? data : String(data).replace(/^data:[^;,]*/, (m) => `${m};name=${encodeURIComponent(f.a.name)}`) }; } // (called by its heading, it still says what kind of file it is)
