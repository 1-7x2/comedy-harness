// The search box over your chats (GET /api/search): every word has to be in the chat, in any order and anywhere in it (its
// title, its tags, what was written), "words in quotes" stay together, and #tag finds chats with that tag. Capitals and
// accents don't matter. Each hit says which message to show and what to light up there.
// Pure: chats in, hits out.

// The same length as the text, so a place in one is the place in the other.
export const fold = (text) => String(text || '').replace(/[\u00C0-\u024F\u1E00-\u1EFF]/g, (c) => c.normalize('NFD')[0]).toLowerCase();

// 'budget "next year" #work' → { words: ['budget', 'next year'], tags: ['work'] }
export function parseSearch(q) {
  const words = []; const tags = [];
  for (const m of String(q || '').matchAll(/(#?)(?:"([^"]+)"?|(\S+))/g)) { const t = fold(m[2] ?? m[3]).replace(/\s+/g, ' ').trim().replace(/^#(?=.)/, ''); if (t && t !== '"') (m[1] || /^#./.test(m[3] || '') ? tags : words).push(t); }
  return { words: [...new Set(words)], tags: [...new Set(tags)] };
}

const textOfMessage = (m) => [m.content || '', ...(m.attachments || []).map((a) => a.name || '')].join(' ');
// -> { total, words, results: [{ chat, snippet, at (a message's id, or '' when only the title or a tag matched) }] }: chats
// with every word in their title first, then the newest.
export function searchChats(chats, q, { limit = 50, textOf = textOfMessage } = {}) {
  const { words, tags } = parseSearch(q); const whole = fold(q).replace(/["#]/g, '').replace(/\s+/g, ' ').trim();
  if (!words.length && !tags.length) return { total: 0, words: [], results: [] };
  const tagsOf = (s) => (Array.isArray(s.tags) ? s.tags : []).map(fold);
  // "#12" may be a pull request someone wrote about, not a tag: a # nobody uses as a tag is looked for as it is written.
  const asTag = []; const all = [...words]; const known = chats.flatMap(tagsOf);
  for (const t of tags) if (known.some((k) => k.startsWith(t))) asTag.push(t); else all.push(`#${t}`);
  const hits = [];
  for (const s of chats) {
    const own = tagsOf(s); if (!asTag.every((t) => own.some((k) => k.startsWith(t)))) continue;
    const head = `${fold(s.title)}\n${own.join('\n')}`; const missing = new Set(all.filter((w) => !head.includes(w))); const inTitle = !missing.size;
    let best = null;
    if (all.length) for (const m of s.messages || []) {
      const text = textOf(m); if (!text) continue;
      const low = fold(text); const here = all.filter((w) => low.includes(w)); if (!here.length) continue;
      for (const w of here) missing.delete(w);
      const points = here.length + (all.length > 1 && low.includes(whole) ? 1 : 0) - (m.role === 'tool' ? 0.5 : 0);
      if (!best || points > best.points) best = { m, text, low, here, points };
      if (best.points > all.length || (all.length === 1 && best.points === 1)) break; // it can't get better
    }
    if (missing.size) continue;
    let snippet = '';
    if (best) {
      const i = best.low.includes(whole) ? best.low.indexOf(whole) : Math.min(...best.here.map((w) => best.low.indexOf(w)));
      snippet = `${i > 40 ? '…' : ''}${best.text.slice(Math.max(0, i - 40), i + 100)}`.replace(/\*\*|__|~~|`+/g, '').replace(/\s+/g, ' ').trim(); // (as it reads, without the formatting marks)
    }
    hits.push({ chat: s, snippet, at: best?.m.id || '', inTitle: inTitle && all.length > 0 });
  }
  hits.sort((a, b) => (b.inTitle ? 1 : 0) - (a.inTitle ? 1 : 0) || (b.chat.updated || 0) - (a.chat.updated || 0));
  return { total: hits.length, words: all, results: hits.slice(0, limit).map(({ chat, snippet, at }) => ({ chat, snippet, at })) };
}
