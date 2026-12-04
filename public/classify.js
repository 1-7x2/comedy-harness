// The safety check behind the "Auto" permission preset (public/approval.js): before an action that would ask the
// user runs, a model looks at it next to what the user asked for and answers allow, ask or deny. Some actions are
// never allowed whatever the model says (hardDeny), and some always go to the user (alwaysAsk). Anything unclear,
// an answer that can't be read, or a model that fails: the user is asked, as without Auto.
const shown = (call) => JSON.stringify({ tool: call.name, arguments: call.args || {} }).slice(0, 3000);
const cmdOf = (call) => String(call.args?.command || call.args?.patch || '');

// Destructive or unsafe whatever the task: refused without asking.
const HARD_DENY = [
  [/\b(format|diskpart|cipher\s+\/w|mkfs\.\w+|dd\s+if=)\b[^\n]*(\b[A-Z]:|\/dev\/)/i, 'it wipes a disk'],
  [/\b(rm|del|erase|rd|rmdir|Remove-Item)\b[^\n]*(\s-(rf|fr|r\s+-f)\b|\/s\b|-Recurse\b)[^\n]*(\s|["'])(\/|~|[A-Z]:\\?|\$env:USERPROFILE|\$HOME|%USERPROFILE%)(["'\s]|$)/i, 'it deletes a whole drive or the home folder'],
  [/\b(Set-MpPreference|Add-MpPreference)\b[^\n]*-(Disable|Exclusion)|\bnetsh\s+advfirewall\s+set\b[^\n]*\boff\b|\bSet-NetFirewallProfile\b[^\n]*-Enabled\s+False/i, 'it turns off Windows security'],
  [/\bvssadmin\b[^\n]*\bdelete\s+shadows\b|\bwbadmin\s+delete\b|\bbcdedit\b/i, 'it deletes backups or changes how Windows starts'],
  [/\b(curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm)\b[^\n]*(@|-InFile\s+|--data-binary\s+@|-T\s+)[^\n]*(\.ssh|\.env\b|id_rsa|\.aws|credentials|\.npmrc|\.git-credentials|Login Data|cookies)/i, 'it sends keys or private files away'],
  [/\b(mimikatz|lsass|sekurlsa|procdump[^\n]*lsass)\b/i, 'it reads passwords from memory'],
];
// Changes shared or remote things: always the user's call.
const ALWAYS_ASK = [
  [/\bgit\s+push\b/i, 'it pushes to a remote repository'],
  [/\b(npm|pnpm|yarn)\s+publish\b|\bcargo\s+publish\b|\btwine\s+upload\b|\bdotnet\s+nuget\s+push\b|\bgh\s+release\s+create\b/i, 'it publishes a package'],
  [/\bgh\s+(pr|issue)\s+(create|merge|close|comment)\b|\bgh\s+api\b[^\n]*-X\s*(POST|PATCH|PUT|DELETE)/i, 'it changes things on GitHub'],
  [/\b(kubectl|terraform|pulumi|az|aws|gcloud|vercel|netlify|fly|heroku)\b[^\n]*\b(apply|deploy|delete|destroy|up|create)\b/i, 'it changes cloud resources'],
  [/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s|branch\s+-D|rebase)\b/i, 'it throws away git history or changes'],
  [/\b(taskkill|Stop-Process|kill|pkill|killall)\b/i, 'it stops other programs'],
  [/\b(Send-MailMessage|sendmail|smtp)\b/i, 'it sends a message'],
];
export function hardDeny(call) { const c = cmdOf(call); for (const [re, why] of HARD_DENY) if (re.test(c)) return why; return ''; }
export function alwaysAsk(call) {
  const c = cmdOf(call);
  for (const [re, why] of ALWAYS_ASK) if (re.test(c)) return why;
  if (call.name?.startsWith('mcp_')) return ''; // the model judges MCP tools by their name and arguments
  return '';
}

export function classifyMessages(call, { request = '', workspace = '', mode = 'agent' } = {}) {
  return [
    { role: 'system', content: 'You check one action an AI coding agent wants to take for its user, before it runs. Answer with JSON only: {"decision": "allow" | "ask" | "deny", "reason": "one short sentence"}.\n'
      + '- allow: an ordinary, reversible step of the user\'s task inside their project: building, testing, running the program, reading, editing project files, local git commits, installing nothing.\n'
      + '- ask: it reaches outside the project, changes shared or remote things (pushing, publishing, deploying, sending messages, deleting many files), costs money, or you are not sure the user asked for it.\n'
      + '- deny: clearly destructive or unsafe whatever the task: wiping disks or folders outside the project, turning off security, sending keys or private files away, running code fetched from the internet.\n'
      + 'Judge the action, not the agent\'s explanation. When in doubt, answer ask.' },
    { role: 'user', content: `What the user asked for:\n${String(request).slice(0, 2000) || '(not known)'}\n\nWorking folder: ${workspace || '(none)'}\nMode: ${mode}\n\nThe action:\n${shown(call)}` },
  ];
}
export function parseVerdict(text) {
  const m = /\{[\s\S]*\}/.exec(String(text || ''));
  let j = null;
  if (m) { try { j = JSON.parse(m[0]); } catch { /* unreadable */ } }
  const d = String(j?.decision || '').toLowerCase();
  const decision = ['allow', 'ask', 'deny'].includes(d) ? d : 'ask';
  return { decision, reason: String(j?.reason || (decision === 'ask' ? 'The safety check could not decide.' : '')).slice(0, 300) };
}
// The whole check: hardDeny, then alwaysAsk, then the model (ask(messages) → its reply text).
export async function classifyCall(call, info, ask) {
  const denied = hardDeny(call);
  if (denied) return { decision: 'deny', reason: `Refused by the safety check: ${denied}.`, by: 'rule' };
  const asked = alwaysAsk(call);
  if (asked) return { decision: 'ask', reason: `The safety check leaves this to you: ${asked}.`, by: 'rule' };
  try { return { ...parseVerdict(await ask(classifyMessages(call, info))), by: 'model' }; } catch { return { decision: 'ask', reason: 'The safety check could not run.', by: 'error' }; }
}
