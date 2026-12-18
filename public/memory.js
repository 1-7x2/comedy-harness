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

export const MEM_CATS = ['preference', 'fact', 'project', 'rule', 'note'];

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
const EXPLICIT = /\b(?:remember|memori[sz]e)\s*(?:that|this|:|,|-|–|i\b|im\b|my\b|me\b|to\b|we\b|our\b|for (?:next|future|later)|forever)|^remember\b|\bkeep (?:that |this |it )?in mind\b|\b(?:take|make) (?:a )?note\b|\bnote (?:that|this|down)\b|\b(?:save|store|add|put) (?:this|that|it)\b.{0,20}\bmemory\b|\bfor future (?:chats|reference|conversations)\b/i;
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
  const english = EN.test(clean.replace(/[’']/g, '')) || all.some((s) => TASK.test(s.replace(/[’']/g, '')));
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

// Pulls the JSON array out of a model reply (tolerates thinking tags, code fences and chatter).
export function parseMemoryReply(out) {
  const s = String(out || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/g, '');
  for (const m of [s.match(/\[[\s\S]*\]/), s.match(/\[[\s\S]*?\]/)]) {
    if (!m) continue;
    try { const v = JSON.parse(m[0]); if (Array.isArray(v)) return v.filter((x) => x && typeof x === 'object'); } catch { /* try the next shape */ }
  }
  return [];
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

export const REMEMBER_TOOL_DESCRIPTION = 'Save one lasting fact about the user to long-term memory so future chats know it. Use it when the user asks you to remember something, or clearly states a stable fact about themselves (name, job, the tools, OS or languages they use), a lasting preference, a standing rule for how you should work ("always", "never", "from now on"), or corrects you in a way that should apply next time. Do NOT use it for questions the user asked, things they searched for or are looking up, one-off tasks, details that only matter in this chat, guesses about them, or secrets. If you are not sure it is worth keeping, don\'t save it (you can ask "Want me to remember that?").';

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

// Zero-dependency Okapi BM25 memory retrieval with a small always-included core.
export function rankMemoriesBM25(memories, query = '', {
  topK = 6,
  coreLimit = 4,
  maxTotal = 10,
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
  const coreCandidates = eligible.filter((x) => isCoreMemory(x)).sort((a, z) => {
    const ca = a.core === true ? 2 : a.source === 'you' ? 1 : 0;
    const cz = z.core === true ? 2 : z.source === 'you' ? 1 : 0;
    if (cz !== ca) return cz - ca;
    const ra = a.category === 'rule' ? 1 : 0;
    const rz = z.category === 'rule' ? 1 : 0;
    if (rz !== ra) return rz - ra;
    return tsOf(z) - tsOf(a);
  });
  // (The ones the user pinned all go in: coreLimit only holds back the ones that count as core by themselves.)
  const pinned = coreCandidates.filter((x) => x.core === true).length;
  const core = coreCandidates.slice(0, Math.max(0, pinned, Math.min(coreLimit, maxTotal)));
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

  const room = Math.max(0, Math.min(topK, maxTotal - core.length));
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
        .slice()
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
