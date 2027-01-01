// A page that only asks whether you are a person ("Just a moment…", "Performing security verification"). The AI got those words as if they were
// the page, with a note about JavaScript, so it couldn't know that it had read nothing (Stack Overflow, npm and Reddit, 2026-12-30). Now it is
// told. The check is never worked around: where a site has a door for programs, open and without a key, that one is used.
const TITLE = /^(?:just a moment|attention required|access (?:denied|to this page has been denied)|robot or human|are you a robot|pardon our interruption|human verification|(?:vercel )?security check(?:point)?|blocked|ddos-guard|one more step)/i;
const SAYS = /performing security verification|(?:verify|verifying|confirm) (?:that )?you(?:['’]re| are) (?:a )?human|enable javascript and cookies to continue|checking (?:if the site connection is secure|your browser before)|unusual traffic from your|press (?:&|and) hold to confirm|you['’]ve been blocked by network security|prove (?:that )?you(?:['’]re| are) (?:not a robot|(?:a )?human)|are you a robot\?|ddos protection by|complete the security check|solve (?:the|this) captcha|i['’]m not a robot/i;
const CODE = /_cf_chl_opt|\/cdn-cgi\/challenge-platform\/|cf-browser-verification|captcha-delivery\.com|px-captcha|_Incapsula_Resource|awsWafCookieDomainList|name="js_challenge"/i;
const count = (t) => (String(t || '').match(/[\p{L}\p{N}]+/gu) || []).length;
export function isRobotCheck({ title = '', text = '', html = '' } = {}) {
  const words = count(text); if (words > 250) return false; // (a page with a text of its own may have a check in its form)
  return SAYS.test(`${title}\n${text}`) || (TITLE.test(String(title).trim()) && words < 120) || (CODE.test(html) && words < 80);
}
export const ROBOT_NOTE = 'This website asks for a robot check, so NOTHING of the page was read: what you see of it is only that check. Comedy Harness never gets around one. Don\'t guess what the page says: use another page (search again), or tell the user to open it themselves.';

// ---- the doors for programs. get(url, signal) -> JSON; toText(html) -> Markdown. null: this address has none.
const EXCHANGE = { 'stackoverflow.com': 'stackoverflow', 'superuser.com': 'superuser', 'serverfault.com': 'serverfault', 'askubuntu.com': 'askubuntu', 'mathoverflow.net': 'mathoverflow.net', 'stackapps.com': 'stackapps' };
export async function programDoor(address, { get, toText, signal }) {
  let u; try { u = new URL(address); } catch { return null; } const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const site = EXCHANGE[host] || (/^([a-z0-9.-]+)\.stackexchange\.com$/.exec(host)?.[1] ?? ''); const question = site && /^\/(?:questions|q)\/(\d+)/.exec(u.pathname)?.[1];
  if (question) {
    const api = (path) => `https://api.stackexchange.com/2.3/questions/${question}${path}site=${encodeURIComponent(site)}&filter=withbody`; const [q, a] = await Promise.all([get(api('?'), signal), get(api('/answers?order=desc&sort=votes&pagesize=5&'), signal)]); const it = q?.items?.[0]; if (!it) return null;
    const answers = [...(a?.items || [])].sort((x, y) => Number(!!y.is_accepted) - Number(!!x.is_accepted) || y.score - x.score).slice(0, 4).map((x) => `## Answer (${x.score} points${x.is_accepted ? ', accepted' : ''})\n\n${toText(x.body || '')}`);
    return { title: toText(it.title || ''), from: 'the API of Stack Exchange', text: `# ${toText(it.title || '')}\n\n${toText(it.body || '')}\n\n${answers.join('\n\n') || '(No answer yet.)'}${it.answer_count > answers.length ? `\n\n(${it.answer_count} answers in all; the best ${answers.length} are here.)` : ''}` };
  }
  const name = host === 'npmjs.com' && /^\/package\/((?:@[\w.-]+\/)?[\w.-]+)/.exec(decodeURIComponent(u.pathname))?.[1];
  if (name) {
    const at = `https://registry.npmjs.org/${name.replace('/', '%2f')}`; const [whole, latest] = await Promise.all([get(at, signal).catch(() => null), get(`${at}/latest`, signal)]); const v = latest?.version; if (!v) return null; const now = latest; const d = whole || { name: latest.name, description: latest.description, license: latest.license }; // (the description is in the big one, which may be too big)
    const deps = Object.entries(now.dependencies || {});
    return { title: `${d.name} on npm`, from: 'npm’s registry', text: `# ${d.name} ${v}\n\n${d.description || ''}\n\nPublished ${String(d.time?.[v] || '').slice(0, 10)}${d.license || now.license ? `, license ${typeof (d.license || now.license) === 'string' ? d.license || now.license : (d.license || now.license).type}` : ''}${now.engines?.node ? `, needs Node ${now.engines.node}` : ''}. ${deps.length ? `Dependencies: ${deps.slice(0, 30).map(([n, r]) => `${n} ${r}`).join(', ')}.` : 'No dependencies.'}\n\n${String(d.readme || '').slice(0, 30000)}` };
  }
  return null;
}
