// The "joking" tone tags /j and /hj, wherever they stand in a message: at the start, in the middle of a sentence, at
// the end, in brackets, and written straight after a word, a mark, an emoji or Japanese/Chinese text ("lawyer/j",
// "lawyer!/j", "😂/j", "です/j"). Not in code, in a command line, in a path or an address, or in sums ("src/j", "C:/j",
// "i/j"). The page's marks, the notes the AI gets and the joke plugin (public/plugins/index.js) all ask here.

// A command line: on Windows its /j is a switch (robocopy a b /j), on macOS and Linux (and in Git Bash) a folder at the
// top of the disk (cd /j). Names that are also plain words ("where is my cat /j", "type me a joke /j", "find me one /j")
// count only with another switch (/s, -r), a path or a * in the line.
const COMMAND = /^\s*(?:[>$#]\s*)?(?:cmd|rd|rmdir|xcopy|robocopy|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|wmic|bcdedit|dism|diskpart|msiexec|powershell|pwsh|setx|takeown|runas|gpupdate|certutil|cscript|wscript|cd|pushd|ls|ll|sudo|mkdir|rm|cp|mv|ln|chmod|chown|df|du|umount|rsync|grep|diskutil|hdiutil)(?:\.exe)?(?=\s|$)/i;
const MAYBE = /^\s*(?:[>$#]\s*)?(?:del|erase|dir|copy|move|shutdown|reg|format|start|choice|timeout|ping|tracert|net|sc|where|tree|type|ren|cipher|cat|find|open|mount|touch|head|tail|less|file|stat)(?=\s|$)/i;
const commandLine = (line) => COMMAND.test(line) || (MAYBE.test(line) && (/\s\/(?!h?j(?![\p{L}\p{N}]))[a-z?]{1,4}(?=\s|$)|\s--?[a-z][\w-]*(?=\s|=|$)|\s~?\/[\w.-]+\/|[*\\]|\s[a-z]:|\s\S+\.[a-z]{1,5}(?=\s|$)/iu.test(line)));
const TAG = /\/(h?j)(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}_\\-])/giu;
const AFTER = /^(?:$|[\s)\]}>,!?;:…”’"'*~。、！？」』）]|\.(?![\p{L}\p{N}])|\p{Extended_Pictographic}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]|\/(?:s|srs|nsrs|lh|gen|genq|g|pos|neg|nm|t|hyp|hj|j|p|r|li|ij|rh|q)(?![\p{L}\p{N}_/]))/iu;
const PICTURE = /(?:\p{Extended_Pictographic}[\u{FE0F}\u{1F3FB}-\u{1F3FF}]*)$/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}ー々]$/u;
const TAGS_ONLY = /^(?:\/(?:s|srs|nsrs|lh|gen|genq|g|pos|neg|nm|t|hyp|hj|j|p|r|li|ij|rh|q))+$/i;
// Folder names people write a one-letter path after.
const FOLDER = /^(?:src|lib|bin|usr|etc|tmp|var|home|opt|app|apps|dist|build|test|tests|docs|public|assets|node|root|www|mnt|dev|config|scripts?|folder|drive|disk|path)$/i;
const CODEY = /[=<>{}[\]$|\\]|https?:|\d\s*\//;
function before(line, at) {
  const head = line.slice(0, at);
  if (!head || /[\s(（[“”‘’"'*~_]$/.test(head)) return true;
  if (PICTURE.test(head) || CJK.test(head)) return true;
  const word = /[^\s]+$/.exec(head)[0]; // what it is written straight after, back to the last space
  if (TAGS_ONLY.test(word)) return true;
  if (/[\\/@#]/.test(word) || CODEY.test(line)) return false;
  if (/[.,!?;…)。、！？」』）]$/.test(word)) return /[\p{L}\p{N})]/u.test(word) && !/^\.+$/.test(word);
  return /^[\p{P}]*\p{L}[\p{L}’']{2,}$/u.test(word) && !FOLDER.test(word.replace(/^[\p{P}]+/u, ''));
}
// Every /j and /hj of a text, with its place: [{ start, end, tag }].
export function findJokeTags(text) {
  const t = String(text || ''); const out = [];
  if (!t.includes('/') || t.length > 20000) return out;
  let offset = 0; let fence = false;
  for (const line of t.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !commandLine(line)) {
      const plain = line.replace(/`[^`]*`/g, (x) => ' '.repeat(x.length));
      for (const m of plain.matchAll(TAG)) {
        const end = m.index + m[0].length;
        if (AFTER.test(plain.slice(end)) && before(plain, m.index)) out.push({ start: offset + m.index, end: offset + end, tag: m[1].toLowerCase() });
      }
    }
    offset += line.length + 1;
  }
  return out;
}

// Internet tone tags and slang (shared by public/app.js and cli.js): the system prompt explains them in general, and
// every user message that uses one gets a short reading note so even small local models don't take "/s" literally.
export const TONE_TAGS = {
  s: 'sarcastic', sarc: 'sarcastic', j: 'joking', hj: 'half-joking', srs: 'serious', nsrs: 'not serious', lh: 'lighthearted',
  gen: 'genuine', g: 'genuine', genq: 'genuine question', pos: 'positive tone', neg: 'negative tone', neu: 'neutral tone',
  nm: 'not mad', nbh: 'not directed at anyone here', nay: 'not at you', ay: 'at you', rh: 'rhetorical', rt: 'rhetorical',
  t: 'teasing', ij: 'inside joke', p: 'platonic', r: 'romantic', c: 'copypasta', l: 'song lyrics', ly: 'song lyrics',
  li: 'literally', m: 'metaphorically', hyp: 'hyperbole', ex: 'exaggerating', f: 'fake', th: 'threat (usually a joking one)',
  cb: 'clickbait', q: 'quoting someone', ot: 'off-topic', lu: 'a little upset', nf: 'not forced', nbr: 'not being rude',
  npa: 'not passive-aggressive', pa: 'passive-aggressive', pc: 'positive connotation', nc: 'negative connotation', ref: 'a reference',
};
export const SLANG = {
  lol: 'laughing', lmao: 'laughing hard', lmfao: 'laughing really hard', rofl: 'laughing hard', fr: 'for real', frfr: 'for real, seriously',
  ngl: 'not gonna lie', tbh: 'to be honest', tbf: 'to be fair', imo: 'in my opinion', imho: 'in my humble opinion', iirc: 'if I remember correctly',
  afaik: 'as far as I know', idk: 'I don’t know', idc: 'I don’t care', smh: 'shaking my head (disappointed)', ikr: 'I know, right?',
  iykyk: 'if you know, you know', istg: 'I swear to god', ong: 'on god (I swear)', deadass: 'seriously', lowkey: 'kind of / quietly',
  // Everyday words that are also slang (bet, cap, mid, based, cope, ratio, npc) are left to the system prompt.
  highkey: 'very / openly', 'no cap': 'no lie, for real', sus: 'suspicious', 'touch grass': 'go outside, you are too online',
  'skill issue': 'you just need to get better (teasing)', rizz: 'charm', delulu: 'delusional (playfully)', 'it’s giving': 'it has the vibe of',
  slay: 'did great', slayed: 'did great', goated: 'the best', bussin: 'really good', yapping: 'talking a lot',
  brainrot: 'silly low-effort internet content', 'main character energy': 'acting like the star of the story',
  wdym: 'what do you mean', wyd: 'what are you doing', hbu: 'how about you', nvm: 'never mind', tysm: 'thank you so much',
  ty: 'thank you', yw: 'you’re welcome', btw: 'by the way', fyi: 'for your information', irl: 'in real life', tldr: 'too long, didn’t read (summary)',
  pov: 'point of view (sets up a scenario)', ftw: 'for the win', asf: 'very', ykwim: 'you know what I mean', ofc: 'of course', omw: 'on my way',
  brb: 'be right back', gg: 'good game / it’s over', ez: 'easy', xd: 'laughing', '💀': 'dying of laughter (not literally)',
  '😭': 'laughing or overwhelmed (often not actually sad)', '🗿': 'deadpan, unimpressed', '🙏': 'please or thank you',
};
export const TONE_GUIDE = `Internet tone tags and slang: people often end a sentence with a tone tag. /s = sarcastic (they mean the opposite of the literal words), /j = joking, /hj = half-joking, /srs = serious, /nsrs = not serious, /lh = lighthearted, /gen or /g = genuine, /genq = genuine question, /pos and /neg = positive or negative tone, /nm = not mad, /nbh = not directed at anyone here, /rh = rhetorical, /t = teasing, /ij = inside joke, /hyp = hyperbole, /ex = exaggerating, /li = literally, /m = metaphor, /p = platonic, /r = romantic, /c = copypasta, /l or /ly = song lyrics, /q = quoting, /ref = a reference, /f = fake, /th = threat (usually a joke), /ot = off-topic. Read the message in that tone: never take a /s or /j statement literally, and play along with the joke while still answering what they need. Understand common internet slang (ngl, fr, tbh, imo, lowkey, highkey, no cap, iykyk, istg, smh, mid, based, sus, rizz, delulu, 💀 or 😭 = laughing). Match a casual tone when the user is casual. Tone tags are theirs: your own answer has none, but when they used one and your joke could be misread. Inside code or shell commands, /s, /q and similar are command-line switches, not tone tags.`;

const TONE_RE = /(^|[\s(“"'])\/([a-z]{1,5})(?=\s*(?:$|[).,!?;:…”"'*~]|\/[a-z]|[A-Z](?![:\\/])|\p{Extended_Pictographic}))/gmu;
// Lines that look like shell commands: their /s, /q, /f are switches, not tone tags.
const CMD_LINE = /^\s*(?:[>$#]\s*)?(cmd|del|erase|rd|rmdir|dir|copy|xcopy|robocopy|move|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|reg|wmic|format|start|choice|timeout|ping|tracert|net|sc|bcdedit|dism|diskpart|msiexec|powershell|pwsh|setx|where|tree|type|ren|cipher|takeown|runas|gpupdate|certutil|cscript|wscript)\b|\b(cmd|del|rd|rmdir|xcopy|robocopy|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|wmic|bcdedit|dism|diskpart|msiexec|setx|takeown|gpupdate|certutil|cscript|wscript)(\.exe)?\s+\S*\/[a-z]/i;
const SLANG_WORDS = Object.keys(SLANG).filter((k) => /^[\p{L}’ ]+$/u.test(k));
const SLANG_EMOJI = Object.keys(SLANG).filter((k) => !SLANG_WORDS.includes(k));
const SLANG_RE = new RegExp(`(^|[^\\p{L}\\p{N}_-])(${SLANG_WORDS.sort((a, b) => b.length - a.length).map((k) => k.replace(/’/g, '[’\']').replace(/ /g, '\\s+')).join('|')})(?=$|[^\\p{L}\\p{N}_-])`, 'giu');

// Tone tags in prose (not in code, not in command lines), with their positions.
export function findToneTags(text) {
  const out = []; let offset = 0; let fence = false;
  for (const line of String(text || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !CMD_LINE.test(line)) {
      const masked = line.replace(/`[^`]*`/g, (x) => ' '.repeat(x.length));
      for (const mt of masked.matchAll(TONE_RE)) {
        const tag = mt[2].toLowerCase();
        if (!Object.hasOwn(TONE_TAGS, tag) || tag === 'j' || tag === 'hj') continue;
        const start = offset + mt.index + mt[1].length;
        out.push({ start, end: start + 1 + mt[2].length, tag, meaning: TONE_TAGS[tag] });
      }
    }
    offset += line.length + 1;
  }
  for (const x of findJokeTags(text)) out.push({ ...x, meaning: TONE_TAGS[x.tag] });
  return out.sort((a, b) => a.start - b.start);
}

export const stripToneTags = (text, find = findToneTags) => { let t = String(text || ''); for (const x of find(t).reverse()) t = t.slice(0, x.start) + t.slice(x.end); return t; };

export function toneNote(text, find = findToneTags) {
  if (!text || text.length > 4000) return '';
  const tags = [...new Map(find(text).map((x) => [x.tag, x])).values()];
  const prose = String(text).replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  const slang = new Map();
  if (prose.length < 1500) {
    for (const mt of prose.matchAll(SLANG_RE)) { const k = mt[2].toLowerCase().replace(/'/g, '’').replace(/\s+/g, ' '); if (Object.hasOwn(SLANG, k) && slang.size < 6) slang.set(k, SLANG[k]); }
    for (const e of SLANG_EMOJI) if (prose.includes(e) && slang.size < 6) slang.set(e, SLANG[e]);
  }
  if (!tags.length && !slang.size) return '';
  const parts = [
    ...tags.map((x) => `“/${x.tag}” = ${x.meaning}${x.tag === 's' || x.tag === 'sarc' ? ', so they mean the opposite of what they literally wrote' : ''}`),
    ...[...slang].map(([k, v]) => `“${k}” = ${v}`),
  ];
  return `[Reading guide added by Comedy Harness, not typed by the user: ${parts.join('; ')}.]`;
}
