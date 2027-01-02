// "Only this website", "only from this week" and "only news" for web_search (roadmap item T54), for the window, the terminal and the phone.
// Every app calls these settings something else (allowed_domains, recency, freshness, time_range …), and a model uses the names it
// learned, or writes site:nodejs.org into the search. All of it ends here as { sites, not, since, news }.
export const SINCE = ['day', 'week', 'month', 'year'];
const ALSO = {
  site: 'sites domain domains website websites allowed_domains allowedDomains include_domains includeDomains search_domain_filter only_from from_site',
  not_site: 'not_sites blocked_domains blockedDomains exclude_domains excludeDomains exclude_sites excluded_domains',
  since: 'recency recency_days freshness time_range timeRange timeframe time_frame time_filter time_period period date_range dateRange published_within max_age timelimit time_limit days days_back within after start_date start_published_date startPublishedDate search_recency_filter published_after from_date',
};
// The settings under the names other apps have for them -> site, not_site, since and type. Changes args.
export function sameWishes(args) {
  for (const [to, names] of Object.entries(ALSO)) for (const k of names.split(' ')) if (Object.hasOwn(args, k)) { if (args[to] === undefined || args[to] === '') args[to] = args[k]; delete args[k]; }
  for (const k of ['topic', 'category', 'categories', 'search_type', 'searchType', 'vertical']) if (/^news$/i.test(String(args[k] ?? ''))) { args.type ||= 'news'; delete args[k]; } else if (/^(?:general|web|all|auto)?$/i.test(String(args[k] ?? 'x'))) delete args[k];
  return args;
}
const DAYS = { day: 1, week: 7, month: 31, year: 366 };

// "https://www.nodejs.org/en/" -> "nodejs.org"; "nodejs.org/api" stays a part of the site. '' when it is no website.
export function siteOf(text) {
  const t = String(text ?? '').trim().replace(/^["'<(]+|["'>),.]+$/g, '').replace(/^(?:site:|\*\.)/i, ''); if (!t || /\s/.test(t)) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`); if (!/^https?:$/.test(u.protocol) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(u.hostname)) return ''; return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`; } catch { return ''; }
}
const sitesIn = (v) => [...new Set([v].flat(3).flatMap((x) => (typeof x === 'string' ? (/^\s*\[/.test(x) ? x.replace(/[[\]"']/g, ' ') : x).split(/[\s,;|]+/) : [])).filter((x) => !/^(?:or|and)$/i.test(x)).map(siteOf).filter(Boolean))].slice(0, 10);
// "week", "past week", "7d", "last 30 days", 30, "pw", "2026-12-01" -> how many days back, or 0
export function daysOf(v, now = Date.now()) {
  if (v === undefined || v === null || v === '' || v === false) return 0; if (typeof v === 'number') return v > 0 ? Math.min(3650, Math.ceil(v)) : 0;
  const t = String(v).toLowerCase().trim().replace(/^(?:past|last|within|in the last|the last|this|from the last|qdr:|p(?=[dwmy]$))[\s_-]*/, '').replace(/^the /, ''); if (/^(?:any|all|none|no)/.test(t)) return 0; if (/^(?:today|24 ?h(?:ours?|rs?)?|1 ?day|hour|hours|yesterday)$/.test(t)) return 1;
  const m = /^(\d+)?[\s_-]*(h|hours?|hrs?|d|days?|daily|w|wk|weeks?|weekly|m|mo|months?|monthly|y|yrs?|years?|yearly)$/.exec(t); if (m) { const n = Number(m[1] || 1); const u = m[2]; return Math.max(1, Math.ceil(n * (/^h/.test(u) ? 1 / 24 : /^d/.test(u) ? 1 : /^w/.test(u) ? 7 : /^m/.test(u) ? 31 : 366))); }
  if (/^\d+$/.test(t) && (Number(t) < 1990 || Number(t) > 2200)) return Math.min(3650, Number(t)); // ("7": days; "2026": a year)
  const at = Date.parse(t); return Number.isFinite(at) && at < now ? Math.max(1, Math.ceil((now - at) / 864e5)) : 0;
}
// The smallest step an engine knows that covers it: 10 days -> "month"
const stepOf = (days) => (days ? SINCE.find((s) => days <= DAYS[s]) || 'year' : '');

// args: what the model gave. queries: the searches; a site: in them is taken out. -> { queries, sites, not, since, days, news }
export function narrowOf(args = {}, queries = [], now = Date.now()) {
  const sites = sitesIn([args.site]); const not = sitesIn([args.not_site]); let days = daysOf(args.since, now); const news = /^(?:news|recent|latest)$/i.test(String(args.type || '').trim());
  const clean = queries.map((q) => { let took = false; const t = String(q).replace(/(^|[\s(])(-?)site:\s*"?([^\s)"]+)"?/gi, (all, before, minus, x) => { const s = siteOf(x); if (!s) return all; took = true; const to = minus ? not : sites; if (!to.includes(s)) to.push(s); return before; }); return (took ? t.replace(/\((?:\s|\bOR\b|\|)*\)/g, ' ').replace(/^(?:\s|\bOR\b|\|)+|(?:\s|\bOR\b|\|)+$/g, '') : t).replace(/\s+/g, ' ').trim(); });
  const kept = clean.map((q) => q || sites.join(' ')); if (news && !days) days = 31; // (news from last year is none)
  const lost = [args.site && !sites.length ? `site "${String(args.site).slice(0, 60)}" is no website` : '', args.since && !daysOf(args.since, now) && !/^(?:any|all|none|no)/i.test(String(args.since)) ? `since "${String(args.since).slice(0, 40)}" is not understood (day, week, month, year, or a date)` : ''].filter(Boolean);
  return { queries: kept, sites, not, since: stepOf(days), days, news, ...(lost.length ? { lost } : {}) };
}
export const isNarrow = (n) => !!n && !!(n.sites?.length || n.not?.length || n.since || n.news);
// Is this address on one of these websites, or a part of one (docs.nodejs.org for nodejs.org)?
export function onSite(url, sites) {
  let u; try { u = new URL(url); } catch { return false; } const host = u.hostname.toLowerCase().replace(/^www\./, '');
  return sites.some((s) => { const i = s.indexOf('/'); const h = i < 0 ? s : s.slice(0, i); return (host === h || host.endsWith(`.${h}`)) && (i < 0 || u.pathname.toLowerCase().startsWith(s.slice(i).toLowerCase())); });
}
// Does a result stay? Its day, when it is known, has to be new enough: a day late is fine, a page is often a day ahead or behind.
export const fitsIn = (r, n, now = Date.now()) => (!n?.sites?.length || onSite(r.url, n.sites)) && !(n?.not?.length && onSite(r.url, n.not)) && !(n?.days && r.date && Date.parse(r.date) < now - (n.days + 1.5) * 864e5);
// What the answer says about it: "from nodejs.org, not older than a week"
export const narrowWords = (n) => [n.news ? 'news' : '', n.sites.length ? `from ${n.sites.join(' or ')}` : '', n.not.length ? `not from ${n.not.join(' or ')}` : '', n.days ? `not older than ${n.days === 1 ? 'a day' : n.days === 7 ? 'a week' : n.days === 31 ? 'a month' : n.days === 366 ? 'a year' : `${n.days} days`}` : ''].filter(Boolean).join(', ');
