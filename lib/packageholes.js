// What is known about packages (check_packages, roadmap item T103): security holes from OSV.dev, Google's open list of them, which answers for free
// and without a key, and the newest version from each language's own registry. What is sent: names and versions of public packages, nothing else.
export const OSV = 'https://api.osv.dev';

// ---- versions
const PRE = /^[-._]?(?:a|alpha|b|beta|c|rc|cr|dev|pre|preview|m|milestone|snapshot|canary|next|nightly|experimental|ea|insiders?)(?![a-z])/i;
const split = (v) => { const m = /^[v=]*(\d+(?:\.\d+)*)(.*)$/i.exec(String(v ?? '').trim()); return m ? { core: m[1].split('.').map(Number), rest: m[2].replace(/\+.*$/, '') } : { core: [0], rest: String(v || '') }; };
export const isPre = (v) => PRE.test(split(v).rest);
// < 0: a is older than b. "1.0-rc.1" comes before "1.0", and "1.0.post1" or "33.0-jre" don't.
export function compare(a, b) {
  const x = split(a); const y = split(b); for (let i = 0; i < Math.max(x.core.length, y.core.length); i++) { const d = (x.core[i] || 0) - (y.core[i] || 0); if (d) return d; } const p = PRE.test(x.rest); const q = PRE.test(y.rest); if (p !== q) return p ? -1 : 1; if (!p && !/post/i.test(x.rest + y.rest)) return 0;
  const s = x.rest.match(/\d+|[a-z]+/gi) || []; const t = y.rest.match(/\d+|[a-z]+/gi) || []; for (let i = 0; i < Math.max(s.length, t.length); i++) { if (s[i] === undefined) return -1; if (t[i] === undefined) return 1; const n = Number(s[i]) - Number(t[i]); if (Number.isNaN(n) ? s[i].toLowerCase() !== t[i].toLowerCase() : n) return Number.isNaN(n) ? (s[i].toLowerCase() < t[i].toLowerCase() ? -1 : 1) : n; } return 0;
}
// How big the step is: 'major', 'minor' or 'patch' ('' when it isn't older). Before 1.0 the second number is the one that breaks things.
export function step(from, to) { if (!from || !to || compare(from, to) >= 0) return ''; const a = split(from).core; const b = split(to).core; if (a[0] !== b[0]) return 'major'; if ((a[1] || 0) !== (b[1] || 0)) return a[0] === 0 ? 'major' : 'minor'; return 'patch'; }

// ---- how bad a hole is
export const LEVELS = ['MALICIOUS', 'CRITICAL', 'HIGH', 'MODERATE', 'LOW', '']; const level = (n) => (n >= 9 ? 'CRITICAL' : n >= 7 ? 'HIGH' : n >= 4 ? 'MODERATE' : n > 0 ? 'LOW' : '');
// The number of a CVSS 3 line ("CVSS:3.1/AV:N/AC:L/…"), worked out as its rules say.
export function cvss(line) {
  const m = Object.fromEntries(String(line || '').split('/').slice(1).map((p) => p.split(':'))); if (!/^CVSS:3/.test(line || '') || !m.AV) return 0; const c = m.S === 'C'; const I = { H: 0.56, L: 0.22, N: 0 }; const iss = 1 - (1 - I[m.C]) * (1 - I[m.I]) * (1 - I[m.A]); const impact = c ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss; if (!(impact > 0)) return 0;
  const ease = 8.22 * { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[m.AV] * { L: 0.77, H: 0.44 }[m.AC] * (c ? { N: 0.85, L: 0.68, H: 0.5 } : { N: 0.85, L: 0.62, H: 0.27 })[m.PR] * { N: 0.85, R: 0.62 }[m.UI]; return Math.ceil(Math.min((c ? 1.08 : 1) * (impact + ease), 10) * 10 - 1e-9) / 10;
}
const plain = (s, n = 130) => { const t = String(s || '').replace(/[\u0000-\u001f`*#<>]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };
// One entry of the list, as far as this package and version are concerned. null: taken back
export function holeOf(v, name, version) {
  if (!v || v.withdrawn) return null; const ids = [v.id, ...(v.aliases || [])]; const bad = /^MAL-/.test(v.id); const said = String(v.database_specific?.severity || v.affected?.find((a) => a.ecosystem_specific?.severity)?.ecosystem_specific.severity || '').toUpperCase().replace('MEDIUM', 'MODERATE'); let fixed = '';
  for (const a of v.affected || []) { if (a.package?.name && a.package.name.toLowerCase() !== name.toLowerCase()) continue; for (const r of a.ranges || []) { if (r.type === 'GIT') continue; let from = null; for (const e of r.events || []) { if (e.introduced !== undefined) from = e.introduced; else if (e.fixed && from !== null) { if ((from === '0' || compare(from, version) <= 0) && compare(version, e.fixed) < 0 && (!fixed || compare(e.fixed, fixed) < 0)) fixed = e.fixed; from = null; } } } }
  const end = /-(?!alpha|beta|rc|pre|dev|m\d)[a-z]+$/i; if (end.test(fixed) && end.exec(fixed)[0] !== end.exec(version)?.[0]) fixed = fixed.replace(end, ''); // ("33.7.2-android" for who uses "-jre")
  return { id: ids.find((i) => /^CVE-/.test(i)) || v.id, ids, level: bad ? 'MALICIOUS' : LEVELS.includes(said) && said ? said : level(Math.max(0, ...(v.severity || []).map((s) => cvss(s.score)))), about: bad ? 'this is malware, not a real package' : plain(v.summary || v.details), fixed, url: `https://osv.dev/vulnerability/${encodeURIComponent(v.id)}` };
}
// The same hole often stands there twice, as GHSA-… and as PYSEC-…: once is enough, the one that says more.
export function onceEach(holes) { const out = []; for (const h of holes.filter(Boolean).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.about.length - a.about.length)) { const was = out.find((o) => o.ids.some((i) => h.ids.includes(i))); if (was) { was.ids = [...new Set([...was.ids, ...h.ids])]; if (!was.fixed) was.fixed = h.fixed; } else out.push(h); } return out; }

// ---- asking
export async function inTurn(list, many, fn) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: Math.min(many, list.length) }, async () => { while (i < list.length) { const n = i++; out[n] = await fn(list[n], n); } })); return out; }
// get(url, { body, signal }) -> { status, text }. list: [{ eco, name, version }] -> Map("eco name version" -> holes)
export const keyOf = (p) => `${p.eco} ${p.name} ${p.version}`;
export async function holesFor(list, get) {
  const found = new Map(); const ids = new Map(); let todo = [...new Map(list.filter((p) => p.version).map((p) => [keyOf(p), p])).values()].map((p) => ({ p, token: '' }));
  for (let round = 0; todo.length && round < 6; round++) { const next = []; for (let i = 0; i < todo.length; i += 800) { const part = todo.slice(i, i + 800); const r = await get(`${OSV}/v1/querybatch`, { body: { queries: part.map(({ p, token }) => ({ package: { ecosystem: p.eco, name: p.name }, version: p.version, ...(token ? { page_token: token } : {}) })) } }); let j; try { j = JSON.parse(r.text); } catch { j = null; } if (r.status !== 200 || !Array.isArray(j?.results)) throw new Error(`OSV.dev did not answer as expected (${r.status}).`); j.results.forEach((x, n) => { const { p } = part[n]; for (const v of x?.vulns || []) { if (!ids.has(v.id)) ids.set(v.id, null); const k = keyOf(p); found.set(k, [...(found.get(k) || []), v.id]); } if (x?.next_page_token) next.push({ p, token: x.next_page_token }); }); } todo = next; }
  let missed = 0; await inTurn([...ids.keys()].slice(0, 400), 12, async (id) => { try { const r = await get(`${OSV}/v1/vulns/${encodeURIComponent(id)}`, {}); if (r.status === 200) ids.set(id, JSON.parse(r.text)); else missed += 1; } catch (e) { if (e?.name === 'AbortError') throw e; missed += 1; } });
  const out = new Map(); for (const [k, l] of found) { const [, name, version] = k.split(' '); const holes = onceEach(l.map((id) => (ids.get(id) ? holeOf(ids.get(id), name, version) : { id, ids: [id], level: /^MAL-/.test(id) ? 'MALICIOUS' : '', about: '', fixed: '', url: `https://osv.dev/vulnerability/${id}` }))); if (holes.length) out.set(k, holes); } return { holes: out, missed };
}

const best = (list, used = '') => { const tail = (v) => /[-.]((?!v?\d)[a-z]\w*)$/i.exec(v)?.[1]?.toLowerCase() || ''; const same = list.filter((v) => tail(v) === tail(used)); const sane = (l) => { const s = l.filter((v) => !isPre(v)); const small = s.filter((v) => split(v).core[0] < 10000); return small.length ? small : s; }; const l = sane(same.length ? same : list); return l.reduce((a, b) => (!a || compare(a, b) < 0 ? b : a), ''); }; // ("20030203" is older than "2.15", and "33.0-jre" goes with "-jre")
const cratePath = (n) => (n.length < 3 ? `${n.length}/${n}` : n.length === 3 ? `3/${n[0]}/${n}` : `${n.slice(0, 2)}/${n.slice(2, 4)}/${n}`); const goName = (n) => n.replace(/[A-Z]/g, (c) => `!${c.toLowerCase()}`); const J = JSON.parse;
// The newest version in each registry: [address, what its answer says: { version, gone: "no longer looked after" }]
export const REGISTRIES = {
  npm: (n) => [`https://registry.npmjs.org/${n.replace('/', '%2F')}/latest`, (t) => { const j = J(t); return { version: j.version, gone: j.deprecated ? plain(j.deprecated) || 'deprecated' : '' }; }],
  PyPI: (n) => [`https://pypi.org/pypi/${n}/json`, (t) => { const j = J(t); return { version: j.info.version, gone: /Development Status :: 7/.test((j.info.classifiers || []).join()) ? 'marked as inactive' : '' }; }],
  'crates.io': (n) => [`https://index.crates.io/${cratePath(n.toLowerCase())}`, (t) => ({ version: best(t.trim().split('\n').map(J).filter((x) => !x.yanked).map((x) => x.vers)) })],
  Go: (n) => [`https://proxy.golang.org/${goName(n)}/@latest`, (t) => ({ version: J(t).Version.replace(/^v|\+incompatible$/g, '') })],
  RubyGems: (n) => [`https://rubygems.org/api/v1/versions/${n}/latest.json`, (t) => ({ version: J(t).version })],
  Packagist: (n) => [`https://repo.packagist.org/p2/${n.toLowerCase()}.json`, (t) => { const l = Object.values(J(t).packages)[0]; const a = l[0]?.abandoned; return { version: best(l.map((x) => x.version)).replace(/^v/, ''), gone: a ? `abandoned${typeof a === 'string' ? `, its makers name ${plain(a, 60)} instead` : ''}` : '' }; }],
  NuGet: (n) => [`https://api.nuget.org/v3-flatcontainer/${n.toLowerCase()}/index.json`, (t) => ({ version: best(J(t).versions) })],
  Maven: (n) => { const [g, a] = n.split(':'); return [`https://repo1.maven.org/maven2/${g.replace(/\./g, '/')}/${a}/maven-metadata.xml`, (t, used) => ({ version: best([...t.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1]), used) })]; },
  Pub: (n) => [`https://pub.dev/api/packages/${n}`, (t) => { const j = J(t); return { version: j.latest.version, gone: j.isDiscontinued ? `no longer looked after${j.replacedBy ? `, use ${plain(j.replacedBy, 60)}` : ''}` : '' }; }],
  Hex: (n) => [`https://hex.pm/api/packages/${n}`, (t) => { const j = J(t); return { version: j.latest_stable_version || j.latest_version, gone: '' }; }],
};
// -> { version, gone } | { unknown: true } (not in the registry) | { failed: true }
export async function newestOf(p, get) { const [url, reads] = REGISTRIES[p.eco](p.name); try { const r = await get(url, {}); if (r.status === 404 || r.status === 410) return { unknown: true }; if (r.status !== 200) return { failed: true }; const v = reads(r.text, p.version); return v?.version ? v : { unknown: true }; } catch (e) { if (e?.name === 'AbortError') throw e; return { failed: true }; } }
