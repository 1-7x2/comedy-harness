// Is a message about this app and this computer, or about something else? The words that call for a tool (TOOL_TRIGGERS in
// public/toolrepair.js) may be wide, because they only lay it within reach. They must not decide alone that the web isn't searched: "how much
// memory does the PS5 have?", "what's the zip code of Beverly Hills?" and "where can I find good pizza in Berlin?" have the same words in them.
import { wantsPackages } from './packagetool.js';

// Another product: "how do I turn off notifications on Instagram?", "archive a chat in Telegram". ("Switch this chat to Claude" is ours.)
const PRODUCT = 'whats ?app|instagram|telegram|signal|discord|slack|(?:ms |microsoft )?teams|messenger|facebook|twitter|tik ?tok|snap ?chat|you ?tube|netflix|disney\\+?|spotify|reddit|linked ?in|pinterest|gmail|outlook|google(?: \\w+)?|bing|chrome|firefox|safari|edge|brave|opera|i ?phones?|i ?pads?|mac ?books?|macs?|mac ?os|ios|android|windows(?: \\d+)?|linux|ubuntu|samsung|galaxy|pixel|xiaomi|huawei|ps ?[1-9]|play ?station|x ?box|nintendo(?: switch)?|steam(?: deck)?|minecraft|roblox|fortnite|valorant|photoshop|lightroom|premiere|excel|word|powerpoint|one ?note|notion|evernote|vs ?code|alexa|siri|apple|amazon|zoom|viber|line|we ?chat|kakao ?talk';
const AIS = 'chat ?gpt|gpt[- ]?\\d\\S*|open ?ai|claude(?: \\w+)?(?: [\\d.]+)?|gemini(?: \\w+)?|copilot|deep ?seek|grok|perplexity|cursor'; // ("switch to the Claude model" is ours, "the context window of Claude" isn't)
const ELSEWHERE = new RegExp(`\\b(?:in|on|at|of|for|from|with|inside|does|do|has|is|are|the|my|an?)\\s+(?:the |my |an? )?(?:${PRODUCT})\\b|\\b(?:in|on|of|for|from|with|inside|does|has|is)\\s+(?:the |my )?(?:${AIS})(?![\\w])|\\b(?:em|en|no|na|de|del|auf|bei|von|mit|dans|sur|di|в|на)\\s+(?:${PRODUCT})(?![\\p{L}])|(?:${PRODUCT})(?:で|の|에서|의|上|里)`, 'iu');
const NAMED = /\bcomedy (?:harness|chat)\b|\bthis app\b|\bthe app['’]s\b/i;
export const aboutElsewhere = (text) => { const t = String(text || ''); return !NAMED.test(t) && ELSEWHERE.test(t); };

// What only this app has, and where it is clicked
const WORDS = 'turbo|settings?|chats?|models?|modes?|effort|permissions?|presets?|projects?|api keys?|shortcuts?|language|memory|automations?|reminders?|plugins?|skills?|mcp|vault|buttons?|menu|sidebar|notifications?';
const HERE = new RegExp(`\\b(?:agent|plan|goal|chat|boost|code) mode\\b|\\bturbo (?:mode|preset)\\b|\\bturn(?:ing)? (?:on |off )?turbo\\b|\\bwhat(?:['’]s| is| does) turbo\\b|\\bextra response\\b|\\bcomedy flavou?r\\b|\\bpermission presets?\\b|\\bdownload guard\\b|\\bsidebar\\b|\\bin (?:the )?settings\\b|\\bsettings (?:window|page|menu)\\b|\\bwhere (?:do|can|should) i (?:click|tap)\\b|\\bwhere (?:do|can|should) i (?:find|turn|change|set|enter|put|add|see)\\b[^.!?\\n]{0,50}\\b(?:${WORDS})\\b|\\bhelp (?:me )?(?:with|about|using) the app\\b`, 'i');
// A question for the app's own guide (app_help)
export const asksApp = (text) => { const t = String(text || ''); return NAMED.test(t) || (HERE.test(t) && !ELSEWHERE.test(t)); };

// "What does Turbo do?": gemma4:e4b asked back whether that is a car. For a name only this app has, the model is told where it is explained. (Not for
// "settings" or "sidebar", which the user's own project may have, too.) names(): the tools there are. app: what it is called here.
const ONLY_OURS = /\b(?:agent|goal|boost) mode\b|\bturbo (?:mode|preset)\b|\bturn(?:ing)? (?:on |off )?turbo\b|\bwhat(?:['’]s| is| does) turbo\b|\bextra response\b|\bcomedy flavou?r\b|\bpermission presets?\b|\bdownload guard\b|\bwhere (?:do|can|should) i (?:click|tap)\b/i;
export function guideNote(text, names, app = 'Comedy Harness') {
  const t = String(text || ''); if (t.length > 300 || NAMED.test(t) || ELSEWHERE.test(t) || !ONLY_OURS.test(t) || !names().includes('app_help')) return '';
  return `[From ${app}, not typed by the user: this is most likely about ${app}, the app you run in. app_help looks it up in the app's guide.]`;
}

// The user's own computer, chats, settings and reminders
const THING = 'pc|computer|laptop|notebook|machine|disks?|drives?|ssd|ram|vram|memory|storage|gpu|graphics card|cpu|processor|battery|operating system|hardware|chats?|conversations?|reminders?|alarms?|automations?|settings?|notes?|vault|zip(?: files?)?|effort|context(?: \\w+)?|web results?|mcp servers?';
const MINE = new RegExp(`\\b(?:my|this|our|these|the current|current)\\s+(?:[\\w'-]+\\s+){0,2}(?:${THING})\\b|\\b(?:do i have|have i got|i have|i['’]ve got|did i (?:set|make)|have i set)\\b|\\b(?:${THING}|space)\\b[^.!?\\n]{0,24}\\b(?:is|are) (?:left|free|used|full)\\b|\\b(?:free|left)\\b[^.!?\\n]{0,20}\\b(?:disk|storage|space|memory|ram)\\b|\\b(?:what|which)\\b[^.!?\\n]{0,24}\\buses? (?:the |so )?(?:most |much )?(?:ram|memory)\\b`, 'i');
// "Can my PC run GTA 6?": what the game needs stands on the web.
const ENOUGH = /\b(?:run|play|handle|support|upgrade|compatible|good enough|strong enough|enough (?:for|to)|need)\b/i;
// One for a service: "is there an MCP server for Notion?". ("What is an MCP server?" is a question for the web.)
const MCP = /\b(?:is|are) there\b[^.!?\n]{0,30}\bmcp\b|\b(?:find|search|look|get|add|connect|install|set up|list|show|remove|delete|which|any)\b[^.!?\n]{0,40}\bmcp\b|\bmcp (?:servers?|tools?) for\b/i;
// Does one of the app's own tools answer it, so that the web needn't? said: the same in English words (public/plugins/intents.js). fits(): is
// such a tool within reach for it?
export function ownAnswer(text, said, fits) {
  const all = `${text}\n${said || ''}`; if (NAMED.test(all) || MCP.test(all)) return true;
  return !ELSEWHERE.test(all) && (HERE.test(all) || (MINE.test(all) && !ENOUGH.test(all)) || wantsPackages(text) || wantsPackages(said)) && fits(); // (packages: check_packages has the lists themselves, a search only pages about them)
}
