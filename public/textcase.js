// How a label is written: every word starts with a capital (Title Case), except small words like "and" or "to" in the
// middle. The rules for every text of the app are in scripts/i18n/text-rules.md; scripts/i18n/style.mjs checks them.
//   titleCase('Extensions & sidecars') -> 'Extensions & Sidecars'
//   titleCase('percakapan baru', 'id') -> 'Percakapan Baru'
// The first and the last word always get a capital, a name keeps its own letters (GitHub, iPhone, REA), and what is in
// brackets explains, so it stays as it is: "Project Name (optional)". Chinese, Japanese and Korean have no capitals.
const words = (s) => new Set(s.split(' '));
export const SMALL = {
  en: words('a an the and or but nor of in on at to for by from with into as vs via per'),
  id: words('dan atau di ke dari untuk dengan yang pada oleh dalam sebagai per'),
  de: words('der die das den dem des ein eine einen einem einer eines und oder aber in im ins an am auf aus bei beim mit nach von vom zu zum zur für als per um'),
  es: words('el la los las un una unos unas y e o u de del al a en con por para'),
  fr: words('le la les un une des du de et ou à au aux en dans par pour sur avec'),
  pt: words('o a os as um uma uns umas e ou de do da dos das em no na nos nas ao à aos às com por para pelo pela num numa'),
  ru: words('и или а но в во на с со к ко о об от до из у для по за над под при без'),
};
// Endings written with a hyphen: "vault-mu" (your vault), "enregistrez-le" (save it).
const ENDINGS = { id: words('mu ku nya'), fr: words('le la les lui moi toi vous nous ce ci là y en t il elle'), pt: words('o a os as lo la los las me se te nos') };
// Words of the computer world that are written small everywhere: commands, programs, what a file or a branch is called.
const AS_WRITTEN = words('gh npm npx winget ctx ntfy comedy stdin origin cron');
// "Sign in" and "Turn on": the small word belongs to the verb here, so it gets its capital.
const WITH_VERB = /^(?:sign|signed|signing|turn|turned|log|logged|passed|zoom|mode)$/i;
const upper = (w) => w.replace(/\p{L}/u, (c) => c.toUpperCase());

function wordCase(w, lang, edge) {
  const ending = /^(\p{L}[\p{L}-]*)(\{\d+(?::t)?\})$/u.exec(w); if (ending) return wordCase(ending[1], lang, edge) + ending[2]; // key{1}: "keys"
  if (/[\d_~@$<>{}=\\/#]|\p{L}\.\p{L}|^\./u.test(w) || AS_WRITTEN.has(w)) return w; // a number, a path, a command, {0}
  const elided = /^([ldjnscmt]|qu)(['’])(\p{L}.*)$/iu.exec(w); // l’onglet: the word after the mark
  if (elided) return `${edge === 'first' ? upper(elided[1]) : elided[1].toLowerCase()}${elided[2]}${upper(elided[3])}`;
  if (/\p{L}.*\p{Lu}/u.test(w.split('-')[0])) return w.includes('-') ? w.split('-').map((p, i) => (i && !ENDINGS[lang]?.has(p) ? upper(p) : p)).join('-') : w; // GitHub, REA, OpenAI-Compatible
  if (w.includes('-')) return w.split('-').map((p, i) => (i && ENDINGS[lang]?.has(p) ? p : upper(p))).join('-'); // Auto-Read, Built-In
  const low = w.toLowerCase();
  return !edge && SMALL[lang]?.has(low) ? low : upper(w);
}

export function titleCase(text, lang = 'en') {
  const s = String(text ?? '');
  if (!/\p{Ll}/u.test(s) || /^(?:zh|ja|ko)\b/.test(lang)) return s;
  // Brackets and code are left alone; each part between " · ", ":" or "→" starts anew.
  return s.split(/(\([^()]*\)?|`[^`]*`|“[^”]*”)/).map((chunk, at, all) => (at % 2 ? chunk : chunk.split(/(\s[·→\u2014]\s|:\s)/).map((part, i, parts) => {
    if (i % 2) return part;
    const toks = part.split(/(\s+)/); const own = toks.map((t, k) => (k % 2 === 0 && /\p{L}|\{\d/u.test(t) ? k : -1)).filter((k) => k >= 0);
    const starts = i > 0 || at === 0; const ends = i < parts.length - 1 || at === all.length - 1 || /^\(/.test(all[at + 1] || '');
    return toks.map((t, k) => {
      if (!own.includes(k)) return t;
      const edge = starts && k === own[0] ? 'first' : (ends && k === own[own.length - 1]) || (lang === 'en' && /^(?:in|on)$/i.test(t) && k > 1 && WITH_VERB.test(toks[k - 2]));
      const m = /^([^\p{L}\p{N}{/.~#@$<\\]*)([\s\S]*?)([^\p{L}\p{N}}>)]*)$/u.exec(t);
      return m[1] + wordCase(m[2], lang, edge || m[3].startsWith('-')) + m[3]; // "Ein- oder Ausblenden": a part of a word, no small one
    }).join('');
  }).join(''))).join('');
}
