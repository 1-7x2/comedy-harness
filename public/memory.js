// Long-term memory rules: what is worth remembering about the user.
//
// Modeled on how Google's Gemini agent handles memory, mapped with REA from the Antigravity
// language server (static strings only, no code copied) and the published Gemini CLI memory rules:
//   - a memory records who the user is or how they want to be helped. What they asked about isn't one;
//   - saving starts from an explicit request ("remember that…"), a stable fact the user states about
//     themselves, a standing rule ("always", "never", "from now on"), or a correction;
//   - memories keep their source (you / the agent / auto) and are updated or removed, not piled up;
//   - memories are starting points, not ground truth: the user's newer word wins;
//   - when in doubt, don't save.
// Small local models ignore "don't save questions" in a prompt (a 7B model saved "Search latest
// Deltarune chapter information." as a project), so the rules are also enforced in code:
// memoryGate() runs before the extra model call and vetMemory() checks every memory the model returns.

// (topic: something the user comes back to in several chats; only lib/learnmemory.js finds those)
export const MEM_CATS = ['preference', 'fact', 'project', 'rule', 'topic', 'note'];

// ------------------------------------------------------------------ words
const STOP = new Set(('the a an and or but of to in on at for with from by as is are was were be been being am i im ive id ill me my mine '
  + 'we our us you your it its this that these those they them their he she his her user users so just also please now then '
  + 'very really there here what which who will would can could should do does did not no yes').split(' '));
const stem = (w) => {
  if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
  if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
  return w;
};
// Chinese and Japanese write without spaces and Korean glues its particles on ("이름은", "이름이"), so a whole sentence
// was one word and nothing ever matched it. Such a run is read as pairs of letters instead, the usual way to search
// those languages: "東京に住んでいます" → 東京, 京に, に住… and a question with 東京 finds it. Thai and Lao too.
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}ー々]+/gu;
const isPairs = (w) => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}ー々]+$/u.test(w);
const pairs = (run) => { const c = [...run]; return c.length < 3 ? [run] : c.slice(1).map((x, i) => c[i] + x); };
const splitScripts = (t) => String(t).replace(NO_SPACES, (run) => ` ${pairs(run).join(' ')} `);
const words = (t) => splitScripts(String(t).toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')).split(/\s+/).filter(Boolean);
// Content words, lightly stemmed: "Prefers short replies" -> prefer, short, reply.
export const memTokens = (t) => new Set(words(t).filter((w) => !STOP.has(w)).map(stem));
const coverage = (A, B) => { if (!A.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / A.size; };

// Duplicate check for saving (kept as before: long words, no stemming).
const dupeTokens = (t) => new Set(splitScripts(String(t).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')).split(/\s+/).filter((w) => w.length > 2 || isPairs(w)));
export function memSimilar(a, b) {
  const A = dupeTokens(a); const B = dupeTokens(b);
  if (!A.size || !B.size) return 0;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size);
}

// ------------------------------------------------------------------ reading the user's message
const FILLER = /^(?:(?:hey|hi|hello|yo|ok|okay|so|and|but|also|btw|well|um+|uh+|pls|plz|please|hmm+|alright|oh|ah|lol|haha+|because|since|cause|cuz|coz)\b[\s,!.:;-]*)+/i;
const WH = /^(?:what|whats|who|whos|whom|whose|when|whens|where|wheres|why|how|hows|which|wat|wut)\b/i;
const AUX_Q = /^(?:is|isnt|are|arent|am|was|wasnt|were|werent|do|does|doesnt|did|didnt|can|cant|could|couldnt|will|wont|would|wouldnt|should|shouldnt|shall|may|might|must|have|havent|has|hasnt|had)\s+(?:i|you|u|ya|we|they|he|she|it|this|that|there|these|those|my|your|our|their|the|a|an|any|anyone|anybody|someone|somebody)\b/i;
const POLITE = /^(?:can|could|would|will)\s+(?:you|u)\b/i; // "Can you search…" is a request, not a question about the user
const TASK = /^(?:search|find|look|google|browse|tell|show|explain|write|make|create|build|fix|give|list|translate|summari[sz]e|open|run|check|help|generate|draw|compare|research|get|fetch|try|describe|recommend|suggest|review|refactor|debug|calculate|compute|convert|read|analy[sz]e|install|download|update|add|remove|delete|rename|edit|change|implement|code|program|play|sing|roast|brainstorm|teach|define|continue|go|lets|let me|send|post|plan|design|draft|rewrite|improve|optimi[sz]e|test|deploy|start|set|setup|clean|format|scan|inspect|reverse|decompile|port|migrate|upgrade|count|sort|solve|answer|guess|predict|pick|choose|name|rate|grade|proofread|correct|paraphrase|simplify|expand|shorten|outline|visit|watch|load|i want|i need|i would like|id like|im looking|i am looking)\b/i;
const NEG_RULE = /^(?:dont|do not|never|avoid|no more|quit|stop\s+\w+ing)\b/i;
const RULE_START = /^(?:always|never|from now on|going forward|in (?:the )?future|next time|whenever|by default|only|use|keep|prefer|answer|reply|respond|speak|talk|be)\b/i;
const STANDING = /\b(?:always|never|from now on|going forward|moving forward|in (?:the )?future|next time|every ?time|whenever|by default|each time|for (?:all )?future|in (?:all|every) (?:future )?(?:chats?|conversations?|answers?|repl(?:y|ies)|responses?)|for (?:all|every) (?:my )?(?:chats?|conversations?|answers?|repl(?:y|ies)|responses?|code|projects?))\b/i;
const PRONOUN = /\b(?:you|your|u|me|my|i|im|we|our|us)\b/i;
const EXPLICIT = /\b(?:remember|memori[sz]e)\s*(?:that|this|:|,|-|–|i\b|im\b|my\b|me\b|to\b|we\b|our\b|for (?:next|future|later)|forever)|^remember\b|\bkeep (?:that |this |it )?in mind\b|\b(?:take|make) (?:a )?note\b|\bnote (?:that|this|down)\b|\b(?:save|store|add|put) (?:this|that|it)\b.{0,20}\bmemory\b|^(?:save|store|add|put) (?:to|in|into) (?:your |my |the )?(?:memory|saved info)\b|\b(?:dont|do not|never) forget\s*(?:that|this|:|,|-|–|i\b|im\b|my\b|me\b|we\b|our\b)|\bfor future (?:chats|reference|conversations)\b/i;
const RECALL = /^(?:do|did|dont|didnt) (?:you|u) (?:still )?remember\b/i; // asking what is remembered, not asking to remember
const FORGET = /\bforget\s+(?:that|what i|about\s+(?:my|me|that|the)|my\b|i\b|im\b|the (?:fact|memory))|\b(?:stop remembering|delete (?:that|this|the) memory|remove (?:that|this|it) from (?:your )?memory)\b|\b(?:no longer|not anymore|(?:dont|do not) \w+ (?:\w+ )?anymore)\b/i;
const CORRECTION = /\b(?:i (?:said|meant|told you)|thats not (?:right|what i)|you (?:keep|always) (?:\w+ing|forget|ignore|use|add|say|write|give))\b/i;
const CORRECTION_LEAD = /^(?:no|nope|nah|wrong|incorrect|actually)\b[\s,!.-]+/i;
const ADV = "(?:(?:really|usually|mostly|mainly|always|never|often|only|currently|now|also|still|actually|generally|normally|primarily|exclusively|definitely|personally|kinda|do not|dont|no longer|prefer to|tend to|like to|love to|used to)\\s+)*";
const I_FACT = new RegExp(`\\b(?:i|we)\\s+${ADV}(?:use|prefer|like|love|enjoy|hate|dislike|work|live|study|code|program|speak|run|own|build|develop|teach|main|maintain|design|switched|moved|migrated|upgraded|downgraded|started using|stopped using|go by|identify as|was born|grew up|graduated|write|learn|learned|learnt)\\b`, 'i');
const IM = /\b(?:im|i am)\s+(?!(?:looking|searching|trying|wondering|curious|getting|having|stuck|confused|not sure|unsure|asking|bored|tired|hungry|sleepy|done|back|here|ready|going to|gonna|about to|playing|watching|reading|thinking|sorry|glad|happy|sad|fine|good|ok|okay|alright|lost|so|kidding|joking|serious|sure|afraid|worried|excited|wanting|planning|still waiting|waiting|out|off|on my way|interested in (?:the|this|that|what|how|knowing|learning about|finding))\b)[\p{L}\p{N}]/iu;
const MY = /\bmy\s+(?:[\p{L}\p{N}-]+\s+){0,3}(?:is|are|was|=)\s+\S/iu;
const MY_KEY = /\bmy\s+(?:name|nickname|job|role|title|pronouns|age|birthday|time ?zone|os|operating system|setup|stack|editor|ide|(?:native|first|main|preferred) language|language|favou?rite|hobby|hobbies|project|startup|company|team|school|university|major|website|github|channel|username|handle|pc|laptop|computer|machine|gpu|cpu|ram|phone)s?\b/i;
const CALL_ME = /\b(?:call me|i go by|address me as|refer to me as|my names|im called|i am called)\b/i;
const WE_FACT = /\b(?:we|our (?:team|company|studio|group)|my (?:team|company|studio))\s+(?:mostly\s+|only\s+|usually\s+|always\s+|now\s+)?(?:use|uses|prefer|prefers|work|works|build|builds|develop|develops|run|runs|deploy|deploys|write|writes|code|ship|ships|maintain|maintains|follow|follows)\b/i;
const EN = /\b(?:the|a|an|i|im|you|your|my|me|we|our|is|are|was|were|be|to|of|and|or|in|on|at|it|for|with|this|that|what|how|why|who|when|where|which|do|does|did|can|could|will|would|should|not|no|yes|please|thanks|thank|hey|hi|hello|never|always|mind|ok|okay|yeah|yep|nope|sure|cool|nice|great|good|bad|lol)\b/i;
// "in", "a", "was" or "me" are words in other languages too ("Ich baue eine App in Rust"): such a text is English only when
// it also has a word that is nothing but English, or none that plainly belongs to one of the other languages.
const EN_SURE = /\b(?:the|i|im|ive|my|we|our|you|your|is|are|were|of|and|it|for|with|this|that|what|how|why|who|when|where|which|does|did|can|could|would|should|always|never|please|thanks)\b/i;
const NOT_EN = /(?<![\p{L}\p{N}])(?:ich|mein|meine|meinen|bin|und|der|das|ein|eine|einen|nicht|mit|für|je|mon|ma|mes|suis|les|des|une|et|avec|pour|yo|mi|mis|soy|vivo|el|los|las|una|con|para|que|trabajo|eu|meu|minha|sou|moro|trabalho|uso|em|com|não|uma|saya|aku|adalah|dan|di|yang|untuk|dengan|tinggal)(?![\p{L}\p{N}])/iu;
const isEnglish = (flat) => EN_SURE.test(flat) || (EN.test(flat) && !NOT_EN.test(flat));

function sentencesOf(text) {
  return text
    .split(/(?<=[.!?;])\s+|\n+|\s*[,–—]\s+(?=(?:i|im|ive|my|we|our|btw|also|please|(?:can|could|would|will) (?:you|u))\b)|\s+(?=(?:because|since|cause|cuz|coz|and|but|so)\s+(?:i|im|ive|my|we|our)\b)/i)
    .map((s) => s.replace(FILLER, '').trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}
const isQuestion = (s) => !POLITE.test(s) && (/\?\s*$/.test(s) || WH.test(s) || AUX_Q.test(s));

// What kind of memory-worthy statement one sentence is, or null.
function classify(raw) {
  let s = raw.replace(/[’']/g, '').replace(/\bnever\s*mind\b/gi, '').trim();
  if (!s) return null;
  if (EXPLICIT.test(s) && !RECALL.test(s)) return 'explicit';
  if (FORGET.test(s) && !isQuestion(s)) return 'forget';
  if (CORRECTION.test(s) && !isQuestion(s)) return 'correction';
  s = s.replace(CORRECTION_LEAD, '');
  if (isQuestion(s)) return null; // questions, lookups and "how do I…" say nothing lasting about the user
  if (STANDING.test(s) && (TASK.test(s) || POLITE.test(s) || NEG_RULE.test(s) || RULE_START.test(s) || PRONOUN.test(s))) return 'rule';
  if (NEG_RULE.test(s)) return 'rule';
  if (TASK.test(s) || POLITE.test(s)) return null; // one-off tasks: "Search latest X", "Write me a script"
  if (CALL_ME.test(s) || I_FACT.test(s) || IM.test(s) || MY.test(s) || MY_KEY.test(s) || WE_FACT.test(s)) return 'fact';
  return null;
}

// Decides, without a model call, whether a message could hold something worth remembering.
// Returns { ok, explicit, forget, english, parts } where parts are the sentences that qualify,
// each with its kind: explicit, forget, correction, rule, fact (or other, for non-English text).
export function memoryGate(text) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ') // code blocks
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ') // links
    .replace(/<[^>]{1,200}>/g, ' ')
    .trim();
  const all = sentencesOf(clean);
  const english = isEnglish(clean.replace(/[’']/g, '')) || all.some((s) => TASK.test(s.replace(/[’']/g, '')));
  const out = { ok: false, explicit: false, forget: false, english, parts: [] };
  if (!english) {
    // The rules above are English. Elsewhere, only questions are filtered here; the model and vetMemory do the rest.
    out.parts = all.filter((s) => !/[?？؟]\s*$/.test(s)).map((s) => ({ text: s, kind: 'other' }));
  } else {
    for (const s of all) {
      const kind = classify(s);
      if (kind) out.parts.push({ text: s, kind });
    }
  }
  out.ok = out.parts.length > 0;
  out.explicit = out.parts.some((p) => p.kind === 'explicit');
  out.forget = out.parts.some((p) => p.kind === 'forget' || p.kind === 'explicit' || p.kind === 'other');
  return out;
}

// What the user asks to have kept, in their own words: "Remember that I prefer tabs" -> ["I prefer tabs"]. No model needed,
// and nothing rewritten. Only where it is plain where it starts ("that", a colon, "I" or "my" right after the word) and
// that nothing else is asked for in the same sentence; anything less plain is left to the model ([]).
const KEEP_HEAD = new RegExp(`^(?:${[
  "(?:(?:can|could|would|will) (?:you|u) (?:please )?|i(?: want| need|'d like| would like) you to |you (?:should|must) )?(?:please )?(?:always )?(?:(?:remember|memori[sz]e|(?:do not|don't|dont|never) forget)(?: for (?:next time|later|the future|(?:this|the|my|our) (?:project|repo|repository|codebase|folder)))?|(?:save|store|add|put|write)(?: this| that| it| (?:a |this )?(?:note|fact|rule))?(?: down)? (?:to|in|into) (?:your |my |the |this |our )?(?:(?:project|repo)(?:'s)? |long[- ]term )?(?:memory|saved info)(?: for (?:this|the|my|our) (?:project|repo|repository|codebase|folder))?)(?:\\s*[:–-]\\s*|,?\\s+(?:that|this)\\s*[:,]\\s*|,?\\s+that\\s+|,?\\s+(?=(?:i|i'm|im|i've|my|we|our|always|never)\\b))",
  '(?:tolong |mohon |coba )?(?:ingat(?:lah|kan)?|catat(?:lah)?|simpan(?:lah)?|jangan lupa)(?: ya)?(?: ini)?(?: (?:di|ke|dalam|ke dalam) (?:memori|ingatan|info tersimpan)(?: (?:proyek|projek|kamu|ini))*)?(?: untuk (?:proyek|projek) ini)?(?:\\s*:\\s*|,?\\s+(?:kalau|bahwa|kalo)\\s+)', // Indonesian
  '(?:por favor,? )?(?:recuerda|acu[eé]rdate(?: de)?|anota|guarda|no olvides)(?: esto)?(?: en (?:la |tu )?(?:memoria|informaci[oó]n guardada)(?: del proyecto)?)?(?: para este proyecto)?(?:\\s*:\\s*|\\s+que\\s+)', // Spanish
  '(?:por favor,? )?(?:lembr[ea](?:-se)?(?: de)?|anote|guarde|salve|n[aã]o (?:se )?esque[cç]a(?: de)?)(?: isto| isso| disso)?(?: n[ao]s? (?:sua |suas )?(?:mem[oó]ria|informa[cç][oõ]es salvas)(?: do projeto)?)?(?: para este projeto)?(?:\\s*:\\s*|\\s+que\\s+)', // Portuguese
  "(?:s'il (?:te|vous) pla[iî]t,? )?(?:souviens-toi|souvenez-vous|rappelle-toi|rappelez-vous|retiens|retenez|notez?|enregistrez?|n'oublie[zs]? pas)(?: ceci| ça| bien)?(?: dans (?:la |ta |votre |les |tes |vos )?(?:m[eé]moire|infos enregistr[eé]es)(?: du projet)?)?(?: pour ce projet)?(?:\\s*:\\s*|\\s+que\\s+|\\s+qu'(?=\\p{L}))", // French
  '(?:bitte )?(?:merke? dir|merken sie sich|denk daran|notiere?|speichere?|vergiss nicht)(?: bitte)?(?: das)?(?: (?:im|in|in den|in deinen) (?:projektged[aä]chtnis|ged[aä]chtnis|gespeicherten infos))?(?: f[uü]r dieses projekt)?(?:\\s*:\\s*|,?\\s+dass\\s+)', // German
  '(?:пожалуйста,? )?(?:запомни(?:те)?|запиши(?:те)?|сохрани(?:те)?|не забудь(?:те)?)(?: это)?(?: в (?:память|сохран[её]нные сведения)(?: проекта)?)?(?: для этого проекта)?(?:\\s*:\\s*|,?\\s+что\\s+)', // Russian
  '(?:请|請)?(?:你|您)?(?:帮我|幫我)?(?:(?:为|為|给|給)(?:这个|這個)(?:项目|專案))?(?:(?:记住|記住|记下|記下|别忘了|別忘了|不要忘记|不要忘記)(?:了)?|(?:保存|存|记|記)(?:到|进|進|在)(?:项目|專案)?(?:记忆|記憶|已保存的信息))\\s*[：:，,]?\\s*', // Chinese
  '(?:これを)?(?:このプロジェクト(?:用に|のために|では)?[、,]?)?(?:(?:プロジェクトの)?(?:メモリー?|記憶)に)?(?:覚えて|記憶して|メモして|保存して)(?:おいて)?(?:ください|くださいね|ね)?\\s*[：:]\\s*', // Japanese, before it
  '(?:이거\\s*)?(?:이 프로젝트(?:에 대해|용으로|에서)?\\s*)?(?:(?:프로젝트\\s*)?(?:메모리|기억)에\\s*)?(?:기억해|메모해|저장해)\\s*(?:줘|주세요|둬)?\\s*[：:]\\s*', // Korean, before it
].join('|')})`, 'iu');
// Japanese and Korean ask for it at the end: 私は紅茶が好きだと覚えておいて, 나는 차를 좋아한다고 기억해 줘.
const KEEP_TAIL = /(?:(?:だ|です)?(?:と|って|ことを|のを)[、,]?\s*(?:覚えて|記憶して|メモして)(?:おいて|いて)?(?:ください|くれ|ね|くださいね)?|(?:는 걸|는 것을|라고|다고)\s*(?:꼭\s*)?(?:기억해|메모해)\s*(?:줘|주세요|둬|두세요)?)\s*[。．.!！]*$/u;
// "My cat is called Miso. Remember that.": what stands before it.
const KEEP_THAT = /^(?:please |pls )?(?:(?:remember|memori[sz]e|save|keep|don'?t forget) (?:this|that|it)(?: (?:for (?:next time|later|the future)|to (?:your )?memory))?(?:,? (?:please|pls|ok|okay))?|ingat (?:itu|ini)(?: ya)?|recu[eé]rdalo|gu[aá]rdalo|lembre-se disso|guarde isso|retiens(?:-le| ça)|merk dir das|запомни это|记住这个|記住這個|(?:これを)?(?:覚えて|記憶して)(?:おいて)?(?:ください|ね)?|기억해\s*(?:줘|주세요|둬))\s*[.!。！]*$/iu;
const LEAD = /^(?:(?:hey|hi|hello|ok|okay|so|and|but|also|btw|by the way|oh|well)\b[\s,!.:-]*)+/i;
const ALSO_ASKS = /[,;]\s+(?:and |then |and then |also |but )?(?:please |then )?/gi;
export function askedToKeep(userText) {
  const clean = String(userText || '').replace(/\r\n?/g, '\n').replace(/```[\s\S]*?```/g, ' ').trim(); const out = [];
  if (!clean || clean.length > 4000) return out;
  const paras = clean.split(/\n[ \t]*\n/);
  for (const para of paras) {
    const parts = para.split(/(?<=[.!?。！？])\s+|(?<=[。！？])|\n/).map((x) => x.replace(LEAD, '').trim()).filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const s = parts[i].replace(/’/g, "'"); let text = '';
      const head = KEEP_HEAD.exec(s);
      if (head) {
        text = parts[i].slice(head[0].length).trim();
        if (!text && /[:：]\s*$/.test(head[0])) { text = para.slice(para.indexOf(parts[i]) + parts[i].length).trim(); i = parts.length; } // "Remember this:" and a list below it
        else if (/\?\s*$/.test(text)) { if (!POLITE.test(s)) continue; text = text.replace(/\s*\?+\s*$/, ''); } // ("Remember that time…?" is a question)
      } else if (KEEP_TAIL.test(s)) text = parts[i].slice(0, KEEP_TAIL.exec(s).index).trim();
      else if (KEEP_THAT.test(s) && i > 0 && !isQuestion(parts[i - 1])) text = parts[i - 1];
      text = text.replace(/[\s,]+(?:please|pls|plz|thanks|thank you|ok|okay)\s*[.!]*$/i, '').trim();
      if (text.length < 3 || /^(?:time|day|one|thing|chat|conversation|bug|when|what|how|to)\b/i.test(text)) continue;
      if ([...text.matchAll(ALSO_ASKS)].some((m) => TASK.test(text.slice(m.index + m[0].length)))) continue; // ("…, and fix the bug": two things in one)
      out.push(text);
    }
  }
  return [...new Set(out)].slice(0, 5);
}

// Words a memory may add on top of what the user wrote ("I speak Indonesian" -> "Prefers Indonesian").
const GENERIC = new Set(('prefer want use like love enjoy hate dislike name call answer reply replie respons response write code work '
  + 'always never only mostly usually speaker language short concise brief detailed').split(' ').map(stem));
// Small models copy their prompt's examples. A memory may not name things the user never mentioned,
// and (for English) at most a few of its words may be new.
function inventsThings(text, userText, english) {
  const said = String(userText).toLowerCase().replace(/[’']/g, '');
  const names = String(text).split(/\s+/).slice(1).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter((w) => /^\p{Lu}/u.test(w));
  if (names.some((w) => !said.includes(w.toLowerCase().slice(0, Math.max(4, w.length - 3))))) return true;
  if (!english) return false; // translated memories are expected to use new words
  const mine = memTokens(text); const theirs = memTokens(userText);
  const novel = [...mine].filter((w) => !theirs.has(w) && !GENERIC.has(w)).length;
  return mine.size <= 3 ? novel > 1 : novel / mine.size >= 0.4;
}

// The parts of the message a memory could have come from (at least 30% of its words appear there).
function hostsOf(text, gate) {
  const mine = memTokens(text);
  return gate.parts.filter((p) => coverage(mine, memTokens(p.text)) >= 0.3);
}

// A model may replace a known memory only with one about the same thing ("Uses Windows 10" -> "Uses Windows 11").
export function canReplace(oldText, newText) {
  return coverage(memTokens(oldText), memTokens(newText)) > 0;
}

// Memories made into one keep every chat they came from, and what the user did to one of them. When one doesn't say where
// it came from, nor does the whole: then it never goes when a chat is deleted.
export function keepChats(target, sources) {
  if (sources.every((x) => x.chats?.length)) target.chats = [...new Set(sources.flatMap((x) => x.chats))]; else delete target.chats;
  for (const k of ['asked', 'edited']) if (sources.some((x) => x[k])) target[k] = true;
  return target;
}

// A known memory may be forgotten only when the user asked to forget it in this message.
export function canForget(memoryText, gate) {
  if (!gate?.forget) return false;
  const mine = memTokens(memoryText);
  return gate.parts.some((p) => p.kind !== 'fact' && p.kind !== 'rule' && coverage(mine, memTokens(p.text)) > 0);
}

// ------------------------------------------------------------------ checking a memory before saving it
const SECRET = /\b(?:api[ _-]?keys?|passwords?|passwd|passphrase|secret|tokens?|bearer|credentials?|private key|seed phrase|otp|2fa code|pin code)\b|\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{30,}/i;
const TRANSIENT = /\b(?:looking (?:for|up|into)|search(?:es|ed|ing)? (?:for|about|the)|searching|asked (?:about|for|how|what|when|where|why|whether|if|a question)|asking (?:about|for|how|what|whether|if)|wants? to (?:know|find|learn about|look up|see)|wanted to (?:know|find)|wondering|curious (?:about|whether|if|to know)|inquir\w*|seeking (?:info|information|details|help)|trying to (?:find|figure out|look up|get info)|needs? (?:help with|info|information|to know|an answer|the latest)|(?:information|info|details|news|updates?) (?:about|on|regarding|for)|latest (?:news|info|information|chapter|episode|version|update|release|patch)e?s?|ha[sd] a question)\b/i;
const MOMENT = /\b(?:right now|today|tonight|this (?:chat|conversation|session|message|time)|just now|at the moment|currently (?:asking|looking|searching|trying|working on this))\b/i;
const PROBLEM = /\b(?:is broken|crash(?:es|ed|ing)?|errors?|bugs?|buggy|not working|doesnt work|isnt working|fail(?:s|ed|ing)?|stuck on)\b/i;

// Checks one memory before it is saved. source: 'auto' (auto-memory) or 'agent' (the remember tool).
// Returns { ok: true, text, category } or { ok: false, reason }.
export function vetMemory(item, { userText = '', gate = memoryGate(userText), source = 'auto' } = {}) {
  const no = (reason) => ({ ok: false, reason });
  const text = String(item?.text ?? '').replace(/\s+/g, ' ').trim().replace(/^[-*•]\s*/, '').slice(0, 400);
  if (text.length < 4) return no('it is empty');
  const flat = text.replace(/[’']/g, '');
  if (SECRET.test(flat)) return no('memories never hold passwords, keys, tokens or other secrets');
  const category = MEM_CATS.includes(item?.category) ? item.category : 'note';
  const transient = TRANSIENT.test(flat) || MOMENT.test(flat);
  const why = 'it describes something the user asked about, searched for or is doing right now, not a lasting fact about them. Save only what the user says about themselves or asks you to remember';
  if (source !== 'auto') return transient && !gate.explicit ? no(why) : { ok: true, text, category };

  // Auto-memory: the memory has to come from a part of the message that qualifies, never from a question or a task.
  if (!gate.ok) return no('the message has no lasting fact, preference or rule in it');
  const hosts = hostsOf(text, gate);
  if (!hosts.length) return no('it is not something the user said about themselves');
  if (inventsThings(text, userText, gate.english)) return no('it adds things the user did not say');
  if (typeof item?.evidence === 'string' && item.evidence.trim()) {
    const ev = memTokens(item.evidence);
    const fromUser = coverage(ev, memTokens(userText)) >= 0.6;
    const qualifying = memTokens(gate.parts.map((p) => p.text).join(' '));
    if (fromUser && coverage(ev, qualifying) < 0.6) return no('it comes from a question or a one-off request');
  }
  if (hosts.some((p) => p.kind === 'explicit')) return { ok: true, text, category }; // the user asked for it in so many words
  if (transient) return no(why);
  if (PROBLEM.test(flat)) return no('it is about a current problem, not about the user');
  return { ok: true, text, category };
}

// "I'm building a chess engine in Rust, how do I store the board?" says something before it asks: the two are read apart.
// Not after "if" or "when": that is part of the question.
const ASKS_AFTER = /([^.!?\n]+?),\s+(?=(?:how|what|whats|which|where|why|when|who|can|could|should|would|is|are|do|does|did|any)\b[^.!?\n]*\?)/gi;
const saidFirst = (text) => String(text || '').replace(ASKS_AFTER, (all, said) => (/^\s*(?:(?:and|but|so|ok|okay)\s+)?(?:if|when|whenever|once|after|before|suppose|supposing|imagine|say|assuming|unless|while|since|in case|let'?s say)\b/i.test(said) ? all : `${said}. `));

// The same care for something a model says it learned from several earlier chats (lib/learnmemory.js). texts: the user's
// own words in each chat; item.chats: the numbers of the ones it comes from. It has to stand on what the user wrote there,
// and a topic on at least two chats. Returns { ok: true, text, category, from: [places in texts] } or { ok: false, reason }.
export function vetLearned(item, texts) {
  const no = (reason) => ({ ok: false, reason });
  // (a small model copies the question along: "Building a chess engine in Rust, how do I store the board?")
  const text = saidFirst(String(item?.text ?? '').replace(/\s+/g, ' ')).split(/(?<=[.!?？])\s*(?=\S)/).filter((x) => !/[?？]\s*$/.test(x)).join(' ').trim().replace(/^[-*•]\s*/, '').replace(/([^.])\.$/, '$1').slice(0, 400);
  if (text.length < 4) return no('it is empty');
  const flat = text.replace(/[’']/g, ''); if (SECRET.test(flat)) return no('memories never hold passwords, keys, tokens or other secrets');
  const category = MEM_CATS.includes(item?.category) ? item.category : 'note'; const mine = memTokens(text);
  const named = [...new Set((Array.isArray(item?.chats) ? item.chats : [item?.chats]).map((n) => Math.trunc(Number(n)) - 1))].filter((i) => texts[i]);
  const from = named.filter((i) => coverage(mine, memTokens(texts[i])) >= 0.3);
  if (!from.length) return no('it is not something the user wrote in those chats');
  const all = from.map((i) => texts[i]).join('\n');
  if (inventsThings(text, all, isEnglish(all.replace(/[’']/g, '')))) return no('it adds things the user did not say');
  if (category === 'topic') return from.length > 1 ? { ok: true, text, category, from } : no('a topic has to come up in more than one chat');
  if (TRANSIENT.test(flat) || MOMENT.test(flat) || PROBLEM.test(flat)) return no('it is about one moment or one problem, not about the user');
  if (!from.some((i) => hostsOf(text, memoryGate(saidFirst(texts[i]))).length)) return no('it is not something the user said about themselves');
  return { ok: true, text, category, from };
}

// Pulls the JSON array out of a model reply (tolerates thinking tags, code fences and chatter).
export function parseMemoryReply(out) {
  const s = String(out || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/g, '');
  for (const m of [s.match(/\[[\s\S]*\]/), s.match(/\[[\s\S]*?\]/)]) {
    if (!m) continue;
    try { const v = JSON.parse(m[0]); if (Array.isArray(v) && (!v.length || v.some((x) => x && typeof x === 'object'))) return v.filter((x) => x && typeof x === 'object'); } catch { /* try the next shape */ }
  }
  // Not a list, or a broken one (["Chat 1": {...}]): every object in it that can be read.
  return (s.match(/\{[^{}]*\}/g) || []).map((t) => { try { return JSON.parse(t); } catch { return null; } }).filter((x) => typeof x?.text === 'string');
}

// ------------------------------------------------------------------ prompts
export const MEMORY_PROMPT = `You keep a small long-term memory about the user, like a good assistant's notes. Read the user's latest message and decide whether it states something that will still be true and useful in future, unrelated conversations.

Save something only when the user:
- explicitly asks you to remember it ("remember that…", "keep in mind…");
- states a stable fact about themselves: their name or what to call them, job, skills, the tools, OS or languages they use, where they live, a project of their own they keep working on;
- states a lasting preference or a standing rule for how you should answer or work ("always…", "never…", "from now on…", "I prefer…");
- corrects you in a way that should apply next time too.

Never save:
- questions, searches or lookups, however detailed ("What is…", "Search latest X", "Find…", "How do I…"). Asking about a topic says nothing lasting about the user;
- one-off tasks or requests ("write a Lua script", "fix this bug", "translate this");
- what the user is looking for, asking about, reading or curious about right now;
- greetings, small talk, the mood of the moment, details of the current conversation;
- guesses about the user that they did not state;
- passwords, keys, tokens or other secrets;
- anything already known, unless it changed (then replace it).

Write each memory as a short note without "The user", e.g. "Prefers TypeScript over JavaScript", "Name is Budi", "Uses Windows 11".

Reply with ONLY a JSON array of at most 2 items. Each item: {"text": "...", "category": "preference" | "fact" | "project" | "rule" | "note", "evidence": "the user's exact words that state it"}. To change a known memory add "replaces": its number. If the user asks you to forget a known memory, add {"forget": its number}. Reply [] when nothing qualifies. That is the right answer for most messages.

Examples:
"Search latest Deltarune chapter information." -> []
"What's the capital of Japan?" -> []
"Write me a Lua script that prints hello" -> []
"hey how's it going" -> []
"Any news on the Tour de France? I'm a huge cycling fan btw" -> [{"text": "Big cycling fan", "category": "fact", "evidence": "I'm a huge cycling fan"}]
"I'm a nurse, so keep medical explanations technical from now on" -> [{"text": "Nurse; wants technical medical explanations", "category": "fact", "evidence": "I'm a nurse, so keep medical explanations technical from now on"}]
"Remember that my name is Marisol" -> [{"text": "Name is Marisol", "category": "fact", "evidence": "my name is Marisol"}]
Known "1. Uses Ubuntu 22.04", user writes "I upgraded to Ubuntu 24.04 last week" -> [{"text": "Uses Ubuntu 24.04", "category": "fact", "evidence": "I upgraded to Ubuntu 24.04", "replaces": 1}]`;

// For several earlier chats at once (lib/learnmemory.js).
export const LEARN_PROMPT = `You keep a small long-term memory about one user. You get parts of several of their earlier chats: only what the user wrote, each chat with its number and title. Find what will still be true and useful in future, unrelated chats.

Look for:
- what the user states about themselves: their name, job, skills, the tools, OS or languages they use, where they live, a project of their own they keep working on;
- lasting preferences and standing rules for how you should answer or work;
- topics they come back to: something that comes up in two or more of these chats. Its category is "topic" and its text names the topic in a few words.

Never save questions, searches or one-off tasks as facts, guesses the user did not state, moods, the problem of the moment, passwords, keys or tokens, or anything already known (unless it changed: then replace it).

Write each one as a short note without "The user", in the words the user used, e.g. "Prefers TypeScript over JavaScript", "Building a chess engine in Rust", "Roblox Lua scripting".

Reply with ONLY a JSON array of at most 5 items: {"text": "...", "category": "preference" | "fact" | "project" | "rule" | "topic", "chats": [the numbers of the chats it comes from]}. To change a known memory add "replaces": its number. Reply [] when nothing qualifies.`;

export const REMEMBER_TOOL_DESCRIPTION = 'Save one lasting fact about the user to long-term memory so future chats know it. Use it when the user asks you to remember something, or clearly states a stable fact about themselves (name, job, the tools, OS or languages they use), a lasting preference, a standing rule for how you should work ("always", "never", "from now on"), or corrects you in a way that should apply next time. Do NOT use it for questions the user asked, things they searched for or are looking up, one-off tasks, details that only matter in this chat, guesses about them, or secrets. If you are not sure it is worth keeping, don\'t save it (you can ask "Want me to remember that?"). What the user asks you to remember goes into Saved Info in their own words (scope saved); what is only about this project goes into its notes (project_memory).';

// ------------------------------------------------------------------ structured topics & BM25 retrieval (Step 24)
export const MEM_TOPICS = ['user', 'preferences', 'debugging-lessons'];
export const VALID_TOPIC_RE = /^(?:user|preferences|debugging-lessons|project\/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}_-]{0,47})$/u;
const LESSON_RE = /\b(?:bug|bugs|fix|fixed|error|errors|crash|crashes|lesson|lessons|gotcha|gotchas|workaround|regression|pitfall|flaky|timeout|debug|debugging|race condition|edge case|root cause|failed because|broke when|watch out)\b/i;
const CORE_IDENTITY_RE = /\b(?:name is|called|call me|pronouns|native language|speaks?|time ?zone|uses (?:windows|macos|mac|linux|ubuntu)|os is)\b|(?<!\p{L})(?:nama(?:nya| saya| aku)?|dipanggil|me llamo|se llama|su nombre|meu nome|o nome|chama-se|s'appelle|je m'appelle|(?:mein|sein|ihr) name|heißt|меня зовут|зовут|имя)(?!\p{L})|名前は|名前が|我叫|名字(?:是|叫)|이름은|이름이/iu;
const CORE_RULE_RE = /\b(?:always|never|concise|short answers?|brief|respond in|reply in|speak in|from now on|by default)\b/i;

export function sameProjectScope(a, b) {
  const norm = (v) => String(v || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return norm(a) === norm(b);
}

export function projectSlug(projectPath) {
  const raw = String(projectPath || '').trim().replace(/^project\//i, '').replace(/[\\/]+$/, '');
  if (!raw) return 'general';
  const base = raw.split(/[\\/]/).filter(Boolean).pop() || raw;
  // (in any alphabet: folders named in Japanese or Russian all shared the one group "general")
  const slug = [...base.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')].slice(0, 48).join('').replace(/-+$/, '');
  return slug || 'general';
}

export function topicForMemory(m) {
  if (!m || typeof m !== 'object') return 'user';
  const explicit = String(m.topic || '').trim().toLowerCase();
  if (m.project) {
    if (explicit.startsWith('project/') && explicit !== 'project/general' && VALID_TOPIC_RE.test(explicit)) return explicit; // ("general" with a folder: from before its name counted in every alphabet)
    return `project/${projectSlug(m.project)}`;
  }
  if (VALID_TOPIC_RE.test(explicit)) return explicit;
  const cat = String(m.category || 'note');
  const txt = String(m.text || '');
  if (cat === 'lesson' || (LESSON_RE.test(txt) && ['note', 'rule', 'fact'].includes(cat))) return 'debugging-lessons';
  if (cat === 'preference' || cat === 'rule') return 'preferences';
  if (cat === 'project') return 'project/general';
  return 'user';
}

export function normalizeMemoryEntry(m) {
  if (!m || typeof m !== 'object') return null;
  const text = String(m.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const category = MEM_CATS.includes(m.category) ? m.category : 'note';
  const out = { ...m, text, category };
  out.topic = topicForMemory(out);
  return out;
}

// Tokenizes text for BM25 (preserves term frequency and splits code identifiers).
export function bm25Terms(text) {
  const clean = String(text || '').toLowerCase().replace(/[’']/g, '');
  const parts = splitScripts(clean.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, ' ')).split(/\s+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const subs = p.split(/[_-]+/).filter(Boolean);
    if (subs.length > 1) {
      for (const sub of subs) if (!STOP.has(sub) && sub.length > 1) out.push(stem(sub));
    }
    const whole = p.replace(/[_-]+/g, '');
    if (whole && !STOP.has(whole) && (whole.length > 1 || /\d/.test(whole) || isPairs(whole))) out.push(stem(whole));
  }
  return out;
}

export function isCoreMemory(m) {
  if (!m || m.muted) return false;
  if (m.core === true) return true;
  if (m.core === false) return false;
  if (m.project) return false;
  const text = String(m.text || '');
  if (CORE_IDENTITY_RE.test(text)) return true;
  if ((m.category === 'rule' || CORE_RULE_RE.test(text)) && text.length <= 160) return true;
  return false;
}

// A small model on this PC gets this many characters of the ones that are always included (as much as of Saved Info).
export const CORE_CHARS_LEAN = 3000;
// Zero-dependency Okapi BM25 memory retrieval with an always-included core.
export function rankMemoriesBM25(memories, query = '', {
  topK = 6,
  coreLimit = 4,
  maxTotal = 10,
  coreChars = Infinity,
  k1 = 1.2,
  b = 0.75,
  workspace = '',
  scope = 'all',
  includeAllProjects = false,
} = {}) {
  const raw = Array.isArray(memories) ? memories : [];
  const eligible = raw
    .filter((x) => x && !x.muted && String(x.text || '').trim())
    .filter((x) => {
      if (x.project) {
        if (scope === 'global') return false;
        if (workspace) return sameProjectScope(x.project, workspace);
        return includeAllProjects || scope === 'project';
      }
      return scope !== 'project';
    })
    .map((x) => normalizeMemoryEntry(x));

  if (!eligible.length) {
    return { selected: [], core: [], retrieved: [], scores: new Map(), totalAvailable: 0, omitted: 0 };
  }

  const tsOf = (x) => Number(x.updated || x.created || 0);
  const byItself = (x) => (isCoreMemory({ ...x, core: undefined }) ? 1 : 0); // (a name, a standing rule)
  const coreCandidates = eligible.filter((x) => isCoreMemory(x)).sort((a, z) => {
    const ca = a.core === true ? 2 : a.source === 'you' ? 1 : 0;
    const cz = z.core === true ? 2 : z.source === 'you' ? 1 : 0;
    if (cz !== ca) return cz - ca;
    if (byItself(z) !== byItself(a)) return byItself(z) - byItself(a);
    const ra = a.category === 'rule' ? 1 : 0;
    const rz = z.category === 'rule' ? 1 : 0;
    if (rz !== ra) return rz - ra;
    return tsOf(z) - tsOf(a);
  });
  // (The ones with Always Include on all go in: coreLimit only holds back the ones that count as core by themselves.
  // coreChars: as many as fit into it, whole. What doesn't still comes along when it fits the question.)
  const pinned = coreCandidates.filter((x) => x.core === true).length; let left = coreChars;
  const core = coreCandidates.slice(0, Math.max(0, pinned, Math.min(coreLimit, maxTotal))).filter((x) => {
    const fits = x.text.length <= left; if (fits) left -= x.text.length; return fits;
  });
  const coreIds = new Set(core.map((x) => x.id ?? x.text));

  const docs = eligible.map((x) => {
    const terms = bm25Terms(`${x.text} ${String(x.topic || '').replace(/[/-]/g, ' ')} ${x.category || ''}`);
    const tf = new Map();
    for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
    return { entry: x, tf, dl: terms.length || 1 };
  });
  const N = docs.length;
  const avgdl = docs.reduce((s, d) => s + d.dl, 0) / Math.max(1, N);
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);

  const qTerms = [...new Set(bm25Terms(query))];
  const scores = new Map();
  for (const d of docs) {
    let score = 0;
    for (const t of qTerms) {
      const f = d.tf.get(t) || 0;
      if (!f) continue;
      const n = df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.dl) / avgdl)));
    }
    if (score > 0 && workspace && d.entry.project && sameProjectScope(d.entry.project, workspace)) {
      score *= 1.25;
    }
    scores.set(d.entry.id ?? d.entry.text, score);
  }

  // (maxTotal is for what is chosen here: many that are always included never keep out one that fits the question.)
  const room = Math.max(0, Math.min(topK, maxTotal - core.filter((x) => x.core !== true).length));
  const rest = eligible.filter((x) => !coreIds.has(x.id ?? x.text));
  let retrieved = [];
  if (room > 0) {
    if (qTerms.length > 0) {
      retrieved = rest
        .map((x) => ({ x, s: scores.get(x.id ?? x.text) || 0 }))
        .filter((r) => r.s > 0)
        .sort((a, z) => (z.s !== a.s ? z.s - a.s : tsOf(z.x) - tsOf(a.x)))
        .slice(0, room)
        .map((r) => r.x);
    } else {
      retrieved = rest
        .filter((x) => x.core !== false) // (Always Include turned off: only when it fits the question)
        .sort((a, z) => {
          const pa = workspace && a.project && sameProjectScope(a.project, workspace) ? 1 : 0;
          const pz = workspace && z.project && sameProjectScope(z.project, workspace) ? 1 : 0;
          if (pz !== pa) return pz - pa;
          return tsOf(z) - tsOf(a);
        })
        .slice(0, room);
    }
  }

  const selected = [...core, ...retrieved];
  return {
    selected,
    core,
    retrieved,
    scores,
    totalAvailable: eligible.length,
    omitted: Math.max(0, eligible.length - selected.length),
  };
}

export function selectMemoriesForPrompt(memories, query = '', opts = {}) {
  const res = rankMemoriesBM25(memories, query, opts);
  return { ...res, items: res.selected };
}

export function formatMemoriesPrompt(items, { omitted = 0 } = {}) {
  if (!Array.isArray(items) || !items.length) return '';
  const lines = items.map((x) => {
    const topic = x.topic || topicForMemory(x);
    return `- [${topic}] ${x.text}${x.project ? ' (this project)' : ''}`;
  });
  const tail = omitted > 0 ? `\n(${omitted} more stored; use memory_list/memory_read if needed.)` : '';
  return `What you remember about the user (use when relevant; do not recite; newer user statements win):\n${lines.join('\n')}${tail}`;
}
