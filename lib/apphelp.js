// app_help (roadmap item T67): the AI looks things up in the app's own guide (docs/, in ten languages). "How do I pair my phone with Comedy
// Harness? Where do I click?" was answered with "are you referring to a specific application you installed?" by a model that ran inside
// Comedy Harness. The guide has the same parts in every language: the question is looked for in English and in the user's language, and the
// answer comes in theirs, so the buttons are called what they are called on the screen. The everyday things (where to click) come from the
// picture guide (docs/guide), the rest from the pages of docs/<language>.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { intentText } from '../public/plugins/intents.js';
import { isStopword } from '../public/plugins/lang.js';

const FILES = ['install', 'features', 'permissions', 'models', 'tools', 'agents', 'git', 'cli', 'commands', 'plugins', 'extend']; const PHONE_FILES = ['install']; const LANGS = ['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN'];
const NOSPACE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u; const ROOM = 6500;
// The guide says which file of the source does what; that helps nobody who asks where to click.
const tidy = (t) => t.replace(/\s*[（(](?:[^()（）]*?`(?:lib|public|scripts|android|electron|rust|extension|docs|skills)\/[^)）]*|`[\w./-]+\.(?:m?js|cjs|css|json|java)`(?:[^()（）]*))[)）]/g, '').replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, '$1').replace(/<a id="[^"]*"><\/a>/g, '').trim();

// One file -> its pieces: [{ head: 'Features › Memory', text }], one for each paragraph, list entry or table row, in order
export function piecesOf(md) {
  const out = []; const heads = []; let code = false; let buf = []; const end = () => { const text = buf.join('\n').trim(); buf = []; if (text && heads.length) out.push({ head: heads.filter(Boolean).join(' › '), level: heads.length, text }); };
  for (const line of String(md).replace(/\r\n/g, '\n').split('\n')) {
    if (/^```/.test(line)) { code = !code; buf.push(line); continue; } if (code) { buf.push(line); continue; } const h = /^(#{1,4})\s+(.+)$/.exec(line); if (h) { end(); heads.length = h[1].length - 1; for (let i = 0; i < heads.length; i++) heads[i] ??= ''; heads[h[1].length - 1] = h[2].trim(); continue; }
    if (!line.trim()) { end(); continue; } if (/^\|[\s:|-]+\|$/.test(line)) continue; if (/^(?:[-*]\s|\d+\.\s|\|)/.test(line)) end(); buf.push(line);
  }
  end(); return out.filter((p) => !/^(?:---$|<p align|<a href|<\/p>|\[←|\*\*[^*]{2,40}(?::|：)\*\* \[)/.test(p.text));
}
// The picture guide's page: a section for each thing, with its heading and its paragraphs
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }; const plain = (h) => h.replace(/<br\s*\/?>/gi, '\n').replace(/<(?:b|strong)[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**').replace(/<[^>]+>/g, '').replace(/&(#?\w+);/g, (a, e) => entities[e] ?? a).replace(/\s+/g, ' ').trim();
export function piecesOfGuide(html) {
  const out = []; for (const m of String(html).matchAll(/<section\b[^>]*id="([\w-]+)"[^>]*>([\s\S]*?)<\/section>/g)) { const head = plain(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(m[2])?.[1] || ''); const text = [...m[2].matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((p) => plain(p[2])).filter(Boolean).join('\n'); if (head && text) out.push({ head: `Comedy Harness › ${head}`, level: 2, text, id: m[1] }); } return out;
}
const wordsOf = (q) => { const out = new Set(); for (const w of String(q || '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu) || []) { if (NOSPACE.test(w)) { for (let i = 0; i + 1 < w.length; i++) if (!/^\p{Script=Hiragana}+$/u.test(w.slice(i, i + 2))) out.add(w.slice(i, i + 2)); continue; } if (w.length < 2 || LANGS.some((l) => l !== 'ja' && isStopword(w, l)) || /^(?:comedy|harness|apps?|aplikasi\w*|aplicaci[oó]n|aplicativo|application|anwendung|приложени\p{L}*|click|klick\w*|please|find|button|where|want|put)$/u.test(w)) continue; out.add(w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w); } return [...out].slice(0, 20); };
// Words that say what to do, not with what: "change", "turn off", "mengubah"
const WEAK = /^(?:how|chang|switc?h?|turn|set|make|use|using|open|show|see|get|does|ändern|änder|mach|stell|benut|einsc|aussc|cambi|hacer|hago|poner|usar|mudar|fazer|faço|chang|faire|mettr|utili|cara|mengu|ganti|ubah|membu|pakai|bagai|измен|смени|сдела|включ|выклю|変更|方法|する|使い|更改|修改|怎么|如何|设置|변경|방법|어떻)/;
// How well each piece fits: a rare word counts more, one in the heading three times. -> [number]
function scores(pieces, words) {
  const low = pieces.map((p) => [p.head.toLowerCase(), p.text.toLowerCase()]); const begins = (t, w) => { let n = 0; for (let i = t.indexOf(w); i >= 0 && n < 8; i = t.indexOf(w, i + w.length)) if (NOSPACE.test(w) || i === 0 || !/[\p{L}\p{N}]/u.test(t[i - 1])) n++; return n; }; const out = pieces.map(() => 0); const hits = pieces.map(() => 0);
  for (const w of words) { const inHead = low.map(([h]) => begins(h, w)); const inText = low.map(([, t]) => begins(t, w)); const n = inHead.filter((x, i) => x || inText[i]).length; if (!n) continue; const rare = Math.log(1 + pieces.length / n) * (WEAK.test(w) ? 0.25 : 1); for (let i = 0; i < out.length; i++) { const v = (inHead[i] ? 3 : 0) + (inText[i] ? 1 + Math.log2(inText[i]) * 0.6 : 0); if (v) { out[i] += v * rare; hits[i]++; } } }
  return out.map((s, i) => s * (words.length > 2 && hits[i] < 2 ? 0.4 : 1) / Math.sqrt(1 + low[i][1].length / 900));
}

export function createAppHelp({ root, language = () => 'en', phone = false, read = (f) => fsp.readFile(f, 'utf8') }) {
  const kept = new Map(); // language -> its pieces
  async function guide(lang) {
    if (kept.has(lang)) return kept.get(lang); const all = []; if (!phone) { try { all.push(...piecesOfGuide(await read(path.join(root, 'docs', 'guide', lang, 'index.html'))).map((p, i) => ({ ...p, file: 'guide', i }))); } catch { /* not in this copy */ } } for (const file of phone ? PHONE_FILES : FILES) { let t; try { t = await read(path.join(root, 'docs', lang, `${file}.md`)); } catch { continue; } all.push(...piecesOf(t).map((p, i) => ({ ...p, file, i }))); }
    if (all.length) kept.set(lang, all); return all;
  }
  // (on a phone only what is about Comedy Chat: which part that is, the English one says)
  const ABOUT_PHONE = /phone|android|comedy chat|handy|m[oó]vil|celular|t[eé]l[eé]phone|portable|ponsel|\bhp\b|携帯|スマホ|휴대폰|핸드폰|폰|手机|телефон/i;
  const onlyPhone = (pieces, en) => (phone ? pieces.filter((_, i) => /comedy chat|moving to another device/i.test(en[i]?.head || '')) : pieces);
  return async function app_help(args = {}) {
    const ask = String(args.question ?? '').trim().slice(0, 500); if (!ask) throw new Error('question is required: what the user wants to know about this app.'); const lang = LANGS.includes(language()) ? language() : 'en'; const en = await guide('en'); let own = lang === 'en' ? en : await guide(lang); if (!en.length) throw new Error('The guide isn\'t in this copy of the app. It is on the web: https://github.com/1-7x2/comedy-harness/blob/main/docs/en/README.md'); if (own.length !== en.length) own = en;
    const words = wordsOf(ask); const english = intentText(ask); const a = scores(en, [...new Set([...words, ...wordsOf(english === ask ? '' : english)])]); const b = own === en ? a : scores(own, words); const mine = new Set(onlyPhone(own, en)); const ranked = own.map((p, i) => ({ p, i, s: mine.has(p) ? (Math.max(a[i], b[i]) + Math.min(a[i], b[i]) * 0.5) * (p.file === 'guide' ? 3 : !phone && /comedy chat/i.test(en[i]?.head || '') && !ABOUT_PHONE.test(ask) ? 0.3 : 1) : 0 })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s || x.i - y.i);
    const parts = [...new Set((phone ? [...mine] : own).filter((p) => p.level > 1).map((p) => p.head.split(' › ').slice(0, 2).join(' › ')))]; if (!ranked.length || ranked[0].s < 2.2) return `Nothing in the guide fits "${ask.slice(0, 120)}". Ask with other words, or tell the user that you don't know. Its parts: ${parts.slice(0, 60).join('; ')}.`;
    const took = new Set(); const per = new Map(); let room = ROOM; for (const x of ranked.slice(0, 30)) { if (x.s < ranked[0].s * 0.35) break; const n = per.get(x.p.head) || 0; if (n >= 3 && ranked.some((y) => y.p.head !== x.p.head && y.s >= ranked[0].s * 0.35 && !took.has(y.i))) continue; /* (one long part doesn't take the room of the others) */ const t = tidy(x.p.text); if (t.length > room) continue; per.set(x.p.head, n + 1); took.add(x.i); room -= t.length + 40; if (room < 400) break; }
    const out = []; let head = ''; for (const i of [...took].sort((x, y) => x - y)) { const p = own[i]; if (p.head !== head) { head = p.head; out.push(`\n## ${head}`); } out.push(tidy(p.text)); }
    return `From the guide of ${phone ? 'Comedy Chat' : 'Comedy Harness'}, the app you run in:\n${out.join('\n').trim()}\n\n(Answer from this, in the user's language, with the names of buttons and menus exactly as they stand here. What isn't in here you don't know: say so instead of guessing.)`;
  };
}
