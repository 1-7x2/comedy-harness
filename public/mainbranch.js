// When the user's own words let the AI work on the main branch, in every language the app speaks. Normally the first
// change in a repository that is on main makes a new branch (lib/gitflow.js); "make the changes on main directly" turns
// that off for this chat, until the user asks for a branch again. "Commit it to main" is one yes, for that message.
// Pure: no imports, so the page, the terminal, the server and the checks share it. Only the user's words count.

// main as a branch: "to main", "the main branch", "main directly". "The main menu", "main.js" and "main()" are not it.
const M = String.raw`(?:main|master)`;
const END = String.raw`(?=\s*(?:$|[,;:!?)\n"']|\.(?:\s|$)|(?:directly|please|too|now|instead|and|then|this|for|with|without|from|or|branch|no|not|but|so|again|only|today|later|here|if|when|while|until|since|before|after|as)\b))`;
const THE = String.raw`(?:(?:the|my|our|your|its)\s+)?`;
const ON_MAIN = String.raw`(?:(?:to|on|in|into|onto|against)\s+${THE}[\`"']?${M}[\`"']?\s+branch\b|(?:to|on|into|onto)\s+${THE}[\`"']?${M}[\`"']?${END})`;
const NOT = String.raw`(?<!\b(?:don't|do not|never|avoid|cannot|can't|not|without|stop|shouldn't|should not|no longer)\s+(?:[\w']+\s+){0,3})`;
const WORK = String.raw`(?:work|stay|continue|keep|chang(?:e|es|ing)|edit(?:s|ing)?|modif(?:y|ying|ications?)|mak(?:e|ing)|do(?!\s+not\b|n't)(?:ing)?|fix(?:es)?|updat(?:e|es|ing)|add|implement|build|write|put|appl(?:y|ying)|sav(?:e|ing)|develop)`;
const SEND = String.raw`(?:commit|push|merge|land|ship|send)(?:s|ed|ing)?`;
const re = (...x) => new RegExp(x.join('|'), 'i');

// The work itself goes on main: it stays so in this chat.
const STAY = re(
  String.raw`${NOT}\b${WORK}\b[^.!?\n]{0,60}\b${ON_MAIN}`,
  String.raw`${NOT}\bdirect(?:ly)?\s+(?:to|on|in|into|onto)\s+${THE}${M}(?:\s+branch\b|${END})`,
  String.raw`${NOT}\b(?:${WORK}|use|touch)\s+${THE}${M}(?:\s+branch)?\s+direct(?:ly)?\b`,
  String.raw`${NOT}\buse\s+${THE}${M}(?:\s+branch\b|\s*(?:$|[.,!]))`,
  String.raw`\b(?:no|without|skip)\s+(?:(?:making|creating|using|a|any|the)\s+){0,2}(?:new|separate|extra|own|other|work)\s+branch(?:es)?\b|\b(?:don't|do not|never|stop|no need to)\s+(?:creat(?:e|ing)|mak(?:e|ing)|us(?:e|ing)|open(?:ing)?|start(?:ing)?|switch(?:ing)?\s+to)\s+(?:(?:a|any|another)\s+)?(?:(?:new|separate|extra|own|other|work)\s+)?branch(?:es)?\b`,
  // Indonesian
  String.raw`\blangsung\s+(?:saja\s+)?(?:ke|di|pada)\s+(?:(?:branch|cabang)\s+)?${M}\b|\b(?:kerjakan|ubah|edit|ganti|perbaiki|buat|tulis|tetap)\b[^.!?\n]{0,50}\b(?:ke|di|pada)\s+(?:branch|cabang)\s+${M}\b|\b(?:tanpa|jangan\s+(?:buat|bikin|membuat))\s+(?:branch|cabang)(?:\s+baru)?\b`,
  // Spanish, Portuguese
  String.raw`\b(?:directamente|directo)\s+(?:a|en|sobre)\s+(?:la\s+)?(?:rama\s+)?${M}\b|\b(?:trabaja|cambia|edita|haz|hazlo|corrige|modifica|aplica)\w*\b[^.!?\n]{0,50}\ben\s+(?:la\s+)?rama\s+${M}\b|\b(?:sin|no\s+(?:crees|hagas|uses))\s+(?:(?:una|ninguna|otra)\s+)?(?:nueva\s+)?rama\b`,
  String.raw`\b(?:diretamente|direto)\s+(?:na|no|para\s+a|em)\s+(?:branch\s+)?${M}\b|\b(?:trabalhe|altere|edite|faça|corrija|mude|aplique)\w*[^.!?\n]{0,50}\bna\s+(?:branch|ramificação)\s+${M}\b|\bsem\s+(?:(?:um|uma|criar)\s+){0,2}(?:novo\s+|nova\s+)?(?:branch|ramifica\S+)`,
  // French, German
  String.raw`\bdirectement\s+(?:sur|dans)\s+(?:la\s+)?(?:branche\s+)?${M}\b|\b(?:travaille|modifie|change|fais|corrige|applique)\w*[^.!?\n]{0,50}\b(?:sur|dans)\s+la\s+branche\s+${M}\b|\bsans\s+(?:(?:créer\s+)?(?:une\s+)?)?(?:nouvelle\s+)?branche\b`,
  String.raw`\bdirekt\s+(?:auf|in|im)\s+(?:de[mnr]\s+)?${M}\b|\b(?:arbeite|ändere|bearbeite|mach|behebe|bleib)\w*[^.!?\n]{0,50}\b(?:auf|in|im)\s+(?:de[mnr]\s+)?${M}(?:-|\s+)?branch\b|\bohne\s+(?:einen\s+)?(?:neue[nr]?\s+)?branch\b|\bkeine[nr]?\s+(?:neuen\s+)?branch\b`,
  // Russian
  String.raw`(?:прямо|напрямую|сразу)\s+(?:в|на)\s+(?:ветк[еу]\s+)?${M}|(?:работай|меняй|измени|правь|исправь|делай|сделай|внеси)[^.!?\n]{0,50}в\s+ветк[еу]\s+${M}|(?:без|не\s+(?:создавай|делай))\s+(?:нов(?:ой|ую)\s+)?ветк[иу]`,
  // Japanese, Korean, Chinese
  String.raw`${M}\s*(?:ブランチ)?\s*(?:に|で|へ|を)\s*(?:直接|そのまま)|直接\s*${M}|(?:新しい)?ブランチ(?:は|を)?(?:作らず|作らない|切らず|切らない|なし)`,
  String.raw`${M}\s*(?:브랜치)?\s*(?:에서?|를|을)?\s*(?:바로|직접)|(?:바로|직접)\s*${M}|(?:새\s*)?브랜치\s*(?:를\s*)?(?:없이|만들지)`,
  String.raw`直接(?:在|到|提交到|推送到|改|修改)?\s*${M}|在\s*${M}\s*(?:分支)?\s*(?:上)?\s*(?:直接)?(?:改|修改|工作|做|提交)|(?:不要|不用|别|无需)(?:新?建|创建|开)(?:新的?)?分支|不(?:新)?建分支`,
);
// Only a commit, push or merge goes there: a yes for this message.
const ONCE = re(
  String.raw`${NOT}\b${SEND}\b[^.!?\n]{0,60}\b${ON_MAIN}`,
  String.raw`\b(?:commit|push|merge)\s+(?:saja\s+|langsung\s+)?(?:ke|di)\s+(?:branch\s+)?${M}\b`,
  String.raw`\b(?:commit|push|merge|sube|envía|envie|pousse|fusionne)\w*[^.!?\n]{0,40}\s(?:a|en|na|para|sur|dans|auf|nach|in)\s+(?:la\s+|den\s+|a\s+)?(?:rama\s+|branche\s+|branch\s+)?${M}\b`,
  String.raw`(?:закоммить|запушь|смержи|слей|отправь)[^.!?\n]{0,40}\sв\s+(?:ветку\s+)?${M}`,
  String.raw`${M}\s*(?:ブランチ)?\s*(?:に|へ)\s*(?:コミット|プッシュ|マージ)|${M}\s*(?:브랜치)?\s*에\s*(?:커밋|푸시|머지|병합)|(?:提交|推送|合并)(?:到|至|进)\s*${M}`,
);
// The other way round: a branch, or not main.
const BRANCH = re(
  String.raw`\b(?:make|create|use|open|start|switch\s+to|on|in|to|want)\s+(?:a|an|another|its|your|the)\s+(?:(?:own|new|separate|different|feature|work|fresh)\s+){1,2}branch\b|\b(?:stop|don't|do not|never|avoid|no longer|not)\b[^.!?\n]{0,40}\b(?:on|to|in|into|touch|change|use)\s+${THE}${M}(?:\s+branch\b|${END})|\bleave\s+${THE}${M}(?:\s+branch)?\s+alone\b`,
  String.raw`\b(?:buat|bikin|pakai|gunakan)\s+(?:branch|cabang)(?:\s+baru)?\b|\bjangan\b[^.!?\n]{0,40}\b(?:di|ke)\s+(?:branch\s+)?${M}\b|\b(?:crea|usa|abre)\w*\s+(?:una|otra)\s+(?:nueva\s+)?rama\b|\b(?:crie|use|abra)\s+(?:um|uma)\s+(?:nov[oa]\s+)?branch\b|\b(?:crée|utilise|ouvre)\w*\s+une\s+(?:nouvelle\s+)?branche\b|\b(?:erstelle|nutze|mach|verwende)\s+einen\s+(?:neuen\s+)?branch\b`,
  String.raw`(?<!не\s)(?:создай|сделай|используй)\s+(?:нов(?:ую)\s+)?ветку|新しいブランチを(?:作って|作成|切って)|새\s*브랜치를?\s*(?:만들어|만드세요|생성)|(?<!不要|不用|别|无需)(?:新建|创建|开)(?:一个|个)?新?的?分支`,
);
// "No, not on main" in languages where the "no" comes before or after the words above.
const NO_THERE = re(String.raw`\b(?:jangan|nunca|não|nao|ne\s|n'|nicht|niemals)\b[^.!?\n]{0,40}\b${M}\b`, String.raw`(?:^|\s)(?:не|никогда)\s[^.!?\n]{0,40}${M}`, String.raw`(?:^|[\s,;])no\s+(?:trabajes|cambies|edites|hagas|hagas\s+nada|subas|commitees)[^.!?\n]{0,40}\b${M}\b`, String.raw`${M}[^。.!?\n]{0,20}(?:しない|するな|しちゃ|하지\s*마|하지\s*말)|(?:不要|别|不能|不许)[^。.!?\n]{0,10}${M}`);
// "Open a PR to main" names where the work ends up, not where it is done. "No PR" is not a PR.
const VIA_PR = /(?<!\b(?:no|without|skip|not|instead of)\s+(?:(?:a|an|the|any|opening|making)\s+){0,2})\b(?:pull requests?|merge requests?|PRs?|MRs?)\b/i;
const NO_NEW = /\b(?:no|without)\s+(?:a\s+)?new\s+branch\b|\b(?:don't|do not)\s+(?:create|make|use)\s+(?:a\s+)?new\s+branch\b/i;
// "Why did you push to main?", "is this on main?": a question about it, not an order ("can you push it to main?" is one).
const ABOUT = /^\s*(?:(?:and|but|so|wait|hey|ok|okay)[\s,]+)*(?:why|did|does|is|are|was|were|has|have|had|what|which|who|when|how|kenapa|mengapa|apakah|por qué|por que|pourquoi|warum|почему|なぜ|どうして|왜|为什么|為什麼)\b[^\n]*\?\s*$/i;

const sentences = (text) => String(text || '').replace(/[’‘]/g, "'").split(/(?<=[.!?。！？])(?=\s|$)|\n+|(?<=[。！？])/).map((x) => x.trim()).filter(Boolean);
// What one message says about it: 'stay' (work on main from now on), 'once' (this commit or push), 'branch' (not on
// main), '' (nothing). The last sentence that says something counts. Of a very long message, its beginning and its end.
const known = new Map(); // (asked again for every tool call of a turn, for each message of the chat)
export function mainWord(message) {
  const all = String(message || ''); const text = all.length > 8000 ? `${all.slice(0, 4000)}\n${all.slice(-4000)}` : all;
  if (known.has(text)) return known.get(text);
  let said = '';
  for (const line of sentences(text)) {
    if (ABOUT.test(line)) continue;
    const pr = VIA_PR.test(line) && !NO_NEW.test(line);
    if (STAY.test(line) && !pr && !NO_THERE.test(line.replace(NO_NEW, ' '))) said = 'stay';
    else if (ONCE.test(line) && !pr && !NO_THERE.test(line)) said = said === 'stay' ? 'stay' : 'once';
    else if (BRANCH.test(line) || NO_THERE.test(line)) said = 'branch';
  }
  if (known.size > 500) known.clear(); known.set(text, said);
  return said;
}
// Does the AI work on main in this chat? texts: the user's messages, the newest first.
export function mainAllowed(texts) {
  for (const [i, t] of texts.entries()) { const w = mainWord(t); if (w === 'stay' || (w === 'once' && !i)) return true; if (w === 'branch') return false; }
  return false;
}
// What the model is told once the user said so (instead of the rule about the new branch).
export const MAIN_RULE = '- Git: the user told you to work on the main branch in this chat, so do it: change files, commit and push there directly when they ask for that. Make no branch and no pull request, and don\'t ask again whether main is fine. If the repository is on a work branch that Comedy Harness made, switch back first (git switch main) and merge that branch when its work belongs on main. Run the full test suite and make it pass before a commit; never force-push main.';
export const MAIN_RULE_LEAN = '- Git: the user told you to work on the main branch, so change, commit and push there directly. No new branch, no pull request. Run the full test suite before a commit. Never force-push.';
